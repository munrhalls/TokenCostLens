# How TokenCostLens is built

A local Node program that reads the logs of Claude Code and Codex CLI, prices every call, and shows the result in a browser or a terminal. Plain JavaScript modules, no build step and no runtime dependencies: the code in this repository is the code that runs.

## The path of a number

```mermaid
%%{init: {"flowchart": {"rankSpacing": 28, "nodeSpacing": 40}}}%%
flowchart TB
  subgraph disk [Your disk]
    A[Claude Code logs]
    B[Codex logs]
  end
  subgraph node [Node]
    C["read/<br>4 worker threads"]
    S["server.mjs<br>127.0.0.1 only"]
    T["terminal/"]
  end
  subgraph browser [Your browser]
    P["page/"]
  end
  A --> C
  B --> C
  C -->|records| S
  S -->|one JSON line per log| P
  C -->|records| T
  C ~~~ K
  K["costs/<br>prices and totals"] -.->|same code| P
  K -.->|same code| T
```

1. **Read.** `read/` turns each log into one record: its prompts, its calls with their token counts, and its damaged lines. Both tools come out in the same form, so nothing after this step parses a log format.
2. **Price.** `price()` in [`costs/costs.mjs`](../costs/costs.mjs) multiplies each kind of token by the list price that applied when the call was made.
3. **Add up.** `build()` counts every call once and adds calls into conversations, projects and a total. What can't be priced or matched goes to a separate list, with its reason.
4. **Show.** The page and the terminal get their prices and totals from the same `costs/` code.

## Where things are

| Folder | Its one job |
|---|---|
| [`start.mjs`](../start.mjs) | the command and its options |
| [`read/`](../read) | find and read logs; the only code that knows the two log formats |
| [`costs/`](../costs) | prices, sums, spikes, periods of time and quota units; no page code |
| [`server.mjs`](../server.mjs) | give the page and the records to this computer's browser |
| [`page/`](../page) | draw and open amounts |
| [`terminal/`](../terminal) | the prints, `--json` and the live line |
| [`site/`](../site) | the website, [tokencostlens.com](https://tokencostlens.com/). [`site/open/`](../site/open) runs the same page on a folder the visitor chooses, read in the browser |
| [`stats/`](../stats) | the website's counts of visits and copied commands; the app sends nothing to it |
| [`tests/`](../tests) | the same folders as the app; [which test protects what](../tests/CLAUDE.md) |

## Decisions, and what each one costs

| Decision | Why | The price of it |
|---|---|---|
| **Read the logs the tools already keep** | Works on past use, with no setup, proxy or API key | Limited to what the logs hold, so gaps are listed |
| **Dollars at list price come first** | Tokens × a published price can be checked by anyone | It is not the user's bill, and the docs have to say so |
| **Quota units are an estimate with a range** | No log records the quota of a call | Less neat than one exact number |
| **Add up in the browser** | One set of sums for page and terminal; changing the view needs no server | The browser holds all records in memory |
| **Send records as they are read, newest first** | The page can show progress instead of waiting in silence | Totals are final only when the last log is in |
| **No runtime dependencies** | Little to download, and there is no other package to trust with private logs | Charts and dialogs are written by hand |

The quota decision comes from a measurement. In [the first version](https://github.com/munrhalls/TokenCostLens-Archived), 1% of Claude Code's 5-hour limit, on one model for one evening, was worth between $0.37 and $0.73 at list price, depending on the kind of token. One exact rate would have been false.

## Keeping the numbers right

**Each call counts once.** Continuing a conversation can copy earlier calls into a new file. Calls are matched by their key, so a copy adds nothing. Conversations are sorted by time first, so the order in which files arrive changes nothing.

**A new price never changes an old cost.** Prices are kept as a history that only grows:

```mermaid
%%{init: {"flowchart": {"rankSpacing": 28, "nodeSpacing": 40}}}%%
flowchart TB
  A["Daily run reads<br>both official price pages"] --> B{"Is everything<br>as expected?"}
  B -->|yes| C["Add a dated row<br>for each changed price"]
  B -->|no| D["Stop, keep the list,<br>GitHub mails the owner"]
  C --> E["The app downloads the list<br>and checks it again"]
  E -->|valid| G["Use the newest prices"]
  E -->|"offline, late or invalid"| F["Use the list<br>that came with the app"]
```

[The daily run](../.github/read-prices.mjs) stops when a table has other columns, when most models are missing, when a price moves more than 4x, or when an earlier row would change. The app's own check is in [`costs/price-list.mjs`](../costs/price-list.mjs).

**The quota rate comes from the user's own logs.** For Claude Code, the dollars used up to the moment a limit was reached are 100 units. For Codex, the rise of its usage meter is divided by the dollars of the same time. An amount uses a median, so one odd window doesn't decide it. The code is in [`costs/units/quota.mjs`](../costs/units/quota.mjs).

## Keeping the logs private

Logs hold private prompts and code, and any website open in the same browser could try to reach a local server.

| Risk | Protection in [`server.mjs`](../server.mjs) |
|---|---|
| Another computer connects | Listens on `127.0.0.1` only |
| A website points its own domain at the local server | Refuses any other `Host` |
| A website calls the local address | Refuses requests from other sites, and everything except `GET` |
| A request asks for some other file | Serves a fixed list of app files, and lines only from logs it listed itself |
| The page sends data out | The Content Security Policy allows connections only to the app itself |
| Another program or user on this computer opens the page | Not blocked while the app runs. Ctrl+C stops it |

## What the tests protect

| Question | How it is tested |
|---|---|
| Are the sums right? | Random invented conversations are priced call by call in the test and compared with the app |
| Are the prices right? | Every Claude model and seven Codex models are typed in a second time from the official pages and compared |
| Does the page show those sums? | The app is clicked through in Chrome, Firefox and WebKit, and in Edge on Windows |
| Does anything leave the computer? | The browser test writes down every request; none may go out |
| Does a broken log look fine? | Damaged, cut-off and unreadable logs must be listed |
| Does the published package start? | It is packed, installed and started |

All of this runs for every pull request on Linux, Windows and macOS, on Node 22 and the newest LTS. macOS has its own workflow, because GitHub sometimes has no free Mac. Invented logs can't show that a tool changed its real format, so `npm run check-logs` compares the app with Claude Code's and Codex's own totals on the logs of the computer it runs on. It prints counts only.
