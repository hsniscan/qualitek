import { describe, expect, it } from 'vitest'
import type { TableColumn } from '../../api/views-client.ts'
import { canPaste } from './can-paste.ts'
import { NO_ANSWERS } from './answers.ts'
import { keepPaste, pastesOf } from './memory.ts'
import {
  kept,
  laidOut,
  openSheet,
  withColumn,
  withHeadingRows,
  withPartMissing,
  type Before,
  type Block,
  type Sheet,
} from './sheet.ts'
import { targetsOf } from './targets.ts'
import { FOREST, PLOT, target, TREE } from './test-sheet.ts'

// One paste from the clipboard to the question what goes where (decision 0027, sections 2 and 5).

const NOTE = target('note', 'Note')
const GIRTH = target('girth', 'Girth', { type: 'number', unit: 'cm' })
const CLOSED = target('age', 'Age', { type: 'number' }, { canWrite: false })
const TREES = [FOREST, PLOT, TREE, NOTE, GIRTH, CLOSED]
const NOTHING: Before = { table: 'trees', pastes: [] }

const block = (...rows: readonly (readonly string[])[]): Block => {
  const width = rows[0]?.length ?? 0
  return { kind: 'block', rows, width, copiedWidth: width }
}
const NAMED = block(
  ['Forest', 'Plot', 'Tree no', 'Remark', 'Age'],
  ['F1', 'P1', '1', 'dry', '80'],
  ['F1', 'P1', '2', '', '90'],
)
const goes = ({ mapping }: Sheet): readonly (string | null)[] => mapping

describe('a block with headings', () => {
  it('goes where its names say, and nowhere else', () => {
    const sheet = openSheet(NAMED, TREES, NOTHING)
    expect(sheet.headingRows).toBe(1)
    expect(goes(sheet)).toEqual(['forest', 'plot', 'tree', null, null])
    expect(sheet.origins).toEqual(['name', 'name', 'name', null, null])
    expect(sheet.why).toEqual([null, null, null, 'no_such_column', 'not_writable'])
    const { data, number, columns } = laidOut(sheet, TREES)
    expect(data.kind === 'rows' && data.rows.map(({ row }) => row)).toEqual([2, 3])
    expect(number).toEqual({ kind: 'ready' })
    expect(columns.map(({ path }) => path)).toEqual(['forest', 'plot', 'tree'])
  })

  it('keeps what the person chose when the headings are others', () => {
    const chosen = withColumn(openSheet(NAMED, TREES, NOTHING), 3, 'note', TREES)
    expect(chosen.origins[3]).toBe('person')
    const without = withHeadingRows(chosen, 0, TREES, NOTHING)
    expect(goes(without)).toEqual([null, null, null, 'note', null])
    expect(without.headings).toBeNull()
    const again = withHeadingRows(without, 1, TREES, NOTHING)
    expect(goes(again)).toEqual(['forest', 'plot', 'tree', 'note', null])
    // one that was taken away by hand is not brought back
    const away = withColumn(again, 1, null, TREES)
    expect(goes(withHeadingRows(away, 1, TREES, NOTHING))[1]).toBeNull()
    // and what was chosen by hand is not given away a second time by a name
    const other = withColumn(withColumn(again, 0, null, TREES), 3, 'forest', TREES)
    expect(goes(withHeadingRows(other, 1, TREES, NOTHING))).toEqual([
      ...[null, 'plot', 'tree', 'forest', null],
    ])
  })

  it('leaves a name open whose place the person gave to another column', () => {
    const bare = withHeadingRows(openSheet(NAMED, TREES, NOTHING), 0, TREES, NOTHING)
    const chosen = withColumn(bare, 3, 'forest', TREES)
    expect(goes(withHeadingRows(chosen, 1, TREES, NOTHING))).toEqual([
      ...[null, 'plot', 'tree', 'forest', null],
    ])
  })

  it('never sends two columns to one place, nor one to where nobody may write', () => {
    const sheet = openSheet(NAMED, TREES, NOTHING)
    expect(withColumn(sheet, 3, 'tree', TREES)).toBe(sheet)
    expect(withColumn(sheet, 3, 'age', TREES)).toBe(sheet)
    expect(withColumn(sheet, 3, 'nowhere', TREES)).toBe(sheet)
  })
})

describe('a block without headings', () => {
  const BARE = block(['F1', '1', 'dry'], ['F1', '2', 'wet'])

  it('goes nowhere until somebody says where', () => {
    const sheet = openSheet(BARE, TREES, NOTHING)
    expect(sheet.headingRows).toBe(0)
    expect(goes(sheet)).toEqual([null, null, null])
    expect(laidOut(sheet, TREES).number).toEqual({ kind: 'missing', paths: ['forest', 'tree'] })
  })

  it('needs a word on the part of the number a record may be without', () => {
    const [first, both] = [
      withColumn(openSheet(BARE, TREES, NOTHING), 0, 'forest', TREES),
      withColumn(withColumn(openSheet(BARE, TREES, NOTHING), 0, 'forest', TREES), 1, 'tree', TREES),
    ]
    expect(laidOut(first, TREES).number.kind).toBe('missing')
    expect(laidOut(both, TREES).number).toEqual({ kind: 'not_said', paths: ['plot'] })
    const said = withPartMissing(both, 'plot', true)
    expect(laidOut(said, TREES).number).toEqual({ kind: 'ready' })
    expect(laidOut(withPartMissing(said, 'plot', false), TREES).number.kind).toBe('not_said')
  })

  it('goes where the part before it went, and says so', () => {
    const first = withPartMissing(
      withColumn(withColumn(openSheet(BARE, TREES, NOTHING), 0, 'forest', TREES), 1, 'tree', TREES),
      'plot',
      true,
    )
    const before = { table: 'trees', pastes: [kept(first, 'trees')] }
    const next = openSheet(block(['F2', '8', 'x']), TREES, before)
    expect(goes(next)).toEqual(['forest', 'tree', null])
    expect(next.origins).toEqual(['before', 'before', null])
    expect(next.notInSheet).toEqual(['plot'])
    // nor into another table, nor from one that was copied less wide
    expect(goes(openSheet(block(['F2', '8', 'x']), TREES, { ...before, table: 'woods' }))).toEqual([
      ...[null, null, null],
    ])
    expect(goes(openSheet(block(['F2', '8']), TREES, before))).toEqual([null, null])
  })
})

describe('what was said of a column of the worksheet', () => {
  const DAY = target('day', 'Day', { type: 'date' })
  const DAYS = [FOREST, PLOT, TREE, DAY]
  const TWO = block(['Forest', 'Tree no', 'D1', 'D2'], ['F1', '1', '03.04.2026', '05/06/2026'])
  const given = { choice: 'day', basis: 'x' } as const
  /** The first column of days, with all that can be said of it. */
  const answered = (): Sheet => ({
    ...withColumn(openSheet(TWO, DAYS, NOTHING), 2, 'day', DAYS),
    answers: {
      dateOrder: { day: given, felled: given },
      decimalSign: { day: { choice: ',', basis: 'x' } },
      percent: { day: { choice: 'share', basis: 'x' } },
      emptyPart: { day: { choice: 'none', basis: 'x' } },
      nothing: { choice: 'empty', words: ['-'], columns: ['forest', 'day'] },
      skipped: { day: 'x', felled: 'x' },
    },
  })
  const FORGOTTEN = {
    ...{ dateOrder: { felled: given }, decimalSign: {}, percent: {}, emptyPart: {} },
    nothing: { choice: 'empty', words: ['-'], columns: ['forest'] },
    skipped: { felled: 'x' },
  }

  it('is not said of another one that takes its place', () => {
    const none = withColumn(answered(), 2, null, DAYS)
    expect(withColumn(none, 3, 'day', DAYS).answers).toEqual(FORGOTTEN)
  })

  it('is still said of it when it comes back to its place', () => {
    const none = withColumn(answered(), 2, null, DAYS)
    expect(withColumn(none, 2, 'day', DAYS).answers).toBe(none.answers)
    expect(none.answers).toEqual(answered().answers)
  })

  it('stays with other headings, and goes where they put another column there', () => {
    const named = block(['Forest', 'Tree no', 'Day', 'x'], ['F1', '1', 'x', 'Day'], ['F1', '2'])
    const first = { ...openSheet(named, DAYS, NOTHING), answers: answered().answers }
    expect(first.mapping[2]).toBe('day')
    const bare = withHeadingRows(first, 0, DAYS, NOTHING)
    expect(bare.answers).toBe(first.answers)
    expect(withHeadingRows(bare, 1, DAYS, NOTHING).answers).toBe(first.answers)
    const chosen = withColumn(bare, 3, 'day', DAYS)
    expect(chosen.answers).toEqual(FORGOTTEN)
  })

  it('goes to the next part with its column, and to no other column there', () => {
    const before = { table: 'trees', pastes: [kept(answered(), 'trees')] }
    const next = openSheet(TWO, DAYS, before)
    expect(next.answers).toEqual(answered().answers)
    const other = withColumn(withColumn(next, 2, null, DAYS), 3, 'day', DAYS)
    expect(other.answers).toEqual(FORGOTTEN)
    // also where the first part was left without the column
    const left = kept(withColumn(answered(), 2, null, DAYS), 'trees')
    const later = openSheet(TWO, DAYS, { table: 'trees', pastes: [left] })
    expect(withColumn(later, 3, 'day', DAYS).answers).toEqual(FORGOTTEN)
  })
})

describe('a part of the number the worksheet was said not to have', () => {
  const BLOCK = block(['Forest', 'SPL', 'Tree no'], ['F1', 'P1', '1'])
  const missing = withPartMissing(openSheet(BLOCK, TREES, NOTHING), 'plot', true)

  it('is there once a column is chosen for it, also in the next part', () => {
    expect(missing.notInSheet).toEqual(['plot'])
    const chosen = withColumn(missing, 1, 'plot', TREES)
    expect(chosen.notInSheet).toEqual([])
    expect(kept(chosen, 'trees').notInSheet).toEqual([])
    expect(laidOut(withColumn(chosen, 1, null, TREES), TREES).number.kind).toBe('not_said')
  })

  it('is there once a heading names it', () => {
    const named = openSheet(NAMED, TREES, NOTHING)
    const bare = withPartMissing(withHeadingRows(named, 0, TREES, NOTHING), 'plot', true)
    expect(bare.notInSheet).toEqual(['plot'])
    expect(withHeadingRows(bare, 1, TREES, NOTHING).notInSheet).toEqual([])
  })
})

describe('what is remembered', () => {
  const paste = kept(openSheet(NAMED, TREES, NOTHING), 'trees')

  it('is that of one person: with the next one it is gone', () => {
    keepPaste('ada', paste)
    expect(pastesOf('ada')).toEqual([paste])
    expect(pastesOf('ben')).toEqual([])
    expect(pastesOf('ada')).toEqual([])
  })

  it('has no cell of what was copied', () => {
    expect(paste.answers).toBe(NO_ANSWERS)
    expect(JSON.stringify(paste)).not.toMatch(/dry|80|90/)
  })
})

describe('the columns of a table', () => {
  const column = (path: string, more: Partial<TableColumn> = {}): TableColumn => ({
    ...{ path, label: { tr: path }, name: { tr: `${path} adı` }, type: 'text' },
    ...more,
  })
  const write = { field: 'x', required: false }

  it('are targets with the rules the server says of them', () => {
    const columns = [
      column('no', { key: true, keyPlace: 1, write: { ...write, required: true, max: 20 } }),
      column('wood', { type: 'link', key: true, keyPlace: 0, optional: true }),
      column('kind', { type: 'choice', list: 'kinds', write: { ...write, many: true } }),
      column('girth', { type: 'number', unit: 'cm', write: { ...write, min: 0, decimals: 1 } }),
      column('crew', { type: 'link', write: { ...write, link: true, through: true } }),
      column('sum', { type: 'number', write, later: 'computed' }),
    ]
    const kinds = [{ id: 'a', label: { tr: 'A' }, active: false }]
    const found = targetsOf({ columns, lists: { kinds } })
    expect(found.map(({ path, canWrite, key }) => [path, canWrite, key])).toEqual([
      ['no', true, { place: 1, isOptional: false }],
      ['wood', false, { place: 0, isOptional: true }],
      ['kind', true, undefined],
      ['girth', true, undefined],
      ['crew', false, undefined],
      ['sum', false, undefined],
    ])
    expect(found.map(({ rule }) => rule).slice(0, 4)).toEqual([
      { type: 'text', required: true, max: 20, inKey: true },
      { type: 'link', required: false, inKey: true },
      { type: 'choice', required: false, many: true, options: kinds },
      { type: 'number', required: false, unit: 'cm', min: 0, decimals: 1 },
    ])
  })

  it('take what is pasted where they have a number and the person writes something', () => {
    const [no, note] = [column('no', { key: true, keyPlace: 0 }), column('note', { write })]
    const can = (edit: 'inline' | 'form' | 'none', ...columns: TableColumn[]): boolean =>
      canPaste({ edit, columns })
    expect(can('inline', no, note)).toBe(true)
    expect(can('form', no, note)).toBe(false)
    expect(can('inline', note)).toBe(false)
    expect(can('inline', no, column('note'))).toBe(false)
    expect(can('inline', no, column('sum', { write, later: 'computed' }))).toBe(false)
  })
})
