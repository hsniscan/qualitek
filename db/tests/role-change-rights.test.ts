// What a manager may not do to roles, with the server's own check left out (decision 0014 §12, §14,
// "Çağıran sahip değilse"): the function is called directly, with rows a faulty server would write.
// Roles with power over the project (app_role_is_restricted) and the manager's own roles must be
// the same in both versions. An owner of the account may do all of it.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { User } from './helpers/accounts.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, memberOf, newParty, plainRole } from './helpers/people.ts'
import {
  activated,
  changeRoles,
  currentDefinition,
  flow,
  refusedChange,
  roleRemoval,
  undoChange,
  without,
  writeUndo,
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

/** `deputy` is the manager's administrator role, `helper` an ordinary role they also have. */
const START: Roles = {
  ...ROLES,
  deputy: plainRole({ definition: 'edit', manage_users: true }),
  helper: plainRole(),
  spender: plainRole({ ai_spend: true }),
}
const edited = (key: string, over: object): Roles => ({
  ...START,
  [key]: { ...(START[key] as object), ...over },
})
const LABEL = { label: { tr: 'Başka ad', en: 'Another name' } }

interface Scene {
  readonly at: Firm
  readonly manager: User
}

async function scene(): Promise<Scene> {
  const at = await installedFirm(app, START)
  const partyId = await newParty(app, at, 'main_contractor')
  return { at, manager: await memberOf(app, owner, at, { roles: ['deputy', 'helper'], partyId }) }
}

/** What is done to START; `takes` is the role that is taken away. */
interface Change {
  readonly roles: Roles
  readonly takes?: string
}

const FORBIDDEN: readonly (readonly [string, Change])[] = [
  // The three powers, each given to an ordinary role.
  ['a role may edit the definition', { roles: edited('viewer', { definition: 'edit' }) }],
  ['a role may spend', { roles: edited('viewer', { ai_spend: true }) }],
  ['a role manages people', { roles: edited('viewer', { manage_users: true }) }],
  // The value nobody expects counts as power (app_role_is_restricted).
  ['a role gets an unknown right', { roles: edited('viewer', { definition: 'admin' }) }],
  ['a role gets manage_users as a text', { roles: edited('viewer', { manage_users: 'true' }) }],
  // Each in a new role.
  ['a new role that edits', { roles: { ...START, fresh: plainRole({ definition: 'edit' }) } }],
  ['a new role that spends', { roles: { ...START, fresh: plainRole({ ai_spend: true }) } }],
  ['a new role with people', { roles: { ...START, fresh: plainRole({ manage_users: true }) } }],
  // A role that has power loses it, changes otherwise or goes.
  ['a role with power loses it', { roles: edited('spender', { ai_spend: false }) }],
  ['a role with power gets another name', { roles: edited('editor', LABEL) }],
  ['a role with power is taken away', { roles: without(START, 'spender'), takes: 'spender' }],
  // Their own roles, whatever changes in them.
  ['their own administrator role', { roles: edited('deputy', LABEL) }],
  ['their administrator role goes', { roles: without(START, 'deputy'), takes: 'deputy' }],
  ['their own ordinary role', { roles: edited('helper', LABEL) }],
  ['their own ordinary role goes', { roles: without(START, 'helper'), takes: 'helper' }],
]

describe('a manager changes roles past the server', () => {
  it.each(FORBIDDEN)('%s: forbidden, and an owner may', async (_label, { roles, takes }) => {
    const { at, manager } = await scene()
    const before = await currentDefinition(owner, at.projectId)
    const moveTo = takes === undefined ? null : 'main_qc'
    const answer = await changeRoles(app, manager, at, roles, moveTo)
    expect(answer).toMatchObject(refusedChange('forbidden'))
    expect(await currentDefinition(owner, at.projectId)).toBe(before)
    expect((await changeRoles(app, at.boss, at, roles, moveTo)).outcome).toBe('activated')
  })

  it('ordinary roles that are not their own: opened, changed, taken away and taken back', async () => {
    const { at, manager } = await scene()
    for (const roles of [
      { ...START, fresh: plainRole() },
      { ...START, fresh: plainRole(LABEL) },
      edited('viewer', { definition: 'none', ...LABEL }),
      without(START, 'viewer'),
    ]) {
      const { rows, ...answer } = await changeRoles(app, manager, at, roles)
      expect(answer).toEqual(activated())
      expect(rows.versionId).toBe(await currentDefinition(owner, at.projectId))
    }
    const last = await changeRoles(app, manager, at, START)
    expect(await undoChange(app, manager, at, last.rows)).toMatchObject(activated())
  })

  it('a role with power written in another order is the same role', async () => {
    const { at, manager } = await scene()
    const turned = Object.fromEntries(Object.entries(ROLES.boss).toReversed())
    const roles = { ...START, boss: turned, viewer: plainRole(LABEL) }
    expect(await changeRoles(app, manager, at, roles)).toMatchObject(activated())
  })
})

describe('a manager takes a change back', () => {
  // The owner did it; taking it back gives START again. Where the manager's own role went away
  // they are no manager any more, or it is no role of theirs.
  const UNDONE = FORBIDDEN.filter(([, { takes }]) => takes === undefined || takes === 'spender')

  it.each(UNDONE)('that would do it the other way: %s', async (_label, { roles }) => {
    const { at, manager } = await scene()
    const { rows, outcome } = await changeRoles(app, at.boss, at, roles)
    expect(outcome).toBe('activated')
    expect(await undoChange(app, manager, at, rows)).toMatchObject(refusedChange('forbidden'))
    expect(await undoChange(app, at.boss, at, rows)).toMatchObject(activated())
  })

  it('nor may something else be written into the undo', async () => {
    const { at, manager } = await scene()
    const { rows } = await changeRoles(app, manager, at, edited('viewer', LABEL))
    const document = { roles: edited('viewer', { ai_spend: true }) }
    const answer = await flow(app, manager, at, (c) =>
      writeUndo(c, manager, at, rows, { document }),
    )
    expect(answer).toMatchObject(refusedChange('forbidden'))
  })
})

describe('asking what a removal would do says the same', () => {
  it('forbidden for a role with power and for their own, before anything else', async () => {
    const { at, manager } = await scene()
    for (const role of ['spender', 'editor', 'lead', 'deputy', 'helper', 'boss']) {
      for (const moveTo of ['main_qc', null]) {
        const asked = await roleRemoval(app, manager.token, at.projectId, role, moveTo)
        expect(asked, role).toMatchObject({
          outcome: 'ok',
          problem: 'forbidden',
          blocked_members: [],
        })
      }
      const byOwner = await roleRemoval(app, at.boss.token, at.projectId, role)
      const used = ['deputy', 'helper', 'boss'].includes(role)
      expect(byOwner.problem, role).toBe(used ? 'role_in_use' : null)
    }
    const asked = await roleRemoval(app, manager.token, at.projectId, 'viewer')
    expect(asked).toMatchObject({ outcome: 'ok', problem: null })
  })
})
