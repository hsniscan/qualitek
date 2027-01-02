// Values that wait for the yes of the main company (proposals/; decision 0034 §7), as far as they are told over the
// table. What the windows say comes with them (proposals/messages-windows.ts).

export const proposalsTr = {
  proposals_strip: 'Onay bekleyen sonuçlar: {values} değer, {records} {type}.',
  proposals_record: 'kayıt',
  proposals_open: 'Listeyi aç',
  proposals_open_name: 'Onay bekleyen sonuçlar: listeyi aç',
  proposals_own: 'Önerilerim',
  proposals_own_n: 'Önerilerim ({n})',
  proposals_own_n_name: 'Önerilerim, {n} değer onay bekliyor',
  proposals_waits: 'Onay bekliyor: {value}',
  proposals_outrun: 'Değer değişti, onaylanamaz: {value}',
  proposals_empty: 'boş',
  proposals_failed: 'Öneri penceresi açılamadı. Yeniden deneyin.',
} as const

export const proposalsEn: Record<keyof typeof proposalsTr, string> = {
  proposals_strip: 'Results waiting for approval: {values} values, {records} {type}.',
  proposals_record: 'records',
  proposals_open: 'Open the list',
  proposals_open_name: 'Results waiting for approval: open the list',
  proposals_own: 'My proposals',
  proposals_own_n: 'My proposals ({n})',
  proposals_own_n_name: 'My proposals, {n} values wait for approval',
  proposals_waits: 'Waiting for approval: {value}',
  proposals_outrun: 'The value has changed, this cannot be approved: {value}',
  proposals_empty: 'empty',
  proposals_failed: 'The window of the proposals could not be opened. Try again.',
}
