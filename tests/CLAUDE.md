# Tests

The folders are those of the app: changed `costs/`, run `tests/costs/`. `tools/` holds helpers, no tests.
`npm test` runs all (on GitHub 41–45 s on Linux and 83–109 s on Windows, most of it `page/browser`).

```bash
# one folder
node --test --import ./tests/tools/no-internet.mjs "tests/costs/**/*.test.mjs"
# all of Codex
node --test --import ./tests/tools/no-internet.mjs "tests/**/codex.test.mjs"
```

The import keeps the prices at those in the code. Without it the tests load today's list, and a price test in `app/` fails.

| Changed | Run | It protects |
|---|---|---|
| `read/` | `read/`; for Codex also `costs/` | which lines are prompts; Codex's own forms; damaged lines listed |
| `costs/`, a price, `.github/read-prices.mjs` | `costs/` | tokens x list price; every total = its parts; no call twice; a new price never changes an earlier call; effort, spikes, quota units and time; a day, week or month compared with the same stretch before |
| `page/` | `page/`, `costs/units/quota` | amounts as shown, clicks, nothing sent out |
| `site/open/`, `build-site.mjs` | `site/` | a folder opened on the website gives the right amounts, is kept until deleted, and nothing is sent out |
| `server.mjs`, `start.mjs`, `terminal/`, `read/traces.mjs`, `costs/prices.mjs` | `app/` | only this computer can open the app; `--json` and its privacy; each print's amounts, `tcl compare` next to the period before; an unreadable or half-read log, or old prices, never look fine |
| `read/read-claude.mjs`, `read/read-codex.mjs`, a price, or a new version of either tool | `npm run check-logs` | the app against both tools' own totals, on your own logs. Prints counts only; not on GitHub |

- Expected amounts are typed in by hand or summed in the test, never taken from the app's own sums.
- Prices come from the official pages, with the date read. A new Claude model needs a line in `CLAUDE` in `costs/costs.test.mjs`.
- Claude Code and Codex tests change apart: work on one tool leaves the other's tests alone.
- `tools/invent.mjs` invents random traces, `tools/app.mjs` starts the app and Chrome. Reuse them. Never put real traces here: the repo is public.
- A failing random test prints a seed and the smallest example: that is a real bug, not a flaky test.
- Before adding a test, plant the bug it is for. If a test already fails, don't add one.
