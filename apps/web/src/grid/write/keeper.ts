import { FIELD_CODES } from '@qualitek/engine/records'
import { z } from 'zod/mini'
import { WRITES_KEPT } from '../../session/writes-kept.ts'
import { MOST_LINKS } from '../cell-use.ts'
import { READER_CODES } from './cell-rule.ts'
import { typedCells } from './drafts.ts'
import type { Lookup, LookupPart } from './lookup.ts'
import {
  asLeftOpen,
  withoutHolder,
  withoutNames,
  type DraftInfo,
  type Pending,
  type PendingCell,
  type Queue,
} from './pending.ts'
import { WRITE_CODES } from './refusal-text.ts'
import type { WriteView } from './write-state.ts'

// The writes in the storage of the tab (decision 0024, section 4): a page that is loaded again goes on
// with them. Not in localStorage: at a computer that several people use, the next one would have them.
// Names of linked records, people and parties are left out; the text the person typed and ids stay.

export interface Kept {
  readonly queue: Queue
  readonly views: ReadonlyMap<string, WriteView>
  /** Writes that this version of the page cannot read. */
  readonly unreadable: number
}

export interface Keeper {
  /**
   * What this tab had kept. A tab that was duplicated has a copy of what another one is sending: it lets
   * go of the copy and begins with nothing.
   */
  readonly open: () => Promise<Kept>
  /** False: it is only in memory, and a page that is loaded again has lost it. */
  readonly save: (queue: Queue, views: Kept['views']) => boolean
  readonly forget: () => void
  /** Another page may take over what is kept. */
  readonly close: () => void
}

const FORM = 1
/** A page that is just being left gives its lock back a moment later. */
const OWNER_WAIT_MS = 1500

const LOOKED_UP = z.enum(['link', 'party', 'user'])
const place = {
  field: z.string(),
  item: z.optional(z.string()),
  slot: z.optional(z.number()),
  link: z.optional(z.literal(true)),
  many: z.optional(z.literal(true)),
  key: z.optional(z.literal(true)),
  shares: z.optional(z.literal(true)),
  within: z.optional(z.array(z.string())),
}
const spot = z.object({
  ...place,
  gives: z.optional(
    z.array(
      z.object({
        ...{ spot: z.object(place), from: z.string(), open: z.optional(z.array(z.string())) },
        look: z.optional(z.object({ path: z.string(), of: LOOKED_UP })),
      }),
    ),
  ),
})
const given = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.object({ from: z.number(), to: z.number() }),
])
const value = z.nullable(given)
const look = z.object({
  path: z.string(),
  of: LOOKED_UP,
  parts: z
    .array(
      z.object({
        text: z.string(),
        id: z.optional(z.string()),
        shares: z.optional(z.boolean()),
        gives: z.optional(z.record(z.string(), z.object({ value: given }))),
      }),
    )
    .check(z.minLength(1)),
  isChosen: z.optional(z.literal(true)),
})
const PROBLEM_CODES = [...FIELD_CODES, ...READER_CODES, ...WRITE_CODES] as const
const trouble = z.object({
  code: z.enum(PROBLEM_CODES),
  asks: z.optional(z.enum(['cell', 'beside', 'again', 'shares', 'place', 'text'])),
  under: z.optional(z.string()),
  fields: z.optional(
    z.array(
      z.object({
        path: z.string(),
        item: z.optional(z.string()),
        index: z.optional(z.number()),
        code: z.string(),
        left: z.optional(z.array(z.string())),
      }),
    ),
  ),
})
const pending = z.object({
  id: z.string(),
  kind: z.enum(['create', 'update']),
  record: z.string(),
  view: z.string(),
  number: z.optional(z.string()),
  cells: z.array(
    z.object({
      spot,
      text: z.string(),
      heading: z.optional(z.record(z.string(), z.string())),
      row: z.optional(z.object({ spot, text: z.string() })),
      value: z.optional(value),
      look: z.optional(look),
      beside: z.optional(z.record(z.string(), z.string())),
      links: z.optional(z.array(z.object({ link: z.string(), id: z.string() }))),
      isChange: z.optional(z.boolean()),
      drops: z.optional(z.string()),
      edit: z.optional(
        z.object({
          add: z.array(z.string()),
          remove: z.array(z.string()),
          drops: z.optional(z.string()),
        }),
      ),
      bases: z.array(z.string()),
      isCarried: z.optional(z.literal(true)),
      on: z.optional(z.string()),
      isFixed: z.optional(z.literal(true)),
      isPreset: z.optional(z.literal(true)),
    }),
  ),
  version: z.nullable(z.number()),
  near: z.array(z.object({ spot, plain: z.string() })),
  at: z.number(),
  phase: z.enum(['box', 'lookup', 'waiting', 'sent', 'listed', 'draft']),
  request: z.nullable(z.object({ id: z.string(), version: z.number() })),
  clashes: z.number(),
  trouble: z.nullable(trouble),
  isTouched: z.optional(z.literal(true)),
  isOverAsked: z.optional(z.literal(true)),
  draft: z.optional(
    z.object({
      place: z.number(),
      needs: z.array(spot),
      number: z.nullable(spot),
      isAccepted: z.optional(z.literal(true)),
      wasLeft: z.optional(z.literal(true)),
      isOfPage: z.optional(z.literal(true)),
    }),
  ),
  empties: z.optional(z.array(z.object({ ...place, stays: z.optional(z.literal(true)) }))),
})
const view = z.object({
  id: z.string(),
  type: z.string(),
  columns: z.array(z.string()),
  spots: z.array(spot),
})
const kept = z.object({
  form: z.literal(FORM),
  /** Which queue this is: whoever sends it has the lock of this name. */
  owner: z.string(),
  queue: z.array(z.unknown()),
  views: z.array(view),
})

/** Only what may stay at this computer: no names, and nothing that is true of this moment only. */
const forStorage = (one: Pending): object => ({
  ...withoutNames(one),
  // Said of each with several links, also that it is none: without it the number of them would tell (`fromStorage`).
  cells: withoutNames(one).cells.map((cell) =>
    cell.links === undefined ? cell : { ...cell, isChange: cell.isChange === true },
  ),
  ...{ tries: undefined, faults: undefined, notBefore: undefined },
  // A page that is loaded again reads its rows again.
  isRowOlder: undefined,
})

const lookFrom = ({ parts, isChosen, ...name }: z.infer<typeof look>): Lookup => ({
  ...{ ...name, parts: parts.map(partFrom) },
  ...(isChosen === undefined ? {} : { isChosen }),
})
const partFrom = ({
  text,
  id,
  shares,
  gives,
}: z.infer<typeof look>['parts'][number]): LookupPart => ({
  text,
  ...(id === undefined ? {} : { id }),
  ...(shares === undefined ? {} : { shares }),
  ...(gives === undefined ? {} : { gives }),
})

const draftFrom = ({
  isAccepted,
  wasLeft,
  isOfPage,
  ...info
}: NonNullable<z.infer<typeof pending>['draft']>): DraftInfo => ({
  ...info,
  ...(isAccepted === undefined ? {} : { isAccepted }),
  ...(wasLeft === undefined ? {} : { wasLeft }),
  ...(isOfPage === undefined ? {} : { isOfPage }),
})

/** An earlier version of the page may not have said what a place was called: nobody can say that it still is. */
const headingFrom = ({
  spot: { slot },
  heading,
  value: typed,
}: z.infer<typeof pending>['cells'][number]): Pick<PendingCell, 'heading'> => {
  if (heading !== undefined) return { heading }
  return slot === undefined || typed === null ? {} : { heading: {} }
}

/** What was sent and what waits goes on; the cell that was open is listed with its text. */
function fromStorage(raw: unknown): readonly Pending[] | null {
  const read = pending.safeParse(raw)
  if (!read.success) return null
  const { isTouched, trouble: said, cells, draft, empties, number, ...rest } = read.data
  const { isOverAsked, ...one } = rest
  // Only a new row may have nothing in it but what waits beside it.
  if (cells.length === 0 && draft === undefined) return null
  const next = {
    // It was sent, and the page went before the answer.
    ...{ ...one, tries: one.phase === 'sent' ? 1 : 0, faults: 0, notBefore: 0 },
    ...(number === undefined ? {} : { number }),
    // Without it what is typed there stands there already, and would go without a word: it takes back what waits.
    ...(isOverAsked === undefined ? {} : { isOverAsked }),
    ...(draft === undefined ? {} : { draft: draftFrom(draft) }),
    ...(empties === undefined ? {} : { empties }),
    cells: cells.map(({ value: typed, look: name, links, isChange, edit, ...cell }) => ({
      ...{ spot: cell.spot, text: cell.text, bases: cell.bases },
      ...headingFrom({ ...cell, value: typed }),
      ...(cell.row === undefined ? {} : { row: cell.row }),
      ...(cell.beside === undefined ? {} : { beside: cell.beside }),
      ...(cell.isCarried === undefined ? {} : { isCarried: cell.isCarried }),
      ...(cell.on === undefined ? {} : { on: cell.on }),
      ...(cell.isFixed === undefined ? {} : { isFixed: cell.isFixed }),
      ...(cell.isPreset === undefined ? {} : { isPreset: cell.isPreset }),
      ...(typed === undefined ? {} : { value: typed }),
      ...(name === undefined ? {} : { look: lookFrom(name) }),
      ...(links === undefined ? {} : { links }),
      // An earlier version of the page did not say it: with so many links there was no other way to type it.
      ...((isChange ?? (links ?? []).length > MOST_LINKS) ? { isChange: true as const } : {}),
      ...(edit === undefined ? {} : { edit }),
    })),
    trouble: said === null ? null : withoutHolder(said),
  }
  if (one.phase === 'box' && isTouched !== true) return []
  // A cell without a value is never sent: it would be emptied. A name goes on being looked for.
  const isName = one.phase === 'lookup' && cells.length === 1 && cells[0]?.look !== undefined
  const isOpen = one.phase !== 'listed' && !isName && cells.some((cell) => cell.value === undefined)
  return [isOpen ? asLeftOpen(next) : next]
}

export const NOTHING_KEPT: Kept = { queue: [], views: new Map(), unreadable: 0 }

/** Of a store that is over from the beginning: the tab may keep something that another page has now. */
export const KEEPS_NOTHING: Keeper = {
  open: () => Promise.resolve(NOTHING_KEPT),
  save: () => false,
  forget: () => undefined,
  close: () => undefined,
}

/** A browser may refuse any of it, when it is full or when the person has said so. */
function safely<T>(work: () => T): T | null {
  try {
    return work()
  } catch {
    return null
  }
}

/** Without an owner: nobody can say what it is; it is one that cannot be read. */
function keptIn(text: string): Kept & { readonly owner: string | null } {
  const found = kept.safeParse(safely(() => JSON.parse(text) as unknown))
  if (!found.success) return { ...NOTHING_KEPT, unreadable: 1, owner: null }
  const { owner, queue, views: tables } = found.data
  const views = new Map(tables.map((one) => [one.id, one]))
  const read = queue
    .map(fromStorage)
    .map((all) => (all?.every((one) => views.has(one.view)) === true ? all : null))
  return {
    ...{ owner, views, queue: read.flatMap((one) => one ?? []) },
    unreadable: read.filter((one) => one === null).length,
  }
}

/** `navigator.locks`, as far as it is used here. */
export interface TabLocks {
  readonly request: (
    name: string,
    options: { readonly signal: AbortSignal },
    work: () => Promise<void>,
  ) => Promise<unknown>
}

export interface TabParts {
  /** Undefined where the browser gives none. */
  readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined
  /** Undefined where the page is not on a safe address: then nothing is kept, two tabs could send it. */
  readonly locks: TabLocks | undefined
  readonly newId: () => string
}

const nameOf = (person: string, project: string): string => `${WRITES_KEPT}${person}:${project}`

/** The function that gives it back; null: another tab has it. */
function lockOf(locks: TabLocks, name: string): Promise<(() => void) | null> {
  return new Promise((resolve) => {
    const signal = AbortSignal.timeout(OWNER_WAIT_MS)
    locks
      .request(
        name,
        { signal },
        () =>
          new Promise<void>((giveBack) => {
            resolve(giveBack)
          }),
      )
      .catch(() => {
        resolve(null)
      })
  })
}

export function createKeeper(
  { storage, locks, newId }: TabParts,
  person: string,
  project: string,
): Keeper {
  const name = nameOf(person, project)
  let owner: string | null = null
  let isClosed = false
  let giveBack = (): void => undefined

  const forget = (): void => {
    safely(() => storage?.removeItem(name))
  }

  async function own(id: string): Promise<boolean> {
    if (locks === undefined) return false
    const release = await lockOf(locks, `${WRITES_KEPT}${id}`)
    if (release === null) return false
    if (isClosed) release()
    giveBack = release
    owner = id
    return true
  }

  return {
    open: async () => {
      const text = safely(() => storage?.getItem(name) ?? null)
      const { owner: id, ...found } =
        text === null ? { ...NOTHING_KEPT, owner: null } : keptIn(text)
      if (id !== null && (await own(id))) return found
      // Over meanwhile: what is kept now is of the page after it.
      if (!isClosed) forget()
      await own(newId())
      return id === null ? found : NOTHING_KEPT
    },
    save: (queue, views) => {
      if (owner === null || isClosed || storage === undefined) return false
      const used = new Set(queue.map((one) => one.view))
      const left = {
        ...{ form: FORM, owner, queue: queue.map(forStorage) },
        views: [...views.values()].filter(({ id }) => used.has(id)),
      }
      const isSaved = safely(() => {
        if (queue.length === 0) storage.removeItem(name)
        else storage.setItem(name, JSON.stringify(left))
        return true
      })
      // An older copy would be sent again as it was then.
      if (isSaved === null) forget()
      return isSaved === true
    },
    forget,
    close: () => {
      isClosed = true
      giveBack()
    },
  }
}

const namesIn = (storage: Storage, start: string): readonly string[] =>
  Array.from({ length: storage.length }, (_, at) => storage.key(at) ?? '').filter((name) =>
    name.startsWith(start),
  )

/** By project: how many cells of this person are kept in this tab. Of nobody else anything is said. */
export function keptCells(
  storage: Storage | undefined,
  person: string,
): ReadonlyMap<string, number> {
  const start = nameOf(person, '')
  const cellsOf = (text: string): number => {
    const { queue, unreadable } = keptIn(text)
    return queue.reduce((sum, one) => sum + typedCells(queue, one), unreadable)
  }
  const counted = safely(() =>
    storage === undefined
      ? []
      : namesIn(storage, start).map(
          (name) => [name.slice(start.length), cellsOf(storage.getItem(name) ?? '')] as const,
        ),
  )
  return new Map(counted ?? [])
}

/** All that is kept in this tab, of every project and of everybody: the next person at it is another one. */
export function forgetKept(storage: Storage): void {
  for (const name of namesIn(storage, WRITES_KEPT)) storage.removeItem(name)
}
