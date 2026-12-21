// Table ACLs and default privileges (M3, L1 of the third review). Every table in a non-system
// schema is owned by the migration owner, and its table and column ACLs name only the owner and
// qualitek_app_access: no PUBLIC, no third role. pg_default_acl holds exactly the one entry 0001
// writes (functions: owner only). Each guard is proven by breaking the rule inside a transaction
// that is rolled back; the throwaway roles are created in that transaction, so they disappear
// with it (afterAll drops any that survived).
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { APP_ACCESS_ROLE } from '../src/app-role.ts'
import { defaultAcls, expectedDefaultAcls, tableAclProblems } from './helpers/acl.ts'
import { roleTracker } from './helpers/roles.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let ownerRole: string
const roles = roleTracker()

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  ownerRole = db.settings.owner.user
})

afterAll(async () => {
  const client = owner as pg.Client | undefined
  if (client !== undefined) await roles.dropAll(client)
  await teardown([owner], db)
})

/** Runs ddl in a transaction, returns check(), rolls everything back. */
async function withProbe<T>(ddl: string, check: () => Promise<T>): Promise<T> {
  await owner.query('begin')
  try {
    await owner.query(ddl)
    return await check()
  } finally {
    await owner.query('rollback')
  }
}

const aclProblems = (): Promise<readonly string[]> => tableAclProblems(owner, ownerRole)

describe('table ACLs name only the owner and the access group (M3)', () => {
  it('the migrated schema passes, and the check really reads the grants', async () => {
    expect(await aclProblems()).toEqual([])
    // Control: with another name for the access group, its grants become problems.
    const strict = await tableAclProblems(owner, ownerRole, 'qualitek_no_such_group')
    expect(strict).toEqual(
      expect.arrayContaining([expect.stringMatching(new RegExp(`^record: .*${APP_ACCESS_ROLE}`))]),
    )
  })

  it('catches a grant to PUBLIC on a table', async () => {
    const problems = await withProbe('grant select on record to public', aclProblems)
    expect(problems).toEqual([expect.stringMatching(/^record: .*grants to PUBLIC/)])
  })

  it('catches a column grant to PUBLIC', async () => {
    const problems = await withProbe('grant select (id) on party to public', aclProblems)
    expect(problems).toEqual([expect.stringMatching(/^party: .*grants to PUBLIC/)])
  })

  it('catches a grant to a third role', async () => {
    const third = roles.name()
    const problems = await withProbe(
      `create role ${third} nologin; grant select on step_instance to ${third}`,
      aclProblems,
    )
    expect(problems).toEqual([
      expect.stringMatching(new RegExp(`^step_instance: .*grants to ${third}`)),
    ])
  })

  it('catches a table owned by another role, in any schema', async () => {
    const other = roles.name()
    const problems = await withProbe(
      `create role ${other} nologin;
       create schema guard_schema;
       create table guard_schema.guard_probe (id int);
       alter table guard_schema.guard_probe owner to ${other}`,
      aclProblems,
    )
    expect(problems).toEqual([
      expect.stringMatching(new RegExp(`^guard_schema\\.guard_probe: .*owned by ${other}`)),
    ])
  })
})

describe('default privileges (L1)', () => {
  it('pg_default_acl holds exactly the functions entry of 0001: owner only, no PUBLIC', async () => {
    expect(await defaultAcls(owner)).toEqual(expectedDefaultAcls(ownerRole))
  })

  it('catches default privileges that grant tables to the access group', async () => {
    const acls = await withProbe(
      `alter default privileges grant select on tables to ${APP_ACCESS_ROLE}`,
      () => defaultAcls(owner),
    )
    expect(acls).not.toEqual(expectedDefaultAcls(ownerRole))
    const tables = acls.filter((entry) => entry.objtype === 'r')
    expect(tables.flatMap((entry) => entry.entries)).toContain(`${APP_ACCESS_ROLE}:SELECT`)
  })

  it('catches default privileges that give functions back to PUBLIC', async () => {
    const acls = await withProbe(
      'alter default privileges grant execute on functions to public',
      () => defaultAcls(owner),
    )
    expect(acls).not.toEqual(expectedDefaultAcls(ownerRole))
  })
})
