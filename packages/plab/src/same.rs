//! Whether two releases are the same scene, whichever source named them
//! (design: docs/superpowers/specs/2026-11-06-plab-dedup-design.md).
//!
//! A scene is its release date plus the names its title carries. Two releases are the
//! same scene when the dates are equal and enough names are shared. A title with no
//! readable date has no signature, so it is never merged and never owned: a miss shows a
//! duplicate, it never hides a different scene.

use std::collections::{BTreeSet, HashMap, HashSet};

use chrono::NaiveDate;

use crate::grab::{Rule, same_scene, scene_keys};

use crate::external::{DMY, GROUPS, SHORT, STOP, YMD, release_date, words};

/// Names two releases must share to be one card, or for a download to own a card. Lists
/// compare same-day titles across every studio, where one shared word ("you", a first
/// name) is too weak.
pub const LIST_MIN: usize = 2;
/// Curated and assistant search compare within one filter term, so one name is enough.
pub const SEARCH_MIN: usize = 1;

/// Release tags `words` keeps when they are not trailing all-caps: shared by unrelated
/// releases named the same way, they are never names. Site-specific tags belong in the
/// sources file's noise list.
const TECHNICAL: [&str; 13] = [
    "hevc", "avc", "web", "webrip", "webdl", "hdrip", "dvdrip", "bluray", "uhd", "sdr", "hdr",
    "remux", "siterip",
];

#[derive(Debug, Clone, PartialEq)]
pub struct SceneSig {
    pub date: NaiveDate,
    pub names: HashSet<String>,
}

/// The title's scene signature; None when it carries no readable release date.
///
/// Names are its comparable words of three or more letters, minus `STOP`, `noise` and
/// `stop`. A 1337x-style title leads with its studio and then an unbracketed date
/// ("Studio B 26 10 30 Cara Kim ..."), so the words before that date are dropped: shared
/// by every scene of the studio, they would link them all; unless no name follows the
/// date, when the words before it are the scene. The tracker keeps its date in a bracket,
/// which `words` strips anyway, so nothing is dropped there.
pub fn sig(title: &str, noise: &[String], stop: &[&str]) -> Option<SceneSig> {
    let date = release_date(title)?;
    let bare = GROUPS.replace_all(title, " ");
    let start = [&*YMD, &*DMY, &*SHORT]
        .iter()
        .filter_map(|re| re.find(&bare))
        .min_by_key(|m| m.start())
        .map_or(0, |m| m.end());
    let names_in = |text: &str| -> HashSet<String> {
        words(text, noise)
            .into_iter()
            .filter(|w| w.chars().count() >= 3 && w.chars().all(char::is_alphabetic))
            .filter(|w| {
                let w = w.as_str();
                !STOP.contains(&w) && !TECHNICAL.contains(&w) && !stop.contains(&w)
            })
            .collect()
    };
    let after = names_in(&bare[start..]);
    // "Alpha.Ann.2027.01.10.1080p" names the scene before its date and nothing after it.
    let names = if after.is_empty() {
        names_in(&bare)
    } else {
        after
    };
    Some(SceneSig { date, names })
}

/// Same date, and at least `min` names in common.
pub fn same(a: &SceneSig, b: &SceneSig, min: usize) -> bool {
    a.date == b.date && a.names.intersection(&b.names).count() >= min
}

/// Whether a search candidate repeats a release the tracker already has: its scene is
/// `same(.., SEARCH_MIN)` as one of `tracker`'s, signed with the same `noise` and `stop`.
pub fn duplicate(title: &str, tracker: &[SceneSig], noise: &[String], stop: &[&str]) -> bool {
    sig(title, noise, stop).is_some_and(|s| tracker.iter().any(|t| same(&s, t, SEARCH_MIN)))
}

/// The lists' test, for merging cards and owning by a download: `same(.., LIST_MIN)`, and
/// the shared names are at least half of the shorter title's. Two different scenes of one
/// network on one day can share two generic title words ("big", "red"); a re-post or the
/// same scene from another source shares nearly all its names.
pub fn scene(a: &SceneSig, b: &SceneSig) -> bool {
    let shared = a.names.intersection(&b.names).count();
    a.date == b.date && shared >= LIST_MIN && 2 * shared >= a.names.len().min(b.names.len())
}

/// Indices grouped by `scene`, transitively: A like B and B like C make one
/// group even when A and C share nothing. Every index appears once; members are in input
/// order and groups are ordered by their first member.
pub fn groups(sigs: &[Option<SceneSig>]) -> Vec<Vec<usize>> {
    let mut parent: Vec<usize> = (0..sigs.len()).collect();
    fn root(parent: &mut [usize], mut i: usize) -> usize {
        while parent[i] != i {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        i
    }
    let mut by_date: HashMap<NaiveDate, Vec<usize>> = HashMap::new();
    for (i, s) in sigs.iter().enumerate() {
        if let Some(s) = s {
            by_date.entry(s.date).or_default().push(i);
        }
    }
    for bucket in by_date.values() {
        for (k, &i) in bucket.iter().enumerate() {
            for &j in &bucket[k + 1..] {
                if scene(sigs[i].as_ref().unwrap(), sigs[j].as_ref().unwrap()) {
                    let (ri, rj) = (root(&mut parent, i), root(&mut parent, j));
                    // The smaller index leads, so a group's root is its first member.
                    parent[ri.max(rj)] = ri.min(rj);
                }
            }
        }
    }
    let mut out: Vec<Vec<usize>> = vec![];
    let mut at: HashMap<usize, usize> = HashMap::new();
    for i in 0..sigs.len() {
        let r = root(&mut parent, i);
        match at.get(&r) {
            Some(&g) => out[g].push(i),
            None => {
                at.insert(r, out.len());
                out.push(vec![i]);
            }
        }
    }
    out
}

/// One video download, as the owned check needs it.
#[derive(Debug, Clone, PartialEq)]
pub struct DownloadTitle {
    pub id: i64,
    pub topic_id: Option<u64>,
    pub title: String,
}

/// One grab job download and the scene keys it was recorded under (`grab::scene_keys`).
#[derive(Debug, Clone, PartialEq)]
pub struct GrabKeys {
    pub download_id: i64,
    pub studio: String,
    pub keys: BTreeSet<String>,
}

/// Which downloads already cover a release: by its own topic id, else by scene, else by
/// the grab job's keys for the release's studio.
pub struct Owned {
    by_topic: HashMap<u64, i64>,
    /// (download id, its topic, its scene)
    sigs: Vec<(i64, Option<u64>, SceneSig)>,
    rules: Vec<Rule>,
    grabs: Vec<GrabKeys>,
}

impl Owned {
    pub fn new(downloads: &[DownloadTitle], noise: &[String]) -> Owned {
        let mut by_topic = HashMap::new();
        let mut sigs = vec![];
        for d in downloads {
            if let Some(t) = d.topic_id {
                by_topic.entry(t).or_insert(d.id);
            }
            if let Some(s) = sig(&d.title, noise, &[]) {
                sigs.push((d.id, d.topic_id, s));
            }
        }
        Owned {
            by_topic,
            sigs,
            rules: vec![],
            grabs: vec![],
        }
    }

    /// Also match releases to the grab job's downloads the way the grab job does: a
    /// release one of `rules` matches is owned by a grab of that studio whose keys name
    /// the same scene (`grab::same_scene`).
    pub fn with_grabs(mut self, rules: Vec<Rule>, grabs: Vec<GrabKeys>) -> Owned {
        self.rules = rules;
        self.grabs = grabs;
        self
    }

    /// The grab job's download of the scene `title` names, if any.
    pub fn by_grab(&self, title: &str) -> Option<i64> {
        self.rules
            .iter()
            .filter(|r| r.pattern.find(title).ok().flatten().is_some())
            .find_map(|rule| {
                let keys = scene_keys(rule, title);
                if keys.is_empty() {
                    return None;
                }
                self.grabs
                    .iter()
                    .find(|g| g.studio == rule.name && same_scene(&g.keys, &keys))
                    .map(|g| g.download_id)
            })
    }

    /// The id of a download of this release's scene: its own topic's first, then the
    /// first download of the same scene.
    pub fn of(&self, topic_id: u64, sig: Option<&SceneSig>) -> Option<i64> {
        if let Some(&d) = self.by_topic.get(&topic_id) {
            return Some(d);
        }
        self.by_scene(sig?, None)
    }

    /// A download of this release's scene other than `card`'s own: for a card, its own
    /// row is its added/queued state, and owning itself would outlive an unqueue.
    pub fn other_than(&self, card: u64, topic_id: u64, sig: Option<&SceneSig>) -> Option<i64> {
        if topic_id != card
            && let Some(&d) = self.by_topic.get(&topic_id)
        {
            return Some(d);
        }
        self.by_scene(sig?, Some(card))
    }

    fn by_scene(&self, sig: &SceneSig, skip: Option<u64>) -> Option<i64> {
        self.sigs
            .iter()
            .find(|(_, t, s)| (skip.is_none() || *t != skip) && scene(s, sig))
            .map(|(d, _, _)| *d)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(title: &str) -> SceneSig {
        sig(title, &[], &[]).unwrap()
    }

    #[test]
    fn dated_and_reordered_namings_are_the_same_scene() {
        let x = s("Studio B 26 10 30 Cara Kim And Dana Lee Close To You TAG 1080p MP4 GRP [RG]");
        let lab = s(
            "[StudioB.com] Dana Lee, Cara Kim - Close To You [2026-10-30, Couples, 1080p, SiteRip]",
        );
        assert!(same(&x, &lab, LIST_MIN));
    }

    #[test]
    fn one_shared_word_is_enough_for_search_but_not_lists() {
        let a = s("[Bravo] Ann Lee - Close To You [2026-10-30, 1080p]");
        let b = s("[Delta] Bea Ray - Only You [2026-10-30, 1080p]");
        assert!(same(&a, &b, SEARCH_MIN));
        assert!(!same(&a, &b, LIST_MIN));
    }

    #[test]
    fn a_different_date_is_another_scene() {
        let a = s("[StudioB.com] Dana Lee, Cara Kim - Close To You [2026-10-30, 1080p]");
        let b = s("[StudioB.com] Dana Lee, Cara Kim - Close To You [2026-10-31, 1080p]");
        assert!(!same(&a, &b, SEARCH_MIN));
    }

    #[test]
    fn no_readable_date_has_no_signature() {
        assert!(sig("[StudioB.com] Dana Lee - Close To You [1080p]", &[], &[]).is_none());
    }

    #[test]
    fn studio_prefix_words_do_not_link() {
        let a = s("Studio Bravo 26 10 30 Ann Lee Morning Light 1080p MP4");
        let b = s("Studio Bravo 26 10 30 Bea Ray Evening Walk 1080p MP4");
        assert!(!same(&a, &b, SEARCH_MIN));
    }

    #[test]
    fn stop_and_noise_words_do_not_link() {
        let n = vec!["noisea".to_string()];
        let a = sig("Ann Lee NoiseA Bravo [2026-10-30, 1080p]", &n, &["bravo"]).unwrap();
        let b = sig("Bea Ray NoiseA Bravo [2026-10-30, 1080p]", &n, &["bravo"]).unwrap();
        assert!(!same(&a, &b, SEARCH_MIN));
    }

    #[test]
    fn common_title_words_on_different_dates_do_not_link() {
        let a = s("[Bravo] Ann Lee - Close To You [2026-10-30, 1080p]");
        let b = s("[Delta] Bea Ray - Close To You [2026-09-01, 1080p]");
        assert!(!same(&a, &b, SEARCH_MIN));
    }

    #[test]
    fn grouping_is_transitive() {
        let a = sig("Cara Kim Sunrise [2026-10-30]", &[], &[]);
        let b = sig("Cara Kim, Dana Lee Together [2026-10-30]", &[], &[]);
        let c = sig("Dana Lee Sunset [2026-10-30]", &[], &[]);
        let d = sig("Cara Kim Dana Lee Undated", &[], &[]);
        assert_eq!(groups(&[a, b, c, d]), vec![vec![0, 1, 2], vec![3]]);
    }

    #[test]
    fn owned_by_topic_id_then_by_signature() {
        let o = Owned::new(
            &[
                DownloadTitle {
                    id: 7,
                    topic_id: Some(42),
                    title: "undated".into(),
                },
                DownloadTitle {
                    id: 9,
                    topic_id: None,
                    title: "Studio B 26 10 30 Cara Kim And Dana Lee Close To You 1080p".into(),
                },
            ],
            &[],
        );
        assert_eq!(o.of(42, None), Some(7));
        let lab = sig(
            "[StudioB.com] Dana Lee, Cara Kim - Close To You [2026-10-30, 1080p]",
            &[],
            &[],
        );
        assert_eq!(o.of(1, lab.as_ref()), Some(9));
        assert_eq!(o.of(1, None), None);
    }
    #[test]
    fn a_tracker_release_of_the_same_date_and_names_is_a_duplicate() {
        // Ported from external::is_duplicate: the term's words are the stop words.
        let tracker = [sig(
            "[Alpha.com] Ann Doe, Ben Roe - Lazy Sunday (24.10.2026)",
            &[],
            &["alpha"],
        )
        .unwrap()];
        let dup = |title: &str| duplicate(title, &tracker, &[], &["alpha"]);
        assert!(dup("Alpha 26 10 24 Ann And Ben Lazy Sunday 1080p MP4 [GR]"));
        // Other date: kept.
        assert!(!dup("Alpha 26 10 25 Ann And Ben Lazy Sunday"));
        // Same date, nobody in common: kept.
        assert!(!dup("Alpha 26 10 24 Cat Dee Rainy Day"));
        // No readable date: never a duplicate.
        assert!(!dup("Alpha Ann And Ben Lazy Sunday"));
    }
    #[test]
    fn a_name_before_the_date_counts_when_nothing_follows_it() {
        let a = s("Alpha.Ann.2027.01.10.1080p.MP4");
        let b = s("[2027-01-10] Alpha Ann");
        assert!(same(&a, &b, LIST_MIN));
    }
    #[test]
    fn technical_tags_are_not_names() {
        let a = s("Studio B 26 10 30 Ann Lee WEBRip 1080p HEVC x265 PRT");
        let b = s("Studio B 26 10 30 Bea Ray WEBRip 1080p HEVC x265 PRT");
        assert!(!same(&a, &b, SEARCH_MIN));
    }
    #[test]
    fn two_generic_title_words_do_not_make_one_scene() {
        // Same network, same day, different scenes: only "big" and "red" in common.
        let a = s(
            "[NetA.com / Studio A] Ann Lee - Sunny Morning Big Red Car (5506598) [2026-11-03, 1080p]",
        );
        let b = s(
            "[NetA.com / Studio C] Bea Ray - Rainy Evening Big Red Boat (5499052) [2026-11-03, 1080p]",
        );
        assert!(!scene(&a, &b));
        // A re-post at another resolution still is one.
        let c = s("[NetA.com / Studio A] Ann Lee - Sunny Morning Big Red Car (03.11.2026) [720p]");
        assert!(scene(&a, &c));
    }

    #[test]
    fn a_grab_named_without_a_day_owns_the_dated_release_of_its_scene() {
        let rule = Rule::compile("Studio X", "studiox", r"(\[studiox\.com\]|studio x\s)").unwrap();
        let grabbed =
            "[StudioX.com] Mia Way - Before Night Comes [2026 г.,Feature, All Sex, 1080p]";
        let keys = scene_keys(&rule, grabbed);
        let owned = Owned::new(&[], &[]).with_grabs(
            vec![rule],
            vec![GrabKeys {
                download_id: 7,
                studio: "Studio X".into(),
                keys,
            }],
        );
        assert_eq!(
            owned.by_grab("Studio X 26 11 20 Mia Way Before Night Comes TAG 480p MP4 GRP [XC]"),
            Some(7)
        );
        assert_eq!(
            owned.by_grab("Studio X 26 11 21 Ann Lee Other Scene TAG 480p MP4 GRP [XC]"),
            None
        );
        // Another studio's grab never owns it.
        assert_eq!(
            owned.by_grab("Studio Y 26 11 20 Mia Way Before Night Comes TAG 480p"),
            None
        );
    }
}
