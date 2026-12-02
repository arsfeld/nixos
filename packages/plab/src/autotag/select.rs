//! Which tags the auto-tagger learns, which scenes it trains on and which it fills.
//! Pure rules over what Stash returned; the job is the caller.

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

/// What pruning does to one auto-tagged scene.
#[derive(Debug, Clone, PartialEq)]
pub struct PrunePlan {
    /// Names of the tags removed: auto-written, now ineligible, and still on the scene.
    pub pruned: Vec<String>,
    /// The scene's whole tag list after the removal.
    pub tag_ids: Vec<String>,
    /// No auto-written tag is left on the scene, so the marker goes too.
    pub marker_removed: bool,
}

/// The removal for one scene, from a fresh read of it: of `written` (the names its
/// `autotag` row says the job wrote), the ones in `ineligible` that the scene still
/// carries. Tags the scene had before auto-tagging or got by hand are never in `written`,
/// so never touched. None when there is nothing to remove, or the scene no longer carries
/// the marker (a person asked for it to be re-tagged; it is not ours to edit). `ids` maps
/// tag names to their current ids. The marker goes only when every other written name
/// resolves to a current tag the scene no longer carries: a name Stash no longer has (a
/// renamed tag) may still be on the scene, and dropping the marker would leave it
/// unattributable to the job.
pub fn prune_plan(
    scene: &TagScene,
    written: &[String],
    ineligible: &HashSet<String>,
    ids: &HashMap<String, String>,
    marker_id: &str,
) -> Option<PrunePlan> {
    if !scene.tag_ids.iter().any(|t| t == marker_id) {
        return None;
    }
    // Auto-written names still on the scene, with their ids.
    let on_scene: Vec<(&String, &String)> = written
        .iter()
        .filter_map(|n| Some((n, ids.get(n)?)))
        .filter(|(_, id)| scene.tag_ids.contains(id))
        .collect();
    let (pruned, kept): (Vec<_>, Vec<_>) = on_scene
        .into_iter()
        .partition(|(n, _)| ineligible.contains(*n));
    if pruned.is_empty() {
        return None;
    }
    let marker_removed = kept.is_empty() && written.iter().all(|n| ids.contains_key(n));
    let tag_ids = scene
        .tag_ids
        .iter()
        .filter(|t| !pruned.iter().any(|(_, id)| id == t))
        .filter(|t| !(marker_removed && *t == marker_id))
        .cloned()
        .collect();
    Some(PrunePlan {
        pruned: pruned.into_iter().map(|(n, _)| n.clone()).collect(),
        tag_ids,
        marker_removed,
    })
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

    fn names(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    /// Tag ids: 1 outdoor, 5 dusk, 6 rain (both ineligible now), 99 pre-existing, 3 by
    /// hand, M the marker.
    fn plan(scene_tags: &[&str], written: &[&str]) -> Option<PrunePlan> {
        let ineligible: HashSet<String> = names(&["dusk", "rain"]).into_iter().collect();
        let ids: HashMap<String, String> = [("outdoor", "1"), ("dusk", "5"), ("rain", "6")]
            .iter()
            .map(|(n, i)| (n.to_string(), i.to_string()))
            .collect();
        prune_plan(
            &scene("s", scene_tags),
            &names(written),
            &ineligible,
            &ids,
            "M",
        )
    }

    #[test]
    fn prune_removes_only_written_ineligible_tags_still_on_the_scene() {
        // Pre-existing 99 and hand-added 3 stay; dusk goes; outdoor (eligible) stays.
        assert_eq!(
            plan(&["99", "1", "5", "3", "M"], &["outdoor", "dusk"]),
            Some(PrunePlan {
                pruned: names(&["dusk"]),
                tag_ids: names(&["99", "1", "3", "M"]),
                marker_removed: false,
            })
        );
        // rain was written but removed by hand already: only dusk is pruned.
        assert_eq!(
            plan(&["5", "1", "M"], &["outdoor", "dusk", "rain"])
                .unwrap()
                .pruned,
            names(&["dusk"])
        );
    }

    #[test]
    fn prune_drops_the_marker_when_nothing_written_remains() {
        // outdoor was written but removed by hand: nothing auto-written is left after dusk.
        assert_eq!(
            plan(&["99", "5", "3", "M"], &["outdoor", "dusk"]),
            Some(PrunePlan {
                pruned: names(&["dusk"]),
                tag_ids: names(&["99", "3"]),
                marker_removed: true,
            })
        );
    }

    #[test]
    fn prune_leaves_hand_tags_unmarked_scenes_and_nothing_to_do() {
        // dusk on the scene by hand (not in the row): untouched.
        assert_eq!(plan(&["1", "5", "M"], &["outdoor"]), None);
        // The marker was removed: not an auto-tagged scene any more.
        assert_eq!(plan(&["5", "1"], &["outdoor", "dusk"]), None);
        // Every ineligible written tag is already gone: no write, marker kept.
        assert_eq!(plan(&["M"], &["dusk"]), None);
        // A written name Stash no longer has (renamed or deleted) is never matched.
        assert_eq!(plan(&["7", "M"], &["fog"]), None);
    }

    #[test]
    fn prune_keeps_the_marker_while_a_renamed_written_tag_may_remain() {
        // `fog` was written, then renamed in Stash (now id 7 under another name), still on
        // the scene: dusk goes, the marker stays.
        assert_eq!(
            plan(&["7", "5", "M"], &["fog", "dusk"]),
            Some(PrunePlan {
                pruned: names(&["dusk"]),
                tag_ids: names(&["7", "M"]),
                marker_removed: false,
            })
        );
    }
}
