/**
 * The values that wait for a yes, as a person is told of them (decision 0034 §7). One is told only to who sees its
 * record and its field today, and then either may decide it (access/decide.ts) or is of the side that asked: whoever
 * asked, and everybody who works for the company it was asked for. Nobody else learns that there is one, neither from
 * the list nor from a number.
 */
import { get } from '@qualitek/definition/json'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import { actorFor, circleOf } from '../../access/actor.ts'
import { decides } from '../../access/decide.ts'
import { canWait } from '../../access/fields.ts'
import type { RecordGrant } from '../../access/grant.ts'
import { seesOtherParties, tellActors } from '../../access/people-of-records.ts'
import { replacersOf } from '../../access/replace.ts'
import { showsField } from '../../access/row-filter.ts'
import { both, either, existing, inProject } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import { Told } from '../../access/told.ts'
import type { Named } from '../../access/told.ts'
import { findRun, viewOfRun } from '../import/run.ts'
import { undoneChains } from '../import/undone-binds.ts'
import { ownField } from '../model/paths.ts'
import { readField } from '../model/place-field.ts'
import { storedValue } from '../model/stored.ts'
import type { PartField, RecordModel } from '../model/types.ts'
import { sameValue } from '../model/values.ts'
import { partiesInKey, shownKey } from '../read/names.ts'
import { partiesBy } from '../read/parties.ts'
import { namesOf } from './names.ts'
import { stillAsked } from './open.ts'
import { overtakenOf } from './overtaken.ts'
import { PROPOSAL_STATUSES } from './types.ts'
import type {
  ProposalCounts,
  ProposalPage,
  ProposalReader,
  ProposalsAsked,
  ProposalSide,
  ProposalStatus,
  ToldProposal,
} from './types.ts'

export const PROPOSALS_PAGE = 200

/** A field whose values may wait for a yes: `path` as in a role's field list, `places` as a proposal names them. */
export interface WaitingField {
  readonly path: string
  readonly places: readonly string[]
}

export function waitingFields(
  { access: { compiled } }: ProposalReader,
  type: string,
): WaitingField[] {
  const own = compiled.types.get(type)
  return [...(own?.fields.values() ?? [])].flatMap((field) =>
    [field, ...field.inner.values()].flatMap(({ path, loaded }): WaitingField[] => {
      const isAsked = loaded !== undefined || replacersOf(compiled, type, path).length > 0
      if (!isAsked || !canWait(own, path)) return []
      const [, part] = path.split('.')
      const places = part === undefined ? [path] : [...field.items].map((item) => `${item}.${part}`)
      return [{ path, places }]
    }),
  )
}

/** Place -> the path of a role's field list. */
export const pathsOf = (fields: readonly WaitingField[]): ReadonlyMap<string, string> =>
  new Map(fields.flatMap(({ path, places }) => places.map((place) => [place, path])))

/** What stands at the place, as it is stored; null: nothing. */
export function standsAt(
  data: JsonObject,
  { path, place }: { readonly path: string; readonly place: string },
): JsonValue | null {
  const [head = '', part] = path.split('.')
  if (part === undefined) return get(data, head) ?? null
  const [item = ''] = place.split('.')
  return get(get(get(data, head), item), part) ?? null
}

/** The proposal `v` of the live record `r`, asked row by row. */
interface Conditions {
  readonly decide: Condition
  readonly own: Condition
}

export function conditionsOf(
  reader: ProposalReader,
  grant: RecordGrant<'read'>,
  fields: readonly WaitingField[],
): Conditions {
  const { access, at, userId, partyId } = reader
  const onEach = (ask: (path: string) => Condition): Condition =>
    either(
      fields.map(({ path, places }) =>
        both(sql<boolean>`v.path = any (${places}::text[])`, ask(path)),
      ),
    )
  // no company is nobody's side: two who work for none are not colleagues by that
  const isOwn = either([
    sql<boolean>`v.created_by = ${userId}::uuid`,
    ...(partyId === null ? [] : [sql<boolean>`v.party_id = ${partyId}::uuid`]),
  ])
  return {
    decide: onEach((path) => decides(access, { type: grant.type, path }, 'r', at)),
    own: both(
      isOwn,
      onEach((path) => showsField(grant, path, 'r', at)),
    ),
  }
}

/**
 * From what was asked for to its record, each by its id. Of a table that nobody has counted yet, as when the first upload
 * has just come, the database takes "of this project and type" for one record, and would read all of them once for each
 * value: so that is asked behind the fence (tests/db/proposals-plans.db.test.ts).
 */
export const among = ({ at }: ProposalReader, type: string): RawBuilder<unknown> => sql`
  value_proposal v
    cross join lateral (select r.* from record r where r.id = v.record_id offset 0) r
   where ${existing('r', type, at)} and ${inProject('v', at)} and v.record_type = ${type}`

/** Of these, what the person has asked for themselves and is still told of; the others are not told apart. */
export async function askedByThem(
  tx: ScopedDb,
  reader: ProposalReader,
  grant: RecordGrant<'read'>,
  ids: readonly string[],
): Promise<readonly { readonly id: string; readonly isOpen: boolean; readonly isBack: boolean }[]> {
  const fields = waitingFields(reader, grant.type)
  if (fields.length === 0 || ids.length === 0) return []
  const { own } = conditionsOf(reader, grant, fields)
  const { rows } = await sql<{ id: string; isOpen: boolean; isBack: boolean }>`
    select v.id, v.status = 'open' as "isOpen",
           v.status = 'withdrawn' as "isBack"
      from ${among(reader, grant.type)} and v.id = any (${ids}::uuid[])
       and v.created_by = ${reader.userId}::uuid and ${own}`.execute(tx)
  return rows
}

const sideOf = ({ decide, own }: Conditions, side: ProposalSide | undefined): Condition =>
  side === undefined ? either([own, decide]) : { decide, own }[side]

interface Found {
  readonly id: string
  readonly recordId: string
  readonly key: string
  readonly data: JsonObject
  readonly path: string
  readonly status: ProposalStatus
  readonly before: JsonValue | null
  readonly value: JsonValue | null
  readonly partyId: string | null
  readonly ownerThen: string | null
  readonly ownerNow: string | null
  readonly runId: string | null
  readonly askedBy: string
  readonly askedAt: Date
  readonly decidedBy: string | null
  readonly decidedFor: string | null
  readonly decidedAt: Date | null
  readonly note: string | null
  readonly canDecide: boolean
  readonly operationId: string | null
}

const COLUMNS = sql`v.id, v.record_id as "recordId", r.key, r.data, v.path, v.status, v.before, v.value,
  v.party_id as "partyId", v.owner_party_id as "ownerThen", r.party_id as "ownerNow", v.run_id as "runId",
  v.created_by as "askedBy", v.created_at as "askedAt", v.decided_by as "decidedBy",
  v.decided_party_id as "decidedFor", v.decided_at as "decidedAt", v.decision_note as note,
  v.operation_id as "operationId"`

/** The companies the person is told of, by the circle that tells them of people. */
export async function partyTeller(
  tx: ScopedDb,
  { access, at }: ProposalReader,
  type: string,
  ids: readonly (string | null)[],
): Promise<(id: string | null) => Named | null> {
  const circle = circleOf({ access, seesPeople: seesOtherParties(access, type) })
  const told = ids.filter((id) => id !== null && (circle.everybody || id === circle.partyId))
  const parties = await partiesBy(
    tx,
    'id',
    told.flatMap((id) => id ?? []),
    at,
  )
  return (id) => {
    const party = id === null ? undefined : parties.get(id)
    return party === undefined ? null : { id: party.id, name: party.name }
  }
}

/** What the files of the uploads are called; one that the person is not told is left out. */
export async function fileNames(
  tx: ScopedDb,
  reader: ProposalReader,
  runIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const names = new Map<string, string>()
  for (const id of new Set(runIds)) {
    const run = await findRun(tx, reader.at, id)
    const name = run && viewOfRun(reader, run).fileName
    if (name !== null) names.set(id, name)
  }
  return names
}

/** A value of `place` as the definition of today reads it. */
function readAt(
  model: RecordModel | undefined,
  place: string,
  value: JsonValue | null,
): JsonValue | null {
  const field = model === undefined ? undefined : ownField(model, place)?.field
  // canWait lets one plain value through and nothing else
  return field === undefined ? null : storedValue(readField(field as PartField), value)
}

async function told(
  tx: ScopedDb,
  reader: ProposalReader,
  grant: RecordGrant<'read'>,
  fields: readonly WaitingField[],
  rows: readonly Found[],
): Promise<readonly ToldProposal[]> {
  const { access, models, at, userId } = reader
  const { type } = grant
  const model = models.types.get(type)
  const partyOf = await partyTeller(
    tx,
    reader,
    type,
    rows.flatMap(({ partyId, ownerNow }) => [partyId, ownerNow]),
  )
  const inKeys = await partiesBy(
    tx,
    'key',
    rows.flatMap(({ key }) => partiesInKey(key)),
    at,
  )
  const files = await fileNames(
    tx,
    reader,
    rows.flatMap(({ runId }) => runId ?? []),
  )
  const actorOf = actorFor({ access, userId, seesPeople: seesOtherParties(access, type) })
  const people = rows.map((row) => ({
    asked: actorOf({ userId: row.askedBy, partyId: row.partyId }),
    decided:
      row.decidedBy === null ? null : actorOf({ userId: row.decidedBy, partyId: row.decidedFor }),
  }))
  const tell = await tellActors(
    tx,
    people.flatMap(({ asked, decided }) => [asked, ...(decided === null ? [] : [decided])]),
  )
  const pathOf = pathsOf(fields)
  const overtaken = await overtakenOf(tx, reader, grant, {
    pathOf,
    ids: rows.flatMap(({ id, status }) => (status === 'open' ? [id] : [])),
  })
  const undone = await undoneChains(
    tx,
    reader,
    rows.flatMap(({ operationId }) => operationId ?? []),
  )
  return rows.map((row, n): ToldProposal => {
    const isOpen = row.status === 'open'
    const stands = standsAt(row.data, { path: pathOf.get(row.path) ?? row.path, place: row.path })
    const value = readAt(model, row.path, row.value)
    const { asked, decided = null } = people[n] ?? {}
    return {
      ...{ id: row.id, recordId: row.recordId, path: row.path, status: row.status },
      recordKey: shownKey(model, row.key, inKeys),
      before: readAt(model, row.path, row.before),
      value,
      now: readAt(model, row.path, stands),
      isChanged: isOpen && !sameValue(stands ?? undefined, row.before ?? undefined),
      isUnreadable: value === null && row.value !== null,
      isOvertaken: overtaken.has(row.id),
      isUndone: row.operationId !== null && undone.has(row.operationId),
      ...{ askedAt: row.askedAt, askedBy: asked === undefined ? null : Told.valueOf(tell(asked)) },
      party: partyOf(row.partyId),
      moved: isOpen && row.ownerNow !== row.ownerThen ? { party: partyOf(row.ownerNow) } : null,
      upload:
        row.runId === null ? null : { runId: row.runId, fileName: files.get(row.runId) ?? null },
      ...{ decidedAt: row.decidedAt, note: row.note },
      decidedBy: decided === null ? null : Told.valueOf(tell(decided)),
      canDecide: isOpen && row.canDecide,
      canWithdraw: isOpen && row.askedBy === userId,
    }
  })
}

/** Of which company and upload it is; null: there is none, or the person is not told of it. */
async function groupOf(
  tx: ScopedDb,
  reader: ProposalReader,
  { type, on, like }: { readonly type: string; readonly on: Conditions; readonly like: string },
): Promise<{ readonly partyId: string | null; readonly runId: string | null } | null> {
  const { rows } = await sql<{ partyId: string | null; runId: string | null }>`
    select v.party_id as "partyId", v.run_id as "runId" from ${among(reader, type)}
       and v.id = ${like}::uuid and ${sideOf(on, undefined)}`.execute(tx)
  return rows[0] ?? null
}

/**
 * Null: there is no such proposal to go on from, or the person is not told of it; the two are one answer. One that was
 * decided since the last page is still a place to go on from.
 */
export async function listProposals(
  tx: ScopedDb,
  reader: ProposalReader,
  grant: RecordGrant<'read'>,
  { side, status, runId, recordIds, path, like, after }: ProposalsAsked = {},
): Promise<ProposalPage | null> {
  const { type } = grant
  const fields = waitingFields(reader, type)
  const on = conditionsOf(reader, grant, fields)
  const last =
    after === undefined || fields.length === 0
      ? undefined
      : (
          await sql<{ key: string; recordId: string; path: string }>`
            select r.key, v.record_id as "recordId", v.path from ${among(reader, type)}
               and v.id = ${after}::uuid and ${sideOf(on, undefined)}`.execute(tx)
        ).rows[0]
  if (after !== undefined && last === undefined) return null
  const group = like === undefined ? undefined : await groupOf(tx, reader, { type, on, like })
  if (group === null) return null
  if (fields.length === 0) return { proposals: [], hasMore: false, fields: {}, lists: {} }
  const asked: readonly Condition[] = [
    stillAsked(reader.at),
    ...(status === undefined ? [] : [sql<boolean>`v.status = ${status}`]),
    ...(runId === undefined ? [] : [sql<boolean>`v.run_id = ${runId}::uuid`]),
    ...(recordIds === undefined ? [] : [sql<boolean>`v.record_id = any (${recordIds}::uuid[])`]),
    ...(path === undefined ? [] : [sql<boolean>`v.path = ${path}`]),
    ...(group === undefined
      ? []
      : [
          sql<boolean>`v.party_id is not distinct from ${group.partyId}::uuid`,
          sql<boolean>`v.run_id is not distinct from ${group.runId}::uuid`,
        ]),
    ...(last === undefined
      ? []
      : [
          sql<boolean>`(r.key, r.id, v.path, v.id) >
            (${last.key}, ${last.recordId}::uuid, ${last.path}, ${after}::uuid)`,
        ]),
  ]
  const { rows } = await sql<Found>`
    select ${COLUMNS}, ${on.decide} is true as "canDecide" from ${among(reader, type)}
       and ${both(...asked, sideOf(on, side))}
     order by r.key, r.id, v.path, v.id limit ${PROPOSALS_PAGE + 1}`.execute(tx)
  const page = rows.slice(0, PROPOSALS_PAGE)
  return {
    proposals: await told(tx, reader, grant, fields, page),
    hasMore: rows.length > PROPOSALS_PAGE,
    ...namesOf(
      ...([reader, type, pathsOf(fields)] as const),
      page.map((row) => row.path),
    ),
  }
}

const NONE: ProposalCounts = {
  toDecide: { values: 0, records: 0 },
  own: { open: 0, accepted: 0, rejected: 0, withdrawn: 0 },
}

/** What `listProposals` would give in all. */
export async function countProposals(
  tx: ScopedDb,
  reader: ProposalReader,
  grant: RecordGrant<'read'>,
): Promise<ProposalCounts> {
  const fields = waitingFields(reader, grant.type)
  if (fields.length === 0) return NONE
  const { decide, own } = conditionsOf(reader, grant, fields)
  const counted = async (where: Condition): Promise<ReadonlyMap<string, [number, number]>> => {
    const { rows } = await sql<{ status: string; values: number; records: number }>`
      select v.status, count(*)::int as values, count(distinct v.record_id)::int as records
        from ${among(reader, grant.type)} and ${stillAsked(reader.at)} and ${where} group by v.status`.execute(
      tx,
    )
    return new Map(rows.map(({ status, values, records }) => [status, [values, records]]))
  }
  const [values, records] = (await counted(both(sql<boolean>`v.status = 'open'`, decide))).get(
    'open',
  ) ?? [0, 0]
  const mine = await counted(own)
  return {
    toDecide: { values, records },
    own: Object.fromEntries(
      PROPOSAL_STATUSES.map((status) => [status, mine.get(status)?.[0] ?? 0]),
    ) as ProposalCounts['own'],
  }
}
