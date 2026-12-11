/// <reference lib="webworker" />
/**
 * Runs experiments off the main thread. Receives the configuration and data,
 * posts progress, then the result. Nothing is sent anywhere else.
 */
import type { Config } from '../config/schema';
import { type Dataset, runExperiment } from '../engine/experiment';

export interface RunRequest { id: number; config: Config; data: Dataset | null; customCase?: { q: string; k: string } }
export type RunMessage =
  | { id: number; type: 'progress'; fraction: number; label: string }
  | { id: number; type: 'done'; result: ReturnType<typeof runExperiment> }
  | { id: number; type: 'error'; message: string };

const post = (m: RunMessage) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = (e: MessageEvent<RunRequest>) => {
  const { id, config, data, customCase } = e.data;
  try {
    const result = runExperiment(config, data, (fraction, label) => post({ id, type: 'progress', fraction, label }), customCase);
    post({ id, type: 'done', result });
  } catch (err) {
    post({ id, type: 'error', message: (err as Error).message || 'The computation failed.' });
  }
};
