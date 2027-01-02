// The one thing a browser can't do without the user: open the folder with the logs. Drop it or choose it.
// Chrome refuses its newer folder functions (showDirectoryPicker, getAsFileSystemHandle) for ~/.claude and ~/.codex, so this uses the older ones.
import { fromEntry, fromFiles, locate } from '/open/folders.mjs'
import { el } from '/page/overview/elements/dom.mjs'

// Only the folder with the logs: next to it are files with logins, which this page should never get.
const TOOLS = { claude: ['Claude Code', '.claude', 'projects'], codex: ['Codex', '.codex', 'sessions'] }
const os = /Win/.test(navigator.platform) ? 'win' : /Mac/.test(navigator.platform) ? 'mac' : 'linux'
// The dot: Linux's dialog completes a path while it is pasted, and every project of Claude Code starts with "-", so it would open "projects/-".
const pathOf = tool =>
  [os === 'win' ? '%USERPROFILE%' : '~', ...TOOLS[tool].slice(1), ...(os === 'linux' ? ['.'] : [])].join(os === 'win' ? '\\' : '/')
const key = k => el('kbd', '', k)
const PASTE = {
  win: () => ['click the address bar, press ', key('Ctrl V'), ', ', key('Enter'), ', then Select Folder.'],
  mac: () => ['press ', key('⌘ ⇧ G'), ', ', key('⌘ V'), ', ', key('Enter'), ', then Open.'],
  linux: () => ['press ', key('Ctrl L'), ', ', key('Ctrl V'), ', ', key('Enter'), '.'],
}

const locateAll = async roots => (await Promise.all(roots.map(r => locate(r).catch(() => [])))).flat()

// The box itself, for the page or for a window over it. `take` gets the places found. `tool`: only this one is asked for.
export function panel(tool, take) {
  const zone = el('div', 'open'),
    said = el('p', 'said'),
    wanted = tool ? TOOLS[tool][1] : '.claude or .codex'
  said.role = 'status'
  const look = async (roots, name) => {
    said.textContent = 'Looking for your logs…'
    const found = await locateAll(roots)
    said.textContent = found.length ? '' : `No Claude Code or Codex logs in “${name}”. Choose the folder ${wanted}.`
    if (found.length) take(found)
  }

  const input = el('input')
  Object.assign(input, { type: 'file', webkitdirectory: true, hidden: true })
  input.onchange = () => {
    const roots = fromFiles(input.files)
    if (roots.length) look(roots, roots[0].name)
    else said.textContent = 'This folder is empty.'
  }
  input.addEventListener('cancel', () => (said.textContent = 'Nothing was opened. When the browser asks about uploading, press Upload.'))
  const pick = id => {
    const b = el('button', 'pick', 'Open ' + TOOLS[id][0])
    b.type = 'button'
    b.onclick = () => {
      navigator.clipboard?.writeText(pathOf(id)).catch(() => {})
      input.value = ''
      input.click()
    }
    return b
  }

  // The whole window takes the drop, so nobody has to aim. Both folders can come in one go.
  let depth = 0
  const over = on => zone.toggleAttribute('data-drag', on),
    behind = () => !zone.closest('dialog') && document.querySelector('dialog.add')
  const drags = {
    dragenter: e => {
      e.preventDefault()
      if (!behind() && !depth++) over(true)
    },
    dragleave: () => {
      if (!behind() && !--depth) over(false)
    },
    dragover: e => e.preventDefault(),
    drop: e => {
      e.preventDefault()
      if (behind()) return
      depth = 0
      over(false)
      const dirs = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(d => d?.isDirectory)
      if (dirs.length) look(dirs.map(fromEntry), dirs[0].name)
      else said.textContent = `That is not a folder. Drop the folder ${wanted}.`
      zone.scrollIntoView({ block: 'nearest' })
    },
  }
  for (const [type, f] of Object.entries(drags)) addEventListener(type, f)

  zone.append(
    el('div', 'picks', ...(tool ? [pick(tool)] : [pick('claude'), pick('codex')])),
    el('p', '', 'The folder’s path is copied for you. In the window that opens, ', ...PASTE[os]()),
    el('p', 'or', `Or drop ${tool ? TOOLS[tool][1] : '.claude and .codex'} here.`),
    said,
    el(
      'p',
      'safe',
      'The browser will ask about uploading. Press Upload: your logs never leave this computer. The results are saved in this browser until you delete them.',
    ),
    input,
  )
  return {
    zone,
    end: () => {
      for (const [type, f] of Object.entries(drags)) removeEventListener(type, f)
    },
  }
}

// The same box in a window over the page. Gives the places found, or null when it was closed.
export const ask = tool =>
  new Promise(done => {
    const box = el('dialog', 'add'),
      later = el('button', 'later', 'Close')
    const { zone, end } = panel(tool, found => finish(found))
    const finish = found => {
      end()
      box.remove()
      done(found)
    }
    later.type = 'button'
    later.onclick = () => finish(null)
    box.oncancel = () => finish(null)
    box.append(el('h2', '', tool ? `Add ${TOOLS[tool][0]}` : 'Open your logs again'), zone, later)
    document.body.append(box)
    box.showModal()
  })
