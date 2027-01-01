// value_proposal (0050, decision 0034 §7): a value that waits for a yes. Open once per side and place, closed once and
// then never changed again, what was asked for given once, every end inside the project.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
/** A second project of the same account. */
let sibling: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  sibling = await seedTenant(owner, tenant)
})
afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

const done = { ok: true, rowCount: 1 }
const refused = (code: string): object => ({ ok: false, code })
const json = (value: unknown): string => JSON.stringify(value)

async function propose(over: Row = {}): Promise<{ readonly id: string; readonly made: Outcome }> {
  const id = randomUUID()
  const row = { ...(await buildRow(app, 'value_proposal', tenant)), id, ...over }
  return { id, made: await attempt(app, ...insertStatement(app, 'value_proposal', row)) }
}
const close = (id: string, status: string, more = ''): Promise<Outcome> =>
  attempt(
    app,
    `update value_proposal set status = $2, decided_by = $3, decided_at = now()${more} where id = $1`,
    [id, status, tenant.userId],
  )

describe('what is asked for', () => {
  it('fills a place, changes what stands there, or empties it; to ask for what stands there is none', async () => {
    await asTenant(async () => {
      expect((await propose({ before: null, value: json('A') })).made).toMatchObject(done)
      expect((await propose({ before: json('A'), value: json('B') })).made).toMatchObject(done)
      expect((await propose({ before: json('A'), value: null })).made).toMatchObject(done)
      for (const pair of [
        { before: null, value: null },
        { before: json(1), value: json(1) },
        { before: json(null), value: json('A') },
        { before: json('A'), value: json(null) },
        // nothing is told in one way, as in the history
        ...['', [], {}].flatMap((nothing) => [
          { before: json(nothing), value: json('A') },
          { before: json('A'), value: json(nothing) },
        ]),
      ])
        expect((await propose(pair)).made).toMatchObject(refused(PG.checkViolation))
    })
  })

  it('stands at a field, or at one of an item of a group', async () => {
    await asTenant(async () => {
      for (const path of ['sealed_on', 'rt.result'])
        expect((await propose({ path })).made, path).toMatchObject(done)
      const long = 'a'.repeat(201)
      for (const path of ['', 'Bad Path..', 'rt.', '.result', 'a.b.c', '@created', 'a\n', long])
        expect((await propose({ path })).made, path).toMatchObject(refused(PG.checkViolation))
    })
  })

  it('is given once: nobody writes it again', async () => {
    await asTenant(async () => {
      const { id } = await propose()
      for (const column of [
        ...['path', 'value', 'before', 'record_id', 'record_seq', 'party_id', 'owner_party_id'],
        ...['run_id', 'source_operation_id', 'record_type', 'created_by'],
      ])
        expect(
          await attempt(app, `update value_proposal set ${column} = ${column} where id = $1`, [id]),
        ).toMatchObject(refused(PG.insufficientPrivilege))
    })
  })

  it('says after which change of the record it was asked', async () => {
    await asTenant(async () => {
      expect((await propose({ record_seq: null })).made).toMatchObject(refused(PG.notNullViolation))
      expect((await propose({ record_seq: -1 })).made).toMatchObject(refused(PG.checkViolation))
    })
  })

  it('points at nothing of another project', async () => {
    await asTenant(async () => {
      const ends: readonly (readonly [string, string | undefined])[] = [
        ['record_id', sibling.recordId],
        ['run_id', sibling.importRunId],
        ['source_operation_id', sibling.operationId],
        ['party_id', sibling.partyId],
        ['owner_party_id', sibling.partyId],
      ]
      for (const [column, id] of ends)
        expect((await propose({ [column]: id })).made, column).toMatchObject(
          refused(PG.foreignKeyViolation),
        )
      const { id } = await propose()
      expect(
        await close(id, 'accepted', `, operation_id = '${sibling.operationId}'`),
      ).toMatchObject(refused(PG.foreignKeyViolation))
      expect(
        await close(id, 'withdrawn', `, decided_party_id = '${sibling.partyId}'`),
      ).toMatchObject(refused(PG.foreignKeyViolation))
    })
  })
})

describe('one side waits once at a place', () => {
  it('of one company it is open once, whoever asks; another company asks beside it', async () => {
    const other = randomUUID()
    await insertRow(owner, 'party', {
      ...{ id: other, account_id: tenant.accountId, project_id: tenant.projectId },
      ...{ key: 'other', name: 'Other', kind: 'subcontractor', created_by: tenant.userId },
    })
    const [colleague] = tenant.spareUserIds
    await asTenant(async () => {
      const { id } = await propose({ path: 'day' })
      expect((await propose({ path: 'day', created_by: colleague })).made).toMatchObject(
        refused(PG.uniqueViolation),
      )
      expect((await propose({ path: 'day', party_id: other })).made).toMatchObject(done)
      expect((await propose({ path: 'k1.day' })).made).toMatchObject(done)
      await close(id, 'withdrawn')
      expect((await propose({ path: 'day' })).made).toMatchObject(done)
    })
  })

  it('two people of no company are two sides', async () => {
    const [colleague] = tenant.spareUserIds
    const ours = { path: 'day', party_id: null }
    await asTenant(async () => {
      expect((await propose(ours)).made).toMatchObject(done)
      expect((await propose({ ...ours, created_by: colleague })).made).toMatchObject(done)
      expect((await propose(ours)).made).toMatchObject(refused(PG.uniqueViolation))
    })
  })
})

describe('the answer', () => {
  it('comes after the question: a row begins open', async () => {
    await asTenant(async () => {
      const answered = { status: 'accepted', decided_by: tenant.userId, decided_at: new Date() }
      expect((await propose(answered)).made).toMatchObject(refused('QK002'))
      expect((await propose({ decided_by: tenant.userId })).made).toMatchObject(
        refused(PG.checkViolation),
      )
    })
  })

  it.each(['accepted', 'rejected', 'withdrawn'])('%s: then the row stays as it is', async (to) => {
    const nextOnes = ['accepted', 'rejected', 'withdrawn', 'open']
    await asTenant(async () => {
      const { id } = await propose()
      expect(await close(id, to)).toMatchObject(done)
      for (const next of nextOnes) expect(await close(id, next)).toMatchObject(refused('QK002'))
    })
    // for the owner of the table too
    await inSession(owner, tenant, async () => {
      const row = await buildRow(owner, 'value_proposal', tenant)
      await insertRow(owner, 'value_proposal', row)
      const write = (status: string): Promise<Outcome> =>
        attempt(
          owner,
          `update value_proposal set status = $2, decided_by = $3, decided_at = now() where id = $1`,
          [row['id'], status, tenant.userId],
        )
      expect(await write(to)).toMatchObject(done)
      for (const next of nextOnes) expect(await write(next)).toMatchObject(refused('QK002'))
    })
  })

  it('says for which company it was given, and only once it is given', async () => {
    const party = `decided_party_id = '${tenant.partyId}'`
    await asTenant(async () => {
      const wrong = refused(PG.checkViolation)
      expect((await propose({ decided_party_id: tenant.partyId })).made).toMatchObject(wrong)
      const { id } = await propose()
      const write = (): Promise<Outcome> =>
        attempt(app, `update value_proposal set ${party} where id = $1`, [id])
      expect(await write()).toMatchObject(wrong)
      expect(await close(id, 'withdrawn', `, ${party}`)).toMatchObject(done)
      expect(await write()).toMatchObject(refused('QK002'))
      // whoever works for no company decides for none
      expect(await close((await propose()).id, 'rejected')).toMatchObject(done)
    })
  })

  it('says who and when, names an operation only with a yes and a note only with a no', async () => {
    await asTenant(async () => {
      const { id } = await propose()
      const operation = `, operation_id = '${tenant.operationId}'`
      const wrong = refused(PG.checkViolation)
      expect(
        await attempt(app, `update value_proposal set status = 'rejected' where id = $1`, [id]),
      ).toMatchObject(wrong)
      expect(await close(id, 'rejected', operation)).toMatchObject(wrong)
      expect(await close(id, 'accepted', `, decision_note = 'x'`)).toMatchObject(wrong)
      expect(await close(id, 'rejected', `, decision_note = ''`)).toMatchObject(wrong)
      expect(await close(id, 'rejected', `, decision_note = 'no report'`)).toMatchObject(done)
      const second = await propose()
      expect(await close(second.id, 'accepted', operation)).toMatchObject(done)
    })
  })
})
