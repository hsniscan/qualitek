// Several runs meet on a server that has none of the roles yet, as on a new CI machine: each finds
// no role and creates it. The runner's own lock covers one database only, so the scratch databases
// repeat the work (pastRoleCollisions). The roles here are throwaway ones.
import type pg from 'pg'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { roleTracker } from './helpers/roles.ts'
import { ensureAppRoles } from '../src/app-role.ts'
import { createScratchDatabase, pastRoleCollisions, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

const RUNS = 6
const ROUNDS = 12

let db: ScratchDatabase
let clients: pg.Client[] = []
const roles = roleTracker()

beforeAll(async () => {
  db = await createScratchDatabase()
  clients = await Promise.all(Array.from({ length: RUNS }, () => db.owner()))
})

afterAll(async () => {
  const [first] = clients
  if (first !== undefined) await roles.dropAll(first)
  await teardown(clients, db)
})

it('runs that all create the roles end with them, whatever the server says to the late ones', async () => {
  const collisions = new Set<string>()
  for (let round = 0; round < ROUNDS; round += 1) {
    const app = { user: roles.name(), password: 'tmp-made-up' }
    const group = roles.name('qualitek_tmp_grp')
    await Promise.all(
      clients.map((client) =>
        pastRoleCollisions(async () => {
          try {
            await ensureAppRoles(client, app, group)
          } catch (error) {
            collisions.add(error instanceof Error ? error.message.replace(/"[^"]*"/g, '…') : '?')
            throw error
          }
        }),
      ),
    )
    const made = await clients[0]?.query('select 1 from pg_roles where rolname = any ($1)', [
      [app.user, group],
    ])
    expect(made?.rowCount).toBe(2)
  }
  // Otherwise the runs never met and nothing was tested.
  expect([...collisions]).not.toEqual([])
})
