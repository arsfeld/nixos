"""plab's sprite embed endpoint on Modal: a Stash sprite sheet in, one embedding out.

POST {"sprite": <base64 JPEG>, "cells": [[x, y, w, h], ...]} with
`Authorization: Bearer <PLAB_EMBED_TOKEN>`; the answer is {"model": MODEL, "vector": [1024 floats]}.

The vector is Mistral Multimodal Embed's `video_multi` embedding, as proven in
`poc/sprite_tags.py`: the cells, in order, cut into consecutive 16-frame clips (a remainder
under 16 is dropped; fewer than 16 cells make one clip of 16 indices spread over them,
repeats allowed), each clip embedded as a video, the clip embeddings averaged and
L2-normalized. The token comes from the Modal secret `plab-embed`. Deploy with
`just plab::embed-deploy`.

The endpoint's URL is not in this (public) repository: its label is `plab-embed-<suffix>`
with a random suffix from `PLAB_EMBED_LABEL` (sops `plab-embed-label` in raider.yaml), so
nobody can call it, and keep a GPU container warm, without being told the URL. The bearer
token still guards it; the label only keeps unauthenticated calls from reaching it at all.
"""

from __future__ import annotations  # the FastAPI annotations below resolve only in the container

import base64
import binascii
import hmac
import io
import os
import re
from typing import Annotated

import modal

MODEL = "mistralai/mistral-multimodal-embed-1B"
FRAMES = 16  # the video encoder is trained on 16-frame clips

# Read where `modal deploy` runs (the recipe exports it) and in the container (it is in the
# `plab-embed` secret too). A subdomain is `<workspace>--<label>`, at most 63 characters, so
# the suffix is capped at 40 hex chars.
_suffix = os.environ.get("PLAB_EMBED_LABEL", "")
if not re.fullmatch(r"[0-9a-f]{20,40}", _suffix):
    raise RuntimeError("PLAB_EMBED_LABEL must be 20 to 40 lowercase hex chars")
LABEL = f"plab-embed-{_suffix}"

app = modal.App("plab-embed")
hf_cache = modal.Volume.from_name("hf-cache", create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.12")
    .uv_pip_install(
        "torch",
        "torchvision",
        "transformers==4.57.1",
        "accelerate",
        "opencv-python-headless",
        "pillow",
        "hf_transfer",
        "fastapi[standard]",
    )
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)

with image.imports():  # FastAPI exists only in the image, not where `modal deploy` runs
    from fastapi import Header, HTTPException


@app.cls(
    image=image,
    gpu="L4",
    volumes={"/root/.cache/huggingface": hf_cache},
    secrets=[modal.Secret.from_name("plab-embed")],
    scaledown_window=120,
    # The token check runs inside the GPU container, so cap the scale-out an unauthenticated
    # caller could cause; plab's few in-flight requests queue (~1.3 s each when warm).
    max_containers=1,
)
class Embedder:
    @modal.enter()
    def load(self):
        import torch
        from transformers import AutoImageProcessor, AutoModel

        self.model = AutoModel.from_pretrained(MODEL, trust_remote_code=True, dtype=torch.bfloat16).eval().to("cuda")
        # Sprite cells are ~160 px wide; 224 is the smallest tested size and plenty.
        self.proc = AutoImageProcessor.from_pretrained(MODEL, trust_remote_code=True, size=224)
        # Fail closed: a missing or short token would make the bearer check trivially passable.
        self.token = os.environ.get("PLAB_EMBED_TOKEN", "").encode()
        if len(self.token) < 32:
            raise RuntimeError("PLAB_EMBED_TOKEN is missing or shorter than 32 chars")

    @modal.fastapi_endpoint(method="POST", label=LABEL)
    def embed(self, body: dict, authorization: Annotated[str | None, Header()] = None):
        import torch
        from PIL import Image

        scheme, _, given = (authorization or "").partition(" ")
        if (
            scheme != "Bearer"
            or not given
            or len(self.token) < 32
            or not hmac.compare_digest(given.encode(), self.token)
        ):
            raise HTTPException(status_code=401, detail="unauthorized")

        cells = body.get("cells") or []
        if not cells:
            raise HTTPException(status_code=400, detail="no cells")
        try:
            sprite = base64.b64decode(body["sprite"], validate=True)
            img = Image.open(io.BytesIO(sprite)).convert("RGB")
            frames = [img.crop((x, y, x + w, y + h)) for x, y, w, h in cells]
        except (KeyError, TypeError, ValueError, binascii.Error, OSError) as e:
            raise HTTPException(status_code=400, detail=f"bad sprite or cells: {type(e).__name__}")

        px = torch.stack(self.proc(frames)["pixel_values"]).to("cuda", torch.bfloat16)  # (n, 3, H, W)
        n = len(frames)
        clips = [px[i : i + FRAMES] for i in range(0, n - FRAMES + 1, FRAMES)]
        if not clips:
            clips = [px[[round(i * (n - 1) / (FRAMES - 1)) for i in range(FRAMES)]]]
        with torch.inference_mode():
            vm = self.model.get_video_features(clips).float().mean(0)
        return {"model": MODEL, "vector": (vm / vm.norm()).cpu().tolist()}
