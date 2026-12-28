/**
 * Adding a column to the weld log for everybody and taking it back (decision 0031 §8, K16: a second each, among 100,000
 * records), as the panel asks for it over HTTP: what it opens with, what the column would do, adding it, and taking it
 * back when 10,000 welds were changed since, ten values each. That is the question whether anything was written into the
 * column at its longest: the answer is no, so every one of those welds is looked at, and nobody writes a record meanwhile.
 * What the database believes about its tables is what it believed before those welds were changed, as in the minutes after
 * a large import. Then another name for a column of the packages and for a link, with the page of each, which counts
 * the records that have it and asks whether it can be taken away. Then a column of the packages is taken away and comes
 * back, with the list of those that were, three of them (K32). Then a column of thirty options of its own, open to every
 * role outside the house that reads the welds (K53). Every run asks of a definition nobody has asked of before.
 */
import { randomUUID } from 'node:crypto'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import { withClient } from '../../db/src/testing/scratch.ts'
import { createLogger } from '../../apps/api/src/logger.ts'
import { createRateLimiter } from '../../apps/api/src/packages/rate-limit.ts'
import { DEFAULT_SERVER_LIMITS, startServer } from '../../apps/api/src/server.ts'
import { createDbHarness } from '../../apps/api/src/test-support/db-harness.ts'
import { registerUser } from '../../apps/api/src/test-support/projects.ts'
import { ask, middle } from './undo.ts'
import type { Result } from './undo.ts'
import type { World } from './world.ts'

const LIMIT = 1000
const CHANGED = 10_000
const VALUES = 10

export async function columnsOverHttp(db: ScratchDatabase, at: World, runs: number): Promise<readonly Result[]> {
  const harness = await createDbHarness(db)
  const logger = createLogger({ level: 'error', write: (line) => process.stderr.write(line) })
  // more in a minute than one person may ask for in an hour
  const tableLimiter = createRateLimiter({ now: () => performance.now(), limit: 1000 })
  const { app } = harness.app({ logger, projects: { tableLimiter } })
  const me = await registerUser(app)
  await withClient(db.owner, async (client) => {
    await client.query(
      `update project set current_definition_id = (select id from definition_version where project_id = $1) where id = $1`,
      [at.projectId],
    )
    await client.query(
      `insert into account_member (account_id, user_id, account_role, created_by) values ($1, $2, 'owner', $2)`,
      [at.accountId, me.id],
    )
  })
  const { address, close } = await startServer(app, { hostname: '127.0.0.1', port: 0, limits: DEFAULT_SERVER_LIMITS })
  const view = `/api/projects/${at.projectId}/views/weld_log_grid`
  const design = `/design?person=${me.id}`
  const times = Object.fromEntries(
    [
      ...['opened', 'asked', 'added', 'openedAgain', 'undone', 'page', 'linkPage', 'nameAsked', 'renamed', 'nameUndone'],
      ...['freePage', 'awayAsked', 'away', 'list', 'backAsked', 'back', 'backUndone'],
      ...['kindAsked', 'kindAdded', 'kindUndone'],
    ].map((name): [string, number[]] => [name, []]),
  ) as Record<string, number[]>
  const timed = async (name: string, status: number, path: string, body?: object): Promise<unknown> => {
    const start = performance.now()
    const answer = await ask(address, me, `${view}${path}`, body === undefined ? undefined : { person: me.id, ...body })
    times[name]?.push(performance.now() - start)
    if (answer.status !== status) throw new Error(`${name}: ${String(answer.status)}`)
    return answer.data
  }
  const versionNow = async (): Promise<string> =>
    ((await timed('unmeasured', 200, design)) as { baseVersionId: string }).baseVersionId
  /** One change of a column that is there or was. */
  const move = async (name: string, way: 'archive' | 'restore', field: string, confirmed = true): Promise<string> => {
    const sent = { id: randomUUID(), baseVersionId: await versionNow(), field, confirmed }
    await timed(name, confirmed ? 201 : 200, `/columns/${way}`, sent)
    return sent.id
  }
  /** Ten values of each of these welds, written after the column was there; none of them into it. Others every time. */
  const changeMany = (run: number): Promise<unknown> =>
    withClient(db.owner, async (client) => {
      const operation = randomUUID()
      await client.query(
        `insert into operation (id, account_id, project_id, kind, actor_id, created_by, definition_version_id)
         select $1, $2, $3, 'bulk_edit', $4, $4, current_definition_id from project where id = $3`,
        [operation, at.accountId, at.projectId, at.me],
      )
      await client.query(
        `with these as (select id from record where project_id = $2 and type = 'weld' and deleted_at is null
                         order by md5(id::text) limit $5 offset $7),
              written as (insert into record_change (account_id, project_id, created_by, operation_id, record_id, record_type,
                                                     path, old_value, new_value)
                          select $1, $2, $3, $4, id, 'weld', 'size_inch', to_jsonb(n), to_jsonb(n + 1)
                            from these, generate_series(1, $6) n)
         update record r set updated_at = now(), version = version + 1 from these where r.id = these.id`,
        [at.accountId, at.projectId, at.me, operation, CHANGED, VALUES, (run % 8) * CHANGED],
      )
    })
  /** So that the next run looks at its own: the question goes a minute back. */
  const letTimePass = (): Promise<unknown> =>
    withClient(db.owner, (client) =>
      client.query(`update record set updated_at = updated_at - interval '1 hour' where updated_at > now() - interval '1 hour'`),
    )
  try {
    // the records of the bench were written a moment ago, all of them
    await letTimePass()
    await withClient(db.owner, (client) => client.query('vacuum analyze record'))
    for (const field of ['noi_no', 'noi_result']) await move('unmeasured', 'archive', field)
    for (let i = 0; i < runs; i += 1) {
      const { baseVersionId } = (await timed('opened', 200, design)) as { baseVersionId: string }
      const column = { label: `Paint ${String(i)}`, type: 'text', after: 'weld_no' }
      const sent = { id: randomUUID(), baseVersionId, column }
      await timed('asked', 200, '/columns', { ...sent, confirmed: false })
      await timed('added', 201, '/columns', { ...sent, confirmed: true })
      await changeMany(i)
      const { undo } = (await timed('openedAgain', 200, design)) as { undo: { isUsed: boolean } }
      if (undo.isUsed) throw new Error('nothing was written into the column')
      await timed('undone', 201, '/columns/revert', { id: randomUUID(), patchId: sent.id })
      const now = (await timed('opened', 200, design)) as { baseVersionId: string }
      const query = `?person=${me.id}&baseVersionId=${now.baseVersionId}`
      const { filled } = (await timed('page', 200, `/columns/size_inch${query}`)) as { filled: number }
      const leads = (await timed('linkPage', 200, `/columns/iso${query}`)) as { filled: number }
      if (filled === 0 || leads.filled === 0) throw new Error('no record has the column')
      const name = { id: randomUUID(), baseVersionId: now.baseVersionId, field: 'size_inch', label: `Size ${String(i)}` }
      await timed('nameAsked', 200, '/columns/rename', { ...name, confirmed: false })
      await timed('renamed', 201, '/columns/rename', { ...name, confirmed: true })
      await timed('nameUndone', 201, '/columns/revert', { id: randomUUID(), patchId: name.id })
      const free = `?person=${me.id}&baseVersionId=${await versionNow()}`
      const { removal } = (await timed('freePage', 200, `/columns/noi_date${free}`)) as { removal: { isAllowed: boolean } }
      if (!removal.isAllowed) throw new Error('the column cannot be taken away')
      await move('awayAsked', 'archive', 'noi_date', false)
      await move('away', 'archive', 'noi_date')
      const list = (await timed('list', 200, `/archived-columns?person=${me.id}`)) as { columns: readonly unknown[] }
      if (list.columns.length !== 3) throw new Error('three columns were taken away')
      await move('backAsked', 'restore', 'noi_date', false)
      const patchId = await move('back', 'restore', 'noi_date')
      await timed('backUndone', 201, '/columns/revert', { id: randomUUID(), patchId })
      await move('unmeasured', 'restore', 'noi_date')
      const options = Array.from({ length: 30 }, (_v, n) => `Option ${String(n)}`)
      const turn = { label: `Shift ${String(i)}`, type: 'choice', after: 'weld_no', options }
      const kind = { id: randomUUID(), baseVersionId: await versionNow(), column: turn }
      const asked = (await timed('kindAsked', 200, '/columns', { ...kind, confirmed: false })) as {
        effect: { outside: readonly { role: string; may: readonly string[] }[] }
      }
      const open = asked.effect.outside.map(({ role, may }) => ({ role, may: may.at(-1) }))
      if (open.length === 0 || open.some(({ may }) => may === undefined)) throw new Error('nothing can be opened')
      await timed('kindAdded', 201, '/columns', { ...kind, open, confirmed: true })
      await timed('kindUndone', 201, '/columns/revert', { id: randomUUID(), patchId: kind.id })
      await letTimePass()
    }
    const line = (name: string, of: string): Result => ({ name, ...middle(times[of] ?? []), limit: LIMIT })
    const since = `${String(CHANGED)} kayıt değişmişken`
    return [
      line('Sütun. Panelin açılışı', 'opened'),
      line('Sütun. Etkisi', 'asked'),
      line('Sütun. Eklenmesi', 'added'),
      line(`Sütun. Panelin açılışı, ${since}`, 'openedAgain'),
      line(`Sütun. Geri alınması, ${since}`, 'undone'),
      line('Sütun. Sayfası, sayısıyla', 'page'),
      line('Sütun. Bağ sütununun sayfası, sayısıyla', 'linkPage'),
      line('Sütun. Yeni adın etkisi', 'nameAsked'),
      line('Sütun. Adının değişmesi', 'renamed'),
      line('Sütun. Adının geri alınması', 'nameUndone'),
      line('Sütun. Kaldırılabilen sütunun sayfası, sayısıyla', 'freePage'),
      line('Sütun. Kaldırmanın etkisi', 'awayAsked'),
      line('Sütun. Kaldırılması', 'away'),
      line('Sütun. Arşiv listesi, üç sütunla', 'list'),
      line('Sütun. Geri getirmenin etkisi', 'backAsked'),
      line('Sütun. Geri getirilmesi', 'back'),
      line('Sütun. Geri getirmenin geri alınması', 'backUndone'),
      line('Sütun. Kendi listesiyle, etkisi', 'kindAsked'),
      line('Sütun. Kendi listesiyle ve dış rollere açık, eklenmesi', 'kindAdded'),
      line('Sütun. Kendi listesiyle, geri alınması', 'kindUndone'),
    ]
  } finally {
    await close()
    await harness.pool.end()
  }
}
