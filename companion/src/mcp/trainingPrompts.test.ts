import { describe, expect, it } from 'vitest'
import {
  createWorkoutToolDescription,
  getMmpToolDescription,
  getTrainingSummaryToolDescription,
  serverInstructions,
  workoutStepZoneDescription,
} from './trainingPrompts.js'

const allCopy = [
  serverInstructions,
  createWorkoutToolDescription,
  getMmpToolDescription,
  getTrainingSummaryToolDescription,
  workoutStepZoneDescription,
]

describe('MCP copy', () => {
  it('points to the coaching skills within the first 512 characters', () => {
    const head = serverInstructions.slice(0, 512)
    expect(head).toMatch(/no coaching rules/i)
    expect(head).toContain('opentrainer-prescription')
    expect(head).toContain('get_training_summary')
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
      expect(copy).not.toMatch(/two hard sessions|easy day between|under 75% FTP/i)
      expect(copy).not.toMatch(/15 s at 120%|105-108|88-94|sweet spot/i)
      expect(copy).not.toMatch(/add a repeat|do not lower/i)
    }
  })
})
