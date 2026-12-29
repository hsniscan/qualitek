import type { DesignField } from '../api/card-design-client.ts'
import {
  boxCount,
  boxesIn,
  chosenOf,
  fieldsIn,
  isOpenBox,
  isTable,
  MOST_BOXES,
  namesOf,
  newBox,
  REST,
  withMoved,
  wrongAmong,
  type Arrangeable,
  type CardDraft,
  type DraftBox,
  type WrongNaming,
} from './card-draft.ts'
import { withTaken } from './moved-boxes.ts'

// What somebody does to a box as a whole (decision 0032, 7c, Parça B): what it is called, which tab it is in and where
// there, whether it is closed for everybody, what is in it, and whether it is there at all.

const boxOf = (draft: CardDraft, key: string): DraftBox | undefined =>
  boxesIn(draft).find((box) => box.key === key)
const tabWith = (draft: CardDraft, key: string): CardDraft['tabs'][number] | undefined =>
  draft.tabs.find(({ boxes }) => boxes.some((box) => box.key === key))

/** What stands in the tab beside this box, from the top. */
export const besideIn = (draft: CardDraft, tab: string, but: string | null): readonly DraftBox[] =>
  draft.tabs.find(({ key }) => key === tab)?.boxes.filter(({ key }) => key !== but) ?? []
/** What a box stands under when nobody has said where: at the end of its tab, above "Öteki bilgiler" in the first one. */
export function lastPlace(draft: CardDraft, tab: string, but: string | null): string | null {
  const keys = besideIn(draft, tab, but).map(({ key }) => key)
  const rest = keys.indexOf(REST)
  return (rest === -1 ? keys.at(-1) : keys[rest - 1]) ?? null
}
/** What it stands under now; null: it is the first of its tab. */
function placeOf(draft: CardDraft, key: string): string | null {
  const boxes = tabWith(draft, key)?.boxes ?? []
  return boxes[boxes.findIndex((box) => box.key === key) - 1]?.key ?? null
}

// ----------------------------------------------------------------------------- what is done to it
/** Into this tab, under that box; `after` null: as its first one. Where it is there already nobody has moved it. */
export function withPlaced(
  design: Arrangeable,
  draft: CardDraft,
  key: string,
  tab: string,
  after: string | null,
): CardDraft {
  const box = boxOf(draft, key)
  if (box === undefined || !draft.tabs.some((one) => one.key === tab)) return draft
  if (tabWith(draft, key)?.key === tab && placeOf(draft, key) === after) return draft
  const tabs = draft.tabs.map((one) => {
    const others = one.boxes.filter((other) => other.key !== key)
    const at = others.findIndex((other) => other.key === after) + 1
    return { ...one, boxes: one.key === tab ? others.toSpliced(at, 0, box) : others }
  })
  return withTaken(design, { ...draft, tabs }, key)
}
const withPart = (draft: CardDraft, key: string, part: Partial<DraftBox>): CardDraft => ({
  ...draft,
  tabs: draft.tabs.map((tab) => ({
    ...tab,
    boxes: tab.boxes.map((box) => (box.key === key ? { ...box, ...part } : box)),
  })),
})
/** `name` null: what the design calls it. */
export const withName = (draft: CardDraft, key: string, name: string | null): CardDraft =>
  withPart(draft, key, { name })
/** "Ek alanlar" is never closed: what is added in the project is seen there, whatever else is closed. */
export const withOff = (draft: CardDraft, key: string, isOff: boolean): CardDraft =>
  key === 'custom' ? draft : withPart(draft, key, { isOff })

/** A place in a tab. */
export interface Place {
  readonly tab: string
  /** How many of the others there stand over it. */
  readonly at: number
}
interface Ordered {
  readonly key: string
}
/** The two that are always there are in the first tab, and stay in it. */
const mayGo = (draft: CardDraft, key: string, tab: string): boolean =>
  !isOpenBox(key) || tabWith(draft, key)?.key === tab

/**
 * One up or one down from where it is among these tabs, and past the end of its own into the one beside that; null: there
 * is nothing to go past.
 */
export function nextPlace(
  tabs: readonly (Ordered & { readonly boxes: readonly Ordered[] })[],
  key: string,
  way: -1 | 1,
): Place | null {
  const n = tabs.findIndex(({ boxes }) => boxes.some((box) => box.key === key))
  const [tab, beside] = [tabs[n], isOpenBox(key) ? undefined : tabs[n + way]]
  if (tab === undefined) return null
  const at = tab.boxes.findIndex((box) => box.key === key) + way
  if (tab.boxes[at] !== undefined) return { tab: tab.key, at }
  return beside === undefined ? null : { tab: beside.key, at: way === 1 ? 0 : beside.boxes.length }
}
export const withPut = (
  design: Arrangeable,
  draft: CardDraft,
  key: string,
  { tab, at }: Place,
): CardDraft =>
  mayGo(draft, key, tab)
    ? withPlaced(design, draft, key, tab, besideIn(draft, tab, key)[at - 1]?.key ?? null)
    : draft

/** Back among the rest, or among the columns of the project. */
function withHome(design: Arrangeable, draft: CardDraft, names: readonly string[]): CardDraft {
  const told = fieldsIn(design)
  const isCustom = (name: string): boolean => told.get(name)?.custom === true
  const rest = names.filter((name) => !isCustom(name))
  return withMoved(design, withMoved(design, draft, rest, REST), names.filter(isCustom), 'custom')
}
/** A table has no other box to be in, and the two that are always there are never gone. */
export const canRemove = (design: Arrangeable, draft: CardDraft, key: string): boolean => {
  const box = boxOf(draft, key)
  return box !== undefined && !isOpenBox(key) && !isTable(design, box)
}
/** Without the box; what was in it stays on the card. */
export function withoutBox(design: Arrangeable, draft: CardDraft, key: string): CardDraft {
  if (!canRemove(design, draft, key)) return draft
  const next = withHome(design, draft, boxOf(draft, key)?.fields ?? [])
  return {
    ...next,
    tabs: next.tabs.map((tab) => ({ ...tab, boxes: tab.boxes.filter((box) => box.key !== key) })),
  }
}

// ----------------------------------------------------------------------------- the page of one box
export interface Editing {
  /** Null: a new one. */
  readonly key: string | null
  /** What the design calls it in the language of the page: written again, it keeps its name in every language. */
  readonly called: string | null
  readonly name: string
  readonly tab: string
  /** What it stands under; null: it is the first of its tab. */
  readonly after: string | null
  readonly isOff: boolean
  /** Those that are to be in it; of a table none are asked for. */
  readonly fields: readonly string[]
  /** Something was changed on the page. */
  readonly isTouched: boolean
}
export type EditingPart = Partial<Pick<Editing, 'name' | 'tab' | 'after' | 'isOff' | 'fields'>>

/** `name`: what it is called now; `called`: as in Editing. Null: this one is only closed, or put elsewhere. */
export function editingOf(
  design: Arrangeable,
  draft: CardDraft,
  key: string,
  { name, called }: { readonly name: string; readonly called: string },
): Editing | null {
  const [box, tab] = [boxOf(draft, key), tabWith(draft, key)]
  if (box === undefined || tab === undefined || isOpenBox(key)) return null
  return {
    ...{ key, called: box.id === null ? null : called, name, isTouched: false },
    ...{ tab: tab.key, after: placeOf(draft, key), isOff: box.isOff },
    fields: chosenOf(design, draft, box.fields),
  }
}
export const newEditing = (
  draft: CardDraft,
  tab: string,
  fields: readonly string[],
): Editing | null =>
  draft.tabs.some(({ key }) => key === tab)
    ? {
        ...{ key: null, called: null, name: '', tab, after: lastPlace(draft, tab, null) },
        ...{ isOff: false, fields, isTouched: false },
      }
    : null

/** In another tab it is the last one, until they say; back in its own it is where it was. */
export function editingWith(draft: CardDraft, editing: Editing, part: EditingPart): Editing {
  const next = { ...editing, ...part, isTouched: true }
  const { tab, key } = next
  if (tab === editing.tab || part.after !== undefined) return next
  const isOwn = key !== null && tabWith(draft, key)?.key === tab
  return { ...next, after: isOwn ? placeOf(draft, key) : lastPlace(draft, tab, key) }
}

/** Null: it is called what the design calls it. */
const nameIn = ({ name, called }: Editing): string | null =>
  name.trim() === called ? null : name.trim()

/** The draft with the box as the page has it, and the key of that; as it is where there is no such box any more. */
export function withEdited(
  design: Arrangeable,
  draft: CardDraft,
  editing: Editing,
): { readonly draft: CardDraft; readonly key: string } {
  const { tab, after, isOff, fields } = editing
  const own = editing.key === null ? null : boxOf(draft, editing.key)
  if (own === undefined) return { draft, key: editing.key ?? '' }
  const box = { ...(own ?? newBox('')), name: nameIn(editing), isOff }
  const { key } = box
  const there =
    own === null
      ? {
          ...draft,
          tabs: draft.tabs.map((one) =>
            one.key === tab ? { ...one, boxes: [...one.boxes, box] } : one,
          ),
        }
      : withPart(draft, key, box)
  const placed = withPlaced(design, there, key, tab, after)
  const before = chosenOf(design, draft, box.fields)
  const come = fields.filter((name) => !before.includes(name))
  const gone = before.filter((name) => !fields.includes(name))
  return { draft: withHome(design, withMoved(design, placed, come, key), gone), key }
}

/** The first thing from the top; null: it can be so. */
export function wrongEditing(
  design: Arrangeable,
  draft: CardDraft,
  editing: Editing,
): WrongNaming | null {
  const name = nameIn(editing)
  const told = boxesIn(design)
  const beside = besideIn(draft, editing.tab, editing.key)
  if (name !== null) {
    const others = beside.map((box) => namesOf(told, box))
    const wrong = wrongAmong('box', name, others)
    if (wrong !== null) return wrong
  } else {
    // It keeps its name; one beside it that was given the same here cannot, nor can it come beside one that has it.
    const own = namesOf(told, { id: editing.key, name })
    const isComing = editing.key !== null && tabWith(draft, editing.key)?.key !== editing.tab
    const given = beside
      .filter((box) => isComing || box.name !== null)
      .flatMap((box) => namesOf(told, box))
    if (given.some((one) => own.includes(one))) return { at: 'box', rule: 'same' }
  }
  const [before, after] = [draft, withEdited(design, draft, editing).draft].map(boxCount)
  if (before === undefined || after === undefined) return null
  return after > MOST_BOXES && after > before ? { at: 'box', rule: 'many' } : null
}

/** The same for a box that is put into this tab from its place: as its page has it, where the name is left as it is. */
export function wrongPut(
  design: Arrangeable,
  draft: CardDraft,
  key: string,
  { tab }: Place,
): WrongNaming | null {
  if (tabWith(draft, key)?.key === tab) return null
  const page = editingOf(design, draft, key, { name: boxOf(draft, key)?.name ?? '', called: '' })
  return page && wrongEditing(design, draft, editingWith(draft, page, { tab }))
}

/** The boxes with what can be chosen in them, as the page of one lists them: its own first, then the rest, then the others. */
export interface FieldGroup {
  /** Null: what is hidden. */
  readonly box: DraftBox | null
  readonly tab: string | null
  readonly fields: readonly DesignField[]
}
export function groupsFor(
  design: Arrangeable,
  draft: CardDraft,
  key: string | null,
): readonly FieldGroup[] {
  const told = fieldsIn(design)
  const plain = (names: readonly string[]): readonly DesignField[] =>
    names.flatMap((name) => told.get(name) ?? []).filter(({ table }) => table !== true)
  const all: readonly FieldGroup[] = draft.tabs.flatMap((tab) =>
    tab.boxes.map((box) => ({ box, tab: tab.key, fields: plain(box.fields) })),
  )
  const rankOf = ({ box }: FieldGroup): number => (box?.key === key ? 0 : box?.key === REST ? 1 : 2)
  const groups = [
    ...all.toSorted((one, other) => rankOf(one) - rankOf(other)),
    { box: null, tab: null, fields: plain(draft.hidden) },
  ]
  return groups.filter(({ fields }) => fields.length > 0)
}
