import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Load `companion/.env` into `process.env`. Existing keys win; empty values
 * are skipped so a blank template line does not hide a later file.
 */
export function loadCompanionEnv(envPath?: string): void {
  const path =
    envPath ??
    join(fileURLToPath(new URL('.', import.meta.url)), '..', '.env')
  if (!existsSync(path)) return
  const text = readFileSync(path, 'utf8')
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (value && process.env[key] === undefined) {
      process.env[key] = value
    }
  }
}

/** Settings file the desktop app keeps next to its Local Store. */
export const DESKTOP_SETTINGS_FILE_NAME = 'companion.env'

/**
 * Path of the desktop app's `companion.env` for a Local Store at `dataDir`
 * (`<userData>/data` → `<userData>/companion.env`), or null for the repo store.
 */
export function desktopSettingsPathFor(
  dataDir: string,
  repoDataDir: string,
): string | null {
  if (resolve(dataDir) === resolve(repoDataDir)) return null
  return join(dirname(resolve(dataDir)), DESKTOP_SETTINGS_FILE_NAME)
}
