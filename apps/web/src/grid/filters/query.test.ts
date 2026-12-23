import { describe, expect, it } from 'vitest'
import { column } from '../../test/grid-fixtures.ts'
import {
  filterOf,
  isNarrowed,
  kindOf,
  nextSort,
  NO,
  NO_QUERY,
  withFilter,
  YES,
  type FilterValue,
} from './query.ts'

// What the boxes over a table say to the server (decision 0019, section 1; decision 0021, section 3).

const list = (ids: readonly string[], empty = false): FilterValue => ({ kind: 'list', ids, empty })
const between = (
  from: number | string | null,
  to: number | string | null,
  empty = false,
): FilterValue => ({ kind: 'between', from, to, empty })
const text = (says: string, empty = false): FilterValue => ({ kind: 'text', text: says, empty })

const FIELDS = [
  column('species', 'Tür', 'choice'),
  column('grove', 'Koru', 'link'),
  column('owner', 'Sahibi', 'party'),
  column('sure', 'Kesin', 'boolean'),
  column('height', 'Boy', 'number'),
  column('planted', 'Dikim', 'date'),
  column('note', 'Not', 'long_text'),
  column('picture', 'Resim', 'photo'),
]
const asked = (filters: Readonly<Record<string, FilterValue>>): object | undefined =>
  filterOf(FIELDS, { filters })

describe('a filter', () => {
  it.each<[string, FilterValue, object]>([
    ['species', list(['oak', 'elm']), { field: 'species', in: ['oak', 'elm'] }],
    ['species', list(['oak'], true), { field: 'species', in: ['oak', null] }],
    ['species', list([], true), { field: 'species', in: [null] }],
    ['grove', list(['g1'], true), { field: 'grove', in: [{ id: 'g1' }, null] }],
    ['owner', list(['p1']), { field: 'owner', in: ['p1'] }],
    ['sure', list([YES, NO]), { field: 'sure', in: [true, false] }],
    ['height', between(2, null), { field: 'height', gte: 2 }],
    ['height', between(null, 0), { field: 'height', lte: 0 }],
    [
      'planted',
      between('2026-01-01', '2026-01-31'),
      {
        all: [
          { field: 'planted', gte: '2026-01-01' },
          { field: 'planted', lte: '2026-01-31' },
        ],
      },
    ],
    [
      'height',
      between(2, 3, true),
      {
        any: [
          {
            all: [
              { field: 'height', gte: 2 },
              { field: 'height', lte: 3 },
            ],
          },
          { field: 'height', is: null },
        ],
      },
    ],
    ['height', between(null, null, true), { field: 'height', is: null }],
    ['note', text(' yaş '), { field: 'note', contains: 'yaş' }],
    [
      'note',
      text('yaş', true),
      {
        any: [
          { field: 'note', contains: 'yaş' },
          { field: 'note', is: null },
        ],
      },
    ],
    ['picture', { kind: 'presence', filled: true }, { field: 'picture', is_not: null }],
    ['picture', { kind: 'presence', filled: false }, { field: 'picture', is: null }],
  ])('by %s: %j', (path, value, condition) => {
    expect(asked({ [path]: value })).toEqual(condition)
  })

  it('holds together with the others, in the order of the table', () => {
    expect(asked({ height: between(2, null), species: list(['oak']) })).toEqual({
      all: [
        { field: 'species', in: ['oak'] },
        { field: 'height', gte: 2 },
      ],
    })
  })

  it('asks for nothing where nothing is chosen, where the field is gone or of another kind now', () => {
    for (const filters of [
      ...[{}, { species: list([]) }, { note: text('  ') }, { height: between(null, null) }],
      ...[{ gone: list(['x']) }, { species: text('oak') }],
    ])
      expect(asked(filters)).toBeUndefined()
  })

  it('of a type the program has no box for asks only whether there is a value', () => {
    expect(['photo', 'location', 'hologram', 'constructor'].map(kindOf)).toEqual(
      Array(4).fill('presence'),
    )
  })
})

describe('the question', () => {
  it('loses a filter that is set to nothing, and keeps the rest', () => {
    const both = withFilter(withFilter(NO_QUERY, 'a', list(['1'])), 'b', text('x'))
    expect(Object.keys(both.filters)).toEqual(['a', 'b'])
    expect(withFilter(both, 'a', list([])).filters).toEqual({ b: text('x') })
    expect(withFilter(both, 'b', null).filters).toEqual({ a: list(['1']) })
  })

  it('narrows the table by a search, a ready filter or a filter, and not by an order', () => {
    expect(isNarrowed(NO_QUERY)).toBe(false)
    expect(isNarrowed({ ...NO_QUERY, sort: { path: 'a', desc: true } })).toBe(false)
    expect(isNarrowed({ ...NO_QUERY, search: 'x' })).toBe(true)
    expect(isNarrowed({ ...NO_QUERY, saved: 'x' })).toBe(true)
    expect(isNarrowed({ ...NO_QUERY, filters: { a: list([], true) } })).toBe(true)
  })

  it('goes up, down and back to the order of the definition', () => {
    const up = nextSort(null, 'a')
    const down = nextSort(up, 'a')
    expect([up, down, nextSort(down, 'a')]).toEqual([
      ...[{ path: 'a', desc: false }, { path: 'a', desc: true }, null],
    ])
    expect(nextSort(down, 'b')).toEqual({ path: 'b', desc: false })
  })
})
