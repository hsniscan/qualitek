// app_project_install_roles and app_project_uninstall_roles (decision 0012 §6): roles come from the
// stored document by their fields, never from a parameter or a name (rule 1); both functions act
// only on a patch the same person wrote in the same transaction; neither changes anything when it
// refuses. The criterion is compared with adminRoleKeys of the definition library on one table of
// inputs, so the SQL and the TypeScript rule cannot drift apart.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminRoleKeys } from '../../libs/definition/src/install/admin-roles.ts'
import {
  addAccountMember,
  addProjectMember,
  newAccount,
  newUserWithSession,
  projectRow,
  setProjectMemberActive,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import {
  SAMPLE_DOCUMENT,
  beginScope,
  install,
  installLock,
  installRoles,
  members,
  pointAt,
  revert,
  role,
  setDefinition,
  uninstallRoles,
  writeInstall,
  writeInstallRows,
  writeRevert,
  writeRevertRows,
} from './helpers/install.ts'
import type {
  InstallRolesResult,
  InstallRows,
  Place,
  UninstallRolesResult,
} from './helpers/install.ts'
import {
  PG,
  createScratchDatabase,
  inSession,
  teardown,
  withClient,
} from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let u1: User
let co: User
let a1: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  u1 = await newUserWithSession(app)
  co = await newUserWithSession(app)
  a1 = await newAccount(app, u1)
  await addAccountMember(owner, a1, co.id, 'owner')
})

afterAll(() => teardown([app, owner], db))

const place = async (): Promise<Place> => ({
  accountId: a1,
  projectId: await projectRow(owner, u1.id, a1),
})

/** Runs body in the project's scope as the application role, then rolls back. */
const inScope = <T>(at: Place, body: () => Promise<T>): Promise<T> => inSession(app, at, body)

/**
 * The same as the database owner: for a current definition no function of an installation would
 * set. The functions run with the owner's rights whoever calls them, so they answer alike.
 */
const asDbOwner = <T>(at: Place, body: () => Promise<T>): Promise<T> => inSession(owner, at, body)

const setMemberFields = (at: Place, set: string): Promise<pg.QueryResult> =>
  owner.query(`update project_member set ${set} where project_id = $1`, [at.projectId])

const INVALID_INSTALL = { outcome: 'invalid_install', role_keys: null }
const INVALID_REVERT = { outcome: 'invalid_revert', roles_cleared: null }

describe('the admin role criterion: SQL and adminRoleKeys agree', () => {
  /**
   * Two pairs, because each side has its own way to go wrong. The database's default collation
   * (en_US.utf8) ignores "_" at first, so it puts qaa before qa_lead but agrees with byte order on
   * a1, a_b. Node's localeCompare is the other way round. Byte order is the only right answer.
   */
  const SQL_PAIR = { qaa: role(), qa_lead: role() }
  const NODE_PAIR = { a_b: role(), a1: role() }

  const CASES: readonly [string, unknown, readonly string[]][] = [
    ['one admin role', { roles: { boss: role(), guest: role({ definition: 'view' }) } }, ['boss']],
    ['two admin roles', { roles: { zeta: role(), alpha: role() } }, ['alpha', 'zeta']],
    ['qa_lead before qaa (byte order)', { roles: SQL_PAIR }, ['qa_lead', 'qaa']],
    ['a1 before a_b (byte order)', { roles: NODE_PAIR }, ['a1', 'a_b']],
    ['definition "none"', { roles: { r: role({ definition: 'none' }) } }, []],
    ['definition "view"', { roles: { r: role({ definition: 'view' }) } }, []],
    ['definition "Edit"', { roles: { r: role({ definition: 'Edit' }) } }, []],
    ['definition true', { roles: { r: role({ definition: true }) } }, []],
    ['definition ["edit"]', { roles: { r: role({ definition: ['edit'] }) } }, []],
    ['no definition field', { roles: { r: { manage_users: true, party_scope: 'all' } } }, []],
    ['manage_users "true"', { roles: { r: role({ manage_users: 'true' }) } }, []],
    ['manage_users 1', { roles: { r: role({ manage_users: 1 }) } }, []],
    ['manage_users "t"', { roles: { r: role({ manage_users: 't' }) } }, []],
    ['manage_users false', { roles: { r: role({ manage_users: false }) } }, []],
    ['manage_users null', { roles: { r: role({ manage_users: null }) } }, []],
    ['no manage_users field', { roles: { r: { definition: 'edit', party_scope: 'all' } } }, []],
    ['party_scope "own"', { roles: { r: role({ party_scope: 'own' }) } }, []],
    ['no party_scope field', { roles: { r: { definition: 'edit', manage_users: true } } }, []],
    ['the fields one level too deep', { roles: { r: { permissions: role() } } }, []],
    ['mixed', { roles: { a: role({ manage_users: 1 }), b: role(), c: null, d: 'x' } }, ['b']],
    ['roles is empty', { roles: {} }, []],
    ['no roles', { schema_version: 1 }, []],
    ['roles is null', { roles: null }, []],
    ['roles is a list', { roles: [role()] }, []],
    ['roles is a string', { roles: 'boss' }, []],
    ['the document is a list', [{ roles: { r: role() } }], []],
  ]

  it.each(CASES)('%s', async (_label, document, expected) => {
    const at = await place()
    const fromSql = await inScope(at, async () => {
      const { patchId } = await writeInstall(app, u1, at, document)
      return installRoles(app, u1.token, at.projectId, patchId)
    })
    const fromLibrary = adminRoleKeys(document as Parameters<typeof adminRoleKeys>[0])
    expect(fromLibrary).toEqual(expected)
    expect(fromSql).toEqual(
      expected.length === 0
        ? { outcome: 'no_admin_role', role_keys: null }
        : { outcome: 'granted', role_keys: expected },
    )
  })

  it('each pair does tell byte order from the order its own side would use by default', async () => {
    const r = await owner.query<{ plain: string[]; bytes: string[] }>(
      `select array_agg(k order by k) as plain, array_agg(k order by k collate "C") as bytes
         from unnest($1::text[]) as k`,
      [Object.keys(SQL_PAIR)],
    )
    expect(r.rows[0]).toEqual({ plain: ['qaa', 'qa_lead'], bytes: ['qa_lead', 'qaa'] })
    const byLocale = Object.keys(NODE_PAIR).toSorted((x, y) => x.localeCompare(y, 'en'))
    expect(byLocale).toEqual(['a_b', 'a1'])
  })
})

describe('app_project_install_roles', () => {
  it("gives the installing person the stored document's admin roles, whatever they are called", async () => {
    const at = await place()
    const document = { roles: { uydurma_rol: role(), baska: role({ definition: 'none' }) } }
    const { roleKeys } = await install(app, u1, at, document)
    expect(roleKeys).toEqual(['uydurma_rol'])
    expect(await members(owner, at.projectId)).toEqual([
      { user_id: u1.id, role_keys: ['uydurma_rol'], party_id: null, active: true },
    ])
  })

  it('replaces the roles of an active membership and leaves the other members alone', async () => {
    const at = await place()
    const guest = await newUserWithSession(app)
    // Given only now: the definition is not put in force while anybody carries a role (0018).
    await install(app, u1, at, SAMPLE_DOCUMENT, async () => {
      await setMemberFields(at, `role_keys = '{old_role,older_role}'`)
      await addProjectMember(owner, at.projectId, guest.id, ['guest_role'])
    })
    const roles = Object.fromEntries(
      (await members(owner, at.projectId)).map((m) => [m.user_id, m.role_keys]),
    )
    expect(roles).toEqual({ [u1.id]: ['sample_admin'], [guest.id]: ['guest_role'] })
  })

  it('adds an active membership without a party for an account owner who has none', async () => {
    const at = await place()
    await install(app, co, at)
    const added = await owner.query(
      `select account_id, role_keys, party_id, active, created_by from project_member
        where project_id = $1 and user_id = $2`,
      [at.projectId, co.id],
    )
    expect(added.rows).toEqual([
      {
        account_id: a1,
        role_keys: ['sample_admin'],
        party_id: null,
        active: true,
        created_by: co.id,
      },
    ])
    // The person who opened the project is still a member without roles.
    expect((await members(owner, at.projectId)).find((m) => m.user_id === u1.id)).toMatchObject({
      role_keys: [],
    })
  })

  /** The person's row with its age in relation to the installation that is given. */
  const memberSince = async (at: Place, user: User, patchId: string): Promise<unknown> =>
    (
      await owner.query(
        `select pm.id, pm.role_keys, pm.party_id, pm.active,
                pm.activated_at = dp.decided_at as since_install,
                pm.activated_at = pm.created_at as since_created
           from project_member pm join definition_patch dp on dp.id = $3
          where pm.project_id = $1 and pm.user_id = $2`,
        [at.projectId, user.id, patchId],
      )
    ).rows[0]

  it("an owner's inactive membership becomes active again, with the roles, from now on", async () => {
    const at = await place()
    const guest = await newUserWithSession(app)
    await addProjectMember(owner, at.projectId, guest.id)
    await setProjectMemberActive(owner, at.projectId, guest.id, false)
    const party = randomUUID()
    await owner.query(
      `insert into party (id, account_id, project_id, key, name, kind, created_by)
       values ($1, $2, $3, 'sample_party', 'Örnek Taraf', 'main_contractor', $4)`,
      [party, a1, at.projectId, u1.id],
    )
    const old = await owner.query<{ id: string }>(
      `update project_member set active = false, party_id = $3
        where project_id = $1 and user_id = $2 returning id`,
      [at.projectId, u1.id, party],
    )
    const { patchId, roleKeys } = await install(app, u1, at, SAMPLE_DOCUMENT, () =>
      owner.query(
        `update project_member set role_keys = case user_id when $2 then '{old_role}'::text[]
                                                            else '{guest_role}' end
          where project_id = $1`,
        [at.projectId, u1.id],
      ),
    )
    expect(roleKeys).toEqual(['sample_admin'])
    // The same row: its party stays, and it is active since the installation.
    expect(await memberSince(at, u1, patchId)).toEqual({
      id: old.rows[0]?.id,
      role_keys: ['sample_admin'],
      party_id: party,
      active: true,
      since_install: true,
      since_created: false,
    })
    // Nobody else comes back with them.
    expect((await members(owner, at.projectId)).find((m) => m.user_id === guest.id)).toMatchObject({
      active: false,
      role_keys: ['guest_role'],
    })
  })

  it('an active membership keeps the time it began; a new one begins with its row', async () => {
    const at = await place()
    const first = await install(app, u1, at)
    expect(await memberSince(at, u1, first.patchId)).toMatchObject({
      active: true,
      since_install: false,
      since_created: true,
    })
    await revert(app, u1, at, first)
    const second = await install(app, co, at)
    expect(await memberSince(at, co, second.patchId)).toMatchObject({
      active: true,
      since_install: true,
      since_created: true,
    })
  })

  it('invalid_install without a patch of this project written by this call', async () => {
    const at = await place()
    const elsewhere = await place()
    const theirs = await install(app, u1, elsewhere)
    for (const patchId of [randomUUID(), theirs.patchId]) {
      expect(await installRoles(app, u1.token, at.projectId, patchId)).toEqual(INVALID_INSTALL)
    }
    expect((await members(owner, at.projectId)).map((m) => m.role_keys)).toEqual([[]])
  })

  it("invalid_install for another project's patch, even one of the same transaction", async () => {
    const [at, elsewhere] = [await place(), await place()]
    const answers = await inScope(elsewhere, async () => {
      const { patchId } = await writeInstall(app, u1, elsewhere)
      const wrong = await installRoles(app, u1.token, at.projectId, patchId)
      return [wrong, await installRoles(app, u1.token, elsewhere.projectId, patchId)]
    })
    expect(answers).toEqual([INVALID_INSTALL, { outcome: 'granted', role_keys: ['sample_admin'] }])
  })

  it("invalid_install with an earlier transaction's patch, even while it is the current one", async () => {
    const at = await place()
    const { patchId } = await install(app, u1, at)
    await setMemberFields(at, `role_keys = '{}'`)
    expect(await installRoles(app, u1.token, at.projectId, patchId)).toEqual(INVALID_INSTALL)
    expect((await members(owner, at.projectId)).map((m) => m.role_keys)).toEqual([[]])
  })

  it('invalid_install when another person decided the patch', async () => {
    const at = await place()
    const result = await inScope(at, async () => {
      const { patchId } = await writeInstall(app, u1, at)
      return installRoles(app, co.token, at.projectId, patchId)
    })
    expect(result).toEqual(INVALID_INSTALL)
  })

  it('invalid_install when the result is not the current definition', async () => {
    const at = await place()
    const results = await inScope(at, async () => {
      const first = await writeInstallRows(app, u1, at)
      const second = await writeInstallRows(app, u1, at)
      const none = await installRoles(app, u1.token, at.projectId, second.patchId)
      expect(await setDefinition(app, u1.token, at.projectId, second.patchId)).toBe('activated')
      const older = await installRoles(app, u1.token, at.projectId, first.patchId)
      return [older, none, await installRoles(app, u1.token, at.projectId, second.patchId)]
    })
    expect(results.map((r) => r.outcome)).toEqual(['invalid_install', 'invalid_install', 'granted'])
  })

  it('invalid_install for an ordinary patch of the same transaction, whatever its version', async () => {
    const at = await place()
    const outcomes = await asDbOwner(at, async () => {
      const { versionId } = await writeInstall(owner, u1, at)
      const answers: InstallRolesResult[] = []
      for (const [no, source] of [
        [2, 'screen'],
        [3, 'package_install'],
      ] as const) {
        // An editor of definitions writes this too; it must never hand out roles.
        const r = await owner.query<{ id: string }>(
          `with v as (
             insert into definition_version (account_id, project_id, version_no, schema_version,
                                             document, source, created_by)
             values ($1, $2, $3, '1', $4, $5, $6) returning id)
           select id from v`,
          [a1, at.projectId, no, JSON.stringify(SAMPLE_DOCUMENT), source, u1.id],
        )
        const result = r.rows[0]?.id ?? ''
        const patchId = randomUUID()
        await owner.query(
          `insert into definition_patch (id, account_id, project_id, base_version_id,
                                         result_version_id, patch, status, decided_by, decided_at,
                                         created_by)
           values ($1, $2, $3, $4, $5, '{"ops": []}', 'applied', $6, now(), $6)`,
          [patchId, a1, at.projectId, versionId, result, u1.id],
        )
        await pointAt(owner, at, result)
        answers.push(await installRoles(owner, u1.token, at.projectId, patchId))
      }
      return answers
    })
    expect(outcomes).toEqual([INVALID_INSTALL, INVALID_INSTALL])
  })

  it('invalid_install for the patch of a revert', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    const result = await inScope(at, async () => {
      const revertId = await writeRevert(app, u1, at, rows)
      return installRoles(app, u1.token, at.projectId, revertId)
    })
    expect(result).toEqual(INVALID_INSTALL)
  })

  it('the lock call before it changes no answer: one transaction, both functions', async () => {
    const at = await place()
    const outcome = await inScope(at, async () => {
      expect((await installLock(app, u1.token, at.projectId)).outcome).toBe('locked')
      const { patchId } = await writeInstall(app, u1, at)
      return (await installRoles(app, u1.token, at.projectId, patchId)).outcome
    })
    expect(outcome).toBe('granted')
  })
})

describe('app_project_uninstall_roles', () => {
  /** A revert in the project's scope, rolled back. */
  const tryRevert = (
    at: Place,
    rows: InstallRows,
    caller: User = u1,
  ): Promise<UninstallRolesResult> =>
    inScope(at, async () => {
      const revertId = await writeRevert(app, u1, at, rows)
      return uninstallRoles(app, caller.token, at.projectId, revertId)
    })

  it('empties every membership, active or not, and counts the ones that had roles', async () => {
    const at = await place()
    const left = await newUserWithSession(app)
    const rows = await install(app, u1, at)
    await addProjectMember(owner, at.projectId, co.id, ['r1', 'r2'])
    await addProjectMember(owner, at.projectId, left.id, ['r3'])
    await setProjectMemberActive(owner, at.projectId, left.id, false)
    const idle = await newUserWithSession(app)
    await addProjectMember(owner, at.projectId, idle.id, [])
    await setProjectMemberActive(owner, at.projectId, idle.id, false)

    expect(await revert(app, u1, at, rows)).toMatchObject({ outcome: 'cleared', roles_cleared: 3 })
    const after = await members(owner, at.projectId)
    expect(after.map((m) => m.role_keys)).toEqual([[], [], [], []])
    // The rows stay, active or not as they were (rule 4).
    const active = Object.fromEntries(after.map((m) => [m.user_id, m.active]))
    expect(active).toEqual({ [u1.id]: true, [co.id]: true, [left.id]: false, [idle.id]: false })
  })

  it('leaves the memberships of other projects alone', async () => {
    const [at, elsewhere] = [await place(), await place()]
    const rows = await install(app, u1, at)
    await install(app, u1, elsewhere)
    await revert(app, u1, at, rows)
    expect((await members(owner, elsewhere.projectId)).map((m) => m.role_keys)).toEqual([
      ['sample_admin'],
    ])
  })

  it('one account owner opens the project, another installs, either of them undoes it', async () => {
    for (const reverter of [u1, co]) {
      const at = await place()
      const rows = await install(app, co, at)
      expect(await revert(app, reverter, at, rows)).toMatchObject({
        outcome: 'cleared',
        roles_cleared: 1,
      })
    }
  })

  it('in_use for an active member who does not own the account; nothing changes', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    const guest = await newUserWithSession(app)
    await addProjectMember(owner, at.projectId, guest.id)
    const before = await members(owner, at.projectId)
    const inUse = { outcome: 'in_use', roles_cleared: null }
    expect(await revert(app, u1, at, rows)).toMatchObject(inUse)
    // A lower account role is not ownership either.
    await addAccountMember(owner, a1, guest.id, 'member')
    await beginScope(app, at)
    const revertId = await writeRevert(app, u1, at, rows)
    expect(await uninstallRoles(app, u1.token, at.projectId, revertId)).toEqual(inUse)
    await app.query('commit')
    expect(await members(owner, at.projectId)).toEqual(before)
  })

  it('an inactive member who does not own the account does not block', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    const guest = await newUserWithSession(app)
    await addProjectMember(owner, at.projectId, guest.id)
    await setProjectMemberActive(owner, at.projectId, guest.id, false)
    expect(await revert(app, u1, at, rows)).toMatchObject({ outcome: 'cleared' })
  })

  it('an owner of another account who is a member here blocks', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    const outsider = await newUserWithSession(app)
    await newAccount(app, outsider)
    await addProjectMember(owner, at.projectId, outsider.id)
    expect((await tryRevert(at, rows)).outcome).toBe('in_use')
  })

  it('invalid_revert without a revert patch of this project written by this call', async () => {
    const at = await place()
    const elsewhere = await place()
    const theirs = await install(app, u1, elsewhere)
    const { revertId } = await revert(app, u1, elsewhere, theirs)
    for (const patchId of [randomUUID(), theirs.patchId, revertId]) {
      expect(await uninstallRoles(app, u1.token, at.projectId, patchId)).toEqual(INVALID_REVERT)
    }
  })

  it("invalid_revert with an earlier transaction's revert, for another person, for an install", async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    expect(await tryRevert(at, rows, co)).toEqual(INVALID_REVERT)
    const { revertId } = await revert(app, u1, at, rows)
    await setMemberFields(at, `role_keys = '{kept_role}'`)
    expect(await uninstallRoles(app, u1.token, at.projectId, revertId)).toEqual(INVALID_REVERT)
    const forInstall = await inScope(at, async () => {
      const { patchId } = await writeInstallRows(app, u1, at)
      return uninstallRoles(app, u1.token, at.projectId, patchId)
    })
    expect(forInstall).toEqual(INVALID_REVERT)
    expect((await members(owner, at.projectId)).map((m) => m.role_keys)).toEqual([['kept_role']])
  })

  it("invalid_revert for another project's revert, even one of the same transaction", async () => {
    const [at, elsewhere] = [await place(), await place()]
    const rows = await install(app, u1, elsewhere)
    const answers = await inScope(elsewhere, async () => {
      const revertId = await writeRevert(app, u1, elsewhere, rows)
      const wrong = await uninstallRoles(app, u1.token, at.projectId, revertId)
      return [wrong, await uninstallRoles(app, u1.token, elsewhere.projectId, revertId)]
    })
    expect(answers).toEqual([INVALID_REVERT, { outcome: 'cleared', roles_cleared: 1 }])
  })

  it('invalid_revert for a patch rejected in the same transaction', async () => {
    const at = await place()
    const { versionId } = await install(app, u1, at)
    const result = await asDbOwner(at, async () => {
      const patchId = randomUUID()
      await owner.query(
        `insert into definition_patch (id, account_id, project_id, base_version_id, patch, status,
                                       decided_by, decided_at, created_by)
         values ($1, $2, $3, $4, '{"ops": []}', 'rejected', $5, now(), $5)`,
        [patchId, a1, at.projectId, versionId, u1.id],
      )
      await pointAt(owner, at, null)
      return uninstallRoles(owner, u1.token, at.projectId, patchId)
    })
    expect(result).toEqual(INVALID_REVERT)
  })

  it('invalid_revert while the project still has a current definition', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    const result = await inScope(at, async () => {
      const revertId = await writeRevertRows(app, u1, at, rows)
      return uninstallRoles(app, u1.token, at.projectId, revertId)
    })
    expect(result).toEqual(INVALID_REVERT)
  })

  it('invalid_revert for a revert that wrote a new version', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    const result = await asDbOwner(at, async () => {
      const v = await owner.query<{ id: string }>(
        `insert into definition_version (account_id, project_id, version_no, schema_version,
                                         document, source, parent_id, created_by)
         values ($1, $2, 2, '1', '{}', 'revert', $3, $4) returning id`,
        [a1, at.projectId, rows.versionId, u1.id],
      )
      const revertId = randomUUID()
      await owner.query(
        `insert into definition_patch (id, account_id, project_id, base_version_id,
                                       result_version_id, patch, status, reverts_patch_id,
                                       decided_by, decided_at, created_by)
         values ($1, $2, $3, $4, $5, '{"ops": []}', 'reverted', $6, $7, now(), $7)`,
        [revertId, a1, at.projectId, rows.versionId, v.rows[0]?.id, rows.patchId, u1.id],
      )
      await pointAt(owner, at, null)
      return uninstallRoles(owner, u1.token, at.projectId, revertId)
    })
    expect(result).toEqual(INVALID_REVERT)
  })
})

describe("a patch cannot be made to look like another transaction's own", () => {
  /** The start of the client's open transaction, to the microsecond. */
  const startOf = async (client: pg.ClientBase): Promise<string> => {
    const r = await client.query<{ t: string }>('select now()::text as t')
    return r.rows[0]?.t ?? ''
  }

  /** A second connection with a transaction already open in the project's scope. */
  async function withOpen(at: Place, body: (later: pg.Client) => Promise<void>): Promise<void> {
    await withClient(db.app, async (later) => {
      await beginScope(later, at)
      await body(later)
    })
  }

  const ruleBroken = { code: PG.installRule }

  it('an installation committed for the start time of a waiting transaction is refused', async () => {
    const at = await place()
    await withOpen(at, async (later) => {
      const stolen = await startOf(later)
      await beginScope(app, at)
      await expect(writeInstall(app, u1, at, SAMPLE_DOCUMENT, stolen)).rejects.toMatchObject(
        ruleBroken,
      )
      await app.query('rollback')
    })
    expect((await members(owner, at.projectId)).map((m) => m.role_keys)).toEqual([[]])
  })

  it('a revert committed for the start time of a waiting transaction is refused', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    await withOpen(at, async (later) => {
      const stolen = await startOf(later)
      await beginScope(app, at)
      await expect(writeRevert(app, u1, at, rows, stolen)).rejects.toMatchObject(ruleBroken)
      await app.query('rollback')
    })
    expect((await members(owner, at.projectId)).map((m) => m.role_keys)).toEqual([['sample_admin']])
  })
})

describe('what an installation leaves behind', () => {
  it('install, revert, install: rows stay, version numbers grow, the operations are linked', async () => {
    const at = await place()
    const first = await install(app, u1, at)
    const { revertId } = await revert(app, u1, at, first)
    const second = await install(app, u1, at)
    const patches = await owner.query(
      `select p.id, p.status, p.base_version_id, p.reverts_patch_id, v.version_no
         from definition_patch p left join definition_version v on v.id = p.result_version_id
        where p.project_id = $1 order by p.decided_at`,
      [at.projectId],
    )
    const applied = { status: 'applied', base_version_id: null, reverts_patch_id: null }
    expect(patches.rows).toEqual([
      { id: first.patchId, ...applied, version_no: 1 },
      {
        id: revertId,
        status: 'reverted',
        base_version_id: first.versionId,
        reverts_patch_id: first.patchId,
        version_no: null,
      },
      { id: second.patchId, ...applied, version_no: 2 },
    ])
    const operations = await owner.query(
      `select o.kind, o.source_ref, r.source_ref as reverts
         from operation o left join operation r on r.id = o.reverts_operation_id
        where o.project_id = $1 order by o.started_at`,
      [at.projectId],
    )
    const [one, undo, two] = [first.patchId, revertId, second.patchId].map(
      (id) => `definition_patch:${id}`,
    )
    expect(operations.rows).toEqual([
      { kind: 'definition_change', source_ref: one, reverts: null },
      { kind: 'revert', source_ref: undo, reverts: one },
      { kind: 'definition_change', source_ref: two, reverts: null },
    ])
  })

  it('a refused role step, rolled back by the handler, leaves the project as it was', async () => {
    const at = await place()
    await expect(install(app, u1, at, { roles: {} })).rejects.toThrow('no_admin_role')
    const r = await owner.query(
      `select (select count(*)::int from definition_version where project_id = $1) as versions,
              (select count(*)::int from definition_patch where project_id = $1) as patches,
              (select count(*)::int from operation where project_id = $1) as operations,
              (select current_definition_id from project where id = $1) as current`,
      [at.projectId],
    )
    expect(r.rows).toEqual([{ versions: 0, patches: 0, operations: 0, current: null }])
    expect((await members(owner, at.projectId)).map((m) => m.role_keys)).toEqual([[]])
  })

  it("project A's installation shows no row in project B of the same account", async () => {
    const [a, b] = [await place(), await place()]
    const rows = await install(app, u1, a)
    await revert(app, u1, a, rows)
    await install(app, u1, a)
    const counts = (at: Place): Promise<readonly number[]> =>
      inScope(at, async () => {
        const found: number[] = []
        for (const table of ['definition_version', 'definition_patch', 'operation']) {
          found.push((await app.query(`select 1 from ${table}`)).rowCount ?? -1)
        }
        const current = await app.query(
          'select 1 from project where current_definition_id is not null',
        )
        return [...found, current.rowCount ?? -1]
      })
    expect(await counts(b)).toEqual([0, 0, 0, 0])
    expect(await counts(a)).toEqual([2, 3, 3, 1])
  })
})
