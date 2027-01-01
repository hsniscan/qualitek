import { describe, expect, it } from 'vitest'
import type { MappingDocument, SavedMapping } from '../api/imports-schema.ts'
import type { TableColumn, TableOption } from '../api/views-client.ts'
import { mergedOver } from './mapping-document.ts'
import type { CellValue } from './read/contract.ts'
import { SheetWork, type WorkSetup } from './sheet-work.ts'
import { openSpellings, SPELLINGS_ASKED, type SpellingsView } from './spelling-work.ts'
import {
  bookOf,
  COLUMNS,
  FILE,
  fakeServer,
  SETUP,
  sessionOf,
  type FakeServer,
} from './test-import.ts'

// Texts that are no option of the list of their column: asked once for each list, kept, and not asked again (decision
// 0034 §6; X28).

type Cells = readonly CellValue[]
type Rows = readonly Cells[]
const option = (id: string, name: string, active = true): TableOption => ({
  ...{ id, label: { tr: name, en: name }, active },
})
const check = (path: string, name: string, more: Partial<TableColumn> = {}): TableColumn => ({
  ...{ path, label: { en: name }, name: { en: name }, type: 'choice', list: 'checks' },
  ...{ write: { field: path, required: false }, ...more },
})
const setupWith = (checks: readonly TableOption[]): WorkSetup => ({
  ...SETUP,
  table: {
    ...SETUP.table,
    columns: [
      ...COLUMNS.filter(({ path }) => ['forest', 'tree'].includes(path)),
      ...[check('bark', 'Bark'), check('root', 'Root'), check('leaf', 'Leaf')],
      check('soil', 'Soil', { list: 'soils' }),
      check('mix', 'Mix', { write: { field: 'mix', required: false, many: true } }),
    ],
    lists: { checks: [...checks], soils: [option('clay', 'Clay')] },
  },
})
const GOOD = option('good', 'Good')
const CHECKS = setupWith([GOOD, option('bad', 'Bad')])
const HEAD: Cells = ['Forest', 'Tree no', 'Bark', 'Root', 'Soil', 'Mix']
const rowsOf = (...all: readonly Cells[]): Rows => [
  HEAD,
  ...all.map((row, at): Cells => ['F-1', `T${String(at + 1)}`, ...row]),
]
const ROWS = rowsOf(
  ['R', 'r ', 'Clay', null],
  ['Good', 'R', 'R', 'R'],
  ['ok', { error: '#N/A' }, null, null],
  ['-', { date: '2026-01-01' }, null, null],
)

async function openWith(
  rows: Rows,
  saved: readonly SavedMapping[] = [],
  setup = CHECKS,
): Promise<SheetWork> {
  const work = new SheetWork(bookOf(rows))
  await work.openFile(FILE, setup)
  await work.readSheet(0)
  await work.recognise(saved)
  return work
}
const spellings = (work: SheetWork): SpellingsView => work.questions().spellings
const say = (work: SheetWork, text: string, to: string | null, list = 0): void => {
  const one = spellings(work).lists[list]?.asked.find((each) => each.text === text)
  if (one === undefined) throw new Error(`${text} is not asked`)
  work.saySpelling(one.id, to)
}
const openTexts = (work: SheetWork): readonly string[] =>
  openSpellings(spellings(work)).map(({ text }) => text)
function cellsOf(work: SheetWork): readonly Record<string, unknown>[] {
  work.startCompare()
  const asked = JSON.parse(work.nextCompare(null, 400)?.text ?? '') as {
    rows: { cells: Record<string, unknown> }[]
  }
  return asked.rows.map(({ cells }) => cells)
}
async function keep(work: SheetWork): Promise<SavedMapping> {
  const kept = await work.mappingToKeep(null)
  if (kept === null) throw new Error('nothing to keep')
  return {
    ...{ id: 'm-1', name: 'trees.xlsx', sheetName: null, headerHash: kept.headerHash },
    ...{ usedAt: '2026-12-31T09:00:00Z', version: 1, document: kept.document },
  }
}
/** Everything in `ROWS` is answered. */
async function answered(): Promise<SavedMapping> {
  const work = await openWith(ROWS)
  say(work, 'R', 'bad')
  say(work, 'ok', null)
  say(work, '2026-01-01', null)
  say(work, 'R', null, 1)
  return keep(work)
}

describe('texts that are no option of the list', () => {
  it('are asked once for all columns of a list, with their cells, and none is suggested', async () => {
    const work = await openWith(ROWS)
    expect(work.questions().isReady).toBe(false)
    const { lists, misfits } = spellings(work)
    expect(misfits).toEqual([])
    expect(lists).toMatchObject([
      {
        ...{ paths: ['bark', 'root'], options: [{ id: 'good' }, { id: 'bad' }] },
        asked: [
          { text: 'R', cells: 3, said: null, isKnown: false },
          { text: 'ok', cells: 1, said: null },
          { text: '2026-01-01', cells: 1, said: null },
        ],
      },
      { paths: ['soil'], asked: [{ text: 'R', cells: 1, said: null }] },
    ])
  })

  it('are written as what was said of them, and stay as they are where that was said', async () => {
    const work = await openWith(ROWS)
    say(work, 'R', 'bad')
    say(work, 'ok', null)
    say(work, '2026-01-01', null)
    expect(work.questions().isReady).toBe(false)
    say(work, 'R', null, 1)
    expect(openTexts(work)).toEqual([])
    // What a sign for nothing means is a question of its own.
    expect(work.questions().questions.map(({ doubt }) => doubt.kind)).toEqual(['nothing'])
    work.answer(0, 'empty')
    expect(work.questions().isReady).toBe(true)
    expect(cellsOf(work)).toMatchObject([
      { bark: { value: 'bad' }, root: { value: 'bad' }, soil: { value: 'clay' } },
      // A cell that may hold several is not asked about.
      { bark: { value: 'good' }, root: { value: 'bad' }, soil: { text: 'R' }, mix: { text: 'R' } },
      { bark: { text: 'ok' } },
      { root: { text: '2026-01-01' } },
    ])
  })

  it('takes another answer, and no option that is not in the list', async () => {
    const work = await openWith(rowsOf(['R', null, null, null]))
    say(work, 'R', 'clay')
    expect(openTexts(work)).toEqual(['R'])
    say(work, 'R', 'good')
    say(work, 'R', 'bad')
    expect(cellsOf(work)).toMatchObject([{ bark: { value: 'bad' } }])
  })

  it('asks about the name of an option that is turned off', async () => {
    const setup = setupWith([GOOD, option('poor', 'Poor', false)])
    const work = await openWith(rowsOf(['Poor', null, null, null]), [], setup)
    expect(openTexts(work)).toEqual(['Poor'])
    expect(spellings(work).lists[0]?.options).toMatchObject([{ id: 'good' }])
  })

  it('asks about a text that two options fit', async () => {
    const setup = setupWith([option('good-1', 'Good one'), option('good-2', 'Good two')])
    const work = await openWith(rowsOf(['Good', null, null, null]), [], setup)
    expect(openTexts(work)).toEqual(['Good'])
    expect(work.questions().isReady).toBe(false)
    say(work, 'Good', 'good-2')
    expect(cellsOf(work)).toMatchObject([{ bark: { value: 'good-2' } }])
  })

  it('forgets what was said when another sheet is read', async () => {
    const rows = rowsOf(['R', null, null, null])
    const work = new SheetWork(bookOf(rows, rows))
    await work.openFile(FILE, CHECKS)
    await work.readSheet(0)
    say(work, 'R', 'bad')
    expect(openTexts(work)).toEqual([])
    await work.readSheet(1)
    expect(openTexts(work)).toEqual(['R'])
  })

  it('asks nothing of a column with too many of them, and says so', async () => {
    const many = (count: number): Rows =>
      rowsOf(...Array.from({ length: count }, (_, i): Cells => [`x${String(i)}`, 'R', null, null]))
    const most = await openWith(many(SPELLINGS_ASKED))
    expect(openTexts(most)).toHaveLength(SPELLINGS_ASKED + 1)
    expect(spellings(most).misfits).toEqual([])
    const over = await openWith(many(SPELLINGS_ASKED + 1))
    expect(openTexts(over)).toEqual(['R'])
    expect(spellings(over).misfits).toEqual([{ path: 'bark', texts: SPELLINGS_ASKED + 1 }])
    // It holds nobody up: those cells are written as they are.
    say(over, 'R', 'bad')
    expect(over.questions().isReady).toBe(true)
    expect(cellsOf(over)[0]).toMatchObject({ bark: { text: 'x0' }, root: { value: 'bad' } })
  })
})

describe('a column with too many of them', () => {
  const MANY = Array.from({ length: SPELLINGS_ASKED + 1 }, (_, i): Cells => [
    ...[`x${String(i)}`, null, null, null],
  ])
  const rows = rowsOf(['R', 'R', null, null], ...MANY)
  const misfits = [{ path: 'bark', texts: MANY.length + 1 }]

  it('has no cell written as what was said for another column', async () => {
    const work = await openWith(rows)
    expect(spellings(work)).toMatchObject({
      lists: [{ paths: ['root'], asked: [{ text: 'R', cells: 1 }] }],
      misfits,
    })
    say(work, 'R', 'bad')
    expect(cellsOf(work)[0]).toMatchObject({ bark: { text: 'R' }, root: { value: 'bad' } })
  })

  it('has none written as what was said in an earlier upload', async () => {
    const work = await openWith(rows, [await answered()])
    expect(spellings(work)).toMatchObject({
      lists: [{ paths: ['root'], asked: [{ text: 'R', cells: 1, said: { to: 'bad' } }] }],
      misfits,
    })
    expect(cellsOf(work)[0]).toMatchObject({ bark: { text: 'R' }, root: { value: 'bad' } })
  })
})

describe('the next file (X28)', () => {
  it('keeps what was said as values of the mapping, for every column of the list', async () => {
    const { document } = await answered()
    const of = (text: string): readonly unknown[] =>
      document.values.filter((one) => one.text === text).map(({ path, to }) => [path, to])
    expect(of('R')).toEqual([
      ...['bark', 'root', 'leaf'].map((path) => [path, 'bad']),
      ['soil', null],
    ])
    expect(of('ok').map((one) => (one as unknown[])[1])).toEqual([null, null, null])
    expect(new Set(document.values.map(({ origin }) => origin))).toEqual(new Set(['person']))
  })

  it('is asked only about a text that is new', async () => {
    const saved = await answered()
    const same = await openWith(ROWS, [saved])
    expect(openTexts(same)).toEqual([])
    expect(spellings(same).lists[0]?.asked[0]).toMatchObject({ said: { to: 'bad' }, isKnown: true })
    expect(cellsOf(same)[0]).toMatchObject({ bark: { value: 'bad' } })
    const other = await openWith(rowsOf(['R', 'A', null, null]), [saved])
    expect(openTexts(other)).toEqual(['A'])
  })

  it('takes another answer than the one of the last time, and keeps that', async () => {
    const work = await openWith(ROWS, [await answered()])
    say(work, 'R', 'good')
    expect(spellings(work).lists[0]?.asked[0]).toMatchObject({
      ...{ said: { to: 'good' }, isKnown: false },
    })
    expect(cellsOf(work)[0]).toMatchObject({ bark: { value: 'good' }, root: { value: 'good' } })
    const next = await openWith(ROWS, [await keep(work)])
    expect(spellings(next).lists[0]?.asked[0]).toMatchObject({ said: { to: 'good' } })
  })

  it('is asked again where the option is gone or turned off', async () => {
    const saved = await answered()
    for (const checks of [[GOOD], [GOOD, option('bad', 'Bad', false)]]) {
      const work = await openWith(ROWS, [saved], setupWith(checks))
      expect(openTexts(work)).toEqual(['R'])
      expect(cellsOf(work)[0]).toMatchObject({ bark: { text: 'R' } })
    }
  })

  it('takes nothing that was only suggested, nor two answers that say otherwise', async () => {
    const saved = await answered()
    const withValues = (
      change: (one: MappingDocument['values'][number]) => MappingDocument['values'][number],
    ): SavedMapping => ({
      ...saved,
      document: { ...saved.document, values: saved.document.values.map(change) },
    })
    const suggested = withValues((one) => ({ ...one, origin: 'suggested' }))
    expect(openTexts(await openWith(ROWS, [suggested]))).toHaveLength(4)
    const apart = withValues((one) => (one.path === 'leaf' ? { ...one, to: 'good' } : one))
    const work = await openWith(ROWS, [apart])
    expect(openTexts(work)).toEqual(['R', 'ok', '2026-01-01'])
    // Answered once more, they say the same.
    say(work, 'R', 'bad')
    expect(openTexts(await openWith(rowsOf(['R', null, null, null]), [await keep(work)]))).toEqual(
      [],
    )
  })

  it('changes only what this person has said anew', async () => {
    const { document: base } = await answered()
    const row = (text: string, to: string | null): MappingDocument['values'][number] => ({
      ...{ path: 'bark', text, to, origin: 'person' },
    })
    const said = (...values: MappingDocument['values']): MappingDocument => ({ ...base, values })
    const merged = mergedOver(
      said(row('R', 'good'), row('ok', 'good'), row('gone', 'bad')),
      said(row('R', 'bad'), row('ok', null)),
      said(row('r', 'bad'), row('OK', 'bad'), row('new', null)),
    )
    expect(merged.values).toEqual([
      ...[row('R', 'good'), row('gone', 'bad')],
      ...[row('OK', 'bad'), row('new', null)],
    ])
  })
})

describe('an upload with such texts', () => {
  const saved = (server: FakeServer): readonly unknown[] =>
    [...server.kept.values()].map(({ document }) => document.values)
  it('waits for the answer, and goes to the comparison by itself the next time', async () => {
    const server = fakeServer()
    const HEADING: Cells = ['Forest', 'Tree no', 'Kind']
    const rows: Rows = [HEADING, ['F-1', 'T1', 'O'], ['F-1', 'T2', 'Pine']]
    const { session } = sessionOf(rows, server)
    await session.chooseFile(FILE)
    await session.toQuestions()
    await session.compare()
    expect(session.state().phase).toBe('questions')
    const id = session.state().questions?.spellings.lists[0]?.asked[0]?.id ?? ''
    await session.saySpelling(id, 'oak')
    await session.compare()
    expect(session.state()).toMatchObject({
      ...{ phase: 'compared', compared: { groups: { new: { count: 2 } }, red: 0 } },
    })
    await session.write()
    expect(saved(server)).toEqual([[{ path: 'kind', text: 'O', to: 'oak', origin: 'person' }]])

    const again = sessionOf(rows, server)
    await again.session.chooseFile(FILE)
    expect(again.session.state()).toMatchObject({
      ...{ phase: 'compared', compared: { groups: { same: { count: 2 } } } },
    })
    // A column that is likely the wrong one is told of before the comparison, also in a file that is known.
    const odd = Array.from({ length: SPELLINGS_ASKED + 1 }, (_, i): Cells => [
      ...['F-1', `T${String(i)}`, `x${String(i)}`],
    ])
    const wrong = sessionOf([HEADING, ...odd], server)
    await wrong.session.chooseFile(FILE)
    expect(wrong.session.state()).toMatchObject({
      ...{ phase: 'questions', questions: { isReady: true }, compared: null },
    })
    const more = sessionOf([...rows, ['F-1', 'T3', 'P']], server)
    await more.session.chooseFile(FILE)
    expect(more.session.state()).toMatchObject({
      phase: 'questions',
      questions: {
        isReady: false,
        spellings: {
          lists: [
            {
              asked: [
                { text: 'O', isKnown: true },
                { text: 'P', said: null },
              ],
            },
          ],
        },
      },
    })
  })
})
