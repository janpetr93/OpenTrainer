# OpenTrainer

Local indoor cycling app with an **MCP** bridge so your AI of choice can plan and review real training — not just chat about it.

## Why this exists

### 1. Planning — your AI, materialized

ChatGPT, Claude, or Cursor decides the *structure* of your week and the *structure* of each session (hard/easy days, %FTP / zones, intervals). The MCP connector **materializes** that into real **Workouts** and a **Training Calendar** you can ride. Later, the same tools can **read your Activities** so the AI can adjust the next plan from what you actually did — plan → ride → analyze → replan, all on your machine.

### 2. Riding — open, data-first alternative

MIT-licensed and free to fork. We built this as an alternative to closed trainer apps: your rides, workouts, and calendar live as plain JSON on disk (Local Store), not locked in a vendor cloud. Tweak the UI, change the tools, keep or move your data as you like. The web app still does the trainer job — Web Bluetooth FTMS (built around the Van Rysel / Decathlon D100), live metrics, ERG workouts — with history you can inspect and own.

## Requirements

- macOS or Windows
- A Bluetooth FTMS trainer (D100 and similar); optional power meter / HR / cadence sensors
- **Desktop app**: nothing else
- **From source**: **Node.js** + npm, and desktop **Chrome** or **Edge** for the Ride UI (not Safari for v1). Windows: use Git Bash or WSL for `./start.sh`

## Quick start

### Download the app

No terminal or Node.js needed. Get the installer for your computer from **[Releases](https://github.com/janpetr93/OpenTrainer/releases/latest)**:

- **Mac with Apple silicon**: `OpenTrainer-<version>-mac-arm64.dmg`
- **Mac with Intel**: `OpenTrainer-<version>-mac-x64.dmg`
- **Windows**: `OpenTrainer-<version>-win-x64.exe`

The installers are not signed yet, so the first launch needs one extra click: on macOS, **System Settings → Privacy & Security → Open Anyway**; on Windows, **More info → Run anyway** in SmartScreen. Your data stays on your computer. Install steps, Strava / Google Calendar setup, and pointing MCP at the app: **[desktop/README.md](desktop/README.md)**.

### Run from source

```bash
npm install --prefix web
npm install --prefix companion
./start.sh
```

Starts the Local Companion (`:8787`) and Vite web UI together; Ctrl+C stops both.

Open the Vite URL in **Chrome or Edge**. **Ride** = trainer connect / live metrics. **Workouts** = Local Store via the companion.

Or run separately: `npm run dev:companion` and `npm run dev:web`.

### Web Bluetooth tips

- Use **localhost** (secure context)
- Do **not** pair the trainer in OS Bluetooth first — connect from the app
- Disconnect Zwift / other training apps before connecting

## MCP

**Desktop app:** choose **Connect AI Assistant…** in the app menu. The app is its own MCP server (`OpenTrainer --mcp`) and carries the coaching skills, so no clone or Node.js is needed. See [desktop/README.md](desktop/README.md#ai-planning-with-mcp-optional).

**Or** give this repo's URL to your AI and ask it to install OpenTrainer. It follows [INSTALL.md](INSTALL.md): sets up the MCP server, then offers the coaching skills.

The rest of this section is the from-source route.

The MCP server only stores and reads data. The coaching (hard-day limits, warmups, interval shapes, progression) lives in [`skills/`](skills/) as installable skills: `opentrainer-prescription`, `opentrainer-plan-week`, `opentrainer-review`, `opentrainer-design-workout`, `opentrainer-calendar`.

MCP talks to the same JSON **Local Store** as the UI. It does **not** need the HTTP companion or Bluetooth. Using the desktop app? Connect the app itself instead (above).

```bash
npm install --prefix companion
npm run --silent mcp
```

Use `--silent` so npm’s lifecycle banner does not mix into MCP stdio (JSON-RPC only). Install `companion/` deps first (`tsx` is a dev dependency); otherwise the client often shows no tools with little explanation. Tools load at **session start** — restart the client session after adding or changing MCP config.

| Client | Works with this repo? | How |
| --- | --- | --- |
| **Cursor** | Yes | Committed [`.cursor/mcp.json`](.cursor/mcp.json) (stdio) |
| **Claude Code** | Yes | Committed [`.mcp.json`](.mcp.json) (stdio) |
| **Claude Desktop** | Yes | `claude_desktop_config.json` (stdio) |
| **ChatGPT desktop** | Yes | Settings → MCP servers → STDIO — see below |
| **chatgpt.com (browser)** | No (local stdio) | Use ChatGPT desktop instead |
| **Claude.ai** | No (local stdio) | Use Claude Desktop instead |

Tools: `get_rider_profile`, `get_mmp`, `set_ftp`, `set_training_intent`, `get_training_summary`, `check_training_week`, `list_workouts`, `create_workout`, `list_activities`, `list_scheduled_rides`, `create_scheduled_ride`, `skip_scheduled_ride`, `reschedule_scheduled_ride`, `delete_scheduled_ride`, `clear_scheduled_rides`, `list_blockers`, `create_blocker`, `update_blocker`, `delete_blocker`, `clear_blockers`. Week planning reads `get_training_summary` (no raw power samples) and **Blocker**s on the calendar.

The clone ships two sample workouts (`sample-easy-endurance`, `sample-vo2-intervals`). Set FTP via MCP (`set_ftp`) before %FTP / zone targets resolve; the Profile tab shows the current value read-only.

### Cursor

Enable / trust the project MCP from [`.cursor/mcp.json`](.cursor/mcp.json), then confirm tools appear. After upgrading companion MCP tools or changing config, restart the MCP server / session so the client is not stale.

Optional absolute-path fallback in Cursor MCP settings:

```json
{
  "mcpServers": {
    "open-trainer": {
      "command": "npx",
      "args": ["tsx", "/ABSOLUTE/PATH/TO/OpenTrainer/companion/src/mcp/server.ts"],
      "cwd": "/ABSOLUTE/PATH/TO/OpenTrainer/companion"
    }
  }
}
```

### Claude Code

Open the repo so Claude Code can offer the server from [`.mcp.json`](.mcp.json), or add it manually:

```bash
npm install --prefix companion
claude mcp add open-trainer -- npm run --silent mcp --prefix "$PWD/companion"
```

Start a new session so the tools load.

### Claude Desktop

Edit the config file:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "open-trainer": {
      "command": "npm",
      "args": ["run", "--silent", "mcp"],
      "cwd": "/ABSOLUTE/PATH/TO/OpenTrainer/companion"
    }
  }
}
```

On Windows, if `npm` is not found, use `npm.cmd` or the full path to Node/`npx`. Quit and relaunch Claude Desktop after editing. Optional: set `"env": { "D100_DATA_DIR": "/path/to/data" }` to point at another store.

### ChatGPT desktop

Same stdio model as Cursor / Claude Desktop (not chatgpt.com in the browser).

1. `cd companion && npm install`
2. Open **ChatGPT desktop** → **Settings** → **MCP servers** → **Add server** → **STDIO**
3. Name `open-trainer`, command `npm`, args `run` `--silent` `mcp`, **cwd** = absolute path to `companion/`, e.g. `/Users/you/Projects/OpenTrainer/companion` (macOS/Linux) or `C:\Users\you\Projects\OpenTrainer\companion` (Windows)
4. Save and restart the app; check with `/mcp` in a chat

Full walkthrough: **[docs/mcp-chatgpt-week-planning.md](docs/mcp-chatgpt-week-planning.md)**.

## Optional: Strava upload

1. Create an API app at [strava.com/settings/api](https://www.strava.com/settings/api) (paid Strava subscription required for Standard Tier apps).
2. Authorization Callback Domain: `localhost`
3. Copy `companion/.env.example` → `companion/.env` and set `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET`
4. Restart companion → Workouts → **Connect Strava**

Manual FIT export works without Strava.

## Packages

| Path | Role |
| --- | --- |
| [`web/`](web/) | Vite + React — Web Bluetooth FTMS UI |
| [`companion/`](companion/) | Local Companion — JSON store, HTTP, MCP |
| [`desktop/`](desktop/) | Desktop app (Electron) — UI + companion in one window, macOS / Windows installers |

## Docs

- [`CONTEXT.md`](CONTEXT.md) — domain language
- [`AGENTS.md`](AGENTS.md) — run / MCP notes for AI agents
- [`INSTALL.md`](INSTALL.md) — install the MCP server and coaching skills (written for your AI)
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — PRs and review
- [`SECURITY.md`](SECURITY.md) — vulnerability reporting
- [`docs/adr/`](docs/adr/) — architecture decisions
- [`docs/decisions/`](docs/decisions/) — session decisions
- [`docs/mcp-chatgpt-week-planning.md`](docs/mcp-chatgpt-week-planning.md) — ChatGPT + tunnel

## License

[MIT](LICENSE) © 2026 Jan Petr

## Tests

```bash
npm test
```
