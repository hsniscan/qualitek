import type { ApiResult, ErrorCode, PartyKind } from '../api/contract.ts'
import type { ImportsClient, RunRequest } from '../api/imports-client.ts'
import type {
  CompareAnswer,
  ImportRunView,
  OpensAnswer,
  SavedMapping,
} from '../api/imports-schema.ts'
import type { TableColumn, TableOption } from '../api/views-client.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { ImportEntry } from './entry.ts'
import type { CellRange, CellValue, SheetRow } from './read/contract.ts'
import type { OpenWorkbook } from './read/client.ts'
import { createImportSession, type ImportSession, type SessionOptions } from './session.ts'
import type { SheetWork, WorkSetup } from './sheet-work.ts'
import { ThenWork } from './then-work.ts'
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

const name = (en: string): { readonly tr: string; readonly en: string } => ({
  tr: `${en} tr`,
  en,
})
const link = (path: string, called: string, more: Partial<TableColumn> = {}): TableColumn =>
  column(path, called, {
    type: 'link',
    write: { field: path, required: false, link: true },
    ...more,
  })
/**
 * The same list, whose upload opens what a tree names: a region, the forest in it, a grove of the forest, and the keepers.
 * A seed is only linked: it is opened somewhere else.
 */
export const OPENING: WorkSetup = {
  ...SETUP,
  table: {
    ...SETUP.table,
    columns: [
      link('region', 'Region'),
      ...COLUMNS.map((one) => (one.path === 'tree' ? { ...one, keyPlace: 2 } : one)),
      link('grove', 'Grove', { key: true, keyPlace: 1, optional: true }),
      link('seed', 'Seed'),
      column('keepers[1]', 'Keeper 2', {
        ...{
          type: 'link',
          write: { field: 'keepers', slot: 1, link: true, many: true, required: false },
        },
      }),
    ],
  },
  entry: {
    ...ENTRY,
    match: ['forest', 'grove', 'tree'],
    open: {
      day: 'planted',
      links: [
        {
          ...{ path: 'region', type: 'region', label: name('Region') },
          ...{ key: [{ field: 'title', from: null }], values: [], asks: [] },
        },
        {
          ...{ path: 'forest', type: 'forest', label: name('Forest') },
          key: [{ field: 'title', from: null }],
          values: [
            { field: 'region', from: 'region', label: name('Region') },
            { field: 'owner', from: 'owner', label: name('Owner'), isOwner: true },
          ],
          asks: [{ field: 'survey', label: name('Survey') }],
        },
        {
          ...{ path: 'grove', type: 'grove', label: name('Grove'), asks: [] },
          key: [
            { field: 'forest', from: 'forest' },
            { field: 'title', from: null },
          ],
          values: [{ field: 'owner', from: 'owner', label: name('Owner'), isOwner: true }],
        },
        {
          ...{ path: 'keepers', type: 'keeper', label: name('Keeper'), asks: [] },
          key: [{ field: 'title', from: null }],
          values: [{ field: 'firm', from: 'owner', label: name('Firm'), isOwner: true }],
        },
      ],
    },
  },
}

/**
 * The same list, where whose a tree is stands in its number, as of papers each company numbers by itself; what some
 * companies own everybody sees (`shares` of the server).
 */
export const OWNED: WorkSetup = {
  ...SETUP,
  table: {
    ...SETUP.table,
    columns: COLUMNS.map((one) =>
      one.path === 'owner'
        ? {
            ...{ ...one, key: true, keyPlace: 2 },
            write: { field: 'owner', owner: true, shares: true, key: true, required: true },
          }
        : one,
    ),
  },
  entry: { ...ENTRY, match: ['forest', 'tree', 'owner'] },
}
/** A tree has a number of its own, in no forest, and has to be somebody's. */
export const NUMBERED: WorkSetup = {
  ...SETUP,
  table: {
    ...SETUP.table,
    columns: COLUMNS.filter(({ path }) => path !== 'forest').map((one) =>
      one.path === 'owner'
        ? { ...one, write: { field: 'owner', owner: true, required: true } }
        : one,
    ),
  },
  entry: { ...ENTRY, match: ['tree'] },
}

/** A region stands in for the forest: a list that knows no forests is uploaded all the same. */
export const STANDING: WorkSetup = {
  ...OPENING,
  entry: { ...OPENING.entry, standIn: { forest: 'region' } },
}

type Cells = readonly CellValue[]
/** Rows are numbered from 1; `null` in place of one is an empty row, which the reader leaves out. */
export const sheetOf = (rows: readonly (Cells | null)[]): readonly SheetRow[] =>
  rows.flatMap((cells, at) => (cells === null ? [] : [{ number: at + 1, hidden: false, cells }]))

export const bookOf = (
  ...sheets: readonly (readonly (Cells | null)[])[]
): (() => Promise<OpenWorkbook>) => mergedBookOf([], ...sheets)
/** The same with cells that are merged, in every sheet. */
export const mergedBookOf =
  (merges: readonly CellRange[], ...sheets: readonly (readonly (Cells | null)[])[]) =>
  (): Promise<OpenWorkbook> =>
    Promise.resolve({
      sheets: sheets.map((_, at) => ({ name: `Sheet ${String(at + 1)}`, hidden: false })),
      read: async (sheet, onRows) => {
        const rows = sheetOf(sheets[sheet] ?? [])
        await onRows(rows)
        return { rowCount: rows.length, merges, hiddenColumns: [] }
      },
      close: () => undefined,
    })

export const FILE = new File(['made up'], 'trees.xlsx')

interface Tree {
  readonly id: string
  version: number
  data: Record<string, unknown>
  by: string
  /** Numbers it had before. */
  former?: readonly string[]
}
interface Part {
  readonly text: string
  readonly answer: { readonly ok: true; readonly data: never }
  readonly made: readonly string[]
}
export type Trouble = 'lost' | 'cut' | ErrorCode
const FORESTS: Readonly<Record<string, string>> = { 'f-1': 'forest-1', 'f-2': 'forest-2' }
const KEEPERS: Readonly<Record<string, string>> = { ann: 'keeper-1' }
/** What the links of a tree point to. */
const TYPES: Readonly<Record<string, string>> = {
  ...{ region: 'region', forest: 'forest', grove: 'grove', keepers: 'keeper', seed: 'seed' },
}
const NEEDED: Readonly<Record<string, readonly string[]>> = { forest: ['survey'], keeper: ['firm'] }
/** The same number, whoever wrote it. */
const plainly = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\d]/gu, '')
    .replace(/0+(?=\d)/gu, '')
/** What a tree is linked to, other than those every world has. */
interface Thing {
  readonly id: string
  readonly type: string
  readonly on: string | null
  readonly title: string
  readonly data: Record<string, unknown>
}
const OWNERS: Readonly<Record<string, string>> = { 'north co': 'owner-1', 'south co': 'owner-2' }

/** `trouble` is asked before each request; `lost`: it is done and the answer never comes, `cut`: it never arrives. */
export function fakeServer({
  trouble = () => null,
  most = 400,
  several = () => [],
  refuses = () => null,
  company = 'owner-1',
  closed = {},
  codes = {},
  refusesThing = () => null,
  mayRenumber = true,
  tellsSince = true,
  mayOpenCompanies = true,
  partiesLeft = 0,
  isOwnerInKey = false,
  shares = [],
  turns = (answer) => answer,
  tells = () => ({}),
  proposals,
}: {
  /** What else the comparison says of a row, and the answer to a part of its rows. */
  turns?: (answer: CompareAnswer) => CompareAnswer
  tells?: (rows: readonly { readonly row: number }[]) => object
  /** What the upload has asked for, as its undoing tells it. */
  proposals?: { readonly open: number; readonly accepted: number; readonly closed: number }
  /** Whose a tree is is a part of its number (`OWNED`). */
  isOwnerInKey?: boolean
  /** The companies whose trees everybody sees. */
  shares?: readonly string[]
  /** Whether the person may write the parts of the number of a record that is there. */
  mayRenumber?: boolean
  mayOpenCompanies?: boolean
  /** False, as the real one in a new upload: it does not say which cells somebody has changed since. */
  tellsSince?: boolean
  partiesLeft?: number
  trouble?: (what: string, part: number) => Trouble | null
  most?: number
  /** The records a text names, where it names several. */
  several?: (path: string, text: string, row: number) => readonly string[]
  /** What is wrong with a row while it is written. */
  refuses?: (row: number) => { path: string; code: string }[] | null
  /** Whose a tree is where nobody says it; null: a new one has to say it, and of an old one it is not known. */
  company?: string | null
  /** Types the person may not open, with the roles that may. */
  closed?: Readonly<Record<string, OpensAnswer['types'][number]['roles']>>
  /** By type, why none of it could be written though the type may be opened. */
  codes?: Readonly<Record<string, string>>
  /** Why something with the title is not opened, while it is written. */
  refusesThing?: (title: string) => string | null
} = {}): FakeServer {
  const things = new Map<string, Thing>()
  const parties = new Map<string, FakeParty>()
  const opensAsked: OpensAsked[] = []
  const trees = new Map<string, Tree>()
  const parts: Part[] = []
  const texts: string[] = []
  const compares: string[] = []
  const asked: string[] = []
  const kept = new Map<string, SavedMapping>()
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
      : ([FORESTS, KEEPERS, OWNERS]
          .map((all) => all[cell.ref?.toLowerCase() ?? ''])
          .find(Boolean) ??
        [...parties.values()].find(
          ({ name: called, isClosed }) =>
            !isClosed && called.toLowerCase() === cell.ref?.toLowerCase(),
        )?.id)
  const numberOf = ({ data }: Pick<Tree, 'data'>): string =>
    [
      ...[data.forest, ...(data.grove === undefined ? [] : [data.grove]), data.tree],
      ...(isOwnerInKey ? [data.owner ?? ''] : []),
    ]
      .map((part) => String(part).toLowerCase())
      .join(' ')
  const titleOf = (id: unknown, opened: ReadonlyMap<string, string> = new Map()): string => {
    const own = Object.entries(FORESTS).find(([, one]) => one === id)?.[0]
    return (own ?? things.get(String(id))?.title ?? opened.get(String(id)) ?? '').toLowerCase()
  }
  /** As the real one tells it, wherever it tells of a record: one and the same text until somebody changes it. */
  const keyOf = ({ data }: Tree): string =>
    [
      ...[titleOf(data.forest), ...(data.grove === undefined ? [] : [titleOf(data.grove)])],
      String(data.tree),
    ].join(' / ')
  const typeOf = (path: string): string | undefined => TYPES[path.replace(/\[\d\]$/u, '')]
  const thingCalled = (
    type: string,
    title: string,
    on: string | null,
    among: Iterable<Thing>,
  ): string | undefined =>
    [...among].find(
      (one) =>
        one.type === type &&
        one.title.toLowerCase() === title.toLowerCase() &&
        (type !== 'grove' || one.on === on),
    )?.id

  function compareRow(
    row: {
      row: number
      as?: string | null
      cells: Record<string, { ref?: string; value?: unknown }>
    },
    opened: ReadonlyMap<string, string>,
    standIn: Readonly<Record<string, string>>,
  ): CompareAnswer {
    const lent = Object.entries(standIn).flatMap(([holder, by]) => {
      const cell = row.cells[by]
      return cell === undefined || row.cells[holder] !== undefined ? [] : [[holder, cell] as const]
    })
    const links: Record<string, string> = {}
    const lost: Record<string, string> = {}
    const values: Record<string, unknown> = {}
    const many: { path: string; text: string; ids: string[] }[] = []
    // A grove is looked for in the forest of its row.
    const cells = [...Object.entries(row.cells), ...lent].toSorted(
      ([a], [b]) => Number(a === 'grove') - Number(b === 'grove'),
    )
    for (const [path, cell] of cells) {
      const { text } = cell as { readonly text?: string }
      if (text !== undefined) {
        lost[path] = text
        continue
      }
      const type = typeOf(path)
      if ((type !== undefined || path === 'owner') && cell.ref === undefined)
        links[path] = String(cell.value)
      const ids = cell.ref === undefined ? [] : several(path, cell.ref, row.row)
      if (cell.ref !== undefined && ids.length > 0) {
        many.push({ path, text: cell.ref, ids: [...ids] })
        continue
      }
      // On what is only being opened nothing stands yet.
      const isOnOpened = type === 'grove' && opened.has(links.forest ?? '')
      const id =
        cell.ref === undefined
          ? undefined
          : (idOf(cell) ??
            (type === undefined || isOnOpened
              ? undefined
              : thingCalled(type, cell.ref, links.forest ?? null, things.values())))
      if (cell.ref === undefined) values[path] = cell.value
      else if (id === undefined) lost[path] = cell.ref
      else values[path] = links[path] = id
    }
    const base = { row: row.row, links, texts: lost, many, kept: [], doubts: [] }
    const unknown = ['forest', 'grove'].filter((path) => lost[path] !== undefined)
    if (unknown.length > 0) {
      const fields = unknown.map((path) => ({ path, code: 'link_not_found' }))
      return { ...base, texts: {}, is: 'refused', code: 'key_text', fields }
    }
    /** It only has the number of its region where the forest is. */
    const isLent = ({ forest, region }: Record<string, unknown>): boolean =>
      region !== undefined && titleOf(forest, opened) === titleOf(region, opened)
    const number = numberOf({ data: values })
    const former = [...trees.values()].find((one) => one.former?.includes(number))
    const tree =
      typeof row.as === 'string'
        ? trees.get(row.as)
        : ([...trees.values()].find((one) => numberOf(one) === number) ?? former)
    const similar = [...trees.values()].flatMap((one) => {
      const { id, data } = one
      const isBeside = data.region !== undefined && data.region === values.region
      const isSame = plainly(String(data.tree)) === plainly(String(values.tree))
      if (!isBeside || !isSame || !(isLent(values) || isLent(data))) return []
      const stoodIn = data.tree === values.tree && isLent(data)
      return [{ id, key: keyOf(one), why: 'stand_in' as const, stoodIn, canWrite: mayRenumber }]
    })
    if (tree === undefined) {
      const isUnowned = company === null && !row.cells.owner
      const fields = [
        ...(values.kind === undefined ? [{ path: 'kind', code: 'required' }] : []),
        ...(isUnowned ? [{ path: 'owner', code: 'required' }] : []),
      ]
      if (fields.length > 0 && similar.length === 0)
        return { ...base, is: 'refused', code: 'required', fields }
      return {
        ...base,
        is: 'new',
        party: (values.owner as string | undefined) ?? company,
        similar,
      }
    }
    const party = (tree.data.owner as string | undefined) ?? company
    const found = { ...base, id: tree.id, version: tree.version, key: keyOf(tree), party }
    const changed = Object.entries(values).flatMap(([path, value]) => {
      const now = tree.data[path]
      if ((path === 'tree' && row.as == null) || now === value) return []
      if (path === 'forest' && isLent(values)) return []
      return {
        ...{ path, now: now === undefined ? null : { value: now as never } },
        ...{ next: { value: value as never }, wasEmpty: now === undefined },
        ...{ changedSince: tellsSince && tree.by === 'other', approval: null },
      }
    })
    if (changed.length === 0) return { ...found, is: 'same' }
    return { ...found, is: 'differs', formerKey: null, cells: changed, locked: [] }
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
    if (new Set(body.rows.map(({ type }) => type)).size > 1) throw new Error('two types in a part')
    for (const { op, id, type, version, row, values, changes, clears = [] } of body.rows) {
      if (type !== 'tree') {
        const title = String(values?.title)
        const code = things.has(id) ? 'key_taken' : refusesThing(title)
        if (code === null) {
          const data = flat(values ?? {})
          const on = typeof data.forest === 'string' ? data.forest : null
          things.set(id, { id, type, title, data, on })
          made.push(id)
          written.push({ id, version: 1 })
        } else refused.push({ id, row, code, fields: [] })
        continue
      }
      const isLost = Object.entries(flat(values ?? changes ?? {})).some(
        ([path, value]) =>
          typeOf(path) !== undefined &&
          /^[\da-f-]{36}$/u.test(String(value)) &&
          !things.has(String(value)),
      )
      if (isLost) {
        refused.push({ id, row, code: 'validation_failed', fields: [] })
        continue
      }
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
        const before = numberOf(tree)
        tree.version += 1
        tree.data = Object.fromEntries(
          Object.entries({ ...tree.data, ...flat(changes ?? {}) }).filter(
            ([path]) => !clears.includes(path),
          ),
        )
        if (numberOf(tree) !== before) tree.former = [...(tree.former ?? []), before]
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
      ...tells(body.rows),
    }
    const answer = { ok: true, data: data as never } as const
    parts.push({ text, answer, made })
    return answer
  }

  /** Not in `asked`, which is about the rows. */
  const ofMappings = <T>(what: string, act: () => ApiResult<T>): Promise<ApiResult<T>> => {
    const wrong = trouble(what, 0)
    if (wrong === 'lost') act()
    if (wrong === 'lost' || wrong === 'cut') return Promise.resolve(fail('network_error'))
    // As it comes over the network: nothing in it is the page's own.
    return Promise.resolve(wrong === null ? structuredClone(act()) : fail(wrong))
  }
  const client: ImportsClient = {
    mappings: () => ofMappings('mappings', () => ok({ mappings: [...kept.values()].toReversed() })),
    keepMapping: (_, _type, id, { version, name, sheetName, headerHash, document }) =>
      ofMappings('keep', () => {
        const rest = { name, sheetName, headerHash, document }
        const there = kept.get(id)
        const isSame =
          there !== undefined && JSON.stringify(there.document) === JSON.stringify(rest.document)
        if (!isSame && (there?.version ?? null) !== version) return fail('version_conflict')
        const now = { ...rest, id, usedAt: '2026-12-31T09:00:00Z' }
        kept.delete(id)
        kept.set(id, { ...now, version: isSame ? there.version : (version ?? 0) + 1 })
        return ok(kept.get(id) as SavedMapping)
      }),
    openRun: (_, id, request) =>
      send('open', 0, () => {
        if (run !== null && run.id !== id) {
          if (run.status !== 'undone' && run.status !== 'done') return fail('run_taken')
          ;[run, opening] = [null, null]
          parts.length = 0
        }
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
    companies: () =>
      send('companies', 0, () => {
        const open = [...parties.values()].filter(({ isClosed }) => !isClosed)
        const all = Object.entries(OWNERS).map(([called, id]) => ({ id, name: called }))
        const known = all.map((one) => ({ ...one, kind: 'subcontractor' as const }))
        return mayOpenCompanies ? ok({ parties: [...known, ...open] }) : fail('forbidden')
      }),
    openCompany: (_, _run, { id, name: called, kind }) =>
      send('company', 0, () => {
        if (run?.status !== 'writing' || parts.length > 0) return fail('not_resumable')
        const there = [...parties.values()].find((one) => one.name === called)
        if (there !== undefined && !there.isClosed && there.id !== id)
          return fail('party_name_taken')
        // One that was closed keeps the id it had.
        const now = { id: there?.id ?? id, name: called, kind, isClosed: false }
        parties.set(now.id, now)
        return ok({ id: now.id })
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
        return ok({ ok: true, next: part > 1 ? part : null, changedSince, proposals })
      }),
    undoPart: (_, _id, { part }) =>
      send('undo', part, () => {
        if (run === null) return fail('not_found')
        if (part !== (run.nextUndo ?? 0)) return fail('chunk_out_of_order')
        for (const id of parts[part - 1]?.made ?? [])
          if (!things.delete(id) && trees.get(id)?.by === 'upload') trees.delete(id)
        const nextUndo = part > 1 ? part - 1 : null
        run = { ...run, nextUndo, status: nextUndo === null ? 'undone' : 'undoing' }
        if (nextUndo === null && partiesLeft === 0)
          for (const one of parties.values()) one.isClosed = true
        return ok({ part, replayed: false, reverted: 1, skipped: [], partiesLeft, run })
      }),
    compare: (_, _type, text) =>
      send('compare', 0, () => {
        const {
          rows,
          opens,
          standIn = {},
        } = JSON.parse(text) as {
          rows: Parameters<typeof compareRow>[0][]
          opens: { id: string; key: { title: string } }[]
          standIn?: Record<string, string>
        }
        compares.push(text)
        // As the real one: it would hide what stands on it.
        if (opens.some(({ id }) => things.has(id))) throw new Error('it is there already')
        const opened = new Map(opens.map(({ id, key }) => [id, key.title]))
        return rows.length > most
          ? fail('payload_too_large')
          : ok({ rows: rows.map((row) => turns(compareRow(row, opened, standIn))) })
      }),
    opens: (_, _type, text) =>
      send('opens', 0, () => {
        const asked = JSON.parse(text) as OpensAsked
        if (asked.opens.length > most) return fail('payload_too_large')
        opensAsked.push(asked)
        const alike = (
          one: OpensAsked['opens'][number],
          title: string,
          on: string | null,
        ): boolean =>
          plainly(title) === plainly(String(one.key.title)) && on === (one.key.forest ?? null)
        return ok({
          types: ['region', 'forest', 'grove', 'keeper'].map((type) => ({
            type,
            canOpen: !Object.hasOwn(closed, type),
            roles: closed[type] ?? null,
          })),
          opens: asked.opens.map((one) => ({
            id: one.id,
            similar: [...things.values()]
              .filter(({ type, title, on }) => type === one.type && alike(one, title, on))
              .map(({ id, title }) => ({ id, key: title })),
            like: asked.opens
              .filter(
                ({ id, type, key }) =>
                  id !== one.id &&
                  type === one.type &&
                  alike(one, String(key.title), key.forest ?? null),
              )
              .map(({ id }) => id),
            required: (NEEDED[one.type] ?? []).filter((field) => one.values[field] === undefined),
            code: Object.hasOwn(closed, one.type) ? 'no_create' : (codes[one.type] ?? null),
          })),
        })
      }),
  }
  return {
    ...{ parties, client, trees, things, texts, compares, asked, parts, opensAsked, kept },
    resolve: (_, _type, { field, resolve: texts }) => {
      const type = typeOf(field)
      const own = { forest: FORESTS, keeper: KEEPERS }[type ?? '']
      const resolved = texts.map(({ text }) => {
        const ids = several(field, text, 0)
        if (ids.length > 1) return { many: true } as const
        const id = own?.[text.toLowerCase()]
        const thing = id ?? thingCalled(type ?? '', text, null, things.values())
        return thing === undefined ? ({ missing: true } as const) : { id: thing }
      })
      return Promise.resolve(ok({ resolved, stamp: 's' }))
    },
    options: (_, _type, request) =>
      send('options', 0, () => {
        const ids = 'ids' in request ? request.ids : null
        const all = [
          ...Object.entries(OWNERS).map(([called, id]) => ({ id, label: called })),
          ...[...parties.values()].map(({ id, name: label }) => ({ id, label })),
        ]
        const options = all
          .filter(({ id }) => ids === null || ids.includes(id))
          .map((one) => ({ ...one, ...(shares.includes(one.id) ? { shares: true as const } : {}) }))
        return ok({ options, hasMore: false, stamp: 's' })
      }),
    opening: () => opening,
    run: () => run,
    put: (id, type, title, on = null) => {
      things.set(id, { id, type, title, on, data: {} })
    },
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
export interface OpensAsked {
  readonly importId: string
  readonly opens: readonly {
    readonly type: string
    readonly id: string
    readonly key: Readonly<Record<string, string>>
    readonly values: Readonly<Record<string, string>>
  }[]
}
interface Row {
  readonly op: 'create' | 'update'
  readonly id: string
  readonly type: string
  readonly version?: number
  readonly row: number
  readonly values?: Record<string, unknown>
  readonly changes?: Record<string, unknown>
  readonly clears?: readonly string[]
}
export interface FakeParty {
  readonly id: string
  readonly name: string
  readonly kind: PartyKind
  isClosed: boolean
}
export interface FakeServer {
  /** Which record a text names. */
  readonly resolve: RecordsClient['resolve']
  /** The companies, whatever the field. */
  readonly options: RecordsClient['options']
  readonly parties: Map<string, FakeParty>
  readonly client: ImportsClient
  readonly trees: ReadonlyMap<string, Tree>
  readonly things: ReadonlyMap<string, Thing>
  readonly opensAsked: readonly OpensAsked[]
  /** Something a tree may be linked to was there before. */
  readonly put: (id: string, type: string, title: string, on?: string | null) => void
  /** Of every ChunkRequest, as it was sent. */
  readonly texts: readonly string[]
  /** Of every CompareRequest. */
  readonly compares: readonly string[]
  readonly asked: readonly string[]
  readonly parts: readonly Part[]
  /** The mappings, the one used last at the end. */
  readonly kept: Map<string, SavedMapping>
  readonly opening: () => RunRequest | null
  readonly run: () => ImportRunView | null
  readonly plant: (id: string, data: Record<string, unknown>) => void
  /** Somebody else writes. */
  readonly change: (id: string, data: Record<string, unknown>) => void
}

/** The Worker's side without a Worker. */
export function workHere(open: () => Promise<OpenWorkbook>): RemoteWork {
  const work = new ThenWork(open)
  const here = (on: () => SheetWork, more: object): object =>
    new Proxy(more, {
      get: (_, name) => {
        if (name in more) return more[name as keyof typeof more]
        return (...args: unknown[]) =>
          Promise.resolve().then(() => {
            const own = Reflect.get(on(), name) as (this: SheetWork, ...all: unknown[]) => unknown
            return own.apply(on(), args)
          })
      },
    })
  return here(() => work, {
    second: here(() => work.second, { then: undefined }),
    close: () => {
      work.close()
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
    ...{ client: server.client, resolve: server.resolve, setup: SETUP },
    options: server.options,
    openMarks: () => Promise.reject(new Error('not asked here')),
    ...{ projectId: 'p', person: 'me' },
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
    // A file that is known goes there by itself.
    if (session.state().phase === 'compared') return
    await session.toQuestions()
    await session.compare()
  }
  return { session, waits, toCompared }
}
