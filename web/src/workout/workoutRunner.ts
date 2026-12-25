import type {
  PowerProfilePoint,
  Workout,
  WorkoutStep,
  WorkoutStepType,
} from '../api'
import {
  buildPlannedPowerProfile,
  truncatePowerProfile,
} from '../domain/plannedPowerProfile'
import { expandWorkoutItems } from '../domain/workoutItems'
import { resolveStepWatts, workoutNeedsFtp } from '../domain/resolveTarget'
import {
  DEFAULT_INTENSITY_PERCENT,
  FLAT_GRADE_PERCENT,
  applyIntensityToProfile,
  clampFreeRideGradePercent,
  clampFreeRideTargetWatts,
  clampIntensityPercent,
  freeRideTargetProfile,
  scaleTargetWatts,
  type FreeRideTargetChange,
  type IntensityChange,
} from '../domain/rideIntensity'

export type RideProgress = {
  elapsedSec: number
  freeRide: boolean
  freeRideFromSec: number | null
  workoutId: string | null
  ftpWatts: number | null
  intensityPercent: number
  intensityChanges: IntensityChange[]
  freeRideTargetWatts: number | null
  freeRideTargetChanges: FreeRideTargetChange[]
  freeRideGradePercent: number
}

export type RunnerStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'completed'
  | 'stopped'

export type RunnerSnapshot = {
  status: RunnerStatus
  workoutId: string | null
  workoutName: string | null
  stepIndex: number
  stepCount: number
  stepType: WorkoutStepType | null
  /** Planned watts of the active step before Ride Intensity; null in a Free Ride. */
  stepPlannedWatts: number | null
  /**
   * Target the trainer should hold: planned × Ride Intensity in a Workout,
   * the watts held in a Free Ride (null while riding the gradient).
   */
  stepTargetWatts: number | null
  /**
   * Road gradient the trainer should simulate instead of holding watts: 0 in
   * an Open Step, the rider's gradient in a Free Ride. Null while a target is
   * held in ERG.
   */
  simulationGradePercent: number | null
  /** Ride Intensity percent (100 = as planned; always 100 in a Free Ride). */
  intensityPercent: number
  stepRemainingSec: number
  elapsedSec: number
  totalSec: number
  /** True when the active step target changed (start / skip / auto-advance). */
  targetChanged: boolean
  /** The trainer rejected the simulation it should be in, so it stayed in ERG. */
  simulationBlocked: boolean
  /**
   * Elapsed second where a Workout continued as a Free Ride (button, last
   * step skipped, or plan ended); null otherwise. The ride and its recording
   * carry on until Stop.
   */
  freeRideFromSec: number | null
}

type FlatWorkout = Omit<Workout, 'steps'> & { steps: WorkoutStep[] }

type Internal = {
  workout: FlatWorkout | null
  /** Unstructured ride — no steps; stop ends the Activity. */
  freeRide: boolean
  ftpWatts: number | null
  status: RunnerStatus
  stepIndex: number
  /** Elapsed workout time excluding pauses. */
  elapsedSec: number
  /** Wall clock when the current running segment started. */
  segmentStartedAtMs: number
  /** Elapsed at the start of the current running segment. */
  elapsedAtSegmentStart: number
  targetChanged: boolean
  /** Planned step corners (current FTP at Start) on the elapsed timeline. */
  plannedProfile: PowerProfilePoint[]
  intensityPercent: number
  intensityChanges: IntensityChange[]
  /** Watts held in ERG, or null while the trainer simulates the gradient. */
  freeRideTargetWatts: number | null
  freeRideTargetChanges: FreeRideTargetChange[]
  /** Kept while watts are held, so letting go returns to the same road. */
  freeRideGradePercent: number
  /** Set when a Workout continued as a Free Ride; the plan ends here. */
  freeRideFromSec: number | null
  simulationRejected: boolean
}

function stepIndexAt(steps: WorkoutStep[], elapsedSec: number): number {
  let startSec = 0
  for (let i = 0; i < steps.length; i++) {
    const endSec = startSec + steps[i]!.durationSec
    if (elapsedSec < endSec) return i
    startSec = endSec
  }
  return Math.max(0, steps.length - 1)
}

function totalDuration(steps: WorkoutStep[]): number {
  return steps.reduce((sum, s) => sum + s.durationSec, 0)
}

function stepBounds(steps: WorkoutStep[], stepIndex: number): {
  startSec: number
  endSec: number
  step: WorkoutStep
} {
  let startSec = 0
  for (let i = 0; i < stepIndex; i++) {
    startSec += steps[i]!.durationSec
  }
  const step = steps[stepIndex]!
  return { startSec, endSec: startSec + step.durationSec, step }
}

function resolvedTarget(
  step: WorkoutStep,
  ftpWatts: number | null,
): number | null {
  return resolveStepWatts(step, ftpWatts)
}

function idleState(): Internal {
  return {
    workout: null,
    freeRide: false,
    ftpWatts: null,
    status: 'idle',
    stepIndex: 0,
    elapsedSec: 0,
    segmentStartedAtMs: 0,
    elapsedAtSegmentStart: 0,
    targetChanged: false,
    plannedProfile: [],
    intensityPercent: DEFAULT_INTENSITY_PERCENT,
    intensityChanges: [],
    freeRideTargetWatts: null,
    freeRideTargetChanges: [],
    freeRideGradePercent: FLAT_GRADE_PERCENT,
    freeRideFromSec: null,
    simulationRejected: false,
  }
}

const IDLE_SNAPSHOT: RunnerSnapshot = {
  status: 'idle',
  workoutId: null,
  workoutName: null,
  stepIndex: 0,
  stepCount: 0,
  stepType: null,
  stepPlannedWatts: null,
  stepTargetWatts: null,
  simulationGradePercent: null,
  intensityPercent: DEFAULT_INTENSITY_PERCENT,
  stepRemainingSec: 0,
  elapsedSec: 0,
  totalSec: 0,
  targetChanged: false,
  simulationBlocked: false,
  freeRideFromSec: null,
}

/** Record a change at an elapsed second; a second change in that second wins. */
function pushChange<T extends { tSec: number }>(changes: T[], change: T): T[] {
  const last = changes[changes.length - 1]
  if (last && last.tSec === change.tSec) {
    return [...changes.slice(0, -1), change]
  }
  return [...changes, change]
}

export class WorkoutRunner {
  private state: Internal = idleState()

  getSnapshot(): RunnerSnapshot {
    const {
      workout,
      freeRide,
      status,
      stepIndex,
      elapsedSec,
      targetChanged,
      ftpWatts,
      intensityPercent,
      freeRideTargetWatts,
    } = this.state
    if (status === 'idle') return { ...IDLE_SNAPSHOT }

    if (freeRide) {
      const onGradient = freeRideTargetWatts === null
      return {
        ...IDLE_SNAPSHOT,
        status,
        workoutName: 'Free Ride',
        stepTargetWatts: freeRideTargetWatts,
        simulationGradePercent: onGradient
          ? this.state.freeRideGradePercent
          : null,
        simulationBlocked: onGradient && this.state.simulationRejected,
        elapsedSec: Math.floor(elapsedSec),
        targetChanged,
        freeRideFromSec: this.state.freeRideFromSec,
      }
    }

    if (!workout) return { ...IDLE_SNAPSHOT }

    const steps = workout.steps
    const totalSec = totalDuration(steps)
    const finished = status === 'completed' || status === 'stopped'
    const step = finished
      ? steps[Math.min(stepIndex, steps.length - 1)]!
      : stepBounds(steps, stepIndex).step
    const planned = resolvedTarget(step, ftpWatts)
    const target =
      planned === null ? null : scaleTargetWatts(planned, intensityPercent)
    const base = {
      status,
      workoutId: workout.id,
      workoutName: workout.name,
      stepIndex,
      stepCount: steps.length,
      stepType: step.type,
      stepPlannedWatts: planned,
      stepTargetWatts: target,
      simulationGradePercent: step.type === 'open' ? FLAT_GRADE_PERCENT : null,
      intensityPercent,
      simulationBlocked:
        this.state.simulationRejected && step.type === 'open',
      totalSec,
      freeRideFromSec: null,
    }
    if (finished) {
      return {
        ...base,
        stepRemainingSec: 0,
        elapsedSec: Math.min(elapsedSec, totalSec),
        targetChanged: false,
      }
    }

    const { endSec } = stepBounds(steps, stepIndex)
    return {
      ...base,
      stepRemainingSec: Math.max(0, Math.ceil(endSec - elapsedSec)),
      elapsedSec: Math.floor(elapsedSec),
      targetChanged,
    }
  }

  /**
   * Targets the rider actually asked for, as step corners on the elapsed
   * timeline: the plan with Ride Intensity applied (carried to the plan's
   * end), or the Free Ride targets up to now. A Workout that continued as a
   * Free Ride gives the ridden part of the plan, then the Free Ride targets,
   * so the profile starts at 0 s like the plan. Null when the plan ran at
   * 100% throughout or the Free Ride never held watts.
   */
  getTargetPowerProfile(): PowerProfilePoint[] | null {
    const { status, freeRide, workout, freeRideFromSec } = this.state
    if (status === 'idle') return null
    if (freeRide) {
      const points = freeRideTargetProfile(
        this.state.freeRideTargetChanges,
        Math.floor(this.state.elapsedSec),
      )
      if (workout && freeRideFromSec !== null) {
        const ridden = applyIntensityToProfile(
          truncatePowerProfile(this.state.plannedProfile, freeRideFromSec),
          this.state.intensityChanges,
        )
        const combined = [...ridden, ...points]
        return combined.length >= 2 ? combined : null
      }
      return points.some((point) => point.watts !== null) ? points : null
    }
    if (!workout) return null
    const changes = this.state.intensityChanges
    if (changes.every((c) => c.percent === DEFAULT_INTENSITY_PERCENT)) {
      return null
    }
    return applyIntensityToProfile(this.state.plannedProfile, changes)
  }

  /** Ride Intensity for the current and every later step of a Workout. */
  setIntensity(percent: number, nowMs: number): void {
    const { status, freeRide, workout } = this.state
    if (status !== 'running' && status !== 'paused') return
    if (freeRide || !workout) return
    const step = stepBounds(workout.steps, this.state.stepIndex).step
    if (step.type === 'open') return
    const next = clampIntensityPercent(percent)
    if (next === this.state.intensityPercent) return
    this.syncElapsed(nowMs)
    this.state.intensityPercent = next
    this.state.intensityChanges = pushChange(this.state.intensityChanges, {
      tSec: Math.floor(this.state.elapsedSec),
      percent: next,
    })
    this.state.targetChanged = true
  }

  /** Hold watts in ERG during a Free Ride, until changed, let go, or Stop. */
  setFreeRideTarget(watts: number, nowMs: number): void {
    if (!this.freeRideActive()) return
    this.changeFreeRideTarget(clampFreeRideTargetWatts(watts), nowMs)
  }

  /** Let go of the held watts and simulate the gradient again. */
  releaseFreeRideTarget(nowMs: number): void {
    if (!this.freeRideActive()) return
    this.changeFreeRideTarget(null, nowMs)
  }

  /**
   * Road gradient for a Free Ride. Ignored while watts are held. Setting the
   * same gradient again retries one the trainer rejected.
   */
  setFreeRideGrade(percent: number): void {
    if (!this.freeRideActive() || this.state.freeRideTargetWatts !== null) return
    const next = clampFreeRideGradePercent(percent)
    if (
      next === this.state.freeRideGradePercent &&
      !this.state.simulationRejected
    ) {
      return
    }
    this.state.freeRideGradePercent = next
    this.state.simulationRejected = false
    this.state.targetChanged = true
  }

  private freeRideActive(): boolean {
    const { status, freeRide } = this.state
    return freeRide && (status === 'running' || status === 'paused')
  }

  private changeFreeRideTarget(watts: number | null, nowMs: number): void {
    if (watts === this.state.freeRideTargetWatts) return
    this.syncElapsed(nowMs)
    this.state.freeRideTargetWatts = watts
    this.state.freeRideTargetChanges = pushChange(
      this.state.freeRideTargetChanges,
      { tSec: Math.floor(this.state.elapsedSec), watts },
    )
    this.state.simulationRejected = false
    this.state.targetChanged = true
  }

  /**
   * Ask for the current target or gradient again. Connecting ends with the
   * Control Probe, which leaves the trainer in ERG at the rider's watts.
   */
  resendTarget(): void {
    const { status } = this.state
    if (status !== 'running' && status !== 'paused') return
    this.state.simulationRejected = false
    this.state.targetChanged = true
  }

  /**
   * Position and targets to write into an in-progress ride. Null before Start.
   * Still available after Stop so a failed save can be written again.
   */
  getProgress(): RideProgress | null {
    if (this.state.status === 'idle') return null
    return {
      elapsedSec: Math.floor(this.state.elapsedSec),
      freeRide: this.state.freeRide,
      freeRideFromSec: this.state.freeRideFromSec,
      workoutId: this.state.workout?.id ?? null,
      ftpWatts: this.state.ftpWatts,
      intensityPercent: this.state.intensityPercent,
      intensityChanges: this.state.intensityChanges.map((change) => ({ ...change })),
      freeRideTargetWatts: this.state.freeRideTargetWatts,
      freeRideTargetChanges: this.state.freeRideTargetChanges.map((change) => ({
        ...change,
      })),
      freeRideGradePercent: this.state.freeRideGradePercent,
    }
  }

  /**
   * Open a ride paused at a saved second. Wall-clock time since the crash
   * is not added. Resume sends the current target to the trainer again.
   */
  restorePaused(workout: Workout | null, progress: RideProgress): void {
    const elapsedSec = Math.max(0, Math.floor(progress.elapsedSec))
    if (progress.workoutId === null) {
      this.state = {
        ...idleState(),
        freeRide: true,
        status: 'paused',
        elapsedSec,
        elapsedAtSegmentStart: elapsedSec,
        freeRideFromSec: progress.freeRideFromSec,
        freeRideTargetWatts: progress.freeRideTargetWatts,
        freeRideTargetChanges: progress.freeRideTargetChanges.map((change) => ({
          ...change,
        })),
        freeRideGradePercent: clampFreeRideGradePercent(
          progress.freeRideGradePercent,
        ),
      }
      return
    }
    if (!workout || workout.id !== progress.workoutId) {
      throw new Error('Workout for the in-progress ride is missing')
    }
    const steps = expandWorkoutItems(workout.steps)
    if (steps.length === 0) throw new Error('Workout has no steps')
    const ftpWatts = progress.ftpWatts
    if (workoutNeedsFtp(steps) && (ftpWatts === null || ftpWatts <= 0)) {
      throw new Error('Set FTP via MCP (set_ftp) before starting this Workout')
    }
    for (const step of steps) resolveStepWatts(step, ftpWatts)
    this.state = {
      ...idleState(),
      workout: { ...workout, steps },
      freeRide: progress.freeRide,
      ftpWatts,
      status: 'paused',
      stepIndex: progress.freeRide
        ? Math.max(0, steps.length - 1)
        : stepIndexAt(steps, elapsedSec),
      elapsedSec,
      elapsedAtSegmentStart: elapsedSec,
      plannedProfile: buildPlannedPowerProfile(steps, ftpWatts),
      intensityPercent: clampIntensityPercent(progress.intensityPercent),
      intensityChanges: progress.intensityChanges.map((change) => ({ ...change })),
      freeRideTargetWatts: progress.freeRideTargetWatts,
      freeRideTargetChanges: progress.freeRideTargetChanges.map((change) => ({
        ...change,
      })),
      freeRideGradePercent: clampFreeRideGradePercent(
        progress.freeRideGradePercent,
      ),
      freeRideFromSec: progress.freeRideFromSec,
    }
  }

  /** Consume the targetChanged flag after the UI applies ERG. */
  clearTargetChanged(): void {
    this.state.targetChanged = false
  }

  /** The trainer could not leave ERG. An Open Step should pause on this. */
  markSimulationRejected(): void {
    this.state.simulationRejected = true
  }

  clearSimulationRejected(): void {
    this.state.simulationRejected = false
  }

  start(
    workout: Workout,
    nowMs: number,
    ftpWatts: number | null = null,
  ): void {
    const steps = expandWorkoutItems(workout.steps)
    if (steps.length === 0) {
      throw new Error('Workout has no steps')
    }
    const flat: FlatWorkout = { ...workout, steps }
    if (workoutNeedsFtp(steps) && (ftpWatts === null || ftpWatts <= 0)) {
      throw new Error('Set FTP via MCP (set_ftp) before starting this Workout')
    }
    // Fail fast if any step cannot resolve.
    for (const step of steps) {
      resolveStepWatts(step, ftpWatts)
    }
    this.state = {
      ...idleState(),
      workout: flat,
      ftpWatts,
      status: 'running',
      segmentStartedAtMs: nowMs,
      targetChanged: true,
      plannedProfile: buildPlannedPowerProfile(steps, ftpWatts),
    }
  }

  /**
   * End the Workout here and keep riding as a Free Ride on the same clock and
   * recording. The trainer holds the current step's target until the rider
   * changes it or lets go; an Open Step carries on as a flat road.
   */
  continueAsFreeRide(nowMs: number): void {
    const { status, freeRide, workout } = this.state
    if (status !== 'running' && status !== 'paused') return
    if (freeRide || !workout) return
    this.syncElapsed(nowMs)
    const step = stepBounds(workout.steps, this.state.stepIndex).step
    this.switchToFreeRide(Math.floor(this.state.elapsedSec), step)
  }

  /** Start on a flat road: the watts follow the rider's legs and gears. */
  startFreeRide(nowMs: number): void {
    this.state = {
      ...idleState(),
      freeRide: true,
      status: 'running',
      segmentStartedAtMs: nowMs,
      targetChanged: true,
    }
  }

  pause(nowMs: number): void {
    if (this.state.status !== 'running') return
    this.syncElapsed(nowMs)
    this.state.status = 'paused'
  }

  resume(nowMs: number): void {
    if (this.state.status !== 'paused') return
    this.state.status = 'running'
    this.state.segmentStartedAtMs = nowMs
    this.state.elapsedAtSegmentStart = this.state.elapsedSec
    // The trainer may have dropped while paused (a crash, or Bluetooth).
    // Ask for the current target again on the next tick.
    this.state.targetChanged = true
  }

  skip(nowMs: number): void {
    if (this.state.status !== 'running' && this.state.status !== 'paused') return
    if (this.state.freeRide || !this.state.workout) return
    this.syncElapsed(nowMs)
    const next = this.state.stepIndex + 1
    if (next >= this.state.workout.steps.length) {
      // Same clock as the button: the skipped tail is not ridden and not planned.
      this.continueAsFreeRide(nowMs)
      return
    }
    const { startSec } = stepBounds(this.state.workout.steps, next)
    this.state.stepIndex = next
    this.state.elapsedSec = startSec
    this.state.elapsedAtSegmentStart = startSec
    this.state.segmentStartedAtMs = nowMs
    this.state.status = 'running'
    this.state.targetChanged = true
    this.state.simulationRejected = false
  }

  stop(nowMs: number): void {
    if (this.state.status === 'idle') return
    this.syncElapsed(nowMs)
    this.state.status = 'stopped'
    this.state.targetChanged = false
  }

  tick(nowMs: number): void {
    if (this.state.status !== 'running') return
    if (this.state.freeRide) {
      this.syncElapsed(nowMs)
      return
    }
    if (!this.state.workout) return
    this.syncElapsed(nowMs)
    this.advanceSteps(nowMs)
  }

  /** Leave the plan at `fromSec`, holding `step`'s ridden target in ERG. */
  private switchToFreeRide(fromSec: number, step: WorkoutStep): void {
    const planned = resolvedTarget(step, this.state.ftpWatts)
    const seed =
      planned === null
        ? null
        : clampFreeRideTargetWatts(
            scaleTargetWatts(planned, this.state.intensityPercent),
          )
    this.state.freeRide = true
    this.state.freeRideFromSec = fromSec
    this.state.freeRideTargetWatts = seed
    this.state.freeRideTargetChanges =
      seed === null ? [] : [{ tSec: fromSec, watts: seed }]
    this.state.simulationRejected = false
    this.state.targetChanged = true
  }

  private syncElapsed(nowMs: number): void {
    if (this.state.status !== 'running') return
    const deltaSec = (nowMs - this.state.segmentStartedAtMs) / 1000
    this.state.elapsedSec = this.state.elapsedAtSegmentStart + deltaSec
  }

  private advanceSteps(nowMs: number): void {
    const workout = this.state.workout
    if (!workout) return

    while (this.state.stepIndex < workout.steps.length) {
      const { endSec } = stepBounds(workout.steps, this.state.stepIndex)
      if (this.state.elapsedSec < endSec) break
      const next = this.state.stepIndex + 1
      if (next >= workout.steps.length) {
        // The plan is done; the ride goes on as a Free Ride until Stop.
        this.switchToFreeRide(
          totalDuration(workout.steps),
          workout.steps[this.state.stepIndex]!,
        )
        return
      }
      this.state.stepIndex = next
      this.state.targetChanged = true
      this.state.simulationRejected = false
      this.state.elapsedAtSegmentStart = this.state.elapsedSec
      this.state.segmentStartedAtMs = nowMs
    }
  }
}
