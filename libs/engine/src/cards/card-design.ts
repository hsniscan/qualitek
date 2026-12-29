/**
 * How the card of a type is arranged, as whoever arranges it for everybody is told it (decision 0032, 7c): only what is
 * drawn for them. What is closed to them, what is not drawn yet and what was taken away is not told, neither its name nor
 * that there is something: what is numbered is numbered among what is told.
 */
import type { JsonObject } from '@qualitek/definition'
import type { Label } from '../access/column-names.ts'
import type { Runs } from '../access/readiness.ts'
import type { Access } from '../access/types.ts'
import { sharedOf } from './boxes.ts'
import type { Shared } from './boxes.ts'
import { readerOf } from './fields.ts'
import { arrangedTabs } from './layout.ts'
import type { ArrangedBox, ArrangedCard, CardBox } from './types.ts'
import { isOpenBox, wholeCard } from './whole-card.ts'
import type { CardNames, WholeCard } from './whole-card.ts'

export interface DesignField {
  /** As a request names it: 'note', 'iso.revision', 'group:sides'. */
  readonly name: string
  readonly label: Label
  /** Moved as a whole, in a box of its own. */
  readonly table?: true
  /** Added in the project: it goes back to 'custom', everything else to 'rest'. */
  readonly custom?: true
}
export interface DesignBox {
  /** A number in turn as long as the box is written nowhere: a request names it by this one, and keeps no other. */
  readonly id: string
  /** Null: the page has the word for it ('rest', 'custom', 'parents'), or it has none. */
  readonly label: Label | null
  /** Closed for everybody. */
  readonly off?: true
  /** In 'rest' and 'custom' in the order of the table, whatever a request says. */
  readonly fields: readonly DesignField[]
}
export interface DesignTab {
  readonly id: string
  /** Null: the first one, 'general'. */
  readonly label: Label | null
  readonly boxes: readonly DesignBox[]
}
export interface CardDesign {
  readonly tabs: readonly DesignTab[]
  readonly hidden: readonly DesignField[]
}

// ----------------------------------------------------------------------------- with what the change needs of it
export interface ToldField extends DesignField {
  /** What it is as columns of a table; null: a list of linked records, which is none. */
  readonly paths: readonly string[] | null
}
export interface ToldBox {
  /** That of the whole card. */
  readonly key: string
  readonly id: string
  readonly label: Label | null
  readonly isOff: boolean
  readonly fields: readonly ToldField[]
}
export interface ToldTab {
  readonly key: string
  readonly id: string
  readonly label: Label | null
  readonly boxes: readonly ToldBox[]
}
export interface Told {
  readonly tabs: readonly ToldTab[]
  readonly hidden: readonly ToldField[]
}

/** The columns of tables that show what is in the box. */
function pathsIn(box: CardBox): readonly string[] | null {
  switch (box.kind) {
    case 'group':
      return box.rows.flatMap(({ item }) => box.columns.map(({ path }) => `${item}.${path}`))
    case 'rows':
      return [box.field]
    case 'places':
      return [box.field, ...box.fields.map(({ path }) => path)]
    case 'linked':
    case 'history':
      return null
    default:
      return box.fields.map(({ path }) => path)
  }
}

const twelve = (n: number): string => n.toString(16).padStart(12, '0')
/** Gives what has no id yet a number, passing over those that are told already. */
function numbering(prefix: string, ids: readonly (string | null)[]): (id: string | null) => string {
  const told = new Set(ids)
  let n = 0
  return (id) => {
    if (id !== null) return id
    do n += 1
    while (told.has(`${prefix}_${twelve(n)}`))
    return `${prefix}_${twelve(n)}`
  }
}

/** `shared`: of the person, and of nobody else yet: it hands out every column once. */
export function toldOf(shared: Shared, { tabs, hidden }: WholeCard, names: CardNames): Told {
  const { parts } = shared.card
  // everything open and without a name: then a box says what is in it, and a table what it is called by itself
  const open = (id: string, own: readonly string[]): ArrangedBox => ({
    ...{ id, label: null, isOff: false },
    entries: own.flatMap((name) => names.entryOf(name) ?? []),
  })
  const hiddenAt = (n: number): string => `hidden ${String(n)}`
  const card: ArrangedCard = {
    tabs: [
      ...tabs.map(({ key, boxes }) => ({
        ...{ id: key, label: null },
        boxes: boxes.map((box) => open(box.key, box.names)),
      })),
      { id: 'hidden', label: null, boxes: hidden.map((name, n) => open(hiddenAt(n), [name])) },
    ],
    hidden: [],
  }
  const drawn = new Map(
    arrangedTabs(shared, card).tabs.flatMap(({ boxes }) => boxes.map((box) => [box.id, box])),
  )
  /** `name`: of the table, when it is one. */
  const fieldsIn = (key: string, name: string | undefined): readonly ToldField[] => {
    const box = drawn.get(key)
    if (box === undefined) return []
    if (box.kind === 'facts')
      return box.fields.map(({ path, label }) => {
        const isCustom = parts.some((part) => part.name === path && part.isCustom)
        return { name: path, label, paths: [path], ...(isCustom ? { custom: true as const } : {}) }
      })
    return name === undefined
      ? []
      : [{ name, label: box.label ?? {}, paths: pathsIn(box), table: true as const }]
  }
  const told = tabs.map((tab) => ({
    ...tab,
    boxes: tab.boxes
      .map((box) => ({ ...box, fields: fieldsIn(box.key, box.names[0]) }))
      .filter(({ id, fields }) => isOpenBox(id) || fields.length > 0),
  }))
  const shown = told.filter(({ boxes }) => boxes.length > 0)
  const tabId = numbering(
    'tab',
    shown.map(({ id }) => id),
  )
  const boxId = numbering(
    'box',
    shown.flatMap(({ boxes }) => boxes.map(({ id }) => id)),
  )
  const labelOf = ({ label, fields: [first] }: Pick<ToldBox, 'label' | 'fields'>): Label | null =>
    label ?? (first?.table === true ? first.label : null)
  return {
    tabs: shown.map(({ key, id, label, boxes }): ToldTab => {
      const [first] = boxes
      const own = id === 'general' || first === undefined ? null : (label ?? labelOf(first))
      return {
        ...{ key, id: tabId(id), label: own },
        boxes: boxes.map((box) => ({
          ...{ key: box.key, id: boxId(box.id), label: labelOf(box) },
          ...{ isOff: box.isOff, fields: box.fields },
        })),
      }
    }),
    hidden: hidden.flatMap((name, n) => fieldsIn(hiddenAt(n), name)),
  }
}

const designField = ({ name, label, table, custom }: ToldField): DesignField => ({
  ...{ name, label },
  ...(table === undefined ? {} : { table }),
  ...(custom === undefined ? {} : { custom }),
})

/**
 * What an arrangement of the card for everybody is begun from. Null: this person reads no record of the type, or there is
 * no such type. `access`: of `definition`.
 */
export function cardDesign(
  definition: JsonObject,
  access: Access,
  type: string,
  runs?: Runs,
): CardDesign | null {
  const reader = readerOf(access, type, runs)
  const shared = reader && sharedOf({ ...reader, writer: null })
  const found = shared && wholeCard(definition, access.compiled, type)
  if (!shared || !found) return null
  const { tabs, hidden } = toldOf(shared, found.whole, found.names)
  return {
    tabs: tabs.map(({ id, label, boxes }) => ({
      ...{ id, label },
      boxes: boxes.map((box) => ({
        ...{ id: box.id, label: box.label },
        ...(box.isOff ? { off: true as const } : {}),
        fields: box.fields.map(designField),
      })),
    })),
    hidden: hidden.map(designField),
  }
}
