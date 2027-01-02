// How long it takes to count, to list and to accept what waits (decision 0009): the first big upload has just come, and
// the database has counted nothing yet.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { acceptProposals, countProposals, groupProposals, listProposals } from '../../src/index.ts'
import type { ProposalReader } from '../../src/index.ts'
import { ASKING_DEFINITION, askingIn } from './asking-world.ts'
import type { Asking } from './asking-world.ts'
import { openWriteDatabase } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

const RECORDS = 25_000
let db: WriteDatabase
let here: Asking
beforeAll(async () => {
  db = await openWriteDatabase(ASKING_DEFINITION)
  here = await askingIn(db)
  await db.owner.query('alter table record set (autovacuum_enabled = false)')
  await db.owner.query('alter table value_proposal set (autovacuum_enabled = false)')
  const { accountId, projectId, us } = here.at
  const ids = Array.from({ length: RECORDS }, () => randomUUID())
  const model = await here.crate()
  await db.owner.query(
    `insert into record (id, account_id, project_id, type, key, data, definition_version_id, created_by, updated_by, party_id)
     select u.id, r.account_id, r.project_id, r.type, u.id::text, jsonb_build_object('crate_no', u.id, 'owner', r.party_id),
            r.definition_version_id, r.created_by, r.updated_by, r.party_id
       from record r, unnest($2::uuid[]) as u (id) where r.id = $1`,
    [model, ids],
  )
  await db.owner.query(
    `insert into value_proposal (id, account_id, project_id, record_type, record_id, record_seq, path, before, value,
                                 party_id, owner_party_id, created_by)
     select gen_random_uuid(), $1, $2, 'crate', u.id, 0, p.path, null, '"blue"', $3, $3, $4
       from unnest($5::uuid[]) as u (id), unnest(array['left.outcome', 'outcome']) as p (path)`,
    [accountId, projectId, us, here.sub.userId, ids],
  )
}, 120_000)
afterAll(() => db.close())

const timed = async <T>(work: Parameters<typeof run<T>>[0]): Promise<readonly [T, number]> => {
  const from = performance.now()
  return [await run(work), performance.now() - from]
}
function run<T>(
  work: (
    tx: Parameters<typeof countProposals>[0],
    reader: ProposalReader & Parameters<typeof acceptProposals>[1],
    grant: Parameters<typeof countProposals>[2],
  ) => Promise<T>,
): Promise<T> {
  return db.write(here.at, here.main, (tx, writer) => {
    const grant = writer.access.record('crate', 'read')
    if (grant === null) throw new Error('reads no crates')
    return work(tx, writer, grant)
  })
}

it('50.000 that wait are counted, grouped and listed in a second each, without statistics', async () => {
  const { rows } = await db.owner.query<{ n: number }>(
    `select count(*)::int as n from pg_stats where tablename in ('value_proposal', 'record')`,
  )
  expect(rows).toEqual([{ n: 0 }])
  const [counts, counting] = await timed(countProposals)
  const [{ groups }, grouping] = await timed(groupProposals)
  const [page, listing] = await timed((tx, reader, grant) =>
    listProposals(tx, reader, grant, { side: 'decide', status: 'open' }),
  )
  expect(counts.toDecide).toEqual({ values: 2 * RECORDS, records: RECORDS })
  expect(groups).toMatchObject([{ values: 2 * RECORDS }])
  expect(page?.proposals).toHaveLength(200)
  // a quarter of it; a plan that reads all records once for each value takes more than twenty
  expect(Math.max(counting, grouping, listing)).toBeLessThan(1000)
})

it('a thousand values are accepted in less than three seconds', async () => {
  const requestId = randomUUID()
  const { rows } = await db.owner.query<{ id: string }>(
    `select v.id from value_proposal v where v.status = 'open' and v.project_id = $1
      order by v.record_id limit 1000`,
    [here.at.projectId],
  )
  const ids = rows.map(({ id }) => id)
  let taken = 0
  let written = 0
  // a record has two, so that two parts hold at most 400 records each
  for (const part of [ids.slice(0, 500), ids.slice(500)]) {
    const [told, ms] = await timed((tx, writer, grant) =>
      acceptProposals(tx, writer, grant, { requestId, person: here.main.userId, ids: part }),
    )
    taken += ms
    written += told.outcome === 'accepted' ? told.written.length : 0
  }
  expect(written).toBe(1000)
  expect(taken).toBeLessThan(3000)
})

it('a part has no more records than it may', async () => {
  const { rows } = await db.owner.query<{ id: string }>(
    `select v.id from value_proposal v where v.status = 'open' and v.path = 'outcome' and v.project_id = $1 limit 401`,
    [here.at.projectId],
  )
  const told = await run((tx, writer, grant) =>
    acceptProposals(tx, writer, grant, {
      ...{ requestId: randomUUID(), person: here.main.userId },
      ids: rows.map(({ id }) => id),
    }),
  )
  expect(told).toEqual({ outcome: 'part_too_large' })
})
