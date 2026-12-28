//! The plab assistant: the daily picks on For you (made lazily, once per local day) and
//! chat over OpenRouter, with read-only tools (a web search among them). Every conversation is stored (`conversation`/`message` in state.db).
//! Design: docs/superpowers/specs/2026-11-03-plab-assistant-design.md

pub mod context;
pub mod daily;
pub mod search;
pub mod steps;
pub mod tools;
pub mod websearch;

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use anyhow::Context as _;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::db::Db;
use crate::events::{Event, Events};
use crate::llm::OpenRouter;
use crate::stash::Stash;

/// Rounds of tool calls in one turn. The request after the last one refuses tools and asks
/// for the answer, so a model that keeps searching still replies with what it found.
pub const MAX_ROUNDS: usize = 8;
const CLOSING: &str = "You cannot call any more tools. Answer now from what you already have, in the JSON format the instructions describe, and say plainly what you could not find.";
pub const RECOMMEND_ASK: &str = "Based on my recent views, recommend up to 5 scenes to watch and up to 5 releases to stream or download.";
const REASK: &str = "Reply with only the JSON object the instructions describe.";
const TITLE_CHARS: usize = 60;

/// How a final answer is shaped. Format, not content: it lives here, not in the secret.
/// How to read the profile's votes, voted-down and skipped lists. The prompt itself is the user's (the
/// `plab-site` secret), so this travels with the code that produces those fields.
pub const TASTE_NOTES: &str = "Terms under \"voted_down\" in the profile come from the user's explicit -1 votes: do not recommend on them, and say so if asked. Terms under \"skipped\" appeared only in scenes the user abandoned within seconds, never in one they watched or voted on: a very weak hint, at most a tie-breaker. Never call skipped terms dislikes or downvotes, and never leave out a pick because of one. +1 and -1 on recent views are the user's explicit votes and weigh more than plays.";

const FINAL_FORMAT: &str = r#"When you answer, reply with only a JSON object:
{"text": "<your answer>", "picks": [{"ref": "<ref>", "action": "watch" | "stream" | "download", "reason": "<one line>"}]}
Use only refs given in CANDIDATES or returned by a tool. "watch" is for s: refs; "stream" and "download" are for t: refs. picks may be empty."#;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Recommend,
    Chat,
}

impl Kind {
    pub fn as_str(self) -> &'static str {
        match self {
            Kind::Recommend => "recommend",
            Kind::Chat => "chat",
        }
    }
}

#[derive(Debug)]
pub enum TurnError {
    NotReady(&'static str),
    NotFound,
    Busy,
    Failed(anyhow::Error),
}

impl std::fmt::Display for TurnError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            TurnError::NotReady(why) => f.write_str(why),
            TurnError::NotFound => f.write_str("no such conversation"),
            TurnError::Busy => f.write_str("a reply is already being written"),
            TurnError::Failed(e) => write!(f, "{e:#}"),
        }
    }
}

impl From<anyhow::Error> for TurnError {
    fn from(e: anyhow::Error) -> Self {
        TurnError::Failed(e)
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Pick {
    #[serde(rename = "ref")]
    pub ref_: String,
    pub action: String,
    #[serde(default)]
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Final {
    pub text: String,
    #[serde(default)]
    pub picks: Vec<Pick>,
}

pub fn parse_final(content: &str) -> Option<Final> {
    let s = content.trim();
    let s = s
        .strip_prefix("```json")
        .or_else(|| s.strip_prefix("```"))
        .unwrap_or(s);
    let s = s.strip_suffix("```").unwrap_or(s).trim();
    let v: Value = serde_json::from_str(s).ok()?;
    if !v.is_object() {
        return None;
    }
    serde_json::from_value(v).ok()
}

pub fn is_hidden(msg: &Value) -> bool {
    msg.get("plab_hidden").and_then(Value::as_bool) == Some(true)
}

pub fn error_of(msg: &Value) -> Option<&str> {
    msg.get("plab_error").and_then(Value::as_str)
}

pub fn degraded_of(msg: &Value) -> Vec<String> {
    msg.get("plab_degraded")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default()
}

fn title(kind: Kind, text: Option<&str>, now: i64) -> String {
    match kind {
        Kind::Recommend => format!("Recommendations · {}", daily::local_ymd(now)),
        Kind::Chat => text
            .unwrap_or("")
            .trim()
            .chars()
            .take(TITLE_CHARS)
            .collect(),
    }
}

/// What the user attached to a message, and the page they sent it from (`plab_context`).
pub fn context_of(msg: &Value) -> Option<&Value> {
    msg.get("plab_context").filter(|c| c.is_object())
}

/// The stored message as the model is sent it: plab's own keys removed, and a user
/// message's context written after its text.
fn wire(mut msg: Value) -> Value {
    if let Some(c) = context_of(&msg) {
        let text = msg.get("content").and_then(Value::as_str).unwrap_or("");
        let content = format!(
            "{text}\n\nCONTEXT (added by plab, not typed by the user: the page they are on, and the items \"this\" or \"these\" refer to, whose refs you may pick): {c}"
        );
        msg["content"] = json!(content);
    }
    if let Some(o) = msg.as_object_mut() {
        o.retain(|k, _| !k.starts_with("plab_"));
    }
    msg
}

fn call_ids(msg: &Value) -> Option<Vec<Option<&str>>> {
    let calls = msg.get("tool_calls")?.as_array()?;
    (!calls.is_empty()).then(|| {
        calls
            .iter()
            .map(|c| c.get("id").and_then(Value::as_str))
            .collect()
    })
}

/// Keep only complete tool rounds: an assistant `tool_calls` message survives only when
/// the tool messages right after it answer every one of its call ids, and a tool message
/// survives only inside such a round. Rounds are stored atomically, so this is a backstop
/// for a history written before that was true; the provider rejects any other shape, and
/// would reject every later turn of the conversation with it.
fn complete_rounds(msgs: Vec<Value>) -> Vec<Value> {
    let is_tool = |m: &Value| m.get("role").and_then(Value::as_str) == Some("tool");
    let mut out = vec![];
    let mut i = 0;
    while i < msgs.len() {
        let Some(ids) = call_ids(&msgs[i]) else {
            if !is_tool(&msgs[i]) {
                out.push(msgs[i].clone());
            }
            i += 1;
            continue;
        };
        let end = (i + 1..msgs.len())
            .find(|&j| !is_tool(&msgs[j]))
            .unwrap_or(msgs.len());
        let answered: HashSet<&str> = msgs[i + 1..end]
            .iter()
            .filter_map(|m| m.get("tool_call_id").and_then(Value::as_str))
            .collect();
        if ids
            .iter()
            .all(|id| id.is_some_and(|id| answered.contains(id)))
        {
            out.extend_from_slice(&msgs[i..end]);
        } else {
            tracing::info!(
                job = "assistant",
                "dropping an unanswered tool round from the history"
            );
        }
        i = end;
    }
    out
}

/// The conversations being answered, each with the steps its turn has taken so far.
type Live = Arc<Mutex<HashMap<i64, Vec<steps::Step>>>>;

/// Holds a conversation while a turn runs on it. Dropping it, however the turn ended (a
/// panic included), frees the conversation and then says so, in that order, so a client
/// refetching on the event sees the turn done.
pub struct TurnGuard {
    live: Live,
    id: i64,
    /// Where progress is published; None holds the conversation silently.
    events: Option<Events>,
}

impl TurnGuard {
    /// Change the turn's steps and publish them all: a client that missed an event is
    /// right again at the next one.
    fn steps<R>(&self, f: impl FnOnce(&mut Vec<steps::Step>) -> R) -> R {
        let mut live = self.live.lock().unwrap_or_else(|e| e.into_inner());
        let v = live.entry(self.id).or_default();
        let r = f(v);
        if let Some(e) = &self.events {
            e.publish(Event::AssistantTurn {
                id: self.id,
                running: true,
                steps: v.clone(),
            });
        }
        r
    }
}

impl Drop for TurnGuard {
    fn drop(&mut self) {
        self.live
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&self.id);
        if let Some(e) = &self.events {
            e.publish(Event::AssistantTurn {
                id: self.id,
                running: false,
                steps: vec![],
            });
        }
    }
}

/// When a daily generation's task ends, however it ends (a panic included), clears
/// `daily_running` and then publishes `Event::AssistantDaily`, in that order.
struct DailyGuard<'a> {
    running: &'a AtomicBool,
    events: crate::events::Events,
}

impl Drop for DailyGuard<'_> {
    fn drop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        self.events.publish(crate::events::Event::AssistantDaily);
    }
}

pub struct Assistant {
    llm: OpenRouter,
    stash: Stash,
    model: String,
    prompt: String,
    live: Live,
    daily_running: AtomicBool,
    /// The local day a daily generation was last started: a backstop for when its failure
    /// could not be stored either, which would otherwise read as "not attempted today".
    last_attempt: Mutex<Option<String>>,
    hide: crate::filters::HideRule,
    /// plab-sources, read per gather for its noise words, as the web reads it per request.
    sources_file: Option<std::path::PathBuf>,
    /// The tracker and Prowlarr search, set once the web task that owns it exists.
    search: OnceLock<Arc<dyn search::ReleaseSearch>>,
}

impl Assistant {
    pub fn new(llm: OpenRouter, stash: Stash, model: String, prompt: String) -> Assistant {
        Assistant {
            llm,
            stash,
            model,
            prompt,
            live: Live::default(),
            daily_running: AtomicBool::new(false),
            last_attempt: Mutex::new(None),
            hide: crate::filters::HideRule::default(),
            sources_file: None,
            search: OnceLock::new(),
        }
    }

    /// The exclude file's hide rule, applied to the Stash scenes the model sees.
    pub fn with_hide(mut self, hide: crate::filters::HideRule) -> Assistant {
        self.hide = hide;
        self
    }

    /// plab-sources: its noise words are left out when releases are matched to downloads.
    pub fn with_sources(mut self, path: Option<std::path::PathBuf>) -> Assistant {
        self.sources_file = path;
        self
    }

    /// The search `search_releases` runs; a second call is ignored. A setter on `&self`
    /// because the search needs the web state that already owns this assistant.
    pub fn set_search(&self, s: Arc<dyn search::ReleaseSearch>) {
        let _ = self.search.set(s);
    }

    pub fn stash(&self) -> &Stash {
        &self.stash
    }

    pub fn ready(&self) -> Result<(), TurnError> {
        if self.prompt.trim().is_empty() {
            return Err(TurnError::NotReady(
                "the assistant prompt is not set in plab-site",
            ));
        }
        Ok(())
    }

    pub fn lock(&self, conversation: i64) -> Result<TurnGuard, TurnError> {
        let mut live = self.live.lock().unwrap_or_else(|e| e.into_inner());
        if live.contains_key(&conversation) {
            return Err(TurnError::Busy);
        }
        live.insert(conversation, vec![]);
        Ok(TurnGuard {
            live: Arc::clone(&self.live),
            id: conversation,
            events: None,
        })
    }

    /// The steps of the turn running on a conversation; None when none is.
    pub fn running(&self, conversation: i64) -> Option<Vec<steps::Step>> {
        self.live
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&conversation)
            .cloned()
    }

    /// A daily picks generation is running.
    pub fn daily_running(&self) -> bool {
        self.daily_running.load(Ordering::SeqCst)
    }

    /// Start today's picks on their own task, unless today has been attempted (`force`
    /// skips that check) or a generation is running. Ok(true): one was started. While one
    /// runs, a visit is Ok(false) and a forced start is Busy. When the task ends, the flag is
    /// cleared and `Event::AssistantDaily` published, in that order, so a client refetching
    /// on the event sees it done.
    pub fn ensure_daily(
        self: &Arc<Self>,
        db: &Db,
        events: &crate::events::Events,
        now: i64,
        force: bool,
    ) -> Result<bool, TurnError> {
        self.ready()?;
        if self
            .daily_running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return if force {
                Err(TurnError::Busy)
            } else {
                Ok(false)
            };
        }
        let today = daily::local_ymd(now);
        let mut last = self.last_attempt.lock().unwrap_or_else(|e| e.into_inner());
        let attempted = match daily::state(db, now) {
            Ok(d) => d.attempted_today || last.as_deref() == Some(today.as_str()),
            Err(e) => {
                self.daily_running.store(false, Ordering::SeqCst);
                return Err(e.into());
            }
        };
        if attempted && !force {
            self.daily_running.store(false, Ordering::SeqCst);
            return Ok(false);
        }
        *last = Some(today);
        drop(last);
        let (a, db, events) = (Arc::clone(self), db.clone(), events.clone());
        tokio::spawn(async move {
            let done = DailyGuard {
                running: &a.daily_running,
                events,
            };
            if let Err(e) = a.start(&db, Kind::Recommend, None, now).await {
                // Failed without storing an answer: store the failure as today's
                // attempt anyway, or every refetch on the guard's event would start another.
                tracing::info!(job = "assistant", "daily picks: {e}");
                let why = e.to_string();
                let stored = db
                    .create_conversation(
                        &title(Kind::Recommend, None, now),
                        Kind::Recommend.as_str(),
                        now,
                    )
                    .and_then(|id| {
                        let msg = json!({"role": "assistant", "content": "", "plab_error": why});
                        db.append_message(id, "assistant", &msg.to_string(), now)
                    });
                if let Err(e) = stored {
                    tracing::warn!(job = "assistant", "daily picks: storing the failure: {e:#}");
                }
            }
            match daily::prune(&db, now) {
                Ok(0) => {}
                Ok(n) => tracing::info!(job = "assistant", "pruned {n} unread daily picks"),
                Err(e) => tracing::warn!(job = "assistant", "pruning daily picks: {e:#}"),
            }
            drop(done);
        });
        Ok(true)
    }

    /// plab-sources' noise words, read afresh: none when the file is missing or bad.
    fn noise(&self) -> Vec<String> {
        crate::sources::load(self.sources_file.as_deref())
            .map(|s| s.noise)
            .unwrap_or_default()
    }

    /// Create a conversation and run its first turn to the end.
    pub async fn start(
        &self,
        db: &Db,
        kind: Kind,
        text: Option<&str>,
        now: i64,
    ) -> Result<i64, TurnError> {
        let id = self.create(db, kind, text, now).await?;
        self.turn(db, id, Some(text.unwrap_or(RECOMMEND_ASK)), now)
            .await?;
        Ok(id)
    }

    /// Create a conversation with its system message and no turn yet.
    pub async fn create(
        &self,
        db: &Db,
        kind: Kind,
        text: Option<&str>,
        now: i64,
    ) -> Result<i64, TurnError> {
        self.ready()?;
        let noise = self.noise();
        let ctx = context::gather(db, &self.stash, &self.hide, &noise, now).await?;
        let mut content = format!(
            "{}\n\nPROFILE:\n{}\n\nCANDIDATES:\n{}",
            self.prompt,
            serde_json::to_string(&ctx.profile).context("profile")?,
            serde_json::to_string(&ctx.candidates).context("candidates")?,
        );
        content.push_str("\n\n");
        content.push_str(TASTE_NOTES);
        if !ctx.degraded.is_empty() {
            content.push_str("\n\nStash could not be reached: the profile has only plab's stream log, and there are no watch candidates.");
        }
        content.push_str("\n\n");
        content.push_str(FINAL_FORMAT);
        let id = db.create_conversation(&title(kind, text, now), kind.as_str(), now)?;
        let system = json!({"role": "system", "content": content, "plab_degraded": ctx.degraded});
        db.append_message(id, "system", &system.to_string(), now)?;
        Ok(id)
    }

    fn store(&self, db: &Db, id: i64, msg: &Value, now: i64) -> anyhow::Result<()> {
        let role = msg
            .get("role")
            .and_then(Value::as_str)
            .unwrap_or("assistant");
        db.append_message(id, role, &msg.to_string(), now)?;
        Ok(())
    }

    fn fail(&self, db: &Db, id: i64, why: &str, now: i64) -> Result<(), TurnError> {
        tracing::info!(job = "assistant", "conversation {id}: {why}");
        self.store(
            db,
            id,
            &json!({"role": "assistant", "content": "", "plab_error": why}),
            now,
        )?;
        Ok(())
    }

    /// The stored history as the model is sent it: errors and incomplete tool rounds
    /// dropped, plab keys stripped.
    fn history(&self, db: &Db, id: i64) -> anyhow::Result<Vec<Value>> {
        let mut out = vec![];
        for m in db.messages(id)? {
            let v: Value = serde_json::from_str(&m.content).context("stored message")?;
            if error_of(&v).is_none() {
                out.push(wire(v));
            }
        }
        Ok(complete_rounds(out))
    }

    /// Run a turn to the end; `text` None retries the last one.
    pub async fn turn(
        &self,
        db: &Db,
        id: i64,
        text: Option<&str>,
        now: i64,
    ) -> Result<(), TurnError> {
        let guard = self.open(db, id, text, None, now)?;
        self.answer(db, &guard, now).await
    }

    /// Store the user's message and answer it on a task of its own, publishing each step:
    /// a turn takes from seconds to minutes, longer than Cloudflare holds a request.
    pub fn launch(
        self: &Arc<Self>,
        db: &Db,
        events: &Events,
        id: i64,
        text: Option<&str>,
        context: Option<Value>,
        now: i64,
    ) -> Result<(), TurnError> {
        let mut guard = self.open(db, id, text, context, now)?;
        guard.events = Some(events.clone());
        let (a, db) = (Arc::clone(self), db.clone());
        tokio::spawn(async move {
            if let Err(e) = a.answer(&db, &guard, now).await {
                // Best effort: without it the app offers Retry, for want of any reply.
                if let Err(e) = a.fail(&db, id, &e.to_string(), now) {
                    tracing::warn!(job = "assistant", "conversation {id}: {e}");
                }
            }
        });
        Ok(())
    }

    /// Take the conversation and store the turn's user message, or for a retry (`text`
    /// None) drop what the last turn left after its own.
    fn open(
        &self,
        db: &Db,
        id: i64,
        text: Option<&str>,
        context: Option<Value>,
        now: i64,
    ) -> Result<TurnGuard, TurnError> {
        self.ready()?;
        let guard = self.lock(id)?;
        if db.conversation(id)?.is_none() {
            return Err(TurnError::NotFound);
        }
        match text {
            Some(t) => {
                let mut msg = json!({"role": "user", "content": t});
                if let Some(c) = context {
                    msg["plab_context"] = c;
                }
                self.store(db, id, &msg, now)?;
            }
            None => {
                let msgs = db.messages(id)?;
                let Some(user) = msgs.iter().rev().find(|m| {
                    m.role == "user"
                        && serde_json::from_str::<Value>(&m.content).is_ok_and(|v| !is_hidden(&v))
                }) else {
                    return Err(TurnError::NotFound);
                };
                db.delete_messages_from(id, user.seq + 1)?;
            }
        }
        Ok(guard)
    }

    /// The model's rounds, from the stored user message to a stored answer or error.
    async fn answer(&self, db: &Db, guard: &TurnGuard, now: i64) -> Result<(), TurnError> {
        let id = guard.id;
        let noise = self.noise();
        let mut reasked = false;
        let mut rounds = 0;
        loop {
            let closing = rounds == MAX_ROUNDS;
            let mut messages = self.history(db, id)?;
            if closing {
                // Sent, never stored: a later question may use tools again.
                messages.push(json!({"role": "user", "content": CLOSING}));
            }
            let mut body = json!({"model": self.model, "messages": messages, "tools": tools::definitions(self.search.get().is_some())});
            if closing {
                body["tool_choice"] = json!("none");
            }
            let reply = match self.llm.chat(&body).await {
                Ok(r) => r,
                Err(e) => return self.fail(db, id, &format!("OpenRouter: {e:#}"), now),
            };
            let Some(msg) = reply.pointer("/choices/0/message").cloned() else {
                return self.fail(db, id, "OpenRouter: no message in the reply", now);
            };
            let calls = msg
                .get("tool_calls")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            if closing && !calls.is_empty() {
                return self.fail(
                    db,
                    id,
                    &format!("the assistant used its {MAX_ROUNDS} rounds without answering"),
                    now,
                );
            }
            if !calls.is_empty() {
                rounds += 1;
                // The call and its results are stored together or not at all: a round
                // stored half-way is a history the provider rejects from then on.
                let mut round = vec![("assistant", msg.to_string())];
                // Together, not in turn: a release or web search takes many seconds.
                let first = guard.steps(|v| {
                    v.extend(calls.iter().map(steps::Step::started));
                    v.len() - calls.len()
                });
                let noise = &noise;
                let results =
                    futures::future::join_all(calls.iter().enumerate().map(|(i, c)| async move {
                        let result = self.run_tool(db, noise, c, now).await;
                        guard.steps(|v| v[first + i].finish(&result));
                        result
                    }))
                    .await;
                for (c, result) in calls.iter().zip(results) {
                    let call_id = c.get("id").cloned().unwrap_or(Value::Null);
                    round.push((
                        "tool",
                        json!({"role": "tool", "tool_call_id": call_id, "content": result})
                            .to_string(),
                    ));
                }
                db.append_messages(id, &round, now)?;
                continue;
            }
            let content = msg.get("content").and_then(Value::as_str).unwrap_or("");
            if parse_final(content).is_some() {
                self.store(
                    db,
                    id,
                    &json!({"role": "assistant", "content": content}),
                    now,
                )?;
                return Ok(());
            }
            if reasked {
                return self.fail(db, id, "the reply was not the JSON answer, twice", now);
            }
            reasked = true;
            self.store(
                db,
                id,
                &json!({"role": "assistant", "content": content, "plab_hidden": true}),
                now,
            )?;
            self.store(
                db,
                id,
                &json!({"role": "user", "content": REASK, "plab_hidden": true}),
                now,
            )?;
        }
    }

    async fn run_tool(&self, db: &Db, noise: &[String], call: &Value, now: i64) -> String {
        let field = |p: &str| call.pointer(p).and_then(Value::as_str);
        tools::run(
            &tools::Tools {
                stash: &self.stash,
                db,
                hide: &self.hide,
                noise,
                search: self.search.get().map(|s| &**s),
                llm: &self.llm,
                model: &self.model,
            },
            field("/function/name").unwrap_or(""),
            field("/function/arguments").unwrap_or("{}"),
            now,
        )
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    use wiremock::matchers::{body_string_contains, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn reply(message: Value) -> ResponseTemplate {
        ResponseTemplate::new(200).set_body_json(json!({"choices": [{"message": message}]}))
    }

    fn final_reply(text: &str, picks: Value) -> ResponseTemplate {
        reply(
            json!({"role": "assistant", "content": json!({"text": text, "picks": picks}).to_string()}),
        )
    }

    fn tool_call(name: &str, args: &str) -> ResponseTemplate {
        reply(json!({"role": "assistant", "content": null, "tool_calls": [
            {"id": "c1", "type": "function", "function": {"name": name, "arguments": args}}
        ]}))
    }

    /// OpenRouter and Stash on one mock server; Stash answers every query with no scenes.
    async fn fixture() -> (MockServer, Assistant, Db) {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/graphql"))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({"data": {"findScenes": {"scenes": []}}})),
            )
            .mount(&server)
            .await;
        let llm = OpenRouter::new(&server.uri(), "k".into(), "p".into(), "j".into());
        let stash = Stash::new(&format!("{}/graphql", server.uri()), None);
        let a = Assistant::new(llm, stash, "m".into(), "Be helpful.".into());
        (server, a, Db::open_in_memory().unwrap())
    }

    /// The bodies of every chat request the mock received.
    async fn sent(server: &MockServer) -> Vec<String> {
        server
            .received_requests()
            .await
            .unwrap()
            .into_iter()
            .filter(|r| r.url.path() == crate::llm::CHAT_PATH)
            .map(|r| String::from_utf8(r.body).unwrap())
            .collect()
    }

    const NOON: i64 = 20_000 * 86_400 + 43_200;

    async fn next_daily(rx: &mut tokio::sync::broadcast::Receiver<crate::events::Event>) {
        while rx.recv().await.unwrap() != crate::events::Event::AssistantDaily {}
    }

    #[tokio::test]
    async fn the_daily_starts_once_per_day_unless_forced() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply(
                "ok",
                json!([{"ref": "t:1", "action": "download", "reason": "r"}]),
            ))
            .expect(2)
            .mount(&server)
            .await;
        let a = std::sync::Arc::new(a);
        let events = crate::events::Events::default();
        let mut rx = events.subscribe();
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON, false),
            Ok(true)
        ));
        assert!(a.daily_running());
        // A second visit while it runs starts nothing; a forced one is refused.
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON, false),
            Ok(false)
        ));
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON, true),
            Err(TurnError::Busy)
        ));
        next_daily(&mut rx).await;
        assert!(!a.daily_running());
        let d = daily::state(&db, NOON).unwrap();
        assert!(d.attempted_today && d.shown.is_some());
        // Today is done: a visit starts nothing, Refresh starts another.
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON + 60, false),
            Ok(false)
        ));
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON + 60, true),
            Ok(true)
        ));
        next_daily(&mut rx).await;
        assert_eq!(db.conversations_of_kind("recommend").unwrap().len(), 2);
    }

    #[tokio::test]
    async fn a_failed_daily_is_kept_and_not_retried_today() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(ResponseTemplate::new(500))
            .expect(1)
            .mount(&server)
            .await;
        let a = std::sync::Arc::new(a);
        let events = crate::events::Events::default();
        let mut rx = events.subscribe();
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON, false),
            Ok(true)
        ));
        next_daily(&mut rx).await;
        let d = daily::state(&db, NOON).unwrap();
        assert!(d.attempted_today && d.shown.is_none());
        assert!(d.error.unwrap().contains("OpenRouter"));
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON, false),
            Ok(false)
        ));
        // Had the failure not been stored either, the in-memory backstop still holds.
        for row in db.conversations_of_kind("recommend").unwrap() {
            db.delete_conversation(row.id).unwrap();
        }
        assert!(!daily::state(&db, NOON).unwrap().attempted_today);
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON, false),
            Ok(false)
        ));
    }

    #[test]
    fn the_daily_needs_a_prompt() {
        let llm = OpenRouter::new("http://x", "k".into(), "p".into(), "j".into());
        let a = std::sync::Arc::new(Assistant::new(
            llm,
            Stash::new("http://x", None),
            "m".into(),
            " ".into(),
        ));
        let db = Db::open_in_memory().unwrap();
        let events = crate::events::Events::default();
        assert!(matches!(
            a.ensure_daily(&db, &events, NOON, false),
            Err(TurnError::NotReady(_))
        ));
    }

    fn roles(db: &Db, id: i64) -> Vec<String> {
        db.messages(id)
            .unwrap()
            .into_iter()
            .map(|m| m.role)
            .collect()
    }

    fn last(db: &Db, id: i64) -> Value {
        serde_json::from_str(&db.messages(id).unwrap().last().unwrap().content).unwrap()
    }

    #[tokio::test]
    async fn a_tool_round_then_an_answer() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .and(body_string_contains("tool_call_id"))
            .respond_with(final_reply(
                "Try these.",
                json!([{"ref": "t:1", "action": "download", "reason": "r"}]),
            ))
            .with_priority(1)
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(tool_call("search_lists", r#"{"q":"alpha"}"#))
            .with_priority(2)
            .mount(&server)
            .await;
        let id = a
            .start(&db, Kind::Recommend, None, 86400 + 43_200)
            .await
            .unwrap();
        assert_eq!(
            roles(&db, id),
            vec!["system", "user", "assistant", "tool", "assistant"]
        );
        assert!(sent(&server).await.iter().all(|b| !b.contains("plab_")));
        let f = parse_final(last(&db, id)["content"].as_str().unwrap()).unwrap();
        assert_eq!(f.text, "Try these.");
        assert_eq!(f.picks[0].ref_, "t:1");
        let c = db.conversation(id).unwrap().unwrap();
        assert_eq!(
            (c.kind.as_str(), c.title.as_str()),
            ("recommend", "Recommendations · 1970-01-02")
        );
    }

    /// Covers the tool path only: a fresh profile has no views, so `gather` never queries
    /// Stash for candidates and the scenes reach the model through `find_stash_scenes`.
    #[tokio::test]
    async fn hidden_scenes_never_reach_the_model() {
        let server = MockServer::start().await;
        let scenes = json!({"data": {"findScenes": {"scenes": [
            {"id": "1", "title": "Pear Scene", "tags": [{"id": "t1", "name": "Pear"}],
             "performers": [{"id": "p1", "name": "Ann", "gender": "FEMALE"}], "play_count": 0},
            {"id": "2", "title": "Fig Scene", "tags": [{"id": "t2", "name": "Fig"}],
             "performers": [{"id": "p1", "name": "Ann", "gender": "FEMALE"}], "play_count": 0}
        ]}}});
        Mock::given(path("/graphql"))
            .respond_with(ResponseTemplate::new(200).set_body_json(scenes))
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(tool_call("find_stash_scenes", r#"{"q":"scene"}"#))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply("ok", json!([])))
            .mount(&server)
            .await;
        let llm = OpenRouter::new(&server.uri(), "k".into(), "p".into(), "j".into());
        let stash = Stash::new(&format!("{}/graphql", server.uri()), None);
        let rule = crate::filters::HideRule {
            hide: vec!["pear".into()],
            ..Default::default()
        };
        let a = Assistant::new(llm, stash, "m".into(), "x".into()).with_hide(rule);
        let db = Db::open_in_memory().unwrap();
        a.start(&db, Kind::Chat, Some("hi"), 0).await.unwrap();
        let all = sent(&server).await.join("\n");
        assert!(all.contains("Fig Scene"));
        assert!(!all.contains("Pear Scene"));
    }

    #[tokio::test]
    async fn voted_down_scenes_never_reach_the_model_and_the_prompt_explains_votes() {
        let server = MockServer::start().await;
        let scenes = json!({"data": {"findScenes": {"scenes": [
            {"id": "1", "title": "Pear Scene", "play_count": 0},
            {"id": "2", "title": "Fig Scene", "play_count": 0}
        ]}}});
        Mock::given(path("/graphql"))
            .respond_with(ResponseTemplate::new(200).set_body_json(scenes))
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(tool_call("find_stash_scenes", r#"{"q":"scene"}"#))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply("ok", json!([])))
            .mount(&server)
            .await;
        let llm = OpenRouter::new(&server.uri(), "k".into(), "p".into(), "j".into());
        let stash = Stash::new(&format!("{}/graphql", server.uri()), None);
        let a = Assistant::new(llm, stash, "m".into(), "x".into());
        let db = Db::open_in_memory().unwrap();
        db.vote_set("1", -1, 0).unwrap();
        a.start(&db, Kind::Chat, Some("hi"), 0).await.unwrap();
        let msgs = db.messages(1).unwrap();
        // The search result leaves it out; the profile still names it as voted down.
        let tool = &msgs.iter().find(|m| m.role == "tool").unwrap().content;
        assert!(tool.contains("Fig Scene"));
        assert!(!tool.contains("Pear Scene"));
        let system = &msgs[0].content;
        assert!(system.contains("Pear Scene · -1"));
        assert!(system.contains(&serde_json::to_string(TASTE_NOTES).unwrap()[1..20]));
        assert!(system.contains("voted_down"));
    }

    struct FakeSearch(std::sync::Mutex<Vec<String>>);

    impl search::ReleaseSearch for FakeSearch {
        fn search<'a>(
            &'a self,
            q: &'a str,
            _now: i64,
        ) -> std::pin::Pin<Box<dyn std::future::Future<Output = anyhow::Result<Value>> + Send + 'a>>
        {
            self.0.lock().unwrap().push(q.to_string());
            Box::pin(async { Ok(json!({"results": [{"ref": "t:9", "title": "X"}]})) })
        }
    }

    /// The tool names the first chat request offered.
    async fn offered(server: &MockServer) -> Vec<String> {
        let first: Value = serde_json::from_str(&sent(server).await[0]).unwrap();
        first["tools"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t["function"]["name"].as_str().unwrap().to_string())
            .collect()
    }

    async fn search_then_answer(server: &MockServer) {
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(tool_call("search_releases", r#"{"q":"alpha"}"#))
            .up_to_n_times(1)
            .mount(server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply("ok", json!([])))
            .mount(server)
            .await;
    }

    fn tool_result(db: &Db, id: i64) -> String {
        let m = db
            .messages(id)
            .unwrap()
            .into_iter()
            .find(|m| m.role == "tool")
            .unwrap();
        let v: Value = serde_json::from_str(&m.content).unwrap();
        v["content"].as_str().unwrap().to_string()
    }

    #[tokio::test]
    async fn search_tool_offered_and_result_stored() {
        let (server, a, db) = fixture().await;
        search_then_answer(&server).await;
        let fake = Arc::new(FakeSearch(std::sync::Mutex::new(vec![])));
        a.set_search(fake.clone());
        let id = a
            .start(&db, Kind::Chat, Some("find alpha"), 0)
            .await
            .unwrap();
        assert!(
            offered(&server)
                .await
                .contains(&"search_releases".to_string())
        );
        assert_eq!(*fake.0.lock().unwrap(), vec!["alpha".to_string()]);
        let stored: Value = serde_json::from_str(&tool_result(&db, id)).unwrap();
        assert_eq!(stored, json!({"results": [{"ref": "t:9", "title": "X"}]}));
        assert_eq!(roles(&db, id).last().unwrap(), "assistant");
    }

    #[tokio::test]
    async fn search_tool_absent_without_handle() {
        let (server, a, db) = fixture().await;
        search_then_answer(&server).await;
        let id = a
            .start(&db, Kind::Chat, Some("find alpha"), 0)
            .await
            .unwrap();
        assert!(
            !offered(&server)
                .await
                .contains(&"search_releases".to_string())
        );
        assert!(tool_result(&db, id).contains("search is not available"));
        assert!(parse_final(last(&db, id)["content"].as_str().unwrap()).is_some());
    }

    #[tokio::test]
    async fn the_last_request_refuses_tools_and_gets_the_answer() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .and(body_string_contains(r#""tool_choice":"none""#))
            .and(body_string_contains(CLOSING))
            .respond_with(final_reply("Only part one.", json!([])))
            .expect(1)
            .with_priority(1)
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(tool_call("recent_views", "{}"))
            .expect(MAX_ROUNDS as u64)
            .mount(&server)
            .await;
        let id = a.start(&db, Kind::Chat, Some("hello"), 0).await.unwrap();
        let answer = last(&db, id);
        assert_eq!(error_of(&answer), None);
        assert!(
            answer["content"]
                .as_str()
                .unwrap()
                .contains("Only part one.")
        );
        // The closing instruction is not part of the conversation.
        assert!(
            db.messages(id)
                .unwrap()
                .iter()
                .all(|m| !m.content.contains(CLOSING))
        );
    }

    #[tokio::test]
    async fn tool_calls_past_the_cap_store_an_error() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(tool_call("recent_views", "{}"))
            .expect(MAX_ROUNDS as u64 + 1)
            .mount(&server)
            .await;
        let id = a.start(&db, Kind::Chat, Some("hello"), 0).await.unwrap();
        assert!(error_of(&last(&db, id)).unwrap().contains("rounds"));
    }

    /// The web search's own completion, answered with `r`; the conversation's go on as
    /// `search_then_answer` has them, but for the tool called.
    async fn web_search_turn(r: ResponseTemplate) -> (MockServer, Value, Value) {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .and(body_string_contains("openrouter:web_search"))
            .respond_with(r)
            .expect(1)
            .with_priority(1)
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(tool_call("web_search", r#"{"q":"alpha part 2"}"#))
            .up_to_n_times(1)
            .with_priority(2)
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply("ok", json!([])))
            .mount(&server)
            .await;
        let id = a
            .start(&db, Kind::Chat, Some("find alpha"), 0)
            .await
            .unwrap();
        let result = serde_json::from_str(&tool_result(&db, id)).unwrap();
        (server, result, last(&db, id))
    }

    #[tokio::test]
    async fn a_launched_turn_publishes_its_steps_then_its_end() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(tool_call("search_lists", r#"{"q":"alpha"}"#))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply("ok", json!([])))
            .mount(&server)
            .await;
        let a = Arc::new(a);
        let events = Events::default();
        let mut rx = events.subscribe();
        let id = a.create(&db, Kind::Chat, Some("hi"), 0).await.unwrap();
        let context = json!({"page": "Library", "attached": [{"ref": "s:4", "title": "Alpha"}]});
        a.launch(&db, &events, id, Some("hi"), Some(context), 0)
            .unwrap();
        // It is held at once, before the task has run.
        assert!(a.running(id).is_some());
        assert!(matches!(a.lock(id), Err(TurnError::Busy)));
        let mut seen = vec![];
        loop {
            let Event::AssistantTurn { running, steps, .. } = rx.recv().await.unwrap() else {
                continue;
            };
            if !running {
                break;
            }
            seen.push(steps);
        }
        assert_eq!(seen.len(), 2);
        assert_eq!((seen[0][0].done, seen[1][0].done), (false, true));
        assert_eq!(seen[1][0].query.as_deref(), Some("alpha"));
        assert_eq!(seen[1][0].count, Some(0));
        assert!(a.running(id).is_none());
        assert_eq!(error_of(&last(&db, id)), None);
        // The model reads the context after the user's words; plab's key never leaves.
        let bodies = sent(&server).await;
        assert!(bodies[0].contains("CONTEXT (added by plab") && bodies[0].contains("s:4"));
        assert!(!bodies[0].contains("plab_context"));
    }

    #[tokio::test]
    async fn web_search_returns_findings_and_sources() {
        let cite = |u: &str| json!({"type": "url_citation", "url_citation": {"url": u, "title": "T", "content": "long excerpt"}});
        let (server, result, _) = web_search_turn(reply(json!({
            "role": "assistant", "content": "Part 2 is Beta.",
            "annotations": [cite("https://a.example"), cite("https://a.example"), cite("https://b.example")],
        })))
        .await;
        assert!(offered(&server).await.contains(&"web_search".to_string()));
        assert_eq!(
            result,
            json!({"findings": "Part 2 is Beta.", "sources": [
                {"title": "T", "url": "https://a.example"},
                {"title": "T", "url": "https://b.example"},
            ]})
        );
        let bodies = sent(&server).await;
        let search = bodies
            .iter()
            .find(|b| b.contains("openrouter:web_search"))
            .unwrap();
        assert!(search.contains("alpha part 2"));
        // Only the query leaves for the search, not the profile.
        assert!(!search.contains("PROFILE"));
    }

    #[tokio::test]
    async fn a_failed_web_search_is_told_to_the_model() {
        let (_server, result, answer) = web_search_turn(ResponseTemplate::new(500)).await;
        assert!(result["error"].as_str().unwrap().contains("Web search"));
        assert_eq!(error_of(&answer), None);
    }

    #[tokio::test]
    async fn a_slow_web_search_times_out() {
        let slow = reply(json!({"role": "assistant", "content": "late"}))
            .set_delay(std::time::Duration::from_secs(3));
        let (_server, result, _) = web_search_turn(slow).await;
        assert!(result["error"].as_str().unwrap().contains("no answer in"));
    }

    #[tokio::test]
    async fn a_malformed_answer_is_re_asked_once() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(reply(json!({"role": "assistant", "content": "not json"})))
            .expect(2)
            .mount(&server)
            .await;
        let id = a.start(&db, Kind::Chat, Some("hello"), 0).await.unwrap();
        let msgs: Vec<Value> = db
            .messages(id)
            .unwrap()
            .iter()
            .map(|m| serde_json::from_str(&m.content).unwrap())
            .collect();
        assert!(msgs.iter().any(is_hidden));
        assert!(error_of(msgs.last().unwrap()).is_some());
        // The re-ask resends the hidden messages, without plab's own keys.
        let bodies = sent(&server).await;
        assert_eq!(bodies.len(), 2);
        assert!(bodies[1].contains(REASK));
        assert!(bodies.iter().all(|b| !b.contains("plab_")), "{bodies:?}");
    }

    #[tokio::test]
    async fn an_unanswered_tool_round_is_not_sent() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply("ok", json!([])))
            .mount(&server)
            .await;
        let id = db.create_conversation("t", "chat", 0).unwrap();
        for m in [
            json!({"role": "system", "content": "s", "plab_degraded": []}),
            json!({"role": "user", "content": "first"}),
            // A turn cancelled between storing the call and storing its result.
            json!({"role": "assistant", "content": null, "tool_calls": [
                {"id": "dangling", "type": "function", "function": {"name": "recent_views", "arguments": "{}"}}
            ]}),
            json!({"role": "tool", "tool_call_id": "orphan", "content": "[]"}),
        ] {
            db.append_message(id, m["role"].as_str().unwrap(), &m.to_string(), 0)
                .unwrap();
        }
        a.turn(&db, id, Some("again"), 1).await.unwrap();
        assert!(error_of(&last(&db, id)).is_none());
        let body = sent(&server).await.pop().unwrap();
        assert!(
            !body.contains("dangling") && !body.contains("orphan"),
            "{body}"
        );
        assert!(body.contains("first") && body.contains("again"));
        assert!(!body.contains("plab_"), "{body}");
    }

    #[test]
    fn complete_rounds_keep_answered_calls() {
        let call = |ids: &[&str]| json!({"role": "assistant", "tool_calls": ids.iter().map(|i| json!({"id": i})).collect::<Vec<_>>()});
        let result = |id: &str| json!({"role": "tool", "tool_call_id": id});
        let user = json!({"role": "user", "content": "u"});
        let full = vec![
            user.clone(),
            call(&["a", "b"]),
            result("b"),
            result("a"),
            user.clone(),
        ];
        assert_eq!(complete_rounds(full.clone()), full);
        let partial = vec![user.clone(), call(&["a", "b"]), result("a"), user.clone()];
        assert_eq!(complete_rounds(partial), vec![user.clone(), user.clone()]);
    }

    #[tokio::test]
    async fn retry_replaces_the_error() {
        let (server, a, db) = fixture().await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(ResponseTemplate::new(500))
            .up_to_n_times(1)
            .with_priority(1)
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply("ok", json!([])))
            .with_priority(2)
            .mount(&server)
            .await;
        let id = a.start(&db, Kind::Chat, Some("hello"), 0).await.unwrap();
        assert!(error_of(&last(&db, id)).is_some());
        a.turn(&db, id, None, 1).await.unwrap();
        assert_eq!(roles(&db, id), vec!["system", "user", "assistant"]);
        assert!(error_of(&last(&db, id)).is_none());
    }

    #[tokio::test]
    async fn stash_down_is_degraded_not_fatal() {
        let server = MockServer::start().await;
        Mock::given(path("/graphql"))
            .respond_with(ResponseTemplate::new(500))
            .mount(&server)
            .await;
        Mock::given(path(crate::llm::CHAT_PATH))
            .respond_with(final_reply("ok", json!([])))
            .mount(&server)
            .await;
        let llm = OpenRouter::new(&server.uri(), "k".into(), "p".into(), "j".into());
        let a = Assistant::new(
            llm,
            Stash::new(&format!("{}/graphql", server.uri()), None),
            "m".into(),
            "x".into(),
        );
        let db = Db::open_in_memory().unwrap();
        let id = a.start(&db, Kind::Chat, Some("hi"), 0).await.unwrap();
        let system: Value = serde_json::from_str(&db.messages(id).unwrap()[0].content).unwrap();
        assert_eq!(degraded_of(&system), vec!["stash"]);
        let bodies = sent(&server).await;
        assert!(
            !bodies.is_empty() && bodies.iter().all(|b| !b.contains("plab_")),
            "{bodies:?}"
        );
    }

    #[tokio::test]
    async fn busy_and_missing() {
        let (_server, a, db) = fixture().await;
        let id = db.create_conversation("t", "chat", 0).unwrap();
        let _g = a.lock(id).unwrap();
        assert!(matches!(
            a.turn(&db, id, Some("x"), 0).await,
            Err(TurnError::Busy)
        ));
        assert!(matches!(
            a.turn(&db, 999, Some("x"), 0).await,
            Err(TurnError::NotFound)
        ));
    }

    #[test]
    fn not_ready_without_a_prompt() {
        let llm = OpenRouter::new("http://x", "k".into(), "p".into(), "j".into());
        let a = Assistant::new(llm, Stash::new("http://x", None), "m".into(), "  ".into());
        assert!(matches!(a.ready(), Err(TurnError::NotReady(_))));
    }

    #[test]
    fn parse_final_tolerates_a_fence() {
        let f = parse_final("```json\n{\"text\": \"hi\"}\n```").unwrap();
        assert_eq!(f.text, "hi");
        assert!(f.picks.is_empty());
        assert!(parse_final("[1]").is_none());
    }

    #[test]
    fn chat_titles_are_truncated() {
        assert_eq!(
            title(Kind::Chat, Some(&"x".repeat(80)), 0).chars().count(),
            60
        );
    }
}
