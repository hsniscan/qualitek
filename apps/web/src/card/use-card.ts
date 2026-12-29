import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CardLayout, CardRecord, LinkedGroup } from '../api/card-schemas.ts'
import type { AskHistory } from '../grid/row-history.ts'
import { readsLinked, withMore } from './card-lines.ts'
import type { CardAnswer, CardAt, CardReader } from './card-reader.ts'

/** Whoever goes on from row to row does not have each of them read. */
export const NEXT_WAIT_MS = 150
/** So many times in a row the card has the table read again; then it says that it could not be read. */
const MOST_AGAIN = 3

export interface CardNow {
  /** Null: not known yet how the records of the type are laid out. */
  readonly layout: CardLayout | null
  /** Null: it is being read. That of another record is never here. */
  readonly record: CardRecord | null
  /** Of the queue of writes, before the record was asked for. */
  readonly asked: number
  /** It could not be read again: what is on screen may be old. */
  readonly isStale: boolean
  /** What is not drawn; while the record is read that of the one before. */
  readonly unmet: readonly string[]
  readonly linked: readonly LinkedGroup[] | 'failed' | null
  /** 'other': the answers are for somebody else, and nothing is drawn. */
  readonly problem: 'gone' | 'failed' | 'other' | null
  readonly more: More
  readonly ask: AskHistory
  /** Asks for all of it again. */
  readonly onRetry: () => void
}

/** The rest of a list of linked records, by '<type>.<field>'. */
export interface More {
  readonly reading: string | null
  readonly failed: string | null
  readonly onMore: (group: LinkedGroup) => void
}

interface Kept {
  readonly reader: CardReader | null
  readonly at: CardAt
  readonly record: CardRecord | null
  readonly asked?: number
  readonly isStale?: boolean
  readonly linked: readonly LinkedGroup[] | 'failed' | null
  readonly problem: CardNow['problem']
}
interface Layouts {
  readonly of: CardReader | null
  readonly byType: ReadonlyMap<string, CardLayout>
}

const NO_LAYOUTS: Layouts = { of: null, byType: new Map() }
const NO_TURN = (): number => 0
const NOT_MORE = { reading: null, failed: null }

const isSame = (a: CardAt, b: CardAt): boolean => a.type === b.type && a.id === b.id
/** For what must not reach the screen any more, not even as a failure. */
const never = <T>(): Promise<T> => new Promise(() => undefined)
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * One record for the card, read beside the table (decision 0032, part B): how it is laid out, the record itself, and then
 * what points to it. `reader` null: the table is being read again, and nothing of the record stays. `version`: of the
 * record as the table knows it; a later one than the card has, and the record is read again while its values stay.
 * `acted`: another number, and the person has done something to the records beside the card: this one may be gone.
 */
export function useCard(
  reader: CardReader | null,
  at: CardAt,
  version: number | null,
  acted = 0,
  /** Of the queue of writes; it must keep its identity. */
  turnNow: () => number = NO_TURN,
): CardNow {
  const { type, id, isBad = false } = at
  const [layouts, setLayouts] = useState(NO_LAYOUTS)
  const [kept, setKept] = useState<Kept>({
    ...{ reader: null, at, record: null, linked: null, problem: null },
  })
  const [turn, setTurn] = useState(0)
  const [more, setMore] = useState<Pick<More, 'reading' | 'failed'>>(NOT_MORE)

  /**
   * How often in a row the table was read again for the card, since the person did something last: went to another record,
   * wrote into this one, or pressed "again". It outlives the reader, which goes with every reading of the table, and that
   * the rows came does not begin it anew.
   */
  const again = useRef({ cause: '', version: 0, times: 0 })
  /** The last record that was asked for. */
  const before = useRef<string | null>(null)
  /** Until then nothing is read: they may be on their way to the next one. */
  const calm = useRef(0)
  /** All of it was read, or there is none, and of which version. */
  const whole = useRef<{ reader: CardReader; cause: string; version: number } | null>(null)
  /** The reading that is on screen or on its way: what was asked beside it goes with it. */
  const current = useRef<symbol | null>(null)
  const usable = useRef<CardReader | null>(null)
  useEffect(() => {
    usable.current = reader
    return () => {
      usable.current = null
    }
  }, [reader])

  const onOutdated = useCallback((from: CardReader, of: CardAt) => {
    const isTooOften = again.current.times >= MOST_AGAIN
    setKept({
      ...{ reader: from, at: of, record: null, linked: null },
      problem: isTooOften ? 'failed' : null,
    })
    if (isTooOften) return
    again.current = { ...again.current, times: again.current.times + 1 }
    from.onOutdated()
  }, [])

  useEffect(() => {
    if (reader === null) return undefined
    const mine: CardAt = { type, id }
    const name = `${type} ${id}`
    const cause = `${name} ${String(turn)} ${String(acted)}`
    const last = again.current
    const known = last.cause === cause ? last.version : 0
    const isByPerson = last.cause !== cause || (version ?? 0) > known
    again.current = {
      ...{ cause, version: Math.max(known, version ?? 0) },
      times: isByPerson ? 0 : last.times,
    }
    const done = whole.current
    if (done?.reader === reader && done.cause === cause && (version ?? 0) <= done.version)
      return undefined
    // What is on screen goes with this reading: whoever comes back before it has ended has that record read again.
    whole.current = null

    const isNext = before.current !== null && before.current !== name
    before.current = name
    if (isNext) calm.current = Date.now() + NEXT_WAIT_MS
    const answered = (of: number): void => {
      whole.current = { reader, cause, version: of }
    }
    let isOver = false
    const me = Symbol('card')
    current.current = me
    const isWanted = (): boolean => !isOver

    /** Whether it was read; what else came of it is said here. */
    const isRead = <T>(
      answer: CardAnswer<T> | null,
    ): answer is { readonly kind: 'read'; readonly data: T } => {
      if (answer === null || isOver) return false
      if (answer.kind === 'read') return true
      if (answer.kind === 'outdated') onOutdated(reader, mine)
      else {
        const problem = answer.kind === 'gone' ? 'gone' : 'failed'
        if (problem === 'gone') answered(version ?? 0)
        const none: Kept = { ...{ reader, at: mine, record: null, linked: null }, problem }
        // What was read before stays: somebody may be typing in it.
        setKept((old): Kept =>
          problem === 'failed' &&
          old.reader === reader &&
          isSame(old.at, mine) &&
          old.record !== null
            ? { ...old, isStale: true }
            : none,
        )
      }
      return false
    }

    const read = async (): Promise<void> => {
      // Also when the table has told of the record meanwhile, by which this begins anew.
      const left = calm.current - Date.now()
      if (left > 0) await wait(left)
      if (isOver) return
      if (isBad) {
        setKept({ ...{ reader, at: mine, record: null, linked: null }, problem: 'gone' })
        return
      }
      const layout = await reader.layout(type, isWanted)
      if (!isRead(layout)) return
      if (layout.data.person !== reader.person) {
        setKept({ ...{ reader, at: mine, record: null, linked: null }, problem: 'other' })
        reader.onOtherPerson()
        return
      }
      setLayouts(({ of, byType }) => ({
        of: reader,
        byType: new Map(of === reader ? byType : []).set(type, layout.data),
      }))
      const asked = turnNow()
      const record = await reader.record(mine, isWanted)
      if (!isRead(record)) return
      setKept((old) => ({
        ...{ reader, at: mine, record: record.data, asked, problem: null },
        // What was read of it before stays until the answer.
        linked: old.reader === reader && isSame(old.at, mine) ? old.linked : null,
      }))
      if (readsLinked(layout.data)) {
        const linked = await reader.linked(mine, isWanted)
        if (linked?.kind === 'failed') {
          setKept((old) => ({ ...old, linked: 'failed' }))
          return
        }
        if (!isRead(linked)) return
        setMore(NOT_MORE)
        setKept((old) => ({ ...old, linked: linked.data.groups }))
      }
      answered(record.data.version)
    }
    void read()
    return () => {
      isOver = true
      if (current.current === me) current.current = null
    }
  }, [reader, type, id, isBad, version, turn, acted, onOutdated, turnNow])

  const onRetry = useCallback(() => {
    // What was read of the record stays; what was said instead of it goes.
    setKept((old) => ({
      ...old,
      problem: null,
      linked: old.linked === 'failed' ? null : old.linked,
    }))
    setTurn((times) => times + 1)
  }, [])

  const onMore = (group: LinkedGroup): void => {
    const after = group.records.at(-1)?.id
    if (reader === null || after === undefined || more.reading !== null) return
    const name = `${group.type}.${group.field}`
    const me = current.current
    const isWanted = (): boolean => current.current === me && usable.current === reader
    setMore({ reading: name, failed: null })
    void reader.linked(at, isWanted, { group: name, after }).then((answer) => {
      if (answer === null || !isWanted()) {
        setMore((now) => (now.reading === name ? NOT_MORE : now))
        return
      }
      setMore({ reading: null, failed: answer.kind === 'failed' ? name : null })
      if (answer.kind === 'read')
        setKept((old) =>
          old.linked === null || old.linked === 'failed'
            ? old
            : { ...old, linked: withMore(old.linked, answer.data) },
        )
      else if (answer.kind === 'outdated') onOutdated(reader, at)
      // The place it went on from is there no more, or the record is not.
      else if (answer.kind !== 'failed') onRetry()
    })
  }

  const ask = useMemo<AskHistory>(
    () => async (record, page) => {
      if (reader === null) return never()
      const mine = { type, id: record }
      const answer = await reader.history(mine, () => usable.current === reader, page)
      if (answer === null) return never()
      if (answer.kind === 'read') return { kind: 'page', page: answer.data }
      if (answer.kind !== 'outdated') return { kind: answer.kind }
      onOutdated(reader, mine)
      return never()
    },
    [reader, type, onOutdated],
  )

  const isMine = reader !== null && kept.reader === reader && isSame(kept.at, at)
  const layout = reader !== null && layouts.of === reader ? layouts.byType.get(type) : undefined
  return {
    layout: layout ?? null,
    record: isMine ? kept.record : null,
    asked: kept.asked ?? 0,
    isStale: isMine && kept.isStale === true,
    unmet: kept.at.type === type ? (kept.record?.unmet ?? []) : [],
    linked: isMine ? kept.linked : null,
    problem: isMine ? kept.problem : null,
    more: { ...more, onMore },
    ...{ ask, onRetry },
  }
}
