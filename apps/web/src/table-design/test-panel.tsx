import { act } from 'react'
import { afterEach, beforeEach, vi } from 'vitest'
import type {
  ArrangeEffect,
  ColumnEffect,
  NewColumn,
  OpenColumn,
  TableDesign,
  TableLayout,
} from '../api/views-client.ts'
import { AS_DEFINED, type Arrangement } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import type { GridColumn, Label } from '../grid/types.ts'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import {
  click,
  fail,
  ok,
  setupDom,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import './designing.ts'
import { draftOf, layoutAfter } from './layout-draft.ts'
import {
  arrangeEffect,
  DESIGN,
  EFFECT,
  layoutOf,
  LIFT_COLUMNS,
  standing,
  undoOf,
  type Archived,
} from './test-design.ts'
import { nameEffect, PAGE } from './test-run.ts'

// "Tabloyu düzenle" over the page of a table, with a server that keeps what is done to it.

export const getContainer = setupDom()
layOutGrids()

export const under = `/api/projects/${PROJECT_1}`
export const VIEW = `GET ${under}/views/lift_list`
export const DESIGNS = `GET ${under}/views/lift_list/design?person=${user.id}`
export const ADD = `POST ${under}/views/lift_list/columns`
export const RENAME = `POST ${under}/views/lift_list/columns/rename`
/** The page of a column of the definition of now. */
export const COLUMN = (field: string, version = 1): string =>
  `GET ${under}/views/lift_list/columns/${field}?person=${user.id}&baseVersionId=version-${String(version)}`
export const ARCHIVE = `POST ${under}/views/lift_list/columns/archive`
export const RESTORE = `POST ${under}/views/lift_list/columns/restore`
export const ARCHIVED = `GET ${under}/views/lift_list/archived-columns?person=${user.id}`
export const ARRANGE = `POST ${under}/views/lift_list/layout`
export const REVERT = `POST ${under}/views/lift_list/columns/revert`
export const ROWS = `POST ${under}/records/lift/query`
export const COUNT = `POST ${under}/records/lift/count`
export const FIELD = 'field_0a1b2c3d4e5f'
/** Longer than a press is not taken for. */
export const QUIET = 800

export interface Asked {
  readonly id: string
  readonly person: string
  readonly baseVersionId: string
  readonly column: NewColumn
  readonly field: string
  readonly label: string
  readonly order: readonly string[]
  readonly hidden: readonly string[]
  readonly taken: readonly string[]
  readonly confirmed: boolean
  readonly open?: readonly OpenColumn[]
}
/** What the server has by now. */
export interface Now {
  version: number
  mayDesign: boolean
  columns: readonly GridColumn[]
  /** The names that were given here, by the field. */
  names: Readonly<Record<string, Label>>
  undo: TableDesign['undo']
  /** Those that were taken away, the last one first. */
  gone: readonly Archived[]
  isOutdated: boolean
  layout: TableLayout
  /** What the summary of another arrangement says besides. */
  effect: Partial<ArrangeEffect>
  /** What the summary of a new column says. */
  adding: ColumnEffect
  /** The ready lists a new column can take its options from. */
  lists: NonNullable<TableDesign['lists']>
  /** How this person has the table on their own screen. */
  own: Arrangement
  form: object | null
  /** Who is signed in. */
  person: string
}

/** Of a column that was added. */
export const placeOf = ({ path: after, label }: GridColumn): TableDesign['places'] =>
  after.startsWith('field_') ? [{ after, label }] : []
const everywhere = (name: string): Label => ({ tr: name, en: name })

export function server(first: Partial<Now>): {
  readonly now: Now
  readonly routes: Record<string, Handler>
} {
  const now: Now = {
    ...{
      version: 1,
      mayDesign: true,
      columns: LIFT_COLUMNS,
      names: {},
      undo: null,
      gone: [],
      isOutdated: false,
      layout: layoutOf(first.columns ?? LIFT_COLUMNS),
      effect: {},
      adding: EFFECT,
      lists: [],
      own: AS_DEFINED,
    },
    ...{ form: null, person: user.id },
    ...first,
  }
  const called = (column: GridColumn): GridColumn => {
    const name = now.names[column.path]
    return name === undefined ? column : { ...column, label: name, name }
  }
  const stamp = (): string => `stamp-${String(now.version)}`
  const base = (): string => `version-${String(now.version)}`
  /** Of a page that is somebody else's nothing is done. */
  const forWhom =
    (handler: Handler): Handler =>
    (body) =>
      (body as Asked).person === now.person ? handler(body) : fail(409, 'person_changed')(body)
  const done = (id: string, status = 201, field = FIELD): Handler =>
    ok(
      {
        result: 'applied',
        change: { id, versionId: base(), field, at: '2026-12-26T10:00:00.000Z' },
      },
      status,
    )
  const isHere = (field: string | null): boolean => now.gone.every((one) => one.field !== field)
  const listed = (): TableDesign['columns'] => everyColumn().filter(({ field }) => isHere(field))
  const everyColumn = (): TableDesign['columns'] => [
    ...DESIGN.columns.map((one) => ({ ...one, label: now.names[one.place] ?? one.label })),
    ...now.columns.flatMap(placeOf).map(({ after, label }) => ({
      ...{ field: after, place: after, label: now.names[after] ?? label },
      isCustom: true as const,
    })),
  ]
  return {
    now,
    routes: {
      ...Object.fromEntries(
        [1, 2, 3].flatMap((version) =>
          ['load', 'lift_no', 'built', FIELD].map((field): [string, Handler] => [
            COLUMN(field, version),
            (body) =>
              version === now.version
                ? ok({ ...PAGE, field, isCustom: field === FIELD })(body)
                : fail(409, 'definition_changed')(body),
          ]),
        ),
      ),
      [RENAME]: forWhom((body) => {
        const { id, baseVersionId, field, label, confirmed } = body as Asked
        if (now.undo?.patchId === id) return done(id, 200, field)(body)
        if (baseVersionId !== base()) return fail(409, 'definition_changed')(body)
        const was = listed().find((one) => one.field === field)?.label ?? {}
        if (!confirmed) return ok({ result: 'effect', effect: { ...nameEffect(label), was } })(body)
        now.version += 1
        now.names = { ...now.names, [field]: everywhere(label) }
        now.undo = { ...undoOf(id), is: 'rename', label: everywhere(label), was }
        return done(id, 201, field)(body)
      }),
      [ARCHIVE]: forWhom((body) => {
        const { id, baseVersionId, field, confirmed } = body as Asked
        if (now.undo?.patchId === id) return done(id, 200, field)(body)
        if (baseVersionId !== base()) return fail(409, 'definition_changed')(body)
        const label = listed().find((one) => one.field === field)?.label ?? {}
        if (!confirmed)
          return ok({ result: 'effect', effect: standing('archive', { label }) })(body)
        now.version += 1
        const gone = { ...{ field, label, type: 'number', unit: 'kg', filled: 312 } }
        const taken = { at: '2026-12-26T11:20:00.000Z', by: 'Can Deneme', isNameTaken: false }
        now.gone = [{ ...gone, ...taken }, ...now.gone]
        now.undo = { ...undoOf(id), is: 'archive', label }
        return done(id, 201, field)(body)
      }),
      [ARCHIVED]: (body) => ok({ baseVersionId: base(), columns: now.gone })(body),
      [RESTORE]: forWhom((body) => {
        const {
          id,
          baseVersionId,
          field,
          label: name,
          confirmed,
        } = body as Partial<Asked> & {
          readonly id: string
          readonly field: string
        }
        if (now.undo?.patchId === id) return done(id, 200, field)(body)
        if (baseVersionId !== base()) return fail(409, 'definition_changed')(body)
        const of = now.gone.find((one) => one.field === field)
        if (of === undefined) return fail(400, 'validation_failed')(body)
        if (of.isNameTaken && name === undefined) return fail(409, 'column_name_taken')(body)
        const label = name === undefined ? of.label : everywhere(name)
        if (confirmed !== true)
          return ok({ result: 'effect', effect: standing('restore', { label }) })(body)
        now.version += 1
        now.gone = now.gone.filter((one) => one !== of)
        now.names = { ...now.names, [field]: label }
        now.undo = { ...undoOf(id), is: 'restore', label }
        return done(id, 201, field)(body)
      }),
      [ARRANGE]: forWhom((body) => {
        const { id, baseVersionId, order, hidden, confirmed } = body as Asked
        if (now.undo?.patchId === id) return done(id, 200, '')(body)
        if (baseVersionId !== base()) return fail(409, 'definition_changed')(body)
        const before = draftOf(now.layout).hidden
        const named = (is: (path: string) => boolean): TableLayout['columns'] =>
          now.layout.columns.filter(({ path }) => is(path))
        const effect = arrangeEffect({
          hidden: named((path) => hidden.includes(path) && !before.includes(path)),
          shown: named((path) => !hidden.includes(path) && before.includes(path)),
          ...now.effect,
        })
        if (!confirmed) return ok({ result: 'effect', effect })(body)
        now.version += 1
        now.layout = layoutAfter(now.layout, { order, hidden })
        const { moved } = effect
        const counts = { moved: moved.length, hidden: effect.hidden.length }
        now.undo = {
          ...{ ...undoOf(id), is: 'arrange', label: {} },
          counts: { ...counts, shown: effect.shown.length },
        }
        return done(id, 201, '')(body)
      }),
      [VIEW]: (body) =>
        ok({
          ...{ id: 'lift_list', stamp: stamp(), person: user.id, recordType: 'lift' },
          ...{ label: named('Asansör listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
          ...{ sort: [], waits: null, form: now.form, arrangement: now.own },
          ...{
            columns: now.columns.filter(({ path }) => isHere(path)).map(called),
            ...(now.mayDesign ? { design: true } : {}),
          },
        })(body),
      [ROWS]: (body) =>
        ok({
          rows: [{ id: 'lift-1', version: 1, key: 'A1', closed: [], values: { lift_no: 'A1' } }],
          ...{ hasMore: false, stamp: stamp() },
        })(body),
      [COUNT]: (body) => ok({ count: 1, stamp: stamp() })(body),
      [DESIGNS]: (body) =>
        ok({
          ...{ ...DESIGN, baseVersionId: base(), isOutdated: now.isOutdated, undo: now.undo },
          archived: now.gone.length,
          places: [...DESIGN.places, ...now.columns.flatMap(placeOf)],
          ...{ columns: listed(), layout: now.layout, lists: now.lists },
        })(body),
      [ADD]: forWhom((body) => {
        const { id, baseVersionId, column, confirmed } = body as Asked
        if (now.undo?.patchId === id) return done(id, 200)(body)
        if (baseVersionId !== base()) return fail(409, 'definition_changed')(body)
        if (!confirmed) return ok({ result: 'effect', effect: now.adding })(body)
        now.version += 1
        const label = named(column.label)
        const added: GridColumn = { path: FIELD, label, name: label, type: column.type }
        now.columns = [...LIFT_COLUMNS, added]
        now.undo = undoOf(id, false, column.label)
        return done(id)(body)
      }),
      [REVERT]: forWhom((body) => {
        const { id, patchId } = body as { readonly id: string; readonly patchId: string }
        if (patchId !== now.undo?.patchId) return fail(409, 'not_latest')(body)
        now.version += 1
        const { is } = now.undo
        if (is === 'archive') {
          const [last] = now.gone
          now.gone = now.gone.slice(1)
          now.undo = null
          return done(id, 201, last?.field)(body)
        }
        if (is === 'arrange') now.layout = layoutOf(now.columns)
        else if (is === 'rename') now.names = {}
        else now.columns = LIFT_COLUMNS
        now.undo = null
        return done(id, 201, is === 'rename' ? 'load' : FIELD)(body)
      }),
    },
  }
}

export const pass = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
})

export const all = (selector: string): readonly HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(selector),
]
export const panel = (): HTMLElement | null => document.querySelector('dialog.filter-panel[open]')
export const title = (): string => panel()?.querySelector('h2')?.textContent ?? ''
export const said = (): string => panel()?.textContent ?? ''
export const alert = (): string =>
  all('dialog.filter-panel [role="alert"]')
    .map((one) => one.textContent)
    .join('')
export const band = (): string => panel()?.querySelector('.design-band.is-done')?.textContent ?? ''
/** The rows of the list, each with what stands under its name. */
export const listed = (): readonly string[] =>
  all('.design-row').map((one) =>
    [...one.querySelectorAll('.design-words > span')]
      .map(({ textContent }) => textContent)
      .join(': '),
  )
export const grid = (): HTMLElement | null => getContainer().querySelector('[role="grid"]')
export const find = (name: string): HTMLElement | undefined =>
  all('button').findLast((one) => [one.textContent.trim(), one.ariaLabel].includes(name))
export const button = (name: string): HTMLElement => {
  const found = find(name)
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found
}
export const isShut = (name: string): boolean =>
  button(name).getAttribute('aria-disabled') === 'true'
export const labelled = (name: string): HTMLInputElement & HTMLSelectElement => {
  const label = all('dialog.filter-panel label').find(
    (one) => (one.querySelector('span')?.firstChild ?? one).textContent?.trim() === name,
  ) as HTMLLabelElement | undefined
  if (!label?.control) throw new Error(`no box "${name}"`)
  return label.control as HTMLInputElement & HTMLSelectElement
}
export const nameBox = (): HTMLInputElement => labelled('Sütunun adı')
export const press = (key: string): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
  })
}
export const escape = (): void => {
  act(() => {
    panel()?.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
}

export interface Site {
  readonly api: FakeApi
  readonly now: Now
}
export async function page(
  first: Partial<Now> = {},
  more: Readonly<Record<string, Handler>> = {},
): Promise<Site> {
  const { now, routes } = server(first)
  const api = await openShell(
    withMenu({
      disciplines: [],
      modules: [
        menuModule('lifts', 'Asansörler', null, [
          { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
        ]),
      ],
    }),
    { path: at('m/lifts'), routes: { ...routes, ...more } },
  )
  await act(() => vi.dynamicImportSettled())
  await pass(200)
  return { api, now }
}
export async function openPanel(...given: Parameters<typeof page>): Promise<Site> {
  const site = await page(...given)
  await click(button('Sütunlar'))
  await click(button('Tabloyu düzenle'))
  await act(() => vi.dynamicImportSettled())
  await pass(QUIET)
  return site
}
export async function fill(name = 'Boya', kind = 'Tarih'): Promise<void> {
  await click(button('Sütun ekle'))
  await pass(QUIET)
  type(nameBox(), name)
  await click(labelled(kind))
}
export async function toEffect(...given: Parameters<typeof page>): Promise<Site> {
  const site = await openPanel(...given)
  await fill()
  await click(button('Devam'))
  await pass(QUIET)
  return site
}
export const sent = ({ api }: Site, route = ADD): readonly Asked[] =>
  api.calledWith(route).map(({ body }) => body as Asked)
export const confirmedOf = (site: Site): readonly boolean[] =>
  sent(site).map((one) => one.confirmed)

export const comeBack = async (): Promise<void> => {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await pass(50)
}
