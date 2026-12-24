import { useCallback, useEffect, useRef, useState } from 'react'
import type { AskHistory } from '../row-history.ts'
import type { HistoryPage } from './history-lines.ts'

export interface ReadHistory {
  readonly pages: readonly HistoryPage[]
  readonly isReading: boolean
  /** The last question had no answer. */
  readonly failed: 'failed' | 'gone' | null
  readonly onOlder: () => void
  readonly onRetry: () => void
}

type Kept = Pick<ReadHistory, 'pages' | 'isReading' | 'failed'>
const NOTHING: Kept = { pages: [], isReading: true, failed: null }

export interface HistoryOptions {
  readonly ask: AskHistory
  readonly record: string
  /** Something of the row is on its way to the server: once it is there it is read again, and is then among the rest. */
  readonly isSaving: boolean
  readonly onGone: () => void
}

/** The history of one record, page by page. It is kept here and nowhere else: it goes with the panel. */
export function useHistory({ ask, record, isSaving, onGone }: HistoryOptions): ReadHistory {
  const [kept, setKept] = useState(NOTHING)
  /** The question whose answer is still wanted. */
  const asked = useRef<symbol | null>(null)
  /** What the last question went on from: asked again, it is asked from there. */
  const start = useRef<readonly HistoryPage[]>([])

  const read = useCallback(
    async (from: readonly HistoryPage[]): Promise<void> => {
      const me = Symbol('history')
      asked.current = me
      start.current = from
      // Also when it is read again by itself: nothing older is asked for meanwhile, which would take its place.
      setKept((last) => ({ ...last, isReading: true, failed: null }))
      const before = from.at(-1)?.next ?? undefined
      const first = await ask(record, before)
      const isAgain = first.kind === 'again' && from.length > 0 && asked.current === me
      const answer = isAgain ? await ask(record) : first
      if (asked.current !== me) return
      if (answer.kind === 'page') {
        const pages = [...(isAgain ? [] : from), answer.page]
        setKept({ pages, isReading: false, failed: null })
      } else if (answer.kind === 'gone') {
        setKept({ pages: [], isReading: false, failed: 'gone' })
        onGone()
      } else setKept((last) => ({ ...last, isReading: false, failed: 'failed' }))
    },
    [ask, record, onGone],
  )

  const wasRead = useRef(false)
  useEffect(() => {
    // What is about to be written is not there yet; what was read before it stays until the answer.
    if (isSaving && wasRead.current) return
    wasRead.current = true
    void read([])
  }, [read, isSaving])
  useEffect(
    () => () => {
      asked.current = null
      wasRead.current = false
    },
    [],
  )

  const { pages, isReading } = kept
  const go = (from: readonly HistoryPage[]): void => {
    if (!isReading) void read(from)
  }
  return {
    ...kept,
    onOlder: () => {
      if (pages.at(-1)?.next != null) go(pages)
    },
    onRetry: () => {
      go(start.current)
    },
  }
}
