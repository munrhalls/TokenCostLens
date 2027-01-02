// Cost spikes: the section on the Costs page, and the details page behind it. The numbers come from spikes-data.mjs.
import { usd } from '../../../../costs/units/amounts.mjs'
import { levelOf, TIMES } from '../../../../costs/overview/spikes-data.mjs'
import { many, n, TOOLS } from '../../../../costs/words.mjs'
import { anatomy, columns, room, txt } from '../../elements/columns.mjs'
import { button, el, facts, oneOpen, pct, titled } from '../../elements/dom.mjs'
import { factsOf, typicalOf } from './spike-facts.mjs'
import { bring } from '../../elements/smooth.mjs'
import { openView } from '../../call/talk.mjs'
import { whyOf } from '../../../../costs/overview/why.mjs'
import { LEVEL, SORT, terms } from '../../elements/terms.mjs'

const date = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const detailsUrl = (tool, word, spike) => `#${tool}/${word}${spike == null ? '' : '/' + (spike + 1)}`

// Without spikes every column opens: the item it stands for, or the most expensive of several.
const spectrum = (l, tool, pick) =>
  columns(l.spikes.length ? l.cols : l.cols.map(([cost, , x]) => [cost, l.shown.indexOf(x)]), l.line, {
    W: room(42),
    H: 260,
    hue: TOOLS[tool].color,
    mark: true,
    top: r => (l.spikes.length && r != null && r < 3 ? r + 1 : null),
    pick,
    label: `${many(l.all, l.one)} in order, ${many(l.spikes.length, 'spike')}`,
    foot: (step, H, W) =>
      l.days
        .filter(([b, t], i, a) => b * step < W - 72 && (!i || date(a[i - 1][1]) !== date(t)))
        .map(([b, t]) => txt(b * step, H + 34, date(t)))
        .join(''),
  })

const reason = (l, x, tool) => {
  if (l.word === 'projects') return x.where
  if (l.word !== 'calls') return `${many(x.calls.length, 'call')} · ${x.where}`
  return whyOf(x.open, tool).text
}
const spikeLine = (l, x, tool) => {
  const a = el(
    'a',
    '',
    // The line under a call says why, so its conversation stands beside its name.
    el('span', '', el('b', '', x.name), l.word === 'calls' ? ' · ' + x.where : null),
    el('b', '', usd(x.cost)),
    el('small', l.word === 'calls' ? 'whole' : '', reason(l, x, tool)),
    el('small', 'times', `${x.cost < l.line ? ((x.cost / l.line) * TIMES).toFixed(1) : n(Math.round((x.cost / l.line) * TIMES))}x average`),
  )
  a.href = detailsUrl(tool, l.word, l.shown.indexOf(x))
  a.title = `${x.name} · ${x.where}`
  return a
}
const lead = data => {
  const l = levelOf(data, 'conversations')
  return l.spikes.length
    ? el('p', 'lead', `${n(l.spikes.length)} of your ${many(l.all, l.one)} cost ${Math.round((100 * l.cost) / data.total)}% of the total.`)
    : null
}
// The section on the Costs page: four levels, each bar the same total. Everything opens the details page.
export function section(data, tool) {
  const s = el(
    'section',
    'spikes',
    ...titled(
      'Cost spikes',
      data.levels.map(l => LEVEL[l.word](tool)),
    ),
    lead(data),
    el('p', 'rule', `A spike costs at least ${TIMES}x the average project, conversation, prompt or call.`),
    el(
      'div',
      'heads',
      el('span', '', `The same total, ${usd(data.total)}, on 4 levels: big picture to small`),
      el('span', '', 'Biggest spikes'),
    ),
  )
  for (const l of data.levels) {
    const share = Math.round((100 * l.cost) / data.total),
      rest = 100 - share,
      bar = el('div', 'split'),
      fill = el('i'),
      others = l.all - l.spikes.length
    fill.style.width = share + '%'
    if (share) bar.append(fill)
    if (share >= 12) fill.append(share + '%')
    else bar.append(el('span', 'out', share + '%'))
    if (rest >= 8) bar.append(el('span', share >= 12 && rest < 14 ? 'rest tight' : 'rest', rest + '%'))
    const more = el('a', 'pill', 'View details')
    more.href = detailsUrl(tool, l.word)
    more.setAttribute('aria-label', 'View details: ' + l.word)
    const none = l.spikes.length
      ? null
      : el(
          'p',
          'none',
          l.all === 1 ? `There is only one ${l.one}` : `None of the ${n(l.all)} ${l.word} costs ${TIMES}x the average. The biggest:`,
        )
    const names = el(
      'div',
      none ? 'plain' : '',
      none,
      el('ul', 'names', ...l.shown.slice(0, 3).map(x => el('li', '', spikeLine(l, x, tool)))),
    )
    s.append(
      el(
        'div',
        'level',
        el(
          'div',
          '',
          el('div', 'title', el('h3', '', l.level), more),
          bar,
          el(
            'div',
            'sides',
            el('span', '', el('b', '', l.spikes.length ? many(l.spikes.length, 'spike') : 'No spikes'), ' · ' + usd(l.cost)),
            el('span', '', `${l.spikes.length ? many(others, 'other') : 'All ' + n(l.all)} · ${usd(Math.max(0, data.total - l.cost))}`),
          ),
        ),
        names,
      ),
    )
  }
  return s
}
// Kinds as bars. A click opens the biggest spikes of that kind right under it and closes the other kind. The clicked bar stays where it is on the screen.
function sorts(l, tool, open, close) {
  const kindOf = oneOpen(close)
  return el(
    'div',
    'sorts',
    ...l.sorts.map(([kind, count, cost]) => {
      const [name, what] = SORT[kind],
        bar = el('i'),
        b = el(
          'button',
          'sort',
          el('span', 'what', el('b', '', name), el('small', '', what)),
          el('span', 'track', bar, el('b', '', usd(cost)), el('span', '', many(count, 'spike'))),
        )
      const top = l.spikes.filter(x => x.kind === kind).slice(0, 5),
        inside = el(
          'div',
          'inside',
          el('p', '', count > top.length ? `The ${top.length} biggest` : count > 1 ? `All ${count}, biggest first` : 'The only one'),
          el(
            'ul',
            'names',
            ...top.map(x => {
              const a = spikeLine(l, x, tool)
              a.onclick = e => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return
                e.preventDefault()
                open(l.spikes.indexOf(x), a, a.closest('.kind'))
              }
              return el('li', '', a)
            }),
          ),
        )
      bar.style.width = `calc(min(300px, 100% - 200px) * ${cost / l.sorts[0][2]})`
      return kindOf(b, inside)
    }),
  )
}

// The details page of one level: all its items with the spikes standing out, what the spikes were, and the five biggest.
export function details(data, tool, word) {
  const l = levelOf(data, word),
    slot = el('div', 'slot'),
    ranked = el('section'),
    back = el('a', 'pill', '‹ All costs')
  back.href = '#' + tool
  const levels = el(
    'nav',
    'levels',
    ...data.levels.map(x => {
      const a = el('a', '', x.level)
      a.href = detailsUrl(tool, x.word)
      if (x === l) a.setAttribute('aria-current', 'page')
      return a
    }),
  )
  levels.setAttribute('aria-label', 'Level')
  let view = null,
    row = null
  const close = () => {
    view?.drop()
    view?.remove()
    row?.removeAttribute('aria-current')
    view = row = null
    slot.remove()
    chart.size(260)
    chart.redraw(null)
  }
  // From the chart it opens under the chart. From a list it opens under what was clicked, and the chart far above stays as it is.
  const open = (i, from, under) => {
    const y = from?.getBoundingClientRect().top
    close()
    const x = l.shown[i],
      done = () => {
        close()
        from?.focus({ preventScroll: true })
        if (from) bring(from, 'center')
      }
    view = openView(data, tool, { call: x.open, project: x }, done)
    slot.append(view)
    if (under) {
      row = from
      row.setAttribute('aria-current', 'true')
      under.append(slot)
      scrollBy({ top: from.getBoundingClientRect().top - y, behavior: 'instant' })
      bring(from, 'start', slot)
    } else {
      chart.size(90)
      chart.parentElement.after(slot)
      bring(chart, 'start', slot)
    }
    chart.redraw(i)
  }
  const chart = spectrum(l, tool, i => open(i))
  const list = () => {
    const top = l.shown.slice(0, 5),
      what = l.spikes.length ? `${l.one} spikes` : l.word
    ranked.append(
      el(
        'h2',
        '',
        top.length > 1 ? `The ${top.length} biggest ${what}` : l.spikes.length ? `The biggest ${l.one} spike` : `The only ${l.one}`,
      ),
      el(
        'ol',
        l.spikes.length ? 'biggest' : 'biggest plain',
        ...top.map((x, i) => {
          const go = button(x.open ? 'See it in its conversation' : 'See its conversations', () => open(i, go, li)),
            li = el(
              'li',
              '',
              el('div', 'rank', String(i + 1)),
              el('div', '', el('h3', '', x.name), el('p', '', x.where), facts(factsOf(l, x, tool)), go),
              el('div', '', el('div', 'cost', usd(x.cost)), anatomy(l.kinds(x), tool)),
            )
          return li
        }),
      ),
    )
  }
  const bar = el('div', 'bar-top', back, levels)
  new IntersectionObserver(([e]) => bar.classList.toggle('stuck', e.intersectionRatio < 1), {
    rootMargin: `-${document.querySelector('.appbar').offsetHeight + 1}px 0px 0px 0px`,
    threshold: [1],
  }).observe(bar)
  const page = el(
    'div',
    'details',
    bar,
    el(
      'div',
      'band',
      el('h1', '', l.level.slice(0, -1) + ' spikes'),
      el('div', 'total', usd(l.cost)),
      el('p', '', `${n(l.spikes.length)} of ${many(l.all, l.one)}`),
      el('p', '', `${pct(l.cost, data.total)} of ${usd(data.total)}`),
    ),
    el(
      'section',
      '',
      ...titled(`All ${l.word}`, [
        LEVEL[l.word](tool),
        ...(l.spikes.length ? [['Dark column', `One ${l.one} spike. Red: the three biggest.`]] : []),
        [
          'Light column',
          l.size > 1
            ? `${n(l.size)} ${l.spikes.length ? 'other ' : ''}${l.word}, as tall as the most expensive of them.`
            : `One ${l.spikes.length ? 'other ' : ''}${l.one}.`,
        ],
        ['Dashed line', `${TIMES}x the average ${l.one}. From here up it is a ${l.one} spike.`],
      ]),
      el(
        'p',
        'rule',
        (l.spikes.length
          ? 'Click a dark or red column to open it. '
          : `${l.all === 1 ? `There is only one ${l.one}` : `None of the ${n(l.all)} ${l.word} costs ${TIMES}x the average`}. Click a column to open ${l.size > 1 ? 'the most expensive one in it' : 'it'}. `) +
          `Dashed line: ${TIMES}x the average ${l.one}, ${usd(l.line)}.`,
      ),
      chart,
    ),
  )
  if (l.spikes.length) {
    page.append(
      el(
        'section',
        '',
        ...titled(l.spikes.length === 1 ? `The ${l.one} spike, summed up` : `All ${n(l.spikes.length)} ${l.one} spikes, summed up`, [
          [`${l.level.slice(0, -1)} spike`, `A ${l.one} that costs at least ${TIMES}x the average ${l.one}.`],
          ...terms(tool),
        ]),
        l.sorts.length > 1 ? sorts(l, tool, open, close) : null,
        el(
          'div',
          'typical',
          facts(typicalOf(l)),
          l.word === 'calls' ? null : el('div', '', el('p', '', 'Cost anatomy'), anatomy(l.kinds(), tool)),
        ),
      ),
    )
  }
  page.append(ranked)
  list()
  return {
    page,
    open: i => {
      if (l.shown[i]) open(i)
    },
  }
}
