import { useEffect, useRef, useState } from 'react'
import type { CellEditorProps } from '../../writing.ts'
import type { CellOptions } from '../cell-names.ts'
import { cellWrites } from '../cell-writes.ts'

/** Nobody is asked while somebody is still typing (decision 0024, section 3). */
const PAUSE_MS = 200

export type CellList =
  | { readonly is: 'reading' | 'failed' | 'waits' }
  | { readonly is: 'read'; readonly found: CellOptions }

/**
 * The records a cell can be set to, by what is typed. Only the answer to the last text counts; until that is there
 * the list before it is still shown, but it is that of another text (`isOwn`), and nothing is chosen from it.
 */
export function useCellList(
  { writes, column, record }: CellEditorProps,
  search: string,
): { readonly list: CellList; readonly isOwn: boolean } {
  const [{ list, of: key }, setList] = useState<{ readonly list: CellList; readonly of: string }>({
    list: { is: 'reading' },
    of: '',
  })
  const own = cellWrites(writes)
  // Another cell of the row may be saved while this one is open: then it is another list.
  const beside = JSON.stringify(own.beside(record, column))
  const wanted = JSON.stringify([search, beside])

  const asked = useRef({ own, column, record })
  useEffect(() => {
    asked.current = { own, column, record }
  }, [own, column, record])
  useEffect(() => {
    let isOver = false
    const timer = window.setTimeout(() => {
      const { own: now, column: of, record: row } = asked.current
      const answer = now.ask(row, of, search)
      if (answer === 'waits') {
        setList({ list: { is: 'waits' }, of: wanted })
        return
      }
      void answer.then((found) => {
        if (isOver) return
        setList({ list: found === null ? { is: 'failed' } : { is: 'read', found }, of: wanted })
      })
    }, PAUSE_MS)
    return () => {
      isOver = true
      window.clearTimeout(timer)
    }
  }, [search, wanted])
  return { list, isOwn: key === wanted }
}
