/** KaTeX rendering (bundled with the app; no external requests). */
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { h } from './dom';

export function tex(src: string, display = false): HTMLElement {
  const el = h(display ? 'div' : 'span', { class: display ? 'math-display' : 'math-inline' });
  try {
    el.innerHTML = katex.renderToString(src, { displayMode: display, throwOnError: false, output: 'htmlAndMathml', strict: false });
  } catch {
    el.textContent = src;
  }
  return el;
}

/** Render text where $…$ marks inline maths. */
export function withMath(text: string): (HTMLElement | string)[] {
  return text.split(/(\$[^$]+\$)/g).filter(Boolean).map((part) => (part.startsWith('$') && part.endsWith('$') ? tex(part.slice(1, -1)) : part));
}
