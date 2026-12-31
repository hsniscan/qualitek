// Starting a project with a company template, over HTTP on a real database and the repository's own packages
// (decision 0033, F1, F3, F7, F8, F10 to F14): what the new project has and has not, that it is one
// installation like any other, and who and what is refused. What the database promises on its own is in
// db/tests/template-install.test.ts and template-races.test.ts.
import { randomUUID, type UUID } from 'node:crypto'
import { validateDefinition, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { createRateLimiter } from '../../packages/rate-limit.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { cardDesigner, hide } from '../../test-support/card-projects.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { postDemo, smallSample } from '../../test-support/demo-projects.ts'
import { call, captureLogger } from '../../test-support/fakes.ts'
import {
  postInstall,
  postRevert,
  projectRows,
  retire,
  viewProject,
} from '../../test-support/installs.ts'
import { inviteTo, query, type Place } from '../../test-support/people-db.ts'
import { asOwner, newProject } from '../../test-support/projects.ts'
import {
  ask,
  codeIn,
  crewOf,
  dataIn,
  designer,
  documentsOf,
  forceDefinition,
  newWeld,
  PAINT,
  readyPlace,
  writer,
  type Answer,
  type Crew,
  type Who,
} from '../../test-support/table-projects.ts'

const ALL = ['core', 'welding', 'piping']

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()
const many = (): ReturnType<typeof createRateLimiter> =>
  createRateLimiter({ now: () => 0, limit: 1000 })
let app: Hono
let place: Place
let crew: Crew
/** Saved from `place` as packages made it. */
let plain: string

beforeAll(async () => {
  h = await createDbHarness()
  const packages = { ...packagesDeps(loadCatalog()), limiter: many() }
  const projects = { templateLimiter: many(), tableLimiter: many(), sample: smallSample() }
  app = h.app({ packages, logger: log.logger, projects }).app
  place = await readyPlace(app)
  crew = await crewOf(app, h.db, place)
  plain = await saved(place, 'Yalın düzen')
})
afterAll(async () => {
  await h?.close()
})
/** An account has so many projects and no more: those of a test go with it. */
afterEach(async () => {
  await retire(harness().db, place)
})

async function saved(at: Place, name: string): Promise<string> {
  const id = randomUUID()
  dataIn(await ask(app, at, at.projectId, '/templates', { id, name }))
  return id
}
const fresh = (at: Place = place, name = 'Yeni Proje'): Promise<string> =>
  newProject(app, at.user, at.accountId, name)
const apply = (
  projectId: string,
  templateId: string,
  id = randomUUID(),
  by: Who = place,
): Promise<Answer> => ask(app, by, projectId, '/install/template', { id, templateId })
const onTemplate = async (id: string, what: string, body: object): Promise<number> =>
  (
    await call(app, `/api/accounts/${place.accountId}/templates/${id}/${what}`, {
      ...{ cookie: place.user.cookie, body },
    })
  ).status
const installIn = (answer: Answer): { readonly id: string } =>
  dataIn(answer)['install'] as { readonly id: string }
const inForce = async (projectId: string): Promise<JsonObject> => {
  const { currentDefinitionId, versions } = await projectRows(harness().db, projectId)
  return versions.find((v) => v.id === currentDefinitionId)?.document as JsonObject
}
const untouched = async (projectId: string): Promise<void> => {
  const rows = await projectRows(harness().db, projectId)
  expect(rows).toMatchObject({ currentDefinitionId: null, versions: [], patches: [] })
  expect(rows.operations).toEqual([])
}
const settled = async (response: Promise<Response>): Promise<string> => {
  const res = await response
  const { error } = (await res.json()) as { readonly error: { readonly code: string } | null }
  return error === null ? String(res.status) : `${String(res.status)} ${error.code}`
}

describe('the new project', () => {
  it('has the arrangement of its source, and none of its data or people', async () => {
    const at = await readyPlace(app)
    const people = await crewOf(app, harness().db, at)
    const own = designer(app, at, at)
    await newWeld(writer(app, at, people.builder), people.us)
    await own.add(PAINT)
    await own.edit('piping_class', { closed: ['pc_02'] })
    await own.place('welders', {
      added: [{ group: 'Dolgu', label: 'Welder 1', after: 'welders[1]' }],
    })
    await own.archive('noi_no')
    await own.arrange({ hidden: ['wps'] })
    await cardDesigner(app, at, at).arrange((draft) => {
      hide(draft, 'weld_type')
    })
    const names = { tr: 'Saha şefi', en: 'Site chief' }
    const rename = {
      id: randomUUID(),
      baseVersionId: (await projectRows(harness().db, at.projectId)).currentDefinitionId,
      change: { kind: 'rename', role: 'ndt_contractor', label: names, description: names },
    }
    const shown = dataIn(
      await ask(app, at, at.projectId, '/roles/change', { ...rename, confirmed: null }),
    )
    dataIn(
      await ask(app, at, at.projectId, '/roles/change', { ...rename, confirmed: shown['seen'] }),
    )
    await inviteTo(at, people.us, { roleKeys: ['subcon_quality'] })

    const templateId = await saved(at, 'Tersane')
    const source = await inForce(at.projectId)
    const projectId = await fresh(at, 'İkinci Hat')
    const answer = await apply(projectId, templateId, randomUUID(), at)
    expect(answer[0]).toBe(201)

    const definition = await inForce(projectId)
    expect(definition).toEqual({
      ...source,
      project: { ...(source['project'] as JsonObject), name: 'İkinci Hat', parties: [] },
      data_sources: (source['data_sources'] as readonly JsonObject[]).map((from) =>
        Object.fromEntries(Object.entries(from).filter(([key]) => key !== 'location')),
      ),
    })
    expect(validateDefinition(definition).filter((p) => p.kind !== 'info')).toEqual([])
    // Not vacuous: everything that was arranged is in it.
    const text = JSON.stringify(definition)
    for (const word of ['Paint', 'Dolgu', 'Saha şefi', 'archive', 'card_layout']) {
      expect(text, word).toContain(word)
    }

    const [counts] = await query<Record<string, number>>(
      harness().db,
      `select ${[
        ...['record', 'party', 'invitation', 'record_change', 'view_preference'],
        ...['sequence_counter', 'project_member', 'definition_version', 'operation'],
      ]
        .map((t) => `(select count(*)::int from ${t} where project_id = $1) as ${t}`)
        .join(', ')}`,
      [projectId],
    )
    expect(counts).toEqual({
      ...{ record: 0, party: 0, invitation: 0, record_change: 0, view_preference: 0 },
      ...{ sequence_counter: 0, project_member: 1, definition_version: 1, operation: 1 },
    })
    const { members } = await projectRows(harness().db, projectId)
    expect(members.map((m) => m.user_id)).toEqual([at.user.id])
  })

  it('is answered and written as one installation, that says which template it was', async () => {
    const projectId = await fresh()
    const id = randomUUID()
    const answer = await apply(projectId, plain, id)
    expect(answer[0]).toBe(201)
    const packages = ALL.map((key) => expect.objectContaining({ id: key }) as unknown)
    expect(dataIn(answer)).toEqual({
      install: { id, createdAt: expect.any(String) as string, packages },
      project: expect.objectContaining({
        ...{ id: projectId, name: 'Yeni Proje', setupPending: false, remainingInstalls: 4 },
        packages,
      }) as unknown,
    })
    const { versions, patches, operations, members } = await projectRows(harness().db, projectId)
    expect(versions).toMatchObject([{ source: 'template', parent_id: null }])
    expect(patches).toMatchObject([{ id, status: 'applied', base_version_id: null }])
    expect(patches[0]?.impact).toMatchObject({
      template: { id: plain, name: 'Yalın düzen' },
      rolesGranted: members[0]?.role_keys,
    })
    expect(patches[0]?.impact).not.toHaveProperty('packages')
    expect(operations).toMatchObject([{ source_ref: `definition_patch:${id}` }])
  })

  it('stays as it is when the template gets another name or is removed', async () => {
    const templateId = await saved(place, 'Geçici')
    const projectId = await fresh()
    expect((await apply(projectId, templateId))[0]).toBe(201)
    const before = await projectRows(harness().db, projectId)
    expect(await onTemplate(templateId, 'rename', { name: 'Başka' })).toBe(200)
    expect(await onTemplate(templateId, 'remove', {})).toBe(200)
    expect(await projectRows(harness().db, projectId)).toEqual(before)
    // Remembered or not, whoever starts another project is asked again.
    const next = await fresh()
    expect(codeIn(await apply(next, templateId))).toBe('409 template_gone')
    await untouched(next)
  })
})

describe('the same request again', () => {
  it('has its first answer, although the template is gone; the id is good for nothing else', async () => {
    const templateId = await saved(place, 'Yinelenen')
    const projectId = await fresh()
    const id = randomUUID()
    const first = await apply(projectId, templateId, id)
    expect(first[0]).toBe(201)
    expect(await onTemplate(templateId, 'remove', {})).toBe(200)
    expect(await apply(projectId, templateId, id)).toEqual([200, first[1]])
    expect((await projectRows(harness().db, projectId)).versions).toHaveLength(1)

    expect(codeIn(await apply(projectId, plain, id))).toBe('409 conflict')
    expect(codeIn(await apply(projectId, plain))).toBe('409 already_installed')
    expect(await settled(postInstall(app, place.user, projectId, ALL, id))).toBe('409 conflict')
    // Nor does a template take the id of an installation of packages.
    const other = await fresh()
    const packages = randomUUID()
    expect(await settled(postInstall(app, place.user, other, ALL, packages))).toBe('201')
    expect(codeIn(await apply(other, plain, packages))).toBe('409 conflict')
    // The id is used in another project.
    const third = await fresh()
    expect(codeIn(await apply(third, plain, id))).toBe('409 conflict')
    await untouched(third)
  })

  it('two at once: one of them starts it', async () => {
    const projectId = await fresh()
    const both = await Promise.all([apply(projectId, plain), apply(projectId, plain)])
    expect(both.map(codeIn).toSorted()).toEqual(['201', '503 service_busy'])
    expect((await projectRows(harness().db, projectId)).versions).toHaveLength(1)
  })
})

it('is undone like packages and uses up one of the five; packages or a template come after it', async () => {
  const projectId = await fresh()
  const start = async (turn: number): Promise<UUID> => {
    if (turn % 2 === 1) return installIn(await apply(projectId, plain)).id as UUID
    const id = randomUUID()
    expect(await settled(postInstall(app, place.user, projectId, ALL, id))).toBe('201')
    return id
  }
  for (let turn = 1; turn <= 4; turn += 1) {
    const id = await start(turn)
    const { install } = await viewProject(app, place.user, projectId)
    expect(install).toMatchObject({ id, remainingInstalls: 5 - turn, canRevert: true })
    // The page asks about the template, or about the packages.
    expect(install?.fromTemplate).toBe(turn % 2 === 1 ? true : undefined)
    expect(await settled(postRevert(app, place.user, projectId, id))).toBe('201')
    const rows = await projectRows(harness().db, projectId)
    expect(rows.currentDefinitionId).toBeNull()
    expect(rows.members.map((m) => m.role_keys)).toEqual([[]])
    if (turn === 1) {
      expect(codeIn(await apply(projectId, plain, id))).toBe('409 install_reverted')
    }
  }
  const last = await start(5)
  expect(await settled(postRevert(app, place.user, projectId, last))).toBe(
    '409 revert_limit_reached',
  )
  await asOwner(harness().db, [
    ['update project set current_definition_id = null where id = $1', [projectId]],
  ])
  expect(codeIn(await apply(projectId, plain))).toBe('409 install_limit_reached')
})

describe('who and what is refused', () => {
  it('whoever does not own the account, and a template that is not of it', async () => {
    const projectId = await fresh()
    const other = await readyPlace(app)
    expect(codeIn(await apply(place.projectId, plain, undefined, crew.manager))).toBe(
      '403 forbidden',
    )
    expect(codeIn(await apply(projectId, plain, undefined, other))).toBe('404 not_found')
    const theirs = await fresh(other)
    for (const id of [plain, randomUUID()]) {
      expect(codeIn(await apply(theirs, id, undefined, other))).toBe('409 template_gone')
    }
    await untouched(theirs)
    const invalid = await ask(app, place, projectId, '/install/template', { document: {} })
    expect(codeIn(invalid)).toBe('400 validation_failed')
    expect(invalid[1]['error']).toMatchObject({
      details: {
        fields: [
          { field: 'id', rule: 'invalid' },
          { field: 'templateId', rule: 'invalid' },
        ],
      },
    })
  })

  it('an archived project, a deleted one and a demo project', async () => {
    const projectId = await fresh()
    await asOwner(harness().db, [
      [`update project set status = 'archived' where id = $1`, [projectId]],
    ])
    expect(codeIn(await apply(projectId, plain))).toBe('409 project_archived')
    await asOwner(harness().db, [
      [
        `update project set status = 'active', deleted_at = now(), deleted_by = created_by
          where id = $1`,
        [projectId],
      ],
    ])
    expect(codeIn(await apply(projectId, plain))).toBe('404 not_found')
    const demo = await postDemo(app, place)
    expect(codeIn(await apply(demo.project.id, plain))).toBe('409 demo_project')
  })

  it.each<[string, (definition: JsonObject) => JsonObject]>([
    ['invalid_definition', (d) => ({ ...d, workflows: { broken: {} } })],
    [
      'no_admin_role',
      (d) => ({
        ...d,
        roles: Object.fromEntries(
          Object.entries(d['roles'] as JsonObject).map(([key, role]) => [
            key,
            { ...(role as JsonObject), definition: 'view' },
          ]),
        ),
      }),
    ],
  ])('a template that the rules of today do not take: %s', async (code, change) => {
    const id = randomUUID()
    const [row] = await query<{ document: JsonObject }>(
      harness().db,
      'select document from account_template where id = $1',
      [plain],
    )
    await asOwner(harness().db, [
      [
        `insert into account_template (id, account_id, name, document, schema_version, saved_name,
                                       source_project_id, source_project_name, created_by)
         select $1, account_id, $2, $3, schema_version, $2, source_project_id, source_project_name,
                created_by from account_template where id = $4`,
        [id, code, JSON.stringify(change(row?.document ?? {})), plain],
      ],
    ])
    const projectId = await fresh()
    // The second one is answered from what is remembered.
    for (let i = 0; i < 2; i += 1) {
      const answer = await apply(projectId, id)
      expect(codeIn(answer)).toBe('422 template_rejected')
      expect(answer[1]['error']).toMatchObject({ details: { problems: [{ code }] } })
    }
    await untouched(projectId)
    // What is remembered is told to nobody it is not of.
    const other = await readyPlace(app)
    const theirs = await fresh(other)
    expect(codeIn(await apply(theirs, id, undefined, other))).toBe('409 template_gone')
  })
})

describe('the columns that had been taken away in the source', () => {
  type Gone = { readonly field: string; readonly at: string | null; readonly by: string | null }
  it('are listed without when and who, after those of this project; and come back', async () => {
    const at = await readyPlace(app)
    await designer(app, at, at).archive('noi_no')
    const templateId = await saved(at, 'Arşivli')
    const projectId = await fresh(at)
    expect((await apply(projectId, templateId, randomUUID(), at))[0]).toBe(201)
    const own = designer(app, { projectId }, at)
    const list = async (): Promise<readonly Gone[]> =>
      dataIn(await own.archived())['columns'] as readonly Gone[]
    expect(await list()).toMatchObject([{ field: 'noi_no', at: null, by: null }])

    const { field } = await own.add(PAINT)
    await own.archive(field)
    const [here, came] = await list()
    expect(here).toMatchObject({ field, at: expect.any(String) as string })
    expect(here?.by).toEqual(expect.any(String))
    expect(came).toMatchObject({ field: 'noi_no', at: null, by: null })

    const back = await own.restore('noi_no')
    expect((await list()).map((c) => c.field)).toEqual([field])
    expect((await own.revert(back.id))[0]).toBe(201)
    // Now this project has taken it away.
    const [last] = await list()
    expect(last).toMatchObject({ field: 'noi_no', at: expect.any(String) as string })
  })

  it('one without a change is still broken data where no template is in force', async () => {
    const at = await readyPlace(app)
    await designer(app, at, at).archive('noi_no')
    const archived = (await documentsOf(harness().db, at.projectId)).at(-1) ?? {}
    const other: Place = { ...at, projectId: await fresh(at) }
    // Begun with a template once, but that was undone.
    const templateId = await saved(at, 'Geri alınan')
    const { id } = installIn(await apply(other.projectId, templateId, randomUUID(), at))
    expect(await settled(postRevert(app, at.user, other.projectId, id))).toBe('201')
    expect(await settled(postInstall(app, at.user, other.projectId, ALL))).toBe('201')
    await forceDefinition(harness().db, other, archived)
    expect(codeIn(await designer(app, other, at).archived())).toBe('500 internal_error')
  })
})

it('the log says which template, never its name', () => {
  const lines = log.lines.map((line) => JSON.parse(line) as Record<string, unknown>)
  expect(lines).toContainEqual(
    expect.objectContaining({ message: 'template install', templateId: plain }),
  )
  expect(lines.some((l) => l['message'] === 'template install rejected')).toBe(true)
  expect(log.text()).not.toContain('Yalın düzen')
})
