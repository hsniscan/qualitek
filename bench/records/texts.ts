/**
 * Linking the texts of a group on many welds as the page asks for it (decision 0034 §4a): what is asked before, a part
 * of a thousand, ten thousand in ten parts, and undoing them. Over HTTP, on 100,000 welds of which 11,412 have a text in
 * the place of their WPS. No other person writes meanwhile.
 */
import { randomUUID } from 'node:crypto'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import { withClient } from '../../db/src/testing/scratch.ts'
import { createLogger } from '../../apps/api/src/logger.ts'
import { DEFAULT_SERVER_LIMITS, startServer } from '../../apps/api/src/server.ts'
import { createDbHarness } from '../../apps/api/src/test-support/db-harness.ts'
import { registerUser } from '../../apps/api/src/test-support/projects.ts'
import { ask, middle } from './undo.ts'
import type { Answer, Result } from './undo.ts'
import { PARTY } from './world.ts'
import type { World } from './world.ts'

const LIMIT = { check: 1000, part: 1000, all: 10_000 }
const PART = 1000
const GROUPS = [
  { count: 412, party: PARTY.sub1 },
  { count: 1000, party: PARTY.sub2 },
  { count: 10_000, party: PARTY.sub3 },
] as const

interface Group {
  readonly count: number
  readonly party: string
  readonly text: string
}
interface Checked {
  readonly candidates: readonly { readonly id: string; readonly version: number }[]
  readonly total: number
  readonly items: readonly { readonly id: string; readonly version: number }[]
}

export async function bindOverHttp(db: ScratchDatabase, at: World, runs: number): Promise<readonly Result[]> {
  const harness = await createDbHarness(db)
  const logger = createLogger({ level: 'error', write: (line) => process.stderr.write(line) })
  const { app } = harness.app({ logger })
  const me = await registerUser(app)
  const groups = await withClient(db.owner, async (client): Promise<readonly Group[]> => {
    await client.query(
      `update project set current_definition_id = (select id from definition_version where project_id = $1) where id = $1`,
      [at.projectId],
    )
    await client.query(
      `insert into project_member (account_id, project_id, user_id, party_id, role_keys, created_by)
       values ($1, $2, $3, $4, '{qc_engineer}', $3)`,
      [at.accountId, at.projectId, me.id, PARTY.main],
    )
    const made: Group[] = []
    for (const { count, party } of GROUPS) {
      const { rows } = await client.query<{ key: string }>(
        `select key from record where project_id = $1 and type = 'wps' and party_id = $2 order by key limit 1`,
        [at.projectId, party],
      )
      const text = rows[0]?.key ?? ''
      const values = [at.projectId, party, count]
      await client.query(
        `with w as (select id from record where project_id = $1 and type = 'weld' and party_id = $2 and deleted_at is null
                     order by md5(key) limit $3),
              gone as (update record_link l set deleted_at = now(), deleted_by = $5 from w where l.from_id = w.id and l.field = 'wps')
         update record r set data = r.data || jsonb_build_object('$text', jsonb_build_object('wps', $4::text))
           from w where r.id = w.id`,
        [...values, text, me.id],
      )
      made.push({ count, party, text })
    }
    await client.query('vacuum analyze record, record_link')
    return made
  })
  const { address, close } = await startServer(app, { hostname: '127.0.0.1', port: 0, limits: DEFAULT_SERVER_LIMITS })
  const project = `/api/projects/${at.projectId}`
  const sent = async (path: string, body: object): Promise<readonly [Answer['data'], number]> => {
    const start = performance.now()
    const { status, data } = await ask(address, me, `${project}${path}`, body)
    if (status !== 200) throw new Error(`${path}: ${String(status)}`)
    return [data, performance.now() - start]
  }
  const results: Result[] = []
  try {
    for (const { count, party, text } of groups) {
      const [asks, parts, whole, undoing]: [number[], number[], number[], number[]] = [[], [], [], []]
      const group = { path: 'wps', text, party }
      for (let i = 0; i < runs; i += 1) {
        const [data, ms] = await sent('/records/weld/texts/bind/check', group)
        const { candidates, total, items } = data as unknown as Checked
        const [target] = candidates
        if (total !== count || target === undefined) throw new Error(`${text}: ${String(total)}`)
        asks.push(ms)
        const frame = { ...group, requestId: randomUUID(), person: me.id, target: { id: target.id, version: target.version } }
        let [operationId, spent] = ['', 0]
        for (let from = 0; from < items.length; from += PART) {
          const [bound, took] = await sent('/records/weld/texts/bind', { ...frame, items: items.slice(from, from + PART) })
          if (bound.skipped?.length !== 0) throw new Error('not linked')
          operationId = bound.operationId ?? ''
          parts.push(took)
          spent += took
        }
        whole.push(spent)
        const body = { requestId: randomUUID(), person: me.id }
        undoing.push((await sent(`/operations/${operationId}/revert`, body))[1])
      }
      const name = `Toplu bağlama. ${String(count)} hücre`
      results.push(
        { name: `${name}: adaylar ve kayıtlar`, ...middle(asks), limit: LIMIT.check },
        { name: `${name}: bir parça`, ...middle(parts), limit: LIMIT.part },
        { name: `${name}: hepsi`, ...middle(whole), limit: LIMIT.all },
        { name: `${name}: geri alma`, ...middle(undoing), limit: LIMIT.all },
      )
    }
    return results
  } finally {
    await close()
    await harness.pool.end()
  }
}
