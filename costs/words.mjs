// What every part of the app shares: the two tools (`who`: the one that reads and writes), the token counts of a call, and how a number is written. Imports nothing.
export const TOOLS = {
  claude: { name: 'Claude Code', who: 'Claude', color: '#a8431c' },
  codex: { name: 'Codex', who: 'Codex', color: '#222a5e' },
}

// The token counts of a call, in the order of KINDS in costs.mjs: their names in the trace, and on the page.
export const FIELD = {
  claude: ['cache_read_input_tokens', 'ephemeral_5m_input_tokens', 'ephemeral_1h_input_tokens', 'input_tokens', 'output_tokens'],
  codex: ['cached_input_tokens', 'cache_write_input_tokens', '', 'input_tokens', 'output_tokens'],
}
export const ROW = {
  claude: ['Cache read', 'Cache write, 5min', 'Cache write, 1h', 'Input', 'Output'],
  codex: ['Cache read', 'Cache write', '', 'Input', 'Output'],
}

export const n = v => v.toLocaleString('en-US')
export const many = (v, word) => `${n(v)} ${word}${v === 1 ? '' : 's'}`
export const spelled = v => ['zero', 'one', 'two', 'three', 'four', 'five'][v] ?? String(v)
// A price per million tokens: cents, or more decimals when it has them.
export const rate = v => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-9 ? v.toFixed(2) : String(+v.toFixed(5)))
export const median = l => {
  const s = [...l].sort((a, b) => a - b),
    i = s.length >> 1
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2
}

// The last part of a path, of either system. Nothing for an empty path or '/'.
export const lastPart = path => path.split(/[\\/]/).filter(Boolean).pop()
// The name of a project: its folder, or the path itself when that has no last part, such as '/'.
export const folderName = (cwd, none = 'No folder in the trace') => (cwd ? (lastPart(cwd) ?? cwd) : none)
