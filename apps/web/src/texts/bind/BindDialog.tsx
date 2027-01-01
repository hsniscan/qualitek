import { namesSeveral } from '@qualitek/engine/records'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { ErrorCode } from '../../api/contract.ts'
import type { BindAsked, BindCheck, BindOpens } from '../../api/bind-schema.ts'
import type { FieldOptions, OptionsAsked, RecordsClient } from '../../api/records-client.ts'
import type { TextGroup } from '../../api/texts-schema.ts'
import type { TableView } from '../../api/views-client.ts'
import { errorText } from '../../auth/FormAlert.tsx'
import type { CellContext } from '../../grid/cell-value.ts'
import type { GridColumn } from '../../grid/types.ts'
import type { WriteStore } from '../../grid/write/write-store.ts'
import { ProgressLine } from '../../import/ProgressLine.tsx'
import { wait } from '../../import/repeat.ts'
import { askPatiently } from '../../modules/patience.ts'
import type { Lane } from '../../modules/request-lane.ts'
import { useLatest } from '../../modules/window-lock.ts'
import '../../styles/import.css'
import { createHold, type Held, type Hold } from '../../ui/hold.ts'
import { labelText } from '../../ui/show.ts'
import { createBindRun, PART, SILENT, type BindRun, type BindState } from './bind-run.ts'
import { BindChoice } from './BindChoice.tsx'
import { bindText, type BindMessageKey } from './messages-bind.ts'
import { OpenForText } from './OpenForText.tsx'

export interface BindDialogProps {
  readonly context: CellContext
  readonly records: Pick<
    RecordsClient,
    'checkBind' | 'bindTexts' | 'options' | 'revertOperation' | 'createRecord'
  >
  readonly lane: Lane
  readonly projectId: string
  readonly person: string
  /** As the table was when it was opened: the server refuses what does not fit it any more. */
  readonly view: TableView
  readonly column: GridColumn
  readonly group: TextGroup
  /** What was typed in the table is saved first: it would be another version of the same records. */
  readonly store: WriteStore
  /** Records are others than those on screen, or may be. */
  readonly onWritten: () => void
  /** The table is not the one it was drawn from any more. */
  readonly onRenew: () => void
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
  /** For Ctrl+Z (`WriteStore.bound`). */
  readonly onBound: (step: string, isThere: boolean) => void
  /** Back to the list. */
  readonly onClose: () => void
}

type Asked =
  | { readonly is: 'reading' }
  | { readonly is: 'failed'; readonly why: ErrorCode | 'outdated' }
  | { readonly is: 'read'; readonly found: BindCheck }

const NO_RUN = (): (() => void) => () => undefined

/** Buttons that say something else from now on: held for as long as nobody can have read them (ui/hold.ts). */
function useHoldFor(key: string): Held {
  const [free, setFree] = useState<string | null>(null)
  const hold = useRef<Hold | null>(null)
  useLayoutEffect(() => {
    const own = createHold(() => {
      setFree(key)
    })
    own.begin()
    hold.current = own
    return own.stop
  }, [key])
  const take = useCallback(() => hold.current?.take() === true, [])
  return { isHeld: free !== key, take }
}

const WHY: Readonly<Partial<Record<ErrorCode, BindMessageKey>>> = {
  not_resumable: 'why_undone',
  already_reverted: 'why_undone',
  definition_changed: 'why_changed',
  party_changed: 'why_changed',
  forbidden: 'why_changed',
  field_read_only: 'why_changed',
  unknown_field: 'why_changed',
  not_found: 'why_changed',
}

/** Links the text of one line of "Yüklemeden kalanlar" on all its records (decision 0034 §4a). */
export function BindDialog(props: BindDialogProps): ReactElement {
  const { context, records, lane, projectId, person, view, column, group, store } = props
  const { t, locale } = context
  const { path, text } = group
  const say = (key: BindMessageKey, params?: Readonly<Record<string, string>>): string =>
    bindText(locale, key, params)
  const n = (count: number): string => count.toLocaleString(locale)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [titleId, leavesId] = [useId(), useId()]

  const { unsaved, waiting } = useSyncExternalStore(store.subscribe, store.seen)
  const isQuiet = unsaved === 0
  const [asked, setAsked] = useState<Asked>({ is: 'reading' })
  /** Another one: it is asked once more. `made`: the record they have opened for the text meanwhile. */
  const [turn, setTurn] = useState<{ readonly made: string | null }>({ made: null })
  /** The window the record is opened in lies over this one. As it was offered: no later answer takes it away. */
  const [opening, setOpening] = useState<BindOpens | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [isGone, setIsGone] = useState(false)
  /** What of the text may go, and for which record they said so. */
  const [agreed, setAgreed] = useState<string | null>(null)
  const [run, setRun] = useState<BindRun | null>(null)
  const state = useSyncExternalStore(run?.subscribe ?? NO_RUN, () => run?.state() ?? null)
  const isOpen = useRef(true)
  useEffect(() => {
    isOpen.current = true
    return () => {
      isOpen.current = false
    }
  }, [])

  const party = group.party?.id ?? null
  const { recordType, stamp } = view
  // They may be others with every drawing, and nothing is asked anew for that.
  const [onRenew, onOtherPerson] = [useLatest(props.onRenew), useLatest(props.onOtherPerson)]
  /** Null: nobody waits for it any more. */
  const check = useCallback(
    async (target?: string): Promise<Exclude<Asked, { is: 'reading' }> | null> => {
      const question: BindAsked = { path, text, party, ...(target === undefined ? {} : { target }) }
      const isWanted = (): boolean => isOpen.current
      const answer = await askPatiently(
        () =>
          lane.run(() => records.checkBind(projectId, recordType, question), {
            ...{ isWanted, first: true },
          }),
        isWanted,
      )
      if (answer === null) return null
      if (!answer.ok) return { is: 'failed', why: answer.error.code }
      if (answer.data.stamp === stamp) return { is: 'read', found: answer.data }
      onRenew.current()
      return { is: 'failed', why: 'outdated' }
    },
    [lane, records, projectId, recordType, path, text, party, stamp, onRenew],
  )
  /** Of a choice whether another one was made after it: then its answer comes too late to choose anything. */
  const choices = useRef(0)
  const pick = (id: string): void => {
    choices.current += 1
    setChosen(id)
  }
  const choose = async (target: string): Promise<boolean> => {
    choices.current += 1
    const own = choices.current
    setIsGone(false)
    const answer = await check(target)
    if (answer === null || own !== choices.current) return false
    if (answer.is === 'failed') {
      setAsked(answer)
      return false
    }
    const [one] = answer.found.candidates
    setIsGone(one === undefined)
    setAsked((last) => {
      if (last.is !== 'read') return answer
      const others = last.found.candidates.filter(({ id }) => id !== target)
      const { describe = last.found.describe, ...found } = answer.found
      const candidates = one === undefined ? others : [one, ...others]
      const { more } = last.found
      return {
        is: 'read',
        found: { ...found, candidates, more, ...(describe === undefined ? {} : { describe }) },
      }
    })
    setChosen(one === undefined || one.otherParty ? null : one.id)
    return one !== undefined
  }
  const chooseNow = useLatest(choose)
  useEffect(() => {
    if (!isQuiet) return undefined
    let isOver = false
    void check().then((answer) => {
      if (isOver || answer === null) return
      setAsked(answer)
      if (answer.is !== 'read') return
      const { candidates, more } = answer.found
      const { made } = turn
      const own = candidates.find(({ id }) => id === made)
      if (made !== null) {
        setChosen(own === undefined || own.otherParty ? null : own.id)
        // They have given it another number than that of the cells.
        if (own === undefined) void chooseNow.current(made)
        return
      }
      const [only, ...others] = candidates
      // Of another company it is for the person to say that it is meant (decision 225).
      const isMeant = only !== undefined && others.length === 0 && !more && !only.otherParty
      setChosen(isMeant ? only.id : null)
    })
    return () => {
      isOver = true
    }
  }, [check, isQuiet, turn, chooseNow])

  const options = useCallback(
    async (type: string, question: OptionsAsked): Promise<FieldOptions | null> => {
      const isWanted = (): boolean => isOpen.current
      const answer = await askPatiently(
        () => lane.run(() => records.options(projectId, type, question), { isWanted, first: true }),
        isWanted,
      )
      return answer?.ok === true ? answer.data : null
    },
    [lane, records, projectId],
  )
  const search = useCallback(
    (typed: string) => options(recordType, { field: path, for: 'write', search: typed }),
    [options, recordType, path],
  )

  const isRunning = state?.phase === 'binding' || state?.phase === 'undoing'
  const found = asked.is === 'read' ? asked.found : null
  const target = found?.candidates.find(({ id }) => id === chosen)
  const leaves = target?.leaves ?? []
  const question = JSON.stringify([chosen, leaves])
  const isAgreed = leaves.length === 0 || agreed === question
  const { isHeld, take } = useHoldFor(`${state?.phase ?? asked.is} ${chosen ?? ''}`)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])
  const phase = state?.phase ?? 'choosing'
  useEffect(() => {
    titleRef.current?.focus()
  }, [phase])
  // The button that opened the window over this one may be gone.
  useEffect(() => {
    titleRef.current?.focus()
  }, [turn])
  useEffect(
    () => () => {
      run?.leave()
    },
    [run],
  )
  useEffect(() => {
    if (!isRunning) return undefined
    const ask = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [isRunning])
  const failure = asked.is === 'failed' ? asked.why : null
  const reasons = [failure, state?.reason, state?.undoReason]
  const isOfOther = reasons.includes('person_changed')
  useEffect(() => {
    if (isOfOther) void onOtherPerson.current()
  }, [isOfOther, onOtherPerson])

  const close = (): void => {
    props.onClose()
    if (reasons.includes('not_authenticated')) props.onSignInAgain()
  }
  const [step] = useState(() => crypto.randomUUID())
  const send = async (own: BindRun): Promise<void> => {
    props.onBound(step, true)
    await own.start()
    const { written, isUnsure, operationId } = own.state()
    if (written === 0 && operationId === null && !isUnsure) props.onBound(step, false)
    props.onWritten()
  }
  const begin = (): void => {
    if (target === undefined || found === null || !isAgreed || !take()) return
    const isPlace = column.write?.slot !== undefined
    const own = createBindRun({
      ...{ client: records, projectId, type: recordType, items: found.items, wait },
      newId: () => crypto.randomUUID(),
      asked: {
        ...{ person, path, text, party, target: { id: target.id, version: target.version } },
        ...(isPlace ? { name: column.name } : {}),
        ...(leaves.length === 0 ? {} : { drops: text }),
      },
    })
    setRun(own)
    void send(own)
  }
  const undo = async (): Promise<void> => {
    if (run === null || !take()) return
    await run.undo()
    if ((run.state().undone?.reverted ?? 0) > 0) props.onBound(step, false)
    props.onWritten()
  }

  // Which of several numbers would be meant, nobody knows.
  const opens = namesSeveral(text) ? undefined : found?.opens
  const askAgain = (made: string | null): void => {
    choices.current += 1
    setAsked({ is: 'reading' })
    setChosen(null)
    setIsGone(false)
    setTurn({ made })
  }

  const count = found?.total ?? group.count
  const about = {
    ...{ column: labelText(column.name, locale, path), n: n(count) },
    firm: group.party?.name ?? '',
  }

  const body = ((): ReactNode => {
    if (state !== null && run !== null) {
      if (isRunning)
        return (
          <>
            <ProgressLine
              key={state.phase}
              text={
                state.phase === 'binding'
                  ? say('running', { done: n(state.done), total: n(state.total) })
                  : say('undoing_title')
              }
              done={state.done}
              total={state.phase === 'binding' ? state.total : null}
            />
            {state.isStopping ? <p>{say('stopping')}</p> : null}
          </>
        )
      return <Outcome {...{ state, context, target }} />
    }
    // It goes on by itself once they are saved.
    if (!isQuiet && asked.is === 'reading')
      return unsaved > waiting ? (
        <p role="alert">{say('unsaved')}</p>
      ) : (
        <p role="status">{say('saving')}</p>
      )
    if (asked.is === 'reading') return <p role="status">{say('reading')}</p>
    if (asked.is === 'failed') return <p role="alert">{whyUnread(asked.why, context)}</p>
    if (asked.found.total === 0)
      return <p role="status">{say(asked.found.seen > 0 ? 'closed' : 'gone')}</p>
    return (
      <>
        <BindChoice
          {...{ context, column, group, chosen, isGone, search }}
          table={labelText(view.label, locale, '')}
          found={asked.found}
          onChosen={pick}
          onSearched={choose}
          onOpen={
            opens !== undefined
              ? () => {
                  setOpening(opens)
                }
              : null
          }
        />
        {leaves.length === 0 ? null : (
          <div className="bind-leaves">
            <p id={leavesId} role="status">
              {say('leaves', { parts: leaves.map((part) => `“${part}”`).join(', ') })}
            </p>
            <label>
              <input
                type="checkbox"
                aria-describedby={leavesId}
                checked={isAgreed}
                onChange={({ currentTarget }) => {
                  setAgreed(currentTarget.checked ? question : null)
                }}
              />
              {say('leaves_agree')}
            </label>
          </div>
        )}
      </>
    )
  })()

  const canAskAgain =
    asked.is === 'failed' && asked.why !== 'outdated' && asked.why !== 'field_read_only'
  const foot =
    state === null || run === null ? (
      <>
        <Press label={say('back')} onPress={close} />
        {canAskAgain ? (
          <Press
            isMain
            label={t('retry')}
            onPress={() => {
              // The button goes with it.
              titleRef.current?.focus()
              askAgain(turn.made)
            }}
          />
        ) : null}
        {found !== null && found.total > 0 ? (
          <Press
            isMain
            label={say('go', { n: n(found.items.length) })}
            isOff={isHeld || target === undefined || !isAgreed}
            onPress={begin}
          />
        ) : null}
      </>
    ) : state.phase === 'undoing' || state.isStopping ? null : state.phase === 'binding' ? (
      <Press
        label={say('stop')}
        onPress={() => {
          // The button goes with it.
          titleRef.current?.focus()
          run.stop()
        }}
      />
    ) : (
      <>
        {state.phase === 'ended' && state.operationId !== null ? (
          <Press label={say('undo')} isOff={isHeld} onPress={() => void undo()} />
        ) : null}
        {state.canGoOn ? (
          <Press
            label={t('retry')}
            isOff={isHeld}
            onPress={() => {
              if (take()) void send(run)
            }}
          />
        ) : null}
        <Press
          isMain
          label={say('back')}
          isOff={isHeld}
          onPress={() => {
            if (!isHeld) close()
          }}
        />
      </>
    )

  return (
    <>
      <dialog
        ref={dialogRef}
        className="dialog texts-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault()
          // Never out of a writing: "Durdur" is there for that.
          if (!isRunning) close()
        }}
        onClose={({ currentTarget: dialog }) => {
          if (dialog.open || !isOpen.current) return
          // The browser closes it all the same when Escape is pressed twice.
          if (isRunning) dialog.showModal()
          else close()
        }}
      >
        <header>
          <h2 id={titleId} ref={titleRef} tabIndex={-1}>
            {state === null ? say('title', { text }) : say(titleOf(state))}
          </h2>
          <p className="texts-help">{say(group.party === null ? 'about' : 'about_firm', about)}</p>
        </header>
        <div className="texts-body">{body}</div>
        <footer className="dialog-actions">{foot}</footer>
      </dialog>
      {opening === null ? null : (
        <OpenForText
          {...{ context, group, options, projectId, person, store }}
          opens={opening}
          client={records}
          view={view.id}
          onClose={(made, mayBe) => {
            setOpening(null)
            if (made !== null || mayBe) askAgain(made)
          }}
        />
      )}
    </>
  )
}

function Press({
  label,
  isMain = false,
  isOff = false,
  onPress,
}: {
  readonly label: string
  readonly isMain?: boolean
  readonly isOff?: boolean
  readonly onPress: () => void
}): ReactElement {
  return (
    <button
      type="button"
      className={isMain ? 'button-primary' : 'button-secondary'}
      aria-disabled={isOff}
      onClick={onPress}
    >
      {label}
    </button>
  )
}

function titleOf({ phase, reason, done, total, undone }: BindState): BindMessageKey {
  if (phase === 'binding') return 'running_title'
  if (phase === 'undoing') return 'undoing_title'
  if (phase === 'undone') return undone?.reverted === 0 ? 'not_undone_title' : 'undone_title'
  return reason === null && done === total ? 'ended_title' : 'half_title'
}

const codeText = (code: ErrorCode, { t, locale }: CellContext): string => {
  const own = WHY[code]
  return own === undefined ? errorText(t, { code, retryAfterSeconds: null }) : bindText(locale, own)
}
function whyUnread(why: ErrorCode | 'outdated', context: CellContext): string {
  const { locale } = context
  if (why === 'outdated') return bindText(locale, 'outdated')
  if (why === 'field_read_only') return bindText(locale, 'column_closed')
  return `${bindText(locale, 'unread')} ${codeText(why, context)}`
}

/** Of some records the number has the company in it already. */
function withFirm({ label, party }: BindCheck['candidates'][number]): string {
  return party === null || label.includes(party.name) ? label : `${label}, ${party.name}`
}

/** What was linked, what was not, and why. */
function Outcome({
  state,
  context,
  target,
}: {
  readonly state: BindState
  /** The record they were linked to. */
  readonly target: BindCheck['candidates'][number] | undefined
  readonly context: CellContext
}): ReactElement {
  const { locale } = context
  const say = (key: BindMessageKey, count?: number): string =>
    bindText(locale, key, count === undefined ? {} : { n: count.toLocaleString(locale) })
  const { done, total, written, leftOut, reason, isUnsure, canGoOn, undone, undoReason } = state
  if (undone !== null)
    return (
      <div role="status">
        {undone.reverted === 0 ? null : <p>{say('undone', undone.reverted)}</p>}
        {undone.kept === 0 ? null : <p>{say('undone_kept', undone.kept)}</p>}
      </div>
    )
  const reasons = [
    ...(leftOut.changed === 0 ? [] : [say('left_changed', leftOut.changed)]),
    ...(leftOut.closed === 0 ? [] : [say('left_closed', leftOut.closed)]),
    ...(leftOut.unfit === 0 ? [] : [say('left_unfit', leftOut.unfit)]),
  ]
  const missed = leftOut.changed + leftOut.closed + leftOut.unfit
  const isSilent = reason !== null && SILENT.has(reason)
  return (
    <>
      <div role="status">
        {written > 0 ? <p>{say('written', written)}</p> : null}
        {written > 0 && target !== undefined ? (
          <p>
            {bindText(locale, 'written_to', {
              name: withFirm(target),
            })}
          </p>
        ) : null}
        {/* Not while more may have been linked than anybody knows. */}
        {written === 0 && !isUnsure ? <p>{say('written_none')}</p> : null}
        {missed === 0 ? null : (
          <p>
            {bindText(locale, 'left_out', {
              ...{ n: missed.toLocaleString(locale), why: reasons.join(', ') },
            })}
          </p>
        )}
        {done < total && !isUnsure ? <p>{say('not_reached', total - done)}</p> : null}
      </div>
      {reason === null ? null : (
        <div role="alert">
          {isSilent ? null : <p>{codeText(reason, context)}</p>}
          {isUnsure ? (
            <p>{say(canGoOn ? 'unsure_again' : 'unsure', Math.min(PART, total - done))}</p>
          ) : null}
        </div>
      )}
      {undoReason === null ? null : (
        <p role="alert">
          {SILENT.has(undoReason)
            ? say('undo_unsure')
            : `${say('undo_failed')} ${codeText(undoReason, context)}`}
        </p>
      )}
    </>
  )
}
