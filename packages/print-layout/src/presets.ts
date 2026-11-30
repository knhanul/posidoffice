// Built-in smart print presets (docs/plans/smart-print.md). A preset is a
// purpose-shaped patch over the default options; it never changes what the
// arrangement engine does. Renderer-safe: relative imports only.
import {
  createDefaultOptions,
  hasFaceOverlays,
  isDefaultOptions,
  validateOptions,
  type PrintLayoutOptions,
} from './options'
import type { PageSize } from './geometry'
import { PAPER_NAMES, paperSizePt, type PaperName } from './paper'
import { planSheets } from './sheet-plan'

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
 * the defaults and that the matched preset does not itself define. Paper is
 * left out: it sits in the panel's visible settings next to the cards, so
 * choosing it is part of using a card, not a hidden change.
 */
function isAdjusted(o: PrintLayoutOptions, preset: PrintPreset): boolean {
  const d = createDefaultOptions()
  const defines = (k: MatchKey) => Object.prototype.hasOwnProperty.call(preset.match, k)
  const scalingChanged = o.scaling === 'custom' ? o.scalePercent !== 100 : o.scaling !== d.scaling
  return (
    o.sides !== d.sides ||
    o.reverse !== d.reverse ||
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

// ── Preset dropdown: built-in full option sets and the user's saved ones ──

export const PRINT_QUICK_PRESET_IDS = [
  'a4-normal',
  'a4-to-a3',
  'a4-split-2',
  'a4-split-4',
  'a4-nup-2',
  'a4-nup-4',
] as const
export type PrintQuickPresetId = (typeof PRINT_QUICK_PRESET_IDS)[number]

export interface PrintQuickPreset {
  id: PrintQuickPresetId
  patch: (o: PrintLayoutOptions) => PrintLayoutOptions
}

/** Built-in dropdown entries. All pick a paper, so editors that own paper do not list them. */
export const PRINT_QUICK_PRESETS: readonly PrintQuickPreset[] = [
  { id: 'a4-normal', patch: (o) => ({ ...o, paper: 'A4', scaling: 'shrink', fitToPaper: true }) },
  { id: 'a4-to-a3', patch: (o) => ({ ...o, paper: 'A3', scaling: 'fit', fitToPaper: false }) },
  {
    id: 'a4-split-2',
    patch: (o) => ({
      ...o,
      mode: 'poster',
      paper: 'A4',
      poster: { ...o.poster, cols: 2, rows: 1 },
    }),
  },
  {
    id: 'a4-split-4',
    patch: (o) => ({
      ...o,
      mode: 'poster',
      paper: 'A4',
      poster: { ...o.poster, cols: 2, rows: 2 },
    }),
  },
  {
    id: 'a4-nup-2',
    patch: (o) => ({ ...o, mode: 'nup', paper: 'A4', nup: { ...o.nup, count: 2 } }),
  },
  {
    id: 'a4-nup-4',
    patch: (o) => ({ ...o, mode: 'nup', paper: 'A4', nup: { ...o.nup, count: 4 } }),
  },
]

export function applyPrintQuickPreset(id: PrintQuickPresetId): PrintLayoutOptions {
  const p = PRINT_QUICK_PRESETS.find((q) => q.id === id)
  if (!p) throw new Error(`unknown print quick preset: ${String(id)}`)
  return p.patch(createDefaultOptions())
}

/** Longest preset name kept, and most presets kept, in the saved list. */
export const SAVED_PRINT_PRESET_NAME_MAX = 40
export const SAVED_PRINT_PRESETS_MAX = 50

export interface SavedPrintPreset {
  name: string
  options: PrintLayoutOptions
}

/**
 * What a saved preset keeps: the options without the values that belong to one
 * document (header/footer title and date, the label repeat page and start
 * cell) and without a watermark picture (it would bloat the store; a picture
 * watermark falls back to none).
 */
export function presetOptionsForSaving(o: PrintLayoutOptions): PrintLayoutOptions {
  const d = createDefaultOptions()
  const imageMark = o.watermark.kind === 'image'
  return {
    ...o,
    nup: { ...o.nup },
    booklet: { ...o.booklet },
    poster: { ...o.poster },
    labels: { ...o.labels, repeatPage: d.labels.repeatPage, startCell: d.labels.startCell },
    watermark: imageMark
      ? { ...o.watermark, kind: 'none', imageDataUrl: undefined }
      : { ...o.watermark, imageDataUrl: undefined },
    headerFooter: { ...o.headerFooter, documentTitle: undefined, dateText: undefined },
  }
}

/** Trimmed, length-limited name, or null when nothing is left. */
export function cleanPresetName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const trimmed = name.replace(/\s+/g, ' ').trim().slice(0, SAVED_PRINT_PRESET_NAME_MAX)
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Saved presets read back from storage: each entry's options checked like any
 * options from outside, unnamed or failing entries dropped, later duplicates of
 * a name dropped, at most SAVED_PRINT_PRESETS_MAX kept.
 */
export function cleanSavedPresets(input: unknown): SavedPrintPreset[] {
  if (!Array.isArray(input)) return []
  const out: SavedPrintPreset[] = []
  const seen = new Set<string>()
  for (const entry of input) {
    if (out.length >= SAVED_PRINT_PRESETS_MAX) break
    if (!entry || typeof entry !== 'object') continue
    const name = cleanPresetName((entry as { name?: unknown }).name)
    if (!name || seen.has(name)) continue
    // the job is not known here; any page count passes the per-job checks
    const checked = validateOptions(
      (entry as { options?: unknown }).options,
      Number.MAX_SAFE_INTEGER,
    )
    if (!checked.ok) continue
    seen.add(name)
    out.push({ name, options: presetOptionsForSaving(checked.options) })
  }
  return out
}

/** The list with `preset` added, replacing one of the same name, newest last. */
export function withSavedPreset(
  list: readonly SavedPrintPreset[],
  preset: SavedPrintPreset,
): SavedPrintPreset[] {
  const rest = list.filter((p) => p.name !== preset.name)
  return [...rest, { name: preset.name, options: presetOptionsForSaving(preset.options) }].slice(
    -SAVED_PRINT_PRESETS_MAX,
  )
}

// ── Expected result line ("A4 2 pages -> A3 1 sheet") ──

/** The named paper a size is (either way round, within 2 pt), or null. */
export function paperNameOf(size: PageSize): PaperName | null {
  for (const name of PAPER_NAMES) {
    const p = paperSizePt(name)
    const same = (a: number, b: number) => Math.abs(a - b) <= 2
    if (
      (same(size.widthPt, p.widthPt) && same(size.heightPt, p.heightPt)) ||
      (same(size.widthPt, p.heightPt) && same(size.heightPt, p.widthPt))
    ) {
      return name
    }
  }
  return null
}

export interface PrintResultSide {
  /** the one paper every page or face is, null when sizes differ or none is named */
  paper: PaperName | null
  /** true when the sizes differ */
  mixed: boolean
  /** pages in, or physical sheets out (a booklet's two faces share one sheet) */
  count: number
}

export interface PrintResultSummary {
  source: PrintResultSide
  result: PrintResultSide
}

function sideOf(sizes: readonly PageSize[], count: number): PrintResultSide {
  const names = sizes.map(paperNameOf)
  const first = names[0] ?? null
  const mixed = sizes.some(
    (s) =>
      Math.abs(Math.max(s.widthPt, s.heightPt) - Math.max(sizes[0]!.widthPt, sizes[0]!.heightPt)) >
        2 ||
      Math.abs(Math.min(s.widthPt, s.heightPt) - Math.min(sizes[0]!.widthPt, sizes[0]!.heightPt)) >
        2,
  )
  return { paper: mixed ? null : first, mixed, count }
}

/**
 * What goes in and what comes out for these options, or null when the pages
 * are not known yet or the options cannot be planned (the panel shows the
 * problem instead).
 */
export function summarizePrintResult(
  pages: readonly PageSize[] | null | undefined,
  options: PrintLayoutOptions,
): PrintResultSummary | null {
  if (!pages || pages.length === 0) return null
  let faces: { width: number; height: number }[]
  try {
    faces = planSheets(pages, options).output
  } catch {
    return null
  }
  if (faces.length === 0) return null
  const faceSizes = faces.map((f) => ({ widthPt: f.width, heightPt: f.height }))
  const sheets = options.mode === 'booklet' ? Math.ceil(faces.length / 2) : faces.length
  return { source: sideOf(pages, pages.length), result: sideOf(faceSizes, sheets) }
}
