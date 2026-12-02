"""Measurement: are sharper frames than Stash's ~160 px sprite cells worth it for auto-tagging?

Embeds 16 frames per scene, taken from the video file itself (evenly spaced, first and
last 5% skipped, short side 448 px, extracted with ffmpeg outside this script), with the
same Clipstral model the sprite PoC (`sprite_tags.py`) uses, two ways:

    frames_video  the 16 frames as one clip through the video encoder
    frames_image  the mean of the 16 frames' image embeddings

both at the processor's default size (448, aspect ratio kept), L2-normalized. The result
is cached next to the sprite embeddings as frames.npz, with the same scene ids, and
`frames_eval.py` compares them with the sprite baseline.

    uvx --with modal --with numpy modal run poc/frames_embed.py --frames <dir of <id>/NN.jpg>

A separate Modal app (`plab-frames-poc`); nothing is written to Stash or to the
production embed app.
"""

import io
import os
import time

import modal

CLIP = "mistralai/mistral-multimodal-embed-1B"
FRAMES = 16
KINDS = ("frames_video", "frames_image")

app = modal.App("plab-frames-poc")
hf_cache = modal.Volume.from_name("hf-cache", create_if_missing=True)
clip_image = (
    modal.Image.debian_slim(python_version="3.12")
    .uv_pip_install(
        "torch", "torchvision", "transformers==4.57.1", "accelerate", "opencv-python-headless", "pillow", "hf_transfer"
    )
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)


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
        self.proc = AutoImageProcessor.from_pretrained(CLIP, trust_remote_code=True)  # default size
        self.load_s = time.time() - t

    @modal.method()
    def embed(self, items: list[list[bytes]]) -> dict:
        """Per scene (its 16 JPEG frames): the embeddings in KINDS."""
        import torch
        from PIL import Image

        def unit(x):
            return x / x.norm()

        t = time.time()
        out = {k: [] for k in KINDS}
        shape = None
        for jpegs in items:
            frames = [Image.open(io.BytesIO(b)).convert("RGB") for b in jpegs]
            # Frames of one video share a size, so the processed frames stack into a clip.
            px = torch.stack(self.proc(frames)["pixel_values"]).to("cuda", torch.bfloat16)  # (16, 3, H, W)
            shape = tuple(px.shape)
            with torch.inference_mode():
                fv = self.model.get_video_features([px])[0].float()
                fi = self.model.get_image_features(list(px)).float().mean(0)
            out["frames_video"].append(unit(fv).cpu().tolist())
            out["frames_image"].append(unit(fi).cpu().tolist())
        return out | {"load_s": self.load_s, "embed_s": time.time() - t, "shape": shape}


@app.local_entrypoint()
def main(frames: str, cache: str = "~/.cache/plab-sprite-tags", chunk: int = 25, limit: int = 0):
    import numpy as np

    cache = os.path.expanduser(cache)
    base_ids = list(np.load(os.path.join(cache, "clip.npz"))["ids"])
    rows = []
    for sid in base_ids:
        paths = [os.path.join(frames, str(sid), f"{i:02d}.jpg") for i in range(FRAMES)]
        if all(os.path.exists(p) and os.path.getsize(p) for p in paths):
            rows.append((sid, [open(p, "rb").read() for p in paths]))
        else:
            print(f"skip scene {sid}: missing frames")
    if limit:
        rows = rows[:limit]
    print(f"{len(rows)} of {len(base_ids)} scenes have all {FRAMES} frames")

    t = time.time()
    chunks = [rows[i : i + chunk] for i in range(0, len(rows), chunk)]
    embs = list(Embedder().embed.map([[r[1] for r in c] for c in chunks]))
    path = os.path.join(cache, "frames.npz" if not limit else "frames-test.npz")
    np.savez(
        path,
        ids=np.array([r[0] for r in rows]),
        **{k: np.array([v for e in embs for v in e[k]], dtype=np.float32) for k in KINDS},
    )
    print(
        f"embedded {len(rows)} scenes to {path}: wall {time.time() - t:.0f}s, "
        f"gpu {sum(e['embed_s'] for e in embs):.0f}s embedding + {sum(e['load_s'] for e in embs):.0f}s loading "
        f"over {len(embs)} calls; last clip tensor {embs[-1]['shape']}"
    )
