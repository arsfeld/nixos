//! For you's shelves of the library (`/api/discover`), none of them the assistant's: scenes
//! grabbed lately, more from a performer and a studio the taste profile ranks high, and
//! older scenes never played. Each is its own Stash read, and one that fails is left out.

use std::collections::HashSet;

use axum::body::Body;
use axum::http::Response;
use serde::Serialize;

use super::scene_dto::{SceneDto, scene_dto};
use super::{WebState, json_body, now, text};
use crate::assistant::context::{bounded, never_offer, views};
use crate::backends::Backends;
use crate::filters::{HideRule, scene_hidden};
use crate::stash::Stash;
use crate::stash::library::LibScene;
use crate::taste::{self, Weighted};

/// Scenes shown per row.
const ROW: usize = 24;
/// Scenes asked of Stash per row, so hidden, deleted and repeated ones leave enough.
const ASK: usize = 48;
/// A row with fewer scenes than this is not worth a shelf.
const MIN: usize = 3;
/// A scene this long in the library is in the archive.
const ARCHIVE_DAYS: i64 = 60;
/// The taste rows rotate daily among this many of the profile's top names.
const ROTATE: usize = 6;
/// Unplayed scenes that make a name worth its row at once.
const ENOUGH: usize = 12;

#[derive(Serialize)]
struct RowDto {
    key: &'static str,
    title: String,
    scenes: Vec<SceneDto>,
}

#[derive(Serialize)]
struct DiscoverDto {
    rows: Vec<RowDto>,
}

/// A shelf before filtering: its key, its title, and what Stash answered.
struct Raw {
    key: &'static str,
    title: String,
    scenes: anyhow::Result<Vec<LibScene>>,
}

/// The profile's names with a Stash id: its top `ROTATE` rotated so a different one leads
/// each day, then the rest in rank order, for when the top ones have little left unplayed.
fn order(ws: &[Weighted], day: i64) -> Vec<&Weighted> {
    let mut all: Vec<&Weighted> = ws.iter().filter(|w| w.id.is_some()).collect();
    let n = all.len().min(ROTATE);
    if n > 0 {
        all[..n].rotate_left(day.rem_euclid(n as i64) as usize);
    }
    all
}

/// The first name, in `order`, with `ENOUGH` unplayed scenes, else the fullest of them all
/// (one Stash read each, at most `taste::TOP`); None when none has any or Stash fails on
/// every one.
async fn taste_row(
    stash: &Stash,
    key: &'static str,
    field: &str,
    names: Vec<&Weighted>,
) -> Option<Raw> {
    let mut best: Option<(String, Vec<LibScene>)> = None;
    for w in names {
        let id = w.id.as_deref().unwrap_or_default();
        match bounded(stash.unplayed_with(field, id, ASK)).await {
            Ok(scenes) if scenes.len() >= ENOUGH => {
                best = Some((w.name.clone(), scenes));
                break;
            }
            Ok(scenes) if best.as_ref().is_none_or(|(_, b)| scenes.len() > b.len()) => {
                best = Some((w.name.clone(), scenes));
            }
            Ok(_) => {}
            Err(e) => tracing::info!(job = "web", "discover {key}: {e:#}"),
        }
    }
    best.map(|(name, scenes)| Raw {
        key,
        title: format!("More from {name}"),
        scenes: Ok(scenes),
    })
}

/// The rows to show, in order: each scene once on the page (the first row to have it keeps
/// it), none in `skip` or under the hide rule, at most `ROW` a row, and no row under `MIN`.
fn rows(raw: Vec<Raw>, skip: &HashSet<String>, hide: &HideRule, web: Option<&str>) -> Vec<RowDto> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut out = vec![];
    for r in raw {
        let scenes = match r.scenes {
            Ok(s) => s,
            Err(e) => {
                tracing::info!(job = "web", "discover {}: {e:#}", r.key);
                continue;
            }
        };
        let kept: Vec<&LibScene> = scenes
            .iter()
            .filter(|s| !skip.contains(&s.id) && !scene_hidden(hide, s))
            .filter(|s| !seen.contains(&s.id))
            .take(ROW)
            .collect();
        if kept.len() < MIN {
            tracing::info!(
                job = "web",
                "discover {}: {} of {} scenes left, too few for a row",
                r.key,
                kept.len(),
                scenes.len()
            );
            continue;
        }
        seen.extend(kept.iter().map(|s| s.id.clone()));
        out.push(RowDto {
            key: r.key,
            title: r.title,
            scenes: kept.into_iter().map(|s| scene_dto(s, web)).collect(),
        });
    }
    out
}

pub async fn discover<B: Backends>(st: &WebState<B>) -> Response<Body> {
    let Some(stash) = &st.stash else {
        return text(502, "Stash is not configured");
    };
    let at = now();
    let day = at.div_euclid(86400);
    let before = taste::ymd(at - ARCHIVE_DAYS * 86400);
    let taste_rows = async {
        let (views, _) = views(&st.db, stash, at).await;
        let profile = taste::profile(&views, at);
        let (performer, studio) = tokio::join!(
            taste_row(
                stash,
                "performer",
                "performers",
                order(&profile.performers, day)
            ),
            taste_row(stash, "studio", "studios", order(&profile.studios, day)),
        );
        [performer, studio]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
    };
    let (grabbed, archive, mut more) = tokio::join!(
        bounded(stash.recently_added(ASK)),
        bounded(stash.archive(&before, day as u32, ASK)),
        taste_rows,
    );
    // The two taste rows sit apart, the archive between them.
    let studio = (more.len() > 1).then(|| more.pop()).flatten();
    let mut raw = vec![Raw {
        key: "grabbed",
        title: "Just grabbed".into(),
        scenes: grabbed,
    }];
    raw.extend(more);
    raw.push(Raw {
        key: "archive",
        title: "From the archive".into(),
        scenes: archive,
    });
    raw.extend(studio);
    let hide = crate::filters::load_excludes(st.exclude_file.as_deref(), Some(&st.state_dir)).rule;
    json_body(&DiscoverDto {
        rows: rows(
            raw,
            &never_offer(&st.db),
            &hide,
            st.stash_web_url.as_deref(),
        ),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scene(id: &str) -> LibScene {
        serde_json::from_value(serde_json::json!({"id": id})).unwrap()
    }

    fn raw(key: &'static str, ids: &[&str]) -> Raw {
        Raw {
            key,
            title: key.into(),
            scenes: Ok(ids.iter().map(|i| scene(i)).collect()),
        }
    }

    fn ids(r: &RowDto) -> Vec<String> {
        serde_json::to_value(&r.scenes)
            .unwrap()
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["id"].as_str().unwrap().to_string())
            .collect()
    }

    #[test]
    fn a_scene_shows_once_in_the_first_row_to_have_it() {
        let out = rows(
            vec![raw("a", &["1", "2", "3"]), raw("b", &["3", "4", "5", "6"])],
            &HashSet::new(),
            &HideRule::default(),
            None,
        );
        assert_eq!(ids(&out[0]), ["1", "2", "3"]);
        assert_eq!(ids(&out[1]), ["4", "5", "6"]);
    }

    #[test]
    fn skipped_scenes_and_short_or_failed_rows_are_left_out() {
        let skip: HashSet<String> = ["2".to_string()].into();
        let failed = Raw {
            key: "f",
            title: "f".into(),
            scenes: Err(anyhow::anyhow!("down")),
        };
        let out = rows(
            vec![
                failed,
                raw("a", &["1", "2", "3"]),
                raw("b", &["7", "8", "9", "10"]),
            ],
            &skip,
            &HideRule::default(),
            None,
        );
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].key, "b");
    }

    #[test]
    fn a_row_holds_at_most_row_scenes() {
        let many: Vec<String> = (0..ROW + 5).map(|i| i.to_string()).collect();
        let refs: Vec<&str> = many.iter().map(String::as_str).collect();
        let out = rows(
            vec![raw("a", &refs)],
            &HashSet::new(),
            &HideRule::default(),
            None,
        );
        assert_eq!(out[0].scenes.len(), ROW);
    }

    fn w(name: &str, id: Option<&str>) -> Weighted {
        Weighted {
            name: name.into(),
            id: id.map(Into::into),
            weight: 1.0,
        }
    }

    #[test]
    fn order_rotates_daily_among_the_top_names_with_an_id() {
        let ws = [
            w("x", None),
            w("a", Some("1")),
            w("b", Some("2")),
            w("c", Some("3")),
        ];
        let more: Vec<Weighted> = (0..ROTATE + 2)
            .map(|i| w(&format!("n{i}"), Some("1")))
            .collect();
        let tail: Vec<String> = order(&more, 1).iter().map(|w| w.name.clone()).collect();
        assert_eq!(tail[0], "n1");
        assert_eq!(tail[ROTATE - 1], "n0");
        assert_eq!(tail[ROTATE..], ["n6", "n7"]);
        let names = |d| {
            order(&ws, d)
                .iter()
                .map(|w| w.name.clone())
                .collect::<Vec<_>>()
        };
        assert_eq!(names(0), ["a", "b", "c"]);
        assert_eq!(names(1), ["b", "c", "a"]);
        assert_eq!(names(3), ["a", "b", "c"]);
        assert!(order(&[w("x", None)], 0).is_empty());
    }
}
