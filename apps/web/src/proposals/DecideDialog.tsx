import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { Proposal } from '../api/proposals-schema.ts'
import { ProgressLine } from '../import/ProgressLine.tsx'
import { wait } from '../import/repeat.ts'
import { useHoldFor } from '../ui/hold.ts'
import { DecideOutcome, outcomeTitle } from './DecideOutcome.tsx'
import { createDecideRun, type Decided, type DecideRun } from './decide-run.ts'
import { windowText, type WindowKey } from './messages-windows.ts'
import {
  ALL,
  chosenByBox,
  groupsWithin,
  isAcceptable,
  NOBODY,
  partsOf,
  recordName,
  withChoice,
  type WaitingFilter,
} from './proposals.ts'
import { createWaitingList, type WaitingState } from './waiting-list.ts'
import { WaitingGroup } from './WaitingGroups.tsx'
import {
  asker,
  fieldText,
  useSessionEnd,
  whyText,
  type ProposalWindowProps,
} from './window-props.ts'
import { Press, WindowFrame } from './WindowFrame.tsx'

/** As many letters as the server keeps. */
const NOTE_LENGTH = 500

const NEVER = (): (() => void) => () => undefined
const NOBODY_CHOSEN: ReadonlySet<string> = new Set()

interface Running {
  readonly is: 'accept' | 'reject'
  readonly run: DecideRun
}

/** What waits for the yes of this person, company by company (decision 0034 §7, decisions 232, 233, 235 and 238). */
export function DecideDialog(props: ProposalWindowProps): ReactElement {
  const { context, records, lane, projectId, person, view, store } = props
  const { t, locale } = context
  const { recordType: type, stamp } = view
  const say = (key: WindowKey, params?: Readonly<Record<string, string>>): string =>
    windowText(locale, key, params)
  const n = (count: number): string => count.toLocaleString(locale)
  const record = recordName(view, locale) ?? t('proposals_record')
  const [list] = useState(() =>
    createWaitingList({
      ...{ client: records.proposals, projectId, type, stamp, ask: asker(lane) },
    }),
  )
  const state = useSyncExternalStore(list.subscribe, list.state)
  useEffect(() => {
    void list.read(ALL)
    return list.stop
  }, [list])

  const [chosen, setChosen] = useState(NOBODY_CHOSEN)
  /** They have pressed "Reddet", and are asked. */
  const [isAsked, setIsAsked] = useState(false)
  const [note, setNote] = useState('')
  const [running, setRunning] = useState<Running | null>(null)
  const run = useSyncExternalStore(
    running?.run.subscribe ?? NEVER,
    () => running?.run.state() ?? null,
  )
  useEffect(
    () => () => {
      running?.run.leave()
    },
    [running],
  )
  const { unsaved, waiting } = useSyncExternalStore(
    store?.subscribe ?? NEVER,
    () => store?.seen() ?? SAVED,
  )

  const { spots, names } = state
  const onChoose = useCallback(
    (one: Proposal, isChosen: boolean) => {
      setChosen((last) => withChoice(last, one, isChosen, spots))
    },
    [spots],
  )
  const onChooseAll = useCallback((rows: readonly Proposal[], isChosen: boolean) => {
    setChosen((last) => {
      const next = new Set(last)
      for (const { id } of rows) {
        if (isChosen) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }, [])

  const groups = groupsWithin(state.groups ?? [], state.filter).filter(({ like }) =>
    state.rows.has(like),
  )
  const listed = useMemo(() => [...state.rows.values()].flat(), [state.rows])
  const picked = listed.filter(({ id }) => chosen.has(id))
  const accepted = picked.filter((one) => isAcceptable(one, names))
  const boxed = chosenByBox(listed, spots, names)
  /** Of what is still being read, or could not be, not all is known: another company may ask for the same place. */
  const isSure = !state.isReading && !state.isUnsure

  const isRunning = run?.phase === 'deciding' || run?.phase === 'undoing'
  const step = run?.phase ?? (isAsked ? 'asking' : 'choosing')
  const { isHeld, take } = useHoldFor(step)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const close = useSessionEnd([state.failed, run?.reason, run?.undoReason], props)

  const filterBy = (filter: WaitingFilter): void => {
    // What is not seen any more is not decided.
    setChosen(NOBODY_CHOSEN)
    void list.read(filter)
  }

  const [ctrlZ, setCtrlZ] = useState('')
  const send = async (own: DecideRun, stepId: string | null): Promise<void> => {
    if (stepId !== null) props.onAccepted(stepId, true)
    await own.start()
    const { done, operationId, isUnsure } = own.state()
    const isNothing = done === 0 && operationId === null && !isUnsure
    if (stepId !== null && isNothing) props.onAccepted(stepId, false)
    if (stepId !== null) props.onWritten()
    props.onDecided()
  }
  const begin = (is: Running['is'], rows: readonly Proposal[]): void => {
    if (rows.length === 0 || !take()) return
    const [requestId, undoId, stepId] = [0, 1, 2].map(() => crypto.randomUUID()) as [
      ...[string, string, string],
    ]
    const { proposals } = records
    const said = note.trim()
    const own = createDecideRun({
      parts: partsOf(rows),
      wait,
      send: async (ids): Promise<ApiResult<Decided>> => {
        if (is === 'accept') {
          const answer = await proposals.accept(projectId, type, { requestId, person, ids })
          if (!answer.ok) return answer
          const { written, already, skipped, operationId } = answer.data
          const [done, before] = [written.length, already.length]
          return { ok: true, data: { done, already: before, skipped, operationId } }
        }
        const no = { person, ids, ...(said === '' ? {} : { note: said }) }
        const answer = await proposals.reject(projectId, type, no)
        if (!answer.ok) return answer
        const { rejected, skipped } = answer.data
        return {
          ok: true,
          data: { done: rejected.length, already: 0, skipped, operationId: null },
        }
      },
      undo: (operationId) =>
        records.revertOperation(projectId, operationId, { requestId: undoId, person }),
    })
    setRunning({ is, run: own })
    setCtrlZ(stepId)
    void send(own, is === 'accept' ? stepId : null)
  }
  const undo = async (own: DecideRun): Promise<void> => {
    if (!take()) return
    await own.undo()
    if (own.state().phase === 'undone') props.onAccepted(ctrlZ, false)
    props.onWritten()
    props.onDecided()
  }
  const goBack = (): void => {
    if (!take()) return
    setRunning(null)
    setIsAsked(false)
    setNote('')
    filterBy(state.filter)
  }

  const isQuiet = unsaved === 0
  const total = (state.groups ?? []).reduce((sum, { values }) => sum + values, 0)
  const title = ((): string => {
    if (running !== null && run !== null) return say(outcomeTitle(running.is, run))
    if (isAsked) return say('reject_title', { n: n(picked.length) })
    return total === 0 ? say('title') : say('title_n', { n: n(total) })
  })()

  const body = ((): ReactNode => {
    if (running !== null && run !== null) {
      if (!isRunning) return <DecideOutcome {...{ context, record }} is={running.is} state={run} />
      const isDeciding = run.phase === 'deciding'
      return (
        <>
          <ProgressLine
            key={run.phase}
            text={
              isDeciding
                ? say('running', { done: n(run.answered), total: n(run.total) })
                : say('undoing_title')
            }
            done={run.answered}
            total={isDeciding ? run.total : null}
          />
          {run.isStopping ? <p>{say('stopping')}</p> : null}
        </>
      )
    }
    if (isAsked) return <NoteBox {...{ say, note, setNote }} />
    return (
      <>
        <Filters {...{ state, context }} onFilter={filterBy} />
        {boxed.length === 0 ? null : (
          <label className="proposals-all">
            <input
              type="checkbox"
              disabled={!isSure}
              checked={boxed.every(({ id }) => chosen.has(id))}
              onChange={({ currentTarget }) => {
                onChooseAll(boxed, currentTarget.checked)
              }}
            />
            {say(state.hasMore ? 'choose_listed' : 'choose_all', { n: n(boxed.length) })}
          </label>
        )}
        <div ref={listRef} tabIndex={-1} className="proposals-groups">
          {groups.map((group) => (
            <WaitingGroup
              key={group.like}
              {...{ group, context, names, spots, isSure, chosen, onChoose, onChooseAll }}
              timeZone={props.timeZone}
              rows={state.rows.get(group.like) ?? []}
              hasCount={state.filter.path === null}
            />
          ))}
        </div>
        <ListEnd {...{ state, context }} isEmpty={listed.length === 0} />
        {state.failed === null && !state.hasMore ? null : state.failed === 'outdated' ? null : (
          <div>
            <Press
              label={state.failed === null ? say('more') : t('retry')}
              isOff={state.isReading}
              onPress={() => {
                // The button may go with it.
                listRef.current?.focus({ preventScroll: true })
                if (state.groups === null) void list.read(state.filter)
                else void list.more()
              }}
            />
          </div>
        )}
      </>
    )
  })()

  const foot = ((): ReactNode => {
    if (running !== null && run !== null) {
      if (run.phase === 'undoing' || run.isStopping) return null
      if (run.phase === 'deciding')
        return (
          <Press
            label={say('stop')}
            // It stands where the yes was: a second press of that is not taken.
            isOff={isHeld}
            onPress={() => {
              if (!take()) return
              // The button goes with it.
              titleRef.current?.focus()
              running.run.stop()
            }}
          />
        )
      return (
        <>
          {run.phase === 'ended' && run.operationId !== null ? (
            <Press label={say('undo')} isOff={isHeld} onPress={() => void undo(running.run)} />
          ) : null}
          {run.canGoOn ? (
            <Press
              label={t('retry')}
              isOff={isHeld}
              onPress={() => {
                if (take()) void send(running.run, running.is === 'accept' ? ctrlZ : null)
              }}
            />
          ) : null}
          <Press label={say('to_list')} isOff={isHeld} onPress={goBack} />
          <Press isMain label={say('to_table')} isOff={isHeld} onPress={close} />
        </>
      )
    }
    if (isAsked)
      return (
        <>
          <Press
            label={say('cancel')}
            onPress={() => {
              setIsAsked(false)
            }}
          />
          <Press
            isMain
            label={say('reject')}
            isOff={isHeld}
            onPress={() => {
              begin('reject', picked)
            }}
          />
        </>
      )
    const closed = picked.length - accepted.length
    return (
      <>
        <p role="status" className="proposals-chosen">
          {picked.length === 0
            ? say('chosen_none')
            : say('chosen', {
                ...{ n: n(picked.length), type: record },
                records: n(new Set(picked.map(({ recordId }) => recordId)).size),
              })}
          {closed === 0 ? null : ` ${say('chosen_closed', { n: n(closed) })}`}
          {isQuiet || picked.length === 0
            ? null
            : ` ${say(unsaved > waiting ? 'unsaved' : 'saving')}`}
        </p>
        <Press label={say('to_table')} onPress={close} />
        {listed.length === 0 ? null : (
          <>
            <Press
              label={say('reject')}
              isOff={isHeld || picked.length === 0}
              onPress={() => {
                setIsAsked(true)
              }}
            />
            <Press
              isMain
              label={
                accepted.length === 0
                  ? say('accept_none')
                  : say('accept', { n: n(accepted.length) })
              }
              // It would be another version of records that something typed is still on its way to.
              isOff={isHeld || !isSure || accepted.length === 0 || !isQuiet}
              onPress={() => {
                begin('accept', accepted)
              }}
            />
          </>
        )}
      </>
    )
  })()

  return (
    <WindowFrame
      {...{ title, step, titleRef, foot }}
      {...(step === 'choosing' ? { about: say('about') } : {})}
      isBusy={isRunning}
      onClose={() => {
        // One step back, and not out of the window with what they have chosen.
        if (isAsked && running === null) setIsAsked(false)
        else close()
      }}
    >
      {body}
    </WindowFrame>
  )
}

const SAVED = { unsaved: 0, waiting: 0 } as const

type Say = (key: WindowKey, params?: Readonly<Record<string, string>>) => string

function NoteBox({
  say,
  note,
  setNote,
}: {
  readonly say: Say
  readonly note: string
  readonly setNote: (note: string) => void
}): ReactElement {
  const id = useId()
  return (
    <>
      <p>{say('reject_about')}</p>
      <div className="field">
        <label htmlFor={id}>{say('note')}</label>
        <div className="input-row">
          <textarea
            id={id}
            rows={3}
            maxLength={NOTE_LENGTH}
            value={note}
            onChange={({ currentTarget }) => {
              setNote(currentTarget.value)
            }}
          />
        </div>
      </div>
    </>
  )
}

/** Only where there is more than one to choose from. */
function Filters({
  state: { groups, filter, names },
  context,
  onFilter,
}: Pick<ProposalWindowProps, 'context'> & {
  readonly state: WaitingState
  readonly onFilter: (filter: WaitingFilter) => void
}): ReactElement | null {
  const { locale } = context
  const say: Say = (key, params) => windowText(locale, key, params)
  const all = groups ?? []
  const parties = [
    ...new Map(all.map(({ party }) => [party?.id ?? NOBODY, party?.name ?? say('nobody')])),
  ]
  const paths = [
    ...new Map(
      groupsWithin(all, { ...filter, path: null })
        .flatMap((one) => one.paths)
        .map((path) => [path, fieldText(names, path, context)]),
    ),
  ]
  const byName = (some: readonly (readonly [string, string])[]): typeof some =>
    some.toSorted(([, a], [, b]) => a.localeCompare(b, locale))
  if (parties.length < 2 && paths.length < 2) return null
  return (
    <div className="proposals-filters">
      {parties.length < 2 ? null : (
        <FilterBox
          {...{ say, label: say('party'), value: filter.party, options: byName(parties) }}
          onChange={(party) => {
            onFilter({ ...filter, party })
          }}
        />
      )}
      {paths.length < 2 ? null : (
        <FilterBox
          {...{ say, label: say('field'), value: filter.path, options: byName(paths) }}
          onChange={(path) => {
            onFilter({ ...filter, path })
          }}
        />
      )}
    </div>
  )
}

function FilterBox({
  say,
  label,
  value,
  options,
  onChange,
}: {
  readonly say: Say
  readonly label: string
  readonly value: string | null
  readonly options: readonly (readonly [string, string])[]
  readonly onChange: (value: string | null) => void
}): ReactElement {
  const id = useId()
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="input-row">
        <select
          id={id}
          value={value ?? ''}
          onChange={({ currentTarget }) => {
            onChange(currentTarget.value === '' ? null : currentTarget.value)
          }}
        >
          <option value="">{say('all')}</option>
          {options.map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}

/** Under the list: that it is being read, could not be, or is empty. */
function ListEnd({
  state: { isReading, failed, filter },
  context,
  isEmpty,
}: {
  readonly state: WaitingState
  readonly context: ProposalWindowProps['context']
  readonly isEmpty: boolean
}): ReactElement | null {
  const say = (key: WindowKey): string => windowText(context.locale, key)
  if (failed !== null)
    return (
      <p role="alert">
        {failed === 'outdated' ? null : `${say('unread')} `}
        {whyText(failed, context)}
      </p>
    )
  if (isReading) return <p role="status">{say(isEmpty ? 'reading' : 'reading_more')}</p>
  const isFiltered = filter.party !== null || filter.path !== null
  return isEmpty ? <p role="status">{say(isFiltered ? 'none_filtered' : 'none')}</p> : null
}
