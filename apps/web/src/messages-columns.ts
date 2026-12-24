// Texts of the "Sütunlar" panel of the record table (grid/columns/; decision 0021, section 2). Part of
// messages.ts, which is the only place that reads this file. The names of the columns come from the
// definition, not from here.

export const columnsTr = {
  columns: 'Sütunlar',
  columns_done: 'Tabloya dön',
  columns_fixed: 'Her zaman solda duranlar: {names}',
  columns_inside: '{name}: içindeki sütunlar',
  columns_up: '{name}: yukarı taşı',
  columns_down: '{name}: aşağı taşı',
  columns_place: '{name}: {n} içinde {at}. sırada',
  columns_some: '{n} / {all}',
  columns_dense: 'Sık satır',
  columns_reset: 'Baştaki düzene dön',
  columns_was_reset: 'Sütunlar baştaki düzende.',
  columns_hidden: '{n} sütun gizli',
  columns_not_saved:
    'Sütun düzeniniz kaydedilemedi. Ekranınızda duruyor, ama sayfa yenilenince kaybolur.',
} as const

export const columnsEn: Readonly<Record<keyof typeof columnsTr, string>> = {
  columns: 'Columns',
  columns_done: 'Back to the table',
  columns_fixed: 'Always at the left: {names}',
  columns_inside: '{name}: the columns in it',
  columns_up: '{name}: move up',
  columns_down: '{name}: move down',
  columns_place: '{name}: {at} of {n}',
  columns_some: '{n} / {all}',
  columns_dense: 'Low rows',
  columns_reset: 'Back to the first arrangement',
  columns_was_reset: 'The columns are as they were at first.',
  columns_hidden: '{n} columns hidden',
  columns_not_saved:
    'Your arrangement of the columns could not be saved. It stays on your screen, but is gone when the page is loaded again.',
}
