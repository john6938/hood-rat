/** Rebuilds the fitted score-to-LR function from a stored result (for plots and worked examples). */
import { DENSITY_FLOOR, kdeDensity, LN10, normalPdf } from '../compute/calibrate';
import type { ExperimentResult } from '../engine/experiment';

export interface Densities { ss: number; ds: number }

/** ln LR for an input value (score or uncalibrated ln LR). For fusion, x2 is the second subsystem's input. */
export function lnLRAt(r: ExperimentResult, x: number, x2?: number): number {
  const c = r.calibration;
  if (c.logistic) return c.logistic.a + c.logistic.b[0] * x + (c.logistic.b[1] !== undefined ? c.logistic.b[1] * (x2 ?? 0) : 0);
  if (c.kde) return Math.log(Math.max(kdeDensity(c.inSS, c.kde.hSS, x), DENSITY_FLOOR)) - Math.log(Math.max(kdeDensity(c.inDS, c.kde.hDS, x), DENSITY_FLOOR));
  if (c.gaussian) { const g = c.gaussian; return Math.log(Math.max(normalPdf(x, g.mSS, g.sSS), DENSITY_FLOOR)) - Math.log(Math.max(normalPdf(x, g.mDS, g.sDS), DENSITY_FLOOR)); }
  return x;  // direct
}
export const log10LRAt = (r: ExperimentResult, x: number, x2?: number) => lnLRAt(r, x, x2) / LN10;

/** Class densities at x where the method defines them (density-ratio methods), else smoothed estimates for display. */
export function densitiesAt(r: ExperimentResult, x: number): Densities {
  const c = r.calibration;
  if (c.gaussian) return { ss: normalPdf(x, c.gaussian.mSS, c.gaussian.sSS), ds: normalPdf(x, c.gaussian.mDS, c.gaussian.sDS) };
  const hSS = c.kde?.hSS ?? scott(c.inSS), hDS = c.kde?.hDS ?? scott(c.inDS);
  return { ss: kdeDensity(c.inSS, hSS, x), ds: kdeDensity(c.inDS, hDS, x) };
}

export function scott(xs: number[]): number {
  const m = xs.reduce((s, v) => s + v, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, xs.length - 1));
  return Math.max(sd * xs.length ** -0.2, 1e-6);
}

/** Robust display range for a set of values (1st–99th percentiles, padded). */
export function range(xs: number[], pad = 0.08): [number, number] {
  const s = [...xs].filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return [0, 1];
  const lo = s[Math.floor(0.005 * (s.length - 1))], hi = s[Math.ceil(0.995 * (s.length - 1))];
  const span = hi - lo || 1;
  return [lo - pad * span, hi + pad * span];
}
