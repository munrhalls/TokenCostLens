# TokenCostLens

**See where your Claude Code and Codex CLI usage went, in dollars or in quota units, and open any amount down to the prompt behind it.**

It shows Claude Code cost, Codex CLI cost, token usage and the estimated share of your 5-hour limit, read from the traces on your computer. It opens as a page in your browser, or prints in the terminal.

![The Costs page for Claude Code in dollars: the total at API list price, the split between models, and what went to cache reads, output and cache writes](docs/screenshot.png)

The same page in quota units, where 1 unit is 1% of your 5-hour window:

![The same Costs page in quota units: the total, each model and each kind of token as a share of the 5-hour window, with buttons to see the ranges and how it is measured](docs/quota.png)

The screenshots are made from invented traces.

## Start

```bash
npx tokencostlens
```

It needs Node 22 or later. It opens a page in your browser. Ctrl+C stops it.

## Costs in the terminal

One command prints a cost and exits, without a browser:

```text
$ npx tokencostlens today
Today  Dec 31. API list price, not your bill

Claude Code                     $12.40
  garden                         $8.20  █████████████
  shed                           $4.20  ███████

Codex                            $3.10
  pond                           $3.10  ████████████████████
```

(Invented amounts.)

| Command | What it prints |
|---|---|
| `npx tokencostlens last` | cost of the last answered prompt |
| `npx tokencostlens chat` | cost of the current conversation |
| `npx tokencostlens today` | Claude Code and Codex costs since midnight |
| `npx tokencostlens week` | costs since Monday |
| `npx tokencostlens month` | costs since the 1st |
| `npx tokencostlens all` | all costs in your traces |

Add `--quota` to any of them for quota units with their range instead of dollars: `npx tokencostlens today --quota`. `npx tokencostlens open` opens the page set to today.

After `npm install -g tokencostlens` the short name works too: `tcl today`, `tcl last`.

Options: `--no-open` doesn't open the browser, `--port <number>` sets the port, `--json` prints the costs and exits, `--help` lists everything.

## Questions

### How do I see today's Claude Code cost in the terminal?

Run `npx tokencostlens today`. It prints the total since midnight for Claude Code and for Codex CLI, with the projects that cost the most. `week`, `month` and `all` do the same for longer.

### What did my last prompt cost?

Run `npx tokencostlens last`. It prints the cost of the last answered prompt, its subagents included, split into output, cache writes, cache reads and input. `npx tokencostlens chat` does it for the whole conversation. Inside Claude Code, type `! npx -y tokencostlens last`.

### What did one Claude Code conversation cost?

For the current one, run `npx tokencostlens chat`. For any other, click it under Top 25 conversations, or click its project and then its column: it shows the total at API list price, its subagents included, and every call in order with the prompt behind it. **Check this number** on a call shows each token count, its price and the line in the trace.

### What did Codex CLI cost?

The Codex switch shows the total at API list price for the Codex traces on your computer, with the same lists.

### How much of my 5-hour limit did a conversation use?

Switch from **Dollars** to **Quota units** at the top right of the Costs page. Every project, conversation, prompt and call then shows its estimated share of the limit, for Claude Code and for Codex. In the terminal: `npx tokencostlens chat --quota`. [How it is estimated](#quota-units).

### Which prompt cost the most?

The Costs page lists the top 25 prompts, each with all the calls it took. Click one to see those calls.

### Where do my costs spike?

The Costs page has a Cost spikes section: the projects, conversations, prompts and calls that cost at least 5x the average of their level. Each spike opens in its conversation, with the prompt before it, the pause before it and what its cost is made of.

### What does thinking effort cost?

The Costs page splits the total by the thinking effort recorded for each call, and by model within each level.

### Is it my bill?

No. It is API list price × the recorded tokens, also for calls covered by a subscription. On a subscription, quota units show the same use as a share of your 5-hour limit.

### Does anything leave the computer?

No. The app sends nothing out. All it downloads is the public price list, and it also works without internet. A coding agent that runs `--json` or a print sends what it reads to its provider.

## Quota units

**1 quota unit = 1% of your 5-hour window.** A subscription runs out of quota, not dollars, so the Costs page can show every amount in either. Dollars are the default.

The traces hold no quota for a single call. The app works out how many units $1 used, from your own traces, and multiplies:

| | Claude Code | Codex CLI |
|---|---|---|
| **What it goes by** | The moments your traces say the 5-hour limit was reached: 100 units were used by then | The usage percentage Codex records for your account |
| **When you can choose it** | After one such moment. On Claude Pro always: below three, it uses a rate measured on another Pro account | After three 5-hour windows on one plan in which usage rose by at least 10 points |
| **Rate for an amount** | The median of the 3 moments closest in time. `claude -p` counts 1.5 times | The median of your windows |
| **Range** | ±55% | From your lowest window to your highest |

- **It is an estimate.** Hold **Hold to see ranges** to see the least and the most for every amount. **How it’s measured** works it out step by step with your own numbers.
- The ±55% was tested on one Claude Pro account. It held 11 of 12 moments the limit was reached.
- Use outside these traces, such as claude.ai or another computer, counts toward your limit but can’t be seen here.
- The weekly limit is not covered.

## For coding agents

Every command below prints and exits, asks nothing and needs no browser, key or account. `-y` skips npm's install question.

| To answer | Run |
|---|---|
| What did the last prompt cost? | `npx -y tokencostlens last` |
| What did this conversation cost? | `npx -y tokencostlens chat` |
| What did today, this week or this month cost? | `npx -y tokencostlens today`, `week` or `month` |
| How much of the 5-hour limit was that? | add `--quota` |
| The totals as data | `npx -y tokencostlens --json` |

`--json` prints one JSON object. For each tool it has the totals of all time, the incomplete parts, and the 5 biggest projects, conversations and jumps in cost, in dollars.

`--json`, `today`, `week`, `month` and `all` hold project names, but no prompt text, conversation titles or full paths. `last` shows the start of the prompt, `chat` the title. An agent that runs them sends what it reads to its provider. The same facts for agents: [llms.txt](https://tokencostlens.com/llms.txt).

## Built on a real first version

I built [the first version](https://github.com/munrhalls/TokenCostLens-Archived) on 20-27 December 2026. It taught me what the traces can and can't support, and that this decides what is viable:

- **They support dollars at list price.** The traces hold token counts for each call. Counts × published prices can be checked by anyone, down to the line.
- **They don't support an exact share of your limit.** I measured 1% of Claude Code's 5-hour limit on one model for one evening: it was worth between $0.37 and $0.73 at list price, depending on the kind of token. So quota units are an estimate, and each has a range.
- **They have gaps.** Claude Code's own total can hold costs that have no call in the trace.

So this version shows only what the traces hold, and lists the incomplete parts in a section of their own.

## It stays on your computer

![npx tokencostlens downloads the code from npm, and the public price list. On your computer the code reads your traces and passes them to a page in your browser, which adds up your costs. Nothing is sent out.](page/look/images/local.svg)

It reads the traces both tools already keep: `~/.claude/projects`, `~/.codex/sessions` and `~/.codex/archived_sessions`, Codex's conversation names in `~/.codex/session_index.jsonl`, and the name of your Claude plan in `~/.claude.json`, or the folders under `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. It writes no files and has no account and no telemetry. Links to the price pages and to GitHub go online when you click them.

## What it shows

- **Claude Code and Codex, each on its own side:** the total, split by model, by cache and output, and by thinking effort.
- **Dollars or quota units:** one switch for the whole page, `--quota` in the terminal.
- **Costs in the terminal:** the last prompt, the current conversation, today, this week, this month or all.
- **Cost spikes:** what costs at least 5x the average, on four levels: projects, conversations, prompts and calls.
- **The top 25 projects, conversations and prompts.** Each opens down to its calls.
- **Check this number,** on a call: each token count, its list price, the sum, and the raw line in the trace.
- **Incomplete traces:** what the total leaves out, and why: calls missing from the trace, calls without a public price, and damaged lines. Calls without a readable prompt are listed too, but their cost is in the total. Each opens down to its line in the trace.

## Limits

- The dollars are API list price × recorded tokens. They are not your bill.
- Quota units are an estimate with a range, for the 5-hour window only.
- Each call keeps the list price of its own time. Prices are checked daily, and a new price only counts for calls after it. Calls before 27 December 2026 use the prices of that day.
- The traces don't record the tokens of one file or tool result, or why a call cost what it did.
- Codex’s web searches are not in its total.
- Codex writes no cost total to compare with, and its prompts to subagents are encrypted.

The page **How it works** shows one call worked through, and what is and isn’t in the total.

The tests run on GitHub's Linux, Windows and macOS machines, on Node 22 and the newest LTS. The browser test runs in Chrome, Firefox and WebKit (Safari's engine), and on Windows also in Edge.

## License

[MIT](LICENSE). The font Jost is under the [SIL Open Font License](page/look/font/OFL.txt).

TokenCostLens is an independent project. It is not made or endorsed by Anthropic or OpenAI.
