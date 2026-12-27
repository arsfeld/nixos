//! What counts as wrong: the list at the top of the page.
use crate::model::*;

const POOL_FULL_PERCENT: f64 = 85.0;
const POOL_CRITICAL_PERCENT: f64 = 95.0;
const DISK_HOT_C: i64 = 55;
/// Flash at or below this has to be replaced soon.
const LIFE_LOW_PERCENT: i64 = 20;
/// Scrubs are monthly (btrfs-scrub.nix), so this is one missed run.
const SCRUB_MAX_DAYS: i64 = 40;
const DAY: i64 = 86_400;

pub fn find(s: &Snapshot) -> Vec<Problem> {
    let mut out = vec![];
    let mut add = |severity, title: String, detail: String, target| {
        out.push(Problem { severity, title, detail, target });
    };
    use Severity::*;

    let pools = s.pools.data.as_deref().unwrap_or_default();
    for p in pools {
        let pct = p.percent();
        if pct > POOL_FULL_PERCENT {
            let severity = if pct > POOL_CRITICAL_PERCENT { Critical } else { Warning };
            add(severity, format!("{} pool is {pct:.0}% full", p.name), p.mount.clone(), "storage");
        }
        for d in &p.devices {
            let name = d.name.clone().unwrap_or_else(|| format!("device {}", d.id));
            if d.missing {
                add(Critical, format!("{} pool is missing {name}", p.name), "The mirror is degraded".into(), "storage");
            }
            if d.errors > 0 {
                add(Critical, format!("{} btrfs errors on {name}", d.errors), format!("{} pool", p.name), "storage");
            }
        }
        match &p.scrub {
            Some(sc) => {
                let days = (s.now - sc.started) / DAY;
                if sc.errors > 0 {
                    add(Critical, format!("Scrub found {} errors on {}", sc.errors, p.name), String::new(), "storage");
                }
                if days > SCRUB_MAX_DAYS {
                    add(Warning, format!("{} pool not scrubbed for {days} days", p.name), String::new(), "storage");
                } else if !["finished", "running"].contains(&sc.state.as_str()) {
                    add(Warning, format!("{} scrub was {}", p.name, sc.state), String::new(), "storage");
                }
            }
            // Without the root collector this is unknown, which its own error reports.
            None if s.containers.error.is_none() && s.containers.updated.is_some() => {
                add(Warning, format!("{} pool was never scrubbed", p.name), String::new(), "storage");
            }
            None => {}
        }
    }

    for d in s.disks.data.as_deref().unwrap_or_default() {
        let pool = pools.iter().find(|p| p.devices.iter().any(|x| x.name.as_deref().is_some_and(|n| base_disk(n) == d.name)));
        let place = pool.map_or("Not in a pool".to_string(), |p| format!("{} pool", p.name));
        let life = d.life.map(|l| format!(", {l}% life left")).unwrap_or_default();
        if d.failing {
            let severity = if pool.is_some() { Critical } else { Warning };
            add(severity, format!("Disk {} is failing SMART", d.name), format!("{place}{life}"), "storage");
        } else if d.life.is_some_and(|l| l <= LIFE_LOW_PERCENT) {
            add(Warning, format!("Disk {} is nearly worn out", d.name), format!("{place}{life}"), "storage");
        }
        if d.temp > DISK_HOT_C {
            add(Warning, format!("Disk {} is at {} °C", d.name, d.temp), place, "storage");
        }
        if d.collected < s.now - 2 * DAY {
            add(Warning, format!("Disk {} has no SMART reading in 2 days", d.name), String::new(), "storage");
        }
    }

    for b in s.backups.data.iter().flatten().filter(|b| !b.ok) {
        let why = b.error.clone().or(b.age_hours.map(|h| format!("Last one {:.0} hours ago", h)));
        add(Critical, format!("Backup {} is out of date", b.name), why.unwrap_or_default(), "backups");
    }
    for u in s.units.data.iter().flat_map(|u| &u.failed) {
        add(Critical, format!("{} failed", u.name), u.description.clone(), "jobs");
    }
    for c in s.containers.data.iter().flatten().filter(|c| c.health.as_deref() == Some("unhealthy")) {
        add(Warning, format!("Container {} is unhealthy", c.name), String::new(), "services");
    }
    for v in s.services.data.iter().flatten().filter(|v| v.health == Health::Down) {
        add(Critical, format!("{} is down", v.service.title), v.detail.clone(), "services");
    }

    // Blind is not clear: a source these rules depend on that cannot be read is a problem.
    let sources = [
        ("Pools", &s.pools.error, "storage"),
        ("Disk health", &s.disks.error, "storage"),
        ("Services", &s.services.error, "services"),
        ("Containers and scrubs", &s.containers.error, "services"),
        ("Units", &s.units.error, "jobs"),
        ("Backups", &s.backups.error, "backups"),
    ];
    for (name, error, target) in sources {
        if let Some(e) = error {
            add(Warning, format!("{name} cannot be read"), e.clone(), target);
        }
    }
    out.sort_by_key(|p| p.severity);
    out
}

/// The disk a btrfs device lives on, as Scrutiny names it: sda3 is on sda, nvme0n1p2 on nvme0.
pub fn base_disk(dev: &str) -> &str {
    if dev.starts_with("nvme") {
        return dev.split('n').take(2).last().map_or(dev, |second| &dev[..1 + second.len()]);
    }
    dev.trim_end_matches(|c: char| c.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_798_402_000;

    fn healthy() -> Snapshot {
        let mut s = Snapshot { now: NOW, ..Default::default() };
        s.pools.set(NOW, Ok(vec![Pool {
            name: "Root".into(),
            mount: "/".into(),
            total: 100,
            used: 81,
            avail: 19,
            profile: "raid1".into(),
            devices: vec![PoolDevice { id: 3, name: Some("sdb3".into()), ..Default::default() }],
            scrub: Some(Scrub { state: "finished".into(), started: NOW - 26 * DAY, errors: 0 }),
        }]));
        s.disks.set(NOW, Ok(vec![Disk { name: "sdb".into(), temp: 30, collected: NOW, ..Default::default() }]));
        s
    }
    fn titles(s: &Snapshot) -> Vec<String> {
        find(s).into_iter().map(|p| p.title).collect()
    }

    #[test]
    fn healthy_is_clear() {
        assert_eq!(titles(&healthy()), Vec::<String>::new());
    }

    #[test]
    fn a_failing_disk_is_critical_only_in_a_pool() {
        let mut s = healthy();
        let disks = s.disks.data.as_mut().unwrap();
        disks[0].failing = true;
        disks[0].life = Some(4);
        disks.push(Disk { name: "nvme0".into(), failing: true, collected: NOW, ..Default::default() });
        let p = find(&s);
        assert_eq!(p.len(), 2);
        assert_eq!((p[0].severity, p[0].detail.as_str()), (Severity::Critical, "Root pool, 4% life left"));
        assert_eq!((p[1].severity, p[1].detail.as_str()), (Severity::Warning, "Not in a pool"));
    }

    #[test]
    fn worn_flash_warns_but_scrutinys_opinion_alone_does_not() {
        let mut s = healthy();
        s.disks.data.as_mut().unwrap()[0].suspect = true;
        assert!(titles(&s).is_empty());
        s.disks.data.as_mut().unwrap()[0].life = Some(15);
        assert_eq!(titles(&s), ["Disk sdb is nearly worn out"]);
    }

    #[test]
    fn pool_rules() {
        let mut s = healthy();
        let p = &mut s.pools.data.as_mut().unwrap()[0];
        (p.used, p.avail) = (90, 10);
        p.devices[0].errors = 2;
        p.devices[0].missing = true;
        p.scrub.as_mut().unwrap().started = NOW - 41 * DAY;
        assert_eq!(titles(&s), [
            "Root pool is missing sdb3",
            "2 btrfs errors on sdb3",
            "Root pool is 90% full",
            "Root pool not scrubbed for 41 days",
        ]);
    }

    #[test]
    fn an_unreadable_source_is_not_all_clear() {
        let mut s = healthy();
        s.disks.set(NOW, Err(anyhow::anyhow!("refused")));
        assert_eq!(titles(&s), ["Disk health cannot be read"]);
        assert!(s.disks.data.is_some(), "the last reading is kept");
    }

    #[test]
    fn base_disks() {
        assert_eq!(["sda3", "sdc", "nvme0n1p2", "nvme12n1"].map(base_disk), ["sda", "sdc", "nvme0", "nvme12"]);
    }
}
