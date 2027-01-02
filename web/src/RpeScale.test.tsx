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

const type = (text: string) =>
  act(async () => {
    const field = host.querySelector('textarea')!
    // React tracks the value itself, so set it through the native setter.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
      field,
      text,
    )
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })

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
    render(<RpeScale activityId="a1" rpe={null} rpeNote={null} onRated={onRated} />)
    expect(pressed()).toEqual([])
    expect(host.textContent).not.toContain('Clear')

    await click('7, Hard')
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/activities/a1/rpe')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'PUT', body: '{"rpe":7}' })
    expect(onRated).toHaveBeenCalledWith({ ...activity, rpe: 7 })
  })

  it('clears a rating, and does not save the same one again', async () => {
    const fetchMock = stubFetch(200, { activity: { ...activity, rpe: null } })
    render(<RpeScale activityId="a1" rpe={7} rpeNote={null} onRated={vi.fn()} />)
    expect(pressed()).toEqual(['7'])
    await click('7, Hard')
    expect(fetchMock).not.toHaveBeenCalled()
    await click('Clear')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ body: '{"rpe":null}' })
  })

  it('goes back to the saved rating and says so when the save fails', async () => {
    stubFetch(500, { error: 'disk full' })
    const onRated = vi.fn()
    render(<RpeScale activityId="a1" rpe={4} rpeNote={null} onRated={onRated} />)
    await click('9, Very hard')
    expect(onRated).not.toHaveBeenCalled()
    expect(pressed()).toEqual(['4'])
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Could not save the rating: disk full',
    )
  })

  it('saves a note on its own, and only when it changed', async () => {
    const fetchMock = stubFetch(200, { activity: { ...activity, rpeNote: 'Legs' } })
    const onNoteSaved = vi.fn()
    const scale = (rpeNote: string | null) => (
      <RpeScale
        activityId="a1"
        rpe={null}
        rpeNote={rpeNote}
        onRated={vi.fn()}
        onNoteSaved={onNoteSaved}
      />
    )
    render(scale(null))
    expect(button('Save note').disabled).toBe(true)
    await type('  Legs ')
    await click('Save note')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ body: '{"rpeNote":"Legs"}' })
    expect(onNoteSaved).toHaveBeenCalledOnce()

    render(scale('Legs'))
    expect(button('Note saved').disabled).toBe(true)
    await type('')
    await click('Save note')
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ body: '{"rpeNote":null}' })
  })

  it('saves a note typed before the number together with it', async () => {
    const fetchMock = stubFetch(200, { activity })
    render(<RpeScale activityId="a1" rpe={null} rpeNote={null} onRated={vi.fn()} />)
    await type('Legs')
    await click('8, Very hard')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ body: '{"rpe":8,"rpeNote":"Legs"}' })
  })

  it('keeps the typed note when the save fails', async () => {
    stubFetch(500, { error: 'disk full' })
    const onNoteSaved = vi.fn()
    render(
      <RpeScale
        activityId="a1"
        rpe={4}
        rpeNote={null}
        onRated={vi.fn()}
        onNoteSaved={onNoteSaved}
      />,
    )
    await type('Legs')
    await click('Save note')
    expect(onNoteSaved).not.toHaveBeenCalled()
    expect(host.querySelector('textarea')?.value).toBe('Legs')
    expect(button('Save note').disabled).toBe(false)
  })
})

describe('ActivityActions rating', () => {
  it('stays open after the number so a note can follow, and closes once it is saved', async () => {
    const onUpdate = vi.fn()
    const show = (saved: Activity) =>
      render(<ActivityActions activity={saved} onActivityUpdate={onUpdate} />)
    show(activity)
    expect(host.querySelector('.rpe-scale')).toBeNull()
    await click('Rate RPE')
    const rated = { ...activity, rpe: 6 }
    stubFetch(200, { activity: rated })
    await click('6, Hard')
    expect(onUpdate).toHaveBeenLastCalledWith(rated)
    show(rated)
    expect(host.querySelector('.rpe-scale')).not.toBeNull()

    const noted = { ...rated, rpeNote: 'Legs' }
    stubFetch(200, { activity: noted })
    await type('Legs')
    await click('Save note')
    expect(onUpdate).toHaveBeenLastCalledWith(noted)
    show(noted)
    expect(host.querySelector('.rpe-scale')).toBeNull()
    expect(document.activeElement).toBe(button('Change RPE'))

    await click('Change RPE')
    expect(host.querySelector('textarea')?.value).toBe('Legs')
  })
})
