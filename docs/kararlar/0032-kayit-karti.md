# Karar 0032: Kayıt kartı (İş 7)

Durum: 7a yazıldı (29 Aralık 2026), 7b yazıldı (29 Aralık 2026), 7c'nin tarifi (29 Aralık 2026) ve ondan Parça K (okuyanın katlaması) yazıldı. İş 7'nin yerini tutar: "form ve kayıt detayı" sayfa değil, tablonun sağında açılan sekmeli bir karttır.

## Bağlam

Bir kaydın bütün bilgisi bugün hiçbir yerde birlikte görünmez: tabloda sütunlar yana kaydırılır, tabloda olmayan alan hiç okunmaz, bağlı kayıtlar bulunmaz. Tanımda `detail` görünümü vardır ama sunucu onu derlemez. Hazır paketlerde yalnız üç tür için yazılmıştır: weld, test package, welder.

Proje sahibinin cevapları (`docs/acik-kararlar.md` 155 ile 162): kart sağda açılır, sekmelere bölünür, bağlantısı vardır; tablo kullanılır kalır; bağlı kayıt aynı yerde açılır; bütün kayıt türlerinin kartı vardır; değer düzeltme ikinci, "Kartı düzenle" üçüncü parçadır; Position kaynaktan kalkar; NDT sekmesinin üç kutusu NDT girişiyle birlikte 4. aşamada yapılır.

## Karar

### 1. Kart tanımdan kurulur, sabit değildir

- Kart, kişinin o anda gördüğü alanlardan her açılışta yeniden kurulur. **Tablonun değişikliği karta kendiliğinden yansır:** eklenen sütun "Ek alanlar"a girer, adı değişen değişir, kaldırılan gider, geri gelen döner. Kart için ayrıca bir şey kaydedilmez.
- **Görünen her alan kartta bir kez yer alır.** `detail` bölümleri önce gelir; hiçbir bölümde olmayan alan düşmez, sona eklenir. Sayılmayanlar: `id`, `created_*` ve `updated_*` (Geçmiş söyler), değeri henüz çalışmayan parçadan gelen alan (aşağıda), dosya ve fotoğraf, o kayıtta koşulu sağlanmayan alan. Başlıktaki alan kutusunda da durur; bağ alanı Bağlantılar sekmesinde ayrıca listelenir.
- **Henüz çalışmayan alan çizilmez.** Hesaplanan, toplanan, durum ve adım alanları (`fieldNeeds`, `RUNS`) kartta ve başlıkta yoktur; "–" yazsalardı sıfır ya da girilmemiş sanılırdı. Parça çalışınca kendiliğinden gelirler.
- Kart yetki değildir: yalnız sunucunun verdiğini çizer. Kişinin görmediği alanın kutusu, sekmesi ve adı hiç yoktur; "gizlendi" denmez. Yalnız **bu kayıtta** kapalı alan (`closed`) ve görülmeyen bağ tablodaki işaretiyle çizilir; "–" yazılmaz.

### 2. Kartın düzeni nasıl hesaplanır

Sıra ve sekmeler tek saf işlevden çıkar (`libs/engine/src/cards/`), ekran karar vermez.

| Sekme | İçinde |
| --- | --- |
| **Genel** | Sırayla: "Bağlı olduğu kayıtlar" kutusu; `detail` bölümleri (`extensions` içindekiler dahil); "Öteki bilgiler"; "Ek alanlar" (`custom`) |
| **Büyük grup** (NDT) | Dörtten çok öğesi ve kişinin gördüğü birden çok alanı olan (henüz çalışmayan alanlar da sayılır) alan grubu kendi sekmesidir; adı bölümün, yoksa grubun adıdır. Öteki gruplar (Side 1, Side 2) Genel'de tablodur. Çizilecek alanı olmayan grubun sekmesi de kutusu da yoktur |
| **Ona bağlı liste** (Weld) | `detail` bölümünde yazılan her `tür.alan` bir sekmedir; bölümde başka alan da varsa onlar kutuda kalır. `detail` yazılmamış türde, bu kaydı **numarasının parçası** olarak gösteren her tür (izometrinin kaynakları, spool'ları). Birden çoksa ya da bölümün adı yoksa sekmenin adı türün adıdır |
| **Bağlantılar** | "Bu kaydın bağlandıkları" (kendi bağları, türüne göre) ve "Bu kayda bağlananlar" (öteki bütün kümeler). Sekmedeki sayı ikisinin toplamıdır |
| **Geçmiş** | Önceki numaralar ve değişiklikler |

- **Başlık:** kaydın numarası; altında `header` alanlarından numarada geçmeyenler (en çok 4). `header` yoksa ya da içindekilerin hiçbiri çizilmiyorsa **özet alanları**. Numarası olmayan türde başlık türün adı ve ilk dolu bağın numarasıdır.
- **Özet alanları** (başlıkta ve bağlı listelerde): türün `describe` alanları; yoksa **menü sırasındaki** (modülün `order`'ı, sonra `menu` dizisi) ilk `grid` görünümünün, hiçbiri menüde değilse kimliği alfabede ilk olanın, kişinin gördüğü, numarada, bekleyen ve dosya olmayan ilk 4 sütunu. Önce kaydın kendi alanları alınır; bağ, firma ve bağlı yoldan okuyan sütun (`iso.revision`) yalnız 4 dolmazsa girer.
- **Nesne anahtarlarının sırası hiçbir yerde kullanılmaz:** veri tabanı onu saklamaz. "Öteki bilgiler" o görünümün sütun sırasındadır, kalanlar kimliğe göre.
- **"Bağlı olduğu kayıtlar":** bölümlerde yazılmamış tekil bağlar (numaranın parçası olanlar da) ve kaydın firması. Hepsi bölümlerdeyse kutu çizilmez. Türü okuyabilen kişide bağ basılınca açılır (düzen söyler); okuyamayanda ve firmada düz yazıdır.
- **Sıralı yer** (`slots`) kendi kutusunda, tablodaki üst başlıklarıyla durur: Root ve Cap, altında Welder 1 ve Welder 2. Boş yer de görünür.
- **Çoklu bağ** (raporun kaynakları) kendi kutusudur: ilk 5 ve "Gerisini göster".
- **Grubun satırı:** kendi sekmesi olan grupta öğe, değerlerinden biri dolu ve 0'dan farklıysa çizilir. Yalnız programın yazdığı yan alan (`editable_by: []`, örnek `group_rule`) sayılmaz, çünkü "istenmiyor" diyen kural da numarasını yazar. Çizilmeyen satır için düğme ya da sayı yoktur (proje sahibinin kararı, 161). Hiç satır yoksa "Gösterilecek bilgi yok." yazar. Genel'deki küçük grubun bütün satırları durur. Satırların sırası listeninki, sütunların sırası tablonunkidir.
- Öteki boş alan "–" ile görünür: neyin girilmediği bilgidir.
- `visible_when` sunucuda sorulur: kaydın cevabı koşulu sağlanmayan yolları söyler, koşulun kendisi gönderilmez. Koşul kişiye kapalı alana dayanıyorsa sağlanmamış sayılır.
- Dosya ve fotoğraf alanı, 5-7 gelene kadar çizilmez. Gösterge kartları (`cards`) Faz 2'nindir. İş akışı adımları 4. aşamada gelir.

### 3. Sağdaki kart ve tablo

- Kart tablonun yanında, onu daraltarak açılır; tablo kararmaz. Kişi başka bir satıra geçince kart o kayda geçer; geri tuşu, süzme ve yeniden okuma kartı değiştirmez. Kaydırma, süzme, hücreye yazma sürer.
- Kartı açık olan kaydın satırı bütünüyle açık mavidir; bağlı kayıt açıkken kişinin durduğu satır mavi kalır. Etkin hücre ayrıca çerçevelidir.
- Kart 480 ile 660 piksel arasıdır. Tabloya 420 piksel kalmıyorsa kart tam ekrandır; telefonda hep öyledir.
- Açma: satırın sabit bölümündeki küçük düğme (fare üstündeyken ve etkin satırda), satır menüsünde "Kartı aç", Ctrl+Enter. Enter ve çift tıklama bugünkü gibi hücreyi düzeltir. Açık hücrede Ctrl+Enter önce hücreyi yazar, sonra kartı açar.
- Yukarı ve aşağı düğmeleri tablonun o anki sırasında gezer, "12 / 1.248" yazar; odak kartta kalır. Kayıt tabloda yoksa (bağlantıyla gelindi, süzgece uymuyor, bağlı kayıt) ikisi de çizilmez.
- **Bağlı kayıt aynı kartta açılır**; üstte geldiği kaydın adıyla geri oku durur. Arkadaki tablo ve seçili satır değişmez. Bağlı kayıt açıkken başka satıra geçilirse kart o satıra geçer ve zincir kapanır.
- "Geçmiş"i açan üç yer de (satır menüsü, etkin satırın altındaki düğme, telefondaki bölme) kartı Geçmiş sekmesinde açar; ayrı geçmiş paneli kalkar. "Eski değeri yaz" orada durur: işi tablo görür (`writes.restorable`), tabloda olmayan kayıtta ve bağlı kayıtta düğme çizilmez. Yazınca geniş ekranda kart açık kalır, tam ekranda kapanır.

### 4. Adres ve bağlantı

- Kartın adresi: `/projects/:p/m/:module/:view/r/:type/:id` (sekme adreste yoktur). Yalnız kimlikler; numara, değer ve ad yazılmaz.
- Bağlantıyı açan, tabloyu ve üstünde kartı bulur. Tabloyu göremeyen kişi bugünkü "bu sayfa yok"u görür. Tabloyu görüp kaydı göremeyen, hiç olmayan kaydı ya da bozuk kimliği açan aynı cümleyi görür: "Bu kayıt bulunamadı ya da görme yetkiniz yok."
- Kartı açmak ve bağlı kayda geçmek tarayıcı geçmişine adım ekler; satırdan satıra geçmek yerine yazar.
- **Kart adımı `navigate` ile değil, `routing.ts` içindeki tek bir işlevle yazılır.** Adresin sorgusunu (`?sort`, `?saved`) aynen taşır.
- **Adımın durumunda iki anahtar vardır, `table` ve `card`; her yazan yalnız kendininkini değiştirir.** `keepInEntry` süzgeç boşalınca da `card`'ı bırakır. `card` yalnız kimlikleri, derinliği ve kişinin kimliğini taşır, ad ve numara taşımaz; zincir kapansa da derinlik korunur.
- Kart işlevinin yazdığı adımlarda, bir de iki adımdan biri kart taşıyorsa geri ve ileri tuşunda, `useKeptQuery` adımı okumaz; ekrandaki süzgeci, sırayı ve kaydırmayı varılan adıma yazar. `navigate` ile gelen (menüden aynı tabloya basmak) bugünkü gibi temiz başlar.
- **Kart tablodan ayrılmak değildir:** kart adımları `guardLeaving` sormaz; kart yüzünden hiçbir bekleyen yazış sorulmaz ve silinmez.
- X ve Escape: kart bu sayfada açıldıysa, araya giren bağlı kayıtlarla birlikte, açılmadan önceki tablo adımına döner; bağlantıyla gelindiyse adresi tablonunkiyle değiştirir.
- "Bağlantıyı kopyala" adresi panoya yazar ve "Bağlantı kopyalandı." der. Oturum açmamış kişi girişten sonra oraya döner (bugünkü `next`).

### 5. Sonraki parçalar

- **7b, kartta düzeltme:** değere basınca tablonun hücre düzenleyicisi açılır; aynı kuyruk, aynı çakışma, aynı Ctrl+Z. İkinci bir yazma yolu yazılmaz. Karar 0024 §3'ün "20'den çok bağı olan hücre kaydın ekranında düzenlenir" sözü burada karşılanır.
- **7c, "Kartı düzenle":** yönetici herkes için sekme ve başlık ekler, adlarını ve sıralarını değiştirir, kapatır, kaldırır, alanları istediği başlığın altına taşır, karttan gizler; geri alınabilir. 0031'in yoluyla yazılır; ilk yazışta o anki düzen bütünüyle yazılır, böylece hiçbir sekme kaybolmaz. Bugünkü projelerde de çalışır. **Değişti (29 Aralık 2026):** `detail` görünümünü değil kayıt türünün yeni `card_layout` bölümünü yazar; nedeni "7c'nin tarifi"ndedir.

### 6. NDT sekmesinin üç kutusu (4. aşamada, NDT girişiyle)

Proje sahibi resmi onayladı ve NDT girişiyle birlikte yapılmasını seçti (161, 162): talep, rapor ve kaynak başına sonuç bugün ekrandan girilemez, toplanan alanlar hesaplanmaz (88). 7a bunların yerine hiçbir şey çizmez. O gün yapılacak olan:

1. **Bu kaynağın NDT bilgisi.** Yalnız kapsamdaki (oranı 0'dan büyük) ya da girilmiş yöntemler. Talebi olmadan girilen de görünür ve "Kapsam dışı" yazar. Bu kaynakta yapılmamış yöntemin sonucu hatta bakılarak yazılır: gereken sayı dolduysa "Tamamlandı 4 / 4", dolmadıysa "Sürüyor 3 / 4". Sayı **hatta göredir**; kaynakta hat yazılı değilse izometriye göre. Yalnız Accepted sayılır.
2. **Penalty ve Welder production.** Ayrı tablo, renkli etiketle: Request type, Method, Rejected weld, Request, Report, Result.
3. **Aynı hatta yapılanlar.** Hangi kaynakta hangi yöntem, hangi rapor, tarihi ve sonucu; kaynak ve rapor basılınca açılır.

O işin tarifinde cevaplanacaklar: gereken sayı kaynakların hepsinden mi, aynı NDT kuralına uyanlardan mı bulunur; penalty ve production çekimi oranı doldurur mu; tamir ve iptal edilen kaynak nasıl sayılır; hattın bir bölümünü gören taşerona ne yazılır (sayı yalnız gördüklerinden yapılırsa yanlış, hepsinden yapılırsa başka firmanın işini sezdirir). Motor yöntemin, talebin ve hattın adını bilmez; kutular tanımda yazılır.

## 7a'nın tarifi: okunan kart

Üç parça, sırayla: P (paket), A (sunucu), B (ekran). A ve B birer kez denetlenir.

### Parça P: hazır paket

- `piping` yeni sürüm: weld'in `position` alanı, `weld_form` ile `weld_submit_grid` içindeki yeri ve `check_scope_process` kuralındaki pozisyon koşulu kalkar (kuralın, ayarının ve iletisinin adı da pozisyonu anmaz). Kaynakçı testinin ve yeterliliğin `position` ve `positions` alanları durur.
- `weld_detail` bölümleri: "Yeri" (`iso`, `line`, `spool`, `test_package`, `area`, `company`), "Fabrication" (`fitup_date`, `weld_date`, `wps`, `process`, `welders`), "Material" (`group:sides`), "NDT" (`group:ndt`).
- weld `describe` alır: `weld_type`, `size_inch`, `weld_date` (en çok üç alan yazılır, bağ alanı yazılamaz; bu yüzden `wps` yoktur). Paketin sürümü 1.8.0 olur.
- `piping` 1.8.1: kaynağın başlığı firmayı da yazar (`weld_detail.header`); izometrinin `isometric_detail` görünümü vardır: başlıkta revizyon, Line ve Area, ardından "Welds" ve "Spools" sekmeleri.
- `rt_categories` listesinde Penalty ve Welder production renk alır; weld log'un RT category sütunu renkli etiketle yazar (bugünkü `color`).
- Kurulu projelerde tanım değişmez: onlarda Position ve renksiz etiket durur, "Yeri" yerine "Bağlı olduğu kayıtlar" çıkar. 7c gelince orada elle düzeltilir.

### Parça A: sunucu

- **`libs/engine/src/cards/`**, saf: `cardOf(definition, type, access)` kişiye göre kartın düzeni: `{ type, label, header, tabs: [{ id, label, boxes }] }`. Kutu türleri: `facts` (alanlar), `places` (sıralı yer), `group` (öğe başına satır), `rows` (satır tablosu), `links` (çoklu bağ), `linked` (ona bağlı liste), `history`. Alanın adı, türü, birimi, listesi tablonunkiyle aynı işlevlerden gelir (`view-columns`, `column-names`); ikinci bir adlandırma yazılmaz.
- **`GET /projects/:p/cards/:type`**: kartın düzeni, `stamp` ve `person`. Kişi türü okuyamıyorsa 404, olmayan türle aynı. Damga görünümünkiyle aynı kurala uyar (tanım sürümü, kişinin hakları, `ANSWER_FORM`; bu işle artar).
- **`GET /projects/:p/records/:type/:id`** bugünkü cevabına `stamp` ve `unmet` (koşulu sağlanmayan yollar) ekler. Yeni bir okuma yazılmaz.
- **`GET /projects/:p/records/:type/:id/linked`**: `{ stamp, groups: [{ type, field, label, columns, lists, count, records: [{ id, key, values, closed }] }] }`. Küme başına ilk 5 kayıt ve en çok 1.000'e kadar sayı ("1.000+"). `values` özet alanlarıdır. `?group=<type>.<field>&after=<id>` ile bir kümenin gerisi (50'şer).
  - **Önce kaydın kendisi sorulur** (`readRecord` ölçütü): görünmüyor, çöpte ya da yoksa 404, hepsi aynı. `after` o kümede kişiye görünen bir kayıt değilse ve `group` bilinmiyorsa, kapalıysa ya da boşsa her durumda aynı 400.
  - Kişinin görmediği kayıt ne sayılır ne anılır; bağın durduğu alan kişiye kapalıysa küme hiç yoktur. İzin alanı o satırda gösteriyorsa sayılır; yalnız bazı kayıtlarda kapanabilen alanda (`whole`) sayı ve sıra satırın işaretini de sorar. Satırı ve alanı aynı izin açmalıdır: iki rolden biri satırı, öteki alanı açıyorsa kayıt sayılmaz. Çöpteki kayıt sayılmaz.
  - Kayıt bir kümede bir kez sayılır, aynı alandan kaç kez bağlı olursa olsun (Root ve Cap'te aynı kaynakçı). İki ayrı alandan bağlıysa iki kümededir.
  - Koşul `readLinkedBy` gibi satırdan sorulur (`coversRow`). Liste kuralının küme biçimi (`rowFilter().covers`) denemede 1,9 saniyeye çıktı, bu biçim en çok 0,17 saniyedir.
- Kayıt yazılmaz, göç yoktur (`record_link_to_field` yeter). İki yeni rota `route-table.test.ts`'e girer. `docs/03` ve `docs/07` güncellenir.
- Hız: düzen ve değerler 0,3, bağlılar 0,5 saniyenin altında (100.000 kayıt, 5.000 bağı olan hat); dört kişiyle ölçülür: taşeron, NDT firması, iki rollü kişi, hepsini gören. `bench/records/run.ts --card`.

### Parça B: ekran

- `apps/web/src/card/`: `CardPanel` (kabuk, sekmeler, başlık), kutular, `use-card.ts` (okuma), `card-lines.ts` (saf). Değerler `CellContent` ile çizilir. Kart tür, alan ve paket bilmez. Kodu ilk açılışta yüklenir.
- **Okuma sırası.** Sunucu kişi başına aynı anda 3 okuma alır. Kart isteklerini tablonun sırasından (`desk.asking`) ister, 503'ü `patience.ts` bekler; düzen tür ve damga başına bir kez okunur; bağlılar kayıttan sonra. Art arda geçişte 150 ms beklenir, yoldaki eski cevap yazılmaz.
- **Damga.** Damgası tablonunkinden farklı cevap yazılmaz, tablo yeniden okunur; tablo yeniden okunurken kartın değerleri hemen kalkar, kabuğu ve sekmesi kalır. Oturum başkasınınsa (`person_changed`, `isOver`), tablo kişiye kapandıysa ya da okunamadıysa kart hiç çizilmez.
- **Yeniden okumanın sınırı.** Kartın üç cevabında 404 ve 403 tabloyu yeniden okutmaz, §4'ün cümlesi yazar (hazır `answerOf` bunu yapmaz). Kart yüzünden yeniden okuma art arda en çok 3 kezdir ve satırların gelmesi bu sayacı sıfırlamaz; sonra kart okunamadığını söyler, tablo kalır.
- Kart `TableWindows` düzeyinde durur ama pencere sayılmaz (`isAnyOpen` onu görmez). Tablo etkin satırını yukarı bildirir, "Eski değeri yaz"ı karta verir. Hücre düzeltilirken, yeni satırda ve süzgeç kutusundayken kart geçmez. "Tabloyu düzenle", "Değiştir" ve ekleme kartın üstünde açılır, onu kapatmaz.
- Tabloda o satıra yazılan değer kaydolunca kart yeniden okunur; kart kendi başına süreli okuma yapmaz. Kayıt artık görünmüyorsa cümlesi yazar.
- Sekme seçimi kart açık kaldıkça ve satırdan satıra geçerken korunur; o sekme yeni kayıtta yoksa Genel'e döner.
- Klavye: Ctrl+Enter `keys.ts`'e girer ve odağı kartın başlığına götürür. Escape kartı yalnız odak karttayken kapatır; odak tablodaki hücresine `leadBack` ile döner. Sekmeler ok tuşlarıyla. Kart `complementary` bölgedir, odağı hapsetmez; tam ekranken `dialog`dur ve hapseder.
- Telefonda geri tuşu kartın adımını geri alır; kart `ui/back.ts` kullanmaz, yalnız kartın üstünde açılan bölmeler kullanır.
- Metinler `messages-card.ts` (TR ve EN).

### 7a'nın kabul ölçütleri

- [x] (`engine/tests/cards/card.test.ts`, `card-random.test.ts`) **K1** Tanıma eklenen, adı değişen, kaldırılan ve geri gelen sütun kod değişmeden kartta öyle görünür. §1'deki sayılmayanlar dışında görünen her alan kartta tam bir kez yer alır (hazır bütün türler ve rastgele tanımlar). Bekleyen alan hiçbir yerde "–" yazmaz. Anahtarları ters çevrilmiş tanım aynı kartı verir.
- [x] (`card-random.test.ts`, `api/src/records/card.db.test.ts`; son cümlesi `web/src/modules/table-card.test.tsx`) **K2** Kişinin görmediği alanın, kümenin ve kaydın adı, sayısı ya da varlığı, tablonun bugün verdiği işaret dışında (`closed`, `hasHidden`), hiçbir cevapta geçmez; görmediği kayıtla olmayan kayıt üç uçta da aynı cevabı alır. Bağlı sayısı yalnız gördüklerini sayar, `whole` alanı kapatan uydurma rolle ve iki rollü kişiyle de. Rol daralınca ya da oturum değişince eski değer ekranda kalmaz.
- [x] (`cards/unmet.test.ts`, ekranda `card/card-lines.test.ts`) **K3** `visible_when` sağlanmayan alan çizilmez; koşul alanı kapalıysa da.
- [x] (`ready-cards.test.ts`) **K4** `detail` görünümü olmayan her hazır türün kartı açılır; numarasız dört türün başlığı vardır.
- [x] (`table-card.test.tsx`, `writing-random.test.tsx`, `e2e/tests/card.spec.ts`) **K5** Kart açıkken tabloda gezilir, süzülür, yazılır; kart etkin satırı izler; yazılan değer kartta görünür. Kartı açmak, satır değiştirmek, bağlı kayda geçmek, kapatmak ve geri tuşu süzgeci, aramayı, sırayı, kaydırmayı ve etkin hücreyi değiştirmez; bekleyen yazışı sormaz ve silmez.
- [x] (`table-card.test.tsx`, `card.spec.ts`) **K6** Bağlantı başka oturumda tabloyu ve kartı açar; girişten sonra da. Yetkisiz kişi hiçbir şey öğrenmez. Silinmiş kaydın bağlantısı tabloyu yeniden yeniden okutmaz.
- [x] (`table-card.test.tsx`, `use-card-place.test.tsx`, `card.spec.ts`) **K7** Bağlı kayıt aynı kartta açılır, geri ok ve tarayıcının geri tuşu aynı yere döner; X her durumda tabloya döner, siteden çıkarmaz. Kart açıkken süzgeç yazılıp silindikten sonra da böyledir ve sonraki geri tuşu kart açmaz.
- [x] (`card/card-history.test.tsx`, `card/write-old.test.tsx`, `table-history.test.tsx`, `e2e/tests/history.spec.ts`) **K8** Geçmiş sekmesi bugünkü panelin yaptığı her şeyi yapar ("Eski değeri yaz" dahil) ve üç yerden açılır; her satır doğru kişiyi ve zamanı gösterir.
- [x] (Parça P; `ready-packages.test.ts`) **K9** Hazır yeni projede Position kaynakta hiçbir yerde sorulmaz ve kaynakçı kontrolüne girmez; kaynakçı testinde durur.
- [x] (`card.spec.ts`: kart 0,12, satırdan satıra 0,22 saniye, 1.200 kayıtla) **K10** Klavye, 375 piksel telefon ve ekran okuyucu yolu. Kart 1, satırdan satıra geçiş 0,5 saniyenin altındadır.
- [x] (`ready-cards.test.ts`, `card.spec.ts`) **K11** NDT sekmesinde yalnız değeri olan yöntemler durur; bugün bu, oranı 0'dan büyük olanlardır. Oranı 0 olan ve kuralın söz etmediği yöntem, adı ve sayısı dahil, çizilmez. `piping` 1.3.0 ile kurulmuş projede de böyledir.

**Bozma testleri:** bölümde olmayan alan düşerse K1; kaydın kendisi sorulmazsa, kapalı alanın kümesi söylenirse, sayı görünmeyeni sayarsa ve damga sorulmazsa K2; koşul sorulmazsa K3; geç gelen cevap yazılırsa, adımın durumu taşınmazsa ve kart ayrılmak sayılırsa K5; 404 tabloyu yeniden okutursa K6; geçmişe adım eklenmezse ve süzgeç yazan `card`'ı silerse K7; yan alan sayılırsa K11 düşmelidir.

### 7a'nın deneme senaryosu

1. TEST-001'de weld log'u açın, fareyi bir satırın üstüne getirin ve numarasının yanında çıkan düğmeye basın: kart sağda açılır, satır maviye boyanır.
2. Ok tuşuyla alttaki satırlara inin: kart onları izler. NDT sekmesine geçin, satır değiştirin: sekme NDT'de kalır ve yalnız istenen yöntemler ile oranları görünür.
3. Genel'de Isometric'e basın: izometrinin kartı aynı yerde açılır, "Weld" sekmesinde (yeni açılan projede adı "Welds") kaynakları görünür; geri okuyla kaynağa dönün.
4. Zincir simgesine basın, bağlantıyı yeni sekmede açın: weld log o kartla gelir.
5. Eklediğiniz sütunu "Ek alanlar"da görün.
6. Yeni bir proje açın: weld log'un sütunlarında ve yeni kaynak satırında Position yoktur; RT category'de Penalty ve Welder production renkli etiketle yazar.

## 7b'nin tarifi: kartta düzeltme

Üç parça, sırayla: K (sunucu ve kuyruk), Y (kartta yazma), T (telefon, çok bağlı alan, tarayıcı). Kayıt yazan iş olduğu için bu tarif ve kod birer kez denetlenir.

### Kural

- **Kart kuyruğun bir "görünümü"dür.** Kart aynı `WriteStore`'a, kendi sütunlarıyla kurulmuş bir `CellWrites` (`createCellWrites`) ile yazar. İstek, bekleme, çakışma, ret ve saklama kodu tektir; ekranda ikinci bir istek yolu yoktur. Kaydın tabloda, süzgeçte ya da tablonun türünde olması gerekmez: sunucu yazarken görünümü sormaz.
- **Neyin yazılabildiğini sunucu söyler.** Kartın düzenindeki alan, tablonun sütunuyla aynı işlevden (`cellWrite`) gelen `write` tanımını taşır; yalnız yeni kayıtta yazılan (`only: 'create'`) alanda ve bağdan okunan alanda yoktur. Bir kayıtta yazılıp yazılamadığını kaydın kendi `can.writable`, `closed` ve kapalı bağı söyler; kararı tablodaki işlev (`columnUse`) verir. Bu yine yalnız ipucudur: yazmayı sunucu denetler.
- **Yalnız okunan tablonun önündeki kartta da düzeltilir** (proje sahibinin 29 Aralık 2026 kararı, 163. karar). NDT log, Penalty welds gibi tabloların hücrelerine yazılmaz; oradan açılan kartta kişi, weld log'da zaten değiştirebildiği değerleri değiştirir. Ölçü yalnız kişinin yetkisidir, tablonun `edit` ayarı değildir. Kaydetme hali, geri alma ve ayrılma sorusu o tablonun altında çıkar.
- **Kart görünümünün kimliği** `<tablo>|card|<tür>` biçimindedir: hangi tablonun önünde ve hangi türün kartı olduğu ondan okunur, hiçbir tablonun kimliğiyle çakışmaz. İki tür aynı kimliği paylaşmaz, yoksa yazış yanlış türe giderdi.
- **Ctrl+Z sayfanındır.** Sayfa, görünümün kimliğinden hesaplanır (`pageOf`: `|card|` öncesi) ve **hiçbir yerde ayrıca saklanmaz**, böylece bir adım onu yitiremez. "Son yapılan" sayfaya göre aranır; satırı, istek türünü ve sütunlarını bulan her yer görünümün kendisini kullanır. Böylece kartta ve tabloda yapılanlar tek sıradadır; hiçbiri atlanmaz. Bağlı kayıtta kartta yapılan da o sıradadır. Başka tabloya geçince o tablonun sırası başlar (bugünkü gibi).

### Parça K: sunucu ve kuyruk

- `cards/`: `CardField.write` yalnız `facts`, `places`, `group` ve alanın kendi `links` kutusunda gelir; başlıkta, `own_links`'te ("Bu kaydın bağlandıkları"), `linked`, `rows` ve `through` alanlarında hiç gelmez: aynı alan kartta tek yerde yazılır ve bütün kaynakçıları gösteren satır 1. kaynakçının yerine yazmaz. Grup sütununda `write` öğesiz gelir (öğeyi satır verir), sıralı yerin her alanında `slot` ile. Arşivlenmiş projede ve kayıt modeli hazır olmayan türde hiç gelmez. `opens` (hücreden kayıt açma) kartta gelmez. `ANSWER_FORM` artar. Kapalı alanın `write`'ı da hiçbir cevapta geçmez.
- **Sayfaya göre süzen yerler** `pageOf` ile karşılaştırır: `nextStep`, `onItsWay`, `withTyping` ve `typedIn`, `withoutRedo`, `settledSteps`, `fallen`, `pressed`, `questionOf`, `undoSeen`, `rules-step`. **Görünümle kalanlar:** `Pending` ('revert' dahil; onun görünümü adımınkidir, basılan sayfanınki değil), `OpenedRow`, `isBackIn`, `returnedSince`, `withRights`, `versionBefore`, `reread`, `knownIn`, `reversalOf`, `rowFrom`.
- **Kartın okuduğu her kayıt** `store.saw(kart görünümü, [kayıt], turn)` ile girer; `turn` istekten önce alınır. Cevapsız kalan geri alma da böyle çözülür.
- **Yazılan, öteki görünümde de hemen görünür**, kayıt orada kuyruğun bildiği bir satır olmasa da: `rowOf` daha yeni sürümü bilen öteki görünümlere bakar. Hücre, eski değere bir an bile dönmez. Yazılmayan sütunlar (kuraldan, bağdan okunan) için liste, kart görünümünde kaydolan her işlemden (yazış, geri alma, yineleme) sonra bir kez `renew` ile yenilenir; satırlar oynamaz, etkin hücre değişmez.
- **Çakışmada** sunucunun verdiği satır, kaydı bilen bütün görünümlere işlenir: "onunki" diye gösterilen değer ile "benimki"nin üstüne yazdığı değer hep aynı satırdandır.
- **Depoda tek açık kutu vardır.** `leave` ve `close` görünümle çağrılır ve yalnız o görünümün kutusuna dokunur; "Geri al" ve "Yinele" kutu hangi görünümde olursa olsun önce ona sorar.
- **Bildirim, işaret ve liste satırı** sütununu ve kaydını kendi görünümünden bulur (iki türde aynı adlı alan vardır: `line`, `area`). Kaydın numarası yazışla ve adımla birlikte taşınır; bilinmiyorsa türün adı yazar.

### Parça Y: kartta yazma

- **Değere basınca** yerinde kutu açılır, tablonun düzenleyicisidir (`CellEditor`). Yazılabilen değer klavyede bir düğmedir; üstüne gelince mavi zemin ve kalem çıkar, dokunmatik ekranda kalem hep durur. İlk kutunun başlığının yanında "Değiştirmek için değere basın" yazar; kişi o kayıtta hiçbir şey yazamıyorsa yazmaz. Kutu eski değer seçili açılır: yazılan onun yerine geçer, ok tuşları kutunun içinde kalır (164. karar). Birden çok değer tutan alanda imleç sondadır, eskiler seçili gelmez (165. karar): ilk harfle hepsi sorulmadan giderdi.
- **Bağlı kaydın adına basmak kartını açar** (158. karar). Bağı değiştirmek için yanındaki kaleme basılır. Boş bağda kalem yerine değerin kendisi basılır.
- **Tuşlar:** Enter yazar ve odağı aynı değerde bırakır; Tab ve Shift+Tab yazar ve sonraki yazılabilen değeri açar (kutu sırasıyla, sekmenin içinde; sonda kalır); Escape yazılanı bırakır ve kartı kapatmaz; kutu kapalıyken Escape kartı kapatır. Kutudan başka yere basmak yazar. Ctrl+Z ve Ctrl+Y kart odaktayken de çalışır.
- **Hali** değerin yanındadır: kaydedilirken işaret, kaydolunca 2 saniye "Kaydedildi", bekliyorsa "Bekliyor". Reddedilen metin değerin yerinde kırmızı durur, altında nedeni ve tablodaki düğmeler (`ProblemText`): başkası değiştirdiyse "onunki / benimki", ana yüklenici seçildiyse "bütün taşeronlar görecek" onayı. Kart kapansa da listede kalır.
- **Kart yazarken değişirse:** açık kutu, kaydın yeniden okunmasıyla kapanmaz ve metnini yitirmez. Yeniden okuma başarısızsa eldeki kayıt kalır ve üstünde "Yenilenemedi" notu çıkar. Kutusu açık ya da bekleyen, reddedilen metni olan alan ve grup satırı, koşulu düşse ya da değeri boşalsa da çizilir. Kutu başka bir nedenle sökülürse metni hemen "Kaydedilmedi" listesine girer. Kart başka kayda geçerse, sekme değişirse ya da kapanırsa kutudaki yazılır (tablodan ayrılmak gibi). Yetki ya da tanım değişip tablo yeniden kurulursa metin "Kaydedilmedi" listesindedir.
- Bir alan yazılınca koşulu değişen alanlar (`unmet`) kendiliğinden gelir ya da gider: kart yazılan sürümle yeniden okunur.
- **Geri al bildirimi** kart tam ekranken kartın içindedir; tablonun altındaki satır orada örtülüdür.
- **"Kaydedilmedi" listesi** kartta yazılanı da gösterir: kaydın numarası, alanın adı, nedeni; "Kartta göster" kaydın kartını o alanın sekmesinde açar.
- **"Eski değeri yaz"** artık bağlı kayıtta, süzgece uymayan kayıtta ve tabloda sütunu olmayan alanda da çalışır.
- Kart başlığındaki özet ve bağlı kayıt listelerinin satırları düzeltilmez; satır içi tablo (`rows`), dosya ve ek alanı olan bağ (`through`) da. Rol, tür ve alan adı ekranda geçmez.

### Parça T: telefon, çok bağlı alan, tarayıcı

- Dokunarak basılınca kutu tablonun bölmesinde açılır (`EditSheet`), tam ekran kartın üstünde. Geri tuşu önce bölmeyi kapatır.
  - Fareyle basılan yerinde, parmakla basılan her genişlikte bölmede açılır (`pressedBy`). Ekran okuyucunun basışı dokunmatik ekranda bölmeyi açar.
  - Bölmenin okları kartın değerlerini Tab'ın sırasıyla gezer; sonda bölme kapanır. Bölme kapanınca odak aynı değerdedir. "Geçmiş" düğmesi kutudakini yazar ve kartın Geçmiş sekmesini açar.
- **20'den çok bağı olan alan kartta düzeltilir** (karar 0024 §3'ün sözü): kalem, bağları tek tek gösteren bir liste açar; her birinin yanında "Çıkar", üstünde arayıp ekleme. Kaydedilen yalnız eklenen ve çıkarılandır (`add`, `remove`); görülmeyen bağ yerinde kalır ve kaç tane olduğu söylenmez, yalnız "size açık olmayan bağlar var" yazar.
  - Kutu (`grid/write/editors/LinksEditor.tsx`) hem ekleneceği arar hem bağlı olanları süzer. "Çıkar"a basılan satır çizili durur ve "Geri koy" der; kaydedilene kadar hiçbir şey gitmez. Uzun listenin yalnız görünen satırları çizilir. Kutuda kalan yazı eklenmek istenmiş sayılır ve sunucuda aranır, bulunamazsa söylenir.
  - Değişikliğin metni "+ W-030; − W-002" biçimindedir (`grid/write/link-change.ts`): "Kaydedilmedi" listesinde ve düğmelerde bütün liste değil bu yazar. Yazışın listenin değişikliği olduğu yazıldığı anda işaretlenir (`isChange`) ve onunla saklanır: bağ sayısı sonra 20'ye inse de değer yine listede açılır, metin düz kutuya girmez.
  - Cevap gelmeden yeniden açılan listede önceki yazış düşerse (yanlış numara, ret, başkasının değişikliği, sunucu hatası) dediği listede görünür ve kişi tersini söylemedikçe sıradaki yazışla birlikte gider; Esc onu silmez. Numarası aranırken "Çıkar" denen bağ, numara bulununca da çıkarılmış sayılır.
  - Aynı listeyi arada başkası değiştirdiyse sorulur. "Benimki yazılsın" denince onun eklediği ve çıkardığı da kalır: listeden yazılanda istek yalnız kişinin kendi değişikliğidir (`ownLinkEdit`). Tablodaki kısa hücrede bugünkü gibi yazılan metnin bütünü geçerlidir.
  - Ek alanı olan bağ (`through`) burada da düzeltilmez.
- Tarayıcı testleri, hız ve ekran görüntüleri.

### 7b'nin kabul ölçütleri

- [x] **Y1** Hazır bütün türlerde ve uydurma pakette, tabloda yazılabilen her alan kartta da yazılabilir; tabloda sütunu olmayan, kişinin yazabildiği alan da. Kişinin yazamadığı alanda düğme, kalem ve `write` yoktur; kapalı alanın adı cevapta geçmez. Aynı alan kartta yalnız bir yerde yazılır. Arşivlenmiş projede hiçbiri yazılmaz. (hazır türler `ready-cards.test.ts`, uydurma tür `card-writes.test.ts`, sunucu `card.db.test.ts`, ekran `table-card-writing.test.tsx`; yalnız okuyan kişi, arşivli proje ve NDT log'un önündeki kart `card-writing.spec.ts`)
- [x] **Y2** Kartta yazılan değer sunucuda tek işlem ve alan başına bir değişiklik satırı olur; tabloda aynı satırda hemen görünür. Tabloda olmayan kayıtta (bağlı, süzgeç dışı, bağlantıyla gelinen) da böyledir. Liste yenilenene kadar da eski değer görünmez (`renew` bekletilerek). (`table-card-writing.test.tsx`, `write-store-card.test.ts`, `card-writing.spec.ts`)
- [x] **Y3** Ctrl+Z kartta ve tabloda yapılanları tersine tek sırayla geri alır, Ctrl+Y yineler; hiçbir adım atlanmaz, hiçbir kayıt sorulmadan silinmez (rastgele dizilerle: iki tür, iki sayfa, ad araması, tam ekran). Sayfa yenilenince eski adımlar bugünkü gibi yoktur; sonra yapılanlar atlanmaz. (tarayıcı: tablo, kart ve bağlı kayıt tek sırada, `card-writing.spec.ts`; rastgele diziler `write-store-random.test.ts`, `writing-random.test.tsx`)
- [x] **Y4** Yazılan her değer ya kayıtlıdır, ya bekler, ya kişiye gösterilir: kart kapanınca, satır değişince, bağlı kayda geçince, sekme değişince, kart yeniden okununca, bağlantı kopunca, ikinci kutu açıkken okuma başarısız olunca ve çıkışta (rastgele dizilerle). (tarayıcı: bağlantı kesikken yazıp kartı kapatma, `card-writing.spec.ts`; rastgele diziler `writing-random.test.tsx`, çok bağlı alanda `write-store-links-random.test.ts`)
- [x] **Y5** Başkası aynı alanı değiştirdiyse sorulmadan ezilmez; soru ve iki düğmesi karttadır. Çakışma tabloda doğup kartta, kartta doğup tabloda cevaplanınca da gösterilen değer ezilen değerdir. Kart açıkken tabloda aynı hücreye yazılırsa iki yazış sırayla gider. (`table-card-said.test.tsx`, `write-store-card.test.ts`, `card-writing.spec.ts`)
- [x] **Y6** Kartta yazılan hiçbir değer başka kayda gitmez: kutu açıldığı kaydındır, kart o arada başka kayda geçse de. (`table-card-writing.test.tsx`)
- [x] **Y7** Koşulu değişen alan yazıştan sonra gelir ya da gider; açık kutu ya da reddedilen metin varken alan ve grup satırı kalkmaz. (`table-card-writing.test.tsx`, `table-card-said.test.tsx`, `card-writing.spec.ts`)
- [x] **Y8** WPS ve PQR'ın sahibi kartta boşsa boş görünür; ana yüklenici seçilince ve sahip ona çevrilirken uyarı ve onay çıkar, onaysız yazılmaz. (boş sahip ve onay `table-card-said.test.tsx`; hazır pakette ana yükleniciye çevirme `card.spec.ts`)
- [x] **Y9** "Eski değeri yaz" tabloda olmayan kayıtta ve sütunda çalışır. (`table-card-said.test.tsx`; bağlı kayıtta `card-writing.spec.ts`)
- [x] **Y10** Klavye, 375 piksel telefon ve ekran okuyucu yolu. Basıştan kutunun açılmasına 0,1, Enter'dan kapanmasına 0,2 saniyenin altında. (telefon ve ekran okuyucu `table-card-touch.test.tsx`, telefon `card-touch.spec.ts`, klavye ve hız `card-writing.spec.ts`: ortanca ikisi de 0,03, en uzunu 0,03 ve 0,05 saniye, 1.200 kayıtla)
- [x] **Y11** 20'den çok bağı olan alanda ekleme ve çıkarma ötekilere ve görülmeyen bağa dokunmaz. (`table-card-links.test.tsx`, `link-change.test.ts`; gerçek sunucuyla `write-queue.db.test.ts`; 26 bağ ve başka firmanın görülmeyen WPS'i `card-touch.spec.ts`)

**Bozma testleri:** `write` hak sorulmadan gelirse Y1; adım sayfa yerine görünümle aranırsa ve iki tür aynı görünüm kimliğini alırsa Y3; çakışma satırı öteki görünüme işlenmezse Y5; okuma hatası eldeki kaydı silerse Y4; `own_links` yazılabilir gelirse Y1; kutu ayrılırken yazılmazsa Y4; kutunun kaydı yerine kartın o anki kaydı kullanılırsa Y6; onay sorulmazsa Y8; bütün bağlar `replace` ile gönderilirse Y11 düşmelidir.

### 7b'nin deneme senaryosu

1. TEST-001'de weld log'da bir kaynağın kartını açın, Weld date'e basın: kutu, tarih seçili açılır. Yeni tarihi yazıp Enter'a basın: yanında "Kaydedildi" yazar, tablodaki satır da hemen değişir.
2. Tab ile sonraki değere geçin, bir şey yazıp Escape'e basın: yazdığınız bırakılır, kart açık kalır.
3. Ctrl+Z'ye basın: kartta yazdığınız geri gelir. Sonra tabloda bir hücreye, ardından kartta bir değere yazın ve iki kez Ctrl+Z'ye basın: sondan başlayarak ikisi de geri alınır.
4. WPS'in yanındaki kaleme basıp başka bir WPS seçin; WPS'in adına basınca ise kartı açılır.
5. Isometric'e basın, açılan kartta bir değeri düzeltin, geri okuyla kaynağa dönün.
6. NDT log'dan bir kaynağın kartını açıp Weld date'i değiştirin: tablo salt okunur, kart yazılır (163).
7. Diameter'a harf yazın: yazdığınız kırmızı durur, altında nedeni yazar; hiçbir şey kaydolmaz.
8. Telefonda bir değere dokunun: altta bölme açılır; telefonun geri tuşu önce bölmeyi, sonra kartı kapatır.

### 7b'nin bilinen sınırları

- "Eski değeri yaz", tablonun yazabildiği hücrede eskisi gibi kişiyi o hücreye götürür; bağlı kayıtta, süzgece uymayan kayıtta ve sütunu olmayan alanda kart yazar ve değerin sekmesini açar.
- Kart tam ekranken "… hücre kaydedilmedi" yazısına basmak kartı kapatır; liste tablonun altındadır.
- Kartın türü bu sayfada hiç açılmadıysa (sayfa yenilenince) listede tür adı yerine "Bu listede görünmeyen kayıt" yazar.
- Kendi sekmesi olan büyük grubun (NDT gibi) yalnız dolu satırları çizilir (161): boş satıra ilk değer karttan yazılmaz.
- Kartta olmayan izometri ya da spool açılmaz ("bu numarada kayıt yok" yazar); o, tablodadır.
- Bağlı kayıt düzeltilince arkadaki tablo bir kez yenilenir, kendiliğinden süzülmez.

## 7c'nin tarifi: "Kartı düzenle"

Kararlar 166 ile 169; on resim onaylandı. **Kart sekmelerden, sekme sıralı başlıklardan, başlık sıralı alanlardan oluşur**; yönetici üçünü de herkes için düzenler. Ekrandaki sözcük "kutu" değil "başlık"tır. Beş parça: A (gizle, taşı, yeni başlık, yeni sekme), B (var olan başlık), C (var olan sekme), D (sürükleme, telefon) sırayla; K (okuyanın katlaması) bağımsızdır, en küçüğüdür, araya girebilir. A'dan sonra yönetici işini görebilir. Göç ve yetki olduğu için bu tarif ve A'nın kodu birer kez denetlenir; ötekiler ekran işidir.

### Düzen nerede durur

Kayıt türünün yeni ve isteğe bağlı bölümünde, `record_types.<tür>.card_layout`:

```json
"card_layout": {
  "tabs": [
    { "id": "general", "boxes": [
      { "id": "box_3f9a0c71be24", "label": { "tr": "Yeri", "en": "Location" }, "fields": ["iso", "line"] },
      { "id": "box_7c6b5a493827", "fields": ["group:sides"], "off": true },
      { "id": "rest", "fields": [] }
    ] },
    { "id": "tab_a1b2c3d4e5f6", "boxes": [{ "id": "box_0d1e2f3a4b5c", "fields": ["group:ndt"] }] }
  ],
  "hidden": ["noi_no", "noi_date"]
}
```

§5'in "`detail`'e sekme ve gizleme için iki anahtar" sözü yetmez: `sections` düz bir listedir, sekmenin kendi adı, sırası ve birden çok başlığı vardır. Öteki nedenler:

| | `detail` görünümünü genişletmek | **`card_layout` (seçilen)** |
| --- | --- | --- |
| `detail` görünümü olmayan tür (hazır türlerin çoğu) | Yeni görünüm, kimlik, ad ve modül uydurulur | Aynı yol |
| Birden çok `detail`, `extensions` | Hangisine yazılacağı belirsiz | Yalnız ilk düzenin kaynağıdırlar |
| Başlığa konan eklenmiş sütun | **Artık kaldırılamaz:** `sections` arşivin engelidir (`BLOCKING_PLACES`) | Kaldırılır; adı düzende kalır, geri gelince yerini bulur |
| Bugün olmayan ad | Doğrulayıcı reddeder | Hata değildir, bir şey söylemez (6b-6'nın `layout`'u gibi) |

- `fields`, `detail` bölümünün diliyle yazılır: `weld_no`, `iso.revision`, `welders`, `group:sides`, `weld.iso` (ona bağlı liste). Bir başlıkta ya düz alanlar ya da **tek bir tablo** (sıralı yer, çoklu bağ, satır tablosu, grup, bağlı liste) durur. `label` yoksa başlığın adı içindekinin, tek başlıklı sekmenin adı başlığının adıdır; birden çok başlığı olan sekmenin adı hep yazılır. Tek başlığın adı değişince sekme eski adında kalır, o ad o zaman yazılır (172).
- Sabit kimlikler: `general`; `rest` ("Öteki bilgiler"), `custom` ("Ek alanlar"), `parents` ("Bağlı olduğu kayıtlar"). Ötekileri sunucu rastgele üretir.
- **Hiçbir yerde yazmayan ad düşmez:** eklenmiş alan `custom`'a, gerisi `rest`'e, tablodaki sırasıyla girer (tabloysa `rest`'in altında kendi başlığıyla). Doğal yerindeki ad bu ikisine yazılmaz. Bağlı liste bunun dışındadır: düzende adı yoksa Bağlantılar'da durur. Kendi alanı olmayan yol (`iso.revision`, grup hücresi) başlığı kalkınca `rest`'e adıyla yazılır, yoksa düşerdi.
- Paket dosyası `card_layout` taşıyamaz (iki doğrulayıcı). Bölüm olduğu gibi hiçbir cevaba konmaz. Kartın başındaki alanlar (`header`) `detail`'de kalır.

### Kural

- **İlk yazış** kişiye bağlı değildir: `readyLayout`, bugünkü düzeni türün **bütün** alanlarından kurar (henüz çalışmayan, dosya ve düzenleyene kapalı olan dahil). Genel: `parents`, bölümler (düz alanlar bir başlık, her tablo kendi başlığı), `rest`, kalan tablolar, `custom`. Sonra her büyük grup ve her bağlı liste birer sekme. İki bölüme bölünmüş grup iki başlıktır (`group:sides:side_1`). Başlığın adı, bugün çizilenlere bakan ve her şeyi gören kişinin kartındaki addır; o gün çizilmeyen alan bu adı değiştirmez. Kaydedilene kadar hiçbir şey yazılmaz.
- **Düzenlenen:** bütün başlıklar (adı, sekmesi, sırası, alanları, açıklığı) ve Genel dışındaki sekmeler (adı, sırası). **Sabit:** Genel adıyla ilk, Bağlantılar ve Geçmiş son sekmedir, bu ikisinin içi düzenlenmez; "Öteki bilgiler" ve "Ek alanlar" adlarıyla Genel'dedir, orada sıraları değişir.
- **Kaldırma bilgi kaybettirmez.** Kalkan başlığın ve işareti kaldırılan alanın yeri "Öteki bilgiler"dir (eklenmiş sütununki "Ek alanlar"); kalkan sekmenin başlıkları adlarıyla Genel'in sonuna geçer. Tablo başlığı kaldırılmaz, kapatılır.
- **Herkes için üç ayrı söz:**
  - *Kapat* (başlık, `off`): başlık ve altındakiler kimsenin kartında yoktur; düzende yeri ve içi durur, açılınca aynen gelir.
  - *Gizle* (tek alan, `hidden`): alan başlığından çıkar; geri getiren, hangi başlığa gideceğini seçer.
  - *Kaldır* (başlık): alanları kartta kalır, yalnız başlık gider.
- "Öteki bilgiler" kaldırılamaz, **kapatılabilir**; "Ek alanlar" ikisi de olmaz (alanı tek tek gizlenir). Böylece sonradan eklenen sütun, "Öteki bilgiler" kapalıyken de kartta görünür. "Öteki bilgiler" kapalıyken bir başlık kaldırılırsa özet, içindekilerin kartta görünmeyeceğini yazar.
- Kapalı başlıktaki ve gizlenen alan sekmelerde, kartın başındaki alanlarda ve "Bu kaydın bağlandıkları"nda, kapalı bağlı liste Bağlantılar'da da çizilmez. Yazılı baş alanları gizlendiği için boşalırsa yerine özet alanı gelmez. Kaydın numarası ve numarasız türde adı veren bağ (`namedBy`) değişmez; `namedBy` D4'ün tek istisnasıdır. Geçmiş sekmesi değişikliklerini göstermeyi sürdürür (170. karar).
- **Bunlar yetki değildir.** Kaydın cevabı (`values`, `can`), tablo ve yazma denetimi değişmez. Düzenin cevabı kapalıyı ve gizliyi hiç anmaz; onları yalnız "Kartı düzenle"nin cevabı söyler.
- **Düzenleyenin göremediği alan** adıyla da sayısıyla da söylenmez, yeri korunur. Henüz çizilmeyen alan ve kaldırılmış sütunun adı da öyledir: sunucu, söylemediği adı önce **kabında** tutar (aynı başlık ya da `hidden`), başlığı da sekmesinde; "eski solundakinin yanı" yalnız o kabın içindeki sıradır. Solundaki gizlenince ya da taşınınca söylenmeyen ad onunla gitmez, `hidden` içine kendiliğinden girmez ve çıkmaz. Kabı kalkarsa kaldırma kuralı işler.
- **Boş başlık ve boş sekme kaydedilmez:** ekran "Boş; kaydedince kalkar" der. `rest` ve `custom` bunun dışındadır: düzende hep vardır, boşken de, ve düzenleyene hep söylenir. Şema ve göç, ikisinin Genel'de birer kez durduğuna ve `custom`'ın `off` taşımadığına bakar. Sekmede kişinin göreceği bir şey yoksa sekme onda çizilmez.
- **Sınır iki tanedir.** İstekte en çok 30 sekme, 100 başlık, 400 ad: ret yalnız söylenenleri sayar (`planArrangeCard`). Belgenin kendisi 60 sekme, 200 başlık, 800 ad taşır (şema ve iki doğrulayıcı): düzenleyenin göremediği başlık ve ad onunkilerin yanında saklanır, ret onları sezdirmez. Belge sınırı aşılırsa önce bugün olmayan adların sonuncuları düşer; canlı ama görülmeyen ad düşmez. Göçün sınırı belgeninkinden dar olamaz.
- **Kimlik:** yazılmamış düzende başlığın ve sekmenin kimliği, o kişiye **söylenenlerin** kendi içindeki sırasıdır; sunucu `POST`'ta aynı hesabı yapar. Kalıcı kimlik ilk kayıtta üretilir.
- **Bir şeyi iki ad anlatıyorsa dar olan alır** (hücre, öğe, bütün grup); başlıkların sırası kimin aldığını değiştirmez.
- Düzen yazılınca sekmeyi yalnız `tabs` söyler. Yalnız dolu satırlarıyla çizilen grup (161), nerede dursa, dörtten çok öğesi **ve kişinin gördüğü birden çok alanı** olandır (henüz çalışmayan alan da sayılır); düzenlenmemiş karttaki ölçünün aynısıdır. Tanıma bakılsaydı yalnız bir alanı gören, görmediği alanın varlığını sezerdi (D2, D5). `ndt_rule` içindeki `rates` tek alanlıdır, bütün satırlarıyla kalır. Sekmenin adındaki sayı, Genel dışında, içindeki dolu satırlarla bağlı kayıtların toplamıdır. Sekmenin tek başlığının adı, yalnız sekmeninkiyle aynıysa yazılmaz.
- **Sonradan değişen sütun:** eklenen "Ek alanlar"a girer; adı değişen değişir; kaldırılan kalkar, geri gelen eski başlığına ya da gizliliğine döner. Tablonun ortak sırası yalnız `rest` ve `custom` içini etkiler. Kurulu proje paketin yeni sürümüne geçmez; bir gün geçerse kural aynıdır.
- **Kim:** rolleri değiştirebilen (`access: { kind: 'roles' }`), etkin projede, okuyabildiği türde. Düğmeyi kartın cevabındaki `design: true` söyler, ekran hesaplamaz.

### Parça A: gizle, taşı, yeni başlık, yeni sekme

Dört adım; ilk üçünde ekran değişmez. A1 iki işlemedir: önce şema ve okunan düzen (D1 ile D3), sonra `planArrangeCard` (D4, D5, D8). Şema ve sunucu sekmeyi, adı ve kapatmayı baştan bilir; sonraki parçalar göç istemez.

**Adım A1, şema ve hesap** (`schema/`, `docs/03`, `tools/`, `libs/definition/`, `libs/engine/src/cards/`)
- `cards/layout.ts`: `readyLayout` ve düzenin okunması. `cardOf` içindeki `take`, `inTableOrder` ve başlık kuran işlevler aynen kullanılır; ikinci bir kart hesabı yazılmaz. `field-places.test.ts` yeni yeri "alan değildir" listesinde ister.
- `cards/arrange-card.ts`: `cardDesign` (düzenleyene söylenen düzen) ve `planArrangeCard` (yama, ters yama, etki ya da ret; `tables/finish.ts` ile).
  - İstek, söylenen adların her birini bir kez saymalıdır. Göremediği, olmayan ve iki kez yazılan ad aynı reddi alır, adı yinelenmez (`validation_failed`).
  - Yazılan ad sütun adının kuralına uyar (1 ile 60 harf, `parseColumnName`) ve projenin bütün dillerine yazılır; değiştirilmeyen ad dilleriyle kalır. Yeni ad, söylenen sekmelerden ya da aynı sekmedeki başlıklardan biriyle aynı görünemez (`looks`).
  - Etki: yeni, kalkan, kapanan, açılan, adı ya da yeri değişen sekme ve başlıklar; taşınan, gizlenen, yeniden görünen alanlar; kapanan ve gizlenenlerden türün hiçbir tablosunda sütunu olmayanlar (`withoutColumn`). Hiçbir şey değişmiyorsa `same`.

**A1'in ilk işlemesinin notları** (şema ve okunan düzen)
- Kartın hesabı dörde bölündü, cevabı değişmedi: `cards/boxes.ts` (bir başlık neden yapılır), `cards/ready.ts` (düzenlenmemiş kart), `cards/layout.ts` (`readyLayout` ve yazılmış düzenin okunması), `cards/card.ts` (`cardOf`).
- `readyLayout` kimlikleri sıra numarasıdır (`box_000000000001`): kalıcı kimliği kaydeden verir. `rest` ve `custom` içleri boş yazılır, tabloları kendi başlıklarıyla.
- Denetim `tools/card_layouts.py` ve `validator/card-layouts.ts`: ilk sekme, iki sabit başlık, yinelenen başlık kimliği, `custom`'ın açıklığı, sabit adlar, kartın bütünündeki sınırlar.
- Büyük grubun yalnız bir alanını gören kişide o grup, nerede dursa, bütün satırlarıyla çizilir (`isLong`, `boxes.ts`; düzenlenmiş ve düzenlenmemiş kart aynı işlevi sorar). D2'nin "hiç yazılmamış gibidir" sözünün istisnası yoktur.
- Gizlenen bağdan geçip kartın başında duran değer (`doc.title`) ayrı bir addır, bağ gizlenince gitmez. Hazır türlerin başında böyle değer yoktur.

**Adım A2, göç ve rotalar** (`db/migrations/0036_card_layout.sql`, `apps/api/src/projects/tables/card-layout.ts`, `flow.ts`, `sql.ts`, `records/card-routes.ts`)
- `app_card_arranged(önce, sonra)`: tek bir kayıt türünün yalnız `card_layout` bölümü başkaysa o türü verir; biçimine, sınırlara, ilk sekmenin `general` olduğuna ve kimliklerin tekliğine bakar. Adlarda proje dillerinin her birini arar; 60 harf sınırını koymaz, çünkü paketten gelen ad da yazılır. `app_definition_activate_table` (0034'teki hali) onu altıncı izinli fark sayar; geri almanın iki koşulu aynıdır. `about_table` yeter: yeni tablo ve sütun yoktur.
- `GET /projects/:p/cards/:type/design?person=`: `{ baseVersionId, isOutdated, tabs, hidden, undo }`. `person` zorunludur (`samePerson`). `undo` yalnız `patchId` ve `at` taşır: sayılar yalnız kaydedenin kendi cevabındadır, yoksa görülmeyen alan sayıdan sezilir.
- `POST .../cards/:type/layout`: `{ id, person, baseVersionId, tabs: [{ id, label?, boxes: [{ id, label?, off?, fields }] }], hidden, confirmed }`; yeni sekme ve başlıkta `id: null`. `POST .../cards/:type/layout/revert`: `{ id, person, patchId }`. Akış `changeTable`, eylem `arrange_card`, istek sınırları tablonunkiyle ortaktır. Yinelenen istek (`answerBefore`) türü de karşılaştırır.
- `StoredTable`'ın yeri `view` ya da yalnız `type` olur. Kartın değişikliğini tablo paneli, tablonunkini kart "Geri al" diye sunmaz ve uygulamaz (404). `ANSWER_FORM` artar; üç rota `route-table.test.ts`'e, `design` cevabı `outside.db.test.ts`'e girer.
- `layout` isteği kartın bütününü söylediği için gövdesi 64 KiB'a kadardır (`guards.ts`; olağan sınır 8 KiB). Kilit altında, rolleri değiştirebilmenin yanında türü okuyabilmek de yeniden sorulur.

**Adım A3a, ortak akış ve taslak** (`table-design/`, `card-design/`)
- **Akış kopyalanmaz.** `design-run.ts` içindeki "sor, özetle, onayla, cevabı kaybolursa aynı kimlikle yinele" bölümü `table-design/agreed-change.ts` dosyasına çıkar (davranış aynı kalır, testleri değişmez); `card-run.ts` onu kullanır. Taslağın hesabı saf `card-draft.ts` içindedir.

**Adım A3b, ekran** (`apps/web/src/card-design/`, `modules/use-card-design.tsx`, `card/`; resim 1, 2, 3, 5'in ilk hali, 7, 8)
- **Kartın yerinde, onun ölçüsünde** açılır: "Tabloyu düzenle"nin kabuğudur (`FullPanel`, `isAside`); tablo görünür ama o sırada kullanılmaz. Geri tuşu, Escape, X ve yanına basmak, taslak değiştiyse sorar. Alttaki kart yerinde kalır.
- Sayfa: sekmeler, altlarında başlıklar; düz alan onay kutusudur, tabloda "Bütün olarak taşınır." yazar. En altta "Karttan gizlenenler": seçip "Taşı" demek onları geri getirir.
- Seçilince altta "4 alan seçildi", "Gizle", "Taşı". **"4 alan hangi başlığın altına taşınsın?"** listesi sekmelere göre gruplanır: düz alan başlıkları, "şimdi burada" (basılırsa alanlar o başlığın sonuna geçer), her düzenlenebilir sekmede yeni başlık ("Genel'de yeni başlık…", "NDT'de yeni başlık…") ve "Yeni sekme…". Yeni başlık o sekmenin sonunda (Genel'de "Öteki bilgiler"in üstünde) açılır, adı sorulur; yeni sekmede sekmenin ve ilk başlığının adı sorulur. "Öteki bilgiler" ve "Ek alanlar" içinde sıra tablonunkidir, orada "şimdi burada" basılmaz. Ekran "Öteki bilgiler", "Geçmiş" gibi sabit adları da reddeder.
- "Kaydetmeden önce": yeni başlık ve içi; "Kartta gizlenen 3 alan: … İçlerindeki bilgi silinmez, tabloda durur; gizlenen alana karttan yazılmaz."; "Hiçbir tabloda sütunu olmayanlar: VT report no. Ne tabloda ne kartta görünürler; bu ekrandan yeniden gösterebilirsiniz."; kimin kartı değişir; değişmeyenler; `endsInstallUndo` cümlesi. Türün adı cümlede çekilmez ("“Weld” kartını herkeste değiştirir"): çoğulu tanımda yoktur.
- Kaydolunca kart şeritle döner ("Weld kartı herkes için değişti.", sayılar, "Geri al"); yeni sekme açıldıysa onda, yoksa durduğu sekmede. Kart kapanınca şerit gider; "Geri al", son değişiklik hâlâ buysa "Kartı düzenle"nin üstündedir.
- Araya giren değişiklikte taslak yeni düzene taşınır, bu söylenir ve özet yeniden gösterilir. Başlık önce kimliğiyle, yoksa adı ve sekmesiyle aranır; bulunamazsa alan yerinde kalır ve bu söylenir. Düzenleyenin kendi yetkisi değişip istek `validation_failed` alırsa da taslak kalır ve düzen yeniden okunur.
- **Yazışla birlikte (7b).** Aşağıda "gizlenen", kapalı başlıktaki alan için de geçerlidir:
  - Düğmeye basmak açık kutudakini yazar (sekme değiştirmek gibi).
  - Düzeni başkası değiştirirse açık kart damga yolundan yeniden okunur; açık kutunun metni yazılır ya da "Kaydedilmedi" listesine girer. Sekmesi kalmadıysa Genel açılır.
  - Gizlenen alanda yolda olan yazış gider, Ctrl+Z onu geri alır. Reddedilen, listede adıyla ve düğmeleriyle durur; kartta çizilmez. "Kartta göster" kartı açar ve "Bu bilgi kartta gösterilmiyor." der. Tabloda sütunu da yoksa satırda "Kopyala" ve "yeniden ara" vardır, çakışmada onunkinin değeri yazar. Uymayan öteki alan kartta yoksa ret onun adını ve tabloda düzeltileceğini söyler.
  - "Eski değeri yaz" gizlenen alanda yalnız tabloda sütunu varsa çıkar.
  - Yazıldı. Sunucu gizleneni söylemediği için iki şey sayfada hatırlanır. Kart görünümü eski sütunlarını bırakmaz (`joined`, `grid/write/write-store.ts`): bekleyen yazışın isteği ve cevabı gizlenen alanı da taşır, yoksa araya başkası girince yazış "sütun yok" diye reddedilirdi. Gizlenen alanın adını ve biçimini, yazıldığı kartın hücreleri söyler (`grid/write/made-cells.ts`).
  - Tabloda sütunu olmayan kart alanının satırında, alan kartta dursa da "Metni kopyala" çıkar: listenin altındaki tablo kartın düzenini bilmez.
  - Sınırı: sayfa yenilenirse gizlenen alanın çakışmasında onunkinin değeri yazmaz ("burada gösterilemiyor"); ad, metin ve düğmeler durur. Uymayan öteki alanın adı yalnız tabloda sütunu varsa söylenir, yoksa bugünkü genel cümle yazar.

### Parça B: var olan başlık

Yalnız ekran (resim 2, 4, 6).

- **Açık/kapalı düğmesi** her başlığın yanındadır ("Ek alanlar" dışında). Kapalı başlık soluk ve kapalı satırdır: "herkes için kapalı".
- **"Düzenle" ve "Başlık ekle" aynı sayfadır:** adı, "Hangi sekmede", "Sırası", açık/kapalı, "Altında görünecek bilgileri seçin". Liste bütün düz alanları şimdi durdukları başlığa göre gruplar, gizlenenler sondadır; başlığın kendi bilgileri işaretli ve önde gelir. İşaretlenen buraya geçer, işareti kalkan "Öteki bilgiler"e döner. Tabloda liste ve "Başlığı kaldır" yoktur. "Öteki bilgiler" ve "Ek alanlar"ın sırası tutamaçtaki "Bir yukarı", "Bir aşağı" ile değişir.
- Özet kapatmayı gizlemeden ayrı yazar: "Herkes için kapatılan başlık: **Material**. Başlık da altındakiler de kimsenin kartında görünmez. Yeri ve içi durur; “Kartı düzenle”den açınca aynen gelir." Kaldırmada: "Kaldırılan başlık: **Fabrication**. İçindeki 4 bilgi “Öteki bilgiler”e geçer."
- **Yazıldı.** Başlığa yapılanın hesabı `card-design/box-draft.ts`, sayfası `BoxPage.tsx`, taşınması `card-carry.ts` içindedir. "Öteki bilgiler" ve "Ek alanlar"ın kendi sayfası yoktur: adları ve sekmeleri sabittir, sırayı iki ok düğmesi değiştirir (tutamaç D'dedir). Araya giren değişiklikte ad, kapatma, yer ve kaldırma da taşınır; bulunamayan ya da o adı alamayan başlık adıyla söylenir. Kaldırılan başlıktan başkasının o arada gizlediği ya da taşıdığı alan onun koyduğu yerde kalır. Özet, yer değiştiren iki komşudan kişinin oynattığını söyler (`moved-boxes.ts`; sunucu bunu bilmez, sayı onunkiyle aynı değilse onunki yazılır). Kapalı başlıktaki alan seçili kalmaz: orada kimse görmez. Yeri değişen sekme C ile gelir.

### Parça C: sekmeler

Yalnız ekran (resim 5'in bütünü): alttaki "Sekme ekle" ve sekmenin sayfası. "Sekmenin adı", "Sekmenin sırası", içinde ilk başlık (seçilen alanlarla), "Bu sekmeye başka başlık ekle", "Sekmeyi kaldır". Var olan sekmenin adının yanında da "Düzenle" vardır; Genel'de yoktur.

- **Yazıldı.** Sekmeye yapılanın hesabı `card-design/tab-draft.ts`, akışı `card-tabs.ts`, sayfası `TabPage.tsx` içindedir. Sayfa taslağın üstünde çalışır: içindeki başlığa yapılan hemen işler, "Vazgeç" sorar ve sayfa açılmadan önceki hale döner. Yeni sekmenin ilk başlığı sayfanın içindedir; "Tamam"a ya da "başka başlık ekle"ye kadar kartta yoktur. Var olan başlık orada okunur, açılır, kapatılır; içi kendi sayfasında değişir, bitince sekmeye dönülür.
- "Sekmeyi kaldır"ın altında, basmadan önce ne olacağı yazar. Başlıkları kaldırmadan önceki halleriyle (adı, açıklığı, sırası) Genel'in sonuna geçer; içi boş başlık kalkar. Genel'de aynı adda başlık varsa kaldırılmaz, hangisi olduğu söylenir.
- Özet üç şeyi ayırır: "Kaldırılan sekme: **NDT**. Başlıkları Genel sekmesine geçer: …" (o başlıklar "Yeri değişen başlıklar"da ikinci kez yazılmaz), "Boş kaldığı için kalkan sekme" ve "Yeri değişen sekmeler". Yeni sekmenin kimin yanında durduğu da yazar. Hangisinin kaldırıldığını sunucu bilmez: `tabsDone` (`moved-boxes.ts`) taslaktan söyler.
- Alan seçiliyken "Sekme ekle" yerine "Gizle" ve "Taşı" durur; oradan "Yeni sekme…" vardır.

### Parça D: sürükleme, telefon, tarayıcı

- Tutamaçtan sürükleme (`use-row-drag.ts`): başlık, sekmesinde ve sekmeler arasında; sonucu "Hangi sekmede" ve "Sırası" ile aynıdır. Tutamaç klavyede düğmedir, ok tuşları taşır.
- 375 pikselde iki sütun (resim 9), alt düğmeler hep görünür, dokunma yeri en az 44 piksel. Taşıma ve gizleme sesli söylenir, odak sıradaki alanda kalır.
- `e2e/tests/card-design.spec.ts` ve hız (sunucu `bench/records/run.ts --card`, tarayıcı `bench/card-design/run.ts`).
- **Yazıldı (birinci adım: tutamaç, klavye, telefon).** Tutamaç her başlıktadır, "Öteki bilgiler" ve "Ek alanlar" dahil; bu ikisi Genel'den çıkmaz. Sürükleme `use-row-drag.ts` (sekmeler `data-list`, sabit başlık `data-stays`), üç yolun ortak yanı `use-box-places.ts`, yerin hesabı `nextPlace`, `withPut`, `wrongPut` (`box-draft.ts`) içindedir; aynı adı `wrongEditing` söyler ve başlık yerinde kalır. Ok, sekmenin ucunda komşu sekmeye geçer. Tutamaca basınca "Bir yukarı", "Bir aşağı" çıkar. Sekmenin sayfasında başlık yalnız o sekmede taşınır. Gizlenen ve taşınan alandan sonra odak, son seçilenin ardındaki alandadır ve nereye gittiği söylenir; yeni başlık yapılınca odak o başlıktadır. Üç yolun ve listelerin kaydettiği düzen tarayıcıda karşılaştırıldı (D12), deneme senaryosunun 7. adımı telefonda baştan sona sınandı (`e2e/tests/card-design-moves.spec.ts`).
- **Yazıldı (sekme; 171).** Genel dışındaki her sekmenin adının solunda aynı tutamaç vardır; sekme bütün başlıklarıyla gider, Genel'in önüne hiçbir şey konmaz. Fare, parmak, ok tuşu ve "Bir yukarı", "Bir aşağı" `run.putTab`'dan `withTabPlaced`'e gelir; sonuç "Sekmenin sırası" ile aynıdır ve "NDT sekmesi, 2 / 3." diye söylenir (Genel de sayılır). Sekme de satırdır (`data-row`), Genel değildir; `use-box-places.ts` ikisini ayrı sürükler ve ayrı arar, aynı anda yalnız biri tutulur. Yerin hesabı `besideAt` ve `nextBeside` (`tab-draft.ts`) içindedir. Aynı adlı başlığın olduğu sekmeye bırakılan başlık için kart hangisinin nereye konmadığını söyler. Tutulan satır sayfayı uzatmaz: kayma, tutunca ölçülen son noktada durur (`use-row-drag.ts`; tablo ve seçenek listesi de).
- **Yazıldı (hız; D13).** 110 alanlı türde sunucu ve gerçek Chrome ölçüldü, bütün süreler sınırın altındadır; ürün kodu değişmedi. Uydurma tür `bench/records/wide-type.ts` içindedir: weld'in 35 alanına 75 deneme alanı eklenir. `bench/card-design/run.ts` e2e kurulumunu kullanır, üç dakika sürer, makinede başka iş yokken koşulur.

### Parça K: okuyanın katlaması

Yalnız ekran (`card/Box.tsx`, `card/folded-boxes.ts`; resim 10), yalnız o kişide; tanıma, sunucuya ve başkasının ekranına dokunmaz.

- Adı yazan her başlıkta ok vardır (düğme, `aria-expanded`); basınca yalnız adı kalır. Kayıttan kayda geçince de katlı kalır.
- Kişinin **tarayıcısında** hatırlanır (`localStorage`; anahtarı kişi, proje ve tür, değeri katlı başlıkların kimlikleri: ad ve değer yazılmaz). Başka bilgisayarda açık başlar; depo kapalıysa sayfa boyunca hatırlanır. Kartın ilk düzenlenişinde kimlikler değiştiği için bir kez açılır.
- **Katlama bekleyeni saklamaz:** kutusu açık, bekleyen ya da reddedilen değer (7b'nin `held` kümesi) katlı başlığın altında adıyla ve düğmeleriyle çizilir, gerisi katlı kalır. "Kartta göster" ve "Eski değeri yaz" başlığı açar. Tab katlı değerlere uğramaz.

### 7c'nin kabul ölçütleri

- [x] **D1** İlk yazış hiçbir şeyi oynatmaz: hazır bütün türlerde ve rastgele tanımlarda, her şeyi gören kişinin kartı `readyLayout` ile, kimlikler dışında, harfi harfine aynıdır. Ötekilerde her alan, tablo ve bağlı liste yine tam bir kezdir. `detail`'siz, iki `detail`'li ve `extensions`'lı tür ile `piping` 1.3.0 dahil. (A1)
- [x] **D2** Rastgele düzenlerde görünen her alan, tablo ve bağlı liste ya kartta bir kezdir, ya gizli ya kapalı başlıktadır. Kart, kişinin göremediği alan hiç yazılmamış gibidir; ötekilerin sırası değişmez. (A1)
- [x] **D3** Eklenen sütun, "Öteki bilgiler" kapalıyken de "Ek alanlar"dadır; adı değişen değişir; başlığa konmuş sütun kaldırılabilir, geri gelince eski başlığına ya da gizliliğine döner, arada düzen yeniden kaydedilse de. (A1: `tests/tables/arranged-card.test.ts`; yeniden kaydetme `tests/cards/arrange-card.test.ts` "comes back to its box, or stays hidden, though the card was arranged again without it")
- [x] **D4** Gizlenen ve kapalı başlıktaki alan kartın Geçmiş dışında hiçbir yerinde ve düzenin cevabında yoktur; kaydın cevabı, `can`, tablo ve yazma aynıdır. Yeniden açılan başlık yeri ve içiyle aynen gelir. Bu sürümden önce açılmış sekme, düzenlenmiş kartı okumayı sürdürür. (A1, A2; sunucu kısmı `card-layout.db.test.ts` "D4: only the card is another"; açık kalan sekme `e2e/tests/card-design-open.spec.ts` "D4: a page that was open before …": taşeronun yenilenmemiş iki sayfası, birinde o arada gizlenen alana yazılan değer kaydolur, ötekinde Geçmiş eski değişikliği gösterir)
- [x] **D5** Düzenleyenin göremediği alanın adı ve varlığı hiçbir cevapta, özette ve rette geçmez; kaydedince başkasının kartında yeri ve gizliliği aynıdır; başlığı ya da sekmesi kaldırılırsa kaybolmaz. (A1: `arrange-card-random.test.ts`, `arrange-card.test.ts` "what they are not told"; A2: `card-layout.db.test.ts` "D5: of two who may arrange it one does not see everything")
- [x] **D6** Rolleri değiştiremeyen, türü okuyamayan, başka projedeki ve arşivli projedeki istek reddedilir. Onaysız istek yazmaz, aynı istek iki kez uygulanmaz, araya giren değişiklik `definition_changed` alır. Bugünün kurallarından geçmeyen eski projede ekran bunu açılırken söyler (`isOutdated`). (A2, A3b; sunucu kısmı sınandı: `card-layout.db.test.ts` "D6: …" adlı testler ve "one request is done once"; ekranın sözü `card-design/card-pages.test.tsx` "says of an old project that nothing can be changed there", hesabı `card-layout.db.test.ts` "D6: a definition that does not pass the rules of today"; ayrıca tarayıcı testi yazılmadı. Taşeronda düğmenin olmadığı `card-design.spec.ts` "4: …")
- [x] **D7** Göç yalnız tek türün `card_layout` farkını geçirir; hiçbir kayıt, rol, görünüm ve başka türün kartı değişmez. "Geri al" önceki belgeyi harfi harfine getirir; araya başka tanım değişikliği girdiyse `not_latest`. (A2: `db/tests/table-card-layout.test.ts`; `card-layout.db.test.ts` "D7: it is taken back")
- [x] **D8** Özet gösterilmeden kayıt yoktur; özet yapılanın aynısını söyler: kapatılanı, gizleneni ve kaldırılanı ayrı, sütunu olmayan alanı ayrıca. (A1, A3b, B; hesabı `arrange-card-effect.test.ts`, `arrange-card-random.test.ts`; ekranı `card-design/card-random.test.tsx` "says everything the engine says of them", `card-effect.test.tsx`, `card-pages.test.tsx` "shows what it does first, and then the card in its new tab"; tarayıcıda `e2e/tests/card-design.spec.ts`; C: sekmenin yer değiştirmesi, kaldırılması ve boş kalması `card-random.test.tsx` "the tabs that move in the summary", `card-effect.test.tsx` "names the boxes of a tab that was removed with it", `card-tab-pages.test.tsx` "says in the summary where its boxes go, once")
- [x] **D9** Yazılan hiçbir değer düzen yüzünden kaybolmaz: kutu açıkken, yazış yoldayken ve reddedilmişken alan gizlenir ya da başlığı kapatılır; kendisi de başkası da yapar. Reddedilen metin, tabloda sütunu olmasa da kopyalanabilir. (A3b, B; A3b'nin kısmı sınandı: `modules/table-card-arranged.test.tsx`, `write-store-card.test.ts` "the card is arranged anew, and does not show a value any more", rastgele diziler `writing-random.test.tsx` "the card is arranged without"; B: `table-card-arranged.test.tsx` "the person closes the box of a value themselves, or removes it")
- [x] **D10** Taslak sorulmadan gitmez: Escape, geri tuşu, X, yanına basma, sayfayı kapatma, araya giren değişiklik, iki yöneticinin ilk düzenlemesi, kendi yetkisinin değişmesi, kaybolan cevap. (A3b: `card-design/card-pages.test.tsx` "leaving", "carries what they did over to a card that somebody else has changed meanwhile", "is asked for again as the same one when no answer came"; `card-run.test.ts` "two arrange it for the first time", "and the server refuses it for good", "is said, and the same request is sent again"; kartta durulan sekme `modules/table-card-arranged.test.tsx` "stays in the tab of the same name")
- [x] **D11** Alan işaretlenerek ya da taşınarak, başlık sekme ve sıra seçilerek istenen yere gider; bir sekmede birkaç başlık durur. Var olan başlık ve sekme de değişir, kaldırılınca bilgisi kaybolmaz. Aynı ad, boş ad, boş sekme ve sınır aşımı yerinde söylenir. (A1; ekranda B, C; hesap ve retler sınandı: `arrange-card.test.ts` "what becomes of a request", `arrange-card-refused.test.ts`; B'nin kısmı sınandı: `card-design/box-draft.test.ts`, `card-box-pages.test.tsx`, `card-carry.test.ts` "what was done to a box as a whole", tarayıcıda `card-design.spec.ts` "5: …"; C'nin kısmı: `tab-draft.test.ts`, `card-tabs.test.ts`, `card-tab-pages.test.tsx`, tarayıcıda "6: …")
- [x] **D12** Sürükleme, listeler, klavye, telefon (375 piksel) ve ekran okuyucu aynı sonucu verir. (D: `e2e/tests/card-design-moves.spec.ts` "D12: …": aynı üç taşıma dört yolla, her birinde sunucudaki düzen, özetin sözü ve kart aynıdır; klavyede söz ve odak her basışta sınanır. Sekme için "D12: tabs are put elsewhere …" ve "D12: and with a finger …": sayfadan uzun sekmenin ötesine, iki yöne. "Bir yukarı", "Bir aşağı" `card-box-pages.test.tsx` ve `card-design.spec.ts` "on a phone …". Gerçek ekran okuyucuyla denenmedi)
- [x] **D13** 110 alanlı türde düzenleme 1 saniyede açılır, taslakta her basış 0,2, özet ve kaydetme 1 saniyenin altındadır. Düzenlenmiş türde de kartın düzeni 0,3 saniyenin altındadır (K10 korunur). (30 Aralık 2026, geliştirme bilgisayarı; ortanca / en uzun, milisaniye. Tarayıcı, `node bench/card-design/run.ts`, 20'şer deneme: açılış ekranda 195 / 248, basılabilir 749 / 756 (700'ü çift basışa karşı bilerek konan bekleme), alan seçme 10 / 13, "Taşı" listesi 22 / 25, listeden yer seçme 23 / 27, başlığı kapatma 13 / 18, başlığın sayfası 27 / 33, okla başlık 12 / 15, okla sekme 11 / 14, bırakınca başlık 17 / 25, sekme 13 / 16, sürüklerken en uzun kare 9 / 9, özet 192 / 259, kaydedip kartın yeni hali 229 / 284. Sunucu, `node bench/records/run.ts --card`, 100.000 kaynak, 21'er deneme, düzen ve kayıt: taşeron 5 / 7, NDT firması 8 / 10, iki rol 16 / 19, hepsini gören 14 / 20. Telefonda, yavaş bilgisayarda, uzak ağda ve kalabalıkta ölçülmedi)
- [x] **D14** Katlama yalnız o kişinin o tarayıcısındadır, aynı bilgisayarda başkası girince görünmez; satır değişince ve sayfa yenilenince kalır. Katlı başlıkta bekleyen ve reddedilen değer görünür ve cevaplanır. (K: `card/folded-boxes.test.ts`, `card/card-panel.test.tsx` "a box that is folded", `card/card-lines.test.ts` "what stays of a folded box", `modules/table-card-folded.test.tsx`; tarayıcıda `e2e/tests/card.spec.ts`)

**Bozma testleri:** `readyLayout` yalnız görüleni yazarsa D1 ve D5; dolu satır kuralı alan sayısını sormazsa D1; soldaki gizlenince söylenmeyen ad da gizlenirse D5; yazılmayan ad düşerse ya da kalkan sekmenin başlıkları atılırsa D2 ve D11; bugün olmayan ad yazılırken atılırsa ve "Ek alanlar" kapatılabilirse D3; kartın başındaki alanlar ya da `own_links` kapalıyı sormazsa D4; görülmeyen ad olmayandan başka ret alırsa D5; kapı `roles` yerine `record` olursa D6; göç işlevi `fields` farkına izin verirse ve geri alma üst belgeyi sormazsa D7; `withoutColumn` sorulmazsa ve `definition_changed` sonrası özet atlanırsa D8; panel açılırken kutudaki yazılmazsa D9; anahtarda kişi olmazsa ve `held` sorulmazsa D14 düşmelidir.

### 7c'nin deneme senaryosu

1. TEST-001'de weld log'da bir kaynağın kartını açın, "Kartı düzenle"ye basın.
2. (A) "Öteki bilgiler"de Weld type, Diameter, Wall thickness ve Piping class'ı seçin; "Taşı", "Genel'de yeni başlık…", adı "Ölçüler".
3. VT oranı, VT rule ve VT result'ı seçin; "Taşı", "Yeni sekme…", sekmenin adı "Kontrol", başlığın adı "Gözle kontrol". NOI no, NOI date ve VT report no'yu seçip "Gizle"ye basın, "Devam" deyin: özet yeni başlığı, gizlenenleri ve VT report no'nun hiçbir tabloda sütunu olmadığını yazar. "Herkes için kaydet".
4. Kartta "Ölçüler" başlığı ve "Kontrol" sekmesi görünür, gizlenenler yoktur; weld log'da NOI no sütunu durur. Taşeron kişisiyle girin: onda da böyledir ve "Kartı düzenle" düğmesi yoktur. "Geri al"a basın: kart eski haline döner.
5. (B) Material'i kapatıp kaydedin: kartta yoktur; yeniden açın, aynı yerine gelir. Fabrication'da "Düzenle"ye basıp WPS'in işaretini kaldırın: "Öteki bilgiler"e döner. Sonra başlığı kaldırın: gerisi de oraya geçer.
6. (C) "Sekme ekle": adı "Ölçü ve kontrol", içinde "Ölçüler" ve "Gözle kontrol" başlıkları. Kaydedin: yeni sekme iki başlığıyla açılır. Sonra o sekmede "Düzenle", "Sekmeyi kaldır" deyip kaydedin: iki başlık Genel'in sonundadır.
7. (D) 6. adımı telefonda yapın. Bilgisayarda bir başlığı, sonra bir sekmeyi tutamacından (adının solundaki noktalar) sürükleyip kaydedin: kartta yeni yerlerindedirler, Genel hep ilktir.
8. (K) Kartta Fabrication'ın okuna basın: yalnız adı kalır. Başka satıra geçin ve sayfayı yenileyin: katlı durur. Başka kişide açıktır.

### 7c'nin bilinen sınırları

- **Tablo başlığının içi düzenlenmez** (169): Welders, Material ve NDT bütün olarak taşınır, adlandırılır, kapatılır. Sütunları sonraki ayrı bir parçadır.
- Düzen bütün roller içindir; kartın başındaki alanlar buradan seçilmez. Alan başlığın sonuna eklenir, araya konmaz; sıra, alanlar tek tek aynı başlığa yeniden taşınarak değişir.
- "Hazır karta dön" yoktur: yalnız son değişiklik geri alınır, gerisi elle düzeltilir.
- İlk yazıştan sonra, büyük grubun yalnız bir alanını gören kişide o grup Genel'de değil sekmededir; bir bölümün yalnız tablosunu gören kişide başlığın adı tablonunkidir.
- Gizlenen alan, başka bir kaydın kartındaki bağlı listede özet olarak görünmeyi sürdürür.
- Bir kart düzenlendikten sonra eski sunucuya dönülmez.
- Düzenleyenin göremediği alan, başlığı kaldırılınca "Öteki bilgiler"e döner. Kaldırılan başlık kapalıysa o alan, yetkisi olanların kartında yeniden görünür; "Öteki bilgiler" kapalıysa kartlarından kalkar. Özet bunu söylemez, söyleseydi göremediğini sezerdi. Yetki değişmez, değer tabloda durur.
- "Öteki bilgiler" kapalıyken ilerde çalışmaya başlayan alan (4. aşama) kartta görünmez; özet, kapatırken bunu söyler.

## Bilinen sınırlar

- NDT sekmesinde talep, rapor, sonuç, penalty, production ve "Tamamlandı" 4. aşamaya kadar yoktur (§6). O güne kadar kaynağa bağlı talep ve rapor, API ya da yükleme ile girilmişse Bağlantılar sekmesindedir.
- Kart değer yazmaz (7b). İş 7'nin eski ölçütlerinden "WPS ve PQR'ın sahibi boş gelir, uyarı ve onay" yazma işi olduğu için 7b'ye geçer.
- Önceki numaralarda tarih ve kişi yazmaz (resim 5'ten fark); değişiklik satırlarında yazar.
- Ona bağlı listenin adı tekildir ("Weld"): tanımda çoğul ad yoktur.
- Kart açıkken tablo daralır; süzgeç kutuları alt satıra inebilir. Tablonun altındaki yazı iki satır olur, hücrenin değeri kısalır; en dar pencerede "Geri al" ile "Yinele" yan yanayken ya da düğmeli bir soru varken üçüncü satır çıkabilir.
- Bağlı kaydın kartından arkadaki tabloya satır seçilmez.
- Bağlıların okunma süresi, görülmeyen bağların sayısıyla biraz uzar; kaydı görmeyen kişi zaten 404 alır.

## Vazgeçilen seçenekler

- **Kaydın kendi sayfası:** tablo arkada kalmaz, art arda inceleme yavaşlar. Proje sahibi sağdaki kartı seçti.
- **`detail` olmayan türe kart açmamak:** kartların çoğu olmazdı ve kurulu projelere paket gelmediği için hiç gelmezdi.
- **Kapsamda olmayan yöntemi "5 yöntemi göster" düğmesiyle saklamak:** proje sahibi gereksiz buldu.
- **"Kartı düzenle"yi `detail` görünümüne yazmak:** çoğu türde o görünüm yoktur, sekmenin birden çok başlığını tutamaz ve başlığa konan eklenmiş sütun artık kaldırılamazdı (7c'nin tarifi).
- **NDT kutularını boş çizmek ya da toplamayı yalnız kart için öne almak:** girişi olmayan bilginin yeri boş durur, "girilmemiş" sanılırdı.

## 8-9g: "Değiştir" penceresi kartın düzeninden (243. karar)

- **Karar:** formu olmayan türün penceresi kartın cevabından (`GET .../cards/:type`) kurulur: kişinin yazabildiği alanlar, kartın kutuları ve sırasıyla. Pakete form yazılmadı, sunucunun cevabına alan eklenmedi; kurulu projeler paketi yükseltmeden görür. Formu olan tür kendi formunu kullanır.
- Yazılamayan ve hesaplanan alan pencerede yoktur. Kartta yalnız dolu satırı çizilen gruplar (NDT yöntemleri) pencerede katlı durur, doluysa açık gelir.
- Bağ, firma ve kişi aranarak seçilir; bütün yazılan numara tablodaki gibi sunucuya sorulur: tek kayda uyarsa bağlanır, birden çoğuna uyarsa hangisi sorulur, hiçbirine uymazsa söylenir. Yarım yazılan hiçbir kayda çevrilmez. Kaydı bütün taraflara açan firma kaydetmeden önce sorulur. Çok bağlı alanda yalnız eklenen ve çıkarılan gider.
- **Vazgeçilen:** boru paketine weld formu yazmak: her tür için ayrı form ister, paketi yükseltmeyen proje görmez, kart değişince ayrı düşer.
