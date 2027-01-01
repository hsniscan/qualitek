import { describe, expect, it } from 'vitest'
import type { TableView } from '../api/views-client.ts'
import type { FilterValue } from '../grid/filters/query.ts'
import { column } from '../test/grid-fixtures.ts'
import { addressOf, keptState, readAddress, readKept, usable, type Kept } from './kept-query.ts'

const OWNER = { person: 'ada', view: 'lifts' }
const chosen: FilterValue = { kind: 'list', ids: ['x1'], empty: false }
const KEPT: Kept = { search: 'A-1', filters: { owner: chosen }, row: 120, left: 300 }

describe('what stands in the history', () => {
  it('is read by the person it is of, for the table it is of', () => {
    const state = structuredClone(keptState(OWNER, KEPT))
    expect(readKept(state, OWNER)).toEqual({ kept: KEPT, isForeign: false })
  })

  it.each<[string, unknown]>([
    ['another person', keptState({ ...OWNER, person: 'eve' }, KEPT)],
    ['another table', keptState({ ...OWNER, view: 'doors' }, KEPT)],
    ['another program', { idx: 4 }],
    ['a filter of no known kind', keptState(OWNER, { ...KEPT, filters: { owner: {} as never } })],
    ['no words', { table: { ...OWNER, search: 5 } }],
  ])('of %s is not read, and is said to be foreign', (_whose, state) => {
    const { kept, isForeign } = readKept(state, OWNER)
    expect(kept).toEqual({ search: '', filters: {}, row: 0, left: 0 })
    expect(isForeign).toBe(true)
  })

  it('that is empty is nobody’s', () => {
    expect(readKept(null, OWNER).isForeign).toBe(false)
  })
})

describe('the address', () => {
  it.each([
    ['', { sort: null, saved: null }],
    ['?sort=floor', { sort: { path: 'floor', desc: false }, saved: null }],
    [
      '?sort=-doors%5B0%5D.no&saved=f_1',
      { sort: { path: 'doors[0].no', desc: true }, saved: 'f_1' },
    ],
  ])('%j is read and written the same', (search, query) => {
    expect(readAddress(search)).toEqual(query)
    expect(addressOf(query)).toBe(search)
  })
})

describe('what this person can use of it', () => {
  const view = {
    columns: [{ ...column('floor', 'Kat', 'number'), sort: true, filter: true }],
    others: [{ ...column('owner', 'Sahibi', 'party'), filter: true }],
    ...{ search: true, filters: ['owner', 'floor'] },
    saved: [{ id: 'high', label: {} }],
  } as unknown as TableView
  const asked = {
    ...{ search: 'A', saved: 'high', sort: { path: 'floor', desc: true } },
    filters: { owner: chosen },
  }

  it('is all of what the table offers', () => {
    expect(usable(asked, view)).toEqual(asked)
  })

  it('is less where a field or a ready filter is closed, gone or of another type', () => {
    const more = { ...asked.filters, floor: chosen, secret: chosen }
    expect(
      usable(
        { ...asked, saved: 'gone', sort: { path: 'owner', desc: false }, filters: more },
        view,
      ),
    ).toEqual({ search: 'A', saved: null, sort: null, filters: { owner: chosen } })
  })

  it('has the filter of what an upload has left only where the table offers it', () => {
    const marked = { ...asked, saved: '$texts' }
    expect(usable(marked, view).saved).toBeNull()
    expect(usable(marked, { ...view, texts: true }).saved).toBe('$texts')
    expect(usable({ ...asked, saved: '$doubts' }, { ...view, texts: true }).saved).toBeNull()
  })
})
