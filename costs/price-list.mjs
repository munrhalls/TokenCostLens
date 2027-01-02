// Is a price list whole, and is it newer? The same check for the app and the website. No file access here.
const rate = v => v === null || (Number.isFinite(v) && v >= 0)
export function valid(l) {
  return (
    Number.isFinite(Date.parse(l?.checked)) &&
    Object.entries(l.models ?? {}).every(
      ([name, rows]) =>
        /^[\w.-]+$/.test(name) &&
        Array.isArray(rows) &&
        rows.length > 0 &&
        rows.every(
          (r, i) =>
            Array.isArray(r?.rates) &&
            r.rates.length === 5 &&
            r.rates.every(rate) &&
            Date.parse(r.read) > (i ? Date.parse(rows[i - 1].read) : 0),
        ),
    )
  )
}

// A plain download: it says nothing about the user or the traces. A late, odd or older answer changes nothing.
export async function newer(list, from) {
  list.fresh = false
  try {
    const r = await fetch(from, { signal: AbortSignal.timeout(1500) }),
      l = await r.json()
    if (!r.ok || !valid(l) || Object.keys(list.models).some(name => !Object.hasOwn(l.models, name))) return list
    if (Date.parse(l.checked) >= Date.parse(list.checked)) Object.assign(list, { checked: l.checked, models: l.models })
    list.fresh = true
  } catch {
    /* offline: the list there is */
  }
  return list
}
