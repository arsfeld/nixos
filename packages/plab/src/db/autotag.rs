//! Sprite embeddings, the auto-tag records, and one row per auto-tag run.
//! The tagging job writes them; the auto-tag page reads them.

use std::collections::BTreeMap;

use super::*;
use crate::autotag::{Report, TagStat};

/// A finished (or stopped, or failed) non-dry auto-tag run, as stored.
#[derive(Debug, Clone, PartialEq)]
pub struct AutotagRun {
    pub id: i64,
    pub finished_at: i64,
    pub report: Report,
}

/// One scene the job wrote tags on. `run_id` and `scores` are None for rows written
/// before schema v14.
#[derive(Debug, Clone, PartialEq)]
pub struct AutotagRow {
    pub scene_id: String,
    /// Written and not pruned.
    pub tags: Vec<String>,
    pub scores: Option<BTreeMap<String, f64>>,
    pub run_id: Option<i64>,
    pub written_at: i64,
    /// Written, then removed by `plab autotag --prune`; empty until a prune touched the row.
    pub pruned: Vec<String>,
    pub pruned_at: Option<i64>,
}

const RUN_COLUMNS: &str = "id, finished_at, embedded, embed_failed, skipped, training, vocab, \
    cutoff, cv_precision, cv_recall, tagged, tags_written, write_failed, record_failed, stopped, \
    tag_stats";

fn run_from_row(r: &rusqlite::Row) -> rusqlite::Result<(i64, i64, Report, String)> {
    let n = |i: usize| -> rusqlite::Result<usize> { Ok(r.get::<_, i64>(i)? as usize) };
    Ok((
        r.get(0)?,
        r.get(1)?,
        Report {
            embedded: n(2)?,
            embed_failed: n(3)?,
            skipped: n(4)?,
            training: n(5)?,
            vocab: n(6)?,
            // Column 7, the run's single cutoff, is NULL since per-tag cutoffs.
            cv_precision: r.get(8)?,
            cv_recall: r.get(9)?,
            tagged: n(10)?,
            tags_written: n(11)?,
            write_failed: n(12)?,
            record_failed: n(13)?,
            stopped: r.get(14)?,
            tag_stats: vec![],
        },
        r.get(15)?,
    ))
}

/// One scene's embedding, as stored.
#[derive(Debug, Clone, PartialEq)]
pub struct StoredEmbedding {
    pub scene_id: String,
    pub model: String,
    pub sprite_key: String,
    pub vector: Vec<f32>,
}

/// Four decimals: an f32 probability widened to f64 carries noise digits (0.8999999761…).
fn round4(x: f64) -> f64 {
    (x * 10_000.0).round() / 10_000.0
}

fn to_bytes(v: &[f32]) -> Vec<u8> {
    v.iter().flat_map(|x| x.to_le_bytes()).collect()
}

fn from_bytes(b: &[u8]) -> Vec<f32> {
    b.as_chunks::<4>()
        .0
        .iter()
        .map(|c| f32::from_le_bytes(*c))
        .collect()
}

impl Db {
    pub fn embeddings(&self) -> Result<Vec<StoredEmbedding>> {
        self.with(|c| {
            let mut s = c.prepare(
                "SELECT scene_id, model, sprite_key, vector FROM scene_embedding ORDER BY scene_id",
            )?;
            let rows = s.query_map([], |r| {
                let blob: Vec<u8> = r.get(3)?;
                Ok(StoredEmbedding {
                    scene_id: r.get(0)?,
                    model: r.get(1)?,
                    sprite_key: r.get(2)?,
                    vector: from_bytes(&blob),
                })
            })?;
            all(rows)
        })
    }

    /// Insert or replace the scene's embedding.
    pub fn put_embedding(&self, e: &StoredEmbedding, now: i64) -> Result<()> {
        self.with(|c| {
            c.execute(
                "INSERT INTO scene_embedding (scene_id, model, sprite_key, vector, embedded_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(scene_id) DO UPDATE SET model = excluded.model,
                   sprite_key = excluded.sprite_key, vector = excluded.vector,
                   embedded_at = excluded.embedded_at",
                params![e.scene_id, e.model, e.sprite_key, to_bytes(&e.vector), now],
            )?;
            Ok(())
        })
    }

    /// Scene ids the auto-tag job has already written.
    #[cfg(test)]
    pub fn autotagged(&self) -> Result<HashSet<String>> {
        self.with(|c| {
            let mut s = c.prepare("SELECT scene_id FROM autotag")?;
            let rows = s.query_map([], |r| r.get::<_, String>(0))?;
            Ok(all(rows)?.into_iter().collect())
        })
    }

    /// The tags written on a scene, each with its probability, by run `run_id`.
    pub fn record_autotag(
        &self,
        scene_id: &str,
        tags: &[(String, f32)],
        cutoff: f64,
        cv_precision: f64,
        run_id: i64,
        now: i64,
    ) -> Result<()> {
        let names: Vec<&str> = tags.iter().map(|(n, _)| n.as_str()).collect();
        let scores: BTreeMap<&str, f64> = tags
            .iter()
            .map(|(n, p)| (n.as_str(), round4(f64::from(*p))))
            .collect();
        let names = serde_json::to_string(&names)?;
        let scores = serde_json::to_string(&scores)?;
        self.with(|c| {
            c.execute(
                // An upsert, not a replace: a scene re-tagged after a prune keeps the record
                // of what was pruned from it.
                "INSERT INTO autotag
                   (scene_id, tags, cutoff, cv_precision, written_at, run_id, scores)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(scene_id) DO UPDATE SET tags = excluded.tags,
                   cutoff = excluded.cutoff, cv_precision = excluded.cv_precision,
                   written_at = excluded.written_at, run_id = excluded.run_id,
                   scores = excluded.scores",
                params![scene_id, names, cutoff, cv_precision, now, run_id, scores],
            )?;
            Ok(())
        })
    }

    /// Every scene the job wrote, newest first.
    pub fn autotag_rows(&self) -> Result<Vec<AutotagRow>> {
        let raw = self.with(|c| {
            let mut s = c.prepare(
                "SELECT scene_id, tags, scores, run_id, written_at, pruned, pruned_at
                 FROM autotag ORDER BY written_at DESC, scene_id",
            )?;
            let rows = s.query_map([], |r| {
                Ok((
                    (
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, Option<String>>(2)?,
                        r.get::<_, Option<i64>>(3)?,
                        r.get::<_, i64>(4)?,
                    ),
                    (r.get::<_, Option<String>>(5)?, r.get::<_, Option<i64>>(6)?),
                ))
            })?;
            all(rows)
        })?;
        raw.into_iter()
            .map(
                |((scene_id, tags, scores, run_id, written_at), (pruned, pruned_at))| {
                    Ok(AutotagRow {
                        scene_id,
                        tags: serde_json::from_str(&tags)?,
                        scores: scores.map(|s| serde_json::from_str(&s)).transpose()?,
                        run_id,
                        written_at,
                        pruned: pruned
                            .map(|p| serde_json::from_str(&p))
                            .transpose()?
                            .unwrap_or_default(),
                        pruned_at,
                    })
                },
            )
            .collect()
    }

    /// A top-up of an auto-tagged scene by run `run_id`: `tags` appended to its written
    /// `tags` (each once), their scores merged in, the row stamped with the run and `now`.
    /// A pruned name written again moves back: out of `pruned` (and `pruned_at` cleared once
    /// `pruned` is empty), into `tags`. The row's cutoff and CV precision stay those it was
    /// created with.
    pub fn append_autotag(
        &self,
        scene_id: &str,
        tags: &[(String, f32)],
        run_id: i64,
        now: i64,
    ) -> Result<()> {
        self.with(|c| {
            let tx = c.transaction()?;
            let (names, scores, pruned, pruned_at): (
                String,
                Option<String>,
                Option<String>,
                Option<i64>,
            ) = tx.query_row(
                "SELECT tags, scores, pruned, pruned_at FROM autotag WHERE scene_id = ?1",
                [scene_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )?;
            let mut pruned: Option<Vec<String>> =
                pruned.map(|p| serde_json::from_str(&p)).transpose()?;
            let mut names: Vec<String> = serde_json::from_str(&names)?;
            let mut scores: BTreeMap<String, f64> = match scores {
                Some(s) => serde_json::from_str(&s)?,
                None => BTreeMap::new(),
            };
            for (n, p) in tags {
                if !names.contains(n) {
                    names.push(n.clone());
                }
                scores.insert(n.clone(), round4(f64::from(*p)));
                if let Some(pr) = pruned.as_mut() {
                    pr.retain(|x| x != n);
                }
            }
            let pruned_at = pruned
                .as_ref()
                .is_some_and(|p| !p.is_empty())
                .then_some(pruned_at)
                .flatten();
            let pruned = pruned.map(|p| serde_json::to_string(&p)).transpose()?;
            tx.execute(
                "UPDATE autotag SET tags = ?2, scores = ?3, run_id = ?4, written_at = ?5,
                   pruned = ?6, pruned_at = ?7
                 WHERE scene_id = ?1",
                params![
                    scene_id,
                    serde_json::to_string(&names)?,
                    serde_json::to_string(&scores)?,
                    run_id,
                    now,
                    pruned,
                    pruned_at
                ],
            )?;
            tx.commit()?;
            Ok(())
        })
    }

    /// Moves `names` from the scene's written `tags` to its `pruned` list, stamped `now`.
    pub fn prune_autotag(&self, scene_id: &str, names: &[String], now: i64) -> Result<()> {
        self.with(|c| {
            let tx = c.transaction()?;
            let (tags, pruned): (String, Option<String>) = tx.query_row(
                "SELECT tags, pruned FROM autotag WHERE scene_id = ?1",
                [scene_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            let mut tags: Vec<String> = serde_json::from_str(&tags)?;
            let mut pruned: Vec<String> = match pruned {
                Some(p) => serde_json::from_str(&p)?,
                None => vec![],
            };
            tags.retain(|t| !names.contains(t));
            for n in names {
                if !pruned.contains(n) {
                    pruned.push(n.clone());
                }
            }
            tx.execute(
                "UPDATE autotag SET tags = ?2, pruned = ?3, pruned_at = ?4 WHERE scene_id = ?1",
                params![
                    scene_id,
                    serde_json::to_string(&tags)?,
                    serde_json::to_string(&pruned)?,
                    now
                ],
            )?;
            tx.commit()?;
            Ok(())
        })
    }

    /// Store a run: a new row when `id` is None, else that row replaced. Returns its id.
    /// The run's single `cutoff` column is written NULL: each tag has its own, in
    /// `tag_stats`.
    pub fn save_autotag_run(&self, id: Option<i64>, finished_at: i64, r: &Report) -> Result<i64> {
        let stats = serde_json::to_string(&r.tag_stats)?;
        let n = |v: usize| v as i64;
        self.with(|c| {
            c.execute(
                "INSERT OR REPLACE INTO autotag_run (id, finished_at, embedded, embed_failed,
                   skipped, training, vocab, cutoff, cv_precision, cv_recall, tagged,
                   tags_written, write_failed, record_failed, stopped, tag_stats)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                params![
                    id,
                    finished_at,
                    n(r.embedded),
                    n(r.embed_failed),
                    n(r.skipped),
                    n(r.training),
                    n(r.vocab),
                    r.cv_precision,
                    r.cv_recall,
                    n(r.tagged),
                    n(r.tags_written),
                    n(r.write_failed),
                    n(r.record_failed),
                    r.stopped,
                    stats
                ],
            )?;
            Ok(id.unwrap_or_else(|| c.last_insert_rowid()))
        })
    }

    /// The newest `limit` runs, newest first.
    pub fn autotag_runs(&self, limit: usize) -> Result<Vec<AutotagRun>> {
        let raw = self.with(|c| {
            let mut s = c.prepare(&format!(
                "SELECT {RUN_COLUMNS} FROM autotag_run ORDER BY id DESC LIMIT ?1"
            ))?;
            let rows = s.query_map([limit as i64], run_from_row)?;
            all(rows)
        })?;
        raw.into_iter()
            .map(|(id, finished_at, mut report, stats)| {
                report.tag_stats = serde_json::from_str(&stats)?;
                Ok(AutotagRun {
                    id,
                    finished_at,
                    report,
                })
            })
            .collect()
    }

    /// The per-tag stats of the newest run that trained; empty when none has.
    pub fn autotag_latest_stats(&self) -> Result<Vec<TagStat>> {
        let stats: Option<String> = self.with(|c| {
            Ok(c.query_row(
                "SELECT tag_stats FROM autotag_run WHERE tag_stats != '[]'
                 ORDER BY id DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .optional()?)
        })?;
        Ok(match stats {
            Some(s) => serde_json::from_str(&s)?,
            None => vec![],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn emb(key: &str, v: Vec<f32>) -> StoredEmbedding {
        StoredEmbedding {
            scene_id: "7".into(),
            model: "m".into(),
            sprite_key: key.into(),
            vector: v,
        }
    }

    #[test]
    fn embedding_round_trips() {
        let db = Db::open_in_memory().unwrap();
        let e = emb("a.jpg", vec![0.5, -1.0, 3.25]);
        db.put_embedding(&e, 1).unwrap();
        assert_eq!(db.embeddings().unwrap(), vec![e]);
    }

    #[test]
    fn put_embedding_replaces() {
        let db = Db::open_in_memory().unwrap();
        db.put_embedding(&emb("a.jpg", vec![1.0]), 1).unwrap();
        db.put_embedding(&emb("b.jpg", vec![2.0]), 2).unwrap();
        let all = db.embeddings().unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].sprite_key, "b.jpg");
    }

    #[test]
    fn record_autotag_lists_scene() {
        let db = Db::open_in_memory().unwrap();
        db.record_autotag("7", &[("outdoor".into(), 0.5)], 0.4, 0.66, 1, 1)
            .unwrap();
        assert!(db.autotagged().unwrap().contains("7"));
    }

    fn stat(id: &str, name: &str, precision: Option<f64>) -> TagStat {
        TagStat {
            tag_id: id.into(),
            name: name.into(),
            support: 12,
            precision,
            recall: 0.25,
            eligible: Some(precision.is_some_and(|p| p >= 0.7)),
            cutoff: precision.filter(|&p| p >= 0.7).map(|_| 0.425),
        }
    }

    #[test]
    fn run_round_trips_newest_first() {
        let db = Db::open_in_memory().unwrap();
        let stopped = Report {
            embedded: 3,
            training: 40,
            stopped: Some("40 training scenes, need 200".into()),
            ..Report::default()
        };
        let trained = Report {
            embedded: 1,
            embed_failed: 2,
            skipped: 3,
            training: 210,
            vocab: 2,
            cv_precision: Some(0.7),
            cv_recall: Some(0.31),
            tagged: 4,
            tags_written: 6,
            write_failed: 1,
            record_failed: 1,
            stopped: None,
            tag_stats: vec![stat("1", "outdoor", Some(0.8)), stat("2", "night", None)],
        };
        let a = db.save_autotag_run(None, 100, &stopped).unwrap();
        let b = db.save_autotag_run(None, 200, &trained).unwrap();
        assert_ne!(a, b);
        let runs = db.autotag_runs(30).unwrap();
        assert_eq!(
            runs,
            vec![
                AutotagRun {
                    id: b,
                    finished_at: 200,
                    report: trained.clone()
                },
                AutotagRun {
                    id: a,
                    finished_at: 100,
                    report: stopped.clone()
                },
            ]
        );
        assert_eq!(db.autotag_runs(1).unwrap().len(), 1);
        // A later run that did not train leaves the trained run's stats the latest.
        db.save_autotag_run(None, 300, &stopped).unwrap();
        assert_eq!(db.autotag_latest_stats().unwrap(), trained.tag_stats);
    }

    #[test]
    fn save_autotag_run_replaces_by_id() {
        let db = Db::open_in_memory().unwrap();
        let id = db.save_autotag_run(None, 1, &Report::default()).unwrap();
        let done = Report {
            tagged: 5,
            ..Report::default()
        };
        assert_eq!(db.save_autotag_run(Some(id), 2, &done).unwrap(), id);
        let runs = db.autotag_runs(30).unwrap();
        assert_eq!(runs.len(), 1);
        assert_eq!((runs[0].finished_at, runs[0].report.tagged), (2, 5));
        assert!(db.autotag_latest_stats().unwrap().is_empty());
    }

    #[test]
    fn autotag_rows_with_and_without_run() {
        let db = Db::open_in_memory().unwrap();
        // A row written before v14 has neither run nor scores.
        db.exec(
            "INSERT INTO autotag (scene_id, tags, cutoff, cv_precision, written_at)
             VALUES ('old', '[\"indoor\"]', 0.4, 0.66, 5)",
        )
        .unwrap();
        db.record_autotag(
            "new",
            &[("outdoor".into(), 0.75), ("night".into(), 0.123456)],
            0.4,
            0.7,
            9,
            10,
        )
        .unwrap();
        let rows = db.autotag_rows().unwrap();
        assert_eq!(
            rows,
            vec![
                AutotagRow {
                    scene_id: "new".into(),
                    tags: vec!["outdoor".into(), "night".into()],
                    scores: Some(BTreeMap::from([
                        ("night".into(), 0.1235),
                        ("outdoor".into(), 0.75)
                    ])),
                    run_id: Some(9),
                    written_at: 10,
                    pruned: vec![],
                    pruned_at: None,
                },
                AutotagRow {
                    scene_id: "old".into(),
                    tags: vec!["indoor".into()],
                    scores: None,
                    run_id: None,
                    written_at: 5,
                    pruned: vec![],
                    pruned_at: None,
                },
            ]
        );
    }

    #[test]
    fn prune_moves_names_from_tags_to_pruned() {
        let db = Db::open_in_memory().unwrap();
        db.record_autotag(
            "7",
            &[
                ("outdoor".into(), 0.9),
                ("dusk".into(), 0.5),
                ("rain".into(), 0.6),
            ],
            0.4,
            0.7,
            1,
            1,
        )
        .unwrap();
        db.prune_autotag("7", &["dusk".into()], 20).unwrap();
        db.prune_autotag("7", &["rain".into(), "dusk".into()], 30)
            .unwrap();
        let row = &db.autotag_rows().unwrap()[0];
        assert_eq!(row.tags, ["outdoor"]);
        assert_eq!(row.pruned, ["dusk", "rain"]);
        assert_eq!(row.pruned_at, Some(30));
        // Scores of pruned tags are kept, for the page.
        assert_eq!(row.scores.as_ref().unwrap().len(), 3);
        assert!(db.prune_autotag("missing", &["dusk".into()], 1).is_err());
    }

    #[test]
    fn a_new_run_stores_no_single_cutoff() {
        let db = Db::open_in_memory().unwrap();
        db.save_autotag_run(None, 1, &Report::default()).unwrap();
        let cutoff: Option<f64> = db
            .with(|c| Ok(c.query_row("SELECT cutoff FROM autotag_run", [], |r| r.get(0))?))
            .unwrap();
        assert_eq!(cutoff, None);
    }

    #[test]
    fn append_adds_names_merges_scores_and_moves_pruned_names_back() {
        let db = Db::open_in_memory().unwrap();
        db.record_autotag(
            "7",
            &[
                ("outdoor".into(), 0.9),
                ("dusk".into(), 0.5),
                ("rain".into(), 0.5),
            ],
            0.4,
            0.7,
            1,
            1,
        )
        .unwrap();
        db.prune_autotag("7", &["dusk".into(), "rain".into()], 20)
            .unwrap();
        db.append_autotag("7", &[("night".into(), 0.8), ("dusk".into(), 0.75)], 2, 30)
            .unwrap();
        let row = &db.autotag_rows().unwrap()[0];
        assert_eq!(row.tags, ["outdoor", "night", "dusk"]);
        // dusk moved back; rain is still pruned, so the stamp stays.
        assert_eq!(row.pruned, ["rain"]);
        assert_eq!(row.pruned_at, Some(20));
        assert_eq!((row.run_id, row.written_at), (Some(2), 30));
        assert_eq!(
            row.scores.clone().unwrap(),
            BTreeMap::from([
                ("dusk".into(), 0.75),
                ("night".into(), 0.8),
                ("outdoor".into(), 0.9),
                ("rain".into(), 0.5)
            ])
        );
        // The last pruned name written again: nothing pruned, no stamp.
        db.append_autotag("7", &[("rain".into(), 0.72)], 3, 40)
            .unwrap();
        let row = &db.autotag_rows().unwrap()[0];
        assert_eq!(row.tags, ["outdoor", "night", "dusk", "rain"]);
        assert!(row.pruned.is_empty());
        assert_eq!(row.pruned_at, None);
        assert!(db.append_autotag("missing", &[], 2, 30).is_err());
    }

    #[test]
    fn append_to_a_row_without_scores() {
        let db = Db::open_in_memory().unwrap();
        db.exec(
            "INSERT INTO autotag (scene_id, tags, cutoff, cv_precision, written_at)
             VALUES ('old', '[\"indoor\"]', 0.4, 0.66, 5)",
        )
        .unwrap();
        db.append_autotag("old", &[("night".into(), 0.8)], 3, 9)
            .unwrap();
        let row = &db.autotag_rows().unwrap()[0];
        assert_eq!(row.tags, ["indoor", "night"]);
        assert_eq!(
            row.scores.clone().unwrap(),
            BTreeMap::from([("night".into(), 0.8)])
        );
    }

    #[test]
    fn stats_recorded_before_the_floor_have_no_eligibility() {
        let db = Db::open_in_memory().unwrap();
        let id = db.save_autotag_run(None, 1, &Report::default()).unwrap();
        db.exec(&format!(
            "UPDATE autotag_run SET tag_stats = '[{{\"tag_id\": \"1\", \"name\": \"outdoor\", \
             \"support\": 12, \"precision\": 0.8, \"recall\": 0.25}}]' WHERE id = {id}"
        ))
        .unwrap();
        assert_eq!(db.autotag_latest_stats().unwrap()[0].eligible, None);
    }

    #[test]
    fn a_retag_after_a_prune_keeps_the_pruned_record() {
        let db = Db::open_in_memory().unwrap();
        db.record_autotag("7", &[("dusk".into(), 0.5)], 0.4, 0.7, 1, 1)
            .unwrap();
        db.prune_autotag("7", &["dusk".into()], 20).unwrap();
        db.record_autotag("7", &[("outdoor".into(), 0.8)], 0.45, 0.72, 2, 30)
            .unwrap();
        let row = &db.autotag_rows().unwrap()[0];
        assert_eq!(row.tags, ["outdoor"]);
        assert_eq!((row.run_id, row.written_at), (Some(2), 30));
        assert_eq!(row.pruned, ["dusk"]);
        assert_eq!(row.pruned_at, Some(20));
    }

    #[test]
    fn a_v14_autotag_row_migrates() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("v14.db");
        {
            let c = rusqlite::Connection::open(&path).unwrap();
            for m in &super::super::MIGRATIONS[..14] {
                c.execute_batch(m).unwrap();
            }
            c.execute(
                "INSERT INTO autotag (scene_id, tags, cutoff, cv_precision, written_at, run_id, scores)
                 VALUES ('a', '[\"outdoor\"]', 0.4, 0.66, 5, 2, '{\"outdoor\": 0.5}')",
                [],
            )
            .unwrap();
            c.pragma_update(None, "user_version", 14).unwrap();
        }
        let db = Db::open(&path).unwrap();
        assert_eq!(db.user_version().unwrap(), super::super::USER_VERSION);
        let rows = db.autotag_rows().unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].tags, ["outdoor"]);
        assert_eq!(rows[0].run_id, Some(2));
        assert!(rows[0].pruned.is_empty());
        assert_eq!(rows[0].pruned_at, None);
        db.prune_autotag("a", &["outdoor".into()], 9).unwrap();
        assert_eq!(db.autotag_rows().unwrap()[0].pruned, ["outdoor"]);
    }
}
