# Karar 0032: Kayıt kartı (İş 7)

Durum: 7a yazıldı (29 Aralık 2026), 7b yazıldı (29 Aralık 2026), 7c sırada. İş 7'nin yerini tutar: "form ve kayıt detayı" sayfa değil, tablonun sağında açılan sekmeli bir karttır.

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
- **7c, "Kartı düzenle":** yönetici herkes için kutu ekler, adını yazar, alanları kutular arasında taşır, kutuyu ayrı sekme yapar, alanı karttan gizler; geri alınabilir. `detail` görünümünü yazar, 0031'in yoluyla. Şemaya sekme ve gizleme için iki anahtar ekler, 7a'nın saf işlevi onları okur; ilk yazışta o anki düzeni bütünüyle yazar, böylece hiçbir sekme kaybolmaz. Bugünkü projelerde de çalışır. Ekranının resmi önce gösterilir.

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
- **NDT kutularını boş çizmek ya da toplamayı yalnız kart için öne almak:** girişi olmayan bilginin yeri boş durur, "girilmemiş" sanılırdı.
