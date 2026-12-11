/**
 * User corpora. Everything happens in the browser: files are read into memory,
 * never stored, never transmitted. Accepted forms (docs/user-guide.md):
 *   1. a folder:            Corpus/<Author>/<any>.txt
 *   2. a .zip of that folder
 *   3. several .txt files:  author = text before the first "_" in the file name,
 *                           or from a manifest.csv with columns file,author
 *   4. one .csv / .tsv:     columns author,text (optional text_id)
 */
import { unzipSync } from 'fflate';
import type { Dataset } from '../engine/experiment';

export const LIMITS = { totalBytes: 50 * 1024 * 1024, files: 5000, fileBytes: 2 * 1024 * 1024, minAuthorsWarn: 20, minWordsWarn: 200 };

export class UploadError extends Error {}

export interface RawFile { path: string; bytes: Uint8Array }

export interface ParsedCorpus { dataset: Dataset; notes: string[] }

const decoder = new TextDecoder('utf-8', { fatal: true });
function decode(f: RawFile): string {
  try { return decoder.decode(f.bytes).replace(/^﻿/, ''); } catch { throw new UploadError(`${f.path} is not UTF-8 text. Save it as UTF-8 and try again.`); }
}

const base = (p: string) => p.split('/').pop() ?? p;
const words = (t: string) => (t.match(/\S+/g) ?? []).length;

export function checkLimits(files: { path: string; size: number }[]) {
  if (files.length > LIMITS.files) throw new UploadError(`Too many files (${files.length}); the limit is ${LIMITS.files}.`);
  const total = files.reduce((s, f) => s + f.size, 0);
  if (total > LIMITS.totalBytes) throw new UploadError(`The corpus is ${(total / 1048576).toFixed(1)} MB; the limit is 50 MB.`);
  const big = files.find((f) => f.size > LIMITS.fileBytes);
  if (big) throw new UploadError(`${big.path} is larger than 2 MB.`);
}

/** Minimal RFC 4180 parser (quoted fields, doubled quotes, embedded newlines). */
export function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (ch === '"') q = false; else field += ch;
    } else if (ch === '"' && field === '') q = true;
    else if (ch === sep) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

function fromTable(text: string, sep: string, name: string): Map<string, string[]> {
  const rows = parseDelimited(text, sep);
  const head = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
  const ai = head.indexOf('author'), ti = head.indexOf('text');
  if (ai < 0 || ti < 0) throw new UploadError(`${name} needs a header row with columns "author" and "text".`);
  const m = new Map<string, string[]>();
  rows.forEach((r) => {
    const a = (r[ai] ?? '').trim(), t = (r[ti] ?? '').trim();
    if (a && t) (m.get(a) ?? m.set(a, []).get(a)!).push(t);
  });
  return m;
}

/** Turn raw files into a dataset (author → texts), with notes about anything skipped or doubtful. */
export function parseCorpus(files: RawFile[], name = 'Uploaded corpus'): ParsedCorpus {
  checkLimits(files.map((f) => ({ path: f.path, size: f.bytes.length })));
  const notes: string[] = [];
  const clean = files.filter((f) => !/(^|\/)(__MACOSX|\.)/.test(f.path));
  let byAuthor = new Map<string, string[]>();
  const tables = clean.filter((f) => /\.(csv|tsv)$/i.test(f.path) && !/manifest\.csv$/i.test(f.path));
  const txts = clean.filter((f) => /\.txt$/i.test(f.path) && !/(^|\/)truth\.txt$/i.test(f.path));
  if (tables.length === 1 && !txts.length) {
    byAuthor = fromTable(decode(tables[0]), /\.tsv$/i.test(tables[0].path) ? '\t' : ',', tables[0].path);
  } else {
    if (!txts.length) throw new UploadError('No .txt files found. Upload a folder of author sub-folders, a zip of it, several .txt files, or one CSV/TSV file.');
    const skipped = clean.length - txts.length - clean.filter((f) => /manifest\.csv$|truth\.txt$/i.test(f.path)).length;
    if (skipped > 0) notes.push(`${skipped} file(s) that were not .txt were ignored.`);
    const manifestFile = clean.find((f) => /manifest\.csv$/i.test(f.path));
    const manifest = new Map<string, string>();
    if (manifestFile) {
      const rows = parseDelimited(decode(manifestFile), ',');
      const head = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
      const fi = head.indexOf('file'), ai = head.indexOf('author');
      if (fi < 0 || ai < 0) throw new UploadError('manifest.csv needs columns "file" and "author".');
      rows.forEach((r) => manifest.set(base(r[fi] ?? '').trim(), (r[ai] ?? '').trim()));
    }
    const dirs = txts.map((f) => f.path.split('/').slice(0, -1));
    // Drop a common root folder (e.g. "Corpus/") so the author is the folder that holds the files.
    const common = dirs.every((d) => d.length >= 2 && d[0] === dirs[0][0]) ? 1 : 0;
    for (const f of txts) {
      const d = f.path.split('/').slice(common, -1);
      let author = manifest.get(base(f.path)) || (d.length ? d[d.length - 1] : '');
      if (!author) {
        const m = base(f.path).match(/^([^_]+)_/);
        if (!m) throw new UploadError(`Cannot tell who wrote ${base(f.path)}: put files in author folders, name them Author_anything.txt, or add a manifest.csv.`);
        author = m[1];
      }
      const text = decode(f).trim();
      if (text) (byAuthor.get(author) ?? byAuthor.set(author, []).get(author)!).push(text);
    }
    if (clean.some((f) => /truth\.txt$/i.test(f.path))) notes.push('truth.txt was found and ignored: every text is used with the author of its folder or file name.');
  }
  const authors = [...byAuthor.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, docs]) => ({ id, docs }));
  if (!authors.length) throw new UploadError('No texts were found.');
  const single = authors.filter((a) => a.docs.length < 2);
  if (single.length) notes.push(`${single.length} author(s) have only one text: they give no same-author pairs.`);
  if (authors.length < LIMITS.minAuthorsWarn) notes.push(`Only ${authors.length} authors: calibration and validation will be unreliable (at least about ${LIMITS.minAuthorsWarn} recommended; more for a 70/20/10 split).`);
  const short = authors.flatMap((a) => a.docs).filter((t) => words(t) < LIMITS.minWordsWarn).length;
  if (short) notes.push(`${short} text(s) have fewer than ${LIMITS.minWordsWarn} words: expect weak, unstable evidence.`);
  const nDocs = authors.reduce((s, a) => s + a.docs.length, 0);
  notes.unshift(`${authors.length} authors, ${nDocs} texts, ${authors.flatMap((a) => a.docs).reduce((s, t) => s + words(t), 0).toLocaleString('en-GB')} words.`);
  return { dataset: { id: 'upload', name, authors }, notes };
}

/** Read files chosen in the browser (folder picker, file picker or drag and drop), unzipping a .zip in memory. */
export async function readFiles(list: File[]): Promise<ParsedCorpus> {
  checkLimits(list.map((f) => ({ path: f.webkitRelativePath || f.name, size: f.size })));
  const files: RawFile[] = [];
  for (const f of list) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const path = (f as File & { relPath?: string }).relPath || f.webkitRelativePath || f.name;
    if (/\.zip$/i.test(f.name)) {
      let total = 0;
      const entries = unzipSync(bytes, {
        filter: (e) => {
          if (e.originalSize > LIMITS.fileBytes) throw new UploadError(`${e.name} in the zip is larger than 2 MB.`);
          total += e.originalSize;
          if (total > LIMITS.totalBytes) throw new UploadError('The unzipped corpus is larger than 50 MB.');
          return !e.name.endsWith('/');
        },
      });
      for (const [name, data] of Object.entries(entries)) files.push({ path: name, bytes: data });
    } else files.push({ path, bytes });
  }
  const name = list.length === 1 ? list[0].name.replace(/\.(zip|csv|tsv)$/i, '') : (list[0]?.webkitRelativePath?.split('/')[0] || 'Uploaded corpus');
  return parseCorpus(files, name);
}

/** Collect files from a drag-and-drop, descending into folders. */
export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const f = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      Object.defineProperty(f, 'relPath', { value: prefix + f.name });
      out.push(f);
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const e of batch) await walk(e, `${prefix}${entry.name}/`);
      }
    }
  };
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry()).filter((e): e is FileSystemEntry => !!e);
  if (entries.length) for (const e of entries) await walk(e, '');
  else out.push(...dt.files);
  return out;
}
