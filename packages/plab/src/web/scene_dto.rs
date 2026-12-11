//! A Stash scene as the page's scene cards show it: For you and assistant picks, and the
//! watchlist.

use serde::Serialize;

use crate::stash::library::LibScene;
use crate::stash::types::VideoFile;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct SceneDto {
    #[serde(rename = "ref")]
    pub(super) ref_: String,
    id: String,
    title: String,
    studio: Option<String>,
    performers: Vec<String>,
    screenshot: Option<String>,
    /// The preview clip, for playing on hover.
    preview: Option<String>,
    date: Option<String>,
    /// Seconds, of the first file.
    duration: Option<f64>,
    link: Option<String>,
    o_counter: u32,
    /// 1..=100; None when unrated.
    rating100: Option<u32>,
    /// The file as it is (`/scene/<id>/stream`), seekable by range.
    stream: Option<String>,
    /// Stash's live MP4 transcode. It cannot be seeked: the page appends `&start=<secs>`
    /// and reloads it instead.
    transcode: Option<String>,
    /// Whether a browser can play `stream` as it is (`direct_playable`).
    direct_ok: bool,
}

/// Containers, video codecs and audio codecs (Stash's spelling) every current browser
/// plays without help. HEVC is left out: Chrome on Linux does not decode it.
const CONTAINERS: [&str; 3] = ["mp4", "m4v", "webm"];
const VIDEO: [&str; 4] = ["h264", "vp8", "vp9", "av1"];
const AUDIO: [&str; 4] = ["aac", "mp3", "opus", "vorbis"];

/// Whether the browser can play the file directly; anything unknown is transcoded. No
/// audio codec at all (a silent file) is fine.
pub(super) fn direct_playable(f: &VideoFile) -> bool {
    let is = |v: &Option<String>, set: &[&str]| {
        v.as_deref()
            .is_some_and(|v| set.contains(&v.to_ascii_lowercase().as_str()))
    };
    is(&f.format, &CONTAINERS)
        && is(&f.video_codec, &VIDEO)
        && (f.audio_codec.as_deref().is_none_or(str::is_empty) || is(&f.audio_codec, &AUDIO))
}

/// Stash's own screenshot URL names the address plab reached it at; the browser needs
/// Stash's public address with the same path. Only `<scheme>://<authority>/<path>` or a
/// rooted `/<path>` carry a path worth keeping; anything else yields None.
fn rebase(url: &str, web: &str) -> Option<String> {
    let path = if let Some((_, rest)) = url.split_once("://") {
        &rest[rest.find('/')?..]
    } else if url.starts_with('/') && !url.starts_with("//") {
        url
    } else {
        return None;
    };
    Some(format!("{}{path}", web.trim_end_matches('/')))
}

/// Stream URLs are built from the scene id rather than taken from Stash's `paths.stream`,
/// which carries Stash's API key in its query.
pub(super) fn scene_dto(s: &LibScene, web: Option<&str>) -> SceneDto {
    let base = web.map(|w| format!("{}/scene/{}", w.trim_end_matches('/'), s.id));
    let file = s.files.first();
    SceneDto {
        ref_: format!("s:{}", s.id),
        id: s.id.clone(),
        title: s.label(),
        studio: s.studio.as_ref().map(|x| x.name.clone()),
        performers: s.performers.iter().map(|p| p.name.clone()).collect(),
        screenshot: web.and_then(|w| s.paths.screenshot.as_deref().and_then(|u| rebase(u, w))),
        preview: web.and_then(|w| s.paths.preview.as_deref().and_then(|u| rebase(u, w))),
        date: s.date.clone(),
        duration: s.files.first().and_then(|f| f.duration),
        link: web.map(|w| format!("{}/scenes/{}", w.trim_end_matches('/'), s.id)),
        o_counter: s.o_counter.unwrap_or(0),
        rating100: s.rating100,
        stream: base
            .as_ref()
            .filter(|_| file.is_some())
            .map(|b| format!("{b}/stream")),
        transcode: base
            .as_ref()
            .filter(|_| file.is_some())
            .map(|b| format!("{b}/stream.mp4?resolution=ORIGINAL")),
        direct_ok: file.is_some_and(direct_playable),
    }
}

#[cfg(test)]
mod tests {
    use super::{direct_playable, rebase, scene_dto};
    use crate::stash::library::LibScene;
    use crate::stash::types::VideoFile;
    use serde_json::json;

    fn file(format: &str, video: &str, audio: Option<&str>) -> VideoFile {
        serde_json::from_value(json!({"path": "/a", "format": format,
            "video_codec": video, "audio_codec": audio}))
        .unwrap()
    }

    #[test]
    fn direct_play_needs_a_browser_container_and_codecs() {
        assert!(direct_playable(&file("mp4", "h264", Some("aac"))));
        assert!(direct_playable(&file("webm", "vp9", Some("opus"))));
        assert!(direct_playable(&file("MP4", "H264", None)));
        assert!(direct_playable(&file("mp4", "h264", Some(""))));
        assert!(!direct_playable(&file("matroska", "h264", Some("aac"))));
        assert!(!direct_playable(&file("mp4", "hevc", Some("aac"))));
        assert!(!direct_playable(&file("mp4", "h264", Some("ac3"))));
        assert!(!direct_playable(&file("wmv", "wmv3", Some("wmav2"))));
        let unknown: VideoFile = serde_json::from_value(json!({"path": "/a"})).unwrap();
        assert!(!direct_playable(&unknown));
    }

    #[test]
    fn stream_urls_never_carry_stashs_query() {
        let s: LibScene = serde_json::from_value(json!({"id": "9", "o_counter": 2,
            "rating100": 60, "files": [{"path": "/a.mkv", "format": "matroska",
            "video_codec": "h264", "audio_codec": "aac"}]}))
        .unwrap();
        let v = serde_json::to_value(scene_dto(&s, Some("https://stash.example/"))).unwrap();
        assert_eq!(v["stream"], "https://stash.example/scene/9/stream");
        assert_eq!(
            v["transcode"],
            "https://stash.example/scene/9/stream.mp4?resolution=ORIGINAL"
        );
        assert_eq!(v["directOk"], false);
        assert_eq!(v["oCounter"], 2);
        assert_eq!(v["rating100"], 60);
        let none = serde_json::to_value(scene_dto(&s, None)).unwrap();
        assert!(none["stream"].is_null() && none["transcode"].is_null());
        let bare: LibScene = serde_json::from_value(json!({"id": "9"})).unwrap();
        let v = serde_json::to_value(scene_dto(&bare, Some("https://stash.example"))).unwrap();
        assert!(v["stream"].is_null());
        assert_eq!(v["oCounter"], 0);
        assert!(v["rating100"].is_null());
    }

    #[test]
    fn rebase_keeps_only_a_rooted_path() {
        let w = "https://stash.example/";
        assert_eq!(
            rebase("http://localhost:9999/scene/4/screenshot?t=1", w).as_deref(),
            Some("https://stash.example/scene/4/screenshot?t=1")
        );
        assert_eq!(
            rebase("/scene/4/screenshot", w).as_deref(),
            Some("https://stash.example/scene/4/screenshot")
        );
        assert_eq!(rebase("scene/4/screenshot", w), None);
        assert_eq!(rebase("http://host?x", w), None);
        assert_eq!(rebase("javascript:alert(1)", w), None);
        assert_eq!(rebase("//evil.example/x", w), None);
    }
}
