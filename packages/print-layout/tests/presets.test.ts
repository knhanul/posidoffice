import { describe, expect, it } from 'vitest'
import {
  applyPrintPreset,
  applyPrintQuickPreset,
  cleanPresetName,
  cleanSavedPresets,
  paperNameOf,
  presetOptionsForSaving,
  PRINT_QUICK_PRESET_IDS,
  SAVED_PRINT_PRESET_NAME_MAX,
  SAVED_PRINT_PRESETS_MAX,
  summarizePrintResult,
  withSavedPreset,
  createDefaultOptions,
  isDefaultOptions,
  matchPrintPreset,
  PRINT_PRESET_IDS,
  PRINT_PRESETS,
  printPresetsFor,
  validateOptions,
  type PrintLayoutOptions,
} from '../src/plan'

function edit(o: PrintLayoutOptions, patch: (o: PrintLayoutOptions) => void): PrintLayoutOptions {
  const copy = structuredClone(o)
  patch(copy)
  return copy
}

describe('smart print presets', () => {
  it('lists every id once, four primary cards first', () => {
    expect(PRINT_PRESETS.map((p) => p.id)).toEqual([...PRINT_PRESET_IDS])
    const groups = PRINT_PRESETS.map((p) => p.group)
    expect(groups.filter((g) => g === 'primary')).toHaveLength(4)
    expect(groups.slice(0, 4).every((g) => g === 'primary')).toBe(true)
  })

  it('keeps product and company names out of preset ids', () => {
    for (const id of PRINT_PRESET_IDS) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it.each(PRINT_PRESET_IDS)('%s passes validation unchanged', (id) => {
    const o = applyPrintPreset(id)
    const r = validateOptions(o, 8)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.options).toEqual(o)
  })

  it('normal equals the defaults and keeps the current print route', () => {
    expect(applyPrintPreset('normal')).toEqual(createDefaultOptions())
    expect(isDefaultOptions(applyPrintPreset('normal'))).toBe(true)
  })

  it('only normal keeps the current print route', () => {
    for (const id of PRINT_PRESET_IDS) {
      expect(isDefaultOptions(applyPrintPreset(id))).toBe(id === 'normal')
    }
  })

  it.each(PRINT_PRESET_IDS)('%s matches itself, not adjusted', (id) => {
    expect(matchPrintPreset(applyPrintPreset(id))).toEqual({ id, adjusted: false })
  })

  it('does not share state between applications', () => {
    const a = applyPrintPreset('nup4')
    a.nup.count = 9
    expect(applyPrintPreset('nup4').nup.count).toBe(4)
    expect(createDefaultOptions().nup.count).toBe(2)
  })

  it('prefers the more specific preset when several match', () => {
    const o = edit(applyPrintPreset('nup2'), (x) => {
      x.grayscale = true
    })
    expect(matchPrintPreset(o)).toEqual({ id: 'save-paper', adjusted: false })
    const off = edit(applyPrintPreset('save-paper'), (x) => {
      x.grayscale = false
    })
    expect(matchPrintPreset(off)).toEqual({ id: 'nup2', adjusted: false })
  })

  it('marks a card adjusted when a route value it does not define changes', () => {
    const cases: Array<(x: PrintLayoutOptions) => void> = [
      (x) => {
        x.sides = 'odd'
      },
      (x) => {
        x.reverse = true
      },
      (x) => {
        x.orientation = 'landscape'
      },
      (x) => {
        x.dpi = 300
      },
      (x) => {
        x.watermark.kind = 'text'
        x.watermark.text = 'DRAFT'
      },
      (x) => {
        x.headerFooter.enabled = true
      },
    ]
    for (const c of cases) {
      expect(matchPrintPreset(edit(applyPrintPreset('booklet'), c))).toEqual({
        id: 'booklet',
        adjusted: true,
      })
    }
  })

  it('does not count the paper as an adjustment', () => {
    const o = edit(applyPrintPreset('poster'), (x) => {
      x.paper = 'A4'
    })
    expect(matchPrintPreset(o)).toEqual({ id: 'poster', adjusted: false })
  })

  it('does not count values the card itself defines as adjustments', () => {
    expect(matchPrintPreset(applyPrintPreset('enlarge-a3')).adjusted).toBe(false)
    expect(matchPrintPreset(applyPrintPreset('save-paper')).adjusted).toBe(false)
  })

  it('ignores sub-options of the chosen mode', () => {
    const poster = edit(applyPrintPreset('poster'), (x) => {
      x.poster.cols = 3
      x.poster.rows = 3
    })
    expect(matchPrintPreset(poster)).toEqual({ id: 'poster', adjusted: false })
    const nup4 = edit(applyPrintPreset('nup4'), (x) => {
      x.nup.border = false
    })
    expect(matchPrintPreset(nup4)).toEqual({ id: 'nup4', adjusted: false })
  })

  it('falls back to custom when no card matches', () => {
    const nup6 = edit(applyPrintPreset('nup2'), (x) => {
      x.nup.count = 6
    })
    expect(matchPrintPreset(nup6)).toEqual({ id: 'custom', adjusted: false })
    const shrinkA3 = edit(applyPrintPreset('enlarge-a3'), (x) => {
      x.scaling = 'shrink'
      x.fitToPaper = true
    })
    expect(matchPrintPreset(shrinkA3)).toEqual({ id: 'custom', adjusted: false })
    const grayOnly = edit(createDefaultOptions(), (x) => {
      x.grayscale = true
    })
    expect(matchPrintPreset(grayOnly)).toEqual({ id: 'custom', adjusted: false })
  })

  it('shows every card where the editor has paper and fit fields', () => {
    const all = printPresetsFor({ showPaperAndFit: true })
    expect(all.map((e) => e.preset.id)).toEqual([...PRINT_PRESET_IDS])
    expect(all.every((e) => e.enabled)).toBe(true)
  })

  it('hides cards that pick paper or scaling where the editor owns those fields', () => {
    const ids = printPresetsFor({ showPaperAndFit: false }).map((e) => e.preset.id)
    expect(ids).not.toContain('enlarge-a3')
    expect(ids).not.toContain('fit-a4')
    for (const id of ids) {
      const o = applyPrintPreset(id)
      expect(o.paper).toBe('source')
      expect(o.scaling).toBe('actual')
    }
  })

  it('leaves only normal enabled while layout modes are blocked', () => {
    const entries = printPresetsFor({ showPaperAndFit: true, layoutBlockedReason: 'handouts' })
    expect(entries.filter((e) => e.enabled).map((e) => e.preset.id)).toEqual(['normal'])
    expect(entries).toHaveLength(PRINT_PRESET_IDS.length)
  })

  it('carries section and notice hints', () => {
    const byId = new Map(PRINT_PRESETS.map((p) => [p.id, p]))
    expect(byId.get('poster')?.opensSection).toBe('poster')
    expect(byId.get('labels')?.opensSection).toBe('labels')
    expect(byId.get('save-paper')?.notice).toBe('grayscale-raster')
    expect(byId.get('booklet')?.notice).toBe('booklet-duplex')
  })
})

describe('preset dropdown', () => {
  it.each(PRINT_QUICK_PRESET_IDS)('%s passes validation unchanged and picks a paper', (id) => {
    const o = applyPrintQuickPreset(id)
    const r = validateOptions(o, 8)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.options).toEqual(o)
    expect(o.paper).not.toBe('source')
  })

  it('maps the A4 presets to the layouts they name', () => {
    expect(applyPrintQuickPreset('a4-split-2').poster).toMatchObject({ cols: 2, rows: 1 })
    expect(applyPrintQuickPreset('a4-split-4').poster).toMatchObject({ cols: 2, rows: 2 })
    expect(applyPrintQuickPreset('a4-nup-4').nup.count).toBe(4)
    expect(matchPrintPreset(applyPrintQuickPreset('a4-to-a3'))).toEqual({
      id: 'enlarge-a3',
      adjusted: false,
    })
  })

  it('cleans names', () => {
    expect(cleanPresetName('  my   preset ')).toBe('my preset')
    expect(cleanPresetName('   ')).toBeNull()
    expect(cleanPresetName(3)).toBeNull()
    expect(cleanPresetName('x'.repeat(100))).toHaveLength(SAVED_PRINT_PRESET_NAME_MAX)
  })

  it('drops per-document values and picture watermarks before saving', () => {
    const o = createDefaultOptions()
    o.labels.repeatPage = 5
    o.labels.startCell = 7
    o.headerFooter = { ...o.headerFooter, documentTitle: 'Report', dateText: 'today' }
    o.watermark = { ...o.watermark, kind: 'image', imageDataUrl: 'data:image/png;base64,AAAA' }
    const saved = presetOptionsForSaving(o)
    expect(saved.labels.repeatPage).toBe(1)
    expect(saved.labels.startCell).toBe(1)
    expect(saved.headerFooter.documentTitle).toBeUndefined()
    expect(saved.headerFooter.dateText).toBeUndefined()
    expect(saved.watermark.kind).toBe('none')
    expect(saved.watermark.imageDataUrl).toBeUndefined()
    expect(o.labels.repeatPage).toBe(5)
  })

  it('reads back only valid, named, unique entries', () => {
    const good = applyPrintPreset('booklet')
    const list = cleanSavedPresets([
      { name: 'Booklet', options: good },
      { name: 'Booklet', options: applyPrintPreset('nup2') },
      { name: '', options: good },
      { name: 'Bad', options: { mode: 'nope' } },
      'junk',
      { name: 'Two', options: applyPrintPreset('nup2') },
    ])
    expect(list.map((p) => p.name)).toEqual(['Booklet', 'Two'])
    expect(list[0]!.options.mode).toBe('booklet')
    expect(cleanSavedPresets('nope')).toEqual([])
  })

  it('keeps at most the allowed number of saved presets', () => {
    const many = Array.from({ length: SAVED_PRINT_PRESETS_MAX + 5 }, (_, i) => ({
      name: `p${i}`,
      options: createDefaultOptions(),
    }))
    expect(cleanSavedPresets(many)).toHaveLength(SAVED_PRINT_PRESETS_MAX)
  })

  it('replaces a preset of the same name and puts it last', () => {
    const a = { name: 'A', options: applyPrintPreset('nup2') }
    const b = { name: 'B', options: applyPrintPreset('booklet') }
    const next = withSavedPreset([a, b], { name: 'A', options: applyPrintPreset('poster') })
    expect(next.map((p) => p.name)).toEqual(['B', 'A'])
    expect(next[1]!.options.mode).toBe('poster')
  })
})

describe('expected result summary', () => {
  const MM = 72 / 25.4
  const A4 = { widthPt: 210 * MM, heightPt: 297 * MM }
  const A4L = { widthPt: 297 * MM, heightPt: 210 * MM }
  const pages = (n: number, size = A4) => Array.from({ length: n }, () => ({ ...size }))

  it('names papers either way round', () => {
    expect(paperNameOf(A4)).toBe('A4')
    expect(paperNameOf(A4L)).toBe('A4')
    expect(paperNameOf({ widthPt: 100, heightPt: 100 })).toBeNull()
  })

  it('counts pages in and sheets out', () => {
    expect(summarizePrintResult(pages(1), applyPrintPreset('enlarge-a3'))).toEqual({
      source: { paper: 'A4', mixed: false, count: 1 },
      result: { paper: 'A3', mixed: false, count: 1 },
    })
    expect(summarizePrintResult(pages(2), applyPrintQuickPreset('a4-nup-2'))?.result).toEqual({
      paper: 'A4',
      mixed: false,
      count: 1,
    })
    expect(summarizePrintResult(pages(1), applyPrintQuickPreset('a4-split-4'))?.result.count).toBe(
      4,
    )
  })

  it('counts a booklet in physical sheets', () => {
    // 5 pages fill 8 booklet pages: 4 faces, 2 sheets
    expect(summarizePrintResult(pages(5), applyPrintPreset('booklet'))?.result.count).toBe(2)
  })

  it('marks mixed sizes and waits for the pages', () => {
    const mixed = summarizePrintResult(
      [A4, { widthPt: 300, heightPt: 300 }],
      createDefaultOptions(),
    )
    expect(mixed?.source).toEqual({ paper: null, mixed: true, count: 2 })
    expect(summarizePrintResult(null, createDefaultOptions())).toBeNull()
    expect(summarizePrintResult([], createDefaultOptions())).toBeNull()
  })
})
