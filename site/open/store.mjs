// What was read, kept in this browser until the user deletes it: one entry, and no copy of the logs themselves.
const FORMAT = 1
const store = (mode, act) =>
  new Promise((yes, no) => {
    const open = indexedDB.open('logs', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('read')
    open.onerror = () => no(open.error)
    open.onsuccess = () => {
      const t = open.result.transaction('read', mode),
        r = act(t.objectStore('read'))
      t.oncomplete = () => (open.result.close(), yes(r.result))
      t.onabort = t.onerror = () => (open.result.close(), no(t.error))
    }
  })
export const save = logs => store('readwrite', s => s.put({ ...logs, format: FORMAT }, 'all'))
export const load = () =>
  store('readonly', s => s.get('all')).then(
    l => (l?.format === FORMAT ? l : null),
    () => null,
  )
export const remove = () => store('readwrite', s => s.delete('all'))

export const moment = at => {
  const d = new Date(at),
    time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return (
    (d.toDateString() === new Date().toDateString() ? 'today' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) +
    ', ' +
    time
  )
}
