//! Pure parsers, one per source, each tested against output captured on galactica.
use std::collections::HashMap;

use anyhow::{Context, bail};
use chrono::{Local, NaiveDateTime, TimeZone};
use serde::Deserialize;
use serde_json::Value;

use crate::model::*;

/// `btrfs device usage -b <mount>`: size and allocation by device id.
pub fn device_usage(text: &str) -> Vec<PoolDevice> {
    let mut out: Vec<PoolDevice> = vec![];
    let mut unallocated = 0;
    for line in text.lines() {
        if let Some((path, id)) = line.split_once(", ID: ") {
            out.push(PoolDevice {
                id: id.trim().parse().unwrap_or(0),
                name: Some(path.trim_start_matches("/dev/").to_string()),
                ..Default::default()
            });
            continue;
        }
        let (Some(dev), Some((key, value))) = (out.last_mut(), line.trim().split_once(':')) else { continue };
        let Ok(bytes) = value.trim().parse::<u64>() else { continue };
        match key {
            "Device size" => dev.size = Some(bytes),
            "Unallocated" => unallocated = bytes,
            _ => {}
        }
        dev.allocated = dev.size.map(|s| s.saturating_sub(unallocated));
        if key == "Unallocated" {
            unallocated = 0;
        }
    }
    out
}

/// `btrfs scrub status -R <mount>`. None when the pool was never scrubbed.
pub fn scrub(text: &str) -> Option<Scrub> {
    let mut fields = HashMap::new();
    for line in text.lines() {
        if let Some((k, v)) = line.trim().split_once(':') {
            fields.insert(k, v.trim());
        }
    }
    // A resumed scrub reports both; the resume is the later one.
    let started = fields.get("Scrub resumed").or(fields.get("Scrub started"))?;
    let started = NaiveDateTime::parse_from_str(started, "%a %b %e %H:%M:%S %Y").ok()?;
    let errors = fields.iter().filter(|(k, _)| k.ends_with("_errors") && **k != "corrected_errors");
    Some(Scrub {
        state: fields.get("Status")?.to_string(),
        started: Local.from_local_datetime(&started).earliest()?.timestamp(),
        errors: errors.filter_map(|(_, v)| v.parse::<u64>().ok()).sum(),
    })
}

/// `podman ps -a --format json`.
pub fn containers(text: &str) -> anyhow::Result<Vec<Container>> {
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Raw {
        names: Vec<String>,
        state: String,
        status: String,
    }
    let raw: Vec<Raw> = serde_json::from_str(text)?;
    Ok(raw
        .into_iter()
        .map(|c| Container {
            name: c.names.into_iter().next().unwrap_or_default(),
            state: c.state,
            health: c.status.rsplit_once('(').map(|(_, h)| h.trim_end_matches(')').to_string()).filter(|h| {
                ["healthy", "unhealthy", "starting"].contains(&h.as_str())
            }),
        })
        .collect())
}

/// Scrutiny's `/api/summary`: each disk with its Scrutiny id, for the details request.
pub fn scrutiny_summary(v: &Value) -> anyhow::Result<Vec<(String, Disk)>> {
    let summary = v["data"]["summary"].as_object().context("Scrutiny sent no summary")?;
    let mut disks: Vec<_> = summary
        .iter()
        .filter(|(_, d)| d["device"]["archived"] != true)
        .map(|(id, d)| {
            let (dev, smart) = (&d["device"], &d["smart"]);
            let status = dev["device_status"].as_u64().unwrap_or(0);
            let disk = Disk {
                name: dev["device_name"].as_str().unwrap_or("?").to_string(),
                model: dev["model_name"].as_str().unwrap_or("").to_string(),
                capacity: dev["capacity"].as_u64().unwrap_or(0),
                rotational: dev["rotational_speed"].as_u64().unwrap_or(0) > 0,
                temp: smart["temp"].as_i64().unwrap_or(0),
                hours: smart["power_on_hours"].as_u64().unwrap_or(0),
                failing: status & 1 != 0,
                suspect: status & 2 != 0,
                collected: smart["collector_date"].as_str().and_then(rfc3339).unwrap_or(0),
                ..Default::default()
            };
            (id.clone(), disk)
        })
        .collect();
    disks.sort_by(|a, b| a.1.name.cmp(&b.1.name));
    Ok(disks)
}

/// Adds what `/api/device/<id>/details` knows: which attributes fail, and flash wear.
pub fn scrutiny_details(v: &Value, disk: &mut Disk) {
    let Some(attrs) = v["data"]["smart_results"][0]["attrs"].as_object() else { return };
    for (id, a) in attrs {
        let status = a["status"].as_u64().unwrap_or(0);
        if status & 5 != 0 {
            let name = v["metadata"][id]["display_name"].as_str().unwrap_or(id);
            disk.reasons.push(name.to_string());
        }
    }
    if !disk.rotational {
        let value = |id: &str| attrs.get(id).and_then(|a| a["value"].as_i64());
        disk.life = value("percentage_used")
            .map(|used| (100 - used).max(0))
            // Normalized values that count down from 100: wear leveling, life left.
            .or_else(|| ["231", "233", "177", "173"].iter().find_map(|id| value(id)));
    }
}

/// Netdata's `/api/v1/data?format=json`, oldest row first, each row by dimension name.
pub fn netdata(v: &Value) -> anyhow::Result<Vec<(i64, HashMap<String, f64>)>> {
    let labels: Vec<&str> =
        v["labels"].as_array().context("Netdata sent no labels")?.iter().filter_map(Value::as_str).collect();
    let rows = v["data"].as_array().context("Netdata sent no data")?;
    let mut out: Vec<_> = rows
        .iter()
        .filter_map(|row| {
            let row = row.as_array()?;
            let dims: HashMap<_, _> = labels
                .iter()
                .zip(row)
                .skip(1)
                .filter_map(|(l, x)| Some((l.to_string(), x.as_f64()?)))
                .collect();
            // A gap comes as a row of nulls.
            (!dims.is_empty()).then_some((row.first()?.as_i64()?, dims))
        })
        .collect();
    out.sort_by_key(|(t, _)| *t);
    Ok(out)
}

/// Busy CPU: every dimension but iowait, which is idle time with a disk to blame. guest is
/// already inside user.
pub fn cpu_busy(dims: &HashMap<String, f64>) -> f64 {
    dims.iter().filter(|(k, _)| !["iowait", "guest", "guest_nice"].contains(&k.as_str())).map(|(_, v)| v).sum()
}

pub fn mem_total(dims: &HashMap<String, f64>) -> f64 {
    dims.values().sum()
}

/// `systemctl list-units --all --output=json`.
pub fn units(text: &str) -> anyhow::Result<Units> {
    #[derive(Deserialize)]
    struct Raw {
        unit: String,
        active: String,
        sub: String,
        description: String,
    }
    let raw: Vec<Raw> = serde_json::from_str(text)?;
    let mut out = Units::default();
    for u in raw {
        if u.active == "failed" {
            out.failed.push(FailedUnit { name: u.unit.clone(), description: u.description });
        }
        if u.sub == "running" && u.unit.ends_with(".service") {
            out.running += 1;
        }
        out.active.insert(u.unit, u.active);
    }
    Ok(out)
}

/// `systemctl list-timers --all --output=json`, without podman's per-container healthchecks.
pub fn timers(text: &str) -> anyhow::Result<Vec<Timer>> {
    #[derive(Deserialize)]
    struct Raw {
        unit: String,
        activates: Option<String>,
        next: Option<i64>,
        last: Option<i64>,
    }
    // Microseconds; 0 is systemd's "never".
    let seconds = |t: Option<i64>| t.filter(|t| *t > 0).map(|t| t / 1_000_000);
    let raw: Vec<Raw> = serde_json::from_str(text)?;
    Ok(raw
        .into_iter()
        .filter(|t| !t.unit.starts_with("libpod-healthcheck"))
        .map(|t| Timer {
            name: t.unit.trim_end_matches(".timer").to_string(),
            activates: t.activates.unwrap_or_default(),
            next: seconds(t.next),
            last: seconds(t.last),
            running: false,
            result: None,
        })
        .collect())
}

/// `systemctl show -p Id -p ActiveState -p Result <units>`: (active state, result) by unit.
pub fn results(text: &str) -> HashMap<String, (String, String)> {
    text.split("\n\n")
        .filter_map(|block| {
            let f: HashMap<_, _> = block.lines().filter_map(|l| l.split_once('=')).collect();
            Some((f.get("Id")?.to_string(), (f.get("ActiveState")?.to_string(), f.get("Result")?.to_string())))
        })
        .collect()
}

/// Tautulli's `get_activity`.
pub fn tautulli(v: &Value) -> anyhow::Result<Vec<Stream>> {
    let r = &v["response"];
    if r["result"] != "success" {
        bail!("Tautulli: {}", r["message"].as_str().unwrap_or("request refused"));
    }
    // It answers success with no data at all when it cannot reach or log in to Plex.
    let Some(sessions) = r["data"]["sessions"].as_array() else {
        bail!("Tautulli is not connected to Plex");
    };
    let text = |s: &Value, k: &str| s[k].as_str().unwrap_or("").to_string();
    Ok(sessions
        .iter()
        .map(|s| Stream {
            title: text(s, "full_title"),
            user: text(s, "friendly_name"),
            player: text(s, "player"),
            paused: s["state"] == "paused",
            transcoding: s["transcode_decision"] == "transcode",
            progress: s["progress_percent"].as_str().and_then(|p| p.parse().ok()).unwrap_or(0.0),
        })
        .collect())
}

/// Jellyfin's `/Sessions`, which lists every connected client, playing or not.
pub fn jellyfin(v: &Value) -> anyhow::Result<Vec<Stream>> {
    let sessions = v.as_array().context("Jellyfin sent no session list")?;
    let text = |v: &Value| v.as_str().unwrap_or("").to_string();
    Ok(sessions
        .iter()
        .filter(|s| s["NowPlayingItem"].is_object())
        .map(|s| {
            let (item, play) = (&s["NowPlayingItem"], &s["PlayState"]);
            let name = text(&item["Name"]);
            let length = item["RunTimeTicks"].as_f64().unwrap_or(0.0);
            Stream {
                title: item["SeriesName"].as_str().map_or(name.clone(), |series| format!("{series} - {name}")),
                user: text(&s["UserName"]),
                player: text(&s["DeviceName"]),
                paused: play["IsPaused"] == true,
                transcoding: play["PlayMethod"] == "Transcode",
                progress: if length > 0.0 {
                    100.0 * play["PositionTicks"].as_f64().unwrap_or(0.0) / length
                } else {
                    0.0
                },
            }
        })
        .collect())
}

/// Transmission's `session-stats`.
pub fn transmission(v: &Value) -> anyhow::Result<Transfer> {
    let a = &v["arguments"];
    Ok(Transfer {
        down: a["downloadSpeed"].as_f64().context("Transmission sent no speeds")?,
        up: a["uploadSpeed"].as_f64().unwrap_or(0.0),
        active: a["activeTorrentCount"].as_u64(),
        total: a["torrentCount"].as_u64(),
    })
}

/// `pia-exits`' `/status` (packages/pia).
pub fn exits(v: &Value) -> anyhow::Result<Vec<Exit>> {
    let slots = v["slots"].as_array().context("pia-exits sent no slots")?;
    Ok(slots
        .iter()
        .map(|s| Exit {
            slot: s["slot"].as_u64().unwrap_or(0),
            option: s["option"].as_str().unwrap_or("Off").to_string(),
            state: s["state"].as_str().unwrap_or("unknown").to_string(),
            country: s["egress_country"].as_str().map(str::to_string),
        })
        .collect())
}

/// `ip -j -s link show type wireguard`: received and sent bytes over all tunnels.
pub fn link_bytes(text: &str) -> anyhow::Result<(u64, u64)> {
    let links: Vec<Value> = serde_json::from_str(text)?;
    if links.is_empty() {
        bail!("no WireGuard tunnel in the namespace");
    }
    let sum = |dir: &str| links.iter().filter_map(|l| l["stats64"][dir]["bytes"].as_u64()).sum();
    Ok((sum("rx"), sum("tx")))
}

/// The btrfs source device of a mount point, from /proc/self/mountinfo, as a sysfs name.
pub fn mount_device(mountinfo: &str, mount: &str) -> Option<String> {
    mountinfo.lines().rev().find_map(|line| {
        let (left, right) = line.split_once(" - ")?;
        let (at, mut right) = (left.split(' ').nth(4)?, right.split(' '));
        (at == mount && right.next()? == "btrfs").then(|| right.next().map(|d| d.trim_start_matches("/dev/").into()))?
    })
}

pub fn rfc3339(s: &str) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(s).ok().map(|t| t.timestamp())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn fixture(name: &str) -> String {
        std::fs::read_to_string(format!("{}/tests/fixtures/{name}", env!("CARGO_MANIFEST_DIR"))).unwrap()
    }
    fn fixture_json(name: &str) -> Value {
        serde_json::from_str(&fixture(name)).unwrap()
    }

    #[test]
    fn device_usage_reads_both_mirrors() {
        let d = device_usage(&fixture("device_usage.txt"));
        assert_eq!(d.len(), 2);
        assert_eq!((d[0].id, d[0].name.as_deref()), (3, Some("sdb3")));
        for dev in d {
            assert_eq!(dev.allocated, Some(493855514112 - 25670520832));
        }
    }

    #[test]
    fn scrub_finished_clean() {
        let s = scrub(&fixture("scrub.txt")).unwrap();
        assert_eq!((s.state.as_str(), s.errors), ("finished", 0));
        let day = Local.timestamp_opt(s.started, 0).unwrap();
        assert_eq!(day.format("%F %T").to_string(), "2026-12-01 00:00:00");
    }

    #[test]
    fn scrub_counts_errors_but_not_repairs_twice() {
        let text = fixture("scrub.txt")
            .replace("csum_errors: 0", "csum_errors: 3")
            .replace("\tcorrected_errors: 0", "\tcorrected_errors: 3");
        assert_eq!(scrub(&text).unwrap().errors, 3);
        assert_eq!(scrub("UUID: x\n\tno stats available\n"), None);
    }

    #[test]
    fn container_health_comes_from_the_status() {
        let c = containers(
            r#"[{"Names":["a"],"State":"running","Status":"Up 10 days"},
                {"Names":["b"],"State":"running","Status":"Up 2 hours (unhealthy)"},
                {"Names":["c"],"State":"exited","Status":"Exited (1) 3 hours ago"}]"#,
        )
        .unwrap();
        assert_eq!(c.iter().map(|c| c.health.as_deref()).collect::<Vec<_>>(), [None, Some("unhealthy"), None]);
    }

    #[test]
    fn scrutiny_tells_smart_failures_from_its_own_opinion() {
        let disks = scrutiny_summary(&fixture_json("scrutiny.json")).unwrap();
        assert_eq!(disks.len(), 7);
        let get = |n: &str| disks.iter().find(|(_, d)| d.name == n).unwrap().1.clone();
        assert!(get("sdb").failing && get("nvme0").failing);
        assert!(!get("sda").failing && get("sda").suspect);
        assert!(!get("sdc").failing && !get("sdc").suspect);
        assert_eq!((get("sde").temp, get("sde").hours, get("sde").rotational), (44, 22544, true));
    }

    #[test]
    fn scrutiny_details_name_failures_and_read_wear() {
        let details = |attrs: Value| json!({"data": {"smart_results": [{"attrs": attrs}]},
            "metadata": {"173": {"display_name": "Wear Leveling Count"}}});
        let mut ssd = Disk::default();
        scrutiny_details(&details(json!({"173": {"value": 4, "status": 1}, "201": {"value": 100, "status": 2}})), &mut ssd);
        assert_eq!((ssd.life, ssd.reasons), (Some(4), vec!["Wear Leveling Count".to_string()]));
        let mut nvme = Disk::default();
        scrutiny_details(&details(json!({"percentage_used": {"value": 104, "status": 4}})), &mut nvme);
        assert_eq!(nvme.life, Some(0));
        let mut hdd = Disk { rotational: true, ..Default::default() };
        scrutiny_details(&details(json!({"173": {"value": 4, "status": 0}})), &mut hdd);
        assert_eq!(hdd.life, None);
    }

    #[test]
    fn netdata_is_chronological_and_skips_gaps() {
        let rows = netdata(&fixture_json("nd_cpu.json")).unwrap();
        assert!(rows.len() > 30 && rows.windows(2).all(|w| w[0].0 < w[1].0));
        let last = &rows.last().unwrap().1;
        // softirq + irq + user + system + nice, without the 13.8% iowait.
        assert!((cpu_busy(last) - 12.2527).abs() < 0.01, "{}", cpu_busy(last));
        let ram = netdata(&fixture_json("nd_ram.json")).unwrap();
        assert!((mem_total(&ram.last().unwrap().1) - 31859.2).abs() < 1.0);
        let gap = json!({"labels": ["time", "a"], "data": [[2, null], [1, 5.0]]});
        assert_eq!(netdata(&gap).unwrap().len(), 1);
    }

    #[test]
    fn units_and_timers() {
        let u = units(
            r#"[{"unit":"a.service","load":"loaded","active":"active","sub":"running","description":"A"},
                {"unit":"b.service","load":"loaded","active":"failed","sub":"failed","description":"B"}]"#,
        )
        .unwrap();
        assert_eq!((u.running, u.failed.len(), u.failed[0].name.as_str()), (1, 1, "b.service"));
        assert_eq!(u.active["a.service"], "active");
        let t = timers(
            r#"[{"next":1798402276441793,"left":1,"last":0,"passed":0,"unit":"x.timer","activates":"x.service"},
                {"next":1,"last":1,"unit":"libpod-healthcheck-1.timer","activates":"y.service"}]"#,
        )
        .unwrap();
        assert_eq!(t.len(), 1);
        assert_eq!((t[0].name.as_str(), t[0].next, t[0].last), ("x", Some(1798402276), None));
        let r = results("Result=exit-code\nId=x.service\nActiveState=failed\n\nResult=success\nId=y.service\nActiveState=inactive\n");
        assert_eq!(r["x.service"], ("failed".into(), "exit-code".into()));
        assert_eq!(r.len(), 2);
    }

    #[test]
    fn tautulli_without_plex_is_an_error_not_zero_streams() {
        let e = tautulli(&json!({"response": {"result": "success", "message": null, "data": {}}})).unwrap_err();
        assert!(e.to_string().contains("not connected to Plex"));
        let s = tautulli(&json!({"response": {"result": "success", "data": {"sessions": [
            {"full_title": "Film", "friendly_name": "u", "player": "TV", "state": "paused",
             "transcode_decision": "transcode", "progress_percent": "42"}]}}}))
        .unwrap();
        assert!(s[0].paused && s[0].transcoding && s[0].progress == 42.0);
    }

    #[test]
    fn jellyfin_ignores_idle_clients() {
        let s = jellyfin(&json!([
            {"UserName": "idle", "DeviceName": "phone"},
            {"UserName": "u", "DeviceName": "TV",
             "NowPlayingItem": {"Name": "Pilot", "SeriesName": "Show", "RunTimeTicks": 200},
             "PlayState": {"PositionTicks": 50, "IsPaused": false, "PlayMethod": "DirectPlay"}}]))
        .unwrap();
        assert_eq!(s.len(), 1);
        assert_eq!((s[0].title.as_str(), s[0].progress, s[0].transcoding), ("Show - Pilot", 25.0, false));
    }

    #[test]
    fn transmission_counts() {
        let t = transmission(&fixture_json("transmission.json")).unwrap();
        assert_eq!((t.active, t.total), (Some(8), Some(13)));
    }

    #[test]
    fn link_bytes_needs_a_tunnel() {
        let text = r#"[{"ifname":"wg0","stats64":{"rx":{"bytes":10},"tx":{"bytes":20}}}]"#;
        assert_eq!(link_bytes(text).unwrap(), (10, 20));
        assert!(link_bytes("[]").is_err());
    }

    #[test]
    fn mount_device_matches_the_mount_point() {
        let m = "25 1 0:23 /root / rw - btrfs /dev/sdb3 rw\n\
                 40 25 0:30 / /mnt/data rw shared:1 - btrfs /dev/sdc rw\n\
                 41 25 8:1 / /boot rw - vfat /dev/sdb1 rw";
        assert_eq!(mount_device(m, "/").as_deref(), Some("sdb3"));
        assert_eq!(mount_device(m, "/mnt/data").as_deref(), Some("sdc"));
        assert_eq!(mount_device(m, "/boot"), None);
    }
}
