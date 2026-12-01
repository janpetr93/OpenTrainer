---
date: 2026-12-01
status: active
---

# The desktop app is its own MCP server and carries the skills

## Context

The MCP server ran only from a clone (`npm run mcp`, TypeScript through `tsx`). Desktop users were promised "no terminal or Node.js", but connecting an AI meant cloning the repo, installing Node.js, and pointing `D100_DATA_DIR` and the Google credentials at the app by hand. The coaching skills ([2026-12-01-coaching-skills-hollow-mcp](./2026-12-01-coaching-skills-hollow-mcp.md)) also lived only in the clone.

## Decision

- **`OpenTrainer --mcp`** starts the packaged app as a stdio MCP server: no window, no Bluetooth, no Dock icon, no single-instance lock (it runs beside the open app). It uses the app's data folder and `companion.env`, seeds the sample workouts on first use, sends console output to stderr, and exits when the client closes stdin.
- The server body moved to `companion/src/mcp/mcpServer.ts` (`startMcpServer`). `server.ts` is the clone's entry; `desktop/src/main.ts` is the app's. Server version 0.6.0.
- **Skills ship in the app** as plain files in `Resources/skills` (`extraResources`), outside `app.asar`, so AI clients and users can read and copy them.
- **The MCP points at them.** Its startup instructions name the bundled skills with their versions and give the folder path. A new tool, `get_coaching_skill`, lists them or returns one `SKILL.md`, so a client without skills can still read the rules. The MCP never writes into a client's folders.
- **Connect AI Assistant…** in the app menu copies the MCP JSON or the Claude Code command, installs the skills into `~/.claude/skills/`, saves one zip per skill for Claude Desktop / claude.ai upload, or opens the skills folder.
- **Skill updates are compared, not overwritten.** Each skill states "Skill version N" under its title, so the AI sees the installed version whenever the skill loads. The MCP instructions tell it, when an installed skill is older than the shipped one, to fetch the new text with `get_coaching_skill`, compare by meaning, explain the change (including the rider's own edits it would drop), and offer keep / take new / merge. A kept copy is marked "(kept local rules)" for that version where the AI can edit it. No changelogs and no separate update tool: the old text is the installed skill, the new text comes from the MCP.
- Skill updates only apply to `opentrainer-*` skills the rider installed, and stop if the rider asks. A rider with their own coaching instructions is not offered the defaults again.
- `skills/fingerprints.json` records each skill's version and content hash. A test (and `npm run skills:fingerprints`) refuses changed text without a higher version, so an update is always offered when the rules change.
- `INSTALL.md` asks which route: the desktop app (recommended for riders) or a clone (developers).

## Alternatives considered

- **Changelogs plus a `check_coaching_skills` tool** — rejected. A meaning-level comparison of the installed and shipped text needs neither, and respects the rider's own edits.
- **An MCP tool that writes updated skills** — rejected. The MCP cannot see skills stored in Claude Desktop, claude.ai, or ChatGPT, and should not write into a client's folders.
- **`ELECTRON_RUN_AS_NODE=1` with a bundled `mcp.js`** — rejected. The `runAsNode` fuse is off on purpose (hardening), and turning it on lets anything run the signed-looking binary as plain Node.
- **Publish the MCP to npm (`npx opentrainer-mcp`)** — rejected for now. It still needs Node.js and a second release channel.
- **HTTP MCP served by the running app** — rejected for now. It works only while the window is open, and local-HTTP support varies across clients.
- **Symlink skills into the app bundle** — rejected. Moving or replacing the app breaks the links; copies with a `version` are explicit.

## Consequences

- The MCP version follows app releases. A clone still runs its own copy.
- Copied skills do not update with the app; the AI offers the update. Outside Claude Code it cannot edit the stored copy, so a rider who keeps an old skill there is asked once per session until they re-upload or re-paste.
- Two processes (window and MCP) can write the same Local Store at once, as with the clone MCP before.
- Windows `--mcp` over stdio is built but not yet tested on a Windows machine.
