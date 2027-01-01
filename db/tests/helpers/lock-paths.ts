// The paths that lock an account or a project row (decision 0011 §4, the lock table) and how each has
// the turn of the project (decision 0018), as the API walks them: the project scope first where the
// route has one, then the work inside it. Used to hold any two of them against each other. A path of
// a new function that locks is added here; scope-deadlocks.test.ts fails for one that is missing.
// Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { createKysely } from '../../src/kysely.ts'
import type { Database } from '../../src/kysely.ts'
import type { ProjectWait } from '../../src/project-turn.ts'
import { runInProjectScope } from '../../src/scope.ts'
import type { ProjectScope } from '../../src/scope.ts'
import type { ScratchDatabase } from '../../src/testing/scratch.ts'
import type { Kysely } from 'kysely'
import {
  accountClose,
  accountReopen,
  addProjectMember,
  demoDelete,
  demoOpen,
  demoReady,
  newDemo,
  projectCreate,
  projectDelete,
  projectRestore,
} from './accounts.ts'
import type { User } from './accounts.ts'
import {
  install,
  installLock,
  installRoles,
  setDefinition,
  uninstallRoles,
  writeInstallRows,
  writeRecord,
  writeRevert,
} from './install.ts'
import type { InstallRows } from './install.ts'
import {
  invitationAccept,
  invitationCreate,
  invitationRevoke,
  registered,
  sent,
} from './invitations.ts'
import type { Sent } from './invitations.ts'
import { importPartyOpen, newImportRun } from './import-parties.ts'
import { addSecondOwner, backendPid, newFirm, ownerAdd, ownerRemove } from './membership.ts'
import type { Firm } from './membership.ts'
import {
  memberDeactivate,
  memberId,
  memberSet,
  personRemove,
  projectJoin,
  sibling,
} from './people-members.ts'
import { ROLES, memberOf, newParty, partyAdd, partyUpdate } from './people.ts'
import {
  activate,
  currentRoles,
  definitionLock,
  without,
  writeChange,
  writeUndo,
} from './role-change.ts'
import { lockRecords } from './records.ts'
import { insertRow } from './seed.ts'
import {
  newTemplate,
  templateRemove,
  templateRename,
  templateSave,
  templateSetDefinition,
} from './templates.ts'
import { ACTING_ROLES, SUBMITTED_AT, freshStep } from './steps.ts'
import { activateTable, withTable, writeColumn } from './table-change.ts'

/** One installed project in which every path below succeeds. */
export interface LockScene {
  readonly at: Firm
  readonly rows: InstallRows
  readonly party: string
  /** An upload of `at.boss` that is being written: there before, as its row holds the project. */
  readonly run: string
  readonly manager: User
  readonly person: User
  readonly member: string
  /** Owns the account and is in no project. */
  readonly secondOwner: User
  readonly guest: User
  readonly toAccept: Sent
  readonly toRevoke: Sent
  /** The demo project of the account, installed; `at` is an ordinary one. */
  readonly demo: string
  /** A template of the account, saved from `at`. */
  readonly template: string
}

export async function lockScene(app: pg.ClientBase, owner: pg.ClientBase): Promise<LockScene> {
  const at = await newFirm(app)
  const rows = await install(app, at.boss, at, withTable(ROLES))
  const party = await newParty(app, at, 'client')
  const person = await memberOf(app, owner, at, { roles: ['viewer'], partyId: party })
  const toAccept = await sent(owner, at, { partyId: party })
  const demo = await newDemo(app, at.boss, at.accountId)
  await install(app, at.boss, { ...at, projectId: demo }, withTable(ROLES))
  return {
    demo,
    template: await newTemplate(app, owner, at.boss, at.projectId, 'Kilitli Şablon'),
    at,
    rows,
    party,
    run: await newImportRun(owner, at, at.boss.id),
    person,
    member: await memberId(owner, at.projectId, person),
    manager: await memberOf(app, owner, at, { roles: ['lead'] }),
    secondOwner: await addSecondOwner(app, owner, at.accountId),
    guest: await registered(app, toAccept.email),
    toAccept,
    toRevoke: await sent(owner, at, { partyId: party }),
  }
}

/**
 * The same person and manager in a second project of the account. Taking the person out of the
 * account then locks both projects.
 */
export async function inSecondProject(
  app: pg.ClientBase,
  owner: pg.ClientBase,
  s: LockScene,
): Promise<LockScene> {
  const at = await sibling(app, s.at)
  const party = await newParty(app, at, 'client')
  await addProjectMember(owner, at.projectId, s.person.id, ['viewer'])
  await addProjectMember(owner, at.projectId, s.manager.id, ['lead'])
  const run = await newImportRun(owner, at, at.boss.id)
  return { ...s, at, party, run, member: await memberId(owner, at.projectId, s.person) }
}

/** The same people in the demo project of the account. */
export async function inDemoProject(
  app: pg.ClientBase,
  owner: pg.ClientBase,
  s: LockScene,
): Promise<LockScene> {
  const at = { ...s.at, projectId: s.demo }
  const party = await newParty(app, at, 'client')
  await addProjectMember(owner, at.projectId, s.person.id, ['viewer'])
  await addProjectMember(owner, at.projectId, s.manager.id, ['lead'])
  const run = await newImportRun(owner, at, at.boss.id)
  return { ...s, at, party, run, member: await memberId(owner, at.projectId, s.person) }
}

/** The strongest lock another connection would meet on a row. */
export type RowLock = 'none' | 'key share' | 'share' | 'no key update' | 'update'

/** How a path has the turn of a project, its advisory lock (decision 0018 §1). */
export type Turn = 'none' | 'shared' | 'exclusive'

export interface LockPath {
  /**
   * The scope the route opens: `record` locks the project FOR SHARE (a route that writes records),
   * `write` locks nothing itself, `none` is a call that belongs to no project route.
   */
  readonly scope: 'record' | 'write' | 'none'
  /** The functions of the application role that lock in this path. */
  readonly functions: readonly string[]
  readonly act: (client: pg.ClientBase, s: LockScene, scope: ProjectScope | null) => Promise<string>
  readonly outcome: string
  /** What is held on the account and the project row once the work is done. */
  readonly account: RowLock
  readonly project: RowLock
  /** Taken before the project row by every path that locks it, or a change could wait for ever. */
  readonly turn: Turn
  /** On the second project of the account the person is in (inSecondProject), with its turn. */
  readonly secondProject?: RowLock
  /** On the demo project of the account, with its turn. */
  readonly demoProject?: RowLock
}

const people = (name: string, outcome: string, act: LockPath['act']): LockPath => ({
  scope: 'write',
  functions: [name],
  act,
  outcome,
  account: 'share',
  project: 'no key update',
  turn: 'exclusive',
})

const onAccount = (name: string, outcome: string, act: LockPath['act']): LockPath => ({
  scope: 'none',
  functions: [name],
  act,
  outcome,
  account: 'no key update',
  project: 'none',
  turn: 'none',
})

const onDemo = (name: string, outcome: string, act: LockPath['act']): LockPath => ({
  ...onAccount(name, outcome, act),
  demoProject: 'no key update',
})

export const LOCK_PATHS: Readonly<Record<string, LockPath>> = {
  'a record is written': {
    scope: 'record',
    functions: ['app_lock_records'],
    act: async (c, { at }, scope) => {
      const definition = scope?.locked?.definitionVersionId
      if (typeof definition !== 'string') return 'no definition under the lock'
      await insertRow(c, 'operation', {
        account_id: at.accountId,
        project_id: at.projectId,
        kind: 'edit',
        actor_id: at.boss.id,
        created_by: at.boss.id,
      })
      const record = await writeRecord(c, at.boss, at, definition)
      // The locks of the records come after the project's and ask for nothing above them.
      if ((await lockRecords(c, [[record, 'update']], true)) !== 1) return 'not locked'
      return 'written'
    },
    outcome: 'written',
    account: 'none',
    project: 'share',
    turn: 'shared',
  },
  // As phase 2 will write it: the record is locked first (decision 0014 §11), then a point and a
  // step are approved for the party. The triggers of 0019 ask for both locks again.
  'an approval is written': {
    scope: 'record',
    functions: [],
    act: async (c, { at, party }, scope) => {
      const definition = scope?.locked?.definitionVersionId
      if (typeof definition !== 'string') return 'no definition under the lock'
      const base = {
        account_id: at.accountId,
        project_id: at.projectId,
        created_by: at.boss.id,
      }
      await insertRow(c, 'operation', { ...base, kind: 'edit', actor_id: at.boss.id })
      const recordId = await writeRecord(c, at.boss, at, definition)
      await c.query('select 1 from record where id = $1 for no key update', [recordId])
      const stepId = randomUUID()
      await insertRow(c, 'step_instance', {
        ...base,
        id: stepId,
        record_id: recordId,
        workflow: 'sample_workflow',
        step: freshStep(),
        status: 'submitted',
        submitted_by: at.boss.id,
        submitted_at: SUBMITTED_AT,
      })
      await insertRow(c, 'step_point', {
        ...base,
        id: randomUUID(),
        step_instance_id: stepId,
        party_id: party,
        point_type: 'hold',
        status: 'approved',
        acted_by: at.boss.id,
        acted_at: new Date(),
        acted_role_keys: ACTING_ROLES,
      })
      const approved = await c.query<{ kind: string }>(
        `update step_instance
            set status = 'approved', decided_by = $2, decided_at = now(),
                decided_role_keys = $3, decided_party_id = $4
          where id = $1 returning decided_party_kind as kind`,
        [stepId, at.boss.id, ACTING_ROLES, party],
      )
      return `approved for ${approved.rows[0]?.kind ?? 'nobody'}`
    },
    outcome: 'approved for client',
    account: 'none',
    project: 'share',
    turn: 'shared',
  },
  'a party is added': people('app_party_add', 'created', (c, { at }) =>
    partyAdd(c, at.boss.token, at.projectId, { name: `Taraf ${randomUUID()}` }),
  ),
  'a party is opened for an upload': people(
    'app_import_party_open',
    'created',
    async (c, { at, run }) => {
      const name = `Taraf ${randomUUID()}`
      return (await importPartyOpen(c, at.boss.token, at.projectId, run, { name })).outcome
    },
  ),
  // Which party is closed is tested in party-close.test.ts: here that neither asks for the project alone.
  'the parties of an undone upload are closed': {
    scope: 'record',
    functions: ['app_parties_hold', 'app_import_parties_close'],
    act: async (c, { at, party }) => {
      const run = await newImportRun(c, at, at.boss.id)
      await c.query(`update import_run set status = 'undone' where id = $1`, [run])
      await c.query('select app_parties_hold($1)', [[party]])
      const r = await c.query<{ left: number }>(
        'select app_import_parties_close($1, $2) as "left"',
        [run, at.boss.id],
      )
      return `${String(r.rows[0]?.left)} left`
    },
    outcome: '0 left',
    account: 'none',
    project: 'share',
    turn: 'shared',
  },
  // Which party is opened is tested in party-close.test.ts.
  'the parties of records that came back are opened': {
    scope: 'record',
    functions: ['app_parties_reopen'],
    act: async (c, { at }) => {
      const id = randomUUID()
      await c.query(
        `insert into operation (id, account_id, project_id, kind, actor_id, created_by)
         values ($1, $2, $3, 'edit', $4, $4)`,
        [id, at.accountId, at.projectId, at.boss.id],
      )
      await c.query(`select app_parties_reopen($1, '{}', $2)`, [id, at.boss.id])
      return 'asked'
    },
    outcome: 'asked',
    account: 'none',
    project: 'share',
    turn: 'shared',
  },
  'a party is changed': people('app_party_update', 'updated', (c, { at, party }) =>
    partyUpdate(c, at.boss.token, at.projectId, {
      id: party,
      name: `Taraf ${randomUUID()}`,
      kind: 'client',
    }),
  ),
  'a member is changed': people('app_project_member_set', 'updated', (c, s) =>
    memberSet(c, s.manager.token, s.at.projectId, s.member, ['client_qc'], s.party),
  ),
  'a member is taken out': people('app_project_member_deactivate', 'deactivated', (c, s) =>
    memberDeactivate(c, s.manager.token, s.at.projectId, s.member),
  ),
  'an owner joins': people('app_project_join', 'joined', (c, s) =>
    projectJoin(c, s.secondOwner.token, s.at.projectId, ['viewer']),
  ),
  'an invitation is opened': people('app_invitation_create', 'created', (c, s) =>
    invitationCreate(c, s.manager.token, s.at.projectId, { partyId: s.party }).then(
      (r) => r.outcome,
    ),
  ),
  'an invitation is withdrawn': people('app_invitation_revoke', 'revoked', (c, s) =>
    invitationRevoke(c, s.manager.token, s.at.projectId, s.toRevoke.id),
  ),
  'packages are installed': {
    scope: 'write',
    functions: [
      'app_project_install_lock',
      'app_install_set_definition',
      'app_project_install_roles',
    ],
    act: async (c, { at }) => {
      const lock = await installLock(c, at.boss.token, at.projectId)
      if (lock.outcome !== 'locked') return lock.outcome
      const { patchId } = await writeInstallRows(c, at.boss, at, { roles: ROLES })
      const outcome = await setDefinition(c, at.boss.token, at.projectId, patchId)
      await installRoles(c, at.boss.token, at.projectId, patchId)
      return outcome
    },
    // The project has a definition; the locks are the same as those of an installation that goes
    // through, which updates the project's row under the lock it has.
    outcome: 'invalid_install',
    account: 'share',
    project: 'no key update',
    turn: 'exclusive',
  },
  'an installation is undone': {
    scope: 'write',
    functions: [
      'app_project_install_lock',
      'app_install_set_definition',
      'app_project_uninstall_roles',
    ],
    act: async (c, { at, rows }) => {
      const lock = await installLock(c, at.boss.token, at.projectId)
      if (lock.outcome !== 'locked') return lock.outcome
      const revertId = await writeRevert(c, at.boss, at, rows)
      return (await uninstallRoles(c, at.boss.token, at.projectId, revertId)).outcome
    },
    // The project has members; the locks are the same as those of an undo that goes through.
    outcome: 'in_use',
    account: 'share',
    project: 'no key update',
    turn: 'exclusive',
  },
  // The role of the person and of both invitations goes away, so all three are written.
  'a role is taken away': {
    scope: 'write',
    functions: ['app_definition_lock', 'app_definition_activate'],
    act: async (c, { at }) => {
      const lock = await definitionLock(c, at.boss.token, at.projectId)
      if (lock.outcome !== 'locked') return lock.outcome
      const roles = without(await currentRoles(c, at.projectId), 'viewer')
      const { patchId } = await writeChange(c, at.boss, at, roles)
      const done = await activate(c, at.boss.token, at.projectId, patchId, 'client_qc')
      return [done.outcome, done.moved, done.revoked].join(' ')
    },
    outcome: 'activated 1 2',
    account: 'share',
    project: 'no key update',
    turn: 'exclusive',
  },
  'a change of roles is taken back': {
    scope: 'write',
    functions: ['app_definition_lock', 'app_definition_activate'],
    act: async (c, { at }) => {
      const lock = await definitionLock(c, at.boss.token, at.projectId)
      if (lock.outcome !== 'locked') return lock.outcome
      const roles = { ...(await currentRoles(c, at.projectId)), fresh: ROLES.viewer }
      const change = await writeChange(c, at.boss, at, roles)
      const first = await activate(c, at.boss.token, at.projectId, change.patchId)
      const undo = await writeUndo(c, at.boss, at, change)
      const second = await activate(c, at.boss.token, at.projectId, undo.patchId)
      return [first.outcome, second.outcome].join(' ')
    },
    outcome: 'activated activated',
    account: 'share',
    project: 'no key update',
    turn: 'exclusive',
  },
  'a column is added to a table': {
    scope: 'write',
    functions: ['app_definition_lock', 'app_definition_activate_table'],
    act: async (c, { at }) => {
      const lock = await definitionLock(c, at.boss.token, at.projectId)
      if (lock.outcome !== 'locked') return lock.outcome
      const { patchId } = await writeColumn(c, at.boss, at)
      return activateTable(c, at.boss.token, at.projectId, patchId)
    },
    outcome: 'activated',
    account: 'share',
    project: 'no key update',
    turn: 'exclusive',
  },
  'a column is taken back': {
    scope: 'write',
    functions: ['app_definition_lock', 'app_definition_activate_table'],
    act: async (c, { at }) => {
      const lock = await definitionLock(c, at.boss.token, at.projectId)
      if (lock.outcome !== 'locked') return lock.outcome
      const change = await writeColumn(c, at.boss, at)
      const first = await activateTable(c, at.boss.token, at.projectId, change.patchId)
      const undo = await writeUndo(c, at.boss, at, change, { aboutTable: true })
      const second = await activateTable(c, at.boss.token, at.projectId, undo.patchId)
      return [first, second].join(' ')
    },
    outcome: 'activated activated',
    account: 'share',
    project: 'no key update',
    turn: 'exclusive',
  },
  'an invitation is accepted': {
    scope: 'none',
    functions: ['app_invitation_accept'],
    act: (c, s) => invitationAccept(c, s.guest.token, s.toAccept.h1).then((r) => r.outcome),
    outcome: 'accepted',
    account: 'share',
    project: 'no key update',
    turn: 'exclusive',
  },
  'a person is taken out of the account': {
    ...onAccount('app_account_person_remove', 'removed', (c, s) =>
      personRemove(c, s.at.boss.token, s.at.accountId, s.person.id).then((r) => r.outcome),
    ),
    project: 'no key update',
    turn: 'exclusive',
    secondProject: 'no key update',
  },
  'an owner is added': onAccount('app_account_owner_add', 'added', (c, s) =>
    ownerAdd(c, s.at.boss.token, s.at.accountId, s.person.id).then((r) => r.outcome),
  ),
  'an owner is removed': onAccount('app_account_owner_remove', 'removed', (c, s) =>
    ownerRemove(c, s.at.boss.token, s.at.accountId, s.secondOwner.id).then((r) => r.outcome),
  ),
  // The projects of the scene are left: refused under the lock, which is the whole of what it holds.
  'the account is closed': onAccount('app_account_close', 'projects_left', (c, s) =>
    accountClose(c, s.at.boss.token, s.at.accountId).then((r) => r.outcome),
  ),
  // Open already: answered under both of its locks, the creator's row and the account.
  'the account is opened again': onAccount('app_account_reopen', 'reopened', (c, s) =>
    accountReopen(c, s.at.boss.token, s.at.accountId).then((r) => r.outcome),
  ),
  'a project is opened': onAccount('app_project_create', 'created', (c, s) =>
    projectCreate(c, s.at.boss.token, s.at.accountId).then((r) => r.outcome),
  ),
  'a project is deleted': {
    ...onAccount('app_project_delete', 'deleted', (c, { at }) =>
      projectDelete(c, at.boss.token, at.accountId, at.projectId).then((r) => r.outcome),
    ),
    project: 'no key update',
    turn: 'exclusive',
  },
  // Deleted first in the same transaction: every path needs the project of the scene open.
  'a deleted project is opened again': {
    ...onAccount('app_project_restore', 'deleted restored', async (c, { at }) => {
      const deleted = await projectDelete(c, at.boss.token, at.accountId, at.projectId)
      const restored = await projectRestore(c, at.boss.token, at.accountId, at.projectId)
      return `${deleted.outcome} ${restored.outcome}`
    }),
    project: 'no key update',
    turn: 'exclusive',
  },
  'a project is started with a template': {
    scope: 'write',
    functions: [
      'app_project_install_lock',
      'app_template_set_definition',
      'app_project_install_roles',
    ],
    act: async (c, { at, template }) => {
      const { token } = at.boss
      const lock = await installLock(c, token, at.projectId)
      if (lock.outcome !== 'locked') return lock.outcome
      const document = { roles: ROLES }
      const { patchId } = await writeInstallRows(c, at.boss, at, document, null, 'template')
      const outcome = await templateSetDefinition(c, token, at.projectId, patchId, template)
      await installRoles(c, token, at.projectId, patchId)
      return outcome
    },
    // As for packages above: the project has a definition.
    outcome: 'invalid_install',
    account: 'share',
    project: 'no key update',
    turn: 'exclusive',
  },
  // The account row only: whoever changes a role or a membership holds it as well (decision 0033 §3).
  // A version nobody has is refused under the lock, so a walk leaves no row behind.
  'a template is saved': onAccount('app_template_save', 'state_changed', (c, { at }) =>
    templateSave(c, at.boss.token, at.projectId).then((r) => r.outcome),
  ),
  'a template gets another name': onAccount('app_template_rename', 'renamed', (c, s) =>
    templateRename(c, s.at.boss.token, s.at.accountId, s.template).then((r) => r.outcome),
  ),
  'a template is removed': onAccount('app_template_remove', 'removed', (c, s) =>
    templateRemove(c, s.at.boss.token, s.at.accountId, s.template).then((r) => r.outcome),
  ),
  'the demo project is started over': onDemo(
    'app_demo_project_open',
    'created',
    (c, { at, demo }) =>
      demoOpen(c, at.boss.token, at.accountId, { old: demo }).then((r) => r.outcome),
  ),
  'the demo project is ready': onDemo('app_demo_project_ready', 'ready', (c, { at, demo }) =>
    demoReady(c, at.boss.token, at.accountId, demo),
  ),
  'the demo project is deleted': onDemo('app_demo_project_delete', 'deleted', (c, { at, demo }) =>
    demoDelete(c, at.boss.token, at.accountId, demo).then((r) => r.outcome),
  ),
}

/** One connection of the application role and the Kysely instance whose scopes run on it. */
export interface Lane {
  readonly kysely: Kysely<Database>
  readonly client: pg.ClientBase
  readonly pid: number
  readonly end: () => Promise<void>
}

export async function openLane(db: ScratchDatabase): Promise<Lane> {
  // One connection that is never given up: what a scope runs on is `client`.
  const pool = new pg.Pool({ ...db.appConfig, max: 1, idleTimeoutMillis: 0 })
  const client = await pool.connect()
  const pid = await backendPid(client)
  client.release()
  return { kysely: createKysely(pool), client, pid, end: () => pool.end() }
}

/** Ends a walk without keeping what it wrote, so that one scene serves every walk. */
class Undo extends Error {
  readonly outcome: string
  constructor(outcome: string) {
    super('undone')
    this.outcome = outcome
  }
}

/** A place where a transaction stands until the test lets it go on. */
export interface Gate {
  readonly opened: Promise<void>
  readonly open: () => void
}

export function gate(): Gate {
  let open: () => void = () => undefined
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return {
    opened,
    open: () => {
      open()
    },
  }
}

export interface Pauses {
  /** Awaited inside the scope, before the work. */
  readonly beforeAct: () => Promise<void>
  /** Awaited after the work, with everything still locked. */
  readonly beforeEnd: () => Promise<void>
}

/** Walks the path in one transaction, undone at its end; its outcome, or the SQLSTATE. */
export async function walk(
  lane: Lane,
  path: LockPath,
  s: LockScene,
  pauses: Pauses,
  wait: Partial<ProjectWait> = {},
): Promise<string> {
  const body = async (scope: ProjectScope | null): Promise<never> => {
    await pauses.beforeAct()
    const outcome = await path.act(lane.client, s, scope)
    await pauses.beforeEnd()
    throw new Undo(outcome)
  }
  const { token, id } = s.at.boss
  const request = {
    tokenHash: token,
    userId: id,
    projectId: s.at.projectId,
    mode: 'write',
  } as const
  try {
    if (path.scope === 'none') {
      await lane.kysely.transaction().execute(() => body(null))
    } else {
      await runInProjectScope(
        lane.kysely,
        path.scope === 'record' ? { ...request, projectLock: 'share' } : request,
        (_tx, scope) => body(scope),
        wait,
      )
    }
    return 'no access'
  } catch (error) {
    if (error instanceof Undo) return error.outcome
    const { code } = error as { code?: unknown }
    if (typeof code === 'string') return code
    throw error
  }
}
