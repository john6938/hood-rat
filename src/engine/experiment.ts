/**
 * Executes a configured LR system: split → confound control → features →
 * representation → model/score → LR estimation → validation metrics → case LR.
 * Pure function of (configuration, data); every random step uses the recorded
 * seed, so a configuration plus its data reproduce the same numbers.
 */
import { caseKey, computationKey, type Config } from '../config/schema';
import { fitGaussian, fitKde, fitLogistic, gaussianLnLR, kdeLnLR, LN10, logisticLnLR, type LogisticModel } from '../compute/calibrate';
import { cllr, eer, minCllr, type Summary, summarise } from '../compute/metrics';
import { fitPoissonBackground, poissonLnLR } from '../compute/poisson';
import { applyTransform, buildVocabulary, countMatrix, type FittedTransform, fitTransform, type Representation, type Vocabulary } from '../compute/represent';
import { createRng } from '../compute/rng';
import { SCORE_FUNCTIONS, type ScoreFunction } from '../compute/score';
import { distortText, extractFeatures, type FeatureCounts, type FeatureSpec, topWords, truncateWords } from '../compute/text';
import { first, has, param } from '../kb/params';
import { generatePipeline, nodeSignature } from '../pipeline/generate';
import { simulateCorpus } from './simulate';

/** `id` is the stable key (saved in configurations); `name` is shown to users (defaults to the id). */
export interface TextAuthor { id: string; name?: string; docs: string[] }
export interface Dataset { id: string; name: string; authors: TextAuthor[] }

export interface PairSet {
  /** Index of the known and questioned document, and author index, for each pair. */
  ss: { k: number; q: number; a: number }[];
  ds: { k: number; q: number; a: number; b: number }[];
}

export interface Calibration {
  method: string;
  logistic?: LogisticModel;
  kde?: { hSS: number; hDS: number };
  gaussian?: { mSS: number; sSS: number; mDS: number; sDS: number };
  /** Calibration inputs (scores, or uncalibrated ln LRs) by class, for plotting. */
  inSS: number[];
  inDS: number[];
  /** Second input of a fused system (score branch). */
  inSS2?: number[];
  inDS2?: number[];
}

export interface CaseResult {
  key: string;
  qLabel: string;
  kLabel: string;
  /** Where the case texts came from: two test-set documents (with authors and 1-based document numbers) or texts supplied by the user. */
  source: 'test' | 'custom';
  q?: { author: string; name: string; doc: number };
  k?: { author: string; name: string; doc: number };
  truth?: 'same' | 'different';
  /** Processed texts (after confound control) and raw texts, when the data are texts. */
  qText?: string; kText?: string; qRaw?: string; kRaw?: string;
  qCounts: number[]; kCounts: number[]; qUnits: number[]; kUnits: number[];
  qVec?: number[]; kVec?: number[];
  score?: number;
  uncalibratedLnLR?: number;
  poissonTerms?: number[];
  log10LR: number;
}

export interface ExperimentResult {
  key: string;
  mode: Config['data']['mode'];
  configName: string;
  created: string;
  seed: number;
  datasetName: string;
  split: { train: string[]; cal: string[]; test: string[] };
  /** All author ids, indexed as in the pair records. */
  authors: string[];
  /** Display names by author id (equal to the id when the corpus has no names). */
  authorNames: Record<string, string>;
  docsPerSet: { train: number; cal: number; test: number };
  vocab: Vocabulary;
  transform: { kind: Representation; idf?: number[]; mean?: number[]; sd?: number[] };
  /** Training-set mean and sd of relative frequencies per vocabulary feature (population distribution). */
  population: { mean: number[]; sd: number[]; mu?: number[]; perDoc: number[][] };
  scoreFn?: ScoreFunction;
  higherIsSimilar?: boolean;
  calibration: Calibration;
  test: { ssLog10: number[]; dsLog10: number[]; ssIn: number[]; dsIn: number[]; ssAuthor: number[]; dsA: number[]; dsB: number[]; leakage: boolean };
  summary: Summary;
  bootstrap?: { reps: number; cllr: [number, number]; eer: [number, number]; minCllr: [number, number] };
  case?: CaseResult;
  nodeSignatures: Record<string, string>;
  warnings: string[];
  timingMs: number;
}

export type Progress = (fraction: number, label: string) => void;

interface Doc { author: number; text?: string; raw?: string; fc: FeatureCounts }

const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;

export function featureSpec(c: Config): FeatureSpec {
  return {
    char: has(c, 'features', 'char-ngrams') ? { n: param<number>(c, 'features', 'char.n') } : undefined,
    word: has(c, 'features', 'word-ngrams') ? { n: param<number>(c, 'features', 'word.n') } : undefined,
    fw: has(c, 'features', 'function-words'),
    punct: has(c, 'features', 'punctuation'),
    lowercase: param<boolean>(c, 'features', 'lowercase'),
  };
}

/** Seeded author split into train / calibration / test (proportions from the configuration). */
export function splitAuthors(n: number, split: [number, number, number], seed: number) {
  const idx = createRng(seed).shuffle(Array.from({ length: n }, (_, i) => i));
  const nTrain = Math.round(n * split[0]), nCal = Math.round(n * split[1]);
  return { train: idx.slice(0, nTrain), cal: idx.slice(nTrain, nTrain + nCal), test: idx.slice(nTrain + nCal) };
}

/** All same-author document pairs, and different-author pairs (all, or a seeded sample of `cap`). */
export function makePairs(docs: Doc[], cap: number, seed: number): PairSet {
  const ss: PairSet['ss'] = [], ds: PairSet['ds'] = [];
  for (let i = 0; i < docs.length; i++) for (let j = i + 1; j < docs.length; j++) {
    if (docs[i].author === docs[j].author) ss.push({ k: i, q: j, a: docs[i].author });
  }
  const totalDS = (docs.length * (docs.length - 1)) / 2 - ss.length;
  if (totalDS <= cap) {
    for (let i = 0; i < docs.length; i++) for (let j = i + 1; j < docs.length; j++) {
      if (docs[i].author !== docs[j].author) ds.push({ k: i, q: j, a: docs[i].author, b: docs[j].author });
    }
  } else {
    const rng = createRng(seed ^ 0xda), seen = new Set<number>();
    while (ds.length < cap) {
      const i = rng.int(docs.length), j = rng.int(docs.length);
      if (docs[i].author === docs[j].author) continue;
      const lo = Math.min(i, j), hi = Math.max(i, j), key = lo * docs.length + hi;
      if (seen.has(key)) continue;
      seen.add(key);
      ds.push({ k: lo, q: hi, a: docs[lo].author, b: docs[hi].author });
    }
  }
  return { ss, ds };
}

export function runExperiment(c: Config, data: Dataset | null, progress: Progress = () => {}, customCase?: { q: string; k: string }): ExperimentResult {
  const t0 = Date.now(), warnings: string[] = [];
  const simulation = c.data.mode === 'simulation';
  const arch = first(c, 'architecture')!, est = first(c, 'estimation')!, repr = first(c, 'representation') as Representation;
  const useF = arch === 'feature' || arch === 'hybrid', useS = arch === 'score' || arch === 'hybrid';
  const sFn = c.decisions.modelling.selected.find((m) => m in SCORE_FUNCTIONS) as ScoreFunction | undefined;
  const leakage = first(c, 'validation') === 'same-data';

  // ---------------------------------------------------------------- data and split
  progress(0.02, 'Splitting authors');
  const authorNames: Record<string, string> = {};
  const nameOf = (id: string) => authorNames[id] ?? id;
  let authorIds: string[], textDocs: { author: number; text: string }[] = [], synthDocs: { author: number; fc: FeatureCounts }[] = [];
  if (simulation) {
    const sim = simulateCorpus(c.data.simulation, c.data.seed);
    authorIds = sim.map((a) => a.id);
    sim.forEach((a, i) => a.docs.forEach((fc) => synthDocs.push({ author: i, fc })));
  } else {
    if (!data) throw new Error('No corpus loaded.');
    authorIds = data.authors.map((a) => a.id);
    data.authors.forEach((a) => { if (a.name) authorNames[a.id] = a.name; });
    data.authors.forEach((a, i) => a.docs.forEach((text) => textDocs.push({ author: i, text })));
  }
  const sp = splitAuthors(authorIds.length, c.data.split, c.data.seed);
  if (sp.cal.length < 2 || sp.test.length < 2) throw new Error('The split leaves fewer than two calibration or test authors. Use more authors or larger proportions.');
  const setOf = new Map<number, 'train' | 'cal' | 'test'>();
  sp.train.forEach((a) => setOf.set(a, 'train')); sp.cal.forEach((a) => setOf.set(a, 'cal')); sp.test.forEach((a) => setOf.set(a, 'test'));

  // ---------------------------------------------------------------- confound control (texts only)
  const fixedLen = has(c, 'confounding', 'fixed-length') ? param<number>(c, 'confounding', 'length') : 0;
  const masking = has(c, 'confounding', 'topic-masking');
  let keep: Set<string> | null = null;
  const process = (raw: string) => {
    let t = fixedLen ? truncateWords(raw, fixedLen) : raw;
    if (keep) t = distortText(t, keep);
    return t;
  };
  if (masking && !simulation) {
    progress(0.05, 'Finding frequent words for masking (training texts)');
    const trainTexts = textDocs.filter((d) => setOf.get(d.author) === 'train').map((d) => (fixedLen ? truncateWords(d.text, fixedLen) : d.text));
    keep = new Set(topWords(trainTexts, param<number>(c, 'confounding', 'keep')));
  }

  // ---------------------------------------------------------------- features
  const spec = featureSpec(c);
  const docs: Doc[] = simulation
    ? synthDocs.map((d) => ({ author: d.author, fc: d.fc }))
    : textDocs.map((d, i) => {
      if (i % 50 === 0) progress(0.08 + 0.4 * (i / textDocs.length), 'Extracting features');
      const text = process(d.text);
      return { author: d.author, text, raw: d.text, fc: extractFeatures(text, spec) };
    });
  const bySet = (s: 'train' | 'cal' | 'test') => docs.filter((d) => setOf.get(d.author) === s);
  const trainDocs = bySet('train'), calDocs = bySet('cal'), testDocs = bySet('test');

  progress(0.5, 'Choosing vocabulary (training texts)');
  const vocab = buildVocabulary(trainDocs.map((d) => d.fc), param<number>(c, 'features', 'topK'));
  if (!vocab.keys.length) throw new Error('No features were found in the training texts.');
  const toMatrix = (ds: Doc[]) => countMatrix(ds.map((d) => d.fc), vocab);
  const mTrain = toMatrix(trainDocs), mCal = toMatrix(calDocs), mTest = toMatrix(testDocs);

  // ---------------------------------------------------------------- representation (fitted on training only)
  progress(0.55, 'Fitting representation (training texts)');
  const tf: FittedTransform = fitTransform(repr, mTrain.rows, mTrain.denom);
  const vec = (m: ReturnType<typeof toMatrix>) => m.rows.map((r, i) => applyTransform(tf, r, m.denom[i]));
  const vCal = vec(mCal), vTest = vec(mTest);
  const relTrain = mTrain.rows.map((r, i) => applyTransform({ kind: 'relative' }, r, mTrain.denom[i]));
  const p = vocab.keys.length;
  const popMean = Array.from({ length: p }, (_, j) => mean(relTrain.map((r) => r[j])));
  const popSd = popMean.map((m, j) => Math.sqrt(relTrain.reduce((s, r) => s + (r[j] - m) ** 2, 0) / relTrain.length));
  const bg = useF ? fitPoissonBackground(mTrain.rows, mTrain.denom) : null;
  const shrink = param<number>(c, 'modelling', 'poisson.c');

  // ---------------------------------------------------------------- comparisons
  const cap = c.data.maxDifferentPairs;
  progress(0.6, 'Scoring calibration pairs');
  const pCal = makePairs(calDocs, cap, c.data.seed + 1);
  const pTest = leakage ? pCal : makePairs(testDocs, cap, c.data.seed + 2);
  if (!pCal.ss.length || !pTest.ss.length) throw new Error('No same-author pairs: every author needs at least two documents.');
  const fOut = (m: ReturnType<typeof toMatrix>, k: number, q: number) => poissonLnLR(m.rows[q], m.denom[q], m.rows[k], m.denom[k], bg!, shrink).lnLR;
  const sOut = (v: Float64Array[], k: number, q: number) => SCORE_FUNCTIONS[sFn!].fn(v[q], v[k]);
  const inputs = (m: ReturnType<typeof toMatrix>, v: Float64Array[], ps: PairSet) => {
    const one = (k: number, q: number) => (useF ? fOut(m, k, q) : sOut(v, k, q));
    const two = (k: number, q: number) => sOut(v, k, q);
    return {
      ss: ps.ss.map((x) => one(x.k, x.q)), ds: ps.ds.map((x) => one(x.k, x.q)),
      ss2: arch === 'hybrid' ? ps.ss.map((x) => two(x.k, x.q)) : undefined, ds2: arch === 'hybrid' ? ps.ds.map((x) => two(x.k, x.q)) : undefined,
    };
  };
  const iCal = inputs(mCal, vCal, pCal);
  progress(0.7, 'Scoring test pairs');
  const iTest = leakage ? iCal : inputs(mTest, vTest, pTest);

  // ---------------------------------------------------------------- LR estimation (fitted on calibration only)
  progress(0.8, 'Fitting calibration');
  const calib: Calibration = { method: est, inSS: iCal.ss, inDS: iCal.ds, inSS2: iCal.ss2, inDS2: iCal.ds2 };
  let toLn: (x: number, x2?: number) => number;
  const labels: (0 | 1)[] = [...iCal.ss.map(() => 1 as const), ...iCal.ds.map(() => 0 as const)];
  if (est === 'logistic') {
    const m = fitLogistic([...iCal.ss, ...iCal.ds].map((x) => [x]), labels, 1e-6);
    calib.logistic = m; toLn = (x) => logisticLnLR(m, [x]);
    if (!m.converged) warnings.push('Logistic calibration did not fully converge.');
  } else if (est === 'fusion') {
    const X = [...iCal.ss.map((x, i) => [x, iCal.ss2![i]]), ...iCal.ds.map((x, i) => [x, iCal.ds2![i]])];
    const m = fitLogistic(X, labels, 1e-6);
    calib.logistic = m; toLn = (x, x2) => logisticLnLR(m, [x, x2!]);
  } else if (est === 'kde') {
    const m = fitKde(iCal.ss, iCal.ds, param<number>(c, 'estimation', 'kde.bw'));
    calib.kde = { hSS: m.hSS, hDS: m.hDS }; toLn = (x) => kdeLnLR(m, x);
  } else if (est === 'gaussian') {
    const m = fitGaussian(iCal.ss, iCal.ds);
    calib.gaussian = m; toLn = (x) => gaussianLnLR(m, x);
  } else if (est === 'direct') {
    toLn = (x) => x;
  } else throw new Error(`LR estimation method “${est}” is not executable.`);

  const ssLog10 = iTest.ss.map((x, i) => toLn(x, iTest.ss2?.[i]) / LN10);
  const dsLog10 = iTest.ds.map((x, i) => toLn(x, iTest.ds2?.[i]) / LN10);
  const clamp = (v: number) => Math.max(-30, Math.min(30, v));
  const ssC = ssLog10.map(clamp), dsC = dsLog10.map(clamp);
  if (ssC.some((v, i) => v !== ssLog10[i]) || dsC.some((v, i) => v !== dsLog10[i])) warnings.push('Some log₁₀ LRs exceeded ±30 and were capped for display and metrics.');

  progress(0.86, 'Computing performance');
  const summary = summarise(ssC, dsC);
  let bootstrap: ExperimentResult['bootstrap'];
  if (has(c, 'performance', 'bootstrap')) {
    const reps = param<number>(c, 'performance', 'bootstrap.reps');
    bootstrap = authorBootstrap(ssC, dsC, pTest, reps, c.data.seed + 3, (f) => progress(0.86 + 0.1 * f, 'Bootstrap intervals'));
  }

  // ---------------------------------------------------------------- case
  progress(0.97, 'Evaluating the case');
  let caseResult: CaseResult | undefined;
  try {
    let q: Doc, k: Doc, qLabel: string, kLabel: string, truth: CaseResult['truth'], qInfo: CaseResult['q'] = undefined, kInfo: CaseResult['k'] = undefined;
    if (c.data.case.source === 'custom') {
      if (simulation || !customCase) throw new Error('No case texts supplied.');
      q = { author: -1, raw: customCase.q, text: process(customCase.q), fc: extractFeatures(process(customCase.q), spec) };
      k = { author: -2, raw: customCase.k, text: process(customCase.k), fc: extractFeatures(process(customCase.k), spec) };
      qLabel = 'Questioned text (supplied)'; kLabel = 'Known text (supplied)';
    } else {
      const testAuthors = sp.test.map((a) => authorIds[a]);
      const qa = c.data.case.questionedAuthor && testAuthors.includes(c.data.case.questionedAuthor) ? c.data.case.questionedAuthor : testAuthors[0];
      const ka = c.data.case.knownAuthor && testAuthors.includes(c.data.case.knownAuthor) ? c.data.case.knownAuthor : qa;
      const qDocs = testDocs.filter((d) => authorIds[d.author] === qa), kDocs = testDocs.filter((d) => authorIds[d.author] === ka);
      const qi = Math.min(c.data.case.questionedDoc ?? 1, qDocs.length - 1);
      let ki = Math.min(c.data.case.knownDoc ?? 0, kDocs.length - 1);
      if (qa === ka && ki === qi) ki = qi === 0 ? 1 : 0;
      q = qDocs[qi]; k = kDocs[ki];
      qLabel = `${nameOf(qa)} · document ${qi + 1}`; kLabel = `${nameOf(ka)} · document ${ki + 1}`; truth = qa === ka ? 'same' : 'different';
      qInfo = { author: qa, name: nameOf(qa), doc: qi + 1 }; kInfo = { author: ka, name: nameOf(ka), doc: ki + 1 };
    }
    const m = countMatrix([k.fc, q.fc], vocab);
    const [kv, qv] = m.rows.map((r, i) => applyTransform(tf, r, m.denom[i]));
    let x1: number, x2: number | undefined, terms: Float64Array | undefined, score: number | undefined, unc: number | undefined;
    if (useF) { const r = poissonLnLR(m.rows[1], m.denom[1], m.rows[0], m.denom[0], bg!, shrink); unc = r.lnLR; terms = r.terms; }
    if (useS) score = SCORE_FUNCTIONS[sFn!].fn(qv, kv);
    if (arch === 'hybrid') { x1 = unc!; x2 = score; } else x1 = useF ? unc! : score!;
    caseResult = {
      key: caseKey(c), qLabel, kLabel, truth, source: c.data.case.source, q: qInfo, k: kInfo, qText: q.text, kText: k.text, qRaw: q.raw, kRaw: k.raw,
      qCounts: Array.from(m.rows[1]), kCounts: Array.from(m.rows[0]), qUnits: Array.from(m.denom[1]), kUnits: Array.from(m.denom[0]),
      qVec: Array.from(qv), kVec: Array.from(kv), score, uncalibratedLnLR: unc, poissonTerms: terms && Array.from(terms),
      log10LR: clamp(toLn(x1, x2) / LN10),
    };
  } catch (e) {
    warnings.push(`Case not evaluated: ${(e as Error).message}`);
  }

  const pipeline = generatePipeline(c);
  progress(1, 'Done');
  return {
    key: computationKey(c), mode: c.data.mode, configName: c.meta.name, created: new Date().toISOString(), seed: c.data.seed,
    datasetName: simulation ? 'Synthetic corpus' : data!.name,
    split: { train: sp.train.map((a) => authorIds[a]), cal: sp.cal.map((a) => authorIds[a]), test: sp.test.map((a) => authorIds[a]) },
    authors: authorIds,
    authorNames: Object.fromEntries(authorIds.map((id) => [id, nameOf(id)])),
    docsPerSet: { train: trainDocs.length, cal: calDocs.length, test: testDocs.length },
    vocab,
    transform: { kind: tf.kind, idf: tf.idf && Array.from(tf.idf), mean: tf.mean && Array.from(tf.mean), sd: tf.sd && Array.from(tf.sd) },
    population: { mean: popMean, sd: popSd, mu: bg ? Array.from(bg.mu) : undefined, perDoc: relTrain.slice(0, 400).map((r) => Array.from(r)) },
    scoreFn: sFn, higherIsSimilar: sFn ? SCORE_FUNCTIONS[sFn].higherIsSimilar : undefined,
    calibration: calib,
    test: { ssLog10: ssC, dsLog10: dsC, ssIn: iTest.ss, dsIn: iTest.ds, ssAuthor: pTest.ss.map((x) => x.a), dsA: pTest.ds.map((x) => x.a), dsB: pTest.ds.map((x) => x.b), leakage },
    summary, bootstrap, case: caseResult,
    nodeSignatures: Object.fromEntries(pipeline.nodes.map((n) => [n.id, nodeSignature(c, n)])),
    warnings, timingMs: Date.now() - t0,
  };
}

/**
 * Author-level bootstrap: resample test authors with replacement. A same-author
 * pair is weighted by its author's multiplicity; a different-author pair by the
 * product of its two authors' multiplicities. Percentile 95% intervals.
 */
export function authorBootstrap(ss: number[], ds: number[], pairs: PairSet, reps: number, seed: number, progress: (f: number) => void = () => {}) {
  const authors = [...new Set([...pairs.ss.map((x) => x.a), ...pairs.ds.flatMap((x) => [x.a, x.b])])];
  const rng = createRng(seed), cl: number[] = [], er: number[] = [], mc: number[] = [];
  for (let r = 0; r < reps; r++) {
    if (r % 20 === 0) progress(r / reps);
    const mult = new Map<number, number>();
    for (let i = 0; i < authors.length; i++) { const a = authors[rng.int(authors.length)]; mult.set(a, (mult.get(a) ?? 0) + 1); }
    const wSS = pairs.ss.map((x) => mult.get(x.a) ?? 0), wDS = pairs.ds.map((x) => (mult.get(x.a) ?? 0) * (mult.get(x.b) ?? 0));
    if (!wSS.some((w) => w > 0) || !wDS.some((w) => w > 0)) continue;
    cl.push(cllr(ss, ds, wSS, wDS)); er.push(eer(ss, ds, wSS, wDS)); mc.push(minCllr(ss, ds, wSS, wDS).minCllr);
  }
  const ci = (xs: number[]): [number, number] => { const s = [...xs].sort((a, b) => a - b); return [s[Math.floor(0.025 * (s.length - 1))], s[Math.ceil(0.975 * (s.length - 1))]]; };
  return { reps: cl.length, cllr: ci(cl), eer: ci(er), minCllr: ci(mc) };
}
