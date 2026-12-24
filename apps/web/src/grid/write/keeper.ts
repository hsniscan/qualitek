import { FIELD_CODES } from '@qualitek/engine/records'
import { z } from 'zod/mini'
import { READER_CODES } from './cell-rule.ts'
import { asLeftOpen, type Pending, type Queue, type Trouble } from './pending.ts'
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

const PREFIX = 'qualitek:writes:'
const FORM = 1
/** A page that is just being left gives its lock back a moment later. */
const OWNER_WAIT_MS = 1500

const spot = z.object({
  field: z.string(),
  item: z.optional(z.string()),
  slot: z.optional(z.number()),
  link: z.optional(z.literal(true)),
  many: z.optional(z.literal(true)),
  key: z.optional(z.literal(true)),
  shares: z.optional(z.literal(true)),
})
const value = z.nullable(
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.object({ from: z.number(), to: z.number() }),
  ]),
)
const PROBLEM_CODES = [...FIELD_CODES, ...READER_CODES, ...WRITE_CODES, 'left_open'] as const
const trouble = z.object({
  code: z.enum(PROBLEM_CODES),
  asks: z.optional(z.enum(['cell', 'beside', 'again'])),
  fields: z.optional(
    z.array(
      z.object({
        path: z.string(),
        item: z.optional(z.string()),
        index: z.optional(z.number()),
        code: z.string(),
      }),
    ),
  ),
})
const pending = z.object({
  id: z.string(),
  kind: z.enum(['create', 'update']),
  record: z.string(),
  view: z.string(),
  cells: z
    .array(
      z.object({
        spot,
        text: z.string(),
        value: z.optional(value),
        bases: z.array(z.string()),
      }),
    )
    .check(z.minLength(1)),
  version: z.nullable(z.number()),
  near: z.array(z.object({ spot, plain: z.string() })),
  at: z.number(),
  phase: z.enum(['box', 'waiting', 'sent', 'listed']),
  request: z.nullable(z.object({ id: z.string(), version: z.number() })),
  clashes: z.number(),
  trouble: z.nullable(trouble),
  isTouched: z.optional(z.literal(true)),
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
  ...one,
  ...{ tries: undefined, faults: undefined, notBefore: undefined },
  cells: one.cells.map((cell) => ({ ...cell, shown: undefined })),
  trouble: one.trouble === null ? null : { ...one.trouble, holder: undefined },
})

/** What was sent and what waits goes on; the cell that was open is listed with its text. */
function fromStorage(raw: unknown): readonly Pending[] | null {
  const read = pending.safeParse(raw)
  if (!read.success) return null
  const { isTouched, trouble: said, cells, ...one } = read.data
  const next = {
    ...{ ...one, tries: 0, faults: 0, notBefore: 0 },
    cells: cells.map(({ value: typed, ...cell }) =>
      typed === undefined ? cell : { ...cell, value: typed },
    ),
    trouble: said === null ? null : withoutUndefined(said),
  }
  if (one.phase === 'box' && isTouched !== true) return []
  // A cell without a value is never sent: it would be emptied.
  const isOpen = one.phase !== 'listed' && cells.some((cell) => cell.value === undefined)
  return [isOpen ? asLeftOpen(next) : next]
}

const withoutUndefined = ({ code, asks, fields }: z.infer<typeof trouble>): Trouble => ({
  code,
  ...(asks === undefined ? {} : { asks }),
  ...(fields === undefined ? {} : { fields }),
})

export const NOTHING_KEPT: Kept = { queue: [], views: new Map(), unreadable: 0 }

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

const nameOf = (person: string, project: string): string => `${PREFIX}${person}:${project}`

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

  /** A browser may refuse any of it, when it is full or when the person has said so. */
  function safely<T>(work: () => T): T | null {
    try {
      return work()
    } catch {
      return null
    }
  }
  const forget = (): void => {
    safely(() => storage?.removeItem(name))
  }

  function stored(): z.infer<typeof kept> | 'unreadable' | null {
    const text = safely(() => storage?.getItem(name) ?? null)
    if (text === null) return null
    const read = kept.safeParse(safely(() => JSON.parse(text) as unknown))
    return read.success ? read.data : 'unreadable'
  }

  async function own(id: string): Promise<boolean> {
    if (locks === undefined) return false
    const release = await lockOf(locks, `${PREFIX}${id}`)
    if (release === null) return false
    if (isClosed) release()
    giveBack = release
    owner = id
    return true
  }

  return {
    open: async () => {
      const found = stored()
      const isFound = found !== null && found !== 'unreadable'
      if (isFound && (await own(found.owner))) {
        const views = new Map(found.views.map((one) => [one.id, one]))
        const read = found.queue
          .map(fromStorage)
          .map((all) => (all?.every((one) => views.has(one.view)) === true ? all : null))
        return {
          ...{ views, queue: read.flatMap((one) => one ?? []) },
          unreadable: read.filter((one) => one === null).length,
        }
      }
      forget()
      await own(newId())
      return found === 'unreadable' ? { ...NOTHING_KEPT, unreadable: 1 } : NOTHING_KEPT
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

/** All that this person has kept in this tab, of every project. */
export function forgetPerson(storage: Storage, person: string): void {
  const names = Array.from({ length: storage.length }, (_, at) => storage.key(at))
  for (const name of names)
    if (name?.startsWith(`${PREFIX}${person}:`) === true) storage.removeItem(name)
}
