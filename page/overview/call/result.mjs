// What a call read, when that is why it cost so much: its first lines, where it is, and how sure the cost is.
import { usd } from '../../../costs/units/amounts.mjs'
import { many, n } from '../../../costs/words.mjs'
import { resultText } from '../../../read/lines.mjs'
import { lineOf } from '../../traces.mjs'
import { el } from '../elements/dom.mjs'

const LINES = 6

// Opened in place, under the reason.
export function resultOf(r, file, tool, biggest) {
  const who = tool === 'codex' ? 'Codex' : 'Claude',
    at = tokens => usd((r.cost * tokens) / r.tokens),
    [low, high] = [at(r.low), at(r.high)]
  const box = el('details', 'result', el('summary', '', biggest ? 'See the biggest' : 'See what it read')),
    body = el('pre', '', r.text ? 'Reading the trace' : 'It holds no text to show, such as an image.'),
    where = el('a', '', r.use.whole || r.use.short),
    rest = el('small')
  box.append(
    body,
    el('p', '', where, rest),
    el(
      'p',
      '',
      el('b', '', low === high ? `${low}, within a cent` : `Between ${low} and ${high}`),
      '. Check this number shows how it’s worked out.',
    ),
  )
  // A page can't open a file of the computer, so the link opens what was read, as the trace keeps it.
  box.addEventListener(
    'toggle',
    () => {
      if (r.text)
        lineOf(file, r.line)
          .then(({ ok, text }) => {
            if (!ok) throw Error()
            const whole = resultText(text, r.id),
              lines = whole.split('\n')
            body.textContent = lines
              .slice(0, LINES)
              .map(s => s.slice(0, 200))
              .join('\n')
            where.href = URL.createObjectURL(new Blob([whole], { type: 'text/plain;charset=utf-8' }))
            where.target = '_blank'
            rest.textContent =
              lines.length > LINES
                ? `The first ${LINES} of ${n(lines.length)} lines. Click to see all that ${who} got.`
                : `Click to see it in a new tab.`
          })
          .catch(() => {
            body.textContent = 'Its text can’t be read from the trace now.'
          })
    },
    { once: true },
  )
  return box
}

// For "Check this number": how many tokens of the call were this one thing.
export function resultSum(r, tool) {
  const row = (k, v) => el('tr', '', el('td', '', k), el('td', '', v)),
    at = tokens => usd((r.cost * tokens) / r.tokens)
  return [
    el('h4', 'line', 'What it read'),
    el('p', '', 'The trace counts the tokens of whole calls, not of one file or result. But it shows how much the conversation grew.'),
    el(
      'table',
      '',
      row('Grew since the call before', n(r.added + r.wrote)),
      row(`${tool === 'codex' ? 'Codex' : 'Claude'}’s own answer in between`, '− ' + n(r.wrote)),
      r.several ? row(`All ${n(r.count)} results it read`, n(r.added)) : null,
      r.several && r.images.count
        ? row(`Of that, ${many(r.images.count, 'image')}, at width x height / 750`, n(Math.round(r.images.tokens)))
        : null,
      row(
        r.several ? (r.image ? 'The biggest, by the size of the image' : 'The biggest, by its share of the text') : 'The result',
        `about ${n(Math.round(r.tokens))} tokens, ${usd(r.cost)}`,
      ),
    ),
    el(
      'p',
      '',
      `It can be between ${at(r.low)} and ${at(r.high)}: ` +
        (r.several
          ? 'text of the same length can take more or fewer tokens.'
          : `${tool === 'codex' ? 'Codex' : 'Claude Code'} can add a little text of its own.`) +
        ' That range held in about 9 of 10 cases, tested on one person’s traces. Later calls read it again from the cache; that is not counted here.',
    ),
  ]
}
