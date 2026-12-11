/** Modal dialogs and the explanation drawer. */
import { citedRefs, equationsLatex, methodsMarkdown, referencesText, resultsCsv } from '../app/export';
import { exportConfigs, importConfigs } from '../app/persist';
import { run } from '../app/runner';
import { active, addConfig, derived, newFromPreset, notify, rename, restore, result, setData, state, toast } from '../app/store';
import { closeDialog, closeDrawer, ui } from '../app/ui';
import { PRESETS } from '../config/presets';
import { LIMITS, readFiles, UploadError, filesFromDrop } from '../corpus/upload';
import { loadBuiltinCorpus } from '../corpus/builtin';
import { DECISION_BY_ID } from '../kb/decisions';
import { GLOSSARY } from '../kb/concepts';
import { formatReference, REFERENCES } from '../kb/references';
import { statusChip } from '../views/decision';
import { download, fmtInt, h, icon, slug } from './dom';
import { tex } from './math';

const refLine = (k: string) => h('li', { class: 'ref' }, formatReference(REFERENCES[k]), REFERENCES[k].checked ? null : h('span', { class: 'tag tag-verify', 'data-tip': 'Not yet checked against the original publication' }, 'to verify'));

export function renderDrawer(): HTMLElement | null {
  if (!ui.drawer) return null;
  const d = DECISION_BY_ID[ui.drawer.decision], o = ui.drawer.option ? d.options.find((x) => x.id === ui.drawer!.option) : undefined;
  const level = state.level;
  const list = (title: string, xs?: string[]) => (xs?.length ? [h('h4', null, title), h('ul', null, xs.map((x) => h('li', null, x)))] : null);
  const body = o ? [
    h('div', { class: 'eyebrow' }, `Decision ${d.num} · ${d.title}`),
    h('h2', { id: 'drawer-title' }, o.name, ' ', statusChip(o.status)),
    o.aka?.length ? h('p', { class: 'small muted' }, `Also called: ${o.aka.join(', ')}`) : null,
    h('p', { class: 'lead' }, o.short),
    h('div', { class: 'levels' }, (['intro', 'intermediate', 'advanced'] as const).map((l) => h('div', { class: `lvl ${l === level ? 'on' : ''}` }, h('div', { class: 'label-caps' }, { intro: 'Introductory', intermediate: 'Intermediate', advanced: 'Advanced' }[l]), h('p', null, o.explain[l])))),
    o.formula?.length ? [h('h4', null, 'Formula'), o.formula.map((f) => [tex(f.tex, true), f.caption ? h('p', { class: 'small' }, f.caption) : null, f.vars?.length ? h('dl', { class: 'vars' }, f.vars.flatMap(([s, m]) => [h('dt', null, tex(s)), h('dd', null, m)])) : null])] : null,
    o.example ? [h('h4', null, 'Example'), h('pre', { class: 'code' }, o.example)] : null,
    list('Assumptions', o.assumptions), list('Advantages', o.pros), list('Limitations', o.cons),
    o.forensic ? [h('h4', null, 'Forensic implications'), h('p', null, o.forensic)] : null,
    o.io ? h('p', { class: 'small muted' }, `Input: ${o.io.in} → output: ${o.io.out}`) : null,
    o.refs?.length ? [h('h4', null, 'References'), h('ul', { class: 'refs' }, o.refs.filter((k) => REFERENCES[k]).map(refLine))] : null,
  ] : [
    h('div', { class: 'eyebrow' }, `Decision ${d.num}`),
    h('h2', { id: 'drawer-title' }, d.title),
    h('p', { class: 'lead' }, d.question),
    h('div', { class: 'levels' }, (['intro', 'intermediate', 'advanced'] as const).map((l) => h('div', { class: `lvl ${l === level ? 'on' : ''}` }, h('div', { class: 'label-caps' }, { intro: 'Introductory', intermediate: 'Intermediate', advanced: 'Advanced' }[l]), h('p', null, d.explain[l])))),
    h('h4', null, 'Options'), h('ul', null, d.options.map((x) => h('li', null, h('strong', null, x.name), ' — ', x.short, ' ', statusChip(x.status)))),
    d.refs?.length ? [h('h4', null, 'References'), h('ul', { class: 'refs' }, d.refs.filter((k) => REFERENCES[k]).map(refLine))] : null,
  ];
  return h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'drawer-title' },
    h('button', { class: 'icon-btn drawer-close', 'aria-label': 'Close explanation', onclick: closeDrawer, 'data-focus': 'drawer-close' }, icon('cross')),
    body);
}

/** Dialog content; main.ts places it in a single persistent <dialog> (so focus survives re-renders). */
function shell(title: string, ...body: (Node | null | (Node | null)[])[]) {
  return h('div', { class: 'modal-body' },
    h('div', { class: 'modal-head' }, h('h2', { id: 'modal-title' }, title), h('button', { class: 'icon-btn', 'aria-label': 'Close', id: 'modal-close', onclick: closeDialog }, icon('cross'))),
    ui.message ? h('div', { class: 'banner banner-blocked', role: 'alert' }, ui.message) : null,
    body);
}

export function renderDialog(): HTMLElement | null {
  switch (ui.dialog) {
    case 'presets': return presets();
    case 'history': return history();
    case 'data': return data();
    case 'export': return exporter();
    case 'help': return help();
    case 'references': return references();
    case 'rename': return renameDialog();
    case 'import': return importDialog();
    default: return null;
  }
}

function presets() {
  const group = (kind: string, title: string, note: string) => h('section', null, h('h3', { class: 'sub-title' }, title), h('p', { class: 'small muted' }, note),
    PRESETS.filter((p) => p.kind === kind).map((p) => h('div', { class: 'preset' },
      h('div', null, h('strong', null, p.name), h('p', { class: 'small' }, p.summary),
        p.refs?.length ? h('p', { class: 'small muted' }, p.refs.map((k) => formatReference(REFERENCES[k])).join(' · ')) : null,
        p.deviations?.length ? h('details', { class: 'small' }, h('summary', null, 'Simplifications and deviations'), h('ul', null, p.deviations.map((x) => h('li', null, x)))) : null),
      h('button', { class: 'btn', onclick: () => { newFromPreset(p.id); closeDialog(); } }, 'Use'))));
  return shell('Start a configuration',
    group('published', 'Based on published systems', 'Inspired by the cited work, with the simplifications listed. Not exact reproductions: none has been verified against the original publication.'),
    group('conventional', 'Conventional systems', 'One example of each architecture.'),
    group('problematic', 'For exploration', 'A system with deliberate methodological problems. Use the Decision view to find and fix them.'));
}

function history() {
  const past = state.past[state.activeId] ?? [];
  return shell(`History of “${active().meta.name}”`,
    past.length ? h('ol', { class: 'history', reversed: true }, [...past].map((e, i) => ({ e, i })).reverse().map(({ e, i }) => h('li', null,
      h('span', { class: 'small muted' }, new Date(e.at).toLocaleTimeString('en-GB')), ' ', e.label,
      h('button', { class: 'link-btn', onclick: () => { restore(i); closeDialog(); }, 'data-tip': 'Return to the configuration as it was before this change (can be undone)' }, 'Restore')))) : h('p', { class: 'muted' }, 'No changes yet in this session.'),
    h('p', { class: 'small muted' }, 'History is kept for this browser session; configurations themselves are saved in this browser.'));
}

let uploadBusy = false;
function data() {
  const cfg = active(), d = cfg.data;
  const num = (label: string, value: number, min: number, max: number, step: number, set: (v: number) => void, tip: string) =>
    h('div', { class: 'param' }, h('label', { 'data-tip': tip }, label, h('input', { type: 'number', class: 'num', value: String(value), min, max, step, onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); if (Number.isFinite(v)) set(Math.min(max, Math.max(min, v))); } })));
  const onFiles = async (files: File[]) => {
    if (!files.length) return;
    uploadBusy = true; ui.message = null; notify();
    try {
      const p = await readFiles(files);
      state.upload = p.dataset; state.uploadNotes = p.notes;
      if (cfg.data.corpus !== 'upload') setData('Corpus: uploaded', (x) => { x.corpus = 'upload'; }); else void run(true);
      toast('Corpus loaded', p.notes[0]);
    } catch (e) {
      ui.message = e instanceof UploadError ? e.message : `Could not read the files: ${(e as Error).message}`;
    } finally { uploadBusy = false; notify(); }
  };
  const input = (attrs: Record<string, unknown>, label: string, tip: string) => {
    const el = h('input', { type: 'file', class: 'visually-hidden', ...attrs, onchange: (e: Event) => { void onFiles([...((e.target as HTMLInputElement).files ?? [])]); } });
    return h('label', { class: 'btn', 'data-tip': tip }, el, label);
  };
  const testAuthors = result(cfg).r?.split.test ?? [];
  const authorName = (id: string) => result(cfg).r?.authorNames?.[id] ?? id;
  const empirical = h('section', null,
    h('h3', { class: 'sub-title' }, 'Corpus'),
    h('div', { class: 'segmented' },
      h('button', { class: d.corpus === 'enron' ? 'on' : '', onclick: () => { setData('Corpus: Enron', (x) => { x.corpus = 'enron'; }); void loadBuiltinCorpus(); } }, 'Enron (built-in)'),
      h('button', { class: d.corpus === 'upload' ? 'on' : '', onclick: () => setData('Corpus: uploaded', (x) => { x.corpus = 'upload'; }) }, 'Your own corpus')),
    d.corpus === 'enron' ? h('p', { class: 'small' }, `Sent email of ${state.corpus.meta ? (state.corpus.meta.counts as Record<string, number>).authors : 120} Enron employees, cut into 500-word documents (4–20 per author), quoted text removed and email addresses, URLs and phone numbers masked. Source: CMU Enron Email Dataset (Klimt & Yang 2004).`) :
      h('div', { class: 'upload' },
        h('div', { class: 'dropzone', tabindex: '0', ondragover: (e: DragEvent) => e.preventDefault(), ondrop: async (e: DragEvent) => { e.preventDefault(); if (e.dataTransfer) void onFiles(await filesFromDrop(e.dataTransfer)); } },
          icon('upload', 22), h('p', null, uploadBusy ? 'Reading…' : 'Drop a folder, a zip file, text files or a CSV here'),
          h('div', { class: 'upload-btns' },
            input({ webkitdirectory: true, multiple: true }, 'Choose a folder', 'A folder with one sub-folder per author, each holding .txt files'),
            input({ accept: '.zip' }, 'Choose a zip', 'A zip of that folder'),
            input({ accept: '.txt,.csv', multiple: true }, 'Choose files', 'Several .txt files named Author_anything.txt (or with a manifest.csv), or one .csv/.tsv file with columns author,text'))),
        h('ul', { class: 'small muted' },
          h('li', null, 'Folder: ', h('code', null, 'Corpus/AuthorName/any.txt'), '. Zip: the same, zipped. Files: ', h('code', null, 'Author_anything.txt'), ' or a ', h('code', null, 'manifest.csv'), ' (file,author). Table: one ', h('code', null, '.csv'), '/', h('code', null, '.tsv'), ' with columns author,text.'),
          h('li', null, `Plain text in UTF-8. Limits: ${LIMITS.totalBytes / 1048576} MB in total, ${fmtInt(LIMITS.files)} files, ${LIMITS.fileBytes / 1048576} MB per file.`),
          h('li', null, 'Each author needs at least 2 texts; at least about 20 authors are needed for meaningful calibration.'),
          h('li', null, 'Your texts stay in this browser’s memory only: they are never uploaded to a server or stored. Close the tab or press “Clear” to remove them.')),
        state.upload ? h('div', { class: 'upload-status' }, h('strong', null, state.upload.name), h('ul', { class: 'small' }, state.uploadNotes.map((n) => h('li', null, n))),
          h('button', { class: 'btn ghost', onclick: () => { state.upload = null; state.uploadNotes = []; notify(); toast('Uploaded corpus cleared'); } }, icon('trash', 14), ' Clear')) : null),
    h('h3', { class: 'sub-title' }, 'Validation data'),
    h('div', { class: 'param-grid' },
      num('Training %', Math.round(d.split[0] * 100), 10, 90, 5, (v) => setData(`Split: training ${v}%`, (x) => { const rest = 1 - v / 100, r2 = x.split[1] / (x.split[1] + x.split[2]); x.split = [v / 100, rest * r2, rest * (1 - r2)]; }), 'Proportion of authors used to choose the vocabulary and model the population'),
      num('Calibration %', Math.round(d.split[1] * 100), 5, 80, 5, (v) => setData(`Split: calibration ${v}%`, (x) => { const t = Math.max(0.05, 1 - x.split[0] - v / 100); x.split = [1 - v / 100 - t, v / 100, t]; }), 'Authors whose pairs train the score-to-LR model'),
      h('div', { class: 'param' }, h('label', null, 'Test %', h('output', null, ` ${Math.round(d.split[2] * 100)}`))),
      num('Seed', d.seed, 1, 2 ** 31 - 1, 1, (v) => setData(`Seed ${v}`, (x) => { x.seed = v; }), 'Random seed for the split and pair sampling: the same seed reproduces the same results'),
      num('Max different-author pairs', d.maxDifferentPairs, 500, 50000, 500, (v) => setData(`Max DA pairs ${v}`, (x) => { x.maxDifferentPairs = v; }), 'Per set; sampled with the seed')),
    h('h3', { class: 'sub-title' }, 'The case'),
    h('div', { class: 'segmented' },
      h('button', { class: d.case.source === 'test' ? 'on' : '', onclick: () => setData('Case: from test authors', (x) => { x.case = { source: 'test' }; }) }, 'Two test documents'),
      h('button', { class: d.case.source === 'custom' ? 'on' : '', onclick: () => setData('Case: own texts', (x) => { x.case = { source: 'custom' }; }) }, 'Your own texts')),
    d.case.source === 'test' ? h('div', { class: 'param-grid' },
      h('div', { class: 'param' }, h('label', null, 'Questioned author', h('select', { onchange: (e: Event) => setData('Case: questioned author', (x) => { x.case.questionedAuthor = (e.target as HTMLSelectElement).value; }) }, testAuthors.map((a) => h('option', { value: a, selected: a === (d.case.questionedAuthor ?? testAuthors[0]) }, authorName(a)))))),
      h('div', { class: 'param' }, h('label', null, 'Known author', h('select', { onchange: (e: Event) => setData('Case: known author', (x) => { x.case.knownAuthor = (e.target as HTMLSelectElement).value; }) }, testAuthors.map((a) => h('option', { value: a, selected: a === (d.case.knownAuthor ?? d.case.questionedAuthor ?? testAuthors[0]) }, authorName(a)))))),
      num('Questioned document', (d.case.questionedDoc ?? 1) + 1, 1, 20, 1, (v) => setData('Case: questioned document', (x) => { x.case.questionedDoc = v - 1; }), 'Document number within the author'),
      num('Known document', (d.case.knownDoc ?? 0) + 1, 1, 20, 1, (v) => setData('Case: known document', (x) => { x.case.knownDoc = v - 1; }), 'Document number within the author'),
      testAuthors.length ? null : h('p', { class: 'small muted' }, 'Run the system once to list the test authors.')) :
      h('div', { class: 'case-texts' },
        h('label', null, 'Questioned text', h('textarea', { rows: 5, placeholder: 'Paste the questioned text', onchange: (e: Event) => { state.customCase = { q: (e.target as HTMLTextAreaElement).value, k: state.customCase?.k ?? '' }; void run(true); } }, state.customCase?.q ?? '')),
        h('label', null, 'Known text', h('textarea', { rows: 5, placeholder: 'Paste the known text', onchange: (e: Event) => { state.customCase = { k: (e.target as HTMLTextAreaElement).value, q: state.customCase?.q ?? '' }; void run(true); } }, state.customCase?.k ?? '')),
        h('p', { class: 'small muted' }, 'Kept in memory only. Use texts of the same register and length as the validation data, or the validation results will not apply.')));
  const sim = d.simulation;
  const simulation = h('section', null,
    h('h3', { class: 'sub-title' }, 'Simulation settings'),
    h('p', { class: 'small' }, 'Synthetic authors are generated from these assumptions (Dirichlet author and document profiles around a Zipf-shaped population, Poisson counts).'),
    h('div', { class: 'param-grid' },
      num('Authors', sim.authors, 20, 400, 10, (v) => setData(`Simulation: ${v} authors`, (x) => { x.simulation.authors = v; }), 'Number of synthetic authors'),
      num('Documents per author', sim.docsPerAuthor, 2, 30, 1, (v) => setData(`Simulation: ${v} documents/author`, (x) => { x.simulation.docsPerAuthor = v; }), 'Documents generated for each author'),
      num('Features', sim.features, 10, 400, 10, (v) => setData(`Simulation: ${v} features`, (x) => { x.simulation.features = v; }), 'Number of synthetic features'),
      num('Document length', sim.docLength, 50, 5000, 50, (v) => setData(`Simulation: length ${v}`, (x) => { x.simulation.docLength = v; }), 'Units per document'),
      num('Between-author concentration α', sim.between, 5, 5000, 5, (v) => setData(`Simulation: α = ${v}`, (x) => { x.simulation.between = v; }), 'Larger: authors more alike, so harder to tell apart'),
      num('Within-author concentration β', sim.within, 5, 20000, 5, (v) => setData(`Simulation: β = ${v}`, (x) => { x.simulation.within = v; }), 'Larger: an author’s documents more alike (less overdispersion)'),
      num('Seed', d.seed, 1, 2 ** 31 - 1, 1, (v) => setData(`Seed ${v}`, (x) => { x.seed = v; }), 'Same seed, same synthetic data')));
  return shell('Data',
    h('p', null, 'Mode: ', h('strong', null, { illustrative: 'Illustrative', simulation: 'Simulated', empirical: 'Empirical' }[d.mode]), '. ',
      d.mode === 'illustrative' ? 'No data are used: views show invented examples. Switch mode in the top bar.' : d.mode === 'simulation' ? 'Synthetic data generated from the settings below.' : 'Real texts and implemented methods.'),
    d.mode === 'empirical' ? empirical : d.mode === 'simulation' ? simulation : null);
}

function exporter() {
  const cfg = active(), { assessment } = derived(), { r, current } = result(cfg);
  const name = slug(cfg.meta.name);
  const item = (label: string, note: string, fn: () => void, disabled = false) => h('div', { class: 'export-item' }, h('div', null, h('strong', null, label), h('p', { class: 'small muted' }, note)), h('button', { class: 'btn', disabled, onclick: fn }, icon('download', 14), ' Download'));
  return shell('Export',
    item('Configuration', 'JSON in the documented hood-rat/config format: reopens the system exactly, and with the data reproduces its results.', () => download(`${name}.hood-rat.json`, exportConfigs([cfg]))),
    item('All configurations', 'Every configuration in this workspace, in one file.', () => download('hood-rat-workspace.json', exportConfigs(state.configs))),
    item('Methods description', 'Markdown: proposed, configured and executed methodology, with references.', () => download(`${name}-methods.md`, methodsMarkdown(cfg, assessment, r), 'text/markdown')),
    item('Equations', 'LaTeX source of the formulas of the selected methods.', () => download(`${name}-equations.tex`, equationsLatex(cfg), 'text/x-tex')),
    item('Results', current ? 'Test-set log10 LRs with ground truth (CSV).' : 'Available after a run of the current configuration.', () => download(`${name}-test-lrs.csv`, resultsCsv(r!), 'text/csv'), !current),
    item('References', 'All works cited for the selected methods (plain text; entries marked “to verify” have not been checked).', () => download(`${name}-references.txt`, referencesText(citedRefs(cfg)), 'text/plain')),
    h('p', { class: 'small muted' }, 'Charts and the pipeline diagram have their own SVG buttons. Code: see the Implementation view.'));
}

function help() {
  return shell('How Hood-rat works',
    h('p', null, 'Hood-rat helps you build, inspect and compare likelihood-ratio (LR) systems for forensic authorship analysis. An LR system is defined by 12 decisions, in four stages. Every view shows the same system from a different perspective.'),
    h('h3', { class: 'sub-title' }, 'Three data modes'),
    h('ul', null,
      h('li', null, h('strong', null, 'Illustrative: '), 'invented numbers that explain a concept. Never results.'),
      h('li', null, h('strong', null, 'Simulated: '), 'computed from synthetic data generated under assumptions you set.'),
      h('li', null, h('strong', null, 'Empirical: '), 'computed from real texts (the Enron corpus or your own) with the implemented methods.')),
    h('p', { class: 'small' }, 'Every chart carries a badge saying which of these it is.'),
    h('h3', { class: 'sub-title' }, 'Method status'),
    h('ul', null, h('li', null, statusChip('executable'), ' implemented and tested against independent reference values.'), h('li', null, statusChip('simulated'), ' runs on synthetic data only.'), h('li', null, statusChip('described'), ' explained but not implemented: a system using it can be designed, not run.')),
    h('h3', { class: 'sub-title' }, 'Feedback'),
    h('ul', null, h('li', null, icon('cross', 14), ' Incompatible: the combination cannot work.'), h('li', null, icon('warn', 14), ' Caution: defensible only with justification.'), h('li', null, icon('info', 14), ' Guidance.'), h('li', null, 'Compatible does not mean valid: only validation shows that.')),
    h('h3', { class: 'sub-title' }, 'Privacy'),
    h('p', { class: 'small' }, 'Hood-rat runs entirely in your browser. No text is sent anywhere; uploaded or pasted texts are held in memory only and disappear when you close the tab. Configurations (not texts) are saved in this browser’s local storage.'),
    h('h3', { class: 'sub-title' }, 'Keyboard'),
    h('p', { class: 'small' }, 'Tab moves between controls, Enter or Space activates, Esc closes. Ctrl+Z / Ctrl+Y undo and redo. Tooltips also appear on keyboard focus.'),
    h('h3', { class: 'sub-title' }, 'Glossary'),
    h('dl', { class: 'kv glossary' }, Object.entries(GLOSSARY).flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
    h('p', { class: 'small muted' }, 'Hood-rat v0.1 · jb11.org/hood-rat'));
}

function references() {
  const keys = Object.keys(REFERENCES).sort();
  return shell('References',
    h('p', { class: 'small muted' }, `${keys.length} works. Entries marked “to verify” have not yet been checked against the original publication.`),
    h('ul', { class: 'refs' }, keys.map(refLine)));
}

function renameDialog() {
  const input = h('input', { type: 'text', value: active().meta.name, 'aria-label': 'Configuration name', class: 'wide', 'data-focus': 'rename' });
  return shell('Rename configuration', h('form', { onsubmit: (e: Event) => { e.preventDefault(); rename(input.value); closeDialog(); } }, input, h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'Rename'))));
}

function importDialog() {
  return shell('Import configurations',
    h('p', { class: 'small' }, 'Choose a .json file exported from Hood-rat (one configuration or a workspace). Imported configurations are added; nothing is replaced.'),
    h('label', { class: 'btn' }, h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: async (e: Event) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      try {
        const cs = importConfigs(await f.text());
        cs.forEach((c, i) => addConfig(c, i === cs.length - 1));
        closeDialog();
        toast(`Imported ${cs.length} configuration${cs.length > 1 ? 's' : ''}`);
      } catch (err) { ui.message = (err as Error).message; notify(); }
    } }), icon('upload', 14), ' Choose file'));
}

