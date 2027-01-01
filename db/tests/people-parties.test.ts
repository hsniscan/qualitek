// Adding and changing the parties of a project (decision 0013 §4, §10, §11): every answer, what is
// written, what counts as "in use", the cap, who is refused without a lock, and the races on two
// real connections. The functions run as the application role; the owner only prepares and reads.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  extraSession,
  newProject,
  newUserWithSession,
  setAccountStatus,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf } from './helpers/auth.ts'
import { beginScope, install, installLock, uninstallRoles, writeRevert } from './helpers/install.ts'
import { addSecondOwner, backendPid, newFirm, untilWaiting } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  installedFirm,
  invite,
  memberOf,
  membershipOperations,
  newParty,
  partyAdd,
  partyUpdate,
} from './helpers/people.ts'
import type { PartyArgs, PartyCall } from './helpers/people.ts'
import { buildRow, insertRow, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import { ACTING_ROLES, SUBMITTED_AT } from './helpers/steps.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

/** NOWAIT or lock_timeout found the row locked. */
const LOCK_NOT_AVAILABLE = '55P03'
const PARTIES_PER_PROJECT = 200

const WRITERS: [string, PartyCall][] = [
  ['app_party_add', partyAdd],
  ['app_party_update', partyUpdate],
]

interface PartyRow {
  readonly id: string
  readonly account_id: string
  readonly key: string
  readonly name: string
  readonly kind: string
  readonly created_by: string
}

const partiesOf = async (projectId: string): Promise<readonly PartyRow[]> =>
  (
    await owner.query<PartyRow>(
      `select id, account_id, key, name, kind, created_by from party
        where project_id = $1 order by name collate "C"`,
      [projectId],
    )
  ).rows

/** Everything the two functions could have written. */
const stateOf = async (projectId: string): Promise<readonly unknown[]> => [
  await partiesOf(projectId),
  await membershipOperations(owner, projectId),
]

const add = (user: User, at: Firm, a: PartyArgs = {}): Promise<string> =>
  partyAdd(app, user.token, at.projectId, a)
const update = (user: User, at: Firm, a: PartyArgs): Promise<string> =>
  partyUpdate(app, user.token, at.projectId, a)

/** Adds this many parties at once, as the owner. */
const fill = (at: Firm, count: number): Promise<unknown> =>
  owner.query(
    `insert into party (account_id, project_id, key, name, kind, created_by)
     select $1, $2, 'k' || g, 'Dolgu ' || g, 'client', $3 from generate_series(1, $4::int) g`,
    [at.accountId, at.projectId, at.boss.id, count],
  )

describe('app_party_add', () => {
  it('an owner and a manager add parties: one row and one operation each', async () => {
    const at = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const [first, second] = [randomUUID(), randomUUID()]
    const written = { id: first, name: '  Örnek Taşeron A.Ş. ', kind: 'subcontractor' }
    expect(await add(at.boss, at, written)).toBe('created')
    expect(await add(manager, at, { id: second, name: 'İşveren', kind: 'client' })).toBe('created')
    const row = (id: string, name: string, kind: string, by: User): PartyRow => ({
      id,
      account_id: at.accountId,
      key: `p${id.replaceAll('-', '')}`,
      name,
      kind,
      created_by: by.id,
    })
    expect(await partiesOf(at.projectId)).toEqual([
      row(first, 'Örnek Taşeron A.Ş.', 'subcontractor', at.boss),
      row(second, 'İşveren', 'client', manager),
    ])
    const operation = (id: string, name: string, kind: string, by: User): object => ({
      project_id: at.projectId,
      account_id: at.accountId,
      actor_id: by.id,
      created_by: by.id,
      source_ref: `party:${id}`,
      record_count: 0,
      detail: { action: 'party_added', before: null, after: { name, kind } },
    })
    const operations = await membershipOperations(owner, at.projectId)
    expect(operations).toHaveLength(2)
    expect(operations).toEqual(
      expect.arrayContaining([
        operation(first, 'Örnek Taşeron A.Ş.', 'subcontractor', at.boss),
        operation(second, 'İşveren', 'client', manager),
      ]),
    )
  })

  it('the same request again is replayed; any other use of the id is a conflict', async () => {
    const at = await installedFirm(app)
    const other = await installedFirm(app)
    const colleague = await addSecondOwner(app, owner, at.accountId)
    // Another project of the same person.
    const sibling = { ...at, projectId: await newProject(app, at.boss, at.accountId) }
    await install(app, at.boss, sibling)
    const party = { id: randomUUID(), name: 'Örnek Taşeron', kind: 'subcontractor' }
    expect(await add(at.boss, at, party)).toBe('created')
    const before = await stateOf(at.projectId)
    expect(await add(at.boss, at, party)).toBe('replayed')
    expect(await add(at.boss, at, { ...party, name: ' Örnek Taşeron ' })).toBe('replayed')
    for (const [label, answer] of [
      ['another name', await add(at.boss, at, { ...party, name: 'Başka Ad' })],
      ['another case', await add(at.boss, at, { ...party, name: 'ÖRNEK TAŞERON' })],
      ['another kind', await add(at.boss, at, { ...party, kind: 'client' })],
      ['another person', await add(colleague, at, party)],
      ['another project of theirs', await add(at.boss, sibling, party)],
      ["somebody else's project", await add(other.boss, other, party)],
    ] as const) {
      expect(answer, label).toBe('conflict')
    }
    expect(await stateOf(at.projectId)).toEqual(before)
    for (const { projectId } of [other, sibling]) expect(await partiesOf(projectId)).toEqual([])
  })

  it('the repeat is decided before the other rules', async () => {
    const at = await installedFirm(app)
    const party = { id: randomUUID(), name: 'Örnek Taşeron', kind: 'client' }
    expect(await add(at.boss, at, party)).toBe('created')
    await fill(at, PARTIES_PER_PROJECT - 1)
    expect(await add(at.boss, at, party)).toBe('replayed')
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await add(at.boss, at, party)).toBe('replayed')
    expect(await add(at.boss, at, { ...party, kind: 'third_party' })).toBe('conflict')
  })

  it('name_taken: the same name in this project, spaces around it aside', async () => {
    const at = await installedFirm(app)
    expect(await add(at.boss, at, { name: 'Örnek Taşeron' })).toBe('created')
    const before = await stateOf(at.projectId)
    expect(await add(at.boss, at, { name: 'Örnek Taşeron', kind: 'client' })).toBe('name_taken')
    expect(await add(at.boss, at, { name: ' Örnek Taşeron  ' })).toBe('name_taken')
    expect(await stateOf(at.projectId)).toEqual(before)
    expect(await add(at.boss, at, { name: 'örnek taşeron' })).toBe('created')
    const other = await installedFirm(app)
    expect(await add(other.boss, other, { name: 'Örnek Taşeron' })).toBe('created')
  })

  it('setup_pending without a definition, project_archived in an archived project', async () => {
    const empty = await newFirm(app)
    expect(await add(empty.boss, empty)).toBe('setup_pending')
    const at = await installedFirm(app)
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await add(at.boss, at)).toBe('project_archived')
    for (const firm of [empty, at]) expect(await stateOf(firm.projectId)).toEqual([[], []])
  })

  it('limit_reached at 200 in this project', async () => {
    const at = await installedFirm(app)
    await fill(await installedFirm(app), PARTIES_PER_PROJECT)
    await fill(at, PARTIES_PER_PROJECT - 1)
    expect(await add(at.boss, at)).toBe('created')
    expect(await add(at.boss, at, { name: 'Bir Fazla' })).toBe('limit_reached')
    expect(await partiesOf(at.projectId)).toHaveLength(PARTIES_PER_PROJECT)
  })
})

describe('app_party_update', () => {
  it('changes name and kind of an unused party: same row, one operation', async () => {
    const at = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const id = await newParty(app, at, 'client')
    const [old] = await partiesOf(at.projectId)
    const change = { id, name: ' Düzeltilmiş Ad ', kind: 'third_party' }
    expect(await update(manager, at, change)).toBe('updated')
    expect(await partiesOf(at.projectId)).toEqual([
      { ...old, name: 'Düzeltilmiş Ad', kind: 'third_party' },
    ])
    const operations = await membershipOperations(owner, at.projectId)
    expect(operations).toHaveLength(2)
    expect(operations[1]).toMatchObject({
      actor_id: manager.id,
      source_ref: `party:${id}`,
      detail: {
        action: 'party_changed',
        before: { name: old?.name, kind: 'client' },
        after: { name: 'Düzeltilmiş Ad', kind: 'third_party' },
      },
    })
  })

  it('a new name of a party in use: the old one stays readable in its operation', async () => {
    const at = await installedFirm(app)
    const party = { id: randomUUID(), name: 'Eski Firma', kind: 'client' }
    await add(at.boss, at, party)
    await memberOf(app, owner, at, { roles: ['viewer'], partyId: party.id })
    expect(await update(at.boss, at, { ...party, name: 'Başka Firma' })).toBe('updated')
    const operations = await membershipOperations(owner, at.projectId)
    expect(operations.map((o) => o.detail)).toContainEqual({
      action: 'party_changed',
      before: { name: 'Eski Firma', kind: 'client' },
      after: { name: 'Başka Firma', kind: 'client' },
    })
  })

  it('the same values again: updated, nothing written', async () => {
    const at = await installedFirm(app)
    const party = { id: randomUUID(), name: 'Örnek Taşeron', kind: 'client' }
    await add(at.boss, at, party)
    const before = await stateOf(at.projectId)
    expect(await update(at.boss, at, party)).toBe('updated')
    expect(await update(at.boss, at, { ...party, name: ' Örnek Taşeron' })).toBe('updated')
    expect(await stateOf(at.projectId)).toEqual(before)
  })

  it('name_taken by another party of the project; its own name in other letters is free', async () => {
    const at = await installedFirm(app)
    const party = { id: randomUUID(), name: 'Bir', kind: 'client' }
    await add(at.boss, at, party)
    await add(at.boss, at, { name: 'İki' })
    const before = await stateOf(at.projectId)
    expect(await update(at.boss, at, { ...party, name: 'İki' })).toBe('name_taken')
    expect(await stateOf(at.projectId)).toEqual(before)
    expect(await update(at.boss, at, { ...party, name: 'BİR' })).toBe('updated')
    // A name of another project is free.
    const other = await installedFirm(app)
    await add(other.boss, other, { name: 'Üç' })
    expect(await update(at.boss, at, { ...party, name: 'Üç' })).toBe('updated')
  })

  it("not_found: no such party, or another project's; nothing changes there", async () => {
    const at = await installedFirm(app)
    const second = await newProject(app, at.boss, at.accountId)
    await install(app, at.boss, { accountId: at.accountId, projectId: second })
    const other = await installedFirm(app)
    const foreign = await newParty(app, other)
    const sibling = randomUUID()
    expect(await partyAdd(app, at.boss.token, second, { id: sibling })).toBe('created')
    const before = [await stateOf(second), await stateOf(other.projectId)]
    for (const id of [randomUUID(), foreign, sibling]) {
      expect(await update(at.boss, at, { id, name: 'Yeni Ad' })).toBe('not_found')
    }
    expect([await stateOf(second), await stateOf(other.projectId)]).toEqual(before)
  })

  it('project_archived', async () => {
    const at = await installedFirm(app)
    const id = await newParty(app, at)
    await setProjectStatus(owner, at.projectId, 'archived')
    const before = await stateOf(at.projectId)
    expect(await update(at.boss, at, { id, name: 'Yeni Ad' })).toBe('project_archived')
    expect(await stateOf(at.projectId)).toEqual(before)
  })

  describe('party_in_use: the kind stays once a row points at the party', () => {
    let t: Tenant
    let token: Buffer

    beforeAll(async () => {
      t = await seedTenant(owner)
      token = await extraSession(owner, t.userId)
    })

    /** A new party, a row pointing at it, and what the function answers to two changes. */
    async function tried(table: string, column: string, over: Row = {}): Promise<string[]> {
      const id = randomUUID()
      const party = { id, name: `Taraf ${id}`, kind: 'client' }
      expect(await partyAdd(app, token, t.projectId, party)).toBe('created')
      const row = { ...(await buildRow(owner, table, t)), ...over }
      if (table === 'value_proposal' && column === 'decided_party_id') {
        // it begins open, without an answer (0050)
        await insertRow(owner, table, row)
        await owner.query(
          `update value_proposal set status = 'withdrawn', decided_by = $2, decided_at = now(),
                                     decided_party_id = $3 where id = $1`,
          [row['id'], t.userId, id],
        )
      } else await insertRow(owner, table, { ...row, [column]: id })
      return [
        await partyUpdate(app, token, t.projectId, { ...party, kind: 'subcontractor' }),
        await partyUpdate(app, token, t.projectId, { ...party, name: `Yeni ${id}` }),
      ]
    }

    it('every foreign key to party in the catalog is asked', async () => {
      const r = await owner.query<{ child: string; column: string }>(
        `select k.conrelid::regclass::text as child, a.attname as column
           from pg_constraint k
           join unnest(k.conkey, k.confkey) as u(child, parent) on true
           join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.child
           join pg_attribute p on p.attrelid = k.confrelid and p.attnum = u.parent
          where k.contype = 'f' and k.confrelid = 'party'::regclass and p.attname = 'id'
          order by 1, 2`,
      )
      expect(r.rows).toEqual([
        { child: 'import_mapping', column: 'party_id' },
        { child: 'import_run', column: 'actor_party_id' },
        { child: 'invitation', column: 'party_id' },
        { child: 'operation', column: 'actor_party_id' },
        { child: 'project_member', column: 'party_id' },
        { child: 'record', column: 'created_party_id' },
        { child: 'record', column: 'party_id' },
        { child: 'record', column: 'second_party_id' },
        { child: 'record_assignment', column: 'party_id' },
        { child: 'state_history', column: 'held_by_party_id' },
        { child: 'step_instance', column: 'decided_party_id' },
        { child: 'step_point', column: 'party_id' },
        { child: 'value_proposal', column: 'decided_party_id' },
        { child: 'value_proposal', column: 'owner_party_id' },
        { child: 'value_proposal', column: 'party_id' },
      ])
      // Only a decision names the party it was made for (0019).
      const decided = {
        status: 'approved',
        submitted_at: SUBMITTED_AT,
        decided_by: t.userId,
        decided_at: new Date(),
        decided_role_keys: ACTING_ROLES,
      }
      for (const { child, column } of r.rows) {
        const live = { deleted_at: null, deleted_by: null }
        const over = { step_instance: decided, record_assignment: live }[child] ?? {}
        const answers = await tried(child, column, over)
        expect(answers, `${child}.${column}`).toEqual(['party_in_use', 'updated'])
      }
    })

    it.each<[string, string, () => Row]>([
      ['an inactive member', 'project_member', () => ({ active: false })],
      [
        'a withdrawn invitation',
        'invitation',
        () => ({ revoked_at: new Date(), revoked_by: t.userId }),
      ],
      ['a deleted record', 'record', () => ({ deleted_at: new Date(), deleted_by: t.userId })],
      ['an ended assignment', 'record_assignment', () => ({})],
    ])('%s counts too', async (_label, table, over) => {
      expect(await tried(table, 'party_id', over())).toEqual(['party_in_use', 'updated'])
    })
  })
})

describe('who may call (both functions alike)', () => {
  /** Whether another connection can lock the row at once with the strongest lock. */
  const probe = (table: 'account' | 'project', id: string): Promise<string> =>
    withClient(db.owner, async (client) => {
      const sql = `select 1 from ${table} where id = $1 for update nowait`
      const code = await codeOf(client, sql, [id])
      if (code !== 'ok' && code !== LOCK_NOT_AVAILABLE) throw new Error(`probe: ${code}`)
      return code === 'ok' ? 'free' : 'locked'
    })
  const locks = async (at: Firm): Promise<readonly string[]> => [
    await probe('account', at.accountId),
    await probe('project', at.projectId),
  ]

  it.each(WRITERS)('%s: every refusal, with nothing locked or changed', async (_name, call) => {
    const at = await installedFirm(app)
    const other = await installedFirm(app)
    const id = await newParty(app, at)
    const member = await memberOf(app, owner, at, { roles: ['editor', 'viewer'] })
    const former = await memberOf(app, owner, at, { roles: ['lead'], active: false })
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'project_manager')
    const revoked = await extraSession(owner, at.boss.id, { revoked: true })
    const before = await stateOf(at.projectId)
    await withClient(db.app, async (client) => {
      for (const [label, token, projectId, outcome] of [
        ['closed session', revoked, at.projectId, 'not_authenticated'],
        ['no such project', at.boss.token, randomUUID(), 'not_found'],
        ["another account's owner", other.boss.token, at.projectId, 'not_found'],
        ['a former manager', former.token, at.projectId, 'not_found'],
        ['somebody of the account without ownership', clerk.token, at.projectId, 'not_found'],
        ['a member without a level', member.token, at.projectId, 'forbidden'],
      ] as const) {
        await client.query('begin')
        const args = call === partyAdd ? { name: label } : { id, name: label }
        expect(await call(client, token, projectId, args), label).toBe(outcome)
        // Asked while the caller's transaction is still open.
        expect(await locks(at), label).toEqual(['free', 'free'])
        await client.query('commit')
      }
    })
    expect(await stateOf(at.projectId)).toEqual(before)
  })

  it.each(WRITERS)('%s: a refused caller waits for no lock', async (_name, call) => {
    const at = await installedFirm(app)
    const member = await memberOf(app, owner, at, { roles: ['viewer'] })
    const stranger = await newUserWithSession(app)
    await withClient(db.owner, async (holder) => {
      await holder.query('begin')
      await holder.query('select 1 from account where id = $1 for update', [at.accountId])
      await holder.query('select 1 from project where id = $1 for update', [at.projectId])
      await withClient(db.app, async (client) => {
        await client.query(`set lock_timeout = '500ms'`)
        expect(await call(client, member.token, at.projectId)).toBe('forbidden')
        expect(await call(client, stranger.token, at.projectId)).toBe('not_found')
        // Control: somebody with a level does wait for them.
        const waited = await call(client, at.boss.token, at.projectId).catch((e: unknown) => e)
        expect(waited).toMatchObject({ code: LOCK_NOT_AVAILABLE })
      })
      await holder.query('rollback')
    })
  })

  it.each(WRITERS)('%s: not_found in an account that is not active', async (_name, call) => {
    const at = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      expect(await call(app, at.boss.token, at.projectId)).toBe('not_found')
      expect(await call(app, manager.token, at.projectId)).toBe('not_found')
    }
  })
})

describe('the locks and the races', () => {
  /** Two connections, closed together: one may still wait for a lock the other holds. */
  async function withPair(
    first: () => Promise<pg.Client>,
    body: (one: pg.Client, two: pg.Client) => Promise<void>,
  ): Promise<void> {
    const [one, two] = await Promise.all([first(), db.app()])
    try {
      await body(one, two)
    } finally {
      await Promise.all([one.end(), two.end()])
    }
  }

  it.each(WRITERS)(
    '%s: the account FOR SHARE and then the project FOR NO KEY UPDATE, to the end',
    async (_name, call) => {
      const at = await installedFirm(app)
      const id = await newParty(app, at)
      await withPair(db.owner, async (holder, client) => {
        const can = (table: string, rowId: string, strength: string): Promise<string> =>
          codeOf(holder, `select 1 from ${table} where id = $1 for ${strength} nowait`, [rowId])
        // While it waits for the account it does not hold the project.
        await holder.query('begin')
        await holder.query('select 1 from account where id = $1 for no key update', [at.accountId])
        await client.query('begin')
        const pid = await backendPid(client)
        const args = call === partyAdd ? { name: 'Yeni' } : { id, name: 'Yeni' }
        const waiting = call(client, at.boss.token, at.projectId, args)
        await untilWaiting(owner, pid)
        expect(await can('project', at.projectId, 'update')).toBe('ok')
        await holder.query('commit')
        expect(await waiting).toBe(call === partyAdd ? 'created' : 'updated')
        expect([
          await can('account', at.accountId, 'share'),
          await can('account', at.accountId, 'no key update'),
          await can('project', at.projectId, 'key share'),
          await can('project', at.projectId, 'share'),
        ]).toEqual(['ok', LOCK_NOT_AVAILABLE, 'ok', LOCK_NOT_AVAILABLE])
        await client.query('commit')
        expect(await can('project', at.projectId, 'update')).toBe('ok')
      })
    },
  )

  const NO_LONGER_MANAGER = `update project_member set role_keys = '{viewer}' where user_id = $1`
  const NO_LONGER_MEMBER = `update project_member set active = false where user_id = $1`

  it.each([
    ['the role is taken away', NO_LONGER_MANAGER, 'forbidden'],
    ['the membership ends', NO_LONGER_MEMBER, 'not_found'],
  ])('%s while the call waits: the level is asked again', async (_label, change, outcome) => {
    const at = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    await withPair(db.owner, async (holder, client) => {
      await holder.query('begin')
      await holder.query('select 1 from project where id = $1 for no key update', [at.projectId])
      const pid = await backendPid(client)
      const waiting = partyAdd(client, manager.token, at.projectId)
      await untilWaiting(owner, pid)
      expect((await holder.query(change, [manager.id])).rowCount).toBe(1)
      await holder.query('commit')
      expect(await waiting).toBe(outcome)
    })
    expect(await partiesOf(at.projectId)).toEqual([])
  })

  it('two parties at once with one place left: the second one counts the first', async () => {
    const at = await installedFirm(app)
    await fill(at, PARTIES_PER_PROJECT - 1)
    await withPair(db.app, async (one, two) => {
      await one.query('begin')
      expect(await partyAdd(one, at.boss.token, at.projectId, { name: 'Bir' })).toBe('created')
      const pid = await backendPid(two)
      const second = partyAdd(two, at.boss.token, at.projectId, { name: 'İki' })
      await untilWaiting(owner, pid)
      await one.query('commit')
      expect(await second).toBe('limit_reached')
    })
    expect(await partiesOf(at.projectId)).toHaveLength(PARTIES_PER_PROJECT)
  })

  it('the same request twice at once: created and replayed, one row, one operation', async () => {
    const at = await installedFirm(app)
    const party = { id: randomUUID(), name: 'Çift Tıklama' }
    await withPair(db.app, async (one, two) => {
      const answers = await Promise.all(
        [one, two].map((client) => partyAdd(client, at.boss.token, at.projectId, party)),
      )
      expect(answers.toSorted()).toEqual(['created', 'replayed'])
    })
    expect(await partiesOf(at.projectId)).toHaveLength(1)
    expect(await membershipOperations(owner, at.projectId)).toHaveLength(1)
  })

  it('the same id in two projects at once: created and conflict, never an error', async () => {
    const [at, other] = [await installedFirm(app), await installedFirm(app)]
    const party = { id: randomUUID(), name: 'Aynı Kimlik' }
    await withPair(db.app, async (one, two) => {
      await one.query('begin')
      expect(await partyAdd(one, at.boss.token, at.projectId, party)).toBe('created')
      const pid = await backendPid(two)
      const second = partyAdd(two, other.boss.token, other.projectId, party)
      await untilWaiting(owner, pid)
      await one.query('commit')
      expect(await second).toBe('conflict')
    })
    expect(await stateOf(other.projectId)).toEqual([[], []])
  })

  describe('against the undoing of an installation', () => {
    const holdsParty = async (client: pg.ClientBase, at: Firm): Promise<boolean> =>
      (await client.query('select 1 from party where project_id = $1', [at.projectId])).rowCount !==
      0

    async function firmToUndo(): Promise<{ at: Firm; rows: Awaited<ReturnType<typeof install>> }> {
      const at = await newFirm(app)
      return { at, rows: await install(app, at.boss, at, { roles: ROLES }) }
    }

    it('the undo waits for a party being added and then sees it', async () => {
      const { at, rows } = await firmToUndo()
      await withPair(db.app, async (adder, reverter) => {
        await adder.query('begin')
        expect(await partyAdd(adder, at.boss.token, at.projectId)).toBe('created')
        await beginScope(reverter, at)
        const pid = await backendPid(reverter)
        const lock = installLock(reverter, at.boss.token, at.projectId)
        await untilWaiting(owner, pid)
        await adder.query('commit')
        expect(await lock).toMatchObject({
          outcome: 'locked',
          current_definition_id: rows.versionId,
        })
        // So the handler answers install_in_use instead of leaving a party without a definition.
        expect(await holdsParty(reverter, at)).toBe(true)
      })
    })

    it('a party waits for a running undo and is then refused: setup_pending', async () => {
      const { at, rows } = await firmToUndo()
      await withPair(db.app, async (reverter, adder) => {
        await beginScope(reverter, at)
        const { outcome } = await installLock(reverter, at.boss.token, at.projectId)
        expect(outcome).toBe('locked')
        expect(await holdsParty(reverter, at)).toBe(false)
        const pid = await backendPid(adder)
        const waiting = partyAdd(adder, at.boss.token, at.projectId)
        await untilWaiting(owner, pid)
        const revertId = await writeRevert(reverter, at.boss, at, rows)
        const cleared = await uninstallRoles(reverter, at.boss.token, at.projectId, revertId)
        expect(cleared.outcome).toBe('cleared')
        await reverter.query('commit')
        expect(await waiting).toBe('setup_pending')
      })
      expect(await stateOf(at.projectId)).toEqual([[], []])
    })
  })
})

describe('withdrawing invitations together (app_invitations_withdraw)', () => {
  interface Withdrawal {
    readonly projects: readonly string[]
    readonly email?: string
    readonly sender?: string
    readonly event?: string
  }

  const withdraw = async (actor: User, w: Withdrawal): Promise<number> => {
    const r = await owner.query<{ n: number }>(
      'select app_invitations_withdraw($1, $2, $3, $4, $5) as n',
      [w.projects, w.email ?? null, w.sender ?? null, actor.id, w.event ?? null],
    )
    return r.rows[0]?.n ?? -1
  }

  const withdrawn = async (...projects: readonly string[]): Promise<readonly string[]> =>
    (
      await owner.query<{ id: string }>(
        'select id from invitation where project_id = any($1::uuid[]) and revoked_at is not null',
        [projects],
      )
    ).rows.map((row) => row.id)

  const IVY = 'Davetli.Kisi@example.test'

  it('to an address, to and by a person, each once, with an operation for each', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const sender = await memberOf(app, owner, at, { roles: ['lead'] })
    const to = await invite(owner, at, { email: IVY, roles: ['client_qc', 'viewer'], partyId })
    const both = await invite(owner, at, { email: 'x@example.test', partyId, by: sender.id })
    const sent = await invite(owner, at, { email: 'z@example.test', partyId, by: sender.id })
    const other = await invite(owner, at, { email: 'y@example.test', partyId })
    const projects = [at.projectId]
    expect(await withdraw(at.boss, { projects, email: 'kimse@example.test' })).toBe(0)
    expect(await withdraw(at.boss, { projects })).toBe(0)
    expect(await withdraw(at.boss, { projects, email: IVY.toLowerCase() })).toBe(1)
    expect(await withdrawn(at.projectId)).toEqual([to])
    const again = { projects, email: 'X@EXAMPLE.test', sender: sender.id }
    expect(await withdraw(at.boss, again)).toBe(2)
    expect((await withdrawn(at.projectId)).toSorted()).toEqual([to, both, sent].toSorted())
    expect(await withdrawn(at.projectId)).not.toContain(other)
    // Nothing is left to withdraw and nothing is logged twice.
    expect(await withdraw(at.boss, again)).toBe(0)
    const by = await owner.query<{ by: string; now: boolean }>(
      `select revoked_by as by, revoked_at <= now() as now from invitation where id = $1`,
      [to],
    )
    expect(by.rows).toEqual([{ by: at.boss.id, now: true }])
    const operations = (await membershipOperations(owner, at.projectId)).filter((o) =>
      o.source_ref.startsWith('invitation:'),
    )
    expect(operations).toHaveLength(3)
    expect(operations.find((o) => o.source_ref === `invitation:${to}`)).toEqual({
      project_id: at.projectId,
      account_id: at.accountId,
      actor_id: at.boss.id,
      created_by: at.boss.id,
      source_ref: `invitation:${to}`,
      record_count: 0,
      detail: {
        action: 'invitation_revoked',
        before: { role_keys: ['client_qc', 'viewer'], party_id: partyId },
        after: null,
      },
    })
  })

  it('an operation of a project that does not exist is an error, not silence', async () => {
    const { boss, projectId } = await installedFirm(app)
    const log = (project: string, actor: string): Promise<string> =>
      codeOf(owner, `select app_people_log($1, $2, 'party:x', 'party_added', null, null, null)`, [
        project,
        actor,
      ])
    expect(await log(boss.id, projectId)).toBe(INVALID_ARGUMENT)
    expect(await membershipOperations(owner, projectId)).toEqual([])
    expect(await log(projectId, boss.id)).toBe('ok')
  })

  it('unclosed ones, expired or not; closed and hidden ones stay as they are', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const by = at.boss.id
    const expired = await invite(owner, at, { email: IVY, partyId, expiresIn: '-1 day' })
    const change = async (email: string, set: string, expiresIn = '7 days'): Promise<void> => {
      const id = await invite(owner, at, { email, partyId, expiresIn })
      await owner.query(`update invitation set ${set} where id = $1`, [id])
    }
    await change('a@example.test', 'accepted_at = now(), accepted_by = created_by')
    await change('b@example.test', 'revoked_at = now(), revoked_by = created_by')
    await change('c@example.test', 'email = null, email_hidden_at = now()', '-1 day')
    // The frozen, hidden row would raise QK002 and the person could never be taken out.
    expect(await withdraw(at.boss, { projects: [at.projectId], email: IVY, sender: by })).toBe(1)
    expect(await withdrawn(at.projectId)).toContain(expired)
    expect(await withdrawn(at.projectId)).toHaveLength(2)
  })

  it('in the given projects only, tied together by the event', async () => {
    const at = await installedFirm(app)
    const second = await newProject(app, at.boss, at.accountId)
    const third = await newProject(app, at.boss, at.accountId)
    const inside: Record<string, string> = {}
    for (const projectId of [at.projectId, second, third]) {
      if (projectId !== at.projectId) await install(app, at.boss, { ...at, projectId })
      const place = { ...at, projectId }
      const partyId = await newParty(app, place, 'client')
      inside[projectId] = await invite(owner, place, { email: IVY, partyId })
    }
    const event = randomUUID()
    const projects = [at.projectId, second]
    expect(await withdraw(at.boss, { projects, email: IVY, event })).toBe(2)
    expect((await withdrawn(at.projectId, second, third)).toSorted()).toEqual(
      projects.map((p) => inside[p]).toSorted(),
    )
    const logged = (await membershipOperations(owner, ...projects, third)).filter(
      (o) => o.detail['event_id'] !== undefined,
    )
    expect(
      logged.map((o) => [o.project_id, o.source_ref, o.detail['event_id']]).toSorted(),
    ).toEqual(projects.map((p) => [p, `invitation:${inside[p] ?? ''}`, event]).toSorted())
  })
})
