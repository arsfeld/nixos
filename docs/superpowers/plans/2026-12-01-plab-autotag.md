# plab Auto-tagging from Sprites Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A daily plab job that embeds Stash sprites on a Modal GPU endpoint, trains per-tag classifiers on the library's own tags, and writes predicted tags plus an `auto-tagged` marker to scenes stash-box never matched.

**Architecture:** `packages/plab/modal/embed.py` is a stateless Modal endpoint (sprite + cells in, 1024-float vector out). Everything else is Rust in `packages/plab/src/autotag/`: a Stash access trait, the endpoint client, pure scene selection, logistic-regression training with a precision-targeted cutoff, and the job, scheduled like `sweep` and runnable as `plab autotag [--dry-run]`.

**Tech Stack:** Rust 2024 (tokio, reqwest, rusqlite, `ndarray` 0.16 new), wiremock for tests; Python on Modal (transformers 4.57, Modal client 1.7.0 via `uvx`); sops; NixOS module on galactica.

**Spec:** `docs/superpowers/specs/2026-12-01-plab-autotag-design.md`

## Global Constraints

- Model `mistralai/mistral-multimodal-embed-1B`, bf16, image processor `size=224`; vectors are 1024 little-endian f32, L2-normalized.
- Clips: consecutive 16-cell chunks, trailing remainder dropped; fewer than 16 cells → one clip of 16 indices spread over them (repeats allowed); clip embeddings averaged, then L2-normalized.
- Training: `C = 0.01`, sklearn's objective (`C·Σ logloss + ½‖w‖²`, intercept unpenalized) on features standardized with training-scene mean/std; 5-fold CV; cutoff grid 0.05 to 0.875 step 0.025; lowest cutoff with CV micro-precision ≥ `0.65`.
- Vocabulary: tags on ≥ 10 training scenes, minus `llm-identified`, `auto-tagged`, `Defaults::skip_tags()`, and tags with `ignore_auto_tag`.
- Training scenes: ≥ 1 vocabulary tag and no `auto-tagged` tag. Fewer than 200 → write nothing.
- Gap scenes: no stash IDs, < 3 vocabulary tags, no `auto-tagged` tag, a stored vector.
- Writes: `tag_ids` = existing ∪ predicted ∪ `auto-tagged`; one `autotag` row per written scene; a scene is tagged once.
- Schedule `AUTOTAG`: daily, offset 05:00 UTC. Embed concurrency 4, request timeout 120 s.
- Config: `PLAB_EMBED_URL`, `PLAB_EMBED_TOKEN_FILE`; either unset → job not scheduled, `plab autotag` errors naming the variable.
- Secrets: `plab-embed-token` (galactica.yaml, 256-bit hex, owner media user); `modal-token-id`, `modal-token-secret` (raider.yaml). Modal secret `plab-embed` holds `PLAB_EMBED_TOKEN`.
- Repo rules: no NSFW terms anywhere (tag names come from Stash at run time only; fixtures use neutral names like `outdoor`, `night`); commit straight to master; conventional commits with scope `galactica`; never print secret values.

## Review Focus

- **A scene whose `thumbs.vtt` has no cells** (generate interrupted): skip it as a missing sprite, never send an empty `cells` list. Test in Task 4 (`vtt_cells` returns empty → `embed_missing` counts a skip, no request).
- **The endpoint answering 200 with a wrong-length or NaN vector** (model swap, bf16 overflow): rejected, counted as an embed failure, nothing stored. Test in Task 4.
- **A tag renamed or deleted in Stash between runs**: training and writes use ids from this run's tag query, never stored names. Test in Task 6 (`job_writes_ids_from_this_run`).
- **Every embed request failing** (Modal down, token rotated): the job returns an error and writes nothing, even though older vectors exist. Test in Task 6.
- **A gap scene with 1-2 tags outside the vocabulary**: those tags are kept on write. Test in Task 6 (`job_keeps_existing_tags`).

---

### Task 1: Database: schema v13, embeddings and autotag records

**Files:**
- Create: `packages/plab/src/db/schema_v13.sql` (the two tables from the spec, `sprite_key` column)
- Create: `packages/plab/src/db/autotag.rs`
- Modify: `packages/plab/src/db/mod.rs` (add `include_str!("schema_v13.sql")` to `MIGRATIONS`, `mod autotag;`)

**Interfaces:**
- Produces (in `db/autotag.rs`):
  - `pub struct StoredEmbedding { pub scene_id: String, pub model: String, pub sprite_key: String, pub vector: Vec<f32> }`
  - `impl Db { pub fn embeddings(&self) -> Result<Vec<StoredEmbedding>>; pub fn put_embedding(&self, e: &StoredEmbedding, now: i64) -> Result<()>; pub fn autotagged(&self) -> Result<HashSet<String>>; pub fn record_autotag(&self, scene_id: &str, tags: &[String], cutoff: f64, cv_precision: f64, now: i64) -> Result<()> }`
  - `put_embedding` upserts by `scene_id`; vectors stored as LE f32 bytes.

- [ ] **Step 1: Write failing tests** in `db/autotag.rs` `#[cfg(test)]`, using the in-memory/temp Db helper the other db tests use:
  - `embedding_round_trips`: put `[0.5, -1.0, 3.25]` → `embeddings()` returns it bit-exact.
  - `put_embedding_replaces`: second put for the same scene with a new `sprite_key` leaves one row with the new key.
  - `record_autotag_lists_scene`: after `record_autotag("7", &["outdoor".into()], 0.4, 0.66, 1)`, `autotagged()` contains `"7"`.
- [ ] **Step 2: Run** `cd packages/plab && cargo test db::autotag` → FAIL (no module).
- [ ] **Step 3: Implement** the SQL file, the migration entry and the four methods (`self.with(|c| …)` as in `db/kv.rs`).
- [ ] **Step 4: Run** `cargo test db::` → PASS (including the existing migration tests).
- [ ] **Step 5: Commit** `feat(galactica): plab stores sprite embeddings and auto-tag records`

### Task 2: Training: logistic regression and precision-targeted cutoff

**Files:**
- Create: `packages/plab/src/autotag/mod.rs` (for now only `pub mod train;`)
- Create: `packages/plab/src/autotag/train.rs`
- Modify: `packages/plab/Cargo.toml` (`ndarray = "0.16"`), `packages/plab/src/main.rs` (`mod autotag;`)

**Interfaces:**
- Produces:
  - `pub const C: f64 = 0.01; pub const TARGET_PRECISION: f64 = 0.65; pub const FOLDS: usize = 5;`
  - `pub struct Model { mean: Array1<f32>, std: Array1<f32>, w: Array2<f32> /* d×k */, b: Array1<f32> /* k */ }` with `pub fn fit(x: ArrayView2<f32>, y: ArrayView2<f32>, c: f64) -> Model` and `pub fn predict(&self, x: ArrayView2<f32>) -> Array2<f32>` (probabilities n×k).
  - `pub struct Trained { pub model: Model, pub cutoff: f32, pub cv_precision: f64, pub cv_recall: f64 }`
  - `pub fn train(x: ArrayView2<f32>, y: ArrayView2<f32>) -> Option<Trained>`: 5-fold CV probabilities (folds by `i % FOLDS`, deterministic), `choose_cutoff`, then `fit` on all rows; `None` when no cutoff meets the target.
  - `pub fn choose_cutoff(y: ArrayView2<f32>, p: ArrayView2<f32>, target: f64) -> Option<(f32, f64, f64)>`: (cutoff, micro-precision, micro-recall), lowest grid value with precision ≥ target (a cutoff that selects nothing does not qualify).

- [ ] **Step 1: Write failing tests** in `train.rs`:
  - `fit_separates_synthetic_data`: 400 rows, 8 dims, 3 tags; tag j positive iff `x[j] > 0` (deterministic pseudo-random x from a simple LCG); `predict` on fresh rows gives ≥ 0.95 accuracy per tag.
  - `standardization_uses_training_rows`: `fit` on rows with column 0 offset by +100; `predict` on the same rows is unchanged in accuracy (≥ 0.95) — would fail without standardizing.
  - `choose_cutoff_lowest_meeting_target`: y/p 4×1 `[1,1,0,0]`/`[0.9,0.6,0.5,0.1]` → target 0.65 gives cutoff `0.125` (precision 0.667, recall 1.0); target 0.7 gives `0.525` (precision 1.0); target 1.01 → `None`.
  - `train_returns_none_when_unlearnable`: y random independent of x → `train` returns `None` or `cv_precision ≥ 0.65` (never a cutoff below target).
- [ ] **Step 2: Run** `cargo test autotag::train` → FAIL.
- [ ] **Step 3: Implement.** `fit` minimizes, for all tags at once, `f(W,b) = (1/n)·Σ logloss(σ(XsW+b), Y) + (λ/2)‖W‖²` with `λ = 1/(C·n)` (same minimizer as sklearn's objective), `Xs` standardized (std floor 1e-6). Solver: Nesterov accelerated gradient with step `1/L`, `L = 0.25·σmax(XsᵀXs/n) + λ` (σmax by 30 power iterations), stop when the max-abs gradient < 1e-5 or after 3000 iterations. Gradient: `Gw = Xsᵀ(P−Y)/n + λW`, `Gb = colmean(P−Y)`.
- [ ] **Step 4: Run** `cargo test autotag::train` → PASS; `cargo clippy --all-targets -- -D warnings` clean.
- [ ] **Step 5: Commit** `feat(galactica): plab logistic regression with a precision-targeted cutoff`

### Task 3: Parity with scikit-learn (one-off, uncommitted data)

**Files:**
- Create: `packages/plab/poc/parity.py` (committed; writes no tag names)
- Modify: `packages/plab/src/autotag/train.rs` (one `#[ignore]` test)

**Interfaces:**
- Consumes: `train::{fit, choose_cutoff, train, C}`.
- `parity.py` (run with `uvx --with scikit-learn --with numpy --with modal python poc/parity.py <out.json>`, tunnel as in the PoC) rebuilds the PoC split (seed 1, 200 test, `video_multi`), and writes `{"x_train","y_train","x_test","y_test","sk": {"precision","recall","cutoff"}}` (labels as 0/1 column indices only), where `sk` is scikit-learn's `LogisticRegression(C=0.01)` after `StandardScaler`, cutoff chosen by the same rule (5-fold `i % 5` folds, grid, target 0.65), scored on the test rows.

- [ ] **Step 1: Write** `parity.py` and the test `parity_with_sklearn` (`#[ignore]`, reads `PLAB_PARITY_JSON`, runs `train` on train rows, scores test rows at its cutoff, prints both, asserts `|precision − sk.precision| ≤ 0.01` and `|recall − sk.recall| ≤ 0.01`).
- [ ] **Step 2: Run** `uvx … python poc/parity.py $SCRATCH/parity.json` then `PLAB_PARITY_JSON=$SCRATCH/parity.json cargo test --release parity_with_sklearn -- --ignored --nocapture` → PASS. If it fails, fix the solver (convergence, standardization, λ) — not the tolerance.
- [ ] **Step 3: Commit** `test(galactica): plab training parity check against scikit-learn` (the JSON stays in the scratchpad).

### Task 4: The embed endpoint, its client and secrets

**Files:**
- Create: `packages/plab/modal/embed.py`
- Create: `just/plab.just`; Modify: `justfile` (`mod plab 'just/plab.just'`)
- Modify: `secrets/sops/galactica.yaml` (`plab-embed-token`), `secrets/sops/raider.yaml` (`modal-token-id`, `modal-token-secret`) via `sops set` with values from `openssl rand -hex 32` and `~/.modal.toml` (never echoed)
- Create: `packages/plab/src/autotag/embed.rs`

**Interfaces:**
- Endpoint: Modal app `plab-embed`, class `Embedder` (L4, `scaledown_window=120`, volume `hf-cache` at `/root/.cache/huggingface`, secret `plab-embed`), `@modal.fastapi_endpoint(method="POST")` method `embed`; body `{"sprite": b64, "cells": [[x,y,w,h],…]}`; `401` unless `Authorization: Bearer` matches `PLAB_EMBED_TOKEN` (`hmac.compare_digest`); `400` on empty cells; answer `{"model": MODEL, "vector": [...]}`. Clip rule per Global Constraints (reuse the PoC's `video_multi` code).
- `just plab::embed-deploy`: exports `MODAL_TOKEN_ID`/`MODAL_TOKEN_SECRET` from raider.yaml via `sops -d --extract`; writes `PLAB_EMBED_TOKEN=<galactica token>` to a `mktemp` 0600 file, `uvx modal==1.7.0 secret create --force plab-embed --from-dotenv <file>`, deletes the file; `uvx modal==1.7.0 deploy packages/plab/modal/embed.py`. Runs inside `nix develop` (sops).
- Rust (`embed.rs`):
  - `pub type Cell = [u32; 4];`
  - `pub fn vtt_cells(vtt: &str) -> Vec<Cell>` (every `#xywh=x,y,w,h`, in order)
  - `pub fn sprite_key(url: &str) -> Option<&str>` (last path segment)
  - `pub struct Embedding { pub model: String, pub vector: Vec<f32> }`
  - `pub trait Embed: Send + Sync { fn embed(&self, sprite: &[u8], cells: &[Cell]) -> impl Future<Output = anyhow::Result<Embedding>> + Send; }`
  - `pub struct Endpoint { http, url: String, token: String }`, `Endpoint::new(url: &str, token: String)`, `impl Embed for Endpoint` (POST JSON, bearer header, 120 s timeout via `crate::http::client(120)`; error on non-2xx, on `vector.len() != 1024`, on any non-finite value).

- [ ] **Step 1: Write failing tests** in `embed.rs`: `vtt_cells_parses_in_order` (two-cue vtt → two cells), `vtt_cells_empty`, `sprite_key_last_segment` (`http://localhost:9999/scene/ab12_sprite.jpg` → `ab12_sprite.jpg`), and wiremock tests `endpoint_sends_bearer_and_cells` (matcher on header and `body_partial_json({"cells": [[0,0,160,90]]})`), `endpoint_rejects_short_vector` (3 floats → Err), `endpoint_rejects_nan` (`null` in vector → Err), `endpoint_401_is_error`.
- [ ] **Step 2: Run** `cargo test autotag::embed` → FAIL; implement; → PASS.
- [ ] **Step 3: Write** `embed.py`, `just/plab.just`; set the three sops secrets; `nix develop -c just plab::embed-deploy`. Expected: deploy prints the endpoint URL `https://<workspace>--plab-embed-embedder-embed.modal.run`; record it for Task 7.
- [ ] **Step 4: Smoke-check the deployed endpoint** from raider: a one-off curl with a real sprite + cells (tunnelled Stash, token from sops in an env var, not argv) returns 1024 floats; the same without the header returns 401.
- [ ] **Step 5: Commit** `feat(galactica): plab sprite embed endpoint on Modal and its client` (includes the secrets files, `just/plab.just`, `justfile`).

### Task 5: Stash access and scene selection

**Files:**
- Create: `packages/plab/src/stash/autotag.rs` (child of `stash`, so it can use `Stash::query`)
- Create: `packages/plab/src/autotag/select.rs`
- Modify: `packages/plab/src/stash/mod.rs` (`mod autotag; pub use autotag::{AutotagStash, TagInfo, TagScene};`)

**Interfaces:**
- `pub struct TagInfo { pub id: String, pub name: String, pub ignore_auto_tag: bool }`
- `pub struct TagScene { pub id: String, pub tag_ids: Vec<String>, pub has_stash_id: bool, pub sprite: Option<String>, pub vtt: Option<String> }` (from `findScenes(filter:{per_page:-1}){scenes{id tags{id} stash_ids{stash_id} paths{sprite vtt}}}`)
- `pub trait AutotagStash: Send + Sync` with: `tags() -> Result<Vec<TagInfo>>`, `tag_scenes() -> Result<Vec<TagScene>>`, `fetch(url: &str) -> Result<Vec<u8>>` (GET with the `ApiKey` header when set), `defaults() -> Result<Defaults>`, `tag_id(name: &str, create: bool) -> Result<Option<String>>`, `set_tags(scene_id: &str, tag_ids: &[String]) -> Result<()>` (via `update_scene` with only `tag_ids`). All `impl Future<…> + Send` as in `StashApi`. `impl AutotagStash for Stash` delegates to the existing methods where they exist.
- `select.rs` (pure):
  - `pub const MARKER: &str = "auto-tagged"; pub const MIN_TAG_SCENES: usize = 10; pub const MIN_TRAINING: usize = 200; pub const GAP_MAX_TAGS: usize = 3;`
  - `pub fn vocabulary(tags: &[TagInfo], scenes: &[TagScene], excluded_names: &HashSet<String>) -> Vec<TagInfo>` — counts only scenes without the marker; sorted by id.
  - `pub fn training<'a>(scenes: &'a [TagScene], vocab: &[TagInfo], marker_id: Option<&str>) -> Vec<&'a TagScene>`
  - `pub fn gaps<'a>(scenes: &'a [TagScene], vocab: &[TagInfo], marker_id: Option<&str>, has_vector: &HashSet<String>) -> Vec<&'a TagScene>`

- [ ] **Step 1: Write failing tests** in `select.rs`: `vocabulary_excludes_markers_skip_tags_and_ignored` (names `llm-identified`, `auto-tagged`, a skip-tag name, and an `ignore_auto_tag` tag each on 10 scenes → none in vocab; `outdoor` on 10 → in), `vocabulary_needs_ten_unmarked_scenes` (9 plain + 1 marked → out), `training_skips_marked_and_untagged`, `gaps_rules` (stash id → no; 3 vocab tags → no; marked → no; no vector → no; 2 vocab tags + non-vocab tags, no stash id, vector → yes). And in `stash/autotag.rs` a wiremock test `tag_scenes_parses_paths_and_stash_ids`.
- [ ] **Step 2: Run** `cargo test autotag::select stash::autotag` → FAIL; implement; → PASS.
- [ ] **Step 3: Commit** `feat(galactica): plab selects auto-tag vocabulary, training and gap scenes`

### Task 6: The job

**Files:**
- Modify: `packages/plab/src/autotag/mod.rs`
- Create: `packages/plab/src/autotag/tests.rs` (fake `AutotagStash` and fake `Embed`)

**Interfaces:**
- Consumes: Tasks 1, 2, 4, 5.
- Produces:
  - `pub struct Report { pub embedded: usize, pub embed_failed: usize, pub skipped: usize, pub training: usize, pub vocab: usize, pub cutoff: Option<f32>, pub cv_precision: Option<f64>, pub cv_recall: Option<f64>, pub tagged: usize, pub tags_written: usize, pub stopped: Option<String> }`
  - `pub async fn run<S: AutotagStash, E: Embed>(stash: &S, embed: &E, db: &Db, dry_run: bool, now: i64) -> anyhow::Result<Report>`
- Flow, per spec "The job": embed missing/stale (`sprite_key` differs, or stored `model` ≠ the model a fresh answer reports: re-embed when any answer this run reports a different model) with `futures::stream::buffer_unordered(4)`; if at least one embed was attempted and none succeeded → `Err`; build vocab (excluded = `LLM_TAG`, `MARKER`, `defaults().skip_tags()`, ignored), training rows (vectors) and labels; `< MIN_TRAINING` → `stopped`; `train` → `None` → `stopped`; predict gaps, tags with p ≥ cutoff not already present; write existing ∪ predicted ∪ marker id (`tag_id(MARKER, !dry_run)`), `record_autotag` with tag names; dry run prints `scene <id>: +<n> tags: <names>` via `tracing::info!` and writes nothing (neither Stash nor `autotag`, but embeddings are stored). One `tracing::info!` summary line with every `Report` field (the jobs page shows it). A per-scene Stash write error is logged and counted in `stopped`-free fashion (continue).

- [ ] **Step 1: Write failing tests** in `autotag/tests.rs` (fake Stash: 210 scenes whose vectors put tag `outdoor` (id `1`) iff vector[0] > 0, tag `night` (id `2`) iff vector[1] > 0; 2 gap scenes without stash ids; fake embed returns a vector derived from the scene's sprite URL):
  - `job_tags_gap_scenes`: both gaps get the right tags plus the marker id; two `autotag` rows.
  - `job_keeps_existing_tags`: a gap with non-vocab tag id `99` still has `99` after the write.
  - `job_dry_run_writes_nothing`: no `set_tags` calls, no `autotag` rows, marker not created.
  - `job_stops_below_min_training`: 150 training scenes → `stopped` is Some, no writes.
  - `job_fails_when_every_embed_fails`: fake embed always errors → `run` is `Err`, no writes.
  - `job_skips_scene_without_cells`: vtt with no `#xywh` → `skipped == 1`, no embed call for it.
  - `job_writes_ids_from_this_run`: tag `outdoor` renamed to `open air` in the fake between runs → second run writes id `1`.
  - `job_reembeds_changed_sprite`: stored `sprite_key` differs → one embed call for that scene.
- [ ] **Step 2: Run** `cargo test autotag::` → FAIL; implement `run`; → PASS; clippy clean.
- [ ] **Step 3: Commit** `feat(galactica): plab auto-tag job`

### Task 7: Scheduling, CLI, config and deployment

**Files:**
- Modify: `packages/plab/src/config.rs` (`embed_url: Option<String>` from `PLAB_EMBED_URL`, `embed_token_file: Option<PathBuf>` from `PLAB_EMBED_TOKEN_FILE`; extend the env test)
- Modify: `packages/plab/src/app.rs` (`pub fn embed_endpoint(cfg: &Config) -> anyhow::Result<Option<Endpoint>>`: `None` when either is unset; reads and trims the token file)
- Modify: `packages/plab/src/jobs.rs` (`pub const AUTOTAG: Schedule = Schedule { period: 24 * 3600, offset: 5 * 3600 };`, `"autotag" => Some(AUTOTAG)` in `schedule`, test that its slot is 05:00)
- Modify: `packages/plab/src/monitor.rs` (`ORDER` gains `"autotag"` after `"sweep"`)
- Modify: `packages/plab/src/main.rs` (`Cmd::Autotag { #[arg(long)] dry_run: bool }`, doc comment "Tag gap scenes from their sprites.")
- Modify: `packages/plab/src/commands.rs` (`pub async fn autotag(cfg, dry_run)`: errors with `PLAB_EMBED_URL is not set` / `PLAB_EMBED_TOKEN_FILE is not set` when absent; non-dry runs go through `jobs::record(&db, "autotag", …)`, dry runs do not; in `Task::Identify`, when `embed_endpoint` is `Some`, register `"autotag"` and spawn `supervise("autotag", … run_periodic(db, "autotag", AUTOTAG, …))`)
- Modify: `modules/hosts/galactica/services/plab/default.nix` (`sops.secrets.plab-embed-token.owner = vars.user;`, exports `PLAB_EMBED_URL="<url from Task 4>"` and `PLAB_EMBED_TOKEN_FILE="''${PLAB_EMBED_TOKEN_FILE:-${secrets.plab-embed-token.path}}"`; header comment gains `Auto-tagging: docs/superpowers/specs/2026-12-01-plab-autotag-design.md`)
- Modify: `CLAUDE.md` (host-local module list unchanged; add one line under galactica's plab mention: the Modal endpoint, `just plab::embed-deploy`, `plab autotag --dry-run`, and that removing a scene's `auto-tagged` tag re-queues it)

- [ ] **Step 1: Write failing tests**: `config` env test covers both variables; `jobs` test `autotag_slot_is_0500`; `commands` test `autotag_requires_embed_url` (cfg without it → error message names `PLAB_EMBED_URL`).
- [ ] **Step 2: Run** `cargo test` → FAIL on the new tests; implement; full `cargo test` and `cargo clippy --all-targets -- -D warnings` → PASS.
- [ ] **Step 3: Build** `nix build .#nixosConfigurations.galactica.config.system.build.toplevel` (after `git add`) → success.
- [ ] **Step 4: Commit** `feat(galactica): schedule plab auto-tagging daily at 05:00 UTC`, push, `nix develop -c just deploy galactica`.
- [ ] **Step 5: Dry run on galactica**: `ssh galactica.bat-boa.ts.net sudo -u media plab autotag --dry-run` (the `plab` on PATH is the module's wrapper, which exports the environment). Expected: the first run embeds ~1,200 scenes, then a summary with CV precision ≥ 0.65 and the list of gap scenes it would tag. Report the summary (counts and metrics, not tag names) to the user and stop: the first real write happens at the next 05:00 slot unless the user says otherwise.
