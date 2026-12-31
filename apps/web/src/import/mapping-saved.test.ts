import { describe, expect, it } from 'vitest'
import type { CompareAnswer, MappingDocument, SavedMapping } from '../api/imports-schema.ts'
import type { TableColumn } from '../api/views-client.ts'
import type { Heading } from '../grid/paste/headings.ts'
import { mergedOver } from './mapping-document.ts'
import { headerHash, identitiesOf } from './mapping-identity.ts'
import type { CellValue } from './read/contract.ts'
import { SheetWork, type MappingView, type WorkSetup } from './sheet-work.ts'
import { bookOf, COLUMNS, FILE, HEADINGS, SETUP, trees } from './test-import.ts'

// What an upload keeps of its mapping and what the next one makes of it, in the Worker (decision 0034 §6; X28, X30).

type Cells = readonly CellValue[]
type Rows = readonly (Cells | null)[]

/** The table with a report no, a day and a result of each side. */
const side = (item: string, name: string, more: Partial<TableColumn> = {}): TableColumn[] =>
  ['report', 'day', 'result'].map((field) => ({
    ...{ path: `${item}.${field}`, label: { en: field }, name: { en: `${name}, ${field}` } },
    ...{ type: 'text', write: { field: `sides.${field}`, item, required: false }, ...more },
  }))
const SIDES: WorkSetup = {
  ...SETUP,
  table: {
    ...SETUP.table,
    columns: [
      ...COLUMNS.filter(({ path }) => path === 'forest' || path === 'tree'),
      ...side('r', 'R'),
      ...side('u', 'U'),
      ...side('p', 'P'),
    ],
  },
}
const block = (name: string): Cells => [`${name} Request`, 'Report No', 'Date', 'Result']
const values = (name: string): Cells => ['q', `${name}-no`, `${name}-day`, `${name}-ok`]
const plain = (name: string): Cells => block(name).slice(1)
const plainValues = (name: string): Cells => values(name).slice(1)
const file = (heading: Cells, row: Cells): Rows => [
  ['Forest', 'Tree no', ...heading],
  ['F-1', 'T1', ...row],
]

let made = 0
async function openWith(
  rows: Rows,
  saved: readonly SavedMapping[] = [],
  setup: WorkSetup = SETUP,
): Promise<{ readonly work: SheetWork; readonly mapping: MappingView }> {
  const work = new SheetWork(bookOf(rows))
  await work.openFile(FILE, setup)
  await work.readSheet(0)
  return { work, mapping: await work.recognise(saved) }
}
/** As the server gives it back. */
async function keep(work: SheetWork, name = 'trees.xlsx'): Promise<SavedMapping> {
  const kept = await work.mappingToKeep(null)
  if (kept === null) throw new Error('nothing to keep')
  made += 1
  const { headerHash: hash, document, own } = kept
  const saved = {
    ...{ id: own?.id ?? `m-${String(made)}`, name, sheetName: null, headerHash: hash },
    ...{ usedAt: '2026-12-31T09:00:00Z', version: (own?.version ?? 0) + 1, document },
  }
  work.mappingKept(saved)
  return JSON.parse(JSON.stringify(saved)) as SavedMapping
}
/** Every column of `heading` goes where `paths` says; null: nowhere. */
async function matched(
  heading: Cells,
  row: Cells,
  paths: readonly (string | null)[],
): Promise<SavedMapping> {
  const { work } = await openWith(file(heading, row), [], SIDES)
  paths.forEach((path, at) => work.setColumn(at + 2, path))
  return keep(work)
}
const to = (item: string): readonly string[] => [`${item}.report`, `${item}.day`, `${item}.result`]
const A = [...block('RT'), ...block('UT')]
const A_VALUES = [...values('RT'), ...values('UT')]
const A_PATHS = [null, ...to('r'), null, ...to('u')]
/** Name of the heading and where it goes, of the columns that are asked about because they come more than once. */
const askedIn = (mapping: MappingView): readonly string[] =>
  mapping.columns.filter(({ isTwice }) => isTwice).map(({ name }) => name)
const cellsOf = (work: SheetWork): Record<string, unknown> => {
  work.startCompare()
  const { rows } = JSON.parse(work.nextCompare(null, 400)?.text ?? '') as {
    rows: { cells: Record<string, unknown> }[]
  }
  return rows[0]?.cells ?? {}
}
const THREE = ['Report No', 'Date', 'Result']

describe('a heading that comes more than once (X28)', () => {
  it('A: is asked about when the blocks change places, all of it', async () => {
    const saved = await matched(A, A_VALUES, A_PATHS)
    const { work, mapping } = await openWith(
      file([...block('UT'), ...block('RT')], [...values('UT'), ...values('RT')]),
      [saved],
      SIDES,
    )
    expect(mapping).toMatchObject({ isReady: false, known: { kind: 'exact', goesOn: false } })
    expect(askedIn(mapping)).toEqual([...THREE, ...THREE])
    expect(mapping.columns.slice(3, 6).map(({ path }) => path)).toEqual([null, null, null])
    // What it was the last time is told, and not chosen.
    expect(mapping.columns.slice(2).map(({ last }) => last?.path)).toEqual([
      ...[undefined, ...to('u'), undefined, ...to('r')],
    ])
    expect(Object.keys(cellsOf(work))).toEqual(['forest', 'tree'])
  })

  it('B: is asked about where no heading between the blocks tells them apart, though the heading is the same', async () => {
    const heading = [...plain('RT'), ...plain('UT')]
    const saved = await matched(
      heading,
      [...plainValues('RT'), ...plainValues('UT')],
      [...to('r'), ...to('u')],
    )
    const { mapping } = await openWith(
      file(heading, [...plainValues('UT'), ...plainValues('RT')]),
      [saved],
      SIDES,
    )
    expect(mapping.known?.goesOn).toBe(false)
    expect(askedIn(mapping)).toEqual([...THREE, ...THREE])
    expect(mapping.open).toHaveLength(6)
  })

  it('C: is asked about when another block comes before', async () => {
    const saved = await matched(A, A_VALUES, A_PATHS)
    const { mapping } = await openWith(
      file([...block('PT'), ...A], [...values('PT'), ...A_VALUES]),
      [saved],
      SIDES,
    )
    expect(mapping.known?.kind).toBe('part')
    expect(askedIn(mapping)).toEqual([...THREE, ...THREE, ...THREE])
    // Of the others only the new one.
    expect(mapping.columns.filter(({ isNew }) => isNew).map(({ name }) => name)).toEqual([
      'PT Request',
    ])
  })

  it('D: is asked about where one block comes and another goes, and the heading stays the same', async () => {
    const heading = [...plain('RT'), ...plain('UT')]
    const saved = await matched(
      heading,
      [...plainValues('RT'), ...plainValues('UT')],
      [...to('r'), ...to('u')],
    )
    const { mapping } = await openWith(
      file(heading, [...plainValues('PT'), ...plainValues('RT')]),
      [saved],
      SIDES,
    )
    expect(askedIn(mapping)).toEqual([...THREE, ...THREE])
    expect(mapping.columns.slice(2).every(({ path }) => path === null)).toBe(true)
  })

  it('E: is not asked about when the same file comes again', async () => {
    const saved = await matched(A, A_VALUES, A_PATHS)
    const { work, mapping } = await openWith(file(A, A_VALUES), [saved], SIDES)
    expect(mapping).toMatchObject({ isReady: true, known: { goesOn: true, name: 'trees.xlsx' } })
    expect(cellsOf(work)).toMatchObject({
      ...{ 'r.report': { value: 'RT-no' }, 'u.report': { value: 'UT-no' } },
      ...{ 'r.day': { value: 'RT-day' }, 'u.result': { value: 'UT-ok' } },
    })
  })

  it('F: is not asked about where the upper heading comes once, and each value goes to its own column', async () => {
    const two = (first: string, second: string): Rows => [
      ['Forest', 'Tree no', first, null, null, second, null, null],
      [null, null, ...THREE, ...THREE],
      ['F-1', 'T1', ...plainValues(first), ...plainValues(second)],
    ]
    const { work: before } = await openWith(two('RT', 'UT'), [], SIDES)
    before.setHeading({ first: 0, rows: 2 })
    ;[...to('r'), ...to('u')].forEach((path, at) => before.setColumn(at + 2, path))
    const { work, mapping } = await openWith(two('UT', 'RT'), [await keep(before)], SIDES)
    expect(mapping).toMatchObject({ known: { goesOn: true }, open: [] })
    expect(cellsOf(work)).toMatchObject({
      ...{ 'r.report': { value: 'RT-no' }, 'r.day': { value: 'RT-day' } },
      ...{ 'u.report': { value: 'UT-no' }, 'u.result': { value: 'UT-ok' } },
    })
  })

  it('is asked about also when it came once before, or comes only once now', async () => {
    const one = await matched(['Report No', 'Colour'], ['a', 'b'], ['r.report', null])
    const twice = await openWith(
      file(['Report No', 'Colour', 'Report No'], ['a', 'b', 'c']),
      [one],
      SIDES,
    )
    expect(askedIn(twice.mapping)).toEqual(['Report No', 'Report No'])
    const both = await matched(A, A_VALUES, A_PATHS)
    const single = await openWith(
      file([...A.slice(0, 5), ...A.slice(6)], [...A_VALUES.slice(0, 5), ...A_VALUES.slice(6)]),
      [both],
      SIDES,
    )
    expect(askedIn(single.mapping)).toEqual([...THREE, 'Date', 'Result'])
    expect(single.mapping.columns[3]?.path).toBeNull()
  })

  it('is asked about when a column comes between it and the heading it is known by', async () => {
    const saved = await matched(A, A_VALUES, A_PATHS)
    const { mapping } = await openWith(
      file(
        [...A.slice(0, 1), null, ...A.slice(1)],
        [...A_VALUES.slice(0, 1), 'x', ...A_VALUES.slice(1)],
      ),
      [saved],
      SIDES,
    )
    expect(askedIn(mapping)).toHaveLength(6)
  })
})

describe('a file that was here before (X28)', () => {
  const OTHER: Cells = ['Forest', 'Tree no', 'Colour', 'Tall', 'Kind']
  const ROW: Cells = ['F-1', 'T1', 'red', 3, 'Oak']
  const savedOther = async (): Promise<SavedMapping> => {
    const { work } = await openWith([OTHER, ROW])
    work.setColumn(3, 'height')
    return keep(work)
  }

  it('goes on at once, also when its columns have changed places', async () => {
    const saved = await savedOther()
    const swap = (cells: Cells): Cells => [3, 1, 4, 0, 2].map((at) => cells[at] ?? null)
    const { work, mapping } = await openWith([swap(OTHER), swap(ROW)], [saved])
    expect(mapping.known).toMatchObject({ kind: 'exact', goesOn: true })
    expect(cellsOf(work)).toMatchObject({ height: { value: 3 }, kind: { value: 'oak' } })
  })

  it('is known also where the headings are none of the table, and stand under a title', async () => {
    const names: Cells = ['a', 'b', 'c']
    const before = await openWith([['Trees'], names, ['F-1', 'T1', 3]])
    before.work.setHeading({ first: 1, rows: 1 })
    ;['forest', 'tree', 'height'].forEach((path, at) => before.work.setColumn(at, path))
    const saved = await keep(before.work)
    const { mapping } = await openWith([['Trees'], ['June'], names, ['F-1', 'T1', 3]], [saved])
    expect(mapping).toMatchObject({ place: { first: 2, rows: 1 }, known: { goesOn: true } })
  })

  it('asks about a new column only', async () => {
    const saved = await savedOther()
    const { mapping } = await openWith(
      [
        [...OTHER, 'Bark'],
        [...ROW, 'x'],
      ],
      [saved],
    )
    expect(mapping.known).toMatchObject({ kind: 'part', goesOn: false })
    expect(mapping.columns.filter(({ isNew }) => isNew).map(({ name }) => name)).toEqual(['Bark'])
    expect(mapping.columns[3]).toMatchObject({ path: 'height', isSaid: true })
  })

  it('is not known by less than eight headings in ten', async () => {
    const saved = await savedOther()
    const { mapping } = await openWith([['Forest', 'Tree no', 'Tall', 'x'], ROW], [saved])
    expect(mapping.known).toBeNull()
    expect(mapping.columns[2]?.path).toBeNull()
  })

  it('asks about a column without a heading that has values by now', async () => {
    const saved = await savedOther()
    const { mapping } = await openWith(
      [
        [...OTHER, null],
        [...ROW, 'x'],
      ],
      [saved],
    )
    expect(mapping.known).toMatchObject({ kind: 'exact', goesOn: false })
    expect(mapping.columns[5]?.isNew).toBe(true)
  })

  it('lives beside another layout; where two have the same headings the person chooses', async () => {
    const [first, second] = [await savedOther(), await savedOther()]
    const third = await openWith([HEADINGS, ...trees(1)])
    const all = [first, { ...second, name: 'other.xlsx' }, await keep(third.work)]
    expect((await openWith([HEADINGS, ...trees(1)], all)).mapping.known?.goesOn).toBe(true)
    const { work, mapping } = await openWith([OTHER, ROW], all)
    expect(mapping).toMatchObject({ isReady: false, known: { kind: 'several', goesOn: false } })
    expect(mapping.known?.among.map(({ id }) => id)).toEqual([first.id, second.id])
    expect(mapping.columns[3]?.path).toBeNull()
    expect(work.useMapping(second.id)).toMatchObject({
      known: { kind: 'exact', name: 'other.xlsx', goesOn: true },
    })
    expect((await work.mappingToKeep(null))?.own?.id).toBe(second.id)
    expect(work.useMapping(null)).toMatchObject({ known: null, isReady: true })
    expect((await work.mappingToKeep(null))?.own).toBeNull()
  })

  it('is kept over its own mapping, and another layout beside it', async () => {
    const saved = await savedOther()
    const same = await openWith([OTHER, ROW], [saved])
    expect((await same.work.mappingToKeep(null))?.own).toMatchObject({ id: saved.id, version: 1 })
    const more = await openWith(
      [
        [...OTHER, 'Bark'],
        [...ROW, 'x'],
      ],
      [saved],
    )
    expect((await more.work.mappingToKeep(null))?.own).toBeNull()
    // Without a heading there is nothing to know it by.
    same.work.setHeading({ first: 0, rows: 0 })
    expect(await same.work.mappingToKeep(null)).toBeNull()
  })
})

describe('what is asked about once more', () => {
  const HEAD: Cells = ['Forest', 'Tree no', 'By']
  const ROW: Cells = ['F-1', 'T1', 'Ann']
  const savedBy = async (path: string): Promise<SavedMapping> => {
    const { work } = await openWith([HEAD, ROW])
    work.setColumn(2, path)
    return keep(work)
  }
  const tableWith = (
    change: (columns: readonly TableColumn[]) => readonly TableColumn[],
  ): WorkSetup => ({
    ...SETUP,
    table: { ...SETUP.table, columns: change(COLUMNS) },
  })

  it('a place that is called otherwise now, and a column that is gone or closed (X30)', async () => {
    const renamed = tableWith((columns) =>
      columns.map((one) =>
        one.path === 'keepers[0]' ? { ...one, name: { tr: 'Bekçi', en: 'Guard' } } : one,
      ),
    )
    const saved = await savedBy('keepers[0]')
    expect((await openWith([HEAD, ROW], [saved])).mapping.known?.goesOn).toBe(true)
    const { work, mapping } = await openWith([HEAD, ROW], [saved], renamed)
    expect(mapping).toMatchObject({ isReady: false, open: [2], known: { goesOn: false } })
    expect(mapping.columns[2]).toMatchObject({ path: null, isAgain: true })
    expect(mapping.columns[2]?.last?.place).toContain('Keeper 1')
    expect(work.setColumn(2, 'keepers[0]').isReady).toBe(true)

    const gone = tableWith((columns) => columns.filter(({ path }) => path !== 'height'))
    const { mapping: other } = await openWith([HEAD, ROW], [await savedBy('height')], gone)
    expect(other).toMatchObject({ isReady: false, open: [2] })
  })

  it('a heading that went nowhere, and that a new column of the table is called by now (X30)', async () => {
    const { work } = await openWith([HEAD, ROW])
    const saved = await keep(work)
    const added = tableWith((columns) => [
      ...columns,
      {
        ...(columns.find(({ path }) => path === 'height') as TableColumn),
        path: 'by',
        name: { en: 'By' },
      },
    ])
    const { mapping } = await openWith([HEAD, ROW], [saved], added)
    expect(mapping.columns[2]).toMatchObject({ path: 'by', isNew: true })
    expect(mapping.known?.goesOn).toBe(false)
    // Where the person said that it goes nowhere, it stays so.
    work.setColumn(2, null)
    expect((await openWith([HEAD, ROW], [await keep(work)], added)).mapping.known?.goesOn).toBe(
      true,
    )
  })

  it('what is only suggested (X29)', async () => {
    const saved = await savedBy('height')
    const document: MappingDocument = {
      ...saved.document,
      columns: saved.document.columns.map((one) =>
        one.name === 'By' ? { ...one, origin: 'suggested' } : one,
      ),
      answers: [
        {
          path: 'keepers[0]',
          question: 'which',
          seen: '["ann","one",["a","b"]]',
          answer: 'a',
          origin: 'suggested',
        },
      ],
    }
    const { work, mapping } = await openWith([HEAD, ROW], [{ ...saved, document }])
    expect(mapping.columns[2]).toMatchObject({ path: null, isNew: true })
    expect(mapping.known?.goesOn).toBe(false)
    work.startCompare()
    work.nextCompare(null, 400)
    work.compared([manyOf(2, 'keepers[0]', 'Ann', ['a', 'b'])])
    expect(work.settle().many[0]?.chosen).toBeNull()
  })

  it('a column of which the person was not told that it is closed to them (X29)', async () => {
    const saved = await savedBy('height')
    const document = {
      ...saved.document,
      columns: saved.document.columns.filter(({ name }) => name !== 'By'),
    }
    const { work, mapping } = await openWith([HEAD, ROW], [{ ...saved, document }])
    expect(mapping.columns[2]).toMatchObject({ path: null, isNew: true })
    // They say that it goes nowhere. Whoever sees the other row goes by that one.
    work.setColumn(2, null)
    const own = await keep(work)
    const both = {
      ...own.document,
      columns: [
        ...own.document.columns,
        ...saved.document.columns.filter(({ name }) => name === 'By'),
      ],
    }
    const { mapping: other } = await openWith([HEAD, ROW], [{ ...own, document: both }])
    expect(other.columns[2]?.path).toBe('height')
    expect(other.known?.goesOn).toBe(true)
  })
})

const manyOf = (
  row: number,
  path: string,
  text: string,
  ids: string[],
  party: string | null = 'one',
): CompareAnswer => ({
  ...{ row, links: {}, texts: {}, many: [{ path, text, ids }], kept: [], doubts: [] },
  ...{ is: 'new', similar: [], party },
})

describe('the answers', () => {
  const HEAD: Cells = ['Forest', 'Tree no', 'Planted', 'Keeper 1']
  const rows = (...days: readonly string[]): Rows => [
    HEAD,
    ...days.map((day, at): Cells => ['F-1', `T${String(at + 1)}`, day, 'Ann']),
  ]

  it('count where the question is the same, and are told beside another one', async () => {
    const { work } = await openWith(rows('03.04.2026', '05.06.2026'))
    expect(work.questions()).toMatchObject({ isReady: false, before: [{ isKnown: false }] })
    work.answer(0, 'month')
    const saved = await keep(work)
    const again = await openWith(rows('03.04.2026', '05.06.2026'), [saved])
    expect(again.work.questions()).toMatchObject({
      ...{ isReady: true, before: [{ isKnown: true, last: 'month' }] },
    })
    // A year of two digits makes it another question.
    const other = await openWith(rows('03.04.26', '05.06.2026'), [saved])
    const { questions, before, isReady } = other.work.questions()
    expect(questions).toHaveLength(1)
    expect({ isReady, before }).toEqual({
      ...{ isReady: false, before: [{ isKnown: false, last: 'month' }] },
    })
  })

  it('of a column say nothing of another one that goes there now', async () => {
    const { work } = await openWith(rows('03.04.2026', '05.06.2026'))
    work.answer(0, 'month')
    const saved = await keep(work)
    const heading: Cells = ['Forest', 'Tree no', 'Seeded', 'Keeper 1', 'Planted on']
    const document = {
      ...saved.document,
      // So that enough of it is there.
      columns: saved.document.columns.map((one) =>
        one.name === 'Planted' ? { ...one, name: 'Kept', path: 'planted' } : one,
      ),
    }
    const extra = [
      ...document.columns,
      { ...(document.columns[1] as never as object), name: 'Seeded', path: null, origin: 'name' },
    ]
    const { work: next } = await openWith(
      [heading, ['F-1', 'T1', null, 'Ann', '03.04.2026'], ['F-1', 'T2', null, 'Ann', '05.06.2026']],
      [{ ...saved, document: { ...document, columns: extra as never } }],
    )
    next.setColumn(4, 'planted')
    expect(next.questions().isReady).toBe(false)
  })

  it('keep which record a text means, for the same company and the same records only', async () => {
    const asks = (work: SheetWork, ids: string[], party: string | null): string | null => {
      work.startCompare()
      work.nextCompare(null, 400)
      work.compared([manyOf(2, 'keepers[0]', 'Ann', ids, party)])
      const [row] = [work.nextCompare(null, 400)]
      if (row === null) return null
      const { rows: sent } = JSON.parse(row.text) as {
        rows: { cells: Record<string, { value?: string }> }[]
      }
      return sent[0]?.cells['keepers[0]']?.value ?? null
    }
    const file2 = rows('2026-04-03')
    const { work } = await openWith(file2)
    expect(asks(work, ['a', 'b'], 'one')).toBeNull()
    work.choose(work.settle().many[0]?.key ?? '', 'b')
    const saved = await keep(work)
    expect(saved.document.values).toEqual([
      { path: 'keepers[0]', text: 'Ann', to: 'b', origin: 'person' },
    ])
    const next = async (ids: string[], party: string | null): Promise<string | null> =>
      asks((await openWith(file2, [saved])).work, ids, party)
    expect(await next(['b', 'a'], 'one')).toBe('b')
    expect(await next(['a', 'b'], 'two')).toBeNull()
    expect(await next(['a', 'b', 'c'], 'one')).toBeNull()
    // The same text of another company is another record: the answers say which, and no value does.
    const more = rows('2026-04-03', '2026-04-04')
    const { work: two } = await openWith(more)
    two.startCompare()
    two.nextCompare(null, 400)
    two.compared([
      manyOf(2, 'keepers[0]', 'Ann', ['a', 'b'], 'one'),
      manyOf(3, 'keepers[0]', 'Ann', ['a', 'b'], 'two'),
    ])
    for (const [i, id] of ['a', 'b'].entries()) two.choose(two.settle().many[i]?.key ?? '', id)
    const both = (await keep(two)).document
    expect(both.answers.map(({ answer }) => answer)).toEqual(['a', 'b'])
    expect(both.values).toEqual([])
    // The record is not open to this person.
    expect(await next(['a'], 'one')).toBeNull()
    expect(await next(['a', 'b'], null)).toBeNull()
  })
})

describe('keeping over what somebody else has left', () => {
  type Answer = MappingDocument['answers'][number]
  const column = (name: string, path: string | null): MappingDocument['columns'][number] => ({
    ...{ group: '', name, nth: 0, left: null, left_gap: null, right: null, right_gap: null },
    ...{ path, place: null, origin: 'person' },
  })
  const answer = (path: string, seen: string, said: string, question = 'date_order'): Answer => ({
    ...{ path, question, seen, answer: said, origin: 'person' as const },
  })
  const fix = {
    moves: [{ from: 'x', to: 'y' }],
    choices: null,
    answer: 'move',
    origin: 'person' as const,
  }
  const base: MappingDocument = {
    ...{ form: 1, header_rows: 1, values: [], fixes: [fix] },
    columns: [column('A', 'a'), column('B', 'b')],
    answers: [answer('a', 's', 'day'), answer('z', 's', 'day')],
  }

  it('changes only what this person changed, and leaves what the file does not speak of', () => {
    const theirs = {
      ...base,
      columns: [column('A', 'c'), column('B', 'b')],
      answers: [answer('a', 's', 'month'), answer('z', 's', 'day')],
    }
    const untouched = { ...base, fixes: [], answers: [answer('a', 's', 'day')] }
    expect(mergedOver(theirs, base, untouched)).toEqual(theirs)
    const mine = {
      ...untouched,
      columns: [column('A', 'a'), column('B', null)],
      answers: [answer('a', 't', 'year')],
    }
    const merged = mergedOver(theirs, base, mine)
    expect(merged.columns).toEqual(mine.columns)
    expect(merged.answers).toEqual([answer('z', 's', 'day'), answer('a', 't', 'year')])
    expect(merged.fixes).toEqual([fix])
  })

  it('drops an answer that was taken back, and one record for another', () => {
    const which = (of: string, id: string): Answer =>
      answer('a', JSON.stringify(['ann', of, ['i', 'j']]), id, 'which')
    const value = (to: string): MappingDocument['values'][number] => ({
      path: 'a',
      text: 'Ann',
      to,
      origin: 'person' as const,
    })
    const before = {
      ...base,
      answers: [answer('a', 's', 'skip', 'skip'), which('one', 'i'), which('two', 'i')],
      values: [value('i')],
    }
    const mine = {
      ...base,
      answers: [answer('a', 's', 'day'), which('one', 'j')],
      values: [value('j')],
    }
    const merged = mergedOver(before, before, mine)
    expect(merged.answers).toEqual([which('two', 'i'), answer('a', 's', 'day'), which('one', 'j')])
    // The other company still means the first one by it: only the answers say which is meant.
    expect(merged.values).toEqual([])
  })
})

describe('the headings of a file', () => {
  const plainHeadings = (...names: readonly string[]): readonly Heading[] =>
    names.map((name) => ({ name, above: '' }))
  it('have one hash in any order, without regard to capitals, and another one with each more', async () => {
    const hash = await headerHash(plainHeadings('Line', 'Date', 'Date'))
    expect(hash).toMatch(/^[0-9a-f]{64}$/u)
    expect(await headerHash(plainHeadings('DATE', 'line', 'Date', ''))).toBe(hash)
    expect(await headerHash(plainHeadings('Line', 'Date'))).not.toBe(hash)
    expect(await headerHash([{ name: 'Date', above: 'Line' }])).not.toBe(
      await headerHash([{ name: 'Line, Date', above: '' }]),
    )
    expect(await headerHash(plainHeadings('', ''))).toBeNull()
  })

  it('are known by the nearest ones that come once, only where they come more than once', () => {
    const [line, first, , second] = identitiesOf(plainHeadings('Line', 'Date', 'Weld', 'Date', ''))
    expect(line).toMatchObject({ left: null, right: null, nth: 0 })
    expect(first).toMatchObject({ left: '["","line"]', left_gap: 1, right: '["","weld"]', nth: 0 })
    expect(second).toMatchObject({ left: '["","weld"]', left_gap: 1, right: null, nth: 1 })
  })
})
