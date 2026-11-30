/** @vitest-environment jsdom */
import { act, createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createDefaultOptions,
  LABEL_PRESETS,
  type LabelSpec,
  type PageSize,
  type PrintLayoutOptions,
  type SavedPrintPreset,
} from '@genoffice/print-layout/plan'
import {
  ArrangedPreview,
  PrintLayoutPanel,
  PrintLayoutSchematic,
  printPresetStoreFor,
  usePrintLayoutOptions,
  type PrintPresetStore,
  type PrintLayoutCapabilities,
  type PrintLayoutPanelProps,
} from '../src/print-layout'

const A4: PageSize = { widthPt: 595.28, heightPt: 841.89 }
const pages = (n: number): PageSize[] => Array.from({ length: n }, () => ({ ...A4 }))

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const $ = <T extends Element = HTMLElement>(sel: string) => host.querySelector<T>(sel)
const $$ = <T extends Element = HTMLElement>(sel: string) => [...host.querySelectorAll<T>(sel)]

function setValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto =
    el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(
    new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
  )
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

type HarnessProps = Partial<Omit<PrintLayoutPanelProps, 'value' | 'onChange'>> & {
  initial?: PrintLayoutOptions
  spy?: (o: PrintLayoutOptions) => void
}

let latest: PrintLayoutOptions = createDefaultOptions()

function Harness(props: HarnessProps) {
  const { initial, spy, ...rest } = props
  const [value, setValue] = useState<PrintLayoutOptions>(initial ?? createDefaultOptions())
  latest = value
  return createElement(PrintLayoutPanel, {
    lang: 'en',
    pages: pages(8),
    capabilities: { showPaperAndFit: true },
    ...rest,
    value,
    onChange: (o: PrintLayoutOptions) => {
      spy?.(o)
      setValue(o)
    },
  })
}

function mount(props: HarnessProps = {}) {
  act(() => root.render(createElement(Harness, props)))
}

function rerender(props: HarnessProps) {
  act(() => root.render(createElement(Harness, props)))
}

function click(el: Element | null) {
  act(() => (el as HTMLElement).click())
}

describe('PrintLayoutPanel', () => {
  it('lets only one layout mode be chosen', () => {
    mount()
    const radios = $$<HTMLInputElement>('input[data-pl="mode"]')
    expect(radios.map((r) => r.value)).toEqual(['single', 'nup', 'booklet', 'poster', 'labels'])
    expect(new Set(radios.map((r) => r.name)).size).toBe(1)
    expect(radios.filter((r) => r.checked).map((r) => r.value)).toEqual(['single'])
    click(radios[2]!)
    expect(latest.mode).toBe('booklet')
    expect(
      $$<HTMLInputElement>('input[data-pl="mode"]')
        .filter((r) => r.checked)
        .map((r) => r.value),
    ).toEqual(['booklet'])
    click($$<HTMLInputElement>('input[data-pl="mode"]')[3]!)
    expect(latest.mode).toBe('poster')
    expect($$<HTMLInputElement>('input[data-pl="mode"]').filter((r) => r.checked).length).toBe(1)
  })

  it('shows the booklet hint only for booklets', () => {
    mount()
    expect($('[data-pl="booklet-hint"]')).toBeNull()
    click($$('input[data-pl="mode"]')[2]!)
    expect($('[data-pl="booklet-hint"]')?.textContent).toBe(
      'Print double-sided and flip on the short edge.',
    )
  })

  it('hides paper and fit when the editor has its own', () => {
    mount({ capabilities: { showPaperAndFit: false } })
    expect($('select[data-pl="paper"]')).toBeNull()
    expect($('input[data-pl="fit"]')).toBeNull()
    expect($('input[data-pl="grayscale"]')).not.toBeNull()
    expect($('select[data-pl="dpi"]')).not.toBeNull()
  })

  it('keeps shrink/fit disabled until a paper is chosen and resets scaling outside single mode', () => {
    mount()
    const scaling = () => $<HTMLSelectElement>('select[data-pl="scaling"]')!
    const opt = (v: string) =>
      [...scaling().options].find((o) => o.value === v) as HTMLOptionElement
    expect(opt('shrink').disabled).toBe(true)
    expect(opt('fit').disabled).toBe(true)
    expect(opt('custom').disabled).toBe(false)
    act(() => setValue($<HTMLSelectElement>('select[data-pl="paper"]')!, 'A4'))
    expect(latest.paper).toBe('A4')
    expect(opt('shrink').disabled).toBe(false)
    expect(opt('fit').disabled).toBe(false)
    act(() => setValue(scaling(), 'shrink'))
    expect(latest.scaling).toBe('shrink')
    expect(latest.fitToPaper).toBe(true)
    // another mode clears scaling back to actual
    click($$('input[data-pl="mode"]')[1]!)
    expect(latest.fitToPaper).toBe(false)
    expect(latest.scaling).toBe('actual')
    expect($('select[data-pl="scaling"]')).toBeNull()
    click($$('input[data-pl="mode"]')[0]!)
    act(() => setValue(scaling(), 'fit'))
    expect(latest.scaling).toBe('fit')
    // going back to document size clears fit/shrink back to actual
    act(() => setValue($<HTMLSelectElement>('select[data-pl="paper"]')!, 'source'))
    expect(latest.scaling).toBe('actual')
    expect(latest.fitToPaper).toBe(false)
    expect(opt('fit').disabled).toBe(true)
  })

  it('keeps one page per sheet and shows the editor reason while layouts are blocked', () => {
    const caps: PrintLayoutCapabilities = {
      showPaperAndFit: true,
      layoutBlockedReason: 'Handouts already place several slides on a page.',
    }
    const initial = createDefaultOptions()
    initial.mode = 'nup'
    mount({ capabilities: caps, initial })
    expect(latest.mode).toBe('single')
    expect($('[data-pl="blocked"]')?.textContent).toBe(caps.layoutBlockedReason)
    const radios = $$<HTMLInputElement>('input[data-pl="mode"]')
    expect(radios.filter((r) => !r.disabled).map((r) => r.value)).toEqual(['single'])
    // odd/even and the rest still work
    click($$<HTMLInputElement>('input[data-pl="sides"]')[1]!)
    expect(latest.sides).toBe('odd')
    expect(latest.mode).toBe('single')
  })

  it('shows the system window note only while an option is on', () => {
    mount()
    expect($('[data-pl="system-note"]')).toBeNull()
    click($('input[data-pl="grayscale"]'))
    expect($('[data-pl="system-note"]')).not.toBeNull()
  })

  it('shows the reason a choice cannot print', () => {
    mount()
    click($$('input[data-pl="mode"]')[3]!)
    act(() => setValue($<HTMLInputElement>('input[data-pl="poster-cols"]')!, '1'))
    act(() => setValue($<HTMLInputElement>('input[data-pl="poster-rows"]')!, '1'))
    expect($('[data-pl="issue"]')?.textContent).toBe('A poster needs more than one sheet.')
  })

  it('lists label presets by cell count and size', () => {
    mount()
    click($$('input[data-pl="mode"]')[4]!)
    const options = $$<HTMLOptionElement>('select[data-pl="label-spec"] option')
    expect(options[0]!.value).toBe(LABEL_PRESETS[0]!.id)
    expect(options[0]!.selected).toBe(true)
    expect(options[0]!.textContent).toBe('21 labels (3 × 7) · 63.5 × 38.1 mm')
    expect(options.at(-1)!.value).toBe('custom')
  })

  it('loads the remembered custom spec, validates it live and saves it', async () => {
    const remembered: LabelSpec = {
      paper: 'A4',
      cols: 2,
      rows: 5,
      cellWidthMm: 90,
      cellHeightMm: 50,
      topMarginMm: 10,
      leftMarginMm: 10,
      hPitchMm: 95,
      vPitchMm: 55,
    }
    const load = vi.fn(async () => remembered)
    const save = vi.fn(async () => {})
    mount({ labelSpecStore: { load, save } })
    click($$('input[data-pl="mode"]')[4]!)
    act(() => setValue($<HTMLSelectElement>('select[data-pl="label-spec"]')!, 'custom'))
    await flush()
    expect(load).toHaveBeenCalledTimes(1)
    expect($<HTMLInputElement>('input[data-pl="label-cols"]')!.value).toBe('2')
    expect(latest.labels.spec).toEqual({ kind: 'custom', spec: remembered })
    expect($('[data-pl="issue"]')).toBeNull()

    // off the paper: 3 columns of 95 mm pitch from 10 mm needs 290 mm on 210 mm A4
    const cols = $<HTMLInputElement>('input[data-pl="label-cols"]')!
    act(() => setValue(cols, '3'))
    expect($('[data-pl="issue"]')?.textContent).toBe(
      'The labels run off the paper. Reduce the margins, label size or pitch.',
    )
    expect($<HTMLInputElement>('input[data-pl="label-cols"]')!.getAttribute('aria-invalid')).toBe(
      'true',
    )
    act(() => cols.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(save).not.toHaveBeenCalled()

    // pitch below the cell
    act(() => setValue(cols, '2'))
    act(() => setValue($<HTMLInputElement>('input[data-pl="label-h-pitch"]')!, '80'))
    expect($('[data-pl="issue"]')?.textContent).toBe(
      'The pitch cannot be smaller than the label width or height.',
    )

    act(() => setValue($<HTMLInputElement>('input[data-pl="label-h-pitch"]')!, '92'))
    expect($('[data-pl="issue"]')).toBeNull()
    act(() =>
      $('input[data-pl="label-h-pitch"]')!.dispatchEvent(
        new FocusEvent('focusout', { bubbles: true }),
      ),
    )
    await flush()
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith({ ...remembered, hPitchMm: 92 })
    // the same spec is not saved twice
    act(() =>
      $('input[data-pl="label-h-pitch"]')!.dispatchEvent(
        new FocusEvent('focusout', { bubbles: true }),
      ),
    )
    await flush()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('starts custom entry from the first preset when nothing is remembered', async () => {
    mount({ labelSpecStore: { load: async () => null, save: async () => {} } })
    click($$('input[data-pl="mode"]')[4]!)
    act(() => setValue($<HTMLSelectElement>('select[data-pl="label-spec"]')!, 'custom'))
    await flush()
    expect($<HTMLInputElement>('input[data-pl="label-cols"]')!.value).toBe(
      String(LABEL_PRESETS[0]!.cols),
    )
    expect(latest.labels.spec.kind).toBe('custom')
  })

  it('limits the repeat page to the job and start cell to the sheet', () => {
    mount({ pages: pages(3) })
    click($$('input[data-pl="mode"]')[4]!)
    click($$<HTMLInputElement>('input[data-pl="label-fill"]').find((r) => r.value === 'repeat')!)
    expect($<HTMLInputElement>('input[data-pl="label-repeat"]')!.max).toBe('3')
    expect($<HTMLInputElement>('input[data-pl="label-start"]')!.max).toBe('21')
    act(() => setValue($<HTMLInputElement>('input[data-pl="label-repeat"]')!, '5'))
    expect($('[data-pl="issue"]')?.textContent).toBe('The page to repeat can be from 1 to 3.')
  })

  it('omits duplicate bottom save and preview buttons and exposes watermark & header/footer sections', () => {
    mount()
    expect($('button[data-pl="save-pdf"]')).toBeNull()
    expect($('button[data-pl="preview"]')).toBeNull()
    click($('input[data-pl="reverse"]'))
    expect($('button[data-pl="save-pdf"]')).toBeNull()
    expect($('button[data-pl="preview"]')).toBeNull()
    // Watermark text toggles active state
    click($$<HTMLInputElement>('input[data-pl="wm-kind"]').find((r) => r.value === 'text')!)
    act(() => setValue($<HTMLInputElement>('input[data-pl="wm-text"]')!, 'DRAFT'))
    expect(latest.watermark.kind).toBe('text')
    expect(latest.watermark.text).toBe('DRAFT')
    // Header/Footer enable checkbox
    click($('input[data-pl="hf-enable"]'))
    expect(latest.headerFooter.enabled).toBe(true)
    // Orientation override
    act(() => setValue($<HTMLSelectElement>('select[data-pl="orientation"]')!, 'landscape'))
    expect(latest.orientation).toBe('landscape')
  })
})

describe('PrintPresetCards in the panel', () => {
  const cardIds = () => $$('button[data-pl="preset"]').map((b) => b.dataset.preset)
  const chosen = () =>
    $$('button[data-pl="preset"]')
      .filter((b) => b.getAttribute('aria-checked') === 'true')
      .map((b) => b.dataset.preset)
  const card = (id: string) => $<HTMLButtonElement>(`button[data-preset="${id}"]`)
  const advanced = () => $<HTMLDetailsElement>('details[data-pl="advanced"]')!

  it('opens on the normal card with four primary cards and folded advanced settings', () => {
    mount()
    expect(cardIds()).toEqual(['normal', 'nup2', 'enlarge-a3', 'booklet'])
    expect(chosen()).toEqual(['normal'])
    expect(advanced().open).toBe(false)
    expect($('[role="radiogroup"]')).not.toBeNull()
    expect(card('normal')!.tabIndex).toBe(0)
    expect(card('nup2')!.tabIndex).toBe(-1)
  })

  it('shows the other cards behind more', () => {
    mount()
    click($('button[data-pl="presets-more"]'))
    expect(cardIds()).toEqual([
      'normal',
      'nup2',
      'enlarge-a3',
      'booklet',
      'fit-a4',
      'nup4',
      'poster',
      'labels',
      'save-paper',
    ])
    expect($('button[data-pl="presets-more"]')?.textContent).toBe('Less')
  })

  it('applies a card from the defaults and follows edits in the advanced settings', () => {
    mount()
    click(card('nup2'))
    expect(latest.mode).toBe('nup')
    expect(latest.nup.count).toBe(2)
    expect(chosen()).toEqual(['nup2'])
    click($('input[data-pl="grayscale"]'))
    expect(chosen()).toEqual(['save-paper'])
    expect($('[data-pl="preset-notice-grayscale-raster"]')).not.toBeNull()
    click($('input[data-pl="reverse"]'))
    expect($('[data-pl="preset-adjusted"]')?.textContent).toBe('Adjusted')
    click(card('normal'))
    expect(latest).toEqual(createDefaultOptions())
    expect($('[data-pl="system-note"]')).toBeNull()
  })

  it('keeps the advanced settings open while no card matches', () => {
    mount()
    click(card('nup2'))
    setValue($<HTMLSelectElement>('select[data-pl="nup-count"]')!, '6')
    expect(chosen()).toEqual([])
    expect($('[data-pl="preset-custom"]')).not.toBeNull()
    expect(advanced().open).toBe(true)
  })

  it('shows the options a card needs in the settings box without opening the advanced part', () => {
    mount()
    click($('button[data-pl="presets-more"]'))
    click(card('labels'))
    expect(latest.mode).toBe('labels')
    expect($('[data-pl="settings"] select[data-pl="label-spec"]')).not.toBeNull()
    expect(advanced().open).toBe(false)
  })

  it('shows the booklet duplex notice with the booklet card', () => {
    mount()
    click(card('booklet'))
    expect($('[data-pl="preset-notice-booklet-duplex"]')?.textContent).toBe(
      'Print double-sided and flip on the short edge.',
    )
  })

  it('moves between cards with the arrow keys', () => {
    mount()
    act(() => {
      card('normal')!.focus()
      card('normal')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      )
    })
    expect(latest.mode).toBe('nup')
    expect(document.activeElement).toBe(card('nup2'))
  })

  it('hides paper cards where the editor owns paper and fit', () => {
    mount({ capabilities: { showPaperAndFit: false } })
    click($('button[data-pl="presets-more"]'))
    expect(cardIds()).not.toContain('enlarge-a3')
    expect(cardIds()).not.toContain('fit-a4')
  })

  it('leaves only the normal card usable while layouts are blocked', () => {
    mount({ capabilities: { showPaperAndFit: true, layoutBlockedReason: 'Handouts' } })
    const enabled = $$<HTMLButtonElement>('button[data-pl="preset"]')
      .filter((b) => !b.disabled)
      .map((b) => b.dataset.preset)
    expect(enabled).toEqual(['normal'])
    expect($('[data-pl="blocked"]')?.textContent).toBe('Handouts')
  })

  it('keeps the document title and date the editor supplies', () => {
    const initial = createDefaultOptions()
    initial.headerFooter = {
      ...initial.headerFooter,
      documentTitle: 'Report',
      dateText: '2026-11-30',
    }
    mount({ initial })
    click(card('booklet'))
    expect(latest.headerFooter.documentTitle).toBe('Report')
    expect(latest.headerFooter.dateText).toBe('2026-11-30')
  })
})

describe('smart print layout: result, settings and presets', () => {
  const memoryStore = (initial: SavedPrintPreset[] = []) => {
    let list = initial
    const store: PrintPresetStore = {
      load: vi.fn(async () => list),
      save: vi.fn(async (next: SavedPrintPreset[]) => {
        list = next
        return next
      }),
    }
    return { store, saved: () => list }
  }
  const select = () => $<HTMLSelectElement>('select[data-pl="preset-select"]')!

  it('asks how to print and names the chosen card', () => {
    mount()
    expect($('[data-pl="presets"] legend')?.textContent).toBe('How do you want to print?')
    expect($('[data-pl="preset-chosen"]')?.textContent).toBe('Chosen: Normal print')
    click($('button[data-preset="booklet"]'))
    expect($('[data-pl="preset-chosen"]')?.textContent).toBe('Chosen: Booklet')
  })

  it('shows the expected result line and the card tagline', () => {
    mount({ pages: pages(2) })
    click($('button[data-preset="nup2"]'))
    expect($('[data-pl="result-line"]')?.textContent).toBe('A4 pages: 2 → A4 sheets: 1')
    click($('button[data-preset="enlarge-a3"]'))
    expect($('[data-pl="result-line"]')?.textContent).toBe('A4 pages: 2 → A3 sheets: 2')
    expect($('[data-pl="result"]')?.textContent).toContain(
      'Makes small text and tables easier to read.',
    )
  })

  it('puts the paper and the chosen layout options in the settings box', () => {
    mount()
    const settings = $('[data-pl="settings"]')!
    expect(settings.querySelector('select[data-pl="paper"]')).not.toBeNull()
    click($('button[data-preset="nup2"]'))
    expect(settings.querySelector('select[data-pl="nup-count"]')).not.toBeNull()
    expect(settings.querySelector('details[data-pl="advanced"]')).not.toBeNull()
    expect(
      $('details[data-pl="advanced"] select[data-pl="nup-count"]'),
      'mode options stay out of the folded part',
    ).toBeNull()
  })

  it('lists built-in presets and applies one', () => {
    mount()
    const values = [...select().options].map((o) => o.value)
    expect(values).toContain('quick:a4-split-4')
    act(() => setValue(select(), 'quick:a4-split-4'))
    expect(latest.mode).toBe('poster')
    expect(latest.poster).toMatchObject({ cols: 2, rows: 2 })
    expect(latest.paper).toBe('A4')
    expect(select().value).toBe('quick:a4-split-4')
    click($('input[data-pl="reverse"]'))
    expect(select().value).toBe('')
  })

  it('hides save and delete without a store and the built-in list where the editor owns paper', () => {
    mount({ capabilities: { showPaperAndFit: false } })
    expect($('[data-pl="preset-bar"]')).toBeNull()
    rerender({ capabilities: { showPaperAndFit: true } })
    expect($('[data-pl="preset-save"]')).toBeNull()
  })

  it('saves the current settings under a name, applies and deletes it', async () => {
    const { store, saved } = memoryStore()
    mount({ presetStore: store })
    await flush()
    click($('button[data-preset="booklet"]'))
    click($('[data-pl="preset-save"]'))
    const name = $<HTMLInputElement>('input[data-pl="preset-name"]')!
    expect($('[data-pl="preset-name-ok"]')).toHaveProperty('disabled', true)
    act(() => setValue(name, '  Handouts  '))
    await act(async () => {
      $<HTMLFormElement>('[data-pl="preset-name-form"]')!.requestSubmit()
    })
    await flush()
    expect(saved().map((p) => [p.name, p.options.mode])).toEqual([['Handouts', 'booklet']])
    expect(select().value).toBe('user:Handouts')

    click($('button[data-preset="normal"]'))
    expect(select().value).toBe('')
    act(() => setValue(select(), 'user:Handouts'))
    expect(latest.mode).toBe('booklet')

    await act(async () => click($('[data-pl="preset-delete"]')))
    await flush()
    expect(saved()).toEqual([])
    expect([...select().options].some((o) => o.value === 'user:Handouts')).toBe(false)
  })

  it('loads saved presets and warns before replacing one of the same name', async () => {
    const { store } = memoryStore([{ name: 'Mine', options: createDefaultOptions() }])
    mount({ presetStore: store })
    await flush()
    expect([...select().options].map((o) => o.value)).toContain('user:Mine')
    click($('[data-pl="preset-save"]'))
    act(() => setValue($<HTMLInputElement>('input[data-pl="preset-name"]')!, 'Mine'))
    expect($('[data-pl="preset-overwrite"]')).not.toBeNull()
    click($('[data-pl="preset-name-cancel"]'))
    expect($('input[data-pl="preset-name"]')).toBeNull()
  })

  it('says so when saving fails', async () => {
    const store: PrintPresetStore = { load: async () => [], save: async () => null }
    mount({ presetStore: store })
    await flush()
    click($('[data-pl="preset-save"]'))
    act(() => setValue($<HTMLInputElement>('input[data-pl="preset-name"]')!, 'X'))
    await act(async () => {
      $<HTMLFormElement>('[data-pl="preset-name-form"]')!.requestSubmit()
    })
    await flush()
    expect($('[data-pl="preset-failed"]')).not.toBeNull()
  })
})

describe('printPresetStoreFor', () => {
  it('wraps a bridge once and reads failures as null', async () => {
    const bridge = {
      getPrintPresets: async () => [],
      setPrintPresets: async () => ({ ok: false as const }),
    }
    const a = printPresetStoreFor(bridge)
    expect(printPresetStoreFor(bridge)).toBe(a)
    expect(await a!.save([])).toBeNull()
    expect(printPresetStoreFor({})).toBeUndefined()
    expect(printPresetStoreFor(undefined)).toBeUndefined()
  })
})

describe('usePrintLayoutOptions', () => {
  function Dialog({ open }: { open: boolean }) {
    const [value, setValue] = usePrintLayoutOptions(open)
    latest = value
    if (!open) return null
    return createElement(PrintLayoutPanel, {
      lang: 'en',
      pages: pages(4),
      capabilities: { showPaperAndFit: true },
      value,
      onChange: setValue,
    })
  }

  it('starts from the defaults every time the dialog opens', () => {
    act(() => root.render(createElement(Dialog, { open: true })))
    click($$('input[data-pl="mode"]')[2]!)
    click($('input[data-pl="grayscale"]'))
    expect(latest.mode).toBe('booklet')
    act(() => root.render(createElement(Dialog, { open: false })))
    act(() => root.render(createElement(Dialog, { open: true })))
    expect(latest).toEqual(createDefaultOptions())
    expect($$<HTMLInputElement>('input[data-pl="mode"]').find((r) => r.checked)?.value).toBe(
      'single',
    )
  })
})

describe('PrintLayoutSchematic', () => {
  function render(options: PrintLayoutOptions, n = 8) {
    act(() =>
      root.render(createElement(PrintLayoutSchematic, { lang: 'en', pages: pages(n), options })),
    )
  }

  it('numbers booklet pages with front and back captions', () => {
    const o = createDefaultOptions()
    o.mode = 'booklet'
    render(o)
    const faces = $$('[data-pl-face]')
    expect(
      faces.map((f) => [...f.querySelectorAll('[data-pl-page]')].map((c) => c.textContent)),
    ).toEqual([
      ['8', '1'],
      ['2', '7'],
      ['6', '3'],
      ['4', '5'],
    ])
    expect(faces.map((f) => f.querySelector('figcaption')?.textContent)).toEqual([
      'Sheet 1, front',
      'Sheet 1, back',
      'Sheet 2, front',
      'Sheet 2, back',
    ])
  })

  it('marks faces the odd/even filter drops and counts the rest', () => {
    const o = createDefaultOptions()
    o.sides = 'even'
    render(o, 6)
    const faces = $$('[data-pl-face]')
    expect(faces.map((f) => f.getAttribute('data-excluded'))).toEqual([
      'true',
      'false',
      'true',
      'false',
    ])
    expect(faces[0]!.textContent).toContain('Not printed')
    expect($('[data-pl="more-faces"]')?.textContent).toBe('+2 more')
  })

  it('marks the label start cell and the used cells before it', () => {
    const o = createDefaultOptions()
    o.mode = 'labels'
    o.labels.startCell = 5
    render(o, 2)
    const face = $$('[data-pl-face]')[0]!
    expect(face.querySelectorAll('[data-pl-cell="skipped"]').length).toBe(4)
    expect(
      face.querySelector('[data-pl-cell="start"]')?.querySelector('[data-pl-page]')?.textContent,
    ).toBe('1')
  })

  it('names poster pieces', () => {
    const o = createDefaultOptions()
    o.mode = 'poster'
    render(o, 1)
    expect($$('[data-pl-face] figcaption').map((c) => c.textContent)).toEqual([
      'Page 1 · piece 1 of 4',
      'Page 1 · piece 2 of 4',
      'Page 1 · piece 3 of 4',
      'Page 1 · piece 4 of 4',
    ])
    expect($$('[data-pl-face] line').length).toBeGreaterThan(0)
  })

  it('shows the counting note while the pages are not known', () => {
    act(() =>
      root.render(
        createElement(PrintLayoutSchematic, {
          lang: 'en',
          pages: null,
          options: createDefaultOptions(),
        }),
      ),
    )
    expect(host.textContent).toContain('Counting pages…')
  })
})

describe('ArrangedPreview', () => {
  it('shows progress with cancel, then face images, and revokes them on unmount', () => {
    let next = 0
    const create = vi.fn(() => `blob:face-${++next}`)
    const revoke = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }))
    const onCancel = vi.fn()
    const onClose = vi.fn()
    act(() =>
      root.render(
        createElement(ArrangedPreview, {
          lang: 'en',
          state: { status: 'running', progress: { done: 2, total: 5 } },
          onCancel,
          onClose,
        }),
      ),
    )
    expect(host.textContent).toContain('2 of 5 pages')
    click($('button[data-pl="preview-cancel"]'))
    expect(onCancel).toHaveBeenCalled()

    const faces = [new Uint8Array([1]), new Uint8Array([2])]
    act(() =>
      root.render(
        createElement(ArrangedPreview, {
          lang: 'en',
          state: { status: 'done', faces },
          onCancel,
          onClose,
        }),
      ),
    )
    expect($$<HTMLImageElement>('img').map((i) => i.getAttribute('src'))).toEqual([
      'blob:face-1',
      'blob:face-2',
    ])
    act(() => root.unmount())
    expect(revoke).toHaveBeenCalledWith('blob:face-1')
    expect(revoke).toHaveBeenCalledWith('blob:face-2')
    root = createRoot(host)
  })
})

describe('PrintLayoutPanel capability changes', () => {
  it('hides paper when the editor turns it off while open', () => {
    mount()
    rerender({ capabilities: { showPaperAndFit: false } })
    expect($('select[data-pl="paper"]')).toBeNull()
  })
})
