// Company templates (0042_account_templates.sql, decision 0033): saving a project as one, the two lists,
// another name and removal; who may, and what stays closed. What goes into one: template-document.test.ts;
// the same things at the same moment as others: template-races.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  accountClose,
  accountReopen,
  addProjectMember,
  demoRow,
  newDemo,
  newProject,
  newUserWithSession,
  projectDelete,
  projectRestore,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { key32 } from './helpers/auth.ts'
import { install } from './helpers/install.ts'
import { addSecondOwner, newFirm, ownerRemove } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, memberOf, newParty } from './helpers/people.ts'
import { purgeAll } from './helpers/purge.ts'
import { changeRoles, currentDefinition } from './helpers/role-change.ts'
import {
  ALL_TEMPLATES,
  LIVE_TEMPLATES,
  TEMPLATE_HELPERS,
  accountTemplates,
  newTemplate,
  projectTemplates,
  storedTemplate,
  templateDraft,
  templateRemove,
  templateRename,
  templateRow,
  templateSave,
} from './helpers/templates.ts'
import type { Removed, Renamed, SaveArgs, Saved } from './helpers/templates.ts'
import { attempt, createScratchDatabase, teardown } from '../src/testing/scratch.ts'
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

const DOCUMENT = {
  schema_version: 1,
  project: {
    ...{ name: 'Gizli Proje', languages: ['tr'], parties: [], settings: {} },
    packages: {
      beta: { version: '2.0.0', kind: 'discipline', label: { tr: 'Beta', en: 'Beta' } },
      alfa: { version: '1.1.0', kind: 'core', label: { tr: 'Alfa', en: 'Alpha' } },
    },
  },
  roles: ROLES,
}

/** An installed project with somebody who may change its roles beside the owner. */
interface Place extends Firm {
  readonly admin: User
}
async function place(document: unknown = DOCUMENT): Promise<Place> {
  const at = await newFirm(app)
  await install(app, at.boss, at, document)
  return { ...at, admin: await memberOf(app, owner, at, { roles: ['boss'] }) }
}
/** Saves the version in force. */
const save = async (by: User, projectId: string, a: SaveArgs = {}): Promise<string> =>
  (
    await templateSave(app, by.token, projectId, {
      definition: await currentDefinition(owner, projectId),
      ...a,
    })
  ).outcome
const listed = async (by: User, projectId: string): Promise<readonly string[]> =>
  (await projectTemplates(app, by.token, projectId)).map((t) => t.name)
const inAccount = async (by: User, accountId: string): Promise<readonly string[]> =>
  (await accountTemplates(app, by.token, accountId)).map((t) => t.name)

describe('saving', () => {
  it('keeps the definition in force without what belongs to the project, and who saved it', async () => {
    const at = await place()
    const definition = await currentDefinition(owner, at.projectId)
    const project = { ...DOCUMENT.project, name: '-' }
    const draft = await templateDraft(app, at.admin.token, at.projectId)
    expect(draft).toMatchObject({ outcome: 'ready', definition_version_id: definition })
    expect(draft.document).toEqual({ ...DOCUMENT, project })
    const count = async (): Promise<unknown> =>
      (
        await owner.query(
          `select (select count(*) from operation where project_id = $1) as operations,
                  (select count(*) from definition_version where project_id = $1) as versions`,
          [at.projectId],
        )
      ).rows
    const before = await count()
    const id = randomUUID()
    const args = { id, name: ' Tersane düzeni ', definition }
    const saved = await templateSave(app, at.admin.token, at.projectId, args)
    expect(saved).toMatchObject({
      ...{ outcome: 'saved', template_id: id, name: 'Tersane düzeni', created_by: at.admin.id },
    })
    expect(await storedTemplate(owner, id)).toMatchObject({
      ...{ account_id: at.accountId, name: 'Tersane düzeni', saved_name: 'Tersane düzeni' },
      ...{ source_project_id: at.projectId, document: { ...DOCUMENT, project } },
      ...{ schema_version: draft.schema_version, deleted_at: null, deleted_by: null },
    })
    expect(await count()).toEqual(before)
  })

  it('the lists: the newest first, with the packages and the person', async () => {
    const at = await place()
    const first = await newTemplate(app, owner, at.admin, at.projectId, 'Birinci')
    const second = await newTemplate(app, owner, at.boss, at.projectId, 'İkinci')
    const list = await accountTemplates(app, at.boss.token, at.accountId)
    expect(list.map((t) => t.template_id)).toEqual([second, first])
    const names = await owner.query<{ project: string; person: string }>(
      `select (select name from project where id = $1) as project,
              (select display_name from app_user where id = $2) as person`,
      [at.projectId, at.admin.id],
    )
    expect(list[1]).toMatchObject({
      name: 'Birinci',
      created_by_name: names.rows[0]?.person,
      source_project_name: names.rows[0]?.project,
      packages: [
        { id: 'alfa', version: '1.1.0', label: { tr: 'Alfa', en: 'Alpha' } },
        { id: 'beta', version: '2.0.0', label: { tr: 'Beta', en: 'Beta' } },
      ],
    })
    expect(Object.keys(list[1] ?? {})).not.toContain('document')
    expect(
      (await projectTemplates(app, at.admin.token, at.projectId)).map((t) => t.created_by),
    ).toEqual([at.boss.id, at.admin.id])
  })

  it('the same request again gets what it saved, as it is today; another use of the id conflicts', async () => {
    const at = await place()
    const [id, definition] = [randomUUID(), await currentDefinition(owner, at.projectId)]
    const args = { id, name: 'İlk Ad', definition }
    const again = (over: SaveArgs = {}, by = at.admin, projectId = at.projectId): Promise<Saved> =>
      templateSave(app, by.token, projectId, { ...args, ...over })
    const saved = await again()
    expect(saved.outcome).toBe('saved')
    expect(await again()).toEqual({ ...saved, outcome: 'replayed' })
    // Asked before the version and before the name, which is its own.
    expect((await again({ definition: randomUUID() })).outcome).toBe('replayed')
    await templateRename(app, at.boss.token, at.accountId, id, 'Sonraki Ad')
    expect(await again()).toEqual({ ...saved, outcome: 'replayed', name: 'Sonraki Ad' })
    await templateRemove(app, at.boss.token, at.accountId, id)
    expect(await again()).toMatchObject({ outcome: 'replayed', name: 'Sonraki Ad' })

    const refused = { outcome: 'conflict', template_id: null, name: null }
    expect(await again({ name: 'Sonraki Ad' })).toMatchObject(refused)
    expect(await again({}, at.boss)).toMatchObject(refused)
    const sibling = await newProject(app, at.boss, at.accountId)
    await install(app, at.boss, { ...at, projectId: sibling }, DOCUMENT)
    await addProjectMember(owner, sibling, at.admin.id, ['boss'])
    expect(await again({}, at.admin, sibling)).toMatchObject(refused)
    const other = await place()
    expect(await again({}, other.boss, other.projectId)).toMatchObject(refused)
    const rows = await owner.query('select 1 from account_template where id = $1', [id])
    expect(rows.rows).toHaveLength(1)
  })

  it('a name the account has already, as it is read on the page; free again once removed', async () => {
    const at = await place()
    const id = await newTemplate(app, owner, at.admin, at.projectId, 'Çelik  Yapı')
    for (const name of ['Çelik Yapı', 'Çelik\u00a0Yapı', 'Çelik Yapı'.normalize('NFD')]) {
      expect(await save(at.boss, at.projectId, { name }), name).toBe('template_name_taken')
    }
    expect(await save(at.boss, at.projectId, { name: 'çelik yapı' })).toBe('saved')
    // Another account has names of its own.
    const other = await place()
    expect(await save(other.boss, other.projectId, { name: 'Çelik Yapı' })).toBe('saved')
    await templateRemove(app, at.boss.token, at.accountId, id)
    expect(await save(at.boss, at.projectId, { name: 'Çelik Yapı' })).toBe('saved')
  })

  it('at most 20 live templates and 100 with the removed ones', async () => {
    const at = await place()
    const row = { accountId: at.accountId, by: at.boss.id }
    const live: string[] = []
    for (let i = 1; i < LIVE_TEMPLATES; i += 1) {
      live.push(await templateRow(owner, { ...row, name: `Şablon ${String(i)}` }))
    }
    expect(await save(at.admin, at.projectId, { name: 'Yirminci' })).toBe('saved')
    expect(await save(at.admin, at.projectId, { name: 'Fazla' })).toBe('template_limit_reached')
    // The name first: it is what the person can change.
    expect(await save(at.admin, at.projectId, { name: 'Yirminci' })).toBe('template_name_taken')
    await templateRemove(app, at.boss.token, at.accountId, live[0] ?? '')
    for (let i = LIVE_TEMPLATES + 1; i < ALL_TEMPLATES; i += 1) {
      await templateRow(owner, { ...row, name: 'Eski', removed: true })
    }
    expect(await save(at.admin, at.projectId, { name: 'Yüzüncü' })).toBe('saved')
    // Making room does not help any more, so it is not what the person is told.
    expect(await save(at.admin, at.projectId, { name: 'Fazla' })).toBe('template_total_reached')
    // Another name takes no place.
    const renamed = await templateRename(app, at.boss.token, at.accountId, live[1] ?? '', 'Başka')
    expect(renamed.outcome).toBe('renamed')
    const other = await place()
    expect(await save(other.boss, other.projectId, { name: 'Fazla' })).toBe('saved')
  })

  it('not another version than the one that was checked, nor a project that is not open and set up', async () => {
    const at = await place()
    const checked = await currentDefinition(owner, at.projectId)
    const changed = await changeRoles(app, at.boss, at, { ...ROLES, extra: ROLES.viewer })
    expect(changed.outcome).toBe('activated')
    expect(await save(at.admin, at.projectId, { definition: checked })).toBe('state_changed')

    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await save(at.admin, at.projectId)).toBe('project_archived')
    expect(await templateDraft(app, at.admin.token, at.projectId)).toEqual({
      ...{ outcome: 'project_archived', document: null },
      ...{ schema_version: null, definition_version_id: null },
    })

    const waiting = await newFirm(app)
    expect((await templateDraft(app, waiting.boss.token, waiting.projectId)).outcome).toBe(
      'setup_pending',
    )
    expect((await templateSave(app, waiting.boss.token, waiting.projectId)).outcome).toBe(
      'setup_pending',
    )
    expect(await inAccount(at.boss, at.accountId)).toEqual([])
  })
})

describe('who may', () => {
  /** Every function, asked about a template the account of `at` has. */
  const answers = async (
    by: User,
    at: Firm,
    id: string,
  ): Promise<Readonly<Record<string, unknown>>> => {
    const { accountId, projectId } = at
    const { token } = by
    const [draft, renamed] = [
      await templateDraft(app, token, projectId),
      await templateRename(app, token, accountId, id, 'Ele geçen'),
    ]
    return {
      draft: draft.document === null ? draft.outcome : 'the document',
      save: await save(by, projectId, { name: 'Başkasının' }),
      inProject: await listed(by, projectId),
      inAccount: await inAccount(by, accountId),
      rename: renamed.name === null ? renamed.outcome : 'renamed',
      remove: (await templateRemove(app, token, accountId, id)).outcome,
    }
  }
  const nothing = (project: string, account = project): object => ({
    ...{ draft: project, save: project, inProject: [], inAccount: [] },
    ...{ rename: account, remove: account },
  })

  it('people without the right: those who only manage people, those who only see, a subcontractor', async () => {
    const at = await place()
    const id = await newTemplate(app, owner, at.boss, at.projectId)
    const before = await storedTemplate(owner, id)
    const party = await newParty(app, at, 'subcontractor')
    const people = [
      await memberOf(app, owner, at, { roles: ['lead'] }),
      await memberOf(app, owner, at, { roles: ['editor'] }),
      await memberOf(app, owner, at, { roles: ['sub_qc'], partyId: party }),
    ]
    for (const by of people) {
      expect(await answers(by, at, id)).toEqual(nothing('forbidden', 'not_found'))
    }
    expect(await answers(await newUserWithSession(app), at, id)).toEqual(nothing('not_found'))
    expect(await answers({ ...at.boss, token: key32() }, at, id)).toEqual(
      nothing('not_authenticated'),
    )
    expect(await storedTemplate(owner, id)).toEqual(before)
  })

  it('a role that needs a party gives nothing to a member without one', async () => {
    const power = { ...ROLES.boss, party_kind: 'client' }
    const at = await place({ ...DOCUMENT, roles: { ...ROLES, power } })
    await newTemplate(app, owner, at.boss, at.projectId)
    const party = await newParty(app, at, 'client')
    const without = await memberOf(app, owner, at, { roles: ['power'] })
    const withOne = await memberOf(app, owner, at, { roles: ['power'], partyId: party })
    expect(await listed(withOne, at.projectId)).toEqual(['Örnek Şablon'])
    expect(await listed(without, at.projectId)).toEqual([])
    expect((await templateDraft(app, without.token, at.projectId)).outcome).toBe('forbidden')
  })

  it('a manager sees those of the project they manage, and neither renames nor removes', async () => {
    const at = await place()
    const id = await newTemplate(app, owner, at.admin, at.projectId, 'Benimki')
    const sibling = await newProject(app, at.boss, at.accountId)
    await install(app, at.boss, { ...at, projectId: sibling }, DOCUMENT)
    await newTemplate(app, owner, at.boss, sibling, 'Öteki projeninki')
    await addProjectMember(owner, sibling, at.admin.id, ['viewer'])
    expect(await listed(at.admin, at.projectId)).toEqual(['Benimki'])
    expect(await listed(at.admin, sibling)).toEqual([])
    expect(await inAccount(at.admin, at.accountId)).toEqual([])
    const { token } = at.admin
    expect((await templateRename(app, token, at.accountId, id)).outcome).toBe('not_found')
    expect((await templateRemove(app, token, at.accountId, id)).outcome).toBe('not_found')
    expect((await inAccount(at.boss, at.accountId)).toSorted()).toEqual([
      'Benimki',
      'Öteki projeninki',
    ])
  })

  it('the owner of another account learns nothing, not even with the id', async () => {
    const [at, other] = [await place(), await place()]
    const id = await newTemplate(app, owner, at.boss, at.projectId)
    const before = await storedTemplate(owner, id)
    expect(await answers(other.boss, at, id)).toEqual(nothing('not_found'))
    const { token } = other.boss
    for (const unknown of [id, randomUUID()]) {
      expect(await templateRename(app, token, other.accountId, unknown)).toMatchObject({
        ...{ outcome: 'template_gone', name: null, changed: null },
      })
      expect(await templateRemove(app, token, other.accountId, unknown)).toEqual({
        ...{ outcome: 'template_gone', changed: null },
      })
    }
    expect(await inAccount(other.boss, other.accountId)).toEqual([])
    expect(await storedTemplate(owner, id)).toEqual(before)
  })

  it('a template that names the project and belongs to another account is not in its list', async () => {
    const [at, other] = [await place(), await place()]
    await templateRow(owner, {
      ...{ accountId: other.accountId, projectId: at.projectId },
      ...{ by: other.boss.id, name: 'Yabancı' },
    })
    expect(await listed(at.admin, at.projectId)).toEqual([])
    expect(await listed(at.boss, at.projectId)).toEqual([])
  })

  it('a role taken away, a membership ended: nothing any more; the template stays with the owner', async () => {
    const at = await place()
    const id = await newTemplate(app, owner, at.admin, at.projectId)
    const second = await memberOf(app, owner, at, { roles: ['boss'] })
    await owner.query(
      `update project_member set role_keys = array['viewer'] where project_id = $1 and user_id = $2`,
      [at.projectId, at.admin.id],
    )
    await setProjectMemberActive(owner, at.projectId, second.id, false)
    expect(await answers(at.admin, at, id)).toEqual(nothing('forbidden', 'not_found'))
    expect(await answers(second, at, id)).toEqual(nothing('not_found'))
    const former = await addSecondOwner(app, owner, at.accountId)
    expect(await inAccount(former, at.accountId)).toHaveLength(1)
    await ownerRemove(app, at.boss.token, at.accountId, former.id)
    expect(await answers(former, at, id)).toEqual(nothing('not_found'))
    expect(await inAccount(at.boss, at.accountId)).toEqual(['Örnek Şablon'])
  })

  it.each(['suspended', 'closed'] as const)('nobody while the account is %s', async (status) => {
    const at = await place()
    const id = await newTemplate(app, owner, at.admin, at.projectId)
    await setAccountStatus(owner, at.accountId, status)
    for (const by of [at.boss, at.admin]) {
      expect(await answers(by, at, id)).toEqual(
        nothing('not_found', by === at.boss ? 'account_inactive' : 'not_found'),
      )
    }
    await setAccountStatus(owner, at.accountId, 'active')
    expect(await inAccount(at.boss, at.accountId)).toEqual(['Örnek Şablon'])
  })
})

describe('the project goes, the template stays', () => {
  it('in the bin: the manager sees nothing until it is opened again', async () => {
    const at = await place()
    await newTemplate(app, owner, at.admin, at.projectId)
    const { token } = at.boss
    expect((await projectDelete(app, token, at.accountId, at.projectId)).outcome).toBe('deleted')
    expect(await listed(at.admin, at.projectId)).toEqual([])
    expect(await save(at.boss, at.projectId, { name: 'Çöpten' })).toBe('not_found')
    expect(await inAccount(at.boss, at.accountId)).toEqual(['Örnek Şablon'])
    // It is no hindrance to closing the account, and there again when that is opened.
    expect((await accountClose(app, token, at.accountId)).outcome).toBe('closed')
    expect(await inAccount(at.boss, at.accountId)).toEqual([])
    expect((await accountReopen(app, token, at.accountId)).outcome).toBe('reopened')
    expect((await projectRestore(app, token, at.accountId, at.projectId)).outcome).toBe('restored')
    expect(await listed(at.admin, at.projectId)).toEqual(['Örnek Şablon'])
  })

  it('a demo project can be saved, and purging it takes nothing from the template', async () => {
    const at = await newFirm(app)
    const demo = await newDemo(app, at.boss, at.accountId)
    await install(app, at.boss, { ...at, projectId: demo }, DOCUMENT)
    const id = await newTemplate(app, owner, at.boss, demo)
    const before = await storedTemplate(owner, id)
    await owner.query(
      `update project set deleted_at = now() - interval '900 hours', deleted_by = created_by
        where id = $1`,
      [demo],
    )
    await purgeAll(app)
    expect((await owner.query('select 1 from project where id = $1', [demo])).rows).toEqual([])
    expect(await storedTemplate(owner, id)).toEqual(before)
    // They were only named as somebody of the project or of the account, and the account has them.
    expect(await accountTemplates(app, at.boss.token, at.accountId)).toMatchObject([
      { template_id: id, created_by_name: expect.any(String) as string },
    ])
  })

  it('somebody who is of the account and the project no more is not named', async () => {
    const at = await place()
    const stranger = await newUserWithSession(app)
    await templateRow(owner, {
      ...{ accountId: at.accountId, projectId: await demoRow(owner, at.boss.id, at.accountId) },
      ...{ by: stranger.id, name: 'Eski' },
    })
    expect(await accountTemplates(app, at.boss.token, at.accountId)).toMatchObject([
      { name: 'Eski', created_by_name: null },
    ])
  })
})

describe('another name and removal', () => {
  it('renames as the list has it; the same name again writes nothing', async () => {
    const at = await place()
    const id = await newTemplate(app, owner, at.admin, at.projectId, 'Eski Ad')
    await newTemplate(app, owner, at.admin, at.projectId, 'Dolu Ad')
    const rename = (name: string): Promise<Renamed> =>
      templateRename(app, at.boss.token, at.accountId, id, name)
    const renamed = await rename(' Yeni Ad ')
    const [, listedAs] = await accountTemplates(app, at.boss.token, at.accountId)
    expect(renamed).toEqual({ outcome: 'renamed', changed: true, ...listedAs })
    expect(listedAs?.name).toBe('Yeni Ad')
    expect(await rename('Yeni Ad')).toMatchObject({ outcome: 'renamed', changed: false })
    expect((await rename('Dolu Ad')).outcome).toBe('template_name_taken')
    expect((await rename('yeni ad')).outcome).toBe('renamed')
    expect(await storedTemplate(owner, id)).toMatchObject({
      name: 'yeni ad',
      saved_name: 'Eski Ad',
    })
  })

  it('removes once; the row stays, frozen, and says who and when', async () => {
    const at = await place()
    const id = await newTemplate(app, owner, at.admin, at.projectId)
    const remove = (): Promise<Removed> => templateRemove(app, at.boss.token, at.accountId, id)
    expect(await remove()).toEqual({ outcome: 'removed', changed: true })
    const row = await storedTemplate(owner, id)
    expect(row).toMatchObject({ deleted_by: at.boss.id, deleted_at: expect.any(String) as string })
    expect(await remove()).toEqual({ outcome: 'removed', changed: false })
    expect((await templateRename(app, at.boss.token, at.accountId, id)).outcome).toBe(
      'template_gone',
    )
    expect(await storedTemplate(owner, id)).toEqual(row)
    expect(await listed(at.admin, at.projectId)).toEqual([])
    expect(await inAccount(at.boss, at.accountId)).toEqual([])
  })
})

describe('what holds whatever the functions do', () => {
  it('no row goes away or becomes another one, for the owner of the tables either', async () => {
    const at = await place()
    const id = await newTemplate(app, owner, at.admin, at.projectId)
    const gone = await newTemplate(app, owner, at.admin, at.projectId, 'Kaldırılan')
    await templateRemove(app, at.boss.token, at.accountId, gone)
    const before = [await storedTemplate(owner, id), await storedTemplate(owner, gone)]
    for (const sql of [
      `delete from account_template where id = '${id}'`,
      `update account_template set document = '{}' where id = '${id}'`,
      `update account_template set saved_name = 'x' where id = '${id}'`,
      `update account_template set account_id = '${(await place()).accountId}' where id = '${id}'`,
      `update account_template set created_by = '${at.boss.id}' where id = '${id}'`,
      `update account_template set name = 'x' where id = '${gone}'`,
      `update account_template set deleted_at = null, deleted_by = null where id = '${gone}'`,
      'truncate account_template',
    ]) {
      await owner.query('begin')
      await owner.query('set local session_replication_role = replica')
      expect(await attempt(owner, sql), sql).toMatchObject({ code: 'QK001' })
      await owner.query('rollback')
    }
    const half = `update account_template set deleted_at = now() where id = '${id}'`
    await expect(owner.query(half)).rejects.toMatchObject({ code: '23514' })
    expect([await storedTemplate(owner, id), await storedTemplate(owner, gone)]).toEqual(before)
  })

  it('the application neither reads nor writes the table, nor runs what is kept inside', async () => {
    for (const sql of [
      'select 1 from account_template',
      `insert into account_template (id) values (uuidv7())`,
      `update account_template set name = 'x'`,
      'delete from account_template',
    ]) {
      await expect(app.query(sql), sql).rejects.toMatchObject({ code: '42501' })
    }
    for (const [name, args] of Object.entries(TEMPLATE_HELPERS)) {
      const types = args.replaceAll(/p_\w+ /g, '')
      const r = await owner.query<{ mine: boolean; everybodys: boolean }>(
        `select has_function_privilege($1, $2::regprocedure, 'execute') as mine,
                has_function_privilege('public', $2::regprocedure, 'execute') as everybodys`,
        [db.settings.app.user, `${name}(${types})`],
      )
      expect(r.rows, name).toEqual([{ mine: false, everybodys: false }])
    }
  })

  it('QK010 for what is missing or is no name, QK012 outside READ COMMITTED', async () => {
    const at = await installedFirm(app)
    const { token } = at.boss
    const { accountId, projectId } = at
    const id = randomUUID()
    for (const call of [
      () => templateDraft(app, null, projectId),
      () => templateDraft(app, token, null),
      () => templateSave(app, null, projectId),
      () => templateSave(app, token, null),
      () => templateSave(app, token, projectId, { id: null }),
      () => templateSave(app, token, projectId, { definition: null }),
      ...[null, '', '...', 'x'.repeat(121), 'a\u200Bb'].flatMap((name) => [
        () => templateSave(app, token, projectId, { name }),
        () => templateRename(app, token, accountId, id, name),
      ]),
      () => projectTemplates(app, null, projectId),
      () => projectTemplates(app, token, null),
      () => accountTemplates(app, null, accountId),
      () => accountTemplates(app, token, null),
      () => templateRename(app, null, accountId, id),
      () => templateRename(app, token, null, id),
      () => templateRename(app, token, accountId, null),
      () => templateRemove(app, null, accountId, id),
      () => templateRemove(app, token, null, id),
      () => templateRemove(app, token, accountId, null),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'QK010' })
    }
    for (const call of [
      () => templateSave(app, token, projectId),
      () => templateRename(app, token, accountId, id),
      () => templateRemove(app, token, accountId, id),
    ]) {
      await app.query('begin isolation level repeatable read')
      await expect(call()).rejects.toMatchObject({ code: READ_COMMITTED_REQUIRED })
      await app.query('rollback')
    }
  })
})
