/**
 * Browser-local persistence. Only configurations and interface preferences are
 * stored (localStorage, this browser only). Texts — built-in, uploaded or
 * pasted — are never stored and never leave the browser.
 */
import { type Config, parseConfig } from '../config/schema';

const KEY = 'ratview.workspace.v1';
/** Storage key and formats used before the rename from Hood-rat; read once, then saved under the new key. */
const LEGACY_KEY = 'hood-rat.workspace.v1';
const isWorkspace = (f?: string) => f === 'ratview/workspace' || f === 'hood-rat/workspace';

export interface SavedWorkspace {
  format: 'ratview/workspace';
  version: 1;
  savedAt?: string;
  configs: Config[];
  activeId: string;
  /** No longer used (explanation levels were removed); ignored when reading older saves. */
  level?: string;
  view?: string;
  split?: string | null;
}

export function saveWorkspace(w: Omit<SavedWorkspace, 'format' | 'version' | 'savedAt'>): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ format: 'ratview/workspace', version: 1, savedAt: new Date().toISOString(), ...w }));
    return true;
  } catch {
    return false;  // storage disabled or full: the app keeps working without persistence
  }
}

export function loadWorkspace(): SavedWorkspace | null {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const w = JSON.parse(raw) as SavedWorkspace;
    if (!isWorkspace(w.format) || !Array.isArray(w.configs) || !w.configs.length) return null;
    // Re-validate each stored configuration, keeping its identity.
    const configs = w.configs.map((c) => ({ ...parseConfig(c), meta: c.meta }));
    return { ...w, format: 'ratview/workspace', configs };
  } catch {
    return null;
  }
}

export function clearWorkspace() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(LEGACY_KEY); } catch { /* ignore */ }
}

/** Export file format for one or more configurations. */
export function exportConfigs(configs: Config[]): string {
  return JSON.stringify(configs.length === 1 ? configs[0] : { format: 'ratview/configurations', version: 1, exported: new Date().toISOString(), configurations: configs }, null, 2);
}

export function importConfigs(text: string): Config[] {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('The file is not valid JSON.'); }
  const o = raw as { format?: string; configurations?: unknown[] };
  if (o && (o.format === 'ratview/configurations' || o.format === 'hood-rat/configurations') && Array.isArray(o.configurations)) return o.configurations.map(parseConfig);
  return [parseConfig(raw)];
}
