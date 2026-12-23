# Qualitek

İnşaat ve endüstriyel projeler için ayarlanabilir kalite yönetim platformu. Proje kuralları `CLAUDE.md` içinde, tasarım dokümanları `docs/` altındadır. Faz 1'in işleri `docs/05-faz1-is-listesi.md` dosyasındadır.

## Gerekenler

- Node.js 24 (sürüm `.nvmrc` içinde) ve pnpm 11 (`corepack enable` ile ya da `npm install -g pnpm@11`).
- Docker (Docker Compose ile). Docker yoksa uygulama yine açılır; sayfa veri tabanını "erişilemiyor" gösterir.
- Python 3 ve `pip install jsonschema` (yalnız `tools/` altındaki doğrulayıcılar için).

## Dört komutla çalıştırma

```
pnpm install
pnpm db:up
pnpm db:migrate
pnpm dev
```

1. `pnpm install`: bağımlılıkları kurar.
2. `pnpm db:up`: `.env` yoksa `.env.example` dosyasından oluşturur ve PostgreSQL 18'i Docker Compose ile başlatır; veri tabanı hazır olana kadar bekler.
3. `pnpm db:migrate`: uygulama rolünü oluşturur ve tabloları kurar (göçler). Tekrar çalıştırmak zararsızdır.
4. `pnpm dev`: API'yi ve web uygulamasını birlikte başlatır. Tarayıcıda <http://localhost:4700> adresini açın: "Uygulama çalışıyor." sayfası API'nin ve veri tabanının durumunu gösterir.

Docker olmadan: ikinci ve üçüncü komutu atlayın. `pnpm dev` de `.env` dosyasını gerekirse oluşturur; sayfa açılır ve veri tabanını "erişilemiyor" gösterir.

Durdurmak için `pnpm dev` penceresinde Ctrl+C; veri tabanını durdurmak için `pnpm db:down` (veri `pgdata` biriminde kalır).

## Ayarlar

Bütün ayarlar depo kökündeki `.env` dosyasından okunur; örnek ve açıklamalar `.env.example` içindedir. `.env` depoya girmez.

| Değişken                                                                      | Varsayılan              | Kim okur        | Ne                                                                                            |
| ----------------------------------------------------------------------------- | ----------------------- | --------------- | --------------------------------------------------------------------------------------------- |
| `WEB_PORT`                                                                    | `4700`                  | Vite            | Web geliştirme sunucusu                                                                       |
| `API_HOST`, `API_PORT`                                                        | `127.0.0.1`, `4710`     | API, Vite       | API sunucusu; Vite `/api` isteklerini buraya yönlendirir                                      |
| `LOG_LEVEL`                                                                   | `info`                  | API             | `debug`, `info`, `warn`, `error`                                                              |
| `APP_DB_HOST`, `APP_DB_PORT`, `APP_DB_NAME`, `APP_DB_USER`, `APP_DB_PASSWORD` | `.env.example` içinde   | API             | Uygulamanın veri tabanı girişi                                                                |
| `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`          | `.env.example` içinde   | Compose, göçler | PostgreSQL sunucusu ve tabloların sahibi yönetici hesap                                       |
| `APP_ORIGIN`                                                                  | `http://localhost:4700` | API             | Sitenin tarayıcıda açıldığı adres; oturum çerezi, `Host` ve istek kaynağı denetimi buna bakar |
| `APP_SECRET`                                                                  | `pnpm env:init` üretir  | API             | Deneme sayacı anahtarı için gizli anahtar (en az 32 karakter)                                 |
| `TRUST_PROXY`                                                                 | `false`                 | API             | `true` ise istemci adresi `X-Forwarded-For` başlığının en sağındaki değerden okunur           |
| `HASH_CONCURRENCY`                                                            | `2`                     | API             | Aynı anda hesaplanan parola özeti sayısı (1–16)                                               |
| `REGISTRATION_ENABLED`                                                        | `true`                  | API             | `false` ise yeni kayıt kapalıdır                                                              |
| `API_MAX_CONNECTIONS`                                                         | `1000`                  | API             | API'nin aynı anda kabul ettiği en çok bağlantı (1–100000); fazlası hemen kapatılır            |
| `PACKAGES_DIR`                                                                | depodaki `packages/`    | API             | Hazır paketlerin klasörü (mutlak yol); içinde `catalog.lock.json` bulunur                     |

Uygulama veri tabanına yönetici hesabın adlarıyla değil, kendi `APP_DB_*` değerleriyle bağlanır. `APP_DB_USER` tabloların sahibi olmayan, satır düzeyi güvenliği aşamayan ve hiçbir satırı silemeyen ayrı bir roldür (`CLAUDE.md`, kural 3 ve 4); `pnpm db:migrate` onu `.env` içindeki ad ve parolayla oluşturur. İş 2'den önce oluşturulmuş bir `.env` dosyasında `APP_DB_USER` yönetici hesabı gösterir; `pnpm db:migrate` bu durumda durur. `APP_DB_USER` ve `APP_DB_PASSWORD` satırlarını `.env.example` dosyasındaki gibi güncelleyin.

API açılırken bu değişkenleri denetler; eksik ya da geçersiz olanı adıyla söyleyip durur.

Siteyi tam olarak `APP_ORIGIN` adresiyle açın (geliştirmede <http://localhost:4700>). API `/api` altındaki her isteğin `Host` başlığını `APP_ORIGIN` ile karşılaştırır (DNS yeniden bağlamaya karşı; karar 0010 §5): başka bir adla açılan sayfa, örneğin <http://127.0.0.1:4700>, ya hiç açılmaz (geliştirme sunucusu yalnız `localhost` adını dinler; `localhost` bu makinede IPv6'ya çözülüyorsa 127.0.0.1 bağlantıyı reddeder) ya da açılır ama API'den 403 `origin_rejected` alır, sağlık bilgisi dahil. Vite geliştirme sunucusu `/api` isteklerini tarayıcının `Host` başlığını değiştirmeden API'ye iletir. API'ye doğrudan istek gönderen bir araç (sağlık denetimi, `curl`) `APP_ORIGIN`'in adını ve kapısını `Host` olarak yazmalıdır: `curl -H 'Host: localhost:4700' http://127.0.0.1:4710/api/health`. Üretimde API'nin önündeki vekil sunucu tarayıcının `Host` başlığını olduğu gibi iletmeli ya da `APP_ORIGIN`'deki genel adı yazmalıdır (nginx: `proxy_set_header Host $host;`). Daha önce oluşturulmuş bir `.env` dosyasında `APP_ORIGIN` eski varsayılanı (`http://127.0.0.1:4700`) gösteriyorsa ya bu satırı `http://localhost:4700` yapın ya da siteyi o adresle açın; `pnpm env:init` var olan satırları değiştirmez.

API'nin sunucusu yavaş istemcileri keser: başlıklar 10 saniyede, bütün istek 30 saniyede gelmezse 408 ile kapatır; boşta bekleyen bağlantıyı 5 saniye sonra kapatır; `API_MAX_CONNECTIONS` sayısının ötesindeki bağlantıları hemen kapatır. Daha önce oluşturulmuş bir `.env` dosyasına yeni anahtarları `pnpm env:init` ekler (`pnpm dev`, `pnpm db:up` ve `pnpm db:migrate` de çağırır); var olan satırlara dokunmaz, `APP_SECRET` için rastgele bir değer üretir.

## Giriş

Kullanıcı e-posta ve parolayla kayıt olur ya da giriş yapar; parola `argon2id` ile özetlenir, karşılaştırma veri tabanında yapılır ve tarayıcıya yalnız `HttpOnly` bir oturum çerezi gider (30 gün, 7 gün kullanılmazsa biter). Uç noktalar `/api/auth/*`, deneme sınırları, çerez ve günlük kuralları karar 0010'dadır (`docs/kararlar/0010-kimlik-ve-oturum.md`).

## Firma hesabı ve proje

Giriş yapmış kişi firma hesabı açar, hesap sahibi o hesapta proje açar (karar 0011, `docs/kararlar/0011-hesap-proje-ve-kapsam.md`). Uç noktaların hepsi oturum ister ve `Cache-Control: no-store` taşır; kimlikleri istemci üretir (UUID, büyük ya da küçük harf kabul edilir, küçük harfle döner).

| Uç nokta                                       | Ne yapar                                                                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `GET /api/projects`                            | Kişinin firma hesapları ve her birinde görebildiği projeler                                                       |
| `POST /api/accounts`                           | Firma hesabı açar (`{ id, name }`); aynı kimlikle ikinci istek saklanan satırı döndürür (200)                     |
| `POST /api/accounts/:accountId/projects`       | Proje açar (`{ id, name, code, timezone }`); yalnız hesap sahibi                                                  |
| `GET /api/projects/:projectId`                 | Projenin özeti, kurulu paketleri, kalan kurulum hakkı ve kişinin erişimi; erişim yoksa kimlik hiç yokmuş gibi 404 |
| `GET /api/packages`                            | Kurulabilecek hazır paketler, gerektirdikleriyle                                                                  |
| `POST /api/projects/:projectId/install`        | Paketleri kurar (`{ id, packages }`); yalnız hesap sahibi; aynı kimlikle ikinci istek 200                         |
| `POST /api/projects/:projectId/install/revert` | Kurulumu geri alır (`{ id, installId }`); yalnız hesap sahibi, projede veri yokken; beşinci kurulum geri alınamaz |
| `GET /api/projects/:projectId/roles`           | Projenin rolleri, verilebilecek yetkiler ve son rol değişikliği; tanımı görebilen kişi                            |
| `POST /api/projects/:projectId/roles/change`   | Rol açar, kopyalar, adlandırır, yetkisini değiştirir ya da kaldırır (`{ id, baseVersionId, change, confirmed }`)  |
| `POST /api/projects/:projectId/roles/revert`   | Son rol değişikliğini geri alır (`{ id, patchId, confirmed }`)                                                    |

Saat dilimi IANA adıdır; tarayıcıların hâlâ bildirdiği eski adlar (`Asia/Calcutta`, `Europe/Kiev` gibi) kabul edilir ve yerine geçen güncel adla saklanıp döner (`@qualitek/db/time-zones`).

Proje içindeki her uç nokta `/api/projects/:projectId/...` biçimindedir ve yalnız `projectRoute` ile kaydedilir (`apps/api/src/projects/project-route.ts`): oturum, adresteki kimlik, adresin öteki değerleri (`params`), gövde doğrulaması, varsa kişinin aynı anda yürüyen istek sınırı (`atOnce`), varsa kapsamdan önceki adım (`beforeScope`), sonra `runInProjectScope` içinde önce kapı, ardından işleyici çalışır; işleyici havuza erişemez. Her rota kimin çağırabileceğini `access` alanında bildirir; bildirimsiz rota derlenmez ve sunucuyu açtırmaz. Kapı (`apps/api/src/projects/access/`) bunu işleyiciden önce sorar; yetkisi olmayanda işleyici hiç çalışmaz (karar 0014 §11). Kayıt rotası (`record`, `records`) işlem tutamacını (`ScopedDb`) ve oturum özetini almaz, yalnız izni ve kayıt işlevlerini alır. Yeni rota `apps/api/src/projects/access/route-table.test.ts` içindeki tabloya elle yazılır, yoksa test düşer. Kapsamdan önceki adım yalnız oturuma göre süzen okumalar, bellekteki sayaçlar ve hesap içindir; isteği yalnız hata cevabıyla bitirebilir ve o zaman kapsam hiç açılmaz. Bunu bir test sınar. İşlem yalnız işleyici başarı cevabı döndürdüğünde onaylanır; hata cevabı da atılan hata da işleyicinin yazdığı her şeyi geri alır (hata cevabı yine istemciye gider, atılan hata 500 olur). Başarı günlüğü işlem onaylandıktan sonra yazılır (cevabın `committed` alanı). Sorgu katmanı Kysely'dir; `@qualitek/db/query` içinde durur (`createKysely`, elle yazılmış tablo tipleri, `runInProjectScope`); tablo tiplerini `db/tests/kysely-types.test.ts` gerçek katalogla karşılaştırır. Kysely'nin `destroy()` çağrısı paylaşılan havuzu kapatacağı için hiçbir yerde çağrılmaz.

Rolleri hesap sahibi ve yönetici rolü taşıyan üye değiştirir (karar 0014 §12, §13; `apps/api/src/projects/roles/`). İstek iki kez gönderilir: `confirmed` boşken cevap yalnız etkiyi söyler (rol ne kazanıyor, ne yitiriyor, kaç kişi ve davet etkileniyor) ve hiçbir şey yazılmaz; aynı istek, etkinin `seen` değeriyle yinelenince uygulanır. Bu arada rolü taşıyanlar değiştiyse 409 `state_changed`, başkası rolleri değiştirdiyse 409 `definition_changed` döner. `seen` yalnız gösterilen istek içindir; istek değişirse yine `state_changed` döner. Yalnız son değişiklik geri alınır; `ownerOnlyUndo` doğruysa bunu soran kişi değil, hesap sahibi yapabilir. Sınırlar: kişi başına saatte 60, aynı anda 3 istek (fazlası 503 `service_busy`), projede 24 saatte 50 değişiklik. İlk rol değişikliğinden sonra paket kurulumu geri alınamaz.

## Hazır paketler ve kurulum

Sunucu `packages/` klasörünü açılışta bir kez okur (karar 0012, `docs/kararlar/0012-paket-kurulumu.md`). Her paketin içeriğinin özeti `packages/catalog.lock.json` içindeki satırla aynı olmalıdır; her paket gerektirdikleriyle birleştirilip doğrulanır. Biri tutmazsa sunucu açılmaz ve paketin adını, sürümünü yazar. `packages/` altındaki her klasör bir paket olmalıdır (ad `a-z`, `0-9` ve `_`; içinde `package.json`); `_` ya da `.` ile başlayanlar sayılmaz.

Bir paketi değiştirdiğinizde `pnpm packages:lock` çalıştırın. Komut özeti yeniden yazar; sürüm ana dalda zaten kilitliyse durur, o zaman `packages/<id>/package.json` içindeki sürümü artırın. `pnpm check:packages` aynı şeyi denetler ve ana dalla karşılaştırır; `origin/main` yoksa düşer, önce `git fetch origin main` çalıştırın. Ana dal sizin dalınızdan ilerideyse "önce ana dalı alın" der: `git merge origin/main`.

Kurulum isteğinin sırası: gövde denetimi; kişi başına saatte 20 istek sınırı (kurma ve geri alma birlikte; aşılırsa 429 ve `Retry-After`); proje görünüyor mu (404), kişi hesap sahibi mi (403); paketlerin birleştirilmiş hali önbellekten (kurulamıyorsa 422 `install_rejected` ve nedenleri); sonra tek veri tabanı işleminde kilit, denetimler, tanım sürümü, yama, işlem satırı ve en son kurana yönetici rolü. Kilit 5 saniyede alınamazsa 503 döner, hiçbir şey yazılmaz.

## Komutlar

| Komut                     | Ne yapar                                                                                                                                                                                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                | API ve web uygulamasını geliştirme kipinde başlatır                                                                                                                                                                                                                  |
| `pnpm db:up`              | Veri tabanını başlatır (Docker Compose)                                                                                                                                                                                                                              |
| `pnpm db:down`            | Veri tabanını durdurur                                                                                                                                                                                                                                               |
| `pnpm test`               | Veri tabanı gerektirmeyen testler: bütün çalışma alanları ve `scripts/` (Vitest)                                                                                                                                                                                     |
| `pnpm db:migrate`         | Uygulama rolünü oluşturur ya da günceller, bekleyen göçleri uygular (`db/migrations/README.md`); `--database <ad>` başka bir veri tabanına uygular                                                                                                                   |
| `pnpm db:limits`          | Bir kişinin firma hesabı ve proje sınırını yönetici bağlantısıyla yazar: `--email biri@example.test --accounts 50 --projects 200`; `--default` olağana (1 ve 10) döndürür (karar 0017 §8)                                                                            |
| `pnpm test:db`            | Veri tabanı testleri: önce `db/tests` (yalıtım, geçmiş, yetkiler, göçler, giriş işlevleri), sonra API'nin `*.db.test.ts` dosyaları (kayıt, giriş, oturum, hesap, proje, kapsam); PostgreSQL çalışıyor olmalı, her test dosyası kendi geçici veri tabanını açıp siler |
| `pnpm test:e2e`           | Tarayıcı testleri (`e2e/`): bilgisayardaki Chrome ile ekran, sunucu ve veri tabanı birlikte denenir; Chrome kurulu ve PostgreSQL çalışıyor olmalı, geçici veri tabanlarını ve sunucuları kendisi açıp kapatır                                                        |
| `pnpm env:init`           | `.env` yoksa oluşturur; varsa `.env.example`'daki eksik anahtarları ekler                                                                                                                                                                                            |
| `pnpm lint`               | ESLint                                                                                                                                                                                                                                                               |
| `pnpm format`             | Prettier ile biçimlendirir; `pnpm format:check` yalnız denetler                                                                                                                                                                                                      |
| `pnpm typecheck`          | TypeScript tip denetimi                                                                                                                                                                                                                                              |
| `pnpm build`              | Bütün çalışma alanlarını derler                                                                                                                                                                                                                                      |
| `pnpm check:py`           | Python araçları: paketleri birleştirir, doğrular, bozma testlerini koşar; `python3` ya da `python` hangisi varsa onu kullanır                                                                                                                                        |
| `pnpm check:definition`   | TypeScript tanım araçları: üretilen tipler güncel mi, örneği birleştirir, doğrular, her paket klasörünü doğrular                                                                                                                                                     |
| `pnpm check:parity`       | Python ve TypeScript aynı girdide aynı sonucu veriyor mu: bütün bozma testleri, 60 rastgele şema bozması, birleştirme çıktısı ve birleştirme hata senaryoları (Python gerekir)                                                                                       |
| `pnpm codegen:definition` | Şema değişince `libs/definition/src/generated/` dosyalarını yeniden üretir                                                                                                                                                                                           |
| `pnpm packages:lock`      | Paketlerin bugünkü sürüm ve özetlerini `packages/catalog.lock.json` dosyasına yazar                                                                                                                                                                                  |
| `pnpm check:packages`     | Kilit dosyası paketlerle ve ana daldaki satırlarla tutuyor mu; `origin/main` gerekir                                                                                                                                                                                 |
| `pnpm check`              | Yukarıdaki denetimlerin hepsi (`pnpm test:e2e` dışında); sürekli tümleştirme bunları ve `pnpm test:e2e` komutunu koşar                                                                                                                                               |

Sürekli tümleştirme `.github/workflows/ci.yml` içindedir: işler yan yana koşar, her test bir kez çalışır, sonucu "All checks" söyler. Yalnız yazı (`docs/`, `*.md`) değişen birleştirme isteğinde yalnız biçim denetlenir; ana dalda hepsi koşar. Ayrıca Compose veri tabanını başlatıp API'nin onu "up" gördüğünü sınar.

API'nin sağlık ucu: `GET /api/health`. Veri tabanına ulaşılamazsa uç yine yanıt verir: `database: "unreachable"`, `status: "degraded"`.

Her API yanıtı aynı zarftadır: `{ success, data, error }`. Başarıda `error` `null`dır; hatada `data` `null`, `error` ise `{ code, details? }` olur. `code` değişmeyen bir anahtardır (örnek: `not_found`); ekran onu Türkçe ya da İngilizce etikete çevirir. `details` alan düzeyindeki ayrıntılar içindir.

Web uygulamasında JSX içine sabit metin yazılamaz; ESLint bunu reddeder. Görünen her metin `apps/web/src/messages.ts` içinde Türkçe ve İngilizce olarak durur.

## Depo düzeni

| Yol                                                       | Ne                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/`                                               | React + Vite tek sayfa uygulaması; görünen metinler `src/messages.ts` içinde Türkçe ve İngilizce                                                                                                                                                                                                                                                                                                                                |
| `apps/api/`                                               | Node + Hono HTTP sunucusu                                                                                                                                                                                                                                                                                                                                                                                                       |
| `libs/definition/`, `libs/engine/`                        | TypeScript kitaplıkları (İş 1'den itibaren dolacak). Paketin `exports` alanı kaynağı (`src/index.ts`) gösterir: geliştirme, test ve tip denetimi kitaplığı derlemeden kullanır; derlenmiş API de Node'un tip ayıklamasıyla aynı kaynağı yükler                                                                                                                                                                                  |
| `db/migrations/`                                          | Sıralı SQL göç dosyaları; çalıştırıcının kuralları ve adlandırma klasörün README'sinde                                                                                                                                                                                                                                                                                                                                          |
| `db/`                                                     | `@qualitek/db`: göç çalıştırıcısının kodu (`src/`) ve veri tabanı testleri (`tests/`, `pnpm test:db`)                                                                                                                                                                                                                                                                                                                           |
| `e2e/`                                                    | `@qualitek/e2e`: gerçek tarayıcıda koşan testler (Playwright, `docs/kararlar/0016-tarayici-testleri.md`)                                                                                                                                                                                                                                                                                                                        |
| `scripts/`                                                | Geliştirme yardımcı betikleri                                                                                                                                                                                                                                                                                                                                                                                                   |
| `docker-compose.yml`                                      | Yerel PostgreSQL 18                                                                                                                                                                                                                                                                                                                                                                                                             |
| `CLAUDE.md`                                               | Claude Code'un her oturumda okuduğu proje kuralları                                                                                                                                                                                                                                                                                                                                                                             |
| `docs/01-mimari.md`                                       | Motor mimarisi ve yol haritası                                                                                                                                                                                                                                                                                                                                                                                                  |
| `docs/02-gereksinim-listesi.md`                           | Boru paketinin gereksinimleri                                                                                                                                                                                                                                                                                                                                                                                                   |
| `docs/03-tanim-semasi.md`                                 | Proje tanımının biçimi                                                                                                                                                                                                                                                                                                                                                                                                          |
| `docs/04-veri-tabani-semasi.md`                           | Tablolar, yalıtım, ilk hız denemesi                                                                                                                                                                                                                                                                                                                                                                                             |
| `docs/05-faz1-is-listesi.md`                              | Faz 1'in sıralı işleri ve kabul ölçütleri                                                                                                                                                                                                                                                                                                                                                                                       |
| `docs/06-paket-yazimi-notlari.md`                         | Boru paketi yazılırken verilen kararlar                                                                                                                                                                                                                                                                                                                                                                                         |
| `docs/07-ekran-taslaklari.md`                             | Ekran taslaklarının bağlantısı ve tasarım dili                                                                                                                                                                                                                                                                                                                                                                                  |
| `docs/kararlar/`                                          | Karar kayıtları                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `docs/bekleme-listesi.md`                                 | İlk sürümde olmayan fikirler                                                                                                                                                                                                                                                                                                                                                                                                    |
| `schema/definition.schema.json`                           | Proje tanımının JSON Schema'sı (geçerli kaynak)                                                                                                                                                                                                                                                                                                                                                                                 |
| `schema/package.schema.json`                              | Paket dosyasının JSON Schema'sı                                                                                                                                                                                                                                                                                                                                                                                                 |
| `packages/core/`, `packages/welding/`, `packages/piping/` | Hazır paketler: başlık ve modül başına bir dosya                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/example.project.json`                           | Örnek proje iskeleti; hangi paketlerin kurulacağını söyler                                                                                                                                                                                                                                                                                                                                                                      |
| `libs/definition/`                                        | Tanım kitaplığı (TypeScript): şema denetimi, çapraz atıf, sahiplik, birleştirme, üretilen tipler, yama uygulayıcı (`applyPatch`). Tarayıcıda da çalışır; dosya okuma `@qualitek/definition/node` içinde. Elle: `node scripts/definition-compose.ts packages/example.project.json`, `node scripts/definition-validate.ts packages/_build/example.definition.json`, `node scripts/definition-validate.ts --package packages/<id>` |
| `tools/`                                                  | Python doğrulayıcı (`validate.py`; sahiplik ve atıf kuralı denetimleri `ownership.py` içinde), bozma testleri, birleştirme aracı (`compose.py`)                                                                                                                                                                                                                                                                                 |
| `bench/`                                                  | 100.000 kayıtlı hız denemesinin betikleri ve ilk sonuçları                                                                                                                                                                                                                                                                                                                                                                      |

## Python doğrulayıcıları

`pnpm check:py` (`scripts/check-py.ts`) önce yorumlayıcıyı seçer: Linux ve macOS'ta `python3`, Windows'ta `python`; bulamazsa ötekini dener. Sonra şunları sırayla çalıştırır:

```
python3 tools/compose.py packages/example.project.json
python3 tools/validate.py packages/_build/example.definition.json
python3 tools/break_tests.py
```

Elle çalıştırırken Windows'ta `python3` yerine `python` yazın. Tek bir paketi doğrulamak için: `python3 tools/validate.py --package packages/<id>`

Python araçları başvuru olarak kalır; `libs/definition` aynı denetimlerin TypeScript karşılığıdır ve `pnpm check:parity` ikisinin aynı sonucu verdiğini sınar. Ayrılmalı görevin kesin denetimi için rol başına üye sayısı iki tarafa da verilebilir: `--role-members uyeler.json` (`{"qc_engineer": 2, ...}`).

## Çalışma biçimi

Faz 1'in işleri `docs/05-faz1-is-listesi.md` içinde sıralıdır. Bir oturumda bir iş yapılır. Sıradaki işi Claude Code'a şöyle verin (iş numarasını değiştirin):

> docs/05-faz1-is-listesi.md içindeki İş 1'i yap. Başlamadan önce CLAUDE.md'yi ve işin "Oku" satırındaki dosyaları oku. Kabul ölçütlerinin her biri için test yaz; bittiğinde nasıl deneyeceğimi anlat.

Her iş bittiğinde kabul ölçütlerini kendiniz deneyin; ancak ondan sonra sıradaki işi verin.

## Kurallar

Depoya gerçek proje verisi (çizim, weld log, kişi ya da firma adı) koyma. Testler uydurma veri kullanır. Çalışma biçimi ve değişmez kurallar `CLAUDE.md` içindedir.
