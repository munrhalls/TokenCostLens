// Reads one trace at a time with the app's own readers.
import { readClaude } from '/read/read-claude.mjs'
import { readCodex } from '/read/read-codex.mjs'

onmessage = async ({ data: { blob, file, tool, name } }) => {
  try {
    const record = (tool === 'claude' ? readClaude : readCodex)(await blob.text(), file)
    if (name) record.title = name
    postMessage({ record })
  } catch (e) {
    postMessage({ failed: e.name + ': ' + e.message })
  }
}
