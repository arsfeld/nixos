//! The daemon's own collectors. Each loop owns some sections of the snapshot and never
//! waits for another, so one hung source cannot hold up the page.
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Context;
use futures::future::join_all;
use serde_json::{Value, json};

use crate::App;
use crate::config::{Config, Service};
use crate::model::*;
use crate::{parse, root};

const HOUR: i64 = 3600;

pub fn spawn(app: Arc<App>) {
    tokio::spawn(local(app.clone()));
    tokio::spawn(services(app.clone()));
    tokio::spawn(disks(app.clone()));
    tokio::spawn(system(app.clone()));
    tokio::spawn(activity(app));
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

async fn get(app: &App, url: &str) -> anyhow::Result<Value> {
    fetch(app.http.get(url)).await
}

/// Errors never carry the URL: Tautulli takes its key there, and errors reach the page.
async fn fetch(req: reqwest::RequestBuilder) -> anyhow::Result<Value> {
    let r = async { req.send().await?.error_for_status()?.json().await };
    r.await.map_err(|e: reqwest::Error| anyhow::Error::from(e.without_url()))
}

/// Pools, containers, units and backups: files and local commands, every 30 s.
async fn local(app: Arc<App>) {
    loop {
        let cfg = app.cfg.clone();
        let reading = tokio::task::spawn_blocking(move || {
            let now = now();
            let fast = root::read_fast(&cfg, now);
            (now, pools(&cfg, fast.as_ref().ok()), fast, root::read_backups(&cfg, now), units())
        });
        if let Ok((now, pools, fast, backups, units)) = reading.await {
            app.update(|s| {
                s.pools.set(now, pools);
                s.units.set(now, units);
                s.backups.set(now, backups);
                match fast {
                    Ok(f) => {
                        let vpn = f.vpn.and_then(|v| v.rate).context("no traffic reading from its VPN tunnel");
                        s.qbittorrent.set(now, vpn);
                        s.containers.set(now, Ok(f.containers));
                    }
                    Err(e) => s.containers.set(now, Err(e)),
                }
            });
        }
        tokio::time::sleep(Duration::from_secs(30)).await;
    }
}

fn pools(cfg: &Config, fast: Option<&root::Fast>) -> anyhow::Result<Vec<Pool>> {
    let mounts = std::fs::read_to_string("/proc/self/mountinfo")?;
    cfg.pools
        .iter()
        .map(|p| {
            let dev = parse::mount_device(&mounts, &p.mount).with_context(|| format!("{} is not mounted", p.mount))?;
            let fs = std::fs::read_dir("/sys/fs/btrfs")?
                .flatten()
                .map(|e| e.path())
                .find(|e| e.join("devices").join(&dev).exists())
                .with_context(|| format!("no btrfs filesystem on {dev}"))?;
            let st = nix::sys::statvfs::statvfs(p.mount.as_str())?;
            let bytes = |blocks: u64| blocks * st.fragment_size() as u64;
            let extra = fast.and_then(|f| f.pools.get(&p.mount));
            Ok(Pool {
                name: p.name.clone(),
                mount: p.mount.clone(),
                total: bytes(st.blocks() as u64),
                used: bytes((st.blocks() - st.blocks_free()) as u64),
                avail: bytes(st.blocks_available() as u64),
                profile: profile(&fs.join("allocation/data")),
                devices: devices(&fs.join("devinfo"), extra)?,
                scrub: extra.and_then(|e| e.scrub.clone()),
            })
        })
        .collect()
}

/// The data profile is a directory in sysfs named after it.
fn profile(dir: &Path) -> String {
    let known = ["single", "dup", "raid0", "raid1", "raid10", "raid1c3", "raid1c4", "raid5", "raid6"];
    let found: Vec<_> = known.into_iter().filter(|k| dir.join(k).is_dir()).collect();
    if found.is_empty() { "unknown".into() } else { found.join("+") }
}

fn devices(devinfo: &Path, extra: Option<&root::PoolReading>) -> anyhow::Result<Vec<PoolDevice>> {
    let mut out = vec![];
    for e in std::fs::read_dir(devinfo)?.flatten() {
        let Ok(id) = e.file_name().to_string_lossy().parse::<u32>() else { continue };
        let read = |f: &str| std::fs::read_to_string(e.path().join(f));
        let size = extra.and_then(|x| x.devices.iter().find(|d| d.id == id));
        out.push(PoolDevice {
            id,
            name: size.and_then(|d| d.name.clone()),
            size: size.and_then(|d| d.size),
            allocated: size.and_then(|d| d.allocated),
            errors: read("error_stats")?.split_whitespace().filter_map(|w| w.parse::<u64>().ok()).sum(),
            missing: read("missing")?.trim() == "1",
        });
    }
    out.sort_by_key(|d| d.id);
    Ok(out)
}

fn units() -> anyhow::Result<Units> {
    let mut u = parse::units(&root::run("systemctl", &["list-units", "--all", "--output=json"])?)?;
    u.timers = parse::timers(&root::run("systemctl", &["list-timers", "--all", "--output=json"])?)?;
    let mut args = vec!["show", "-p", "Id", "-p", "ActiveState", "-p", "Result", "--"];
    args.extend(u.timers.iter().map(|t| t.activates.as_str()).filter(|a| !a.is_empty()));
    let results = parse::results(&root::run("systemctl", &args)?);
    for t in &mut u.timers {
        if let Some((active, result)) = results.get(&t.activates) {
            t.running = active == "activating";
            t.result = t.last.map(|_| result.clone());
        }
    }
    Ok(u)
}

/// Every service once a minute. One failed probe is a restart or a slow page; two is down.
async fn services(app: Arc<App>) {
    let mut failures: HashMap<String, u32> = HashMap::new();
    loop {
        let probes = join_all(app.cfg.services.iter().map(|s| probe(&app, s))).await;
        app.update(|snap| {
            let active = snap.units.data.as_ref().map(|u| &u.active);
            let previous: HashMap<_, _> =
                snap.services.data.iter().flatten().map(|s| (s.service.name.clone(), s.health)).collect();
            let list = app.cfg.services.iter().zip(probes).map(|(svc, probed)| {
                let unit = svc.unit.as_ref().and_then(|u| Some(active?.get(u).cloned().unwrap_or("not loaded".into())));
                let (ok, detail, latency_ms) = match probed {
                    Some(Ok(ms)) => (Some(true), String::new(), Some(ms)),
                    Some(Err(e)) => (Some(false), with_unit(e, unit.as_deref()), None),
                    None => (unit.as_ref().map(|u| u == "active"), unit.unwrap_or_default(), None),
                };
                let count = failures.entry(svc.name.clone()).or_default();
                *count = if ok == Some(false) { *count + 1 } else { 0 };
                let health = judge(ok, *count, svc.remote, previous.get(&svc.name).copied());
                ServiceStatus { service: svc.clone(), health, detail, latency_ms }
            });
            let list = list.collect();
            snap.services.set(now(), Ok(list));
        });
        // The first failure is rechecked soon, so a real outage shows within seconds of a start.
        let recheck = failures.values().any(|n| *n == 1);
        tokio::time::sleep(Duration::from_secs(if recheck { 10 } else { 60 })).await;
    }
}

fn with_unit(error: String, unit: Option<&str>) -> String {
    match unit {
        Some(u) if u != "active" => format!("{error}, unit is {u}"),
        _ => error,
    }
}

fn judge(ok: Option<bool>, failures: u32, remote: bool, previous: Option<Health>) -> Health {
    match ok {
        None => Health::Unknown,
        Some(true) => Health::Up,
        Some(false) if failures < 2 => previous.unwrap_or(Health::Unknown),
        Some(false) if remote => Health::Offline,
        Some(false) => Health::Down,
    }
}

/// Any answer below 500 is a running service: most of these redirect to a login.
async fn probe(app: &App, s: &Service) -> Option<Result<u64, String>> {
    let url = s.probe.as_ref()?;
    let start = Instant::now();
    Some(match app.probe.get(url).send().await {
        Ok(r) if r.status().is_server_error() => Err(format!("HTTP {}", r.status().as_u16())),
        Ok(_) => Ok(start.elapsed().as_millis() as u64),
        Err(e) if e.is_timeout() => Err("no answer in 10 s".into()),
        Err(e) if e.is_connect() => Err("connection refused".into()),
        Err(e) => Err(format!("{}", e.without_url())),
    })
}

/// Scrutiny reads the disks once a day; ten minutes is only to notice it being down.
async fn disks(app: Arc<App>) {
    loop {
        let reading = read_disks(&app).await;
        let retry = if reading.is_ok() { 600 } else { 60 };
        app.update(|s| s.disks.set(now(), reading));
        tokio::time::sleep(Duration::from_secs(retry)).await;
    }
}

async fn read_disks(app: &App) -> anyhow::Result<Vec<Disk>> {
    let base = &app.cfg.scrutiny;
    let mut out = vec![];
    for (id, mut disk) in parse::scrutiny_summary(&get(app, &format!("{base}/api/summary")).await?)? {
        parse::scrutiny_details(&get(app, &format!("{base}/api/device/{id}/details")).await?, &mut disk);
        out.push(disk);
    }
    Ok(out)
}

/// Every 5 s while someone is looking; the hour of history every minute.
async fn system(app: Arc<App>) {
    let mut history = (History::default(), 0);
    loop {
        if now() - history.1 >= 60 {
            if let Ok(h) = read_history(&app).await {
                history = (h, now());
            }
        }
        let mut reading = read_system(&app).await;
        if let Ok(r) = &mut reading {
            r.history = history.0.clone();
        }
        app.update(|s| s.system.set(now(), reading));
        app.wait_for_viewer(Duration::from_secs(5)).await;
    }
}

type Rows = Vec<(i64, HashMap<String, f64>)>;

async fn chart(app: &App, name: &str, after: i64, points: u32) -> anyhow::Result<Rows> {
    let url = format!(
        "{}/api/v1/data?chart={name}&after=-{after}&points={points}&group=average&format=json",
        app.cfg.netdata
    );
    parse::netdata(&get(app, &url).await.with_context(|| format!("Netdata {name}"))?)
}

fn dim(dims: &HashMap<String, f64>, name: &str) -> f64 {
    dims.get(name).copied().unwrap_or(0.0)
}

/// Netdata counts kilobits, and sent traffic as negative.
fn bits(dims: &HashMap<String, f64>, name: &str) -> f64 {
    dim(dims, name).abs() * 1000.0
}

fn series(rows: &Rows, f: impl Fn(&HashMap<String, f64>) -> f64) -> Series {
    rows.iter().map(|(t, d)| (*t, f(d))).collect()
}

async fn read_history(app: &App) -> anyhow::Result<History> {
    let net = format!("net.{}", app.cfg.net_interface);
    let (cpu, ram, net, temp) = tokio::try_join!(
        chart(app, "system.cpu", HOUR, 60),
        chart(app, "system.ram", HOUR, 60),
        chart(app, &net, HOUR, 60),
        chart(app, &app.cfg.temp_chart, HOUR, 60),
    )?;
    Ok(History {
        cpu: series(&cpu, parse::cpu_busy),
        mem: series(&ram, |d| 100.0 * dim(d, "used") / parse::mem_total(d).max(1.0)),
        temp: series(&temp, |d| dim(d, "input")),
        net_in: series(&net, |d| bits(d, "received")),
        net_out: series(&net, |d| bits(d, "sent")),
    })
}

async fn read_system(app: &App) -> anyhow::Result<System> {
    let net = format!("net.{}", app.cfg.net_interface);
    let (cpu, ram, net) =
        tokio::try_join!(chart(app, "system.cpu", 5, 1), chart(app, "system.ram", 5, 1), chart(app, &net, 5, 1))?;
    // A machine without the sensor still has the rest.
    let temp = chart(app, &app.cfg.temp_chart, 30, 1).await.ok();
    let last = |rows: Rows| rows.into_iter().last().map(|(_, d)| d).context("Netdata has no current reading");
    let (cpu, ram, net) = (last(cpu)?, last(ram)?, last(net)?);
    let numbers = |path: &str| -> anyhow::Result<Vec<f64>> {
        Ok(std::fs::read_to_string(path)?.split_whitespace().filter_map(|w| w.parse().ok()).collect())
    };
    let load = numbers("/proc/loadavg")?;
    Ok(System {
        cpu: parse::cpu_busy(&cpu),
        iowait: dim(&cpu, "iowait"),
        cores: std::thread::available_parallelism()?.get(),
        load: [load[0], load[1], load[2]],
        mem_used: dim(&ram, "used") * 1048576.0,
        mem_total: parse::mem_total(&ram) * 1048576.0,
        temp: temp.and_then(|t| last(t).ok()).map(|d| dim(&d, "input")),
        net_in: bits(&net, "received"),
        net_out: bits(&net, "sent"),
        uptime: numbers("/proc/uptime")?[0] as u64,
        history: History::default(),
    })
}

/// Streams, torrents and exits: every 10 s while someone is looking.
async fn activity(app: Arc<App>) {
    loop {
        let (plex, jellyfin, transmission, exits) =
            tokio::join!(tautulli(&app), jellyfin(&app), transmission(&app), exits(&app));
        app.update(|s| {
            let now = now();
            s.plex.set(now, plex);
            s.jellyfin.set(now, jellyfin);
            s.transmission.set(now, transmission);
            s.exits.set(now, exits);
        });
        app.wait_for_viewer(Duration::from_secs(10)).await;
    }
}

async fn tautulli(app: &App) -> anyhow::Result<Vec<Stream>> {
    let key = app.tautulli_key.as_deref().context("no Tautulli key")?;
    let url = format!("{}/api/v2", app.cfg.tautulli);
    parse::tautulli(&fetch(app.http.get(url).query(&[("apikey", key), ("cmd", "get_activity")])).await?)
}

async fn jellyfin(app: &App) -> anyhow::Result<Vec<Stream>> {
    let key = app.jellyfin_key.as_deref().context("no Jellyfin key")?;
    let url = format!("{}/Sessions?activeWithinSeconds=120", app.cfg.jellyfin);
    parse::jellyfin(&fetch(app.http.get(url).header("Authorization", format!("MediaBrowser Token=\"{key}\""))).await?)
}

async fn transmission(app: &App) -> anyhow::Result<Transfer> {
    // Any request without a session id gets one with the 409.
    let url = &app.cfg.transmission;
    let refused = app.http.post(url).send().await.map_err(|e| e.without_url())?;
    let id = refused.headers().get("X-Transmission-Session-Id").context("Transmission sent no session id")?;
    let req = app.http.post(url).header("X-Transmission-Session-Id", id).json(&json!({"method": "session-stats"}));
    parse::transmission(&fetch(req).await?)
}

async fn exits(app: &App) -> anyhow::Result<Vec<Exit>> {
    parse::exits(&get(app, &app.cfg.pia_exits).await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_failed_probe_keeps_the_last_state() {
        use Health::*;
        assert_eq!(judge(Some(false), 1, false, Some(Up)), Up);
        assert_eq!(judge(Some(false), 1, false, None), Unknown);
        assert_eq!(judge(Some(false), 2, false, Some(Up)), Down);
        assert_eq!(judge(Some(false), 2, true, Some(Up)), Offline);
        assert_eq!(judge(None, 0, false, Some(Up)), Unknown);
    }

    #[test]
    fn devices_come_from_sysfs_with_sizes_when_known() {
        let dir = tempfile::tempdir().unwrap();
        for (id, missing) in [("3", "0"), ("4", "1")] {
            let d = dir.path().join(id);
            std::fs::create_dir(&d).unwrap();
            std::fs::write(d.join("missing"), missing).unwrap();
            std::fs::write(d.join("error_stats"), "write_errs 1\nread_errs 2\nflush_errs 0\n").unwrap();
        }
        let extra = root::PoolReading {
            devices: vec![root::DeviceSize { id: 3, name: Some("sdb3".into()), size: Some(9), allocated: Some(5) }],
            scrub: None,
        };
        let d = devices(dir.path(), Some(&extra)).unwrap();
        assert_eq!((d[0].name.as_deref(), d[0].errors, d[0].missing), (Some("sdb3"), 3, false));
        assert_eq!((d[1].name.as_deref(), d[1].missing), (None, true));
    }
}
