// 0039 on a database that is not empty: an account closed by hand before it, which has no closed_at,
// does not stop it, and nothing is made up for that account.
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import {
  accountReopen,
  newAccount,
  newUserWithSession,
  myAccounts,
  myClosedAccounts,
  setAccountStatus,
} from './helpers/accounts.ts'
import { beforeMigration } from './helpers/old-database.ts'
import { withClient } from '../src/testing/scratch.ts'

it('keeps every account and its members as they were', async () => {
  await beforeMigration('0039_account_close.sql', async (old, owner, apply) => {
    await withClient(old.app, async (app) => {
      const people = []
      for (const status of ['active', 'suspended', 'closed'] as const) {
        const boss = await newUserWithSession(app)
        const id = await newAccount(app, boss, `Firma ${randomUUID()}`)
        await setAccountStatus(owner, id, status)
        people.push({ boss, id, status })
      }
      const read = async (): Promise<readonly unknown[]> =>
        (
          await owner.query<Readonly<Record<string, unknown>>>(
            `select to_jsonb(a) - 'closed_at' - 'closed_by' as a, to_jsonb(m) as m
               from account as a join account_member as m on m.account_id = a.id order by a.id`,
          )
        ).rows
      const before = await read()
      await apply()
      expect(await read()).toEqual(before)
      const dated = await owner.query(
        'select 1 from account where closed_at is not null or closed_by is not null',
      )
      expect(dated.rowCount).toBe(0)
      for (const { boss, id, status } of people) {
        const listed = (await myAccounts(app, boss.token)).map((a) => a.status)
        expect(listed).toEqual(status === 'closed' ? [] : [status])
        expect(await myClosedAccounts(app, boss.token)).toEqual([])
        expect((await accountReopen(app, boss.token, id)).outcome).toBe(
          status === 'active' ? 'reopened' : 'account_inactive',
        )
      }
    })
  })
})
