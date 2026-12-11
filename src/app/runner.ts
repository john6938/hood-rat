/**
 * Connects the store to the worker. A run starts only when the configuration
 * passes every execution check; a newer change cancels an older run (its
 * result would belong to a previous configuration).
 */
import { caseKey, computationKey } from '../config/schema';
import type { Config } from '../config/schema';
import { assess } from '../rules/engine';
import type { RunMessage, RunRequest } from '../worker/run.worker';
import { loadBuiltinCorpus } from '../corpus/builtin';
import { active, derived, notify, result, setRunHook, state } from './store';

let worker: Worker | null = null;
let seq = 0;

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('../worker/run.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<RunMessage>) => onMessage(e.data);
    // The worker script failed to load or crashed (e.g. the page is older than the deployed files).
    worker.onerror = (e: ErrorEvent) => { e.preventDefault(); fail(STALE_HELP); };
    worker.onmessageerror = () => fail('The computation’s result could not be received. Reload the page and try again.');
  }
  return worker;
}

const STALE_HELP = 'The computation could not start: the page’s files may have been updated since it was opened. Reload the page (Ctrl+R) and try again.';
/** No progress within this time means the worker never started. */
const START_TIMEOUT_MS = 15000;
let watchdog = 0;

/** Stop the current run and show why. */
function fail(message: string) {
  clearTimeout(watchdog);
  worker?.terminate();
  worker = null;
  pending = null;
  state.running = null;
  state.runError = message;
  notify();
}

let pending: { id: number; configId: string; key: string } | null = null;

function onMessage(m: RunMessage) {
  if (!pending || m.id !== pending.id) return;  // a newer run has superseded this one
  clearTimeout(watchdog);
  if (m.type === 'progress') {
    state.running = { configId: pending.configId, fraction: m.fraction, label: m.label };
  } else if (m.type === 'done') {
    state.results[pending.configId] = m.result;
    state.running = null; state.runError = null; pending = null;
  } else {
    state.running = null; state.runError = m.message; pending = null;
  }
  notify();
}

export async function run(force = false, configId?: string) {
  const cfg = configId ? state.configs.find((c) => c.meta.id === configId) ?? active() : active();
  const assessment = cfg === active() ? derived().assessment : assess(cfg);
  if (assessment.blockers.length) { if (pending) cancel(); return; }
  if (!force && result(cfg).current && !caseChanged(cfg)) return;
  let data = null;
  if (cfg.data.mode === 'empirical') {
    if (cfg.data.corpus === 'upload') {
      if (!state.upload) { state.runError = 'No corpus has been uploaded. Open Data to upload one, or choose the built-in Enron corpus.'; notify(); return; }
      data = state.upload;
    } else {
      data = await loadBuiltinCorpus();
      if (!data) return;
    }
  }
  if (pending) cancel();
  const id = ++seq;
  pending = { id, configId: cfg.meta.id, key: computationKey(cfg) };
  state.running = { configId: cfg.meta.id, fraction: 0, label: 'Starting' };
  state.runError = null;
  notify();
  const req: RunRequest = { id, config: cfg, data, customCase: state.customCase ?? undefined };
  try {
    getWorker().postMessage(req);
  } catch (e) {
    fail(`The computation could not start: ${(e as Error).message}`);
    return;
  }
  watchdog = window.setTimeout(() => { if (pending?.id === id && state.running?.fraction === 0) fail(STALE_HELP); }, START_TIMEOUT_MS);
}

function caseChanged(cfg: Config) {
  const { r } = result(cfg);
  return !!r && (r.case?.key ?? '') !== caseKey(cfg);
}

export function cancel() {
  // Terminating is the only way to stop a synchronous computation in a worker.
  clearTimeout(watchdog);
  worker?.terminate();
  worker = null;
  pending = null;
  state.running = null;
  notify();
}

setRunHook(() => { void run(); });
