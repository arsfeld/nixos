//! The `curated` job, daily: every curated filter's terms searched on the tracker over
//! `WINDOW_DAYS`, and the terms marked `@` through Prowlarr's other indexers. Releases
//! from other indexers are collapsed to one per release, dropped when the tracker has
//! them, classified (the down-ranked class is dropped) and given scene images when the
//! scene database knows them. The hits replace `curated_hit`; then the Indexers and Albums
//! lists and the Tracker list are rebuilt so they show at once. Terms marked `%` are also
//! searched on the album index, whose albums are linked to, never classified or looked
//! up.

use crate::backends::Backends;
use std::collections::{HashMap, HashSet};

use anyhow::{Context, bail};
use tracing::{info, warn};

use crate::album_files::AlbumFiles;
use crate::albums::AlbumIndex;
use crate::db::{CuratedHit, Kind, Listed, NewExternal, Section, Topic};
use crate::external::{Candidate, collapse, scene_query, words};
use crate::filters::{FilterTerms, load_excludes, load_filter_terms};
use crate::labels::term_label;
use crate::llm::Classify;
use crate::plab::{CLASSIFY_FAILURE_LIMIT, Ctx, ensure_image, refresh};
use crate::prowlarr::ProwlarrResult;
use crate::same::{SceneSig, duplicate, sig};
use crate::scenes::{SceneDb, accept};
use crate::sources::Sources;
use crate::tracker::forums::{self, category};
use crate::tracker::parse::Row;
use crate::tracker::{TrackerApi, TrackerError};

pub const WINDOW_DAYS: u32 = 32;
/// Tracker results per term.
const PER_TERM: usize = 20;
/// The production class whose releases from other indexers are not shown.
pub const DOWN_RANKED: &str = "industrial";

/// Album counts that may fail in a row before a run stops counting: a host that hangs
/// would otherwise cost 30 s per album and hold back the whole curated run.
const COUNT_FAILURES_MAX: u32 = 3;

/// What the external pass needs besides `Ctx`.
pub struct Elsewhere<'a> {
    pub sources: &'a Sources,
    pub scenes: Option<&'a SceneDb>,
    /// None: `%` terms are searched nowhere else.
    pub albums: Option<&'a AlbumIndex>,
    /// None: no album is counted; one counted earlier with no video is still dropped.
    pub files: Option<&'a AlbumFiles>,
}

pub async fn run_curated<B: Backends, K: Classify>(
    ctx: &Ctx<'_, B>,
    classify: Option<&K>,
    elsewhere: Option<Elsewhere<'_>>,
    now: i64,
) -> anyhow::Result<()> {
    let filters = load_filter_terms(ctx.filter_file, Some(ctx.state_dir));
    let excludes = load_excludes(ctx.exclude_file, Some(ctx.state_dir));
    let forums = forums::forums();
    let mut topics: Vec<Topic> = vec![];
    let mut hits: Vec<CuratedHit> = vec![];
    let mut seen: HashSet<(u64, String)> = HashSet::new();
    // filter name -> the tracker titles it found, for the duplicate check
    let mut tracker_titles: HashMap<String, Vec<String>> = HashMap::new();
    let total: usize = filters.iter().map(|(_, t)| t.len()).sum();
    let mut done = 0usize;
    for (name, terms) in &filters {
        for term in terms {
            done += 1;
            info!(done, total, "search {:?}", term.text);
            tokio::time::sleep(ctx.delay).await;
            let results = match ctx
                .tracker
                .search(
                    &term.text,
                    &forums,
                    Some(WINDOW_DAYS),
                    PER_TERM,
                    &excludes,
                    None,
                )
                .await
            {
                Ok(r) => r,
                Err(e @ TrackerError::Login(_)) => return Err(e.into()),
                // One failed search must not sink the run.
                Err(e) => {
                    warn!("search failed for {:?}: {e}", term.text);
                    continue;
                }
            };
            for r in results {
                tracker_titles
                    .entry(name.clone())
                    .or_default()
                    .push(r.title.clone());
                if seen.insert((r.id, name.clone())) {
                    hits.push(CuratedHit {
                        topic_id: r.id,
                        filter: name.clone(),
                        reason: term_label(&term.text),
                    });
                }
                topics.push(Topic {
                    row: r,
                    images: None,
                    production: None,
                });
            }
        }
    }
    if let Some(e) = elsewhere.as_ref() {
        match external_pass(ctx, classify, e, &filters, &tracker_titles, &excludes, now).await {
            Ok((t, h)) => {
                topics.extend(t);
                hits.extend(
                    h.into_iter()
                        .filter(|h| seen.insert((h.topic_id, h.filter.clone()))),
                );
            }
            // The tracker's hits are still stored.
            Err(err) => warn!("other indexers skipped: {err:#}"),
        }
    }
    if filters.iter().any(|(_, t)| t.iter().any(|t| t.albums)) {
        match elsewhere.as_ref().and_then(|e| e.albums) {
            Some(index) => match album_pass(
                ctx,
                index,
                elsewhere.as_ref().and_then(|e| e.files),
                &filters,
                &excludes,
                now,
            )
            .await
            {
                Ok((t, h)) => {
                    topics.extend(t);
                    hits.extend(
                        h.into_iter()
                            .filter(|h| seen.insert((h.topic_id, h.filter.clone()))),
                    );
                }
                Err(err) => warn!("album index skipped: {err:#}"),
            },
            None => warn!("filter terms are marked % but plab-sources names no album_index_url"),
        }
    }
    ctx.db.save_curated(&topics, &hits, now)?;
    info!("curated: {} hits", hits.len());
    rebuild_external(ctx, now).await?;
    refresh(ctx, Section::Video, classify, now).await
}

/// Albums have no seeders and the index shows no dates, so order by `added`, then round-robin over terms.
fn newest_first_interleaved(listed: &mut Vec<Listed>) {
    let mut seen: HashMap<Option<String>, usize> = HashMap::new();
    let mut ranked: Vec<(usize, Listed)> = std::mem::take(listed)
        .into_iter()
        .map(|l| {
            let n = seen.entry(l.curated_reason.clone()).or_insert(0);
            *n += 1;
            (*n - 1, l)
        })
        .collect();
    ranked.sort_by_key(|(r, l)| (std::cmp::Reverse(l.topic.row.added), *r));
    listed.extend(ranked.into_iter().map(|(_, l)| l));
}

/// The Indexers and Albums lists, rebuilt from the stored curated hits. No tracker page is fetched:
/// their releases carry only the images the curated job gave them. A filter is named on a
/// list only when the list holds one of its hits.
pub async fn rebuild_external<B: Backends>(ctx: &Ctx<'_, B>, now: i64) -> anyhow::Result<()> {
    let order: Vec<String> = load_filter_terms(ctx.filter_file, Some(ctx.state_dir))
        .into_iter()
        .map(|(name, _)| name)
        .collect();
    let rank = |f: &String| order.iter().position(|n| n == f).unwrap_or(usize::MAX);
    let hits = ctx.db.curated_hits()?;
    for (section, kind) in [
        (Section::Indexers, Kind::Torrent),
        (Section::Albums, Kind::Album),
    ] {
        let mut listed: Vec<Listed> = vec![];
        let mut at: HashMap<u64, usize> = HashMap::new();
        for h in hits.iter().filter(|h| h.kind == Some(kind)) {
            match at.get(&h.topic.row.id) {
                Some(&i) => {
                    if !listed[i].filters.contains(&h.filter) {
                        listed[i].filters.push(h.filter.clone());
                    }
                }
                None => {
                    at.insert(h.topic.row.id, listed.len());
                    listed.push(Listed {
                        topic: h.topic.clone(),
                        filters: vec![h.filter.clone()],
                        curated_reason: Some(h.reason.clone()),
                    });
                }
            }
        }
        newest_first_interleaved(&mut listed);
        for l in &mut listed {
            l.filters.sort_by_key(rank);
            if let Some(first) = l.topic.images.as_ref().and_then(|v| v.first())
                && let Err(e) = ensure_image(ctx.tracker, ctx.images, first).await
            {
                warn!("image {first}: {e:#}");
            }
        }
        let names: Vec<String> = order
            .iter()
            .filter(|n| listed.iter().any(|l| l.filters.contains(n)))
            .cloned()
            .collect();
        ctx.db.save_listing(section, &listed, &names, now)?;
        crate::events::publish(crate::events::Event::Listing {
            section: section.as_str(),
        });
        info!("rebuilt {}: {} releases", section.as_str(), listed.len());
    }
    Ok(())
}

/// Every `%` term searched on the album index. An album's age is from plab's first sight
/// of it (the index shows no dates); one first seen more than `WINDOW_DAYS` ago is not a
/// hit. No classification and no scene lookup: album names are free text. With `files`,
/// an album is counted from its pages when new or when its file count changed, and one
/// counted with no video is dropped; an uncounted one is listed.
async fn album_pass<B: Backends>(
    ctx: &Ctx<'_, B>,
    index: &AlbumIndex,
    files: Option<&AlbumFiles>,
    filters: &FilterTerms,
    excludes: &crate::filters::Excludes,
    now: i64,
) -> anyhow::Result<(Vec<Topic>, Vec<CuratedHit>)> {
    let cutoff = now - i64::from(WINDOW_DAYS) * 86400;
    let mut topics = vec![];
    let mut hits = vec![];
    let mut kept: HashSet<u64> = HashSet::new();
    let mut failures = 0u32;
    for (name, terms) in filters {
        for term in terms.iter().filter(|t| t.albums) {
            tokio::time::sleep(ctx.delay).await;
            let page = match index.search(&term.text).await {
                Ok(p) => p,
                Err(err) => {
                    warn!("album index: search failed for {:?}: {err:#}", term.text);
                    continue;
                }
            };
            if page.looks_broken() {
                warn!(
                    "album index: no album read for {:?} although the page is not empty; has its layout changed?",
                    term.text
                );
            }
            for a in page.albums {
                // Album names are image sets, not scenes: the patterns apply, the hide rule does not.
                if excludes.pattern_excluded(&a.name) {
                    continue;
                }
                let id = ctx.db.upsert_external(&NewExternal {
                    indexer: index.label(),
                    guid: &a.id,
                    link: &a.href,
                    info_url: Some(&a.href),
                    kind: Kind::Album,
                    files: Some(a.files),
                    seen: now,
                })?;
                let Some(mut row) = ctx.db.external(id)? else {
                    continue;
                };
                if row.first_seen < cutoff {
                    continue;
                }
                if let Some(files) = files
                    && row.needs_count()
                    && failures < COUNT_FAILURES_MAX
                {
                    tokio::time::sleep(ctx.delay).await;
                    match files.count(&a.href, a.files, ctx.delay).await {
                        Ok(c) => {
                            ctx.db.set_media_count(id, c, a.files)?;
                            row = ctx.db.external(id)?.unwrap_or(row);
                            failures = 0;
                        }
                        Err(err) => {
                            warn!("album files: count failed for {}: {err:#}", a.id);
                            failures += 1;
                            if failures == COUNT_FAILURES_MAX {
                                warn!(
                                    "album files: {failures} counts failed in a row; no more this run"
                                );
                            }
                        }
                    }
                }
                // A count made before the index listed more files is stale: list the album.
                if row.videos == Some(0) && !row.needs_count() {
                    continue;
                }
                let first_seen = row.first_seen;
                hits.push(CuratedHit {
                    topic_id: id,
                    filter: name.clone(),
                    reason: term_label(&term.text),
                });
                if !kept.insert(id) {
                    continue;
                }
                let stored = ctx
                    .db
                    .topic(id)?
                    .and_then(|t| t.images)
                    .filter(|v| !v.is_empty());
                topics.push(Topic {
                    row: Row {
                        id,
                        title: a.name,
                        forum: 0,
                        size: 0,
                        seeders: 0,
                        leechers: 0,
                        completed: 0,
                        added: first_seen,
                    },
                    images: stored.or_else(|| a.thumb.map(|u| vec![u])),
                    production: None,
                });
            }
        }
    }
    Ok((topics, hits))
}

pub(crate) fn candidate(r: &ProwlarrResult, cutoff: i64) -> Option<Candidate> {
    if r.protocol.as_deref() != Some("torrent") {
        return None;
    }
    let published = chrono::DateTime::parse_from_rfc3339(r.publish_date.as_deref()?)
        .ok()?
        .timestamp();
    if published < cutoff {
        return None;
    }
    Some(Candidate {
        indexer: r.indexer.clone()?,
        guid: r.guid.clone()?,
        link: r.download_url.clone()?,
        info_url: r.info_url.clone(),
        title: r.title.clone()?,
        size: r.size.unwrap_or(0.0) as u64,
        seeders: r.seeders.unwrap_or(0.0) as u32,
        leechers: r.leechers.unwrap_or(0.0) as u32,
        published,
    })
}

async fn external_pass<B: Backends, K: Classify>(
    ctx: &Ctx<'_, B>,
    classify: Option<&K>,
    e: &Elsewhere<'_>,
    filters: &FilterTerms,
    tracker_titles: &HashMap<String, Vec<String>>,
    excludes: &crate::filters::Excludes,
    now: i64,
) -> anyhow::Result<(Vec<Topic>, Vec<CuratedHit>)> {
    if !filters
        .iter()
        .any(|(_, terms)| terms.iter().any(|t| t.elsewhere))
    {
        return Ok((vec![], vec![]));
    }
    if e.sources.categories.is_empty() {
        info!("plab-sources names no categories: other indexers are not searched");
        return Ok((vec![], vec![]));
    }
    let prowlarr = ctx.prowlarr.context("Prowlarr is not configured")?;
    let classify = classify
        .context("no classifier: releases from other indexers are shown only classified")?;
    let ids: Vec<u32> = prowlarr
        .indexers()
        .await?
        .into_iter()
        .filter(|i| i.enable && i.protocol == "torrent")
        .filter(|i| e.sources.primary_indexer.as_deref() != Some(i.name.as_str()))
        .map(|i| i.id)
        .collect();
    if ids.is_empty() {
        bail!("no enabled indexer besides the tracker's");
    }
    let cutoff = now - i64::from(WINDOW_DAYS) * 86400;
    let noise = &e.sources.noise;
    let mut topics = vec![];
    let mut hits = vec![];
    let mut classify_failures = 0u32;
    for (name, terms) in filters {
        let titles: Vec<&str> = tracker_titles
            .get(name)
            .map(|v| v.iter().map(String::as_str).collect())
            .unwrap_or_default();
        for term in terms.iter().filter(|t| t.elsewhere) {
            // The term's own words are in every title it finds, so they never link two.
            let stop_words = words(&term.text, &[]);
            let stop: Vec<&str> = stop_words.iter().map(String::as_str).collect();
            let tracker: Vec<SceneSig> =
                titles.iter().filter_map(|t| sig(t, noise, &stop)).collect();
            let results = match prowlarr
                .search_in(&term.text, &e.sources.categories, &ids)
                .await
            {
                Ok(r) => r,
                Err(err) => {
                    warn!("other indexers: search failed for {:?}: {err:#}", term.text);
                    continue;
                }
            };
            let found: Vec<Candidate> = results
                .iter()
                .filter_map(|r| candidate(r, cutoff))
                // The tracker applies the exclude list to its own searches; these never
                // pass through it, so apply it here, before anything is classified.
                .filter(|c| !excludes.excluded(&c.title))
                .collect();
            for c in collapse(found, noise) {
                if duplicate(&c.title, &tracker, noise, &stop) {
                    continue;
                }
                let id = ctx.db.upsert_external(&NewExternal {
                    indexer: &c.indexer,
                    guid: &c.guid,
                    link: &c.link,
                    info_url: c.info_url.as_deref(),
                    kind: Kind::Torrent,
                    files: None,
                    seen: now,
                })?;
                let known = ctx.db.topic(id)?;
                let production = match known.as_ref().and_then(|t| t.production.clone()) {
                    Some(p) => p,
                    None if classify_failures >= CLASSIFY_FAILURE_LIMIT => continue,
                    None => match classify.classify(&c.title, category(0)).await {
                        Ok(p) => {
                            classify_failures = 0;
                            p
                        }
                        // Held back until the next run: never shown unclassified.
                        Err(err) => {
                            classify_failures += 1;
                            warn!("classify {:?}: {err:#}", c.title);
                            continue;
                        }
                    },
                };
                if production.class == DOWN_RANKED {
                    continue;
                }
                let mut images = known.and_then(|t| t.images).filter(|v| !v.is_empty());
                if images.is_none()
                    && let Some(scenes) = e.scenes
                {
                    match scenes.search(&scene_query(&c.title, noise)).await {
                        Ok(Some(hit))
                            if accept(&hit, &term.text, &c.title) && !hit.images.is_empty() =>
                        {
                            ctx.db.set_scene(id, &hit.id)?;
                            if let Err(err) =
                                ensure_image(ctx.tracker, ctx.images, &hit.images[0]).await
                            {
                                warn!("image {}: {err:#}", hit.images[0]);
                            }
                            images = Some(hit.images);
                        }
                        Ok(_) => {}
                        Err(err) => warn!("scene search for {:?}: {err:#}", c.title),
                    }
                }
                topics.push(Topic {
                    row: Row {
                        id,
                        title: c.title.clone(),
                        forum: 0,
                        size: c.size,
                        seeders: c.seeders,
                        leechers: c.leechers,
                        completed: 0,
                        added: c.published,
                    },
                    images,
                    production: Some(production),
                });
                hits.push(CuratedHit {
                    topic_id: id,
                    filter: name.clone(),
                    reason: term_label(&term.text),
                });
            }
        }
    }
    Ok((topics, hits))
}
