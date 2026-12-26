/**
 * Fly from ALDER — Swiss/Editorial Aviation Token Constants
 * Mirrors `src/view/styles/alder-v3.css` for inline SVG/chart helpers.
 */
export const V3_COLORS = {
  chrome: '#F4F3EF',
  panel: '#FAF9F6',
  hairline: '#D6D4CC',
  ink: '#141413',
  inkSecondary: '#5C5B57',
  inkMuted: '#8A8881',
  action: '#F04E45',
  selection: '#E6E3DC',
  attention: '#B45309',
  attentionBg: '#FEF3C7',
  restriction: '#F04E45',
  restrictionBg: '#FDECEB',
  verified: '#16794B',
  verifiedBg: '#E8F5EE',
  arrival: '#1D5B8A',
  arrivalBg: '#EAF2F8',
  preview: '#141413',
  routeActive: '#141413',
} as const

export const CTRL_HEIGHTS = {
  sm: 24,
  md: 28,
  lg: 36,
} as const

export const SPACING_RHYTHM = {
  inner: 4,
  group: 8,
  section: 16,
  panel: 24,
} as const

export type DockSize = 'hidden' | 'sm' | 'md' | 'lg'
export type MobileWorkspaceTab = 'field' | 'panels' | 'strips' | 'timetable' | 'radio' | 'radar'
export type DeskScope = 'BOTH' | 'TWR' | 'GND'

export const DOCK_HEIGHTS: Record<DockSize, number> = {
  hidden: 0,
  sm: 180,
  md: 236,
  lg: 320,
}

export const LEFT_WIDTH_STD = 280
export const LEFT_WIDTH_WIDE = 304
export const STRIP_WIDTH_STD = 360
export const STRIP_WIDTH_WIDE = 376
