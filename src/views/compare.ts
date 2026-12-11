/** Comparison of two configurations: decisions, pipelines, assumptions, formulas and performance. */
import { run } from '../app/runner';
import { duplicate, result, setCompare, state, switchTo } from '../app/store';
import type { Config } from '../config/schema';
import { DECISIONS, STAGES } from '../kb/decisions';
import { optName, assess } from '../rules/engine';
import { generatePipeline } from '../pipeline/generate';
import { fmt, h, icon } from '../ui/dom';
import { tex } from '../ui/math';
import { pipelineSvg, STAGE_COLOURS } from './pipeline';

/** Differences in data or evaluation conditions that make performance figures not directly comparable. */
export function comparability(a: Config, b: Config): string[] {
  const w: string[] = [];
  if (a.data.mode !== b.data.mode) w.push(`Different data modes (${a.data.mode} vs ${b.data.mode}).`);
  if (a.data.mode === 'empirical' && b.data.mode === 'empirical' && a.data.corpus !== b.data.corpus) w.push('Different corpora.');
  if (a.data.seed !== b.data.seed) w.push('Different random seeds: different authors in each set.');
  if (a.data.split.join() !== b.data.split.join()) w.push('Different train/calibration/test proportions.');
  if (a.data.maxDifferentPairs !== b.data.maxDifferentPairs) w.push('Different numbers of different-author comparisons.');
  if (a.data.mode === 'simulation' && JSON.stringify(a.data.simulation) !== JSON.stringify(b.data.simulation)) w.push('Different simulation settings.');
  const len = (c: Config) => (c.decisions.confounding.selected.includes('fixed-length') ? String(c.decisions.confounding.params.length ?? 500) : 'full');
  if (len(a) !== len(b)) w.push(`Different text lengths (${len(a)} vs ${len(b)} words).`);
  const props = (c: Config) => JSON.stringify([c.decisions.propositions.selected, c.decisions.propositions.params, c.decisions.population.selected, c.decisions.population.params]);
  if (props(a) !== props(b)) w.push('Different propositions or relevant population: the LRs answer different questions.');
  if (a.decisions.validation.selected.join() !== b.decisions.validation.selected.join()) w.push('Different validation designs.');
  return w;
}

export function renderCompare(): HTMLElement {
  const A = state.configs.find((c) => c.meta.id === state.activeId)!;
  const others = state.configs.filter((c) => c.meta.id !== A.meta.id);
  const B = others.find((c) => c.meta.id === state.compareWith) ?? others[0];
  if (!B) return h('div', { class: 'view view-compare' },
    h('p', null, 'There is only one configuration. Duplicate it, change one component, and compare the two.'),
    h('button', { class: 'btn primary', onclick: () => { const id = state.activeId; const nid = duplicate(); switchTo(id); setCompare(nid); } }, icon('copy'), ' Duplicate this configuration'));
  const aa = assess(A), ab = assess(B), pa = generatePipeline(A), pb = generatePipeline(B);
  const ra = result(A), rb = result(B);
  const warn = comparability(A, B);
  const diffNodes = (p: typeof pa, q: typeof pb) => new Set(p.nodes.filter((n) => { const m = q.nodes.find((x) => x.id === n.id); return !m || m.label !== n.label || m.sub_label !== n.sub_label; }).map((n) => n.id));
  const nDiff = DECISIONS.filter((d) => A.decisions[d.id].selected.join() !== B.decisions[d.id].selected.join() || JSON.stringify(A.decisions[d.id].params) !== JSON.stringify(B.decisions[d.id].params)).length;

  const row = (d: (typeof DECISIONS)[number]) => {
    const x = A.decisions[d.id], y = B.decisions[d.id];
    const same = x.selected.join() === y.selected.join() && JSON.stringify(x.params) === JSON.stringify(y.params);
    const show = (c: Config) => c.decisions[d.id].selected.map((o) => optName(d.id, o)).join(', ') || '—';
    return h('tr', { class: same ? '' : 'differs' },
      h('th', { scope: 'row' }, h('i', { class: 'sw', style: `background:${STAGE_COLOURS[d.stage]}` }), `${d.num}. ${d.title}`),
      h('td', null, show(A)), h('td', null, show(B)),
      h('td', { class: 'diff-cell' }, same ? h('span', { class: 'muted' }, 'same') : h('span', { class: 'diff-flag' }, '≠ differs')));
  };
  const formulas = DECISIONS.filter((d) => A.decisions[d.id].selected.join() !== B.decisions[d.id].selected.join()).flatMap((d) => {
    const f = (c: Config) => c.decisions[d.id].selected.flatMap((o) => d.options.find((x) => x.id === o)?.formula ?? []);
    const fa = f(A), fb = f(B);
    if (!fa.length && !fb.length) return [];
    return [h('div', { class: 'cmp-formula' }, h('div', { class: 'label-caps' }, `${d.num}. ${d.title}`),
      h('div', { class: 'cmp-cols' }, h('div', null, fa.length ? fa.map((x) => tex(x.tex, true)) : h('p', { class: 'muted small' }, 'No formula')), h('div', null, fb.length ? fb.map((x) => tex(x.tex, true)) : h('p', { class: 'muted small' }, 'No formula'))))];
  });
  const uniq = (x: typeof aa, y: typeof ab) => x.findings.filter((f) => f.severity !== 'info' && !y.findings.some((g) => g.rule === f.rule && g.title === f.title));
  const perfRow = (name: string, get: (c: Config) => number | undefined, digits = 3) => {
    const va = get(A), vb = get(B);
    return h('tr', null, h('th', { scope: 'row' }, name), h('td', null, va === undefined ? '—' : fmt(va, digits)), h('td', null, vb === undefined ? '—' : fmt(vb, digits)), h('td', null, va !== undefined && vb !== undefined ? (vb - va >= 0 ? '+' : '') + fmt(vb - va, digits) : ''));
  };
  const cur = (c: Config) => (result(c).current ? result(c).r! : null);

  return h('div', { class: 'view view-compare' },
    h('div', { class: 'cmp-head' },
      h('div', { class: 'cmp-a' }, h('span', { class: 'cmp-tag' }, 'A'), h('strong', null, A.meta.name), h('span', { class: 'small muted' }, ' (active)')),
      h('span', { class: 'muted' }, 'compared with'),
      h('div', { class: 'cmp-b' }, h('span', { class: 'cmp-tag b' }, 'B'),
        h('select', { 'aria-label': 'Configuration B', onchange: (e: Event) => setCompare((e.target as HTMLSelectElement).value) }, others.map((c) => h('option', { value: c.meta.id, selected: c.meta.id === B.meta.id }, c.meta.name)))),
      h('button', { class: 'btn', onclick: () => { const id = A.meta.id; switchTo(B.meta.id); setCompare(id); }, 'data-tip': 'Make B the active configuration (to edit it) and compare it with A' }, icon('swap'), ' Edit B'),
      h('button', { class: 'btn ghost', onclick: () => setCompare(null) }, icon('cross', 14), ' Close')),
    h('p', { class: 'small muted' }, `${nDiff} of 12 decisions differ. To compare one change at a time, duplicate a configuration and change a single component.`),
    warn.length ? h('div', { class: 'banner banner-stale' }, icon('warn'), h('div', null, h('strong', null, 'Not directly comparable. '), h('ul', null, warn.map((w) => h('li', null, w))))) : null,
    h('table', { class: 'data-table cmp-table' }, h('thead', null, h('tr', null, h('th', null, 'Decision'), h('th', null, 'A'), h('th', null, 'B'), h('th', null, ''))),
      h('tbody', null, STAGES.flatMap((st) => DECISIONS.filter((d) => d.stage === st.id).map(row)))),
    h('h3', { class: 'sub-title' }, 'Pipelines (differing components highlighted)'),
    h('div', { class: 'cmp-cols' }, h('div', { class: 'pipe-scroll' }, pipelineSvg(pa, A, ra.r, { compact: true, highlight: diffNodes(pa, pb) })), h('div', { class: 'pipe-scroll' }, pipelineSvg(pb, B, rb.r, { compact: true, highlight: diffNodes(pb, pa) }))),
    h('h3', { class: 'sub-title' }, 'Assumptions and warnings that differ'),
    h('div', { class: 'cmp-cols' },
      h('ul', { class: 'small' }, uniq(aa, ab).map((f) => h('li', null, `${f.severity === 'hard' ? '✕' : '!'} ${f.title}`)), uniq(aa, ab).length ? null : h('li', { class: 'muted' }, 'None unique to A')),
      h('ul', { class: 'small' }, uniq(ab, aa).map((f) => h('li', null, `${f.severity === 'hard' ? '✕' : '!'} ${f.title}`)), uniq(ab, aa).length ? null : h('li', { class: 'muted' }, 'None unique to B'))),
    formulas.length ? [h('h3', { class: 'sub-title' }, 'Formulations that differ'), formulas] : null,
    h('h3', { class: 'sub-title' }, 'Performance'),
    h('table', { class: 'data-table' }, h('thead', null, h('tr', null, h('th', null, 'Metric'), h('th', null, 'A'), h('th', null, 'B'), h('th', null, 'B − A'))),
      h('tbody', null,
        perfRow('Cllr', (c) => cur(c)?.summary.cllr), perfRow('Cllr min', (c) => cur(c)?.summary.minCllr), perfRow('Calibration loss', (c) => cur(c)?.summary.calLoss), perfRow('EER', (c) => cur(c)?.summary.eer))),
    !rb.current && !ab.blockers.length ? h('button', { class: 'btn', onclick: () => void run(true, B.meta.id) }, icon('play', 14), ' Compute B') : null,
    ab.blockers.length ? h('p', { class: 'small muted' }, `B cannot be executed: ${ab.blockers[0]}`) : null,
    h('p', { class: 'small muted' }, 'Differences in performance are meaningful only under equivalent conditions (same data, split, seed and evaluation design) — see the warnings above.'));
}
