// Small helpers that every part of the Costs page builds with. Imports nothing.
export const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); return e }
export const pct = (v, t) => { const p = 100 * v / t; return v > 0 && p < .05 ? '<0.1%' : v > 0 ? (p > 99.95 ? '100' : p.toFixed(1)) + '%' : '0%' }
export const button = (text, click) => { const b = el('button', 'pill', text); b.type = 'button'; b.onclick = click; return b }
