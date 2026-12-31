# 0012: Paket kurulumu ve geri alınması

Durum: onaylandı (21 Aralık 2026), uygulandı (22 Aralık 2026). İş 3'ün üçüncü parçası (3c) bu tasarımla yazıldı. İki tarafsız denetimin bulguları işlendi; değişenler sondaki "Birinci denetimden sonra değişenler" ve "İkinci denetimden sonra değişenler" tablolarındadır. Üç iş kararını proje sahibi 21 Aralık 2026'da önerilen seçenekle (A) onayladı (aşağıda).

Not (karar 0033 §4, göç 0043): proje firma şablonuyla da başlayabilir. Tabanı boş yamanın sonucu `package_install` ya da `template` kaynaklı sürümdür; kurulum hakkı, geri alma ve `canRevert` ikisinde aynıdır. `impact` şablonda `packages` yerine `template` taşır.

## Bağlam

3b'de açılan proje tanımsızdır (`project.current_definition_id` boş) ve listede "Kurulum bekliyor" görünür (karar 0011 §2). 3c, hazır paketlerin projeye kurulmasını, kurulumun tek adımda geri alınmasını ve kurulumu yapan kişiye paketin yönetici rolünün verilmesini getirir. Kabul ölçütleri (`docs/05-faz1-is-listesi.md`, İş 3):

1. `core`, `welding` ve `piping` ile açılan projenin tanımı doğrulayıcıdan geçer ve `project.packages` üç paketi sürümüyle listeler.
2. Paket kurulumu tek yama olarak yazılır ve tek adımda geri alınır.
3. Gerektirdiği paket seçilmeden istenen paket (örneğin `core` olmadan `piping`) reddedilir ve nedeni söylenir.
4. Projede zaten bulunan bir kimliği taşıyan paket kurulmaz ve çakışan kimlik söylenir.

Bugün depoda olanlar (doğrulandı):

- `libs/definition`: `composeProject(skeleton, sources)` gereksinimi (`package.requirement_missing`, `package.major_mismatch`, `package.dependency_cycle`) ve kimlik çakışmasını (`package.id_collision`, `package.extension_field_exists`) `ComposeError` ile bildirir; `validateDefinition`; `applyPatch(base, patch)` (karar 0006) yalnız sonucu doğrular, tabanı doğrulamaz. Hata biçimi `{ kind, where, code, message }`; ileti yalnız İngilizcedir ve Python ile birebir aynıdır.
- `composeProject` aynı paketin iki kez istenmesini sessizce kabul eder (bunu yalnız `checkSkeleton` yakalar) ve sonucu istekteki paket sırasına bağlıdır (`compose.ts` satır 110 ve 587): birbirine bağlı olmayan paketlerde parça sırası ve çakışmadaki "önce kuran" paket sıraya göre değişir.
- `finish()` (`compose.ts` satır 554) boş `project.groupings` ve `project.lists` anahtarlarını atar; yalnız `core` ile birleştirilen tanımın `project` nesnesinde bu iki anahtar yoktur.
- Doğrulayıcı `project.name` için yalnız şemayı uygular (metin, en az 1 karakter); çapraz denetimlerde adı kullanmaz (`validator/project.ts`).
- Deneme (geliştirme makinesi, sıcak çalışma): üç paketin birleştirilmesi yaklaşık 80 ms, doğrulama yaklaşık 110 ms, kurulum yamasının `applyPatch` ile uygulanıp doğrulanması yaklaşık 180 ms; hepsi eşzamanlı (senkron) koddur ve Node'un ana iş parçacığında çalışır. Tanım `writeJson` ile 309 KB, yama 329 işlem ve yaklaşık 175 KB. Boş tanım (paketsiz, rolsüz) doğrulayıcıdan geçmez.
- 3a'daki parola özeti sınırı (`apps/api/src/auth/password.ts`) `node:crypto` içindeki `argon2`'yi kullanır; o iş ana iş parçacığının dışında yürür. Kurulum hesabı için aynı kalıp yeterli değildir (§3).
- Veri tabanı: `definition_patch.base_version_id` boş olamaz; `status` uygulandı ya da geri alındı ise `result_version_id` dolu olmalıdır (`0002_definition_tables.sql`). `record_change.record_id` boş olamaz (`0006`). Uygulama rolü kapsam içinde `definition_version`, `definition_patch`, `operation` tablolarına ekleyebilir ve `project` tablosunun `current_definition_id` dahil sütunlarını güncelleyebilir (bu kayıt yazıldığındaki hal; `current_definition_id` 0018'den beri kapalıdır, §6 "Değişiklik (4-5a)"); `project_member` üzerinde ekleme ve `role_keys` güncellemesi yoktur (`0008`).
- `projectRoute` (`apps/api/src/projects/project-route.ts`): `beforeScope` bugün yalnız `{ tokenHash }` alır, hata cevabıyla kısa devre yapamaz.
- Kilitler: `app_project_create` ikinci geçişte **hesap** satırını `for no key update` ile kilitler (`0008` satır 302 ile 305); hesabın durumu `account`, rolü `account_member` tablosundadır. Uygulama rolünün `account` üzerinde hiçbir yetkisi yoktur; bu yüzden hesap satırını yalnız bir `SECURITY DEFINER` işlev kilitleyebilir.
- Dizinler: proje kimliğiyle başlayan dizin `record` (`project_id, type, updated_at`), `party`, `sequence_counter`, `record_key_history`, `definition_version`, `project_member` tablolarında var; `operation`, `definition_patch`, `invitation` tablolarında yok (`0001` ile `0006`). `record_link`, `record_row`, `record_key_history`, `step_instance`, `state_history`, `record_change` bir `record` satırına, `step_point` bir `step_instance` satırına aynı projede bileşik yabancı anahtarla bağlıdır.
- Sürekli tümleştirme (`.github/workflows/ci.yml`): `actions/checkout` derinlik vermediği için yalnız son işlemeyi çeker, `origin/main` yoktur; adımlar tek tek sayılır, `pnpm check` çağrılmaz.
- API testleri uygulamayı `apps/api/src/test-support/` içindeki yardımcılarla `createApp(...)` üzerinden kurar.
- Paketlerde yönetici rolü: `core` paketinde yalnız `project_manager` rolü `definition: "edit"`, `manage_users: true` ve `party_scope: "all"` taşır. `manage_users` şemada isteğe bağlı ve "PROPOSED" işaretlidir (`schema/definition.schema.json`). Rol kimliği motor kodunda yazılamaz (kural 1).

## Karar

### 1. Paketler nereden gelir

- **Kaynak depodaki `packages/` klasörüdür.** Sunucu açılırken klasördeki her alt klasörü (`_` ya da `.` ile başlayanlar dışında, örneğin `_build`) `readPackageSource` ve `loadPackage` ile bir kez okur ve bellekte değişmez bir **katalog** tutar: kimlik, sürüm, tür, etiket, `requires`, dosyaların metni ve içeriğin özeti. Klasörün adı `^[a-z][a-z0-9_]{0,63}$` desenine uymalı ve içinde `package.json` bulunmalıdır; uymayan klasör ve kilit dosyasında olup klasörü olmayan paket atlanmaz, sunucu açılmaz ve `check:packages` düşer.
- **Katalog sırası:** bağımlılık sırası (gerektirilen önce), eşitlikte kimliğin kod noktası sırası. Sunucunun her yerinde paket listeleri bu sırayla dizilir. Sırayı kitaplıktaki `catalogOrder(paketler)` hesaplar: her adımda, katalogdaki gereksinimleri yerleşmiş en küçük kimlik seçilir. Katalogda olmayan gereksinim ve bağımlılık döngüsü burada hata vermez; ikisini de birleştirme bildirir.
- **Özet ve kilit dosyası (bu parçada yapılır).** Özet, `sha256(writeJson(loadPackage(...).content))` değeridir. Satır sonundan ve biçimden (boşluk, girinti) bağımsızdır; nesne anahtarlarının, bölümlerin ve parçaların sırasına duyarlıdır, çünkü birleştirilen tanımın baytları da o sıraya bağlıdır. Bir parçayı başka bir modül dosyasına taşımak, birleşmiş sıra aynı kalıyorsa özeti değiştirmez; `1` ile `1.0` ayrı özet verir. Bu yüzden ana dalda kilitli bir sürümde yalnız sıranın değişmesi de yeni sürüm ister (aşağıda). Depoya işlenen `packages/catalog.lock.json` her paket için yayımlanmış her sürümün özetini tutar: `{ "core": { "1.0.0": "<sha256>" }, ... }`.
  - `pnpm packages:lock` (`scripts/packages-lock.ts`) dosyayı üretir. Ana daldaki kilit dosyasında (`origin/main`) bulunan `sürüm → özet` satırlarını değiştirmez: içerik değişmiş ama sürüm aynıysa durur ve "sürümü artırın" der. Yalnız bu dalda eklenmiş, ana dalda olmayan satırları serbestçe yeniden yazar; böylece dalda geliştirilen 1.0.1 her düzeltmede yeni sürüm istemez. `origin/main` okunamazsa hiçbir var olan satırı yeniden yazmaz ve nedenini söyler.
  - `pnpm check:packages` (`scripts/check-packages.ts`) iki şeyi sınar: her paketin bugünkü `(sürüm, özet)` çifti kilit dosyasında vardır; ana daldaki kilit dosyasının her satırı bu dalda aynen durur. Ana dal okunurken iki durum ayrılır: `origin/main` başvurusu yoksa ya da git hata verirse denetim **düşer** (iletisi `git fetch origin main` der); başvuru var ama dosya o başvuruda yoksa (kilit dosyasının ilk eklendiği dal) ikinci denetim atlanır. Satır bu dalda başka bir özetle duruyorsa ileti "sürümü artırın", bu dalda hiç yoksa "önce ana dalı alın" der (dal açıldıktan sonra ana dal ilerlemiştir). Yayımlanmadan adı değişen ya da silinen paketin satırını `pnpm packages:lock` siler; yayımlanmış satır silinmez. Böylece aynı sürüm numarasıyla değişmiş içerik birleştirilemez.
  - Sürekli tümleştirmede ayrı bir adım: birleştirme isteğinde önce `git fetch --no-tags --depth=1 origin main`, sonra `pnpm run check:packages`. Komut `pnpm check` zincirine de eklenir (yerelde `origin/main` yoksa düşer ve ne yapılacağını söyler). Ana dala `push` olayında `git fetch` çalışmaz, `origin/main` gönderilen işlemenin kendisine ayarlanır: ana dal kendisiyle karşılaştırılır ve ikinci denetim etkisizdir (o anki ana dal getirilseydi, art arda iki birleştirmede ilk çalıştırma daha sonraki satırlar yüzünden düşerdi); asıl güvence birleştirme isteğindeki çalıştırmadır.
  - Betiğin testi (geçici bir git deposuyla): ana dalda kilitli bir sürümün içeriği aynı sürümle değiştirilir, `check:packages` düşer; başvuru yokken düşer; dosya yokken atlar.
  - Sunucu açılışta her paketin özetini kilit dosyasıyla karşılaştırır; uyuşmazsa ya da satır yoksa açılmaz, ileti paketin kimliğini ve sürümünü söyler.
- **Katalog bir bağımlılıktır.** Katalog ve önbellek `createApp`'e bağımlılık olarak verilir (`main.ts` açılışta kurar). API birim testleri küçük, sahte bir katalog verir; gerçek katalogla birleştirme ve doğrulama yalnız onu gerektiren testlerde, test dosyası başına bir kez yapılır.
- **Katalog araması** `Map` üzerinden yapılır (düz nesne değil); `constructor`, `__proto__` gibi kimlikler bilinmeyen kimlik olarak 400 alır.
- **Açılış denetimi:** her paket, gerektirdikleriyle birlikte birleştirilip doğrulanır (örneğin `core` tek başına; `welding` ile `core`); biri düşerse sunucu açılmaz. Bu denetim önbelleği de doldurur (§3).
- Klasör `PACKAGES_DIR` ortam değişkeniyle değiştirilebilir; yoksa depo kökündeki `packages/` (`import.meta.url`'den çözülür; `src/` ve `dist/` aynı derinliktedir). İleride bir Docker imajı yapılırken `packages/` klasörü imaja kopyalanmalıdır.
- **Kullanıcı girdisi yalnız paket kimlikleridir.** İstek sırasında dosya yolu kurulmaz, dosya okunmaz; kimlik yalnız bellekteki katalogda aranır.
- Kurulumda her paketin sürümü tanımın `project.packages` bölümüne (şemanın izin verdiği `version`, `kind`, `label`, `requires`), özeti yama satırının `impact.packages` listesine (`{ id, version, sha256 }`, katalog sırasıyla) yazılır.
- Veri tabanındaki `package` tablosu müşteri paketleri gelene kadar kullanılmaz; `docs/04`'e bu not düşülür.

### 2. Kurulum, proje açmadan ayrı bir istektir

`POST /api/projects/:projectId/install`, `projectRoute` ile kaydedilir. Proje açma (`POST /api/accounts/:accountId/projects`) değişmez. Ekran iki isteği art arda gönderir.

Gerekçe: proje açma kapsamın dışında bir `SECURITY DEFINER` işlevle, kurulum ise satır kuralının arkasında, kapsam içinde çalışır; ikisi tek veri tabanı işleminde birleşemez (`runInProjectScope` kendi işlemini açar). 3b'de açılmış tanımsız projeler de aynı uç noktayla kurulur. Kurulum düşerse proje "Kurulum bekliyor" olarak kalır ve proje sayfasından yeniden denenir.

### 3. Kurulum akışı

İstek: `{ "id": "<uuid>", "packages": ["core", "welding", "piping"] }`. `id` kurulumun kimliğidir, istemci üretir (form başına bir kez) ve `definition_patch.id` olur.

**Sunucu iskeleti (tek tanım).** Sunucu her kurulumu şu iskeletle birleştirir: `{ "project": { "name": "-", "languages": ["tr", "en"], "parties": [] }, "packages": <katalog sırasıyla kimlikler> }`. `"-"` yer tutucu addır; gerçek ad istek başına konur (aşağıda). `scene` yoktur; `schema_version` yazılmaz, birleştirme 1 koyar. Bu kayıtta "sunucunun iskeleti" her yerde budur; eşlik denetimi (§11) yalnız adı sabit uydurma bir adla değiştirir.

**Ana iş parçacığı ve önbellek.** Birleştirme ve doğrulama eşzamanlıdır; her istekte yapılsaydı sunucu her kurulumda 200 ile 300 ms başka hiçbir isteğe cevap veremezdi. Bu yüzden:

- **Birleştirme önbelleği** (`libs/definition` dışında, API'de; kitaplıkta yalnız saf işlevler: `catalogOrder`, `canonicalPackageSet`, `installPatch`, `adminRoleKeys`, `deepFreeze`). Anahtar: katalog sırasına dizilmiş kimliklerin `,` ile birleşimi. Katalog açılışta sabitlendiği için sonuç belirlenimlidir. Üç bölme vardır:
  - **Sabit bölme:** açılış denetiminin (§1) koyduğu kümeler (her paketin gerektirdikleriyle oluşan küme). Hiç çıkarılmaz.
  - **Başarı bölmesi:** isteklerle eklenen başarılı kümeler. Değer `{ definition, patch, adminRoles, sizeBytes }`: ad yerine sabit yer tutucu `"-"` ile birleştirilmiş, `applyPatch(EMPTY_INSTALL_BASE, patch)` ile bir kez doğrulanmış, sonucun birleştirilmiş tanımla değer olarak aynı olduğu bir kez sınanmış ve derin dondurulmuş. Tavan girdi sayısı değil toplam `sizeBytes` (tanımın `writeJson` boyu) üzerinden konur: en çok **8 MiB** (bugün yaklaşık 25 küme); aşılınca en az kullanılan (LRU) çıkar.
  - **Ret bölmesi:** `{ problems }` (§7) ya da `{ internal: true }` (yamanın tanımı tam üretmediği, yani sunucu hatası; her istekte yeniden hesaplanmasın diye saklanır ve 500 döner). Tanım taşımaz; en çok **256** girdi, LRU.
  - `installPatch` işlemlerin değerlerini tanımla paylaşır (aynı dondurulmuş alt nesneler, kopya değil); bellekte bir küme kabaca bir tanım kadar yer tutar. Bir birim testi paylaşımı sınar (`ops[i].value === definition.modules[...]` gibi). Dondurulmuş nesneler değiştirilmediği için paylaşım güvenlidir (`applyOps` girdisini değiştirmez).
- **İstek başına iş:** önbellekteki değer derin dondurulmuş olduğu için sığ kopya yeter: tanım `{ ...def, project: { ...def.project, name } }`; yama, yolu tam olarak `/project/name` olan tek işlemin (yolla bulunur, sırayla değil; tam bir tane olmalı, yoksa 500) değeri `name` yapılmış sığ kopyası. Doğrulayıcı adı yalnız şemayla denetlediği ve veri tabanındaki proje adı her zaman 1 ile 120 karakter arasında olduğu (`project_name_check`) için ad değişikliği doğrulama sonucunu değiştiremez; bunu bir birim testi uç adlarla (1 karakter, 120 karakter, ASCII dışı) sınar. `sizeBytes` yer tutucu adla ölçülür; gerçek ad en çok 480 bayt ekler (120 karakter × 4 bayt), 2 MiB sınırında önemsizdir. Kayan sayı işaretleri yalnız `writeJson` çıktısını etkiler; veri tabanına `JSON.stringify` ile gider ve eşlik testi `writeJson` ile karşılaştırır. Ad, kapsam içinde kilit altında okunan değerdir; bu yüzden ad için ayrı bir "proje değişti" durumu yoktur.
- **Eşzamanlılık sınırı yoktur.** İlk taslaktaki "1 çalışan, 4 bekleyen, 503" düzeneği kaldırıldı: önbellekten sonra istek başına iş milisaniye düzeyindedir; önbellekte olmayan bir küme eşzamanlı kodla tek seferde hesaplanır (aynı anda iki hesap iç içe geçemez) ve hemen önbelleğe girer. Sınır, ana iş parçacığını korumaz; hız sınırı (aşağıda) ve önbellek korur.
- **Hız sınırları:**
  - Kişi başına: kurulum ve geri alma istekleri birlikte, kayan bir saatte en çok **20**. Sayaç API sürecinin belleğindedir (kişi kimliği → istek zamanları; en çok 10.000 kişi tutulur, süresi geçen girdiler atılır). Tavan doluysa ve süresi geçmiş girdi yoksa son isteği en eski olan kişinin girdisi atılır: sınır hafifçe gevşer, kimse kilitlenmez. Aşılırsa 429 `rate_limited` ve `Retry-After` başlığı; 429 görünürlük denetiminden önce döner, projenin var olup olmadığını söylemez. Gerekçe: olağan kullanım bir proje için bir kurulumdur; 20, firma hesabı başına 10 projenin hepsini bir saatte kurup birkaçını düzeltmeye yeter. Önbellekten sonra bu sınırın asıl işi, önbellekte olmayan kümelerin hesaplanmasını ve kur ve geri al döngüsünün yazma hızını yavaşlatmaktır; döngünün toplamını proje tavanı bağlar. Yeni tablo gerekmez: korunan şey sürecin işlemcisidir (giriş sayaçları 0010'da kalıcı olmak zorunda olduğu için veri tabanındadır; burada değil). Sınır sunucu yeniden açılınca sıfırlanır ve birden çok sunucu kopyasında kopya başınadır (Bilinen sınırlar).
  - Proje başına: bir projede en çok **5** kurulum yaması (tabanı boş, `applied` satır; geri alınmış kurulumlar da sayılır) yazılabilir. Sayım kapsam içinde, kilit altında var olan `definition_patch` satırlarından yapılır; yeni tablo yoktur. Gerekçe: her kurulum silinemeyen yaklaşık 0,5 MB yazar (kural 4); 5 kurulum proje başına yaklaşık 2,5 MB'ta, firma hesabı başına (10 proje) yaklaşık 25 MB'ta durur. **Son hakkın kuralı** (proje sahibinin onayladığı 3. iş kararı, A seçeneği): beşinci kurulum geri alınamaz; geri alma 409 `revert_limit_reached` alır ve `canRevert` yanlıştır. Böylece proje hiçbir zaman "kurulamaz ve boş" durumda kalmaz ve firma hesabının proje hakkı boşa gitmez. Ekran kalan kurulum hakkını gösterir. Bu kuralla altıncı kurulum isteği olağan yoldan oluşamaz; C.5'teki 409 `install_limit_reached` yalnız son güvencedir.

**A. Gövde denetimi (veri tabanına gitmeden, `projectRoute`'un `validate` adımı).** `id` UUID; `packages` boş olmayan dizi, en çok katalog boyu kadar öğe, her öğe katalogda bulunan bir kimlik, yineleme yok. Hata: 400 `validation_failed`, alan `packages`, kural `required`, `invalid`, `duplicate` ya da `unknown`. Geçen liste katalog sırasına dizilir (`canonicalPackageSet`); bundan sonra her şey bu sırayı kullanır, istemcinin gönderdiği sıra hiçbir sonucu etkilemez.

**B. Kapsamdan önce (`beforeScope`, işlem yok; yeni imza §3a).**

1. Kişi başına hız sınırı.
2. `store.myProjects(tokenHash)`: proje görünmüyorsa 404.
3. `store.myAccounts(tokenHash)`: projenin hesabında `isAccountOwner(role)` yanlışsa 403 `forbidden`. Bu denetim yalnız gereksiz işi önlemek içindir; yetkinin kararı kapsam içindedir (§6).
4. Proje zaten tanımlıysa (`myProjects` `has_definition` döndürür) hiçbir **hesap** yapılmaz: kümenin değeri önbellekte varsa alınır (bellekten okuma, ucuz), yoksa alınmaz; `beforeScope` `{ installed: true, entry: <değer ya da yok> }` ile kapsama geçer. Kapsam önce aynı kimlikle tekrar mı diye bakar (C.3), değilse 409 `already_installed` döner (C.4). Böylece kurulu projeye gelen istek hiç birleştirme hesabı çalıştırmaz ve çift tıklama yine 200 alır. `has_definition` işlem dışında okunduğu için kapsam içinde durum değişmiş olabilir (öbür sekmede geri alma): proje kapsamda kurulu değilse ve elde değer de yoksa 409 `state_changed` döner, ekran "yeniden deneyin" der; değer varsa kurulum olağan biçimde sürer.
5. Değilse önbellekten (gerekirse doldurarak) kümenin sonucu alınır. Ret ise 422 `install_rejected` (§7) ve kapsam açılmaz. Yönetici rolü listesi boşsa ret sorunu `no_admin_role`; tanım `writeJson` ile 2 MiB'ı aşarsa `definition_too_large`; bunlar önbellek doldurulurken hesaplanır.

**§3a. `beforeScope`'un yeni imzası.** `projectRoute` içinde, bütün proje rotalarını etkileyen tek değişiklik:

```ts
export type BeforeScope<I, B> = (ctx: {
  readonly tokenHash: Buffer
  readonly userId: string
  readonly projectId: string
  readonly input: I
}) => Promise<
  | { readonly ok: true; readonly value: B }
  | { readonly ok: false; readonly reply: ProjectReply & { readonly ok: false } }
>
```

- `ok: false` dönerse `projectRoute` cevabı olduğu gibi gönderir ve `runScope` hiç çağrılmaz. Hata atarsa 500, yine kapsam açılmaz.
- Kural (dosya yorumunda ve karar 0011 §4'e not olarak): `beforeScope` yalnız oturuma göre süzen depo çağrıları, bellekteki sayaçlar ve bellekteki verilerle saf hesap yapar; hiçbir şey yazmaz ve proje kapsamında SQL çalıştırmaz.
- `GET /api/projects/:projectId`'nin bugünkü `beforeScope`'u yeni imzaya taşınır (`{ ok: true, value: accounts }`); davranışı değişmez.
- Testler: kısa devrede `runScope`'un çağrılmadığı (sahte çalıştırıcıyla), `ctx`'nin doğru proje kimliğini ve doğrulanmış gövdeyi taşıdığı, `beforeScope` atınca 500 dönüp kapsam açılmadığı; kayıtlı rota testi değişmeden geçer.
- Bu değişiklik 3c-3'ün ilk adımıdır ve ayrı denetlenir (Parçalar).

**C. Kapsam içinde (yazma işlemi, tek veri tabanı işlemi; ağır hesap yok).**

1. `isAccountOwner(scope.accountRole)` yanlışsa 403 `forbidden` (§6). 4-4a'dan beri bunu işleyici değil, ondan önce kapı sorar (`access: { kind: 'account_owner' }`, karar 0014 §11); geri almada da öyledir.
2. Kilitler `app_project_install_lock(tokenHash, projectId)` ile alınır (§6): önce hesap satırı `for share`, sonra proje satırı `for no key update` (kilit sırası kuralı, §6). İşlev projenin adını, durumunu ve `current_definition_id` değerini kilit altında döndürür; sonucu §6'daki tabloya göre HTTP cevabına döner. Proje etkin değilse (`archived`) 409 `project_archived`.
3. **Tekrar mı?** Bu projede `definition_patch.id = id` olan satır varsa: kuran aynı kişiyse, satır bir kurulumsa (`base_version_id` boş, `status = 'applied'`) ve `impact.packages` kimlikleri istenen kümeyle (katalog sırasıyla) aynıysa: kurulum hâlâ geçerli tanımsa 200 ve bugünkü durum (`replayed`), geri alınmışsa 409 `install_reverted`. Öteki her durumda 409 `conflict`. Kimlik başka bir projede kullanılmışsa ekleme birincil anahtarda düşer; bu da 409 `conflict` olarak döner (`on conflict do nothing`, ardından okuma).
4. `current_definition_id` doluysa 409 `already_installed`. Boşsa ve `beforeScope`'tan değer gelmediyse (B.4'teki yarış) 409 `state_changed`.
5. Projedeki kurulum yaması sayısı 5 ise 409 `install_limit_reached` (son güvence; §3 "Son hakkın kuralı").
6. Tanım ve yama: önbellekteki değerin sığ kopyası, ad kilitli satırdaki ad (§3, "İstek başına iş").
7. `definition_version` eklenir: `version_no` = projedeki en büyük numara + 1 (ilk kurulumda 1; geri alıp yeniden kurunca artmaya devam eder), `schema_version` = tanımdaki değerin metni (`"1"`), `document` = tanım, `parent_id` boş, `source = 'package_install'`, `created_by` = kişi.
8. `definition_patch` kararıyla birlikte eklenir: `id` = istekteki kimlik, `base_version_id` boş (§5), `result_version_id` = yeni sürüm, `patch` = yama, `reason` boş, `status = 'applied'`, `impact` = önbellekteki etki özeti, `packages` (§1) ve `rolesGranted` (önbellekteki yönetici rolleri), `decided_by` = kişi, `decided_at` = `now()` (işlemin zamanı).
9. `operation` eklenir: `kind = 'definition_change'`, `actor_id` = kişi, `record_count = 0`, `source_ref = 'definition_patch:<id>'`, `summary` boş. `record_change` yazılmaz (§5).
10. `app_install_set_definition(tokenHash, projectId, id)` çağrılır (0018, §6 "Değişiklik (4-5a)"): `project.current_definition_id` = yeni sürüm. Sonuç `activated` değilse her şey geri alınır.
11. `app_project_install_roles(tokenHash, projectId, id)` çağrılır (§6). Sonuç `granted` değilse ya da dönen rol listesi `impact.rolesGranted` ile aynı değilse işleyici §6 tablosundaki hata cevabını döner ve her şey geri alınır.
12. 201: `{ install: { id, createdAt, packages: [{ id, version }] }, project: <GET /api/projects/:projectId cevabındaki proje> }`.

Hepsi tek işlemdir: işleyici başarı cevabı dönmezse ya da hata atarsa sürüm, yama, işlem satırı, proje güncellemesi ve rol ataması birlikte geri alınır (karar 0011 §4).

### 4. Kurulum yaması

- `EMPTY_INSTALL_BASE`, `libs/definition` içinde sabit, dondurulmuş bir tanımdır: `{ schema_version: 1, project: { name: "", languages: [], parties: [], packages: {}, settings: {} }, modules: {}, option_lists: {}, record_types: {}, workflows: {}, rules: [], metrics: {}, views: {}, imports: {}, templates: {}, scene: { sources: [], layers: [] }, roles: {}, schedules: [], data_sources: [] }`. Şemada isteğe bağlı olan `groupings` ve `lists` tabanda yoktur; tanımda varsa `add` ile gelir. Taban doğrulayıcıdan geçmez; yalnız taban olarak kullanılır.
- `installPatch(tanım)` genel bir fark üreticisidir; paket ya da kayıt türü adı bilmez. Kural: hedefte olup tabanda olmayan anahtar `add` (bütün değeriyle); ikisi de nesneyse içine inilir; tabandaki dizi boşsa hedef dizinin her öğesi sırayla `add .../-`; öteki farklar `replace`; tabanda olup hedefte olmayan anahtar `remove`. Yol parçaları JSON Pointer kaçışıyla yazılır. Kurulum yamasında `remove` beklenmez; birim testi üç kümenin hiçbirinde `remove` olmadığını sınar. Üç pakette sonuç: `replace /project/name`, iki `add /project/languages/-` ve parça başına `add` (`/modules/ncr`, `/rules/-` gibi).
- **İki istisna** (sonuç bayt bayt aynı kalsın diye; ikisi de karar 0006'daki `replace` işlemini kullanır): (1) iki nesnenin içine inmek hedeften farklı bir anahtar sırası verecekse (`add` yeni anahtarı hep sona koyar; aynı anahtarların başka sırada olması da böyledir) nesne bütün olarak `replace` edilir. (2) Boş tabandaki diziye öğeler tek tek eklenemiyorsa (o ana kadarki öğelerin hepsi kimlikliyken kimliksiz ya da yinelenen kimlikli bir öğe gelirse) dizi bütün olarak `replace` edilir. Bugünkü üç pakette ikisi de oluşmaz.
- **Kök ön koşulu:** kök `replace` edilemez. Bu yüzden tanımın kök anahtarlarından tabanda bulunanlar başta ve tabandaki sırayla, ötekiler sonda olmalıdır; değilse `installPatch` yanlış yama üretmek yerine `RangeError` atar. `composeProject` kökü hep bu sırayla yazar. Önbellek doldurulurken bu hata, yamanın tanımı üretmediği durum gibi sunucu hatasıdır (§3, `{ internal: true }`).
- Saklanan yama kendi başına okunur ve yeniden oynatılabilir: `applyPatch(EMPTY_INSTALL_BASE, saklanan_yama)` saklanan sürümü verir. Bunu bir test sınar.
- Karar 0006'nın biçimi değişmez; yeni işlem türü yoktur.

### 5. "Tek yama" ve geri alma

**Kurulum tek yamadır:** bir `definition_patch` satırı (kurulum yaması), bir `definition_version` satırı ve bir `operation` satırı. İlk kurulumda önceki sürüm yoktur; bu yüzden kurulum yamasının tabanı boştur (`base_version_id` boş, taban `EMPTY_INSTALL_BASE`).

**Kural 5 ile bağ.** Kural 5'in başlığı "her yazma bir işleme bağlıdır" der; bu, `operation` satırıyla sağlanır. Gövdesi alan başına `record_change`'i "kayıt değiştiren her yol" için ister; kurulum hiçbir kaydı değiştirmez ve `record_change.record_id` boş olamaz. Tanım değişikliğinin alan düzeyindeki izi yamanın kendisidir; `operation.source_ref` yamayı gösterir. `CLAUDE.md` değişmez.

**Geri alma** `POST /api/projects/:projectId/install/revert`, istek `{ "id": "<uuid>", "installId": "<uuid>" }` (`id` geri almanın kimliği, istemci üretir). `beforeScope`: kişi başına hız sınırı, görünürlük (404) ve sahiplik (403) ön denetimi; hesap yok. Kapsam içinde, tek işlemde:

1. Yalnız hesap sahibi (403 `forbidden`); kilitler kurulumdaki gibi `app_project_install_lock` ile (hesap, sonra proje); proje etkin olmalı (409 `project_archived`).
2. **Tekrar mı?** Bu projede aynı `id` ile herhangi bir `definition_patch` satırı varsa: aynı kişinin geri alma satırıysa ve `reverts_patch_id` = `installId` ise 200 (`replayed`); öteki her durumda (kurulum satırı, başka bir yama, başka kişi, başka `installId`) 409 `conflict`. Kimlik başka projede kullanılmışsa ekleme `on conflict do nothing` ile düşer ve 409 `conflict` döner.
3. `installId` bu projede bir kurulum yaması değilse 404 `not_found` (proje yok cevabıyla aynı kod; bilinçli: ekran ikisini ayırmaz, ikisinde de proje sayfasını yeniler). Zaten geri alınmışsa 409 `already_reverted`. Sonuç sürümü projenin geçerli tanımı değilse 409 `install_not_current`. Projedeki kurulum sayısı 5 ise 409 `revert_limit_reached` (§3 "Son hakkın kuralı").
4. **Veri denetimi** (409 `install_in_use`). Her proje tablosu üç sınıftan birindedir; dördüncüsü `personal` (0029, karar 0021 §2) kişinin kendi ekran düzenidir, proje verisi sayılmaz ve sorgulanmaz. Sınıflar API'de tek bir sabitte (`INSTALL_TABLE_CLASSES`) durur; denetim sorguları bu sabitten üretilir, ayrıca elle yazılmaz; bir test sabiti katalogla karşılaştırır (Testler):
   - **Geri almayı engelleyen kök tablolar:** bu projede tek satır bile varsa (silinmiş olanlar dahil) geri alma reddedilir. Bugün: `record`, `party`, `invitation`, `sequence_counter`. Sorgu: `exists (select 1 from <tablo> where project_id = $1)`.
   - **Üst satıra bağlı tablolar:** satırı, aynı projedeki bir üst satır olmadan var olamaz (boş olamayan sütunlu bileşik yabancı anahtar, `(sütun, project_id)` → `üst (id, project_id)`). Sabitte üst tablosuyla yazılır: `record_link`, `record_row`, `record_key_history`, `step_instance`, `state_history`, `record_change` → `record`; `step_point` → `step_instance`. Üstü boşsa kendisi de boştur; bu yüzden sorgulanmaz. Üst zinciri bir kök tabloda biter.
   - **Kurulumun yazdığı tablolar:** yalnız kurulum ve geri almanın yazdığı satırlar varken geri alma geçer. Sabitte her biri bir koşulla yazılır: `definition_version`'da `source <> 'package_install'` olan satır; `definition_patch`'te tabanı boş `applied` kurulum satırları ile sonucu boş `reverted` geri alma satırları dışındaki her satır (örneğin önerilmiş bir yama) ve kendisini gösteren tam bir `operation` satırı olmayan her satır; `operation`'da `source_ref` değeri bu projedeki bir kurulum ya da geri alma yamasını göstermeyen her satır (kural 5 sayesinde kurulum dışındaki her yazma bir işlem bırakır) engeller. `project_member`: firma hesabının sahibi olmayan etkin bir üye engeller; bu denetimi `app_project_uninstall_roles` yapar (kapsam içindeki işleyici `account_member` okumaz, karar 0011 §4). Hesap sahiplerinin üyelik satırları engellemez: bir sahip projeyi açıp başka bir sahip kursa da geri alma çalışır.
   - **Değişiklik (3d-2a, karar 0013 §11):** `operation` koşulu `kind = 'membership'` olan satırları engel saymaz. Taraf, davet ve sahip olmayan etkin üye geri almayı zaten kendi tablolarıyla engeller; üyelik işlem satırı tek başına engelleseydi, yalnız sahiplerin olduğu boş bir projede bir sahibin firma hesabından çıkarılması geri almayı kalıcı olarak kapatırdı. Yanında başka bir işlem satırı varsa geri alma yine reddedilir.
   - **Sorgu sırası ve dizinler:** sorgular ucuzdan pahalıya ve ilk engelde durarak çalışır: `record`, `party`, `invitation`, `sequence_counter`, `definition_version`, `definition_patch`, `operation`. Kayıt varsa ilk sorguda durulur; kayıt yoksa projede `operation` ve `definition_patch` satırı yalnız birkaç tanedir. Proje kimliğiyle başlayan dizin olmayan üç tablo için 0009 dizin ekler: `invitation (project_id)`, `definition_patch (project_id)`, `operation (project_id)`; böylece hiçbir sorgu başka projelerin satırlarını taramaz.
   - **Yazan yolların kuralı** (karar 0011 §4'e yazıldı): projeye bağlı bir tabloya yazan her yol önce proje satırını `for share` ile kilitler ve `current_definition_id`'yi kilit altında okur; tanım boşsa yazmaz. Doğrulama ve `definition_version_id`, kilit altında okunan sürümle yapılır; istek başka bir sürümle hazırlandıysa yeniden doğrulanır ya da reddedilir. (Yalnız "boş mu" sorusu yetmez: istek bir sürümle hazırlanırken geri alma ve yeni bir kurulum araya girerse tanım yine doludur, ama başka bir sürümdür.) Bu denetim yalnız onaylanmış satırları görür; kural olmadan, açık bir işlemdeki kayıt geri almadan sonra onaylanıp tanımsız projede kalırdı. `for share`, kilit işlevinin `for no key update` kilidiyle çakışır: yazar önce geldiyse geri alma onu bekler ve kaydı görür; geri alma önce geldiyse yazar onu bekler ve tanımı boş görür. Kurulum ve geri almanın kendisi daha güçlü kilidi tuttuğu için kuraldan ayrıktır.
5. Rolü olan üyelikler sayılır (`rolesCleared`, madde 6).
6. Geri alma satırı kararıyla birlikte eklenir: `id` = istekteki kimlik, `base_version_id` = kurulumun sonuç sürümü, `result_version_id` boş, `patch = { "ops": [] }`, `status = 'reverted'`, `reverts_patch_id` = `installId`, `impact = { "rolesCleared": <sayı> }`, `decided_by`, `decided_at = now()`. Satır işlevden önce eklenir, çünkü işlev ona bağlanır (§6) ve satır eklendiği anda kararıyla donar. Bu yüzden `rolesCleared` önceden sayılır: işleyici kapsam içinde bu projenin `role_keys` değeri boş olmayan bütün üyelik satırlarını, etkin ve pasif olanlar birlikte, sayar (uygulama rolü `project_member` okuyabilir); işlev aynı koşulla (etkin ve pasif, boş olmayan) boşalttığı satırları sayar; sayılar farklıysa her şey geri alınır.
7. `operation` eklenir: `kind = 'revert'`, `reverts_operation_id` = kurulumun işlem satırı (`source_ref` ile bulunur; tam bir satır bulunmalıdır; madde 4 bunu önceden denetler ve `canRevert` de aynı ölçütü kullanır, buradaki 500 son güvencedir), `source_ref = 'definition_patch:<id>'`.
8. `app_install_set_definition(tokenHash, projectId, id)` çağrılır (0018, §6 "Değişiklik (4-5a)"): `project.current_definition_id` boşaltılır; `emptied` dışında sonuç her şeyi geri alır. Ardından `app_project_uninstall_roles(tokenHash, projectId, id)` çağrılır (geçerli tanım boşken çalışır); `cleared` dışında sonuç her şeyi geri alır ve §6 tablosundaki cevaba döner.
9. 201 (`replayed` ise 200): `{ project: <projenin bugünkü durumu> }`. 201'de `setupPending` doğrudur; tekrarda, arada yeniden kurulum yapıldıysa yanlış olabilir.

Geri alma neyi geri alır: geçerli tanımı (proje yeniden "Kurulum bekliyor" olur) ve rol atamalarını. Neyi almaz: saklanan sürüm ve kurulum yaması yerinde kalır (kural 4; kurulum yaması `applied` olarak kalır, karar 0008 §5); üyelik satırı silinmez, yalnız rolleri boşalır. Geri alınan projeye yeniden kurulum yapılabilir (proje başına 5 kurulum sınırına kadar; beşinci kurulum geri alınamaz); yeni sürüm numarası artar.

**Neden eski sürüme dönülmüyor.** `docs/04` geri almayı "eski sürümü yeni sürüm olarak yazmak" diye tanımlar. İlk kurulumun eski sürümü yoktur ve boş tanım doğrulayıcıdan geçmez; bu yüzden ilk kurulumun geri alınması sürüm yazmaz, geçerli tanımı boşaltır. Bu tek istisnadır ve veri tabanı onu yalnız bu duruma daraltır (aşağıda); sonraki tanım değişikliklerinin geri alınması `docs/04`'teki gibi yeni sürüm yazar.

**Veri tabanı değişikliği (yeni göç `0009_package_install.sql`):**

- `definition_patch.base_version_id` boş olabilir.
- Yeni kısıt: `check (base_version_id is not null or (status = 'applied' and reverts_patch_id is null))`. Tabanı boş satır yalnız uygulanmış bir kurulum olabilir.
- `definition_patch_result_status` kaldırılıp yerine: `check (case status when 'applied' then result_version_id is not null when 'reverted' then true else result_version_id is null end)`.
- **Daraltan tetikleyici** `definition_patch_install_rules` (`BEFORE INSERT`, satır başına, `ENABLE ALWAYS`; işlevi `SECURITY DEFINER` değil, `set search_path = ''`, şemalı adlar, `PUBLIC` kapalı, uygulama çalıştıramaz). Kural ihlalinde yeni kod **`QK013`** ile hata verir (`db/migrations/README.md`'ye yazılır; `QK004` ile `QK009` boş bırakılmış olarak kalır):
  - Satırın tabanı boşsa: sonuç sürümü aynı projede, `source = 'package_install'` ve `parent_id` boş olmalı.
  - Satır `reverted` ve sonucu boşsa: `reverts_patch_id`'nin gösterdiği yama aynı projede, tabanı boş ve `status = 'applied'` olmalı; `new.base_version_id` o yamanın sonuç sürümü olmalı; `new.patch` tam olarak `{"ops":[]}` olmalı.
  - İki biçimde de (tabanı boş kurulum, sonucu boş geri alma) `new.decided_at = now()` olmalı. `decided_at` uygulamanın yazdığı bir değerdir; bu şart olmasaydı bir işlem, bekleyen başka bir işlemin başlangıç zamanını yazıp onun yaması gibi görünen bir satır onaylayabilirdi (3c-2 denetiminde denendi) ve rol işlevlerinin "aynı işlemde yazılmış" bağı aşılırdı. Şart, zamanın seçilmesini engeller; iki işlemin rastlantıyla aynı `now()` değerini almasını engellemez (aynı mikrosaniyede başlayan ya da tek iletide gönderilen iki işlem). Bu kimseye yetki kazandırmaz: işlevler yalnız hesabın sahibi olan ve yamaya kendisi karar vermiş kişi için çalışır.
  - Satır `reverted` ve sonucu doluysa: değişmeyen eski kural (yeni sürüm yazan geri alma).
  - Tetikleyici okumayı ekleyen rolün yetkisiyle yapar ve satır kuralına güvenmez: her okumada `project_id = new.project_id` açıkça yazılır (ileride bir `SECURITY DEFINER` işlev sahip olarak eklerse satır kuralı devre dışı kalır). PostgreSQL tetikleyiciyi çalıştırırken `EXECUTE` yetkisine bakmaz; işlev uygulamaya açılmaz ve izin listesine girmez.
  - İşlev gövdelerinde, yorumlar dahil, dinamik SQL sözcüğü (`execute`) geçmez; `db/tests/helpers/exposure.ts` bu sözcüğü dinamik SQL sayar. Bu kural iki rol işlevi ve kilit işlevi için de geçerlidir.
  - Tabanı boş satır ve sonucu boş geri alma satırı yalnız eklemeyle oluşabilir: uygulama `patch`, `base_version_id`, `reverts_patch_id` sütunlarını güncelleyemez (`0002` satır 72 ile 73), karar verilmiş satır donar. Bunu bir test sınar (güncelleme yoluyla bu satırlar oluşturulamaz); sütun yetkileri ileride gevşerse test düşer.
- **Dizinler:** `invitation (project_id)`, `definition_patch (project_id)`, `operation (project_id)` (§5 madde 4).
- Böylece sonucu boş bir geri alma satırı yalnız bir kurulumun geri alınması olabilir; İş 4'teki rol değişikliği gibi bir yamanın geri alınması sürüm yazmadan kaydedilemez.

Karar 0008 §5'teki kısıtlar bu ölçüde gevşer; kayıt ve `docs/04` aynı işte güncellenir.

### 6. Yetki ve yönetici rolü

- **Kim kurar ve geri alır:** yalnız projenin firma hesabının sahibi. İş 4'teki yetki katmanı gelene kadar kural tek bir yüklemdir: `isAccountOwner(role: AccountRole | null): boolean` (`apps/api/src/projects/` altında). `beforeScope` onu `myAccounts`'un rolüyle yalnız gereksiz işi önlemek için, kapsam içindeki işleyici `scope.accountRole` ile karar için çağırır; bir test iki yolun aynı rolde aynı kararı verdiğini sınar. Veri tabanı işlevleri aynı kuralı kendileri ayrıca uygular. İlk tasarım, İş 4'te bu yüklemin yerine tanımdaki yetkiyi (`definition: "edit"`) koyuyordu; karar 0014 §14 bundan vazgeçti: kurulumdan önce rol yoktur, kurma ve geri alma hesap sahibinde kalır.
- **Yönetici rolü ölçütü:** tanımda `definition = "edit"`, `manage_users = true` ve `party_scope = "all"` taşıyan roller. `party_scope` koşulu, kurana taraf (`party_id`) verilmediği içindir: taraf kapsamlı bir yönetici rolü tarafsız bir kişide belirsiz kalırdı. `manage_users` şemada "PROPOSED" işaretli bir alandır; ölçüt İş 4'e bağlıdır ve İş 4 bu alanı değiştirirse `adminRoleKeys` ve `app_project_install_roles` birlikte değişir.
- **SQL karşılığı:** `manage_users` yalnız JSON `true` değeriyle sağlanır; `"true"` metni ya da `1` yönetici rolü saymaz. SQL'de koşul `role->'manage_users' = 'true'::jsonb` yazılır; `role->>'manage_users' = 'true'` kullanılmaz, çünkü `"true"` metnini de kabul eder ve `adminRoleKeys`'ten ayrışır.
- **Sıra:** rol kimlikleri her iki tarafta aynı sırayla dizilir: SQL'de `order by key collate "C"` (bayt sırası), TypeScript'te varsayılan `sort()` (UTF-16 birim sırası). Rol kimlikleri şemada ASCII olduğu (`^[a-z][a-z0-9_]*$`) için iki sıra aynıdır. Yanlış sıralamayı yakalayan çift iki tarafta farklıdır, bu yüzden testler ikisini de kullanır: Node'un yerel sıralaması (`localeCompare`) yalnız `a1` ile `a_b` çiftinde, veri tabanının varsayılan harmanlaması (`en_US.utf8`) yalnız `qa_lead` ile `qaa` çiftinde doğru sıradan ayrılır (3c-2'de denendi). Doğru sıra: `a1`, `a_b` ve `qa_lead`, `qaa`.
- **Üç yeni `SECURITY DEFINER` işlev** (uygulama rolü `account` satırını kilitleyemez ve `project_member.role_keys` güncelleyemez; ikincisi görünürlük ve yetkinin girdisidir, karar 0011 §1). Üçü de 0008'in kurallarıyla yazılır: `set search_path = ''`, her ad şemalı, dinamik SQL yok, `PUBLIC` kapalı, yalnız `qualitek_app_access` çalıştırır, `db/tests/helpers/exposure.ts` izin listesine gerekçesiyle eklenir, oturum özetini alır, kullanıcı ya da rol kimliği parametresi almaz, geçersiz argüman `QK010`, `READ COMMITTED` dışında `QK012`.
- **İki geçişli denetim ve kilit sırası.** Üç işlevde de kişi ve hesap denetimi 0008'in düzeniyle yapılır (`app_project_create`, 0008 satır 299 ile 322). Birinci geçiş kilitsizdir: oturum geçersizse `not_authenticated`; proje yoksa, hesabı etkin değilse ya da kişi hesabın üyesi değilse `not_found`; üye ama sahip değilse `forbidden`; bu durumlarda hiçbir satır kilitlenmez. (Yetki kilit beklenirken değişirse ret ikinci geçişte verilir; o kişi iki kilidi işlemi geri alınana kadar tutar.) İkinci geçiş önce **hesap** satırını `for share`, sonra **proje** satırını `for no key update` ile kilitler ve aynı denetimi kilit altında yineler. Hesap satırının `for share` kilidi, 0008'deki `for no key update` ile çakışır; hesabın durumunu ya da bir üyenin hesap rolünü değiştiren yollar o satırı `for no key update` ile kilitlediği sürece, sahiplik ya da durum denetimle yazma arasında değişemez. Aynı işlemde aynı kilidi yeniden almak etkisizdir; bu yüzden rol işlevleri, kilit işlevinden sonra çağrıldıklarında yeni bir şey beklemez.
- **Kilit sırası kuralı** (karar 0011 §4'e yazılır; sonraki işler uyar): hem hesap hem proje satırını kilitleyen her yol **önce hesap, sonra proje** satırını kilitler. Hesabın durumunu ya da bir `account_member` satırının rolünü ya da etkinliğini değiştiren her yol önce hesap satırını `for no key update` ile kilitler (0008'deki `app_project_create` zaten böyledir). Kural, ileride hesabı askıya alan ya da sahip çıkaran bir yolla kurulum arasında kilitlenmeyi (deadlock) önler.
- Rol işlevleri kendilerini çağıran işlemin yazdığı yamaya bağlanır; bağlanmadan çağrılırsa hiçbir şey değiştirmez. Böylece ileride başka bir işleyici bu işlevi "beni yönetici yap" düğmesi gibi kullanamaz.

**Değişiklik (3d-1, 0011 göçü, karar 0013 §9):** `app_project_install_roles`, kişinin projedeki üyeliği pasifse artık `member_inactive` dönmez; satırı rollerle birlikte etkinleştirir, `activated_at` sütununa `now()` yazar ve `granted` döner. Kişinin hesabın etkin sahibi olduğu o noktada kanıtlanmıştır; eski cevap, üyeliği pasif olan tek sahibi projeye paket kuramaz halde bırakırdı. Üç işlev artık yalnız **etkin** hesap üyeliğini sayar: sahipliği bitmiş kişi `not_found` alır ve projede etkin üyeyse geri almayı (`in_use`) durdurur. Aşağıdaki tabloda ve metinde `member_inactive` geçen yerler 3c'deki haliyle durur; API'deki 409 karşılığı zararsız biçimde kalır.

**Değişiklik (4-5a, 0018 göçü, karar 0014 §14):** geçerli tanımı artık uygulama rolü değil, dördüncü bir işlev yazar. Uygulama rolünün `project.current_definition_id` üzerindeki güncelleme yetkisi geri alındı. HTTP davranışı ve cevaplar değişmedi; işlem sırası değişti:

- Kurulum: sürüm, yama, `operation`, `app_install_set_definition`, `app_project_install_roles`.
- Geri alma: rolü olanları say, yama, `operation`, `app_install_set_definition` (boşaltır), `app_project_uninstall_roles`. Önceden boşaltma yamadan önceydi; işlev yamaya bağlandığı için sonraya geçti.
- **Kurulum tarafında ek koşul:** proje tanımsızken etkin ya da pasif herhangi bir üye rol taşıyorsa `invalid_install`. Geri almada `app_project_uninstall_roles` çağrısı atlansaydı kalan roller, sonraki kurulumun aynı adlı rollerinin yetkisini kendiliğinden kazanırdı. Bugünkü işleyici çağrıyı yapar; koşul hatalı bir işleyiciye karşıdır. Ürün yollarında tanımsız projede rol kalmaz: geri alma pasif üyelerin rolünü de boşaltır, tanım yokken rol verilemez (`setup_pending`). Projeden rolüyle çıkmış sahibin geri almadan sonra yeniden kurması `revert.db.test.ts` içinde sınanır.
- **Yama geri alınmışsa** (aynı işlemde bile) `invalid_install`: bir yama bir kez geri alınabilir, yeniden geçerli olsaydı kurulum bir daha geri alınamazdı.
- **Birlikte yayımlama:** göç ile sunucu birlikte yayımlanır; eski sunucu yeni şemada, yeni sunucu eski şemada paket kuramaz ve kurulumu geri alamaz (500, hiçbir şey yazılmaz).

| İşlev | Ne yapar | Sonuç (`outcome`) |
| --- | --- | --- |
| `app_install_set_definition(p_token_hash, p_project_id, p_patch_id)` (0018) | Kişi ve hesap denetimi (yukarıda). Proje etkin; yama bu projede, `decided_by` çağıran kişi, `decided_at = now()`. **Kurulum** (tabanı boş, `applied`): geçerli tanım boş, sonuç sürümü bu projede, `source = 'package_install'`, `parent_id` boş, yama daha önce geri alınmamış, kimse rol taşımıyor; sonucu geçerli yapar. **Geri alma** (sonucu boş, `reverted`): yamanın tabanı geçerli tanım; geçerli tanımı boşaltır. Rol yazmaz | `activated`, `emptied`, `invalid_install`, `invalid_revert`, `forbidden`, `not_found`, `not_authenticated` |
| `app_project_install_lock(p_token_hash, p_project_id)` | İki geçişli denetim ve iki kilit (yukarıda); hiçbir şey yazmaz. Kurulum ve geri alma işleyicisinin kapsam içindeki ilk çağrısıdır | `locked` (ve projenin `name`, `status`, `current_definition_id` değerleri), `forbidden`, `not_found`, `not_authenticated` |
| `app_project_install_roles(p_token_hash, p_project_id, p_install_patch_id)` | Kişi ve hesap denetimi (yukarıda). Yama bu projede olmalı, tabanı boş, `status = 'applied'`, sonuç sürümü projenin geçerli tanımı, o sürümün `source` değeri `package_install`, `decided_by` çağıran kişi ve `decided_at = now()` (aynı işlemde yazılmış); değilse `invalid_install`. Yönetici rollerini o sürümün belgesinden hesaplar (`jsonb_each(document->'roles')`, yukarıdaki ölçüt, `collate "C"` sırası; boşsa `no_admin_role`). Kişinin üyelik satırı etkinse `role_keys` değerini bu listeyle değiştirir; satır yoksa etkin ve tarafsız (`party_id` boş) bir satır ekler; satır pasifse (`active = false`) hiçbir şeyi değiştirmez ve `member_inactive` döner | `granted` (ve `role_keys`), `invalid_install`, `no_admin_role`, `member_inactive`, `forbidden`, `not_found`, `not_authenticated` |
| `app_project_uninstall_roles(p_token_hash, p_project_id, p_revert_patch_id)` | Aynı kişi ve hesap denetimi. Yama bu projede olmalı, `status = 'reverted'`, sonucu boş, `decided_by` çağıran kişi, `decided_at = now()`, ve projenin geçerli tanımı boş olmalı; değilse `invalid_revert`. Firma hesabının sahibi olmayan etkin bir üye varsa hiçbir şeyi değiştirmez (`in_use`). Değilse projedeki bütün üyelik satırlarının (etkin ve pasif) `role_keys` değerini boşaltır ve boşalttığı (önceden boş olmayan) satır sayısını döndürür | `cleared` (ve sayı), `invalid_revert`, `in_use`, `forbidden`, `not_found`, `not_authenticated` |

**İşlev sonuçlarının cevabı.** İşleyici her sonucu şöyle döner; `granted`, `cleared`, `locked` ve kendi isteğine uyan `activated` ya da `emptied` dışındaki her sonuçta işlem geri alınır:

| Sonuç | HTTP | Hata kodu | İleti (TR / EN) |
| --- | --- | --- | --- |
| `not_authenticated` | 401 | `not_authenticated` | 3a'daki giriş iletisi |
| `not_found` | 404 | `not_found` | 3b'deki "proje bulunamadı" iletisi |
| `forbidden` | 403 | `forbidden` | "Bunu yalnız firma hesabının sahibi yapabilir." / "Only the owner of the company account can do this." |
| `member_inactive` | 409 | `member_inactive` | "Bu projedeki üyeliğiniz pasif olduğu için paket kuramazsınız." / "You cannot install packages because your membership in this project is inactive." |
| `in_use` | 409 | `install_in_use` | §9'daki `install_in_use` iletisi |
| `no_admin_role`, `invalid_install`, `invalid_revert`, rol listesi ya da `rolesCleared` uyuşmazlığı | 500 | `internal_error` | 3a'daki genel sunucu hatası iletisi; `error` düzeyinde günlük (API ile veri tabanı arasındaki sözleşme bozulmuş demektir) |

- **Korumanın asıl kaynağı.** Uygulama rolü kapsam içinde istediği bir belgeyi `definition_version`'a ekleyebilir. Onu 4-5a'ya kadar kendisi geçerli tanım yapabiliyordu; şimdi yalnız tanımsız bir projede, kendi yazdığı kurulum yamasıyla `app_install_set_definition` üzerinden yapabilir. İki halde de belgeyi yazan işleyicidir; bu yüzden "rolü saklı tanımdan hesaplamak" tek başına hatalı bir işleyiciye karşı korumaz. Asıl koruma şunlardır: işlevler yalnız etkin firma hesabının, işlevin çalıştığı anda sahibi olan kişi için çalışır ve yalnız aynı işlemde aynı kişinin yazdığı bir kurulum ya da geri alma yamasına bağlıyken çalışır. Rol kimliğinin istekten gelmemesi, istemcinin rol seçmesini engeller. Kurulum anında yetki yükseltmesi yoktur (sahip zaten her şeyi yönetir); ama sahiplik sonradan geri alınırsa kişinin proje yönetici rolü projede kalır (Bilinen sınırlar; 3d'ye not).
- Hesap sahibi ile proje üyesi: hesap sahibi projeyi zaten görür (karar 0011 §1). Rol, kurulumu yapan kişiye verilir. 3c'de proje yalnız hesap sahibince açılır ve kurulur; tek sahipli hesapta bu kişi projeyi açan kişidir. Başka bir hesap sahibi kurarsa (tablo birden çok sahibe izin verir) rolü o alır. Karar 0011 satır 29 "açan kişiye" der; o kayda bu not düşülür.

### 7. Uç noktalar ve hata kodları

Hepsi oturum ister (401 `not_authenticated`), 3a'nın istek denetimlerinden geçer, `Cache-Control: no-store` taşır ve 8 KiB gövde sınırına tabidir (aşan istek 413 `payload_too_large`). Adresteki kimlik UUID değilse veri tabanına gidilmeden 404.

| Uç nokta | İstek | Başarı | Hatalar |
| --- | --- | --- | --- |
| `GET /api/packages` | | 200 `{ packages: [{ id, version, kind, label, requires: [id] }] }`, katalog sırasıyla | 401 |
| `POST /api/projects/:projectId/install` | `{ id, packages }` | 201 (yeni) ya da 200 (tekrar) `{ install, project }` | 400 `validation_failed`, 401, 403 `forbidden`, 404, 409 `already_installed`, `install_reverted`, `install_limit_reached`, `state_changed`, `member_inactive`, `conflict`, `project_archived`, 413, 422 `install_rejected`, 429 `rate_limited`, 500 `internal_error` |
| `POST /api/projects/:projectId/install/revert` | `{ id, installId }` | 201 ya da 200 `{ project }` | 400, 401, 403, 404, 409 `already_reverted`, `install_not_current`, `install_in_use`, `revert_limit_reached`, `conflict`, `project_archived`, 413, 429, 500 |
| `GET /api/projects/:projectId` (genişler) | | 3b cevabına `project.packages: [{ id, version, label }]` (katalog sırasıyla; katalogda artık olmayan kimlikler sonda, kod noktası sırasıyla; kurulum yoksa boş) ve `install: { id, createdAt, remainingInstalls, canRevert } \| null` eklenir; kurulum yokken de `remainingInstalls` `project.remainingInstalls` olarak döner | 3b ile aynı |

`install_rejected` ayrıntısı: `{ problems: [ ... ] }`, her öğe bir koddur ve ekranın iki dilde ileti kurabilmesi için parametre taşır:

| Kod | Parametreler | Kaynağı |
| --- | --- | --- |
| `requirement_missing` | `package`, `requires` | `package.requirement_missing` |
| `major_mismatch` | `package`, `requires`, `major`, `found` | `package.major_mismatch` |
| `id_collision` | `section`, `id`, `package`, `installedBy` | `package.id_collision` |
| `field_collision` | `package`, `recordType`, `fields` | `package.extension_field_exists` |
| `no_admin_role` | | §3, B.5 |
| `definition_too_large` | | §3, B.5 |
| `invalid_definition` | | doğrulayıcı ya da başka bir birleştirme hatası; ayrıntı yalnız günlükte |

Parametreler için `DefinitionError` isteğe bağlı bir `params` alanı (`Readonly<Record<string, string \| readonly string[]>>`) kazanır ve yalnız yukarıdaki dört birleştirme sorununda doldurulur. `message` ve `code` değişmez; Python araçlarına dokunulmaz, eşlik denetimi işlenmiş metni karşılaştırdığı için etkilenmez. İleti metni ayrıştırılmaz. Küme katalog sırasına dizildiği için `installedBy` katalog sırasında önce gelen pakettir (bir paket aynı kimliği kendi içinde iki kez taşıyorsa paketin kendisidir; açılış denetimi böyle bir paketle sunucuyu açmaz).

`remainingInstalls` = 5 − projedeki kurulum yaması sayısı (`definition_patch (project_id)` dizininden). `canRevert` okuma kapsamında (kilitsiz) şöyle hesaplanır; ilk yanlışta durulur ve sonraki sorgu çalışmaz:

1. `isAccountOwner(scope.accountRole)`, proje etkin ve kurulu (`scope.hasDefinition`); sorgu yok.
2. `remainingInstalls > 0` (son hakkın kuralı).
3. §5 madde 4'teki kök ve kurulumun yazdığı tablo sorguları, aynı sırayla ve aynı sabitten üretilerek; her biri proje kimliğiyle başlayan bir dizin kullanır.

Üye denetimi (`project_member`) burada yapılmaz, yalnız geri alma isteğinde işlevde yapılır; ekran o durumda 409 iletisini gösterir. Proje sahibi olmayan ya da kurulumu olmayan biri için hiçbir ek sorgu çalışmaz.

### 8. Günlük ve sızıntı

- Başarı: `info` `package install` `{ userId, projectId, installId, packages: ["core@1.0.0", ...], rolesGranted, ms }`; geri alma için `package install reverted` `{ userId, projectId, installId, revertId, rolesCleared }`.
- Sunucu hatası: `error` `package install broken` `{ userId, projectId, reason }`; beklenmeyen bir hataysa `trace` da yazılır: iletinin baştaki yalın sözleri (rakam, tırnak, iki nokta, adres ya da yol taşıyan ilk sözcükte kesilir) ve en çok beş kod yeri (işlev, dosya adı, satır). Yığının içindeki ileti ve klasör yolu yazılmaz. Yalın bir sözcük olan değer iletinin kendi sözlerinden ayrılamaz; bu yüzden iz yalnız sunucunun kendi hesabının hatalarında kullanılır.
- Ret: `warn` `package install rejected` `{ userId, projectId, codes }`; `invalid_definition` için en çok 20 hatanın `code` ve `where` değeri. Tanım, yama, oturum özeti ve ileti metni günlüğe yazılmaz. Hız sınırı aşımı `warn` `install rate limited` `{ userId }`.
- İstemciye yalnız §7'deki kodlar ve parametreler gider. Parametreler katalogdaki kimliklerdir, kullanıcı verisi değildir.

### 9. Ekranlar

- **Yeni proje formu** (`/accounts/:id/projects/new`): ad, kod ve saat diliminin altına "Hazır paketler" bölümü. Liste `GET /api/packages`'tan gelir; her pakette etiket, sürüm ve gerektirdikleri ("Gerektirir: Ortak, Kaynak"). Başlangıçta bütün paketler seçilidir. Bir paket seçilince gerektirdikleri de seçilir; seçili bir paketin gerektirdiği paketin işareti kaldırılamaz ve yanında nedeni yazar (proje sahibinin onayladığı 2. iş kararı, A seçeneği). Gönderimde önce proje açılır, sonra kurulum istenir; bu sırada düğme "Kuruluyor…" der. Kurulum düşerse kişi proje sayfasına gider ve hata orada gösterilir; proje açılmış kalır.
- **Proje sayfası, kurulum bekliyorken:** hesap sahibine aynı paket seçimi, kalan kurulum hakkı ve "Paketleri kur" düğmesi; ötekilere "Kurulum bekliyor: hesap sahibinin hazır paketleri kurması bekleniyor".
- **Proje sayfası, kuruluyken:** "Kurulum bekliyor" etiketi kalkar; "Kurulu paketler" listesi (etiket ve sürüm, API'nin sırasıyla). Hesap sahibine kalan kurulum hakkı gösterilir: "Kalan kurulum hakkı: {n}" / "Installations left: {n}". `canRevert` doğruysa "Kurulumu geri al" düğmesi; onay penceresi geri almanın ne yaptığını ve bir hak harcanacağını söyler. Kalan hak 0 ise düğme yerine şu not görünür: "Bu projenin son kurulum hakkı kullanıldı; kurulum geri alınamaz. Farklı paketler gerekiyorsa yeni bir proje açın." / "This project has used its last installation; it cannot be undone. If you need different packages, create a new project."
- **Son hak uyarısı:** kalan hak 1 iken kurulum formunda ve geri alma penceresinde görünür: "Bu projenin son kurulum hakkı: bu hakla yapılan kurulum geri alınamaz. Kurmadan önce paket seçimini denetleyin." / "This is the last installation for this project: once used, it cannot be undone. Check the packages before installing."
- **Geri alınamıyorken:** hak kaldığı halde `canRevert` yanlışsa hesap sahibi düğme yerine şunu görür: "Bu kurulum şu anda geri alınamıyor. Nedeni projede kayıt, davet ya da taraf bulunması olabilir." / "This installation cannot be undone right now. The project may already hold records, invitations or parties." Proje arşivliyse bunun yerine `project_archived` iletisi.
- **Katalog boşsa** düğme kapalıdır: "Şu anda kurulabilecek hazır paket yok. Lütfen bize bildirin." / "There are no ready-made packages to install right now. Please report this to us."
- **Hatadan sonra** ekran projeyi kendisi yeniden okur, bu yüzden iletiler sayfayı yenilemeyi istemez. Proje hâlâ okunabiliyorsa `not_found` geri almada `install_not_current`, kurulumda `state_changed` iletisiyle gösterilir.
- **Hata iletileri** (TR / EN, kod ve parametreden kurulur; paket adı katalogdaki etikettir, yoksa kimlik):
  - `requirement_missing`: "“{package}” paketi “{requires}” paketi olmadan kurulamaz." / "The “{package}” package cannot be installed without “{requires}”."
  - `major_mismatch`: "“{package}” paketi “{requires}” paketinin {major} sürümünü istiyor; katalogdaki {found}." / "“{package}” needs version {major} of “{requires}”; the catalogue has {found}."
  - `id_collision`: "“{package}” paketi kurulamadı: “{id}” kimliği ({section}) zaten “{installedBy}” paketinden geliyor." / "“{package}” cannot be installed: the id “{id}” ({section}) already comes from “{installedBy}”."
  - `field_collision`: "“{package}” paketi “{recordType}” kaydına zaten var olan alanları eklemek istiyor: {fields}." / "“{package}” tries to add fields that already exist on “{recordType}”: {fields}."
  - `no_admin_role`: "Seçilen paketlerde projeyi yönetebilecek bir rol yok." / "The selected packages contain no role that can manage the project."
  - `already_installed`: "Bu projeye paketler zaten kurulmuş." / "Packages are already installed in this project."
  - `install_reverted`: "Bu kurulum geri alınmış. Paketleri yeniden seçip kurabilirsiniz." / "This installation was undone. You can choose and install packages again."
  - `install_limit_reached`: "Bu projeye en çok 5 kez paket kurulabilir." / "Packages can be installed in this project at most 5 times."
  - `install_in_use`: "Projede veri ya da başka üyeler olduğu için kurulum geri alınamaz." / "The installation cannot be undone because the project holds data or other members."
  - `revert_limit_reached`: "Bu projenin son kurulum hakkı kullanıldı; kurulum geri alınamaz. Farklı paketler gerekiyorsa yeni bir proje açın." / "This project has used its last installation; it cannot be undone. If you need different packages, create a new project."
  - `state_changed`: "Proje bu sırada değişti. Son durumuna bakıp yeniden deneyin." / "The project changed in the meantime. Check how it looks now and try again."
  - `already_reverted`: "Bu kurulum zaten geri alınmış." / "This installation has already been undone."
  - `install_not_current`: "Bu kurulum artık projenin geçerli kurulumu değil. Projede bir rol değiştirildiyse kurulum bir daha geri alınamaz. Projenin son durumuna bakın." / "This is no longer the project's current installation. Once a role of the project has been changed, the installation can no longer be undone. Check how the project looks now." (ortadaki cümle karar 0014 §14 ile eklendi)
  - `project_archived`: "Arşivlenmiş projede paket kurulamaz ve kurulum geri alınamaz." / "Packages cannot be installed or undone in an archived project."
  - `conflict`: "Bu istek başka bir işlemle çakıştı. Projenin son durumuna bakıp yeniden deneyin." / "This request clashed with another one. Check how the project looks now and try again."
  - `member_inactive`: §6'daki ileti.
  - `forbidden`, `not_found`, `internal_error`: §6 tablosundaki iletiler (3a ve 3b'den kalan genel iletiler ya da yeni sahip iletisi).
  - `rate_limited`: "Çok sık denediniz. {minutes} dakika sonra yeniden deneyin." / "Too many attempts. Please try again in {minutes} minutes."; süre gelmezse "Lütfen biraz sonra yeniden deneyin." / "Please try again a little later."
  - `definition_too_large`, `invalid_definition`: "Paketler kurulamadı. Lütfen bize bildirin." / "The packages could not be installed. Please report this to us."
  - Geri alma onayı: "Kurulum geri alınsın mı? Proje yeniden 'Kurulum bekliyor' olur ve paketleri yeniden seçebilirsiniz." / "Undo the installation? The project returns to 'Setup pending' and you can choose packages again."
- Bütün metinler `messages.ts` içinde iki dilde durur; arayüzde sabit metin yoktur.

### 10. Hız (karar 0009)

- Kurulum isteği, önbellekteki bir kümeyle, sunucuda geliştirme makinesinde ortanca 1 saniyenin çok altında kalmalıdır (beklenen: veri tabanı yazması, onlarca ms); ölçüm API veri tabanı testinde beş çalıştırmanın ortancasıdır ve sonucu bu kayda yazılır. Ekran yine de "Kuruluyor…" gösterir.
- Önbellek doldurma süresi (küme başına bir kez, açılışta) ayrıca ölçülür ve açılış günlüğüne yazılır.
- Proje sayfası, tanım kuruluyken de 1 saniye hedefini tutar: `GET /api/projects/:projectId` belgenin tamamını okumaz, yalnız `document->'project'->'packages'` alanını okur. Mevcut `markProjectLoaded` ölçümü kullanılır.
- **`canRevert` ölçümü** (API veri tabanı testi): başka bir projeye 200.000 `operation` ve 200.000 `record_change` satırı (ve bunların gerektirdiği `record` satırları) eklenmiş bir veri tabanında, kayıtsız kurulu bir projenin `GET /api/projects/:projectId` cevabı beş çalıştırmanın ortancasında 100 ms'nin altında kalmalıdır (karar 0009'un 1 saniyelik hedefinin çok altında; büyüme payı). Aynı test, §7'deki sorguların `EXPLAIN` çıktısında `operation`, `definition_patch` ve `invitation` için sıralı tarama (`Seq Scan`) olmadığını sınar.
- `GET /api/packages` bellekteki katalogdan cevap verir.
- **Ölçülen (22 Aralık 2026, geliştirme makinesi, `speed.db.test.ts`, boş makinede ısınmadan sonraki beş koşu, test iki kez çalıştırıldı):** önbellekteki üç paketle kurulum 33 ile 40 ms arası; yanında 200.000 işlem ve 200.000 değişiklik taşıyan başka bir proje varken kurulu projenin `GET /api/projects/:projectId` cevabı (`canRevert` ile) 10 ile 14 ms arası; üç paketlik kümenin önbelleğe ilk hesaplanması 190 ile 260 ms arası.
- **Ölçümün biçimi:** yukarıdaki sınırlar (kurulum testinde 500 ms, `canRevert` için 100 ms) değişmedi. Test, bir ısınma koşusundan sonra beş koşu sınırın altında kalana kadar en çok 60 kez dener. Boş makinede ilk beş koşu yeter; makine doluyken tek tek koşular sıra bekler ve ilk beşin ortancası kodu değil makinenin yükünü ölçer (denetimde boşta 35 ms süren kurulum 898 ms çıktı). Gerçekten yavaş kod her koşuda yavaştır ve test yine düşer; makine boşken (boş işlemci zamanı yüzde 50'nin üstünde) koşuların çoğunun da sınırın altında olması istenir, böylece ara sıra yavaşlayan kod da yakalanır. Bütün çekirdekler sürekli doluyken doğru kod da sınırı aşabilir; test o zaman da düşer, atlanmaz (atlanan ölçüm gerçek yavaşlamayı gizlerdi). Düşen testin iletisi süreleri ve boş işlemci zamanını yazar; makine doluysa boşken yeniden çalıştırılır. Dizin denetimi ayrı testtir.
- **`EXPLAIN` denetiminin biçimi:** 0009'daki dizinler kaldırılınca PostgreSQL 18 sıralı tarama yerine başka bir dizini baştan sona okur; çıktıda `Seq Scan` hiç geçmez ve yalnız ona bakan bir denetim eksik dizini görmez. Bu yüzden test, `operation`, `definition_patch` ve `invitation` sorgularının kullandığı her dizinin `project_id` ile başladığını sınar ve üç dizini silip denetimin düştüğünü de gösterir. Alt sorgular proje kimliğini üst satırdan (`t.project_id`) değil parametreden alır; yoksa planlayıcı ortalama projeye göre tahmin eder ve bazen bütün `operation` tablosunu okur (denemede 11 ms yerine 43 ms).

### 11. Python ve TypeScript eşliği; nesne anahtar sırası

Kurulumun ürettiği tanım, aynı iskelet ve paketlerle `tools/compose.py`'nin ürettiği tanımla bayt bayt aynıdır. `scripts/definition-parity.ts` yeni bir durum kazanır: sunucunun kuracağı iskelet (sabit uydurma bir proje adıyla; paket listesi katalog sırasıyla) geçici bir dosyaya yazılır, Python ile birleştirilir; çıktısı `writeJson(applyPatch(EMPTY_INSTALL_BASE, installPatch(compose(...))).definition)` ile karşılaştırılır. Üç paket kümesi için: `core`; `core, welding`; `core, welding, piping`. Python aracına dokunulmaz.

**Nesne anahtar sırası anlam taşımaz.** `document` sütunu `jsonb`'dir ve anahtarları kendi sırasıyla saklar (önce uzunluk); örneğin `project.packages` saklandıktan sonra `core, piping, welding` sırasıyla döner. Kural: tanımda bir nesnenin anahtar sırası hiçbir şey ifade etmez; sıra gereken yerde dizi (`menu`, `columns`, `frozen`, `sections`) ya da açık bir sıra alanı (`order`) kullanılır. `docs/03-tanim-semasi.md` bugün nesne sırasına anlam yükleyen bir kural yazmıyor (bakıldı: sıra hep dizi ya da `order`/`order_by` ile anlatılıyor); kural uygulama sırasında oraya yazılır. Bu yüzden API `project.packages` listesini katalog sırasıyla döndürür, veri tabanı testleri bayt değil değer karşılaştırır ve `project.packages` anahtarlarını küme olarak sınar.

## Testler

Her kabul ölçütü için gerçek veri tabanında (`apps/api`, `test:db`) bir test:

1. **Üç paket:** proje açılır, üç paketle kurulur; saklanan belge `validateDefinition` ile hatasız; `project.packages` anahtar kümesi `{core, welding, piping}`, sürümleri `1.0.0`; `GET /api/projects/:id` listeyi katalog sırasıyla döndürür, `setupPending` yanlış; liste cevabında da yanlış; kişinin `role_keys` değeri `adminRoleKeys(belge)` ile ve `impact.rolesGranted` ile aynı.
2. **Tek yama, tek adımda geri alma:** kurulumdan sonra projede tam bir `definition_patch` (uygulandı, tabanı boş, sonucu geçerli tanım), bir `definition_version` (`package_install`, numara 1), bir `operation` (`definition_change`, `source_ref` ile tam bir eşleşme); `applyPatch(EMPTY_INSTALL_BASE, saklanan yama)` saklanan belgeyi verir. Tek geri alma isteğinden sonra `current_definition_id` boş, geri alma satırı (`reverted`, `reverts_patch_id` kurulum, sonucu boş), `operation` (`revert`, `reverts_operation_id` kurulumun işlemi), `role_keys` boş, `setupPending` doğru; kurulum satırı ve sürüm yerinde. Yeniden kurulum 201 ve sürüm numarası 2.
3. **Gereksinim:** `["piping"]` 422, sorunlar `requirement_missing` (`piping`→`core`) ve (`piping`→`welding`); `["core", "piping"]` yalnız `welding` sorunu; projede yeni satır yok, `setupPending` doğru.
4. **Kimlik çakışması:** testin kendi geçici paket klasörü (`core` kopyası, uydurma bir `clash_test` paketi ve onların kilit dosyası; `clash_test`, `core` modüllerinden biriyle aynı kimlikte bir modül tanımlar) ile kurulan uygulamada `["clash_test", "core"]` 422, sorun `id_collision`, `section` `modules`, `id` çakışan kimlik, `installedBy` `core`; hiçbir satır yazılmaz. Alan çakışması (`field_collision`) için de bir uydurma paket.

Güvenlik ve bütünlük testleri:

- Başka firma hesabının sahibi kurmayı ve geri almayı dener: 404, karşı projede hiçbir satır değişmez. Hesap sahibi olmayan proje üyesi (yönetici hesapla eklenir): 403. Oturumsuz: 401. `isAccountOwner` iki yolda aynı kararı verir.
- Aynı anda iki farklı kimlikli kurulum: biri 201, öteki 409 `already_installed`; tek sürüm, tek yama. Aynı kimlikle iki istek: 201 ve 200, satırlar tek. Aynı kimlik başka projede: 409 `conflict`. Aynı kimlik, geri alınmış kurulum: 409 `install_reverted`.
- İşleyici rol atamasından sonra hata atarsa (test kancasıyla) sürüm, yama, işlem satırı, `current_definition_id` ve `role_keys` hiç değişmemiş olur.
- Geri alma: kayıt varken (yönetici hesapla eklenir) 409 `install_in_use`; sahip olmayan etkin üye varken 409 `install_in_use`; ikinci kez 409 `already_reverted`; aynı kimlikle tekrar 200; aynı kimlik başka `installId` ile 409 `conflict`; geçerli olmayan kurulum 409 `install_not_current`.
- Proje başına sınır: dört kur ve geri al döngüsünden sonra beşinci kurulum 201 ve `remainingInstalls` 0; beşinci kurulumun geri alınması 409 `revert_limit_reached` ve `canRevert` yanlış; proje kurulu kalır. Altıncı kurulum yalnız yönetici hesapla hazırlanmış bir durumda denenir ve 409 `install_limit_reached` alır (son güvence).
- Yarış (B.4): `beforeScope` `installed: true` gördükten sonra öbür işlemde geri alma onaylanır (test kancasıyla iki işlem arasına sokulur); önbellekte değer yoksa 409 `state_changed`, varsa kurulum 201.
- İşlev sonuçları (§6 tablosu): her sonuç belirtilen HTTP koduna ve hata koduna döner; `member_inactive` için kurucunun üyelik satırı yönetici hesapla pasife alınır; `no_admin_role` ve `invalid_*` için işlev sahte bir çalıştırıcıyla bozulur ve 500 ile `error` günlüğü beklenir.
- Geri almada kimlik çakışması: geri almanın `id`'si bu projedeki kurulum satırının kimliğiyse ya da başka projede kullanılmışsa 409 `conflict` (500 değil).
- Kişi başına hız sınırı: 21. istek 429 ve `Retry-After` (birim testi, sahte saatle).
- Gövde: 8 KiB'ı aşan istek 413 `payload_too_large`; bilinmeyen kimlik, yineleme, `../core`, `constructor`, `__proto__` gibi değerler 400.
- `beforeScope` kısa devresi `runScope`'u çağırmaz; `beforeScope` atınca 500 ve kapsam yok (birim testi).
- Açılış: kilit dosyasıyla uyuşmayan özet ya da bozuk paket sunucuyu açtırmaz (geçici klasörle).
- **Tablo sınıflandırması (geri alma güvencesi):** test katalogdan `project_id` taşıyan bütün tabloları okur (`db/tests/helpers/catalog.ts`'teki yolla) ve `INSTALL_TABLE_CLASSES`'ın anahtarlarıyla birebir karşılaştırır: her proje tablosu üç sınıftan tam birindedir ("geri almayı engelleyen kök", "üst satıra bağlı", "kurulumun yazdığı"); sınıfsız ya da artık olmayan tablo testi düşürür. "Üst satıra bağlı" her tablo için test, katalogda o tablodan sabitte yazılı üst tabloya giden, boş olamayan sütunlu ve `project_id`'yi iki yanda eşleyen bir yabancı anahtar bulunduğunu ve üst zincirin bir kök tabloda bittiğini sınar; anahtar kaldırılır ya da gevşetilirse test düşer. Her kök tablo ve kurulumun yazdığı tablolardaki her engelleyen koşul için, o satırı yönetici hesapla eklenmiş bir projede geri almanın 409 döndüğü ayrıca sınanır (`db/tests/helpers/seed.ts` üreticileriyle); üst satıra bağlı tablolar için bu test yapılmaz, çünkü satırları üstleri olmadan eklenemez ve engellemeyi her zaman üstün denetimi yapar.

Veri tabanı testleri (`db/tests`):

- Üç işlev: yalnız etkin hesabın sahibi; başka hesabın sahibi ve hesap üyesi olmayan kişi `not_found`, hesap sahibi olmayan üye `forbidden`, ikisinde de hiçbir satır değişmez ve ne hesap ne proje satırı kilitlenir; kilit işlevi kilitleri hesap, sonra proje sırasıyla alır (öbür bağlantıdan `for update nowait` ile iki satır da sınanır) ve hesap satırını `for no key update` ile tutan bir işlem varken bekler; roller parametreden değil saklı belgeden gelir (iki yönetici rolü taşıyan uydurma bir belgeyle ikisi de, `collate "C"` sırasıyla; hiç taşımayanla `no_admin_role`; `party_scope: "own"` yönetici rolü sayılmaz); yamasız ya da önceki bir işlemin yamasıyla `invalid_install`; pasif üyelikle `member_inactive`; `READ COMMITTED` dışında `QK012`.
- `definition_patch` kısıtları ve tetikleyici: tabanı boş ama `proposed` ya da `reverted` satır reddedilir; sonucu boş `applied` reddedilir; tabanı boş satırın sonucu `package_install` olmayan sürümse `QK013`; sonucu boş `reverted` satır yalnız tabanı boş bir kurulumu gösterirken, tabanı o kurulumun sonucuyken ve yaması `{"ops":[]}` iken kabul edilir, öteki her durumda `QK013`; sonucu dolu geri alma eskisi gibi. Eski kısıtların bozma testleri güncellenir.
- Katalog, `search_path` ve izin listesi testleri yeni işlevleri ve tetikleyici işlevini kendiliğinden kapsar; izin listesine üç satır eklenir. Tetikleyicinin okumaları `project_id = new.project_id` taşır (satır kuralı kapalıyken, yönetici hesapla başka projedeki bir yamayı gösteren satır `QK013` alır). Güncelleme yoluyla tabanı boş ya da sonucu boş geri alma satırı oluşturulamaz. Yeni tablo yoktur; yalıtım testi değişmez, ama A projesindeki kurulumun B projesinde hiçbir satır göstermediği ayrıca sınanır.

Birim testleri (`libs/definition` ve API): `installPatch` üç küme için tanımı birebir üretir, yalnız `add` ve `replace` içerir; `canonicalPackageSet` sırası; `adminRoleKeys` sıfır, bir ve iki rollü tanımlarda ve `_` içeren kimlik çiftlerinde (`a1` ile `a_b`; `qa_lead` ile `qaa`); `params` dört birleştirme sorununda doğru; `EMPTY_INSTALL_BASE` dondurulmuştur; önbellekteki tanımda ad değişikliği uç adlarla doğrulayıcı sonucunu değiştirmez; ad işlemi yolla bulunur; önbellekte sabit bölme hiç çıkarılmaz, başarı bölmesi 8 MiB'ı aşınca en az kullanılan çıkar, ret bölmesi 256 girdiyi aşmaz, `{ internal: true }` saklanır; yama değerleri tanımla nesne paylaşır; hız sınırı tavan dolunca en eski girdiyi atar. Ekran testleri: gereksinim seçimi, iki dilde hata iletileri, kurulum bekliyor paneli, geri alma onayı.

**Bozma testleri.** Tarafsız denetçi kodu bozarak sınar; her biri en az bir testi düşürmelidir:

1. Proje satırı kilidi kaldırılır.
2. Kapsam içindeki sahip denetimi kaldırılır.
3. İşlev rol kimliğini sabit yazar.
4. Rol ataması işlemin dışında yapılır.
5. Geri alma veri denetimini atlar.
6. Geri alma denetiminden (`INSTALL_TABLE_CLASSES`) bir tablo çıkarılır: sınıflandırma testi düşer.
7. Sonucu boş bir `reverted` satırı tabanı dolu bir yamayı gösterir: tetikleyici reddeder.
8. SQL tarafında `collate "C"` kaldırılır: `qa_lead` ile `qaa` rol çiftiyle yapılan test düşer (§6 "Sıra").
9. Sunucu istenen sırayı korur: `["piping", "welding", "core"]` ile `["core", "welding", "piping"]` aynı belgeyi ve aynı önbellek girdisini vermelidir.
10. `install_roles` bir kurulum yaması olmadan ya da önceki bir işlemin yamasıyla çağrılır: reddedilmelidir.
11. Kurulu projeye üst üste kurulum gönderilir: birleştirme hesabı hiç çalışmamalıdır (sayaçlı sahte birleştiriciyle).
12. Aynı `id` ile farklı paket listesi: 409 olmalıdır.
13. A açar, B kurar (iki sahip): geri alma çalışmalıdır.
14. Yalnız `core` kurulumunun yamasında `remove` olmamalıdır.
15. Sahip olmayan üye üç işlevden birini çağırdığında ne hesap ne proje satırını kilitlememelidir: eşzamanlı bir `for update nowait` ile iki satır için de sınanır.
16. Kilit işlevinde sıra tersine çevrilir (önce proje, sonra hesap) ya da hesap kilidi kaldırılır: sahiplik değişikliğiyle yarış testi düşmelidir.
17. Son hakta geri alma serbest bırakılır: `revert_limit_reached` testi düşmelidir.
18. B.4'te değer önbellekte varken alınmaz: yarış testi 409 yerine 201 beklediği için düşmelidir.
19. `canRevert` sorgularından biri sabit yerine elle yazılır ve bir kök tablo atlanır: o tablo için engelleme testi düşmelidir.
20. 0009'daki üç dizinden biri kaldırılır: `canRevert` ölçüm testindeki `Seq Scan` denetimi düşmelidir.
21. `check:packages` başvuru yokken atlayacak biçimde değiştirilir: betik testi düşmelidir.

## Parçalar ve sıra

Her parça kendi dalında biter, ayrı denetlenir.

1. **3c-1 Tanım kitaplığı:** `EMPTY_INSTALL_BASE`, `installPatch`, `catalogOrder`, `canonicalPackageSet`, `adminRoleKeys`, `deepFreeze`, paket özeti işlevi, `DefinitionError.params`, eşlik durumu (§11), birim testleri.
2. **3c-2 Veri tabanı:** `0009_package_install.sql` (kısıtlar, tetikleyici, üç işlev, üç dizin), izin listesi, `db/tests`, `db/migrations/README.md` (`QK013`). Tablo sınıflarının ("üst satıra bağlı" dahil) yabancı anahtar ve dizin karşılığı burada kurulur ve sınanır.
3. **3c-3 Sunucu**, iki ayrı denetlenen adımda:
   - 3c-3a: `projectRoute`'un `beforeScope` imzası (§3a) ve var olan rotanın taşınması, testleriyle; başka hiçbir şey.
   - 3c-3b: katalog yükleyici ve `createApp` bağımlılığı, kilit dosyası, `pnpm packages:lock` ve `pnpm check:packages` (sürekli tümleştirmedeki ayrı adım ve `git fetch` dahil), `PACKAGES_DIR`, önbellek, hız sınırları, `GET /api/packages`, kurulum ve geri alma uç noktaları, `INSTALL_TABLE_CLASSES` ve sınıflandırma testi, `GET /api/projects/:id` genişlemesi (`remainingInstalls`, `canRevert`), günlük, API veri tabanı testleri ve iki hız ölçümü.
4. **3c-4 Ekran:** form, proje sayfası, geri alma, iletiler, ekran testleri, deneme senaryosu.

**Uygulama sırasında güncellenecek dokümanlar:**

- `docs/04-veri-tabani-semasi.md`: `definition_patch` notları (tabanı boş kurulum, sonucu boş geri alma, tetikleyici), üç yeni işlev ve üç dizin, `package` tablosunun müşteri paketleri gelene kadar kullanılmadığı.
- `docs/kararlar/0008-veri-tabani-ve-yalitim-secimleri.md` §5: kısıt değişikliğine not.
- `docs/kararlar/0011-hesap-proje-ve-kapsam.md`: §4'e `beforeScope` kuralı ve kilit sırası kuralı ("önce hesap, sonra proje"; hesabın durumunu ya da hesap rolünü değiştiren her yol önce hesap satırını `for no key update` ile kilitler); satır 29'a "rol kurana verilir" notu; "Sonradan karara bağlananlar" 1. ve 2. maddelere 3d notu: üye ekleyen ya da pasife alan işlevler kilit sırasına uyar (hesap, sonra proje satırı), böylece geri almanın `in_use` denetimiyle yarışmaz; sahiplikten çıkarılan kişinin projelerdeki yönetici rolünün ne olacağı o işte kararlaştırılır.
- `.github/workflows/ci.yml`: `git fetch --no-tags --depth=1 origin main` ve `pnpm run check:packages` adımları; kök `package.json`: `packages:lock`, `check:packages` ve `pnpm check` zinciri.
- `docs/03-tanim-semasi.md`: "nesne anahtar sırası anlam taşımaz" kuralı (§11).
- `docs/05-faz1-is-listesi.md` satır 81: "3c'de aynı kurulumdaki paketler arasında; kurulu projeye paket eklemede yeniden sınanır" notu; kabul işaretleri.
- `docs/bekleme-listesi.md`: "Kurulu bir projede paketi yeni paket sürümüne yükseltme" satırının yanına "kurulu projeye sonradan paket ekleme (İş 3 kabulünün 4. ölçütü orada yeniden sınanır)"; önerilen yeni satırlar: "projede dil seçimi (bugün her proje `tr` ve `en`)", "kurulum hesabını ayrı iş parçacığına taşımak (önbellek yetmezse)", "hız sınırını sunucu kopyaları arasında paylaşmak".
- `db/migrations/README.md`: `QK013`, üç işlev, tetikleyici, dizinler, kilit sırası kuralı, göç tablosu satırı.
- `CLAUDE.md` "Hazır dosyalar": katalog, kilit dosyası, iki yeni komut, kurulum uç noktaları.

## Deneme senaryosu (proje sahibine)

1. Giriş yap, firma hesabında "Yeni proje"ye tıkla; "Hazır paketler" bölümünde üç paketin seçili olduğunu gör; "Boru" seçiliyken "Ortak"ın işaretinin kaldırılamadığını gör.
2. Projeyi oluştur: proje sayfasında "Kurulum bekliyor" yazmaz, "Kurulu paketler" altında Ortak, Kaynak ve Boru sürümleriyle görünür.
3. "Kalan kurulum hakkı: 4" yazısını gör. "Kurulumu geri al"a tıkla, onayla: proje yeniden "Kurulum bekliyor" olur; aynı sayfadan paketleri yeniden kur ve kalan hakkın 3'e indiğini gör.

## Gerekçe

- Paketlerin depodan, açılışta bir kez okunması ve kilit dosyasıyla karşılaştırılması, sürümü kodla birlikte sabitler, aynı sürümle değişmiş içeriği engeller ve istek sırasında dosya yolu kurmayı ortadan kaldırır.
- Tabanı boş kurulum yaması, ilk kurulumu karar 0006'nın biçimiyle ve tek satırla yazmanın tek yoludur: boş tanım doğrulayıcıdan geçmediği için ondan bir sürüm yazılamaz. Tetikleyici bu istisnayı yalnız kuruluma daraltır.
- Paket kümesine göre önbellek, eşzamanlı hesabı küme başına bir kereye indirir; ana iş parçacığı isteklerle meşgul edilemez. Hız sınırları ve proje başına tavan, işlemciyi ve silinemeyen depolamayı bağlar.
- Ağır hesabın işlemden önce ve çoğunlukla açılışta yapılması, bağlantı havuzunu (10 bağlantı) ve satır kilidini kısa tutar (karar 0011 §4).
- Yönetici rolünün şemadaki alanlardan bulunması kural 1'i korur. Rol atamasının hesap sahibine ve aynı işlemde yazılmış kurulum yamasına bağlı bir işlevle yapılması, işlevin kurulum dışında rol dağıtan bir yol olmasını engeller.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Proje açma ve kurulum tek istekte | Proje açma kapsam dışındaki bir işlevle, kurulum kapsam içinde çalışır; iki işlem gerekir, tek istek atomik olmazdı. 3b'nin tanımsız projeleri için ayrıca bir yol yine gerekirdi |
| Paketleri `package` tablosundan okumak | Herkese açık paketleri yükleyecek bir platform aracı, sürüm yönetimi ve yetki gerektirir; müşteri paketleri gelene kadar fayda getirmez |
| Boş tanımı sürüm 0 olarak saklamak | Doğrulayıcıdan geçmeyen bir belge saklanmış olurdu; motor onu okuyabilirdi |
| Yamayı bölüm başına tek `replace` olarak yazmak | Etki özeti parça saymaz; okuyan neyin eklendiğini göremez |
| Rol atamasını `project_member.role_keys` güncelleme yetkisini geri vererek yapmak | Görünürlük ve yetkinin girdisini kapsam içindeki her işleyiciye açardı (karar 0011 §1) |
| Her istekte birleştirip doğrulamak, eşzamanlılık sınırıyla | Sınır ana iş parçacığını korumaz; arka arkaya gelen istekler bütün kullanıcıları 200 ile 300 ms bekletirdi |
| Hesabı `worker_threads` ile ayrı iş parçacığında yapmak | Önbellekten sonra gereksiz karmaşıklık; önbellek yetmezse bekleme listesinde |
| Kişi başına hız sınırını veri tabanında tutmak | Yeni bir tablo ya da kapsam dışı bir işlev gerekirdi; korunan şey sürecin işlemcisidir |
| `document` sütununu metin ya da `json` olarak tutmak | Motorun `jsonb` sorgularını (ör. `project.packages` okuma) kaybettirir; sıra gereken yerde zaten dizi kullanılır |
| Yönetici rolünü `project_manager` adıyla bulmak | Kural 1 |
| Kayıt girildikten sonra da geri almak | Kayıtlar tanım sürümüne bağlıdır (`record.definition_version_id`); tanımsız projede kayıt anlamsız kalırdı |

## Bu parçada olmayanlar

- Projeye davet ve üyelik (3d); taraflar: tanımdaki `project.parties` boş, `party` tablosuna satır yazılmaz. Tanımdaki `project.parties` ile `party` tablosundan hangisinin kaynak olduğu 3d'de karara bağlanır.
- İş 4 yetki katmanı: kurma ve geri alma yetkisi yalnız hesap sahibindedir; İş 4'te de öyle kalır (karar 0014 §14).
- Kurulu projeye sonradan paket eklemek, paket kaldırmak, modül çıkarmak ve paket sürümü yükseltmek (bekleme listesinde).
- Müşterinin kendi paketleri ve `package` tablosunun kullanımı.
- Proje dillerinin seçimi: her proje sabit `tr` ve `en` ile kurulur (bekleme listesine önerilen satır).
- Firma hesabı ve proje sayı sınırlarının değişmesi (ayrı parça, karar 0011 "Sonradan karara bağlananlar" 4).

## Bilinen sınırlar

- Önbellekte olmayan bir kümenin ilk istenmesi ana iş parçacığını bir kez 200 ile 300 ms meşgul eder. Kümeler açılışta doldurulur, retler de saklanır, kişi başına hız sınırı vardır; katalog büyüyüp çok farklı küme istenirse ölçülür ve gerekirse hesap ayrı iş parçacığına taşınır (bekleme listesi).
- Kişi başına hız sınırı süreç belleğindedir: sunucu yeniden açılınca sıfırlanır, birden çok sunucu kopyasında kopya başına sayılır.
- Tanımdaki `project.name` kurulum anındaki adın kopyasıdır; proje adı sonradan değişirse tanımdaki ad eski kalır. Ad değiştiren uç nokta geldiğinde ele alınır.
- Yayımlanmış bir paketi depodan kaldırmanın yolu yoktur: kilit satırı silinemez ve klasörü olmayan paketle sunucu açılmaz. Gerekirse kilit dosyasına "kaldırıldı" işareti tasarlanır.
- (4-4c'den beri bir proje aynı anda en çok bir bağlantı, bütün değişiklikler birlikte en çok üç bağlantı kullanır; karar 0018 §3.) Bir kişi aynı anda çok sayıda kurulum ya da geri alma isteği gönderip hepsi projenin kilidini beklerse, ortak bağlantı havuzunu (10 bağlantı) en çok 5 saniye doldurabilirdi. Bugün satırı uzun tutan bir yol yoktur; kayıt yazan ilk iş (İş 5) kişi başına aynı anda tek isteğe indirir (`docs/05-faz1-is-listesi.md`).
- Katalog sunucu yeniden açılarak değişirse, eski bir isteğin tekrarı bilinmeyen kimlik yüzünden 400 alabilir.
- Kurulum `record_change` yazmaz (§5); rol değişikliğinin izi yama satırının `impact` alanındadır (`rolesGranted`, `rolesCleared`).
- 200 düzeyden derin iç içe bir değer taşıyan tanımın kurulum yamasını `applyPatch` reddeder (karar 0006 sınırı); böyle bir paket kurulamaz ve sunucu hatası sayılır.
- `deepFreeze` yalnız JSON ağacı içindir: döngüde yığın taşar, birkaç yerden paylaşılan parçayı her yerinden yeniden gezer.
- Yönetici rolü ölçütü şemada "PROPOSED" işaretli `manage_users` alanına dayanır (§6).
- Bir projede en çok 5 kurulum yapılabilir ve beşincisi geri alınamaz (proje sahibinin onayladığı 3. iş kararı). Farklı paket gereken projede tek yol yeni bir projedir; proje silme ya da arşivleme yolu henüz yoktur, bu yüzden firma hesabının proje hakkından biri o projede kalır.
- Sahiplik devri (karar 0011 "Sonradan karara bağlananlar" 2): kurulumu yapan kişi sonradan hesap sahipliğinden çıkarılırsa projedeki yönetici rolü kalır; aynı kişi "sahip olmayan etkin üye" sayıldığı için yeni sahip kurulumu geri alamaz (`install_in_use`). Bu parçada kod gerekmez; sahiplik devrinin yapılacağı işte (3d) sahiplikten çıkarmada projelerdeki rolün ne olacağı kararlaştırılır (güncellenecek dokümanlarda 0011 notu).
- Kayıt yazımı ile geri alma yarışını veri tabanı kendiliğinden önlemez; koruma, yazan her yolun proje satırını `for share` ile kilitlemesine bağlıdır (§5 madde 4, karar 0011 §4). Bugün kayıt yazan uç nokta yoktur. Kural `db/tests/install-lock.test.ts` içinde iki yönde sınanır; kayıt yazan ilk işin (İş 5) kabulü, kendi yazma yoluyla aynı yarışın testini ister.
- Üç durumu 4-5a'dan beri veri tabanı da engeller (`app_install_set_definition`: `invalid_install`, `invalid_revert`): kurulu projeye ikinci kurulum, geçerli olmayan bir kurulumun geri alınması ve arşivli projede kurulum ya da geri alma. Kişiye anlaşılır cevabı yine işleyici verir: önceden, `app_project_install_lock`'ın kilit altında döndürdüğü durum ve geçerli tanıma bakar (`already_installed`, `install_not_current`, `project_archived`); 3c-3'ün testleri üçünü de sınar.
- 3d'ye not: üye ekleyen ya da pasife alan işlevler kilit sırasına uymalı (hesap, sonra proje satırı); yoksa geri almanın `in_use` denetimiyle eşzamanlı bir üye ekleme arasında yarış olur.
- Projeye sürekli yazan kişiler varken geri alma (ve kurulum) yalnız o an süren yazmaları bekler; sonra gelen yazma öne geçemez (4-4c, karar 0018; öncesinde yazarların `for share` kilitleri üst üste biner ve bekleme bitmeyebilirdi). Beklemenin sınırı vardır: kilit tek bir deyimle (`app_project_install_lock`) alınır ve havuzun `statement_timeout` süresi (5 saniye, karar 0010 §10) deyimin toplam süresini sayar; aşılınca istek 503 `service_busy` alır, hiçbir şey yazılmaz ve yeniden denenebilir. `lock_timeout` bu iş için kullanılmaz, çünkü her kısa beklemeyi ayrı sayar. Beklerken hesap satırı da tutulduğu için aynı firma hesabında proje açma en çok bu süre kadar bekler.
- `canRevert` ölçümü yalnız `operation` ve `record_change` büyüklüğünde yapılır; aynı anda çok kullanıcılı yük ölçülmez (karar 0009 "Açık kalan").

## Ne ters gidebilir

| Risk | Tasarımın cevabı |
| --- | --- |
| İki sekmeden aynı anda kurulum: iki sürüm 1 ya da iki kurulum yaması | Proje satırı kilidi ve kilit altında `current_definition_id` denetimi; `unique (project_id, version_no)` son güvence; eşzamanlılık testi |
| Çift tıklama ya da ağ tekrarı ikinci kurulum yazar ya da yanlış cevap alır | İstemcinin ürettiği kurulum kimliği `definition_patch.id`; aynı kişi, aynı kimlik ve aynı küme 200; küme farklıysa 409; kurulu projede ön denetim tekrarı 409'a çevirmez (B.4) |
| Kurulum yarıda kalır: sürüm yazılmış, rol verilmemiş | Hepsi tek işlem; rol işlevi başarısızsa işleyici hata döner ve her şey geri alınır; hata kancalı test |
| Başka firma hesabının projesine kurulum ya da geri alma | `beforeScope` oturuma göre süzer, kapsam `app_project_access` ile 404; işlevler sahibi kendileri denetler; test |
| İşleyici ya da ileride başka bir yol rol işlevini kurulum dışında kullanır | İşlev aynı işlemde aynı kişinin yazdığı kurulum yamasına bağlıdır; yalnız hesap sahibine çalışır; bozma testi 10 |
| Sahip olmayan biri işlevleri çağırıp hesap ya da proje satırını kilitler | İki geçişli düzen: kilitsiz karar, sonra kilit; bozma testi 15 |
| Sahiplik ya da hesap durumu denetimle rol yazma arasında değişir; ileride hesabı ve projeyi kilitleyen yollarla kilitlenme | İkinci geçişte önce hesap satırı `for share`, sonra proje satırı; "önce hesap, sonra proje" kuralı karar 0011 §4'e yazılır; bozma testi 16 |
| Kurulum ile öbür sekmedeki geri alma yarışır, kod tanımsız bir dala düşer | Önbellekteki değer her durumda alınır; değer yoksa 409 `state_changed`; yarış testi; bozma testi 18 |
| Beşinci kurulum geri alınınca proje kalıcı olarak kurulamaz ve boş kalır | Son hakta geri alma yok (`revert_limit_reached`, `canRevert` yanlış); ekran kalan hakkı gösterir; proje sahibinin onayladığı 3. iş kararı; bozma testi 17 |
| `canRevert` her proje sayfasında büyük tabloları tarar | Üst satıra bağlı tablolar sorgulanmaz; kalan sorgular dizinli ve ilk engelde durur; 0009 üç dizin ekler; ölçüm testi ve `EXPLAIN` denetimi; bozma testi 20 |
| Kilit dosyası güvencesi sürekli tümleştirmede sessizce çalışmaz | Ayrı adım ve `git fetch`; başvuru yoksa denetim düşer; betik testi; bozma testi 21 |
| Önbellek olağan kümeleri çıkarır ya da belleği şişirir | Sabit bölme hiç çıkarılmaz; başarı bölmesi boyutla (8 MiB) ve LRU ile, ret bölmesi 256 girdiyle sınırlı; yama tanımla nesne paylaşır |
| Rol işlevlerinin beklenmeyen bir sonucu kullanıcıya anlamsız bir hata gösterir | Her sonucun HTTP kodu, hata kodu ve iletisi §6 tablosunda; sözleşme bozulması 500 ve `error` günlüğü |
| Rol adının koda yazılması (kural 1) ya da paket değişince yöneticisiz proje | Rol şemadaki alanlardan bulunur; liste boşsa 422 `no_admin_role`, hiçbir şey yazılmaz; uydurma rol kimlikli testler |
| Rol sırası SQL ve TypeScript'te farklı çıkar, karşılaştırma yanlış düşer | İki tarafta kod noktası sırası (`collate "C"`); `_` içeren çiftle test |
| İstemcinin paket sırası sonucu değiştirir | Küme katalog sırasına dizilir; önbellek anahtarı da bu sıradır; bozma testi 9 |
| Gereksinimi eksik ya da çakışan paket kısmen kurulur | `composeProject` bütün sorunları birlikte verir; yazma ancak birleştirme ve doğrulama başarılıysa başlar; testler satır sayısının sıfır kaldığını sınar |
| Kayıt ya da başka veri girilmiş projede geri alma onları sahipsiz bırakır | Proje tabloları katalogdan sınıflandırılır; sınıfsız tablo testi düşürür; engelleyen tabloda tek satır 409; o sırada yazılan satıra karşı yazan yolların `for share` kuralı ve yarış testi (§5 madde 4) |
| Gevşetilen kısıt başka bir yamanın sürümsüz geri alınmasına izin verir | Tetikleyici sonucu boş geri almayı yalnız tabanı boş kurulumun geri alınmasına daraltır (`QK013`) |
| Birden çok hesap sahibi geri almayı imkânsız kılar | Hesap sahiplerinin üyelik satırları engellemez; test |
| Geri almadan sonra üyelerde var olmayan roller kalır | Geri alma bütün üyelerin `role_keys` değerini aynı işlemde boşaltır; tanım doluyken işlev çalışmaz |
| İstekteki paket kimliğiyle dosya yolu kurma (`../`) | Kimlik yalnız bellekteki katalogda aranır; istek sırasında dosya okunmaz; desen denetimi |
| Sürekli istekle ana iş parçacığını meşgul etmek | Önbellek (istek başına iş milisaniye düzeyi), kurulu projede hesapsız 409, kişi başına saatte 20 istek |
| Kur ve geri al döngüsüyle silinemeyen depolamayı şişirmek | Proje başına 5 kurulum; firma hesabı başına yaklaşık 25 MB üst sınır |
| Aynı sürüm numarasıyla değişmiş paket içeriği fark edilmeden kurulur | Kilit dosyası, sürekli tümleştirme denetimi ve açılışta karşılaştırma; uyuşmazlıkta sunucu açılmaz |
| Çok büyük tanım veri tabanını ve cevabı şişirir | 2 MiB üst sınırı; cevaplar tanımı taşımaz; proje sayfası yalnız `project.packages` alanını okur |
| Doğrulama ayrıntısı istemciye ya da günlüğe tanım içeriği sızdırır | İstemciye yalnız kod ve katalog kimlikleri; günlüğe kod ve yer, en çok 20; tanım ve yama yazılmaz |
| Kaydedilen yama saklanan sürümü üretmez (yeniden oynatılamaz) | Önbellek doldurulurken `applyPatch` sonucu birleştirilmiş tanımla karşılaştırılır, farklıysa küme ret olarak değil sunucu hatası olarak kalır; saklanan yamayı yeniden oynatan test |
| `jsonb` anahtar sırasını değiştirir, liste sırası bozulur | Nesne anahtar sırası anlam taşımaz kuralı; API sırayı katalogdan kurar; testler küme karşılaştırır |
| `beforeScope` genişlemesi başka rotalarda kapsamı atlatır | Kısa devre yalnız hata cevabı döndürebilir, hiçbir şey yazamaz; kayıtlı rota testi ve kısa devre testleri; ayrı denetlenen adım (3c-3a) |

## Proje sahibinin onayladığı iş kararları

Üçü de 21 Aralık 2026'da önerilen A seçeneğiyle onaylandı; B seçenekleri vazgeçilen seçenek olarak kalır (`docs/acik-kararlar.md`, kararlar 24, 25, 26).

1. **Veri girildikten sonra kurulum geri alınabilsin mi?** (onaylandı: A)
   - A (önerilen, onaylandı): Hayır. Geri alma yalnız projede kayıt yokken çalışır; sonradan yanlış paket fark edilirse modül çıkarma (ileride) kullanılır.
   - B (vazgeçilen): Evet; kayıtlar arşive alınır. Bugün arşivleme düzeneği olmadığı için ayrı bir tasarım gerektirir.
2. **Boru paketi seçilince gerektirdiği Ortak ve Kaynak kendiliğinden seçilsin mi?** (onaylandı: A)
   - A (önerilen, onaylandı): Evet; işaretleri de kaldırılamaz ve nedeni yanında yazar.
   - B (vazgeçilen): Hayır; kişi kendisi seçer, eksikse kurulumda hata iletisi çıkar.
3. **Bir projeye en çok kaç kez paket kurulabilsin ve son kurulum geri alınabilsin mi?** (onaylandı: A) Her kurulum silinemeyen bir kayıt bırakır; sınırsız kur ve geri al, veri tabanını boşuna büyütür.
   - A (önerilen, onaylandı): En çok 5 kurulum; beşinci kurulum geri alınamaz. Ekranda kalan hak görünür. Böylece proje hiçbir zaman "kurulamaz ve boş" kalmaz; farklı paket gerekirse yeni proje açılır.
   - B (vazgeçilen): Sınır yok ya da çok daha yüksek bir sayı (örneğin 20); son kurulum da geri alınabilir. Kişi başına saatteki istek sınırı (20) yine kalır. Daha esnektir, ama kötüye kullanımda veri tabanı daha çok büyür; yüksek bir sayıya da ulaşan proje yine kurulamaz kalabilir.

## Açık sorular

Yok. İlk taslağın yedi sorusu şöyle kapandı: kural 5 (§5, "Kural 5 ile bağ"); kısıtların gevşetilmesi (§5, tetikleyiciyle daraltılmış A seçeneği); ölçüt 4'ün yorumu (aşağıda ve `docs/05` notu); `package` tablosu (§1, `docs/04` notu); kapsamdan önce hesap (§3a); taraflar (3d'ye, "Bu parçada olmayanlar"); proje dilleri (sabit `tr` ve `en`, bekleme listesine önerilen satır).

**Ölçüt 4'ün yorumu.** 3c'de kurulum yalnız tanımsız projeye yapılır; bu yüzden "projede zaten bulunan kimlik", aynı kurulumda katalog sırasında daha önce kurulan paketin getirdiği kimlik demektir. Üretim kataloğunda çakışma olmadığı için ölçüt uydurma bir test paketiyle sınanır. Kurulu projeye sonradan paket ekleme gelince ölçüt orada yeniden sınanır.

## Birinci denetimden sonra değişenler

| Bulgu | Nerede | Ne değişti |
| --- | --- | --- |
| Y1 | §3 B, §3a, Parçalar (3c-3a) | `beforeScope`'un yeni imzası (`tokenHash`, `userId`, `projectId`, `input`; `ok: false` ile kısa devre, `runScope` çağrılmaz), kural metni, testleri; ayrı denetlenen adım |
| Y2 | §3 (önbellek, hız sınırları), B.4, C.4 ile C.6, §10, Bilinen sınırlar | Paket kümesine göre önbellek (anahtar katalog sırası; ad kilit altında okunan değerle); kurulu projeye hesapsız 409; kişi başına saatte 20 istek (süreç belleğinde); proje başına 5 kurulum (var olan satırlardan sayım); eşzamanlılık sınırı ve `service_busy` kaldırıldı; `project_changed` kaldırıldı |
| Y3 | §5 madde 4, Testler | `INSTALL_TABLE_CLASSES`: her proje tablosu "kurulumun yazdığı" ya da "geri almayı engelleyen"; katalogdan okuyan sınıflandırma testi; tablo başına engelleme testi |
| Y4 | §5 "Veri tabanı değişikliği", Testler | `definition_patch_install_rules` tetikleyicisi ve `QK013`; sonucu boş geri alma yalnız kurulumun geri alınması |
| O1 | §6 tablo ve "Korumanın asıl kaynağı", §3 C.11, §5 madde 6 ve 8, Gerekçe | İşlevler yama kimliği alır ve aynı işlemde aynı kişinin yazdığı yamaya bağlanır; iki geçişli kilit; `not_found`/`forbidden` ayrımı; `QK012`; gerekçe metni düzeltildi |
| O2 | §6 "Sıra", Testler | `collate "C"` ve `_` içeren çiftle test |
| O3 | Bağlam, §1 katalog sırası, §3 A, §7, Testler | İstenen kimlikler katalog sırasına dizilir (`canonicalPackageSet`) |
| O4 | Bağlam, §4 | `EMPTY_INSTALL_BASE` `groupings` ve `lists` taşımaz; yamada `remove` olmadığı sınanır |
| O5 | §5 madde 4, §6 tablo, Testler | Hesap sahiplerinin üyelikleri geri almayı engellemez; denetim `app_project_uninstall_roles` içinde |
| O6 | §3 C.3, §5 madde 2, §7 | Tekrar istekte küme ve `installId` karşılaştırılır; geri alınmış kurulumun tekrarı 409 `install_reverted` |
| O7 | §1, Testler, Parçalar | `packages/catalog.lock.json`, `pnpm packages:lock`, `pnpm check:packages`, açılışta karşılaştırma; bu parçada |
| O8 | §11, §7, §9, Testler, güncellenecek dokümanlar | "Nesne anahtar sırası anlam taşımaz" kuralı (`docs/03` ile çelişki bulunmadı, oraya yazılacak); API `project.packages`'ı katalog sırasıyla döndürür |
| O9 | §3 B.3, C.1, §6 | Tek yüklem `isAccountOwner`; iki yolun aynı kararı verdiği test |
| D1 | Bağlam, §6, Bilinen sınırlar | `manage_users`'ın "PROPOSED" olduğu ve İş 4'e bağlılık |
| D2 | §6 ölçüt, Testler | Ölçüte `party_scope = "all"` eklendi |
| D3 | §6 tablo, Testler | Pasif üyelik: değiştirilmez, `member_inactive` (3d-1'de değişti: satır etkinleşir, §6 "Değişiklik") |
| D4 | §6, güncellenecek dokümanlar | Karar 0011 satır 29'a not |
| D5 | §5 madde 7, Testler | `source_ref` ile tam bir eşleşme şartı ve testi |
| D6 | §1 | Docker notu; açılışta her paketin kapanışıyla birleştirme ve doğrulama |
| D7 | §3 C.8, §5 madde 6, §8 | `impact.rolesGranted`, `impact.rolesCleared`; günlükte de |
| D8 | §3 | Sınır düzeneği kaldırıldığı için konu kalmadı |
| Bozma testleri | Testler, "Bozma testleri" 6 ile 15 | Denetçinin on eksik senaryosu eklendi |
| Açık sorular | Açık sorular, §5, §3a, §1, Bu parçada olmayanlar, güncellenecek dokümanlar | 1, 2, 3, 5, 6 karara işlendi; 4 3d'ye; 7 sabit `tr`/`en`, bekleme listesine önerilen satır |

Kabul edilmeyen bulgu yoktur. Tek ayrım: denetçi Y2(a) için ad yerine yer tutucuyla birleştirilmiş tanımın istek başına yalnız adı değiştirerek kullanılmasını önerdi; taslak bunu, doğrulayıcının adı yalnız şemayla denetlediği (`validator/project.ts`'te ad kullanılmıyor) ve veri tabanındaki adın her zaman şemaya uyduğu gerekçesine ve bunu sınayan bir birim testine bağladı; istek başına yeniden doğrulama yapılmaz.

## İkinci denetimden sonra değişenler

| Bulgu | Nerede | Ne değişti |
| --- | --- | --- |
| Y-B1 | §3 "Proje başına" ve "Son hakkın kuralı", §5 madde 3, §7 (`remainingInstalls`, `canRevert`), §9, Testler, Bilinen sınırlar, iş kararları 3 | Beşinci kurulum geri alınamaz (409 `revert_limit_reached`, `canRevert` yanlış, iki dilde ne yapılacağını söyleyen ileti); ekranda kalan hak; proje sahibine üçüncü iş kararı olarak iki seçenekle soruldu |
| Y-B2 | §3 B.4, C.4, §9, Testler | Önbellekteki değer kurulu projede de alınır, yalnız hesap atlanır; kapsamda proje kurulu değil ve değer yoksa 409 `state_changed`; yarış testi |
| Y-B3 | §5 madde 4, §5 "Veri tabanı değişikliği" (dizinler), §7 `canRevert`, §10 ölçüm, Testler | Üçüncü sınıf "üst satıra bağlı" (yabancı anahtarı katalogdan sınanır, sorgulanmaz); sorgular sabitten üretilir, sırayla ve ilk engelde durarak; 0009'da `invitation`, `definition_patch`, `operation` için `(project_id)` dizini; `canRevert` hangi durumda hangi sorguları çalıştırdığıyla yazıldı; 100 ms ve `EXPLAIN` ölçüm testi |
| Y-B4 | §1 kilit dosyası, güncellenecek dokümanlar, bozma testi 21 | Sürekli tümleştirmede `git fetch --no-tags --depth=1 origin main` ve ayrı `check:packages` adımı; `pnpm check` zincirinde; "başvuru yok" düşer, "dosya yok" atlanır; `push` olayındaki etkisizlik yazıldı; betik testi |
| O-B1 | Bağlam, §3 C.2, §5 madde 1, §6 (yeni `app_project_install_lock`, iki geçiş, kilit sırası kuralı), güncellenecek dokümanlar, bozma testleri 15 ve 16 | İkinci geçiş önce hesap satırı `for share`, sonra proje satırı `for no key update`; "önce hesap, sonra proje" kuralı karar 0011 §4'e; uygulama rolü hesabı kilitleyemediği için kilitleri üçüncü bir işlev alır |
| O-B2 | §6 "İşlev sonuçlarının cevabı", §7, §9, Testler | Her işlev sonucunun HTTP kodu, hata kodu ve iki dilde iletisi; `member_inactive` 409; sözleşme bozulması 500 ve `error` günlüğü |
| O-B3 | §3 önbellek | Sabit bölme (açılış kümeleri) çıkarılmaz; başarı bölmesi 8 MiB boyut tavanı ve LRU; ret bölmesi 256 girdi, `{ internal: true }` de saklanır; yama tanımla nesne paylaşır ve test edilir |
| O-B4 | §6 "Korumanın asıl kaynağı", Bilinen sınırlar, güncellenecek dokümanlar (0011 ve 3d notu) | Sahiplikten çıkarılan kişinin yönetici rolünün kaldığı ve geri almayı engellediği yazıldı; karar 3d'ye bırakıldı |
| O-B5 | §1 | `packages:lock` yalnız ana dalda bulunan satırları korur, dalda eklenenleri yeniden yazar; katalog ve önbellek `createApp`'e bağımlılık olarak verilir |
| O-B6 | §3 "Kişi başına" | Tavan dolunca son isteği en eski olan girdi atılır; sınırın önbellekten sonraki asıl işi ve 429'un görünürlükten önce döndüğü yazıldı |
| D-B1 | §6 "Sıra", §1 katalog araması, §3 "İstek başına iş", Testler | Sıralama ifadesi düzeltildi (ASCII kimlikler); katalog `Map`, `constructor`/`__proto__` 400; ad işlemi yolla bulunur; 480 baytlık pay; sığ kopya ve kayan sayı işaretleri açıklandı |
| D-B2 | §5 "Veri tabanı değişikliği", Testler | Tetikleyici okumalarında açık `project_id = new.project_id`; güncelleme yoluyla oluşturulamazlık testi; gövdelerde `execute` sözcüğü yok |
| D-B3 | §5 maddeler 2, 3 ve 6, §9, Bilinen sınırlar | Geri almada her `definition_patch` kimlik çakışması 409 `conflict`; iki `not_found`'un bilinçli olduğu; eksik iletiler; `rolesCleared` etkin ve pasif satırları aynı koşulla sayar; 3d'ye kilit sırası notu; Y-B1 ve O-B4 bilinen sınırlarda |
| Bozma testleri | Testler, "Bozma testleri" 15 ile 21 | 15 iki satıra genişletildi; 16 ile 21 eklendi |

Kabul edilmeyen bulgu yoktur. Bulguların hepsi depoda doğrulandı: `actions/checkout` derinlik vermiyor ve sürekli tümleştirme `pnpm check`'i çağırmıyor; `operation`, `definition_patch` ve `invitation` tablolarında proje kimliğiyle başlayan dizin yok; 0008 ikinci geçişte hesap satırını kilitliyor; üst satıra bağlı yedi tablonun bileşik yabancı anahtarları `0004` ve `0005`'te. Tek ayrım O-B1'in uygulanışında: denetçi rol işlevlerinin ikinci geçişte hesap satırını kilitlemesini önerdi; uygulama rolü `account` üzerinde yetki taşımadığı için işleyici hesap kilidini proje kilidinden önce alamaz, bu yüzden "önce hesap" sırası kapsamın ilk çağrısı olan yeni `app_project_install_lock` işleviyle sağlandı (rol işlevleri aynı kilitleri aynı sırayla yeniden alır, bu etkisizdir).
