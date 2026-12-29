/** Asking for another arrangement of a card, for the tests of it: from the design somebody is told to the request. */
import type { CardLayout, JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { cardDesign, planArrangeCard } from '../../src/index.ts'
import type {
  Access,
  ArrangeCard,
  ArrangeCardPlan,
  ArrangedBoxInput,
  CardDesign,
  DesignBox,
} from '../../src/index.ts'
import { change, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import { accessTo, CARDS } from './card-fixture.ts'
import { arrange, box, general, tab } from './layout-fixture.ts'

/** What the validator of today refuses in the definitions of the card tests, taken out: only a valid one is changed. */
export const sound = (definition: JsonObject): JsonObject =>
  change(
    definition,
    { at: ['rules'], set: [] },
    { at: ['roles', 'boss', 'records', 'asset'], set: ['read', 'update'] },
  )
export const SOUND: JsonObject = change(sound(CARDS), {
  at: ['views', 'asset_card', 'extensions'],
  remove: true,
})

const READS = ['asset', 'piece', 'letter', 'slip', 'job', 'person', 'doc']
/** With a role `arranger`, from which these fields are hidden. */
export const closing = (
  definition: JsonObject,
  fields: Readonly<Record<string, readonly string[]>>,
): JsonObject =>
  change(definition, {
    at: ['roles', 'arranger'],
    set: role({
      records: Object.fromEntries(READS.map((type) => [type, ['read']])),
      hidden_fields: fields,
    }),
  })
export const arranger = (definition: JsonObject): Access => accessTo(definition, ['arranger'])

export const id = (kind: 'box' | 'tab', n: number): string =>
  `${kind}_${String(n).padStart(12, '0')}`

const TABS: CardLayout['tabs'] = [
  general(
    box(1, ['day', 'note', 'shade'], { label: named('Size') }),
    box(2, ['mass', 'gone_field', 'reason'], { label: named('Look') }),
  ),
  tab(1, [box(3, ['group:ends']), box(4, ['doc.title', 'asset_no'], { label: named('Titles') })], {
    label: named('Checks'),
  }),
  tab(2, [box(5, ['letter.about'])]),
  tab(3, [box(6, ['places']), box(7, ['group:trials']), box(8, ['helpers']), box(9, ['log'])], {
    label: named('Tables'),
  }),
]
export const WRITTEN = arrange(SOUND, { tabs: TABS, hidden: ['twin', 'gone_hidden'] })

/** Written so, and arranged by somebody to whom these fields of the type are closed. */
export const without = (...fields: string[]): JsonObject => closing(WRITTEN, { asset: fields })

/** Ids one after the other, none of which a definition of the tests has. */
export function newIds(): () => string {
  let n = 0
  return () => {
    n += 1
    return `f${n.toString(16).padStart(11, '0')}`
  }
}

/** Left out: whoever arranges it sees all there is. */
export const designOf = (
  definition: JsonObject,
  {
    type = 'asset',
    by = accessTo(definition),
  }: { readonly type?: string; readonly by?: Access } = {},
): CardDesign => {
  const design = cardDesign(definition, by, type)
  if (design === null) throw new Error(`no design of ${type}`)
  return design
}

type Draft = { -readonly [K in keyof ArrangedBoxInput]: ArrangedBoxInput[K] }
export interface DraftTab {
  id: string | null
  label?: string
  boxes: Draft[]
}
export interface DraftCard {
  type: string
  tabs: DraftTab[]
  hidden: string[]
}

const boxDraft = ({ id, off, fields }: DesignBox): Draft => ({
  ...{ id, fields: fields.map(({ name }) => name) },
  ...(off === true ? { off } : {}),
})
/** The request that changes nothing, to be changed. */
export const draftOf = (design: CardDesign, type = 'asset'): DraftCard => ({
  type,
  tabs: design.tabs.map(({ id, boxes }) => ({ id, boxes: boxes.map(boxDraft) })),
  hidden: design.hidden.map(({ name }) => name),
})

/** What is done to a draft. */
export const boxWith = ({ tabs }: DraftCard, name: string): Draft => {
  const found = tabs.flatMap(({ boxes }) => boxes).find(({ fields }) => fields.includes(name))
  if (found === undefined) throw new Error(`no box with ${name}`)
  return found
}
export const boxAt = ({ tabs }: DraftCard, id: string): Draft => {
  const found = tabs.flatMap(({ boxes }) => boxes).find((box) => box.id === id)
  if (found === undefined) throw new Error(`no box ${id}`)
  return found
}
export function take(draft: DraftCard, ...names: readonly string[]): readonly string[] {
  for (const box of draft.tabs.flatMap(({ boxes }) => boxes))
    box.fields = box.fields.filter((name) => !names.includes(name))
  draft.hidden = draft.hidden.filter((name) => !names.includes(name))
  return names
}
export const hide = (draft: DraftCard, ...names: readonly string[]): void => {
  take(draft, ...names)
  draft.hidden = [...draft.hidden, ...names]
}
export const put = (draft: DraftCard, id: string, ...names: readonly string[]): void => {
  take(draft, ...names)
  const box = boxAt(draft, id)
  box.fields = [...box.fields, ...names]
}
export const removeBox = (draft: DraftCard, id: string): readonly string[] => {
  const { fields } = boxAt(draft, id)
  for (const tab of draft.tabs) tab.boxes = tab.boxes.filter((box) => box.id !== id)
  return fields
}

export const planOf = (
  definition: JsonObject,
  request: ArrangeCard,
  by: Access = accessTo(definition),
  newId: () => string = newIds(),
): ReturnType<typeof planArrangeCard> => planArrangeCard(definition, by, request, newId)
export function planned(
  definition: JsonObject,
  request: ArrangeCard,
  by?: Access,
): ArrangeCardPlan {
  const plan = planOf(definition, request, by)
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  return plan
}
/** The plan of the draft after `edit`. */
export function edited(
  definition: JsonObject,
  edit: (draft: DraftCard, design: CardDesign) => void,
  by?: Access,
): ArrangeCardPlan {
  const design = designOf(definition, by === undefined ? {} : { by })
  const draft = draftOf(design)
  edit(draft, design)
  return planned(definition, draft, by)
}

export const layoutIn = (definition: JsonObject, type = 'asset'): CardLayout =>
  get(get(get(definition, 'record_types'), type), 'card_layout') as unknown as CardLayout
/** Tab by tab, box by box: the names, whatever the ids are. */
export const namesIn = ({ tabs }: Pick<CardLayout, 'tabs'>): unknown =>
  tabs.map(({ boxes }) => boxes.map(({ fields }) => fields))
export const told = ({ tabs }: CardDesign): unknown =>
  tabs.map(({ boxes }) => boxes.map(({ fields }) => fields.map(({ name }) => name)))
