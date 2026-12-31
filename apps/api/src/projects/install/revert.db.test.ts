// Undoing an installation on a real scratch database, as the application role (decision 0012 §5):
// repeated requests, id clashes, who and what stops it, and the classes of the project tables
// (INSTALL_TABLE_CLASSES) against the database catalog and against the list the migrations promise
// (db/tests/helpers/install-classes.ts). Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import { deleteBehindGuard, withClient } from '@qualitek/db/testing'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  INSTALL_CLASSES,
  installClassProblems,
} from '../../../../../db/tests/helpers/install-classes.ts'
import type { InstallClass } from '../../../../../db/tests/helpers/install-classes.ts'
import { FACTORIES, insertRow } from '../../../../../db/tests/helpers/seed.ts'
import { tokenHashFromCookie } from '../../auth/session-token.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { call } from '../../test-support/fakes.ts'
import {
  dataOf,
  memberIdOf,
  newMember,
  peoplePackages,
  peopledProject,
  personOf,
} from '../../test-support/people-db.ts'
import {
  failure,
  installed,
  joinAccount,
  joinProject,
  ownedProject,
  postRevert,
  projectRows,
  reverted,
  viewProject,
  type OwnedProject,
} from '../../test-support/installs.ts'
import { asOwner, registerUser } from '../../test-support/projects.ts'
import { INSTALL_TABLE_CLASSES, stopQueries } from './table-classes.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

beforeAll(async () => {
  h = await createDbHarness()
})

afterAll(async () => {
  await h?.close()
})

const rowsOf = (projectId: string): ReturnType<typeof projectRows> =>
  projectRows(harness().db, projectId)

describe('the same undo again, and ids used for something else', () => {
  it('the same request again is 200 with the same answer; another undo is 409 already_reverted', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    const id = randomUUID()
    const first = await postRevert(app, own.user, own.projectId, installId, id)
    expect(first.status).toBe(201)
    const again = await postRevert(app, own.user, own.projectId, installId, id)
    expect(again.status).toBe(200)
    expect(await again.json()).toEqual(await first.json())
    const second = await postRevert(app, own.user, own.projectId, installId)
    expect(second.status).toBe(409)
    expect(await second.json()).toEqual(failure('already_reverted'))
    expect((await rowsOf(own.projectId)).patches).toHaveLength(2)
  })

  it('two undos at once: one 201, one 409, one revert row', async () => {
    // to two servers: in one of them a person has one running (install/routes.ts)
    const [app, second] = [harness().app().app, harness().app().app]
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    const answers = await Promise.all(
      [app, second].map((to) => postRevert(to, own.user, own.projectId, installId)),
    )
    expect(answers.map((r) => r.status).toSorted()).toEqual([201, 409])
    expect((await rowsOf(own.projectId)).patches).toHaveLength(2)
  })

  it('an id that belongs to another patch is 409 conflict, never 500', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const first = await installed(app, own, ['base'])
    const undo = await reverted(app, own, first)
    const second = await installed(app, own, ['base'])
    const elsewhere = await ownedProject(app)
    const foreign = await installed(app, elsewhere, ['base'])
    const colleague = await registerUser(app)
    await joinAccount(harness().db, own.accountId, colleague, 'owner')
    const before = await rowsOf(own.projectId)
    for (const [label, res] of [
      ["the installation's own id", await postRevert(app, own.user, own.projectId, second, second)],
      ['the undo of another one', await postRevert(app, own.user, own.projectId, second, undo)],
      ['another owner', await postRevert(app, colleague, own.projectId, first, undo)],
      ['another project', await postRevert(app, own.user, own.projectId, second, foreign)],
    ] as const) {
      expect(res.status, label).toBe(409)
      expect(await res.json(), label).toEqual(failure('conflict'))
    }
    expect(await rowsOf(own.projectId)).toEqual(before)
  })

  it('something that is not an installation of this project is 404', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const undo = await reverted(app, own, await installed(app, own, ['base']))
    const elsewhere = await ownedProject(app)
    const foreign = await installed(app, elsewhere, ['base'])
    for (const target of [randomUUID(), undo, foreign]) {
      const res = await postRevert(app, own.user, own.projectId, target)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual(failure('not_found'))
    }
    expect((await rowsOf(elsewhere.projectId)).patches).toHaveLength(1)
  })

  it('an installation that is no longer the current definition is 409 install_not_current', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    // A later definition, as an edit on the screen will write it.
    await asOwner(harness().db, [
      [
        `with v as (
           insert into definition_version (account_id, project_id, version_no, schema_version,
                                           document, source, created_by)
           values ($1, $2, 2, '1', '{}', 'screen', $3) returning id)
         update project set current_definition_id = v.id from v where project.id = $2`,
        [own.accountId, own.projectId, own.user.id],
      ],
      // The change is a patch too: applied, but on top of the installation's version.
      [
        `insert into definition_patch (account_id, project_id, base_version_id, result_version_id,
                                       patch, status, decided_by, decided_at, created_by)
         select $1, $2, i.result_version_id, p.current_definition_id, '{"ops": []}', 'applied',
                $3, now(), $3
           from project p join definition_patch i on i.id = $4 where p.id = $2`,
        [own.accountId, own.projectId, own.user.id, installId],
      ],
    ])
    const res = await postRevert(app, own.user, own.projectId, installId)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('install_not_current'))
    expect(await viewProject(app, own.user, own.projectId)).toMatchObject({
      project: { setupPending: false },
      install: null,
    })
  })
})

describe('members', () => {
  it('an active member who does not own the account stops the undo; an inactive one does not', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    const guest = await registerUser(app)
    await joinProject(harness().db, own, guest, { roleKeys: ['sample_role'] })
    const before = await rowsOf(own.projectId)
    const res = await postRevert(app, own.user, own.projectId, installId)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('install_in_use'))
    expect(await rowsOf(own.projectId)).toEqual(before)

    await asOwner(harness().db, [
      ['update project_member set active = false where user_id = $1', [guest.id]],
    ])
    await reverted(app, own, installId)
    const after = await rowsOf(own.projectId)
    // Both memberships stay, without roles; the inactive one is counted too.
    expect(after.members.map((m) => m.role_keys)).toEqual([[], []])
    expect(after.patches[1]?.impact).toEqual({ rolesCleared: 2 })
  })

  it('one owner opened the project, another installed it: either can undo it', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const colleague = await registerUser(app)
    await joinAccount(harness().db, own.accountId, colleague, 'owner')
    const installId = await installed(app, { ...own, user: colleague }, ['base'])
    const rows = await rowsOf(own.projectId)
    // The roles go to the one who installed.
    expect(rows.members).toEqual([
      { user_id: own.user.id, role_keys: [], active: true },
      { user_id: colleague.id, role_keys: ['sample_admin'], active: true },
    ])
    expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(true)
    await reverted(app, own, installId)
    expect((await rowsOf(own.projectId)).members.map((m) => m.role_keys)).toEqual([[], []])
  })
})

/**
 * app_install_set_definition refuses to put a definition in force while a membership carries a role
 * (decision 0014 §14). No way through the product leaves one behind: here roles are given, and
 * people leave with theirs, by the routes, and every next installation goes through.
 */
describe('installing again in a project whose memberships had roles', () => {
  const rolesOf = async (own: OwnedProject): Promise<Readonly<Record<string, unknown>>> =>
    Object.fromEntries(
      (await rowsOf(own.projectId)).members.map((m) => [m.user_id, [m.active, m.role_keys]]),
    )

  it('an owner who left with their role comes back by installing; the others stay as they are', async () => {
    const { app } = harness().app({ packages: peoplePackages() })
    const place = await peopledProject(app)
    const { projectId, user } = place
    const first = (await viewProject(app, user, projectId)).install?.id ?? ''
    // A colleague who owns the account too joins; somebody else worked here and left.
    const colleague = personOf(app, await registerUser(app))
    await joinAccount(harness().db, place.accountId, colleague.user, 'owner')
    await dataOf(
      colleague.page.joinProject(projectId, { roleKeys: ['sample_admin'], partyId: null }),
    )
    const worker = await newMember(app, harness().db, place, { roleKeys: ['sample_viewer'] })
    for (const gone of [worker.user, user]) {
      await dataOf(colleague.page.deactivateMember(projectId, await memberIdOf(place, gone)))
    }
    // Taking somebody out leaves the roles in their row.
    expect(await rolesOf(place)).toEqual({
      [user.id]: [false, ['sample_admin']],
      [colleague.user.id]: [true, ['sample_admin']],
      [worker.user.id]: [false, ['sample_viewer']],
    })

    await reverted(app, { ...place, user: colleague.user }, first)
    expect(await rolesOf(place)).toEqual({
      [user.id]: [false, []],
      [colleague.user.id]: [true, []],
      [worker.user.id]: [false, []],
    })

    await installed(app, place, ['base'])
    expect(await rolesOf(place)).toEqual({
      [user.id]: [true, ['sample_admin']],
      [colleague.user.id]: [true, []],
      [worker.user.id]: [false, []],
    })
  })

  it('roles cannot be given while the project has no definition, so none waits for the next one', async () => {
    const { app } = harness().app({ packages: peoplePackages() })
    const place = await peopledProject(app)
    const { projectId, user, page } = place
    const memberId = await memberIdOf(place, user)
    await reverted(app, place, (await viewProject(app, user, projectId)).install?.id ?? '')
    const colleague = personOf(app, await registerUser(app))
    await joinAccount(harness().db, place.accountId, colleague.user, 'owner')
    const roles = { roleKeys: ['sample_admin'], partyId: null }
    for (const answer of [
      await colleague.page.joinProject(projectId, roles),
      await page.updateMember(projectId, { memberId, ...roles, expectActive: true }),
    ]) {
      expect(answer).toMatchObject({ ok: false, error: { code: 'setup_pending' } })
    }
    expect(await rolesOf(place)).toEqual({ [user.id]: [true, []] })
    await installed(app, place, ['base'])
    expect(await rolesOf(place)).toEqual({ [user.id]: [true, ['sample_admin']] })
  })
})

/** Adds a valid row to one table of an installed project, as the database owner. */
async function addRow(
  own: OwnedProject,
  table: string,
  over: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  const versionId = (await rowsOf(own.projectId)).currentDefinitionId ?? ''
  await withClient(harness().db.owner, async (owner) => {
    const factory = FACTORIES[table]
    if (factory === undefined) throw new Error(`no factory for ${table}`)
    const row = await factory(owner, {
      accountId: own.accountId,
      projectId: own.projectId,
      userId: own.user.id,
      spareUserIds: [own.user.id],
      definitionVersionId: versionId,
      // Only an invitation points at it.
      partyId: table === 'invitation' ? await addParty(owner, own) : randomUUID(),
    })
    const deletedBy = 'deleted_at' in over ? { deleted_by: own.user.id } : {}
    await insertRow(owner, table, { ...row, ...over, ...deletedBy })
  })
}

/** An invitation always names a party of its project (0013). */
async function addParty(owner: pg.ClientBase, own: OwnedProject): Promise<string> {
  const id = randomUUID()
  await insertRow(owner, 'party', {
    id,
    account_id: own.accountId,
    project_id: own.projectId,
    key: `p${id}`,
    name: `Taraf ${id}`,
    kind: 'client',
    created_by: own.user.id,
  })
  return id
}

/** The tables whose own query of the undo check finds a row, asked one by one in the scope. */
async function stoppedBy(own: OwnedProject): Promise<readonly string[]> {
  const tokenHash = tokenHashFromCookie(own.user.token)
  if (tokenHash === null) throw new Error('no session')
  const request = { tokenHash, userId: own.user.id, projectId: own.projectId }
  const result = await harness().runScope({ ...request, mode: 'read' }, async (tx) => {
    const found: string[] = []
    for (const { table, query } of stopQueries(own.projectId)) {
      if ((await query.execute(tx)).rows[0]?.stops !== false) found.push(table)
    }
    return found
  })
  if (result === null) throw new Error('no access')
  return result.value
}

describe('what stops the undo, table by table', () => {
  it.each<[string, string, Readonly<Record<string, unknown>>]>([
    ['a record', 'record', {}],
    ['a deleted record', 'record', { deleted_at: new Date() }],
    ['a party', 'party', {}],
    ['an invitation', 'invitation', {}],
    ['a sequence counter', 'sequence_counter', {}],
    ['a version not written by an installation', 'definition_version', { version_no: 2 }],
    ['a proposed definition change', 'definition_patch', {}],
    ['an operation of something else', 'operation', {}],
    [
      'an operation naming a patch that is not there',
      'operation',
      { source_ref: `definition_patch:${randomUUID()}` },
    ],
  ])(
    '%s (%s): 409 install_in_use, canRevert false, nothing changes',
    async (_name, table, over) => {
      const { app } = harness().app()
      const own = await ownedProject(app)
      const installId = await installed(app, own, ['base'])
      expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(true)
      expect(await stoppedBy(own)).toEqual([])
      await addRow(own, table, over)
      // The table stops it by itself, also the invitation, whose party stops it first.
      expect(await stoppedBy(own)).toEqual(table === 'invitation' ? ['party', table] : [table])
      const before = await rowsOf(own.projectId)
      const res = await postRevert(app, own.user, own.projectId, installId)
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual(failure('install_in_use'))
      expect(await rowsOf(own.projectId)).toEqual(before)
      expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(false)
    },
  )

  it.each([
    ['a second operation naming the installation', 'definition_change', 0],
    ['a second operation naming an earlier undo', 'revert', 1],
  ])('%s: 409 and canRevert false, never 500', async (_name, kind, earlier) => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    let named = await installed(app, own, ['base'])
    let current = named
    if (earlier === 1) {
      named = await reverted(app, own, named)
      current = await installed(app, own, ['base'])
    }
    const undone = await withClient(harness().db.owner, (owner) =>
      owner.query<{ id: string }>(
        `select id from operation where project_id = $1 and source_ref = $2`,
        [own.projectId, `definition_patch:${named}`],
      ),
    )
    await addRow(own, 'operation', {
      ...{ kind, source_ref: `definition_patch:${named}` },
      ...(kind === 'revert' ? { reverts_operation_id: undone.rows[0]?.id } : {}),
    })
    const view = await viewProject(app, own.user, own.projectId)
    expect(view.install?.canRevert).toBe(false)
    const res = await postRevert(app, own.user, own.projectId, current)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('install_in_use'))
  })

  it('an installation whose operation is missing: 409 and canRevert false, never 500', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    await withClient(harness().db.owner, (owner) =>
      deleteBehindGuard(owner, 'operation', 'project_id = $1', [own.projectId]),
    )
    expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(false)
    const res = await postRevert(app, own.user, own.projectId, installId)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('install_in_use'))
  })

  // What taking an owner out of the company account leaves in a project without anything else.
  it('membership operations stop nothing; another operation next to them still does', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    for (let i = 0; i < 2; i += 1) {
      await addRow(own, 'operation', {
        kind: 'membership',
        source_ref: `project_member:${randomUUID()}`,
        detail: { action: 'person_removed', before: { active: true }, after: { active: false } },
      })
    }
    expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(true)
    await reverted(app, own, installId)

    const again = await installed(app, own, ['base'])
    await addRow(own, 'operation')
    expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(false)
    const res = await postRevert(app, own.user, own.projectId, again)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('install_in_use'))
  })

  // The whole way through the routes: a former owner in the project stops the undo, and taking them
  // out of the company account frees it, whatever operations that leaves (decision 0013 §11).
  it('an owner who gave up the ownership stops it until they are taken out of the account', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    const colleague = await registerUser(app)
    await joinAccount(harness().db, own.accountId, colleague, 'owner')
    await joinProject(harness().db, own, colleague, { roleKeys: ['sample_admin'] })
    const change = async (path: string): Promise<number> =>
      (
        await call(app, `/api/accounts/${own.accountId}/${path}`, {
          body: { userId: colleague.id },
          cookie: own.user.cookie,
        })
      ).status

    expect(await change('owners/remove')).toBe(200)
    const stopped = await postRevert(app, own.user, own.projectId, installId)
    expect(stopped.status).toBe(409)
    expect(await stopped.json()).toEqual(failure('install_in_use'))

    expect(await change('people/remove')).toBe(200)
    const { operations } = await rowsOf(own.projectId)
    expect(operations.filter((o) => o.kind === 'membership')).toHaveLength(1)
    expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(true)
    await reverted(app, own, installId)
  })

  it('rows of another project stop nothing', async () => {
    const { app } = harness().app()
    const busy = await ownedProject(app)
    await installed(app, busy, ['base'])
    for (const table of ['record', 'party', 'operation']) await addRow(busy, table)
    const own = await ownedProject(app)
    await reverted(app, own, await installed(app, own, ['base']))
  })
})

describe('INSTALL_TABLE_CLASSES', () => {
  /** The API's classes in the shape of the database tests' list. */
  const classes = Object.fromEntries(
    Object.entries(INSTALL_TABLE_CLASSES).map(([table, own]): [string, InstallClass] => [
      table,
      own.kind === 'dependent' ? own : { kind: own.kind },
    ]),
  )

  it('is the list the migrations promise, and holds against the catalog', async () => {
    expect(classes).toEqual(INSTALL_CLASSES)
    const problems = await withClient(harness().db.owner, (owner) =>
      installClassProblems(owner, classes),
    )
    expect(problems).toEqual([])
  })

  it('every other table is asked, except the memberships the database checks itself and what is personal', () => {
    const asked = stopQueries(randomUUID()).map((q) => q.table)
    expect(asked).toEqual([
      'record',
      'party',
      'invitation',
      'sequence_counter',
      'import_run',
      'import_mapping',
      'definition_version',
      'definition_patch',
      'operation',
    ])
    const notAsked = Object.entries(INSTALL_TABLE_CLASSES)
      .filter(([table, own]) => own.kind !== 'dependent' && !asked.includes(table))
      .map(([table]) => table)
    expect(notAsked).toEqual(['project_member', 'view_preference'])
  })
})
