/**
 * Adding a column to the weld log for everybody and taking it back (decision 0031 §8, K16: a second each, among 100,000
 * records), as the panel asks for it over HTTP: what it opens with, what the column would do, adding it, and taking it
 * back when 10,000 welds were changed since, ten values each. That is the question whether anything was written into the
 * column at its longest: the answer is no, so every one of those welds is looked at, and nobody writes a record meanwhile.
 * What the database believes about its tables is what it believed before those welds were changed, as in the minutes after
 * a large import. Then another name for a column of the packages and for a link, with the page of each, which counts
 * the records that have it and asks whether it can be taken away. Then a column of the packages is taken away and comes
 * back, with the list of those that were, three of them (K32). Then a column of thirty options of its own, open to every
 * role outside the house that reads the welds (K53). Then the options of lists (6b-4, K72), all of them given another name
 * at once, for each is counted then: two hundred areas, which records of four types have, and three lists that stand beside
 * a link or in the rows of a table of 100,000 records. Then the places of a link (6b-5, K88): all of them given another
 * name at once and one added, and that taken back; then the last one goes, into which nothing was ever written, among
 * 200,000 links of the others, a tenth of them taken out again. For that the time others wait is measured as well, from
 * the lock to the commit. Then a field in a group, open to every role that can get it. Every run asks of a definition nobody has asked of before.
 */
import { randomUUID } from 'node:crypto'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import { createKysely, runInProjectScope } from '../../db/src/query.ts'
import { withClient } from '../../db/src/testing/scratch.ts'
import { createLogger } from '../../apps/api/src/logger.ts'
import { createRateLimiter } from '../../apps/api/src/packages/rate-limit.ts'
import { DEFAULT_SERVER_LIMITS, startServer } from '../../apps/api/src/server.ts'
import { createDbHarness } from '../../apps/api/src/test-support/db-harness.ts'
import type { ScopeRunner } from '../../apps/api/src/projects/route-spec.ts'
import { registerUser } from '../../apps/api/src/test-support/projects.ts'
import { pausingPool } from '../../apps/api/src/test-support/waiting.ts'
import { ask, middle } from './undo.ts'
import type { Result } from './undo.ts'
import type { World } from './world.ts'

type Client = Awaited<ReturnType<ScratchDatabase['owner']>>

const LIMIT = 1000
/** While the lock is held. */
const LOCKED = 300
const CHANGED = 10_000
const VALUES = 10
const AREAS = 200
const PLACED = 200_000
/** The column each list is changed from. */
const LISTS = [
  { name: 'areas', title: '200 seçenek, dört tablo', view: 'weld_log_grid', field: 'area' },
  { name: 'results', title: 'acc_rej: 100.000 bağın ek alanında', view: 'weld_submit_grid', field: 'vt_result' },
  { name: 'tests', title: 'pass_fail: 100.000 tablo satırında', view: 'wpqt_grid', field: 'decision' },
] as const

/** Records that have the options: an area in each of four types, a result beside 100,000 links and in 100,000 rows. */
async function fillLists(client: Client, at: World, areas: readonly string[]): Promise<void> {
  await client.query(
    `update record set data = data || jsonb_build_object('area', ($2::text[])[1 + abs(hashtext(key)) % cardinality($2::text[])])
      where project_id = $1 and type in ('weld', 'isometric', 'line', 'ncr')`,
    [at.projectId, areas],
  )
  await client.query(
    `insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
     select account_id, project_id, from_id, field, to_id, position + 100, created_by from record_link
      where project_id = $1 and field = 'welds'
        and from_id in (select id from record where project_id = $1 and type = 'ndt_report') limit 30000`,
    [at.projectId],
  )
  const { rowCount } = await client.query(
    `update record_link l set through = jsonb_build_object('result', case when hashtext(l.id::text) % 10 = 0 then 'rej' else 'acc' end,
                                                         'film_no', 'F-' || l.position)
       from record r where r.id = l.from_id and r.type = 'ndt_report' and l.project_id = $1 and l.field = 'welds'`,
    [at.projectId],
  )
  if (rowCount !== 100_000) throw new Error(`${String(rowCount)} links with a result`)
  await client.query(
    `insert into record_row (account_id, project_id, record_id, field, row_key, position, data, created_by)
     select r.account_id, r.project_id, r.id, 'test_results', n::text, n,
            jsonb_build_object('test', 'T' || n, 'result', case when n % 10 = 0 then 'fail' else 'pass' end), r.created_by
       from record r, generate_series(1, 1000) n where r.project_id = $1 and r.type = 'pqr'`,
    [at.projectId],
  )
}

/** One welder more for half of the welds, in the third place; the last one stays as it was made. */
async function fillPlaces(client: Client, at: World): Promise<void> {
  await client.query(
    `insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
     select account_id, project_id, from_id, field, to_id, 2, created_by from record_link
      where project_id = $1 and field = 'welders' and position = 1`,
    [at.projectId],
  )
  await client.query(
    `update record_link set deleted_at = now(), deleted_by = created_by
      where project_id = $1 and field = 'welders' and hashtext(id::text) % 10 = 0`,
    [at.projectId],
  )
  const { rows } = await client.query<{ n: number }>(
    `select count(*)::int as n from record_link where project_id = $1 and field = 'welders'`,
    [at.projectId],
  )
  if (rows[0]?.n !== PLACED) throw new Error(`${String(rows[0]?.n)} links with a place`)
}

export async function columnsOverHttp(db: ScratchDatabase, at: World, runs: number): Promise<readonly Result[]> {
  const harness = await createDbHarness(db)
  const logger = createLogger({ level: 'error', write: (line) => process.stderr.write(line) })
  // more in a minute than one person may ask for in an hour
  const tableLimiter = createRateLimiter({ now: () => performance.now(), limit: 1000 })
  /** How long the last request held the lock of the definition: nobody writes a record meanwhile. */
  let held = 0
  let since: number | null = null
  const kysely = createKysely(
    pausingPool(harness.pool, (text) => {
      if (text.includes('app_definition_lock')) since = performance.now()
      if (since !== null && text === 'commit') {
        held = performance.now() - since
        since = null
      }
      return Promise.resolve()
    }),
  )
  const runScope: ScopeRunner = (request, fn) => runInProjectScope(kysely, request, fn)
  const { app } = harness.app({ logger, projects: { tableLimiter, runScope } })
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
      ...LISTS.flatMap(({ name }) => ['Page', 'Asked', 'Saved', 'Undone'].map((step) => `${name}${step}`)),
      ...['placesPage', 'placesAsked', 'placesSaved', 'placesUndone', 'lastAsked', 'lastSaved', 'lastLocked', 'lastUndone'],
      ...['groupAsked', 'groupSaved', 'groupUndone'],
    ].map((name): [string, number[]] => [name, []]),
  ) as Record<string, number[]>
  const timed = async (name: string, status: number, path: string, body?: object): Promise<unknown> => {
    const start = performance.now()
    const answer = await ask(address, me, `${view}${path}`, body === undefined ? undefined : { person: me.id, ...body })
    times[name]?.push(performance.now() - start)
    if (answer.status !== status) throw new Error(`${name}: ${String(answer.status)}`)
    return answer.data
  }
  /** The same of another table. */
  const timedIn = async (table: string, name: string, status: number, path: string, body?: object): Promise<unknown> => {
    const start = performance.now()
    const url = `/api/projects/${at.projectId}/views/${table}${path}`
    const answer = await ask(address, me, url, body === undefined ? undefined : { person: me.id, ...body })
    times[name]?.push(performance.now() - start)
    if (answer.status !== status) throw new Error(`${name}: ${String(answer.status)}`)
    return answer.data
  }
  /** Every option of the list is given another name, one is added, and all of it is taken back. */
  const editOptions = async (run: number): Promise<void> => {
    for (const { name, view: table, field } of LISTS) {
      const baseVersionId = await versionNow()
      const query = `?person=${me.id}&baseVersionId=${baseVersionId}`
      const page = (await timedIn(table, `${name}Page`, 200, `/columns/${field}${query}`)) as {
        options: { items: readonly { id: string }[] }
      }
      const { items } = page.options
      const names = items.map(({ id }, i) => ({ option: id, label: `${name} ${String(run)} ${String(i)}` }))
      const added = items.length < AREAS ? [`${name} more ${String(run)}`] : []
      const sent = { id: randomUUID(), baseVersionId, field, names, added, closed: [], opened: [] }
      const { effect } = (await timedIn(table, `${name}Asked`, 200, '/columns/options', { ...sent, confirmed: false })) as {
        effect: { renamed: readonly { filled: number }[] }
      }
      if (effect.renamed.length !== items.length) throw new Error(`${name}: not all have another name`)
      if (effect.renamed.every(({ filled }) => filled === 0)) throw new Error(`${name}: no record has an option`)
      await timedIn(table, `${name}Saved`, 201, '/columns/options', { ...sent, confirmed: true })
      // whether an option that was added is written anywhere is asked of all that was changed since
      if (name === 'results') await changeMany(run)
      await timedIn(table, `${name}Undone`, 201, '/columns/revert', { id: randomUUID(), patchId: sent.id })
    }
  }
  /** Every place gets another name and one is added; then the last goes; then a field comes into the group. */
  const editPlaces = async (run: number): Promise<void> => {
    const none = { field: 'welders', names: [], added: [], removesLast: false }
    const ask = async (what: object): Promise<object> => ({
      ...{ id: randomUUID(), baseVersionId: await versionNow(), ...none, ...what },
    })
    const query = `?person=${me.id}&baseVersionId=${await versionNow()}`
    const { places } = (await timed('placesPage', 200, `/columns/welders${query}`)) as {
      places: { items: readonly { place: number; filled: number; isWritten: boolean }[] }
    }
    if (places.items.at(-1)?.isWritten !== false) throw new Error('the last place was written into')
    const names = places.items.map(({ place }) => ({ place, label: `Hand ${String(run)} ${String(place)}` }))
    const added = [{ group: 'Fill', label: 'Hand', after: 'welders[1]' }]
    const sent = (await ask({ names, added })) as { id: string }
    const { effect } = (await timed('placesAsked', 200, '/columns/places', { ...sent, confirmed: false })) as {
      effect: { renamed: readonly { filled: number }[] }
    }
    if (effect.renamed.every(({ filled }) => filled === 0)) throw new Error('no record has a place')
    await timed('placesSaved', 201, '/columns/places', { ...sent, confirmed: true })
    await timed('placesUndone', 201, '/columns/revert', { id: randomUUID(), patchId: sent.id })
    const last = (await ask({ removesLast: true })) as { id: string }
    await timed('lastAsked', 200, '/columns/places', { ...last, confirmed: false })
    held = 0
    await timed('lastSaved', 201, '/columns/places', { ...last, confirmed: true })
    times['lastLocked']?.push(held)
    await timed('lastUndone', 201, '/columns/revert', { id: randomUUID(), patchId: last.id })
    const inner = { id: randomUUID(), baseVersionId: await versionNow(), column: { label: `Paper ${String(run)}`, type: 'text' } }
    const asked = (await timed('groupAsked', 200, '/groups/sides/fields', { ...inner, confirmed: false })) as {
      effect: { outside: readonly { role: string; may: readonly string[] }[] }
    }
    const open = asked.effect.outside.flatMap(({ role, may }) => (may.length === 0 ? [] : [{ role, may: may.at(-1) }]))
    await timed('groupSaved', 201, '/groups/sides/fields', { ...inner, open, confirmed: true })
    await timed('groupUndone', 201, '/columns/revert', { id: randomUUID(), patchId: inner.id })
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
  /**
   * So that the next run looks at its own: the question goes a minute back. And more is changed here than a project may
   * in a day, so the changes of before are of yesterday; a decided one is frozen everywhere but in this throwaway database.
   */
  const letTimePass = (): Promise<unknown> =>
    withClient(db.owner, async (client) => {
      await client.query(
        `update record set updated_at = updated_at - interval '1 hour' where updated_at > now() - interval '1 hour'`,
      )
      await client.query('alter table definition_patch disable trigger definition_patch_frozen_when_decided')
      await client.query(`update definition_patch set created_at = created_at - interval '1 day' where base_version_id is not null`)
      await client.query('alter table definition_patch enable always trigger definition_patch_frozen_when_decided')
    })
  try {
    // the records of the bench were written a moment ago, all of them
    await letTimePass()
    const base = { baseVersionId: await versionNow(), field: 'area', names: [], closed: [], opened: [] }
    const added = Array.from({ length: AREAS - 3 }, (_v, n) => `Area ${String(n + 4)}`)
    await timed('unmeasured', 201, '/columns/options', { ...base, id: randomUUID(), added, confirmed: true })
    const page = (await timed('unmeasured', 200, `/columns/area?person=${me.id}&baseVersionId=${await versionNow()}`)) as {
      options: { items: readonly { id: string }[] }
    }
    const areas = page.options.items.map(({ id }) => id)
    await withClient(db.owner, async (client) => {
      await fillLists(client, at, areas)
      await fillPlaces(client, at)
      await client.query('vacuum analyze record, record_link, record_row')
    })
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
      await editOptions(i)
      await letTimePass()
      await editPlaces(i)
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
      ...LISTS.flatMap(({ name, title }) => [
        line(`Seçenek. ${title}, sayfası`, `${name}Page`),
        line(`Seçenek. ${title}, özeti`, `${name}Asked`),
        line(`Seçenek. ${title}, kaydı`, `${name}Saved`),
        line(`Seçenek. ${title}, geri alınması${name === 'results' ? `, ${since}` : ''}`, `${name}Undone`),
      ]),
      line('Yer. Sayfası, 200.000 bağda', 'placesPage'),
      line('Yer. Hepsinin adı ve bir yeni yer, özeti', 'placesAsked'),
      line('Yer. Hepsinin adı ve bir yeni yer, kaydı', 'placesSaved'),
      line('Yer. Hepsinin adı ve bir yeni yer, geri alınması', 'placesUndone'),
      line('Yer. Son yerin kalkması, özeti', 'lastAsked'),
      line('Yer. Son yerin kalkması, kaydı', 'lastSaved'),
      { ...line('Yer. Son yerin kalkması, kilit altında', 'lastLocked'), limit: LOCKED },
      line('Yer. Son yerin kalkması, geri alınması', 'lastUndone'),
      line('Grup. Eklenen alanın özeti', 'groupAsked'),
      line('Grup. Alan eklenmesi, dış rollere açık', 'groupSaved'),
      line('Grup. Eklenen alanın geri alınması', 'groupUndone'),
    ]
  } finally {
    await close()
    await harness.pool.end()
  }
}
