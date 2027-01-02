// A file of records whose number the program gives otherwise (decision 0034 §3, 230): they keep the number of the file,
// and the next one of the program stands behind all of them. All values are made up.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import {
  compareRows,
  compileRecords,
  importingAccess,
  mayReplace,
  operationOfRun,
  prepareRows,
  clockAt,
  openOperation,
  writeRows,
} from '../../src/index.ts'
import type { ChunkWritten, CompareAnswer, CompareRequest, RequestRow } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { brokenAfter, fresh, IMPORT_DEFINITION, next, uploadsOf } from './import-world.ts'
import type { Crate, Uploads } from './import-world.ts'
import { lastSeqs, openMark } from './own-world.ts'
import { opening, openWriteDatabase, refusalsOf, row, writtenOf } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const every = ['read', 'create', 'update', 'delete', 'import']
const label = { tr: 'x', en: 'x' }
const DEFINITION: JsonObject = change(
  IMPORT_DEFINITION,
  {
    at: ['record_types', 'crate', 'fields', 'crate_no'],
    set: f('sequence', { pattern: 'C-{000}' }),
  },
  // finds its records by something else
  {
    at: ['imports', 'by_words'],
    set: { label, record_type: 'crate', mode: 'upsert', match: ['words'], columns: {} },
  },
  {
    at: ['roles', 'renewer'],
    set: role({ records: { crate: ['read', 'update', 'import'] } }),
  },
  {
    at: ['roles', 'unseeing'],
    set: role({ records: { crate: every }, hidden_fields: { crate: ['crate_no'] } }),
  },
)
const MODELS = compileRecords(DEFINITION)

let db: WriteDatabase
let at: WriteProject
let loader: Writer
let up: Uploads
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  loader = await db.person(at, ['loader'])
  up = uploadsOf(db, at)
})

type Reply = Extract<ChunkWritten, { outcome: 'written' }>['response']
const replyOf = (sent: ChunkWritten): Reply => {
  if (sent.outcome !== 'written') throw new Error(sent.outcome)
  return sent.response
}
/** One part with these numbers, or with none. */
async function load(
  numbers: readonly (string | null)[],
  who = loader,
  entry = 'crates',
): Promise<Reply & { readonly id: string }> {
  const id = await up.open(who, entry)
  const rows = numbers.map((crate_no, i) => fresh(i + 1, { crate_no, note: 'n' }))
  return { ...replyOf(await up.send(who, id, 1, rows, { last: true })), id }
}
const saidOf = ({ refused }: Reply): readonly string[] =>
  refused.map(
    ({ row: line, code, fields }) =>
      `${String(line)} ${code} ${fields.map((one) => `${one.path}:${one.code}`).join()}`,
  )
/** As a form opens one. */
const byHand = (who = loader): Promise<readonly string[]> =>
  db
    .write(at, who, opening([row('crate', { note: 'by hand' })]))
    .then((wrote) => [...refusalsOf(wrote), ...writtenOf(wrote).written])
const keys = async (): Promise<readonly string[]> =>
  (await up.crates()).filter((one) => !one.deleted).map(({ key }) => key)
const made = async (id: string | undefined): Promise<Crate | undefined> =>
  (await up.crates()).find((one) => one.id === id)
const counter = async (): Promise<number> => {
  const { rows } = await db.owner.query<{ n: string }>(
    'select next_value as n from sequence_counter where project_id = $1',
    [at.projectId],
  )
  return Number(rows[0]?.n ?? 1)
}
async function compared(
  cells: readonly Readonly<Record<string, JsonValue>>[],
  more: {
    readonly who?: Writer
    readonly as?: string
    readonly importId?: string
    readonly own?: CompareRequest['rows'][number]['own']
  } = {},
): Promise<readonly CompareAnswer[]> {
  const { who = loader, as = null, importId = 'crates', own } = more
  const file = {
    ...{ importId, runId: null, opens: [], standIn: {} },
    rows: cells.map((one, i) => ({
      ...{ row: i + 1, as, ...(own && { own }) },
      cells: Object.fromEntries(Object.entries(one).map(([path, value]) => [path, { value }])),
    })),
  }
  const parts = { importingAccess, mayReplace, operationOf: operationOfRun, openMark }
  const answer = await db.write(at, who, (tx, writer) =>
    compareRows(tx, writer, { type: 'crate', file }, parts),
  )
  if (!answer.ok) throw new Error(answer.code)
  return answer.rows
}

describe('the numbers of a file', () => {
  it('are kept, and the next one of the program is behind them', async () => {
    expect(saidOf(await load(['C-007', 'C-003', 'P-12']))).toEqual([])
    expect(await keys()).toEqual(['C-003', 'C-007', 'P-12'])
    const [id] = await byHand()
    expect(await made(id)).toMatchObject({ key: 'C-008', data: { crate_no: 'C-008' } })
    expect(await brokenAfter(db, at)).toEqual([])
  })

  it.each(['c-002', 'C\u2011002', 'C-2', 'C-0002'])(
    'do not lock the type, however they are written: %s',
    async (text) => {
      await byHand()
      expect(saidOf(await load([text]))).toEqual([])
      for (const key of ['C-003', 'C-004']) {
        const [id] = await byHand()
        expect(await made(id)).toMatchObject({ key })
      }
    },
  )

  it('never set the counter back', async () => {
    for (let i = 0; i < 5; i += 1) await byHand()
    await db.owner.query('update sequence_counter set next_value = 50 where project_id = $1', [
      at.projectId,
    ])
    await load(['C-009'])
    expect(await counter()).toBe(50)
  })

  it('that are taken are refused, and move no counter', async () => {
    await byHand()
    expect(saidOf(await load(['C-001', 'C-002']))).toEqual(['1 key_taken crate_no:duplicate'])
    expect(await counter()).toBe(3)
    // a row that goes for another reason neither: C-900 is not written
    const run = await up.open(loader)
    const bad = fresh(1, { crate_no: 'C-900', size: 'x' })
    await up.send(loader, run, 1, [bad, fresh(2, { crate_no: 'C-004' })])
    expect(await counter()).toBe(5)
  })

  it('are needed: a row without one is not written, and a cell of another type is none', async () => {
    expect(saidOf(await load([null, 'C-001', ' ']))).toEqual([
      '1 validation_failed crate_no:required',
      '3 validation_failed crate_no:required',
    ])
    expect(await keys()).toEqual(['C-001'])
  })

  it('are not given again when the upload is undone, and the same file opens them once more', async () => {
    const { id } = await load(['C-004', 'C-005'])
    await up.undoAll(loader, id)
    expect(await keys()).toEqual([])
    const [own] = await byHand()
    expect((await made(own))?.key).toBe('C-006')
    const again = await compared([{ crate_no: 'C-004' }])
    expect(again).toMatchObject([{ is: 'new' }])
    expect(saidOf(await load(['C-004', 'C-005']))).toEqual([])
  })
})

describe('beside records whose number the program gives in the same write', () => {
  it('those of the file are counted first, and keep theirs when another one goes', async () => {
    const given = (crate_no: string, more: object = {}): RequestRow => ({
      ...row('crate', { crate_no, ...more }),
      ...{ loads: true, gives: new Set(['crate_no']) },
    })
    await byHand()
    const rows = [
      row('crate', { note: 'a' }),
      given('C-001'),
      given('C-003'),
      row('crate', { note: 'b' }),
      given('C-900', { size: 'x' }),
    ]
    await db.write(at, loader, async (tx, writer) => {
      const prepared = await prepareRows(tx, writer, rows, clockAt(new Date(), 'UTC'))
      expect(prepared.refused.map(({ code }) => code)).toEqual(['key_taken', 'validation_failed'])
      const operation = await openOperation(tx, writer, {
        ...{ kind: 'import', requestId: randomUUID(), sourceRef: 'made up' },
      })
      await writeRows(tx, writer, operation, prepared)
    })
    const all = await up.crates()
    const keyOf = (one: RequestRow | undefined): string | undefined =>
      all.find(({ id }) => id === one?.id)?.key
    expect([keyOf(rows[0]), keyOf(rows[2]), keyOf(rows[3])]).toEqual(['C-004', 'C-003', 'C-005'])
    expect(await counter()).toBe(6)
  })
})

describe('two at once', () => {
  it('get no number twice and lock nobody out: uploads and forms in the same moment', async () => {
    const [other, third] = [await db.person(at, ['loader']), await db.person(at, ['loader'])]
    for (let round = 0; round < 6; round += 1) {
      const from = await counter()
      const no = (n: number): string => `C-${String(from + n).padStart(3, '0')}`
      // what the program is about to give comes from a file as well
      const [one, two, ...forms] = await Promise.all([
        load([no(0), no(1)]),
        load([no(1), no(2)], other),
        ...[third, third, loader].map((who) => byHand(who)),
      ])
      for (const said of [...saidOf(one), ...saidOf(two)])
        expect(said).toMatch(/^\d key_taken crate_no:duplicate$/u)
      for (const form of forms) expect(form, 'nobody is kept out by a form').toHaveLength(1)
      for (const [id] of forms) expect(await made(id)).toBeDefined()
      const all = await keys()
      expect(new Set(all).size).toBe(all.length)
      const greatest = Math.max(...all.map((key) => Number(key.slice(2))))
      expect(await counter()).toBeGreaterThan(greatest)
    }
    const [last] = await byHand()
    expect(await made(last)).toBeDefined()
    expect(await brokenAfter(db, at)).toEqual([])
  })
})

describe('nobody else gives a number', () => {
  it('not a form, a cell, or an upload for a record that is there', async () => {
    const wrote = await db.write(at, loader, opening([row('crate', { crate_no: 'C-044' })]))
    expect(refusalsOf(wrote)).toEqual(['validation_failed crate_no:field_read_only'])
    const [id = ''] = await byHand()
    expect(refusalsOf(await up.edit(loader, id, { crate_no: 'C-045' }))).toEqual([
      'validation_failed crate_no:field_read_only',
    ])
    const run = await up.open(loader)
    const sent = await up.send(loader, run, 1, [next(id, 1, { crate_no: 'C-046', note: 'z' })])
    expect(saidOf(replyOf(sent))).toEqual(['1 validation_failed crate_no:field_read_only'])
    expect(await keys()).toEqual(['C-001'])
  })

  it('not an entry that finds its records by something else', async () => {
    expect(saidOf(await load(['C-044'], loader, 'by_words'))).toEqual([
      '1 validation_failed crate_no:field_read_only',
    ])
  })

  it('nor whoever may not open and import in one role, or does not see the number', async () => {
    const half = await db.person(at, ['renewer', 'half_write'])
    expect(saidOf(await load(['C-044'], half))).toEqual(['1 no_create '])
    const unseeing = await db.person(at, ['unseeing'])
    expect(saidOf(await load(['C-044'], unseeing))).toEqual([
      '1 validation_failed crate_no:unknown_field',
    ])
    expect(JSON.stringify(await compared([{ note: 'x' }], { who: unseeing }))).not.toContain(
      'crate_no',
    )
    expect(await keys()).toEqual([])
  })
})

describe('the comparison', () => {
  it('finds a record by it, and a second time everything is the same', async () => {
    await load(['C-001', 'C-002'])
    const answers = await compared([
      { crate_no: 'c-001' },
      { crate_no: 'C-002', note: 'other' },
      { crate_no: 'C-009', note: 'new' },
      { note: 'without' },
    ])
    expect(answers.map(({ is }) => is)).toEqual(['same', 'differs', 'new', 'refused'])
    expect(answers[1]).toMatchObject({ cells: [{ path: 'note' }], locked: [] })
    expect(answers[3]).toMatchObject({
      ...{ code: 'required', fields: [{ path: 'crate_no', code: 'required' }] },
    })
    const { rows } = await db.owner.query('select 1 from record_change where project_id = $1', [
      at.projectId,
    ])
    await compared([{ crate_no: 'C-001' }, { crate_no: 'C-002' }])
    const after = await db.owner.query('select 1 from record_change where project_id = $1', [
      at.projectId,
    ])
    expect(after.rows).toHaveLength(rows.length)
  })

  it('asks whether one that is written otherwise is it, and never changes its number', async () => {
    const { written } = await load(['C-007'])
    const [answer] = await compared([{ crate_no: 'C-7', note: 'n' }])
    expect(answer).toMatchObject({
      is: 'new',
      similar: [{ id: written[0]?.id, why: 'spelling', canWrite: true }],
    })
    const [chosen] = await compared([{ crate_no: 'C-7', note: 'other' }], {
      as: written[0]?.id ?? '',
    })
    expect(chosen).toMatchObject({
      ...{ is: 'differs', locked: ['crate_no'], cells: [{ path: 'note' }] },
    })
  })
})

it('the made-up types are ready', () => {
  expect(MODELS.types.get('crate')?.ready).toBe(true)
})

it('are not put in the place of one the program gave, in a file that was taken out', async () => {
  const [id = ''] = await byHand()
  const own = { mark: `${id}:${(await lastSeqs(db, [id])).get(id) ?? ''}`, touched: ['crate_no'] }
  expect(await compared([{ crate_no: 'C-044' }], { own })).toMatchObject([
    { is: 'moved', id, canRenumber: false, holders: [] },
  ])
})
