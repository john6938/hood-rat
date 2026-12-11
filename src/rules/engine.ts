/**
 * Decision dependency and compatibility engine.
 *
 * Three severities:
 *   hard  — the combination is invalid (mathematically, logically or computationally); execution is blocked.
 *   soft  — defensible only with caution or justification.
 *   info  — guidance that supports an informed decision.
 * Compatibility is never a statement of empirical validity.
 */
import type { Config, DecisionId } from '../config/schema';
import { DECISION_BY_ID, DECISIONS } from '../kb/decisions';
import type { ImplStatus } from '../kb/types';
import { RULES } from './rules';

export type Severity = 'hard' | 'soft' | 'info';

export interface Suggestion { decision: DecisionId; option: string; label: string; replace?: boolean }

export interface Finding {
  rule: string;
  severity: Severity;
  decisions: DecisionId[];
  options?: string[];
  title: string;
  message: string;
  suggestion?: Suggestion;
}

export interface Rule {
  id: string;
  /** What the rule checks (documentation; shown in docs/rules.md). */
  description: string;
  check(c: Config): Finding | Finding[] | null;
}

export type DecisionStatus = 'empty' | 'complete' | 'caution' | 'problem' | 'review';

export interface Assessment {
  findings: Finding[];
  status: Record<DecisionId, DecisionStatus>;
  /** Options selected but no longer applicable (e.g. after an upstream change). */
  inapplicable: { decision: DecisionId; option: string; reason: string }[];
  complete: number;
  /** Why the configured system cannot be executed in the current data mode (empty = can run). */
  blockers: string[];
}

export function applicability(c: Config, d: DecisionId, option: string): string | null {
  const o = DECISION_BY_ID[d].options.find((x) => x.id === option);
  if (!o) return 'Unknown option.';
  return o.notApplicable?.(c) ?? null;
}

export function assess(c: Config, rules: Rule[] = RULES): Assessment {
  const findings: Finding[] = [];
  for (const r of rules) {
    const f = r.check(c);
    if (f) findings.push(...(Array.isArray(f) ? f : [f]));
  }
  const inapplicable: Assessment['inapplicable'] = [];
  for (const d of DECISIONS) for (const o of c.decisions[d.id].selected) {
    const reason = applicability(c, d.id, o);
    if (reason) inapplicable.push({ decision: d.id, option: o, reason });
  }
  const status = {} as Record<DecisionId, DecisionStatus>;
  let complete = 0;
  for (const d of DECISIONS) {
    const sel = c.decisions[d.id].selected;
    const mine = findings.filter((f) => f.decisions.includes(d.id));
    let s: DecisionStatus = sel.length ? 'complete' : 'empty';
    if (sel.length && mine.some((f) => f.severity === 'soft')) s = 'caution';
    if (mine.some((f) => f.severity === 'hard')) s = 'problem';
    if (inapplicable.some((i) => i.decision === d.id)) s = 'review';
    if (s !== 'empty') complete++;
    status[d.id] = s;
  }
  return { findings, status, inapplicable, complete, blockers: blockers(c, findings, inapplicable) };
}

/** Execution is allowed only when every computational decision is made, applicable, implemented for the data mode, and free of hard conflicts. */
function blockers(c: Config, findings: Finding[], inapplicable: Assessment['inapplicable']): string[] {
  const out: string[] = [];
  if (c.data.mode === 'illustrative') out.push('Illustrative mode shows worked examples only. Switch to Simulation or Empirical mode to compute results.');
  for (const d of DECISIONS.filter((x) => x.computational && x.requirement === 'required')) {
    if (!c.decisions[d.id].selected.length) out.push(`Decision ${d.num} (${d.title}) has no selection.`);
  }
  for (const i of inapplicable) out.push(`${DECISION_BY_ID[i.decision].title}: “${optName(i.decision, i.option)}” no longer applies. ${i.reason}`);
  for (const f of findings.filter((x) => x.severity === 'hard')) out.push(f.title);
  for (const d of DECISIONS.filter((x) => x.computational)) for (const o of c.decisions[d.id].selected) {
    const st = DECISION_BY_ID[d.id].options.find((x) => x.id === o)?.status;
    if (!runnable(st, c.data.mode)) out.push(`“${optName(d.id, o)}” is ${st === 'described' ? 'described only (not implemented)' : 'available in Simulation mode only'}.`);
  }
  return out;
}

export const runnable = (s: ImplStatus | undefined, mode: Config['data']['mode']) =>
  s === 'executable' || (s === 'simulated' && mode === 'simulation');

export const optName = (d: DecisionId, o: string) => DECISION_BY_ID[d].options.find((x) => x.id === o)?.name ?? o;
