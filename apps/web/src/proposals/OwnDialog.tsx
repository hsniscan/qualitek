import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { ErrorCode } from '../api/contract.ts'
import {
  PROPOSAL_STATUSES,
  type Proposal,
  type ProposalCounts,
  type ProposalStatus,
} from '../api/proposals-schema.ts'
import { repeated, wait } from '../import/repeat.ts'
import { useLatest } from '../modules/window-lock.ts'
import { SILENT } from '../texts/bind/bind-run.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { formatDay } from '../ui/show.ts'
import { windowText, type WindowKey } from './messages-windows.ts'
import { NO_NAMES, valueText, withNames, type Names } from './proposals.ts'
import type { Unread } from './waiting-list.ts'
import {
  asker,
  fieldText,
  useSessionEnd,
  whoText,
  whyText,
  type ProposalWindowProps,
} from './window-props.ts'
import { Press, WindowFrame } from './WindowFrame.tsx'

interface Listed {
  readonly rows: readonly Proposal[]
  readonly hasMore: boolean
  readonly isReading: boolean
  readonly failed: Unread | null
}
const NOT_READ: Listed = { rows: [], hasMore: false, isReading: true, failed: null }

type Counts = ProposalCounts['own']

/** What the person and their colleagues have asked for, and what became of it (decision 0034 §7, decision 234). */
export function OwnDialog(props: ProposalWindowProps): ReactElement {
  const { context, records, lane, projectId, person, view, timeZone } = props
  const { t, locale } = context
  const { recordType: type, stamp } = view
  const say = (key: WindowKey, params?: Readonly<Record<string, string>>): string =>
    windowText(locale, key, params)
  const [counts, setCounts] = useState<Counts | null>(null)
  const [status, setStatus] = useState<ProposalStatus>('open')
  const [listed, setListed] = useState(NOT_READ)
  const [names, setNames] = useState<Names>(NO_NAMES)
  /** Another number: what is on its way is not wanted any more. */
  const turn = useRef(0)
  const { proposals } = records

  /** `listed` says by then that it is being read. */
  const readPage = useCallback(
    async (wanted: ProposalStatus, had: readonly Proposal[]): Promise<void> => {
      turn.current += 1
      const own = turn.current
      const isWanted = (): boolean => own === turn.current
      const pageAfter = (after: string | undefined): ReturnType<typeof proposals.list> => {
        const asked = { side: 'own', status: wanted } as const
        const more = after === undefined ? asked : { ...asked, after }
        return proposals.list(projectId, type, more)
      }
      let rowsBefore = had
      let answer = await asker(lane)(() => pageAfter(had.at(-1)?.id), isWanted)
      if (answer?.ok === false && answer.error.code === 'not_found' && had.length > 0) {
        // The one it was to go on from was deleted meanwhile: what is behind it, only the beginning can tell.
        rowsBefore = []
        if (isWanted()) setListed(NOT_READ)
        answer = await asker(lane)(() => pageAfter(undefined), isWanted)
      }
      if (answer === null || !isWanted()) return
      const isOutdated = answer.ok && answer.data.stamp !== stamp
      if (!answer.ok || isOutdated) {
        const failed = answer.ok ? 'outdated' : answer.error.code
        setListed({ rows: rowsBefore, hasMore: false, isReading: false, failed })
        return
      }
      const { proposals: rows, hasMore } = answer.data
      setNames((known) => withNames(known, answer.data))
      setListed({ rows: [...rowsBefore, ...rows], hasMore, isReading: false, failed: null })
    },
    [lane, proposals, projectId, type, stamp],
  )
  const isOpen = useRef(true)
  const readCounts = useCallback(async (): Promise<void> => {
    const answer = await asker(lane)(
      () => proposals.count(projectId, type),
      () => isOpen.current,
    )
    if (answer?.ok === true && isOpen.current) setCounts(answer.data.own)
  }, [lane, proposals, projectId, type])
  useEffect(() => {
    isOpen.current = true
    void readPage('open', [])
    void readCounts()
    return () => {
      isOpen.current = false
      turn.current += 1
    }
  }, [readPage, readCounts])

  const [asked, setAsked] = useState<Proposal | null>(null)
  const [isSending, setIsSending] = useState(false)
  const [told, setTold] = useState<{
    readonly text: string
    readonly failed: Unread | null
  } | null>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const close = useSessionEnd([listed.failed, told?.failed], props)
  const onDecided = useLatest(props.onDecided)

  const read = (wanted: ProposalStatus, had: readonly Proposal[]): void => {
    setListed({ ...NOT_READ, rows: had })
    void readPage(wanted, had)
  }
  const choose = (next: ProposalStatus): void => {
    setStatus(next)
    setTold(null)
    read(next, [])
  }
  const withdraw = async (one: Proposal): Promise<void> => {
    setIsSending(true)
    const codes: ErrorCode[] = []
    const answer = await repeated(async () => {
      const said = await proposals.withdraw(projectId, type, { person, ids: [one.id] })
      if (!said.ok) codes.push(said.error.code)
      return said
    }, wait)
    onDecided.current()
    if (!isOpen.current) return
    setIsSending(false)
    setAsked(null)
    // The button it was asked with goes with its row.
    titleRef.current?.focus()
    if (!answer.ok) {
      const { code } = answer.error
      const isUnsure = codes.some((one) => SILENT.has(one))
      // Of one that arrived and was not answered nobody knows: the list says what became of it.
      const text = isUnsure
        ? say('withdraw_unsure')
        : `${say('withdraw_failed')} ${whyText(code, context)}`
      setTold({ text, failed: code })
      if (!isUnsure) return
    } else
      setTold({
        text: say(answer.data.withdrawn.length > 0 ? 'withdrawn' : 'not_withdrawn'),
        failed: null,
      })
    read(status, [])
    void readCounts()
  }

  const { rows, hasMore, isReading, failed } = listed
  const end = ((): ReactNode => {
    if (failed !== null)
      return (
        <p role="alert">
          {failed === 'outdated' ? null : `${say('unread')} `}
          {whyText(failed, context)}
        </p>
      )
    if (isReading) return <p role="status">{say(rows.length === 0 ? 'reading' : 'reading_more')}</p>
    return rows.length === 0 ? <p role="status">{say('own_none')}</p> : null
  })()
  const keyOf = ({ recordKey }: Proposal): string => recordKey ?? say('no_number')
  const textOf = (one: Proposal, value: unknown): string =>
    valueText(value, one.path, names, context) ?? say('empty')

  return (
    <>
      <WindowFrame
        {...{ title: say('own_title'), about: say('own_about'), titleRef }}
        step="list"
        isBusy={isSending}
        onClose={close}
        foot={<Press isMain label={say('to_table')} onPress={close} />}
      >
        <div role="group" aria-label={say('own_statuses')} className="proposals-statuses">
          {PROPOSAL_STATUSES.map((one) => (
            <button
              key={one}
              type="button"
              className="button-secondary"
              aria-pressed={one === status}
              onClick={() => {
                choose(one)
              }}
            >
              {say(`own_${one}`, {
                n: counts === null ? '…' : counts[one].toLocaleString(locale),
              })}
            </button>
          ))}
        </div>
        {told === null ? null : <p role={told.failed === null ? 'status' : 'alert'}>{told.text}</p>}
        <div ref={listRef} tabIndex={-1}>
          {rows.length === 0 ? null : (
            <table className="proposals-table">
              <thead>
                <tr>
                  {(
                    [
                      ...(['own_record', 'field', 'own_now', 'own_value'] as const),
                      ...(['own_by', 'own_day', 'own_status'] as const),
                    ] satisfies readonly WindowKey[]
                  ).map((key) => (
                    <th key={key} scope="col">
                      {say(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((one) => (
                  <tr key={one.id}>
                    <th scope="row">{keyOf(one)}</th>
                    <td data-label={say('field')}>{fieldText(names, one.path, context)}</td>
                    <td data-label={say('own_now')}>{textOf(one, one.now)}</td>
                    <td data-label={say('own_value')}>
                      <b>{one.isUnreadable ? t('grid_unshown') : textOf(one, one.value)}</b>
                    </td>
                    <td data-label={say('own_by')}>{whoText(one.askedBy, context)}</td>
                    <td data-label={say('own_day')}>{formatDay(one.askedAt, locale, timeZone)}</td>
                    <td data-label={say('own_status')}>
                      <span>{statusText(one, say)}</span>
                      {one.canWithdraw ? (
                        <button
                          type="button"
                          className="button-secondary"
                          aria-haspopup="dialog"
                          aria-label={say('withdraw_name', {
                            ...{ key: keyOf(one), field: fieldText(names, one.path, context) },
                          })}
                          onClick={() => {
                            setTold(null)
                            setAsked(one)
                          }}
                        >
                          {say('withdraw')}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {end}
        {hasMore || (failed !== null && failed !== 'outdated') ? (
          <div>
            <Press
              label={failed === null ? say('more') : t('retry')}
              onPress={() => {
                // The button may go with it.
                listRef.current?.focus({ preventScroll: true })
                read(status, rows)
              }}
            />
          </div>
        ) : null}
      </WindowFrame>
      {asked === null ? null : (
        <ConfirmDialog
          title={say('withdraw_title')}
          confirmLabel={say('withdraw')}
          cancelLabel={say('cancel')}
          pending={isSending}
          onConfirm={() => void withdraw(asked)}
          onCancel={() => {
            if (!isSending) setAsked(null)
          }}
        >
          <p>
            {say('withdraw_about', {
              ...{ key: keyOf(asked), field: fieldText(names, asked.path, context) },
              value: textOf(asked, asked.value),
            })}
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}

function statusText(
  { status, note, isUndone, isChanged }: Proposal,
  say: (key: WindowKey, params?: Readonly<Record<string, string>>) => string,
): string {
  switch (status) {
    case 'open':
      return say(isChanged ? 'is_changed' : 'is_open')
    case 'accepted':
      return say(isUndone ? 'is_undone' : 'is_accepted')
    case 'rejected':
      return note === null ? say('is_rejected') : say('is_rejected_note', { note })
    case 'withdrawn':
      return say('is_withdrawn')
  }
}
