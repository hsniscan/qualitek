// Texts of the "Roles" page (decision 0014, sections 12, 13 and 15). Part of messages.ts, which is
// the only place that reads this file. The start of a key names its place:
//   roles_action_, roles_power_, roles_scope_, roles_field_   what a box is about
//   roles_effect_    the summary before something is saved;  roles_right_  its lines
//   roles_refusal_, roles_rejected_   why something was refused
// Codes with a text for every page are error_* in messages.ts; roles/labels.ts says which of them
// has its own words here.

export const rolesTr = {
  roles_heading: 'Roller',
  roles_list_label: 'Projedeki roller',
  roles_back_to_list: 'Bütün roller',
  roles_new: 'Yeni rol',
  roles_new_waiting: 'Önce açık duran yeni rolü kaydedin ya da bırakın.',
  roles_unnamed: 'Adsız',
  roles_inside: '{outer} › {inner}',
  roles_view_only: 'Rolleri görebilirsiniz; değiştirme yetkiniz yok.',
  roles_first_change:
    'İlk rol değişikliğinden sonra bu projede paket kurulumu artık geri alınamaz. Değişiklik geri alınsa bile böyledir.',
  roles_count_people: '{n} kişi',
  roles_count_invitations: '{n} açık davet',
  roles_tag_unsaved: 'Kaydedilmedi',
  roles_tag_locked: 'Kilitli',
  roles_saved: 'Rol kaydedildi.',
  roles_removed: 'Rol kaldırıldı.',
  roles_reverted: 'Son rol değişikliği geri alındı.',
  roles_unchanged: 'Değişen bir şey yok; kaydedilecek bir şey kalmadı.',

  roles_fact_people: 'Bu rolü taşıyanlar',
  roles_fact_active: '{n} etkin üye',
  roles_fact_inactive: '{n} pasif üye',
  roles_fact_nobody: 'Kimse yok',
  roles_fact_party: 'Kimler için',
  roles_fact_party_any: 'Her taraf',
  roles_fact_origin: 'Nereden geldi',
  roles_fact_origin_package: 'Hazır paketten',
  roles_fact_origin_project: 'Bu projede açıldı',

  roles_copy: 'Kopyala',
  roles_rename: 'Adını değiştir',
  roles_remove: 'Rolü kaldır',
  roles_locked_restricted:
    'Bu rol kilitli: yönetim yetkisi taşıdığı için onu yalnız hesap sahibi değiştirebilir.',
  roles_locked_own:
    'Bu rol kilitli: kendi taşıdığınız rolü siz değiştiremezsiniz. Hesap sahibi değiştirebilir.',
  roles_only_admin:
    'Rolleri değiştirebilen tek rol budur. Bu yüzden kaldırılamaz, yönetim yetkisi ve kapsamı azaltılamaz.',
  roles_held: 'Bu rol, yerine başka rol konmamış görevlerde olduğu için kaldırılamaz.',
  roles_held_heading: 'Kaldırılmasını engelleyen görevler ({n})',
  roles_held_hint:
    'Adımlarda kimin görevli olduğu şimdilik bu ekrandan değişmez. Kimseye verilmeyen rolün zararı yoktur.',
  roles_cannot_open:
    'Bu rol şu tablolarda yeni kayıt açamaz, çünkü doldurulması zorunlu alanı yazamaz:',
  roles_assigned_note:
    'İş atama, kayıt tablolarıyla birlikte gelecek. O güne kadar “Yalnız atanan işler” seçili rol yalnız kendi tarafının kayıtlarını görür.',

  roles_scope_heading: 'Hangi kayıtlar',
  roles_scope_all: 'Bütün firmalar',
  roles_scope_own: 'Yalnız kendi firması',
  roles_scope_assigned: 'Yalnız atanan işler',
  roles_scope_all_hint: 'Projedeki bütün kayıtlar.',
  roles_scope_own_hint: 'Kişinin seçili tarafına ait ya da ona verilmiş kayıtlar.',
  roles_scope_assigned_hint: 'Kişinin tarafına açıkça atanmış işler ve kendi açtıkları.',

  roles_powers_heading: 'Proje yönetimi',
  roles_power_definition_view: 'Rolleri görme',
  roles_power_definition_edit: 'Rolleri değiştirme',
  roles_power_manage_users: 'Kişileri davet etme ve yönetme',
  roles_power_ai_spend: 'Yapay zekâ kullanma (ücretlidir)',
  roles_powers_hint:
    'Bir rolün rolleri değiştirebilmesi için “Rolleri değiştirme”, “Kişileri davet etme ve yönetme” ve “Bütün firmalar” birlikte seçilir.',
  roles_powers_owner_only: 'Yönetim yetkisini yalnız hesap sahibi verir.',

  roles_modules_heading: 'Bölümler ve tablolar',
  roles_search_label: 'Bölüm, tablo ya da alan ara',
  roles_search_found: '{n} tablo bulundu.',
  roles_search_nothing: 'Bu sözle eşleşen bölüm, tablo ya da alan yok.',
  roles_bulk_heading: 'Görünen bütün tablolarda',
  roles_module_closed: 'Kapalı',
  roles_module_summary: 'Görünen tablo: {n} / {all}',
  roles_module_no_tables: 'Kendi tablosu yok',
  roles_module_details: '{module}: tablolar',
  roles_module_closed_hint:
    'Bu bölüm kapalı, tabloları açılmaz. “Bağlı kayıtta adını görme” açıksa kaydın yalnız adı, bağlı olduğu başka kayıtlarda görünür.',
  roles_action_read: 'Görme',
  roles_action_create: 'Ekleme',
  roles_action_update: 'Değiştirme',
  roles_action_delete: 'Silme',
  roles_action_export: 'Dışa aktarma',
  roles_action_import: 'İçe aktarma',
  roles_action_assign: 'İş atama',
  roles_action_linked: 'Bağlı kayıtta adını görme',
  roles_assign_later: '“İş atama” düğmesi kayıt tablolarıyla birlikte gelecek.',
  roles_cannot_give: 'Soluk kutulardaki yetkiler sizde olmadığı için onları veremezsiniz.',

  roles_fields_open: 'Alanlar ({n})',
  roles_fields_of: '{type}: alanlar',
  roles_fields_hidden: '{n} gizli',
  roles_fields_read_only: '{n} salt okunur',
  roles_fields_seen: 'Görme',
  roles_fields_written: 'Değiştirme',
  roles_field_box_seen: '{field}: görme',
  roles_field_box_written: '{field}: değiştirme',
  roles_field_always_seen: 'Her zaman görünür',
  roles_field_platform: 'Program yazar',
  roles_field_listed: 'Yalnız seçilen roller değiştirir',
  roles_field_needs_update: 'Önce tablonun “Değiştirme” kutusunu açın',
  roles_field_needs_target: 'Önce “{type}” tablosunun “{box}” kutusunu açın',
  roles_field_target_unseen:
    'Yetkisi kayıtlı, ama rol “{type}” tablosunu görmediği için şimdi değiştiremez; o tablonun “{box}” kutusu açılınca değiştirebilir',
  roles_field_last_writer: 'Bu alanı değiştirebilen tek rol budur; çıkarılamaz.',
  roles_fields_named_hint:
    'Bu tabloda yalnız işaretli alanlar görünür. Sonradan eklenen alan gizli başlar.',
  roles_fields_worked_out_hint:
    'Gizlediğiniz bir alandan hesaplanan alanlar da gizlenir; kaydetmeden önceki özet hepsini sayar.',
  roles_fields_no_writing: 'Bu rol bu tabloda bir şey değiştirmediği için yalnız “Görme” seçilir.',
  roles_field_created_at: 'Kaydın açılma zamanı',
  roles_field_created_by: 'Kaydı açan',
  roles_field_updated_at: 'Son değişiklik zamanı',
  roles_field_updated_by: 'Son değiştiren',
  roles_field_parent: 'Bağlı olduğu üst kayıt',
  roles_field_state: '{of}: şu anki hali',
  roles_field_holder: '{of}: şu an kimde',
  roles_field_submitted_by: '{of}: gönderen',
  roles_field_submitted_at: '{of}: gönderme zamanı',
  roles_field_approved_by: '{of}: onaylayan',
  roles_field_approved_at: '{of}: onay zamanı',

  roles_unsaved: 'Kaydedilmemiş değişiklikler var.',
  roles_new_unsaved: 'Yeni rol henüz kaydedilmedi.',
  roles_save: 'Kaydet',
  roles_save_pending: 'Özet hazırlanıyor…',
  roles_discard: 'Değişiklikleri bırak',
  roles_discard_new: 'Yeni rolden vazgeç',

  roles_copy_heading: '“{role}” rolünün kopyası',
  roles_copy_hint:
    'Yetkileri aynı geldi. Ad verin, istemediğiniz kutuları kapatın, sonra bir kez kaydedin. Adımlardaki görevler kopyalanmaz.',
  roles_copy_narrower_hint: 'Sizde olmayan yetkiler kopyaya gelmedi.',
  roles_name_label: 'Rolün adı',
  roles_name_label_in: 'Rolün adı ({language})',
  roles_name_other_hint: 'Boş bırakırsanız öteki dildeki ad kullanılır.',
  roles_name_required: 'Role bir ad verin.',
  roles_name_too_long: 'Rolün adı en çok {n} karakter olabilir.',
  roles_description_label: 'Açıklama (isteğe bağlı)',
  roles_description_label_in: 'Açıklama ({language}, isteğe bağlı)',
  roles_description_first: 'Açıklamayı önce burada, kendi dilinizde yazın.',
  roles_description_too_long: 'Açıklama en çok {n} karakter olabilir.',
  roles_party_label: 'Bu rol kimler için?',
  roles_party_choose: 'Taraf türü seçin',
  roles_party_hint: 'Sonradan değiştirilemez.',
  roles_new_party_required: 'Rolün hangi taraf türüne verileceğini seçin.',
  roles_languages_more: 'Öteki dillerdeki adı ve açıklaması',

  roles_last_heading: 'Son değişiklik',
  roles_last_create: '“{role}” rolü açıldı.',
  roles_last_copy: '“{role}” rolü kopyayla açıldı.',
  roles_last_rename: '“{role}” rolünün adı ya da açıklaması değişti.',
  roles_last_grants: '“{role}” rolünün yetkileri değişti.',
  roles_last_remove: '“{role}” rolü kaldırıldı.',
  roles_last_revert: '“{role}” rolündeki değişiklik geri alındı.',
  roles_last_by: '{date}, {name}',
  roles_last_by_me: '{date}, siz',
  roles_last_undo: 'Geri al',
  roles_last_owner_only: 'Bu değişikliği yalnız hesap sahibi geri alabilir.',

  roles_effect_title_create: '“{role}” rolü açılsın mı?',
  roles_effect_title_rename: 'Rolün adı değişsin mi?',
  roles_effect_title_grants: '“{role}” rolü kaydedilsin mi?',
  roles_effect_title_remove: '“{role}” rolü kaldırılsın mı?',
  roles_effect_title_revert: 'Son değişiklik geri alınsın mı?',
  roles_effect_confirm_save: 'Onayla ve kaydet',
  roles_effect_saving: 'Kaydediliyor…',
  roles_effect_loading: 'Özet yenileniyor…',
  roles_effect_renamed: 'Eski adı “{before}”, yeni adı “{after}”.',
  roles_effect_renamed_in: '{language} adı: “{before}” yerine “{after}”.',
  roles_effect_name_stays: '{language} adı aynı kalır: “{after}”.',
  roles_effect_description_changes: 'Açıklaması değişecek.',
  roles_effect_description_goes: 'Açıklaması bütün dillerde silinecek.',
  roles_effect_gained: 'Kazanacağı yetkiler',
  roles_effect_lost: 'Yitireceği yetkiler',
  roles_effect_given: 'Yeni rolün yetkileri',
  roles_effect_goes: 'Rolle birlikte giden yetkiler',
  roles_effect_comes_back: 'Geri gelen yetkiler',
  roles_effect_nothing: 'Yetkilerde bir değişiklik yok.',
  roles_effect_no_rights: 'Bu rol şimdilik hiçbir yetki vermiyor.',
  roles_scope_effect: 'Gördüğü kayıtlar: önce “{before}”, sonra “{after}”.',
  roles_scope_effect_new: 'Gördüğü kayıtlar: “{after}”.',
  roles_effect_people:
    'Bu rolü {active} etkin üye ve {inactive} pasif üye taşıyor; {invitations} açık davet var. Değişiklik onlar için hemen geçerli olur.',
  roles_effect_nobody: 'Bu rolü taşıyan kimse yok.',
  roles_effect_moved: 'Etkin üye: {n}. Hepsi “{role}” rolüne taşınır.',
  roles_effect_cleared: 'Pasif üye: {n}. Rol yalnız çıkarılır.',
  roles_effect_revoked: 'Açık davet: {n}. Geri çekilir.',
  roles_effect_starts_hidden: '{type}: gizli başlayan alanlar',
  roles_effect_starts_hidden_hint:
    'Bu alanları başka bir rol de görmediği için yeni rol görmeden başlar. Görsün istiyorsanız vazgeçip alanın kutusunu açın.',
  roles_effect_opens: '{type}: yeni açılan gizli alanlar',
  roles_effect_opens_new: '{type}: bazı rollerden gizli, bu rolün göreceği alanlar',
  roles_scope_effect_opens: '{type}: artık bütün firmalarınkini göreceği alanlar',
  roles_effect_opens_hint: 'Bu alanları bazı roller göremiyor; bilerek açtığınızdan emin olun.',
  roles_effect_opens_copied:
    'Bu alanları bazı roller göremiyor. Kopyaladığınız rol görüyordu; istemiyorsanız vazgeçip alanın kutusunu kapatın.',
  roles_effect_cannot_open:
    'Bu rol şu tablolarda yeni kayıt açamayacak, çünkü zorunlu alanı yazamıyor:',
  roles_effect_dropped: 'Sizde olmadığı için kopyaya gelmeyen yetkiler',
  roles_effect_duties_left: 'Kopyalanmayan görevler',
  roles_effect_duties_left_hint: 'Bu işleri yeni rol yapamaz; asıl rol yapmayı sürdürür.',
  roles_effect_person_lists:
    'Asıl rol şu alanlarda kişi olarak seçilebilir. Kutuları asıl rolden farklı olan kopya orada seçilemez:',
  roles_effect_emptied: 'Bundan sonra kimsenin haber almayacağı yerler:',
  roles_effect_filled:
    'Bu alanları şimdiye kadar kimse değiştiremiyordu. Rol orada tek başına kaldıkça geri çıkarılamaz:',
  roles_effect_revert_people:
    'Roller geri gelir, kişiler gelmez: taşınan üyeler yeni rollerinde, geri çekilen davetler kapalı kalır.',
  roles_effect_once: 'Geri alınan değişiklik yeniden getirilemez; baştan yapılır.',
  roles_effect_owner_only: 'Bunu yalnız hesap sahibi geri alabilir.',
  roles_effect_warning_undo: 'Bu değişiklikten sonra paket kurulumu artık geri alınamaz.',
  roles_effect_move_label: 'Bu rolü taşıyan üyeler ({n}) hangi role geçsin?',
  roles_effect_move_choose: 'Rol seçin',
  roles_effect_move_first: 'Devam etmek için bir rol seçin.',

  roles_right_modules: 'Açık bölümler',
  roles_right_field_seen: '{type}: alanı görme',
  roles_right_field_written: '{type}: alanı değiştirme',
  roles_right_field_uploaded: "{type}: değeri Excel'den yükleme",
  roles_right_later_fields: 'Sonradan eklenecek alanlara kendiliğinden erişme',
  roles_right_linked: 'Bağlı kayıtta adını görme',
  roles_right_idle: 'Bölümü kapalı olduğu için şimdilik işlemeyen yetki',
  roles_all_tables: 'bütün tablolar ({n})',
  roles_all_modules: 'bütün bölümler ({n})',
  roles_duty_edit: 'Alanı değiştirme',
  roles_duty_replace: 'Dolu değeri değiştirme',
  roles_duty_person: 'Kişi olarak seçilme',
  roles_duty_submit: 'Gönderme ya da durumu ilerletme',
  roles_duty_approve: 'Onaylama',
  roles_duty_revoke: 'Onayı geri alma',
  roles_duty_move: 'Durum değiştirme',
  roles_duty_point: 'Inspection point',
  roles_duty_import: 'İçe aktarmayı onaylama',
  roles_duty_notify: 'Bildirim alma',

  roles_state_changed:
    'Bu rolü taşıyan kişiler ya da açık davetler siz bakarken değişti. Yeni özete bakıp yeniden onaylayın.',
  roles_definition_changed:
    'Roller siz bakarken değişti; henüz bir şey kaydedilmedi. Girdikleriniz duruyor: güncel haline bakıp yeniden kaydedin.',
  roles_role_gone:
    'Değiştirdiğiniz rol siz bakarken kaldırıldı. O roldeki kaydedilmemiş değişiklikler bırakıldı.',
  roles_not_latest:
    'Siz bakarken başka bir rol değişikliği yapıldı. Yalnız en son değişiklik geri alınabilir.',
  roles_project_archived: 'Arşivlenmiş projede roller değiştirilemez.',
  roles_forbidden: 'Bu projenin rollerini görme ya da değiştirme yetkiniz yok.',
  roles_party_required:
    'Taşınacak kişilerden birinin tarafı seçilmemiş. Önce “Kişiler ve davet” sayfasında tarafını seçin.',
  roles_party_mismatch:
    'Seçilen rol, taşınacak kişilerden birinin tarafının türüne verilemez. Başka bir rol seçin.',
  roles_person_removed:
    'Taşınacak kişilerden birini hesap sahibi firma hesabından çıkardı. Bu rolü yalnız hesap sahibi kaldırabilir.',
  roles_refusal_restricted_role: 'Yönetim yetkisi taşıyan rolü yalnız hesap sahibi değiştirebilir.',
  roles_refusal_own_role: 'Kendi taşıdığınız rolü siz değiştiremezsiniz. Hesap sahibinden isteyin.',
  roles_refusal_missing_rights:
    'Sizde olmayan bir yetkiyi veremezsiniz. Aşağıdakileri kapatın ya da hesap sahibinden isteyin.',
  roles_refusal_limit: 'Bir projede en çok {n} rol olabilir.',
  roles_refusal_in_use_revert:
    'Bu rolü artık taşıyan etkin üyeler var. Önce “Kişiler ve davet” sayfasında onları başka bir role alın.',
  roles_refusal_forbidden_people:
    'Bu rolü taşıyan bir hesap sahibi ya da yönetim yetkili üye var. Onu yalnız hesap sahibi başka role taşıyabilir.',
  roles_refusal_invited_people:
    'Bu rolü taşıyan birini bekleyen bir yönetici daveti var. Rolü yalnız hesap sahibi kaldırabilir.',
  roles_wrong_name_characters:
    'Rolün adında görünmeyen bir karakter var; başka yerden yapıştırdıysanız adı elle yeniden yazın.',
  roles_wrong_description_characters:
    'Açıklamada görünmeyen bir karakter ya da satır sonu var; başka yerden yapıştırdıysanız elle yeniden yazın.',
  roles_wrong_language:
    'Rolün adı, projede artık olmayan bir dilde gönderildi. Sayfayı yenileyip yeniden deneyin.',
  roles_wrong_too_much:
    'Bu rolde bir kerede gönderilebilecekten çok seçim var. Tek tek seçtiğiniz alanları azaltın: bir grubun bütün alanları yerine grubun kendi kutusunu kullanın.',
  roles_refusal_closed_here: 'Kaydetmek istediğiniz değişiklikte kapanan bölümler',
  roles_refusal_people: 'Kişiler',
  roles_refusal_rejected: 'Rol bu haliyle kaydedilemiyor.',
  roles_refusal_maybe_more: 'Başka bir engel daha olabilir; bu çözülünce görünür.',

  roles_rejected_needs_read:
    'Bu rol şu yerlerde görevli olduğu için kaydı görmesi gerekir; tablonun “Görme” kutusunu açın',
  roles_rejected_needs_module:
    'Bu rol şu yerlerde görevli olduğu için bölümün açık olması gerekir; bölümü açın',
  roles_rejected_needs_update:
    'Bu rol şu alanları değiştirdiği için tablonun “Değiştirme” kutusu açık olmalıdır',
  roles_rejected_no_approver:
    'Şu adımları onaylayabilecek ikinci bir kişi kalmaz; onaylayan rolün kaydı görmesi gerekir',
  roles_rejected_required_field:
    'Bu rol yeni kayıt açıyor, ama doldurulması zorunlu şu alanlar ona gizli ya da salt okunur; alanı açın ya da “Ekleme” kutusunu kapatın',
  roles_rejected_without_read: 'Şu tabloda “Görme” kapalıyken başka yetki verilemez',
  roles_rejected_not_assignable: 'Şu tablodaki işler atanamaz; “İş atama” kutusunu kapatın',
  roles_rejected_no_scope:
    'Yalnız kendi firmasının ya da kendisine atanan kayıtları gören rol şu tabloda hiçbir kayıt göremez; tablonun bütün kutularını kapatın',
  roles_rejected_fixed_field: 'Şu alan kaydı tanıttığı için gizlenemez',
  roles_rejected_fixed_from_hidden:
    'Şu alan her zaman görünür, ama gizlediğiniz bir alandan hesaplanıyor; gizlediğiniz alanı açın',
  roles_rejected_seen_from_hidden:
    'Şu alan görünsün istediniz, ama gizli bir alandan hesaplanıyor; onu da açın ya da bunu gizleyin',
  roles_rejected_other: 'Projenin kurallarıyla uyuşmayan yer; çözemezseniz bize yazın',
} as const

export const rolesEn: Readonly<Record<keyof typeof rolesTr, string>> = {
  roles_heading: 'Roles',
  roles_list_label: 'Roles in the project',
  roles_back_to_list: 'All roles',
  roles_new: 'New role',
  roles_new_waiting: 'Save or drop the new role that is open first.',
  roles_unnamed: 'No name',
  roles_inside: '{outer} › {inner}',
  roles_view_only: 'You can see the roles; you may not change them.',
  roles_first_change:
    'After the first change of a role, the package installation of this project can no longer be undone, even when the change is taken back.',
  roles_count_people: 'People: {n}',
  roles_count_invitations: 'Open invitations: {n}',
  roles_tag_unsaved: 'Not saved',
  roles_tag_locked: 'Locked',
  roles_saved: 'The role was saved.',
  roles_removed: 'The role was removed.',
  roles_reverted: 'The last role change was undone.',
  roles_unchanged: 'Nothing is different; there is nothing left to save.',

  roles_fact_people: 'Who has this role',
  roles_fact_active: 'Active members: {n}',
  roles_fact_inactive: 'Inactive members: {n}',
  roles_fact_nobody: 'Nobody',
  roles_fact_party: 'For whom',
  roles_fact_party_any: 'Any party',
  roles_fact_origin: 'Where it comes from',
  roles_fact_origin_package: 'A ready-made package',
  roles_fact_origin_project: 'Made in this project',

  roles_copy: 'Copy',
  roles_rename: 'Rename',
  roles_remove: 'Remove role',
  roles_locked_restricted:
    'This role is locked: it carries management permission, so only the account owner can change it.',
  roles_locked_own:
    'This role is locked: you have it yourself, so you cannot change it. The account owner can.',
  roles_only_admin:
    'This is the only role that can change the roles. It cannot be removed, and its management permission and reach cannot be made smaller.',
  roles_held: 'This role has duties that no other role shares, so it cannot be removed.',
  roles_held_heading: 'Duties that keep it from being removed ({n})',
  roles_held_hint:
    'Who has a duty in a step cannot be changed on this page yet. A role that nobody has does no harm.',
  roles_cannot_open:
    'This role cannot add records to these tables, because it cannot write a field that must be filled in:',
  roles_assigned_note:
    'Assigning work comes together with the record tables. Until then a role with “Assigned work only” sees just the records of its own party.',

  roles_scope_heading: 'Which records',
  roles_scope_all: 'All companies',
  roles_scope_own: 'Own company only',
  roles_scope_assigned: 'Assigned work only',
  roles_scope_all_hint: 'Every record of the project.',
  roles_scope_own_hint: 'Records that belong to the party of the person or were given to it.',
  roles_scope_assigned_hint:
    'Work that was assigned to the party of the person, and what that party opened itself.',

  roles_powers_heading: 'Managing the project',
  roles_power_definition_view: 'See the roles',
  roles_power_definition_edit: 'Change the roles',
  roles_power_manage_users: 'Invite and manage people',
  roles_power_ai_spend: 'Use artificial intelligence (it costs money)',
  roles_powers_hint:
    'For a role to change the roles, “Change the roles”, “Invite and manage people” and “All companies” are chosen together.',
  roles_powers_owner_only: 'Only the account owner gives management permission.',

  roles_modules_heading: 'Sections and tables',
  roles_search_label: 'Search for a section, table or field',
  roles_search_found: 'Tables found: {n}.',
  roles_search_nothing: 'No section, table or field matches this.',
  roles_bulk_heading: 'In every table that is shown',
  roles_module_closed: 'Closed',
  roles_module_summary: 'Tables shown: {n} / {all}',
  roles_module_no_tables: 'No table of its own',
  roles_module_details: '{module}: tables',
  roles_module_closed_hint:
    'This section is closed, so its tables do not open. With “See its name in linked records”, only the name of a record is shown in other records linked to it.',
  roles_action_read: 'See',
  roles_action_create: 'Add',
  roles_action_update: 'Change',
  roles_action_delete: 'Delete',
  roles_action_export: 'Export',
  roles_action_import: 'Import',
  roles_action_assign: 'Assign work',
  roles_action_linked: 'See its name in linked records',
  roles_assign_later: 'The button for “Assign work” comes together with the record tables.',
  roles_cannot_give: 'You cannot give what is behind the pale boxes, because you do not have it.',

  roles_fields_open: 'Fields ({n})',
  roles_fields_of: '{type}: fields',
  roles_fields_hidden: 'hidden: {n}',
  roles_fields_read_only: 'read only: {n}',
  roles_fields_seen: 'See',
  roles_fields_written: 'Change',
  roles_field_box_seen: '{field}: see',
  roles_field_box_written: '{field}: change',
  roles_field_always_seen: 'Always shown',
  roles_field_platform: 'Filled in by the program',
  roles_field_listed: 'Changed by chosen roles only',
  roles_field_needs_update: 'Tick “Change” for the table first',
  roles_field_needs_target: 'Tick “{box}” for “{type}” first',
  roles_field_target_unseen:
    'The right is saved, but the role does not see “{type}”, so it cannot change this now; it can once “{box}” is ticked there',
  roles_field_last_writer:
    'This is the only role that can change the field; it cannot be taken out.',
  roles_fields_named_hint:
    'In this table only the ticked fields are shown. A field added later starts hidden.',
  roles_fields_worked_out_hint:
    'Fields worked out from one you hide are hidden too; the summary before saving lists them all.',
  roles_fields_no_writing: 'This role changes nothing in this table, so only “See” can be chosen.',
  roles_field_created_at: 'When the record was opened',
  roles_field_created_by: 'Who opened the record',
  roles_field_updated_at: 'When it was last changed',
  roles_field_updated_by: 'Who changed it last',
  roles_field_parent: 'The record it belongs to',
  roles_field_state: '{of}: how it stands now',
  roles_field_holder: '{of}: who has it now',
  roles_field_submitted_by: '{of}: submitted by',
  roles_field_submitted_at: '{of}: submitted at',
  roles_field_approved_by: '{of}: approved by',
  roles_field_approved_at: '{of}: approved at',

  roles_unsaved: 'There are changes that are not saved.',
  roles_new_unsaved: 'The new role is not saved yet.',
  roles_save: 'Save',
  roles_save_pending: 'Preparing the summary…',
  roles_discard: 'Drop the changes',
  roles_discard_new: 'Drop the new role',

  roles_copy_heading: 'Copy of the role “{role}”',
  roles_copy_hint:
    'It starts with the same permissions. Name it, close the boxes you do not want, then save once. Duties in steps are not copied.',
  roles_copy_narrower_hint: 'Permissions you do not have yourself were left out of the copy.',
  roles_name_label: 'Role name',
  roles_name_label_in: 'Role name ({language})',
  roles_name_other_hint: 'Left empty, the name in the other language is used.',
  roles_name_required: 'Give the role a name.',
  roles_name_too_long: 'The role name can be at most {n} characters.',
  roles_description_label: 'Description (optional)',
  roles_description_label_in: 'Description ({language}, optional)',
  roles_description_first: 'Write the description here first, in your own language.',
  roles_description_too_long: 'The description can be at most {n} characters.',
  roles_party_label: 'Who is this role for?',
  roles_party_choose: 'Choose a party type',
  roles_party_hint: 'It cannot be changed later.',
  roles_new_party_required: 'Choose the type of party this role is for.',
  roles_languages_more: 'Name and description in the other languages',

  roles_last_heading: 'Last change',
  roles_last_create: 'The role “{role}” was made.',
  roles_last_copy: 'The role “{role}” was made as a copy.',
  roles_last_rename: 'The name or description of the role “{role}” changed.',
  roles_last_grants: 'The permissions of the role “{role}” changed.',
  roles_last_remove: 'The role “{role}” was removed.',
  roles_last_revert: 'A change of the role “{role}” was undone.',
  roles_last_by: '{date}, {name}',
  roles_last_by_me: '{date}, you',
  roles_last_undo: 'Undo',
  roles_last_owner_only: 'Only the account owner can undo this change.',

  roles_effect_title_create: 'Make the role “{role}”?',
  roles_effect_title_rename: 'Rename the role?',
  roles_effect_title_grants: 'Save the role “{role}”?',
  roles_effect_title_remove: 'Remove the role “{role}”?',
  roles_effect_title_revert: 'Undo the last change?',
  roles_effect_confirm_save: 'Confirm and save',
  roles_effect_saving: 'Saving…',
  roles_effect_loading: 'Updating the summary…',
  roles_effect_renamed: 'Its name was “{before}” and will be “{after}”.',
  roles_effect_renamed_in: 'Its {language} name: “{after}” instead of “{before}”.',
  roles_effect_name_stays: 'Its {language} name stays: “{after}”.',
  roles_effect_description_changes: 'Its description will change.',
  roles_effect_description_goes: 'Its description will be removed in every language.',
  roles_effect_gained: 'Permissions it gains',
  roles_effect_lost: 'Permissions it loses',
  roles_effect_given: 'Permissions of the new role',
  roles_effect_goes: 'Permissions that go with the role',
  roles_effect_comes_back: 'Permissions that come back',
  roles_effect_nothing: 'The permissions stay as they are.',
  roles_effect_no_rights: 'For now this role gives no permission at all.',
  roles_scope_effect: 'Records it sees: “{before}” before, “{after}” after.',
  roles_scope_effect_new: 'Records it sees: “{after}”.',
  roles_effect_people:
    'Active members with this role: {active}, inactive members: {inactive}, open invitations: {invitations}. The change holds for them at once.',
  roles_effect_nobody: 'Nobody has this role.',
  roles_effect_moved: 'Active members: {n}. All of them move to the role “{role}”.',
  roles_effect_cleared: 'Inactive members: {n}. They only lose the role.',
  roles_effect_revoked: 'Open invitations: {n}. They are withdrawn.',
  roles_effect_starts_hidden: '{type}: fields that start hidden',
  roles_effect_starts_hidden_hint:
    'Another role does not see these fields, so the new role starts without them. If it should see them, cancel and tick the field.',
  roles_effect_opens: '{type}: hidden fields that are now opened',
  roles_effect_opens_new: '{type}: fields hidden from some roles that this one will see',
  roles_scope_effect_opens: '{type}: fields it will now see for all companies',
  roles_effect_opens_hint: 'Some roles do not see these fields. Make sure you mean it.',
  roles_effect_opens_copied:
    'Some roles do not see these fields. The role you copied does; if you do not want that, cancel and untick the field.',
  roles_effect_cannot_open:
    'This role will not be able to add records to these tables, because it cannot write a field that must be filled in:',
  roles_effect_dropped: 'Permissions left out of the copy, because you do not have them',
  roles_effect_duties_left: 'Duties that are not copied',
  roles_effect_duties_left_hint:
    'The new role cannot do these; the original role goes on doing them.',
  roles_effect_person_lists:
    'The original role can be chosen as a person in these fields. A copy whose boxes differ from it cannot be chosen there:',
  roles_effect_emptied: 'Places where nobody will be told any more:',
  roles_effect_filled:
    'Nobody could change these fields until now. While the role is alone there, it cannot be taken out again:',
  roles_effect_revert_people:
    'Roles come back, people do not: members who were moved keep their new role, and withdrawn invitations stay closed.',
  roles_effect_once: 'A change that is undone cannot be brought back; it has to be made again.',
  roles_effect_owner_only: 'Only the account owner can undo this.',
  roles_effect_warning_undo: 'After this change the package installation can no longer be undone.',
  roles_effect_move_label: 'Which role should the members with this role ({n}) get?',
  roles_effect_move_choose: 'Choose a role',
  roles_effect_move_first: 'Choose a role to go on.',

  roles_right_modules: 'Open sections',
  roles_right_field_seen: '{type}: see the field',
  roles_right_field_written: '{type}: change the field',
  roles_right_field_uploaded: '{type}: upload the value from Excel',
  roles_right_later_fields: 'Reach fields added later without being asked',
  roles_right_linked: 'See its name in linked records',
  roles_right_idle: 'Permission without effect while its section is closed',
  roles_all_tables: 'all tables ({n})',
  roles_all_modules: 'all sections ({n})',
  roles_duty_edit: 'Changing the field',
  roles_duty_replace: 'Changing a value that is there',
  roles_duty_person: 'Being chosen as a person',
  roles_duty_submit: 'Submitting, or moving the state on',
  roles_duty_approve: 'Approving',
  roles_duty_revoke: 'Taking an approval back',
  roles_duty_move: 'Changing the state',
  roles_duty_point: 'Inspection point',
  roles_duty_import: 'Approving an import',
  roles_duty_notify: 'Being told',

  roles_state_changed:
    'Who has this role, or its open invitations, changed while you were looking. Check the new summary and confirm again.',
  roles_definition_changed:
    'The roles changed while you were looking; nothing was saved yet. What you entered is still here: check how it looks now and save again.',
  roles_role_gone:
    'The role you were changing was removed while you were looking. The unsaved changes to it were dropped.',
  roles_not_latest:
    'Another role change was made while you were looking. Only the very last change can be undone.',
  roles_project_archived: 'Roles cannot be changed in an archived project.',
  roles_forbidden: 'You may not see or change the roles of this project.',
  roles_party_required:
    'No party is chosen for one of the people to move. Choose it on the “People and invitations” page first.',
  roles_party_mismatch:
    'The chosen role cannot be given for the type of the party of one of the people to move. Choose another role.',
  roles_person_removed:
    'The account owner removed one of the people to move from the company account. Only the account owner can remove this role.',
  roles_refusal_restricted_role:
    'Only the account owner can change a role that carries management permission.',
  roles_refusal_own_role: 'You cannot change a role you have yourself. Ask the account owner.',
  roles_refusal_missing_rights:
    'You cannot give a permission you do not have. Close the ones below or ask the account owner.',
  roles_refusal_limit: 'A project can have at most {n} roles.',
  roles_refusal_in_use_revert:
    'Active members have this role by now. Move them to another role on the “People and invitations” page first.',
  roles_refusal_forbidden_people:
    'An account owner, or a member with management permission, has this role. Only the account owner can move them to another role.',
  roles_refusal_invited_people:
    'Somebody with this role has a manager invitation waiting. Only the account owner can remove the role.',
  roles_wrong_name_characters:
    'The role name has a character that cannot be seen; if you pasted it, type the name instead.',
  roles_wrong_description_characters:
    'The description has a character that cannot be seen, or a line break; if you pasted it, type it instead.',
  roles_wrong_language:
    'The role name was sent in a language the project no longer has. Reload the page and try again.',
  roles_wrong_too_much:
    'This role has more choices than can be sent at once. Choose fewer single fields: use the box of a group instead of the boxes of all its fields.',
  roles_refusal_closed_here: 'Sections closed by the change you want to save',
  roles_refusal_people: 'People',
  roles_refusal_rejected: 'The role cannot be saved like this.',
  roles_refusal_maybe_more: 'There may be something else in the way; it shows once this is solved.',

  roles_rejected_needs_read:
    'This role has a duty in these places, so it has to see the record; tick “See” for the table',
  roles_rejected_needs_module:
    'This role has a duty in these places, so the section has to be open; open the section',
  roles_rejected_needs_update:
    'This role changes these fields, so “Change” has to be ticked for the table',
  roles_rejected_no_approver:
    'Nobody else could approve these steps; the approving role has to see the record',
  roles_rejected_required_field:
    'This role adds records, but these fields that must be filled in are hidden from it or read only; open the field or untick “Add”',
  roles_rejected_without_read: 'Nothing can be allowed in this table while “See” is closed',
  roles_rejected_not_assignable: 'Work in this table cannot be assigned; untick “Assign work”',
  roles_rejected_no_scope:
    'A role that sees only the records of its own company or those assigned to it would see none in this table; close every box of the table',
  roles_rejected_fixed_field: 'This field says which record it is, so it cannot be hidden',
  roles_rejected_fixed_from_hidden:
    'This field is always shown, but it is worked out from one you hid; show the field you hid',
  roles_rejected_seen_from_hidden:
    'You want this field shown, but it is worked out from a hidden one; show that one too, or hide this one',
  roles_rejected_other:
    'It does not fit the rules of the project; if you cannot solve it, write to us',
}
