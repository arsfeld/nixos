//! An album's file types, read from its pages on the file host the album index links to.
//! plab reads the album page's HTML only to count its videos and images: it never
//! streams, downloads or resolves a file.

use std::sync::LazyLock;
use std::time::Duration;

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

/// Pages read per album at most: 5,000 files, far beyond the largest album seen.
pub const MAX_PAGES: u32 = 50;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MediaCount {
    pub videos: u32,
    pub images: u32,
}

/// Reads album pages, directly from galactica as `AlbumIndex` does: HTML only.
pub struct AlbumFiles {
    http: reqwest::Client,
}

impl AlbumFiles {
    pub fn new() -> AlbumFiles {
        AlbumFiles {
            http: reqwest::Client::builder()
                .user_agent("Mozilla/5.0")
                .timeout(Duration::from_secs(30))
                .build()
                .expect("reqwest client"),
        }
    }

    async fn page(&self, url: url::Url, n: u32) -> anyhow::Result<FilePage> {
        let html = self
            .http
            .get(url)
            .send()
            .await?
            .error_for_status()?
            .text()
            .await?;
        let page = parse(&html);
        if page.looks_broken() {
            anyhow::bail!("album page {n} has no files; has its layout changed?");
        }
        Ok(page)
    }

    /// The album's videos and images over all its pages (`MAX_PAGES` at most), `delay`
    /// apart. Any page that fails fails the count: a partial one could call an album
    /// image-only whose videos sit on a later page. So does reading fewer files than the
    /// index lists (`expected`) below the cap: the page links were misread.
    pub async fn count(
        &self,
        href: &str,
        expected: u32,
        delay: Duration,
    ) -> anyhow::Result<MediaCount> {
        let base = url::Url::parse(href)?;
        let first = self.page(base.clone(), 1).await?;
        let last = first.pages.unwrap_or(1).min(MAX_PAGES);
        let mut files = first.files;
        for n in 2..=last {
            tokio::time::sleep(delay).await;
            let mut url = base.clone();
            url.query_pairs_mut().append_pair("page", &n.to_string());
            files.extend(self.page(url, n).await?.files);
        }
        if last < MAX_PAGES && (files.len() as u64) < u64::from(expected) {
            anyhow::bail!(
                "read {} files over {last} pages, the index lists {expected}",
                files.len()
            );
        }
        let of = |k| files.iter().filter(|&&f| f == k).count() as u32;
        Ok(MediaCount {
            videos: of(FileKind::Video),
            images: of(FileKind::Image),
        })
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

    use wiremock::matchers::{method, path, query_param, query_param_is_missing};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    /// An album page holding one card per `(name, badge)`, linking to `last` pages.
    fn page(cards: &[(&str, &str)], last: Option<u32>) -> String {
        let cards: String = cards
            .iter()
            .map(|(name, badge)| {
                format!(
                    "<div class=\"relative group/item theItem\" style=\"x\" title=\"{name}\">\
                     <span class=\"absolute px-2 rounded type-{badge}\" style=\"y\"></span></div>"
                )
            })
            .collect();
        let links: String = (2..=last.unwrap_or(1))
            .map(|n| format!("<a href=\"?page={n}\">{n}</a>"))
            .collect();
        format!("<html><body>{cards}{links}</body></html>")
    }

    async fn serve(server: &MockServer, n: Option<u32>, body: ResponseTemplate) {
        let m = Mock::given(method("GET")).and(path("/a/X"));
        match n {
            None => m.and(query_param_is_missing("page")),
            Some(n) => m.and(query_param("page", n.to_string())),
        }
        .respond_with(body)
        .mount(server)
        .await;
    }

    fn ok(html: String) -> ResponseTemplate {
        ResponseTemplate::new(200).set_body_string(html)
    }

    /// Page 1 is the fixture (2 videos, 1 image, links to 3 pages); page 2 holds one
    /// video, page 3 one image.
    async fn three_pages() -> MockServer {
        let server = MockServer::start().await;
        serve(&server, None, ok(fixture("album_page.html"))).await;
        serve(&server, Some(2), ok(page(&[("b.mkv", "Video")], Some(3)))).await;
        serve(&server, Some(3), ok(page(&[("c.jpg", "Image")], Some(3)))).await;
        server
    }

    fn asked_pages(reqs: &[wiremock::Request]) -> Vec<Option<String>> {
        reqs.iter()
            .map(|r| {
                r.url
                    .query_pairs()
                    .find(|(k, _)| k == "page")
                    .map(|(_, v)| v.into_owned())
            })
            .collect()
    }

    #[tokio::test]
    async fn count_sums_every_page() {
        let server = three_pages().await;
        let href = format!("{}/a/X", server.uri());
        let c = AlbumFiles::new()
            .count(&href, 7, Duration::ZERO)
            .await
            .unwrap();
        assert_eq!(
            c,
            MediaCount {
                videos: 3,
                images: 2
            }
        );
        let reqs = server.received_requests().await.unwrap();
        assert_eq!(
            asked_pages(&reqs),
            vec![None, Some("2".into()), Some("3".into())]
        );
    }

    #[tokio::test]
    async fn a_single_page_album_is_fetched_once() {
        let server = MockServer::start().await;
        serve(&server, None, ok(page(&[("a.png", "Image")], None))).await;
        let href = format!("{}/a/X", server.uri());
        let c = AlbumFiles::new()
            .count(&href, 1, Duration::ZERO)
            .await
            .unwrap();
        assert_eq!(
            c,
            MediaCount {
                videos: 0,
                images: 1
            }
        );
        assert_eq!(server.received_requests().await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_failing_later_page_fails_the_count() {
        let server = MockServer::start().await;
        serve(&server, None, ok(fixture("album_page.html"))).await;
        serve(&server, Some(2), ResponseTemplate::new(503)).await;
        serve(&server, Some(3), ok(page(&[("c.jpg", "Image")], Some(3)))).await;
        let href = format!("{}/a/X", server.uri());
        assert!(
            AlbumFiles::new()
                .count(&href, 7, Duration::ZERO)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn a_broken_later_page_fails_the_count() {
        let server = MockServer::start().await;
        serve(&server, None, ok(fixture("album_page.html"))).await;
        serve(&server, Some(2), ok("<html>nothing</html>".into())).await;
        serve(&server, Some(3), ok(page(&[("c.jpg", "Image")], Some(3)))).await;
        let href = format!("{}/a/X", server.uri());
        assert!(
            AlbumFiles::new()
                .count(&href, 7, Duration::ZERO)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn fewer_files_than_the_index_lists_fail_the_count() {
        // Page 1 lists one image and no other page, but the index says 3 files: the
        // page links were misread, so the rest may hold videos.
        let server = MockServer::start().await;
        serve(&server, None, ok(page(&[("a.png", "Image")], None))).await;
        let href = format!("{}/a/X", server.uri());
        assert!(
            AlbumFiles::new()
                .count(&href, 3, Duration::ZERO)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn pages_beyond_the_cap_are_not_fetched() {
        let server = MockServer::start().await;
        let body = page(&[("a.png", "Image")], Some(80));
        Mock::given(method("GET"))
            .and(path("/a/X"))
            .respond_with(ok(body))
            .mount(&server)
            .await;
        let href = format!("{}/a/X", server.uri());
        let c = AlbumFiles::new()
            .count(&href, 80, Duration::ZERO)
            .await
            .unwrap();
        assert_eq!(c.images, MAX_PAGES);
        let reqs = server.received_requests().await.unwrap();
        let pages = asked_pages(&reqs);
        assert_eq!(pages.len(), MAX_PAGES as usize);
        assert_eq!(pages.last().unwrap().as_deref(), Some("50"));
    }
}
