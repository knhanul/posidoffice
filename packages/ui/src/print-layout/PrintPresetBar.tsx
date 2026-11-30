// Preset dropdown of the smart print panel: built-in full option sets plus the
// user's saved ones, with save and delete. Saved presets live in one app-wide
// store the editor passes in (`print-presets.json` behind the preload bridge).
import { useEffect, useId, useRef, useState, type ReactElement } from 'react'
import type { Lang } from '@genoffice/i18n'
import {
  applyPrintQuickPreset,
  cleanPresetName,
  PRINT_QUICK_PRESETS,
  SAVED_PRINT_PRESET_NAME_MAX,
  withSavedPreset,
  type PrintLayoutOptions,
  type PrintQuickPresetId,
  type SavedPrintPreset,
} from '@genoffice/print-layout/plan'
import { printLayoutText, type PrintLayoutStringKey } from '../strings-print-layout'
import type { PrintLayoutCapabilities } from './model'
import { withEditorValues } from './PrintPresetCards'

/** Where the app keeps the saved presets (one list for every editor). */
export interface PrintPresetStore {
  load: () => Promise<SavedPrintPreset[]>
  /** stores the whole list; resolves to what was stored, or null when it failed */
  save: (presets: SavedPrintPreset[]) => Promise<SavedPrintPreset[] | null>
}

const QUICK_KEYS: Record<PrintQuickPresetId, PrintLayoutStringKey> = {
  'a4-normal': 'quickA4Normal',
  'a4-to-a3': 'quickA4ToA3',
  'a4-split-2': 'quickSplit2',
  'a4-split-4': 'quickSplit4',
  'a4-nup-2': 'quickNup2',
  'a4-nup-4': 'quickNup4',
}

const NONE = ''
const quickKey = (id: string) => `quick:${id}`
const userKey = (name: string) => `user:${name}`

export interface PrintPresetBarProps {
  lang: Lang
  value: PrintLayoutOptions
  capabilities: PrintLayoutCapabilities
  /** saved presets; without it only the built-in ones are listed and nothing is saved */
  store?: PrintPresetStore | undefined
  onApply: (options: PrintLayoutOptions) => void
  disabled?: boolean | undefined
}

export function PrintPresetBar(props: PrintPresetBarProps): ReactElement | null {
  const { lang, value, capabilities, store, onApply, disabled = false } = props
  const t = (key: PrintLayoutStringKey) => printLayoutText(lang, key)
  const id = useId()
  const [saved, setSaved] = useState<SavedPrintPreset[]>([])
  const [selected, setSelected] = useState(NONE)
  const [naming, setNaming] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // the options a dropdown choice produced; any other value shows the placeholder
  const applied = useRef<PrintLayoutOptions | null>(null)
  const nameRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!store) return
    let live = true
    store
      .load()
      .then((list) => {
        if (live) setSaved(list)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [store])

  useEffect(() => {
    if (naming !== null) nameRef.current?.focus()
  }, [naming])

  const quick = capabilities.showPaperAndFit && !capabilities.layoutBlockedReason
  if (!quick && !store) return null

  const shown = applied.current === value ? selected : NONE
  const shownUser = shown.startsWith('user:') ? shown.slice(5) : null

  const choose = (key: string) => {
    let next: PrintLayoutOptions | null = null
    if (key.startsWith('quick:')) {
      next = applyPrintQuickPreset(key.slice(6) as PrintQuickPresetId)
    } else if (key.startsWith('user:')) {
      next = saved.find((p) => p.name === key.slice(5))?.options ?? null
    }
    if (!next) return
    const options = withEditorValues(next, value, capabilities)
    applied.current = options
    setSelected(key)
    onApply(options)
  }

  const persist = async (list: SavedPrintPreset[]): Promise<SavedPrintPreset[] | null> => {
    if (!store) return null
    const stored = await store.save(list).catch(() => null)
    setFailed(!stored)
    if (stored) setSaved(stored)
    return stored
  }

  const confirmSave = async () => {
    const name = cleanPresetName(naming)
    if (!name) return
    setNaming(null)
    const stored = await persist(withSavedPreset(saved, { name, options: value }))
    if (stored) {
      applied.current = value
      setSelected(userKey(name))
    }
  }

  const remove = async () => {
    if (!shownUser) return
    const stored = await persist(saved.filter((p) => p.name !== shownUser))
    if (stored) setSelected(NONE)
  }

  return (
    <div className="gs-pl-preset-bar" data-pl="preset-bar">
      <div className="gs-pl-preset-bar-row">
        <label className="gs-pl-field-label" htmlFor={`${id}-select`}>
          {t('presetStoreLabel')}
        </label>
        <select
          id={`${id}-select`}
          data-pl="preset-select"
          value={shown}
          disabled={disabled}
          onChange={(e) => choose(e.target.value)}
        >
          <option value={NONE}>{t('presetStorePlaceholder')}</option>
          {quick && (
            <optgroup label={t('presetStoreBuiltin')}>
              {PRINT_QUICK_PRESETS.map((q) => (
                <option key={q.id} value={quickKey(q.id)}>
                  {t(QUICK_KEYS[q.id])}
                </option>
              ))}
            </optgroup>
          )}
          {saved.length > 0 && (
            <optgroup label={t('presetStoreMine')}>
              {saved.map((p) => (
                <option key={p.name} value={userKey(p.name)}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {store && (
          <>
            <button
              type="button"
              className="gs-pl-btn"
              data-pl="preset-save"
              disabled={disabled || naming !== null}
              onClick={() => setNaming(shownUser ?? '')}
            >
              {t('presetStoreSave')}
            </button>
            <button
              type="button"
              className="gs-pl-btn"
              data-pl="preset-delete"
              disabled={disabled || !shownUser}
              onClick={() => void remove()}
            >
              {t('presetStoreDelete')}
            </button>
          </>
        )}
      </div>
      {naming !== null && (
        <form
          className="gs-pl-preset-bar-row"
          data-pl="preset-name-form"
          onSubmit={(e) => {
            e.preventDefault()
            void confirmSave()
          }}
        >
          <input
            ref={nameRef}
            type="text"
            className="gs-pl-range-text"
            data-pl="preset-name"
            maxLength={SAVED_PRINT_PRESET_NAME_MAX}
            placeholder={t('presetStoreNamePlaceholder')}
            aria-label={t('presetStoreNamePlaceholder')}
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                setNaming(null)
              }
            }}
          />
          <button
            type="submit"
            className="gs-pl-btn"
            data-pl="preset-name-ok"
            disabled={!cleanPresetName(naming)}
          >
            {t('presetStoreSave')}
          </button>
          <button
            type="button"
            className="gs-pl-btn"
            data-pl="preset-name-cancel"
            onClick={() => setNaming(null)}
          >
            {t('presetStoreCancel')}
          </button>
        </form>
      )}
      {naming !== null && saved.some((p) => p.name === cleanPresetName(naming)) && (
        <p className="gs-pl-hint" data-pl="preset-overwrite">
          {t('presetStoreOverwrite')}
        </p>
      )}
      {failed && (
        <p className="gs-pl-issue" role="alert" data-pl="preset-failed">
          {t('presetStoreFailed')}
        </p>
      )}
    </div>
  )
}

/** The preload calls a saved-preset store needs (the shared print layout bridge has them). */
export interface PrintPresetBridge {
  getPrintPresets?: (() => Promise<SavedPrintPreset[]>) | undefined
  setPrintPresets?:
    | ((
        presets: SavedPrintPreset[],
      ) => Promise<{ ok: true; presets: SavedPrintPreset[] } | { ok: false }>)
    | undefined
}

const STORES = new WeakMap<object, PrintPresetStore>()

/**
 * The saved-preset store over an editor's print layout bridge, one per bridge
 * so the panel loads it once; undefined when the bridge has no preset calls.
 */
export function printPresetStoreFor(
  bridge: PrintPresetBridge | null | undefined,
): PrintPresetStore | undefined {
  if (!bridge || !bridge.getPrintPresets || !bridge.setPrintPresets) return undefined
  const cached = STORES.get(bridge)
  if (cached) return cached
  const get = bridge.getPrintPresets.bind(bridge)
  const set = bridge.setPrintPresets.bind(bridge)
  const store: PrintPresetStore = {
    load: () => get(),
    save: async (presets) => {
      const r = await set(presets)
      return r.ok ? r.presets : null
    },
  }
  STORES.set(bridge, store)
  return store
}
