import React from 'react'
import type {
  DressStyle,
  FaceShape,
  FacialHairStyle,
  HairStyle,
  HeadgearStyle,
  SkinTone,
} from './pilotAppearance'

const INK = '#1A1917'

function facePath(shape: FaceShape): string {
  switch (shape) {
    case 'round':
      return 'M18 18 C18 9, 46 9, 46 18 C47 28, 45 38, 32 41 C19 38, 17 28, 18 18 Z'
    case 'square':
      return 'M19 16 C19 9, 45 9, 45 16 L45 31 C45 37, 40 40, 32 41 C24 40, 19 37, 19 31 Z'
    case 'narrow':
      return 'M20 17 C20 9, 44 9, 44 17 L43 32 C42 38, 37 41, 32 42 C27 41, 22 38, 21 32 Z'
    case 'soft-jaw':
      return 'M18.5 17 C18.5 9, 45.5 9, 45.5 17 C45.5 29, 41 39.5, 32 41.5 C23 39.5, 18.5 29, 18.5 17 Z'
    default: // oval
      return 'M19 17 C19 9, 45 9, 45 17 C45 30, 41 40, 32 41.5 C23 40, 19 30, 19 17 Z'
  }
}

export function PilotBackHair({ style, color }: { style: HairStyle; color: string }) {
  if (style === 'bob') {
    return (
      <path
        d="M16 20 C16 8, 48 8, 48 20 L49 38 C46 40, 43 40, 41 37 L23 37 C21 40, 18 40, 15 38 Z"
        fill={color}
        stroke={INK}
        strokeWidth="1.4"
      />
    )
  }
  if (style === 'bun') {
    return (
      <g>
        <ellipse cx="32" cy="9" rx="7" ry="5.5" fill={color} stroke={INK} strokeWidth="1.3" />
        <path
          d="M17 19 C17 9, 47 9, 47 19 L46 31 L18 31 Z"
          fill={color}
          stroke={INK}
          strokeWidth="1.3"
        />
      </g>
    )
  }
  return null
}

export function PilotDress({ dress, skin, accent }: { dress: DressStyle; skin: SkinTone; accent: string }) {
  if (dress === 'heli-hivis') {
    return (
      <g>
        {/* Neck */}
        <rect x="27" y="37" width="10" height="10" fill={skin.shadow} />
        {/* Slate flight suit + hi-vis vest */}
        <path d="M8 64 C9 49, 18 45, 32 45 C46 45, 55 49, 56 64 Z" fill="#334155" stroke={INK} strokeWidth="1.4" />
        <path d="M16 47 L27 46 L29 64 L13 64 Z" fill="#EAB308" stroke={INK} strokeWidth="1.1" />
        <path d="M48 47 L37 46 L35 64 L51 64 Z" fill="#EAB308" stroke={INK} strokeWidth="1.1" />
        <rect x="14" y="56" width="13" height="2.4" fill="#E2E8F0" />
        <rect x="37" y="56" width="13" height="2.4" fill="#E2E8F0" />
      </g>
    )
  }
  if (dress === 'ga-jacket') {
    return (
      <g>
        <rect x="27" y="37" width="10" height="10" fill={skin.shadow} />
        <path d="M9 64 C10 49, 18 45, 32 45 C46 45, 54 49, 55 64 Z" fill="#4B5546" stroke={INK} strokeWidth="1.4" />
        <path d="M25 45 L32 54 L39 45 Z" fill="#FAF9F6" stroke={INK} strokeWidth="1.1" />
        <path d="M25 45 L21 51 L28 53 Z" fill="#374134" />
        <path d="M39 45 L43 51 L36 53 Z" fill="#374134" />
      </g>
    )
  }
  const jacket = dress === 'airline-blazer' ? '#1E293B' : '#334155'
  return (
    <g>
      <rect x="27" y="37" width="10" height="10" fill={skin.shadow} />
      {/* Jacket shoulders */}
      <path d="M8 64 C9 49, 18 45, 32 45 C46 45, 55 49, 56 64 Z" fill={jacket} stroke={INK} strokeWidth="1.4" />
      {/* White shirt & tie */}
      <path d="M24 45 L32 61 L40 45 Z" fill="#FAF9F6" stroke={INK} strokeWidth="1.1" />
      <path d="M30 47 L34 47 L33.5 59 L32 62 L30.5 59 Z" fill={accent} />
      {/* Captain lapels */}
      {dress === 'airline-blazer' && (
        <>
          <path d="M24 45 L19 52 L28 62 L29 53 Z" fill="#162032" stroke={INK} strokeWidth="0.8" />
          <path d="M40 45 L45 52 L36 62 L35 53 Z" fill="#162032" stroke={INK} strokeWidth="0.8" />
        </>
      )}
      {/* Four gold captain epaulet bars on both shoulders */}
      <rect x="13" y="47.5" width="9" height="4.5" rx="0.8" fill="#0F172A" stroke={INK} strokeWidth="0.7" />
      <rect x="42" y="47.5" width="9" height="4.5" rx="0.8" fill="#0F172A" stroke={INK} strokeWidth="0.7" />
      {[0, 2, 4, 6].map(dx => (
        <React.Fragment key={dx}>
          <rect x={14 + dx} y="48.2" width="1.1" height="3.1" fill="#F2C94C" />
          <rect x={43 + dx} y="48.2" width="1.1" height="3.1" fill="#F2C94C" />
        </React.Fragment>
      ))}
    </g>
  )
}

export function PilotBaseHead({ shape, skin }: { shape: FaceShape; skin: SkinTone }) {
  return (
    <g>
      {/* Ears */}
      <ellipse cx="17.5" cy="26.5" rx="2.6" ry="3.8" fill={skin.ear} stroke={INK} strokeWidth="1.2" />
      <ellipse cx="46.5" cy="26.5" rx="2.6" ry="3.8" fill={skin.ear} stroke={INK} strokeWidth="1.2" />
      {/* Chin / jaw contour */}
      <path d={facePath(shape)} fill={skin.base} stroke={INK} strokeWidth="1.4" />
      {/* Soft SimAirport-style lower chin shading */}
      <path d="M23 36.5 Q32 41 41 36.5 Q32 39 23 36.5 Z" fill={skin.shadow} opacity="0.55" />
    </g>
  )
}

export function PilotFacialHair({ style, color }: { style: FacialHairStyle; color: string }) {
  if (style === 'none') return null
  if (style === 'stubble') {
    return (
      <path
        d="M21.5 31 C22 37.5, 26.5 40.5, 32 40.8 C37.5 40.5, 42 37.5, 42.5 31 L40.5 33.5 C38 35.5, 35 35, 32 34.5 C29 35, 26 35.5, 23.5 33.5 Z"
        fill={color}
        opacity="0.28"
      />
    )
  }
  if (style === 'mustache') {
    return (
      <path
        d="M26 32.8 Q29 31.2 32 32.4 Q35 31.2 38 32.8 Q35 34.2 32 33.5 Q29 34.2 26 32.8 Z"
        fill={color}
      />
    )
  }
  if (style === 'goatee') {
    return (
      <g fill={color}>
        <path d="M27.5 32.5 Q32 31.2 36.5 32.5 Q32 33.9 27.5 32.5 Z" />
        <path d="M27.5 35.5 Q32 42 36.5 35.5 Q32 37.2 27.5 35.5 Z" />
      </g>
    )
  }
  return (
    <path
      d="M20.5 29 C20.5 37.5, 25.5 41.5, 32 41.8 C38.5 41.5, 43.5 37.5, 43.5 29 L41.5 30.2 C40 34, 37.5 34.5, 35 33.2 Q32 31.8 29 33.2 C26.5 34.5, 24 34, 22.5 30.2 Z"
      fill={color}
      stroke={INK}
      strokeWidth="0.6"
    />
  )
}

export function PilotFaceFeatures({
  skin,
  glasses,
  sunglasses,
}: {
  skin: SkinTone
  glasses: boolean
  sunglasses: boolean
}) {
  return (
    <g>
      {/* Eyebrows */}
      <path d="M23.5 22.2 Q26.5 20.8 29.2 22.1" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M34.8 22.1 Q37.5 20.8 40.5 22.2" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      {/* Eyes */}
      <ellipse cx="26.5" cy="25.8" rx="1.6" ry="1.9" fill={INK} />
      <ellipse cx="37.5" cy="25.8" rx="1.6" ry="1.9" fill={INK} />
      <rect x="25.7" y="24.5" width="0.9" height="0.9" fill="#FFFFFF" opacity="0.85" />
      <rect x="36.7" y="24.5" width="0.9" height="0.9" fill="#FFFFFF" opacity="0.85" />
      {/* Nose */}
      <path d="M32 26.5 L30.8 30.2 Q32 31 33.2 30.2" fill="none" stroke={skin.shadow} strokeWidth="1.2" strokeLinecap="round" />
      {/* Mouth */}
      <path d="M28.2 34.4 Q32 36.4 35.8 34.4" fill="none" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
      {/* Glasses / Aviator sunglasses */}
      {sunglasses && (
        <g>
          <path d="M21 23.6 L30.5 23.6 L29.6 29.2 Q25.5 30.6 21.8 28.6 Z" fill="#1E293B" stroke={INK} strokeWidth="1.2" />
          <path d="M33.5 23.6 L43 23.6 L42.2 28.6 Q38.5 30.6 34.4 29.2 Z" fill="#1E293B" stroke={INK} strokeWidth="1.2" />
          <line x1="30.5" y1="24.6" x2="33.5" y2="24.6" stroke={INK} strokeWidth="1.2" />
          <path d="M23 24.8 L25.5 24.8 L24 27.6" fill="none" stroke="#94A3B8" strokeWidth="0.9" opacity="0.7" />
          <path d="M35.5 24.8 L38 24.8 L36.5 27.6" fill="none" stroke="#94A3B8" strokeWidth="0.9" opacity="0.7" />
        </g>
      )}
      {glasses && (
        <g fill="none" stroke="#334155" strokeWidth="1.15">
          <rect x="22" y="23.2" width="8.5" height="5.4" rx="1.6" />
          <rect x="33.5" y="23.2" width="8.5" height="5.4" rx="1.6" />
          <line x1="30.5" y1="25.6" x2="33.5" y2="25.6" />
        </g>
      )}
    </g>
  )
}

export function PilotFrontHair({ style, color, capped }: { style: HairStyle; color: string; capped: boolean }) {
  if (style === 'bald') return null
  if (capped) {
    // Only sideburns / lower temples peek out under captain cap.
    return (
      <g fill={color}>
        <rect x="18" y="18.5" width="2.4" height="7.5" rx="0.8" />
        <rect x="43.6" y="18.5" width="2.4" height="7.5" rx="0.8" />
      </g>
    )
  }
  switch (style) {
    case 'buzz':
      return (
        <path
          d="M18.5 19 C18.5 10.5, 45.5 10.5, 45.5 19 C43 16, 21 16, 18.5 19 Z"
          fill={color}
          opacity="0.75"
        />
      )
    case 'side-part':
      return (
        <path
          d="M17.5 21 C16.5 10, 47.5 9, 46.5 21 L44 21 C43 15.5, 36 14.2, 29 15.5 L26 12.8 L24 16.5 C21 17, 19.5 18.5, 19.5 21 Z"
          fill={color}
          stroke={INK}
          strokeWidth="1.2"
        />
      )
    case 'waves':
      return (
        <path
          d="M17 22 C16 10, 48 9, 47 22 L44.5 21 C42.5 15.5, 38 14, 33 16 C28 14, 22 15, 19.5 21.5 Z"
          fill={color}
          stroke={INK}
          strokeWidth="1.2"
        />
      )
    case 'curly':
      return (
        <path
          d="M17 21 Q15 15 20 12 Q24 8 30 10 Q36 8 41 11 Q47 13 46.5 21 Q43 15.5 32 15.5 Q21 15.5 17 21 Z"
          fill={color}
          stroke={INK}
          strokeWidth="1.2"
        />
      )
    case 'bob':
    case 'bun':
      return (
        <path
          d="M18 19 C18 10, 46 10, 46 19 C41 15, 29 14.5, 18 19 Z"
          fill={color}
          stroke={INK}
          strokeWidth="1.1"
        />
      )
    default: // crop
      return (
        <path
          d="M18 20 C17.5 10, 46.5 10, 46 20 L44 20 C42.5 15.5, 21.5 15.5, 20 20 Z"
          fill={color}
          stroke={INK}
          strokeWidth="1.2"
        />
      )
  }
}

export function PilotHeadgear({ style }: { style: HeadgearStyle }) {
  const hasCap = style === 'captain-cap' || style === 'cap-headset'
  const hasHeadset = style === 'headset' || style === 'cap-headset'

  return (
    <g>
      {hasCap && (
        <g>
          {/* Peaked captain crown */}
          <path
            d="M12.5 13 C12.5 6.5, 51.5 6.5, 51.5 13 L47 19 L17 19 Z"
            fill="#1E293B"
            stroke={INK}
            strokeWidth="1.4"
          />
          {/* Band + gold badge */}
          <rect x="16.5" y="15.2" width="31" height="3.8" fill="#0F172A" />
          <rect x="16.5" y="15.2" width="31" height="1.1" fill="#F2C94C" />
          <path d="M29.5 10.2 L32 8.2 L34.5 10.2 L33.6 13.5 L30.4 13.5 Z" fill="#F2C94C" stroke={INK} strokeWidth="0.6" />
          {/* Glossy visor */}
          <path d="M16 18.8 Q32 22.8 48 18.8 Q32 17.5 16 18.8 Z" fill="#0B0F17" stroke={INK} strokeWidth="1" />
        </g>
      )}
      {hasHeadset && (
        <g>
          {!hasCap && (
            <path
              d="M17.5 23 C17.5 10, 46.5 10, 46.5 23"
              fill="none"
              stroke="#1F2937"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
          <rect x="14.2" y="22.5" width="4.5" height="8.5" rx="2" fill="#334155" stroke={INK} strokeWidth="1.1" />
          <rect x="45.3" y="22.5" width="4.5" height="8.5" rx="2" fill="#334155" stroke={INK} strokeWidth="1.1" />
          {/* Boom mic */}
          <path d="M16.5 29.5 Q18 35.5 29 35.5" fill="none" stroke="#1F2937" strokeWidth="1.3" strokeLinecap="round" />
          <rect x="27.8" y="34.1" width="3.8" height="2.6" rx="1.2" fill="#0F172A" />
        </g>
      )}
    </g>
  )
}
