// Cost spikes: the section on the Costs page, and the details page behind it. The numbers come from spikes-data.mjs.
export const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); return e }
export const usd = v => v > 0 && v < .005 ? '<$0.01' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const pct = (v, t) => { const p = 100 * v / t; return v > 0 && p < .05 ? '<0.1%' : v > 0 ? (p > 99.95 ? '100' : p.toFixed(1)) + '%' : '0%' }
const n = v => v.toLocaleString('en-US')
const many = (v, word) => `${n(v)} ${word}${v === 1 ? '' : 's'}`
const date = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const button = (text, click) => { const b = el('button', 'pill', text); b.type = 'button'; b.onclick = click; return b }
const HUE = { claude: '#a8431c', codex: '#222a5e' }
export const detailsUrl = (tool, word, spike) => `#${tool}/${word}${spike == null ? '' : '/' + (spike + 1)}`

// What a cost is made of: one strip, and the biggest parts by name.
const KINDS = [['Cache read', '#dedede'], ['Cache write', '#a3a3a3'], ['1h re-write', '#5a5a5a'], ['5min re-write', '#7d7d7d'], ['Input, search', '#fff'], ['Output', '#000']]
function anatomy(kinds, tool) {
  const total = kinds.reduce((a, b) => a + b, 0) || 1, named = KINDS.map(([name, tone], j) => j === 4 && tool === 'codex' ? ['Input', '#5a5a5a'] : [name, tone])
  const box = j => { const i = el('i'); i.style.background = named[j][1]; if (named[j][1] === '#fff') i.style.border = '1px solid #8c8c8c'; return i }
  const order = kinds.map((v, j) => [v, j]).filter(([v]) => v / total >= .0005).sort((a, b) => b[0] - a[0])
  const strip = el('div', 'strip', ...order.map(([v, j]) => { const i = box(j); i.style.flex = `${v} 0 0`; return i }))
  return el('div', 'anatomy', strip, el('ul', '', ...order.filter(([v], i) => i < 2 || v / total >= .05).map(([v, j]) => el('li', '', box(j), named[j][0], el('b', '', usd(v)), el('span', '', pct(v, total))))))
}
const facts = rows => el('dl', 'facts', ...rows.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]))

const halo = (bg, s) => s.replace('<text', `<text stroke="${bg}" stroke-width="5" paint-order="stroke"`)
const txt = (x, y, s, anchor = 'start', w = 400, fill = '#555') => `<text x="${x}" y="${y}" font-size="18" font-weight="${w}" text-anchor="${anchor}" fill="${fill}">${esc(s)}</text>`
const inside = (x, s, W) => { const half = s.length * 5.4; return Math.min(W - half, Math.max(half, x)) }

// Columns in the order they happened. cols: [cost, id or null]; only columns with an id open. line: the 5x line.
// opt: W, H, bg, top (id => rank or null), at (open id), foot (extra svg under the axis), pick(id)
export const columns = (cols, line, opt) => {
  let H = opt.H
  const { W, bg = '#fff', hue } = opt, step = W / cols.length, wide = Math.min(48, Math.max(1, step - (step > 5 ? 2 : step > 3 ? .8 : .3)))
  const max = Math.max(line * 1.15, ...cols.map(c => c[0])), y = v => H - v / max * H, mid = i => (i + .5) * step
  const live = cols.flatMap((c, i) => c[1] != null ? [i] : []); let over = null
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 -30 ${W} ${H + 74}`)
  svg.size = h => { H = h; svg.setAttribute('viewBox', `0 -30 ${W} ${H + 74}`) }
  svg.setAttribute('role', 'img'); svg.style.scrollMarginTop = '8px'; svg.setAttribute('aria-label', opt.label)
  if (live.length) svg.classList.add('click')
  const draw = () => {
    const at = cols.findIndex(c => c[1] != null && c[1] === opt.at)
    const dim = c => c[1] != null && opt.only && !opt.only(c[1])
    const fill = (c, i) => i === over ? '#000' : i === at || opt.top?.(c[1]) ? hue : c[0] >= line && !dim(c) ? '#4a4a4a' : '#a3a3a3'
    let s = cols.map((c, i) => { const k = Math.max(1, H - y(c[0])); return `<rect x="${mid(i) - wide / 2}" y="${H - k}" width="${wide}" height="${k}" fill="${fill(c, i)}"/>` }).join('')
    s += `<path d="M0 ${y(line)} H${W}" stroke="#191919" stroke-dasharray="4 4"/><path d="M0 ${H + .5} H${W}" stroke="#191919"/>`
    // Rank above each top column; two that stand close lean apart.
    const marks = live.filter(i => at < 0 && opt.top?.(cols[i][1]) && i !== over && i !== at)
    marks.forEach((i, m) => { const l = m && mid(i) - mid(marks[m - 1]) < 14, r = marks[m + 1] != null && mid(marks[m + 1]) - mid(i) < 14
      s += txt(mid(i) + (l ? 1 : r ? -1 : 0), y(cols[i][0]) - 8, String(opt.top(cols[i][1])), l ? 'start' : r ? 'end' : 'middle', 700, hue) })
    for (const i of new Set([over ?? at, at])) if (i >= 0 && i != null && (i === over || over == null)) { const t = usd(cols[i][0]); s += halo(bg, txt(inside(mid(i), t, W), y(cols[i][0]) - 8, t, 'middle', 700, i === over ? '#191919' : hue)) }
    if (at >= 0 && opt.mark) s += `<path d="M${mid(at)} ${H + 5} l7 11 h-14 z" fill="${hue}"/>`
    svg.innerHTML = s + (opt.foot?.(step, H) ?? '')
  }
  // The column under the pointer wins; above the columns, the tallest within a few pixels.
  const near = e => { const b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W, high = (e.clientY - b.top) / b.height * (H + 74) - 30; const d = i => Math.abs(mid(i) - x); if (!live.length) return null
    const hit = live.filter(i => d(i) <= Math.max(2, step / 2) && y(cols[i][0]) <= high && high <= H); if (hit.length) return hit.reduce((a, i) => d(i) < d(a) ? i : a)
    const best = Math.min(...live.map(d)); return live.filter(i => d(i) <= best + 4).reduce((a, i) => cols[i][0] > cols[a][0] ? i : a) }
  svg.onpointermove = e => { const i = near(e); if (i !== over) { over = i; draw() } }
  svg.onpointerleave = () => { over = null; draw() }
  svg.onclick = e => { const i = near(e); if (i != null) { over = null; opt.pick(cols[i][1]) } }
  svg.redraw = at => { opt.at = at; draw() }
  svg.filter = (only, top) => { opt.only = only; opt.top = top; draw() }
  draw(); return svg
}

const spectrum = (l, tool, pick) => columns(l.cols, l.line, {
  W: 1072, H: 260, hue: HUE[tool], mark: true, top: r => r != null && r < 5 ? r + 1 : null, pick, label: `${many(l.all, l.one)} in order, ${many(l.spikes.length, 'spike')}`,
  foot: (step, H) => l.days.filter(([b, t], i, a) => b * step < 1000 && (!i || date(a[i - 1][1]) !== date(t))).map(([b, t]) => txt(b * step, H + 34, date(t))).join(''),
})

const PART = ['read from cache', 'written to cache', 'written to cache', 'written to cache', 'of input outside the cache', 'of output']
const BY = { you: 'Your prompt', agent: 'Prompt from an agent', tool: 'Automatic message', none: 'Prompt' }
const head = (title, sub, close) => el('div', 'head', el('h3', '', title), button('Close', close), el('p', '', sub))

// One conversation as columns, one per call. The open call's surroundings are told below, in the order they happened.
function talkView(data, tool, start, close) {
  const { talk } = start, { calls } = talk, line = data.line.Calls, hue = HUE[tool], spikes = calls.filter(c => c.cost >= line)
  let at = start
  const chart = columns(calls.map(c => [c.cost, c.cost >= line || c === start ? c.index : null]), line, {
    W: 1008, H: 120, bg: '#f5f5f5', hue, at: start.index, pick: i => go(calls[i]), label: `${many(calls.length, 'call')} in order, ${many(spikes.length, 'spike')}`,
    foot: (step, H) => {
      const own = at.prompt.calls, a = own[0].index * step, b = (own.at(-1).index + 1) * step, s = `This prompt: ${many(own.length, 'call')}, ${usd(at.prompt.cost)}`
      return `<path d="M${a + .5} ${H + 6} v6 H${Math.max(a + 2, b - 1)} v-6" fill="none" stroke="${hue}" stroke-width="1.5"/>` + txt(inside((a + b) / 2, s, 1008), H + 34, s, 'middle')
    },
  })
  const prior = () => spikes.findLast(c => c.index < at.index), after = () => spikes.find(c => c.index > at.index)
  const back = button('Previous spike', () => go(prior())), next = button('Next spike', () => go(after())), where = el('span'), told = el('div')
  function go(call) {
    at = call
    chart.redraw(at.index)
    back.hidden = next.hidden = !spikes.some(c => c !== at)
    back.disabled = !prior()
    next.disabled = !after()
    where.textContent = spikes.includes(at) ? `Spike ${spikes.indexOf(at) + 1} of ${spikes.length}` : 'No spike here. This is the most expensive call.'
    const { prompt, index } = at, previous = calls[index - 1], rows = [], most = at.kinds.indexOf(Math.max(...at.kinds)), later = prompt.index > 0
    const asked = () => rows.push([later ? BY[prompt.by] : 'First prompt', prompt.text || 'No text in the trace'])
    const before = () => { if (previous) rows.push(['Call before', `Call ${n(index)}, ${usd(previous.cost)}`]); if (at.before) rows.push(['Then', at.before]) }
    // The first prompt only when it is another one. A new prompt comes after the pause.
    if (later) rows.push(['First prompt', talk.prompts[0].text || 'No text in the trace'])
    if (previous?.prompt !== prompt) { before(); asked() } else { asked(); before() }
    const list = facts(rows), tokens = at.tokens[[0, 1, 1, 1, 2, 3][most]]
    list.append(el('dt', 'now', `Call ${n(index + 1)}`), el('dd', 'now', `${usd(at.cost)}, with ${many(tokens, 'token')} ${PART[most]}`, at.did ? el('span', '', at.did) : null), el('dt', '', 'Cost anatomy'), el('dd', '', anatomy(at.kinds, tool)))
    told.replaceChildren(list)
  }
  go(start)
  const held = spikes.reduce((t, c) => t + c.cost, 0)
  return el('div', 'talk', head(talk.title, `${talk.where} · ${many(calls.length, 'call')} · ${usd(talk.cost)}` + (spikes.length ? ` · ${many(spikes.length, 'spike')}, ${usd(held)}` : ' · no call is a spike'), close), chart,
    el('div', 'nav', back, next, where, el('span', 'dash', `Dashed line: 5x the average call, ${usd(line)}`)), told)
}

// One project as columns, one per conversation. A conversation spike opens as above.
function projectView(data, tool, project, close) {
  const box = el('div', 'talk'), line = data.line.Conversations, { talks } = project, dark = talks.filter(t => t.cost >= line).length
  let open = null
  const shut = () => { open?.remove(); open = null }
  const chart = columns(talks.map((t, i) => [t.cost, t.cost >= line ? i : null]), line, {
    W: 1008, H: 180, bg: '#f5f5f5', hue: HUE[tool], label: `${many(talks.length, 'conversation')} in order`,
    foot: (step, H) => txt(0, H + 34, 'Each column is one conversation, oldest first.' + (dark ? ' Click a dark one to open it.' : '')),
    pick: i => {
      shut()
      chart.redraw(i)
      open = talkView(data, tool, talks[i].calls.reduce((a, b) => b.cost > a.cost ? b : a), () => { shut(); chart.redraw(null) })
      box.after(open)
      open.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    },
  })
  box.append(head(project.name, `${project.where} · ${usd(project.cost)} · ${many(dark, 'conversation spike')} · dashed line: 5x the average conversation, ${usd(line)}`, close), chart)
  box.drop = shut
  return box
}

// The section on the Costs page: four levels, each bar the same total. Everything opens the details page.
export function section(data, tool) {
  const s = el('section', 'spikes', el('h2', '', 'Cost spikes'), el('p', 'rule', 'A spike costs at least 5x the average of its level.'),
    el('div', 'heads', el('span', '', `Each bar is the same ${usd(data.total)}`), el('span', '', 'Biggest spikes')))
  for (const l of data.levels) {
    const share = Math.round(100 * l.cost / data.total), rest = 100 - share, bar = el('div', 'split'), fill = el('i'), others = l.all - l.spikes.length
    fill.style.width = share + '%'
    if (share) bar.append(fill)
    if (share >= 12) fill.append(share + '%'); else bar.append(el('span', 'out', share + '%'))
    if (rest >= 8) bar.append(el('span', share >= 12 && rest < 14 ? 'rest tight' : 'rest', rest + '%'))
    const more = el('a', 'pill', 'View details')
    more.href = detailsUrl(tool, l.word)
    more.setAttribute('aria-label', 'View details: ' + l.word)
    const names = l.spikes.length ? el('ul', 'names', ...l.spikes.slice(0, 3).map((x, i) => {
      const a = el('a', '', el('span', '', el('b', '', x.name), ' · ' + x.where), el('b', '', usd(x.cost)))
      a.href = detailsUrl(tool, l.word, i)
      a.title = `${x.name} · ${x.where}`
      return el('li', '', a)
    })) : el('p', 'none', l.all === 1 ? `There is only one ${l.one}` : `None of the ${n(l.all)} ${l.word} costs 5x the average`)
    s.append(el('div', 'level', el('div', '', el('div', 'title', el('h3', '', l.level), more), bar, el('div', 'sides',
      el('span', '', el('b', '', l.spikes.length ? many(l.spikes.length, 'spike') : 'No spikes'), ' · ' + usd(l.cost)),
      el('span', '', `${l.spikes.length ? many(others, 'other') : 'All ' + n(l.all)} · ${usd(Math.max(0, data.total - l.cost))}`))), names))
  }
  return s
}

// What each kind of spike is, in plain words. Cache words follow the price pages; the re-write is the part the cache already held.
const SORT = {
  exp1h: ['1h re-write', 'Already in the cache, written again after more than an hour without a call'],
  exp5m: ['5min re-write', 'Already in the cache, written again after more than 5 minutes without a call'],
  output: ['Output', 'What the model produced, its thinking included'],
  write: ['Cache write', 'New text saved to the cache, so later calls can read it'],
  read: ['Cache read', 'The conversation so far, read again from the cache'],
  input: ['Input', 'Text sent without the cache, at the full input price'],
  you: ['Your prompts', 'Typed by you'], agent: ['Agents', 'Written by another agent or session'], tool: ['Automatic messages', 'For example a background command that finished'], none: ['No readable prompt', 'The trace doesn’t hold its text'],
}
// Kinds as bars. A click shows only that kind, a second click shows all.
function sorts(l, pick) {
  let now = null
  const rows = l.sorts.map(([kind, count, cost]) => {
    const [name, what] = SORT[kind], bar = el('i'), b = el('button', 'sort', el('span', 'what', el('b', '', name), el('small', '', what)), el('span', 'track', bar, el('b', '', usd(cost)), el('span', '', many(count, 'spike'))))
    b.type = 'button'
    bar.style.width = 300 * cost / l.sorts[0][2] + 'px'
    b.ariaPressed = 'false'
    b.onclick = () => {
      now = now === kind ? null : kind
      rows.forEach((r, i) => { r.ariaPressed = String(l.sorts[i][0] === now) })
      pick(now, now && name)
    }
    return b
  })
  return el('div', 'sorts', ...rows)
}

// The details page of one level: all its items with the spikes standing out, what the spikes were, and the five biggest.
export function details(data, tool, word) {
  const l = data.levels.find(x => x.word === word), slot = el('div'), ranked = el('section'), back = el('a', 'pill', '‹ All costs')
  back.href = '#' + tool
  const levels = el('nav', 'levels', ...data.levels.map(x => { const a = el('a', '', x.level); a.href = detailsUrl(tool, x.word); if (x === l) a.setAttribute('aria-current', 'page'); return a }))
  levels.setAttribute('aria-label', 'Level')
  let view = null
  const close = () => { view?.drop?.(); view?.remove(); view = null; chart.size(260); chart.redraw(null) }
  const open = i => {
    close()
    chart.size(90)
    chart.redraw(i)
    const x = l.spikes[i]
    view = x.open ? talkView(data, tool, x.open, close) : projectView(data, tool, x, close)
    slot.append(view)
    chart.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  const chart = spectrum(l, tool, open)
  // The five biggest of all spikes, or of the kind that was clicked.
  const list = (kind, name) => {
    const picked = l.spikes.map((_, i) => i).filter(i => !kind || l.spikes[i].kind === kind).slice(0, 5)
    chart.filter(kind && (i => l.spikes[i].kind === kind), i => i != null && picked.includes(i) ? picked.indexOf(i) + 1 : null)
    ranked.replaceChildren(el('h2', '', (picked.length === 1 ? 'The biggest' : `The ${picked.length} biggest`) + (kind ? ': ' + name : '')), el('ol', 'biggest', ...picked.map((i, r) => {
      const x = l.spikes[i]
      return el('li', '', el('div', 'rank', String(r + 1)), el('div', '', el('h3', '', x.name), el('p', '', x.where), facts(l.facts(x)), button(x.open ? 'See it in its conversation' : 'See its conversations', () => open(i))),
        el('div', '', el('div', 'cost', usd(x.cost)), anatomy(l.kinds(x), tool)))
    })))
  }
  const page = el('div', 'details', el('div', 'bar-top', back, levels),
    el('div', 'band', el('h1', '', l.level.slice(0, -1) + ' spikes'), el('div', 'total', usd(l.cost)), el('p', '', `${n(l.spikes.length)} of ${many(l.all, l.one)}`), el('p', '', `${pct(l.cost, data.total)} of ${usd(data.total)}`)),
    el('section', '', el('h2', '', `All ${l.word}, oldest first`),
      el('p', 'rule', (l.size > 1 ? `Dark: one spike. Light: ${n(l.size)} other ${l.word}, as tall as the most expensive. ` : `One column is one ${l.one}. `) + `Dashed line: 5x the average ${l.one}, ${usd(l.line)}.`), chart, slot))
  if (l.spikes.length) {
    page.append(el('section', '', el('h2', '', 'What the spikes were'), l.sorts.length > 1 ? sorts(l, list) : null,
      el('div', 'typical', facts(l.typical), l.word === 'calls' ? null : el('div', '', el('p', '', l.spikes.length === 1 ? 'The spike' : `All ${n(l.spikes.length)} together`), anatomy(l.kinds(), tool)))), ranked)
    list()
  }
  return { page, open: i => { if (l.spikes[i]) open(i) } }
}
