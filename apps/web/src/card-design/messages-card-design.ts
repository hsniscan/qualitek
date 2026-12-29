import type { Locale } from '../messages.ts'

// Texts of "Kartı düzenle" (card-design/; decision 0032, 7c). They come with its panel; the button that opens it is a text
// of the card (card/messages-card.ts). What a type, a box and a field are called comes from the definition, and a name is
// never given an ending: the sentences are written around it.

export const cardDesignTr = {
  title: 'Kartı düzenle',
  about: '{name} kartı',
  effect_title: 'Kaydetmeden önce',
  for_all: 'Projedeki herkes için',
  for_all_text: 'Buradaki değişiklik “{name}” kartını herkeste değiştirir.',

  reading: 'Kart okunuyor…',
  unread: 'Kartın düzeni okunamadı.',
  read_again: 'Yeniden dene',
  outdated:
    'Bu proje hazır paketin eski sürümüyle kurulmuş, bu yüzden kartları düzenlenemiyor. Kartları düzenlemek için yeni bir proje açın.',

  tab: '{name} sekmesi',
  unnamed: 'Adsız başlık',
  table: 'tablo',
  table_text: 'Bütün olarak taşınır.',
  off: 'herkes için kapalı',
  empty: 'Boş; kaydedince kalkar',
  empty_now: 'Şimdi içinde alan yok.',
  rest_about_one: '{n} alan, hiçbir başlığa konmayanlar',
  rest_about: '{n} alan, hiçbir başlığa konmayanlar',
  custom_about: 'Projede eklenen sütunlar',
  hidden: 'Karttan gizlenenler',
  hidden_text: 'Geri getirmek için seçip “Taşı”ya basın.',

  chosen_one: '{n} alan seçildi',
  chosen: '{n} alan seçildi',
  hide: 'Gizle',
  move: 'Taşı',
  was_moved_one: '{n} alan taşındı.',
  was_moved: '{n} alan taşındı.',
  was_hidden_one: '{n} alan gizlendi.',
  was_hidden: '{n} alan gizlendi.',
  cancel: 'Vazgeç',
  next: 'Devam',
  where_one: '{n} alan hangi başlığın altına taşınsın?',
  where: '{n} alan hangi başlığın altına taşınsın?',
  here: 'şimdi burada',
  new_box_general: 'Genel’de yeni başlık…',
  new_box: '{name} sekmesinde yeni başlık…',
  new_tab: 'Yeni sekme…',

  name_tab: 'Yeni sekme',
  name_box: '{name} sekmesinde yeni başlık',
  tab_name: 'Sekmenin adı',
  box_name: 'Başlığın adı',
  first_box_name: 'İlk başlığın adı',
  goes_in: 'İçine geçecek alanlar',
  make: 'Tamam',

  tab_empty: 'Sekmenin adını yazın.',
  box_empty: 'Başlığın adını yazın.',
  name_long: 'Ad en çok 60 harf olabilir.',
  name_unseen: 'Adın içinde görünmeyen bir harf var. Adı silip elle yazın.',
  tab_same: 'Kartta bu adda bir sekme var. Başka bir ad verin.',
  box_same: 'Bu sekmede bu adda bir başlık var. Başka bir ad verin.',
  name_fixed: 'Bu ad kartın kendi bölümlerinden birinin adı. Başka bir ad verin.',
  tab_many: 'Kartta en çok 30 sekme olabilir. Alanları var olan bir sekmeye taşıyın.',
  box_many: 'Kartta en çok 100 başlık olabilir. Alanları var olan bir başlığa taşıyın.',

  asking: 'Özet hazırlanıyor…',
  effect_tab: 'Yeni sekme',
  effect_tab_text: ' sekmesi; içinde yeni başlık:',
  effect_box: 'Yeni başlık',
  effect_box_in: '{tab} sekmesinde',
  effect_moved: 'Yeri değişen alanlar',
  effect_moved_to: '“{box}” başlığına ({tab} sekmesi):',
  effect_moved_in: '“{box}” başlığının içinde ({tab} sekmesi):',
  effect_shown: 'Kartta yeniden görünen {n} alan',
  effect_shown_one: 'Kartta yeniden görünen {n} alan',
  effect_hidden: 'Kartta gizlenen {n} alan',
  effect_hidden_one: 'Kartta gizlenen {n} alan',
  effect_hidden_text: 'İçlerindeki bilgi silinmez, tabloda durur; gizlenen alana karttan yazılmaz.',
  effect_hidden_text_one:
    'İçindeki bilgi silinmez, tabloda durur; gizlenen alana karttan yazılmaz.',
  effect_hidden_text_only: 'İçlerindeki bilgi silinmez; gizlenen alana karttan yazılmaz.',
  effect_hidden_text_only_one: 'İçindeki bilgi silinmez; gizlenen alana karttan yazılmaz.',
  effect_no_column:
    'Hiçbir tabloda sütunu olmayanlar: {names}. Ne tabloda ne kartta görünürler; bu ekrandan yeniden gösterebilirsiniz.',
  effect_closed: 'Kapalı başlığa geçen alanlar',
  effect_closed_text:
    '“{box}” başlığı herkes için kapalı: içindeki alanlar kimsenin kartında görünmez.',
  effect_opened: 'Kapalı başlıktan çıkan alanlar',
  effect_opened_text: 'Görme yetkisi olan herkesin kartında yeniden görünürler.',
  effect_removed: 'Kalkanlar',
  effect_removed_tabs: 'Boş kaldığı için kalkan sekme: {names}.',
  effect_removed_boxes: 'Boş kaldığı için kalkan başlık: {names}.',
  effect_whose: 'Kimin kartı değişir',
  effect_whose_text: '“{name}” kartını gören herkesin; taşeron ve işveren dahil.',
  effect_same: 'Değişmeyenler',
  effect_same_text:
    'Kimin hangi bilgiyi görebildiği, “Roller” sayfasındaki gibi kalır. Öteki kayıtların kartı değişmez.',
  ends_install:
    'Bu, projede yapılan ilk değişiklik. Kaydedince paket kurulumu artık geri alınamaz.',
  back: 'Geri dön',
  agree: 'Herkes için kaydet',
  saving: 'Kaydediliyor…',
  again_button: 'Yeniden dene',

  done: '{name} kartı herkes için değişti.',
  last: 'Son değişiklik: {name} kartı düzenlendi.',
  undone: '{name} kartı eski haline döndü.',
  count_tabs_one: '{n} sekme eklendi',
  count_tabs: '{n} sekme eklendi',
  count_boxes_one: '{n} başlık eklendi',
  count_boxes: '{n} başlık eklendi',
  count_both: '{tabs} sekme ve {boxes} başlık eklendi',
  count_moved_one: '{n} alan taşındı',
  count_moved: '{n} alan taşındı',
  count_hidden_one: '{n} alan karttan gizlendi',
  count_hidden: '{n} alan karttan gizlendi',
  count_shown_one: '{n} alan yeniden göründü',
  count_shown: '{n} alan yeniden göründü',
  undo: 'Geri al',
  undoing: 'Geri alınıyor…',

  as_it_is: 'Kart zaten böyle; değişen bir şey yok.',
  again:
    'Siz bakarken projede başka bir değişiklik kaydedildi. Özet yenilendi; yeniden okuyup onaylayın.',
  carried: 'Siz bakarken bu kart değişti. Yaptıklarınız yeni karta taşındı.',
  lost: 'Şunlar istediğiniz yere konamadı, şimdiki yerinde duruyor: {names}.',
  waiting: 'Şu anda başka bir değişiklik kaydediliyor; bitmesi bekleniyor…',
  busy: 'Şu anda başka bir değişiklik kaydediliyor. Sizinki kaydedilmedi; biraz sonra yeniden deneyin.',
  keeps_changing:
    'Projede arka arkaya değişiklik kaydediliyor. Yaptıklarınız duruyor; biraz sonra yeniden deneyin.',
  rejected: 'Kart bu haliyle kaydedilemiyor. Hiçbir şey değişmedi; yaptıklarınız duruyor.',
  not_latest:
    'Geri alınmadı: siz bakarken projede başka bir değişiklik yapılmış. Yalnız en son değişiklik geri alınabilir.',
  already_undone: 'Bu değişiklik zaten geri alınmış.',
  archived: 'Bu proje arşivlendi. Arşivdeki projenin kartları değiştirilemez.',
  save_unknown:
    'Sunucudan cevap alınamadı; kartın kaydedilip kaydedilmediği bilinmiyor. Yeniden basın: değişiklik ikinci kez yapılmaz.',
  undo_unknown:
    'Sunucudan cevap alınamadı; değişikliğin geri alınıp alınmadığı bilinmiyor. Yeniden basabilirsiniz.',

  locked: 'Bu kartı artık düzenleyemezsiniz.',
  locked_unknown:
    'Bu kartı artık düzenleyemezsiniz. Son yaptığınızın kaydedilip kaydedilmediği bilinmiyor.',
  close: 'Kapat',
  leave_title: 'Kart kaydedilmedi',
  leave_text: 'Burada yaptıklarınız silinsin mi?',
  leave: 'Sil ve çık',
  leave_unknown_title: 'Pencere kapatılsın mı?',
  leave_unknown_save:
    'Kartın kaydedilip kaydedilmediği bilinmiyor. Kapatırsanız karta yeniden bakın.',
  leave_unknown_undo:
    'Değişikliğin geri alınıp alınmadığı bilinmiyor. Kapatırsanız karta yeniden bakın.',
  leave_unknown: 'Kapat',
  stay: 'Burada kal',
} as const

export type CardDesignMessageKey = keyof typeof cardDesignTr

export const cardDesignEn: Readonly<Record<CardDesignMessageKey, string>> = {
  title: 'Edit the card',
  about: 'Card: {name}',
  effect_title: 'Before you save',
  for_all: 'For everybody in the project',
  for_all_text: 'What you change here changes the “{name}” card of everybody.',

  reading: 'Reading the card…',
  unread: 'The layout of the card could not be read.',
  read_again: 'Try again',
  outdated:
    'This project was set up with an old version of the ready package, so its cards cannot be edited. To edit cards, open a new project.',

  tab: 'Tab: {name}',
  unnamed: 'Section without a name',
  table: 'table',
  table_text: 'It moves as a whole.',
  off: 'closed for everybody',
  empty: 'Empty; it goes when you save',
  empty_now: 'There is no field in it now.',
  rest_about_one: '{n} field, in no section of its own',
  rest_about: '{n} fields, in no section of their own',
  custom_about: 'Columns added in this project',
  hidden: 'Hidden from the card',
  hidden_text: 'To bring one back, choose it and press “Move”.',

  chosen_one: '{n} field chosen',
  chosen: '{n} fields chosen',
  hide: 'Hide',
  move: 'Move',
  was_moved_one: '{n} field was moved.',
  was_moved: '{n} fields were moved.',
  was_hidden_one: '{n} field was hidden.',
  was_hidden: '{n} fields were hidden.',
  cancel: 'Cancel',
  next: 'Continue',
  where_one: 'Under which section shall {n} field go?',
  where: 'Under which section shall {n} fields go?',
  here: 'here now',
  new_box_general: 'New section in General…',
  new_box: 'New section in {name}…',
  new_tab: 'New tab…',

  name_tab: 'New tab',
  name_box: 'New section in {name}',
  tab_name: 'Name of the tab',
  box_name: 'Name of the section',
  first_box_name: 'Name of its first section',
  goes_in: 'Fields that go into it',
  make: 'Done',

  tab_empty: 'Type the name of the tab.',
  box_empty: 'Type the name of the section.',
  name_long: 'A name can have at most 60 letters.',
  name_unseen: 'There is a letter in the name that cannot be seen. Delete the name and type it.',
  tab_same: 'The card already has a tab of that name. Choose another name.',
  box_same: 'This tab already has a section of that name. Choose another name.',
  name_fixed: 'A part of the card itself is called that. Choose another name.',
  tab_many: 'A card can have at most 30 tabs. Move the fields to one that is there.',
  box_many: 'A card can have at most 100 sections. Move the fields to one that is there.',

  asking: 'Preparing the summary…',
  effect_tab: 'New tab',
  effect_tab_text: '; its new sections:',
  effect_box: 'New section',
  effect_box_in: 'in the tab {tab}',
  effect_moved: 'Fields that move',
  effect_moved_to: 'To the section “{box}” (tab {tab}):',
  effect_moved_in: 'Within the section “{box}” (tab {tab}):',
  effect_shown: '{n} fields shown on the card again',
  effect_shown_one: '{n} field shown on the card again',
  effect_hidden: '{n} fields hidden from the card',
  effect_hidden_one: '{n} field hidden from the card',
  effect_hidden_text:
    'What is in them is not deleted and stays in the table; a hidden field cannot be filled in on the card.',
  effect_hidden_text_one:
    'What is in it is not deleted and stays in the table; a hidden field cannot be filled in on the card.',
  effect_hidden_text_only:
    'What is in them is not deleted; a hidden field cannot be filled in on the card.',
  effect_hidden_text_only_one:
    'What is in it is not deleted; a hidden field cannot be filled in on the card.',
  effect_no_column:
    'Without a column in any table: {names}. They are seen neither in a table nor on the card; you can show them again from here.',
  effect_closed: 'Fields that go into a closed section',
  effect_closed_text:
    'The section “{box}” is closed for everybody: what is in it is on nobody’s card.',
  effect_opened: 'Fields that leave a closed section',
  effect_opened_text: 'They are on the card again of everybody who may see them.',
  effect_removed: 'What goes',
  effect_removed_tabs: 'Tabs that go because they are empty: {names}.',
  effect_removed_boxes: 'Sections that go because they are empty: {names}.',
  effect_whose: 'Whose card changes',
  effect_whose_text: 'That of everybody who sees the “{name}” card, other companies too.',
  effect_same: 'What does not change',
  effect_same_text:
    'Who may see what stays as it is on the “Roles” page. The cards of other records do not change.',
  ends_install:
    'This is the first change made in the project. Once saved, the installation of the packages can no longer be undone.',
  back: 'Go back',
  agree: 'Save for everybody',
  saving: 'Saving…',
  again_button: 'Try again',

  done: 'The {name} card was changed for everybody.',
  last: 'Last change: the {name} card was edited.',
  undone: 'The {name} card is the one of before again.',
  count_tabs_one: '{n} tab added',
  count_tabs: '{n} tabs added',
  count_boxes_one: '{n} section added',
  count_boxes: '{n} sections added',
  count_both: 'added: tabs {tabs}, sections {boxes}',
  count_moved_one: '{n} field moved',
  count_moved: '{n} fields moved',
  count_hidden_one: '{n} field hidden from the card',
  count_hidden: '{n} fields hidden from the card',
  count_shown_one: '{n} field shown again',
  count_shown: '{n} fields shown again',
  undo: 'Undo',
  undoing: 'Undoing…',

  as_it_is: 'The card is like that already; nothing would change.',
  again:
    'Something else was changed in the project while you were looking. The summary is new; read it and agree again.',
  carried: 'This card was changed while you were looking. What you did was carried over to it.',
  lost: 'These could not be put where you wanted them, and are where they stand now: {names}.',
  waiting: 'Another change is being saved right now; waiting for it…',
  busy: 'Another change is being saved right now. Yours was not saved; try again in a moment.',
  keeps_changing:
    'Changes are being saved in the project one after another. What you did is still here; try again in a moment.',
  rejected: 'The card cannot be saved like this. Nothing changed; what you did is still here.',
  not_latest:
    'Nothing was undone: something else was changed in the project while you were looking. Only the last change can be undone.',
  already_undone: 'This change was already undone.',
  archived: 'This project was archived. The cards of an archived project cannot be changed.',
  save_unknown:
    'The server did not answer; it is not known whether the card was saved. Press again: the change is not made twice.',
  undo_unknown:
    'The server did not answer; it is not known whether the change was undone. You can press again.',

  locked: 'You can no longer edit this card.',
  locked_unknown:
    'You can no longer edit this card. It is not known whether what you did last was saved.',
  close: 'Close',
  leave_title: 'The card was not saved',
  leave_text: 'Discard what you did here?',
  leave: 'Discard and leave',
  leave_unknown_title: 'Close the window?',
  leave_unknown_save:
    'It is not known whether the card was saved. If you close, look at the card again.',
  leave_unknown_undo:
    'It is not known whether the change was undone. If you close, look at the card again.',
  leave_unknown: 'Close',
  stay: 'Stay here',
}

const MESSAGES: Readonly<Record<Locale, Readonly<Record<CardDesignMessageKey, string>>>> = {
  tr: cardDesignTr,
  en: cardDesignEn,
}

export type SayCardDesign = (
  key: CardDesignMessageKey,
  params?: Readonly<Record<string, string>>,
) => string
export const sayCardDesign =
  (locale: Locale): SayCardDesign =>
  (key, params = {}) =>
    MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole)

type Counted = {
  [Key in CardDesignMessageKey]: `${Key}_one` extends CardDesignMessageKey ? Key : never
}[CardDesignMessageKey]
/** With how many there are of it, in the words for that. */
export const sayCount = (locale: Locale, key: Counted, n: number): string =>
  sayCardDesign(locale)(n === 1 ? `${key}_one` : key, { n: n.toLocaleString(locale) })
