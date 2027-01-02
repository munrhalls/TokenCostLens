// The website's price list: the one it was published with, or the newest from GitHub. In the app the server does this.
import { newer } from '/costs/price-list.mjs'
import { published } from '/costs/published.mjs'

export const list = { ...published, fresh: false }
await newer(list, 'https://raw.githubusercontent.com/munrhalls/TokenCostLens/prices/prices.json')
