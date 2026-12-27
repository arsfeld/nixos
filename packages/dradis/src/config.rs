//! `DRADIS_CONFIG`: the JSON that modules/hosts/galactica/services/dradis.nix generates.
use std::path::PathBuf;

use anyhow::Context;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize)]
pub struct Config {
    pub host: String,
    pub pools: Vec<PoolConfig>,
    pub services: Vec<Service>,
    /// Where the root collector writes, and the daemon reads.
    #[serde(default = "run_dir")]
    pub run_dir: PathBuf,
    pub netdata: String,
    pub net_interface: String,
    /// Netdata's CPU package temperature chart.
    pub temp_chart: String,
    pub scrutiny: String,
    pub tautulli: String,
    pub jellyfin: String,
    pub transmission: String,
    pub pia_exits: String,
    /// The network namespace whose WireGuard traffic stands for qBittorrent.
    pub vpn_namespace: String,
}

fn run_dir() -> PathBuf {
    "/run/dradis".into()
}

#[derive(Clone, Debug, Deserialize)]
pub struct PoolConfig {
    pub name: String,
    pub mount: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Service {
    pub name: String,
    pub title: String,
    pub category: String,
    pub icon: Option<String>,
    pub url: Option<String>,
    #[serde(skip_serializing)]
    pub probe: Option<String>,
    pub unit: Option<String>,
    /// Runs on another machine, so being down is not galactica's problem.
    #[serde(default)]
    pub remote: bool,
}

impl Config {
    pub fn load() -> anyhow::Result<Self> {
        let path = std::env::var("DRADIS_CONFIG").context("DRADIS_CONFIG is not set")?;
        let text = std::fs::read_to_string(&path).with_context(|| path.clone())?;
        serde_json::from_str(&text).with_context(|| path)
    }
}
