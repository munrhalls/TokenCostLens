// The charts of the Costs page: models, kinds of cost and thinking effort, with the colours and rows of each tool.
import { usd } from '../../../../costs/units/amounts.mjs'
import { kindName, partsOf } from '../../../../costs/kinds.mjs'
import { TOOLS as NAMED } from '../../../../costs/words.mjs'
import { el, pct, titled } from '../../elements/dom.mjs'

// A row: its name, then the kinds of cost in it.
const rowsOf = (tool, kinds) => kinds.map(k => [kindName(k, tool), ...partsOf(k)])
// gpt-6.3-astra is Astra, gpt-5.4 is GPT-5.4.
const codexName = model => {
  const short = model.replace(/^gpt-[\d.]+-/, '').replace(/[^\w.-]/g, '')
  return short.startsWith('gpt') ? short.toUpperCase() : short.charAt(0).toUpperCase() + short.slice(1)
}
export const TOOLS = {
  claude: {
    title: `Your ${NAMED.claude.name} costs`, step: 60,
    // Up to three slices: Opus, Sonnet and Haiku, or the biggest two and the rest when there are more. `label` is the colour of the name beside the pie.
    models: split => {
      const all = [
        { name: 'Opus', color: NAMED.claude.color, has: m => /opus/.test(m) },
        { name: 'Sonnet', color: '#54200b', has: m => /sonnet/.test(m) },
        { name: 'Haiku', color: '#dd8058', label: '#b4532c', has: m => /haiku/.test(m) },
        { name: 'Fable', color: '#7a6a62', has: m => !/opus|sonnet|haiku/.test(m) },
      ]
      const used = all.map(m => [m, costOf(split, m.has)]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([m]) => m)
      if (!used.includes(all[3])) return all.slice(0, 3)
      if (used.length < 4) return used
      return [...used.slice(0, 2), { name: 'Other', color: '#dd8058', label: '#b4532c', has: m => !used[0].has(m) && !used[1].has(m) }]
    },
    rows: rowsOf('claude', ['write', 'output', 'read', 'exp1h', 'input', 'exp5m']),
  },
  codex: {
    title: `Your ${NAMED.codex.name} costs`, step: 72,
    // The model that cost the most, and all the others together.
    models: split => {
      const [first = ''] = Object.keys(split).sort((a, b) => costOf(split, m => m === b) - costOf(split, m => m === a))
      return [
        { name: codexName(first), color: NAMED.codex.color, has: m => m === first },
        { name: 'Other', color: '#8592c4', label: '#4f5c94', has: m => m !== first },
      ]
    },
    rows: rowsOf('codex', ['read', 'input', 'resent', 'output', 'write']),
  },
}
// The same for the Simple page: Codex's models by family, as Claude's are. Up to three, or the biggest two and the rest.
const BLUES = [NAMED.codex.color, '#6f7fc0', '#b9c2e3']
export function codexFamilies(split) {
  const names = [...new Set(Object.keys(split).map(codexName))].map(name => ({ name, has: m => codexName(m) === name }))
  const all = names.sort((a, b) => costOf(split, b.has) - costOf(split, a.has)), top = all.slice(0, 2)
  return (all.length > 3 ? [...top, { name: 'Other', has: m => !top.some(f => f.has(m)) }] : all).map((f, i) => ({ ...f, color: BLUES[i] }))
}
const INK = '#191919'

const sum = l => l.reduce((a, b) => a + b, 0)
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

const costOf = (split, has) => sum(Object.entries(split).filter(([k]) => has(k)).map(([, kinds]) => sum(Object.values(kinds))))
const byModel = (tool, split) => tool.slices.map(m => ({ ...m, v: costOf(split, m.has) }))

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

function costBars(tool, split, words) {
  const rows = tool.rows.map(([name, ...kinds]) => [name, sum(Object.values(split).flatMap(m => kinds.map(k => m[k] ?? 0)))]).sort((a, b) => b[1] - a[1])
  const t = sum(rows.map(r => r[1])), max = rows[0][1] || 1, LEFT = 240, W = 536, H = (rows.length - 1) * tool.step + 60
  const body = rows.map(([name, v], i) => {
    const y = i * tool.step, w = 170 * v / max, p = pct(v, t), on = w >= 85
    return text(0, y + 36, name, i ? '' : 'font-weight="700"') + `<rect x="${LEFT}" y="${y + 10}" width="${w}" height="38" fill="#4a4a4a"/>`
      + (on ? text(LEFT + w / 2, y + 37, p, 'text-anchor="middle" fill="#fff"') : '')
      + text(LEFT + w + 10, y + 36, on ? usd(v) : `${usd(v)}<tspan dx="8" fill="#777">/</tspan><tspan dx="8">${p}</tspan>`)
  }).join('') + `<path d="M${LEFT - .5} 0 V${H}" stroke="${INK}"/>`
  return el('div', 'cache', ...(words ? titled('Cache and output', words, 'h3') : [el('h3', '', 'Cache and output')]), svg(`0 0 ${W} ${H}`, W, H, rows.map(([name, v]) => `${name} ${usd(v)}`).join(', '), body))
}
// The levels of both tools, highest first. A level that isn't here yet is shown under its own name, after these.
export const LEVELS = { persistent: 'Persistent', ultra: 'Ultra', max: 'Max', xhigh: 'Extra high', high: 'High', medium: 'Medium', low: 'Low', minimal: 'Minimal', none: 'None' }
const EFFORT = [
  ['Thinking effort', 'How much the model is asked to think before it answers. Each call is counted at the level written in its trace.'],
  ['Amount', 'The whole cost of the calls at that level, not only their thinking.'],
]
export function effortBars(tool, effort) {
  const known = Object.keys(LEVELS), others = Object.keys(effort).filter(k => k && !known.includes(k))
  const rows = [...known, ...others, ''].filter(k => effort[k]).map(k => {
    const models = byModel(tool, effort[k])
    return { name: LEVELS[k] ?? (k.replace(/[^\w.-]/g, '').slice(0, 11) || 'Not recorded'), models, v: sum(models.map(m => m.v)) }
  }).filter(r => r.v)
  const t = sum(rows.map(r => r.v)), max = Math.max(...rows.map(r => r.v)), LEFT = 162, W = 1072, H = rows.length * 60
  const body = rows.map((r, i) => {
    const y = i * 60
    let x = LEFT, bar = ''
    for (const m of r.models) {
      const w = 660 * m.v / max
      bar += `<rect x="${x}" y="${y + 10}" width="${w}" height="38" fill="${m.color}"><title>${m.name}, ${r.name}: ${usd(m.v)}</title></rect>`
      if (w > 110) bar += text(x + w / 2, y + 37, m.name, 'text-anchor="middle" fill="#fff" pointer-events="none"')
      x += w
    }
    return text(0, y + 36, r.name, r.v === max ? 'font-weight="700"' : '') + bar + text(x + 10, y + 36, `${usd(r.v)}<tspan dx="8" fill="#777">/</tspan><tspan dx="8">${pct(r.v, t)}</tspan>`)
  }).join('') + `<path d="M${LEFT - .5} 0 V${H}" stroke="${INK}"/>`
  return el('div', 'effort', ...titled('Thinking effort', effort[''] ? [...EFFORT, ['Not recorded', 'Calls whose trace names no level.']] : EFFORT, 'h3'), svg(`0 0 ${W} ${H}`, W, H, rows.map(r => `${r.name} ${usd(r.v)}`).join(', '), body))
}
export const charts = (tool, split, words) => el('div', 'pies', modelPie(tool, split), costBars(tool, split, words))
