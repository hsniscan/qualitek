// A deleted project is closed on every way into it (decision 0026 §2, "Tek yerde sorulur"). The list
// of ways is not written here: it is the allowlist of what the application role may run, so a new
// app_* function fails the first test until somebody says what it answers in a deleted project.
//   AS_MISSING     the same as for a project that never was; asked for each person, and shown to be
//                  a different answer before the deletion and again after the project is opened;
//   OWN_ANSWER     an answer of its own, with the reason, written out below;
//   NOT_ITS_PLACE  it opens no project, with the reason.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addProjectMember,
  deletedAgo,
  myAccounts,
  myProjectIds,
  newProject,
  projectAccess,
  projectCreate,
  projectDelete,
  projectRestore,
} from './helpers/accounts.ts'
import type { Deletion, Restoration, User } from './helpers/accounts.ts'
import { APP_OBJECT_ALLOWLIST } from './helpers/exposure.ts'
import { CALLS } from './helpers/install.ts'
import {
  invitationAccept,
  invitationCreate,
  invitationPreview,
  invitationRevoke,
  projectInvitations,
  registered,
  sent,
} from './helpers/invitations.ts'
import type { Sent } from './helpers/invitations.ts'
import { openLane } from './helpers/lock-paths.ts'
import { importPartyOpen, newImportRun } from './helpers/import-parties.ts'
import { addSecondOwner, ownerAdd } from './helpers/membership.ts'
import type { Firm, OwnerResult } from './helpers/membership.ts'
import {
  installedFirm,
  memberOf,
  membershipOperations,
  newParty,
  partyAdd,
  partyUpdate,
  peopleLevel,
  projectRoles,
} from './helpers/people.ts'
import {
  accountPeople,
  memberDeactivate,
  memberId,
  memberSet,
  personRemove,
  projectJoin,
  projectMembers,
  removed,
} from './helpers/people-members.ts'
import type { AccountPerson } from './helpers/people-members.ts'
import { activate, definitionLock, roleRemoval } from './helpers/role-change.ts'
import { activateTable } from './helpers/table-change.ts'
import {
  newTemplate,
  projectTemplates,
  templateDraft,
  templateForProject,
  templateSave,
  templateSetDefinition,
} from './helpers/templates.ts'
import { preferenceRead, preferenceWrite } from './helpers/view-preference.ts'
import { runInProjectScope } from '../src/scope.ts'
import type { ScopeRequest } from '../src/scope.ts'
import { createScratchDatabase, deleteBehindGuard, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

interface Scene {
  /** The firm, its installed project, which is deleted, and the owner who opened both. */
  readonly at: Firm
  /** Owns the account and is not in the project. */
  readonly second: User
  /** May manage the people and the roles of the project; both only there. */
  readonly manager: User
  readonly admin: User
  /** Works for `party`; in no other project. */
  readonly member: User
  readonly party: string
  /** An upload of `at.boss` that is being written. */
  readonly run: string
  /** The membership of `member`. */
  readonly membership: string
  readonly invitation: Sent
  /** A template of the account, saved from the project. */
  readonly template: string
  readonly guest: User
  /** An invitation `insider` accepted before the deletion. */
  readonly used: Sent
  readonly insider: User
}
let s: Scene

type Ask = (by: User, projectId: string) => Promise<unknown>

const AS_MISSING: Readonly<Record<string, Ask>> = {
  ...Object.fromEntries(
    Object.entries(CALLS).map(([name, call]): [string, Ask] => [
      name,
      (by, id) => call(app, by.token, id),
    ]),
  ),
  app_project_access: (by, id) => projectAccess(app, by.token, id),
  app_definition_lock: async (by, id) => (await definitionLock(app, by.token, id)).outcome,
  app_role_removal: (by, id) => roleRemoval(app, by.token, id, 'viewer'),
  app_definition_activate: async (by, id) =>
    (await activate(app, by.token, id, randomUUID())).outcome,
  app_definition_activate_table: (by, id) => activateTable(app, by.token, id, randomUUID()),
  app_project_people_level: (by, id) => peopleLevel(app, by.token, id),
  app_project_roles: (by, id) => projectRoles(app, by.token, id),
  app_party_add: (by, id) => partyAdd(app, by.token, id, { name: 'Yeni Taraf' }),
  app_import_party_open: async (by, id) =>
    (await importPartyOpen(app, by.token, id, s.run)).outcome,
  app_party_update: (by, id) =>
    partyUpdate(app, by.token, id, { id: s.party, name: 'Yeni Ad', kind: 'client' }),
  app_project_members: (by, id) => projectMembers(app, by.token, id),
  app_project_member_set: (by, id) =>
    memberSet(app, by.token, id, s.membership, ['client_qc'], s.party),
  app_project_member_deactivate: (by, id) => memberDeactivate(app, by.token, id, s.membership),
  app_project_join: (by, id) => projectJoin(app, by.token, id, ['viewer']),
  app_invitation_create: async (by, id) =>
    (await invitationCreate(app, by.token, id, { roles: ['viewer'], partyId: s.party })).outcome,
  app_invitation_revoke: (by, id) => invitationRevoke(app, by.token, id, s.invitation.id),
  app_project_invitations: (by, id) => projectInvitations(app, by.token, id),
  app_template_draft: async (by, id) => (await templateDraft(app, by.token, id)).outcome,
  app_template_save: async (by, id) => (await templateSave(app, by.token, id)).outcome,
  app_project_templates: (by, id) => projectTemplates(app, by.token, id),
  app_template_for_project: async (by, id) =>
    (await templateForProject(app, by.token, id, s.template)).outcome,
  app_template_set_definition: (by, id) =>
    templateSetDefinition(app, by.token, id, randomUUID(), s.template),
  app_view_preference_read: (by, id) => preferenceRead(app, by.token, id),
  app_view_preference_write: (by, id) => preferenceWrite(app, by.token, id),
}

const OWN_ANSWER: Readonly<Record<string, string>> = {
  app_my_projects: 'A list: the project is not in it.',
  app_my_accounts: 'A list: the account is not in it for whoever saw it through the project only.',
  app_my_deleted_projects: 'The one place that shows it (project-delete.test.ts).',
  app_project_create: 'Counts the open projects; the id of a deleted one is a conflict.',
  app_account_close: 'A deleted project is no hindrance (account-close.test.ts).',
  app_project_delete: 'Asked again it answers the same.',
  app_project_restore: 'Opens it.',
  app_demo_project_open:
    'Opens another; a deleted one it is given is no hindrance (project-demo.test.ts).',
  app_demo_project_ready: 'A deleted demo project is one that never was (project-demo.test.ts).',
  app_demo_project_delete: 'Asked again it answers the same (project-demo.test.ts).',
  app_invitation_preview: 'The link is kept for when the project is opened: unavailable, not gone.',
  app_invitation_accept: 'As its page says; and no project id for somebody who used the link.',
  app_account_owner_add: 'Who works only in a deleted project works in none.',
  app_account_people: 'The project is shown, marked: what a removal ends there must be seen.',
  app_account_person_remove: 'Out of the account is out of every project, the deleted ones too.',
}

const NOT_ITS_PLACE: Readonly<Record<string, string>> = {
  app_account_create: 'Accounts only.',
  app_account_can_create: 'Accounts only.',
  app_account_reopen: 'Accounts only; deleted projects stay deleted (account-close.test.ts).',
  app_my_closed_accounts: 'Accounts only.',
  app_account_events: 'What the owners did in the account; names no project.',
  app_account_templates: 'What is saved in the account stays (templates.test.ts).',
  app_template_rename: 'A template of the account; the project it came from is not looked at.',
  app_template_remove: 'A template of the account; the project it came from is not looked at.',
  app_account_owner_remove: 'The account row only; the projects are not looked at.',
  app_project_lock_key: 'Arithmetic on the id it is given; reads no table.',
  app_project_purge_step: 'Takes no project; an ordinary deleted one is never its work (0038).',
  app_lock_records: 'Runs inside the scope of a project; no scope opens (tested below).',
  app_column_is_written: 'Runs inside the scope of a project; no scope opens (tested below).',
  app_option_is_written: 'Runs inside the scope of a project; no scope opens (tested below).',
  app_place_is_written: 'Runs inside the scope of a project; no scope opens (tested below).',
  app_import_parties_close: 'Runs inside the scope of a project; no scope opens (tested below).',
  app_parties_hold: 'Runs inside the scope of a project; no scope opens (tested below).',
  app_parties_reopen: 'Runs inside the scope of a project; no scope opens (tested below).',
  app_project_person_names: 'Runs inside the scope of a project; no scope opens (tested below).',
}

/** Undone, so that no answer changes the next one. */
async function asked<T>(ask: () => Promise<T>): Promise<T> {
  await app.query('begin')
  try {
    return await ask()
  } finally {
    await app.query('rollback')
  }
}

const people = (): readonly User[] => [s.at.boss, s.second, s.manager, s.admin, s.member]

type Answers = Readonly<Record<string, readonly unknown[]>>
async function answers(projectId: string): Promise<Answers> {
  const found: Record<string, readonly unknown[]> = {}
  for (const [name, ask] of Object.entries(AS_MISSING)) {
    const each: unknown[] = []
    for (const by of people()) each.push(await asked(() => ask(by, projectId)))
    found[name] = each
  }
  return found
}

const remove = (): Promise<Deletion> =>
  projectDelete(app, s.at.boss.token, s.at.accountId, s.at.projectId)
const reopen = (): Promise<Restoration> =>
  projectRestore(app, s.at.boss.token, s.at.accountId, s.at.projectId)

let before: Answers
let deleted: Answers
let missing: Answers

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  const at = await installedFirm(app)
  const party = await newParty(app, at, 'client')
  const member = await memberOf(app, owner, at, { roles: ['viewer'], partyId: party })
  const [invitation, used] = [
    await sent(owner, at, { partyId: party }),
    await sent(owner, at, { partyId: party }),
  ]
  s = {
    at,
    party,
    run: await newImportRun(owner, at, at.boss.id),
    member,
    second: await addSecondOwner(app, owner, at.accountId),
    manager: await memberOf(app, owner, at, { roles: ['lead'] }),
    admin: await memberOf(app, owner, at, { roles: ['boss'] }),
    membership: await memberId(owner, at.projectId, member),
    invitation,
    guest: await registered(app, invitation.email),
    used,
    insider: await registered(app, used.email),
    template: await newTemplate(app, owner, at.boss, at.projectId),
  }
  expect((await invitationAccept(app, s.insider.token, used.h1)).outcome).toBe('accepted')
  before = await answers(at.projectId)
  missing = await answers(randomUUID())
  expect((await remove()).outcome).toBe('deleted')
  deleted = await answers(at.projectId)
})

afterAll(() => teardown([app, owner], db))

describe('every function the application may run', () => {
  it('is in one of the three lists', () => {
    const allowed = Object.keys(APP_OBJECT_ALLOWLIST)
      .filter((name) => name.startsWith('app_'))
      .map((name) => name.slice(0, name.indexOf('(')))
    const listed = [AS_MISSING, OWN_ANSWER, NOT_ITS_PLACE].flatMap((list) => Object.keys(list))
    expect(listed.toSorted()).toEqual(allowed.toSorted())
  })

  it.each(Object.keys(AS_MISSING))('%s: a project that never was', (name) => {
    expect(deleted[name]).toEqual(missing[name])
    // Not vacuous: the same people got something else while it was open.
    expect(before[name]).not.toEqual(missing[name])
  })
})

describe('no scope opens in it', () => {
  it.each<Pick<ScopeRequest, 'mode' | 'projectLock'>>([
    { mode: 'read' },
    { mode: 'write' },
    { mode: 'write', projectLock: 'share' },
  ])('%o', async (how) => {
    const { kysely, end } = await openLane(db)
    try {
      for (const by of people()) {
        const request = { tokenHash: by.token, userId: by.id, projectId: s.at.projectId, ...how }
        expect(await runInProjectScope(kysely, request, () => Promise.resolve('in'))).toBeNull()
      }
    } finally {
      await end()
    }
  })
})

describe('the functions with an answer of their own', () => {
  it('the lists of a member and of an owner', async () => {
    expect(await myProjectIds(app, s.member.token)).toEqual([])
    expect(await myAccounts(app, s.member.token)).toEqual([])
    expect(await myProjectIds(app, s.at.boss.token)).toEqual([])
    expect(await myAccounts(app, s.at.boss.token)).toMatchObject([{ account_role: 'owner' }])
  })

  it('creating with its id, deleting it again', async () => {
    const { token } = s.at.boss
    const again = await asked(() =>
      projectCreate(app, token, s.at.accountId, { id: s.at.projectId }),
    )
    expect(again.outcome).toBe('conflict')
    expect((await asked(remove)).outcome).toBe('deleted')
  })

  it('the open invitation waits: unavailable, neither used up nor counted as a wrong key', async () => {
    const misses = `select count(*)::int as n from auth_throttle`
    const count = async (): Promise<number | undefined> =>
      (await owner.query<{ n: number }>(misses)).rows[0]?.n
    const start = await count()
    const shown = await invitationPreview(app, s.invitation.h1)
    expect(shown).toMatchObject({ outcome: 'unavailable', project_name: null, account_name: null })
    const taken = await invitationAccept(app, s.guest.token, s.invitation.h1)
    expect(taken).toMatchObject({ outcome: 'unavailable', project_id: null })
    expect(await count()).toBe(start)
  })

  it('whoever used an invitation is not told the project again', async () => {
    const again = await invitationAccept(app, s.insider.token, s.used.h1)
    expect(again).toMatchObject({ outcome: 'used', project_id: null })
    expect((await invitationPreview(app, s.used.h1)).outcome).toBe('used')
  })

  it('a member of it only is made no owner; one who is in an open project too, is', async () => {
    const { boss, accountId } = s.at
    const add = (): Promise<OwnerResult> =>
      asked(() => ownerAdd(app, boss.token, accountId, s.member.id))
    expect((await add()).outcome).toBe('person_not_found')
    const open = await newProject(app, boss, accountId, { name: 'Açık Proje' })
    await addProjectMember(owner, open, s.member.id)
    expect((await add()).outcome).toBe('added')
    await deleteBehindGuard(owner, 'project_member', 'project_id = $1', [open])
    await deletedAgo(owner, open, '800 hours')
  })

  it('the people of the account: it is marked, makes nobody active and misses no manager', async () => {
    const list = await accountPeople(app, s.at.boss.token, s.at.accountId)
    const find = (user: User): AccountPerson | undefined => list.find((p) => p.user_id === user.id)
    const project = { id: s.at.projectId, active: true, deleted: true, sole_manager: false }
    expect(find(s.member)).toMatchObject({ active: false, projects: [project] })
    expect(find(s.admin)).toMatchObject({ active: false, projects: [project] })
    expect(find(s.at.boss)).toMatchObject({ active: true, is_owner: true })
  })

  it('taking a person out ends the membership there and withdraws the invitation, on record', async () => {
    const at = await installedFirm(app)
    const party = await newParty(app, at, 'client')
    const person = await memberOf(app, owner, at, { roles: ['lead'] })
    await sent(owner, at, { partyId: party, by: person.id })
    const { boss, accountId, projectId } = at
    expect((await projectDelete(app, boss.token, accountId, projectId)).outcome).toBe('deleted')
    expect(await personRemove(app, boss.token, accountId, person.id)).toEqual(removed(1, 1))
    const written = (await membershipOperations(owner, projectId)).map((o) => o.detail['action'])
    expect(written.toSorted()).toEqual(['invitation_revoked', 'party_added', 'person_removed'])
    // They do not come back with the project.
    expect((await projectRestore(app, boss.token, accountId, projectId)).outcome).toBe('restored')
    expect(await projectAccess(app, person.token, projectId)).toEqual([])
  })
})

describe('opened again', () => {
  it('every answer is as before, and both invitations work', async () => {
    expect((await reopen()).outcome).toBe('restored')
    expect(await answers(s.at.projectId)).toEqual(before)
    expect((await invitationPreview(app, s.invitation.h1)).outcome).toBe('open')
    expect((await invitationAccept(app, s.insider.token, s.used.h1)).outcome).toBe('replayed')
    expect((await invitationAccept(app, s.guest.token, s.invitation.h1)).outcome).toBe('accepted')
  })
})
