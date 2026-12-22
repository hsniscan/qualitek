# Qualitek

İnşaat ve endüstriyel projeler için ayarlanabilir kalite yönetim platformu. Müşteri hesap açar, proje oluşturur; her projenin kayıt tabloları, muayene adımları, raporları ve 3D görünümü bir **proje tanımından** okunur. İlk hazır paket boru ve kaynaktır.

Bu dosya, bu depoda çalışan her oturumun uyması gereken kuralları tutar. Ayrıntı `docs/` altındadır; bir işe başlamadan önce ilgili dokümanı oku.

## Değişmez kurallar

1. **Tanım, kod değil.** Bir projeyi diğerinden ayıran her şey (tablolar, alanlar, adımlar, ekranlar, kurallar, roller) proje tanımında veri olarak durur. Motorun kodunda boruya, kaynağa ya da belirli bir müşteriye özel hiçbir şey olmaz. Kodda `weld`, `spool`, `ndt` gibi bir kayıt türü adı geçiyorsa yanlış yerdesin; o bilgi `packages/piping/` altındaki paket dosyalarındadır.
2. **Geçerli kaynak şema dosyasıdır.** `schema/definition.schema.json` ile `docs/03-tanim-semasi.md` çelişirse şema dosyası geçerlidir. Şemayı değiştiren her iş, aynı işte dokümanı ve boru paketini de günceller ve doğrulayıcıdan geçirir.
3. **Her tabloda yalıtım.** Proje verisi taşıyan her tablo `account_id` ve `project_id` sütunu taşır ve satır düzeyi güvenlik kuralı açıktır. Yeni tablo ekleyen iş, yalıtım testine o tabloyu da ekler. Uygulama tablo sahibi olmayan bir veri tabanı kullanıcısıyla bağlanır.
4. **Hiçbir satır fiziksel olarak silinmez.** Silme `deleted_at` doldurur. `record_change` ve `ledger_entry` yalnız ekleme alır; güncelleme ve silme veri tabanı düzeyinde engellenir.
5. **Her yazma bir işleme bağlıdır.** Kayıt değiştiren her yol bir `operation` satırı ve alan başına `record_change` satırı üretir. Toplu düzenleme, içe aktarma ve kural uygulaması tek işlem olarak geri alınabilir.
6. **Yetki tek katmanda.** Rol, firma kapsamı, adım ve alan yetkileri tanımdan okunur ve sunucudaki tek yetki katmanında uygulanır. Ekran yetki kararı vermez, yalnız izin verilmeyeni gizler.
7. **Yapay zekâ yalnız yama üretir.** Yapay zekâ veri tabanına ya da koda dokunmaz; tanım için yama ya da kayıt taslağı önerir. Yama doğrulayıcıdan geçmeden kullanıcıya gösterilmez, kullanıcı onaylamadan uygulanmaz.
8. **Kimlikler istemcide üretilir.** Kayıt kimliği UUID'dir ve istemcide üretilir; bağlantılar insan anahtarına değil bu kimliğe yapılır.
9. **Gerçek proje verisi depoya girmez.** Testler ve örnekler uydurma veri kullanır. Gerçek firma, kişi, hat ya da çizim adı içeren hiçbir dosya işlenmez.
10. **Türetilen değer kaynak değildir.** `derived` sütunu, gösterge özetleri ve 3D önbellek dosyaları her an silinip yeniden üretilebilmelidir.

## Teknoloji

- Dil: TypeScript (ön yüz ve arka uç).
- Ön yüz: React + Vite, tek sayfa uygulaması.
- Arka uç: Node.js (uzun destekli sürüm) + Hono.
- Veri tabanı: PostgreSQL 18; sorgu katmanı Kysely; şema değişiklikleri sıralı göç dosyalarıyla.
- Arka plan işleri: PostgreSQL üzerindeki `job` tablosu; ayrı kuyruk servisi yok.
- Dosyalar: S3 uyumlu depolama (yerelde MinIO ya da dosya sistemi sürücüsü).
- 3D: three.js (Faz 4).
- Çizim okuma: Python ile ayrı işçi servis (Faz 4).
- Paketleme: Docker Compose.

Sürümler kurulum günü yeniden doğrulanır; bir bağımlılık eklemeden önce bakımının sürdüğünü ve lisansının ticari kullanıma izin verdiğini kontrol et. Hazır bir "düşük kodlu tablo motoru" (NocoDB, Baserow, Directus ve benzeri) gömülmez.

## Depo düzeni (hedef)

```
apps/web/            React uygulaması
apps/api/            HTTP sunucusu
libs/definition/     şema, tipler, doğrulayıcı, yama uygulayıcı
libs/engine/         kayıt, iş akışı, kural, gösterge, yetki katmanı
db/migrations/       sıralı SQL göç dosyaları
db/src/, db/tests/   göç çalıştırıcısı ve veri tabanı testleri (@qualitek/db)
schema/              definition.schema.json, package.schema.json (geçerli kaynak)
packages/            hazır paketler: <id>/package.json ve modül başına bir dosya
                     (core/, welding/, piping/); example.project.json proje iskeleti;
                     _build/ üretilen proje tanımı (kaynak değil)
tools/               Python başvuru doğrulayıcısı ve birleştirme aracı (compose.py); libs/definition karşılığıdır
e2e/                 tarayıcı testleri: ekran, sunucu ve veri tabanı birlikte (@qualitek/e2e, Playwright)
bench/               hız denemesi betikleri ve ilk sonuçlar
scripts/             geliştirme yardımcı betikleri (TypeScript, Node ile doğrudan çalışır)
docs/                tasarım dokümanları ve iş listesi
```

## Çalışma biçimi

- **Bir seferde bir iş.** `docs/05-faz1-is-listesi.md` içindeki işleri sırayla al. Bir işin kabul ölçütleri sağlanmadan sonrakine geçme.
- **Önce test.** Her iş kabul ölçütlerini sınayan testlerle biter. Yalıtım, geçmiş ve geri alma testleri hiçbir zaman atlanmaz ya da kapatılmaz.
- **Kapsamı büyütme.** İş listesinde olmayan bir özellik gerekli görünüyorsa kodlama; `docs/bekleme-listesi.md` dosyasına bir satır ekle ve kullanıcıya söyle.
- **Karar kaydı.** Mimariyi etkileyen her seçim `docs/kararlar/` altına kısa bir dosya olarak yazılır: bağlam, karar, gerekçe, vazgeçilen seçenek.
- **Belirsizlikte sor.** Dokümanlar bir noktada sessizse ya da çelişiyorsa tahmin yürütme; soruyu ve iki seçeneği kullanıcıya yaz.
- **Dil.** Kod, tablo ve sütun adları, tanımdaki kimlikler İngilizce ve `snake_case`. Kullanıcının gördüğü her metin Türkçe ve İngilizce etiket olarak tutulur; arayüzde sabit yazılmış metin olmaz.
- **Küçük işlemeler.** Her işleme tek bir amaç taşır ve testleri geçer durumda bırakır.
- **Küçük parçalar.** Büyük bir iş, her biri ayrı denetlenebilen parçalara bölünür (örnek: İş 3 → giriş, hesap ve proje, paket kurulumu). Her parça kendi dalında biter ve ayrı işlenir.
- **Önce tasarım denetimi.** Güvenliği ya da veri bütünlüğünü etkileyen bir parça kodlanmadan önce tasarımı karar kaydı taslağı olarak yazılır ve işi yazmayacak tarafsız bir ajana "ne ters gidebilir" diye denetletilir.
- **Her adımda tarafsız denetim.** Yazılan her parça, onu yazmamış ayrı bir ajana denetletilir; denetçi kodu okumakla yetinmez, bozmayı dener ve testleri bilerek bozulmuş kodla sınar. Bulgular bir sonraki parçaya geçmeden düzeltilir ve düzeltme yeniden denetlenir.
- **Denetimin sıklığı.** Yetki, güvenlik ve veri bütünlüğü işlerinde yukarıdaki sıra eksiksiz sürer. Riski az işte (ekran, metin, test, doküman) çalışırken yalnız ilgili testler koşar; tam test takımı ve tarafsız denetim parça bitince bir kez yapılır, bulgular kapatılınca ikinci denetim açılmaz (proje sahibinin 22 Aralık 2026 kararı).
- **Sade anlatım.** Proje sahibi yazılımcı değildir, işin alan uzmanıdır. Ona yazılan her özet günlük dille yazılır: ne yapıldı, ne işe yarar, ondan ne gerekiyor. Terim gerekiyorsa açıklanır (`docs/sozluk.md`). Ekran ve iş akışı davranışlarında "sahada böyle mi olur" diye ona sorulur.
- **Deneme senaryosu.** Kullanıcının görebileceği bir şey getiren her parça, onun tarayıcıda adım adım izleyebileceği bir senaryoyla biter.
- **Açık kararlar tek yerde.** Kullanıcıdan beklenen her karar `docs/acik-kararlar.md` dosyasına sade dille, seçenekleri ve öneriyle yazılır; karar verilince oradan çıkarılıp karar kaydına işlenir.
- **Hız hedefleri.** Ekran getiren her parça, `docs/kararlar/0009-hiz-hedefleri.md` içindeki sürelerle ölçülür.

## Hazır dosyalar

- `schema/definition.schema.json`: proje tanımının JSON Schema'sı.
- `schema/package.schema.json`: paket dosyasının (`package` başlığı, `extend_record_types`, `extend_roles`) JSON Schema'sı.
- `packages/core/`, `packages/welding/`, `packages/piping/`: hazır paketler. Her klasörde `package.json` başlığı ve modül başına bir JSON dosyası; geçerli kaynak bunlardır. Paket, modül ve proje tanımı ilişkisi `docs/kararlar/0002-modul-ve-paket-modeli.md` içindedir.
- `packages/example.project.json`: proje iskeleti (ad, diller, nötr taraflar, 3D zemin yer tutucusu, kurulacak paketler).
- `tools/compose.py`: iskeleti ve paketleri tek proje tanımında birleştirir; çıktı `packages/_build/example.definition.json` kaynak değildir, her an yeniden üretilir (TypeScript karşılığı `scripts/definition-compose.ts`, çıktısı bayt bayt aynıdır). Çalıştırma: `python3 tools/compose.py packages/example.project.json`
- `tools/validate.py`: şema, çapraz atıf, sahiplik, atıf kuralı, paket bağımlılığı ve kimlik çakışması doğrulayıcısı. Çalıştırma: birleştirilmiş tanım için `python3 tools/validate.py packages/_build/example.definition.json`, tek paket için `python3 tools/validate.py --package packages/<id>`
- `tools/ownership.py`: `validate.py`'nin kullandığı sahiplik ve atıf kuralı denetimleri.
- `tools/parts.py`, `tools/id_checks.py`: birleştirme aracı ile doğrulayıcının ortak kullandığı parça dolaşımı ve yinelenen kimlik denetimi.
- `tools/break_tests.py`: doğrulayıcının yakalaması gereken bozuk tanımlar; her biri yakalanmalıdır.
- `tools/value_types.py`, `tools/role_access.py`: İş 1'de kapanan üç sınırın denetimleri (koşul değerlerinin tipi, rolün modüle ve kayda erişimi, ayrılmalı görevde ikinci kişi; kesin denetim için `--role-members`).
- `tools/party_access.py`, `tools/role_fields.py`, `tools/visibility.py`, `tools/visibility_checks.py`: yetki katmanının tanım kuralları (İş 4-1a, `docs/kararlar/0014-yetki-katmani.md`): kaydın hangi firmaya açıldığı (`party_access`), rolün gizli, görünür ve salt okunur alanları, gizliliğin hesaplanan alanlara bulaşması. TypeScript karşılıkları `libs/definition/src/validator/`. Her rolün kapsamı tanımlı mı denetimi (`role_scope_undefined`) hazır paketler yenilenene kadar yalnız istenince çalışır: `validate.py --role-scopes`. Sınama durumları `tools/fixtures/` içindedir, iki dil aynı dosyaları okur.
- `tools/parity_cases.py`: bozma testlerini ve şema bozmalarını dosyaya yazar, Python sonucunu kaydeder; `pnpm check:parity` bunu kullanır.
- `libs/definition/`: tanım kitaplığı (TypeScript; şema, çapraz atıf, sahiplik, birleştirme, üretilen tipler, yama uygulayıcı `applyPatch`; yama biçimi `docs/kararlar/0006-tanim-yamasi-bicimi.md` içinde). Bozma testlerinin TypeScript karşılığı `src/testing/break-cases.ts`. Denetimler: `pnpm check:definition` (birleştirir ve doğrular), `pnpm check:parity` (Python ile aynı sonuç), `pnpm codegen:definition` (şema değişince tipleri yeniden üretir).
- Üç Python denetiminin hepsi: `pnpm check:py` (`python3` ya da `python` hangisi varsa onu seçer; Windows'ta elle çalıştırırken `python3` yerine `python` yazılır).
- `libs/engine/src/access/`: yetki hesabı (İş 4-2a, `docs/kararlar/0014-yetki-katmani.md` §1 ile §5), saf TypeScript; veri tabanı ve HTTP bilmez. `compileAccess` tanım sürümü başına bir kez, `effectiveAccess` istek başına çalışır; `createProjector` yanıttan gizli alanı bütünüyle çıkarır, `queryPath` süzülebilen ve sıralanabilen yolu söyler, `checkCreate`, `checkUpdate`, `checkRecordAction` yazmayı denetler. Kayıt okuyan ve yazan her işlev `RecordGrant` ister; onu yalnız bu katman üretir. Alan listesi kuralları burada yinelenmez: `libs/definition/src/validator/access-model.ts` doğrulayıcının kurallarını verir. Hazır on bir rolün elle yazılmış beklenen tablosu `libs/engine/tests/ready-roles.test.ts` içindedir: paketin rolleri değişince elle güncellenir. "Rol taraf ister mi" ölçütünün iki dildeki ortak örnekleri `tools/fixtures/role_needs_party.json` dosyasındadır.
- `db/migrations/`: sıralı SQL göçleri (İş 2: platform, tanım, kayıt, iş akışı, geçmiş grupları). Çalıştırıcı `scripts/db-migrate.ts` (kodu `db/src/`, paket `@qualitek/db`): `pnpm db:migrate`; uygulama rolünü (`APP_DB_USER`) ve yetki grubunu `qualitek_app_access` oluşturur, `schema_migration` tablosunda sağlama toplamı tutar, değişmiş bir göçte durur. Kurallar `db/migrations/README.md`, kararlar `docs/kararlar/0008-veri-tabani-ve-yalitim-secimleri.md`. Yeni proje tablosu `select qualitek_project_isolation('<tablo>');` çağırır.
- Giriş (İş 3a, `docs/kararlar/0010-kimlik-ve-oturum.md`): `db/migrations/0007_auth.sql` altı `SECURITY DEFINER` işlevle kayıt, giriş ve oturumu açar; uygulama rolünün `app_user`, `app_session`, `auth_throttle` üzerinde yetkisi yoktur. Yeni her işlev `set search_path = ''` ile ve şemalı adlarla yazılır, `db/tests/helpers/exposure.ts` içindeki izin listesine gerekçesiyle eklenir. Sunucu tarafı `apps/api/src/auth/`, istek denetimleri `apps/api/src/guards.ts`, ekranlar `apps/web/src/auth/`. Site yalnız `APP_ORIGIN` adresinden açılır (geliştirmede `http://localhost:4700`). `.env` içine yeni anahtarlar `pnpm env:init` ile eklenir.
- Hesap, proje ve kapsam (İş 3b, `docs/kararlar/0011-hesap-proje-ve-kapsam.md`): `db/migrations/0008_accounts_projects.sql` beş işlevle firma hesabı ve proje açmayı, listelemeyi ve proje erişimini verir (kişi başına 3 firma hesabı ve hesap başına 10 proje sınırı `0010_account_project_caps.sql` içindedir); işlevler oturum özetini alır, kullanıcı kimliğini parametre almaz. Proje içinde çalışan her uç nokta `/api/projects/:projectId/...` altındadır ve yalnız `projectRoute` yardımcısıyla kaydedilir (`apps/api/src/projects/project-route.ts`); kapsamlı SQL çalıştırmanın tek yolu `runInProjectScope` işlevidir (`db/src/scope.ts`, `@qualitek/db/query`). İşleyici başarı cevabı dönerse işlem onaylanır; hata cevabı ya da fırlatılan hata her şeyi geri alır. Kayıt yazan rota kapsamı `projectLock: 'share'` ile açar: proje satırı kilitlenir, kişinin üyeliği ve geçerli tanım (`scope.locked`) kilitten sonra okunur; kişi, davet ve kurulum rotaları bu kilidi istemez (kilitlenirler; tablo karar 0011 §4'te). Hesap ya da proje satırını kilitleyebilen yeni `app_*` işlevi `db/tests/helpers/lock-paths.ts` dosyasına yolunu ekler, yoksa test düşer. Sorgu katmanı Kysely'dir; tablo tipleri `db/src/kysely.ts` içinde elle yazılır ve bir test katalogla karşılaştırır. Ekranda müşteri hesabına her zaman "Firma hesabı" denir.
- Paket kurulumu (İş 3c, `docs/kararlar/0012-paket-kurulumu.md`): sunucu `packages/` klasörünü açılışta bir kez okur, her paketin özetini `packages/catalog.lock.json` ile karşılaştırır, her paketi gerektirdikleriyle birleştirip doğrular; biri düşerse açılmaz (klasör `PACKAGES_DIR` ile değişir). Bir paketin içeriği değişince `pnpm packages:lock` çalıştırılır; ana dalda kilitli bir sürüm değişemez, paketin sürümü artırılır; `pnpm check:packages` bunu denetler (`origin/main` gerekir). Katalog, önbellek ve istek sınırı `apps/api/src/packages/`, uç noktalar (`GET /api/packages`, `POST /api/projects/:projectId/install` ve `.../install/revert`) ve SQL `apps/api/src/projects/install/` altındadır. Projenin geçerli tanımını (`project.current_definition_id`) uygulama rolü güncelleyemez; onu yalnız `app_install_set_definition` işlevi yazar (`0018_current_definition.sql`, karar 0014 §14), tanımı değiştirecek her yeni yol kendi dar işleviyle gelir. Yeni bir proje tablosu ekleyen iş, tabloyu `INSTALL_TABLE_CLASSES` sabitine ve `db/tests/helpers/install-classes.ts` listesine sınıfıyla ekler; yoksa test düşer.
- Hesap üyeliği (İş 3d-1, `docs/kararlar/0013-davet-ve-uyelik.md` §8, §9): `db/migrations/0011_account_membership.sql` ve sahip ekleme, kaldırma `0012_account_owners.sql`. Üyelik satır silinmeden biter (`account_member.active`); pasif satır hiçbir işlevde üyelik sayılmaz. Oturum özeti alan her yeni `app_*` işlevi `db/tests/membership-inactive.test.ts` içindeki tabloya bir satır ister, yoksa test düşer. Son etkin sahibi tetikleyici korur (`QK014`); testte bir sahibi çıkaran önce ikinci bir sahip ekler (`addSecondOwner`). `project_member` satırını etkinleştiren her işlev `activated_at` sütununu da yazar.
- Proje kişileri ve taraflar (İş 3d-2a, `docs/kararlar/0013-davet-ve-uyelik.md` §3, §4, §9): `db/migrations/0013_invitation_tables.sql` ve `0014_people_rights_parties.sql`. Taraflar `party` tablosundadır, tanımda değil. `party`, `invitation` ve `project_member` satırlarını yalnız işlevler yazar; uygulama rolü okur. Bu satırları değiştiren her yeni işlev `app_people_lock` ile başlar (davet kabulü ve firma hesabından çıkarma hariç: çağıranın projede düzeyi yoktur ya da hesap kilidi daha güçlüdür; ikisi satırları aynı sırayla kendisi kilitler), yetki ve rol sorularını 0014'teki yardımcılara sorar (ölçüt yeniden yazılmaz; bir rolün taraf isteyip istemediğini `0017_owner_party.sql` içindeki `app_role_needs_party` söyler, tarafı boş üyede böyle bir rol yetki vermez) ve `app_people_log` ile bir `membership` işlem satırı bırakır. `party` tablosuna yabancı anahtar ekleyen göç `app_party_update` işlevini de günceller. Testlerde davet ve taraf satırını yönetici hesap ekler (`db/tests/helpers/people.ts`, `seed.ts`).
- Davet ve kişiler (İş 3d, `docs/kararlar/0013-davet-ve-uyelik.md` §2, §5 ile §7, §9, §12): veri tabanı `db/migrations/0011` ile `0016` arasıdır; üye ve firma hesabı işlevleri `0015_people_members.sql`, davet işlevleri `0016_people_invitations.sql` içindedir. Sunucu `apps/api/src/people/`: proje içindeki uçlar `project-routes.ts` (hepsi `projectRoute` ile), firma hesabınınkiler `account-routes.ts`, davetlininkiler (`/api/invitations/preview` ve `/accept`) `invitation-routes.ts`. Her işlevin sonuçları ve HTTP karşılıkları `outcomes.ts` içindeki tek tablodadır; yeni bir sonuç oraya yazılmadan derlenmez, listede olmayan sonuç 500 verir. İşlevlerin sütunları `views.ts` şemalarıyla okunur. Davet anahtarı yalnız bağlantıdadır (`invite-key.ts`): veri tabanına özeti (`h1`), tabloya özetin özeti gider; anahtar, özetler, bağlantı ve adres günlüğe yazılmaz (`privacy.db.test.ts`). Önizleme ve kabul kapsam dışında, tek deyimle çalışır, yoksa `invite_miss` sayacı ret cevabıyla geri alınırdı. Ekranlar `apps/web/src/people/` (proje ve firma hesabı kişileri) ve `apps/web/src/invite/` (`/invite` sayfası). Sunucu testleri cevapları web'in kendi istemcisiyle okur (`apps/api/src/test-support/web-page.ts`); kişili proje kuran yardımcılar `test-support/people-db.ts` içindedir.
- Onay satırı (İş 4-8, `docs/kararlar/0014-yetki-katmani.md` §16): `db/migrations/0019_step_decisions.sql`, yalnız veri tabanı; yazan yol Faz 2'dedir. Adım, onay isteyen durum (`step` = durumun kimliği) ve taraf noktası onaylanırken kişinin rolleri ve tarafı aynı deyimde yazılır, satır sonra donar. Aynı kişi bir kaydı iki ayrı taraf adına onaylayamaz (`QK015`, tetikleyici); reddedilmiş ya da geri alınmış denemenin noktası onaylanamaz (`QK016`). Onay ve taraf adına verilen her karar (ret ve geri alma dahil) yalnız `READ COMMITTED` işlemde yazılır (`QK012`); onay, doğurduğu `state_history` geçişiyle aynı işlemde yazılır. Birden çok kaydı onaylayan yol önce kayıt satırlarını kimlik sırasıyla kilitler. Testlerde karar taşıyan satır `db/tests/helpers/steps.ts` ile yazılır.
- Rol değişikliği, veri tabanı (İş 4-5b, `docs/kararlar/0014-yetki-katmani.md` §12 ile §14): `db/migrations/0020_role_changes.sql`. Geçerli tanımı rol değişikliğinde yalnız `app_definition_activate` yazar; işleyici aynı işlemde önce `app_definition_lock`, sonra sürüm, yama ve işlem satırı, en son onu çağırır. Kaldırılan rolü iki sürümün farkından bulur; etkin üyeyi hedef role taşır, pasif üyeden rolü çıkarır, kapanmamış daveti geri çeker. `app_role_removal` aynı sonucu ve engeli önceden söyler (yazmaz). Yönetici rolü ölçütü `app_role_is_admin`, rolleri değiştirebilen kişi `app_definition_editor`; kişi düzeyiyle (`app_people_level`) aynı değildir. Testlerde rol değişikliği `db/tests/helpers/role-change.ts` ile yazılır; kurulum, sahibine paketteki **bütün** yönetici rollerini verir.
- `docs/acik-kararlar.md`: proje sahibinden beklenen kararlar ve verilen kararların özeti. `docs/sozluk.md`: terimlerin sade açıklaması ve İngilizce karşılıkları.
- `db/tests/`: gerçek PostgreSQL'de veri tabanı testleri, `pnpm test:db` (çalışan bir veri tabanı gerekir; her çalıştırma kendi geçici veri tabanını açıp siler). Yalıtım testi tabloları katalogdan okur; muafiyet listesi `db/tests/helpers/catalog.ts`, her proje tablosunun satır üreticisi `db/tests/helpers/seed.ts` içindedir.
- `e2e/`: tarayıcı testleri (`docs/kararlar/0016-tarayici-testleri.md`), `pnpm test:e2e`; bilgisayardaki Chrome ve çalışan bir veri tabanı gerekir, `pnpm check` içinde değildir, sürekli tümleştirmede ayrı iştir. Her test dosyası `installationName` ile kendi kurulumunu (geçici veri tabanı, derlenmiş API ve web, boş kapılar) açar; güvenlik kuralları gerçektir, bu yüzden bir dosya en çok 10 kişi kaydeder. Öğe rolü ve Türkçe adıyla bulunur; sabit bekleme ve yeniden deneme yok. Beklenen her ret (4xx) `expectRefusal` ile tam adıyla söylenir; söylenmeyen de, söylenip gelmeyen de testi düşürür. Parola ve davet anahtarı `Secret` içinde taşınır. Koşunun yazdığı her şey `e2e/dist/` altındadır.
- `bench/`: 100.000 kayıtlı hız denemesi; sonuçlar `docs/04-veri-tabani-semasi.md` içinde.

## Bitti sayılma ölçütü

Bir iş şu dördü sağlandığında biter: kabul ölçütlerinin her biri için geçen bir test var; bütün test takımı geçiyor; ilgili doküman güncel; kullanıcıya nasıl deneyeceği iki üç satırla anlatıldı.
