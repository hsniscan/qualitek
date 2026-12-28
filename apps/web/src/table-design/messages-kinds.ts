// Texts of a column with options, people or companies in it, and of what other companies get of a new column (decision
// 0031, "6b-3'ün tarifi"). A part of messages-design.ts, whose `sayDesign` says them. `**` stands around what is bold.

export const kindTr = {
  type_choice_hint: 'listeden seçilir',
  type_user_hint: 'projedeki kişiler',
  type_party_hint: 'projedeki firmalar',

  source: 'Seçenekler nereden gelsin?',
  source_list: 'Hazır bir liste',
  source_list_hint: 'projede var olan',
  source_own: 'Kendim yazacağım',
  source_own_hint: 'yalnız bu sütun için',
  list_choose: 'Liste seçin',
  list_change: 'Listeyi değiştir',
  list_none: 'Bir liste seçin.',
  list_lost: 'Seçtiğiniz liste artık kullanılamıyor. Başka bir liste seçin.',
  options_more: '{names} ve {n} seçenek daha',

  lists_title: 'Hangi listeden seçilsin?',
  lists_text: 'Sütunda bu listedeki seçeneklerden biri seçilir.',
  lists_search: 'Listenin ya da seçeneğin adı',
  lists_use: 'Bu listeyi kullan',
  lists_not_found: 'Bu adla liste ya da seçenek yok.',
  lists_empty: 'Bu tabloda kullanılabilecek hazır liste yok. Seçenekleri kendiniz yazabilirsiniz.',

  options: 'Seçenekler',
  option_n: '{n}. seçenek',
  option_add: 'Seçenek ekle',
  option_remove: 'Çıkar',
  option_remove_name: '{name}: çıkar',
  option_move: 'Sürükleyin ya da yukarı ve aşağı ok tuşlarına basın.',
  option_move_name: '{name}: sırasını değiştir',
  options_text:
    'Bu sütunda yalnız buradaki seçenekler seçilebilir. Sütun boşken geri alıp düzeltebilirsiniz.',
  options_full: 'En çok 30 seçenek yazılabilir.',
  options_few: 'En az iki seçenek yazın.',
  option_long: 'Seçenek en çok 60 harf olabilir.',
  option_unseen: 'Seçeneğin içinde görünmeyen bir harf var. Seçeneği silip elle yazın.',
  option_same: 'Bu seçenek yukarıda zaten var.',
  options_refused: 'Seçenekler bu haliyle kaydedilemiyor. Değiştirip yeniden deneyin.',

  type_with_options: '{type}: {options}',
  party_only_said: 'Kaydı o firmaya açmaz, yalnız bilgidir.',
  writes: 'Kendi firmanızda görür ve yazar',
  sees: 'Kendi firmanızda görür, yazamaz',
  outside: 'Dış firmaların rolleri',
  outside_text:
    'Siz açmadıkça görmezler. İsterseniz şimdi açın; “Roller” sayfasından sonra da değişir.',
  gets_nothing: 'Görmez',
  gets_see: 'Görür',
  gets_write: 'Görür ve yazar',
  own_write:
    '**{name}** kendi firmasının kayıtlarında görür ve yazar; ona verilmiş kayıtlarda yalnız görür.',
  own_see: '**{name}** kendi firmasına ait ya da ona verilmiş kayıtlarda görür.',
  assigned_write: '**{name}** kendisine atanan ve kendi açtığı kayıtlarda görür ve yazar.',
  assigned_see: '**{name}** kendisine atanan ve kendi açtığı kayıtlarda görür.',
  sees_companies: 'Firma seçerken projedeki **bütün firmaların adını** görür.',
  sees_own_people: 'Kişi seçerken yalnız kendi firmasının kişilerini görür.',
  unopened: 'Şu rollere açtığınız hak artık verilemiyor, “Görmez”e döndü: {names}.',
} as const

export const kindEn: Readonly<Record<keyof typeof kindTr, string>> = {
  type_choice_hint: 'chosen from a list',
  type_user_hint: 'the people of the project',
  type_party_hint: 'the companies of the project',

  source: 'Where do the options come from?',
  source_list: 'A ready list',
  source_list_hint: 'there is in the project',
  source_own: 'I will write them',
  source_own_hint: 'for this column alone',
  list_choose: 'Choose a list',
  list_change: 'Change the list',
  list_none: 'Choose a list.',
  list_lost: 'The list you chose can no longer be used. Choose another one.',
  options_more: '{names} and {n} more',

  lists_title: 'Which list are they chosen from?',
  lists_text: 'One of the options of this list is chosen in the column.',
  lists_search: 'Name of the list or of an option',
  lists_use: 'Use this list',
  lists_not_found: 'No list and no option has that name.',
  lists_empty: 'There is no ready list this table can use. You can write the options yourself.',

  options: 'Options',
  option_n: 'Option {n}',
  option_add: 'Add an option',
  option_remove: 'Remove',
  option_remove_name: '{name}: remove',
  option_move: 'Drag it, or press the up and down arrow keys.',
  option_move_name: '{name}: change its place',
  options_text:
    'Only the options here can be chosen in this column. While the column is empty you can undo it and correct them.',
  options_full: 'At most 30 options can be written.',
  options_few: 'Write at least two options.',
  option_long: 'An option can have at most 60 letters.',
  option_unseen:
    'There is a letter in the option that cannot be seen. Delete the option and type it.',
  option_same: 'This option is there already, further up.',
  options_refused: 'The options cannot be saved like this. Change them and try again.',

  type_with_options: '{type}: {options}',
  party_only_said: 'It does not open the record to that company; it is only a note.',
  writes: 'In your own company: see it and write in it',
  sees: 'In your own company: see it, but cannot write in it',
  outside: 'The roles of other companies',
  outside_text:
    'They do not see it unless you open it. You can open it now; it can be changed later on the “Roles” page too.',
  gets_nothing: 'Does not see it',
  gets_see: 'Sees it',
  gets_write: 'Sees it and writes in it',
  own_write:
    '**{name}** sees it and writes in it in the records of its own company; in those that were given to it, it only sees it.',
  own_see: '**{name}** sees it in the records that belong to its own company or were given to it.',
  assigned_write:
    '**{name}** sees it and writes in it in the records assigned to them and in those they opened.',
  assigned_see: '**{name}** sees it in the records assigned to them and in those they opened.',
  sees_companies: 'When choosing a company they see **the names of all companies** in the project.',
  sees_own_people: 'When choosing a person they see only the people of their own company.',
  unopened:
    'What you opened to these roles can no longer be given; they do not see the column again: {names}.',
}
