// The website's first page: the place to open the logs, and the costs over it.
import { count } from '/count.js'
import { panel } from '/open/panel.mjs'
import { open } from '/open/pages.mjs'
import { logs } from '/open/reader.mjs'
import { load, moment } from '/open/store.mjs'
import { el } from '/page/overview/elements/dom.mjs'

// The main button opens the logs, or the costs once there are any: saved before, or read since this page opened.
const ready = () => {
  const go = document.querySelector('a.go')
  go.textContent = 'See where it went'
  go.onclick = e => {
    e.preventDefault()
    open('/costs')
  }
}
const { zone } = panel(null, found => {
  count('open')
  logs.keep(found)
  ready()
  open('/costs')
})
document.querySelector('#open').append(zone)

const saved = await load()
if (saved) {
  const b = el('button', 'pick', 'Open your saved costs')
  b.type = 'button'
  b.onclick = () => open('/costs')
  ready()
  const at = Math.max(...['claude', 'codex'].filter(t => saved.folders[t].length).map(t => saved.at[t]))
  zone.before(el('div', 'again', b, el('p', '', `Read ${moment(at)}. To add what you used since, open your logs again:`)))
}
