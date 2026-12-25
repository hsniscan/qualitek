import type { Locale } from '../../messages.ts'

// The page a new row is filled in on, on a narrow screen (decision 0024, section 10.7). Read with what writing takes,
// as messages-cells.ts. {name} is what the definition calls such a record.

export const pageTr = {
  came: 'Eğik yazılanlar önceki satırdan geldi, dokunup değiştirebilirsiniz.',
  came_first: 'Eğik yazılanlar hazır geldi, dokunup değiştirebilirsiniz.',
  came_one: 'hazır geldi',
  row: '{name}, {number}',
  more: 'Öteki alanlar',
  filled: '{n} dolu',
  save: 'Kaydet',
  save_next: 'Kaydet ve sıradaki',
  close: 'Kapat',
  before: 'Önceki alan',
  next: 'Sonraki alan',
  done: 'Tamam',

  saved: '{number} kaydedildi',
  saved_unnamed: 'Satır kaydedildi',
  not_saved: '{n} satır kaydedilmedi',
  show: 'Göster',

  leaving: 'Bu satır kaydedilmedi',
  leaving_text: 'Kaydederseniz sayfada gördüğünüz değerlerle kaydolur.',
  leaving_half: 'Eksik ya da hatalı alanı olduğu için şimdi kaydedilemez.',
  keep: 'Tabloda dursun',
  discard: 'Satırdan vazgeç',
  back: 'Dön',

  tip_open: 'Yeni açmak için sayfanın üstündeki “{button}” düğmesine basın.',
  decide: 'Karar vermek için sayfada bu alanın altındaki düğmeye basın.',
} as const

export type PageMessageKey = keyof typeof pageTr

export const pageEn: Readonly<Record<PageMessageKey, string>> = {
  came: 'What is in italics came from the row before. Tap it to change it.',
  came_first: 'What is in italics was there already. Tap it to change it.',
  came_one: 'was there already',
  row: '{name}, {number}',
  more: 'Other fields',
  filled: '{n} filled in',
  save: 'Save',
  save_next: 'Save and next',
  close: 'Close',
  before: 'Previous field',
  next: 'Next field',
  done: 'Done',

  saved: '{number} saved',
  saved_unnamed: 'Row saved',
  not_saved: 'Rows not saved: {n}',
  show: 'Show',

  leaving: 'This row is not saved',
  leaving_text: 'It is saved with what you see on the page.',
  leaving_half: 'It cannot be saved now: a field is missing or wrong.',
  keep: 'Leave it in the table',
  discard: 'Discard the row',
  back: 'Go back',

  tip_open: 'To open a new one, press “{button}” at the top of the page.',
  decide: 'To decide, press the button under this field on the page.',
}

const MESSAGES = { tr: pageTr, en: pageEn } as const
type Params = Readonly<Record<string, string | number>>

export const pageText = (locale: Locale, key: PageMessageKey, params: Params = {}): string =>
  MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) =>
    String(params[name] ?? whole),
  )
