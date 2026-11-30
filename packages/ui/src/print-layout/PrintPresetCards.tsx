// Smart print preset cards (docs/plans/smart-print.md): purpose-shaped cards
// over the shared layout options. The chosen card is derived from the options
// (matchPrintPreset), never stored, so edits in the advanced section move it.
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { Lang } from '@genoffice/i18n'
import {
  applyPrintPreset,
  matchPrintPreset,
  printPresetsFor,
  type PrintLayoutOptions,
  type PrintPreset,
  type PrintPresetId,
} from '@genoffice/print-layout/plan'
import { printLayoutText, type PrintLayoutStringKey } from '../strings-print-layout'
import { normalizePanelOptions, type PrintLayoutCapabilities } from './model'

export const PRESET_TITLE_KEYS: Record<PrintPresetId, PrintLayoutStringKey> = {
  normal: 'presetNormal',
  nup2: 'presetNup2',
  'enlarge-a3': 'presetEnlargeA3',
  booklet: 'presetBooklet',
  'fit-a4': 'presetFitA4',
  nup4: 'presetNup4',
  poster: 'presetPoster',
  labels: 'presetLabels',
  'save-paper': 'presetSavePaper',
}

const DESC_KEYS: Record<PrintPresetId, PrintLayoutStringKey> = {
  normal: 'presetNormalDesc',
  nup2: 'presetNup2Desc',
  'enlarge-a3': 'presetEnlargeA3Desc',
  booklet: 'presetBookletDesc',
  'fit-a4': 'presetFitA4Desc',
  nup4: 'presetNup4Desc',
  poster: 'presetPosterDesc',
  labels: 'presetLabelsDesc',
  'save-paper': 'presetSavePaperDesc',
}

export const PRESET_TAGLINE_KEYS: Record<PrintPresetId, PrintLayoutStringKey> = {
  normal: 'presetNormalTag',
  nup2: 'presetNup2Tag',
  'enlarge-a3': 'presetEnlargeA3Tag',
  booklet: 'presetBookletTag',
  'fit-a4': 'presetFitA4Tag',
  nup4: 'presetNup4Tag',
  poster: 'presetPosterTag',
  labels: 'presetLabelsTag',
  'save-paper': 'presetSavePaperTag',
}

const NOTICE_KEYS: Record<NonNullable<PrintPreset['notice']>, PrintLayoutStringKey> = {
  'grayscale-raster': 'presetNoticeGrayscale',
  'booklet-duplex': 'bookletHint',
}

/**
 * Options for a picked card: the preset over fresh defaults, keeping the
 * values the editor itself supplies (document title and date for
 * header/footer slots), then held to the editor's capabilities.
 */
export function pickPrintPreset(
  id: PrintPresetId,
  current: PrintLayoutOptions,
  capabilities: PrintLayoutCapabilities,
): PrintLayoutOptions {
  return withEditorValues(applyPrintPreset(id), current, capabilities)
}

/**
 * A whole option set replacing the current one (a card or a dropdown preset),
 * keeping what the editor supplies (header/footer document title and date) and
 * held to the editor's capabilities.
 */
export function withEditorValues(
  next: PrintLayoutOptions,
  current: PrintLayoutOptions,
  capabilities: PrintLayoutCapabilities,
): PrintLayoutOptions {
  return normalizePanelOptions(
    {
      ...next,
      headerFooter: {
        ...next.headerFooter,
        documentTitle: current.headerFooter.documentTitle,
        dateText: current.headerFooter.dateText,
      },
    },
    capabilities,
  )
}

// Small single-color pictures of the printed result; stroke follows currentColor.
const R = (x: number, y: number, w: number, h: number, fill = false) => (
  <rect
    x={x}
    y={y}
    width={w}
    height={h}
    rx={1}
    fill={fill ? 'currentColor' : 'none'}
    fillOpacity={fill ? 0.25 : undefined}
  />
)

const ICONS: Record<PrintPresetId, ReactNode> = {
  normal: <>{R(8, 4, 16, 24)}</>,
  nup2: (
    <>
      {R(4, 8, 24, 16)}
      {R(6, 10, 9, 12, true)}
      {R(17, 10, 9, 12, true)}
    </>
  ),
  'enlarge-a3': (
    <>
      {R(4, 2, 22, 28)}
      {R(7, 6, 10, 14, true)}
      <path d="M19 22 L24 27 M24 22 L24 27 L19 27" />
    </>
  ),
  booklet: (
    <>
      <path d="M16 8 L16 26 M16 8 Q10 5 4 7 L4 25 Q10 23 16 26 Q22 23 28 25 L28 7 Q22 5 16 8" />
    </>
  ),
  'fit-a4': (
    <>
      {R(8, 4, 16, 24)}
      {R(10, 8, 12, 16, true)}
    </>
  ),
  nup4: (
    <>
      {R(8, 4, 16, 24)}
      {R(10, 6, 5, 9, true)}
      {R(17, 6, 5, 9, true)}
      {R(10, 17, 5, 9, true)}
      {R(17, 17, 5, 9, true)}
    </>
  ),
  poster: (
    <>
      {R(3, 3, 12, 12)}
      {R(17, 3, 12, 12)}
      {R(3, 17, 12, 12)}
      {R(17, 17, 12, 12)}
      {R(9, 9, 14, 14, true)}
    </>
  ),
  labels: (
    <>
      {R(8, 4, 16, 24)}
      {R(10, 6, 5, 4, true)}
      {R(17, 6, 5, 4, true)}
      {R(10, 12, 5, 4, true)}
      {R(17, 12, 5, 4, true)}
      {R(10, 18, 5, 4, true)}
      {R(17, 18, 5, 4, true)}
    </>
  ),
  'save-paper': (
    <>
      {R(4, 8, 24, 16)}
      {R(6, 10, 9, 12)}
      {R(17, 10, 9, 12)}
      <circle cx={24} cy={7} r={3} fill="currentColor" fillOpacity={0.5} />
    </>
  ),
}

export function PresetIcon(props: { id: PrintPresetId }): ReactElement {
  return (
    <svg
      className="gs-pl-preset-icon"
      viewBox="0 0 32 32"
      width={28}
      height={28}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {ICONS[props.id]}
    </svg>
  )
}

export interface PrintPresetCardsProps {
  lang: Lang
  value: PrintLayoutOptions
  capabilities: PrintLayoutCapabilities
  /** receives the full option set of the picked card */
  onPick: (options: PrintLayoutOptions, preset: PrintPreset) => void
  disabled?: boolean | undefined
}

/**
 * Purpose cards: four primary cards in a 2x2 grid, the rest behind "more".
 * A radio group: arrow keys move between enabled cards.
 */
export function PrintPresetCards(props: PrintPresetCardsProps): ReactElement {
  const { lang, value, capabilities, onPick, disabled = false } = props
  const t = (key: PrintLayoutStringKey, params?: Record<string, string | number>) =>
    printLayoutText(lang, key, params)
  const entries = printPresetsFor(capabilities)
  const match = matchPrintPreset(value)
  const matchedEntry = entries.find((e) => e.preset.id === match.id)
  const [moreOpen, setMoreOpen] = useState(() => matchedEntry?.preset.group === 'more')
  const showMore = moreOpen || matchedEntry?.preset.group === 'more'
  const visible = entries.filter((e) => showMore || e.preset.group === 'primary')
  const hasMore = entries.some((e) => e.preset.group === 'more')
  const buttons = useRef(new Map<PrintPresetId, HTMLButtonElement>())
  const labelId = useId()

  const pick = (preset: PrintPreset) => {
    if (disabled) return
    onPick(pickPrintPreset(preset.id, value, capabilities), preset)
  }

  // Roving focus: the chosen card (or the first one) takes Tab.
  const focusId: PrintPresetId =
    visible.find((e) => e.preset.id === match.id && e.enabled)?.preset.id ??
    visible.find((e) => e.enabled)?.preset.id ??
    'normal'

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, id: PrintPresetId) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0
    if (!step) return
    e.preventDefault()
    const enabled = visible.filter((v) => v.enabled)
    const at = enabled.findIndex((v) => v.preset.id === id)
    const next = enabled[(at + step + enabled.length) % enabled.length]
    if (!next) return
    buttons.current.get(next.preset.id)?.focus()
    pick(next.preset)
  }

  const notice = matchedEntry?.preset.notice

  const chosenName = match.id === 'custom' ? t('presetCustomName') : t(PRESET_TITLE_KEYS[match.id])

  return (
    <fieldset className="gs-pl-box gs-pl-presets" data-pl="presets">
      <legend className="gs-pl-box-title" id={labelId}>
        {t('presetsLabel')}
      </legend>
      <p className="gs-pl-hint">{t('presetsIntro')}</p>
      <div className="gs-pl-preset-grid" role="radiogroup" aria-labelledby={labelId}>
        {visible.map(({ preset, enabled }) => {
          const chosen = match.id === preset.id
          return (
            <button
              key={preset.id}
              ref={(el) => {
                if (el) buttons.current.set(preset.id, el)
                else buttons.current.delete(preset.id)
              }}
              type="button"
              role="radio"
              aria-checked={chosen}
              className={`gs-pl-preset${chosen ? ' is-chosen' : ''}`}
              data-pl="preset"
              data-preset={preset.id}
              disabled={disabled || !enabled}
              tabIndex={preset.id === focusId ? 0 : -1}
              title={t(DESC_KEYS[preset.id])}
              onClick={() => pick(preset)}
              onKeyDown={(e) => onKeyDown(e, preset.id)}
            >
              <PresetIcon id={preset.id} />
              <span className="gs-pl-preset-text">
                <span className="gs-pl-preset-title">{t(PRESET_TITLE_KEYS[preset.id])}</span>
                <span className="gs-pl-preset-desc">{t(DESC_KEYS[preset.id])}</span>
              </span>
            </button>
          )
        })}
      </div>
      {hasMore && matchedEntry?.preset.group !== 'more' && (
        <button
          type="button"
          className="gs-pl-preset-more"
          data-pl="presets-more"
          aria-expanded={moreOpen}
          disabled={disabled}
          onClick={() => setMoreOpen((o) => !o)}
        >
          {t(moreOpen ? 'presetsLess' : 'presetsMore')}
        </button>
      )}
      <p className="gs-pl-hint gs-pl-preset-chosen" data-pl="preset-chosen" aria-live="polite">
        {t('presetChosen', { name: chosenName })}
        {match.adjusted && (
          <span className="gs-pl-badge" data-pl="preset-adjusted">
            {t('presetAdjusted')}
          </span>
        )}
      </p>
      {match.id === 'custom' && (
        <p className="gs-pl-hint" data-pl="preset-custom">
          {t('presetCustom')}
        </p>
      )}
      {notice && (
        <p className="gs-pl-hint" data-pl={`preset-notice-${notice}`}>
          {t(NOTICE_KEYS[notice])}
        </p>
      )}
    </fieldset>
  )
}
