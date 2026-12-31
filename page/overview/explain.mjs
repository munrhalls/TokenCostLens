// "Explain this": the counts of one trace line, each with an arrow to what it is and what it cost.
import { openDialog } from './dialog.mjs'
import { el } from './spikes.mjs'

const n = v => v.toLocaleString('en-US')
const cash = v => '$' + (v >= .01 ? v.toFixed(2) : v.toFixed(6))
const rate = v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9 ? v.toFixed(2) : +v.toFixed(5)
const MEANS = {
  cacheRead: ['Cache read', 'The conversation so far, read again at a low price.'],
  cacheWrite5m: ['Cache write, 5min', 'Text saved to the cache for 5 minutes, so later calls can read it.'],
  cacheWrite1h: ['Cache write, 1h', 'Text saved to the cache for 1 hour, so later calls can read it.'],
  input: ['Input', 'Text sent without the cache, at the full input price.'],
  output: ['Output', 'What the model wrote, its thinking included.'],
}
const arrow = () => { const a = el('span', 'arrow'); a.setAttribute('aria-hidden', 'true'); return a }

// counts: [{ kind, code, tokens, rate, cost }] in the order of the line. searches: { code, cost, count } or null.
export function explainLine({ counts, searches, cost }) {
  const rows = counts.map(c => {
    const [name, what] = MEANS[c.kind]
    return [c.code, name, what, `${n(c.tokens)} token${c.tokens === 1 ? '' : 's'} × $${rate(c.rate)} per million`, c.cost]
  })
  if (searches) rows.push([searches.code, 'Web searches', 'Searches the model made, each at a fixed price.', `${n(searches.count)} × $${searches.cost / searches.count}`, searches.cost])
  const step = (name, small, here) => el('li', here ? 'here' : '', el('b', '', name), el('small', '', small))
  openDialog('explained', 'What this line says',
    el('ol', 'path', step('Conversation', 'One log file'), step('Call', 'One model request'), step('This line', 'The tokens it used', true), step('× list price', 'Per kind of token'), step(cash(cost), 'Cost of this call')),
    el('div', 'fields', ...rows.map(([code, name, what, sum, v]) => el('div', 'field', el('code', '', code), arrow(), el('div', '', el('b', '', name), el('p', '', what), el('small', '', sum)), el('b', 'cash', cash(v)))),
      el('div', 'field sum', el('span', '', 'Cost of this call'), el('b', 'cash', cash(cost)))),
    el('p', 'note', 'A token is a small piece of text. If a name comes back later in the line, it is not counted again.'))
}
