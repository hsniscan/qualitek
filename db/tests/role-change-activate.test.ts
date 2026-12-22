// app_definition_activate, condition by condition (decision 0014 §14, "Ret koşulları", the column of
// a role change): every one is broken alone, by a row that meets all the others, and each refusal is
// followed by the current definition being what it was. States the constraints of the tables do not
// allow are built by the database owner in a transaction that is rolled back. Who may call it and
// its locks: role-change-lock.test.ts; what a manager may not change: role-change-rights.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { setProjectStatus } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import {
  beginScope,
  pointAt,
  revert,
  writeInstallRows,
  writeRevertRows,
} from './helpers/install.ts'
import type { InstallRows } from './helpers/install.ts'
import { addSecondOwner, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, plainRole } from './helpers/people.ts'
import { sibling } from './helpers/people-members.ts'
import {
  activate,
  activated,
  changeRoles,
  currentDefinition,
  refusedChange,
  undoChange,
  without,
  writeChange,
  writeUndo,
} from './helpers/role-change.ts'
import type { Activation, ChangeForm, ChangeRows } from './helpers/role-change.ts'
import { createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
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

const RENAMED = { ...ROLES, viewer: plainRole({ label: { tr: 'Yeni ad', en: 'New name' } }) }

interface Tried extends Activation {
  /** Whether the current definition is another one afterwards, in the same transaction. */
  readonly changed: boolean
}
const REFUSED: Tried = { ...refusedChange('invalid_patch'), changed: false }
const DONE: Tried = { ...activated(), changed: true }

async function tryIt(
  client: pg.ClientBase,
  at: Firm,
  patchId: string,
  { by = at.boss, moveTo = null }: { by?: User; moveTo?: string | null } = {},
): Promise<Tried> {
  const before = await currentDefinition(client, at.projectId)
  const answer = await activate(client, by.token, at.projectId, patchId, moveTo)
  return { ...answer, changed: (await currentDefinition(client, at.projectId)) !== before }
}

/** Writes a change of a label with this form and tries it, as the application; rolled back. */
const attempt = (at: Firm, form: ChangeForm = {}): Promise<Tried> =>
  inSession(app, at, async () =>
    tryIt(app, at, (await writeChange(app, at.boss, at, RENAMED, form)).patchId),
  )

/** Rows written and committed by the application without the call that would act on them. */
async function committed<T>(at: Firm, body: () => Promise<T>): Promise<T> {
  await beginScope(app, at)
  try {
    const result = await body()
    await app.query('commit')
    return result
  } catch (error) {
    await app.query('rollback')
    throw error
  }
}

/** The installation that is in force. */
async function installRows(at: Firm): Promise<InstallRows> {
  const r = await owner.query<InstallRows>(
    `select id as "patchId", result_version_id as "versionId" from definition_patch
      where project_id = $1 and base_version_id is null`,
    [at.projectId],
  )
  if (r.rows[0] === undefined) throw new Error('not installed')
  return r.rows[0]
}

describe('a change of roles goes in force', () => {
  it('written by the application role alone; the version is the result, and nothing else moves', async () => {
    const at = await installedFirm(app)
    const elsewhere = await sibling(app, at)
    const before = await currentDefinition(owner, elsewhere.projectId)
    const change = await changeRoles(app, at.boss, at, RENAMED)
    expect(change).toEqual({ ...activated(), rows: change.rows })
    expect(await currentDefinition(owner, at.projectId)).toBe(change.rows.versionId)
    expect(await currentDefinition(owner, elsewhere.projectId)).toBe(before)
    // The rows of a role change need no other constraint than those that were there (0002, 0009).
    const stored = await owner.query<object>(
      `select p.status, p.base_version_id as base, v.source, v.parent_id as parent, o.kind
         from definition_patch p
         join definition_version v on v.id = p.result_version_id
         join operation o on o.source_ref = 'definition_patch:' || p.id
        where p.id = $1`,
      [change.rows.patchId],
    )
    const base = change.rows.baseId
    expect(stored.rows).toEqual([
      { status: 'applied', base, source: 'screen', parent: base, kind: 'definition_change' },
    ])
  })

  it('a new role, and taking the change back: the revert row, its version and its operation', async () => {
    const at = await installedFirm(app)
    const { rows } = await changeRoles(app, at.boss, at, { ...ROLES, fresh: plainRole() })
    const undone = await undoChange(app, at.boss, at, rows)
    expect(undone).toMatchObject(activated())
    expect(await currentDefinition(owner, at.projectId)).toBe(undone.rows.versionId)
    const stored = await owner.query<object>(
      `select p.status, p.reverts_patch_id as reverts, v.source, o.kind,
              v.document = b.document as same
         from definition_patch p
         join definition_version v on v.id = p.result_version_id
         join definition_version b on b.id = $2
         join operation o on o.source_ref = 'definition_patch:' || p.id
        where p.id = $1`,
      [undone.rows.patchId, rows.baseId],
    )
    expect(stored.rows).toEqual([
      { status: 'reverted', reverts: rows.patchId, source: 'revert', kind: 'revert', same: true },
    ])
  })
})

describe('the conditions of the table', () => {
  it('the project is archived', async () => {
    const at = await installedFirm(app)
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await attempt(at)).toEqual(REFUSED)
    await setProjectStatus(owner, at.projectId, 'active')
    expect(await attempt(at)).toEqual(DONE)
  })

  it('the patch is unknown, or of another project of the same account and transaction', async () => {
    const at = await installedFirm(app)
    const elsewhere = await sibling(app, at)
    const answers = await inSession(app, elsewhere, async () => {
      const { patchId } = await writeChange(app, at.boss, elsewhere, RENAMED)
      const wrong = await activate(app, at.boss.token, at.projectId, patchId)
      const unknown = await activate(app, at.boss.token, at.projectId, randomUUID())
      return [wrong, unknown, await tryIt(app, elsewhere, patchId)]
    })
    const none = refusedChange('invalid_patch')
    expect(answers).toEqual([none, none, DONE])
  })

  it('the patch and its result are of another project, on top of the version of this one', async () => {
    // One role only: with more, "every role is gone" would be the reason and not the project.
    const at = await installedFirm(app, {})
    const elsewhere = await sibling(app, at)
    const tried = await inSession(owner, at, async () => {
      const { patchId, versionId } = await writeChange(owner, at.boss, at, RENAMED)
      // The foreign keys allow no such row; the function does not rely on them.
      await owner.query(
        `alter table definition_patch
           drop constraint definition_patch_result_version_id_project_id_fkey,
           drop constraint definition_patch_base_version_id_project_id_fkey,
           disable trigger definition_patch_frozen_when_decided;
         alter table definition_version
           drop constraint definition_version_parent_id_project_id_fkey;
         alter table project drop constraint project_current_definition_id_id_fkey`,
      )
      await owner.query(
        'update definition_version set project_id = $2, version_no = 99 where id = $1',
        [versionId, elsewhere.projectId],
      )
      await owner.query('update definition_patch set project_id = $2 where id = $1', [
        patchId,
        elsewhere.projectId,
      ])
      return tryIt(owner, at, patchId)
    })
    expect(tried).toEqual(REFUSED)
  })

  it('another person decided the patch, whoever wrote it', async () => {
    const at = await installedFirm(app)
    const co = await addSecondOwner(app, owner, at.accountId)
    const answers = await inSession(app, at, async () => {
      const { patchId } = await writeChange(app, at.boss, at, RENAMED, { decidedBy: co })
      return [await tryIt(app, at, patchId), await tryIt(app, at, patchId, { by: co })]
    })
    expect(answers).toEqual([REFUSED, DONE])
  })

  it('an earlier transaction decided it, or the patch says another time', async () => {
    const at = await installedFirm(app)
    const old = await committed(at, () => writeChange(app, at.boss, at, RENAMED))
    expect(await inSession(app, at, () => tryIt(app, at, old.patchId))).toEqual(REFUSED)
    expect(await attempt(at, { decidedAt: '2026-01-01T00:00:00Z' })).toEqual(REFUSED)
  })

  it('the base of the patch is not the current definition', async () => {
    const at = await installedFirm(app)
    const first = await currentDefinition(owner, at.projectId)
    const { rows } = await changeRoles(app, at.boss, at, RENAMED)
    if (first === null) throw new Error('not installed')
    // An old base would throw away what was changed since.
    expect(await attempt(at, { base: first })).toEqual(REFUSED)
    expect(await attempt(at, { base: rows.versionId })).toEqual(DONE)
    await pointAt(owner, at, null)
    expect(await attempt(at, { base: rows.versionId })).toEqual(REFUSED)
  })

  it('the patch is in force already', async () => {
    const at = await installedFirm(app)
    const answers = await inSession(app, at, async () => {
      const { patchId } = await writeChange(app, at.boss, at, RENAMED)
      return [await tryIt(app, at, patchId), await tryIt(app, at, patchId)]
    })
    expect(answers).toEqual([DONE, REFUSED])
  })

  it.each(['proposed', 'rejected'] as const)('the patch is only %s', async (status) => {
    expect(await attempt(await installedFirm(app), { status })).toEqual(REFUSED)
  })

  it('a decided patch with every column but the status', async () => {
    const at = await installedFirm(app)
    const answers = await inSession(owner, at, async () => {
      const { patchId } = await writeChange(owner, at.boss, at, RENAMED)
      // The table allows no such row; the function does not rely on that.
      await owner.query(
        `alter table definition_patch drop constraint definition_patch_result_status,
                                      disable trigger definition_patch_frozen_when_decided`,
      )
      const setStatus = 'update definition_patch set status = $2 where id = $1'
      await owner.query(setStatus, [patchId, 'rejected'])
      const rejected = await tryIt(owner, at, patchId)
      await owner.query(setStatus, [patchId, 'applied'])
      return [rejected, await tryIt(owner, at, patchId)]
    })
    expect(answers).toEqual([REFUSED, DONE])
  })

  it('an installation or its undoing: this function puts neither in force', async () => {
    const at = await installedFirm(app)
    const installing = (place: Firm): Promise<Tried> =>
      inSession(app, place, async () =>
        tryIt(
          app,
          place,
          (await writeInstallRows(app, place.boss, place, { roles: RENAMED })).patchId,
        ),
      )
    expect(await installing(at)).toEqual(REFUSED)
    // Nor in a project without a definition.
    expect(await installing(await newFirm(app))).toEqual(REFUSED)
    const rows = await installRows(at)
    const undone = await inSession(app, at, async () =>
      tryIt(app, at, await writeRevertRows(app, at.boss, at, rows)),
    )
    expect(undone).toEqual(REFUSED)
  })
})

describe('the result version', () => {
  it('has no parent, or another one than the base', async () => {
    const at = await installedFirm(app)
    const first = await currentDefinition(owner, at.projectId)
    await changeRoles(app, at.boss, at, RENAMED)
    expect(await attempt(at, { parent: null })).toEqual(REFUSED)
    expect(await attempt(at, { parent: first })).toEqual(REFUSED)
    expect(await attempt(at)).toEqual(DONE)
  })

  it.each(['package_install', 'ai', 'schema_upgrade', 'revert'])(
    'of an applied patch has the source %s',
    async (source) => {
      expect(await attempt(await installedFirm(app), { source })).toEqual(REFUSED)
    },
  )

  it('belongs to another project', async () => {
    // One role only: with more, "every role is gone" would be the reason and not the project.
    const at = await installedFirm(app, {})
    const elsewhere = await sibling(app, at)
    const tried = await inSession(owner, at, async () => {
      const { patchId, versionId } = await writeChange(owner, at.boss, at, RENAMED)
      // The foreign keys allow no such row; the function does not rely on them.
      await owner.query(
        `alter table definition_patch
           drop constraint definition_patch_result_version_id_project_id_fkey`,
      )
      await owner.query('alter table project drop constraint project_current_definition_id_id_fkey')
      await owner.query(
        `alter table definition_version
           drop constraint definition_version_parent_id_project_id_fkey`,
      )
      await owner.query(
        'update definition_version set project_id = $2, version_no = 99 where id = $1',
        [versionId, elsewhere.projectId],
      )
      return tryIt(owner, at, patchId)
    })
    expect(tried).toEqual(REFUSED)
  })
})

describe('taking a change back: only the last one', () => {
  /** Two changes, one after the other. No role comes or goes, so nothing else stops an undo. */
  async function two(): Promise<{ at: Firm; first: ChangeRows; last: ChangeRows }> {
    const at = await installedFirm(app)
    const { rows: first } = await changeRoles(app, at.boss, at, RENAMED)
    const roles = { ...RENAMED, main_qc: { ...ROLES.main_qc, label: { tr: 'Son', en: 'Last' } } }
    const { rows: last } = await changeRoles(app, at.boss, at, roles)
    return { at, first, last }
  }
  const undo = (at: Firm, change: ChangeRows, form: ChangeForm = {}): Promise<Tried> =>
    inSession(app, at, async () =>
      tryIt(app, at, (await writeUndo(app, at.boss, at, change, form)).patchId),
    )

  it('an older change: what was done since would be lost without a word', async () => {
    const { at, first, last } = await two()
    // The row starts from the current definition, as every undo does, but undoes an older patch.
    expect(await undo(at, first)).toEqual(REFUSED)
    // From the version the older change wrote.
    expect(await undo(at, first, { base: first.versionId })).toEqual(REFUSED)
    expect(await undo(at, last)).toEqual(DONE)
  })

  it('an undo is not undone', async () => {
    const { at, last } = await two()
    const undone = await undoChange(app, at.boss, at, last)
    expect(undone.outcome).toBe('activated')
    expect(await undo(at, undone.rows)).toEqual(REFUSED)
  })

  it('the installation is not undone here, though it wrote the current definition', async () => {
    const at = await installedFirm(app)
    const { patchId, versionId } = await installRows(at)
    expect(await undo(at, { patchId, versionId, baseId: versionId })).toEqual(REFUSED)
  })

  it('the last change of another project is not the one of this', async () => {
    const { at } = await two()
    const elsewhere = await sibling(app, at)
    const { rows } = await changeRoles(app, at.boss, elsewhere, RENAMED)
    const base = await currentDefinition(owner, at.projectId)
    const tried = await inSession(owner, at, async () => {
      await owner.query(
        `alter table definition_patch
           drop constraint definition_patch_reverts_patch_id_project_id_fkey,
           drop constraint definition_patch_result_version_id_project_id_fkey,
           disable trigger definition_patch_frozen_when_decided`,
      )
      // Nothing tells it from the last change of this project but the project.
      await owner.query('update definition_patch set result_version_id = $2 where id = $1', [
        rows.patchId,
        base,
      ])
      const { patchId } = await writeUndo(owner, at.boss, at, { ...rows, baseId: base ?? '' })
      return tryIt(owner, at, patchId)
    })
    expect(tried).toEqual(REFUSED)
  })

  it('the version of an undo is a revert, not a screen change', async () => {
    const { at, last } = await two()
    for (const source of ['screen', 'package_install', 'ai']) {
      expect(await undo(at, last, { source }), source).toEqual(REFUSED)
    }
  })

  it('after a change of roles the installation cannot be undone, taken back or not', async () => {
    const at = await installedFirm(app)
    const rows = await installRows(at)
    const change = await changeRoles(app, at.boss, at, RENAMED)
    await expect(revert(app, at.boss, at, rows)).rejects.toThrow('invalid_revert')
    await undoChange(app, at.boss, at, change.rows)
    await expect(revert(app, at.boss, at, rows)).rejects.toThrow('invalid_revert')
  })
})

describe('which role was taken away is read from the two versions', () => {
  it('two at once', async () => {
    const at = await installedFirm(app)
    const answer = await changeRoles(app, at.boss, at, without(ROLES, 'viewer', 'sub_qc'))
    expect(answer).toMatchObject(refusedChange('invalid_patch'))
    // One of them is fine, and so are new ones beside it.
    const roles = { ...without(ROLES, 'viewer'), fresh: plainRole(), other: plainRole() }
    expect(await changeRoles(app, at.boss, at, roles)).toMatchObject(activated())
  })

  it.each([
    ['is missing', { schema_version: 1 }],
    ['is a list', { roles: [ROLES.boss] }],
    ['is empty', { roles: {} }],
    ['is null', { roles: null }],
  ])('the list of roles %s: every role is taken away', async (_label, document) => {
    expect(await attempt(await installedFirm(app), { document })).toEqual(REFUSED)
  })

  it('a role to move to although none was taken away, or in an undo', async () => {
    const at = await installedFirm(app)
    const { rows } = await changeRoles(app, at.boss, at, { ...ROLES, fresh: plainRole() })
    for (const write of [
      () => writeChange(app, at.boss, at, RENAMED_WITH_FRESH),
      () => writeUndo(app, at.boss, at, rows),
    ]) {
      const answers = await inSession(app, at, async () => {
        const { patchId } = await write()
        return [await tryIt(app, at, patchId, { moveTo: 'main_qc' }), await tryIt(app, at, patchId)]
      })
      expect(answers).toEqual([REFUSED, DONE])
    }
  })
  const RENAMED_WITH_FRESH = { ...RENAMED, fresh: plainRole() }
})
