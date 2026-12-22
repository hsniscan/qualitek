# 0018: Yazma sırası ve bekleyen yazma

Durum: tasarım denetimi kapatıldı, kodlandı, kod denetimi bekliyor (22 Aralık 2026). Parça 4-4c (`docs/05`, İş 4). İş 5'in ilk kayıt rotasından önce biter.

## Bağlam

Kayıt yazan her rota proje satırını `for share` ile kilitler; üyeyi, rolü ya da kurulumu değiştiren yol aynı satırı `for no key update` ile ister (karar 0011 §4, karar 0014 §11). Kilit doğru çalışıyor, ama 4-4b'nin denetimi yük altında iki sınır ölçtü:

1. **Açlık.** Yazanların kilitleri birbirini beklemez ve üst üste biner. Dört kişi aralıksız 200 ms'lik yazmalar yaparken üye çıkarma 12 denemede ve 60 saniyede tamamlanamadı.
2. **Havuzun dolması.** Kilit bekleyen yazma, sunucunun 10 veri tabanı bağlantısından birini en çok 5 saniye tutar. Kilitli bir projeye 30 yazma gelince başka firmanın 61 okumasından 29'u düştü.

Kabul ölçütleri (`docs/05`, İş 4):

- Dört ayrı kişi aralıksız yazarken (her yazma 200 ms) üye çıkarma en çok 3 denemede ve 15 saniyede biter.
- Kilitli projeye gelen yazmalar başka firmanın okumalarını düşürmez.

Tasarım denetimi iki ölçüt daha ekledi, çünkü ilk taslak açlığı ters çeviriyordu (yazan giremiyordu) ve değiştirenler için bütün firmalara tek sıra koyuyordu:

- Aynı projede üç değiştiren durmadan çalışırken yazan girer.
- Bir firmanın değişiklik yığını öteki firmanın değişikliğini bekletmez.

## Karar

### 1. Proje başına sıralı kilit

Satır kilidinin yanına, ondan **önce** alınan bir danışma kilidi (advisory lock) eklenir. Kodda adı "turn", yani projenin sırasıdır. Bu kilit sıralıdır: bekleyen bir değiştiren varken yeni yazan içeri girmez, yani değiştiren yalnız o an sürmekte olan yazmaları bekler.

| Yol | Hesap satırı | Danışma kilidi | Proje satırı |
| --- | --- | --- | --- |
| Kayıt yazan rota | Hiç | Paylaşımlı, denemeyle (§2) | `for share` |
| Kişi, davet, taraf (`app_people_lock`); rol (`app_definition_lock`, onun içinden) | `for share` | Tekil | `for no key update` |
| Kurulum ve geri alma (`app_project_install_owner`) | `for share` | Tekil | `for no key update` |
| Davet kabulü (`app_invitation_accept`) | `for share` | Tekil | `for no key update`, sonra davet |
| Firma hesabından çıkarma (`app_account_person_remove`) | `for no key update` | Etkilenen her proje için tekil, **anahtar sırasıyla**, hepsi birden | Aynı projeler, kimlik sırasıyla, `for no key update` |
| Yalnız hesap satırını kilitleyenler | Değişmez | Hiç | Hiç |

- **Yeri:** hesap satırından sonra, proje satırından önce. Başa konsaydı firma hesabından çıkarmayla kilitlenirdi: o yol hangi projelerin etkilendiğini ancak hesabı kilitledikten sonra bilir.
- **Anahtar** tek yerde hesaplanır: `app_project_lock_key(p_project_id uuid) returns bigint`, sabit tohumlu `uuid_hash_extended`. İki projenin anahtarı çakışırsa birbirini boşuna bekler, veri bozulmaz; anahtar sırası, çakışmada bile kilitlenmeyi önler. Uygulama rolü bu işlevi çalıştırabilir, çünkü yazanın kilidini sunucu ister (§2). İşlev `SECURITY DEFINER` değildir, tablo okumaz, kilit almaz ve projenin var olup olmadığını söylemez; gerekçesi izin listesindedir (`db/tests/helpers/exposure.ts`).
- **İşlem düzeyindedir** (`pg_advisory_xact_lock`), işlemle birlikte biter; oturum düzeyindeki biçimi kullanılmaz, çünkü havuzdaki bağlantı kilidi sonraki isteğe taşırdı.
- **Satır kilitleri kalır.** Doğruluk onlara dayanır; danışma kilidi yalnız sırayı verir. Onu almayı unutan bir yol yarış açmaz, yalnız açlığa döner. `0019`'un tetikleyicileri de satır kilidini kullanmayı sürdürür.
- **Aynı işlemde ikinci kez istemek beklemez** (`app_definition_lock`, sonra `app_definition_activate`). Yükseltme yine yasaktır: paylaşımlı kilidi tutan kayıt rotası değiştiren işlev çağıramaz (karar 0014 §11, 2. kural).
- Her kilit ayrı deyimdir; kilitten sonraki yeniden okuma bugünkü gibi yeni görüntüyle yapılır (`READ COMMITTED`, `QK012`).
- **Birden çok projeyi kilitleyen çıkarma, beklemeleri toplar.** Kilitler sırayla beklenir: süre, proje başına o an süren bir yazma kadardır ve toplamı deyim sınırına (5 saniye) sığmalıdır. Denetimde 10 projede ikişer yazanla ölçüldü: 200 ms'lik yazmada 1,1 ile 1,6 sn, 500 ms'de 2,6 ile 3,8 sn, 1 saniyelik yazmada üç denemenin üçü de süre aşımıyla (503) bitti.

Dört işlev tek göçte (`0022_project_turn.sql`) son hallerinden yeniden tanımlanır; kilit satırları dışında gövdeleri değişmez. Bu dört işlevi yeniden yazan başka bir göç aynı anda yazılmaz.

### 2. Yazan, bağlantı tutarak beklemez

Kayıt yazan kapsam danışma kilidini **denemeyle** ister (`pg_try_advisory_xact_lock_shared`). Bekleyen ya da tutan bir değiştiren varsa deneme hemen "hayır" der. O zaman işlem geri alınır, bağlantı havuza döner, istek sunucunun belleğinde kısa bir süre bekler ve baştan dener. Kodu `db/src/project-turn.ts` içindedir.

1. Kapsam açılır, kişi projeye girebiliyor mu diye sorulur. Giremeyen 404 alır, hiçbir kilit denenmez.
2. Kapsam ayarlarıyla aynı deyimde kilit denenir; fazladan gidiş geliş yoktur.
3. Alınamadıysa: geri al, bağlantıyı bırak, bekle (25 ms'den başlar, ikiye katlanır, en çok 200 ms, küçük rastgele payla), 1'den başla.
4. Alındıysa proje satırı `for share` ile kilitlenir ve her şey bugünkü gibi yeniden okunur; işleyici bir kez çalışır.
5. Toplam bekleme 5 saniyeyi geçerse istek 503 `service_busy` ve `Retry-After` alır, hiçbir şey yazılmamıştır. Sınır, eskiden satırı bekleyen deyiminkiyle aynıdır.

**Uzun süre reddedilen yazan sıraya girer.** Deneme sıraya girmez: tutan ya da bekleyen bir değiştiren hep varsa cevap hep "hayır"dır. Denetimde aynı projede üç değiştiren durmadan çalışınca 20 yazmanın 20'si reddedildi. Bu yüzden yazan yaklaşık 500 ms reddedildikten sonra, boş yer varsa, denemek yerine veri tabanında sıraya girer (`pg_advisory_xact_lock_shared`) ve en çok kalan süre kadar (`lock_timeout`, yalnız bu deyim için) bekler. Sırada bekleyen bir bağlantı tutar, onun için yer sayısı azdır: **proje başına 1, süreç başına 2**. Yer, bağlantıdan önce alınır ve kilit gelince hemen bırakılır; iş sürerken tutulmaz. Yer yoksa yazan beklemeden denemeyi sürdürür.

- Bekleyen yazma sayısının bağlantı havuzuna etkisi kalmaz: 30 bekleyen istek, her biri birkaç milisaniyelik denemeler yapar ve en çok biri sırada bağlantı tutar.
- `beforeScope` ve gövde doğrulaması yinelenmez; yinelenen yalnız kapsamın açılışıdır. Proje kilidi için işleyici hiçbir zaman iki kez çalışmaz. (İş 5'in kendi kuralı ayrıdır: kilitlenecek kayıt kümesi büyürse işlem baştan başlar, karar 0014 §11.)
- Beklerken projeden çıkarılan kişi bir sonraki denemede 404 alır.
- Bekleme `runInProjectScope` içindedir; rota yazarı bir şey yapmaz. Yeni hata sınıfı `ProjectBusyError`, `app.onError` içinde 503 olur ve `warn` günlüğüne yalnız rota yazılır.
- Bekleme süresi, sıraya girme zamanı ve "reddedildi" bildirimi `runInProjectScope`'un isteğe bağlı son argümanıdır (`ProjectWait`). Sunucu onu vermez; testler verir: yeni yazan veri tabanında beklemediği için "bekliyor mu" sorusu ona sorulamaz, bildirim beklenir.
- Sunucu kapanırken bekleyen yazma, kapanmış havuzdan bağlantı ister. Bu hata "veri tabanına ulaşılamıyor" sayılır ve 503 olur (`apps/api/src/db-error.ts`, `pg_pool_ended`).
- Bekleyen yazmaların kendi arasındaki sırası korunmaz: sonra gelen önce girebilir. İki yazmanın çakışmasını İş 5'in `version` denetimi yakalar.
- İstemci bağlantıyı kapatsa da bekleme sürer ve yazma yapılır; bu parçadan önce de böyleydi.

### 3. Değiştirenlerin bağlantı payı

Değiştiren, sıraya girebilmek için veri tabanında **bekler** ve o sürede bir bağlantı tutar. Uzun bir yazma sürerken aynı projeye ya da firma hesabına gelen çok sayıda üye değişikliği havuzu yine doldurabilirdi (denetimde ölçüldü: 30 değişiklikte başka firmanın 50 okumasından 17'si düştü). Bu yüzden kilit alan ve kayıt yazmayan her **yazan** istek önce bir yer ister (`apps/api/src/projects/change-slots.ts`):

| Sınır | Değer |
| --- | --- |
| Süreç başına aynı anda çalışan değişiklik | 3 |
| Anahtar başına aynı anda çalışan değişiklik | 1 |
| Anahtar başına bekleyen değişiklik | 20; fazlası beklemeden 503 |
| Yer bekleme süresi | 5 saniye; sonra 503 |

| İstek | Anahtar |
| --- | --- |
| Kişi, davet, taraf, kurulum ve geri alma; 4-6 ile rol değişikliği (`projectRoute`, yazan, kayıt türünde olmayan her rota) | Proje |
| Sahip ekleme ve kaldırma, firma hesabından çıkarma, proje açma | Firma hesabı |
| Davet kabulü (projesi davet okunmadan bilinmez), firma hesabı açma | Kişi |

- **Anahtarı meşgul olan atlanır:** sırada arkasındaki, başka anahtarlı değişiklik onu beklemez. Aynı projenin değişiklikleri veri tabanında zaten tek tek geçer; ikinci bir bağlantı tutmaları hiçbir şey kazandırmazdı. Tek sıra olsaydı bir projeye gelen 30 değişiklik başka firmanın tek değişikliğini 3 saniye bekletirdi, 60 değişiklikte onu hemen reddettirirdi (denetimde ölçüldü).
- **Yalnız yazan rotalar.** `GET /people` ve 4-6'nın etki sorusu (`app_role_removal`, kilit almaz) yer istemez.
- **Yer bağlantıdan önce istenir ve bir istek ikinci yer isteyemez.** Yer içinde ya da proje kapsamının içinde yer isteyen kod hata alır (`NestedSlotError`). Bu kural bellekteki yer ile veri tabanı kilidi arasında döngü kurulmasını önler: yeri olan yalnız veri tabanını bekler, veri tabanında bekleyen kimse yer beklemez.
- Proje rotasında yeri `projectRoute` kendisi ister; hangi rotanın isteyeceği `access` türünden çıkar (`locksForItself`), kilitte olduğu gibi. Proje dışındaki altı rota kendisi ister. Yazan her rotanın hangi anahtarla yer istediği elle yazılmış bir tabloyla sınanır (`apps/api/src/projects/busy.test.ts`); yeni rota oraya yazılmadan test geçmez.

Sayılar tek sabittedir (`CHANGE_SLOTS`, `PROJECT_WAIT`, `QUEUE_PLACES`). Sınırlar süreç başınadır, çünkü havuz da öyledir. En kötü durumda havuzun 10 bağlantısından 5'i beklemeye gider (3 değişiklik, sırada 2 yazan).

## Sonuçları

- Bir değiştiren beklerken o projeye **yeni** yazmalar da bekler. Eskiden geçerlerdi. Bekleme, o an süren en uzun yazma kadardır; değiştiren 5 saniyede vazgeçer.
- 5 saniyeden uzun süren bir yazma işlemi değiştireni düşürür ve o sürede yeni yazmaları durdurur. İş 5'in 1.000 kayıtlık yaması ve geri alması ile İş 8'in yüklemesi bu yüzden süresiyle ölçülür; sığmayan iş parçalara bölünür ya da kendi yolunu tasarlar. İki işin ölçütlerine yazıldı.
- Bir değişiklik en çok 5 saniye yer, sonra en çok 5 saniye kilit bekler; toplam 10 saniyeye çıkabilir.
- **Üç ayrı projede ya da firma hesabında aynı anda uzun bekleyen değişiklik varsa üç yer de dolar** ve başka firmanın değişikliği en çok 5 saniye bekler. Üçü de aynı firmanın projeleri olabilir: istek, projenin hangi firmaya ait olduğunu bağlantı almadan bilemez. Okumalar ve kayıt yazmaları etkilenmez.
- Yer, kişinin projeye girip giremediği sorulmadan verilir (o soru bağlantı ister). Projenin kimliğini bilen, giriş yapmış bir yabancı, proje o an kilitliyken sırasını 20 istekle doldurup değişikliklerini reddettirebilir; hiçbir şey okuyamaz ve yazamaz. Kilit yokken istekleri birkaç milisaniyede 404 ile biter.
- Kurulum isteği, saatlik 20 hakkından birini yer beklemeden önce harcar (`beforeScope`); yer gelmezse 503 alır ve hak geri verilmez.
- **Aynı kaydın satırını bekleyen yazmalar havuzu yine doldurur.** Bu parça yalnız proje kilidini bellekte bekletir. Denetimde ölçüldü: tek bir kaydın satırı 3 saniye kilitliyken o kayda gelen 30 yazmanın 20'si bağlantı alamadı, başka firmanın 60 okumasından 28'i düştü. Bugün kayıt satırı kilitleyen rota yoktur; İş 5'in ölçütüne yazıldı: kayıt kilidi de bağlantı tutarak uzun beklemez (kısa `lock_timeout` ya da `nowait`, geri al, aynı bekleyiciyle yeniden dene).
- Uzun süren çok sayıda **çalışan** (kilit beklemeyen) yazma ya da ağır okuma havuzu yine doldurabilir; kişi başına eşzamanlı istek sınırı bu parçada yoktur.
- Birden çok sunucu sürecinde sınırlar süreç başına ayrı sayılır. Doğruluk etkilenmez: sırayı veri tabanı verir.

### Ölçümler

Geliştirme makinesi, 10 bağlantılık havuz, HTTP üzerinden (22 Aralık 2026):

Dört ayrı kişi aralıksız 200 ms yazarken üye çıkarma: 10 denemenin 10'u ilk seferde, 150 ile 227 ms. Bu sırada 94 yazma geçti, hiçbiri düşmedi; bir yazma isteği işiyle birlikte ortanca 232, en çok 414 ms sürdü.

Bir proje 3 saniye kilitliyken:

| O projeye gelen | Sonuç | Başka firmanın okuması | Başka firmanın değişikliği |
| --- | --- | --- | --- |
| 30 yazma | 30 yazıldı | 58 geçti, 0 düştü; ortanca 11, en çok 49 ms | ölçülmedi |
| 30 değişiklik | 21 yapıldı, 9 hemen 503 | 54 geçti, 0 düştü; ortanca 11, en çok 19 ms | 12 ms |
| 60 değişiklik | 21 yapıldı, 39 hemen 503 | 54 geçti, 0 düştü; ortanca 10, en çok 33 ms | 16 ms |
| 30 değişiklik ve 30 yazma | 21 yapıldı, 9 hemen 503; 30 yazıldı | 63 geçti, 0 düştü; ortanca 10, en çok 47 ms | 16 ms |
| 30 yazma, kilit 6 saniye | 30'u 503 | 107 geçti, 0 düştü; ortanca 10, en çok 37 ms | 16 ms |
| 200 yazma | 200 yazıldı | 65 geçti, 0 düştü; ortanca 11, en çok 261 ms | 141 ms |

Aynı projede durmadan değişiklik ve dört yazan: yer sınırıyla (HTTP, 5 saniye) 3 değiştirenin 422 isteği ve 168 yazma geçti, düşen yok, yazma en çok 670 ms. Yer sınırı olmadan, veri tabanına doğrudan üç değiştirenle (birden çok sunucu gibi) dört ayrı yükte 20 yazmanın 20'si geçti, en çok 1.120 ms.

## Testler

Testler süreye değil sıraya bağlıdır: "beklemeye başladı" bilgisi uyuyarak değil `pg_locks` içinde (`granted = false`) görülür, "reddedildi" bilgisi bildirimden gelir (`db/tests/helpers/turns.ts`).

- **Sıra** (`db/tests/project-turn.test.ts`): dört ayrı kişi hiç boşluk bırakmadan yazar (biri, ancak ondan sonra başka biri başlayınca biter). Projeyi değiştiren on üç yolun her biri bu sırada çalışır: değiştiren beklemeye başladıktan sonra gelen hiçbir yazma ondan önce işini yapmaz.
- **Ters açlık:** üç değiştiren, biri hep ötekinin arkasında bekleyecek biçimde durmadan çalışır; yazan önce reddedilir, sonra sıraya girer ve kendisinden önce gelenlerin ardından yazar. Sıradaki yer sınırları (proje başına 1, süreç başına 2) ve yerin kilit gelince bırakılması ayrıca sınanır.
- **Kabul** (`apps/api/src/projects/write-order.db.test.ts`, HTTP üzerinden): dört kişi 200 ms'lik yazmalarla aralıksız yazarken biri çıkarılır, sonraki yazması 404 alır; kilitli projeye 30 yazma gelirken başka firmanın okumalarının hepsi geçer ve kilit açılınca 30'u da yazılır; kilitli projeye 30 değişiklik gelirken başka firma okur **ve değiştirir**, 21'i yapılır, 9'u hemen 503 alır; üç değiştiren ile dört yazan aralıksız çalışırken ikisi de ilerler.
- **Yer** (`change-slots.test.ts`, `busy.test.ts`): anahtar başına 1, meşgul anahtarın atlanması, sıra sınırı, süre, hatada yerin geri verilmesi, iç içe istek; yazan her rotanın anahtarı, okuyanın ve kayıt yazanın yer istememesi.
- `lock-paths.ts` her yolun danışma kilidini de söyler (yok, paylaşımlı, tekil); `scope-deadlocks.test.ts` `pg_locks` ile karşılaştırır ve işlem bitince hiçbirinin kalmadığını gösterir. Proje satırını kilitleyen her işlevin danışma kilidini de aldığı böyle sınanır.
- **Kilitlenme:** karar 0011 §4'teki bütün çiftler, danışma kilidinin arkasında buluşma da eklenerek yeniden. Çıkarmanın kilit sırası, anahtar sırası kimlik sırasının tersi olan dört projeyle sınanır.
- İşleyici yalnız bir kez çalışır; beklerken çıkarılan kişi 404 alır; süre dolunca 503 ve hiçbir şey yazılmamış; bellekte bekleyen istek bağlantı tutmaz; sıradaki beklemenin süre ayarı işe geçmez.
- `READ COMMITTED` dışındaki düzeyde kapsam ve işlevler eskisi gibi davranır (var olan testler).

Bir eski test tersine çevrildi (`scope-lock.test.ts`): "bir yazma, kilit bekleyen birini beklemez" davranışı açlığın kendisiydi. Yazmaların birbirini beklemediği ve üyenin süren yazmanın altından çıkarılmadığı eskisi gibi sınanır.

**Bozma testleri** (her biri denendi ve en az bir testi düşürdü): yazan tekil kilidi alır; yazan denemek yerine bekler; değiştirenlerden biri danışma kilidini almaz (dört işlev ayrı ayrı); danışma kilidi hesap satırından önce ya da proje satırından sonra alınır; kilit oturum düzeyinde alınır (değiştiren, deneyen, sıraya giren); deneme olumsuzken devam edilir; bekleme sınırsızdır; reddedilen denemede bağlantı bırakılmaz; iki proje sırasız kilitlenir; sıraya giriş kaldırılır; yer sınırları kaldırılır; yer iş bitene kadar tutulur; değiştiren payı kaldırılır; pay bütün firmalara tek sıra olur; anahtar başına 1 kuralı kalkar; iç içe yer istenebilir; okuma da yer ister; giremeyen kişi de bekler; satır kilidi kaldırılır; kapanan havuzun hatası tanınmaz.

Yakalanmayan tek bozma: çıkarmanın kilit sorgusundan yalnız `order by` satırını silmek. Sorgudaki `distinct`, PostgreSQL'in bugünkü çalışma biçiminde sonucu zaten sıralı verir, yani davranış değişmez. Sıra sözü `distinct`'e değil `order by`'a dayandığı için satır kalır; kimlik sırasıyla kilitleyen bozma yakalanır.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Yalnız proje başına bekleyen yazma sınırı (örnek 4) | Açlığı çözmez. Firma hesabından çıkarma birçok projeyi birden kilitler; üç projede dörder bekleyen havuzu yine doldurur |
| Her yazan veri tabanında sırada beklesin | Her bekleyen bir bağlantı tutar. Yalnız uzun süre reddedilenler, sayılı yerle bekler (§2) |
| Yazan hiç sıraya girmesin (ilk taslak) | Üst üste binen değiştirenler yazanı süresiz dışarıda tutar |
| Değiştirenler için bütün firmalara tek sıra (ilk taslak) | Bir firmanın yığını ötekilerin değişikliğini durdurur |
| Değiştirenlere 3 bağlantılık ikinci bir havuz | Sırayı ve süreyi bedava verir, ama bir firmanın ötekileri durdurmasını çözmez |
| Yazan `for share nowait` ile denesin | Satır kilidi sıralı değildir: bekleyen değiştiren varken de "evet" der, açlık kalır |
| Havuzu büyütmek | Sınırı uzağa taşır, kaldırmaz |
| Satır kilidini kaldırıp yalnız danışma kilidi kullanmak | Kilidi almayı unutan bir yol sessiz bir yarış açardı |
| Kişi başına tek yazma | Dört ayrı kişi açlığa yeter |
