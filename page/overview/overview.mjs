// The Costs page: one screen per tool, drawn from sample data for now.
// Data: { total, start, end, unpriced?, split, projects, conversations, prompts }. A split is dollars by model, then by kind of cost.
const TOOLS = {
  claude: {
    title: 'Your Claude Code costs', step: 60,
    // Up to three slices. `label` is the colour of the name beside the pie.
    models: [
      { name: 'Opus', color: '#a8431c', has: m => m === 'opus' },
      { name: 'Sonnet', color: '#54200b', has: m => m === 'sonnet' },
      { name: 'Haiku', color: '#dd8058', label: '#b4532c', has: m => m === 'haiku' },
    ],
    rows: [['Cache write', 'write'], ['Output', 'output'], ['Cache read', 'read'], ['1h re-write', 'exp1h'], ['Input, search', 'input', 'search'], ['5min re-write', 'exp5m']],
  },
  codex: {
    title: 'Your Codex costs', step: 96,
    models: [
      { name: 'Astra', color: '#222a5e', has: m => m === 'gpt-6.3-astra' },
      { name: 'Other', color: '#8592c4', label: '#4f5c94', has: m => m !== 'gpt-6.3-astra' },
    ],
    rows: [['Cache read', 'read'], ['Input', 'input'], ['Output', 'output'], ['Cache write', 'write']],
  },
}
const SHOWN = 5, INK = '#191919'

const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); return e }
const sum = l => l.reduce((a, b) => a + b, 0)
const usd = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pct = (v, t) => { const p = 100 * v / t; return v > 0 && p < .05 ? '<0.1%' : v > 0 ? (p > 99.95 ? '100' : p.toFixed(1)) + '%' : '0%' }
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const text = (x, y, s, at = '') => `<text x="${x}" y="${y}" ${at}>${s}</text>`
const svg = (box, w, h, label, body) => {
  const e = el('div')
  e.innerHTML = `<svg viewBox="${box}" width="${w}" height="${h}" role="img" aria-label="${label}">${body}</svg>`
  return e
}

// Where the slices and their labels go. Labels stand in one column right of the pie, so every slice must reach the right side.
// First choice: the biggest slice's label at the top, the others below. If that doesn't fit the shares, the smallest slice
// faces right with the bigger ones above and below it: that works for any shares.
const R = 165, TURN = 2 * Math.PI, THIN = .12, DEG = Math.PI / 180
const within = (angle, s) => (((angle - s.from) % TURN) + TURN) % TURN < s.to - s.from - .07
function place(slices) {
  const lay = (order, start) => { let at = start; return order.map(s => ({ ...s, from: at, to: at += TURN * s.share })) }
  const aim = (s, y) => { // the point on the slice's edge that its label line starts from
    const slot = y == null ? null : Math.acos(-y / (R - 2))
    const level = slot !== null && (s.share > .9999 || within(slot, s))
    const angle = level ? slot : (s.from + s.to) / 2
    return { ...s, level, x: (R - 2) * Math.sin(angle), edge: -(R - 2) * Math.cos(angle) }
  }
  const only = slices.find(s => s.share > .9999)
  if (only) return lay([only], 0).map(s => { const a = aim(s, -153); return { ...a, y: a.edge } })
  const [big, mid, small] = slices
  const height = s => s.share < THIN ? 108 : 76
  let floor = -Infinity
  const first = lay([mid, small, big].filter(s => s?.share), Math.max(31, Math.floor(124 - 360 * (1 - big.share))) * DEG).map(s => {
    const a = aim(s, s === big || s.name === big.name ? -153 : s.name === mid?.name && slices.length > 2 ? -33 : null)
    if (s.name === big.name) return { ...a, y: a.edge }
    const y = Math.max(a.level ? -33 : a.edge, floor)
    floor = y + height(s)
    return { ...a, y }
  })
  const down = [...first].sort((a, b) => a.y - b.y)
  const fits = down.every((s, i) => s.x > 20 && s.y > -R && s.y + height(s) - 30 <= R + 16 && (!i || s.y >= down[i - 1].y + height(down[i - 1])))
  if (fits) return first

  const [top, next, least] = slices.filter(s => s.share).sort((a, b) => b.share - a.share)
  const facing = least ?? next, order = least ? [least, next, top] : [next, top]
  return lay(order, Math.max(35 * DEG, Math.PI / 2 - Math.PI * facing.share)).map(s => {
    if (s.name === facing.name) { const a = aim(s, null); return { ...a, y: -34 } }
    const y = s.name === top.name ? -153 : 84, a = aim(s, y)
    if (a.level) return { ...a, y }
    const angle = s.name === top.name ? s.to - .12 : s.from + .12
    return { ...a, x: (R - 2) * Math.sin(angle), edge: -(R - 2) * Math.cos(angle), y }
  })
}

const byModel = (tool, split) => tool.models.map(m => ({ ...m, v: sum(Object.entries(split).filter(([k]) => m.has(k)).map(([, kinds]) => sum(Object.values(kinds)))) }))

function modelPie(tool, split) {
  const models = byModel(tool, split), t = sum(models.map(m => m.v)), X = R + 46
  const placed = place(models.map(m => ({ ...m, share: m.v / t })))
  const at = (a, r) => [r * Math.sin(a), -r * Math.cos(a)]
  const biggest = Math.max(...placed.map(s => s.v))
  let pie = '', over = '', labels = ''
  for (const s of placed) {
    const full = s.share > .9999, thin = s.share < THIN, middle = (s.from + s.to) / 2, p = pct(s.v, t)
    pie += full ? `<circle r="${R}" fill="${s.color}"/>`
      : `<path d="M0 0 L${at(s.from, R)} A${R} ${R} 0 ${s.to - s.from > Math.PI ? 1 : 0} 1 ${at(s.to, R)} Z" fill="${s.color}" stroke="${thin && models.length < 3 ? s.color : '#fff'}" stroke-width="3"/>`
    // A sliver would vanish between its neighbours' white edges.
    if (thin && models.length < 3) over += `<path d="M0 0 L${at(middle, R)}" stroke="${s.color}" stroke-width="4"/>`
    labels += `<path d="M${s.x} ${s.edge} ${s.y === s.edge ? '' : `L${X - 44} ${s.y}`} H${X - 14}" fill="none" stroke="#8c8c8c" stroke-width="1.5"/><circle cx="${s.x}" cy="${s.edge}" r="3.5" fill="#8c8c8c"/>`
      + text(X, s.y + 8, s.name, `font-weight="${s.v === biggest ? 700 : 500}" fill="${s.label ?? s.color}"`) + text(X, s.y + 40, usd(s.v))
    const [x, y] = full ? [0, 0] : at(middle, R * .56)
    labels += thin ? text(X, s.y + 72, p) : text(x, y + 8, p, 'text-anchor="middle" fill="#fff"')
  }
  const h = 2 * R + 32
  return el('div', 'model', el('h3', '', 'Model'), svg(`${-R - 2} ${-R - 16} 536 ${h}`, 536, h, models.map(m => `${m.name} ${usd(m.v)}`).join(', '), pie + over + labels))
}

function costBars(tool, split) {
  const rows = tool.rows.map(([name, ...kinds]) => [name, sum(Object.values(split).flatMap(m => kinds.map(k => m[k] ?? 0)))]).sort((a, b) => b[1] - a[1])
  const t = sum(rows.map(r => r[1])), max = rows[0][1] || 1, LEFT = 162, W = 520, H = (rows.length - 1) * tool.step + 60
  const body = rows.map(([name, v], i) => {
    const y = i * tool.step, w = 240 * v / max, p = pct(v, t), on = w >= 120
    return text(0, y + 36, name, i ? '' : 'font-weight="700"') + `<rect x="${LEFT}" y="${y + 10}" width="${w}" height="38" fill="#4a4a4a"/>`
      + (on ? text(LEFT + w / 2, y + 37, p, 'text-anchor="middle" fill="#fff"') : '')
      + text(LEFT + w + 10, y + 36, on ? usd(v) : `${usd(v)}<tspan dx="8" fill="#777">/</tspan><tspan dx="8">${p}</tspan>`)
  }).join('') + `<path d="M${LEFT - .5} 0 V${H}" stroke="${INK}"/>`
  return el('div', 'cache', el('h3', '', 'Cache and output'), svg(`0 0 ${W} ${H}`, W, H, rows.map(([name, v]) => `${name} ${usd(v)}`).join(', '), body))
}
const charts = (tool, split) => el('div', 'pies', modelPie(tool, split), costBars(tool, split))

const together = splits => {
  const all = {}
  for (const s of splits) for (const [m, kinds] of Object.entries(s)) for (const [k, v] of Object.entries(kinds)) (all[m] ??= {})[k] = (all[m][k] ?? 0) + v
  return all
}

function list(tool, title, items) {
  const max = Math.max(...items.map(x => x.cost)), section = el('section', 'list', el('h2', '', title))
  const rows = items.map((x, n) => {
    const name = el('div', 'name', x.name), bar = el('i')
    name.title = x.name
    bar.style.width = 520 * x.cost / max + 'px'
    const row = el('div', 'item', el('div', 'who', name, el('small', '', x.small)), el('div', 'track', bar, el('b', '', usd(x.cost))))
    row.hidden = n >= SHOWN
    return row
  })
  section.append(...rows)
  if (rows.length > SHOWN) {
    const more = el('button', 'more', 'Show more')
    more.type = 'button'
    more.ariaExpanded = 'false'
    more.onclick = () => {
      const open = more.ariaExpanded === 'false'
      rows.forEach((r, n) => { r.hidden = !open && n >= SHOWN })
      more.ariaExpanded = String(open)
      more.textContent = open ? 'Show less' : 'Show more'
    }
    section.append(more)
  }
  section.append(charts(tool, together(items.map(x => x.split))))
  return section
}

const loaded = {}
async function show() {
  const id = location.hash === '#codex' ? 'codex' : 'claude', tool = TOOLS[id]
  const d = await (loaded[id] ??= fetch(`sample-${id}.json`).then(r => r.json()))
  if (id !== (location.hash === '#codex' ? 'codex' : 'claude')) return // switched again meanwhile
  document.documentElement.dataset.tool = id
  document.title = tool.title + ' · TokenCostLens'
  for (const a of document.querySelectorAll('.switch a')) a.hash === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  const range = `${day(d.start)} – ${day(d.end)}, ${new Date(d.end).getFullYear()}` + (d.unpriced ? ` · ${d.unpriced} reviewer calls not priced` : '')
  document.querySelector('#app').replaceChildren(
    el('section', 'top',
      el('div', 'intro', el('h1', '', tool.title), el('div', 'total', usd(d.total)), el('div', 'range', range), el('div', 'range price', 'Total cost, at API list price')),
      charts(tool, d.split)),
    list(tool, 'Top 5 projects', d.projects), list(tool, 'Top 25 conversations', d.conversations), list(tool, 'Top 25 prompts', d.prompts))
  scrollTo(0, 0)
}
addEventListener('hashchange', show)
show()
