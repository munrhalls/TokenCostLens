# TokenCostLens

**See where your Claude Code and Codex CLI token dollars went, and open any amount down to the prompt behind it.**

It shows Claude Code cost, Codex CLI cost and token usage, read from the traces on your computer.

![The Costs page for Claude Code: the total at API list price, the split between models, and what went to cache re-writes, output, cache reads and cache writes](docs/screenshot.png)

The screenshot is made from invented traces.

## Start

```bash
npx tokencostlens
```

It needs Node 22 or later. It opens a page in your browser. Ctrl+C stops it.

Or print the costs in the terminal. After `npm install -g tokencostlens`, `tcl` is the short name:

| Command | What it does |
|---|---|
| `tcl` | opens your costs in the browser |
| `tcl open` | the same, set to today |
| `tcl last` | cost of the last answered prompt |
| `tcl chat` | cost of the current conversation |
| `tcl today`, `week`, `month`, `all` | costs since midnight, since Monday, since the 1st, or all of them |

Add `--quota` to any print for quota units with their range instead of dollars: `tcl today --quota`.

Options: `--no-open` doesn't open the browser, `--port <number>` sets the port, `--json` prints the costs and exits, `--help` lists everything.

## Questions

### What did one Claude Code conversation cost?

Click it under Top 25 conversations, or click its project and then its column: it shows the total at API list price, its subagents included, and every call in order with the prompt behind it. **Check this number** on a call shows each token count, its price and the line in the trace.

### What did Codex CLI cost?

The Codex switch shows the total at API list price for the Codex traces on your computer, with the same lists.

### Which prompt cost the most?

The Costs page lists the top 25 prompts, each with all the calls it took. Click one to see those calls.

### Where do my costs spike?

The Costs page has a Cost spikes section: the projects, conversations, prompts and calls that cost at least 5x the average of their level. Each spike opens in its conversation, with the prompt before it, the pause before it and what its cost is made of.

### What does thinking effort cost?

The Costs page splits the total by the thinking effort recorded for each call, and by model within each level.

### Is it my bill?

No. It is API list price × the recorded tokens, also for calls covered by a subscription.

### Does anything leave the computer?

No. The app sends nothing out. All it downloads is the public price list, and it also works without internet. A coding agent that runs `--json` sends what it reads to its provider.

## For coding agents

`npx tokencostlens --json` prints one JSON object and exits, without a server or browser. For each tool it has the totals, the incomplete parts, and the 5 biggest projects, conversations and jumps in cost. `--help` lists the options.

It holds project names, but no prompt text, conversation titles or full paths. An agent that runs it sends what it reads to its provider.

## Built on a real first version

I built [the first version](https://github.com/munrhalls/TokenCostLens-Archived) on 20-27 December 2026. It taught me what the traces can and can't support, and that this decides what is viable:

- **They support dollars at list price.** The traces hold token counts for each call. Counts × published prices can be checked by anyone, down to the line.
- **They don't support a share of your limit.** I measured 1% of Claude Code's 5-hour limit on one model for one evening: it was worth between $0.37 and $0.73 at list price, depending on the kind of token. A percentage for one conversation would have been a guess.
- **They have gaps.** Claude Code's own total can hold costs that have no call in the trace.

So this version shows only what the traces hold, and lists the incomplete parts in a section of their own.

## It stays on your computer

![npx tokencostlens downloads the code from npm, and the public price list. On your computer the code reads your traces and passes them to a page in your browser, which adds up your costs. Nothing is sent out.](page/local.svg)

It reads the traces both tools already keep: `~/.claude/projects`, `~/.codex/sessions` and `~/.codex/archived_sessions`, Codex's conversation names in `~/.codex/session_index.jsonl`, and the name of your Claude plan in `~/.claude.json`, or the folders under `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. It writes no files and has no account and no telemetry. Links to the price pages and to GitHub go online when you click them.

## What it shows

- **Claude Code and Codex, each on its own side:** the total, split by model, by cache and output, and by thinking effort.
- **Cost spikes:** what costs at least 5x the average, on four levels: projects, conversations, prompts and calls.
- **The top 25 projects, conversations and prompts.** Each opens down to its calls.
- **Check this number,** on a call: each token count, its list price, the sum, and the raw line in the trace.
- **Incomplete traces:** what the total leaves out, and why: calls missing from the trace, calls without a public price, and damaged lines. Calls without a readable prompt are listed too, but their cost is in the total. Each opens down to its line in the trace.

## Limits

- The dollars are API list price × recorded tokens. They are not your bill.
- Each call keeps the list price of its own time. Prices are checked daily, and a new price only counts for calls after it. Calls before 27 December 2026 use the prices of that day.
- The traces don't record the tokens of one file or tool result, or why a call cost what it did.
- Codex’s web searches are not in its total.
- Codex writes no cost total to compare with, and its prompts to subagents are encrypted.

The page **How it works** shows one call worked through, and what is and isn’t in the total.

The tests run on GitHub's Linux, Windows and macOS machines, on Node 22 and the newest LTS. The browser test runs in Chrome, Firefox and WebKit (Safari's engine), and on Windows also in Edge.

## License

[MIT](LICENSE). The font Jost is under the [SIL Open Font License](page/OFL.txt).

TokenCostLens is an independent project. It is not made or endorsed by Anthropic or OpenAI.
