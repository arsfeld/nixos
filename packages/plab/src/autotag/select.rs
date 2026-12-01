//! Which tags the auto-tagger learns, which scenes it trains on and which it fills.
//! Pure rules over what Stash returned; the job is the caller.
#![allow(dead_code)] // callers land in the auto-tag job

use std::collections::{HashMap, HashSet};

use crate::stash::{TagInfo, TagScene};

/// Stamped on every scene the auto-tagger has filled.
pub const MARKER: &str = "auto-tagged";
/// A tag needs this many scenes (not auto-tagged) to be learned.
pub const MIN_TAG_SCENES: usize = 10;
pub const MIN_TRAINING: usize = 200;
/// A scene with this many vocabulary tags or more is already tagged enough.
pub const GAP_MAX_TAGS: usize = 3;

fn marked(s: &TagScene, marker_id: Option<&str>) -> bool {
    marker_id.is_some_and(|m| s.tag_ids.iter().any(|t| t == m))
}

/// Tags worth learning: on at least `MIN_TAG_SCENES` scenes the auto-tagger did not
/// itself tag, minus excluded names and tags Stash is told not to auto-tag. Sorted by id.
pub fn vocabulary(
    tags: &[TagInfo],
    scenes: &[TagScene],
    excluded_names: &HashSet<String>,
) -> Vec<TagInfo> {
    let marker_id = tags
        .iter()
        .find(|t| t.name == MARKER)
        .map(|t| t.id.as_str());
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for s in scenes.iter().filter(|s| !marked(s, marker_id)) {
        for t in &s.tag_ids {
            *counts.entry(t).or_default() += 1;
        }
    }
    let mut out: Vec<TagInfo> = tags
        .iter()
        .filter(|t| {
            !t.ignore_auto_tag
                && t.name != MARKER
                && !excluded_names.contains(&t.name)
                && counts.get(t.id.as_str()).copied().unwrap_or(0) >= MIN_TAG_SCENES
        })
        .cloned()
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

fn vocab_count(s: &TagScene, vocab: &[TagInfo]) -> usize {
    s.tag_ids
        .iter()
        .filter(|t| vocab.iter().any(|v| &v.id == *t))
        .count()
}

/// Scenes to learn from: not auto-tagged, carrying at least one vocabulary tag.
pub fn training<'a>(
    scenes: &'a [TagScene],
    vocab: &[TagInfo],
    marker_id: Option<&str>,
) -> Vec<&'a TagScene> {
    scenes
        .iter()
        .filter(|s| !marked(s, marker_id) && vocab_count(s, vocab) > 0)
        .collect()
}

/// Scenes to fill: not auto-tagged, no stash id (identify has not claimed them), fewer
/// than `GAP_MAX_TAGS` vocabulary tags, and a sprite embedding to predict from.
pub fn gaps<'a>(
    scenes: &'a [TagScene],
    vocab: &[TagInfo],
    marker_id: Option<&str>,
    has_vector: &HashSet<String>,
) -> Vec<&'a TagScene> {
    scenes
        .iter()
        .filter(|s| {
            !s.has_stash_id
                && !marked(s, marker_id)
                && vocab_count(s, vocab) < GAP_MAX_TAGS
                && has_vector.contains(&s.id)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tag(id: &str, name: &str, ignore: bool) -> TagInfo {
        TagInfo {
            id: id.into(),
            name: name.into(),
            ignore_auto_tag: ignore,
        }
    }

    fn scene(id: &str, tags: &[&str]) -> TagScene {
        TagScene {
            id: id.into(),
            tag_ids: tags.iter().map(|t| t.to_string()).collect(),
            has_stash_id: false,
            sprite: None,
            vtt: None,
        }
    }

    fn many(tag_id: &str, n: usize, prefix: &str) -> Vec<TagScene> {
        (0..n)
            .map(|i| scene(&format!("{prefix}{i}"), &[tag_id]))
            .collect()
    }

    #[test]
    fn vocabulary_excludes_markers_skip_tags_and_ignored() {
        let tags = vec![
            tag("1", "llm-identified", false),
            tag("2", MARKER, false),
            tag("3", "skipped", false),
            tag("4", "hidden", true),
            tag("5", "outdoor", false),
        ];
        let mut scenes = Vec::new();
        for (i, t) in ["1", "2", "3", "4", "5"].iter().enumerate() {
            scenes.extend(many(t, 10, &format!("s{i}-")));
        }
        let excluded = HashSet::from(["llm-identified".to_string(), "skipped".to_string()]);
        let v = vocabulary(&tags, &scenes, &excluded);
        assert_eq!(v, vec![tag("5", "outdoor", false)]);
    }

    #[test]
    fn vocabulary_needs_ten_unmarked_scenes() {
        let tags = vec![tag("1", "night", false), tag("2", MARKER, false)];
        let mut scenes = many("1", 9, "a");
        scenes.push(scene("m", &["1", "2"]));
        assert!(vocabulary(&tags, &scenes, &HashSet::new()).is_empty());
        scenes.push(scene("b", &["1"]));
        assert_eq!(vocabulary(&tags, &scenes, &HashSet::new()).len(), 1);
    }

    #[test]
    fn vocabulary_is_sorted_by_id() {
        let tags = vec![tag("9", "beach", false), tag("10", "night", false)];
        let mut scenes = many("9", 10, "a");
        scenes.extend(many("10", 10, "b"));
        let ids: Vec<_> = vocabulary(&tags, &scenes, &HashSet::new())
            .into_iter()
            .map(|t| t.id)
            .collect();
        assert_eq!(ids, ["10", "9"]);
    }

    #[test]
    fn training_skips_marked_and_untagged() {
        let vocab = vec![tag("1", "outdoor", false)];
        let scenes = vec![
            scene("a", &["1"]),
            scene("b", &["1", "m"]),
            scene("c", &["7"]),
            scene("d", &[]),
        ];
        let t: Vec<_> = training(&scenes, &vocab, Some("m"))
            .iter()
            .map(|s| s.id.as_str())
            .collect();
        assert_eq!(t, ["a"]);
    }

    #[test]
    fn gaps_rules() {
        let vocab = vec![
            tag("1", "outdoor", false),
            tag("2", "night", false),
            tag("3", "beach", false),
        ];
        let mut stashed = scene("stash", &[]);
        stashed.has_stash_id = true;
        let scenes = vec![
            stashed,
            scene("full", &["1", "2", "3"]),
            scene("marked", &["m"]),
            scene("novec", &[]),
            scene("ok", &["1", "2", "8", "9"]),
        ];
        let has_vector: HashSet<String> = ["stash", "full", "marked", "ok"]
            .iter()
            .map(|s| s.to_string())
            .collect();
        let g: Vec<_> = gaps(&scenes, &vocab, Some("m"), &has_vector)
            .iter()
            .map(|s| s.id.as_str())
            .collect();
        assert_eq!(g, ["ok"]);
    }
}
