// A window over the page. Close, Escape or a click beside it closes it, and it leaves the way it came.
import { el } from './dom.mjs'

export function openDialog(kind, title, ...inside) {
  const close = el('button', 'pill', 'Close'),
    name = el('h2', '', title),
    box = el('dialog', 'window ' + kind, el('div', 'inner', el('div', 'top-line', name, close), ...inside))
  const leave = () => {
    box.classList.add('leaving')
    setTimeout(
      () => {
        box.close()
        box.remove()
      },
      matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180,
    )
  }
  name.id = 'window-title'
  box.setAttribute('aria-labelledby', name.id)
  close.type = 'button'
  close.onclick = leave
  // Only a click beside it lands on the dialog itself.
  box.onclick = e => {
    if (e.target === box) leave()
  }
  box.oncancel = e => {
    e.preventDefault()
    leave()
  }
  document.body.append(box)
  box.showModal()
}
