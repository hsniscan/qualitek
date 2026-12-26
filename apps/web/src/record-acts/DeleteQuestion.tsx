import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import type { CellContext } from '../grid/cell-value.ts'
import { useWayBack } from '../grid/write/back-to-table.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import type { DeletionRun, DeletionSeen } from './deletion-run.ts'
import { deleteText, type DeleteMessageKey } from './messages-delete.ts'
import {
  aboutOthers,
  changeLines,
  linkedLines,
  reasonText,
  rowSentence,
  type AskedView,
} from './question-text.ts'
import '../styles/record-acts.css'

export interface DeleteQuestionProps {
  readonly context: CellContext
  readonly view: AskedView
  readonly run: DeletionRun
  /** How many records have a value of the row; null: nobody knows, or this person is not to be told. */
  readonly used: number | null
}

/**
 * Whether a record is to be deleted, and what kept it from being (decision 0023, NK-3 §2). What it says when it comes
 * up it goes on saying: a count that arrives later would move the button under the finger.
 */
export function DeleteQuestion(props: DeleteQuestionProps): ReactElement {
  const { context, view, run } = props
  const { locale } = context
  const seen = useSyncExternalStore(run.subscribe, run.seen)
  const [first] = useState(seen.row)
  const [used] = useState(props.used)
  // Its place is kept once there was something to say: the button does not move when it is saved.
  const [hadReason, setHadReason] = useState(seen.held !== null)
  if (seen.held !== null && !hadReason) setHadReason(true)
  const reasonId = useId()
  useWayBack()
  const { stage, isHeld } = seen
  /** With what the record is called, when it has a name. */
  const say = (key: 'ask' | 'changed' | 'not_deleted' | 'unknown_text' | 'still_there'): string =>
    first.key === ''
      ? deleteText(locale, `${key}_unnamed`)
      : deleteText(locale, key, { name: first.key })
  const held = { isHeld, take: run.take }
  // Also asked once more after no answer: that deletes it as well.
  const shared = { held, isDeleting: true, onConfirm: run.confirm, onCancel: run.close }
  // "Cancel" stands there from the first moment on; "Close" comes in the place of it, under something that is to be read.
  const closing = { cancelLabel: deleteText(locale, 'close'), isCancelHeld: true, pending: false }

  if (stage.is === 'linked' || stage.is === 'refused') {
    const lines =
      stage.is === 'linked'
        ? linkedLines(stage, first.key, locale)
        : [reasonText(stage.code, locale)]
    return (
      <ConfirmDialog {...{ ...shared, ...closing }} title={say('not_deleted')} confirmLabel={null}>
        <Said key={stage.is} lines={lines} />
      </ConfirmDialog>
    )
  }
  if (stage.is === 'unknown') {
    const { isThere } = stage
    return (
      <ConfirmDialog
        {...{ ...shared, ...closing }}
        title={isThere ? say('still_there') : deleteText(locale, 'unknown')}
        confirmLabel={deleteText(locale, 'again')}
      >
        <Said
          key={stage.is}
          lines={[isThere ? deleteText(locale, 'still_there_text') : say('unknown_text')]}
        />
      </ConfirmDialog>
    )
  }
  const isSent = stage.is === 'sent'
  const closed = isSent ? null : seen.held
  const about = aboutOthers(view, used, locale)
  return (
    <ConfirmDialog
      {...shared}
      title={say('ask')}
      confirmLabel={deleteText(locale, isSent ? 'deleting' : 'yes')}
      cancelLabel={deleteText(locale, 'no')}
      pending={isSent}
      closedBy={closed === null ? null : reasonId}
    >
      <Row {...{ context, view, seen }} changedText={say('changed')} />
      <p>
        {about.strong === undefined ? null : (
          <>
            <strong>{about.strong}</strong>{' '}
          </>
        )}
        {about.text}
      </p>
      <p>{deleteText(locale, 'comes_back')}</p>
      {hadReason ? (
        <p id={reasonId} role="status" className="delete-reason">
          {closed === null ? null : deleteText(locale, closed satisfies DeleteMessageKey)}
        </p>
      ) : null}
    </ConfirmDialog>
  )
}

interface RowProps extends Pick<DeleteQuestionProps, 'context' | 'view'> {
  readonly seen: DeletionSeen
  readonly changedText: string
}

/** What the record says, and what somebody else has changed of it since they were asked. */
function Row({ context, view, seen, changedText }: RowProps): ReactElement {
  const { locale } = context
  const { row, stage } = seen
  const was = stage.is === 'asked' || stage.is === 'sent' ? stage.was : null
  const sentence = rowSentence(view, row, locale)
  const strong = sentence === null ? null : <strong>{sentence}</strong>
  if (was === null) return <>{strong === null ? null : <p>{strong}</p>}</>
  const isSaid = sentence !== null && sentence !== rowSentence(view, was, locale)
  return (
    <>
      <Said key={row.version} lines={[changedText]} />
      {strong === null ? null : <p>{strong}</p>}
      {/* A sentence that is the same does not say what has changed. */}
      {isSaid ? null : (
        <ul className="delete-changes">
          {changeLines(view, was, row, context).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <p>{deleteText(locale, 'press_again')}</p>
    </>
  )
}

/** It has come in place of what was there: the focus goes to it, and not to a button that does something else now. */
function Said({ lines }: { readonly lines: readonly string[] }): ReactElement {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div ref={ref} role="alert" tabIndex={-1} className="delete-said">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}
