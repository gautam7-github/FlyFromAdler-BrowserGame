import type { SimState, Radio } from '../../model/types'
import { getAirport } from '../../model/airports'
import type { Preferences } from '../core'
import { createVhfCommsQueue, formatCap413Speech } from './vhf-radio'

let context: AudioContext | undefined
let masterVolume = 0.85
const commsQueue = createVhfCommsQueue()

export function getMasterVolume(): number { return masterVolume }
export function setMasterVolume(v: number): void { masterVolume = Math.max(0, Math.min(1, v)) }

export function unlock() {
  try {
    if (!window.AudioContext) return
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume().catch(() => {})
  } catch {
    /* Controls remain usable without audio hardware. */
  }
}

export function clickTone(p: Preferences) {
  if (p.muted) return
  unlock()
  if (!context) return
  const t = context.currentTime
  const o = context.createOscillator()
  const v = context.createGain()
  o.type = 'triangle'
  o.frequency.setValueAtTime(1550, t)
  o.frequency.exponentialRampToValueAtTime(450, t + 0.022)
  v.gain.setValueAtTime(0.038 * masterVolume, t)
  v.gain.exponentialRampToValueAtTime(0.0001, t + 0.023)
  o.connect(v).connect(context.destination)
  o.start(t)
  o.stop(t + 0.025)
}

export function silence() {
  commsQueue.clear()
}

export function sound(state: SimState, p: Preferences, row: Radio | undefined = state.radio.at(-1)) {
  if (!row || p.muted) return
  unlock()
  if (row.channel === 'INTPH') return

  const ctx = context
  if (ctx) {
    const db = row.level === 'alert' ? -4 : row.level === 'warning' || /PIREP|line up|reminder/i.test(row.text) ? -10 : -18
    const level = 0.16 * masterVolume * 10 ** (db / 20)
    const low = ctx.createBiquadFilter()
    const high = ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 3400
    high.type = 'highpass'
    high.frequency.value = 300
    high.connect(low).connect(ctx.destination)

    function beep(start: number, pitch: number, end: number, len: number, vol = level) {
      const at = ctx!.currentTime + start
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      osc.frequency.setValueAtTime(pitch, at)
      osc.frequency.linearRampToValueAtTime(end, at + len)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(vol, at + 0.005)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + len)
      osc.connect(gain).connect(high)
      osc.start(at)
      osc.stop(at + len)
    }

    if (row.level === 'alert' && !row.blocked) for (let i = 0; i < 3; i++) beep(0.13 * i, 1090, 1090, 0.11)
    else if (row.level === 'warning' && !row.blocked) beep(0, 470, 1100, 0.29)
    else if (row.text.toLowerCase().includes('ready') && !row.blocked) {
      beep(0, 742, 742, 0.16)
      beep(0.14, 985, 985, 0.2)
    }
  }

  // Compute subtle VHF line-of-sight static boost for distant or T5-shadowed aircraft
  let staticBoost = 0
  if (row.aircraftId) {
    const ac = state.aircraft.find(a => a.id === row.aircraftId)
    if (ac) {
      const distKm = Math.hypot(ac.x, ac.y) / 1000
      const behindT5 = ac.z < 50 && ac.x < -900
      staticBoost = Math.min(0.08, distKm * 0.003 + (behindT5 ? 0.03 : 0))
    }
  }

  const speakable = row.from !== 'SYSTEM' && row.from !== 'ATIS'
  const meta = getAirport(state.airport).meta as { voiceLocale?: string }
  commsQueue.enqueue(
    {
      id: `${row.time}:${row.from}`,
      from: row.from,
      text: row.text,
      level: row.level,
      blocked: row.blocked,
      channel: row.channel,
      staticBoost,
      volume: masterVolume,
      voiceLocale: meta.voiceLocale,
    },
    ctx,
    p.voice && speakable
  )
}

/** Keep compact notation in the log; project CAP 413 tokens & airline telephony into voice. */
export function phraseForSpeech(text: string) {
  return formatCap413Speech(text)
}
