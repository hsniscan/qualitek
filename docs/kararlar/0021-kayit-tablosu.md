# 0021: Kayıt tablosu

Durum: **proje sahibi ekranı onayladı, tasarım denetiminin bulguları işlendi** (23 Aralık 2026; neyin değiştiği sondaki tabloda). İş 6 (`docs/05`). 6-1b kodlandı (23 Aralık 2026; ölçümler ve tasarımdan ayrıldığı yerler sondaki "6-1b'nin notları" bölümünde). 6-3 ile 6-6 yalnız başlıktır, her biri kendi tasarımı ve denetimiyle gelir.

## Bağlam

Programda bugün tek bir kayıt satırı bile görünmüyor: menüdeki her modül "Bu ekran hazırlanıyor" der. Bu karar kayıt tablosunu tarif eder. Weld log ilk örnektir, ama tablo tanımdan çizilir: hazır paketlerdeki otuz kayıt tablosunun hepsi aynı bileşenle açılır (karar 0017 §7) ve kodda hiçbirinin adı geçmez (kural 1).

Okuma yolu karar 0019'dadır (rota 1, 2, 4) ve burada yinelenmez. Bu karar onun İş 6'ya bıraktıklarını kapatır: `viewDefinition`, görünümün kendi süzgeci, kaydırırken istek sırası, ekran.

**Proje sahibinin görüntü kararları (23 Aralık 2026):**

- Kaynakçılar iki katlı başlıkta: "Kök" ve "Kapak" altında ikişer sütun (70. karar).
- Gözle muayene ve bütün NDT yöntemleri ayrıntılı sütunlarla görünür. "Sayfaya sığmak zorunda değil, kaydırma rahat olduğu sürece problem değil."
- Tabloda toplam tamir boyu yazar; hataların dökümü satırın altında açılır. Reddedilen kaynağa tamir, kesme ya da yeniden kaynak satırını yetkili kişi açar. Alanları, hakkı ve numarası karar 0022'dedir (taslak); bu tasarım yerini bırakır (§2, "Tamir, kesme ve yeniden kaynak satırları").
- Tamir (R), kesme (C) ve yeniden kaynak (RW) satırı aslının **hemen altında** durur.
- NDT "Oran" sütunu kaynağın değil, ait olduğu **grubun** oranıdır: yüzde 10, yüz kaynağın onu demektir. Tablo onu "bu kaynak yüzde 10 çekilecek" diye okutmamalıdır. Adı "NDT oranı", yanındaki işaret "Zorunlu"dur (karar 0022 §7); tablo adı tanımdan okur ve kendisi bir şey eklemez.

- **Ekranın taslağı onaylandı** ("uygun"): geniş ekran ve telefon. Telefonda aynı tablo; kaynak numarası solda, izometri ve spool altında. Satır yüksekliği resimdeki gibidir (40 piksel); "sık satır" isteyenin seçeneğidir (6-2).
- NDT sütunlarını raporlardan dolduran hesap **öne alınmaz**, Faz 2'de kalır. Sütunlar yerinde durur, neden boş oldukları başlıkta yazar.
- NDT oranlarının kural sayfası ayarlanabilir olmalıdır (karar 0022 §7). Kurallar Faz 2'ye kadar uygulanmaz; sayfa bunu üstünde söyler (§4, "Henüz çalışmayan parçalar").

**Sayılarla paket.** `piping` 1.3.0 taslağından sayıldı; 1.4.0 satırı paketten sayıldı (24 Aralık 2026); son satır karar 0022'nin (1.7.0) sütun listesinden hesaplandı:

| Tablo | Sütun | Faz 1'de boş kalan |
| --- | --- | --- |
| Weld log, 1.3.0 (`summary` ile / bütün alanlar) | 53 / 86 | 41 |
| NDT listesi | 53 | 40 |
| Test paketleri | 29 | 21 |
| Öteki 27 tablo | en çok 16 | en çok 5 |
| Weld log, 1.4.0 (`summary` ile / bütün alanlar) | 57 / 105 | 49 |
| **Weld log, 1.7.0** (dokuz yöntem, "Zorunlu" işareti, VT üçlüsü) | **yaklaşık 100** | **yaklaşık 43** |

Son sütun önemlidir. NDT yöntemlerinin talep, rapor, tarih, sonuç ve tamir boyu sütunları raporlardan **toplanan** değerdir ve onları Faz 2 hesaplar (karar 0019 §2). Proje sahibinin ayrıntılı görmek istediği sütunların neredeyse hepsi, tablo ilk açıldığında boş olacaktır; bunu bilerek kabul etti. Tablonun işi boşluğu yanlış okutmamaktır.

## Karar

### 1. Bileşen: kendi ince tablomuz, yeni bağımlılık yok

`apps/web/src/grid/` altında yazılır. Sanallaştırma sabit satır yüksekliği ve bilinen sütun genişliğiyle bölme işlemidir. Asıl yük o değildir: klavye, odak, aralık seçimi, doldurma ve panodur (6-3, 6-5) ve hiçbir aday bunları ücretsiz ve olgun vermez. Hücre düzenlemeye geçince kitaplığa dönmek bu yüzden gerekmez.

**Neden hazır kitaplık değil.** Sürüm ve lisanslar 23 Aralık 2026'da npm kaydından okundu:

| Aday | Lisans | Neden seçilmedi |
| --- | --- | --- |
| TanStack Virtual 3.15 | MIT, bakımlı | En yakın aday; denendi. Olağan makinede ölçülen farkı yok (aşağıda). Yalnız pencere hesabını verir; dondurma, iki katlı başlık, klavye, odak ve düzenleme yine bize kalır. Satır yükseklikleri içerikten ölçülür hale gelirse yeniden bakılır |
| TanStack Table 9.3 | MIT, bakımlı | Sütun, sıralama ve süzgeç modelini tarayıcıda kurar. Bizde sütunu tanım, sıralama ve süzgeci sunucu verir; modelin iki kopyası olurdu |
| AG Grid Community 37 | MIT, bakımlı | Açılmış paketi 26 MB. Hücre aralığı, doldurma ve pano, yani İş 6'nın asıl işi ücretli sürümdedir; bunu eklemeden önce lisans sayfasından yeniden doğrulamak gerekir |
| Handsontable 19 | Ticari lisans | MIT değil; ticari kullanım için satın alınır |
| Glide Data Grid 6 | MIT | Tablo resim olarak (canvas) çizilir; ekran okuyucu ve yüksek karşıtlık ikinci bir ağaç ister. Son sürümü React 19'u desteklediğini yazmıyor |
| react-data-grid 7 | MIT | Hâlâ deneme (beta) sürümü |

Düşük kodlu tablo motoru zaten yasaktır (`CLAUDE.md`).

**Prototip.** Depo dışında, geçici klasörde (`tablo-deneme/`). 100.000 satır, 93 sütun (3'ü dondurulmuş), iki katlı başlık, 100'er satırlık sayfalar 120 ms sonra gelen sahte cevapla. React 19.3, derlenmiş kod, Chrome, 1200×860, 144 kare/sn ekran. Kaydırma gerçek tekerlek hareketidir. Makine o sırada başka işlerle doluydu (yüzde 87): süreler kabadır, bu yüzden iki ya da üç koşunun en iyisi ile en kötüsü yazılır. "Bizim" olan aşağıdaki kuralların hepsini taşıyan haldir.

| Ölçü | Bizim | TanStack Virtual | Sütunlar sanal değil (tek koşu) |
| --- | --- | --- | --- |
| İlk çizim (sayfa açılışından) | 28 ile 31 ms | 33 ile 51 ms | 83 ms |
| Ortaya atlama, 500.000 piksel | 5 ms | 11 ile 18 ms | 21 ms |
| Aşağı 3.000 piksel/sn: karelerin yüzde 95'i şu sürenin altında | 7 ile 15 ms | 7 ms | 14 ms |
| Aşağı 12.000 piksel/sn: aynı | 9 ile 15 ms | 7 ile 21 ms | 299 ms |
| Aşağı 12.000 piksel/sn: satırsız görülen kare / en büyük boşluk | %0 ile 1 / 139 piksel | %1 ile 3 / 315 piksel | %13 / 5.972 piksel |
| Aşağı 40.000 piksel/sn (çubuğu savurmak): satırsız görülen kare | %27 ile 56 | %45 ile 77 | %97 |
| Yana 2.000 ve 8.000 piksel/sn: karelerin yüzde 95'i | 7 ile 14 ms, boşluk yok | 7 ile 21 ms, boşluk yok | 7 ms, boşluk yok |
| Ekrandaki öğe sayısı | 626 | 736 | 6.032 |

İşlemci dört kat yavaşlatılınca:

| Ölçü | Bizim | TanStack Virtual | Sütunlar sanal değil (tek koşu) |
| --- | --- | --- | --- |
| İlk çizim | 77 ile 226 ms | 165 ile 482 ms | 2.372 ms |
| Ortaya atlama | 13 ile 24 ms | 96 ile 137 ms | 590 ms |
| Aşağı 3.000: ortanca kare / satırsız görülen | 21 ile 28 ms / %0 | 28 ms / %0 ile 11 | kayda geçmedi |
| Aşağı 12.000: ortanca kare / satırsız görülen | 34 ile 76 ms / %52 ile 83 | 63 ile 104 ms / %82 ile 95 | 125 ms / %82 |
| Yana 2.000: ortanca kare | 7 ile 14 ms, boşluk yok | 49 ile 56 ms, boşluk yok | 14 ms, boşluk yok |
| Yana 8.000 (bütün tabloyu bir saniyede geçmek): boş görülen kare | %33 ile 50 (denetçide %18) | %82 ile 83 | %0 |

Denetçi yana kaydırmayı ayrıca denedi: tekerlek, Shift ve tekerlek, çapraz dokunmatik, ok tuşu ve telefon boyunda parmakla sert itişte boşluk yok; dört kat yavaş işlemcide 5.000 piksel/sn'ye kadar da yok.

Okunuşu: olağan makinede kaydırma akıcıdır; yavaş makinede çok hızlı aşağı çekişte satırlar geç yetişir, ekran donmaz. TanStack ile fark kitaplığın kusuru değil, çoğu aşağıdaki 2 ve 3. kuralın ona uygulanmamış olmasındandır; seçimin gerekçesi hız değil, yukarıdaki tablodur.

Çıkan kurallar:

1. **Sütunlar da sanaldır.** Yalnız satırları sanal yapmak yavaş makinede açılışı 2,4 saniyeye çıkarıyor.
2. **Gelmemiş satır tek öğedir**, hücreleri çizilmez. Yavaş işlemcide ortaya atlama 32 ile 42 yerine 13 ile 24 ms.
3. **Satır öğeleri kayıt kimliğiyle anahtarlanır**, öğeler satırdan satıra yeniden kullanılmaz.
   - Tasarım öğe havuzu (`satır % havuz`) öneriyor, kazancı gerçek kodda ölçülmezse kaldırılsın diyordu. Ölçüldü (ikişer koşu), kazanç yok; havuz kaldırıldı ("6-1b'nin notları").
   - **Etkin satır** pencereden çıksa da çizili kalır; 6-3'te düzenlenen satır da odur. Havuzda kalsaydı odak kaydırınca başka kayda geçerdi: 5. satıra odaklanıp 64 satır kaydırınca odak 69. satırda kaldı (denetçi denedi). Düzenlemede yarım yazılmış değer başka kaynağa giderdi. Kimlikle anahtarlandığı için araya kayıt girip sıra kayınca da doğru kalır.
   - Tıklanan satırın öğesi değişmez; çift tıklama ve metin seçimi bozulmaz. Liste değişince değişir: basılan hücre bu yüzden basışta tutulur (karar 0024 §1, D).
4. **Pencere adımlı kayar:** görünen satırlardan 8 fazlası, sütunlarda iki yanda 300 piksel fazlası çizilir; sütun penceresi dörderli adımlarla değişir ki her birkaç pikselde bütün satırlar yeniden çizilmesin.
5. Yetişilemeyen yerde beyaz boşluk değil **boş satır çizgileri** görünür: gövdenin zemini satır ve sütun çizgileridir (CSS). Prototipte yoktu, 6-1b ekler ve ekran görüntüsüyle sınar.
6. **Dondurma satır içinde `position: sticky` iledir.** Dondurulan bölümü ayrı bir gövdede tutmak da denendi: olağan hızda farkı yok, yavaş işlemcide 12.000 piksel/sn'de daha akıcı (satırsız görülen kare yüzde 52 ile 83 yerine 21 ile 34). Seçilmedi, çünkü bir satırın hücreleri iki ayrı yere bölünür ve ekran okuyucu "satır"ı kaybeder.

Yükseklik sınırı: Firefox yaklaşık 17,8 milyon pikselden yüksek öğeyi çizemez (bilinen sınır; burada denenmedi, 6-1b dener). Sınır bu yüzden **piksel** ile yazılır: gövde en çok 15 milyon piksel olur. 40 piksellik satırla 375.000, dar ekrandaki 56 piksellikle yaklaşık 267.000 kayıt sığar; hedef ölçek 100.000'dir. Fazlası kesilir; kesildiğini söyleyen ileti, sınıra yaklaşan bir proje çıkınca eklenir.

**Kod düzeni** (her dosya 400 satırın altında):

| Yer | İçerik |
| --- | --- |
| `grid/types.ts` | Görünümün ve satırın biçimi (§4); 6-1c-1 cevabı buna okur |
| `grid/layout.ts` | Saf: pencere, sütun yerleri, üst başlık parçaları, satırın yeri (`rowTop`) |
| `grid/pages.ts` | Saf: sayfa belleği ve sıradaki isteğin hangisi olduğu |
| `grid/row-store.ts` | İstekleri yürüten bellek; React bilmez |
| `grid/keys.ts` | Saf: tuş ve etkin hücreden yeni etkin hücre |
| `grid/cell-value.ts` | Saf: ham değerden hücrenin hali ve metni, tipe göre |
| `grid/use-active-cell.ts`, `use-viewport.ts`, `use-row-height.ts` | Etkin hücre (kayıt kimliğiyle), pencere, satır yüksekliği |
| `grid/GridPanel.tsx`, `Grid.tsx`, `GridHead.tsx`, `GridRowView.tsx`, `CellContent.tsx`, `StatusRow.tsx`, `ColumnJump.tsx`, `LaterNote.tsx` | Çizim; sayfa yalnız `GridPanel` kullanır |
| `styles/grid.css`, `messages-grid.ts` | Görünüş ve metinler |
| `apps/web/bench/grid/`, `bench/grid/run.ts` | Deneme sayfası (siteye girmez) ve onu gerçek Chrome'da sınayan, ölçen betik |
| `grid/filters/` | Süzgeç kutuları (6-1c-2) |
| `modules/GridView.tsx` | Görünümün sayfası: araç çubuğu, tablo, durum satırı |

`grid/` hiçbir kayıt türü, alan ya da paket bilmez; yalnız `viewDefinition` cevabını okur.

### 2. Yana kaydırma, başlık, sütunlar

**Dondurulmuş sütunlar.** Tanımın `frozen` listesi solda sabittir; sağ kenarında koyu çizgi durur. Kişi bunları gizleyemez ve çözemez: satırın hangi kayda ait olduğu her zaman görünür (karar 0003).

**İki katlı başlık.** Üst başlık alan grubunun öğesinden ("RT", "1. taraf") ve bağın yer adlarından ("Kök") gelir; birleşik adı yalnız `placeNames` ve onun grup karşılığı üretir. Üst başlık, kapladığı sütunlar ekrandayken dondurulmuş bölümün hemen sağında **durur**, sütunlarıyla birlikte kayıp gitmez. Prototipte denendi (`kayarken.png`). Üst başlık yalnız yan yana duran sütunları kaplar (`docs/03`, "Yerlerin adları"). Adı sütunlarına sığmıyorsa seçeneğin kısa adı (`short`) yazılır, tam ad ipucunda ve sütunun erişilebilir adında kalır (`fitsBand`, `grid/layout.ts`).

**Gözle muayene (VT)** tanımda grup değil, üç düz alandır. Üst başlığını ve NDT sütunlarının açık gelmesini karar 0022 §9 (1.7.0) getirir: görünümde `{ "heading": …, "columns": [{ "field", "short" }] }` biçimi ve weld log'da `summary` yerine bütün alanlar. Tablo onu da aynı üst başlık olarak çizer: üst başlığın altında kısa ad ("Rapor no"), sütun tek başına anıldığında tam ad ("Gözle muayene rapor no").

**`summary` yazan grup daraltılmış açılır** (karar 0003); üst başlığındaki düğme bütün alanlarını açar ve kapatır. İlk tablo 1.3.0 ile açıldığı için NDT yöntemleri orada böyledir: her yöntemde oran ve sonuç, basınca kalanı. Açık ya da kapalı oluşu kişisel düzende durur (6-2). **Bir sütunu gizlemek başka sütun açmaz:** kişi daraltılmış grubun özet alanlarının hepsini gizlerse grup daraltılmış kalır ve tabloda görünmez; panelden (ya da "Sütuna git" ile) açılır.

**Bir gruba gitmek.** 90 sütunda aranan yere kaydırarak gitmek yorar. Üç yol vardır:

1. **"Sütunlar"** düğmesindeki arama ve tabloda Ctrl+G (24 Aralık 2026'ya kadar ayrı bir "Sütuna git" düğmesiydi; "Tek düğme" notu, 6-2): yazarak arayan liste, gruplar başlık, sütunlar altında ("rt" yazınca RT ve altındaki yedi sütun). Seçilen sütun dondurulmuş bölümün yanına gelir ve etkin hücre oraya geçer.
2. **Alt+PageDown ve Alt+PageUp:** bir ekran sağa ve sola (Excel'deki gibi).
3. Durum satırında **"14–22 / 86 sütun"** ve iki ok düğmesi: aynı hareket, fareyle.

**Fare ve dokunmatik.** Tablo kendi kutusunda kayar; kutu pencerenin altına kadar uzanır, yatay çubuk her zaman ekrandadır. Tablo pencerede kalan yeri alır, ama altı satırdan kısa olmaz; altı satır sığmıyorsa sayfa pencereden uzun olur ve kayar (yatay telefonda 1,6 satır kalıyordu, ölçüldü). Bunun bir piksel eşiği yoktur: üstteki araçlar ya da süzgeç satırı büyüyünce kural kendiliğinden işler (6-1b denetimi O1; eskiden eşik 640'tı ve 640 ile 700 arasında tablo durum satırının üstüne biniyordu). Shift ve tekerlek yana kaydırır (tarayıcının kendisi). `overscroll-behavior` yalnız **yana** `contain` olur: yana kaydırırken tarayıcı önceki sayfaya dönmez, aşağı kaydırma tablonun sonunda sayfaya geçer. Dokunmatikte iki yön aynı anda kayar.

**Sütun genişliği** tipten ve başlığın uzunluğundan hesaplanır (en az 72, en çok 280 piksel); başlık en çok iki satıra sarar. Kişi kenarından sürükleyerek ya da panelden değiştirir. Sığmayan metin üç noktayla kesilir; tam metin durum satırındadır.

**Kişisel düzen.** Gizleme, sıra, genişlik, açık gruplar ve "sık satır" (32 piksel; dokunmatikte sunulmaz) **kişiye, projeye ve görünüme özeldir**, sunucuda durur.

- *Neden sunucu:* aynı kişi ofiste bilgisayar, sahada tablet kullanır; tarayıcıda saklansaydı şantiyedeki ortak bilgisayarda düzen sonraki kişiye kalırdı.
- Tablo `view_preference`: `account_id`, `project_id`, `user_id`, `view_id`, `data`, `updated_at`; projenin yalıtım kuralını taşır, yalıtım testine ve `INSTALL_TABLE_CLASSES` listesine kurulumu durdurmayan sınıfla girer. Sıfırlamak `data` değerini boşaltır, satır silinmez (kural 4). Kayıt verisi olmadığı için `operation` satırı yazmaz ve proje kilidini istemez.
- **Kişinin yalnız kendi satırı.** Veri tabanı kapsamı kişiyi bilmez (yalnız hesap ve proje), bu yüzden satır güvenliği tek başına yetmez. Uygulama rolü tabloya doğrudan erişmez; oturum özetini alan iki dar işlev vardır: `app_view_preference_read` ve `app_view_preference_write` (depodaki kalıp: kişi kimliği parametre değildir, pasif üye reddedilir). Kapsama `app.user_id` eklemek seçilmedi: bütün rotaları etkilerdi. İşlevler göçle birlikte 6-2'dedir.
- **Yalnız kişiye sunulan görünüme yazılır** (`menuOf`), değilse 404. Bir kişinin satır sayısı böylece görünüm sayısıyla sınırlıdır.
- `data`: `{ hidden, order, widths, open, dense }`; sütun kimliği görünüm yoludur, en çok 16 KB. Yazarken yalnız biçim denetlenir: bilinmeyen ve kapalı sütun **ikisi de sessizce kabul edilir**, yoksa cevap alanın var olduğunu söylerdi.
- Yetki değildir. Okurken `viewDefinition` süzgecinden geçer: kişiye kapanmış ya da tanımdan kalkmış sütunun adı cevapta geçmez. Ekran onu görmediği için kişinin bir sonraki değişikliği onu satırdan da siler; sütun yeniden açılırsa baştaki yerinde görünür. Bütün belge yazılır, son yazan kazanır.
- **Ortak düzenin üstünde yalnız fark** (27 Aralık 2026, karar 0031, 6b-6). Tablonun herkes için bir düzeni olabilir; kişisel düzen onun üstüne kurulur ve yalnız ondan ayrıldığı yeri saklar: `hidden` kişinin ayrıca gizlediği, `shown` herkes için gizliyken kendi ekranında açtığı sütunlardır. `layout`, hangi ortak düzenin üstüne kurulduğunu söyler. Ortak düzen değişince kişinin sırası ve gizlemeleri sayılmaz, açık gruplar ve "sık satır" kalır; cevap bunu `wasReset` ile söyler. Eski düzen geri gelirse kişininki de geri gelir. Cevaptaki `hidden` her zaman o ekranda gizli olan bütün sütunlardır. "Baştaki düzene dön" ortak düzene döner.
- Tanıma sonradan eklenen sütun, kişinin düzeninde tanımdaki solundaki sütunun yanına gelir. Yoksa yeni sütunu kimse fark etmezdi.
- "Sütunlar" paneli: işaret kutuları (grupta hepsi bir arada), yukarı ve aşağı düğmeleri, "Baştaki düzene dön". Sürüklemek isteğe bağlı kolaylıktır, tek yol değildir (WCAG 2.5.7). Grup bir bütün taşınır, alt sütunlar yalnız kendi grubunda yer değiştirir; başlık böylece bölünmez.
- Gizli sütun varken durum satırında "5 sütun gizli" yazar; gizli sütuna konmuş süzgeç çubukta görünür kalır.

`docs/05` bunu İş 6b'ye yazmıştı; 90 sütunda ertelenemez, 6-2'ye alınır. 6b'de yalnız tanımı değiştiren düzenleme kalır.

**Dar ekran.** Üç dondurulmuş sütun 280 piksel tutar; 390 piksellik telefonda veriye bir sütun bile kalmaz (denendi, `telefon-bugunku-dondurma.png`). Kural: dondurulmuş bölüm tablonun yüzde 45'ini geçerse sütunları **tek sütunda birleşir**: üstte kalın son anahtar parçası ("W04"), altında ötekiler ("ISO-1001 / SP-02"); satır 56 piksel olur. Ekran büyütülünce (yüzde 200) aynı kural çalışır. Kart görünümü yapılmaz: bu kadar alan karta sığmaz; tek kaydın bütün alanları İş 7'nin detay ekranıdır. Telefonda süzgeçler tek "Süzgeçler" düğmesinde, tam ekran panelde açılır.

**Tamir, kesme ve yeniden kaynak satırları** karar 0022'nin 6c parçasıyla gelir (1.7.0). Tablonun payı:

- **Yeri:** aslının hemen altı. Sırayı sunucu verir (karar 0022 §5); ekran satır taşımaz.
- **Başka sütuna göre sıralanınca** satırlar o değere göre dağılır (karar 0022 §5), "↳" işaretinin yanında "Aslı: W04" yazar.
- **Görünüşü:** numaranın önünde "↳", zemini hafif sarı; ekran okuyucuya "Tamir, aslı: W04". Satır türünü renk değil yazı söyler. Hangi alanın numara, tür ve asıl olduğunu tanımdaki `derive` verir, ekranda "tamir" sözü yazılmaz (kural 1); `viewDefinition` cevabına `chain` alanı o parçada eklenir.

**Satırın altında açılan bölüm** (hata dökümü) da 6c'dedir. Bugünden yalnız yeri bırakılır: satırın yerini tek işlev verir (`rowTop`), çizen hiçbir kod `sıra × yükseklik` yazmaz; açık bölümlerin yüksekliği sonra oraya eklenir.

**Hücre düzenlemeyi engellememek için** (6-3 kendi tasarımıyla gelir) bugünden üç şey sabittir: etkin satır kayıt kimliğiyle durur; hücrenin çizimi ile değeri ayrıdır (tip başına bir bileşen, düzenleyicisi yanına eklenir); bellekteki satır `id`, `version` ve ham değeri taşır, yalnız gösterilen metni değil.

### 3. Süzgeç, arama, sıralama, sayı

**Araç çubuğu** tek satırdır (`docs/07`): solda "Numarayla ara", hazır süzgeçler, görünümün `filters` listesi; sağda "Sütunlar" (24 Aralık 2026'ya kadar yanında "Sütuna git" de vardı). Sığmayan süzgeç "Diğer süzgeçler"e girer (`docs/07`, bulgu 13 kapanır); dolu olan süzgeç her zaman dışarıda kalır.

- **Arama** yalnız kaydın numarasında ve eski numarasındadır (karar 0019 `search`); kutunun adı bunu söyler. Eski numarayla bulunan satırda "eski: W07" yazar. 300 ms durunca istenir.
- **Süzgeç kutusu** tipe göredir: seçim ve taraf için aranabilir işaret listesi, bağ için `options` rotasıyla arama, tarih ve sayı için iki uç, metin için "içinde geçen", evet/hayır; hepsinde "Boş olanlar". Süzgeçler "ve" ile birleşir.
- **Hazır süzgeçler** tanımın `saved_filters` listesidir, aynı anda biri seçilir. Kişinin kendi süzgecini kaydetmesi ve listede olmayan sütunu başlığından süzmek bekleme listesine yazılır.
- **Sıralama** başlığa basınca artan, azalan, tanımın sırası. Sıralanamayan başlık düğme değildir; hangisi olduğunu `viewDefinition` söyler. Kişi tek alan seçer; seçtiğinde eşit olan satırlar tablonun kendi sırasıyla gelir: seçilen alanın ardına tanımın sırası eklenir, yinelenen alan atlanır, toplam en çok üç alan gider (sunucunun sınırı). Seçim yokken tanımın kendi sırası olduğu gibi gider.

**Görünümün kendi süzgecini sunucu uygular.** Rota 1 ve 2'nin gövdesine iki alan eklenir: `"view": "weld_log_grid"`, `"saved": "welded"`. Sunucu `where` koşulunu tanımdan okur, atıflarını çözer (`settings.` gibi) ve isteğin süzgeciyle "ve" yapar. Koşul ekrana gönderilmez.

- Görünüm kişiye sunulmuyorsa, yoksa ya da türü istekteki türden başkaysa: üçü de 404.
- **Hazır süzgecin kimliği vardır, sıra numarası kullanılmaz.** Numara, kişiye 1 gelip 0 gelmeyince arada kapalı bir süzgeç olduğunu söylerdi; tanım değişince de aynı adres sessizce başka süzgeci açardı. `saved_filters` öğesine `id` eklenir (şema, 4-1c-a; bir görünümde iki kez geçemez). Kimliği olmayan eski tanımda motor onu içerikten üretir: `f_` ve öğenin kurallı JSON'unun SHA-256 özetinin ilk 12 karakteri. İçeriği değişen süzgeç böylece başka kimlik alır, başkasının yerine geçmez.
- Kapalı, henüz çalışmayan (§4) ve olmayan süzgeç aynı cevabı alır: 400 `unknown_filter`. Ekran süzgeci bırakır, listeyi onsuz bir kez yeniden ister ve "Bu süzgeç artık yok" der.

**Adreste ne durur.** Adres sunucunun günlüğüne düşer ve başkasına gönderilir. Bu yüzden:

| Bilgi | Nerede |
| --- | --- |
| Modül, görünüm | Adresin yolunda (bugünkü gibi) |
| Sıralama, hazır süzgeç | Adreste: `?sort=-weld_date&saved=welded`. Yalnız tanım kimlikleridir |
| **Süzgeç değerleri, arama metni**, kaydırma yeri | Tarayıcının geçmiş satırında (`history.state`), kişi kimliğiyle birlikte. Sayfa yenilenince ve geri düğmesinde durur; sunucuya, günlüğe ve kopyalanan bağlantıya gitmez |
| Kişisel düzen | Sunucuda |

- Geçmiş satırındaki kişi kimliği oturumdakiyle aynı değilse süzgeç okunmaz ve silinir: ortak bilgisayarda sonraki kişi öncekinin ne aradığını görmez.
- Adresteki sıralama bu kişide yoksa ya da ona kapalıysa sessizce atlanır, tanımın sırası kullanılır. İkisi ayrı söylenmez; "bu alan size kapalı" demek alanın varlığını bildirirdi.
- Süzgeç değişince yeni geçmiş satırı açılmaz, olan güncellenir: geri düğmesi önceki ekrana döner.
- Kaydırma yeri her karede yazılmaz (Safari sık `replaceState` çağrısında hata verir): yalnız kaydırma durunca ve sayfadan ayrılırken.
- **Süzgeçteki bağın yalnız kimliği saklanır, adı saklanmaz.** Sayfa yenilenince ad `options` rotasından kimlikle sorulur (`"ids": [...]`, 5-3b'ye eklenir); artık görünmeyen kaydın adı böylece ekrana gelmez, yerinde "Görmeye yetkiniz olmayan kayıt" yazar. "Yok" ile "kapalı" aynı cevaptır.
- `routing.ts` bugün her gezinmede geçmiş satırına `null` yazar; değer taşıyan yol orada eklenir.

**Satırların gelişi.**

- İlk istek 100 satır ve **görünen düzendeki bütün sütunlar**: yana kaydırırken istek gitmez. 100 satırda 86 sütun yaklaşık 295 KB, sıkıştırılınca 43 KB'tır (uydurma satırla hesaplandı). **Sunucu bugün cevapları sıkıştırmıyor;** 6-1c-1 liste cevabını sıkıştırır (Hono'nun kendi parçası, yeni bağımlılık değil) ve süreyi ölçer.
- **Beklemeden istenir.** Görünen yerde eksik sayfa varsa istek hemen gider. Biri dönünce sıradaki o anki duruma göre seçilir: önce **o an görünen** eksik sayfa, o tamamsa **gidiş yönündeki sonraki** sayfa, sonra 50 satırdan yakınsa **alttaki** sayfa: yukarı kaydırıp aşağı doğru yazan kişi satır beklemesin. Ortaya atlanınca aradaki sayfalar hiç istenmez.
  - Taslağın ilk hali kaydırmanın durmasını bekliyordu (80 ms). Denetçi ölçtü: saniyede 40 satırlık olağan kaydırmada satırların yüzde 57'si, 2,9 saniyeye kadar, boş kalıyordu. Yeni kuralla, 400 ms'lik cevapla ve saniyede 75 satırda bile boş kalan yok.
- **Yürüyen liste isteği bırakılmaz**, cevabı saklanır: bırakılan istek sunucuda bitene kadar yer tutar, arka arkaya bırakmak kişinin sınırını doldururdu. Yalnız süzgeç, arama ya da sıralama değişince eski isteğin cevabı ekrana yazılmaz.
- Bellekte en çok 3.000 satır durur; en uzaktaki sayfa atılır.
- Gelmemiş satır yalnız bir yerdir, kaydı bilinmez: harf almaz; yazılınca tablo Esc'e ya da basışa kadar tuşlara kapanır (karar 0024 §1, E). Üstünde yalnız duran kişi satır gelince orada görünen kayıttadır.
- **Sayı ayrı istenir.** Gelene kadar tablonun boyu bilinen satırlar kadardır, durum satırında "sayılıyor" yazar. Liste sayıyla çelişirse liste doğrudur.
- Aynı kayıt iki sayfada gelirse (araya satır girmiştir) eski sayfa atılır ve yeniden okunur.
- Süzgeç değişince eski satırlar soluk kalır, yenisi gelince değişir; tablo boşalıp dolmaz. Yenisi okunamazsa eskiler de kalkar, yoksa yeni süzgecin sonucu sanılırlardı: tablonun yerinde neden ve "Yeniden dene" durur, sayı "alınamadı" der. 1 saniyeyi aşarsa ilerleme çizgisi çıkar (karar 0009).

**Kaç istek.** Sunucu bir kişiye aynı anda en çok **üç** kayıt okuması verir (karar 0019 §1), fazlası 503 `service_busy` alır. Ekranın kuralı:

| İstek | Aynı anda, sekme başına |
| --- | --- |
| Liste | 1. Süzgeç değişince eskisi bitmeden yenisi gider, yani en çok 2; ikisi de sürerken gelen yeni değişiklik bekler ve yalnız sonuncusu gider |
| Sayı ve seçenek kutusu | İkisi birlikte 1; kutu öne geçer |

- Tek sekme böylece sınırı aşmaz. **İki sekme birden** açılınca dört istek olur ve biri 503 alır. Görünümün tanımı kayıt okuması değildir, bu sınıra girmez.
- **503 gelince** ekran hata göstermez: `Retry-After` kadar (yoksa 1 saniye) bekler, üstüne en çok yarım saniyelik rastgele pay koyar ve aynı isteği yineler. 1 saniyeyi aşınca ilerleme çizgisi çıkar. Üçüncü yinelemeden sonra "Sunucu şu an yoğun" ve "Yeniden dene" yazar; gelmiş satırlar yerinde kalır. Yalnız sayı alınamadıysa durum satırında "sayılamadı" yazar, tablo çalışır.
- Arka plandaki sekme yeni istek göndermez.

**Tazeleme** (6-1c-2). Sekmeye dönünce sayı ve görünen sayfalar sessizce yeniden okunur, ötekiler atılır; kaydırma yeri, etkin hücre (kayıt kimliğiyle) ve açık kutular kalır. Hata olursa ekrandaki kalır. Durum satırında "Okunma: 12.41" ve "Yenile" vardır, çünkü sekmeden hiç ayrılmayan kişi başkasının girdiğini görmez. Kendiliğinden dakikada bir okuma yoktur.

**Yetki ya da tanım değişirse.** Görünümün tanımı, liste ve sayı cevapları aynı **görüş damgasını** taşır (`stamp`): proje, kişi, geçerli tanım sürümü, kişinin rolleri, tarafı ve tarafın türü, hesap sahipliği; bir de programın kendisi: hangi parçaların çalıştığı (`RUNS`) ve cevabın biçim sayısı (`ANSWER_FORM`). Hepsinin SHA-256 özeti. Ekran anlamını bilmez, yalnız eşitliğe bakar. Tek işlev üretir ve kapsamın zaten okuduğu değerlerden hesaplar.

- Ekrandakinden farklı damga gelirse o cevap yazılmaz: `viewDefinition` yeniden istenir, **bellekteki bütün sayfalar atılır** ve tablo yeniden okunur. Yalnız tanım sürümü taşınsaydı rolü ya da tarafı değişen kişide sürüm aynı kalır, daralan kapsamın eski satırları ekranda dururdu.
- **Üstünde açık duran pencere kalır** (karar 0031 §6): kayıt ekleme, "Değiştir" ve hücreden kayıt açma. Satırlar o anda kalkar, pencere yazılanla ve odakla durur; formu değiştiyse ya da kişiye kapandıysa kilitlenir. Pencereler bu yüzden tablonun içinde değil yanındadır (`modules/TableWindows.tsx`) ve yalnız sayfa ya da görünüm değişince sökülür.
- İlk satır gelmeden damga yeniden değişirse tablo en çok üç kez yeniden okunur (`use-table.ts`), sonra hata yazar.
- 400 `unknown_field` da aynı yola girer ve aynı üç denemeden sayılır.
- Damga kişinin kendisini anlatır, satırları değil: geri alınan bir iş ataması damgayı değiştirmez. O satır bir sonraki okumada kalkar.

**Boş tablo** üç ayrı ileti verir: hiç kayıt yok (altında bölümün açıklaması); süzgece uyan yok ("Süzgeçleri temizle" ile); okunamadı ("Yeniden dene"). Adımlara ya da kurallara bağlı tablonun uyarısı boşlukla ilgili değildir, her zaman durur (§4).

### 4. Yetki

Ekran karar vermez (kural 6). Üç şey hazır gelir.

**`viewDefinition(access, viewId)`** (`libs/engine/src/access/view-definition.ts`, saf) ve `GET /api/projects/:projectId/views/:viewId`. Ham tanım tarayıcıya hiç gönderilmez (karar 0014 §9).

```json
{
  "id": "weld_log_grid", "stamp": "<görüş damgası>", "recordType": "weld", "label": { "tr": "…" }, "edit": "inline", "search": true,
  "columns": [
    { "path": "weld_no", "label": { "tr": "Kaynak no" }, "name": { "tr": "Kaynak no" }, "type": "text", "frozen": true, "sort": true, "filter": true },
    { "path": "rt.requirement_percent", "top": { "id": "ndt.rt", "label": { "tr": "RT" } }, "label": { "tr": "NDT oranı" }, "name": { "tr": "RT, NDT oranı" }, "type": "number", "unit": "%", "summary": true },
    { "path": "rt.result", "top": { "id": "ndt.rt", "label": { "tr": "RT" } }, "label": { "tr": "Sonuç" }, "name": { "tr": "RT, Sonuç" }, "type": "choice", "list": "results", "summary": true, "later": "computed" }
  ],
  "lists": { "results": [{ "id": "acc", "label": { "tr": "Kabul" }, "color": "green", "active": true }] },
  "filters": ["company", "area"], "saved": [{ "id": "welded", "label": { "tr": "Kaynatılanlar" } }], "sort": [{ "path": "iso" }],
  "others": [{ "path": "welders", "label": { "tr": "Kaynakçılar" }, "name": { "tr": "Kaynakçılar" }, "type": "link", "sort": true, "filter": true }],
  "waits": null
}
```

- Görünüm `menuOf` ile sorulur; sunulmuyorsa 404, "yok" ile aynı cevap. Rota için kapıya `view` türü eklenir (`route-access.ts`, `route-table.test.ts`): kapı görünümü sorar, işleyiciye derlenmiş görünümü ve `read` iznini verir.
- `label` tablo başlığında, `name` tek başına anıldığı her yerde yazar (ekran okuyucu, durum satırı, "Sütuna git", süzgeç). `summary` yalnız daraltılmış açılan grupta yazılır: daraltılmışken görünen sütun `true`, öteki `false` taşır.
- Gizli sütun listede **yoktur**; altında görünen sütun kalmayan üst başlık da çıkmaz. Kaç sütunun gizlendiği söylenmez.
- Süzgeç ve sıralama `queryPath` ile sorulur; `saved_filters` içinde kapalı alan geçen öğe hiç gönderilmez (adı bile gizli alanı anlatabilir: "RT bekleyenler").
- `lists` yalnız görünen sütunların listelerini, o sütunların sırasıyla taşır. Seçeneğin tanımdaki `color` değeri varsa o da gider: "Kabul" ve "Ret" etiketinin rengi oradan gelir, ekran seçenek kimliğine bakmaz. Bilinen renkler `green`, `red`, `yellow`, `orange`, `amber`, `gray`; başkası renksiz yazılır.
- `write` ve `create` (6-3a'da eklendi): sütunun hücresine ne yazılabildiği ve satırın nasıl eklendiği; ikisi de yazamayan kişide yoktur. Biçimi karar 0024, "6-3a'nın notları". 6-3d-2 ile (kodlanmadı) `write` içine `opens` gelir: hücreden açılabilecek kaydın türü ve penceresi, yalnız o türü açabilene; `create.missing` kalkar, eksik zorunlu alan sütunların arasına girer (karar 0024 §7 S9, §10).
- `search` yalnız kayıtların numarası (anahtarı) varsa gelir; yoksa ekran "Numarayla ara" kutusunu çizmez. Anahtar alanı hiçbir rolden gizlenemediği için (`key_or_party_field_hidden`) gizli bir alanı ele vermez.
- `others` (6-1a'da eklendi): `filters` ya da `sort` içinde adı geçen, ama tabloda sütunu olmayan alanlar, sütunla aynı biçimde. Ekran süzgeç kutusunun adını, tipini ve listesini buradan okur; o alanı ayrıca sormaz. Böyle alan yoksa hiç gönderilmez.
- `appliesTo` (6-1a'da eklendi): `waits` değeri `rules` iken kuralların doldurduğu kayıt türlerinin tanımdaki adları (`[{ "tr": "Kaynak" }]`). Kişinin okumadığı tür yazılmaz; hiçbiri kalmazsa alan gönderilmez, uyarı yine durur.
- İkisi de `columns` ile aynı görünürlük sorusundan geçer: kişiye kapalı alanın ve türün adı orada da geçmez, listenin eksildiği de söylenmez. Sınayan: gizli alanlı rolün cevabı, o alan hiç yazılmamış görünümün cevabıyla harfi harfine aynıdır (`libs/engine/tests/view-hidden.test.ts`).
- Aynı yeri okuyan iki sütun varsa ("1. kaynakçı"nın numarası ve adı) başlığa alanın adı eklenir. Sayım **kişinin gördüğü** sütunlardan yapılır; yoksa tek kalan sütunun uzun adı gizli olanı ele verirdi.

**Henüz çalışmayan parçalar.** Faz 1'de üç parça yoktur: hesaplanan ve toplanan değerler, muayene adımları, kurallar. Motor bunları **tanımın kendisinden** anlar; kodda bölüm ya da tür adı yazılmaz ve tanıma bayrak eklenmez (bayrak, program ilerleyince kurulu projelerde yanlış kalırdı). Neyin çalıştığını motordaki tek liste söyler: `RUNS = { computed: false, steps: false, rules: false }` (`libs/engine/src/access/readiness.ts`). Faz 2'nin her parçası kendi satırını açar ve aşağıdaki uyarılar kendiliğinden kalkar.

| Ne | Tanımdan nasıl anlaşılır | Ekranda |
| --- | --- | --- |
| **Sütun** (`later`) | Alanı hesaplanan, toplanan, durum ya da motorun adım alanı; bağdan geçiyorsa son alana bakılır | Başlıkta küçük saat simgesi. Basınca ya da odaklanınca: "Bu sütun başka kayıtlardan kendiliğinden dolar. Hesabı henüz programda yok; boş olması iş yapılmadığı anlamına gelmez." Süzülmez ve sıralanmaz |
| **Süzgeç ve hazır süzgeç** | Koşulundaki yollardan biri `later` | **Sunulmaz**; kimliği gönderilirse olmayan süzgeç gibi reddedilir. "RT bekleyenler" sonucun boş olmasına bakar: Faz 1'de filmi çekilmiş kaynağı da "bekliyor" gösterirdi |
| **Tablonun kendi süzgeci** (`waits: "steps"`; hesaplanan ya da toplanan alana bakıyorsa `"computed"`) | `where` koşulunda durum ya da adım alanı var | Tablonun üstünde, **satır varken de**: "Bu liste muayene adımlarına göre süzülür. Adımlar henüz programda yok; liste şimdilik doğru ayrılmaz." Yalnız boşken çıksaydı fit-up'a gönderme listesi bütün kaynakları gösterir ve hepsi bekliyor sanılırdı |
| **Kural tablosu** (`waits: "rules"`) | Görünümün kayıt türü bir kuralın eşleşme tablosudur (`rules[].lookup.table`) | Tablonun üstünde: "Bu kurallar henüz uygulanmıyor. Kurallar çalışmaya başlayınca bu tablodan okunacak." Kişi tabloya kayıt ekleyebiliyorsa ayrıca "Girdikleriniz saklanır." Yanında, kişi o türü görüyorsa, uygulanacağı kayıt türü tanımdaki adıyla: "Uygulanacağı kayıt: Kaynak" |

"NDT kuralları" sayfası uyarıyı böylece kendiliğinden taşır; firma "Tabloyu düzenle" ile yeni bir kural tablosu kurarsa o da taşır.

**Bölümün açıklaması.** Pakete eklenen `description` (bölümün ne işe yaradığı) `menu` ile gelir. Ekranı hazır bölümde başlığın yanında küçük bir "i" düğmesindedir (adı "Bu bölüm ne işe yarar"); basınca metin sayfanın üstüne binen küçük bir kutuda açılır, Esc ve dışarı dokunuş kapatır (bugünkü `Disclosure`); sayfada yer kaplamaz. Boş tabloda aynı metin iletinin altında açık durur: açıklamaya en çok o gün ihtiyaç vardır. Açıklaması olmayan bölümde düğme çizilmez.

**Hücrenin halleri.** Üçü birbirine karışmaz:

| Hal | Görünüş | Ekran okuyucu |
| --- | --- | --- |
| Boş | Boş (karar 0015 §5) | "boş" |
| Bu satırda kapalı (`closed`; değer boşken de aynı) | Soluk "Kapalı" ve taralı zemin | "görmeye yetkiniz yok" |
| Bağın kapalı bölümü (`hasHidden`, `hiddenSlots`) | Görünenler, sonra soluk "+ kapalı kayıt"; sıralı yerde "Kapalı" | "görmeye yetkiniz olmayan kayıt" |
| Başka firmanın kişisi (`other`) | "Başka taraftan bir kişi" | Aynı |
| Henüz gelmedi | Boş çizgi, hücre yok | "yükleniyor" |

**`can`** (5-4b): satırın ve hücrenin yazılabilirliği cevaptan okunur (`can.writable`, `writableSets`). 6-1 salt okunurdur ve **çalışmayan hiçbir şey çizmez**: "Yeni kayıt" düğmesi, satır kutusu ve düzenlenir görünen hücre yoktur; her biri kendi parçasıyla gelir (karar 0017 §7). Ekleme düğmesi NK-2b ile geldi: yalnız ekleme formu olan türde ve o türü açabilene (karar 0023 §3).

### 5. Erişilebilirlik (WCAG 2.2 AA)

- `role="grid"`, `aria-rowcount` (sayı gelene kadar -1), `aria-colcount`, satır ve hücrede gerçek sıra numarası. Çizilmeyen satırlar böylece sayılır.
- **Ekran okuyucuya tek başlık satırı verilir:** alt başlığın erişilebilir adı "RT, Rapor no", üst başlık `aria-hidden`. İki satırlı başlık sanal tabloda okuyuculara göre değişik okunur; birleşik ad her zaman doğrudur ve `docs/03`'ün tek satırlık ad kuralının aynısıdır.
- **Odak:** tablo tek Tab durağıdır, içinde ok tuşlarıyla gezilir (APG `grid` kalıbı). Etkin satır pencereden çıksa da çizili kalır ve havuza girmez (§1, 3. kural); yoksa kaydırınca odak sayfanın başına ya da başka kayda düşerdi. Etkin hücre dondurulmuş bölümün ve başlığın altında kalmaz (2.4.11).

| Tuş | İş |
| --- | --- |
| Oklar | Bir hücre |
| Home, End / Ctrl ile | Satırın başı, sonu / tablonun ilk ve son hücresi |
| PageUp, PageDown / Alt ile | Bir ekran aşağı, yukarı / sağa, sola |
| Ctrl+G | Sütuna git ("Sütunlar" açılır, imleç aramadadır) |
| Enter | Bağlı kaydı açar (İş 7 gelince); 6-3'te düzenler |
| Esc | Düzenlemeden, kutudan çıkar |
| Tab | Gezerken tablodan çıkar; **hücre düzenlenirken** kaydedip sağa geçer |

- Tab'ın iki anlamı bilinçlidir: `docs/05` "Tab sağa geçer" der, WCAG 2.1.2 ise klavyenin tabloda hapsolmamasını ister. Esc, sonra Tab her zaman dışarı çıkarır.
- **Durum satırı etkin hücreyi okur:** "RT, Rapor no: RT-0106". 90 sütunda hem kesilen metnin tamamı hem "hangi sütundayım" sorusunun cevabı budur.
- Süzme bitince "1.240 kayıt" bir kez duyurulur; sıralama `aria-sort` iledir; sonuç rengi her zaman yazıyla birliktedir.
- Dokunmatikte satır 44 piksel; yüksek karşıtlıkta dondurma çizgisi, üst başlık çizgisi ve odak görünür kalır.
- 320 pikselde sayfa yana kaymaz, yalnız tablo kendi kutusunda kayar (1.4.10 veri tablosunu ayrı tutar).

### 6. Örnek veri

`scripts/demo-records.ts` (karar 0019'un sözü), 5-4a'nın yazıcısıyla yazar, doğrudan SQL yazmaz. Yalnız geliştirme veri tabanında çalışır: sunucu adresi yerel değilse ya da `NODE_ENV=production` ise durur. Üretim aynı tohumla hep aynı veriyi verir.

| Boy | Kaynak | Ne için | Tahmini süre |
| --- | --- | --- | --- |
| `small` | 300 (25 izometri, 75 spool) | Tarayıcı testi | 1 sn |
| `medium` (hazır değer) | 5.000 | Proje sahibinin denemesi | 6 ile 10 sn |
| `large` | 100.000 | Hız ölçümü | 2 ile 4 dakika |

Süreler 1.000 kaydın 1,2 saniyede açılmasından (karar 0019 §8) hesaplandı, ölçülmedi.

- Adlar görünüşte uydurmadır: "Taşeron A", "Taşeron B", `ISO-1001`, `SP-01`, `W01`, `K-014`, `WPS-01`. Kişi, firma, hat ve tesis adı üretilmez (kural 9); gerçek weld log örneklerinden hiçbir değer alınmaz.
- Tamir, kesme ve yeniden kaynak satırları 5-8 ile eklenir; o güne kadar düz kaynak gibi yazılmazlar.
- **Betik projeyi de kurar:** yoksa açar, güncel paketleri kurar, tarafları ve "Taşeron A" kişisini ekler. Paketin yeni sürümü gelince aynı komut yeni bir deneme projesi kurar; proje sahibi hiçbir şeyi iki kez elle yapmaz.
- Dağılım gerçeğe benzer: kaynakların yüzde 70'i kaynatılmış, bir bölümü fit-up'ta, sonrası boş; ikinci kaynakçı seyrek; aynı kaynakçı kök ve kapakta.
- Zor satırlar bilerek vardır: firması yazılmamış, en uzun açıklama, Türkçe harfli metin, iptal edilmiş kaynak, revizyonlu izometri, eski numarası olan kaynak.
- Faz 1'de hesaplanan alanlar yazılamadığı için NDT sonuç sütunları burada da boştur.

6-1b sahte cevabını aynı üreticiden, hesaplanan alanları da doldurarak alır; o yalnız testlerde ve hız ölçümündedir, programda "örnek veri" düğmesi yoktur.

**Proje sahibi nasıl dener:** betiği biz çalıştırırız; o, tarayıcıda "Deneme" projesini açar ve 6-1c-1'in senaryosunu izler. İkinci bir pencerede "Taşeron A" kişisiyle girince yalnız kendi satırlarını görmelidir.

## Parçalar

Her parça kendi dalında biter. "Sıkı": yetki ya da veri; tasarım, tarafsız denetim ve yeniden denetim eksiksiz.

| Parça | İçerik | Beklediği | Denetim | Göç |
| --- | --- | --- | --- | --- |
| **6-1a Görünümün tanımı** | `viewDefinition`, `readiness.ts`, görüş damgası, hazır süzgecin kimliği; `view` kapısı ve rotası | 5-0b (yer adları) | **Sıkı** | |
| **6-1b Tablo bileşeni** | `grid/`: yerleşim, kaydırma, istek sırası, başlık, klavye, hücreler, "Sütuna git", dar ve alçak ekran; sahte cevapla | | Olağan; odak ve istek sırası bozma testiyle | |
| **6-1c-1 Satırlar** | Rota 1 ve 2'ye bağlama, sayı, damga, 503, sıkıştırma, uyarılar, bölümün açıklaması; `ready-views.ts` listesine `grid`; örnek veri. **İlk görünen sonuç** | 6-1a, 6-1b, 5-3b, 5-4a | Sıkı (yetki, bellek) | |
| **6-1c-2 Süzgeç ve arama** | Süzgeç kutuları, hazır süzgeçler, arama, başlıktan sıralama, adres, geçmiş satırı, sekmeye dönünce tazeleme | 6-1c-1 | Sıkı (adres ve bellek) | |
| **6-2 Sütunlar** | "Sütunlar" paneli, "sık satır", `view_preference` ve iki işlevi | 6-1c-1 | Sıkı | Var |
| 6-3 Hücre ve yeni kayıt | Kendi tasarımıyla | 6-1c-1, 5-4b | Sıkı | |
| 6-4 Geri alma ve geçmiş | Karar 0029: 6-4a-1 hücreyi geri al, 6-4a-2 satır açmayı geri al, 6-4b satırın geçmişi, 6-4c eski değeri yaz | 6-3d-1, 5-5 | Sıkı (6-4c olağan) | |
| 6-5 Toplu düzenleme | Karar 0027 (Excel'den yapıştırma: 6-5a ile 6-5e); bu işin en büyük parçasıdır | 6-3; 6-4'ü beklemez, yapıştırma kendi geri almasını getirir | Sıkı | |
| 6-6 Excel'e aktarma | Kendi tasarımıyla; dosya yazan kitaplık kendi karar kaydıyla | 6-1c-2 | Sıkı (`export`) | |

- **İlk tablo paket 1.4.0'ı beklemez** (karar 0022'nin "6-1c 1.4.0'ı bekler" cümlesinin yerini alır). O günkü güncel paketle açılır: bugün 1.3.0, yani "Kök" ve "Kapak" sütunları vardır, VT üst başlığı ve açık gelen NDT yoktur. 1.4.0 gelince deneme projesini betik yeniden kurar.
- **6-1a ile 6-1b aynı anda yazılabilir:** ortak yüzeyleri §4'teki cevap biçimidir ve orada sabittir. 6-1b yalnız `apps/web` içinde, 6-1a yalnız motor ve sunucudadır.
- "Yeni satır aç" ve hata dökümü bu listede değildir: karar 0022'nin 6c parçasıdır.
- **Geri alma toplu düzenlemeden önce gelir.** 1.000 hücreye yanlış yapıştırıp geri alamayan kişi programa bir daha güvenmez.
- 6-1c-2, 6-2 ve 6-3 birbirini beklemez; önerilen sıra budur.
- 6-6, `docs/05`'te hem İş 6'nın seçim çubuğunda hem İş 8'de yazılıdır; tek yerde yapılır.
- **"Süzgeç dizinlerinin arka planda üretilmesi" ayrı parça değildir.** Karar 0019'un prototipi dizinsiz sıralı listeyi 100.000 kayıtta en çok 509 ms ölçtü (hedef 1 sn); 5-3b kendi koduyla yineler, 6-1c-2 gerçek ekranla yeniden ölçer. Tutarsa ölçüt "gerekmedi, ölçüm şu" diye kapanır, tutmazsa parça açılır.

### Kabul ölçütleri

**6-1a**
- [ ] On bir hazır rolün her biri için Weld log'un sütun listesi elle yazılmış tabloyla aynıdır; gizli alanın yolu, etiketi ve listesi cevabın hiçbir yerinde geçmez (kanarya).
- [ ] Menüde sunulmayan görünüm ile olmayan görünüm aynı cevabı verir; menüdeki her `grid` için tanım döner.
- [ ] Kapalı ya da `later` alana dayanan süzgeç, hazır süzgeç ve sıralama çıkmaz; altında sütun kalmayan üst başlık çıkmaz. Kalan hazır süzgeçlerin kimliği, çıkan yüzünden değişmez.
- [ ] `waits` üç uydurma tanımda doğrudur: adıma bakan süzgeç, kural tablosu, ikisi de olmayan. `RUNS` değeri açılınca `later` ve `waits` kalkar.
- [ ] Damga aynı kişide ve durumda aynıdır; rol, taraf, tarafın türü, sahiplik ve tanım sürümü tek tek değişince değişir; rollerin sırası değişince değişmez.
- [ ] Yer adları (`welders[0]`), grup öğesi ve `summary` ile yazılan grup doğru `top`, `label`, `name` ve `summary` verir.

**6-1b**
- [x] 100.000 satır ve 93 sütunda ölçü betiği depoda koşar (`bench/grid/`): ilk çizim, ortaya atlama, dört hızda satırsız ve **bekleyen** satır payı.
- [x] 400 ms'lik cevapla 3.000 piksel/sn kaydırmada bekleyen satır payı yüzde 5'in altındadır; kaydırırken aynı anda tek liste isteği yürür; ortaya atlamada aradaki sayfalar istenmez.
- [x] **Etkin satır:** odaklanıp 200 satır kaydırınca odak aynı kayıttadır; araya kayıt girip sırası kayınca da; dönünce yerindedir.
- [x] Dondurulmuş sütunlar yana, başlık aşağı kaydırmada yerinde kalır; üst başlığın adı, kapladığı sütunlardan biri görünürken okunur.
- [x] §5 tuş tablosunun her satırı; "Sütuna git" yalnız klavyeyle.
- [x] 844×390 ve 720×450 pencerede en az altı satır görünür ve sayfa kayar; 390 pikselde dondurulmuş bölüm birleşir; 320 pikselde sayfa yana kaymaz.
- [x] Ekran okuyucu ağacında her hücrenin sütun adı "üst, alt" biçimindedir.
- [ ] NVDA ile bir kez elle dinlenir; Firefox'ta 100.000 satırın sonuna inilir. İkisi de geliştirme makinesinde kurulu değildi, 6-1c-1'e kaldı.
- [x] Kodda alan, tür ya da paket kimliği geçmez (`rule-one.test.ts`).

**6-1c-1**
- [x] Otuz kayıt tablosunun hepsi açılır; adıma bakan tablo ve kural tablosu uyarısını satır varken de taşır; `later` sütunu nedenini söyler.
- [x] Taşeron yalnız kendi satırlarını ve sayısını görür; kapalı hücre "Kapalı" yazar, boş görünmez.
- [x] Rolü ya da tarafı değişen kişide sonraki cevapla bütün eski sayfalar atılır, kapanan sütun kalkar, açılan gelir; eski damgalı cevap ekrana yazılmaz.
- [x] İki sekme aynı anda açılınca ikisi de dolar; 503 kişiye hata olarak görünmez, üçüncü yinelemeden sonra söylenir.
- [x] `view` kalıcı süzgeci sunucuda uygular; istemci onu kaldıramaz; başka türün görünümü 404.
- [x] Menüde `events` tipiyle gelen tablo (`rejected_inspections_grid`) kayıt tablosu değildir: `views` rotası ona bilerek 404 verir. Ekran onu bu rotayla açmaz, "Bu ekran hazırlanıyor" sayfasında bırakır.

**6-1c-2**
- [x] Süzgeç değeri ve arama metni adreste, istek adresinde ve sunucu günlüğünde yoktur; sayfa yenilenince durur; başka kişi girince okunmaz.
- [x] Süzgeçteki bağın adı geçmiş satırında yoktur; sonradan kapanan kaydın adı yenilemeden sonra görünmez.
- [x] Süzgeç değişince eski isteğin cevabı yazılmaz; kapalı, çalışmayan ve olmayan hazır süzgeç aynı cevabı alır.
- [x] Sekmeye dönünce kaydırma yeri ve etkin hücre kalır.
- [x] Açık tabloda kişinin rolü değişince yalnız tablo değil menü de yenilenir.
- [x] İkinci sekmede başka kişi girince ilk sekmede eski kişinin adı ve menüsü altında yeni kişinin satırı görünmez (iki pencere yan yana dururken de).
- [x] Kendi süzgeci hesaplanan ya da toplanan alana bakan tablo, o hesap çalışmaya başlayana kadar uyarı taşır; "henüz kayıt yok" yazmakla yetinmez (`waits` bugün yalnız adımları arar).
- [x] Tabloya giriş gelmeden (6-3) kural tablosunun uyarısı "Girdikleriniz saklanır" demez.

**6-2**
- [x] Gizleme ve sıra başka kimsenin ekranını, tanım sürümünü ve yetkiyi değiştirmez; başka cihazda aynıdır; kapalı sütunun adı cevapta yoktur; bilinmeyen ve kapalı sütun yazarken aynı cevabı alır.
- [x] Yalıtım: uygulama rolü tabloyu doğrudan okuyamaz ve yazamaz; aynı projedeki başka kişinin düzeni işlevlerle de alınamaz; pasif üye reddedilir; sunulmayan görünüme yazılamaz.

**6-3 ile 6-6:** `docs/05` İş 6'daki ölçütler paylaşılır; her parça kendi tasarımında ayrıntılandırır.

### Bozma testleri

Her biri en az bir testi düşürmelidir.

1. `viewDefinition` gizli sütunu etiketiyle verir; altında sütun kalmayan üst başlık kalır; gizli alana dayanan hazır süzgecin adı çıkar.
2. Sunulmayan görünüm 403 alır (404 yerine); `menuOf` sorulmaz.
3. `view` yazılınca kalıcı süzgeç uygulanmaz; kapalı hazır süzgeç olmayandan başka cevap alır; hazır süzgeç sırasıyla anılır.
4. `closed` hücre boş çizilir; `hiddenSlots` boş sıra gibi görünür.
5. Süzgeç değeri adrese yazılır; geçmiş satırındaki kişi kimliği sorulmaz.
6. Adresteki kapalı sıralama için "size kapalı" iletisi çıkar.
7. Eski isteğin cevabı yeni süzgecin satırlarının üstüne yazılır; kaydırırken aynı anda iki liste isteği gider; istek kaydırmanın durmasını bekler; gidiş yönündeki sayfa istenmez.
8. Damgadan rol, taraf ya da sahiplik düşer: yetkisi azalan kişide bellekteki eski sayfalar kalır.
9. Etkin satır havuza girer (odak başka kayda geçer) ya da pencereden çıkınca silinir; kimlik yerine sırayla anahtarlanır.
10. Üst başlık ekran okuyucuya ayrı satır olarak verilir ya da alt başlığın adından düşer.
11. Üst başlık araya giren sütunun üstüne uzar.
12. Sütunlar sanal olmaktan çıkar (öğe sayısı sınırı); gelmemiş satırın hücreleri çizilir.
13. Alçak pencerede tablo altı satırdan kısa kalır; aşağı kaydırma tablonun sonunda sayfaya geçmez.
14. `later` sütunu ya da ona dayanan hazır süzgeç sunulur; saat simgesi düşer; `waits` uyarısı yalnız boş tabloda çıkar; kural tablosu kimliğiyle tanınır.
15. Kişisel düzen başka kişinin satırını okur; kapanan sütunun adını verir ya da yazarken reddeder; yeni eklenen sütunu gizler.
16. Sayı gelmeden tablo "kayıt yok" der; liste ile sayı çelişince sayıya uyulur.
17. Dar ekranda dondurulmuş bölüm birleşmez.
18. Tab, gezerken tabloda kalır (klavye kapanı).
19. 503 hata olarak gösterilir ya da beklemeden yinelenir; bırakılan istekler kişinin sınırını doldurur.
20. Süzgeçteki bağın adı geçmiş satırına yazılır; kaydırma yeri her karede yazılır.

### Süreler (karar 0009)

Derlenmiş web, gerçek sunucu, `large` veri, geliştirme makinesi; parantez içi işlemci dört kat yavaşken.

| Hareket | Sınır | Bilinen | Parça |
| --- | --- | --- | --- |
| Modülden tabloya: ilk satırlar ekranda | 1 sn (2) | ortanca 805 ms (830); "6-1c-1'in notları" | 6-1c-1 |
| Süzme, sıralama, arama: yeni satırlar | 1 sn | ortanca 119 ile 906 ms; "6-1c-2'nin notları" | 6-1c-2 |
| Sayı | 1 sn | ortanca 185 ile 243 ms | 6-1c-1 |
| Hücre seçme, grubu açma, "Sütuna git" | 0,2 sn | atlama 5 ms (24) | 6-1b |
| 3.000 piksel/sn kaydırma: karelerin yüzde 95'i | 17 ms (50) | 7 ile 15 ms (25 ile 49) | 6-1b |
| Aynısında satırsız görülen kare | %0 (%5) | %0 (%0) | 6-1b |
| Aynısında bekleyen satır, cevap 400 ms | %5 | %0 (denetçinin denemesi) | 6-1b |
| Sütun gizleme, sıra değiştirme | 0,2 sn | ortanca 12 ile 20 ms (45 ile 176); "6-2'nin notları" | 6-2 |

Kare süresi sürekli tümleştirmede sınanmaz (makineye bağlıdır); orada öğe sayısı ve istek sayısı sınanır.

### Deneme senaryoları

**6-1c-1** (proje sahibinin ilk göreceği):

1. "Deneme" projesinde "Weld log"a basın. Satırlar bir saniye dolmadan gelmeli, altta "5.000 kayıt" yazmalı.
2. Sağa kaydırın. İzometri, spool ve kaynak no yerinde kalmalı; "Kök", "Kapak", "RT" adları altındaki sütunlar bitene kadar görünmeli.
3. "Sütunlar"a basın, "rt" yazın, birinin adına basın: RT sütunları hemen gelmeli. RT adının yanındaki düğmeyle öteki RT sütunlarını açıp kapatın.
4. Aşağı kaydırın, sonra çubuğu tutup ortaya ve en alta çekin. Satırlar dolmalı, ekran donmamalı.
5. RT "Sonuç" başlığındaki saat simgesine basın: neden boş olduğu yazmalı.
6. "NDT" bölümünde "NDT kuralları"nı açın: üstünde kuralların henüz uygulanmadığı yazmalı.
7. Gizli pencerede "Taşeron A" kişisiyle girin: yalnız kendi satırları ve onların sayısı görünmeli.
8. Aynısını telefonda yapın, telefonu yan da çevirin: kaynak numarası solda, altında izometri ve spool; gerisi parmakla kaymalı.

**6-1c-2:** firma süzgecinden "Taşeron A"yı seçin, altta sayı değişmeli; "Kaynatılanlar"ı seçin; numarayla arayın; kaynak tarihine basıp sıralayın. Sayfayı yenileyin: hepsi durmalı. Adresi kopyalayıp gizli pencerede ikinci kişiyle açın: yazdığınız süzgeç orada görünmemeli.

**6-2:** "Sütunlar"dan PMI ve sertliği gizleyin, "Test paketi"ni öne alın, "sık satır"ı açın; başka tarayıcıda aynı düzen gelmeli; ikinci kişinin ekranı değişmemeli.

## Proje sahibinin cevapları

| Soru | Cevap |
| --- | --- |
| Ekranın taslağı, geniş ekran ve telefon | "Uygun" (23 Aralık 2026) |
| NDT toplama hesabı öne alınsın mı | Hayır, sırasında kalsın (Faz 2). Sütunlar durur, neden boş olduğu yazar |
| Telefonda tablo mu kart mı; satır yüksekliği | Ayrıca sorulmadı; onaylanan resimlerdeki hal: aynı tablo ve o yükseklik. "Sık satır" bizim eklediğimiz seçenektir |

Açık soru yoktur.

## Bilinen sınırlar

- 375.000'den çok kayıt (dar ekranda yaklaşık 267.000) tek listede sonuna kadar kaydırılamaz.
- Süzgeçler ve arama metni tarayıcının geçmiş satırında, dolayısıyla kendi oturum dosyasında durur; çıkışta oradan silinmez. Sonraki kişiye ekranda gösterilmez.
- Oturum düşüp yeniden girilince süzgeç gider: giriş yolu yalnız adresi taşır.
- Kopyalanan bağlantı süzgeci taşımaz; alan kişi süzülmemiş listeyi görür. "Bağlantıyı kopyala" eklenirse bunu söylemelidir. Bağlantıdaki sıralama alanın kimliğini, onu göremeyen kişiye de gösterir; gönderen seçmiştir.
- Metni fareyle seçip kopyalamak 6-5'e kadar yalnız çizili satırlarda çalışır.
- Geri alınan iş ataması açık tabloda bir sonraki okumaya kadar görünür.
- Araya satır girerken kaydıran kişi bir satırı atlayabilir; yenileyince düzelir (karar 0019, sayfalama).
- Tarayıcının kendi "sayfada bul"u (Ctrl+F) yalnız çizili satırları bulur; ekran bunu arama kutusunun açıklamasında söyler.
- Yavaş makinede çok hızlı kaydırırken satırlar geç dolar; boş çizgiler görünür, ekran donmaz.
- Prototip yalnız Chrome'da ve fareyle ölçüldü. Firefox, Safari, gerçek telefon ve ekran okuyucu 6-1b'de denenir.
- Tablonun kendi süzgeci ve hazır süzgeçler kaydın iki alanını karşılaştıramaz (`this.x`), bağlı kayıtları tek tek soramaz (`each`, `shares`), başka kayıtlara bakamaz (`related`) ve saat dilimi yazılmamış bir anla karşılaştıramaz; bunların listede SQL karşılığı yoktur. Yerleri numaralı olmayan bağın bir yerini (`welds[5]`) ve 4'ten çok bağdan geçen yolu da soramaz. Doğrulayıcı böyle süzgeci reddeder (`tools/list_conditions.py`). Eskiden kurulmuş bir tanımda kalmışsa o tablo menüden, hazır süzgeç listeden düşer ve günlüğe yazılır (`unreadable_filter`); SQL karşılığı yazılınca ret kalkar. Hazır paketlerde böyle süzgeç yoktur.
- Yazdırma tablodan yapılmaz; Excel ve resmî şablon çıktısı onun yeridir.
- **Yalnız kuralın doldurduğu listelerde uyarı yoktur:** "Ceza kaynakları", "İlk üretim RT'leri" ve ceza atamaları, kurallar çalışana kadar (Faz 2) elle doldurulmadıkça boştur ve boşlukları "ceza yok" diye okunabilir. Kaydı bir kuralın açacağı tanımdan bugünkü ölçütle anlaşılmıyor: `waits`, kuralın **okuduğu** tabloyu tanır, doldurduğunu değil.

## Bu karar onaylanınca güncellenecekler

`docs/05` (İş 6'nın parçaları, 6b'den kişisel düzenin çıkması, İş 8'de dışa aktarmanın yeri, dizin ölçütü), `docs/04` (`view_preference`), `docs/07` (bulgu 13, dar ekran, durum satırı), karar 0019 §1 (`view`, `saved`, `stamp`, `unknown_filter`; `options` içinde `ids`; bırakılmayan liste isteği), karar 0022 (ilk tablonun 1.4.0'ı beklemesi; `saved_filters` öğesine `id`), `docs/03` (hazır süzgecin kimliği), `docs/bekleme-listesi.md` (kişinin kendi süzgecini kaydetmesi, listede olmayan sütunu başlığından süzmek, çok alanla sıralama, "Aslını göster"), `docs/sozluk.md`, `docs/acik-kararlar.md`.

## 6-1a'nın notları (23 Aralık 2026)

Kod: `libs/engine/src/access/view-compile.ts` (tanım sürümü başına bir kez, `compileAccess` içinde), `view-definition.ts` (kişiye göre), `column-names.ts`, `readiness.ts`; sunucuda `apps/api/src/projects/access/view-stamp.ts` (damgayı üreten tek işlev; liste ve sayı rotaları da onu çağırır), `gate.ts` içindeki `view` türü ve `projects/views/routes.ts`; web istemcisi `apps/web/src/api/views-client.ts`.

- **Damga bir küçük sorgu ister.** Kapsam tarafın türünü okumuyor; kapı onu `party` tablosundan ayrıca okur (tarafı olmayan kişide sorgu yoktur). `app_project_access` işlevi türü de döndürürse bu sorgu kalkar; o bir göç ister.
- **Görünümün işleyicisi bağlantı almaz.** Kapı görünümü, okuma iznini ve damgayı hazır verir. `view` rotası yalnız okur, projeyi kilitlemez.
- **Grup alanlarının sırası.** Tanım veri tabanında anahtar sırasını tutmaz (karar 0012 §11). Bu yüzden önce `summary` alanları yazıldıkları sırayla, sonra ötekiler kimlik sırasıyla gelir: "Talep", "Rapor", "Tarih" gibi bir iş sırası bugünkü tanımda yazılamıyor.
- **Motorun eklediği alanların adı** ("şu anki hali", "Kaydı açan") tanımda yoktur; sözcükleri motordadır ve "Roller" sayfasıyla aynıdır.
- Durum sütununun tipi `state`tir ve listesi yoktur; değerleri Faz 2'de adımlarla gelir. Tipi tanımda yazmayan hesaplanan alanın tipi `computed`tır.
- Koşulunda birden çok neden varsa `waits` için `steps` önce gelir.
- **`ANSWER_FORM`** (`view-definition.ts`), aynı tanım ve aynı yetki eskisinden başka bir cevap verince bir artırılır: cevaba yeni alan, kimin neyi gördüğüne yeni kural. `RUNS` damgaya kendiliğinden girer. Açık duran sekme böylece program değişince yeniden sorar.
- **Çözülemeyen parça** (sütun, süzgeç, sıralama, koşulu okunamayan hazır süzgeç) kişiye söylenmez; `compileAccess().problems` listesine `view_part_unresolved` olarak girer ve menününkiler gibi tanım sürümü başına bir kez `error` günlüğüne düşer. Doğrulayıcı bugün böyle tanımı reddediyor, ama kurulu proje eski tanımla kalır.
- **Sıralanamayan ve süzülemeyen tipler** `UNSORTED` ve `UNFILTERED` listelerindedir; liste rotası (5-3b) aynı listeyi kullanır.
- **Süre** (başka işler de koşan geliştirme makinesi, geçici veri tabanı, 200 istek): Weld log'un tanımı ortanca 28 ms, yüzde 95'i 51 ms; sunucu yeni açılmışken ilk istek 62 ile 94 ms. Cevap 25 bin harf, sıkıştırılınca 3,4 bin. Hesabın kendisi 1 ile 2 ms'dir. Tanım sürümü başına derleme, tablolar için 5 ms uzadı (toplam yaklaşık 30 ms).

## Denetimden sonra değişenler

| Bulgu | Nerede | Değişen |
| --- | --- | --- |
| Y1 | §3 "Satırların gelişi" | Kaydırmanın durması beklenmez; gidiş yönündeki sayfa da istenir |
| Y2 | §1, 3. kural; §5 | Etkin satır havuzun dışında, kayıt kimliğiyle; havuz boyu hesaplanır |
| O1 | §3 "Yetki ya da tanım değişirse" | Tanım sürümü yerine görüş damgası |
| O2 | §3 "Görünümün kendi süzgeci" | Hazır süzgecin kimliği; eski tanımda içerikten üretilir |
| O3 | §2 "Fare ve dokunmatik" | Alçak pencerede en az altı satır |
| O4 | §4 "Henüz çalışmayan parçalar" | Çalışmayan alana bakan süzgeç sunulmaz; uyarı satır varken de durur. Kural tabloları da eklendi |
| O5 | §3 "Kaç istek" | İki sekme, 503, bırakılmayan istek |
| O6 | §2 "Kişisel düzen" | İki dar işlev, sessiz kabul, yalnız sunulan görünüm |
| O7 | "Parçalar" | 1.4.0 beklenmez; 6-1c ikiye bölündü; başlıktan süzme, "Aslını göster" ve sınır iletisi ertelendi |
| D1 ile D5 | §3 "Adreste ne durur", "Bilinen sınırlar" | Yazıldı |
| D6, D8 | §1 | Piksel sınırı; yavaş işlemcide yana kaydırma satırı |
| D7 | §2, §3 | "Aslı: W04", "Okunma: 12.41" |

Katılmadığımız bulgu yoktur. O2'ye bir ek yapıldı: kurulu projeler eski tanımla kaldığı için yalnız şemaya `id` eklemek yetmezdi.

**6-1a'nın kod denetimi** (23 Aralık 2026; yüksek bulgu yok):

| Bulgu | Değişen |
| --- | --- |
| T1 | Üç bozmaya test: hazır süzgecin bütün yolları, `this.` değeri, bağın ötesinde kaynağı bilinmeyen kişi |
| O1 | Damgaya `RUNS` ve `ANSWER_FORM` girdi |
| D1 | `lists` görünen sütunların sırasıyla gelir; "kapalı alan" ile "hiç olmayan alan" cevabı rastgele tanımlarla harfi harfine karşılaştırılır (`libs/engine/tests/view-random.test.ts`) |
| D2 | Çözülemeyen parçalar günlüğe düşer |
| D3, D4 | "Bilinen sınırlar" ve 6-1c-1 ölçütü |

## 6-1b'nin notları

`node bench/grid/run.ts` derlenmiş deneme sayfasını bu bilgisayarın Chrome'unda açar: önce sınar (odak, araya kayıt girmesi, son satır, "Sütuna git", ekran okuyucu ağacı, dört dar ya da alçak pencere, 450 ile 844 piksel arasında tablonun durum satırına binmemesi), sonra ölçer. Koşul: 100.000 satır, 93 sütun, 1440×900, cevap 400 ms. Makine o gün başka işlerle de doluydu; aralık varsa en iyi ve en kötü koşudur.

| Ölçü | Olağan | İşlemci dört kat yavaş |
| --- | --- | --- |
| Aşağı 1.600 ve 3.000 piksel/sn, 25'er sn: bekleyen / çizilmemiş satır | %0 / %0 | %0 / %0 |
| 3.000'de karelerin yüzde 95'i (sınır 17 ve 50 ms) | 8 ile 15 ms | 37 ile 56 ms; makine çok doluyken 90 |
| Aşağı 6.000 piksel/sn, 10 sn: bekleyen / çizilmemiş satır | %0 / %0 | %0 / %9 (dolu makinede %49) |
| Aşağı 12.000 piksel/sn, 5 sn: aynı | %72 ile 77 / %0 | %69 ile 86 / %5 ile 24 |
| Yana 2.000 ve 5.000 piksel/sn: boşluk görülen kare | %0 | %0 ile 15 (dolu makinede %31) |
| Ortaya atlama, 500.000 piksel: çizilene kadar | 7 ile 11 ms | 20 ile 27 ms |
| Sayfa açılışından ilk satırlara (cevap beklemeden) | 219 ile 270 ms | ölçülmedi |

Ortaya atlamada yalnız o yerin ve sonrakinin sayfası istenir. Yavaş işlemcideki süre sınıra yakındır; 6-1c-1 gerçek satırla yeniden ölçer.

Sayfa açılışı bütün programın yüklenmesidir; prototipin 28 ms'si yalnız tablonun çizimiydi, ikisi karşılaştırılmaz.

**Havuz ölçümü.** Aynı kod havuzlu ve havuzsuz (85 sütunla), sırayla ikişer koşu; aşağı 3.000 piksel/sn'de karelerin yüzde 95'i: 8,2 ve 8,3 ms (havuzlu), 8,2 ve 8,2 ms (havuzsuz); işlemci dört kat yavaşken 38,3 ve 31,4 ms (havuzlu), 31,7 ve 31,3 ms (havuzsuz). Kazanç yok.

**Tasarımdan ayrıldığı yerler:**

- Havuz kaldırıldı (§1, 3. kural bunu öngörüyordu).
- Tablodaki her yazı ortalıdır: sütun ve grup adları, hücreler, sayılar da (proje sahibi, 23 Aralık 2026). Grubun adı sütunlarının ortasındadır; sütunların bir bölümü ekran dışına çıkınca görünen yerde kalır. Birim hücrede yazar ("34 mm"), resimdeki gibi.
- 12 harfe kadar olan başlık bölünmez, uzunu iki satıra sarar.
- Tip başına ayrı hücre bileşeni yoktur: değeri okuyan işlev (`cell-value.ts`) tiplere, çizen bileşen hallere (boş, kapalı, etiket, metin) göre ayrılır. Düzenleyiciler 6-3'te yanına gelir.
- Kayıt okunmadan önce beyaz sayfa değil boş satır çizgileri durur.
- Bir bakışta en çok 12 liste isteği gider: sunucu aynı kaydı sürekli iki sayfada verirse ekran durmadan istemez; kalan satırlar kişi kaydırınca yeniden istenir.
- Onaylı resimdeki tamir satırları, "3 hata" bağlantısı, arama, süzgeçler ve "Sütunlar" düğmesi kendi parçalarındadır (6c, 6-1c-2, 6-2).

**Tarafsız denetimin bulguları kapatıldı** (4 orta, 8 düşük; davranışı değiştiren her düzeltmenin sınaması düzeltmesiz düşer, sekizincisi `Grid.tsx` dosyasının bölünmesidir):

- Kapalı bağın arkasındaki değer her tipte, yolun hangi adımında olursa olsun "Kapalı" yazar. Biçimi tanınmayan değer boş görünmez, "Burada gösterilemiyor" yazar; tablo alanı satır sayısını yazar.
- "Satırlar okunamadı" yalnız görünen yerde eksik varsa tablonun üstünde, kendi zemininde durur; yoksa durum satırında söylenir.
- `refresh` öncesinde yola çıkan sayfanın ve sayının cevabı yazılmaz; `source` hata fırlatırsa okunamadı sayılır. Sonun ötesinde boş sayfa gelince geriye sayfa sayfa gidilmez, sayı yeniden istenir.
- Home ve Ctrl+Home tabloyu sola da kaydırır; kaydı silinen hücreden ok tuşu onun yerinden sürer; sütunlar birleşince odak kalır.

**Bilinen:** saniyede 12.000 pikselin (300 satır) sürdüğü kaydırmada satırlar yetişmez, yerlerinde boş çizgiler görünür ve kaydırma durunca dolar: 100'er satırlık sayfa 400 ms'de bir gelince saniyede en çok 250 satır okunur. Beklenen olağan kaydırma bunun dörtte birinin altındadır.

## 6-1c-1'in notları (23 Aralık 2026)

Kod: ekranda `apps/web/src/modules/` (`TableScreen.tsx`, `use-table.ts` tanımı okur ve damga değişince baştan başlar, `table-source.ts` satır ve sayıyı ister, `patience.ts` 503'ü bekler); sunucuda rota 1 ve 2'nin `view` alanı ve iki cevabın `stamp` değeri; motorda tablonun kendi süzgeci `CompiledRecords.views` (sürüm başına bir kez derlenir), `list-records.ts` onu kişinin süzgeciyle "ve" yapar.

- **Damga farklı gelince** tablo o anda ekrandan kalkar ve tanımdan başlar; açık gruplar ve kaydırma yeri de gider. Yeniden okunan tanımla ilk satırlar da uymazsa hata yazar, sonsuza kadar sormaz. `unknown_field`, `not_sortable`, `not_found` ve `forbidden` da bu yola girer.
- **`view` başka türün, olmayan, menüde sunulmayan ya da adım olaylarının tablosuysa** cevap aynıdır: 404. `saved` 6-1c-2'dedir.
- **Tablonun koşulundaki `today`** projenin saat dilimindeki gündür; ayar atıfları sabit değere çevrilir. Liste türü ayar (`text_list`) öğelerinin her biri yerine geçer; içi boş liste `in` ile "hiçbiri" demektir (6-1c-2; `evaluate` ile aynı), öteki karşılaştırmalarda "değer yok" sayılır.
- **Kaydırırken kayıt silinirse** (boş gelen sayfa ya da beklenenden erken biten liste bunu gösterir) ekranda duran sayfa yeniden okunur, ötekiler ve listenin sonundan ötesi atılır: sayı ile satırlar çelişmez.
- **Proje artık ekranı olan ilk bölümle açılır** (karar 0017 §2): hazır paketlerde "Weld log". Paketi yeni kuran kişi yine ayarlara gelir.
- **"Sütuna git" listesinde** sütun üst başlığıyla yazar ("RT (Radiography), Result"): aynı ad birçok grupta vardır ve listenin grup başlığı kaydırınca görünmez olur.
- **Uyarı kutusu sarı değildir:** sarı zemin yalnız etiketlere ve küçük işaretlere ayrılmıştır (`styles.test.ts` korur); rengi saat simgesi taşır.
- **Sıkıştırma** yalnız liste rotasındadır (`app.ts`).
- **Tarayıcı testinin satırlarını** tabloların sahibi yazar (`e2e/src/records.ts`), çünkü kayıt açan rota (5-4a) bu dalda yoktur. Rota gelince `requests.ts` içine taşınır. Örnek veri betiği 5-4a ile gelir.

Ölçüm: derlenmiş web ve sunucu, bu bilgisayarın Chrome'u, 1440×900; menüde "Weld log"a basmaktan ilk satırların çizilmesine kadar, dokuzar kez, ms. 86 sütun, uydurma satırlar. Makine başka işlerle de doluydu.

| | Satır, ortanca (en az ile en çok) | Sayı, ortanca | İşlemci dört kat yavaş: satır |
| --- | --- | --- | --- |
| 5.000 kaynak, hepsini gören | 191 ve 235 (iki koşu; 142 ile 309) | 74 | ölçülmedi |
| 100.000 kaynak, hepsini gören | 805 (599 ile 1.113) | 185 | 830 (785 ile 997) |
| 100.000 kaynak, 20.000'ini gören taşeron | 417 (361 ile 528) | 243 | 802 (665 ile 929) |

100 satırlık cevap sıkıştırılmış 13 KB'tır (uydurma satırların çoğu birbirine benzer; gerçekte daha büyük olur). 100.000 kayıtta dokuz açılışın biri 1 saniyeyi geçti; sakin makinede yeniden ölçülmelidir.

Açık kalan: NVDA ile dinleme ve Firefox denemesi. İkisi de bu makinede kurulu değildir.

## 6-1c-2'nin notları (24 Aralık 2026)

Kod: kutular `apps/web/src/grid/filters/` (sorunun kendisi ve sunucuya giden biçimi `query.ts`); saklanan yer `apps/web/src/modules/kept-query.ts` ve `use-kept-query.ts`; istek sırası `modules/request-lane.ts`; kaydırma yeri `grid/use-kept-place.ts`; geçmiş satırına yazan tek işlev `routing.ts` içindeki `keepInEntry`. Sunucuda hazır süzgeç (`saved`) ve seçenekler (karar 0019 §1, rota 4'ün yalnız `for: "filter"` yarısı): `libs/engine/src/records/read/field-options.ts`.

- **Görünümün cevabı `person` taşır:** cevabın kimin yetkisiyle verildiği. Sayfadaki kişiden başkaysa satır istenmez; önce oturumun kimde olduğu sorulur (`confirmPerson`) ve sayfa o kişiyle baştan kurulur. Yan yana iki pencerede sekmeye dönme olayı olmadığı için damga tek başına yetmezdi: tablo yeni kişinin satırlarını eski adın altında yeniden okurdu. Kim olduğu öğrenilemezse hata yazar.
- **Damga değişince** menü de yenilenir (`onRights`). Süzgeç ve kaydırma yeri geçmiş satırında olduğu için tablo yeniden kurulunca durur; kapananlar düşer.
- **Seçenekler:** bağda kişinin bağ olarak gördüğü kayıtlar, firmada ve kişide adların söylendiği çevre (`circleOf`): dar rolde yalnız kendi firması. Görülmeyen, silinen ve hiç olmayan kimlik aynı cevabı alır: listede yoktur. Etkin olmayan üye listede çıkmaz, süzgeçte kimliği duruyorsa adı söylenir. Bağda eski numarayla aranmaz.
- **Sayı ile seçenek kutusu** aynı sırayı paylaşır; arka arkaya yazılan aramaların yalnız sonuncusu istenir.
- **"Okunma" saati** satırların **istendiği** andır, cevabın geldiği an değil: ekrandaki hiçbir satır ondan eski değildir. Yenileme başarısız olursa satırlar, sayı ve saat kalır, "Satırlar yenilenemedi" yazar.
- **Süzme kutusu tipten gelir:** kutusu olmayan tipte (dosya, konum) yalnız "Dolu olanlar" ve "Boş olanlar" sorulur.

Kararın sustuğu yerde seçilenler:

- Sığmayan süzgecin adına basınca kutusu araç çubuğunda açılır; boş bırakılırsa "Diğer süzgeçler"e döner.
- Yer daralınca araç çubuğu önce sıkışır: arama kutusu daralır, süzgecin seçili değeri üç noktayla kesilir, "Süzgeçleri temizle" yerine "Temizle" yazar. **Hiçbir düğmenin adı kesilmez** (hangi düğmenin ne zaman simge olduğu: karar 0023, "Çubuğun sonundaki düğme"). Sıkışmış hali de sığmazsa ya da tek satırda hiç süzgeç duramayacaksa süzgeçler ikinci satıra geçer; arama kutusu ve sağdaki düğmeler ilk satırda kalır. Tek "Sütunlar" ve "Excel'den yapıştır" düğmeleriyle (24 Aralık 2026) 1280 ve 1440 pikselde tek, 701 ile 1024 arasında iki satırdır; süzgeç boşken de, uzun adlı tek firma seçiliyken de. Dolu süzgeç hep dışarıda kaldığı için dar pencerede süzgeçler bir satıra daha taşabilir; 1280 pikselde üç dolu süzgeç ikinci satıra geçer.
- Süzgeçler 700 pikselin altında tek düğmeye girer.
- **Yarım tarih** (yılı yazılmakta olan ya da bir bölümü silinen) süzgeç uygulamaz, eldeki süzgeci de düşürmez ve kutudan silinmez; kutudan çıkılınca "Tarihi tam yazın" der. Kutu bütünüyle boşaltılınca süzgeç kalkar. Chrome tarih kutusuna metin yapıştırmaz; yapıştırılanı `readDay` okur.
- Numarada `1.000` gibi iki türlü okunan sayının iletisi hücre yazımındakiyle aynı sözdür (test karşılaştırır); hücre yazımının dosyası ilk sayfayla yüklenmesin diye içeri alınmaz.
- "Temizle" ve "Süzgeçleri temizle" kutuda yazılmakta ya da hatalı duran metni de siler.
- Sıralama başlıkta Enter ile de değişir (boşluk tuşu grubu açar). Birleşik dondurulmuş sütun son parçasına göre sıralanır.
- "Süzgeçleri temizle" sıralamaya dokunmaz.

Ölçüm: derlenmiş web ve sunucu, bu bilgisayarın Chrome'u, 1440×900, 100.000 uydurma kaynak, 5 firma; basmaktan (yazmaktan) yeni satırların çizilmesine kadar, beşer kez, ms, ortanca (en az ile en çok). İşlemci yükü başlarken yüzde 10'du. Sayı her birinde satırlardan en çok 10 ms önce geldi. Aramada 300 ms'lik bekleme süreye dahildir.

| | Hepsini gören | 20.000 kaynağı gören taşeron |
| --- | --- | --- |
| Firma süzgeci | 690 (658 ile 754) | 348 (327 ile 417) |
| Firma ve hazır süzgeç | 824 (808 ile 849) | 377 (363 ile 429) |
| Bunların üstüne "Diameter" sıralaması | 589 (566 ile 636) | 283 (265 ile 357) |
| Bunların üstüne arama, "W03" | 906 (889 ile 946) | 566 (554 ile 628) |
| Hepsini temizleme (sıralama kalır) | 119 (110 ile 132) | 173 (159 ile 233) |
| Süzgeçsiz arama, "ISO-0500" | 392 (388 ile 412) | 436 (421 ile 477) |

Başlıktan sıralama, ardına tablonun sırası eklendikten sonra (aynı düzen, 24 Aralık 2026; işlemci yükü ölçümden sonra yüzde 16'ydı, bilgisayarda başka işler de sürüyordu):

| | Hepsini gören | 20.000 kaynağı gören taşeron |
| --- | --- | --- |
| Firma | 516 (504 ile 556) | 297 (267 ile 803) |
| Area | 635 (622 ile 711) | 331 (315 ile 992) |
| Line | 608 (579 ile 757) | 569 (530 ile 1.228) |
| Weld type | 675 (658 ile 920) | 495 (424 ile 856) |
| Diameter | 563 (527 ile 720) | 348 (308 ile 852) |

**Bilinen istisna:** iki izinli kişi (karar 0019 §8'deki NDT ve muayene). Yalnız veri tabanında, yüklü makinede (yüzde 42): tek alanla 755 ile 1.020 ms, tablonun kendi sırasıyla 993 ms, ikisi birlikte 1.391 ile 1.534 ms. Sakin makinede ölçülmedi (`node bench/records/run.ts --lists`).

Ortancaların hiçbiri 1 saniyeyi geçmedi: süzgeç dizinleri gerekmedi ("Parçalar"). İşlemci dört kat yavaşken ve yüklü makinede ölçülmedi.

## 6-2'nin notları (24 Aralık 2026)

Kod: göç `0029_view_preference.sql`; sunucuda `apps/api/src/projects/views/` (`arrangement.ts` biçimi ve okurken süzmeyi, `arrangement-sql.ts` iki işlevi tutar); ekranda `apps/web/src/grid/columns/` (hesap `arrangement.ts`, panel `ColumnsPanel.tsx`) ve kaydetme sırası `modules/arrangement-keeper.ts`. Kodda kişisel düzenin adı `arrangement`'tır: `layout` tablonun piksel hesabıdır.

- **Okuma ayrı istek değildir:** `GET .../views/:viewId` cevabı `arrangement` taşır, tablo ilk çizimde kişinin düzenindedir. Yazma `POST .../views/:viewId/arrangement`: `{ person, arrangement: { hidden, order, open, dense } }`.
- **`person`** sayfanın kimin için açıldığını söyler; oturumdaki kişi değilse 409 `person_changed`. Yoksa yan sekmede giriş yapan kişinin düzeninin üstüne yazılırdı.
- **Rota türü `view` artık yazabilir**, ama işleyicisi işlem almaz; yazabildiği tek şey kişinin o tablodaki düzenidir (`ViewWork.own`). Kapı `menuOf`'u okurken de yazarken de aynı yerde sorar. Proje kilidi, sıra ve yer istemez; bir kişinin aynı anda en çok üç kaydı yürür.
- **Kaydetme** ekranı bekletmez: aynı anda bir istek gider, bu sırada yapılan değişikliklerin yalnız sonuncusu gönderilir. Kaydedilemezse ekran olduğu gibi kalır, tablonun üstünde (telefonda panelin içinde) söylenir ve "Yeniden dene" çıkar.
- **Yeni sınıf:** `INSTALL_TABLE_CLASSES` içinde `personal`: proje verisi değildir, kurulumun geri alınmasını durdurmaz ve sorgulanmaz.
- **Yeni sütun** (tanımdaki solundakinin yanı) ve **sıra** blok blok hesaplanır (`arrangedBlocks`): saklı sıra ne derse desin grup bölünmez. Sıra tanımınkine dönerse saklanmaz; tanımın sonraki sıra değişikliği böylece görülür.

Kararın sustuğu yerde seçilenler:

- **Sütun genişliği bu parçada yoktur.** §2 onu kişisel düzende sayar, 6-2'nin ölçütü ve senaryosu anmaz. `data` içine `widths` eklemek göç istemez.
- "n sütun gizli", yanındaki sütun sayısıyla toplanabilen sayıdır: kapalı duran grubun zaten görünmeyen alanlarını saymaz.
- "Sütuna git" gizli sütunu listelemez (tek düğmede listelenir ama ona gidilmez, aşağıda).
- Arşivlenmiş projede de kaydedilir: projenin hiçbir şeyi değişmez.
- "Sık satır" iki satırlı (dar) tabloda da sunulmaz; seçim saklı kalır, geniş ekranda geçerlidir.
- Dondurulmuş sütunu olmayan tabloda son görünen sütun gizlenmez.
- Sürükleyerek taşıma yoktur. Panelde yukarı ve aşağı oklar aynı düğmenin sonraki satırdakine götürür.

**Tek düğme** (proje sahibinin 24 Aralık 2026 kararı): "Sütuna git" ile "Sütunlar" tek düğmede, "Sütunlar"da birleşti. "Excel'den yapıştır" gelince 1440 piksellik pencerede Area ve Weld date "Diğer süzgeçler"in altına inmişti; şimdi üçü de satırda ve adları kesilmeden durur.

- **Kutu gösterir ve gizler, ad götürür.** İkisi ayrı basıştır ve pencerenin üstünde cümleyle yazar. Ada basınca pencere kapanır, etkin hücre o sütuna geçer. Grubun adı, grubun gizli olmayan ilk sütununa götürür; kapalı grup eskisi gibi açılır.
- **Gizli sütuna gidilmez:** adı düz yazıdır, yanında "gizli" yazar; önce kutusu işaretlenir. Aramada bulunanların hepsi gizliyse pencere bunu söyler.
- **Arama** sütunları tek tek, üst başlığıyla listeler. Enter ilk gizli olmayana gider (satırında yazar); aşağı ok adlara iner, ilk addan yukarı ok aramaya döner. Aranırken taşıma okları yoktur: sütunun yanından geçeceği komşuları listede görünmez.
- Ctrl+G pencereyi açar, imleç aramadadır. Telefonda düğmeyle açılınca imleç aramaya konmaz, klavye listenin yarısını kapatırdı.
- Yer için: çubuğun sağındaki düğmelerin iç boşluğu süzgeçlerinki kadar oldu (20 yerine 12), arama kutusu 228 yerine 216 piksel.

Bilinen: aynı kişinin iki sekmesi düzeni birbirinden haberdar olmadan yazar, son yazan kazanır; öteki sekme yenilenince görür. Sıralamanın bakılan sütunu gizlenirse sıralama sürer; başlığı görünmediği için tablonun altında "Gizli sütuna göre sıralı: Diameter" yazar.

Ölçüm: derlenmiş web, bu bilgisayarın Chrome'u, 1440×900, 86 sütunlu weld log, 230 uydurma satır; basmaktan sonraki kareye kadar, dokuzar kez, ms, ortanca (en çok). Satır sayısı süreyi etkilemez: yalnız görünen satırlar çizilir ve sunucu beklenmez.

| | Olağan | İşlemci dört kat yavaş |
| --- | --- | --- |
| Sütun gizleme | 17 (18) | 144 (224) |
| Sıra değiştirme | 15 (17) | 83 (135) |
| "Sık satır" | 20 (23) | 90 (98); bir başka koşuda 176 (245) |
