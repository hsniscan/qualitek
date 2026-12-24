import type { GridColumn, GridRow, GridView, Label, RowPage, RowSource } from '../grid/types.ts'

// A made-up table for the tests of grid/: trees in groves. The program has never heard of a tree, so
// nothing in the table can come from knowing one.

export const both = (tr: string, en = tr): Label => ({ tr, en })

export const column = (
  path: string,
  label: string,
  type = 'text',
  rest: Partial<GridColumn> = {},
): GridColumn => ({ path, label: both(label), name: both(label), type, ...rest })

const under = (
  top: string,
  heading: string,
  path: string,
  label: string,
  type = 'text',
  rest: Partial<GridColumn> = {},
): GridColumn => ({
  ...column(path, label, type, rest),
  name: both(`${heading}, ${label}`),
  top: { id: top, label: both(heading) },
})

/** Three frozen, eight flat, a group of two items that opens folded, places of a link, a last one. */
export const TREE_COLUMNS: readonly GridColumn[] = [
  column('grove', 'Koru', 'link', { frozen: true }),
  column('line', 'Sıra', 'link', { frozen: true }),
  column('tree_no', 'Ağaç no', 'text', { frozen: true }),
  column('owner', 'Sahibi', 'party'),
  column('species', 'Tür', 'choice', { list: 'species' }),
  column('height', 'Boy', 'number', { unit: 'm' }),
  column('planted', 'Dikim tarihi', 'date'),
  column('grove.soil', 'Koru toprağı', 'text'),
  column('note', 'Açıklama', 'long_text'),
  under('care.prune', 'Budama', 'prune.share', 'Oran', 'number', { unit: '%', summary: true }),
  under('care.prune', 'Budama', 'prune.day', 'Tarih', 'date', { summary: false }),
  under('care.prune', 'Budama', 'prune.result', 'Sonuç', 'choice', {
    list: 'results',
    summary: true,
    later: 'computed',
  }),
  under('care.water', 'Sulama', 'water.share', 'Oran', 'number', { unit: '%', summary: true }),
  under('care.water', 'Sulama', 'water.day', 'Tarih', 'date', { summary: false }),
  under('care.water', 'Sulama', 'water.result', 'Sonuç', 'choice', {
    list: 'results',
    summary: true,
  }),
  under('keepers low', 'Alt', 'keepers[0].no', '1. bakıcı'),
  under('keepers low', 'Alt', 'keepers[1].no', '2. bakıcı'),
  under('keepers high', 'Üst', 'keepers[2].no', '1. bakıcı'),
  under('keepers high', 'Üst', 'keepers[3].no', '2. bakıcı'),
  column('last', 'Son sütun'),
]

export const TREES: GridView = {
  id: 'tree_list',
  label: both('Ağaç listesi', 'Tree list'),
  columns: TREE_COLUMNS,
  lists: {
    species: [
      { id: 'oak', label: both('Meşe', 'Oak') },
      { id: 'pine', label: both('Çam', 'Pine') },
    ],
    results: [
      { id: 'good', label: both('Kabul', 'Accepted'), color: 'green' },
      { id: 'bad', label: both('Ret', 'Rejected'), color: 'red' },
    ],
  },
}

export const treeId = (n: number): string => `tree-${String(n)}`

export const tree = (n: number, values: Readonly<Record<string, unknown>> = {}): GridRow => ({
  id: treeId(n),
  version: 1,
  key: `Koru ${String(Math.floor(n / 10))} / ${String(n)}`,
  closed: [],
  values: {
    grove: linked(`Koru ${String(Math.floor(n / 10))}`, { soil: 'kum' }),
    line: linked('S1'),
    tree_no: `A${String(n)}`,
    ...values,
  },
})

export const linked = (label: string, values: Readonly<Record<string, unknown>> = {}): unknown => ({
  items: [{ link: `link ${label}`, id: `id ${label}`, key: label, label, values }],
  hasHidden: false,
})

export interface FakeRows extends RowSource {
  /** The offsets that were asked for, in order. */
  readonly asked: readonly number[]
  readonly counts: () => number
  /** Answers everything that is waiting, until nothing is. */
  readonly answer: () => Promise<void>
  /** Answers the one that has waited longest; those it leads to go on waiting. */
  readonly answerOne: () => Promise<void>
  /** How many list requests wait for an answer now. */
  readonly waiting: () => number
}

export interface FakeRowsOptions {
  readonly total: number
  /** Which tree stands at a place; the list may change while it is read. */
  readonly at?: (row: number) => GridRow
  readonly rows?: (offset: number, limit: number) => RowPage | null
  readonly count?: () => number | null | Promise<number | null>
  /** How long it is by now, when that changes; `total` is then only the first of it. */
  readonly length?: () => number
  /** True: a question is not answered. */
  readonly isDown?: () => boolean
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}

/** Rows whose answers wait until the test lets them through. */
export function fakeRows(options: FakeRowsOptions): FakeRows {
  const { at = tree, rows, count, isDown, length: long = () => options.total } = options
  const asked: number[] = []
  const held: (() => void)[] = []
  let counts = 0
  const pageAt = (offset: number, limit: number): RowPage => {
    const length = Math.max(0, Math.min(limit, long() - offset))
    return {
      rows: Array.from({ length }, (_, i) => at(offset + i)),
      hasMore: offset + length < long(),
    }
  }
  return {
    asked,
    counts: () => counts,
    waiting: () => held.length,
    rows: ({ offset, limit }) => {
      asked.push(offset)
      return new Promise((resolve) => {
        held.push(() => {
          if (isDown?.() === true) resolve(null)
          else resolve(rows === undefined ? pageAt(offset, limit) : rows(offset, limit))
        })
      })
    },
    count: () => {
      counts += 1
      return Promise.resolve(count === undefined ? long() : count())
    },
    answerOne: async () => {
      held.shift()?.()
      await settle()
    },
    answer: async () => {
      await settle()
      while (held.length > 0) {
        for (const release of held.splice(0)) release()
        await settle()
      }
    },
  }
}
