// "Why no quota?" answered in place: a drawing in the style of the About page, over the page it was asked on.
import { openDialog } from './dialog.mjs'
import { button, el } from './spikes.mjs'
import { dollars, showRanges, SPREAD, WEIGHT } from './unit.mjs'

const drawingFor = codex => `<svg viewBox="0 0 680 324" role="img" aria-label="The logs hold the tokens of each call. Times the list price, they give dollars for each conversation. ${codex ? 'Account usage does not tell us how much quota each conversation used.' : 'Your account’s limit is not in the logs, so there is no quota for each conversation.'}">
<defs><marker id="quota-tip" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="4.4" markerHeight="4.4" orient="auto"><path d="M2 1l8 5-8 5" fill="none" stroke="#d4d4d4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>
<rect width="680" height="324" rx="8" fill="#000"/>
<g stroke="#d4d4d4" stroke-width="2" stroke-linejoin="round" fill="#1a1a1a"><path d="M91 26h38l14 14v48H91z"/><path d="M129 26v14h14" fill="none"/></g>
<path d="M102 50h20M102 61h30M102 72h25" stroke="#8c8c8c" stroke-width="3" stroke-linecap="round"/>
<g fill="none" stroke="#d4d4d4" stroke-width="3" stroke-linecap="round" marker-end="url(#quota-tip)"><path d="M166 57H258"/><path d="M422 57H514"/></g>
<rect x="272" y="36" width="136" height="42" rx="21" fill="#d4d4d4"/><text x="340" y="63" text-anchor="middle" font-weight="500" fill="#000">× list price</text>
<g><rect x="532" y="54" width="16" height="34" rx="3" fill="#d4d4d4"/><rect x="554" y="26" width="16" height="62" rx="3" fill="#d4d4d4"/><rect x="576" y="42" width="16" height="46" rx="3" fill="#8c8c8c"/><rect x="598" y="66" width="16" height="22" rx="3" fill="#666"/></g>
<path d="M24 162H656" stroke="#333"/>
<path transform="translate(63 184) scale(.72)" d="M34 96C12 96 0 81 0 65C0 50 12 38 28 37C32 16 50 2 73 2C97 2 116 19 118 41C136 42 148 53 148 69C148 85 136 96 118 96Z" fill="#111" stroke="#8c8c8c" stroke-width="2.8" stroke-dasharray="3 9" stroke-linecap="round"/>
<path d="M190 222H314M366 222H506" stroke="#8c8c8c" stroke-width="3" stroke-linecap="round" stroke-dasharray="6 7"/>
<path d="M328 210l24 24M352 210l-24 24" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
<path d="M541 240a32 32 0 0 1 64 0" fill="none" stroke="#8c8c8c" stroke-width="8" stroke-dasharray="5 6"/><text x="573" y="244" text-anchor="middle" font-size="22" font-weight="500" fill="#fff">?</text>
<g text-anchor="middle" font-weight="500" fill="#fff"><text x="117" y="114">Your logs</text><text x="573" y="114">Dollars</text><text x="117" y="280">${codex ? 'Account usage' : 'Your account’s limit'}</text><text x="573" y="280">Quota</text></g>
<g text-anchor="middle" fill="#d4d4d4"><text x="117" y="136">Tokens of each call</text><text x="573" y="136">For each conversation</text><text x="117" y="302">${codex ? 'Across conversations' : 'Not in the logs'}</text><text x="573" y="302">Can’t be worked out</text></g>
</svg>`

export function showQuota(tool) {
  const codex = tool === 'codex'
  const drawing = el('div', 'drawing')
  drawing.innerHTML = drawingFor(codex)
  openDialog('quota', 'Why no quota?', drawing,
    el('p', '', codex ? 'Codex can log snapshots of account limits and usage. They don’t say how much quota each conversation used. The dollar amounts here come from token counts and API list prices.' : 'The logs give token counts for each conversation. They don’t give its share of your account’s limit. Half the dollar total doesn’t necessarily mean half your quota.'))
}

// Dollars or quota units, in the place of "Why no quota?" for those who can choose.
export function unitSwitch(on, set) {
  const choice = (name, quota) => { const b = el('button', '', name); b.type = 'button'; b.setAttribute('aria-pressed', String(on === quota)); b.onclick = () => set(quota); return b }
  const box = el('span', 'units', choice('Dollars', false), choice('Quota units', true))
  box.setAttribute('role', 'group')
  box.setAttribute('aria-label', 'Unit')
  return box
}

// Stays at the bottom while quota units are on: what one is, the ranges for as long as the button is held, and the way back.
export function unitBar(leave, quota) {
  const press = button('Hold to see ranges', null), how = button('How it’s measured', () => showUnits(quota())), bar = el('div', 'unitbar', el('b', '', '1 quota unit = 1% of your 5-hour window'), press, how, button('Back to dollars', leave))
  how.ariaHasPopup = 'dialog'
  press.dataset.hold = ''
  let back = null
  const hold = () => { if (!back) { back = showRanges(); press.setAttribute('aria-pressed', 'true') } }
  const release = () => { back?.(); back = null; press.setAttribute('aria-pressed', 'false') }
  release()
  press.onpointerdown = e => { if (e.button) return; press.setPointerCapture(e.pointerId); hold() }
  press.onlostpointercapture = press.onblur = release
  press.oncontextmenu = e => e.preventDefault()
  press.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold() } }
  press.onkeyup = release
  bar.hidden = true
  document.body.append(bar)
  return bar
}

// $1 now, with its range. Then where that comes from: the last times the limit was reached.
function showUnits({ hits, at }) {
  const middle = at(Date.now()), low = middle * (1 - SPREAD), high = middle * (1 + SPREAD), x = v => 60 + 560 * v / (high * 1.12), drawing = el('div', 'drawing')
  drawing.innerHTML = `<svg viewBox="0 0 680 190" role="img" aria-label="One dollar at list price is now ${low.toFixed(2)} to ${high.toFixed(2)} quota units, ${middle.toFixed(2)} in the middle.">
<rect width="680" height="190" rx="8" fill="#000"/>
<path d="M60 118H620" stroke="#666" stroke-width="2"/><rect x="${x(low)}" y="108" width="${x(high) - x(low)}" height="20" rx="10" fill="#d4d4d4"/><circle cx="${x(middle)}" cy="118" r="8" fill="#a8431c"/>
<g text-anchor="middle" fill="#fff"><text x="340" y="42" font-size="20" font-weight="500">$1 at list price, now</text><text x="${x(low)}" y="92">${low.toFixed(2)}</text><text x="${x(middle)}" y="92" font-weight="700">${middle.toFixed(2)}</text><text x="${x(high)}" y="92">${high.toFixed(2)}</text></g>
<g text-anchor="middle" fill="#d4d4d4"><text x="${x(low)}" y="156">least</text><text x="${x(middle)}" y="156">middle, shown</text><text x="${x(high)}" y="156">most</text></g></svg>`
  const row = (tag, ...cells) => el('tr', '', ...cells.map(c => el(tag, '', c)))
  const when = t => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const own = hits.length > 0
  openDialog('quota', 'Quota units', drawing,
    el('p', '', own ? `Your traces show when you used up a 5-hour window: ${hits.length === 1 ? 'once' : hits.length + ' times'} so far. What you had spent in it by then is 100 units. Each amount uses the ${hits.length < 3 ? 'hits' : '3 hits'} closest to it in time, because the limits change.`
      : 'Your traces show fewer than 3 used-up 5-hour windows, so this comes from the usage meter of another Claude Pro account, 23 to 31 December 2026.'),
    own ? el('table', '', row('th', 'Limit reached', 'Spent in that window', '$1 of chat was'), ...hits.slice(-5).reverse().map(h => row('td', when(h.time), dollars(h.cost), h.per.toFixed(2) + ' units'))) : null,
    el('p', '', `A dollar of claude -p counts ${WEIGHT.print} times: it used more quota in the measurements. The range is ±${Math.round(SPREAD * 100)}%. On one Pro account it held 11 of 12 limit hits and 95% of 97 meter readings. Use outside Claude Code’s traces, such as claude.ai, counts toward the limit but can’t be seen here.`))
}
