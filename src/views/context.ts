import { active, derived, result, state } from '../app/store';
import type { Config } from '../config/schema';
import type { ExperimentResult } from '../engine/experiment';
import type { Level } from '../kb/types';
import type { Pipeline } from '../pipeline/generate';
import type { Assessment } from '../rules/engine';
import { h, icon } from '../ui/dom';

export interface ViewCtx {
  cfg: Config;
  assessment: Assessment;
  pipeline: Pipeline;
  /** The latest result for this configuration, possibly stale. */
  r: ExperimentResult | null;
  /** True when r matches the current configuration. */
  current: boolean;
  level: Level;
}

export function ctx(): ViewCtx {
  const cfg = active(), { assessment, pipeline } = derived(), { r, current } = result(cfg);
  return { cfg, assessment, pipeline, r, current, level: state.level };
}

/** Pick the explanation text for the current level. */
export const lv = <T extends { intro: string; intermediate: string; advanced: string }>(e: T, l: Level) => e[l];

/**
 * Banner shown wherever results would appear but are absent, stale or blocked.
 * Stale results are never shown as current: views render them only behind this banner, greyed.
 */
export function resultBanner(c: ViewCtx): HTMLElement | null {
  if (c.cfg.data.mode === 'illustrative') return h('div', { class: 'banner banner-illustrative' }, icon('info'), h('div', null, h('strong', null, 'Illustrative mode. '), 'Figures below use made-up numbers to explain the concepts. Switch to Simulated or Empirical mode to compute real results.'));
  if (state.running?.configId === c.cfg.meta.id) return h('div', { class: 'banner banner-running', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('div', null, h('strong', null, 'Computing… '), `${state.running.label} (${Math.round(state.running.fraction * 100)}%)`, c.r && !c.current ? ' — results below belong to the previous configuration.' : ''));
  if (c.assessment.blockers.length) return h('div', { class: 'banner banner-blocked' }, icon('cross'), h('div', null, h('strong', null, 'This system cannot be executed yet. '), h('ul', null, c.assessment.blockers.slice(0, 4).map((b) => h('li', null, b))), c.r ? h('p', null, 'Results shown are from a previous configuration and are out of date.') : null));
  if (state.runError) return h('div', { class: 'banner banner-blocked' }, icon('cross'), h('div', null, h('strong', null, 'Computation failed. '), state.runError));
  if (c.r && !c.current) return h('div', { class: 'banner banner-stale' }, icon('review'), h('div', null, h('strong', null, 'Out of date. '), 'The configuration has changed since these results were computed; they will be recomputed.'));
  if (!c.r) return h('div', { class: 'banner' }, icon('info'), h('div', null, 'No results yet. They are computed automatically when the system is complete.'));
  return null;
}

/** Wrapper that greys out stale content. */
export const staleWrap = (c: ViewCtx, ...children: (Node | null)[]) => h('div', { class: c.current ? '' : 'is-stale', 'aria-hidden': c.current ? null : 'false' }, children);
