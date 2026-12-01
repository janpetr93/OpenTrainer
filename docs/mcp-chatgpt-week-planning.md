# ChatGPT desktop + OpenTrainer MCP

OpenTrainer’s MCP is a **local stdio** process (`npm run --silent mcp`). Use the **ChatGPT desktop** app (Codex host) — not chatgpt.com in the browser.

Official overview: [ChatGPT MCP / Codex](https://learn.chatgpt.com/docs/extend/mcp.md).

## 1. One-time prep

```bash
cd /ABSOLUTE/PATH/TO/OpenTrainer/companion
npm install
```

You do **not** need `./start.sh` or the HTTP companion for MCP. ChatGPT starts its own MCP process. (HTTP is only for the web Workouts tab.)

## 2. Add the server

1. Open the **ChatGPT desktop** app.
2. **Settings** → **MCP servers**.
3. **Add server**.
4. Choose **STDIO**.
5. Fill in:

| Field | Value |
| --- | --- |
| **Name** | `open-trainer` |
| **Command** | `npm` |
| **Args** | `run`, `--silent`, and `mcp` (three args; or a single `run --silent mcp` string if the UI is one field). `--silent` keeps npm’s banner off MCP stdout. |
| **Working directory (cwd)** | Absolute path to `companion/`, e.g. `/Users/you/Projects/OpenTrainer/companion` (macOS/Linux) or `C:\Users\you\Projects\OpenTrainer\companion` (Windows) |

6. **Save**, then **Restart** when asked (or quit and reopen the app).

### If it fails

- **cwd must be absolute** (relative `companion` works in Cursor’s project config; ChatGPT desktop usually needs the full path).
- Ensure `npm` is on the PATH the desktop app sees (`which npm`; use that full path if needed).
- Alternate that often works better:

  | Field | Value |
  | --- | --- |
  | **Command** | `npx` |
  | **Args** | `tsx`, `src/mcp/server.ts` |
  | **cwd** | `/ABSOLUTE/PATH/TO/OpenTrainer/companion` |

## 3. Confirm it’s live

In a desktop chat composer:

```text
/mcp
```

You should see `open-trainer` with the tools listed below.

## 4. Coaching rules

The MCP server applies no coaching rules. If ChatGPT desktop supports skills, install the ones in [`skills/`](../skills/) as described in [INSTALL.md](../INSTALL.md#4-offer-the-coaching-skills).

Otherwise, put the rules in a ChatGPT Project's instructions: paste [`skills/opentrainer-prescription/SKILL.md`](../skills/opentrainer-prescription/SKILL.md) and [`skills/opentrainer-plan-week/SKILL.md`](../skills/opentrainer-plan-week/SKILL.md). Plan weeks in that Project.

If ChatGPT says it can only create workouts (no calendar / no FTP), it is on a **stale MCP session**. Restart the MCP server or the app.

## Tools it should see

`get_rider_profile`, `get_mmp`, `set_ftp`, `set_training_intent`, `get_training_summary`, `list_workouts`, `create_workout`, `list_activities`, `list_scheduled_rides`, `create_scheduled_ride`, `delete_scheduled_ride`, `clear_scheduled_rides`, `list_blockers`, `create_blocker`, `update_blocker`, `delete_blocker`, `clear_blockers`, `check_training_week`, `skip_scheduled_ride`, `reschedule_scheduled_ride`.

## chatgpt.com (browser)

Browser ChatGPT does **not** launch local stdio. Friends on desktop should use the steps above. Remote HTTPS MCP or [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) is only needed for the web product — not documented as the primary path here.
