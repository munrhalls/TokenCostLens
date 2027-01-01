// "Explain this": the counts of one trace line, each with an arrow to what it is and what it cost.
import { openDialog } from '../elements/dialog.mjs'
import { el } from '../elements/dom.mjs'
import { n, rate } from '../../../costs/words.mjs'

const cash = v => '$' + (v >= 0.01 ? v.toFixed(2) : v.toFixed(6))
// What each token count is.
const MEANS = {
  cacheRead: 'The conversation so far, read again at a low price.',
  cacheWrite5m: 'Text saved to the cache for 5 minutes, so later calls can read it.',
  cacheWrite1h: 'Text saved to the cache for 1 hour, so later calls can read it.',
  input: 'Text sent without the cache, at the full input price.',
  output: 'What the model wrote, its thinking included.',
}
const arrow = () => {
  const a = el('span', 'arrow')
  a.setAttribute('aria-hidden', 'true')
  return a
}

// counts: [{ kind, name, code, tokens, rate, cost }] in the order of the line. searches: { code, cost, count } or null.
export function explainLine({ tool, cached, counts, searches, cost }) {
  const codex = tool === 'codex'
  const meanings = codex
    ? {
        ...MEANS,
        cacheRead: 'Input reused from the cache, priced separately.',
        cacheWrite5m: 'Input saved to the cache for later calls, priced separately.',
        input: 'Input charged at the regular rate.',
      }
    : MEANS
  const rows = counts.map(c => {
    const description =
      cached && c.kind === 'input'
        ? `${n(c.tokens + cached)} input − ${n(cached)} cached = ${n(c.tokens)} at the regular input rate.`
        : meanings[c.kind]
    return [c.code, c.name, description, `${n(c.tokens)} token${c.tokens === 1 ? '' : 's'} × $${rate(c.rate)} per million`, c.cost]
  })
  if (searches)
    rows.push([
      searches.code,
      'Web searches',
      'Searches the model made, each at a fixed price.',
      `${n(searches.count)} × $${searches.cost / searches.count}`,
      searches.cost,
    ])
  const step = (name, small, here) => el('li', here ? 'here' : '', el('b', '', name), el('small', '', small))
  openDialog(
    'explained',
    'What this line says',
    el(
      'ol',
      'path',
      step('Conversation', 'One log file'),
      step('Call', 'One model request'),
      step('This line', codex ? 'token_usage_record' : 'The tokens it used', true),
      step('× list price', 'Per kind of token'),
      step(cash(cost), 'Cost of this call'),
    ),
    el(
      'div',
      'fields',
      ...rows.map(([code, name, what, sum, v]) =>
        el(
          'div',
          'field',
          el('code', '', code),
          arrow(),
          el('div', '', el('b', '', name), el('p', '', what), el('small', '', sum)),
          el('b', 'cash', cash(v)),
        ),
      ),
      el('div', 'field sum', el('span', '', 'Cost of this call'), el('b', 'cash', cash(cost))),
    ),
    el(
      'p',
      'note',
      codex
        ? 'Codex includes reasoning tokens in output. Input re-sent is part of regular input. Neither is charged twice.'
        : 'A token is a small piece of text. If a name comes back later in the line, it is not counted again.',
    ),
  )
}
