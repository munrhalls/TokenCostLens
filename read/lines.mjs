// What the readers of both tools share: the lines of a trace, and the text, times and counts in them. No file access here.

const CUT = ' … (cut here, the raw line holds the full text)'
export const cut = (s, n = 4000) => (s.length <= n ? s : s.slice(0, n) + CUT)
export const isCut = s => s.endsWith(CUT)
export const blocks = c => (Array.isArray(c) ? c.filter(b => b && typeof b === 'object') : [])
export function textOf(content) {
  if (typeof content === 'string') return content
  const all = blocks(content),
    text = all
      .filter(b => b.type === 'text' || b.type === 'input_text')
      .map(b => String(b.text ?? ''))
      .join(' ')
      .trim()
  return text || (all.some(b => /image/.test(b.type)) ? '[An image without text]' : '')
}
// What was typed, without the tags Claude Code puts around it.
export function typed(s) {
  const command = s.match(/<command-name>(.*?)<\/command-name>/s)
  if (command) s = (command[1] + ' ' + (s.match(/<command-args>(.*?)<\/command-args>/s)?.[1] ?? '')).trim()
  return s.replace(/<\/?pasted_content[^>]*>/g, '').trim()
}
// Where the text of a prompt stands in an entry of each tool.
export const claudePrompt = message => typed(textOf(message.content))
export const codexPrompt = payload => textOf(payload.item?.content ?? payload.content).trim()
// The whole prompt on one line of a trace of either tool, for the prompts that `cut` made shorter.
export function wholePrompt(raw) {
  const { message, payload } = JSON.parse(raw)
  return message ? claudePrompt(message) : codexPrompt(payload)
}
export const sizeOf = c => (typeof c === 'string' ? c.length : blocks(c).reduce((n, b) => n + String(b.text ?? '').length, 0))
// Something whose size can't be told from its characters. The name of a tool that was looked up adds next to nothing.
export const isMixed = c => blocks(c).some(b => typeof b.text !== 'string' && b.type !== 'tool_reference')
// What a tool was asked for: a short name for people, and the whole path, command or input.
export function useOf(tool, input) {
  const has = k => typeof input?.[k] === 'string' && input[k],
    whole =
      has('file_path') ||
      has('command') ||
      has('cmd') ||
      has('url') ||
      has('query') ||
      has('pattern') ||
      (typeof input === 'string' ? input : ''),
    name = tool.split('__').pop()
  // Codex runs commands from a line of code: the command in it says more than the code around it.
  const inner = whole.match(/\bcmd\s*:\s*([`"'])([^]*?)\1/)?.[2]
  const short = inner
    ? inner
    : has('file_path')
      ? whole.split(/[\\/]/).pop()
      : has('description') || whole.replace(/^\s*cd \S+\s*(&&|;)\s*/, '') || name
  return { file: !!has('file_path'), short: oneLine(short).slice(0, 80), whole: whole.slice(0, 2000) }
}
// Where a long output was saved, for the call that reads that file later. Its name is made up, the command behind it is not.
export const savedTo = s => s.slice(0, 2000).match(/(?:saved to|written to): (\S+\.\w+)/)?.[1]
// The whole text of one tool result, from its line in a trace of either tool.
export function resultText(raw, id) {
  const { message, payload } = JSON.parse(raw),
    content = !message ? payload.output : (blocks(message.content).find(b => b.tool_use_id === id)?.content ?? message.content)
  return typeof content === 'string'
    ? content
    : blocks(content)
        .map(b => b.text ?? '')
        .join('\n')
}
export const oneLine = s => s.replace(/\s+/g, ' ').slice(0, 110)
export const timeOf = d => Date.parse(d.timestamp) || null
export function count(v) {
  if (!Number.isSafeInteger(v) || v < 0) throw Error('The token counts on this line can’t be read')
  return v
}
// The three biggest tool results and every other event recorded between two calls. `resultSize`: the characters of all the results,
// null when one of several holds something of unknown size. `images`: how many are images of a known size, and their tokens.
const weight = b => b.size / 2.3 + (b.image ?? 0) // about 2.3 characters per token, only to put them in order
export function between(list) {
  const all = list.filter(b => b.size != null),
    images = all.filter(b => b.image)
  return {
    resultCount: all.length,
    resultSize: all.length > 1 && all.some(b => b.mixed) ? null : all.reduce((t, b) => t + b.size, 0),
    images: { count: images.length, tokens: images.reduce((t, b) => t + b.image, 0) },
    events: list.filter(b => b.size == null),
    results: [...all]
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, 3)
      // Only the biggest one is shown, so only it keeps all that was asked for.
      .map(({ use, ...b }, i) => (i ? b : { ...b, use })),
  }
}

// Gives every line to `read`. A line that can't be read is listed with its reason and changes nothing else.
export function eachLine(text, damaged, read) {
  for (let from = 0, line = 1; from < text.length; line++) {
    let end = text.indexOf('\n', from)
    if (end < 0) end = text.length
    const raw = text.slice(from, end)
    from = end + 1
    if (!raw.trim()) continue
    let d
    try {
      d = JSON.parse(raw)
    } catch {
      damaged.push({ line, reason: 'This line is cut off or broken' })
      continue
    }
    if (!d || typeof d !== 'object' || Array.isArray(d)) {
      damaged.push({ line, reason: 'This line is not a log entry' })
      continue
    }
    try {
      read(d, line)
    } catch (e) {
      damaged.push({ line, reason: e instanceof TypeError ? 'This line has an unknown form' : e.message })
    }
  }
}

// The record of a log that could not be read at all: it may hold any cost. `time`: when the log was last written to.
export const unreadable = ({ tool, file, time }, why) => ({
  tool,
  file,
  title: '',
  cwd: '',
  start: null,
  end: null,
  calls: [],
  prompts: [],
  own: null,
  damaged: [{ line: 1, reason: 'This file can’t be read: ' + why, unread: true, time }],
})

// The conversation names in Codex's session_index.jsonl, by id. The last line for an id is its current name.
export function codexNames(text) {
  const names = new Map()
  for (const line of text.split('\n'))
    try {
      const { id, thread_name: name } = JSON.parse(line)
      if (id && typeof name === 'string') names.set(id, name.trim())
    } catch {
      /* an empty or damaged line */
    }
  return names
}
