//! Per-tag logistic regression on sprite embeddings, and the cutoff that
//! reaches the precision target. Pure numerics; the tagging job is the caller.

use ndarray::{Array1, Array2, ArrayView2, Axis};

pub const C: f64 = 0.01;
pub const TARGET_PRECISION: f64 = 0.65;
pub const FOLDS: usize = 5;
/// A tag is written only when its own CV precision at the cutoff reaches this
/// (spec addendum 2026-12-02: one floor for every tag).
pub const TAG_PRECISION_FLOOR: f64 = 0.7;
/// ... and it was predicted at least this often, so that precision means something.
pub const TAG_MIN_PREDICTED: usize = 5;

/// A fitted model for all tags at once.
pub struct Model {
    mean: Array1<f32>,
    std: Array1<f32>,
    w: Array2<f32>,
    b: Array1<f32>,
}

pub struct Trained {
    pub model: Model,
    pub cutoff: f32,
    pub cv_precision: f64,
    pub cv_recall: f64,
    /// Each column's cross-validated numbers at `cutoff`, in column order.
    pub per_tag: Vec<TagCv>,
}

/// One column's cross-validated numbers at the chosen cutoff.
#[derive(Debug, Clone, PartialEq)]
pub struct TagCv {
    /// Positives among the training rows.
    pub support: usize,
    /// Rows predicted at the cutoff.
    pub predicted: usize,
    /// None when the column is never predicted at the cutoff.
    pub precision: Option<f64>,
    pub recall: f64,
    /// Predicted at least `TAG_MIN_PREDICTED` times with precision at least
    /// `TAG_PRECISION_FLOOR`: the job writes eligible tags only.
    pub eligible: bool,
}

/// Per-column support, precision, recall and eligibility of probabilities `p` against
/// labels `y` at `cutoff`. A column with no positives has recall 0.
pub fn per_tag(y: ArrayView2<f32>, p: ArrayView2<f32>, cutoff: f32) -> Vec<TagCv> {
    (0..y.ncols())
        .map(|j| {
            let (mut support, mut selected, mut hits) = (0usize, 0usize, 0usize);
            for (&yv, &pv) in y.column(j).iter().zip(p.column(j).iter()) {
                let positive = yv > 0.5;
                support += usize::from(positive);
                if pv >= cutoff {
                    selected += 1;
                    hits += usize::from(positive);
                }
            }
            let precision = (selected > 0).then(|| hits as f64 / selected as f64);
            TagCv {
                support,
                predicted: selected,
                precision,
                recall: if support == 0 {
                    0.0
                } else {
                    hits as f64 / support as f64
                },
                eligible: selected >= TAG_MIN_PREDICTED
                    && precision.is_some_and(|p| p >= TAG_PRECISION_FLOOR),
            }
        })
        .collect()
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

/// The lowest grid cutoff (0.05 to 0.875 step 0.025) whose micro-precision
/// over all tags reaches `target`, with that precision and the micro-recall.
/// A cutoff that selects nothing does not qualify.
pub fn choose_cutoff(
    y: ArrayView2<f32>,
    p: ArrayView2<f32>,
    target: f64,
) -> Option<(f32, f64, f64)> {
    let positives = y.iter().filter(|&&v| v > 0.5).count();
    for k in 0..=33 {
        let cutoff = (0.05 + 0.025 * k as f64) as f32;
        let mut selected = 0usize;
        let mut hits = 0usize;
        for (&pv, &yv) in p.iter().zip(y.iter()) {
            if pv >= cutoff {
                selected += 1;
                if yv > 0.5 {
                    hits += 1;
                }
            }
        }
        if selected == 0 {
            continue;
        }
        let precision = hits as f64 / selected as f64;
        if precision >= target {
            let recall = if positives == 0 {
                0.0
            } else {
                hits as f64 / positives as f64
            };
            return Some((cutoff, precision, recall));
        }
    }
    None
}

/// 5-fold cross-validated probabilities (fold = row index % 5), the cutoff
/// that reaches the precision target on them, then a fit on all rows.
pub fn train(x: ArrayView2<f32>, y: ArrayView2<f32>) -> Option<Trained> {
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
    let (cutoff, cv_precision, cv_recall) = choose_cutoff(y, oof.view(), TARGET_PRECISION)?;
    Some(Trained {
        model: fit(x, y, C),
        cutoff,
        cv_precision,
        cv_recall,
        per_tag: per_tag(y, oof.view(), cutoff),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use ndarray::array;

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

    #[test]
    fn choose_cutoff_lowest_meeting_target() {
        let y = array![[1.0f32], [1.0], [0.0], [0.0]];
        let p = array![[0.9f32], [0.6], [0.5], [0.1]];
        let (c, pr, rc) = choose_cutoff(y.view(), p.view(), 0.65).unwrap();
        assert!((c - 0.125).abs() < 1e-6, "{c}");
        assert!((pr - 2.0 / 3.0).abs() < 1e-9);
        assert!((rc - 1.0).abs() < 1e-9);
        let (c, pr, _) = choose_cutoff(y.view(), p.view(), 0.7).unwrap();
        assert!((c - 0.525).abs() < 1e-6, "{c}");
        assert!((pr - 1.0).abs() < 1e-9);
        assert!(choose_cutoff(y.view(), p.view(), 1.01).is_none());
    }

    #[test]
    fn per_tag_counts_each_column() {
        let y = array![[1.0f32, 0.0], [1.0, 1.0], [0.0, 1.0], [0.0, 0.0]];
        let p = array![[0.9f32, 0.1], [0.3, 0.8], [0.6, 0.2], [0.1, 0.1]];
        assert_eq!(
            per_tag(y.view(), p.view(), 0.5),
            vec![
                TagCv {
                    support: 2,
                    predicted: 2,
                    precision: Some(0.5),
                    recall: 0.5,
                    eligible: false,
                },
                TagCv {
                    support: 2,
                    predicted: 1,
                    precision: Some(1.0),
                    recall: 0.5,
                    eligible: false,
                },
            ]
        );
        // Nothing reaches the cutoff: no precision, no recall.
        assert_eq!(
            per_tag(y.view(), p.view(), 0.95),
            vec![
                TagCv {
                    support: 2,
                    predicted: 0,
                    precision: None,
                    recall: 0.0,
                    eligible: false,
                },
                TagCv {
                    support: 2,
                    predicted: 0,
                    precision: None,
                    recall: 0.0,
                    eligible: false,
                },
            ]
        );
    }

    /// Column 0: 5 of 7 predicted rows positive (0.714, eligible). Column 1: 7 of 10
    /// (exactly 0.7, eligible). Column 2: 6 of 9 (0.667, under the floor). Column 3: 4 of 4
    /// (precision 1, but predicted under 5 times).
    #[test]
    fn eligibility_needs_the_floor_and_enough_predictions() {
        let col = |pos: usize, neg: usize| -> Vec<(f32, f32)> {
            let mut v = vec![(1.0f32, 0.9f32); pos];
            v.extend(vec![(0.0, 0.9); neg]);
            v
        };
        let cols = [col(5, 2), col(7, 3), col(6, 3), col(4, 0)];
        let n = cols.iter().map(Vec::len).max().unwrap() + 2;
        let mut y = Array2::<f32>::zeros((n, cols.len()));
        let mut p = Array2::<f32>::zeros((n, cols.len()));
        for (j, c) in cols.iter().enumerate() {
            for (i, &(yv, pv)) in c.iter().enumerate() {
                y[[i, j]] = yv;
                p[[i, j]] = pv;
            }
        }
        // An unpredicted positive in every column, so recall is not 1.
        y.row_mut(n - 1).fill(1.0);
        let t = per_tag(y.view(), p.view(), 0.5);
        let got: Vec<(usize, bool)> = t.iter().map(|c| (c.predicted, c.eligible)).collect();
        assert_eq!(got, vec![(7, true), (10, true), (9, false), (4, false)]);
        assert_eq!(t[3].precision, Some(1.0));
    }

    #[test]
    fn train_reports_per_tag_in_column_order() {
        let (x, y) = synth(400, 3, 0.0);
        let t = train(x.view(), y.view()).unwrap();
        assert_eq!(t.per_tag.len(), 3);
        for (j, cv) in t.per_tag.iter().enumerate() {
            let positives = y.column(j).iter().filter(|&&v| v > 0.5).count();
            assert_eq!(cv.support, positives);
        }
    }

    #[test]
    fn train_returns_none_when_unlearnable() {
        let mut r = Lcg(7);
        let x = Array2::from_shape_fn((300, 8), |_| r.next());
        // Labels independent of x, ~30% positive: CV precision sits near the
        // base rate, far below the target, so no cutoff qualifies.
        let y = Array2::from_shape_fn((300, 1), |_| if r.next() > 0.4 { 1.0 } else { 0.0 });
        assert!(train(x.view(), y.view()).is_none());
    }

    #[test]
    fn train_learns_separable_data() {
        let (x, y) = synth(400, 3, 0.0);
        let t = train(x.view(), y.view()).expect("separable data meets the target");
        assert!(t.cv_precision >= TARGET_PRECISION && t.cv_recall > 0.5);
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
    #[test]
    #[ignore]
    fn parity_with_sklearn() {
        let path = std::env::var("PLAB_PARITY_JSON").expect("PLAB_PARITY_JSON");
        let v: serde_json::Value = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
        let (x, y) = (matrix(&v["x_train"]), matrix(&v["y_train"]));
        let (xt, yt) = (matrix(&v["x_test"]), matrix(&v["y_test"]));
        let started = std::time::Instant::now();
        let t = train(x.view(), y.view()).expect("cutoff reaches the target");
        let elapsed = started.elapsed();
        let p = t.model.predict(xt.view());
        let (mut sel, mut hits) = (0usize, 0usize);
        for (&pv, &yv) in p.iter().zip(yt.iter()) {
            if pv >= t.cutoff {
                sel += 1;
                if yv > 0.5 {
                    hits += 1;
                }
            }
        }
        let precision = hits as f64 / sel as f64;
        let recall = hits as f64 / yt.iter().filter(|&&q| q > 0.5).count() as f64;
        let sk = &v["sk"];
        let (sp, sr, sc) = (
            sk["precision"].as_f64().unwrap(),
            sk["recall"].as_f64().unwrap(),
            sk["cutoff"].as_f64().unwrap(),
        );
        println!(
            "train wall time {elapsed:?}, train {:?} tags {}",
            x.dim(),
            y.ncols()
        );
        println!("cv precision {} recall {}", t.cv_precision, t.cv_recall);
        println!("sklearn precision {sp:.4} recall {sr:.4} cutoff {sc:.3}");
        println!(
            "rust    precision {precision:.4} recall {recall:.4} cutoff {:.3}",
            t.cutoff
        );
        assert!(
            (precision - sp).abs() <= 0.01,
            "precision {precision} vs {sp}"
        );
        assert!((recall - sr).abs() <= 0.01, "recall {recall} vs {sr}");
    }
}
