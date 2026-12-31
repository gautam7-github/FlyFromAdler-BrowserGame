import { describe, it, expect } from 'vitest'
import { formatCap413Speech, resolveVoiceProfile, createVhfCommsQueue, selectBestVhfVoice, startVhfCarrier } from '../../src/controller/audio/vhf-radio'

describe('Lightweight VHF ATC Radio & Pilot Comms Model', () => {
  it('speaks airline telephony, UK decimal frequencies, QNH, runways, and NATO phonetics', () => {
    expect(formatCap413Speech('ALB247, cleared to land runway 27L, QNH 1013.')).toBe(
      'Albion two four seven, cleared to land runway two seven left, Q N H one zero one tree.'
    )
    expect(formatCap413Speech('ALX2L, monitor Alder Tower 118.505.')).toBe(
      'Albion Shuttle two Lima, monitor Alder Tower one one eight decimal fife zero fife.'
    )
    expect(formatCap413Speech('CRN4, vacate via A3, contact Ground 121.905.')).toBe(
      'Crown Gulf four, vacate via Alfa tree, contact Ground one two one decimal niner zero fife.'
    )
    expect(formatCap413Speech('SNS12, runway 26R, cleared to land.')).toBe(
      'Sunrise one two, runway two six right, cleared to land.'
    )
    expect(formatCap413Speech('TRN804, hold short runway 26L.')).toBe(
      'Meridian eight zero four, hold short runway two six left.'
    )
    // Unknown 3-letter prefix falls back to NATO letters cleanly
    expect(formatCap413Speech('TNG295, runway 9L, heading 35, taxi via A3.')).toBe(
      'Tango November Golf two niner fife, runway zero niner left, heading zero tree fife, taxi via Alfa tree.'
    )
  })

  it('assigns distinct deterministic vocal personas to Tower vs individual pilot callsigns', () => {
    const tower = resolveVoiceProfile('TOWER')
    const baw = resolveVoiceProfile('ALB42')
    const ual = resolveVoiceProfile('CRS901')
    const bawRepeat = resolveVoiceProfile('ALB42')

    expect(tower.role).toBe('CONTROLLER')
    expect(tower.lang).toBe('en-GB')
    expect(tower.staticGain).toBeLessThan(baw.staticGain)

    expect(baw).toEqual(bawRepeat)
    expect(baw.lang).toBe('en-GB')
    expect(ual.lang).toBe('en-US')
    expect(baw).not.toEqual(ual)
    // Verify crisp, unmuffled voice settings (gentle high-passed shimmer, natural rate)
    expect(tower.staticGain).toBeLessThanOrEqual(0.01)
    expect(baw.staticGain).toBeLessThanOrEqual(0.02)
    expect(baw.rate).toBeGreaterThanOrEqual(0.95)
    expect(baw.rate).toBeLessThanOrEqual(1.12)
  })

  it('enforces half-duplex queue bounds, drops INTPH, supports voiceLocale, and preserves alerts over info', () => {
    const q = createVhfCommsQueue()
    q.enqueue({ id: '1', from: 'RAMP', text: 'Chocks on', level: 'info', channel: 'INTPH' }, undefined, false)
    expect(q.pendingCount()).toBe(0)
    q.clear()

    expect(resolveVoiceProfile('TOWER', 0, 'en-US').lang).toBe('en-US')
    expect(resolveVoiceProfile('TOWER', 0, 'en-GB').lang).toBe('en-GB')

    // Enqueue 1 busy + 4 alerts + 1 info: oldest non-alert should be evicted first.
    q.enqueue({ id: 'b', from: 'TOWER', text: 'Standby', level: 'info' }, undefined, false)
    q.enqueue({ id: 'a1', from: 'TOWER', text: 'Go around', level: 'alert' }, undefined, false)
    q.enqueue({ id: 'i1', from: 'ALB1', text: 'Ready', level: 'info' }, undefined, false)
    q.enqueue({ id: 'a2', from: 'TOWER', text: 'Hold short', level: 'alert' }, undefined, false)
    q.enqueue({ id: 'a3', from: 'TOWER', text: 'Traffic alert', level: 'alert' }, undefined, false)
    q.enqueue({ id: 'a4', from: 'TOWER', text: 'Wind shear', level: 'alert' }, undefined, false)
    q.enqueue({ id: 'a5', from: 'TOWER', text: 'Stop immediately', level: 'alert' }, undefined, false)
    expect(q.pendingCount()).toBe(5) // 1 active + 4 queued alerts
    q.clear()
    expect(q.pendingCount()).toBe(0)

    // Muted carrier returns no-op immediately without touching AudioContext.
    const stop = startVhfCarrier({} as AudioContext, {} as AudioBuffer, resolveVoiceProfile('TOWER'), false, 0)
    expect(() => stop()).not.toThrow()
  })

  it('prefers natural/neural voices over legacy compact voices and filters novelty synths', () => {
    const voices = [
      { name: 'Albert', lang: 'en-US', localService: true },
      { name: 'Daniel', lang: 'en-GB', localService: true },
      { name: 'eSpeak English', lang: 'en-GB', localService: true },
      { name: 'Microsoft Libby Online (Natural) - English (United Kingdom)', lang: 'en-GB', localService: false },
      { name: 'Samantha', lang: 'en-US', localService: true },
      { name: 'Ava (Premium)', lang: 'en-US', localService: true },
    ]
    const uk = selectBestVhfVoice(voices, 'en-GB', 0.94)
    expect(uk?.name).toContain('Natural')
    const us = selectBestVhfVoice(voices, 'en-US', 1.01)
    expect(us?.name).toBe('Ava (Premium)')
    expect(selectBestVhfVoice([voices[0], voices[2]], 'en-GB', 1.0)).toBeNull()
  })
})
