// `access.peopleLevel` on the project page (decision 0013 §12): what the database says, and nothing
// made up when it cannot be asked.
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

  it.each([
    // A function that is not there, or one that calls another that is not.
    ['42883', 500],
    ['42501', 500],
    ['57014', 503],
    ['ECONNREFUSED', 503],
  ])('a failure (%s) is not hidden: %i', async (code, status) => {
    const { f, get } = open(refused(code))
    expect((await get()).status).toBe(status)
    expect(f.log()).not.toContain('gizli')
  })

  it('a word it does not know is 500', async () => {
    const { get } = open(() => Promise.resolve({ rows: [{ level: 'admin' }] }))
    expect((await get()).status).toBe(500)
  })
})
