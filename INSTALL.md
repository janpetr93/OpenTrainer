# Installing OpenTrainer for an AI assistant

This file is written for the AI doing the install (Claude, ChatGPT, Cursor, Codex, …). A person can follow it too.

Two parts:

1. **The MCP server** (required). It reads and writes the rider's training data. It applies no coaching rules.
2. **The coaching skills** (optional, recommended). They tell the AI how to plan, review, and design training. Without them the AI plans by its own judgement.

Ask the user before each step that writes outside the repo (client config files, skill folders).

## 1. Get the repo and its dependencies

```bash
git clone https://github.com/janpetr93/OpenTrainer.git
cd OpenTrainer
npm install --prefix companion
```

`tsx` is a dev dependency of `companion/`. Without this install, clients show no tools and no error.

## 2. Ask where the data lives

Ask the user: **"Do you use the OpenTrainer desktop app?"**

- **Yes**: point the MCP at the app's data with `D100_DATA_DIR`:
  - macOS: `~/Library/Application Support/OpenTrainer/data`
  - Windows: `%APPDATA%\OpenTrainer\data`
- **No** (running from source with `./start.sh`): leave `D100_DATA_DIR` unset. Data goes to `companion/data/`.

## 3. Register the MCP server

The server is a local stdio process, so it only works in desktop clients (not chatgpt.com or claude.ai in a browser).

| Setting | Value |
| --- | --- |
| Name | `open-trainer` |
| Command | `npm` (Windows: `npm.cmd` if `npm` is not found) |
| Args | `run`, `--silent`, `mcp` |
| Working directory | absolute path to `companion/` in the clone |
| Env (optional) | `D100_DATA_DIR` from step 2 |

`--silent` keeps npm's banner out of the stdio stream. Client specifics:

- **Claude Code**: inside the clone, `.mcp.json` already registers it. To use it from any folder: `claude mcp add --scope user open-trainer [-e D100_DATA_DIR=…] -- npm run --silent mcp --prefix "<clone>/companion"`.
- **Cursor**: `.cursor/mcp.json` in the clone, or the same values in Cursor's global MCP settings.
- **Claude Desktop**: `claude_desktop_config.json` (macOS `~/Library/Application Support/Claude/`, Windows `%APPDATA%\Claude\`), with `command`, `args`, `cwd`, and `env`.
- **ChatGPT desktop**: Settings → MCP servers → Add server → STDIO, with the values above. See [docs/mcp-chatgpt-week-planning.md](docs/mcp-chatgpt-week-planning.md).
- **Other clients**: use the table above in their MCP settings.

Tools load at session start. Tell the user to restart the client or start a new session, then check that `open-trainer` lists tools such as `get_rider_profile`.

## 4. Offer the coaching skills

Ask the user: **"Also install the OpenTrainer coaching skills? They hold the training rules (hard-day limits, warmups, interval shapes, progression) that the AI follows when it plans or reviews."**

The skills are in [`skills/`](skills/), one folder per skill, in the standard `SKILL.md` format:

| Skill | Use |
| --- | --- |
| `opentrainer-prescription` | The coaching rules. The other skills load it. Always install it. |
| `opentrainer-plan-week` | Plan a training week |
| `opentrainer-review` | Review recent rides, FTP vs MMP |
| `opentrainer-design-workout` | Design one session or an FTP test |
| `opentrainer-calendar` | Move, skip, or delete rides; manage Blockers |

Install all five into your client's **user-level** skills folder, so they work in every chat and not only inside this repo. Use the location your client documents. The one this file can vouch for:

- **Claude Code**: `~/.claude/skills/<skill-name>/SKILL.md`.

Prefer a symlink to each folder in the clone, so a `git pull` updates the skills:

```bash
for dir in "<clone>"/skills/opentrainer-*; do
  ln -sfn "$dir" "<skills-folder>/$(basename "$dir")"
done
```

If the client needs a copy or an upload (for example a zip per skill in Claude Desktop or claude.ai settings), copy the folders and tell the user to repeat this step after updating the repo. Each `SKILL.md` has a `version` in its frontmatter.

**Client without skill support:** say so. The MCP still works. The user can paste `skills/opentrainer-prescription/SKILL.md`, plus the workflow skill they use most, into the client's project or custom instructions.

## 5. First run

Suggest: "Set my FTP" (the `set_ftp` tool; workouts need it before targets resolve), then "Plan my next training week".

## Updating

`git pull` in the clone, then `npm install --prefix companion`. Restart the client so it reloads the MCP tools. Re-copy the skills if they were copied rather than symlinked.
