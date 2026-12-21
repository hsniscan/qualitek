// Time zone names a browser reports (decision 0011 §2). Browsers and Node take their list from
// ICU, which still reports some legacy IANA names (Asia/Calcutta, Europe/Kiev, ...) that this
// server's pg_timezone_names lists only in their canonical form. The API maps every name through
// canonicalTimeZone before app_project_create; this test takes every name this Node reports,
// maps it, and asks the database itself. A Node/ICU or tzdata update that opens a new gap fails
// here and names the zones.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TIME_ZONE_ALIASES, canonicalTimeZone } from '../src/time-zones.ts'
import { newAccount, newUserWithSession, projectCreate } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

async function listedZones(): Promise<ReadonlySet<string>> {
  const r = await owner.query<{ name: string }>('select name from pg_timezone_names')
  return new Set(r.rows.map((row) => row.name))
}

/** The time zones app_project_create refuses, each tried in a savepoint that is rolled back. */
async function refusedByCreate(
  user: User,
  accountId: string,
  zones: readonly string[],
): Promise<string[]> {
  const refused: string[] = []
  await app.query('begin')
  try {
    for (const zone of zones) {
      await app.query('savepoint zone')
      try {
        const r = await projectCreate(app, user.token, accountId, { timezone: zone })
        if (r.outcome !== 'created' || r.timezone !== zone) refused.push(`${zone} (${r.outcome})`)
      } catch {
        refused.push(zone)
      }
      await app.query('rollback to savepoint zone')
    }
  } finally {
    await app.query('rollback')
  }
  return refused
}

describe('canonicalTimeZone against the database', () => {
  it('every alias target is listed in pg_timezone_names and no alias source is', async () => {
    const listed = await listedZones()
    const entries = Object.entries(TIME_ZONE_ALIASES)
    expect(entries.length).toBeGreaterThan(0)
    expect(entries.filter(([, target]) => !listed.has(target))).toEqual([])
    // An alias for a name the database knows would change a name that needs no change.
    expect(entries.filter(([source]) => listed.has(source))).toEqual([])
  })

  it('every time zone this Node reports, mapped, is listed and accepted by app_project_create', async () => {
    const reported = Intl.supportedValuesOf('timeZone')
    expect(reported.length).toBeGreaterThan(300)
    const mapped = [...new Set(reported.map(canonicalTimeZone))]

    const listed = await listedZones()
    expect(mapped.filter((zone) => !listed.has(zone))).toEqual([])

    const user = await newUserWithSession(app)
    const accountId = await newAccount(app, user)
    expect(await refusedByCreate(user, accountId, mapped)).toEqual([])
  })
})
