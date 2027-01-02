import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { ImportsClient } from '../api/imports-client.ts'
import type { CompareAnswer, ImportRunView, SavedMapping } from '../api/imports-schema.ts'
import type { TableColumn } from '../api/views-client.ts'
import type { CellValue } from './read/contract.ts'
import type { WorkSetup } from './sheet-work.ts'
import { createImportSession, type ImportSession, type SessionOptions } from './session.ts'
import { bookOf, FILE, NUMBERED, workHere } from './test-import.ts'

// A made-up list of trees in which a row also names a permit for its tree, and a server that keeps both, for the tests
// of a file whose rows are read twice. No program code uses it.

const column = (path: string, name: string, more: Partial<TableColumn> = {}): TableColumn => ({
  ...{ path, label: { tr: `${name} tr`, en: name }, name: { tr: `${name} tr`, en: name } },
  ...{ type: 'text', write: { field: path, required: false } },
  ...more,
})
export const THEN: NonNullable<WorkSetup['then']> = {
  ...{ label: { tr: 'İzin', en: 'Permit' }, type: 'permit', canCreate: true, closed: [] },
  entry: {
    ...{ id: 'permit_list', label: { tr: 'İzinler', en: 'Permits' }, mode: 'upsert' },
    ...{ match: ['permit'], columns: { 'PAPER NO': 'permit' }, submits: false, isNumbered: false },
  },
  link: column('of', 'Tree', {
    ...{ type: 'link', write: { field: 'of', required: true, link: true } },
  }),
  columns: [
    column('permit', 'Permit no', {
      ...{ key: true, keyPlace: 0, write: { field: 'permit', required: true, key: true } },
    }),
    column('until', 'Valid until', {
      ...{ type: 'date', write: { field: 'until', required: true } },
    }),
    column('way', 'Way', { type: 'choice', list: 'ways' }),
  ],
}
export const TWICE: WorkSetup = {
  ...NUMBERED,
  table: {
    ...NUMBERED.table,
    lists: {
      ...NUMBERED.table.lists,
      ways: [{ id: 'saw', label: { tr: 'Saw', en: 'Saw' }, active: true }],
    },
  },
  then: THEN,
}

interface Thing {
  readonly id: string
  readonly type: string
  version: number
  data: Record<string, unknown>
  former: string[]
}
interface Run {
  view: ImportRunView
  readonly parts: { readonly text: string; readonly answer: ApiResult<never> }[]
  /** By part: what was there before it; null: nothing. */
  readonly before: Map<string, Thing | null>[]
}
type Cell = { readonly ref?: string; readonly value?: unknown; readonly text?: string }
const OWNERS: Readonly<Record<string, string>> = { north: 'owner-1', south: 'owner-2' }
const KEYS: Readonly<Record<string, string>> = { tree: 'tree', permit: 'permit' }
const plain = (value: unknown): string => String(value).trim().toLowerCase()

export interface TwoServer {
  readonly client: ImportsClient
  readonly all: Map<string, Thing>
  readonly plant: (type: string, id: string, data: object, former?: string[]) => void
  /** By number, what a permit is linked to: the number of the tree. */
  readonly links: () => Readonly<Record<string, string>>
  readonly runs: Map<string, Run>
  readonly compares: { readonly type: string; readonly rows: number; readonly text: string }[]
  readonly sent: { readonly type: string; readonly text: string }[]
  /** The types of the parts that were undone, in their order. */
  readonly undone: string[]
}
/** `lost`: it is done and the answer never comes. */
export function twoServer({
  trouble = () => null,
  isOwnerLocked = false,
  tellsWho = true,
  refuses = () => false,
}: {
  trouble?: (what: string, type: string, part: number) => 'lost' | ErrorCode | null
  /** The person sees whose a tree is and may not change it. */
  isOwnerLocked?: boolean
  /** False: neither whose a tree is today nor that its number is another one is said. */
  tellsWho?: boolean
  refuses?: (type: string, row: number) => boolean
} = {}): TwoServer {
  const all = new Map<string, Thing>()
  const runs = new Map<string, Run>()
  const compares: { type: string; rows: number; text: string }[] = []
  const sent: { type: string; text: string }[] = []
  const undone: string[] = []
  const kept = new Map<string, SavedMapping>()
  const fail = (code: ErrorCode): ApiResult<never> => ({
    ok: false,
    error: { code, fields: [], retryAfterSeconds: null },
  })
  const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data })
  const send = <T>(
    [what, type, part]: readonly [string, string, number],
    act: () => ApiResult<T>,
  ): Promise<ApiResult<T>> => {
    const wrong = trouble(what, type, part)
    if (wrong === 'lost') act()
    if (wrong === 'lost') return Promise.resolve(fail('network_error'))
    return Promise.resolve(wrong === null ? act() : fail(wrong))
  }

  function compareRow(
    type: string,
    row: { readonly row: number; readonly cells: Readonly<Record<string, Cell>> },
    opened: ReadonlySet<string>,
  ): CompareAnswer {
    const [links, texts, values]: [Record<string, string>, Record<string, string>, Cell & object] =
      [{}, {}, {}]
    const own = values as Record<string, unknown>
    const many: { path: string; text: string; ids: string[] }[] = []
    for (const [path, cell] of Object.entries(row.cells)) {
      if (cell.text !== undefined) texts[path] = cell.text
      else if (cell.ref === undefined) {
        own[path] = cell.value
        if (path === 'owner' || path === 'of') links[path] = String(cell.value)
      } else if (plain(cell.ref) === 'both')
        many.push({ path, text: cell.ref, ids: ['owner-1', 'owner-2'] })
      else {
        const id = OWNERS[plain(cell.ref)]
        if (id === undefined) texts[path] = cell.ref
        else own[path] = links[path] = id
      }
    }
    const base = { row: row.row, links, texts, many, kept: [], doubts: [] }
    const { of } = links
    if (of !== undefined && !opened.has(of) && !all.has(of)) throw new Error('linked to nothing')
    const key = KEYS[type] ?? ''
    const same = [...all.values()].filter((one) => one.type === type)
    const now = same.find(({ data }) => plain(data[key]) === plain(own[key]))
    const thing = now ?? same.find(({ former }) => former.includes(plain(own[key])))
    if (thing === undefined) {
      const needed = type === 'tree' ? ['owner'] : ['until']
      const fields = needed
        .filter((path) => own[path] === undefined && !many.some((one) => one.path === path))
        .map((path) => ({ path, code: 'required' }))
      if (fields.length > 0) return { ...base, is: 'refused', code: 'required', fields }
      return { ...base, is: 'new', party: links.owner ?? null, similar: [] }
    }
    const party = !tellsWho ? null : type === 'tree' ? thing.data.owner : 'owner-1'
    const found = { ...base, id: thing.id, version: thing.version, key: '', party }
    const changed = Object.entries(own).filter(([path, value]) =>
      path === key && (now !== undefined || !tellsWho) ? false : thing.data[path] !== value,
    )
    const locked = changed.flatMap(([path]) => (path === 'owner' && isOwnerLocked ? [path] : []))
    const cells = changed
      .filter(([path]) => !locked.includes(path))
      .map(([path, value]) => ({
        ...{ path, now: thing.data[path] === undefined ? null : { value: thing.data[path] } },
        ...{ next: { value }, wasEmpty: thing.data[path] === undefined },
        ...{ changedSince: false, approval: null },
      }))
    const formerKey = now === undefined ? plain(own[key]) : null
    if (cells.length + locked.length + many.length === 0 && formerKey === null)
      return { ...found, is: 'same' } as CompareAnswer
    return { ...found, is: 'differs', formerKey, cells, locked } as CompareAnswer
  }

  function write(run: Run, part: number, text: string): ApiResult<never> {
    const { type } = run.view
    const before = run.parts[part - 1]
    if (before !== undefined) return before.text === text ? before.answer : fail('chunk_taken')
    if (run.view.status !== 'writing') return fail('not_resumable')
    const body = JSON.parse(text) as {
      last: boolean
      rows: {
        op: string
        id: string
        row: number
        version?: number
        values?: object
        changes?: object
      }[]
    }
    const written: { id: string; version: number }[] = []
    const refused: { id: string; row: number; code: string; fields: [] }[] = []
    let made = 0
    const was = new Map<string, Thing | null>()
    for (const { op, id, row, version, values, changes } of body.rows) {
      const data = Object.fromEntries(
        Object.entries((values ?? changes ?? {}) as Record<string, unknown>).map(([path, one]) => [
          path,
          typeof one === 'object' && one !== null && 'id' in one ? one.id : one,
        ]),
      )
      const there = all.get(id)
      const isGone = typeof data.of === 'string' && !all.has(data.of)
      if (refuses(type, row) || isGone || (op === 'update' && there?.version !== version)) {
        refused.push({ id, row, code: 'version_conflict', fields: [] })
        continue
      }
      was.set(id, there === undefined ? null : structuredClone(there))
      if (op === 'create') {
        if (there !== undefined) return fail('id_taken')
        all.set(id, { id, type, version: 1, data, former: [] })
        made += 1
      } else if (there !== undefined) {
        const key = KEYS[type] ?? ''
        if (data[key] !== undefined) there.former.push(plain(there.data[key]))
        there.data = { ...there.data, ...data }
        there.version += 1
      }
      written.push({ id, version: all.get(id)?.version ?? 0 })
    }
    run.view = {
      ...run.view,
      ...{ lastPart: part, nextUndo: part, status: body.last ? 'done' : 'writing' },
      opened: (run.view.opened ?? 0) + made,
      changed: (run.view.changed ?? 0) + written.length - made,
    }
    const data = { part, replayed: false, written, unchanged: [], refused, kept: [], proposed: 0 }
    const answer = ok({ ...data, run: run.view }) as ApiResult<never>
    run.parts.push({ text, answer })
    run.before.push(was)
    return answer
  }
  const none = (): never => {
    throw new Error('not asked here')
  }
  const client: ImportsClient = {
    mappings: (_, type) => {
      const own = [...kept].flatMap(([name, one]) => (name.startsWith(`${type} `) ? [one] : []))
      return Promise.resolve(ok({ mappings: structuredClone(own) }))
    },
    keepMapping: (_, type, id, { name, sheetName, headerHash, document }) => {
      const version = (kept.get(`${type} ${id}`)?.version ?? 0) + 1
      const now = { id, name, sheetName, headerHash, document, usedAt: '2026-12-31', version }
      kept.set(`${type} ${id}`, now)
      return Promise.resolve(ok(now))
    },
    openRun: (_, id, { type, fileName, fileHash }) =>
      send(['open', type, 0], () => {
        const run = runs.get(id) ?? {
          view: {
            ...{ id, type, status: 'writing', isStale: false, lastPart: 0, nextUndo: null },
            ...{ planned: 0, opened: 0, changed: 0, refused: 0, texts: 0, fileName, fileHash },
            ...{ canResume: true, canUndo: true },
          },
          parts: [],
          before: [],
        }
        runs.set(id, run)
        return ok(run.view)
      }),
    run: (_, id) => Promise.resolve(ok((runs.get(id) as Run).view)),
    writeChunk: (_, id, part, text) => {
      const run = runs.get(id) as Run
      sent.push({ type: run.view.type, text })
      return send(['chunk', run.view.type, part], () => write(run, part, text))
    },
    stopRun: (_, id) => {
      const run = runs.get(id) as Run
      run.view = { ...run.view, status: 'stopped', canResume: false }
      return Promise.resolve(ok(run.view))
    },
    compare: (_, type, text) =>
      send(['compare', type, 0], () => {
        const { rows, opens } = JSON.parse(text) as {
          rows: Parameters<typeof compareRow>[1][]
          opens: { id: string }[]
        }
        compares.push({ type, rows: rows.length, text })
        const opened = new Set(opens.map(({ id }) => id))
        return ok({ rows: rows.map((row) => compareRow(type, row, opened)) })
      }),
    companies: () => Promise.resolve(fail('forbidden')),
    ...{ openCompany: none, opens: none },
    checkUndo: (_, id) =>
      send(['check', (runs.get(id) as Run).view.type, 0], () => {
        if (runs.get(id)?.view.status === 'undone') return fail('already_undone')
        const changed = (runs.get(id) as Run).before.flatMap((was) =>
          [...was].filter(([one, old]) => all.get(one)?.version !== (old?.version ?? 0) + 1),
        )
        return ok({ ok: true, next: null, changedSince: changed.length })
      }),
    undoPart: (_, id, { part }) =>
      send(['undo', (runs.get(id) as Run).view.type, part], () => {
        const run = runs.get(id) as Run
        undone.push(run.view.type)
        const skipped: { id: string; code: string }[] = []
        for (const [one, old] of run.before[part - 1] ?? []) {
          const isLinked = [...all.values()].some(({ data }) => data.of === one)
          const isChanged = all.get(one)?.version !== (old?.version ?? 0) + 1
          if (isChanged || (old === null && isLinked)) skipped.push({ id: one, code: 'kept' })
          else if (old === null) all.delete(one)
          else all.set(one, { ...old, version: old.version + 2 })
        }
        const nextUndo = part > 1 ? part - 1 : null
        run.view = { ...run.view, nextUndo, status: nextUndo === null ? 'undone' : 'undoing' }
        const data = { part, replayed: false, reverted: 1, skipped, partiesLeft: 0 }
        return ok({ ...data, run: run.view }) as ApiResult<never>
      }),
  }
  return {
    ...{ client, all, runs, compares, sent, undone },
    plant: (type, id, data, former = []) => {
      all.set(id, { id, type, version: 1, data: { ...data }, former: former.map(plain) })
    },
    links: () =>
      Object.fromEntries(
        [...all.values()].flatMap(({ type, data }) =>
          type === 'permit'
            ? [[String(data.permit), String(all.get(String(data.of))?.data.tree)]]
            : [],
        ),
      ),
  }
}

export const TOP: readonly CellValue[] = ['Tree no', 'Owner', 'Height', 'Permit no', 'Valid until']
export const UNTIL = { date: '2029-05-01' }

/** As far as the comparison, with nothing to answer. */
export async function twoSession(
  server: TwoServer,
  rows: readonly (readonly CellValue[])[],
  more: Partial<SessionOptions> = {},
): Promise<ImportSession> {
  const session = createImportSession({
    ...{ client: server.client, setup: TWICE, projectId: 'p', person: 'me' },
    resolve: () => Promise.reject(new Error('not asked here')),
    openMarks: () => Promise.reject(new Error('not asked here')),
    options: () => Promise.reject(new Error('not asked here')),
    connect: () => workHere(bookOf(rows)),
    wait: () => Promise.resolve(),
    ...more,
  })
  await session.chooseFile(FILE)
  if (session.state().phase === 'mapping') await session.toQuestions()
  if (session.state().phase === 'questions') await session.compare()
  return session
}
