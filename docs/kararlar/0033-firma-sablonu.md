# Karar 0033: Firma şablonu (İş 7b)

Durum: tarif (31 Aralık 2026), tasarımı denetlendi (ciddi bulgu yok, küçükleri işlendi); Parça A1 ve A2 yazıldı, B yazılmadı. Proje sahibinin 56 ve 186 ile 189 arasındaki kararlarını uygular (`docs/acik-kararlar.md`). Dört ekranın taslağı onaylandı.

## Bağlam

Yönetici bir projede tabloları, seçenekleri, kaynakçı yerlerini, kartı ve rolleri düzenleyebiliyor (karar 0014, 0031, 0032). Bu emek o projede kalıyor: yeni proje yine hazır paketin ilk haliyle açılıyor. İstenen, düzenin firma hesabında adıyla saklanması ve yeni projenin onunla açılmasıdır.

Bugün bir projenin ilk tanımını yalnız paket kurulumu yazar (karar 0012, karar 0014 §14). Düzenin tamamı (roller, ortak düzen, kart, arşiv dahil) zaten tek belgededir: `definition_version.document`. Kayıt, kişi, davet, taraf (`party`), sayaç ve kişisel düzen o belgede değildir.

## Karar

### 1. Kim ne yapar

| İş | Hesap sahibi | Yönetici (`app_definition_editor`) | Öteki üyeler, başka hesap |
| --- | --- | --- | --- |
| Projeyi şablon olarak kaydetmek | Evet | Yalnız yönettiği projeyi | Hayır |
| Şablonu görmek | Hesabın hepsini | Yalnız yönettiği projeden kaydedilenleri (189) | Hayır |
| Şablonla proje açmak, adını değiştirmek, kaldırmak | Evet | Hayır | Hayır |

- Ölçüt rolleri değiştirebilen kişinin ölçütüdür (`access: { kind: 'roles' }`, `app_definition_editor`). `app_people_level` cevabındaki `manager` **kullanılmaz**: o, kişileri yöneten ama tanımı değiştiremeyen rolü de sayar.
- Yöneticinin rolü alınınca ya da proje silinince listeyi göremez; şablon hesapta kalır. Proje geri açılınca yeniden görür.
- Hesap etkin değilken (askıda, kapalı) sekiz işlevin hiçbiri çalışmaz. Kapanan hesabın şablonları durur, hesap geri açılınca yerindedir.

### 2. Şablona ne girer

Belge **veri tabanında**, projenin o anki geçerli tanımından kopyalanır; istemci belge göndermez. Paket sürümleri, parçaların `package` ve `module` alanları, `custom` işareti ve arşiv aynen kalır. Firmanın eklediği alan yeni projede de "projede eklenmiş" sayılır. Kendiliğinden sürüm yükseltme yoktur.

Şema baştan sona tarandı. Projeye özel olup **ayıklananlar** şunlardır:

| Yol | Şablonda |
| --- | --- |
| `project.name` | `-` (şema boş ad kabul etmez; uygulanırken yeni ad yazılır) |
| `project.parties` | `[]` |
| `project.lists.*.emails` | Alan çıkar; listenin adı ve rolleri kalır |
| `data_sources[].location` | Alan çıkar |
| `scene.origin`, `scene.ground` | Alan çıkar |
| `views.*.image` (`view_plan`) | Alan çıkar |

- Proje kodu, saat dilimi ve durum tanımda değildir; şablona zaten girmez.
- **Bilerek kalanlar:** diller, `project.settings` (kabul sınırı gibi düzen değerleri; `client_hold_piping_classes` müşteriye özel olabilir, bugün ayar ekranı yok, o ekran gelince yeniden karara bağlanır), `project.groupings`, zamanlanmış işlerin saatleri, `templates.*.file` (bugün yalnız paketin dosya adı). Müşterinin kendi belge dosyası gelince (Faz 2) son satır yeniden karara bağlanır.
- Etiket, seçenek ve rol metinleri kişinin yazdığıdır, ayıklanamaz; kaydederken uyarı çıkar.
- Bu tablo tek yerde uygulanır: `app_template_document(jsonb)`. Bir test `project`, `party`, `recipient_list`, `data_source`, `scene` ve görünüm (`view_plan` dahil) parçalarının şemadaki ve `project.settings` parçasının paketlerdeki bütün anahtarlarını elle yazılmış "kalır / çıkar" listesiyle karşılaştırır; şemaya giren yeni anahtar sınıflanmadan test geçmez.

### 3. Kaydetme

1. Kapı `roles` sorar. İşleyici ayıklanmış belgeyi `app_template_draft` ile okur. Kilit alınmaz.
2. Belge doğrulayıcıdan geçer, içinde en az bir yönetici rolü vardır (`adminRoleKeys`) ve 2 MB'yi aşmaz (`MAX_DEFINITION_BYTES`). Geçmezse 422 `template_rejected`: uygulanamayacak şablon hiç saklanmaz.
3. `app_template_save` hesap satırını kilitler, yetkiyi yeniden sorar, geçerli sürüm denetlenenden farklıysa `state_changed` döner, belgeyi **kendisi** yeniden kopyalar ve yazar.

- Kimlik istemcidendir. Aynı kişi ve proje ile, kaydedilirken yazılan adla tekrar gelen istek 200 alır (ilk ad satırda ayrı durur: `saved_name`); aynı kimliğin başka kullanımı `conflict` alır. Kimlik, ad ve sınırdan **önce** sorulur; ad bu arada değişmiş ya da şablon kaldırılmışsa da istek ilk kaydettiği şablonun bugünkü halini 200 ile alır.
- Aynı adlı canlı şablon hesapta varsa reddedilir (`app_name_as_read` ile karşılaştırılır; büyük küçük harf ayrı sayılır). Üstüne yazma yoktur: sahip eskisini kaldırır ya da kişi başka ad yazar.
- Hesap başına en çok 20 canlı, kaldırılanlarla birlikte 100 şablon; iki sayı yalnız `app_template_refusal` içindedir. Kaldırılan satır silinmediği için (kural 4) ikinci sınır gerekir.
- Kaydetmek projeye hiçbir şey yazmaz. Bu yüzden `operation` satırı yoktur; kim ve ne zaman şablonun satırındadır, ad değiştirme ve kaldırma ayrıca günlüğe yazılır.

### 4. Uygulama: paket kurulumuyla aynı iz

Yeni proje bugünkü gibi iki istekle açılır: önce proje, sonra şablon. Şablon projeye **kopyalanır**; şablonun adı değişse ya da şablon kaldırılsa proje değişmez.

**Tabanı boş yama yazılır.** Yeni sürümün `source` değeri `template` olur, yaması `definitionPatch(EMPTY_INSTALL_BASE, belge, { order: 'any' })` ile üretilir (`jsonb`den gelen belgenin kök anahtar sırası başkadır, `installPatch` onda hata atar) ve yanına tek `operation` satırı konur. `impact`, yamanın olağan etkisi, `rolesGranted` ve `template: { id, name }` taşır; `packages` **taşımaz**. Gerekçesi:

- Kurulum hakkı (`countInstalls`, `remainingInstalls`), "Kurulumu geri al" düğmesi (`project-view.ts`), geri almanın tetikleyicisi ve kilidi hep "tabanı boş, uygulanmış yama"yı arar. Yama yazılınca bunların hiçbiri değişmez ve yanlış seçilen şablon tek düğmeyle geri alınır.
- Yama yazılmasaydı sahip yanlış şablondan ancak projeyi silerek dönebilirdi, uygulama kurulum hakkından düşmezdi ve yinelenen isteğin tanınacağı satır olmazdı.
- Bedeli belgenin iki kez yazılmasıdır; kurulumda da böyledir.

`package_install` şartını taşıyan her yer:

| Yer | Ne olur |
| --- | --- |
| `definition_version.source` kısıtı (0002) | `template` eklenir |
| `definition_patch_install_rules` tetikleyicisi (0009) | Tabanı boş yamanın sonucu `package_install` **ya da** `template` olabilir. Öteki koşullar aynı |
| `app_install_set_definition` (0018) | **Değişmez**, şablonu geçerli yapmaz. Geri alma dalı kaynağa bakmadığı için şablonun geri alınmasında da çalışır |
| `app_project_install_roles` (son hali 0011) | Kaynak koşulu iki değeri de kabul eder; gövde 0011'den alınır. Sahip, şablondaki bütün yönetici rollerini alır |
| `app_project_uninstall_roles` | Değişmez |
| `INSTALL_TABLE_CLASSES` (`table-classes.ts`) ve `db/tests/helpers/install-classes.ts` | `definition_version` koşulu iki kaynağı da engel saymaz. `account_template` proje tablosu değildir, listeye girmez |
| Kurulum hakkı | Şablon da bir hak kullanır; projede toplam 5 |
| `already_installed` | Aynı koşul ve aynı kod: tanımı olan projeye şablon uygulanmaz |
| `isRepeat` (`install-handler.ts`) | `impact.packages` boş okunduğu için şablon yamasının kimliğiyle gelen paket kurulumu `conflict` alır. Şablonun yinelenmesi `impact.template.id` ile tanınır |
| "Roller" ve "Tabloyu düzenle"nin geri alması | Değişmez: ikisi de tabanı dolu yama ister |

**Uygulama sırası.** Kapsamdan önce: kurulumun istek sınırı, sahiplik, `app_template_for_project` ile belge, doğrulayıcı, yönetici rolü, boyut, yama ve `replay`. **Tanımı olan projede kararı kapsam verir** (`before-scope.ts` gibi): cevabı kaybolan uygulama, şablon sonradan kaldırılmış olsa da kendi sonucunu alır, `template_gone` almaz. Hesap şablon kimliğiyle, sayıca ve boyutça sınırlı bir bellekte tutulur (belge değişmez), yetki her istekte yeniden sorulur. Kapsam içinde: `lockProject`, yineleme, hak, sürüm, yama, `operation`, `app_template_set_definition`, `app_project_install_roles`. `activated` ve `granted` dışındaki her cevap her şeyi geri alır.

### 5. Kaldırılmış sütunlar

Arşiv şablonda kalır: yönetici kaldırılmış sütunu yeni projede de geri getirebilir. Ama `apps/api/src/projects/tables/archive.ts`, arşivdeki her sütun için bu projenin yamasını arar ve bulamazsa hata atar (`DatabaseContractError`); şablonla açılan projede "Kaldırılmış sütunlar" 500 verirdi. Düzeltme:

- Projenin **geçerli** ilk kurulumu (geri alınmamış, tabanı boş yaması) `source = 'template'` ise yamasız sütun `at: null, by: null` ile döner ve listenin sonunda, belgedeki sırasıyla durur. Yoksa bugünkü hata kalır: o durumda gerçekten bozuk veri vardır.
- Ekran tarih ve kişi yerine "Şablonla geldi" yazar. Sütun bu projede geri getirilip yeniden kaldırılırsa olağan satırına döner.

### 6. Sınır halleri

| Durum | Davranış |
| --- | --- |
| Deneme projesi | Şablon olarak kaydedilebilir (taslaktaki gibi). Kalıcı silinince şablon kalır. Deneme projesine şablon uygulanmaz: `demo_project` |
| Çöpteki proje | Kaydedilemez ve uygulanamaz (`not_found`). Ondan kaydedilmiş şablon kullanılır |
| Arşivli proje | Kaydedilemez ve uygulanamaz (`project_archived`). Kartta liste durur, düğme çizilmez |
| Kurulumu bekleyen proje | Kaydedilemez (`setup_pending`); kart çizilmez |
| Kurulumu geri alınan proje | Yeniden paket ya da şablon seçilir |
| Uygulanırken kaldırılan şablon | Ya önce uygulanır ya `template_gone`; yarım kalmaz |

## Veri tabanı (göç `0042_account_templates.sql`)

`account_template`: `id`, `account_id` (→ `account`), `name` (`qualitek_label_ok`, 120), `document` jsonb, `schema_version`, `saved_name`, `source_project_id`, `source_project_name`, `created_at`, `created_by` (→ `app_user`), `deleted_at`, `deleted_by` (→ `app_user`; ikisi birlikte dolar). Dizin: `(account_id, created_at desc)`, `(source_project_id)`.

- **Projeye ve tanım sürümüne yabancı anahtar yoktur.** Olsaydı deneme projesinin kalıcı silinmesi (karar 0026 §4.1) düşerdi. Kaynağın adı kaydederken yazılır, sonra değişmez.
- **`project_id` taşımaz; yalıtım muafiyeti** `account_member_event` örneğiyledir: uygulama rolünün tabloda hiçbir yetkisi yoktur, yalnız aşağıdaki işlevler okur ve yazar. `package` örnek alınmaz: uygulama rolü onu doğrudan okuyup yazabilir.
- Tetikleyici satır silmeyi, tabloyu boşaltmayı, `name`, `deleted_at` ve `deleted_by` dışındaki sütunun değişmesini ve kaldırılmış satırın değişmesini engeller (`QK001`; `enable always`).

Uygulamaya açılan sekiz işlev 0008'in kurallarıyla yazılır (`security definer`, `search_path = ''`, `QK010`, yazanlarda `QK012`). Hepsi oturum özeti alır, kullanıcı kimliğini parametre almaz:

| İşlev | Ne yapar |
| --- | --- |
| `app_template_draft(token, project)` | Yönetici: ayıklanmış belge, şema sürümü, geçerli sürümün kimliği |
| `app_template_save(token, project, template, name, definition)` | §3. Hesap satırını `for no key update` kilitler, proje satırını kilitlemez: rol ve üyelik değiştiren her yol hesabı kilitlediği için bu yeter |
| `app_project_templates(token, project)` | Yönetici: canlı, `source_project_id` bu proje **ve** `account_id` projenin hesabı olanlar. Proje kimliği istemciden geldiği için ikinci koşul şarttır |
| `app_account_templates(token, account)` | Sahip: hepsi; paket adları belgeden, belgenin kendisi yok. Kaydedenin adını da bu işlev verir, `changerNames`in koşuluyla (o proje kapsamı ister) |
| `app_template_rename`, `app_template_remove` `(token, account, template, …)` | Sahip; `app_account_owner_lock` ile. Kaldırılmışı yeniden kaldırmak aynı cevabı verir |
| `app_template_for_project(token, project, template)` | Projenin hesabının sahibi: o hesabın canlı şablonunun belgesi |
| `app_template_set_definition(token, project, patch, template)` | `app_project_install_owner` ile iki kilit; sonra 0018'in kurulum koşullarının hepsi, kaynak `template`; proje deneme projesi değil; **sürümün belgesi, `project.name` dışında, bu hesabın canlı şablonunun belgesine eşit** ve adı projenin adı. Değilse `template_gone` ya da `invalid_install`; hiçbir şey değişmez |

Kapalı yardımcılar: `app_template_document`, `app_template_refusal`. Son işlevdeki eşitlik, hatalı bir işleyicinin bu yoldan başka bir tanımı (fazla yetkili bir rolü) geçerli yapmasını engeller.

**Birlikte güncellenen listeler:** `db/tests/helpers/catalog.ts` (`EXEMPT_TABLES`, gerekçesiyle), `privileges.test.ts`, `helpers/exposure.ts`, `helpers/lock-paths.ts`, `membership-inactive.test.ts`, `project-deleted-paths.test.ts`, `install-classes.ts`. Yayın sırası: önce göç, sonra sunucu; eski sunucu yeni göçle çalışır.

## Sunucu

| Uç nokta | Erişim | Gövde, cevap |
| --- | --- | --- |
| `GET /api/projects/:projectId/templates` | `roles`, okur | `{ templates: [{ id, name, createdAt, createdBy }] }`; kişinin adı `changerNames` ile, söylenemeyen ad `null` |
| `POST /api/projects/:projectId/templates` | `roles`, yazar | `{ id, name }` → 201 ya da 200 `{ template }` |
| `GET /api/accounts/:accountId/templates` | Sahip | `{ templates: [{ …, sourceProjectName, packages: [{ id, version, label }] }] }`, en yeni önce |
| `POST /api/accounts/:accountId/templates/:templateId/rename` | Sahip | `{ name }` → `{ template }` |
| `POST /api/accounts/:accountId/templates/:templateId/remove` | Sahip | `{}` → `{}` |
| `POST /api/projects/:projectId/install/template` | `account_owner` | `{ id, templateId }` → 201 ya da 200 `{ install, project }`; kurulumla aynı `atOnce` ve istek sınırı |

`GET /api/projects/:projectId` cevabındaki `install`, şablonla açılan projede `fromTemplate: true` taşır (paketle kurulanda alan olmayabilir): geri alma metinleri "şablon" sözünü bundan seçer. Alan gelmezse ekran bugünkü paket metnini yazar.

Kaydetmenin kendi istek sınırı vardır: kişi başına saatte 20, aynı anda 1. Gövdeler olağan 8 KB sınırındadır. Hesap rotaları `changes.run` ile yer ister ve `busy.test.ts` tablosuna girer; proje rotaları `route-table.test.ts` ve `project-bodies.ts` listelerine girer.

| Kod | HTTP | Ne zaman |
| --- | --- | --- |
| `template_name_taken` | 409 | Hesapta bu adda canlı şablon var |
| `template_limit_reached`, `template_total_reached` | 409 | 20 canlı; kaldırılanlarla 100 |
| `template_gone` | 409 | Uygulanacak ya da adı değişecek şablon bu hesapta canlı değil; kaldırılacak şablon bu hesapta yok. Başka hesabınki ile hiç olmayan aynı cevabı alır |
| `template_rejected` | 422 | `problems`: `invalid_definition`, `no_admin_role`, `definition_too_large`; yeri yalnız günlüğe |

Ötekiler bugünkü kodlardır: `validation_failed`, `forbidden`, `not_found`, `project_archived`, `setup_pending`, `state_changed`, `conflict`, `account_inactive`, `already_installed`, `install_limit_reached`, `install_reverted`, `demo_project`, `rate_limited`, `service_busy`. Günlüğe şablonun adı ve belgesi yazılmaz, yalnız kimlikler yazılır.

## Ekranlar

1. **Proje ayarları, "Firma şablonu" kartı.** Proje bilgisi ile "Kurulu paketler" arasında; yalnız `permissions.manageRoles` olana. Düğme, iki cümle ve altında bu projeden kaydedilenlerin salt okunur listesi (189). Liste boşsa bölümü çizilmez.
2. **"Şablon olarak kaydet" penceresi.** Ad kutusu boş açılır, odak ondadır. Ret pencerenin içinde yazar ve yazılan ad durur. Başarıda pencere kapanır, haber okunur, liste yenilenir.
3. **Firma hesabı, "Proje şablonları" kartı.** "Projeler" ile "Kişiler" arasında. Satırda ad, "{proje} projesinden, {tarih}, {kişi}", "Adını değiştir" ve "Kaldır". Kaldırmadan önce sorulur.
4. **Yeni proje, "Proje neyle başlasın?".** İki seçenek; "Hazır paketler" seçili gelir ve altında bugünkü paket listesi durur. "Firma şablonu" seçilince yerine şablon listesi gelir. **Hesapta şablon yoksa bu bölüm çizilmez, form bugünküyle aynıdır.** Şablon listesi okunamazsa form paketlerle çalışır, "Şablonlar okunamadı." ve "Yeniden dene" yazar. Paket listesi okunamadı diye şablonla açmak engellenmez.
5. **"Kurulum bekliyor" sayfası.** 4. ekranın seçim bileşenini kullanır: hesapta şablon varsa sahip burada da seçer. Yarım kalan denemeden gelindiyse şablon seçili durur, üstünde "Proje açıldı, ama şablon uygulanamadı." ve nedeni yazar; aynı kimlikle yeniden denenir. Sayfaya sonradan girenin seçimi "Hazır paketler"dir. `template_gone` gelirse liste yeniden okunur.

| Yer | Türkçe | İngilizce |
| --- | --- | --- |
| Kart başlığı, seçenek | Firma şablonu | Company template |
| Düğme, pencere başlığı | Şablon olarak kaydet | Save as template |
| Kart | Bu projede kurduğunuz tabloları, sütunları, rolleri ve kartları firma hesabınıza kaydedin; sonraki projeyi onunla açın. | Save the tables, columns, roles and cards you set up here to your company account, and start the next project with them. |
| Kart | Kayıtlar, kişiler ve geçmiş şablona girmez. | Records, people and history are not part of the template. |
| Kart, sahip olmayana | Şablonla yeni projeyi hesap sahibi açar. | The account owner starts new projects with a template. |
| Kart, liste | Bu projeden kaydedilenler | Saved from this project |
| Pencere | Şablonun adı / Yeni proje açarken bu adla seçilir. | Template name / You choose it by this name when you create a project. |
| Pencere | **Şablona girer:** tablolar, sütunlar ve sıraları, seçenek listeleri, kaynakçı yerleri, kartların düzeni, roller ve yetkileri, muayene adımları. | **Included:** tables, columns and their order, option lists, welder places, card layouts, roles and their permissions, inspection steps. |
| Pencere | **Şablona girmez:** kayıtlar, kişiler, davetler, firmalar, geçmiş, projenin adı ve kodu. | **Not included:** records, people, invitations, companies, history, the project's name and code. |
| Pencere, uyarı | Sütun, rol ve seçenek adlarına yazdığınız metinler olduğu gibi taşınır. İçlerinde müşteri ya da proje adı varsa şablonda da görünür. | What you wrote as column, role and option names is carried over as it is. A client or project name in them shows in the template too. |
| Pencere, düğme | Şablonu kaydet / Kaydediliyor… | Save template / Saving… |
| Haber | Şablon kaydedildi. | The template was saved. |
| Firma hesabı | Proje şablonları | Project templates |
| Firma hesabı, boş | Henüz şablon yok. | No templates yet. |
| Firma hesabı, alt satır | Yeni şablon, projenin "Proje ayarları" sayfasından kaydedilir. Şablonu kaldırmak onunla açılmış projeleri değiştirmez. | A new template is saved from "Project settings" in a project. Removing a template does not change the projects started with it. |
| Kaldırma sorusu | "{name}" kaldırılsın mı? Yeni projede artık seçilemez. Geri getirilemez. | Remove "{name}"? It can no longer be chosen for a new project. This cannot be undone. |
| Yeni proje | Proje neyle başlasın? | What should the project start with? |
| Seçenek | Hazır paketler: Programla gelen tablolar, adımlar ve raporlar. | Ready-made packages: Tables, steps and reports that come with the program. |
| Seçenek | Firma şablonu: Daha önce kurup kaydettiğiniz düzen. | Company template: A setup you saved before. |
| Şablon seçilince | {project} projesinden, {date}. Paketler: {packages}. | From the project {project}, {date}. Packages: {packages}. |
| Şablon seçilince | Proje boş açılır: kayıt, kişi ve firma gelmez. Şablon sonradan değişse de bu proje değişmez. | The project starts empty: no records, people or companies. It does not change if the template changes later. |
| Geri alma metinleri | Şablonla açılan projede "paket" yerine "şablon" der: Şablonun kurulumu geri alınsın mı? Proje yeniden paket ya da şablon seçmeyi bekler. | Undo the template setup? The project waits for packages or a template again. |
| Uygulandı | Şablon uygulandı. Projenin bölümleri menüde. | The template was applied. The project's sections are in the menu. |
| Arşiv listesi | Şablonla geldi | Came with the template |
| `template_name_taken` | Firma hesabında bu adda bir şablon var. Başka bir ad yazın. | The company account already has a template with this name. Enter another name. |
| `template_limit_reached` | Bir firma hesabında en çok 20 şablon durur. Hesap sahibi birini kaldırınca yenisi kaydedilir. | A company account keeps at most 20 templates. A new one can be saved once the owner removes one. |
| `template_total_reached` | Bu firma hesabı kaydedebileceği toplam şablon sayısına ulaştı. Lütfen bize yazın. | This company account has reached the total number of templates it can save. Please contact us. |
| `template_gone` | Bu şablon kaldırılmış. Listeden başka birini seçin. | This template was removed. Choose another one. |
| `project_archived`, kaydetme penceresinde | Arşivlenmiş projeden şablon kaydedilemez. | A template cannot be saved from an archived project. |
| `not_found`, kaydetme penceresinde | Bu projeye artık ulaşılamıyor. Proje silinmiş ya da yetkiniz kaldırılmış olabilir. | This project can no longer be reached. It may have been deleted, or your access removed. |
| `invalid_definition` | Bu düzen programın bugünkü kurallarına uymuyor. Lütfen bize bildirin. | This setup does not meet the program's current rules. Please report this to us. |
| `no_admin_role` | Bu düzende projeyi yönetebilecek bir rol yok. | This setup has no role that can manage the project. |
| `definition_too_large` | Bu düzen şablon için çok büyük. Lütfen bize bildirin. | This setup is too large for a template. Please report this to us. |

## Parçalar

**Şema dosyası değişmez.** Belgenin yeni bir yeri yoktur; `schema/`, `libs/definition/` ve `packages/` bu işte değişmez.

- **Parça A, göç ve sunucu** (yetki, yalıtım, göç: bir tasarım, bir kod denetimi). İki PR: **A1** göç `0042` (tablo, kaydetme, iki liste, ad, kaldırma) ve rotaları; **A2** göç `0043_template_install.sql` (kaynak kısıtı, tetikleyici, rol verme, `app_template_for_project`, `app_template_set_definition`), uygulama rotası ve arşiv düzeltmesi. Kurulumda ayrıca `install/routes.ts` (`atOnce` ortak olur), `before-scope.ts` ve `install-handler.ts` değişir. Yazılır: `db/migrations/0042_account_templates.sql`, `apps/api/src/projects/templates/` (rotalar, SQL, hesap, retler). Değişir: `projects/install/` (yalnız ortak SQL ve `table-classes.ts`), `projects/tables/archive.ts`, `projects/routes.ts`, yukarıdaki test listeleri; webde yalnız arşiv cevabının şeması ile "Şablonla geldi" metni. Belgeler: `docs/04`, `db/migrations/README.md`, `.claude/rules/veritabani.md`, karar 0012 ve 0014 §14'e birer not.
- **Parça B, ekran** (tek denetim, en çok 5 bulgu; A işlendikten sonra). `apps/web/src/templates/` (kart, pencere, liste, seçim), `api/templates-client.ts`, `api/contract.ts`, `messages-templates.ts`; bağlanan yerler `projects/NewProjectPage.tsx`, `ProjectSetup.tsx`, `use-setup.ts`, `ProjectStartPage.tsx`, `ProjectSettingsPage.tsx`, `account/AccountPage.tsx`; `e2e/tests/templates.spec.ts`. Sunucuya dokunmaz.

## Kabul ölçütleri

- [x] **F1** Şablonla açılan projenin tanımı doğrulayıcıdan geçer ve adı ile ayıklananlar dışında kaynağıyla aynıdır: eklenmiş sütun, değişmiş seçenek, eklenmiş kaynakçı yeri, ortak düzen, düzenlenmiş kart, değiştirilmiş rol ve arşiv dahil. (A)
- [x] **F2** §2'deki her yol dolu bir tanımda şablonda bulunmaz; şemaya eklenen sınıflanmamış anahtar testi düşürür. (A)
- [x] **F3** Yeni projede kaynağın kaydı, kişisi, daveti, tarafı, geçmişi ve kişisel düzeni yoktur; tek üyesi açan sahiptir. (A)
- [x] **F4** Yalıtım: uygulama rolü tabloyu okuyamaz ve yazamaz. Başka hesabın sahibi şablonu listede görmez; kimliğini bilse de okuyamaz, uygulayamaz, adını değiştiremez, kaldıramaz ve var olduğunu öğrenemez. (A)
- [x] **F5** Yönetici kaydeder ve yalnız yönettiği projeninkileri görür; aynı hesabın başka projesininkini görmez; uygulayamaz, adını değiştiremez, kaldıramaz. Kişileri yöneten ama tanımı değiştiremeyen rol ile taşeron kaydedemez ve göremez. (A)
- [x] **F6** Rolü alınan ya da üyeliği biten yönetici, hesabı askıdaki ya da kapalı sahip hiçbir şey yapamaz; yetki kaydederken kilit altında yeniden sorulur. (A)
- [x] **F7** Belge istekten alınmaz; şablonla aynı olmayan bir sürümü geçerli yapma denemesi ve başka hesabın şablonunu söyleyen deneme `app_template_set_definition` tarafından reddedilir. (A)
- [x] **F8** Adı değişen ya da kaldırılan şablonla açılmış projenin tanımı değişmez; kaldırılan satır tabloda durur, silinemez. (A)
- [x] **F9** Aynı ad, 21. canlı ve 101. toplam şablon kendi koduyla reddedilir; aynı anda gelen iki kaydetme sınırı aşamaz ve aynı adı iki kez alamaz. (A)
- [x] **F10** Kaydetme ve uygulama aynı kimlikle yinelenince ikinci satır oluşmaz. Şablon yamasının kimliğiyle paket kurulumu `conflict` alır. Uygulamanın cevabı kaybolup şablon kaldırıldıktan sonra yinelenen istek de 200 alır. (A)
- [x] **F11** Doğrulayıcıdan geçmeyen, yönetici rolü olmayan ya da çok büyük şablon ne kaydedilir ne uygulanır; proje tanımsız kalır ve neden söylenir. (A, B)
- [x] **F12** Uygulama tek işlemdir, bir kurulum hakkı düşer ve "Kurulumu geri al" ile döner; sonra paket ya da şablon yeniden seçilebilir. Paket kurulumunun bugünkü testleri değişmeden geçer. (A)
- [x] **F13** Kaldırılmış sütunu olan projeden açılan projede arşiv listesi açılır, sütun geri getirilir, bu geri alınır; şablonsuz projede yaması eksik sütun bugünkü gibi hatadır. (A)
- [x] **F14** Kaynak deneme projesi kalıcı silinince şablon kalır ve uygulanır. §6'nın öteki satırları kendi koduyla sınanır. (A)
- [x] **F15** Uygularken kaldırma, kaydederken rol alma ve aynı projeye iki uygulama yarışlarında yarım sonuç ve kilitlenme olmaz. (A)
- [x] **F16** Şablonu olmayan hesapta yeni proje formu ve kurulum sayfası bugünküyle aynıdır. (B)
- [x] **F17** Şablonla açma yarıda kalırsa proje durur, "Kurulum bekliyor" sayfası nedeni ve şablonu seçili gösterir, yeniden deneme ikinci proje açmaz. (B)
- [x] **F18** Kart ve düğme yalnız yapabilene çizilir; her metin iki dildedir; pencere ve seçim klavyeyle kullanılır, 375 pikselde taşmaz. (B)
- [x] **F19** Üç hazır paket büyüklüğünde bir şablonla kurulum (hem ilk hesap hem bellekten) ortanca 500 ms'nin altındadır; "Proje ayarları" 1 saniye hedefini tutar (karar 0009). (A, B) (kurulum süresi ölçüldü, `speed.db.test.ts`; "Proje ayarları"nın istekleri sitede birlikte yaklaşık 30 ms ölçüldü, 31 Aralık 2026)

**Ek sınamalar (denetimden):** projesi geri açılan yönetici listeyi yeniden görür; taraf isteyen rolü tarafsız taşıyan yönetici göremez; beşinci hak şablonla kullanılınca altıncı reddedilir; eski sunucu yeni göçle paket kurar.

**Bozma testleri:** kilit altındaki ikinci yetki sorusu, `app_template_for_project` sahipliği ve deneme projesi koşulu kalkınca kendi testleri düşer. `account_id` koşulu `app_project_templates` içinden, belge eşitliği `app_template_set_definition` içinden, `for no key update` `app_template_save` içinden kalkınca F4, F7 ve F9 ayrı ayrı düşer.

## Deneme senaryosu (proje sahibine)

1. Deneme projesinde "Tabloyu düzenle" ile bir sütun ekleyin, "Roller"de bir rolün adını değiştirin.
2. "Proje ayarları"nı açın, "Şablon olarak kaydet"e basın, bir ad yazıp kaydedin. Kartın altındaki listede görünür.
3. Firma hesabı sayfasını açın: "Proje şablonları"nda şablonunuz, hangi projeden ve ne zaman kaydedildiği yazar. Adını değiştirin.
4. "Yeni proje"ye basın, "Firma şablonu"nu seçin, projeyi oluşturun.
5. Yeni projede weld log'u açın: eklediğiniz sütun yerinde, tablo boş. "Roller"de değiştirdiğiniz ad var, "Kişiler"de yalnız siz varsınız.
6. Firma hesabında şablonu kaldırın. Yeni projeyi yeniden açın: hiçbir şey değişmedi.

## Vazgeçilen seçenekler

- **Yamasız uygulama:** §4. Kurulum hakkı, geri alma ve yineleme için ayrı yol isterdi.
- **Kaynağı `package_install` yazmak:** daha az kod, ama geçmiş yanlış söylerdi ve paket kuran işlev içeriği denetlenmemiş bir belgeyi geçerli yapardı.
- **`package` tablosuna yazmak:** hesaba ait satır tutabilir, ama uygulama rolü onu doğrudan okur ve yazar; 189 orada korunamazdı.
- **Belgeyi istemciden ya da sunucudan almak:** hatalı bir işleyici şablona başka bir tanım koyabilirdi.
- **Aynı ada kaydedince üstüne yazmak:** yönetici, sahibin şablonunu fark etmeden değiştirirdi.
- **Paketteki asıl rollerle açmak:** proje sahibi istemedi (187).

## Bilinen sınırlar

- Sahip olmayan yönetici, listesinde görmediği bir şablonun adını yazarsa "bu adda şablon var" cevabını alır; adın var olduğunu öğrenir, başka hiçbir şey öğrenmez. 20 sınırı da böyledir.
- Yöneticinin kaydettiği şablondaki roller, yetkileriyle birlikte yeni projeye gelir. Kimseye kendiliğinden verilmez; sahip "Roller"den bakar.
- Kaldırılan şablon ekrandan geri getirilemez. Üstüne yazma olmadığı için her yenileme toplam 100 hakkından birini kullanır; bir yönetici 20 canlı yeri doldurabilir, sahip kaldırarak yer açar.
- Ad değişikliğinin izi yalnız günlüktedir.
- Başka hesabın sahibi, bildiği bir şablon kimliğiyle kendi projesini kaydederse `conflict` alır: o kimliğin kullanıldığını öğrenir, kimin olduğunu ve içeriğini öğrenmez. Kimlik rastgeledir.
- Eski paket sürümüyle kaydedilen şablon eski sürümle açılır (karar 0020).
- Kapatılan hesabın 30 gün sonraki temizliği (karar 0026 §6) ve olağan projenin kalıcı silinmesi (S-5) yazılırken şablondaki kaynak proje adı ve belge de ele alınır.
