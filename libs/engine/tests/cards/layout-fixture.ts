/** A card the project has arranged, for the tests of it: how it is written, and what is compared of two cards. */
import type { CardLayout, JsonObject } from '@qualitek/definition'
import { compileAccess, readyLayout } from '../../src/index.ts'
import type { CardBox, CardDefinition } from '../../src/index.ts'
import type { Runs } from '../../src/access/readiness.ts'
import { change } from '../support.ts'
import { inBox } from './card-fixture.ts'

export type WrittenBox = CardLayout['tabs'][number]['boxes'][number]

/** Every part of the program is there. */
export const ALL_RUN: Runs = { computed: true, steps: true, rules: true, fills: true }

const twelve = (n: number): string => n.toString(16).padStart(12, '0')
export const box = (n: number, fields: readonly string[], more: object = {}): WrittenBox => ({
  ...{ id: `box_${twelve(n)}`, fields, ...more },
})
export const tab = (
  n: number,
  boxes: readonly WrittenBox[],
  more: object = {},
): CardLayout['tabs'][number] => ({ id: `tab_${twelve(n)}`, boxes, ...more })
export const REST: WrittenBox = { id: 'rest', fields: [] }
export const CUSTOM: WrittenBox = { id: 'custom', fields: [] }
export const general = (...boxes: readonly WrittenBox[]): CardLayout['tabs'][number] => ({
  ...{ id: 'general', boxes: [...boxes, REST, CUSTOM] },
})

export const arrange = (
  definition: JsonObject,
  layout: CardLayout | null,
  type = 'asset',
): JsonObject =>
  change(definition, { at: ['record_types', type, 'card_layout'], set: layout as unknown })

/** Written down as it stands by itself. */
export function readyOf(definition: JsonObject, type = 'asset'): CardLayout {
  const layout = readyLayout(compileAccess(definition), type)
  if (layout === null) throw new Error(`no layout of ${type}`)
  return layout
}

const OWN = ['general', 'links', 'history', 'parents', 'rest', 'custom', 'own_links']
const settledId = (id: string): string => (OWN.includes(id) ? id : 'some')
/** The card but for the ids, which an arranged one has others of; those of the card itself have to be the same. */
export const withoutIds = (card: CardDefinition): unknown => ({
  ...card,
  tabs: card.tabs.map((one) => ({
    ...{ ...one, id: settledId(one.id) },
    boxes: one.boxes.map((inside) => ({ ...inside, id: settledId(inside.id) })),
  })),
})

/** What stands where, tab by tab and box by box, whatever it is called. */
export const placesOn = ({ tabs }: CardDefinition): unknown =>
  tabs.map(({ boxes }) => boxes.map((one) => [one.kind, inBox(one)]))

export const boxesOn = ({ tabs }: CardDefinition): readonly CardBox[] =>
  tabs.flatMap(({ boxes }) => boxes)

/** The lists of linked records on the card, once for each time they stand there. */
export const listsOn = (card: CardDefinition): readonly string[] =>
  boxesOn(card)
    .flatMap((one) => (one.kind === 'linked' ? inBox(one) : []))
    .toSorted()
