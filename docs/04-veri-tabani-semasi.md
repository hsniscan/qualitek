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

Veri tabanı sekiz grupta 37 tablodan oluşur. İlk grup platformun tamamına aittir; diğer yedi grubun her satırı bir projeye bağlıdır.

| Grup | Tablolar | Ne için |
| --- | --- | --- |
| Platform | `account`, `app_user`, `account_member`, `project`, `party`, `project_member`, `invitation` | Kim, hangi hesapta, hangi projede, hangi rolle |
| Tanım | `definition_version`, `definition_patch`, `package` | Proje tanımı, geçmişi ve hazır paketler |
| Kayıt | `record`, `record_link`, `record_row`, `record_key_history`, `sequence_counter` | Müşterinin bütün verisi |
| İş akışı | `step_instance`, `step_point`, `state_history` | Gönderimler, onaylar, retler, durum geçişleri |
| Geçmiş | `operation`, `record_change` | Kim, ne zaman, neyi değiştirdi; geri alma |
| Dosya ve işler | `file`, `generated_document`, `import_run`, `schedule_run`, `notification`, `job` | Dosyalar, üretilen belgeler, yüklemeler, arka plan işleri |
| Bakiye | `ledger_entry`, `account_balance`, `ai_job`, `price_rule`, `spend_limit`, `payment` | Kullandıkça öde |
| 3D ve özet | `geometry_run`, `scene_object`, `metric_snapshot`, `saved_view`, `comment` | Geometri, gösterge geçmişi, kullanıcıya özel görünümler |

## Platform tabloları

Platform tabloları hesapları, kullanıcıları ve projeleri tutar. Bir kullanıcı birden çok hesapta ve projede bulunabilir; yetkisi her projede ayrıdır.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `account` | `name`, `billing_email`, `country`, `status` | Müşteri firma; bakiyenin sahibi |
| `app_user` | `email`, `display_name`, `locale`, `password_hash`, `mfa_secret`, `last_login_at` | Kişi; hesaptan bağımsızdır |
| `account_member` | `account_id`, `user_id`, `account_role` | Hesap rolü: sahip, proje yöneticisi, üye |
| `project` | `account_id`, `name`, `code`, `timezone`, `current_definition_id`, `status`, `trash_days` | Proje; geçerli tanım sürümünü gösterir |
| `party` | `project_id`, `key`, `name`, `kind` | Projedeki firma: ana yüklenici, taşeron, işveren, üçüncü taraf |
| `project_member` | `project_id`, `user_id`, `role_keys`, `party_id`, `active` | Kullanıcının projedeki rolleri ve bağlı olduğu firma |
| `invitation` | `project_id`, `email`, `role_keys`, `party_id`, `expires_at`, `accepted_at` | Davet |

**Rol tanımı burada değildir.** Roller proje tanımının parçasıdır; `project_member.role_keys` yalnız rol kimliklerini tutar. Proje yöneticisi rol ekleyip çıkardığında değişen şey tanımdır. Bir rol kaldırılırken, o rolü taşıyan üyelerin satırları aynı işlemde yeni role taşınır.

## Tanım tabloları

Proje tanımının her sürümü bütün olarak saklanır ve sürümler arasındaki her değişiklik bir yama satırıdır.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `definition_version` | `project_id`, `version_no`, `schema_version`, `document` (JSON), `parent_id`, `source` | Tanımın tam metni. `source`: ekran, yapay zekâ, paket yükleme, şema yükseltme |
| `definition_patch` | `project_id`, `base_version_id`, `result_version_id`, `patch` (JSON), `reason`, `status`, `ai_job_id`, `impact` (JSON), `decided_by`, `decided_at` | Değişiklik önerisi. `status`: önerildi, uygulandı, reddedildi, geri alındı |
| `package` | `key`, `version`, `kind`, `title`, `document` (JSON), `account_id` (boş olabilir) | Hazır paket. Hesap kimliği boşsa herkese açık, doluysa o müşterinin kendi paketi |

- Geçerli tanım `project.current_definition_id` ile gösterilir. Geri alma, eski bir sürümü yeni sürüm olarak yeniden yazar; sürüm numarası hep artar.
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
  party_id       uuid,                      -- kaydın ait olduğu firma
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
| `record` | Yukarıda | Proje içinde `type` ve `key` birlikte benzersizdir (silinmemiş satırlar arasında) |
| `record_link` | `from_id`, `field`, `to_id`, `position`, `through` (JSON) | Bağlantı alanlarının her bağı bir satırdır. `through` bağa ait ek bilgidir (metre aralığı, paso) |
| `record_row` | `record_id`, `field`, `row_key`, `position`, `data` (JSON), `within_tolerance` | `table` tipindeki alanların okuma satırları |
| `record_key_history` | `record_id`, `old_key`, `changed_at`, `operation_id` | Eski anahtarlar; arama bunları da tarar |
| `sequence_counter` | `project_id`, `sequence_key`, `next_value` | Otomatik numaralar; kilitle artırılır, boşluk bırakmaz |

**Neden bağlantılar ayrı tabloda.** Bağlantı JSON içinde dursaydı “bu kaynağa bağlı talepler” sorusu bütün talepleri taramayı gerektirirdi. Ayrı tabloda her iki yön de dizinle bulunur ve bağlı kaydın silinmesi veri tabanı düzeyinde engellenir.

**Neden üç JSON sütunu.** `data` yalnız kullanıcının girdiğini tutar ve geçmişe yazılan odur. `derived` her an yeniden hesaplanabilir; bozulursa silinip yeniden üretilir ve geçmişe yazılmaz. `state` iş akışı tablolarının özetidir ve süzme için burada da durur.

**Eşzamanlı düzenleme.** Her yazma, okuduğu `version` değerini gönderir. Aradan başka biri yazdıysa işlem reddedilir ve kullanıcıya iki değişiklik gösterilir. Toplu düzenlemede çakışan satırlar atlanır ve sayısı bildirilir.

**Anahtar değişimi.** Anahtar alanlarından biri değiştiğinde `key` yeniden hesaplanır, eski değer `record_key_history` tablosuna yazılır ve `id` aynı kalır; bağlı hiçbir satır değişmez.

## İş akışı tabloları

Her gönderim, onay ve ret ayrı bir satırdır; kayıttaki durum bu satırların özetidir.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `step_instance` | `record_id`, `workflow`, `step`, `attempt_no`, `status`, `form_data` (JSON), `submitted_by`, `submitted_at`, `decided_by`, `decided_at`, `reject_cause`, `reject_note`, `due_at`, `operation_id` | Bir adımın bir denemesi. `status`: taslak, gönderildi, onaylandı, reddedildi, geri alındı |
| `step_point` | `step_instance_id`, `party_id`, `point_type`, `status`, `acted_by`, `acted_at`, `note` | Taraf bazında durma, tanık ve inceleme noktaları. `status`: davet edildi, katıldı, feragat etti, onayladı |
| `state_history` | `record_id`, `workflow`, `from_state`, `to_state`, `held_by_party_id`, `location`, `changed_by`, `changed_at`, `note` | Durum zinciri geçişleri ve kaydın kimde olduğu |

- Ret, `status` değeri reddedildi olan bir `step_instance` satırıdır ve silinmez. Yeniden gönderim, `attempt_no` bir artmış yeni satırdır. Reddedilenler listesi, son denemesi reddedilmiş kayıtların sorgusudur.
- Tekrarlayan adımlar (numune, tekrar test) aynı yapıyı kullanır: her deneme bir satırdır.
- Onayın geri alınması, satırı değiştirmez; `status` değeri geri alındı olan yeni bir karar kaydı ekler.
- Gönderen ile onaylayanın farklı olması uygulamada denetlenir, ayrıca veri tabanında bir kısıtla da zorlanır.

## Geçmiş, işlemler ve geri alma

Her yazma bir işleme bağlıdır ve her alan değişikliği eski ve yeni değeriyle saklanır. Geri alma, bir işlemin değişikliklerini tersine uygulayan yeni bir işlemdir.

| Tablo | Sütunlar | Not |
| --- | --- | --- |
| `operation` | `project_id`, `kind`, `actor_id`, `summary`, `started_at`, `record_count`, `reverts_operation_id`, `source_ref` | Kullanıcının tek hamlesi. `kind`: düzenleme, toplu düzenleme, içe aktarma, kural uygulama, tanım değişikliği, geri alma |
| `record_change` | `operation_id`, `record_id`, `path`, `old_value` (JSON), `new_value` (JSON), `changed_at` | Tek alanın değişimi. Yalnız ekleme alır; güncellenemez ve silinemez |

- Ctrl+D ile 200 hücre doldurulduğunda bir `operation` ve 200 `record_change` satırı oluşur. Ctrl+Z bu işlemi bütün olarak geri alır.
- Geri alma, yalnız arada başka biri tarafından değiştirilmemiş alanlara uygulanır; değişmiş olanlar listelenir ve kullanıcıya sorulur.
- Silme, `record.deleted_at` sütununu doldurur. Çöp kutusu bu satırların sorgusudur. `project.trash_days` dolunca kayıt arşiv durumuna geçer; fiziksel silme yalnız hesap sahibinin açık isteğiyle ve kişisel veri yükümlülükleri için yapılır.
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
create policy project_isolation on record
  using (project_id = current_setting('app.project_id')::uuid
     and account_id = current_setting('app.account_id')::uuid);
```

- Uygulama, bu kuralları aşamayan sınırlı bir veri tabanı kullanıcısıyla bağlanır. Tablo sahibi olan kullanıcı yalnız kurulum ve yükseltmede kullanılır.
- Proje kimliği yazılmadan yapılan sorgu hata verir; unutulan bir süzgeç veri sızdırmaz. Denemede bu davranış doğrulandı.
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
| `record (project_id, type, key)` benzersiz, silinmemişler için | Anahtarla bulma ve içe aktarmada eşleştirme |
| `record (project_id, type, updated_at)` | Liste ve değişenleri çekme |
| `record` `data` sütununda genel JSON dizini | Eşitlik süzgeçleri |
| Alan bazında ifade dizinleri | Sıralama ve aralık süzgeçleri (tarih, sayı) |
| `record_link (to_id, field)` ve `(from_id, field)` | Bağlantıların iki yönü |
| `record_key_history (project_id, old_key)` | Eski numarayla arama |
| `record_change (record_id, changed_at)` | Kayıt geçmişi |

Alan bazındaki dizinler tanımdan türetilir: bir görünümde süzgeç ya da sıralama olarak kullanılan alan için motor dizini arka planda oluşturur, kullanılmayanı kaldırır. Bu, tanım değişikliğinin veri tabanına dokunduğu tek yerdir ve veriyi değiştirmez.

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
- **Alan bazında dizinler seçici olmalı.** Aralık ve sıralama sorgusunu 280 milisaniyeden 2 milisaniyeye indirdi. 15 dizine kadar yazma süresi değişmedi, 30 dizinde yaklaşık yüzde 50 arttı.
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
