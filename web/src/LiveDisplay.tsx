import type { Activity, PowerProfilePoint, ScheduledRide, Workout } from './api'
import {
  formatAlignmentDelta,
  type PowerMeterSnapshot,
} from './cps'
import { CADENCE_WAITING_HINT, type CadenceSnapshot } from './csc'
import type { PowerSourceMode } from './domain/powerSourceMode'
import { workoutNeedsFtp } from './domain/resolveTarget'
import {
  DEFAULT_INTENSITY_PERCENT,
  FLAT_GRADE_PERCENT,
  formatGradePercent,
  type RideKeyAction,
} from './domain/rideIntensity'
import {
  buildRideChartSeries,
  splitRideChartSeries,
} from './chart/metricSeries'
import type { TrainerSnapshot } from './ftms'
import type { HeartRateSnapshot } from './hrm'
import { PowerProfileLine } from './PowerProfileLine'
import { RideIntensityControl } from './RideIntensityControl'
import { RpeScale } from './RpeScale'
import { SessionModule } from './SessionModule'
import {
  chartFromScheduledWorkout,
  scheduledDurationLabel,
  scheduledOutcomeLabel,
  scheduledMeta,
  sessionTitle,
} from './session/sessionModuleHelpers'
import { PageHeader } from './PageHeader'
import { SensorStatusStrip } from './SensorStatusStrip'
import type { RunnerSnapshot } from './workout/workoutRunner'

type Props = {
  snapshot: TrainerSnapshot
  meter: PowerMeterSnapshot
  /** Rolling ~5s average of Meter − Trainer (null when window empty). */
  alignmentDelta: number | null
  /** Locked at Start; drives Live Power primary while riding. */
  powerSourceMode: PowerSourceMode
  heartRate: HeartRateSnapshot
  cadence: CadenceSnapshot
  workouts: Workout[]
  todaysScheduled: ScheduledRide[]
  selectedWorkoutId: string
  selectedScheduledRideId: string | null
  runner: RunnerSnapshot
  plannedProfile: PowerProfilePoint[]
  /** Ridden targets: plan after Ride Intensity, or Free Ride targets. */
  targetProfile: PowerProfilePoint[] | null
  achievedProfile: PowerProfilePoint[]
  saveMessage: string | null
  /** The ride just saved, offered for a Session RPE until the next Start. */
  savedRide: Pick<Activity, 'id' | 'rpe' | 'rpeNote'> | null
  onRideRated: (activity: Activity) => void
  ftpWatts: number | null
  onSelectWorkout: (
    id: string,
    purpose?: string | null,
    scheduledRideId?: string | null,
  ) => void
  onOpenDevices: () => void
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onSkip: () => void
  onStop: () => void
  /** End the Workout and keep the same ride going as a Free Ride. */
  onContinueAsFreeRide: () => void
  /** Ride Intensity (Workout), or Free Ride gradient or held watts. */
  onRideAdjust: (action: RideKeyAction) => void
}

function devicePowerLabel(
  status: 'missing' | 'stale' | 'fresh',
  watts: number | null,
): string {
  if (status === 'missing' || watts === null) return '—'
  return String(watts)
}

function livePowerHint(
  mode: PowerSourceMode,
  status: 'missing' | 'stale' | 'fresh',
): string {
  const source = mode === 'meter' ? 'meter' : 'trainer'
  switch (status) {
    case 'missing':
      return 'No power data yet'
    case 'stale':
      return `Stale — no recent ${source} power`
    case 'fresh':
      return `Live Power (${source})`
  }
}

/** `224 W` plus `of 280 W` when Ride Intensity moved the target off plan. */
function TargetTile({ runner }: { runner: RunnerSnapshot }) {
  const scaled =
    runner.intensityPercent !== DEFAULT_INTENSITY_PERCENT &&
    runner.stepPlannedWatts !== null
  return (
    <div
      className="live-metric-tile"
      data-intensity={scaled ? 'changed' : undefined}
    >
      <span className="live-metric-label">Target</span>
      {runner.stepType === 'open' ? (
        <span className="live-metric-value">Open</span>
      ) : (
        <>
          <span className="live-metric-value">
            {runner.stepTargetWatts === null ? '—' : runner.stepTargetWatts}
          </span>
          <span className="live-metric-unit">W</span>
        </>
      )}
      {scaled && (
        <span className="live-metric-original">
          of {runner.stepPlannedWatts} W · {runner.intensityPercent}%
        </span>
      )}
    </div>
  )
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function LiveDisplay({
  snapshot,
  meter,
  alignmentDelta,
  powerSourceMode,
  heartRate,
  cadence,
  workouts,
  todaysScheduled,
  selectedWorkoutId,
  selectedScheduledRideId,
  runner,
  plannedProfile,
  targetProfile,
  achievedProfile,
  saveMessage,
  savedRide,
  onRideRated,
  ftpWatts,
  onSelectWorkout,
  onOpenDevices,
  onStart,
  onPause,
  onResume,
  onSkip,
  onStop,
  onContinueAsFreeRide,
  onRideAdjust,
}: Props) {
  const connected = snapshot.connectionState === 'connected'
  const meterConnected = meter.connectionState === 'connected'
  const meterPrimary = powerSourceMode === 'meter'
  const hrConnected = heartRate.connectionState === 'connected'
  const cadenceConnected = cadence.connectionState === 'connected'
  const inWorkout =
    runner.status === 'running' ||
    runner.status === 'paused' ||
    runner.status === 'completed' ||
    runner.status === 'stopped'
  const selected = workouts.find((w) => w.id === selectedWorkoutId)
  const needsFtp = selected ? workoutNeedsFtp(selected.steps) : false
  const structuredReady =
    selectedWorkoutId !== '' &&
    (!needsFtp || (ftpWatts !== null && ftpWatts > 0))
  const canStart =
    connected &&
    (selectedWorkoutId === '' || structuredReady) &&
    (runner.status === 'idle' ||
      runner.status === 'completed' ||
      runner.status === 'stopped')
  const selectingLocked =
    runner.status === 'running' || runner.status === 'paused'
  const isFreeRide = runner.workoutId === null && runner.workoutName === 'Free Ride'
  const workoutName = (id: string) =>
    workouts.find((w) => w.id === id)?.name ?? 'Workout'
  const selectedFromToday = todaysScheduled.some(
    (ride) =>
      selectedScheduledRideId != null
        ? ride.id === selectedScheduledRideId
        : ride.workoutId === selectedWorkoutId,
  )
  const calendarSelection =
    selectedWorkoutId !== '' && !selectedFromToday ? selected : null
  const calendarChart = calendarSelection
    ? chartFromScheduledWorkout(calendarSelection, ftpWatts)
    : null

  function toggleRide(ride: ScheduledRide): void {
    if (ride.status === 'completed' || ride.status === 'skipped') return
    if (selectedScheduledRideId === ride.id) {
      onSelectWorkout('', null, null)
      return
    }
    onSelectWorkout(ride.workoutId, ride.purpose ?? null, ride.id)
  }

  const displayCadenceRpm =
    cadenceConnected && cadence.rpm !== null
      ? cadence.rpm
      : snapshot.cadenceRpm
  const displayCadenceSource =
    cadenceConnected && cadence.rpm !== null ? 'sensor' : 'trainer'
  const showSecondary =
    heartRate.bpm !== null ||
    displayCadenceRpm !== null ||
    snapshot.speedKmh !== null ||
    hrConnected ||
    cadenceConnected
  const rideSeries = buildRideChartSeries({
    planned: plannedProfile,
    target: targetProfile,
    achieved: achievedProfile,
  })
  const { power: powerSeries, body: bodySeries } =
    splitRideChartSeries(rideSeries)
  const showChart = powerSeries.length > 0
  const showBodyChart = bodySeries.length > 0
  const chartMaxTSec = plannedProfile.length
    ? Math.max(...plannedProfile.map((p) => p.tSec))
    : undefined
  /** Soft riding mode: setup collapses only while actively riding. */
  const riding =
    runner.status === 'running' || runner.status === 'paused'
  const primaryStatus = meterPrimary ? meter.powerStatus : snapshot.powerStatus
  const primaryWatts = meterPrimary ? meter.watts : snapshot.watts
  const secondaryLabel = meterPrimary ? 'Trainer' : 'Meter'
  const secondaryWatts = meterPrimary
    ? devicePowerLabel(snapshot.powerStatus, snapshot.watts)
    : devicePowerLabel(meter.powerStatus, meter.watts)
  const secondaryStatus = meterPrimary ? snapshot.powerStatus : meter.powerStatus
  const showAlignment =
    meterConnected ||
    meter.connectionState === 'disconnected-with-reconnect' ||
    meter.deviceName !== null ||
    meterPrimary
  const chartCursorSec =
    riding || inWorkout ? runner.elapsedSec : null
  const sensors = [
    {
      id: 'trainer',
      label: 'Trainer',
      connectionState: snapshot.connectionState,
      deviceName:
        snapshot.deviceName ?? snapshot.rememberedDevice?.name ?? null,
    },
    {
      id: 'meter',
      label: 'Meter',
      connectionState: meter.connectionState,
      deviceName:
        meter.deviceName ?? meter.rememberedDevice?.name ?? null,
    },
    {
      id: 'hr',
      label: 'HR',
      connectionState: heartRate.connectionState,
      deviceName:
        heartRate.deviceName ?? heartRate.rememberedDevice?.name ?? null,
    },
    {
      id: 'cadence',
      label: 'Cadence',
      connectionState: cadence.connectionState,
      deviceName:
        cadence.deviceName ?? cadence.rememberedDevice?.name ?? null,
    },
  ]

  return (
    <div className={`live-display${riding ? ' live-display-riding' : ''}`}>
      <PageHeader
        title="Ride"
        status={
          <div className="sensor-status-row">
            <SensorStatusStrip sensors={sensors} ftpWatts={ftpWatts} />
            <button
              type="button"
              className="linkish"
              onClick={onOpenDevices}
            >
              Manage on Devices
            </button>
          </div>
        }
      />

      {!snapshot.webBluetoothSupported && (
        <p className="banner warn">
          Web Bluetooth unavailable. Open this app in desktop Chrome or Edge on
          localhost.
        </p>
      )}

      {snapshot.lastError && <p className="banner error">{snapshot.lastError}</p>}
      {meter.lastError && <p className="banner error">{meter.lastError}</p>}
      {heartRate.lastError && (
        <p className="banner error">{heartRate.lastError}</p>
      )}
      {cadence.lastError && <p className="banner error">{cadence.lastError}</p>}
      {cadenceConnected && cadence.rpm === null && !cadence.lastError && (
        <p className="banner warn">{CADENCE_WAITING_HINT}</p>
      )}
      {saveMessage && <p className="banner warn">{saveMessage}</p>}

      {!riding && savedRide && (
        <section className="panel-block rate-ride" aria-label="Rate this ride">
          <h2>How hard was the whole ride?</h2>
          <RpeScale
            activityId={savedRide.id}
            rpe={savedRide.rpe ?? null}
            rpeNote={savedRide.rpeNote ?? null}
            onRated={onRideRated}
          />
          <p className="muted">
            Optional. You can also rate it or change it later in History.
          </p>
        </section>
      )}

      <section className="power-panel" aria-live="polite">
        {showChart && (
          <div className="ride-chart ride-chart-hero">
            <div className="ride-chart-stack">
              <PowerProfileLine
                className="ride-power-chart"
                label="Live power versus time with power zones"
                height={360}
                width={960}
                ftpWatts={ftpWatts}
                maxTSec={chartMaxTSec}
                cursorSec={chartCursorSec}
                series={powerSeries}
                showAxes
                hideXAxis={showBodyChart}
              />
              {showBodyChart && (
                <PowerProfileLine
                  className="ride-body-chart"
                  label="Heart rate and cadence versus time"
                  height={120}
                  width={960}
                  maxTSec={chartMaxTSec}
                  cursorSec={chartCursorSec}
                  series={bodySeries}
                  showAxes
                />
              )}
            </div>
            <p
              className={`chart-legend muted${riding ? ' chart-legend-compact' : ''}`}
            >
              {ftpWatts !== null && ftpWatts > 0 && (
                <span className="legend-zones">Zones</span>
              )}
              {rideSeries.map((s) => (
                <span
                  key={s.tone}
                  className={`legend-${s.tone}`}
                >
                  {s.label}
                </span>
              ))}
            </p>
            {ftpWatts === null || ftpWatts <= 0 ? (
              <p className="alignment-hint muted">
                Set FTP via MCP (set_ftp) to show Power Zone bands.
              </p>
            ) : null}
          </div>
        )}

        {riding ? (
          <div className="live-metrics-hud">
            {inWorkout && (
              <div className="live-metrics-hud-title">
                <p className="workout-live-title">
                  {isFreeRide || runner.stepCount === 0
                    ? 'Free Ride'
                    : `${runner.workoutName ?? 'Workout'} · step ${runner.stepIndex + 1}/${runner.stepCount}${runner.stepType ? ` · ${runner.stepType}` : ''}`}
                </p>
                {runner.freeRideFromSec !== null && (
                  <p className="muted live-metrics-hud-note">
                    Workout ended at {formatClock(runner.freeRideFromSec)}. Still
                    recording; Stop saves it all as one ride.
                  </p>
                )}
              </div>
            )}

            <div className="live-metric-rail live-metric-rail-body">
              {(heartRate.bpm !== null || hrConnected) && (
                <div className="live-metric-tile" data-status={heartRate.status}>
                  <span className="live-metric-label">HR</span>
                  <span className="live-metric-value">
                    {heartRate.bpm === null ? '—' : heartRate.bpm}
                  </span>
                  <span className="live-metric-unit">bpm</span>
                </div>
              )}
              {(displayCadenceRpm !== null || cadenceConnected) && (
                <div
                  className="live-metric-tile"
                  data-status={
                    cadenceConnected ? cadence.status : snapshot.powerStatus
                  }
                  title={
                    displayCadenceSource === 'sensor'
                      ? 'Cadence sensor'
                      : 'Trainer cadence'
                  }
                >
                  <span className="live-metric-label">Cadence</span>
                  <span className="live-metric-value">
                    {displayCadenceRpm === null
                      ? '—'
                      : displayCadenceRpm.toFixed(0)}
                  </span>
                  <span className="live-metric-unit">rpm</span>
                </div>
              )}
              {snapshot.speedKmh !== null && (
                <div className="live-metric-tile">
                  <span className="live-metric-label">Speed</span>
                  <span className="live-metric-value">
                    {snapshot.speedKmh.toFixed(1)}
                  </span>
                  <span className="live-metric-unit">km/h</span>
                </div>
              )}
            </div>

            <div className="live-metric-primary">
              <p className="power-hint">
                {livePowerHint(powerSourceMode, primaryStatus)}
              </p>
              <p className="power-value" data-status={primaryStatus}>
                {devicePowerLabel(primaryStatus, primaryWatts)}
                <span className="power-unit">W</span>
              </p>
              {showAlignment && (
                <p
                  className="alignment-row alignment-row-compact"
                  data-status={secondaryStatus}
                  title="Power Alignment · 5s avg · Meter − Trainer"
                >
                  <span className="alignment-label">{secondaryLabel}</span>
                  <span className="alignment-watts">
                    {secondaryWatts}
                    <span className="power-unit">W</span>
                  </span>
                  <span className="alignment-delta">
                    Δ {formatAlignmentDelta(alignmentDelta)}
                  </span>
                </p>
              )}
            </div>

            <div className="live-metric-rail live-metric-rail-session">
              {inWorkout &&
                (isFreeRide || runner.stepCount === 0) &&
                runner.stepTargetWatts !== null && (
                  <TargetTile runner={runner} />
                )}
              {inWorkout &&
                (isFreeRide || runner.stepCount === 0) &&
                runner.simulationGradePercent !== null &&
                snapshot.ergControlAvailable &&
                !runner.simulationBlocked && (
                  <div className="live-metric-tile">
                    <span className="live-metric-label">Gradient</span>
                    <span className="live-metric-value">
                      {formatGradePercent(runner.simulationGradePercent)}
                    </span>
                  </div>
                )}
              {inWorkout &&
                !(isFreeRide || runner.stepCount === 0) && (
                  <>
                    <TargetTile runner={runner} />
                    <div className="live-metric-tile live-metric-next">
                      <span className="live-metric-label">Left</span>
                      <span className="live-metric-value">
                        {formatClock(runner.stepRemainingSec)}
                      </span>
                    </div>
                  </>
                )}
              {inWorkout && (
                <div className="live-metric-tile">
                  <span className="live-metric-label">Elapsed</span>
                  <span className="live-metric-value">
                    {formatClock(runner.elapsedSec)}
                  </span>
                </div>
              )}
              {inWorkout &&
                !(isFreeRide || runner.stepCount === 0) &&
                !snapshot.ergControlAvailable && (
                  <p className="muted live-metric-note">
                    Display-only targets — trainer ERG not available.
                  </p>
                )}
            </div>
          </div>
        ) : (
          <>
            <div className="live-metrics-row">
              <div className="live-metric-primary">
                <p className="power-hint">
                  {livePowerHint(powerSourceMode, primaryStatus)}
                </p>
                <p className="power-value" data-status={primaryStatus}>
                  {devicePowerLabel(primaryStatus, primaryWatts)}
                  <span className="power-unit">W</span>
                </p>
              </div>

              {showSecondary && (
                <p className="secondary-metrics">
                  {(heartRate.bpm !== null || hrConnected) && (
                    <span data-status={heartRate.status}>
                      {heartRate.bpm === null ? '—' : heartRate.bpm} bpm
                    </span>
                  )}
                  {(displayCadenceRpm !== null || cadenceConnected) && (
                    <span
                      data-status={
                        cadenceConnected ? cadence.status : snapshot.powerStatus
                      }
                      title={
                        displayCadenceSource === 'sensor'
                          ? 'Cadence sensor'
                          : 'Trainer cadence'
                      }
                    >
                      {displayCadenceRpm === null
                        ? '—'
                        : `${displayCadenceRpm.toFixed(0)} rpm`}
                    </span>
                  )}
                  {snapshot.speedKmh !== null && (
                    <span>{snapshot.speedKmh.toFixed(1)} km/h</span>
                  )}
                </p>
              )}
            </div>

            {showAlignment && (
              <div className="power-alignment" data-status={secondaryStatus}>
                <p className="alignment-row">
                  <span className="alignment-label">{secondaryLabel}</span>
                  <span className="alignment-watts">
                    {secondaryWatts}
                    <span className="power-unit">W</span>
                  </span>
                  <span className="alignment-delta" title="Meter − Trainer">
                    Δ {formatAlignmentDelta(alignmentDelta)}
                  </span>
                </p>
                <p className="alignment-hint muted">
                  {meterPrimary
                    ? 'Meter-primary · targets follow Assioma; trainer runs hybrid ERG'
                    : 'Power Alignment · 5s avg · connect meter at Start for meter-primary'}
                </p>
              </div>
            )}

            {inWorkout && (
              <div className="workout-live">
                {isFreeRide || runner.stepCount === 0 ? (
                  <>
                    <p className="workout-live-title">Free Ride</p>
                    <p className="workout-live-targets">
                      <span>
                        Elapsed{' '}
                        <strong>{formatClock(runner.elapsedSec)}</strong>
                      </span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="workout-live-title">
                      {runner.workoutName ?? 'Workout'} · step{' '}
                      {runner.stepIndex + 1}/{runner.stepCount}
                      {runner.stepType ? ` · ${runner.stepType}` : ''}
                    </p>
                    <p className="workout-live-targets">
                      <span>
                        Target{' '}
                        <strong>
                          {runner.stepType === 'open'
                            ? 'Open'
                            : runner.stepTargetWatts === null
                              ? '—'
                              : `${runner.stepTargetWatts} W`}
                        </strong>
                        {runner.intensityPercent !== DEFAULT_INTENSITY_PERCENT &&
                          runner.stepPlannedWatts !== null && (
                            <span className="muted">
                              {' '}
                              of {runner.stepPlannedWatts} W ·{' '}
                              {runner.intensityPercent}%
                            </span>
                          )}
                      </span>
                      <span>
                        Left{' '}
                        <strong>{formatClock(runner.stepRemainingSec)}</strong>
                      </span>
                      <span>
                        Elapsed{' '}
                        <strong>{formatClock(runner.elapsedSec)}</strong>
                      </span>
                    </p>
                    {runner.simulationBlocked && (
                      <p className="muted">
                        Trainer stayed in ERG. Resume tries flat simulation
                        again.
                      </p>
                    )}
                    {!snapshot.ergControlAvailable && (
                      <p className="muted">
                        Display-only targets — trainer ERG not available on this
                        connection.
                      </p>
                    )}
                  </>
                )}
                {(runner.status === 'completed' ||
                  runner.status === 'stopped') && (
                  <p className="muted">
                    {isFreeRide ? 'Free Ride' : 'Workout'} {runner.status}.
                    Activity saved when companion is up.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {riding &&
        runner.stepType !== 'open' &&
        (isFreeRide || runner.stepCount === 0 ? (
          runner.stepTargetWatts === null ? (
            <RideIntensityControl
              mode="freeRideGradient"
              gradePercent={runner.simulationGradePercent ?? FLAT_GRADE_PERCENT}
              blocked={runner.simulationBlocked}
              ergAvailable={snapshot.ergControlAvailable}
              onNudge={(delta) => onRideAdjust({ kind: 'nudge', delta })}
              onReset={() => onRideAdjust({ kind: 'reset' })}
              onToggleHold={() => onRideAdjust({ kind: 'toggleHold' })}
            />
          ) : (
            <RideIntensityControl
              mode="freeRideTarget"
              targetWatts={runner.stepTargetWatts}
              ftpWatts={ftpWatts}
              ergAvailable={snapshot.ergControlAvailable}
              onNudge={(delta) => onRideAdjust({ kind: 'nudge', delta })}
              onToggleHold={() => onRideAdjust({ kind: 'toggleHold' })}
            />
          )
        ) : (
          <RideIntensityControl
            mode="workout"
            intensityPercent={runner.intensityPercent}
            ergAvailable={snapshot.ergControlAvailable}
            onNudge={(delta) => onRideAdjust({ kind: 'nudge', delta })}
            onReset={() => onRideAdjust({ kind: 'reset' })}
          />
        ))}

      {riding && (
        <div className="actions ride-controls">
          {runner.status === 'running' && (
            <>
              <button
                type="button"
                onClick={onPause}
                aria-keyshortcuts="Space"
                title="Pause (Space)"
              >
                Pause
              </button>
              {!isFreeRide && runner.stepCount > 0 && (
                <button type="button" onClick={onSkip}>
                  Skip interval
                </button>
              )}
              {!isFreeRide && runner.stepCount > 0 && (
                <button type="button" onClick={onContinueAsFreeRide}>
                  Continue as Free Ride
                </button>
              )}
              <button type="button" className="danger" onClick={onStop}>
                Stop
              </button>
            </>
          )}
          {runner.status === 'paused' && (
            <>
              <button
                type="button"
                className="primary"
                onClick={onResume}
                aria-keyshortcuts="Space"
                title="Resume (Space)"
              >
                Resume
              </button>
              {!isFreeRide && runner.stepCount > 0 && (
                <button type="button" onClick={onSkip}>
                  Skip interval
                </button>
              )}
              {!isFreeRide && runner.stepCount > 0 && (
                <button type="button" onClick={onContinueAsFreeRide}>
                  Continue as Free Ride
                </button>
              )}
              <button type="button" className="danger" onClick={onStop}>
                Stop
              </button>
            </>
          )}
        </div>
      )}

      {!riding && (
        <section className="ride-plan panel-block" aria-label="Ride">
          <h2>Ride</h2>
          {todaysScheduled.length === 0 && !calendarSelection ? (
            <p className="muted">
              No rides scheduled for today — Start records a Free Ride, or pick
              one on Calendar.
            </p>
          ) : (
            <ul className="entity-list">
              {todaysScheduled.map((ride) => {
                const isSelected = selectedScheduledRideId === ride.id
                const outcome = scheduledOutcomeLabel(ride)
                const startable =
                  ride.status !== 'completed' && ride.status !== 'skipped'
                const workout = workouts.find((w) => w.id === ride.workoutId)
                const chart = chartFromScheduledWorkout(workout, ftpWatts)
                return (
                  <SessionModule
                    key={ride.id}
                    title={sessionTitle(workoutName(ride.workoutId), 'scheduled')}
                    meta={scheduledMeta(
                      ride.startsAt,
                      scheduledDurationLabel(workout, ftpWatts),
                      outcome,
                    )}
                    purpose={ride.purpose}
                    chartLabel={`${workoutName(ride.workoutId)} planned Power Profile`}
                    series={chart.series}
                    needsFtpToPreview={chart.needsFtpToPreview}
                    actions={
                      <button
                        type="button"
                        className={isSelected ? 'primary' : undefined}
                        disabled={selectingLocked || !startable}
                        onClick={() => toggleRide(ride)}
                      >
                        {!startable
                          ? outcome ?? 'Done'
                          : isSelected
                            ? 'Selected'
                            : 'Select'}
                      </button>
                    }
                  />
                )
              })}
              {calendarSelection && calendarChart && (
                <SessionModule
                  key={`cal-${calendarSelection.id}`}
                  title={sessionTitle(calendarSelection.name, 'scheduled')}
                  meta={scheduledMeta(
                    null,
                    scheduledDurationLabel(calendarSelection, ftpWatts),
                    null,
                    'From Calendar',
                  )}
                  chartLabel={`${calendarSelection.name} planned Power Profile`}
                  series={calendarChart.series}
                  needsFtpToPreview={calendarChart.needsFtpToPreview}
                  actions={
                    <button
                      type="button"
                      className="primary"
                      disabled={selectingLocked}
                      onClick={() => onSelectWorkout('', null, null)}
                    >
                      Selected
                    </button>
                  }
                />
              )}
            </ul>
          )}
          {selectedWorkoutId !== '' && (
            <button
              type="button"
              className="ride-plan-clear"
              disabled={selectingLocked}
              onClick={() => onSelectWorkout('', null, null)}
            >
              Clear · Free Ride instead
            </button>
          )}
          {needsFtp && (ftpWatts === null || ftpWatts <= 0) && (
            <p className="banner warn">
              This Workout uses %FTP or zones — set FTP via MCP (set_ftp)
              first.
            </p>
          )}
          <div className="actions ride-start">
            <button
              type="button"
              className="primary"
              disabled={!canStart}
              onClick={onStart}
            >
              {selectedWorkoutId ? 'Start workout' : 'Start Free Ride'}
            </button>
          </div>
          {!canStart && !connected && (
            <p className="muted ride-start-hint">
              <button
                type="button"
                className="linkish"
                onClick={onOpenDevices}
              >
                {snapshot.rememberedDevice?.name
                  ? `Connect your trainer (${snapshot.rememberedDevice.name}) on Devices`
                  : 'Connect trainer on Devices'}
              </button>{' '}
              to enable Start.
            </p>
          )}
        </section>
      )}
    </div>
  )
}
