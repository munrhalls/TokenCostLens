// The website's first page: the place to open the logs, and the costs over it.
import { count } from '/count.js'
import { panel } from '/open/panel.mjs'
import { open } from '/open/pages.mjs'
import { logs } from '/open/reader.mjs'
import { load, moment } from '/open/store.mjs'
import { el } from '/page/overview/elements/dom.mjs'

const { zone } = panel(null, found => {
  count('open')
  logs.keep(found)
  open('/costs')
})
document.querySelector('#open').append(zone)

const saved = await load()
if (saved) {
  const b = el('button', 'pick', 'Open your saved costs'),
    go = document.querySelector('a.go')
  b.type = 'button'
  b.onclick = () => open('/costs')
  go.onclick = e => {
    e.preventDefault()
    open('/costs')
  }
  const at = Math.max(...['claude', 'codex'].filter(t => saved.folders[t].length).map(t => saved.at[t]))
  zone.before(el('div', 'again', b, el('p', '', `Read ${moment(at)}. To add what you used since, open your logs again:`)))
}
