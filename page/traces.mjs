// What both pages ask the app for: all traces, and one line of a trace.

// The app sends one line of JSON per trace, newest first. `progress` gets what has been read so far after every piece;
// `late` says that it already takes more than 3 seconds. Gives the records with the last message: the folders and the plan.
export async function readAll(progress) {
  const reader = (await fetch('/traces')).body.pipeThrough(new TextDecoderStream()).getReader(),
    begin = performance.now(),
    records = []
  let files = 0,
    tail = '',
    end = null
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const lines = (tail + value).split('\n')
    tail = lines.pop()
    for (const line of lines) {
      const r = JSON.parse(line)
      if (r.done) end = r
      else if ('files' in r) files = r.files
      else records.push(r)
    }
    progress({ records, files, late: !end && performance.now() - begin > 3000 })
  }
  if (!end) throw Error('stopped early')
  return { records, folders: end.folders, plan: end.plan }
}

// The tool that was used last.
export function newestTool(records) {
  const last = tool => records.reduce((t, r) => (r.tool === tool && r.end > t ? r.end : t), 0)
  return last('codex') > last('claude') ? 'codex' : 'claude'
}

// The text of one line. Not `ok`: the app refused, and the text says why.
export async function lineOf(file, line) {
  const r = await fetch('/line?' + new URLSearchParams({ file, line }))
  return { ok: r.ok, text: await r.text() }
}
