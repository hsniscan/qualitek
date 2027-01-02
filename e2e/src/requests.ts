import { randomUUID } from 'node:crypto'
import type { Person } from './people.ts'
import { Secret } from './secret.ts'
import type { Visitor } from './visitor.ts'

// What a test needs to be there already, made through the real API as the person themselves: with
// their session cookie and the Origin header a browser sends. What a test is about is done on
// the screen instead.

interface Envelope {
  readonly data: Record<string, unknown> | null
}

async function post(
  { page, context }: Visitor,
  path: string,
  data: object,
): Promise<Record<string, unknown>> {
  const { origin } = new URL(page.url())
  const response = await context.request.post(`${origin}${path}`, { data, headers: { origin } })
  if (!response.ok()) {
    throw new Error(`${String(response.status())} POST ${path}: ${await response.text()}`)
  }
  return ((await response.json()) as Envelope).data ?? {}
}

/** The visitor must have a page of the site open: its address says where the site is. */
export async function register(visitor: Visitor, person: Person): Promise<void> {
  await visitor.page.goto('/')
  await registerElsewhere(visitor, person)
}
/** In another tab of the same browser: the page that is open is still that of whoever was here before. */
export async function registerElsewhere(
  visitor: Visitor,
  { name, email, password }: Person,
): Promise<void> {
  const rest = { displayName: name, email, locale: 'tr' }
  await password.use((value) => post(visitor, '/api/auth/register', { ...rest, password: value }))
}

export interface Project {
  readonly accountId: string
  /** The name of the company account. */
  readonly account: string
  readonly projectId: string
  readonly name: string
}

/** A company account with one project in it, with the ready packages installed, or with those named. */
export async function openProject(
  owner: Visitor,
  names: { readonly account: string; readonly project: string },
  packages: readonly string[] = ['core', 'welding', 'piping'],
): Promise<Project> {
  const accountId = randomUUID()
  const projectId = randomUUID()
  await post(owner, '/api/accounts', { id: accountId, name: names.account })
  await post(owner, `/api/accounts/${accountId}/projects`, {
    id: projectId,
    name: names.project,
    code: null,
    timezone: 'Europe/Istanbul',
  })
  await post(owner, `/api/projects/${projectId}/install`, { id: randomUUID(), packages })
  return { accountId, account: names.account, projectId, name: names.project }
}

export async function addParty(
  owner: Visitor,
  { projectId }: Project,
  name: string,
  kind: 'main_contractor' | 'subcontractor' | 'client',
): Promise<string> {
  const id = randomUUID()
  await post(owner, `/api/projects/${projectId}/parties`, { id, name, kind })
  return id
}

/** A record as the person themselves would add it; the values are as a request has them. */
export async function addRecord(
  visitor: Visitor,
  { projectId }: Project,
  type: string,
  values: object,
): Promise<string> {
  const { origin } = new URL(visitor.page.url())
  const response = await visitor.context.request.get(`${origin}/api/auth/me`)
  const { data } = (await response.json()) as { readonly data: { readonly user: { id: string } } }
  const id = randomUUID()
  const frame = { requestId: randomUUID(), person: data.user.id }
  await post(visitor, `/api/projects/${projectId}/records/${type}/create`, { ...frame, id, values })
  return id
}

/** What a write of a record from somewhere else takes: whom it is by, and which version is there. */
async function standing(
  visitor: Visitor,
  at: string,
): Promise<{ readonly requestId: string; readonly person: string; readonly version: number }> {
  const { origin } = new URL(visitor.page.url())
  const read = async (path: string): Promise<unknown> =>
    ((await (await visitor.context.request.get(`${origin}${path}`)).json()) as Envelope).data
  const { user } = (await read('/api/auth/me')) as { readonly user: { readonly id: string } }
  const { version } = (await read(at)) as { readonly version: number }
  return { requestId: randomUUID(), person: user.id, version }
}

/** A row of an upload: what of it fits its field, and what does not (`texts`, by the path of the field). */
export interface UploadedRow {
  readonly id: string
  readonly changes?: object
  readonly texts?: Readonly<Record<string, string>>
  /** Where the test knows it: then the record is not read first. */
  readonly version?: number
}
/** Uploads rows of records that are there, as the window of an upload sends them: only that writes such a text. */
export async function uploadRows(
  visitor: Visitor,
  { projectId }: Pick<Project, 'projectId'>,
  [type, importId]: readonly [type: string, importId: string],
  rows: readonly UploadedRow[],
  /** What the person may not write over waits for a yes (decision 0034 §7), and so many values have to. */
  proposed?: number,
): Promise<void> {
  const { origin } = new URL(visitor.page.url())
  const { request } = visitor.context
  const at = `/api/projects/${projectId}`
  const sent = await Promise.all(
    rows.map(async ({ id, changes = {}, texts = {}, version: known }, i) => {
      const version = known ?? (await standing(visitor, `${at}/records/${type}/${id}`)).version
      return { op: 'update', id, type, version, row: i + 2, changes, texts }
    }),
  )
  const { person } = await standing(visitor, `${at}/records/${type}/${rows[0]?.id ?? ''}`)
  const run = `${at}/imports/${randomUUID()}`
  const file = { fileName: 'ornek.xlsx', fileHash: 'a'.repeat(64), fileRows: rows.length }
  const opened = await request.put(`${origin}${run}`, {
    data: { person, type, importId, mappingId: null, ...file },
    headers: { origin },
  })
  if (!opened.ok()) throw new Error(`${String(opened.status())} PUT: ${await opened.text()}`)
  const answer = await post(visitor, `${run}/chunks/1`, {
    ...{ person, planned: rows.length, rows: sent, last: true },
    ...(proposed === undefined ? {} : { proposes: true }),
  })
  if (proposed !== undefined && answer['proposed'] !== proposed)
    throw new Error(`${String(proposed)} values were to wait: ${JSON.stringify(answer)}`)
  const { refused, kept } = answer as { readonly refused: unknown[]; readonly kept: unknown[] }
  if (refused.length + kept.length > 0) throw new Error(JSON.stringify({ refused, kept }))
}

/** Somebody else changes the record: here the person themselves, from somewhere else. */
export async function changeRecord(
  visitor: Visitor,
  { projectId }: Pick<Project, 'projectId'>,
  [type, id]: readonly [type: string, id: string],
  changes: object,
): Promise<void> {
  const at = `/api/projects/${projectId}/records/${type}/${id}`
  await post(visitor, `${at}/update`, { ...(await standing(visitor, at)), changes })
}

/** Asks in the table for values that stand already: they wait for a yes (decision 0034 §7). */
export async function proposeChange(
  visitor: Visitor,
  { projectId }: Pick<Project, 'projectId'>,
  [type, id]: readonly [type: string, id: string],
  changes: object,
): Promise<void> {
  const at = `/api/projects/${projectId}/records/${type}/${id}`
  const sent = { ...(await standing(visitor, at)), changes, proposes: true }
  const { proposed } = await post(visitor, `${at}/update`, sent)
  if (proposed === undefined) throw new Error('nothing waits for a yes')
}

export async function deleteRecord(
  visitor: Visitor,
  { projectId }: Pick<Project, 'projectId'>,
  [type, id]: readonly [type: string, id: string],
): Promise<void> {
  const at = `/api/projects/${projectId}/records/${type}/${id}`
  await post(visitor, `${at}/delete`, await standing(visitor, at))
}

/** The key of the invitation link: what stands after "#". */
/** The roles as the page of roles reads them; what a change is made from. */
export interface RolesNow {
  readonly versionId: string
  readonly roles: readonly { readonly id: string; readonly grants: Record<string, unknown> }[]
}
/** Somebody who manages the roles changes one, and agrees to what comes of it. */
export async function changeRole(
  visitor: Visitor,
  { projectId }: Project,
  make: (now: RolesNow) => object,
): Promise<void> {
  const { origin } = new URL(visitor.page.url())
  const at = `/api/projects/${projectId}/roles`
  const read = await visitor.context.request.get(`${origin}${at}`)
  const now = ((await read.json()) as { readonly data: RolesNow }).data
  const asked = { id: randomUUID(), baseVersionId: now.versionId, change: make(now) }
  const { seen } = await post(visitor, `${at}/change`, { ...asked, confirmed: null })
  await post(visitor, `${at}/change`, { ...asked, confirmed: seen })
}

export const keyOf = (link: string): Secret => new Secret(link.slice(link.indexOf('#') + 1))

export async function invite(
  owner: Visitor,
  { projectId }: Project,
  email: string,
  choice: { readonly partyId: string; readonly roleKeys: readonly string[] },
): Promise<Secret> {
  const path = `/api/projects/${projectId}/invitations`
  const { link } = await post(owner, path, { id: randomUUID(), email, ...choice })
  return keyOf(String(link))
}

export async function accept(visitor: Visitor, key: Secret): Promise<void> {
  await key.use((token) => post(visitor, '/api/invitations/accept', { token }))
}

/** Ends the session on the server from somewhere else; this browser still has its cookie. */
export async function endSession(visitor: Visitor): Promise<void> {
  const { origin } = new URL(visitor.page.url())
  const cookies = await visitor.context.cookies()
  const response = await fetch(`${origin}/api/auth/logout`, {
    method: 'POST',
    headers: {
      origin,
      'content-type': 'application/json',
      cookie: cookies.map(({ name, value }) => `${name}=${value}`).join('; '),
    },
    body: '{}',
  })
  if (!response.ok) throw new Error(`${String(response.status)} POST /api/auth/logout`)
}

/** Another name for places of a link: what is in them stays where it is. */
export interface PlaceName {
  readonly place: number
  readonly group?: string
  readonly label?: string
}
/** Somebody who arranges the table gives places other names, and agrees to what comes of it. */
export async function namePlaces(
  visitor: Visitor,
  { projectId }: Pick<Project, 'projectId'>,
  view: string,
  { field, names }: { readonly field: string; readonly names: readonly PlaceName[] },
): Promise<void> {
  const { origin } = new URL(visitor.page.url())
  const read = async (path: string): Promise<unknown> =>
    ((await (await visitor.context.request.get(`${origin}${path}`)).json()) as Envelope).data
  const { user } = (await read('/api/auth/me')) as { readonly user: { readonly id: string } }
  const at = `/api/projects/${projectId}/views/${view}`
  const { baseVersionId } = (await read(`${at}/design?person=${user.id}`)) as {
    readonly baseVersionId: string
  }
  await post(visitor, `${at}/columns/places`, {
    ...{ id: randomUUID(), person: user.id, baseVersionId },
    ...{ field, names, added: [], removesLast: false, confirmed: true },
  })
}
