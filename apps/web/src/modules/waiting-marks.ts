import type { Proposal } from '../api/proposals-schema.ts'
import type { WriteStore } from '../grid/write/write-store.ts'

// What waits for a yes in the rows on screen (decision 0034 §7): read after the table itself, with one question for each
// page of it, and told to the queue, which knows what was asked for here since (grid/write/asked.ts).

/** What it needs of the queue. */
export interface MarkedStore extends Pick<WriteStore, 'turn' | 'sawWaiting'> {
  readonly seen: () => { readonly hasWaiting: boolean }
}

interface Known {
  /** Null: not there yet, or nobody writes here. */
  readonly store: MarkedStore | null
  /** Something waits in the type at all, for this person or from their side; null: nobody knows yet. */
  readonly isAny: boolean | null
}

export interface WaitingMarks {
  readonly know: (now: Known) => void
  /** The records of a page were read. */
  readonly saw: (ids: readonly string[]) => void
  /** Of a record that may be in no page that was read. */
  readonly want: (id: string) => void
  /** Something was decided or taken back: of what was asked by `want` nothing is known any more. */
  readonly decided: () => void
  readonly stop: () => void
}

/** `ask`: what waits in these records; null: it could not be read. */
export function createWaitingMarks(
  ask: (ids: readonly string[], isWanted: () => boolean) => Promise<readonly Proposal[] | null>,
): WaitingMarks {
  let known: Known = { store: null, isAny: null }
  let pages: readonly (readonly string[])[] = []
  let asked: ReadonlySet<string> = new Set()
  let [isAsking, isOver] = [false, false]
  const isWanted = (): boolean => !isOver

  async function next(): Promise<void> {
    const { store, isAny } = known
    const ids = pages[0]
    if (isOver || isAsking || store === null || isAny === null || ids === undefined) return
    pages = pages.slice(1)
    // A mark that is on screen may be gone by now: only the server says so.
    if (isAny || store.seen().hasWaiting) {
      isAsking = true
      const turn = store.turn()
      const found = await ask(ids, isWanted)
      isAsking = false
      if (!isWanted()) return
      if (found !== null) store.sawWaiting(ids, found.map(waitsOf), turn)
    }
    void next()
  }
  const add = (ids: readonly string[]): void => {
    if (isOver || ids.length === 0) return
    pages = [...pages, ids]
    asked = new Set([...asked, ...ids])
    void next()
  }
  return {
    know: (now) => {
      known = now
      void next()
    },
    saw: add,
    want: (id) => {
      if (!asked.has(id)) add([id])
    },
    decided: () => {
      asked = new Set()
    },
    stop: () => {
      isOver = true
    },
  }
}

const waitsOf = ({
  id,
  recordId,
  path,
  value,
  canWithdraw,
  canDecide,
}: Proposal): Parameters<WriteStore['sawWaiting']>[1][number] => ({
  ...{ id, record: recordId, path, value, canDecide, isOwn: canWithdraw },
})
