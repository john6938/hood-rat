/**
 * Converting scores (or uncalibrated log LRs) into likelihood ratios.
 * Every model here is trained on the calibration set only.
 * All outputs are natural-log LRs; convert with log10 LR = ln LR / ln 10.
 */
export const LN10 = Math.LN10;

// ---------------------------------------------------------------- logistic regression

export interface LogisticModel {
  /** Intercept a and slopes b (one per input). ln LR = a + Σ bᵢ xᵢ. */
  a: number;
  b: number[];
  iterations: number;
  converged: boolean;
}

/**
 * Prior-weighted logistic regression (Brümmer & du Preez 2006; Morrison 2013).
 * Same-author and different-author examples are weighted so that each class
 * carries half the total weight. The fitted log-odds then equal the log LR,
 * because the weighting makes the training prior odds 1.
 * Fitted by Newton–Raphson (IRLS); `ridge` adds a small L2 penalty on the slopes
 * (not the intercept) so that perfectly separated data still give finite values.
 */
export function fitLogistic(xs: number[][], y: (0 | 1)[], ridge = 0, maxIter = 100): LogisticModel {
  const n = xs.length, d = xs[0]?.length ?? 0, p = d + 1;
  const n1 = y.reduce<number>((s, v) => s + v, 0), n0 = n - n1;
  if (n1 === 0 || n0 === 0) throw new Error('Calibration needs both same-author and different-author comparisons.');
  const w = y.map((v) => (v ? n / (2 * n1) : n / (2 * n0)));
  const beta = new Float64Array(p);
  let converged = false, it = 0;
  for (; it < maxIter; it++) {
    const g = new Float64Array(p), H = Array.from({ length: p }, () => new Float64Array(p));
    for (let i = 0; i < n; i++) {
      const xi = [1, ...xs[i]];
      let eta = 0;
      for (let j = 0; j < p; j++) eta += beta[j] * xi[j];
      const mu = 1 / (1 + Math.exp(-eta)), r = w[i] * (y[i] - mu), v = w[i] * mu * (1 - mu);
      for (let j = 0; j < p; j++) {
        g[j] += r * xi[j];
        for (let k = 0; k < p; k++) H[j][k] += v * xi[j] * xi[k];
      }
    }
    for (let j = 1; j < p; j++) { g[j] -= ridge * beta[j]; H[j][j] += ridge; }
    const step = solve(H, g);
    let maxStep = 0;
    for (let j = 0; j < p; j++) { beta[j] += step[j]; maxStep = Math.max(maxStep, Math.abs(step[j])); }
    if (!beta.every(Number.isFinite)) break;
    if (maxStep < 1e-10) { converged = true; it++; break; }
  }
  return { a: beta[0], b: Array.from(beta.slice(1)), iterations: it, converged };
}

export const logisticLnLR = (m: LogisticModel, x: number[]) => m.a + m.b.reduce((s, b, i) => s + b * x[i], 0);

/** Gaussian elimination with partial pivoting (small systems only). */
function solve(A: Float64Array[], b: Float64Array): Float64Array {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c] || 1e-300;
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / d;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / (M[r][r] || 1e-300);
  }
  return x;
}

// ---------------------------------------------------------------- densities

const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
const sd1 = (x: number[]) => { const m = mean(x); return Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1)); };
const SQRT2PI = Math.sqrt(2 * Math.PI);
export const normalPdf = (x: number, m: number, s: number) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * SQRT2PI);

/** Densities are floored before taking ratios, so that a score outside both training ranges cannot give an infinite LR. */
export const DENSITY_FLOOR = 1e-12;

export interface KdeModel { ss: number[]; ds: number[]; hSS: number; hDS: number }

/**
 * Gaussian kernel density estimates of the same-author and different-author
 * score distributions. Bandwidth by Scott's rule h = σ̂ · n^(−1/5) (σ̂ with
 * n − 1 in the denominator, as in scipy.stats.gaussian_kde), times `multiplier`.
 */
export function fitKde(ss: number[], ds: number[], multiplier = 1): KdeModel {
  if (ss.length < 2 || ds.length < 2) throw new Error('Kernel density estimation needs at least two scores in each class.');
  return { ss, ds, hSS: multiplier * sd1(ss) * ss.length ** -0.2, hDS: multiplier * sd1(ds) * ds.length ** -0.2 };
}

export function kdeDensity(xs: number[], h: number, x: number): number {
  let s = 0;
  for (const v of xs) s += normalPdf(x, v, h);
  return s / xs.length;
}

export const kdeLnLR = (m: KdeModel, s: number) =>
  Math.log(Math.max(kdeDensity(m.ss, m.hSS, s), DENSITY_FLOOR)) - Math.log(Math.max(kdeDensity(m.ds, m.hDS, s), DENSITY_FLOOR));

export interface GaussianModel { mSS: number; sSS: number; mDS: number; sDS: number }

/** Normal distributions fitted (mean, sd with n − 1) to each class of scores. */
export function fitGaussian(ss: number[], ds: number[]): GaussianModel {
  if (ss.length < 2 || ds.length < 2) throw new Error('A Gaussian model needs at least two scores in each class.');
  return { mSS: mean(ss), sSS: sd1(ss), mDS: mean(ds), sDS: sd1(ds) };
}

export const gaussianLnLR = (m: GaussianModel, s: number) =>
  Math.log(Math.max(normalPdf(s, m.mSS, m.sSS), DENSITY_FLOOR)) - Math.log(Math.max(normalPdf(s, m.mDS, m.sDS), DENSITY_FLOOR));

// ---------------------------------------------------------------- PAV

/**
 * Pool-adjacent-violators: the non-decreasing step function of the score that
 * best fits the 0/1 labels (weighted least squares). Returns, for each input in
 * its original order, the fitted proportion of same-author examples.
 */
export function pav(scores: number[], labels: (0 | 1)[], weights?: number[]): Float64Array {
  const n = scores.length, order = scores.map((_, i) => i).sort((a, b) => scores[a] - scores[b]);
  // Tied scores form one starting block (their labels are averaged), as in scikit-learn's IsotonicRegression.
  const start: { v: number; w: number; l: number }[] = [];
  for (let k = 0; k < n; ) {
    let vw = 0, w = 0, l = 0;
    const s = scores[order[k]];
    while (k < n && scores[order[k]] === s) { const i = order[k++], wi = weights ? weights[i] : 1; vw += labels[i] * wi; w += wi; l++; }
    start.push({ v: w > 0 ? vw / w : 0, w, l });
  }
  const val: number[] = [], wt: number[] = [], len: number[] = [];
  for (const blk of start) {
    let v = blk.v, w = blk.w, l = blk.l;
    while (val.length && val[val.length - 1] >= v) {
      const pv = val.pop()!, pw = wt.pop()!, pl = len.pop()!;
      v = pw + w > 0 ? (pv * pw + v * w) / (pw + w) : (pv + v) / 2;
      w += pw; l += pl;
    }
    val.push(v); wt.push(w); len.push(l);
  }
  const out = new Float64Array(n);
  let k = 0;
  for (let b = 0; b < val.length; b++) for (let t = 0; t < len[b]; t++) out[order[k++]] = val[b];
  return out;
}
