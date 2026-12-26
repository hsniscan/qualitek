import { cloneElement, useMemo, type ReactElement } from 'react'
import type { ApiResult } from '../../api/contract.ts'
import type {
  FieldOptions,
  NearAsked,
  NearNumbers,
  RecordCreation,
  RecordsClient,
  ResolveAsked,
  WroteRecord,
} from '../../api/records-client.ts'
import type { TableView } from '../../api/views-client.ts'
import type { FormDefinition, FormField } from '../../form/types.ts'
import { translator } from '../../messages.ts'
import { createLane } from '../../modules/request-lane.ts'
import { useOpenTarget } from '../../modules/use-open-target.tsx'
import { both, linked } from '../../test/grid-fixtures.ts'
import type { GridPanelProps } from '../GridPanel.tsx'
import { OpenRecord } from '../open-record.ts'
import type { CellOpens, GridView } from '../types.ts'
import type { CellWrites } from './cell-writes.ts'
import { isSameText } from './openings.ts'
import {
  openGroups,
  PLANTING,
  type Added,
  type Grouped,
  type GroupsOptions,
  type Option,
} from './test-groups.tsx'
import { settle } from './test-table.tsx'
import { failure } from './test-writes.ts'

// The made-up groves, whose plots and parcels can be opened from the table: with the window itself, and a server that
// knows from then on what was opened.

const text = (path: string, name: string, required: boolean): FormField => ({
  ...{ path, label: both(name) },
  rule: { type: 'text', required, max: 20 },
})
const company = (path: string, name: string): FormField => ({
  ...{ path, label: both(name) },
  rule: { type: 'party', required: false },
})
const formOf = (type: string, name: string, fields: readonly FormField[]): FormDefinition => ({
  ...{ recordType: type, recordLabel: both(name), label: both(name) },
  sections: fields.length === 0 ? [] : [{ fields }],
  ...{ ranges: [], oneOf: [], sentence: null, lookups: [] },
})
export const PLOT_OPENS: CellOpens = {
  ...{ type: 'plot', label: both('Bölge') },
  number: { ...text('plot_no', 'Bölge no', true) },
  form: formOf('plot', 'Bölge', [
    text('state', 'Durum', true),
    company('keeper', 'Bakan'),
    company('planter', 'Diken'),
  ]),
}
/** Where a new tree begins with what its plot has (test-given.ts), that is asked for a new plot as well. */
export const PLOT_OPENS_GIVING: CellOpens = {
  ...PLOT_OPENS,
  form: {
    ...PLOT_OPENS.form,
    sections: PLOT_OPENS.form.sections.map(({ fields: [state, ...companies] }) => ({
      fields: [
        ...(state === undefined ? [] : [state]),
        {
          path: 'tall',
          label: both('Boyları'),
          rule: { type: 'number', required: false, unit: 'm' },
        },
        { path: 'guard', label: both('Korucu'), rule: { type: 'link', required: false } },
        ...companies,
      ],
    })),
  },
}
export const PARCEL_OPENS: CellOpens = {
  ...{ type: 'parcel', label: both('Parsel'), on: 'plot' },
  number: { ...text('parcel_no', 'Parsel no', true) },
  form: formOf('parcel', 'Parsel', [company('keeper', 'Bakan')]),
}
/** `plot`, `parcel`: null where the person opens none. */
export function openingView({
  plot = PLOT_OPENS,
  parcel = PARCEL_OPENS,
  view = PLANTING,
}: {
  readonly plot?: CellOpens | null
  readonly parcel?: CellOpens | null
  readonly view?: GridView
} = {}): GridView {
  const opens: Readonly<Record<string, CellOpens | null>> = { plot_of: plot, plot: parcel }
  return {
    ...view,
    columns: view.columns.map((column) => {
      const own = opens[column.path] ?? null
      return own === null || column.write === undefined
        ? column
        : { ...column, write: { ...column.write, opens: own } }
    }),
  }
}

type Answer<T> = ApiResult<T>
export const NOTHING_NEAR: NearNumbers = { same: [], meant: [], like: null, stamp: '' }
export const nearSame = (id: string, label: string, state = '2'): NearNumbers => ({
  ...NOTHING_NEAR,
  same: [{ id, label, values: { state } }],
  describe: {
    columns: [{ path: 'state', label: both('Durum'), type: 'text' }],
    lists: {},
  },
})

export interface OpeningServer {
  readonly added: Added
  /** What was asked to be opened, also what was refused. */
  readonly created: (RecordCreation & { readonly type: string })[]
  readonly near: NearAsked[]
  /** The numbers of links that were looked up for the window. */
  readonly looked: ResolveAsked[]
  /** Before a link of the window is looked up; false: nobody can be asked. */
  answerLink: () => Promise<boolean>
  /** What each question about numbers is answered; it waits for what is returned. */
  answerNear: (asked: NearAsked) => Promise<Answer<NearNumbers>>
  /** Before a record is opened; undefined: it is. */
  answerNew: (asked: RecordCreation, type: string) => Promise<Answer<WroteRecord> | undefined>
  /** After it is: what the page hears of it. */
  afterNew: (answer: Answer<WroteRecord>) => Promise<Answer<WroteRecord>>
  /** Somebody else has opened one. */
  readonly byOther: (type: 'plot' | 'parcel', one: Opened) => void
}
interface Opened {
  readonly id: string
  readonly number: string
  readonly on?: string
  readonly values?: Readonly<Record<string, unknown>>
  /** This person does not see it. */
  readonly isHidden?: true
}
const FIELD = { plot: 'plot_of', parcel: 'plot' } as const
const isType = (type: string): type is keyof typeof FIELD => Object.hasOwn(FIELD, type)

export const COMPANIES: FieldOptions['options'] = [
  { id: 'o1', label: 'Orman A' },
  { id: 'o2', label: 'Orman B', shares: true },
  { id: 'o3', label: 'Orman C' },
]

/** Who can be linked to a plot. */
export const GUARDS: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'h1', label: 'H-1' },
  { id: 'h2', label: 'H-2' },
  { id: 'h3', label: 'H-2' },
]
/** What the plot has of the two that it gives to a new tree, as the server says them. */
function givenOf({ tall, guard }: Readonly<Record<string, unknown>>): Option['gives'] {
  const one = GUARDS.find(({ id }) => id === (guard as { readonly id?: string } | undefined)?.id)
  const link = (): object => {
    const { items, ...rest } = linked(one?.label ?? '') as { readonly items: readonly object[] }
    return { ...rest, items: items.map((item) => ({ ...item, id: one?.id })) }
  }
  const gives = {
    ...(typeof tall === 'number' ? { tall } : {}),
    ...(one === undefined ? {} : { guard: link() }),
  }
  return Object.keys(gives).length === 0 ? undefined : gives
}

interface OpeningClient {
  readonly server: OpeningServer
  readonly client: RecordsClient
}
export function openingServer(added: Added = new Map()): OpeningClient {
  const created: OpeningServer['created'] = []
  const done = new Map<string, Answer<WroteRecord>>()
  const near: NearAsked[] = []
  const looked: ResolveAsked[] = []
  const all = new Map<string, Opened & { readonly type: keyof typeof FIELD }>()
  const put = (type: keyof typeof FIELD, one: Opened): void => {
    all.set(one.id, { ...one, type })
    if (one.isHidden === true) return
    const field = FIELD[type]
    const gives = givenOf(one.values ?? {})
    const more = {
      ...(one.on === undefined ? {} : { of: one.on }),
      ...(gives === undefined ? {} : { gives }),
    }
    added.set(field, [...(added.get(field) ?? []), { id: one.id, label: one.number, ...more }])
  }
  const server: OpeningServer = {
    ...{ added, created, near, looked },
    answerLink: () => Promise.resolve(true),
    answerNear: () => Promise.resolve({ ok: true, data: NOTHING_NEAR }),
    answerNew: () => Promise.resolve(undefined),
    afterNew: (answer) => Promise.resolve(answer),
    byOther: put,
  }
  const recordOf = ({ id, number, values = {} }: Opened): WroteRecord['record'] => ({
    ...{ id, version: 1, key: number, values: { ...values, ...givenOf(values) }, closed: [] },
    can: { delete: true, assign: false, writable: [] },
  })
  const create = (type: string, asked: RecordCreation): Answer<WroteRecord> => {
    const said = done.get(asked.requestId)
    if (said !== undefined) return said
    const { plot_no, parcel_no, plot, ...values } = asked.values as {
      readonly plot_no?: string
      readonly parcel_no?: string
      readonly plot?: { readonly id: string }
    }
    const number = plot_no ?? parcel_no ?? ''
    const on = plot?.id
    if (!isType(type)) return failure('not_found')
    if (all.has(asked.id)) return failure('id_taken')
    const holder = [...all.values()].find(
      (one) => one.type === type && one.on === on && isSameText(one.number, number),
    )
    if (holder !== undefined)
      return failure('key_taken', {
        recordRefusal:
          holder.isHidden === true ? {} : { holder: { id: holder.id, key: holder.number } },
      })
    const one = { id: asked.id, number, values, ...(on === undefined ? {} : { on }) }
    put(type, one)
    const answer: Answer<WroteRecord> = {
      ok: true,
      data: { operationId: `op-${asked.id}`, record: recordOf(one), warnings: [] },
    }
    done.set(asked.requestId, answer)
    return answer
  }
  const client: Partial<RecordsClient> = {
    near: (_project, _type, asked) => {
      near.push(asked)
      return server.answerNear(asked)
    },
    resolve: async (_project, _type, asked) => {
      looked.push(asked)
      if (!(await server.answerLink())) return failure('network_error')
      const resolved = asked.resolve.map(({ text: number }) => {
        const [one, ...others] = GUARDS.filter(({ label }) => isSameText(label, number))
        if (one === undefined) return { missing: true } as const
        return others.length > 0 ? ({ many: true } as const) : { id: one.id }
      })
      return { ok: true, data: { resolved, stamp: '' } }
    },
    options: () =>
      Promise.resolve({ ok: true, data: { options: COMPANIES, hasMore: false, stamp: '' } }),
    createRecord: async (_project, type, asked) => {
      created.push({ ...asked, type })
      return (await server.answerNew(asked, type)) ?? (await server.afterNew(create(type, asked)))
    },
    record: (_project, _type, id) => {
      const one = all.get(id)
      return Promise.resolve(
        one === undefined || one.isHidden === true
          ? failure('not_found')
          : { ok: true, data: recordOf(one) as NonNullable<WroteRecord['record']> },
      )
    },
  }
  return { server, client: client as RecordsClient }
}

const whenRead = (): Promise<void> => Promise.resolve()
function Around({
  writes,
  view,
  client,
  children,
}: {
  readonly writes: CellWrites
  readonly view: GridView
  readonly client: RecordsClient
  readonly children: ReactElement<Pick<GridPanelProps, 'isCovered'>>
}): ReactElement {
  const lane = useMemo(() => createLane(1), [])
  const context = useMemo(
    () => ({ t: translator('tr'), locale: 'tr' as const, lists: view.lists }),
    [view],
  )
  const table = useMemo(() => ({ ...view, recordType: 'tree' }) as unknown as TableView, [view])
  const target = useOpenTarget({
    ...{ records: client, lane, projectId: 'project-1', person: 'person-1' },
    ...{ table: { view: table, isClosed: false, whenRead }, context, writes },
  })
  return (
    <OpenRecord value={target.open}>
      {cloneElement(children, { isCovered: target.window !== null })}
      {target.window}
    </OpenRecord>
  )
}

export type OpeningTable = Grouped & { readonly server: OpeningServer }
export async function openTable(
  options: GroupsOptions & { readonly made?: OpeningClient } = {},
): Promise<OpeningTable> {
  const { server, client } = options.made ?? openingServer(options.added)
  const { view = openingView() } = options
  const table = await openGroups({
    aroundWrites: (panel, writes) => (
      <Around {...{ writes, view, client }}>
        {panel as ReactElement<Pick<GridPanelProps, 'isCovered'>>}
      </Around>
    ),
    ...{ total: 30, ...options, view, added: server.added },
  })
  // The window is loaded behind what writing takes.
  await import('../../form/OpenRecordDialog.tsx')
  await settle()
  return Object.assign(table, { server })
}
