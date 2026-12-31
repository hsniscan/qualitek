import type { FieldOptions, OptionsAsked, ResolveAsked } from '../../api/records-client.ts'
import { both, column, linked } from '../../test/grid-fixtures.ts'
import type { GridView } from '../types.ts'
import { openWoods, WOODS, type Woods, type WoodsOptions } from './test-table.tsx'

// Cells that name a record or a company: the groves of the made-up table have plots of their own, guards in two
// places, signs and an owner; and a server that knows what they are called.

export const GROUPS: GridView = {
  ...WOODS,
  columns: [
    ...WOODS.columns.filter(({ path }) => path !== 'owner'),
    column('plot_of', 'Bölge', 'link', {
      write: { field: 'plot_of', required: true, link: true, key: true },
    }),
    column('plot', 'Parsel', 'link', {
      write: { field: 'plot', required: false, link: true, key: true, within: ['plot_of'] },
    }),
    column('guards[0]', '1. bekçi', 'link', {
      write: { field: 'guards', required: false, link: true, slot: 0 },
    }),
    column('guards[1]', '2. bekçi', 'link', {
      write: { field: 'guards', required: false, link: true, slot: 1 },
    }),
    column('signs', 'Tabelalar', 'link', {
      write: { field: 'signs', required: false, link: true, many: true },
    }),
    column('owner', 'Sahibi', 'party', {
      write: { field: 'owner', required: false, owner: true, shares: true },
    }),
  ],
}

/** As a request has it: with what the place is called in the table. */
export const guardAt = (slot: number, id: string | null): object => ({
  ...{ slot, id },
  name: GROUPS.columns.find(({ path }) => path === `guards[${String(slot)}]`)?.name,
})

/** The same with rows that are typed under it. */
export const PLANTING: GridView = {
  ...GROUPS,
  create: {
    label: both('Ağaç'),
    carry: [{ path: 'species' }, { path: 'plot_of', with: ['plot', 'height'] }, { path: 'owner' }],
    next: 'tree_no',
    preset: [{ path: 'felled', value: false }],
  },
}

export type Option = FieldOptions['options'][number] & { readonly of?: string }
const option = (id: string, label: string, more: Partial<Option> = {}): Option => ({
  ...{ id, label },
  ...more,
})
export const LISTS: Readonly<Record<string, readonly Option[]>> = {
  plot_of: [option('b1', 'B-1'), option('b2', 'B-2')],
  plot: [
    ...[option('p11', 'P-1', { of: 'b1' }), option('p12', 'P-2', { of: 'b1' })],
    ...[option('p21', 'P-1', { of: 'b2' }), option('p23', 'P-3', { of: 'b2' })],
  ],
  guards: [
    option('g14', 'K-014', { values: { name: 'Ad Bir', state: 'on' } }),
    option('g15', 'K-015', { values: { name: 'Ad İki', state: 'off' } }),
    option('g9a', 'K-9', { values: { name: 'Ad Üç' } }),
    option('g9b', 'K-9', { values: { name: 'Ad Dört' } }),
  ],
  signs: [option('s1', 'T-1'), option('s2', 'T-2'), option('s3', 'T-3')],
  owner: [option('o1', 'Orman A'), option('o2', 'Orman B', { shares: true })],
}
const DESCRIBE: FieldOptions['describe'] = {
  columns: [
    { path: 'name', label: both('Ad'), type: 'text' },
    { path: 'state', label: both('Durum'), type: 'choice', list: 'states' },
  ],
  lists: {
    states: [
      { id: 'on', label: both('Aktif'), active: true, color: 'green' },
      { id: 'off', label: both('Ayrıldı'), active: true, color: 'gray' },
    ],
  },
}

export interface Asked {
  readonly names: ResolveAsked[]
  readonly lists: OptionsAsked[]
  /** A list is answered when the test says so. */
  held: (() => void)[] | null
}

/** By field: what was opened since. */
export type Added = Map<string, readonly Option[]>
export interface GroupsOptions extends WoodsOptions {
  readonly added?: Added
  /** What a record gives to a new row that links it. */
  readonly gives?: (one: Option) => Option['gives']
}
export type Grouped = Woods & { readonly asked: Asked }
const fieldOf = (path: string): string => path.split('[')[0] ?? ''
export async function openGroups(options: GroupsOptions = {}): Promise<Grouped> {
  const { added = new Map() as Added } = options
  const listOf = (field: string): readonly Option[] =>
    [...(LISTS[field] ?? []), ...(added.get(field) ?? [])].map((one) => {
      const gives = options.gives?.(one)
      return gives === undefined ? one : { ...one, gives }
    })
  const asked: Asked = { names: [], lists: [], held: null }
  const names: WoodsOptions['names'] = {
    resolve: async (_project, _type, question) => {
      asked.names.push(question)
      await options.beforeNames?.()
      const resolved = question.resolve.map(({ text: name, with: row = {} }) => {
        const found = listOf(fieldOf(question.field)).filter(
          ({ label, of }) => label === name && (of === undefined || of === row['plot_of']),
        )
        const [one] = found
        if (one === undefined) return { missing: true } as const
        if (found.length > 1) return { many: true } as const
        return { id: one.id, ...(one.gives === undefined ? {} : { gives: one.gives }) }
      })
      return { ok: true, data: { resolved, stamp: '' } }
    },
    options: (_project, _type, question) => {
      asked.lists.push(question)
      const search = 'search' in question ? question.search.toLowerCase() : ''
      const row = ('with' in question ? question.with : undefined) ?? {}
      const found = listOf(fieldOf(question.field)).filter(
        ({ id, label, of }) =>
          label.toLowerCase().includes(search) &&
          // Whoever asks what they are called has chosen already.
          ('ids' in question
            ? question.ids.includes(id)
            : of === undefined || of === row['plot_of']),
      )
      const answer = {
        ok: true,
        data: { options: found, hasMore: false, describe: DESCRIBE, stamp: '' },
      } as const
      const { held } = asked
      if (held === null) return Promise.resolve(answer)
      return new Promise((resolve) => {
        held.push(() => {
          resolve(answer)
        })
      })
    },
  }
  const labelOf = (field: string, id: string): string =>
    listOf(field).find((one) => one.id === id)?.label ?? id
  const link = (field: string, id: string): object =>
    (linked(labelOf(field, id)) as { items: object[] }).items.map((one) => ({
      ...one,
      ...{ id, link: `${field}>${id}` },
    }))[0] ?? {}
  const woods = await openWoods({
    ...{ view: GROUPS, names },
    values: () => ({
      ...{ plot_of: { items: [link('plot_of', 'b1')], hasHidden: false }, plot: null },
      ...{ guards: { items: [], hasHidden: false }, signs: { items: [], hasHidden: false } },
    }),
    applied: (changes, before) =>
      Object.fromEntries(
        Object.entries(changes as Record<string, unknown>).map(
          ([field, change]): [string, unknown] => {
            const { items = [] } = (before[field] ?? {}) as { readonly items?: readonly object[] }
            const said = change as {
              readonly id?: string
              readonly set?: readonly { readonly slot: number; readonly id: string | null }[]
              readonly add?: readonly { readonly id: string }[]
              readonly remove?: readonly string[]
            } | null
            if (field === 'owner')
              return [
                field,
                typeof change === 'string' ? { id: change, name: labelOf(field, change) } : null,
              ]
            if (listOf(field).length === 0) return [field, change]
            const standing = items as readonly { readonly slot?: number; readonly link: string }[]
            if (said?.set !== undefined) {
              const { set } = said
              const left = standing.filter(({ slot }) => !set.some((one) => one.slot === slot))
              const next = set.flatMap(({ slot, id }) =>
                id === null ? [] : [{ ...link(field, id), slot }],
              )
              return [field, { items: [...left, ...next], hasHidden: false }]
            }
            if (said?.add !== undefined) {
              const left = standing.filter((one) => said.remove?.includes(one.link) !== true)
              return [
                field,
                {
                  items: [...left, ...said.add.map(({ id }) => link(field, id))],
                  hasHidden: false,
                },
              ]
            }
            return [
              field,
              { items: said?.id === undefined ? [] : [link(field, said.id)], hasHidden: false },
            ]
          },
        ),
      ),
    ...options,
  })
  return Object.assign(woods, { asked })
}
