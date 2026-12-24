import { describe, expect, it } from 'vitest'
import { NO_ANSWERS } from './answers.ts'
import { PASTE_LIMITS } from './clipboard.ts'
import { dataRows, headingRowsOf, headingsOf, matchHeadings, otherMeasure } from './headings.ts'
import {
  firstMapping,
  keyState,
  mapColumn,
  recall,
  remember,
  type PastedBefore,
} from './mapping.ts'
import { FOREST, headings, PLOT, target, TREE } from './test-sheet.ts'

const HEIGHT = target('height', 'Height', { type: 'number', unit: 'in' })
const CLOSED = target('owner', 'Owner', {}, { canWrite: false })
// Two sides of a tree with the same thing on each.
const NORTH = target('north.moss', 'Moss', {}, { name: { tr: 'Kuzey, Moss', en: 'North, Moss' } })
const SOUTH = target('south.moss', 'Moss', {}, { name: { tr: 'Güney, Moss', en: 'South, Moss' } })
const TARGETS = [FOREST, PLOT, TREE, HEIGHT, CLOSED, NORTH, SOUTH]

const matched = (names: readonly string[], above = ''): readonly string[] =>
  matchHeadings(headings(names, above), TARGETS).map((one) =>
    'path' in one ? one.path : `!${one.why}`,
  )

describe('the row of the headings', () => {
  it.each([
    [
      'two names',
      [
        ['Forest', 'Tree no', 'x'],
        ['F1', '1', '2'],
      ],
      1,
    ],
    [
      'two names in the other language',
      [
        ['Forest tr', 'TREE NO TR', 'x'],
        ['F1', '1', '2'],
      ],
      1,
    ],
    [
      'one name is a value like any other',
      [
        ['Forest', '1', 'x'],
        ['F1', '1', '2'],
      ],
      0,
    ],
    [
      'the same name twice is one',
      [
        ['Moss', 'Moss', 'x'],
        ['F1', '1', '2'],
      ],
      0,
    ],
    [
      'none',
      [
        ['F1', '1', 'x'],
        ['F1', '2', '2'],
      ],
      0,
    ],
    [
      'two rows',
      [
        ['Where', '', 'Sides'],
        ['Forest', 'Tree no', 'Moss'],
      ],
      2,
    ],
    [
      'a name of two of its columns, and under it a row that is filled',
      [
        ['Forest', 'Tree no', 'Sides'],
        ['Plot', 'Height', 'Moss'],
      ],
      1,
    ],
  ] as const)('%s', (_, rows, headingRows) => {
    expect(headingRowsOf(rows, TARGETS)).toBe(headingRows)
  })

  it('is the lower one of two, and the upper one where the cell is merged over both', () => {
    const rows = [
      ['Forest', 'Tree\nno', 'North', ''],
      ['', ' ', 'Moss', 'Height'],
      ['F1', '1', 'much', '12'],
    ]
    expect(headingRowsOf(rows, TARGETS)).toBe(2)
    expect(headingsOf(rows, 2)).toEqual([
      ...headings(['Forest', 'Tree\nno']),
      ...headings(['Moss', 'Height'], 'North'),
    ])
    expect(headingsOf(rows, 1)).toEqual(headings(['Forest', 'Tree\nno', 'North', '']))
    expect(headingsOf(rows, 0)).toBeNull()
  })

  it('is no record: what names a column may be a value of another', () => {
    const METHOD = target('method', 'Method', {
      type: 'choice',
      options: ['UV', 'IR'].map((id) => ({ id, label: { tr: id, en: id }, active: true })),
    })
    const more = [...TARGETS, METHOD, target('uv', 'UV'), target('ir', 'IR')]
    const record = ['F1', '1', 'UV', 'IR']
    expect(headingRowsOf([record, ['F1', '2', 'UV', '']], more)).toBe(0)
    expect(headingRowsOf([['Forest', 'Tree no', 'UV', 'IR'], record], more)).toBe(1)
    // Also where no list tells: it stands under names that are the headings already.
    const texts = [...TARGETS, target('uv', 'UV'), target('ir', 'IR')]
    expect(headingRowsOf([['Forest', 'Tree no', 'x', 'y'], record], texts)).toBe(1)
  })

  it('is no row of data; empty rows keep their numbers', () => {
    const rows = [
      ['Forest', 'Tree no'],
      ['F1', '1'],
      ['', '\u00a0'],
      ['F1', '2'],
    ]
    expect(dataRows(rows, 1)).toEqual({
      kind: 'rows',
      rows: [
        { row: 2, cells: ['F1', '1'], isBlank: false },
        { row: 3, cells: ['', '\u00a0'], isBlank: true },
        { row: 4, cells: ['F1', '2'], isBlank: false },
      ],
    })
    expect(dataRows(rows.slice(0, 1), 1)).toEqual({ kind: 'refused', code: 'empty' })
  })

  it('leaves as many rows as one request takes, and says how many there are', () => {
    const rows = Array.from({ length: PASTE_LIMITS.rows + 1 }, () => ['x'])
    expect(dataRows(rows, 1).kind).toBe('rows')
    expect(dataRows(rows, 0)).toEqual({
      kind: 'refused',
      code: 'too_many_rows',
      count: PASTE_LIMITS.rows + 1,
    })
  })
})

describe('what a heading names', () => {
  it('is the very name, in either language and however it is broken into lines', () => {
    expect(matched(['Forest', 'plot tr', ' TREE \n NO ', 'Height'])).toEqual([
      ...['forest', 'plot', 'tree', 'height'],
    ])
    expect(matched(['Height (in)'])).toEqual(['height'])
    expect(matched(['North, Moss', 'Güney, Moss'])).toEqual(['north.moss', 'south.moss'])
  })

  it('is never the first of two', () => {
    expect(matched(['Moss'])).toEqual(['!twice_in_table'])
    expect(matched(['Moss', 'Moss'])).toEqual(['!twice_in_table', '!twice_in_table'])
    expect(matched(['Height', 'Plot', 'Height'])).toEqual([
      ...['!twice_in_sheet', 'plot', '!twice_in_sheet'],
    ])
    // Two names of one column.
    expect(matched(['Height', 'Height tr'])).toEqual(['!twice_in_sheet', '!twice_in_sheet'])
  })

  it('is not that of another group of the worksheet', () => {
    expect(matched(['Height'], 'North')).toEqual(['!under_another'])
    const side = target('north.age', 'Age', {}, { name: { tr: 'Kuzey, Age', en: 'North, Age' } })
    const under = (name: string, above: string): unknown =>
      matchHeadings([{ name, above }], [side])[0]
    expect(under('Age', 'NORTH')).toEqual({ path: 'north.age' })
    expect(under('Age', 'Kuzey')).toEqual({ path: 'north.age' })
    expect(under('Age', '')).toEqual({ path: 'north.age' })
    expect(under('Age', 'South')).toEqual({ why: 'under_another' })
    expect(under('North, Age', 'Sides')).toEqual({ path: 'north.age' })
    // The text of a merged cell stands over the first of its columns only.
    const rows = [
      ['', '', 'South', '', ''],
      ['Forest', 'Tree no', 'Number', '', 'Age'],
      ['F1', '1', '7', '', '12'],
    ]
    const all = [FOREST, TREE, side]
    expect(firstMapping(headingsOf(rows, headingRowsOf(rows, all)), 5, all)).toEqual({
      mapping: ['forest', 'tree', null, null, null],
      why: [null, null, 'no_such_column', 'no_heading', 'under_another'],
    })
  })

  it('is not something like it', () => {
    expect(matched(['Tree number', 'Heights', 'Height (mm)', ''])).toEqual([
      ...['!no_such_column', '!no_such_column', '!no_such_column', '!no_heading'],
    ])
  })

  it('is said to be closed only where the person sees the column', () => {
    expect(matched(['Owner'])).toEqual(['!not_writable'])
    const unseen = TARGETS.filter((one) => one !== CLOSED)
    expect(matchHeadings(headings(['Owner', 'Nonsense']), unseen)).toEqual([
      { why: 'no_such_column' },
      { why: 'no_such_column' },
    ])
  })

  it('may find a record by a number the person cannot write', () => {
    expect(matchHeadings(headings(['Tree no']), [{ ...TREE, canWrite: false }])).toEqual([
      { path: 'tree' },
    ])
  })

  it.each([
    ['DIA (mm)', 'in', 'mm'],
    ['DN', 'in', 'dn'],
    ['Size DN / inch', 'in', 'dn'],
    ['Size inch', 'in', null],
    ['Ø [IN]', 'mm', 'in'],
    ['Measured in', 'mm', null],
    ['Length in mm', 'mm', null],
    ['Rate %', 'mm', '%'],
    ['DIA (mm)', undefined, null],
    ['Admission', 'in', null],
  ])('%s over a column in %s speaks of %s', (heading, unit, measure) => {
    expect(otherMeasure(heading, unit)).toBe(measure)
  })
})

describe('the mapping', () => {
  it('begins with nothing where there are no headings', () => {
    expect(firstMapping(null, 3, TARGETS)).toEqual({
      mapping: [null, null, null],
      why: ['no_heading', 'no_heading', 'no_heading'],
    })
    expect(firstMapping(headings(['Forest', 'Moss']), 2, TARGETS)).toEqual({
      mapping: ['forest', null],
      why: [null, 'twice_in_table'],
    })
  })

  it('never takes two columns to one place', () => {
    const mapping = ['forest', null, null]
    expect(mapColumn(mapping, 1, 'height', TARGETS)).toEqual({
      kind: 'mapped',
      mapping: ['forest', 'height', null],
    })
    expect(mapColumn(mapping, 1, 'forest', TARGETS)).toEqual({
      ...{ kind: 'refused', code: 'taken', by: 0 },
    })
    // The same choice again, and none at all.
    expect(mapColumn(mapping, 0, 'forest', TARGETS)).toEqual({ kind: 'mapped', mapping })
    expect(mapColumn(mapping, 0, null, TARGETS)).toEqual({
      kind: 'mapped',
      mapping: [null, null, null],
    })
    expect(mapColumn(mapping, 1, 'owner', TARGETS)).toEqual({
      ...{ kind: 'refused', code: 'not_writable' },
    })
    for (const [at, path] of [
      [1, 'nonsense'],
      [3, 'height'],
      [-1, 'height'],
    ] as const) {
      expect(mapColumn(mapping, at, path, TARGETS)).toEqual({
        ...{ kind: 'refused', code: 'no_such_column' },
      })
    }
    expect(mapping).toEqual(['forest', null, null])
  })

  it('needs the parts of the number', () => {
    expect(keyState([null, 'height'], TARGETS, [])).toEqual({
      kind: 'missing',
      paths: ['forest', 'tree'],
    })
    expect(keyState(['tree', 'forest'], TARGETS, [])).toEqual({ kind: 'not_said', paths: ['plot'] })
    expect(keyState(['tree', 'forest'], TARGETS, ['plot'])).toEqual({ kind: 'ready' })
    expect(keyState(['tree', 'forest', 'plot'], TARGETS, [])).toEqual({ kind: 'ready' })
    // Saying it does not help where a record cannot be without it.
    expect(keyState(['tree', 'plot'], TARGETS, ['forest'])).toEqual({
      kind: 'missing',
      paths: ['forest'],
    })
    expect(keyState(['height'], [HEIGHT], [])).toEqual({ kind: 'no_key' })
  })
})

describe('the next part of a long worksheet', () => {
  const part: PastedBefore = {
    table: 'trees',
    headings: headings(['A', 'B']),
    copiedWidth: 2,
    mapping: ['forest', 'height'],
    notInSheet: ['plot'],
    answers: { ...NO_ANSWERS, skipped: { height: 'some question' } },
  }
  const { mapping, notInSheet, answers } = part
  const next = (
    names: readonly string[] | null,
    copiedWidth = 2,
    width = copiedWidth,
  ): Parameters<typeof recall>[2] => ({
    ...{ headings: names === null ? null : headings(names), copiedWidth, width },
  })
  /** Where they went: whoever chooses another column for one of them is asked anew. */
  const places = { forest: 0, height: 1 }
  const kept = { mapping, notInSheet, answers, places }

  it('is filled in as the one before it, also without headings', () => {
    const before = remember([], part)
    expect(recall(before, 'trees', next(['A', 'B']), TARGETS)).toEqual(kept)
    expect(recall(before, 'trees', next(null), TARGETS)).toEqual(kept)
    expect(recall(before, 'trees', next(null, 3), TARGETS)).toBeNull()
    expect(recall(before, 'trees', next(['A', 'C']), TARGETS)).toBeNull()
    expect(recall(before, 'bushes', next(['A', 'B']), TARGETS)).toBeNull()
  })

  it('is known by how wide it was copied, whatever is empty at its end', () => {
    const wide = { ...part, mapping: ['forest', 'tree', 'height'], copiedWidth: 3 }
    const before = remember(remember([], part), wide)
    const older = remember(remember([], wide), part)
    for (const all of [before, older]) {
      expect(recall(all, 'trees', next(null, 3, 2), TARGETS)?.mapping).toEqual(['forest', 'tree'])
      expect(recall(all, 'trees', next(null, 3), TARGETS)?.mapping).toEqual(wide.mapping)
    }
    const narrow = { ...wide, mapping: ['forest', 'tree'] }
    expect(recall([narrow], 'trees', next(null, 3), TARGETS)?.mapping).toEqual([
      ...['forest', 'tree', null],
    ])
  })

  it('takes the latest, and forgets the oldest', () => {
    const other = { ...part, headings: headings(['C', 'D']), mapping: [null, 'forest'] }
    const before = remember(remember([], part), other)
    expect(recall(before, 'trees', next(null), TARGETS)?.mapping).toEqual([null, 'forest'])
    expect(recall(before, 'trees', next(['A', 'B']), TARGETS)?.mapping).toEqual(mapping)
    expect(remember(before, { ...part, notInSheet: [] })).toHaveLength(2)
    const many = Array.from({ length: 30 }, (_, i) => ({
      ...part,
      headings: headings([String(i), '']),
    }))
    expect(many.reduce<readonly PastedBefore[]>(remember, [])).toHaveLength(20)
  })

  it('leaves a column open that is gone or closed since then', () => {
    const now = [FOREST, TREE, { ...HEIGHT, canWrite: false }]
    expect(recall([part], 'trees', next(['A', 'B']), now)).toEqual({
      ...{ mapping: ['forest', null], notInSheet: [], answers, places },
    })
  })
})
