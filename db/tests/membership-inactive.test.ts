// An ended account membership counts nowhere (decision 0013 §9, "Pasif sahip matrisi"). Every
// function of the application that takes a session token is asked twice by the same two people:
// while they own the account, and after their ownership was ended. Afterwards each must get exactly
// what somebody who never was in the account gets. The list of functions is read from the
// allowlist: a new app_* function fails the first test until it has a line in MATRIX. One function
// is an exception by design (BY_CREATION): what it counts is creating an account, not being in it.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  accountClose,
  accountCreate,
  accountReopen,
  addProjectMember,
  canCreateAccount,
  closedAgo,
  deletedAgo,
  demoDelete,
  demoOpen,
  demoReady,
  myAccounts,
  myClosedAccounts,
  myDeletedProjects,
  myProjectIds,
  myProjects,
  newDemo,
  newProject,
  newUserWithSession,
  projectAccess,
  projectCreate,
  projectDelete,
  projectRestore,
  projectRow,
  setAccountStatus,
  setProjectMemberActive,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { APP_OBJECT_ALLOWLIST } from './helpers/exposure.ts'
import { CALLS, install, revert } from './helpers/install.ts'
import {
  invitationAccept,
  invitationCreate,
  invitationRevoke,
  projectInvitations,
  sent,
} from './helpers/invitations.ts'
import {
  accountEvents,
  addSecondOwner,
  endAccountMember,
  newFirm,
  ownerAdd,
  ownerRemove,
} from './helpers/membership.ts'
import { importPartyOpen, newImportRun } from './helpers/import-parties.ts'
import { emailOf, partyAdd, partyUpdate, peopleLevel, projectRoles } from './helpers/people.ts'
import {
  accountPeople,
  memberDeactivate,
  memberId,
  memberSet,
  personRemove,
  projectJoin,
  projectMembers,
  refused,
} from './helpers/people-members.ts'
import { activate, definitionLock, roleRemoval } from './helpers/role-change.ts'
import { activateTable } from './helpers/table-change.ts'
import { currentDefinition } from './helpers/role-change.ts'
import {
  accountTemplates,
  newTemplate,
  projectTemplates,
  templateDraft,
  templateForProject,
  templateRemove,
  templateRename,
  templateSave,
  templateSetDefinition,
} from './helpers/templates.ts'
import { preferenceRead, preferenceWrite } from './helpers/view-preference.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

/** One account, its projects and the people around it. */
interface Scene {
  readonly accountId: string
  readonly shared: string
  readonly other: string
  /** Deleted; `stayed` and `guest` are members of it as well. */
  readonly deleted: string
  /** A party of `shared`, where a package is installed. */
  readonly party: string
  /** An active owner throughout; so the others are never the last one. */
  readonly boss: User
  /** Opened the account; after the end they are in none of its projects. */
  readonly gone: User
  /** Another owner; after the end they are still an active member of `shared`. */
  readonly stayed: User
  /** Never in the account nor in its projects. */
  readonly stranger: User
  /** Never in the account, an active member of `shared`. */
  readonly guest: User
  /** The membership of somebody else in `shared`, which an owner can change. */
  readonly member: string
  /** Never in the account; everybody asked about sends them an invitation to `shared`. */
  readonly invitee: User
  /** An open invitation to `shared`. */
  readonly invitation: string
  /** A template of the account, saved from `shared`. */
  readonly template: string
}

let scene: Scene

/** An ordinary role of the installed definition (helpers/install.ts). */
const ROLE = 'sample_viewer'

type Ask = (person: User, s: Scene) => Promise<unknown>

/** What each function answers a person; ids and names of made-up rows stay out of the answers. */
const MATRIX: Readonly<Record<string, Ask>> = {
  app_account_create: (p, s) => accountCreate(app, p.token, 'Yineleme', s.accountId),
  app_project_create: async (p, s) =>
    (await projectCreate(app, p.token, s.accountId, { name: 'Deneme' })).outcome,
  app_account_can_create: (p) => canCreateAccount(app, p.token),
  app_my_accounts: (p) => myAccounts(app, p.token),
  app_my_projects: (p) => myProjects(app, p.token),
  app_account_close: async (p, s) => (await accountClose(app, p.token, s.accountId)).outcome,
  app_account_reopen: async (p, s) => (await accountReopen(app, p.token, s.accountId)).outcome,
  // Closed for the question only: everything else is asked of the open account.
  app_my_closed_accounts: async (p, s) => {
    await closedAgo(owner, s.accountId, '1 hour')
    try {
      return await myClosedAccounts(app, p.token)
    } finally {
      await owner.query(
        `update account set status = 'active', closed_at = null, closed_by = null where id = $1`,
        [s.accountId],
      )
    }
  },
  app_my_deleted_projects: (p) => myDeletedProjects(app, p.token),
  app_project_delete: async (p, s) =>
    (await projectDelete(app, p.token, s.accountId, s.other, 'Öteki Proje')).outcome,
  app_project_restore: (p, s) => projectRestore(app, p.token, s.accountId, s.deleted),
  app_demo_project_open: async (p, s) => (await demoOpen(app, p.token, s.accountId)).outcome,
  app_demo_project_ready: async (p, s) =>
    demoReady(app, p.token, s.accountId, await newDemo(app, s.boss, s.accountId)),
  app_demo_project_delete: async (p, s) =>
    demoDelete(app, p.token, s.accountId, await newDemo(app, s.boss, s.accountId)),
  app_project_access: async (p, s) => [
    await projectAccess(app, p.token, s.shared),
    await projectAccess(app, p.token, s.other),
  ],
  ...Object.fromEntries(
    Object.entries(CALLS).map(([name, call]): [string, Ask] => [
      name,
      async (p, s) => [await call(app, p.token, s.shared), await call(app, p.token, s.other)],
    ]),
  ),
  app_definition_lock: async (p, s) => (await definitionLock(app, p.token, s.shared)).outcome,
  app_role_removal: (p, s) => roleRemoval(app, p.token, s.shared, ROLE),
  app_definition_activate: async (p, s) =>
    (await activate(app, p.token, s.shared, randomUUID())).outcome,
  app_definition_activate_table: (p, s) => activateTable(app, p.token, s.shared, randomUUID()),
  app_template_draft: async (p, s) => (await templateDraft(app, p.token, s.shared)).outcome,
  app_template_save: async (p, s) => {
    const definition = await currentDefinition(owner, s.shared)
    return (await templateSave(app, p.token, s.shared, { definition })).outcome
  },
  app_project_templates: (p, s) => projectTemplates(app, p.token, s.shared),
  app_account_templates: (p, s) => accountTemplates(app, p.token, s.accountId),
  app_template_rename: (p, s) => templateRename(app, p.token, s.accountId, s.template),
  app_template_remove: (p, s) => templateRemove(app, p.token, s.accountId, s.template),
  app_template_for_project: async (p, s) =>
    (await templateForProject(app, p.token, s.shared, s.template)).outcome,
  app_template_set_definition: (p, s) =>
    templateSetDefinition(app, p.token, s.shared, randomUUID(), s.template),
  app_account_owner_add: (p, s) => ownerAdd(app, p.token, s.accountId, s.guest.id),
  app_account_owner_remove: (p, s) => ownerRemove(app, p.token, s.accountId, s.boss.id),
  app_account_events: (p, s) => accountEvents(app, p.token, s.accountId),
  app_project_people_level: async (p, s) => [
    await peopleLevel(app, p.token, s.shared),
    await peopleLevel(app, p.token, s.other),
  ],
  app_project_roles: (p, s) => projectRoles(app, p.token, s.shared),
  app_party_add: (p, s) => partyAdd(app, p.token, s.shared, { name: 'Yeni Taraf' }),
  app_import_party_open: async (p, s) => {
    const at = { accountId: s.accountId, projectId: s.shared }
    const run = await newImportRun(owner, at, p.id)
    return (await importPartyOpen(app, p.token, s.shared, run, { name: 'Yüklenen Taraf' })).outcome
  },
  app_party_update: (p, s) =>
    partyUpdate(app, p.token, s.shared, { id: s.party, name: 'Yeni Ad', kind: 'client' }),
  app_project_members: (p, s) => projectMembers(app, p.token, s.shared),
  app_project_member_set: (p, s) =>
    memberSet(app, p.token, s.shared, s.member, ['sample_viewer'], s.party),
  app_project_member_deactivate: (p, s) => memberDeactivate(app, p.token, s.shared, s.member),
  app_project_join: (p, s) => projectJoin(app, p.token, s.other, ['sample_viewer']),
  app_account_people: (p, s) => accountPeople(app, p.token, s.accountId),
  app_account_person_remove: (p, s) => personRemove(app, p.token, s.accountId, s.guest.id),
  app_invitation_create: (p, s) =>
    invitationCreate(app, p.token, s.shared, { roles: [ROLE], partyId: s.party }),
  app_invitation_revoke: (p, s) => invitationRevoke(app, p.token, s.shared, s.invitation),
  app_project_invitations: (p, s) => projectInvitations(app, p.token, s.shared),
  app_invitation_accept: senderCounts,
  app_view_preference_read: async (p, s) => [
    await preferenceRead(app, p.token, s.shared),
    await preferenceRead(app, p.token, s.other),
  ],
  app_view_preference_write: async (p, s) => [
    await preferenceWrite(app, p.token, s.shared),
    await preferenceWrite(app, p.token, s.other),
  ],
}

/**
 * Functions that do not ask who is in an account but who created one, so somebody who created an
 * account and was taken out of it is not a stranger to them. Each needs a reason, and a test of its
 * own below. The other rule, that a former owner who created nothing is any project member, holds for
 * them too.
 */
const BY_CREATION: Readonly<Record<string, string>> = {
  app_account_can_create:
    'The cap counts the accounts a person created, whether or not they are still in them (decision ' +
    '0017 §8); otherwise handing accounts over would be a way around it.',
}

/** Functions that take no session, so the answer is the same for everybody. Each needs a reason. */
const WITHOUT_SESSION: Readonly<Record<string, string>> = {
  app_invitation_preview: 'Asked before logging in, with the key of the link (decision 0013 §6).',
  app_lock_records:
    'Locks records of the project the scope is in, under row level security, as the caller; the ' +
    'scope asked who is calling (decision 0019 §4).',
  app_import_parties_close:
    'Closes parties of an undone upload in the project the scope is in, for the person the scope asked ' +
    'about, whose level it asks itself (decision 0034 §4).',
  app_parties_hold:
    'Locks parties of the project the scope is in; the record functions are given no session ' +
    '(decision 0014 §11, 0034 §4).',
  app_parties_reopen:
    'Opens closed parties that records name which the operation of the person brought back in the same ' +
    'transaction, in the project the scope is in (decision 0034 §4).',
  app_project_person_names:
    'The names of the people of the project the scope is in; the record functions are given no ' +
    'session (decision 0014 §11, 0019 §7).',
  app_project_purge_step:
    'The server asks it, for nobody: it takes no argument and removes deleted demo projects only ' +
    '(decision 0026 §4.1).',
  app_project_lock_key: 'Arithmetic on the id it is given; reads no table (decision 0018 §1).',
  app_column_is_written:
    'Asks the history of the project the scope is in, under row level security, as the caller; the ' +
    'scope asked who is calling (decision 0031 §5).',
  app_option_is_written:
    'Asks the history of the project the scope is in, under row level security, as the caller; the ' +
    'scope asked who is calling (decision 0031, 6b-4).',
  app_place_is_written:
    'Asks the links of the project the scope is in, under row level security, as the caller; the ' +
    'scope asked who is calling (decision 0031, 6b-5).',
}

/** What accepting an invitation answers when `sender` sent it: the ownership that counts is theirs. */
async function senderCounts(sender: User, s: Scene): Promise<string> {
  const email = await emailOf(owner, s.invitee)
  await owner.query(
    `update invitation set revoked_at = now(), revoked_by = created_by
      where project_id = $1 and email = $2 and revoked_at is null`,
    [s.shared, email],
  )
  const place = { boss: s.boss, accountId: s.accountId, projectId: s.shared }
  const from = { email, roles: [ROLE], partyId: s.party, by: sender.id }
  const { h1 } = await sent(owner, place, from)
  return (await invitationAccept(app, s.invitee.token, h1)).outcome
}

/** Asked in a transaction that is rolled back, so no answer changes the next one. */
async function answers(person: User): Promise<Readonly<Record<string, unknown>>> {
  const found: Record<string, unknown> = {}
  for (const [name, ask] of Object.entries(MATRIX)) {
    await app.query('begin')
    try {
      found[name] = await ask(person, scene)
    } finally {
      await app.query('rollback')
    }
  }
  return found
}

type Answers = Awaited<ReturnType<typeof answers>>
let before: { readonly gone: Answers; readonly stayed: Answers }
let after: Readonly<Record<'gone' | 'stayed' | 'stranger' | 'guest' | 'boss', Answers>>

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  const { boss: gone, accountId, projectId: shared } = await newFirm(app)
  await install(app, gone, { accountId, projectId: shared })
  const party = randomUUID()
  await partyAdd(app, gone.token, shared, { id: party, name: 'Örnek Taraf', kind: 'client' })
  const colleague = await newUserWithSession(app)
  await addProjectMember(owner, shared, colleague.id, ['sample_viewer'])
  const boss = await addSecondOwner(app, owner, accountId)
  const place = { boss, accountId, projectId: shared }
  scene = {
    accountId,
    shared,
    other: await newProject(app, gone, accountId, { name: 'Öteki Proje' }),
    deleted: await projectRow(owner, gone.id, accountId, 'Silinen Proje'),
    party,
    gone,
    boss,
    stayed: await addSecondOwner(app, owner, accountId),
    stranger: await newUserWithSession(app),
    guest: await newUserWithSession(app),
    member: await memberId(owner, shared, colleague),
    invitee: await newUserWithSession(app),
    invitation: (await sent(owner, place, { roles: [ROLE], partyId: party })).id,
    template: await newTemplate(app, owner, gone, shared, 'İlk Şablon'),
  }
  for (const user of [scene.stayed, scene.guest]) {
    await addProjectMember(owner, shared, user.id)
    await addProjectMember(owner, scene.deleted, user.id)
  }
  await deletedAgo(owner, scene.deleted, '1 hour')
  // One event, so the event list of an owner is not empty.
  await owner.query(
    `insert into account_member_event (account_id, user_id, action, created_by)
     values ($1, $2, 'owner_added', $3)`,
    [accountId, scene.boss.id, gone.id],
  )
  before = { gone: await answers(gone), stayed: await answers(scene.stayed) }

  for (const { id } of [gone, scene.stayed]) await endAccountMember(owner, accountId, id)
  for (const project of [shared, scene.other, scene.deleted]) {
    await setProjectMemberActive(owner, project, gone.id, false)
  }
  after = {
    gone: await answers(gone),
    stayed: await answers(scene.stayed),
    stranger: await answers(scene.stranger),
    guest: await answers(scene.guest),
    boss: await answers(scene.boss),
  }
})

afterAll(() => teardown([app, owner], db))

describe('an ended ownership counts in no function', () => {
  it('every app_* function of the allowlist is in the matrix, and each takes a session', () => {
    const listed = Object.keys(APP_OBJECT_ALLOWLIST)
      .filter((name) => name.startsWith('app_'))
      .filter((name) => !(name.slice(0, name.indexOf('(')) in WITHOUT_SESSION))
    expect(listed.filter((name) => !/^app_\w+\(p_token_hash bytea\b/.test(name))).toEqual([])
    expect(Object.keys(MATRIX).toSorted()).toEqual(
      listed.map((name) => name.slice(0, name.indexOf('('))).toSorted(),
    )
  })

  it.each(Object.keys(MATRIX).filter((name) => !(name in BY_CREATION)))(
    '%s: a former owner in no project is a stranger',
    (name) => {
      // Not vacuous: the same question was answered differently while they owned the account.
      expect(before.gone[name]).not.toEqual(after.stranger[name])
      expect(after.gone[name]).toEqual(after.stranger[name])
    },
  )

  it('app_account_can_create: who created the account stays "no" after the end, a stranger is "yes"', () => {
    expect(Object.keys(BY_CREATION)).toEqual(['app_account_can_create'])
    const answer = ({ app_account_can_create: can }: Answers): unknown => can
    expect([before.gone, after.gone].map(answer)).toEqual([false, false])
    // Owning an account somebody else created takes nothing away, before the end or after it.
    const others = [before.stayed, after.stayed, after.stranger, after.guest, after.boss]
    expect(others.map(answer)).toEqual([true, true, true, true, true])
  })

  it.each(Object.keys(MATRIX))('%s: a former owner in a project is any project member', (name) => {
    expect(after.stayed[name]).toEqual(after.guest[name])
  })

  it('what the stranger and the project member get, and what an owner still gets', () => {
    const none = { name: null, status: null, current_definition_id: null }
    expect(after.stranger).toMatchObject({
      app_account_create: { outcome: 'conflict', account_id: null },
      app_project_create: 'not_found',
      app_my_accounts: [],
      app_my_projects: [],
      app_account_close: 'not_found',
      app_account_reopen: 'not_found',
      app_my_closed_accounts: [],
      app_my_deleted_projects: [],
      app_project_delete: 'not_found',
      app_project_restore: { outcome: 'not_found', code_dropped: null },
      app_demo_project_open: 'not_found',
      app_demo_project_ready: 'not_found',
      app_demo_project_delete: { outcome: 'not_found' },
      app_project_access: [[], []],
      app_project_install_lock: [
        { outcome: 'not_found', ...none },
        { outcome: 'not_found', ...none },
      ],
      app_install_set_definition: [{ outcome: 'not_found' }, { outcome: 'not_found' }],
      app_definition_lock: 'not_found',
      app_role_removal: { outcome: 'not_found', members: null, invitations: null },
      app_definition_activate: 'not_found',
      app_definition_activate_table: 'not_found',
      app_account_owner_add: { outcome: 'not_found' },
      app_account_owner_remove: { outcome: 'not_found' },
      app_account_events: [],
      app_project_people_level: [null, null],
      app_project_roles: [],
      app_party_add: 'not_found',
      app_import_party_open: 'not_found',
      app_party_update: 'not_found',
      app_project_members: [],
      app_project_member_set: 'not_found',
      app_project_member_deactivate: 'not_found',
      app_project_join: 'not_found',
      app_account_people: [],
      app_account_person_remove: refused('not_found'),
      app_invitation_create: { outcome: 'not_found' },
      app_invitation_revoke: 'not_found',
      app_project_invitations: [],
      app_invitation_accept: 'outdated',
      app_view_preference_read: [null, null],
      app_view_preference_write: ['not_found', 'not_found'],
    })
    expect(after.guest).toMatchObject({
      app_project_create: 'not_found',
      app_my_accounts: [{ account_id: scene.accountId, account_role: null }],
      app_my_projects: [{ project_id: scene.shared }],
      app_account_close: 'not_found',
      app_account_reopen: 'not_found',
      app_my_closed_accounts: [],
      app_my_deleted_projects: [{ project_id: scene.deleted, can_restore: false }],
      app_project_delete: 'not_found',
      app_project_restore: { outcome: 'not_found' },
      app_demo_project_open: 'not_found',
      app_demo_project_ready: 'not_found',
      app_demo_project_delete: { outcome: 'not_found' },
      app_project_access: [[{ account_role: null, is_member: true }], []],
      app_install_set_definition: [{ outcome: 'not_found' }, { outcome: 'not_found' }],
      app_project_install_roles: [{ outcome: 'not_found' }, { outcome: 'not_found' }],
      app_project_uninstall_roles: [{ outcome: 'not_found' }, { outcome: 'not_found' }],
      app_definition_lock: 'forbidden',
      app_role_removal: { outcome: 'forbidden', members: null, invitations: null },
      app_definition_activate: 'forbidden',
      app_definition_activate_table: 'forbidden',
      app_account_events: [],
      app_project_people_level: [null, null],
      app_project_roles: [],
      app_party_add: 'forbidden',
      app_import_party_open: 'forbidden',
      app_party_update: 'forbidden',
      app_project_members: [],
      app_project_member_set: 'forbidden',
      app_project_member_deactivate: 'forbidden',
      app_project_join: 'not_found',
      app_account_people: [],
      app_account_person_remove: refused('not_found'),
      app_invitation_create: { outcome: 'forbidden' },
      app_invitation_revoke: 'forbidden',
      app_project_invitations: [],
      app_invitation_accept: 'outdated',
      app_view_preference_read: [{}, null],
      app_view_preference_write: ['saved', 'not_found'],
    })
    expect(after.boss).toMatchObject({
      app_project_create: 'created',
      app_my_accounts: [{ account_id: scene.accountId, account_role: 'owner' }],
      app_account_close: 'projects_left',
      app_account_reopen: 'reopened',
      app_my_closed_accounts: [{ account_id: scene.accountId }],
      app_my_deleted_projects: [{ project_id: scene.deleted, can_restore: true }],
      app_project_delete: 'deleted',
      app_project_restore: { outcome: 'restored', code_dropped: false },
      app_demo_project_open: 'created',
      app_demo_project_ready: 'setup_pending',
      app_demo_project_delete: { outcome: 'deleted', changed: true },
      app_project_access: [[{ account_role: 'owner' }], [{ account_role: 'owner' }]],
      app_project_install_lock: [{ outcome: 'locked' }, { outcome: 'locked' }],
      // Past the check of the person; the patch does not exist.
      app_install_set_definition: [{ outcome: 'invalid_revert' }, { outcome: 'invalid_install' }],
      app_definition_lock: 'locked',
      app_role_removal: { outcome: 'ok', problem: 'role_in_use' },
      app_definition_activate: 'invalid_patch',
      app_definition_activate_table: 'invalid_patch',
      app_account_owner_add: { outcome: 'added' },
      app_project_people_level: ['owner', 'owner'],
      app_party_add: 'created',
      app_import_party_open: 'created',
      app_party_update: 'updated',
      app_project_member_set: 'updated',
      app_project_member_deactivate: 'deactivated',
      app_project_join: 'setup_pending',
      // The deleted project too.
      app_account_person_remove: { outcome: 'removed', projects: 2 },
      app_invitation_create: { outcome: 'created' },
      app_invitation_revoke: 'revoked',
      app_invitation_accept: 'accepted',
    })
  })
})

describe('the same rule where the matrix does not reach', () => {
  it('app_can_see_project and the project list agree on former owners', async () => {
    for (const [user, visible] of [
      [scene.gone, []],
      [scene.stayed, [scene.shared]],
      [scene.boss, [scene.shared, scene.other].toSorted()],
    ] as const) {
      const r = await owner.query<{ id: string }>(
        'select id from project where app_can_see_project($1, id) order by id',
        [user.id],
      )
      expect(r.rows.map((row) => row.id)).toEqual(visible)
      expect(await myProjectIds(app, user.token)).toEqual(visible)
    }
  })

  it('a former owner does not see the account of others once it is suspended', async () => {
    const at = await newFirm(app)
    const former = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, former.id)
    await endAccountMember(owner, at.accountId, former.id)
    await setAccountStatus(owner, at.accountId, 'suspended')
    expect(await myAccounts(app, former.token)).toEqual([])
    expect(await myAccounts(app, at.boss.token)).toMatchObject([{ status: 'suspended' }])
  })

  it('a former owner still in the project stops the undoing of an installation, as anyone would', async () => {
    const at = await newFirm(app)
    const former = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, former.id)
    const rows = await install(app, at.boss, at)
    const { outcome } = await ownerRemove(app, at.boss.token, at.accountId, former.id)
    expect(outcome).toBe('removed')
    expect(await revert(app, at.boss, at, rows)).toMatchObject({ outcome: 'in_use' })
    // Once an owner again, they do not.
    expect((await ownerAdd(app, at.boss.token, at.accountId, former.id)).outcome).toBe('added')
    expect(await revert(app, at.boss, at, rows)).toMatchObject({ outcome: 'cleared' })
  })
})
