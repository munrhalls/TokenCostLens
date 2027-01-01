# Contributing

## Report a wrong number

[Open an issue](https://github.com/munrhalls/TokenCostLens/issues/new) with:

- the amount you see and the amount you expected
- the table under **Check this number** for one such call
- your system, and the versions of Node, TokenCostLens and Claude Code or Codex

**Don't attach a trace.** It holds your prompts and code, and issues are public. Check a screenshot for project names and file paths too.

## Run it from source

It needs Node 22 or later. There is no build step.

```bash
git clone https://github.com/munrhalls/TokenCostLens.git
cd TokenCostLens
npm start
```

## Test a change

```bash
npm ci
npx playwright install chrome firefox webkit
npm run format
npm test
```

[`tests/CLAUDE.md`](tests/CLAUDE.md) says which folder to run for which change. [How it is built](docs/ARCHITECTURE.md) says where things are.

Three rules for a pull request:

1. Tests use invented traces only, never real ones.
2. Expected amounts are worked out by hand or in the test, never copied from the app.
3. Prices and cost totals belong in `costs/`, so the page and the terminal share them.
