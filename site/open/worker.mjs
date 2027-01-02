// Reads the traces it is given with the app's own readers.
import { readClaude } from '/read/read-claude.mjs'
import { readCodex } from '/read/read-codex.mjs'
import { slim } from '/open/slim.mjs'

onmessage = async ({ data: { blob, file, tool, name } }) => {
  try {
    const record = (tool === 'claude' ? readClaude : readCodex)(slim(new Uint8Array(await blob.arrayBuffer())), file)
    if (name) record.title = name
    postMessage({ file, record })
  } catch (e) {
    postMessage({ file, failed: e.name + ': ' + e.message })
  }
}
