import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { ErrorCode } from '../api/contract.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView, ViewsClient } from '../api/views-client.ts'
import { AlertBox, errorText } from '../auth/FormAlert.tsx'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import { isNarrowed, type TableQuery } from '../grid/filters/query.ts'
import { dayIn } from '../grid/write/cell-writes.ts'
import type { ImportEntry } from '../import/entry.ts'
import { ProgressLine } from '../import/ProgressLine.tsx'
import { countText } from '../import/words.ts'
import type { Locale, Translate } from '../messages.ts'
import { filterFields, usable } from '../modules/kept-query.ts'
import { askPatiently } from '../modules/patience.ts'
import { questionOf } from '../modules/table-source.ts'
import '../styles/grid-paste.css'
import '../styles/import.css'
import { saveFile } from '../ui/save-file.ts'
import { labelText } from '../ui/show.ts'
import { columnsToExport, type ColumnChoice } from './plan.ts'
import { connectSheet, type ConnectSheet } from './port.ts'
import { runExport, type ExportEnd } from './run.ts'

/** What is on the screen when somebody presses the button; the window keeps it. */
export interface ExportOf {
  readonly view: TableView
  readonly query: TableQuery
  readonly arrangement: Arrangement
}

export interface ExportDialogProps {
  readonly t: Translate
  readonly locale: Locale
  readonly records: Pick<RecordsClient, 'exportIds' | 'exportRows' | 'recordCount'>
  readonly views: Pick<ViewsClient, 'view'>
  readonly projectId: string
  /** What people call the project; null: it has no number. */
  readonly projectCode: string | null
  readonly timeZone: string
  readonly of: ExportOf
  /** Which upload would read the file again; null: none does. */
  readonly entryOf: (view: TableView) => ImportEntry | null
  readonly onClose: () => void
  readonly connect?: ConnectSheet | undefined
}

type Phase =
  | { readonly kind: 'choose' }
  | { readonly kind: 'running'; readonly done: number; readonly total: number | null }
  | { readonly kind: 'ended'; readonly end: ExportEnd }

/** The filter names a column that they see, and that no file of theirs may have. */
const CLOSED_FILTER: ReadonlySet<ErrorCode> = new Set([
  'unknown_field',
  'not_sortable',
  'not_filterable',
])
const CHOICES: readonly ColumnChoice[] = ['seen', 'all']
/** What no name of a file may have on Windows. */
const fileName = (parts: readonly string[]): string =>
  `${parts
    .filter((part) => part !== '')
    .join(' ')
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-')
    .trim()}.xlsx`

/** "Excel'e aktar" (decision 0035 §7): what goes into the file, the way there, and what came of it. */
export function ExportDialog(props: ExportDialogProps): ReactElement {
  const { t, locale, records, views, projectId, timeZone, entryOf, onClose } = props
  const { connect = connectSheet } = props
  const [{ view, query, arrangement }] = useState(props.of)
  const [choice, setChoice] = useState<ColumnChoice>('seen')
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' })
  const stopRef = useRef<AbortController | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const name = useId()
  const count = useCount({ records, projectId, view, query })
  const n = (value: number): string => countText(value, locale)
  const title = labelText(view.label, locale, '')
  const columnsOf = (of: TableView, which: ColumnChoice): ReturnType<typeof columnsToExport> =>
    columnsToExport(of, entryOf(of), arrangement, which)

  useLayoutEffect(() => {
    dialogRef.current?.showModal()
    titleRef.current?.focus()
  }, [])
  useEffect(
    () => () => {
      stopRef.current?.abort()
    },
    [],
  )
  // The button that was pressed is gone with what it stood in.
  const { kind } = phase
  useEffect(() => {
    if (kind !== 'choose') titleRef.current?.focus()
  }, [kind])

  const close = (): void => {
    stopRef.current?.abort()
    onClose()
  }
  const start = async (): Promise<void> => {
    const stop = new AbortController()
    stopRef.current = stop
    setPhase({ kind: 'running', done: 0, total: null })
    const day = dayIn(timeZone, new Date())
    const end = await runExport({
      ...{ records, projectId, view, connect, signal: stop.signal },
      readView: () => views.view(projectId, view.id),
      questionOf: (of) => questionOf(of, query, filterFields(of)),
      isSameQuestion: (of) =>
        JSON.stringify(usable(query, of)) === JSON.stringify(usable(query, view)),
      planOf: (of) => ({
        ...{ projectId, type: of.recordType, view: of.id, locale, day },
        name: labelText(of.label, locale, of.id),
        columns: columnsOf(of, choice),
        words: {
          ...{ locale, timeZone, lists: of.lists },
          ...{ yes: t('grid_yes'), no: t('grid_no') },
        },
      }),
      onProgress: (done, total) => {
        if (!stop.signal.aborted) setPhase({ kind: 'running', done, total })
      },
    })
    if (stop.signal.aborted) return
    if (end.kind === 'done')
      saveFile(
        end.file,
        fileName([props.projectCode ?? '', t('export_file', { table: title, day })]),
      )
    setPhase({ kind: 'ended', end })
  }
  const isDone = phase.kind === 'ended' && phase.end.kind === 'done'

  return (
    <dialog
      ref={dialogRef}
      className="dialog paste-dialog import-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClose={({ currentTarget: dialog }) => {
        if (!dialog.open) close()
      }}
    >
      <header className="paste-head">
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          {t('export_title')}
        </h2>
        {phase.kind === 'choose' ? (
          <p role="status">
            {count === null
              ? t('export_counting', { table: title })
              : count === 1
                ? t('export_count_one', { table: title })
                : t('export_count_other', { table: title, n: n(count) })}
          </p>
        ) : null}
      </header>
      <div className="paste-body">
        {phase.kind === 'choose' ? (
          <>
            {isNarrowed(query) ? <p>{t('export_narrowed')}</p> : null}
            <fieldset className="choice">
              <legend>{t('export_columns')}</legend>
              {CHOICES.map((one) => (
                <label key={one} className="choice-option">
                  <input
                    type="radio"
                    name={name}
                    checked={choice === one}
                    onChange={() => {
                      setChoice(one)
                    }}
                  />
                  {t(one === 'seen' ? 'export_columns_seen' : 'export_columns_all', {
                    n: n(columnsOf(view, one).length),
                  })}
                </label>
              ))}
            </fieldset>
            {view.columns.some(({ key }) => key === true) ? (
              <p className="paste-help">{t('export_columns_help')}</p>
            ) : null}
            <p className="paste-help">
              {t(entryOf(view) === null ? 'export_no_way_back' : 'export_edit_help')}
            </p>
          </>
        ) : phase.kind === 'running' ? (
          <>
            <ProgressLine
              done={phase.done}
              total={phase.total}
              text={
                phase.total === null
                  ? t('export_listing')
                  : t('export_running', { n: n(phase.done), total: n(phase.total) })
              }
            />
            <p className="paste-help">{t('export_running_help')}</p>
          </>
        ) : (
          <EndAlert {...{ t, n }} end={phase.end} />
        )}
        {/* It stands there from the start: a reader says only what changes in it. */}
        <div role="status">
          {phase.kind === 'ended' ? <EndText {...{ t, n }} end={phase.end} /> : null}
        </div>
      </div>
      <footer className="paste-foot">
        <button type="button" className="button-secondary" onClick={close}>
          {t(phase.kind === 'ended' ? 'export_close' : 'export_give_up')}
        </button>
        {phase.kind === 'running' || isDone ? null : (
          <button
            type="button"
            className="button-primary button-link"
            onClick={() => {
              void start()
            }}
          >
            {t(phase.kind === 'choose' ? 'export_start' : 'export_again')}
          </button>
        )}
      </footer>
    </dialog>
  )
}

interface EndProps {
  readonly t: Translate
  readonly n: (value: number) => string
  readonly end: ExportEnd
}
const isQuiet = ({ kind }: ExportEnd): boolean => kind === 'done' || kind === 'none'

function EndAlert({ t, n, end }: EndProps): ReactElement | null {
  return isQuiet(end) ? null : <AlertBox lines={[whyNot(end, t, n)]} />
}

function EndText({ t, n, end }: EndProps): ReactElement | null {
  if (end.kind === 'done') {
    const { rows, gone } = end
    return (
      <>
        <p>{rows === 1 ? t('export_done_one') : t('export_done_other', { n: n(rows) })}</p>
        {gone === 0 ? null : (
          <p>{gone === 1 ? t('export_gone_one') : t('export_gone_other', { n: n(gone) })}</p>
        )}
      </>
    )
  }
  return end.kind === 'none' ? <p>{t('export_none')}</p> : null
}

function whyNot(end: ExportEnd, t: Translate, n: (value: number) => string): string {
  if (end.kind === 'too_many') return t('export_too_many', { n: n(end.count), max: n(end.max) })
  if (end.kind === 'changed') return t('export_changed')
  if (end.kind !== 'failed' || end.error === null) return t('export_failed')
  return CLOSED_FILTER.has(end.error.code) ? t('export_filter_closed') : errorText(t, end.error)
}

/** Null: it is not known, yet or at all. */
function useCount({
  records,
  projectId,
  view,
  query,
}: Pick<ExportDialogProps, 'records' | 'projectId'> & Omit<ExportOf, 'arrangement'>):
  number | null {
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    const stop = new AbortController()
    const { view: id, saved, search, filter } = questionOf(view, query, filterFields(view))
    const asked = {
      view: id,
      ...(saved === undefined ? {} : { saved }),
      ...(search === undefined ? {} : { search }),
      ...(filter === undefined ? {} : { filter }),
    }
    void askPatiently(
      () => records.recordCount(projectId, view.recordType, asked, stop.signal),
      () => !stop.signal.aborted,
    ).then((answer) => {
      if (answer?.ok === true) setCount(answer.data.count)
    })
    return () => {
      stop.abort()
    }
  }, [records, projectId, view, query])
  return count
}
