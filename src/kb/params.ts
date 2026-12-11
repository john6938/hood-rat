import type { Config, DecisionId, ParamValue } from '../config/schema';
import { DECISION_BY_ID } from './decisions';

/** A parameter's value in a configuration, or its knowledge-base default. */
export function param<T extends ParamValue>(c: Config, d: DecisionId, id: string): T {
  const v = c.decisions[d].params[id];
  if (v !== undefined) return v as T;
  const def = DECISION_BY_ID[d].params?.find((p) => p.id === id);
  if (!def) throw new Error(`Unknown parameter ${d}.${id}`);
  return def.default as T;
}

export const has = (c: Config, d: DecisionId, option: string) => c.decisions[d].selected.includes(option);
export const first = (c: Config, d: DecisionId): string | undefined => c.decisions[d].selected[0];
