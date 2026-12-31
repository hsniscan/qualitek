/**
 * Made-up data for the speed test of the row filter (decision 0014 §8): 100,000 welds of 108 fields with the records
 * around them (148,000 in all), 905,000 links, 61,000 live assignments, 50,000 operations and 1,000,000 changes. On top
 * of that history stand large operations: thirty changes in bulk and an import of 10,000 welds, 70,000 changes. Everything
 * is worked out from a running number, so two runs load the same rows. The record types are those of the ready packages.
 */
import { randomUUID } from 'node:crypto'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'

/** pg is a dependency of the packages, not of the root this folder belongs to. */
type Client = Awaited<ReturnType<ScratchDatabase['owner']>>

export const WELDS = 100_000
const OPERATIONS = 50_000
const CHANGES_PER_OPERATION = 20

const id = (n: number): string => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`

/** The parties; what each of them has is said in the queries below. */
export const PARTY = {
  /** The main contractor: opens most records, owns 40 % of the WPS. */
  main: id(1),
  /** Four subcontractors that share the welds. */
  sub1: id(11),
  sub2: id(12),
  sub3: id(13),
  sub4: id(14),
  /** Joined yesterday: nothing is theirs. */
  subNew: id(15),
  /** Left long ago: 5,000 welds, changed only by the oldest tenth of the operations. */
  subOld: id(16),
  /** 15,000 welds that no operation of the history touched. */
  subIdle: id(18),
  /** 20 welds, nothing else. */
  subFew: id(17),
  /** Two NDT companies: about 74,000 and 2,000 welds on their requests. The big one also inspects: 30,000 are given. */
  labBig: id(21),
  labSmall: id(22),
  /** An inspection company: opened 1,000 welds and is responsible for some NCRs. */
  inspector: id(31),
  /** Two more that were given welds: 1,000 all over the project (and 5,000 more, ended), 30,000 in one stretch. */
  inspectorFew: id(32),
  inspectorMany: id(33),
} as const

const PARTIES: readonly (readonly [string, string])[] = Object.entries(PARTY).map(([name, party]) => [
  party,
  name === 'main' ? 'main_contractor' : name.startsWith('sub') ? 'subcontractor' : 'third_party',
])

export interface Loaded {
  readonly accountId: string
  readonly projectId: string
}

/** md5 of a letter and a number as an id: any query can work out whose row is whose. */
const FUNCTIONS = `
  create function pg_temp.rid(kind text, n bigint) returns uuid language sql immutable parallel safe
    as $$ select md5(kind || n)::uuid $$;
  create function pg_temp.pick(n bigint, salt int, of_ int) returns int language sql immutable parallel safe
    as $$ select ((hashint8(n * 31 + salt)::bigint + 2147483648) % of_)::int $$;`

/** Whose the weld is: subFew 1..20, subOld the next 5,000, subIdle the next 15,000, then the four in turn. */
const WELD_PARTY = `case when g <= 20 then '${PARTY.subFew}' when g <= 5020 then '${PARTY.subOld}'
  when g <= 20020 then '${PARTY.subIdle}'
  else (array['${PARTY.sub1}','${PARTY.sub2}','${PARTY.sub3}','${PARTY.sub4}'])[1 + g % 4] end`

const EXTRA = Array.from({ length: 94 }, (_v, i) => i + 1)
const WELD_DATA = `jsonb_build_object(
    'company', ${WELD_PARTY}, 'weld_no', 'W' || g, 'area', 'A' || pg_temp.pick(g, 1, 10),
    'location', (array['shop','field'])[1 + pg_temp.pick(g, 2, 2)],
    'weld_type', (array['BW','SW','FW','LET'])[1 + pg_temp.pick(g, 3, 4)],
    'size_inch', pg_temp.pick(g, 4, 48), 'thickness_mm', pg_temp.pick(g, 5, 40) / 2.0,
    'piping_class', 'PC' || pg_temp.pick(g, 6, 20), 'fluid_code', 'F' || pg_temp.pick(g, 7, 15),
    'weld_date', (date '2026-02-01' + pg_temp.pick(g, 8, 272))::text,
    'heat', 'H' || pg_temp.pick(g, 9, 900000), 'remark', null, 'process', 'GTAW', 'unit', '2010')
  || jsonb_build_object(${EXTRA.slice(0, 47).map((n) => `'x${String(n)}', 'v' || pg_temp.pick(g, ${String(n + 20)}, 500)`).join(', ')})
  || jsonb_build_object(${EXTRA.slice(47).map((n) => `'x${String(n)}', pg_temp.pick(g, ${String(n + 20)}, 1000)`).join(', ')})`

interface Kind {
  readonly type: string
  readonly letter: string
  readonly count: number
  readonly data?: string
  readonly party?: string
  readonly second?: string
  readonly created?: string
}

const subOf = (salt: number): string =>
  `(array['${PARTY.sub1}','${PARTY.sub2}','${PARTY.sub3}','${PARTY.sub4}'])[1 + pg_temp.pick(g, ${String(salt)}, 4)]`

const KINDS: readonly Kind[] = [
  { type: 'line', letter: 'l', count: 350 },
  // every fourth one is another company's on the site; a tenth of them was not given to anybody
  {
    type: 'isometric', letter: 'i', count: 5_000,
    party: `case when g % 10 = 0 then null else ${subOf(40)} end`, second: subOf(41),
  },
  { type: 'spool', letter: 's', count: 20_000, party: subOf(42), data: `jsonb_build_object('spool_no', 'SP' || g)` },
  {
    type: 'wps', letter: 'p', count: 200, data: `jsonb_build_object('title', 'WPS ' || g)`,
    party: `case when g % 5 < 2 then '${PARTY.main}' else ${subOf(43)} end`,
  },
  { type: 'pqr', letter: 'q', count: 100, party: `case when g % 5 < 2 then '${PARTY.main}' else ${subOf(44)} end` },
  { type: 'welder', letter: 'h', count: 300, party: subOf(45) },
  { type: 'qualification', letter: 'c', count: 1_200 },
  { type: 'test_package', letter: 't', count: 1_000, party: subOf(46) },
  { type: 'tp_document', letter: 'd', count: 3_000 },
  {
    type: 'ndt_request', letter: 'r', count: 5_000, party: subOf(47),
    second: `case when g <= 120 then '${PARTY.labSmall}' else '${PARTY.labBig}' end`,
  },
  {
    type: 'ndt_report', letter: 'n', count: 5_000,
    party: `case when g <= 120 then '${PARTY.labSmall}' else '${PARTY.labBig}' end`,
  },
  { type: 'ncr', letter: 'x', count: 2_000, party: `case when g % 20 = 0 then '${PARTY.inspector}' else ${subOf(48)} end` },
  { type: 'punch_item', letter: 'u', count: 5_000, party: subOf(49) },
  {
    type: 'weld', letter: 'w', count: WELDS, data: WELD_DATA, party: WELD_PARTY,
    created: `case when g % 100 = 7 then '${PARTY.inspector}' when g % 2 = 0 then '${PARTY.labBig}' else '${PARTY.main}' end`,
  },
]

interface Link {
  readonly from: string
  readonly field: string
  readonly to: string
  /** Rows (f, t, position) of running numbers. */
  readonly rows: string
}

const each = (count: number, target: string, position = '0'): string =>
  `select g, ${target}, ${position} from generate_series(1, ${String(count)}) g`

const LINKS: readonly Link[] = [
  { from: 'w', field: 'iso', to: 'i', rows: each(WELDS, '1 + g % 5000') },
  { from: 'w', field: 'spool', to: 's', rows: each(WELDS, '1 + g % 20000') },
  { from: 'w', field: 'line', to: 'l', rows: each(WELDS, '1 + (g % 5000) % 350') },
  { from: 'w', field: 'wps', to: 'p', rows: each(WELDS, '1 + pg_temp.pick(g, 60, 200)') },
  { from: 'w', field: 'welders', to: 'h', rows: each(WELDS, '1 + pg_temp.pick(g, 61, 300)') },
  { from: 'w', field: 'welders', to: 'h', rows: `${each(WELDS, '1 + pg_temp.pick(g, 62, 300)', '1')} where g % 2 = 0` },
  { from: 'w', field: 'test_package', to: 't', rows: each(WELDS, '1 + pg_temp.pick(g, 63, 1000)') },
  { from: 'i', field: 'line', to: 'l', rows: each(5_000, '1 + g % 350') },
  { from: 's', field: 'iso', to: 'i', rows: each(20_000, '1 + g % 5000') },
  { from: 'p', field: 'pqrs', to: 'q', rows: each(200, '1 + g % 100') },
  { from: 'c', field: 'welder', to: 'h', rows: each(1_200, '1 + g % 300') },
  { from: 'd', field: 'test_package', to: 't', rows: each(3_000, '1 + g % 1000') },
  { from: 'u', field: 'test_package', to: 't', rows: each(5_000, '1 + pg_temp.pick(g, 66, 1000)') },
  { from: 'n', field: 'request', to: 'r', rows: each(5_000, 'g') },
  // the small company has 120 requests of 17 welds; the big one 4,880 of 30, drawn at random
  {
    from: 'r', field: 'welds', to: 'w',
    rows: `select g, 1 + pg_temp.pick(g * 100 + p, 64, ${String(WELDS)}), p
             from generate_series(1, 5000) g, generate_series(1, 30) p where g > 120 or p <= 17`,
  },
  // odd reports hold the welds of one subcontractor (numbers four apart), even ones a mixture
  {
    from: 'n', field: 'welds', to: 'w',
    rows: `select g, case when g % 2 = 1 then 20021 + (g * 16 + p * 4) % 79900 else 1 + pg_temp.pick(g * 100 + p, 65, ${String(WELDS)}) end, p
             from generate_series(1, 5000) g, generate_series(1, 14) p`,
  },
]

/** Which welds were given to whom; `ended`: and taken back. */
const GIVEN: readonly { readonly to: string; readonly welds: string; readonly ended?: true }[] = [
  { to: PARTY.inspectorFew, welds: 'g % 100 = 3' },
  { to: PARTY.inspectorFew, welds: 'g % 20 = 1', ended: true },
  { to: PARTY.inspectorMany, welds: 'g between 20021 and 50020' },
  { to: PARTY.labBig, welds: 'g % 10 in (1, 4, 8)' },
]

const quoted = (text: string): string => `'${text}'`

async function loadRecords(client: Client, at: Loaded, version: string, user: string): Promise<void> {
  for (const k of KINDS) {
    const [party, second, created] = [k.party, k.second, k.created ?? quoted(PARTY.main)]
    await client.query(`
      insert into record (id, account_id, project_id, type, key, party_id, second_party_id, created_party_id,
                          data, definition_version_id, created_by, updated_by)
      select pg_temp.rid('${k.letter}', g), '${at.accountId}', '${at.projectId}', '${k.type}',
             '${k.type}-' || lpad(g::text, 6, '0'), (${party ?? 'null'})::uuid, (${second ?? 'null'})::uuid,
             (${created})::uuid, ${k.data ?? `'{}'::jsonb`}, '${version}', '${user}', '${user}'
        from generate_series(1, ${String(k.count)}) g`)
  }
  for (const { from, field, to, rows } of LINKS) {
    await client.query(`
      insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
      select '${at.accountId}', '${at.projectId}', pg_temp.rid('${from}', x.f), '${field}', pg_temp.rid('${to}', x.t),
             x.p, '${user}' from (${rows}) x (f, t, p)`)
  }
  for (const { to, welds, ended } of GIVEN) {
    await client.query(`
      insert into record_assignment (account_id, project_id, record_id, party_id, created_by, deleted_at, deleted_by)
      select '${at.accountId}', '${at.projectId}', pg_temp.rid('w', g), '${to}', '${user}',
             ${ended ? 'now()' : 'null::timestamptz'}, ${ended ? quoted(user) : 'null'}::uuid
        from generate_series(1, ${String(WELDS)}) g where ${welds}`)
  }
}

/** Fields of the ready packages; some of them are hidden from an NDT company. */
const WELD_FIELDS = [
  ...['weld_no', 'area', 'weld_type', 'size_inch', 'weld_date', 'fitup_date', 'process', 'piping_class'],
  ...['vt_date', 'location', 'thickness_mm', 'cancel_reason'],
]
const REPORT_FIELDS = ['report_no', 'report_date', 'technician', 'report_file']
const ISO_FIELDS = ['iso_no', 'revision', 'area', 'drawing']
const pathOf = (fields: readonly string[], n: string): string =>
  `(array[${fields.map(quoted).join(', ')}])[1 + (${n}) % ${String(fields.length)}]`

/**
 * What operation n is, in every five hundred: 5 changes in bulk, 2 undoings (one of a change in bulk, one of an ordinary
 * one) and about 490 ordinary changes. That is a guess at a site where cells are typed all day and a table is changed at
 * once now and then; no real project was counted. The import is the one that loadHistory gives 5,000 welds.
 */
const KIND = `case when n % 200 = 0 then 'membership' when n % 5000 = 1 then 'definition_change'
  when n = ${String(OPERATIONS - 9)} then 'import' when n % 100 = 50 then 'bulk_edit' when n % 250 = 125 then 'revert'
  else 'edit' end`
/** What a revert undoes: 350 is a change in bulk, 124 an ordinary one. Every other operation stands for itself. */
const UNDONE = `case n % 500 when 375 then n - 25 when 125 then n - 1 else n end`
const historyId = (n: string): string =>
  `('0190a000-' || substr(lpad(to_hex(${n}), 12, '0'), 1, 4) || '-7000-8000-' || lpad(to_hex(${n}), 12, '0'))::uuid`

/**
 * Operation n changes twenty records, now and then a report or an isometric. The welds of subOld stand only in the
 * first tenth, those of subIdle and subFew in none. The tenth newest operation is an import of 5,000 welds, five
 * fields each, so it stands on the first page of everybody who sees one of them. An undoing
 * changes the records of what it undoes.
 */
async function loadHistory(client: Client, at: Loaded, version: string, user: string): Promise<void> {
  await client.query(`
    insert into operation (id, account_id, project_id, kind, actor_id, created_by, definition_version_id,
                           reverts_operation_id)
    select ${historyId('n')}, '${at.accountId}', '${at.projectId}', ${KIND},
           '${user}', '${user}', case when n % 200 <> 0 and n % 5000 <> 1 then '${version}'::uuid end,
           case when ${KIND} = 'revert' then ${historyId(UNDONE)} end
      from generate_series(1, ${String(OPERATIONS)}) n`)
  const old = `n <= ${String(OPERATIONS / 10)}`
  await client.query(`
    insert into record_change (account_id, project_id, operation_id, record_id, record_type, path, old_value, new_value, created_by)
    select '${at.accountId}', '${at.projectId}', ${historyId('made')},
           case when j = 1 and n % 10 = 0 then pg_temp.rid('n', 1 + pg_temp.pick(n, 70, 5000))
                when j = 2 and n % 10 = 0 then pg_temp.rid('i', 1 + pg_temp.pick(n, 71, 5000))
                when ${old} and j <= 4 then pg_temp.rid('w', 21 + pg_temp.pick(n * 100 + j, 72, 5000))
                else pg_temp.rid('w', 20021 + pg_temp.pick(n * 100 + j, 73, ${String(WELDS - 20_020)})) end,
           case when j = 1 and n % 10 = 0 then 'ndt_report' when j = 2 and n % 10 = 0 then 'isometric' else 'weld' end,
           case when j = 1 and n % 10 = 0 then ${pathOf(REPORT_FIELDS, 'n')}
                when j = 2 and n % 10 = 0 then ${pathOf(ISO_FIELDS, 'n')} else ${pathOf(WELD_FIELDS, 'j')} end,
           to_jsonb('old' || j), to_jsonb('new' || n), '${user}'
      from (select n as made, ${UNDONE} as n from generate_series(1, ${String(OPERATIONS)}) n
             where n % 200 <> 0 and n % 5000 <> 1) o,
           generate_series(1, ${String(CHANGES_PER_OPERATION)}) j`)
  await client.query(`
    insert into record_change (account_id, project_id, operation_id, record_id, record_type, path, new_value, created_by)
    select '${at.accountId}', '${at.projectId}',
           (select id from operation where project_id = '${at.projectId}' order by id desc offset 9 limit 1),
           pg_temp.rid('w', 20021 + g), 'weld', ${pathOf(WELD_FIELDS, 'f')}, to_jsonb(g), '${user}'
      from generate_series(1, 5000) g, generate_series(1, 5) f`)
}

/** Below the oldest operation of loadTop: from here on the history is one of ordinary operations. */
export const BELOW_TOP = '0190b000-0000-7000-8000-000000000000'
/** An operation above all of loadHistory, by its place from the oldest of them. */
const TOP = `('0190b000-0000-7000-8000-' || lpad(to_hex(n), 12, '0'))::uuid`

/**
 * What a project looks like after a busy week, newest last: thirty changes of 1,000 to 5,000 welds in three fields, and
 * among them an import that opens 10,000 welds, 3,000 welds deleted and 3,000 given to a company.
 */
async function loadTop(client: Client, at: Loaded, version: string, user: string): Promise<void> {
  const place = `'${at.accountId}'::uuid, '${at.projectId}'::uuid`
  const change = (columns: string): string => `
    insert into record_change (account_id, project_id, created_by, operation_id, record_id, record_type, path, ${columns})
    select ${place}, '${user}'::uuid, `
  await client.query(`
    insert into operation (id, account_id, project_id, kind, actor_id, created_by, definition_version_id, actor_party_id)
    select ${TOP}, ${place}, case n when 12 then 'import' else 'bulk_edit' end, '${user}', '${user}', '${version}',
           '${PARTY.main}' from generate_series(1, 33) n`)
  await client.query(`${change('old_value, new_value')} ${TOP}, pg_temp.rid('w', 20021 + (n * 2600 + g) % 79980), 'weld',
           ${pathOf(WELD_FIELDS, 'f + n')}, to_jsonb('a' || g), to_jsonb('b' || g)
      from generate_series(1, 33) n, generate_series(1, 1000 + (n * 1372) % 4001) g, generate_series(1, 3) f
     where n not in (12, 20, 25)`)
  // the import, record by record as the engine writes it: that it was opened, its fields, its links
  await client.query(`${change('link_id, new_value')} ${TOP}, r.id, 'weld', c.path, c.link_id, c.value
      from (select 12 as n) n, (select pg_temp.rid('w', g) as id, g from generate_series(20021, 30020) g) r,
           lateral (select 1 as o, '@created' as path, null::uuid as link_id, 'true'::jsonb as value
                    union all select 2, f, null, to_jsonb(f)
                      from unnest(array['weld_no','size_inch','weld_type','thickness_mm']) f
                    union all select 3, l.field, l.id, jsonb_build_object('id', l.to_id, 'position', l.position)
                      from record_link l where l.from_id = r.id and l.deleted_at is null and l.field in ('iso', 'spool')) c
     order by r.g, c.o`)
  await client.query(`
    insert into record (id, account_id, project_id, type, key, party_id, data, definition_version_id, created_by, updated_by,
                        deleted_at, deleted_by)
    select pg_temp.rid('w', g), ${place}, 'weld', 'weld-' || lpad(g::text, 6, '0'), (${WELD_PARTY})::uuid, ${WELD_DATA},
           '${version}', '${user}', '${user}', now(), '${user}' from generate_series(${WELDS + 1}, ${WELDS + 3_000}) g`)
  await client.query(`${change('old_value, new_value')} ${TOP}, pg_temp.rid('w', g), 'weld', '@deleted', 'false', 'true'
      from (select 20 as n) n, generate_series(${WELDS + 1}, ${WELDS + 3_000}) g`)
  await client.query(`${change('item, new_value')} ${TOP}, a.record_id, 'weld', '@assigned_party', a.id::text, to_jsonb(a.party_id)
      from (select 25 as n) n, (select * from record_assignment where party_id = '${PARTY.inspectorMany}' limit 3000) a`)
}

/** Fills a freshly migrated database, as its owner. `definition`: that of the project, for whoever reads it from there. */
export async function load(client: Client, definition: object = {}): Promise<Loaded> {
  const [accountId, projectId, user, version] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  const at = { accountId, projectId }
  await client.query(FUNCTIONS)
  await client.query('begin')
  await client.query(`select set_config('app.account_id', $1, true), set_config('app.project_id', $2, true)`, [
    accountId,
    projectId,
  ])
  await client.query(`insert into app_user (id, email, display_name) values ($1::uuid, $1::text || '@example.test', 'Speed')`, [user])
  await client.query(`insert into account (id, name, created_by) values ($1, 'Speed', $2)`, [accountId, user])
  await client.query(`insert into project (id, account_id, name, created_by) values ($1, $2, 'Speed', $3)`, [
    projectId,
    accountId,
    user,
  ])
  await client.query(
    `insert into definition_version (id, account_id, project_id, version_no, schema_version, document, source, created_by)
     values ($1, $2, $3, 1, '1', $5, 'screen', $4)`,
    [version, accountId, projectId, user, JSON.stringify(definition)],
  )
  for (const [party, kind] of PARTIES) {
    await client.query(
      `insert into party (id, account_id, project_id, key, name, kind, created_by)
       values ($1::uuid, $2, $3, $1::text, $1::text, $4, $5)`,
      [party, accountId, projectId, kind, user],
    )
  }
  await loadRecords(client, at, version, user)
  await loadHistory(client, at, version, user)
  // without it, and without deleted_at in the statement of the import, every weld looks for its links in all of them
  await client.query('analyze record, record_link, record_assignment')
  await loadTop(client, at, version, user)
  await client.query('commit')
  await client.query('vacuum analyze')
  return at
}
