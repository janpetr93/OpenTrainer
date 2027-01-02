import { describe, expect, it } from 'vitest'
import {
  checkTrainingWeekToolDescription,
  createWorkoutToolDescription,
  getMmpToolDescription,
  getTrainingSummaryToolDescription,
  serverInstructions,
  workoutStepZoneDescription,
} from './trainingPrompts.js'

const instructions = serverInstructions('/Apps/OpenTrainer/skills', [
  { name: 'opentrainer-prescription', version: '1' },
])

const allCopy = [
  instructions,
  createWorkoutToolDescription,
  getMmpToolDescription,
  getTrainingSummaryToolDescription,
  checkTrainingWeekToolDescription,
  workoutStepZoneDescription,
]

describe('MCP copy', () => {
  it('points to the coaching skills within the first 512 characters', () => {
    const head = instructions.slice(0, 512)
    expect(head).toMatch(/no coaching rules/i)
    expect(head).toContain('opentrainer-prescription')
    expect(head).toContain('get_coaching_skill')
  })

  it('names the bundled skills, their version, and where to install them from', () => {
    expect(instructions).toContain('opentrainer-prescription (version 1)')
    expect(instructions).toContain('/Apps/OpenTrainer/skills')
    expect(instructions).toContain('~/.claude/skills/')
    expect(serverInstructions(null)).not.toMatch(/shipped with this install/)
  })

  it("puts the rider's own coaching instructions first and stops offering the defaults when declined", () => {
    const head = instructions.slice(0, 512)
    expect(head).toMatch(/follow the rider's own coaching instructions/)
    expect(head).toMatch(/default coaching skills/)
    expect(head).toMatch(/no coaching instructions/)
    expect(instructions).toMatch(/Once they decline or use their own, do not offer again/)
    expect(instructions).toMatch(/not if they asked you to stop offering updates/)
  })

  it('describes kind and moderateBand as default labels with their cut-offs', () => {
    for (const copy of [getTrainingSummaryToolDescription, checkTrainingWeekToolDescription]) {
      expect(copy).toMatch(/kind is a default label/)
      expect(copy).toContain('88% FTP or more')
      expect(copy).toContain('76-94% FTP')
      expect(copy).toMatch(/judge from zone time and steps instead/)
    }
  })

  it('explains the heart rate fields so a review does not need raw samples', () => {
    expect(getTrainingSummaryToolDescription).toMatch(/heartRate is null without a strap/)
    expect(getTrainingSummaryToolDescription).toMatch(/steady block of 25\+ min after its first 5 min/)
    expect(getTrainingSummaryToolDescription).toMatch(/percent fewer watts per heartbeat/)
  })

  it("says rpe is the rider's own rating and that null means not rated", () => {
    expect(getTrainingSummaryToolDescription).toMatch(/rpe is the rider's own 1-10 rating/)
    expect(getTrainingSummaryToolDescription).toMatch(/null means the ride was not rated/)
    expect(getTrainingSummaryToolDescription).toMatch(/rpeNote, .* is the rider's own words/)
  })

  it('asks the AI to compare an older installed skill by meaning and let the rider choose', () => {
    expect(instructions).toContain('Skill version N')
    expect(instructions).toMatch(/by meaning, not word for word/)
    expect(instructions).toMatch(/keep theirs, take the new one, or merge/)
    expect(instructions).toMatch(/Never replace a skill without asking/)
    expect(instructions).toContain('(kept local rules)')
  })

  it('states what ERG and zone numbers do', () => {
    expect(createWorkoutToolDescription).toMatch(/middle of its Coggan band/)
    expect(createWorkoutToolDescription).toMatch(/ERG cannot hold zone 6-7/)
    expect(createWorkoutToolDescription).toMatch(/repeats do not nest/)
    expect(createWorkoutToolDescription).toMatch(/open step/)
    expect(workoutStepZoneDescription).toMatch(/cannot hold 6 or 7/)
  })

  it('carries no coaching doctrine', () => {
    for (const copy of allCopy) {
      expect(copy).not.toMatch(/\b(must|always) (use|follow|install)\b/i)
      expect(copy).not.toMatch(/two hard sessions|easy day between|under 75% FTP/i)
      expect(copy).not.toMatch(/15 s at 120%|105-108|88-94|sweet spot/i)
      expect(copy).not.toMatch(/add a repeat|do not lower/i)
    }
  })
})
