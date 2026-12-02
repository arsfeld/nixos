use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use super::embed::{Cell, Embed, Embedding};
use super::select::MARKER;
use super::*;
use crate::db::{Db, StoredEmbedding};
use crate::stash::{AutotagStash, Defaults, TagInfo, TagScene};

const DIMS: usize = 8;
static LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
const VTT: &str = "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nx_sprite.jpg#xywh=0,0,160,90\n";

struct Lcg(u64);
impl Lcg {
    /// Uniform in [-1, 1).
    fn next(&mut self) -> f32 {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        ((self.0 >> 40) as f32 / (1u64 << 24) as f32) * 2.0 - 1.0
    }
}

fn sprite_url(id: &str) -> String {
    format!("http://s/scene/{id}_sprite.jpg")
}

fn vtt_url(id: &str) -> String {
    format!("http://s/scene/{id}_thumbs.vtt")
}

fn tag(id: &str, name: &str) -> TagInfo {
    TagInfo {
        id: id.into(),
        name: name.into(),
        ignore_auto_tag: false,
    }
}

#[derive(Default)]
struct FakeStash {
    tags: Mutex<Vec<TagInfo>>,
    scenes: Mutex<Vec<TagScene>>,
    files: Mutex<HashMap<String, Vec<u8>>>,
    writes: Mutex<Vec<(String, Vec<String>)>>,
    created: Mutex<Vec<String>>,
    /// Every `set_tags` fails, as a Stash that rejects the write.
    fail_writes: bool,
    /// The second `tag_scenes` (the re-read under the pass lock) fails.
    fail_reread: bool,
    /// `tag_scenes` calls so far.
    reads: Mutex<usize>,
    /// Applied just before the second `tag_scenes` answers: what identify or a person
    /// changed while the job embedded and trained.
    meanwhile: Mutex<Vec<TagScene>>,
}

impl FakeStash {
    fn writes(&self) -> Vec<(String, Vec<String>)> {
        self.writes.lock().unwrap().clone()
    }

    fn written(&self, scene: &str) -> Vec<String> {
        self.writes()
            .into_iter()
            .find(|(s, _)| s == scene)
            .map(|(_, t)| t)
            .unwrap_or_else(|| panic!("no write for scene {scene}"))
    }

    fn marker_id(&self) -> Option<String> {
        self.tags
            .lock()
            .unwrap()
            .iter()
            .find(|t| t.name == MARKER)
            .map(|t| t.id.clone())
    }

    fn rename(&self, id: &str, name: &str) {
        for t in self.tags.lock().unwrap().iter_mut() {
            if t.id == id {
                t.name = name.into();
            }
        }
    }

    /// A scene with a sprite and a vtt; `tags` its tag ids.
    fn add_scene(&self, id: &str, tags: &[&str], has_stash_id: bool, vtt: &str) {
        self.scenes.lock().unwrap().push(TagScene {
            id: id.into(),
            tag_ids: tags.iter().map(|t| t.to_string()).collect(),
            has_stash_id,
            sprite: Some(sprite_url(id)),
            vtt: Some(vtt_url(id)),
        });
        let mut files = self.files.lock().unwrap();
        files.insert(sprite_url(id), sprite_url(id).into_bytes());
        files.insert(vtt_url(id), vtt.as_bytes().to_vec());
    }
}

impl AutotagStash for FakeStash {
    async fn tags(&self) -> anyhow::Result<Vec<TagInfo>> {
        Ok(self.tags.lock().unwrap().clone())
    }

    async fn tag_scenes(&self) -> anyhow::Result<Vec<TagScene>> {
        let mut reads = self.reads.lock().unwrap();
        *reads += 1;
        if *reads == 2 && self.fail_reread {
            anyhow::bail!("Stash: connection refused");
        }
        let mut scenes = self.scenes.lock().unwrap();
        if *reads == 2 {
            for changed in self.meanwhile.lock().unwrap().drain(..) {
                if let Some(s) = scenes.iter_mut().find(|s| s.id == changed.id) {
                    *s = changed;
                }
            }
        }
        Ok(scenes.clone())
    }

    async fn fetch(&self, url: &str) -> anyhow::Result<Vec<u8>> {
        self.files
            .lock()
            .unwrap()
            .get(url)
            .cloned()
            .ok_or_else(|| anyhow::anyhow!("GET {url}: 404"))
    }

    async fn defaults(&self) -> anyhow::Result<Defaults> {
        Ok(Defaults::default())
    }

    async fn tag_id(&self, name: &str, create: bool) -> anyhow::Result<Option<String>> {
        let mut tags = self.tags.lock().unwrap();
        if let Some(t) = tags.iter().find(|t| t.name == name) {
            return Ok(Some(t.id.clone()));
        }
        if !create {
            return Ok(None);
        }
        let id = format!("{}", 900 + tags.len());
        tags.push(tag(&id, name));
        self.created.lock().unwrap().push(name.into());
        Ok(Some(id))
    }

    async fn set_tags(&self, scene_id: &str, tag_ids: &[String]) -> anyhow::Result<()> {
        if self.fail_writes {
            anyhow::bail!("Stash refused the write");
        }
        self.writes
            .lock()
            .unwrap()
            .push((scene_id.into(), tag_ids.to_vec()));
        for s in self.scenes.lock().unwrap().iter_mut() {
            if s.id == scene_id {
                s.tag_ids = tag_ids.to_vec();
            }
        }
        Ok(())
    }
}

/// Returns the vector registered for the sprite (whose bytes are its URL).
struct FakeEmbed {
    model: Mutex<String>,
    vectors: Mutex<HashMap<String, Vec<f32>>>,
    calls: Mutex<Vec<String>>,
    fail: bool,
}

impl FakeEmbed {
    fn new() -> Self {
        Self {
            model: Mutex::new("m".into()),
            vectors: Mutex::new(HashMap::new()),
            calls: Mutex::new(Vec::new()),
            fail: false,
        }
    }

    fn set(&self, id: &str, v: Vec<f32>) {
        self.vectors.lock().unwrap().insert(sprite_url(id), v);
    }

    fn calls(&self) -> Vec<String> {
        self.calls.lock().unwrap().clone()
    }
}

impl Embed for FakeEmbed {
    async fn embed(&self, sprite: &[u8], cells: &[Cell]) -> anyhow::Result<Embedding> {
        let url = String::from_utf8(sprite.to_vec()).unwrap();
        self.calls.lock().unwrap().push(url.clone());
        assert!(!cells.is_empty());
        if self.fail {
            anyhow::bail!("embed endpoint: 401");
        }
        let vector = self
            .vectors
            .lock()
            .unwrap()
            .get(&url)
            .cloned()
            .unwrap_or_else(|| panic!("no vector for {url}"));
        Ok(Embedding {
            model: self.model.lock().unwrap().clone(),
            vector,
        })
    }
}

fn gap_vector(a: f32, b: f32) -> Vec<f32> {
    let mut v = vec![0.0; DIMS];
    v[0] = a;
    v[1] = b;
    v[2] = -0.9;
    v
}

/// `n` training scenes (with stash ids, so never gaps) whose vectors decide their tags:
/// `outdoor` (1) iff v[0] > 0.5, `night` (2) iff v[1] > 0.5, `indoor` (3) iff v[2] > 0.5,
/// every scene carrying at least one. Plus gaps `g1` (outdoor and night) and `g2`
/// (outdoor only, already tagged with the non-vocabulary `99`).
fn library(n: usize) -> (FakeStash, FakeEmbed) {
    let stash = FakeStash::default();
    *stash.tags.lock().unwrap() = vec![
        tag("1", "outdoor"),
        tag("2", "night"),
        tag("3", "indoor"),
        tag("99", "misc"),
    ];
    let embed = FakeEmbed::new();
    let mut rng = Lcg(7);
    let mut i = 0;
    while i < n {
        let mut v: Vec<f32> = (0..DIMS).map(|_| rng.next()).collect();
        // A margin between positives and negatives on the tag dimensions, so each tag's
        // own CV precision clears the bar (`train::TAG_PRECISION_FLOOR`) at a cutoff of its
        // own.
        for x in &mut v[..3] {
            *x = if *x > 0.5 {
                0.75 + (*x - 0.5) / 2.0
            } else {
                (*x + 1.0) / 1.5 - 1.0
            };
        }
        let tags: Vec<&str> = [("1", 0), ("2", 1), ("3", 2)]
            .into_iter()
            .filter(|(_, d)| v[*d] > 0.5)
            .map(|(t, _)| t)
            .collect();
        if tags.is_empty() {
            continue;
        }
        let id = format!("s{i}");
        stash.add_scene(&id, &tags, true, VTT);
        embed.set(&id, v);
        i += 1;
    }
    stash.add_scene("g1", &[], false, VTT);
    embed.set("g1", gap_vector(0.9, 0.9));
    stash.add_scene("g2", &["99"], false, VTT);
    embed.set("g2", gap_vector(0.9, -0.9));
    (stash, embed)
}

fn sorted(mut v: Vec<String>) -> Vec<String> {
    v.sort();
    v
}

fn ids(v: &[&str]) -> Vec<String> {
    sorted(v.iter().map(|s| s.to_string()).collect())
}

#[tokio::test]
async fn job_tags_gap_scenes() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert_eq!(r.stopped, None);
    assert_eq!(r.embedded, 212);
    assert_eq!(r.embed_failed, 0);
    assert_eq!(r.training, 210);
    assert_eq!(r.vocab, 3);
    assert_eq!(r.tagged, 2);
    assert_eq!(r.tags_written, 3);
    assert!(r.cv_precision.is_some());
    let marker = stash.marker_id().expect("marker created");
    assert_eq!(*stash.created.lock().unwrap(), vec![MARKER.to_string()]);
    assert_eq!(sorted(stash.written("g1")), ids(&["1", "2", &marker]));
    assert_eq!(stash.writes().len(), 2);
    assert_eq!(
        db.autotagged().unwrap(),
        ["g1", "g2"].iter().map(|s| s.to_string()).collect()
    );
}

#[tokio::test]
async fn a_failed_stash_write_is_counted_and_not_recorded() {
    let (mut stash, embed) = library(210);
    stash.fail_writes = true;
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert_eq!(r.write_failed, 2);
    assert_eq!(r.tagged, 0);
    assert!(db.autotagged().unwrap().is_empty());
}

#[tokio::test]
async fn a_failed_record_is_counted_after_the_write() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    db.exec("DROP TABLE autotag").unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert_eq!(r.record_failed, 2);
    assert_eq!(r.tagged, 2);
    assert_eq!(stash.writes().len(), 2);
}

/// A scene as `library` built it, then changed.
fn changed(stash: &FakeStash, id: &str, f: impl FnOnce(&mut TagScene)) -> TagScene {
    let mut s = stash
        .scenes
        .lock()
        .unwrap()
        .iter()
        .find(|s| s.id == id)
        .unwrap()
        .clone();
    f(&mut s);
    s
}

#[tokio::test]
async fn a_tag_added_during_the_run_is_kept() {
    let (stash, embed) = library(210);
    // Identify writes its marker on g1 while the job embeds and trains.
    let g1 = changed(&stash, "g1", |s| s.tag_ids.push("50".into()));
    stash.meanwhile.lock().unwrap().push(g1);
    let db = Db::open_in_memory().unwrap();
    run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    let marker = stash.marker_id().unwrap();
    assert_eq!(sorted(stash.written("g1")), ids(&["1", "2", "50", &marker]));
}

#[tokio::test]
async fn a_scene_that_stopped_being_a_gap_is_not_written() {
    let (stash, embed) = library(210);
    let g2 = changed(&stash, "g2", |s| s.has_stash_id = true);
    stash.meanwhile.lock().unwrap().push(g2);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert_eq!(r.tagged, 1);
    assert_eq!(stash.writes().len(), 1);
    assert!(stash.writes().iter().all(|(s, _)| s != "g2"));
}

#[tokio::test]
async fn job_keeps_existing_tags() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    let marker = stash.marker_id().unwrap();
    assert_eq!(sorted(stash.written("g2")), ids(&["1", "99", &marker]));
}

#[tokio::test]
async fn job_dry_run_writes_nothing() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, true, 1).await.unwrap();
    assert_eq!(r.tagged, 2);
    assert!(stash.writes().is_empty());
    assert!(db.autotagged().unwrap().is_empty());
    assert!(stash.marker_id().is_none());
    assert!(stash.created.lock().unwrap().is_empty());
    assert_eq!(db.embeddings().unwrap().len(), 212);
}

#[tokio::test]
async fn job_stops_below_min_training() {
    let (stash, embed) = library(150);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert!(r.stopped.is_some());
    assert_eq!(r.training, 150);
    assert_eq!(r.tagged, 0);
    assert!(stash.writes().is_empty());
    assert!(db.autotagged().unwrap().is_empty());
}

#[tokio::test]
async fn job_fails_when_every_embed_fails() {
    let (stash, mut embed) = library(210);
    embed.fail = true;
    let db = Db::open_in_memory().unwrap();
    assert!(run(&stash, &embed, &db, &LOCK, false, 1).await.is_err());
    assert!(stash.writes().is_empty());
    assert!(db.autotagged().unwrap().is_empty());
    assert!(db.embeddings().unwrap().is_empty());
}

#[tokio::test]
async fn job_skips_scene_without_cells() {
    let (stash, embed) = library(210);
    stash.add_scene("blank", &[], false, "WEBVTT\n");
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert_eq!(r.skipped, 1);
    assert_eq!(r.embedded, 212);
    assert!(!embed.calls().contains(&sprite_url("blank")));
}

#[tokio::test]
async fn job_writes_ids_from_this_run() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    stash.rename("1", "open air");
    stash.add_scene("g3", &[], false, VTT);
    embed.set("g3", gap_vector(0.9, -0.9));
    let r = run(&stash, &embed, &db, &LOCK, false, 2).await.unwrap();
    assert_eq!(r.embedded, 1);
    assert_eq!(r.tagged, 1);
    let marker = stash.marker_id().unwrap();
    assert_eq!(sorted(stash.written("g3")), ids(&["1", &marker]));
}

fn store_all(db: &Db, stash: &FakeStash, embed: &FakeEmbed, model: &str) {
    let vectors = embed.vectors.lock().unwrap();
    for s in stash.scenes.lock().unwrap().iter() {
        let url = s.sprite.clone().unwrap();
        db.put_embedding(
            &StoredEmbedding {
                scene_id: s.id.clone(),
                model: model.into(),
                sprite_key: embed::sprite_key(&url).unwrap().into(),
                vector: vectors[&url].clone(),
            },
            0,
        )
        .unwrap();
    }
}

#[tokio::test]
async fn job_reembeds_changed_sprite() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    store_all(&db, &stash, &embed, "m");
    let mut e = db
        .embeddings()
        .unwrap()
        .into_iter()
        .find(|e| e.scene_id == "s5")
        .unwrap();
    e.sprite_key = "old_sprite.jpg".into();
    db.put_embedding(&e, 0).unwrap();
    let r = run(&stash, &embed, &db, &LOCK, true, 1).await.unwrap();
    assert_eq!(embed.calls(), vec![sprite_url("s5")]);
    assert_eq!(r.embedded, 1);
    let stored = db.embeddings().unwrap();
    let s5 = stored.iter().find(|e| e.scene_id == "s5").unwrap();
    assert_eq!(s5.sprite_key, "s5_sprite.jpg");
}

#[tokio::test]
async fn job_reembeds_other_model() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    store_all(&db, &stash, &embed, "old");
    stash.add_scene("g3", &[], false, VTT);
    embed.set("g3", gap_vector(0.9, -0.9));
    let r = run(&stash, &embed, &db, &LOCK, true, 1).await.unwrap();
    assert_eq!(r.embedded, 213);
    assert!(db.embeddings().unwrap().iter().all(|e| e.model == "m"));
}

#[tokio::test]
async fn job_nothing_to_embed_uses_stored() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    store_all(&db, &stash, &embed, "m");
    let r = run(&stash, &embed, &db, &LOCK, true, 1).await.unwrap();
    assert!(embed.calls().is_empty());
    assert_eq!(r.embedded, 0);
    assert_eq!(r.training, 210);
    assert_eq!(r.tagged, 2);
}

#[tokio::test]
async fn a_run_is_recorded_with_its_report_and_tag_stats() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    let runs = db.autotag_runs(30).unwrap();
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].report, r);
    let names: Vec<&str> = r.tag_stats.iter().map(|t| t.name.as_str()).collect();
    assert_eq!(names, ["outdoor", "night", "indoor"]);
    assert_eq!(r.tag_stats[0].tag_id, "1");
    let outdoor = stash
        .scenes
        .lock()
        .unwrap()
        .iter()
        .filter(|s| s.has_stash_id && s.tag_ids.contains(&"1".to_string()))
        .count();
    assert_eq!(r.tag_stats[0].support, outdoor);
    assert_eq!(db.autotag_latest_stats().unwrap(), r.tag_stats);
}

#[tokio::test]
async fn written_rows_carry_the_run_and_scores() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    let run_id = db.autotag_runs(30).unwrap()[0].id;
    let rows = db.autotag_rows().unwrap();
    assert_eq!(rows.len(), 2);
    for row in rows {
        assert_eq!(row.run_id, Some(run_id));
        let scores = row.scores.expect("scores");
        assert_eq!(
            sorted(scores.keys().cloned().collect()),
            sorted(row.tags.clone())
        );
        // Each tag at or over its own cutoff.
        for (name, &p) in &scores {
            let cutoff = f64::from(stat(&r, name).cutoff.expect("eligible"));
            assert!(p >= cutoff - 1e-4 && p <= 1.0, "{name}: {p} < {cutoff}");
        }
    }
}

#[tokio::test]
async fn a_stopped_run_is_recorded() {
    let (stash, embed) = library(150);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    let runs = db.autotag_runs(30).unwrap();
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].report, r);
    assert_eq!(
        runs[0].report.stopped.as_deref(),
        Some("150 training scenes, need 200")
    );
    assert!(runs[0].report.tag_stats.is_empty());
}

#[tokio::test]
async fn a_dry_run_records_no_run() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    run(&stash, &embed, &db, &LOCK, true, 1).await.unwrap();
    assert!(db.autotag_runs(30).unwrap().is_empty());
    let (stash, embed) = library(150);
    run(&stash, &embed, &db, &LOCK, true, 1).await.unwrap();
    assert!(db.autotag_runs(30).unwrap().is_empty());
}

#[tokio::test]
async fn a_run_failing_after_embedding_is_recorded_with_the_error() {
    let (mut stash, embed) = library(210);
    stash.fail_reread = true;
    let db = Db::open_in_memory().unwrap();
    assert!(run(&stash, &embed, &db, &LOCK, false, 1).await.is_err());
    let runs = db.autotag_runs(30).unwrap();
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].report.embedded, 212);
    assert!(runs[0].report.cv_precision.is_some());
    assert_eq!(
        runs[0].report.stopped.as_deref(),
        Some("Stash: connection refused")
    );
}

#[tokio::test]
async fn a_run_whose_row_cannot_be_stored_writes_nothing() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    db.exec("DROP TABLE autotag_run").unwrap();
    assert!(run(&stash, &embed, &db, &LOCK, false, 1).await.is_err());
    assert!(stash.writes().is_empty());
    assert!(db.autotagged().unwrap().is_empty());
}

#[tokio::test]
async fn failed_writes_are_counted_in_the_run_row() {
    let (mut stash, embed) = library(210);
    stash.fail_writes = true;
    let db = Db::open_in_memory().unwrap();
    run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert_eq!(db.autotag_runs(30).unwrap()[0].report.write_failed, 2);
}

/// Adds `dusk` (5) to a random 30% of the training scenes, independent of their vectors,
/// so its own CV precision stays near that base rate, under the bar at every cutoff with
/// enough predictions. Returns the stash scene ids that carry it.
fn add_noisy_tag(stash: &FakeStash) -> Vec<String> {
    stash.tags.lock().unwrap().push(tag("5", "dusk"));
    let mut rng = Lcg(11);
    let mut with = vec![];
    for s in stash.scenes.lock().unwrap().iter_mut() {
        if !s.has_stash_id {
            continue;
        }
        if rng.next() > 0.4 {
            s.tag_ids.push("5".into());
            with.push(s.id.clone());
        }
    }
    with
}

fn stat<'a>(r: &'a Report, name: &str) -> &'a TagStat {
    r.tag_stats.iter().find(|t| t.name == name).unwrap()
}

#[test]
fn each_tag_is_tested_against_its_own_cutoff() {
    let x = ndarray::array![[0.0f32], [1.0]];
    let y = ndarray::array![[0.0f32, 1.0, 0.0, 1.0], [1.0, 0.0, 1.0, 0.0]];
    let cv = |cutoff| train::TagCv {
        support: 10,
        predicted: 10,
        precision: Some(0.8),
        recall: 0.5,
        cutoff,
    };
    let trained = train::Trained {
        model: train::fit(x.view(), y.view(), 1.0),
        cv_precision: Some(0.7),
        cv_recall: Some(0.4),
        per_tag: vec![cv(Some(0.3)), cv(None), cv(Some(0.8)), cv(Some(0.6))],
    };
    let labels = vec![
        tag("1", "outdoor"),
        tag("5", "dusk"),
        tag("3", "indoor"),
        tag("2", "night"),
    ];
    let scene = |tags: &[&str]| TagScene {
        id: "g".into(),
        tag_ids: tags.iter().map(|t| t.to_string()).collect(),
        has_stash_id: false,
        sprite: None,
        vtt: None,
    };
    let names = |p: ndarray::Array1<f32>, s: &TagScene, never: &[&str]| -> Vec<String> {
        let never: HashSet<String> = never.iter().map(|n| n.to_string()).collect();
        eligible_predictions(p.view(), &labels, &trained, s, &never)
            .iter()
            .map(|(t, ..)| t.name.clone())
            .collect()
    };
    // outdoor clears its low cutoff, indoor its high one; night (0.5) is under its 0.6;
    // dusk has no cutoff, so even 0.95 never writes it.
    let p = ndarray::array![0.35f32, 0.95, 0.85, 0.5];
    assert_eq!(names(p.clone(), &scene(&[]), &[]), ["outdoor", "indoor"]);
    // A tag already on the scene, or one a person removed, is not written.
    assert_eq!(names(p.clone(), &scene(&["3"]), &[]), ["outdoor"]);
    assert_eq!(names(p, &scene(&[]), &["outdoor"]), ["indoor"]);
    // Only the ineligible tag scores high: nothing, so the scene stays a gap.
    let p = ndarray::array![0.1f32, 0.95, 0.1, 0.1];
    assert!(names(p, &scene(&[]), &[]).is_empty());
    // The recorded cutoff is the tag's own.
    let s = scene(&[]);
    let p = ndarray::array![0.35f32, 0.0, 0.85, 0.0];
    let got = eligible_predictions(p.view(), &labels, &trained, &s, &HashSet::new());
    let cutoffs: Vec<f32> = got.iter().map(|(.., c)| *c).collect();
    assert_eq!(cutoffs, [0.3, 0.8]);
}

/// Three tags (5, 6, 7), one on each training scene at random, independent of the
/// vectors: no tag reaches the bar at any cutoff. Plus the gap `g1`.
fn unlearnable_library() -> (FakeStash, FakeEmbed) {
    let stash = FakeStash::default();
    *stash.tags.lock().unwrap() = vec![tag("5", "dusk"), tag("6", "rain"), tag("7", "fog")];
    let embed = FakeEmbed::new();
    let mut rng = Lcg(5);
    for i in 0..210 {
        let v: Vec<f32> = (0..DIMS).map(|_| rng.next()).collect();
        let t = match rng.next() {
            x if x < -1.0 / 3.0 => "5",
            x if x < 1.0 / 3.0 => "6",
            _ => "7",
        };
        let id = format!("s{i}");
        stash.add_scene(&id, &[t], true, VTT);
        embed.set(&id, v);
    }
    stash.add_scene("g1", &[], false, VTT);
    embed.set("g1", gap_vector(0.9, 0.9));
    (stash, embed)
}

#[tokio::test]
async fn no_eligible_tag_writes_nothing_and_records_why() {
    let (stash, embed) = unlearnable_library();
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert_eq!(
        r.stopped.as_deref(),
        Some("no tag reaches precision 0.7 with 5 predictions at any cutoff"),
        "{:?}",
        r.tag_stats
    );
    assert_eq!(r.tagged, 0);
    assert_eq!(r.cv_precision, None);
    assert!(stash.writes().is_empty());
    assert!(db.autotagged().unwrap().is_empty());
    let runs = db.autotag_runs(30).unwrap();
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].report.stopped, r.stopped);
    // The stats are kept, every tag ineligible with no cutoff, so the page shows why.
    assert_eq!(runs[0].report.tag_stats.len(), 3);
    assert!(
        runs[0]
            .report
            .tag_stats
            .iter()
            .all(|t| t.eligible == Some(false) && t.cutoff.is_none())
    );
}

#[tokio::test]
async fn the_run_records_each_tags_own_cutoff() {
    let (stash, embed) = library(210);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    for t in &r.tag_stats {
        assert_eq!(t.eligible, Some(t.cutoff.is_some()), "{t:?}");
    }
    assert!(stat(&r, "outdoor").cutoff.is_some());
}

#[tokio::test]
async fn the_job_never_writes_an_ineligible_tag() {
    let (stash, embed) = library(210);
    add_noisy_tag(&stash);
    let db = Db::open_in_memory().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, false, 1).await.unwrap();
    assert_eq!(
        stat(&r, "dusk").eligible,
        Some(false),
        "{:?}",
        stat(&r, "dusk")
    );
    assert_eq!(stat(&r, "outdoor").eligible, Some(true));
    assert_eq!(r.tagged, 2);
    assert!(
        stash
            .writes()
            .iter()
            .all(|(_, t)| !t.contains(&"5".to_string()))
    );
    let stored = db.autotag_latest_stats().unwrap();
    assert!(
        stored
            .iter()
            .any(|t| t.name == "dusk" && t.eligible == Some(false) && t.cutoff.is_none())
    );
    assert!(
        db.autotag_rows()
            .unwrap()
            .iter()
            .all(|r| !r.tags.contains(&"dusk".into()))
    );
}

const M: &str = "900";

/// The noisy library with stored vectors and auto-tagged scenes, as an earlier run (before
/// the floor) left them:
/// - `p1`: had `99`; outdoor and dusk written; still carries all.
/// - `p2`: dusk written; `3` added by hand since.
/// - `p3`: outdoor and dusk written; outdoor removed by hand since.
/// - `p4`: dusk written, then the marker removed by hand (to be re-tagged).
/// - `p5`: outdoor written; dusk added by hand since.
fn pruning_library() -> (FakeStash, Db, Vec<String>) {
    let (stash, embed) = library(210);
    let dusk = add_noisy_tag(&stash);
    let db = Db::open_in_memory().unwrap();
    store_all(&db, &stash, &embed, "m");
    stash.tags.lock().unwrap().push(tag(M, MARKER));
    for (id, tags, written) in [
        ("p1", &["99", "1", "5", M][..], &["outdoor", "dusk"][..]),
        ("p2", &["5", M, "3"], &["dusk"]),
        ("p3", &["5", M], &["outdoor", "dusk"]),
        ("p4", &["5"], &["dusk"]),
        ("p5", &["1", M, "5"], &["outdoor"]),
    ] {
        stash.add_scene(id, tags, false, VTT);
        let scored: Vec<(String, f32)> = written.iter().map(|n| (n.to_string(), 0.6)).collect();
        db.record_autotag(id, &scored, 0.45, 0.7, 1, 1).unwrap();
    }
    (stash, db, dusk)
}

fn tags_of(stash: &FakeStash, id: &str) -> Vec<String> {
    sorted(
        stash
            .scenes
            .lock()
            .unwrap()
            .iter()
            .find(|s| s.id == id)
            .unwrap()
            .tag_ids
            .clone(),
    )
}

fn row(db: &Db, id: &str) -> crate::db::AutotagRow {
    db.autotag_rows()
        .unwrap()
        .into_iter()
        .find(|r| r.scene_id == id)
        .unwrap()
}

#[tokio::test]
async fn prune_removes_only_auto_written_ineligible_tags_still_present() {
    let (stash, db, dusk) = pruning_library();
    let r = prune(&stash, &db, &LOCK, false, 50).await.unwrap();
    assert_eq!(r.stopped, None);
    assert!(r.ineligible.contains(&"dusk".to_string()), "{r:?}");
    assert!(!r.ineligible.contains(&"outdoor".to_string()));
    assert_eq!((r.scenes, r.tags_pruned, r.markers_removed), (3, 3, 2));
    // Pre-existing 99 and the eligible outdoor stay with the marker.
    assert_eq!(tags_of(&stash, "p1"), ids(&["1", "99", M]));
    // The hand-added 3 stays; nothing auto-written is left, so the marker goes.
    assert_eq!(tags_of(&stash, "p2"), ids(&["3"]));
    assert_eq!(tags_of(&stash, "p3"), Vec::<String>::new());
    // No marker: not ours. dusk by hand on p5: not ours.
    assert_eq!(tags_of(&stash, "p4"), ids(&["5"]));
    assert_eq!(tags_of(&stash, "p5"), ids(&["1", "5", M]));
    // Scenes never auto-tagged keep dusk.
    for id in &dusk {
        assert!(tags_of(&stash, id).contains(&"5".to_string()));
    }
    let written: Vec<String> = stash.writes().into_iter().map(|(s, _)| s).collect();
    assert_eq!(sorted(written), ids(&["p1", "p2", "p3"]));

    let p1 = row(&db, "p1");
    assert_eq!(
        (p1.tags, p1.pruned, p1.pruned_at),
        (
            vec!["outdoor".to_string()],
            vec!["dusk".to_string()],
            Some(50)
        )
    );
    // outdoor was removed by hand, not pruned: it stays in `tags`.
    let p3 = row(&db, "p3");
    assert_eq!(
        (p3.tags, p3.pruned),
        (vec!["outdoor".to_string()], vec!["dusk".to_string()])
    );
    for id in ["p4", "p5"] {
        assert!(row(&db, id).pruned.is_empty() && row(&db, id).pruned_at.is_none());
    }
    // Nothing embedded, no run recorded.
    assert!(db.autotag_runs(30).unwrap().is_empty());
}

#[tokio::test]
async fn prune_works_from_a_fresh_read() {
    let (stash, db, _) = pruning_library();
    // While training, a person adds 3 to p1 and takes dusk off p2.
    let p1 = changed(&stash, "p1", |s| s.tag_ids.push("3".into()));
    let p2 = changed(&stash, "p2", |s| s.tag_ids.retain(|t| t != "5"));
    stash.meanwhile.lock().unwrap().extend([p1, p2]);
    let r = prune(&stash, &db, &LOCK, false, 50).await.unwrap();
    assert_eq!(tags_of(&stash, "p1"), ids(&["1", "3", "99", M]));
    assert_eq!(tags_of(&stash, "p2"), ids(&["3", M]));
    assert_eq!(r.scenes, 2);
}

#[tokio::test]
async fn a_prune_dry_run_writes_nothing() {
    let (stash, db, _) = pruning_library();
    let before = db.autotag_rows().unwrap();
    let r = prune(&stash, &db, &LOCK, true, 50).await.unwrap();
    assert_eq!((r.scenes, r.tags_pruned, r.markers_removed), (3, 3, 2));
    assert!(stash.writes().is_empty());
    assert_eq!(db.autotag_rows().unwrap(), before);
}

#[tokio::test]
async fn a_prune_that_cannot_train_writes_nothing() {
    let (stash, embed) = library(150);
    let db = Db::open_in_memory().unwrap();
    store_all(&db, &stash, &embed, "m");
    let r = prune(&stash, &db, &LOCK, false, 50).await.unwrap();
    assert_eq!(r.stopped.as_deref(), Some("150 training scenes, need 200"));
    assert!(stash.writes().is_empty());
}

/// The library with the marker tag and three auto-tagged scenes, each predicting outdoor
/// (1) and night (2):
/// - `t1`: outdoor written, still on; night missing.
/// - `t2`: outdoor written, then removed by hand.
/// - `t3`: night and outdoor written, outdoor pruned since.
fn topup_library() -> (FakeStash, FakeEmbed, Db) {
    let (stash, embed) = library(210);
    stash.tags.lock().unwrap().push(tag(M, MARKER));
    let db = Db::open_in_memory().unwrap();
    for (id, tags, written) in [
        ("t1", &["1", M][..], &["outdoor"][..]),
        ("t2", &[M], &["outdoor"]),
        ("t3", &["2", M], &["night", "outdoor"]),
    ] {
        stash.add_scene(id, tags, false, VTT);
        embed.set(id, gap_vector(0.9, 0.9));
        let scored: Vec<(String, f32)> = written.iter().map(|n| (n.to_string(), 0.6)).collect();
        db.record_autotag(id, &scored, 0.45, 0.7, 1, 1).unwrap();
    }
    db.prune_autotag("t3", &["outdoor".into()], 2).unwrap();
    (stash, embed, db)
}

#[tokio::test]
async fn top_up_adds_eligible_tags_to_an_auto_tagged_scene() {
    let (stash, embed, db) = topup_library();
    let r = run(&stash, &embed, &db, &LOCK, false, 5).await.unwrap();
    assert_eq!(r.stopped, None);
    // Existing tags (the marker included) kept, night added.
    assert_eq!(sorted(stash.written("t1")), ids(&["1", "2", M]));
    let t1 = row(&db, "t1");
    assert_eq!(t1.tags, ["outdoor", "night"]);
    let run_id = db.autotag_runs(30).unwrap()[0].id;
    assert_eq!((t1.run_id, t1.written_at), (Some(run_id), 5));
    let scores = t1.scores.unwrap();
    assert_eq!(scores["outdoor"], 0.6);
    assert!(scores["night"] >= f64::from(stat(&r, "night").cutoff.unwrap()) - 1e-4);
    // Two gaps and three top-ups.
    assert_eq!(r.tagged, 5);
    assert!(stash.created.lock().unwrap().is_empty());
}

#[tokio::test]
async fn top_up_never_re_adds_a_tag_removed_by_hand() {
    let (stash, embed, db) = topup_library();
    run(&stash, &embed, &db, &LOCK, false, 5).await.unwrap();
    assert_eq!(sorted(stash.written("t2")), ids(&["2", M]));
    // outdoor stays on record as written (and so as removed by hand).
    assert_eq!(row(&db, "t2").tags, ["outdoor", "night"]);
    // A second run adds nothing anywhere: every scene has all it may get.
    let before = stash.writes().len();
    let r = run(&stash, &embed, &db, &LOCK, false, 6).await.unwrap();
    assert_eq!((r.tagged, stash.writes().len()), (0, before));
}

#[tokio::test]
async fn top_up_may_re_add_a_pruned_tag_now_eligible() {
    let (stash, embed, db) = topup_library();
    run(&stash, &embed, &db, &LOCK, false, 5).await.unwrap();
    assert_eq!(sorted(stash.written("t3")), ids(&["1", "2", M]));
    let t3 = row(&db, "t3");
    assert_eq!(t3.tags, ["night", "outdoor"]);
    // The prune stays on record; the page shows the name once, as written.
    assert_eq!(
        (t3.pruned, t3.pruned_at),
        (vec!["outdoor".to_string()], Some(2))
    );
}

#[tokio::test]
async fn top_up_skips_a_scene_whose_marker_was_removed() {
    let (stash, embed, db) = topup_library();
    // A person takes the marker off t1 (to have it re-tagged) while the job trains: it is
    // no longer topped up; with two vocabulary tags it is a gap again, and is re-tagged.
    let t1 = changed(&stash, "t1", |s| s.tag_ids.retain(|t| t != M));
    stash.meanwhile.lock().unwrap().push(t1);
    run(&stash, &embed, &db, &LOCK, false, 5).await.unwrap();
    assert_eq!(sorted(stash.written("t1")), ids(&["1", "2", M]));
    // Written as a gap: the row is replaced by this run's tags.
    assert_eq!(row(&db, "t1").tags, ["night"]);
}

#[tokio::test]
async fn a_dry_run_tops_up_nothing() {
    let (stash, embed, db) = topup_library();
    let before = db.autotag_rows().unwrap();
    let r = run(&stash, &embed, &db, &LOCK, true, 5).await.unwrap();
    assert_eq!(r.tagged, 5);
    assert!(stash.writes().is_empty());
    assert_eq!(db.autotag_rows().unwrap(), before);
    assert!(db.autotag_runs(30).unwrap().is_empty());
}

/// The scheduler spawns the job, so its future must be `Send` with the real clients.
#[allow(dead_code)] // compile-time check only
fn job_future_is_send(s: &crate::stash::Stash, e: &embed::Endpoint, db: &Db) {
    fn send<T: Send>(_: T) {}
    send(run(s, e, db, &LOCK, false, 0));
}
