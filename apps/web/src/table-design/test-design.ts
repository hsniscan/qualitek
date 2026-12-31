import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type {
  AppliedColumn,
  ArchivedColumns,
  ArrangeEffect,
  ColumnEffect,
  ColumnPage,
  GroupEffect,
  PlacesEffect,
  ColumnOptions,
  OptionsEffect,
  StandingEffect,
  TableDesign,
  TableLayout,
} from '../api/views-client.ts'
import type { GridColumn } from '../grid/types.ts'
import { named } from '../test/fixtures.ts'
import type { LinkPlace } from './places-draft.ts'

// A made-up table, and a server that answers what the test tells it.

const column = (path: string, name: string, more: Partial<GridColumn> = {}): GridColumn => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  ...more,
})
export const LIFT_COLUMNS: readonly GridColumn[] = [
  column('lift_no', 'Asansör no', { frozen: true }),
  column('load', 'Yük', { type: 'number', unit: 'kg' }),
  column('door.width', 'Kapı, En', { top: { id: 'parts.door', label: named('Kapı') } }),
  column('cabin.width', 'Kabin, En', { top: { id: 'parts.cabin', label: named('Kabin') } }),
  column('built', 'Yapıldı', { type: 'date' }),
  column('other', 'Başka bölümün sütunu'),
]
/** What an arrangement for everybody is begun from, of a table nobody has arranged. */
export const layoutOf = (
  columns: readonly GridColumn[],
  needed: readonly string[] = [],
): TableLayout => ({
  columns: columns.map(({ path, label, top, frozen }) => ({
    ...{ path, label },
    ...(top == null ? {} : { top: { id: top.id, label: top.label } }),
    ...(frozen === true ? { frozen } : {}),
    ...(needed.includes(path) ? { needed: true as const } : {}),
  })),
  hidden: [],
  ready: columns.map(({ path }) => path),
})
export const DESIGN: TableDesign = {
  baseVersionId: 'version-1',
  isOutdated: false,
  places: [
    { after: 'lift_no', label: named('Asansör no') },
    { after: 'load', label: named('Yük') },
    { after: 'group:parts', label: named('Parçalar') },
    { after: 'built', label: named('Yapıldı') },
  ],
  columns: [
    { field: 'lift_no', place: 'lift_no', label: named('Asansör no'), isKey: true },
    { field: 'load', place: 'load', label: named('Yük') },
    { field: null, place: 'group:parts', label: named('Parçalar'), why: 'heading' },
    { field: 'built', place: 'built', label: named('Yapıldı') },
    { field: null, place: 'other', label: named('Başka bölümün sütunu'), why: 'linked' },
  ],
  layout: layoutOf(LIFT_COLUMNS),
  archived: 0,
  undo: null,
}
const role = (id: string, name: string): ColumnEffect['sees'][number] => ({
  role: id,
  label: named(name),
})
export const EFFECT: ColumnEffect = {
  ...{ table: named('Asansör listesi'), after: named('Yük') },
  sees: [role('a', 'Yönetici'), role('b', 'Mühendis'), role('c', 'İzleyen')],
  writes: [role('a', 'Yönetici'), role('b', 'Mühendis')],
  hidden: [role('d', 'Taşeron')],
  ...{ isRuleTable: false, endsInstallUndo: false },
}
/** With roles outside the house: one that writes, one that only reads, and one this person can give nothing. */
export const OPENABLE: ColumnEffect = {
  ...EFFECT,
  hidden: [role('d', 'Taşeron'), role('e', 'İşveren'), role('f', 'Gözetim')],
  outside: [
    { ...role('f', 'Gözetim'), reach: 'assigned', may: [], gets: 'nothing' },
    { ...role('d', 'Taşeron'), reach: 'own', may: ['see', 'write'], gets: 'nothing' },
    { ...role('e', 'İşveren'), reach: 'all', may: ['see'], gets: 'nothing' },
  ],
}
/** Ready lists a new column can take its options from, in no order. */
export const READY_LISTS: NonNullable<TableDesign['lists']> = [
  { id: 'wear', label: named('Yıpranma'), options: ['Az', 'Orta', 'Çok'].map(named) },
  { id: 'answers', label: named('Cevaplar'), options: ['Kabul', 'Ret'].map(named) },
  {
    ...{ id: 'faults', label: named('Çizik türleri') },
    options: ['Ezik', 'Pas', 'Kopuk', 'Işıksız', 'Gürültü'].map(named),
  },
]
/** Of a column that is taken away, or comes back. */
export const standing = (
  kind: StandingEffect['kind'],
  more: Partial<StandingEffect> = {},
): StandingEffect => ({
  ...{ kind, label: named('Yük'), tables: [named('Asansör listesi')], places: ['filter', 'form'] },
  sees: [role('a', 'Yönetici'), role('b', 'Mühendis')],
  ...{ hidden: [role('d', 'Taşeron')], skipped: 0, endsInstallUndo: false },
  ...more,
})
/** Of another arrangement for everybody. */
export const arrangeEffect = (more: Partial<ArrangeEffect> = {}): ArrangeEffect => ({
  ...{ kind: 'arrange', table: named('Asansör listesi'), moved: [], hidden: [], shown: [] },
  ...{ filledUnseen: [], endsInstallUndo: false },
  ...more,
})
/** The options of a column, which two tables use: one that is kept by a rule, one that is free, and one turned off. */
export const OPTIONS: ColumnOptions = {
  ...{ onlyNames: false, limit: 200, ruleTables: [] },
  tables: [named('Asansör listesi'), named('Bakım')],
  items: [
    {
      ...{ id: 'north', label: named('Kuzey'), isOpen: true },
      keptBy: [{ kind: 'rule_rows', labels: [named('Bakım kuralları')], rows: 3 }],
    },
    { id: 'south', label: named('Güney'), isOpen: true, keptBy: [] },
    { id: 'east', label: named('Doğu'), isOpen: false, keptBy: [] },
  ],
}
export const optionsEffect = (more: Partial<OptionsEffect> = {}): OptionsEffect => ({
  ...{ kind: 'options', renamed: [], added: [], closed: [], opened: [], onlyNames: false },
  ...{ tables: OPTIONS.tables, ruleTables: [], endsInstallUndo: false },
  ...more,
})
/** A link with places: two under one heading, one without; the last one is free. */
const place = (
  n: number,
  group: string | null,
  label: string,
  more: Partial<LinkPlace> = {},
): LinkPlace => ({
  ...{ place: n, group: group === null ? null : named(group), label: named(label) },
  name: named(group === null ? label : `${group}, ${label}`),
  ...{ isInTable: true, filled: 0, isWritten: false, keptBy: [] },
  ...more,
})
export const PLACE_ITEMS: readonly LinkPlace[] = [
  place(0, 'Gündüz', 'Usta 1', { filled: 2399, isWritten: true }),
  place(1, 'Gündüz', 'Usta 2', { filled: 1, isWritten: true }),
  place(2, 'Gece', 'Usta 1'),
]
export const placesPage = (items: readonly LinkPlace[], limit = 12): ColumnPage => ({
  ...{ field: 'crew', label: named('Ekip'), type: 'link', isCustom: false, sees: EFFECT.sees },
  ...{ filled: 2400, removal: { isAllowed: false, places: [] } },
  places: { limit, items: [...items] },
})
export const PLACES: ColumnPage = placesPage(PLACE_ITEMS)
const PLACE_COLUMNS: readonly GridColumn[] = PLACE_ITEMS.map(({ place: n, name }) =>
  column(`crew[${String(n)}]`, name['tr'] ?? ''),
)
/** The table of the lifts with these places in it, the third to the left of the others, and a group that takes a column. */
export const PLACED: TableDesign = {
  ...DESIGN,
  columns: [
    ...DESIGN.columns.map((one) =>
      one.place === 'group:parts' ? { ...one, group: { id: 'parts', isOpen: true } } : one,
    ),
    ...PLACE_ITEMS.map(({ place: n, name }) => ({
      ...{ field: null, place: `crew[${String(n)}]`, label: name, why: 'heading' as const },
      places: 'crew',
    })),
  ],
  places: [
    ...DESIGN.places,
    ...PLACE_ITEMS.map(({ place: n, name }) => ({ after: `crew[${String(n)}]`, label: name })),
  ],
  layout: layoutOf([...LIFT_COLUMNS, ...[2, 0, 1].flatMap((n) => PLACE_COLUMNS[n] ?? [])]),
}
export const placesEffect = (more: Partial<PlacesEffect> = {}): PlacesEffect => ({
  ...{ kind: 'places', renamed: [], added: [], removed: null, moved: [] },
  ...{ sees: EFFECT.sees, writes: EFFECT.writes },
  ...{ tables: [named('Asansör listesi')], endsInstallUndo: false },
  ...more,
})
/** As the server says it: of no column it stands beside. */
export const groupEffect = (more: Partial<GroupEffect> = {}): GroupEffect => ({
  ...{ kind: 'group_field', group: named('Parçalar'), table: OPENABLE.table },
  ...{ sees: OPENABLE.sees, writes: OPENABLE.writes, hidden: OPENABLE.hidden },
  ...{ outside: OPENABLE.outside, isRuleTable: false, endsInstallUndo: false },
  names: [named('Kapı, Belge'), named('Kabin, Belge')],
  tables: [named('Asansör listesi')],
  ...more,
})
export type Archived = ArchivedColumns['columns'][number]
/** A column that was taken away. */
export const GONE: Archived = {
  ...{ field: 'speed', label: named('Hız'), type: 'text', filled: 312 },
  ...{ at: '2026-12-26T11:20:00.000Z', by: 'Can Deneme', isNameTaken: false },
}
export const applied = (id: string, more: Partial<AppliedColumn> = {}): AppliedColumn => ({
  ...{ id, versionId: 'version-2', field: 'field_0a1b2c3d4e5f', at: '2026-12-26T10:00:00.000Z' },
  ...more,
})
export const undoOf = (
  patchId: string,
  isUsed = false,
  name = 'Boya',
): NonNullable<TableDesign['undo']> => ({
  ...{ patchId, is: 'add', label: named(name), at: '2026-12-26T10:00:00.000Z', isUsed },
})

export const yes = <T>(data: T): ApiResult<T> => ({ ok: true, data })
export const no = (code: ErrorCode): ApiResult<never> => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds: null },
})
