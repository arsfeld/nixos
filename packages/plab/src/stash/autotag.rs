//! Stash access for the auto-tag job: the tag list, every scene's tags and sprite paths,
//! and the sprite/vtt downloads.
#![allow(dead_code)] // callers land in the auto-tag job

use std::future::Future;

use anyhow::Context;
use serde::Deserialize;
use serde_json::json;

use super::de;
use super::{Defaults, SceneUpdate, Stash, StashApi};

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct TagInfo {
    #[serde(deserialize_with = "de::id")]
    pub id: String,
    pub name: String,
    #[serde(default, deserialize_with = "de::null_default")]
    pub ignore_auto_tag: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TagScene {
    pub id: String,
    pub tag_ids: Vec<String>,
    pub has_stash_id: bool,
    pub sprite: Option<String>,
    pub vtt: Option<String>,
}

#[derive(Deserialize)]
struct RawRef {
    #[serde(deserialize_with = "de::id")]
    id: String,
}

#[derive(Deserialize)]
struct RawPaths {
    sprite: Option<String>,
    vtt: Option<String>,
}

#[derive(Deserialize)]
struct RawScene {
    #[serde(deserialize_with = "de::id")]
    id: String,
    #[serde(default, deserialize_with = "de::null_default")]
    tags: Vec<RawRef>,
    #[serde(default, deserialize_with = "de::null_default")]
    stash_ids: Vec<serde_json::Value>,
    paths: Option<RawPaths>,
}

impl From<RawScene> for TagScene {
    fn from(r: RawScene) -> TagScene {
        let paths = r.paths.unwrap_or(RawPaths {
            sprite: None,
            vtt: None,
        });
        let some = |s: Option<String>| s.filter(|s| !s.is_empty());
        TagScene {
            id: r.id,
            tag_ids: r.tags.into_iter().map(|t| t.id).collect(),
            has_stash_id: !r.stash_ids.is_empty(),
            sprite: some(paths.sprite),
            vtt: some(paths.vtt),
        }
    }
}

pub trait AutotagStash: Send + Sync {
    fn tags(&self) -> impl Future<Output = anyhow::Result<Vec<TagInfo>>> + Send;
    fn tag_scenes(&self) -> impl Future<Output = anyhow::Result<Vec<TagScene>>> + Send;
    /// GET a Stash-served URL (sprite, vtt) with the API key when one is set.
    fn fetch(&self, url: &str) -> impl Future<Output = anyhow::Result<Vec<u8>>> + Send;
    fn defaults(&self) -> impl Future<Output = anyhow::Result<Defaults>> + Send;
    fn tag_id(
        &self,
        name: &str,
        create: bool,
    ) -> impl Future<Output = anyhow::Result<Option<String>>> + Send;
    fn set_tags(
        &self,
        scene_id: &str,
        tag_ids: &[String],
    ) -> impl Future<Output = anyhow::Result<()>> + Send;
}

impl AutotagStash for Stash {
    async fn tags(&self) -> anyhow::Result<Vec<TagInfo>> {
        self.query(
            "{ findTags(filter: {per_page: -1}) { tags { id name ignore_auto_tag } } }",
            json!({}),
            &["findTags", "tags"],
        )
        .await
    }

    async fn tag_scenes(&self) -> anyhow::Result<Vec<TagScene>> {
        let raw: Vec<RawScene> = self
            .query(
                "{ findScenes(filter: {per_page: -1}) { scenes {
                  id tags { id } stash_ids { stash_id } paths { sprite vtt } } } }",
                json!({}),
                &["findScenes", "scenes"],
            )
            .await?;
        Ok(raw.into_iter().map(TagScene::from).collect())
    }

    async fn fetch(&self, url: &str) -> anyhow::Result<Vec<u8>> {
        let mut req = self.http.get(url);
        if let Some(k) = &self.api_key {
            req = req.header("ApiKey", k);
        }
        let resp = req.send().await.with_context(|| format!("GET {url}"))?;
        let status = resp.status();
        anyhow::ensure!(status.is_success(), "GET {url}: {status}");
        Ok(resp.bytes().await?.to_vec())
    }

    async fn defaults(&self) -> anyhow::Result<Defaults> {
        StashApi::defaults(self).await
    }

    async fn tag_id(&self, name: &str, create: bool) -> anyhow::Result<Option<String>> {
        StashApi::tag_id(self, name, create).await
    }

    async fn set_tags(&self, scene_id: &str, tag_ids: &[String]) -> anyhow::Result<()> {
        self.update_scene(&SceneUpdate {
            id: scene_id.to_string(),
            tag_ids: Some(tag_ids.to_vec()),
            ..Default::default()
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{body_string_contains, method};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    #[tokio::test]
    async fn tag_scenes_parses_paths_and_stash_ids() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("findScenes"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({"data": {
            "findScenes": {"scenes": [
                {"id": "1", "tags": [{"id": "5"}, {"id": "6"}],
                 "stash_ids": [{"stash_id": "abc"}],
                 "paths": {"sprite": "http://s/1_sprite.jpg", "vtt": "http://s/1_thumbs.vtt"}},
                {"id": "2", "tags": [], "stash_ids": [],
                 "paths": {"sprite": null, "vtt": null}}
            ]}}})))
            .mount(&server)
            .await;
        let s = Stash::new(&server.uri(), None);
        let scenes = s.tag_scenes().await.unwrap();
        assert_eq!(
            scenes,
            vec![
                TagScene {
                    id: "1".into(),
                    tag_ids: vec!["5".into(), "6".into()],
                    has_stash_id: true,
                    sprite: Some("http://s/1_sprite.jpg".into()),
                    vtt: Some("http://s/1_thumbs.vtt".into()),
                },
                TagScene {
                    id: "2".into(),
                    tag_ids: vec![],
                    has_stash_id: false,
                    sprite: None,
                    vtt: None,
                },
            ]
        );
    }
}
