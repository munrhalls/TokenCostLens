// One transition for every click, made by the browser (View Transitions). Nothing is animated by hand:
// a part that is there before and after slides, a new part unrolls, a removed one fades. See clean.css.
// Where the browser can't, or the person asked for less motion, the page changes at once.
const page = () => document.querySelector('#app')
const able = () => document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches
let active = false,
  waiting = [],
  wish = null,
  last = 0,
  settled = () => {}

// Text that is still being read belongs to the same change.
export const hold = promise => {
  if (active) waiting.push(promise)
}
// Brings what was opened into view. In a transition it moves no more than needed, and as part of the same movement.
export const bring = (first, block, to = first, behavior = 'smooth') => {
  if (active) wish = [first, to]
  else first.scrollIntoView({ block, behavior })
}
// Ends the change at this exact place on the page, whatever it opened.
export const place = y => {
  wish = y
}

// Every section has a name of its own, the same after the page is drawn again. So do the neighbours of what was clicked.
const CARDS = {
  head: '.intro, .band',
  levels: '.bar-top',
  strip: '.top > .strip, .details > .strip',
  chart: '.top .pies > div, .effort',
  time: '.timeline',
  spikes: '.spikes',
  list: '.list',
  part: '.details > section',
  open: '.details > .slot > .talk',
}
const ids = new WeakMap()
// The rows of Cost over time are drawn again after every choice, but slide like the others.
const PARTS = { days: '.timeline > .strip', peak: '.timeline > .peak' }
let count = 0,
  named = [],
  before = new Set()
function clear() {
  for (const e of named) e.style.viewTransitionName = e.style.viewTransitionClass = ''
  named = []
}
// `after`: what was there before the click grows on a solid ground, what is new has none, so it can unroll.
function name(around, after = false) {
  clear()
  const known = before,
    now = new Set()
  const near = e => {
    const r = e.getBoundingClientRect()
    return r.height && r.bottom > -innerHeight && r.top < 2 * innerHeight
  }
  const give = (e, id, kind) => {
    e.style.viewTransitionName = id
    e.style.viewTransitionClass = after && known.has(id) ? kind : 'loose'
    now.add(id)
    named.push(e)
  }
  const bar = document.querySelector('.timebar')
  if (!bar.hidden) give(bar, 'timebar', 'card')
  for (const [kind, where] of Object.entries(CARDS))
    [...page().querySelectorAll(where)].forEach((e, i) => {
      if (near(e)) give(e, `${kind}-${i}`, kind === 'levels' ? 'piece' : 'card')
    })
  for (const [kind, where] of Object.entries(PARTS))
    [...page().querySelectorAll(where)].forEach((e, i) => {
      if (near(e)) give(e, `${kind}-${i}`, 'piece')
    })
  for (const parent of around)
    if (parent.isConnected)
      for (const e of parent.children) {
        if (around.includes(e) || named.includes(e) || !near(e)) continue
        if (!ids.has(e)) ids.set(e, `at-${++count}`)
        give(e, ids.get(e), 'piece')
      }
  before = now
}
// From what was clicked up to its section. Not where a click draws the whole section again.
function surroundings(clicked) {
  if (!clicked || clicked.closest('.strip, .timeline, .intro, .timebar, .appbar, .bar-top, .spikes a')) return []
  const card = [...page().querySelectorAll(Object.values(CARDS).join())].find(e => e.contains(clicked)),
    up = []
  for (let e = clicked.parentElement; card && e; e = e.parentElement) {
    up.push(e)
    if (e === card) return up
  }
  return []
}

export function smooth(change, clicked = null) {
  if (active) return change()
  const top = e => e.getBoundingClientRect().top,
    timeline = () => page().querySelector('.timeline')
  const y = clicked && top(clicked),
    over = timeline()?.matches(':hover') ? top(timeline()) : null
  const run = async around => {
    active = true
    try {
      change()
      if (waiting.length) await Promise.race([Promise.allSettled(waiting), new Promise(r => setTimeout(r, 600))])
      // What was clicked never moves up from under the pointer. What it opened is then scrolled into view, if it doesn't fit.
      const by = clicked?.isConnected ? Math.min(0, top(clicked) - y) : over !== null && timeline() ? top(timeline()) - over : 0
      scrollBy({ top: by, behavior: 'instant' })
      if (typeof wish === 'number') scrollTo({ top: wish, behavior: 'instant' })
      else if (wish?.[0].isConnected) {
        const head = page().querySelector('.bar-top') ? 156 : 108,
          room = top(wish[0]) - head,
          hidden = wish[1].getBoundingClientRect().bottom + 16 - innerHeight
        scrollBy({ top: room < 0 ? room : Math.max(0, Math.min(hidden, room)), behavior: 'instant' })
      }
      settled()
      if (around) name(around, true)
    } finally {
      active = false
      waiting = []
      wish = null
    }
  }
  if (!able() || window.event?.type === 'keydown') return run()
  const around = surroundings(clicked),
    turn = ++last
  name(around)
  const move = document.startViewTransition(() => run(around))
  move.ready.catch(() => {}) // a newer click took over
  move.finished.finally(() => {
    if (turn === last) clear()
  })
}

// Every click on the page goes through here: it is held for a moment, then done inside the transition.
export function smoothClicks(after) {
  settled = after
  let passing = false
  document.addEventListener(
    'click',
    e => {
      if (passing || !able() || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      const on = e.target.closest('button, a, [role=button], svg.click')
      if (!on || on.closest('dialog, [aria-haspopup=dialog], [data-hold]')) return
      if (on.matches('a[href]') && on.href.split('#')[0] !== location.href.split('#')[0]) return
      e.preventDefault()
      e.stopImmediatePropagation()
      smooth(() => {
        const from = location.hash,
          moved = new Promise(r => addEventListener('hashchange', r, { once: true }))
        passing = true
        const own = on.dispatchEvent(new MouseEvent('click', e))
        passing = false
        if (own && on.matches('a[href]') && on.hash !== from) hold(moved)
      }, on)
    },
    true,
  )
}
