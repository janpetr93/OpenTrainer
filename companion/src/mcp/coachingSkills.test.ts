import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { listCoachingSkills, readCoachingSkill } from './coachingSkills.js'

const repoSkills = join(dirname(fileURLToPath(import.meta.url)), '../../../skills')

describe('coaching skills on disk', () => {
  it('lists the repo skills with description and version', async () => {
    const skills = await listCoachingSkills(repoSkills)
    expect(skills.map((skill) => skill.name)).toContain('opentrainer-prescription')
    for (const skill of skills) {
      expect(skill.description).toBeTruthy()
      expect(skill.version).toMatch(/^\d+$/)
    }
  })

  it('reads a listed skill and refuses other names', async () => {
    const text = await readCoachingSkill(repoSkills, 'opentrainer-prescription')
    expect(text).toMatch(/^---\r?\nname: opentrainer-prescription/)
    await expect(readCoachingSkill(repoSkills, '../../companion/.env')).rejects.toThrow(
      /Unknown coaching skill/,
    )
    await expect(readCoachingSkill(repoSkills, 'opentrainer-nope')).rejects.toThrow(
      /Available: .*opentrainer-plan-week/,
    )
  })

  it('ignores folders that are not opentrainer skills and survives a missing folder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ot-skills-'))
    await mkdir(join(dir, 'other-skill'))
    await writeFile(join(dir, 'other-skill', 'SKILL.md'), '---\nname: other-skill\n---\n')
    await mkdir(join(dir, 'opentrainer-empty'))
    expect(await listCoachingSkills(dir)).toEqual([])
    expect(await listCoachingSkills(join(dir, 'missing'))).toEqual([])
  })
})
