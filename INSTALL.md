# Installing OpenTrainer for an AI assistant

This file is written for the AI doing the install (Claude, ChatGPT, Cursor, Codex, …). A person can follow it too.

Two parts:

1. **The MCP server** (required). It reads and writes the rider's training data. It applies no coaching rules.
2. **The coaching skills** (optional, recommended). OpenTrainer's default training style: how to plan, review, and design training. The user can edit them or use their own coaching instructions instead; the MCP follows whatever the user's AI is told. Without any, the AI plans by its own judgement.

Ask the user before each step that writes outside the repo or the app (client config files, skill folders).

## 1. Pick a route

Ask the user: **"Do you have the OpenTrainer desktop app installed?"**

- **Yes, or they want it** → [Route A: desktop app](#route-a-desktop-app). No clone, no Node.js. If it is not installed, send them to [Releases](https://github.com/janpetr93/OpenTrainer/releases/latest) and [desktop/README.md](desktop/README.md) for the first launch.
- **No, they run from source** (`./start.sh`, developers) → [Route B: clone](#route-b-clone).

Both routes can be set up in the app's menu too: **OpenTrainer → Connect AI Assistant…** (Windows: **File → Connect AI Assistant…**).

## Route A: desktop app

The app is its own MCP server when started with `--mcp`. It opens no window, uses the app's data folder and Integrations settings, and can run while the app window is open.

| Setting | Value |
| --- | --- |
| Name | `open-trainer` |
| Command, macOS | `/Applications/OpenTrainer.app/Contents/MacOS/OpenTrainer` |
| Command, Windows | `%LOCALAPPDATA%\Programs\OpenTrainer\OpenTrainer.exe` (expand to the full path) |
| Args | `--mcp` |

Check the path exists. If the app lives somewhere else, use that path. Client specifics:

- **Claude Code**: `claude mcp add --scope user open-trainer -- "<command>" --mcp`.
- **Claude Desktop**: `claude_desktop_config.json` (macOS `~/Library/Application Support/Claude/`, Windows `%APPDATA%\Claude\`):
  ```json
  { "mcpServers": { "open-trainer": { "command": "<command>", "args": ["--mcp"] } } }
  ```
- **Cursor**: the same JSON in Cursor's global MCP settings.
- **ChatGPT desktop**: Settings → MCP servers → Add server → STDIO, with the command and `--mcp`.
- **Other clients**: use the table in their MCP settings.

The skills ship inside the app:

- macOS: `/Applications/OpenTrainer.app/Contents/Resources/skills/`
- Windows: `%LOCALAPPDATA%\Programs\OpenTrainer\resources\skills\`

Continue with [Register and check](#2-register-and-check).

## Route B: clone

```bash
git clone https://github.com/janpetr93/OpenTrainer.git
cd OpenTrainer
npm install --prefix companion
```

`tsx` is a dev dependency of `companion/`. Without this install, clients show no tools and no error.

| Setting | Value |
| --- | --- |
| Name | `open-trainer` |
| Command | `npm` (Windows: `npm.cmd` if `npm` is not found) |
| Args | `run`, `--silent`, `mcp` |
| Working directory | absolute path to `companion/` in the clone |
| Env (optional) | `D100_DATA_DIR`: only to plan into the desktop app's data (macOS `~/Library/Application Support/OpenTrainer/data`, Windows `%APPDATA%\OpenTrainer\data`). Unset, data goes to `companion/data/`. |

`--silent` keeps npm's banner out of the stdio stream. In Claude Code inside the clone, `.mcp.json` already registers it; from any folder: `claude mcp add --scope user open-trainer -- npm run --silent mcp --prefix "<clone>/companion"`. Cursor: `.cursor/mcp.json`. ChatGPT: [docs/mcp-chatgpt-week-planning.md](docs/mcp-chatgpt-week-planning.md).

The skills are in the clone's [`skills/`](skills/) folder.

## 2. Register and check

The server is a local stdio process, so it only works in desktop clients (not chatgpt.com or claude.ai in a browser). Tools load at session start: tell the user to restart the client or start a new session, then check that `open-trainer` lists tools such as `get_rider_profile` and `get_coaching_skill`.

## 3. Offer the coaching skills

Ask the user: **"Also install the OpenTrainer coaching skills? They hold the training rules (hard-day limits, warmups, interval shapes, progression) that the AI follows when it plans or reviews."**

| Skill | Use |
| --- | --- |
| `opentrainer-prescription` | The coaching rules. The other skills load it. Always install it. |
| `opentrainer-plan-week` | Plan a training week |
| `opentrainer-review` | Review recent rides, FTP vs MMP |
| `opentrainer-design-workout` | Design one session or an FTP test |
| `opentrainer-calendar` | Move, skip, or delete rides; manage Blockers |

Install all five from the skills folder of the route you used, into the client's **user-level** skills folder, so they work in every chat:

- **Claude Code**: copy each folder to `~/.claude/skills/<skill-name>/`. The app menu's **Install Skills for Claude Code** does the same.
- **Claude Desktop / claude.ai**: upload one zip per skill in Settings. The app menu's **Save Skill Zips…** makes them (each zip holds `<skill-name>/SKILL.md`).
- **Other clients**: use the location the client documents.

Route B can symlink instead of copying, so `git pull` updates the skills:

```bash
for dir in "<clone>"/skills/opentrainer-*; do
  ln -sfn "$dir" "<skills-folder>/$(basename "$dir")"
done
```

Each skill states its version in the frontmatter and as "Skill version N" under its title. The MCP's startup instructions list the versions that ship with the install. When an installed skill is older, the AI compares the two by meaning, tells the user what changed (and which of their own edits the new text would drop), and offers: keep theirs, take the new one, or merge. It never replaces a skill without asking. If they keep theirs, the AI marks the installed copy "Skill version N (kept local rules)" where it can edit it, so it does not ask again until the next version.

**Client without skill support:** the MCP tool `get_coaching_skill` returns any skill's text, so the AI can still read the rules mid-chat. The user can also paste `opentrainer-prescription` plus the workflow skill they use most into the client's project or custom instructions.

## 4. First run

Suggest: "Set my FTP" (the `set_ftp` tool; workouts need it before targets resolve), then "Plan my next training week".

## Updating

- **Route A**: install the new app version. The MCP updates with it. If a skill's version went up, the AI offers to compare and update it (see step 3).
- **Route B**: `git pull`, then `npm install --prefix companion`. Restart the client so it reloads the MCP tools. Symlinked skills update with the pull; copied ones go through the same compare-and-choose step.
