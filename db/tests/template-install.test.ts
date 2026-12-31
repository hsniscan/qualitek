// Starting a project with a company template (0043_template_install.sql, decision 0033 §4): who gets the
// document, what app_template_set_definition puts in force and everything it refuses, and that an undo
// works as for packages. The same things at the same moment as others: template-races.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  newDemo,
  newProject,
  projectDelete,
  setAccountStatus,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import {
  SAMPLE_DOCUMENT,
  beginScope,
  install,
  members,
  revert,
  role,
  setDefinition,
  writeInstallRows,
} from './helpers/install.ts'
import type { Place } from './helpers/install.ts'
import { addSecondOwner, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, memberOf } from './helpers/people.ts'
import { purgeAll } from './helpers/purge.ts'
import {
  applyTemplate,
  namedDocument,
  newTemplate,
  templateForProject,
  templateRemove,
  templateRename,
  templateSetDefinition,
} from './helpers/templates.ts'
import { currentDefinition } from './helpers/role-change.ts'
import { PG, attempt, createScratchDatabase, teardown } from '../src/testing/scratch.ts'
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

type Doc = Readonly<Record<string, unknown>>
const DOCUMENT = {
  schema_version: 1,
  project: { name: 'Kaynak Proje', languages: ['tr'], parties: [{ key: 'p' }], settings: {} },
  roles: ROLES,
}

/** A company with an installed project, a template saved from it and a project that waits for one. */
interface Scene extends Firm {
  readonly template: string
  readonly fresh: Place
  /** What the server would write into `fresh`. */
  readonly document: Doc
}
async function scene(): Promise<Scene> {
  const at = await newFirm(app)
  await install(app, at.boss, at, DOCUMENT)
  const template = await newTemplate(app, owner, at.boss, at.projectId)
  const projectId = await newProject(app, at.boss, at.accountId)
  const document = await namedDocument(owner, projectId, template)
  return { ...at, template, fresh: { accountId: at.accountId, projectId }, document }
}
let s: Scene
beforeEach(async () => {
  s = await scene()
})

const definitionOf = async (projectId: string): Promise<unknown> =>
  (
    await owner.query<{ document: unknown }>(
      `select v.document from project p join definition_version v on v.id = p.current_definition_id
        where p.id = $1`,
      [projectId],
    )
  ).rows[0]?.document
const apply = async (document: unknown = s.document, by: User = s.boss): Promise<string> =>
  (await applyTemplate(app, by, s.fresh, s.template, document)).outcome
/** Nothing of a refused attempt stays. */
const untouched = async (projectId = s.fresh.projectId): Promise<void> => {
  const r = await owner.query(
    `select current_definition_id as current,
            (select count(*)::int from definition_version v where v.project_id = p.id) as versions
       from project p where id = $1`,
    [projectId],
  )
  expect(r.rows).toEqual([{ current: null, versions: 0 }])
}

describe('the document of the template, for the server', () => {
  it('for an owner of the account of the project; anybody else learns nothing', async () => {
    const { projectId } = s.fresh
    const ask = async (by: User, project = projectId, id = s.template): Promise<string> => {
      const { outcome, name, document } = await templateForProject(app, by.token, project, id)
      expect(name === null, outcome).toBe(outcome !== 'ready')
      expect(document === null, outcome).toBe(outcome !== 'ready')
      return outcome
    }
    const found = await templateForProject(app, s.boss.token, projectId, s.template)
    expect(found).toMatchObject({ outcome: 'ready', name: 'Örnek Şablon' })
    expect(found.document).toEqual({
      ...DOCUMENT,
      project: { ...DOCUMENT.project, name: '-', parties: [] },
    })
    const second = await addSecondOwner(app, owner, s.accountId)
    expect(await ask(second)).toBe('ready')

    // Somebody who may change the roles of the source, but does not own the account.
    const admin = await memberOf(app, owner, s, { roles: ['boss'] })
    expect(await ask(admin, s.projectId)).toBe('not_found')
    const other = await scene()
    expect(await ask(other.boss)).toBe('not_found')
    expect(await ask(other.boss, other.fresh.projectId)).toBe('template_gone')
    expect(await ask(s.boss, projectId, randomUUID())).toBe('template_gone')
    await owner.query(
      `update account_member set account_role = 'project_manager'
        where account_id = $1 and user_id = $2`,
      [s.accountId, second.id],
    )
    expect(await ask(second)).toBe('forbidden')

    expect((await templateRemove(app, s.boss.token, s.accountId, s.template)).outcome).toBe(
      'removed',
    )
    expect(await ask(s.boss)).toBe('template_gone')
  })

  it('not for a deleted project, nor in an account that is not active', async () => {
    const ask = async (): Promise<string> =>
      (await templateForProject(app, s.boss.token, s.fresh.projectId, s.template)).outcome
    await setAccountStatus(owner, s.accountId, 'suspended')
    expect(await ask()).toBe('not_found')
    await setAccountStatus(owner, s.accountId, 'active')
    expect(await ask()).toBe('ready')
    await projectDelete(app, s.boss.token, s.accountId, s.fresh.projectId)
    expect(await ask()).toBe('not_found')
  })
})

describe('starting a project', () => {
  it('puts the template in force and gives its owner every role that manages', async () => {
    expect(await apply()).toBe('granted')
    expect(await definitionOf(s.fresh.projectId)).toEqual(s.document)
    expect(await members(owner, s.fresh.projectId)).toEqual([
      { user_id: s.boss.id, role_keys: ['boss'], party_id: null, active: true },
    ])
  })

  it('another name or the removal of the template changes nothing in the project', async () => {
    await apply()
    const before = await currentDefinition(owner, s.fresh.projectId)
    await templateRename(app, s.boss.token, s.accountId, s.template, 'Başka Ad')
    await templateRemove(app, s.boss.token, s.accountId, s.template)
    expect(await currentDefinition(owner, s.fresh.projectId)).toBe(before)
    expect(await definitionOf(s.fresh.projectId)).toEqual(s.document)
  })

  it('is undone like an installation; then packages or a template again', async () => {
    const { rows } = await applyTemplate(app, s.boss, s.fresh, s.template, s.document)
    if (rows === null) throw new Error('no rows')
    expect((await revert(app, s.boss, s.fresh, rows)).outcome).toBe('cleared')
    expect(await definitionOf(s.fresh.projectId)).toBeUndefined()
    const packages = await install(app, s.boss, s.fresh)
    expect((await revert(app, s.boss, s.fresh, packages)).outcome).toBe('cleared')
    expect(await apply()).toBe('granted')
  })

  it('with a template whose source, a demo project, was purged', async () => {
    const demo = await newDemo(app, s.boss, s.accountId)
    await install(app, s.boss, { ...s, projectId: demo }, DOCUMENT)
    const id = await newTemplate(app, owner, s.boss, demo, 'Denemeden')
    await owner.query(
      `update project set deleted_at = now() - interval '900 hours', deleted_by = created_by
        where id = $1`,
      [demo],
    )
    await purgeAll(app)
    const document = await namedDocument(owner, s.fresh.projectId, id)
    expect((await applyTemplate(app, s.boss, s.fresh, id, document)).outcome).toBe('granted')
  })
})

describe('what is not put in force', () => {
  it('any other document than that of the template, under any name but that of the project', async () => {
    const project = s.document['project'] as Doc
    const strong = { ...ROLES, sneaky: role() }
    for (const document of [
      { ...s.document, roles: strong },
      { ...s.document, extra: 1 },
      { ...s.document, project: { ...project, name: 'Başka Proje' } },
      { ...s.document, project: { ...project, parties: [{ key: 'p' }] } },
      { ...s.document, project: Object.fromEntries(Object.entries(project).slice(1)) },
      SAMPLE_DOCUMENT,
    ]) {
      expect(await apply(document)).toBe('invalid_install')
    }
    await untouched()
  })

  it('a template of another account, one that was removed and one that never was', async () => {
    const other = await scene()
    const with_ = async (id: string): Promise<string> =>
      (await applyTemplate(app, s.boss, s.fresh, id, s.document)).outcome
    expect(await with_(other.template)).toBe('template_gone')
    expect(await with_(randomUUID())).toBe('template_gone')
    await templateRemove(app, s.boss.token, s.accountId, s.template)
    expect(await with_(s.template)).toBe('template_gone')
    await untouched()
  })

  it('by anybody but an owner of the account', async () => {
    const other = await scene()
    const admin = await memberOf(app, owner, s, { roles: ['boss'] })
    for (const by of [other.boss, admin]) {
      expect(await apply(s.document, by)).toBe('not_found')
      const { projectId } = s.fresh
      expect(await templateSetDefinition(app, by.token, projectId, randomUUID(), s.template)).toBe(
        'not_found',
      )
    }
    await untouched()
  })

  it('in a demo project', async () => {
    const demo = await newDemo(app, s.boss, s.accountId)
    const document = await namedDocument(owner, demo, s.template)
    const at = { accountId: s.accountId, projectId: demo }
    expect((await applyTemplate(app, s.boss, at, s.template, document)).outcome).toBe(
      'demo_project',
    )
    await untouched(demo)
  })

  it('in a project that is archived, has a definition or somebody with a role', async () => {
    await setProjectStatus(owner, s.fresh.projectId, 'archived')
    expect(await apply()).toBe('invalid_install')
    await setProjectStatus(owner, s.fresh.projectId, 'active')
    await owner.query('update project_member set role_keys = $1 where project_id = $2', [
      ['boss'],
      s.fresh.projectId,
    ])
    expect(await members(owner, s.fresh.projectId)).toHaveLength(1)
    expect(await apply()).toBe('invalid_install')
    await untouched()
    await owner.query(`update project_member set role_keys = '{}' where project_id = $1`, [
      s.fresh.projectId,
    ])
    expect(await apply()).toBe('granted')
    expect(await apply()).toBe('invalid_install')
  })

  /** One transaction in the scope of `fresh`, undone afterwards. */
  async function inside<T>(body: () => Promise<T>): Promise<T> {
    await beginScope(app, s.fresh)
    try {
      return await body()
    } finally {
      await app.query('rollback')
    }
  }
  const set = (patchId: string): Promise<string> =>
    templateSetDefinition(app, s.boss.token, s.fresh.projectId, patchId, s.template)

  it('on the strength of another patch: of packages, of another owner, of another transaction', async () => {
    const second = await addSecondOwner(app, owner, s.accountId)
    const rows = (by: User, source?: 'template'): ReturnType<typeof writeInstallRows> =>
      writeInstallRows(app, by, s.fresh, s.document, null, source)
    expect(await inside(async () => set((await rows(s.boss)).patchId))).toBe('invalid_install')
    expect(await inside(async () => set((await rows(second, 'template')).patchId))).toBe(
      'invalid_install',
    )
    expect(await inside(() => set(randomUUID()))).toBe('invalid_install')
    // The same rows of the caller, in this transaction, are what it takes.
    expect(await inside(async () => set((await rows(s.boss, 'template')).patchId))).toBe(
      'activated',
    )
    await beginScope(app, s.fresh)
    const { patchId } = await rows(s.boss, 'template')
    await app.query('commit')
    expect(await inside(() => set(patchId))).toBe('invalid_install')
  })

  it('by the function for packages: it knows no template', async () => {
    const answer = await inside(async () => {
      const rows = await writeInstallRows(app, s.boss, s.fresh, s.document, null, 'template')
      return setDefinition(app, s.boss.token, s.fresh.projectId, rows.patchId)
    })
    expect(answer).toBe('invalid_install')
  })

  it('a version with a parent: the patch is refused already', async () => {
    const tried = await inside(async () => {
      const { versionId } = await writeInstallRows(app, s.boss, s.fresh, s.document)
      const child = await app.query<{ id: string }>(
        `insert into definition_version (account_id, project_id, version_no, schema_version,
                                         document, parent_id, source, created_by)
         select account_id, project_id, version_no + 1, schema_version, document, id, 'template',
                created_by
           from definition_version where id = $1 returning id`,
        [versionId],
      )
      return attempt(
        app,
        `insert into definition_patch (account_id, project_id, result_version_id, patch, status,
                                       decided_by, decided_at, created_by)
         values ($1, $2, $3, '{"ops": []}', 'applied', $4, now(), $4)`,
        [s.accountId, s.fresh.projectId, child.rows[0]?.id, s.boss.id],
      )
    })
    expect(tried).toMatchObject({ ok: false, code: PG.installRule })
  })
})

it('QK010 for what is missing, QK012 outside READ COMMITTED', async () => {
  const id = randomUUID()
  const { token } = s.boss
  for (const [fn, args, name] of [
    ['app_template_for_project', [null, id, id], 'p_token_hash'],
    ['app_template_for_project', [token, null, id], 'p_project_id'],
    ['app_template_for_project', [token, id, null], 'p_template_id'],
    ['app_template_set_definition', [null, id, id, id], 'p_token_hash'],
    ['app_template_set_definition', [token, null, id, id], 'p_project_id'],
    ['app_template_set_definition', [token, id, null, id], 'p_patch_id'],
    ['app_template_set_definition', [token, id, id, null], 'p_template_id'],
  ] as const) {
    const places = args.map((_, i) => `$${String(i + 1)}`).join(', ')
    await expect(
      app.query(`select * from ${fn}(${places})`, [...args]),
      name,
    ).rejects.toMatchObject({ code: 'QK010', message: expect.stringContaining(name) as string })
  }
  await app.query('begin isolation level repeatable read')
  try {
    await expect(
      templateSetDefinition(app, token, s.fresh.projectId, id, s.template),
    ).rejects.toMatchObject({ code: READ_COMMITTED_REQUIRED })
  } finally {
    await app.query('rollback')
  }
})
