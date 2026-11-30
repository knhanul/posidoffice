// "Expected result" box of the smart print panel: a small picture of what goes
// in and what comes out, the paper and count line, and the card's tagline.
import type { ReactElement, ReactNode } from 'react'
import type { Lang } from '@genoffice/i18n'
import {
  matchPrintPreset,
  summarizePrintResult,
  type PageSize,
  type PrintLayoutOptions,
  type PrintResultSide,
} from '@genoffice/print-layout/plan'
import { printLayoutText, type PrintLayoutStringKey } from '../strings-print-layout'
import { PRESET_TAGLINE_KEYS, PresetIcon } from './PrintPresetCards'

function SourcePicture(props: { many: boolean }): ReactElement {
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
      aria-hidden="true"
    >
      {props.many && <rect x={11} y={2} width={16} height={24} rx={1} />}
      <rect
        x={props.many ? 6 : 8}
        y={props.many ? 6 : 4}
        width={16}
        height={24}
        rx={1}
        fill="var(--surface)"
      />
    </svg>
  )
}

export interface PrintResultSummaryProps {
  lang: Lang
  value: PrintLayoutOptions
  /** the job's pages; null while the editor is still counting them */
  pages: readonly PageSize[] | null | undefined
  /** why these options cannot print this job, already in words; shown instead of the line */
  problemText?: string | null | undefined
}

export function PrintResultSummary(props: PrintResultSummaryProps): ReactElement {
  const { lang, value, pages, problemText } = props
  const t = (key: PrintLayoutStringKey, params?: Record<string, string | number>) =>
    printLayoutText(lang, key, params)
  const match = matchPrintPreset(value)
  const summary = problemText ? null : summarizePrintResult(pages, value)

  const paperText = (side: PrintResultSide) =>
    side.paper ?? (side.mixed ? t('resultPaperMixed') : t('resultPaperOther'))

  let line: ReactNode
  if (problemText) {
    // the issue keeps its own element so it reads (and tests) as the plain reason
    const [before = '', after = ''] = t('resultCheck', { issue: '\u0000' }).split('\u0000')
    line = (
      <>
        {before}
        <span data-pl="issue">{problemText}</span>
        {after}
      </>
    )
  } else if (!summary) {
    line = t('pagesLoading')
  } else {
    line = t('resultLine', {
      from: t('resultPages', { paper: paperText(summary.source), count: summary.source.count }),
      to: t('resultSheets', { paper: paperText(summary.result), count: summary.result.count }),
    })
  }

  return (
    <fieldset className="gs-pl-box gs-pl-result" data-pl="result">
      <legend className="gs-pl-box-title">{t('resultTitle')}</legend>
      <div className="gs-pl-result-row">
        <span className="gs-pl-result-pics" aria-hidden="true">
          <SourcePicture many={(pages?.length ?? 1) > 1} />
          <span className="gs-pl-result-arrow">→</span>
          {match.id === 'custom' ? <SourcePicture many={false} /> : <PresetIcon id={match.id} />}
        </span>
        <span className="gs-pl-result-text">
          <strong
            className={problemText ? 'gs-pl-result-problem' : undefined}
            data-pl="result-line"
            role={problemText ? 'alert' : undefined}
          >
            {line}
          </strong>
          {match.id !== 'custom' && (
            <span className="gs-pl-preset-desc">{t(PRESET_TAGLINE_KEYS[match.id])}</span>
          )}
        </span>
      </div>
    </fieldset>
  )
}
