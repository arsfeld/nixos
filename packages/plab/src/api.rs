//! The JSON the app reads: a section's list, a search, recent grabs, and the jobs. Pure:
//! the handlers in `web` gather the data, these functions shape it. Every rule about a
//! topic (its labels, rank, production class, status) is decided here, never in the app.

use crate::db::{Db, DownloadRow, GrabEntry, GrabReason, JobRunRow, Listed, Listing, Section};
use crate::images::key;
use crate::jobs;
use crate::labels::labels;
use crate::monitor::{JobLive, Line, LiveState, Monitor};
use crate::provenance::{self, Failure, Status};
use crate::same::{self, Owned, SceneSig};
use serde::Serialize;
use std::collections::{HashMap, HashSet};

/// Seeders count for more or less by how the release was produced, so mass-produced releases
/// sink below amateur and artistic ones. Unclassified counts as 1.0.
fn weight(class: Option<&str>) -> f64 {
    match class {
        Some("amateur") => 1.5,
        Some("pro_artistic") => 1.0,
        Some("industrial") => 0.25,
        _ => 1.0,
    }
}

pub fn production(t: &Listed) -> Option<&str> {
    t.topic.production.as_ref().map(|p| p.class.as_str())
}

/// A production class as the page names it (its badge and Production filter).
fn production_name(class: Option<&str>) -> Option<&'static str> {
    match class {
        Some("amateur") => Some("amateur"),
        Some("pro_artistic") => Some("artistic"),
        Some("industrial") => Some("industrial"),
        _ => None,
    }
}

pub fn score(t: &Listed) -> f64 {
    t.topic.row.seeders as f64 * weight(production(t))
}

/// What became of the downloads the app shows: plab's by topic, and recent grabs.
#[derive(Debug, Default)]
pub struct Downloads {
    pub by_topic: HashMap<u64, Status>,
    /// Every recent download's status by its id: a grab has no topic to key it by.
    pub by_download: HashMap<i64, Status>,
    pub grabs: Vec<(DownloadRow, Status)>,
    /// Stash's web address, for links to a download's scenes; None gives no links.
    pub stash: Option<String>,
}

impl Downloads {
    pub(crate) fn link(&self, s: &Status) -> Option<String> {
        provenance::stash_link(self.stash.as_deref()?, s)
    }

    pub fn status_of(&self, s: &Status) -> StatusDto {
        status(s, self.link(s))
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum StatusDto {
    Queued,
    Downloading {
        percent: u8,
    },
    Added,
    InStash {
        link: Option<String>,
        /// The Stash scene ids, for the Watch button.
        scenes: Vec<String>,
    },
    Identified {
        label: String,
        more: usize,
        guess: bool,
        link: Option<String>,
        scenes: Vec<String>,
    },
    Failed {
        reason: &'static str,
        detail: String,
    },
    /// Its scenes were deleted from plab.
    Deleted,
}

pub fn status(s: &Status, link: Option<String>) -> StatusDto {
    match s {
        Status::Queued => StatusDto::Queued,
        Status::Downloading(p) => StatusDto::Downloading { percent: *p },
        Status::Added => StatusDto::Added,
        Status::InStash { scenes, .. } => StatusDto::InStash {
            link,
            scenes: scenes.clone(),
        },
        Status::Identified {
            label,
            more,
            guess,
            scenes,
            ..
        } => StatusDto::Identified {
            label: label.clone(),
            more: *more,
            guess: *guess,
            link,
            scenes: scenes.clone(),
        },
        Status::Failed(f) => {
            let (reason, detail) = match f {
                Failure::Transmission(why) => ("download", why.clone()),
                Failure::Identify => ("identify", "identify found nothing or gave up".into()),
                Failure::Lost => ("lost", "the torrent is gone and no scene came of it".into()),
            };
            StatusDto::Failed { reason, detail }
        }
        Status::Deleted => StatusDto::Deleted,
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopicDto {
    pub id: u64,
    pub title: String,
    pub name: String,
    pub studio: Option<String>,
    pub quality: Option<String>,
    pub category: &'static str,
    pub production: Option<&'static str>,
    pub tags: Vec<String>,
    pub filters: Vec<String>,
    pub size: u64,
    pub seeders: u32,
    pub leechers: u32,
    pub added: i64,
    /// None: a live search result whose images come lazily through /api/thumb.
    pub images: Option<Vec<String>>,
    pub state: &'static str,
    pub status: Option<StatusDto>,
    /// The indexer a release from another indexer came from; None for the tracker's own.
    pub source: Option<String>,
    /// That release's page; None for the tracker's own (the app builds the tracker link).
    pub link: Option<String>,
    /// "tracker", or the external release's kind: "torrent" or "album".
    pub kind: &'static str,
    /// An album's file count.
    pub files: Option<u32>,
    /// An album's videos and images, counted from its pages; None until counted.
    pub video_count: Option<u32>,
    pub image_count: Option<u32>,
    /// The scene's other releases, on this tab or the other: one card per scene.
    pub also: Vec<AlsoDto>,
    /// The download that already has this scene, through this release or another.
    pub owned_by: Option<i64>,
}

/// Another release of a card's scene, for its own Add and Stream.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlsoDto {
    pub id: u64,
    /// The indexer; None for the tracker's own.
    pub source: Option<String>,
    pub seeders: u32,
    pub size: u64,
    pub quality: Option<String>,
    pub link: Option<String>,
    pub state: &'static str,
}

#[derive(Debug, Serialize)]
pub struct SearchReply {
    pub query: String,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListDto {
    pub now: i64,
    pub section: &'static str,
    pub updated: i64,
    pub topic_url: String,
    /// The filter file's names, in file order.
    pub curated_filters: Vec<String>,
    /// Queued and not yet added.
    pub pending: usize,
    pub topics: Vec<TopicDto>,
    #[serde(flatten)]
    pub search: Option<SearchReply>,
}

#[allow(clippy::too_many_arguments)] // one argument per input of the page; a struct would only rename them
pub fn list(
    listing: &Listing,
    others: &[Listed],
    owned: &Owned,
    noise: &[String],
    added: &HashSet<u64>,
    queued: &HashSet<u64>,
    now: i64,
    section: Section,
    downloads: &Downloads,
    search: Option<SearchReply>,
    externals: &HashMap<u64, crate::db::External>,
) -> ListDto {
    // A stable sort, descending: equal scores keep the tracker's order.
    let mut topics: Vec<&Listed> = listing.topics.iter().collect();
    topics.sort_by(|a, b| score(b).partial_cmp(&score(a)).unwrap());
    let mine = topics.len();
    // This tab's topics, then the other tab's: a scene on both is one card, on the tab of
    // its best release.
    let pool: Vec<&Listed> = topics.into_iter().chain(others).collect();
    // Albums carry no dates and games are not scenes: neither is ever grouped.
    let grouped = !matches!(section, Section::Albums | Section::Games);
    let sigs: Vec<Option<SceneSig>> = pool
        .iter()
        .map(|l| {
            let id = l.topic.row.id;
            let album = externals
                .get(&id)
                .is_some_and(|e| e.kind == crate::db::Kind::Album);
            (grouped && !album)
                .then(|| same::sig(&l.topic.row.title, noise, &[]))
                .flatten()
        })
        .collect();
    let mut cards: HashMap<usize, Vec<usize>> = HashMap::new();
    for group in same::groups(&sigs) {
        let winner = best(&group, &pool);
        if winner < mine {
            cards.insert(winner, group);
        }
    }
    let topics = (0..mine)
        .filter_map(|i| {
            let group = cards.get(&i)?;
            let dto = |m: usize| topic(pool[m], added, queued, downloads, externals);
            let mut card = dto(i);
            let rest = || group.iter().copied().filter(|&m| m != i);
            for m in rest() {
                for f in &pool[m].filters {
                    if !card.filters.contains(f) {
                        card.filters.push(f.clone());
                    }
                }
            }
            card.owned_by = std::iter::once(i)
                .chain(rest())
                .find_map(|m| owned.other_than(card.id, pool[m].topic.row.id, sigs[m].as_ref()))
                .or_else(|| {
                    std::iter::once(i)
                        .chain(rest())
                        .find_map(|m| owned.by_grab(&pool[m].topic.row.title))
                });
            if let Some(d) = card.owned_by
                && card.status.is_none()
            {
                card.status = Some(
                    downloads
                        .by_download
                        .get(&d)
                        .map_or(StatusDto::Added, |s| downloads.status_of(s)),
                );
            }
            card.also = rest()
                .map(|m| {
                    let t = dto(m);
                    AlsoDto {
                        id: t.id,
                        source: t.source,
                        seeders: t.seeders,
                        size: t.size,
                        quality: t.quality,
                        link: t.link,
                        state: t.state,
                    }
                })
                .collect();
            Some(card)
        })
        .collect();
    ListDto {
        now,
        section: section.as_str(),
        updated: listing.updated,
        topic_url: crate::site::get().topic_url(),
        curated_filters: listing.filters.clone(),
        pending: queued.difference(added).count(),
        topics,
        search,
    }
}

/// A group's card: the tracker's own release if it has one, then the best seeded; the
/// first member on a tie.
fn best(group: &[usize], pool: &[&Listed]) -> usize {
    let rank = |m: usize| {
        let row = &pool[m].topic.row;
        (!crate::db::is_external(row.id), row.seeders)
    };
    let mut winner = group[0];
    for &m in &group[1..] {
        if rank(m) > rank(winner) {
            winner = m;
        }
    }
    winner
}

pub(crate) fn topic(
    t: &Listed,
    added: &HashSet<u64>,
    queued: &HashSet<u64>,
    downloads: &Downloads,
    externals: &HashMap<u64, crate::db::External>,
) -> TopicDto {
    let row = &t.topic.row;
    let ext = externals.get(&row.id);
    let l = labels(&row.title, row.forum);
    let state = if added.contains(&row.id) {
        "added"
    } else if queued.contains(&row.id) {
        "queued"
    } else {
        ""
    };
    TopicDto {
        id: row.id,
        title: row.title.clone(),
        name: l.name,
        studio: l.studio,
        quality: l.quality,
        category: l.category,
        production: production_name(production(t)),
        tags: l.tags,
        filters: t.filters.clone(),
        size: row.size,
        seeders: row.seeders,
        leechers: row.leechers,
        added: row.added,
        images: t
            .topic
            .images
            .as_ref()
            .map(|v| v.iter().map(|u| key(u)).collect()),
        state,
        status: downloads
            .by_topic
            .get(&row.id)
            .map(|s| downloads.status_of(s)),
        source: ext.map(|e| e.indexer.clone()),
        link: ext
            .and_then(|e| e.info_url.as_deref())
            .filter(|u| is_http_url(u))
            .map(str::to_owned),
        kind: match ext.map(|e| e.kind) {
            None => "tracker",
            Some(crate::db::Kind::Torrent) => "torrent",
            Some(crate::db::Kind::Album) => "album",
        },
        files: ext.and_then(|e| e.files),
        video_count: ext.and_then(|e| e.videos),
        image_count: ext.and_then(|e| e.images),
        also: vec![],
        owned_by: None,
    }
}

/// An indexer's page address is untrusted; only web schemes may reach an href.
fn is_http_url(u: &str) -> bool {
    let u = u.trim_start().to_ascii_lowercase();
    u.starts_with("http://") || u.starts_with("https://")
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GrabDto {
    pub studio: Option<String>,
    pub title: String,
    pub added_at: Option<i64>,
    pub status: StatusDto,
}

#[derive(Debug, Serialize)]
pub struct GrabsDto {
    pub now: i64,
    pub grabs: Vec<GrabDto>,
}

pub fn grabs(d: &Downloads, now: i64) -> GrabsDto {
    GrabsDto {
        now,
        grabs: d
            .grabs
            .iter()
            .map(|(r, s)| GrabDto {
                studio: r.studio.clone(),
                title: r.release_title.clone(),
                added_at: r.added_at,
                status: d.status_of(s),
            })
            .collect(),
    }
}

/// One grab on the Grabs tab: what it was, and why the grab job took it.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GrabLogDto {
    pub studio: String,
    pub title: String,
    /// Unix time of the grab; None if the recorded time does not parse.
    pub at: Option<i64>,
    /// The scene keys that marked it new.
    pub keys: Vec<String>,
    /// The search and the copy that won; None for grabs older than the record.
    pub reason: Option<GrabReason>,
    /// None for a grab with no download (imported from vault-grab) or too old to track.
    pub status: Option<StatusDto>,
    /// The Stash scenes it became; the web handler looks them up and sends them as cards.
    #[serde(skip)]
    pub scene_ids: Vec<String>,
    /// Its release folders, for finding its scenes by path when none is linked.
    #[serde(skip)]
    pub folders: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct GrabLogsDto {
    pub now: i64,
    pub grabs: Vec<GrabLogDto>,
}

pub fn grab_log(entries: Vec<GrabEntry>, d: &Downloads, now: i64) -> GrabLogsDto {
    GrabLogsDto {
        now,
        grabs: entries
            .into_iter()
            .map(|e| GrabLogDto {
                at: chrono::DateTime::parse_from_rfc3339(&e.at)
                    .ok()
                    .map(|t| t.timestamp()),
                status: e
                    .download_id
                    .and_then(|id| d.by_download.get(&id))
                    .map(|s| d.status_of(s)),
                studio: e.studio,
                title: e.title,
                keys: e.keys,
                reason: e.reason,
                scene_ids: e.scene_ids,
                folders: e.folders,
            })
            .collect(),
    }
}

/// One job as the jobs spec's `/jobs.json` entry; its keys are that spec's, unchanged.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct JobDto {
    pub name: String,
    pub state: &'static str,
    pub since: Option<i64>,
    pub pending: Option<usize>,
    pub restart_at: Option<i64>,
    pub next: Option<i64>,
    pub step: Option<Line>,
    pub progress: Option<(u64, u64)>,
    pub lines: Vec<Line>,
    pub runs: Vec<JobRunRow>,
}

#[derive(Debug, Serialize)]
pub struct JobsDto {
    pub now: i64,
    pub jobs: Vec<JobDto>,
}

/// Runs shown per job.
const RUNS: usize = 10;

pub fn job(name: &str, live: &JobLive, db: &Db, now: i64) -> JobDto {
    let (state, since, pending, restart_at) = match live.state {
        LiveState::Idle => ("idle", None, None, None),
        LiveState::Running { since } => ("running", Some(since), None, None),
        LiveState::Watching { pending } => ("watching", None, Some(pending), None),
        LiveState::Restarting { at } => ("restarting", None, None, Some(at)),
    };
    // A failed history read still serves the live state.
    let runs = db.job_history(name, RUNS).unwrap_or_else(|e| {
        tracing::info!(job = "web", "job history {name}: {e:#}");
        vec![]
    });
    JobDto {
        name: name.to_string(),
        state,
        since,
        pending,
        restart_at,
        next: jobs::schedule(name).map(|s| jobs::next_slot(s, now)),
        step: live.step.clone(),
        progress: live.progress,
        lines: live.lines.iter().cloned().collect(),
        runs,
    }
}

pub fn jobs(m: &Monitor, db: &Db, now: i64) -> JobsDto {
    JobsDto {
        now,
        jobs: m
            .snapshot()
            .iter()
            .map(|(n, l)| job(n, l, db, now))
            .collect(),
    }
}

#[cfg(test)]
#[path = "api_tests.rs"]
mod tests;
