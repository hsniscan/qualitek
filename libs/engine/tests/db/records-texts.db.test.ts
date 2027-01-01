// Texts that do not fit their fields (decision 0034 §4a) and the values only some may replace (§7), against a real
// database: X38 to X40 and X47. The types are made up; only an import gives texts, here the test does.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  compileRecords,
  filledCount,
  listRecords,
  placeCounts,
  placesWritten,
  readHistory,
  readRecord,
} from '../../src/index.ts'
import type { Undid } from '../../src/index.ts'
import type { NewRow, RequestRow } from '../../src/records/write/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { randomFrom } from '../records/random.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  openWriteDatabase,
  opening,
  refusalsOf,
  row,
  undoing,
  WRITE_DEFINITION,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const all = ['read', 'create', 'update', 'delete']
const DEFINITION = change(
  WRITE_DEFINITION,
  {
    at: ['record_types', 'tag'],
    set: { label, module: 'jobs', key: ['no'], fields: { no: f('text', { required: true }) } },
  },
  {
    at: ['record_types', 'sheet'],
    set: {
      ...{ label, module: 'jobs', key: ['no'] },
      fields: {
        no: f('text', { required: true }),
        day: f('date'),
        need: f('date', { required: true }),
        rate: f('number', { default: 100 }),
        tag: f('link', { to: 'tag' }),
        crew: f('link', { to: 'tag', many: true, slots: true, max: 3 }),
        seal: f('date', { replace_by: ['main'] }),
        mark: f('link', { to: 'tag', replace_by: ['main'] }),
      },
      field_groups: {
        tests: {
          ...{ label, repeat_over: 'sides' },
          fields: { paper: f('date', { replace_by: ['main'] }) },
        },
      },
    },
  },
  { at: ['roles', 'main'], set: role({ records: { sheet: all, tag: all } }) },
  { at: ['roles', 'sub'], set: role({ records: { sheet: all, tag: all } }) },
  {
    at: ['roles', 'blind'],
    set: role({ records: { sheet: all, tag: all }, hidden_fields: { sheet: ['day', 'tag'] } }),
  },
)

let db: WriteDatabase
let at: WriteProject
let main: Writer
let sub: Writer
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  main = await db.person(at, ['main'])
  sub = await db.person(at, ['sub'])
})

type Texts = Record<string, string>
const sheet = (values: object, texts: Texts = {}): NewRow => ({
  ...row('sheet', { no: randomUUID().slice(0, 8), need: '2026-05-01', ...values }),
  texts,
})
const versionOf = async (id: string): Promise<number> => {
  const { rows } = await db.owner.query<{ version: number }>(
    'select version from record where id = $1',
    [id],
  )
  return Number(rows[0]?.version)
}
const dataOf = async (id: string): Promise<Record<string, unknown>> => {
  const { data } = await recordOf(db.owner, id)
  return Object.fromEntries(Object.entries(data).filter(([name]) => name !== 'no'))
}
const textsNow = async (id: string): Promise<unknown> => (await dataOf(id))['$text'] ?? {}
async function did(rows: readonly RequestRow[], who = main): Promise<string> {
  const wrote = await db.write(at, who, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
const update = async (id: string, values: object, texts: Texts = {}): Promise<RequestRow> => ({
  ...{ op: 'update', type: 'sheet', id, version: await versionOf(id), changes: values, texts },
})
const refused = async (what: RequestRow, who = main): Promise<readonly string[]> =>
  refusalsOf(await db.write(at, who, opening([what])))
async function undo(
  operation: string,
  who = main,
): Promise<Extract<Undid, { outcome: 'reverted' }>> {
  const undid = await db.write(at, who, undoing(operation))
  if (undid.outcome !== 'reverted') throw new Error(`not undone: ${undid.outcome}`)
  return undid
}
const codes = ({ skipped }: Awaited<ReturnType<typeof undo>>): readonly string[] =>
  skipped.flatMap(({ code, fields }) => fields.map(() => code))
async function tag(): Promise<string> {
  const one = row('tag', { no: randomUUID().slice(0, 8) })
  await did([one])
  return one.id
}

describe('writing a text', () => {
  it('stands where it was written, for a required field too, and no default takes its place', async () => {
    const one = sheet(
      { need: undefined },
      { need: 'K-014', rate: '%?', tag: 'T-9', 'crew[1]': 'K-31' },
    )
    delete (one.values as Record<string, unknown>)['need']
    await did([one])
    expect(await dataOf(one.id)).toEqual({
      $text: { need: 'K-014', rate: '%?', tag: 'T-9', 'crew[1]': 'K-31' },
    })
    // the other cells can be written by hand
    await did([await update(one.id, { day: '2026-05-02' })])
    expect(await refused(await update(one.id, { need: null }))).toHaveLength(1)
  })
  it('never takes the place of a value', async () => {
    const other = await tag()
    const one = sheet({ day: '2026-05-02', tag: { id: other } })
    await did([one])
    await did([await update(one.id, { rate: 5 }, { day: 'X', tag: 'Y', 'crew[0]': 'Z' })])
    expect(await dataOf(one.id)).toMatchObject({ day: '2026-05-02', $text: { 'crew[0]': 'Z' } })
  })
  it('goes with the value that is written there, or when the place is emptied', async () => {
    const other = await tag()
    const one = sheet({}, { day: 'A', tag: 'B', 'crew[0]': 'C', 'crew[2]': 'D' })
    await did([one])
    await did([await update(one.id, { day: '2026-05-02', tag: { id: other } })])
    expect(await textsNow(one.id)).toEqual({ 'crew[0]': 'C', 'crew[2]': 'D' })
    await did([await update(one.id, { crew: { set: [{ slot: 2, id: null }] } })])
    expect(await textsNow(one.id)).toEqual({ 'crew[0]': 'C' })
  })
  it('is refused where none can stand, and a hidden field says the same as none', async () => {
    const blind = await db.person(at, ['blind'])
    const said = async (path: string, who = main): Promise<string> =>
      (await refused(sheet({}, { [path]: 'X' }), who)).join().replaceAll(` ${path}:`, ' *:')
    expect(await said('no')).toContain('not_supported')
    expect(await said('crew')).toContain('not_supported')
    expect(await said('day', blind)).toEqual(await said('gone', blind))
    expect(
      await refused(row('sheet', { no: '1', need: '2026-05-01', $text: { day: 'X' } })),
    ).toHaveLength(1)
  })
})

describe('undoing', () => {
  it('takes a text away, and brings it back when a value took its place', async () => {
    const other = await tag()
    const one = sheet({})
    await did([one])
    const before = await dataOf(one.id)
    const wrote = await did([await update(one.id, {}, { day: 'A', tag: 'B', 'crew[1]': 'C' })])
    const fixed = await did([
      await update(one.id, {
        ...{ day: '2026-05-02', tag: { id: other } },
        crew: { set: [{ slot: 1, id: other }] },
      }),
    ])
    const undone = await undo(fixed)
    expect(codes(undone)).toEqual([])
    expect(await textsNow(one.id)).toEqual({ day: 'A', tag: 'B', 'crew[1]': 'C' })
    // and once more forward and back
    const again = await undo(undone.operationId ?? '')
    expect(codes(again)).toEqual([])
    expect(await textsNow(one.id)).toEqual({})
    await undo(again.operationId ?? '')
    expect(codes(await undo(wrote))).toEqual([])
    expect(await dataOf(one.id)).toEqual(before)
  })
  it('gives a required field its text back', async () => {
    const one = sheet({}, { need: 'A' })
    delete (one.values as Record<string, unknown>)['need']
    await did([one])
    expect(codes(await undo(await did([await update(one.id, { need: '2026-05-02' })])))).toEqual([])
    expect(await textsNow(one.id)).toEqual({ need: 'A' })
  })
  it('puts no value where a text stands by now, and no text where a value does', async () => {
    const other = await tag()
    const one = sheet({ day: '2026-05-02', tag: { id: other } })
    await did([one])
    const emptied = await did([await update(one.id, { day: null, tag: null })])
    const wrote = await did([await update(one.id, {}, { day: 'A', tag: 'B' })])
    expect(codes(await undo(emptied))).toEqual(['changed', 'changed'])
    expect(await textsNow(one.id)).toEqual({ day: 'A', tag: 'B' })
    const cleared = await did([await update(one.id, { day: null, tag: null })])
    await did([await update(one.id, { day: '2026-05-03', tag: { id: other } })])
    expect(codes(await undo(cleared))).toEqual(['changed', 'changed'])
    expect(await textsNow(one.id)).toEqual({})
    expect(codes(await undo(wrote))).toEqual(['changed', 'changed'])
  })
  it('brings no text back to a place somebody emptied since', async () => {
    const other = await tag()
    const one = sheet({}, { day: 'A', tag: 'B', 'crew[0]': 'C', 'crew[2]': 'D' })
    await did([one])
    const slot = (to: string | null): object => ({ set: [{ slot: 0, id: to }] })
    const fixed = await did([
      await update(one.id, { day: '2026-05-02', tag: { id: other }, crew: slot(other) }),
    ])
    await did([await update(one.id, { day: null, tag: null, crew: slot(null) })])
    // each place is told once
    expect(codes(await undo(fixed))).toEqual(['changed', 'changed', 'changed'])
    expect(await textsNow(one.id)).toEqual({ 'crew[2]': 'D' })
  })
})

describe('reading', () => {
  it('tells the text and its history only to whoever sees the field', async () => {
    const blind = await db.person(at, ['blind'])
    const one = sheet({}, { day: 'A', rate: 'B', 'crew[1]': 'C' })
    await did([one])
    const read = (who: Writer): Promise<{ texts: unknown; history: readonly string[] }> =>
      db.write(at, who, async (tx, reader) => {
        const grant = reader.access.record('sheet', 'read')
        if (grant === null) throw new Error('no grant')
        const record = await readRecord(tx, reader, grant, one.id)
        const past = await readHistory(tx, reader, grant, one.id, { limit: 50 })
        if (past === null || past === 'unknown_page') throw new Error('no history')
        const changes = past.operations.flatMap((o) => o.changes)
        return {
          texts: record?.texts,
          history: changes
            .filter((c) => c.text === true)
            .map((c) => `${c.path} ${String(c.position ?? '')} ${JSON.stringify(c.new)}`),
        }
      })
    expect(await read(main)).toEqual({
      texts: { day: 'A', rate: 'B', 'crew[1]': 'C' },
      history: ['crew 1 "C"', 'rate  "B"', 'day  "A"'],
    })
    expect(await read(blind)).toEqual({
      texts: { rate: 'B', 'crew[1]': 'C' },
      history: ['crew 1 "C"', 'rate  "B"'],
    })
  })
  it('is found by the filters for nothing and for a text, and by none for a value', async () => {
    const [text, value, empty] = [
      sheet({}, { day: 'A', 'crew[1]': 'C' }),
      sheet({ day: '2026-05-02' }),
      sheet({}),
    ]
    await did([text, value, empty])
    const blind = await db.person(at, ['blind'])
    const found = (filter: unknown, who = main): Promise<readonly number[] | string> =>
      db.write(at, who, async (tx, reader) => {
        const read = reader.access.record('sheet', 'read')
        if (read === null) throw new Error('no grant')
        const page = await listRecords(
          tx,
          reader,
          { read },
          {
            ...{ columns: [], sort: [], offset: 0, limit: 50, filter },
          },
        )
        if (!page.ok) return page.code
        return page.rows
          .map(({ id }) => [text, value, empty].findIndex((one) => one.id === id))
          .sort()
      })
    expect(await found({ field: 'day', is: null })).toEqual([0, 2])
    expect(await found({ has_text: 'day' })).toEqual([0])
    expect(await found({ has_text: 'crew' })).toEqual([0])
    expect(await found({ has_text: 'crew[0]' })).toEqual([])
    expect(
      await found({
        all: [{ has_text: true }, { field: 'day', is: null }, { field: 'rate', gte: 1 }],
      }),
    ).toEqual([0])
    expect(await found({ has_text: 'day' }, blind)).toEqual(
      await found({ has_text: 'gone' }, blind),
    )
    const only = sheet({}, { day: 'only' })
    await did([only])
    expect(await found({ has_text: true }, blind)).toEqual([0])
  })
  it('is counted before a column or a place is taken away, and the place stays written', async () => {
    const one = sheet({}, { day: 'A', 'crew[1]': 'C' })
    await did([one])
    const count = <T>(ask: Parameters<typeof db.write<T>>[2]): Promise<T> => db.write(at, main, ask)
    const field = { type: 'sheet', field: 'crew' }
    expect(await count((tx) => placeCounts(tx, at.projectId, field, 3))).toEqual([0, 1, 0])
    expect(
      await count((tx) => filledCount(tx, at.projectId, 'sheet', { field: 'crew', type: 'link' })),
    ).toBe(1)
    expect(
      await count((tx) => filledCount(tx, at.projectId, 'sheet', { field: 'day', type: 'date' })),
    ).toBe(1)
    await did([await update(one.id, { crew: { set: [{ slot: 1, id: null }] } })])
    expect(await count((tx) => placesWritten(tx, at.projectId, field, [0, 1, 2]))).toEqual([1])
  })
})

describe('a value only some may replace', () => {
  it('is written when empty or under a text, and then stays for the others', async () => {
    const [a, b] = [await tag(), await tag()]
    const one = sheet({}, { seal: 'A' })
    await did([one])
    await did([await update(one.id, { seal: '2026-05-02', mark: { id: a } })], sub)
    for (const values of [
      { seal: '2026-05-03' },
      { seal: null },
      { mark: { id: b } },
      { mark: null },
    ])
      expect((await refused(await update(one.id, values), sub)).join()).toContain('field_read_only')
    // the same again is no other value
    await did([await update(one.id, { seal: '2026-05-02', day: '2026-05-01' })], sub)
    await did([await update(one.id, { seal: '2026-05-04', mark: { id: b } })], main)
  })
  it('stays in a group as well, whichever way it would go', async () => {
    const one = sheet({}, { 'left.paper': 'A' })
    await did([one])
    const paper = (value: string | null): object => ({ tests: { left: { paper: value } } })
    await did([await update(one.id, paper('2026-05-02'))], sub)
    for (const values of [
      ...[paper('2026-05-03'), paper(null)],
      ...[{ tests: { left: null } }, { tests: null }],
    ])
      expect(await refused(await update(one.id, values), sub), JSON.stringify(values)).toHaveLength(
        1,
      )
    expect((await dataOf(one.id))['tests']).toEqual({ left: { paper: '2026-05-02' } })
    await did([await update(one.id, { tests: { right: { paper: '2026-05-03' } } })], sub)
    await did([await update(one.id, paper('2026-05-04'))], main)
  })
  it('may be taken back by whoever wrote it, not by another', async () => {
    const one = sheet({})
    await did([one])
    const own = await did([await update(one.id, { seal: '2026-05-02' })], sub)
    const other = await db.person(at, ['sub'])
    expect((await db.write(at, other, undoing(own))).outcome).toBe('forbidden')
    expect(codes(await undo(own, sub))).toEqual([])
    expect(await dataOf(one.id)).not.toHaveProperty('seal')
  })
  it('stays when somebody else wrote there since, though the same value stands there again', async () => {
    const a = await tag()
    const one = sheet({}, { seal: 'A' })
    await did([one])
    const own = await did(
      [
        await update(one.id, {
          ...{ seal: '2026-05-02', mark: { id: a }, day: '2026-05-05' },
          tests: { left: { paper: '2026-05-02' } },
        }),
      ],
      sub,
    )
    const written = await dataOf(one.id)
    // to another value and back; the link by an undoing, so that it is the very same one
    await did([
      await update(one.id, { seal: '2026-05-03', tests: { left: { paper: '2026-05-03' } } }),
    ])
    await did([
      await update(one.id, { seal: '2026-05-02', tests: { left: { paper: '2026-05-02' } } }),
    ])
    await undo(await did([await update(one.id, { mark: null })]))
    expect(await dataOf(one.id)).toEqual(written)
    // what is open to them goes back all the same
    const undone = await undo(own, sub)
    expect(
      undone.skipped
        .flatMap(({ code, fields }) => fields.map(({ path }) => `${code} ${path}`))
        .sort(),
    ).toEqual(['changed mark', 'changed seal', 'changed tests.paper'])
    const { day, ...rest } = written
    expect(day).toBe('2026-05-05')
    expect(await dataOf(one.id)).toEqual(rest)
    expect((await recordOf(db.owner, one.id)).links).toHaveLength(1)
    expect((await refused(await update(one.id, { seal: '2026-05-09' }), sub)).join()).toContain(
      'field_read_only',
    )
  })
  it('goes back all the same for whoever may replace it', async () => {
    const one = sheet({})
    await did([one])
    const own = await did([await update(one.id, { seal: '2026-05-02' })])
    await did([await update(one.id, { seal: '2026-05-03' })])
    await did([await update(one.id, { seal: '2026-05-02' })])
    expect(codes(await undo(own))).toEqual([])
    expect(await dataOf(one.id)).not.toHaveProperty('seal')
  })
})

it('never leaves a value and a text in one place, whatever is written and undone', async () => {
  const random = randomFrom(34)
  const pick = (n: number): number => Math.floor(random() * n)
  const tags = [await tag(), await tag()]
  const one = sheet({})
  await did([one])
  const operations: string[] = []
  const maybe = <T>(of: T): readonly T[] => (pick(2) === 0 ? [of] : [])
  for (let n = 0; n < 80; n += 1) {
    if (pick(3) === 0 && operations.length > 0) {
      const undid = await db.write(at, main, undoing(operations[pick(operations.length)] ?? ''))
      if (undid.outcome === 'reverted' && undid.operationId !== null)
        operations.push(undid.operationId)
    } else {
      const to = pick(3) === 0 ? null : (tags[pick(2)] ?? null)
      const values = Object.fromEntries([
        ...maybe(['day', pick(3) === 0 ? null : `2026-05-0${String(1 + pick(8))}`]),
        ...maybe(['tag', to === null ? null : { id: to }]),
        ...maybe(['crew', { set: [{ slot: pick(3), id: to }] }]),
      ] as [string, unknown][])
      const texts = Object.fromEntries([
        ...maybe(['day', `d${String(n)}`]),
        ...maybe(['tag', `t${String(n)}`]),
        ...maybe([`crew[${String(pick(3))}]`, `c${String(n)}`]),
      ] as [string, string][])
      const wrote = await db.write(at, main, opening([await update(one.id, values, texts)]))
      const { operationId } = writtenOf(wrote)
      if (operationId !== null) operations.push(operationId)
    }
    const { data, links } = await recordOf(db.owner, one.id)
    const texts = Object.keys((data as Record<string, object>)['$text'] ?? {})
    const live = links.map(({ field, position }) =>
      field === 'crew' ? `crew[${String(position)}]` : field,
    )
    expect(texts.filter((key) => Object.hasOwn(data, key) || live.includes(key))).toEqual([])
  }
  expect(await brokenRules(db.owner, at, compileRecords(DEFINITION))).toEqual([])
})
