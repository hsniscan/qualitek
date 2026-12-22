// app_install_set_definition (decision 0014 §14, 0018): the only way the current definition of a
// project changes. Every condition of its table is broken alone, by a row that meets all the
// others, and each refusal is followed by the current definition being what it was. States the
// constraints of the tables do not allow are built by the database owner in a transaction that is
// rolled back. Who may call it, its locks and its arguments: install-lock.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  addProjectMember,
  newAccount,
  newUserWithSession,
  projectRow,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import {
  SAMPLE_DOCUMENT,
  beginScope,
  install,
  members,
  pointAt,
  revert,
  setDefinition,
  writeInstall,
  writeInstallRows,
  writeRevert,
  writeRevertRows,
} from './helpers/install.ts'
import type { InstallRows, Place } from './helpers/install.ts'
import { createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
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

const currentOf = async (client: pg.ClientBase, at: Place): Promise<string | null> => {
  const r = await client.query<{ id: string | null }>(
    'select current_definition_id as id from project where id = $1',
    [at.projectId],
  )
  if (r.rows[0] === undefined) throw new Error('no such project')
  return r.rows[0].id
}

/** What the function answered and whether the current definition is another one afterwards. */
interface Tried {
  readonly outcome: string
  readonly changed: boolean
}

const REFUSED_INSTALL: Tried = { outcome: 'invalid_install', changed: false }
const REFUSED_REVERT: Tried = { outcome: 'invalid_revert', changed: false }
const ACTIVATED: Tried = { outcome: 'activated', changed: true }
const EMPTIED: Tried = { outcome: 'emptied', changed: true }

async function tryIt(
  client: pg.ClientBase,
  at: Place,
  patchId: string,
  by: User = u1,
): Promise<Tried> {
  const before = await currentOf(client, at)
  const outcome = await setDefinition(client, by.token, at.projectId, patchId)
  return { outcome, changed: (await currentOf(client, at)) !== before }
}

const inScope = <T>(at: Place, body: () => Promise<T>): Promise<T> => inSession(app, at, body)
const asDbOwner = <T>(at: Place, body: () => Promise<T>): Promise<T> => inSession(owner, at, body)

/** Rows written and committed by one transaction, without the call that would act on them. */
async function committed<T>(at: Place, body: () => Promise<T>): Promise<T> {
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

/** A project with an installation in force. */
async function installedPlace(): Promise<{ readonly at: Place; readonly rows: InstallRows }> {
  const at = await place()
  return { at, rows: await install(app, u1, at) }
}

/** A version as an editor of definitions writes it, on top of parentId if that is given. */
async function screenVersion(
  client: pg.ClientBase,
  at: Place,
  parentId: string | null,
  source = 'screen',
): Promise<string> {
  const r = await client.query<{ id: string }>(
    `insert into definition_version (account_id, project_id, version_no, schema_version, document,
                                     source, parent_id, created_by)
     select $1, $2, max(version_no) + 1, '1', $3, $4, $5, $6
       from definition_version where project_id = $2
     returning id`,
    [at.accountId, at.projectId, JSON.stringify(SAMPLE_DOCUMENT), source, parentId, u1.id],
  )
  return r.rows[0]?.id ?? ''
}

interface PatchForm {
  readonly status: 'proposed' | 'applied' | 'rejected' | 'reverted'
  readonly base: string
  readonly result?: string
  readonly reverts?: string
}

/** A patch with a base version, decided by u1 in this transaction unless it is only proposed. */
async function patch(client: pg.ClientBase, at: Place, form: PatchForm): Promise<string> {
  const id = randomUUID()
  await client.query(
    `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                   patch, status, reverts_patch_id, decided_by, decided_at,
                                   created_by)
     values ($1, $2, $3, $4, $5, '{"ops": []}', $6, $7,
             case when $6 = 'proposed' then null else $8::uuid end,
             case when $6 = 'proposed' then null else now() end, $8::uuid)`,
    [
      id,
      at.accountId,
      at.projectId,
      form.base,
      form.result ?? null,
      form.status,
      form.reverts ?? null,
      u1.id,
    ],
  )
  return id
}

describe('putting the definition of an installation in force', () => {
  it('makes the result of the patch the current definition, and nothing else', async () => {
    const [at, elsewhere] = [await place(), await place()]
    const before = await members(owner, at.projectId)
    const rows = await committed(at, async () => {
      const written = await writeInstallRows(app, u1, at)
      expect(await tryIt(app, at, written.patchId)).toEqual(ACTIVATED)
      return written
    })
    expect(await currentOf(owner, at)).toBe(rows.versionId)
    // It gives no role, and the other projects of the account stay as they are.
    expect(await members(owner, at.projectId)).toEqual(before)
    expect(await currentOf(owner, elsewhere)).toBeNull()
  })

  it('the project is archived: invalid_install', async () => {
    const at = await place()
    await setProjectStatus(owner, at.projectId, 'archived')
    const attempted = (): Promise<Tried> =>
      inScope(at, async () => tryIt(app, at, (await writeInstallRows(app, u1, at)).patchId))
    expect(await attempted()).toEqual(REFUSED_INSTALL)
    await setProjectStatus(owner, at.projectId, 'active')
    expect(await attempted()).toEqual(ACTIVATED)
  })

  it('the patch is unknown or of another project, even of this transaction: invalid_install', async () => {
    const [at, elsewhere] = [await place(), await place()]
    const answers = await inScope(elsewhere, async () => {
      const { patchId } = await writeInstallRows(app, u1, elsewhere)
      const wrong = await setDefinition(app, u1.token, at.projectId, patchId)
      const unknown = await setDefinition(app, u1.token, at.projectId, randomUUID())
      return [wrong, unknown, (await tryIt(app, elsewhere, patchId)).outcome]
    })
    expect(answers).toEqual(['invalid_install', 'invalid_install', 'activated'])
  })

  it('another owner decided the patch: invalid_install', async () => {
    const at = await place()
    const answers = await inScope(at, async () => {
      const { patchId } = await writeInstallRows(app, u1, at)
      return [await tryIt(app, at, patchId, co), await tryIt(app, at, patchId)]
    })
    expect(answers).toEqual([REFUSED_INSTALL, ACTIVATED])
  })

  it('an earlier transaction wrote the patch: invalid_install', async () => {
    const at = await place()
    const old = await committed(at, () => writeInstallRows(app, u1, at))
    expect(await inScope(at, () => tryIt(app, at, old.patchId))).toEqual(REFUSED_INSTALL)
  })

  it('the project has a definition already: invalid_install, whatever wrote it', async () => {
    const { at, rows } = await installedPlace()
    // Otherwise the roles of the installation would be what refuses the next one.
    await owner.query(`update project_member set role_keys = '{}' where project_id = $1`, [
      at.projectId,
    ])
    const again = (): Promise<Tried> =>
      inScope(at, async () => tryIt(app, at, (await writeInstallRows(app, u1, at)).patchId))
    expect(await again()).toEqual(REFUSED_INSTALL)
    // Also when the definition is a later one, with roles changed on the screen.
    await pointAt(owner, at, await screenVersion(owner, at, rows.versionId))
    expect(await again()).toEqual(REFUSED_INSTALL)
    // Nothing else stands in the way.
    await pointAt(owner, at, null)
    expect(await again()).toEqual(ACTIVATED)
  })

  it('the patch was undone already, even in this transaction: invalid_install', async () => {
    const at = await place()
    const answers = await inScope(at, async () => {
      const rows = await writeInstall(app, u1, at)
      const revertId = await writeRevert(app, u1, at, rows)
      // Put in force again it could never be undone: a patch is undone once.
      const again = await tryIt(app, at, rows.patchId)
      // The undo of one installation is no obstacle to the next one.
      const next = await writeInstallRows(app, u1, at)
      return [again, await tryIt(app, at, revertId), await tryIt(app, at, next.patchId)]
    })
    expect(answers).toEqual([REFUSED_INSTALL, REFUSED_REVERT, ACTIVATED])
  })

  it('the caller wrote the patch and another owner decided it: only the other one may', async () => {
    const at = await place()
    const answers = await inScope(at, async () => {
      const { versionId } = await writeInstallRows(app, u1, at)
      const id = randomUUID()
      await app.query(
        `insert into definition_patch (id, account_id, project_id, result_version_id, patch, status,
                                       decided_by, decided_at, created_by)
         values ($1, $2, $3, $4, '{"ops": []}', 'applied', $5, now(), $6)`,
        [id, at.accountId, at.projectId, versionId, co.id, u1.id],
      )
      return [await tryIt(app, at, id), await tryIt(app, at, id, co)]
    })
    expect(answers).toEqual([REFUSED_INSTALL, ACTIVATED])
  })

  it('the patch has a base version: invalid_install while the project has no definition', async () => {
    const { at, rows } = await installedPlace()
    await revert(app, u1, at, rows)
    const answers = await inScope(at, async () => {
      const found: Tried[] = []
      for (const [source, parent] of [
        ['screen', rows.versionId],
        // Everything of an installation but the empty base.
        ['package_install', null],
      ] as const) {
        const result = await screenVersion(app, at, parent, source)
        const id = await patch(app, at, { status: 'applied', base: rows.versionId, result })
        found.push(await tryIt(app, at, id))
      }
      return found
    })
    expect(answers).toEqual([REFUSED_INSTALL, REFUSED_INSTALL])
  })

  it('the patch is not applied: invalid_install', async () => {
    const at = await place()
    const answers = await asDbOwner(at, async () => {
      const { patchId } = await writeInstallRows(owner, u1, at)
      // The table allows no such row; the function does not rely on that.
      await owner.query(
        `alter table definition_patch drop constraint definition_patch_install_base,
                                      drop constraint definition_patch_result_status,
                                      disable trigger definition_patch_frozen_when_decided`,
      )
      const setStatus = 'update definition_patch set status = $2 where id = $1'
      await owner.query(setStatus, [patchId, 'rejected'])
      const rejected = await tryIt(owner, at, patchId)
      await owner.query(setStatus, [patchId, 'applied'])
      return [rejected, await tryIt(owner, at, patchId)]
    })
    expect(answers).toEqual([REFUSED_INSTALL, ACTIVATED])
  })

  describe('the result version', () => {
    /** Changes the installed version as the database owner, then tries it; rolled back. */
    const withVersion = async (
      change: (versionId: string, at: Place) => Promise<unknown>,
    ): Promise<Tried> => {
      const at = await place()
      return asDbOwner(at, async () => {
        const rows = await writeInstallRows(owner, u1, at)
        await change(rows.versionId, at)
        return tryIt(owner, at, rows.patchId)
      })
    }

    it('unchanged: activated', async () => {
      expect(await withVersion(() => Promise.resolve())).toEqual(ACTIVATED)
    })

    it.each(['screen', 'ai', 'schema_upgrade', 'revert'])(
      'has the source %s: invalid_install',
      async (source) => {
        const tried = await withVersion((id) =>
          owner.query('update definition_version set source = $2 where id = $1', [id, source]),
        )
        expect(tried).toEqual(REFUSED_INSTALL)
      },
    )

    it('has a parent: invalid_install', async () => {
      const tried = await withVersion(async (id, at) => {
        const parent = await writeInstallRows(owner, u1, at)
        await owner.query('update definition_version set parent_id = $2 where id = $1', [
          id,
          parent.versionId,
        ])
      })
      expect(tried).toEqual(REFUSED_INSTALL)
    })

    it('belongs to another project: invalid_install', async () => {
      const elsewhere = await place()
      const tried = await withVersion(async (id) => {
        // The foreign keys allow no such row; the function does not rely on them.
        await owner.query(
          `alter table definition_patch
             drop constraint definition_patch_result_version_id_project_id_fkey`,
        )
        await owner.query('update definition_version set project_id = $2 where id = $1', [
          id,
          elsewhere.projectId,
        ])
      })
      expect(tried).toEqual(REFUSED_INSTALL)
    })
  })

  it('anybody in the project still carries a role, active or not: invalid_install', async () => {
    const at = await place()
    const left = await newUserWithSession(app)
    const attempted = (): Promise<Tried> =>
      inScope(at, async () => tryIt(app, at, (await writeInstallRows(app, u1, at)).patchId))
    await addProjectMember(owner, at.projectId, left.id, ['sample_admin'])
    // With a party; a person without one is in the next test.
    const party = randomUUID()
    await owner.query(
      `insert into party (id, account_id, project_id, key, name, kind, created_by)
       values ($1, $2, $3, 'sample_party', 'Örnek Taraf', 'subcontractor', $4)`,
      [party, at.accountId, at.projectId, u1.id],
    )
    await owner.query('update project_member set party_id = $1 where user_id = $2', [
      party,
      left.id,
    ])
    expect(await attempted()).toEqual(REFUSED_INSTALL)
    await setProjectMemberActive(owner, at.projectId, left.id, false)
    expect(await attempted()).toEqual(REFUSED_INSTALL)
    // Without the role the membership is no obstacle; nor is a role in another project.
    await owner.query(`update project_member set role_keys = '{}' where user_id = $1`, [left.id])
    await addProjectMember(owner, (await place()).projectId, left.id, ['sample_admin'])
    expect(await attempted()).toEqual(ACTIVATED)
  })

  it('an undo that left the roles in place cannot hand them the next definition', async () => {
    const { at, rows } = await installedPlace()
    // A faulty handler: the definition is emptied and app_project_uninstall_roles is not called.
    await committed(at, async () => {
      const revertId = await writeRevertRows(app, u1, at, rows)
      expect(await tryIt(app, at, revertId)).toEqual(EMPTIED)
    })
    expect((await members(owner, at.projectId)).map((m) => m.role_keys)).toEqual([['sample_admin']])
    await expect(install(app, u1, at)).rejects.toThrow('invalid_install')
    expect(await currentOf(owner, at)).toBeNull()
  })
})

describe('emptying the definition when the installation is undone', () => {
  it('leaves the project without a definition; the roles are not its business', async () => {
    const { at, rows } = await installedPlace()
    const elsewhere = await installedPlace()
    const before = await members(owner, at.projectId)
    await committed(at, async () => {
      const revertId = await writeRevertRows(app, u1, at, rows)
      expect(await tryIt(app, at, revertId)).toEqual(EMPTIED)
      // Once: the project has nothing left to empty.
      expect(await tryIt(app, at, revertId)).toEqual(REFUSED_REVERT)
    })
    expect(await currentOf(owner, at)).toBeNull()
    expect(await members(owner, at.projectId)).toEqual(before)
    expect(await currentOf(owner, elsewhere.at)).toBe(elsewhere.rows.versionId)
  })

  it('the project is archived: invalid_revert', async () => {
    const { at, rows } = await installedPlace()
    const attempted = (): Promise<Tried> =>
      inScope(at, async () => tryIt(app, at, await writeRevertRows(app, u1, at, rows)))
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await attempted()).toEqual(REFUSED_REVERT)
    await setProjectStatus(owner, at.projectId, 'active')
    expect(await attempted()).toEqual(EMPTIED)
  })

  it('the patch is unknown or of another project, even of this transaction: invalid_revert', async () => {
    const [{ at }, elsewhere] = [await installedPlace(), await installedPlace()]
    const answers = await inScope(elsewhere.at, async () => {
      const revertId = await writeRevertRows(app, u1, elsewhere.at, elsewhere.rows)
      const wrong = await setDefinition(app, u1.token, at.projectId, revertId)
      const unknown = await setDefinition(app, u1.token, at.projectId, randomUUID())
      return [wrong, unknown, (await tryIt(app, elsewhere.at, revertId)).outcome]
    })
    expect(answers).toEqual(['invalid_revert', 'invalid_revert', 'emptied'])
  })

  it('a patch of another project answers like a missing one, whatever its form', async () => {
    const [{ at: full }, empty, elsewhere] = [await installedPlace(), await place(), await place()]
    const ask = (at: Place, patchId: string): Promise<string> =>
      setDefinition(app, u1.token, at.projectId, patchId)
    const answers = await inScope(elsewhere, async () => {
      const rows = await writeInstallRows(app, u1, elsewhere)
      const revertId = await writeRevertRows(app, u1, elsewhere, rows)
      return [
        [await ask(full, rows.patchId), await ask(full, randomUUID())],
        [await ask(empty, revertId), await ask(empty, randomUUID())],
      ]
    })
    expect(answers).toEqual([
      ['invalid_revert', 'invalid_revert'],
      ['invalid_install', 'invalid_install'],
    ])
  })

  it('another owner decided the patch: invalid_revert', async () => {
    const { at, rows } = await installedPlace()
    const answers = await inScope(at, async () => {
      const revertId = await writeRevertRows(app, u1, at, rows)
      return [await tryIt(app, at, revertId, co), await tryIt(app, at, revertId)]
    })
    expect(answers).toEqual([REFUSED_REVERT, EMPTIED])
  })

  it('an earlier transaction wrote the patch: invalid_revert', async () => {
    const { at, rows } = await installedPlace()
    const old = await committed(at, () => writeRevertRows(app, u1, at, rows))
    expect(await inScope(at, () => tryIt(app, at, old))).toEqual(REFUSED_REVERT)
  })

  it('the base of the patch is not the current definition: invalid_revert', async () => {
    const { at, rows } = await installedPlace()
    const later = await screenVersion(owner, at, rows.versionId)
    const attempted = (): Promise<Tried> =>
      inScope(at, async () => tryIt(app, at, await writeRevertRows(app, u1, at, rows)))
    for (const [current, expected] of [
      [later, REFUSED_REVERT],
      [null, REFUSED_REVERT],
      [rows.versionId, EMPTIED],
    ] as const) {
      await pointAt(owner, at, current)
      expect(await attempted(), String(current)).toEqual(expected)
    }
  })

  it('the patch wrote a version, or undoes nothing: invalid_revert', async () => {
    const { at, rows } = await installedPlace()
    const base = rows.versionId
    const answers = await inScope(at, async () => {
      const next = (source: string): Promise<string> => screenVersion(app, at, base, source)
      const forms: readonly PatchForm[] = [
        // A change of roles, as İş 4-5b will write it: this function does not put it in force.
        { status: 'applied', base, result: await next('screen') },
        { status: 'reverted', base, result: await next('revert'), reverts: rows.patchId },
        { status: 'rejected', base },
        { status: 'proposed', base },
      ]
      const found: Tried[] = []
      for (const form of forms) found.push(await tryIt(app, at, await patch(app, at, form)))
      return found
    })
    expect(answers).toEqual(Array(4).fill(REFUSED_REVERT))
  })

  it("the installation's own patch does not empty it: invalid_install", async () => {
    const at = await place()
    const answers = await inScope(at, async () => {
      const { patchId } = await writeInstallRows(app, u1, at)
      return [await tryIt(app, at, patchId), await tryIt(app, at, patchId)]
    })
    expect(answers).toEqual([ACTIVATED, REFUSED_INSTALL])
  })
})
