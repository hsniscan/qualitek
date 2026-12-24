/**
 * What the records of a request say of one another and of those around them (decision 0019 §2, §4): a link to a record
 * that is not opened after all, links that have to say the same, a record that is deleted while another one points to
 * it. All of it is asked of how things stand when the write is done; so whoever is refused changes the answers of the
 * others, and they are asked again until nobody goes.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import { baseOf, singleFields } from '../model/ground.ts'
import { targetsOf } from '../model/links.ts'
import type { RecordModel } from '../model/types.ts'
import { mismatches } from './agree.ts'
import type { SingleLink } from './agree.ts'
import type { Beside } from './chain.ts'
import type { Facts } from './facts.ts'
import { RowRefused } from './refused.ts'
import { wrongAt } from './settle-rows.ts'
import { singleLink } from './settled-row.ts'
import type { AcceptedRow } from './settled-row.ts'
import type { RecordWriter } from './writer.ts'

/** Who points to a record that is to be deleted. */
export interface Linkers {
  /** Somebody the request does not delete. */
  readonly others: boolean
  /** Records the request deletes as well: as long as they go, they are not in the way. */
  readonly among: readonly string[]
  /** Links of records that are changed in the same write and may end with it: undoing takes back what it linked. */
  readonly ending?: readonly { readonly from: string; readonly link: string }[]
}

export async function readLinkers(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<ReadonlyMap<string, Linkers>> {
  if (ids.length === 0) return new Map()
  // all of them together: asked for each record by itself, a table with few targets was read whole for each
  const { rows } = await sql<Linkers & { id: string }>`
    select l.to_id as id, bool_or(not l.from_id = any (${ids}::uuid[])) as others,
           coalesce(array_agg(distinct l.from_id::text) filter (where l.from_id = any (${ids}::uuid[])), '{}') as among
      from record_link l
     where l.to_id = any (${ids}::uuid[]) and ${both(inProject('l', at), isLive('l'))}
     group by l.to_id`.execute(tx)
  return new Map(rows.map(({ id, ...linkers }) => [id, linkers]))
}

export interface Around {
  readonly facts: Facts
  readonly linkers: ReadonlyMap<string, Linkers>
  /** By the record they point to, of those the request puts on another ground. */
  readonly beside: ReadonlyMap<string, readonly Beside[]>
}

interface Standing {
  readonly writer: Pick<RecordWriter, 'models'>
  readonly around: Around
  readonly byId: ReadonlyMap<string, AcceptedRow>
  /** New records of the request that are not opened after all. */
  readonly lost: ReadonlySet<string>
  /** The links of the fields that have at most one, when the write is done. */
  readonly linksOf: (row: AcceptedRow) => readonly SingleLink[]
}

const newTargets = (row: AcceptedRow): readonly { field: string; target: string }[] => {
  if (row.op === 'update') return row.links.added.map(({ field, to }) => ({ field, target: to }))
  if (row.op !== 'create') return []
  return [...row.write.links].flatMap(([field, change]) =>
    targetsOf(change).map((target) => ({ field, target })),
  )
}

const seesAll = (): boolean => true
/** Of a record that is opened the person has named every link: nothing of what it says is hidden from them. */
const seesOf = (row: AcceptedRow): ((path: string) => boolean) =>
  'sees' in row ? row.sees : seesAll

/** The record another one stands on when the write is done. */
const groundOf =
  ({ around, byId, linksOf }: Standing) =>
  (id: string): string | null => {
    const row = byId.get(id)
    if (row === undefined || row.op === 'delete')
      return around.facts.records.get(id)?.standsOn ?? null
    const base = baseOf(row.model)
    if (base === null) return null
    // the links of a change that names none were not read, and stay as they are
    const isKnown = row.op !== 'update' || row.now.links !== null
    return isKnown
      ? targetOf(linksOf(row), base.field)
      : (around.facts.records.get(id)?.standsOn ?? null)
  }

const targetOf = (links: readonly SingleLink[], name: string): string | null =>
  links.find(({ field }) => field === name)?.target ?? null

const singleLinks = (row: AcceptedRow): readonly SingleLink[] =>
  singleFields(row.model).flatMap(({ field, to }) => {
    const target = singleLink(row, field)
    return target === null ? [] : [{ field, to, target }]
  })

/** Whether the write puts another link into the field, or takes it away. */
function isChanged(row: AcceptedRow, field: string): boolean {
  if (row.op !== 'update') return true
  const plan = row.links.byField.get(field)
  return plan !== undefined && plan.added.length + plan.ended.length + plan.back.length > 0
}

function mismatched(row: AcceptedRow, at: Standing): RowRefused | null {
  if (row.op === 'delete') return null
  const modelOf = (type: string): RecordModel | undefined => at.writer.models.types.get(type)
  const errors = mismatches({
    ...{ links: at.linksOf(row), modelOf, standsOn: groundOf(at) },
    isChanged: (field) => isChanged(row, field),
  })
  if (errors.length === 0) return null
  return wrongAt(
    row.id,
    errors.map(({ path }) => path),
    'link_mismatch',
    seesOf(row),
  )
}

/** Whether one of the records that point to this one would be left on the old ground (karar 0024 §7, 5). */
function leavesBehind(row: AcceptedRow, users: readonly Beside[], at: Standing): RowRefused | null {
  const base = baseOf(row.model)
  if (row.op !== 'update' || base === null || !isChanged(row, base.field)) return null
  const ground = targetOf(at.linksOf(row), base.field)
  if (ground === null) return null
  const stays = users.some(({ id, field, beside }) => {
    const own = at.byId.get(id)
    if (own?.op === 'delete') return false
    if (own?.op !== 'update' || own.now.links === null)
      return beside.length > 0 && !beside.includes(ground)
    const links = at.linksOf(own)
    if (targetOf(links, field) !== row.id) return false
    const others = links.filter((link) => link.to === base.to && link.field !== field)
    return others.length > 0 && !others.some(({ target }) => target === ground)
  })
  // the person named the field; of the record that is in the way nothing is said
  return stays ? wrongAt(row.id, [base.field], 'link_mismatch', seesOf(row)) : null
}

function linked(row: AcceptedRow, { around, byId }: Standing): RowRefused | null {
  if (row.op !== 'delete') return null
  const linkers = around.linkers.get(row.id)
  const ends = ({ from, link }: { from: string; link: string }): boolean => {
    const user = byId.get(from)
    return user?.op === 'update' && user.links.ended.some(({ id }) => id === link)
  }
  const stays =
    linkers?.among.some((id) => byId.get(id)?.op !== 'delete') === true ||
    linkers?.ending?.some((one) => !ends(one)) === true
  return linkers?.others === true || stays
    ? new RowRefused(row.id, { code: 'record_linked' })
    : null
}

function lostLinks(row: AcceptedRow, { lost }: Standing): RowRefused | null {
  const paths = newTargets(row).flatMap(({ field, target }) => (lost.has(target) ? [field] : []))
  return paths.length === 0
    ? null
    : wrongAt(row.id, [...new Set(paths)], 'link_not_found', seesOf(row))
}

/** The records whose going changes what is said of the row. */
function hangsOn(row: AcceptedRow, { around, byId, linksOf }: Standing): readonly string[] {
  if (row.op === 'delete') {
    const { among = [], ending = [] } = around.linkers.get(row.id) ?? {}
    return [...among, ...ending.map(({ from }) => from)]
  }
  return [
    // one that is there may be linked to whether it is changed or not
    ...newTargets(row).flatMap(({ target }) => (byId.get(target)?.op === 'create' ? [target] : [])),
    ...linksOf(row).map(({ target }) => target),
    ...(around.beside.get(row.id) ?? []).map(({ id }) => id),
  ]
}

const pushed = <T>(all: Map<string, T[]>, key: string, one: T): void => {
  const there = all.get(key)
  if (there === undefined) all.set(key, [one])
  else there.push(one)
}

/** The records of a write that nothing speaks against so far. */
export class Rules {
  readonly #byId: Map<string, AcceptedRow>
  readonly #lost: Set<string>
  readonly #at: Standing
  /** Record -> those that are asked again when it goes. */
  readonly #hanging = new Map<string, AcceptedRow[]>()
  /** Record -> what is asked of it for the records that point to it, by them. */
  readonly #users = new Map<string, Map<string, Beside[]>>()

  constructor(all: readonly AcceptedRow[], { writer, around, lost }: RulesAsked) {
    this.#byId = new Map(all.map((row) => [row.id, row]))
    this.#lost = new Set(lost)
    const links = new Map(all.map((row) => [row.id, singleLinks(row)]))
    const linksOf = ({ id }: AcceptedRow): readonly SingleLink[] => links.get(id) ?? []
    this.#at = { writer, around, byId: this.#byId, lost: this.#lost, linksOf }
    for (const row of all) {
      for (const id of new Set(hangsOn(row, this.#at))) pushed(this.#hanging, id, row)
      const users = around.beside.get(row.id)
      if (users !== undefined)
        this.#users.set(
          row.id,
          Map.groupBy(users, ({ id }) => id),
        )
    }
  }

  /** In the order of the request. */
  rows(): readonly AcceptedRow[] {
    return [...this.#byId.values()]
  }

  /** Every record, and then those that hang on one that went. Those that go are among the rows no more. */
  ask(): readonly RowRefused[] {
    return this.#ask(this.rows(), null)
  }

  /** These go for another reason; those that go with them. */
  drop(ids: readonly string[]): readonly RowRefused[] {
    this.#remove(ids)
    return this.#ask(this.#hangingOn(ids), ids)
  }

  #ask(first: readonly AcceptedRow[], wentBefore: readonly string[] | null): RowRefused[] {
    const refused: RowRefused[] = []
    for (let [rows, went] = [first, wentBefore]; ;) {
      const out = rows.flatMap((row) => this.#refusal(row, went) ?? [])
      if (out.length === 0) return refused
      refused.push(...out)
      const ids = out.map(({ id }) => id)
      this.#remove(ids)
      rows = this.#hangingOn(ids)
      went = ids
    }
  }

  /** `went`: since the row was asked the last time; null: it was not asked yet. */
  #refusal(row: AcceptedRow, went: readonly string[] | null): RowRefused | null {
    const at = this.#at
    return (
      lostLinks(row, at) ??
      mismatched(row, at) ??
      leavesBehind(row, this.#usersOf(row, went), at) ??
      linked(row, at)
    )
  }

  /** Those that point to the row; of one that was asked before only what went can have changed. */
  #usersOf({ id }: AcceptedRow, went: readonly string[] | null): readonly Beside[] {
    if (went === null) return this.#at.around.beside.get(id) ?? []
    const users = this.#users.get(id)
    return users === undefined ? [] : went.flatMap((one) => users.get(one) ?? [])
  }

  #remove(ids: readonly string[]): void {
    for (const id of ids) {
      if (this.#byId.get(id)?.op === 'create') this.#lost.add(id)
      this.#byId.delete(id)
    }
  }

  #hangingOn(ids: readonly string[]): readonly AcceptedRow[] {
    const rows = new Set(ids.flatMap((id) => this.#hanging.get(id) ?? []))
    return [...rows].filter(({ id }) => this.#byId.has(id))
  }
}

export interface RulesAsked {
  readonly writer: Pick<RecordWriter, 'models'>
  readonly around: Around
  /** New records that were refused before. */
  readonly lost: ReadonlySet<string>
}
