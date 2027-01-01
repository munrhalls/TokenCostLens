// The price list with its history: prices.json, one line per model, one row per price it has had.
// A row counts from the moment it was read. The first row also counts for every earlier call.
// Rows are only ever added, so a new price never changes the cost of an earlier call.
import fs from 'node:fs'

// .github/workflows/prices.yml reads both official pages once a day and keeps the newest list here.
const NEWEST = process.env.TOKENCOSTLENS_PRICES ?? 'https://raw.githubusercontent.com/munrhalls/TokenCostLens/prices/prices.json'

// The list that came with the app, until refresh() gets a newer one. `fresh`: the last refresh worked.
// In the browser this module is one line that the server writes: the list as it is now.
export const list = { ...JSON.parse(fs.readFileSync(new URL('../prices.json', import.meta.url), 'utf8')), fresh: false }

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
export async function refresh(from = NEWEST) {
  list.fresh = false
  try {
    const r = await fetch(from, { signal: AbortSignal.timeout(1500) }),
      l = await r.json()
    if (!r.ok || !valid(l) || Object.keys(list.models).some(name => !Object.hasOwn(l.models, name))) return list
    if (Date.parse(l.checked) >= Date.parse(list.checked)) Object.assign(list, { checked: l.checked, models: l.models })
    list.fresh = true
  } catch {
    /* offline: the list the app has */
  }
  return list
}
