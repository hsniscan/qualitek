// Catalog checks beyond the table list (catalog.ts): objects other than tables that the
// application role could use, and the scope columns of every foreign key. Both read the catalog
// and need no hand-written object list; the only lists are the named exceptions with reasons.
import type pg from 'pg'

const NON_SYSTEM_SCHEMA = `n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname not like 'pg\\_%'`

/**
 * Views, materialized views, foreign tables, sequences, functions and procedures the application
 * role may use, by qualified name (bare in public, `schema.name` elsewhere; functions with their
 * argument types). Each needs a reason. A view owned by the owner reads its tables as the owner
 * and a SECURITY DEFINER function runs as the owner, so either can bypass row level security.
 */
export const APP_OBJECT_ALLOWLIST: Readonly<Record<string, string>> = {
  'auth_login_finish(p_email text, p_hash_segment text, p_ip_key bytea, p_token_hash bytea, p_presented_token_hash bytea, p_rehash_phc text)':
    'Giriş, ikinci adım: önce deneme sayaçlarını artırır, sonra özeti veri tabanında karşılaştırır (karar 0010).',
  'auth_login_start(p_email text, p_ip_key bytea)':
    'Giriş, ilk adım: yalnız tuzu ve parametreleri, kilit süresini döndürür; yazmaz (karar 0010).',
  'auth_register_start(p_ip_key bytea)':
    'Kayıt öncesi yoklama: yalnız adres anahtarının kayıt kilidini okur, yazmaz; kilitli istemci ' +
    'için parola özeti hesaplanmaz (karar 0010).',
  'auth_register(p_email text, p_display_name text, p_locale text, p_password_phc text, p_token_hash bytea, p_ip_key bytea, p_presented_token_hash bytea)':
    'Kayıt: kullanıcıyı ve ilk oturumu açar; adres başına saatte 10 kayıt (karar 0010).',
  'auth_session_revoke(p_token_hash bytea)': 'Çıkış: yalnız verilen oturumu kapatır (karar 0010).',
  'auth_session_user(p_token_hash bytea)':
    'Oturumdaki kullanıcı: geçerli oturumun sahibini döndürür (karar 0010).',
  'app_account_create(p_token_hash bytea, p_account_id uuid, p_name text)':
    'Firma hesabı açar: oturumdaki kişiyi sahip yapar; kişi başına 1 sınırı kilit altında ' +
    '(karar 0011, 0017).',
  'app_account_can_create(p_token_hash bytea)':
    'Ekran için: oturumdaki kişi şimdi firma hesabı açabilir mi; yalnız evet ya da hayır, sayıyı ' +
    'söylemez; yazmaz, kilit almaz, kararı oluşturma işlevi verir (karar 0017).',
  'app_project_create(p_token_hash bytea, p_project_id uuid, p_account_id uuid, p_name text, p_code text, p_timezone text)':
    'Proje açar: yalnız etkin hesabın sahibi; hesap başına 10 sınırı kilit altında; açanı üye ' +
    'yapar (karar 0011).',
  'app_project_delete(p_token_hash bytea, p_account_id uuid, p_project_id uuid, p_name text)':
    'Projeyi siler (gizler, satır silmez): yalnız etkin hesabın sahibi, projenin adını yazarak; ' +
    'hesap ve proje satırının kilidi altında (karar 0026).',
  'app_project_restore(p_token_hash bytea, p_account_id uuid, p_project_id uuid)':
    'Silinen projeyi geri açar: yalnız etkin hesabın sahibi, 720 saat içinde, proje sınırı kilit ' +
    'altında (karar 0026).',
  'app_my_deleted_projects(p_token_hash bytea)':
    'Oturumdaki kişinin silinmiş projeleri, geri açılabildikleri sürece: hesap sahibine ve etkin ' +
    'üyeye; silen kişiyi söylemez, yazmaz (karar 0026).',
  'app_account_close(p_token_hash bytea, p_account_id uuid, p_name text)':
    'Firma hesabını kapatır: yalnız sahibi, hesabın adını yazarak, içinde silinmemiş proje yokken; ' +
    'yalnız hesap satırını yazar (karar 0026).',
  'app_account_reopen(p_token_hash bytea, p_account_id uuid)':
    'Kapatılan firma hesabını geri açar: yalnız sahibi, 720 saat içinde, açan kişinin sınırı kilit ' +
    'altında (karar 0026).',
  'app_my_closed_accounts(p_token_hash bytea)':
    'Oturumdaki kişinin sahibi olduğu kapalı firma hesapları, geri açılabildikleri sürece; kapatan ' +
    'kişiyi söylemez, yazmaz (karar 0026).',
  'app_template_draft(p_token_hash bytea, p_project_id uuid)':
    'Projenin geçerli tanımı, projeye özel yerleri ayıklanmış: yalnız rolleri değiştirebilen kişiye; ' +
    'yazmaz, kilit almaz (karar 0033 §3).',
  'app_template_save(p_token_hash bytea, p_project_id uuid, p_template_id uuid, p_name text, p_definition_id uuid)':
    'Projeyi firma şablonu olarak kaydeder: yalnız rolleri değiştirebilen kişi, hesap satırının kilidi ' +
    'altında; belgeyi kendisi kopyalar, projeye yazmaz (karar 0033 §3).',
  'app_project_templates(p_token_hash bytea, p_project_id uuid)':
    'Bu projeden kaydedilen şablonlar: yalnız rolleri değiştirebilen kişiye; belge yok, yazmaz (karar 0033 §1).',
  'app_account_templates(p_token_hash bytea, p_account_id uuid)':
    'Firma hesabının şablonları: yalnız etkin hesabın sahibine; belge yok, yazmaz (karar 0033 §1).',
  'app_template_rename(p_token_hash bytea, p_account_id uuid, p_template_id uuid, p_name text)':
    'Şablonun adını değiştirir: yalnız etkin hesabın sahibi, hesap satırının kilidi altında (karar 0033).',
  'app_template_remove(p_token_hash bytea, p_account_id uuid, p_template_id uuid)':
    'Şablonu kaldırır (satır silmez): yalnız etkin hesabın sahibi, hesap satırının kilidi altında ' +
    '(karar 0033).',
  'app_template_for_project(p_token_hash bytea, p_project_id uuid, p_template_id uuid)':
    'Projenin hesabındaki canlı şablonun adı ve belgesi: yalnız etkin hesabın sahibine; yazmaz, ' +
    'kilit almaz (karar 0033 §4).',
  'app_template_set_definition(p_token_hash bytea, p_project_id uuid, p_patch_id uuid, p_template_id uuid)':
    'Şablonla gelen tanımı geçerli yapar: yalnız etkin hesabın sahibi, iki kilit altında, aynı işlemde ' +
    'yazılmış yamayla ve yalnız belge şablonunkiyle aynıysa (karar 0033 §4).',
  'app_demo_project_open(p_token_hash bytea, p_account_id uuid, p_project_id uuid, p_old_project_id uuid, p_name text, p_timezone text, p_sample text)':
    'Deneme projesini açar ya da baştan başlatır: yalnız etkin hesabın sahibi, hesapta tek canlı ' +
    'deneme projesi, hesap satırının kilidi altında; olağan projeyi silmez (karar 0026 §5).',
  'app_demo_project_ready(p_token_hash bytea, p_account_id uuid, p_project_id uuid)':
    'Deneme projesini dolmuş işaretler: yalnız etkin hesabın sahibi, kurulumdan sonra; olağan ' +
    'projede not_found (karar 0026 §5).',
  'app_demo_project_delete(p_token_hash bytea, p_account_id uuid, p_project_id uuid)':
    'Deneme projesini ad sormadan siler: yalnız etkin hesabın sahibi; olağan projede not_found ' +
    '(karar 0026 §5).',
  'app_project_purge_step()':
    'Silinmiş deneme projesinin satırlarını parça parça kalıcı siler: parametre almaz, projeyi kendi ' +
    'bulur; olağan projenin satırını veri tabanı sildirmez (karar 0026 §4.1).',
  'app_my_accounts(p_token_hash bytea)':
    'Oturumdaki kişinin hesapları: üyelikleri ve görebildiği projelerin hesapları (karar 0011).',
  'app_my_projects(p_token_hash bytea)':
    'Oturumdaki kişinin görebildiği projeler; görünürlük kuralının aynısı (karar 0011).',
  'app_project_access(p_token_hash bytea, p_project_id uuid)':
    'Kapsam sorusu: oturum bu projeye girebilir mi; erişim yoksa satır yok (karar 0011).',
  'app_project_install_lock(p_token_hash bytea, p_project_id uuid)':
    'Kurulum ve geri almanın kapsam içindeki ilk adımı: yalnız etkin hesabın sahibi; önce hesap, ' +
    'sonra proje satırını kilitler, hiçbir şey yazmaz (karar 0012).',
  'app_install_set_definition(p_token_hash bytea, p_project_id uuid, p_patch_id uuid)':
    'Kurulumun tanımını geçerli yapar, geri almada boşaltır: yalnız hesabın sahibi, aynı işlemde ' +
    'kendi yazdığı yamayla, rol dağıtmaz (karar 0014).',
  'app_definition_lock(p_token_hash bytea, p_project_id uuid)':
    'Rol değişikliğinin kapsam içindeki ilk adımı: yalnız hesabın sahibi ya da yönetici rolü ' +
    'taşıyan üye; önce hesap, sonra proje satırını kilitler, hiçbir şey yazmaz (karar 0014).',
  'app_role_removal(p_token_hash bytea, p_project_id uuid, p_role_key text, p_move_to_role text)':
    'Rol kaldırılırsa ne olur: taşınacak ve temizlenecek üyelikler, geri çekilecek davetler ve ' +
    'engel; yalnız rolleri değiştirebilene; kimlik döndürür, ad ve e-posta döndürmez; yazmaz, ' +
    'kilit almaz (karar 0014).',
  'app_definition_activate(p_token_hash bytea, p_project_id uuid, p_patch_id uuid, p_move_to_role text)':
    'Rol değişikliğinin ya da geri alınmasının tanımını geçerli yapar, kaldırılan rolün üyelerini ' +
    've davetlerini düzeltir: aynı işlemde kendi yazdığı yamayla; yönetici, yönetim yetkili role ' +
    've kendi rolüne dokunamaz (karar 0014).',
  'app_definition_activate_table(p_token_hash bytea, p_project_id uuid, p_patch_id uuid)':
    'Tabloya eklenen, adı değişen, kaldırılan ya da geri gelen sütunun ve bunları geri almanın ' +
    'tanımını geçerli yapar: rolleri değiştirebilen kişi, aynı işlemde kendi yazdığı yamayla; iki ' +
    'tanım tek alandan başka yerde ayrılmaz, dış firmanın rolü eklenen alanı ve kaldırıldığı gün ' +
    'görmediği alanı görmez, yazılmış sütunun eklenmesi geri alınmaz; ya da yalnız tablonun, kartın ' +
    'düzeni, tek bir listenin seçenekleri ya da bir bağın yerleri değişir, yazılmış seçenek geri ' +
    'alınmaz, yazılmış yer kalkmaz (karar 0031).',
  'app_column_is_written(p_project_id uuid, p_type text, p_field text, p_since timestamp with time zone)':
    'Bir alana o andan beri bir kez olsun yazıldı mı; SECURITY DEFINER değil: çağıranın kapsamında ' +
    'görmediği kaydı sormaz, yalnız evet ya da hayır söyler (karar 0031).',
  'app_option_is_written(p_project_id uuid, p_options text[], p_since timestamp with time zone)':
    'Bu seçeneklerden biri o andan beri projenin bir kaydına bir kez olsun yazıldı mı; SECURITY ' +
    'DEFINER değil: çağıranın kapsamında görmediği kaydı sormaz, yalnız evet ya da hayır söyler ' +
    '(karar 0031, 6b-4).',
  'app_place_is_written(p_project_id uuid, p_type text, p_field text, p_places integer[])':
    'Bir bağın bu yerlerinden birine bir kez olsun yazıldı mı; SECURITY DEFINER değil: çağıranın ' +
    'kapsamında görmediği kaydı sormaz, yalnız evet ya da hayır söyler (karar 0031, 6b-5).',
  'app_project_install_roles(p_token_hash bytea, p_project_id uuid, p_install_patch_id uuid)':
    'Kurana paketin yönetici rollerini verir: roller saklı tanımdan bulunur; yalnız hesabın ' +
    'sahibi, aynı işlemde kendi yazdığı kurulum yamasıyla (karar 0012).',
  'app_project_uninstall_roles(p_token_hash bytea, p_project_id uuid, p_revert_patch_id uuid)':
    'Kurulum geri alınırken projedeki bütün rol atamalarını boşaltır: yalnız hesabın sahibi, ' +
    'aynı işlemde kendi yazdığı geri alma yamasıyla (karar 0012).',
  'app_account_owner_add(p_token_hash bytea, p_account_id uuid, p_user_id uuid)':
    'Hesap sahibi ekler: yalnız etkin hesabın etkin sahibi, yalnız hesabın bir projesinde etkin ' +
    'üye olan kişiyi; hesap satırının kilidi altında, olayını yazar (karar 0013).',
  'app_account_owner_remove(p_token_hash bytea, p_account_id uuid, p_user_id uuid)':
    'Sahipliği kaldırır (satır pasif olur): yalnız etkin sahip; son sahip kalır; hesap satırının ' +
    'kilidi altında, olayını yazar (karar 0013).',
  'app_account_events(p_token_hash bytea, p_account_id uuid)':
    'Hesabın son 50 üyelik olayı: yalnız etkin sahibe; ad ve kimlik döndürür, e-posta ' +
    'döndürmez (karar 0013).',
  'app_project_people_level(p_token_hash bytea, p_project_id uuid)':
    'Oturumdaki kişinin projedeki kişi yönetimi düzeyi: owner, manager ya da boş; yazmaz, kilit ' +
    'almaz (karar 0013).',
  'app_project_roles(p_token_hash bytea, p_project_id uuid)':
    'Geçerli tanımdaki roller, çağıranın hangisini verebileceği ve hangisinin yönetici rolü ' +
    'olduğu: yalnız düzeyi olana; yazmaz, kilit almaz (karar 0013, 0014).',
  'app_party_add(p_token_hash bytea, p_project_id uuid, p_party_id uuid, p_name text, p_kind text)':
    'Projeye taraf ekler: yalnız düzeyi olan, yalnız kurulu ve arşivlenmemiş projede; proje ' +
    'başına 200 sınırı kilit altında; işlem satırı yazar (karar 0013).',
  'app_party_update(p_token_hash bytea, p_project_id uuid, p_party_id uuid, p_name text, p_kind text)':
    'Tarafın adını, hiç kullanılmamış tarafın türünü de değiştirir: yalnız düzeyi olan, kendi ' +
    'projesindeki tarafı; işlem satırı yazar (karar 0013).',
  'app_project_members(p_token_hash bytea, p_project_id uuid)':
    'Projenin üyeleri, pasif olanlar da: ad, e-posta, rol, taraf; yalnız düzeyi olana; yazmaz, ' +
    'kilit almaz (karar 0013).',
  'app_project_member_set(p_token_hash bytea, p_project_id uuid, p_member_id uuid, p_role_keys text[], p_party_id uuid, p_expect_active boolean)':
    'Üyenin rolünü ve tarafını yazar, pasif üyeyi etkinleştirir: yalnız düzeyi olan, dokunma ve ' +
    'rol kurallarıyla, üye çağıranın gördüğü durumdaysa; işlem satırı yazar (karar 0013).',
  'app_project_member_deactivate(p_token_hash bytea, p_project_id uuid, p_member_id uuid)':
    'Kişiyi projeden çıkarır (satır pasif olur) ve bu projedeki açık davetlerini geri çeker: ' +
    'yalnız düzeyi olan; işlem satırı yazar (karar 0013).',
  'app_project_join(p_token_hash bytea, p_project_id uuid, p_role_keys text[], p_party_id uuid)':
    'Etkin hesap sahibi projede kendine rol verir; başka kişi alamaz; işlem satırı yazar ' +
    '(karar 0013).',
  'app_account_people(p_token_hash bytea, p_account_id uuid)':
    'Firma hesabının kişileri, projeleri ve rolleriyle: yalnız etkin sahibe; yazmaz, kilit ' +
    'almaz (karar 0013).',
  'app_account_person_remove(p_token_hash bytea, p_account_id uuid, p_user_id uuid)':
    'Kişiyi firma hesabından çıkarır: yalnız etkin sahip, yalnız kendi hesabının projelerinde; ' +
    'son sahip kalır; olay ve işlem satırları yazar (karar 0013).',
  'app_invitation_create(p_token_hash bytea, p_project_id uuid, p_invitation_id uuid, p_email text, p_role_keys text[], p_party_id uuid, p_invite_token_hash bytea)':
    'Davet açar, aynı adresteki eskisini geri çeker: yalnız düzeyi olan; rol, taraf, kişi ve sayı ' +
    'kuralları kilit altında; adresin kayıtlı olup olmadığını söylemez (karar 0013).',
  'app_invitation_revoke(p_token_hash bytea, p_project_id uuid, p_invitation_id uuid)':
    'Kendi projesindeki daveti geri çeker: yalnız düzeyi olan; işlem satırı yazar (karar 0013).',
  'app_project_invitations(p_token_hash bytea, p_project_id uuid)':
    'Projenin davetleri: yalnız düzeyi olana; anahtar özetini döndürmez; yazmaz, kilit almaz ' +
    '(karar 0013).',
  'app_invitation_preview(p_invite_key bytea, p_ip_key bytea)':
    'Davet sayfası, oturumsuz: yalnız bağlantının anahtarını bilene, adres maskeli; bulunmayan ' +
    'anahtarı istemci adresi başına sayar (karar 0013).',
  'app_invitation_accept(p_token_hash bytea, p_invite_key bytea, p_ip_key bytea)':
    'Daveti kabul eder: oturumdaki kişinin adresi davetinkiyle aynıysa ve davet eden bugün de ' +
    'davet edebiliyorsa üyelik verir; işlem satırı yazar (karar 0013).',
  'app_view_preference_read(p_token_hash bytea, p_project_id uuid, p_view_id text)':
    'Oturumdaki kişinin bir tablo için kendi düzeni; başkasınınkini hiçbir argümanla vermez, ' +
    'yazmaz (karar 0021).',
  'app_view_preference_write(p_token_hash bytea, p_project_id uuid, p_view_id text, p_data jsonb)':
    'Oturumdaki kişinin kendi düzenini yazar, son yazan kazanır: yalnız girebildiği projede; proje ' +
    'satırını ve sırasını kilitlemez, işlem satırı yazmaz (karar 0021).',
  'app_import_party_open(p_token_hash bytea, p_project_id uuid, p_run_id uuid, p_party_id uuid, p_name text, p_kind text)':
    'Oturumdaki kişinin yazılmakta olan kendi yüklemesi için taraf açar, aynı adla kapalı olanı ' +
    'yeniden açar: yalnız kişi yönetebilen (karar 0034 §4).',
  'app_import_parties_close(p_run_id uuid, p_user_id uuid)':
    'Geri alınmış yüklemenin açtığı ve hiçbir yerde kullanılmayan tarafları kapatır; kişinin ' +
    'düzeyini kendisi sorar, düzeyi yoksa kapatmaz ve sayısını söyler. Oturum özeti almaz: kayıt ' +
    'rotasında yoktur; kapsam ayarı yoksa hata verir (karar 0034 §4).',
  'app_parties_hold(p_party_ids uuid[])':
    'Kapsamdaki projenin taraflarını işlem bitene kadar kapanmaya karşı tutar, hiçbir şey söylemez ' +
    've yazmaz; kapsam ayarı yoksa hata verir (karar 0034 §4).',
  'app_parties_reopen(p_operation_id uuid, p_record_ids uuid[], p_user_id uuid)':
    'Kapanmış tarafı, onu gösteren kayıt geri geldiği işlemde yeniden açar: kaydı bu kişinin bu ' +
    'işlemle geri getirdiğini kendisi doğrular, başka tarafı açmaz; kapsam ayarı yoksa hata verir ' +
    '(karar 0034 §4).',
  'app_project_lock_key(p_project_id uuid)':
    'Projenin sıra kilidinin anahtarı: kayıt yazan kapsam kilidi kendisi ister, anahtar tek yerde ' +
    'hesaplanır; SECURITY DEFINER değil, tablo okumaz, kilit almaz, proje var mı söylemez ' +
    '(karar 0018).',
  'app_lock_records(p_record_ids uuid[], p_strengths text[], p_wait boolean)':
    'Kayıt satırlarını tek kimlik sırasında, istenen güçle kilitler, kaç satır olduğunu söyler; ' +
    'SECURITY DEFINER değil: çağıranın kapsamında görmediği satırı kilitlemez ve saymaz (karar ' +
    '0019).',
  'app_project_person_names(p_user_ids uuid[])':
    'Kişi adları: yalnız kapsamdaki projenin ya da firma hesabının üyesi olan ya da olmuş kişiler; ' +
    'e-posta döndürmez, en çok 1.000 kimlik; oturum özeti almaz, kapsam ayarı yoksa hata verir ' +
    '(karar 0019).',
  'qualitek_fold(p_value text)':
    'Anahtarların karşılaştırma yazımı; SECURITY DEFINER değil, tablo okumaz. record.key_match ' +
    'sütununu üretir ve PostgreSQL üretilen sütundaki işlevin EXECUTE yetkisini yazan rolde arar ' +
    '(karar 0019).',
  'qualitek_label_ok(p_value text, p_max integer)':
    'Ad kuralı; SECURITY DEFINER değil, tablo okumaz, yalnız argümanına bakar. account, project ' +
    've party ad CHECK kısıtları onu çağırır ve PostgreSQL kısıttaki işlevin EXECUTE yetkisini ' +
    'yazan rolde arar (karar 0011).',
}

const LEGACY_REASON =
  'Kural gelmeden önce yazıldı; uygulama çalıştıramaz / created before the rule; not callable by ' +
  'the application'

export interface LegacyRoutine {
  /** The proconfig it was created with; a change of it fails the check. */
  readonly config: readonly string[] | null
  readonly reason: string
}

/**
 * Functions created in migrations 0001–0006, before every function had to pin an empty
 * search_path. None is SECURITY DEFINER and neither the application nor PUBLIC may execute any;
 * the check fails when that changes, when one of them no longer exists, or when its proconfig
 * changes. No name is ever added to this list.
 */
export const LEGACY_ROUTINES: Readonly<Record<string, LegacyRoutine>> = {
  'qualitek_grant_app_update(target regclass, immutable_columns text[])': {
    config: ['search_path=pg_catalog, public'],
    reason: `${LEGACY_REASON}; search_path pinned to pg_catalog, public (0001, göç yardımcısı).`,
  },
  'qualitek_project_isolation(target regclass, immutable_columns text[], append_only boolean)': {
    config: ['search_path=pg_catalog, public'],
    reason: `${LEGACY_REASON}; search_path pinned to pg_catalog, public (0001, göç yardımcısı).`,
  },
  'qualitek_frozen_once_set()': {
    config: ['search_path=pg_catalog, public'],
    reason: `${LEGACY_REASON}; search_path pinned to pg_catalog, public (0001, tetikleyici).`,
  },
  'qualitek_write_once()': {
    config: ['search_path=pg_catalog, public'],
    reason: `${LEGACY_REASON}; search_path pinned to pg_catalog, public (0001, tetikleyici).`,
  },
  'record_change_append_only()': {
    config: null,
    reason:
      `${LEGACY_REASON}; search_path not pinned: it names no object, it only raises QK001 ` +
      '(0006, tetikleyici).',
  },
}

interface RoutineRow {
  readonly name: string
  readonly config: string[] | null
  readonly dynamic: boolean
  readonly definer: boolean
  readonly exposed: boolean
}

/**
 * Every function and procedure in a non-system schema must pin search_path to the empty value
 * (PostgreSQL stores `set search_path = ''` as proconfig {search_path=""}) and contain no dynamic
 * SQL (the word execute in its source). A helper needs the rule as much as a SECURITY DEFINER
 * function: called from one, it runs with the owner's rights. The legacy routines are exempt but
 * must exist, keep their recorded proconfig, not be SECURITY DEFINER and not be executable by
 * `role` or PUBLIC. One problem per broken rule.
 */
export async function routineProblems(
  client: pg.ClientBase,
  role: string,
  legacy: Readonly<Record<string, LegacyRoutine>> = LEGACY_ROUTINES,
): Promise<readonly string[]> {
  const result = await client.query<RoutineRow>(
    `select case when n.nspname = 'public' then '' else n.nspname || '.' end
              || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as name,
            p.proconfig as config,
            p.prosrc ~* '\\mexecute\\M' as dynamic,
            p.prosecdef as definer,
            has_function_privilege($1, p.oid, 'EXECUTE')
              or has_function_privilege('public', p.oid, 'EXECUTE') as exposed
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where ${NON_SYSTEM_SCHEMA} and p.prokind in ('f', 'p')
      order by name`,
    [role],
  )
  const problems: string[] = []
  const seen = new Set<string>()
  for (const row of result.rows) {
    seen.add(row.name)
    const old = legacy[row.name]
    if (old !== undefined) {
      if (JSON.stringify(row.config) !== JSON.stringify(old.config)) {
        problems.push(`${row.name}: eski işlevin ayarı değişti / legacy proconfig changed`)
      }
      if (row.definer) problems.push(`${row.name}: eski işlev SECURITY DEFINER olmamalı`)
      if (row.exposed) {
        problems.push(`${row.name}: eski işlevi uygulama ya da PUBLIC çalıştırabiliyor`)
      }
      continue
    }
    if (JSON.stringify(row.config) !== JSON.stringify(['search_path=""'])) {
      problems.push(
        `${row.name}: search_path boş değil / function without search_path = '' ` +
          `(${JSON.stringify(row.config)})`,
      )
    }
    if (row.dynamic) problems.push(`${row.name}: dinamik SQL / dynamic SQL (execute)`)
  }
  for (const name of Object.keys(legacy)) {
    if (!seen.has(name)) problems.push(`${name}: eski işlev listede ama yok / listed but missing`)
  }
  return problems
}

const RELATION_KINDS: Readonly<Record<string, string>> = {
  v: 'view',
  m: 'materialized view',
  f: 'foreign table',
  S: 'sequence',
}

interface Exposed {
  readonly name: string
  readonly kind: string
}

/**
 * Non-table relations in non-system schemas the role can use in any way, directly, through a
 * group it inherits or through PUBLIC (has_*_privilege follows all three).
 */
async function exposedRelations(client: pg.ClientBase, role: string): Promise<readonly Exposed[]> {
  const result = await client.query<Exposed>(
    `select case when n.nspname = 'public' then c.relname
                 else n.nspname || '.' || c.relname end as name,
            c.relkind::text as kind
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('v', 'm', 'f', 'S') and ${NON_SYSTEM_SCHEMA}
        and case when c.relkind = 'S'
                 then has_sequence_privilege($1, c.oid, 'USAGE, SELECT, UPDATE')
                 else has_table_privilege($1, c.oid,
                        'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                      or has_any_column_privilege($1, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
            end
      order by name`,
    [role],
  )
  return result.rows.map((row) => ({ ...row, kind: RELATION_KINDS[row.kind] ?? row.kind }))
}

/** Functions, procedures and aggregates in non-system schemas the role can execute. */
async function exposedRoutines(client: pg.ClientBase, role: string): Promise<readonly Exposed[]> {
  const result = await client.query<Exposed>(
    `select case when n.nspname = 'public' then '' else n.nspname || '.' end
              || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as name,
            case p.prokind when 'p' then 'procedure' when 'a' then 'aggregate'
                           when 'w' then 'window function' else 'function' end
              || case when p.prosecdef then ' (SECURITY DEFINER)' else '' end as kind
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where ${NON_SYSTEM_SCHEMA} and has_function_privilege($1, p.oid, 'EXECUTE')
      order by name`,
    [role],
  )
  return result.rows
}

/** One problem per object the role can use that is not in the allowlist. */
export async function appObjectExposureProblems(
  client: pg.ClientBase,
  role: string,
  allowlist: Readonly<Record<string, string>> = APP_OBJECT_ALLOWLIST,
): Promise<readonly string[]> {
  const exposed = [
    ...(await exposedRelations(client, role)),
    ...(await exposedRoutines(client, role)),
  ]
  return exposed
    .filter((object) => !(object.name in allowlist))
    .map(
      (object) =>
        `${object.name}: uygulama rolü bu nesneyi kullanabiliyor (${object.kind}) / the ` +
        `application role can use this ${object.kind}; satır kuralını aşabilir, izin listesinde yok`,
    )
}

/**
 * Parent tables whose foreign keys carry no scope: the parent is not inside a project or an
 * account, so there is no scope column to match. Each needs a reason.
 */
export const FOREIGN_KEY_EXCEPTIONS: Readonly<Record<string, string>> = {
  app_user:
    'Kişi hesaptan ve projeden bağımsızdır; created_by, user_id gibi sütunlar herhangi bir ' +
    'kullanıcıyı gösterebilir. Kullanıcının hesap ya da proje üyesi olduğu İş 3 yetki katmanında ' +
    'denetlenir (karar 0008, açık kalan).',
}

/** The column holding a table's project and account; the scope tables use their own id. */
interface Scope {
  readonly project: string | undefined
  readonly account: string | undefined
}

function scopeOf(table: string, columns: ReadonlySet<string>): Scope {
  if (table === 'account') return { project: undefined, account: 'id' }
  if (table === 'project') return { project: 'id', account: 'account_id' }
  return {
    project: columns.has('project_id') ? 'project_id' : undefined,
    account: columns.has('account_id') ? 'account_id' : undefined,
  }
}

interface ForeignKeyRow {
  readonly name: string
  readonly child: string
  readonly parent: string
  readonly child_columns: string[]
  readonly parent_columns: string[]
  readonly child_all: string[]
  readonly parent_all: string[]
}

async function foreignKeys(client: pg.ClientBase): Promise<readonly ForeignKeyRow[]> {
  const columnsOf = (rel: string): string =>
    `array(select a.attname::text from pg_attribute a
            where a.attrelid = ${rel} and a.attnum > 0 and not a.attisdropped)`
  const result = await client.query<ForeignKeyRow>(
    `select k.conname as name,
            case when cn.nspname = 'public' then c.relname
                 else cn.nspname || '.' || c.relname end as child,
            case when pn.nspname = 'public' then p.relname
                 else pn.nspname || '.' || p.relname end as parent,
            array(select a.attname::text from unnest(k.conkey) with ordinality u(attnum, i)
                    join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.attnum
                   order by u.i) as child_columns,
            array(select a.attname::text from unnest(k.confkey) with ordinality u(attnum, i)
                    join pg_attribute a on a.attrelid = k.confrelid and a.attnum = u.attnum
                   order by u.i) as parent_columns,
            ${columnsOf('k.conrelid')} as child_all,
            ${columnsOf('k.confrelid')} as parent_all
       from pg_constraint k
       join pg_class c on c.oid = k.conrelid
       join pg_namespace cn on cn.oid = c.relnamespace
       join pg_class p on p.oid = k.confrelid
       join pg_namespace pn on pn.oid = p.relnamespace
      where k.contype = 'f'
      order by child, name`,
  )
  return result.rows
}

/** Whether the key maps the child's `from` column onto the parent's `to` column. */
function maps(fk: ForeignKeyRow, from: string, to: string): boolean {
  return fk.child_columns.some((column, i) => column === from && fk.parent_columns[i] === to)
}

/** The problems of one foreign key, or none. */
function scopeProblems(fk: ForeignKeyRow): string[] {
  const child = scopeOf(fk.child, new Set(fk.child_all))
  const parent = scopeOf(fk.parent, new Set(fk.parent_all))
  const problems: string[] = []
  const prefix = `${fk.child}.${fk.name}`
  const missing = (side: string, from: string, to: string): string =>
    `${prefix}: ${fk.parent} tablosuna giden bağ ${side} taşımıyor (${from} -> ${to}) / the ` +
    `foreign key to ${fk.parent} does not carry ${side}; a row could point into another scope`
  if (parent.project !== undefined && child.project !== undefined) {
    if (!maps(fk, child.project, parent.project)) {
      problems.push(missing('project_id', child.project, parent.project))
    }
  }
  // A parent scoped by account only (project, account_member, package, account): the account too.
  const accountLevelParent = parent.project === undefined || fk.parent === 'project'
  if (accountLevelParent && parent.account !== undefined && child.account !== undefined) {
    if (!maps(fk, child.account, parent.account)) {
      problems.push(missing('account_id', child.account, parent.account))
    }
  }
  return problems
}

/**
 * For every foreign key between two scoped tables: when both sides are inside a project, the key
 * maps the child's project column onto the parent's; when the parent is scoped by account (the
 * project itself, account-level tables), it also maps the account columns. Keys whose parent is
 * in `exceptions` are skipped. One problem per missing mapping.
 */
export async function foreignKeyScopeProblems(
  client: pg.ClientBase,
  exceptions: Readonly<Record<string, string>> = FOREIGN_KEY_EXCEPTIONS,
): Promise<readonly string[]> {
  const keys = await foreignKeys(client)
  return keys.filter((fk) => !(fk.parent in exceptions)).flatMap(scopeProblems)
}
