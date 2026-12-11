/** Loads the built-in Enron corpus (public/corpus/enron.json) once, from the same site. */
import type { Dataset } from '../engine/experiment';
import { notify, state } from '../app/store';

let inflight: Promise<Dataset | null> | null = null;

export function loadBuiltinCorpus(): Promise<Dataset | null> {
  if (state.corpus.data) return Promise.resolve(state.corpus.data);
  if (inflight) return inflight;
  state.corpus = { status: 'loading', data: null };
  notify();
  inflight = fetch(`${import.meta.env.BASE_URL}corpus/enron.json`)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((j: { meta: Record<string, unknown>; authors: { id: string; name?: string; docs: string[] }[] }) => {
      const data: Dataset = { id: 'enron', name: 'Enron sent email (built-in)', authors: j.authors.map((a) => ({ id: a.id, name: a.name, docs: a.docs })) };
      state.corpus = { status: 'ready', data, meta: j.meta };
      notify();
      return data;
    })
    .catch((e: Error) => {
      state.corpus = { status: 'error', data: null, error: `Could not load the Enron corpus (${e.message}).` };
      notify();
      return null;
    })
    .finally(() => { inflight = null; });
  return inflight;
}
