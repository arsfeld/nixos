use std::collections::HashMap;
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
        let v: Vec<f32> = (0..DIMS).map(|_| rng.next()).collect();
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
    assert!(r.cutoff.is_some());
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
    let cutoff = f64::from(r.cutoff.unwrap());
    for row in rows {
        assert_eq!(row.run_id, Some(run_id));
        let scores = row.scores.expect("scores");
        assert_eq!(
            sorted(scores.keys().cloned().collect()),
            sorted(row.tags.clone())
        );
        assert!(
            scores.values().all(|&p| p >= cutoff - 1e-4 && p <= 1.0),
            "{scores:?}"
        );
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
    assert!(runs[0].report.cutoff.is_some());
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

/// The scheduler spawns the job, so its future must be `Send` with the real clients.
#[allow(dead_code)] // compile-time check only
fn job_future_is_send(s: &crate::stash::Stash, e: &embed::Endpoint, db: &Db) {
    fn send<T: Send>(_: T) {}
    send(run(s, e, db, &LOCK, false, 0));
}
