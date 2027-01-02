import { COGGAN_ZONES, type PowerZoneId } from './cogganZones.js'
import {
  summarizeHeartRate,
  type HeartRateSummary,
  type WorkRange,
} from './heartRateSummary.js'
import {
  expandStepHoldWattSeries,
  type SessionAdherence,
} from './sessionAdherence.js'
import type { SessionLoad, TimeInZonesSec } from './sessionLoad.js'
import type {
  BlockerKind,
  PowerProfilePoint,
  ScheduledRideStatus,
  WorkoutItem,
  WorkoutStep,
} from './types.js'
import { expandWorkoutItems, workoutDurationSec } from './workoutItems.js'
import {
  blockerWindow,
  isSportBlocker,
  windowsOverlap,
  type TimeWindow,
} from './blocker.js'

/**
 * Cut-offs behind the `kind`, `moderateBand`, and `lastHard.work` labels.
 * They are default labels, not coaching rules: the MCP describes them so a
 * rider's own coaching instructions can judge from zone time instead.
 */
export const SESSION_LABELS = {
  /** A steady step at or above this % FTP makes a planned ride hard. */
  hardSteadyPercent: 88,
  /** Steady work in this % FTP band (inclusive) makes a ride moderate / in the moderate band. */
  moderateBand: [76, 94] as const,
  /** Short bursts: at most this long, at or above this % FTP, at least this many make a ride hard. */
  shortHard: { maxSec: 45, minPercent: 110, minCount: 6 },
  /** Achieved seconds in Z4–Z7 that mark a Free Ride as hard. */
  freeRideHardSec: 300,
} as const

const FREE_RIDE_HARD_SEC = SESSION_LABELS.freeRideHardSec
const HARD_PCT = SESSION_LABELS.hardSteadyPercent
const [BAND_LOW, BAND_HIGH] = SESSION_LABELS.moderateBand
const SHORT = SESSION_LABELS.shortHard

/** Plain-language summary of SESSION_LABELS for tool descriptions. */
export function sessionLabelCutoffs(): string {
  return (
    `kind is a default label: hard = a steady step at ${HARD_PCT}% FTP or more, or ${SHORT.minCount}+ steps of ${SHORT.maxSec} s or less at ${SHORT.minPercent}% or more ` +
    `(a Free Ride: ${FREE_RIDE_HARD_SEC / 60}+ min in Z4–Z7); moderate = steady work at ${BAND_LOW}-${BAND_HIGH}% FTP; otherwise easy. ` +
    'Coaching instructions with other definitions should judge from zone time and steps instead.'
  )
}

export type SessionKind = 'easy' | 'moderate' | 'hard'

export type TrainingSummaryActivityInput = {
  id: string
  startedAt: string
  durationSec: number
  purpose: string | null
  averagePowerWatts: number | null
  workoutId: string | null
  sessionLoad: SessionLoad | null
  sessionAdherence: SessionAdherence | null
  /** Session RPE, 1-10. Null or omitted when the rider did not rate the ride. */
  rpe?: number | null
  /** The rider's own words about the ride. Null or omitted when there are none. */
  rpeNote?: string | null
  /** Read for heart rate and the average on the hard efforts. Omitted from the summary output. */
  achievedPowerProfile?: readonly PowerProfilePoint[] | null
}

export type HardWorkHeld = {
  plannedWatts: number
  /** Null when the Activity has no achieved samples for those steps. */
  averageWatts: number | null
}

export type TrainingSummaryWorkout = {
  id: string
  name: string
  steps: WorkoutItem[]
}

export type TrainingSummaryRide = {
  id: string
  startsAt: string
  status: ScheduledRideStatus
  missed: boolean
  purpose: string | null
  workoutId: string
}

export type TrainingSummaryActivity = {
  id: string
  startedAt: string
  durationSec: number
  purpose: string | null
  averagePowerWatts: number | null
  /** Prescription class. Free Rides use achieved time in Z4–Z7. */
  kind: SessionKind
  normalizedPowerWatts: number | null
  intensityFactor: number | null
  trainingStressScore: number | null
  timeInZonesSec: TimeInZonesSec | null
  adherence: SessionAdherence | null
  /** The rider's 1-10 rating of the whole ride. Null when not rated. */
  rpe: number | null
  /** The rider's own words about the ride. Null when there are none. */
  rpeNote: string | null
  /** Null when the ride has no heart rate samples. */
  heartRate: HeartRateSummary | null
  workout: TrainingSummaryWorkout | null
}

export type TrainingSummaryRollup = {
  activityCount: number
  tssSum: number
  ridesMissingTss: number
  /** Zones 1+2, under 75% FTP. */
  easySec: number
  /** Zone 3, 75–90% FTP. */
  moderateSec: number
  /** Zone 4, 90–105% FTP. */
  thresholdSec: number
  /** Zones 5+6+7, above 105% FTP. */
  aboveSec: number
  hardSessionCount: number
  missedCount: number
  skippedCount: number
  lastHard: {
    id: string
    startedAt: string
    targetAdherence: number | null
    /** The rider's 1-10 rating of that ride. Null when not rated. */
    rpe: number | null
    /** The rider's own words about that ride. Null when there are none. */
    rpeNote: string | null
    /** Main hard efforts. Null on a Free Ride. */
    work: HardWorkHeld | null
  } | null
}

export type TrainingSummary = {
  activities: TrainingSummaryActivity[]
  scheduledRides: TrainingSummaryRide[]
  rollup: TrainingSummaryRollup
}

function zoneMidpointPercent(zone: PowerZoneId): number {
  const band = COGGAN_ZONES.find((z) => z.zone === zone)
  if (!band) return 0
  if (band.maxPercentFtp === null) return band.minPercentFtp * 1.1
  return (band.minPercentFtp + band.maxPercentFtp) / 2
}

/** Percent of FTP a step will demand. Null when it cannot be known. */
export function stepPercentFtp(
  step: WorkoutStep,
  ftpWatts: number | null,
): number | null {
  if (step.percentFtp !== null && step.percentFtp !== undefined) {
    return step.percentFtp
  }
  if (step.zone !== null && step.zone !== undefined) {
    return zoneMidpointPercent(step.zone)
  }
  if (
    step.targetWatts !== null &&
    step.targetWatts !== undefined &&
    ftpWatts !== null &&
    ftpWatts > 0
  ) {
    return (step.targetWatts / ftpWatts) * 100
  }
  return null
}

function stepPlannedWatts(step: WorkoutStep, ftpWatts: number | null): number | null {
  if (step.targetWatts !== null && step.targetWatts !== undefined) {
    return Math.round(step.targetWatts)
  }
  const pct = stepPercentFtp(step, ftpWatts)
  if (pct === null || ftpWatts === null || ftpWatts <= 0) return null
  return Math.round((pct / 100) * ftpWatts)
}

type TargetRange = WorkRange & { watts: number }

function collectWorkRanges(
  steps: readonly WorkoutStep[],
  ftpWatts: number | null,
  include: (step: WorkoutStep, pct: number) => boolean,
): TargetRange[] {
  const ranges: TargetRange[] = []
  let t = 0
  for (const step of steps) {
    const start = t
    t += step.durationSec
    if (step.type !== 'steady') continue
    const pct = stepPercentFtp(step, ftpWatts)
    if (pct === null || !include(step, pct)) continue
    const watts = stepPlannedWatts(step, ftpWatts)
    if (watts === null) continue
    ranges.push({ start, end: t, watts })
  }
  return ranges
}

/** The efforts at the planned watts that take the most time. */
function mostTimeAtOneTarget(ranges: readonly TargetRange[]): TargetRange[] {
  let bestWatts: number | null = null
  let bestSec = -1
  const secondsByWatts = new Map<number, number>()
  for (const range of ranges) {
    const total = (secondsByWatts.get(range.watts) ?? 0) + range.end - range.start
    secondsByWatts.set(range.watts, total)
    if (total > bestSec) {
      bestSec = total
      bestWatts = range.watts
    }
  }
  return ranges.filter((range) => range.watts === bestWatts)
}

/** Main hard efforts: long steps first, else a set of short bursts. Empty when there are none. */
function mainHardRanges(
  steps: readonly WorkoutStep[],
  ftpWatts: number | null,
): TargetRange[] {
  let ranges = collectWorkRanges(
    steps,
    ftpWatts,
    (step, pct) => pct >= HARD_PCT && step.durationSec > SHORT.maxSec,
  )
  if (ranges.length === 0) {
    ranges = collectWorkRanges(
      steps,
      ftpWatts,
      (step, pct) => step.durationSec <= SHORT.maxSec && pct >= SHORT.minPercent,
    )
    if (ranges.length < SHORT.minCount) return []
  }
  return mostTimeAtOneTarget(ranges)
}

function openRanges(steps: readonly WorkoutStep[]): WorkRange[] {
  const ranges: WorkRange[] = []
  let t = 0
  for (const step of steps) {
    if (step.type === 'open') ranges.push({ start: t, end: t + step.durationSec, watts: null })
    t += step.durationSec
  }
  return ranges
}

/**
 * The efforts a ride was about: the hard ones, else the steady work that takes
 * the most time, else its Open Steps (an FTP test).
 */
export function mainWorkRanges(
  items: readonly WorkoutItem[],
  ftpWatts: number | null,
): WorkRange[] {
  const steps = expandWorkoutItems(items)
  const hard = mainHardRanges(steps, ftpWatts)
  if (hard.length > 0) return hard
  const steady = mostTimeAtOneTarget(collectWorkRanges(steps, ftpWatts, () => true))
  return steady.length > 0 ? steady : openRanges(steps)
}

/** Planned watts and average held for the main hard efforts. Warmup bursts are excluded. */
export function hardWorkHeld(
  items: readonly WorkoutItem[],
  ftpWatts: number | null,
  achieved: readonly PowerProfilePoint[] | null | undefined,
): HardWorkHeld | null {
  const chosen = mainHardRanges(expandWorkoutItems(items), ftpWatts)
  if (chosen.length === 0) return null
  const series =
    achieved && achieved.length > 0
      ? expandStepHoldWattSeries([...achieved])
      : []
  let sum = 0
  let count = 0
  for (const range of chosen) {
    const end = Math.min(range.end, series.length)
    for (let t = range.start; t < end; t++) {
      const watts = series[t]
      if (watts === null || watts === undefined) continue
      sum += watts
      count += 1
    }
  }
  return {
    plannedWatts: chosen[0]!.watts,
    averageWatts: count > 0 ? Math.round(sum / count) : null,
  }
}

function leafSteps(items: readonly WorkoutItem[]): WorkoutStep[] {
  const leaves: WorkoutStep[] = []
  for (const item of items) {
    if (item.type === 'repeat') leaves.push(...item.steps)
    else leaves.push(item)
  }
  return leaves
}

export function sessionKind(
  items: readonly WorkoutItem[] | null,
  timeInZonesSec: TimeInZonesSec | null,
  ftpWatts: number | null,
): SessionKind {
  if (items === null) {
    if (!timeInZonesSec) return 'easy'
    const hardSec =
      timeInZonesSec[4] + timeInZonesSec[5] + timeInZonesSec[6] + timeInZonesSec[7]
    return hardSec >= FREE_RIDE_HARD_SEC ? 'hard' : 'easy'
  }

  const steady = expandWorkoutItems(items).filter((step) => step.type === 'steady')
  let hard = false
  let moderate = false
  let shortHard = 0
  for (const step of steady) {
    const pct = stepPercentFtp(step, ftpWatts)
    if (pct === null) continue
    if (pct >= HARD_PCT) hard = true
    if (pct >= BAND_LOW && pct <= BAND_HIGH) moderate = true
    if (step.durationSec <= SHORT.maxSec && pct >= SHORT.minPercent) shortHard += 1
  }
  if (shortHard >= SHORT.minCount) hard = true
  if (hard) return 'hard'
  if (moderate) return 'moderate'
  return 'easy'
}

/** Steady work sits in the 76–94% FTP band (tempo or sweet spot). */
export function inModerateBand(
  items: readonly WorkoutItem[],
  ftpWatts: number | null,
): boolean {
  return expandWorkoutItems(items)
    .filter((step) => step.type === 'steady')
    .some((step) => {
      const pct = stepPercentFtp(step, ftpWatts)
      return pct !== null && pct >= BAND_LOW && pct <= BAND_HIGH
    })
}

/** Steps the trainer cannot execute in ERG. Not coaching rules. */
export function ergViolations(
  workoutName: string,
  items: readonly WorkoutItem[],
): string[] {
  const violations: string[] = []
  for (const step of leafSteps(items)) {
    if (step.zone !== null && step.zone !== undefined && step.zone >= 6) {
      violations.push(
        `${workoutName} uses zone ${step.zone}. ERG cannot hold zone 6 or 7.`,
      )
    }
    if (
      step.percentFtp !== null &&
      step.percentFtp !== undefined &&
      step.percentFtp >= 150
    ) {
      violations.push(
        `${workoutName} has a step at ${step.percentFtp}% FTP. ERG cannot hold a sprint.`,
      )
    }
  }
  return violations
}

function localDateKey(iso: string | number): string {
  const d = new Date(iso)
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${day}`
}

function blockerName(blocker: WeekCheckBlocker): string {
  const label = blocker.label?.trim()
  return label ? `${blocker.kind} Blocker "${label}"` : `${blocker.kind} Blocker`
}

function zoneForPercent(pct: number): PowerZoneId {
  for (const band of COGGAN_ZONES) {
    if (band.maxPercentFtp === null || pct < band.maxPercentFtp) return band.zone
  }
  return 7
}

/** Planned seconds per Coggan zone. Open steps and steps without a target go to untargetedSec. */
export function plannedZoneSec(
  items: readonly WorkoutItem[],
  ftpWatts: number | null,
): { zoneSec: TimeInZonesSec; untargetedSec: number } {
  const zoneSec = emptyZones()
  let untargetedSec = 0
  for (const step of expandWorkoutItems(items)) {
    const pct = step.type === 'open' ? null : stepPercentFtp(step, ftpWatts)
    if (pct === null) untargetedSec += step.durationSec
    else zoneSec[zoneForPercent(pct)] += step.durationSec
  }
  return { zoneSec, untargetedSec }
}

export type WeekCheckRide = {
  id: string
  startsAt: string
  status: ScheduledRideStatus
  workout: TrainingSummaryWorkout | null
}

export type WeekCheckBlocker = {
  id: string
  kind: BlockerKind
  startsAt: string
  allDay: boolean
  durationMin: number | null
  label: string | null
}

export type WeekDigestRide = {
  id: string
  workoutId: string
  workoutName: string
  startsAt: string
  endsAt: string
  durationMin: number
  /** easy / moderate / hard from the planned steady steps (see sessionKind). */
  kind: SessionKind
  /** Steady work at 76–94% FTP (tempo or sweet spot). */
  moderateBand: boolean
  zoneSec: TimeInZonesSec
  untargetedSec: number
}

export type WeekDigestBlocker = {
  id: string
  kind: BlockerKind
  /** run, gym, or swim. */
  sport: boolean
  startsAt: string
  endsAt: string
  allDay: boolean
  label: string | null
}

export type WeekDigestDay = {
  /** Local date, YYYY-MM-DD. */
  date: string
  rides: WeekDigestRide[]
  blockers: WeekDigestBlocker[]
}

export type WeekCheck = {
  hardCount: number
  moderateBandCount: number
  /** Structural problems only: overlaps, missing Workouts, steps ERG cannot hold. */
  violations: string[]
  /** One entry per local day in [since, until]; without bounds, only days that have entries. */
  days: WeekDigestDay[]
}

const MAX_DIGEST_DAYS = 62

function dayKeysBetween(since: string, until: string): string[] {
  const start = new Date(since)
  const end = new Date(until)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return []
  const keys: string[] = []
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  while (cursor.getTime() <= end.getTime() && keys.length < MAX_DIGEST_DAYS) {
    keys.push(localDateKey(cursor.getTime()))
    cursor.setDate(cursor.getDate() + 1)
  }
  return keys
}

/**
 * Week check for planning. Violations are structural; coaching rules
 * (hard-day caps, spacing, sport days) are applied by the caller to `days`.
 */
export function checkTrainingWeek(input: {
  rides: readonly WeekCheckRide[]
  blockers?: readonly WeekCheckBlocker[]
  ftpWatts: number | null
  since?: string
  until?: string
}): WeekCheck {
  const active = input.rides.filter((ride) => ride.status !== 'skipped')
  const violations: string[] = []
  const days = new Map<string, WeekDigestDay>()
  const dayFor = (key: string): WeekDigestDay => {
    let day = days.get(key)
    if (!day) {
      day = { date: key, rides: [], blockers: [] }
      days.set(key, day)
    }
    return day
  }
  if (input.since && input.until) {
    for (const key of dayKeysBetween(input.since, input.until)) dayFor(key)
  }

  const blockerWindows: Array<{ blocker: WeekCheckBlocker; window: TimeWindow }> = []
  for (const blocker of input.blockers ?? []) {
    let window: TimeWindow
    try {
      window = blockerWindow(blocker)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      violations.push(`Blocker ${blocker.id} ${message}`)
      continue
    }
    blockerWindows.push({ blocker, window })
    dayFor(localDateKey(window.startMs)).blockers.push({
      id: blocker.id,
      kind: blocker.kind,
      sport: isSportBlocker(blocker.kind),
      startsAt: new Date(window.startMs).toISOString(),
      endsAt: new Date(window.endMs).toISOString(),
      allDay: blocker.allDay,
      label: blocker.label,
    })
  }

  for (let i = 0; i < blockerWindows.length; i++) {
    for (let j = i + 1; j < blockerWindows.length; j++) {
      const left = blockerWindows[i]!
      const right = blockerWindows[j]!
      if (!windowsOverlap(left.window, right.window)) continue
      violations.push(
        `${blockerName(left.blocker)} and ${blockerName(right.blocker)} overlap.`,
      )
    }
  }

  let hardCount = 0
  let moderateBandCount = 0
  const rideWindows: Array<{ name: string; window: TimeWindow }> = []
  for (const ride of active) {
    if (!ride.workout) {
      violations.push(`Scheduled Ride ${ride.id} has no Workout.`)
      continue
    }
    const startMs = Date.parse(ride.startsAt)
    if (Number.isNaN(startMs)) {
      violations.push(`Scheduled Ride ${ride.id} has an invalid startsAt.`)
      continue
    }
    violations.push(...ergViolations(ride.workout.name, ride.workout.steps))

    const durationSec = workoutDurationSec(ride.workout.steps)
    const window: TimeWindow = {
      startMs,
      endMs: startMs + Math.max(durationSec, 1) * 1000,
    }
    const kind = sessionKind(ride.workout.steps, null, input.ftpWatts)
    const moderateBand = inModerateBand(ride.workout.steps, input.ftpWatts)
    if (kind === 'hard') hardCount += 1
    if (moderateBand) moderateBandCount += 1

    for (const item of blockerWindows) {
      if (windowsOverlap(window, item.window)) {
        violations.push(`${ride.workout.name} overlaps ${blockerName(item.blocker)}.`)
      }
    }
    for (const other of rideWindows) {
      if (windowsOverlap(window, other.window)) {
        violations.push(`${ride.workout.name} overlaps ${other.name}.`)
      }
    }
    rideWindows.push({ name: ride.workout.name, window })

    dayFor(localDateKey(startMs)).rides.push({
      id: ride.id,
      workoutId: ride.workout.id,
      workoutName: ride.workout.name,
      startsAt: new Date(window.startMs).toISOString(),
      endsAt: new Date(window.endMs).toISOString(),
      durationMin: Math.round(durationSec / 60),
      kind,
      moderateBand,
      ...plannedZoneSec(ride.workout.steps, input.ftpWatts),
    })
  }

  const ordered = [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
  for (const day of ordered) {
    day.rides.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    day.blockers.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  }
  return { hardCount, moderateBandCount, violations, days: ordered }
}

function emptyZones(): TimeInZonesSec {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 }
}

export function buildTrainingSummary(input: {
  activities: readonly TrainingSummaryActivityInput[]
  workouts: readonly TrainingSummaryWorkout[]
  scheduledRides: readonly TrainingSummaryRide[]
  ftpWatts: number | null
}): TrainingSummary {
  const workoutById = new Map(input.workouts.map((workout) => [workout.id, workout]))
  const zones = emptyZones()
  let tssSum = 0
  let ridesMissingTss = 0
  let lastHard: TrainingSummaryRollup['lastHard'] = null

  const activities = [...input.activities]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((activity): TrainingSummaryActivity => {
      const workout = activity.workoutId
        ? (workoutById.get(activity.workoutId) ?? null)
        : null
      const load = activity.sessionLoad
      if (load) {
        for (const zone of [1, 2, 3, 4, 5, 6, 7] as const) {
          zones[zone] += load.timeInZonesSec[zone]
        }
        if (load.trainingStressScore === null) ridesMissingTss += 1
        else tssSum += load.trainingStressScore
      } else {
        ridesMissingTss += 1
      }
      const kind = sessionKind(
        workout ? workout.steps : null,
        load?.timeInZonesSec ?? null,
        input.ftpWatts,
      )
      const ftpWatts = load?.ftpWattsAtSave ?? input.ftpWatts
      if (kind === 'hard') {
        lastHard = {
          id: activity.id,
          startedAt: activity.startedAt,
          targetAdherence: activity.sessionAdherence?.targetAdherence ?? null,
          rpe: activity.rpe ?? null,
          rpeNote: activity.rpeNote ?? null,
          work: workout
            ? hardWorkHeld(workout.steps, ftpWatts, activity.achievedPowerProfile)
            : null,
        }
      }
      return {
        id: activity.id,
        startedAt: activity.startedAt,
        durationSec: activity.durationSec,
        purpose: activity.purpose,
        averagePowerWatts: activity.averagePowerWatts,
        kind,
        normalizedPowerWatts: load?.normalizedPowerWatts ?? null,
        intensityFactor: load?.intensityFactor ?? null,
        trainingStressScore: load?.trainingStressScore ?? null,
        timeInZonesSec: load?.timeInZonesSec ?? null,
        adherence: activity.sessionAdherence,
        rpe: activity.rpe ?? null,
        rpeNote: activity.rpeNote ?? null,
        heartRate: summarizeHeartRate(
          activity.achievedPowerProfile,
          workout ? mainWorkRanges(workout.steps, ftpWatts) : [],
        ),
        workout,
      }
    })

  const hardSessionCount = activities.filter((activity) => activity.kind === 'hard').length

  return {
    activities,
    scheduledRides: [...input.scheduledRides],
    rollup: {
      activityCount: activities.length,
      tssSum: Math.round(tssSum * 100) / 100,
      ridesMissingTss,
      easySec: zones[1] + zones[2],
      moderateSec: zones[3],
      thresholdSec: zones[4],
      aboveSec: zones[5] + zones[6] + zones[7],
      hardSessionCount,
      missedCount: input.scheduledRides.filter((ride) => ride.missed).length,
      skippedCount: input.scheduledRides.filter((ride) => ride.status === 'skipped')
        .length,
      lastHard,
    },
  }
}
