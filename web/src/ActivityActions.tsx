import { useRef, useState } from 'react'
import type { Activity } from './api'
import { downloadActivityFit } from './export/downloadActivityFit'
import { uploadActivityFitToStrava } from './export/uploadActivityToStrava'
import { RpeScale } from './RpeScale'
import { ScheduleAgain } from './ScheduleAgain'

type Props = {
  activity: Activity
  onActivityUpdate?: (activity: Activity) => void
  onScheduled?: () => void
}

export function ActivityActions({
  activity,
  onActivityUpdate,
  onScheduled,
}: Props) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [rating, setRating] = useState(false)
  const rateButtonRef = useRef<HTMLButtonElement>(null)
  const rpe = activity.rpe ?? null

  async function onUpload(): Promise<void> {
    const already = Boolean(activity.stravaUpload)
    if (
      already &&
      !window.confirm(
        'This Activity was already uploaded to Strava. Upload again?',
      )
    ) {
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const updated = await uploadActivityFitToStrava(activity, {
        force: already,
      })
      onActivityUpdate?.(updated)
      setMessage('Uploaded to Strava.')
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="activity-actions">
      <div className="activity-action-buttons">
        <button
          type="button"
          className="export-fit"
          onClick={() => downloadActivityFit(activity)}
        >
          Export FIT
        </button>
        <button
          type="button"
          className="export-fit"
          disabled={busy}
          onClick={() => void onUpload()}
        >
          {busy ? 'Uploading…' : 'Upload to Strava'}
        </button>
        <button
          ref={rateButtonRef}
          type="button"
          className="export-fit"
          aria-expanded={rating}
          onClick={() => setRating((open) => !open)}
        >
          {rpe === null ? 'Rate RPE' : 'Change RPE'}
        </button>
        <ScheduleAgain activity={activity} onScheduled={onScheduled} />
      </div>
      {rating && (
        <RpeScale
          activityId={activity.id}
          rpe={rpe}
          rpeNote={activity.rpeNote ?? null}
          onRated={(updated) => onActivityUpdate?.(updated)}
          onNoteSaved={() => {
            setRating(false)
            // The scale closes, so the keyboard goes back to what opened it.
            rateButtonRef.current?.focus()
          }}
        />
      )}
      {activity.stravaUpload && (
        <p className="muted activity-upload-meta">
          Strava upload #{activity.stravaUpload.uploadId}
          {activity.stravaUpload.stravaActivityId
            ? ` · activity ${activity.stravaUpload.stravaActivityId}`
            : ''}
        </p>
      )}
      {message && <p className="muted activity-upload-meta">{message}</p>}
    </div>
  )
}
