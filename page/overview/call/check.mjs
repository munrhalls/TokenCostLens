// "Check this number": the sum behind one call, and the line of the trace it comes from.
import { unit, usd } from '../../../costs/units/amounts.mjs'
import { spentOf } from '../../../costs/units/quota.mjs'
import { KINDS as TOKENS, PRICE_PAGE, SEARCH_FEE } from '../../../costs/costs.mjs'
import { FIELD, n, rate, ROW, TOOLS } from '../../../costs/words.mjs'
import { button, el, facts, titled } from '../elements/dom.mjs'
import { explainLine } from './explain.mjs'
import { hold } from '../elements/smooth.mjs'
import { lineOf } from '../../traces.mjs'

// The sum behind one call: each token count under its name in the trace, times its list price. Then where both were read.
const aboutSum = tool => [
  [
    'Trace',
    `The file ${TOOLS[tool].name} writes on this computer while it works, one line per step. The token counts are in the line of this call.`,
  ],
  ['List price', 'What the same tokens cost through the API. It is not what a subscription charges.'],
  tool === 'codex'
    ? ['Input re-sent', 'Has no row here: it costs the same as other input.']
    : ['Cache re-write', 'Has no row here: it costs the same as other cache writes.'],
]
// The line with the counts of the sum in bold: the first of each name, the later ones are running totals.
function marked(text, fields) {
  const found = fields
      .map(f => text.match(new RegExp(`"${f}":\\s*[\\d.]+`)))
      .filter(Boolean)
      .sort((a, b) => a.index - b.index),
    parts = []
  let from = 0
  for (const m of found) {
    parts.push(text.slice(from, m.index), el('b', '', m[0]))
    from = m.index + m[0].length
  }
  return [...parts, text.slice(from)]
}
// One line of a trace: where it is, and a button that shows it in place.
// `open` shows it at once. `explain` gets the counts as they stand in the line, and opens what they mean.
export function traceLine(file, line, fields, { title = 'The line in the trace', explain = null, open = false } = {}) {
  const raw = el('pre'),
    about = explain && button('Explain this', () => explain([...raw.querySelectorAll('b')].map(b => b.textContent)))
  if (about) {
    about.hidden = true
    about.classList.add('about')
    about.ariaHasPopup = 'dialog'
  }
  raw.hidden = true
  raw.tabIndex = 0
  const show = button('Show the line', () =>
    hold(
      (async () => {
        raw.hidden = !raw.hidden
        show.textContent = raw.hidden ? 'Show the line' : 'Hide the line'
        if (about) about.hidden = raw.hidden || (!!raw.textContent && !raw.querySelector('b'))
        if (raw.hidden || raw.textContent) return
        try {
          raw.replaceChildren(...marked((await lineOf(file, line)).text, fields))
          const first = raw.querySelector('b')
          if (about) about.hidden = !first
          if (first) raw.scrollTop = first.offsetTop - 60
        } catch {
          if (about) about.hidden = true
          raw.textContent = 'The app has stopped. Start it again to see this line.'
        }
      })(),
    ),
  )
  if (open) show.click()
  return [el('h4', 'line', title), el('p', '', `${file}, line ${line}`), show, about, raw]
}
export function sumOf(c, tool) {
  // A trace can hold a count under another name than usual.
  const field = TOKENS.map((k, i) => c.fields[k] ?? FIELD[tool][i])
  const { cost, dollars } = spentOf(c)
  const money = v => '$' + v.toFixed(6),
    row = (tag, ...cells) => el('tr', '', ...cells.map(x => el(tag, '', x)))
  // Codex counts what came from the cache inside input_tokens, so the number in the trace is the bigger one.
  const cached = tool === 'codex' ? c.tokens.cacheRead + c.tokens.cacheWrite5m : 0
  const named = (name, field, i) =>
    el('span', '', name, el('small', '', i === 3 && cached ? `${field}: ${n(c.tokens.input + cached)}, less ${n(cached)} cached` : field))
  const table = el('table', '', row('th', 'Kind, and its name in the trace', 'Tokens', 'Price per million', 'Cost'))
  TOKENS.forEach((k, i) => {
    if (c.tokens[k]) table.append(row('td', named(ROW[tool][i], field[i], i), n(c.tokens[k]), '$' + rate(c.rates[i]), money(dollars[i])))
  })
  if (c.searches)
    table.append(
      row(
        'td',
        named('Web searches', c.fields.searches ?? 'web_search_requests'),
        n(c.searches),
        `$${SEARCH_FEE * 1000} per 1,000`,
        money(dollars[5]),
      ),
    )
  table.append(row('td', 'Cost of this call', '', '', money(cost)))
  if (unit.quota) table.append(row('td', 'In quota units', '', `× ${c.per.toFixed(3)} per $1`, usd(c.cost)))
  const [name, url] = PRICE_PAGE[tool],
    source = el('a', '', name)
  source.href = url
  source.target = '_blank'
  source.rel = 'noopener noreferrer'
  const [title, meaning] = titled('Tokens x list price', aboutSum(tool), 'h4')
  // Each count beside its text in the line, in the order they stand there.
  const included = i => c.tokens[TOKENS[i]] || (i === 3 && cached && c.rates[i] != null)
  const explain = codes => {
    const counts = codes.flatMap(code => {
      const i = field.findIndex((f, i) => included(i) && code.startsWith(`"${f}"`))
      return i < 0 ? [] : [{ kind: TOKENS[i], name: ROW[tool][i], code, tokens: c.tokens[TOKENS[i]], rate: c.rates[i], cost: dollars[i] }]
    })
    explainLine({
      tool,
      cached,
      counts,
      searches: c.searches
        ? { code: `"${c.fields.searches ?? 'web_search_requests'}":${c.searches}`, count: c.searches, cost: dollars[5] }
        : null,
      cost,
    })
  }
  return el(
    'div',
    'check',
    title,
    meaning,
    table,
    facts([['Price', el('span', '', source, `, ${c.model}, read ${c.priceRead}${c.notes.length ? ` (${c.notes.join('; ')})` : ''}`)]]),
    ...traceLine(
      c.file,
      c.line,
      field.filter((f, i) => included(i)),
      { explain },
    ),
  )
}
