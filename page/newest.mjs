// The tool that was used last.
export function newestTool(records) {
  const last = tool => records.reduce((t, r) => (r.tool === tool && r.end > t ? r.end : t), 0)
  return last('codex') > last('claude') ? 'codex' : 'claude'
}
