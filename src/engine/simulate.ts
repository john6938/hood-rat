/**
 * Synthetic data for Simulation mode. Every assumption is explicit:
 *   population profile  p_j ∝ 1 / (j + 2)^1.07           (Zipf-like, j = 1..F)
 *   author profile      θ_a ~ Dirichlet(α · p)            α = between-author concentration
 *   document profile    θ_d ~ Dirichlet(β · θ_a)          β = within-author concentration
 *   counts              c_dj ~ Poisson(L · θ_dj)          L = document length (units)
 * Larger α → authors more alike (harder); larger β → an author's documents more
 * alike (less overdispersion, so Poisson assumptions hold better).
 */
import type { SimulationParams } from '../config/schema';
import { createRng } from '../compute/rng';
import type { FeatureCounts } from '../compute/text';

export interface SyntheticAuthor { id: string; docs: FeatureCounts[] }

export function populationProfile(F: number): Float64Array {
  const p = Float64Array.from({ length: F }, (_, j) => 1 / Math.pow(j + 3, 1.07));
  const s = p.reduce((a, b) => a + b, 0);
  return p.map((v) => v / s);
}

export function simulateCorpus(sp: SimulationParams, seed: number): SyntheticAuthor[] {
  const rng = createRng(seed ^ 0x5eed);
  const p = populationProfile(sp.features);
  const out: SyntheticAuthor[] = [];
  for (let a = 0; a < sp.authors; a++) {
    const theta = rng.dirichlet(p.map((v) => Math.max(v * sp.between, 1e-3)));
    const docs: FeatureCounts[] = [];
    for (let d = 0; d < sp.docsPerAuthor; d++) {
      const td = rng.dirichlet(theta.map((v) => Math.max(v * sp.within, 1e-3)));
      const counts = new Map<string, number>();
      let total = 0;
      td.forEach((v, j) => { const c = rng.poisson(sp.docLength * v); total += c; if (c) counts.set(`sim:f${String(j + 1).padStart(2, '0')}`, c); });
      docs.push({ counts, totals: { sim: total } });
    }
    out.push({ id: `S${String(a + 1).padStart(3, '0')}`, docs });
  }
  return out;
}
