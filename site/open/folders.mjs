// Finds the traces in what the user chose or dropped. Both kinds of browser objects become one simple folder:
// { name, dirs(), files(), child(name) }. Only the folders with traces are walked, whatever was chosen around them.

const settle = async (list, make) => (await Promise.allSettled(list.map(make))).filter(r => r.status === 'fulfilled').map(r => r.value)

export const fromEntry = d => {
  const all = async () => {
    const reader = d.createReader(),
      out = []
    for (;;) {
      const some = await new Promise((yes, no) => reader.readEntries(yes, no))
      if (!some.length) return out
      out.push(...some)
    }
  }
  return {
    name: d.name,
    dirs: async () => (await all()).filter(e => e.isDirectory).map(fromEntry),
    files: async () =>
      (await all()).filter(e => e.isFile).map(f => ({ name: f.name, open: () => new Promise((yes, no) => f.file(yes, no)) })),
    child: name =>
      new Promise(yes =>
        d.getDirectory(
          name,
          {},
          e => yes(fromEntry(e)),
          () => yes(null),
        ),
      ),
  }
}

// Once a chosen file changes, Chrome never lets the page read it again. A conversation in use changes every few seconds,
// so the logs written in the last hour are copied at once, while they are still as they were chosen.
const IN_USE = 3600e3
const copied = file => {
  if (!file.name.endsWith('.jsonl') || Date.now() - file.lastModified > IN_USE) return file
  const { name, lastModified } = file
  return file.arrayBuffer().then(
    bytes => new File([bytes], name, { lastModified }),
    () => file,
  )
}

// What <input webkitdirectory> gives: a flat list of files with their paths.
export const fromFiles = files => {
  const make = name => ({ name, kids: new Map(), own: [] }),
    root = make('')
  for (const file of files) {
    const parts = (file.webkitRelativePath || file.name).split('/'),
      name = parts.pop()
    let at = root
    for (const p of parts) {
      if (!at.kids.has(p)) at.kids.set(p, make(p))
      at = at.kids.get(p)
    }
    const now = copied(file)
    at.own.push({ name, open: async () => now })
  }
  const dir = d => ({
    name: d.name,
    dirs: async () => [...d.kids.values()].map(dir),
    files: async () => d.own,
    child: async name => (d.kids.has(name) ? dir(d.kids.get(name)) : null),
  })
  return [...root.kids.values()].map(dir)
}

// Claude Code names a project's folder after its path: -home-ann-garden, C--Users-ann-garden. Codex has a folder per year.
const PROJECT = /^(-|[A-Za-z]--)/,
  YEAR = /^20\d\d$/
const some = async (d, test) => !!d && (await d.dirs()).some(k => test.test(k.name))

// The traces at or right under this folder: the home folder, .claude, projects, one project, .codex or sessions.
export async function locate(root) {
  const found = []
  const claude = async d => {
    const projects = await d?.child('projects')
    if (await some(projects, PROJECT)) found.push({ tool: 'claude', dir: projects, path: '~/.claude/projects' })
  }
  const codex = async d => {
    if (!d) return
    const names = (await d.files()).find(f => f.name === 'session_index.jsonl'),
      sessions = await d.child('sessions'),
      archived = await d.child('archived_sessions')
    if (await some(sessions, YEAR)) found.push({ tool: 'codex', dir: sessions, path: '~/.codex/sessions', names })
    if (archived && (found.some(f => f.tool === 'codex') || root.name === '.codex'))
      found.push({ tool: 'codex', dir: archived, path: '~/.codex/archived_sessions', names })
  }
  if (PROJECT.test(root.name)) return [{ tool: 'claude', dir: root, path: '~/.claude/projects/' + root.name }]
  await claude(root)
  await codex(root)
  await claude(await root.child('.claude'))
  await codex(await root.child('.codex'))
  if (!found.length && (await some(root, PROJECT))) found.push({ tool: 'claude', dir: root, path: '~/.claude/projects' })
  if (!found.length && (await some(root, YEAR))) found.push({ tool: 'codex', dir: root, path: '~/.codex/' + root.name })
  return found
}

// Every trace under a place, with its time, so that the newest can be read first.
export async function traces({ tool, dir, path, names }) {
  const titles = new Map()
  if (names)
    for (const line of (await (await names.open()).text()).split('\n'))
      try {
        const { id, thread_name: name } = JSON.parse(line)
        if (id && typeof name === 'string') titles.set(id, name.trim())
      } catch {
        /* an empty or damaged line */
      }
  const walk = async (d, at) => {
    const [files, dirs] = await Promise.all([d.files(), d.dirs()]),
      own = await settle(
        files.filter(f => f.name.endsWith('.jsonl')),
        async f => {
          const blob = await f.open(),
            { size, lastModified: time } = blob
          return {
            file: at + '/' + f.name,
            tool,
            blob,
            open: f.open,
            size,
            time,
            name: tool === 'codex' ? titles.get(f.name.slice(-42, -6)) : undefined,
          }
        },
      )
    return [...own, ...(await settle(dirs, k => walk(k, at + '/' + k.name))).flat()]
  }
  return walk(dir, path)
}
