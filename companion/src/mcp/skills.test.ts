import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const skillsDir = join(here, '../../../skills')
const serverSource = readFileSync(join(here, 'server.ts'), 'utf8')

const toolNames = new Set(
  [...serverSource.matchAll(/registerTool\(\s*'([a-z_]+)'/g)].map((m) => m[1]!),
)

const skills = readdirSync(skillsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => {
    const text = readFileSync(join(skillsDir, entry.name, 'SKILL.md'), 'utf8')
    const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? ''
    const field = (key: string) =>
      new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(frontmatter)?.[1]?.trim() ?? null
    return { dir: entry.name, text, name: field('name'), description: field('description') }
  })

/** Backticked snake_case words that start like an MCP tool verb. */
function mentionedTools(text: string): string[] {
  return [
    ...text.matchAll(
      /`((?:get|set|list|create|update|delete|clear|skip|reschedule|check)_[a-z_]+)`/g,
    ),
  ].map((m) => m[1]!)
}

describe('skills/', () => {
  it('finds the MCP tools and the skills', () => {
    expect(toolNames.size).toBeGreaterThan(10)
    expect(skills.map((skill) => skill.dir)).toContain('opentrainer-prescription')
  })

  it('lists every skill in INSTALL.md', () => {
    const install = readFileSync(join(here, '../../../INSTALL.md'), 'utf8')
    for (const skill of skills) expect(install).toContain(`\`${skill.dir}\``)
  })

  it.each(skills.map((skill) => [skill.dir, skill] as const))(
    '%s has frontmatter matching its folder',
    (dir, skill) => {
      expect(skill.name).toBe(dir)
      expect(skill.description?.length ?? 0).toBeGreaterThan(40)
    },
  )

  it.each(skills.map((skill) => [skill.dir, skill] as const))(
    '%s mentions only tools the MCP server registers',
    (_dir, skill) => {
      const unknown = mentionedTools(skill.text).filter((name) => !toolNames.has(name))
      expect(unknown).toEqual([])
    },
  )

  it.each(skills.map((skill) => [skill.dir, skill] as const))(
    '%s refers only to skills that exist',
    (_dir, skill) => {
      const names = new Set(skills.map((s) => s.dir))
      const referenced = [...skill.text.matchAll(/`(opentrainer-[a-z-]+)`/g)].map((m) => m[1]!)
      expect(referenced.filter((name) => !names.has(name))).toEqual([])
    },
  )
})
