import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

export type SkillFingerprints = Record<string, { version: string; sha256: string }>

export const FINGERPRINTS_FILE = 'fingerprints.json'

function filesUnder(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...filesUnder(path))
    else if (entry.isFile()) out.push(path)
  }
  return out.sort()
}

/** Hash of every file in a skill folder (paths and text, line endings normalized). */
export function skillSha256(skillDir: string): string {
  const hash = createHash('sha256')
  for (const file of filesUnder(skillDir)) {
    hash.update(relative(skillDir, file).replace(/\\/g, '/'))
    hash.update('\0')
    hash.update(readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))
    hash.update('\0')
  }
  return hash.digest('hex')
}

export function frontmatterVersion(skillMd: string): string | null {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skillMd)?.[1] ?? ''
  return /^version:\s*(\S+)\s*$/m.exec(frontmatter)?.[1] ?? null
}

export function currentFingerprints(skillsDir: string): SkillFingerprints {
  const out: SkillFingerprints = {}
  const names = readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('opentrainer-'))
    .map((entry) => entry.name)
    .sort()
  for (const name of names) {
    const dir = join(skillsDir, name)
    const version = frontmatterVersion(readFileSync(join(dir, 'SKILL.md'), 'utf8'))
    if (!version) throw new Error(`${name}/SKILL.md has no version in its frontmatter`)
    out[name] = { version, sha256: skillSha256(dir) }
  }
  return out
}

/**
 * Problems with `current` against the recorded fingerprints: a skill whose text
 * changed without a higher version, or records that are out of date.
 */
export function fingerprintProblems(
  recorded: SkillFingerprints,
  current: SkillFingerprints,
): { needsBump: string[]; stale: string[] } {
  const needsBump: string[] = []
  const stale: string[] = []
  for (const [name, now] of Object.entries(current)) {
    const before = recorded[name]
    if (!before) {
      stale.push(name)
      continue
    }
    if (before.sha256 === now.sha256 && before.version === now.version) continue
    if (before.sha256 !== now.sha256 && !(Number(now.version) > Number(before.version))) {
      needsBump.push(name)
    } else {
      stale.push(name)
    }
  }
  for (const name of Object.keys(recorded)) if (!current[name]) stale.push(name)
  return { needsBump, stale }
}

// `npm run skills:fingerprints`: record the current skills after a version bump.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const skillsDir = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'skills')
  const path = join(skillsDir, FINGERPRINTS_FILE)
  let recorded: SkillFingerprints = {}
  try {
    recorded = JSON.parse(readFileSync(path, 'utf8')) as SkillFingerprints
  } catch {
    // First run.
  }
  const { needsBump } = fingerprintProblems(recorded, currentFingerprints(skillsDir))
  if (needsBump.length > 0) {
    console.error(
      `Changed without a higher version: ${needsBump.join(', ')}. Raise "version" in the frontmatter and the "Skill version" line, then run this again.`,
    )
    process.exit(1)
  }
  writeFileSync(path, `${JSON.stringify(currentFingerprints(skillsDir), null, 2)}\n`)
  console.log(`Wrote ${path}`)
}
