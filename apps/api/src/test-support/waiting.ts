// Requests that wait for a lock, and a connection that lies, on a real scratch database: what happens
// between two statements of one request is otherwise a matter of luck.
import { withClient, type ScratchDatabase } from '@qualitek/db/testing'
import type pg from 'pg'
import { query } from './people-db.ts'

/** Until this many statements of the database wait for a lock; throws after some seconds. */
export async function untilWaiting(db: ScratchDatabase, count = 1): Promise<void> {
  for (let i = 0; i < 400; i += 1) {
    const [row] = await query<{ n: number }>(
      db,
      `select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`,
    )
    if (row?.n === count) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('nobody waited')
}

/**
 * Holds the project row while `requests` run into it, does `between` and lets them go on. Everything
 * is committed at once, as the change of somebody who was faster. `first` runs before the row is
 * locked: what touches the account row belongs there, for every path locks that one first.
 */
export async function whileWaiting<T>(
  db: ScratchDatabase,
  projectId: string,
  requests: () => readonly Promise<T>[],
  between: (client: pg.Client) => Promise<unknown> = () => Promise.resolve(),
  first: (client: pg.Client) => Promise<unknown> = () => Promise.resolve(),
): Promise<readonly T[]> {
  return withClient(db.owner, async (client) => {
    await client.query('begin')
    await first(client)
    await client.query('select 1 from project where id = $1 for no key update', [projectId])
    const sent = requests()
    await untilWaiting(db, sent.length)
    await between(client)
    await client.query('commit')
    return Promise.all(sent)
  })
}

type Rows = readonly Readonly<Record<string, unknown>>[]

/** A pool whose answers go through `change`: it may return other rows, or throw. */
export function tamperedPool(pool: pg.Pool, change: (text: string, rows: Rows) => Rows): pg.Pool {
  const connect = async (): Promise<unknown> => {
    const client = await pool.connect()
    return {
      query: async (text: string, values?: unknown[]) => {
        const result = await client.query(text, values)
        return { ...result, rows: change(text, result.rows as Rows) }
      },
      release: () => {
        client.release()
      },
    }
  }
  return { connect } as unknown as pg.Pool
}

/** A pool that calls `after` with the text of every statement, once its answer is there, and waits for it. */
export function pausingPool(pool: pg.Pool, after: (text: string) => Promise<unknown>): pg.Pool {
  const connect = async (): Promise<unknown> => {
    const client = await pool.connect()
    return {
      query: async (text: string, values?: unknown[]) => {
        const result = await client.query(text, values)
        await after(text)
        return result
      },
      release: () => {
        client.release()
      },
    }
  }
  return { connect } as unknown as pg.Pool
}
