// `access.peopleLevel` on the project page (decision 0013 §12): what the database says, and a page
// that still opens on a database that does not have the function yet.
import { describe, expect, it } from 'vitest'
import { call } from '../test-support/fakes.ts'
import { COOKIE, peopleFixture, PROJECT, ACCOUNT, AT } from '../test-support/people.ts'
import { createPgPeopleStore, type Queryable } from './people-store.ts'

const projectRow = {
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

function open(answer: () => Promise<unknown>): {
  readonly f: ReturnType<typeof peopleFixture>
  readonly get: () => Promise<Response>
} {
  const query = answer as unknown as Queryable['query']
  const f = peopleFixture({
    people: createPgPeopleStore({ query }),
    answers: [{ when: /from "project"/, rows: [projectRow] }],
  })
  return { f, get: () => call(f.app, `/api/projects/${PROJECT}`, { cookie: COOKIE }) }
}

const refused = (code: string) => (): Promise<never> =>
  Promise.reject(Object.assign(new Error('gizli'), { code }))

describe('access.peopleLevel', () => {
  it.each([
    ['owner', [{ level: 'owner' }]],
    ['manager', [{ level: 'manager' }]],
    [null, [{ level: null }]],
    [null, []],
  ])('is %s', async (level, rows) => {
    const { f, get } = open(() => Promise.resolve({ rows }))
    const res = await get()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      data: { access: { accountRole: 'owner', isMember: true, roleKeys: [], peopleLevel: level } },
    })
    expect(f.lines()).toEqual([])
  })

  it('is null, with a warning, while the database has no such function', async () => {
    const { f, get } = open(refused('42883'))
    const res = await get()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ data: { access: { peopleLevel: null } } })
    expect(f.lines()).toEqual([
      expect.objectContaining({ level: 'warn', projectId: PROJECT, sqlstate: '42883' }),
    ])
    expect(f.log()).not.toContain('gizli')
  })

  it.each([
    ['42501', 500],
    ['57014', 503],
    ['ECONNREFUSED', 503],
  ])('any other failure (%s) is not hidden: %i', async (code, status) => {
    expect((await open(refused(code)).get()).status).toBe(status)
  })

  it('a word it does not know is 500', async () => {
    const { get } = open(() => Promise.resolve({ rows: [{ level: 'admin' }] }))
    expect((await get()).status).toBe(500)
  })
})
