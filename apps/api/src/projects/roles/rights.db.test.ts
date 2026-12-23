// Who may change which role (decision 0014 §12, §13), on a real database: a manager gives himself and
// others nothing he has not, neither directly nor by taking a change of the owner back; the database
// says no to power as well when the server asks for it; and what counts is what is true under the lock.
import { randomUUID } from 'node:crypto'
import { definitionPatch, setIn, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ApiResult } from '../../../../web/src/api/contract.ts'
import type { RoleAnswer, RoleChange } from '../../../../web/src/api/roles-client.ts'
import { tokenHashFromCookie } from '../../auth/session-token.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { projectRows } from '../../test-support/installs.ts'
import {
  dataOf,
  newMember,
  peopledProject,
  personOf,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import {
  agreed,
  agreedRevert,
  asking,
  changed,
  codeOf,
  CREATE,
  definitionPackages,
  documentOf,
  effectOf,
  grantsChange,
  grantsLike,
  names,
  refusalOf,
  takenBack,
  writtenRows,
} from '../../test-support/role-projects.ts'
import { whileWaiting } from '../../test-support/waiting.ts'
import type { Page } from '../../test-support/web-page.ts'
import { activateChange, lockDefinition, writeChange } from './change-sql.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono

beforeAll(async () => {
  h = await createDbHarness()
  app = harness().app({ packages: definitionPackages() }).app
})
afterAll(async () => {
  await h?.close()
})

const newPlace = (): Promise<Place> => peopledProject(app)
const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
/** A project manager: he has a role that manages the roles and does not own the account. */
const manager = (place: Place, ...more: readonly string[]): Promise<Person> =>
  newMember(app, harness().db, place, { roleKeys: ['chief', ...more] })

type Reason = 'restricted_role' | 'own_role' | 'missing_rights'

describe('a manager gives nothing he has not', () => {
  const role = (more: object): RoleChange => ({
    ...CREATE,
    grants: { ...CREATE.grants, ...more },
    editable_fields: {},
  })
  /**
   * What a manager with these roles may not do, and the change of the owner whose taking back would
   * do the same: the owner makes the role narrower first and he "undoes" that.
   */
  const ATTEMPTS: readonly {
    readonly name: string
    readonly change: RoleChange
    readonly reason: Reason
    readonly roles?: readonly string[]
    /** Done by the owner; taking it back is the attempt. */
    readonly owners?: readonly RoleChange[]
  }[] = [
    {
      name: 'to change the definition',
      change: grantsChange('helper', { definition: 'edit' }),
      reason: 'restricted_role',
      owners: [
        grantsChange('helper', { definition: 'edit' }),
        grantsChange('helper', { definition: 'none' }),
      ],
    },
    {
      name: 'to manage people',
      change: grantsChange('helper', { manage_users: true }),
      reason: 'restricted_role',
      owners: [grantsChange('helper', { manage_users: true }), grantsChange('helper', {})],
    },
    {
      name: 'to spend',
      change: grantsChange('helper', { ai_spend: true }),
      reason: 'restricted_role',
      owners: [grantsChange('helper', { ai_spend: true }), grantsChange('helper', {})],
    },
    {
      name: 'a new role with power',
      change: role({ manage_users: true }),
      reason: 'restricted_role',
    },
    {
      name: 'less of a role with power',
      change: grantsChange('root', { ai_spend: false }),
      reason: 'restricted_role',
      owners: [grantsChange('root', { ai_spend: false })],
    },
    {
      name: 'another name for a role with power',
      change: { kind: 'rename', role: 'root', label: names('Mine') },
      reason: 'restricted_role',
      owners: [{ kind: 'rename', role: 'root', label: names('Mine') }],
    },
    {
      name: 'a role with power, gone and brought back',
      change: { kind: 'remove', role: 'linker' },
      reason: 'restricted_role',
      owners: [grantsChange('linker', { ai_spend: true }), { kind: 'remove', role: 'linker' }],
    },
    {
      name: 'his own role',
      change: grantsChange('helper', { definition: 'view' }),
      reason: 'own_role',
      roles: ['helper'],
      owners: [grantsChange('helper', { definition: 'view' })],
    },
    {
      name: 'his own role into a list of who writes a field',
      change: grantsChange('viewer', {}, { job: ['fee'] }),
      reason: 'own_role',
      roles: ['viewer'],
      owners: [
        grantsChange('viewer', { records: { job: ['read', 'update'] } }, { job: ['fee'] }),
        grantsChange('viewer', { records: { job: ['read', 'update'] } }, {}),
      ],
    },
    {
      name: 'a role of one party to every party',
      change: grantsChange('sub', { party_scope: 'all' }),
      reason: 'missing_rights',
      owners: [
        grantsChange('sub', { party_scope: 'all' }),
        grantsChange('sub', { party_scope: 'own' }),
      ],
    },
    {
      name: 'an action he has not',
      change: grantsChange('helper', { records: { job: ['read', 'update', 'export'] } }),
      reason: 'missing_rights',
      owners: [
        grantsChange('helper', { records: { job: ['read', 'update', 'export'] } }),
        grantsChange('helper', {}),
      ],
    },
    {
      name: 'a field he does not see',
      change: role({ records: { job: ['read'] }, hidden_fields: {} }),
      reason: 'missing_rights',
    },
    {
      name: 'a place in a list he is not in',
      change: grantsChange('helper', {}, { job: ['fee', 'crew.hours', 'checks.reason'] }),
      reason: 'missing_rights',
      owners: [
        grantsChange('helper', {}, { job: ['fee', 'crew.hours', 'checks.reason'] }),
        grantsChange('helper', {}, { job: ['crew.hours', 'checks.reason'] }),
      ],
    },
  ]

  it.each(ATTEMPTS)('$name: directly', async ({ change, reason, roles = [], owners }) => {
    const place = await newPlace()
    // A role with power that only the owner could have made is there before he tries.
    if (change.kind === 'remove' && owners?.[0] !== undefined) {
      await changed(place.page, place.projectId, owners[0])
    }
    const chief = await manager(place, ...roles)
    const rows = await rowsOf(place)
    const input = await asking(chief.page, place.projectId, change)
    for (const confirmed of [null, 'a'.repeat(64)]) {
      const error = await refusalOf(chief.page.changeRole(place.projectId, { ...input, confirmed }))
      expect(error).toMatchObject({ code: 'role_escalation', roleRefusal: { reason } })
      if (reason === 'missing_rights') {
        expect(error.roleRefusal?.rights?.length).toBeGreaterThan(0)
      }
    }
    expect(await rowsOf(place)).toBe(rows)
    // The page says the same of the role before anything is asked.
    const { roles: shown } = await dataOf(chief.page.projectRoles(place.projectId))
    const target = 'role' in change ? shown.find(({ id }) => id === change.role) : undefined
    if (target !== undefined && reason !== 'missing_rights') {
      const known = target.restricted || roles.includes(target.id)
      expect(target.refusal).toBe(known ? reason : null)
    }
  })

  it.each(ATTEMPTS.filter(({ owners }) => owners !== undefined))(
    '$name: by taking a change of the owner back',
    async ({ reason, roles = [], owners = [] }) => {
      const place = await newPlace()
      const { page, projectId } = place
      let last = ''
      for (const change of owners) last = (await changed(page, projectId, change)).id
      const chief = await manager(place, ...roles)
      const rows = await rowsOf(place)
      const error = await refusalOf(agreedRevert(chief.page, projectId, last))
      expect(error).toMatchObject({ code: 'role_escalation', roleRefusal: { reason } })
      expect(await rowsOf(place)).toBe(rows)
      await takenBack(page, projectId, last)
    },
  )

  it('a copy of a role with power has none, and what he cannot give is told', async () => {
    const place = await newPlace()
    const chief = await manager(place)
    const change: RoleChange = { kind: 'copy', from: 'root', label: names('Root copy') }
    const input = await asking(chief.page, place.projectId, change)
    const { effect, seen } = effectOf(await dataOf(chief.page.changeRole(place.projectId, input)))
    expect(effect.dropped).toEqual(
      expect.arrayContaining([{ kind: 'manage_users' }, { kind: 'definition', level: 'edit' }]),
    )
    await dataOf(chief.page.changeRole(place.projectId, { ...input, confirmed: seen }))
    const { roles } = await dataOf(chief.page.projectRoles(place.projectId))
    const copy = roles.find(({ label }) => label?.['en'] === 'Root copy')
    expect(copy).toMatchObject({ restricted: false, admin: false, refusal: null, package: null })
  })

  it('who only manages people, or only sees the definition, changes nothing', async () => {
    const place = await newPlace()
    await changed(place.page, place.projectId, {
      ...{ ...CREATE, label: names('People'), editable_fields: {} },
      grants: { ...grantsLike('helper'), manage_users: true, definition: 'view' },
    })
    const { roles } = await dataOf(place.page.projectRoles(place.projectId))
    const people = roles.find(({ label }) => label?.['en'] === 'People')?.id ?? ''
    const person = await newMember(app, harness().db, place, { roleKeys: [people] })
    const stranger = await newMember(app, harness().db, place, { roleKeys: ['helper'] })
    const input = await asking(place.page, place.projectId, CREATE)
    for (const { page } of [person, stranger]) {
      expect(await codeOf(page.changeRole(place.projectId, input))).toBe('forbidden')
      expect(await codeOf(agreedRevert(page, place.projectId, randomUUID()))).toBe('forbidden')
    }
    // He reads the roles, and is not told how many have them nor who changed them last.
    const seen = await dataOf(person.page.projectRoles(place.projectId))
    expect(seen).toMatchObject({ canManage: false, cannotGive: null })
    expect(seen.lastChange).toMatchObject({ by: null, canRevert: false })
    for (const role of seen.roles) {
      expect(role).toMatchObject({ people: null, refusal: 'forbidden', assignable: false })
    }
    expect(await codeOf(stranger.page.projectRoles(place.projectId))).toBe('forbidden')
    const outsider = await newPlace()
    expect(await codeOf(outsider.page.projectRoles(place.projectId))).toBe('not_found')
    expect(await codeOf(outsider.page.changeRole(place.projectId, input))).toBe('not_found')
  })
})

describe('the database says no to power by itself', () => {
  /** What a faulty server would do for this person: write the rows and ask for them. */
  async function direct(
    { projectId }: Place,
    { user }: Person,
    to: (definition: JsonObject) => JsonObject,
  ): Promise<unknown> {
    const tokenHash = tokenHashFromCookie(user.token)
    if (tokenHash === null) throw new Error('no token')
    const request = { tokenHash, userId: user.id, projectId, mode: 'write' as const }
    const done = await harness().runScope(request, async (tx, scope) => {
      const caller = { tokenHash, projectId }
      const lock = await lockDefinition(tx, caller)
      const baseId = lock.ok ? (lock.definitionId ?? '') : ''
      const from = await documentOf(harness().db, baseId)
      const definition = to(from)
      const patch = definitionPatch(from, definition, { order: 'any' })
      const impact = { action: 'grants', role: 'helper', moved: 0, cleared: 0, revoked: 0 }
      const id = randomUUID()
      await writeChange(tx, scope, { id, baseId, revertsId: null, definition, patch, impact })
      return activateChange(tx, caller, id, null)
    })
    return done?.value
  }

  it('to a role that gets power, one that has it and one of his own', async () => {
    const place = await newPlace()
    const chief = await manager(place, 'viewer')
    const attempts: readonly ((d: JsonObject) => JsonObject)[] = [
      (d) => setIn(d, ['roles', 'helper', 'ai_spend'], true),
      (d) => setIn(d, ['roles', 'root', 'ai_spend'], false),
      (d) => setIn(d, ['roles', 'viewer', 'definition'], 'view'),
    ]
    for (const to of attempts) {
      expect(await direct(place, chief, to)).toEqual({ ok: false, outcome: 'forbidden' })
    }
    // The same way, a change he may make goes through.
    const allowed = await direct(place, chief, (d) =>
      setIn(d, ['roles', 'helper', 'definition'], 'view'),
    )
    expect(allowed).toEqual({ ok: true, numbers: { moved: 0, cleared: 0, revoked: 0 } })
  })
})

describe('what is true under the lock decides', () => {
  const RENAME: RoleChange = { kind: 'rename', role: 'helper', label: names('Hand') }
  const roles = (keys: string) => (c: pg.Client, who: Person) =>
    c.query('update project_member set role_keys = $2 where user_id = $1', [who.user.id, keys])

  it.each<
    [string, (c: pg.Client, who: Person, place: Place) => Promise<unknown>, string, Reason | null]
  >([
    ['the role that let him is taken from him', roles('{viewer}'), 'forbidden', null],
    ['he has the role he changes', roles('{chief,helper}'), 'role_escalation', 'own_role'],
    [
      'he is out of the project',
      (c, { user }) =>
        c.query('update project_member set active = false where user_id = $1', [user.id]),
      'not_found',
      null,
    ],
    [
      'his session ends',
      (c, { user }) =>
        c.query('update app_session set revoked_at = now() where user_id = $1', [user.id]),
      'not_authenticated',
      null,
    ],
    [
      'the project is archived',
      (c, _who, { projectId }) =>
        c.query(`update project set status = 'archived' where id = $1`, [projectId]),
      'project_archived',
      null,
    ],
    [
      'the account is suspended',
      (c, _who, { accountId }) =>
        c.query(`update account set status = 'suspended' where id = $1`, [accountId]),
      'not_found',
      null,
    ],
  ])('while the request waits %s', async (name, between, code, reason) => {
    const place = await newPlace()
    const chief = await manager(place)
    const { projectId } = place
    const input = await asking(chief.page, projectId, RENAME)
    const { seen } = effectOf(await dataOf(chief.page.changeRole(projectId, input)))
    const before = await projectRows(harness().db, projectId)
    const [answer] = await whileWaiting(
      harness().db,
      projectId,
      () => [chief.page.changeRole(projectId, { ...input, confirmed: seen })],
      ...(name.startsWith('the account')
        ? ([undefined, (client: pg.Client) => between(client, chief, place)] as const)
        : ([(client: pg.Client) => between(client, chief, place)] as const)),
    )
    expect(answer).toMatchObject({
      ok: false,
      error: { code, ...(reason === null ? {} : { roleRefusal: { reason } }) },
    })
    const after = await projectRows(harness().db, projectId)
    expect([after.versions, after.patches, after.operations]).toEqual([
      before.versions,
      before.patches,
      before.operations,
    ])
  })

  it('an owner who is none any more is asked again as the manager he is now', async () => {
    const place = await newPlace()
    const { page, projectId, user } = place
    const second = await newMember(app, harness().db, place, { roleKeys: ['root'] })
    const demote = async (client: pg.Client, roleKeys: string): Promise<void> => {
      await client.query(
        `insert into account_member (account_id, user_id, account_role, created_by)
         values ($1, $2, 'owner', $2) on conflict do nothing`,
        [place.accountId, second.user.id],
      )
      await client.query(
        `update account_member set active = false, ended_at = now(), ended_by = $1
          where user_id = $1`,
        [user.id],
      )
      await client.query('update project_member set role_keys = $2 where user_id = $1', [
        user.id,
        roleKeys,
      ])
    }
    const change = grantsChange('helper', { ai_spend: true })
    const input = await asking(page, projectId, change)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
    const rows = async (): Promise<number> =>
      (await projectRows(harness().db, projectId)).versions.length
    const [answer] = await whileWaiting(
      harness().db,
      projectId,
      () => [page.changeRole(projectId, { ...input, confirmed: seen })],
      undefined,
      (client) => demote(client, '{chief}'),
    )
    // Worked out for an owner; asked again for the manager he is now.
    expect(answer).toMatchObject({
      ok: false,
      error: { code: 'role_escalation', roleRefusal: { reason: 'restricted_role' } },
    })
    expect(await rows()).toBe(1)
  })
})

describe('at the same time', () => {
  const RENAMES: readonly RoleChange[] = [
    { kind: 'rename', role: 'helper', label: names('Hand') },
    { kind: 'rename', role: 'clerk', label: names('Desk') },
  ]
  const codes = (answers: readonly ApiResult<unknown>[]): readonly string[] =>
    answers.map((a) => (a.ok ? 'ok' : a.error.code)).toSorted()
  /**
   * One server lets the changes of one project, and of one person, into the database one after the
   * other (decision 0018 §3). Two that must meet there come through two servers.
   */
  const onSecondServer = ({ user }: Person): Person =>
    personOf(harness().app({ packages: definitionPackages() }).app, user)

  it('two changes: one is made, the other one starts from the old definition', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const chief = await manager(place)
    const inputs = await Promise.all(
      RENAMES.map(async (change) => {
        const input = await asking(page, projectId, change)
        const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
        return { ...input, confirmed: seen }
      }),
    )
    const [one, two] = inputs
    if (one === undefined || two === undefined) throw new Error('no requests')
    const answers = await whileWaiting(harness().db, projectId, () => [
      page.changeRole(projectId, one),
      onSecondServer(chief).page.changeRole(projectId, two),
    ])
    expect(codes(answers)).toEqual(['definition_changed', 'ok'])
    expect((await projectRows(harness().db, projectId)).versions).toHaveLength(2)
  })

  it('two clicks: both hear that it is done, and it is done once', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    // A new role has a random id, so the two are the same by what was asked for and nothing else.
    const input = await asking(page, projectId, CREATE)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
    const second = onSecondServer(place).page
    const send = (on: Page): Promise<ApiResult<RoleAnswer>> =>
      on.changeRole(projectId, { ...input, confirmed: seen })
    const [first, again] = await whileWaiting(harness().db, projectId, () => [
      send(page),
      send(second),
    ])
    expect(first).toMatchObject({ ok: true, data: { result: 'applied', change: { id: input.id } } })
    expect(again).toEqual(first)
    expect((await projectRows(harness().db, projectId)).versions).toHaveLength(2)

    const undo = { id: randomUUID(), patchId: input.id, confirmed: null }
    const shown = effectOf(await dataOf(page.revertRoleChange(projectId, undo)))
    const back = (on: Page): Promise<ApiResult<RoleAnswer>> =>
      on.revertRoleChange(projectId, { ...undo, confirmed: shown.seen })
    const [one, two] = await whileWaiting(harness().db, projectId, () => [back(page), back(second)])
    expect(one).toMatchObject({ ok: true, data: { change: { id: undo.id, action: 'revert' } } })
    expect(two).toEqual(one)
    expect((await projectRows(harness().db, projectId)).versions).toHaveLength(3)
  })

  it('on one server they take turns before the database, and hear the same', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const chief = await manager(place)
    const input = await asking(page, projectId, CREATE)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
    const other = await asking(chief.page, projectId, RENAMES[0] as RoleChange)
    const shown = effectOf(await dataOf(chief.page.changeRole(projectId, other)))
    const send = (): Promise<ApiResult<RoleAnswer>> =>
      page.changeRole(projectId, { ...input, confirmed: seen })
    const late: Promise<ApiResult<RoleAnswer>>[] = []
    // The first is in the database and stays there until the others are on their way.
    const [first] = await whileWaiting(
      harness().db,
      projectId,
      () => [send()],
      () => {
        late.push(send(), chief.page.changeRole(projectId, { ...other, confirmed: shown.seen }))
        return Promise.resolve()
      },
    )
    const [again, theirs] = await Promise.all(late)
    expect(first).toMatchObject({ ok: true, data: { result: 'applied', change: { id: input.id } } })
    expect(again).toEqual(first)
    expect(theirs).toMatchObject({ ok: false, error: { code: 'definition_changed' } })
    expect((await projectRows(harness().db, projectId)).versions).toHaveLength(2)
  })

  it('a change and the taking back of the one before: one of them is made', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const { id: patchId } = await changed(page, projectId, CREATE)
    const change = await asking(page, projectId, RENAMES[0] as RoleChange)
    const undo = { id: randomUUID(), patchId, confirmed: null }
    const seen = [
      effectOf(await dataOf(page.changeRole(projectId, change))).seen,
      effectOf(await dataOf(page.revertRoleChange(projectId, undo))).seen,
    ] as const
    const answers = await whileWaiting(harness().db, projectId, () => [
      page.changeRole(projectId, { ...change, confirmed: seen[0] }),
      onSecondServer(place).page.revertRoleChange(projectId, { ...undo, confirmed: seen[1] }),
    ])
    const made = answers.map((a) => (a.ok ? 'ok' : a.error.code))
    expect([
      ['ok', 'not_latest'],
      ['definition_changed', 'ok'],
    ]).toContainEqual(made)
    expect((await projectRows(harness().db, projectId)).versions).toHaveLength(3)
  })

  it('the copy of a manager who has lost a role since is not the one he was shown', async () => {
    const place = await newPlace()
    const { projectId } = place
    // The chief sees no cost; with a second role that does he can give it.
    const wide = await changed(place.page, projectId, {
      ...{ ...CREATE, label: names('Costs'), open_fields: { job: ['cost', 'note', 'crew'] } },
      grants: { ...CREATE.grants, records: { job: ['read'] } },
      editable_fields: {},
    })
    const chief = await manager(place, wide.role)
    const copy: RoleChange = { kind: 'copy', from: 'root', label: names('Copy') }
    const input = await asking(chief.page, projectId, copy)
    const { seen } = effectOf(await dataOf(chief.page.changeRole(projectId, input)))
    const { id } = await memberRow(place, chief)
    await dataOf(
      place.page.updateMember(projectId, {
        ...{ memberId: id, roleKeys: ['chief'], expectActive: true },
        partyId: await homeParty(place),
      }),
    )
    const agreement = { ...input, confirmed: seen }
    expect(await codeOf(chief.page.changeRole(projectId, agreement))).toBe('state_changed')
    expect(await codeOf(agreed(chief.page, projectId, copy))).toBe('ok')
  })
})

async function memberRow(place: Place, { user }: Person): Promise<{ readonly id: string }> {
  const { members } = await dataOf(place.page.projectPeople(place.projectId))
  const found = members.find(({ userId }) => userId === user.id)
  if (found === undefined) throw new Error('not a member')
  return found
}

async function homeParty({ page, projectId }: Place): Promise<string> {
  const id = randomUUID()
  await dataOf(page.addParty(projectId, { id, name: 'Örnek Ana Taraf', kind: 'main_contractor' }))
  return id
}
