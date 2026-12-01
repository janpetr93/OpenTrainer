import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  claudeCodeCommand,
  installSkills,
  isMcpMode,
  mcpClientConfig,
  writeSkillZips,
} from '../src/aiConnect.js'
import { buildZip, crc32 } from '../src/zip.js'

const repoSkills = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'skills')

/** Read back a zip written by buildZip (deflate entries, no zip64). */
function readZip(zip: Buffer): Map<string, string> {
  const files = new Map<string, string>()
  let offset = 0
  while (zip.readUInt32LE(offset) === 0x04034b50) {
    const size = zip.readUInt32LE(offset + 18)
    const nameLength = zip.readUInt16LE(offset + 26)
    const extra = zip.readUInt16LE(offset + 28)
    const name = zip.subarray(offset + 30, offset + 30 + nameLength).toString('utf8')
    const start = offset + 30 + nameLength + extra
    const data = inflateRawSync(zip.subarray(start, start + size))
    expect(zip.readUInt32LE(offset + 14)).toBe(crc32(data))
    files.set(name, data.toString('utf8'))
    offset = start + size
  }
  const end = zip.length - 22
  expect(zip.readUInt32LE(end)).toBe(0x06054b50)
  expect(zip.readUInt16LE(end + 10)).toBe(files.size)
  return files
}

describe('MCP connection details', () => {
  it('detects the --mcp flag', () => {
    expect(isMcpMode(['/Applications/OpenTrainer.app/Contents/MacOS/OpenTrainer', '--mcp'])).toBe(true)
    expect(isMcpMode(['/Applications/OpenTrainer.app/Contents/MacOS/OpenTrainer'])).toBe(false)
  })

  it('writes a client config that starts the app with --mcp', () => {
    const exe = '/Applications/OpenTrainer.app/Contents/MacOS/OpenTrainer'
    expect(JSON.parse(mcpClientConfig(exe))).toEqual({
      mcpServers: { 'open-trainer': { command: exe, args: ['--mcp'] } },
    })
  })

  it('quotes the executable path for Claude Code', () => {
    expect(claudeCodeCommand('/Applications/OpenTrainer.app/Contents/MacOS/OpenTrainer', 'darwin')).toBe(
      'claude mcp add --scope user open-trainer -- /Applications/OpenTrainer.app/Contents/MacOS/OpenTrainer --mcp',
    )
    expect(claudeCodeCommand("/Users/o'neil/Apps/Open Trainer", 'darwin')).toBe(
      "claude mcp add --scope user open-trainer -- '/Users/o'\\''neil/Apps/Open Trainer' --mcp",
    )
    expect(
      claudeCodeCommand('C:\\Users\\Jo Smith\\AppData\\Local\\Programs\\OpenTrainer\\OpenTrainer.exe', 'win32'),
    ).toBe(
      'claude mcp add --scope user open-trainer -- "C:\\Users\\Jo Smith\\AppData\\Local\\Programs\\OpenTrainer\\OpenTrainer.exe" --mcp',
    )
  })
})

describe('skill install and zips', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'ot-ai-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('copies the repo skills, replaces stale copies, and keeps other skills', async () => {
    const target = join(root, 'skills')
    await mkdir(join(target, 'opentrainer-prescription'), { recursive: true })
    await writeFile(join(target, 'opentrainer-prescription', 'old.md'), 'stale')
    await mkdir(join(target, 'someone-else'))

    const names = await installSkills(repoSkills, target)

    expect(names).toContain('opentrainer-prescription')
    expect(names).toContain('opentrainer-plan-week')
    expect(existsSync(join(target, 'opentrainer-prescription', 'old.md'))).toBe(false)
    expect(await readFile(join(target, 'opentrainer-prescription', 'SKILL.md'), 'utf8')).toMatch(
      /^---\r?\nname: opentrainer-prescription/,
    )
    expect(await readdir(target)).toContain('someone-else')
  })

  it('writes one zip per skill holding <skill>/SKILL.md', async () => {
    const zips = await writeSkillZips(repoSkills, join(root, 'zips'))
    const zip = zips.find((path) => path.endsWith('opentrainer-plan-week.zip'))!
    const files = readZip(await readFile(zip))
    expect([...files.keys()]).toEqual(['opentrainer-plan-week/SKILL.md'])
    expect(files.get('opentrainer-plan-week/SKILL.md')).toMatch(/name: opentrainer-plan-week/)

    const unzip = spawnSync('unzip', ['-t', zip], { encoding: 'utf8' })
    if (!unzip.error) expect(unzip.stdout).toMatch(/No errors detected/)
  })

  it('refuses a folder with no OpenTrainer skills', async () => {
    await expect(installSkills(root, join(root, 'out'))).rejects.toThrow(/No OpenTrainer skills/)
  })

  it('builds a zip with several entries', () => {
    const zip = buildZip([
      { path: 'a/one.txt', data: Buffer.from('one') },
      { path: 'a\\two.txt', data: Buffer.from('two two two') },
    ])
    expect(Object.fromEntries(readZip(zip))).toEqual({ 'a/one.txt': 'one', 'a/two.txt': 'two two two' })
  })
})
