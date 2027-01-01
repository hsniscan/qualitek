import { foldKey, IMPORT_LIMITS } from '@qualitek/engine/records'
import type { ChunkResponse } from '../api/imports-client.ts'
import type { OpensAnswer } from '../api/imports-schema.ts'
import type { Label } from '../grid/write/cell-rule.ts'
import type { CompaniesView } from './company-work.ts'
import type { ImportEntry, OpenedLink } from './entry.ts'
import { linkPath, saysSeveral, type SplitView } from './split-work.ts'
import type { ImportTarget } from './targets.ts'

// What a file names and the program does not have (decision 0034 §4): found in the answers of the comparison, listed
// for the person, and opened as the first parts of the upload. Which links that is about, and what a new record takes
// from its rows, the entry says; no type is known by name here. It lives in the Worker, inside SheetWork.

/** A row of the file as the comparison left it. */
export interface NamedRow {
  readonly index: number
  /** As Excel counts them. */
  readonly number: number
  /** Links and companies that were found: path -> id. */
  readonly links: Readonly<Record<string, string>>
  /** Links and companies the file has a text for: path -> text. */
  readonly texts: ReadonlyMap<string, string>
  /** Of `texts` those that are told of in another way: several records have the number, or the cell is not written. */
  readonly settled: ReadonlySet<string>
  /** The day of the row the entry goes by. */
  readonly day: string | null
  /** Its company may still be opened: what else it names is looked at once that is known. */
  readonly isWaiting?: boolean
}

/** What the person said of one: open it, leave it, or it is that one (a record, or another one of the list). */
export type OpenSaid = 'open' | 'leave' | { readonly same: string }

interface Item {
  readonly id: string
  readonly link: OpenedLink
  /** What it stands on, in the order of the key: a record or another item. */
  readonly grounds: readonly string[]
  readonly text: string
  /** How the file calls what it stands on. */
  readonly under: string
  /** The cell may name several of them. */
  readonly isSeveral: boolean
  /** The answer of the server; null: it was not asked yet, and the person has not seen it. */
  told: Omit<OpensAnswer['opens'][number], 'id'> | null
  said: OpenSaid | null
  company: string | null
  // Counted anew after every comparison; no row: nothing names it any more.
  rows: number
  lastIndex: number
  firstRow: number
  days: readonly [first: string, last: string] | null
  /** By field, what its rows say; '': one of them says nothing. */
  readonly seen: Map<string, Set<string>>
  readonly companies: Map<string, string>
}

export interface OpenTypeView {
  readonly path: string
  readonly type: string
  readonly label: Label
  /** Each by itself; else one line for all of them, as they are parts of numbers. */
  readonly isListed: boolean
  /** Rows without it are not written. */
  readonly isInNumber: boolean
  readonly count: number
  /** Rows that name one that is not opened. */
  readonly lostRows: number
  readonly canOpen: boolean
  readonly roles: readonly Label[] | null
  /** Of those that are not asked about by themselves, nor closed: `ticked` of `tickable` are opened. */
  readonly tickable: number
  readonly ticked: number
  /** Written almost like another one: each is asked about. */
  readonly alike: number
  readonly examples: readonly string[]
  /** What the field is called that says whose one is; null: none does. */
  readonly ownerName: Label | null
  /** Fields that stay empty as the rows do not agree. */
  readonly differs: readonly { readonly name: Label; readonly count: number }[]
  /** Asked once for all that are opened. `isCompany`: one of the companies of the project. */
  readonly asks: readonly {
    readonly field: string
    readonly name: Label
    readonly isCompany: boolean
    readonly count: number
    readonly given: string | null
  }[]
  /** Why some cannot be opened. */
  readonly failed: readonly { readonly code: string; readonly count: number }[]
}
export interface OpenView {
  readonly types: readonly OpenTypeView[]
  /** Links that are not opened from here. */
  readonly others: readonly {
    readonly path: string
    readonly count: number
    readonly rows: number
    readonly examples: readonly string[]
  }[]
  /** Everything that is opened has what it needs. */
  readonly isReady: boolean
}
/** All that the page asks before the comparison. */
export interface BeforeView extends OpenView {
  /** Companies the project does not have (company-work.ts). */
  readonly companies: CompaniesView
  /** Cells that name several records (split-work.ts). */
  readonly splits: readonly SplitView[]
}
export interface OpenRowView {
  readonly id: string
  readonly text: string
  readonly under: string
  readonly rows: number
  readonly days: readonly [first: string, last: string] | null
  readonly isTicked: boolean
  readonly isAlike: boolean
  /** Its text may be several numbers: it is only opened when the person says so. */
  readonly isSeveral: boolean
  readonly code: string | null
  readonly said: OpenSaid | null
  readonly similar: readonly { readonly id: string; readonly key: string }[]
  readonly like: readonly { readonly id: string; readonly text: string }[]
  readonly companies: readonly { readonly id: string; readonly text: string }[]
  readonly company: string | null
  /** Its rows are of several companies. */
  readonly asksCompany: boolean
  /** It is opened, and its company is not chosen. */
  readonly isOpen: boolean
}
export type OpenPart = 'all' | 'alike'

interface OpenedKey {
  readonly type: string
  readonly id: string
  readonly key: Readonly<Record<string, string>>
}
type ChunkText = { readonly id: string; readonly text: string }

const { chunk: MOST } = IMPORT_LIMITS
const EXAMPLES = 3
const encoder = new TextEncoder()
const sizeOf = (text: string): number => encoder.encode(text).length + 1
const isAlike = ({ told }: Item): boolean =>
  told !== null && told.similar.length + told.like.length > 0
/** Only ticked by itself. */
const isAskedAlone = (item: Item): boolean => isAlike(item) || item.isSeveral

const ownerOf = ({ values }: OpenedLink): string | null =>
  values.find(({ isOwner }) => isOwner)?.field ?? null

export class OpenWork {
  readonly #links: readonly OpenedLink[]
  readonly #targets: readonly ImportTarget[]
  readonly #newId: () => string
  /** By what the file calls it and what it stands on: what was said of it holds from one comparison to the next. */
  readonly #items = new Map<string, Item>()
  readonly #byId = new Map<string, Item>()
  /** By row and path, what a cell names. */
  #named = new Map<number, ReadonlyMap<string, Item>>()
  /** By row and path, the id the comparison was asked with in place of the text. */
  readonly #applied = new Map<number, ReadonlyMap<string, string>>()
  #others = new Map<string, { readonly texts: Set<string>; rows: number; lastIndex: number }>()
  #types: OpensAnswer['types'] = []
  /** By type and field, what all that are opened get. */
  readonly #fills = new Map<string, string>()
  #queue: readonly Item[] = []
  #sent: readonly string[] = []
  #asked: readonly Item[] = []
  /** Opened by this upload since the file was chosen. */
  readonly #written = new Set<string>()
  /** Opened for nobody: no row that is written needs it. */
  #idle: ReadonlySet<Item> = new Set()

  constructor(
    { open }: ImportEntry,
    targets: readonly ImportTarget[],
    newId = () => crypto.randomUUID(),
  ) {
    this.#links = open?.links ?? []
    this.#targets = targets
    this.#newId = newId
  }

  get written(): number {
    return this.#written.size
  }
  /** One of the list, whether it was opened by now or not. */
  isOwn(id: string): boolean {
    return this.#byId.has(id)
  }
  /** Whether the entry opens anything at all: without it nothing is looked for. */
  get isUsed(): boolean {
    return this.#links.length > 0
  }
  /** The columns or their answers are other ones: nothing that was said is about the same any more. */
  forget(): void {
    this.#items.clear()
    this.#byId.clear()
    this.#named.clear()
    this.#others.clear()
    this.#fills.clear()
    this.restart()
  }
  /** The rows are compared anew, each as the file has it: what an earlier part has opened is found by its number. */
  restart(): void {
    this.#idle = new Set()
    this.#applied.clear()
    this.#queue = []
  }

  // ------------------------------------------------------------------------- what is not there
  /** The cells of the row are other ones now: what they were asked with is no answer to them. */
  release(index: number): void {
    this.#applied.delete(index)
  }
  /** `isNews`: there are some the server was not asked about. */
  collect(rows: Iterable<NamedRow>): { readonly isNews: boolean } {
    for (const item of this.#items.values()) {
      Object.assign(item, { rows: 0, lastIndex: -1, days: null })
      item.seen.clear()
      item.companies.clear()
    }
    this.#named = new Map()
    this.#others = new Map()
    for (const row of rows) this.#collectRow(row)
    return { isNews: this.#live().some(({ told }) => told === null) }
  }
  #target(path: string): ImportTarget | undefined {
    return this.#targets.find((one) => one.path === path)
  }
  #collectRow(row: NamedRow): void {
    const { index, links, texts, settled } = row
    const applied = this.#applied.get(index)
    // There by now, under the id it was given here: its part was written, whether the answer came or not.
    for (const [path, id] of Object.entries(links))
      if (this.#byId.has(id) && applied?.has(path) !== true) this.#written.add(id)
    const isLost = (path: string): boolean =>
      texts.has(path) &&
      !settled.has(path) &&
      (links[path] === undefined || applied?.has(path) === true)
    const lost = [...texts.keys()].filter(isLost)
    const linkOf = (path: string): OpenedLink | undefined =>
      this.#links.find((link) => link.path === linkPath(path))
    if (row.isWaiting === true) return
    // Nothing of the row is written whatever is opened: it opens nothing.
    const isIdle = lost.some((path) => {
      const isNeeded = this.#target(path)?.rule.required === true
      return isNeeded && linkOf(path) === undefined
    })
    if (isIdle) return
    const named = new Map<string, Item>()
    /** The record or the item a path of the row means; '': neither. */
    const refOf = (path: string): string => {
      if (!isLost(path)) return links[path] ?? ''
      return applied?.get(path) ?? itemOf(path)?.id ?? ''
    }
    const itemOf = (path: string): Item | null => {
      const known = named.get(path)
      if (known !== undefined) return known
      const link = linkOf(path)
      if (link === undefined) return null
      const from = link.key.flatMap((part) => (part.from === null ? [] : [part.from]))
      const grounds = from.map(refOf)
      if (grounds.includes('')) return null
      const text = texts.get(path) ?? ''
      const under = from.map((one) => texts.get(one) ?? '').join(' / ')
      const item = this.#item(link, grounds, text, { under, isSeveral: saysSeveral(path, text) })
      named.set(path, item)
      return item
    }
    for (const path of lost) {
      const item = itemOf(path)
      if (item !== null) this.#count(item, row, refOf)
      else if (linkOf(path) === undefined && this.#target(path)?.rule.type === 'link')
        this.#countOther(linkPath(path), texts.get(path) ?? '', index)
    }
    if (named.size > 0) this.#named.set(index, named)
  }
  #item(
    link: OpenedLink,
    grounds: readonly string[],
    text: string,
    how: Pick<Item, 'under' | 'isSeveral'>,
  ): Item {
    const key = JSON.stringify([link.path, grounds, foldKey(text)])
    const known = this.#items.get(key)
    if (known !== undefined) return known
    const item: Item = {
      ...{ id: this.#newId(), link, grounds, text, ...how, told: null, said: null, company: null },
      ...{ rows: 0, lastIndex: -1, firstRow: 0, days: null, seen: new Map(), companies: new Map() },
    }
    this.#items.set(key, item)
    this.#byId.set(item.id, item)
    return item
  }
  #count(item: Item, row: NamedRow, refOf: (path: string) => string): void {
    // Two places of one row may name the same.
    if (item.lastIndex === row.index) return
    item.lastIndex = row.index
    if (item.rows === 0) item.firstRow = row.number
    item.rows += 1
    const { day } = row
    if (day !== null) {
      const [first, last] = item.days ?? [day, day]
      item.days = [day < first ? day : first, day > last ? day : last]
    }
    for (const { field, from, isOwner } of item.link.values) {
      const ref = refOf(from)
      const seen = item.seen.get(field)
      if (seen === undefined) item.seen.set(field, new Set([ref]))
      else seen.add(ref)
      if (isOwner === true && ref !== '') item.companies.set(ref, row.texts.get(from) ?? '')
    }
  }
  #countOther(path: string, text: string, index: number): void {
    const one = this.#others.get(path) ?? { texts: new Set<string>(), rows: 0, lastIndex: -1 }
    one.texts.add(text)
    if (one.lastIndex !== index) one.rows += 1
    one.lastIndex = index
    this.#others.set(path, one)
  }
  #live(): readonly Item[] {
    return [...this.#items.values()].filter(({ rows }) => rows > 0)
  }
  #ofLink(link: OpenedLink): readonly Item[] {
    return this.#live().filter((item) => item.link === link)
  }

  // ------------------------------------------------------------------------- what the server says of them
  /** The text of the next OpensRequest; null: all of them were asked about. */
  nextRequest(most: number): { readonly text: string; readonly rows: number } | null {
    const opens = new Map<string, string>()
    const asked: Item[] = []
    let bytes = 0
    for (const item of this.#live()) {
      if (item.told !== null) continue
      asked.push(item)
      if (opens.has(item.id)) continue
      const more = this.#withGrounds([item])
        .filter(({ id }) => !opens.has(id))
        .map((one): [string, string] => [
          one.id,
          JSON.stringify({ ...this.#keyed(one, false), values: this.#valuesOf(one, false) }),
        ])
      const size = more.reduce((sum, [, text]) => sum + sizeOf(text), 0)
      if (opens.size > 0 && (bytes + size > MOST.bytes / 2 || opens.size + more.length > most)) {
        asked.pop()
        break
      }
      bytes += size
      for (const [id, text] of more) opens.set(id, text)
    }
    if (opens.size === 0) return null
    this.#asked = asked
    return { text: `[${[...opens.values()].join(',')}]`, rows: opens.size }
  }
  told({ types, opens }: OpensAnswer): void {
    this.#types = types
    for (const { id, ...told } of opens) {
      const item = this.#byId.get(id)
      if (item === undefined || item.told !== null) continue
      const { link } = item
      const isNamed = (field: string): boolean =>
        link.asks.some((one) => one.field === field) ||
        link.values.some((one) => one.field === field && one.isOwner === true)
      // What the page cannot ask for it cannot fill in.
      item.told = told.required.every(isNamed) ? told : { ...told, code: told.code ?? 'required' }
    }
    if (this.#asked.some((item) => item.told === null))
      throw new Error('the answer is about other records')
    this.#asked = []
  }
  /** These and whatever they stand on or take a value from that is no record either, each once. */
  #withGrounds(items: readonly Item[]): readonly Item[] {
    const found = new Map<string, Item>()
    const add = (item: Item): void => {
      if (found.has(item.id)) return
      const values = [...item.seen.values()].flatMap((seen) => (seen.size === 1 ? [...seen] : []))
      for (const id of [...item.grounds, ...values]) {
        const other = this.#byId.get(id)
        if (other !== undefined && other.rows > 0) add(other)
      }
      found.set(item.id, item)
    }
    items.forEach(add)
    return [...found.values()]
  }
  /** `isMeant`: with what was said of the others; else as the file has it. */
  #keyed({ id, link, grounds, text }: Item, isMeant: boolean): OpenedKey {
    const on = [...grounds]
    const parts = link.key.map(({ field, from }): [string, string] => {
      if (from === null) return [field, text]
      const ref = on.shift() ?? ''
      return [field, isMeant ? (this.#meant(ref) ?? '') : ref]
    })
    return { type: link.type, id, key: Object.fromEntries(parts) }
  }
  /** What its rows say, and the company the person chose. */
  #ownValues(item: Item, isMeant: boolean): Readonly<Record<string, string>> {
    return Object.fromEntries(
      item.link.values.flatMap(({ field, isOwner }): [string, string][] => {
        const seen = item.seen.get(field)
        const [ref = ''] = seen?.size === 1 ? seen : []
        const said = isOwner === true && ref === '' ? (item.company ?? '') : ref
        const id = isMeant ? (this.#meant(said) ?? '') : said
        return id === '' ? [] : [[field, id]]
      }),
    )
  }
  /** With what is filled in for all of them. */
  #valuesOf(item: Item, isMeant: boolean): Readonly<Record<string, string>> {
    // Whose one of several companies is, is said of it alone.
    const owner = this.#asksCompany(item) ? ownerOf(item.link) : null
    const fills = (item.told?.required ?? []).flatMap((field): [string, string][] => {
      if (field === owner) return []
      const fill = this.#fills.get(`${item.link.type} ${field}`)
      return fill === undefined ? [] : [[field, fill]]
    })
    return { ...Object.fromEntries(fills), ...this.#ownValues(item, isMeant) }
  }

  // ------------------------------------------------------------------------- what the person says of them
  #canOpen({ type }: OpenedLink): boolean {
    return this.#types.find((one) => one.type === type)?.canOpen === true
  }
  #isTicked(item: Item): boolean {
    const { told, said, link } = item
    if (told === null || told.code !== null || !this.#canOpen(link)) return false
    return said === null ? !isAskedAlone(item) : said === 'open'
  }
  /** It is ticked, and so is all it stands on. */
  #isOpened(item: Item): boolean {
    return (
      item.rows > 0 &&
      this.#isTicked(item) &&
      item.grounds.every((id) => {
        const ground = this.#byId.get(id)
        // One that was found by its number is a record by now.
        return ground === undefined || ground.rows === 0 || this.#isOpened(ground)
      })
    )
  }
  /** The id that is written for one of the list or a record; null: it is not opened. */
  #meant(ref: string, depth = 0): string | null {
    const item = this.#byId.get(ref)
    if (item === undefined || item.rows === 0) return ref
    if (item.said === null || typeof item.said === 'string')
      return this.#isOpened(item) ? item.id : null
    return depth > 5 ? null : this.#meant(item.said.same, depth + 1)
  }
  say(id: string, said: OpenSaid): void {
    const item = this.#byId.get(id)
    if (item === undefined) return
    item.said = said
    // The one it is the same as is opened for both; not where that one is a record, or may be one and nobody said so.
    const other = typeof said === 'string' ? undefined : this.#byId.get(said.same)
    if (other === undefined) return
    if (other.said === null && (other.told?.similar.length ?? 0) > 0) return
    // Each the same as the other: what was said last counts.
    if (other.said === null || typeof other.said === 'string' || this.#leadsTo(other, id))
      other.said = 'open'
  }
  #leadsTo(from: Item, id: string): boolean {
    const passed = new Set<string>()
    for (let item: Item | undefined = from; item !== undefined && !passed.has(item.id);) {
      if (item.id === id) return true
      passed.add(item.id)
      const { said }: Item = item
      item = said === null || typeof said === 'string' ? undefined : this.#byId.get(said.same)
    }
    return false
  }
  chooseCompany(id: string, company: string): void {
    const item = this.#byId.get(id)
    if (item !== undefined) item.company = company
  }
  /** All of a link at once, but for those that are only ticked by themselves. */
  tickAll(path: string, isTicked: boolean): void {
    for (const item of this.#live()) {
      if (item.link.path !== path || (item.said !== null && typeof item.said === 'object')) continue
      if (!isAskedAlone(item)) item.said = isTicked ? 'open' : 'leave'
      else if (!isTicked) item.said = null
    }
  }
  /** One value for a field that all that are opened need; '': it is taken back. */
  fill(type: string, field: string, text: string): void {
    const name = `${type} ${field}`
    if (text.trim() === '') this.#fills.delete(name)
    else this.#fills.set(name, text.trim())
  }

  // ------------------------------------------------------------------------- what the page shows
  /** Fields it needs and nothing fills. */
  #lacks(item: Item): readonly string[] {
    const values = this.#valuesOf(item, true)
    return (item.told?.required ?? []).filter((field) => values[field] === undefined)
  }
  /** Its rows are of several companies: the person chooses whose it is. */
  #asksCompany({ link, companies, seen }: Item): boolean {
    return (
      this.#isListed(link) && companies.size > 0 && (seen.get(ownerOf(link) ?? '')?.size ?? 0) > 1
    )
  }
  /** Not where it is a part of a number, of the rows or of something else that is opened. */
  #isListed({ path }: OpenedLink): boolean {
    const isTaken = this.#links.some(({ key, values }) =>
      [...key, ...values].some(({ from }) => from === path),
    )
    return !isTaken && this.#target(path)?.key === undefined
  }
  /** What it stands on is another one: it is looked for there before anything is said of its rows. */
  #isMoved({ grounds }: Item): boolean {
    return grounds.some((id) => {
      const said = this.#byId.get(id)?.said
      return typeof said === 'object' && said !== null && this.#meant(id) !== null
    })
  }
  view(): OpenView {
    const opened = new Set(this.#live().filter((item) => this.#isOpened(item)))
    const lost = new Map<OpenedLink, number>()
    for (const named of this.#named.values()) {
      const left = [...named.values()].filter(
        (item) => this.#meant(item.id) === null && !this.#isMoved(item),
      )
      for (const link of new Set(left.map((item) => item.link)))
        lost.set(link, (lost.get(link) ?? 0) + 1)
    }
    return {
      types: this.#links.flatMap((link) => {
        const items = this.#ofLink(link)
        return items.length === 0
          ? []
          : [{ ...this.#typeView(link, items, opened), lostRows: lost.get(link) ?? 0 }]
      }),
      others: [...this.#others].map(([path, { texts, rows }]) => ({
        ...{ path, rows, count: texts.size, examples: [...texts].slice(0, EXAMPLES) },
      })),
      isReady: [...opened].every((item) => this.#lacks(item).length === 0),
    }
  }
  #typeView(
    link: OpenedLink,
    items: readonly Item[],
    all: ReadonlySet<Item>,
  ): Omit<OpenTypeView, 'lostRows'> {
    const { path, type, label, values, asks } = link
    const said = this.#types.find((one) => one.type === type)
    const canOpen = this.#canOpen(link)
    const plain = items.filter((item) => canOpen && !isAskedAlone(item) && item.told?.code === null)
    const opened = items.filter((item) => all.has(item))
    const needs = (item: Item, field: string): boolean =>
      item.told?.required.includes(field) === true &&
      this.#ownValues(item, true)[field] === undefined
    const failed = Map.groupBy(
      canOpen ? items.flatMap(({ told }) => told?.code ?? []) : [],
      (code) => code,
    )
    const asked = [...values.filter(({ isOwner }) => isOwner), ...asks]
    return {
      ...{ path, type, label, canOpen, count: items.length },
      isListed: this.#isListed(link),
      isInNumber: this.#target(path)?.key !== undefined,
      roles: said?.roles ?? null,
      ownerName: values.find(({ isOwner }) => isOwner)?.label ?? null,
      tickable: plain.length,
      ticked: plain.filter((item) => this.#isTicked(item)).length,
      alike: canOpen ? items.filter(isAlike).length : 0,
      examples: items.slice(0, EXAMPLES).map(({ text }) => text),
      differs: values.flatMap(({ field, label: name, isOwner }) => {
        const count = opened.filter(
          (item) =>
            (item.seen.get(field)?.size ?? 0) > 1 &&
            item.told?.required.includes(field) !== true &&
            !(isOwner === true && this.#asksCompany(item)),
        ).length
        return count === 0 ? [] : [{ name, count }]
      }),
      asks: asked.flatMap(({ field, label: name }) => {
        const isCompany = values.some((one) => one.field === field)
        const count = opened.filter(
          (item) => needs(item, field) && !(isCompany && this.#asksCompany(item)),
        ).length
        const given = this.#fills.get(`${type} ${field}`) ?? null
        return count === 0 ? [] : [{ field, name, isCompany, count, given }]
      }),
      failed: [...failed].map(([code, those]) => ({ code, count: those.length })),
    }
  }
  /** Those of a link, a window of them. */
  list(path: string, part: OpenPart, from: number, count: number): readonly OpenRowView[] {
    return this.#live()
      .filter((item) => item.link.path === path && (part === 'all' || isAlike(item)))
      .slice(from, from + count)
      .map((item): OpenRowView => {
        const { id, text, under, isSeveral, rows, days, told, said, company } = item
        const isAsked = this.#asksCompany(item)
        return {
          ...{ id, text, under, isSeveral, rows, days, said, company },
          isTicked: this.#isTicked(item),
          isAlike: isAlike(item),
          code: told?.code ?? null,
          similar: told?.similar ?? [],
          like: (told?.like ?? []).flatMap((one) => {
            const other = this.#byId.get(one)
            return other === undefined ? [] : [{ id: one, text: other.text }]
          }),
          companies: [...item.companies].map(([one, name]) => ({ id: one, text: name })),
          asksCompany: isAsked,
          isOpen: isAsked && this.#isOpened(item) && this.#lacks(item).length > 0,
        }
      })
  }

  // ------------------------------------------------------------------------- the comparison with them
  /** Rows that are asked about once more, as what they name is opened, is another one, or is not opened any more. */
  apply(): readonly number[] {
    const again: number[] = []
    for (const [index, named] of this.#named) {
      const ids = new Map<string, string>()
      for (const [path, item] of named) {
        const id = this.#meant(item.id)
        if (id !== null) ids.set(path, id)
      }
      const before = this.#applied.get(index) ?? new Map<string, string>()
      // Whatever order they are found in: what stands on another one is found before it or after it.
      if (before.size === ids.size && [...ids].every(([path, id]) => before.get(path) === id))
        continue
      this.#applied.set(index, ids)
      again.push(index)
    }
    return again
  }
  /** What a cell is asked about with, in place of its text. */
  idFor(index: number, path: string): string | undefined {
    return this.#applied.get(index)?.get(path)
  }
  /** `opens` of a CompareRequest, for one of its rows: id -> its text. */
  opensOf(index: number): readonly ChunkText[] {
    const items = [...(this.#applied.get(index)?.values() ?? [])].flatMap(
      (id) => this.#byId.get(id) ?? [],
    )
    const all = new Map<string, Item>()
    const add = (item: Item): void => {
      for (const ref of item.grounds) {
        const ground = this.#byId.get(this.#meant(ref) ?? '')
        if (ground !== undefined && ground.rows > 0) add(ground)
      }
      all.set(item.id, item)
    }
    // One that was written by an earlier part is a record: what stands on it is there as well.
    items.filter(({ rows }) => rows > 0).forEach(add)
    return [...all.values()].map((item) => ({
      id: item.id,
      text: JSON.stringify(this.#keyed(item, true)),
    }))
  }

  // ------------------------------------------------------------------------- the writing
  /**
   * Only what the rows that are written name is opened, and what that stands on or takes a value from. `isNeeded`: the
   * link at this path of the row is written.
   */
  keepUsed(isNeeded: (index: number, path: string) => boolean): void {
    const used = new Set<Item>()
    const add = (ref: string): void => {
      const item = this.#byId.get(this.#meant(ref) ?? '')
      if (item === undefined || item.rows === 0 || used.has(item)) return
      used.add(item)
      for (const id of [...item.grounds, ...Object.values(this.#ownValues(item, true))]) add(id)
    }
    for (const [index, named] of this.#named)
      for (const [path, { id }] of named) if (isNeeded(index, path)) add(id)
    this.#idle = new Set(this.#live().filter((item) => !used.has(item)))
  }
  /** What those that are opened have in their fields: companies among them. */
  values(): readonly string[] {
    return this.#live()
      .filter((item) => this.#isWritten(item))
      .flatMap((item) => Object.values(this.#valuesOf(item, true)))
  }
  /** How many are opened, by link, in the order of the entry. */
  counts(): readonly { readonly label: Label; readonly count: number }[] {
    return this.#links.flatMap((link) => {
      const count = this.#ofLink(link).filter((item) => this.#isWritten(item)).length
      return count === 0 ? [] : [{ label: link.label, count }]
    })
  }
  #isWritten(item: Item): boolean {
    return !this.#idle.has(item) && this.#isOpened(item)
  }
  startWriting(): number {
    const order = this.#types.map(({ type }) => type)
    this.#queue = this.#live()
      .filter((item) => this.#isWritten(item))
      .toSorted((a, b) => order.indexOf(a.link.type) - order.indexOf(b.link.type))
    this.#sent = []
    return this.#queue.length
  }
  /** The rows of the next part, of one type; none: all of them are written. */
  nextRows(most: number): { readonly rows: readonly string[]; readonly isLast: boolean } {
    const [first] = this.#queue
    const rows: string[] = []
    const sent: string[] = []
    let bytes = 0
    for (const item of this.#queue) {
      if (item.link !== first?.link || rows.length >= Math.min(most, MOST.records)) break
      const { type, id, key } = this.#keyed(item, true)
      const isRecord = new Set(
        [...item.link.key, ...item.link.values].flatMap(({ field, from }) =>
          from !== null && this.#target(from)?.rule.type === 'link' ? [field] : [],
        ),
      )
      const values = Object.fromEntries(
        Object.entries({ ...this.#valuesOf(item, true), ...key }).map(([field, value]) => [
          ...[field, isRecord.has(field) ? { id: value } : value],
        ]),
      ) as Record<string, unknown>
      const text = JSON.stringify({ op: 'create', id, type, row: item.firstRow, values })
      bytes += sizeOf(text)
      if (rows.length > 0 && bytes > MOST.bytes / 2) break
      rows.push(text)
      sent.push(id)
    }
    this.#sent = sent
    return { rows, isLast: sent.length === this.#queue.length }
  }
  /** Null: the part was not one of these. */
  chunkWritten({ written, refused }: ChunkResponse):
    | readonly (ChunkResponse['refused'][number] & {
        readonly label: Label
        readonly under: string
        readonly text: string
      })[]
    | null {
    if (this.#sent.length === 0) return null
    for (const { id } of written) this.#written.add(id)
    this.#queue = this.#queue.slice(this.#sent.length)
    this.#sent = []
    return refused.flatMap((one) => {
      const item = this.#byId.get(one.id)
      return item === undefined
        ? []
        : [{ ...one, label: item.link.label, under: item.under, text: item.text }]
    })
  }
}
