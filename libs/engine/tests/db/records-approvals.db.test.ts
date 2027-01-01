// "It is right, take the mark away" (decision 0034 §4c, X45), against a real database: what an approval holds for, who
// gives it, what becomes of it when something is undone. Types and values are made up.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { AHEAD, compileRecords, listRecords, readHistory, readRecords } from '../../src/index.ts'
import type { ReadRecord, Wrote } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { fresh, IMPORT_DEFINITION, uploadsOf } from './import-world.ts'
import { brokenRules } from './write-checks.ts'
import {
  changed,
  opening,
  openWriteDatabase,
  refusalsOf,
  undoing,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const crate = (more: object = {}, actions = ['read', 'create', 'update', 'import']): object =>
  role({ records: { crate: actions, box: ['read'] }, ...more })
const DEFINITION: JsonObject = change(
  IMPORT_DEFINITION,
  { at: ['record_types', 'crate', 'fields', 'made'], set: f('date', { happened: true }) },
  {
    at: ['record_types', 'crate', 'fields', 'packed'],
    set: f('date', { replace_by: ['judge', 'loader'] }),
  },
  {
    at: ['record_types', 'crate', 'field_groups'],
    set: {
      ends: {
        ...{ label, repeat_over: 'sides' },
        fields: { seen: f('date', { happened: true, replace_by: ['judge'] }) },
      },
    },
  },
  {
    at: ['rules'],
    set: [
      {
        ...{ id: 'in_turn', module: 'jobs', label, message: label, record_type: 'crate' },
        ...{ on: ['create', 'update'], else: 'warn', check: { field: 'packed', gte: 'this.made' } },
        when: { all: ['made', 'packed'].map((field) => ({ field, is_not: null })) },
      },
    ],
  },
  { at: ['roles', 'judge'], set: crate() },
  { at: ['roles', 'typist'], set: crate() },
  { at: ['roles', 'only_reads'], set: crate({}, ['read']) },
  { at: ['roles', 'other_field'], set: crate({ read_only_fields: { crate: ['packed'] } }) },
  { at: ['roles', 'no_made'], set: crate({ hidden_fields: { crate: ['made'] } }) },
)
const MODELS = compileRecords(DEFINITION)

let db: WriteDatabase
let at: WriteProject
let judge: Writer
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  judge = await db.person(at, ['judge'])
})
afterEach(async () => {
  expect(await brokenRules(db.owner, at, MODELS)).toEqual([])
})

const WRONG = { made: '2026-03-04', packed: '2026-03-01' }
const open = async (values: object = WRONG, who = judge): Promise<string> => {
  const id = randomUUID()
  const wrote = await db.write(
    ...([at, who, opening([{ type: 'crate', id, values: { crate_no: id, ...values } }])] as const),
  )
  expect(refusalsOf(wrote)).toEqual([])
  return id
}
const now = async (id: string, who = judge): Promise<ReadRecord | undefined> =>
  db.write(at, who, async (tx, { access, models, userId, at: place }) => {
    const grant = access.record('crate', 'read')
    if (grant === null) return undefined
    return (await readRecords(tx, { access, models, userId, at: place }, grant, [id]))[0]
  })
const say = async (
  id: string,
  who = judge,
  {
    approved = true,
    rule = 'in_turn',
    path = 'packed',
    version = 0,
    requestId = randomUUID(),
  } = {},
): Promise<Wrote> => {
  const { rows } = await db.owner.query<{ version: number }>(
    'select version from record where id = $1',
    [id],
  )
  const row = {
    ...({ op: 'update', type: 'crate', id, changes: {} } as const),
    ...{ version: version || (rows[0]?.version ?? 0), approves: { rule, path, approved } },
  }
  return db.write(at, who, opening([row], { requestId }))
}
const write = async (id: string, changes: object, who = judge): Promise<Wrote> => {
  const version = (await now(id))?.version ?? 0
  const wrote = await db.write(at, who, opening([changed('crate', id, version, changes)]))
  expect(refusalsOf(wrote)).toEqual([])
  return wrote
}
/** The mark as the record says it, and as the filter finds it. */
const marks = async (id: string): Promise<readonly [doubts: number, approved: number]> => {
  const record = await now(id)
  const found = await db.write(at, judge, async (tx, { access, models, userId, at: place }) => {
    const grant = access.record('crate', 'read')
    if (grant === null) throw new Error('no grant')
    const asked = { columns: [], filter: { has_doubt: true }, sort: [], offset: 0, limit: 50 }
    return listRecords(tx, { access, models, userId, at: place }, { read: grant }, asked)
  })
  const [doubts, approved] = [record?.doubts?.length ?? 0, record?.approved?.length ?? 0]
  expect(JSON.stringify(found).includes(id)).toBe(doubts > 0)
  return [doubts, approved]
}

it('holds for the values it was given for, and comes back with them (X45a)', async () => {
  const id = await open()
  expect((await now(id))?.doubts).toEqual([{ path: 'packed', rule: 'in_turn', mayApprove: true }])
  expect(writtenOf(await say(id)).written).toEqual([id])
  expect(await marks(id)).toEqual([0, 1])
  expect(writtenOf(await say(id))).toMatchObject({ operationId: null, unchanged: [id] })
  for (const field of ['made', 'packed'] as const) {
    await write(id, { [field]: field === 'made' ? '2026-03-05' : '2026-03-02' })
    expect(await marks(id)).toEqual([1, 0])
    await write(id, { [field]: WRONG[field] })
    expect(await marks(id)).toEqual([0, 1])
  }
  await say(id, judge, { approved: false })
  expect(await marks(id)).toEqual([1, 0])
  await write(id, { packed: '2026-03-09' })
  expect(refusalsOf(await say(id))).toEqual(['doubt_gone'])
})

it('is given by whoever may replace the marked value, in a group too (X45c)', async () => {
  const id = await open({ ...WRONG, ends: { left: { seen: '2199-01-01' } } })
  const day = { rule: AHEAD, path: 'left.seen' }
  const asked = async (role: string): Promise<readonly unknown[]> => {
    const who = await db.person(at, [role])
    const may = (await now(id, who))?.doubts?.map(({ mayApprove }) => mayApprove === true)
    const both = [await say(id, who), await say(id, who, day)]
    for (const [i, one] of both.entries())
      if (writtenOf(one).written.length > 0)
        await say(id, judge, { ...(i === 1 ? day : {}), approved: false })
    return [may, both.map((one) => refusalsOf(one)[0] ?? 'yes')]
  }
  expect(await asked('only_reads')).toEqual([
    [false, false],
    ['forbidden', 'forbidden'],
  ])
  expect(await asked('typist')).toEqual([
    [false, false],
    ['forbidden', 'forbidden'],
  ])
  expect(await asked('other_field')).toEqual([
    [false, false],
    ['forbidden', 'forbidden'],
  ])
  expect(await asked('judge')).toEqual([
    [true, true],
    ['yes', 'yes'],
  ])
})

it('is undone by nobody else either, and only as long as it stands (X45c, X45f)', async () => {
  const id = await open()
  const first = writtenOf(await say(id)).operationId
  const typist = await db.person(at, ['typist'])
  expect(await db.write(at, typist, undoing(first))).toEqual({ outcome: 'forbidden' })
  const undone = await db.write(at, judge, undoing(first))
  expect(undone).toMatchObject({ outcome: 'reverted', records: 1, skipped: [] })
  expect(await marks(id)).toEqual([1, 0])
  const again = undone.outcome === 'reverted' ? undone.operationId : null
  expect(await db.write(at, judge, undoing(again))).toMatchObject({
    outcome: 'reverted',
    records: 1,
  })
  expect(await marks(id)).toEqual([0, 1])
  const second = writtenOf(await say(id, judge, { approved: false })).operationId
  await write(id, { packed: '2026-03-02' })
  await say(id)
  expect(await db.write(at, judge, undoing(second))).toMatchObject({
    ...{ outcome: 'reverted', records: 0 },
    skipped: [{ code: 'changed', fields: [{ path: 'packed' }] }],
  })
})

it('is not told to whoever does not see all the rule asks, whatever they send (X45d)', async () => {
  const [yes, no] = [await open(), await open()]
  await say(yes)
  const blind = await db.person(at, ['no_made'])
  for (const approved of [true, false])
    expect([
      refusalsOf(await say(yes, blind, { approved })),
      refusalsOf(await say(no, blind, { approved })),
    ]).toEqual([['doubt_gone'], ['doubt_gone']])
  expect(await now(yes, blind)).not.toHaveProperty('approved')
  const told = (who: Writer): Promise<string> =>
    db.write(at, who, async (tx, { access, models, userId, at: place }) => {
      const grant = access.record('crate', 'read')
      if (grant === null) throw new Error('no grant')
      const reader = { access, models, userId, at: place }
      return JSON.stringify(await readHistory(tx, reader, grant, yes, { limit: 50 }))
    })
  expect(await told(blind)).not.toMatch(/approval|ok\.|in_turn/u)
  expect(await told(judge)).toContain(
    `"path":"packed","approval":{"rule":"in_turn","message":${JSON.stringify(label)}},"old":null,"new":true`,
  )
  expect(await told(judge)).not.toContain('$when')
})

it('goes with a record of an upload, and another value keeps it (X45e)', async () => {
  const filler = await db.person(at, ['typist'])
  const up = uploadsOf(db, at)
  const load = async (who: Writer): Promise<readonly [run: string, id: string]> => {
    const [run, id] = [await up.open(who), randomUUID()]
    const sent = await up.send(who, run, 1, [fresh(1, { crate_no: id, ...WRONG }, id)], {
      last: true,
    })
    expect(sent).toMatchObject({ outcome: 'written' })
    return [run, id]
  }
  const since = async (run: string): Promise<unknown> => {
    const checked = await up.check(filler, run)
    return checked.outcome === 'checked'
      ? [checked.response.ok, checked.response.changedSince]
      : checked
  }
  // the one who uploads may not delete, and somebody else has approved
  const [run, id] = await load(filler)
  await say(id)
  expect(await since(run)).toEqual([true, 0])
  await up.undoAll(filler, run)
  expect(await now(id)).toBeUndefined()
  const [other, kept] = await load(filler)
  await say(kept)
  await write(kept, { words: 'by hand' })
  expect(await since(other)).toEqual([false, 0])
})

it('is written once, for the version that was seen (X45g)', async () => {
  const id = await open()
  await write(id, { words: 'x' })
  expect(refusalsOf(await say(id, judge, { version: 1 }))).toEqual(['version_conflict'])
  const requestId = randomUUID()
  await say(id, judge, { requestId })
  expect(await say(id, judge, { requestId })).toMatchObject({ outcome: 'replayed', written: [id] })
  const { rows } = await db.owner.query(
    `select 1 from record_change where path like '@ok.%' and record_id = $1`,
    [id],
  )
  expect(rows).toHaveLength(1)
  const wrote = await db.write(at, judge, opening([changed('crate', id, 3, { $ok: {} })]))
  expect(refusalsOf(wrote)).toEqual(['validation_failed ?:unknown_field'])
})
