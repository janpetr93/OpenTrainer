// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ActivityActions } from './ActivityActions'
import type { Activity } from './api'
import { RpeScale } from './RpeScale'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const activity: Activity = {
  id: 'a1',
  startedAt: '2027-01-01T07:00:00.000Z',
  durationSec: 600,
  averagePowerWatts: 150,
  maxPowerWatts: 200,
  achievedPowerProfile: [],
  plannedPowerProfile: null,
  workoutId: null,
}

let host: HTMLDivElement
let root: Root | null = null

function render(node: ReactNode): void {
  if (!root) {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  }
  act(() => root!.render(node))
}

function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === name,
  )
  if (!found) throw new Error(`No button named ${name}`)
  return found
}

const click = (name: string) => act(async () => button(name).click())

const pressed = () =>
  [...host.querySelectorAll('button[aria-pressed="true"]')].map((b) => b.textContent)

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
    Response.json(body, { status }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  host.remove()
  vi.unstubAllGlobals()
})

describe('RpeScale', () => {
  it('starts with no rating chosen and saves the one tapped', async () => {
    const fetchMock = stubFetch(200, { activity: { ...activity, rpe: 7 } })
    const onRated = vi.fn()
    render(<RpeScale activityId="a1" rpe={null} onRated={onRated} />)
    expect(pressed()).toEqual([])
    expect(host.textContent).not.toContain('Clear')

    await click('7, Hard')
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/activities/a1/rpe')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'PUT', body: '{"rpe":7}' })
    expect(onRated).toHaveBeenCalledWith({ ...activity, rpe: 7 })
  })

  it('clears a rating, and does not save the same one again', async () => {
    const fetchMock = stubFetch(200, { activity: { ...activity, rpe: null } })
    render(<RpeScale activityId="a1" rpe={7} onRated={vi.fn()} />)
    expect(pressed()).toEqual(['7'])
    await click('7, Hard')
    expect(fetchMock).not.toHaveBeenCalled()
    await click('Clear')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ body: '{"rpe":null}' })
  })

  it('goes back to the saved rating and says so when the save fails', async () => {
    stubFetch(500, { error: 'disk full' })
    const onRated = vi.fn()
    render(<RpeScale activityId="a1" rpe={4} onRated={onRated} />)
    await click('9, Very hard')
    expect(onRated).not.toHaveBeenCalled()
    expect(pressed()).toEqual(['4'])
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Could not save the rating: disk full',
    )
  })
})

describe('ActivityActions rating', () => {
  it('opens the scale, reports the rated Activity, and closes again', async () => {
    stubFetch(200, { activity: { ...activity, rpe: 6 } })
    const onUpdate = vi.fn()
    render(<ActivityActions activity={activity} onActivityUpdate={onUpdate} />)
    expect(host.querySelector('.rpe-scale')).toBeNull()
    await click('Rate RPE')
    await click('6, Hard')
    expect(onUpdate).toHaveBeenCalledWith({ ...activity, rpe: 6 })
    expect(host.querySelector('.rpe-scale')).toBeNull()
    expect(document.activeElement).toBe(button('Rate RPE'))

    render(<ActivityActions activity={{ ...activity, rpe: 6 }} onActivityUpdate={onUpdate} />)
    expect(button('Change RPE')).toBeTruthy()
  })
})
