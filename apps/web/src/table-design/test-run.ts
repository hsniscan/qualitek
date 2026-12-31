import { vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type {
  AddedColumn,
  AppliedColumn,
  ColumnPage,
  OpenColumn,
  RenamedColumn,
  ArchivedColumns,
  ArrangedColumns,
  OptionsAsked,
  OptionsChanged,
  PlacesAsked,
  PlacesChanged,
  RenameEffect,
  StandingColumn,
  TableDesign,
} from '../api/views-client.ts'
import { AS_DEFINED, type Arrangement } from '../grid/columns/arrangement.ts'
import type { Label } from '../grid/types.ts'
import { named } from '../test/fixtures.ts'
import { createDesignRun } from './design-run.ts'
import type { DesignRun, DesignSeen } from './design-state.ts'
import { draftOf, layoutAfter, movesIn } from './layout-draft.ts'
import {
  applied,
  arrangeEffect,
  DESIGN,
  EFFECT,
  GONE,
  LIFT_COLUMNS,
  optionsEffect,
  groupEffect,
  PLACES,
  placesEffect,
  standing,
  undoOf,
  yes,
  type Archived,
} from './test-design.ts'

// "Tabloyu düzenle" without its looks, over a server that does as it is asked unless a test says what it answers.

export interface Asked {
  readonly id: string
  readonly baseVersionId: string
  readonly column: object
  readonly confirmed: boolean
  readonly open?: readonly OpenColumn[]
}
export interface AskedName {
  readonly id: string
  readonly baseVersionId: string
  readonly field: string
  readonly label: string
  readonly confirmed: boolean
}
export interface AskedStanding {
  readonly id: string
  readonly baseVersionId: string
  readonly field: string
  readonly label?: string
  readonly confirmed: boolean
}
export interface AskedLayout {
  readonly id: string
  readonly baseVersionId: string
  readonly order: readonly string[]
  readonly hidden: readonly string[]
  readonly confirmed: boolean
}
export interface AskedOptions extends OptionsAsked {
  readonly id: string
  readonly baseVersionId: string
  readonly field: string
  readonly confirmed: boolean
}
export interface AskedPlaces extends PlacesAsked {
  readonly id: string
  readonly baseVersionId: string
  readonly field: string
  readonly confirmed: boolean
}
export interface World {
  readonly placed: AskedPlaces[]
  readonly placings: ApiResult<PlacesChanged>[]
  /** What was asked for in a group. */
  readonly grouped: (Omit<Asked, 'column'> & { readonly group: string; readonly column: object })[]
  readonly optioned: AskedOptions[]
  readonly optionings: ApiResult<OptionsChanged>[]
  readonly run: DesignRun
  readonly added: Asked[]
  readonly renamed: AskedName[]
  readonly removed: AskedStanding[]
  readonly returned: AskedStanding[]
  readonly arranged: AskedLayout[]
  readonly arranges: ApiResult<ArrangedColumns>[]
  /** How the person has the table on their own screen. */
  readonly own: { arrangement: Arrangement }
  /** How often the list of those taken away was read. */
  readonly archiveReads: () => number
  /** Of which columns the page was asked for. */
  readonly columns: { readonly baseVersionId: string; readonly field: string }[]
  readonly reverted: { readonly id: string; readonly patchId: string }[]
  /** How often the table was told that it is another one. */
  readonly changes: () => number
  readonly reads: () => number
  /** How often it was said that somebody else is here. */
  readonly others: () => number
  /** What comes next, in turn; then the usual answer. */
  readonly designs: (ApiResult<TableDesign> | Promise<ApiResult<TableDesign>>)[]
  readonly adds: ApiResult<AddedColumn>[]
  readonly reverts: ApiResult<AppliedColumn>[]
  readonly pages: (ApiResult<ColumnPage> | Promise<ApiResult<ColumnPage>>)[]
  readonly renames: ApiResult<RenamedColumn>[]
  readonly archives: ApiResult<StandingColumn>[]
  readonly restores: ApiResult<StandingColumn>[]
  readonly lists: (ApiResult<ArchivedColumns> | Promise<ApiResult<ArchivedColumns>>)[]
}

/** What the page of the load shows. */
export const PAGE: ColumnPage = {
  ...{ field: 'load', label: named('Yük'), type: 'number', unit: 'kg', isCustom: false },
  ...{ sees: EFFECT.sees, filled: 312, removal: { isAllowed: true, places: [] } },
}
/** A name that was given is the same in every language of the project. */
export const everywhere = (name: string): Label => ({ tr: name, en: name })
export const nameEffect = (label: string, more: Partial<RenameEffect> = {}): RenameEffect => ({
  ...{ kind: 'rename', label: everywhere(label), was: named('Yük') },
  ...{ tables: [named('Asansör listesi')], endsInstallUndo: false },
  ...more,
})

const effect: ApiResult<AddedColumn> = yes({ result: 'effect', effect: EFFECT })
const done = (id: string): ApiResult<AddedColumn> => yes({ result: 'applied', change: applied(id) })

/** `gone`: what was taken away before. */
export function world(
  at: string | null = 'load',
  before: readonly Archived[] = [],
  of = DESIGN,
): World {
  let [changes, reads, others, archiveReads] = [0, 0, 0, 0]
  const [removed, returned]: [AskedStanding[], AskedStanding[]] = [[], []]
  const [archives, restores]: [World['archives'], World['restores']] = [[], []]
  const lists: World['lists'] = []
  /** Those that were taken away, as the server has them. */
  let gone = before
  /** What can be taken back by now, as the server has it. */
  let undo: TableDesign['undo'] = null
  const designs: World['designs'] = []
  const adds: World['adds'] = []
  const reverts: World['reverts'] = []
  const [pages, renames]: [World['pages'], World['renames']] = [[], []]
  const renamed: AskedName[] = []
  const asked: World['columns'][number][] = []
  const [arranged, arranges]: [AskedLayout[], World['arranges']] = [[], []]
  const [optioned, optionings]: [AskedOptions[], World['optionings']] = [[], []]
  const [placed, placings]: [AskedPlaces[], World['placings']] = [[], []]
  const grouped: World['grouped'][number][] = []
  const own: World['own'] = { arrangement: AS_DEFINED }
  /** As the server has them. */
  let { columns } = of
  let { layout } = of
  const added: Asked[] = []
  const reverted: { readonly id: string; readonly patchId: string }[] = []
  const run = createDesignRun({
    read: () => {
      reads += 1
      return Promise.resolve(
        designs.shift() ?? yes({ ...of, columns, layout, undo, archived: gone.length }),
      )
    },
    add: (asked) => {
      added.push(asked)
      const told = adds.shift()
      if (told !== undefined) return Promise.resolve(told)
      if (!asked.confirmed) return Promise.resolve(effect)
      undo = undoOf(asked.id)
      return Promise.resolve(done(asked.id))
    },
    column: (one) => {
      asked.push(one)
      const usual = one.field === 'crew' ? PLACES : { ...PAGE, field: one.field }
      return Promise.resolve(pages.shift() ?? yes(usual))
    },
    rename: (one) => {
      renamed.push(one)
      const told = renames.shift()
      if (told !== undefined) return Promise.resolve(told)
      const { id, field, label, confirmed } = one
      if (!confirmed) return Promise.resolve(yes({ result: 'effect', effect: nameEffect(label) }))
      columns = columns.map((now) =>
        now.field === field ? { ...now, label: everywhere(label) } : now,
      )
      undo = { ...undoOf(id), is: 'rename', label: everywhere(label), was: named('Yük') }
      return Promise.resolve(yes({ result: 'applied', change: applied(id, { field }) }))
    },
    archive: (one) => {
      removed.push(one)
      const told = archives.shift()
      if (told !== undefined) return Promise.resolve(told)
      const { id, field, confirmed } = one
      if (!confirmed) return Promise.resolve(yes({ result: 'effect', effect: standing('archive') }))
      const label = columns.find((now) => now.field === field)?.label ?? {}
      columns = columns.filter((now) => now.field !== field)
      gone = [{ ...GONE, field, label }, ...gone]
      undo = { ...undoOf(id), is: 'archive', label }
      return Promise.resolve(yes({ result: 'applied', change: applied(id, { field }) }))
    },
    archived: () => {
      archiveReads += 1
      const usual = yes({ baseVersionId: 'version-1', columns: [...gone] })
      return Promise.resolve(lists.shift() ?? usual)
    },
    restore: (one) => {
      returned.push(one)
      const told = restores.shift()
      if (told !== undefined) return Promise.resolve(told)
      const { id, field, label: name, confirmed } = one
      const effect = standing('restore', { label: named('Hız') })
      if (!confirmed) return Promise.resolve(yes({ result: 'effect', effect }))
      const label =
        name === undefined
          ? (gone.find((now) => now.field === field)?.label ?? {})
          : everywhere(name)
      gone = gone.filter((now) => now.field !== field)
      columns = [...columns, { field, place: field, label }]
      undo = { ...undoOf(id), is: 'restore', label }
      return Promise.resolve(yes({ result: 'applied', change: applied(id, { field }) }))
    },
    arrange: (one) => {
      arranged.push(one)
      const told = arranges.shift()
      if (told !== undefined) return Promise.resolve(told)
      const { id, order, hidden, taken = [], confirmed } = one
      const named = (paths: readonly string[]): TableDesign['layout']['columns'] =>
        layout.columns.filter(({ path }) => paths.includes(path))
      const moved = named([...movesIn(layout, { order, hidden, taken }).blocks])
      const before = draftOf(layout).hidden
      const effect = arrangeEffect({
        moved: moved.map((column) => ({ ...column, after: null })),
        hidden: named(hidden.filter((path) => !before.includes(path))),
        shown: named(before.filter((path) => !hidden.includes(path))),
      })
      if (!confirmed) return Promise.resolve(yes({ result: 'effect', effect }))
      layout = layoutAfter(layout, { order, hidden })
      const { moved: m, hidden: h, shown } = effect
      const counts = { moved: m.length, hidden: h.length, shown: shown.length }
      undo = { ...undoOf(id), is: 'arrange', label: {}, counts }
      return Promise.resolve(yes({ result: 'applied', change: applied(id, { field: '' }) }))
    },
    options: (one) => {
      optioned.push(one)
      const told = optionings.shift()
      if (told !== undefined) return Promise.resolve(told)
      const { id, field, confirmed } = one
      if (!confirmed) return Promise.resolve(yes({ result: 'effect', effect: optionsEffect() }))
      undo = { ...undoOf(id), is: 'options', label: named('Yük') }
      return Promise.resolve(yes({ result: 'applied', change: applied(id, { field }) }))
    },
    places: (one) => {
      placed.push(one)
      const told = placings.shift()
      if (told !== undefined) return Promise.resolve(told)
      const { id, field, confirmed } = one
      if (!confirmed) return Promise.resolve(yes({ result: 'effect', effect: placesEffect() }))
      undo = { ...undoOf(id), is: 'places', label: named('Ekip') }
      return Promise.resolve(yes({ result: 'applied', change: applied(id, { field }) }))
    },
    addToGroup: (one) => {
      grouped.push(one)
      const told = adds.shift()
      if (told !== undefined) return Promise.resolve(told)
      if (!one.confirmed) return Promise.resolve(yes({ result: 'effect', effect: groupEffect() }))
      undo = undoOf(one.id)
      const change = applied(one.id, { field: 'parts.field_0a1b2c3d4e5f' })
      return Promise.resolve(yes({ result: 'applied', change }))
    },
    revert: (asked) => {
      reverted.push(asked)
      const told = reverts.shift()
      if (told !== undefined) return Promise.resolve(told)
      const { is, was } = undo ?? {}
      if (is === 'arrange') layout = of.layout
      if (is === 'rename')
        columns = columns.map((now) =>
          now.field === 'load' ? { ...now, label: was ?? now.label } : now,
        )
      undo = null
      const field = is === 'rename' ? { field: 'load' } : {}
      return Promise.resolve(yes(applied(asked.id, { versionId: 'version-3', ...field })))
    },
    nameOf: ({ label }) => label['tr'] ?? '',
    columns: () => LIFT_COLUMNS,
    arrangement: () => own.arrangement,
    at,
    onChanged: () => {
      changes += 1
    },
    onOtherPerson: () => {
      others += 1
    },
  })
  return {
    ...{ run, added, reverted, designs, adds, reverts },
    ...{ renamed, columns: asked, pages, renames, removed, returned, archives, restores, lists },
    ...{ arranged, arranges, own, optioned, optionings },
    ...{ placed, placings, grouped },
    archiveReads: () => archiveReads,
    ...{ changes: () => changes, reads: () => reads, others: () => others },
  }
}

/** Long enough for every wait and for asking once more. */
export const LONG = 60_000
export const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

export async function opened(given: World = world()): Promise<World> {
  given.run.open()
  await settle()
  return given
}
export const at = ({ run }: World): Pick<DesignSeen, 'stage' | 'work' | 'said'> => {
  const { stage, work, said } = run.seen()
  return { stage, work, said }
}
