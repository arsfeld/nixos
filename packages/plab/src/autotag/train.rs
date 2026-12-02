//! Per-tag logistic regression on sprite embeddings, and each tag's own cutoff. Pure
//! numerics; the tagging job is the caller.

use ndarray::{Array1, Array2, ArrayView1, ArrayView2, Axis};

pub const C: f64 = 0.01;
pub const FOLDS: usize = 5;
/// A tag is written only at a cutoff where its own CV precision reaches this (spec addendum
/// 2026-12-02 (b): one bar for every tag, each at its own cutoff).
pub const TAG_PRECISION_FLOOR: f64 = 0.7;
/// ... and where it was predicted at least this often, so that precision means something.
pub const TAG_MIN_PREDICTED: usize = 5;
/// Cutoffs tried, lowest first: 0.05 + 0.025k up to 0.875.
const GRID_STEPS: usize = 33;
/// Where an ineligible tag's numbers are taken, having no cutoff of its own: the plain
/// classifier threshold, so the page still shows how far it falls short.
pub const REFERENCE_CUTOFF: f32 = 0.5;

fn grid() -> impl Iterator<Item = f32> {
    (0..=GRID_STEPS).map(|k| (0.05 + 0.025 * k as f64) as f32)
}

/// A fitted model for all tags at once.
pub struct Model {
    mean: Array1<f32>,
    std: Array1<f32>,
    w: Array2<f32>,
    b: Array1<f32>,
}

pub struct Trained {
    pub model: Model,
    /// Micro-averaged over the eligible tags, each at its own cutoff; None when no tag is
    /// eligible.
    pub cv_precision: Option<f64>,
    pub cv_recall: Option<f64>,
    /// Each column's cross-validated numbers and cutoff, in column order.
    pub per_tag: Vec<TagCv>,
}

/// One column's cross-validated numbers, at its own cutoff (at `REFERENCE_CUTOFF` when it
/// has none).
#[derive(Debug, Clone, PartialEq)]
pub struct TagCv {
    /// Positives among the training rows.
    pub support: usize,
    /// Rows predicted at the cutoff.
    pub predicted: usize,
    /// None when the column is never predicted at the cutoff.
    pub precision: Option<f64>,
    pub recall: f64,
    /// The lowest grid cutoff at which the column is predicted at least `TAG_MIN_PREDICTED`
    /// times with precision at least `TAG_PRECISION_FLOOR`; None makes it ineligible, and
    /// the job never writes it.
    pub cutoff: Option<f32>,
}

impl TagCv {
    pub fn eligible(&self) -> bool {
        self.cutoff.is_some()
    }
}

/// Support, predictions and hits of one column at `cutoff`.
fn counts(y: ArrayView1<f32>, p: ArrayView1<f32>, cutoff: f32) -> (usize, usize, usize) {
    let (mut support, mut selected, mut hits) = (0usize, 0usize, 0usize);
    for (&yv, &pv) in y.iter().zip(p.iter()) {
        let positive = yv > 0.5;
        support += usize::from(positive);
        if pv >= cutoff {
            selected += 1;
            hits += usize::from(positive);
        }
    }
    (support, selected, hits)
}

fn tag_cv((support, predicted, hits): (usize, usize, usize), cutoff: Option<f32>) -> TagCv {
    TagCv {
        support,
        predicted,
        precision: (predicted > 0).then(|| hits as f64 / predicted as f64),
        recall: if support == 0 {
            0.0
        } else {
            hits as f64 / support as f64
        },
        cutoff,
    }
}

/// Each column's own cutoff from probabilities `p` against labels `y`, with its support,
/// precision and recall there. A column with no positives has recall 0.
#[cfg(test)]
pub fn per_tag(y: ArrayView2<f32>, p: ArrayView2<f32>) -> Vec<TagCv> {
    per_tag_hits(y, p).into_iter().map(|(t, _)| t).collect()
}

/// `per_tag`, each column with its true positives at its cutoff.
fn per_tag_hits(y: ArrayView2<f32>, p: ArrayView2<f32>) -> Vec<(TagCv, usize)> {
    (0..y.ncols())
        .map(|j| {
            let (yc, pc) = (y.column(j), p.column(j));
            grid()
                .find_map(|c| {
                    let n = counts(yc, pc, c);
                    let precision = n.2 as f64 / n.1.max(1) as f64;
                    (n.1 >= TAG_MIN_PREDICTED && precision >= TAG_PRECISION_FLOOR)
                        .then(|| (tag_cv(n, Some(c)), n.2))
                })
                .unwrap_or_else(|| {
                    let n = counts(yc, pc, REFERENCE_CUTOFF);
                    (tag_cv(n, None), n.2)
                })
        })
        .collect()
}

/// Micro precision and recall over the eligible columns, each at its own cutoff; None when
/// none is eligible.
fn micro(per_tag: &[(TagCv, usize)]) -> (Option<f64>, Option<f64>) {
    let (mut predicted, mut hits, mut support) = (0usize, 0usize, 0usize);
    for (t, h) in per_tag.iter().filter(|(t, _)| t.eligible()) {
        predicted += t.predicted;
        hits += h;
        support += t.support;
    }
    if predicted == 0 {
        return (None, None);
    }
    (
        Some(hits as f64 / predicted as f64),
        Some(hits as f64 / support as f64),
    )
}

fn sigmoid(z: f32) -> f32 {
    1.0 / (1.0 + (-z).exp())
}

fn standardize(x: ArrayView2<f32>, mean: &Array1<f32>, std: &Array1<f32>) -> Array2<f32> {
    (&x - &mean.view().insert_axis(Axis(0))) / std.view().insert_axis(Axis(0))
}

/// Minimizes `(1/n)·Σ logloss + (λ/2)‖W‖²` with `λ = 1/(C·n)`, the same
/// minimizer as sklearn's `C·Σ logloss + ½‖w‖²` (intercept unpenalized), for
/// every tag at once, by Nesterov accelerated gradient.
pub fn fit(x: ArrayView2<f32>, y: ArrayView2<f32>, c: f64) -> Model {
    let (n, d) = x.dim();
    let k = y.ncols();
    let nf = n as f32;
    let mean = x.mean_axis(Axis(0)).expect("at least one row");
    let std = x.var_axis(Axis(0), 0.0).mapv(|v| v.sqrt().max(1e-6));
    let xs = standardize(x, &mean, &std);
    let lambda = (1.0 / (c * n as f64)) as f32;

    // Lipschitz bound: 0.25·σmax(XsᵀXs/n) + λ (the bias direction is orthogonal
    // to centered Xs, with curvature 1, hence the max).
    let mut v = Array1::<f32>::from_elem(d, 1.0 / (d as f32).sqrt());
    let mut sigma = 1.0f32;
    for _ in 0..30 {
        let u = xs.t().dot(&xs.dot(&v)) / nf;
        let norm = u.dot(&u).sqrt();
        if norm < 1e-12 {
            break;
        }
        sigma = norm;
        v = u / norm;
    }
    let step = 1.0 / (0.25 * sigma.max(1.0) + lambda);

    let mut w = Array2::<f32>::zeros((d, k));
    let mut b = Array1::<f32>::zeros(k);
    let mut w_prev = w.clone();
    let mut b_prev = b.clone();
    for it in 1..=3000usize {
        let beta = (it as f32 - 1.0) / (it as f32 + 2.0);
        let yw = &w + &((&w - &w_prev) * beta);
        let yb = &b + &((&b - &b_prev) * beta);
        let mut r = xs.dot(&yw) + yb.view().insert_axis(Axis(0));
        r.mapv_inplace(sigmoid);
        r -= &y;
        let gw = xs.t().dot(&r) / nf + &yw * lambda;
        let gb = r.mean_axis(Axis(0)).expect("at least one row");
        let gmax = gw
            .iter()
            .chain(gb.iter())
            .fold(0.0f32, |m, g| m.max(g.abs()));
        if gmax < 1e-5 {
            break;
        }
        w_prev = std::mem::replace(&mut w, yw - gw * step);
        b_prev = std::mem::replace(&mut b, yb - gb * step);
    }
    Model { mean, std, w, b }
}

impl Model {
    pub fn predict(&self, x: ArrayView2<f32>) -> Array2<f32> {
        let xs = standardize(x, &self.mean, &self.std);
        let mut z = xs.dot(&self.w) + self.b.view().insert_axis(Axis(0));
        z.mapv_inplace(sigmoid);
        z
    }
}

/// 5-fold cross-validated probabilities (fold = row index % 5), each tag's cutoff on
/// them, then a fit on all rows.
pub fn train(x: ArrayView2<f32>, y: ArrayView2<f32>) -> Trained {
    let n = x.nrows();
    let mut oof = Array2::<f32>::zeros(y.dim());
    for fold in 0..FOLDS {
        let (test, tr): (Vec<usize>, Vec<usize>) = (0..n).partition(|i| i % FOLDS == fold);
        if test.is_empty() || tr.is_empty() {
            continue;
        }
        let m = fit(
            x.select(Axis(0), &tr).view(),
            y.select(Axis(0), &tr).view(),
            C,
        );
        let p = m.predict(x.select(Axis(0), &test).view());
        for (r, &i) in test.iter().enumerate() {
            oof.row_mut(i).assign(&p.row(r));
        }
    }
    let with_hits = per_tag_hits(y, oof.view());
    let (cv_precision, cv_recall) = micro(&with_hits);
    Trained {
        model: fit(x, y, C),
        cv_precision,
        cv_recall,
        per_tag: with_hits.into_iter().map(|(t, _)| t).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Lcg(u64);
    impl Lcg {
        fn next(&mut self) -> f32 {
            self.0 = self
                .0
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            ((self.0 >> 33) as f32 / (1u64 << 31) as f32) * 2.0 - 1.0
        }
    }

    fn synth(n: usize, seed: u64, offset: f32) -> (Array2<f32>, Array2<f32>) {
        let mut r = Lcg(seed);
        let mut x = Array2::<f32>::zeros((n, 8));
        for v in x.iter_mut() {
            *v = r.next();
        }
        let y = Array2::from_shape_fn((n, 3), |(i, j)| if x[[i, j]] > 0.0 { 1.0 } else { 0.0 });
        x.column_mut(0).mapv_inplace(|v| v + offset);
        (x, y)
    }

    fn accuracy(m: &Model, x: ArrayView2<f32>, y: ArrayView2<f32>) -> Vec<f64> {
        let p = m.predict(x);
        (0..y.ncols())
            .map(|j| {
                let ok = (0..y.nrows())
                    .filter(|&i| (p[[i, j]] >= 0.5) == (y[[i, j]] > 0.5))
                    .count();
                ok as f64 / y.nrows() as f64
            })
            .collect()
    }

    #[test]
    fn fit_separates_synthetic_data() {
        let (x, y) = synth(400, 1, 0.0);
        // C = 0.01 shrinks the weights too hard for 400 rows to reach 0.95
        // (accuracy 0.94 measured); a looser C checks the optimizer itself.
        let m = fit(x.view(), y.view(), 1.0);
        let (xt, yt) = synth(400, 99, 0.0);
        for a in accuracy(&m, xt.view(), yt.view()) {
            assert!(a >= 0.95, "accuracy {a}");
        }
    }

    #[test]
    fn standardization_uses_training_rows() {
        let (x, y) = synth(400, 2, 100.0);
        let m = fit(x.view(), y.view(), C);
        for a in accuracy(&m, x.view(), y.view()) {
            assert!(a >= 0.95, "accuracy {a}");
        }
    }

    /// A column of `(label, probability)` rows, padded with zero rows to `n`.
    fn columns(cols: &[Vec<(f32, f32)>]) -> (Array2<f32>, Array2<f32>) {
        let n = cols.iter().map(Vec::len).max().unwrap();
        let mut y = Array2::<f32>::zeros((n, cols.len()));
        let mut p = Array2::<f32>::zeros((n, cols.len()));
        for (j, c) in cols.iter().enumerate() {
            for (i, &(yv, pv)) in c.iter().enumerate() {
                y[[i, j]] = yv;
                p[[i, j]] = pv;
            }
        }
        (y, p)
    }

    fn rows(spec: &[(f32, f32, usize)]) -> Vec<(f32, f32)> {
        spec.iter()
            .flat_map(|&(y, p, n)| std::iter::repeat_n((y, p), n))
            .collect()
    }

    fn close(a: Option<f32>, b: f32) -> bool {
        a.is_some_and(|a| (a - b).abs() < 1e-6)
    }

    #[test]
    fn a_tags_cutoff_is_the_lowest_grid_value_meeting_the_bar() {
        // 5 positives at 0.9, 3 negatives at 0.31, one positive never predicted: up to 0.3
        // precision is 5/8, from 0.325 it is 5/5.
        let (y, p) = columns(&[rows(&[(1.0, 0.9, 5), (0.0, 0.31, 3), (1.0, 0.01, 1)])]);
        let t = &per_tag(y.view(), p.view())[0];
        assert!(close(t.cutoff, 0.325), "{t:?}");
        assert!(t.eligible());
        assert_eq!((t.support, t.predicted, t.precision), (6, 5, Some(1.0)));
        assert!((t.recall - 5.0 / 6.0).abs() < 1e-9);
    }

    #[test]
    fn the_bar_is_inclusive_and_needs_five_predictions() {
        // 7 of 10 predicted rows positive: exactly 0.7, eligible at the lowest cutoff.
        // 6 of 9: under the bar at every cutoff. 4 of 4: precision 1, too few predictions.
        let (y, p) = columns(&[
            rows(&[(1.0, 0.9, 7), (0.0, 0.9, 3)]),
            rows(&[(1.0, 0.9, 6), (0.0, 0.9, 3)]),
            rows(&[(1.0, 0.9, 4)]),
        ]);
        let t = per_tag(y.view(), p.view());
        assert!(close(t[0].cutoff, 0.05), "{:?}", t[0]);
        assert_eq!(t[1].cutoff, None);
        assert_eq!(t[2].cutoff, None);
        // An ineligible tag's numbers are at the reference cutoff.
        assert_eq!((t[2].predicted, t[2].precision), (4, Some(1.0)));
        assert_eq!(t[1].precision, Some(6.0 / 9.0));
    }

    #[test]
    fn a_tag_needing_a_higher_cutoff_is_eligible_at_its_own() {
        // `easy` reaches the bar at 0.325; `late` only above its 0.8 negatives. One cutoff
        // for both (the old global rule, then the floor at that cutoff) shut `late` out.
        let (y, p) = columns(&[
            rows(&[(1.0, 0.9, 5), (0.0, 0.31, 3)]),
            rows(&[(1.0, 0.85, 5), (0.0, 0.8, 6)]),
        ]);
        let t = per_tag(y.view(), p.view());
        assert!(close(t[0].cutoff, 0.325), "{:?}", t[0]);
        assert!(close(t[1].cutoff, 0.825), "{:?}", t[1]);
        let (_, predicted, hits) = counts(y.column(1), p.column(1), 0.325);
        assert!((hits as f64 / predicted as f64) < TAG_PRECISION_FLOOR);
        // Micro over both, each at its own cutoff: 10 of 10.
        let (cp, cr) = micro(&per_tag_hits(y.view(), p.view()));
        assert_eq!((cp, cr), (Some(1.0), Some(1.0)));
    }

    #[test]
    fn no_eligible_tag_has_no_micro_numbers() {
        let (y, p) = columns(&[rows(&[(1.0, 0.9, 4)])]);
        assert_eq!(micro(&per_tag_hits(y.view(), p.view())), (None, None));
    }

    #[test]
    fn train_reports_per_tag_in_column_order() {
        let (x, y) = synth(400, 3, 0.0);
        let t = train(x.view(), y.view());
        assert_eq!(t.per_tag.len(), 3);
        for (j, cv) in t.per_tag.iter().enumerate() {
            let positives = y.column(j).iter().filter(|&&v| v > 0.5).count();
            assert_eq!(cv.support, positives);
        }
    }

    #[test]
    fn unlearnable_data_leaves_no_tag_eligible() {
        let mut r = Lcg(7);
        let x = Array2::from_shape_fn((300, 8), |_| r.next());
        // Labels independent of x, ~30% positive: CV precision sits near the base rate,
        // far below the bar at every cutoff.
        let y = Array2::from_shape_fn((300, 1), |_| if r.next() > 0.4 { 1.0 } else { 0.0 });
        let t = train(x.view(), y.view());
        assert!(!t.per_tag[0].eligible(), "{:?}", t.per_tag[0]);
        assert_eq!((t.cv_precision, t.cv_recall), (None, None));
    }

    #[test]
    fn train_learns_separable_data() {
        let (x, y) = synth(400, 3, 0.0);
        let t = train(x.view(), y.view());
        assert!(t.per_tag.iter().all(TagCv::eligible));
        assert!(t.cv_precision.unwrap() >= TAG_PRECISION_FLOOR && t.cv_recall.unwrap() > 0.5);
    }

    fn matrix(v: &serde_json::Value) -> Array2<f32> {
        let rows = v.as_array().unwrap();
        let d = rows[0].as_array().unwrap().len();
        let flat: Vec<f32> = rows
            .iter()
            .flat_map(|r| {
                r.as_array()
                    .unwrap()
                    .iter()
                    .map(|x| x.as_f64().unwrap() as f32)
            })
            .collect();
        Array2::from_shape_vec((rows.len(), d), flat).unwrap()
    }

    /// Needs the PoC split written by `poc/parity.py`; run with
    /// `PLAB_PARITY_JSON=<file> cargo test --release parity_with_sklearn -- --ignored --nocapture`.
    /// Both sides pick each tag's cutoff on their own CV probabilities, then score the
    /// held-out scenes with the eligible tags at those cutoffs.
    #[test]
    #[ignore]
    fn parity_with_sklearn() {
        let path = std::env::var("PLAB_PARITY_JSON").expect("PLAB_PARITY_JSON");
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
        let (x, y) = (matrix(&v["x_train"]), matrix(&v["y_train"]));
        let (xt, yt) = (matrix(&v["x_test"]), matrix(&v["y_test"]));
        let started = std::time::Instant::now();
        let t = train(x.view(), y.view());
        let elapsed = started.elapsed();
        let p = t.model.predict(xt.view());
        let (mut sel, mut hits, mut positives) = (0usize, 0usize, 0usize);
        for (j, cv) in t.per_tag.iter().enumerate().filter(|(_, cv)| cv.eligible()) {
            let (s, n, h) = counts(yt.column(j), p.column(j), cv.cutoff.unwrap());
            positives += s;
            sel += n;
            hits += h;
        }
        let precision = hits as f64 / sel as f64;
        let recall = hits as f64 / positives as f64;
        let sk = &v["sk"];
        let (sp, sr) = (
            sk["precision"].as_f64().unwrap(),
            sk["recall"].as_f64().unwrap(),
        );
        let sk_cutoffs: Vec<Option<f64>> = sk["cutoffs"]
            .as_array()
            .unwrap()
            .iter()
            .map(serde_json::Value::as_f64)
            .collect();
        let same = t
            .per_tag
            .iter()
            .zip(&sk_cutoffs)
            .filter(|(cv, s)| match (cv.cutoff, s) {
                (Some(a), Some(b)) => (f64::from(a) - b).abs() < 1e-6,
                (None, None) => true,
                _ => false,
            })
            .count();
        println!(
            "train wall time {elapsed:?}, train {:?} tags {}",
            x.dim(),
            y.ncols()
        );
        println!(
            "cv precision {:?} recall {:?}, eligible rust {} sklearn {}, same cutoff {same}",
            t.cv_precision,
            t.cv_recall,
            t.per_tag.iter().filter(|c| c.eligible()).count(),
            sk_cutoffs.iter().filter(|c| c.is_some()).count()
        );
        println!("sklearn precision {sp:.4} recall {sr:.4}");
        println!("rust    precision {precision:.4} recall {recall:.4}");
        assert!(
            (precision - sp).abs() <= 0.01,
            "precision {precision} vs {sp}"
        );
        assert!((recall - sr).abs() <= 0.01, "recall {recall} vs {sr}");
    }
}
