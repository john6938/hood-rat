/**
 * Mathematical and statistical correctness: every value here is compared
 * against tests/reference/values.json, produced independently by
 * scripts/reference_values.py (numpy, scipy, scikit-learn).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fitGaussian, fitKde, fitLogistic, gaussianLnLR, kdeLnLR, logisticLnLR, pav } from '../src/compute/calibrate';
import { auc, cllr, eer, minCllr, tippett } from '../src/compute/metrics';
import { fitPoissonBackground, poissonLnLR, poissonLogPmf } from '../src/compute/poisson';
import { applyTransform, buildVocabulary, countMatrix, fitTransform } from '../src/compute/represent';
import { createRng } from '../src/compute/rng';
import { cosine, cosineTerms, euclidean, manhattan } from '../src/compute/score';
import { distortText, extractFeatures, FUNCTION_WORDS, occurrences, truncateWords } from '../src/compute/text';

const R = JSON.parse(readFileSync(new URL('./reference/values.json', import.meta.url), 'utf8'));
const close = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('distances (vs numpy)', () => {
  const { x, y } = R.distance;
  it('cosine', () => close(cosine(x, y), R.distance.cosine, 1e-12));
  it('euclidean', () => close(euclidean(x, y), R.distance.euclidean, 1e-12));
  it('manhattan', () => close(manhattan(x, y), R.distance.manhattan, 1e-12));
  it('cosine terms sum to the cosine', () => close(cosineTerms(x, y).reduce((s, v) => s + v, 0), R.distance.cosine, 1e-12));
});

describe('representations', () => {
  it('TF-IDF idf matches scikit-learn (smooth_idf)', () => {
    const rows = (R.idf.counts as number[][]).map((r) => Float64Array.from(r));
    const t = fitTransform('tfidf', rows, rows.map((r) => r.map(() => 1)));
    (R.idf.idf as number[]).forEach((v, j) => close(t.idf![j], v, 1e-12));
  });
  it('z-scores of training rows have mean 0 and sd 1', () => {
    const rng = createRng(1);
    const rows = Array.from({ length: 20 }, () => Float64Array.from({ length: 5 }, () => rng.poisson(5)));
    const den = rows.map(() => new Float64Array(5).fill(100));
    const t = fitTransform('zscore', rows, den);
    const z = rows.map((r, i) => applyTransform(t, r, den[i]));
    for (let j = 0; j < 5; j++) {
      const m = z.reduce((s, r) => s + r[j], 0) / z.length;
      close(m, 0, 1e-9);
      close(Math.sqrt(z.reduce((s, r) => s + (r[j] - m) ** 2, 0) / z.length), 1, 1e-9);
    }
  });
  it('relative frequencies divide by the units of the feature type', () => {
    const t = fitTransform('relative', [], []);
    expect(Array.from(applyTransform(t, Float64Array.from([2, 3]), Float64Array.from([10, 30])))).toEqual([0.2, 0.1]);
  });
  it('vocabulary keeps the top-K n-grams but every closed-class feature', () => {
    const docs = ['the cat sat on the mat, and the dog sat.', 'a cat; a dog: the end!'].map((t) => extractFeatures(t, { word: { n: 1 }, punct: true, lowercase: true }));
    const v = buildVocabulary(docs, 2);
    expect(v.keys.filter((k) => k.startsWith('w1:'))).toEqual(['w1:the', 'w1:a']);
    expect(v.keys.filter((k) => k.startsWith('p:')).length).toBe(5);
    const m = countMatrix(docs, v);
    expect(m.rows[0][v.keys.indexOf('w1:the')]).toBe(3);
  });
});

describe('text features', () => {
  const text = 'The cat, the dog.\nThe END';
  it('character n-grams keep offsets and skip blank grams', () => {
    const f = extractFeatures(text, { char: { n: 3 }, lowercase: true });
    expect(f.counts.get('c3:the')).toBe(3);
    expect(occurrences(text, 'c3:the')).toEqual([[0, 3], [9, 12], [18, 21]]);
  });
  it('word n-grams, function words and punctuation', () => {
    const f = extractFeatures(text, { word: { n: 2 }, fw: true, punct: true, lowercase: true });
    expect(f.counts.get('w2:the cat')).toBe(1);
    expect(f.counts.get('fw:the')).toBe(3);
    expect(f.totals.fw).toBe(6);
    expect(f.counts.get('p:,')).toBe(1);
    expect(occurrences(text, 'w2:the dog')).toEqual([[9, 16]]);
  });
  it('function-word list has no duplicates', () => expect(new Set(FUNCTION_WORDS).size).toBe(FUNCTION_WORDS.length));
  it('text distortion masks non-kept words but keeps length and punctuation', () => {
    expect(distortText('The cat sat, the end.', new Set(['the']))).toBe('The *** ***, the ***.');
  });
  it('truncation keeps the first n words', () => expect(truncateWords('a b  c\nd e', 3)).toBe('a b  c'));
});

describe('logistic-regression calibration and fusion (vs scikit-learn, balanced weights, no penalty)', () => {
  it('one input', () => {
    const { ss, ds } = R.logistic;
    const m = fitLogistic([...ss, ...ds].map((v: number) => [v]), [...ss.map(() => 1), ...ds.map(() => 0)]);
    expect(m.converged).toBe(true);
    close(m.a, R.logistic.a, 1e-6); close(m.b[0], R.logistic.b, 1e-6);
  });
  it('two-input fusion', () => {
    const m = fitLogistic(R.fusion.x, R.fusion.y);
    close(m.a, R.fusion.a, 1e-6); close(m.b[0], R.fusion.b[0], 1e-6); close(m.b[1], R.fusion.b[1], 1e-6);
    close(logisticLnLR(m, [1, 2]), m.a + m.b[0] + 2 * m.b[1], 1e-12);
  });
  it('refuses data with one class only', () => expect(() => fitLogistic([[1], [2]], [1, 1])).toThrow());
  it('stays finite on perfectly separated data with a ridge', () => {
    const m = fitLogistic([[0], [1], [2], [3]], [0, 0, 1, 1], 1e-3);
    expect(Number.isFinite(m.b[0])).toBe(true);
  });
});

describe('density-ratio LRs (vs scipy)', () => {
  const { ss, ds } = R.logistic;
  it('Gaussian KDE with Scott bandwidth', () => {
    const m = fitKde(ss, ds);
    (R.kde.grid as number[]).forEach((g, i) => close(kdeLnLR(m, g), R.kde.lnLR[i], 1e-9));
  });
  it('Gaussian densities', () => {
    const m = fitGaussian(ss, ds);
    (R.gauss.grid as number[]).forEach((g, i) => close(gaussianLnLR(m, g), R.gauss.lnLR[i], 1e-9));
  });
});

describe('Poisson feature-based LR (vs scipy log-pmfs)', () => {
  const { mu, q, k, units, c } = R.poisson;
  const n = Float64Array.from(mu, () => units);
  it('closed form equals the difference of summed log-pmfs', () => {
    const r = poissonLnLR(Float64Array.from(q), n, Float64Array.from(k), n, { mu: Float64Array.from(mu) }, c);
    close(r.lnLR, R.poisson.lnLR, 1e-8);
    close(r.terms.reduce((s, v) => s + v, 0), r.lnLR, 1e-9);
  });
  it('log pmf', () => close(poissonLogPmf(3, 2), Math.log(8 * Math.exp(-2) / 6), 1e-12));
  it('background rates are smoothed', () => {
    const bg = fitPoissonBackground([Float64Array.from([0, 4])], [Float64Array.from([10, 10])]);
    close(bg.mu[0], 0.5 / 11, 1e-12); close(bg.mu[1], 4.5 / 11, 1e-12);
  });
});

describe('evaluation metrics (vs numpy / scikit-learn)', () => {
  const { ss, ds } = R.metrics;
  it('Cllr', () => close(cllr(ss, ds), R.metrics.cllr, 1e-10));
  it('PAV equals isotonic regression', () => {
    const p = pav([...ss, ...ds], [...ss.map(() => 1), ...ds.map(() => 0)]);
    (R.metrics.pav as number[]).forEach((v, i) => close(p[i], v, 1e-10));
  });
  it('minimum Cllr', () => close(minCllr(ss, ds).minCllr, R.metrics.minCllr, 1e-10));
  it('EER', () => close(eer(ss, ds), R.metrics.eer, 1e-10));
  it('AUC', () => close(auc(ss, ds), R.metrics.auc, 1e-10));
  it('Cllr of a system that always says LR = 1 is 1', () => close(cllr([0, 0], [0, 0, 0]), 1, 1e-12));
  it('min Cllr ≤ Cllr, and calibration does not change EER', () => {
    expect(minCllr(ss, ds).minCllr).toBeLessThanOrEqual(cllr(ss, ds));
    const shifted = (xs: number[]) => xs.map((v) => 2 * v + 1);
    close(eer(shifted(ss), shifted(ds)), eer(ss, ds), 1e-12);
    close(minCllr(shifted(ss), shifted(ds)).minCllr, minCllr(ss, ds).minCllr, 1e-10);
  });
  it('Tippett proportions', () => {
    const t = tippett([1, 2, 3], [-1, 0, 1, 2], [1]);
    expect(t[0]).toEqual({ x: 1, ss: 1, ds: 0.5 });
  });
  it('weights equal to 2 give the same Cllr as unweighted', () => close(cllr(ss, ds, ss.map(() => 2), ds.map(() => 2)), cllr(ss, ds), 1e-12));
});

describe('random numbers', () => {
  it('are reproducible from the seed', () => {
    const a = createRng(42), b = createRng(42);
    for (let i = 0; i < 5; i++) expect(a.next()).toBe(b.next());
  });
  it('have roughly the right moments', () => {
    const r = createRng(7), n = 20000;
    let g = 0, p = 0;
    for (let i = 0; i < n; i++) { g += r.gamma(3, 2); p += r.poisson(4); }
    close(g / n, 6, 0.15); close(p / n, 4, 0.08);
  });
});
