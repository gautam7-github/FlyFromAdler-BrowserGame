/**
 * Alder Estuary v3.0 UI Design System — Semantic Token Constants
 * Mirrors `src/view/styles/alder-v3.css` for inline SVG/chart helpers.
 */
export const V3_COLORS = {
  chrome: '#F5F5F6',
  panel: '#FBFBFC',
  hairline: '#D9DCE0',
  ink: '#1C2229',
  inkSecondary: '#58616C',
  inkMuted: '#6B7580',
  action: '#0654AE',
  selection: '#E8F1FC',
  attention: '#81500A',
  attentionBg: '#FDF4E6',
  restriction: '#A6263B',
  restrictionBg: '#FBECEF',
  verified: '#166253',
  verifiedBg: '#E8F5F1',
  preview: '#6D28D9',
  routeActive: '#0891B2',
} as const

export type DockSize = 'hidden' | 'sm' | 'md' | 'lg'
export type MobileWorkspaceTab = 'field' | 'strips' | 'times' | 'radio'
export type DeskScope = 'BOTH' | 'TWR' | 'GND'

export const DOCK_HEIGHTS: Record<DockSize, number> = {
  hidden: 0,
  sm: 184,
  md: 232,
  lg: 320,
}

export const STRIP_WIDTH_STD = 356
export const STRIP_WIDTH_WIDE = 376
