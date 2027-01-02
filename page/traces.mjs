// What both pages ask the app for: all traces, and one line of a trace.

// The app sends one line of JSON per trace, newest first. `progress` gets what has been read so far after every piece;
// `late` says that it already takes more than 3 seconds. Gives the records with the last message: the folders, the plan and how long Claude Code keeps its logs.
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
  return { records, folders: end.folders, plan: end.plan, usage: end.usage, kept: end.kept }
}

export { newestTool } from './newest.mjs'

// The text of one line. Not `ok`: the app refused, and the text says why.
export async function lineOf(file, line) {
  const r = await fetch('/line?' + new URLSearchParams({ file, line }))
  return { ok: r.ok, text: await r.text() }
}

// What both pages say about logs that could not be read. `act` follows their number in a headline.
export const UNREAD = {
  act: '',
  what: 'The app could not read them. Reload the page to try again',
  meaning: 'The app may not be allowed to open such a log, or it is too big. Nothing in it is in the total. Reload the page to try again.',
}

// Only on the website: how to add a folder, say the plan and read again. The app finds both by itself.
export const website = null
