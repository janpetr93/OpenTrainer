import { useId, useState } from 'react'
import { rateActivity, type Activity, type SessionRating } from './api'
import { RPE_NOTE_MAX_LENGTH, RPE_VALUES, rpeWord } from './domain/sessionRpe'

type Props = {
  activityId: string
  rpe: number | null
  rpeNote: string | null
  onRated: (activity: Activity) => void
  /** The rider pressed Save note and it was saved. */
  onNoteSaved?: () => void
}

/** Ten buttons that rate how hard a saved ride felt (Session RPE), and a note. */
export function RpeScale({
  activityId,
  rpe,
  rpeNote,
  onRated,
  onNoteSaved,
}: Props) {
  const noteId = useId()
  /** What is being saved; null when nothing is on its way. */
  const [pending, setPending] = useState<SessionRating | null>(null)
  const [draft, setDraft] = useState(rpeNote ?? '')
  const [error, setError] = useState<string | null>(null)
  const shown = pending?.rpe === undefined ? rpe : pending.rpe
  const note = draft.trim() || null
  const noteChanged = note !== rpeNote

  async function save(rating: SessionRating): Promise<boolean> {
    if (pending) return false
    setPending(rating)
    setError(null)
    try {
      onRated(await rateActivity(activityId, rating))
      return true
    } catch (err) {
      setError(
        `Could not save the rating: ${err instanceof Error ? err.message : String(err)}`,
      )
      return false
    } finally {
      setPending(null)
    }
  }

  function rate(next: number | null): void {
    if (next === rpe) return
    // A note typed before the tap is saved with it, so it cannot be left behind.
    void save(noteChanged ? { rpe: next, rpeNote: note } : { rpe: next })
  }

  async function saveNote(): Promise<void> {
    if (await save({ rpeNote: note })) onNoteSaved?.()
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
            onClick={() => rate(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <div className="rpe-scale-caption">
        <p className="muted" aria-live="polite">
          {shown === null
            ? '1 very easy · 5 moderate · 10 all out'
            : `RPE ${shown} · ${rpeWord(shown)}`}
        </p>
        {shown !== null && (
          <button type="button" className="linkish" onClick={() => rate(null)}>
            Clear
          </button>
        )}
      </div>
      <div className="rpe-note">
        <label htmlFor={noteId}>Note</label>
        <textarea
          id={noteId}
          rows={2}
          maxLength={RPE_NOTE_MAX_LENGTH}
          placeholder="What limited you? For example: legs, not heart"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        {/* Stays in place when there is nothing to save, so the row does not jump. */}
        <button
          type="button"
          disabled={!noteChanged || pending !== null}
          onClick={() => void saveNote()}
        >
          {noteChanged || note === null ? 'Save note' : 'Note saved'}
        </button>
      </div>
      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
