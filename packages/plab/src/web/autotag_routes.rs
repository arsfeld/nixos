//! The auto-tag page's data (`/api/autotag`): the job's runs, per-tag quality, and the
//! scenes it tagged, each written tag marked when it was later removed by hand in Stash or
//! pruned for falling ineligible.
//! Design: docs/superpowers/specs/2026-12-02-plab-autotag-page-design.md, and the addendum
//! of docs/superpowers/specs/2026-12-01-plab-autotag-design.md.

use std::collections::HashMap;

use axum::body::Body;
use axum::http::Response;
use serde::Serialize;

use super::scene_dto::{SceneDto, scene_dto};
use super::{WebState, json_body, now, text};
use crate::assistant::context::bounded;
use crate::backends::Backends;
use crate::db::{AutotagRow, AutotagRun};
use crate::stash::library::LibScene;

/// Runs listed, newest first.
const RUNS: usize = 30;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AutotagDto {
    enabled: bool,
    next_run: i64,
    runs: Vec<RunDto>,
    tag_stats: Vec<TagStatDto>,
    scenes: Vec<TaggedSceneDto>,
    /// Why no scene could be looked up in Stash (unconfigured or down); the rows are still
    /// listed, none marked removed.
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RunDto {
    id: i64,
    finished_at: i64,
    embedded: usize,
    embed_failed: usize,
    skipped: usize,
    training: usize,
    vocab: usize,
    cv_precision: Option<f64>,
    cv_recall: Option<f64>,
    tagged: usize,
    tags_written: usize,
    write_failed: usize,
    record_failed: usize,
    stopped: Option<String>,
}

impl From<AutotagRun> for RunDto {
    fn from(r: AutotagRun) -> RunDto {
        let p = r.report;
        RunDto {
            id: r.id,
            finished_at: r.finished_at,
            embedded: p.embedded,
            embed_failed: p.embed_failed,
            skipped: p.skipped,
            training: p.training,
            vocab: p.vocab,
            cv_precision: p.cv_precision,
            cv_recall: p.cv_recall,
            tagged: p.tagged,
            tags_written: p.tags_written,
            write_failed: p.write_failed,
            record_failed: p.record_failed,
            stopped: p.stopped,
        }
    }
}

/// A tag's CV numbers from the newest trained run, and how often it was written and later
/// removed over every row. A tag written but absent from that run's stats (no trained run
/// yet, or no longer trained) has no CV numbers.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct TagStatDto {
    tag_id: Option<String>,
    name: String,
    support: Option<usize>,
    precision: Option<f64>,
    recall: Option<f64>,
    /// Whether the job writes it now (it has a cutoff of its own); None when the newest
    /// trained run did not train it, or was recorded before the floor existed.
    eligible: Option<bool>,
    /// Its own cutoff in the newest trained run; None when ineligible or not trained.
    cutoff: Option<f32>,
    /// Written and not pruned.
    written: usize,
    removed: usize,
    /// Taken back by a prune.
    pruned: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TaggedSceneDto {
    /// Absent when Stash no longer has the scene (or could not be asked).
    #[serde(skip_serializing_if = "Option::is_none")]
    scene: Option<SceneDto>,
    /// The Stash scene id, so a scene Stash no longer has still names itself.
    scene_id: String,
    written_at: i64,
    run_id: Option<i64>,
    tags: Vec<WrittenTagDto>,
}

#[derive(Serialize, Debug, PartialEq)]
struct WrittenTagDto {
    name: String,
    /// The probability the tag was written with; None for rows written before v14.
    score: Option<f64>,
    /// The scene no longer carries the tag in Stash (or the tag is gone from Stash).
    removed: bool,
    /// Taken back by `plab autotag --prune` for falling ineligible (never also `removed`).
    pruned: bool,
}

/// Each row's tags, marked removed when its scene (found in Stash) no longer carries a tag
/// by that name. A scene Stash does not have, or every scene when Stash could not be
/// asked (`found` None), has nothing marked. Pruned tags follow, marked pruned.
fn written_tags(row: &AutotagRow, found: Option<&LibScene>) -> Vec<WrittenTagDto> {
    let score = |name: &String| row.scores.as_ref().and_then(|s| s.get(name).copied());
    row.tags
        .iter()
        .map(|name| WrittenTagDto {
            name: name.clone(),
            score: score(name),
            removed: found.is_some_and(|s| !s.tags.iter().any(|t| &t.name == name)),
            pruned: false,
        })
        // A name pruned and written again by a later run (it became eligible) shows once,
        // as written.
        .chain(
            row.pruned
                .iter()
                .filter(|n| !row.tags.contains(n))
                .map(|name| WrittenTagDto {
                    name: name.clone(),
                    score: score(name),
                    removed: false,
                    pruned: true,
                }),
        )
        .collect()
}

fn tag_stats(
    latest: Vec<crate::autotag::TagStat>,
    scenes: &[Vec<WrittenTagDto>],
) -> Vec<TagStatDto> {
    let mut counts: HashMap<&str, (usize, usize, usize)> = HashMap::new();
    let mut order: Vec<&str> = vec![];
    for t in scenes.iter().flatten() {
        let c = counts.entry(&t.name).or_insert_with(|| {
            order.push(&t.name);
            (0, 0, 0)
        });
        c.0 += usize::from(!t.pruned);
        c.1 += usize::from(t.removed);
        c.2 += usize::from(t.pruned);
    }
    let count = |name: &str| counts.get(name).copied().unwrap_or((0, 0, 0));
    let mut out: Vec<TagStatDto> = latest
        .iter()
        .map(|s| {
            let (written, removed, pruned) = count(&s.name);
            TagStatDto {
                tag_id: Some(s.tag_id.clone()),
                name: s.name.clone(),
                support: Some(s.support),
                precision: s.precision,
                recall: Some(s.recall),
                eligible: s.eligible,
                cutoff: s.cutoff,
                written,
                removed,
                pruned,
            }
        })
        .collect();
    for name in order {
        if latest.iter().all(|s| s.name != name) {
            let (written, removed, pruned) = count(name);
            out.push(TagStatDto {
                tag_id: None,
                name: name.to_string(),
                support: None,
                precision: None,
                recall: None,
                eligible: None,
                cutoff: None,
                written,
                removed,
                pruned,
            });
        }
    }
    out
}

pub async fn autotag<B: Backends>(st: &WebState<B>) -> Response<Body> {
    let read = || -> anyhow::Result<_> {
        Ok((
            st.db.autotag_runs(RUNS)?,
            st.db.autotag_latest_stats()?,
            st.db.autotag_rows()?,
        ))
    };
    let (runs, latest, rows) = match read() {
        Ok(r) => r,
        Err(e) => return text(500, e.to_string()),
    };
    // One Stash query for every listed scene.
    let ids: Vec<String> = rows.iter().map(|r| r.scene_id.clone()).collect();
    let (found, error) = if ids.is_empty() {
        (Some(vec![]), None)
    } else if let Some(stash) = &st.stash {
        match bounded(stash.lib_scenes(&ids)).await {
            Ok(s) => (Some(s), None),
            Err(e) => (None, Some(format!("Stash: {e:#}"))),
        }
    } else {
        (None, Some("Stash is not configured".to_string()))
    };
    let web = st.stash_web_url.as_deref();
    let by_id: HashMap<&str, &LibScene> =
        found.iter().flatten().map(|s| (s.id.as_str(), s)).collect();
    let lookup = |id: &str| by_id.get(id).copied();
    let tags: Vec<Vec<WrittenTagDto>> = rows
        .iter()
        .map(|r| written_tags(r, lookup(&r.scene_id)))
        .collect();
    let tag_stats = tag_stats(latest, &tags);
    let scenes = rows
        .iter()
        .zip(tags)
        .map(|(r, tags)| TaggedSceneDto {
            scene: lookup(&r.scene_id).map(|s| scene_dto(s, web)),
            scene_id: r.scene_id.clone(),
            written_at: r.written_at,
            run_id: r.run_id,
            tags,
        })
        .collect();
    json_body(&AutotagDto {
        enabled: st.autotag_enabled,
        next_run: crate::jobs::next_slot(crate::jobs::AUTOTAG, now()),
        runs: runs.into_iter().map(RunDto::from).collect(),
        tag_stats,
        scenes,
        error,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_pruned_then_written_again_shows_once_as_written() {
        let row = AutotagRow {
            scene_id: "a".into(),
            tags: vec!["outdoor".into()],
            scores: None,
            run_id: Some(2),
            written_at: 30,
            pruned: vec!["outdoor".into(), "dusk".into()],
            pruned_at: Some(20),
        };
        let got: Vec<(String, bool)> = written_tags(&row, None)
            .into_iter()
            .map(|t| (t.name, t.pruned))
            .collect();
        assert_eq!(got, vec![("outdoor".into(), false), ("dusk".into(), true)]);
    }
}
