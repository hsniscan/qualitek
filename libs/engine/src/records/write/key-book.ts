/**
 * The key of every record a write is about, as it is when the write is done (decision 0019 §3). When a record is not
 * written after all, only its own key and those that go through it are worked out again: a thousand may go one after
 * the other, and ten thousand hang on them.
 */
import type { JsonValue } from '@qualitek/definition'
import type { RecordModel } from '../model/types.ts'
import type { Keyed as Dependent } from './chain.ts'
import { Hanging } from './hanging.ts'
import { giveNumbers, keyFor, numberedFields } from './keys.ts'
import type { BuiltKeys, KeyedRow, KeysKnown, Numbers } from './keys.ts'
import type { Counters } from './locks.ts'
import { ownValue, singleLink, valueOf } from './settled-row.ts'
import type { AcceptedRow, SettledRow } from './settled-row.ts'

export const isNew = (row: AcceptedRow): row is SettledRow => row.op === 'create'

export interface BookAsked {
  readonly known: KeysKnown
  /** What hangs on the records that are renamed, as it stands. */
  readonly chain: readonly Dependent[]
  readonly counters: Counters
  /** The changes that give their record another key, or may. */
  readonly renamed: ReadonlySet<string>
}

const linkOf = (row: Dependent | undefined, field: string): string | null =>
  row?.links.find((link) => link.field === field)?.target ?? null

/** What the key of a record of the request is made of; null: it goes, or nothing touches its key. */
function namedRow(
  row: AcceptedRow,
  numbers: Numbers,
  { hanging, isTouched }: { hanging: Dependent | undefined; isTouched: boolean },
): KeyedRow | null {
  const { id, model } = row
  if (row.op === 'delete') return null
  if (row.op === 'create') {
    const own = { write: row.write, numbers: numbers.get(id) ?? {} }
    return {
      ...{ id, model, value: (field) => valueOf(own, field) },
      target: (field) => singleLink(row, field),
    }
  }
  if (row.op === 'restore')
    return {
      ...{ id, model, value: (field) => ownValue(row.now.data, field) },
      target: (field) => singleLink(row, field),
    }
  if (!isTouched && hanging === undefined) return null
  const read = row.now.links !== null
  return {
    ...{ id, model, value: (field): JsonValue | null => ownValue(row.after, field) },
    target: (field) => (read ? singleLink(row, field) : linkOf(hanging, field)),
  }
}

const hasNumberInKey = (model: RecordModel): boolean =>
  numberedFields(model).some(({ field }) => model.key.some((part) => part.field === field))

export class KeyBook {
  readonly #asked: BookAsked
  /** Records of the request that are still to be written, in its order. */
  readonly #going: Map<string, AcceptedRow>
  readonly #chain: ReadonlyMap<string, Dependent>
  readonly #models: ReadonlyMap<string, RecordModel>
  readonly #hanging: Hanging
  /** By type, new records whose number is in their key: when one goes, others get another one. */
  readonly #numbered: Map<string, readonly SettledRow[]>
  readonly #numbers: Map<string, Readonly<Record<string, string>>>
  readonly #rows = new Map<string, KeyedRow>()
  readonly #built: Map<string, ReturnType<typeof keyFor>> = new Map()
  /** Record -> those whose key goes through it, or did. */
  readonly #users = new Map<string, Set<string>>()
  /** Where a type stands among those whose keys go through one another. */
  readonly #ranks: ReadonlyMap<string, number>

  constructor(all: readonly AcceptedRow[], asked: BookAsked) {
    const { known, chain, counters, renamed } = asked
    this.#asked = asked
    this.#going = new Map(all.map((row) => [row.id, row]))
    this.#chain = new Map(chain.map((row) => [row.id, row]))
    this.#models = new Map([
      ...chain.flatMap(({ id, type }) => {
        const model = known.models.types.get(type)
        return model === undefined ? [] : [[id, model] as const]
      }),
      ...all.map(({ id, model }) => [id, model] as const),
    ])
    this.#hanging = new Hanging(
      chain,
      [...renamed].filter((id) => this.#going.has(id)),
    )
    const numbered = all.filter(isNew).filter(({ model }) => hasNumberInKey(model))
    this.#numbered = Map.groupBy(numbered, ({ model }) => model.id)
    this.#numbers = new Map(giveNumbers(numbered, counters).numbers)
    this.#ranks = new Map(known.models.keyOrder.map((type, i) => [type, i]))
  }

  get going(): ReadonlyMap<string, AcceptedRow> {
    return this.#going
  }
  get rows(): ReadonlyMap<string, KeyedRow> {
    return this.#rows
  }
  get built(): BuiltKeys {
    return this.#built
  }

  /** Every record that may have a key to work out, those of the request first. */
  all(): readonly string[] {
    return [...this.#going.keys(), ...[...this.#chain.keys()].filter((id) => !this.#going.has(id))]
  }

  /** These are not written. Whose keys have to be worked out again for it; what hangs on them follows by itself. */
  drop(ids: readonly string[]): readonly string[] {
    const rows = ids.flatMap((id) => this.#going.get(id) ?? [])
    for (const id of ids) {
      this.#going.delete(id)
      this.#hanging.drop(id)
    }
    const types = new Set(rows.filter(isNew).map(({ model }) => model.id))
    return [...ids, ...[...types].flatMap((type) => this.#renumbered(type))]
  }

  /** The new records of the type that have another number now. */
  #renumbered(type: string): readonly string[] {
    const before = this.#numbered.get(type)
    if (before === undefined) return []
    const left = before.filter(({ id }) => this.#going.has(id))
    this.#numbered.set(type, left)
    // what an upload has brought never moves, and most uploads bring all of them
    const isCounted = ({ id }: SettledRow): boolean =>
      Object.keys(this.#numbers.get(id) ?? {}).length > 0
    if (left.length === before.length || !left.some(isCounted)) return []
    const changed: string[] = []
    // all of them: one that was brought and goes now moves those before it too
    for (const [id, numbers] of giveNumbers(left, this.#asked.counters).numbers) {
      const old = this.#numbers.get(id)
      if (Object.entries(numbers).every(([field, number]) => old?.[field] === number)) continue
      this.#numbers.set(id, numbers)
      changed.push(id)
    }
    return changed
  }

  /**
   * Works out the keys of these and of all that go through them, those first that others go through. Gives the ones that
   * were looked at; whoever has no row afterwards keeps the key it has.
   */
  *work(ids: Iterable<string>): Generator<string, void> {
    const waiting = Array.from({ length: Math.max(1, this.#ranks.size) }, () => new Set<string>())
    const wait = (id: string): void => {
      const model = this.#models.get(id)
      if (model !== undefined) waiting[this.#ranks.get(model.id) ?? 0]?.add(id)
    }
    for (const id of ids) wait(id)
    for (const some of waiting)
      for (const id of some) {
        if (this.#rebuild(id)) for (const user of this.#users.get(id) ?? []) wait(user)
        yield id
      }
  }

  /** Whether the key is another one now. */
  #rebuild(id: string): boolean {
    const [row, before] = [this.#rowOf(id), this.#built.get(id)]
    if (row === null) {
      this.#rows.delete(id)
      return this.#built.delete(id)
    }
    this.#rows.set(id, row)
    for (const { field, as } of row.model.key) {
      const target = as === 'link' ? row.target(field) : null
      if (target === null) continue
      const users = this.#users.get(target)
      if (users === undefined) this.#users.set(target, new Set([id]))
      else users.add(id)
    }
    const key = keyFor(row, this.#built, this.#asked.known)
    this.#built.set(id, key)
    if (before === undefined) return true
    return 'key' in key && 'key' in before
      ? key.key !== before.key
      : 'key' in key || 'key' in before
  }

  #rowOf(id: string): KeyedRow | null {
    const hanging = this.#hanging.has(id) ? this.#chain.get(id) : undefined
    const row = this.#going.get(id)
    if (row !== undefined)
      return namedRow(row, this.#numbers, { hanging, isTouched: this.#asked.renamed.has(id) })
    const model = this.#models.get(id)
    if (hanging === undefined || model === undefined) return null
    const { data } = hanging
    const value = (field: string): JsonValue | null => ownValue(data, field)
    return { id, model, value, target: (field) => linkOf(hanging, field) }
  }
}
