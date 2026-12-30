/**
 * Deterministic FNV-1a seeded pilot identity & SimAirport-style appearance generator.
 * Zero Math.random(), zero Date.now(), zero DOM dependencies.
 */

export type FaceShape = 'round' | 'oval' | 'square' | 'narrow' | 'soft-jaw'
export type HairStyle = 'crop' | 'side-part' | 'waves' | 'buzz' | 'curly' | 'bob' | 'bun' | 'bald'
export type FacialHairStyle = 'none' | 'stubble' | 'short-beard' | 'mustache' | 'goatee'
export type HeadgearStyle = 'captain-cap' | 'cap-headset' | 'headset' | 'bare'
export type DressStyle = 'airline-blazer' | 'airline-sweater' | 'heli-hivis' | 'ga-jacket'

export interface SkinTone {
  base: string
  shadow: string
  ear: string
}

export interface PilotProfile {
  name: string
  title: string
  faceShape: FaceShape
  skin: SkinTone
  hairStyle: HairStyle
  hairColor: string
  facialHair: FacialHairStyle
  headgear: HeadgearStyle
  dress: DressStyle
  glasses: boolean
  sunglasses: boolean
  backdrop: string
  uniformAccent: string
}

const FIRST_NAMES: readonly string[] = [
  'Priya', 'Hannah', 'Mateo', 'Kenji', 'Amara', 'Callum', 'Sofia', 'Tariq',
  'Mina', 'David', 'Nora', 'Rohan', 'Claire', 'Yusuf', 'Freya', 'Daniel',
  'Mei', 'Luca', 'Zara', 'Owen', 'Anika', 'Gabriel', 'Sora', 'Eleanor',
  'Omar', 'Tessa', 'Vikram', 'Elena', 'Ben', 'Leila', 'Tomas', 'Aisha',
]

const SURNAMES: readonly string[] = [
  'Nair', 'Patel', 'Bennett', 'Takahashi', 'Okafor', 'Fraser', 'Morales', 'Haddad',
  'Park', 'Kowalski', 'Lindqvist', 'Mehta', 'Gallagher', 'Rahman', 'Davies', 'Conti',
  'Chen', 'Novak', 'Al-Mansoor', 'Hughes', 'Sato', 'Ribeiro', 'Bhatia', 'Walsh',
  'Farooq', 'Keller', 'Desai', 'Petrova', 'Morgan', 'Diallo', 'Silva', 'Bauer',
]

const SKIN_TONES: readonly SkinTone[] = [
  { base: '#F4D4BA', shadow: '#D8AE8F', ear: '#E9C3A5' },
  { base: '#E9BE9A', shadow: '#C99874', ear: '#DDA982' },
  { base: '#D49E72', shadow: '#AE7A52', ear: '#C58E63' },
  { base: '#B57B50', shadow: '#8F5B36', ear: '#A56D44' },
  { base: '#8B5A3C', shadow: '#673F28', ear: '#7C4E33' },
  { base: '#623D2A', shadow: '#45291B', ear: '#553423' },
]

const HAIR_COLORS: readonly string[] = [
  '#1F1E1C',
  '#3A281E',
  '#5A3925',
  '#7D4B2B',
  '#A88754',
  '#6E6D68',
]

const FACE_SHAPES: readonly FaceShape[] = ['round', 'oval', 'square', 'narrow', 'soft-jaw']
const HAIR_STYLES: readonly HairStyle[] = ['crop', 'side-part', 'waves', 'buzz', 'curly', 'bob', 'bun', 'bald']
const FACIAL_HAIR_STYLES: readonly FacialHairStyle[] = ['none', 'none', 'none', 'stubble', 'short-beard', 'mustache', 'goatee']
const BACKDROPS: readonly string[] = ['#E6E9ED', '#E9ECE8', '#EDEAE2', '#E5E9F0', '#ECE7E1']
const UNIFORM_ACCENTS: readonly string[] = ['#234E70', '#1B5E4B', '#7C2D12', '#3F4B5C', '#1D4ED8']

function fnv1a(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function pick<T>(arr: readonly T[], hash: number, salt: number): T {
  const mixed = fnv1a(`${hash}:${salt}`)
  return arr[mixed % arr.length]
}

export function generatePilotProfile(
  seedKey: string,
  opts: { isHeli?: boolean; isGa?: boolean; livery?: string } = {},
): PilotProfile {
  const baseHash = fnv1a(seedKey || 'ADLER')
  const first = pick(FIRST_NAMES, baseHash, 1)
  const last = pick(SURNAMES, baseHash, 2)
  const skin = pick(SKIN_TONES, baseHash, 3)
  const faceShape = pick(FACE_SHAPES, baseHash, 4)
  const hairStyle = pick(HAIR_STYLES, baseHash, 5)
  const hairColor = pick(HAIR_COLORS, baseHash, 6)
  const beardRoll = pick(FACIAL_HAIR_STYLES, baseHash, 7)
  // Keep long bob/bun profiles clean-shaven so combinations stay cohesive.
  const facialHair: FacialHairStyle =
    hairStyle === 'bob' || hairStyle === 'bun' ? 'none' : beardRoll

  const headgearRoll = fnv1a(`${baseHash}:8`) % 100
  const headgear: HeadgearStyle = opts.isHeli
    ? headgearRoll < 80
      ? 'headset'
      : 'bare'
    : opts.isGa
      ? headgearRoll < 55
        ? 'headset'
        : 'bare'
      : headgearRoll < 42
        ? 'captain-cap'
        : headgearRoll < 74
          ? 'cap-headset'
          : headgearRoll < 90
            ? 'headset'
            : 'bare'

  const dressRoll = fnv1a(`${baseHash}:9`) % 100
  const dress: DressStyle = opts.isHeli
    ? 'heli-hivis'
    : opts.isGa
      ? 'ga-jacket'
      : dressRoll < 72
        ? 'airline-blazer'
        : 'airline-sweater'

  const eyeRoll = fnv1a(`${baseHash}:10`) % 100
  const glasses = eyeRoll < 22
  const sunglasses = !glasses && eyeRoll >= 22 && eyeRoll < 33

  return {
    name: `${opts.isGa || opts.isHeli ? '' : 'Capt. '}${first} ${last}`,
    title: opts.isHeli ? 'Rotorcraft PIC' : opts.isGa ? 'Private pilot' : 'Commander',
    faceShape,
    skin,
    hairStyle,
    hairColor,
    facialHair,
    headgear,
    dress,
    glasses,
    sunglasses,
    backdrop: pick(BACKDROPS, baseHash, 11),
    uniformAccent: pick(UNIFORM_ACCENTS, fnv1a(opts.livery || seedKey), 12),
  }
}
