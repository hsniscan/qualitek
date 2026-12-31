// Company templates over HTTP on a real database and the repository's own packages (decision 0033, F4 to
// F6, F9 to F11): what is saved and answered, who is refused and how, what the log keeps to itself. What the
// database promises on its own is in db/tests/templates.test.ts and template-races.test.ts.
import { randomUUID } from 'node:crypto'
import { validateDefinition, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { MAX_DEFINITION_BYTES } from '../../packages/install-compute.ts'
import { createRateLimiter } from '../../packages/rate-limit.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { call, captureLogger } from '../../test-support/fakes.ts'
import { query, type Place } from '../../test-support/people-db.ts'
import {
  ask,
  codeIn,
  crewOf,
  dataIn,
  documentsOf,
  forceDefinition,
  readyPlace,
  type Answer,
  type Crew,
  type Who,
} from '../../test-support/table-projects.ts'
import { TEMPLATE_REQUEST_LIMIT } from './routes.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()
const packages = packagesDeps(loadCatalog())
/** The tests save more often than a person may in an hour. */
const templateLimiter = createRateLimiter({ now: () => 0, limit: 1000 })
let app: Hono
let place: Place
let crew: Crew
/** The owner of another account. */
let other: Place

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages, logger: log.logger, projects: { templateLimiter } }).app
  place = await readyPlace(app)
  crew = await crewOf(app, h.db, place)
  other = await readyPlace(app)
})
afterAll(async () => {
  await h?.close()
})

const save = (by: Who, body: object, projectId = place.projectId): Promise<Answer> =>
  ask(app, by, projectId, '/templates', { id: randomUUID(), ...body })
async function onAccount(
  { user }: Who,
  path = '',
  body?: object,
  accountId = place.accountId,
): Promise<Answer> {
  const res = await call(app, `/api/accounts/${accountId}/templates${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    cookie: user.cookie,
    ...(body === undefined ? {} : { body }),
  })
  return [res.status, (await res.json()) as Answer[1]]
}
interface Told {
  readonly id: string
  readonly name: string
}
const templateIn = (answer: Answer): Told => (dataIn(answer) as { template: Told }).template
const namesIn = (answer: Answer): readonly string[] =>
  (dataIn(answer) as { templates: readonly Told[] }).templates.map((t) => t.name)
const detailsIn = ([, body]: Answer): unknown =>
  (body['error'] as { readonly details?: unknown }).details
const nameOf = async ({ user }: Who): Promise<string | undefined> =>
  (
    await query<{ name: string }>(
      harness().db,
      'select display_name as name from app_user where id = $1',
      [user.id],
    )
  )[0]?.name

describe('a project is saved as a template', () => {
  it('201, then 200 for the same request; a definition in the body is not looked at', async () => {
    const id = randomUUID()
    const body = { id, name: '  Tersane düzeni ', document: { roles: {} } }
    const first = await save(crew.manager, body)
    expect(first[0]).toBe(201)
    const template = {
      ...{ id, name: 'Tersane düzeni', createdBy: await nameOf(crew.manager) },
      createdAt: expect.stringMatching(/^\d{4}-.*Z$/) as string,
    }
    expect(dataIn(first)).toEqual({ template })
    const again = await save(crew.manager, body)
    expect(again).toEqual([200, first[1]])
    expect(codeIn(await save(crew.manager, { id, name: 'Başka ad' }))).toBe('409 conflict')
    expect(codeIn(await save(place, { name: 'Tersane düzeni' }))).toBe('409 template_name_taken')

    const [stored] = await query<{ document: JsonObject }>(
      harness().db,
      'select document from account_template where id = $1',
      [id],
    )
    const source = (await documentsOf(harness().db, place.projectId)).at(-1) ?? {}
    expect(stored?.document).toEqual({
      ...source,
      project: { ...(source['project'] as JsonObject), name: '-', parties: [] },
      // Of the site this project is built on (decision 0033 §2).
      data_sources: (source['data_sources'] as readonly JsonObject[]).map((from) =>
        Object.fromEntries(Object.entries(from).filter(([key]) => key !== 'location')),
      ),
    })
    const problems = validateDefinition(stored?.document ?? {}).filter((p) => p.kind !== 'info')
    expect(problems).toEqual([])

    const inProject = await ask(app, crew.manager, place.projectId, '/templates')
    expect(dataIn(inProject)).toEqual({ templates: [template] })
    const [project] = await query<{ name: string }>(
      harness().db,
      'select name from project where id = $1',
      [place.projectId],
    )
    expect(dataIn(await onAccount(place))).toEqual({
      templates: [
        {
          ...{ ...template, sourceProjectName: project?.name },
          packages: ['core', 'piping', 'welding'].map((key) => ({
            id: key,
            version: expect.stringMatching(/^\d+\.\d+\.\d+$/) as string,
            label: { tr: expect.any(String) as string, en: expect.any(String) as string },
          })),
        },
      ],
    })
  })

  it('the owner gives another name and removes; asked again the answer is the same', async () => {
    const { id } = templateIn(await save(place, { name: 'Eski ad' }))
    const renamed = await onAccount(place, `/${id}/rename`, { name: ' Yeni ad ' })
    expect(renamed[0]).toBe(200)
    const [listed] = (dataIn(await onAccount(place)) as { templates: readonly Told[] }).templates
    expect(templateIn(renamed)).toEqual(listed)
    expect(listed).toMatchObject({ id, name: 'Yeni ad' })
    expect(codeIn(await onAccount(place, `/${id}/rename`, { name: 'Tersane düzeni' }))).toBe(
      '409 template_name_taken',
    )
    for (let i = 0; i < 2; i += 1) {
      const removed = await onAccount(place, `/${id}/remove`, {})
      expect([removed[0], dataIn(removed)]).toEqual([200, {}])
    }
    expect(namesIn(await onAccount(place))).not.toContain('Yeni ad')
    const rename = await onAccount(place, `/${id}/rename`, { name: 'Bir daha' })
    expect(codeIn(rename)).toBe('409 template_gone')
  })

  it('a name that is none names the field', async () => {
    const { id } = templateIn(await save(place, { name: 'Sınama' }))
    for (const [name, rule] of [
      [undefined, 'required'],
      ['  ', 'required'],
      ['x'.repeat(121), 'too_long'],
      ['...', 'invalid_characters'],
    ] as const) {
      const fields = [{ field: 'name', rule }]
      for (const answer of [
        await save(place, { name }),
        await onAccount(place, `/${id}/rename`, { name }),
      ]) {
        expect(codeIn(answer)).toBe('400 validation_failed')
        expect(detailsIn(answer)).toEqual({ fields })
      }
    }
    expect(detailsIn(await save(place, { id: 'x', name: 'Ad' }))).toEqual({
      fields: [{ field: 'id', rule: 'invalid' }],
    })
  })
})

describe('who is refused', () => {
  it('a member who may not change the roles, the owner of another account, a manager in the account', async () => {
    const { id } = templateIn(await save(crew.manager, { name: 'Yönetici şablonu' }))
    const { projectId } = place
    for (const [by, code, inAccount] of [
      [crew.builder, '403 forbidden', '404 not_found'],
      [crew.sub, '403 forbidden', '404 not_found'],
      [other, '404 not_found', '404 not_found'],
      [crew.manager, null, '404 not_found'],
    ] as const) {
      if (code !== null) {
        expect(codeIn(await save(by, { name: 'Olmaz' }))).toBe(code)
        expect(codeIn(await ask(app, by, projectId, '/templates'))).toBe(code)
      }
      expect(codeIn(await onAccount(by))).toBe(inAccount)
      expect(codeIn(await onAccount(by, `/${id}/rename`, { name: 'Olmaz' }))).toBe(inAccount)
      expect(codeIn(await onAccount(by, `/${id}/remove`, {}))).toBe(inAccount)
    }
    // In their own account the id of another one is that of a template that never was.
    for (const unknown of [id, randomUUID()]) {
      const mine = other.accountId
      expect(codeIn(await onAccount(other, `/${unknown}/rename`, { name: 'Ad' }, mine))).toBe(
        '409 template_gone',
      )
      expect(codeIn(await onAccount(other, `/${unknown}/remove`, {}, mine))).toBe(
        '409 template_gone',
      )
    }
    expect(namesIn(await onAccount(other, '', undefined, other.accountId))).toEqual([])
    expect(namesIn(await onAccount(place))).toContain('Yönetici şablonu')
  })

  it('an archived project, and an account that is not active', async () => {
    const at = await readyPlace(app)
    const set = (table: 'project' | 'account', status: string, id: string): Promise<unknown> =>
      query(harness().db, `update ${table} set status = $1 where id = $2`, [status, id])
    await save(at, { name: 'Kalan' }, at.projectId)
    await set('project', 'archived', at.projectId)
    expect(codeIn(await save(at, { name: 'Olmaz' }, at.projectId))).toBe('409 project_archived')
    expect(namesIn(await ask(app, at, at.projectId, '/templates'))).toEqual(['Kalan'])
    await set('account', 'suspended', at.accountId)
    for (const answer of [
      await onAccount(at, '', undefined, at.accountId),
      await onAccount(at, `/${randomUUID()}/remove`, {}, at.accountId),
    ]) {
      expect(codeIn(answer)).toBe('409 account_inactive')
    }
  })

  it('one request too many in an hour, and a second one at the same time', async () => {
    expect(TEMPLATE_REQUEST_LIMIT).toBe(20)
    const limiter = createRateLimiter({ now: () => 0, limit: 1 })
    const limited = harness().app({ packages, projects: { templateLimiter: limiter } }).app
    const send = (name: string): Promise<Answer> =>
      ask(limited, other, other.projectId, '/templates', { id: randomUUID(), name })
    expect((await send('Bir'))[0]).toBe(201)
    expect(codeIn(await send('İki'))).toBe('429 rate_limited')
    const both = await Promise.all(
      ['Üç', 'Dört'].map((name) => save(other, { name }, other.projectId)),
    )
    expect(both.map(codeIn).toSorted()).toEqual(['201', '503 service_busy'])
  })
})

describe('a definition no project could start with is not saved', () => {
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
    [
      'definition_too_large',
      (d) => {
        const project = d['project'] as JsonObject
        const installed = project['packages'] as JsonObject
        const label = { tr: 'x'.repeat(MAX_DEFINITION_BYTES), en: 'x' }
        const core = { ...(installed['core'] as JsonObject), label }
        return { ...d, project: { ...project, packages: { ...installed, core } } }
      },
    ],
  ])('%s', async (code, change) => {
    const at = await readyPlace(app)
    const definition = (await documentsOf(harness().db, at.projectId)).at(-1) ?? {}
    await forceDefinition(harness().db, at, change(definition))
    const answer = await save(at, { name: 'Olmaz' }, at.projectId)
    expect(codeIn(answer)).toBe('422 template_rejected')
    expect(detailsIn(answer)).toEqual({ problems: [{ code }] })
    expect(namesIn(await onAccount(at, '', undefined, at.accountId))).toEqual([])
  })
})

it('the log says who and which, never the name of a template', () => {
  const lines = log.lines.map((line) => JSON.parse(line) as { readonly message: string })
  const messages = new Set(lines.map(({ message }) => message))
  for (const message of ['saved', 'replayed', 'renamed', 'removed', 'rejected']) {
    expect(messages).toContain(`template ${message}`)
  }
  // Twice removed, once done.
  expect(lines.filter(({ message }) => message === 'template removed')).toHaveLength(1)
  for (const name of ['Tersane düzeni', 'Yeni ad', 'Yönetici şablonu']) {
    expect(log.text()).not.toContain(name)
  }
})
