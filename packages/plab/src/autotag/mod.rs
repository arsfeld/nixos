//! The auto-tag job: embed sprites, train on the tagged library, fill the gaps.

pub mod embed;
pub mod prune;
pub mod select;
pub mod train;

use std::collections::{HashMap, HashSet};

use anyhow::Context;
use futures::stream::{self, StreamExt};
use ndarray::{Array2, ArrayView1};
use serde::{Deserialize, Serialize};

use crate::db::{Db, StoredEmbedding};
use crate::stash::{AutotagStash, Defaults, TagInfo, TagScene};
use embed::Embed;
pub use prune::prune;

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Report {
    pub embedded: usize,
    pub embed_failed: usize,
    pub skipped: usize,
    pub training: usize,
    pub vocab: usize,
    pub cutoff: Option<f32>,
    pub cv_precision: Option<f64>,
    pub cv_recall: Option<f64>,
    pub tagged: usize,
    pub tags_written: usize,
    /// Scenes whose Stash write failed; they stay gaps and are tried again next run.
    pub write_failed: usize,
    /// Scenes written to Stash whose `autotag` row could not be stored: they carry the
    /// marker, but which of their tags were machine-written is not on record.
    pub record_failed: usize,
    pub stopped: Option<String>,
    /// Per-tag cross-validated stats at the chosen cutoff; empty when the run did not train.
    pub tag_stats: Vec<TagStat>,
}

/// One trained tag's cross-validated numbers, as the `autotag_run` row stores them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TagStat {
    pub tag_id: String,
    pub name: String,
    /// Positives among the training scenes.
    pub support: usize,
    /// None when the tag is never predicted at the cutoff.
    pub precision: Option<f64>,
    pub recall: f64,
    /// Whether the job writes it (`train::TagCv::eligible`); None in runs recorded before
    /// the precision floor existed.
    #[serde(default)]
    pub eligible: Option<bool>,
}

/// One run: embed what is missing or stale, train on the tagged library, fill the gaps.
///
/// A write replaces a scene's whole tag list, and the first read can be half an hour old by
/// then, so the gaps are read again under `pass_lock`, the identify passes' lock, and the
/// lock is held through the writes: tags identify or a person added in the meantime are
/// kept, and a scene that stopped being a gap is left alone. The daemon passes its own
/// lock; `plab autotag`, a separate process, cannot reach it and passes a fresh one.
pub async fn run<S: AutotagStash, E: Embed>(
    stash: &S,
    embed: &E,
    db: &Db,
    pass_lock: &tokio::sync::Mutex<()>,
    dry_run: bool,
    now: i64,
) -> anyhow::Result<Report> {
    let mut progress = Progress::default();
    let res = tag_library(stash, embed, db, pass_lock, dry_run, now, &mut progress).await;
    let Progress {
        mut report,
        run_id,
        started,
    } = progress;
    // A dry run records nothing; nor does a run that failed before it had read Stash.
    if dry_run || !started {
        return res.map(|()| report);
    }
    if let Err(e) = &res {
        report.stopped = Some(format!("{e:#}"));
    }
    if let Err(e) = db.save_autotag_run(run_id, unix_now(), &report) {
        tracing::error!("autotag: run not recorded: {e:#}");
    }
    res.map(|()| report)
}

/// What a run has done so far, kept when it fails part-way so the failure is recorded
/// with the numbers it reached.
#[derive(Default)]
struct Progress {
    report: Report,
    /// The run's `autotag_run` row, inserted before its first Stash write.
    run_id: Option<i64>,
    /// Stash was read and embedding began: from here a failure is recorded as a run.
    started: bool,
}

fn unix_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64)
}

async fn tag_library<S: AutotagStash, E: Embed>(
    stash: &S,
    embed: &E,
    db: &Db,
    pass_lock: &tokio::sync::Mutex<()>,
    dry_run: bool,
    now: i64,
    progress: &mut Progress,
) -> anyhow::Result<()> {
    let tags = stash.tags().await?;
    let scenes = stash.tag_scenes().await?;
    let defaults = stash.defaults().await?;
    progress.started = true;
    let report = &mut progress.report;

    let model = embed_library(stash, embed, db, &scenes, now, report).await?;
    let vectors = stored_vectors(db, model.as_deref())?;
    let learned = match learn(&tags, &scenes, &defaults, &vectors, report).await? {
        Ok(l) => l,
        Err(why) => {
            stop(report, why, dry_run);
            return Ok(());
        }
    };
    let Learned {
        vocab,
        marker_id,
        labels,
        dim,
        trained,
    } = learned;

    let has_vector: HashSet<String> = vectors
        .iter()
        .filter(|(_, v)| v.len() == dim)
        .map(|(k, _)| k.clone())
        .collect();
    // A dry run writes nothing, so it need not wait for an identify pass.
    let _pass = if dry_run {
        None
    } else {
        Some(pass_lock.lock().await)
    };
    let fresh = stash.tag_scenes().await?;
    let gaps = select::gaps(&fresh, &vocab, marker_id.as_deref(), &has_vector);
    let p = trained
        .model
        .predict(matrix(gaps.iter().map(|s| &vectors[&s.id]), dim)?.view());
    let mut marker: Option<Option<String>> = None;
    for (i, scene) in gaps.iter().enumerate() {
        let predicted = eligible_predictions(p.row(i), &labels, &trained, scene);
        // Nothing eligible clears the cutoff: the scene stays a gap for the next run.
        if predicted.is_empty() {
            continue;
        }
        let names: Vec<String> = predicted.iter().map(|(t, _)| t.name.clone()).collect();
        if dry_run {
            tracing::info!(
                "scene {}: +{} tags: {}",
                scene.id,
                names.len(),
                names.join(", ")
            );
            report.tagged += 1;
            report.tags_written += names.len();
            continue;
        }
        if marker.is_none() {
            marker = Some(stash.tag_id(select::MARKER, true).await?);
        }
        let marker = marker
            .clone()
            .flatten()
            .with_context(|| format!("Stash has no {:?} tag", select::MARKER))?;
        let mut ids = scene.tag_ids.clone();
        for id in predicted.iter().map(|(t, _)| &t.id).chain([&marker]) {
            if !ids.contains(id) {
                ids.push(id.clone());
            }
        }
        // The run's row exists before its first write, so every written scene names it.
        // When it cannot be inserted the run fails here, before writing anything: tags
        // written with no record of the run that wrote them cannot be audited, which is
        // worse than skipping a day (the gaps are tried again at the next slot).
        let run_id = match progress.run_id {
            Some(id) => id,
            None => *progress
                .run_id
                .insert(db.save_autotag_run(None, now, report)?),
        };
        if let Err(e) = stash.set_tags(&scene.id, &ids).await {
            tracing::warn!("autotag: scene {}: Stash write failed: {e:#}", scene.id);
            report.write_failed += 1;
            continue;
        }
        // The write happened: count it, and a lost row is logged, not the run's end.
        let scored: Vec<(String, f32)> = predicted
            .iter()
            .map(|(t, p)| (t.name.clone(), *p))
            .collect();
        if let Err(e) = db.record_autotag(
            &scene.id,
            &scored,
            f64::from(trained.cutoff),
            trained.cv_precision,
            run_id,
            now,
        ) {
            tracing::error!(
                "autotag: scene {}: written to Stash, but not recorded: {e:#}",
                scene.id
            );
            report.record_failed += 1;
        }
        report.tagged += 1;
        report.tags_written += names.len();
    }
    summary(report, dry_run);
    Ok(())
}

/// Stored vectors from `model` (every stored vector when the model is unknown).
fn stored_vectors(db: &Db, model: Option<&str>) -> anyhow::Result<HashMap<String, Vec<f32>>> {
    Ok(db
        .embeddings()?
        .into_iter()
        .filter(|e| model.is_none_or(|m| e.model == m))
        .map(|e| (e.scene_id, e.vector))
        .collect())
}

/// What one training pass learned.
struct Learned {
    vocab: Vec<TagInfo>,
    marker_id: Option<String>,
    /// The trained columns, in column order.
    labels: Vec<TagInfo>,
    dim: usize,
    trained: train::Trained,
}

/// Builds the vocabulary and the training set from what Stash returned and trains on
/// them, filling the report's training numbers and per-tag stats. `Ok(Err(why))` when the
/// run must stop without writing.
async fn learn(
    tags: &[TagInfo],
    scenes: &[TagScene],
    defaults: &Defaults,
    vectors: &HashMap<String, Vec<f32>>,
    report: &mut Report,
) -> anyhow::Result<Result<Learned, String>> {
    // Identify's skip tags are tag ids; exclude them by the names they carry now.
    let skip = defaults.skip_tags();
    let mut excluded: HashSet<String> = tags
        .iter()
        .filter(|t| skip.contains(&t.id))
        .map(|t| t.name.clone())
        .chain(skip.iter().cloned())
        .collect();
    excluded.insert(crate::identify::LLM_TAG.to_string());
    excluded.insert(select::MARKER.to_string());
    let vocab = select::vocabulary(tags, scenes, &excluded);
    let marker_id = tags
        .iter()
        .find(|t| t.name == select::MARKER)
        .map(|t| t.id.clone());

    let mut rows: Vec<&TagScene> = select::training(scenes, &vocab, marker_id.as_deref())
        .into_iter()
        .filter(|s| vectors.contains_key(&s.id))
        .collect();
    let dim = rows.first().map_or(0, |s| vectors[&s.id].len());
    rows.retain(|s| vectors[&s.id].len() == dim);
    report.training = rows.len();
    // A column needs positives to be learned at all.
    let labels: Vec<TagInfo> = vocab
        .iter()
        .filter(|t| rows.iter().filter(|s| s.tag_ids.contains(&t.id)).count() >= MIN_POSITIVES)
        .cloned()
        .collect();
    report.vocab = labels.len();

    if rows.len() < select::MIN_TRAINING {
        return Ok(Err(format!(
            "{} training scenes, need {}",
            rows.len(),
            select::MIN_TRAINING
        )));
    }
    if labels.is_empty() {
        return Ok(Err(format!("no tag on {MIN_POSITIVES} training scenes")));
    }

    let x = matrix(rows.iter().map(|s| &vectors[&s.id]), dim)?;
    let mut y = Array2::<f32>::zeros((rows.len(), labels.len()));
    for (i, s) in rows.iter().enumerate() {
        for (j, t) in labels.iter().enumerate() {
            if s.tag_ids.contains(&t.id) {
                y[[i, j]] = 1.0;
            }
        }
    }
    let Some(trained) =
        tokio::task::spawn_blocking(move || train::train(x.view(), y.view())).await?
    else {
        return Ok(Err(format!(
            "no cutoff reaches precision {}",
            train::TARGET_PRECISION
        )));
    };
    report.cutoff = Some(trained.cutoff);
    report.cv_precision = Some(trained.cv_precision);
    report.cv_recall = Some(trained.cv_recall);
    report.tag_stats = labels
        .iter()
        .zip(&trained.per_tag)
        .map(|(t, cv)| TagStat {
            tag_id: t.id.clone(),
            name: t.name.clone(),
            support: cv.support,
            precision: cv.precision,
            recall: cv.recall,
            eligible: Some(cv.eligible),
        })
        .collect();
    Ok(Ok(Learned {
        vocab,
        marker_id,
        labels,
        dim,
        trained,
    }))
}

/// The tags to write on `scene` from its probabilities `p` (one per label): eligible, at
/// or above the cutoff, and not already on the scene; each with its probability.
fn eligible_predictions<'a>(
    p: ArrayView1<f32>,
    labels: &'a [TagInfo],
    trained: &train::Trained,
    scene: &TagScene,
) -> Vec<(&'a TagInfo, f32)> {
    labels
        .iter()
        .zip(&trained.per_tag)
        .zip(p.iter().copied())
        .filter(|((t, cv), pv)| {
            cv.eligible && *pv >= trained.cutoff && !scene.tag_ids.contains(&t.id)
        })
        .map(|((t, _), pv)| (t, pv))
        .collect()
}

/// Columns with fewer positives among the training rows are not trained.
const MIN_POSITIVES: usize = 5;
const EMBED_CONCURRENCY: usize = 4;

fn stop(report: &mut Report, why: String, dry_run: bool) {
    report.stopped = Some(why);
    summary(report, dry_run);
}

fn summary(r: &Report, dry_run: bool) {
    tracing::info!(
        "autotag{}: embedded={} embed_failed={} skipped={} training={} vocab={} cutoff={:?} \
         cv_precision={:?} cv_recall={:?} tagged={} tags_written={} write_failed={} \
         record_failed={} stopped={:?}",
        if dry_run { " (dry run)" } else { "" },
        r.embedded,
        r.embed_failed,
        r.skipped,
        r.training,
        r.vocab,
        r.cutoff,
        r.cv_precision,
        r.cv_recall,
        r.tagged,
        r.tags_written,
        r.write_failed,
        r.record_failed,
        r.stopped
    );
}

fn matrix<'a>(rows: impl Iterator<Item = &'a Vec<f32>>, dim: usize) -> anyhow::Result<Array2<f32>> {
    let flat: Vec<f32> = rows.flat_map(|v| v.iter().copied()).collect();
    Ok(Array2::from_shape_vec(
        (flat.len() / dim.max(1), dim),
        flat,
    )?)
}

/// One scene to embed, owned so the embed stream's future stays `Send`.
struct EmbedJob {
    scene_id: String,
    vtt: Option<String>,
    sprite: String,
    key: String,
}

enum Outcome {
    Embedded(StoredEmbedding),
    Skipped,
    Failed,
}

/// Fetch a scene's vtt and sprite and embed them. A missing file or a vtt with no cells
/// is a skip; an endpoint error is a failure.
async fn embed_scene<S: AutotagStash, E: Embed>(stash: &S, embed: &E, job: EmbedJob) -> Outcome {
    let Some(vtt) = job.vtt.as_deref() else {
        return Outcome::Skipped;
    };
    let cells = match stash.fetch(vtt).await {
        Ok(b) => embed::vtt_cells(&String::from_utf8_lossy(&b)),
        Err(e) => {
            tracing::debug!("autotag: scene {}: {e:#}", job.scene_id);
            return Outcome::Skipped;
        }
    };
    if cells.is_empty() {
        return Outcome::Skipped;
    }
    let bytes = match stash.fetch(&job.sprite).await {
        Ok(b) => b,
        Err(e) => {
            tracing::debug!("autotag: scene {}: {e:#}", job.scene_id);
            return Outcome::Skipped;
        }
    };
    match embed.embed(&bytes, &cells).await {
        Ok(e) => Outcome::Embedded(StoredEmbedding {
            scene_id: job.scene_id,
            model: e.model,
            sprite_key: job.key,
            vector: e.vector,
        }),
        Err(e) => {
            tracing::warn!("autotag: scene {}: {e:#}", job.scene_id);
            Outcome::Failed
        }
    }
}

/// Embeds `todo`, storing each success; the model the answers reported, if any.
async fn embed_batch<S: AutotagStash, E: Embed>(
    stash: &S,
    embed: &E,
    db: &Db,
    todo: Vec<EmbedJob>,
    now: i64,
    report: &mut Report,
) -> anyhow::Result<Option<String>> {
    let mut model = None;
    let mut out = stream::iter(todo)
        .map(|job| embed_scene(stash, embed, job))
        .buffer_unordered(EMBED_CONCURRENCY);
    while let Some(o) = out.next().await {
        match o {
            Outcome::Embedded(e) => {
                db.put_embedding(&e, now)?;
                report.embedded += 1;
                model = Some(e.model);
            }
            Outcome::Skipped => report.skipped += 1,
            Outcome::Failed => report.embed_failed += 1,
        }
    }
    Ok(model)
}

/// Embeds every scene with a sprite whose vector is missing, whose sprite changed, or
/// (once an answer reports the current model) whose vector came from another model.
/// Returns the current model, when this run learned it.
async fn embed_library<S: AutotagStash, E: Embed>(
    stash: &S,
    embed: &E,
    db: &Db,
    scenes: &[TagScene],
    now: i64,
    report: &mut Report,
) -> anyhow::Result<Option<String>> {
    let stored: HashMap<String, StoredEmbedding> = db
        .embeddings()?
        .into_iter()
        .map(|e| (e.scene_id.clone(), e))
        .collect();
    let with_sprite: Vec<EmbedJob> = scenes
        .iter()
        .filter_map(|s| {
            let sprite = s.sprite.as_deref()?;
            Some(EmbedJob {
                scene_id: s.id.clone(),
                vtt: s.vtt.clone(),
                sprite: sprite.to_string(),
                key: embed::sprite_key(sprite)?.to_string(),
            })
        })
        .collect();
    let (todo, current): (Vec<_>, Vec<_>) = with_sprite.into_iter().partition(|j| {
        stored
            .get(&j.scene_id)
            .is_none_or(|e| e.sprite_key != j.key)
    });
    let mut model = embed_batch(stash, embed, db, todo, now, report).await?;
    if let Some(m) = model.clone() {
        let stale: Vec<_> = current
            .into_iter()
            .filter(|j| stored[&j.scene_id].model != m)
            .collect();
        if let Some(m2) = embed_batch(stash, embed, db, stale, now, report).await? {
            model = Some(m2);
        }
    }
    let attempted = report.embedded + report.embed_failed;
    if attempted > 0 && report.embedded == 0 {
        anyhow::bail!(
            "every embed failed ({} of {attempted})",
            report.embed_failed
        );
    }
    Ok(model.or_else(|| most_common_model(stored.values())))
}

fn most_common_model<'a>(stored: impl Iterator<Item = &'a StoredEmbedding>) -> Option<String> {
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for e in stored {
        *counts.entry(&e.model).or_default() += 1;
    }
    counts
        .into_iter()
        .max_by(|a, b| a.1.cmp(&b.1).then(b.0.cmp(a.0)))
        .map(|(m, _)| m.to_string())
}

#[cfg(test)]
mod tests;
