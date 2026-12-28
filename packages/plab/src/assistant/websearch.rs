//! The assistant's web search: one OpenRouter completion that runs OpenRouter's own search
//! tool and reports what it found, with its sources. A nested completion rather than that
//! tool in the conversation's own request, because OpenRouter does not hand its results
//! back: a later round, or the next question, would no longer have them.
//!
//! Exa rather than galactica's SearXNG: only Bing answers there, and it ignored the words
//! that made a query specific. A search costs about two cents.

use std::time::Duration;

use serde_json::{Value, json};

use crate::llm::OpenRouter;

/// A turn waits on its tools; three searches in one completion measured 25 s.
const TIMEOUT: Duration = if cfg!(test) {
    Duration::from_secs(1)
} else {
    Duration::from_secs(75)
};
/// Sources returned with the findings.
const SOURCES: usize = 10;

const INSTRUCTIONS: &str = "Search the web for the query and report the facts found: exact titles, alternative titles, series, studios, performers and dates. State only what the results say, and say so when they do not answer the query. Plain text, at most 200 words.";

/// `{"findings": "...", "sources": [{"title", "url"}]}`.
pub async fn run(llm: &OpenRouter, model: &str, q: &str) -> anyhow::Result<Value> {
    let body = json!({
        "model": model,
        "messages": [
            {"role": "system", "content": INSTRUCTIONS},
            {"role": "user", "content": q},
        ],
        "tools": [{"type": "openrouter:web_search", "parameters": {
            "engine": "exa",
            "max_results": 5,
            "max_total_results": 15,
            "search_context_size": "low",
        }}],
    });
    let reply = tokio::time::timeout(TIMEOUT, llm.chat(&body))
        .await
        .map_err(|_| anyhow::anyhow!("no answer in {}s", TIMEOUT.as_secs()))??;
    let findings = reply
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| anyhow::anyhow!("the search returned nothing"))?;
    let mut urls: Vec<&str> = vec![];
    let mut sources: Vec<Value> = vec![];
    for c in reply
        .pointer("/choices/0/message/annotations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|a| a.get("url_citation"))
    {
        let Some(url) = c.get("url").and_then(Value::as_str) else {
            continue;
        };
        if sources.len() < SOURCES && !urls.contains(&url) {
            urls.push(url);
            sources.push(json!({"title": c.get("title"), "url": url}));
        }
    }
    Ok(json!({"findings": findings, "sources": sources}))
}
