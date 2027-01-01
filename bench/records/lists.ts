/** The list and its number in the database (decision 0019 §8): the lines of run.ts about 5-3b. */
import { countRecords, listRecords } from '../../libs/engine/src/index.ts'
import type { Access, ListRequest, RecordReader } from '../../libs/engine/src/index.ts'
import { isShown, queryPath } from '../../libs/engine/src/access/query.ts'
import type { ScopedDb } from '../../db/src/query.ts'
import type { withClient } from '../../db/src/testing/scratch.ts'
import type { JsonObject } from '../../libs/definition/src/index.ts'
import { clockAt } from '../../libs/engine/src/index.ts'
import { copyOf } from '../../libs/engine/src/records/model/approvals.ts'
import { judgedOn } from '../../libs/engine/src/records/model/doubts.ts'
import { accessOf, models, WELD_LOG, WHO } from './world.ts'

/** Milliseconds; that of a whole page is the limit of the answer over HTTP (http.ts), told here to see what is left. */
const LIMIT = { list: 750, whole: 1000 }
const PAGE = 200

export interface Line {
  readonly name: string
  readonly limit: number
  /** Left out: as often as every other line. */
  readonly runs?: number
  readonly work: (tx: ScopedDb) => Promise<unknown>
}

const NOBODY = { id: '00000000-0000-4000-8000-000000000000' }
/**
 * A filter as large as a request may carry: fifty conditions, ten of them read through links. An NDT company knows no
 * field of an isometric or a spool, only the links to them, and of a weld not everything.
 */
const LARGE = {
  all: [
    ...['iso', 'spool', 'iso', 'spool', 'iso'].flatMap((field) => [
      { not: { field, is: NOBODY } },
      { any: [{ field, is_not: NOBODY }, { field: 'area', is: 'A1' }] },
    ]),
    ...Array.from({ length: 35 }, (_v, n) => ({
      field: ['area', 'weld_no', 'size_inch', 'weld_type', 'thickness_mm'][n % 5],
      is_not: [`x${String(n)}`, `y${String(n)}`, 1000 + n, 'none', 2000 + n][n % 5],
    })),
  ],
}

/** Fields of linked records. */
const PAST_LINKS = {
  all: ['iso.area', 'iso.revision', 'spool.spool_no', 'wps.process', 'iso.iso_no'].flatMap((field) => [
    { not: { field, is: 'yok' } },
    { field: 'area', is_not: `yok ${field}` },
  ]),
}
/** What an NDT company may not ask of a weld: it does not see the fields. */
const LINKED_ONLY = ['iso.area', 'bağın alanından', 'kaydı açan']

/** That of the weld log; and the welds of one size after the other, which stand all over the project. */
export const OWN_ORDER = [{ field: 'iso' }, { field: 'weld_no' }]
export const SCATTERED = [{ field: 'thickness_mm' }]
const all = { columns: [], sort: [], offset: 0, limit: 100 } as const
const COLUMNS = [...WELD_LOG, 'created_by', 'updated_by']
/** What a table shows this person, and so the page asks for. */
export function columnsFor(access: Access): readonly string[] {
  const read = access.record('weld', 'read')
  return read === null ? [] : COLUMNS.filter((path) => isShown(access, read, path))
}
const page = { columns: COLUMNS, limit: PAGE, offset: 0 }

const LISTS: readonly (readonly [string, Partial<ListRequest>, number])[] = [
  ['ilk 100, numara sırası', {}, LIMIT.list],
  ['ilk 100, Weld log sırası', { sort: OWN_ORDER }, LIMIT.list],
  ['ilk 100, bir alana göre (size_inch)', { sort: [{ field: 'size_inch' }] }, LIMIT.list],
  ['ilk 100, tarafa göre', { sort: [{ field: 'company', desc: true }] }, LIMIT.list],
  ['ilk 100, bağdan bir alana göre (iso.area)', { sort: [{ field: 'iso.area' }] }, LIMIT.list],
  // a heading that was pressed: equal rows stand as the table has them (decision 0021 §3)
  ...['size_inch', 'company', 'iso.area'].map(
    (field) =>
      [`ilk 100, ${field}, sonra Weld log sırası`, { sort: [{ field, desc: true }, ...OWN_ORDER] }, LIMIT.list] as const,
  ),
  ['50 koşul, 10 bağdan', { filter: LARGE }, LIMIT.list],
  ['10 koşul, 5 bağın alanından', { filter: PAST_LINKS }, LIMIT.list],
  ['metin arama', { filter: { field: 'weld_no', contains: '999' }, sort: OWN_ORDER }, LIMIT.list],
  ['kaydı açan', { filter: { not: { field: 'created_by', is: null } }, sort: OWN_ORDER }, LIMIT.list],
  ['kontrol edin', { filter: { has_doubt: true }, sort: OWN_ORDER }, LIMIT.list],
  ['numarada arama', { search: '9999', sort: OWN_ORDER }, LIMIT.list],
  ['200 satır, bütün sütunlar, Weld log sırası', { ...page, sort: OWN_ORDER }, LIMIT.whole],
  ['200 satır, bütün sütunlar, size_inch, sonra Weld log sırası', { ...page, sort: [{ field: 'size_inch' }, ...OWN_ORDER] }, LIMIT.whole],
  ['200 satır, bütün sütunlar, dağılmış', { ...page, sort: SCATTERED }, LIMIT.whole],
]

export async function listLines(
  tx: ScopedDb,
  readerOf: (access: Access) => RecordReader,
): Promise<readonly Line[]> {
  const lines: Line[] = []
  const names = { sub: 'Taşeron', lab: 'NDT firması', both: 'İki izin', wide: 'Bütün kayıtları gören' }
  for (const key of Object.keys(names) as (keyof typeof names)[]) {
    const access = accessOf(WHO[key])
    const [reader, read] = [readerOf(access), access.record('weld', 'read')]
    if (read === null) throw new Error(`${key}: no grant`)
    const seesAll = queryPath(access, read, 'created_by') !== null && queryPath(access, read, 'wps.process') !== null
    const counted = await countRecords(tx, reader, { read }, {})
    const n = counted.ok ? counted.count : 0
    const deep = Math.min(50_000, Math.max(0, n - 100))
    const line = (name: string, request: Partial<ListRequest>, limit: number): Line => ({
      ...{ name: `${names[key]}: ${name}`, limit },
      work: async (scope) => {
        const columns = request.columns === undefined ? [] : columnsFor(access)
        const answer = await listRecords(scope, reader, { read }, { ...all, ...request, columns })
        if (!answer.ok) throw new Error(`${name}: ${answer.code} ${answer.path ?? ''}`)
        return answer
      },
    })
    lines.push(
      ...LISTS.filter(([name]) => seesAll || !LINKED_ONLY.some((part) => name.includes(part))).map(([name, request, limit]) => line(name, request, limit)),
      line(`${String(deep)}. satırdan 100, Weld log sırası`, { sort: OWN_ORDER, offset: deep }, LIMIT.list),
      {
        ...{ name: `${names[key]}: sayı (${String(n)})`, limit: LIMIT.list },
        work: (scope) => countRecords(scope, reader, { read }, {}),
      },
      {
        ...{ name: `${names[key]}: sayı, 50 koşul`, limit: LIMIT.list },
        work: async (scope) => {
          const answer = await countRecords(scope, reader, { read }, { filter: LARGE })
          if (!answer.ok) throw new Error(answer.code)
        },
      },
    )
  }
  return lines
}

/** One in three of the doubtful welds was said to be right (decision 0034 §4c): the filter passes those by. */
export async function approveSome(client: Parameters<Parameters<typeof withClient>[1]>[0]): Promise<string> {
  const doubts = models.doubts.get('weld') ?? []
  const record = { shows: () => true, clock: clockAt(new Date(), 'Europe/Istanbul') }
  const { rows } = await client.query<{ readonly id: string; readonly data: JsonObject }>(`select id, data from record where type = 'weld'`)
  const doubtful = rows.map((row) => ({ ...row, all: judgedOn(doubts, { ...record, data: row.data }) })).filter(({ all: some }) => some.length > 0)
  const approved = doubtful
    .filter((_row, i) => i % 3 === 0)
    .map(({ id, data, all: some }) => ({ id, ok: Object.fromEntries(some.map(({ doubt }) => [doubt.key, copyOf(data, doubt)])) }))
  await client.query(
    `update record r set data = r.data || jsonb_build_object('$ok', u.ok)
       from jsonb_to_recordset($1::jsonb) as u(id uuid, ok jsonb) where r.id = u.id`,
    [JSON.stringify(approved)],
  )
  await client.query('vacuum analyze record')
  return `Şüpheli kaynak ${String(doubtful.length)}, onaylı ${String(approved.length)}`
}
