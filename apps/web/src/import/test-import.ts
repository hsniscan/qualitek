import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { ImportsClient, RunRequest } from '../api/imports-client.ts'
import type { CompareAnswer, ImportRunView } from '../api/imports-schema.ts'
import type { TableColumn, TableOption } from '../api/views-client.ts'
import type { ImportEntry } from './entry.ts'
import type { CellValue, SheetRow } from './read/contract.ts'
import type { OpenWorkbook } from './read/client.ts'
import { createImportSession, type ImportSession, type SessionOptions } from './session.ts'
import { SheetWork, type WorkSetup } from './sheet-work.ts'
import type { RemoteWork } from './work-port.ts'

// A made-up list of trees, a file of them, and a server that keeps them, for the tests of the upload. No program code
// uses it.

const column = (path: string, name: string, more: Partial<TableColumn>): TableColumn => ({
  ...{ path, label: { tr: `${name} tr`, en: name }, name: { tr: `${name} tr`, en: name } },
  ...{ type: 'text', write: { field: path, required: false } },
  ...more,
})
/** A tree is known by its forest and its number. */
export const COLUMNS: readonly TableColumn[] = [
  column('forest', 'Forest', {
    ...{ type: 'link', key: true, keyPlace: 0 },
    write: { field: 'forest', required: true, link: true },
  }),
  column('tree', 'Tree no', {
    ...{ key: true, keyPlace: 1, write: { field: 'tree', required: true, key: true } },
  }),
  column('planted', 'Planted', { type: 'date' }),
  column('height', 'Height', { type: 'number', unit: 'm' }),
  column('shade', 'Shade', { type: 'number', unit: '%' }),
  column('kind', 'Kind', {
    type: 'choice',
    list: 'kinds',
    write: { field: 'kind', required: true },
  }),
  column('keepers[0]', 'Keeper 1', {
    ...{
      type: 'link',
      write: { field: 'keepers', slot: 0, link: true, many: true, required: false },
    },
  }),
  // Whose tree it is.
  column('owner', 'Owner', {
    ...{ type: 'party', write: { field: 'owner', owner: true, required: false } },
  }),
  column('north.report', 'Report no', {
    ...{ name: { tr: 'North, Report no', en: 'North, Report no' } },
    write: { field: 'sides.report', item: 'north', required: false },
  }),
  column('south.report', 'Report no', {
    ...{ name: { tr: 'South, Report no', en: 'South, Report no' } },
    write: { field: 'sides.report', item: 'south', required: false },
  }),
]
export const ENTRY: ImportEntry = {
  ...{ id: 'tree_list', label: { tr: 'Liste', en: 'List' }, mode: 'upsert' },
  ...{ match: ['forest', 'tree'], columns: { 'TREE NUMBER': 'tree', 'MT.': 'height' } },
  ...{ submits: false, isNumbered: false },
}
const option = (id: string, name: string): TableOption => ({
  id,
  label: { tr: name, en: name },
  active: true,
})
export const SETUP: WorkSetup = {
  table: {
    ...{ recordType: 'tree', columns: COLUMNS },
    lists: { kinds: [option('oak', 'Oak'), option('pine', 'Pine')] },
  },
  ...{ entry: ENTRY, context: { locale: 'tr', today: '2026-12-31' } },
}

type Cells = readonly CellValue[]
/** Rows are numbered from 1; `null` in place of one is an empty row, which the reader leaves out. */
export const sheetOf = (rows: readonly (Cells | null)[]): readonly SheetRow[] =>
  rows.flatMap((cells, at) => (cells === null ? [] : [{ number: at + 1, hidden: false, cells }]))

export const bookOf =
  (...sheets: readonly (readonly (Cells | null)[])[]) =>
  (): Promise<OpenWorkbook> =>
    Promise.resolve({
      sheets: sheets.map((_, at) => ({ name: `Sheet ${String(at + 1)}`, hidden: false })),
      read: async (sheet, onRows) => {
        const rows = sheetOf(sheets[sheet] ?? [])
        await onRows(rows)
        return { rowCount: rows.length, merges: [], hiddenColumns: [] }
      },
      close: () => undefined,
    })

export const FILE = new File(['made up'], 'trees.xlsx')

interface Tree {
  readonly id: string
  version: number
  data: Record<string, unknown>
  by: string
}
interface Part {
  readonly text: string
  readonly answer: { readonly ok: true; readonly data: never }
  readonly made: readonly string[]
}
export type Trouble = 'lost' | 'cut' | ErrorCode
const FORESTS: Readonly<Record<string, string>> = { 'f-1': 'forest-1', 'f-2': 'forest-2' }
const KEEPERS: Readonly<Record<string, string>> = { ann: 'keeper-1' }
const OWNERS: Readonly<Record<string, string>> = { 'north co': 'owner-1', 'south co': 'owner-2' }

/** `trouble` is asked before each request; `lost`: it is done and the answer never comes, `cut`: it never arrives. */
export function fakeServer({
  trouble = () => null,
  most = 400,
  several = () => [],
  refuses = () => null,
  company = 'owner-1',
}: {
  trouble?: (what: string, part: number) => Trouble | null
  most?: number
  /** The records a text names, where it names several. */
  several?: (path: string, text: string, row: number) => readonly string[]
  /** What is wrong with a row while it is written. */
  refuses?: (row: number) => { path: string; code: string }[] | null
  /** Whose a tree is where nobody says it; null: a new one has to say it, and of an old one it is not known. */
  company?: string | null
} = {}): FakeServer {
  const trees = new Map<string, Tree>()
  const parts: Part[] = []
  const texts: string[] = []
  const asked: string[] = []
  let run: ImportRunView | null = null
  let opening: RunRequest | null = null
  const fail = (code: ErrorCode): ApiResult<never> => ({
    ok: false,
    error: { code, fields: [], retryAfterSeconds: null },
  })
  const send = <T>(what: string, part: number, act: () => ApiResult<T>): Promise<ApiResult<T>> => {
    asked.push(what)
    const wrong = trouble(what, part)
    if (wrong === 'lost') act()
    if (wrong === 'lost' || wrong === 'cut') return Promise.resolve(fail('network_error'))
    return Promise.resolve(wrong === null ? act() : fail(wrong))
  }
  const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data })
  const idOf = (cell: { ref?: string; value?: unknown } | undefined): string | undefined =>
    cell?.ref === undefined
      ? (cell?.value as string | undefined)
      : [FORESTS, KEEPERS, OWNERS].map((all) => all[cell.ref?.toLowerCase() ?? '']).find(Boolean)
  const numberOf = ({ data }: Pick<Tree, 'data'>): string =>
    `${String(data.forest)} ${String(data.tree).toLowerCase()}`

  function compareRow(row: {
    row: number
    cells: Record<string, { ref?: string; value?: unknown }>
  }): CompareAnswer {
    const links: Record<string, string> = {}
    const lost: Record<string, string> = {}
    const values: Record<string, unknown> = {}
    const many: { path: string; text: string; ids: string[] }[] = []
    for (const [path, cell] of Object.entries(row.cells)) {
      const ids = cell.ref === undefined ? [] : several(path, cell.ref, row.row)
      if (cell.ref !== undefined && ids.length > 0) {
        many.push({ path, text: cell.ref, ids: [...ids] })
        continue
      }
      const id = cell.ref === undefined ? undefined : idOf(cell)
      if (cell.ref === undefined) values[path] = cell.value
      else if (id === undefined) lost[path] = cell.ref
      else values[path] = links[path] = id
    }
    const base = { row: row.row, links, texts: lost, many, kept: [], doubts: [] }
    if (lost.forest !== undefined)
      return { ...base, texts: {}, is: 'refused', code: 'key_text', fields: [] }
    const tree = [...trees.values()].find((one) => numberOf(one) === numberOf({ data: values }))
    if (tree === undefined) {
      const isUnowned = company === null && !row.cells.owner
      const fields = [
        ...(values.kind === undefined ? [{ path: 'kind', code: 'required' }] : []),
        ...(isUnowned ? [{ path: 'owner', code: 'required' }] : []),
      ]
      if (fields.length > 0) return { ...base, is: 'refused', code: 'required', fields }
      return {
        ...base,
        is: 'new',
        party: (values.owner as string | undefined) ?? company,
        similar: [],
      }
    }
    const party = (tree.data.owner as string | undefined) ?? company
    const found = { ...base, id: tree.id, version: tree.version, key: numberOf(tree), party }
    const cells = Object.entries(values).flatMap(([path, value]) => {
      const now = tree.data[path]
      if (path === 'tree' || now === value) return []
      return {
        ...{ path, now: now === undefined ? null : { value: now as never } },
        ...{ next: { value: value as never }, wasEmpty: now === undefined },
        ...{ changedSince: tree.by === 'other', approval: null },
      }
    })
    if (cells.length === 0) return { ...found, is: 'same' }
    return { ...found, is: 'differs', formerKey: null, cells, locked: [] }
  }

  /** `keepers: { set: [{ slot, id }] }` and `sides: { north: { report } }` as paths. */
  const flat = (values: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(values).flatMap(([name, value]): [string, unknown][] => {
        if (value === null || typeof value !== 'object') return [[name, value]]
        if ('id' in value) return [[name, value.id]]
        if ('set' in value)
          return (value.set as { slot: number; id: string }[]).map(({ slot, id }) => [
            `${name}[${String(slot)}]`,
            id,
          ])
        return Object.entries(value).flatMap(([item, inside]) =>
          Object.entries(inside as object).map(([part, one]): [string, unknown] => [
            `${item}.${part}`,
            one,
          ]),
        )
      }),
    )

  function write(part: number, text: string): ApiResult<never> {
    if (run === null) return fail('not_found')
    const before = parts[part - 1]
    if (before !== undefined) return before.text === text ? before.answer : fail('chunk_taken')
    if (run.status !== 'writing') return fail('not_resumable')
    if (part !== parts.length + 1) return fail('chunk_out_of_order')
    const body = JSON.parse(text) as { planned: number; last: boolean; rows: Row[] }
    if (body.rows.length > most) return fail('payload_too_large')
    const written: { id: string; version: number }[] = []
    const refused: { id: string; row: number; code: string; fields: object[] }[] = []
    const made: string[] = []
    for (const { op, id, version, row, values, changes } of body.rows) {
      const tree = trees.get(id)
      const wrong = refuses(row)
      if (wrong !== null) {
        refused.push({ id, row, code: 'validation_failed', fields: wrong })
        continue
      }
      if (op === 'create') {
        trees.set(id, { id, version: 1, data: flat(values ?? {}), by: 'upload' })
        made.push(id)
      } else if (tree === undefined || tree.version !== version) {
        refused.push({ id, row, code: 'version_conflict', fields: [] })
        continue
      } else {
        tree.version += 1
        tree.data = { ...tree.data, ...flat(changes ?? {}) }
        tree.by = 'upload'
      }
      written.push({ id, version: trees.get(id)?.version ?? 0 })
    }
    run = {
      ...run,
      ...{ lastPart: part, nextUndo: part, planned: body.planned },
      status: body.last ? 'done' : 'writing',
      opened: (run.opened ?? 0) + made.length,
      changed: (run.changed ?? 0) + written.length - made.length,
      refused: (run.refused ?? 0) + refused.length,
    }
    const data = {
      ...{ part, replayed: false, written, unchanged: [], refused, kept: [], proposed: 0, run },
    }
    const answer = { ok: true, data: data as never } as const
    parts.push({ text, answer, made })
    return answer
  }

  const client: ImportsClient = {
    openRun: (_, id, request) =>
      send('open', 0, () => {
        if (run !== null && run.id !== id) return fail('run_taken')
        if (opening !== null && JSON.stringify(opening) !== JSON.stringify(request))
          return fail('run_taken')
        opening = request
        run ??= {
          ...{ id, type: request.type, status: 'writing', isStale: false, lastPart: 0 },
          ...{ nextUndo: null, planned: 0, opened: 0, changed: 0, refused: 0, texts: 0 },
          ...{ fileName: request.fileName, fileHash: request.fileHash },
          ...{ canResume: true, canUndo: true },
        }
        return ok(run)
      }),
    run: () => send('run', 0, () => (run === null ? fail('not_found') : ok(run))),
    writeChunk: (_, _id, part, text) => {
      texts.push(text)
      return send('chunk', part, () => write(part, text))
    },
    stopRun: () =>
      send('stop', 0, () => {
        if (run === null) return fail('not_found')
        run = { ...run, status: 'stopped', canResume: false }
        return ok(run)
      }),
    checkUndo: (_, _id, { before }) =>
      send('check', 0, () => {
        const part = before === null ? parts.length : before - 1
        const own = parts[part - 1]?.made ?? []
        const changedSince = own.filter((id) => trees.get(id)?.by === 'other').length
        return ok({ ok: true, next: part > 1 ? part : null, changedSince })
      }),
    undoPart: (_, _id, { part }) =>
      send('undo', part, () => {
        if (run === null) return fail('not_found')
        if (part !== (run.nextUndo ?? 0)) return fail('chunk_out_of_order')
        for (const id of parts[part - 1]?.made ?? [])
          if (trees.get(id)?.by === 'upload') trees.delete(id)
        const nextUndo = part > 1 ? part - 1 : null
        run = { ...run, nextUndo, status: nextUndo === null ? 'undone' : 'undoing' }
        return ok({ part, replayed: false, reverted: 1, skipped: [], partiesLeft: 0, run })
      }),
    compare: (_, _type, text) =>
      send('compare', 0, () => {
        const { rows } = JSON.parse(text) as { rows: Parameters<typeof compareRow>[0][] }
        return rows.length > most ? fail('payload_too_large') : ok({ rows: rows.map(compareRow) })
      }),
  }
  return {
    ...{ client, trees, texts, asked, parts },
    run: () => run,
    plant: (id, data) => {
      trees.set(id, { id, version: 1, data, by: 'before' })
    },
    change: (id, data) => {
      const tree = trees.get(id)
      if (tree === undefined) throw new Error('no such tree')
      Object.assign(tree, {
        version: tree.version + 1,
        by: 'other',
        data: { ...tree.data, ...data },
      })
    },
  }
}
interface Row {
  readonly op: 'create' | 'update'
  readonly id: string
  readonly version?: number
  readonly row: number
  readonly values?: Record<string, unknown>
  readonly changes?: Record<string, unknown>
}
export interface FakeServer {
  readonly client: ImportsClient
  readonly trees: ReadonlyMap<string, Tree>
  /** Of every ChunkRequest, as it was sent. */
  readonly texts: readonly string[]
  readonly asked: readonly string[]
  readonly parts: readonly Part[]
  readonly run: () => ImportRunView | null
  readonly plant: (id: string, data: Record<string, unknown>) => void
  /** Somebody else writes. */
  readonly change: (id: string, data: Record<string, unknown>) => void
}

/** The Worker's side without a Worker. */
export function workHere(open: () => Promise<OpenWorkbook>): RemoteWork {
  const work = new SheetWork(open)
  return new Proxy(work, {
    get: (_, name) => {
      const own = Reflect.get(work, name) as (this: SheetWork, ...args: unknown[]) => unknown
      if (name === 'close') return own.bind(work)
      return (...args: unknown[]) => Promise.resolve().then(() => own.apply(work, args))
    },
  }) as unknown as RemoteWork
}

export const HEADINGS: Cells = ['Forest', 'Tree no', 'Planted', 'Height', 'Kind']
export const trees = (count: number): readonly Cells[] =>
  Array.from({ length: count }, (_, i) => [
    ...['F-1', `T${String(i + 1)}`, { date: '2026-03-01' }, i / 4, 'Oak'],
  ])

export function sessionOf(
  rows: readonly (Cells | null)[],
  server: FakeServer,
  more: Partial<SessionOptions> = {},
): {
  readonly session: ImportSession
  readonly waits: readonly number[]
  readonly toCompared: () => Promise<void>
} {
  const waits: number[] = []
  const session = createImportSession({
    ...{ client: server.client, projectId: 'p', person: 'me', setup: SETUP },
    connect: () => workHere(bookOf(rows)),
    wait: (ms) => {
      waits.push(ms)
      return Promise.resolve()
    },
    ...more,
  })
  /** As far as the comparison, with nothing to answer. */
  const toCompared = async (): Promise<void> => {
    await session.chooseFile(FILE)
    await session.toQuestions()
    await session.compare()
  }
  return { session, waits, toCompared }
}
