import { besideIn, withEdited } from './box-draft.ts'
import {
  boxCount,
  boxesIn,
  GENERAL,
  isSameDraft,
  keptOf,
  MOST_BOXES,
  MOST_TABS,
  namesOf,
  newBox,
  shownCard,
  withTab,
  wrongAmong,
  type Arrangeable,
  type CardDraft,
  type DraftBox,
  type DraftTab,
  type ShownBox,
  type WrongNaming,
} from './card-draft.ts'
import { withTabTaken } from './moved-boxes.ts'

// What somebody does to a tab (decision 0032, 7c, Parça C): what it is called, where it stands, and whether it is there at
// all. The page of one works on the draft itself: what is done there to the boxes in it is done, until they go back.

const tabOf = (draft: CardDraft, key: string): DraftTab | undefined =>
  draft.tabs.find((tab) => tab.key === key)

// ----------------------------------------------------------------------------- what is done to it
/** The tabs it can stand to the right of. `but`: itself; null: a new one. */
export const besideTab = (draft: CardDraft, but: string | null): readonly DraftTab[] =>
  draft.tabs.filter(({ key }) => key !== but)
/** What it stands to the right of. */
const placeOf = (draft: CardDraft, key: string): string =>
  draft.tabs[draft.tabs.findIndex((tab) => tab.key === key) - 1]?.key ?? GENERAL

/** To the right of that one: as it is where it stands there already, for then nobody has moved it. */
export function withTabPlaced(
  design: Arrangeable,
  draft: CardDraft,
  key: string,
  after: string,
): CardDraft {
  const tab = tabOf(draft, key)
  const others = besideTab(draft, key)
  const at = others.findIndex((one) => one.key === after)
  if (tab === undefined || key === GENERAL || at === -1) return draft
  if (placeOf(draft, key) === after) return draft
  return withTabTaken(design, { ...draft, tabs: others.toSpliced(at + 1, 0, tab) }, key)
}
interface Keyed {
  readonly key: string
}
/** What it stands to the right of with so many of the others before it, the first one not counted; null: there is none. */
export const besideAt = (tabs: readonly Keyed[], key: string, at: number): string | null =>
  tabs.filter((tab) => tab.key !== key)[at]?.key ?? null
/** What it stands to the right of once it is one up or one down; null: there is nothing to go past, or it is the first one. */
export function nextBeside(tabs: readonly Keyed[], key: string, way: -1 | 1): string | null {
  const at = tabs.findIndex((tab) => tab.key === key)
  return at === -1 || key === GENERAL ? null : besideAt(tabs, key, at - 1 + way)
}
/** `name` null: what the design calls it. */
export const withTabName = (draft: CardDraft, key: string, name: string | null): CardDraft => ({
  ...draft,
  tabs: draft.tabs.map((tab) => (tab.key === key ? { ...tab, name } : tab)),
})

export type NamedBox = Pick<ShownBox, 'key' | 'label'>
/** The boxes of the tab that are called what one of the first tab is: there they would be told apart by nothing. */
export function metBoxes(design: Arrangeable, draft: CardDraft, key: string): readonly NamedBox[] {
  const names = (box: DraftBox): readonly string[] => namesOf(boxesIn(design), box)
  const there = new Set(besideIn(draft, GENERAL, null).flatMap(names))
  const going = besideIn(draft, key, null).filter(({ fields }) => fields.length > 0)
  const met = going.filter((box) => names(box).some((name) => there.has(name)))
  return boxesIn(shownCard(design, draft))
    .filter((box) => met.some((one) => one.key === box.key))
    .map((box) => ({ key: box.key, label: box.label }))
}
/** Without the tab: its boxes are the last ones of the first tab, as they are and in their order. Where nothing is in one it goes. */
export function withoutTab(draft: CardDraft, key: string): CardDraft {
  if (key === GENERAL) return draft
  const going = besideIn(draft, key, null).filter(({ fields }) => fields.length > 0)
  return {
    ...draft,
    tabs: besideTab(draft, key).map((tab) =>
      tab.key === GENERAL ? { ...tab, boxes: [...tab.boxes, ...going] } : tab,
    ),
  }
}

// ----------------------------------------------------------------------------- the page of one tab
/** The first box of a new tab. */
export interface FirstBox {
  readonly name: string
  readonly fields: readonly string[]
}
export interface TabEditing {
  /** Null: a new one that is not in the draft yet. */
  readonly key: string | null
  /** What the design calls it in the language of the page: written again, it keeps its name in every language. */
  readonly called: string | null
  readonly name: string
  /** What it stands to the right of. */
  readonly after: string
  /** As long as a new one is not in the draft; null: its boxes are those of the draft. */
  readonly first: FirstBox | null
  /** What was arranged and chosen when the page was opened: they go back to that. */
  readonly from: { readonly draft: CardDraft; readonly chosen: readonly string[] }
  /** Something was changed on the page itself. */
  readonly isTouched: boolean
}
export type TabEditingPart = Partial<
  Pick<TabEditing, 'name' | 'after'> & { readonly first: Partial<FirstBox> }
>
type From = TabEditing['from']

/** `name`: what it is called now; `called`: as in TabEditing. Null: there is no such tab, or it is the first one. */
export function tabEditingOf(
  from: From,
  key: string,
  { name, called }: { readonly name: string; readonly called: string },
): TabEditing | null {
  const tab = tabOf(from.draft, key)
  if (tab === undefined || key === GENERAL) return null
  return {
    ...{ key, called: tab.id === null ? null : called, name, after: placeOf(from.draft, key) },
    ...{ first: null, from, isTouched: false },
  }
}
/** Behind all the others until they say; what is chosen is to be in its first box. */
export const newTabEditing = (from: From): TabEditing => ({
  ...{ key: null, called: null, name: '', after: from.draft.tabs.at(-1)?.key ?? GENERAL },
  ...{ first: { name: '', fields: from.chosen }, from, isTouched: false },
})
export const tabEditingWith = (
  editing: TabEditing,
  { first, ...part }: TabEditingPart,
): TabEditing => ({
  ...{ ...editing, ...part, isTouched: true },
  first: editing.first === null ? null : { ...editing.first, ...first },
})

/** It was made on this page: there is nothing to remove yet, they go back instead. */
export const isNewTab = ({ key, from }: TabEditing): boolean =>
  key === null || tabOf(from.draft, key) === undefined
/** Something was done on the page, or to the boxes from there, that going back would undo. */
export const isTabChanged = (editing: TabEditing, draft: CardDraft): boolean =>
  editing.isTouched || !isSameDraft(editing.from.draft, draft)

/** Null: it is called what the design calls it. */
const nameIn = ({ name, called }: TabEditing): string | null =>
  name.trim() === called ? null : name.trim()

/** The draft with the tab as the page has it, and the key of that; a new one with its first box. */
export function withTabEdited(
  design: Arrangeable,
  draft: CardDraft,
  editing: TabEditing,
): { readonly draft: CardDraft; readonly key: string } {
  const { key: own, after, first } = editing
  const name = nameIn(editing)
  if (own !== null || first === null) {
    const key = own ?? ''
    return { draft: withTabPlaced(design, withTabName(draft, key, name), key, after), key }
  }
  const { key, id } = newBox('')
  const placed = withTabPlaced(design, withTab(draft, { key, id, name, boxes: [] }), key, after)
  const box = {
    ...{ key: null, called: null, name: first.name, tab: key, after: null, isOff: false },
    ...{ fields: first.fields, isTouched: true },
  }
  return { draft: withEdited(design, placed, box).draft, key }
}

/** The first thing from the top; null: it can be so. */
export function wrongTab(
  design: Arrangeable,
  draft: CardDraft,
  editing: TabEditing,
): WrongNaming | null {
  const name = nameIn(editing)
  const beside = besideTab(draft, editing.key)
  if (name !== null) {
    const others = beside.map((tab) => namesOf(design.tabs, tab))
    const wrong = wrongAmong('tab', name, others)
    if (wrong !== null) return wrong
  } else {
    // It keeps its name; one beside it that was given the same here cannot.
    const own = namesOf(design.tabs, { id: editing.key, name })
    const given = beside.filter((tab) => tab.name !== null).flatMap((tab) => namesOf([], tab))
    if (given.some((one) => own.includes(one))) return { at: 'tab', rule: 'same' }
  }
  const wrong = editing.first && wrongAmong('box', editing.first.name, [])
  if (wrong !== null) return wrong
  const next = withTabEdited(design, draft, editing).draft
  const isMore = (count: (one: CardDraft) => number, most: number): boolean =>
    count(next) > most && count(next) > count(editing.from.draft)
  if (isMore((one) => keptOf(one).length, MOST_TABS)) return { at: 'tab', rule: 'many' }
  return isMore(boxCount, MOST_BOXES) ? { at: 'box', rule: 'many' } : null
}
/** Nothing is in any of its boxes: it would not be there once this is saved. */
export const isBareTab = (draft: CardDraft, key: string): boolean =>
  besideIn(draft, key, null).every(({ fields }) => fields.length === 0)
