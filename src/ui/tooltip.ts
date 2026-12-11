/**
 * Tooltips: any element with data-tip="…" shows a short explanation on hover
 * AND on keyboard focus (so they are reachable without a mouse). Escape hides
 * the tooltip. Longer content belongs in the explanation drawer, not here.
 */
let tip: HTMLDivElement | null = null;
let owner: Element | null = null;

function show(el: Element) {
  const text = el.getAttribute('data-tip');
  if (!text) return;
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'tooltip';
    tip.id = 'tooltip';
    tip.setAttribute('role', 'tooltip');
    document.body.append(tip);
  }
  owner = el;
  tip.textContent = text;
  tip.hidden = false;
  el.setAttribute('aria-describedby', 'tooltip');
  const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
  let top = r.bottom + 8, left = r.left + r.width / 2 - t.width / 2;
  if (top + t.height > window.innerHeight - 8) top = r.top - t.height - 8;
  left = Math.max(8, Math.min(left, window.innerWidth - t.width - 8));
  tip.style.top = `${top + window.scrollY}px`;
  tip.style.left = `${left + window.scrollX}px`;
}

function hide() {
  if (tip) tip.hidden = true;
  owner?.removeAttribute('aria-describedby');
  owner = null;
}

export function installTooltips() {
  const find = (e: Event) => (e.target instanceof Element ? e.target.closest('[data-tip]') : null);
  document.addEventListener('mouseover', (e) => { const el = find(e); if (el && el !== owner) show(el); else if (!el && owner) hide(); });
  document.addEventListener('focusin', (e) => { const el = find(e); if (el) show(el); });
  document.addEventListener('focusout', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  document.addEventListener('scroll', hide, true);
}
