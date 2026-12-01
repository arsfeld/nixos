//! Sprite embeddings and the auto-tag records.
//! The sprite client and the tagging job (later tasks) are the callers.
#![allow(dead_code)]

use super::*;

/// One scene's embedding, as stored.
#[derive(Debug, Clone, PartialEq)]
pub struct StoredEmbedding {
    pub scene_id: String,
    pub model: String,
    pub sprite_key: String,
    pub vector: Vec<f32>,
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
    pub fn autotagged(&self) -> Result<HashSet<String>> {
        self.with(|c| {
            let mut s = c.prepare("SELECT scene_id FROM autotag")?;
            let rows = s.query_map([], |r| r.get::<_, String>(0))?;
            Ok(all(rows)?.into_iter().collect())
        })
    }

    pub fn record_autotag(
        &self,
        scene_id: &str,
        tags: &[String],
        cutoff: f64,
        cv_precision: f64,
        now: i64,
    ) -> Result<()> {
        let tags = serde_json::to_string(tags)?;
        self.with(|c| {
            c.execute(
                "INSERT OR REPLACE INTO autotag (scene_id, tags, cutoff, cv_precision, written_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![scene_id, tags, cutoff, cv_precision, now],
            )?;
            Ok(())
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
        db.record_autotag("7", &["outdoor".into()], 0.4, 0.66, 1)
            .unwrap();
        assert!(db.autotagged().unwrap().contains("7"));
    }
}
