import { createServer, request } from 'node:http'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LocalStore } from '../store/localStore.js'
import {
  UpstreamError,
  createRequestHandler,
  statusForError,
} from './createApp.js'

async function withServer(
  store: LocalStore,
  run: (baseUrl: string) => Promise<void>,
  options?: Parameters<typeof createRequestHandler>[1],
): Promise<void> {
  const handler = createRequestHandler(store, options)
  const server = createServer((req, res) => {
    void handler(req, res)
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind test server')
  }
  try {
    await run(`http://127.0.0.1:${address.port}`)
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  }
}

describe('HTTP API', () => {
  let root: string
  let store: LocalStore

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'd100-http-'))
    store = new LocalStore(root)
    await store.ensureReady()
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('POST /api/workouts creates a Workout and GET lists it', async () => {
    await withServer(store, async (baseUrl) => {
      const created = await fetch(`${baseUrl}/api/workouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Easy spin',
          steps: [{ type: 'steady', durationSec: 600, targetWatts: 140, percentFtp: null, zone: null }],
        }),
      })
      expect(created.status).toBe(201)
      const createdBody = (await created.json()) as {
        workout: { id: string; plannedPowerProfile: unknown[] }
      }
      expect(createdBody.workout.plannedPowerProfile.length).toBeGreaterThan(0)

      const listed = await fetch(`${baseUrl}/api/workouts`)
      const listedBody = (await listed.json()) as { workouts: { id: string }[] }
      expect(listedBody.workouts.map((w) => w.id)).toContain(createdBody.workout.id)
    })
  })

  it('GET /api/blockers lists Blockers and does not accept a write', async () => {
    const blocker = await store.createBlocker({
      kind: 'run',
      startsAt: '2026-11-17T06:00:00.000Z',
      durationMin: 50,
      label: 'easy 50 min',
    })
    await withServer(store, async (baseUrl) => {
      const listed = await fetch(`${baseUrl}/api/blockers`)
      expect(listed.status).toBe(200)
      const body = (await listed.json()) as { blockers: { id: string }[] }
      expect(body.blockers.map((item) => item.id)).toEqual([blocker.id])

      const posted = await fetch(`${baseUrl}/api/blockers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'social',
          startsAt: '2026-11-18T18:00:00.000Z',
          durationMin: 90,
        }),
      })
      expect(posted.status).toBe(404)
    })
  })

  it('GET /api/activities returns empty list by default', async () => {
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/activities?pastDays=14`)
      expect(res.status).toBe(200)
      const body = (await res.json()) as { activities: unknown[] }
      expect(body.activities).toEqual([])
    })
  })

  it('GET/PUT /api/erg-calibration reads and persists ERG Calibration', async () => {
    await withServer(store, async (baseUrl) => {
      const getRes = await fetch(`${baseUrl}/api/erg-calibration`)
      expect(getRes.status).toBe(200)
      const getBody = (await getRes.json()) as {
        calibration: { scale: number; offsetWatts: number }
      }
      expect(getBody.calibration.scale).toBe(1)
      expect(getBody.calibration.offsetWatts).toBe(0)

      const putRes = await fetch(`${baseUrl}/api/erg-calibration`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scale: 0.85, offsetWatts: -2 }),
      })
      expect(putRes.status).toBe(200)
      const putBody = (await putRes.json()) as {
        calibration: { scale: number; offsetWatts: number }
      }
      expect(putBody.calibration.scale).toBe(0.85)
      expect(putBody.calibration.offsetWatts).toBe(-2)

      const again = await fetch(`${baseUrl}/api/erg-calibration`)
      const againBody = (await again.json()) as {
        calibration: { scale: number; offsetWatts: number }
      }
      expect(againBody.calibration.scale).toBe(0.85)
    })
  })

  it('GET /api/profile returns Rider Profile; PUT profile routes are not exposed', async () => {
    await store.setFtp(240)
    await store.setTrainingIntent({
      goal: 'Climbing',
      horizon: 'summer',
      note: null,
    })
    await withServer(store, async (baseUrl) => {
      const getRes = await fetch(`${baseUrl}/api/profile`)
      expect(getRes.status).toBe(200)
      const getBody = (await getRes.json()) as {
        profile: {
          ftpWatts: number | null
          intent: { goal: string; horizon: string | null; note: string | null } | null
        }
      }
      expect(getBody.profile.ftpWatts).toBe(240)
      expect(getBody.profile.intent).toEqual({
        goal: 'Climbing',
        horizon: 'summer',
        note: null,
        maxHardDaysPerWeek: null,
        preferredLongRideWeekday: null,
        constraintsNote: null,
      })

      const putFtp = await fetch(`${baseUrl}/api/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ftpWatts: 250 }),
      })
      expect(putFtp.status).toBe(404)

      const putIntent = await fetch(`${baseUrl}/api/profile/intent`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent: null }),
      })
      expect(putIntent.status).toBe(404)

      const after = await store.getRiderProfile()
      expect(after.ftpWatts).toBe(240)
      expect(after.intent?.goal).toBe('Climbing')
    })
  })

  it('POST /api/activities keeps the ridden target profile', async () => {
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/activities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startedAt: new Date().toISOString(),
          durationSec: 60,
          averagePowerWatts: 150,
          maxPowerWatts: 160,
          achievedPowerProfile: [{ tSec: 0, watts: 150 }],
          plannedPowerProfile: null,
          targetPowerProfile: [
            { tSec: 10, watts: 150 },
            { tSec: 60, watts: 150 },
          ],
          workoutId: null,
        }),
      })
      expect(res.status).toBe(201)
      const body = (await res.json()) as {
        activity: { targetPowerProfile: unknown; sessionAdherence: unknown }
      }
      expect(body.activity.targetPowerProfile).toEqual([
        { tSec: 10, watts: 150 },
        { tSec: 60, watts: 150 },
      ])
      expect(body.activity.sessionAdherence).toBeNull()
    })
  })

  it('POST /api/activities rejects a malformed target profile', async () => {
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/activities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startedAt: new Date().toISOString(),
          durationSec: 60,
          averagePowerWatts: 150,
          maxPowerWatts: 160,
          achievedPowerProfile: [{ tSec: 0, watts: 150 }],
          plannedPowerProfile: null,
          targetPowerProfile: [{ tSec: 'x', watts: 150 }],
          workoutId: null,
        }),
      })
      expect(res.status).toBe(400)
    })
  })

  it('POST /api/activities keeps where a Workout continued as a Free Ride', async () => {
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/activities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startedAt: new Date().toISOString(),
          durationSec: 120,
          averagePowerWatts: 150,
          maxPowerWatts: 160,
          achievedPowerProfile: [{ tSec: 0, watts: 150 }],
          plannedPowerProfile: [
            { tSec: 0, watts: 150 },
            { tSec: 60, watts: 150 },
          ],
          freeRideFromSec: 60,
          workoutId: null,
        }),
      })
      expect(res.status).toBe(201)
      const body = (await res.json()) as {
        activity: { id: string; freeRideFromSec: unknown }
      }
      expect(body.activity.freeRideFromSec).toBe(60)
      const saved = await store.getActivity(body.activity.id)
      expect(saved?.freeRideFromSec).toBe(60)
    })
  })

  it('POST /api/activities rejects a negative freeRideFromSec', async () => {
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/activities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startedAt: new Date().toISOString(),
          durationSec: 60,
          averagePowerWatts: 150,
          maxPowerWatts: 160,
          achievedPowerProfile: [{ tSec: 0, watts: 150 }],
          plannedPowerProfile: null,
          freeRideFromSec: -5,
          workoutId: null,
        }),
      })
      expect(res.status).toBe(400)
    })
  })

  it('POST /api/activities saves an Activity', async () => {
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/activities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startedAt: new Date().toISOString(),
          durationSec: 60,
          averagePowerWatts: 150,
          maxPowerWatts: 180,
          achievedPowerProfile: [
            { tSec: 0, watts: 140, hrBpm: 140, cadenceRpm: 85 },
            { tSec: 60, watts: 160, hrBpm: 155 },
          ],
          plannedPowerProfile: null,
          workoutId: null,
          purpose: 'Improve endurance',
        }),
      })
      expect(res.status).toBe(201)
      const body = (await res.json()) as {
        activity: {
          id: string
          purpose: string | null
          achievedPowerProfile: Array<{
            tSec: number
            watts: number
            hrBpm?: number
            cadenceRpm?: number
          }>
        }
      }
      expect(body.activity.id).toBeTruthy()
      expect(body.activity.purpose).toBe('Improve endurance')
      expect(body.activity.achievedPowerProfile[0]).toMatchObject({
        tSec: 0,
        watts: 140,
        hrBpm: 140,
        cadenceRpm: 85,
      })
      expect(body.activity.achievedPowerProfile[1]).toMatchObject({
        tSec: 60,
        watts: 160,
        hrBpm: 155,
      })
    })
  })

  it('POST /api/scheduled-rides accepts Session Purpose', async () => {
    const workout = await store.createWorkout({
      name: 'Threshold',
      steps: [
        {
          type: 'steady',
          durationSec: 600,
          targetWatts: 220,
          percentFtp: null,
          zone: null,
        },
      ],
    })
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/scheduled-rides`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workoutId: workout.id,
          startsAt: '2026-10-12T07:00:00.000Z',
          purpose: 'Raise lactate threshold',
        }),
      })
      expect(res.status).toBe(201)
      const body = (await res.json()) as {
        scheduledRide: { purpose: string | null; workoutId: string }
      }
      expect(body.scheduledRide.workoutId).toBe(workout.id)
      expect(body.scheduledRide.purpose).toBe('Raise lactate threshold')
    })
  })

  it('POST /api/scheduled-rides mirrors a planned ride when Google Calendar is linked', async () => {
    const calls: string[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${url}`)
      if (method === 'GET' && url.includes('/calendars/cal-1')) {
        return new Response(JSON.stringify({ id: 'cal-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (method === 'POST' && url.includes('/events')) {
        return new Response(JSON.stringify({ id: 'evt-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(`unexpected ${method} ${url}`, { status: 500 })
    }) as typeof fetch

    await store.saveGoogleCalendarLink({
      schemaVersion: 1,
      calendarId: 'cal-1',
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      scope: 'https://www.googleapis.com/auth/calendar.app.created',
      updatedAt: new Date().toISOString(),
      lastError: null,
    })
    const workout = await store.createWorkout({
      name: 'Easy spin',
      steps: [
        {
          type: 'steady',
          durationSec: 600,
          targetWatts: 120,
          percentFtp: null,
          zone: null,
        },
      ],
    })

    await withServer(
      store,
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/scheduled-rides`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workoutId: workout.id,
            startsAt: new Date().toISOString(),
            purpose: 'spin easy',
          }),
        })
        expect(res.status).toBe(201)
        expect(calls.some((call) => call.startsWith('POST') && call.includes('/events'))).toBe(
          true,
        )
        const status = await fetch(`${baseUrl}/api/google-calendar/status`)
        const body = (await status.json()) as { linked: boolean; lastError: string | null }
        expect(body.linked).toBe(true)
        expect(body.lastError).toBeNull()
      },
      {
        googleCalendarConfig: { clientId: 'cid', clientSecret: 'secret' },
        fetchImpl,
      },
    )
  })

  it('GET /api/strava/status reports unconfigured by default', async () => {
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/strava/status`)
      expect(res.status).toBe(200)
      const body = (await res.json()) as {
        configured: boolean
        linked: boolean
      }
      expect(body.configured).toBe(false)
      expect(body.linked).toBe(false)
    })
  })

  it('GET /api/mmp is empty until an Activity is saved; stays fresh after further saves', async () => {
    await store.setFtp(250)
    await withServer(store, async (baseUrl) => {
      const empty = await fetch(`${baseUrl}/api/mmp`)
      expect(empty.status).toBe(200)
      const emptyBody = (await empty.json()) as {
        mmp: { points: unknown[]; stale: boolean; computedAt: string | null }
      }
      expect(emptyBody.mmp.points).toEqual([])
      expect(emptyBody.mmp.stale).toBe(true)
      expect(emptyBody.mmp.computedAt).toBeNull()

      const watts = Array.from({ length: 1200 }, () => 300)
      await store.saveActivity({
        startedAt: '2026-10-01T10:00:00.000Z',
        durationSec: 1199,
        averagePowerWatts: 300,
        maxPowerWatts: 300,
        achievedPowerProfile: watts.map((w, tSec) => ({ tSec, watts: w })),
        plannedPowerProfile: null,
        workoutId: null,
      })

      const afterSave = await fetch(`${baseUrl}/api/mmp`)
      expect(afterSave.status).toBe(200)
      const body = (await afterSave.json()) as {
        mmp: {
          stale: boolean
          estimatedFtpWatts: number | null
          setFtpWatts: number | null
          estimatedFtpDeltaWatts: number | null
          points: Array<{ durationSec: number; watts: number | null; percentFtp: number | null }>
        }
      }
      expect(body.mmp.stale).toBe(false)
      expect(body.mmp.setFtpWatts).toBe(250)
      expect(body.mmp.estimatedFtpWatts).toBe(285)
      expect(body.mmp.estimatedFtpDeltaWatts).toBe(35)
      expect(body.mmp.points.find((p) => p.durationSec === 1200)?.watts).toBe(300)
      expect(body.mmp.points.find((p) => p.durationSec === 1200)?.percentFtp).toBe(120)

      await store.saveActivity({
        startedAt: '2026-10-02T10:00:00.000Z',
        durationSec: 5,
        averagePowerWatts: 100,
        maxPowerWatts: 100,
        achievedPowerProfile: Array.from({ length: 6 }, (_, tSec) => ({
          tSec,
          watts: 100,
        })),
        plannedPowerProfile: null,
        workoutId: null,
      })

      const freshRes = await fetch(`${baseUrl}/api/mmp`)
      const freshBody = (await freshRes.json()) as { mmp: { stale: boolean } }
      expect(freshBody.mmp.stale).toBe(false)
    })
  })

  it('PUT /api/activities/:id/rpe rates a ride and rejects anything but 1-10 or null', async () => {
    const saved = await store.saveActivity({
      startedAt: '2026-10-02T10:00:00.000Z',
      durationSec: 5,
      averagePowerWatts: 100,
      maxPowerWatts: 100,
      achievedPowerProfile: [{ tSec: 0, watts: 100 }],
      plannedPowerProfile: null,
      workoutId: null,
    })
    await withServer(store, async (baseUrl) => {
      const put = (id: string, body: unknown) =>
        fetch(`${baseUrl}/api/activities/${id}/rpe`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      const rated = await put(saved.id, { rpe: 7 })
      expect(rated.status).toBe(200)
      expect(((await rated.json()) as { activity: unknown }).activity).toMatchObject({
        id: saved.id,
        rpe: 7,
      })
      for (const rpe of [0, 11, 7.5, '7', undefined]) {
        expect((await put(saved.id, { rpe })).status).toBe(400)
      }
      expect((await store.getActivity(saved.id))?.rpe).toBe(7)
      expect((await put(saved.id, { rpe: null })).status).toBe(200)
      expect((await store.getActivity(saved.id))?.rpe).toBeNull()
      expect((await put('missing', { rpe: 7 })).status).toBe(404)
    })
  })

  it('PUT /api/activities/:id/rpe takes a note with or without the number', async () => {
    const saved = await store.saveActivity({
      startedAt: '2026-10-02T10:00:00.000Z',
      durationSec: 5,
      averagePowerWatts: 100,
      maxPowerWatts: 100,
      achievedPowerProfile: [{ tSec: 0, watts: 100 }],
      plannedPowerProfile: null,
      workoutId: null,
    })
    await withServer(store, async (baseUrl) => {
      const put = (body: unknown) =>
        fetch(`${baseUrl}/api/activities/${saved.id}/rpe`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      const stored = async () => {
        const activity = await store.getActivity(saved.id)
        return [activity?.rpe, activity?.rpeNote]
      }
      expect((await put({ rpe: 8, rpeNote: '  Legs, not heart \n' })).status).toBe(200)
      expect(await stored()).toEqual([8, 'Legs, not heart'])
      // One bad field keeps the other from being saved too.
      for (const rpeNote of [5, {}, 'x'.repeat(501)]) {
        expect((await put({ rpe: 2, rpeNote })).status).toBe(400)
      }
      expect(await stored()).toEqual([8, 'Legs, not heart'])
      expect((await put({ rpeNote: '   ' })).status).toBe(200)
      expect(await stored()).toEqual([8, null])
    })
  })

  it('PUT /api/in-progress-ride round-trips and DELETE clears it', async () => {
    const body = {
      startedAt: '2026-11-26T16:58:15.000Z',
      elapsedSec: 55,
      durationSec: 55,
      averagePowerWatts: 140,
      maxPowerWatts: 150,
      achievedPowerProfile: [{ tSec: 55, watts: 150 }],
      plannedPowerProfile: null,
      targetPowerProfile: null,
      freeRideFromSec: null,
      workoutId: null,
      scheduledRideId: null,
      purpose: null,
      primaryPowerSource: 'trainer',
      ftpWatts: null,
      freeRide: true,
      intensityPercent: 100,
      intensityChanges: [],
      freeRideTargetWatts: null,
      freeRideTargetChanges: [
        { tSec: 0, watts: 150 },
        { tSec: 30, watts: null },
      ],
      freeRideGradePercent: -1.5,
    }
    await withServer(store, async (baseUrl) => {
      const put = await fetch(`${baseUrl}/api/in-progress-ride`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      expect(put.status).toBe(200)
      const got = await fetch(`${baseUrl}/api/in-progress-ride`)
      const stored = (await got.json()) as {
        inProgressRide: {
          elapsedSec: number
          freeRide: boolean
          freeRideTargetChanges: unknown
          freeRideGradePercent: number
        }
      }
      expect(stored.inProgressRide.elapsedSec).toBe(55)
      expect(stored.inProgressRide.freeRide).toBe(true)
      expect(stored.inProgressRide.freeRideTargetChanges).toEqual(
        body.freeRideTargetChanges,
      )
      expect(stored.inProgressRide.freeRideGradePercent).toBe(-1.5)

      // A ride stored by an older version has no gradient.
      const { freeRideGradePercent: _omitted, ...older } = body
      await fetch(`${baseUrl}/api/in-progress-ride`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(older),
      })
      const reread = (await (
        await fetch(`${baseUrl}/api/in-progress-ride`)
      ).json()) as { inProgressRide: { freeRideGradePercent: number } }
      expect(reread.inProgressRide.freeRideGradePercent).toBe(0)

      const bad = await fetch(`${baseUrl}/api/in-progress-ride`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startedAt: 'x' }),
      })
      expect(bad.status).toBe(400)

      const del = await fetch(`${baseUrl}/api/in-progress-ride`, { method: 'DELETE' })
      expect(del.status).toBe(200)
      const after = (await (await fetch(`${baseUrl}/api/in-progress-ride`)).json()) as {
        inProgressRide: null
      }
      expect(after.inProgressRide).toBeNull()
    })
  })

  describe('request origin', () => {
    /** fetch() will not set Host, so send raw requests. */
    function rawRequest(
      baseUrl: string,
      path: string,
      init: { method: string; headers: Record<string, string> },
    ): Promise<{ status: number; headers: Record<string, unknown> }> {
      const { port } = new URL(baseUrl)
      return new Promise((resolve, reject) => {
        const req = request(
          { host: '127.0.0.1', port, path, method: init.method, headers: init.headers },
          (res) => {
            res.resume()
            res.on('end', () =>
              resolve({ status: res.statusCode ?? 0, headers: res.headers }),
            )
          },
        )
        req.on('error', reject)
        req.end()
      })
    }

    it('refuses a cross-site page and sends no CORS headers', async () => {
      await writeFile(join(root, 'victim.json'), '{}')
      await withServer(store, async (baseUrl) => {
        const preflight = await fetch(`${baseUrl}/api/scheduled-rides/x`, {
          method: 'OPTIONS',
          headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'DELETE' },
        })
        expect(preflight.status).toBe(403)
        expect(preflight.headers.get('access-control-allow-origin')).toBeNull()

        const read = await fetch(`${baseUrl}/api/activities`, {
          headers: { Origin: 'https://evil.example' },
        })
        expect(read.status).toBe(403)
      })
      expect(await readdir(root)).toContain('victim.json')
    })

    it('refuses a non-loopback Host (DNS rebinding)', async () => {
      await withServer(store, async (baseUrl) => {
        const res = await rawRequest(baseUrl, '/api/profile', {
          method: 'GET',
          headers: { Host: 'evil.example:8787' },
        })
        expect(res.status).toBe(403)
      })
    })

    it('accepts the app on loopback, including the Vite dev origin', async () => {
      await withServer(store, async (baseUrl) => {
        for (const origin of ['http://localhost:5173', 'http://127.0.0.1:8787']) {
          const res = await fetch(`${baseUrl}/api/profile`, { headers: { Origin: origin } })
          expect(res.status).toBe(200)
        }
        const viaProxy = await rawRequest(baseUrl, '/api/profile', {
          method: 'GET',
          headers: { Host: 'localhost:5173' },
        })
        expect(viaProxy.status).toBe(200)
      })
    })
  })

  it('refuses an id that names a file outside its folder', async () => {
    await writeFile(join(root, 'victim.json'), '{"workoutId":"x","startsAt":"2026-01-01T00:00:00Z"}')
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/scheduled-rides/..%2Fvictim`, {
        method: 'DELETE',
      })
      expect(res.status).toBe(400)
    })
    expect(await readdir(root)).toContain('victim.json')
  })

  it('answers 400 for a body that is not JSON', async () => {
    await withServer(store, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/workouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not json',
      })
      expect(res.status).toBe(400)
    })
  })

  it('maps errors to 400 / 500 / 502', () => {
    expect(statusForError(new Error('Workout not found: x'))).toBe(400)
    expect(statusForError(Object.assign(new Error('EACCES'), { code: 'EACCES' }))).toBe(500)
    expect(statusForError(new SyntaxError('Unexpected token'))).toBe(500)
    expect(statusForError(new TypeError('fetch failed'))).toBe(502)
    expect(statusForError(new TypeError('x is undefined'))).toBe(500)
    expect(statusForError(new UpstreamError('Strava upload failed'))).toBe(502)
  })
})
