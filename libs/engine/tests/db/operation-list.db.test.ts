// The list of operations (decision 0014 §8 rule 7, §9): who sees which kind, the number of records that is told, the
// order, the pages, and that the two ways it is asked in answer alike.
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { effectiveAccess, listOperations, rowFilter } from '../../src/index.ts'
import type { Access, ListedOperation, OperationPage, PeopleLevel } from '../../src/index.ts'
import { access, COMPILED } from './definition.ts'
import { LIMITS } from '../../src/access/operation-list.ts'
import { NO_DOUBTS, person } from '../support.ts'
import { addOperations as writeOperations } from './operations.ts'
import type { TestOperation } from './operations.ts'
import { openTestDatabase, record, rowsOf } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

/** The project at hand, from 1: an id belongs to one operation of the whole database. */
let projects = 0
/** Ids in the order they are made: the n-th of a project is newer than every one before it. */
const idAt = (n: number): string =>
  `0190a000-${String(projects).padStart(4, '0')}-7000-8000-${String(n).padStart(12, '0')}`

const addOperations = (world: World, all: readonly TestOperation[]): Promise<void> =>
  writeOperations(db.owner, world, all)

async function project(): Promise<{
  world: World
  us: string
  ours: TestRecord
  theirs: TestRecord
  gone: TestRecord
}> {
  projects += 1
  const [us, them] = [randomUUID(), randomUUID()]
  const world = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
  const [ours, theirs, gone] = [
    record('job', { party: us }),
    record('job', { party: them }),
    record('job', { party: us, deleted: true }),
  ] as [TestRecord, TestRecord, TestRecord]
  await db.add(world, [ours, theirs, gone])
  return { world, us, ours, theirs, gone }
}

const list = (
  world: World,
  who: Access,
  people: PeopleLevel = null,
  page: OperationPage = { limit: 50 },
): Promise<readonly ListedOperation[]> =>
  db.inScope(world, (tx) =>
    listOperations(
      tx,
      { access: who, people, models: NO_DOUBTS, userId: world.userId },
      page,
      world,
    ),
  )
const ids = (all: readonly { id: string }[]): string[] => all.map(({ id }) => id)

describe('who sees which operation', () => {
  it('on records: whoever sees one of them, and the number of those they see', async () => {
    const { world, us, ours, theirs, gone } = await project()
    const operations = [
      { id: idAt(1), kind: 'edit', changes: [theirs] },
      { id: idAt(2), kind: 'bulk_edit', changes: [ours, theirs] },
      { id: idAt(3), kind: 'import', changes: [ours] },
      { id: idAt(4), kind: 'edit', changes: [gone] },
      { id: idAt(5), kind: 'rule_apply', changes: [ours] },
      { id: idAt(6), kind: 'edit', changes: [] },
      { id: idAt(7), kind: 'revert', changes: [ours], reverts: idAt(3) },
      { id: idAt(8), kind: 'revert', changes: [theirs], reverts: idAt(1) },
    ]
    await addOperations(world, operations)
    const seen = await list(world, access(['near'], { partyId: us }))
    // newest first although it began last: created_at runs the other way
    expect(seen.map(({ id, records }) => [id, records])).toEqual([
      [idAt(7), 1],
      [idAt(5), 1],
      [idAt(3), 1],
      [idAt(2), 1],
    ])
    expect(seen[0]).toMatchObject({
      kind: 'revert',
      revertsId: idAt(3),
      // what an import wrote is not done again (decision 0034, contract §2)
      state: 'not_revertible',
      detail: null,
    })
    const all = await list(world, access(['all'], { partyId: null }))
    expect(all.map(({ id, records }) => [id, records])).toEqual([
      [idAt(8), 1],
      [idAt(7), 1],
      [idAt(5), 1],
      [idAt(3), 1],
      [idAt(2), 2],
      [idAt(1), 1],
    ])
    expect(await list(world, access([], { partyId: us }))).toEqual([])
  })

  it.each([
    ['of those asked one by one', 0],
    ['of the older ones', 200],
  ])('an undone operation the person is not shown is not named: %s', async (_name, newer) => {
    const { world, us, ours, theirs } = await project()
    // theirs came to us with the undoing of the first; the third is ours on both sides
    const operations = [
      { id: idAt(1), kind: 'import', changes: [theirs] },
      { id: idAt(2), kind: 'revert', changes: [ours, theirs], reverts: idAt(1) },
      { id: idAt(3), kind: 'edit', changes: [ours] },
      { id: idAt(4), kind: 'revert', changes: [ours], reverts: idAt(3) },
      { id: idAt(5), kind: 'definition_change', changes: [] },
      { id: idAt(6), kind: 'revert', changes: [ours], reverts: idAt(5) },
      // what an undoing is about decides who sees it, also when it is undone itself
      { id: idAt(7), kind: 'revert', changes: [ours], reverts: idAt(6) },
      ...Array.from({ length: newer }, (_v, i) => ({
        ...{ id: idAt(i + 8), kind: 'edit', changes: [] },
      })),
    ]
    await addOperations(world, operations)
    const told = async (who: Access): Promise<unknown> =>
      (await list(world, who)).map(({ id, kind, revertsId }) => [id, kind, revertsId])
    const near = access(['near'], { partyId: us })
    const ofRecords = (first: string | null): readonly unknown[] => [
      [idAt(4), 'revert', idAt(3)],
      [idAt(3), 'edit', null],
      [idAt(2), 'revert', first],
    ]
    const last = [idAt(7), 'revert', null]
    expect(await told(near)).toEqual([last, ...ofRecords(null)])
    const definition = [
      [idAt(7), 'revert', idAt(6)],
      [idAt(6), 'revert', idAt(5)],
      [idAt(5), 'definition_change', null],
    ]
    expect(await told({ ...near, definition: 'view' })).toEqual([...definition, ...ofRecords(null)])
    expect(await told(access(['all'], { partyId: null }))).toEqual([
      last,
      ...ofRecords(idAt(1)),
      [idAt(1), 'import', null],
    ])
  })

  it('on people: with a level, given apart from the access and never read from it', async () => {
    const { world, us, ours } = await project()
    await addOperations(world, [
      { id: idAt(1), kind: 'edit', changes: [ours] },
      { id: idAt(2), kind: 'membership', changes: [] },
    ])
    const near = access(['near'], { partyId: us })
    expect(ids(await list(world, near))).toEqual([idAt(1)])
    // what the gate left in the access does not count
    expect(ids(await list(world, access(['near'], { partyId: us, people: 'manager' })))).toEqual([
      idAt(1),
    ])
    for (const level of ['manager', 'owner'] as const) {
      const seen = await list(world, near, level)
      expect(ids(seen)).toEqual([idAt(2), idAt(1)])
      expect(seen[0]?.detail).toEqual({ action: 'party_added' })
      expect(seen[1]?.detail).toBeNull()
    }
  })

  it('on the definition, and the undoing of one: with the definition at least on view', async () => {
    const { world, us, ours } = await project()
    await addOperations(world, [
      { id: idAt(1), kind: 'definition_change', changes: [] },
      { id: idAt(2), kind: 'revert', changes: [], reverts: idAt(1) },
      { id: idAt(3), kind: 'edit', changes: [ours] },
      { id: idAt(4), kind: 'definition_change', changes: [] },
      // an undo that says it undoes a definition is one, whatever it changed
      { id: idAt(5), kind: 'revert', changes: [ours], reverts: idAt(4) },
    ])
    const near = access(['near'], { partyId: us })
    expect(ids(await list(world, near))).toEqual([idAt(3)])
    const viewer = { ...near, definition: 'view' } as const
    expect(ids(await list(world, viewer))).toEqual([5, 4, 3, 2, 1].map(idAt))
    const boss = effectiveAccess(COMPILED, person([], { accountOwner: true, isMember: false }))
    expect(ids(await list(world, boss))).toEqual([5, 4, 3, 2, 1].map(idAt))
  })

  it.each([
    ['of those asked one by one', 0],
    ['of the older ones', 200],
  ])('a type the person does not read, beside one they do: %s', async (_name, newer) => {
    const { world, us, ours } = await project()
    const card = record('sheet', { party: us, created: us })
    await db.add(world, [card])
    await addOperations(world, [
      { id: idAt(1), kind: 'edit', changes: [card] },
      { id: idAt(2), kind: 'bulk_edit', changes: [ours, card] },
      { id: idAt(3), kind: 'revert', changes: [card], reverts: idAt(1) },
      ...Array.from({ length: newer }, (_v, i) => i + 4).map((n) => ({
        ...{ id: idAt(n), kind: 'edit', changes: [] },
      })),
    ])
    const told = async (roles: readonly string[], partyId: string | null): Promise<unknown> =>
      (await list(world, access(roles, { partyId }))).map(({ id, records }) => [id, records])
    expect(await told(['near'], us)).toEqual([
      [idAt(3), 1],
      [idAt(2), 2],
      [idAt(1), 1],
    ])
    // one role with its own records, one that sees all of the types it reads
    expect(await told(['near_jobs'], us)).toEqual([[idAt(2), 1]])
    expect(await told(['all_jobs'], null)).toEqual([[idAt(2), 1]])
  })

  it('the statement stays in the project by itself, not only by the policy of the tables', async () => {
    const add = async (): Promise<World & { us: string }> => {
      const { world, us, ours } = await project()
      const older = Array.from({ length: 200 }, (_v, i) => i + 5)
      await addOperations(world, [
        { id: idAt(1), kind: 'edit', changes: [ours] },
        { id: idAt(2), kind: 'membership', changes: [] },
        { id: idAt(3), kind: 'definition_change', changes: [] },
        { id: idAt(4), kind: 'revert', changes: [], reverts: idAt(3) },
        ...older.map((n) => ({
          id: idAt(n),
          kind: n % 50 === 0 ? 'membership' : 'edit',
          changes: [],
        })),
      ])
      return { ...world, us }
    }
    const [first, second] = [await add(), await add()]
    for (const world of [first, second]) {
      const who = {
        access: access(['near'], { partyId: world.us }),
        people: 'owner',
        userId: world.userId,
      } as const
      const viewer = {
        ...who,
        models: NO_DOUBTS,
        access: { ...who.access, definition: 'view' as const },
      }
      const ask = (tx: ScopedDb): Promise<readonly ListedOperation[]> =>
        listOperations(tx, viewer, { limit: 50 }, world)
      const seen = await db.inScope(world, ask)
      expect(seen).toHaveLength(8)
      expect(await db.asOwner(ask)).toEqual(seen)
    }
  })

  it('a kind that is not known is shown to nobody', async () => {
    const { world, ours } = await project()
    await db.owner.query('alter table operation drop constraint operation_kind_check')
    await addOperations(world, [{ id: idAt(1), kind: 'something_new', changes: [ours] }])
    const boss = effectiveAccess(COMPILED, person([], { accountOwner: true, isMember: false }))
    expect(await list(world, boss, 'owner')).toEqual([])
  })
})

describe('a page that cannot be asked', () => {
  it.each([
    ...[0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 1_001].map((limit) => ({ limit })),
    { limit: '5' as unknown as number },
    ...['', 'abc', `${idAt(1)} `, `{${idAt(1)}}`].map((before) => ({ limit: 5, before })),
  ])('%j is refused before the database is asked', async (page) => {
    const nobody = undefined as unknown as ScopedDb
    const viewer = {
      access: access(['near']),
      people: null,
      models: NO_DOUBTS,
      userId: randomUUID(),
    }
    const at = { projectId: randomUUID() }
    await expect(listOperations(nobody, viewer, page, at)).rejects.toThrow(RangeError)
  })
})

describe('whoever sees more records than are fetched', () => {
  it('is given the same: only operations on a record they see, and the number of those', async () => {
    const { world, us, ours, theirs, gone } = await project()
    // with `ours` one more than are fetched, so the operations are walked
    const more = Array.from({ length: LIMITS.fetched.records }, () => record('job', { party: us }))
    await db.add(world, more)
    const [second, third] = more as [TestRecord, TestRecord]
    const changesOf = (n: number): readonly TestRecord[] => {
      if (n > 60) return n % 2 === 0 ? [theirs] : []
      if (n % 10 === 0) return [ours, theirs, second, third, gone]
      if (n % 10 === 5) return [third]
      return n % 10 === 6 ? [gone] : [theirs]
    }
    const operations = Array.from({ length: 260 }, (_v, i) => i + 1).map((n) => ({
      ...{ id: idAt(n), kind: 'edit', changes: changesOf(n) },
    }))
    await addOperations(world, operations)
    const near = access(['near'], { partyId: us })
    const visible = await db.inScope(world, async (tx) => {
      const grant = near.record('job', 'read')
      if (grant === null) throw new Error('no grant')
      const { covers } = rowFilter(grant, world)
      return rowsOf<{ n: number }>(
        tx,
        sql`select count(*)::int as n from record r where ${covers('r')}`,
      )
    })
    expect(visible).toEqual([{ n: LIMITS.fetched.records + 1 }])
    const expected = [60, 55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 5].map((n) => [
      idAt(n),
      n % 10 === 0 ? 3 : 1,
    ])
    const told = async (page: OperationPage): Promise<unknown> =>
      (await list(world, near, null, page)).map(({ id, records }) => [id, records])
    expect(await told({ limit: 50 })).toEqual(expected)
    expect(await told({ limit: 4, before: idAt(50) })).toEqual(expected.slice(3, 7))
    // one record fewer and they are fetched: the other way, the same answer
    await db.owner.query('update record set deleted_at = now(), deleted_by = $2 where id = $1', [
      more.at(-1)?.id,
      world.userId,
    ])
    expect(await told({ limit: 50 })).toEqual(expected)
  })
})

describe('a long history', () => {
  const COUNT = 460
  /** Every seventh operation changes a record of ours beside one of theirs; the two newest hundred none. */
  async function history(importOf = 0): Promise<{ world: World; us: string; expected: string[] }> {
    const { world, us, ours, theirs } = await project()
    const many = Array.from({ length: importOf }, () => record('job', { party: theirs.party }))
    await db.add(world, many)
    const isOurs = (n: number): boolean => n % 7 === 0 && n <= COUNT - 200
    const operations = Array.from({ length: COUNT }, (_v, i) => i + 1).map((n) => ({
      id: idAt(n),
      kind: 'edit',
      changes: isOurs(n) ? [ours, theirs] : n === COUNT - 5 ? [theirs, ...many] : [theirs],
    }))
    await addOperations(world, operations)
    const expected = operations.filter((_o, i) => isOurs(i + 1)).map(({ id }) => id)
    return { world, us, expected: expected.reverse() }
  }

  it.each([
    ['the older ones are found beyond the newest', 0],
    ['also when an import near the top is too large to be asked one by one', 2_600],
  ])('%s', async (_name, importOf) => {
    const { world, us, expected } = await history(importOf)
    const near = access(['near'], { partyId: us })
    const found = await list(world, near, null, { limit: 20 })
    expect(ids(found)).toEqual(expected.slice(0, 20))
    expect(new Set(found.map(({ records }) => records))).toEqual(new Set([1]))
    // the pages after it, by the last id of the one before
    const second = await list(world, near, null, { limit: 20, before: found.at(-1)?.id })
    expect(ids(second)).toEqual(expected.slice(20))
    expect(await list(world, near, null, { limit: 20, before: second.at(-1)?.id })).toEqual([])
    // whoever sees all of it: a page from both parts, without a gap or a repeat
    const all = await list(world, access(['all'], { partyId: null }), null, { limit: 300 })
    expect(ids(all)).toEqual(Array.from({ length: 300 }, (_v, i) => idAt(COUNT - i)))
    expect(all[5]?.records).toBe(1 + importOf)
  })

  it.each([
    ['', 0, COUNT - 199],
    [', and only down to an import with more changes than a week of work', 2_600, COUNT - 4],
  ])('is asked one by one at the top%s, below it with one set', async (_name, importOf, since) => {
    const { world, us } = await history(importOf)
    const query = vi.spyOn(pg.Client.prototype, 'query')
    try {
      await list(world, access(['near'], { partyId: us }))
      const sent = query.mock.calls.map(
        (call: readonly unknown[]) => call[0] as { text?: string } | string,
      )
      const values = query.mock.calls.flatMap((call: readonly unknown[]) =>
        Array.isArray(call[1])
          ? (call[1] as unknown[])
          : ((call[0] as { values?: unknown[] }).values ?? []),
      )
      // the oldest operation that is asked for itself
      expect(values).toContain(idAt(since))
      expect(values).not.toContain(idAt(since - 1))
      const texts = sent.map((q) =>
        (typeof q === 'string' ? q : (q.text ?? '')).replaceAll(/\s+/gu, ' '),
      )
      const listing = texts.filter((text) => /select p\.\*/u.test(text))
      expect(texts.some((text) => text.includes(`set_config('jit', 'off', true)`))).toBe(true)
      expect(listing).toHaveLength(2)
      const [top, rest] = listing as [string, string]
      expect(top).toMatch(/o\.id >= \$\d+::uuid/u)
      expect(top).toContain('case x.type when')
      expect(rest).toMatch(/with .*"seen_0" as materialized \(select array\(/u)
      // the size of the sets chooses the way: neither suits both somebody with ten records and one with thousands
      expect(rest.match(/cardinality\(s\.ids\) from "seen_0" s\) <= /gu)).toHaveLength(3)
      expect(rest).toMatch(
        /c\.record_id = any \(array\(select unnest\(s\.ids\) from "seen_0" s\)\)/u,
      )
      expect(rest).toMatch(
        /\(c\.record_id in \(select unnest\(s\.ids\) from "seen_0" s\)\) is true/u,
      )
      // wherever changes are read: at the top to ask and to count, below to fetch, to ask and to count; and in both
      // whether the operation that was undone is shown
      for (const [text, times] of [
        [top, 3],
        [rest, 4],
      ] as const) {
        const all = text.split('from record_change c where').slice(1)
        // and once a few of them, for whether the person is offered to undo the operation
        const isFew = (part: string): boolean =>
          /^[^;]*? limit \$\d+ offset 0\) c where not c\.by_engine /u.test(part)
        expect(all.filter(isFew)).toHaveLength(1)
        const read = all.filter((part) => !isFew(part))
        expect(read).toHaveLength(times)
        for (const part of read) expect(part).toMatch(/^[^;]*?::text\[\]\) offset 0\) c /u)
      }
    } finally {
      query.mockRestore()
    }
  })
})
