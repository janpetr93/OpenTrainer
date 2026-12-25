import {
  DEFAULT_INTENSITY_PERCENT,
  FLAT_GRADE_PERCENT,
  FREE_RIDE_BIG_STEP_GRADE,
  FREE_RIDE_BIG_STEP_WATTS,
  FREE_RIDE_SMALL_STEP_GRADE,
  FREE_RIDE_SMALL_STEP_WATTS,
  INTENSITY_BIG_STEP,
  INTENSITY_SMALL_STEP,
  MAX_FREE_RIDE_GRADE_PERCENT,
  MAX_FREE_RIDE_TARGET_WATTS,
  MAX_INTENSITY_PERCENT,
  MIN_FREE_RIDE_GRADE_PERCENT,
  MIN_FREE_RIDE_TARGET_WATTS,
  MIN_INTENSITY_PERCENT,
  formatGradePercent,
} from './domain/rideIntensity'

type WorkoutProps = {
  mode: 'workout'
  intensityPercent: number
  onReset: () => void
}

type GradientProps = {
  mode: 'freeRideGradient'
  gradePercent: number
  /** The trainer rejected the gradient and kept its previous resistance. */
  blocked: boolean
  onReset: () => void
  onToggleHold: () => void
}

type TargetProps = {
  mode: 'freeRideTarget'
  targetWatts: number
  ftpWatts: number | null
  onToggleHold: () => void
}

type Props = (WorkoutProps | GradientProps | TargetProps) & {
  /** False when the trainer cannot be controlled on this connection. */
  ergAvailable: boolean
  onNudge: (delta: number) => void
}

/** What the shared row shows for one mode. */
type View = {
  ariaLabel: string
  label: string
  /** Names the step buttons for a screen reader: `Gradient +0.5%`. */
  stepName: string
  unit: string
  small: number
  big: number
  value: string
  detail: string | null
  changed: boolean
  atMin: boolean
  atMax: boolean
  keys: string
  unavailable: string
}

function viewFor(props: Props): View {
  switch (props.mode) {
    case 'workout': {
      const changed = props.intensityPercent !== DEFAULT_INTENSITY_PERCENT
      return {
        ariaLabel: 'Ride Intensity',
        label: 'Intensity',
        stepName: 'Intensity',
        unit: '%',
        small: INTENSITY_SMALL_STEP,
        big: INTENSITY_BIG_STEP,
        value: `${props.intensityPercent}%`,
        detail: changed ? 'of plan' : 'as planned',
        changed,
        atMin: props.intensityPercent <= MIN_INTENSITY_PERCENT,
        atMax: props.intensityPercent >= MAX_INTENSITY_PERCENT,
        keys: 'Space pause · ↑/↓ ±1% · Shift ±5% · R reset',
        unavailable: 'Trainer ERG not available — targets are display-only.',
      }
    }
    case 'freeRideGradient': {
      const flat = props.gradePercent === FLAT_GRADE_PERCENT
      return {
        ariaLabel: 'Free Ride gradient',
        label: 'Gradient',
        stepName: 'Gradient',
        unit: '%',
        small: FREE_RIDE_SMALL_STEP_GRADE,
        big: FREE_RIDE_BIG_STEP_GRADE,
        value: formatGradePercent(props.gradePercent),
        detail: flat ? 'flat road' : props.gradePercent > 0 ? 'uphill' : 'downhill',
        changed: false,
        atMin: props.gradePercent <= MIN_FREE_RIDE_GRADE_PERCENT,
        atMax: props.gradePercent >= MAX_FREE_RIDE_GRADE_PERCENT,
        keys: 'Space pause · ↑/↓ ±0.5% · Shift ±1% · R flat · H hold watts',
        unavailable:
          'Trainer control not available — the gradient does not change resistance.',
      }
    }
    case 'freeRideTarget':
      return {
        ariaLabel: 'Free Ride target',
        label: 'Holding',
        stepName: 'Target',
        unit: ' W',
        small: FREE_RIDE_SMALL_STEP_WATTS,
        big: FREE_RIDE_BIG_STEP_WATTS,
        value: `${props.targetWatts} W`,
        detail:
          props.ftpWatts !== null && props.ftpWatts > 0
            ? `${Math.round((props.targetWatts / props.ftpWatts) * 100)}% FTP`
            : null,
        changed: false,
        atMin: props.targetWatts <= MIN_FREE_RIDE_TARGET_WATTS,
        atMax: props.targetWatts >= MAX_FREE_RIDE_TARGET_WATTS,
        keys: 'Space pause · ↑/↓ ±5 W · Shift ±25 W · H back to gradient',
        unavailable: 'Trainer ERG not available — targets are display-only.',
      }
  }
}

function signed(n: number, unit: string): string {
  return `${n > 0 ? '+' : '−'}${Math.abs(n)}${unit}`
}

/**
 * Ride Intensity for a Workout (percent of plan), and for a Free Ride the road
 * gradient or the watts to hold. Keyboard shortcuts are handled app-wide in App.
 */
export function RideIntensityControl(props: Props) {
  const view = viewFor(props)
  const step = (delta: number, disabled: boolean) => (
    <button
      key={delta}
      type="button"
      className="ride-intensity-step"
      disabled={disabled}
      aria-label={`${view.stepName} ${signed(delta, view.unit)}`}
      onClick={() => props.onNudge(delta)}
    >
      {signed(delta, view.unit)}
    </button>
  )

  return (
    <section
      className="ride-intensity"
      data-changed={view.changed ? 'true' : undefined}
      aria-label={view.ariaLabel}
    >
      <div className="ride-intensity-row">
        <span className="ride-intensity-label">{view.label}</span>
        {step(-view.big, view.atMin)}
        {step(-view.small, view.atMin)}
        <output className="ride-intensity-value" aria-live="polite">
          <strong>{view.value}</strong>
          {view.detail && <span className="muted">{view.detail}</span>}
        </output>
        {step(view.small, view.atMax)}
        {step(view.big, view.atMax)}
        {props.mode === 'workout' && (
          <button
            type="button"
            className="ride-intensity-reset"
            disabled={!view.changed}
            onClick={props.onReset}
          >
            Reset 100%
          </button>
        )}
        {props.mode === 'freeRideGradient' && (
          <>
            <button
              type="button"
              className="ride-intensity-reset"
              disabled={props.gradePercent === FLAT_GRADE_PERCENT}
              onClick={props.onReset}
            >
              Flat
            </button>
            <button type="button" onClick={props.onToggleHold}>
              Hold watts
            </button>
          </>
        )}
        {props.mode === 'freeRideTarget' && (
          <button type="button" onClick={props.onToggleHold}>
            Back to gradient
          </button>
        )}
      </div>
      {props.mode === 'freeRideGradient' && props.blocked && (
        <p className="ride-intensity-hint" role="status">
          The trainer did not take the gradient, so its resistance has not
          changed. Press a gradient button to try again, or hold watts.
        </p>
      )}
      <p className="ride-intensity-hint muted">
        {props.ergAvailable
          ? `Keys work on any tab: ${view.keys}`
          : `${view.unavailable} ${view.keys}`}
      </p>
    </section>
  )
}
