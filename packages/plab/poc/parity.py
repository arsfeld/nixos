"""Writes the PoC split and scikit-learn's result as JSON (column indices only,
no tag names), for the Rust `parity_with_sklearn` test.

uvx --with scikit-learn --with numpy --with modal python poc/parity.py <out.json>
"""
import json, os, random, sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sprite_tags import gql
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import PredefinedSplit
from sklearn.multiclass import OneVsRestClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

STASH = "http://localhost:19999/graphql"
C, TARGET, FOLDS = 0.01, 0.65, 5

tags = gql(STASH, "{ findTags(filter:{per_page:-1}){tags{name scene_count}} }")["findTags"]["tags"]
names = sorted(t["name"] for t in tags if t["scene_count"] >= 10)
sc = gql(STASH, "{ findScenes(filter:{per_page:-1}){scenes{id tags{name} paths{sprite vtt}}} }")["findScenes"]["scenes"]
truth = {s["id"]: {t["name"] for t in s["tags"]} & set(names) for s in sc}
usable = sorted(
    (s for s in sc if s["paths"]["sprite"] and s["paths"]["vtt"] and truth[s["id"]]),
    key=lambda s: int(s["id"]),
)
test = set(s["id"] for s in random.Random(1).sample([s for s in usable if len(truth[s["id"]]) >= 3], 200))
usable_ids = {s["id"] for s in usable}
e = np.load(os.path.expanduser("~/.cache/plab-sprite-tags/clip.npz"))
ids = list(e["ids"])
X = e["video_multi"].astype(np.float32)
te = [i for i, x in enumerate(ids) if x in test]
tr = [i for i, x in enumerate(ids) if x not in test and x in usable_ids]
Y = np.array([[n in truth[ids[i]] for n in names] for i in tr], int)
T = np.array([[n in truth[ids[i]] for n in names] for i in te], int)
keep = np.where(Y.sum(0) >= 5)[0]
Y, T = Y[:, keep], T[:, keep]
Xtr, Xte = X[tr], X[te]


def model():
    return make_pipeline(
        StandardScaler(),
        OneVsRestClassifier(LogisticRegression(C=C, max_iter=5000, tol=1e-6), n_jobs=-1),
    )


folds = np.arange(len(tr)) % FOLDS
oof = np.zeros(Y.shape)
for tr_i, te_i in PredefinedSplit(folds).split():
    oof[te_i] = model().fit(Xtr[tr_i], Y[tr_i]).predict_proba(Xtr[te_i])

cutoff = None
for k in range(34):
    c = 0.05 + 0.025 * k
    sel = oof >= c
    if sel.sum() == 0:
        continue
    prec = (sel & (Y == 1)).sum() / sel.sum()
    if prec >= TARGET:
        cutoff, cv_p, cv_r = c, prec, (sel & (Y == 1)).sum() / Y.sum()
        break
assert cutoff is not None, "no cutoff reaches the target"

P = model().fit(Xtr, Y).predict_proba(Xte)
sel = P >= cutoff
tp = (sel & (T == 1)).sum()
sk = {"precision": float(tp / sel.sum()), "recall": float(tp / T.sum()), "cutoff": float(cutoff)}
print(f"train {Xtr.shape} tags {Y.shape[1]} test {Xte.shape}")
print(f"cv cutoff {cutoff:.3f} precision {cv_p:.4f} recall {cv_r:.4f}")
print("sklearn test", sk)
json.dump(
    {"x_train": Xtr.tolist(), "y_train": Y.tolist(), "x_test": Xte.tolist(), "y_test": T.tolist(), "sk": sk},
    open(sys.argv[1], "w"),
)
