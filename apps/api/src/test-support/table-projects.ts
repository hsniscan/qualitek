// Projects whose tables are changed for everybody (decision 0031), on the repository's own packages: the
// weld log and people with ready roles. Asked over HTTP as the page asks; the answers as they were sent.
import { randomUUID } from 'node:crypto'
import type { ScratchDatabase } from '@qualitek/db/testing'
import type { JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { call } from './fakes.ts'
import { installed, ownedProject, projectRows } from './installs.ts'
import { newMember, newParty, personOf, type Person, type Place } from './people-db.ts'
import { asOwner } from './projects.ts'

export const LOG = 'weld_log_grid'
export const RULES = 'ndt_rules_grid'
export type Who = Pick<Person, 'user'>
export type Answer = readonly [status: number, body: Readonly<Record<string, unknown>>]

export async function ask(
  app: Hono,
  { user }: Who,
  projectId: string,
  path: string,
  body?: object,
): Promise<Answer> {
  const res = await call(app, `/api/projects/${projectId}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    cookie: user.cookie,
    ...(body === undefined ? {} : { body }),
  })
  return [res.status, (await res.json()) as Answer[1]]
}

/** What an answer that is no refusal carries; throws on a refusal. */
export function dataIn([status, body]: Answer): Readonly<Record<string, unknown>> {
  if (status >= 300) throw new Error(`${String(status)} ${JSON.stringify(body)}`)
  return body['data'] as Readonly<Record<string, unknown>>
}
/** '409 not_latest', or the status alone. */
export const codeIn = ([status, body]: Answer): string => {
  const error = body['error'] as { readonly code: string } | null | undefined
  return error == null ? String(status) : `${String(status)} ${error.code}`
}

/** A project with the three ready packages. */
export async function readyPlace(app: Hono): Promise<Place> {
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  return { ...own, page: personOf(app, own.user).page }
}

export interface Crew {
  /** Of the main contractor; writes every record. */
  readonly builder: Person
  readonly manager: Person
  /** The party of `sub`. */
  readonly us: string
  readonly sub: Person
}

export async function crewOf(app: Hono, db: ScratchDatabase, place: Place): Promise<Crew> {
  const us = await newParty(place, 'subcontractor')
  const staff = await newParty(place, 'main_contractor')
  const member = (role: string, partyId: string): Promise<Person> =>
    newMember(app, db, place, { roleKeys: [role], partyId })
  return {
    us,
    builder: await member('construction_engineer', staff),
    manager: await member('project_manager', staff),
    sub: await member('subcon_quality', us),
  }
}

export interface Column {
  readonly label: string
  readonly type: string
  readonly after: string
  readonly [setting: string]: unknown
}
export const PAINT: Column = { label: 'Paint', type: 'text', after: 'weld_no' }

export interface Change {
  readonly id: string
  readonly versionId: string
  readonly field: string
  readonly at: string
}

type Asked = Readonly<Record<string, unknown>>

/** What the panel says of the arrangement everybody has. */
export interface Layout {
  readonly columns: readonly {
    readonly path: string
    readonly label: Readonly<Record<string, string>>
    readonly top?: { readonly id: string }
    readonly frozen?: true
    readonly needed?: true
  }[]
  readonly hidden: readonly string[]
  readonly ready: readonly string[]
}

/** Everything a change of a table is asked with, for one place and person. */
export interface Designer {
  readonly design: (view?: string) => Promise<Answer>
  readonly body: (column?: object, over?: object) => Promise<Asked>
  readonly send: (body: object, view?: string) => Promise<Answer>
  /** One that must go through. */
  readonly add: (column?: object, view?: string) => Promise<Change>
  readonly revert: (patchId: string, over?: object, view?: string) => Promise<Answer>
  /** The page of one column. */
  readonly column: (field: string, over?: object, view?: string) => Promise<Answer>
  readonly renaming: (field: string, label: unknown, over?: object) => Promise<Asked>
  readonly sendName: (body: object, view?: string) => Promise<Answer>
  /** One that must go through. */
  readonly rename: (field: string, label: string, view?: string) => Promise<Change>
  /** What a column is taken away with, and what it is brought back with (`label` in `over`). */
  readonly moving: (field: string, over?: object) => Promise<Asked>
  readonly sendArchive: (body: object, view?: string) => Promise<Answer>
  readonly sendRestore: (body: object, view?: string) => Promise<Answer>
  /** Those that must go through. */
  readonly archive: (field: string, view?: string) => Promise<Change>
  readonly restore: (field: string, over?: object, view?: string) => Promise<Change>
  /** What the options of the list a column shows are changed with; what `what` leaves out is empty. */
  readonly editing: (field: string, what: object, over?: object) => Promise<Asked>
  readonly sendOptions: (body: object, view?: string) => Promise<Answer>
  /** One that must go through. */
  readonly edit: (field: string, what: object, view?: string) => Promise<Change>
  /** What the places of a link are changed with; what `what` leaves out is empty. */
  readonly placing: (field: string, what: object, over?: object) => Promise<Asked>
  readonly sendPlaces: (body: object, view?: string) => Promise<Answer>
  /** One that must go through. */
  readonly place: (field: string, what: object, view?: string) => Promise<Change>
  /** A field in a group, asked with `body`. */
  readonly sendGroup: (group: string, body: object, view?: string) => Promise<Answer>
  /** One that must go through; `open`: the roles that get it too. */
  readonly addTo: (group: string, column: object, open?: readonly object[]) => Promise<Change>
  /** The arrangement for everybody: what the table has now, but for what `over` says. */
  readonly arranging: (over?: object, view?: string) => Promise<Asked>
  readonly sendLayout: (body: object, view?: string) => Promise<Answer>
  /** One that must go through. */
  readonly arrange: (over?: object, view?: string) => Promise<Omit<Change, 'field'>>
  /** The list of what was taken away. */
  readonly archived: (view?: string, person?: string) => Promise<Answer>
}

export function designer(
  app: Hono,
  { projectId }: { readonly projectId: string },
  who: Who,
): Designer {
  const at = (path: string, body?: object): Promise<Answer> => ask(app, who, projectId, path, body)
  const person = who.user.id
  const design: Designer['design'] = (view = LOG) => at(`/views/${view}/design?person=${person}`)
  const asked = async (what: object, over: object): Promise<Asked> => ({
    id: randomUUID(),
    person,
    baseVersionId: dataIn(await design())['baseVersionId'],
    ...what,
    confirmed: true,
    ...over,
  })
  const body: Designer['body'] = (column = PAINT, over = {}) => asked({ column }, over)
  const renaming: Designer['renaming'] = (field, label, over = {}) => asked({ field, label }, over)
  const sendName: Designer['sendName'] = (sent, view = LOG) =>
    at(`/views/${view}/columns/rename`, sent)
  const moving: Designer['moving'] = (field, over = {}) => asked({ field }, over)
  const sendArchive: Designer['sendArchive'] = (sent, view = LOG) =>
    at(`/views/${view}/columns/archive`, sent)
  const sendRestore: Designer['sendRestore'] = (sent, view = LOG) =>
    at(`/views/${view}/columns/restore`, sent)
  const editing: Designer['editing'] = (field, what, over = {}) =>
    asked({ field, names: [], added: [], closed: [], opened: [], ...what }, over)
  const sendOptions: Designer['sendOptions'] = (sent, view = LOG) =>
    at(`/views/${view}/columns/options`, sent)
  const placing: Designer['placing'] = (field, what, over = {}) =>
    asked({ field, names: [], added: [], removesLast: false, ...what }, over)
  const sendPlaces: Designer['sendPlaces'] = (sent, view = LOG) =>
    at(`/views/${view}/columns/places`, sent)
  const sendGroup: Designer['sendGroup'] = (group, sent, view = LOG) =>
    at(`/views/${view}/groups/${group}/fields`, sent)
  const arranging: Designer['arranging'] = async (over = {}, view = LOG) => {
    const { columns, hidden } = dataIn(await design(view))['layout'] as Layout
    const order = columns.flatMap(({ path, frozen }) => (frozen === true ? [] : [path]))
    return asked({ order, hidden }, over)
  }
  const sendLayout: Designer['sendLayout'] = (sent, view = LOG) => at(`/views/${view}/layout`, sent)
  const send: Designer['send'] = (sent, view = LOG) => at(`/views/${view}/columns`, sent)
  return {
    design,
    body,
    send,
    add: async (column, view) => dataIn(await send(await body(column), view))['change'] as Change,
    renaming,
    sendName,
    rename: async (field, label, view) =>
      dataIn(await sendName(await renaming(field, label), view))['change'] as Change,
    moving,
    sendArchive,
    sendRestore,
    archive: async (field, view) =>
      dataIn(await sendArchive(await moving(field), view))['change'] as Change,
    restore: async (field, over, view) =>
      dataIn(await sendRestore(await moving(field, over), view))['change'] as Change,
    editing,
    sendOptions,
    edit: async (field, what, view) =>
      dataIn(await sendOptions(await editing(field, what), view))['change'] as Change,
    placing,
    sendPlaces,
    place: async (field, what, view) =>
      dataIn(await sendPlaces(await placing(field, what), view))['change'] as Change,
    sendGroup,
    addTo: async (group, column, open = []) =>
      dataIn(await sendGroup(group, await body(column, { open })))['change'] as Change,
    arranging,
    sendLayout,
    arrange: async (over, view) =>
      dataIn(await sendLayout(await arranging(over, view), view))['change'] as Change,
    archived: (view = LOG, asks = person) => at(`/views/${view}/archived-columns?person=${asks}`),
    column: async (field, over = {}, view = LOG) => {
      const { baseVersionId } = dataIn(await design(view))
      const query = Object.entries({ person, baseVersionId, ...over }).flatMap(([name, value]) =>
        typeof value === 'string' ? [`${name}=${encodeURIComponent(value)}`] : [],
      )
      return at(`/views/${view}/columns/${encodeURIComponent(field)}?${query.join('&')}`)
    },
    revert: (patchId, over = {}, view = LOG) =>
      at(`/views/${view}/columns/revert`, { id: randomUUID(), person, patchId, ...over }),
  }
}

/** The documents of the project, the first one first. */
export const documentsOf = async (
  db: ScratchDatabase,
  projectId: string,
): Promise<readonly JsonObject[]> =>
  (await projectRows(db, projectId)).versions.map((v) => v.document as JsonObject)

/** Puts a definition in force as nothing of the product does, as the owner of the database. */
export const forceDefinition = (
  db: ScratchDatabase,
  { projectId, accountId, user }: Place,
  document: JsonObject,
): Promise<void> =>
  asOwner(db, [
    [
      `with v as (
         insert into definition_version (account_id, project_id, version_no, schema_version, document,
                                         source, parent_id, created_by)
         select $2, $1, max(version_no) + 1, '1', $3::jsonb, 'screen',
                (select current_definition_id from project where id = $1), $4
           from definition_version where project_id = $1 returning id)
       update project set current_definition_id = v.id from v where project.id = $1`,
      [projectId, accountId, JSON.stringify(document), user.id],
    ],
  ])

/** The table no longer lists the column, as the tables of a project can be: whoever opens a record gets it all the same. */
export async function withoutColumn(
  db: ScratchDatabase,
  place: Place,
  { view, path }: { readonly view: string; readonly path: string },
): Promise<void> {
  const document = structuredClone((await documentsOf(db, place.projectId)).at(-1))
  const views = document?.['views'] as Record<string, { columns: unknown[] }> | undefined
  const table = views?.[view]
  if (document === undefined || table === undefined) throw new Error(`no view ${view}`)
  table.columns = table.columns.filter((column) => column !== path)
  await forceDefinition(db, place, document)
}

/** Opens records and changes them, as the cells of a table do. */
export interface Writer {
  readonly create: (type: string, values: object) => Promise<string>
  readonly update: (type: string, id: string, version: number, changes: object) => Promise<Answer>
}
export function writer(app: Hono, { projectId }: { readonly projectId: string }, who: Who): Writer {
  const frame = (): object => ({ requestId: randomUUID(), person: who.user.id })
  const at = (path: string, body: object): Promise<Answer> =>
    ask(app, who, projectId, `/records/${path}`, { ...frame(), ...body })
  return {
    create: async (type, values) => {
      const id = randomUUID()
      dataIn(await at(`${type}/create`, { id, values }))
      return id
    },
    update: (type, id, version, changes) => at(`${type}/${id}/update`, { version, changes }),
  }
}

/** A weld of `company` on a drawing of its own. */
export async function newWeld(
  { create }: Writer,
  company: string,
  more: object = {},
): Promise<string> {
  const iso_no = `ISO-${randomUUID().slice(0, 8)}`
  const iso = await create('isometric', { iso_no, revision: '0', fabrication_company: company })
  return create('weld', { company, iso: { id: iso }, weld_no: 'W01', weld_type: 'bw', ...more })
}
