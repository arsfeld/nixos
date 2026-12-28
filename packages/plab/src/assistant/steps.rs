//! What a turn's tool calls did, as the app shows it: live while the turn runs, and read
//! back from the stored rounds afterwards.

use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Source {
    pub title: String,
    pub url: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Step {
    pub tool: String,
    /// What it searched for; None for a tool that takes no query.
    pub query: Option<String>,
    pub done: bool,
    /// How many results it returned; None while it runs, and for a web search's prose.
    pub count: Option<usize>,
    pub error: Option<String>,
    /// The pages a web search read.
    pub sources: Vec<Source>,
}

impl Step {
    /// A call just made, from its `tool_calls` entry.
    pub fn started(call: &Value) -> Step {
        let field = |p: &str| call.pointer(p).and_then(Value::as_str);
        Step {
            tool: field("/function/name").unwrap_or("").to_string(),
            query: field("/function/arguments")
                .and_then(|a| serde_json::from_str::<Value>(a).ok())
                .and_then(|a| a.get("q").and_then(Value::as_str).map(str::to_owned)),
            done: false,
            count: None,
            error: None,
            sources: vec![],
        }
    }

    /// Record what the tool returned (the JSON string the model is sent).
    pub fn finish(&mut self, result: &str) {
        self.done = true;
        let v: Value = serde_json::from_str(result).unwrap_or(Value::Null);
        self.error = v.get("error").and_then(Value::as_str).map(str::to_owned);
        self.count = v
            .as_array()
            .or_else(|| v.get("results").and_then(Value::as_array))
            .map(Vec::len);
        self.sources = v
            .get("sources")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|s| {
                let url = s.get("url").and_then(Value::as_str)?;
                Some(Source {
                    title: s
                        .get("title")
                        .and_then(Value::as_str)
                        .unwrap_or(url)
                        .to_string(),
                    url: url.to_string(),
                })
            })
            .collect();
    }
}

/// Collects a turn's steps from its stored messages, in order.
#[derive(Default)]
pub struct Trace {
    steps: Vec<Step>,
    ids: Vec<Option<String>>,
}

impl Trace {
    /// An assistant message: its tool calls, if it has any.
    pub fn calls(&mut self, msg: &Value) {
        for c in msg
            .get("tool_calls")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            self.steps.push(Step::started(c));
            self.ids
                .push(c.get("id").and_then(Value::as_str).map(str::to_owned));
        }
    }

    /// A tool message. Providers may reuse an id in a later round: the newest open call wins.
    pub fn result(&mut self, msg: &Value) {
        let id = msg.get("tool_call_id").and_then(Value::as_str);
        let at = (0..self.steps.len())
            .rev()
            .find(|&i| !self.steps[i].done && id.is_some() && self.ids[i].as_deref() == id);
        if let Some(i) = at {
            self.steps[i].finish(msg.get("content").and_then(Value::as_str).unwrap_or(""));
        }
    }

    /// The steps so far, leaving none: the turn they belong to has ended.
    pub fn take(&mut self) -> Vec<Step> {
        self.ids.clear();
        std::mem::take(&mut self.steps)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn call(id: &str, name: &str, args: &str) -> Value {
        json!({"id": id, "function": {"name": name, "arguments": args}})
    }

    #[test]
    fn a_result_fills_its_step() {
        let mut s = Step::started(&call("c", "search_lists", r#"{"q":"alpha"}"#));
        assert_eq!((s.query.as_deref(), s.done), (Some("alpha"), false));
        s.finish(r#"[{"ref":"t:1"},{"ref":"t:2"}]"#);
        assert_eq!((s.count, s.done), (Some(2), true));
        s.finish(r#"{"results":[{"ref":"t:1"}],"errors":["x"]}"#);
        assert_eq!((s.count, s.error.clone()), (Some(1), None));
        s.finish(r#"{"error":"down"}"#);
        assert_eq!((s.count, s.error.as_deref()), (None, Some("down")));
        s.finish(r#"{"findings":"f","sources":[{"title":null,"url":"https://a.example"}]}"#);
        assert_eq!(s.sources[0].title, "https://a.example");
    }

    #[test]
    fn a_trace_pairs_results_with_calls_and_survives_a_reused_id() {
        let mut t = Trace::default();
        let round = |n: usize| {
            json!(
                (0..n)
                    .map(|i| json!({"ref": format!("t:{i}")}))
                    .collect::<Vec<_>>()
            )
            .to_string()
        };
        t.calls(&json!({"tool_calls": [call("a", "search_lists", "{}"), call("b", "web_search", "{}")]}));
        t.result(&json!({"tool_call_id": "b", "content": "{\"findings\":\"\",\"sources\":[]}"}));
        t.result(&json!({"tool_call_id": "a", "content": round(1)}));
        t.calls(&json!({"tool_calls": [call("a", "search_lists", "{}")]}));
        t.result(&json!({"tool_call_id": "a", "content": round(3)}));
        let steps = t.take();
        assert_eq!(
            steps.iter().map(|s| s.count).collect::<Vec<_>>(),
            vec![Some(1), None, Some(3)]
        );
        assert!(t.take().is_empty());
    }
}
