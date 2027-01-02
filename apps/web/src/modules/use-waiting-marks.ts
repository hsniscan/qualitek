import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { ProposalCounts } from '../api/proposals-schema.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import type { RowTap } from './row-tap.ts'
import type { TableReader } from './table-source.ts'
import { createWaitingMarks, type WaitingMarks } from './waiting-marks.ts'

export interface WaitingMarksOptions {
  readonly reader: TableReader
  readonly tap: RowTap
  /** Undefined: nobody writes here, or not yet. */
  readonly store: WriteStore | undefined
  readonly counts: ProposalCounts | null
  /** The record whose card is open beside the table, when it is one of its type. */
  readonly card: string | null
  /** As in ProposalsOffer. */
  readonly decided: number
}

/** Has what waits for a yes read for the pages of the table on screen (waiting-marks.ts). */
export function useWaitingMarks(options: WaitingMarksOptions): void {
  const { reader, tap, store, counts, card, decided } = options
  const isAny = counts === null ? null : counts.toDecide.values + counts.own.open > 0
  const marks = useRef<WaitingMarks | null>(null)
  useEffect(() => {
    const own = createWaitingMarks(reader.waiting)
    const stop = tap.watch(own.saw)
    marks.current = own
    return () => {
      stop()
      own.stop()
    }
  }, [reader, tap])
  useEffect(() => {
    marks.current?.know({ store: store ?? null, isAny })
  }, [reader, tap, store, isAny])
  useEffect(() => {
    marks.current?.decided()
  }, [decided])
  const isKnown = isAny !== null
  useEffect(() => {
    // Not before the rows are there: most often it is one of them.
    if (card !== null && isKnown) marks.current?.want(card)
  }, [reader, tap, card, decided, isKnown])
}

const NEVER = (): (() => void) => () => undefined

/** Another number: a value was sent to be approved here, or taken back. */
export const useAskedAt = (store: WriteStore | undefined): number =>
  useSyncExternalStore(store?.subscribe ?? NEVER, () => store?.seen().askedAt ?? 0)
