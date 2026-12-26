import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ReactElement,
  type RefObject,
} from 'react'
import type { TableView } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import { FullPanel } from '../grid/FullPanel.tsx'
import { momentText, whoText } from '../grid/history/history-text.ts'
import { backToTable } from '../grid/write/back-to-table.ts'
import { labelText } from '../ui/show.ts'
import type { BinList, DeletedRecord } from './bin-list.ts'
import { stageText } from './bin-text.ts'
import { binText } from './messages-bin.ts'
import { rowSentence } from './question-text.ts'
import type { RestoringRun, RowStage } from './restoring-run.ts'
import { tellingText } from './telling-text.ts'
import '../styles/bin.css'

export interface DeletedPanelProps {
  readonly context: CellContext
  readonly view: Pick<TableView, 'columns' | 'form' | 'label'>
  readonly timeZone: string
  readonly list: BinList
  readonly run: RestoringRun
}

/** The deleted records of a table, and the way back for each (decision 0023, NK-3 §3). */
export function DeletedPanel(props: DeletedPanelProps): ReactElement {
  const { context, view, timeZone, list, run } = props
  const { locale } = context
  const { rows, hasMore, isReading, failed } = useSyncExternalStore(list.subscribe, list.seen)
  const { stages, isHeld } = useSyncExternalStore(run.subscribe, run.seen)
  const listRef = useRef<HTMLUListElement>(null)
  useKeptPlace(listRef, hasMore)

  // A press meant for what was there before, be it the button of the window, brings nothing back.
  const count = rows.length
  useLayoutEffect(() => {
    if (count > 0) run.moved()
  }, [run, count])

  // With a record back, or perhaps back, Ctrl+Z is about that: it is heard in the table.
  const isStep = [...stages.values()].some(mayBeBack)
  const wasStep = useRef(false)
  useLayoutEffect(() => {
    wasStep.current = isStep
  }, [isStep])
  useEffect(
    () => () => {
      if (wasStep.current) backToTable()
    },
    [],
  )

  const isFirst = count === 0
  return (
    <FullPanel
      title={binText(locale, 'title')}
      about={labelText(view.label, locale, '')}
      closeLabel={binText(locale, 'close')}
      onClose={run.close}
      isAside
    >
      {isFirst ? null : (
        <ul ref={listRef} tabIndex={-1} className="bin-list">
          {rows.map((record) => (
            <Row
              key={record.row.id}
              {...{ record, context, view, timeZone, isHeld }}
              stage={stages.get(record.row.id)}
              onPress={run.press}
            />
          ))}
        </ul>
      )}
      <p role="status" className="bin-note">
        {isFirst && isReading ? binText(locale, 'reading') : null}
        {isFirst && !isReading && failed === null ? binText(locale, 'empty') : null}
      </p>
      {failed === null ? null : (
        <div role="alert" className="bin-note">
          <p>{binText(locale, failed)}</p>
          <button type="button" className="button-secondary" onClick={list.more}>
            {binText(locale, 'again')}
          </button>
        </div>
      )}
      {!isFirst && hasMore && failed === null ? (
        <div className="bin-note">
          <button
            type="button"
            className="button-secondary"
            aria-disabled={isReading}
            onClick={list.more}
          >
            {binText(locale, isReading ? 'reading_older' : 'older')}
          </button>
        </div>
      ) : null}
    </FullPanel>
  )
}

const mayBeBack = (stage: RowStage): boolean =>
  ['back', 'sent', 'unknown'].includes(stage.is) ||
  (stage.is === 'refused' && stage.reason === 'unanswered')

/** With the last page its button goes: whoever pressed it stays in the list and is not sent to its top. */
function useKeptPlace(list: RefObject<HTMLElement | null>, hasMore: boolean): void {
  const had = useRef(hasMore)
  useLayoutEffect(() => {
    const isGone = had.current && !hasMore
    had.current = hasMore
    if (isGone && document.activeElement === document.body)
      list.current?.focus({ preventScroll: true })
  }, [list, hasMore])
}

interface RowProps extends Pick<DeletedPanelProps, 'context' | 'view' | 'timeZone'> {
  readonly record: DeletedRecord
  readonly stage: RowStage | undefined
  readonly isHeld: boolean
  readonly onPress: RestoringRun['press']
}

function Row(props: RowProps): ReactElement {
  const { record, stage, context, view, timeZone, isHeld, onPress } = props
  const { row, by, at } = record
  const { locale } = context
  const isDone = stage?.is === 'back' || stage?.is === 'there'
  const number = stage?.is === 'back' ? stage.key : row.key
  const name = number === '' ? binText(locale, 'unnamed') : number
  const sentence = rowSentence(view, row, locale)
  const telling = tellingText(view, row, context)
  const whoId = useId()
  const said = stageText(stage, view, locale)
  const isSent = stage?.is === 'sent'
  const isAgain = stage?.is === 'unknown'
  return (
    <li className={isDone ? 'bin-row is-back' : 'bin-row'}>
      <p className="bin-number">{name}</p>
      <div className="bin-side">
        {isDone ? (
          <Done text={binText(locale, 'restored')} />
        ) : (
          <Button
            text={binText(locale, isSent ? 'restoring' : isAgain ? 'again' : 'restore')}
            of={telling === '' ? name : `${name}, ${telling}`}
            by={whoId}
            isClosed={isSent || isHeld}
            onPress={() => {
              onPress({ id: row.id, key: row.key })
            }}
          />
        )}
      </div>
      {sentence === null ? null : (
        // A rate stays beside what it is the rate of.
        <p className="bin-sentence">{sentence.replaceAll(' %', '\u00a0%')}</p>
      )}
      {telling === '' ? null : <p className="bin-telling">{telling}</p>}
      <p id={whoId} className="bin-who">
        {binText(locale, 'deleted', {
          who: whoText(by, locale),
          when: momentText(at, locale, timeZone),
        })}
      </p>
      {said === null ? null : (
        <p role="alert" className={said.isWrong ? 'bin-why is-wrong' : 'bin-why'}>
          {said.text}
        </p>
      )}
    </li>
  )
}

interface ButtonProps {
  readonly text: string
  readonly of: string
  /** The element that says who has deleted it, and when. */
  readonly by: string
  readonly isClosed: boolean
  readonly onPress: () => void
}

function Button({ text, of, by, isClosed, onPress }: ButtonProps): ReactElement {
  return (
    <button
      type="button"
      className="button-secondary"
      aria-label={`${text}: ${of}`}
      aria-describedby={by}
      // Not `disabled`: the pressed one would lose the focus.
      aria-disabled={isClosed}
      onKeyDown={(event) => {
        // A key that is held down is one press.
        if (event.key === 'Enter' && event.repeat) event.preventDefault()
      }}
      onClick={onPress}
    >
      {text}
    </button>
  )
}

/** It stands where the button was, and has the focus the button had. */
function Done({ text }: { readonly text: string }): ReactElement {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true })
  }, [])
  return (
    <span ref={ref} role="status" tabIndex={-1} className="bin-done">
      {text}
    </span>
  )
}
