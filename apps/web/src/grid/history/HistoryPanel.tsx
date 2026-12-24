import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react'
import type { CellContext } from '../cell-value.ts'
import { FullPanel } from '../FullPanel.tsx'
import type { RowHistory } from '../row-history.ts'
import {
  blocksOf,
  listsOf,
  type HistoryBlock,
  type HistoryDeed,
  type HistoryLine,
} from './history-lines.ts'
import { deedText, fieldText, momentText, valueText, whoText } from './history-text.ts'
import { historyText } from './messages-history.ts'
import { useHistory } from './use-history.ts'
import '../../styles/grid-history.css'

export interface HistoryPanelProps {
  readonly context: CellContext
  readonly history: RowHistory
  readonly record: string
  /** The whole number of the record; empty: records of its type have none. */
  readonly number: string
  /** Something of the row is still on its way to the server. */
  readonly isSaving: boolean
  readonly onGone: () => void
  readonly onClose: () => void
}

/** What was changed in one record, by whom and when (decision 0029, section 5). It only reads. */
export function HistoryPanel(props: HistoryPanelProps): ReactElement {
  const { context, history, record, number, isSaving, onGone, onClose } = props
  const { locale } = context
  const { pages, isReading, failed, onOlder, onRetry } = useHistory({
    ...{ ask: history.ask, record, isSaving, onGone },
  })
  const blocks = useMemo(() => blocksOf(pages), [pages])
  const own = useMemo<CellContext>(() => ({ ...context, lists: listsOf(pages) }), [context, pages])
  const listRef = useRef<HTMLOListElement>(null)
  const hasOlder = pages.at(-1)?.next != null
  useKeptPlace(listRef, hasOlder)

  // As in the sheet of a cell: its number, and under it where it stands.
  const parts = number.split(' / ')
  const last = parts.at(-1) ?? ''
  const title =
    last === ''
      ? historyText(locale, 'title_plain')
      : historyText(locale, 'title', { number: last })
  return (
    <FullPanel
      {...{ title, onClose }}
      about={parts.slice(0, -1).join(' / ')}
      closeLabel={historyText(locale, 'close')}
      isAside
    >
      <div className="history">
        {blocks.length === 0 ? null : (
          <ol ref={listRef} tabIndex={-1} className="history-list">
            {blocks.map((block) => (
              <Block
                key={block.id}
                {...{ block, timeZone: history.timeZone }}
                // the options of all that was read
                context={own}
              />
            ))}
          </ol>
        )}
        <p role="status" className="history-note">
          {isReading && blocks.length === 0 ? historyText(locale, 'reading') : null}
          {failed === null && !isReading && blocks.length === 0
            ? historyText(locale, 'nothing')
            : null}
        </p>
        {failed === null ? null : (
          <div role="alert" className="history-note">
            <p>{historyText(locale, failed === 'gone' ? 'gone' : 'unread')}</p>
            {failed === 'gone' ? null : (
              <button type="button" className="button-secondary" onClick={onRetry}>
                {historyText(locale, 'retry')}
              </button>
            )}
          </div>
        )}
        {hasOlder && failed === null ? (
          <button
            type="button"
            className="button-secondary history-older"
            aria-disabled={isReading}
            onClick={onOlder}
          >
            {historyText(locale, isReading ? 'reading_older' : 'older')}
          </button>
        ) : null}
      </div>
    </FullPanel>
  )
}

/** With the last page its button goes: whoever pressed it stays in the list and is not sent to its top. */
function useKeptPlace(list: RefObject<HTMLElement | null>, hasOlder: boolean): void {
  const had = useRef(hasOlder)
  useLayoutEffect(() => {
    const isGone = had.current && !hasOlder
    had.current = hasOlder
    if (isGone && document.activeElement === document.body)
      list.current?.focus({ preventScroll: true })
  }, [list, hasOlder])
}

interface BlockProps {
  readonly block: HistoryBlock
  readonly context: CellContext
  readonly timeZone: string
}

function Block({ block, context, timeZone }: BlockProps): ReactElement {
  const { actor, at, tag, deeds, lines } = block
  const { locale } = context
  const linesId = useId()
  const [isShown, setIsShown] = useState(false)
  // What the record was opened with is a long list of what it had from the first day.
  const isOpening = deeds.some(({ did }) => did === 'opened')
  const said = (deed: HistoryDeed): ReactElement => (
    <p key={deed.did} className="history-deed">
      <span>{deedText(deed, context)}</span>
      {deed.did === 'opened' && lines.length > 0 ? (
        <button
          type="button"
          className="button-quiet"
          aria-expanded={isShown}
          aria-controls={isShown ? linesId : undefined}
          onClick={() => {
            setIsShown(!isShown)
          }}
        >
          {historyText(locale, isShown ? 'hide' : 'show')}
        </button>
      ) : null}
    </p>
  )
  return (
    <li className="history-block">
      <div className="history-head">
        <span className="history-who">{whoText(actor, locale)}</span>
        {tag === null ? null : <span className="history-tag">{historyText(locale, tag)}</span>}
        <time dateTime={at}>{momentText(at, locale, timeZone)}</time>
      </div>
      {deeds.map(said)}
      {lines.length === 0 || (isOpening && !isShown) ? null : (
        <ul id={linesId} className="history-lines">
          {lines.map((line) => (
            <Line key={line.key} {...{ line, context, isOpening }} />
          ))}
        </ul>
      )}
    </li>
  )
}

interface LineProps {
  readonly line: HistoryLine
  readonly context: CellContext
  /** There was nothing before it, which goes without saying. */
  readonly isOpening: boolean
}

function Line({ line, context, isOpening }: LineProps): ReactElement {
  const { locale } = context
  const { field, byEngine } = line
  return (
    <li className="history-line">
      <span className="history-field">{fieldText(field, locale)}</span>
      <span className="history-value">
        <LineValue {...{ line, context, isOpening }} />
        {byEngine ? (
          <>
            {' '}
            <span className="history-by">{historyText(locale, 'by_itself')}</span>
          </>
        ) : null}
      </span>
    </li>
  )
}

/** For the eye; a screen reader is told which of the two is the new one. */
const ARROW = ' → '

function LineValue({ line, context, isOpening }: LineProps): ReactElement {
  const { t, locale } = context
  const { field } = line
  const text = (value: unknown): string =>
    valueText(value, field, context) ?? historyText(locale, 'empty')
  if (line.kind === 'row') return <>{historyText(locale, line.did)}</>
  if (line.kind === 'links') {
    const names = (values: readonly unknown[]): string => values.map(text).join(t('list_separator'))
    const { went, come } = line
    if (isOpening) return <b>{names(come)}</b>
    return (
      <>
        {went.length === 0 ? null : (
          <span>{historyText(locale, 'went', { names: names(went) })}</span>
        )}{' '}
        {come.length === 0 ? null : <b>{historyText(locale, 'come', { names: names(come) })}</b>}
      </>
    )
  }
  if (isOpening && line.old === null) return <b>{text(line.now)}</b>
  return (
    <>
      <span className="visually-hidden">{historyText(locale, 'old')} </span>
      <span className="history-old">{text(line.old)}</span>
      <span aria-hidden="true">{ARROW}</span>
      <span className="visually-hidden"> {historyText(locale, 'now')} </span>
      <b>{text(line.now)}</b>
    </>
  )
}
