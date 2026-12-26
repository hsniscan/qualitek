import { column, linked } from '../../test/grid-fixtures.ts'
import type { GridView } from '../types.ts'
import { openGroups, PLANTING, type Added, type Grouped, type Option } from './test-groups.tsx'
import { TOTAL } from './test-new-rows.ts'
import type { WoodsOptions } from './test-table.tsx'

// Groves that say how high their trees are and who keeps them: a new tree begins with both (decision 0024, section 5.1).

export const GIVING: GridView = {
  ...PLANTING,
  columns: [
    ...PLANTING.columns,
    column('keeper', 'Bakan', 'link', { write: { field: 'keeper', required: false, link: true } }),
  ],
  create: {
    ...PLANTING.create,
    label: PLANTING.create?.label ?? {},
    preset: [],
    next: 'tree_no',
    carry: [
      { path: 'species' },
      {
        ...{ path: 'plot_of', with: ['plot', 'height', 'keeper'] },
        gives: [
          { path: 'height', from: 'tall' },
          { path: 'keeper', from: 'guard' },
        ],
      },
    ],
  },
}
const guard = (id: string, name: string): object => {
  const { items, ...rest } = linked(name) as { readonly items: readonly object[] }
  return { ...rest, items: items.map((one) => ({ ...one, id })) }
}
const grove = (id: string, label: string, gives?: Option['gives']): Option => ({
  ...{ id, label },
  ...(gives === undefined ? {} : { gives }),
})
export const GROVES: readonly Option[] = [
  grove('c1', 'C-1', { tall: 12, guard: guard('h1', 'H-1') }),
  grove('c2', 'C-2', { tall: 30 }),
  grove('c3', 'C-3'),
]
export const giving = (): Added =>
  new Map([
    ['plot_of', GROVES],
    ['keeper', [grove('h1', 'H-1'), grove('h2', 'H-2')]],
  ])
export const openGiving = (
  options: WoodsOptions & { readonly added?: Added } = {},
): Promise<Grouped> => openGroups({ view: GIVING, total: TOTAL, added: giving(), ...options })
