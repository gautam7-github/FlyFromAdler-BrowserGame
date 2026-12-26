import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import { buildShiftRecord, restore } from '../../src/controller/core'
import {
  MIN_PASSPHRASE_LENGTH,
  PBKDF2_ITERATIONS,
  decryptPayloadWithKey,
  encryptPayloadWithKey,
  exportPassphraseSave,
  importPassphraseSave,
  isValidSavedShiftRecord,
  safeJsonParse,
} from '../../src/controller/secureSave'

const ROOT = path.resolve(import.meta.dirname, '..', '..')

describe('Secure save storage, encryption, and deserialization hardening', () => {
  it('blocks prototype pollution keys and oversized JSON payloads in safeJsonParse', () => {
    expect(() => safeJsonParse('{"__proto__":{"polluted":true}}')).toThrow(/Forbidden/)
    expect(() => safeJsonParse('{"constructor":{"prototype":{"x":1}}}')).toThrow(/Forbidden/)
    expect(() => safeJsonParse('{"a":"' + 'x'.repeat(100) + '"}', 50)).toThrow(/size limit/)
    expect(safeJsonParse<{ ok: boolean }>('{"ok":true}')).toEqual({ ok: true })
  })

  it('encrypts and decrypts payloads with AES-256-GCM and rejects any bit-flip or wrong AAD', async () => {
    const key = await globalThis.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )
    expect(key.extractable).toBe(false)
    const { iv, ciphertext } = await encryptPayloadWithKey('{"seed":"TEST1234"}', key, 'aad-a')
    expect(await decryptPayloadWithKey(iv, ciphertext, key, 'aad-a')).toBe('{"seed":"TEST1234"}')

    // Wrong AAD fails authentication tag verification
    await expect(decryptPayloadWithKey(iv, ciphertext, key, 'aad-b')).rejects.toThrow()

    // Single bit flip in ciphertext fails authentication tag verification
    const tampered = new Uint8Array(ciphertext)
    tampered[0] ^= 1
    await expect(decryptPayloadWithKey(iv, tampered, key, 'aad-a')).rejects.toThrow()
  })

  it('exports and imports passphrase-locked saves (PBKDF2-SHA256 600k + AES-256-GCM) and rejects tampering or weak passphrases', async () => {
    const sim = createSimulation({ airport: 'ALDER', seed: 'SEC12345', mode: 'shift', duration: 30 })
    sim.step(12)
    const rec = buildShiftRecord(sim, 'manual')!
    expect(isValidSavedShiftRecord(rec)).toBe(true)

    await expect(exportPassphraseSave(rec, 'short')).rejects.toThrow(
      new RegExp(`${MIN_PASSPHRASE_LENGTH} characters`),
    )

    const pass = 'Strong-Tower-Pass-2026!'
    const exported = await exportPassphraseSave(rec, pass)
    const envelope = JSON.parse(exported)
    expect(envelope.format).toBe('alder-save-v2')
    expect(envelope.mode).toBe('passphrase-aes-gcm')
    expect(envelope.kdf).toBe('PBKDF2-SHA256')
    expect(envelope.iterations).toBe(PBKDF2_ITERATIONS)
    // Plaintext seed must not appear inside the ciphertext file
    expect(exported).not.toContain('SEC12345')

    const restored = await importPassphraseSave(exported, pass)
    expect(restored.meta.seed).toBe('SEC12345')
    expect(Number(restored.payload.state.time)).toBeCloseTo(Number(rec.payload.state.time), 4)

    // Wrong passphrase fails cleanly
    await expect(importPassphraseSave(exported, 'Wrong-Passphrase-999')).rejects.toThrow(
      /Wrong passphrase or tampered/,
    )

    // Malicious huge iteration count is rejected before running PBKDF2
    const dosEnvelope = JSON.stringify({ ...envelope, iterations: 99_999_999 })
    await expect(importPassphraseSave(dosEnvelope, pass)).rejects.toThrow(/Unsupported or corrupted/)

    // Tampered ciphertext fails GCM verification
    const badCt = Buffer.from(envelope.ciphertext, 'base64')
    badCt[badCt.length - 1] ^= 0xff
    const tamperedEnvelope = JSON.stringify({ ...envelope, ciphertext: badCt.toString('base64') })
    await expect(importPassphraseSave(tamperedEnvelope, pass)).rejects.toThrow(
      /Wrong passphrase or tampered/,
    )
  })

  it('rejects malformed or NaN save states atomically without mutating live sim state', () => {
    const sim = createSimulation({ airport: 'ALDER', seed: 'ATOM1234', mode: 'shift', duration: 30 })
    sim.step(10)
    const beforeTime = sim.state.time
    const valid = sim.exportSave!()

    // Non-finite aircraft coordinate
    const badCoord = structuredClone(valid)
    badCoord.state.aircraft = [{ id: 'X1', callsign: 'TST1', x: Number.NaN, y: 0, z: 0, heading: 0, gs: 0 } as never]
    expect(sim.loadSave!(badCoord)).toBe(false)
    expect(sim.state.time).toBeCloseTo(beforeTime, 6)

    // Oversized aircraft list
    const tooMany = structuredClone(valid)
    tooMany.state.aircraft = Array.from({ length: 501 }, (_, i) => ({
      id: `A${i}`,
      callsign: `T${i}`,
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      gs: 0,
    })) as never
    expect(sim.loadSave!(tooMany)).toBe(false)
    expect(sim.state.time).toBeCloseTo(beforeTime, 6)

    // Negative altitude, duplicate id, missing airport, missing ticks, non-array issuedIds
    const negZ = structuredClone(valid)
    negZ.state.aircraft = [{ id: 'X1', callsign: 'TST1', x: 0, y: 0, z: -5, heading: 0, gs: 0 } as never]
    expect(sim.loadSave!(negZ)).toBe(false)

    const dupId = structuredClone(valid)
    dupId.state.aircraft = [
      { id: 'DUP', callsign: 'TST1', x: 0, y: 0, z: 0, heading: 0, gs: 0 } as never,
      { id: 'DUP', callsign: 'TST2', x: 10, y: 0, z: 0, heading: 0, gs: 0 } as never,
    ]
    expect(sim.loadSave!(dupId)).toBe(false)

    const dupStand = structuredClone(valid)
    dupStand.state.aircraft = [
      { id: 'S1', callsign: 'TST1', state: 'PARKED_AT_STAND', stand: 'A01', x: 0, y: 0, z: 0, heading: 0, gs: 0 } as never,
      { id: 'S2', callsign: 'TST2', state: 'PARKED_AT_STAND', stand: 'A01', x: 10, y: 0, z: 0, heading: 0, gs: 0 } as never,
    ]
    expect(sim.loadSave!(dupStand)).toBe(false)

    const noAirport = structuredClone(valid)
    delete (noAirport.state as Record<string, unknown>).airport
    delete (noAirport.options as unknown as Record<string, unknown>).airport
    expect(sim.loadSave!(noAirport)).toBe(false)

    const badIssued = structuredClone(valid)
    ;(badIssued.state as Record<string, unknown>).issuedIds = 'not-an-array'
    expect(sim.loadSave!(badIssued)).toBe(false)

    const noTicks = structuredClone(valid)
    delete (noTicks.state as Record<string, unknown>).ticks
    expect(sim.loadSave!(noTicks)).toBe(false)

    // Post-swap runtime error rolls ctx.s back completely
    const nullRunway = structuredClone(valid)
    nullRunway.state.runways = [null as never]
    expect(sim.loadSave!(nullRunway)).toBe(false)
    expect(sim.state.time).toBeCloseTo(beforeTime, 6)
    expect(sim.state.runways.length).toBeGreaterThan(0)
  })

  it('returns fallback cleanly when restore() sees prototype-pollution JSON in localStorage', () => {
    const prev = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => '{"__proto__":{"bad":1}}',
      },
    })
    try {
      expect(restore('prefs', { ok: true })).toEqual({ ok: true })
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev })
    }
  })

  it('configures hardened CSP and security headers in vercel.json', () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'))
    const headers = new Map<string, string>(
      cfg.headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]),
    )
    const csp = headers.get('Content-Security-Policy') ?? ''
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("'wasm-unsafe-eval'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("connect-src 'self'")
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(headers.get('X-Frame-Options')).toBe('DENY')
    expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    expect(headers.get('Strict-Transport-Security')).toContain('max-age=63072000')
    expect(headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin')
  })
})
