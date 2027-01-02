// One of the top lists of the Costs page, with the charts of what stands in it. A row opens in place.
import { usd } from '../../../../costs/units/amounts.mjs'
import { charts } from './charts.mjs'
import { el, showMore, titled } from '../../elements/dom.mjs'
import { bring } from '../../elements/smooth.mjs'
import { openView } from '../../call/talk.mjs'
import { LEVEL } from '../../elements/terms.mjs'

const SHOWN = 5
const together = splits => {
  const all = {}
  for (const s of splits)
    for (const [m, kinds] of Object.entries(s)) for (const [k, v] of Object.entries(kinds)) (all[m] ??= {})[k] = (all[m][k] ?? 0) + v
  return all
}

// `whole`: the split of everything the title names, when the list is only the top of it. Then the charts show all of it.
export function list(tool, title, items, spikes, id, whole) {
  const max = Math.max(...items.map(x => x.cost)),
    word = title.split(' ').at(-1),
    section = el(
      'section',
      'list',
      ...titled(title, [
        LEVEL[word](id),
        [
          'Model, Cache and output',
          whole
            ? 'The two charts under the list show all of this time.'
            : items.length > 1
              ? `The two charts under the list add up only these ${items.length} ${word}.`
              : 'The two charts under the list show only this one.',
        ],
      ]),
    )
  // A row opens under itself, one at a time in each list.
  let view = null,
    opened = null
  const close = () => {
    view?.drop()
    view?.remove()
    opened?.setAttribute('aria-expanded', 'false')
    view = opened = null
  }
  const open = (row, what) => {
    const again = opened === row
    close()
    if (again) return
    view = openView(spikes, id, what, close)
    opened = row
    row.after(view)
    row.setAttribute('aria-expanded', 'true')
    bring(row, 'start', view)
  }
  const rows = items.map((x, n) => {
    const name = el('div', 'name', x.name),
      bar = el('i')
    name.title = x.name
    bar.style.width = `calc(var(--full, 520px) * ${x.cost / max})`
    const row = el('div', 'item', el('div', 'who', name, el('small', '', x.small)), el('div', 'track', bar, el('b', '', usd(x.cost))))
    row.hidden = n >= SHOWN
    row.tabIndex = 0
    row.setAttribute('role', 'button')
    row.setAttribute('aria-expanded', 'false')
    row.onclick = () => open(row, x.open)
    row.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        open(row, x.open)
      }
    }
    return row
  })
  section.append(...rows)
  if (rows.length > SHOWN) section.append(showMore(el('button', 'more', 'Show more'), rows, SHOWN, close))
  section.append(charts(tool, whole ?? together(items.map(x => x.split))))
  return section
}
