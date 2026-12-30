// Row mapping of the project store with a fake query function; the real functions are exercised
// in the *.db.test.ts files.
import { describe, expect, it } from 'vitest'
import {
  DELETE_FAILURES,
  RESTORE_FAILURES,
  createPgProjectStore,
  type Queryable,
} from './project-store.ts'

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
          'select outcome, project_id, name, code, timezone, status, created_at, ' +
          'retry_after_seconds ' +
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

  it('maps trash_full with the time after which there is room', async () => {
    const db = fakeDb([{ ...emptyProjectRow('trash_full'), retry_after_seconds: 3600 }])
    await expect(createPgProjectStore(db).createProject(projectArgs)).resolves.toEqual({
      outcome: 'trash_full',
      retryAfterSeconds: 3600,
    })
  })

  it.each([
    ['no row', []],
    ['an unknown outcome', [projectRow('done')]],
    ['an unknown status', [projectRow('created', { status: 'deleted' })]],
    ['a code that is not text', [projectRow('created', { code: 1 })]],
    ['another id than asked', [projectRow('created', { project_id: A })]],
    ['no time with trash_full', [emptyProjectRow('trash_full')]],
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
        is_demo: true,
        demo_ready: true,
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
        isDemo: true,
        demoReady: true,
      },
    ])
    expect(projects.calls[0]?.text).toBe(
      'select project_id, account_id, name, code, timezone, status, has_definition, ' +
        'created_at, is_demo, demo_ready from public.app_my_projects($1)',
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

describe('deleting, opening again and the list of the deleted', () => {
  const args = { tokenHash: KEY, accountId: A, projectId: P }
  const until = new Date('2027-01-22T11:05:00.000Z')

  it('calls app_project_delete with parameters only and passes the written name as it is', async () => {
    const db = fakeDb([{ outcome: 'deleted', restore_until: until, changed: true }])
    const result = await createPgProjectStore(db).deleteProject({ ...args, name: ' Proje  Bir ' })
    expect(result).toEqual({ outcome: 'deleted', restoreUntil: until, changed: true })
    expect(db.calls).toEqual([
      {
        text: 'select outcome, restore_until, changed from public.app_project_delete($1, $2, $3, $4)',
        values: [KEY, A, P, ' Proje  Bir '],
      },
    ])
  })

  it('calls app_project_restore with parameters only', async () => {
    const db = fakeDb([{ outcome: 'restored', code_dropped: true, changed: false }])
    const result = await createPgProjectStore(db).restoreProject(args)
    expect(result).toEqual({ outcome: 'restored', codeDropped: true, changed: false })
    expect(db.calls).toEqual([
      {
        text: 'select outcome, code_dropped, changed from public.app_project_restore($1, $2, $3)',
        values: [KEY, A, P],
      },
    ])
  })

  it.each(DELETE_FAILURES)('deleting maps %s', async (outcome) => {
    const db = fakeDb([{ outcome, restore_until: null }])
    const result = createPgProjectStore(db).deleteProject({ ...args, name: 'Proje' })
    await expect(result).resolves.toEqual({ outcome })
  })

  it.each(RESTORE_FAILURES)('opening again maps %s', async (outcome) => {
    const db = fakeDb([{ outcome, code_dropped: null }])
    await expect(createPgProjectStore(db).restoreProject(args)).resolves.toEqual({ outcome })
  })

  it.each([
    ['no row', []],
    ['an unknown outcome', [{ outcome: 'gone', restore_until: until, code_dropped: false }]],
    ['no time and no answer about the code', [{ outcome: 'deleted' }]],
  ])('throws on %s, never guesses', async (_label, rows) => {
    const store = createPgProjectStore(fakeDb(rows))
    await expect(store.deleteProject({ ...args, name: 'Proje' })).rejects.toThrow(
      'app_project_delete',
    )
    await expect(store.restoreProject(args)).rejects.toThrow('app_project_restore')
  })

  it('closes an account and opens it again with parameters only (0039)', async () => {
    const closing = fakeDb([{ outcome: 'closed', reopen_until: until, changed: true }])
    const account = { tokenHash: KEY, accountId: A }
    const name = ' Firma  Bir '
    await expect(createPgProjectStore(closing).closeAccount({ ...account, name })).resolves.toEqual(
      { outcome: 'closed', reopenUntil: until, changed: true },
    )
    const opening = fakeDb([{ outcome: 'reopened', changed: false }])
    await expect(createPgProjectStore(opening).reopenAccount(account)).resolves.toEqual({
      outcome: 'reopened',
      changed: false,
    })
    expect([...closing.calls, ...opening.calls].map(({ values }) => values)).toEqual([
      [KEY, A, name],
      [KEY, A],
    ])
    for (const rows of [
      [],
      [{ outcome: 'gone' }],
      [{ outcome: 'closed' }],
      [{ outcome: 'reopened' }],
    ]) {
      const store = createPgProjectStore(fakeDb(rows))
      await expect(store.closeAccount({ ...account, name })).rejects.toThrow('app_account_close')
      await expect(store.reopenAccount(account)).rejects.toThrow('app_account_reopen')
    }
  })

  it('maps the deleted projects in the order of the database; a malformed row throws', async () => {
    const row = {
      project_id: P,
      account_id: A,
      account_name: 'Alfa',
      name: 'Proje',
      code: null,
      timezone: 'UTC',
      restore_until: until,
      can_restore: false,
    }
    const db = fakeDb([row, { ...row, code: 'X', can_restore: true }])
    const first = {
      id: P,
      accountId: A,
      accountName: 'Alfa',
      name: 'Proje',
      code: null,
      timezone: 'UTC',
      restoreUntil: until,
      canRestore: false,
    }
    await expect(createPgProjectStore(db).myDeletedProjects(KEY)).resolves.toEqual([
      first,
      { ...first, code: 'X', canRestore: true },
    ])
    expect(db.calls[0]?.values).toEqual([KEY])
    const broken = createPgProjectStore(fakeDb([{ ...row, restore_until: null }]))
    await expect(broken.myDeletedProjects(KEY)).rejects.toThrow('restore_until')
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

describe('the demo project', () => {
  const row = {
    ...{ outcome: 'created', project_id: P, name: 'Deneme', code: 'DENEME', timezone: 'UTC' },
    ...{ status: 'active', created_at: AT, demo_ready: false, replaced: true },
  }
  const args = {
    ...{ tokenHash: KEY, id: P, accountId: A, name: 'Deneme', timezone: 'UTC' },
    ...{ replaces: null, sample: 'made_up.1' },
  }

  it('is read as the database says, and the one that exists has its own id', async () => {
    const other = { ...row, outcome: 'demo_exists', project_id: A }
    const open = (one: object): Promise<unknown> =>
      createPgProjectStore(fakeDb([one])).openDemo(args)
    await expect(open(row)).resolves.toMatchObject({
      ...{ outcome: 'created', demoReady: false, replaced: true, project: { id: P } },
    })
    await expect(open(other)).resolves.toMatchObject({ project: { id: A, accountId: A } })
    await expect(open({ ...other, outcome: 'replayed' })).rejects.toThrow('another id')
    await expect(open({ outcome: 'demo_cleaning' })).resolves.toEqual({ outcome: 'demo_cleaning' })
    await expect(open({ outcome: 'elsewhere' })).rejects.toThrow('app_demo_project_open')
  })

  it('is ready or deleted only when the database says so', async () => {
    const at = { tokenHash: KEY, accountId: A, projectId: P }
    const store = (one: object): ReturnType<typeof createPgProjectStore> =>
      createPgProjectStore(fakeDb([one]))
    await expect(store({ outcome: 'setup_pending' }).markDemoReady(at)).resolves.toBe(
      'setup_pending',
    )
    await expect(store({ outcome: 'locked' }).markDemoReady(at)).rejects.toThrow('malformed')
    await expect(store({ outcome: 'deleted', changed: null }).deleteDemo(at)).rejects.toThrow(
      'changed',
    )
  })
})
