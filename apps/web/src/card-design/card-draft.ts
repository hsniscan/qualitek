import type {
  CardDesign,
  CardRequest,
  DesignBox,
  DesignField,
  DesignTab,
} from '../api/card-design-client.ts'
import { cardEn, cardTr } from '../card/messages-card.ts'
import { wrongName } from '../table-design/column-draft.ts'
import { looks } from '../table-design/option-draft.ts'

// What somebody arranges on a card, before it is asked for (decision 0032, 7c). The server checks all of it again. Every
// name the design tells is in a draft once: in a box, or among those that are hidden. What is chosen goes to the end of
// where it is moved to; a table is never chosen, for it moves with its box alone.

/** `key`: that of the design, or one of its own as long as it is new; `id` and `name`: null where it is not that. */
export interface DraftBox {
  readonly key: string
  readonly id: string | null
  /** Given here. */
  readonly name: string | null
  readonly isOff: boolean
  readonly fields: readonly string[]
  /** They put it where it stands (moved-boxes.ts); it is no change by itself, and no request says it. */
  readonly isTaken?: boolean
}
export interface DraftTab {
  readonly key: string
  readonly id: string | null
  readonly name: string | null
  readonly boxes: readonly DraftBox[]
  /** As that of a box. */
  readonly isTaken?: boolean
}
export interface CardDraft {
  readonly tabs: readonly DraftTab[]
  readonly hidden: readonly string[]
}
/** What there is to arrange. */
export type Arrangeable = Pick<CardDesign, 'tabs' | 'hidden'>
type Label = DesignField['label']

export const GENERAL = 'general'
export const REST = 'rest'
/** The two that are always there, and whose order is that of the table. */
export const isOpenBox = (key: string): boolean => key === REST || key === 'custom'

/** Of what is asked for, as the server has it. */
export const MOST_TABS = 30
export const MOST_BOXES = 100

export const draftOf = ({ tabs, hidden }: Arrangeable): CardDraft => ({
  tabs: tabs.map(({ id, boxes }) => ({
    ...{ key: id, id, name: null },
    boxes: boxes.map((box) => ({
      ...{ key: box.id, id: box.id, name: null, isOff: box.off === true },
      fields: box.fields.map(({ name }) => name),
    })),
  })),
  hidden: hidden.map(({ name }) => name),
})

export const boxesIn = <Box>(card: {
  readonly tabs: readonly { readonly boxes: readonly Box[] }[]
}): readonly Box[] => card.tabs.flatMap(({ boxes }) => boxes)

export const fieldsIn = (design: Arrangeable): ReadonlyMap<string, DesignField> =>
  new Map(
    [...boxesIn(design).flatMap(({ fields }) => fields), ...design.hidden].map((field) => [
      field.name,
      field,
    ]),
  )
/** The key of the box each name is in; null: it is hidden. */
export const placesIn = (draft: CardDraft): ReadonlyMap<string, string | null> =>
  new Map([
    ...boxesIn(draft).flatMap(({ key, fields }) => fields.map((name) => [name, key] as const)),
    ...draft.hidden.map((name) => [name, null] as const),
  ])

/** What can be chosen of these, in the order they stand in. */
export function chosenOf(
  design: Arrangeable,
  draft: CardDraft,
  names: readonly string[],
): readonly string[] {
  const fields = fieldsIn(design)
  return [...placesIn(draft).keys()].filter(
    (name) => names.includes(name) && fields.has(name) && fields.get(name)?.table !== true,
  )
}
/** Of what was chosen what still is: in a box that is closed nobody would see it. */
export function stillChosen(
  design: Arrangeable,
  draft: CardDraft,
  names: readonly string[],
): readonly string[] {
  const shut = boxesIn(draft).flatMap(({ isOff, fields }) => (isOff ? fields : []))
  return chosenOf(design, draft, names).filter((name) => !shut.includes(name))
}
/** Holds a table, and takes nothing else. */
export const isTable = (design: Arrangeable, { fields }: Pick<DraftBox, 'fields'>): boolean => {
  const told = fieldsIn(design)
  return fields.some((name) => told.get(name)?.table === true)
}

// ----------------------------------------------------------------------------- what is done to it
const without = (draft: CardDraft, names: readonly string[]): CardDraft => {
  const left = (all: readonly string[]): readonly string[] =>
    all.filter((name) => !names.includes(name))
  return {
    tabs: draft.tabs.map((tab) => ({
      ...tab,
      boxes: tab.boxes.map((box) => ({ ...box, fields: left(box.fields) })),
    })),
    hidden: left(draft.hidden),
  }
}
export const withHidden = (
  design: Arrangeable,
  draft: CardDraft,
  names: readonly string[],
): CardDraft => {
  const gone = chosenOf(design, draft, names).filter((name) => !draft.hidden.includes(name))
  const left = without(draft, gone)
  return { ...left, hidden: [...left.hidden, ...gone] }
}

/** To the end of the box; where the order is that of the table, what the design has there goes back to its place. */
export function withMoved(
  design: Arrangeable,
  draft: CardDraft,
  names: readonly string[],
  key: string,
): CardDraft {
  const to = boxesIn(draft).find((box) => box.key === key)
  if (to === undefined || isTable(design, to)) return draft
  const moved = chosenOf(design, draft, names)
  const own =
    boxesIn(design)
      .find(({ id }) => id === key)
      ?.fields.map(({ name }) => name) ?? []
  const inPlace = (fields: readonly string[]): readonly string[] =>
    isOpenBox(key)
      ? [
          ...own.filter((name) => fields.includes(name)),
          ...fields.filter((name) => !own.includes(name)),
        ]
      : fields
  const left = without(draft, moved)
  return {
    ...left,
    tabs: left.tabs.map((tab) => ({
      ...tab,
      boxes: tab.boxes.map((box) =>
        box.key === key ? { ...box, fields: inPlace([...box.fields, ...moved]) } : box,
      ),
    })),
  }
}

export const newBox = (name: string): DraftBox => ({
  ...{ key: `new:${crypto.randomUUID()}`, id: null, name: name.trim(), isOff: false, fields: [] },
})
/** At the end of its tab; above "Öteki bilgiler" in the first one. */
export const withBox = (draft: CardDraft, tabKey: string, box: DraftBox): CardDraft => ({
  ...draft,
  tabs: draft.tabs.map((tab) => {
    if (tab.key !== tabKey) return tab
    const rest = tab.boxes.findIndex(({ key }) => key === REST)
    return { ...tab, boxes: tab.boxes.toSpliced(rest === -1 ? tab.boxes.length : rest, 0, box) }
  }),
})
export const withTab = (draft: CardDraft, tab: DraftTab): CardDraft => ({
  ...draft,
  tabs: [...draft.tabs, tab],
})

// ----------------------------------------------------------------------------- a new box, or a new tab with its first one
/** `tab`: the key of the one the box is for; null: a new one, called `tabName`. */
export interface Naming {
  readonly tab: string | null
  readonly tabName: string
  readonly boxName: string
}
export interface WrongNaming {
  readonly at: 'tab' | 'box'
  /** `fixed`: the card has a part of its own that is called so; `many`: there are as many as there can be. */
  readonly rule: 'empty' | 'long' | 'unseen' | 'same' | 'fixed' | 'many'
}

/** What the card calls its own parts, in every language: a name is given in all of them. */
const FIXED: ReadonlySet<string> = new Set(
  [cardTr, cardEn].flatMap((words) =>
    [
      ...[words.tab_general, words.tab_links, words.tab_history],
      ...[words.box_parents, words.box_rest, words.box_custom],
    ].map(looks),
  ),
)
/** What it is called: here, or in each language of the design. */
export function namesOf(
  told: readonly { readonly id: string; readonly label: Label | null }[],
  { id, name }: Pick<DraftBox, 'id' | 'name'>,
): readonly string[] {
  if (name !== null) return [looks(name)]
  return Object.values(told.find((one) => one.id === id)?.label ?? {}).map(looks)
}

/** What is wrong with a name that is given; `others`: what everything beside it is called. */
export function wrongAmong(
  at: WrongNaming['at'],
  name: string,
  others: readonly (readonly string[])[],
): WrongNaming | null {
  const wrong = wrongName(name)
  if (wrong?.at === 'label') return { at, rule: wrong.rule }
  if (FIXED.has(looks(name))) return { at, rule: 'fixed' }
  return others.some((all) => all.includes(looks(name))) ? { at, rule: 'same' } : null
}
/** How many boxes are asked for: what is empty by then is not. */
export const boxCount = (draft: CardDraft): number => boxesIn({ tabs: keptOf(draft) }).length

/** With a new box in which the chosen ones are, and with a tab for it where that is new too; `wrongIn`: whether it can be. */
export const withNew = (
  design: Arrangeable,
  draft: CardDraft,
  names: readonly string[],
  { tab, tabName, boxName }: Naming,
): CardDraft => {
  const box = newBox(boxName)
  const { key, id } = newBox(tabName)
  const own = tab ?? key
  const at = tab === null ? withTab(draft, { key, id, name: tabName.trim(), boxes: [] }) : draft
  return withMoved(design, withBox(at, own, box), names, box.key)
}

/** The first thing from the top; null: it can be made. */
export function wrongIn(
  design: Arrangeable,
  draft: CardDraft,
  names: readonly string[],
  naming: Naming,
): WrongNaming | null {
  const { tab: key, tabName, boxName } = naming
  const tabs = draft.tabs.map((tab) => namesOf(design.tabs, tab))
  const beside = draft.tabs.find((tab) => tab.key === key)?.boxes ?? []
  const boxes = beside.map((box) => namesOf(boxesIn(design), box))
  const wrong =
    (key === null ? wrongAmong('tab', tabName, tabs) : null) ?? wrongAmong('box', boxName, boxes)
  if (wrong !== null) return wrong
  const next = withNew(design, draft, names, naming)
  if (key === null && keptOf(next).length > MOST_TABS) return { at: 'tab', rule: 'many' }
  return boxCount(next) > MOST_BOXES ? { at: 'box', rule: 'many' } : null
}

// ----------------------------------------------------------------------------- what is asked for
/** What is saved of it: what nothing is in goes, but for the first tab and the two that are always there. */
export const keptOf = ({ tabs }: Pick<CardDraft, 'tabs'>): readonly DraftTab[] =>
  tabs
    .map((tab) => ({
      ...tab,
      boxes: tab.boxes.filter(({ key, fields }) => isOpenBox(key) || fields.length > 0),
    }))
    .filter(({ key, boxes }) => key === GENERAL || boxes.length > 0)
/** The fields of a box as they are saved: where the order is that of the table, it is none of the draft. */
export const orderIn = ({ key, fields }: DraftBox): readonly string[] =>
  isOpenBox(key) ? fields.toSorted() : fields

/** Whether both would be the same for everybody: a box nothing is in is no change, nor is an order the table has. */
export function isSameDraft(one: CardDraft, other: CardDraft): boolean {
  const told = (draft: CardDraft): string =>
    JSON.stringify([
      keptOf(draft).map((tab) => [
        ...[tab.key, tab.name],
        tab.boxes.map((box) => [box.key, box.name, box.isOff, orderIn(box)]),
      ]),
      draft.hidden.toSorted(),
    ])
  return told(one) === told(other)
}
/** Whether anything would be another for anybody. */
export const isMoved = (design: Arrangeable, draft: CardDraft): boolean =>
  !isSameDraft(draftOf(design), draft)

export const requestOf = ({ tabs, hidden }: CardDraft): CardRequest => ({
  tabs: tabs.map(({ id, name, boxes }) => ({
    ...{ id, ...(name === null ? {} : { label: name }) },
    boxes: boxes.map((box) => ({
      ...{ id: box.id, ...(box.name === null ? {} : { label: box.name }) },
      ...(box.isOff ? { off: true as const } : {}),
      fields: box.fields,
    })),
  })),
  hidden,
})

// ----------------------------------------------------------------------------- what is drawn of it
interface Shown {
  readonly key: string
  /** Null: the page has the word for it, by its key, or it has none. */
  readonly label: Label | null
  readonly isNew: boolean
  /** Nothing is left in it: it goes when this is saved. */
  readonly isEmpty: boolean
}
export interface ShownBox extends Shown {
  readonly isOff: boolean
  readonly isTable: boolean
  readonly fields: readonly DesignField[]
}
export interface ShownTab extends Shown {
  readonly boxes: readonly ShownBox[]
}
export interface ShownCard {
  readonly tabs: readonly ShownTab[]
  readonly hidden: readonly DesignField[]
}

/** The draft with the names of everything in it. */
export function shownCard(design: Arrangeable, draft: CardDraft): ShownCard {
  const told = fieldsIn(design)
  const fieldsOf = (names: readonly string[]): readonly DesignField[] =>
    names.flatMap((name) => told.get(name) ?? [])
  const labels = new Map<string, Label | null>(
    [...design.tabs, ...boxesIn(design)].map((one: DesignTab | DesignBox) => [one.id, one.label]),
  )
  const labelOf = ({ key, name }: DraftBox | DraftTab): Label | null =>
    name === null ? (labels.get(key) ?? null) : { name }
  return {
    tabs: draft.tabs.map((tab) => ({
      ...{ key: tab.key, label: labelOf(tab), isNew: tab.id === null },
      isEmpty: tab.key !== GENERAL && tab.boxes.every(({ fields }) => fields.length === 0),
      boxes: tab.boxes.map((box) => ({
        ...{ key: box.key, label: labelOf(box), isNew: box.id === null, isOff: box.isOff },
        isEmpty: !isOpenBox(box.key) && box.fields.length === 0,
        ...{ isTable: isTable(design, box), fields: fieldsOf(box.fields) },
      })),
    })),
    hidden: fieldsOf(draft.hidden),
  }
}

export interface Target {
  readonly key: string
  readonly label: Label | null
  readonly isOff: boolean
  /** All that are chosen stand here now. */
  readonly isHere: boolean
  /** Pressing it does something: they go to the end of it, but for where the order is that of the table. */
  readonly takes: boolean
}
export interface TargetTab {
  readonly key: string
  readonly label: Label | null
  readonly boxes: readonly Target[]
}
/** Where the chosen ones can be moved to, tab by tab; beside these every tab takes a new box. */
export function targetsOf(
  design: Arrangeable,
  draft: CardDraft,
  names: readonly string[],
): readonly TargetTab[] {
  const places = placesIn(draft)
  const chosen = chosenOf(design, draft, names)
  return shownCard(design, draft).tabs.map(({ key: tab, label, boxes }) => ({
    ...{ key: tab, label },
    boxes: boxes.flatMap((box): readonly Target[] => {
      if (box.isTable) return []
      const { key, isOff } = box
      const isHere = chosen.length > 0 && chosen.every((name) => places.get(name) === key)
      return [{ key, label: box.label, isOff, isHere, takes: !(isHere && isOpenBox(key)) }]
    }),
  }))
}
