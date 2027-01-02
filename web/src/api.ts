export type WorkoutStepType = 'warmup' | 'steady' | 'recovery' | 'cooldown' | 'open'

export type PowerZoneId = 1 | 2 | 3 | 4 | 5 | 6 | 7

export type WorkoutStep = {
  type: WorkoutStepType
  durationSec: number
  targetWatts: number | null
  percentFtp: number | null
  zone: PowerZoneId | null
}

/** Plays `steps` `count` times. One level only — inner steps are not repeats. */
export type WorkoutRepeat = {
  type: 'repeat'
  count: number
  steps: WorkoutStep[]
}

export type WorkoutItem = WorkoutStep | WorkoutRepeat

export type RiderProfileZone = {
  zone: PowerZoneId
  name: string
  minPercentFtp: number
  maxPercentFtp: number | null
  minWatts: number
  maxWatts: number | null
  targetWatts: number
}

export type TrainingIntent = {
  goal: string
  horizon: string | null
  note: string | null
  maxHardDaysPerWeek?: number | null
  preferredLongRideWeekday?: number | null
  constraintsNote?: string | null
}

export type RiderProfile = {
  schemaVersion: number
  ftpWatts: number | null
  intent: TrainingIntent | null
  updatedAt: string
  zones: RiderProfileZone[] | null
}

export type PowerProfilePoint = {
  tSec: number
  /** Null on an Open Step: a gap in the planned profile, not 0 W. */
  watts: number | null
  /** Present when a Heart Rate Monitor was fresh at sample time. */
  hrBpm?: number | null
  /** Present when a Cadence Sensor (or trainer cadence) was fresh at sample time. */
  cadenceRpm?: number | null
  /** Present when Power Meter was fresh in trainer-primary (comparison). */
  meterWatts?: number | null
  /** Present when Trainer was fresh in meter-primary (ERG / alignment). */
  trainerWatts?: number | null
}

export type PowerSourceMode = 'meter' | 'trainer'

export type Workout = {
  id: string
  name: string
  steps: WorkoutItem[]
  plannedPowerProfile: PowerProfilePoint[]
  createdAt: string
}

export type ActivityStravaUpload = {
  uploadId: number
  stravaActivityId: number | null
  uploadedAt: string
}

export type TimeInZonesSec = Record<1 | 2 | 3 | 4 | 5 | 6 | 7, number>

export type SessionLoad = {
  ftpWattsAtSave: number
  normalizedPowerWatts: number | null
  intensityFactor: number | null
  trainingStressScore: number | null
  timeInZonesSec: TimeInZonesSec
}

export type SessionAdherence = {
  completionRatio: number
  /** Scored against the ridden targets when Ride Intensity changed. */
  targetAdherence: number
  /** Σ ridden ÷ Σ planned watts; present only when Ride Intensity changed. */
  intensityPercent?: number
}

export type Activity = {
  id: string
  startedAt: string
  durationSec: number
  averagePowerWatts: number | null
  maxPowerWatts: number | null
  achievedPowerProfile: PowerProfilePoint[]
  plannedPowerProfile: PowerProfilePoint[] | null
  /** Targets the rider asked for (Ride Intensity / Free Ride); null if none. */
  targetPowerProfile?: PowerProfilePoint[] | null
  /** Elapsed second where the Workout continued as a Free Ride; null if not. */
  freeRideFromSec?: number | null
  workoutId: string | null
  scheduledRideId?: string | null
  /** Session Purpose copied from Scheduled Ride when ridden. */
  purpose?: string | null
  sessionLoad?: SessionLoad | null
  sessionAdherence?: SessionAdherence | null
  /**
   * Mean Meter − Trainer watts over paired samples; null when none.
   */
  averageAlignmentDeltaWatts?: number | null
  primaryPowerSource?: PowerSourceMode | null
  /** Session RPE, 1-10: how hard the whole ride felt. Null when not rated. */
  rpe?: number | null
  /** The rider's own words next to the rating. Null when there are none. */
  rpeNote?: string | null
  stravaUpload?: ActivityStravaUpload | null
}

export type CalendarMirrorStatus = {
  configured: boolean
  linked: boolean
  calendarId: string | null
  lastError: string | null
}

export type StravaLinkStatus = {
  configured: boolean
  linked: boolean
  athleteName: string | null
  athleteId: number | null
  scope: string | null
}

export type ScheduledRideStatus = 'planned' | 'completed' | 'skipped'

export type ScheduledRide = {
  id: string
  workoutId: string
  startsAt: string
  /** Session Purpose — what this session is for. */
  purpose?: string | null
  status?: ScheduledRideStatus
  activityId?: string | null
  skipReason?: string | null
  /** Derived: planned and startsAt in the past. */
  missed?: boolean
  createdAt: string
}

export type BlockerKind = 'social' | 'run' | 'gym' | 'swim'

export type Blocker = {
  id: string
  kind: BlockerKind
  startsAt: string
  allDay: boolean
  durationMin: number | null
  label: string | null
  createdAt: string
}

async function parseJson<T>(res: Response): Promise<T> {
  const body = (await res.json()) as T & { error?: string }
  if (!res.ok) {
    throw new Error(body.error ?? `HTTP ${res.status}`)
  }
  return body
}

function normalizeStep(step: WorkoutStep): WorkoutStep {
  return {
    type: step.type,
    durationSec: step.durationSec,
    targetWatts: step.targetWatts ?? null,
    percentFtp: step.percentFtp ?? null,
    zone: step.zone ?? null,
  }
}

function normalizeItem(item: WorkoutItem): WorkoutItem {
  if (item.type === 'repeat') {
    return {
      type: 'repeat',
      count: item.count,
      steps: item.steps.map(normalizeStep),
    }
  }
  return normalizeStep(item)
}

function normalizeWorkout(workout: Workout): Workout {
  return {
    ...workout,
    steps: workout.steps.map(normalizeItem),
  }
}

export async function listWorkouts(): Promise<Workout[]> {
  const res = await fetch('/api/workouts')
  const body = await parseJson<{ workouts: Workout[] }>(res)
  return body.workouts.map(normalizeWorkout)
}

export async function createWorkout(input: {
  name: string
  steps: WorkoutItem[]
}): Promise<Workout> {
  const res = await fetch('/api/workouts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await parseJson<{ workout: Workout }>(res)
  return normalizeWorkout(body.workout)
}

export async function listActivities(
  options: { pastDays?: number; since?: string; until?: string } = { pastDays: 14 },
): Promise<Activity[]> {
  const params = new URLSearchParams()
  if (options.pastDays !== undefined) {
    params.set('pastDays', String(options.pastDays))
  }
  if (options.since) params.set('since', options.since)
  if (options.until) params.set('until', options.until)
  const qs = params.toString()
  const res = await fetch(`/api/activities${qs ? `?${qs}` : ''}`)
  const body = await parseJson<{ activities: Activity[] }>(res)
  return body.activities
}

export async function listScheduledRides(options: {
  since?: string
  until?: string
} = {}): Promise<ScheduledRide[]> {
  const params = new URLSearchParams()
  if (options.since) params.set('since', options.since)
  if (options.until) params.set('until', options.until)
  const qs = params.toString()
  const res = await fetch(`/api/scheduled-rides${qs ? `?${qs}` : ''}`)
  const body = await parseJson<{ scheduledRides: ScheduledRide[] }>(res)
  return body.scheduledRides
}

export async function listBlockers(options: {
  since?: string
  until?: string
} = {}): Promise<Blocker[]> {
  const params = new URLSearchParams()
  if (options.since) params.set('since', options.since)
  if (options.until) params.set('until', options.until)
  const qs = params.toString()
  const res = await fetch(`/api/blockers${qs ? `?${qs}` : ''}`)
  const body = await parseJson<{ blockers: Blocker[] }>(res)
  return body.blockers
}

export async function createScheduledRide(input: {
  workoutId: string
  startsAt: string
  purpose?: string | null
}): Promise<ScheduledRide> {
  const res = await fetch('/api/scheduled-rides', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await parseJson<{ scheduledRide: ScheduledRide }>(res)
  return body.scheduledRide
}

export async function deleteScheduledRide(id: string): Promise<void> {
  const res = await fetch(`/api/scheduled-rides/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
  await parseJson<{ ok: boolean }>(res)
}

export async function skipScheduledRide(
  id: string,
  reason?: string | null,
): Promise<ScheduledRide> {
  const res = await fetch(
    `/api/scheduled-rides/${encodeURIComponent(id)}/skip`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason ?? null }),
    },
  )
  const body = await parseJson<{ scheduledRide: ScheduledRide }>(res)
  return body.scheduledRide
}

export type SaveActivityInput = {
  startedAt: string
  durationSec: number
  averagePowerWatts: number | null
  maxPowerWatts: number | null
  achievedPowerProfile: PowerProfilePoint[]
  plannedPowerProfile: PowerProfilePoint[] | null
  targetPowerProfile?: PowerProfilePoint[] | null
  freeRideFromSec?: number | null
  workoutId: string | null
  scheduledRideId?: string | null
  purpose?: string | null
  primaryPowerSource?: PowerSourceMode | null
}

export type ErgCalibration = {
  scale: number
  offsetWatts: number
  updatedAt: string
}

export async function saveActivity(input: SaveActivityInput): Promise<Activity> {
  const res = await fetch('/api/activities', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await parseJson<{ activity: Activity }>(res)
  return body.activity
}

/** A field left out is kept; null clears it. */
export type SessionRating = { rpe?: number | null; rpeNote?: string | null }

/** Set the rider's Session RPE, its note, or both on a saved Activity. */
export async function rateActivity(
  id: string,
  rating: SessionRating,
): Promise<Activity> {
  const res = await fetch(`/api/activities/${encodeURIComponent(id)}/rpe`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(rating),
  })
  const body = await parseJson<{ activity: Activity }>(res)
  return body.activity
}

/** A ride that is still going, or paused after a crash, reload, or quit. */
export type InProgressRide = {
  startedAt: string
  updatedAt: string
  elapsedSec: number
  durationSec: number
  averagePowerWatts: number | null
  maxPowerWatts: number | null
  achievedPowerProfile: PowerProfilePoint[]
  plannedPowerProfile: PowerProfilePoint[] | null
  targetPowerProfile: PowerProfilePoint[] | null
  freeRideFromSec: number | null
  workoutId: string | null
  scheduledRideId: string | null
  purpose: string | null
  primaryPowerSource: PowerSourceMode | null
  ftpWatts: number | null
  freeRide: boolean
  intensityPercent: number
  intensityChanges: { tSec: number; percent: number }[]
  freeRideTargetWatts: number | null
  /** Null watts: the rider let go of the target and rode the gradient. */
  freeRideTargetChanges: { tSec: number; watts: number | null }[]
  freeRideGradePercent: number
}

export type InProgressRideInput = Omit<InProgressRide, 'updatedAt'>

export function saveActivityInputFromInProgress(
  ride: InProgressRide | InProgressRideInput,
): SaveActivityInput {
  return {
    startedAt: ride.startedAt,
    durationSec: ride.durationSec,
    averagePowerWatts: ride.averagePowerWatts,
    maxPowerWatts: ride.maxPowerWatts,
    achievedPowerProfile: ride.achievedPowerProfile,
    plannedPowerProfile: ride.plannedPowerProfile,
    targetPowerProfile: ride.targetPowerProfile,
    freeRideFromSec: ride.freeRideFromSec,
    workoutId: ride.workoutId,
    scheduledRideId: ride.scheduledRideId,
    purpose: ride.purpose,
    primaryPowerSource: ride.primaryPowerSource,
  }
}

export async function getInProgressRide(): Promise<InProgressRide | null> {
  const res = await fetch('/api/in-progress-ride')
  const body = await parseJson<{ inProgressRide: InProgressRide | null }>(res)
  return body.inProgressRide
}

export async function putInProgressRide(
  input: InProgressRideInput,
): Promise<void> {
  const res = await fetch('/api/in-progress-ride', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  await parseJson(res)
}

export async function deleteInProgressRide(): Promise<void> {
  const res = await fetch('/api/in-progress-ride', { method: 'DELETE' })
  await parseJson(res)
}

export async function companionHealthy(): Promise<boolean> {
  try {
    const res = await fetch('/api/health')
    return res.ok
  } catch {
    return false
  }
}

export async function getRiderProfile(): Promise<RiderProfile> {
  const res = await fetch('/api/profile')
  const body = await parseJson<{ profile: RiderProfile }>(res)
  return body.profile
}

export async function getErgCalibration(): Promise<ErgCalibration> {
  const res = await fetch('/api/erg-calibration')
  const body = await parseJson<{ calibration: ErgCalibration }>(res)
  return body.calibration
}

export async function putErgCalibration(input: {
  scale: number
  offsetWatts: number
}): Promise<ErgCalibration> {
  const res = await fetch('/api/erg-calibration', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await parseJson<{ calibration: ErgCalibration }>(res)
  return body.calibration
}

export type MmpPointView = {
  durationSec: number
  watts: number | null
  activityId: string | null
  startedAt: string | null
  percentFtp: number | null
}

export type MmpView = {
  points: MmpPointView[]
  computedAt: string | null
  stale: boolean
  setFtpWatts: number | null
  estimatedFtpWatts: number | null
  estimatedFtpDeltaWatts: number | null
  activityCount: number
}

export async function getMmp(): Promise<MmpView> {
  const res = await fetch('/api/mmp')
  const body = await parseJson<{ mmp: MmpView }>(res)
  return body.mmp
}

export async function recomputeMmp(): Promise<MmpView> {
  const res = await fetch('/api/mmp/recompute', { method: 'POST' })
  const body = await parseJson<{ mmp: MmpView }>(res)
  return body.mmp
}

export async function clearScheduledRides(input: {
  since: string
  until: string
}): Promise<number> {
  const res = await fetch('/api/scheduled-rides/clear', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await parseJson<{ deleted: number }>(res)
  return body.deleted
}

export async function getStravaStatus(): Promise<StravaLinkStatus> {
  const res = await fetch('/api/strava/status')
  return parseJson<StravaLinkStatus>(res)
}

export async function disconnectStrava(): Promise<void> {
  const res = await fetch('/api/strava/disconnect', { method: 'POST' })
  await parseJson<{ ok: boolean }>(res)
}

export async function uploadActivityToStrava(input: {
  activityId: string
  fitBase64: string
  name?: string
  description?: string
  force?: boolean
}): Promise<{
  uploadId: number
  stravaActivityId: number | null
  activity: Activity
}> {
  const res = await fetch('/api/strava/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return parseJson(res)
}

/** Start Strava OAuth (full navigation; companion redirects to Strava). */
export function beginStravaAuthorize(): void {
  window.location.href = '/api/strava/authorize'
}

export async function getCalendarMirrorStatus(): Promise<CalendarMirrorStatus> {
  const res = await fetch('/api/google-calendar/status')
  return parseJson<CalendarMirrorStatus>(res)
}

export async function disconnectCalendarMirror(): Promise<void> {
  const res = await fetch('/api/google-calendar/disconnect', { method: 'POST' })
  await parseJson<{ ok: boolean }>(res)
}

/** Start Google Calendar OAuth (full navigation; companion redirects to Google). */
export function beginCalendarMirrorAuthorize(): void {
  window.location.href = '/api/google-calendar/authorize'
}
