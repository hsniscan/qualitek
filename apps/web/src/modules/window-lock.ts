import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { TableView } from '../api/views-client.ts'
import type { WindowLock } from '../form/locked.ts'

// A window outlives the table it was opened from (decision 0031, section 6): when the rights or the definition change,
// the rows go and the window stays, with what was typed in it. What it was drawn from is compared with what this person
// has by now. The same: it goes on. Another, or none: it is only read from then on.

/** What the windows know of the table they were opened from. */
export interface TableNow {
  /** As it was read last. */
  readonly view: TableView
  /** The server has said that this person has it no more. */
  readonly isClosed: boolean
  /** Resolved once the table is not being read anew any more, whatever came of that. */
  readonly whenRead: () => Promise<void>
}

const inOrder = (_key: string, value: unknown): unknown =>
  typeof value !== 'object' || value === null || Array.isArray(value)
    ? value
    : Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))
/** What is only read in a form: a column may be called another name while somebody types (decision 0031, 6b-2). */
const TEXTS: ReadonlySet<string> = new Set([
  ...['label', 'help', 'emptyLabel', 'description'],
  // of the sentence of the form
  ...['text', 'texts', 'empty'],
])
/** A text for each language, and nothing that is called by one of the names above. */
const isText = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((one) => typeof one === 'string')
/**
 * The options of a field, and their names in the sentence of the form (decision 0031, 6b-4): one that was added or turned
 * off meanwhile takes nothing from what was typed, and the server refuses one that cannot be chosen any more. The names
 * of the fields a text needs are plain ones, and count.
 */
const isOptions = (key: string, value: unknown): boolean =>
  (key === 'options' || key === 'names') &&
  Array.isArray(value) &&
  value.every((one) => typeof one === 'object' && one !== null && 'id' in one)
const withoutTexts = (key: string, value: unknown): unknown =>
  (TEXTS.has(key) && isText(value)) || isOptions(key, value) ? undefined : inOrder(key, value)

const isAlike = (
  one: unknown,
  other: unknown,
  by: (key: string, value: unknown) => unknown,
): boolean => one === other || JSON.stringify(one, by) === JSON.stringify(other, by)
/** Whether two forms ask for the same, whatever it is called, in whatever order the server has written the names in them. */
const isSameForm = (one: unknown, other: unknown): boolean => isAlike(one, other, withoutTexts)

/** `now`: the same of the table as it is; null: this person has none any more. */
const lockOf = (drawn: unknown, now: unknown, isClosed: boolean): WindowLock | null => {
  if (isClosed) return 'over'
  if (now === null) return 'closed'
  return isSameForm(drawn, now) ? null : 'changed'
}

/**
 * Null: the window goes on. Once locked it stays so, whatever the table becomes: nothing comes back under the eyes of
 * whoever reads what they typed. Only that the table is closed to them is said of any. `opening`: another object for another window; null: none is open.
 */
export function useWindowLock(
  opening: { readonly drawn: unknown } | null,
  now: unknown,
  isClosed: boolean,
): WindowLock | null {
  const [held, setHeld] = useState<{ readonly of: object; readonly lock: WindowLock } | null>(null)
  if (opening === null) return null
  if (held?.of === opening && (held.lock === 'over' || !isClosed)) return held.lock
  const lock = lockOf(opening.drawn, now, isClosed)
  if (lock !== null) setHeld({ of: opening, lock })
  return lock
}

/**
 * What an open window is drawn from: the form it was opened with, in the words of by now for as long as it goes on. The
 * same object while they are the same words. Null: no window is open.
 */
export function useFormNow<T extends object>(
  drawn: T | null,
  now: T | null,
  lock: WindowLock | null,
): T | null {
  const [held, setHeld] = useState<{ readonly of: T; readonly form: T } | null>(null)
  if (drawn === null) return null
  const last = held?.of === drawn ? held.form : drawn
  if (lock !== null || now === null || isAlike(last, now, inOrder)) return last
  setHeld({ of: drawn, form: now })
  return now
}

const NOT_SENT: ApiResult<never> = {
  ok: false,
  error: { code: 'forbidden', fields: [], retryAfterSeconds: null },
}
export type SendOnce = <T>(
  request: string,
  work: () => Promise<ApiResult<T>>,
) => Promise<ApiResult<T>>

/**
 * How a window sends: not while the table is read anew, and nothing new once it is locked. `request`: one that has gone
 * already is asked for again all the same, for what became of it.
 */
export function useSending(whenRead: TableNow['whenRead'], lock: WindowLock | null): SendOnce {
  const lockNow = useRef(lock)
  useLayoutEffect(() => {
    lockNow.current = lock
  }, [lock])
  const gone = useRef(new Set<string>())
  return useCallback<SendOnce>(
    async (request, work) => {
      await whenRead()
      if (lockNow.current !== null && !gone.current.has(request)) return NOT_SENT
      gone.current.add(request)
      return work()
    },
    [whenRead],
  )
}

/** What is asked for only when something happens, and not with what is drawn. */
export function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value)
  useLayoutEffect(() => {
    latest.current = value
  })
  return latest
}

/** `TableNow['whenRead']`; whoever waits goes on as well when the page is taken away. */
export function useWhenRead(isReading: boolean): TableNow['whenRead'] {
  const waiting = useRef<(() => void)[]>([])
  const isBusy = useRef(isReading)
  useLayoutEffect(() => {
    isBusy.current = isReading
  }, [isReading])
  const goOn = useCallback(() => {
    for (const go of waiting.current.splice(0)) go()
  }, [])
  useEffect(() => {
    if (!isReading) goOn()
  }, [isReading, goOn])
  useEffect(
    () => () => {
      isBusy.current = false
      goOn()
    },
    [goOn],
  )
  return useCallback(
    () =>
      isBusy.current
        ? new Promise<void>((resolve) => {
            waiting.current.push(resolve)
          })
        : Promise.resolve(),
    [],
  )
}
