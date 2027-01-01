// The companies an upload opens (decision 0034 §4, "Firma"; X26): closed when it is undone, by whoever may manage
// companies, and closed to every new record from then on while its name is still read. What keeps one open, place by
// place, is tested where it is asked (db/tests/party-close.test.ts).
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { askRecord, compareRows, undoRun } from '../../src/index.ts'
import type { PartUndone, Wrote } from '../../src/index.ts'
import { writeOptions } from '../../src/records/read/write-options.ts'
import { planWork } from '../../src/records/undo/plan-work.ts'
import { clockIn } from '../../src/records/write/write-records.ts'
import { openOperation } from '../../src/records/write/operation.ts'
import { prepareRows } from '../../src/records/write/prepare.ts'
import { writeRows } from '../../src/records/write/write-rows.ts'
import { PARTS } from './compare-world.ts'
import { fresh, next, openImportDatabase, uploadsOf } from './import-world.ts'
import type { Uploads } from './import-world.ts'
import {
  changed,
  erased,
  opening,
  refusalsOf,
  restored,
  undoing,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let at: WriteProject
/** Owns the account, so may manage companies. */
let boss: Writer
let up: Uploads
beforeAll(async () => {
  db = await openImportDatabase()
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['loader'])
  await db.owner.query(
    `insert into account_member (account_id, user_id, account_role, created_by) values ($1, $2, 'owner', $2)`,
    [at.accountId, boss.userId],
  )
  up = uploadsOf(db, at)
})

/** As the route does it, in a transaction of its own. */
async function company(who: Writer, run: string, name = 'New'): Promise<string> {
  const { rows } = await db.owner.query<{ outcome: string; party_id: string }>(
    'select * from app_import_party_open($1, $2, $3, $4, $5, $6)',
    [who.token, at.projectId, run, randomUUID(), name, 'subcontractor'],
  )
  const [row] = rows
  if (row === undefined || !['created', 'reopened'].includes(row.outcome))
    throw new Error(row?.outcome)
  return row.party_id
}
const isClosed = async (id: string): Promise<boolean | undefined> =>
  (
    await db.owner.query<{ closed: boolean }>(
      'select closed_at is not null as closed from party where id = $1',
      [id],
    )
  ).rows[0]?.closed
const leftOf = (undone: PartUndone | undefined): number | null =>
  undone?.outcome === 'undone' ? undone.response.partiesLeft : null

it('closes with the last part, not before, and opens again with the next upload', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  await up.send(boss, run, 1, [fresh(1, { owner: id })])
  await up.send(boss, run, 2, [fresh(2, { owner: id })], { last: true })
  expect(leftOf(await up.undo(boss, run, 2))).toBe(0)
  expect(await isClosed(id)).toBe(false)
  const last = await up.undo(boss, run, 1)
  expect(last).toMatchObject({ response: { partiesLeft: 0, run: { status: 'undone' } } })
  expect(await isClosed(id)).toBe(true)
  // the answer that was lost
  expect(await up.undo(boss, run, 1)).toMatchObject({
    response: { replayed: true, partiesLeft: 0 },
  })

  const again = await up.open(boss)
  expect(await company(boss, again)).toBe(id)
  const sent = await up.send(boss, again, 1, [fresh(1, { owner: id })], { last: true })
  expect(sent).toMatchObject({ response: { refused: [], written: [{ version: 1 }] } })
})

it('closes those of an upload that has no part, and of one whose parts wrote nothing', async () => {
  const empty = await up.open(boss)
  const first = await company(boss, empty, 'First')
  expect(await up.undo(boss, empty, 0)).toMatchObject({ response: { partiesLeft: 0 } })
  expect(await isClosed(first)).toBe(true)

  const nothing = await up.open(boss)
  const second = await company(boss, nothing, 'Second')
  await up.send(boss, nothing, 1, [], { last: true })
  expect(await up.undo(boss, nothing, 1)).toMatchObject({ response: { run: { status: 'undone' } } })
  expect(await isClosed(second)).toBe(true)
})

it('stays when somebody else has used it since', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  await up.send(boss, run, 1, [fresh(1, {})], { last: true })
  const other = await up.open(boss)
  await up.send(boss, other, 1, [fresh(2, { owner: id })], { last: true })
  expect(leftOf(await up.undo(boss, run, 1))).toBe(0)
  expect(await isClosed(id)).toBe(false)
})

it('stays open and says so when who undoes it may not manage companies; the undoing goes on', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  await up.send(boss, run, 1, [fresh(1, { owner: id })], { last: true })
  const other = await db.person(at, ['loader'])
  const undone = await up.undo(other, run, 1)
  expect(undone).toMatchObject({
    response: { reverted: 1, partiesLeft: 1, run: { status: 'undone' } },
  })
  expect(await up.undo(other, run, 1)).toMatchObject({
    response: { replayed: true, partiesLeft: 1 },
  })
  expect(await isClosed(id)).toBe(false)
})

it('is not there for the comparison once it is closed, by name and by id', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  const ask = async (
    owner: { readonly ref: string } | { readonly value: string },
  ): Promise<unknown> => {
    const rows = [{ row: 1, as: null, cells: { crate_no: { value: 'C-9' }, owner } }]
    const file = { importId: 'crates', runId: null, opens: [], standIn: {}, rows }
    const said = await db.write(at, boss, (tx, writer) =>
      compareRows(tx, writer, { type: 'crate', file }, PARTS),
    )
    return said.ok ? said.rows[0] : said
  }
  expect(await ask({ ref: 'New' })).toMatchObject({ links: { owner: id } })
  expect(await ask({ value: id })).toMatchObject({ links: { owner: id } })
  await up.undo(boss, run, 0)
  expect(await isClosed(id)).toBe(true)
  for (const owner of [{ ref: 'New' }, { value: id }])
    expect(await ask(owner)).toMatchObject({ links: {} })
})

it('is closed to every new value and offered nowhere, and its name is read where it stands', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  const row = fresh(1, { owner: id })
  await up.send(boss, run, 1, [row, fresh(2, {})], { last: true })
  await up.undoAll(boss, run)

  const next1 = await up.open(boss)
  const sent = await up.send(boss, next1, 1, [fresh(3, { owner: id }), fresh(4, {})])
  expect(sent).toMatchObject({
    response: {
      written: [{ version: 1 }],
      refused: [{ row: 3, fields: [{ path: 'owner', code: 'party_unknown' }] }],
    },
  })
  const free = (await up.crates()).find(({ key, deleted }) => key === 'C-4' && !deleted)
  const changed = await up.send(boss, next1, 2, [next(free?.id ?? '', 1, { owner: id })])
  expect(changed).toMatchObject({
    response: { refused: [{ fields: [{ code: 'party_unknown' }] }] },
  })

  const offered = (ids?: readonly string[]): Promise<readonly string[]> =>
    db.write(at, boss, async (tx, writer) => {
      const grant = askRecord(writer.access, 'crate', 'read')
      if ('code' in grant) throw new Error(grant.code)
      const asks = { field: 'owner', limit: 50, ...(ids === undefined ? {} : { ids }) }
      const found = await writeOptions(tx, writer, grant, asks)
      if (!found.ok) throw new Error(found.code)
      return found.options.map(({ label }) => label)
    })
  expect((await offered()).toSorted()).toEqual(['th|em', 'us'])
  expect(await offered([id])).toEqual(['New'])
})

/** Opens a crate of a new company with an upload and undoes that: the crate is in the bin, the company closed. */
async function undoneUpload(): Promise<{ readonly id: string; readonly crate: string }> {
  const run = await up.open(boss)
  const id = await company(boss, run)
  const row = fresh(1, { owner: id })
  await up.send(boss, run, 1, [row], { last: true })
  await up.undoAll(boss, run)
  expect(await isClosed(id)).toBe(true)
  return { id, crate: row.id }
}
const crateOf = async (id: string): Promise<unknown> =>
  (await up.crates()).find((one) => one.id === id)

describe('is opened again with what names it (answer of 1 January 2027)', () => {
  it('by a record from the bin, whoever brings it back, and by nothing else they write', async () => {
    const { id, crate: back } = await undoneUpload()
    // may delete, and not manage companies
    const who = await db.person(at, ['loader'])
    expect(refusalsOf(await db.write(at, who, opening([crate('X-1', at.us)])))).toEqual([])
    expect(await isClosed(id)).toBe(true)
    expect(refusalsOf(await db.write(at, who, opening([restored('crate', back)])))).toEqual([])
    expect(await crateOf(back)).toMatchObject({ deleted: false, data: { owner: id } })
    expect(await isClosed(id)).toBe(false)
    expect(refusalsOf(await db.write(at, who, opening([crate('X-2', id)])))).toEqual([])
  })

  it('by undoing that the record was deleted, and by undoing that its company was changed', async () => {
    for (const change of ['deleted', 'owner'] as const) {
      const run = await up.open(boss)
      const id = await company(boss, run, change)
      const mine = crate(`Y-${change}`, id)
      await db.write(at, boss, opening([mine]))
      const gone =
        change === 'deleted'
          ? erased('crate', mine.id, 1)
          : changed('crate', mine.id, 1, { owner: at.us })
      const { operationId } = writtenOf(await db.write(at, boss, opening([gone])))
      await up.undo(boss, run, 0)
      expect([change, await isClosed(id)]).toEqual([change, true])
      const undone = await db.write(at, boss, undoing(operationId))
      expect(undone).toMatchObject({ outcome: 'reverted', records: 1, skipped: [] })
      expect(await crateOf(mine.id)).toMatchObject({ deleted: false, data: { owner: id } })
      expect([change, await isClosed(id)]).toEqual([change, false])
    }
  })

  it('by undoing an upload that had put another company in its place', async () => {
    const first = await up.open(boss)
    const id = await company(boss, first)
    const mine = crate('Z-1', id)
    await db.write(at, boss, opening([mine]))
    const second = await up.open(boss)
    await up.send(boss, second, 1, [next(mine.id, 1, { owner: at.us })], { last: true })
    await up.undo(boss, first, 0)
    expect(await isClosed(id)).toBe(true)
    await up.undoAll(boss, second)
    expect(await isClosed(id)).toBe(false)
  })

  it('also when it is just being closed: the record comes back after that and finds it closed', async () => {
    const run = await up.open(boss)
    const id = await company(boss, run)
    const mine = crate('V-1', id)
    await db.write(at, boss, opening([mine]))
    await db.write(at, boss, opening([erased('crate', mine.id, 1)]))
    const [closed, gate] = [signal(), signal()]
    const undone = db.write(at, boss, async (tx, writer) => {
      const answer = await undoRun(tx, writer, { id: run, person: boss.userId, part: 0 })
      closed.give()
      await gate.given
      return answer
    })
    await closed.given
    const other = await db.person(at, ['loader'])
    const back = db.write(at, other, opening([restored('crate', mine.id)]), {
      onRestart: gate.give,
    })
    expect(await undone).toMatchObject({ outcome: 'undone' })
    expect(refusalsOf(await back)).toEqual([])
    expect(await isClosed(id)).toBe(false)
  })

  it('also when it is to be closed meanwhile: who closes it waits and sees the record', async () => {
    const run = await up.open(boss)
    const id = await company(boss, run)
    const mine = crate('V-2', id)
    await db.write(at, boss, opening([mine]))
    await db.write(at, boss, opening([erased('crate', mine.id, 1)]))
    const other = await db.person(at, ['loader'])
    const writing = held(other, [restored('crate', mine.id)])
    await writing.there
    const undone = db.write(
      at,
      boss,
      (tx, writer) => undoRun(tx, writer, { id: run, person: boss.userId, part: 0 }),
      { onRestart: writing.go },
    )
    expect(refusalsOf(await writing.result)).toEqual([])
    expect(await undone).toMatchObject({ response: { run: { status: 'undone' } } })
    expect(await isClosed(id)).toBe(false)
  })
})

it('gives no work back to it', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  await db.owner.query('update party set closed_at = now() where id = $1', [id])
  expect(await isClosed(id)).toBe(true)
  const kinds = await db.write(at, boss, async (tx, writer) => {
    const work = [{ id: randomUUID(), partyId: id, isGiven: false }]
    const one = { id: randomUUID(), type: 'crate', work } as never
    return planWork(tx, writer, [one], { work: new Set(), given: new Set() } as never)
  })
  expect(kinds).toMatchObject({ given: [], skipped: [[expect.any(String), { code: 'invalid' }]] })
})

interface Signal {
  readonly give: () => void
  readonly given: Promise<void>
}
function signal(): Signal {
  let give = (): void => undefined
  const given = new Promise<void>((resolve) => {
    give = resolve
  })
  return {
    give: () => {
      give()
    },
    given,
  }
}

/** A write that stops after its statements until it is let go, and what it answered. */
interface Held {
  readonly go: () => void
  readonly there: Promise<void>
  readonly result: Promise<Wrote>
}
function held(who: Writer, rows: Parameters<typeof opening>[0]): Held {
  const [there, gate] = [signal(), signal()]
  const result = db.write(at, who, async (tx, writer) => {
    const wrote = await opening(rows)(tx, writer)
    there.give()
    await gate.given
    return wrote
  })
  return { go: gate.give, there: there.given, result }
}
const crate = (no: string, owner: string): Parameters<typeof opening>[0][number] => ({
  ...{ type: 'crate', id: randomUUID(), values: { crate_no: no, owner } },
})

it('meets a record that is just being written for it: the record stands and the company stays open', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  const other = await db.person(at, ['loader'])
  const writing = held(other, [crate('X-1', id)])
  await writing.there
  const restarts: string[] = []
  const undone = db.write(
    at,
    boss,
    (tx, writer) => undoRun(tx, writer, { id: run, person: boss.userId, part: 0 }),
    {
      onRestart: (reason) => {
        restarts.push(reason)
        writing.go()
      },
    },
  )
  expect(refusalsOf(await writing.result)).toEqual([])
  expect(await undone).toMatchObject({ response: { partiesLeft: 0, run: { status: 'undone' } } })
  // it met the writer, and asked again when they were done
  expect(restarts).toContain('locked')
  expect(await isClosed(id)).toBe(false)
})

it('is not closed between the question of a record whether it is open and the writing of it', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  const other = await db.person(at, ['loader'])
  const [asked, met] = [signal(), signal()]
  const written = db.write(at, other, async (tx, writer) => {
    const clock = clockIn('Europe/Istanbul')
    if (clock === null) throw new Error('no clock')
    const prepared = await prepareRows(tx, writer, [crate('X-1', id)], clock)
    // nothing of the record is in the database yet
    asked.give()
    await met.given
    const operation = await openOperation(tx, writer, { kind: 'edit', requestId: null })
    return writeRows(tx, writer, operation, prepared)
  })
  await asked.given
  const undone = db
    .write(
      at,
      boss,
      (tx, writer) => undoRun(tx, writer, { id: run, person: boss.userId, part: 0 }),
      {
        onRestart: met.give,
      },
    )
    .finally(met.give)
  expect(await undone).toMatchObject({ response: { run: { status: 'undone' } } })
  await written
  expect(await isClosed(id)).toBe(false)
})

it('is closed first: the record that comes meanwhile waits for that and is refused', async () => {
  const run = await up.open(boss)
  const id = await company(boss, run)
  const [closed, gate] = [signal(), signal()]
  const undone = db.write(at, boss, async (tx, writer) => {
    const answer = await undoRun(tx, writer, { id: run, person: boss.userId, part: 0 })
    closed.give()
    await gate.given
    return answer
  })
  await closed.given
  const other = await db.person(at, ['loader'])
  const wrote = db.write(at, other, opening([crate('X-1', id)]), { onRestart: gate.give })
  expect(await undone).toMatchObject({ outcome: 'undone' })
  expect(refusalsOf(await wrote)).toEqual([expect.stringContaining('owner:party_unknown')])
  expect(await isClosed(id)).toBe(true)
})
