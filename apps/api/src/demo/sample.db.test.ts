// The whole sample in a project with the packages as they are (decision 0026 §5): every record goes to the server's own
// writer as the reader gives it, with nothing left out for a field that is not there. Whoever raises the version of a
// package and breaks the sample sees it here.
import { randomBytes, randomUUID } from 'node:crypto'
import { runInProjectScope } from '@qualitek/db/query'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  recordWriter,
  writeRecords,
} from '@qualitek/engine'
import type { JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { installed, type OwnedProject } from '../test-support/installs.ts'
import { dataOf, personOf, query } from '../test-support/people-db.ts'
import { asOwner, newAccount, newProject, registerUser } from '../test-support/projects.ts'
import { readSample, sampleRecords, type ReadyRecord } from './sample.ts'

const catalog = loadCatalog()
const sample = readSample(catalog)
if (sample === null) throw new Error('no sample')
const CHUNK = 400

let h: DbHarness
let app: Hono
beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(catalog) }).app
})
afterAll(async () => {
  await h.close()
})

/** Writes them as the owner of the project; every answer has to be that all are written. */
async function writeAll(
  { user, projectId }: OwnedProject,
  records: readonly ReadyRecord[],
): Promise<void> {
  const [version] = await query<{ document: JsonObject }>(
    h.db,
    `select v.document from project p join definition_version v on v.id = p.current_definition_id
      where p.id = $1`,
    [projectId],
  )
  if (version === undefined) throw new Error('no definition')
  const compiled = compileAccess(version.document)
  const models = compileRecords(version.document)
  const token = randomBytes(32)
  await asOwner(h.db, [
    [
      `insert into app_session (user_id, token_hash, expires_at) values ($1, $2, now() + interval '1 hour')`,
      [user.id, token],
    ],
  ])
  for (let from = 0; from < records.length; from += CHUNK) {
    const rows = records.slice(from, from + CHUNK)
    const done = await runInProjectScope(
      h.kysely,
      {
        ...{ tokenHash: token, userId: user.id, projectId },
        ...({ mode: 'write', projectLock: 'share' } as const),
      },
      (tx, scope) => {
        const { roleKeys, partyId } = scope
        const person = { accountOwner: false, isMember: true, roleKeys, partyId, people: null }
        const writer = recordWriter(scope, { access: effectiveAccess(compiled, person), models })
        return writeRecords(tx, writer, { requestId: randomUUID(), person: user.id, rows })
      },
    )
    expect(done?.value).toMatchObject({ outcome: 'written', refused: [] })
    expect(done?.value.outcome === 'written' && done.value.written.length).toBe(rows.length)
  }
}

it.each([
  ['today', '2026-12-30T21:30:00Z', '2026-12-31'],
  ['a year from now', '2027-12-31T21:30:00Z', '2028-01-01'],
])('is written without one refusal into a project opened %s', async (_name, openedAt, day) => {
  const user = await registerUser(app)
  const accountId = await newAccount(app, user, 'Örnek Firma')
  const projectId = await newProject(app, user, accountId, sample.name.tr)
  const own = { user, accountId, projectId }
  await installed(app, own, sample.packages)
  const { page } = personOf(app, user)
  const parties = new Map<string, string>()
  for (const { name, kind } of sample.parties) {
    const id = randomUUID()
    await dataOf(page.addParty(projectId, { id, name, kind }))
    parties.set(name, id)
  }
  const records = sampleRecords(sample, {
    ...{ id: projectId, openedAt: new Date(openedAt), timeZone: 'Europe/Istanbul', parties },
  })
  await writeAll(own, records)

  const counts = await query<{ type: string; n: number }>(
    h.db,
    'select type, count(*)::int as n from record where project_id = $1 group by type',
    [projectId],
  )
  const expected = Map.groupBy(sample.records, ({ type }) => type)
  expect(new Map(counts.map(({ type, n }) => [type, n]))).toEqual(
    new Map([...expected].map(([type, all]) => [type, all.length])),
  )
  // half past midnight at the site: the newest day is the one the project was opened on there
  const newest = await query(
    h.db,
    `select max(v #>> '{}') as day from record r, jsonb_path_query(r.data, 'strict $.**') v
      where r.project_id = $1 and jsonb_typeof(v) = 'string' and v #>> '{}' ~ '^\\d{4}-\\d\\d-\\d\\d$'`,
    [projectId],
  )
  expect(newest).toEqual([{ day }])
})
