// The price list with its history: prices.json, one line per model, one row per price it has had.
// A row counts from the moment it was read. The first row also counts for every earlier call.
// Rows are only ever added, so a new price never changes the cost of an earlier call.
import fs from 'node:fs'
import { newer, valid } from './price-list.mjs'

// .github/workflows/prices.yml reads both official pages once a day and keeps the newest list here.
const NEWEST = process.env.TOKENCOSTLENS_PRICES ?? 'https://raw.githubusercontent.com/munrhalls/TokenCostLens/prices/prices.json'

// The list that came with the app, until refresh() gets a newer one. `fresh`: the last refresh worked.
// In the browser this module is one line that the server writes: the list as it is now.
export const list = { ...JSON.parse(fs.readFileSync(new URL('../prices.json', import.meta.url), 'utf8')), fresh: false }

export { valid }
export const refresh = (from = NEWEST) => newer(list, from)
