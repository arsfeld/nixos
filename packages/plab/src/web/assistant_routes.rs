//! The assistant's routes (`/api/assistant/…`) and its transcript DTO. Picks resolve here,
//! at read time, so a release card shows its live status rather than the status it had
//! when the model named it.

use crate::backends::Backends;
use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::sync::Arc;

use axum::body::Body;
use axum::http::{Method, Response};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::scene_dto::{SceneDto, scene_dto};
use super::{WebState, json_body, not_found, now, send, text};
use crate::api::TopicDto;
use crate::assistant::context::{advisable, bounded};
use crate::assistant::steps::{Step, Trace};
use crate::assistant::{self, Assistant, Kind, TurnError};
use crate::db::{ConversationRow, Section};

/// Request bodies are a chat message: 16 KB is generous.
const BODY_LIMIT: usize = 16 * 1024;

const NO_KEY: &str = "the assistant needs an OpenRouter key";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ConversationSummaryDto {
    id: i64,
    title: String,
    kind: String,
    updated_at: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ConversationDto {
    id: i64,
    title: String,
    kind: String,
    updated_at: i64,
    now: i64,
    topic_url: String,
    /// What was missing when the conversation was built (from its system message).
    degraded: Vec<String>,
    /// Stash did not answer for this read, so the watch picks could not be resolved.
    scenes_unavailable: bool,
    /// A reply is being written; `steps` is what it has done so far.
    running: bool,
    steps: Vec<Step>,
    turns: Vec<TurnDto>,
    topics: Vec<PickedTopic>,
    scenes: Vec<SceneDto>,
}

/// A picked release and the list it is on, which its card needs.
#[derive(Serialize)]
struct PickedTopic {
    #[serde(flatten)]
    topic: TopicDto,
    section: &'static str,
    /// Drawn from a stored search result whose search hit has expired: shown, not actionable.
    expired: bool,
}

#[derive(Serialize)]
struct TurnDto {
    seq: i64,
    role: &'static str,
    text: String,
    picks: Vec<PickDto>,
    error: Option<String>,
    /// The tool calls behind a reply.
    steps: Vec<Step>,
    /// The cards a user's message was about.
    attached: Vec<Attached>,
}

#[derive(Serialize)]
struct Attached {
    #[serde(rename = "ref")]
    ref_: String,
    title: String,
}

#[derive(Serialize)]
struct PickDto {
    #[serde(rename = "ref")]
    ref_: String,
    action: String,
    reason: String,
}

/// Cards attached to one message, at most.
const MAX_REFS: usize = 8;
const PAGE_CHARS: usize = 300;

#[derive(Deserialize)]
struct TextBody {
    text: String,
    /// The cards the message is about: `s:<scene>` and `t:<release>`.
    #[serde(default)]
    refs: Vec<String>,
    /// The page the user is on, in words.
    #[serde(default)]
    page: Option<String>,
}

/// Run a request's work on its own task: a client hanging up must not cancel it between
/// creating a conversation and starting its turn.
async fn detached<R: Send + 'static>(
    work: impl Future<Output = Result<R, TurnError>> + Send + 'static,
) -> Result<R, TurnError> {
    tokio::spawn(work)
        .await
        .unwrap_or_else(|e| Err(TurnError::Failed(anyhow::anyhow!("the turn's task: {e}"))))
}

fn turn_error(e: TurnError) -> Response<Body> {
    let code = match e {
        TurnError::NotReady(_) => 503,
        TurnError::NotFound => 404,
        TurnError::Busy => 409,
        TurnError::Failed(_) => 500,
    };
    text(code, e.to_string())
}

async fn read_text(body: Body) -> Result<TextBody, Box<Response<Body>>> {
    let bytes = axum::body::to_bytes(body, BODY_LIMIT)
        .await
        .map_err(|_| Box::new(text(413, "the message is too long")))?;
    let mut b: TextBody = serde_json::from_slice(&bytes)
        .map_err(|e| Box::new(text(400, format!("bad body: {e}"))))?;
    b.text = b.text.trim().to_string();
    if b.text.is_empty() {
        return Err(Box::new(text(400, "text is required")));
    }
    if b.refs.len() > MAX_REFS {
        return Err(Box::new(text(
            400,
            format!("at most {MAX_REFS} cards can be attached"),
        )));
    }
    Ok(b)
}

/// A message's stored context (`plab_context`): the page, and each attached card looked up
/// here, so the browser names a card but never describes it. A release is stored in the
/// shape of a search hit, which lets a pick of it resolve later as one of those does.
async fn message_context<B: Backends>(
    st: &WebState<B>,
    a: &Assistant,
    b: &TextBody,
    now: i64,
) -> Result<Option<Value>, Box<Response<Body>>> {
    let bad = |code, why: String| Box::new(text(code, why));
    let scene_ids: Vec<String> = b
        .refs
        .iter()
        .filter_map(|r| r.strip_prefix("s:"))
        .filter(|id| id.parse::<u64>().is_ok())
        .map(str::to_owned)
        .collect();
    let scenes = bounded(a.stash().lib_scenes(&scene_ids))
        .await
        .map_err(|e| {
            bad(
                502,
                format!("the attached scene could not be read from Stash: {e:#}"),
            )
        })?;
    let externals = if b.refs.iter().any(|r| r.starts_with("t:")) {
        st.db.externals().map_err(|e| bad(500, format!("{e:#}")))?
    } else {
        HashMap::new()
    };
    let mut attached = vec![];
    for r in &b.refs {
        let found = if let Some(id) = r.strip_prefix("s:") {
            scenes.iter().find(|s| s.id == id).map(|s| {
                json!({
                    "ref": r,
                    "title": s.label(),
                    "studio": s.studio.as_ref().map(|x| &x.name),
                    "performers": s.performers.iter().map(|p| &p.name).collect::<Vec<_>>(),
                    "tags": s.tags.iter().map(|t| &t.name).collect::<Vec<_>>(),
                    "date": s.date,
                    "plays": s.play_count.unwrap_or(0),
                    "rating100": s.rating100,
                })
            })
        } else if let Some(id) = r.strip_prefix("t:").and_then(|i| i.parse::<u64>().ok()) {
            st.db
                .find(id, now)
                .map_err(|e| bad(500, format!("{e:#}")))?
                .map(|(t, _)| {
                    json!({
                        "ref": r,
                        "title": t.row.title,
                        "source": externals.get(&id).map_or("tracker", |x| x.indexer.as_str()),
                        "size": t.row.size,
                        "seeders": t.row.seeders,
                        "leechers": t.row.leechers,
                        "published": t.row.added,
                    })
                })
        } else {
            None
        };
        attached.push(found.ok_or_else(|| {
            bad(
                422,
                "an attached card is no longer available; remove it and send again".into(),
            )
        })?);
    }
    let page: Option<String> = b
        .page
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .map(|p| p.chars().take(PAGE_CHARS).collect());
    if page.is_none() && attached.is_empty() {
        return Ok(None);
    }
    Ok(Some(json!({"page": page, "attached": attached})))
}

/// `conversations/<id>` and `conversations/<id>/<action>`.
fn conversation_path(rest: &str) -> Option<(i64, Option<&str>)> {
    let tail = rest.strip_prefix("conversations/")?;
    let (id, action) = match tail.split_once('/') {
        Some((id, a)) => (id, Some(a)),
        None => (tail, None),
    };
    Some((id.parse().ok()?, action))
}

pub(super) async fn route<B: Backends>(
    st: &WebState<B>,
    method: &Method,
    rest: &str,
    body: Body,
) -> Response<Body> {
    match (method, rest) {
        (&Method::GET, "daily") => return daily(st, false).await,
        (&Method::POST, "daily/refresh") => return daily(st, true).await,
        _ => {}
    }
    let Some(arc) = st.assistant.clone() else {
        return text(503, NO_KEY);
    };
    let a: &Assistant = &arc;
    let t = now();
    // A turn runs on past its request, which answers with the conversation as it then
    // stands; `assistantTurn` events carry the rest.
    let owned = || (Arc::clone(&arc), st.db.clone(), st.events.clone());
    match (method, rest) {
        (&Method::GET, "conversations") => {
            let rows = a.ready().and_then(|()| {
                let mut out = vec![];
                for c in st.db.conversations()? {
                    if c.kind != Kind::Recommend.as_str()
                        || assistant::daily::followed_up(&st.db, c.id)?
                    {
                        out.push(c);
                    }
                }
                Ok(out)
            });
            match rows {
                Ok(rows) => json_body(
                    &rows
                        .into_iter()
                        .map(|c| ConversationSummaryDto {
                            id: c.id,
                            title: c.title,
                            kind: c.kind,
                            updated_at: c.updated_at,
                        })
                        .collect::<Vec<_>>(),
                ),
                Err(e) => turn_error(e),
            }
        }
        (&Method::POST, "conversations") => match read_text(body).await {
            Err(r) => *r,
            Ok(b) => {
                let context = match message_context(st, a, &b, t).await {
                    Ok(c) => c,
                    Err(r) => return *r,
                };
                let (a2, db, events) = owned();
                let started = detached(async move {
                    let id = a2.create(&db, Kind::Chat, Some(&b.text), t).await?;
                    a2.launch(&db, &events, id, Some(&b.text), context, t)?;
                    Ok(id)
                });
                match started.await {
                    Ok(id) => transcript(st, a, id).await,
                    Err(e) => turn_error(e),
                }
            }
        },
        _ => match (method, conversation_path(rest)) {
            (&Method::GET, Some((id, None))) => transcript(st, a, id).await,
            (&Method::DELETE, Some((id, None))) => {
                // A turn in flight would write into a conversation that no longer exists.
                let _guard = match a.lock(id) {
                    Ok(g) => g,
                    Err(e) => return turn_error(e),
                };
                match st.db.delete_conversation(id) {
                    Ok(true) => send(204, Vec::new(), "text/plain", "no-store"),
                    Ok(false) => not_found(),
                    Err(e) => text(500, format!("{e:#}")),
                }
            }
            (&Method::POST, Some((id, Some("messages")))) => match read_text(body).await {
                Err(r) => *r,
                Ok(b) => {
                    let context = match message_context(st, a, &b, t).await {
                        Ok(c) => c,
                        Err(r) => return *r,
                    };
                    match arc.launch(&st.db, &st.events, id, Some(&b.text), context, t) {
                        Ok(()) => transcript(st, a, id).await,
                        Err(e) => turn_error(e),
                    }
                }
            },
            (&Method::POST, Some((id, Some("retry")))) => {
                match arc.launch(&st.db, &st.events, id, None, None, t) {
                    Ok(()) => transcript(st, a, id).await,
                    Err(e) => turn_error(e),
                }
            }
            _ => not_found(),
        },
    }
}

/// What a pick points at; None for a ref/action pair that does not fit together.
enum Target {
    Topic(u64),
    Scene(String),
}

fn pick_target(p: &assistant::Pick) -> Option<Target> {
    match (p.ref_.split_once(':')?, p.action.as_str()) {
        (("t", id), "stream" | "download") => id.parse().ok().map(Target::Topic),
        (("s", id), "watch") => Some(Target::Scene(id.to_string())),
        _ => None,
    }
}

struct RawTurn {
    seq: i64,
    role: &'static str,
    text: String,
    picks: Vec<assistant::Pick>,
    error: Option<String>,
    steps: Vec<Step>,
    attached: Vec<Attached>,
}

/// The cards stored with a user's message.
fn attached_of(msg: &Value) -> impl Iterator<Item = &Value> {
    assistant::context_of(msg)
        .and_then(|c| c.get("attached"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
}

async fn transcript<B: Backends>(st: &WebState<B>, a: &Assistant, id: i64) -> Response<Body> {
    match build(st, a, id).await {
        Ok(c) => json_body(&c),
        Err(r) => r,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DailyDto {
    conversation: Option<ConversationDto>,
    generated_on: Option<String>,
    refreshing: bool,
    error: Option<String>,
    /// The assistant can make picks: false without a key or a prompt, so Refresh is hidden.
    ready: bool,
}

/// For you. A GET starts today's picks if they have not been attempted; Refresh (`force`)
/// starts new ones regardless. Either way the answer is the picks to show now, and a
/// generation in flight ends with an `assistantDaily` event. A GET answers 200 even when
/// the assistant is not ready: the landing page must render, so the reason goes in `error`.
async fn daily<B: Backends>(st: &WebState<B>, force: bool) -> Response<Body> {
    let t = now();
    let Some(arc) = st.assistant.clone() else {
        if force {
            return text(503, NO_KEY);
        }
        return json_body(&DailyDto {
            conversation: None,
            generated_on: None,
            refreshing: false,
            error: Some(NO_KEY.into()),
            ready: false,
        });
    };
    let mut not_ready = None;
    match arc.ensure_daily(&st.db, &st.events, t, force) {
        Ok(_) => {}
        Err(TurnError::NotReady(why)) if !force => not_ready = Some(why.to_string()),
        Err(e) => return turn_error(e),
    }
    let d = match assistant::daily::state(&st.db, t) {
        Ok(d) => d,
        Err(e) => return text(500, format!("{e:#}")),
    };
    let conversation = match &d.shown {
        Some(row) => match build(st, &arc, row.id).await {
            Ok(c) => Some(c),
            Err(r) => return r,
        },
        None => None,
    };
    // Read last, so a generation that ended meanwhile is not reported as still running: its
    // `assistantDaily` event is published after the flag clears, and a client's refetch on
    // it must be able to land after (and win over) this answer.
    let refreshing = arc.daily_running();
    json_body(&DailyDto {
        conversation,
        generated_on: d
            .shown
            .as_ref()
            .map(|r| assistant::daily::local_ymd(r.created_at)),
        refreshing,
        ready: not_ready.is_none(),
        error: not_ready.or(if refreshing { None } else { d.error }),
    })
}

/// The assistant's release search over the web task's backends. Weak: the web state owns
/// the assistant that holds this.
pub struct WebSearch<B: Backends>(pub std::sync::Weak<WebState<B>>);

impl<B: Backends> assistant::search::ReleaseSearch for WebSearch<B> {
    fn search<'a>(
        &'a self,
        q: &'a str,
        now: i64,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = anyhow::Result<Value>> + Send + 'a>>
    {
        Box::pin(async move {
            let st = self
                .0
                .upgrade()
                .ok_or_else(|| anyhow::anyhow!("plab is shutting down"))?;
            let hide =
                crate::filters::load_excludes(st.exclude_file.as_deref(), Some(&st.state_dir)).rule;
            let sources = crate::sources::load(st.sources_file.as_deref());
            assistant::search::search_releases(&st.ctx(), sources.as_ref(), &hide, q, now).await
        })
    }
}

// The Err is a ready response, returned as-is by both callers; boxing it buys nothing.
#[allow(clippy::result_large_err)]
async fn build<B: Backends>(
    st: &WebState<B>,
    a: &Assistant,
    id: i64,
) -> Result<ConversationDto, Response<Body>> {
    let t = now();
    let row: ConversationRow = match st.db.conversation(id) {
        Ok(Some(r)) => r,
        Ok(None) => return Err(not_found()),
        Err(e) => return Err(text(500, format!("{e:#}"))),
    };
    // Read before the messages: a turn that ends in between then shows as still running,
    // and its reply comes with the event, or the app's own look, that follows. The other
    // way round a finished turn would look like one that never got a reply.
    let live = a.running(id);
    let msgs = match st.db.messages(id) {
        Ok(m) => m,
        Err(e) => return Err(text(500, format!("{e:#}"))),
    };
    let mut degraded = vec![];
    let mut turns: Vec<RawTurn> = vec![];
    let mut trace = Trace::default();
    for m in &msgs {
        let Ok(v) = serde_json::from_str::<Value>(&m.content) else {
            continue;
        };
        if m.role == "system" {
            degraded = assistant::degraded_of(&v);
            continue;
        }
        if m.role == "tool" {
            trace.result(&v);
            continue;
        }
        if assistant::is_hidden(&v) || (m.role != "user" && m.role != "assistant") {
            continue;
        }
        if v.get("tool_calls")
            .is_some_and(|c| c.as_array().is_some_and(|a| !a.is_empty()))
        {
            trace.calls(&v);
            continue;
        }
        let content = v.get("content").and_then(Value::as_str).unwrap_or("");
        let mut turn = RawTurn {
            seq: m.seq,
            role: "assistant",
            text: String::new(),
            picks: vec![],
            error: None,
            steps: vec![],
            attached: vec![],
        };
        if m.role == "user" {
            trace.take();
            turn.role = "user";
            turn.text = content.to_string();
            let s = |c: &Value, k: &str| c.get(k).and_then(Value::as_str).map(str::to_owned);
            turn.attached = attached_of(&v)
                .filter_map(|c| {
                    Some(Attached {
                        ref_: s(c, "ref")?,
                        title: s(c, "title")?,
                    })
                })
                .collect();
        } else {
            if let Some(err) = assistant::error_of(&v) {
                turn.error = Some(err.to_string());
            } else if let Some(f) = assistant::parse_final(content) {
                turn.text = f.text;
                turn.picks = f.picks;
            } else {
                continue;
            }
            turn.steps = trace.take();
        }
        turns.push(turn);
    }
    // Resolve every ref once.
    let mut topic_ids: Vec<u64> = vec![];
    let mut scene_ids: Vec<String> = vec![];
    for turn in &turns {
        for p in &turn.picks {
            match pick_target(p) {
                Some(Target::Topic(id)) if !topic_ids.contains(&id) => topic_ids.push(id),
                Some(Target::Scene(id)) if !scene_ids.contains(&id) => scene_ids.push(id),
                _ => {}
            }
        }
    }
    let downloads = super::downloads(st, t).await;
    let searched = searched_hits(&msgs);
    let topics = match resolve_topics(st, &topic_ids, &downloads, &searched, t) {
        Ok(v) => v,
        Err(e) => return Err(text(500, format!("{e:#}"))),
    };
    let mut scenes_unavailable = false;
    let scenes: Vec<SceneDto> = match bounded(a.stash().lib_scenes(&scene_ids)).await {
        Ok(s) => s
            .iter()
            .map(|s| scene_dto(s, st.stash_web_url.as_deref()))
            .collect(),
        Err(e) => {
            tracing::info!(job = "web", "assistant scenes: {e:#}");
            scenes_unavailable = true;
            vec![]
        }
    };
    let known: HashSet<String> = topics
        .iter()
        .map(|t| format!("t:{}", t.topic.id))
        .chain(scenes.iter().map(|s| s.ref_.clone()))
        .collect();
    let turns = turns
        .into_iter()
        .map(|turn| TurnDto {
            seq: turn.seq,
            role: turn.role,
            text: turn.text,
            steps: turn.steps,
            attached: turn.attached,
            picks: turn
                .picks
                .into_iter()
                .filter(|p| {
                    let ok = pick_target(p).is_some() && known.contains(&p.ref_);
                    if !ok {
                        tracing::debug!(
                            job = "web",
                            "assistant pick {} ({}) dropped",
                            p.ref_,
                            p.action
                        );
                    }
                    ok
                })
                .map(|p| PickDto {
                    ref_: p.ref_,
                    action: p.action,
                    reason: p.reason,
                })
                .collect(),
            error: turn.error,
        })
        .collect();
    Ok(ConversationDto {
        id: row.id,
        title: row.title,
        kind: row.kind,
        updated_at: row.updated_at,
        now: t,
        topic_url: crate::site::get().topic_url(),
        degraded,
        scenes_unavailable,
        running: live.is_some(),
        steps: live.unwrap_or_default(),
        turns,
        topics,
        scenes,
    })
}

/// The release a stored hit names (`t:<id>`).
fn release_id(h: &Value) -> Option<u64> {
    h.get("ref")
        .and_then(Value::as_str)
        .and_then(|r| r.strip_prefix("t:"))
        .and_then(|i| i.parse().ok())
}

/// The latest `search_releases` hit for each release in this conversation's stored tool
/// results, or the release as it was when attached to a message, by id. A result that does
/// not parse is skipped.
fn searched_hits(msgs: &[crate::db::MessageRow]) -> HashMap<u64, Value> {
    let mut calls: HashSet<String> = HashSet::new();
    let mut out = HashMap::new();
    for m in msgs {
        let Ok(v) = serde_json::from_str::<Value>(&m.content) else {
            continue;
        };
        if m.role == "assistant" {
            for c in v
                .get("tool_calls")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                if c.pointer("/function/name").and_then(Value::as_str) == Some("search_releases")
                    && let Some(id) = c.get("id").and_then(Value::as_str)
                {
                    calls.insert(id.to_string());
                }
            }
        } else if m.role == "user" {
            for h in attached_of(&v) {
                if let Some(id) = release_id(h) {
                    out.insert(id, h.clone());
                }
            }
        } else if m.role == "tool"
            && v.get("tool_call_id")
                .and_then(Value::as_str)
                .is_some_and(|id| calls.contains(id))
        {
            let Some(result) = v
                .get("content")
                .and_then(Value::as_str)
                .and_then(|c| serde_json::from_str::<Value>(c).ok())
            else {
                continue;
            };
            for h in result
                .get("results")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                if let Some(id) = release_id(h) {
                    out.insert(id, h.clone());
                }
            }
        }
    }
    out
}

/// A stored search hit as the topic it was when found.
fn snapshot(id: u64, h: &Value) -> crate::db::Listed {
    let n = |k: &str| h.get(k).and_then(Value::as_u64).unwrap_or(0);
    crate::db::Listed {
        topic: crate::db::Topic {
            row: crate::tracker::parse::Row {
                id,
                title: h
                    .get("title")
                    .and_then(Value::as_str)
                    .unwrap_or("?")
                    .to_string(),
                forum: 0,
                size: n("size"),
                seeders: n("seeders") as u32,
                leechers: n("leechers") as u32,
                completed: 0,
                added: h.get("published").and_then(Value::as_i64).unwrap_or(0),
            },
            images: None,
            production: None,
        },
        filters: vec![],
        curated_reason: None,
    }
}

/// The picked releases still on a list the assistant advises from, in one pass over those
/// lists, else found by this conversation's own `search_releases`: live while its search
/// hit is, then drawn from the stored result and marked expired. Any other pick does not
/// resolve, and is dropped.
fn resolve_topics<B: Backends>(
    st: &WebState<B>,
    ids: &[u64],
    downloads: &crate::api::Downloads,
    searched: &HashMap<u64, Value>,
    now: i64,
) -> anyhow::Result<Vec<PickedTopic>> {
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let added = st.db.added()?;
    let mut queued: HashSet<u64> = HashSet::new();
    for s in [Section::Video, Section::Indexers] {
        queued.extend(st.db.queued(s)?);
    }
    let externals: HashMap<u64, crate::db::External> = st.db.externals()?;
    let wanted: HashSet<u64> = ids.iter().copied().collect();
    let mut found: HashMap<u64, PickedTopic> = advisable(&st.db)?
        .into_iter()
        .filter(|(l, _)| wanted.contains(&l.topic.row.id))
        .map(|(l, section)| {
            let topic = crate::api::topic(&l, &added, &queued, downloads, &externals);
            (
                topic.id,
                PickedTopic {
                    topic,
                    section: section.as_str(),
                    expired: false,
                },
            )
        })
        .collect();
    for id in ids {
        let Some(h) = searched.get(id).filter(|_| !found.contains_key(id)) else {
            continue;
        };
        let (listed, expired) = match st.db.find(*id, now)? {
            Some((topic, _)) => (
                crate::db::Listed {
                    topic,
                    filters: vec![],
                    curated_reason: None,
                },
                false,
            ),
            None => (snapshot(*id, h), true),
        };
        let mut topic = crate::api::topic(&listed, &added, &queued, downloads, &externals);
        if expired
            && let Some(src) = h
                .get("source")
                .and_then(Value::as_str)
                .filter(|s| *s != "tracker")
        {
            // The external row went with the search hit; the snapshot still names its indexer.
            topic.source = Some(src.to_string());
            topic.kind = "torrent";
        }
        found.insert(
            *id,
            PickedTopic {
                topic,
                section: Section::Video.as_str(),
                expired,
            },
        );
    }
    // In the order the picks first named them.
    Ok(ids.iter().filter_map(|id| found.remove(id)).collect())
}
