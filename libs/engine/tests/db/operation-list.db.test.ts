// The list of operations (decision 0014 §8 rule 7, §9): who sees which kind, the number of records that is told, the
// order, the pages, and that the two ways it is asked in answer alike.
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { effectiveAccess, listOperations } from '../../src/index.ts'
import type { Access, ListedOperation, OperationPage, PeopleLevel } from '../../src/index.ts'
import { access, COMPILED } from './definition.ts'
import { person } from '../support.ts'
import { openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

interface Operation {
  readonly id: string
  readonly kind: string
  readonly changes: readonly TestRecord[]
  readonly reverts?: string
}

/** The project at hand, from 1: an id belongs to one operation of the whole database. */
let projects = 0
/** Ids in the order they are made: the n-th of a project is newer than every one before it. */
const idAt = (n: number): string =>
  `0190a000-${String(projects).padStart(4, '0')}-7000-8000-${String(n).padStart(12, '0')}`

async function addOperations(world: World, all: readonly Operation[]): Promise<void> {
  const { accountId, projectId, userId } = world
  const place = [accountId, projectId, userId]
  await db.owner.query(
    `insert into operation (id, account_id, project_id, kind, actor_id, created_by, reverts_operation_id, detail,
                            created_at, started_at)
     select id, $1, $2, kind, $3, $3, undone, '{"action":"party_added"}',
            now() - n * interval '1 minute', now() - n * interval '1 minute'
       from unnest($4::uuid[], $5::text[], $6::uuid[]) with ordinality u (id, kind, undone, n)`,
    [
      ...place,
      all.map(({ id }) => id),
      all.map(({ kind }) => kind),
      all.map((o) => o.reverts ?? null),
    ],
  )
  // two fields of every record: a record is counted once
  const changes = all.flatMap(({ id, changes: records }) =>
    records.flatMap((r) => [
      [id, r.id, 'note'],
      [id, r.id, 'cost'],
    ]),
  )
  await db.owner.query(
    `insert into record_change (account_id, project_id, created_by, operation_id, record_id, path)
     select $1, $2, $3, * from unnest($4::uuid[], $5::uuid[], $6::text[])`,
    [...place, ...[0, 1, 2].map((i) => changes.map((change) => change[i]))],
  )
}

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
  db.inScope(world, (tx) => listOperations(tx, { access: who, people }, page, world))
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
      actorId: world.userId,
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
      // an undo that says it undoes a definition is one, whatever it changed
      { id: idAt(4), kind: 'revert', changes: [ours], reverts: idAt(1) },
    ])
    const near = access(['near'], { partyId: us })
    expect(ids(await list(world, near))).toEqual([idAt(3)])
    const viewer = { ...near, definition: 'view' } as const
    expect(ids(await list(world, viewer))).toEqual([4, 3, 2, 1].map(idAt))
    const boss = effectiveAccess(COMPILED, person([], { accountOwner: true, isMember: false }))
    expect(ids(await list(world, boss))).toEqual([4, 3, 2, 1].map(idAt))
  })

  it('a kind that is not known is shown to nobody', async () => {
    const { world, ours } = await project()
    await db.owner.query('alter table operation drop constraint operation_kind_check')
    await addOperations(world, [{ id: idAt(1), kind: 'something_new', changes: [ours] }])
    const boss = effectiveAccess(COMPILED, person([], { accountOwner: true, isMember: false }))
    expect(await list(world, boss, 'owner')).toEqual([])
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
      expect(rest).toContain('with s as materialized (select array(')
      // the size of the set chooses the way: neither suits both somebody with ten records and one with thousands
      expect(rest.match(/cardinality\(s\.ids\) <= /gu)).toHaveLength(2)
      expect(rest).toMatch(/c\.record_id = any \(\(select s\.ids from s\)::uuid\[\]\)/u)
      expect(rest).toMatch(/\(c\.record_id in \(select unnest\(s\.ids\) from s\)\) is true/u)
      expect(rest).not.toContain('case x.type when')
    } finally {
      query.mockRestore()
    }
  })
})
