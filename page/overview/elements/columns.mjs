// The drawings of the cost spikes: the columns, and the strip that shows what a cost is made of.
import { usd } from '../../../costs/units/amounts.mjs'
import { kindName } from '../../../costs/kinds.mjs'
import { PARTS } from '../../../costs/overview/spikes-data.mjs'
import { el, pct } from './dom.mjs'

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const RED = '#9e1030' // the three biggest, on every screen

// What a cost is made of: one strip, and the biggest parts by name.
const TONE = { read: '#dedede', write: '#a3a3a3', exp1h: '#5a5a5a', exp5m: '#7d7d7d', input: '#fff', output: '#000', resent: '#7d7d7d' }
// The parts only one tool has. Without them Codex's input takes the darker tone.
const ONLY = { exp1h: 'claude', exp5m: 'claude', resent: 'codex' }
export function anatomy(kinds, tool) {
  const total = kinds.reduce((a, b) => a + b, 0) || 1,
    toneOf = k => (k === 'input' && tool === 'codex' ? '#5a5a5a' : TONE[k])
  const box = k => {
    const i = el('i')
    i.style.background = toneOf(k)
    if (toneOf(k) === '#fff') i.style.border = '1px solid #8c8c8c'
    return i
  }
  const order = PARTS.map((k, j) => [kinds[j], k])
    .filter(([, k]) => (ONLY[k] ?? tool) === tool)
    .sort((a, b) => b[0] - a[0])
  const strip = el(
    'div',
    'strip',
    ...order
      .filter(([v]) => v / total >= 0.0005)
      .map(([v, k]) => {
        const i = box(k)
        i.style.flex = `${(100 * v) / total} 0 0`
        return i
      }),
  )
  return el(
    'div',
    'anatomy',
    strip,
    el('ul', '', ...order.map(([v, k]) => el('li', '', box(k), kindName(k, tool), el('b', '', usd(v)), el('span', '', pct(v, total))))),
  )
}
// 1 to 3 for the three biggest spikes of a chart, null for all others.
export const podium = (items, line) => {
  const top = items
    .filter(x => x.cost >= line)
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 3)
  return i => top.indexOf(items[i]) + 1 || null
}

const halo = (bg, s) => s.replace('<text', `<text stroke="${bg}" stroke-width="5" paint-order="stroke"`)
export const txt = (x, y, s, anchor = 'start', w = 400, fill = '#555') =>
  `<text x="${x}" y="${y}" font-size="18" font-weight="${w}" text-anchor="${anchor}" fill="${fill}">${esc(s)}</text>`
export const inside = (x, s, W) => {
  const half = s.length * 5.4
  return Math.min(W - half, Math.max(half, x))
}

// The clean look draws its columns for the width they get, so their words stay 15px (18 in the drawing).
export const room = edges => Math.round((Math.min(1440, document.documentElement.clientWidth - 48) - edges) * 1.2)
// Columns in the order they happened. cols: [cost, id or null]; only columns with an id open. line: the 5x line.
// opt: W, H, bg, top (id => rank or null), at (open id), foot (extra svg under the axis), pick(id)
export const columns = (cols, line, opt) => {
  let H = opt.H
  const { bg = '#fff', hue } = opt
  let W, step, wide
  const max = Math.max(line * 1.15, ...cols.map(c => c[0])),
    y = v => H - (v / max) * H,
    mid = i => (i + 0.5) * step
  const live = cols.flatMap((c, i) => (c[1] != null ? [i] : []))
  let over = null
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const size = width => {
    W = width
    step = W / cols.length
    wide = Math.min(48, Math.max(1, step - (step > 5 ? 2 : step > 3 ? 0.8 : 0.3)))
    svg.setAttribute('viewBox', `0 -30 ${W} ${H + 74}`)
  }
  size(opt.W)
  svg.size = h => {
    H = h
    size(W)
  }
  new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width * 1.2)
    if (width && width !== W) {
      size(width)
      draw()
    }
  }).observe(svg)
  svg.setAttribute('role', 'img')
  svg.style.scrollMarginTop = '68px'
  svg.setAttribute('aria-label', opt.label)
  if (live.length) svg.classList.add('click')
  const draw = () => {
    const at = cols.findIndex(c => c[1] != null && c[1] === opt.at)
    const best = c => c[1] != null && opt.top?.(c[1]) <= 3 && opt.top(c[1]) != null,
      tone = c => (best(c) ? RED : hue)
    const fill = (c, i) => (i === over ? '#000' : best(c) ? RED : i === at ? hue : c[0] >= line ? '#4a4a4a' : '#a3a3a3')
    let s = cols
      .map((c, i) => {
        const k = Math.max(1, H - y(c[0]))
        return `<rect x="${mid(i) - wide / 2}" y="${H - k}" width="${wide}" height="${k}" fill="${fill(c, i)}"/>`
      })
      .join('')
    s += `<path d="M0 ${y(line)} H${W}" stroke="#191919" stroke-dasharray="4 4"/><path d="M0 ${H + 0.5} H${W}" stroke="#191919"/>`
    // Rank above each top column. Ranks that would touch stand side by side, centred on their columns.
    const marks = live
        .filter(i => at < 0 && opt.top?.(cols[i][1]) && i !== over && i !== at)
        .map(i => ({ i, x: mid(i), y: y(cols[i][0]) - 8 })),
      groups = []
    for (const m of marks) {
      const g = groups.at(-1)
      g && m.x - g.at(-1).x < 20 && Math.abs(m.y - g.at(-1).y) < 20 ? g.push(m) : groups.push([m])
    }
    for (const g of groups) {
      const centre = g.reduce((t, m) => t + m.x, 0) / g.length
      g.forEach((m, j) => {
        s += halo(
          bg,
          txt(centre + (j - (g.length - 1) / 2) * 20, m.y, String(opt.top(cols[m.i][1])), 'middle', 700, best(cols[m.i]) ? RED : '#191919'),
        )
      })
    }
    for (const i of new Set([over ?? at, at]))
      if (i >= 0 && i != null && (i === over || over == null)) {
        const t = usd(cols[i][0])
        s += halo(bg, txt(inside(mid(i), t, W), y(cols[i][0]) - 8, t, 'middle', 700, i === over ? '#191919' : tone(cols[i])))
      }
    if (at >= 0 && opt.mark) s += `<path d="M${mid(at)} ${H + 5} l7 11 h-14 z" fill="${tone(cols[at])}"/>`
    svg.innerHTML = s + (opt.foot?.(step, H, W) ?? '')
  }
  // The column under the pointer wins; above the columns, the tallest within a few pixels.
  const near = e => {
    const b = svg.getBoundingClientRect(),
      x = ((e.clientX - b.left) / b.width) * W,
      high = ((e.clientY - b.top) / b.height) * (H + 74) - 30
    const d = i => Math.abs(mid(i) - x)
    if (!live.length) return null
    const hit = live.filter(i => d(i) <= Math.max(2, step / 2) && y(cols[i][0]) <= high && high <= H)
    if (hit.length) return hit.reduce((a, i) => (d(i) < d(a) ? i : a))
    const best = Math.min(...live.map(d))
    return live.filter(i => d(i) <= best + 4).reduce((a, i) => (cols[i][0] > cols[a][0] ? i : a))
  }
  svg.onpointermove = e => {
    const i = near(e)
    if (i !== over) {
      over = i
      draw()
    }
  }
  svg.onpointerleave = () => {
    over = null
    draw()
  }
  svg.onclick = e => {
    const i = near(e)
    if (i != null) {
      over = null
      opt.pick(cols[i][1])
    }
  }
  svg.redraw = at => {
    opt.at = at
    draw()
  }
  draw()
  return svg
}
