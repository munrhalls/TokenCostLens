# TokenCostLens

[![npm version](https://img.shields.io/npm/v/tokencostlens)](https://www.npmjs.com/package/tokencostlens)
[![Tests](https://github.com/munrhalls/TokenCostLens/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/munrhalls/TokenCostLens/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/npm/l/tokencostlens)](LICENSE)

**Claude Code and Codex usage and cost tracker. See where your usage went, in dollars or as a share of your 5-hour limit, and open any amount down to the prompt behind it.**

```bash
npx tokencostlens
```

It opens a page in your browser. It needs Node 22 or later, no account and no setup. Ctrl+C stops it. Your logs stay on your computer.

Without installing: open [tokencostlens.com](https://tokencostlens.com/) on a computer and choose your `.claude` or `.codex` folder. Your browser reads it, uploads none of it, and keeps what it read until you delete it there.

The address is http://127.0.0.1:4777 every time, or a free port if that one is taken. In the terminal, one key prints `today`, `week`, `month`, `last` or `compare`, `i` turns the [live line](#live-while-you-work) on or off after a `y`, and `q` quits.

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/munrhalls/TokenCostLens/main/docs/screenshot-phone.png">
  <img src="docs/screenshot.png" alt="The Costs page for Claude Code: the total at API list price, the split between models, what went to cache reads, output and cache writes, and the cost of each thinking effort">
</picture>

[Watch the 46-second movie](https://tokencostlens.com/) · [Terminal](#in-the-terminal) · [Live](#live-while-you-work) · [Check a number](#check-any-number) · [5-hour limit](#share-of-your-5-hour-limit) · [Privacy](#it-stays-on-your-computer) · [ccusage or TokenCostLens?](https://tokencostlens.com/ccusage-or-tokencostlens) · [How it is built](docs/ARCHITECTURE.md)

All pictures and amounts here are made from invented conversations.

## What it answers

| Your question | On the page | In the terminal |
|---|---|---|
| What did my last prompt cost? | | `npx tokencostlens last` |
| What did this conversation cost? | **Top 25 conversations** | `npx tokencostlens chat` |
| What did today, this week or this month cost? | The time button: today, the last 7 days, or the days you pick | `npx tokencostlens today`, `week`, `month` |
| Am I spending more than yesterday, last week or last month, and on what? | **Compare** | `npx tokencostlens compare`, then `compare today`, `week` or `month` |
| What did my current 5-hour window or week cost, and on what? | **5-hour limit** and **Week limit** under **Cost over time**: click a column | |
| How much of my 5-hour limit was that? | Switch to **Quota units** | add `--quota` |
| Which project or prompt cost the most? | **Top 25** lists | |
| Which model, cache or thinking effort took the most? | The charts at the top | |
| Where do my costs spike, and what caused it? | **Cost spikes** | |

Claude Code and Codex each have their own side, with the same views.

**Compare** puts today, this week and this month next to the same stretch before, in total and per prompt:

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/munrhalls/TokenCostLens/main/docs/simple-phone.png">
  <img src="docs/simple.png" alt="The Compare page: today against yesterday, this week against last week and this month against December, each up to the same point, with how much more the total and the cost per prompt are, and what today is made of">
</picture>

**Cost spikes** finds the few things that cost at least 5x the average. Each one opens in its conversation, with its prompt. A call also says [why it cost that much](#check-any-number).

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/munrhalls/TokenCostLens/main/docs/spikes-phone.png">
  <img src="docs/spikes.png" alt="Cost spikes: 2 of 77 conversations cost 30% of the total. The same total is split on four levels, projects, conversations, prompts and calls, with the biggest spikes next to each. A call says why: after 1h 37min without a call, the stored copy of the conversation had expired">
</picture>

## In the terminal

These commands print and exit, without a browser:

```text
$ npx tokencostlens today
Today $15.50  Dec 31. API list price, not your bill

Claude Code                     $12.40
  garden                         $8.20  █████████████
  shed                           $4.20  ███████

Codex                            $3.10
  pond                           $3.10  ████████████████████
```

| Command | Cost of |
|---|---|
| `npx tokencostlens last` | the last answered prompt, its subagents included |
| `npx tokencostlens chat` | the current conversation |
| `npx tokencostlens today` | everything since midnight |
| `npx tokencostlens week` | everything since Monday |
| `npx tokencostlens month` | everything since the 1st |
| `npx tokencostlens all` | everything in your logs |
| `npx tokencostlens compare` | today, this week and this month, each next to the one before up to the same point, with the cost per prompt |
| `npx tokencostlens compare week` | what that cost is made of, now and before: models, thinking effort, cache and output, and when. Also `compare today` and `compare month` |

`--quota` prints quota units instead of dollars, except for `compare`, `--json` prints data, and `--help` lists the rest. After `npm install -g tokencostlens` the short name works too: `tcl today`. Inside Claude Code, type `! npx -y tokencostlens last`.

## Live, while you work

```text
context ████░░░░░░ 41%   5h ████░░░░░░ 42% · 1h 30m   week ██░░░░░░░░ 18% · 3d 3h
today $12.40   ▲ last prompt $3.10, 6x your average
```

Two quiet lines under the input of Claude Code and Codex. `▲` shows only for a prompt that cost at least 5x your average of the last 7 days, in red from 10x, also while it is still running.

```bash
npx tokencostlens line on
```

It shows at once in Claude Code, and in Codex from its next start. `npx tokencostlens line off` takes it out and leaves your settings as they were. A status line you already had in Claude Code stays, above this one (not on Windows: there nothing is changed). The limits are the ones Claude Code and Codex give for your plan. The amounts are those of `tcl today` and `tcl last`, measured again every 10 seconds or later. It uses no tokens. It needs 20 prompts in the last 7 days before it can say what is usual.

## Check any number

Both tools keep a log of every call on your computer. A cost is the tokens in that log × the public API price. Click a call, then **Check this number**, to see the whole sum and the line it came from:

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/munrhalls/TokenCostLens/main/docs/check-phone.png">
  <img src="docs/check.png" alt="One call worked out: 163,867 tokens read from cache at $0.20 per million, 5,066 written at $8.00, 5 of input at $4.00 and 14,200 of output at $20.00 add up to $0.357321, with a link to Anthropic’s price list">
</picture>

- **It is not your bill.** On a subscription, it is what the same tokens would cost at API list price.
- **Each call keeps the price of its own time.** Prices are checked daily. Calls before 27 December 2026 use the prices of that day.
- **Gaps are shown, not hidden.** Calls missing from a log, calls without a public price and damaged lines are not in the total. **Incomplete logs** lists each one with its reason.
- **Each expensive call says why.** A long answer, an expired cache, a file it read. The logs don’t count the tokens of a single file or tool result, so that cost is worked out from how much the conversation grew, and shown as a range.
- **One thing the logs can’t give:** Codex’s own cost total to compare with. Codex’s web searches are not in its total.

[How it works](https://tokencostlens.com/how) goes through one call step by step.

## Share of your 5-hour limit

A subscription runs out of quota, not dollars. Switch the page to quota units, where **1 unit = 1% of your 5-hour window**. Hold a button to see every amount as a range:

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/munrhalls/TokenCostLens/main/docs/quota-phone.png">
  <img src="docs/quota.png" alt="The Costs page in quota units while “Hold to see ranges” is pressed: the total is 22.3–76.8 units, and each model and each kind of token has its own range">
</picture>

**It is an estimate with a range.** The logs hold no quota for a single call, so the app works out from them how many units $1 used:

| | Claude Code | Codex CLI |
|---|---|---|
| **What it goes by** | The moments your logs say the 5-hour limit was reached: 100 units were used by then | The usage percentage Codex records for your account |
| **When you can choose it** | After one such moment. On Claude Pro always: below three, it uses a rate measured on another Pro account | After three 5-hour windows on one plan in which usage rose by at least 10 points |
| **Rate for an amount** | The median of the 3 moments closest in time. `claude -p` counts 1.5 times | The median of your windows |
| **Range** | ±55% | From your lowest window to your highest |

The ±55% was tested on one Claude Pro account, where it held 11 of the 12 moments the limit was reached. Use outside these logs, such as claude.ai or another computer, can’t be seen. Quota units don’t cover the weekly limit: **Week limit** under **Cost over time** shows what that week cost, and the [live line](#live-while-you-work) how full it is. **How it’s measured** on the page works it out with your own numbers. An example, step by step: [What used up my Claude Code 5-hour limit?](https://tokencostlens.com/claude-code-5-hour-limit)

## It stays on your computer

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/munrhalls/TokenCostLens/main/docs/local-phone.svg">
  <img src="page/look/images/local.svg" alt="npx tokencostlens downloads the code from npm, and the public price list. On your computer the code reads your logs and passes them to a page in your browser, which adds up your costs. Nothing is sent out.">
</picture>

No account, no telemetry, and it writes no files. Your browser remembers only how you left the page: the tool, the unit and the time.

The one exception is the [live line](#live-while-you-work), if you turn it on. It adds itself to the settings of Claude Code and Codex, and keeps a copy of the app, amounts, conversation ids and the price list in `~/.tokencostlens`.

All the app downloads is the public price list. Without internet it uses the list it came with.

While the app runs, other programs and users on this computer can open its page too. Ctrl+C in the terminal stops it.

<details>
<summary>Every file it reads</summary>

| File or folder | For |
|---|---|
| `~/.claude/projects` | Claude Code logs |
| `~/.codex/sessions`, `~/.codex/archived_sessions` | Codex logs |
| `~/.codex/session_index.jsonl` | Codex conversation names |
| `~/.claude.json` | only the name of your Claude plan, for quota units, and your usage limits: how much is used and when they reset |
| `~/.claude/settings.json` | after how many days Claude Code deletes its logs, 30 if it doesn’t say: **Compare** leaves out a time that may have lost some |
| `~/.claude/settings.json`, `~/.codex/config.toml` | the rest only for `line on` and `line off`: to add the live line and take it out |

If `CLAUDE_CONFIG_DIR` or `CODEX_HOME` is set, it reads there instead.

</details>

## For coding agents

Every command in the terminal table asks nothing and needs no browser, key or account. Add `-y` to skip npm’s install question: `npx -y tokencostlens today`. `npx -y tokencostlens --json` prints one JSON object: for each tool the totals of all time, the incomplete parts, and the 5 biggest projects, conversations and jumps in cost, in dollars.

An agent sends what it reads to its provider. What each command shows:

- `compare`: only amounts
- `today`, `week`, `month`, `all`, `--json`: project names, but no prompts, titles or full paths
- `last`: the project name and the start of the prompt
- `chat`: the project name and the conversation’s title, which can be the start of its first prompt

The same facts for agents: [llms.txt](https://tokencostlens.com/llms.txt).

## More

- [How it is built](docs/ARCHITECTURE.md): the path of a number, the design decisions and what the tests protect
- [Contributing](CONTRIBUTING.md): report a wrong number, run it from source
- [Releases](https://github.com/munrhalls/TokenCostLens/releases): what changed

[MIT license](LICENSE). The font Jost is under the [SIL Open Font License](page/look/font/OFL.txt). TokenCostLens is an independent project, not made or endorsed by Anthropic or OpenAI.
