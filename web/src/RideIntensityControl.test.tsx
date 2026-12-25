// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RideIntensityControl } from './RideIntensityControl'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement
let root: Root | null = null

function render(node: ReactNode): void {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(node))
}

function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === name,
  )
  if (!found) throw new Error(`No button named ${name}`)
  return found
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  host.remove()
})

function renderGradient(
  over: Partial<{ gradePercent: number; blocked: boolean }> = {},
) {
  const handlers = { onNudge: vi.fn(), onReset: vi.fn(), onToggleHold: vi.fn() }
  render(
    <RideIntensityControl
      mode="freeRideGradient"
      gradePercent={0}
      blocked={false}
      ergAvailable
      {...over}
      {...handlers}
    />,
  )
  return handlers
}

describe('RideIntensityControl in a Free Ride', () => {
  it('steps the gradient and offers to hold watts', () => {
    const handlers = renderGradient()
    expect(host.querySelector('output')?.textContent).toBe('0%flat road')
    expect(button('Flat').disabled).toBe(true)
    act(() => button('Gradient +0.5%').click())
    act(() => button('Gradient −1%').click())
    act(() => button('Hold watts').click())
    expect(handlers.onNudge.mock.calls).toEqual([[0.5], [-1]])
    expect(handlers.onToggleHold).toHaveBeenCalledOnce()
  })

  it('returns a climb to flat and stops at the steepest gradient', () => {
    const handlers = renderGradient({ gradePercent: 15 })
    expect(button('Gradient +0.5%').disabled).toBe(true)
    act(() => button('Flat').click())
    expect(handlers.onReset).toHaveBeenCalledOnce()
  })

  it('says when the trainer did not take the gradient', () => {
    renderGradient({ blocked: true })
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'did not take the gradient',
    )
  })

  it('steps held watts and lets go of them', () => {
    const onNudge = vi.fn()
    const onToggleHold = vi.fn()
    render(
      <RideIntensityControl
        mode="freeRideTarget"
        targetWatts={150}
        ftpWatts={200}
        ergAvailable
        onNudge={onNudge}
        onToggleHold={onToggleHold}
      />,
    )
    expect(host.querySelector('output')?.textContent).toBe('150 W75% FTP')
    act(() => button('Target +25 W').click())
    act(() => button('Back to gradient').click())
    expect(onNudge).toHaveBeenCalledWith(25)
    expect(onToggleHold).toHaveBeenCalledOnce()
  })
})
