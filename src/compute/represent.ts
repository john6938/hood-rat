/**
 * Feature representation. A vocabulary is chosen on training documents only;
 * every transformation that has parameters (document frequencies for TF-IDF,
 * means and standard deviations for z-scores) is fitted on training documents
 * and then applied unchanged to calibration, test and case documents, so no
 * information leaks from evaluation data into the system.
 */
import { type FeatureCounts, keyType } from './text';

export type Representation = 'counts' | 'relative' | 'tfidf' | 'zscore' | 'binary';

export interface Vocabulary {
  keys: string[];
  /** Feature type of each key, e.g. 'c3', for its denominator. */
  types: string[];
}

/**
 * Closed sets (function words, punctuation) keep every feature seen in training.
 * Open sets (n-grams) keep the `topK` most frequent in training, ties broken alphabetically.
 */
export function buildVocabulary(train: FeatureCounts[], topK: number): Vocabulary {
  const total = new Map<string, number>();
  for (const d of train) for (const [k, v] of d.counts) total.set(k, (total.get(k) ?? 0) + v);
  const byType = new Map<string, [string, number][]>();
  for (const [k, v] of total) {
    const t = keyType(k);
    if (!byType.has(t)) byType.set(t, []);
    byType.get(t)!.push([k, v]);
  }
  const keys: string[] = [];
  for (const t of [...byType.keys()].sort()) {
    const list = byType.get(t)!.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const closed = t === 'fw' || t === 'p';
    for (const [k] of closed ? list : list.slice(0, topK)) keys.push(k);
  }
  return { keys, types: keys.map(keyType) };
}

/** Raw counts of the vocabulary features, plus each row's denominators (units of each feature type). */
export function countMatrix(docs: FeatureCounts[], vocab: Vocabulary): { rows: Float64Array[]; denom: Float64Array[] } {
  const rows: Float64Array[] = [], denom: Float64Array[] = [];
  for (const d of docs) {
    const r = new Float64Array(vocab.keys.length), n = new Float64Array(vocab.keys.length);
    vocab.keys.forEach((k, j) => { r[j] = d.counts.get(k) ?? 0; n[j] = d.totals[vocab.types[j]] ?? 0; });
    rows.push(r); denom.push(n);
  }
  return { rows, denom };
}

export interface FittedTransform {
  kind: Representation;
  /** TF-IDF: smoothed inverse document frequency per feature. */
  idf?: Float64Array;
  /** z-score: training mean and standard deviation of relative frequencies per feature. */
  mean?: Float64Array;
  sd?: Float64Array;
}

const rel = (c: Float64Array, n: Float64Array) => c.map((v, j) => (n[j] > 0 ? v / n[j] : 0));

/**
 * Fit a representation on training rows.
 * idf_j = ln((1 + N) / (1 + df_j)) + 1  (the smoothed form used by scikit-learn).
 * z_j   = (x_j − mean_j) / sd_j, with sd from training (population sd, ddof = 0) and floored at 1e-12.
 */
export function fitTransform(kind: Representation, rows: Float64Array[], denom: Float64Array[]): FittedTransform {
  const p = rows[0]?.length ?? 0, N = rows.length;
  if (kind === 'tfidf') {
    const idf = new Float64Array(p);
    for (let j = 0; j < p; j++) {
      let df = 0;
      for (const r of rows) if (r[j] > 0) df++;
      idf[j] = Math.log((1 + N) / (1 + df)) + 1;
    }
    return { kind, idf };
  }
  if (kind === 'zscore') {
    const mean = new Float64Array(p), sd = new Float64Array(p);
    const relRows = rows.map((r, i) => rel(r, denom[i]));
    for (const r of relRows) for (let j = 0; j < p; j++) mean[j] += r[j] / N;
    for (const r of relRows) for (let j = 0; j < p; j++) sd[j] += (r[j] - mean[j]) ** 2 / N;
    for (let j = 0; j < p; j++) sd[j] = Math.max(Math.sqrt(sd[j]), 1e-12);
    return { kind, mean, sd };
  }
  return { kind };
}

export function applyTransform(t: FittedTransform, row: Float64Array, denom: Float64Array): Float64Array {
  switch (t.kind) {
    case 'counts': return row.slice();
    case 'binary': return row.map((v) => (v > 0 ? 1 : 0));
    case 'relative': return rel(row, denom);
    case 'tfidf': return rel(row, denom).map((v, j) => v * t.idf![j]);
    case 'zscore': return rel(row, denom).map((v, j) => (v - t.mean![j]) / t.sd![j]);
  }
}

/** True when the representation's values are non-negative integers (required by count models such as the Poisson). */
export const isCountRepresentation = (r: Representation) => r === 'counts';
