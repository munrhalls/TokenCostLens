// Small helpers that every part of the Costs page builds with. Imports nothing.

export const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); return e }
export const pct = (v, t) => { const p = 100 * v / t; return v > 0 && p < .05 ? '<0.1%' : v > 0 ? (p > 99.95 ? '100' : p.toFixed(1)) + '%' : '0%' }
export const button = (text, click) => { const b = el('button', 'pill', text); b.type = 'button'; b.onclick = click; return b }

export const n = v => v.toLocaleString('en-US')
export const many = (v, word) => `${n(v)} ${word}${v === 1 ? '' : 's'}`
export const facts = rows => el('dl', 'facts', ...rows.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]))
export const head = (what, name, sub, close) => el('div', 'head', el('h2', '', el('span', '', what + ': '), name), button('Close', close), el('p', '', sub))
export function titled(title, rows, tag = 'h2') {
  const b = el('button', 'explain', 'Explanation'), list = el('dl', 'meaning', ...rows.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))))
  b.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9"/><path d="M10 9v5.5"/><path d="M10 5.7v.1"/></svg>')
  b.type = 'button'
  b.ariaExpanded = 'false'
  list.hidden = true
  b.onclick = () => { list.hidden = !list.hidden; b.ariaExpanded = String(!list.hidden) }
  return [el('div', 'titled', el(tag, '', title), b), list]
}
