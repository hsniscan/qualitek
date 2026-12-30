# 0018: Yazma sırası ve bekleyen yazma

Durum: kodlandı; kod denetiminin bulguları kapatıldı, düzeltmenin denetimi bekliyor (23 Aralık 2026). Parça 4-4c (`docs/05`, İş 4). İş 5'in ilk kayıt rotasından önce biter.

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

Kod denetimi bir ölçüt daha ekledi:

- Bir kişi, istek yağdırarak başkasının değişikliğini reddettiremez; çıkarılmak istenen kişi kendi çıkarılmasını durduramaz.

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
- Her kilit ayrı deyimdir; kilitten sonraki yeniden okuma bugünkü gibi yeni görüntüyle yapılır (`READ COMMITTED`, `QK012`). Yalnız okuyan kapsam kilit almaz ve tek görüntüden okur (`REPEATABLE READ`, karar 0019 §7).
- **Birden çok projeyi kilitleyen çıkarma, beklemeleri toplar.** Kilitler sırayla beklenir: süre, proje başına o an süren bir yazma kadardır ve toplamı deyim sınırına (5 saniye) sığmalıdır. Denetimde 10 projede ikişer yazanla ölçüldü: 200 ms'lik yazmada 1,1 ile 1,6 sn, 500 ms'de 2,6 ile 3,8 sn, 1 saniyelik yazmada üç denemenin üçü de süre aşımıyla (503) bitti.

Dört işlev tek göçte (`0023_project_turn.sql`) son hallerinden yeniden tanımlanır; kilit satırları dışında gövdeleri değişmez. Bu dört işlevi yeniden yazan başka bir göç aynı anda yazılmaz.

### 2. Yazan, bağlantı tutarak beklemez

Kayıt yazan kapsam danışma kilidini **denemeyle** ister (`pg_try_advisory_xact_lock_shared`). Bekleyen ya da tutan bir değiştiren varsa deneme hemen "hayır" der. O zaman işlem geri alınır, bağlantı havuza döner, istek sunucunun belleğinde kısa bir süre bekler ve baştan dener. Kodu `db/src/project-turn.ts` içindedir.

1. Kapsam açılır, kişi projeye girebiliyor mu diye sorulur. Giremeyen 404 alır, hiçbir kilit denenmez.
2. Kapsam ayarlarıyla aynı deyimde kilit denenir; fazladan gidiş geliş yoktur.
3. Alınamadıysa: geri al, bağlantıyı bırak, bekle (25 ms'den başlar, ikiye katlanır, en çok 200 ms, küçük rastgele payla), 1'den başla.
4. Alındıysa proje satırı `for share` ile kilitlenir ve her şey bugünkü gibi yeniden okunur; işleyici çalışır. **Kayıt yazan işleyici** satır kilitli olduğu için baştan başlatılabilir (aşağıda).
5. Toplam bekleme 5 saniyeyi geçerse istek 503 `service_busy` ve `Retry-After` alır, hiçbir şey yazılmamıştır. Sınır, eskiden satırı bekleyen deyiminkiyle aynıdır.

**Uzun süre reddedilen yazan sıraya girer.** Deneme sıraya girmez: tutan ya da bekleyen bir değiştiren hep varsa cevap hep "hayır"dır. Denetimde aynı projede üç değiştiren durmadan çalışınca 20 yazmanın 20'si reddedildi. Bu yüzden yazan yaklaşık 500 ms reddedildikten sonra, boş yer varsa, denemek yerine veri tabanında sıraya girer (`pg_advisory_xact_lock_shared`) ve en çok kalan süre kadar (`lock_timeout`, yalnız bu deyim için) bekler. Sırada bekleyen bir bağlantı tutar, onun için yer sayısı azdır: **proje başına 1, süreç başına 2**. Yer, bağlantıdan önce alınır; projenin sırası **ve yazılacak satırların kilitleri** gelince bırakılır, iş sürerken tutulmaz (5-4a; önce yalnız sıra gelince bırakılıyordu, sırasını bekleyen yazma onu durmadan yazılan bir satırda kaybederdi). Yer yoksa yazan beklemeden denemeyi sürdürür.

- Bekleyen yazma sayısının bağlantı havuzuna etkisi kalmaz: 30 bekleyen istek, her biri birkaç milisaniyelik denemeler yapar ve en çok biri sırada bağlantı tutar.
- `beforeScope` ve gövde doğrulaması yinelenmez; yinelenen yalnız kapsamın açılışıdır. Proje kilidi için işleyici hiçbir zaman iki kez çalışmaz.
- **Kayıt yazan işleyici yeniden çalışabilir** (5-4a, karar 0019 §4): `RestartScope` fırlatır, işlem geri alınır, bağlantı bırakılır ve istek aynı bekleyicide baştan başlar; önceki denemeden bir şey kalmaz. Nedenler ve sınırları: satır kilitli, aynı istek sürüyor, küme büyüdü (5 saniye); anahtar yarışı, kilitlenme (toplam 3 deneme). Başka hata yinelenmez. Satır kilidini nasıl isteyeceğini `rowLocksOf(tx)` söyler: yeri olmayan bir kez dener, veri tabanında yeri olan kalan süre kadar bekler.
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
| Kişi başına aynı anda çalışan değişiklik | 1, bütün anahtarlar birlikte |
| Kişi başına bekleyen değişiklik | 20, bütün anahtarlar birlikte; fazlası beklemeden 503 |
| Yer bekleme süresi | 5 saniye; sonra 503 |

| İstek | Anahtar |
| --- | --- |
| Kişi, davet, taraf, kurulum ve geri alma; 4-6 ile rol değişikliği (`projectRoute`, yazan, kayıt türünde olmayan her rota) | Proje |
| Sahip ekleme ve kaldırma, firma hesabından çıkarma, proje açma | Firma hesabı |
| Davet kabulü (projesi davet okunmadan bilinmez), firma hesabı açma | Kişi |

- **Anahtarı meşgul olan atlanır:** sırada arkasındaki, başka anahtarlı değişiklik onu beklemez. Aynı projenin değişiklikleri veri tabanında zaten tek tek geçer; ikinci bir bağlantı tutmaları hiçbir şey kazandırmazdı. Tek sıra olsaydı bir projeye gelen 30 değişiklik başka firmanın tek değişikliğini 3 saniye bekletirdi, 60 değişiklikte onu hemen reddettirirdi (denetimde ölçüldü).
- **Sınır kişiyedir, anahtara değil.** Yer, kişinin o işi yapmaya yetkisi olup olmadığı sorulmadan verilir, çünkü o soru bağlantı ister. İlk halinde sıra sınırı anahtar başına 20'ydi: kod denetiminde projeye 40 istek açık tutan salt okuyan bir üye, istekleri hep reddedildiği halde, sahibin kendisini çıkarmasını 10 saniye boyunca her denemede 503'e düşürdü. Şimdi herkesin sırası kendisinindir ve dolu sıra yalnız sahibini reddettirir. Kişi kimliği her zaman oturumdan gelir; yer isteyen bütün rotalar oturum ister.
- **Boşalan yer, en uzun süredir içeri alınmamış kişiye verilir**; eşitlikte geliş sırası geçerlidir. Burada başka isteği olmayan kişi, geldiği anda sıraya yazılır: o an son içeri alınanın hemen önüne, daha önce beklemeye başlamış olanların arkasına. Sonuç: **bekleyen bir isteğin önüne başka her kişi en çok bir kez geçer.** İlk halinde yeni gelen "hiç alınmamış" sayılıp hep en öne geçiyordu; ikinci kod denetiminde iki kişi birer istekle durmadan gelince, üç isteği birden bekleyen sahibin son ikisi 503 aldı. Yalnız kişi sınırı yetmezdi: sahibin isteği, o kişinin önce gelmiş 20 isteğinin arkasında kalırdı. Ölçüm: çıkarılacak kişi yönetici rolüyle 40 istek açık tutup projede 300 ms'lik yazmalar sürerken çıkarma, geliş sırasıyla 5.348 ms (5 saniyelik sınırda), kişi sırasıyla 632 ms sürdü. Sunucu bir kişiyi, burada bekleyen ya da çalışan isteği kaldıkça hatırlar.
- **Herkese ortak bir üst sınır yoktur.** Olsaydı birkaç hesap onu doldurup ötekileri reddettirirdi. Bellek yine sınırlıdır: bekleyen sayısı en çok hesap sayısının 20 katıdır, her bekleyen en çok 5 saniye kalır, bir adresten saatte en çok 10 hesap açılır (karar 0010). Çok hesaplı saldırı, bekleyen her isteği hesap başına en çok bir istek kadar geciktirir. Bir kişinin birden çok isteği bekliyorsa bu, her biri için yeniden sayılır. Gecikme 5 saniyeyi geçen istek 503 alır; yani yeterince çok hesap ya da uzun süren işler başkasının değişikliğini yine reddettirebilir.
- **Yalnız yazan rotalar.** `GET /people` yer istemez. 4-6'nın rol değişikliğinde etkiyi soran istek ile onaylayan istek aynı yazan rotadır (karar 0014 §13), bu yüzden etki sorusu da yer ister ve aynı projede süren ya da kilit bekleyen bir değişikliğin arkasında sırasını bekler; yer gelince veri tabanında kilit beklemez. Rol rotalarında ayrıca bir kişinin aynı anda en çok üç isteği yürür (`at-once.ts`, karar 0014 §15): o sınır biçim denetiminden önce sorulur, bu yüzden bir kişinin en çok üç rol isteği burada yer ister. Rolün kaldırılmasını soran `app_role_removal` işlevinin kendisi kilit almaz.
- **Yer bağlantıdan önce istenir ve bir istek ikinci yer isteyemez.** Yer içinde ya da proje kapsamının içinde yer isteyen kod hata alır (`NestedSlotError`). Bu kural bellekteki yer ile veri tabanı kilidi arasında döngü kurulmasını önler: yeri olan yalnız veri tabanını bekler, veri tabanında bekleyen kimse yer beklemez.
- Proje rotasında yeri `projectRoute` kendisi ister; hangi rotanın isteyeceği `access` türünden çıkar (`locksForItself`), kilitte olduğu gibi. Proje dışındaki altı rota kendisi ister. Yazan her rotanın hangi anahtarla ve kimin adına yer istediği elle yazılmış bir tabloyla sınanır (`apps/api/src/projects/busy.test.ts`); yeni rota oraya yazılmadan test geçmez.

Sayılar tek sabittedir (`CHANGE_SLOTS`, `PROJECT_WAIT`, `QUEUE_PLACES`). Sınırlar süreç başınadır, çünkü havuz da öyledir. En kötü durumda havuzun 10 bağlantısından 5'i beklemeye gider (3 değişiklik, sırada 2 yazan).

### 4. Toplu yazmanın bağlantı payı (5-4a)

Süreç başına aynı anda en çok **4 toplu yazma** çalışır (`BATCH_SLOTS`, `apps/api/src/records/write-routes.ts`). Fazlası bellekte, bağlantı tutmadan bekler; 5 saniyede sırası gelmezse 503 alır ve hiçbir şey yazılmamıştır. Sıra §3'teki kodla tutulur (`createChangeSlots`, kendi yerleriyle); anahtar kişidir, yani aynı projeye yazanlar birbirini beklemez. Yer, gövde okunup denetlendikten sonra istenir: gövdesini yavaş gönderen başkasının yerini tutamaz. Çok kayıt yazan her yeni yol (5-4b, 5-5, NK-4b, İş 8) aynı yerleri kullanır. Deneme projesinin doldurulması da (karar 0026 §5) kayıt yazan her parçada bu yerlerden birini ister ve parça bitince bırakır; bir istek ikinci yer isteyemez kuralının (§3) tek istisnası budur ve kilitlenmez, çünkü doldurma kendi sırasındayken bağlantı tutmadan bekler, toplu yazma yeri olan da o sırayı beklemez. Kuralların kaç kaydı değiştireceğini sayan okuma ayrı **bir** yer kullanır (`COUNT_SLOTS`, karar 0030).

**Toplam:** uzun süre bağlantı tutabilenler en çok 3 değişiklik + 2 sıradaki yazan + 4 toplu yazma + 1 sayma = **10** bağlantıdır; havuz da 10'dur (`DEFAULT_POOL_OPTIONS`). Hepsi aynı anda dolarsa başkalarına bağlantı kalmaz ve istekleri 503 alabilir; bu yüzden yeni bir yer, havuz ya da başka bir pay değişmeden eklenmez.

Nedeni: 5-4a denetiminde on kişi aynı anda 1.000'er kaynak yazarken başka firmanın 24 okumasından 6'sı, on dört kişide 31'inden 8'i düştü. Bu sınırla aynı deneme (4, 8, 10 ve 14 kişi) başka testler de koşan makinede 19 kez yinelendi: 18'inde hiçbir okuma düşmedi, okuma ortancası 12 ile 440 ms. Makinenin tıkandığı bir koşuda (8 yazma 10,5 sn) 52 okumanın 12'si düştü; sakin makinede yeniden ölçülmelidir. Sekiz ve daha çok yazandan birkaçı yük altında 503 alabilir.

## Sonuçları

- Bir değiştiren beklerken o projeye **yeni** yazmalar da bekler. Eskiden geçerlerdi. Bekleme, o an süren en uzun yazma kadardır; değiştiren 5 saniyede vazgeçer.
- 5 saniyeden uzun süren bir yazma işlemi değiştireni düşürür ve o sürede yeni yazmaları durdurur. İş 5'in 1.000 kayıtlık yaması ve geri alması ile İş 8'in yüklemesi bu yüzden süresiyle ölçülür; sığmayan iş parçalara bölünür ya da kendi yolunu tasarlar. İki işin ölçütlerine yazıldı.
- Bir değişiklik en çok 5 saniye yer, sonra en çok 5 saniye kilit bekler; toplam 10 saniyeye çıkabilir.
- **Üç ayrı projede ya da firma hesabında aynı anda uzun bekleyen değişiklik varsa üç yer de dolar**; başka firmanın değişikliği bekler, 5 saniyede yer gelmezse 503 alır. Kod denetiminde ölçüldü (üç ayrı firmanın projesinde 12 saniyelik yazma): her projeye 1 değişiklik gelince başka firmanın 24 değişikliğinin hepsi geçti, en çok 4,6 sn; 5'er değişiklik gelince 24'ten 1'i 503 aldı. Üç projeyi aynı kişi beklediğinde bu olmaz: kişi başına bir değişiklik çalışır. Üçü ayrı kişilerin, ama aynı firmanın projeleri olabilir: istek, projenin hangi firmaya ait olduğunu bağlantı almadan bilemez. Okumalar ve kayıt yazmaları etkilenmez. Bugün bu kadar uzun yazan rota yoktur; İş 5'in ölçütüne yazıldı.
- Bir kişinin iki değişikliği aynı anda çalışmaz, ayrı firmalarda olsalar bile: ikincisi birinciyi bekler.
- Değişiklikler hiç durmazken uzun yazmalar 5 saniyelik sınıra yaklaşır. Kod denetiminde 8 kişi 700 ms'lik yazma yaparken yazma ortanca 2,2 sn, en çok 5,1 sn sürdü, düşen olmadı. İş 5'in süre ölçümünde bakılır.
- Kurulum isteği saatlik 20, rol isteği saatlik 60 hakkından birini yer beklemeden önce harcar (`beforeScope`); yer gelmezse 503 alır ve hak geri verilmez.
- **Aynı kaydın satırını bekleyen yazmalar havuzu yine doldurur.** Bu parça yalnız proje kilidini bellekte bekletir. Denetimde ölçüldü: tek bir kaydın satırı 3 saniye kilitliyken o kayda gelen 30 yazmanın 20'si bağlantı alamadı, başka firmanın 60 okumasından 28'i düştü. Bugün kayıt satırı kilitleyen rota yoktur; İş 5'in ölçütüne yazıldı: kayıt kilidi de bağlantı tutarak uzun beklemez (kısa `lock_timeout` ya da `nowait`, geri al, aynı bekleyiciyle yeniden dene).
- Uzun süren çok sayıda **çalışan** ağır okuma ya da tekli yazma havuzu yine doldurabilir; toplu yazmayı §4 sınırlar. Dört kişinin uzun toplu yazması başka firmanın toplu yazmasını bekletir, okumasını ve tekli yazmasını bekletmez.
- Birden çok sunucu sürecinde sınırlar süreç başına ayrı sayılır. Doğruluk etkilenmez: sırayı veri tabanı verir.

### Ölçümler

Geliştirme makinesi, 10 bağlantılık havuz, HTTP üzerinden.

**Çıkarılmak istenen kişi istek yağdırırken** sahibin ilk çıkarma isteği (23 Aralık 2026; hepsi 200):

| Kişinin açık tuttuğu istek | Projeden çıkarma | Firma hesabından çıkarma | Yer anahtar başına sınırlıyken (kod denetimi) |
| --- | --- | --- | --- |
| 40 | 63 ms | 57 ms | proje: 10 kez 503, olmadı; hesap: 7 kez 503, 7,2 sn |
| 100 | 204 ms | 107 ms | ikisi de 10 kez 503, olmadı |
| 5 kişi, 40'ar istek | 469 ms | ölçülmedi | ölçülmedi |
| 10 kişi, 40'ar istek | 1.360 ms | ölçülmedi | ölçülmedi |

**Sıra ve havuz** (23 Aralık 2026, sunucuda başka testler de koşarken):

Dört ayrı kişi aralıksız 200 ms yazarken üye çıkarma: 10 denemenin 10'u ilk seferde, 148 ile 240 ms. Bu sırada 92 yazma geçti, hiçbiri düşmedi; bir yazma isteği işiyle birlikte ortanca 232, en çok 446 ms sürdü.

Bir proje 3 saniye kilitliyken (değişikliklerin hepsi bir kişiden):

| O projeye gelen | Sonuç | Başka firmanın okuması | Başka firmanın değişikliği |
| --- | --- | --- | --- |
| 30 yazma | 30 yazıldı | 60 geçti, 0 düştü; ortanca 18, en çok 74 ms | ölçülmedi |
| 30 değişiklik | 21 yapıldı, 9 hemen 503 | 55 geçti, 0 düştü; ortanca 17, en çok 28 ms | 18 ms |
| 60 değişiklik | 21 yapıldı, 39 hemen 503 | 55 geçti, 0 düştü; ortanca 17, en çok 38 ms | 17 ms |
| 30 değişiklik ve 30 yazma | 21 yapıldı, 9 hemen 503; 30 yazıldı | 64 geçti, 0 düştü; ortanca 14, en çok 50 ms | 18 ms |
| 30 yazma, kilit 6 saniye | 30'u 503 | 110 geçti, 0 düştü; ortanca 22, en çok 78 ms | 18 ms |
| 200 yazma | 200 yazıldı | 67 geçti, 0 düştü; ortanca 36, en çok 527 ms | 288 ms |

Aynı projede durmadan değişiklik ve dört yazan: yer sınırıyla (HTTP, 5 saniye) bir kişinin üç koldan gönderdiği 304 değişiklik ve 324 yazma geçti, düşen yok, yazma en çok 716 ms. Yer sınırı olmadan, veri tabanına doğrudan üç değiştirenle (birden çok sunucu gibi; 22 Aralık) dört ayrı yükte 20 yazmanın 20'si geçti, en çok 1.120 ms.

## Testler

Testler süreye değil sıraya bağlıdır: "beklemeye başladı" bilgisi uyuyarak değil `pg_locks` içinde (`granted = false`) görülür, "reddedildi" bilgisi bildirimden gelir (`db/tests/helpers/turns.ts`).

- **Sıra** (`db/tests/project-turn.test.ts`): dört ayrı kişi hiç boşluk bırakmadan yazar (biri, ancak ondan sonra başka biri başlayınca biter). Projeyi değiştiren on üç yolun her biri bu sırada çalışır: değiştiren beklemeye başladıktan sonra gelen hiçbir yazma ondan önce işini yapmaz.
- **Ters açlık:** üç değiştiren, biri hep ötekinin arkasında bekleyecek biçimde durmadan çalışır; yazan önce reddedilir, sonra sıraya girer ve kendisinden önce gelenlerin ardından yazar. Sıradaki yer sınırları (proje başına 1, süreç başına 2) ve yerin kilit gelince, süre dolunca ve yalnız bir kez bırakılması ayrıca sınanır.
- **Kabul** (`apps/api/src/projects/write-order.db.test.ts`, HTTP üzerinden): dört kişi 200 ms'lik yazmalarla aralıksız yazarken biri çıkarılır, sonraki yazması 404 alır; kilitli projeye 30 yazma gelirken başka firmanın okumalarının hepsi geçer ve kilit açılınca 30'u da yazılır; kilitli projeye bir kişiden 30 değişiklik gelirken başka firma okur **ve değiştirir**, 21'i yapılır, 9'u hemen 503 alır, aynı projedeki başka bir kişinin değişikliği reddedilmez ve bekleyen 20'nin en çok birinin arkasında kalır; iki kişi birer değişiklikle durmadan gelirken üçüncünün aynı anda gönderdiği üç değişiklik de yapılır; çıkarılmak istenen üye (proje ve firma hesabı yolu) ya da bir yabancı sırasını dolu tutarken sahibin ilk isteği geçer; üç değiştiren ile dört yazan aralıksız çalışırken ikisi de ilerler.
- **Yer** (`change-slots.test.ts`, `busy.test.ts`): anahtar ve kişi başına 1, meşgul olanın atlanması, kişinin kendi sırası, kişilerin sırayla alınması ve unutulması, süre, hatada yerin geri verilmesi, iç içe istek; yazan her rotanın anahtarı ve kişisi, okuyanın ve kayıt yazanın yer istememesi.
- `lock-paths.ts` her yolun danışma kilidini de söyler (yok, paylaşımlı, tekil); `scope-deadlocks.test.ts` `pg_locks` ile karşılaştırır ve işlem bitince hiçbirinin kalmadığını gösterir. Proje satırını kilitleyen her işlevin danışma kilidini de aldığı böyle sınanır.
- **Kilitlenme:** karar 0011 §4'teki bütün çiftler, danışma kilidinin arkasında buluşma da eklenerek yeniden. Çıkarmanın kilit sırası, anahtar sırası kimlik sırasının tersi olan dört projeyle sınanır.
- İşleyici yalnız bir kez çalışır; beklerken çıkarılan kişi 404 alır; süre dolunca 503 ve hiçbir şey yazılmamış; bellekte bekleyen istek bağlantı tutmaz; sıradaki beklemenin süre ayarı işe geçmez.
- `READ COMMITTED` dışındaki düzeyde kapsam ve işlevler eskisi gibi davranır (var olan testler).

Bir eski test tersine çevrildi (`scope-lock.test.ts`): "bir yazma, kilit bekleyen birini beklemez" davranışı açlığın kendisiydi. Yazmaların birbirini beklemediği ve üyenin süren yazmanın altından çıkarılmadığı eskisi gibi sınanır.

**Bozma testleri** (her biri denendi ve en az bir testi düşürdü): yazan tekil kilidi alır; yazan denemek yerine bekler; değiştirenlerden biri danışma kilidini almaz (dört işlev ayrı ayrı); danışma kilidi hesap satırından önce ya da proje satırından sonra alınır; kilit oturum düzeyinde alınır (değiştiren, deneyen, sıraya giren); deneme olumsuzken devam edilir; bekleme sınırsızdır; reddedilen denemede bağlantı bırakılmaz; iki proje sırasız kilitlenir; sıraya giriş kaldırılır; yer sınırları kaldırılır; yer iş bitene kadar tutulur; değiştiren payı kaldırılır; pay bütün firmalara tek sıra olur; anahtar başına ya da kişi başına 1 kuralı kalkar; sıra sınırı anahtar başına ya da herkese ortak olur; kişiler sırayla alınmaz, yeni gelen hep en öne geçer, kişi hiç (ya da süresi dolunca) unutulmaz; kişi yerine isteğin adını verdiği kişi yazılır; sıradaki yer süre dolunca geri verilmez ya da iki kez bırakılır; denemeler ara vermez; varsayılan süreler değişir; anahtar işlevi `SECURITY DEFINER` olur; iç içe yer istenebilir; okuma da yer ister; giremeyen kişi de bekler; satır kilidi kaldırılır; kapanan havuzun hatası tanınmaz.

Yakalanmayan tek bozma: çıkarmanın kilit sorgusundan yalnız `order by` satırını silmek. Sorgudaki `distinct`, PostgreSQL'in bugünkü çalışma biçiminde sonucu zaten sıralı verir, yani davranış değişmez. Sıra sözü `distinct`'e değil `order by`'a dayandığı için satır kalır; kimlik sırasıyla kilitleyen bozma yakalanır.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Yalnız proje başına bekleyen yazma sınırı (örnek 4) | Açlığı çözmez. Firma hesabından çıkarma birçok projeyi birden kilitler; üç projede dörder bekleyen havuzu yine doldurur |
| Her yazan veri tabanında sırada beklesin | Her bekleyen bir bağlantı tutar. Yalnız uzun süre reddedilenler, sayılı yerle bekler (§2) |
| Yazan hiç sıraya girmesin (ilk taslak) | Üst üste binen değiştirenler yazanı süresiz dışarıda tutar |
| Değiştirenler için bütün firmalara tek sıra (ilk taslak) | Bir firmanın yığını ötekilerin değişikliğini durdurur |
| Bekleyen değişiklik sınırı anahtar başına (ilk kod) | Bir kişi, yetkisiz istekleriyle projenin sırasını doldurup kendi çıkarılmasını reddettirir |
| Kişi başına 5 bekleyen değişiklik | Aynı kişinin art arda 6 değişikliğini reddeder (kod denetiminde denendi) |
| Değiştirenlere 3 bağlantılık ikinci bir havuz | Sırayı ve süreyi bedava verir, ama bir firmanın ötekileri durdurmasını çözmez |
| Yazan `for share nowait` ile denesin | Satır kilidi sıralı değildir: bekleyen değiştiren varken de "evet" der, açlık kalır |
| Havuzu büyütmek | Sınırı uzağa taşır, kaldırmaz |
| Satır kilidini kaldırıp yalnız danışma kilidi kullanmak | Kilidi almayı unutan bir yol sessiz bir yarış açardı |
| Kişi başına tek yazma | Dört ayrı kişi açlığa yeter |
