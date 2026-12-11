//! Downloads, their files, and the scenes those files became.

use super::*;

/// The download a library file came from, as `link_scene` finds it.
#[derive(Debug, Clone, PartialEq)]
pub struct Link {
    pub download_id: i64,
    pub source: String,
    pub release_title: String,
    /// The grab rule's studio (grabs only).
    pub grab_studio: Option<String>,
    /// Absolute path of the copied tracker image (plab adds only).
    pub cover: Option<String>,
}

/// What the grab job knew when it took a release: the search that found it and how it
/// won over the other copies of the same scene. Stored as JSON on the download.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GrabReason {
    /// The studio rule's Prowlarr query.
    pub query: String,
    /// The indexer the chosen copy came from, its seeders and size in bytes.
    pub indexer: Option<String>,
    pub seeders: Option<f64>,
    pub size: Option<f64>,
    /// When the indexer says it was published (RFC 3339, as Prowlarr gave it).
    pub published: Option<String>,
    /// Copies of the scene the search returned that passed the filters (the chosen one too).
    pub copies: usize,
}

/// One grab, as the Grabs tab lists it.
#[derive(Debug, Clone, PartialEq)]
pub struct GrabEntry {
    /// The grab rule's studio.
    pub studio: String,
    pub title: String,
    /// ISO 8601, as the grab job (or vault-grab before it) wrote it.
    pub at: String,
    pub download_id: Option<i64>,
    /// The scene keys that marked it new, sorted.
    pub keys: Vec<String>,
    pub reason: Option<GrabReason>,
    /// The Stash scenes the download's files became, sorted.
    pub scene_ids: Vec<String>,
    /// Where the download's files are in the library, each as `/<studio>/<release>/` (or
    /// `/<studio>/<file>` for a single-file torrent), sorted: what finds its scenes in Stash
    /// by path when none is linked.
    pub folders: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FileRow {
    pub path: String,
    pub scene_id: Option<String>,
    pub outcome: Option<String>,
    pub label: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct DownloadRow {
    pub id: i64,
    pub source: String,
    pub topic_id: Option<u64>,
    pub release_title: String,
    /// The grab rule's studio (grabs only).
    pub studio: Option<String>,
    pub state: String,
    pub hash: Option<String>,
    pub added_at: Option<i64>,
    /// The torrent finished and its files are all recorded (`files_synced = 1`).
    pub files_synced: bool,
    pub files: Vec<FileRow>,
}

impl Db {
    // provenance

    /// Added downloads whose files are not recorded yet: (id, torrent hash). Provenance
    /// covers videos only: games land outside the Vault library, so they never pend.
    pub fn unsynced_downloads(&self) -> Result<Vec<(i64, String)>> {
        self.with(|c| {
            let mut stmt = c.prepare(
                "SELECT id, torrent_hash FROM download
                 WHERE state = 'added' AND section = 'video' AND torrent_hash IS NOT NULL
                   AND files_synced = 0 ORDER BY id",
            )?;
            all(stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?)
        })
    }

    /// Record some of a download's library-relative file paths (those already recorded are
    /// kept). With `finished`, the torrent is done and the download is synced from now on.
    pub fn record_files(&self, download_id: i64, paths: &[String], finished: bool) -> Result<()> {
        self.with(|c| {
            let tx = c.transaction()?;
            for p in paths {
                tx.execute(
                    "INSERT OR IGNORE INTO download_file (download_id, path) VALUES (?1, ?2)",
                    params![download_id, p],
                )?;
            }
            if finished {
                tx.execute(
                    "UPDATE download SET files_synced = 1 WHERE id = ?1",
                    [download_id],
                )?;
            }
            tx.commit()?;
            Ok(())
        })
    }

    /// A finished download's files, recorded and synced.
    #[cfg(test)]
    pub fn save_files(&self, download_id: i64, paths: &[String]) -> Result<()> {
        self.record_files(download_id, paths, true)
    }

    /// Those of `hashes` that belong to a video download whose files are not recorded yet
    /// (a games hash never is, so prune never holds one back).
    pub fn unsynced_among(&self, hashes: &[String]) -> Result<HashSet<String>> {
        self.with(|c| {
            let mut stmt = c.prepare(
                "SELECT 1 FROM download
                 WHERE torrent_hash = ?1 AND state = 'added' AND section = 'video' AND files_synced = 0",
            )?;
            let mut out = HashSet::new();
            for h in hashes {
                if stmt.exists([h])? {
                    out.insert(h.clone());
                }
            }
            Ok(out)
        })
    }

    /// The download a library file came from (the newest, if several recorded it). With a
    /// scene id, the file is linked to that scene too.
    pub fn link_scene(&self, path: &str, scene_id: Option<&str>) -> Result<Option<Link>> {
        self.with(|c| {
            let link = c
                .query_row(
                    "SELECT d.id, d.source, d.release_title,
                            (SELECT g.studio FROM grab_seen g WHERE g.download_id = d.id LIMIT 1),
                            d.cover
                     FROM download_file f JOIN download d ON d.id = f.download_id
                     WHERE f.path = ?1 ORDER BY d.id DESC LIMIT 1",
                    [path],
                    |r| {
                        Ok(Link {
                            download_id: r.get(0)?,
                            source: r.get(1)?,
                            release_title: r.get(2)?,
                            grab_studio: r.get(3)?,
                            cover: r.get(4)?,
                        })
                    },
                )
                .optional()?;
            if let (Some(l), Some(sid)) = (&link, scene_id) {
                c.execute(
                    "UPDATE download_file SET scene_id = ?3 WHERE download_id = ?1 AND path = ?2",
                    params![l.download_id, path, sid],
                )?;
            }
            Ok(link)
        })
    }

    /// What identify made of a linked scene. A scene no download file is linked to is a no-op.
    pub fn record_outcome(&self, scene_id: &str, outcome: &str, label: Option<&str>) -> Result<()> {
        self.with(|c| {
            c.execute(
                "UPDATE download_file SET outcome = ?2, label = ?3 WHERE scene_id = ?1",
                params![scene_id, outcome, label],
            )?;
            Ok(())
        })
    }

    #[cfg(test)]
    pub fn outcome_of(&self, scene_id: &str) -> Result<(Option<String>, Option<String>)> {
        self.with(|c| {
            Ok(c.query_row(
                "SELECT outcome, label FROM download_file WHERE scene_id = ?1",
                [scene_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?)
        })
    }

    // grab

    pub fn grabbed(&self, studio: &str, keys: &BTreeSet<String>) -> Result<bool> {
        self.with(|c| {
            let mut stmt =
                c.prepare("SELECT 1 FROM grab_seen WHERE studio = ?1 AND scene_key = ?2")?;
            for k in keys {
                if stmt.exists(params![studio, k])? {
                    return Ok(true);
                }
            }
            Ok(false)
        })
    }

    /// The grab keys recorded for `studio` that start with `prefix`.
    pub fn grab_keys_with_prefix(&self, studio: &str, prefix: &str) -> Result<Vec<String>> {
        self.with(|c| {
            let mut stmt = c.prepare(
                "SELECT scene_key FROM grab_seen WHERE studio = ?1 AND substr(scene_key, 1, length(?2)) = ?2",
            )?;
            all(stmt.query_map(params![studio, prefix], |r| r.get(0))?)
        })
    }

    pub fn record_grab(
        &self,
        studio: &str,
        keys: &BTreeSet<String>,
        title: &str,
        at: &str,
        download_id: Option<i64>,
    ) -> Result<()> {
        self.with(|c| {
            let tx = c.transaction()?;
            for k in keys {
                tx.execute(
                    "INSERT OR REPLACE INTO grab_seen (studio, scene_key, title, at, download_id) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![studio, k, title, at, download_id],
                )?;
            }
            tx.commit()?;
            Ok(())
        })
    }

    /// Why the grab job took download `download_id`: kept for the Grabs tab.
    pub fn set_grab_reason(&self, download_id: i64, reason: &GrabReason) -> Result<()> {
        let json = serde_json::to_string(reason)?;
        self.with(|c| {
            c.execute(
                "UPDATE download SET grab_reason = ?2 WHERE id = ?1",
                params![download_id, json],
            )?;
            Ok(())
        })
    }

    /// Every grab ever made, newest first: one entry per grabbed release, with the scene
    /// keys it was recorded under. Grabs imported from vault-grab have no download.
    pub fn grab_history(&self) -> Result<Vec<GrabEntry>> {
        self.with(|c| {
            let mut stmt = c.prepare(
                "SELECT g.studio, g.title, g.at, g.download_id, GROUP_CONCAT(g.scene_key, ' '),
                        d.grab_reason,
                        (SELECT GROUP_CONCAT(DISTINCT f.scene_id) FROM download_file f
                         WHERE f.download_id = g.download_id AND f.scene_id IS NOT NULL),
                        (SELECT GROUP_CONCAT(f.path, char(10)) FROM download_file f
                         WHERE f.download_id = g.download_id)
                 FROM grab_seen g LEFT JOIN download d ON d.id = g.download_id
                 GROUP BY g.studio, g.title, g.at, g.download_id
                 ORDER BY g.at DESC, g.studio, g.title",
            )?;
            all(stmt.query_map([], |r| {
                let keys: String = r.get(4)?;
                let mut keys: Vec<String> = keys.split(' ').map(str::to_owned).collect();
                keys.sort();
                let reason: Option<String> = r.get(5)?;
                let scenes: Option<String> = r.get(6)?;
                let mut scene_ids: Vec<String> = scenes
                    .map(|s| s.split(',').map(str::to_owned).collect())
                    .unwrap_or_default();
                scene_ids.sort();
                let paths: Option<String> = r.get(7)?;
                let mut folders: Vec<String> = paths
                    .iter()
                    .flat_map(|p| p.lines())
                    .filter_map(release_folder)
                    .collect();
                folders.sort();
                folders.dedup();
                Ok(GrabEntry {
                    studio: r.get(0)?,
                    title: r.get(1)?,
                    at: r.get(2)?,
                    download_id: r.get(3)?,
                    keys,
                    // An unreadable reason is shown as none rather than failing the list.
                    reason: reason.and_then(|s| serde_json::from_str(&s).ok()),
                    scene_ids,
                    folders,
                })
            })?)
        })
    }

    /// The grab job's scene keys per download it made, for the owned check: a grabbed
    /// release often names its scene without a day (`[2026 г., …]`), which `same::sig`
    /// cannot sign, so cards are matched to it by the grab job's own keys. Grabs imported
    /// from vault-grab have no download and are left out.
    pub fn grab_keys(&self) -> Result<Vec<crate::same::GrabKeys>> {
        self.with(|c| {
            let mut stmt = c.prepare(
                "SELECT download_id, studio, GROUP_CONCAT(scene_key, ' ') FROM grab_seen
                 WHERE download_id IS NOT NULL GROUP BY download_id, studio ORDER BY download_id",
            )?;
            all(stmt.query_map([], |r| {
                let keys: String = r.get(2)?;
                Ok(crate::same::GrabKeys {
                    download_id: r.get(0)?,
                    studio: r.get(1)?,
                    keys: keys.split(' ').map(str::to_owned).collect(),
                })
            })?)
        })
    }

    /// Every video download, queued or added and of any age, for the owned check
    /// (`same::Owned`).
    pub fn download_titles(&self) -> Result<Vec<crate::same::DownloadTitle>> {
        self.with(|c| {
            let mut stmt = c.prepare(
                "SELECT id, topic_id, release_title FROM download WHERE section = 'video' ORDER BY id",
            )?;
            all(stmt.query_map([], |r| {
                Ok(crate::same::DownloadTitle {
                    id: r.get(0)?,
                    topic_id: r.get(1)?,
                    title: r.get(2)?,
                })
            })?)
        })
    }

    /// Every queued video download, and those added at or after `since`, newest first, with
    /// their files: the downloads that get a status. Games are outside provenance, and so
    /// are downloads added before it existed (`files_synced = 2`).
    pub fn download_rows(&self, since: i64) -> Result<Vec<DownloadRow>> {
        self.with(|c| {
            let mut stmt = c.prepare(
                "SELECT d.id, d.source, d.topic_id, d.release_title,
                        (SELECT g.studio FROM grab_seen g WHERE g.download_id = d.id LIMIT 1),
                        d.state, d.torrent_hash, d.added_at, d.files_synced
                 FROM download d
                 WHERE d.section = 'video' AND d.files_synced != 2
                   AND (d.state = 'queued' OR d.added_at >= ?1)
                 ORDER BY COALESCE(d.added_at, d.queued_at) DESC, d.id DESC",
            )?;
            let mut rows = all(stmt.query_map([since], |r| {
                    Ok(DownloadRow {
                        id: r.get(0)?,
                        source: r.get(1)?,
                        topic_id: r.get(2)?,
                        release_title: r.get(3)?,
                        studio: r.get(4)?,
                        state: r.get(5)?,
                        hash: r.get(6)?,
                        added_at: r.get(7)?,
                        files_synced: r.get::<_, i64>(8)? == 1,
                        files: vec![],
                    })
                })?)?;
            let mut files = c.prepare(
                "SELECT path, scene_id, outcome, label FROM download_file WHERE download_id = ?1 ORDER BY path",
            )?;
            for row in &mut rows {
                row.files = all(files.query_map([row.id], |r| {
                        Ok(FileRow {
                            path: r.get(0)?,
                            scene_id: r.get(1)?,
                            outcome: r.get(2)?,
                            label: r.get(3)?,
                        })
                    })?)?;
            }
            Ok(rows)
        })
    }
}

/// A grabbed file's release in the library: `/<studio>/<release>/` for a file inside the
/// torrent's folder, `/<studio>/<file>` for a single-file torrent. None for a path not under
/// a studio directory, which would match the whole studio.
fn release_folder(path: &str) -> Option<String> {
    let mut parts = path.splitn(3, '/');
    let (studio, release) = (parts.next()?, parts.next()?);
    if studio.is_empty() || release.is_empty() {
        return None;
    }
    let slash = if parts.next().is_some() { "/" } else { "" };
    Some(format!("/{studio}/{release}{slash}"))
}

#[cfg(test)]
mod tests {
    use super::super::tests::*;
    use super::*;

    #[test]
    fn grabbed_matches_any_key() {
        let db = Db::open_in_memory().unwrap();
        let k = |v: &[&str]| {
            v.iter()
                .map(|s| s.to_string())
                .collect::<std::collections::BTreeSet<_>>()
        };
        db.record_grab(
            "StudioL",
            &k(&["ep:1", "name:abcdefgh"]),
            "t",
            "2026-10-24T00:00:00+00:00",
            None,
        )
        .unwrap();
        assert!(db.grabbed("StudioL", &k(&["name:abcdefgh"])).unwrap());
        assert!(!db.grabbed("Other", &k(&["ep:1"])).unwrap());
        assert!(!db.grabbed("StudioL", &k(&[])).unwrap());
    }

    #[test]
    fn release_folder_is_the_torrents_folder_or_its_single_file() {
        assert_eq!(
            release_folder("SexArt/Rel[XC]/a.mp4").as_deref(),
            Some("/SexArt/Rel[XC]/")
        );
        assert_eq!(
            release_folder("SexArt/Rel/sub/a.mp4").as_deref(),
            Some("/SexArt/Rel/")
        );
        assert_eq!(
            release_folder("SexArt/a.mp4").as_deref(),
            Some("/SexArt/a.mp4")
        );
        assert_eq!(release_folder("a.mp4"), None);
        assert_eq!(release_folder("/a.mp4"), None);
        assert_eq!(release_folder("SexArt/"), None);
    }

    #[test]
    fn grab_history_groups_keys_and_carries_the_reason() {
        let db = Db::open_in_memory().unwrap();
        let keys = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<BTreeSet<_>>();
        // imported from vault-grab: no download, no reason
        db.record_grab(
            "Old",
            &keys(&["ep:7"]),
            "Old Rel",
            "2026-01-01T00:00:00+00:00",
            None,
        )
        .unwrap();
        let id = added(&db, "grab", None, "New Rel", Some("h"));
        db.record_grab(
            "Studio A",
            &keys(&["name:annandben", "ep:2283"]),
            "New Rel",
            "2026-11-20T03:00:00+00:00",
            Some(id),
        )
        .unwrap();
        let reason = GrabReason {
            query: "studio a".into(),
            indexer: Some("1337x".into()),
            seeders: Some(42.0),
            size: Some(1e9),
            published: Some("2026-11-19T10:00:00Z".into()),
            copies: 3,
        };
        db.set_grab_reason(id, &reason).unwrap();
        // its two files became scenes 9 and 12; a third file is not in Stash yet
        let files = [
            "Studio A/Rel/a.mp4",
            "Studio A/Rel/b.mp4",
            "Studio A/Rel/c.mp4",
        ];
        db.save_files(id, &files.map(String::from)).unwrap();
        db.link_scene(files[1], Some("9")).unwrap();
        db.link_scene(files[0], Some("12")).unwrap();
        assert_eq!(
            db.grab_history().unwrap(),
            vec![
                GrabEntry {
                    studio: "Studio A".into(),
                    title: "New Rel".into(),
                    at: "2026-11-20T03:00:00+00:00".into(),
                    download_id: Some(id),
                    keys: vec!["ep:2283".into(), "name:annandben".into()],
                    reason: Some(reason),
                    scene_ids: vec!["12".into(), "9".into()],
                    folders: vec!["/Studio A/Rel/".into()],
                },
                GrabEntry {
                    studio: "Old".into(),
                    title: "Old Rel".into(),
                    at: "2026-01-01T00:00:00+00:00".into(),
                    download_id: None,
                    keys: vec!["ep:7".into()],
                    reason: None,
                    scene_ids: vec![],
                    folders: vec![],
                },
            ]
        );
    }

    #[test]
    fn save_files_marks_synced_and_link_finds_the_download() {
        let db = Db::open_in_memory().unwrap();
        let id = added(&db, "grab", None, "Rel", Some("h1"));
        db.record_grab(
            "Studio A",
            &BTreeSet::from(["ep:1".to_string()]),
            "Rel",
            "x",
            Some(id),
        )
        .unwrap();
        assert_eq!(
            db.unsynced_downloads().unwrap(),
            vec![(id, "h1".to_string())]
        );
        db.save_files(
            id,
            &["Studio A/Rel/a.mp4".into(), "Studio A/Rel/a.nfo".into()],
        )
        .unwrap();
        assert!(db.unsynced_downloads().unwrap().is_empty());

        // read-only lookup writes no scene id
        let l = db.link_scene("Studio A/Rel/a.mp4", None).unwrap().unwrap();
        assert_eq!(l.download_id, id);
        assert_eq!(l.source, "grab");
        assert_eq!(l.release_title, "Rel");
        assert_eq!(l.grab_studio.as_deref(), Some("Studio A"));
        assert_eq!(l.cover, None);
        db.record_outcome("7", "llm", Some("T")).unwrap(); // no row has scene 7 yet: no-op

        assert!(
            db.link_scene("Studio A/Rel/a.mp4", Some("7"))
                .unwrap()
                .is_some()
        );
        db.record_outcome("7", "scrape", Some("Title · Studio A"))
            .unwrap();
        let (sid, outcome, label): (Option<String>, Option<String>, Option<String>) = db
            .with(|c| {
                Ok(c.query_row(
                    "SELECT scene_id, outcome, label FROM download_file WHERE path = 'Studio A/Rel/a.mp4'",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )?)
            })
            .unwrap();
        assert_eq!(sid.as_deref(), Some("7"));
        assert_eq!(outcome.as_deref(), Some("scrape"));
        assert_eq!(label.as_deref(), Some("Title · Studio A"));
        assert!(db.link_scene("nowhere.mp4", Some("8")).unwrap().is_none());
    }

    #[test]
    fn re_adding_a_topic_with_a_new_torrent_forgets_the_old_files() {
        let db = Db::open_in_memory().unwrap();
        let id = added(&db, "plab", Some(5), "A", Some("h1"));
        db.save_files(id, &["A/x.mp4".into()]).unwrap();
        // the same torrent again: nothing to redo
        assert_eq!(added(&db, "plab", Some(5), "A", Some("h1")), id);
        assert!(db.unsynced_downloads().unwrap().is_empty());
        assert!(db.link_scene("A/x.mp4", None).unwrap().is_some());
        // a new torrent: its files are the ones to record
        assert_eq!(added(&db, "plab", Some(5), "A", Some("h2")), id);
        assert_eq!(
            db.unsynced_downloads().unwrap(),
            vec![(id, "h2".to_string())]
        );
        assert!(db.link_scene("A/x.mp4", None).unwrap().is_none());
    }

    #[test]
    fn unsynced_among_names_only_known_unsynced_hashes() {
        let db = Db::open_in_memory().unwrap();
        let a = added(&db, "plab", Some(1), "A", Some("ha"));
        added(&db, "plab", Some(2), "B", Some("hb"));
        db.save_files(a, &["A/x.mp4".into()]).unwrap();
        let got = db
            .unsynced_among(&["ha".into(), "hb".into(), "hz".into()])
            .unwrap();
        assert_eq!(got, HashSet::from(["hb".to_string()]));
    }
    #[test]
    fn download_titles_cover_every_video_download() {
        use crate::db::{NewDownload, Section};
        use crate::same::DownloadTitle;
        // Queued: its topic row is unknown here, so its title is "".
        let db = Db::open_in_memory().unwrap();
        db.enqueue(5, Section::Video, 100).unwrap();
        let old = added(&db, "plab", Some(6), "Old Release", None); // added_at 0: long gone from the live window
        let grab = added(&db, "grab", None, "Grabbed Release", Some("h"));
        db.mark_added(NewDownload {
            source: "plab",
            topic_id: Some(7),
            release_title: "A Game",
            section: Section::Games,
            download_dir: None,
            torrent_hash: None,
            now: 100,
        })
        .unwrap();
        let mut got = db.download_titles().unwrap();
        got.sort_by_key(|d| d.id);
        let queued = got.iter().find(|d| d.topic_id == Some(5)).unwrap().id;
        assert_eq!(
            got,
            vec![
                DownloadTitle {
                    id: queued,
                    topic_id: Some(5),
                    title: String::new()
                },
                DownloadTitle {
                    id: old,
                    topic_id: Some(6),
                    title: "Old Release".into()
                },
                DownloadTitle {
                    id: grab,
                    topic_id: None,
                    title: "Grabbed Release".into()
                },
            ]
        );
    }
}
