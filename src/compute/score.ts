/**
 * Comparison functions for score-based systems. Each returns a single number
 * describing how similar (or how distant) two feature vectors are. Scores
 * measure similarity only; typicality enters later, through the calibration
 * data (see Morrison & Enzinger 2018).
 */
export type ScoreFunction = 'cosine' | 'euclidean' | 'manhattan';

/** Cosine similarity: (x·y)/(‖x‖‖y‖). Range −1..1 (0..1 for non-negative vectors). Higher = more similar. */
export function cosine(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let dot = 0, nx = 0, ny = 0;
  for (let i = 0; i < x.length; i++) { dot += x[i] * y[i]; nx += x[i] * x[i]; ny += y[i] * y[i]; }
  return nx > 0 && ny > 0 ? dot / Math.sqrt(nx * ny) : 0;
}

/** Euclidean distance √Σ(xᵢ−yᵢ)². Lower = more similar. */
export function euclidean(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += (x[i] - y[i]) ** 2;
  return Math.sqrt(s);
}

/** Manhattan (city-block) distance Σ|xᵢ−yᵢ|. On z-scores, divided by the number of features, this is Burrows's Delta. Lower = more similar. */
export function manhattan(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - y[i]);
  return s;
}

export const SCORE_FUNCTIONS: Record<ScoreFunction, { fn: (x: ArrayLike<number>, y: ArrayLike<number>) => number; higherIsSimilar: boolean; label: string }> = {
  cosine: { fn: cosine, higherIsSimilar: true, label: 'Cosine similarity' },
  euclidean: { fn: euclidean, higherIsSimilar: false, label: 'Euclidean distance' },
  manhattan: { fn: manhattan, higherIsSimilar: false, label: 'Manhattan distance' },
};

/**
 * Per-feature terms of the cosine similarity, xᵢyᵢ/(‖x‖‖y‖). They sum to the score,
 * so they show which features the score is made of. They do NOT show each feature's
 * contribution to the likelihood ratio, which depends on the calibration data.
 */
export function cosineTerms(x: ArrayLike<number>, y: ArrayLike<number>): Float64Array {
  let nx = 0, ny = 0;
  for (let i = 0; i < x.length; i++) { nx += x[i] * x[i]; ny += y[i] * y[i]; }
  const d = Math.sqrt(nx * ny), out = new Float64Array(x.length);
  if (d > 0) for (let i = 0; i < x.length; i++) out[i] = (x[i] * y[i]) / d;
  return out;
}
