// A file of welders and their certificates, by somebody who sees the company of a welder and does not write it (decision
// 0034 §6; 227, 236), with the session of the page itself on a real database: no certificate goes to a welder of another
// company than the file says. All of it is made up.
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { thenSetup, usableEntry } from '../../../web/src/import/entry.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { captureLogger } from '../test-support/fakes.ts'
import {
  dataOf,
  newMember,
  newParty,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { documentsOf, forceDefinition, readyPlace } from '../test-support/table-projects.ts'

/** As much of the session (import/session.ts) as is used here. It is typed for a browser, which this program is not. */
interface Column {
  readonly at: number
  readonly path: string | null
  readonly isSaid: boolean
}
interface Session {
  state: () => {
    readonly phase: string
    readonly mapping: { readonly columns: readonly Column[] } | null
    readonly then: { readonly mapping: { readonly columns: readonly Column[] } | null } | null
  }
  chooseFile: (file: unknown) => Promise<void>
  setColumn: (at: number, path: null) => Promise<void>
  toQuestions: () => Promise<void>
  compare: () => Promise<void>
  write: () => Promise<void>
  close: () => void
}
type Rows = readonly (readonly (string | { readonly date: string })[])[]
const webFile = (name: string): string =>
  new URL(`../../../web/src/import/${name}`, import.meta.url).href
const { createImportSession } = (await import(webFile('session.ts'))) as {
  createImportSession: (options: object) => Session
}
const { bookOf, FILE, workHere } = (await import(webFile('test-import.ts'))) as {
  bookOf: (rows: Rows) => unknown
  FILE: unknown
  workHere: (book: unknown) => unknown
}

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let engineer: Person

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger: captureLogger().logger }).app
  place = await readyPlace(app)
  await newParty(place, 'subcontractor', 'Taşeron A')
  await newParty(place, 'subcontractor', 'Taşeron B')
  const partyId = await newParty(place, 'main_contractor')
  engineer = await newMember(app, h.db, place, { roleKeys: ['welding_engineer'], partyId })
})
afterAll(async () => {
  await h?.close()
})

/** As the window of the page does it, with nothing said but what has to be; what is offered of the certificates. */
async function uploaded(rows: Rows): Promise<unknown> {
  const { page, user } = engineer
  const view = await dataOf(page.view(place.projectId, 'welder_grid'))
  const { imports, recordType, columns, lists } = view
  const entry = imports == null ? null : usableEntry(imports.entries, imports.rights)
  if (entry === null) throw new Error('nothing is uploaded here')
  const table = { recordType, columns, others: imports?.others, lists }
  const then = thenSetup(entry.then, table)
  const setup = {
    ...{ table, entry, context: { locale: 'tr', today: '2027-01-02' } },
    ...(then === undefined ? {} : { then }),
  }
  const session = createImportSession({
    ...{ client: page.imports, setup },
    resolve: (...asked: Parameters<typeof page.resolve>) => page.resolve(...asked),
    options: (...asked: Parameters<typeof page.options>) => page.options(...asked),
    ...{ projectId: place.projectId, person: user.id },
    connect: () => workHere(bookOf(rows)),
    wait: () => Promise.resolve(),
  })
  await session.chooseFile(FILE)
  // A column nobody knows goes nowhere.
  for (const { at, path, isSaid } of session.state().mapping?.columns ?? [])
    if (path === null && !isSaid && session.state().then?.mapping?.columns[at]?.path == null)
      await session.setColumn(at, null)
  if (session.state().phase === 'mapping') await session.toQuestions()
  if (session.state().phase === 'questions') await session.compare()
  expect(session.state().phase).toBe('compared')
  await session.write()
  session.close()
  return entry.then
}
const certificates = async (): Promise<readonly string[]> =>
  (
    await query<{ readonly no: string }>(
      harness().db,
      `select data ->> 'cert_no' as no from record
        where project_id = $1 and type = 'qualification' and deleted_at is null order by 1`,
      [place.projectId],
    )
  ).map(({ no }) => no)
const UNTIL = { date: '2029-05-01' }

describe('the certificates of a welder of another company', () => {
  it('wait with the ready role, and go to nobody in any file once the role only reads the company', async () => {
    const list = ['WELDER NO', 'COMPANY', 'CERTIFICATE NO', 'EXPIRY DATE']
    expect(await uploaded([list, ['K-3', 'Taşeron A', 'Z-0', UNTIL]])).toHaveProperty('type')
    expect(await certificates()).toEqual(['Z-0'])
    await uploaded([list, ['K-3', 'Taşeron B', 'Z-1', UNTIL]])
    expect(await certificates()).toEqual(['Z-0'])

    // The page of the roles does not let it be so: a project that came by it in another way has it all the same.
    const document = structuredClone((await documentsOf(harness().db, place.projectId)).at(-1))
    const roles = document?.['roles'] as Record<string, { readonly_fields?: object }> | undefined
    const role = roles?.['welding_engineer']
    if (document === undefined || role === undefined) throw new Error('no such role')
    role.readonly_fields = { ...role.readonly_fields, welder: ['company'] }
    await forceDefinition(harness().db, place, document)
    const closed = { isClosed: true }
    for (const rows of [
      [list, ['K-3', 'Taşeron B', 'Z-2', UNTIL]],
      [
        ['WELDER NO', 'FIRMASI', 'CERTIFICATE NO', 'EXPIRY DATE'],
        ['K-3', 'Taşeron B', 'Z-3', UNTIL],
      ],
      [
        ['WELDER NO', 'CERTIFICATE NO', 'EXPIRY DATE'],
        ['K-3', 'Z-4', UNTIL],
      ],
    ])
      expect(await uploaded(rows)).toMatchObject(closed)
    expect(await certificates()).toEqual(['Z-0'])
  })
})
