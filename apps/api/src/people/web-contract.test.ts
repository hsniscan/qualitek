// The server's answers through the page's own client (apps/web/src/api): its schemas are what the
// screens read, and an answer they do not know becomes unknown_error. Imported by path, in a test
// only, as revert.db.test.ts does with the database tests' lists: neither app depends on the other.
import type { DefinitionLevel } from '@qualitek/engine'
import { describe, expect, it } from 'vitest'
import { createApiClient } from '../../../web/src/api/api-client.ts'
import {
  ACCOUNT_EVENT_ACTIONS,
  CLOSED_PREVIEW_STATES as PAGE_PREVIEW_STATES,
  INVITATION_STATES,
  isServerErrorCode,
  PARTY_KINDS as PAGE_PARTY_KINDS,
  PEOPLE_LEVELS as PAGE_LEVELS,
  type ApiResult,
} from '../../../web/src/api/contract.ts'
import { DEFINITION_LEVELS as PAGE_DEFINITION_LEVELS } from '../../../web/src/api/projects-client.ts'
import { call } from '../test-support/fakes.ts'
import {
  ACCOUNT,
  answering,
  AT,
  COOKIE,
  eventRowOf,
  INVITATION,
  INVITED,
  invitationRowOf,
  MEMBER,
  OTHER,
  PARTY,
  peopleFixture,
  personRowOf,
  previewRowOf,
  PROJECT,
  USER,
  VERSION,
  WRITES,
  type FixtureOptions,
  type WriteRoute,
} from '../test-support/people.ts'
import {
  SAMPLE_AREA,
  SAMPLE_ROLES,
  SAMPLE_TYPE,
  sampleDefinition,
  sampleRole,
} from '../test-support/sample-definition.ts'
import { TEST_CATALOG } from '../test-support/packages.ts'
import { pageOf, type Page } from '../test-support/web-page.ts'
import { FAILURE_ANSWERS, OUTCOMES, type Failure } from './outcomes.ts'
import { CLOSED_PREVIEW_STATES, createPgPeopleStore, type Queryable } from './people-store.ts'
import { PARTY_KINDS, PEOPLE_LEVELS } from './views.ts'

const LABEL = { tr: 'Örnek', en: 'Sample' }
const KEY = Buffer.alloc(32, 9).toString('base64url')

const page = (options: FixtureOptions = {}): Page => pageOf(peopleFixture(options).app, COOKIE)

/** The page with the real store on a query that always gives these rows. */
const pageWithRows = (rows: readonly object[]): Page => {
  const query = (() => Promise.resolve({ rows })) as unknown as Queryable['query']
  return page({ people: createPgPeopleStore({ query }) })
}

const role = { roleKeys: ['sample_role'], partyId: PARTY }
const memberChange = { memberId: MEMBER, ...role, expectActive: true }
const party = { name: 'Örnek Taşeron', kind: 'subcontractor' } as const

describe('answers the page can read', () => {
  it.each<[string, (p: Page) => Promise<ApiResult<unknown>>, string, string]>([
    ['addParty', (p) => p.addParty(PROJECT, { id: PARTY, ...party }), 'app_party_add', 'created'],
    [
      'updateParty',
      (p) => p.updateParty(PROJECT, { partyId: PARTY, ...party }),
      'app_party_update',
      'updated',
    ],
    [
      'invite',
      (p) => p.invite(PROJECT, { id: INVITATION, email: INVITED, ...role }),
      'app_invitation_create',
      'created',
    ],
    [
      'invite again',
      (p) => p.invite(PROJECT, { id: INVITATION, email: INVITED, ...role }),
      'app_invitation_create',
      'replayed',
    ],
    [
      'revokeInvitation',
      (p) => p.revokeInvitation(PROJECT, INVITATION),
      'app_invitation_revoke',
      'revoked',
    ],
    [
      'updateMember',
      (p) => p.updateMember(PROJECT, memberChange),
      'app_project_member_set',
      'updated',
    ],
    [
      'deactivateMember',
      (p) => p.deactivateMember(PROJECT, MEMBER),
      'app_project_member_deactivate',
      'deactivated',
    ],
    ['joinProject', (p) => p.joinProject(PROJECT, role), 'app_project_join', 'joined'],
  ])('%s', async (_name, ask, fn, outcome) => {
    const result = await ask(page({ answers: [answering(fn, outcome)] }))
    expect(result).toMatchObject({ ok: true })
  })

  it('the people of a project, whole', async () => {
    const f = peopleFixture({
      answers: [
        {
          when: /app_project_invitations/,
          rows: INVITATION_STATES.map((state) => invitationRowOf({ state, email: null })),
        },
      ],
    })
    const read = await pageOf(f.app, COOKIE).projectPeople(PROJECT)
    // What the page read is all the server sent: no field under a name the page does not know.
    const sent = (await (
      await call(f.app, `/api/projects/${PROJECT}/people`, { cookie: COOKIE })
    ).json()) as { data: unknown }
    expect(read).toEqual({ ok: true, data: sent.data })
  })

  it.each(['owner', 'manager', null])(
    'the project page, with the people level %s',
    async (level) => {
      const project = {
        id: PROJECT,
        account_id: ACCOUNT,
        name: 'Proje Bir',
        code: null,
        timezone: 'UTC',
        status: 'active',
        current_definition_id: null,
        created_at: AT,
        packages: null,
        installs: 0,
        install_id: null,
        install_created_at: null,
      }
      const p = page({
        people: { projectLevel: () => Promise.resolve(level as 'owner' | 'manager' | null) },
        answers: [{ when: /from "project"/, rows: [project] }],
      })
      expect(await p.project(PROJECT)).toMatchObject({
        ok: true,
        data: { access: { peopleLevel: level } },
      })
    },
  )

  it('the permissions on the project page, as the server sends them', async () => {
    const project = {
      ...{ id: PROJECT, account_id: ACCOUNT, name: 'Proje Bir', code: null, timezone: 'UTC' },
      ...{ status: 'active', current_definition_id: null, created_at: AT, packages: null },
      ...{ installs: 0, install_id: null, install_created_at: null },
    }
    const answers = [
      { when: /from "project"/, rows: [project] },
      {
        when: /^select document from definition_version/,
        rows: [{ document: sampleDefinition() }],
      },
    ]
    const permissions = {
      definition: 'edit',
      manageRoles: true,
      modules: [SAMPLE_AREA],
      actions: { [SAMPLE_TYPE]: ['read', 'export'] },
    }
    expect(await page({ answers }).project(PROJECT)).toMatchObject({
      ok: true,
      data: { access: { permissions } },
    })
    // In an archived project too: they are the rights of the roles, and that nothing can be written
    // there now is what the status says (decision 0014 §15).
    const archived = await page({
      answers: [
        { when: /from "project"/, rows: [{ ...project, status: 'archived' }] },
        ...answers.slice(1),
      ],
      scope: { projectStatus: 'archived' },
    }).project(PROJECT)
    expect(archived).toMatchObject({
      ok: true,
      data: { project: { status: 'archived' }, access: { permissions } },
    })
    // Before anything is installed there is nothing to permit, and the page is told nothing.
    const empty = await page({
      answers,
      scope: { hasDefinition: false, definitionVersionId: null },
    }).project(PROJECT)
    expect(empty.ok && 'permissions' in empty.data.access).toBe(false)
    expect(empty.ok).toBe(true)
  })

  it('the menu on the project page, as the server sends it', async () => {
    const packages = {
      top: { version: '1.0.0', kind: 'discipline', label: LABEL },
      base: { version: '1.0.0', kind: 'discipline', label: LABEL },
    }
    // The other way round than by id: the order of the catalog has to be what is seen.
    const catalog = { ...TEST_CATALOG, order: ['top', 'middle', 'base'] }
    const area = (of: string, order: number): object => ({
      ...{ label: LABEL, package: of, order },
      menu: [`${of}_grid`],
    })
    const grid = (module: string): object => ({
      ...{ type: 'grid', record_type: SAMPLE_TYPE, label: LABEL, module },
    })
    // one tab says what it is for, the other does not
    const about = { tr: 'Üstteki liste.', en: 'The list on top.' }
    const definition = {
      ...sampleDefinition({ ...SAMPLE_ROLES, sample_reader: sampleRole({ modules: ['area_a'] }) }),
      project: { packages },
      modules: { area_a: area('top', 1), closed_area: area('base', 2) },
      views: {
        top_grid: { ...grid('area_a'), description: about },
        base_grid: grid('closed_area'),
      },
      record_types: {
        [SAMPLE_TYPE]: { label: LABEL, module: 'area_a', key: [], fields: {} },
      },
    }
    const project = {
      ...{ id: PROJECT, account_id: ACCOUNT, name: 'Proje Bir', code: null, timezone: 'UTC' },
      ...{ status: 'active', current_definition_id: VERSION, created_at: AT, packages },
      ...{ installs: 1, install_id: null, install_created_at: null },
    }
    const ask = (scope: FixtureOptions['scope'], status = 'active'): FixtureOptions => ({
      answers: [
        { when: /from "project"/, rows: [{ ...project, status }] },
        { when: /^select document from definition_version/, rows: [{ document: definition }] },
      ],
      scope: { accountRole: null, ...scope },
      packages: { catalog },
    })
    const shown = (id: string, of: string): object => ({
      ...{ id, discipline: of, label: LABEL },
      views: [
        { id: `${of}_grid`, type: 'grid', label: LABEL, description: of === 'top' ? about : null },
      ],
    })

    // The lines of work stand as the packages of the project do: top before base, by the catalog.
    const owner = await page(ask({ accountRole: 'owner' })).project(PROJECT)
    expect(owner.ok ? owner.data.project.packages.map(({ id }) => id) : owner).toEqual([
      'top',
      'base',
    ])
    expect(owner).toMatchObject({
      ok: true,
      data: {
        menu: {
          disciplines: [
            { id: 'top', label: LABEL },
            { id: 'base', label: LABEL },
          ],
          modules: [shown('area_a', 'top'), shown('closed_area', 'base')],
        },
      },
    })

    const reader = { roleKeys: ['sample_reader'] }
    const menu = {
      disciplines: [{ id: 'top', label: LABEL }],
      modules: [shown('area_a', 'top')],
    }
    // What the page read is all the server sent, and nothing in the whole answer names the rest.
    const fixture = peopleFixture(ask(reader))
    const text = await (
      await call(fixture.app, `/api/projects/${PROJECT}`, { cookie: COOKIE })
    ).text()
    expect((JSON.parse(text) as { data: { menu: unknown } }).data.menu).toEqual(menu)
    expect(text).not.toContain('closed_area')
    expect(text).not.toContain('base_grid')
    // An archived project is read as before.
    const archived = await page(ask({ ...reader, projectStatus: 'archived' }, 'archived')).project(
      PROJECT,
    )
    expect(archived).toMatchObject({
      ok: true,
      data: { project: { status: 'archived' }, menu },
    })
    // A name the page could not read takes its module out, not the page down.
    const { modules, ...parts } = definition
    const nameless = {
      ...parts,
      modules: { ...modules, closed_area: { ...modules.closed_area, label: null } },
    }
    const damaged = ask({ accountRole: 'owner' })
    const left = await page({
      ...damaged,
      answers: [
        { when: /^select document from definition_version/, rows: [{ document: nameless }] },
        ...(damaged.answers ?? []),
      ],
    }).project(PROJECT)
    expect(left.ok ? left.data.menu : left).toEqual(menu)
    // Somebody without a role gets an empty menu; a project without packages none.
    const nobody = await page(ask({ roleKeys: [] })).project(PROJECT)
    expect(nobody.ok ? nobody.data.menu : nobody).toEqual({ disciplines: [], modules: [] })
    const pending = await page({
      answers: [
        {
          when: /from "project"/,
          rows: [{ ...project, current_definition_id: null, packages: null }],
        },
      ],
      scope: { hasDefinition: false, definitionVersionId: null },
    }).project(PROJECT)
    expect(pending.ok).toBe(true)
    expect(pending.ok && 'menu' in pending.data).toBe(false)
  })

  it('the people and events of an account, whole', async () => {
    const actions = ACCOUNT_EVENT_ACTIONS.map((action) => eventRowOf({ action }))
    const query = ((text: string) =>
      Promise.resolve({
        rows: text.includes('app_account_events') ? actions : [personRowOf()],
      })) as unknown as Queryable['query']
    const f = peopleFixture({ people: createPgPeopleStore({ query }) })
    const read = await pageOf(f.app, COOKIE).accountPeople(ACCOUNT)
    const sent = (await (
      await call(f.app, `/api/accounts/${ACCOUNT}/people`, { cookie: COOKIE })
    ).json()) as { data: unknown }
    expect(read).toEqual({ ok: true, data: sent.data })
  })

  it('changes to an account, a preview and an acceptance', async () => {
    const removed = { outcome: 'removed', projects: 2, invitations: 0 }
    expect(await pageWithRows([{ outcome: 'added' }]).addOwner(ACCOUNT, OTHER)).toMatchObject({
      ok: true,
    })
    expect(await pageWithRows([removed]).removeOwner(ACCOUNT, OTHER)).toMatchObject({ ok: true })
    expect(await pageWithRows([removed]).removePerson(ACCOUNT, OTHER)).toEqual({
      ok: true,
      data: { projects: 2, invitations: 0 },
    })
    expect(await pageWithRows([previewRowOf()]).preview(KEY)).toMatchObject({
      ok: true,
      data: { state: 'open', invitation: { maskedEmail: 'd•••@e•••' } },
    })
    for (const outcome of CLOSED_PREVIEW_STATES) {
      expect(await pageWithRows([{ outcome }]).preview(KEY)).toEqual({
        ok: true,
        data: { state: outcome, invitation: null },
      })
    }
    const accepted = { outcome: 'accepted', project_id: PROJECT, invitation_id: INVITATION }
    expect(await pageWithRows([accepted]).accept(KEY)).toEqual({ ok: true, data: PROJECT })
  })
})

describe('refusals the page can read', () => {
  /** Every failure, and a function that can answer it. */
  const failures = Object.entries(OUTCOMES).flatMap(([fn, { failure }]) =>
    failure.map((outcome): readonly [string, Failure] => [fn, outcome]),
  )
  const forAnUpload: WriteRoute = {
    path: `/imports/${INVITATION}/parties`,
    body: { ...WRITES.addParty.body, person: USER.userId },
    fn: 'app_import_party_open',
  }
  const inScope = new Map<string, WriteRoute>(
    [...Object.values(WRITES), forAnUpload].map((route) => [route.fn, route]),
  )
  const outside: Readonly<Record<string, (p: Page) => Promise<ApiResult<unknown>>>> = {
    app_invitation_accept: (p) => p.accept(KEY),
    app_account_owner_add: (p) => p.addOwner(ACCOUNT, OTHER),
    app_account_owner_remove: (p) => p.removeOwner(ACCOUNT, OTHER),
    app_account_person_remove: (p) => p.removePerson(ACCOUNT, OTHER),
  }

  it.each(failures)('%s: %s', async (fn, outcome) => {
    const { code, field } = FAILURE_ANSWERS[outcome]
    expect(isServerErrorCode(code)).toBe(true)
    const route = inScope.get(fn)
    let result: ApiResult<unknown>
    if (route === undefined) {
      const ask = outside[fn]
      if (ask === undefined) throw new Error(`no request calls ${fn}`)
      const row = { outcome, project_id: PROJECT, invitation_id: null, retry_after_seconds: 30 }
      result = await ask(pageWithRows([row]))
    } else {
      const f = peopleFixture({ answers: [answering(fn, outcome)] })
      const fetchFn: typeof fetch = () =>
        call(f.app, `/api/projects/${PROJECT}${route.path}`, { body: route.body, cookie: COOKIE })
      const { z } = await import('zod/mini')
      result = await createApiClient({ fetchFn }).request('POST', '/', z.unknown(), {})
    }
    const alreadyMember = outcome === 'already_member'
    expect(result).toEqual({
      ok: false,
      error: {
        code,
        fields: field === undefined ? [] : [field],
        retryAfterSeconds: outcome === 'throttled' ? 30 : null,
        ...(alreadyMember ? { projectId: fn === 'app_invitation_accept' ? PROJECT : null } : {}),
      },
    })
  })

  it('every field problem of an empty form marks its field on the page', async () => {
    const f = peopleFixture()
    const invite = await pageOf(f.app, COOKIE).invite(PROJECT, {} as never)
    expect(invite).toMatchObject({
      error: {
        code: 'validation_failed',
        fields: [
          { field: 'id', rule: 'invalid' },
          { field: 'email', rule: 'required' },
          { field: 'roleKeys', rule: 'required' },
          { field: 'partyId', rule: 'required' },
        ],
      },
    })
  })
})

describe('every people answer', () => {
  const paths = [
    ['GET', `/api/projects/${PROJECT}/people`],
    ['GET', `/api/accounts/${ACCOUNT}/people`],
    ...Object.values(WRITES).map(({ path }) => ['POST', `/api/projects/${PROJECT}${path}`]),
    ...['owners/add', 'owners/remove', 'people/remove'].map((path) => [
      'POST',
      `/api/accounts/${ACCOUNT}/${path}`,
    ]),
    ['POST', '/api/invitations/preview'],
    ['POST', '/api/invitations/accept'],
  ] satisfies string[][]

  it.each(paths)(
    '%s %s is never stored: it carries names, addresses or a link',
    async (method, path) => {
      const f = peopleFixture({ people: { accountPeople: () => Promise.resolve([]) } })
      const res = await call(f.app, path, {
        method,
        cookie: COOKIE,
        ...(method === 'GET' ? {} : { body: {} }),
      })
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(res.headers.get('x-content-type-options')).toBe('nosniff')
      expect(res.headers.get('referrer-policy')).toBe('same-origin')
    },
  )
})

describe('the lists both sides keep', () => {
  it('are the same', () => {
    expect(PARTY_KINDS).toEqual(PAGE_PARTY_KINDS)
    expect(PEOPLE_LEVELS).toEqual(PAGE_LEVELS)
    const levels: Readonly<Record<DefinitionLevel, true>> = { none: true, view: true, edit: true }
    expect(Object.keys(levels)).toEqual(PAGE_DEFINITION_LEVELS)
    expect(CLOSED_PREVIEW_STATES).toEqual(PAGE_PREVIEW_STATES)
  })
})
