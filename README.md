# TokenCostLens

**See where your Claude Code and Codex CLI token dollars went, and open any amount down to the prompt behind it.**

It shows Claude Code cost, Codex CLI cost and token usage, read from the traces on your computer.

![The Costs screen for Claude Code: the total at API list price, then the top projects, conversations and jumps in cost, each with a bar in greys for the kinds of tokens](docs/screenshot.png)

The screenshot is made from invented traces.

## Start

```bash
npx tokencostlens
```

It needs Node 22 or later. It opens a page in your browser. Ctrl+C stops it.

Options: `--no-open` doesn't open the browser, `--port <number>` sets the port, `--json` prints the costs and exits, `--help` lists them.

## Questions

### What did one Claude Code conversation cost?

Open the Claude Code tab, then a project, then the conversation: it shows its total at API list price and every call in order. Costs that don't open to a prompt are left out of that total and listed under Incomplete traces.

### What did Codex CLI cost?

The Codex tab shows the total at API list price for the Codex traces on your computer, and opens it by project, conversation and call.

### Which prompt cost the most?

Costs are counted per call. In a conversation the calls are listed most expensive first, each by the prompt before them.

### Where do my costs spike?

The Costs page has a Cost spikes section: the projects, conversations, prompts and calls that cost at least 5x the average of their level. Each spike opens in its conversation, with the prompt before it, the pause before it and what its cost is made of.

### Is it my bill?

No. It is API list price × the recorded tokens, also for calls covered by a subscription.

### Does anything leave the computer?

The app sends nothing out. A coding agent that runs `--json` sends what it reads to its provider.

## For coding agents

`npx tokencostlens --json` prints one JSON object and exits, without a server or browser. For each tool it has the totals, the incomplete parts, and the 5 biggest projects, conversations and jumps in cost. `--help` lists the options.

It holds project names, but no prompt text, conversation titles or full paths. An agent that runs it sends what it reads to its provider.

## Built on a real first version

I built [the first version](https://github.com/munrhalls/TokenCostLens-Archived) on 20-27 December 2026. It taught me what the traces can and can't support, and that this decides what is viable:

- **They support dollars at list price.** The traces hold token counts for each call. Counts × published prices can be checked by anyone, down to the line.
- **They don't support a share of your limit.** I measured 1% of Claude Code's 5-hour limit on one model for one evening: it was worth between $0.37 and $0.73 at list price, depending on the kind of token. A percentage for one conversation would have been a guess.
- **They have gaps.** Claude Code's own total can hold costs that have no call in the trace.

So this version shows only what the traces hold, and keeps the incomplete parts on a screen of their own.

## It stays on your computer

![npx tokencostlens downloads the code from npm, the only step that uses the internet. On your computer the code reads your traces and passes them to a page in your browser, which adds up your costs. Nothing is sent out.](page/local.svg)

It reads the traces both tools already keep: `~/.claude/projects`, `~/.codex/sessions` and `~/.codex/archived_sessions`, and Codex's conversation names in `~/.codex/session_index.jsonl`, or the folders under `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. It writes no files and has no account and no telemetry. Links to the price pages and to GitHub go online when you click them.

## What it shows

- **Claude Code and Codex, each on its own tab:** total, project, conversation, call, prompt. Every amount opens the next level.
- **The biggest first:** the top projects, conversations and jumps in cost from one call to the next.
- **Check this number,** on every call: each token count, its list price, the sum, and the raw line in the trace.
- **Incomplete traces:** costs without a call, calls without a readable prompt or a public price, and damaged lines, with their amounts where there are any.

## Limits

- The dollars are API list price × recorded tokens. They are not your bill.
- Every call uses the list price read on 27 December 2026, not the price on the day of the call.
- The traces don't record the tokens of one file or tool result, or why a call cost what it did.
- Codex writes no cost total to compare with, and its prompts to subagents are encrypted.

The page **How it works** has the full list.

The tests run on GitHub's Linux, Windows and macOS machines, on Node 22 and the newest LTS. The browser test runs in Chrome, Firefox and WebKit (Safari's engine), and on Windows also in Edge.

## License

[MIT](LICENSE). The font Jost is under the [SIL Open Font License](page/OFL.txt).

TokenCostLens is an independent project. It is not made or endorsed by Anthropic or OpenAI.
