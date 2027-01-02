// Most of a big log is pictures, written as base64 inside its lines. No cost needs them, and turning them into text takes the longest.
// So they are cut out of the bytes first. Lines, their numbers and everything else in them stay.
const LONG = 20000, // only lines this long are searched
  QUOTE = 34,
  NEWLINE = 10,
  BACKSLASH = 92
// In JSON these bytes can only be a key with the start of its text: inside a text every quote has a backslash before it.
const KEYS = ['"data":"', '"base64":"'].map(k => [...k].map(c => c.charCodeAt(0)))
const opens = (bytes, quote) => KEYS.some(k => quote >= k.length - 1 && k.every((c, i) => bytes[quote - k.length + 1 + i] === c))

export function slim(bytes) {
  let kept = 0,
    from = 0 // what is kept moves to the front, in the same memory
  const keep = to => {
    if (kept !== from) bytes.copyWithin(kept, from, to)
    kept += to - from
  }
  for (let at = 0; at < bytes.length;) {
    let end = bytes.indexOf(NEWLINE, at)
    if (end < 0) end = bytes.length
    if (end - at > LONG)
      for (let quote = bytes.indexOf(QUOTE, at); quote >= 0 && quote < end;) {
        const next = bytes.indexOf(QUOTE, quote + 1)
        if (next < 0 || next >= end) break
        if (next - quote > LONG && bytes[next - 1] !== BACKSLASH && opens(bytes, quote)) {
          keep(quote + 1)
          from = next
        }
        quote = next
      }
    at = end + 1
  }
  keep(bytes.length)
  return new TextDecoder().decode(bytes.subarray(0, kept))
}
