/**
 * The card of the records of a type for one person (decision 0032 §1, §2): which tabs and boxes there are and what
 * stands in them. It says nothing of a record: the rows of a group, the fields whose condition does not hold and the
 * linked records come with the record. What is closed to the person is not there, and nothing says that it is missing.
 */
import { writerOf } from '../access/cell-write.ts'
import { marksOf } from '../access/marks.ts'
import type { Runs } from '../access/readiness.ts'
import type { Access } from '../access/types.ts'
import type { CompiledRecords } from '../records/model/types.ts'
import { linkedBox, linkedId, sharedOf, withOwnIds } from './boxes.ts'
import type { Shared } from './boxes.ts'
import { valuesNamed } from './compile.ts'
import { cardField, headerOf, isDrawn, listsOf, readerOf } from './fields.ts'
import type { CardReader, Reader } from './fields.ts'
import { arrangedTabs } from './layout.ts'
import type { DrawnTabs } from './layout.ts'
import { readyCard } from './ready.ts'
import type { CardBox, CardDefinition, CardField, CardTab } from './types.ts'

/** Of a type the project has not arranged. */
function readyTabs(shared: Shared): DrawnTabs {
  const { before, sections, rest, custom, tabs } = readyCard(shared)
  const boxes = [...before, ...sections, ...rest, ...custom]
  return { tabs: [{ id: 'general', label: null, boxes }, ...tabs], closed: new Set() }
}

/** The links of the record itself, whatever of them stands elsewhere on the card as well. */
const ownLinks = ({ reader, card }: Shared): readonly CardField[] =>
  card.parts.flatMap(({ name, columns }): readonly CardField[] => {
    const column = columns.find((one) => one.type === 'link' && isDrawn(reader, one))
    if (column === undefined || column.steps[0]?.item !== null) return []
    const part = card.parts.find((one) => one.name === name)
    return [{ ...cardField(reader, column, part?.label), path: name }]
  })

/** `told`: the lists of linked records that stand elsewhere, or nowhere. */
function linksTab(
  { sets }: Shared,
  fields: readonly CardField[],
  told: ReadonlySet<string>,
): readonly CardTab[] {
  const boxes: readonly CardBox[] = [
    ...(fields.length === 0
      ? []
      : [{ kind: 'links' as const, id: 'own_links', label: null, fields }]),
    ...sets.map(linkedBox).filter(({ id }) => !told.has(id)),
  ]
  return boxes.length === 0 ? [] : [{ id: 'links', label: null, boxes }]
}

/** The option lists a box names. */
function listsIn(box: CardBox): readonly string[] {
  const named = (fields: readonly CardField[]): readonly string[] =>
    fields.flatMap(({ list, through = [] }) => [
      ...(list === undefined ? [] : [list]),
      ...named(through),
    ])
  switch (box.kind) {
    case 'facts':
    case 'links':
      return named(box.fields)
    case 'places':
      return named([...box.fields, ...(box.through ?? [])])
    case 'group':
      return named(box.columns)
    case 'rows':
      return [...named(box.columns), ...(box.list === undefined ? [] : [box.list])]
    case 'linked':
    case 'history':
      return []
  }
}

/**
 * Null: this person reads no record of the type, or there is no such type. `models`: the record types as they are
 * written, left out where nothing is, as in an archived project: then no field says that it takes something.
 * `doubts`: CompiledRecords.doubts, there too.
 */
export function cardOf(
  access: Access,
  type: string,
  {
    runs,
    models,
    doubts = models?.doubts,
  }: {
    readonly runs?: Runs
    readonly models?: CompiledRecords
    readonly doubts?: CompiledRecords['doubts'] | undefined
  } = {},
): CardDefinition | null {
  const read = readerOf(access, type, runs)
  if (read === null) return null
  const writer = models === undefined ? null : writerOf(access, models, type)
  const reader: CardReader = { ...read, writer }
  const shared = sharedOf(reader)
  if (shared === null) return null
  const { layout } = shared.card
  const { tabs: drawn, closed } = layout === null ? readyTabs(shared) : arrangedTabs(shared, layout)
  const links = ownLinks(shared)
  const shown = links.filter(({ path }) => !closed.has(path))
  const lists = drawn.flatMap(({ boxes }) =>
    boxes.flatMap((box) => (box.kind === 'linked' ? [linkedId(box)] : [])),
  )
  const told = new Set([...lists, ...closed])
  const tabs = withOwnIds([
    ...drawn,
    ...linksTab(shared, shown, told),
    { id: 'history', label: null, boxes: [{ kind: 'history', id: 'history', label: null }] },
  ])
  const fields = headerOf(reader, closed).map((column) => cardField(reader, column))
  const { key = [], label = {} } = access.compiled.types.get(type) ?? {}
  const used = tabs.flatMap(({ boxes }) => boxes.flatMap(listsIn))
  return {
    ...{ type, label },
    header: {
      fields,
      ...(key.length === 0 && links.length > 0 ? { namedBy: links.map(({ path }) => path) } : {}),
    },
    tabs,
    ...marksOf(access, read.grant, doubts?.get(type)),
    lists: listsOf(shared.card.lists, [...fields.flatMap(({ list }) => list ?? []), ...used]),
  }
}

/** The paths past a link that the card has a value of, also where it is hidden: they are read with the record. */
export function pastLinks(reader: Reader): readonly string[] {
  const { access, grant } = reader
  const card = access.compiled.cards.get(grant.type)
  const values = card === undefined ? [] : valuesNamed(card)
  const all = [...headerOf(reader), ...values.filter((column) => isDrawn(reader, column))]
  return [...new Set(all.filter(({ steps }) => steps.length > 1).map(({ path }) => path))]
}
