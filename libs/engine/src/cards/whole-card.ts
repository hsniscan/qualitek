/**
 * How the card of a type is arranged, with everything there is of it (decision 0032, 7c): what is written, or the ready
 * card, with a place for every table. From here whoever arranges it is told their part (card-design.ts), and to this what
 * they ask for is written back (arrange-card.ts). None of it goes into an answer.
 */
import { accessModel, setIn } from '@qualitek/definition'
import type { CardLayout, JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { Label } from '../access/column-names.ts'
import { effectiveAccess } from '../access/effective.ts'
import type { AccessPerson, CompiledAccess } from '../access/types.ts'
import { sharedOf, takeEntry } from './boxes.ts'
import type { Shared } from './boxes.ts'
import { compileCards } from './compile.ts'
import { readerOf } from './fields.ts'
import { readyLayout } from './layout.ts'
import type { CardEntry, CardPart } from './types.ts'

export interface WholeBox {
  /** By which it is known while a change is worked out; the id is that of the definition. */
  readonly key: string
  /** Null: it is written nowhere yet. */
  readonly id: string | null
  readonly label: Label | null
  readonly isOff: boolean
  /** Plain fields, or one table alone. In 'rest' and 'custom' only what would not stand there by itself. */
  readonly names: readonly string[]
}
export interface WholeTab {
  readonly key: string
  readonly id: string | null
  readonly label: Label | null
  readonly boxes: readonly WholeBox[]
}
export interface WholeCard {
  readonly tabs: readonly WholeTab[]
  readonly hidden: readonly string[]
}

export type OpenBox = 'rest' | 'custom'
/** What the names of a card are, today. */
export interface CardNames {
  /** Undefined: nothing of today, as the name of a column that was taken away. */
  readonly entryOf: (name: string) => CardEntry | undefined
  /** It has a box of its own. */
  readonly isTable: (name: string) => boolean
  /** Where it stands when it is written nowhere; null: nowhere, or it is a table. */
  readonly homeOf: (name: string) => OpenBox | null
}

export interface CardSize {
  readonly tabs: number
  readonly boxes: number
  readonly names: number
}
/** As much as a definition takes (`card_layout` in the schema and its check). */
export const DOCUMENT_LIMITS: CardSize = { tabs: 60, boxes: 200, names: 800 }

const SEES_ALL: AccessPerson = {
  ...{ accountOwner: true, isMember: false, roleKeys: [], partyId: null, people: 'owner' },
}
/** Their ids are not of the project that arranges the card. */
const FIXED = ['general', 'parents', 'rest', 'custom']
export const isOpenBox = (id: string | null): id is OpenBox => id === 'rest' || id === 'custom'

const nameOfPart = ({ kind, name }: CardPart): string => (kind === 'group' ? `group:${name}` : name)

/** The names as the card itself reads them: each is written in a box of its own, and the card compiled with that. */
function entriesOf(
  definition: JsonObject,
  compiled: CompiledAccess,
  type: string,
  names: readonly string[],
): ReadonlyMap<string, CardEntry> {
  const boxes = names.map((name) => ({ id: name, fields: [name] }))
  const probe = { tabs: [{ id: 'general', boxes }], hidden: [] }
  const model = { ...accessModel(definition), steps: compiled.steps }
  const card = compileCards(
    setIn(definition, ['record_types', type, 'card_layout'], probe),
    model,
    compiled,
  ).get(type)
  return new Map(
    (card?.layout?.tabs ?? []).flatMap(({ boxes: read }) =>
      read.flatMap(({ id, entries: [entry] }) => (entry === undefined ? [] : [[id, entry]])),
    ),
  )
}

function namesOf({ card }: Shared, entries: ReadonlyMap<string, CardEntry>): CardNames {
  const partOf = (name: string): CardPart | undefined => {
    const entry = entries.get(name)
    return entry?.is === 'part' ? card.parts.find((part) => part.name === entry.name) : undefined
  }
  return {
    entryOf: (name) => entries.get(name),
    isTable: (name) => {
      const entry = entries.get(name)
      if (entry === undefined) return name.startsWith('group:')
      return entry.is === 'linked' || (entry.is === 'part' && partOf(name)?.kind !== 'fact')
    },
    homeOf: (name) => {
      const part = partOf(name)
      if (part?.kind !== 'fact') return null
      return part.isCustom ? 'custom' : 'rest'
    },
  }
}

/** A table that is written in no box of its own, or nowhere: it stands under the box it was drawn under. */
const tableBox = (name: string, isOff: boolean): WholeBox => ({
  ...{ key: `table ${name}`, id: null, label: null, isOff, names: [name] },
})

/** Each box with plain fields or with one table. */
function apart(box: WholeBox, { isTable }: CardNames): readonly WholeBox[] {
  const tables = box.names.filter(isTable)
  const plain = box.names.filter((name) => !isTable(name))
  const isPlain = plain.length > 0 || tables.length === 0 || isOpenBox(box.id)
  const names = isPlain ? plain : tables.slice(0, 1)
  return [
    { ...box, names },
    ...tables.slice(isPlain ? 0 : 1).map((name) => tableBox(name, box.isOff)),
  ]
}

/** Null: there is no such type. `compiled`: that of `definition`. */
export function wholeCard(
  definition: JsonObject,
  compiled: CompiledAccess,
  type: string,
): { readonly whole: WholeCard; readonly names: CardNames } | null {
  const reader = readerOf(effectiveAccess(compiled, SEES_ALL), type)
  const shared = reader && sharedOf({ ...reader, writer: null, isWhole: true })
  const written = get(get(get(definition, 'record_types'), type), 'card_layout')
  const layout =
    written === undefined ? readyLayout(compiled, type) : (written as unknown as CardLayout)
  if (shared === null || layout === null) return null
  const listed = [
    ...layout.hidden,
    ...layout.tabs.flatMap(({ boxes }) => boxes.flatMap(({ fields }) => fields)),
  ]
  const all = new Set([...listed, ...shared.card.parts.map(nameOfPart)])
  const entries = entriesOf(definition, compiled, type, [...all])
  const names = namesOf(shared, entries)

  // the tables no name has all of
  for (const name of new Set(listed)) {
    const entry = entries.get(name)
    if (entry !== undefined) takeEntry(shared, entry)
  }
  const left = shared.card.parts.filter(
    (part) => part.kind !== 'fact' && shared.take(part).length > 0,
  )
  const idOf = (id: string): string | null =>
    written === undefined && !FIXED.includes(id) ? null : id
  // a name counts once: what is hidden is hidden, whatever box has it too
  const seen = new Set(layout.hidden)
  const tabs = layout.tabs.map(({ id: tab, label: called, boxes }): WholeTab => ({
    ...{ key: tab, id: idOf(tab), label: called ?? null },
    boxes: boxes.flatMap(({ id, label, off, fields }) => {
      const own = fields.filter((name) => !seen.has(name) && names.homeOf(name) !== id)
      for (const name of fields) seen.add(name)
      const box = { key: id, id: idOf(id), label: label ?? null, isOff: off === true, names: own }
      const under = left.filter(({ isCustom }) => id === (isCustom ? 'custom' : 'rest'))
      return [
        ...apart(box, names).filter((one) => one.names.length > 0 || isOpenBox(one.id)),
        ...under.map((part) => tableBox(nameOfPart(part), box.isOff)),
      ]
    }),
  }))
  return {
    names,
    whole: {
      tabs: tabs.filter(({ id, boxes }) => id === 'general' || boxes.length > 0),
      hidden: layout.hidden,
    },
  }
}

// ----------------------------------------------------------------------------- written back
/** Without the last of what `mayGo` lets go, as long as there are more than `most`. */
function without<T>(all: readonly T[], most: number, mayGo: (one: T) => boolean): readonly T[] {
  const over = Math.max(0, all.length - most)
  const gone = new Set(over === 0 ? [] : all.filter(mayGo).slice(-over))
  return all.filter((one) => !gone.has(one))
}

/**
 * As much of it as a definition takes: where there is too much, the last of the names that are nothing today go. What is
 * there and only closed to whoever arranges the card never does.
 */
export function fitted(
  { tabs, hidden }: WholeCard,
  { entryOf }: Pick<CardNames, 'entryOf'>,
  limits: CardSize,
): WholeCard {
  const isGone = (name: string): boolean => entryOf(name) === undefined
  const isEmpty = ({ id, names }: WholeBox): boolean => !isOpenBox(id) && names.every(isGone)
  const boxes = new Set(
    without(
      tabs.flatMap((tab) => tab.boxes),
      limits.boxes,
      isEmpty,
    ),
  )
  const kept = without(
    tabs.map((tab) => ({ ...tab, boxes: tab.boxes.filter((box) => boxes.has(box)) })),
    limits.tabs,
    (tab) => tab.id !== 'general' && tab.boxes.every(isEmpty),
  )
  const all = [...kept.flatMap((tab) => tab.boxes.flatMap(({ names }) => names)), ...hidden]
  const names = new Set(without(all, limits.names, isGone))
  return {
    tabs: kept
      .map((tab) => ({
        ...tab,
        boxes: tab.boxes
          .map((box) => ({ ...box, names: box.names.filter((name) => names.has(name)) }))
          .filter((box) => isOpenBox(box.id) || box.names.length > 0),
      }))
      .filter((tab) => tab.id === 'general' || tab.boxes.length > 0),
    hidden: hidden.filter((name) => names.has(name)),
  }
}

/** As the definition writes it: everything has its id by now. */
export function layoutOf({ tabs, hidden }: WholeCard): JsonObject {
  const own = (id: string | null, label: Label | null): JsonObject => ({
    ...(id === null ? {} : { id }),
    ...(label === null ? {} : { label }),
  })
  return {
    tabs: tabs.map(({ id, label, boxes }) => ({
      ...own(id, label),
      boxes: boxes.map((box) => ({
        ...own(box.id, box.label),
        ...(box.isOff ? { off: true } : {}),
        fields: box.names,
      })),
    })),
    hidden,
  }
}
