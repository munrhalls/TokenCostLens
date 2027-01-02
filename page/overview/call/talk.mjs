// One conversation or one project, opened in place: its columns, and what the chosen one was.
import { usd } from '../../../costs/units/amounts.mjs'
import { sumOf } from './check.mjs'
import { dearest, kindsOf, levelOf, PARTS, TIMES } from '../../../costs/overview/spikes-data.mjs'
import { kindName } from '../../../costs/kinds.mjs'
import { many, n, TOOLS } from '../../../costs/words.mjs'
import { anatomy, columns, inside, podium, room, txt } from '../elements/columns.mjs'
import { button, el, facts, head, titled } from '../elements/dom.mjs'
import { bring } from '../elements/smooth.mjs'
import { lineOf } from '../../traces.mjs'
import { resultOf, resultSum } from './result.mjs'
import { whyOf } from '../../../costs/overview/why.mjs'
import { causes, terms } from '../elements/terms.mjs'
import { isCut, wholePrompt } from '../../../read/lines.mjs'

const BY = { you: 'Your prompt', agent: 'Prompt from an agent', tool: 'Automatic message', none: 'Prompt' }
const chartTitle = (title, note) => el('div', 'chart-title', el('h3', '', title), el('p', '', note))

// The header of a conversation or project, and under it what its whole cost is made of, biggest first.
function headOf(what, name, sub, calls, tool, close) {
  const box = head(what, name, sub, close),
    parts = kindsOf(calls)
      .map((v, i) => [v, kindName(PARTS[i], tool)])
      .filter(([v]) => v >= 0.005)
      .sort((a, b) => b[0] - a[0])
  if (parts.length) box.append(el('p', 'made-of', parts.map(([v, k]) => `${k} ${usd(v)}`).join(' · ')))
  return box
}

// The whole text of each prompt, with its line breaks. The app holds the first 4,000 characters; the rest is read from the trace.
function wholeOf(list) {
  const box = el('div', 'check prompts')
  let asked = false
  box.fill = () => {
    if (asked) return
    asked = true
    box.append(
      ...list.map(([title, { text, file, line }]) => {
        const size = el('p'),
          body = el('pre'),
          show = s => {
            size.textContent = many(s.length, 'character')
            body.textContent = s
          }
        body.tabIndex = 0
        if (!isCut(text)) show(text)
        else {
          size.textContent = 'Reading the log'
          lineOf(file, line)
            .then(({ ok, text }) => {
              if (!ok) throw Error()
              show(wholePrompt(text))
            })
            .catch(() => {
              size.textContent = 'Only the start: the rest can’t be read from the log now.'
              body.textContent = text
            })
        }
        return el('div', '', el('h4', '', title), size, body)
      }),
    )
  }
  return box
}

// One conversation as columns, one per call. The open call's surroundings are told below, in the order they happened.
export function talkView(data, tool, start, close) {
  const { talk } = start,
    { calls } = talk,
    line = data.line.Calls,
    hue = TOOLS[tool].color,
    spikes = calls.filter(c => c.cost >= line)
  let at = start
  const chart = columns(
    calls.map(c => [c.cost, c.index]),
    line,
    {
      W: room(82),
      H: 120,
      bg: '#f5f5f5',
      hue,
      at: start.index,
      top: podium(calls, line),
      pick: i => go(calls[i]),
      label: `${many(calls.length, 'call')} in order, ${many(spikes.length, 'spike')}`,
      foot: (step, H, W) => {
        const own = at.prompt.calls,
          a = own[0].index * step,
          b = (own.at(-1).index + 1) * step,
          s = `This prompt: ${many(own.length, 'call')}, ${usd(at.prompt.cost)}`
        return (
          `<path d="M${a + 0.5} ${H + 6} v6 H${Math.max(a + 2, b - 1)} v-6" fill="none" stroke="${hue}" stroke-width="1.5"/>` +
          txt(inside((a + b) / 2, s, W), H + 34, s, 'middle')
        )
      },
    },
  )
  const prior = () => spikes.findLast(c => c.index < at.index),
    after = () => spikes.find(c => c.index > at.index)
  const back = button('Previous spike', () => go(prior())),
    next = button('Next spike', () => go(after())),
    where = el('span'),
    told = el('div'),
    asked = el('div', 'asked')
  const [name, meaning] = titled(
    '',
    [
      ['Call spike', `A call that costs at least ${TIMES}x the average call: ${usd(line)} or more.`],
      ['What causes it', causes(levelOf(data, 'calls'))],
      ...terms(tool),
    ],
    'h3',
  )
  name.append(el('div', 'nav', where, back, next))
  function go(call) {
    at = call
    chart.redraw(at.index)
    back.hidden = next.hidden = !spikes.some(c => c !== at)
    back.disabled = !prior()
    next.disabled = !after()
    name.firstChild.textContent = `Call ${n(at.number)}, ${usd(at.cost)}`
    where.textContent = spikes.includes(at) ? `Spike ${spikes.indexOf(at) + 1} of ${spikes.length}` : 'Not a spike'
    const { prompt } = at,
      later = prompt.index > 0,
      why = whyOf(at, tool),
      top = talk.prompts.every(p => p.cost <= prompt.cost)
    // The prompt of the open call, ahead of any single call.
    asked.replaceChildren(
      el('h3', '', BY[prompt.by] + (top ? ', the most expensive one' : '')),
      el('p', 'text', prompt.text || 'No text in the log'),
      el('p', '', `${many(prompt.calls.length, 'call')} · ${usd(prompt.cost)} of ${usd(talk.cost)}`),
    )
    // The answer first. Then who asked for it, and what the call did.
    const list = facts([
      [
        'Why',
        el(
          'div',
          'why',
          el('b', '', why.text + '.'),
          el('span', '', ` ${why.result ? 'About ' : ''}${usd(why.cost)} of ${usd(at.cost)}.`),
          why.biggest ? el('div', '', `The biggest single result: ${why.biggest}, about ${usd(why.result.cost)}.`) : null,
          why.result ? resultOf(why.result, at.raw.file, tool, !!why.biggest) : null,
        ),
      ],
      ...(later ? [['First prompt', talk.first.text || 'No text in the log']] : []),
      ...(at.did ? [['What it did', at.did]] : []),
    ])
    list.append(el('dt', '', 'Cost anatomy'), el('dd', '', anatomy(at.kinds, tool)))
    const sum = sumOf(at.raw, tool)
    if (why.result) sum.append(...resultSum(why.result, tool))
    // This call's prompt first: it is the one the button names.
    const texts = [...(later ? [[BY[prompt.by], prompt]] : []), ['First prompt of the conversation', talk.first]]
      .filter(([, p]) => p.asked?.text)
      .map(([title, p]) => [title, p.asked])
    // Only when the page shows less than the whole text.
    const cutHere = [talk.first, prompt].some(p => (p.asked?.text ?? '').replace(/\s+/g, ' ').trim() !== p.text)
    // Each opens right under the buttons, so one open part closes the other.
    const parts = [['Check this number', sum], ...(cutHere ? [['Full prompt', wholeOf(texts)]] : [])].map(([name, box]) => ({
      box,
      b: button(name, () => {
        const open = box.hidden
        for (const p of parts) {
          p.box.hidden = !(open && p.box === box)
          p.b.ariaExpanded = String(!p.box.hidden)
        }
        if (open) {
          box.fill?.()
          bring(box, 'nearest')
        }
      }),
    }))
    for (const p of parts) {
      p.box.hidden = true
      p.b.ariaExpanded = 'false'
    }
    list.append(el('dt', '', ''), el('dd', '', ...parts.flatMap(p => [p.b, ' ']), ...parts.map(p => p.box)))
    told.replaceChildren(list)
  }
  go(start)
  const held = spikes.reduce((t, c) => t + c.cost, 0)
  const box = el(
    'div',
    'talk',
    headOf('Conversation', talk.title, `${talk.where} · ${many(calls.length, 'call')} · ${usd(talk.cost)}`, calls, tool, close),
    asked,
    chartTitle(
      spikes.length ? `${many(spikes.length, 'call spike')}, ${usd(held)}` : 'No call spikes',
      `Each column is one call, oldest first. Click any to see what it was. Dashed line: ${TIMES}x the average, ${usd(line)}.`,
    ),
    chart,
    el('div', 'one', name, meaning, told),
  )
  box.drop = () => {}
  return box
}

// One project as columns, one per conversation. A conversation spike opens as above.
export function projectView(data, tool, project, close) {
  const box = el('div', 'talk'),
    line = data.line.Conversations,
    { talks } = project,
    dark = talks.filter(t => t.cost >= line).length
  let open = null
  const shut = () => {
    open?.remove()
    open = null
  }
  const chart = columns(
    talks.map((t, i) => [t.cost, i]),
    line,
    {
      W: room(82),
      H: 180,
      bg: '#f5f5f5',
      hue: TOOLS[tool].color,
      top: podium(talks, line),
      label: `${many(talks.length, 'conversation')} in order`,
      pick: i => {
        shut()
        chart.redraw(i)
        open = talkView(data, tool, dearest(talks[i]), () => {
          shut()
          chart.redraw(null)
        })
        box.after(open)
        bring(open, 'nearest')
      },
    },
  )
  box.append(
    headOf('Project', project.name, `${project.where} · ${usd(project.cost)}`, project.calls, tool, close),
    chartTitle(
      dark
        ? `${many(dark, 'conversation spike')}, ${usd(talks.reduce((t, x) => t + (x.cost >= line ? x.cost : 0), 0))}`
        : 'No conversation spikes',
      `Each column is one conversation, oldest first. Click any to open it. Dashed line: ${TIMES}x the average, ${usd(line)}.`,
    ),
    chart,
  )
  box.classList.add('project')
  box.drop = shut
  return box
}

// What a row opens: the conversation of a call, or a project. Either view has `drop`, which takes away what it opened itself.
export const openView = (data, tool, { call, project }, close) =>
  call ? talkView(data, tool, call, close) : projectView(data, tool, project, close)
