import type { CompareAnswer } from '../api/imports-schema.ts'
import type { OpenedMarks, OpenMarksAsked } from '../api/export-schema.ts'
import type { TableView } from '../api/views-client.ts'
import { columnsToExport } from '../export/plan.ts'
import { RowMarks } from '../export/row-mark.ts'
import { ExportSheet } from '../export/sheet.ts'
import { link, planOf, readBack, rowOf } from '../export/test-export.ts'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { writeXlsx } from './problems/xlsx-writer.ts'
import type { CellValue } from './read/contract.ts'
import type { WorkSetup } from './sheet-work.ts'
import { ENTRY, SETUP, type FakeServer } from './test-import.ts'

// The made-up list of trees as a file this program has made, and a server that knows its marks, for the tests of a file
// that comes back (decision 0035 §5). No program code uses it.

const named = (text: string): { readonly tr: string; readonly en: string } => ({
  tr: text,
  en: text,
})
const planFor = ({ table }: WorkSetup): ReturnType<typeof planOf> => {
  const columns = table.columns.map((column) => {
    const [side = '', field] = column.path.split('.')
    if (field === undefined) return column
    const top = { id: `sides.${side}`, label: named(side) }
    return { ...column, label: named('Report no'), top }
  })
  const view = {
    ...{ recordType: table.recordType, columns, lists: table.lists, arrangement: AS_DEFINED },
    imports: { entries: [ENTRY], others: [], rights: {} },
    exports: { columns: columns.map(({ path }) => path) },
  } as unknown as TableView
  return planOf(columnsToExport(view, ENTRY, AS_DEFINED, 'all'))
}
/** The columns of the file, from B on. */
export const pathsOf = (setup: WorkSetup): readonly string[] =>
  planFor(setup).columns.map(({ path }) => path)
export const PATHS = pathsOf(SETUP)
export type Cells = CellValue[]
const KINDS = ['oak', 'pine']
/** The file with so many trees, as the person leaves it. Row 4 is the first of them. */
export async function edited(
  count: number,
  change: (rows: Cells[]) => Cells[],
  more: {
    readonly type?: string
    readonly setup?: WorkSetup
    /** Instead of `N-0`, `N-1`. */
    readonly reports?: readonly string[]
    readonly owner?: string
    /** What else stands in every row. */
    readonly values?: Readonly<Record<string, unknown>>
    /** Names of columns the person has added. */
    readonly added?: readonly string[]
  } = {},
): Promise<Blob> {
  const { setup = SETUP, added = [] } = more
  const plan = planFor(setup)
  const { lists } = setup.table
  const type = more.type ?? setup.table.recordType
  const sheet = new ExportSheet({ ...plan, type, words: { ...plan.words, lists } })
  sheet.add(
    Array.from({ length: count }, (_, i) =>
      rowOf(String(i), {
        ...{ forest: link('F-1'), tree: `T-${String(i)}`, height: i + 1, kind: KINDS[i % 2] },
        ...(more.owner === undefined ? {} : { owner: link(more.owner) }),
        ...more.values,
        sides: { north: { report: more.reports?.[i] ?? `N-${String(i)}` } },
      }),
    ),
  )
  const { rows } = await readBack(sheet.end())
  const all = rows.map(({ cells }): Cells =>
    Array.from({ length: plan.columns.length + 1 }, (_, i) => cells[i] ?? null),
  )
  const [paths = [], above = [], names = []] = all
  return writeXlsx({
    ...{ name: 'Trees', wide: 1 },
    rows: [paths, above, [...names, ...added], ...change(all.slice(3))].map((cells) => ({ cells })),
  })
}

const KEY = 'AAECAwQFBgcICQoLDA0ODw'
/** What the uploads of the file are known by. */
export const SOURCE = 'file-source-0123456789'
/** As the server opens them. `closed`: fields this person does not see all of; `gone`: marks nobody knows. */
export function openedMarks(
  { marks }: Pick<OpenMarksAsked, 'marks'>,
  {
    closed = [],
    gone = [],
    paths = PATHS,
    again,
  }: {
    readonly closed?: readonly string[]
    readonly gone?: readonly string[]
    readonly paths?: readonly string[]
    /** By the mark of a row, what an earlier upload of this file has changed since. */
    readonly again?: Readonly<Record<string, readonly string[]>> | undefined
  } = {},
): OpenedMarks {
  const own = new RowMarks()
  own.setRow(KEY)
  const keys = paths.map((path) => (closed.includes(path) ? null : own.fieldKey(path)))
  const changed = marks.map((one) => (again?.[one] ?? []).map((path) => paths.indexOf(path)))
  return {
    ...{ paths: [...paths], source: SOURCE },
    rows: marks.map((one) => (gone.includes(one) ? null : keys)),
    ...(again === undefined ? {} : { again: changed }),
  }
}

interface OwnAsked {
  readonly row: number
  readonly cells: Readonly<Record<string, { readonly value?: unknown }>>
  readonly own?: {
    readonly mark: string
    readonly touched: readonly string[]
    readonly clears?: readonly string[]
    readonly answer?: { readonly do: string; readonly id?: string }
  }
}
export interface OwnServer {
  readonly client: FakeServer['client']
  /** Of every row that was asked about, in each comparison. */
  readonly asked: readonly (readonly OwnAsked[])[]
}
/** `server` with a tree for every row of `edited`, which knows by its mark which one a row is, as the real one does. */
export function ownServer(server: FakeServer, count: number): OwnServer {
  const asked: OwnAsked[][] = []
  for (let i = 0; i < count; i += 1)
    server.plant(`tree-${String(i)}`, {
      ...{ forest: 'forest-1', tree: `T-${String(i)}`, height: i + 1, kind: KINDS[i % 2] },
      'north.report': `N-${String(i)}`,
    })
  const idOf = (mark: string): string => mark.replace('MARK-', 'tree-')
  const isNumbered = ({ touched }: NonNullable<OwnAsked['own']>): boolean =>
    touched.includes('tree') || touched.includes('forest')
  const compare: FakeServer['client']['compare'] = async (project, type, text, ...rest) => {
    const body = JSON.parse(text) as { rows: OwnAsked[] }
    asked.push(body.rows)
    const plain = body.rows.map(({ own, ...row }) => {
      if (own === undefined || own.answer?.do === 'new') return row
      if (own.answer?.do === 'other') return { ...row, as: own.answer.id }
      if (own.answer === undefined && isNumbered(own)) return row
      return { ...row, as: idOf(own.mark) }
    })
    const answer = await server.client.compare(
      project,
      type,
      JSON.stringify({ ...body, rows: plain }),
      ...rest,
    )
    if (!answer.ok) return answer
    const rows = answer.data.rows.map((one, i): CompareAnswer => {
      const own = body.rows[i]?.own
      if (own === undefined || one.lost === true) return one
      const id = idOf(own.mark)
      const isOwn = 'id' in one && one.id === id
      if (own.answer === undefined && isNumbered(own) && !isOwn) {
        const { row, links, texts, many, kept, doubts } = one
        const tree = server.trees.get(id)
        const key = `F-1 / ${String(tree?.data.tree)}`
        const holders = 'id' in one ? [{ id: one.id, version: one.version, key: one.key }] : []
        return {
          ...{ row, links, texts, many, kept, doubts, is: 'moved', holders },
          ...{ id, version: tree?.version ?? 0, key, party: null },
          ...{ canRenumber: holders.length === 0, canOpen: holders.length === 0 },
        }
      }
      if (one.is !== 'differs' && one.is !== 'same') return one
      const differs = one.is === 'differs' ? one.cells : []
      const cells = differs.filter(({ path }) => own.touched.includes(path))
      const { row, texts, many, kept, doubts, version, key, party } = one
      // As the real one: what the record points to beside what was touched is no part of the answer.
      const links = Object.fromEntries(
        Object.entries(one.links).filter(([path]) => own.touched.includes(path)),
      )
      const tree = server.trees.get(one.id)
      const clears = (own.clears ?? []).flatMap((path) => {
        const value = tree?.data[path]
        if (value === undefined) return []
        const changedSince = tree?.by === 'other'
        return [{ path, now: { value: value as never }, changedSince, approval: null }]
      })
      const isOther = cells.length + clears.length > 0
      return isOther
        ? {
            ...{ ...one, is: 'differs', formerKey: null, locked: [], links, cells },
            ...(clears.length === 0 ? {} : { clears }),
          }
        : {
            ...{ row, links, texts, many, kept, doubts, version, key, party },
            ...{ id: one.id, is: 'same' },
          }
    })
    return { ok: true, data: { ...answer.data, rows } }
  }
  return { client: { ...server.client, compare }, asked }
}
