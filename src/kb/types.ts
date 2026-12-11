import type { Config, DecisionId, ParamValue } from '../config/schema';

/**
 * described  = explained in the knowledge base; not implemented.
 * simulated  = runs only on synthetic data (Simulation mode).
 * executable = implemented, tested against independent reference values, and runs on real texts.
 */
export type ImplStatus = 'described' | 'simulated' | 'executable';


/** Two explanations shown together: a plain-language one and a technical one (paragraphs). */
export interface Explanation { lay: string; technical: string[] }

export interface Formula {
  /** KaTeX source. */
  tex: string;
  /** Symbol (KaTeX) and meaning. */
  vars?: [string, string][];
  /** One sentence on what the formula does. */
  caption?: string;
}

export interface ParamDef {
  id: string;
  label: string;
  type: 'number' | 'text' | 'boolean' | 'select';
  default: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  choices?: { value: string; label: string }[];
  /** Shown only when this option is selected. */
  when?: string;
  tooltip: string;
}

/** Data passed between pipeline components; used to detect incompatible connections. */
export type DataType = 'texts' | 'counts' | 'real-vectors' | 'scores' | 'uncalibrated-llr' | 'llr' | 'metrics' | 'report';

export interface OptionDef {
  id: string;
  name: string;
  aka?: string[];
  /** One-line definition: used in tooltips. */
  short: string;
  explain: Explanation;
  formula?: Formula[];
  assumptions?: string[];
  pros?: string[];
  cons?: string[];
  forensic?: string;
  refs?: string[];
  status: ImplStatus;
  /** Returns a reason when the option does not apply to the configuration, else null. */
  notApplicable?: (c: Config) => string | null;
  /** Sub-group, for decisions where one option per group is chosen (e.g. modelling in a hybrid system). */
  group?: string;
  io?: { in: DataType; out: DataType };
  example?: string;
  pseudocode?: string;
}

export interface DecisionDef {
  id: DecisionId;
  num: number;
  stage: 0 | 1 | 2 | 3;
  title: string;
  question: string;
  select: 'single' | 'multi';
  /** required: the system is incomplete without it; optional: may be left empty. */
  requirement: 'required' | 'optional';
  /** Does the decision affect computation (and so need a choice before execution)? */
  computational: boolean;
  explain: Explanation;
  options: OptionDef[];
  params?: ParamDef[];
  refs?: string[];
}

export interface StageDef { id: 0 | 1 | 2 | 3; name: string; range: string; blurb: string; /** A few sentences for the decision overview. */ overview: string }
