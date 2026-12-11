//! An album's file types, read from its pages on the file host the album index links to.
//! plab reads the album page's HTML only to count its videos and images: it never
//! streams, downloads or resolves a file.

use std::sync::LazyLock;

use regex::Regex;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FileKind {
    Video,
    Image,
    Other,
}

/// One album page.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct FilePage {
    /// One per file card, in page order.
    pub files: Vec<FileKind>,
    /// The highest page number the page links to; None: a single page.
    pub pages: Option<u32>,
}

impl FilePage {
    /// No card read: an album page always lists a file, so its layout changed or it is an
    /// error page.
    pub fn looks_broken(&self) -> bool {
        self.files.is_empty()
    }
}

/// A `type-File` card with one of these extensions is a video the host did not badge.
const VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "flv", "mpg", "mpeg", "ts",
];

/// A file card: an element of class `theItem` with the file name in `title`, then its
/// badge `… rounded type-<Kind>`. The stylesheet's `.theItem{` and the script's
/// `.type-Image` have neither the `title` nor the badge, so they never match.
static CARD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"(?s)class="[^"]*\btheItem\b[^"]*"[^>]*\btitle="([^"]*)".*?\brounded type-(\w+)""#)
        .unwrap()
});
static PAGE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"href="\?page=(\d+)""#).unwrap());

fn kind(badge: &str, title: &str) -> FileKind {
    match badge {
        "Video" => FileKind::Video,
        "Image" => FileKind::Image,
        "File" => {
            let name = html_escape::decode_html_entities(title);
            let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
            if ext.is_some_and(|e| VIDEO_EXTENSIONS.contains(&e.as_str())) {
                FileKind::Video
            } else {
                FileKind::Other
            }
        }
        _ => FileKind::Other,
    }
}

pub fn parse(html: &str) -> FilePage {
    FilePage {
        files: CARD
            .captures_iter(html)
            .map(|c| kind(&c[2], &c[1]))
            .collect(),
        pages: PAGE
            .captures_iter(html)
            .filter_map(|c| c[1].parse().ok())
            .max(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> String {
        let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures")
            .join(name);
        std::fs::read_to_string(p).unwrap()
    }

    #[test]
    fn every_card_is_read_in_order() {
        let p = parse(&fixture("album_page.html"));
        assert_eq!(
            p.files,
            vec![
                FileKind::Video,
                FileKind::Image,
                FileKind::Video,
                FileKind::Other,
                FileKind::Other
            ]
        );
        assert_eq!(p.pages, Some(3));
        assert!(!p.looks_broken());
    }

    #[test]
    fn style_and_script_mentions_are_not_cards() {
        // Only the five badged cards count, though the class names appear in the
        // stylesheet and the script too.
        assert_eq!(parse(&fixture("album_page.html")).files.len(), 5);
    }

    #[test]
    fn a_single_page_album_has_no_page_count() {
        let html = fixture("album_page.html").replace("?page=", "?nopage=");
        assert_eq!(parse(&html).pages, None);
    }

    #[test]
    fn a_page_without_cards_looks_broken() {
        assert!(parse("<html><body>gone</body></html>").looks_broken());
    }
}
