import { isBlankText } from '../grid/paste/clipboard.ts'
import { meansNothing } from '../grid/paste/sheet-fault.ts'
import type { RowAnswer } from './groups.ts'
import { shownText } from './file-cell.ts'
import type { Mapping } from '../grid/paste/mapping.ts'
import type { CellValue, SheetRow } from './read/contract.ts'
import type { ImportTarget } from './targets.ts'

// Whose the records of a file are, where the file does not say it and its rows could find those of another company
// (decision 0034 §4, 0020 §3): said once for all of them, before they are compared, and never suggested or kept for the next file. And
// which of them everybody will see, by what the server says of each company. It lives in the Worker, inside SheetWork.

export interface OwnerAsked {
  readonly path: string
  /** It is a part of the number: the records are papers each company numbers by itself. */
  readonly isInNumber: boolean
  /** `all`: no row says it, and nothing goes on without an answer. `empty`: these rows do not say it. */
  readonly kind: 'all' | 'empty'
  readonly count: number
  readonly chosen: string | null
}
/** Records that every company will see once they are written. */
export interface SharingView {
  readonly fresh: number
  /** They are there, and go over to such a company. */
  readonly moved: number
  readonly isAgreed: boolean
}
interface Company {
  readonly id: string
  /** As it would stand in the file. */
  readonly name: string
}

const isSaidBy = (raw: CellValue | undefined, { rule }: ImportTarget): boolean => {
  const text = shownText(raw)
  return !isBlankText(text) && !meansNothing(text, rule)
}

/**
 * The number says whose a record is, or nothing does: it hangs on no other record, and every record has to be somebody's.
 * Then the same number may be another company's.
 */
function askedOwner(targets: readonly ImportTarget[]): ImportTarget | null {
  const owner = targets.find(({ isOwner }) => isOwner)
  if (owner === undefined || owner.key !== undefined) return owner ?? null
  const hangsOn = targets.some(({ key, rule }) => key !== undefined && rule.type === 'link')
  return owner.rule.required && !hangsOn ? owner : null
}

export class OwnerWork {
  #target: ImportTarget | null = null
  #asked: {
    readonly kind: OwnerAsked['kind']
    readonly at: number
    readonly count: number
  } | null = null
  #chosen: Company | null = null

  /** Of another sheet: what was said of the last one does not hold. */
  begin(targets: readonly ImportTarget[]): void {
    this.#target = askedOwner(targets)
    this.#asked = null
    this.#chosen = null
  }
  /** `isLent`: another column of the file says it. */
  look(mapping: Mapping, data: readonly SheetRow[], isLent: (path: string) => boolean): void {
    const [target, before] = [this.#target, this.#asked]
    if (target === null) return
    const at = mapping.indexOf(target.path)
    const count =
      at === -1 ? data.length : data.filter(({ cells }) => !isSaidBy(cells[at], target)).length
    const isAsked = at === -1 ? !isLent(target.path) : count > 0
    this.#asked = isAsked ? { kind: count === data.length ? 'all' : 'empty', at, count } : null
    // It was said of other rows.
    if (before?.kind !== this.#asked?.kind || before?.at !== at) this.#chosen = null
  }
  say(company: Company | null): void {
    if (this.#asked !== null) this.#chosen = company
  }
  view(): OwnerAsked | null {
    if (this.#target === null || this.#asked === null) return null
    const { kind, count } = this.#asked
    const { path, key } = this.#target
    return { path, isInNumber: key !== undefined, kind, count, chosen: this.#chosen?.id ?? null }
  }
  /** What is written into the cell of a row; null: what the file has there. */
  given(path: string, raw: CellValue | undefined): Company | null {
    const target = this.#target
    if (this.#chosen === null || target?.path !== path || isSaidBy(raw, target)) return null
    return this.#chosen
  }
  /** A row without one that the person said nothing of; in a number the questions of its parts say it. */
  isUnsaid(row: SheetRow): boolean {
    const [target, asked] = [this.#target, this.#asked]
    if (target === null || asked?.kind !== 'empty' || target.key !== undefined) return false
    return this.#chosen === null && !isSaidBy(row.cells[asked.at], target)
  }
  /** Where the file has no column for it. */
  get outside(): { readonly target: ImportTarget; readonly company: Company } | null {
    if (this.#target === null || this.#chosen === null || this.#asked?.at !== -1) return null
    return { target: this.#target, company: this.#chosen }
  }
}

/** Whose a row is now, and whose it will be; null: nothing of that is written. */
export function ownersOf(
  answer: RowAnswer,
  owner: string,
): { readonly now: string | null; readonly next: string } | null {
  if (answer.is === 'new' || answer.is === 'binned')
    return typeof answer.party === 'string' ? { now: null, next: answer.party } : null
  if (answer.is !== 'differs') return null
  const next = answer.cells.find(({ path }) => path === owner)?.next
  return next != null && 'value' in next && typeof next.value === 'string'
    ? { now: answer.party ?? null, next: next.value }
    : null
}

export class SharingWork {
  /** By id, whether everybody sees what belongs to the company. */
  readonly #shares = new Map<string, boolean>()
  /** The records the person agreed to; any others are asked about anew. */
  #agreed: string | null = null
  #shown = ''

  toAsk(answers: Iterable<RowAnswer | undefined>, owner: string): readonly string[] {
    const ids = new Set<string>()
    for (const answer of answers) {
      const { now = null, next = null } = (answer && ownersOf(answer, owner)) ?? {}
      for (const id of [now, next]) if (id !== null && !this.#shares.has(id)) ids.add(id)
    }
    return [...ids]
  }
  told(asked: readonly string[], shared: readonly string[]): void {
    for (const id of asked) this.#shares.set(id, shared.includes(id))
  }
  /** `written`: the rows whose owner is written, with the ticks there are. */
  view(
    written: Iterable<{ readonly index: number; readonly answer: RowAnswer }>,
    owner: string,
  ): SharingView | null {
    let [fresh, moved] = [0, 0]
    const all: string[] = []
    for (const { index, answer } of written) {
      const owners = ownersOf(answer, owner)
      if (owners === null || this.#shares.get(owners.next) !== true) continue
      if (answer.is !== 'differs') fresh += 1
      else if (owners.now === null || this.#shares.get(owners.now) !== true) moved += 1
      else continue
      all.push(`${String(index)} ${owners.next}`)
    }
    this.#shown = all.join('\n')
    if (this.#agreed !== this.#shown) this.#agreed = null
    return all.length === 0 ? null : { fresh, moved, isAgreed: this.#agreed !== null }
  }
  agree(isYes: boolean): void {
    this.#agreed = isYes ? this.#shown : null
  }
}
