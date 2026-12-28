# Karar 0032: Kayıt kartı (İş 7)

Durum: tarif yazıldı (28 Aralık 2026). İş 7'nin yerini tutar: "form ve kayıt detayı" sayfa değil, tablonun sağında açılan sekmeli bir karttır.

## Bağlam

Bir kaydın bütün bilgisi bugün hiçbir yerde birlikte görünmez: tabloda sütunlar yana kaydırılır, tabloda olmayan alan (weld'in Position alanı gibi) hiç okunmaz, bağlı kayıtlar bulunmaz. Tanımda `detail` görünümü vardır ama sunucu onu derlemez. Hazır paketlerde yalnız weld ve test package için yazılmıştır.

Proje sahibinin cevapları (`docs/acik-kararlar.md` 153 ile 158): kart sağda açılır, sekmelere bölünür, bağlantısı vardır; tablo kullanılır kalır; bağlı kayıt aynı yerde açılır; bütün kayıt türlerinin kartı vardır; değer düzeltme ikinci, "Kartı düzenle" üçüncü parçadır; Position kaynaktan kalkar.

## Karar

### 1. Kart tanımdan kurulur, sabit değildir

- Kart, kişinin o anda gördüğü alanlardan her açılışta yeniden kurulur. **Tablonun değişikliği karta kendiliğinden yansır:** eklenen sütun "Ek alanlar"a girer, adı değişen değişir, kaldırılan gider, geri gelen döner. Kart için ayrıca bir şey kaydedilmez.
- **Görünen her alan kartta bir kez yer alır.** `detail` görünümünün bölümleri önce gelir; hiçbir bölümde olmayan alan düşmez, sona eklenir. Yoksa pakette unutulan alan kimseye görünmezdi.
- Kart yetki değildir: yalnız `GET /records/:type/:id` cevabının verdiğini çizer. Kişinin görmediği alanın kutusu, sekmesi ve adı hiç yoktur; "gizlendi" denmez.

### 2. Kartın düzeni nasıl hesaplanır

Sıra ve sekmeler tek saf işlevden çıkar (`libs/engine/src/cards/`), ekran karar vermez.

| Sekme | İçinde |
| --- | --- |
| **Genel** | Sırayla: "Bağlı olduğu kayıtlar" kutusu; `detail` bölümleri; "Öteki bilgiler"; "Ek alanlar" (`custom`) |
| **Büyük grup** (NDT) | Dörtten çok öğesi olan alan grubu kendi sekmesidir; adı bölümün, yoksa grubun adıdır. Küçük grup (Side 1, Side 2) Genel'de tablo olarak durur |
| **Ona bağlı liste** (Welds) | Tanımda `detail` bölümünde yazılan `tür.alan`; tanımsız kartta, bu kaydı **numarasının parçası** olarak gösteren her tür (izometrinin kaynakları, spool'ları) |
| **Bağlantılar** | Bu kaydı gösteren öteki bütün kayıtlar, türüne göre kümelenmiş |
| **Geçmiş** | Önceki numaralar ve değişiklikler |

- **Başlık:** kaydın numarası; altında `header` alanlarından numarada geçmeyenler (en çok 4). `header` yoksa türün `describe` alanları.
- **"Bağlı olduğu kayıtlar":** bölümlerde yazılmamış tekil bağlar (numaranın parçası olanlar da) ve kaydın firması. Hepsi basılınca açılır. Paket bu alanları bir bölümde yazdıysa (weld'de "Yeri") bu kutu çizilmez.
- **Sıralı yer** (`slots`) kendi kutusunda, tablodaki üst başlıklarıyla durur: Root ve Cap, altında Welder 1 ve Welder 2. Boş yer de görünür.
- Boş alan "–" ile görünür: neyin girilmediği bilgidir. Grup tablosunda bütün hücreleri boş satır (istenmeyen yöntem) katlanır: "Boş 5 satırı göster".
- `visible_when` koşulu sağlanmayan alan çizilmez; koşul kişiye kapalı alana dayanıyorsa alan da kapalıdır (0014 §5, bugünkü kural).
- Dosya ve fotoğraf alanı, 5-7 gelene kadar çizilmez. Gösterge kartları (`cards`) Faz 2'nindir. İş akışı adımları 4. aşamada gelir.

### 3. Sağdaki kart ve tablo

- Kart tablonun yanında, onu daraltarak açılır; tablo kararmaz. Başka bir satıra geçince kart o kayda geçer. Kaydırma, süzme, hücreye yazma sürer.
- 1.100 pikselden dar ekranda kart tablonun üstünü bütünüyle kaplar; telefonda tam ekrandır.
- Açma: satırın sabit bölümündeki küçük düğme (fare üstündeyken ve etkin satırda), satır menüsünde "Kartı aç", Ctrl+Enter. Enter ve çift tıklama bugünkü gibi hücreyi düzeltir.
- Yukarı ve aşağı düğmeleri tablonun o anki sırasında gezer, "12 / 1.248" yazar. Kayıt tabloda yoksa (bağlantıyla gelindi, süzgece uymuyor, bağlı kayıt) ikisi de çizilmez.
- **Bağlı kayıt aynı kartta açılır**; üstte geldiği kaydın adıyla geri oku durur. Arkadaki tablo ve seçili satır değişmez.
- Satır menüsündeki "Geçmiş" kartı Geçmiş sekmesinde açar; ayrı geçmiş paneli kalkar. "Eski değeri yaz" orada durur.

### 4. Adres ve bağlantı

- Kartın adresi: `/projects/:p/m/:module/:view/r/:type/:id` (sekme adreste yoktur). Yalnız kimlikler; numara, değer ve ad yazılmaz.
- Bağlantıyı açan, tabloyu ve üstünde kartı bulur. Tabloyu göremeyen kişi bugünkü "bu sayfa yok"u, tabloyu görüp kaydı göremeyen kartta "Bu kayıt bulunamadı ya da görme yetkiniz yok." cümlesini görür; ikisi ve hiç olmayan kayıt aynı cevabı alır.
- Kartı açmak ve bağlı kayda geçmek tarayıcı geçmişine adım ekler, satırdan satıra geçmek eklemez (yerine yazar). Geri tuşu önce kartı kapatır.
- "Bağlantıyı kopyala" adresi panoya yazar ve "Bağlantı kopyalandı." der. Oturum açmamış kişi girişten sonra oraya döner (bugünkü `next`).

### 5. Sonraki parçalar

- **7b, kartta düzeltme:** değere basınca tablonun hücre düzenleyicisi açılır; aynı kuyruk, aynı çakışma, aynı Ctrl+Z. İkinci bir yazma yolu yazılmaz. Karar 0024 §3'ün "20'den çok bağı olan hücre kaydın ekranında düzenlenir" sözü burada karşılanır.
- **7c, "Kartı düzenle":** yönetici herkes için kutu ekler, adını yazar, alanları kutular arasında taşır, kutuyu ayrı sekme yapar, alanı karttan gizler; geri alınabilir. `detail` görünümünü yazar; "Tabloyu düzenle" gibi tanım değişikliğidir (0031'in yolu). Bugünkü projelerde de çalışır. Ekranının resmi önce gösterilir. 7a'nın hesabı bu yüzden `detail` görünümünü okur ve eksiğini tamamlar: 7c yazdığı gün 7a'nın kodu değişmez.

## 7a'nın tarifi: okunan kart

Üç parça, sırayla: P (paket), A (sunucu), B (ekran). A ve B birer kez denetlenir.

### Parça P: hazır paket

- `piping` yeni sürüm: weld'in `position` alanı, `weld_form` ile `weld_submit_grid` içindeki yeri ve `check_scope_process` kuralındaki pozisyon koşulu kalkar (kuralın adı ve iletisi de pozisyonu anmaz). Kaynakçı testinin ve yeterliliğin `position` ve `positions` alanları durur.
- `weld_detail` bölümleri: "Yeri" (`iso`, `line`, `spool`, `test_package`, `area`, `company`), "Fabrication" (`fitup_date`, `weld_date`, `wps`, `process`, `welders`), "Material" (`group:sides`), "NDT" (`group:ndt`).
- Kurulu projelerde tanım değişmez: onlarda Position durur, "Yeri" yerine "Bağlı olduğu kayıtlar" çıkar. 7c gelince orada elle düzeltilir.

### Parça A: sunucu

- **`libs/engine/src/cards/`**, saf: `cardOf(definition, type, access)` kişiye göre kartın düzeni: `{ type, label, header, tabs: [{ id, label, boxes }], stamp }`. Kutu türleri: `facts` (alanlar), `places` (sıralı yer), `group` (öğe başına satır), `rows` (satır tablosu), `linked` (ona bağlı liste), `links` (Bağlantılar), `history`. Alanın adı, türü, birimi, listesi tablonunkiyle aynı işlevlerden gelir (`view-columns`, `column-names`); ikinci bir adlandırma yazılmaz.
- **`GET /projects/:p/cards/:type`**: kartın düzeni. Kişi türü okuyamıyorsa 404, olmayan türle aynı. Damgası görünümün damgasıyla aynı kurala uyar (tanım sürümü, kişinin hakları, `ANSWER_FORM`).
- **`GET /projects/:p/records/:type/:id`** bugünkü gibi değerleri verir. Kartın istediği ve bugün vermediği bir şey varsa oraya eklenir, yeni bir okuma yazılmaz.
- **`GET /projects/:p/records/:type/:id/linked`**: onu gösteren kayıtlar, `{ groups: [{ type, field, label, count, records: [{ id, key, values }] }] }`. Küme başına ilk 5 kayıt ve en çok 1.000'e kadar sayı ("1.000+"). `values`, bağlanan türün `describe` alanlarıdır. `?group=<type>.<field>&after=<id>` ile bir kümenin gerisi (50'şer).
  - Süzgeç yetki katmanınındır: kişinin görmediği kayıt ne sayılır ne anılır; bağın durduğu alan kişiye kapalıysa küme hiç yoktur (`readLinkedBy` ölçütü). Çöpteki kayıt sayılmaz.
  - Bir kayıt aynı türün iki alanından bağlıysa iki kümededir.
- Kayıt yazılmaz, göç yoktur.
- Hız: düzen ve değerler 0,3, bağlılar 0,5 saniyenin altında (100.000 kayıt, 5.000 bağı olan hat). `bench/records/run.ts --card`.

### Parça B: ekran

- `apps/web/src/card/`: `CardPanel` (kabuk, sekmeler, başlık), kutular, `use-card.ts` (okuma, art arda geçişte eskisini bırakma: 150 ms bekler, yoldaki eski cevap yazılmaz), `card-lines.ts` (saf). Değerler `CellContent` ile çizilir. Kart tür, alan ve paket bilmez. Kodu ilk açılışta yüklenir.
- Kart `TableWindows` düzeyinde durur; tablonun etkin satırını dinler, satır değişince geçer. Hücre düzeltilirken, yeni satırda ve süzgeç kutusundayken geçmez.
- Tanım ya da yetki değişince kart yeniden kurulur; kayıt artık görünmüyorsa cümlesi yazar. Tabloda o satıra yazılan değer kaydolunca kart yeniden okunur; kart kendi başına süreli okuma yapmaz.
- Sekme seçimi kart açık kaldıkça ve satırdan satıra geçerken korunur; o sekme yeni kayıtta yoksa Genel'e döner.
- Klavye: Ctrl+Enter kartı açar ve odağı başlığına götürür; Escape kapatır, odak tablodaki hücresine döner; sekmeler ok tuşlarıyla. Kart `complementary` bölgedir, odağı hapsetmez; tam ekranken hapseder.
- Telefonda geri tuşu kartı kapatır (`ui/back.ts`).
- Metinler `messages-card.ts` (TR ve EN).

### 7a'nın kabul ölçütleri

- [ ] **K1** Tanıma eklenen, adı değişen, kaldırılan ve geri gelen sütun kod değişmeden kartta öyle görünür. Görünen her alan kartta tam bir kez yer alır (hazır bütün türler ve rastgele tanımlar).
- [ ] **K2** Kişinin görmediği alanın, kümenin ve kaydın adı, sayısı ya da varlığı hiçbir cevapta geçmez; görmediği kayıtla olmayan kayıt aynı cevabı alır. Bağlı sayısı yalnız gördüklerini sayar.
- [ ] **K3** `visible_when` sağlanmayan alan çizilmez; koşul alanı kapalıysa da.
- [ ] **K4** `detail` görünümü olmayan her hazır türün kartı açılır.
- [ ] **K5** Kart açıkken tabloda gezilir, süzülür, yazılır; kart etkin satırı izler; yazılan değer kartta görünür. Yazılmakta olan hücre kart yüzünden kapanmaz.
- [ ] **K6** Bağlantı başka oturumda tabloyu ve kartı açar; girişten sonra da. Yetkisiz kişi hiçbir şey öğrenmez.
- [ ] **K7** Bağlı kayıt aynı kartta açılır, geri ok ve tarayıcının geri tuşu aynı yere döner.
- [ ] **K8** Geçmiş sekmesi bugünkü panelin yaptığı her şeyi yapar ("Eski değeri yaz" dahil); her satır doğru kişiyi ve zamanı gösterir.
- [ ] **K9** Hazır yeni projede Position kaynakta hiçbir yerde sorulmaz ve kaynakçı kontrolüne girmez; kaynakçı testinde durur.
- [ ] **K10** Klavye, 375 piksel telefon ve ekran okuyucu yolu. Kart 1, satırdan satıra geçiş 0,5 saniyenin altındadır.

**Bozma testleri:** bölümde olmayan alan düşerse K1; kapalı alanın kümesi söylenirse ve sayı görünmeyeni sayarsa K2; `visible_when` sorulmazsa K3; geç gelen cevap yazılırsa K5; geçmişe adım eklenmezse K7 düşmelidir.

### 7a'nın deneme senaryosu

1. TEST-001'de Weld log'da bir satırın numarasının yanındaki düğmeye basın: kart sağda açılır.
2. Ok tuşuyla alttaki satırlara inin: kart onları izler. NDT sekmesine geçin, satır değiştirin: sekme NDT'de kalır.
3. Genel'de Isometric'e basın: izometrinin kartı aynı yerde açılır, "Welds" sekmesinde kaynakları görünür; geri okuyla kaynağa dönün.
4. Zincir simgesine basın, bağlantıyı yeni sekmede açın: Weld log o kartla gelir.
5. Eklediğiniz sütunu (Shift) "Ek alanlar"da görün.

## Bilinen sınırlar

- Kart değer yazmaz (7b). İş 7'nin eski ölçütlerinden "WPS ve PQR'ın sahibi boş gelir, uyarı ve onay" yazma işi olduğu için 7b'ye geçer.
- Kart açıkken tablo daralır; süzgeç kutuları alt satıra inebilir.
- Bağlı kaydın kartından arkadaki tabloya satır seçilmez; "Kendi tablosunda göster" 7b'de değerlendirilir.

## Vazgeçilen seçenekler

- **Kaydın kendi sayfası:** tablo arkada kalmaz, art arda inceleme yavaşlar. Proje sahibi sağdaki kartı seçti.
- **`detail` olmayan türe kart açmamak:** kartların çoğu olmazdı ve kurulu projelere paket gelmediği için hiç gelmezdi.
- **Sekmeyi tanıma yazmak (`tab`)** şimdi gerekmedi: kural dört öğe sınırıyla kurulu projelerde de çalışır. 7c gerekirse ekler.
