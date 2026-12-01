# OpenTrainer: agent notes

Installing OpenTrainer for a user (MCP server and coaching skills): follow [INSTALL.md](INSTALL.md).

## Run

- Install: `npm install --prefix web && npm install --prefix companion`
- Start both: `./start.sh` (Ctrl+C stops both)
- Companion API: http://127.0.0.1:8787 (health: GET /api/health)
- Web UI (Vite): http://localhost:5173 (proxies `/api` to the companion)
- Ride / trainer features use Web Bluetooth and need desktop Chrome or Edge.
  Agents can verify the non-Bluetooth tabs (Calendar, History, Profile) only.

## Desktop app (`desktop/`)

- Electron shell: one process serves `/api` (companion, bundled by esbuild) and
  the built web UI on http://127.0.0.1:8787, with its own Bluetooth device picker.
- Install: `npm install --prefix desktop` (downloads Electron). Run unpackaged:
  `npm start --prefix desktop` (builds `web/` first).
- While `./start.sh` holds 8787: `D100_COMPANION_PORT=8797`. Throwaway profile:
  `OPENTRAINER_USER_DATA_DIR=/tmp/ot-profile`.
- Local Store: `<userData>/data` (macOS `~/Library/Application Support/OpenTrainer/data`,
  Windows `%APPDATA%\OpenTrainer\data`). Point MCP there with `D100_DATA_DIR`.
- Strava / Google credentials: `<userData>/companion.env` (menu: Integrations Settings…).
- Installers: `npm run dist:mac` / `npm run dist:win --prefix desktop`; a `v*` tag runs
  `.github/workflows/desktop-release.yml`. Details: `desktop/README.md`.
- `OpenTrainer --mcp` runs the app as a stdio MCP server (no window, no Bluetooth,
  app data folder, skills from `Resources/skills`). Entry: `startMcp` in `desktop/src/main.ts`;
  shared server: `companion/src/mcp/mcpServer.ts`. Safe to smoke-test from an agent's shell.
- Launched from an agent's shell on macOS, anything that touches Bluetooth aborts the
  app (TCC blames the agent process, which has no Bluetooth usage string). Verify the
  non-Bluetooth tabs only, as in the browser.

## Test

- `npm test` (runs web and companion Vitest suites)
- `npm run test:desktop` (desktop shell; needs `desktop/` installed)

## MCP

- Server: `npm run --silent mcp --prefix companion` (stdio).
  Configured in `.mcp.json` (Claude Code) and `.cursor/mcp.json` (Cursor).
- Requires `companion/` dependencies installed (`tsx` is a dev dependency);
  otherwise the client silently shows no tools.
- Tools load at session start. Restart the session after config changes.
- MCP reads and writes the same Local Store as the UI; it does not need the
  HTTP companion or Bluetooth.
- The MCP applies no coaching rules. Coaching lives in `skills/opentrainer-*`
  (`SKILL.md` format). Planning, reviewing, or designing a workout here: read
  `skills/opentrainer-prescription/SKILL.md` and the matching workflow skill first.
  `companion/src/mcp/skills.test.ts` checks that skills only name real tools.
- Editing a skill: raise `version` in its frontmatter and its "Skill version N" line,
  then `npm run skills:fingerprints --prefix companion`. Tests fail on an edit without a bump,
  because installed copies are only offered an update when the version goes up.

## Data

- Local Store: `companion/data/` (gitignored except sample workouts).
- Override with the `D100_DATA_DIR` env var.
- FTP must be set (via the `set_ftp` MCP tool) before %FTP / zone targets resolve.
- Calendar Mirror (optional): `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in `companion/.env`; connect on the Profile tab. Scheduled Ride writes mirror while the companion or MCP process is running. See `companion/README.md`.
- Mean Maximal Power: Profile tab Recompute (`POST /api/mmp/recompute`); MCP `get_mmp` is read-only.
