import { foldKey } from '@qualitek/engine/records'
import type { ErrorCode, PartyKind } from '../api/contract.ts'
import type { Party } from '../api/project-people-client.ts'
import type { Chosen } from './mapping-document.ts'

// Companies a file names and the project does not have (decision 0034 §4, "Firma"). A company is no record: it is opened
// by itself, after the upload is opened and before its first part, and the rows are compared once more with it. What
// kind of company it is the person says, and nobody guesses that two are one. It lives in the Worker, inside SheetWork.

/** Open it as such a company, or it is that one (an id). Null: neither, and its rows go without it. */
export type CompanySaid = { readonly kind: PartyKind } | { readonly same: string }

interface Item {
  /** Of the request that opens it: the same at every attempt. */
  readonly id: string
  readonly text: string
  rows: number
  lastIndex: number
  readonly paths: Set<string>
  said: CompanySaid | null
  /** The company it has become, which may be one that was closed and has an id of its own. */
  opened: string | null
  /** It was opened, and is closed again with its upload: before its rows are written it is opened once more. */
  isClosed: boolean
  code: ErrorCode | null
  /** The person has gone on past it, or answered it in an earlier upload. */
  isSeen: boolean
  isKnown: boolean
}
export interface CompanyRow {
  readonly index: number
  /** Of a company: path -> text. */
  readonly texts: ReadonlyMap<string, string>
  /** What the server found, by path. */
  readonly links: Readonly<Record<string, string>>
}
export interface CompanyView {
  readonly id: string
  readonly text: string
  readonly rows: number
  readonly said: CompanySaid | null
  /** Written almost like it. */
  readonly similar: readonly Pick<Party, 'id' | 'name'>[]
  readonly code: ErrorCode | null
  /** It is open already: what was said of it cannot be taken back here any more. */
  readonly isOpened: boolean
}
export interface CompaniesView {
  readonly count: number
  /** Those of the most rows. */
  readonly shown: readonly CompanyView[]
  readonly canOpen: boolean
}
export interface CompanyToOpen {
  readonly id: string
  readonly name: string
  readonly kind: PartyKind
}
export interface CompaniesNeeded {
  /** One is open that nothing of what is written is about. */
  readonly hasIdle: boolean
  /** Those that something is about, and that are closed. */
  readonly open: readonly CompanyToOpen[]
}
export interface CompaniesFound {
  /** Some the person has not seen. */
  readonly isNews: boolean
  /** Some that were not answered in an earlier upload: the person goes on from them. */
  readonly isAsked: boolean
  /** The companies of the project are told first (`told`). */
  readonly needsList: boolean
}

const SHOWN = 50
const SIMILAR = 5
const plainly = (text: string): string => foldKey(text).replace(/[^\p{L}\d]/gu, '')

/** Whether so few letters are other ones that it may be a slip. */
function isNear(one: string, other: string): boolean {
  const most = Math.min(one.length, other.length) < 6 ? 1 : 2
  if (Math.abs(one.length - other.length) > most) return false
  let above = Array.from({ length: other.length + 1 }, (_, i) => i)
  for (let i = 0; i < one.length; i += 1) {
    const row = [i + 1]
    for (let j = 0; j < other.length; j += 1) {
      const changed = (above[j] ?? 0) + (one[i] === other[j] ? 0 : 1)
      row.push(Math.min(changed, (above[j + 1] ?? 0) + 1, (row[j] ?? 0) + 1))
    }
    above = row
  }
  return (above.at(-1) ?? 0) <= most
}
export function isAlikeName(one: string, other: string): boolean {
  const [short, long] = [plainly(one), plainly(other)].toSorted((a, b) => a.length - b.length) as [
    string,
    string,
  ]
  if (short.length < 3) return short === long
  return long.startsWith(short) || isNear(short, long)
}

const toOpen = ({ id, text: name, said }: Item): readonly CompanyToOpen[] =>
  said !== null && 'kind' in said ? [{ id, name, kind: said.kind }] : []

export class CompanyWork {
  readonly #items = new Map<string, Item>()
  /** Null: the person opens none; undefined: they were not asked for yet. */
  #parties: readonly Party[] | null | undefined
  readonly #newId: () => string
  readonly #before: (asked: Omit<Chosen, 'id'>) => string | null
  /** The answers the rows were compared with. */
  #applied = '[]'

  /** `before`: which company the person chose for a text in an earlier upload. */
  constructor(
    before: (asked: Omit<Chosen, 'id'>) => string | null,
    newId: () => string = () => crypto.randomUUID(),
  ) {
    this.#before = before
    this.#newId = newId
  }

  #live(): readonly Item[] {
    return [...this.#items.values()].filter(({ rows }) => rows > 0)
  }
  collect(rows: Iterable<CompanyRow>): CompaniesFound {
    for (const item of this.#items.values()) Object.assign(item, { rows: 0, lastIndex: -1 })
    for (const { index, texts, links } of rows)
      for (const [path, text] of texts) {
        const known = this.#items.get(foldKey(text))
        const isSame = known?.said != null && 'same' in known.said
        // What was said to be another one stays in the list, so that it can be taken back.
        if (links[path] !== undefined && !isSame) continue
        const item = known ?? this.#item(text)
        item.paths.add(path)
        if (item.lastIndex === index) continue
        item.lastIndex = index
        item.rows += 1
      }
    const live = this.#live()
    return {
      isNews: live.some(({ isSeen }) => !isSeen),
      isAsked: live.some(({ isKnown }) => !isKnown),
      needsList: live.length > 0 && this.#parties === undefined,
    }
  }
  #item(text: string): Item {
    const item: Item = {
      ...{ id: this.#newId(), text, rows: 0, lastIndex: -1, paths: new Set() },
      ...{ said: null, opened: null, isClosed: false, code: null, isSeen: false, isKnown: false },
    }
    this.#items.set(foldKey(text), item)
    return item
  }
  /** Null: the person may open none. True: earlier answers hold, and the rows are compared with them. */
  told(parties: readonly Party[] | null): boolean {
    this.#parties = parties
    for (const item of this.#live()) {
      const ids = this.#similar(item).map(({ id }) => id)
      const [path = ''] = item.paths
      const same = this.#before({ path, text: item.text, of: '', ids })
      if (same !== null) Object.assign(item, { said: { same }, isSeen: true, isKnown: true })
    }
    return this.#isChanged()
  }
  #isChanged(): boolean {
    const now = JSON.stringify(
      [...this.#items].flatMap(([name, { said }]) =>
        said !== null && 'same' in said ? [[name, said.same]] : [],
      ),
    )
    const isChanged = now !== this.#applied
    this.#applied = now
    return isChanged
  }
  #similar({ text }: Item): readonly Party[] {
    return (this.#parties ?? []).filter(({ name }) => isAlikeName(name, text)).slice(0, SIMILAR)
  }

  view(): CompaniesView {
    const live = this.#live().toSorted((a, b) => b.rows - a.rows)
    return {
      ...{ count: live.length, canOpen: this.#parties != null },
      shown: live.slice(0, SHOWN).map((item) => {
        const { id, text, rows, said, code, opened } = item
        const similar = this.#similar(item).map(({ id: other, name }) => ({ id: other, name }))
        return { id, text, rows, said, code, similar, isOpened: opened !== null }
      }),
    }
  }
  say(id: string, said: CompanySaid | null): void {
    const item = this.#live().find((one) => one.id === id)
    if (item?.opened === null && this.#parties != null)
      Object.assign(item, { said, code: null, isKnown: false })
  }

  /** What is opened now, and whether the rows are compared once more for what was said besides. */
  goOn(): { readonly open: readonly CompanyToOpen[]; readonly isChanged: boolean } {
    const open = this.#live().flatMap((item): CompanyToOpen[] => {
      item.isSeen = true
      return item.opened === null || item.isClosed ? [...toOpen(item)] : []
    })
    return { open, isChanged: this.#isChanged() }
  }
  #set(id: string, change: Partial<Item>): void {
    for (const item of this.#items.values()) if (item.id === id) Object.assign(item, change)
  }
  opened(id: string, company: string): void {
    this.#set(id, { opened: company, isClosed: false, code: null })
  }
  /** `used`: the companies that are in what is written. */
  needed(used: ReadonlySet<string>): CompaniesNeeded {
    const all = [...this.#items.values()].flatMap((item) =>
      item.opened === null ? [] : [{ item, isUsed: used.has(item.opened) }],
    )
    return {
      hasIdle: all.some(({ item, isUsed }) => !isUsed && !item.isClosed),
      open: all.flatMap(({ item, isUsed }) => (isUsed && item.isClosed ? toOpen(item) : [])),
    }
  }
  closed(): void {
    for (const item of this.#items.values()) if (item.opened !== null) item.isClosed = true
  }
  refused(id: string, code: ErrorCode): void {
    this.#set(id, { code })
  }

  /** The person has not gone on past it, and may open it: what its rows name besides is not asked about before. */
  isWaiting(text: string): boolean {
    const item = this.#items.get(foldKey(text))
    return item !== undefined && item.rows > 0 && !item.isSeen && this.#parties != null
  }
  /** The company a text of the file means by what was said of it. */
  idFor(text: string): string | undefined {
    const item = this.#items.get(foldKey(text))
    if (item?.said != null && 'same' in item.said) return item.said.same
    return item?.opened ?? undefined
  }
  /** Kept for the next upload, so that it is not asked again. */
  chosen(): readonly Chosen[] {
    return [...this.#items.values()].flatMap((item) => {
      const { said, text, paths } = item
      if (said === null || !('same' in said)) return []
      const ids = this.#similar(item).map(({ id }) => id)
      return [...paths].map((path) => ({ path, text, of: '', ids, id: said.same }))
    })
  }
}
