/**
 * Crisp, Lightweight Web Audio + Web Speech VHF ATC Radio Comms Synthesizer
 *
 * Tuned for crystal-clear voice intelligibility with authentic 8.33 kHz VHF cues:
 *  - Crisp PTT key-up mic click before speech starts
 *  - Ultra-light, non-muffling high-passed VHF air bed (zero low-end mud)
 *  - Full-volume (1.0) natural-cadence speech preferring high-clarity OS voices
 *  - Event-synchronized PTT release squelch tail ("kschhh") triggered right on speech end
 *  - Half-duplex sequential TX queue + heterodyne squeal on blocked/stepped-on TX
 */

export interface VoiceProfile {
  role: 'CONTROLLER' | 'PILOT'
  lang: string
  rate: number
  pitch: number
  staticGain: number
}

export interface RadioTxPacket {
  id: string
  from: string
  text: string
  level: 'info' | 'warning' | 'alert' | 'success'
  blocked?: boolean
  channel?: 'TWR' | 'INTPH'
  staticBoost?: number
  volume?: number
  voiceLocale?: string
}

const AIRLINE_TELEPHONY: Record<string, { name: string; lang: string }> = {
  ALB: { name: 'Albion', lang: 'en-GB' },
  ALX: { name: 'Albion Shuttle', lang: 'en-GB' },
  SLS: { name: 'Solis Air', lang: 'en-GB' },
  SCR: { name: 'Scarlet', lang: 'en-GB' },
  RHD: { name: 'RheinAir', lang: 'en-GB' },
  ALP: { name: 'Alpine', lang: 'en-GB' },
  DNB: { name: 'Danube', lang: 'en-GB' },
  ATN: { name: 'Tagus', lang: 'en-GB' },
  VLR: { name: 'Valoire Air', lang: 'en-GB' },
  NLD: { name: 'NorthSea', lang: 'en-GB' },
  SLG: { name: 'SunHop', lang: 'en-GB' },
  CLV: { name: 'Clover', lang: 'en-IE' },
  NRD: { name: 'NordicLink', lang: 'en-GB' },
  SML: { name: 'Saimaa Air', lang: 'en-GB' },
  CRN: { name: 'Crown Gulf', lang: 'en-GB' },
  PRL: { name: 'Pearlgulf', lang: 'en-GB' },
  DZN: { name: 'Dune', lang: 'en-GB' },
  SFA: { name: 'Sands Air', lang: 'en-GB' },
  BSP: { name: 'Bosphorus', lang: 'en-GB' },
  STR: { name: 'Straits', lang: 'en-GB' },
  HRB: { name: 'Harbour', lang: 'en-GB' },
  SNS: { name: 'Sunrise', lang: 'en-GB' },
  NPN: { name: 'Pacific Crest', lang: 'en-GB' },
  DKN: { name: 'Deccan Airways', lang: 'en-GB' },
  SYM: { name: 'Siamwing', lang: 'en-GB' },
  FMS: { name: 'Formosa', lang: 'en-GB' },
  HGH: { name: 'Highland', lang: 'en-GB' },
  HNV: { name: 'HanRiver Air', lang: 'en-GB' },
  SLN: { name: 'Sunda', lang: 'en-GB' },
  SXR: { name: 'Southern Cross Air', lang: 'en-AU' },
  LBR: { name: 'Liberty', lang: 'en-US' },
  CRS: { name: 'Crestline', lang: 'en-US' },
  TRN: { name: 'Meridian', lang: 'en-US' },
  MPL: { name: 'MapleJet', lang: 'en-US' },
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'tree', 'four', 'fife', 'six', 'seven', 'eight', 'niner']
const PHONETICS = [
  'Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliett',
  'Kilo', 'Lima', 'Mike', 'November', 'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango',
  'Uniform', 'Victor', 'Whiskey', 'X-ray', 'Yankee', 'Zulu'
]

const NEURAL_VOICE_NAMES = /\b(Natural|Online|Neural|Premium|Enhanced|Siri)\b|Google (UK|US) English|\b(Ava|Allison|Zoe|Nathan|Evan|Matilda|Sonia|Libby|Ryan|Aria|Guy|Jenny|Emma|Andrew|Brian)\b/i
const CLEAR_VOICE_NAMES = /\b(Daniel|Serena|Martha|Arthur|Oliver|Kate|Samantha|Alex|Karen|Moira|Tessa|Fiona|Rishi|Veena)\b/i
const NOVELTY_VOICE_NAMES = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Compact|eSpeak|Festival|Fred|Good News|Jester|Junior|Kathy|Organ|pico|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox/i

/** Higher score = more natural, higher-clarity voice for the target locale. */
export function rankSpeechVoice(v: Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>, lang: string): number {
  if (NOVELTY_VOICE_NAMES.test(v.name)) return -1
  const vLang = v.lang.toLowerCase()
  const target = lang.toLowerCase().slice(0, 5)
  const exactLocale = vLang.startsWith(target)
  const sameBase = vLang.startsWith(target.slice(0, 2))
  const isEn = vLang.startsWith('en')
  const localeScore = exactLocale ? 40 : sameBase ? 28 : isEn ? 16 : 0
  const qualityScore = NEURAL_VOICE_NAMES.test(v.name) ? 100 : CLEAR_VOICE_NAMES.test(v.name) ? 50 : 10
  const cloudBonus = v.localService === false && isEn ? 12 : 0
  return localeScore + qualityScore + cloudBonus
}

/** Deterministically pick the highest-tier natural voice matching locale, rotating within top tier. */
export function selectBestVhfVoice<T extends Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>>(
  voices: readonly T[],
  lang: string,
  pitchSeed: number
): T | null {
  let bestScore = -1
  const scored: { v: T; score: number }[] = []
  for (const v of voices) {
    const score = rankSpeechVoice(v, lang)
    if (score < 0) continue
    if (score > bestScore) bestScore = score
    scored.push({ v, score })
  }
  if (!scored.length) return null
  const top = scored.filter(x => x.score >= bestScore - 12).map(x => x.v)
  return top[Math.abs(Math.floor(pitchSeed * 100)) % top.length] ?? top[0] ?? null
}

function hash32(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const digitsToWords = (s: string) => [...s].map(c => NUMBER_WORDS[Number(c)] ?? c).join(' ')
const lettersToPhonetic = (s: string) =>
  [...s].map(l => PHONETICS[l.toUpperCase().charCodeAt(0) - 65] ?? l).join(' ')

/**
 * Deterministic voice persona for Tower / Ground or each individual pilot callsign.
 */
export function resolveVoiceProfile(from: string, staticBoost = 0, voiceLocale?: string): VoiceProfile {
  const upper = from.toUpperCase()
  if (upper === 'TOWER' || upper === 'GND' || upper === 'GROUND' || upper === 'DIRECTOR') {
    return { role: 'CONTROLLER', lang: voiceLocale ?? 'en-GB', rate: 1.0, pitch: 0.94, staticGain: 0.005 }
  }
  const h = hash32(upper)
  const prefix = upper.slice(0, 3)
  const carrier = AIRLINE_TELEPHONY[prefix]
  const lang = carrier?.lang ?? (h % 3 === 0 ? 'en-US' : 'en-GB')
  const pitch = Math.round((0.92 + ((h % 20) / 100)) * 100) / 100 // 0.92 - 1.11 (clear vocal range)
  const rate = Math.round((0.98 + (((h >>> 8) % 11) / 100)) * 100) / 100 // 0.98 - 1.08 (intelligible cadence)
  const staticGain = Math.min(0.016, 0.007 + staticBoost * 0.12)
  return { role: 'PILOT', lang, rate, pitch, staticGain }
}

/**
 * Project compact ATC radio log text into authentic UK CAP 413 spoken phraseology.
 */
export function formatCap413Speech(text: string): string {
  return text
    .replace(/\b(1[1-3]\d)\.(\d{2,3})\b/g, (_, a: string, b: string) => digitsToWords(a) + ' decimal ' + digitsToWords(b))
    .replace(/\b(?:QNH\s*|Q)(\d{4})\b/g, (_, p: string) => 'Q N H ' + digitsToWords(p))
    .replace(/\b(?:runway|RWY)\s+(\d{1,2})([LRC])?\b/gi, (_, id: string, end: string | undefined) =>
      'runway ' + digitsToWords(id.padStart(2, '0')) + (end ? ' ' + ({ L: 'left', R: 'right', C: 'center' }[end.toUpperCase()] ?? '') : '')
    )
    .replace(/\binformation ([A-Z])(?=\.|,|$)/gi, (_, letter: string) => 'information ' + lettersToPhonetic(letter))
    .replace(/\b(heading)\s+(\d{1,3})\b/gi, (_, word: string, v: string) => word + ' ' + digitsToWords(v.padStart(3, '0')))
    .replace(/\b(?:taxiway|via)\s+([A-Z])([0-9])?\b/g, (phrase: string, letter: string, n: string | undefined) =>
      phrase.split(' ')[0] + ' ' + lettersToPhonetic(letter) + (n ? ' ' + digitsToWords(n) : '')
    )
    .replace(/\b([A-Z]{3})(\d{1,4})([A-Z]{0,2})\b/g, (_, prefix: string, num: string, suffix: string) => {
      const carrier = AIRLINE_TELEPHONY[prefix]?.name ?? lettersToPhonetic(prefix)
      const parts = [carrier, digitsToWords(num)]
      if (suffix) parts.push(lettersToPhonetic(suffix))
      return parts.join(' ')
    })
}

function createNoiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buf.getChannelData(0)
  let seed = 0x12345678
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = (seed / 0xffffffff) * 2 - 1
  }
  return buf
}

/** Crisp PTT key-up mic click + light high-passed VHF air bed (returns stop handle for exact squelch tail). */
export function startVhfCarrier(
  ctx: AudioContext,
  noiseBuffer: AudioBuffer,
  profile: VoiceProfile,
  blocked = false,
  volume = 1
): () => void {
  const vol = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1))
  if (vol <= 0.001) return () => {}
  const now = ctx.currentTime
  // High-pass at 1000 Hz so the VHF air bed never muddies vocal fundamentals (150-600 Hz)
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 1000
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 3400
  hp.connect(lp).connect(ctx.destination)

  if (blocked) {
    for (const [f0, f1, gainVal] of [[880, 1460, 0.075], [945, 1540, 0.07]] as const) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(f0, now)
      osc.frequency.linearRampToValueAtTime(f1, now + 0.36)
      g.gain.setValueAtTime(0.0001, now)
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainVal * vol), now + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38)
      osc.connect(g).connect(hp)
      osc.start(now)
      osc.stop(now + 0.4)
    }
    return () => {}
  }

  // 1. Crisp PTT key-up click (10 ms)
  const clickOsc = ctx.createOscillator()
  const clickGain = ctx.createGain()
  clickOsc.type = 'triangle'
  clickOsc.frequency.setValueAtTime(1900, now)
  clickOsc.frequency.exponentialRampToValueAtTime(520, now + 0.01)
  clickGain.gain.setValueAtTime(Math.max(0.0001, 0.055 * vol), now)
  clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.011)
  clickOsc.connect(clickGain).connect(hp)
  clickOsc.start(now)
  clickOsc.stop(now + 0.012)

  // 2. Whisper-quiet VHF air shimmer while speaking (zero muddiness)
  const noise = ctx.createBufferSource()
  noise.buffer = noiseBuffer
  noise.loop = true
  const bedGain = ctx.createGain()
  const scaledStatic = Math.max(0.0001, profile.staticGain * vol)
  bedGain.gain.setValueAtTime(0.0001, now)
  bedGain.gain.linearRampToValueAtTime(scaledStatic, now + 0.015)
  noise.connect(bedGain).connect(hp)
  noise.start(now)

  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    const endAt = ctx.currentTime
    // 3. Clean, crisp PTT release squelch tail ("kschhh", 28 ms) right when speech ends
    bedGain.gain.cancelScheduledValues(endAt)
    bedGain.gain.setValueAtTime(scaledStatic, endAt)
    bedGain.gain.linearRampToValueAtTime(Math.max(0.0001, 0.022 * vol), endAt + 0.006)
    bedGain.gain.exponentialRampToValueAtTime(0.0001, endAt + 0.032)
    try {
      noise.stop(endAt + 0.036)
    } catch {
      /* already stopped */
    }
  }
}

/**
 * Half-duplex sequential VHF radio queue preventing overlapping speech.
 */
export function createVhfCommsQueue() {
  const queue: RadioTxPacket[] = []
  let busy = false
  let generation = 0
  let drainTimer: ReturnType<typeof setTimeout> | null = null
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null
  let noiseBuf: AudioBuffer | null = null
  let stopActiveCarrier: (() => void) | null = null

  function clearTimers() {
    if (drainTimer !== null) {
      clearTimeout(drainTimer)
      drainTimer = null
    }
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer)
      watchdogTimer = null
    }
  }

  let cachedVoices: SpeechSynthesisVoice[] = []

  function refreshVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const next = window.speechSynthesis.getVoices()
    if (next.length) cachedVoices = next
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    refreshVoices()
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
    }
  }

  function pickVoice(lang: string, pitchSeed: number): SpeechSynthesisVoice | null {
    refreshVoices()
    return selectBestVhfVoice(cachedVoices, lang, pitchSeed)
  }

  function drain(ctx: AudioContext | undefined, voiceEnabled: boolean) {
    if (busy || !queue.length) return
    const next = queue.shift()!
    if (next.channel === 'INTPH') {
      drain(ctx, voiceEnabled)
      return
    }
    const gen = generation
    const vol = Math.max(0, Math.min(1, Number.isFinite(next.volume) ? (next.volume as number) : 1))
    const profile = resolveVoiceProfile(next.from, next.staticBoost ?? 0, next.voiceLocale)
    const spoken = formatCap413Speech(next.text)
    const estDurationSec = Math.max(0.9, Math.min(8.0, (spoken.split(/\s+/).length * 0.38) / profile.rate))

    if (ctx) {
      noiseBuf ??= createNoiseBuffer(ctx)
      stopActiveCarrier = startVhfCarrier(ctx, noiseBuf, profile, !!next.blocked, vol)
    }

    if (next.blocked || !voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      busy = true
      drainTimer = setTimeout(() => {
        drainTimer = null
        if (gen !== generation) return
        stopActiveCarrier?.()
        stopActiveCarrier = null
        busy = false
        drain(ctx, voiceEnabled)
      }, next.blocked ? 420 : 220)
      return
    }

    busy = true
    const u = new SpeechSynthesisUtterance(spoken)
    u.lang = profile.lang
    u.rate = profile.rate
    u.pitch = profile.pitch
    u.volume = vol
    const chosen = pickVoice(profile.lang, profile.pitch)
    if (chosen) {
      u.voice = chosen
      // Keep neural/enhanced voices near unity pitch to avoid synthetic formant warping.
      if (NEURAL_VOICE_NAMES.test(chosen.name)) {
        u.pitch = Math.round((0.97 + (profile.pitch - 0.92) * 0.3) * 100) / 100
        u.rate = Math.round(Math.min(1.06, Math.max(0.96, profile.rate)) * 100) / 100
      }
    }

    const finish = () => {
      if (gen !== generation || !busy) return
      clearTimers()
      stopActiveCarrier?.()
      stopActiveCarrier = null
      busy = false
      drainTimer = setTimeout(() => {
        drainTimer = null
        if (gen !== generation) return
        drain(ctx, voiceEnabled)
      }, 110)
    }
    u.onend = finish
    u.onerror = finish
    watchdogTimer = setTimeout(() => {
      watchdogTimer = null
      finish()
    }, Math.ceil((estDurationSec + 3.0) * 1000))
    window.speechSynthesis.speak(u)
  }

  return {
    enqueue(packet: RadioTxPacket, ctx: AudioContext | undefined, voiceEnabled: boolean) {
      if (queue.length >= 4) {
        const dropIdx = queue.findIndex(p => p.level !== 'alert')
        queue.splice(dropIdx >= 0 ? dropIdx : 0, 1)
      }
      queue.push(packet)
      drain(ctx, voiceEnabled)
    },
    clear() {
      generation += 1
      clearTimers()
      queue.length = 0
      stopActiveCarrier?.()
      stopActiveCarrier = null
      busy = false
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    },
    pendingCount() {
      return queue.length + (busy ? 1 : 0)
    }
  }
}
