//! Library reads for the assistant and the web app: what was played, what is unwatched,
//! scene search; and deleting a scene with its files. Inherent methods on `Stash` (not
//! `StashApi`): identify never needs them.

use std::collections::{HashMap, HashSet};

use serde::Deserialize;
use serde_json::json;

use super::Stash;
use super::types::VideoFile;

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Named {
    pub id: String,
    pub name: String,
    /// Performers only: Stash's enum spelling (`MALE`, `FEMALE`, …).
    #[serde(default)]
    pub gender: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Deserialize)]
pub struct ScenePaths {
    #[serde(default)]
    pub screenshot: Option<String>,
    /// The short preview clip Stash generates, if it has.
    #[serde(default)]
    pub preview: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct LibScene {
    pub id: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub date: Option<String>,
    #[serde(default)]
    pub studio: Option<Named>,
    #[serde(default)]
    pub performers: Vec<Named>,
    #[serde(default)]
    pub tags: Vec<Named>,
    #[serde(default)]
    pub play_count: Option<u32>,
    #[serde(default)]
    pub o_counter: Option<u32>,
    #[serde(default)]
    pub rating100: Option<u32>,
    /// Seconds watched in all, across plays.
    #[serde(default)]
    pub play_duration: Option<f64>,
    /// RFC 3339.
    #[serde(default)]
    pub last_played_at: Option<String>,
    #[serde(default)]
    pub paths: ScenePaths,
    #[serde(default)]
    pub files: Vec<VideoFile>,
}

impl LibScene {
    pub fn label(&self) -> String {
        if let Some(t) = self.title.as_deref().filter(|t| !t.trim().is_empty()) {
            return t.to_string();
        }
        match self.files.first() {
            Some(f) => f.path.rsplit('/').next().unwrap_or(&f.path).to_string(),
            None => format!("scene {}", self.id),
        }
    }
}

const FIELDS: &str = "id title date studio { id name } performers { id name gender } tags { id name } \
    play_count o_counter rating100 play_duration last_played_at paths { screenshot preview } files { path duration format video_codec audio_codec }";

const SCENES: &[&str] = &["findScenes", "scenes"];

impl Stash {
    pub async fn recent_plays(&self, limit: usize) -> anyhow::Result<Vec<LibScene>> {
        let q = format!(
            "query($n: Int!) {{ findScenes(
               scene_filter: {{play_count: {{value: 0, modifier: GREATER_THAN}}}},
               filter: {{sort: \"last_played_at\", direction: DESC, per_page: $n}})
               {{ scenes {{ {FIELDS} }} }} }}"
        );
        self.query(&q, json!({"n": limit}), SCENES).await
    }

    /// `limit` applies per criterion, so the result can hold up to 2x `limit`.
    pub async fn unwatched(
        &self,
        performer_ids: &[String],
        studio_ids: &[String],
        limit: usize,
    ) -> anyhow::Result<Vec<LibScene>> {
        let mut seen = HashSet::new();
        let mut out = vec![];
        for (field, ids) in [("performers", performer_ids), ("studios", studio_ids)] {
            if ids.is_empty() {
                continue;
            }
            let q = format!(
                "query($ids: [ID!], $n: Int!) {{ findScenes(
                   scene_filter: {{play_count: {{value: 0, modifier: EQUALS}},
                                   {field}: {{value: $ids, modifier: INCLUDES}}}},
                   filter: {{sort: \"date\", direction: DESC, per_page: $n}})
                   {{ scenes {{ {FIELDS} }} }} }}"
            );
            let got: Vec<LibScene> = self
                .query(&q, json!({"ids": ids, "n": limit}), SCENES)
                .await?;
            out.extend(got.into_iter().filter(|s| seen.insert(s.id.clone())));
        }
        Ok(out)
    }

    /// Unplayed scenes, newest in the library first: what was grabbed lately.
    pub async fn recently_added(&self, limit: usize) -> anyhow::Result<Vec<LibScene>> {
        let q = format!(
            "query($n: Int!) {{ findScenes(
               scene_filter: {{play_count: {{value: 0, modifier: EQUALS}}}},
               filter: {{sort: \"created_at\", direction: DESC, per_page: $n}})
               {{ scenes {{ {FIELDS} }} }} }}"
        );
        self.query(&q, json!({"n": limit}), SCENES).await
    }

    /// Unplayed scenes in the library since before `before` (`YYYY-MM-DD`), in Stash's
    /// random order for `seed`: the same seed gives the same order.
    pub async fn archive(
        &self,
        before: &str,
        seed: u32,
        limit: usize,
    ) -> anyhow::Result<Vec<LibScene>> {
        let q = format!(
            "query($before: String!, $n: Int!) {{ findScenes(
               scene_filter: {{play_count: {{value: 0, modifier: EQUALS}},
                               created_at: {{value: $before, modifier: LESS_THAN}}}},
               filter: {{sort: \"random_{seed}\", per_page: $n}})
               {{ scenes {{ {FIELDS} }} }} }}"
        );
        self.query(&q, json!({"before": before, "n": limit}), SCENES)
            .await
    }

    /// Unplayed scenes with one performer (`field` "performers") or studio ("studios"),
    /// newest first.
    pub async fn unplayed_with(
        &self,
        field: &str,
        id: &str,
        limit: usize,
    ) -> anyhow::Result<Vec<LibScene>> {
        anyhow::ensure!(
            matches!(field, "performers" | "studios"),
            "unknown field {field}"
        );
        let q = format!(
            "query($ids: [ID!], $n: Int!) {{ findScenes(
               scene_filter: {{play_count: {{value: 0, modifier: EQUALS}},
                               {field}: {{value: $ids, modifier: INCLUDES}}}},
               filter: {{sort: \"date\", direction: DESC, per_page: $n}})
               {{ scenes {{ {FIELDS} }} }} }}"
        );
        self.query(&q, json!({"ids": [id], "n": limit}), SCENES)
            .await
    }

    pub async fn search_scenes(&self, q: &str, limit: usize) -> anyhow::Result<Vec<LibScene>> {
        let query = format!(
            "query($q: String!, $n: Int!) {{ findScenes(filter: {{q: $q, per_page: $n}})
               {{ scenes {{ {FIELDS} }} }} }}"
        );
        self.query(&query, json!({"q": q, "n": limit}), SCENES)
            .await
    }

    /// The scenes among `ids` that Stash has; one it no longer has is left out.
    pub async fn lib_scenes(&self, ids: &[String]) -> anyhow::Result<Vec<LibScene>> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let q = format!(
            "query($ids: [ID!]) {{ findScenes(ids: $ids, filter: {{per_page: -1}})
               {{ scenes {{ {FIELDS} }} }} }}"
        );
        match self.query(&q, json!({"ids": ids}), SCENES).await {
            // findScenes fails whole on any id it does not have ("scene with id 13229 not
            // found", measured on galactica: deleted scenes stay linked in plab's database).
            Err(e) if e.to_string().contains("not found") => self.lib_scenes_each(ids).await,
            r => r,
        }
    }

    /// The scenes with a file whose path contains each of `parts`, in `parts`' order: one
    /// findScenes each, aliased into a single query.
    pub async fn lib_scenes_by_path(&self, parts: &[String]) -> anyhow::Result<Vec<Vec<LibScene>>> {
        #[derive(serde::Deserialize)]
        struct Found {
            scenes: Vec<LibScene>,
        }
        if parts.is_empty() {
            return Ok(vec![]);
        }
        let params: Vec<String> = (0..parts.len())
            .map(|i| format!("$p{i}: String!"))
            .collect();
        let finds: Vec<String> = (0..parts.len())
            .map(|i| {
                format!(
                    "s{i}: findScenes(scene_filter: {{path: {{value: $p{i}, modifier: INCLUDES}}}},
                       filter: {{per_page: -1}}) {{ scenes {{ {FIELDS} }} }}"
                )
            })
            .collect();
        let q = format!("query({}) {{ {} }}", params.join(", "), finds.join(" "));
        let vars: serde_json::Map<String, serde_json::Value> = parts
            .iter()
            .enumerate()
            .map(|(i, p)| (format!("p{i}"), json!(p)))
            .collect();
        let mut got: HashMap<String, Found> =
            self.query(&q, serde_json::Value::Object(vars), &[]).await?;
        Ok((0..parts.len())
            .map(|i| {
                got.remove(&format!("s{i}"))
                    .map(|f| f.scenes)
                    .unwrap_or_default()
            })
            .collect())
    }

    /// Add one O to the scene (`up`) or take its latest away, at the current time; the
    /// scene's O count after it.
    pub async fn change_o(&self, id: &str, up: bool) -> anyhow::Result<u32> {
        let name = if up { "sceneAddO" } else { "sceneDeleteO" };
        let q = format!("mutation($id: ID!) {{ {name}(id: $id) {{ count }} }}");
        self.query(&q, json!({"id": id}), &[name, "count"]).await
    }

    /// Set the scene's rating (1..=100), or clear it with None; the rating after it.
    pub async fn set_rating(
        &self,
        id: &str,
        rating100: Option<u32>,
    ) -> anyhow::Result<Option<u32>> {
        const Q: &str = "mutation($id: ID!, $r: Int) {
            sceneUpdate(input: {id: $id, rating100: $r}) { rating100 } }";
        self.query(
            Q,
            json!({"id": id, "r": rating100}),
            &["sceneUpdate", "rating100"],
        )
        .await
    }

    /// Record a play of the scene now; its play count after it.
    pub async fn add_play(&self, id: &str) -> anyhow::Result<u32> {
        const Q: &str = "mutation($id: ID!) { sceneAddPlay(id: $id) { count } }";
        self.query(Q, json!({"id": id}), &["sceneAddPlay", "count"])
            .await
    }

    /// Delete each scene in `ids` from Stash with its files and generated media. A scene
    /// Stash no longer has counts as deleted, so pressing delete again after a partial
    /// failure finishes the job.
    pub async fn destroy_scenes(&self, ids: &[String]) -> anyhow::Result<()> {
        const Q: &str = "mutation($i: SceneDestroyInput!) { sceneDestroy(input: $i) }";
        for id in ids {
            let input = json!({"id": id, "delete_file": true, "delete_generated": true});
            match self.gql(Q, json!({"i": input})).await {
                Err(e) if e.to_string().contains("not found") => {}
                Err(e) => return Err(e.context(format!("deleting scene {id}"))),
                Ok(_) => {}
            }
        }
        Ok(())
    }

    /// `ids` one findScene each, aliased into a single query: a gone scene is null there.
    async fn lib_scenes_each(&self, ids: &[String]) -> anyhow::Result<Vec<LibScene>> {
        let params: Vec<String> = (0..ids.len()).map(|i| format!("$i{i}: ID!")).collect();
        let finds: Vec<String> = (0..ids.len())
            .map(|i| format!("s{i}: findScene(id: $i{i}) {{ {FIELDS} }}"))
            .collect();
        let q = format!("query({}) {{ {} }}", params.join(", "), finds.join(" "));
        let vars: serde_json::Map<String, serde_json::Value> = ids
            .iter()
            .enumerate()
            .map(|(i, id)| (format!("i{i}"), json!(id)))
            .collect();
        let mut got: HashMap<String, Option<LibScene>> =
            self.query(&q, serde_json::Value::Object(vars), &[]).await?;
        Ok((0..ids.len())
            .filter_map(|i| got.remove(&format!("s{i}")).flatten())
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    use wiremock::matchers::{body_partial_json, body_string_contains, method};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn scenes(v: Value) -> ResponseTemplate {
        ResponseTemplate::new(200).set_body_json(json!({"data": {"findScenes": {"scenes": v}}}))
    }

    #[test]
    fn play_duration_parses_float_and_null() {
        let s: LibScene =
            serde_json::from_value(json!({"id": "1", "play_duration": 4.27})).unwrap();
        assert_eq!(s.play_duration, Some(4.27));
        let s: LibScene =
            serde_json::from_value(json!({"id": "1", "play_duration": null})).unwrap();
        assert_eq!(s.play_duration, None);
    }

    async fn stash(server: &MockServer) -> Stash {
        Stash::new(&format!("{}/graphql", server.uri()), None)
    }

    #[tokio::test]
    async fn recent_plays_reads_play_fields() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("last_played_at"))
            .and(body_string_contains("GREATER_THAN"))
            .and(body_partial_json(json!({"variables": {"n": 100}})))
            .respond_with(scenes(json!([{
                "id": "4", "title": "Alpha", "studio": {"id": "s1", "name": "Studio A"},
                "performers": [{"id": "p1", "name": "Performer B"}], "tags": [],
                "play_count": 2, "o_counter": 1, "rating100": 80,
                "last_played_at": "2026-11-01T20:00:00Z",
                "paths": {"screenshot": "http://localhost:9999/scene/4/screenshot"},
                "files": [{"path": "/media/Vault/a.mp4", "duration": 60.0}]
            }])))
            .expect(1)
            .mount(&server)
            .await;
        let got = stash(&server).await.recent_plays(100).await.unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].studio.as_ref().unwrap().name, "Studio A");
        assert_eq!(got[0].o_counter, Some(1));
        assert_eq!(
            got[0].paths.screenshot.as_deref(),
            Some("http://localhost:9999/scene/4/screenshot")
        );
    }

    #[tokio::test]
    async fn unwatched_merges_performer_and_studio_hits() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("performers: {value: $ids"))
            .and(body_string_contains("EQUALS"))
            .and(body_partial_json(
                json!({"variables": {"ids": ["p1"], "n": 60}}),
            ))
            .respond_with(scenes(json!([{"id": "1"}, {"id": "2"}])))
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(body_string_contains("studios: {value: $ids"))
            .and(body_string_contains("EQUALS"))
            .and(body_partial_json(
                json!({"variables": {"ids": ["s1"], "n": 60}}),
            ))
            .respond_with(scenes(json!([{"id": "2"}, {"id": "3"}])))
            .mount(&server)
            .await;
        let got = stash(&server)
            .await
            .unwatched(&["p1".into()], &["s1".into()], 60)
            .await
            .unwrap();
        assert_eq!(
            got.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            vec!["1", "2", "3"]
        );
    }

    #[tokio::test]
    async fn search_scenes_sends_query_and_limit() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_partial_json(
                json!({"variables": {"q": "alpha", "n": 20}}),
            ))
            .respond_with(scenes(json!([{"id": "7", "title": "Alpha"}])))
            .expect(1)
            .mount(&server)
            .await;
        let got = stash(&server)
            .await
            .search_scenes("alpha", 20)
            .await
            .unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].label(), "Alpha");
    }

    #[tokio::test]
    async fn lib_scenes_sends_ids() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_partial_json(json!({"variables": {"ids": ["4", "5"]}})))
            .respond_with(scenes(json!([{"id": "4"}, {"id": "5"}])))
            .expect(1)
            .mount(&server)
            .await;
        let ids = vec!["4".to_string(), "5".to_string()];
        let got = stash(&server).await.lib_scenes(&ids).await.unwrap();
        assert_eq!(
            got.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            vec!["4", "5"]
        );
    }

    #[tokio::test]
    async fn lib_scenes_skips_scenes_stash_no_longer_has() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("findScenes"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "errors": [{"message": "scene with id 5 not found"}], "data": null})))
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(body_string_contains("s1: findScene(id: $i1)"))
            .and(body_partial_json(
                json!({"variables": {"i0": "4", "i1": "5", "i2": "6"}}),
            ))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({"data": {
                "s0": {"id": "4"}, "s1": null, "s2": {"id": "6"}}})))
            .expect(1)
            .mount(&server)
            .await;
        let ids = vec!["4".to_string(), "5".to_string(), "6".to_string()];
        let got = stash(&server).await.lib_scenes(&ids).await.unwrap();
        assert_eq!(
            got.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            vec!["4", "6"]
        );
    }

    #[tokio::test]
    async fn lib_scenes_by_path_answers_each_part_in_order() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains(
                "path: {value: $p1, modifier: INCLUDES}",
            ))
            .and(body_partial_json(
                json!({"variables": {"p0": "/S/A/", "p1": "/S/B/"}}),
            ))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({"data": {
                "s0": {"scenes": []}, "s1": {"scenes": [{"id": "7"}, {"id": "8"}]}}})))
            .expect(1)
            .mount(&server)
            .await;
        let parts = vec!["/S/A/".to_string(), "/S/B/".to_string()];
        let got = stash(&server)
            .await
            .lib_scenes_by_path(&parts)
            .await
            .unwrap();
        let ids: Vec<Vec<&str>> = got
            .iter()
            .map(|v| v.iter().map(|s| s.id.as_str()).collect())
            .collect();
        assert_eq!(ids, vec![vec![], vec!["7", "8"]]);
    }

    #[tokio::test]
    async fn unwatched_without_ids_asks_nothing() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(scenes(json!([])))
            .expect(0)
            .mount(&server)
            .await;
        assert!(
            stash(&server)
                .await
                .unwatched(&[], &[], 60)
                .await
                .unwrap()
                .is_empty()
        );
        assert!(
            stash(&server)
                .await
                .lib_scenes(&[])
                .await
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn label_falls_back_to_the_file_name() {
        let s: LibScene = serde_json::from_value(json!({
            "id": "5", "files": [{"path": "/media/Vault/dir/clip one.mp4"}]
        }))
        .unwrap();
        assert_eq!(s.label(), "clip one.mp4");
        let s: LibScene = serde_json::from_value(json!({"id": "6"})).unwrap();
        assert_eq!(s.label(), "scene 6");
    }

    #[tokio::test]
    async fn destroy_scenes_deletes_files_and_skips_gone_scenes() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("sceneDestroy"))
            .and(body_partial_json(json!({"variables": {"i": {
                "id": "4", "delete_file": true, "delete_generated": true
            }}})))
            .respond_with(
                ResponseTemplate::new(200).set_body_json(json!({"data": {"sceneDestroy": true}})),
            )
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(body_partial_json(json!({"variables": {"i": {"id": "5"}}})))
            .respond_with(ResponseTemplate::new(200).set_body_json(
                json!({"errors": [{"message": "scene with id 5 not found"}], "data": null}),
            ))
            .expect(1)
            .mount(&server)
            .await;
        stash(&server)
            .await
            .destroy_scenes(&["4".into(), "5".into()])
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn destroy_scenes_reports_other_errors() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(
                ResponseTemplate::new(200).set_body_json(
                    json!({"errors": [{"message": "permission denied"}], "data": null}),
                ),
            )
            .mount(&server)
            .await;
        let e = stash(&server)
            .await
            .destroy_scenes(&["4".into()])
            .await
            .unwrap_err();
        assert!(format!("{e:#}").contains("permission denied"), "{e:#}");
    }

    #[tokio::test]
    async fn change_o_adds_and_deletes() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("sceneAddO(id: $id)"))
            .and(body_partial_json(json!({"variables": {"id": "7"}})))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({"data": {"sceneAddO": {"count": 3}}})),
            )
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(body_string_contains("sceneDeleteO(id: $id)"))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({"data": {"sceneDeleteO": {"count": 2}}})),
            )
            .expect(1)
            .mount(&server)
            .await;
        let s = stash(&server).await;
        assert_eq!(s.change_o("7", true).await.unwrap(), 3);
        assert_eq!(s.change_o("7", false).await.unwrap(), 2);
    }

    #[tokio::test]
    async fn set_rating_sends_null_to_clear() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("rating100: $r"))
            .and(body_partial_json(
                json!({"variables": {"id": "7", "r": null}}),
            ))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({"data": {"sceneUpdate": {"rating100": null}}})),
            )
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(body_partial_json(
                json!({"variables": {"id": "7", "r": 80}}),
            ))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({"data": {"sceneUpdate": {"rating100": 80}}})),
            )
            .expect(1)
            .mount(&server)
            .await;
        let s = stash(&server).await;
        assert_eq!(s.set_rating("7", None).await.unwrap(), None);
        assert_eq!(s.set_rating("7", Some(80)).await.unwrap(), Some(80));
    }

    #[tokio::test]
    async fn add_play_returns_the_count() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("sceneAddPlay(id: $id)"))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({"data": {"sceneAddPlay": {"count": 5}}})),
            )
            .expect(1)
            .mount(&server)
            .await;
        assert_eq!(stash(&server).await.add_play("7").await.unwrap(), 5);
    }

    #[test]
    fn files_parse_codecs() {
        let s: LibScene = serde_json::from_value(json!({"id": "1", "files": [
            {"path": "/a.mkv", "duration": 1.0, "format": "matroska",
             "video_codec": "hevc", "audio_codec": "aac"}]}))
        .unwrap();
        assert_eq!(s.files[0].format.as_deref(), Some("matroska"));
        assert_eq!(s.files[0].video_codec.as_deref(), Some("hevc"));
        assert_eq!(s.files[0].audio_codec.as_deref(), Some("aac"));
    }
}
