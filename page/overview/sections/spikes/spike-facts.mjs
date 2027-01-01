// What the page says about a spike, and about all spikes of a level, as rows of a name and a text. No page access.
import { usd } from '../../../../costs/units/amounts.mjs'
import { biggest, clean, cost, cut } from '../../../../costs/overview/spikes-data.mjs'
import { many, median, n } from '../../../../costs/words.mjs'

const told = s => cut(clean(s), 120) || 'No text in the trace'

// What stands beside a spike in the list of the biggest.
export function factsOf({ word, lines: line }, x) {
  const spikes = x.calls.filter(c => c.cost >= line.Calls),
    { talk } = x
  const calls = [
    'Calls',
    `${n(x.calls.length)}, of which ${many(spikes.length, 'spike')}` + (spikes.length ? ', ' + usd(cost(spikes)) : ''),
  ]
  if (word === 'projects') {
    const dark = x.talks.filter(t => t.cost >= line.Conversations),
      top = biggest(x.talks)
    return [
      ['Most expensive conversation', `${top.title}, ${usd(top.cost)}`],
      ['Conversations that are spikes', `${n(dark.length)} of ${n(x.talks.length)}, ${usd(cost(dark))}`],
    ]
  }
  const first = ['First prompt', told(talk.first.text)]
  if (word === 'conversations') {
    const top = biggest(talk.prompts)
    return [first, ['Most expensive prompt', `${top.name}, ${usd(top.cost)}`], calls]
  }
  const { prompt, prior, before } = x.open,
    later = prompt.index > 0
  if (word === 'prompts') return [...(later ? [first] : []), ['This prompt', told(prompt.text)], calls]
  return [
    ...(later ? [first, ['Prompt before it', told(prompt.text)]] : [first]),
    ['Just before', before || (prior ? `Call ${n(prior.number)}, ${usd(prior.cost)}` : 'Nothing, this is the first call')],
  ]
}

// What the spikes of a level have in common.
export function typicalOf({ word, one, spikes }) {
  const rows = []
  if (!spikes.length) return rows
  if (spikes.length > 1) rows.push([`Typical ${one} spike`, usd(median(spikes.map(x => x.cost))) + ', half cost more and half less'])
  if (word === 'projects') rows.push(['Conversations in it', n(Math.round(median(spikes.map(x => x.talks.length))))])
  else if (word !== 'calls') rows.push(['Calls in it', n(Math.round(median(spikes.map(x => x.calls.length))))])
  else {
    const late = spikes.filter(x => x.open.gap >= 3600)
    rows.push(['After an hour or more without a call', `${n(late.length)} of ${many(spikes.length, 'spike')}, ${usd(cost(late))}`])
  }
  return rows
}
