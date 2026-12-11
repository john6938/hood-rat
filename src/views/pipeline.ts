/** Pipeline view: the configured LR system as a dependency graph, in four lanes. */
import { select, setView, state, type ViewId } from '../app/store';
import { DECISION_BY_ID, STAGES } from '../kb/decisions';
import { LANES, type PNode, type Pipeline } from '../pipeline/generate';
import type { Config } from '../config/schema';
import type { ExperimentResult } from '../engine/experiment';
import { nodeSignature } from '../pipeline/generate';
import { download, h, icon, s } from '../ui/dom';
import { modeBadge } from '../ui/charts';
import type { ViewCtx } from './context';

export const STAGE_COLOURS = ['#f5c800', '#ff8c00', '#3fb950', '#4a8fe7'];
const COL_W = 156, NODE_W = 136, NODE_H = 56, LANE_LABEL = 96, SUB_H = 70, PAD = 14;

export function nodeColour(n: PNode) {
  const d = n.decisions.find((x) => !['population', 'validation'].includes(x)) ?? n.decisions[0];
  return STAGE_COLOURS[d ? DECISION_BY_ID[d].stage : 0];
}

export function staleSet(cfg: Config, p: Pipeline, r: ExperimentResult | null): Set<string> {
  const out = new Set<string>();
  if (!r) return out;
  for (const n of p.nodes) if (r.nodeSignatures[n.id] !== undefined && r.nodeSignatures[n.id] !== nodeSignature(cfg, n)) out.add(n.id);
  return out;
}

/** Draw the pipeline graph. `compact` omits interaction (used in comparisons). */
export function pipelineSvg(p: Pipeline, cfg: Config, r: ExperimentResult | null, opts: { compact?: boolean; highlight?: Set<string> } = {}): SVGSVGElement {
  const laneRows = (lane: string) => 1 + Math.max(0, ...p.nodes.filter((n) => n.lane === lane).map((n) => n.sub));
  const laneY: Record<string, number> = {};
  let y = PAD;
  for (const l of LANES) { laneY[l.id] = y; y += laneRows(l.id) * SUB_H + 18; }
  // Columns without nodes (e.g. no confound control chosen) are closed up, so no blank gap appears.
  const used = [...new Set(p.nodes.map((n) => n.col))].sort((a, b) => a - b);
  const slot = new Map(used.map((c, i) => [c, i]));
  const W = LANE_LABEL + used.length * COL_W + PAD, H = y;
  const pos = (n: PNode) => ({ x: LANE_LABEL + slot.get(n.col)! * COL_W + (COL_W - NODE_W) / 2, y: laneY[n.lane] + n.sub * SUB_H + (SUB_H - NODE_H) / 2 + 4 });
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const stale = staleSet(cfg, p, r);
  const sel = state.selection;
  const related = new Set<string>(sel?.kind === 'decision' ? p.nodes.filter((n) => n.decisions.includes(sel.id)).map((n) => n.id) : []);

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pipeline-svg', role: 'group', 'aria-label': 'Pipeline of the configured LR system', width: '100%' },
    s('defs', null,
      s('marker', { id: 'arr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, s('path', { d: 'M0,0L10,5L0,10z', fill: '#9a9a9a' })),
      s('marker', { id: 'arr-bad', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, s('path', { d: 'M0,0L10,5L0,10z', fill: '#ff6b81' }))));
  // lanes
  for (const l of LANES) {
    const hgt = laneRows(l.id) * SUB_H + 8;
    svg.append(s('rect', { x: 4, y: laneY[l.id] - 2, width: W - 8, height: hgt, rx: 8, class: `lane lane-${l.id}` }),
      s('text', { x: 14, y: laneY[l.id] + 18, class: 'lane-label' }, l.label.toUpperCase()));
  }
  // edges
  for (const e of p.edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b) continue;
    const pa = pos(a), pb = pos(b);
    let x1 = pa.x + NODE_W, y1 = pa.y + NODE_H / 2, x2 = pb.x, y2 = pb.y + NODE_H / 2;
    if (e.crossLane && a.col === b.col) { x1 = pa.x + NODE_W / 2; x2 = pb.x + NODE_W / 2; y1 = pa.y + (pb.y > pa.y ? NODE_H : 0); y2 = pb.y + (pb.y > pa.y ? 0 : NODE_H); }
    const mx = (x1 + x2) / 2;
    const d = e.crossLane && a.col === b.col ? `M${x1},${y1} C${x1 + 30},${(y1 + y2) / 2} ${x2 + 30},${(y1 + y2) / 2} ${x2},${y2}` : `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
    const g = s('g', { class: `edge ${e.crossLane ? 'cross' : ''} ${e.problem ? 'bad' : ''}` },
      s('path', { d, 'marker-end': e.problem ? 'url(#arr-bad)' : 'url(#arr)' }));
    if (e.problem) g.append(s('title', null, e.problem), s('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 6, class: 'edge-x', 'text-anchor': 'middle' }, '✕'));
    else g.append(s('title', null, `${e.type}${e.crossLane ? ' (fitted in another lane)' : ''}`));
    svg.append(g);
  }
  // nodes
  for (const n of p.nodes) {
    const { x, y: ny } = pos(n), col = nodeColour(n);
    const isSel = sel?.kind === 'node' && sel.id === n.id;
    const cls = ['node', `kind-${n.kind}`, `st-${n.status}`, isSel ? 'selected' : '', related.has(n.id) || opts.highlight?.has(n.id) ? 'related' : '', stale.has(n.id) ? 'stale' : ''].join(' ');
    const statusText = { executable: '', simulated: 'simulation only', described: 'described only', missing: 'not chosen', conceptual: '' }[n.status];
    const g = s('g', { class: cls, transform: `translate(${x},${ny})` },
      s('rect', { width: NODE_W, height: NODE_H, rx: 8, class: 'node-box', style: `--c:${col}` }),
      s('rect', { width: NODE_W, height: 4, rx: 2, fill: col }),
      s('text', { x: 10, y: 22, class: 'node-label' }, trunc(n.label, 20)),
      s('text', { x: 10, y: 38, class: 'node-sub' }, trunc(n.sub_label, 24)),
      n.kind === 'fit' ? s('text', { x: NODE_W - 8, y: 50, class: 'node-tag', 'text-anchor': 'end' }, 'learns') : null,
      statusText ? s('text', { x: 10, y: 50, class: 'node-flag' }, statusText) : null,
      stale.has(n.id) ? s('text', { x: NODE_W - 8, y: 16, class: 'node-stale', 'text-anchor': 'end' }, '⟳') : null,
      s('title', null, `${n.label} — ${n.sub_label}${statusText ? ` (${statusText})` : ''}${stale.has(n.id) ? ' — result out of date' : ''}`));
    if (!opts.compact) {
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-pressed', String(isSel));
      g.setAttribute('aria-label', `${n.label}, ${n.sub_label}, ${LANES.find((l) => l.id === n.lane)!.label} lane${statusText ? ', ' + statusText : ''}`);
      g.addEventListener('click', () => select({ kind: 'node', id: n.id }));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select({ kind: 'node', id: n.id }); } });
    }
    svg.append(g);
  }
  return svg;
}

const trunc = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

const INSPECT: Record<string, ViewId[]> = {
  data: ['linguistic', 'forensic'], features: ['linguistic', 'mathematical', 'implementation'], repr: ['linguistic', 'mathematical', 'implementation'],
  confound: ['linguistic', 'implementation'], bg: ['statistical', 'mathematical', 'implementation'], fmodel: ['linguistic', 'mathematical', 'statistical', 'implementation'],
  score: ['mathematical', 'statistical', 'implementation'], fit: ['statistical', 'mathematical', 'implementation'], lr: ['statistical', 'forensic', 'mathematical'],
  metrics: ['evaluation', 'mathematical'], report: ['forensic'], corpus: ['implementation'],
};

export function inspectLinks(n: PNode): ViewId[] {
  const k = n.id.includes(':') ? n.id.split(':')[1] : n.id;
  return INSPECT[k] ?? ['implementation'];
}

export function renderPipeline(c: ViewCtx): HTMLElement {
  const svg = pipelineSvg(c.pipeline, c.cfg, c.r);
  const sel = state.selection;
  const node = sel?.kind === 'node' ? c.pipeline.nodes.find((n) => n.id === sel.id) : null;
  const legend = h('div', { class: 'pipe-legend' },
    STAGES.map((st, i) => h('span', null, h('i', { class: 'sw', style: `background:${STAGE_COLOURS[i]}` }), st.name)),
    h('span', { 'data-tip': 'Learns parameters from data (training or calibration only)' }, h('i', { class: 'sw sw-fit' }), 'learns'),
    h('span', { 'data-tip': 'Dashed outline: described or not chosen — the system can be designed but not run' }, h('i', { class: 'sw sw-desc' }), 'not runnable'),
    h('span', { 'data-tip': 'The result for this component is out of date' }, '⟳ out of date'),
    h('span', { 'data-tip': 'Grey dashed arrows carry fitted parameters between lanes' }, h('i', { class: 'sw sw-cross' }), 'fitted parameters'));
  return h('div', { class: 'view view-pipeline' },
    h('div', { class: 'view-toolbar' },
      h('p', { class: 'muted small' }, `${c.pipeline.architecture ? DECISION_BY_ID.architecture.options.find((o) => o.id === c.pipeline.architecture)?.name : 'No architecture chosen'} · ${c.pipeline.nodes.length} components. Select a component to inspect it.`),
      modeBadge(c.cfg.data.mode),
      h('button', { class: 'mini-btn', onclick: () => exportPipelineSvg(svg, c.cfg.meta.name) }, icon('download', 14), ' SVG')),
    h('div', { class: 'pipe-scroll' }, svg),
    legend,
    node ? nodeDetails(c, node) : h('p', { class: 'muted small' }, 'Tip: use Tab to move between components and Enter to select one.'));
}

function nodeDetails(c: ViewCtx, n: PNode): HTMLElement {
  const stale = staleSet(c.cfg, c.pipeline, c.r).has(n.id);
  return h('div', { class: 'node-details' },
    h('div', { class: 'eyebrow' }, `${LANES.find((l) => l.id === n.lane)!.label} · ${n.kind === 'fit' ? 'learns from data' : n.kind}`),
    h('h3', null, n.label),
    h('p', null, n.description),
    h('dl', { class: 'kv' },
      h('dt', null, 'Decisions'), h('dd', null, n.decisions.map((d) => h('button', { class: 'chip', onclick: () => { select({ kind: 'decision', id: d }); setView('decision'); } }, `${DECISION_BY_ID[d].num}. ${DECISION_BY_ID[d].title}`))),
      n.inType ? [h('dt', null, 'Input'), h('dd', null, n.inType)] : null,
      h('dt', null, 'Output'), h('dd', null, n.outType),
      h('dt', null, 'Status'), h('dd', null, n.status === 'missing' ? 'Not chosen yet' : n.status, stale ? ' · result out of date' : ''),
      Object.keys(n.params).filter((k) => !k.startsWith('_')).length ? [h('dt', null, 'Parameters'), h('dd', null, Object.entries(n.params).filter(([k]) => !k.startsWith('_')).map(([k, v]) => `${k} = ${v}`).join('; '))] : null),
    n.pseudocode ? h('pre', { class: 'code' }, n.pseudocode) : null,
    h('div', { class: 'cross-links' }, h('span', null, 'Inspect in'), inspectLinks(n).map((v) => h('button', { class: 'chip', onclick: () => setView(v) }, v[0].toUpperCase() + v.slice(1), ' ', icon('chevRight', 12)))));
}

function exportPipelineSvg(svg: SVGSVGElement, name: string) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.insertBefore(s('style', null, PIPE_CSS), clone.firstChild);
  clone.insertBefore(s('rect', { width: '100%', height: '100%', fill: '#2e2e2e' }), clone.firstChild);
  download(`${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pipeline.svg`, clone.outerHTML, 'image/svg+xml');
}

const PIPE_CSS = `text{font-family:Inter,system-ui,sans-serif}.lane{fill:#262626;stroke:#4d4d4d}.lane-label{fill:#bdbdbd;font-size:10px;letter-spacing:.08em}.edge path{fill:none;stroke:#9a9a9a;stroke-width:1.5}.edge.cross path{stroke-dasharray:4 4;stroke:#777}.edge.bad path{stroke:#ff6b81;stroke-dasharray:5 3}.edge-x{fill:#ff6b81;font-size:12px}.node-box{fill:#383838;stroke:var(--c);stroke-width:1.5}.st-described .node-box,.st-missing .node-box{stroke-dasharray:5 4}.node-label{fill:#f0f0f0;font-size:11.5px;font-weight:600}.node-sub{fill:#bdbdbd;font-size:10px}.node-tag,.node-flag{fill:#ffe680;font-size:9px}.node-stale{fill:#ffe680;font-size:13px}`;
