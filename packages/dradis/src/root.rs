//! `dradis collect <fast|backups>`: the readings that need root, taken by a oneshot timer
//! and left as JSON in the run dir, so the web daemon needs neither root nor podman's socket.
use std::collections::HashMap;
use std::path::Path;
use std::process::Command;

use anyhow::{Context, bail};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::config::Config;
use crate::model::{Backup, Container, Scrub, Transfer};
use crate::parse;

/// A reading older than this means its timer stopped.
const FAST_MAX_AGE: i64 = 10 * 60;
const BACKUPS_MAX_AGE: i64 = 3 * 60 * 60;

#[derive(Default, Serialize, Deserialize)]
pub struct Fast {
    pub at: i64,
    pub containers: Vec<Container>,
    /// By mount point.
    pub pools: HashMap<String, PoolReading>,
    /// Bytes over the VPN namespace's tunnel since it came up, and the rate since the last run.
    pub vpn: Option<VpnReading>,
}

#[derive(Serialize, Deserialize)]
pub struct PoolReading {
    pub devices: Vec<DeviceSize>,
    pub scrub: Option<Scrub>,
}

#[derive(Serialize, Deserialize)]
pub struct DeviceSize {
    pub id: u32,
    pub name: Option<String>,
    pub size: Option<u64>,
    pub allocated: Option<u64>,
}

#[derive(Serialize, Deserialize)]
pub struct VpnReading {
    pub rx: u64,
    pub tx: u64,
    pub rate: Option<Transfer>,
}

#[derive(Serialize, Deserialize)]
pub struct Backups {
    pub at: i64,
    pub sources: Vec<Backup>,
}

pub fn run(cmd: &str, args: &[&str]) -> anyhow::Result<String> {
    let out = Command::new(cmd).args(args).output().with_context(|| format!("running {cmd}"))?;
    if !out.status.success() {
        bail!("{cmd} {}: {}", args.join(" "), String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

pub fn collect(cfg: &Config, what: &str) -> anyhow::Result<()> {
    let now = chrono::Utc::now().timestamp();
    match what {
        "fast" => {
            let path = cfg.run_dir.join("fast.json");
            let previous = read::<Fast>(&path).ok();
            write(&path, &fast(cfg, now, previous)?)
        }
        "backups" => {
            let sources = serde_json::from_str(&run("backup-status", &[])?).context("backup-status output")?;
            write(&cfg.run_dir.join("backups.json"), &Backups { at: now, sources })
        }
        other => bail!("unknown collection {other}"),
    }
}

fn fast(cfg: &Config, now: i64, previous: Option<Fast>) -> anyhow::Result<Fast> {
    let mut out = Fast {
        at: now,
        containers: parse::containers(&run("podman", &["ps", "-a", "--format", "json"])?)?,
        ..Default::default()
    };
    for p in &cfg.pools {
        let devices = parse::device_usage(&run("btrfs", &["device", "usage", "-b", &p.mount])?);
        let reading = PoolReading {
            devices: devices
                .into_iter()
                .map(|d| DeviceSize { id: d.id, name: d.name, size: d.size, allocated: d.allocated })
                .collect(),
            scrub: parse::scrub(&run("btrfs", &["scrub", "status", "-R", &p.mount])?),
        };
        out.pools.insert(p.mount.clone(), reading);
    }
    // The tunnel may be down; that costs the one number, not the whole reading.
    let link = run("ip", &["-n", &cfg.vpn_namespace, "-j", "-s", "link", "show", "type", "wireguard"]);
    match link.and_then(|t| parse::link_bytes(&t)) {
        Ok((rx, tx)) => {
            let rate = previous.and_then(|p| rate(p.at, &p.vpn?, now, rx, tx));
            out.vpn = Some(VpnReading { rx, tx, rate });
        }
        Err(e) => eprintln!("vpn traffic: {e:#}"),
    }
    Ok(out)
}

fn rate(then: i64, old: &VpnReading, now: i64, rx: u64, tx: u64) -> Option<Transfer> {
    let secs = (now - then) as f64;
    // Counters restart with the tunnel.
    if secs <= 0.0 || rx < old.rx || tx < old.tx {
        return None;
    }
    Some(Transfer { down: (rx - old.rx) as f64 / secs, up: (tx - old.tx) as f64 / secs, ..Default::default() })
}

fn write<T: Serialize>(path: &Path, value: &T) -> anyhow::Result<()> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, serde_json::to_vec(value)?).with_context(|| tmp.display().to_string())?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

fn read<T: DeserializeOwned>(path: &Path) -> anyhow::Result<T> {
    let text = std::fs::read(path).with_context(|| format!("no reading yet ({})", path.display()))?;
    Ok(serde_json::from_slice(&text)?)
}

pub fn read_fast(cfg: &Config, now: i64) -> anyhow::Result<Fast> {
    let r: Fast = read(&cfg.run_dir.join("fast.json"))?;
    fresh(r.at, now, FAST_MAX_AGE)?;
    Ok(r)
}

pub fn read_backups(cfg: &Config, now: i64) -> anyhow::Result<Vec<Backup>> {
    let r: Backups = read(&cfg.run_dir.join("backups.json"))?;
    fresh(r.at, now, BACKUPS_MAX_AGE)?;
    Ok(r.sources)
}

fn fresh(at: i64, now: i64, max: i64) -> anyhow::Result<()> {
    if now - at > max {
        bail!("last reading is {} minutes old", (now - at) / 60);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rate_needs_a_continuous_counter() {
        let old = VpnReading { rx: 100, tx: 0, rate: None };
        assert_eq!(rate(0, &old, 10, 1100, 50).unwrap().down, 100.0);
        assert_eq!(rate(0, &old, 10, 50, 50), None);
        assert_eq!(rate(10, &old, 10, 200, 50), None);
    }

    #[test]
    fn backups_survive_the_run_dir() {
        let status = r#"[{"name":"ovh","kind":"rustic","lastSnapshot":"2026-12-27T04:40:31-05:00",
            "ageHours":10.5,"maxAgeHours":192,"ok":true,"error":null}]"#;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("backups.json");
        write(&path, &Backups { at: 0, sources: serde_json::from_str(status).unwrap() }).unwrap();
        let back = read::<Backups>(&path).unwrap().sources;
        assert_eq!((back[0].age_hours, back[0].max_age_hours), (Some(10.5), 192.0));
    }

    #[test]
    fn a_stale_reading_is_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("fast.json");
        write(&path, &Fast { at: 1000, ..Default::default() }).unwrap();
        assert!(fresh(read::<Fast>(&path).unwrap().at, 1000 + FAST_MAX_AGE, FAST_MAX_AGE).is_ok());
        assert!(fresh(1000, 1001 + FAST_MAX_AGE, FAST_MAX_AGE).is_err());
    }
}
