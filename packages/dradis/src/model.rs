//! What the page shows. `Snapshot` is the whole wire format: the UI's `types.ts` mirrors it.
use serde::{Deserialize, Serialize};

/// One source's latest reading. A failed read keeps the old data and sets `error`, so a
/// broken source dims its own card and nothing else.
#[derive(Clone, Debug, Serialize)]
pub struct Section<T> {
    pub data: Option<T>,
    pub error: Option<String>,
    pub updated: Option<i64>,
}

impl<T> Default for Section<T> {
    fn default() -> Self {
        Self { data: None, error: None, updated: None }
    }
}

impl<T> Section<T> {
    pub fn set(&mut self, now: i64, reading: anyhow::Result<T>) {
        match reading {
            Ok(data) => *self = Self { data: Some(data), error: None, updated: Some(now) },
            Err(e) => self.error = Some(format!("{e:#}")),
        }
    }
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Snapshot {
    pub host: String,
    pub now: i64,
    pub problems: Vec<Problem>,
    pub pools: Section<Vec<Pool>>,
    pub disks: Section<Vec<Disk>>,
    pub system: Section<System>,
    pub services: Section<Vec<ServiceStatus>>,
    pub units: Section<Units>,
    pub containers: Section<Vec<Container>>,
    pub backups: Section<Vec<Backup>>,
    pub plex: Section<Vec<Stream>>,
    pub jellyfin: Section<Vec<Stream>>,
    pub transmission: Section<Transfer>,
    pub qbittorrent: Section<Transfer>,
    pub exits: Section<Vec<Exit>>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Critical,
    Warning,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Problem {
    pub severity: Severity,
    pub title: String,
    pub detail: String,
    /// The id of the page section that explains it.
    pub target: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct Pool {
    pub name: String,
    pub mount: String,
    pub total: u64,
    pub used: u64,
    pub avail: u64,
    pub profile: String,
    pub devices: Vec<PoolDevice>,
    pub scrub: Option<Scrub>,
}

impl Pool {
    /// As df counts it: space only root could use is neither used nor available.
    pub fn percent(&self) -> f64 {
        100.0 * self.used as f64 / (self.used + self.avail).max(1) as f64
    }
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct PoolDevice {
    pub id: u32,
    pub name: Option<String>,
    pub size: Option<u64>,
    pub allocated: Option<u64>,
    pub errors: u64,
    pub missing: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Scrub {
    /// btrfs's own word: finished, running, aborted, interrupted.
    pub state: String,
    pub started: i64,
    pub errors: u64,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Disk {
    pub name: String,
    pub model: String,
    pub capacity: u64,
    pub rotational: bool,
    pub temp: i64,
    pub hours: u64,
    /// The drive's own SMART verdict.
    pub failing: bool,
    /// Scrutiny's opinion only, from failure rates seen on similar drives.
    pub suspect: bool,
    pub reasons: Vec<String>,
    /// Flash endurance left, in percent.
    pub life: Option<i64>,
    pub collected: i64,
}

pub type Series = Vec<(i64, f64)>;

#[derive(Clone, Debug, Default, Serialize)]
pub struct System {
    pub cpu: f64,
    pub iowait: f64,
    pub cores: usize,
    pub load: [f64; 3],
    pub mem_used: f64,
    pub mem_total: f64,
    pub temp: Option<f64>,
    /// Bits per second.
    pub net_in: f64,
    pub net_out: f64,
    pub uptime: u64,
    pub history: History,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct History {
    pub cpu: Series,
    /// Percent of memory.
    pub mem: Series,
    pub temp: Series,
    pub net_in: Series,
    pub net_out: Series,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Health {
    Up,
    Down,
    /// Down, on another machine that is allowed to be asleep.
    Offline,
    Unknown,
}

#[derive(Clone, Debug, Serialize)]
pub struct ServiceStatus {
    #[serde(flatten)]
    pub service: crate::config::Service,
    pub health: Health,
    pub detail: String,
    pub latency_ms: Option<u64>,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Units {
    pub failed: Vec<FailedUnit>,
    pub timers: Vec<Timer>,
    pub running: usize,
    /// Active state by unit name, for the services with nothing to probe.
    #[serde(skip)]
    pub active: std::collections::HashMap<String, String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct FailedUnit {
    pub name: String,
    pub description: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Timer {
    pub name: String,
    pub activates: String,
    pub next: Option<i64>,
    pub last: Option<i64>,
    pub running: bool,
    /// systemd's Result for the last run: success, exit-code, timeout...
    pub result: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Container {
    pub name: String,
    pub state: String,
    pub health: Option<String>,
}

/// `backup-status` output (modules/backup/backup-status.nix). Aliases rather than a rename:
/// it is read in camelCase from there and in snake_case back from the run dir.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Backup {
    pub name: String,
    pub kind: String,
    #[serde(alias = "lastSnapshot")]
    pub last_snapshot: Option<String>,
    #[serde(alias = "ageHours")]
    pub age_hours: Option<f64>,
    #[serde(alias = "maxAgeHours")]
    pub max_age_hours: f64,
    pub ok: bool,
    pub error: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Stream {
    pub title: String,
    pub user: String,
    pub player: String,
    pub paused: bool,
    pub transcoding: bool,
    pub progress: f64,
}

/// Bytes per second.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Transfer {
    pub down: f64,
    pub up: f64,
    pub active: Option<u64>,
    pub total: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Exit {
    pub slot: u64,
    pub option: String,
    pub state: String,
    pub country: Option<String>,
}
