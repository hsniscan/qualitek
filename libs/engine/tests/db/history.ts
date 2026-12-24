/** The history of a small world: operations with changes of every form a row of record_change has (decision 0019 §5). */
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { writeChange } from '../../src/index.ts'
import type { ChangePlace } from '../../src/index.ts'
import type { SmallWorld } from './by-hand.ts'
import type { TypeName } from './definition.ts'
import type { Random } from './random-world.ts'
import { insertAll } from './world.ts'
import type { TestLink, TestRecord, World } from './world.ts'

export interface TestChange {
  readonly record: TestRecord
  readonly path: string
  readonly item: string | null
  readonly link: TestLink | null
  /** Of an assignment: whom the work was given to. */
  readonly party: string | null
  readonly before: unknown
  readonly after: unknown
}

export interface HistoryOperation {
  readonly id: string
  readonly kind: string
  readonly actor: string
  /** The company of the person that day. */
  readonly party: string | null
  readonly reverts?: string
  readonly changes: readonly TestChange[]
}

export interface TestRow {
  readonly id: string
  readonly record: string
  readonly field: string
  readonly deleted: boolean
}

const VALUES: Partial<Record<TypeName, readonly string[]>> = {
  job: ['note', 'cost', 'done', 'cost_note', 'fee', 'frozen', 'site_code', 'job_no', 'owner'],
  call: ['call_no', 'receiver'],
  sheet: ['sheet_date', 'kind', 'scan', 'sheet_no'],
  person: ['name', 'photo'],
  card: ['valid', 'scan', 'site_note'],
  doc: ['title', 'doc_no'],
  proof: ['proof_no'],
  spot: ['place', 'spot_no'],
}
/** Extra fields of the links that have some. */
const EXTRA: Readonly<Record<string, readonly string[]>> = {
  crew: ['hours', 'remark'],
  jobs: ['outcome'],
}

function change(
  record: TestRecord,
  place: ChangePlace,
  [before, after]: readonly [unknown, unknown],
  more: Partial<TestChange> = {},
): TestChange {
  const { path, item } = writeChange(place)
  return { ...{ record, path, item, link: null, party: null, before, after }, ...more }
}

type Pick = <T>(all: readonly T[]) => T
interface Made {
  readonly rows: readonly TestRow[]
  readonly pick: Pick
}

/** One change of the record, of a form drawn at random; null: the record has nothing of that form. */
function changeOf(world: SmallWorld, r: TestRecord, { rows, pick }: Made): TestChange | null {
  const links = world.links.filter((l) => l.from === r.id)
  const value = pick([[null, 'a'] as const, ['a', 'b'] as const, ['b', null] as const])
  switch (
    pick(['value', 'value', 'link', 'link', 'extra', 'group', 'row', 'cell', 'mark', 'work'])
  ) {
    case 'value': {
      const field = pick([...(VALUES[r.type as TypeName] ?? []), 'no_such_field'])
      return change(r, { at: 'field', field }, value)
    }
    case 'link':
    case 'extra': {
      if (links.length === 0) return null
      const link = pick(links)
      const [linkId, field] = [link.id, link.field]
      const parts = r.type === 'job' && field === 'jobs' ? [] : (EXTRA[field] ?? [])
      if (parts.length > 0 && pick([true, false]))
        return change(r, { at: 'linkPart', field, linkId, part: pick(parts) }, value, { link })
      const end = { id: link.to, position: link.position }
      return change(
        r,
        { at: 'link', field, linkId },
        pick([
          [null, end],
          [end, null],
        ]),
        { link },
      )
    }
    case 'group': {
      if (r.type !== 'job') return null
      const crew = links.filter(({ field }) => field === 'crew')
      const at = { field: 'checks', groupItem: pick(['k1', 'k2']) } as const
      if (crew.length === 0 || pick([true, false]))
        return change(r, { at: 'group', ...at, part: pick(['result', 'reason']) }, value)
      // a link inside a group; how the field of such a link is kept is not settled, only that it is a link
      const link = pick(crew)
      const end = { id: link.to, position: link.position }
      const place = { at: 'groupLink', ...at, part: 'by', linkId: link.id } as const
      return change(r, place, [null, end], { link })
    }
    case 'row':
    case 'cell': {
      const own = rows.filter(({ record }) => record === r.id)
      if (own.length === 0) return null
      const { id: rowId, field } = pick(own)
      if (pick([true, false]))
        return change(r, { at: 'row', field, rowId }, [null, { id: rowId, position: 0 }])
      return change(r, { at: 'cell', field, rowId, part: pick(['point', 'value']) }, value)
    }
    case 'mark': {
      if (pick([true, false])) return change(r, { at: 'created' }, [null, true])
      return change(r, { at: 'deleted' }, r.deleted ? [false, true] : [true, false])
    }
    default: {
      const own = world.assignments.filter(({ record }) => record === r.id)
      if (own.length === 0) return null
      const { id: assignmentId, party } = pick(own)
      const values = pick([[null, party] as const, [party, null] as const])
      return change(r, { at: 'assignment', assignmentId }, values, { party })
    }
  }
}

export interface People {
  readonly me: string
  readonly colleague: string
  readonly stranger: string
}

const KINDS = ['edit', 'edit', 'bulk_edit', 'bulk_edit', 'import', 'rule_apply', 'revert'] as const

/** `ids`: one for each operation, in the order they are made. */
export function randomHistory(
  next: Random,
  world: SmallWorld & { readonly us: string },
  people: People,
  ids: readonly string[],
): { readonly rows: readonly TestRow[]; readonly operations: readonly HistoryOperation[] } {
  const pick: Pick = (all) => all[Math.floor(next() * all.length)] as (typeof all)[number]
  const rows = world.records
    .filter(({ type }) => type === 'job')
    .flatMap(({ id }) =>
      [false, true].map((deleted) => ({
        ...{ id: randomUUID(), record: id, field: 'readings', deleted },
      })),
    )
  const parties = [world.us, ...world.parties.map(({ id }) => id), null]
  const operations: HistoryOperation[] = []
  for (const id of ids) {
    const base = {
      ...{ id, actor: pick([people.me, people.colleague, people.stranger]), party: pick(parties) },
    }
    const open = operations.filter(
      (o) => o.kind !== 'membership' && !operations.some(({ reverts }) => reverts === o.id),
    )
    const roll = next()
    const undone = roll < 0.2 && open.length > 0 ? pick(open) : null
    if (roll > 0.94) operations.push({ ...base, party: null, kind: 'membership', changes: [] })
    else if (roll > 0.88)
      operations.push({ ...base, party: null, kind: 'definition_change', changes: [] })
    else if (undone !== null) {
      // a record that is not there now was made by it: whoever deletes is told of the undoing, not of what it undid
      const made = new Set(undone.changes.map(({ record }) => record).filter((r) => r.deleted))
      const thrown = [...made].map((r) => change(r, { at: 'deleted' }, [false, true]))
      const changes = [...undone.changes, ...thrown]
      operations.push({ ...base, kind: 'revert', reverts: undone.id, changes })
    } else {
      const kind = pick(KINDS.filter((k) => k !== 'revert'))
      // most operations are about one or two records, some about many
      const records = Array.from({ length: pick([1, 1, 2, 2, 12]) }, () => pick(world.records))
      const changes = records.flatMap((r) =>
        Array.from({ length: pick([1, 1, 2, 5]) }, () => changeOf(world, r, { rows, pick })),
      )
      operations.push({ ...base, kind, changes: changes.filter((c) => c !== null) })
    }
  }
  return { rows, operations }
}

/** As the owner. The people of the operations are made users first. */
export async function addHistory(
  owner: pg.Client,
  { accountId, projectId, userId, definitionVersionId }: World,
  rows: readonly TestRow[],
  operations: readonly HistoryOperation[],
): Promise<void> {
  const users = [...new Set(operations.map(({ actor }) => actor))]
  await owner.query(
    `insert into app_user (id, email, display_name)
     select u, u || '@example.test', 'Test' from unnest($1::uuid[]) u on conflict do nothing`,
    [users],
  )
  await insertAll(
    owner,
    `record_row (id, account_id, project_id, record_id, field, row_key, created_by, deleted_at, deleted_by)`,
    [...['uuid', 'uuid', 'uuid', 'uuid', 'text', 'text'], ...['uuid', 'timestamptz', 'uuid']],
    rows.map((r) => [
      ...[r.id, accountId, projectId, r.record, r.field, r.id, userId],
      ...(r.deleted ? [new Date(), userId] : [null, null]),
    ]),
  )
  await insertAll(
    owner,
    `operation (id, account_id, project_id, kind, actor_id, created_by, actor_party_id,
                reverts_operation_id, definition_version_id, detail)`,
    [...['uuid', 'uuid', 'uuid', 'text', 'uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'jsonb']],
    operations.map((o) => [
      ...[o.id, accountId, projectId, o.kind, o.actor, o.actor, o.party, o.reverts],
      ...[definitionVersionId, o.kind === 'membership' ? '{"action":"party_added"}' : null],
    ]),
  )
  const json = (value: unknown): string | null => (value === null ? null : JSON.stringify(value))
  await insertAll(
    owner,
    // the ids are in no order: what was first says `seq`, and never the id, which a clock may have made
    `record_change (id, account_id, project_id, created_by, operation_id, record_id, record_type, path, item, link_id,
                    old_value, new_value)`,
    [
      ...['uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'text', 'text', 'text', 'uuid'],
      ...['jsonb', 'jsonb'],
    ],
    operations.flatMap(({ id, changes }) =>
      changes.map((c) => [
        ...[
          randomUUID(),
          accountId,
          projectId,
          userId,
          id,
          c.record.id,
          c.record.type,
          c.path,
          c.item,
        ],
        ...[c.link?.id, json(c.before), json(c.after)],
      ]),
    ),
  )
}
