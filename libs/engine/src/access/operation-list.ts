/**
 * The list of operations as one person may see it (decision 0014 §8 rule 7, §9; 0019 §8):
 *   - an operation on records, and the undoing of one: when the person is told of one of its changes (change-filter.ts);
 *     the number given is that of the records with such a change;
 *   - on members, invitations and parties: for whoever sees the list of people;
 *   - a change of the definition, and the undoing of one: with `definition` at least 'view';
 *   - a kind that is not known here: for nobody.
 * Newest first by id, which is made when the row is written; `created_at` is the start of its transaction. The page goes
 * on after the last operation that was given, never after one that was left out: an id tells the time.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { actorFor } from './actor.ts'
import type { Actor, Done } from './actor.ts'
import { changeFilter, targetFilter } from './change-filter.ts'
import {
  changesOf,
  counted,
  isBulk,
  isOfImport,
  isTold,
  operations,
  shown,
  toldKeys,
  undoesDefinition,
} from './operation-sql.ts'
import type { Stage, Viewer } from './operation-sql.ts'
import { byType, operationSets } from './operation-sets.ts'
import type { SetLimits } from './operation-sets.ts'
import { readGrants } from './read-grants.ts'
import { both, inProject, inSet, NEVER } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { UndoAsker } from './undo-rights.ts'

/** How far each way of asking goes; other values change the time, never the answer. */
export interface Limits extends SetLimits {
  /**
   * The newest operations are asked one by one; most people find a page there. Whoever has little in the project would
   * have the whole history asked that way (25 seconds), so the older ones are asked with sets of records.
   */
  readonly oneByOne: number
  /** Of the newest, only so many that the changes to ask stay under this: one import has as many as a week of work. */
  readonly changes: number
}
export const LIMITS: Limits = {
  oneByOne: 200,
  changes: 5_000,
  fetched: { records: 20_000, changes: 25_000 },
  lookedUp: 5_000,
}

/** Records an operation may have to be undone at once (decision 0019 §4, "Sınırlar"). */
export const MOST_UNDONE = 10_000

const MAX_PAGE = 1_000
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu

/** `people`: the answer of app_project_people_level, asked in the same scope and not taken from `access`. */
export interface OperationViewer extends Viewer, Pick<UndoAsker, 'models'> {
  /** Of the scope: whoever did something themselves is told so. */
  readonly userId: string
}

export interface OperationPage {
  /** 1 to 1,000. */
  readonly limit: number
  /** The id of the last operation of the page before. */
  readonly before?: string | undefined
  /** Only what was written into many records at once, and its undoing: without the writing of single cells. */
  readonly bulk?: boolean | undefined
}

/**
 * `not_revertible`: on people or on the definition, which are taken back elsewhere or not at all; and an import with
 * its undoing. That one was undone is said by its upload alone: half undone, it has a `revert` as well (0034 §2).
 */
export type OperationState = 'open' | 'reverted' | 'not_revertible'

export interface ListedOperation {
  readonly id: string
  readonly kind: string
  readonly actor: Actor
  readonly startedAt: Date
  /** The operation this one undid; null also when the person is not shown that one, which `kind` 'revert' tells. */
  readonly revertsId: string | null
  readonly state: OperationState
  /** Of a change of people only: `{ action, before, after }`. */
  readonly detail: unknown
  /** Records of which the person is told a change. */
  readonly records: number
  /**
   * Whether the person is offered to undo it. False: they cannot. True: nothing the definition says speaks against it;
   * every record is asked when it is undone.
   */
  readonly canRevert: boolean
}

interface OperationRow {
  readonly id: string
  readonly kind: string
  readonly actor_id: string
  readonly actor_party_id: string | null
  readonly started_at: Date
  readonly reverts_shown: string | null
  readonly detail: unknown
  readonly of_definition: boolean
  readonly of_import: boolean
  readonly undone: boolean
  readonly closed: boolean
  readonly record_count: number
  readonly records: number
}

const older = (than: string | undefined): Condition =>
  than === undefined ? sql<boolean>`true` : sql<boolean>`o.id < ${than}::uuid`

/** The operations `o` the page is taken from. */
const inPage = ({ before, bulk }: Omit<OperationPage, 'limit'>, at: InProject): Condition =>
  bulk === true ? both(older(before), isBulk('o', at)) : older(before)

/** Each change is asked with the record `x` it is about, from the record outwards. */
function asked(
  { access, models: { doubts } }: OperationViewer,
  keys: readonly string[],
  at: InProject,
): Stage {
  const cases = readGrants(access).map(
    (read) => [read.type, changeFilter(access, read, doubts, at).field('c', 'x')] as const,
  )
  return {
    told: (operation) => sql`
      from ${changesOf(operation, keys, at)}
        join record x on x.id = c.record_id and ${inProject('x', at)} where ${byType(cases)}`,
    target: targetFilter(access, at),
  }
}

/** The newest operations, back to `since`. */
function newest(
  viewer: OperationViewer,
  { limit, ...page }: OperationPage,
  { since, keys }: { readonly since: string; readonly keys: readonly string[] },
  at: InProject,
): Fragment {
  const stage = asked(viewer, keys, at)
  const range = both(inPage(page, at), sql<boolean>`o.id >= ${since}::uuid`)
  const told = both(range, shown(viewer, 'o', isTold(stage, sql`o.id`), at))
  return counted(operations(told, limit, at), viewer, stage, at)
}

/**
 * The operations before `before`. Two ways lead from the sets of records to the operations, and the size of the sets,
 * known only when they are there, says which of them runs.
 */
function rest(
  viewer: OperationViewer,
  { limit, ...asking }: OperationPage,
  { keys, limits }: { readonly keys: readonly string[]; readonly limits: Limits },
  at: InProject,
): Fragment {
  const sets = operationSets(viewer.access, { keys, limits, doubts: viewer.models.doubts }, at)
  const arm = (gate: readonly Condition[], changed: Condition): Fragment =>
    operations(both(...gate, inPage(asking, at), shown(viewer, 'o', changed, at)), limit, at)
  if (sets === null)
    return counted(arm([], NEVER), viewer, { told: NOTHING, target: () => NEVER }, at)
  const { queries, isSmall, fetched, stage } = sets
  const page = sql`
    (${arm([isSmall], inSet(sql`o.id`, fetched))}) union all
    (${arm([sql<boolean>`not ${isSmall}`], isTold(stage, sql`o.id`))})`
  return sql`with ${sql.join([...queries])} ${counted(page, viewer, stage, at)}`
}

/** For whoever reads no type: there may be operations on people or on the definition. */
const NOTHING: Stage['told'] = () =>
  sql`from (select null::uuid as record_id, null::uuid as link_id) c where false`

async function rowsOf<T>(tx: ScopedDb, query: Fragment): Promise<readonly T[]> {
  return (await sql<T>`${query}`.execute(tx)).rows
}

interface Newest {
  /** The oldest of the operations to ask one by one; null: there is none. */
  readonly since: string | null
  readonly hasOlder: boolean
}

/** Walks from the newest operation and stops at the first with which there are too many changes to ask. */
async function newestOf(
  tx: ScopedDb,
  { before, bulk }: OperationPage,
  { oneByOne, changes: most }: Limits,
  at: InProject,
): Promise<Newest> {
  const kinds = inPage({ bulk }, at)
  const step = (than: Condition): Fragment => sql`
    select o.id, (select count(*) from (
                    select 1 from record_change c where ${inProject('c', at)} and c.operation_id = o.id
                     limit ${most + 1}) c) as changes
      from (select o.id from operation o where ${both(inProject('o', at), than, kinds)} order by o.id desc limit 1) o`
  const rows = await rowsOf<{ id: string; fits: boolean }>(
    tx,
    sql`with recursive near (n, id, changes) as (
          select 1, o.id, o.changes from (${step(older(before))}) o
          union all
          select near.n + 1, o.id, near.changes + o.changes
            from near, lateral (${step(sql<boolean>`o.id < near.id`)}) o
           where near.n < ${oneByOne} and near.changes <= ${most})
        select id, changes <= ${most} as fits from near order by n`,
  )
  const near = rows.filter(({ fits }) => fits)
  return {
    since: near.at(-1)?.id ?? null,
    hasOlder: near.length < rows.length || rows.length === oneByOne,
  }
}

type Stated = Pick<OperationRow, 'kind' | 'of_definition' | 'of_import' | 'undone'>
function stateOf({ kind, of_definition, of_import, undone }: Stated): OperationState {
  if (kind === 'membership' || kind === 'definition_change' || of_definition || of_import)
    return 'not_revertible'
  return undone ? 'reverted' : 'open'
}

const listed =
  (actor: (done: Done) => Actor) =>
  (o: OperationRow): ListedOperation => ({
    id: o.id,
    kind: o.kind,
    actor: actor({ userId: o.actor_id, partyId: o.actor_party_id }),
    startedAt: o.started_at,
    revertsId: o.reverts_shown,
    state: stateOf(o),
    detail: o.kind === 'membership' ? o.detail : null,
    records: o.records,
    canRevert: stateOf(o) === 'open' && !o.closed && o.record_count <= MOST_UNDONE,
  })

/** The route answers a wrong page before it comes here; what reaches the database is asked again all the same. */
function checkPage({ limit, before }: OperationPage): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE)
    throw new RangeError(`operation list: a page has 1 to ${String(MAX_PAGE)} operations`)
  if (before !== undefined && before.match(UUID) === null)
    throw new RangeError('operation list: `before` is not the id of an operation')
}

/** `limits` are given by the tests, so that a small project is asked in every way. */
export async function askOperations(
  tx: ScopedDb,
  viewer: OperationViewer,
  page: OperationPage,
  at: InProject,
  limits: Limits,
): Promise<readonly ListedOperation[]> {
  checkPage(page)
  // Compiling these large statements takes longer than running them; ends with the transaction.
  await sql`select pg_catalog.set_config('jit', 'off', true)`.execute(tx)
  const keys = toldKeys(viewer.access, viewer.models.doubts)
  const { since, hasOlder } = await newestOf(tx, page, limits, at)
  const found =
    since === null ? [] : await rowsOf<OperationRow>(tx, newest(viewer, page, { since, keys }, at))
  const give = listed(actorFor({ ...viewer, seesPeople: viewer.people !== null }))
  const limit = page.limit - found.length
  if (!hasOlder || limit <= 0) return found.map(give)
  const next = { ...page, limit, before: since ?? page.before }
  const more = await rowsOf<OperationRow>(tx, rest(viewer, next, { keys, limits }, at))
  return [...found, ...more].map(give)
}

export const listOperations = (
  tx: ScopedDb,
  viewer: OperationViewer,
  page: OperationPage,
  at: InProject,
): Promise<readonly ListedOperation[]> => askOperations(tx, viewer, page, at, LIMITS)

/** One operation, for whoever wants to undo it. */
export interface FoundOperation {
  readonly state: OperationState
  readonly actorId: string
  /** Records it changed, whoever sees them. */
  readonly records: number
}

/**
 * By the same questions as the list: null when it would not stand in it. One that opened records stands there no more
 * when it was undone, since the records are in the bin: whoever sees the undoing is told that it was, and not that there
 * is no such operation.
 */
export async function findOperation(
  tx: ScopedDb,
  viewer: OperationViewer,
  id: string,
  at: InProject,
): Promise<FoundOperation | null> {
  const stage = asked(viewer, toldKeys(viewer.access, viewer.models.doubts), at)
  const isShown = shown(viewer, 'o', isTold(stage, sql`o.id`), at)
  const isUndone = sql<boolean>`exists (
    select 1 from operation u
     where u.reverts_operation_id = o.id and ${inProject('u', at)}
       and ${shown(viewer, 'u', isTold(stage, sql`u.id`), at)})`
  const [row] = await rowsOf<OperationRow>(
    tx,
    sql`select o.kind, o.actor_id, o.record_count, ${undoesDefinition('o', at)} as of_definition,
               ${isOfImport('o', at)} as of_import,
               exists (select 1 from operation u where u.reverts_operation_id = o.id and ${inProject('u', at)}) as undone
          from operation o where o.id = ${id}::uuid and ${inProject('o', at)} and (${isShown} or ${isUndone})`,
  )
  return row === undefined
    ? null
    : { state: stateOf(row), actorId: row.actor_id, records: row.record_count }
}
