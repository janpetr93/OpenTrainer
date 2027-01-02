import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  deleteInProgressRide,
  getErgCalibration,
  getInProgressRide,
  getRiderProfile,
  listScheduledRides,
  listWorkouts,
  putErgCalibration,
  putInProgressRide,
  saveActivity,
  saveActivityInputFromInProgress,
  type Activity,
  type InProgressRideInput,
  type PowerProfilePoint,
  type RiderProfile,
  type ScheduledRide,
  type Workout,
} from './api'
import { dayRangeIso } from './calendar/monthGrid'
import { scheduledRidesForLocalDay } from './calendar/todaysScheduledRides'
import {
  DEFAULT_ERG_CALIBRATION,
  adaptErgCalibration,
  type ErgAdaptMemory,
  resolveErgSetpoint,
} from './domain/ergCalibration'
import {
  buildPlannedPowerProfile,
  truncatePowerProfile,
} from './domain/plannedPowerProfile'
import {
  resolvePowerSourceMode,
  type PowerSourceMode,
} from './domain/powerSourceMode'
import { workoutNeedsFtp } from './domain/resolveTarget'
import {
  DEFAULT_INTENSITY_PERCENT,
  FLAT_GRADE_PERCENT,
  freeRideSeedWatts,
  nudgeFreeRideGrade,
  nudgeFreeRideTarget,
  nudgeIntensityPercent,
  type RideKeyAction,
} from './domain/rideIntensity'
import { samplePowerMetrics } from './domain/samplePowerMetrics'
import {
  buildInProgressRide,
  flushInProgressRide,
} from './ride/inProgressRide'
import {
  AlignmentDeltaAverager,
  PowerMeterConnection,
  type PowerMeterSnapshot,
} from './cps'
import {
  connectAllKnown,
  repairBlockedByGesture,
} from './ble/connectAllKnown'
import { performInGesture, rememberedRepair } from './ble/desktopBluetooth'
import { nativeCadenceLink } from './csc/nativeCadence'
import { CadenceConnection, type CadenceSnapshot } from './csc'
import { TrainerConnection, type TrainerSnapshot } from './ftms'
import { HeartRateConnection, type HeartRateSnapshot } from './hrm'
import { APP_TAB_ORDER, initialAppTab, type AppTab } from './appTab'
import { readRidePreview } from './ridePreview'
import { rideHoldsTheWindow } from './oauthResult'
import { createKeepAwake } from './keepAwake'
import { installRideKeys } from './rideKeys'
import { CalendarPanel } from './CalendarPanel'
import { DevicesPanel } from './DevicesPanel'
import { LiveDisplay } from './LiveDisplay'
import { ProfilePanel } from './ProfilePanel'
import { WorkoutsPanel } from './WorkoutsPanel'
import { PowerSampler } from './workout/powerSampler'
import {
  WorkoutRunner,
  type RunnerSnapshot,
} from './workout/workoutRunner'
import './App.css'

function withResolvedPlan(workout: Workout, ftpWatts: number | null): Workout {
  return {
    ...workout,
    plannedPowerProfile: buildPlannedPowerProfile(workout.steps, ftpWatts),
  }
}

function App() {
  const connection = useMemo(() => new TrainerConnection(), [])
  const meterConnection = useMemo(() => new PowerMeterConnection(), [])
  const heartRateConnection = useMemo(() => new HeartRateConnection(), [])
  const cadenceConnection = useMemo(() => new CadenceConnection(), [])
  const runner = useMemo(() => new WorkoutRunner(), [])
  const sampler = useMemo(() => new PowerSampler(), [])
  const alignmentAverager = useMemo(() => new AlignmentDeltaAverager(), [])
  const powerSourceModeRef = useRef<PowerSourceMode>('trainer')
  const ergCalRef = useRef(DEFAULT_ERG_CALIBRATION)
  const lastErgPushSecRef = useRef(-1)
  /** ERG Calibration EMA must run once per elapsed second, not every 250ms tick. */
  const lastErgAdaptSecRef = useRef(-1)
  const ergAdaptMemoryRef = useRef<ErgAdaptMemory>({ previous: null })
  /** One FTMS write at a time; a changed target waits for the next tick. */
  const ergPushInFlightRef = useRef(false)

  const [snapshot, setSnapshot] = useState<TrainerSnapshot>(() =>
    connection.getSnapshot(),
  )
  const [powerSourceMode, setPowerSourceMode] =
    useState<PowerSourceMode>('trainer')
  const [meter, setMeter] = useState<PowerMeterSnapshot>(() =>
    meterConnection.getSnapshot(),
  )
  const [alignmentDelta, setAlignmentDelta] = useState<number | null>(null)
  const [heartRate, setHeartRate] = useState<HeartRateSnapshot>(() =>
    heartRateConnection.getSnapshot(),
  )
  const [cadence, setCadence] = useState<CadenceSnapshot>(() =>
    cadenceConnection.getSnapshot(),
  )
  const [runnerSnap, setRunnerSnap] = useState<RunnerSnapshot>(() =>
    runner.getSnapshot(),
  )
  const [tab, setTab] = useState<AppTab>(() =>
    initialAppTab(window.location.search),
  )
  const [ridePreview, setRidePreview] = useState(() =>
    readRidePreview(window.location.search, import.meta.env.DEV),
  )
  const [workouts, setWorkouts] = useState<Workout[]>([])
  const [todaysScheduled, setTodaysScheduled] = useState<ScheduledRide[]>([])
  const [selectedWorkoutId, setSelectedWorkoutId] = useState('')
  const [selectedScheduledRideId, setSelectedScheduledRideId] = useState<
    string | null
  >(null)
  const [selectedPurpose, setSelectedPurpose] = useState<string | null>(null)
  const [activePurpose, setActivePurpose] = useState<string | null>(null)
  const [activeScheduledRideId, setActiveScheduledRideId] = useState<
    string | null
  >(null)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [savedRide, setSavedRide] = useState<Pick<
    Activity,
    'id' | 'rpe' | 'rpeNote'
  > | null>(null)
  const [connectAllBusy, setConnectAllBusy] = useState(false)
  const connectAllBusyRef = useRef(false)
  const [connectAllSummary, setConnectAllSummary] = useState<string | null>(
    null,
  )
  const [achievedProfile, setAchievedProfile] = useState<PowerProfilePoint[]>(
    [],
  )
  const [activeWorkout, setActiveWorkout] = useState<Workout | null>(null)
  /** Ridden targets (plan after Ride Intensity, or Free Ride targets). */
  const [targetProfile, setTargetProfile] = useState<
    PowerProfilePoint[] | null
  >(null)
  const [profile, setProfile] = useState<RiderProfile | null>(null)
  const startedAtRef = useRef<string | null>(null)
  /** True only while this page is the ride that should be checkpointed. */
  const rideOpenRef = useRef(false)
  const checkpointRef = useRef<() => InProgressRideInput | null>(() => null)
  /** The checkpoint PUT still on its way. Stop waits for it before saving. */
  const checkpointInFlightRef = useRef<Promise<void> | null>(null)
  const savingRef = useRef(false)

  const ftpWatts = profile?.ftpWatts ?? null
  const selectedWorkout = workouts.find((w) => w.id === selectedWorkoutId)
  const fullPlannedProfile =
    activeWorkout?.plannedPowerProfile ??
    (selectedWorkout
      ? buildPlannedPowerProfile(selectedWorkout.steps, ftpWatts)
      : [])
  // After continuing as a Free Ride the plan ends where the Workout did.
  const plannedProfile =
    runnerSnap.freeRideFromSec === null
      ? fullPlannedProfile
      : truncatePowerProfile(fullPlannedProfile, runnerSnap.freeRideFromSec)

  const refreshRunner = useCallback(() => {
    setRunnerSnap(runner.getSnapshot())
  }, [runner])

  checkpointRef.current = () => {
    if (!rideOpenRef.current || !startedAtRef.current) return null
    const progress = runner.getProgress()
    if (!progress) return null
    const summary = sampler.summarize()
    const freeRideFromSec = activeWorkout ? progress.freeRideFromSec : null
    const planned =
      activeWorkout?.plannedPowerProfile && freeRideFromSec !== null
        ? truncatePowerProfile(activeWorkout.plannedPowerProfile, freeRideFromSec)
        : (activeWorkout?.plannedPowerProfile ?? null)
    return buildInProgressRide({
      startedAt: startedAtRef.current,
      progress,
      achievedPowerProfile: sampler.getProfile(),
      averagePowerWatts: summary.averagePowerWatts,
      maxPowerWatts: summary.maxPowerWatts,
      sampleDurationSec: summary.durationSec,
      plannedPowerProfile: planned,
      targetPowerProfile: runner.getTargetPowerProfile(),
      scheduledRideId: activeScheduledRideId,
      purpose: activePurpose,
      primaryPowerSource: powerSourceModeRef.current,
    })
  }

  const pushErgTarget = useCallback(
    async (force: boolean) => {
      const snap = runner.getSnapshot()
      const gradePercent = snap.simulationGradePercent
      if (gradePercent !== null) {
        // Keep the flag until the trainer can take the command again.
        if (!snapshot.ergControlAvailable) return
        if (ergPushInFlightRef.current) return
        const simulationSec = Math.floor(snap.elapsedSec)
        if (
          !force &&
          !snap.targetChanged &&
          (snap.simulationBlocked ||
            simulationSec === lastErgPushSecRef.current)
        ) {
          return
        }
        lastErgPushSecRef.current = simulationSec
        if (snap.targetChanged) {
          runner.clearTargetChanged()
          setRunnerSnap(runner.getSnapshot())
        }
        ergPushInFlightRef.current = true
        try {
          const ok = await connection.setIndoorBikeSimulation(gradePercent)
          if (!ok) {
            runner.markSimulationRejected()
            // A Free Ride rides on: the control says so and holding watts works.
            if (snap.stepType === 'open') runner.pause(Date.now())
            setRunnerSnap(runner.getSnapshot())
          } else {
            runner.clearSimulationRejected()
          }
        } finally {
          ergPushInFlightRef.current = false
        }
        return
      }
      if (!snapshot.ergControlAvailable) return
      if (snap.stepTargetWatts === null) {
        if (snap.targetChanged) {
          runner.clearTargetChanged()
          setRunnerSnap(runner.getSnapshot())
        }
        return
      }
      // Leave targetChanged set so the next tick sends the latest target.
      if (ergPushInFlightRef.current) return
      const sec = Math.floor(snap.elapsedSec)
      if (!force && !snap.targetChanged && sec === lastErgPushSecRef.current) {
        return
      }
      lastErgPushSecRef.current = sec
      if (snap.targetChanged) {
        runner.clearTargetChanged()
        setRunnerSnap(runner.getSnapshot())
      }

      ergPushInFlightRef.current = true
      try {
        const mode = powerSourceModeRef.current
        if (mode === 'trainer') {
          await connection.setTargetPower(snap.stepTargetWatts)
          return
        }

        // Hybrid ERG trims toward the scaled / Free Ride target, not the plan.
        const powerMeter = meterConnection.getSnapshot()
        const setpoint = resolveErgSetpoint({
          meterTargetWatts: snap.stepTargetWatts,
          calibration: ergCalRef.current,
          meterWatts: powerMeter.watts,
          meterFresh: powerMeter.powerStatus === 'fresh',
        })
        await connection.setTargetPower(setpoint)
      } finally {
        ergPushInFlightRef.current = false
      }
    },
    [connection, meterConnection, runner, snapshot.ergControlAvailable],
  )

  // Connecting ends with the Control Probe, which leaves the trainer in ERG at
  // the rider's current watts. After a mid-ride reconnect, ask again.
  useEffect(() => {
    if (snapshot.ergControlAvailable) runner.resendTarget()
  }, [runner, snapshot.ergControlAvailable])

  const finishAndSave = useCallback(async () => {
    if (savingRef.current) return
    savingRef.current = true
    setSavedRide(null)
    // Stop checkpointing before the await so a reload cannot rewrite the file
    // after the Activity is saved.
    rideOpenRef.current = false
    // A checkpoint landing after the save would bring the saved ride back as
    // interrupted. Let the last one finish first.
    await checkpointInFlightRef.current
    const workout = activeWorkout
    const startedAt = startedAtRef.current ?? new Date().toISOString()
    const summary = sampler.summarize()
    const finalSnap = runner.getSnapshot()
    const durationSec = Math.max(summary.durationSec, finalSnap.elapsedSec)
    const freeRideFromSec = workout ? finalSnap.freeRideFromSec : null
    const plannedPowerProfile =
      workout?.plannedPowerProfile && freeRideFromSec !== null
        ? truncatePowerProfile(workout.plannedPowerProfile, freeRideFromSec)
        : (workout?.plannedPowerProfile ?? null)
    const mode = powerSourceModeRef.current
    try {
      const saved = await saveActivity({
        startedAt,
        durationSec,
        averagePowerWatts: summary.averagePowerWatts,
        maxPowerWatts: summary.maxPowerWatts,
        achievedPowerProfile: sampler.getProfile(),
        plannedPowerProfile,
        targetPowerProfile: runner.getTargetPowerProfile(),
        freeRideFromSec,
        workoutId: workout?.id ?? null,
        scheduledRideId: activeScheduledRideId,
        purpose: activePurpose,
        primaryPowerSource: mode,
      })
      if (mode === 'meter') {
        try {
          await putErgCalibration(ergCalRef.current)
        } catch {
          /* companion may be down; in-memory map still used next session if reloaded */
        }
      }
      flushInProgressRide(null)
      setSaveMessage('Activity saved to Local Store.')
      setSavedRide({ id: saved.id, rpe: saved.rpe, rpeNote: saved.rpeNote })
    } catch (error) {
      rideOpenRef.current = true
      const ride = checkpointRef.current()
      rideOpenRef.current = false
      if (ride) {
        flushInProgressRide(ride)
        void putInProgressRide(ride).catch(() => {})
      }
      setSaveMessage(
        error instanceof Error
          ? `Could not save Activity: ${error.message}`
          : 'Could not save Activity',
      )
    } finally {
      savingRef.current = false
      setActiveWorkout(null)
      setActivePurpose(null)
      setActiveScheduledRideId(null)
      startedAtRef.current = null
      powerSourceModeRef.current = 'trainer'
      setPowerSourceMode('trainer')
      lastErgPushSecRef.current = -1
      lastErgAdaptSecRef.current = -1
      ergAdaptMemoryRef.current = { previous: null }
      refreshRunner()
    }
  }, [
    runner,
    sampler,
    refreshRunner,
    activeWorkout,
    activePurpose,
    activeScheduledRideId,
  ])

  useEffect(() => connection.subscribe(setSnapshot), [connection])
  useEffect(() => meterConnection.subscribe(setMeter), [meterConnection])
  useEffect(
    () => heartRateConnection.subscribe(setHeartRate),
    [heartRateConnection],
  )
  useEffect(
    () => cadenceConnection.subscribe(setCadence),
    [cadenceConnection],
  )

  useEffect(() => {
    void connection.refreshKnownDevices()
    void meterConnection.refreshKnownDevices()
    void heartRateConnection.refreshKnownDevices()
    void cadenceConnection.refreshKnownDevices()
  }, [connection, meterConnection, heartRateConnection, cadenceConnection])

  useEffect(() => {
    const id = window.setInterval(() => {
      const trainer = connection.getSnapshot()
      const powerMeter = meterConnection.getSnapshot()
      setAlignmentDelta(
        alignmentAverager.sample({
          trainerWatts: trainer.watts,
          trainerStatus: trainer.powerStatus,
          meterWatts: powerMeter.watts,
          meterStatus: powerMeter.powerStatus,
          nowMs: Date.now(),
        }),
      )
    }, 250)
    return () => window.clearInterval(id)
  }, [connection, meterConnection, alignmentAverager])

  useEffect(() => {
    document.documentElement.dataset.rideActive = rideHoldsTheWindow(runnerSnap.status)
      ? 'true'
      : 'false'
  }, [runnerSnap.status])

  // A sleeping screen or Mac drops the Bluetooth links mid-ride.
  const keepAwake = useMemo(() => createKeepAwake(), [])
  useEffect(() => {
    keepAwake.setActive(rideHoldsTheWindow(runnerSnap.status))
  }, [keepAwake, runnerSnap.status])
  useEffect(() => () => keepAwake.setActive(false), [keepAwake])

  useEffect(() => {
    const release = () => {
      void connection.disconnect()
      void meterConnection.disconnect()
      void heartRateConnection.disconnect()
      void cadenceConnection.disconnect()
    }
    window.addEventListener('pagehide', release)
    return () => window.removeEventListener('pagehide', release)
  }, [connection, meterConnection, heartRateConnection, cadenceConnection])

  useEffect(() => {
    const flush = () => {
      const ride = checkpointRef.current()
      if (ride) flushInProgressRide(ride)
    }
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [])

  useEffect(() => {
    if (runnerSnap.status !== 'running' && runnerSnap.status !== 'paused') return
    // One at a time: the next second sends the whole ride again anyway.
    if (checkpointInFlightRef.current) return
    const ride = checkpointRef.current()
    if (!ride) return
    const request = putInProgressRide(ride)
      .catch(() => {})
      .finally(() => {
        if (checkpointInFlightRef.current === request) {
          checkpointInFlightRef.current = null
        }
      })
    checkpointInFlightRef.current = request
  }, [runnerSnap.elapsedSec, runnerSnap.status])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      let ride
      try {
        ride = await getInProgressRide()
      } catch {
        return
      }
      if (!ride || cancelled || rideOpenRef.current) return
      let workout: Workout | null = null
      if (ride.workoutId) {
        try {
          const list = await listWorkouts()
          workout = list.find((item) => item.id === ride.workoutId) ?? null
        } catch {
          workout = null
        }
      }
      if (cancelled || rideOpenRef.current) return
      if (ride.workoutId && !workout) {
        try {
          await saveActivity(saveActivityInputFromInProgress(ride))
          if (!cancelled) {
            setSaveMessage(
              'The workout for the interrupted ride is gone, so it was saved to History.',
            )
          }
        } catch (error) {
          if (!cancelled) {
            setSaveMessage(
              error instanceof Error
                ? `Could not save the interrupted ride: ${error.message}`
                : 'Could not save the interrupted ride',
            )
          }
        }
        return
      }
      try {
        runner.restorePaused(workout, {
          elapsedSec: ride.elapsedSec,
          freeRide: ride.freeRide,
          freeRideFromSec: ride.freeRideFromSec,
          workoutId: ride.workoutId,
          ftpWatts: ride.ftpWatts,
          intensityPercent: ride.intensityPercent,
          intensityChanges: ride.intensityChanges,
          freeRideTargetWatts: ride.freeRideTargetWatts,
          freeRideTargetChanges: ride.freeRideTargetChanges,
          freeRideGradePercent: ride.freeRideGradePercent,
        })
      } catch (error) {
        if (!cancelled) {
          setSaveMessage(
            error instanceof Error
              ? error.message
              : 'Could not restore the interrupted ride',
          )
        }
        return
      }
      if (cancelled || rideOpenRef.current) return
      rideOpenRef.current = true
      startedAtRef.current = ride.startedAt
      sampler.restore(ride.achievedPowerProfile)
      const resolved = workout ? withResolvedPlan(workout, ride.ftpWatts) : null
      setActiveWorkout(resolved)
      setActivePurpose(ride.purpose)
      setActiveScheduledRideId(ride.scheduledRideId)
      if (ride.workoutId) setSelectedWorkoutId(ride.workoutId)
      setSelectedScheduledRideId(ride.scheduledRideId)
      setSelectedPurpose(ride.purpose)
      const mode = ride.primaryPowerSource ?? 'trainer'
      powerSourceModeRef.current = mode
      setPowerSourceMode(mode)
      setAchievedProfile(sampler.getProfile())
      setTargetProfile(runner.getTargetPowerProfile())
      setRunnerSnap(runner.getSnapshot())
      setSaveMessage(
        'This ride was interrupted. Re-pair your trainer, then Resume. Stop saves what was recorded.',
      )
    })()
    return () => {
      cancelled = true
    }
  }, [runner, sampler])

  useEffect(() => {
    void getRiderProfile()
      .then(setProfile)
      .catch(() => {
        /* companion may be down */
      })
    void getErgCalibration()
      .then((cal) => {
        ergCalRef.current = {
          scale: cal.scale,
          offsetWatts: cal.offsetWatts,
        }
      })
      .catch(() => {
        /* companion may be down — keep defaults */
      })
  }, [])

  useEffect(() => {
    if (tab !== 'ride') return
    void listWorkouts()
      .then((list) => {
        setWorkouts(list)
        setSelectedWorkoutId((current) => {
          const next =
            current && list.some((w) => w.id === current) ? current : ''
          if (!next) setSelectedPurpose(null)
          return next
        })
      })
      .catch(() => {
        /* companion may be down */
      })
    const range = dayRangeIso(new Date())
    void listScheduledRides(range)
      .then((rides) => {
        setTodaysScheduled(scheduledRidesForLocalDay(rides, new Date()))
      })
      .catch(() => {
        setTodaysScheduled([])
      })
  }, [tab])

  useEffect(() => {
    const id = window.setInterval(() => {
      const status = runner.getSnapshot().status
      if (status !== 'running' && status !== 'paused') return

      const now = Date.now()
      runner.tick(now)
      const snap = runner.getSnapshot()
      const trainer = connection.getSnapshot()
      const hr = heartRateConnection.getSnapshot()
      const cad = cadenceConnection.getSnapshot()
      const powerMeter = meterConnection.getSnapshot()
      const cadenceRpm =
        cad.connectionState === 'connected' &&
        cad.status === 'fresh' &&
        cad.rpm !== null
          ? cad.rpm
          : trainer.cadenceRpm !== null && trainer.powerStatus === 'fresh'
            ? Math.round(trainer.cadenceRpm)
            : null
      const mode = powerSourceModeRef.current
      const power = samplePowerMetrics({
        mode,
        trainerWatts: trainer.watts,
        trainerFresh: trainer.powerStatus === 'fresh',
        meterWatts: powerMeter.watts,
        meterFresh: powerMeter.powerStatus === 'fresh',
      })
      sampler.record(snap.elapsedSec, {
        watts: power.watts,
        trainerWatts: power.trainerWatts,
        meterWatts: power.meterWatts,
        hrBpm:
          hr.status === 'fresh' && hr.bpm !== null ? hr.bpm : null,
        cadenceRpm,
      })
      const elapsedFloor = Math.floor(snap.elapsedSec)
      if (
        mode === 'meter' &&
        power.watts !== null &&
        power.trainerWatts !== null &&
        elapsedFloor !== lastErgAdaptSecRef.current
      ) {
        lastErgAdaptSecRef.current = elapsedFloor
        ergCalRef.current = adaptErgCalibration(
          ergCalRef.current,
          {
            meterWatts: power.watts,
            trainerWatts: power.trainerWatts,
          },
          { memory: ergAdaptMemoryRef.current },
        )
      }
      setRunnerSnap(snap)
      setAchievedProfile(sampler.getProfile())
      setTargetProfile(runner.getTargetPowerProfile())

      if (snap.targetChanged || mode === 'meter') {
        void pushErgTarget(snap.targetChanged)
      }

      if (snap.status === 'completed') {
        void finishAndSave()
      }
    }, 250)
    return () => window.clearInterval(id)
  }, [
    runner,
    sampler,
    connection,
    meterConnection,
    heartRateConnection,
    cadenceConnection,
    pushErgTarget,
    finishAndSave,
  ])

  /** Ride Intensity (Workout), or Free Ride gradient or watts, from a button or key. */
  const onRideAdjust = useCallback(
    (action: RideKeyAction) => {
      const snap = runner.getSnapshot()
      if (snap.status !== 'running' && snap.status !== 'paused') return
      if (snap.stepType === 'open') return
      const now = Date.now()
      if (snap.workoutId !== null) {
        if (action.kind === 'toggleHold') return
        runner.setIntensity(
          action.kind === 'reset'
            ? DEFAULT_INTENSITY_PERCENT
            : nudgeIntensityPercent(snap.intensityPercent, action.delta),
          now,
        )
      } else if (snap.stepTargetWatts !== null) {
        if (action.kind === 'toggleHold') {
          runner.releaseFreeRideTarget(now)
        } else if (action.kind === 'nudge') {
          runner.setFreeRideTarget(
            nudgeFreeRideTarget(snap.stepTargetWatts, action.delta),
            now,
          )
        }
      } else if (action.kind === 'toggleHold') {
        const trainer = connection.getSnapshot()
        const powerMeter = meterConnection.getSnapshot()
        const live =
          powerSourceModeRef.current === 'meter'
            ? powerMeter.powerStatus === 'fresh'
              ? powerMeter.watts
              : null
            : trainer.powerStatus === 'fresh'
              ? trainer.watts
              : null
        runner.setFreeRideTarget(
          freeRideSeedWatts({ liveWatts: live, ftpWatts }),
          now,
        )
      } else {
        runner.setFreeRideGrade(
          action.kind === 'reset'
            ? FLAT_GRADE_PERCENT
            : nudgeFreeRideGrade(
                snap.simulationGradePercent ?? FLAT_GRADE_PERCENT,
                action.delta,
              ),
        )
      }
      // The ride tick sends the new target to the trainer within 250 ms.
      setRunnerSnap(runner.getSnapshot())
      setTargetProfile(runner.getTargetPowerProfile())
    },
    [runner, connection, meterConnection, ftpWatts],
  )

  const onRideAdjustRef = useRef(onRideAdjust)
  useEffect(() => {
    onRideAdjustRef.current = onRideAdjust
  }, [onRideAdjust])

  // Space runs the same handlers as the Pause and Resume buttons.
  const pauseControlsRef = useRef({ pause: () => {}, resume: () => {} })
  useEffect(() => {
    pauseControlsRef.current = { pause: onPause, resume: onResume }
  })

  // Ride keys work on every tab while a ride runs or is paused.
  useEffect(
    () =>
      installRideKeys(window, {
        rideMode: () => {
          const snap = runner.getSnapshot()
          if (!rideHoldsTheWindow(snap.status)) return null
          if (snap.workoutId !== null) return 'workout'
          return snap.stepTargetWatts === null
            ? 'freeRideGradient'
            : 'freeRideTarget'
        },
        onCommand: (command) => {
          if (command.kind !== 'togglePause') {
            onRideAdjustRef.current(command)
            return
          }
          if (runner.getSnapshot().status === 'running') {
            pauseControlsRef.current.pause()
          } else {
            pauseControlsRef.current.resume()
          }
        },
      }),
    [runner],
  )

  async function onStart(): Promise<void> {
    const status = runner.getSnapshot().status
    if (status === 'running' || status === 'paused') {
      await finishAndSave()
    }
    try {
      const leftover = await getInProgressRide()
      if (leftover) {
        try {
          await saveActivity(saveActivityInputFromInProgress(leftover))
        } catch (error) {
          const message = error instanceof Error ? error.message : ''
          if (message.includes('already completed')) {
            await deleteInProgressRide()
          } else {
            setSaveMessage(
              message
                ? `Could not save the interrupted ride: ${message}`
                : 'Could not save the interrupted ride',
            )
            return
          }
        }
      }
    } catch {
      setSaveMessage('Could not check for an interrupted ride.')
      return
    }

    setSaveMessage(null)
    setSavedRide(null)
    sampler.reset()
    setAchievedProfile([])
    setTargetProfile(null)
    savingRef.current = false
    lastErgPushSecRef.current = -1
    lastErgAdaptSecRef.current = -1
    ergAdaptMemoryRef.current = { previous: null }

    const meterSnap = meterConnection.getSnapshot()
    const mode = resolvePowerSourceMode({
      meterFresh: meterSnap.powerStatus === 'fresh',
    })
    powerSourceModeRef.current = mode
    setPowerSourceMode(mode)

    if (!selectedWorkoutId) {
      rideOpenRef.current = true
      startedAtRef.current = new Date().toISOString()
      setActiveWorkout(null)
      setActivePurpose(null)
      setActiveScheduledRideId(null)
      runner.startFreeRide(Date.now())
      refreshRunner()
      void pushErgTarget(true)
      return
    }

    const workout = workouts.find((w) => w.id === selectedWorkoutId)
    if (!workout) {
      setSaveMessage('Selected Workout not found — pick Today again or Free Ride.')
      return
    }
    if (workoutNeedsFtp(workout.steps) && (ftpWatts === null || ftpWatts <= 0)) {
      setSaveMessage(
        'Set FTP via MCP (set_ftp) before starting this Workout.',
      )
      return
    }
    const resolved = withResolvedPlan(workout, ftpWatts)
    setActiveWorkout(resolved)
    setActivePurpose(selectedPurpose)
    setActiveScheduledRideId(selectedScheduledRideId)
    rideOpenRef.current = true
    startedAtRef.current = new Date().toISOString()
    try {
      runner.start(resolved, Date.now(), ftpWatts)
    } catch (error) {
      rideOpenRef.current = false
      startedAtRef.current = null
      setSaveMessage(
        error instanceof Error ? error.message : 'Could not start Workout',
      )
      setActiveWorkout(null)
      setActivePurpose(null)
      setActiveScheduledRideId(null)
      return
    }
    refreshRunner()
    void pushErgTarget(true)
  }

  function onPause(): void {
    runner.pause(Date.now())
    refreshRunner()
  }

  function onResume(): void {
    runner.resume(Date.now())
    refreshRunner()
  }

  function onSkip(): void {
    runner.skip(Date.now())
    refreshRunner()
    void pushErgTarget(true)
    if (runner.getSnapshot().status === 'completed') {
      void finishAndSave()
    }
  }

  function onStop(): void {
    runner.stop(Date.now())
    refreshRunner()
    void finishAndSave()
  }

  /** End the Workout here and keep the same ride going as a Free Ride. */
  function onContinueAsFreeRide(): void {
    runner.continueAsFreeRide(Date.now())
    refreshRunner()
    setTargetProfile(runner.getTargetPowerProfile())
    void pushErgTarget(true)
  }

  function dismissRidePreview(): void {
    setRidePreview(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('preview')
    window.history.replaceState(
      null,
      '',
      `${url.pathname}${url.search}${url.hash}`,
    )
  }

  function onSelectWorkout(
    workoutId: string,
    purpose: string | null = null,
    scheduledRideId: string | null = null,
  ): void {
    setSelectedWorkoutId(workoutId)
    setSelectedPurpose(workoutId ? purpose : null)
    setSelectedScheduledRideId(workoutId ? scheduledRideId : null)
  }

  function onStartScheduledWorkout(
    workoutId: string,
    purpose: string | null = null,
    scheduledRideId: string | null = null,
  ): void {
    onSelectWorkout(workoutId, purpose, scheduledRideId)
    setTab('ride')
    setSaveMessage(
      'Workout selected from calendar — connect on Devices, then Start on Ride.',
    )
  }

  async function onConnectAllKnown(): Promise<void> {
    if (connectAllBusyRef.current) return
    connectAllBusyRef.current = true
    setConnectAllBusy(true)
    const trainerSnap = connection.getSnapshot()
    const meterSnap = meterConnection.getSnapshot()
    const hrSnap = heartRateConnection.getSnapshot()
    const cadSnap = cadenceConnection.getSnapshot()
    try {
      const cadenceNative = nativeCadenceLink() !== null
      const summary = await connectAllKnown(
        [
          {
            label: 'trainer',
            connectionState: trainerSnap.connectionState,
            knownDeviceCount: trainerSnap.knownDevices.length,
            rememberedName: trainerSnap.rememberedDevice?.name ?? null,
            connect: () => connection.connect(),
            repair: trainerSnap.rememberedDevice?.name
              ? rememberedRepair(trainerSnap.rememberedDevice.name, () =>
                  connection.openRememberedRepair(),
                )
              : undefined,
            needsGesture: true,
            repairBlocked: () =>
              repairBlockedByGesture(connection.getSnapshot().lastError),
            getConnectionState: () => connection.getSnapshot().connectionState,
          },
          {
            label: 'power meter',
            connectionState: meterSnap.connectionState,
            knownDeviceCount: meterSnap.knownDevices.length,
            rememberedName: meterSnap.rememberedDevice?.name ?? null,
            connect: () => meterConnection.connect(),
            repair: meterSnap.rememberedDevice?.name
              ? rememberedRepair(meterSnap.rememberedDevice.name, () =>
                  meterConnection.openRememberedRepair(),
                )
              : undefined,
            needsGesture: true,
            repairBlocked: () =>
              repairBlockedByGesture(meterConnection.getSnapshot().lastError),
            getConnectionState: () =>
              meterConnection.getSnapshot().connectionState,
          },
          {
            label: 'heart rate',
            connectionState: hrSnap.connectionState,
            knownDeviceCount: hrSnap.knownDevices.length,
            rememberedName: hrSnap.rememberedDevice?.name ?? null,
            connect: () => heartRateConnection.connect(),
            repair: hrSnap.rememberedDevice?.name
              ? rememberedRepair(hrSnap.rememberedDevice.name, () =>
                  heartRateConnection.openRememberedRepair(),
                )
              : undefined,
            needsGesture: true,
            repairBlocked: () =>
              repairBlockedByGesture(heartRateConnection.getSnapshot().lastError),
            getConnectionState: () =>
              heartRateConnection.getSnapshot().connectionState,
          },
          {
            label: 'cadence',
            connectionState: cadSnap.connectionState,
            knownDeviceCount: cadSnap.knownDevices.length,
            rememberedName: cadSnap.rememberedDevice?.name ?? null,
            connect: () => cadenceConnection.connect(),
            repair: cadSnap.rememberedDevice?.name
              ? cadenceNative
                ? () => cadenceConnection.connect({ autoRepair: true })
                : rememberedRepair(cadSnap.rememberedDevice.name, () =>
                    cadenceConnection.openRememberedRepair(),
                  )
              : undefined,
            needsGesture: !cadenceNative,
            repairBlocked: () =>
              repairBlockedByGesture(cadenceConnection.getSnapshot().lastError),
            getConnectionState: () =>
              cadenceConnection.getSnapshot().connectionState,
          },
        ],
        { renewGesture: performInGesture },
      )
      setConnectAllSummary(summary)
    } finally {
      connectAllBusyRef.current = false
      setConnectAllBusy(false)
    }
  }

  async function onDisconnectAll(): Promise<void> {
    setConnectAllSummary(null)
    await connection.disconnect()
    await meterConnection.disconnect()
    await heartRateConnection.disconnect()
    await cadenceConnection.disconnect()
  }

  const previewActive =
    ridePreview !== null &&
    tab === 'ride' &&
    runnerSnap.status !== 'running' &&
    runnerSnap.status !== 'paused'

  const riding =
    tab === 'ride' &&
    (previewActive ||
      runnerSnap.status === 'running' ||
      runnerSnap.status === 'paused')

  const connectorHandlers = {
    trainer: {
      onConnect: () => void connection.connect(),
      onConnectDevice: (deviceId: string) =>
        void connection.connect({ deviceId }),
      onChooser: () => void connection.connect({ forceChooser: true }),
      onScanAll: () => void connection.connect({ acceptAllDevices: true }),
      onDisconnect: () => void connection.disconnect(),
      onReconnect: () => void connection.reconnect(),
    },
    powerMeter: {
      onConnect: () => void meterConnection.connect(),
      onConnectDevice: (deviceId: string) =>
        void meterConnection.connect({ deviceId }),
      onChooser: () => void meterConnection.connect({ forceChooser: true }),
      onScanAll: () =>
        void meterConnection.connect({ acceptAllDevices: true }),
      onDisconnect: () => void meterConnection.disconnect(),
      onReconnect: () => void meterConnection.reconnect(),
    },
    heartRateLink: {
      onConnect: () => void heartRateConnection.connect(),
      onConnectDevice: (deviceId: string) =>
        void heartRateConnection.connect({ deviceId }),
      onChooser: () =>
        void heartRateConnection.connect({ forceChooser: true }),
      onScanAll: () =>
        void heartRateConnection.connect({ acceptAllDevices: true }),
      onDisconnect: () => void heartRateConnection.disconnect(),
      onReconnect: () => void heartRateConnection.reconnect(),
    },
    cadenceLink: {
      onConnect: () => void cadenceConnection.connect(),
      onConnectDevice: (deviceId: string) =>
        void cadenceConnection.connect({ deviceId }),
      onChooser: () =>
        void cadenceConnection.connect({ forceChooser: true }),
      onScanAll: () =>
        void cadenceConnection.connect({ acceptAllDevices: true }),
      onDisconnect: () => void cadenceConnection.disconnect(),
      onReconnect: () => void cadenceConnection.reconnect(),
    },
  }

  const tabLabels: Record<AppTab, string> = {
    ride: 'Ride',
    devices: 'Devices',
    history: 'History',
    calendar: 'Calendar',
    profile: 'Profile',
  }

  return (
    <main className={riding ? 'app app-riding' : 'app'}>
      <nav className="tabs" aria-label="App sections">
        {APP_TAB_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            className={tab === id ? 'tab active' : 'tab'}
            onClick={() => setTab(id)}
          >
            {tabLabels[id]}
          </button>
        ))}
      </nav>

      {tab === 'ride' && (
        <LiveDisplay
          snapshot={previewActive ? ridePreview.snapshot : snapshot}
          meter={previewActive ? ridePreview.meter : meter}
          alignmentDelta={
            previewActive ? ridePreview.alignmentDelta : alignmentDelta
          }
          powerSourceMode={
            previewActive ? ridePreview.powerSourceMode : powerSourceMode
          }
          heartRate={previewActive ? ridePreview.heartRate : heartRate}
          cadence={previewActive ? ridePreview.cadence : cadence}
          workouts={workouts}
          todaysScheduled={todaysScheduled}
          selectedWorkoutId={selectedWorkoutId}
          selectedScheduledRideId={selectedScheduledRideId}
          runner={previewActive ? ridePreview.runner : runnerSnap}
          plannedProfile={
            previewActive ? ridePreview.plannedProfile : plannedProfile
          }
          targetProfile={
            previewActive ? ridePreview.targetProfile : targetProfile
          }
          achievedProfile={
            previewActive ? ridePreview.achievedProfile : achievedProfile
          }
          saveMessage={saveMessage}
          savedRide={savedRide}
          onRideRated={(activity) =>
            setSavedRide((ride) =>
              ride?.id === activity.id
                ? {
                    id: activity.id,
                    rpe: activity.rpe,
                    rpeNote: activity.rpeNote,
                  }
                : ride,
            )
          }
          ftpWatts={previewActive ? ridePreview.ftpWatts : ftpWatts}
          onSelectWorkout={onSelectWorkout}
          onOpenDevices={() => setTab('devices')}
          onStart={onStart}
          onPause={previewActive ? dismissRidePreview : onPause}
          onResume={previewActive ? dismissRidePreview : onResume}
          onSkip={previewActive ? dismissRidePreview : onSkip}
          onStop={previewActive ? dismissRidePreview : onStop}
          onContinueAsFreeRide={
            previewActive ? dismissRidePreview : onContinueAsFreeRide
          }
          onRideAdjust={previewActive ? () => undefined : onRideAdjust}
        />
      )}
      {tab === 'devices' && (
        <DevicesPanel
          snapshot={snapshot}
          meter={meter}
          heartRate={heartRate}
          cadence={cadence}
          connectAllSummary={connectAllSummary}
          connectAllBusy={connectAllBusy}
          trainer={connectorHandlers.trainer}
          powerMeter={connectorHandlers.powerMeter}
          heartRateLink={connectorHandlers.heartRateLink}
          cadenceLink={connectorHandlers.cadenceLink}
          onConnectAllKnown={() => void onConnectAllKnown()}
          onDisconnectAll={() => void onDisconnectAll()}
        />
      )}
      {tab === 'history' && <WorkoutsPanel />}
      {tab === 'calendar' && (
        <CalendarPanel onStartScheduledWorkout={onStartScheduledWorkout} />
      )}
      {tab === 'profile' && (
        <ProfilePanel onProfileChange={setProfile} />
      )}
    </main>
  )
}

export default App
