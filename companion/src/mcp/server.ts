#!/usr/bin/env node
/**
 * MCP entry for a clone of the repo (`npm run --silent mcp`).
 * The desktop app starts the same server with `OpenTrainer --mcp`.
 */
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { desktopSettingsPathFor, loadCompanionEnv } from '../env.js'
import { defaultDataDir, resolveDataDir } from '../paths.js'
import { startMcpServer } from './mcpServer.js'

const repoSkillsDir = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'skills')

loadCompanionEnv()
const dataDir = resolveDataDir()
// Pointed at the desktop app's Local Store: also read its Integrations
// settings, so the Calendar Mirror uses the same Google app as the UI.
const desktopSettings = desktopSettingsPathFor(dataDir, defaultDataDir)

startMcpServer({
  dataDir,
  envFiles: desktopSettings ? [desktopSettings] : [],
  skillsDir: repoSkillsDir,
  label: 'repo',
}).catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
