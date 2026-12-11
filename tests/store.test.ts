// @vitest-environment jsdom
/** The store keeps every view synchronised: one configuration, history, and results that go stale. */
import { beforeAll, describe, expect, it } from 'vitest';
import { active, choose, derived, duplicate, newFromPreset, redo, result, setDataMode, state, undo } from '../src/app/store';
import { computationKey } from '../src/config/schema';
import type { ExperimentResult } from '../src/engine/experiment';

describe('first visit', () => {
  it('starts with no decisions made', () => {
    expect(Object.values(active().decisions).every((d) => d.selected.length === 0)).toBe(true);
    expect(derived().assessment.complete).toBe(0);
    expect(state.overview).toBe(true);
  });
});

describe('store', () => {
  beforeAll(() => newFromPreset('ishihara-score'));
  it('records choices in history and undoes and redoes them', () => {
    expect(active().decisions.architecture.selected).toEqual(['score']);
    choose('architecture', 'feature');
    expect(active().decisions.architecture.selected).toEqual(['feature']);
    expect(state.past[state.activeId].at(-1)!.label).toMatch(/Score-based → Feature-based/);
    undo();
    expect(active().decisions.architecture.selected).toEqual(['score']);
    redo();
    expect(active().decisions.architecture.selected).toEqual(['feature']);
    undo();
  });
  it('treats re-selecting a single-choice option as a no-op', () => {
    const n = state.past[state.activeId]?.length ?? 0;
    choose('architecture', 'score');
    expect(state.past[state.activeId]?.length ?? 0).toBe(n);
  });
  it('derives assessment and pipeline from the active configuration', () => {
    const a = derived();
    choose('estimation', 'direct');
    const b = derived();
    expect(b.cfg).not.toBe(a.cfg);
    expect(b.assessment.findings.some((f) => f.rule === 'score-is-not-lr')).toBe(true);
    undo();
  });
  it('never presents a result as current once the configuration changes', () => {
    const cfg = active();
    state.results[cfg.meta.id] = { key: computationKey(cfg), mode: cfg.data.mode } as ExperimentResult;
    expect(result().current).toBe(true);
    choose('representation', 'relative');
    expect(result().current).toBe(false);
    expect(result().r).not.toBeNull();
    undo();
    expect(result().current).toBe(true);
  });
  it('swaps text features for synthetic ones in simulation mode and restores them', () => {
    const before = active().decisions.features.selected;
    setDataMode('simulation');
    expect(active().decisions.features.selected).toEqual(['synthetic']);
    setDataMode('empirical');
    expect(active().decisions.features.selected).toEqual(before);
  });
  it('duplicates a configuration with its own history', () => {
    const n = state.configs.length;
    const id = duplicate();
    expect(state.activeId).toBe(id);
    expect(state.configs).toHaveLength(n + 1);
    expect(state.past[id] ?? []).toEqual([]);
  });
});
