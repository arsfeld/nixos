//! A Stash scene's own counters, set from the player and the scene cards
//! (`/api/scene/<id>/…`): `o` (POST adds one, DELETE takes the latest away), `rating`
//! (PUT `{"rating100": 1..=100 | null}`), and `play` (POST records one play, sent when
//! playback starts). Each answers with the value Stash holds afterwards.

use axum::body::Body;
use axum::http::{Method, Response};
use serde::{Deserialize, Serialize};

use super::{WebState, json_body, not_found, text};
use crate::backends::Backends;

/// `{"rating100": n}`: a few bytes.
const BODY_LIMIT: usize = 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ODto {
    o_counter: u32,
}

#[derive(Serialize, Deserialize)]
struct RatingDto {
    rating100: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PlayDto {
    play_count: u32,
}

/// `rest` is what follows `/api/scene/`: `<id>/<what>`, the id all digits.
pub async fn route<B: Backends>(
    st: &WebState<B>,
    method: &Method,
    rest: &str,
    body: Body,
) -> Response<Body> {
    let Some((id, what)) = rest.split_once('/') else {
        return not_found();
    };
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return not_found();
    }
    let rating = match (method, what) {
        (&Method::POST | &Method::DELETE, "o") | (&Method::POST, "play") => None,
        (&Method::PUT, "rating") => match read_rating(body).await {
            Ok(r) => Some(r),
            Err(r) => return *r,
        },
        _ => return not_found(),
    };
    // 502, not 503: the gateway replaces 503 bodies with its HTML error page.
    let Some(stash) = &st.stash else {
        return text(502, "Stash is not configured");
    };
    let stash_err = |e: anyhow::Error| text(502, format!("Stash: {e:#}"));
    match what {
        "o" => match stash.change_o(id, method == Method::POST).await {
            Ok(o_counter) => json_body(&ODto { o_counter }),
            Err(e) => stash_err(e),
        },
        "play" => match stash.add_play(id).await {
            Ok(play_count) => json_body(&PlayDto { play_count }),
            Err(e) => stash_err(e),
        },
        _ => match stash.set_rating(id, rating.flatten()).await {
            Ok(rating100) => json_body(&RatingDto { rating100 }),
            Err(e) => stash_err(e),
        },
    }
}

async fn read_rating(body: Body) -> Result<Option<u32>, Box<Response<Body>>> {
    let bytes = axum::body::to_bytes(body, BODY_LIMIT)
        .await
        .map_err(|_| Box::new(text(413, "body too large")))?;
    let b: RatingDto = serde_json::from_slice(&bytes)
        .map_err(|e| Box::new(text(400, format!("bad body: {e}"))))?;
    match b.rating100 {
        Some(r) if !(1..=100).contains(&r) => Err(Box::new(text(400, "rating100 is 1 to 100"))),
        r => Ok(r),
    }
}
