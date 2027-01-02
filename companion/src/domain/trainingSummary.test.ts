import { describe, expect, it } from 'vitest'
import {
  buildTrainingSummary,
  checkTrainingWeek,
  mainWorkRanges,
  sessionKind,
} from './trainingSummary.js'

const step = (
  type: 'warmup' | 'steady' | 'recovery' | 'cooldown',
  durationSec: number,
  percentFtp: number | null,
  zone: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null = null,
) => ({
  type,
  durationSec,
  targetWatts: null,
  percentFtp,
  zone,
})

const zones = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 }

describe('buildTrainingSummary', () => {
  it('rolls up load without power-profile samples and marks the planned session hard', () => {
    const summary = buildTrainingSummary({
      ftpWatts: 250,
      workouts: [
        {
          id: 'w-hit',
          name: '4x8 min at 106% FTP',
          steps: [
            step('warmup', 300, 50),
            step('steady', 480, 106),
            step('recovery', 480, 55),
          ],
        },
      ],
      activities: [
        {
          id: 'a1',
          startedAt: '2026-10-20T18:00:00.000Z',
          durationSec: 3600,
          purpose: 'endurance',
          averagePowerWatts: 160,
          workoutId: null,
          sessionLoad: {
            ftpWattsAtSave: 250,
            normalizedPowerWatts: 155,
            intensityFactor: 0.62,
            trainingStressScore: 40,
            timeInZonesSec: { ...zones, 2: 3500 },
          },
          sessionAdherence: null,
        },
        {
          id: 'a2',
          startedAt: '2026-10-22T18:00:00.000Z',
          durationSec: 2400,
          purpose: 'raise VO2',
          averagePowerWatts: 230,
          workoutId: 'w-hit',
          sessionLoad: {
            ftpWattsAtSave: 250,
            normalizedPowerWatts: 210,
            intensityFactor: 0.84,
            trainingStressScore: 70,
            timeInZonesSec: { ...zones, 2: 600, 4: 900, 5: 900 },
          },
          sessionAdherence: { completionRatio: 1, targetAdherence: 0.7 },
          rpe: 9,
          rpeNote: 'Legs, not heart',
        },
      ],
      scheduledRides: [
        {
          id: 's-miss',
          startsAt: '2026-10-21T18:00:00.000Z',
          status: 'planned',
          missed: true,
          purpose: 'endurance',
          workoutId: 'w-easy',
        },
      ],
    })

    expect(summary.activities[0]).not.toHaveProperty('achievedPowerProfile')
    expect(summary.activities.map((a) => a.kind)).toEqual(['easy', 'hard'])
    expect(summary.rollup).toMatchObject({
      tssSum: 110,
      easySec: 4100,
      thresholdSec: 900,
      aboveSec: 900,
      hardSessionCount: 1,
      missedCount: 1,
      lastHard: { id: 'a2', targetAdherence: 0.7, rpe: 9, rpeNote: 'Legs, not heart' },
    })
    // A ride that was not rated says so instead of leaving the field out.
    expect(summary.activities.map((a) => a.rpe)).toEqual([null, 9])
    expect(summary.activities.map((a) => a.rpeNote)).toEqual([null, 'Legs, not heart'])
    expect(summary.activities[1]?.workout?.steps).toHaveLength(3)
  })

  it('reports planned watts and the average held on the main efforts, ignoring warmup bursts', () => {
    const workStart = 300 + 300 + 180 + 3 * (15 + 60)
    const workEnd = workStart + 360
    const achievedPowerProfile = []
    for (let tSec = 0; tSec < workEnd; tSec++) {
      const opener =
        tSec >= 780 &&
        [0, 1, 2].some((rep) => {
          const start = 780 + rep * 75
          return tSec >= start && tSec < start + 15
        })
      achievedPowerProfile.push({
        tSec,
        watts: tSec >= workStart ? 203 : opener ? 400 : 100,
      })
    }

    const summary = buildTrainingSummary({
      ftpWatts: 200,
      workouts: [
        {
          id: 'w-thr',
          name: 'Threshold 3x6 min',
          steps: [
            step('warmup', 300, 50),
            step('warmup', 300, 65),
            step('warmup', 180, 80),
            {
              type: 'repeat',
              count: 3,
              steps: [step('warmup', 15, 120), step('warmup', 60, 50)],
            },
            {
              type: 'steady',
              durationSec: 360,
              targetWatts: 190,
              percentFtp: null,
              zone: null,
            },
          ],
        },
      ],
      activities: [
        {
          id: 'a-thr',
          startedAt: '2026-10-19T16:27:11.344Z',
          durationSec: workEnd,
          purpose: 'threshold',
          averagePowerWatts: 150,
          workoutId: 'w-thr',
          sessionLoad: null,
          sessionAdherence: { completionRatio: 1, targetAdherence: 0.754 },
          achievedPowerProfile,
        },
      ],
      scheduledRides: [],
    })

    expect(summary.activities[0]).not.toHaveProperty('achievedPowerProfile')
    expect(summary.rollup.lastHard).toEqual({
      id: 'a-thr',
      startedAt: '2026-10-19T16:27:11.344Z',
      targetAdherence: 0.754,
      rpe: null,
      rpeNote: null,
      work: { plannedWatts: 190, averageWatts: 203 },
    })
  })
})

describe('buildTrainingSummary heart rate', () => {
  const steps = [
    step('warmup', 600, 50),
    { type: 'repeat' as const, count: 2, steps: [step('steady', 480, 95), step('recovery', 180, 50)] },
  ]
  const activity = (id: string, workoutId: string | null, bpm: number | null) => ({
    id,
    startedAt: `2026-12-0${id}T18:00:00.000Z`,
    durationSec: 1920,
    purpose: null,
    averagePowerWatts: 150,
    workoutId,
    sessionLoad: null,
    sessionAdherence: null,
    achievedPowerProfile: Array.from({ length: 1920 }, (_, tSec) => ({
      tSec,
      watts: 190,
      // The second rep starts at 1260 s.
      hrBpm: bpm === null ? null : tSec >= 1260 ? bpm + 6 : bpm,
    })),
  })

  it('reports reps for a planned ride, the average for a Free Ride, and null without a strap', () => {
    const summary = buildTrainingSummary({
      ftpWatts: 200,
      workouts: [{ id: 'w', name: '2x8 min at 95% FTP', steps }],
      activities: [activity('1', 'w', 150), activity('2', null, 120), activity('3', 'w', null)],
      scheduledRides: [],
    })
    const [planned, free, noStrap] = summary.activities.map((a) => a.heartRate)
    expect(planned?.reps.map((rep) => [rep.plannedWatts, rep.averageBpm])).toEqual([
      [190, 150],
      [190, 156],
    ])
    expect(planned?.drift).toMatchObject({ basis: 'reps', changeBpm: 6 })
    expect(free).toMatchObject({ recordedSec: 1920, reps: [], drift: null })
    expect(noStrap).toBeNull()
  })
})

describe('mainWorkRanges', () => {
  it('takes the hard efforts, not the longer endurance block after them', () => {
    const ranges = mainWorkRanges(
      [step('steady', 360, 95), step('recovery', 240, 45), step('steady', 360, 95), step('steady', 1140, 65)],
      200,
    )
    expect(ranges).toEqual([
      { start: 0, end: 360, watts: 190 },
      { start: 600, end: 960, watts: 190 },
    ])
  })

  it('takes the longest steady work on an easy ride and the Open Step of an FTP test', () => {
    expect(
      mainWorkRanges([step('warmup', 600, 55), step('steady', 2700, 66), step('cooldown', 300, 50)], 200),
    ).toEqual([{ start: 600, end: 3300, watts: 132 }])
    expect(
      mainWorkRanges(
        [
          step('warmup', 600, 50),
          { type: 'open', durationSec: 1200, targetWatts: null, percentFtp: null, zone: null },
          step('cooldown', 600, 45),
        ],
        200,
      ),
    ).toEqual([{ start: 600, end: 1800, watts: null }])
  })
})

describe('sessionKind', () => {
  it('keeps a Zone 2 ride easy when the 15s openers are warmup steps', () => {
    expect(
      sessionKind(
        [
          step('warmup', 300, 50),
          step('warmup', 300, 65),
          step('warmup', 180, 80),
          {
            type: 'repeat',
            count: 3,
            steps: [step('warmup', 15, 120), step('warmup', 60, 50)],
          },
          step('steady', 2400, null, 2),
        ],
        null,
        200,
      ),
    ).toBe('easy')
  })

  it('does not treat a long Open Step as a hard session', () => {
    expect(
      sessionKind(
        [
          step('warmup', 300, 50),
          {
            type: 'open',
            durationSec: 1200,
            targetWatts: null,
            percentFtp: null,
            zone: null,
          },
          step('cooldown', 300, 40),
        ],
        null,
        250,
      ),
    ).toBe('easy')
  })
})

describe('checkTrainingWeek', () => {
  const noon = (day: number) =>
    new Date(2026, 10, day, 12, 0, 0).toISOString()

  const ride = (
    id: string,
    day: number,
    steps: ReturnType<typeof step>[],
  ) => ({
    id,
    startsAt: noon(day),
    status: 'planned' as const,
    workout: { id: `w-${id}`, name: id, steps },
  })

  const run = {
    id: 'run',
    kind: 'run' as const,
    startsAt: new Date(2026, 10, 3, 7, 0, 0).toISOString(),
    allDay: false,
    durationMin: 50,
    label: 'easy 50 min',
  }

  it('applies no coaching rules: adjacent hard days, a third tempo day, and a hard ride on a run day pass', () => {
    const result = checkTrainingWeek({
      ftpWatts: 250,
      blockers: [run],
      rides: [
        ride('hit-a', 3, [step('steady', 480, 106)]),
        ride('hit-b', 4, [step('steady', 480, 106)]),
        ride('hit-c', 5, [step('steady', 480, 106)]),
        ride('tempo-a', 6, [step('steady', 1200, 82)]),
        ride('tempo-b', 7, [step('steady', 1200, 82)]),
        ride('tempo-c', 8, [step('steady', 1200, 82, 3)]),
      ],
    })

    expect(result.violations).toEqual([])
    expect(result.hardCount).toBe(3)
    expect(result.moderateBandCount).toBe(3)
  })

  it('flags steps ERG cannot hold', () => {
    const result = checkTrainingWeek({
      ftpWatts: 250,
      rides: [
        ride('sprints', 2, [step('steady', 10, null, 7), step('steady', 10, 160)]),
      ],
    })
    const text = result.violations.join('\n')
    expect(text).toMatch(/zone 7/)
    expect(text).toMatch(/160% FTP/)
  })

  it('flags a ride overlapping a Blocker, another ride, and two overlapping Blockers', () => {
    const swim = {
      id: 'swim',
      kind: 'swim' as const,
      startsAt: new Date(2026, 10, 3, 7, 30, 0).toISOString(),
      allDay: false,
      durationMin: 45,
      label: null,
    }
    const early = {
      ...ride('spin', 3, [step('steady', 3600, 65)]),
      startsAt: new Date(2026, 10, 3, 7, 15, 0).toISOString(),
    }
    const result = checkTrainingWeek({
      ftpWatts: 250,
      blockers: [run, swim],
      rides: [early, { ...early, id: 'spin-2', workout: { ...early.workout, name: 'spin-2' } }],
    })
    const text = result.violations.join('\n')
    expect(text).toMatch(/overlaps run Blocker/i)
    expect(text).toMatch(/run Blocker "easy 50 min" and swim Blocker overlap/i)
    expect(text).toMatch(/spin-2 overlaps spin/)
  })

  it('reports a Scheduled Ride with no Workout and ignores skipped rides', () => {
    const result = checkTrainingWeek({
      ftpWatts: 250,
      rides: [
        { id: 'orphan', startsAt: noon(2), status: 'planned', workout: null },
        { ...ride('skipped', 3, [step('steady', 10, 200)]), status: 'skipped' },
      ],
    })
    expect(result.violations).toEqual(['Scheduled Ride orphan has no Workout.'])
    expect(result.days).toEqual([])
  })

  it('digests every day in range with ride kind, planned zone time, and Blockers', () => {
    const result = checkTrainingWeek({
      ftpWatts: 250,
      since: new Date(2026, 10, 2, 0, 0, 0).toISOString(),
      until: new Date(2026, 10, 8, 23, 59, 0).toISOString(),
      blockers: [run],
      rides: [
        ride('hit', 3, [
          step('warmup', 600, 50),
          step('steady', 480, 106),
          step('recovery', 480, 55),
          { type: 'open', durationSec: 120, targetWatts: null, percentFtp: null, zone: null },
        ] as ReturnType<typeof step>[]),
        ride('easy', 4, [step('steady', 3600, 65)]),
      ],
    })

    expect(result.days.map((day) => day.date)).toEqual([
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
      '2026-11-08',
    ])
    const tuesday = result.days[1]!
    expect(tuesday.blockers).toMatchObject([{ id: 'run', kind: 'run', sport: true, label: 'easy 50 min' }])
    expect(tuesday.rides).toMatchObject([
      {
        id: 'hit',
        kind: 'hard',
        moderateBand: false,
        durationMin: 28,
        zoneSec: { 1: 600, 2: 480, 3: 0, 4: 0, 5: 480, 6: 0, 7: 0 },
        untargetedSec: 120,
      },
    ])
    expect(result.days[2]!.rides).toMatchObject([{ id: 'easy', kind: 'easy' }])
    expect(result.days[0]!.rides).toEqual([])
  })
})
