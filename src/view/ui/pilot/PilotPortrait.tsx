import React from 'react'
import { isHeliType } from '../../../model/airports/adler/compat/fleet'
import type { Aircraft } from '../../../model/types'
import { generatePilotProfile, type PilotProfile } from './pilotAppearance'
import {
  PilotBackHair,
  PilotBaseHead,
  PilotDress,
  PilotFaceFeatures,
  PilotFacialHair,
  PilotFrontHair,
  PilotHeadgear,
} from './pilotParts'

export function PilotAvatar({ profile, size = 36 }: { profile: PilotProfile; size?: number }) {
  const capped = profile.headgear === 'captain-cap' || profile.headgear === 'cap-headset'
  return (
    <svg
      className="v3-pilot-avatar"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={`${profile.name} portrait`}
    >
      <rect x="0" y="0" width="64" height="64" rx="4" fill={profile.backdrop} />
      <PilotBackHair style={profile.hairStyle} color={profile.hairColor} />
      <PilotDress dress={profile.dress} skin={profile.skin} accent={profile.uniformAccent} />
      <PilotBaseHead shape={profile.faceShape} skin={profile.skin} />
      <PilotFacialHair style={profile.facialHair} color={profile.hairColor} />
      <PilotFaceFeatures skin={profile.skin} glasses={profile.glasses} sunglasses={profile.sunglasses} />
      <PilotFrontHair style={profile.hairStyle} color={profile.hairColor} capped={capped} />
      <PilotHeadgear style={profile.headgear} />
    </svg>
  )
}

export function PilotBadge({ flight, size = 36 }: { flight: Pick<Aircraft, 'id' | 'callsign' | 'type' | 'livery'>; size?: number }) {
  const isHeli = isHeliType(flight.type)
  const isGa = flight.type.toUpperCase() === 'C172'
  const profile = generatePilotProfile(`${flight.id}:${flight.callsign}`, {
    isHeli,
    isGa,
    livery: flight.livery,
  })
  return (
    <div className="v3-pilot-badge" aria-label={`Pilot ${profile.name}`}>
      <PilotAvatar profile={profile} size={size} />
      <div className="v3-pilot-info">
        <strong className="v3-pilot-name">{profile.name}</strong>
        <span className="v3-pilot-role">
          {profile.title} · {flight.type}
        </span>
      </div>
    </div>
  )
}
