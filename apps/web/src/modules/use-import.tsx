import { useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import { useSmallScreen } from '../grid/filters/use-small-screen.ts'
import { dayIn } from '../grid/write/cell-writes.ts'
import { thenSetup, usableEntry } from '../import/entry.ts'
import type { ImportDialog } from '../import/ImportDialog.tsx'
import type { WorkSetup } from '../import/sheet-work.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { useLate } from '../ui/use-late.ts'

type ImportWindow = typeof ImportDialog
/** What reads a file comes with the window, not with the first page. */
export const loadImport = (): Promise<ImportWindow> =>
  import('../import/ImportDialog.tsx').then((loaded) => loaded.ImportDialog)

export interface ImportProps {
  readonly t: Translate
  readonly locale: Locale
  readonly records: RecordsClient
  readonly projectId: string
  readonly person: string
  readonly view: TableView
  /** Of the project: which day it is there. */
  readonly timeZone: string
  /** Records are there that the table on screen may not have. */
  readonly onWritten: () => void
  /** Shows what an upload left behind. */
  readonly onTexts: () => void
  /** Shows what the person and their colleagues have asked for (decision 0034 §7). */
  readonly onProposals: () => void
}

export interface ImportOffer {
  /** Over the table; null: this person uploads nothing here, or is on a phone. */
  readonly button: ReactElement | null
  readonly note: ReactElement | null
  readonly window: ReactElement | null
}

/** What an upload into the table is begun with; null: this person uploads nothing into it. */
export function importSetup(view: TableView, locale: Locale, timeZone: string): WorkSetup | null {
  const { imports, recordType, columns, lists } = view
  if (imports == null) return null
  const entry = usableEntry(imports.entries, imports.rights)
  if (entry === null) return null
  const table = { recordType, columns, others: imports.others, lists }
  const then = thenSetup(entry.then, table)
  return {
    table,
    entry,
    context: { locale, today: dayIn(timeZone, new Date()) },
    checks: { view: view.id, saved: view.saved.filter(({ uploads }) => uploads === true) },
    ...(then === undefined ? {} : { then }),
  }
}

/** "Excel yükle" of a table (decision 0034 §1). */
export function useImport(props: ImportProps): ImportOffer {
  const { t, locale, records, projectId, person, view, timeZone, onWritten, onTexts } = props
  const { onProposals } = props
  const isSmall = useSmallScreen()
  const isOffered = !isSmall && importSetup(view, locale, timeZone) !== null
  const [isAsked, setIsAsked] = useState(false)
  const [setup, setSetup] = useState<WorkSetup | null>(null)
  const { part: Window, hasFailed } = useLate(
    loadImport,
    { isNear: isOffered, isWanted: isAsked },
    () => {
      setIsAsked(false)
    },
  )
  if (isAsked && Window !== null) {
    setIsAsked(false)
    setSetup(importSetup(view, locale, timeZone))
  }
  return {
    button: isOffered ? (
      <button
        type="button"
        // No filter goes for it (filters/use-bar-room.ts).
        className="button-secondary keeps-word"
        aria-haspopup="dialog"
        onClick={() => {
          setIsAsked(true)
        }}
      >
        {t('import_open')}
      </button>
    ) : null,
    note: hasFailed ? (
      <p role="alert" className="table-note">
        {t('import_open_failed')}
      </p>
    ) : null,
    window:
      setup === null || Window === null ? null : (
        <Window
          {...{ t, locale, records, projectId, person, setup }}
          title={labelText(setup.entry.label, locale, t('import_open'))}
          {...{ onTexts, onProposals }}
          onClose={(hasWritten) => {
            setSetup(null)
            if (hasWritten) onWritten()
          }}
        />
      ),
  }
}
