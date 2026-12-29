import type { Locale } from '../messages.ts'

// Texts of the card of a record (decision 0032). Not part of messages.ts, as messages-history.ts: they come with the
// card, not with the first page.

export const cardTr = {
  card: 'Kayıt kartı',
  tabs: 'Kartın bölümleri',
  tab_general: 'Genel',
  tab_links: 'Bağlantılar',
  tab_history: 'Geçmiş',

  box_parents: 'Bağlı olduğu kayıtlar',
  box_rest: 'Öteki bilgiler',
  box_custom: 'Ek alanlar',
  box_custom_about: 'Projede eklenen sütunlar',
  change_about: 'Değiştirmek için değere basın',
  change_value: '{name}: {value}, değiştir',
  saved: 'Kaydedildi',
  waits: 'Bekliyor',
  said_saved: '{names}: kaydedildi',
  not_here_many:
    'Burada 20’den çok kayıt var. Bu kadar çok kaydı olan alan karttan henüz değiştirilemiyor.',
  not_here_through:
    'Bu alandaki kayıtların yanında ek bilgi de duruyor. Böyle bir alan karttan henüz değiştirilemiyor.',
  not_renewed: 'Yenilenemedi. Gördüğünüz değerler eski olabilir.',
  box_own_links: 'Bu kaydın bağlandıkları',
  box_linked: 'Bu kayda bağlananlar',
  box_previous: 'Önceki numaralar',
  box_changes: 'Değişiklikler',

  number: 'No',
  row: 'Satır',
  empty: 'boş',
  no_info: 'Gösterilecek bilgi yok.',
  no_records: 'Gösterilecek kayıt yok.',
  rest: 'Gerisini göster',
  rest_of: 'Gerisini göster: {name}',
  rest_reading: 'Okunuyor…',
  rest_unread: 'Gerisi okunamadı.',

  reading: 'Kart okunuyor…',
  linked_reading: 'Bağlı kayıtlar okunuyor…',
  gone: 'Bu kayıt bulunamadı ya da görme yetkiniz yok.',
  unread: 'Kart okunamadı.',
  linked_unread: 'Bağlı kayıtlar okunamadı.',
  retry: 'Yeniden dene',

  up: 'Önceki kayıt',
  down: 'Sonraki kayıt',
  back: 'Geri dön: {name}',
  back_plain: 'Geri dön',
  copy: 'Bağlantıyı kopyala',
  copied: 'Bağlantı kopyalandı.',
  not_copied: 'Bağlantı kopyalanamadı.',
  close: 'Kartı kapat',
} as const

export type CardMessageKey = keyof typeof cardTr

export const cardEn: Readonly<Record<CardMessageKey, string>> = {
  card: 'Record card',
  tabs: 'Parts of the card',
  tab_general: 'General',
  tab_links: 'Links',
  tab_history: 'History',

  box_parents: 'Belongs to',
  box_rest: 'Other information',
  box_custom: 'Extra fields',
  box_custom_about: 'Columns added in this project',
  change_about: 'Press a value to change it',
  change_value: '{name}: {value}, change',
  saved: 'Saved',
  waits: 'Waiting',
  said_saved: '{names}: saved',
  not_here_many:
    'There are more than 20 records here. A field with so many cannot be changed on the card yet.',
  not_here_through:
    'The records in this field carry details of their own. Such a field cannot be changed on the card yet.',
  not_renewed: 'Could not be refreshed. The values you see may be old.',
  box_own_links: 'Records this one links to',
  box_linked: 'Records that link to this one',
  box_previous: 'Earlier numbers',
  box_changes: 'Changes',

  number: 'No',
  row: 'Row',
  empty: 'empty',
  no_info: 'There is nothing to show.',
  no_records: 'There are no records to show.',
  rest: 'Show the rest',
  rest_of: 'Show the rest: {name}',
  rest_reading: 'Reading…',
  rest_unread: 'The rest could not be read.',

  reading: 'Reading the card…',
  linked_reading: 'Reading the linked records…',
  gone: 'This record was not found, or you may not see it.',
  unread: 'The card could not be read.',
  linked_unread: 'The linked records could not be read.',
  retry: 'Try again',

  up: 'Previous record',
  down: 'Next record',
  back: 'Back to {name}',
  back_plain: 'Back',
  copy: 'Copy the link',
  copied: 'The link was copied.',
  not_copied: 'The link could not be copied.',
  close: 'Close the card',
}

const MESSAGES = { tr: cardTr, en: cardEn } as const

export const cardText = (
  locale: Locale,
  key: CardMessageKey,
  params: Readonly<Record<string, string>> = {},
): string =>
  MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole)
