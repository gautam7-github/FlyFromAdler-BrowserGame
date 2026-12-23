/**
 * Fly from ALDER — v4.1 Swiss/Editorial Aviation Token Constants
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
  preview: '#141413',
  routeActive: '#141413',
} as const

export type DockSize = 'hidden' | 'sm' | 'md' | 'lg'
export type MobileWorkspaceTab = 'field' | 'strips' | 'times' | 'radio'
export type DeskScope = 'BOTH' | 'TWR' | 'GND'

export const DOCK_HEIGHTS: Record<DockSize, number> = {
  hidden: 0,
  sm: 230,
  md: 312,
  lg: 388,
}

export const STRIP_WIDTH_STD = 360
export const STRIP_WIDTH_WIDE = 376
