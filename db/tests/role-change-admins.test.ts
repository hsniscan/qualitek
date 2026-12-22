// A change of roles always leaves an administrator role, and a member who has one if there was one
// (decision 0014 §13, "Tanımı düzenleyebilecek kimse kalmıyor"): no_admin_role and
// no_definition_editor, for an owner of the account too, with the server's own check left out.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { beginScope, pointAt } from './helpers/install.ts'
import { addSecondOwner } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, memberOf, newParty, plainRole } from './helpers/people.ts'
import {
  activated,
  changeRoles,
  currentDefinition,
  refusedChange,
  removeRole,
  roleRemoval,
  undoChange,
  without,
  writeChange,
} from './helpers/role-change.ts'
import type { Roles } from './helpers/role-change.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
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

const ADMIN = plainRole({ definition: 'edit', manage_users: true })
const NO_ROLE = refusedChange('no_admin_role')
const NOBODY = refusedChange('no_definition_editor')

const emptyRoles = (at: Firm): Promise<unknown> =>
  owner.query(`update project_member set role_keys = '{}' where project_id = $1`, [at.projectId])

const weaker = (roles: Roles, over: object = { definition: 'view' }): Roles => ({
  ...roles,
  boss: { ...ROLES.boss, ...over },
})

describe('no_admin_role: the definition decides, whoever has the role', () => {
  it('the last one is taken away, or loses one of the three fields', async () => {
    const at = await installedFirm(app)
    await emptyRoles(at)
    const before = await currentDefinition(owner, at.projectId)
    expect(await removeRole(app, owner, at.boss, at, 'boss')).toMatchObject(NO_ROLE)
    for (const over of [{ definition: 'view' }, { manage_users: false }, { party_scope: 'own' }]) {
      const answer = await changeRoles(app, at.boss, at, weaker(ROLES, over))
      expect(answer, JSON.stringify(over)).toMatchObject(NO_ROLE)
    }
    expect(await currentDefinition(owner, at.projectId)).toBe(before)
  })

  it('the last one may go once there is another', async () => {
    const at = await installedFirm(app, { ...ROLES, second: ADMIN })
    await emptyRoles(at)
    expect(await removeRole(app, owner, at.boss, at, 'boss')).toMatchObject(activated())
    expect(await removeRole(app, owner, at.boss, at, 'second')).toMatchObject(NO_ROLE)
  })

  it('also when the change that brought the last one is taken back', async () => {
    const at = await installedFirm(app)
    await emptyRoles(at)
    // A definition without one, which no function makes: an old project could have it.
    await beginScope(owner, at)
    const { versionId } = await writeChange(owner, at.boss, at, without(ROLES, 'boss'))
    await owner.query('commit')
    await pointAt(owner, at, versionId)
    const { rows, outcome } = await changeRoles(app, at.boss, at, ROLES)
    expect(outcome).toBe('activated')
    expect(await undoChange(app, at.boss, at, rows)).toMatchObject(NO_ROLE)
  })
})

describe('no_definition_editor: the last member with such a role would lose it', () => {
  it('although another such role is there; the owner counts only because of the role', async () => {
    const at = await installedFirm(app)
    // Added later: an installation gives its owner every administrator role it brings.
    const roles = { ...ROLES, second: ADMIN }
    expect((await changeRoles(app, at.boss, at, roles)).outcome).toBe('activated')
    // Moved, weakened, or by somebody else who owns the account: the same.
    const other = await addSecondOwner(app, owner, at.accountId)
    // Somebody who left has a role that would work without a party; they are no member any more.
    await memberOf(app, owner, at, { roles: ['second'], active: false })
    for (const by of [at.boss, other]) {
      expect(await removeRole(app, owner, by, at, 'boss', 'main_qc')).toMatchObject(NOBODY)
      expect(await changeRoles(app, by, at, weaker(roles))).toMatchObject(NOBODY)
    }
    expect(await removeRole(app, owner, at.boss, at, 'boss', 'second')).toMatchObject(activated(1))
  })

  it('a member who is out, or whose role gives nothing without a party, is not one', async () => {
    const roles = { ...ROLES, client_admin: { ...ADMIN, party_kind: 'client' } }
    const at = await installedFirm(app, roles)
    await memberOf(app, owner, at, { roles: ['client_admin'], active: false })
    const idle = await memberOf(app, owner, at, { roles: ['client_admin'] })
    expect(await changeRoles(app, at.boss, at, weaker(roles))).toMatchObject(NOBODY)
    await owner.query('update project_member set party_id = $1 where user_id = $2', [
      await newParty(app, at, 'client'),
      idle.id,
    ])
    expect(await changeRoles(app, at.boss, at, weaker(roles))).toMatchObject(activated())
  })

  it('where no member had such a role before, none is asked for', async () => {
    const at = await installedFirm(app)
    await owner.query('update project_member set active = false where project_id = $1', [
      at.projectId,
    ])
    const roles = { ...ROLES, viewer: plainRole() }
    expect(await changeRoles(app, at.boss, at, roles)).toMatchObject(activated())
  })
})

describe('asking what a removal would do says the same', () => {
  it('no_admin_role, no_definition_editor, or nothing in the way', async () => {
    const at = await installedFirm(app)
    const ask = async (role: string, moveTo: string | null): Promise<string | null> => {
      const asked = await roleRemoval(app, at.boss.token, at.projectId, role, moveTo)
      const done = await removeRole(app, owner, at.boss, at, role, moveTo)
      expect(done.outcome, `${role} to ${String(moveTo)}`).toBe(asked.problem ?? 'activated')
      return asked.problem
    }
    expect(await ask('boss', 'main_qc')).toBe('no_admin_role')
    // Said before "to which role?": no answer to that question would help.
    expect(await ask('boss', null)).toBe('no_admin_role')
    await changeRoles(app, at.boss, at, { ...ROLES, second: ADMIN })
    expect(await ask('boss', null)).toBe('role_in_use')
    expect(await ask('boss', 'main_qc')).toBe('no_definition_editor')
    expect(await ask('boss', 'second')).toBeNull()
  })
})
