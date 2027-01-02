// "Why no quota?" answered in place: a drawing in the style of the About page, over the page it was asked on.
import { ranged } from '../../../../costs/units/amounts.mjs'
import { NEEDS } from '../../../../costs/units/quota.mjs'
import { spelled } from '../../../../costs/words.mjs'
import { openDialog } from '../../elements/dialog.mjs'
import { button, el } from '../../elements/dom.mjs'

const drawingFor =
  codex => `<svg viewBox="0 0 680 324" role="img" aria-label="The logs hold the tokens of each call. Times the list price, they give dollars for each conversation. ${codex ? 'Account usage does not tell us how much quota each conversation used.' : 'These logs don’t show a reached limit yet, so there is no quota for each conversation.'}">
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
<g text-anchor="middle" fill="#d4d4d4"><text x="117" y="136">Tokens of each call</text><text x="573" y="136">For each conversation</text><text x="117" y="302">${codex ? 'Across conversations' : 'Not in these logs yet'}</text><text x="573" y="302">Can’t be estimated yet</text></g>
</svg>`

// `pro`: only where the page can't see the plan itself. It is called when the user says they have Claude Pro.
export function showQuota(tool, pro) {
  const codex = tool === 'codex'
  const drawing = el('div', 'drawing')
  drawing.innerHTML = drawingFor(codex)
  openDialog(
    'quota',
    'Why no quota?',
    drawing,
    el(
      'p',
      '',
      codex
        ? `Codex records usage for the account. To estimate each conversation’s share, the app needs one plan and at least ${spelled(NEEDS.windows)} 5-hour windows where usage rose by ${NEEDS.rise} percentage points or more alongside priced calls. These traces don’t give that yet.`
        : 'The logs show your limit only at the moment you reach it. To estimate each conversation’s share, the app needs one 5-hour limit reached in these logs, or a Claude Pro plan. These logs don’t give that yet.',
    ),
    pro && !codex
      ? button('I have Claude Pro', () => {
          document.querySelector('dialog[open]')?.close()
          pro()
        })
      : '',
  )
}

// Dollars or quota units, in the place of "Why no quota?" for those who can choose.
export function unitSwitch(on, set) {
  const choice = (name, quota) => {
    const b = el('button', '', name)
    b.type = 'button'
    b.setAttribute('aria-pressed', String(on === quota))
    b.onclick = () => set(quota)
    return b
  }
  const box = el('span', 'units', choice('Dollars', false), choice('Quota units', true))
  box.setAttribute('role', 'group')
  box.setAttribute('aria-label', 'Unit')
  return box
}

// Stays at the bottom while quota units are on: what one is, the ranges for as long as the button is held, and the way back.
export function unitBar(leave, explain) {
  const press = button('Hold to see ranges', null),
    how = button('How it’s measured', explain),
    bar = el('div', 'unitbar', el('b', '', '1 quota unit = 1% of your 5-hour window'), press, how, button('Back to dollars', leave))
  how.ariaHasPopup = 'dialog'
  press.dataset.hold = ''
  let back = null
  const hold = () => {
    if (!back) {
      back = showRanges()
      press.setAttribute('aria-pressed', 'true')
    }
  }
  const release = () => {
    back?.()
    back = null
    press.setAttribute('aria-pressed', 'false')
  }
  release()
  press.onpointerdown = e => {
    if (e.button) return
    press.setPointerCapture(e.pointerId)
    hold()
  }
  press.onlostpointercapture = press.onblur = release
  press.oncontextmenu = e => e.preventDefault()
  press.onkeydown = e => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      hold()
    }
  }
  press.onkeyup = release
  bar.hidden = true
  document.body.append(bar)
  return bar
}

// Shows the range of every amount on the page, and returns how to go back.
function showRanges() {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT),
    changed = []
  while (walk.nextNode()) {
    const node = walk.currentNode,
      was = node.data,
      now = ranged(was)
    if (now !== was) changed.push([node, was, now])
  }
  for (const [node, , now] of changed) node.data = now
  return () => {
    for (const [node, was, now] of changed) if (node.data === now) node.data = was
  }
}
