import { describe, expect, it } from 'vitest'
import {
  buildSimulationCommand,
  interpretControlPointResponse,
} from './controlProbe'

describe('interpretControlPointResponse', () => {
  it('reports success for Result Code Success', () => {
    // Response: 0x80, request opcode, result 0x01 Success
    const view = new DataView(Uint8Array.of(0x80, 0x00, 0x01).buffer)
    expect(interpretControlPointResponse(view)).toEqual({
      requestOpcode: 0x00,
      ok: true,
      resultCode: 0x01,
      message: 'Success',
    })
  })

  it('reports a readable failure for unsupported opcode', () => {
    const view = new DataView(Uint8Array.of(0x80, 0x05, 0x02).buffer)
    const result = interpretControlPointResponse(view)
    expect(result.ok).toBe(false)
    expect(result.requestOpcode).toBe(0x05)
    expect(result.message).toMatch(/not supported/i)
  })
})

describe('buildSimulationCommand', () => {
  it('encodes flat indoor-bike simulation at 0% grade', () => {
    const bytes = new Uint8Array(buildSimulationCommand(0))
    expect([...bytes]).toEqual([0x11, 0, 0, 0, 0, 40, 51])
  })

  it('encodes the grade in 0.01% steps, little-endian and signed', () => {
    const climb = new Uint8Array(buildSimulationCommand(3.5))
    expect([...climb]).toEqual([0x11, 0, 0, 0x5e, 0x01, 40, 51])
    const descent = new DataView(buildSimulationCommand(-1.5))
    expect(descent.getInt16(3, true)).toBe(-150)
  })
})
