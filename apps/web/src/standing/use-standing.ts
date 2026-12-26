import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { TableView } from '../api/views-client.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import type { WriteDesk } from '../session/write-desk.ts'
import type { StandingRun } from './standing-run.ts'

export interface StandingOptions {
  readonly desk: WriteDesk
  readonly projectId: string
  readonly person: string
  readonly view: TableView
  /** The queue what is typed into the cells goes through; undefined: not there yet, or nobody writes. */
  readonly store: WriteStore | undefined
  /** Whether a cell is open, or something of it is on its way; it must keep its identity. */
  readonly isWriting: () => boolean
  /** A window is open a record is added in, or changed. */
  readonly isAdding: boolean
  /** Another number: something was added in it. */
  readonly added: number
  readonly onOtherPerson: () => Promise<void>
}

/**
 * The rules of the table and the records that stand, where this person puts the one to the others; null for
 * everybody else, and then nothing is asked. Neither the rows nor writing in them wait for it.
 */
export function useStanding(options: StandingOptions): StandingRun | null {
  const { desk, projectId, person, view, store, isWriting, isAdding, added, onOtherPerson } =
    options
  const { standing } = desk
  const { fills, recordType } = view
  const run = useMemo(
    () => (fills === true ? standing.of(projectId, recordType, person) : null),
    [standing, fills, projectId, recordType, person],
  )

  // With the right its strip goes: nobody is to be sent there.
  useEffect(() => {
    if (fills !== true) standing.withdraw(projectId, recordType, person)
  }, [standing, fills, projectId, recordType, person])

  useEffect(
    () =>
      run?.enter(() => {
        void onOtherPerson()
      }),
    [run, onOtherPerson],
  )

  // Not taken back when the page goes: what becomes of the rules is told all the same.
  const { id: table } = view
  useEffect(() => {
    if (run === null || store === undefined) return
    run.follow((news) => {
      store.ruled(table, news, () => run.undoOf(news.id))
    })
  }, [run, store, table])

  useEffect(() => {
    if (run === null || !isAdding) return undefined
    run.stir('window')
    return () => {
      run.stir('quiet')
    }
  }, [run, isAdding])

  const seenAdded = useRef(added)
  useEffect(() => {
    if (seenAdded.current === added) return
    seenAdded.current = added
    run?.touch()
  }, [run, added])

  useEffect(() => {
    if (run === null || store === undefined) return undefined
    let since = store.turn()
    let wasWriting = false
    return store.subscribe(() => {
      if (store.changedSince(since).size > 0) {
        since = store.turn()
        run.touch()
      }
      const now = isWriting()
      if (now || wasWriting) run.stir(now ? 'cells' : 'quiet')
      wasWriting = now
    })
  }, [run, store, isWriting])

  return run
}

/** Another number whenever rules may have written into the records of the project: what is on screen is older. */
export function useWrittenByRules({ standing }: WriteDesk, projectId: string): number {
  return useSyncExternalStore(standing.subscribe, () => standing.writes(projectId))
}
