/** Citations: author–year links that open the References page at the cited work. */
import { openReference } from '../app/ui';
import { citeShort, findCitations, REFERENCES } from '../kb/references';
import { h } from './dom';

export function citeLink(key: string, label?: string): HTMLElement | string {
  const r = REFERENCES[key];
  if (!r) return label ?? key;
  return h('a', { href: `#ref-${key}`, class: 'cite', 'data-tip': 'Show the full reference', onclick: (e: Event) => { e.preventDefault(); openReference(key); } }, label ?? citeShort(r));
}

/** A list of citations, "A (2001); B & C (2002)". */
export function citeList(keys: string[] | undefined): (HTMLElement | string)[] {
  return (keys ?? []).filter((k) => REFERENCES[k]).flatMap((k, i) => (i ? ['; ', citeLink(k)] : [citeLink(k)]));
}

/** Running text with every recognised author–year citation turned into a link. */
export function prose(text: string): (HTMLElement | string)[] {
  const out: (HTMLElement | string)[] = [];
  let at = 0;
  for (const m of findCitations(text)) {
    if (m.start > at) out.push(text.slice(at, m.start));
    out.push(citeLink(m.key, text.slice(m.start, m.end)));
    at = m.end;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** The lay and the technical explanation, one after the other under their headings. */
export function explanation(e: { lay: string; technical: string[] }, opts: { lead?: boolean } = {}): HTMLElement {
  return h('div', { class: 'explain' },
    h('section', { class: 'explain-part explain-lay' }, h('h4', { class: 'label-caps' }, 'Lay explanation'), h('p', { class: opts.lead ? 'lead' : '' }, prose(e.lay))),
    h('section', { class: 'explain-part explain-tech' }, h('h4', { class: 'label-caps' }, 'Technical explanation'), e.technical.map((t) => h('p', null, prose(t)))));
}
