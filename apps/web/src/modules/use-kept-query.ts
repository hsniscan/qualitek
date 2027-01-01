import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { TableView } from '../api/views-client.ts'
import type { TableQuery } from '../grid/filters/query.ts'
import { currentState, keepInEntry, onEntryChange } from '../routing/routing.ts'
import { entryNow, isBesideCard } from './card-place.ts'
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
  const { search, filters, row, left, leftOver } = readKept(currentState(), owner).kept
  const { sort, saved } = readAddress(window.location.search)
  const query = usable(
    { search, filters, sort, saved, ...(leftOver === undefined ? {} : { left: leftOver }) },
    view,
  )
  return { query, place: { row, left }, isLost: saved !== null && query.saved === null }
}

const isBare = ({ search, filters, row, left, leftOver }: Kept): boolean =>
  leftOver === undefined &&
  search === '' &&
  Object.keys(filters).length === 0 &&
  row === 0 &&
  left === 0

/**
 * What is asked of a table, kept with its page (kept-query.ts): the same after a reload and with the
 * back button. A change of it is no step for that button, which leads to the page before.
 */
export function useKeptQuery(person: string, view: TableView): KeptQuery {
  const owner = useMemo<Owner>(() => ({ person, view: view.id }), [person, view.id])
  const [asked, setAsked] = useState<Asked>(() => readEntry(owner, view))
  const latest = useRef(asked)
  /** Where the table stands by now: `asked.place` is only where it began. */
  const placeNow = useRef(asked.place)
  const entry = useRef(entryNow())
  /** What changes the entry is this page itself. */
  const isWriting = useRef(false)

  const write = useCallback(
    (query: TableQuery, { row, left }: Place): void => {
      const kept = {
        ...{ search: query.search, filters: query.filters, row, left },
        ...(query.left === undefined ? {} : { leftOver: query.left }),
      }
      isWriting.current = true
      keepInEntry(addressOf(query), isBare(kept) ? null : keptState(owner, kept))
      isWriting.current = false
      placeNow.current = { row, left }
    },
    [owner],
  )

  // Also what was read: what is of another person, or not for this one, leaves the entry and the address.
  useEffect(() => {
    latest.current = asked
    write(asked.query, asked.place)
  }, [asked, write])

  // A link to the same table, or a step back to it: another page takes this one away before it is drawn. A card that
  // comes or goes beside the table changes nothing of what is asked of it: the entry is told, and not read (decision
  // 0032, section 4).
  useEffect(
    () =>
      onEntryChange((how) => {
        if (isWriting.current) return
        const before = entry.current
        entry.current = entryNow()
        if (how === 'card' || (how === 'step' && isBesideCard(before, entry.current)))
          write(latest.current.query, placeNow.current)
        else setAsked(readEntry(owner, view))
      }),
    [owner, view, write],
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
