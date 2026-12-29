/**
 * The card as it is made by itself (decision 0032 §2), of a type the project has not arranged: the sections of its
 * `detail` view, what no section has, and the groups and lists that are a tab. Where a long group stands hangs on what
 * the person sees of it; that of an arranged card is written (layout.ts).
 */
import type { Label } from '../access/column-names.ts'
import {
  contentOf,
  entryContent,
  groupBox,
  headed,
  isLong,
  joined,
  linkedBox,
  partFor,
  takeEntry,
} from './boxes.ts'
import type { Content, Shared } from './boxes.ts'
import { isSeen } from './fields.ts'
import type { Reader } from './fields.ts'
import type { LinkedSet } from './linked-sets.ts'
import type { CardBox, CardEntry, CardPart, CardSection, CardTab } from './types.ts'

/** Whether the group is a tab. What waits for a part of the program counts: that it comes one day moves nothing. */
const isBig = (reader: Reader, part: CardPart): boolean =>
  isLong(
    part,
    part.columns.filter((column) => isSeen(reader, column)),
  )

function sectionBoxes(shared: Shared, { label, entries }: CardSection): CardBox[] {
  const contents = entries.map((entry): Content => {
    const part = partFor(shared.card, entry)
    // a cell of a big group stays in its tab
    const isElsewhere = part !== undefined && isBig(shared.reader, part)
    return entryContent(shared, entry, isElsewhere ? [] : takeEntry(shared, entry))
  })
  return headed('section', label, joined(contents))
}

/** What no section has: what the record belongs to stands before them, the rest after. */
function restBoxes({ reader, card, take }: Shared): Pick<ReadyCard, 'before' | 'rest' | 'custom'> {
  const small = card.parts.filter((part) => !isBig(reader, part))
  const boxes = (id: string, parts: readonly CardPart[]): readonly CardBox[] =>
    headed(id, null, joined(parts.map((part) => contentOf(reader, part, take(part)))))
  const own = small.filter(({ isCustom }) => !isCustom)
  return {
    before: boxes(
      'parents',
      own.filter(({ isParent }) => isParent),
    ),
    rest: boxes(
      'rest',
      own.filter(({ isParent }) => !isParent),
    ),
    custom: boxes(
      'custom',
      small.filter(({ isCustom }) => isCustom),
    ),
  }
}

/** The name of the section a tab comes from; null: it has none, or it would name several tabs. */
function sectionOf(
  { card }: Shared,
  idOf: (entry: CardEntry) => string | null,
  id: string,
): Label | null {
  const found = card.sections?.find(({ entries }) => entries.some((entry) => idOf(entry) === id))
  const ids = new Set((found?.entries ?? []).flatMap((entry) => idOf(entry) ?? []))
  return ids.size === 1 ? (found?.label ?? null) : null
}

function groupTabs(shared: Shared): readonly CardTab[] {
  const { reader, card, take } = shared
  const big = card.parts.filter((part) => isBig(reader, part))
  const inSections = (card.sections ?? []).flatMap(({ entries }) =>
    entries.flatMap((entry) => (entry.is === 'part' ? [entry.name] : [])),
  )
  const idOf = (entry: CardEntry): string | null =>
    entry.is === 'part' && big.some(({ name }) => name === entry.name) ? entry.name : null
  const place = ({ name }: CardPart): number => {
    const found = inSections.indexOf(name)
    return found === -1 ? inSections.length : found
  }
  return big
    .toSorted((a, b) => place(a) - place(b))
    .flatMap((part): readonly CardTab[] => {
      const cells = take(part)
      if (cells.length === 0) return []
      const label = sectionOf(shared, idOf, part.name) ?? part.label
      const box = { ...groupBox(reader, part, cells), label, onlyFilled: true as const }
      return [{ id: `group:${part.name}`, label, boxes: [box] }]
    })
}

/** The lists that are a tab: those a `detail` view names; without one, whoever has this record in its number. */
function linkedTabs(shared: Shared): readonly CardTab[] {
  const { card, sets } = shared
  const { sections } = card
  const setOf = (entry: CardEntry): LinkedSet | undefined =>
    entry.is === 'linked'
      ? sets.find(({ type, field }) => type === entry.type && field === entry.field)
      : undefined
  const idOf = (entry: CardEntry): string | null => {
    const set = setOf(entry)
    return set === undefined ? null : linkedBox(set).id
  }
  const asked =
    sections === null
      ? sets.filter(({ isKeyPart }) => isKeyPart)
      : sections.flatMap(({ entries }) => entries.flatMap((entry) => setOf(entry) ?? []))
  return [...new Set(asked)].map((set) => {
    const label = sectionOf(shared, idOf, linkedBox(set).id) ?? set.label
    const box = { ...linkedBox(set), label }
    return { id: box.id, label, boxes: [box] }
  })
}

export interface ReadyCard {
  /** The first tab, in this order. */
  readonly before: readonly CardBox[]
  readonly sections: readonly CardBox[]
  readonly rest: readonly CardBox[]
  readonly custom: readonly CardBox[]
  /** Those after it, of one box each. */
  readonly tabs: readonly CardTab[]
}

export function readyCard(shared: Shared): ReadyCard {
  // the sections choose before what is left is given out
  const sections = (shared.card.sections ?? []).flatMap((section) => sectionBoxes(shared, section))
  return {
    ...{ ...restBoxes(shared), sections },
    tabs: [...groupTabs(shared), ...linkedTabs(shared)],
  }
}
