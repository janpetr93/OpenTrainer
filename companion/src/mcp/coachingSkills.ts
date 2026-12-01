import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Coaching skills are folders named opentrainer-<name> holding a SKILL.md. */
const SKILL_NAME = /^opentrainer-[a-z0-9-]+$/

export type CoachingSkillInfo = {
  name: string
  description: string | null
  version: string | null
  /** Absolute path of the skill folder. */
  path: string
}

function frontmatterField(text: string, key: string): string | null {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1]
  if (!frontmatter) return null
  return new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(frontmatter)?.[1]?.trim() ?? null
}

/** The skills in `skillsDir`, sorted by name. Empty when the folder is missing. */
export async function listCoachingSkills(skillsDir: string): Promise<CoachingSkillInfo[]> {
  let names: string[]
  try {
    names = (await readdir(skillsDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && SKILL_NAME.test(entry.name))
      .map((entry) => entry.name)
  } catch {
    return []
  }
  const skills: CoachingSkillInfo[] = []
  for (const name of names.sort()) {
    const path = join(skillsDir, name)
    let text: string
    try {
      text = await readFile(join(path, 'SKILL.md'), 'utf8')
    } catch {
      continue
    }
    skills.push({
      name,
      description: frontmatterField(text, 'description'),
      version: frontmatterField(text, 'version'),
      path,
    })
  }
  return skills
}

/** SKILL.md text for one skill. Only names from the listing are accepted. */
export async function readCoachingSkill(skillsDir: string, name: string): Promise<string> {
  const skills = await listCoachingSkills(skillsDir)
  const skill = skills.find((entry) => entry.name === name)
  if (!skill) {
    const known = skills.map((entry) => entry.name).join(', ') || 'none'
    throw new Error(`Unknown coaching skill "${name}". Available: ${known}.`)
  }
  return readFile(join(skill.path, 'SKILL.md'), 'utf8')
}
