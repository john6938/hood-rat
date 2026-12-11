/** Interface-only state (open dialogs, explanation drawer). Not part of the configuration. */
import type { DecisionId } from '../config/schema';
import { notify } from './store';

export type DialogKind = 'presets' | 'history' | 'data' | 'export' | 'help' | 'references' | 'rename' | 'import';
export const ui: { dialog: DialogKind | null; drawer: { decision: DecisionId; option?: string } | null; message: string | null } = { dialog: null, drawer: null, message: null };

export function openDialog(d: DialogKind) { ui.dialog = d; notify(); }
const closeHooks: (() => void)[] = [];
/** Run when any dialog closes (e.g. to discard unapplied changes). */
export const onDialogClose = (fn: () => void) => { closeHooks.push(fn); };
export function closeDialog() { ui.dialog = null; ui.message = null; closeHooks.forEach((f) => f()); notify(); }
export function openDrawer(decision: DecisionId, option?: string) { ui.drawer = { decision, option }; notify(); }
export function closeDrawer() { ui.drawer = null; notify(); }
