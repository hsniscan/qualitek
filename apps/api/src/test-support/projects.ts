// HTTP helpers for the account and project database tests. Every value is made up (rule 9).
// What 3b offers no endpoint for (a second member, a status change, many rows at once) is done
// as the database owner, as decision 0011 says the tests do.
import { randomUUID } from 'node:crypto'
import { withClient, type ScratchDatabase } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { call, sessionPair } from './fakes.ts'
import { randomPeer, uniqueEmail } from './db-harness.ts'

export interface TestUser {
  readonly id: string
  readonly cookie: string
  /** The session token from the cookie (to look for it in logs). */
  readonly token: string
}

export async function registerUser(
  app: Hono,
  displayName = 'Deneme Kişi',
  email = uniqueEmail(),
): Promise<TestUser> {
  const res = await call(app, '/api/auth/register', {
    body: { email, displayName, password: 'uzun-bir-parola-123', locale: 'tr' },
    peer: randomPeer(),
  })
  if (res.status !== 201) throw new Error(`register: ${String(res.status)}`)
  const body = (await res.json()) as { data: { user: { id: string } } }
  const cookie = sessionPair(res)
  return { id: body.data.user.id, cookie, token: cookie.split('=')[1] ?? '' }
}

export const postAccount = (
  app: Hono,
  user: TestUser,
  body: Record<string, unknown>,
): Promise<Response> => call(app, '/api/accounts', { body, cookie: user.cookie })

export const postProject = (
  app: Hono,
  user: TestUser,
  accountId: string,
  body: Record<string, unknown>,
): Promise<Response> =>
  call(app, `/api/accounts/${accountId}/projects`, { body, cookie: user.cookie })

/** Creates an account through the API and returns its id; throws unless 201. */
export async function newAccount(app: Hono, user: TestUser, name: string): Promise<string> {
  const id = randomUUID()
  const res = await postAccount(app, user, { id, name })
  if (res.status !== 201) throw new Error(`account: ${String(res.status)} ${await res.text()}`)
  return id
}

/** Creates a project through the API and returns its id; throws unless 201. */
export async function newProject(
  app: Hono,
  user: TestUser,
  accountId: string,
  name: string,
  over: Record<string, unknown> = {},
): Promise<string> {
  const id = randomUUID()
  const res = await postProject(app, user, accountId, {
    id,
    name,
    code: null,
    timezone: 'Europe/Istanbul',
    ...over,
  })
  if (res.status !== 201) throw new Error(`project: ${String(res.status)} ${await res.text()}`)
  return id
}

/** Runs statements as the owner of the scratch database. */
export const asOwner = async (
  db: ScratchDatabase,
  statements: readonly (readonly [string, readonly unknown[]])[],
): Promise<void> =>
  withClient(db.owner, async (owner) => {
    for (const [text, values] of statements) await owner.query(text, [...values])
  })

export interface ListedAccount {
  readonly id: string
  readonly name: string
  readonly status: string
  readonly role: string | null
  readonly canCreateProject: boolean
  readonly projects: readonly {
    readonly id: string
    readonly name: string
    readonly timezone: string
  }[]
}

interface ProjectList {
  readonly canCreateAccount: boolean
  readonly accounts: readonly ListedAccount[]
}

/** The whole answer of GET /api/projects. */
export async function projectList(app: Hono, user: TestUser): Promise<ProjectList> {
  const res = await call(app, '/api/projects', { cookie: user.cookie })
  if (res.status !== 200) throw new Error(`list: ${String(res.status)}`)
  return ((await res.json()) as { data: ProjectList }).data
}

export const listProjects = async (app: Hono, user: TestUser): Promise<readonly ListedAccount[]> =>
  (await projectList(app, user)).accounts
