//! `plab autotag --prune`: take back the auto-written tags that now fall under the per-tag
//! precision floor (spec addendum 2026-12-02 in
//! docs/superpowers/specs/2026-12-01-plab-autotag-design.md).
//!
//! Trains exactly as a run does, from the stored vectors (nothing is embedded and no new
//! tag is written), then edits only scenes that carry the marker and have an `autotag`
//! row, and only the tags that row says the job wrote: see `select::prune_plan`.

use std::collections::{HashMap, HashSet};

use super::select::{self, MARKER};
use super::{Learned, Report, learn, most_common_model, stored_vectors};
use crate::db::Db;
use crate::stash::AutotagStash;

#[derive(Debug, Default, Clone, PartialEq)]
pub struct PruneReport {
    pub training: usize,
    pub vocab: usize,
    pub cutoff: Option<f32>,
    /// Trained tags that are now ineligible, by name.
    pub ineligible: Vec<String>,
    /// Scenes whose tags were (in a dry run: would be) edited.
    pub scenes: usize,
    pub tags_pruned: usize,
    /// Scenes left with no auto-written tag, which lost the marker too.
    pub markers_removed: usize,
    pub write_failed: usize,
    /// Written to Stash, but the `autotag` row could not be updated.
    pub record_failed: usize,
    /// Why nothing was pruned, when training could not run.
    pub stopped: Option<String>,
}

/// One prune pass. Writes happen under `pass_lock` (the identify passes' lock) from a fresh
/// read of the tags and scenes, as the job's writes do; a dry run takes no lock and writes
/// nothing, to Stash or the database.
pub async fn prune<S: AutotagStash>(
    stash: &S,
    db: &Db,
    pass_lock: &tokio::sync::Mutex<()>,
    dry_run: bool,
    now: i64,
) -> anyhow::Result<PruneReport> {
    let mut out = PruneReport::default();
    let tags = stash.tags().await?;
    let scenes = stash.tag_scenes().await?;
    let defaults = stash.defaults().await?;
    // The job trains on the model its endpoint reports; with no embedding here, the most
    // common stored model stands in (the same one unless a model change is half re-embedded).
    let stored = db.embeddings()?;
    let vectors = stored_vectors(db, most_common_model(stored.iter()).as_deref())?;
    let mut report = Report::default();
    let learned = learn(&tags, &scenes, &defaults, &vectors, &mut report).await?;
    out.training = report.training;
    out.vocab = report.vocab;
    out.cutoff = report.cutoff;
    let Learned {
        labels, trained, ..
    } = match learned {
        Ok(l) => l,
        Err(why) => {
            tracing::warn!("autotag prune: stopped: {why}");
            out.stopped = Some(why);
            return Ok(out);
        }
    };
    // Only tags this training judged: a written tag no longer trained at all has no CV
    // numbers to call it ineligible by, and is left alone.
    let ineligible: HashSet<String> = labels
        .iter()
        .zip(&trained.per_tag)
        .filter(|(_, cv)| !cv.eligible)
        .map(|(t, _)| t.name.clone())
        .collect();
    out.ineligible = labels
        .iter()
        .filter(|t| ineligible.contains(&t.name))
        .map(|t| t.name.clone())
        .collect();

    let _pass = if dry_run {
        None
    } else {
        Some(pass_lock.lock().await)
    };
    let tags = stash.tags().await?;
    let fresh = stash.tag_scenes().await?;
    let Some(marker_id) = tags.iter().find(|t| t.name == MARKER).map(|t| t.id.clone()) else {
        // No marker tag: no scene is auto-tagged.
        summary(&out, dry_run);
        return Ok(out);
    };
    let ids: HashMap<String, String> = tags
        .iter()
        .map(|t| (t.name.clone(), t.id.clone()))
        .collect();
    let by_id: HashMap<&str, &crate::stash::TagScene> =
        fresh.iter().map(|s| (s.id.as_str(), s)).collect();
    for row in db.autotag_rows()? {
        let Some(scene) = by_id.get(row.scene_id.as_str()) else {
            continue;
        };
        let Some(plan) = select::prune_plan(scene, &row.tags, &ineligible, &ids, &marker_id) else {
            continue;
        };
        tracing::info!(
            "autotag prune{}: scene {}: -{}{}",
            if dry_run { " (dry run)" } else { "" },
            scene.id,
            plan.pruned.join(", "),
            if plan.marker_removed {
                format!(", {MARKER}")
            } else {
                String::new()
            }
        );
        if !dry_run {
            if let Err(e) = stash.set_tags(&scene.id, &plan.tag_ids).await {
                tracing::warn!(
                    "autotag prune: scene {}: Stash write failed: {e:#}",
                    scene.id
                );
                out.write_failed += 1;
                continue;
            }
            if let Err(e) = db.prune_autotag(&scene.id, &plan.pruned, now) {
                tracing::error!(
                    "autotag prune: scene {}: pruned in Stash, but not recorded: {e:#}",
                    scene.id
                );
                out.record_failed += 1;
            }
        }
        out.scenes += 1;
        out.tags_pruned += plan.pruned.len();
        out.markers_removed += usize::from(plan.marker_removed);
    }
    summary(&out, dry_run);
    Ok(out)
}

fn summary(r: &PruneReport, dry_run: bool) {
    tracing::info!(
        "autotag prune{}: training={} vocab={} cutoff={:?} ineligible={} scenes={} \
         tags_pruned={} markers_removed={} write_failed={} record_failed={}",
        if dry_run { " (dry run)" } else { "" },
        r.training,
        r.vocab,
        r.cutoff,
        r.ineligible.len(),
        r.scenes,
        r.tags_pruned,
        r.markers_removed,
        r.write_failed,
        r.record_failed
    );
}
