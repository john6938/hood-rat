/**
 * Closed-set attribution panels: the ranked candidates for the case (Forensic view)
 * and the validation of attribution over all test documents (Evaluation view).
 */
import type { ClosedSetResult } from '../engine/experiment';
import { figure, SA } from '../ui/charts';
import { fmt, fmtInt, fmtLR, h, s } from '../ui/dom';
import type { ViewCtx } from './context';

type Badge = 'simulation' | 'empirical';
const pctText = (p: number) => (p >= 0.995 ? '>99%' : p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`);

/** Horizontal bars: each candidate's probability (equal priors, author assumed in the set). */
function rankingChart(cs: NonNullable<ClosedSetResult['case']>): SVGSVGElement {
  const rows = cs.ranked, ROW = 26, LABEL = 190, BAR = 300, W = LABEL + BAR + 70, H = rows.length * ROW + 24;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart chart-ranking', role: 'img', 'aria-label': 'Probability of each candidate' });
  svg.append(s('line', { x1: LABEL, x2: LABEL, y1: 4, y2: H - 20, stroke: '#888' }));
  rows.forEach((r, i) => {
    const y = 6 + i * ROW, w = Math.max(2, r.posterior * BAR), truth = r.author === cs.trueAuthor;
    const tip = `${r.name}: probability ${pctText(r.posterior)}; LR against the population ${fmtLR(r.log10LR)} (log₁₀ ${fmt(r.log10LR, 2)})${truth ? '. The true author.' : ''}`;
    svg.append(s('g', { class: 'rank-row', 'data-tip': tip, tabindex: '0' },
      s('rect', { x: 0, y: y - 3, width: W, height: ROW, fill: 'transparent' }),
      s('text', { x: LABEL - 8, y: y + 13, 'text-anchor': 'end', class: `tick-label${truth ? ' truth' : ''}` }, `${i + 1}. ${r.name}${truth ? ' ✓' : ''}`),
      s('rect', { x: LABEL, y: y + 2, width: w, height: ROW - 10, rx: 4, fill: SA, opacity: i === 0 ? 1 : 0.65 }),
      i < 3 ? s('text', { x: LABEL + w + 6, y: y + 13, class: 'value-label' }, pctText(r.posterior)) : null));
  });
  svg.append(s('text', { x: LABEL, y: H - 4, class: 'axis-title' }, 'Probability if the author is one of the candidates (equal priors)'));
  return svg;
}

export function closedSetCaseCard(c: ViewCtx): HTMLElement | null {
  const cs = c.r?.closedSet;
  if (!cs?.case || !cs.case.ranked.length) return null;
  const top = cs.case.ranked[0], second = cs.case.ranked[1];
  const truthRank = cs.case.trueAuthor ? cs.case.ranked.findIndex((r) => r.author === cs.case!.trueAuthor) + 1 : 0;
  const badge = c.cfg.data.mode as Badge;
  return h('section', { class: 'card' },
    h('h3', null, 'Closed-set attribution'),
    h('p', null, `Compared with each of the ${cs.candidates.length} candidates, the questioned text points most to `, h('strong', null, top.name),
      second ? ` (${pctText(top.posterior)}). Against the runner-up, ${second.name}, the evidence is about ${fmtLR(top.log10LR - second.log10LR)} times more probable if ${top.name} wrote it.` : '.'),
    figure({ title: 'Candidates ranked', badge, chart: rankingChart(cs.case),
      caption: `Each bar is a candidate’s probability, assuming the author is one of these ${cs.candidates.length} people and each was equally likely beforehand. ${cs.exact ? 'Exact for this feature-based model with LRs used directly.' : 'Approximate: with a score-based or calibrated system the LRs do not share one denominator.'}${truthRank ? ` Teaching note: the true author (✓) is ranked ${truthRank} of ${cs.case.ranked.length}.` : ''}`,
      table: { head: ['Rank', 'Candidate', 'log10 LR vs population', 'Probability'], rows: cs.case.ranked.map((r, i) => [i + 1, r.name + (r.author === cs.case!.trueAuthor ? ' (true author)' : ''), r.log10LR, r.posterior]) },
      file: 'closed-set-ranking' }),
    h('p', { class: 'small muted' }, 'These probabilities are not the probability that a suspect wrote the text in a real case: they rest on two assumptions the analyst cannot make for the court — that the author is in the set, and that every candidate is equally likely. The LRs between candidates do not need the second assumption.'));
}

/** Confusion matrix: rows are true authors, columns the top-ranked candidate; shade = share of the row. */
function confusionChart(cs: ClosedSetResult, names: Record<string, string>): SVGSVGElement {
  const n = cs.candidates.length, CELL = Math.max(18, Math.min(30, Math.floor(360 / n))), LABEL = 170, TOP = 42;
  const W = LABEL + n * CELL + 10, H = TOP + n * CELL + 34;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart chart-confusion', role: 'img', 'aria-label': 'Confusion matrix of closed-set attribution' });
  cs.candidates.forEach((_, j) => svg.append(s('text', { x: LABEL + j * CELL + CELL / 2, y: TOP - 8, 'text-anchor': 'middle', class: 'tick-label' }, String(j + 1))));
  cs.confusion.forEach((row, i) => {
    const total = row.reduce((x, y) => x + y, 0);
    svg.append(s('text', { x: LABEL - 6, y: TOP + i * CELL + CELL / 2 + 4, 'text-anchor': 'end', class: 'tick-label' }, `${i + 1}. ${names[cs.candidates[i]] ?? cs.candidates[i]}`));
    row.forEach((k, j) => {
      const share = total ? k / total : 0;
      const tip = `${names[cs.candidates[i]] ?? cs.candidates[i]}: ${k} of ${total} documents attributed to ${names[cs.candidates[j]] ?? cs.candidates[j]}${i === j ? ' (correct)' : ''}`;
      svg.append(s('g', { 'data-tip': tip },
        s('rect', { x: LABEL + j * CELL + 1, y: TOP + i * CELL + 1, width: CELL - 2, height: CELL - 2, rx: 3, fill: k ? SA : '#3a3a3a', 'fill-opacity': k ? 0.18 + 0.82 * share : 1, stroke: i === j ? '#f0f0f0' : 'none', 'stroke-opacity': 0.35 }),
        k ? s('text', { x: LABEL + j * CELL + CELL / 2, y: TOP + i * CELL + CELL / 2 + 4, 'text-anchor': 'middle', class: share > 0.55 ? 'cell-label dark' : 'cell-label' }, String(k)) : null));
    });
  });
  svg.append(s('text', { x: LABEL + (n * CELL) / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis-title' }, 'Attributed to (candidate number); outlined: correct'));
  svg.append(s('text', { x: LABEL + (n * CELL) / 2, y: 12, 'text-anchor': 'middle', class: 'axis-title' }, 'Rows: true author'));
  return svg;
}

export function closedSetEvaluation(c: ViewCtx, badge: Badge): HTMLElement | null {
  const cs = c.r?.closedSet;
  if (!cs || !cs.nQuestioned) return null;
  const names = c.r!.authorNames ?? {};
  const chance = 1 / cs.candidates.length;
  const tile = (name: string, value: string, sub: string, tip: string) => h('div', { class: 'tile tile-both', 'data-tip': tip }, h('div', { class: 'tile-name' }, name), h('div', { class: 'tile-value' }, value), h('div', { class: 'tile-ci' }, sub));
  return h('section', { class: 'closed-set-eval' },
    h('h3', { class: 'sub-title' }, 'Closed-set attribution'),
    h('p', { class: 'small muted' }, `Every test document is attributed in turn to one of the ${cs.candidates.length} test authors, each represented by ${c.cfg.data.known === 'all' ? 'all of their other documents' : 'one other document'}. ${cs.skipped ? `${cs.skipped} documents were skipped because their author had no other document. ` : ''}${cs.exact ? '' : 'Probabilities are approximate for this (score-based or calibrated) system.'}`),
    h('div', { class: 'tiles' },
      tile('Accuracy', pctText(cs.accuracy), `chance ${pctText(chance)} · ${fmtInt(cs.nQuestioned)} documents`, 'Share of test documents whose true author was ranked first.'),
      tile('Log-loss', `${fmt(cs.logLoss, 2)} bits`, `guessing ${fmt(cs.chanceLogLoss, 2)} bits`, 'Average −log₂ of the probability given to the true author. Lower is better; it rewards confident correct answers and punishes confident wrong ones. Guessing scores log₂ of the number of candidates.')),
    h('div', { class: 'fig-grid' }, figure({ title: 'Confusion matrix', badge, chart: confusionChart(cs, names),
      caption: 'Each row is a true author; the shade shows where that author’s documents were attributed. A strong diagonal means correct attributions; off-diagonal cells show which authors are confused.',
      table: { head: ['True author', ...cs.candidates.map((_, j) => String(j + 1))], rows: cs.confusion.map((row, i) => [`${i + 1}. ${names[cs.candidates[i]] ?? cs.candidates[i]}`, ...row]) },
      file: 'closed-set-confusion' })));
}
