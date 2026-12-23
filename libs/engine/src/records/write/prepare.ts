/**
 * The first part of a write (decision 0019 §4, "Yazıcının üç parçası"): locks, reads and checks, and writes nothing but
 * the first row of a counter. A record that may not be written is left out and says why; the others go on.
 */
import type { ScopedDb } from '@qualitek/db/query'
import { checkCreate } from '../../access/create.ts'
import type { CreateCheck } from '../../access/create.ts'
import { checkWrite } from '../model/check.ts'
import type { Clock } from '../model/clock.ts'
import { errorAt, refusal } from '../model/errors.ts'
import type { FieldError } from '../model/errors.ts'
import { targetsOf } from '../model/links.ts'
import type { Question } from '../model/questions.ts'
import type { OpenWrite } from '../model/settle.ts'
import type { RecordModel } from '../model/types.ts'
import { mismatches } from './agree.ts'
import { settle } from './answers.ts'
import type { Answers } from './answers.ts'
import { baseOf, readFacts } from './facts.ts'
import type { Facts } from './facts.ts'
import { buildKeys, giveNumbers, keyHolders, matchOf, numberedFields } from './keys.ts'
import type { BuiltKeys, Holder } from './keys.ts'
import { lockForWrite } from './locks.ts'
import type { Counters } from './locks.ts'
import { refusedValues, RowRefused } from './refused.ts'
import { IdTakenError, restarting } from './restart.ts'
import type { NewRecord, NewRow, SettledRow } from './settled-row.ts'
import type { RecordWriter } from './writer.ts'

/** Checked as far as the request itself goes: nothing of it was compared with the database. */
interface OpenRow {
  readonly id: string
  readonly model: RecordModel
  readonly open: OpenWrite
  readonly rights: Extract<CreateCheck, { readonly ok: true }>
}

/** Records that can be written now, in the transaction that locked what they need. Made here only. */
export class PreparedRows {
  readonly #records: readonly NewRecord[]
  readonly #counters: Counters
  readonly refused: readonly RowRefused[]

  constructor(records: readonly NewRecord[], counters: Counters, refused: readonly RowRefused[]) {
    this.#records = records
    this.#counters = counters
    this.refused = refused
  }

  get records(): readonly NewRecord[] {
    return this.#records
  }
  /** What the counters say when these are written. */
  get counters(): Counters {
    return this.#counters
  }
}

function openRow(
  { access, models }: RecordWriter,
  row: NewRow,
  clock: Clock,
): OpenRow | RowRefused {
  const { id, type } = row
  const refuse = (code: ConstructorParameters<typeof RowRefused>[1]['code']): RowRefused =>
    new RowRefused(id, { code })
  const model = models.types.get(type)
  const read = access.record(type, 'read')
  if (model === undefined || read === null) return refuse('not_found')
  if (access.record(type, 'create') === null) return refuse('forbidden')
  if (!model.ready) return refuse('type_not_ready')
  const sees = (path: string): boolean => read.permits.some(({ visible }) => visible.has(path))
  const checked = checkWrite({ model, id, raw: row.values, now: null, sees, clock })
  if (!checked.ok) return refusedValues(id, checked)
  const rights = checkCreate(access, type, checked.open.asked)
  if (!rights.ok) return new RowRefused(id, rights)
  return { id, model, open: checked.open, rights }
}

type Of<K extends Question['of']> = Extract<Question, { readonly of: K }>
const asked = <K extends Question['of']>(rows: readonly OpenRow[], kind: K): readonly Of<K>[] =>
  rows.flatMap(({ open }) => open.questions.filter((q): q is Of<K> => q.of === kind))

interface Known {
  readonly facts: Facts
  /** The records of this request -> their type: they are not there yet, and may be linked to. */
  readonly beside: ReadonlyMap<string, string>
}

/** For a record of `type`. */
function answersFor(
  { access, partyId }: RecordWriter,
  type: string,
  { facts, beside }: Known,
): Answers {
  const read = access.record(type, 'read')
  const seesOthers = read?.permits.some(({ reach }) => reach === 'all') === true
  return {
    party: ({ id }) => facts.parties.has(id),
    user: ({ id, roles }) => {
      const person = facts.people.get(id)
      if (person === undefined) return false
      const fits = roles === null || roles.some((role) => person.roles.includes(role))
      return fits && (seesOthers || (partyId !== null && person.partyId === partyId))
    },
    link: ({ type: to, id }) => {
      if (access.reference(to) === null) return false
      const there = facts.records.get(id)
      return there === undefined ? beside.get(id) === to : there.type === to && there.isSeen
    },
    // about links that stand already: a new record has none, and nothing asks
    stands: () => false,
    max: () => false,
    once: () => false,
    kept: () => false,
  }
}

function settledRow(
  writer: RecordWriter,
  { id, model, open, rights }: OpenRow,
  known: Known,
): SettledRow | RowRefused {
  const settled = settle(open, rights, answersFor(writer, model.id, known))
  return settled.ok ? { id, model, write: settled.write } : refusedValues(id, settled)
}

/** What each record stands on, those of the request too. */
function groundOf(rows: readonly SettledRow[], { facts }: Known): (id: string) => string | null {
  const own = new Map(
    rows.map(({ id, model, write }) => {
      const base = baseOf(model)
      const change = base === null ? undefined : write.links.get(base.field)
      return [id, change === undefined ? null : (targetsOf(change)[0] ?? null)]
    }),
  )
  return (id) => own.get(id) ?? facts.records.get(id)?.standsOn ?? null
}

const wrong = (id: string, errors: readonly FieldError[]): RowRefused =>
  refusedValues(id, refusal(errors))

/** Links to a record of the request that is not written after all. */
const lostLinks = ({ write }: SettledRow, gone: ReadonlySet<string>): readonly FieldError[] =>
  [...write.links].flatMap(([path, change]) =>
    targetsOf(change).some((id) => gone.has(id)) ? [errorAt({ path }, 'link_not_found')] : [],
  )

const keyPaths = ({ key }: RecordModel): readonly string[] => key.map(({ field }) => field)

/** Why the record cannot have its key; null: it can. */
function keyRefused(
  { id, model }: SettledRow,
  keys: BuiltKeys,
  holderOf: (match: string) => Holder | undefined,
): RowRefused | null {
  const built = keys.get(id)
  if (built === undefined) throw new Error('records: a record without a key')
  const [first = ''] = keyPaths(model)
  if ('code' in built) return wrong(id, [errorAt({ path: first }, built.code)])
  const holder = holderOf(matchOf(model.id, built.key))
  if (holder === undefined || holder.id === id) return null
  const fields = keyPaths(model).map((path) => ({ path, code: 'duplicate' as const }))
  return new RowRefused(id, {
    ...{ code: 'key_taken', fields, takenBy: holder.isSeen ? holder.id : null },
  })
}

/** Of those that are written the first with each key. */
function firstWith(rows: readonly SettledRow[], keys: BuiltKeys): ReadonlyMap<string, Holder> {
  const first = new Map<string, Holder>()
  for (const { id, model } of rows) {
    const built = keys.get(id)
    if (built === undefined || 'code' in built) continue
    const match = matchOf(model.id, built.key)
    if (!first.has(match)) first.set(match, { id, isSeen: true })
  }
  return first
}

interface Keyed {
  readonly records: readonly NewRecord[]
  readonly counters: Counters
  readonly refused: readonly RowRefused[]
}

/**
 * Numbers, keys, and who has to go because of them. A record that goes takes those with it that point to it, and gives
 * its number and its key free for the next one; so it is asked again until nobody goes. The database is asked once for
 * each key: again only when numbers that are part of keys have moved up.
 */
async function withKeys(
  tx: ScopedDb,
  writer: RecordWriter,
  settled: readonly SettledRow[],
  { facts, counters }: { readonly facts: Facts; readonly counters: Counters },
): Promise<Keyed> {
  const holders = new Map<string, Holder>()
  const looked = new Set<string>()
  const refused: RowRefused[] = []
  for (let rows = settled; ;) {
    const { numbers, next } = giveNumbers(rows, counters)
    const keys = buildKeys(rows, numbers, { models: writer.models, facts })
    const records = rows.flatMap((row): NewRecord[] => {
      const built = keys.get(row.id)
      return built === undefined || 'code' in built
        ? []
        : [{ ...row, numbers: numbers.get(row.id) ?? {}, key: built.key }]
    })
    const unasked = records.filter(({ model, key }) => !looked.has(matchOf(model.id, key)))
    for (const [match, holder] of await keyHolders(tx, writer, unasked)) holders.set(match, holder)
    for (const { model, key } of unasked) looked.add(matchOf(model.id, key))
    const first = firstWith(rows, keys)
    const gone = rows.flatMap(
      (row) => keyRefused(row, keys, (match) => holders.get(match) ?? first.get(match)) ?? [],
    )
    if (gone.length === 0) return { records, counters: next, refused }
    refused.push(...gone, ...leftBehind(rows, gone))
    const out = new Set(refused.map(({ id }) => id))
    rows = rows.filter(({ id }) => !out.has(id))
  }
}

/** Those that point to one that goes, and to one of these, and so on. */
function leftBehind(rows: readonly SettledRow[], gone: readonly RowRefused[]): RowRefused[] {
  const out = new Set(gone.map(({ id }) => id))
  const behind: RowRefused[] = []
  for (let more = true; more;) {
    const next = rows.flatMap((row) => {
      const lost = out.has(row.id) ? [] : lostLinks(row, out)
      return lost.length === 0 ? [] : [wrong(row.id, lost)]
    })
    next.forEach(({ id }) => out.add(id))
    behind.push(...next)
    more = next.length > 0
  }
  return behind
}

const isRefused = (row: object): row is RowRefused => row instanceof RowRefused

function sorted<T extends object>(
  all: readonly (T | RowRefused)[],
): { readonly good: readonly T[]; readonly refused: readonly RowRefused[] } {
  return {
    good: all.filter((row): row is T => !isRefused(row)),
    refused: all.filter(isRefused),
  }
}

/** Locks what the records point to and their counters, then reads what the questions ask. */
async function lockAndRead(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly OpenRow[],
  ids: readonly string[],
): Promise<{ readonly facts: Facts; readonly counters: Counters }> {
  const targets = [...new Set(asked(rows, 'link').map(({ id }) => id))]
  const counters = await lockForWrite(tx, writer, {
    records: targets.map((id) => [id, 'key share']),
    counters: rows.flatMap(({ model }) => numberedFields(model).map(({ counter }) => counter)),
  })
  const owners = rows.flatMap(({ rights }) => rights.owner ?? [])
  const facts = await readFacts(tx, writer, {
    records: [...targets, ...ids],
    parties: [...asked(rows, 'party').map(({ id }) => id), ...owners],
    people: asked(rows, 'user').map(({ id }) => id),
  })
  return { facts, counters }
}

/** `clock`: in the time zone of the project. The records may be of several types and point to one another. */
export async function prepareRows(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly NewRow[],
  clock: Clock,
): Promise<PreparedRows> {
  const ids = rows.map(({ id }) => id)
  if (new Set(ids).size < ids.length) throw new IdTakenError()
  const opened = sorted<OpenRow>(rows.map((row) => openRow(writer, row, clock)))
  return restarting(async () => {
    const { facts, counters } = await lockAndRead(tx, writer, opened.good, ids)
    // of another project the database says it, when the record is written
    if (ids.some((id) => facts.records.has(id))) throw new IdTakenError()
    const beside = new Map(opened.good.map(({ id, model }) => [id, model.id]))
    const answered = sorted<SettledRow>(
      opened.good.map((row) => settledRow(writer, row, { facts, beside })),
    )
    const standsOn = groundOf(answered.good, { facts, beside })
    const modelOf = (type: string): RecordModel | undefined => writer.models.types.get(type)
    const agreeing = sorted<SettledRow>(
      answered.good.map((row) => {
        const errors = mismatches({ model: row.model, links: row.write.links, modelOf, standsOn })
        return errors.length === 0 ? row : wrong(row.id, errors)
      }),
    )
    const early = [...answered.refused, ...agreeing.refused]
    const behind = leftBehind(agreeing.good, early)
    const out = new Set(behind.map(({ id }) => id))
    const left = agreeing.good.filter(({ id }) => !out.has(id))
    const keyed = await withKeys(tx, writer, left, { facts, counters })
    const refused = [...opened.refused, ...early, ...behind, ...keyed.refused]
    const order = new Map(ids.map((id, i) => [id, i]))
    return new PreparedRows(
      keyed.records,
      keyed.counters,
      refused.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)),
    )
  })
}
