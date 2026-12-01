import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { buildZip, type ZipEntry } from './zip.js'

/** Command-line flag that starts the app as a stdio MCP server, with no window. */
export const MCP_FLAG = '--mcp'

export function isMcpMode(argv: readonly string[]): boolean {
  return argv.includes(MCP_FLAG)
}

/** `mcpServers` entry for Claude Desktop, Cursor, and other JSON-configured clients. */
export function mcpClientConfig(execPath: string): string {
  const config = {
    mcpServers: {
      'open-trainer': { command: execPath, args: [MCP_FLAG] },
    },
  }
  return JSON.stringify(config, null, 2)
}

function quoteArg(value: string, platform: NodeJS.Platform): string {
  if (/^[\w./:@-]+$/.test(value)) return value
  if (platform === 'win32') return `"${value.replace(/"/g, '\\"')}"`
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** One-line Claude Code registration, user scope so it works in every folder. */
export function claudeCodeCommand(execPath: string, platform: NodeJS.Platform): string {
  return `claude mcp add --scope user open-trainer -- ${quoteArg(execPath, platform)} ${MCP_FLAG}`
}

async function skillFolders(skillsDir: string): Promise<string[]> {
  const entries = await readdir(skillsDir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isDirectory() && /^opentrainer-[a-z0-9-]+$/.test(entry.name))
    .map((entry) => entry.name)
    .sort()
}

/**
 * Copy every opentrainer-* skill folder into `targetDir` (e.g. ~/.claude/skills),
 * replacing older copies of the same skills. Other skills there are left alone.
 */
export async function installSkills(skillsDir: string, targetDir: string): Promise<string[]> {
  const names = await skillFolders(skillsDir)
  if (names.length === 0) throw new Error(`No OpenTrainer skills found in ${skillsDir}`)
  await mkdir(targetDir, { recursive: true })
  for (const name of names) {
    const dest = join(targetDir, name)
    await rm(dest, { recursive: true, force: true })
    await cp(join(skillsDir, name), dest, { recursive: true })
  }
  return names
}

async function filesUnder(root: string, dir = root): Promise<string[]> {
  const out: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await filesUnder(root, path)))
    else if (entry.isFile()) out.push(path)
  }
  return out.sort()
}

/** One `<skill>.zip` per skill in `outDir`, each holding `<skill>/SKILL.md` (for upload in Claude settings). */
export async function writeSkillZips(skillsDir: string, outDir: string): Promise<string[]> {
  const names = await skillFolders(skillsDir)
  if (names.length === 0) throw new Error(`No OpenTrainer skills found in ${skillsDir}`)
  await mkdir(outDir, { recursive: true })
  const written: string[] = []
  for (const name of names) {
    const folder = join(skillsDir, name)
    const entries: ZipEntry[] = []
    for (const file of await filesUnder(folder)) {
      entries.push({ path: `${name}/${relative(folder, file)}`, data: await readFile(file) })
    }
    const zipPath = join(outDir, `${name}.zip`)
    await writeFile(zipPath, buildZip(entries))
    written.push(zipPath)
  }
  return written
}
