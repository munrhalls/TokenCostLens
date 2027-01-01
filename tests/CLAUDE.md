# Tests

`npm test` runs all (about 25 s, almost all of it `browser`). One file: `node --test tests/costs.test.mjs`.

| Changed | Run | It protects |
|---|---|---|
| `costs/costs.mjs`, a price, `json.mjs` | `costs` | tokens x list price, every total = its parts, no call twice, damaged lines listed |
| `prices.json`, `costs/prices.mjs`, `.github/read-prices.mjs` | `prices`, `costs` | a new price never changes an earlier call; an odd price page changes nothing |
| `read/read-claude.mjs` | `claude-prompts`, `claude-page` | which lines are prompts; every Claude Code amount on the page |
| `read/read-codex.mjs` | `codex`, `effort`, `costs`, `browser` | Codex's own forms; effort per turn; every Codex amount down to its call |
| `server.mjs`, `start.mjs`, `json.mjs`, `costs/prices.mjs` | `claude-app` | only this computer can open the app; `--json` and its privacy; an unreadable or half-read log, or old prices, never look fine |
| `print.mjs`, `start.mjs` | `print` | each print's amounts, which prompt is the last answered one, copied calls, no titles in the period prints |
| `read/read-claude.mjs`, a price, or a new version of Claude Code | `npm run check-logs` | the app against Claude Code's own totals, on your own logs. Prints counts only; not on GitHub |
| `costs/spikes-data.mjs` | `spikes` | which items are spikes, what stands beside them |
| `page/overview/time.mjs`, the slice in `costs/data.mjs` | `time` | parts of the time add up to the whole; a call keeps its number and prompt; clicks on the strip |
| `page/`, `server.mjs` | `claude-page`, `spikes-page`, `browser` | amounts as shown, clicks, nothing sent out |

- Expected amounts are typed in by hand or summed in the test, never taken from the app's own sums.
- Prices come from the official pages, with the date read. A new Claude model needs a line in `CLAUDE` in `costs.test.mjs`.
- Claude Code and Codex tests change apart: work on one tool leaves the other's tests alone.
- `invent.mjs` invents random traces, `app.mjs` starts the app and Chrome. Reuse them. Never put real traces here: the repo is public.
- A failing random test prints a seed and the smallest example: that is a real bug, not a flaky test.
- Before adding a test, plant the bug it is for. If a test already fails, don't add one.
