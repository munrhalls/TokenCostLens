// "How it's measured": a full page over the Costs page, from what a quota unit is to the units of one of your own calls.
// Every number on it is worked out from the traces of this computer, except where it says otherwise.
import { openDialog } from '../../elements/dialog.mjs'
import { el, pct } from '../../elements/dom.mjs'
import { dollars, number } from '../../../../costs/units/amounts.mjs'
import { everyCall } from '../../../../costs/costs.mjs'
import { ROW, spelled, TOOLS } from '../../../../costs/words.mjs'
import { MEASURED, NEEDS, perOf, SPREAD, WEIGHT } from '../../../../costs/units/quota.mjs'

const NAMES = { chat: 'Chat', print: 'claude -p', agent: 'Subagents' }
const INK = TOOLS.claude.color,
  KINDS = [...ROW.claude, 'Web searches']
const percent = v => `±${Math.round(v * 100)}%`
const range = v => `${number(v * (1 - SPREAD))}–${number(v * (1 + SPREAD))}`
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const moment = t => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const drawing = (w, h, label, body) => {
  const box = el('div', 'drawn')
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img">${body}</svg>`
  box.firstChild.setAttribute('aria-label', label)
  return box
}
const text = (x, y, s, anchor = 'middle', more = '') => `<text x="${x}" y="${y}" text-anchor="${anchor}" ${more}>${s}</text>`
// Boxes joined by signs: [big, small] is a box, a string a sign between two.
const chain = (...parts) =>
  el(
    'div',
    'chain',
    ...parts.map(p =>
      typeof p === 'string' ? el('span', 'sign', p) : el('div', p[2] ? 'box main' : 'box', el('b', '', p[0]), el('small', '', p[1])),
    ),
  )
const table = (head, rows) =>
  el('table', '', ...[head, ...rows].map((cells, i) => el('tr', '', ...cells.map(c => el(i ? 'td' : 'th', '', c)))))
const fold = (title, inside) => {
  const d = el('details', '', el('summary', '', title), inside)
  return d
}

function hundred() {
  let s = ''
  for (let i = 0; i < 100; i++) s += `<rect x="${i * 8.8}" y="0" width="6.8" height="40" rx="1.5" fill="${i ? '#dedede' : 'var(--band)'}"/>`
  return drawing(
    880,
    70,
    'A 5-hour window cut into 100 equal parts, one of them marked.',
    s +
      text(0, 64, '1 quota unit', 'start', 'font-weight="700" fill="var(--band)"') +
      text(878, 64, 'One 5-hour window = 100 units', 'end'),
  )
}

// Every limit hit as a point in time. With `at`, also the middle and the range used at each moment.
function points(hits, at) {
  const W = 880,
    H = 270,
    LEFT = 44,
    BASE = 226,
    now = Date.now(),
    first = hits[0].time,
    pad = Math.max(864e5, (now - first) * 0.04),
    from = first - pad,
    to = now + pad
  const top = Math.max(...hits.map(h => h.per)) * (at ? 1 + SPREAD : 1.2),
    x = t => LEFT + ((W - LEFT) * (t - from)) / (to - from),
    y = v => BASE - (BASE - 12) * Math.min(1, v / top)
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find(s => top / s <= 6) ?? top
  let s = ''
  for (let v = 0; v <= top; v += step)
    s += `<path d="M${LEFT} ${y(v)}H${W}" stroke="${v ? '#e6e4e0' : '#191919'}"/>` + text(LEFT - 10, y(v) + 5, +v.toFixed(1), 'end')
  if (at) {
    const line = Array.from({ length: 241 }, (_, i) => from + ((to - from) * i) / 240).map(t => [x(t), at(t)]),
      path = (l, f) => l.map(([a, v]) => `${a.toFixed(1)} ${y(v * f).toFixed(1)}`).join('L')
    s += `<path d="M${path(line, 1 + SPREAD)}L${path([...line].reverse(), 1 - SPREAD)}Z" fill="${INK}" opacity=".14"/><path d="M${path(line, 1)}" fill="none" stroke="${INK}" stroke-width="2.5"/>`
  } else {
    const low = Math.min(...hits.map(h => h.per)),
      high = Math.max(...hits.map(h => h.per))
    s += [low, high].map(v => `<path d="M${LEFT} ${y(v)}H${W}" stroke="${INK}" stroke-width="1.5" stroke-dasharray="5 5"/>`).join('')
  }
  s += hits
    .map(
      h =>
        `<circle cx="${x(h.time)}" cy="${y(h.per)}" r="6" fill="#191919" stroke="#fff" stroke-width="1.5"><title>${moment(h.time)}: ${number(h.per)} units</title></circle>`,
    )
    .join('')
  return drawing(
    W,
    H,
    `Units per dollar at each of ${hits.length} limit hits.`,
    s + text(x(first), H - 14, day(first)) + text(x(now), H - 14, 'Now', 'end'),
  )
}

// $1 now, for each place a call can come from.
function spectrum(middle) {
  const rows = Object.keys(NAMES),
    most = Math.max(...rows.map(k => middle * WEIGHT[k])) * (1 + SPREAD),
    x = v => 130 + (720 * v) / most
  return drawing(
    880,
    rows.length * 64,
    'One dollar now in quota units, with its range.',
    rows
      .map((k, i) => {
        const v = middle * WEIGHT[k],
          y = i * 64 + 40,
          low = v * (1 - SPREAD),
          high = v * (1 + SPREAD)
        return (
          text(0, y + 6, NAMES[k], 'start', 'font-weight="700"') +
          `<path d="M130 ${y}H850" stroke="#dedede" stroke-width="2"/><rect x="${x(low)}" y="${y - 9}" width="${x(high) - x(low)}" height="18" rx="9" fill="${INK}" opacity=".25"/><circle cx="${x(v)}" cy="${y}" r="7" fill="${INK}"/>` +
          text(x(low), y - 16, number(low)) +
          text(x(v), y - 16, number(v), 'middle', 'font-weight="700"') +
          text(x(high), y - 16, number(high), 'end')
        )
      })
      .join(''),
  )
}

// side: Claude Code from build().
export function explain({ hits, at }, side) {
  const calls = everyCall(side),
    cost = c => c.cost,
    middle = at(Date.now()),
    last = hits.at(-1),
    own = hits.length > 0
  const total = calls.reduce((t, c) => t + cost(c), 0),
    by = k => calls.reduce((t, c) => ((c.by ?? 'chat') === k ? t + cost(c) : t), 0)
  const pers = hits.map(h => h.per),
    low = Math.min(...pers),
    high = Math.max(...pers),
    steps = []
  const step = (title, ...inside) =>
    steps.push(el('section', 'step', el('h3', '', el('span', '', String(steps.length + 1)), title), ...inside))

  step('One quota unit is 1% of your 5-hour window', hundred())
  step(
    'So how many units is $1?',
    el(
      'p',
      '',
      'Your traces give the dollars of every call, but not its quota. One moment gives both: when Claude Code says the limit is reached, all 100 units are used.',
    ),
    own
      ? chain(
          ['100 units', 'the whole window'],
          '÷',
          [
            dollars(last.weighed),
            `spent in it by ${moment(last.time)}` +
              (last.by.print
                ? `: ${dollars(last.weighed - last.by.print * WEIGHT.print)}, and ${dollars(last.by.print)} of claude -p counted ${WEIGHT.print} times (step ${hits.length > 1 ? 4 : 3})`
                : ''),
          ],
          '=',
          [`${number(last.per)} units`, 'for $1 of chat', true],
        )
      : el(
          'p',
          'plain',
          `Your traces show fewer than ${NEEDS.hits} such moments. Until then this page uses the usage meter of another Claude Pro account, ${MEASURED.middle}.`,
        ),
  )
  if (hits.length > 1)
    step(
      `You reached the limit ${hits.length} times`,
      el('p', '', 'Each point is one time. The dashed lines are the least and the most units $1 ever took: the worst case.'),
      points(hits),
      chain([number(low), 'least'], '–', [number(high), 'most'], '→', [
        number((low + high) / 2),
        `middle, ${percent((high - low) / (high + low))}`,
        true,
      ]),
      fold(
        'See every limit hit',
        table(
          ['Limit reached', ...Object.values(NAMES), '$1 of chat'],
          [...hits]
            .reverse()
            .map(h => [moment(h.time), ...Object.keys(NAMES).map(k => (h.by[k] ? dollars(h.by[k]) : '–')), number(h.per) + ' units']),
        ),
      ),
    )
  step(
    'Where a call comes from changes it',
    el(
      'p',
      '',
      `In the measurements, $1 of claude -p used more quota than $1 of chat, so it counts ${WEIGHT.print} times. Subagents count like chat until there is data on them.`,
    ),
    el(
      'div',
      'tree',
      ...Object.keys(NAMES).map(k =>
        el(
          'div',
          'box',
          el('b', '', NAMES[k]),
          el('small', '', by(k) ? `${dollars(by(k))}, ${pct(by(k), total)} of yours` : 'None in your traces'),
          el('span', 'times', `× ${WEIGHT[k]}`),
        ),
      ),
    ),
    el(
      'p',
      'plain',
      'Cache, input and output get no factor of their own. Nearly every window mixes them all, so their quota can’t be told apart. Their prices already differ in dollars.',
    ),
  )
  if (hits.length > 1)
    step(
      'When it happened changes it most',
      el(
        'p',
        '',
        `The limits themselves change. So each amount uses only the ${Math.min(NEEDS.hits, hits.length)} hits closest to it in time, and the one in the middle of them. The line is that middle, the band is its range.`,
      ),
      points(hits, at),
      chain([`${number(low)}–${number(high)}`, 'one range for all time'], '→', [range(middle), 'range for $1 now', true]),
    )
  // Every hit worked out from the others only, as if it had not happened yet.
  const held = hits.filter(h => {
    const m = at(h.time, h)
    return m && Math.abs(h.per / m - 1) <= SPREAD
  }).length
  step(
    `The range is ${percent(SPREAD)}`,
    el(
      'p',
      '',
      `It is as wide as the measurements need, not narrower. On the Claude Pro account it was tested on, it held ${MEASURED.held}.`,
    ),
    hits.length > 3
      ? chain([`${held} of ${hits.length}`, 'of your own limit hits are inside it, each worked out from the others', true])
      : null,
    el(
      'p',
      'plain',
      'Use that is not in these traces, such as claude.ai or another computer, counts toward the limit but can’t be seen here. Then $1 looks like more units than it is.',
    ),
  )

  const top = calls.reduce((a, c) => (!a || cost(c) > cost(a) ? c : a), null)
  if (top) {
    const from = top,
      per = perOf(at, top),
      units = from.cost * per
    step(
      'Your most expensive call, worked out',
      chain(
        [dollars(from.cost), 'tokens × list price'],
        '×',
        [number(per), `units for $1 of ${NAMES[top.by ?? 'chat'].replace('Chat', 'chat')}, ${day(top.time ?? 0)}`],
        '=',
        [`${number(units)} units`, `between ${range(units).replace('–', ' and ')}`, true],
      ),
      fold(
        'See what it is made of',
        table(
          ['Kind', 'Dollars', 'Units'],
          from.dollars
            .map((v, i) => [KINDS[i], v])
            .filter(([, v]) => v > 0)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => [k, dollars(v), number(v * per)]),
        ),
      ),
    )
  }
  step(
    '$1 now',
    el('p', '', 'The point is what the page shows. The bar is what you see while you hold “Hold to see ranges”.'),
    spectrum(middle),
  )
  openDialog('explainer', 'How quota units are measured', ...steps)
}

// One dot per measured window. Stack nearby dots so repeated rates stay visible.
function codexRuler({ samples, least: low, most: high, per }) {
  const x = v => (high === low ? 440 : 24 + (832 * (v - low)) / (high - low))
  const rows = [],
    dots = [...samples]
      .sort((a, b) => a.per - b.per)
      .map(s => {
        const at = x(s.per)
        let row = rows.findIndex(last => at - last >= 14)
        if (row < 0) row = rows.length
        rows[row] = at
        return { at, row, label: `${moment(s.last.time)}: ${number(s.per)} units per $1` }
      })
  const spacing = Math.min(14, 210 / rows.length),
    base = 54 + rows.length * spacing
  const body =
    `<path d="M24 ${base}H856" stroke="#dedede" stroke-width="2"/>
    <path d="M${x(low)} ${base}H${x(high)}" stroke="var(--band)" stroke-width="12" stroke-linecap="round" opacity=".22"/>
    <path d="M${x(per)} 31V${base + 8}" stroke="var(--band)" stroke-width="2"/>` +
    text(Math.max(100, Math.min(780, x(per))), 18, `Median · ${number(per)} units`, 'middle', 'font-weight="700" fill="var(--band)"') +
    dots
      .map(
        d =>
          `<circle cx="${d.at}" cy="${base - 18 - spacing * d.row}" r="6" fill="var(--band)" stroke="#fff"><title>${d.label}</title></circle>`,
      )
      .join('') +
    text(24, base + 32, `Low · ${number(low)}`, 'start') +
    text(856, base + 32, `High · ${number(high)}`, 'end')
  return drawing(
    880,
    base + 40,
    `Units per dollar across ${samples.length} windows. Low ${number(low)}, median ${number(per)}, high ${number(high)}.`,
    body,
  )
}

export function explainCodex(quota, side) {
  const { samples, per, least: low, most: high } = quota,
    last = samples.at(-1),
    steps = []
  const step = (title, ...inside) =>
    steps.push(el('section', 'step', el('h3', '', el('span', '', String(steps.length + 1)), title), ...inside))
  step(
    'One quota unit is 1% of your 5-hour window',
    hundred(),
    el(
      'p',
      '',
      'Codex records how much of the account’s limit you’ve used. Each conversation’s share is an estimate. Totals can exceed 100 units when they span several windows.',
    ),
  )
  step(
    'What did $1 use in your latest qualifying window?',
    el(
      'p',
      '',
      `From ${moment(last.first.time)} to ${moment(last.last.time)}, the meter went from ${last.first.used}% to ${last.last.used}%.`,
    ),
    chain([`${number(last.rise)} units`, 'change on the meter'], '÷', [dollars(last.cost), 'priced calls in that time'], '=', [
      `${number(last.per)} units`,
      'per $1',
      true,
    ]),
    el(
      'p',
      'plain',
      'Readings are grouped by reset time across all conversations. The first and last ones count, with each priced call between them once, including calls without a readable prompt.',
    ),
  )
  step(
    `What $1 used across ${samples.length} windows`,
    el(
      'p',
      '',
      `Each dot is one window. It needs a rise of at least ${NEEDS.rise} percentage points so a small rounding difference has less effect. At least ${spelled(NEEDS.windows)} windows are needed, on one plan.`,
    ),
    codexRuler(quota),
    el(
      'p',
      '',
      'The median sets the estimate for every call, even when you filter by time. Press and hold the range button to see each amount at the lowest and highest rates observed.',
    ),
    fold(
      'See the readings and dollars',
      table(
        ['First reading', 'Last reading', 'Meter', 'List price', 'Units per $1'],
        [...samples]
          .reverse()
          .map(s => [moment(s.first.time), moment(s.last.time), `${s.first.used}% → ${s.last.used}%`, dollars(s.cost), number(s.per)]),
      ),
    ),
  )
  const top = everyCall(side).reduce((a, b) => (b.cost > a.cost ? b : a)),
    spent = top
  const kinds = ['Cache read', 'Cache write (30 min)', 'Cache write (12 hours)', 'Input', 'Output', 'Web searches']
  step(
    'Your most expensive call, worked out',
    chain([dollars(spent.cost), 'tokens × list price'], '×', [number(per), 'median units per $1'], '=', [
      `${number(spent.cost * per)} units`,
      `observed rates give ${number(spent.cost * low)}–${number(spent.cost * high)}`,
      true,
    ]),
    fold(
      'See what it is made of',
      table(
        ['Kind', 'Dollars', 'Estimated units'],
        spent.dollars.flatMap((v, i) => (v > 0 ? [[kinds[i], dollars(v), number(v * per)]] : [])),
      ),
    ),
    el(
      'p',
      'plain',
      'The range describes past windows. Individual calls can fall outside it. Readings can lag, and usage on another computer or calls with no price can move the meter without adding dollars here.',
    ),
  )
  openDialog('explainer', 'How Codex quota units are measured', ...steps)
}
