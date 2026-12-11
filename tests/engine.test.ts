/**
 * End-to-end execution on the built-in Enron corpus and on synthetic data:
 * reproducibility, absence of leakage between sets, and sanity of results.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { configFromPreset } from '../src/config/presets';
import { computationKey } from '../src/config/schema';
import { authorBootstrap, type Dataset, makePairs, runExperiment, splitAuthors } from '../src/engine/experiment';
import { assess } from '../src/rules/engine';

const enron = JSON.parse(readFileSync(new URL('../public/corpus/enron.json', import.meta.url), 'utf8'));
const data: Dataset = { id: 'enron', name: 'Enron', authors: enron.authors.map((a: { id: string; docs: string[] }) => ({ id: a.id, docs: a.docs })) };

describe('split and pairs', () => {
  it('splits 120 authors 84 / 24 / 12, disjoint and reproducible', () => {
    const s = splitAuthors(120, [0.7, 0.2, 0.1], 1);
    expect([s.train.length, s.cal.length, s.test.length]).toEqual([84, 24, 12]);
    expect(new Set([...s.train, ...s.cal, ...s.test]).size).toBe(120);
    expect(splitAuthors(120, [0.7, 0.2, 0.1], 1)).toEqual(s);
    expect(splitAuthors(120, [0.7, 0.2, 0.1], 2)).not.toEqual(s);
  });
  it('makes every same-author pair and caps different-author pairs', () => {
    const docs = [0, 0, 0, 1, 1, 2].map((author) => ({ author, fc: { counts: new Map(), totals: {} } }));
    const p = makePairs(docs, 100, 1);
    expect(p.ss.length).toBe(4);
    expect(p.ds.length).toBe(11);
    expect(makePairs(docs, 5, 1).ds.length).toBe(5);
    expect(p.ds.every((x) => x.a !== x.b)).toBe(true);
  });
});

describe('Enron execution', () => {
  for (const id of ['ishihara-score', 'carne-poisson', 'hybrid-fusion', 'score-char']) {
    it(`${id}: runs, discriminates better than chance, and is reproducible`, () => {
      const c = configFromPreset(id);
      c.decisions.performance.selected = c.decisions.performance.selected.filter((x) => x !== 'bootstrap');
      expect(assess(c).blockers).toEqual([]);
      const r = runExperiment(c, data);
      console.log(id, JSON.stringify({ cllr: r.summary.cllr.toFixed(3), min: r.summary.minCllr.toFixed(3), eer: r.summary.eer.toFixed(3), nSS: r.summary.nSS, nDS: r.summary.nDS, case: r.case?.log10LR.toFixed(2), ms: r.timingMs }));
      expect(r.key).toBe(computationKey(c));
      expect(r.summary.eer).toBeLessThan(0.4);
      expect(r.summary.minCllr).toBeLessThan(r.summary.cllr + 1e-9);
      const overlap = r.split.test.filter((a) => r.split.train.includes(a) || r.split.cal.includes(a));
      expect(overlap).toEqual([]);
      expect(r.case?.truth).toBe('same');
      const again = runExperiment(c, data);
      expect(again.test.ssLog10).toEqual(r.test.ssLog10);
    }, 120_000);
  }
  it('leakage makes results look better than they are (or no worse)', () => {
    const c = configFromPreset('score-char');
    c.decisions.performance.selected = ['cllr'];
    const honest = runExperiment(c, data);
    c.decisions.validation.selected = ['same-data'];
    const leaky = runExperiment(c, data);
    expect(leaky.test.leakage).toBe(true);
    expect(leaky.summary.cllr).toBeLessThanOrEqual(honest.summary.cllr + 0.05);
  }, 120_000);
});

describe('simulation', () => {
  it('runs on synthetic counts with a feature-based Poisson system', () => {
    const c = configFromPreset('feature-fw');
    c.data.mode = 'simulation';
    c.decisions.features.selected = ['synthetic'];
    c.decisions.population.selected = ['synthetic'];
    expect(assess(c).blockers).toEqual([]);
    const r = runExperiment(c, null);
    expect(r.mode).toBe('simulation');
    expect(r.summary.eer).toBeLessThan(0.3);
  });
  it('blocks execution when a method is only described', () => {
    expect(assess(configFromPreset('nini-lambdag')).blockers.length).toBeGreaterThan(0);
  });
});

describe('bootstrap', () => {
  it('gives an interval that contains the point estimate', () => {
    const c = configFromPreset('score-char');
    c.decisions.performance.selected = ['cllr'];
    const r = runExperiment(c, data);
    const pairs = { ss: r.test.ssAuthor.map((a) => ({ a, k: 0, q: 0 })), ds: r.test.dsA.map((a, i) => ({ a, b: r.test.dsB[i], k: 0, q: 0 })) };
    const b = authorBootstrap(r.test.ssLog10, r.test.dsLog10, pairs, 100, 9);
    expect(b.cllr[0]).toBeLessThanOrEqual(r.summary.cllr);
    expect(b.cllr[1]).toBeGreaterThanOrEqual(r.summary.cllr);
  }, 120_000);
});
