"""Compare sprite embeddings with sharper video-frame embeddings for per-tag auto-tagging.

Same protocol as the precision-floor evaluation the current design rests on: every cached
scene with a vocabulary tag, tags with >= 5 positives, StandardScaler + one logistic
regression per tag (C=0.01), 5-fold CV with fold = index % 5. The global cutoff is the
lowest on a 0.025 grid whose pooled CV precision reaches 0.65 (as `parity.py` and plab do).
The per-tag floor (0.7, a tag needs >= 5 predictions) is estimated on folds 0-2 and scored
on folds 3-4, so it is not judged on the scenes it was chosen on.

    uvx --with scikit-learn --with numpy --with modal python poc/frames_eval.py [--group i,j,...]

`--group` takes column indices (into the sorted kept vocabulary) of a tag group to report
separately in aggregate; the output never names a tag.
"""

import argparse
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sprite_tags import gql
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import PredefinedSplit, cross_val_predict
from sklearn.multiclass import OneVsRestClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

STASH = "http://localhost:19999/graphql"
C, TARGET, FLOOR, MIN_PRED = 0.01, 0.65, 0.7, 5


def rates(sel, Y):
    tp = (sel & (Y == 1)).sum()
    p = tp / max(sel.sum(), 1)
    r = tp / max(Y.sum(), 1)
    return p, r, (2 * p * r / (p + r) if p + r else 0.0)


def evaluate(X, Y, group):
    clf = make_pipeline(StandardScaler(), OneVsRestClassifier(LogisticRegression(C=C, max_iter=3000), n_jobs=-1))
    P = cross_val_predict(clf, X, Y, cv=PredefinedSplit(np.arange(len(X)) % 5), method="predict_proba")
    cut = next(c for c in 0.05 + 0.025 * np.arange(34) if (P >= c).sum() and rates(P >= c, Y)[0] >= TARGET)
    Pr = P >= cut
    p, r, f = rates(Pr, Y)
    fa = np.arange(len(X)) % 5 < 3
    fb = ~fa
    n_a = Pr[fa].sum(0)
    prec_a = np.where(n_a >= MIN_PRED, (Pr[fa] & (Y[fa] == 1)).sum(0) / np.maximum(n_a, 1), -1)
    keep = prec_a >= FLOOR
    pf, rf, ff = rates(Pr[fb][:, keep], Y[fb][:, keep])
    rf = (Pr[fb][:, keep] & (Y[fb][:, keep] == 1)).sum() / Y[fb].sum()  # recall over all tags
    out = {
        "cutoff": round(float(cut), 3),
        "P": p, "R": r, "F1": f,
        "eligible": int(keep.sum()),
        "floor_P": pf, "floor_R": rf, "floor_tps": Pr[fb][:, keep].sum() / fb.sum(),
    }
    if group:
        g = np.array(group)
        gp, gr, _ = rates(Pr[:, g], Y[:, g])
        n = Pr[:, g].sum(0)
        per_p = [((Pr[:, j] & (Y[:, j] == 1)).sum() / n[k]) for k, j in enumerate(g) if n[k]]
        per_r = [(Pr[:, j] & (Y[:, j] == 1)).sum() / Y[:, j].sum() for j in g]
        out |= {
            "grp_P": gp, "grp_R": gr,
            "grp_mean_P": float(np.mean(per_p)) if per_p else 0.0, "grp_mean_R": float(np.mean(per_r)),
            "grp_eligible": int(keep[g].sum()),
        }
    # Per-tag precision over all folds, for tags predicted >= MIN_PRED times.
    n = Pr.sum(0)
    tp = (Pr & (Y == 1)).sum(0)
    ok = n >= MIN_PRED
    out["pertag_P_median"] = float(np.median(tp[ok] / n[ok]))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", default="")
    ap.add_argument("--cache", default="~/.cache/plab-sprite-tags")
    a = ap.parse_args()
    cache = os.path.expanduser(a.cache)

    tags = gql(STASH, "{ findTags(filter:{per_page:-1}){tags{name scene_count}} }")["findTags"]["tags"]
    names = sorted(t["name"] for t in tags if t["scene_count"] >= 10)
    sc = gql(STASH, "{ findScenes(filter:{per_page:-1}){scenes{id tags{name}}} }")["findScenes"]["scenes"]
    truth = {s["id"]: {t["name"] for t in s["tags"]} & set(names) for s in sc}

    base = np.load(os.path.join(cache, "clip.npz"))
    fr = np.load(os.path.join(cache, "frames.npz"))
    bi, fi = {x: i for i, x in enumerate(base["ids"])}, {x: i for i, x in enumerate(fr["ids"])}
    ids = [x for x in base["ids"] if truth.get(x) and x in fi]  # the baseline's order
    Y = np.array([[n in truth[i] for n in names] for i in ids], int)
    keep = Y.sum(0) >= 5
    Y = Y[:, keep]
    group = [int(x) for x in a.group.split(",") if x]
    print(f"scenes {len(ids)} (baseline {sum(1 for x in base['ids'] if truth.get(x))}), tags {Y.shape[1]}, group {len(group)}")

    B = base["video_multi"][[bi[i] for i in ids]]
    feats = {
        "sprite video_multi": B,
        # Control: the sprite cells' image-mean, to tell resolution apart from encoder choice.
        "sprite frames_all (image mean)": base["frames_all"][[bi[i] for i in ids]],
        "frames (a) video": fr["frames_video"][[fi[i] for i in ids]],
        "frames (b) image mean": fr["frames_image"][[fi[i] for i in ids]],
    }
    res = {k: evaluate(X, Y, group) for k, X in feats.items()}
    best = max(("frames (a) video", "frames (b) image mean"), key=lambda k: res[k]["F1"])
    res[f"sprite + {best}"] = evaluate(np.hstack([B, feats[best]]), Y, group)

    def fmt(v):
        return f"{v:.3f}" if isinstance(v, float) else str(v)

    cols = list(next(iter(res.values())).keys())
    print("| variant | " + " | ".join(cols) + " |")
    print("|---" * (len(cols) + 1) + "|")
    for k, r in res.items():
        print(f"| {k} | " + " | ".join(fmt(r[c]) for c in cols) + " |")


if __name__ == "__main__":
    main()
