import type { Answer, RowAnswer } from './groups.ts'

// Rows that may be a record that is there already (decision 0034 §4, 208 and 212), and what the person says of each: it
// is that one, it is another one, or it is not written. It lives in the Worker, inside SheetWork. No two rows are ever
// written into one record.

/** `as`: the id of the record that is meant. */
export type AlreadySaid = { readonly as: string } | 'apart' | 'leave'
type Similar = Answer<'new'>['similar'][number]

export interface AlreadyView {
  /** One question for all: each has one record, no other row wants it, and only the link that is stood in for is new. */
  readonly together: { readonly count: number; readonly said: 'yes' | 'no' | null }
  /** Each is asked about by itself; of `open` nothing is said yet. */
  readonly alone: { readonly count: number; readonly open: number }
  /** Rows whose answer was taken back, as the record had another number by then. */
  readonly moved: number
}
export type AlreadyPart = 'together' | 'alone'
export interface AlreadyRow {
  readonly index: number
  readonly said: AlreadySaid | null
  readonly similar: readonly (Similar & {
    /** Another row is written into it: the index of that one. */
    readonly takenBy: number | null
  })[]
}
/** What has to be done with the rows: `again`: compared once more, `back`: they are what they were before. */
export interface AlreadyChange {
  readonly again: readonly number[]
  readonly back: readonly (readonly [index: number, answer: Answer<'new'>])[]
}
const NOTHING: AlreadyChange = { again: [], back: [] }

export class AlreadyWork {
  /** The rows that are asked about, each with the answer it got before anything was said of it. */
  readonly #asked = new Map<number, Answer<'new'>>()
  readonly #said = new Map<number, AlreadySaid>()
  /** The other way round: record -> the row that was said to be it. */
  readonly #chosen = new Map<string, number>()
  /** The number of that record when it was said. */
  readonly #keys = new Map<number, string>()
  readonly #moved = new Set<number>()
  /** Rows that are compared with the record that was chosen. */
  readonly #applied = new Set<number>()
  /** Records that were found by their numbers -> the row. */
  #found: ReadonlyMap<string, number> = new Map()
  #together: readonly number[] = []
  #alone: readonly number[] = []

  forget(): void {
    this.restart()
    this.#said.clear()
    this.#chosen.clear()
    this.#keys.clear()
  }
  /** The rows are compared anew, each as the file has it; what was said is applied where it is still asked. */
  restart(): void {
    this.#asked.clear()
    this.#applied.clear()
    this.#moved.clear()
    this.#found = new Map()
    this.#together = []
    this.#alone = []
  }

  /**
   * What the server said of a row. True: it is asked about once more. Either it was answered before, and goes with the
   * answer, or the record it was said to be has another number by now: somebody has moved it, it may be another record
   * (212), and nothing is written over it before the person has seen that.
   */
  hear(index: number, answer: RowAnswer): boolean {
    if (this.#applied.has(index)) {
      const isThere = answer.is === 'same' || answer.is === 'differs'
      if (!isThere || answer.key === this.#keys.get(index)) return false
      this.#applied.delete(index)
      this.#unsay(index)
      this.#moved.add(index)
      return true
    }
    this.#asked.delete(index)
    // It may be asked about later, once what it names is opened.
    if (answer.is === 'own' || answer.is === 'refused') return false
    if (answer.is !== 'new' || answer.similar.length === 0) {
      this.#unsay(index)
      return false
    }
    this.#asked.set(index, answer)
    const said = this.#said.get(index)
    if (typeof said !== 'object') return false
    const one = answer.similar.find(({ id, canWrite }) => id === said.as && canWrite)
    if (one !== undefined && one.key === this.#keys.get(index)) {
      this.#applied.add(index)
      return true
    }
    if (one !== undefined) this.#moved.add(index)
    this.#unsay(index)
    return false
  }
  #unsay(index: number): void {
    const said = this.#said.get(index)
    if (typeof said === 'object') this.#chosen.delete(said.as)
    this.#said.delete(index)
    this.#keys.delete(index)
  }

  /** Every row has its answer. `ids`: the record of each row that has one. */
  settled(ids: Iterable<readonly [index: number, id: string]>): void {
    this.#found = new Map(
      [...ids].flatMap(([index, id]) => (this.#applied.has(index) ? [] : [[id, index] as const])),
    )
    const wanted = new Map<string, number>()
    for (const { similar } of this.#asked.values())
      for (const { id } of similar) wanted.set(id, (wanted.get(id) ?? 0) + 1)
    const all = [...this.#asked].toSorted(([a], [b]) => a - b)
    const isPlain = ({ similar }: Answer<'new'>): boolean => {
      const [one] = similar
      return (
        one !== undefined &&
        similar.length === 1 &&
        one.stoodIn &&
        one.canWrite &&
        wanted.get(one.id) === 1 &&
        !this.#found.has(one.id)
      )
    }
    this.#together = all.flatMap(([index, answer]) => (isPlain(answer) ? [index] : []))
    this.#alone = all.flatMap(([index, answer]) => (isPlain(answer) ? [] : [index]))
  }

  /** The record a row is compared with; null: as the file has it. */
  asFor(index: number): string | null {
    const said = this.#applied.has(index) ? this.#said.get(index) : undefined
    return typeof said === 'object' ? said.as : null
  }
  /** Of a row that is compared with the record that was chosen: the answer before that. */
  asked(index: number): Answer<'new'> | undefined {
    return this.#applied.has(index) ? this.#asked.get(index) : undefined
  }
  isApart(index: number): boolean {
    return this.#said.get(index) === 'apart'
  }

  #takenBy(id: string, index: number): number | null {
    const other = this.#chosen.get(id) ?? this.#found.get(id)
    return other === undefined || other === index ? null : other
  }
  /** Nothing where another row is that record already, or the person may not write it. */
  say(index: number, said: AlreadySaid): AlreadyChange {
    const answer = this.#asked.get(index)
    if (answer === undefined) return NOTHING
    if (typeof said === 'object') {
      const one = answer.similar.find(({ id }) => id === said.as)
      if (one?.canWrite !== true || this.#takenBy(one.id, index) !== null) return NOTHING
      if (this.asFor(index) === one.id) return NOTHING
      this.#unsay(index)
      this.#said.set(index, said)
      this.#chosen.set(one.id, index)
      this.#keys.set(index, one.key)
      this.#moved.delete(index)
      this.#applied.add(index)
      return { again: [index], back: [] }
    }
    this.#unsay(index)
    this.#moved.delete(index)
    this.#said.set(index, said)
    return this.#applied.delete(index) ? { again: [], back: [[index, answer]] } : NOTHING
  }
  sayTogether(isYes: boolean): AlreadyChange {
    const all = this.#together.map((index) => {
      const [one] = this.#asked.get(index)?.similar ?? []
      return this.say(index, isYes && one !== undefined ? { as: one.id } : 'leave')
    })
    return { again: all.flatMap(({ again }) => again), back: all.flatMap(({ back }) => back) }
  }

  view(): AlreadyView {
    const said = new Set(
      this.#together.map((index) => {
        const one = this.#said.get(index)
        return typeof one === 'object' ? 'yes' : one === 'leave' ? 'no' : null
      }),
    )
    const [only = null] = said
    return {
      together: { count: this.#together.length, said: said.size === 1 ? only : null },
      alone: {
        count: this.#alone.length,
        open: this.#alone.filter((index) => !this.#said.has(index)).length,
      },
      moved: this.#moved.size,
    }
  }
  /** Those of a part, a window of them. */
  list(part: AlreadyPart, from: number, count: number): readonly AlreadyRow[] {
    const rows = part === 'together' ? this.#together : this.#alone
    return rows.slice(from, from + count).map((index) => ({
      index,
      said: this.#said.get(index) ?? null,
      similar: (this.#asked.get(index)?.similar ?? []).map((one) => ({
        ...one,
        takenBy: this.#takenBy(one.id, index),
      })),
    }))
  }
}
