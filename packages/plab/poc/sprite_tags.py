"""Proof of concept: tag Stash scenes from their sprite sheets, two ways, on Modal.

A sprite is the grid of frames Stash samples across a whole video (Stash's thumbs.vtt
gives each frame's cell), so one image is an overview of the scene. Both approaches are
scored on the same held-out scenes against the tags those scenes already carry,
restricted to the vocabulary (tags on at least `min_count` scenes):

- vlm: Qwen3-VL reads the whole sprite and answers with tags chosen from the vocabulary
  only (enforced by structured output). Zero-shot: it knows tags by name and description.
- clip: Mistral Multimodal Embed ("Clipstral") embeds the sprite's frames three ways
  (below), and a logistic regression per tag, trained on every other tagged scene, turns
  an embedding into tags. Regularization and probability cutoffs (one global, or one per
  tag) are chosen by cross-validation on the training scenes only.
    video16     one 16-frame clip spread over the whole video (the encoder's trained length)
    video_multi the cells cut into consecutive 16-frame clips, clip embeddings averaged
    frames_all  every cell as an image, image embeddings averaged

Stages (default all): `embed` caches Clipstral embeddings for every usable scene under
--cache; `vlm` runs Qwen3-VL on the test scenes; `eval` fits and scores from the caches,
locally, so trying probe settings needs no GPU.

Run from raider, with galactica's Stash tunnelled to 19999 (raider runs a Stash of its own
on 9999):

    ssh -f -N -L 19999:localhost:9999 galactica.bat-boa.ts.net
    uvx --with pillow --with scikit-learn modal run poc/sprite_tags.py

Nothing is written to Stash. Model weights are cached in the Modal volume `hf-cache`.
"""

import base64
import io
import json
import os
import random
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import modal

VLM = "Qwen/Qwen3-VL-8B-Instruct"
CLIP = "mistralai/mistral-multimodal-embed-1B"
FRAMES = 16  # Clipstral's video encoder is trained on 16-frame clips
KINDS = ("video16", "video_multi", "frames_all")

app = modal.App("plab-sprite-tags")
hf_cache = modal.Volume.from_name("hf-cache", create_if_missing=True)

vlm_image = (
    modal.Image.debian_slim(python_version="3.12")
    # vLLM 0.11 breaks on transformers 5 (Qwen2Tokenizer lost all_special_tokens_extended).
    .uv_pip_install("vllm==0.11.0", "transformers==4.57.1", "hf_transfer")
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)
clip_image = (
    modal.Image.debian_slim(python_version="3.12")
    .uv_pip_install(
        "torch", "torchvision", "transformers==4.57.1", "accelerate", "opencv-python-headless", "pillow", "hf_transfer"
    )
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)

PROMPT = """You are tagging a video for a media library. The image is a sprite sheet: a grid \
of frames sampled evenly across the whole video, in reading order (left to right, top to bottom).

Describe what the video shows in one or two sentences, then list the tags from the \
vocabulary below that the frames clearly support, each at most once. Use only exact tag \
names from the vocabulary. Prefer precision: leave a tag out if the frames do not show it.

Vocabulary (name: description):
{vocab}"""


@app.cls(image=vlm_image, gpu="L40S", volumes={"/root/.cache/huggingface": hf_cache}, timeout=3600, scaledown_window=60)
class Tagger:
    @modal.enter()
    def load(self):
        from vllm import LLM

        t = time.time()
        self.llm = LLM(
            model=VLM,
            max_model_len=16384,
            limit_mm_per_prompt={"image": 1, "video": 0},
            enable_prefix_caching=True,  # the vocabulary prompt is shared by every scene
            enforce_eager=True,  # skip CUDA graph capture: faster cold start, fine for a PoC
        )
        self.load_s = time.time() - t

    @modal.method()
    def tag(self, sprites: list[bytes], vocab: list[dict]) -> dict:
        from vllm import SamplingParams

        schema = {
            "type": "object",
            "properties": {
                "description": {"type": "string"},
                "tags": {
                    "type": "array",
                    "items": {"type": "string", "enum": [v["name"] for v in vocab]},
                    "maxItems": 40,  # unbounded, the first run looped on tags until max_tokens
                },
            },
            "required": ["description", "tags"],
        }
        kw = dict(temperature=0, max_tokens=2048, repetition_penalty=1.05)
        try:  # vLLM renamed guided decoding to structured outputs
            from vllm.sampling_params import StructuredOutputsParams

            sp = SamplingParams(**kw, structured_outputs=StructuredOutputsParams(json=schema))
        except ImportError:
            from vllm.sampling_params import GuidedDecodingParams

            sp = SamplingParams(**kw, guided_decoding=GuidedDecodingParams(json=schema))

        text = PROMPT.format(
            vocab="\n".join(
                f"- {v['name']}" + (f": {v['description'][:120]}" if v.get("description") else "") for v in vocab
            )
        )
        convs = [
            [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": text},
                        {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(s).decode()}},
                    ],
                }
            ]
            for s in sprites
        ]
        t = time.time()
        outs = self.llm.chat(convs, sp)
        gen_s = time.time() - t
        results = []
        for o in outs:
            c = o.outputs[0]
            try:
                results.append(json.loads(c.text) | {"finish": c.finish_reason})
            except json.JSONDecodeError:
                results.append({"description": None, "tags": [], "finish": c.finish_reason, "raw": c.text[-400:]})
        return {
            "results": results,
            "load_s": self.load_s,
            "gen_s": gen_s,
            "prompt_tokens": sum(len(o.prompt_token_ids) for o in outs),
            "output_tokens": sum(len(o.outputs[0].token_ids) for o in outs),
        }


@app.cls(
    image=clip_image,
    gpu="L4",
    volumes={"/root/.cache/huggingface": hf_cache},
    timeout=3600,
    scaledown_window=60,
    max_containers=4,
)
class Embedder:
    @modal.enter()
    def load(self):
        import torch
        from transformers import AutoImageProcessor, AutoModel

        t = time.time()
        self.model = AutoModel.from_pretrained(CLIP, trust_remote_code=True, dtype=torch.bfloat16).eval().to("cuda")
        # Sprite cells are ~160 px wide; 224 is the smallest tested size and plenty.
        self.proc = AutoImageProcessor.from_pretrained(CLIP, trust_remote_code=True, size=224)
        self.load_s = time.time() - t

    @modal.method()
    def embed(self, items: list[tuple[bytes, list[tuple[int, int, int, int]]]]) -> dict:
        """Per (sprite, cells): the three embeddings in KINDS."""
        import torch
        from PIL import Image

        def unit(x):
            return x / x.norm()

        t = time.time()
        out = {k: [] for k in KINDS}
        for sprite, cells in items:
            img = Image.open(io.BytesIO(sprite)).convert("RGB")
            frames = [img.crop((x, y, x + w, y + h)) for x, y, w, h in cells]
            px = torch.stack(self.proc(frames)["pixel_values"]).to("cuda", torch.bfloat16)  # (n, 3, H, W)
            n = len(frames)
            spread = px[[round(i * (n - 1) / (FRAMES - 1)) for i in range(FRAMES)]]
            clips = [px[i : i + FRAMES] for i in range(0, n - FRAMES + 1, FRAMES)] or [spread]
            with torch.inference_mode():
                v16 = self.model.get_video_features([spread])[0].float()
                vm = self.model.get_video_features(clips).float().mean(0)
                fa = self.model.get_image_features(list(px)).float().mean(0)
            out["video16"].append(v16.cpu().tolist())
            out["video_multi"].append(unit(vm).cpu().tolist())
            out["frames_all"].append(unit(fa).cpu().tolist())
        return out | {"load_s": self.load_s, "embed_s": time.time() - t}


def gql(url: str, query: str) -> dict:
    req = urllib.request.Request(
        url, data=json.dumps({"query": query}).encode(), headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)["data"]


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()


def score(truths: list[set], preds: list[set]) -> dict:
    tp = sum(len(t & p) for t, p in zip(truths, preds))
    fp = sum(len(p - t) for t, p in zip(truths, preds))
    fn = sum(len(t - p) for t, p in zip(truths, preds))
    pr = tp / (tp + fp) if tp + fp else 0.0
    rc = tp / (tp + fn) if tp + fn else 0.0
    return {
        "precision": round(pr, 3),
        "recall": round(rc, 3),
        "f1": round(2 * pr * rc / (pr + rc) if pr + rc else 0.0, 3),
        "tags_per_scene": round(sum(map(len, preds)) / len(preds), 1),
        "empty": sum(1 for p in preds if not p),
    }


def probe(train_x, Y, test_x, per_tag: bool, C: float):
    """Fit a logistic regression per tag; cutoffs from 5-fold CV probabilities on the training
    scenes, either one for all tags or one per tag (tags with < 20 positives keep the global).
    Returns test probabilities, the cutoff vector and the CV micro-F1."""
    import numpy as np
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import cross_val_predict
    from sklearn.multiclass import OneVsRestClassifier
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    def micro_f1(Y, P):
        tp = (Y & P).sum()
        return 2 * tp / (Y.sum() + P.sum()) if Y.sum() + P.sum() else 0.0

    clf = make_pipeline(StandardScaler(), OneVsRestClassifier(LogisticRegression(C=C, max_iter=3000), n_jobs=-1))
    cv = cross_val_predict(clf, train_x, Y, cv=5, method="predict_proba")
    grid = np.arange(0.05, 0.9, 0.025)
    glob = max(grid, key=lambda c: micro_f1(Y, cv >= c))
    cut = np.full(Y.shape[1], glob)
    if per_tag:
        for j in np.flatnonzero(Y.sum(0) >= 20):
            # Per-tag F1 on its own column; ties go to the higher (more precise) cutoff.
            cut[j] = max(grid[::-1], key=lambda c: micro_f1(Y[:, j], cv[:, j] >= c))
    clf.fit(train_x, Y)
    return clf.predict_proba(test_x), cut, float(micro_f1(Y, cv >= cut))


@app.local_entrypoint()
def main(
    stage: str = "all",
    test: int = 200,
    min_count: int = 10,
    seed: int = 1,
    stash: str = "http://localhost:19999/graphql",
    cache: str = "~/.cache/plab-sprite-tags",
    out: str = "sprite-tags.json",
):
    import numpy as np

    cache = os.path.expanduser(cache)
    os.makedirs(cache, exist_ok=True)
    base = stash.removesuffix("/graphql")
    local = lambda u: base + "/" + u.split("/", 3)[3]  # Stash names files by its own address

    tags = gql(stash, "{ findTags(filter:{per_page:-1}){tags{name description scene_count}} }")["findTags"]["tags"]
    vocab = sorted(
        ({"name": t["name"], "description": t["description"]} for t in tags if t["scene_count"] >= min_count),
        key=lambda v: v["name"].lower(),
    )
    names = sorted(v["name"] for v in vocab)
    scenes = gql(stash, "{ findScenes(filter:{per_page:-1}){scenes{id tags{name} paths{sprite vtt}}} }")[
        "findScenes"
    ]["scenes"]
    for s in scenes:
        s["truth"] = {t["name"] for t in s["tags"]} & set(names)
    usable = sorted(
        (s for s in scenes if s["paths"]["sprite"] and s["paths"]["vtt"] and s["truth"]), key=lambda s: int(s["id"])
    )
    test_ids = {s["id"] for s in random.Random(seed).sample([s for s in usable if len(s["truth"]) >= 3], test)}
    print(f"vocabulary {len(vocab)} tags (>= {min_count} scenes); usable {len(usable)}, test {len(test_ids)}")

    def load(s):
        try:
            sprite = fetch(local(s["paths"]["sprite"]))
            vtt = fetch(local(s["paths"]["vtt"])).decode()
            cells = [tuple(map(int, m)) for m in re.findall(r"#xywh=(\d+),(\d+),(\d+),(\d+)", vtt)]
            return s["id"], sprite, cells
        except Exception as e:  # a missing sprite or vtt drops the scene, it does not stop the run
            print(f"skip scene {s['id']}: {e}")
            return None

    emb_path = os.path.join(cache, "clip.npz")
    vlm_path = os.path.join(cache, f"vlm-{seed}-{test}.json")
    if stage in ("all", "embed", "vlm"):
        todo = usable if stage != "vlm" else [s for s in usable if s["id"] in test_ids]
        t = time.time()
        with ThreadPoolExecutor(16) as ex:
            loaded = [r for r in ex.map(load, todo) if r]
        print(f"fetched {len(loaded)} sprites in {time.time() - t:.0f}s")

        vlm_call = None
        if stage in ("all", "vlm"):
            rows = [r for r in loaded if r[0] in test_ids]
            vlm_call = (Tagger().tag.spawn([r[1] for r in rows], vocab), [r[0] for r in rows])
        if stage in ("all", "embed"):
            t = time.time()
            chunks = [loaded[i : i + 50] for i in range(0, len(loaded), 50)]
            embs = list(Embedder().embed.map([[(r[1], r[2]) for r in c] for c in chunks]))
            np.savez(
                emb_path,
                ids=np.array([r[0] for r in loaded]),
                **{k: np.array([v for e in embs for v in e[k]], dtype=np.float32) for k in KINDS},
            )
            print(
                f"embedded {len(loaded)} scenes: wall {time.time() - t:.0f}s, "
                f"gpu {sum(e['embed_s'] for e in embs):.0f}s over {len(embs)} calls"
            )
        if vlm_call:
            res = vlm_call[0].get()
            res["ids"] = vlm_call[1]
            with open(vlm_path, "w") as f:
                json.dump(res, f)
            print(f"vlm: load {res['load_s']:.0f}s, generate {res['gen_s']:.0f}s for {len(res['ids'])} scenes")

    if stage not in ("all", "eval"):
        return
    truth = {s["id"]: s["truth"] for s in usable}
    report, detail = {"vocab": len(vocab)}, {}

    if os.path.exists(vlm_path):
        v = json.load(open(vlm_path))
        ids = v["ids"]
        preds = [set(r.get("tags") or []) for r in v["results"]]
        report["vlm"] = {
            **score([truth[i] for i in ids], preds),
            "unparsed": sum(r.get("description") is None for r in v["results"]),
            "truncated": sum(r.get("finish") == "length" for r in v["results"]),
            "gen_s": round(v["gen_s"], 1),
            "prompt_tokens": v["prompt_tokens"],
            "output_tokens": v["output_tokens"],
        }
        detail["vlm"] = dict(zip(ids, preds))
        detail["vlm_raw"] = {i: r for i, r in zip(ids, v["results"]) if r.get("description") is None}

    e = np.load(emb_path)
    ids = list(e["ids"])
    te = [i for i, x in enumerate(ids) if x in test_ids]
    tr = [i for i, x in enumerate(ids) if x not in test_ids]
    Y = np.array([[n in truth[ids[i]] for n in names] for i in tr], dtype=int)
    keep = np.flatnonzero(Y.sum(0) >= 5)  # a tag needs examples to be learned at all
    Y, tagnames = Y[:, keep], [names[j] for j in keep]
    feats = {k: e[k] for k in KINDS} | {"multi+frames": np.hstack([e["video_multi"], e["frames_all"]])}
    test_truth = [truth[ids[i]] for i in te]
    for fname, X in feats.items():
        # Choose C and cutoff mode on the training scenes' CV score; the test set only scores.
        fits = [(probe(X[tr], Y, X[te], per_tag, C), per_tag, C) for C in (0.02, 0.1) for per_tag in (False, True)]
        (prob, cut, cvf1), per_tag, C = max(fits, key=lambda f: f[0][2])
        preds = [{tagnames[j] for j in np.flatnonzero(r >= cut)} for r in prob]
        report[f"clip_{fname}"] = {
            **score(test_truth, preds),
            "cv_f1": round(cvf1, 3),
            "C": C,
            "per_tag_cutoffs": per_tag,
            "all_settings_cv_f1": {f"C={c} per_tag={p}": round(f[2], 3) for f, p, c in fits},
        }
        detail[f"clip_{fname}"] = dict(zip([ids[i] for i in te], preds))
        print(f"{fname}: test f1 {report[f'clip_{fname}']['f1']} (cv {cvf1:.3f}, C={C}, per_tag={per_tag})")
    report["tags_trained"] = len(tagnames)

    test_order = [ids[i] for i in te]
    scenes_out = [
        {"id": i, "truth": sorted(truth[i])}
        | {k: sorted(d[i]) for k, d in detail.items() if k != "vlm_raw" and i in d}
        | ({"vlm_raw": detail["vlm_raw"][i]} if i in detail.get("vlm_raw", {}) else {})
        for i in test_order
    ]
    with open(out, "w") as f:
        json.dump({"summary": report, "scenes": scenes_out}, f, indent=2)
    print(json.dumps(report, indent=2))
    print(f"per-scene detail in {out}")
