import { describe, expect, it } from 'vitest'
import { summarizeHeartRate, type WorkRange } from './heartRateSummary.js'
import type { PowerProfilePoint } from './types.js'

/** 1 Hz samples from [seconds, watts, bpm] blocks. */
function ride(...blocks: [number, number, number | null][]): PowerProfilePoint[] {
  const points: PowerProfilePoint[] = []
  for (const [seconds, watts, hrBpm] of blocks) {
    for (let i = 0; i < seconds; i++) points.push({ tSec: points.length, watts, hrBpm })
  }
  return points
}

const effort = (start: number, seconds: number, watts: number | null = 190): WorkRange => ({
  start,
  end: start + seconds,
  watts,
})

describe('summarizeHeartRate', () => {
  it('is null without heart rate, including a strap that only sent zeros', () => {
    expect(summarizeHeartRate(null, [])).toBeNull()
    expect(summarizeHeartRate(ride([60, 150, null]), [effort(0, 60)])).toBeNull()
    expect(summarizeHeartRate(ride([60, 150, 0]), [])).toBeNull()
  })

  it('averages the ride over the seconds that have heart rate', () => {
    expect(summarizeHeartRate(ride([60, 150, 120], [30, 150, 0], [60, 150, 140]), [])).toEqual({
      averageBpm: 130,
      maxBpm: 140,
      recordedSec: 120,
      reps: [],
      drift: null,
    })
  })

  it('reports each rep and the drift from the first to the last', () => {
    const summary = summarizeHeartRate(
      ride([300, 100, 110], [480, 190, 150], [180, 100, 130], [480, 190, 156], [180, 100, 130], [480, 190, 160]),
      [effort(300, 480), effort(960, 480), effort(1620, 480)],
    )
    expect(summary?.reps.map((rep) => [rep.startSec, rep.averageWatts, rep.averageBpm])).toEqual([
      [300, 190, 150],
      [960, 190, 156],
      [1620, 190, 160],
    ])
    // 1 − (190 / 160) / (190 / 150)
    expect(summary?.drift).toEqual({
      basis: 'reps',
      startBpm: 150,
      endBpm: 160,
      changeBpm: 10,
      decouplingPercent: 6.3,
    })
  })

  it('shows a rep that was cut short but keeps it out of the drift', () => {
    const summary = summarizeHeartRate(
      ride([480, 190, 150], [180, 100, 130], [480, 190, 158], [180, 100, 130], [200, 190, 145]),
      [effort(0, 480), effort(660, 480), effort(1320, 480), effort(1980, 480)],
    )
    expect(summary?.reps).toHaveLength(3)
    expect(summary?.reps[2]).toMatchObject({ plannedSec: 480, riddenSec: 200, averageBpm: 145 })
    expect(summary?.drift).toMatchObject({ startBpm: 150, endBpm: 158 })
  })

  it('has no drift when only one of several reps was finished', () => {
    const summary = summarizeHeartRate(ride([1800, 190, 150], [300, 100, 130], [400, 190, 155]), [
      effort(0, 1800),
      effort(2100, 1800),
    ])
    expect(summary?.reps).toHaveLength(2)
    expect(summary?.drift).toBeNull()
  })

  it('splits one steady block into halves after heart rate has settled', () => {
    const summary = summarizeHeartRate(
      ride([600, 100, 100], [300, 130, 110], [1200, 130, 130], [1200, 130, 136], [300, 80, 110]),
      [effort(600, 2700, 130)],
    )
    expect(summary?.reps).toHaveLength(1)
    expect(summary?.drift).toEqual({
      basis: 'halves',
      startBpm: 130,
      endBpm: 136,
      changeBpm: 6,
      decouplingPercent: 4.4,
    })
  })

  it('compares watts per beat, so easing off does not hide the drift', () => {
    const drift = summarizeHeartRate(ride([300, 150, 120], [900, 150, 140], [900, 135, 140]), [
      effort(0, 2100, 150),
    ])?.drift
    expect(drift).toMatchObject({ changeBpm: 0, decouplingPercent: 10 })
  })

  it('has no drift on a short steady block', () => {
    expect(summarizeHeartRate(ride([1400, 130, 125]), [effort(0, 1400)])?.drift).toBeNull()
  })

  it('leaves a rep average empty when heart rate dropped out for much of it', () => {
    const summary = summarizeHeartRate(
      ride([300, 190, 150], [180, 190, null], [180, 100, 130], [400, 190, 155], [80, 190, null]),
      [effort(0, 480), effort(660, 480)],
    )
    expect(summary?.reps[0]).toMatchObject({ averageWatts: 190, averageBpm: null, maxBpm: null })
    expect(summary?.reps[1]).toMatchObject({ averageBpm: 155 })
    expect(summary?.drift).toBeNull()
  })

  it('reads 30/15 s bursts as one rep per set, with watts from the bursts only', () => {
    const set = (bpm: number) =>
      Array.from({ length: 13 }, (): [number, number, number][] => [
        [30, 240, bpm],
        [15, 120, bpm],
      ]).flat()
    const setSec = 13 * 45
    const bursts = (start: number) =>
      Array.from({ length: 13 }, (_, i) => effort(start + i * 45, 30, 240))
    const summary = summarizeHeartRate(ride(...set(160), [180, 100, 140], ...set(168)), [
      ...bursts(0),
      ...bursts(setSec + 180),
    ])
    expect(summary?.reps).toHaveLength(2)
    expect(summary?.reps[0]).toEqual({
      startSec: 0,
      plannedSec: setSec - 15,
      riddenSec: setSec - 15,
      plannedWatts: 240,
      averageWatts: 240,
      averageBpm: 160,
      maxBpm: 160,
      bursts: 13,
    })
    expect(summary?.drift).toMatchObject({ basis: 'reps', changeBpm: 8 })
  })
})
