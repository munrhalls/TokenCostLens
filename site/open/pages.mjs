// The opened logs live in this page's memory. The app's pages open over it in a frame, so nothing has to be read twice.
// The address and Back work as between pages. A reload shows the page in the address, from what was saved.
const HERE = location.pathname,
  title = document.title,
  APP = /^\/(costs|simple|page\/\w+(\.html)?)$/
const pathOf = href => new URL(href, location).pathname
let frame = null

function close() {
  frame?.remove()
  frame = null
  document.title = title
  document.documentElement.toggleAttribute('data-over', false)
}
function show(href) {
  close()
  frame = document.createElement('iframe')
  frame.className = 'over'
  frame.title = 'TokenCostLens'
  frame.src = href
  frame.onload = () => {
    const inside = frame.contentWindow
    const follows = () => {
      document.title = inside.document.title
      const at = inside.location.pathname + inside.location.hash
      history.replaceState({ ...history.state, over: at }, '', at)
    }
    follows()
    inside.addEventListener('hashchange', follows)
    inside.document.addEventListener('click', follow, true)
    inside.focus()
  }
  document.body.append(frame)
  document.documentElement.toggleAttribute('data-over', true)
}
export function open(href) {
  history.pushState({ ...history.state, over: href }, '', href)
  show(href)
}
function follow(e) {
  const a = e.target.closest?.('a[href]')
  if (!a || a.target || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return
  const to = new URL(a.href),
    inside = a.ownerDocument !== document
  if (to.origin !== location.origin) return
  if (to.pathname === HERE) {
    if (!inside) return // the page's own links
    e.preventDefault()
    close()
    history.pushState({ ...history.state, over: null }, '', HERE + location.search)
    if (to.hash) location.hash = to.hash
  } else if (APP.test(to.pathname)) {
    if (inside) return // from one page in the frame to the next
    e.preventDefault()
    e.stopImmediatePropagation() // the page would follow it a second time, for its own movement
    open(to.pathname + to.hash)
  } else if (inside) {
    e.preventDefault()
    location.href = to.href
  }
}
document.addEventListener('click', follow, true)
addEventListener('popstate', () => {
  const over = history.state?.over
  if (over && pathOf(over) !== HERE) {
    if (!frame) show(over)
  } else if (location.pathname !== HERE)
    location.reload() // after a reload the browser still counts this as one page
  else close()
})
