import { useEffect, useState } from 'react'
import type { ProposalCounts } from '../api/proposals-schema.ts'
import type { TableReader } from '../modules/table-source.ts'

/** How much waits for a yes in the table on screen; null: not known. `turn`: another number, and it is asked again. */
export function useProposalCounts(
  read: TableReader['proposals'],
  turn: number,
): ProposalCounts | null {
  const [counts, setCounts] = useState<ProposalCounts | null>(null)
  useEffect(() => {
    const wanted = new AbortController()
    void read(wanted.signal).then((found) => {
      // What is on screen stays while the server does not answer.
      if (!wanted.signal.aborted && found !== null) setCounts(found)
    })
    return () => {
      wanted.abort()
    }
  }, [read, turn])
  return counts
}
