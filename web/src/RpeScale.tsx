import { useState } from 'react'
import { setActivityRpe, type Activity } from './api'
import { RPE_VALUES, rpeWord } from './domain/sessionRpe'

type Props = {
  activityId: string
  rpe: number | null
  onRated: (activity: Activity) => void
}

/** Ten buttons that rate how hard a saved ride felt (Session RPE). */
export function RpeScale({ activityId, rpe, onRated }: Props) {
  /** The rating being saved; undefined when nothing is on its way. */
  const [pending, setPending] = useState<number | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const shown = pending === undefined ? rpe : pending

  async function rate(next: number | null): Promise<void> {
    if (pending !== undefined || next === rpe) return
    setPending(next)
    setError(null)
    try {
      onRated(await setActivityRpe(activityId, next))
    } catch (err) {
      setError(
        `Could not save the rating: ${err instanceof Error ? err.message : String(err)}`,
      )
    } finally {
      setPending(undefined)
    }
  }

  return (
    <div className="rpe-scale">
      <div className="rpe-scale-buttons" role="group" aria-label="RPE, 1 to 10">
        {RPE_VALUES.map((value) => (
          <button
            key={value}
            type="button"
            className={shown === value ? 'primary' : undefined}
            aria-pressed={shown === value}
            aria-label={`${value}, ${rpeWord(value)}`}
            title={rpeWord(value)}
            onClick={() => void rate(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <div className="rpe-scale-note">
        <p className="muted" aria-live="polite">
          {shown === null
            ? '1 very easy · 5 moderate · 10 all out'
            : `RPE ${shown} · ${rpeWord(shown)}`}
        </p>
        {shown !== null && (
          <button
            type="button"
            className="linkish"
            onClick={() => void rate(null)}
          >
            Clear
          </button>
        )}
      </div>
      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
