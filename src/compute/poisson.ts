/**
 * Feature-based LR with a Poisson model of feature counts.
 *
 * For each feature j, the count q_j in the questioned text (with n_j units of
 * that feature's type) is modelled as Poisson:
 *   Hp (same author):      q_j ~ Poisson(n_j · λ_j), λ_j = rate estimated from the known text
 *   Hd (different author): q_j ~ Poisson(n_j · μ_j), μ_j = rate in the background population
 * Assuming features are independent, the LR is the product over features, so
 *   ln LR = Σ_j [ q_j · ln(λ_j / μ_j) − n_j · (λ_j − μ_j) ]
 * (the q_j! terms cancel). The known-text rate is shrunk towards the population
 * rate by c pseudo-units, λ_j = (k_j + c·μ_j) / (m_j + c), so that features
 * unseen in a short known text do not get a rate of zero.
 *
 * This is a simplified illustration of the approach in Carne & Ishihara (2020);
 * it ignores overdispersion and dependence between features, which is why its
 * raw output usually needs calibration.
 */

export interface PoissonBackground {
  /** μ_j: background rate per unit of feature j's type. */
  mu: Float64Array;
}

/** μ_j = (Σ counts + 0.5) / (Σ units + 1), over training documents. */
export function fitPoissonBackground(rows: Float64Array[], denom: Float64Array[]): PoissonBackground {
  const p = rows[0]?.length ?? 0, c = new Float64Array(p), n = new Float64Array(p);
  rows.forEach((r, i) => { for (let j = 0; j < p; j++) { c[j] += r[j]; n[j] += denom[i][j]; } });
  return { mu: c.map((v, j) => (v + 0.5) / (n[j] + 1)) };
}

export interface PoissonTerms {
  /** Natural-log LR (uncalibrated). */
  lnLR: number;
  /** Per-feature terms; they sum to lnLR (valid only under the independence assumption). */
  terms: Float64Array;
}

export function poissonLnLR(
  q: Float64Array, qUnits: Float64Array,
  k: Float64Array, kUnits: Float64Array,
  bg: PoissonBackground, c = 100,
): PoissonTerms {
  const terms = new Float64Array(q.length);
  let s = 0;
  for (let j = 0; j < q.length; j++) {
    const mu = bg.mu[j];
    const lambda = (k[j] + c * mu) / (kUnits[j] + c);
    terms[j] = q[j] * Math.log(lambda / mu) - qUnits[j] * (lambda - mu);
    s += terms[j];
  }
  return { lnLR: s, terms };
}

/** log of the Poisson probability mass p(x | m) = m^x e^−m / x!, for worked examples. */
export function poissonLogPmf(x: number, m: number): number {
  let lf = 0;
  for (let i = 2; i <= x; i++) lf += Math.log(i);
  return x * Math.log(m) - m - lf;
}
