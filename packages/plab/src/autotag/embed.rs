//! Client for the sprite embed endpoint on Modal (`modal/embed.py`): a Stash sprite sheet
//! and its cells in, one 1024-float Clipstral `video_multi` embedding out.
#![allow(dead_code)] // callers land in the auto-tag job

use std::future::Future;
use std::sync::LazyLock;

use anyhow::{Context, bail};
use base64::Engine;

/// Length of every embedding the endpoint returns.
pub const DIM: usize = 1024;

/// One sprite cell, `[x, y, w, h]` in sprite pixels.
pub type Cell = [u32; 4];

/// Every `#xywh=x,y,w,h` in a Stash thumbs.vtt, in order.
pub fn vtt_cells(vtt: &str) -> Vec<Cell> {
    static XYWH: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"#xywh=(\d+),(\d+),(\d+),(\d+)").expect("static regex")
    });
    XYWH.captures_iter(vtt)
        .filter_map(|c| {
            let n = |i: usize| c[i].parse::<u32>().ok();
            Some([n(1)?, n(2)?, n(3)?, n(4)?])
        })
        .collect()
}

/// The last path segment of a sprite URL.
pub fn sprite_key(url: &str) -> Option<&str> {
    url.split(['?', '#'])
        .next()?
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty())
}

pub struct Embedding {
    pub model: String,
    pub vector: Vec<f32>,
}

pub trait Embed: Send + Sync {
    fn embed(
        &self,
        sprite: &[u8],
        cells: &[Cell],
    ) -> impl Future<Output = anyhow::Result<Embedding>> + Send;
}

pub struct Endpoint {
    http: reqwest::Client,
    url: String,
    token: String,
}

impl Endpoint {
    pub fn new(url: &str, token: String) -> Self {
        Self {
            http: crate::http::client(120),
            url: url.to_string(),
            token,
        }
    }
}

impl Embed for Endpoint {
    async fn embed(&self, sprite: &[u8], cells: &[Cell]) -> anyhow::Result<Embedding> {
        let body = serde_json::json!({
            "sprite": base64::engine::general_purpose::STANDARD.encode(sprite),
            "cells": cells,
        });
        let reply = crate::http::post_json(
            &self.http,
            &self.url,
            &body,
            &[("Authorization", format!("Bearer {}", self.token))],
        )
        .await
        .context("embed endpoint")?;
        let model = reply["model"]
            .as_str()
            .context("embed reply has no model")?
            .to_string();
        let raw = reply["vector"]
            .as_array()
            .context("embed reply has no vector")?;
        if raw.len() != DIM {
            bail!("embed reply has {} values, expected {DIM}", raw.len());
        }
        let vector = raw
            .iter()
            .map(|v| v.as_f64().map(|f| f as f32).filter(|f| f.is_finite()))
            .collect::<Option<Vec<f32>>>()
            .context("embed reply has a non-finite value")?;
        Ok(Embedding { model, vector })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use wiremock::matchers::{body_partial_json, header, method};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    const VTT: &str = "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nab12_sprite.jpg#xywh=0,0,160,90\n\n\
                       00:00:05.000 --> 00:00:10.000\nab12_sprite.jpg#xywh=160,0,160,90\n";

    #[test]
    fn vtt_cells_parses_in_order() {
        assert_eq!(vtt_cells(VTT), vec![[0, 0, 160, 90], [160, 0, 160, 90]]);
    }

    #[test]
    fn vtt_cells_empty() {
        assert!(vtt_cells("WEBVTT\n").is_empty());
    }

    #[test]
    fn sprite_key_last_segment() {
        assert_eq!(
            sprite_key("http://localhost:9999/scene/ab12_sprite.jpg"),
            Some("ab12_sprite.jpg")
        );
    }

    async fn serve(body: serde_json::Value, status: u16) -> MockServer {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(status).set_body_json(body))
            .mount(&server)
            .await;
        server
    }

    #[tokio::test]
    async fn endpoint_sends_bearer_and_cells() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(header("Authorization", "Bearer t"))
            .and(body_partial_json(json!({"cells": [[0, 0, 160, 90]]})))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({"model": "m", "vector": vec![0.5f32; 1024]})),
            )
            .expect(1)
            .mount(&server)
            .await;
        let e = Endpoint::new(&server.uri(), "t".into())
            .embed(b"jpg", &[[0, 0, 160, 90]])
            .await
            .unwrap();
        assert_eq!(e.model, "m");
        assert_eq!(e.vector.len(), 1024);
    }

    #[tokio::test]
    async fn endpoint_rejects_short_vector() {
        let server = serve(json!({"model": "m", "vector": [0.1, 0.2, 0.3]}), 200).await;
        let r = Endpoint::new(&server.uri(), "t".into())
            .embed(b"jpg", &[[0, 0, 1, 1]])
            .await;
        assert!(r.is_err());
    }

    #[tokio::test]
    async fn endpoint_rejects_nan() {
        let mut v = vec![json!(0.5); 1024];
        v[7] = serde_json::Value::Null;
        let server = serve(json!({"model": "m", "vector": v}), 200).await;
        let r = Endpoint::new(&server.uri(), "t".into())
            .embed(b"jpg", &[[0, 0, 1, 1]])
            .await;
        assert!(r.is_err());
    }

    #[tokio::test]
    async fn endpoint_401_is_error() {
        let server = serve(json!({"detail": "unauthorized"}), 401).await;
        let r = Endpoint::new(&server.uri(), "t".into())
            .embed(b"jpg", &[[0, 0, 1, 1]])
            .await;
        assert!(r.is_err());
    }
}
