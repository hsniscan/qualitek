import type {
  CardBox,
  CardField,
  CardLayout,
  CardRecord,
  LinkedGroup,
  LinkedRecords,
} from '../api/card-schemas.ts'
import type { ApiError, ApiResult, ErrorCode } from '../api/contract.ts'
import type { RecordHistory } from '../api/records-client.ts'
import { page } from '../grid/history/test-history.ts'
import { createLane } from '../modules/request-lane.ts'
import { both } from '../test/grid-fixtures.ts'
import { createCardReader, type CardReaderOptions, type CardReader } from './card-reader.ts'

// Cards as the server gives them, of made-up trees in groves: a tree has two keepers at the root and two at the crown, a
// few branches, and is cared for in many ways of which most are not asked for.

export const PERSON = 'person-1'

export const fieldOf = (
  path: string,
  label: string,
  type = 'text',
  more: Partial<CardField> = {},
): CardField => ({ path, label: both(label), type, ...more })

const keeper = (slot: number, top: string, label: string): CardField =>
  fieldOf(`keepers[${String(slot)}]`, label, 'link', {
    opens: 'keeper',
    top: { id: `keepers#${top}`, label: both(top) },
  })

export type BoxOf<K extends CardBox['kind']> = Extract<CardBox, { readonly kind: K }>

/** One of the ways a tree is cared for: only those with something in them are drawn. */
export const CARE: BoxOf<'group'> = {
  ...{ kind: 'group', id: 'group:care', label: both('Bakım'), group: 'care', onlyFilled: true },
  columns: [
    fieldOf('share', 'Oran', 'number', { unit: '%' }),
    { ...fieldOf('rule', 'Kural'), aside: true },
    fieldOf('report', 'Rapor', 'link', { opens: 'report' }),
    fieldOf('damage', 'Hasar'),
  ],
  rows: ['prune', 'water', 'spray', 'feed', 'weed'].map((item) => ({ item, label: both(item) })),
}
export const SIDES: BoxOf<'group'> = {
  ...{ kind: 'group', id: 'group:sides', label: both('Yönler'), group: 'sides' },
  columns: [fieldOf('bark', 'Kabuk'), fieldOf('moss', 'Yosun')],
  rows: [
    { item: 'north', label: both('Kuzey') },
    { item: 'south', label: both('Güney'), without: ['moss'] },
  ],
}
export const GENERAL: CardLayout['tabs'][number] = {
  ...{ id: 'general', label: null },
  boxes: [
    {
      ...{ kind: 'facts', id: 'parents', label: null },
      fields: [
        fieldOf('grove', 'Koru', 'link', { opens: 'grove' }),
        fieldOf('owner', 'Sahibi', 'party'),
        fieldOf('graft_of', 'Aşısı', 'link', { opens: 'tree' }),
      ],
    },
    {
      ...{ kind: 'places', id: 'places:keepers', label: both('Bakıcılar'), field: 'keepers' },
      fields: [
        keeper(0, 'Alt', '1. bakıcı'),
        keeper(1, 'Alt', '2. bakıcı'),
        keeper(2, 'Üst', '1. bakıcı'),
      ],
    },
    SIDES,
    {
      ...{ kind: 'rows', id: 'rows:rings', label: both('Halkalar'), field: 'rings', list: 'years' },
      columns: [fieldOf('rings.width', 'En', 'number', { unit: 'mm' })],
    },
    {
      ...{ kind: 'links', id: 'links:birds', label: both('Kuşlar') },
      fields: [
        fieldOf('birds', 'Kuşlar', 'link', {
          opens: 'bird',
          through: [fieldOf('birds.nests', 'Yuva', 'number')],
        }),
      ],
    },
    {
      ...{ kind: 'facts', id: 'rest', label: null },
      fields: [fieldOf('kind', 'Tür', 'choice', { list: 'kinds' }), fieldOf('note', 'Açıklama')],
    },
    {
      ...{ kind: 'facts', id: 'custom', label: null },
      fields: [fieldOf('felled_why', 'Kesilme nedeni')],
    },
  ],
}

export const STAMP = 'stamp-1'
export const TREE_CARD: CardLayout = {
  ...{ type: 'tree', label: both('Ağaç', 'Tree'), stamp: STAMP, person: PERSON },
  header: {
    fields: [
      fieldOf('kind', 'Tür', 'choice', { list: 'kinds' }),
      fieldOf('height', 'Boy', 'number', { unit: 'm' }),
      fieldOf('felled_why', 'Kesilme nedeni'),
    ],
  },
  tabs: [
    GENERAL,
    { id: 'group:care', label: both('Bakım'), boxes: [CARE] },
    {
      ...{ id: 'linked:nest.tree', label: both('Yuva') },
      boxes: [
        {
          ...{ kind: 'linked', id: 'linked:nest.tree', label: both('Yuva') },
          ...{ type: 'nest', field: 'tree' },
        },
      ],
    },
    {
      ...{ id: 'links', label: null },
      boxes: [
        {
          ...{ kind: 'links', id: 'own_links', label: null },
          fields: [
            fieldOf('grove', 'Koru', 'link', { opens: 'grove' }),
            fieldOf('keepers', 'Bakıcılar', 'link', { opens: 'keeper' }),
            fieldOf('graft_of', 'Aşısı', 'link', { opens: 'tree' }),
          ],
        },
        ...(
          [
            ['tree', 'graft_of', 'Ağaç'],
            ['report', 'trees', 'Rapor'],
          ] as const
        ).map(([type, field, label]) => ({
          ...{ kind: 'linked' as const, id: `linked:${type}.${field}`, label: both(label) },
          ...{ type, field },
        })),
      ],
    },
    { id: 'history', label: null, boxes: [{ kind: 'history', id: 'history', label: null }] },
  ],
  lists: {
    kinds: [
      { id: 'oak', label: both('Meşe (ulu)'), short: both('Meşe'), active: true },
      { id: 'pine', label: both('Çam'), color: 'green', active: true },
    ],
    years: [{ id: 'y1', label: both('Birinci yıl'), active: true }],
  },
}
/** Of a type without a number and with no lists. */
export const GROVE_CARD: CardLayout = {
  ...{ type: 'grove', label: both('Koru'), stamp: STAMP, person: PERSON, lists: {} },
  header: { fields: [], namedBy: ['hill', 'valley'] },
  tabs: [
    {
      ...{ id: 'general', label: null },
      boxes: [
        {
          ...{ kind: 'facts', id: 'rest', label: null },
          fields: [fieldOf('soil', 'Toprak'), fieldOf('valley', 'Vadi', 'link')],
        },
      ],
    },
    { id: 'history', label: null, boxes: [{ kind: 'history', id: 'history', label: null }] },
  ],
}

export const linkTo = (id: string, key: string | null, more: object = {}): object => ({
  ...{ link: `link-${id}`, id, key, label: key },
  ...more,
})
export const cell = (...items: readonly object[]): object => ({ items, hasHidden: false })

export const treeRecord = (
  id: string,
  values: Readonly<Record<string, unknown>> = {},
  more: Partial<CardRecord> = {},
): CardRecord => ({
  ...{ id, version: 1, key: `Koru / ${id}`, closed: [], unmet: [], stamp: STAMP },
  values: {
    ...{ grove: cell(linkTo('grove-1', 'K1')), owner: { id: 'p', name: 'Örnek Bahçe' } },
    ...{ graft_of: cell(), birds: cell(), rings: [], kind: 'oak', height: 6, note: `not ${id}` },
    keepers: cell(linkTo('keeper-1', 'B-1', { slot: 0 }), linkTo('keeper-1', 'B-1', { slot: 2 })),
    sides: { north: { bark: 'kalın', moss: null }, south: { bark: null } },
    care: {
      prune: { share: 10, rule: 'kural-1', report: cell(), damage: null },
      water: { share: 0, rule: 'kural-1', report: cell(), damage: null },
      spray: { share: null, rule: null, report: cell(), damage: null },
    },
    felled_why: null,
    ...values,
  },
  ...more,
})

export const linkedGroup = (
  type: string,
  field: string,
  ids: readonly string[],
  more: Partial<LinkedGroup> = {},
): LinkedGroup => ({
  ...{ type, field, label: both(type), columns: [fieldOf('size', 'Boyut')], lists: {} },
  ...{ count: ids.length, hasMore: false },
  records: ids.map((id) => ({ id, key: `no ${id}`, values: { size: `s-${id}` }, closed: [] })),
  ...more,
})
export const linkedOf = (...groups: LinkedGroup[]): LinkedRecords => ({ groups, stamp: STAMP })

export const refused = (code: ErrorCode, more: Partial<ApiError> = {}): ApiResult<never> => ({
  ok: false,
  error: { ...{ code, fields: [], retryAfterSeconds: null }, ...more },
})
export const given = <T>(data: T): ApiResult<T> => ({ ok: true, data })

type Answer<T> = ApiResult<T> | Promise<ApiResult<T>>
/** What the server says, as long as the test does not say another thing. */
export interface CardServer {
  card: (type: string) => Answer<CardLayout>
  record: (type: string, id: string) => Answer<CardRecord>
  linked: (type: string, id: string, after?: string) => Answer<LinkedRecords>
  history: (type: string, id: string) => Answer<RecordHistory>
  /** 'card tree', 'record tree-1', 'linked tree-1 nest.tree after x' */
  readonly asked: string[]
  readonly outdated: number
  readonly others: number
  /** The table is read again: another reader, of the rights of now. */
  readonly reader: (stamp?: string) => CardReader
}

/** A question whose answer waits until the test gives it. */
export function held<T>(): { readonly answer: Promise<T>; readonly give: (value: T) => void } {
  let give: (value: T) => void = () => undefined
  const answer = new Promise<T>((resolve) => {
    give = resolve
  })
  return { answer, give }
}

/** `atOnce`: so many questions are on their way together, and may be answered in any order. */
export function cardServer(onOutdated: () => void = () => undefined, atOnce = 1): CardServer {
  const asked: string[] = []
  const lane = createLane(atOnce)
  let [outdated, others] = [0, 0]
  const records: CardReaderOptions['records'] = {
    options: () => Promise.resolve(refused('internal_error')),
    card: async (_project, type) => {
      asked.push(`card ${type}`)
      return server.card(type)
    },
    cardRecord: async (_project, type, id) => {
      asked.push(`record ${id}`)
      return server.record(type, id)
    },
    linkedRecords: async (_project, type, id, page_) => {
      asked.push(
        page_ === undefined ? `linked ${id}` : `linked ${id} ${page_.group} after ${page_.after}`,
      )
      return server.linked(type, id, page_?.after)
    },
    recordHistory: async (_project, type, id) => {
      asked.push(`history ${id}`)
      return server.history(type, id)
    },
  }
  const server: CardServer = {
    card: (type) => given(type === 'tree' ? TREE_CARD : GROVE_CARD),
    record: (_type, id) => given(treeRecord(id)),
    linked: () => given(linkedOf()),
    history: () => given(page([], { stamp: STAMP })),
    asked,
    get outdated() {
      return outdated
    },
    get others() {
      return others
    },
    reader: (stamp = STAMP) =>
      createCardReader({
        ...{ records, projectId: 'project', person: PERSON, stamp, lane },
        onOutdated: () => {
          outdated += 1
          onOutdated()
        },
        onOtherPerson: () => {
          others += 1
        },
      }),
  }
  return server
}
