// Incomplete traces: what the total leaves out, and why. Each kind, and each item in it, opens in place. The numbers come from data.mjs.
import { KINDS as TOKENS } from '../../costs/costs.mjs'
import { button, el, head, titled } from './dom.mjs'
import { FIELD, ROW, traceLine } from './check.mjs'
import { talkView } from './talk.mjs'
import { usd } from '../../costs/amounts.mjs'

import { bring } from './smooth.mjs'

const SHOWN = 5, MOST = 25
const n = v => v.toLocaleString('en-US')
const many = (v, word) => `${n(v)} ${word}${v === 1 ? '' : 's'}`
const APP = { claude: 'Claude Code', codex: 'Codex' }
const REVIEW = 'https://developers.openai.com/codex/concepts/sandboxing/auto-review'
const list = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1)

// Name, and in one line what is missing.
const WHAT = {
  noCall: () => ['Calls missing from the trace', 'Claude Code’s own total is higher than the calls it wrote down'],
  noPrice: (g, tool) => ['No public price', g.reviews ? 'Automatic approval reviews: the tokens are known, not the cost' : `${price(tool)} has no price for ${list(g.models)}`],
  noPrompt: (g, tool) => ['No readable prompt', tool === 'codex' ? 'The cost is known. Codex encrypts prompts to its subagents' : 'The cost is known, the prompt before it is not in the trace'],
  damaged: () => ['Damaged lines', 'Cut off or broken. The rest of the trace is counted'],
}
const price = tool => tool === 'codex' ? 'OpenAI' : 'Anthropic'
function meaning(g, tool) {
  if (g.kind === 'noCall') return 'Claude Code also writes down its own total for a conversation. This is what it has above the calls in the trace. Claude Code makes some calls in the background, such as prompt suggestions, and they may not be in the trace.'
  if (g.kind === 'noPrompt') return 'These calls are in the total. Only the prompt that led to them can’t be shown.'
  if (g.kind === 'damaged') return 'If one of these lines held a cost, it is not in the total.'
  if (!g.reviews) return `Without a price from ${price(tool)}, only the tokens of these calls can be shown.`
  const a = el('a', '', 'OpenAI')
  a.href = REVIEW
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return el('span', '', 'The model codex-auto-review decides on approvals in your place. OpenAI lists no price for it. ChatGPT plans leave eligible reviews out of the Codex usage limits (source: ', a, ').')
}

const table = (...rows) => el('table', '', ...rows.map(([tag, ...cells]) => el('tr', '', ...cells.map(c => el(tag, '', c)))))
const panel = (what, x, sub, close, ...inside) => el('div', 'talk', head(what, x.name, sub, close), el('div', 'check', ...inside))
// What one item opens.
function view(g, x, data, tool, close) {
  if (g.kind === 'noPrompt') return talkView(data, tool, x.call, close)
  if (g.kind === 'noCall') return panel('Conversation', x, x.small, close,
    table(['th', 'Claude Code', 'Cost'], ['td', 'Its own total for the conversation', usd(x.own)], ['td', 'The calls in the trace', usd(x.own - x.cost)], ['td', 'Missing from the trace', usd(x.cost)]), ...traceLine(x.file, x.line, ['totalCostUSD']))
  if (g.kind === 'damaged') { const parts = traceLine(x.file, x.line, []); parts[2].click(); return panel('Damaged line', x, x.small, close, ...parts) }
  return panel('Conversation', x, x.small, close,
    table(['th', 'Kind of token', 'Tokens'], ...TOKENS.map((k, i) => [ROW[tool][i], x.tokens[k]]).filter(([, v]) => v).map(([name, v]) => ['td', name, n(v)]), ['td', 'All, without a price', n(x.count)]),
    ...traceLine(x.file, x.line, FIELD[tool], x.calls > 1 ? 'The line of its biggest call' : undefined))
}

const amount = (g, x) => g.kind === 'noPrice' ? many(x.count, 'token') : g.kind === 'damaged' ? '' : usd(x.cost)

export function gaps({ groups, timeless }, total, data, tool) {
  const out = groups.filter(g => !g.counted), max = Math.max(...groups.map(g => g.cost ?? 0)), all = []
  const left = out.map(g => g.kind === 'noCall' ? usd(g.cost) : g.kind === 'noPrice' ? many(g.number, 'call') + ' without a price' : 'any cost in ' + many(g.number, 'damaged line'))
  let opened = null
  const shut = () => { opened?.names.append(...opened.tail.children); opened?.tail.remove(); opened?.slot.remove(); opened?.row.setAttribute('aria-expanded', 'false'); opened?.row.removeAttribute('aria-current'); opened = null }
  const kind = g => {
    const [name, what] = WHAT[g.kind](g, tool), bar = el('i'), inside = el('div', 'inside'), names = el('ul', 'names')
    const b = el('button', 'sort', el('span', 'what', el('b', '', name), el('small', '', what)),
      el('span', 'track', g.cost ? bar : null, el('b', '', g.cost != null ? usd(g.cost) : g.kind === 'noPrice' ? many(g.count, 'token') : 'Unknown cost'), el('span', '', `${g.counted ? 'in the total' : 'not in the total'} · ${many(g.number, g.one)}`)))
    b.type = 'button'
    b.ariaExpanded = 'false'
    if (g.cost) bar.style.width = `max(1px, var(--bar) * ${g.cost / max})`
    const rows = g.items.slice(0, MOST).map((x, i) => {
      const row = el('a', '', el('span', '', el('b', '', x.name)), el('b', '', amount(g, x)), el('small', '', x.small))
      row.tabIndex = 0
      row.title = x.name
      row.setAttribute('role', 'button')
      row.setAttribute('aria-expanded', 'false')
      const open = () => {
        const again = opened?.row === row, y = row.getBoundingClientRect().top
        shut()
        if (again) return
        const slot = el('div', 'slot', view(g, x, data, tool, () => { shut(); row.focus({ preventScroll: true }); bring(row, 'center') }))
        // Right under the clicked row: the rows after it wait below, in a list of their own.
        const tail = el('ul', 'names', ...rows.slice(i + 1))
        opened = { row, slot, names, tail }
        row.setAttribute('aria-expanded', 'true')
        row.setAttribute('aria-current', 'true')
        names.after(slot, tail)
        // What closed above may have moved the row: first back to where it was, then up to the header.
        scrollBy({ top: row.getBoundingClientRect().top - y, behavior: 'instant' })
        bring(row, 'start', slot)
      }
      row.onclick = open
      row.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }
      const li = el('li', '', row)
      li.hidden = i >= SHOWN
      return li
    })
    names.append(...rows)
    const size = g.items.length, note = el('p'), rest = g.items.slice(MOST)
    const say = v => { note.textContent = size === 1 ? 'The only one' : size <= v ? `All ${n(size)}, biggest first` : `The ${v} biggest of ${n(size)}` }
    if (g.kind === 'damaged') note.hidden = true
    say(SHOWN)
    inside.append(note, names)
    if (size > SHOWN) {
      const others = rest.length ? el('p', 'others', `The other ${n(rest.length)} together: ${g.kind === 'noPrice' ? many(rest.reduce((t, x) => t + x.count, 0), 'token') : g.kind === 'damaged' ? many(rest.length, 'line') : usd(rest.reduce((t, x) => t + x.cost, 0))}`) : null
      if (others) { others.hidden = true; inside.append(others) }
      const more = button('Show more', () => {
        const show = more.ariaExpanded === 'false'
        if (!show) shut()
        rows.forEach((r, i) => { r.hidden = !show && i >= SHOWN })
        if (others) others.hidden = !show
        more.ariaExpanded = String(show)
        more.textContent = show ? 'Show less' : 'Show more'
        say(show ? MOST : SHOWN)
      })
      more.ariaExpanded = 'false'
      inside.append(more)
    }
    inside.hidden = true
    all.push({ b, inside })
    b.onclick = () => {
      const show = inside.hidden, y = b.getBoundingClientRect().top
      shut()
      for (const k of all) { k.inside.hidden = !(show && k.b === b); k.b.ariaExpanded = String(!k.inside.hidden) }
      scrollBy({ top: b.getBoundingClientRect().top - y, behavior: 'instant' })
    }
    return el('div', 'kind', b, inside)
  }
  const words = [['Trace', `The file ${APP[tool]} writes on this computer while it works. Every cost on this page is read from these files.`], ...groups.map(g => [WHAT[g.kind](g, tool)[0], meaning(g, tool)])]
  return el('section', 'list gaps', ...titled('Incomplete traces', words),
    groups.length ? el('p', 'lead', out.length ? `Not in the total of ${usd(total)}: ${list(left)}.` : `Nothing here is missing from the total of ${usd(total)}.`) : null,
    timeless.length ? el('p', 'rule', `Only under All time, because the trace gives them no time: ${list(timeless.map(k => WHAT[k]({}, tool)[0].toLowerCase()))}.`) : null,
    groups.length ? el('div', 'sorts plain', ...groups.map(kind)) : null)
}
