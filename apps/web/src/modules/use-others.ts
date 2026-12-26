import { useCallback, useEffect, useState } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { FormDefinition, OtherRow } from '../form/types.ts'
import { comparedFields, joined, readOthers } from './other-rows.ts'

const NO_ROWS: readonly OtherRow[] = []

export interface OthersAsked {
  readonly records: RecordsClient
  readonly projectId: string
  readonly view: TableView
}

/** The records of the table that are there, for as long as a window is open that says which of them it meets. */
export function useOthers(
  { records, projectId, view }: OthersAsked,
  form: FormDefinition | null,
  isOpen: boolean,
): readonly [readonly OtherRow[], (more: readonly OtherRow[]) => void] {
  const [others, setOthers] = useState(NO_ROWS)
  const { recordType, stamp } = view
  const add = useCallback((more: readonly OtherRow[]): void => {
    setOthers((last) => joined(last, more))
  }, [])
  useEffect(() => {
    if (!isOpen || form === null || form.lookups.length === 0) return undefined
    let isOver = false
    const isWaiting = (): boolean => !isOver
    const of = { recordType, stamp }
    void readOthers(records, projectId, of, comparedFields(form), isWaiting).then((rows) => {
      if (isWaiting()) add(rows)
    })
    return () => {
      isOver = true
      setOthers(NO_ROWS)
    }
  }, [records, projectId, recordType, stamp, form, isOpen, add])
  return [others, add]
}
