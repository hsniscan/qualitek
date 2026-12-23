// Row mapping of the project store with a fake query function; the real functions are exercised
// in the *.db.test.ts files.
import { describe, expect, it } from 'vitest'
import { createPgProjectStore, type Queryable } from './project-store.ts'

function fakeDb(
  rows: readonly object[],
): Queryable & { calls: { text: string; values: unknown[] }[] } {
  const calls: { text: string; values: unknown[] }[] = []
  const query = ((text: string, values: unknown[]) => {
    calls.push({ text, values })
    return Promise.resolve({ rows })
  }) as unknown as Queryable['query']
  return { query, calls }
}

const KEY = Buffer.alloc(32, 1)
const A = '0190a000-0000-7000-8000-00000000000a'
const P = '0190a000-0000-7000-8000-00000000000b'
const AT = new Date('2026-12-21T10:00:00.000Z')

const accountArgs = { tokenHash: KEY, id: A, name: 'Firma' }
const projectArgs = {
  tokenHash: KEY,
  id: P,
  accountId: A,
  name: 'Proje',
  code: null,
  timezone: 'UTC',
}

const accountRow = (outcome: string, over: object = {}): object => ({
  outcome,
  account_id: A,
  name: 'Firma',
  status: 'active',
  created_at: AT,
  ...over,
})
const emptyAccountRow = (outcome: string): object => ({
  outcome,
  account_id: null,
  name: null,
  status: null,
  created_at: null,
})
const projectRow = (outcome: string, over: object = {}): object => ({
  outcome,
  project_id: P,
  name: 'Proje',
  code: 'FG-01',
  timezone: 'UTC',
  status: 'active',
  created_at: AT,
  ...over,
})
const emptyProjectRow = (outcome: string): object => ({
  outcome,
  project_id: null,
  name: null,
  code: null,
  timezone: null,
  status: null,
  created_at: null,
})

describe('createAccount', () => {
  it('calls app_account_create with parameters only and maps a stored row', async () => {
    const db = fakeDb([accountRow('created')])
    await expect(createPgProjectStore(db).createAccount(accountArgs)).resolves.toEqual({
      outcome: 'created',
      account: { id: A, name: 'Firma', status: 'active', createdAt: AT },
    })
    expect(db.calls).toEqual([
      {
        text: 'select outcome, account_id, name, status, created_at from public.app_account_create($1, $2, $3)',
        values: [KEY, A, 'Firma'],
      },
    ])
    await expect(
      createPgProjectStore(fakeDb([accountRow('replayed', { status: 'suspended' })])).createAccount(
        accountArgs,
      ),
    ).resolves.toMatchObject({ outcome: 'replayed', account: { status: 'suspended' } })
  })

  it.each(['conflict', 'limit_reached', 'not_authenticated'])('maps %s', async (outcome) => {
    await expect(
      createPgProjectStore(fakeDb([emptyAccountRow(outcome)])).createAccount(accountArgs),
    ).resolves.toEqual({ outcome })
  })

  it.each([
    ['no row', []],
    ['two rows', [accountRow('created'), accountRow('created')]],
    ['an unknown outcome', [accountRow('maybe')]],
    ['created without an id', [accountRow('created', { account_id: null })]],
    ['a malformed id', [accountRow('created', { account_id: 'x' })]],
    ['another id than asked', [accountRow('created', { account_id: P })]],
    ['an unknown status', [accountRow('created', { status: 'gone' })]],
    ['a name that is not text', [accountRow('created', { name: 5 })]],
    ['a time that is not a date', [accountRow('created', { created_at: '2026' })]],
  ])('throws on %s', async (_label, rows) => {
    await expect(createPgProjectStore(fakeDb(rows)).createAccount(accountArgs)).rejects.toThrow(
      'app_account_create',
    )
  })
})

describe('createProject', () => {
  it('calls app_project_create with parameters only and maps a stored row', async () => {
    const db = fakeDb([projectRow('replayed')])
    await expect(createPgProjectStore(db).createProject(projectArgs)).resolves.toEqual({
      outcome: 'replayed',
      project: {
        id: P,
        accountId: A,
        name: 'Proje',
        code: 'FG-01',
        timezone: 'UTC',
        status: 'active',
        createdAt: AT,
      },
    })
    expect(db.calls).toEqual([
      {
        text:
          'select outcome, project_id, name, code, timezone, status, created_at ' +
          'from public.app_project_create($1, $2, $3, $4, $5, $6)',
        values: [KEY, P, A, 'Proje', null, 'UTC'],
      },
    ])
  })

  it.each([
    'conflict',
    'code_taken',
    'limit_reached',
    'forbidden',
    'not_found',
    'not_authenticated',
  ])('maps %s', async (outcome) => {
    await expect(
      createPgProjectStore(fakeDb([emptyProjectRow(outcome)])).createProject(projectArgs),
    ).resolves.toEqual({ outcome })
  })

  it.each([
    ['no row', []],
    ['an unknown outcome', [projectRow('done')]],
    ['an unknown status', [projectRow('created', { status: 'deleted' })]],
    ['a code that is not text', [projectRow('created', { code: 1 })]],
    ['another id than asked', [projectRow('created', { project_id: A })]],
  ])('throws on %s', async (_label, rows) => {
    await expect(createPgProjectStore(fakeDb(rows)).createProject(projectArgs)).rejects.toThrow(
      'app_project_create',
    )
  })
})

describe('myAccounts and myProjects', () => {
  it('map the rows in the order the database gives them', async () => {
    const accounts = fakeDb([
      { account_id: A, name: 'B Firma', status: 'suspended', account_role: 'owner' },
      { account_id: P, name: 'A Firma', status: 'active', account_role: null },
    ])
    await expect(createPgProjectStore(accounts).myAccounts(KEY)).resolves.toEqual([
      { id: A, name: 'B Firma', status: 'suspended', role: 'owner' },
      { id: P, name: 'A Firma', status: 'active', role: null },
    ])
    expect(accounts.calls).toEqual([
      {
        text: 'select account_id, name, status, account_role from public.app_my_accounts($1)',
        values: [KEY],
      },
    ])

    const projects = fakeDb([
      {
        project_id: P,
        account_id: A,
        name: 'Proje',
        code: null,
        timezone: 'UTC',
        status: 'archived',
        has_definition: false,
        created_at: AT,
      },
    ])
    await expect(createPgProjectStore(projects).myProjects(KEY)).resolves.toEqual([
      {
        id: P,
        accountId: A,
        name: 'Proje',
        code: null,
        timezone: 'UTC',
        status: 'archived',
        hasDefinition: false,
        createdAt: AT,
      },
    ])
    expect(projects.calls[0]?.text).toBe(
      'select project_id, account_id, name, code, timezone, status, has_definition, created_at ' +
        'from public.app_my_projects($1)',
    )
  })

  it('throws on a malformed row', async () => {
    await expect(
      createPgProjectStore(
        fakeDb([{ account_id: A, name: 'F', status: 'active', account_role: 'admin' }]),
      ).myAccounts(KEY),
    ).rejects.toThrow('app_my_accounts')
    await expect(
      createPgProjectStore(
        fakeDb([
          {
            project_id: P,
            account_id: A,
            name: 'P',
            code: null,
            timezone: 'UTC',
            status: 'active',
            has_definition: 'no',
            created_at: AT,
          },
        ]),
      ).myProjects(KEY),
    ).rejects.toThrow('app_my_projects')
  })
})

describe('canCreateAccount', () => {
  it.each([true, false])('passes the answer of the database on: %s', async (answer) => {
    const db = fakeDb([{ can_create: answer }])
    await expect(createPgProjectStore(db).canCreateAccount(KEY)).resolves.toBe(answer)
    expect(db.calls).toEqual([
      { text: 'select public.app_account_can_create($1) as can_create', values: [KEY] },
    ])
  })

  it.each([
    ['no row', []],
    ['no answer', [{ can_create: null }]],
    ['an answer that is not a boolean', [{ can_create: 'true' }]],
  ])('throws on %s, never guesses', async (_label, rows) => {
    await expect(createPgProjectStore(fakeDb(rows)).canCreateAccount(KEY)).rejects.toThrow(
      'app_account_can_create',
    )
  })
})
