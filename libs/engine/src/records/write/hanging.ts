/** Which records hang on one that is renamed and still to be written; whoever does not keeps its key. */
import type { Keyed as Dependent } from './chain.ts'

export class Hanging {
  readonly #roots: Set<string>
  /** Record -> those whose key goes through it, once for each link. */
  readonly #users = new Map<string, string[]>()
  /** Record -> how many links of its key lead to a renamed record, however far. */
  readonly #ways = new Map<string, number>()

  constructor(chain: readonly Dependent[], roots: Iterable<string>) {
    this.#roots = new Set(roots)
    for (const { id, links } of chain)
      for (const { target } of links) {
        const users = this.#users.get(target)
        if (users === undefined) this.#users.set(target, [id])
        else users.push(id)
      }
    // a set is walked with what is added on the way
    const leading = new Set(this.#roots)
    for (const target of leading)
      for (const id of this.#users.get(target) ?? []) {
        this.#ways.set(id, (this.#ways.get(id) ?? 0) + 1)
        leading.add(id)
      }
  }

  has(id: string): boolean {
    return (this.#ways.get(id) ?? 0) > 0
  }

  /** The record is not renamed after all. */
  drop(id: string): void {
    if (!this.#roots.delete(id) || this.has(id)) return
    const leaving = [id]
    // the links of keys never go in a circle (compile-key.ts)
    for (let one = leaving.pop(); one !== undefined; one = leaving.pop())
      for (const user of this.#users.get(one) ?? []) {
        const left = (this.#ways.get(user) ?? 0) - 1
        this.#ways.set(user, left)
        if (left === 0 && !this.#roots.has(user)) leaving.push(user)
      }
  }
}
