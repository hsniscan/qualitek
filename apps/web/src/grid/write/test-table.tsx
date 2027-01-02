import { act, type ReactElement } from 'react'
import { afterEach } from 'vitest'
import type { ApiError, ApiResult } from '../../api/contract.ts'
import type {
  ReadRecord,
  RecordChange,
  RecordsClient,
  WroteRecord,
} from '../../api/records-client.ts'
import { translator } from '../../messages.ts'
import { createRowTap } from '../../modules/row-tap.ts'
import { fakeRows, tree, TREES } from '../../test/grid-fixtures.ts'
import { openGrid, query, type OpenOptions } from '../test-support.tsx'
import { marksWithout } from '../marks/marks.ts'
import type { CellWrite, GridColumn, GridRow, GridView } from '../types.ts'
import { spotOf, type CellWrites } from './cell-writes.ts'
import { writeKit } from './kit.ts'
import {
  createClock,
  createLocks,
  createStorage,
  NAMELESS,
  newId,
  type TestClock,
} from './test-writes.ts'
import type { WriteView } from './write-state.ts'
import type { WriteClient } from './write-store.ts'
import { createWriteStores, type WriteStores } from './write-stores.ts'

// The table of the trees with somebody who writes in it, and a server that keeps what is written until it
// is told to do something else.

const WRITE: Readonly<Record<string, CellWrite>> = {
  tree_no: { field: 'tree_no', required: true, max: 10, key: true },
  owner: { field: 'owner', required: false, link: true, through: true },
  species: { field: 'species', required: false },
  height: { field: 'height', required: false, decimals: 2, min: 0, max: 200 },
  planted: { field: 'planted', required: false, happened: true },
  note: { field: 'note', required: false },
  last: { field: 'last', required: false },
}
const written = (column: GridColumn): GridColumn => {
  const write = WRITE[column.path]
  return write === undefined ? column : { ...column, write }
}
const extra: readonly GridColumn[] = [
  { path: 'felled', label: { tr: 'Kesildi' }, name: { tr: 'Kesildi' }, type: 'boolean' },
  { path: 'care_day', label: { tr: 'Bakım günü' }, name: { tr: 'Bakım günü' }, type: 'date' },
  { path: 'birds', label: { tr: 'Kuşlar' }, name: { tr: 'Kuşlar' }, type: 'choice', list: 'birds' },
].map((column) => ({
  ...column,
  write: {
    field: column.path,
    required: false,
    ...(column.path === 'birds' ? { many: true } : {}),
  },
}))

export const WOODS: GridView = {
  ...TREES,
  columns: [...TREES.columns.map(written), ...extra],
  lists: {
    ...TREES.lists,
    birds: [
      { id: 'owl', label: { tr: 'Baykuş' } },
      { id: 'jay', label: { tr: 'Alakarga' } },
      { id: 'tit', label: { tr: 'Baştankara' } },
      { id: 'roc', label: { tr: 'Anka' }, active: false },
    ],
  },
}
const FIELDS = [...Object.values(WRITE).map(({ field }) => field), 'felled', 'birds', 'care_day']

type Values = GridRow['values']
type Texts = NonNullable<GridRow['texts']>
interface Undoable {
  readonly n: number
  readonly before: Values
  /** What an upload had left there. */
  readonly textsBefore: Texts
  readonly after: Values
  readonly textsAfter: Texts
}

export interface Sent extends RecordChange {
  readonly record: string
}
/** A record that was opened, as it was asked for. */
export interface Opened {
  readonly id: string
  readonly requestId: string
  readonly values: Readonly<Record<string, unknown>>
}
export interface Woods {
  /** What was asked to be opened, also what was refused. */
  readonly opened: readonly Opened[]
  /** The request that has opened it, of all that asked for it; undefined: none has yet. */
  readonly openedBy: (id: string) => string | undefined
  /** The number of a tree that was opened, for `list` and `insertAbove`. */
  readonly numberOf: (id: string) => number
  /** A window has asked the server to delete the tree, and has said so to the queue. */
  readonly deletedInWindow: (n: number) => void
  readonly writes: CellWrites
  readonly stores: WriteStores
  /** At the server, over the others. */
  readonly insertAbove: (n: number) => void
  /** At the server so many of the first ones have left. */
  readonly removeAbove: (count: number) => void
  readonly sent: readonly Sent[]
  /** The operations that were asked to be undone. */
  readonly undone: readonly string[]
  /** Trees that were deleted by an undoing of theirs, and brought back, in their order. */
  readonly moves: readonly string[]
  readonly clock: TestClock
  /** Somebody else has changed the tree. */
  readonly byOther: (n: number, next: GridRow['values'], texts?: Texts) => void
  /** Another list of the same trees, as with another filter: `at` says which stands where. */
  readonly list: (total: number, at: (row: number) => number) => Promise<void>
  /** What was asked for since is answered. */
  readonly answerRows: () => Promise<void>
  /** Only the question that has waited longest is. */
  readonly answerOne: () => Promise<void>
  /** As `list`, but its rows are still on their way. */
  readonly listLater: (total: number, at: (row: number) => number) => void
  /** What writing takes has arrived; `null`: it could not be loaded. */
  readonly kitComes: (kit?: null) => void
  /** It is made anew, as in another language: for now there is none. */
  readonly kitGoes: () => void
  /**
   * The rights or the definition have changed (modules/use-table.ts): the table is taken away, nothing that was read is
   * kept, and the queue goes on.
   */
  readonly tableGoes: () => void
  /** It is there again, drawn from this; its rows are still on their way. */
  readonly tableComes: (view: GridView) => void
  /** The same list is read again, by nobody's wish. */
  readonly renew: () => Promise<void>
  readonly rowAtServer: (n: number) => GridRow
  /** The rows that stand under the list now. */
  readonly under: () => readonly GridRow[]
  /** Every write is answered so until it is null again; 'hold': not at all. */
  answer: Partial<ApiError> | 'hold' | null
}

export interface KeptTrees {
  readonly trees: Map<number, GridRow>
  /** Of those that were opened, by their ids. */
  readonly numbers: Map<string, number>
}
export const noTrees = (): KeptTrees => ({ trees: new Map(), numbers: new Map() })
/** Nobody writes that often: something is sent again and again. */
const MOST_SENT = 1_000

export interface WoodsOptions extends OpenOptions {
  readonly locale?: 'tr' | 'en'
  /** False: this person deletes no tree, but takes back one of their own. */
  readonly canDelete?: boolean
  /** Rows of which this person may write only these fields. */
  readonly writable?: (n: number) => readonly string[]
  readonly values?: (n: number) => GridRow['values']
  /** What an upload has left in a row. */
  readonly texts?: (n: number) => Texts
  /** What writing takes is still on its way when the table is there. */
  readonly kitLater?: true
  /** How long the first list is by now. */
  readonly length?: () => number
  /** True: no rows can be read. */
  readonly isDown?: () => boolean
  /** Whom texts mean, and what the lists of cells show. */
  readonly names?: Pick<WriteClient, 'resolve' | 'options'> &
    Partial<Pick<WriteClient, 'judgeDoubt' | 'proposals'>>
  /** What a change makes of the values of a row. */
  readonly applied?: (changes: object, before: GridRow['values']) => GridRow['values']
  /** What a rule makes of a record that is opened, by what was asked for and the defaults. */
  readonly ruled?: (values: Opened['values'], said: Opened['values']) => Opened['values']
  /** Undefined: it is written. */
  readonly refuses?: (changes: object, before: GridRow['values']) => Partial<ApiError> | undefined
  /** The same of a record that is opened. */
  readonly refusesNew?: (values: Opened['values'], id: string) => Partial<ApiError> | undefined
  /** The filter of the table, where it leaves one value. */
  readonly given?: Readonly<Record<string, unknown>>
  /** A question of names waits for what is returned. */
  readonly beforeNames?: () => Promise<void>
  /** Told before each answer to an opening: it waits for what is returned. */
  readonly beforeNew?: () => Promise<void>
  /** The tab of another page that was there before. */
  readonly tab?: { readonly storage: Storage; readonly locks: ReturnType<typeof createLocks> }
  /** What the server has by the time of another page. */
  readonly kept?: KeptTrees
  /** Stands around the panel, with what is written in it. */
  readonly aroundWrites?: (panel: ReactElement, writes: CellWrites) => ReactElement
}

let open: Woods | null = null
afterEach(() => {
  const sent = (open?.sent.length ?? 0) + (open?.opened.length ?? 0)
  open?.stores.stop()
  open = null
  if (sent > MOST_SENT) throw new Error('it would be sent for ever')
})

export async function openWoods(options: WoodsOptions = {}): Promise<Woods> {
  const { locale = 'tr', writable, values = () => ({ height: 3 }), panel, total = 1_000 } = options
  const { kitLater = false, view = WOODS, names = NAMELESS, refuses } = options
  const { applied = (changes: object) => changes as GridRow['values'] } = options
  const fields = [
    ...view.columns.flatMap(({ write }) => (write === undefined ? [] : [write.field])),
    ...FIELDS,
  ]
  const CAN = { delete: options.canDelete ?? true, assign: true, writable: fields }
  const { trees: server, numbers } = options.kept ?? noTrees()
  const at = (n: number): GridRow => {
    const texts = options.texts?.(n)
    const kept = server.get(n) ?? {
      ...tree(n, values(n)),
      ...(texts === undefined ? {} : { texts }),
    }
    server.set(n, kept)
    return { ...kept, can: { ...CAN, writable: writable?.(n) ?? CAN.writable } }
  }
  const change = (n: number, next: GridRow['values']): GridRow => {
    const before = at(n)
    const now = {
      ...{ ...before, version: before.version + 1, values: { ...before.values, ...next } },
      // Whoever writes a place, or empties it, takes away what an upload had left there.
      ...marksWithout(before, Object.keys(next)),
    }
    server.set(n, now)
    return now
  }
  /** The server writes them where nothing is said. */
  const presets = Object.fromEntries(
    (view.create?.preset ?? []).map(({ path, value }) => [path, value]),
  )
  const sent: Sent[] = []
  const opened: Opened[] = []
  const openedBy = new Map<string, string>()
  const numberOf = (id: string): number =>
    numbers.get(id) ?? Number(id.startsWith('tree-') ? id.slice('tree-'.length) : NaN)
  const failed = (error: Partial<ApiError>): ApiResult<WroteRecord> => ({
    ok: false,
    error: { code: 'internal_error', fields: [], retryAfterSeconds: null, ...error },
  })
  /** Answered no more: the test would never end, and `afterEach` says why. */
  const isEndless = (): boolean => sent.length + opened.length > MOST_SENT
  const createRecord: RecordsClient['createRecord'] = async (_project, _type, asked) => {
    const { id, requestId } = asked
    const values = asked.values as Opened['values']
    opened.push({ id, requestId, values })
    if (isEndless()) return new Promise(() => undefined)
    await options.beforeNew?.()
    if (woods.answer === 'hold') return new Promise(() => undefined)
    if (woods.answer !== null) return failed(woods.answer)
    // The same request once more has the same answer.
    const refused = numbers.has(id) ? undefined : options.refusesNew?.(values, id)
    if (refused !== undefined) return failed(refused)
    if (!numbers.has(id)) {
      const n = 100_000 + numbers.size
      numbers.set(id, n)
      openedBy.set(id, requestId)
      const all = { ...presets, ...values }
      const given = options.ruled?.(all, values) ?? all
      const own = { ...tree(n, applied(given, {})), id, key: String(values['tree_no']) }
      server.set(n, own)
      whole.set(requestId, { n, is: 'there' })
    }
    return {
      ok: true,
      data: { operationId: requestId, record: at(numberOf(id)), warnings: [] },
    } as unknown as ApiResult<WroteRecord>
  }
  const updateRecord: RecordsClient['updateRecord'] = (_project, _type, record, asked) => {
    sent.push({ ...asked, record })
    const n = numberOf(record)
    if (Number.isNaN(n)) return Promise.resolve(failed({ code: 'not_found' }))
    if (isBinned(record)) return Promise.resolve(failed({ code: 'record_deleted' }))
    const { answer } = woods
    if (answer === 'hold' || isEndless()) return new Promise(() => undefined)
    if (answer !== null)
      return Promise.resolve({
        ok: false,
        error: { code: 'internal_error', fields: [], retryAfterSeconds: null, ...answer },
      } as ApiResult<WroteRecord>)
    if (at(n).version !== asked.version)
      return Promise.resolve({
        ok: false,
        error: {
          ...{ code: 'version_conflict', fields: [], retryAfterSeconds: null },
          recordRefusal: { now: at(n) },
        },
      } as unknown as ApiResult<WroteRecord>)
    const refused = refuses?.(asked.changes, at(n).values)
    if (refused !== undefined)
      return Promise.resolve({
        ok: false,
        error: { code: 'validation_failed', fields: [], retryAfterSeconds: null, ...refused },
      } as ApiResult<WroteRecord>)
    const { values: before, texts } = at(n)
    const record_ = change(n, applied(asked.changes, before))
    return Promise.resolve({
      ok: true,
      data: { operationId: operationOf(n, before, texts ?? {}), record: record_, warnings: [] },
    } as unknown as ApiResult<WroteRecord>)
  }
  /** What was changed, for it to be undone: the values of the tree before and after. */
  const operations = new Map<string, Undoable>()
  const operationOf = (n: number, before: Values, textsBefore: Texts): string => {
    const id = `op-${String(operations.size + 1)}`
    const { values: after, texts: textsAfter = {} } = at(n)
    operations.set(id, { n, before, textsBefore, after, textsAfter })
    return id
  }
  const undone: string[] = []
  /** Of a tree itself: it was opened, brought back or deleted by it. */
  const whole = new Map<string, { readonly n: number; readonly is: 'there' | 'deleted' }>()
  const moves: string[] = []
  const isBinned = (id: string): boolean =>
    moves.findLast((move) => move.startsWith(`${id} `)) === `${id} deleted`
  const moved = (n: number, before: 'there' | 'deleted', request: string): void => {
    const is = before === 'there' ? 'deleted' : 'there'
    change(n, {})
    moves.push(`${at(n).id} ${is}`)
    whole.set(request, { n, is })
  }
  const revertOperation: RecordsClient['revertOperation'] = (_project, operation, asked) => {
    undone.push(operation)
    const { answer } = woods
    if (answer === 'hold' || isEndless()) return new Promise(() => undefined)
    if (answer !== null) return Promise.resolve(failed(answer) as ApiResult<never>)
    const own = whole.get(operation)
    if (own !== undefined) {
      const { n, is } = own
      if (is === 'deleted' && options.canDelete === false)
        return Promise.resolve(failed({ code: 'forbidden' }) as ApiResult<never>)
      if (!whole.has(asked.requestId)) moved(n, is, asked.requestId)
      const record = (is === 'there' ? null : at(n)) as unknown as ReadRecord
      const { requestId: operationId } = asked
      return Promise.resolve({ ok: true, data: { operationId, reverted: 1, skipped: [], record } })
    }
    const one = operations.get(operation)
    if (one === undefined) return Promise.resolve(failed({ code: 'not_found' }) as ApiResult<never>)
    const { n, before, after, textsBefore, textsAfter } = one
    const { values: now, texts: textsNow = {} } = at(n)
    // A place is as it was with its value and with the text an upload had left there.
    const stands = (values: Values, texts: Texts, name: string): string =>
      JSON.stringify([values[name] ?? null, texts[name] ?? null])
    const changed = Object.keys({ ...after, ...textsBefore }).filter(
      (name) => stands(after, textsAfter, name) !== stands(before, textsBefore, name),
    )
    const going = changed.filter(
      (name) => stands(now, textsNow, name) === stands(after, textsAfter, name),
    )
    const old = Object.fromEntries(going.map((name) => [name, before[name] ?? null]))
    if (going.length > 0) change(n, old)
    const back = Object.entries(textsBefore).filter(([path]) => going.includes(path))
    if (back.length > 0)
      server.set(n, { ...at(n), texts: { ...at(n).texts, ...Object.fromEntries(back) } })
    const fields = changed.filter((name) => !going.includes(name)).map((path) => ({ path }))
    const { id } = at(n)
    return Promise.resolve({
      ok: true,
      data: {
        operationId: going.length === 0 ? null : operationOf(n, now, textsNow),
        reverted: going.length === 0 ? 0 : 1,
        skipped:
          fields.length === 0
            ? []
            : [{ type: 'tree', id, key: null, code: 'changed', whole: false, fields }],
        record: (asked.record === undefined ? null : at(n)) as unknown as ReadRecord,
      },
    })
  }
  const clock = createClock()
  const page = Object.assign(new EventTarget(), {
    document: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
  })
  const stores = createWriteStores({
    ...{ clock, person: 'person-1', page: page as never, channel: undefined },
    client: { ...NAMELESS, ...names, updateRecord, createRecord, revertOperation },
    tab: { ...(options.tab ?? { storage: createStorage(), locks: createLocks() }), newId },
  })
  const viewOf = ({ id, columns }: GridView): WriteView => ({
    ...{ id, type: 'tree', columns: columns.map(({ path }) => path) },
    spots: columns.flatMap((column) => spotOf(column) ?? []),
  })
  const written = viewOf(view)
  const writesOf = (drawn: GridView, own: WriteView): CellWrites =>
    writeKit.createCellWrites({
      ...{ columns: drawn.columns, store: stores.of('project-1'), parts: writeKit.parts },
      ...{ newId, create: drawn.create },
      context: { t: translator(locale), locale, lists: drawn.lists },
      view: own,
      today: () => '2026-12-24',
      ask: async (asked) => {
        const result = await names.options('project-1', 'tree', asked)
        return result.ok ? result.data : null
      },
    })
  let writes = writesOf(view, written)
  let isKitThere = !kitLater
  let under: readonly GridRow[] = []
  const rowTap = createRowTap()
  const tap = {
    ...rowTap,
    newRows: (since: number): readonly GridRow[] => {
      under = rowTap.newRows?.(since) ?? []
      return under
    },
  }
  tap.attach(writes)
  /** Which tree stands in a row; a tree may be planted above the others. */
  let order = (row: number): number => row
  let rows = fakeRows({
    total,
    at: (row) => at(order(row)),
    length: () => options.length?.() ?? total,
    ...(options.count === undefined ? {} : { count: options.count }),
    isDown: () => options.isDown?.() === true,
  })
  let source = { ...rows, writes: tap }
  const woods: Woods = {
    ...{ stores, sent, undone, moves, clock, opened, numberOf },
    openedBy: (id) => openedBy.get(id),
    get writes() {
      return writes
    },
    insertAbove: (n) => {
      const before = order
      order = (row) => (row === 0 ? n : before(row - 1))
    },
    removeAbove: (count) => {
      const before = order
      order = (row) => before(row + count)
    },
    kitComes: (kit) => {
      isKitThere = kit !== null
      grid.show(source, { writes: kit === null ? undefined : writes, isWriteComing: false })
    },
    kitGoes: () => {
      isKitThere = false
      grid.show(source, { writes: undefined, isWriteComing: true })
    },
    tableGoes: () => {
      act(() => {
        stores.of('project-1').forgetRead()
        writes.leave()
        tap.attach(null)
      })
      grid.hide()
    },
    tableComes: (next) => {
      writes = writesOf(next, viewOf(next))
      tap.attach(writes)
      rows = fakeRows({ total, at: (row) => at(order(row)) })
      source = { ...rows, writes: tap }
      const own = isKitThere ? writes : undefined
      grid.show(source, { view: next, writes: own, isWriteComing: !isKitThere })
    },
    listLater: (length, next) => {
      order = next
      rows = fakeRows({ total: length, at: (row) => at(next(row)) })
      source = { ...rows, writes: tap }
      grid.show(source)
    },
    list: async (length, next) => {
      woods.listLater(length, next)
      await act(() => rows.answer())
    },
    deletedInWindow: (n) => {
      const [store, operation] = [stores.of('project-1'), newId()]
      const asked = store.turn()
      moved(n, 'there', operation)
      act(() => {
        store.removed({ view: written, record: at(n).id, operation }, asked)
      })
    },
    answerRows: () => act(() => rows.answer()),
    answerOne: () => act(() => rows.answerOne()),
    renew: async () => {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await act(() => rows.answer())
    },
    byOther: (n, next, texts) => {
      const now = change(n, next)
      if (texts !== undefined) server.set(n, { ...now, texts })
    },
    rowAtServer: at,
    under: () => under,
    answer: null,
  }
  open = woods
  const { aroundWrites } = options
  const grid = await openGrid({
    ...options,
    ...(aroundWrites === undefined ? {} : { around: (own) => aroundWrites(own, writes) }),
    // Every column is drawn, so that each can be found by its heading.
    ...{ view, total, at, room: { width: 4_000 } },
    panel: {
      ...(view.create === undefined
        ? {}
        : { newRow: { name: 'Ağaç', given: options.given ?? {} } }),
      ...(kitLater ? { isWriteComing: true } : { writes }),
      ...panel,
    },
  })
  grid.show(source)
  await act(() => rows.answer())
  return woods
}

/** What was sent has been answered. */
export const settle = (): Promise<void> =>
  act(async () => {
    for (let i = 0; i < 60; i += 1) await Promise.resolve()
  })

/** The box of the open cell; null: none is open. */
export const box = (): HTMLInputElement | HTMLTextAreaElement | null =>
  document.querySelector<HTMLInputElement | HTMLTextAreaElement>('.cell-box')

/** The text in the open box becomes this one, as when it is typed or pasted. */
export function typeInto(text: string): void {
  const element = box()
  if (element === null) throw new Error('no cell is open')
  const kind = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the element
  const set = Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set
  act(() => {
    set?.call(element, text)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** Which record and column somebody stands on, open or not. */
export function standsAt(): string {
  const cell = document.activeElement?.closest('[role="gridcell"]') ?? null
  const name = document.querySelector(
    `[role="columnheader"][aria-colindex="${cell?.getAttribute('aria-colindex') ?? ''}"]`,
  )
  const row = cell?.closest('[data-row]')?.querySelector('[data-column="2"]')
  return `${row?.textContent ?? '?'} · ${name?.getAttribute('aria-label') ?? '?'}`
}
/** Its place among those that are drawn: a folded group shows fewer. */
export const placeOf = (name: string): number => {
  const all = [...query('[role="grid"]').querySelectorAll('[role="columnheader"]')]
  const found = all.find((one) => one.getAttribute('aria-label') === name)
  if (found === undefined) throw new Error(`no column ${name}`)
  return Number(found.getAttribute('aria-colindex')) - 1
}
