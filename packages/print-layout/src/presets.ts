// Built-in smart print presets (docs/plans/smart-print.md). A preset is a
// purpose-shaped patch over the default options; it never changes what the
// arrangement engine does. Renderer-safe: relative imports only.
import {
  createDefaultOptions,
  hasFaceOverlays,
  isDefaultOptions,
  type PrintLayoutOptions,
} from './options'

export const PRINT_PRESET_IDS = [
  'normal',
  'nup2',
  'enlarge-a3',
  'booklet',
  'fit-a4',
  'nup4',
  'poster',
  'labels',
  'save-paper',
] as const
export type PrintPresetId = (typeof PRINT_PRESET_IDS)[number]

/** `primary` cards show first (2x2); `more` cards show after "more". */
export type PrintPresetGroup = 'primary' | 'more'

/** Advanced section the panel should expand when the preset is chosen. */
export type PrintPresetSection = 'poster' | 'labels'

/** One-line notice the panel shows while the preset is chosen; UI maps it to text. */
export type PrintPresetNotice = 'grayscale-raster' | 'booklet-duplex'

/** Option paths a preset can identify itself by. */
type MatchKey = 'mode' | 'nup.count' | 'paper' | 'scaling' | 'grayscale'

export interface PrintPreset {
  id: PrintPresetId
  group: PrintPresetGroup
  /** applied over a fresh default set */
  patch: (o: PrintLayoutOptions) => PrintLayoutOptions
  /** values that must match for this card to show as chosen; `normal` uses isDefaultOptions */
  match: Partial<Record<MatchKey, string | number | boolean>>
  /** true when the preset picks a paper or scaling; hidden where the editor owns those fields */
  usesPaperAndFit: boolean
  opensSection?: PrintPresetSection | undefined
  notice?: PrintPresetNotice | undefined
}

export const PRINT_PRESETS: readonly PrintPreset[] = [
  {
    id: 'normal',
    group: 'primary',
    patch: (o) => o,
    match: {},
    usesPaperAndFit: false,
  },
  {
    id: 'nup2',
    group: 'primary',
    patch: (o) => ({ ...o, mode: 'nup', nup: { ...o.nup, count: 2 } }),
    match: { mode: 'nup', 'nup.count': 2 },
    usesPaperAndFit: false,
  },
  {
    id: 'enlarge-a3',
    group: 'primary',
    patch: (o) => ({ ...o, mode: 'single', paper: 'A3', scaling: 'fit', fitToPaper: false }),
    match: { mode: 'single', paper: 'A3', scaling: 'fit' },
    usesPaperAndFit: true,
  },
  {
    id: 'booklet',
    group: 'primary',
    patch: (o) => ({ ...o, mode: 'booklet' }),
    match: { mode: 'booklet' },
    usesPaperAndFit: false,
    notice: 'booklet-duplex',
  },
  {
    id: 'fit-a4',
    group: 'more',
    patch: (o) => ({ ...o, mode: 'single', paper: 'A4', scaling: 'fit', fitToPaper: false }),
    match: { mode: 'single', paper: 'A4', scaling: 'fit' },
    usesPaperAndFit: true,
  },
  {
    id: 'nup4',
    group: 'more',
    patch: (o) => ({ ...o, mode: 'nup', nup: { ...o.nup, count: 4, border: true } }),
    match: { mode: 'nup', 'nup.count': 4 },
    usesPaperAndFit: false,
  },
  {
    id: 'poster',
    group: 'more',
    patch: (o) => ({ ...o, mode: 'poster' }),
    match: { mode: 'poster' },
    usesPaperAndFit: false,
    opensSection: 'poster',
  },
  {
    id: 'labels',
    group: 'more',
    patch: (o) => ({ ...o, mode: 'labels' }),
    match: { mode: 'labels' },
    usesPaperAndFit: false,
    opensSection: 'labels',
  },
  {
    id: 'save-paper',
    group: 'more',
    patch: (o) => ({ ...o, mode: 'nup', nup: { ...o.nup, count: 2 }, grayscale: true }),
    match: { mode: 'nup', 'nup.count': 2, grayscale: true },
    usesPaperAndFit: false,
    notice: 'grayscale-raster',
  },
]

const BY_ID = new Map(PRINT_PRESETS.map((p) => [p.id, p]))

export function getPrintPreset(id: PrintPresetId): PrintPreset {
  const p = BY_ID.get(id)
  if (!p) throw new Error(`unknown print preset: ${String(id)}`)
  return p
}

/** A fresh option set for the preset: defaults first, then the preset's values. */
export function applyPrintPreset(id: PrintPresetId): PrintLayoutOptions {
  return getPrintPreset(id).patch(createDefaultOptions())
}

/** Editor abilities that decide which cards show (structurally the panel's capabilities). */
export interface PrintPresetCapabilities {
  showPaperAndFit: boolean
  layoutBlockedReason?: string | undefined
}

export interface PrintPresetEntry {
  preset: PrintPreset
  /** false while the editor rules out layout modes; the card shows dimmed with the reason */
  enabled: boolean
}

/** Cards to show for an editor, in display order. */
export function printPresetsFor(caps: PrintPresetCapabilities): PrintPresetEntry[] {
  return PRINT_PRESETS.filter((p) => caps.showPaperAndFit || !p.usesPaperAndFit).map((preset) => ({
    preset,
    enabled: !caps.layoutBlockedReason || preset.id === 'normal',
  }))
}

export type PrintPresetMatch =
  { id: PrintPresetId; adjusted: boolean } | { id: 'custom'; adjusted: false }

function valueAt(o: PrintLayoutOptions, key: MatchKey): unknown {
  return key === 'nup.count' ? o.nup.count : o[key]
}

/**
 * Route-affecting values (the ones isDefaultOptions looks at) that differ from
 * the defaults and that the matched preset does not itself define.
 */
function isAdjusted(o: PrintLayoutOptions, preset: PrintPreset): boolean {
  const d = createDefaultOptions()
  const defines = (k: MatchKey) => Object.prototype.hasOwnProperty.call(preset.match, k)
  const scalingChanged = o.scaling === 'custom' ? o.scalePercent !== 100 : o.scaling !== d.scaling
  return (
    o.sides !== d.sides ||
    o.reverse !== d.reverse ||
    (!defines('paper') && o.paper !== d.paper) ||
    (!defines('scaling') && scalingChanged) ||
    o.orientation !== d.orientation ||
    (!defines('grayscale') && o.grayscale !== d.grayscale) ||
    o.dpi !== d.dpi ||
    hasFaceOverlays(o)
  )
}

/**
 * Which card shows as chosen for these options. Derived, never stored, so the
 * cards follow edits made in the advanced section. When several presets match,
 * the one defining the most values wins.
 */
export function matchPrintPreset(o: PrintLayoutOptions): PrintPresetMatch {
  if (isDefaultOptions(o)) return { id: 'normal', adjusted: false }
  const candidates = PRINT_PRESETS.filter((p) => p.id !== 'normal')
    .filter((p) => (Object.keys(p.match) as MatchKey[]).every((k) => valueAt(o, k) === p.match[k]))
    .sort((a, b) => Object.keys(b.match).length - Object.keys(a.match).length)
  const best = candidates[0]
  if (!best) return { id: 'custom', adjusted: false }
  return { id: best.id, adjusted: isAdjusted(o, best) }
}
