// Deleting a project and opening it again (decision 0026 §2, §3): who may, what the written name is
// compared with, what comes back, the caps, the code, and who is told. What every other function
// answers in a deleted project is in project-deleted-paths.test.ts, two of them at the same moment in
// project-delete-races.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  PROJECTS_PER_ACCOUNT,
  READ_COMMITTED_REQUIRED,
  addAccountMember,
  addProjectMember,
  deletedAgo,
  myAccounts,
  myDeletedProjects,
  myProjectIds,
  newProject,
  newUserWithSession,
  projectCreate,
  projectDelete,
  projectRestore,
  projectRow,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { Deletion, ProjectResult, Restoration, User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf } from './helpers/auth.ts'
import { addSecondOwner, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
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

const NAME = 'Örnek Proje'
/** 30 days of 24 hours. */
const KEPT_MS = 720 * 3_600_000

const remove = (at: Firm, by: User = at.boss, name: string | null = NAME): Promise<Deletion> =>
  projectDelete(app, by.token, at.accountId, at.projectId, name)
const reopen = (at: Firm, by: User = at.boss): Promise<Restoration> =>
  projectRestore(app, by.token, at.accountId, at.projectId)

interface Row {
  readonly deleted_at: Date | null
  readonly deleted_by: string | null
  readonly code: string | null
  readonly status: string
}
async function stored(projectId: string): Promise<Row> {
  const r = await owner.query<Row>(
    'select deleted_at, deleted_by, code, status from project where id = $1',
    [projectId],
  )
  const row = r.rows[0]
  if (row === undefined) throw new Error('no such project')
  return row
}

/** A firm and one more project of it with this code or name. */
async function withProject(a: { code?: string; name?: string }): Promise<Firm> {
  const at = await newFirm(app)
  return { ...at, projectId: await newProject(app, at.boss, at.accountId, a) }
}

describe('who may delete', () => {
  it('an owner; the project leaves every list and is told about for 720 hours', async () => {
    const at = await newFirm(app)
    const member = await newUserWithSession(app)
    await addProjectMember(owner, at.projectId, member.id)

    const { outcome, restore_until: until } = await remove(at)
    expect(outcome).toBe('deleted')
    const { deleted_at, deleted_by } = await stored(at.projectId)
    expect(deleted_by).toBe(at.boss.id)
    expect((until?.getTime() ?? 0) - (deleted_at?.getTime() ?? 0)).toBe(KEPT_MS)
    expect(await myProjectIds(app, at.boss.token)).toEqual([])
    expect(await myProjectIds(app, member.token)).toEqual([])
    expect((await myAccounts(app, at.boss.token)).map((a) => a.account_id)).toEqual([at.accountId])
    expect(await myAccounts(app, member.token)).toEqual([])
  })

  it('nobody else, and nothing is written', async () => {
    const at = await newFirm(app)
    const [member, manager, stranger] = [
      await newUserWithSession(app),
      await newUserWithSession(app),
      await newUserWithSession(app),
    ]
    await addProjectMember(owner, at.projectId, member.id)
    await addAccountMember(owner, at.accountId, manager.id, 'project_manager')
    const former = await addSecondOwner(app, owner, at.accountId)
    await owner.query(
      `update account_member set active = false, ended_at = now(), ended_by = $2 where user_id = $1`,
      [former.id, at.boss.id],
    )
    expect((await remove(at, member)).outcome).toBe('not_found')
    expect((await remove(at, stranger)).outcome).toBe('not_found')
    expect((await remove(at, former)).outcome).toBe('not_found')
    expect((await remove(at, manager)).outcome).toBe('forbidden')
    const nobody = await projectDelete(app, Buffer.alloc(32, 3), at.accountId, at.projectId, NAME)
    expect(nobody).toEqual({ outcome: 'not_authenticated', restore_until: null, changed: null })
    expect(await stored(at.projectId)).toMatchObject({ deleted_at: null, deleted_by: null })

    expect((await remove(at)).outcome).toBe('deleted')
    for (const user of [member, stranger, former]) {
      expect((await reopen(at, user)).outcome).toBe('not_found')
    }
    expect((await reopen(at, manager)).outcome).toBe('forbidden')
    expect((await stored(at.projectId)).deleted_by).toBe(at.boss.id)
  })

  it('not through another account of the caller, nor in an account that is not active', async () => {
    const [mine, other] = [await newFirm(app), await newFirm(app)]
    const through = await projectDelete(app, mine.boss.token, mine.accountId, other.projectId, NAME)
    expect(through.outcome).toBe('not_found')
    const absent = await projectDelete(app, mine.boss.token, mine.accountId, randomUUID(), NAME)
    expect(absent).toEqual(through)

    await setAccountStatus(owner, mine.accountId, 'suspended')
    expect((await remove(mine)).outcome).toBe('account_inactive')
    await deletedAgo(owner, mine.projectId, '1 hour')
    expect((await reopen(mine)).outcome).toBe('account_inactive')
  })

  it('asked again: the same answer, and who deleted it stays', async () => {
    const at = await newFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    const first = await remove(at)
    expect(first.changed).toBe(true)
    const before = await stored(at.projectId)
    expect(await remove(at, second)).toEqual({ ...first, changed: false })
    expect(await stored(at.projectId)).toEqual(before)
  })
})

describe('the written name', () => {
  it.each([
    ['another name', NAME, 'Başka Proje'],
    ['other letters', NAME, 'örnek proje'],
    ['a part of it', NAME, 'Örnek'],
    ['nothing', NAME, ''],
    ['no space where one is read', 'Kuzey  Sahası', 'KuzeySahası'],
  ])('%s: name_mismatch, and nothing is written', async (_why, name, written) => {
    const at = await withProject({ name })
    expect(await remove(at, at.boss, written)).toEqual({
      outcome: 'name_mismatch',
      restore_until: null,
      changed: null,
    })
    expect((await stored(at.projectId)).deleted_at).toBeNull()
  })

  it.each([
    ['spaces around it', NAME, `  ${NAME}\u00A0`],
    ['two spaces, read as one', 'Kuzey  Sahası', 'Kuzey Sahası'],
    ['a no-break space from a spreadsheet', 'Kuzey\u00A0\u2009Sahası', 'Kuzey Sahası'],
    ['letters pasted in two parts', 'Şığ İşi', 'Şığ İşi'.normalize('NFD')],
    ['and stored so', 'Şığ İşi'.normalize('NFD'), 'Şığ İşi'],
  ])('%s: accepted', async (_why, name, written) => {
    const at = await withProject({ name })
    expect((await remove(at, at.boss, written)).outcome).toBe('deleted')
  })
})

it('the name is compared under the lock of the row, also when it does not match', async () => {
  const at = await newFirm(app)
  await app.query('begin')
  try {
    expect((await remove(at, at.boss, 'Başka Proje')).outcome).toBe('name_mismatch')
    const rename = 'select 1 from project where id = $1 for no key update nowait'
    expect(await codeOf(owner, rename, [at.projectId])).toBe('55P03')
  } finally {
    await app.query('rollback')
  }
})

describe('opening again', () => {
  it('any owner; the row is as it was, archived included', async () => {
    const at = await withProject({ code: 'GA-1' })
    await setProjectStatus(owner, at.projectId, 'archived')
    const second = await addSecondOwner(app, owner, at.accountId)
    const before = await stored(at.projectId)
    await remove(at)
    expect(await reopen(at, second)).toEqual({
      outcome: 'restored',
      code_dropped: false,
      changed: true,
    })
    expect(await stored(at.projectId)).toEqual(before)
    expect(before).toMatchObject({ code: 'GA-1', status: 'archived' })
    // Once more: nothing to do.
    expect(await reopen(at)).toEqual({ outcome: 'restored', code_dropped: false, changed: false })
  })

  it('until 720 hours have passed, not at that moment', async () => {
    const at = await newFirm(app)
    await deletedAgo(owner, at.projectId, '720 hours')
    expect(await reopen(at)).toEqual({ outcome: 'expired', code_dropped: null, changed: null })
    expect(await myDeletedProjects(app, at.boss.token)).toEqual([])
    await deletedAgo(owner, at.projectId, '719 hours 59 minutes')
    expect(await myDeletedProjects(app, at.boss.token)).toHaveLength(1)
    expect((await reopen(at)).outcome).toBe('restored')
  })

  it('a code given to another project meanwhile stays there', async () => {
    const at = await withProject({ code: 'KD-1' })
    await remove(at)
    const next = await newProject(app, at.boss, at.accountId, { code: 'KD-1' })
    expect(await reopen(at)).toEqual({ outcome: 'restored', code_dropped: true, changed: true })
    expect((await stored(at.projectId)).code).toBeNull()
    expect((await stored(next)).code).toBe('KD-1')
  })

  it('the same code of two deleted projects: the first one back has it', async () => {
    const at = await withProject({ code: 'KD-2' })
    await remove(at)
    const next = {
      ...at,
      projectId: await newProject(app, at.boss, at.accountId, { code: 'KD-2' }),
    }
    await remove(next)
    expect(await reopen(at)).toEqual({ outcome: 'restored', code_dropped: false, changed: true })
    expect(await reopen(next)).toEqual({ outcome: 'restored', code_dropped: true, changed: true })
  })
})

describe('the caps', () => {
  it('a deleted project counts in none: ten, one deleted, a new one; then no room to open it', async () => {
    const at = await newFirm(app)
    for (let i = 1; i < PROJECTS_PER_ACCOUNT; i += 1) {
      await projectRow(owner, at.boss.id, at.accountId)
    }
    const create = (): Promise<ProjectResult> => projectCreate(app, at.boss.token, at.accountId)
    expect((await create()).outcome).toBe('limit_reached')
    await remove(at)
    const next = await create()
    expect(next.outcome).toBe('created')
    expect((await create()).outcome).toBe('limit_reached')
    expect(await reopen(at)).toEqual({
      outcome: 'limit_reached',
      code_dropped: null,
      changed: null,
    })
    expect((await stored(at.projectId)).deleted_by).toBe(at.boss.id)
    await projectDelete(app, at.boss.token, at.accountId, next.project_id, NAME)
    expect((await reopen(at)).outcome).toBe('restored')
  })

  /** An account with this many projects deleted so long ago, the oldest first. */
  async function withDeleted(...ago: readonly string[]): Promise<Firm> {
    const at = await newFirm(app)
    for (const one of ago) {
      await deletedAgo(owner, await projectRow(owner, at.boss.id, at.accountId), one)
    }
    return at
  }
  const create = (at: Firm): Promise<ProjectResult> =>
    projectCreate(app, at.boss.token, at.accountId)
  const times = (n: number, ago: string): readonly string[] => Array.from({ length: n }, () => ago)

  it('twenty that can still be opened: trash_full with the time until the oldest one goes', async () => {
    const at = await withDeleted('719 hours', ...times(18, '10 hours'))
    expect((await create(at)).outcome).toBe('created')
    await remove(at)
    const refused = await create(at)
    expect(refused).toMatchObject({ outcome: 'trash_full', project_id: null })
    expect(refused.retry_after_seconds).toBeGreaterThan(3_590)
    expect(refused.retry_after_seconds).toBeLessThanOrEqual(3_600)
    // Deleting is never refused, and opening one again makes room.
    const { rows } = await owner.query<{ id: string }>(
      'select id from project where account_id = $1 and deleted_at is null',
      [at.accountId],
    )
    const open = { ...at, projectId: rows[0]?.id ?? '' }
    expect((await remove(open)).outcome).toBe('deleted')
    expect((await create(at)).retry_after_seconds).toBeGreaterThan(700 * 3_600)
    for (const one of [at, open]) expect((await reopen(one)).outcome).toBe('restored')
    expect((await create(at)).outcome).toBe('created')
  })

  it('one past its time is not counted, whether or not its rows are gone', async () => {
    const at = await withDeleted(...times(25, '721 hours'), ...times(19, '1 hour'))
    expect((await create(at)).outcome).toBe('created')
  })

  it('whoever may hold more than twenty may also have more than twenty deleted', async () => {
    const at = await withDeleted(...times(29, '1 hour'))
    await owner.query('update app_user set project_cap = 30 where id = $1', [at.boss.id])
    expect((await create(at)).outcome).toBe('created')
    await remove(at)
    expect((await create(at)).outcome).toBe('trash_full')
  })

  it('creating again with the id of a deleted project is a conflict, not a replay', async () => {
    const at = await newFirm(app)
    await remove(at)
    const again = await projectCreate(app, at.boss.token, at.accountId, { id: at.projectId })
    expect(again).toMatchObject({ outcome: 'conflict', project_id: null, name: null })
  })
})

describe('who is told', () => {
  it('the owners, who can open it, and the active members, who cannot; nobody else', async () => {
    const at = await withProject({ code: 'BN-1', name: 'Bildirim Sahası' })
    const second = await addSecondOwner(app, owner, at.accountId)
    const [member, left, stranger, manager] = [
      await newUserWithSession(app),
      await newUserWithSession(app),
      await newUserWithSession(app),
      await newUserWithSession(app),
    ]
    for (const user of [member, left, second]) await addProjectMember(owner, at.projectId, user.id)
    await setProjectMemberActive(owner, at.projectId, left.id, false)
    await addAccountMember(owner, at.accountId, manager.id, 'project_manager')
    expect(await myDeletedProjects(app, at.boss.token)).toEqual([])
    const { restore_until } = await remove(at, at.boss, 'Bildirim Sahası')

    const { rows } = await owner.query<{ name: string }>('select name from account where id = $1', [
      at.accountId,
    ])
    const told = {
      project_id: at.projectId,
      account_id: at.accountId,
      account_name: rows[0]?.name,
      name: 'Bildirim Sahası',
      code: 'BN-1',
      timezone: 'Europe/Istanbul',
      restore_until,
    }
    for (const user of [at.boss, second]) {
      expect(await myDeletedProjects(app, user.token)).toEqual([{ ...told, can_restore: true }])
    }
    expect(await myDeletedProjects(app, member.token)).toEqual([{ ...told, can_restore: false }])
    for (const user of [left, stranger, manager]) {
      expect(await myDeletedProjects(app, user.token)).toEqual([])
    }
    expect(await myDeletedProjects(app, Buffer.alloc(32, 5))).toEqual([])
  })

  it('in a closed account too, where nobody can open it; not in a suspended one', async () => {
    const at = await newFirm(app)
    const member = await newUserWithSession(app)
    await addProjectMember(owner, at.projectId, member.id)
    await remove(at)
    const toldTo = async ({ token }: User): Promise<readonly boolean[]> =>
      (await myDeletedProjects(app, token)).map((p) => p.can_restore)
    const told = async (): Promise<readonly (readonly boolean[])[]> => [
      await toldTo(at.boss),
      await toldTo(member),
    ]
    expect(await told()).toEqual([[true], [false]])
    await setAccountStatus(owner, at.accountId, 'closed')
    expect(await told()).toEqual([[false], [false]])
    await setAccountStatus(owner, at.accountId, 'suspended')
    expect(await told()).toEqual([[], []])
  })

  it('the one that goes first comes first', async () => {
    const at = await newFirm(app)
    const other = await newProject(app, at.boss, at.accountId)
    await deletedAgo(owner, at.projectId, '1 hour')
    await deletedAgo(owner, other, '9 hours')
    const list = await myDeletedProjects(app, at.boss.token)
    expect(list.map((p) => p.project_id)).toEqual([other, at.projectId])
  })
})

describe('the row and the calls', () => {
  it('when and by whom go together', async () => {
    const at = await newFirm(app)
    const half = 'update project set deleted_at = now() where id = $1'
    expect(await codeOf(owner, half, [at.projectId])).toBe('23514')
  })

  it('the application can write neither column', async () => {
    const at = await newFirm(app)
    for (const change of ['deleted_at = now()', 'deleted_by = null']) {
      expect(await codeOf(app, `update project set ${change} where id = $1`, [at.projectId])).toBe(
        '42501',
      )
    }
  })

  it('missing arguments raise QK010, and a higher isolation level QK012', async () => {
    const at = await newFirm(app)
    const del = 'select * from app_project_delete($1, $2, $3, $4)'
    const back = 'select * from app_project_restore($1, $2, $3)'
    const { token } = at.boss
    for (const args of [
      [null, at.accountId, at.projectId, NAME],
      [token, null, at.projectId, NAME],
      [token, at.accountId, null, NAME],
      [token, at.accountId, at.projectId, null],
    ]) {
      expect(await codeOf(app, del, args)).toBe(INVALID_ARGUMENT)
    }
    for (const args of [
      [null, at.accountId, at.projectId],
      [token, null, at.projectId],
      [token, at.accountId, null],
    ]) {
      expect(await codeOf(app, back, args)).toBe(INVALID_ARGUMENT)
    }
    expect(await codeOf(app, 'select * from app_my_deleted_projects($1)', [null])).toBe(
      INVALID_ARGUMENT,
    )
    for (const [sql, args] of [
      [del, [token, at.accountId, at.projectId, NAME]],
      [back, [token, at.accountId, at.projectId]],
    ] as const) {
      await app.query('begin isolation level repeatable read')
      try {
        await expect(app.query(sql, [...args])).rejects.toMatchObject({
          code: READ_COMMITTED_REQUIRED,
        })
      } finally {
        await app.query('rollback')
      }
    }
  })
})
