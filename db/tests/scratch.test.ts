// The scratch databases themselves: several test runs share one server, and with it the roles.
import { describe, expect, it } from 'vitest'
import {
  createEmptyScratchDatabase,
  pastRoleCollisions,
  settings,
  type ScratchDatabase,
} from '../src/testing/index.ts'

const collision = (): Error => new Error('tuple concurrently updated')

describe('test runs that change the roles at the same moment', () => {
  it('are repeated until one goes through', async () => {
    let calls = 0
    const result = await pastRoleCollisions(() => {
      calls += 1
      return calls < 4 ? Promise.reject(collision()) : Promise.resolve('done')
    })
    expect([result, calls]).toEqual(['done', 4])
  })

  it('are repeated too while the application role has something open in another database', async () => {
    let calls = 0
    const user = settings().app.user
    await pastRoleCollisions(() => {
      calls += 1
      return calls < 3
        ? Promise.reject(new Error(`the role "${user}" owns objects (table x)`))
        : Promise.resolve()
    })
    expect(calls).toBe(3)
    // The refusal itself is tested with other roles and comes through at once.
    const refused = pastRoleCollisions(() => {
      calls += 1
      return Promise.reject(new Error('the role "tmp_other" owns objects (table x)'))
    })
    await expect(refused).rejects.toThrow('owns objects')
    expect(calls).toBe(4)
  })

  it.each(['pg_authid_rolname_index', 'pg_auth_members_role_member_index'])(
    'are repeated when both create the role on a new server (%s)',
    async (index) => {
      let calls = 0
      await pastRoleCollisions(() => {
        calls += 1
        const message = `duplicate key value violates unique constraint "${index}"`
        return calls < 2 ? Promise.reject(new Error(message)) : Promise.resolve()
      })
      expect(calls).toBe(2)
    },
  )

  it('are given up in the end', async () => {
    await expect(pastRoleCollisions(() => Promise.reject(collision()))).rejects.toThrow(
      'tuple concurrently updated',
    )
  })

  it('do not hide any other error', async () => {
    let calls = 0
    const failing = pastRoleCollisions(() => {
      calls += 1
      return Promise.reject(new Error('relation "x" does not exist'))
    })
    await expect(failing).rejects.toThrow('relation "x" does not exist')
    expect(calls).toBe(1)
  })

  it('all end with a migrated database', async () => {
    const made: ScratchDatabase[] = []
    try {
      for (let i = 0; i < 8; i += 1) made.push(await createEmptyScratchDatabase())
      const results = await Promise.all(made.map((db) => db.migrate()))
      expect(new Set(results.map((result) => JSON.stringify(result))).size).toBe(1)
    } finally {
      for (const db of made) await db.drop()
    }
  })
})
