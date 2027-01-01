// Small helpers that every part of the Costs page builds with. Imports nothing.

export const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); return e }
export const pct = (v, t) => { const p = 100 * v / t; return v > 0 && p < .05 ? '<0.1%' : v > 0 ? (p > 99.95 ? '100' : p.toFixed(1)) + '%' : '0%' }
export const button = (text, click) => { const b = el('button', 'pill', text); b.type = 'button'; b.onclick = click; return b }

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

// Buttons that open what is under them, one at a time. The clicked one stays where it is on the screen. `close` shuts what stands open inside.
export function oneOpen(close) {
  const all = []
  return (b, inside) => {
    b.type = 'button'
    b.ariaExpanded = 'false'
    inside.hidden = true
    all.push({ b, inside })
    b.onclick = () => {
      const show = inside.hidden, y = b.getBoundingClientRect().top
      close()
      for (const k of all) { k.inside.hidden = !(show && k.b === b); k.b.ariaExpanded = String(!k.inside.hidden) }
      scrollBy({ top: b.getBoundingClientRect().top - y, behavior: 'instant' })
    }
    return el('div', 'kind', b, inside)
  }
}
// Makes `b` show all rows, or the first ones again. `change` is told which before the rows change.
export function showMore(b, rows, first, change) {
  b.type = 'button'
  b.ariaExpanded = 'false'
  b.onclick = () => {
    const show = b.ariaExpanded === 'false'
    change(show)
    rows.forEach((r, i) => { r.hidden = !show && i >= first })
    b.ariaExpanded = String(show)
    b.textContent = show ? 'Show less' : 'Show more'
  }
  return b
}
