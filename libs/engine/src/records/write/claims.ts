/** Who wants which key when the write is done, and who has it (decision 0019 §3). Asked again only where it changed. */
import { matchOf } from './keys.ts'
import type { Holder, TypedKey } from './keys.ts'

/** A record that cannot have its key. `takenBy`: who has it; null: nobody the person may be told of. */
export interface Loser {
  readonly id: string
  readonly takenBy: string | null
}

export interface Wanted extends TypedKey {
  /** The record has this key already, letter by letter: whoever wants it as well finds it there. */
  readonly isKept: boolean
}

export class Claims {
  /** Every record of the write whose key is worked out -> the key, as it is compared. */
  readonly #matches = new Map<string, string>()
  /** Key -> those that would get it. */
  readonly #wanting = new Map<string, Set<string>>()
  readonly #holders = new Map<string, Holder>()
  /** Record -> the key it has in the database, of those that were found there. */
  readonly #holding = new Map<string, string>()
  readonly #looked = new Set<string>()
  readonly #unasked = new Map<string, TypedKey>()
  /** Keys something has changed about since the last answer. */
  readonly #touched = new Set<string>()
  /** Keys that nobody has and more than one wants. */
  readonly #crowded = new Set<string>()

  /** What a record wants from now on; null: nothing, for it has no key or none that is worked out. */
  want(id: string, wanted: Wanted | null): void {
    const before = this.#matches.get(id)
    if (before !== undefined) {
      this.#wanting.get(before)?.delete(id)
      this.#touched.add(before)
    }
    const held = this.#holding.get(id)
    if (held !== undefined) this.#touched.add(held)
    this.#matches.delete(id)
    if (wanted === null) return
    const match = matchOf(wanted.type, wanted.key)
    this.#matches.set(id, match)
    if (wanted.isKept) return
    this.#touched.add(match)
    const others = this.#wanting.get(match)
    if (others === undefined) this.#wanting.set(match, new Set([id]))
    else others.add(id)
    if (!this.#looked.has(match)) this.#unasked.set(match, { type: wanted.type, key: wanted.key })
  }

  /** The keys the database was not asked for yet; each is told once. */
  unasked(): readonly TypedKey[] {
    const keys = [...this.#unasked.values()]
    for (const match of this.#unasked.keys()) this.#looked.add(match)
    this.#unasked.clear()
    return keys
  }

  found(holders: ReadonlyMap<string, Holder>): void {
    for (const [match, holder] of holders) {
      this.#holders.set(match, holder)
      this.#holding.set(holder.id, match)
    }
  }

  /** Those that want a key somebody keeps. `keeps`: whether who has it does; `isSame`: it would get the same again. */
  held(keeps: (id: string, isSame: boolean) => boolean): readonly Loser[] {
    const losers: Loser[] = []
    for (const match of this.#touched) {
      const wanting = this.#wanting.get(match)
      const holder = this.#holders.get(match)
      const isHeld =
        holder !== undefined && keeps(holder.id, this.#matches.get(holder.id) === match)
      if (!isHeld && wanting !== undefined && wanting.size > 1) this.#crowded.add(match)
      else this.#crowded.delete(match)
      if (!isHeld || wanting === undefined) continue
      for (const id of wanting)
        if (id !== holder.id) losers.push({ id, takenBy: holder.isSeen ? holder.id : null })
    }
    this.#touched.clear()
    return losers
  }

  /** Those that want a key another one of the write gets before them. */
  beaten(placeOf: (id: string) => number): readonly Loser[] {
    return [...this.#crowded].flatMap((match) => {
      const inOrder = [...(this.#wanting.get(match) ?? [])].sort((a, b) => placeOf(a) - placeOf(b))
      const [first = null, ...others] = inOrder
      return others.map((id) => ({ id, takenBy: first }))
    })
  }
}
