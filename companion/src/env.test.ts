import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { desktopSettingsPathFor, loadCompanionEnv } from './env.js'

const KEYS = ['OT_TEST_A', 'OT_TEST_B']

afterEach(() => {
  for (const key of KEYS) delete process.env[key]
})

function envFile(text: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ot-env-'))
  const path = join(dir, 'companion.env')
  writeFileSync(path, text)
  return path
}

describe('loadCompanionEnv', () => {
  it('skips blank values so a later file can fill them', () => {
    loadCompanionEnv(envFile('OT_TEST_A=\n# OT_TEST_B=commented\n'))
    expect(process.env.OT_TEST_A).toBeUndefined()
    expect(process.env.OT_TEST_B).toBeUndefined()

    loadCompanionEnv(envFile('OT_TEST_A=from-desktop\nOT_TEST_B="quoted"\n'))
    expect(process.env.OT_TEST_A).toBe('from-desktop')
    expect(process.env.OT_TEST_B).toBe('quoted')
  })

  it('does not override keys already set', () => {
    process.env.OT_TEST_A = 'explicit'
    loadCompanionEnv(envFile('OT_TEST_A=from-file\n'))
    expect(process.env.OT_TEST_A).toBe('explicit')
  })
})

describe('desktopSettingsPathFor', () => {
  it('points at companion.env beside the desktop Local Store', () => {
    expect(
      desktopSettingsPathFor('/u/OpenTrainer/data', '/repo/companion/data'),
    ).toBe('/u/OpenTrainer/companion.env')
  })

  it('returns null for the repo Local Store', () => {
    expect(
      desktopSettingsPathFor('/repo/companion/data/', '/repo/companion/data'),
    ).toBeNull()
  })
})
