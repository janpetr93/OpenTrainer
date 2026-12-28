import type { PowerProfilePoint } from './types.js'

/**
 * How the summary reads heart rate. Measurement rules, not coaching rules:
 * heart rate answers a change in power over minutes, and straps drop out.
 */
export const HEART_RATE_RULES = {
  /** Efforts this short, with gaps this short, are over before HR answers: read them as one set. */
  setJoinSec: 45,
  /** Share of a window's ridden seconds that need HR before its average is reported. */
  minCoverage: 0.8,
  /** Share of a rep that must be ridden before it counts for drift. */
  minRepRidden: 0.9,
  /** Left out at the start of a single steady block, while HR climbs to the effort. */
  settleSec: 300,
  /** Shortest steady block, after settling, that is split into halves for drift. */
  minSteadySec: 1200,
} as const

/** Planned seconds [start, end) of one effort. `watts` is null on an Open Step. */
export type WorkRange = { start: number; end: number; watts: number | null }

export type HeartRateRep = {
  startSec: number
  plannedSec: number
  /** Shorter than plannedSec when the ride stopped inside the rep. */
  riddenSec: number
  /** Null on an Open Step. */
  plannedWatts: number | null
  averageWatts: number | null
  /** Null when HR is missing for more than a fifth of the rep. */
  averageBpm: number | null
  maxBpm: number | null
  /** Number of short efforts when the rep is a set such as 13 × 30 s / 15 s. */
  bursts?: number
}

export type HeartRateDrift = {
  /** First to last fully ridden rep, or first to second half of one steady block. */
  basis: 'reps' | 'halves'
  startBpm: number
  endBpm: number
  changeBpm: number
  /** Percent fewer watts per heartbeat at the end than at the start. Null without power. */
  decouplingPercent: number | null
}

export type HeartRateSummary = {
  averageBpm: number
  maxBpm: number
  /** Seconds with a heart rate sample; compare with the ride's durationSec. */
  recordedSec: number
  /** Main efforts that were ridden. Empty on a Free Ride. */
  reps: HeartRateRep[]
  drift: HeartRateDrift | null
}

type Second = { watts: number | null; bpm: number | null }

/** Samples by elapsed second. The last sample of a second wins; gaps stay empty. */
function indexBySecond(profile: readonly PowerProfilePoint[]): (Second | undefined)[] {
  const seconds: (Second | undefined)[] = []
  for (const point of profile) {
    if (!Number.isInteger(point.tSec) || point.tSec < 0) continue
    // A strap that lost contact reports 0 bpm.
    const bpm = point.hrBpm != null && point.hrBpm > 0 ? point.hrBpm : null
    seconds[point.tSec] = { watts: point.watts, bpm }
  }
  return seconds
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function rounded(value: number | null): number | null {
  return value === null ? null : Math.round(value)
}

type WindowRead = {
  riddenSec: number
  averageWatts: number | null
  averageBpm: number | null
  maxBpm: number | null
}

/** Heart rate over [start, end); watts over `efforts` only, so gaps in a set do not dilute them. */
function readWindow(
  seconds: readonly (Second | undefined)[],
  start: number,
  end: number,
  efforts: readonly WorkRange[],
): WindowRead {
  const ridden = seconds.slice(start, end).filter((second) => second !== undefined)
  const bpm = ridden.flatMap((second) => (second.bpm === null ? [] : [second.bpm]))
  const watts = efforts.flatMap((effort) =>
    seconds
      .slice(Math.max(start, effort.start), Math.min(end, effort.end))
      .flatMap((second) => (second == null || second.watts === null ? [] : [second.watts])),
  )
  const covered =
    bpm.length > 0 && bpm.length >= ridden.length * HEART_RATE_RULES.minCoverage
  return {
    riddenSec: ridden.length,
    averageWatts: mean(watts),
    averageBpm: covered ? mean(bpm) : null,
    maxBpm: covered ? bpm.reduce((max, value) => Math.max(max, value), 0) : null,
  }
}

/** One group per rep; short efforts with short gaps between them share a group. */
function groupIntoReps(ranges: readonly WorkRange[]): WorkRange[][] {
  const { setJoinSec } = HEART_RATE_RULES
  const short = (range: WorkRange) => range.end - range.start <= setJoinSec
  const groups: WorkRange[][] = []
  for (const range of ranges) {
    const group = groups[groups.length - 1]
    const previous = group?.[group.length - 1]
    if (
      group &&
      previous &&
      short(previous) &&
      short(range) &&
      range.start - previous.end <= setJoinSec
    ) {
      group.push(range)
    } else {
      groups.push([range])
    }
  }
  return groups
}

function driftBetween(
  basis: HeartRateDrift['basis'],
  start: WindowRead,
  end: WindowRead,
): HeartRateDrift | null {
  if (start.averageBpm === null || end.averageBpm === null) return null
  const startBpm = Math.round(start.averageBpm)
  const endBpm = Math.round(end.averageBpm)
  const startRatio = (start.averageWatts ?? 0) / start.averageBpm
  const decoupling =
    startRatio > 0 && end.averageWatts !== null
      ? (1 - end.averageWatts / end.averageBpm / startRatio) * 100
      : null
  return {
    basis,
    startBpm,
    endBpm,
    changeBpm: endBpm - startBpm,
    decouplingPercent: decoupling === null ? null : Math.round(decoupling * 10) / 10,
  }
}

/**
 * Average, per-rep, and drift heart rate for one Activity.
 * `efforts` are the planned main efforts in ride order; pass none for a Free Ride.
 * Null when the ride has no heart rate.
 */
export function summarizeHeartRate(
  profile: readonly PowerProfilePoint[] | null | undefined,
  efforts: readonly WorkRange[],
): HeartRateSummary | null {
  const seconds = indexBySecond(profile ?? [])
  const bpm = seconds.flatMap((second) => (second?.bpm == null ? [] : [second.bpm]))
  const averageBpm = mean(bpm)
  if (averageBpm === null) return null

  const planned = groupIntoReps(efforts)
  const reps = planned
    .map((group) => {
      const start = group[0]!.start
      const end = group[group.length - 1]!.end
      return { group, start, end, read: readWindow(seconds, start, end, group) }
    })
    .filter((rep) => rep.read.riddenSec > 0)

  let drift: HeartRateDrift | null = null
  if (planned.length === 1 && reps.length === 1) {
    const { group, start, end, read } = reps[0]!
    const from = start + HEART_RATE_RULES.settleSec
    const to = Math.min(end, start + read.riddenSec)
    if (to - from >= HEART_RATE_RULES.minSteadySec) {
      const middle = Math.floor((from + to) / 2)
      drift = driftBetween(
        'halves',
        readWindow(seconds, from, middle, group),
        readWindow(seconds, middle, to, group),
      )
    }
  } else {
    const full = reps.filter(
      (rep) =>
        rep.read.averageBpm !== null &&
        rep.read.riddenSec >= (rep.end - rep.start) * HEART_RATE_RULES.minRepRidden,
    )
    if (full.length >= 2) {
      drift = driftBetween('reps', full[0]!.read, full[full.length - 1]!.read)
    }
  }

  return {
    averageBpm: Math.round(averageBpm),
    maxBpm: bpm.reduce((max, value) => Math.max(max, value), 0),
    recordedSec: bpm.length,
    reps: reps.map(({ group, start, end, read }) => ({
      startSec: start,
      plannedSec: end - start,
      riddenSec: read.riddenSec,
      plannedWatts: group[0]!.watts,
      averageWatts: rounded(read.averageWatts),
      averageBpm: rounded(read.averageBpm),
      maxBpm: read.maxBpm,
      ...(group.length > 1 ? { bursts: group.length } : {}),
    })),
    drift,
  }
}
