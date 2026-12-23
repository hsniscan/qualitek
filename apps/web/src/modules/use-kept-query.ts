import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { TableView } from '../api/views-client.ts'
import type { TableQuery } from '../grid/filters/query.ts'
import { currentState, keepInEntry, onEntryChange } from '../routing/routing.ts'
import {
  addressOf,
  keptState,
  readAddress,
  readKept,
  START,
  usable,
  type Kept,
  type Owner,
  type Place,
} from './kept-query.ts'

interface Asked {
  readonly query: TableQuery
  /** Where the table was scrolled to when the page was left. */
  readonly place: Place
  /** The address names a ready filter this person has not, or nobody any more. */
  readonly isLost: boolean
}

export interface KeptQuery extends Asked {
  readonly onQuery: (query: TableQuery) => void
  readonly onPlace: (place: Place) => void
}

function readEntry(owner: Owner, view: TableView): Asked {
  const { search, filters, row, left } = readKept(currentState(), owner).kept
  const { sort, saved } = readAddress(window.location.search)
  const query = usable({ search, filters, sort, saved }, view)
  return { query, place: { row, left }, isLost: saved !== null && query.saved === null }
}

const isBare = ({ search, filters, row, left }: Kept): boolean =>
  search === '' && Object.keys(filters).length === 0 && row === 0 && left === 0

/**
 * What is asked of a table, kept with its page (kept-query.ts): the same after a reload and with the
 * back button. A change of it is no step for that button, which leads to the page before.
 */
export function useKeptQuery(person: string, view: TableView): KeptQuery {
  const owner = useMemo<Owner>(() => ({ person, view: view.id }), [person, view.id])
  const [asked, setAsked] = useState<Asked>(() => readEntry(owner, view))
  const latest = useRef(asked)
  /** What changes the entry is this page itself. */
  const isWriting = useRef(false)

  const write = useCallback(
    (query: TableQuery, { row, left }: Place): void => {
      const kept = { search: query.search, filters: query.filters, row, left }
      isWriting.current = true
      keepInEntry(addressOf(query), isBare(kept) ? null : keptState(owner, kept))
      isWriting.current = false
    },
    [owner],
  )

  // Also what was read: what is of another person, or not for this one, leaves the entry and the address.
  useEffect(() => {
    latest.current = asked
    write(asked.query, asked.place)
  }, [asked, write])

  // A link to the same table, or a step back to it: another page takes this one away before it is drawn.
  useEffect(
    () =>
      onEntryChange(() => {
        if (!isWriting.current) setAsked(readEntry(owner, view))
      }),
    [owner, view],
  )

  const onQuery = useCallback((query: TableQuery): void => {
    setAsked({ query, place: START, isLost: false })
  }, [])
  const onPlace = useCallback(
    (place: Place): void => {
      write(latest.current.query, place)
    },
    [write],
  )
  return { ...asked, onQuery, onPlace }
}
