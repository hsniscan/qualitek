import { useCallback, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView, ViewsClient } from '../api/views-client.ts'
import type { ExportDialog, ExportOf } from '../export/ExportDialog.tsx'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import type { TableQuery } from '../grid/filters/query.ts'
import { useSmallScreen } from '../grid/filters/use-small-screen.ts'
import { usableEntry } from '../import/entry.ts'
import type { Locale, Translate } from '../messages.ts'
import { DownloadIcon } from '../ui/icons.tsx'
import { useLate } from '../ui/use-late.ts'

type ExportWindow = typeof ExportDialog
const loadExport = (): Promise<ExportWindow> =>
  import('../export/ExportDialog.tsx').then((loaded) => loaded.ExportDialog)

export interface ExportProps {
  readonly t: Translate
  readonly locale: Locale
  readonly records: RecordsClient
  readonly views: ViewsClient
  readonly projectId: string
  readonly projectCode: string | null
  readonly view: TableView
  readonly timeZone: string
  /** How the person has the table on their screen by now. */
  readonly arrangedNow: () => Arrangement
}

export interface ExportOffer {
  /** Over the table, for the records it shows by `query`; null: this person takes nothing out, or is on a phone. */
  readonly button: (query: TableQuery) => ReactElement | null
  readonly note: ReactElement | null
  readonly window: ReactElement | null
}

const entryOf = ({ imports }: TableView): ReturnType<typeof usableEntry> =>
  imports === null ? null : usableEntry(imports.entries, imports.rights)

/** "Excel'e aktar" of a table (decision 0035 §7). Its window outlives the table, which may be read anew meanwhile. */
export function useExport(props: ExportProps): ExportOffer {
  const { t, locale, records, views, projectId, projectCode, view, timeZone, arrangedNow } = props
  const isOffered = !useSmallScreen() && view.exports !== null
  const [asked, setAsked] = useState<ExportOf | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const onGiveUp = useCallback(() => {
    setAsked(null)
  }, [])
  const { part: Window, hasFailed } = useLate(
    loadExport,
    { isNear: isOffered, isWanted: asked !== null && !isOpen },
    onGiveUp,
  )
  if (asked !== null && Window !== null && !isOpen) setIsOpen(true)
  return {
    button: (query) =>
      isOffered ? (
        <button
          type="button"
          // The first to give up its word (filters/use-bar-room.ts).
          className="button-secondary gives-word-first"
          title={t('export_open')}
          aria-haspopup="dialog"
          onClick={() => {
            setAsked({ view, query, arrangement: arrangedNow() })
          }}
        >
          <DownloadIcon />
          <span>{t('export_open')}</span>
        </button>
      ) : null,
    note: hasFailed ? (
      <p role="alert" className="table-note">
        {t('export_open_failed')}
      </p>
    ) : null,
    window:
      asked === null || Window === null || !isOpen ? null : (
        <Window
          {...{ t, locale, records, views, projectId, projectCode, timeZone, entryOf }}
          of={asked}
          onClose={() => {
            setAsked(null)
            setIsOpen(false)
          }}
        />
      ),
  }
}
