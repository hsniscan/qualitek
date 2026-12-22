/**
 * The list of operations as one person may see it (decision 0014 §8 rule 7, §9):
 *   - an operation on records, and the undoing of one: when it changed a record the person sees; the number given is
 *     that of those records;
 *   - on members, invitations and parties: for whoever sees the list of people;
 *   - a change of the definition, and the undoing of one: with `definition` at least 'view';
 *   - a kind that is not known here: for nobody.
 * Newest first by id, which is made when the row is written; `created_at` is the start of its transaction.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from './grant.ts'
import { coversRow, rowFilter } from './row-filter.ts'
import { both, either, inProject, inSet, isLive, NEVER, union } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { Access, PeopleLevel } from './types.ts'

/** `revert` is asked apart: what it undoes decides. */
const RECORD_KINDS = ['edit', 'bulk_edit', 'import', 'rule_apply']

/**
 * The newest operations are asked one by one; most people find a page there. Whoever has little in the project would
 * have the whole history asked that way (25 seconds), so the older ones are asked with the set of visible records.
 */
const ASKED_ONE_BY_ONE = 200
/** Of the newest, only so many that the changes to ask stay under this: one import has as many as a week of work. */
const CHANGES_ASKED = 5_000
/** Up to so many visible records their changes are fetched; with more, the operations are walked from the newest. */
export const FETCHED_RECORDS = 10_000

const MAX_PAGE = 1_000
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu

export interface OperationViewer {
  readonly access: Access
  /**
   * The answer of app_project_people_level, asked in the same scope. Not taken from `access.people`, which the gate
   * leaves empty (decision 0014 §1): members would silently be missing from the list.
   */
  readonly people: PeopleLevel
}

export interface OperationPage {
  /** 1 to 1,000. */
  readonly limit: number
  /** The id of the last operation of the page before. */
  readonly before?: string | undefined
}

export interface ListedOperation {
  readonly id: string
  readonly kind: string
  readonly actorId: string
  readonly startedAt: Date
  readonly revertsId: string | null
  /** Of a change of people only: `{ action, before, after }`. */
  readonly detail: unknown
  /** Records it changed that the person sees. */
  readonly records: number
}

interface OperationRow {
  readonly id: string
  readonly kind: string
  readonly actor_id: string
  readonly started_at: Date
  readonly reverts_operation_id: string | null
  readonly detail: unknown
  readonly records: number
}

const readGrants = ({ compiled, record }: Access): readonly RecordGrant[] =>
  [...compiled.types.keys()].flatMap((type) => record(type, 'read') ?? [])

/** Whether the person sees the record `x`, asked of the row alone. */
function seesRecord(grants: readonly RecordGrant[], at: InProject): Condition {
  if (grants.length === 0) return NEVER
  const cases = grants.map((grant) => sql`when ${grant.type} then ${coversRow(grant, 'x', at)}`)
  return both(
    inProject('x', at),
    isLive('x'),
    sql<boolean>`case x.type ${sql.join(cases, sql` `)} else false end`,
  )
}

/** The ids of every record the person sees. */
const visibleRecords = (grants: readonly RecordGrant[], at: InProject): Fragment =>
  union(
    grants.map((grant) => sql`select r.id from record r where ${rowFilter(grant, at).covers('r')}`),
  )

const undoesDefinition = (at: InProject): Condition => sql<boolean>`(o.kind = 'revert' and exists (
  select 1 from operation b
   where b.id = o.reverts_operation_id and ${inProject('b', at)} and b.kind = 'definition_change'))`

/** The operations `o` the person sees; `changedVisible` is asked of those on records only. */
function shown(
  { access, people }: OperationViewer,
  changedVisible: Condition,
  at: InProject,
): Condition {
  const onRecords = sql<boolean>`(o.kind = any(${RECORD_KINDS}::text[])
    or (o.kind = 'revert' and not ${undoesDefinition(at)}))`
  return either([
    ...(people === null ? [] : [sql<boolean>`o.kind = 'membership'`]),
    ...(access.definition === 'none'
      ? []
      : [sql<boolean>`o.kind = 'definition_change'`, undoesDefinition(at)]),
    both(onRecords, changedVisible),
  ])
}

const operations = (condition: Condition, limit: number, at: InProject): Fragment => sql`
  select o.id, o.kind, o.actor_id, o.started_at, o.reverts_operation_id, o.detail from operation o
   where ${inProject('o', at)} and ${condition} order by o.id desc limit ${limit}`

const older = (than: string | undefined): Condition =>
  than === undefined ? sql<boolean>`true` : sql<boolean>`o.id < ${than}::uuid`

/** The page with the number of visible records; `seen` is asked of a record `d` that an operation of it changed. */
const counted = (page: Fragment, seen: Fragment, at: InProject): Fragment => sql`
  select p.*, (
    select count(*)::int from (
      select distinct c.record_id from record_change c
       where c.operation_id = p.id and ${inProject('c', at)}) d ${seen}) as records
    from (${page}) p order by p.id desc`

/** The newest operations, back to `since`: each record they changed is asked for itself. */
function newest(
  viewer: OperationViewer,
  page: OperationPage,
  since: string,
  at: InProject,
): Fragment {
  const seen = seesRecord(readGrants(viewer.access), at)
  const changed = sql<boolean>`exists (
    select 1 from record_change c join record x on x.id = c.record_id
     where c.operation_id = o.id and ${inProject('c', at)} and ${seen})`
  const range = both(older(page.before), sql<boolean>`o.id >= ${since}::uuid`)
  const found = operations(both(range, shown(viewer, changed, at)), page.limit, at)
  return counted(found, sql`join record x on x.id = d.record_id where ${seen}`, at)
}

/**
 * The operations before `before`, asked with the set of visible records, which is worked out once. Two ways to go from
 * it to the operations, and the size of the set, known only when it is there, says which of them runs.
 */
function rest(viewer: OperationViewer, page: OperationPage, at: InProject): Fragment {
  const ids = visibleRecords(readGrants(viewer.access), at)
  const fetched = inSet(
    sql`o.id`,
    sql`select c.operation_id from record_change c
         where ${inProject('c', at)} and c.record_id = any ((select s.ids from s)::uuid[])`,
  )
  const inIds = (record: Fragment): Condition => inSet(record, sql`select unnest(s.ids) from s`)
  const walked = sql<boolean>`exists (
    select 1 from record_change c
     where c.operation_id = o.id and ${inProject('c', at)} and ${inIds(sql`c.record_id`)})`
  const isSmall = sql<boolean>`(select cardinality(s.ids) <= ${FETCHED_RECORDS} from s)`
  const arm = (gate: Condition, changed: Condition): Fragment =>
    operations(both(gate, older(page.before), shown(viewer, changed, at)), page.limit, at)
  const found = sql`(${arm(isSmall, fetched)}) union all (${arm(sql<boolean>`not ${isSmall}`, walked)})`
  return sql`
    with s as materialized (select array(${ids}) as ids)
    ${counted(found, sql`where ${inIds(sql`d.record_id`)}`, at)}`
}

async function rowsOf<T>(tx: ScopedDb, query: Fragment): Promise<readonly T[]> {
  return (await sql<T>`${query}`.execute(tx)).rows
}

interface Newest {
  /** The oldest of the operations to ask one by one; null: there is none. */
  readonly since: string | null
  readonly hasOlder: boolean
}

const changesOf = (operation: Fragment, at: InProject): Fragment => sql`(
  select count(*)::int from (
    select 1 from record_change c where ${inProject('c', at)} and c.operation_id = ${operation}
     limit ${CHANGES_ASKED + 1}) c)`

async function newestOf(tx: ScopedDb, before: string | undefined, at: InProject): Promise<Newest> {
  const rows = await rowsOf<{ id: string; n: number }>(
    tx,
    sql`select o.id, ${changesOf(sql`o.id`, at)} as n from (
          select o.id from operation o where ${inProject('o', at)} and ${older(before)}
           order by o.id desc limit ${ASKED_ONE_BY_ONE}) o order by o.id desc`,
  )
  let changes = 0
  const end = rows.findIndex(({ n }) => (changes += n) > CHANGES_ASKED)
  const asked = end < 0 ? rows : rows.slice(0, end)
  return {
    since: asked.at(-1)?.id ?? null,
    hasOlder: asked.length < rows.length || rows.length === ASKED_ONE_BY_ONE,
  }
}

const listed = (o: OperationRow): ListedOperation => ({
  id: o.id,
  kind: o.kind,
  actorId: o.actor_id,
  startedAt: o.started_at,
  revertsId: o.reverts_operation_id,
  detail: o.kind === 'membership' ? o.detail : null,
  records: o.records,
})

/** The route answers a wrong page before it comes here; what reaches the database is asked again all the same. */
function checkPage({ limit, before }: OperationPage): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE)
    throw new RangeError(`operation list: a page has 1 to ${String(MAX_PAGE)} operations`)
  if (before !== undefined && before.match(UUID) === null)
    throw new RangeError('operation list: `before` is not the id of an operation')
}

export async function listOperations(
  tx: ScopedDb,
  viewer: OperationViewer,
  page: OperationPage,
  at: InProject,
): Promise<readonly ListedOperation[]> {
  checkPage(page)
  // Compiling these large statements takes longer than running them; ends with the transaction.
  await sql`select pg_catalog.set_config('jit', 'off', true)`.execute(tx)
  const { since, hasOlder } = await newestOf(tx, page.before, at)
  const found =
    since === null ? [] : await rowsOf<OperationRow>(tx, newest(viewer, page, since, at))
  const limit = page.limit - found.length
  if (!hasOlder || limit <= 0) return found.map(listed)
  const before = since ?? page.before
  const more = await rowsOf<OperationRow>(tx, rest(viewer, { before, limit }, at))
  return [...found, ...more].map(listed)
}
