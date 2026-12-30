/**
 * What another arrangement of a card does, for the page that is read before it is saved (decision 0032, 7c). Worked out
 * from what whoever arranges it was told before and would be told after, and from nothing else: of what they do not see it
 * says nothing.
 */
import { jsonEqual } from '@qualitek/definition'
import type { Label } from '../access/column-names.ts'
import type { CompiledTable } from '../access/view-compile.ts'
import { fewestMoved } from '../arrange/moves.ts'
import type { Told, ToldBox, ToldField, ToldTab } from './card-design.ts'

/** The ids are those it has afterwards; of what is gone, that of the design. */
export interface NamedTab {
  readonly id: string
  /** Null: the first one, 'general'. */
  readonly label: Label | null
}
export interface NamedBox {
  readonly id: string
  /** Null: the page has the word for it ('rest', 'custom', 'parents'), or it has none. */
  readonly label: Label | null
  readonly tab: NamedTab
  /** It is on nobody's card, nor what is in it. */
  readonly off?: true
}
export interface NamedField {
  readonly name: string
  readonly label: Label
}
/** What was called something else. */
export type Renamed<T> = T & { readonly was: Label | null }

export interface ArrangeCardEffect {
  readonly kind: 'arrange_card'
  /** What a record of the type is called. */
  readonly label: Label
  readonly tabs: {
    readonly added: readonly NamedTab[]
    readonly removed: readonly NamedTab[]
    /** Only one that was given a name: with another name on its only box it keeps its own. */
    readonly renamed: readonly Renamed<NamedTab>[]
    /** As few as it can be; `after`: what it stands to the right of. */
    readonly moved: readonly (NamedTab & { readonly after: NamedTab | null })[]
  }
  readonly boxes: {
    readonly added: readonly NamedBox[]
    /** What was in it is among the fields that moved. */
    readonly removed: readonly NamedBox[]
    readonly renamed: readonly Renamed<NamedBox>[]
    /** To another tab, or within its own; `after` null: it is the first of its tab. */
    readonly moved: readonly (NamedBox & {
      readonly from: NamedTab
      readonly after: NamedBox | null
    })[]
    readonly closed: readonly NamedBox[]
    readonly opened: readonly NamedBox[]
  }
  readonly fields: {
    /** `from` and `to` are the same: it has another place in its box. */
    readonly moved: readonly (NamedField & { readonly from: NamedBox; readonly to: NamedBox })[]
    readonly hidden: readonly NamedField[]
    readonly shown: readonly (NamedField & { readonly to: NamedBox })[]
  }
  /** Of what was closed or hidden now: those no table of these records has a column of. */
  readonly withoutColumn: readonly NamedField[]
}

const keyOf = ({ key }: { readonly key: string }): string => key
const isSame = (one: Label | null, other: Label | null): boolean =>
  jsonEqual(one === null ? null : { ...one }, other === null ? null : { ...other })

const namedTab = ({ id, label }: ToldTab): NamedTab => ({ id, label })
const namedField = ({ name, label }: ToldField): NamedField => ({ name, label })

interface PlacedBox {
  readonly box: ToldBox
  readonly tab: ToldTab
  readonly named: NamedBox
}
const boxesOf = ({ tabs }: Told): readonly PlacedBox[] =>
  tabs.flatMap((tab) =>
    tab.boxes.map((box) => ({
      ...{ box, tab },
      named: {
        ...{ id: box.id, label: box.label, tab: namedTab(tab) },
        ...(box.isOff ? { off: true as const } : {}),
      },
    })),
  )

/** The keys that changed places among those that are in both. */
const movedAmong = (before: readonly string[], after: readonly string[]): ReadonlySet<string> =>
  new Set(
    fewestMoved(
      before.filter((key) => after.includes(key)),
      after.filter((key) => before.includes(key)),
    ),
  )

function tabEffect(before: Told, after: Told): ArrangeCardEffect['tabs'] {
  const was = new Map(before.tabs.map((tab) => [tab.key, tab]))
  const is = new Set(after.tabs.map(keyOf))
  const moved = movedAmong(before.tabs.map(keyOf), after.tabs.map(keyOf))
  return {
    added: after.tabs.filter(({ key }) => !was.has(key)).map(namedTab),
    removed: before.tabs.filter(({ key }) => !is.has(key)).map(namedTab),
    renamed: after.tabs.flatMap((tab) => {
      const old = was.get(tab.key)
      if (old === undefined || isSame(old.label, tab.label)) return []
      return [{ ...namedTab(tab), was: old.label }]
    }),
    moved: after.tabs.flatMap((tab, at) => {
      const left = after.tabs[at - 1]
      return moved.has(tab.key)
        ? [{ ...namedTab(tab), after: left === undefined ? null : namedTab(left) }]
        : []
    }),
  }
}

function boxEffect(before: Told, after: Told): ArrangeCardEffect['boxes'] {
  const [old, now] = [boxesOf(before), boxesOf(after)]
  const was = new Map(old.map((one) => [one.box.key, one]))
  const is = new Set(now.map(({ box }) => box.key))
  const movedInside = new Set(
    after.tabs.flatMap((tab) => {
      const same = before.tabs.find(({ key }) => key === tab.key)
      return [...movedAmong((same?.boxes ?? []).map(keyOf), tab.boxes.map(keyOf))]
    }),
  )
  const isNewlyOff = ({ box }: PlacedBox): boolean =>
    box.isOff && was.get(box.key)?.box.isOff !== true
  return {
    added: now.filter(({ box }) => !was.has(box.key)).map(({ named }) => named),
    removed: old.filter(({ box }) => !is.has(box.key)).map(({ named }) => named),
    renamed: now.flatMap(({ box, named }) => {
      const own = was.get(box.key)
      if (own === undefined || isSame(own.box.label, box.label)) return []
      return [{ ...named, was: own.box.label }]
    }),
    moved: now.flatMap(({ box, tab, named }, at) => {
      const own = was.get(box.key)
      if (own === undefined) return []
      if (own.tab.key === tab.key && !movedInside.has(box.key)) return []
      const left = now[at - 1]
      const beside = left !== undefined && left.tab.key === tab.key ? left.named : null
      return [{ ...named, from: own.named.tab, after: beside }]
    }),
    closed: now.filter(isNewlyOff).map(({ named }) => named),
    opened: now
      .filter(({ box }) => !box.isOff && was.get(box.key)?.box.isOff === true)
      .map(({ named }) => named),
  }
}

/** Where each field is; null: it is hidden. */
function placesOf(told: Told): ReadonlyMap<string, PlacedBox | null> {
  return new Map([
    ...told.hidden.map(({ name }) => [name, null] as const),
    ...boxesOf(told).flatMap((one) => one.box.fields.map(({ name }) => [name, one] as const)),
  ])
}

function fieldEffect(before: Told, after: Told): ArrangeCardEffect['fields'] {
  const was = placesOf(before)
  const inOrder = new Set(
    boxesOf(after).flatMap(({ box }) => {
      const old = boxesOf(before).find((one) => one.box.key === box.key)?.box.fields ?? []
      return [
        ...movedAmong(
          old.map(({ name }) => name),
          box.fields.map(({ name }) => name),
        ),
      ]
    }),
  )
  const isAt = boxesOf(after).flatMap((to) => to.box.fields.map((field) => ({ field, to })))
  return {
    moved: isAt.flatMap(({ field, to }) => {
      const from = was.get(field.name)
      if (from == null) return []
      if (from.box.key === to.box.key && !inOrder.has(field.name)) return []
      return [{ ...namedField(field), from: from.named, to: to.named }]
    }),
    hidden: after.hidden.filter(({ name }) => was.get(name) !== null).map(namedField),
    shown: isAt
      .filter(({ field }) => was.get(field.name) === null)
      .map(({ field, to }) => ({ ...namedField(field), to: to.named })),
  }
}

/** The names that stand on nobody's card. */
const awayIn = (told: Told): ReadonlySet<string> =>
  new Set([...placesOf(told)].filter(([, at]) => at?.box.isOff !== false).map(([name]) => name))

/** `tables`: of the records of the type. Null: it is as it was. */
export function arrangeEffect(
  label: Label,
  before: Told,
  after: Told,
  tables: readonly CompiledTable[],
): ArrangeCardEffect | null {
  const [tabs, boxes] = [tabEffect(before, after), boxEffect(before, after)]
  const fields = fieldEffect(before, after)
  const isAsItWas = [tabs, boxes, fields].every((part) =>
    Object.values(part).every((list: readonly unknown[]) => list.length === 0),
  )
  if (isAsItWas) return null
  const [wasAway, isAway] = [awayIn(before), awayIn(after)]
  const newlyHidden = new Set(fields.hidden.map(({ name }) => name))
  const columns = new Set(tables.flatMap((table) => table.columns.map(({ path }) => path)))
  const all = [...boxesOf(after).flatMap(({ box }) => box.fields), ...after.hidden]
  const withoutColumn = all.filter(
    ({ name, paths }) =>
      isAway.has(name) &&
      (!wasAway.has(name) || newlyHidden.has(name)) &&
      paths !== null &&
      !paths.some((path) => columns.has(path)),
  )
  return {
    ...{ kind: 'arrange_card', label, tabs, boxes, fields },
    withoutColumn: withoutColumn.map(namedField),
  }
}
