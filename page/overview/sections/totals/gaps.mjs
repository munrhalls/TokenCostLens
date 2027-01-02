// Incomplete logs: what the total leaves out, and why. Each kind, and each item in it, opens in place. The numbers come from data.mjs.
import { KINDS as TOKENS, sum } from '../../../../costs/costs.mjs'
import { button, el, head, oneOpen, showMore, titled } from '../../elements/dom.mjs'
import { traceLine } from '../../call/check.mjs'
import { talkView } from '../../call/talk.mjs'
import { usd } from '../../../../costs/units/amounts.mjs'
import { FIELD, many, n, ROW, TOOLS } from '../../../../costs/words.mjs'
import { bring } from '../../elements/smooth.mjs'

const SHOWN = 5,
  MOST = 25
const REVIEW = 'https://developers.openai.com/codex/concepts/sandboxing/auto-review'
const list = l => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1))

const price = tool => (tool === 'codex' ? 'OpenAI' : 'Anthropic')
function reviews() {
  const a = el('a', '', 'OpenAI')
  a.href = REVIEW
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return el(
    'span',
    '',
    'The model codex-auto-review decides on approvals in your place. OpenAI lists no price for it. ChatGPT plans leave eligible reviews out of the Codex usage limits (source: ',
    a,
    ').',
  )
}

const table = (...rows) => el('table', '', ...rows.map(([tag, ...cells]) => el('tr', '', ...cells.map(c => el(tag, '', c)))))
const panel = (what, x, sub, close, ...inside) => el('div', 'talk', head(what, x.name, sub, close), el('div', 'check', ...inside))
const costs = items => usd(sum(items, x => x.cost)),
  tokens = items =>
    many(
      sum(items, x => x.count),
      'token',
    )

// Every kind of incomplete log. words: its name, and in one line what is missing. total: its amount. left: what the total
// of the page leaves out. amount: of some of its items. view: what one item opens.
const KIND = {
  noCall: {
    words: () => ['Calls missing from the log', 'Claude Code’s own total is higher than the calls it wrote down'],
    meaning: () =>
      'Claude Code also writes down its own total for a conversation. This is what it has above the calls in the log. Claude Code makes some calls in the background, such as prompt suggestions, and they may not be in the log.',
    total: g => usd(g.cost),
    left: g => usd(g.cost),
    amount: costs,
    view: ({ x, close }) =>
      panel(
        'Conversation',
        x,
        x.small,
        close,
        table(
          ['th', 'Claude Code', 'Cost'],
          ['td', 'Its own total for the conversation', usd(x.own)],
          ['td', 'The calls in the log', usd(x.own - x.cost)],
          ['td', 'Missing from the log', usd(x.cost)],
        ),
        ...traceLine(x.file, x.line, ['totalCostUSD']),
      ),
  },
  noPrice: {
    words: (g, tool) => [
      g.tiers ? 'Without a price' : 'No public price',
      g.reviews
        ? 'Automatic approval reviews: the tokens are known, not the cost'
        : [
            g.tiers && `This app doesn’t price fast mode and other service tiers yet: ${many(g.tiers, 'call')}`,
            g.models.length && `${price(tool)} has no price for ${list(g.models)}`,
          ]
            .filter(Boolean)
            .join('. '),
    ],
    meaning: (g, tool) =>
      g.reviews ? reviews() : `Without a price${g.tiers ? '' : ' from ' + price(tool)}, only the tokens of these calls can be shown.`,
    total: g => many(g.count, 'token'),
    left: g => many(g.number, 'call') + ' without a price',
    amount: tokens,
    view: ({ x, tool, close }) =>
      panel(
        'Conversation',
        x,
        x.small,
        close,
        table(
          ['th', 'Kind of token', 'Tokens'],
          ...TOKENS.map((k, i) => [ROW[tool][i], x.tokens[k]])
            .filter(([, v]) => v)
            .map(([name, v]) => ['td', name, n(v)]),
          ['td', 'All, without a price', n(x.count)],
        ),
        ...traceLine(x.file, x.line, FIELD[tool], { title: x.calls > 1 ? 'The line of its biggest call' : undefined }),
      ),
  },
  noPrompt: {
    words: (g, tool) => [
      'No readable prompt',
      tool === 'codex'
        ? 'The cost is known. Codex encrypts prompts to its subagents'
        : 'The cost is known, the prompt before it is not in the log',
    ],
    meaning: () => 'These calls are in the total. Only the prompt that led to them can’t be shown.',
    total: g => usd(g.cost),
    amount: costs,
    view: ({ x, data, tool, close }) => talkView(data, tool, x.call, close),
  },
  unread: {
    words: () => ['Logs not read', 'They changed while the browser read them. Press Update to read them again'],
    meaning: () =>
      'The browser stops reading a log when it changes, as it does while a conversation is running. Nothing in it is in the total until you press Update.',
    total: () => 'Unknown cost',
    left: g => 'everything in ' + many(g.number, 'log') + ' not read',
    amount: items => many(items.length, 'log'),
    unsized: true,
    view: ({ x, close }) => panel('Log not read', x, x.small, close, el('p', '', x.file)),
  },
  damaged: {
    words: () => ['Damaged lines', 'Cut off or broken. The rest of the log is counted'],
    meaning: () => 'If one of these lines held a cost, it is not in the total.',
    total: () => 'Unknown cost',
    left: g => 'any cost in ' + many(g.number, 'damaged line'),
    amount: items => many(items.length, 'line'),
    unsized: true,
    view: ({ x, close }) => panel('Damaged line', x, x.small, close, ...traceLine(x.file, x.line, [], { open: true })),
  },
}

export function gaps({ groups, timeless }, total, data, tool) {
  const out = groups.filter(g => !g.counted),
    max = Math.max(...groups.map(g => g.cost ?? 0))
  const left = out.map(g => KIND[g.kind].left(g))
  let opened = null
  const shut = () => {
    opened?.names.append(...opened.tail.children)
    opened?.tail.remove()
    opened?.slot.remove()
    opened?.row.setAttribute('aria-expanded', 'false')
    opened?.row.removeAttribute('aria-current')
    opened = null
  }
  const kindOf = oneOpen(shut)
  const kind = g => {
    const its = KIND[g.kind],
      [name, what] = its.words(g, tool),
      bar = el('i'),
      inside = el('div', 'inside'),
      names = el('ul', 'names')
    const b = el(
      'button',
      'sort',
      el('span', 'what', el('b', '', name), el('small', '', what)),
      el(
        'span',
        'track',
        g.cost ? bar : null,
        el('b', '', its.total(g)),
        el('span', '', `${g.counted ? 'in the total' : 'not in the total'} · ${many(g.number, g.one)}`),
      ),
    )
    if (g.cost) bar.style.width = `max(1px, var(--bar) * ${g.cost / max})`
    const rows = g.items.slice(0, MOST).map((x, i) => {
      const row = el(
        'a',
        '',
        el('span', '', el('b', '', x.name)),
        el('b', '', its.unsized ? '' : its.amount([x])),
        el('small', '', x.small),
      )
      row.tabIndex = 0
      row.title = x.name
      row.setAttribute('role', 'button')
      row.setAttribute('aria-expanded', 'false')
      const open = () => {
        const again = opened?.row === row,
          y = row.getBoundingClientRect().top
        shut()
        if (again) return
        const slot = el(
          'div',
          'slot',
          its.view({
            x,
            data,
            tool,
            close: () => {
              shut()
              row.focus({ preventScroll: true })
              bring(row, 'center')
            },
          }),
        )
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
      row.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          open()
        }
      }
      const li = el('li', '', row)
      li.hidden = i >= SHOWN
      return li
    })
    names.append(...rows)
    const size = g.items.length,
      note = el('p'),
      rest = g.items.slice(MOST)
    const say = v => {
      note.textContent = size === 1 ? 'The only one' : size <= v ? `All ${n(size)}, biggest first` : `The ${v} biggest of ${n(size)}`
    }
    if (its.unsized) note.hidden = true
    say(SHOWN)
    inside.append(note, names)
    if (size > SHOWN) {
      const others = rest.length ? el('p', 'others', `The other ${n(rest.length)} together: ${its.amount(rest)}`) : null
      if (others) {
        others.hidden = true
        inside.append(others)
      }
      inside.append(
        showMore(button('Show more', null), rows, SHOWN, show => {
          if (!show) shut()
          if (others) others.hidden = !show
          say(show ? MOST : SHOWN)
        }),
      )
    }
    return kindOf(b, inside)
  }
  const words = [
    ['Log', `The file ${TOOLS[tool].name} writes on this computer while it works. Every cost on this page is read from these files.`],
    ...groups.map(g => [KIND[g.kind].words(g, tool)[0], KIND[g.kind].meaning(g, tool)]),
  ]
  return el(
    'section',
    'list gaps',
    ...titled('Incomplete logs', words),
    groups.length
      ? el(
          'p',
          'lead',
          out.length ? `Not in the total of ${usd(total)}: ${list(left)}.` : `Nothing here is missing from the total of ${usd(total)}.`,
        )
      : null,
    timeless.length
      ? el(
          'p',
          'rule',
          `Only under All time, because the log gives them no time: ${list(timeless.map(k => KIND[k].words({}, tool)[0].toLowerCase()))}.`,
        )
      : null,
    groups.length ? el('div', 'sorts plain', ...groups.map(kind)) : null,
  )
}
