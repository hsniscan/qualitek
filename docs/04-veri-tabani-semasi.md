# Qualitek veri tabanı şeması

Dec 18, 2026 · @Hasan Basri İşcan

## Amaç ve temel kararlar

Bu doküman, motorun PostgreSQL’de kullanacağı tabloları tarif eder. Tablolar bütün müşterilerde ve bütün disiplinlerde aynıdır; bir projeyi diğerinden ayıran her şey tanımda ve satırlarda durur. Müşteri alan eklediğinde ya da yapay zekâ tanımı değiştirdiğinde veri tabanının yapısı değişmez.

| Karar | Sonucu |
| --- | --- |
| Kayıtlar tek bir genel tabloda durur; müşterinin tanımladığı alanlar esnek bir JSON sütunundadır | Tanım değişikliği tablo değişikliği gerektirmez; geri alma kolaydır |
| Her satır hesap ve proje kimliği taşır | Yalıtım veri tabanı kuralıyla zorlanır |
| Her kaydın değişmeyen bir kimliği vardır ve istemcide üretilir | Bağlantılar anahtar değişse de kopmaz; internetsiz çalışma sonradan eklenebilir |
| Hiçbir satır fiziksel olarak silinmez | Silinen kayıt işaretlenir; geçmiş ve bakiye defteri yalnız ekleme alır |
| Her yazma bir işleme bağlıdır | Toplu düzenleme, içe aktarma ve kural uygulaması bütün olarak geri alınır |
| Türetilen değerler saklanır, kaynak sayılmaz | Toplanan değerler ve gösterge özetleri her an yeniden hesaplanabilir |

Sütun adları İngilizcedir. Her tabloda bulunan ortak sütunlar (`id`, `account_id`, `project_id`, `created_at`, `created_by`) tablolarda yinelenmemiştir. Zaman değerleri eşgüdümlü evrensel saatle saklanır, ekranda proje saat dilimiyle gösterilir.

## Genel düzen

Veri tabanı sekiz grupta 42 tablodan oluşur (aşağıdaki tablonun satırları: 11 + 3 + 6 + 3 + 2 + 6 + 6 + 5; göç çalıştırıcısının `schema_migration` tablosu sayılmaz). İlk grup platformun tamamına aittir; diğer yedi grubun her satırı bir projeye bağlıdır.

| Grup | Tablolar | Ne için |
| --- | --- | --- |
| Platform | `account`, `app_user`, `app_session`, `auth_throttle`, `account_member`, `account_member_event`, `account_template`, `project`, `party`, `project_member`, `invitation`, `view_preference` | Kim, hangi hesapta, hangi projede, hangi rolle; giriş oturumları ve deneme sayaçları; kişinin kendi tablo düzeni |
| Tanım | `definition_version`, `definition_patch`, `package` | Proje tanımı, geçmişi ve hazır paketler |
| Kayıt | `record`, `record_link`, `record_assignment`, `record_row`, `record_key_history`, `sequence_counter` | Müşterinin bütün verisi |
| İş akışı | `step_instance`, `step_point`, `state_history` | Gönderimler, onaylar, retler, durum geçişleri |
| Geçmiş | `operation`, `record_change` | Kim, ne zaman, neyi değiştirdi; geri alma |
| Yükleme | `import_run`, `import_chunk`, `import_mapping` (0044, karar 0034) | Bir dosyanın yüklenmesi, yazılan her parçası ve sütun eşlemesi. `import_run.file_source` (0051, karar 0035 §5): aktarılmış dosyanın kısa özeti, aynı dosyanın yüklemelerini birbirine bağlar; olağan dosyada boştur, sonradan değişmez, yetki vermez. `import_run.new_fields` (0052, karar 0036 §6): bu yükleme için tabloya eklenen sütunların kimlikleri; açılırken tanım geçmişinden doğrulanarak bir kez yazılır, geri alınınca boş kalanların sorulması içindir. Eşleme kayıt değil ayardır: işlem ve geçmiş satırı açmaz, `version` taşır |
| Öneri | `value_proposal` (0050, karar 0034 §7) | Ana firmanın onayını bekleyen tek değer. Kayda yazılmaz, `record_change` üretmez; onayı ayrı bir işlemdir. Açık doğar, bir kez kapanır ve donar; kapatanın o günkü firması `decided_party_id` sütunundadır |
| Dosya ve işler | `file`, `generated_document`, `schedule_run`, `notification`, `job` | Dosyalar, üretilen belgeler, yüklemeler, arka plan işleri |
| Bakiye | `ledger_entry`, `account_balance`, `ai_job`, `price_rule`, `spend_limit`, `payment` | Kullandıkça öde |
| 3D ve özet | `geometry_run`, `scene_object`, `metric_snapshot`, `saved_view`, `comment` | Geometri, gösterge geçmişi, kullanıcıya özel görünümler |

## Platform tabloları

Platform tabloları hesapları, kullanıcıları ve projeleri tutar. Bir kullanıcı birden çok hesapta ve projede bulunabilir; yetkisi her projede ayrıdır.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `account` | `name`, `billing_email`, `country`, `status`, `closed_at`, `closed_by` | Müşteri firma; bakiyenin sahibi. Sahibi kapatınca `status` `closed` olur, `closed_at` ve `closed_by` dolar; 720 saat içinde geri açılır ve ikisi boşalır (0039, karar 0026 §6). `closed_at` boş olan kapalı hesabı biz kapattık: sahibi onu göremez, geri açamaz |
| `app_user` | `email`, `display_name`, `locale`, `password_hash`, `mfa_secret`, `last_login_at` | Kişi; hesaptan bağımsızdır |
| `app_session` | `user_id`, `token_hash`, `expires_at`, `last_seen_at`, `revoked_at` | Giriş oturumu; anahtarın yalnız SHA-256 özeti durur, çıkış `revoked_at` yazar |
| `auth_throttle` | `key_hash`, `window_started_at`, `attempts` | Kayıt ve yanlış giriş sayaçları; anahtar amaçla birlikte yeniden özetlenir |
| `account_member` | `account_id`, `user_id`, `account_role`, `active`, `ended_at`, `ended_by` | Hesap rolü: sahip, proje yöneticisi, üye. Üyelik bitince satır pasif olur; `ended_at` ve `ended_by` ne zaman ve kimin bitirdiğini söyler. Pasif satır hiçbir yerde üyelik sayılmaz |
| `account_member_event` | `seq`, `account_id`, `user_id`, `action`, `created_by` | Hesap üyeliğinin geçmişi, yalnız ekleme: kim (`created_by`), kimi (`user_id`), ne yaptı. `action`: sahip yapıldı, sahiplik kaldırıldı, firma hesabından çıkarıldı, geri alındı. Sıra `seq` ile okunur |
| `account_template` | `account_id`, `name`, `document`, `schema_version`, `saved_name`, `source_project_id`, `source_project_name`, `created_by`, `deleted_at`, `deleted_by` | Firma şablonu (karar 0033): bir projenin düzeni, projeye özel yerleri ayıklanmış tanım belgesi olarak. Hesaba aittir; kaynak projeye yabancı anahtarı yoktur, deneme projesi kalıcı silinince de durur. `saved_name` ilk addır, yinelenen istek onunla tanınır. Yalnız ad ve kaldırma değişir, satır silinmez (`QK001`). Uygulama rolünün tabloda hiçbir yetkisi yoktur |
| `project` | `account_id`, `name`, `code`, `timezone`, `current_definition_id`, `status`, `trash_days`, `deleted_at`, `deleted_by`, `demo_sample`, `demo_ready_at`, `purge_started_at` | Proje; geçerli tanım sürümünü gösterir. `deleted_at` dolu proje silinmiştir: kimseye açılmaz, 720 saat içinde geri açılır (0028, karar 0026); `trash_days` bununla ilgili değildir. `demo_sample` dolu proje deneme projesidir ve hangi örneğin hangi sürümüyle açıldığını söyler; satırla birlikte yazılır, bir daha değişmez (`QK021`). `demo_ready_at` örneğin yazılması bitince dolar (0037). `purge_started_at` temizliğin başladığı andır: yalnız silinmiş deneme projesinde, bir kez ve `now()` olarak yazılır (`QK022`, 0038) |
| `party` | `project_id`, `key`, `name`, `kind`, `closed_at`, `import_run_id` | Projedeki firma: ana yüklenici, taşeron, işveren, üçüncü taraf. Geçerli kaynak bu tablodur (tanımdaki `project.parties` değil, karar 0013 §4). Ad projede benzersizdir; `key` kimlikten türer, anlam taşımaz. `closed_at` dolu firma kapalıdır (0046): hiçbir seçimde çıkmaz, yeni değere yazılmaz, adı eski kayıtta ve geçmişte okunur. `import_run_id` onu açan yüklemedir; boşsa kişi açmıştır |
| `project_member` | `project_id`, `user_id`, `role_keys`, `party_id`, `active`, `activated_at` | Kullanıcının projedeki rolleri ve bağlı olduğu firma. `activated_at` şimdiki üyeliğin başladığı zamandır; pasif satır yeniden etkinleşince yenilenir |
| `invitation` | `project_id`, `email` (gizlenince boş), `role_keys`, `party_id`, `token_hash`, `expires_at`, `accepted_at`, `accepted_by`, `revoked_at`, `revoked_by`, `email_hidden_at` | Projeye davet. Durum saklanmaz, sütunlardan hesaplanır: kabul edildi, geri çekildi, süresi doldu, açık. Projede bir adrese en çok bir kapanmamış davet olur; kapanmış satır donar, yalnız kabul edilmemiş davetin adresi sonradan gizlenebilir |

**Giriş işlevleri.** Uygulama kullanıcısı `account`, `app_user`, `app_session` ve `auth_throttle` üzerinde hiçbir yetki taşımaz; giriş için bu tablolara yalnız altı `SECURITY DEFINER` işlevle ulaşır (göç `0007_auth.sql`, ayrıntı `docs/kararlar/0010-kimlik-ve-oturum.md`):

- `auth_register_start(p_ip_key)`: yazmaz; adres anahtarının kayıt sayacı doluysa (saatte 10) kilit süresini, değilse 0 döndürür. Sunucu parola özetini hesaplamadan önce sorar; sınırı yine `auth_register` uygular.
- `auth_register(p_email, p_display_name, p_locale, p_password_phc, p_token_hash, p_ip_key, p_presented_token_hash)`: girdiyi doğrular, adres anahtarı başına saatte 10 kayıt, kullanıcıyı açar, sunulan eski oturumu kapatır ve ilk oturumu açar.
- `auth_login_start(p_email, p_ip_key)`: yazmaz; özetin son `$` işaretine kadarki kısmını ve üç giriş sayacından herhangi biri kilitliyse kilit süresini döndürür.
- `auth_login_finish(p_email, p_hash_segment, p_ip_key, p_token_hash, p_presented_token_hash, p_rehash_phc)`: önce sayaçları artırır, sonra özet parçasını birebir karşılaştırır; eşleşirse oturum açar.
- `auth_session_user`: geçerli oturumun kullanıcısını döndürür, `last_seen_at`'i saatte bir yeniler.
- `auth_session_revoke`: oturumu kapatır; tekrar çağrılabilir.

Deneme sayaçları (`auth_throttle`); e-postaya bağlı anahtarları veri tabanı kendisi hesaplar, çağıran yalnız adres anahtarını verir:

- `login_pair`: e-posta ve adres anahtarı, 15 dakikada 5 deneme; başarıda sıfırlanır.
- `login_email`: yalnız e-posta, saatte 100 deneme; başarıda sıfırlanır.
- `login_ip`: adres anahtarı, 15 dakikada 100 yanlış deneme.
- `invite_miss`: adres anahtarı, 15 dakikada 30 bulunmayan davet anahtarı (0016). Yalnız davet bulunamayınca sayılır ve bakılır; geçerli bağlantıyı durdurmaz.

**Hesap ve proje işlevleri.** Firma hesabı ve proje açma, listeleme ve projeye girme sorusu altı `SECURITY DEFINER` işlevle yapılır (göç `0008_accounts_projects.sql`; `app_account_can_create` `0025_one_account_per_user.sql`; ayrıntı `docs/kararlar/0011-hesap-proje-ve-kapsam.md`). Hepsi oturum özetini alır, kullanıcıyı kendisi bulur; geçersiz girdi `QK010` ile reddedilir:

- `app_account_create(p_token_hash, p_account_id, p_name)`: hesabı ve sahibin üyelik satırını açar; kişi başına en çok 1 hesap (göç `0025_one_account_per_user.sql`, sayı uygulamaya kapalı `app_account_cap` işlevinde; 0010'da 3'tü; kişiye özel sınır `app_user.account_cap`, 0027); açtığı her hesap sayılır (sahibinin kapattığı sayılmaz, bizim kapattığımız sayılır), ortak sahiplik sayılmaz; aynı kimlikle tekrar `replayed` ya da `conflict` (kapalı hesabın kimliği hep `conflict`). Açtıklarından son 720 saatte kapatılmış 5 hesap varsa `closed_full` (0039).
- `app_account_can_create(p_token_hash)`: kişi şimdi hesap açabilir mi, evet ya da hayır; yalnız ekran için, yazmaz ve kilit almaz (karar 0017 §8).
- `app_project_create(p_token_hash, p_project_id, p_account_id, p_name, p_code, p_timezone)`: yalnız etkin hesabın sahibi; hesap başına en çok 10 proje (0010; önce 200'dü; hesabı açan kişiye özel sınır `app_user.project_cap`, 0027); açanı rolsüz proje üyesi yapar.
- `app_my_accounts(p_token_hash)`: kişinin üyesi olduğu hesaplar ve görebildiği projelerin hesapları; kapalı hesap yoktur (0039).
- `app_my_projects(p_token_hash)`: görünürlük kuralına göre projeler (hesap sahibi bütün projeleri, öteki kişi etkin üyesi olduklarını; hesap etkin olmalı).
- `app_account_close(p_token_hash, p_account_id, p_name)` (0039, karar 0026 §6): etkin hesabı sahibi kapatır (`closed`, `reopen_until`, `changed`). Silinmemiş proje varsa `projects_left`, ad tutmazsa `name_mismatch`, bizim kapattığımız ya da askıdaki hesapta `account_inactive`. Yinelenen istek aynı cevabı alır, `changed` `false` olur.
- `app_account_reopen(p_token_hash, p_account_id)`: sahibi 720 saat içinde geri açar (`reopened`, `changed`); süre dolduysa `expired`; hesabı açan kişinin sınırı doluysa, isteyen kendisiyse `limit_reached`, başkasıysa `creator_limit_reached`. Önce açan kişinin satırını, sonra hesabı kilitler.
- `app_my_closed_accounts(p_token_hash)`: kişinin sahibi olduğu ve geri açabileceği kapalı hesaplar, süresi ilk dolan önce.
- `app_project_access(p_token_hash, p_project_id)`: kapsam sorusu; erişim yoksa satır yok. Rolleri ve geçerli tanımın sürümünü (`current_definition_id`) tek satırda verir (karar 0014 §11).

**Deneme projesi işlevleri** (göç `0037_demo_project.sql`, karar 0026 §5). Üçünü de yalnız etkin hesabın sahibi çalıştırır; proje adı sorulmadığı için üçü de olağan projeye dokunmaz:

- `app_demo_project_open(p_token_hash, p_account_id, p_project_id, p_old_project_id, p_name, p_timezone, p_sample)`: deneme projesini açar; eski kimlik verilirse onu aynı anda siler (ikisi bir arada ya olur ya olmaz). Hesapta silinmemiş en çok bir deneme projesi olur (`project_live_demo_key`). `replayed` yalnız aynı kişinin aynı hesapta açtığı, silinmemiş deneme projesi içindir; kimlik başka herhangi bir projeninkiyse `conflict`.
- `app_demo_project_ready(p_token_hash, p_account_id, p_project_id)`: tanımı kurulmuş deneme projesini dolmuş işaretler.
- `app_demo_project_delete(p_token_hash, p_account_id, p_project_id)`: ad istemeden siler, geri dönüşü yoktur. Olağan projede `not_found`.

**Kalıcı silme** (göç `0038_demo_project_purge.sql`, karar 0026 §4.1). `app_project_purge_step()` parametre almaz: silinmiş bir deneme projesini kendisi seçer ve ilk dolu tablosundan en çok 2.500 satır siler; `more`, `purged` ya da `idle` döndürür. Sunucu onu dakikada bir, iş bitene kadar çağırır (`apps/api/src/demo/purge.ts`). Olağan projeyi işlev değil veri tabanı korur: her proje tablosundaki bekçi, projesinde `purge_started_at` boş olan tek satır bile silinmek istenirse deyimin bütününü reddeder; `TRUNCATE` her zaman yasaktır. İkisi de `QK001` verir ve tablo sahibine de uygulanır.

Deneme projesi proje sınırına ve silinmiş proje sayısına girmez; `app_project_delete` ve `app_invitation_create` onda `demo_project`, silinmişinde `app_project_restore` `expired` verir. `app_my_projects` iki sütun daha döndürür: `is_demo`, `demo_ready`.

Hesap ve proje adı `qualitek_label_ok(ad, 120)` kuralına uyar ve kenarında ASCII boşluk taşımaz (`CHECK`); proje kodu boş ya da `^[A-Z0-9][A-Z0-9_-]{0,19}$` ve hesap içinde benzersizdir. Dizinler: `project (account_id, code)` benzersiz (kodu olanlar), `project (account_id)`, `project (account_id)` benzersiz (silinmemiş deneme projeleri), `account (created_by)` (kişi başına hesap sınırının sayımı), `account_member (user_id)`, `project_member (user_id)` (etkin olanlar). İki oluşturma işlevi yalnız `READ COMMITTED` işlemde çalışır, başka düzeyde `QK012` ile durur (sınır sayımı kilit altında güncel satırları okumalıdır).

**Paket kurulumu işlevleri.** Paket kurma ve kurulumu geri alma projenin kapsamı içinde yapılır; uygulama kullanıcısının yapamadığı iki iş (hesap satırını kilitlemek, üyelerin rollerini yazmak) için üç `SECURITY DEFINER` işlev vardır (göç `0009_package_install.sql`, ayrıntı `docs/kararlar/0012-paket-kurulumu.md` §6). Üçü de yalnız etkin firma hesabının sahibi için çalışır; ortak sonuçları `not_authenticated`, `not_found` (proje yok, hesap etkin değil ya da kişi hesabın üyesi değil; üçü aynı cevap) ve `forbidden` (üye ama sahip değil). Denetim önce kilitsiz, sonra iki satırın kilidi altında yapılır: ilkinde reddedilen kişi hiçbir satırı kilitlemez; yetkisi kilit beklerken değiştiği için ancak ikincisinde reddedilen kişi kilitleri işlemi geri alınana kadar tutar. Geçersiz girdi `QK010`, `READ COMMITTED` dışındaki düzey `QK012`:

**Şablonla başlama işlevleri (0043, karar 0033 §4).** Yeni proje firma şablonuyla da başlar ve paket kurulumuyla aynı izi bırakır: `source = 'template'` olan sürüm, tabanı boş yama, tek işlem. `app_template_for_project` şablonun adını ve belgesini yalnız projenin hesabının sahibine verir. `app_template_set_definition` sürümü geçerli yapar; belgesi, projenin adı dışında, hesabın canlı şablonununkiyle aynı değilse reddeder, deneme projesine uygulamaz. Yönetici rollerini yine `app_project_install_roles` verir, geri almayı yine `app_install_set_definition` yapar; ikincisi şablonu geçerli yapmaz.

- `app_project_install_lock(p_token_hash, p_project_id)`: kurulumun ve geri almanın ilk adımı; önce hesap satırını (`for share`), sonra projenin sırasını (danışma kilidi, karar 0018) ve proje satırını (`for no key update`) kilitler ve projenin adını, durumunu ve geçerli tanımını döndürür (`locked`). Hiçbir şey yazmaz.
- `app_project_install_roles(p_token_hash, p_project_id, p_install_patch_id)`: kurulumu yapan kişiye, saklanan tanımdaki yönetici rollerini verir (`granted` ve rol listesi). Yönetici rolü adıyla değil alanlarıyla bulunur: `definition` `"edit"`, `manage_users` `true`, `party_scope` `"all"`. Yalnız aynı işlemde aynı kişinin yazdığı kurulum yamasıyla çalışır; değilse `invalid_install`. Kişinin projedeki üyeliği pasifse satır rollerle birlikte etkinleşir (0011; önce `member_inactive` dönüyordu). Öteki sonuç: `no_admin_role`.
- `app_project_uninstall_roles(p_token_hash, p_project_id, p_revert_patch_id)`: kurulum geri alınırken projedeki bütün üyeliklerin rollerini boşaltır, satırlar kalır (`cleared` ve boşaltılan satır sayısı). Yalnız aynı işlemde aynı kişinin yazdığı geri alma yamasıyla ve projenin geçerli tanımı boşken çalışır; değilse `invalid_revert`. Firma hesabının sahibi olmayan etkin bir üye varsa `in_use`.

**Hesap sahipliği.** Bir firma hesabının birden çok sahibi olabilir ve her zaman en az bir etkin sahibi vardır (göçler `0011_account_membership.sql` ve `0012_account_owners.sql`, ayrıntı `docs/kararlar/0013-davet-ve-uyelik.md` §8). Son etkin sahibi götüren her deyimi, tablo sahibi için de, `account_member_last_owner` tetikleyicisi `QK014` ile reddeder. Üç `SECURITY DEFINER` işlev vardır; ikisi yazar ve hesap satırının kilidi altında, yalnız `READ COMMITTED` işlemde çalışır (`QK012`). Yazanların ortak sonuçları: `not_authenticated`, `not_found` (hesap yok ya da kişi hesabın etkin üyesi değil) ve `forbidden` (üye ama sahip değil):

- `app_account_owner_add(p_token_hash, p_account_id, p_user_id)`: hesabın en az bir projesinde etkin üye olan kişiyi sahip yapar (`added`, tekrarda da); kişinin eski hesap üyeliği satırı varsa o satır kullanılır. Hesap etkin değilse `account_inactive`; kişi hiçbir projede etkin üye değilse ya da firma hesabından çıkarılmışsa ve bir sahip geri almadıysa (0015) `person_not_found`.
- `app_account_owner_remove(p_token_hash, p_account_id, p_user_id)`: sahipliği bitirir (`removed`), kişinin projelerdeki üyelikleri kalır; hesap askıdayken de çalışır, kapalıyken `account_inactive` (0039). Başka etkin sahip yoksa `last_owner`; kişi etkin sahip değilse `person_not_found`.
- `app_account_events(p_token_hash, p_account_id)`: hesabın son 50 üyelik olayı, yeniden eskiye; yalnız etkin sahibe, başkasına satır yok.

**Firma hesabının kişileri** (göç `0015_people_members.sql`, karar 0013 §1, §9). İki `SECURITY DEFINER` işlev, yalnız etkin sahip için ve hesap askıdayken de çalışır; kapalı hesapta kişi çıkarılamaz (`account_inactive`, 0039):

- `app_account_people(p_token_hash, p_account_id)`: hesapta ya da projelerinden birinde satırı olan herkes, ayrılmış olanlar da: `user_id`, `display_name`, `email`, `is_owner`, `active`, `person_removed`, `open_invitations` (çıkarılırsa geri çekilecek davet sayısı), `projects` (JSON dizi: proje, etkinlik, taraf, etiketli roller, `sole_manager`: projede yönetici rolü işleyen tek etkin üye bu kişi mi). Yazmaz, kilit almaz; başkasına satır yok.
- `app_account_person_remove(p_token_hash, p_account_id, p_user_id)`: kişiyi firma hesabından çıkarır (`removed`, biten üyelik ve geri çekilen davet sayısı). Hesap üyeliği ve bu hesabın bütün projelerindeki üyelikleri (arşivli olanlar da) pasif olur, ona yapılmış ve onun yaptığı kapanmamış davetler geri çekilir; başka hesaplara dokunulmaz. Hesap satırını `for no key update`, sonra bir şeyin kapandığı projeleri kimlik sırasıyla `for no key update` kilitler. `person_removed` olayı (etkin sahipte önce `owner_removed`) ve aynı `event_id` ile projelerin işlem satırları yazılır. Öteki sonuçlar: `last_owner`, `person_not_found`.

**Proje kişileri ve taraflar.** Bir projenin kişilerini firma hesabının etkin sahibi (`owner`) ve projenin yöneticisi (`manager`: geçerli tanımda `manage_users` `true` ve `party_scope` `"all"` taşıyan bir rolü olan etkin üye; taraf isteyen rol, tarafı boş üyede sayılmaz) yönetir (göçler `0013_invitation_tables.sql` ve `0014_people_rights_parties.sql`, ayrıntı `docs/kararlar/0013-davet-ve-uyelik.md` §3, §4, §9). Uygulama kullanıcısı `party`, `invitation` ve `project_member` satırlarını yalnız okur; yazan yalnız işlevlerdir ve her yazma `membership` türünde bir `operation` satırı bırakır. İşlevler `SECURITY DEFINER`'dır; ilk dördü 0014'te, üye işlevleri `0015_people_members.sql`, davet işlevleri `0016_people_invitations.sql` göçündedir:

- `app_project_people_level(p_token_hash, p_project_id)`: kişinin düzeyi, `owner`, `manager` ya da boş. Yazmaz, kilit almaz.
- `app_project_roles(p_token_hash, p_project_id)`: geçerli tanımdaki roller (`role_key`, `label`, `party_kind`, `needs_party`, `sees_all`, `restricted`, `assignable`, `admin`); düzeyi olmayana satır yok. `admin`: yönetici rolü (göç `0020_role_changes.sql`). `needs_party`: rol yalnız tarafla birlikte verilir (`party_kind` değeri `any` ya da `main_contractor` değil, ya da `party_scope` `"all"` değil; göç `0017_owner_party.sql`). Yazmaz, kilit almaz.
- `app_party_add(p_token_hash, p_project_id, p_party_id, p_name, p_kind)`: taraf ekler (`created`; aynı istek `replayed`). Öteki sonuçlar: `conflict`, `name_taken`, `limit_reached` (projede açık 200), `setup_pending` (kurulu tanım yok), `project_archived`. Aynı adla kapalı taraf varsa o satır, istenen türle yeniden açılır (`reopened`, 0046); çöpten dönen bir kayıt onu kullanıyorsa türü değişmez (`party_in_use`).
- `app_import_party_open(p_token_hash, p_project_id, p_run_id, p_party_id, p_name, p_kind)`: aynısı, kişinin yazılmakta olan kendi yüklemesi için (0046, karar 0034 §4); tarafın kimliğini de döner. Ek sonuç `not_resumable`; başkasının yüklemesi `not_found`.
- `app_import_parties_close(p_run_id, p_user_id)`: geri alınmış yüklemenin açtığı ve kullanılmayan tarafları kapatır; kişinin düzeyi yoksa kapatmaz, açık kalanların sayısını döner. `app_parties_hold(p_party_ids)`: kayıt yazılırken adı geçen tarafları işlem bitene kadar kapanmaya karşı tutar. `app_parties_reopen(p_operation_id, p_record_ids, p_user_id)` (0047): bu işlemin aynı veri tabanı işleminde geri getirdiği (ya da geri alırken değiştirdiği) canlı kayıtların gösterdiği kapalı tarafları açar, kişi geçmişine `party_reopened` yazar; firma hakkı aramaz, koşulları kendisi doğrular. Üçü kayıt yazan kapsamın içinde çalışır, oturum özeti almaz (`QK018`).
- `app_party_update(p_token_hash, p_project_id, p_party_id, p_name, p_kind)`: adı, hiç kullanılmamış tarafın türünü de değiştirir (`updated`). Öteki sonuçlar: `not_found` (bu projede böyle bir taraf yok), `name_taken`, `party_in_use`, `project_archived`.
- `app_project_members(p_token_hash, p_project_id)`: projenin üyeleri, pasif olanlar da: `member_id`, `user_id`, `display_name`, `email`, `role_keys`, `party_id`, `active`, `is_account_owner`, `person_removed`, `activated_at`, `can_change` (çağıran bu üyeye dokunabilir mi; `app_member_touchable` ile aynı sonuç, tanım bir kez okunarak). Düzeyi olmayana satır yok; yazmaz, kilit almaz.
- `app_project_member_set(p_token_hash, p_project_id, p_member_id, p_role_keys, p_party_id, p_expect_active)`: rolleri ve tarafı yazar, pasif üyeyi etkinleştirir (`updated`), e-postasına bu projede kapanmamış daveti geri çeker, firma hesabından çıkarılmış kişiyi sahip geri alıyorsa `person_restored` yazar. `p_expect_active` çağıranın üyeyi gördüğü durumdur; değişmişse hiçbir şey yazılmaz (`state_changed`). Öteki sonuçlar: `project_archived`, `setup_pending`, `person_removed`, `role_not_allowed`, `role_unknown`, `party_required`, `party_unknown`, `party_mismatch`.
- `app_project_member_deactivate(p_token_hash, p_project_id, p_member_id)`: kişiyi projeden çıkarır (`deactivated`, tekrarda da); rol ve taraf satırda kalır, bu projede ona yapılmış ve onun yaptığı kapanmamış davetler geri çekilir. Arşivli projede de çalışır. Öteki sonuç: `role_not_allowed`.
- `app_project_join(p_token_hash, p_project_id, p_role_keys, p_party_id)`: etkin hesap sahibi projede kendine rol verir (`joined`); başkasını ekleyemez. Öteki sonuçlar: `already_member`, `project_archived`, `setup_pending` ve rol denetiminin sonuçları.

Yazanlar hesap satırını `for share` ile kilitler, projenin sırasını tekil alır (danışma kilidi, anahtarı `app_project_lock_key(p_project_id)`; karar 0018), sonra proje satırını `for no key update` ile kilitler ve yalnız `READ COMMITTED` işlemde çalışır (`QK012`); ortak sonuçları `not_authenticated`, `not_found` (kişi projeyi görmüyor) ve `forbidden` (üye ama düzeyi yok).

**Davetler.** Davet açma, geri çekme, listeleme, bağlantıdan bakma ve kabul beş `SECURITY DEFINER` işlevle yapılır (göç `0016_people_invitations.sql`, ayrıntı `docs/kararlar/0013-davet-ve-uyelik.md` §2, §5, §9). İlk üçü yukarıdaki düzeyi ister ve aynı ortak sonuçları verir; son ikisi bağlantının anahtarının özetini (`h1`) alır, tabloda duran değer anahtar olarak işe yaramaz:

- `app_invitation_create(p_token_hash, p_project_id, p_invitation_id, p_email, p_role_keys, p_party_id, p_invite_token_hash)`: 7 gün geçerli davet açar (`created` ve `replaced`: aynı adresteki kapanmamış davet geri çekildi mi; aynı istek `replayed`). Öteki sonuçlar: `conflict`, `project_archived`, `setup_pending`, rol ve taraf sonuçları (`role_unknown`, `role_not_allowed`, `party_required`, `party_unknown`, `party_mismatch`), `already_member`, `person_removed`, `limit_reached` (projede 24 saatte 100 davet; etkin üye ve açık davet toplamı 500). Adresin kayıtlı olup olmadığını hiçbir cevap söylemez.
- `app_invitation_revoke(p_token_hash, p_project_id, p_invitation_id)`: daveti geri çeker (`revoked`, tekrarda da), arşivli projede de. Kabul edilmiş ya da adresi gizlenmiş davette `closed`; yönetim yetkili rol taşıyan davette proje yöneticisine `role_not_allowed`.
- `app_project_invitations(p_token_hash, p_project_id)`: kapanmamış davetler ile son 30 günde kapananlar; düzeyi olmayana satır yok. Yazmaz, kilit almaz, anahtar özetini döndürmez.
- `app_invitation_preview(p_invite_key, p_ip_key)`: oturumsuz. Kullanılabilir davette (`open`) firma hesabı, proje, rol etiketleri, taraf, maskeli adres (`a•••@o•••`), son gün ve projenin saat dilimi; değilse yalnız durum (`used`, `revoked`, `expired`, `unavailable`, `project_archived`, `not_found`, `throttled`).
- `app_invitation_accept(p_token_hash, p_invite_key, p_ip_key)`: oturumdaki kişinin adresi davetinkiyle aynıysa ve davet eden bugün de bu daveti açabiliyorsa üyelik verir (`accepted`; aynı kişinin tekrarı `replayed`). Öteki sonuçlar önizlemedekiler ile `email_mismatch`, `outdated`, `already_member`. Firma hesabından çıkarılmış kişiyi yalnız hesap sahibinin daveti geri alır (`person_restored`).

**Rol değişikliği.** Bir rolü açmak, değiştirmek ya da kaldırmak yeni bir tanım sürümüdür (karar 0014 §13, §14). Uygulama kullanıcısı geçerli tanımı yazamaz ve üyelerin rollerini değiştiremez; bunu üç `SECURITY DEFINER` işlev yapar (göç `0020_role_changes.sql`). Rolleri etkin hesap sahibi ve yönetici rolü (`definition` `"edit"`, `manage_users` `true`, `party_scope` `"all"`, üçü aynı rolde) taşıyan etkin üye değiştirir. Ortak sonuçlar `not_authenticated`, `not_found` ve `forbidden`:

- `app_definition_lock(p_token_hash, p_project_id)`: ilk adım; hesap satırını `for share`, proje satırını `for no key update` kilitler (`locked`), kişinin düzeyini (`owner`, `manager`), projenin durumunu ve geçerli sürümünü döndürür. Yazmaz.
- `app_role_removal(p_token_hash, p_project_id, p_role_key, p_move_to_role)`: rol kaldırılırsa ne olur (`ok`; rol yoksa `role_unknown`): `moved`, `cleared`, `revoked` sayıları, `members` (kimlik ve etkinlik), `invitations` (kimlikler), varsa engel `problem` ve engelin ilgili olduğu üyelikler `blocked_members`. Yazmaz, kilit almaz, ad ve e-posta döndürmez.
- `app_definition_activate(p_token_hash, p_project_id, p_patch_id, p_move_to_role)`: aynı işlemde aynı kişinin yazdığı yamanın sonucunu geçerli yapar (`activated`, üç sayıyla) ve kaldırılan rolün taşıyıcılarını düzeltir: etkin üye hedef role taşınır, pasif üyeden rol çıkarılır, kapanmamış davet geri çekilir. Öteki sonuçlar: `invalid_patch`, `no_admin_role`, `no_definition_editor`, `role_in_use`, `person_removed`, `role_not_allowed`, `role_unknown`, `party_required`, `party_mismatch`, `plan_mismatch`, `roles_orphaned`; hiçbirinde bir şey değişmez.

**Tabloya sütun ekleme, sütunun adı, kaldırma, geri getirme, ortak düzen, kartın düzeni, listenin seçenekleri ve bağın yerleri.** Projenin bir tablosuna sütun, bir grubuna alan eklemek, sütunun adını değiştirmek, sütunu kaldırmak, geri getirmek, tablonun ya da kayıt kartının herkes için düzenini değiştirmek, bir listenin seçeneklerini, bir bağın yerlerini düzenlemek ve son değişikliği geri almak da yeni bir tanım sürümüdür (karar 0031 §5, §7, "6b-2'nin tarifi", "6b-6'nın tarifi", "6b-3'ün tarifi", "6b-4'ün tarifi" ve "6b-5'in tarifi"; kart için karar 0032, "7c'nin tarifi"; göçler `0031_table_columns.sql`, `0032_column_labels.sql`, `0033_column_archive.sql`, `0034_table_layout.sql`, `0035_column_kinds.sql`, `0036_card_layout.sql`, `0040_option_lists.sql`, `0041_places_and_group_fields.sql`). Rolleri değiştirebilen kişi yapar, ilk adım yine `app_definition_lock` işlevidir. Yama `definition_patch.about_table` ile ayrılır: rol işlevi tablo yamasını, tablo işlevi rol yamasını ne uygular ne geri alır.

- `app_definition_activate_table(p_token_hash, p_project_id, p_patch_id)`: aynı işlemde aynı kişinin yazdığı tablo yamasının sonucunu geçerli yapar (`activated`). İki sürüm arasında yalnız bir alan, onu tablonun sütunlarına, süzgeçlerine ve rollerin alan listelerine yazan yerler ve (0035) o alan için yazılmış tek bir seçenek listesi, ya da (0032) yalnız bir alanın `label` değeri, ya da (0033) arşive giren veya arşivden çıkan tek bir alan ile ona götüren yazımlar, ya da (0034) tek bir `grid` görünümünün `layout` bölümü, ya da (0036) tek bir kayıt türünün `card_layout` bölümü, ya da (0040) tek bir seçenek listesinin öğeleri, ya da (0041) tek bir bağın yerleri ile onları anan listeler fark edebilir; başka her fark, arşivdeki bir kimlikle eklenen alan, dış firmanın rolüne aşağıdaki üç halin dışında yazılmış alan ve biçimi uymayan yama `invalid_patch` alır. Geri almada sonuç, geçerli sürümün üst sürümündeki belgeye eşit olmalı **ve** geri alınan geçiş bu sekiz farktan biri olmalıdır; biri eksikse `invalid_patch`. Geri alınan eklemeyse ve sütuna bir kez bile yazıldıysa `column_in_use`, eklenen seçeneklerden biri bir kayda bir kez bile yazıldıysa `option_in_use`, eklenen yerlerden birine bir kez bile bağ yazıldıysa `place_in_use`; son yerin kaldırılması uygulanırken de aynı soru sorulur; ad değişikliğinde, seçenek kapatma ve açmada, kaldırmada, geri getirmede ve düzende sorulmaz, çünkü değer kayıtta kalır.
- Eklenen sütunun denetimi (0031, 0035; uygulamaya kapalı): `app_table_added_field`. Tür metin, sayı, tarih, evet hayır, seçenek, kişi ya da firmadır; seçenek türü ya projede duran, başka bir sütunun olmayan bir listeyi ya da birlikte eklenen yeni listeyi (`option_lists.list_…`, `custom: true`, 2 ile 30 seçenek) gösterir. Dış firmanın rolü ya sütunu adıyla gizli tutar (`hidden_fields`), ya görür ve yazamaz (`readonly_fields`), ya da görür ve yazar; sonuncusu yalnız o türde kayıt açabilen ya da değiştirebilen rolde olur. Hangi rolün seçildiğini ve kişinin onu açıp açamayacağını veri tabanı sormaz: hatalı sunucu en çok, seçilmemiş bir role boş bir sütunu açar.
- Gruba eklenen alan (0041): `app_table_added_field` onu da tanır, `field` olarak `grup.alan` verir. Grupta hesaplanan alan bulunmaz, `order` en büyükten bir fazladır, hiçbir `columns` değişmez, tek tablonun `filters` listesi her öğe için en çok bir yol alır; rol listelerinde yol yazılıdır.
- Kaldırma ve geri getirmenin denetimi (0033; hepsi uygulamaya kapalıdır): `app_table_archived_field` ve `app_table_restored_field` farkın yalnız o alandan doğduğunu söyler; ortak kısımları `app_table_moved_field` (alanın kendisi, görünümler, içe aktarmalar), `app_only_lost` (listeden yalnız alana götüren yazımlar çıkmış, kalanların sırası aynı) ve `app_only_lost_extensions` içindedir. Arşivin `roles` bölümünü kaldırma, eski belgeden kendisi hesaplar (`app_role_sees_field`; TypeScript'teki eşi `roleSeesField`, ortak örnekler `tools/fixtures/field_seen.json`); geri gelen alanı, arşivde `sees: true` yazmayan hiçbir dış rol görmez. Alanın bir kuralda ya da göstergede kullanıldığını ve arşivdeki `places` değerinin doğruluğunu veri tabanı sormaz.
- Ortak düzenin denetimi (0034, uygulamaya kapalı): `app_table_arranged`, iki sürüm arasında yalnız bir tablonun `layout` bölümü değiştiyse o tabloyu verir; bölümün biçimine ve `id` değerinin yenilendiğine de bakar. Düzendeki adın tabloda olup olmadığını ve yeni kayıtta gereken sütunun gizlenmediğini yalnız sunucu sorar.
- Kartın düzeninin denetimi (0036, uygulamaya kapalı): `app_card_arranged`, iki sürüm arasında yalnız bir kayıt türünün `card_layout` bölümü değiştiyse o türü verir; biçimine, ilk sekmenin `general` olduğuna, `rest` ile `custom` başlıklarının orada birer kez durduğuna, `custom` başlığının kapalı olmadığına, kimliklerin tekliğine ve sınırlara (120 sekme, 400 başlık, 1600 ad; şemanınkinden geniş) bakar. Sekme ve başlık adında projenin her dilini `app_card_label_fits` arar. Düzendeki adın türde olup olmadığını yalnız sunucu sorar.
- Seçeneklerin denetimi (0040, uygulamaya kapalı): `app_table_options_edited`, iki sürüm arasında yalnız bir listenin `items` bölümü değiştiyse o listeyi ve eklenen kimlikleri verir. Hiçbir öğe çıkmaz, yer ya da kimlik değiştirmez; ad, kısa adın kalkması ve `active` değişebilir. Yeni öğe sonda, `option_` ve 12 haneli kimliktedir, listenin sırası (`order`) varsa sonrakini alır; ekleme toplamı 200'ü geçiremez, en az bir öğe açık kalır. `repeat_over` ya da `rows.over` ile kullanılan listede yalnız ad değişir. Seçeneğin bir kuralda ya da kural tablosunun satırında kullanıldığını ve iki adın benzediğini yalnız sunucu sorar.
- `app_option_is_written(p_project_id, p_options, p_since)`: o andan beri projenin herhangi bir türdeki kaydına bu seçeneklerden biri yazıldı mı (boşaltılmış ve çöpteki kayıt, bağın ek alanı ve tablo satırı da sayılır). Yalnız rastgele üretilmiş kimlikle sorulur. `SECURITY DEFINER` değildir.
- Yerlerin denetimi (0041, uygulamaya kapalı): `app_table_places_edited`, iki sürüm arasında yalnız bir bağın `max` ve `slot_labels` değeri ile yeni ya da kalkan yeri anan listeler değiştiyse türü, alanı, eklenen ve kalkan numaraları verir. Aradaki yer kalkmaz, bir kerede yalnız son yer kalkar, hem eklenip hem kaldırılamaz, ekleme toplamı 12'yi geçiremez. Adların listede kaydırıldığını veri tabanı göremez.
- `app_place_is_written(p_project_id, p_type, p_field, p_places)`: bu türün bir kaydında, bağın bu yerlerinden birine bir kez bile yazıldı mı (`record_link`; silinmiş bağ ve çöpteki kayıt da sayılır). `SECURITY DEFINER` değildir.
- `app_column_is_written(p_project_id, p_type, p_field, p_since)`: o andan beri bu türün bir kaydında alana yazıldı mı (boşaltılmış ve çöpteki kayıt da sayılır). `SECURITY DEFINER` değildir: uygulama yalnız kapsamındaki projeyi sorar.

**Rol tanımı burada değildir.** Roller proje tanımının parçasıdır; `project_member.role_keys` yalnız rol kimliklerini tutar. Proje yöneticisi rol ekleyip çıkardığında değişen şey tanımdır. Bir rol kaldırılırken, o rolü taşıyan üyelerin satırları aynı işlemde yeni role taşınır.

## Tanım tabloları

Proje tanımının her sürümü bütün olarak saklanır ve sürümler arasındaki her değişiklik bir yama satırıdır.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `definition_version` | `project_id`, `version_no`, `schema_version`, `document` (JSON), `parent_id`, `source` | Tanımın tam metni. `source`: ekran, yapay zekâ, paket yükleme, şema yükseltme, geri alma |
| `definition_patch` | `project_id`, `base_version_id`, `result_version_id`, `patch` (JSON), `reason`, `status`, `reverts_patch_id`, `ai_job_id`, `impact` (JSON), `decided_by`, `decided_at`, `about_table` | Değişiklik önerisi. `status`: önerildi, uygulandı, reddedildi, geri alındı. Geri alındı, geri almayı yapan satırı işaretler; `reverts_patch_id` geri aldığı yamayı gösterir, geri alınan yama uygulandı olarak kalır. `about_table`: yama bir tabloya sütun ekledi, sütunun adını değiştirdi ya da bunu geri aldı (0031, 0032); yazılırken verilir, değişmez, önceki satırlarda `false` |
| `package` | `key`, `version`, `kind`, `title`, `document` (JSON), `account_id` (boş olabilir) | Hazır paket. Hesap kimliği boşsa herkese açık, doluysa o müşterinin kendi paketi. Müşteri paketleri gelene kadar kullanılmaz: hazır paketler depodaki `packages/` klasöründen okunur (karar 0012 §1) |

- Geçerli tanım `project.current_definition_id` ile gösterilir. Uygulama kullanıcısı bu sütunu güncelleyemez; kurulumda dolduran ve kurulumun geri alınmasında boşaltan tek yol `app_install_set_definition(p_token_hash, p_project_id, p_patch_id)` işlevidir (göç `0018_current_definition.sql`, karar 0014 §14): yalnız etkin firma hesabının sahibi, yalnız aynı işlemde kendi yazdığı yamayla. Sonuçlar: `activated`, `emptied`; hiçbir şey değişmeden `invalid_install`, `invalid_revert`, `forbidden`, `not_found`, `not_authenticated`. Geri alma, eski bir sürümü yeni sürüm olarak yeniden yazar; sürüm numarası hep artar. Saklanmış bir sürüm hiç değişmez.
- Bir yama satırı önerildiği haliyle kalır (`patch`, `base_version_id`, `ai_job_id`, `reason`, `reverts_patch_id`); kararı (`status`, `result_version_id`, `decided_by`, `decided_at`) ve `impact` bir kez yazılır, karardan sonra satır değişmez. Durum ile karar sütunları birbirine bağlıdır (veri tabanı kısıtları): `decided_by` ve `decided_at` birlikte dolar; yalnız önerildi durumunda boştur; uygulandı ve geri alındı durumunda `result_version_id` doludur ve `base_version_id`'den farklıdır, önerildi ve reddedildi durumunda boştur. Bunun iki istisnası vardır, ikisi de paket kurulumuna aittir (aşağıda).
- Uygulanmış bir yamanın geri alınması yeni bir yama satırıdır: `status` geri alındı, `reverts_patch_id` geri alınan yama, `result_version_id` eski sürümü yeni sürüm olarak yazan sürüm (`source` geri alma), `decided_by` ve `decided_at` geri alan kişi ve zaman. Bu satır eklenirken kararıyla birlikte yazılır; önerilmiş bir satır sonradan geri alma satırına dönüşemez (`reverts_patch_id` güncellenemez). Geri alınan yama uygulandı olarak kalır ve dokunulmaz. Bir yama en fazla bir kez geri alınır (benzersiz dizin).
- **Paket kurulumu** (0009, karar 0012 §5): projenin ilk tanımını yazan yamanın dayandığı bir sürüm yoktur, bu yüzden `base_version_id` boştur. Tabanı boş satır yalnız uygulandı durumunda olabilir, bir yamayı geri alamaz ve sonucu aynı projede, `source` değeri paket yükleme olan, `parent_id`'si boş bir sürüm olmalıdır.
- **Kurulumun geri alınması**: dönülecek eski bir sürüm olmadığı için yeni sürüm yazılmaz; `result_version_id`'si boş bir geri alma satırı eklenir ve `project.current_definition_id` bu satıra dayanarak boşaltılır. Sonucu boş geri alma satırı yalnız aynı projedeki tabanı boş, uygulanmış bir kurulum yamasını gösterebilir; `base_version_id`'si o kurulumun yazdığı sürüm, `patch`'i tam olarak `{"ops": []}` olmalıdır. Kurulum ve onun geri alma satırının `decided_at` değeri, satırı yazan işlemin zamanıdır (`now()`). Sonraki tanım değişikliklerinin geri alınması yeni sürüm yazmayı sürdürür. Bu kuralları eklemede `definition_patch_install_rules` tetikleyicisi denetler (tablo sahibi için de) ve uymayan satırı `QK013` ile reddeder; bu satırlar güncellemeyle oluşturulamaz.
- `impact`, yama uygulanmadan önce hesaplanan etki sayımıdır: kaç kayıt, hangi görünüm ve şablonlar etkilenir.
- Her kayıt, yazıldığı andaki tanım sürümünü taşır. Bu, eski bir belgenin o günkü yapıyla yeniden üretilebilmesini sağlar.

## Kayıt tabloları

Müşterinin bütün verisi beş tabloda durur. Bir kaynak, bir test paketi ve bir kaynakçı aynı `record` tablosunun farklı türdeki satırlarıdır.

```sql
create table record (
  id             uuid primary key,          -- istemcide üretilir, hiç değişmez
  account_id     uuid not null,
  project_id     uuid not null,
  type           text not null,             -- tanımdaki kayıt türü kimliği: 'weld'
  key            text not null,             -- anahtar alanların birleşimi: 'FG-...-P0608|SP02|W01'
  key_match      text not null generated always as (qualitek_fold(key)) stored,  -- karşılaştırma yazımı
  party_id       uuid,                      -- kaydın ait olduğu firma; data'daki alanın kopyası
  second_party_id uuid,                     -- işi alan ikinci firma; data'daki alanın kopyası
  created_party_id uuid,                    -- kaydı açanın o günkü firması; bir kez yazılır
  parent_id      uuid references record,    -- üst kayıt (ekipman ve parçası)
  data           jsonb not null default '{}',  -- kullanıcının girdiği alanlar
  derived        jsonb not null default '{}',  -- hesaplanan ve toplanan değerler
  state          jsonb not null default '{}',  -- iş akışı durumları
  version        integer not null default 1,   -- eşzamanlı düzenleme denetimi
  definition_version_id uuid not null,
  created_at     timestamptz not null, created_by uuid not null,
  updated_at     timestamptz not null, updated_by uuid not null,
  deleted_at     timestamptz, deleted_by uuid
);
```

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `record` | Yukarıda | Proje içinde `type` ve `key_match` birlikte benzersizdir (silinmemiş satırlar arasında): `W01` ile `w01` aynı numaradır (0026, karar 0019 §3). `key` yazıldığı gibi saklanır ve gösterilir |
| `record_link` | `from_id`, `field`, `to_id`, `position`, `through` (JSON), `deleted_at`, `deleted_by` | Bağlantı alanlarının her bağı bir satırdır. `through` bağa ait ek bilgidir (metre aralığı, paso). Bağ yeniden yönlendirilmez: `from_id`, `field`, `to_id` değişmez, başka hedef başka bir bağdır. Bağ kayıt gibi kaldırılır: `deleted_at` ve `deleted_by` birlikte dolar, boşaltılınca bağ geri gelir. Aynı iki kayıt arasında aynı alanda birden çok canlı bağ olabilir (`through` farklı olabilir); veri tabanı bunu tekil tutmaz |
| `record_assignment` | `record_id`, `party_id`, `created_at`, `created_by`, `deleted_at`, `deleted_by` | İş atama: yetkili kişi kaydı bir muayene firmasına verir (0024, karar 0014 §7). Satır atayanı ve bitireni taşır; bağ gibi `deleted_at` ile biter, silinmez. Bir kayıt aynı firmaya aynı anda bir kez, birden çok firmaya birlikte atanabilir. `record_id` ve `party_id` değişmez: başka firma başka bir satırdır. Hangi türün hangi taraf türüne atanabildiği tanımdadır (`party_access.assignable`); veri tabanı bunu bilmez, motor sorar |
| `record_row` | `record_id`, `field`, `row_key`, `position`, `data` (JSON), `within_tolerance`, `deleted_at`, `deleted_by` | `table` tipindeki alanların okuma satırları. Satır bağ gibi `deleted_at` ile çıkar; `(record_id, field, row_key)` yalnız canlı satırlarda benzersizdir, çıkarılan satır yeni bir satır olarak yeniden eklenir (0026). `record_id`, `field` ve `row_key` değişmez: geçmiş satırı kimliğiyle anar ve bunları ondan okur |
| `record_key_history` | `record_id`, `old_key`, `changed_at`, `operation_id` | Eski anahtarlar; arama bunları da tarar |
| `sequence_counter` | `project_id`, `sequence_key`, `next_value` | Otomatik numaralar; kilitle artırılır, boşluk bırakmaz |

**Üç firma sütunu** (göç `0022_record_parties.sql`, karar 0014 §8). Kimin hangi kaydı gördüğü `data`'dan değil bu sütunlardan okunur. İlk ikisi `data` içindeki firma alanlarının kopyasıdır ve motordaki tek işlev yazar (`writePartyColumns`); `findPartyMismatches` ayrışanı bulur. `created_party_id` kaynaktır: yeniden üretilemez, `INSERT` ile bir kez yazılır, uygulama rolü güncelleyemez ve yedeğe girer (İş 9). 0022'den önce açılmış kayıtta boştur.

**Neden bağlantılar ayrı tabloda.** Bağlantı JSON içinde dursaydı “bu kaynağa bağlı talepler” sorusu bütün talepleri taramayı gerektirirdi. Ayrı tabloda her iki yön de dizinle bulunur ve bağlı kaydın fiziksel olarak silinmesi veri tabanı düzeyinde engellenir (yabancı anahtar). Kaldırılmış bağlar geçmiştir: iki yönün dizinleri yalnız canlı bağları (`deleted_at` boş) tutar. Bir kaydın `deleted_at` ile silinmesi bağlarını kendiliğinden kaldırmaz; bunu motor yapar.

**Neden üç JSON sütunu.** `data` yalnız kullanıcının girdiğini tutar ve geçmişe yazılan odur. `derived` her an yeniden hesaplanabilir; bozulursa silinip yeniden üretilir ve geçmişe yazılmaz. `state` iş akışı tablolarının özetidir ve süzme için burada da durur.

**Eşzamanlı düzenleme.** Her yazma, okuduğu `version` değerini gönderir. Aradan başka biri yazdıysa işlem reddedilir ve kullanıcıya iki değişiklik gösterilir. Toplu düzenlemede çakışan satırlar atlanır ve sayısı bildirilir.

**Kayıt işlevleri** (göç `0026_record_core.sql`; `app_lock_records` ve `record_change_belongs` `0030_history_lookups.sql` ile hızlandı; karar 0019 §3, §4, §7):

- `qualitek_fold(metin)`: anahtarların karşılaştırma yazımı. `İ`, `I`, `ı` harflerini `i` yapar, öteki Türkçe büyük harfleri ve ASCII'yi küçültür, tire türlerini `-` yapar; boşluğa ve başka harfe dokunmaz. TypeScript karşılığı `foldKey` (`libs/engine/src/records/model/fold.ts`).
- `app_lock_records(kimlikler, güçler, bekle)`: kayıt satırlarını istenen güçle (`update`, `no key update`, `key share`) ve hepsini tek kimlik sırasında kilitler, kaç satır kilitlediğini söyler. `bekle` yanlışsa kilitli ilk satırda `55P03`. Çağıranın yetkisiyle çalışır: kapsam dışındaki satırı kilitlemez ve saymaz.
- `app_project_person_names(kimlikler)`: kapsamdaki projenin ya da firma hesabının üyesi olan ya da olmuş kişilerin adları; e-posta vermez, en çok 1.000 kimlik. Oturum özeti almaz, kapsam ayarı yoksa `QK018` verir. Kimin adının kime gösterileceğine yetki katmanı karar verir.

**Anahtar değişimi.** Anahtar alanlarından biri değiştiğinde `key` yeniden hesaplanır, eski değer `record_key_history` tablosuna yazılır ve `id` aynı kalır; bağlı hiçbir satır değişmez.

## İş akışı tabloları

Bir `step_instance` satırı bir adımın bir denemesidir; kayıttaki durum bu satırların özetidir. Satır yazarını baştan taşır (`submitted_by`, taslakta da). Gönderim aynı satıra `submitted_at`'i bir kez yazar; karar aynı satıra `decided_by`, `decided_at` ve `status`'u bir kez yazar ve satır o andan sonra değişmez. Yeniden gönderim ve onayın geri alınması yeni satırdır.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `step_instance` | `record_id`, `workflow`, `step`, `attempt_no`, `status`, `form_data` (JSON), `submitted_by`, `submitted_at`, `decided_by`, `decided_at`, `decided_role_keys`, `decided_party_id`, `decided_party_kind`, `reject_cause`, `reject_note`, `due_at`, `operation_id`, `separation_of_duty`, `revokes_step_instance_id`, `revokes_status` (türetilmiş) | Bir adımın, ya da onay isteyen bir durumun, bir denemesi (durumda `step` durumun kimliğidir). `status`: taslak, gönderildi, onaylandı, reddedildi, geri alındı. `revokes_step_instance_id` yalnız geri alma satırında dolar ve geri aldığı onay satırını gösterir; `revokes_status` ondan türetilir (doluysa onaylandı) ve yabancı anahtarın hedefin onaylanmış olmasını denetlemesine yarar |
| `step_point` | `step_instance_id`, `party_id`, `point_type`, `status`, `attended_by`, `attended_at`, `acted_by`, `acted_at`, `acted_role_keys`, `note` | Taraf bazında durma, tanık ve inceleme noktaları. `attended_*` kimin katıldığı, `acted_*` noktayı kimin hangi rollerle kapattığıdır. `status`: davet edildi, katıldı, feragat etti, onayladı |
| `state_history` | `record_id`, `workflow`, `from_state`, `to_state`, `held_by_party_id`, `location`, `changed_by`, `changed_at`, `note`, `step_instance_id`, `step_instance_status` (türetilmiş) | Durum zinciri geçişleri ve kaydın kimde olduğu. `step_instance_id` geçişi doğuran onaydır; onay istemeyen geçişte boştur |

- Ret, `status` değeri reddedildi olan bir `step_instance` satırıdır ve silinmez. Yeniden gönderim, `attempt_no` bir artmış yeni satırdır. Reddedilenler listesi, son denemesi reddedilmiş kayıtların sorgusudur.
- Tekrarlayan adımlar (numune, tekrar test) aynı yapıyı kullanır: her deneme bir satırdır.
- Bir deneme en fazla bir karar alır: aynı `record_id`, `workflow`, `step`, `attempt_no` için onaylandı ya da reddedildi durumunda tek satır olur (benzersiz dizin; geri alma satırları ayrıdır). Karar gönderimden önce olamaz: `decided_at >= submitted_at`.
- Onayın geri alınması, onaylanmış satırı değiştirmez; `status` değeri geri alındı (`revoked`) olan yeni bir satır ekler. Bu satır eklenirken kararıyla birlikte yazılır, hiçbir satır güncellemeyle geri alma satırına dönüşmez (`revokes_step_instance_id` güncellenemez). Satır aynı denemenin `record_id`, `workflow`, `step`, `attempt_no`, `submitted_by`, `submitted_at` ve `separation_of_duty` değerlerini tekrarlar ve `revokes_step_instance_id` ile o denemenin onaylanmış satırını gösterir; bunu aynı projede bileşik bir yabancı anahtar denetler. Geri alan kişi `decided_by`'dır. Bir onay en fazla bir kez geri alınır (benzersiz dizin). Geri alınmış bir onaydan sonra aynı deneme yeniden onaylanamaz (deneme başına tek karar); motor sonraki denemeyi (`attempt_no + 1`) açar.
- Durum ile karar sütunları birbirine bağlıdır (veri tabanı kısıtları): taslakta `submitted_at` boştur, diğer bütün durumlarda doludur; taslak ve gönderildi durumunda `decided_by` ve `decided_at` boştur, onaylandı, reddedildi ve geri alındı durumunda ikisi de doludur; ikisi hep birlikte dolar. Kararı verilmiş satırın hiçbir sütunu, tablo sahibi için de, güncellenemez; `submitted_at` bir kez yazıldıktan sonra değişmez (tetikleyiciler).
- Gönderen ile onaylayanın farklı olması uygulamada denetlenir, ayrıca veri tabanında bir kısıtla da zorlanır: motor iş akışı tanımındaki ayrılmalı görev bilgisini satıra `separation_of_duty` olarak yazar ve `check (not separation_of_duty or decided_by is null or (submitted_by is not null and decided_by <> submitted_by))` kısıtı uygulanır. Ayrılmalı görevde gönderen kendi işinin onayını da geri alamaz: geri alma satırı onayın `separation_of_duty` değerini tekrarlamak zorundadır (bileşik yabancı anahtar), bu yüzden bayrak geri almada kapatılamaz. Veri tabanı iş akışı tanımını bilmez: `separation_of_duty`'nin tanım istediğinde doğru yazılması motorun işidir ve yetki katmanı (İş 3 ve sonrası) bunu zorlar.
- **Karar kimin adına verildi** (göç `0019_step_decisions.sql`, karar 0014 §16). Karar, `decided_by` ile birlikte karar verenin kullandığı listedeki rollerini (`decided_role_keys`: onay ve rette onay listesi, geri almada geri alma listesi; en az bir) ve o andaki tarafını (`decided_party_id`; tarafsız hesap sahibinde boş) yazar. Tarafın türünü (`decided_party_kind`) veri tabanı yazar; taraf boşsa ana yüklenicidir. Bunlar karardan sonra eklenemez, çünkü satır donar.
- **Durum onayı.** Onay isteyen durum adım gibi işlenir: gönderim, karar, ret ve geri alma `step_instance` satırıdır. Onay verilince eklenen `state_history` satırı onu `step_instance_id` ile gösterir; bileşik yabancı anahtar aynı kaydı, akışı, durumu ve onaylanmış olmayı arar, bir onay en çok bir geçiş doğurur. Onay ve geçiş aynı işlemde yazılır; böylece geri alınmış bir onay yeni bir geçiş doğuramaz. Ayrı işlemde yazılırsa veri tabanı bunu yakalamaz, motor sağlar. Hangi durumun onay istediğini veri tabanı bilmez; motor bilir.
- **Nokta.** Katılan kişi ve zaman (`attended_by`, `attended_at`) bir kez yazılır ve `attended` durumunda zorunludur; davet durumundaki noktada boştur. Nokta onaylanınca ya da feragat edilince `acted_by`, `acted_at` ve `acted_role_keys` birlikte dolar ve satır donar. Noktanın tarafı hiç değişmez ve onayı tek başına geri alınmaz: adımın onayı geri alınır, yeni denemenin kendi noktaları olur. Reddedilmiş ya da geri alınmış denemenin noktası artık onaylanamaz (`QK016`); feragat yazılabilir.
- **Aynı kişi bir kaydı iki ayrı taraf adına onaylayamaz** (`QK015`). Her yeni adım, durum ve nokta onayı, kişinin o kayıttaki geçerli onaylarıyla karşılaştırılır: tarafın türü farklıysa, ya da iki taraf da yazılı ve farklıysa reddedilir. Geri alınmış onay ve reddedilmiş ya da geri alınmış denemenin noktası sayılmaz. Tetikleyici kaydı kilitler, böylece aynı anda gelen iki onay birbirini görür; onay ve taraf adına verilen her karar yalnız `READ COMMITTED` işlemde yazılır (`QK012`). 0019'den önce verilmiş onayın tarafı bilinmez: kişi o kaydı yeniden onaylamadan önce eski onay geri alınır.
- **Veri tabanının bilemediği, motorun güvence verdiği.** `decided_role_keys`, `acted_role_keys` ve `decided_party_id` değerlerinin kişinin o andaki gerçek üyeliğinden gelmesi ve noktayı kapatanın o tarafın kişisi olması; `submitted_by`, `decided_by` ve `created_by` sütunlarına gerçekten işi yapan kişinin yazılması; `separation_of_duty`'nin iş akışı tanımıyla aynı olması; `form_data`'nın gönderim ile karar arasında, bir `record_change` izi bırakmadan değiştirilmemesi. Veri tabanı bunları denetleyemez (kimin oturumda olduğunu ve tanımı bilmez; taslak ve gönderilmiş satırda `form_data` güncellenebilir); motor ve yetki katmanı sağlar.

## Geçmiş, işlemler ve geri alma

Her yazma bir işleme bağlıdır ve her alan değişikliği eski ve yeni değeriyle saklanır. Geri alma, bir işlemin değişikliklerini tersine uygulayan yeni bir işlemdir.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `operation` | `project_id`, `kind`, `actor_id`, `summary`, `started_at`, `record_count`, `reverts_operation_id`, `source_ref`, `detail` (JSON), `request_id`, `actor_party_id`, `definition_version_id` | Kullanıcının tek hamlesi. `kind`: düzenleme, toplu düzenleme, içe aktarma, kural uygulama, tanım değişikliği, geri alma, üyelik. `detail` yalnız üyelik işleminde dolar: `{ action, before, after }`; tarafın adını taşır, kişi adı ve e-posta taşımaz (karar 0013 §11). `request_id` istemcinin ürettiği istek kimliğidir: aynı kişinin aynı projede aynı kimlikli ikinci işlemi olmaz. Bir işlem en çok bir kez geri alınır. `actor_party_id` işi yapanın o günkü firmasıdır; kayıt işleminde boşsa kişinin tarafı yoktu, üyelik ve tanım işleminde hiç yazılmaz. `definition_version_id` kayıtların hangi tanım sürümüyle yazıldığıdır; kayıt yazmayan işlemde boştur (0026, karar 0019 §5) |
| `record_change` | `seq`, `operation_id`, `record_id`, `record_type`, `path`, `item`, `link_id`, `old_value` (JSON), `new_value` (JSON), `by_engine`, `changed_at` | Tek bir şeyin değişimi: alan, grup alanı, bağ, bağın ek alanı, tablo satırı ya da hücresi; kaydın açılması, silinmesi, atanması. Biçimi karar 0019 §5'teki tablodadır ve altı `CHECK` ve bir tetikleyiciyle (`record_change_belongs`) korunur: satır yalnız kendi kaydının bağını, tablo satırını ve atamasını anlatabilir. `by_engine`: değeri kişi değil motor yazdı. Yalnız ekleme alır; güncellenemez ve silinemez |

- Ctrl+D ile 200 hücre doldurulduğunda bir `operation` ve 200 `record_change` satırı oluşur. Ctrl+Z bu işlemi bütün olarak geri alır.
- **Sıra `seq` iledir, saatle değil.** Bir kaydın değişiklikleri kaydın satır kilidi altında yazılır; `seq` aralarındaki kesin sıradır ve sunucunun saati geri alınsa da değişmez. İşlemlerin onay sırası değildir ve arada boş numara kalabilir. Değerini veri tabanı verir, uygulama veremez.
- Geri alma, yalnız arada değiştirilmemiş alanlara uygulanır; değişmiş olanlar atlanır ve listelenir.
- Silme, `record.deleted_at` sütununu doldurur. Çöp kutusu bu satırların sorgusudur. `project.trash_days` dolunca kayıt arşiv durumuna geçer; fiziksel silme yalnız hesap sahibinin açık isteğiyle ve kişisel veri yükümlülükleri için yapılır.
- Projenin bütününü silme `project.deleted_at` sütununu doldurur ve hiçbir satırı kaldırmaz; satırlar yalnız silinmiş deneme projesinde kalıcı silinir (karar 0026 §4.1); olağan projede kalıcı silme ayrı bir parçadır (§4, S-5).
- “Kim, ne zaman, ne yaptı” ekranı bu iki tablonun sorgusudur; ayrı bir kayıt defteri tutulmaz.

## Dosyalar ve arka plan işleri

Dosyaların kendisi dosya deposunda, kayıtları veri tabanında durur. Uzun süren her iş (içe aktarma, belge üretimi, toplu kural, geometri çıkarma) bir iş kuyruğundan geçer.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `file` | `project_id`, `storage_key`, `name`, `mime`, `size`, `sha256`, `uploaded_by` | Dosya kaydı. Aynı içerik iki kez yüklenirse depoda tek kopya durur |
| `generated_document` | `project_id`, `template`, `record_id`, `number`, `file_id`, `signed_file_id`, `definition_version_id` | Şablondan üretilen belge ve geri yüklenen imzalı hali |
| `import_run` | `project_id`, `mapping`, `file_id`, `status`, `counts` (JSON), `unresolved_file_id`, `approved_by`, `operation_id` | Yükleme kaydı. `counts`: yeni, değişen, değişmeyen, sorunlu |
| `schedule_run` | `project_id`, `schedule`, `ran_at`, `status`, `detail` | Zamanlanmış işin her çalışması |
| `notification` | `project_id`, `user_id`, `kind`, `ref`, `sent_at`, `read_at`, `channel` | Bildirim. `channel`: uygulama, e-posta |
| `job` | `project_id`, `kind`, `payload` (JSON), `status`, `attempts`, `run_after`, `locked_at`, `error` | Arka plan iş kuyruğu; ayrı bir kuyruk servisi gerekmez |

- Kayıttaki dosya ve fotoğraf alanları `file` kimliklerini `data` içinde tutar. Dosyaya erişim her seferinde kaydın yetkisinden geçer ve süreli bir bağlantıyla verilir.
- Dış veri (hava durumu) ayrı tablo gerektirmez; olağan kayıt olarak yazılır.

## Bakiye defteri

Bakiye, yalnız ekleme alan bir defterin toplamıdır; tutarlar kayan noktalı sayı değil, doların milyonda biri cinsinden tam sayıdır.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `ledger_entry` | `account_id`, `kind`, `amount_micro_usd`, `project_id`, `user_id`, `ai_job_id`, `payment_id`, `note`, `created_at` | `kind`: yükleme, ayırma, kullanım, serbest bırakma, düzeltme. Güncellenemez ve silinemez |
| `account_balance` | `account_id`, `available_micro_usd`, `reserved_micro_usd`, `updated_at` | Defterin anlık özeti; her defter satırıyla aynı işlemde güncellenir |
| `ai_job` | `project_id`, `user_id`, `kind`, `model`, `status`, `estimate_micro_usd`, `input_units`, `output_units`, `provider_cost_micro_usd`, `charged_micro_usd`, `started_at`, `finished_at`, `result_ref` | Bir yapay zekâ işi ve gerçek maliyeti |
| `price_rule` | `job_kind`, `model`, `markup_percent`, `minimum_micro_usd`, `valid_from` | Model maliyetinin üstüne eklenen pay |
| `spend_limit` | `account_id`, `project_id`, `period`, `limit_micro_usd` | Proje başına aylık üst sınır |
| `payment` | `account_id`, `provider`, `provider_ref`, `amount_micro_usd`, `currency`, `status`, `received_at` | Ödeme sağlayıcısından gelen yükleme |

- Ayırma ve bakiye denetimi tek bir veri tabanı işleminde yapılır; iki iş aynı anda başlasa bile bakiye eksiye düşmez.
- İş bitince kullanım satırı yazılır ve ayrılan tutarın artanı serbest bırakılır. İş başarısız olursa ayrılanın tamamı serbest bırakılır.
- `account_balance` bozulursa defterden yeniden hesaplanır; doğru olan her zaman defterdir.
- Ödeme sağlayıcısının bildirimi iki kez gelirse `provider_ref` benzersiz olduğu için ikinci yükleme yazılmaz.

## 3D ve özet tabloları

Geometri nesneleri kayıtlardan ayrı durur ve kayda kimlikle bağlanır; görüntüleyiciye giden veri bu tablolardan üretilen bir önbellek dosyasıdır.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `geometry_run` | `project_id`, `source`, `input_file_id`, `status`, `checks` (JSON), `flags` (JSON), `reviewed_by`, `reviewed_at` | Bir çizimin geometriye çevrilmesi. `status`: geçti, şüpheli, okunamadı, elle düzeltildi |
| `scene_object` | `project_id`, `source`, `geometry_run_id`, `kind`, `record_id` (boş olabilir), `match_key`, `shape` (JSON), `bbox`, `parent_object_id` | Parça, nokta ya da gövde. `shape`: uç noktalar, çap, tip |
| `metric_snapshot` | `project_id`, `metric`, `group_key`, `period_start`, `value`, `detail` (JSON) | Göstergenin günlük değeri; trend grafikleri buradan okunur |
| `saved_view` | `project_id`, `user_id`, `view`, `name`, `filters` (JSON), `columns` (JSON), `shared` | Kullanıcının kaydettiği süzgeç ve sütun düzeni |
| `comment` | `project_id`, `record_id`, `user_id`, `body`, `mentions` | Kayda düşülen not |

- Nesne kayda `record_id` ile bağlanır. Kayıt bulunamazsa `match_key` saklanır ve kayıt sonradan oluştuğunda bağ kendiliğinden kurulur.
- Aynı çizimin yeni revizyonu geldiğinde eski nesneler silinmez, yeni çalışmayla değiştirilir; kayıtlarla bağlar korunur.
- Görüntüleyici veri tabanını doğrudan sorgulamaz. Alan bazında paketlenmiş dosyalar üretilir; renkler ayrı, küçük bir durum dosyasından gelir ve yalnız o yenilenir.

## Yalıtım ve yetki denetimi

Yalıtım iki katmanda sağlanır: proje sınırını veri tabanı zorlar, proje içindeki yetkiyi motor zorlar.

**Proje sınırı.** Proje verisi taşıyan her tabloda satır düzeyi güvenlik açıktır. Uygulama her istekte oturumun hesap ve proje kimliğini veri tabanı oturumuna yazar; kural yalnız o kimliğe ait satırları gösterir.

```sql
alter table record enable row level security;
alter table record force row level security;
create policy project_isolation on record
  using (project_id = nullif(current_setting('app.project_id', true), '')::uuid
     and account_id = nullif(current_setting('app.account_id', true), '')::uuid)
  with check (project_id = nullif(current_setting('app.project_id', true), '')::uuid
     and account_id = nullif(current_setting('app.account_id', true), '')::uuid);
```

- Uygulama, bu kuralları aşamayan sınırlı bir veri tabanı kullanıcısıyla bağlanır. Tablo sahibi olan kullanıcı yalnız kurulum ve yükseltmede kullanılır.
- Proje kimliği yazılmadan yapılan sorgu veri döndürmez, yazma reddedilir; unutulan bir süzgeç veri sızdırmaz. Ayar hiç yazılmamışsa da boş metinse de aynıdır. Bunu `pnpm test:db` her tabloda sınar.
- Uygulama kullanıcısı hiçbir tabloda silme (`DELETE`, `TRUNCATE`) yetkisi taşımaz; `record_change` üzerinde yalnız okuma ve ekleme yetkisi vardır. Bir tetikleyici sıradan `UPDATE`, `DELETE` ve `TRUNCATE`'i tablo sahibi dahil herkes için reddeder; tablo sahibi ya da süper kullanıcı bu korumayı yine de DDL ile kaldırabilir (tetikleyiciyi kapatmak, tabloyu düşürmek). Tablo sahibi hesabı bu yüzden yalnız göç çalıştırıcısı tarafından kullanılır.
- **Güncellenebilir sütunlar.** Uygulama kullanıcısına `UPDATE` hiçbir tabloda tablonun tamamına değil, adı sayılmış sütunlara verilir. `id`, `account_id`, `project_id`, `created_at` ve `created_by` hiçbir tabloda güncellenemez. Ayrıca `operation` tablosunda `kind`, `actor_id`, `started_at`, `reverts_operation_id`, `source_ref`, `request_id`, `actor_party_id`, `definition_version_id` (güncellenebilen: `summary`, `record_count`); `step_instance` tablosunda `separation_of_duty`, `record_id`, `workflow`, `step`, `attempt_no`, `submitted_by`, `revokes_step_instance_id`, `revokes_status` (yazar satır yazılırken yazılır; gönderim `submitted_at`'i, karar `decided_*`, `status` ve ret alanlarını bir kez doldurur, sonra satır donar); `definition_patch` tablosunda `patch`, `base_version_id`, `ai_job_id`, `reason`, `reverts_patch_id` (karar verilince satır donar); `record` tablosunda `type` (`definition_version_id` güncellenebilir: kayıt yeniden yazıldığında o anki sürümü taşır); `record_link` tablosunda `from_id`, `field`, `to_id` (bağ yeniden yönlendirilmez; `deleted_at` ve `deleted_by` güncellenebilir); `record_assignment` tablosunda `record_id`, `party_id` (yalnız `deleted_at` ve `deleted_by` güncellenebilir); `record_row` tablosunda `record_id` ve 0026'dan beri `field`, `row_key`; `step_instance` tablosunda `decided_party_kind` (tetikleyici yazar, 0019); `step_point` tablosunda `step_instance_id` ve 0019'den beri `party_id`; `project_member` tablosunda `user_id`; `invitation` tablosunda `email` güncellenemez. `record_change`, `record_key_history`, `state_history` ve `definition_version` yalnız okuma ve ekleme alır (saklanmış bir tanım sürümü değişmez); `record_change` tablosunda ekleme de sütun sütundur ve `seq` verilemez (0026). Sonradan eklenen bir sütun, onu ekleyen göç adıyla yetki vermedikçe güncellenemez. 0008 göçünden (İş 3b) beri uygulama kullanıcısı `project` tablosuna ekleme yapamaz, `account_member` tablosuna ne ekleme ne güncelleme yapabilir, `project_member` tablosuna ekleme yapamaz ve orada yalnız `party_id` sütununu güncelleyebilirdi (`active` ve `role_keys` görünürlüğü ve yetkiyi belirler); bu satırları yalnız hesap ve proje işlevleri açar. 0013 göçünden (İş 3d) beri `party`, `invitation` ve `project_member` tablolarında ne ekleme ne güncelleme yetkisi vardır; üçünü yalnız işlevler yazar. `view_preference` tablosunda uygulama kullanıcısının okuma dahil hiçbir yetkisi yoktur (0029). Sütun sütun tam liste ve gerekçe: `docs/kararlar/0008-veri-tabani-ve-yalitim-secimleri.md`.
- Bir alt satır başka projedeki bir üst satıra bağlanamaz: bağlar `(kimlik, project_id)` çiftine kurulur, proje de `(kimlik, account_id)` çiftine.

**Proje kimliği taşımayan tablolar.** Yedi tablo proje verisi taşımaz ve adıyla muaf tutulur; yalıtım testi listedeki her adın var olduğunu ve `project_id` taşımadığını da sınar. Gerekçeler: `docs/kararlar/0008-veri-tabani-ve-yalitim-secimleri.md`.

| Tablo | Neden muaf | Erişim |
| --- | --- | --- |
| `account` | Müşteri hesabı, projeden önce gelir | Uygulama kullanıcısının hiçbir yetkisi yok; yalnız hesap ve proje işlevleri (İş 3b) |
| `app_user` | Kişi, hesaptan ve projeden bağımsız | Uygulama kullanıcısının hiçbir yetkisi yok; yalnız giriş işlevleri okur ve yazar, `mfa_secret` hiçbir işlevden okunmaz |
| `app_session` | Giriş oturumu, projeden önce gelir | Uygulama kullanıcısının hiçbir yetkisi yok; yalnız giriş işlevleri |
| `auth_throttle` | Deneme sayacı; hesap ve proje bilinmeden tutulur | Uygulama kullanıcısının hiçbir yetkisi yok; yalnız giriş işlevleri |
| `account_member` | Hesap üyeliği | Hesap düzeyinde kural (`app.account_id`); yalnız okuma, satırı işlevler açar |
| `project` | Projenin kendisi | Hesap düzeyinde kural (`app.account_id`); oturumda `app.project_id` de yazılıysa yalnız o proje görünür (0008). Ekleme yalnız işlevle |
| `package` | Hazır paket; herkese açık ya da tek hesabın | Hesap kimliği boş olan herkese okunur; yazma yalnız oturumun hesabına |

**Durum değerleri.** Durum benzeri sütunlar veri tabanında İngilizce anahtarlarla tutulur ve bir denetim kısıtıyla sınırlanır; ekran onları Türkçe ve İngilizce etikete çevirir.

| Sütun | Türkçe | Veri tabanında |
| --- | --- | --- |
| `account.status` | etkin, askıda, kapalı | `active`, `suspended`, `closed` |
| `account_member.account_role` | sahip, proje yöneticisi, üye | `owner`, `project_manager`, `member` |
| `project.status` | etkin, arşivlendi | `active`, `archived` |
| `party.kind` | ana yüklenici, taşeron, işveren, üçüncü taraf | `main_contractor`, `subcontractor`, `client`, `third_party` |
| `definition_version.source` | ekran, yapay zekâ, paket yükleme, şema yükseltme, geri alma, firma şablonu | `screen`, `ai`, `package_install`, `schema_upgrade`, `revert`, `template` |
| `definition_patch.status` | önerildi, uygulandı, reddedildi, geri alındı | `proposed`, `applied`, `rejected`, `reverted` |
| `step_instance.status` | taslak, gönderildi, onaylandı, reddedildi, geri alındı | `draft`, `submitted`, `approved`, `rejected`, `revoked` |
| `step_point.point_type` | durma, tanık, inceleme | `hold`, `witness`, `review` |
| `step_point.status` | davet edildi, katıldı, feragat etti, onayladı | `invited`, `attended`, `waived`, `approved` |
| `operation.kind` | düzenleme, toplu düzenleme, içe aktarma, kural uygulama, tanım değişikliği, geri alma, üyelik | `edit`, `bulk_edit`, `import`, `rule_apply`, `definition_change`, `revert`, `membership` |
| `app_user.locale` | Türkçe, İngilizce | `tr`, `en` |

`account.status` ve `project.status` değerleri bu dokümanda daha önce sayılmamıştı; İş 2'de belirlendi (karar 0008).
- Yapay zekâ işleri de aynı oturum kimliğiyle çalışır; başka projenin verisine erişemez.

**Proje içi yetki.** Rol, firma kapsamı, adım ve alan yetkileri tanımdan okunur ve motorun tek bir yetki katmanında uygulanır. Her okuma ve yazma bu katmandan geçer; ekran ayrıca denetim yapmaz, yalnız izin verilmeyeni gizler.

| Yetki | Nerede uygulanır |
| --- | --- |
| Firma kapsamı (yalnız kendi firması) | Sorguya `party_id` koşulu eklenir |
| Kayıt türü: okuma, oluşturma, düzenleme, silme | Yetki katmanı |
| Adım: gönderme, onaylama | Yetki katmanı ve `step_instance` kısıtları |
| Alan: gizli ya da salt okunur | Yanıttan çıkarılır; yazma reddedilir |

**Sınama.** Yalıtım için otomatik testler yazılır: iki proje ve iki firma oluşturulur, her tablo ve her uç nokta için “diğerinin verisi görünmüyor” sınanır. Bu testler geçmeden hiçbir sürüm yayımlanmaz.

## Hız

Esnek JSON sütununun bedeli hızdır; üç önlem bunu karşılar. Hedef ölçek, tek projede 100.000 kaynak ve 110 alan, yılda birkaç milyon değişiklik satırıdır. İlk deneme bu ölçekte kabul ölçütlerini karşıladı; sonuçlar bölümün sonundadır.

**Dizinler**

| Dizin | Ne için |
| --- | --- |
| `record (project_id, type, key_match)` benzersiz, silinmemişler için | Anahtarla bulma ve içe aktarmada eşleştirme, harf büyüklüğüne, Türkçe i farkına ve tirenin türüne bakmadan (0026) |
| `record (project_id, type, key)` silinmemişler için | Listenin anahtar sırası (0026) |
| `record (project_id, type, updated_at)` | Liste ve değişenleri çekme |
| `record` `data` sütununda genel JSON dizini | Eşitlik süzgeçleri. Hız denemesinin sonucuna göre kurulmadı (İş 2) |
| Alan bazında ifade dizinleri (`data ->> 'alan'`) | **Yalnız sıralama.** Satır güvenliği açıkken eşitlik ve aralık süzgecinde kullanılmaz (aşağıda). Tanımdan üretimi İş 6'dadır |
| `record_link (to_id, field)` ve `(from_id, field)`, kaldırılmamış bağlar için | Bağlantıların iki yönü |
| `record_assignment (record_id, party_id)` benzersiz ve `(project_id, party_id)`, bitmemiş atamalar için | "Bu kayıt bu firmaya atanmış mı" ve "bu firmaya ne atanmış" (0024) |
| `record_key_history (project_id, old_key)` | Eski numarayla arama |
| `record_change (record_id, seq)` benzersiz | Kaydın geçmişi ve en son silinişi, yazıldığı sırayla (0026) |
| `operation (project_id, actor_id, request_id)` ve `operation (reverts_operation_id, revert_part)` benzersiz, dolu olanlar için | Tekrar gelen istek; bir işlem bir kez geri alınır (0026). Yalnız yüklemeyi başka kişi sürdürerek geri alırsa `revert_part` artar (0044) |
| `record (project_id, type, key_match)` silinmişler için; `import_run (project_id, operation_id)`; `import_run (project_id, file_source)` dolu olanlar için (0051); `import_chunk (run_id, part)` benzersiz | Çöpteki numara; işlemin yüklemesi; parçanın yinelenmesi (0044) |
| `value_proposal (record_id, path, coalesce(party_id, created_by))` açıklar için benzersiz; `(project_id, record_type, record_id)` açıklar için | Bir tarafın bir yerde tek açık önerisi; onay listesi ve sayısı (0050). Her yabancı anahtarın dizini kapananları da kapsar |
| `party (project_id, import_run_id)` | Yüklemenin açtığı firmalar (0046) |
| `record_change (operation_id)` | İşlem listesi: bir işlem hangi kayıtları değiştirdi (0022). Onsuz liste 16 ile 60 saniye sürüyordu |
| `invitation (project_id, lower(email))` benzersiz ve `invitation (created_by)`, kapanmamış davetler için | Projede adres başına tek kapanmamış davet; ayrılan kişiye yapılmış ve onun yaptığı davetleri bulma (0013) |
| `step_instance (record_id, workflow, step, attempt_no)`, `step_point (step_instance_id)` | Kaydın adımları ve noktaları; "bir kayıt, bir taraf" kuralı her onayda bunlardan okur. 100.000 kayıt ve 300.000 noktada onay başına yaklaşık 30 milisaniyeyi 1 milisaniyenin altına indirdi (0019) |
| `record_link (project_id, from_id)` ve `(project_id, to_id)`; `record_assignment (record_id)`; `record_row`, `record_key_history`, `state_history`, `step_instance` `(project_id, record_id)`; `record_key_history`, `step_instance` `(project_id, operation_id)`; `record (project_id, parent_id)`, dolu olanlar; `step_point (project_id, step_instance_id)` | Kalıcı silme (0038): projenin satırlarını bulur ve silinen satırı gösteren var mı sorusunu bütün tabloyu okumadan cevaplar. Silinmiş satırları da kapsar. `record_change` için ayrı dizin yoktur: değişiklikler işlemleri üzerinden bulunur |
| `invitation (project_id)`, `definition_patch (project_id)`, `operation (project_id)` | "Kurulum geri alınabilir mi" sorusu: projede kurulum dışında satır var mı (0009, karar 0012 §5). Öteki sorgulanan tabloların proje kimliğiyle başlayan dizini zaten vardır |

Alan bazındaki dizinler tanımdan türetilir: bir görünümde süzgeç ya da sıralama olarak kullanılan alan için motor dizini arka planda oluşturur, kullanılmayanı kaldırır. Bu, tanım değişikliğinin veri tabanına dokunduğu tek yerdir ve veriyi değiştirmez. Süzgeç için dizinin nasıl kurulacağı açıktır (İş 6).

**İfade dizini ve satır güvenliği (22 Aralık 2026).** PostgreSQL, satır kuralı varken "sızdırmaz" (`LEAKPROOF`) işaretli olmayan bir işlevi kuraldan önce çalıştırmaz; dizin koşulu da böyle sayılır. `->>`, `numeric` karşılaştırmaları ve `@>` işaretli değildir; metin, `uuid`, tarih ve tam sayı karşılaştırmaları işaretlidir. Bu yüzden gerçek sütunlarda sorun yoktur, `data` içindeki alanda vardır. Ölçüm (PostgreSQL 18.7, satır güvenliği açık, tablo sahibi olmayan rol, 100.000 kaynak, tek kullanıcı, dizin `(project_id, type, (data ->> 'alan'))`):

| Sorgu | Dizin | Süre |
| --- | --- | --- |
| Sıralama, ilk 100 satır | Kullanıldı | 1,5 ms |
| Eşitlik | Kullanılmadı, sıralı tarama | 149 ms |
| Aralık | Kullanılmadı, sıralı tarama | 195 ms |
| Aralık ve aynı alana göre sıralama | Yalnız sıra için | 1,1 ms; aranan satırlar sıranın öbür ucundaysa 348 ms |

Bir saniyelik hedef (karar 0009) tek kullanıcıda dizinsiz de tutuyor; eşzamanlı yük ölçülmedi. Yetmezse iki çare vardır, karar İş 6'nın tasarımındadır:

- **Gerçek sütun:** süzülen değer `record` üzerinde ayrı bir sütunda durur (denemede 0,09 ms). Alan başına sütun, tanım değişince tablo değişikliği demektir; yalnız motorun bildiği birkaç değer için uygundur (karar 0014'teki firma sütunları gibi).
- **`LEAKPROOF` işaretli okuma işlevi** ve onun üzerinden dizin: `plpgsql` ile yazılınca eşitlik 0,07 ms, aralık 1,3 ms; `SQL` diliyle yazılınca açılıp `->>` olur ve çalışmaz. Oluşturmak süper kullanıcı ister, yönetilen veri tabanı hizmetlerinde olmayabilir; işlev hiçbir değerde hata vermemelidir.

Bir süzgeç dizininin gerçekten kullanıldığı, satır güvenliği açık ve uygulama rolüyle `EXPLAIN` ile sınanır; koşulun `Index Cond` içinde görünmesi gerekir, dizin adının planda geçmesi yetmez.

**Kapsamlı liste (4-3a).** Dar kapsamlı kişinin listesi, sayısı, bağdan süzme ve sıralaması ve işlem listesi, gerçek paketlerin tanımıyla ve satır güvenliği açık ölçüldü: 750 ms sınırının (iki izinde 1.200 ms) altındadır. 10.000'den çok kaydı görüp hiçbirinin işlemi olmayan kişinin işlem listesi 1,1 saniye sürüyordu; 5-1b'de 130 ms'ye indi. İşlem listesinin yeni ölçümü ve çok kaydı gören kişinin süresi karar 0019 §8'dedir. Atama yolları 4-3b'de ölçüldü: listeler sınırın altındadır; 30.000 işi olan firmada bağdan sıralama ve iki işi birden yürüten kişinin işlem listesi yüklü makinede aştı. Yazım kuralları ve tablo karar 0014 §8'dedir; ölçüm `node bench/access/run.ts` ile yinelenir (kendi geçici veri tabanını açar ve siler, yaklaşık üç dakika).

**Toplanan değerler.** Tanımdan bir bağımlılık haritası çıkarılır: hangi alan değişince hangi kaydın hangi toplamı yenilenir. Değişiklik yazıldığında etkilenen toplamlar iş kuyruğuna girer ve saniyeler içinde `derived` sütununa yazılır. Toplu işlemlerde aynı kayıt için tek yenileme yapılır.

**Göstergeler.** Gösterge tanımı bir sorguya çevrilir. Pano açılışında sonuç kısa süreli önbellekten gelir; ilgili kayıt türü değişince önbellek düşer. Trendler her gece `metric_snapshot` tablosuna yazılan günlük değerlerden okunur.

**Tablo ekranı.** 100.000 satır tarayıcıya gönderilmez. Ekran yalnız görünen satırları çizer ve kaydırdıkça sunucudan parça parça alır; süzme ve sıralama sunucuda yapılır. Toplu yapıştırma tek istekle gönderilir.

**İlk hız denemesi (18 Aralık 2026).** Tasarım PostgreSQL 16 üzerinde uydurma veriyle denendi: ana projede 110 alanlı 100.000 kaynak, 347.000 bağlantı ve 1.000.000 geçmiş satırı; yanında 20.000’er kaynaklı iki proje daha. Sorgular satır düzeyi güvenlik açıkken ve tablo sahibi olmayan kullanıcıyla çalıştırıldı. Makine iki çekirdekli küçük bir deneme ortamıdır; sayılar göstergedir.

| İşlem | Ortanca süre |
| --- | --- |
| Tablonun ilk 100 satırı | 4 ms |
| Firma, alan ve tarih aralığıyla süzülmüş liste | 243 ms |
| Aynı süzgecin toplam satır sayısı | 249 ms |
| Çap aralığı ve sıralama | 2 ms |
| 1.000 anahtarın eşleştirilmesi (içe aktarma adımı) | 6 ms |
| Anahtar içinde metin araması | 101 ms |
| Haftalık üretim göstergesi | 602 ms |
| Kaynakçı bazında RT ret oranı | 369 ms |
| Bir test paketinin toplamları | 2 ms |
| 1.000 hücrelik toplu yazma, geçmişiyle | 279 ms |
| 5.000 hücrelik toplu yazma, geçmişiyle | 1.061 ms |
| 5.000 satır ve altı alanlık içe aktarma | 1.498 ms |
| Bir kaydın geçmişi | 0,4 ms |

Kabul ölçütlerinin ikisi de karşılandı: süzülmüş liste bir saniyenin, 1.000 hücrelik toplu yazma üç saniyenin altında. Deneme dört şey öğretti:

- **Genel JSON dizini pahalı.** 5.000 satırlık yazmanın yaklaşık 600 milisaniyesi bu dizinin bakımına gidiyor ve dizin tek başına 87 MB tutuyor; süzülmüş listede ise belirgin kazanç sağlamadı. Kaldırılıp yalnız alan bazında dizinlerle devam edilmesi değerlendirilecek.
- **Alan bazında dizinler seçici olmalı.** Aralık ve sıralama sorgusunu 280 milisaniyeden 2 milisaniyeye indirdi; kazanç sıralamadandır, aralık dizinde aranmaz (yukarıda, "İfade dizini ve satır güvenliği"). 15 dizine kadar yazma süresi değişmedi, 30 dizinde yaklaşık yüzde 50 arttı.
- **Göstergeler tam tarama yapıyor.** Haftalık üretim gibi göstergeler dizinden yararlanmadı; yarım saniye kabul edilebilir, ancak panoların önbellek ve günlük özetle beslenmesi gerektiğini doğruluyor.
- **Yalıtım her tabloda açık olmalı.** Denemede kural yalnız kayıt tablosuna yazılmıştı; başka projenin oturumu bağlantı ve geçmiş tablolarındaki satırları sayabildi. Kuralın proje verisi taşıyan bütün tablolarda açık olduğunu sınayan otomatik test zorunludur.

Ölçülmeyenler: aynı anda çok kullanıcı, belleğe sığmayan veri, uzun süreli yoğun yazmanın tabloyu şişirmesi ve Türkçe metin araması için özel dizin.

## Yedek paketi biçimi

Bir projenin tamamı tek bir sıkıştırılmış dosyaya çıkar ve aynı dosyadan yeni bir projeye geri yüklenir. Biçim açıktır: müşteri Qualitek olmadan da verisini okuyabilir.

```text
proje-yedek-2026-12-18.zip
  manifest.json            biçim sürümü, proje, tarih, satır sayıları, sağlama toplamları
  definition.json          geçerli tanım
  definition_history/      önceki tanım sürümleri ve yamalar
  records/weld.ndjson      her kayıt türü için satır satır JSON
  records/weld.xlsx        aynı verinin Excel hali
  links.ndjson             bağlantılar
  rows.ndjson              okuma satırları
  workflow.ndjson          adımlar, onaylar, retler, durum geçişleri
  history.ndjson           işlemler ve alan değişiklikleri
  files/                   yüklenen ve üretilen dosyalar
  scene/                   geometri nesneleri
  members.json             üyeler ve rolleri (parola bilgisi olmadan)
```

- Geri yükleme yeni bir proje oluşturur; mevcut projenin üstüne yazmaz. Kayıt kimlikleri korunur, böylece bağlantılar ve geçmiş bozulmaz.
- Manifestteki satır sayıları ve sağlama toplamları geri yüklemede denetlenir; eksik ya da bozuk paket yüklenmez.
- Bakiye defteri pakete girmez; hesaba aittir, projeye değil.
- Gece yedeği bu paketi üretir. Müşteri isterse paket kendi bilgisayarındaki ya da ağındaki bir klasöre de iner.

## Açık noktalar ve ölçülecekler

Altı noktanın ilki ilk denemeyle tek kullanıcı için kapandı; diğerleri ve çok kullanıcılı yük hâlâ ölçülmeyi bekliyor.

- [ ] **Esnek sütunun hızı.** 100.000 kaynak ve 110 alanla süzme, sıralama ve toplu güncelleme süreleri ölçülecek. Kabul ölçütü önerisi: süzülmüş liste bir saniyenin altında, 1.000 hücrelik toplu yazma üç saniyenin altında.
- [ ] **Dizin sayısı.** Alan bazında dizinler çoğaldıkça yazma yavaşlar; kaç dizinden sonra fark edildiği ölçülecek.
- [ ] **Toplanan değerlerin gecikmesi.** 5.000 satırlık içe aktarmadan sonra panoların ne kadar sürede güncellendiği ölçülecek.
- [ ] **Geçmiş tablosunun büyümesi.** `record_change` yıllar içinde en büyük tablo olur; aya göre bölme gerekip gerekmediğine karar verilecek.
- [ ] **Metin araması.** “Tüm alanlarda ara” kutusunun hızı ve Türkçe harflerle davranışı denenecek.
- [ ] **Geçmişin değişmezliği.** Kalite kayıtlarında geçmişin sonradan değiştirilmediğinin kanıtlanması istenebilir; zincirleme sağlama toplamı gerekip gerekmediği müşteri beklentisine göre belirlenecek.

**Önerilen sıra.** İlk kod işi bu ölçümü yapan küçük bir denemedir: `record` ve `record_link` tabloları, uydurma 100.000 kaynak ve beş tipik sorgu. Sonucu bu dokümanın ilk bölümündeki kararı ya doğrular ya değiştirir.
