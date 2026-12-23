# 0021: Kayıt tablosu

Durum: **taslak, tasarım denetimi bekliyor** (23 Aralık 2026). İş 6 (`docs/05`). Kod yok. Denetçi önce §4 (yetki), §3 (adres ve bellek) ve §2 (kişisel düzen) ile başlamalıdır.

## Bağlam

Programda bugün tek bir kayıt satırı bile görünmüyor: menüdeki her modül "Bu ekran hazırlanıyor" der. Bu karar kayıt tablosunu tarif eder. Weld log ilk örnektir, ama tablo tanımdan çizilir: hazır paketlerdeki otuz kayıt tablosunun hepsi aynı bileşenle açılır (karar 0017 §7) ve kodda hiçbirinin adı geçmez (kural 1).

Okuma yolu karar 0019'dadır (rota 1, 2, 4) ve burada yinelenmez. Bu karar onun İş 6'ya bıraktıklarını kapatır: `viewDefinition`, görünümün kendi süzgeci, kaydırırken istek sırası, ekran.

**Proje sahibinin görüntü kararları (23 Aralık 2026):**

- Kaynakçılar iki katlı başlıkta: "Kök" ve "Kapak" altında ikişer sütun (70. karar).
- Gözle muayene ve bütün NDT yöntemleri ayrıntılı sütunlarla görünür. "Sayfaya sığmak zorunda değil, kaydırma rahat olduğu sürece problem değil."
- Tabloda toplam tamir boyu yazar; hataların dökümü satırın altında açılır. Reddedilen kaynağa tamir, kesme ya da yeniden kaynak satırını yetkili kişi açar. Alanları, hakkı ve numarası karar 0022'dedir (taslak); bu tasarım yerini bırakır (§2, "Tamir, kesme ve yeniden kaynak satırları").
- Tamir (R), kesme (C) ve yeniden kaynak (RW) satırı aslının **hemen altında** durur.
- NDT "Oran" sütunu kaynağın değil, ait olduğu **grubun** oranıdır: yüzde 10, yüz kaynağın onu demektir. Tablo onu "bu kaynak yüzde 10 çekilecek" diye okutmamalıdır. Sütunun adı ve gösterimi karar 0022'de kesinleşir; tablo adı tanımdan okur ve kendisi bir şey eklemez.

**Sayılarla paket.** `piping` 1.3.0 taslağından sayıldı; son iki satır karar 0022'nin (1.4.0) sütun listesinden hesaplandı ve o karar kesinleşince değişebilir:

| Tablo | Sütun | Faz 1'de boş kalan |
| --- | --- | --- |
| Weld log, 1.3.0 (`summary` ile / bütün alanlar) | 53 / 86 | 41 |
| NDT listesi | 53 | 40 |
| Test paketleri | 29 | 21 |
| Öteki 27 tablo | en çok 16 | en çok 5 |
| **Weld log, 1.4.0** (dokuz yöntem, VT üçlüsü, satır türü ve hali) | **yaklaşık 94** | **yaklaşık 43** |

Son sütun önemlidir. NDT yöntemlerinin talep, rapor, tarih, sonuç ve tamir boyu sütunları raporlardan **toplanan** değerdir ve onları Faz 2 hesaplar (karar 0019 §2). Proje sahibinin ayrıntılı görmek istediği sütunların neredeyse hepsi, tablo ilk açıldığında boş olacaktır. Ne yapılacağı "Açık sorular" 1'dedir.

## Karar

### 1. Bileşen: kendi ince tablomuz, yeni bağımlılık yok

`apps/web/src/grid/` altında yazılır. Sanallaştırma sabit satır yüksekliği ve bilinen sütun genişliğiyle bölme işlemidir; prototipte 60 satır tuttu.

**Neden hazır kitaplık değil.** Sürüm ve lisanslar 23 Aralık 2026'da npm kaydından okundu:

| Aday | Lisans | Neden seçilmedi |
| --- | --- | --- |
| TanStack Virtual 3.15 | MIT, bakımlı | En yakın aday; denendi. Olağan makinede ölçülen farkı yok (aşağıda). Verdiği şey bizde 60 satır; dondurma, iki katlı başlık, klavye ve erişilebilirlik yine bize kalıyor. Satır yükseklikleri içerikten ölçülür hale gelirse yeniden bakılır |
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

Okunuşu: olağan makinede kaydırma akıcıdır; yavaş makinede çok hızlı aşağı çekişte satırlar geç yetişir, ekran donmaz. TanStack ile fark kitaplığın kusuru değil, çoğu aşağıdaki 2 ve 3. kuralın ona uygulanmamış olmasındandır; seçimin gerekçesi hız değil, yukarıdaki tablodur.

Çıkan kurallar:

1. **Sütunlar da sanaldır.** Yalnız satırları sanal yapmak yavaş makinede açılışı 2,4 saniyeye çıkarıyor.
2. **Gelmemiş satır tek öğedir**, hücreleri çizilmez. Yavaş işlemcide ortaya atlama 32 ile 42 yerine 13 ile 24 ms.
3. **Satır öğeleri yeniden kullanılır** (anahtar `satır % havuz`); her kaydırmada öğe silinip kurulmaz.
4. **Pencere adımlı kayar:** görünen satırlardan 8 fazlası, sütunlarda iki yanda 300 piksel fazlası çizilir; sütun penceresi dörderli adımlarla değişir ki her birkaç pikselde bütün satırlar yeniden çizilmesin.
5. Yetişilemeyen yerde beyaz boşluk değil **boş satır çizgileri** görünür: gövdenin zemini 40 piksellik çizgilerdir (CSS). Prototipte yoktu, 6-1b ekler ve ekran görüntüsüyle sınar.
6. **Dondurma satır içinde `position: sticky` iledir.** Dondurulan bölümü ayrı bir gövdede tutmak da denendi: olağan hızda farkı yok, yavaş işlemcide 12.000 piksel/sn'de daha akıcı (satırsız görülen kare yüzde 52 ile 83 yerine 21 ile 34). Seçilmedi, çünkü bir satırın hücreleri iki ayrı yere bölünür ve ekran okuyucu "satır"ı kaybeder.

Yükseklik sınırı: Firefox yaklaşık 17,8 milyon pikselden yüksek öğeyi çizemez (bilinen sınır; burada denenmedi, 6-1b dener). 40 piksellik satırla 400.000 kayıt sığar. Daha fazlasında tablo ilk 375.000 kaydı gösterir ve durum satırı "Süzgeçle daraltın" der. Hedef ölçek 100.000'dir.

**Kod düzeni** (her dosya 400 satırın altında):

| Yer | İçerik |
| --- | --- |
| `grid/layout.ts` | Saf: pencere, sütun yerleri, üst başlık parçaları, açılan bölümlerin yüksekliği |
| `grid/rows.ts` | Sayfa belleği, istek sırası, tazeleme |
| `grid/keys.ts` | Saf: tuş ve etkin hücreden yeni etkin hücre |
| `grid/Grid.tsx`, `Head.tsx`, `Row.tsx`, `cells/` | Çizim; tip başına bir hücre bileşeni |
| `grid/filters/` | Süzgeç kutuları |
| `modules/GridView.tsx` | Görünümün sayfası: araç çubuğu, tablo, durum satırı |

`grid/` hiçbir kayıt türü, alan ya da paket bilmez; yalnız `viewDefinition` cevabını okur.

### 2. Yana kaydırma, başlık, sütunlar

**Dondurulmuş sütunlar.** Tanımın `frozen` listesi solda sabittir; sağ kenarında koyu çizgi durur. Kişi bunları gizleyemez ve çözemez: satırın hangi kayda ait olduğu her zaman görünür (karar 0003).

**İki katlı başlık.** Üst başlık alan grubunun öğesinden ("RT", "1. taraf") ve bağın yer adlarından ("Kök") gelir; birleşik adı yalnız `placeNames` ve onun grup karşılığı üretir. Üst başlık, kapladığı sütunlar ekrandayken dondurulmuş bölümün hemen sağında **durur**, sütunlarıyla birlikte kayıp gitmez. Prototipte denendi (`kayarken.png`). Üst başlık yalnız yan yana duran sütunları kaplar (`docs/03`, "Yerlerin adları").

**Gözle muayene (VT)** tanımda grup değil, üç düz alandır. Üst başlığını ve NDT sütunlarının açık gelmesini karar 0022 §8 getirir: görünümde `{ "heading": …, "columns": [...] }` biçimi ve weld log'da `summary` yerine bütün alanlar. Tablo bu biçimi de aynı üst başlık olarak çizer. Oraya bırakılan bir istek vardır: başlığın altındaki sütun kısa ad da taşıyabilmelidir, yoksa onaylanan resimdeki "Rapor no" yerine "Gözle muayene rapor no" yazar. `summary` özelliği ve "daraltılmış açılır" kuralı kalır; onu yazan tablo öyle açılır.

**Bir gruba gitmek.** 90 sütunda aranan yere kaydırarak gitmek yorar. Üç yol vardır:

1. **"Sütuna git"** düğmesi ve tabloda Ctrl+G: yazarak arayan liste, gruplar başlık, sütunlar altında ("rt" yazınca RT ve altındaki yedi sütun). Seçilen sütun dondurulmuş bölümün yanına gelir ve etkin hücre oraya geçer.
2. **Alt+PageDown ve Alt+PageUp:** bir ekran sağa ve sola (Excel'deki gibi).
3. Durum satırında **"14–22 / 94 sütun"** ve iki ok düğmesi: aynı hareket, fareyle.

**Fare ve dokunmatik.** Tablo kendi kutusunda kayar; kutu pencerenin altına kadar uzanır, yatay çubuk her zaman ekrandadır. Shift ve tekerlek yana kaydırır (tarayıcının kendisi). `overscroll-behavior: contain` ile yana kaydırırken tarayıcı önceki sayfaya dönmez. Dokunmatikte iki yön aynı anda kayar.

**Sütun genişliği** tipten ve başlığın uzunluğundan hesaplanır (en az 72, en çok 280 piksel); başlık en çok iki satıra sarar. Kişi kenarından sürükleyerek ya da panelden değiştirir. Sığmayan metin üç noktayla kesilir; tam metin durum satırındadır.

**Kişisel düzen.** Gizleme, sıra, genişlik ve daraltılmış gruplar **kişiye, projeye ve görünüme özeldir**, sunucuda durur.

- *Neden sunucu:* aynı kişi ofiste bilgisayar, sahada tablet kullanır; tarayıcıda saklansaydı şantiyedeki ortak bilgisayarda düzen sonraki kişiye kalırdı.
- Tablo `view_preference`: `account_id`, `project_id`, `user_id`, `view_id`, `data`, `updated_at`; satır güvenliği proje kapsamıyla ve **kişinin kendi satırıyla** sınırlıdır; yalıtım testine ve `INSTALL_TABLE_CLASSES` listesine kurulumu durdurmayan sınıfla girer. Sıfırlamak `data` değerini boşaltır, satır silinmez (kural 4). Kayıt verisi olmadığı için `operation` satırı yazmaz ve proje kilidini istemez.
- `data`: `{ hidden, order, widths, collapsed }`; sütun kimliği görünüm yoludur, en çok 16 KB. Son yazan kazanır.
- Yetki değildir. Cevap verilirken `viewDefinition` süzgecinden geçer: sonradan kişiye kapanmış ya da tanımdan kalkmış sütunun adı cevapta geçmez, satırda durur.
- Tanıma sonradan eklenen sütun, kişinin düzeninde tanımdaki solundaki sütunun yanına gelir. Yoksa yeni sütunu kimse fark etmezdi.
- "Sütunlar" paneli: işaret kutuları (grupta hepsi bir arada), yukarı ve aşağı düğmeleri, "Baştaki düzene dön". Sürüklemek isteğe bağlı kolaylıktır, tek yol değildir (WCAG 2.5.7). Grup bir bütün taşınır, alt sütunlar yalnız kendi grubunda yer değiştirir; başlık böylece bölünmez.
- Gizli sütun varken durum satırında "5 sütun gizli" yazar; gizli sütuna konmuş süzgeç çubukta görünür kalır.

`docs/05` bunu İş 6b'ye yazmıştı; 90 sütunda ertelenemez, 6-2'ye alınır. 6b'de yalnız tanımı değiştiren düzenleme kalır.

**Dar ekran.** Üç dondurulmuş sütun 280 piksel tutar; 390 piksellik telefonda veriye bir sütun bile kalmaz (denendi, `telefon-bugunku-dondurma.png`). Kural: dondurulmuş bölüm tablonun yüzde 45'ini geçerse sütunları **tek sütunda birleşir**: üstte kalın son anahtar parçası ("W04"), altında ötekiler ("ISO-1001 / SP-02"); satır 56 piksel olur. Ekran büyütülünce (yüzde 200) aynı kural çalışır. Kart görünümü yapılmaz: 86 alan karta sığmaz; tek kaydın bütün alanları İş 7'nin detay ekranıdır. Telefonda süzgeçler tek "Süzgeçler" düğmesinde, tam ekran panelde açılır.

**Tamir, kesme ve yeniden kaynak satırları.** Hak, numara ve işlem karar 0022'dedir. Tablonun payı:

- **Yeri:** aslının hemen altı. Sırayı sunucu verir (karar 0022 §5); ekran satır taşımaz. Metin sırası yetmezdi: `W1`, `W10`, `W1R1` diye dizilirdi.
- **Görünüşü:** satır numarasının önünde "↳", zemini hafif sarı; ekran okuyucuya "W04'ün devamı: tamir". Satır türünü renk değil "Satır türü" sütunu ve işaret söyler. `viewDefinition` bunun için hangi alanın numara, tür ve asıl olduğunu taşır; ekranda "tamir" sözü yazılmaz (kural 1).
- **Başka sütuna göre sıralanınca** (örneğin kaynak tarihi) satırlar dağılır; "↳" işaretinin yanında aslının numarası da yazar. "Aslını göster" o satıra götürür. Proje sahibinin "hemen altında" sözü bunu da kapsıyorsa sunucunun aileyi bir arada sıralaması gerekir ("Açık sorular", koordinatöre).
- **Süzgeç** aslı dışarıda bırakırsa satır yine işaretiyle görünür.

**Satırın altında açılan bölüm** (hata dökümü, karar 0022 §11). Yerleşim bunu baştan taşır: satırın yeri `sıra × yükseklik + üstündeki açık bölümlerin yüksekliği` ile bulunur. Aynı anda en çok 20 bölüm açılır. Bölüm yana kaymaz, dondurulmuş gibi solda durur. 6-1 hiçbir satırda açma düğmesi çizmez.

### 3. Süzgeç, arama, sıralama, sayı

**Araç çubuğu** tek satırdır (`docs/07`): solda "Numarayla ara", hazır süzgeçler, görünümün `filters` listesi; sağda "Sütuna git" ve "Sütunlar". Sığmayan süzgeç "Diğer süzgeçler"e girer (`docs/07`, bulgu 13 kapanır); dolu olan süzgeç her zaman dışarıda kalır.

- **Arama** yalnız kaydın numarasında ve eski numarasındadır (karar 0019 `search`); kutunun adı bunu söyler. Eski numarayla bulunan satırda "eski: W07" yazar. 300 ms durunca istenir.
- **Süzgeç kutusu** tipe göredir: seçim ve taraf için aranabilir işaret listesi, bağ için `options` rotasıyla arama, tarih ve sayı için iki uç, metin için "içinde geçen", evet/hayır; hepsinde "Boş olanlar". Süzgeçler "ve" ile birleşir.
- **Listede olmayan sütun** başlığının menüsünden süzülür: "Artan sırala", "Azalan sırala", "Süz", "Gizle". Süzülemeyen ya da sıralanamayan sütunda o satır yoktur; hangisi olduğunu `viewDefinition` söyler.
- **Hazır süzgeçler** tanımın `saved_filters` listesidir, aynı anda biri seçilir. Kişinin kendi süzgecini kaydetmesi bekleme listesine yazılır.
- **Sıralama** başlığa basınca artan, azalan, tanımın sırası. Ekran tek alanla sıralar; tanımın kendi sırası (üç alana kadar) olduğu gibi gider.

**Görünümün kendi süzgecini sunucu uygular.** Rota 1 ve 2'nin gövdesine iki alan eklenir: `"view": "weld_log_grid"`, `"saved": 0`. Sunucu `where` koşulunu tanımdan okur, atıflarını çözer (`settings.` gibi) ve isteğin süzgeciyle "ve" yapar. Görünüm kişiye sunulmuyorsa (`menuOf`) ya da türü istekteki türden başkaysa 404. Koşul ekrana gönderilmez.

**Adreste ne durur.** Adres sunucunun günlüğüne düşer ve başkasına gönderilir. Bu yüzden:

| Bilgi | Nerede |
| --- | --- |
| Modül, görünüm | Adresin yolunda (bugünkü gibi) |
| Sıralama, hazır süzgecin sırası | Adreste: `?sort=-weld_date&saved=1`. Yalnız tanım kimlikleridir |
| **Süzgeç değerleri, arama metni**, kaydırma yeri | Tarayıcının geçmiş satırında (`history.state`), kişi kimliğiyle birlikte. Sayfa yenilenince ve geri düğmesinde durur; sunucuya, günlüğe ve kopyalanan bağlantıya gitmez |
| Kişisel düzen | Sunucuda |

- Geçmiş satırındaki kişi kimliği oturumdakiyle aynı değilse süzgeç okunmaz ve silinir: ortak bilgisayarda sonraki kişi öncekinin ne aradığını görmez.
- Adresteki sıralama bu kişide yoksa ya da ona kapalıysa sessizce atlanır, tanımın sırası kullanılır. İkisi ayrı söylenmez; "bu alan size kapalı" demek alanın varlığını bildirirdi.
- Süzgeç değişince yeni geçmiş satırı açılmaz, olan güncellenir: geri düğmesi önceki ekrana döner.

**Satırların gelişi.**

- İlk istek 100 satır ve **görünen düzendeki bütün sütunlar**: yana kaydırırken istek gitmez. 100 satırda 86 sütun yaklaşık 295 KB, sıkıştırılınca 43 KB'tır (uydurma satırla hesaplandı). **Sunucu bugün cevapları sıkıştırmıyor;** 6-1c liste cevabını sıkıştırır (Hono'nun kendi parçası, yeni bağımlılık değil) ve süreyi ölçer.
- Aynı anda tek liste isteği yürür (karar 0019 §1). Kaydırma sürerken yalnız en son görünen yer istenir; 80 ms durulunca gider, eskisi bırakılır.
- Bellekte en çok 3.000 satır durur; en uzaktaki sayfa atılır.
- **Sayı ayrı istenir.** Gelene kadar tablonun boyu bilinen satırlar kadardır, durum satırında "sayılıyor" yazar. Liste sayıyla çelişirse liste doğrudur.
- Aynı kayıt iki sayfada gelirse (araya satır girmiştir) eski sayfa atılır ve yeniden okunur.
- Süzgeç değişince eski satırlar soluk kalır, yenisi gelince değişir; tablo boşalıp dolmaz. 1 saniyeyi aşarsa ilerleme çizgisi çıkar (karar 0009).

**Tazeleme.** Sekmeye dönünce sayı ve görünen sayfalar sessizce yeniden okunur, ötekiler atılır; kaydırma yeri, etkin hücre (kayıt kimliğiyle) ve açık kutular kalır. Hata olursa ekrandaki kalır. Durum satırında "12.41'de okundu" ve "Yenile" vardır, çünkü sekmeden hiç ayrılmayan kişi başkasının girdiğini görmez. Kendiliğinden dakikada bir okuma yoktur.

**Tanım değişirse.** Liste cevabı tanım sürümünün kimliğini taşır. Ekrandakinden farklıysa `viewDefinition` yeniden istenir ve tablo bir kez yeniden okunur. 400 `unknown_field` da aynı yola girer; ikinci kez gelirse hata gösterilir.

**Boş tablo** dört ayrı ileti verir: hiç kayıt yok; süzgece uyan yok ("Süzgeçleri temizle" ile); görünümün kendi süzgeci iş akışı durumuna bakıyor: "Bu liste muayene adımlarıyla dolar; adımlar henüz programda yok." (`docs/05`); okunamadı ("Yeniden dene").

### 4. Yetki

Ekran karar vermez (kural 6). Üç şey hazır gelir.

**`viewDefinition(access, viewId)`** (`libs/engine/src/access/view-definition.ts`, saf) ve `GET /api/projects/:projectId/views/:viewId`. Ham tanım tarayıcıya hiç gönderilmez (karar 0014 §9).

```json
{
  "id": "weld_log_grid", "definition": "<sürüm>", "recordType": "weld", "label": { "tr": "…" }, "edit": "inline",
  "columns": [
    { "path": "weld_no", "label": { "tr": "Kaynak no" }, "type": "text", "frozen": true, "sort": true, "filter": true },
    { "path": "rt.requirement_percent", "top": { "id": "ndt.rt", "label": { "tr": "RT" } }, "label": { "tr": "Gereken yüzde" }, "type": "number", "unit": "%" },
    { "path": "rt.result", "top": { "id": "ndt.rt", "label": { "tr": "RT" } }, "label": { "tr": "Sonuç" }, "type": "choice", "list": "results", "later": "computed" }
  ],
  "lists": { "results": [{ "id": "acc", "label": { "tr": "Kabul" }, "active": true }] },
  "filters": ["company", "area"], "saved": [{ "index": 0, "label": { "tr": "RT bekleyenler" } }], "sort": [{ "path": "iso" }],
  "chain": { "number": "weld_no", "kind": "row_kind", "source": "derived_from" },
  "waitsFor": null
}
```

- Görünüm `menuOf` ile sorulur; sunulmuyorsa 404, "yok" ile aynı cevap. Rota için kapıya `view` türü eklenir (`route-table.test.ts`).
- Gizli sütun listede **yoktur**; altında görünen sütun kalmayan üst başlık da çıkmaz. Kaç sütunun gizlendiği söylenmez.
- Süzgeç ve sıralama `queryPath` ile sorulur; `saved_filters` içinde kapalı alan geçen öğe hiç gönderilmez (adı bile gizli alanı anlatabilir: "RT bekleyenler").
- `lists` yalnız görünen sütunların listelerini taşır.
- `chain`: karar 0022'nin `derive` özelliği olan türde numaranın, satır türünün ve aslının alanı; üçünden kişiye kapalı olan yazılmaz.
- `later`: değeri Faz 1'de dolmayan sütun (`computed`: hesaplanan ve toplanan, `steps`: adım ve durum). Başlığında küçük bir saat simgesi ve "Bu sütun NDT ya da muayene kayıtlarından kendiliğinden dolar; hesabı henüz programda yok" açıklaması durur. Süzgeci sunulmaz: her zaman boş sonuç verirdi. Boş bir sonuç sütununu "muayene yapılmamış" diye okumak bu yüzden önlenmelidir.

**Hücrenin halleri.** Üçü birbirine karışmaz:

| Hal | Görünüş | Ekran okuyucu |
| --- | --- | --- |
| Boş | Boş (karar 0015 §5) | "boş" |
| Bu satırda kapalı (`closed`) | Soluk "Kapalı" ve taralı zemin | "görmeye yetkiniz yok" |
| Bağın kapalı bölümü (`hasHidden`, `hiddenSlots`) | Görünenler, sonra soluk "+ kapalı kayıt"; sıralı yerde "Kapalı" | "görmeye yetkiniz olmayan kayıt" |
| Başka firmanın kişisi (`other`) | "Başka firmadan bir kişi" | Aynı |
| Henüz gelmedi | Boş çizgi, hücre yok | "yükleniyor" |

**`can`** (5-4b): satırın ve hücrenin yazılabilirliği cevaptan okunur (`can.writable`, `writableSets`). 6-1 salt okunurdur ve **çalışmayan hiçbir şey çizmez**: "Yeni kayıt" düğmesi, satır kutusu ve düzenlenir görünen hücre yoktur; her biri kendi parçasıyla gelir (karar 0017 §7).

### 5. Erişilebilirlik (WCAG 2.2 AA)

- `role="grid"`, `aria-rowcount` (sayı gelene kadar -1), `aria-colcount`, satır ve hücrede gerçek sıra numarası. Çizilmeyen satırlar böylece sayılır.
- **Ekran okuyucuya tek başlık satırı verilir:** alt başlığın erişilebilir adı "RT, Rapor no", üst başlık `aria-hidden`. İki satırlı başlık sanal tabloda okuyuculara göre değişik okunur; birleşik ad her zaman doğrudur ve `docs/03`'ün tek satırlık ad kuralının aynısıdır.
- **Odak:** tablo tek Tab durağıdır, içinde ok tuşlarıyla gezilir (APG `grid` kalıbı). Etkin hücre pencereden çıksa da çizili kalır; yoksa kaydırınca odak sayfanın başına düşerdi. Etkin hücre dondurulmuş bölümün ve başlığın altında kalmaz (2.4.11).

| Tuş | İş |
| --- | --- |
| Oklar | Bir hücre |
| Home, End / Ctrl ile | Satırın başı, sonu / tablonun ilk ve son hücresi |
| PageUp, PageDown / Alt ile | Bir ekran aşağı, yukarı / sağa, sola |
| Ctrl+G | Sütuna git |
| Enter | 6-1'de bağlı kaydı açar (İş 7 gelince); 6-3'te düzenler |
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
- Tamir, kesme ve yeniden kaynak satırları da vardır; 5-8 bitene kadar düz kayıt olarak yazılamazlar (numaraları `looks_derived` uyarısı alırdı), o parçayla eklenirler.
- Dağılım gerçeğe benzer: kaynakların yüzde 70'i kaynatılmış, bir bölümü fit-up'ta, sonrası boş; ikinci kaynakçı seyrek; aynı kaynakçı kök ve kapakta.
- Zor satırlar bilerek vardır: firması yazılmamış, en uzun açıklama, Türkçe harfli metin, iptal edilmiş kaynak, revizyonlu izometri, eski numarası olan kaynak.
- Faz 1'de hesaplanan alanlar yazılamadığı için NDT sonuç sütunları burada da boştur.

6-1b sahte cevabını aynı üreticiden, hesaplanan alanları da doldurarak alır; o yalnız testlerde ve hız ölçümündedir, programda "örnek veri" düğmesi yoktur.

**Proje sahibi nasıl dener:** betiği biz çalıştırırız; o, tarayıcıda "Deneme" projesini açar ve 6-1c'nin senaryosunu izler. İkinci bir pencerede "Taşeron A" kişisiyle girince yalnız kendi satırlarını görmelidir.

## Parçalar

Her parça kendi dalında biter. "Sıkı": yetki ya da veri; tasarım, tarafsız denetim ve yeniden denetim eksiksiz.

| Parça | İçerik | Beklediği | Denetim | Göç |
| --- | --- | --- | --- | --- |
| **6-1a Görünümün tanımı** | `viewDefinition`, `view` kapısı ve rotası; `view` ve `saved` alanlarının anlamı | 5-2, 4-1c-a (sütun başlığının biçimi) | **Sıkı** | |
| **6-1b Tablo bileşeni** | `grid/`: yerleşim, kaydırma, başlık, klavye, hücreler, dar ekran; sahte cevapla | 6-1a'nın cevap biçimi (aynı anda başlayabilir) | Olağan | |
| **6-1c Bağlama** | Rota 1, 2, 4; süzgeçler, arama, adres, tazeleme, sıkıştırma; `ready-views.ts` listesine `grid`. **İlk görünen sonuç** | 6-1b, 5-3b, 5-4a (örnek veri), **4-1c-b (paket 1.4.0)** | Sıkı (adres ve bellek), ötesi olağan | |
| **6-2 Sütunlar** | "Sütunlar" paneli, `view_preference` | 6-1c | Sıkı | Var |
| **6-3 Hücre ve yeni kayıt** | Hücrede düzenleme, çakışma, "Yeni kayıt", yeni satırın yerini söyleyen yol | 6-1c, 5-4b | Sıkı | |
| **6-4 Geri alma** | Ctrl+Z, bildirimdeki "Geri al", atlananların listesi | 6-3, 5-5 | Sıkı | |
| **6-5 Toplu düzenleme** | Aralık seçimi, kopyala yapıştır, doldurma, satır seçimi, toplu atama, silme, bul ve değiştir, alta yapıştırarak açma | 6-4 | Sıkı | |
| **6-6 Excel'e aktarma** | Süzülmüş liste `.xlsx`; dosya yazan kitaplık kendi karar kaydıyla | 6-1c | Sıkı (`export`) | |

- **Paket 1.4.0 ilk görünen tablodan önce gelir** (karar 0022): kurulu proje yükseltilemediği için, yoksa proje sahibi deneme projesini iki kez açardı.
- "Yeni satır aç" ve hata dökümü bu listede değildir: karar 0022'nin 6c parçasıdır, 6-3'ü bekler.
- **Geri alma toplu düzenlemeden önce gelir.** 1.000 hücreye yanlış yapıştırıp geri alamayan kişi programa bir daha güvenmez.
- 6-2, 6-3 ve 6-6 birbirini beklemez. Öneri: 6-1c'den sonra 6-2, çünkü 90 sütunda ilk istenecek şey odur.
- 6-6, `docs/05`'te hem İş 6'nın seçim çubuğunda hem İş 8'de yazılıdır; tek yerde yapılır.
- **"Süzgeç dizinlerinin arka planda üretilmesi" ayrı parça değildir.** Karar 0019'un prototipi dizinsiz sıralı listeyi 100.000 kayıtta en çok 509 ms ölçtü (hedef 1 sn); 5-3b kendi koduyla yineler. 6-1c gerçek ekranla yeniden ölçer; tutarsa ölçüt "gerekmedi, ölçüm şu" diye kapanır, tutmazsa parça açılır.

### Kabul ölçütleri

**6-1a**
- [ ] On bir hazır rolün her biri için Weld log'un sütun listesi elle yazılmış tabloyla aynıdır; gizli alanın yolu ve etiketi cevabın hiçbir yerinde geçmez.
- [ ] Menüde sunulmayan görünüm ile olmayan görünüm aynı cevabı verir; menüdeki her `grid` açılır.
- [ ] Kapalı alana dayanan hazır süzgeç, süzgeç, sıralama ve üst başlık çıkmaz.
- [ ] `view` alanı kalıcı süzgeci sunucuda uygular; istemci onu kaldıramaz; başka türün görünümü yazılınca 404.

**6-1b**
- [ ] 100.000 satır ve 93 sütunda §1'deki ölçü betiği depoda koşar; ilk çizim, ortaya atlama ve dört hızda boşluk ölçülür.
- [ ] Dondurulmuş sütunlar yana, başlık aşağı kaydırmada yerinde kalır; üst başlığın adı, kapladığı sütunlardan biri görünürken okunur.
- [ ] §5 tuş tablosunun her satırı; etkin hücre pencereden çıkıp dönünce odak yerindedir.
- [ ] Ekran okuyucu ağacında her hücrenin sütun adı "üst, alt" biçimindedir (NVDA ile bir kez elle dinlenir).
- [ ] Kodda alan, tür ya da paket kimliği geçmez (`rule-one.test.ts`).

**6-1c**
- [ ] Türetilen satır aslının hemen altında ve işaretiyle çizilir (sahte sırayla); yeri değişen sıralamada aslının numarası yazar.
- [ ] Otuz kayıt tablosunun hepsi açılır; süzgeci duruma bakan tablo nedenini yazar.
- [ ] Süzgeç değeri ve arama metni adreste, istek adresinde ve sunucu günlüğünde yoktur; sayfa yenilenince durur; başka kişi girince yoktur.
- [ ] Taşeron yalnız kendi satırlarını ve sayısını görür; kapalı hücre "Kapalı" yazar, boş görünmez.
- [ ] Hızlı kaydırırken aynı anda tek liste isteği yürür; geç gelen eski cevap ekrana yazılmaz.
- [ ] Sekmeye dönünce kaydırma yeri ve etkin hücre kalır. Rol değişip sütun kapanınca sütun ekrandan kalkar ve bellekteki satırları atılır.

**6-2**
- [ ] Gizleme ve sıra başka kimsenin ekranını, tanım sürümünü ve yetkiyi değiştirmez; başka cihazda aynıdır; tercihte duran kapalı sütunun adı cevapta yoktur.
- [ ] Yalıtım: aynı projedeki başka kişi satırı okuyamaz ve yazamaz.

**6-3 ile 6-6:** `docs/05` İş 6'daki ölçütler paylaşılır: hücrede düzenleme, hatalı ve kilitli hücre, sahibi boş gelen belge (6-3); Ctrl+Z (6-4); aralık, doldurma, yapıştırma, satır seçimi, toplu atama, bul ve değiştir (6-5); dışa aktarma yalnız görünen sütun ve satırlarla, `=` ile başlayan metin formül olmadan (6-6). Ayrıntı her parçanın başında bu dosyaya eklenir.

### Bozma testleri

Her biri en az bir testi düşürmelidir.

1. `viewDefinition` gizli sütunu etiketiyle verir; altında sütun kalmayan üst başlık kalır; gizli alana dayanan hazır süzgecin adı çıkar.
2. Sunulmayan görünüm 403 alır (404 yerine); `menuOf` sorulmaz.
3. `view` yazılınca kalıcı süzgeç uygulanmaz; `saved` sınır dışı numarayla 500 verir.
4. `closed` hücre boş çizilir; `hiddenSlots` boş sıra gibi görünür.
5. Süzgeç değeri adrese yazılır; geçmiş satırındaki kişi kimliği sorulmaz.
6. Adresteki kapalı sıralama için "size kapalı" iletisi çıkar.
7. Eski isteğin cevabı yeni süzgecin satırlarının üstüne yazılır; aynı anda iki liste isteği gider.
8. Yetkisi azalan kişide bellekteki eski sayfalar kalır.
9. Etkin hücrenin satırı pencereden çıkınca silinir; odak gövdeye düşer.
10. Üst başlık ekran okuyucuya ayrı satır olarak verilir ya da alt başlığın adından düşer.
11. Üst başlık araya giren sütunun üstüne uzar.
12. Sütunlar sanal olmaktan çıkar (öğe sayısı sınırı); gelmemiş satırın hücreleri çizilir.
13. Pencere, açık bölümün yüksekliğini saymaz: altındaki satırlar kayar.
14. `later` sütunu süzgeç olarak sunulur; saat simgesi düşer.
15. Kişisel düzen başka kişinin satırını okur; kapanan sütunun adını verir; yeni eklenen sütunu gizler.
16. Sayı gelmeden tablo "kayıt yok" der; liste ile sayı çelişince sayıya uyulur.
17. Dar ekranda dondurulmuş bölüm birleşmez.
18. Tab, gezerken tabloda kalır (klavye kapanı).
19. Türetilen satırın işareti düşer; ekran satırları kendisi yeniden dizer.

### Süreler (karar 0009)

Derlenmiş web, gerçek sunucu, `large` veri, geliştirme makinesi; parantez içi işlemci dört kat yavaşken.

| Hareket | Sınır | Bilinen | Parça |
| --- | --- | --- | --- |
| Modülden tabloya: ilk satırlar ekranda | 1 sn (2) | sunucuda en çok 509 ms + çizim 29 ms | 6-1c |
| Süzme, sıralama, arama: yeni satırlar | 1 sn | aynı | 6-1c |
| Sayı | 1 sn | sunucuda en çok 221 ms | 6-1c |
| Hücre seçme, başlık menüsü, "Sütuna git" | 0,2 sn | atlama 5 ms (24) | 6-1b |
| 3.000 piksel/sn kaydırma: karelerin yüzde 95'i | 17 ms (50) | 7 ile 15 ms (25 ile 49) | 6-1b |
| Aynısında satırsız görülen kare | %0 (%5) | %0 (%0) | 6-1b |
| Sütun gizleme, sıra değiştirme | 0,2 sn | ölçülmedi | 6-2 |
| Tek hücre yazma | 0,2 sn, hücre beklemeden değişir | ölçülmedi | 6-3 |
| 1.000 hücre yapıştırma | 3 sn, ilerlemeyle | sunucuda 173 ms | 6-5 |

Kare süresi sürekli tümleştirmede sınanmaz (makineye bağlıdır); orada öğe sayısı ve istek sayısı sınanır.

### Deneme senaryoları

**6-1c** (proje sahibinin ilk göreceği):

1. "Deneme" projesinde "Weld log"a basın. Satırlar bir saniye dolmadan gelmeli, altta "5.000 kayıt" yazmalı.
2. Sağa kaydırın. İzometri, spool ve kaynak no yerinde kalmalı; "Kök", "Kapak", "RT" adları altındaki sütunlar bitene kadar görünmeli.
3. "Sütuna git"e basın, "rt" yazın, seçin. RT sütunları hemen gelmeli.
4. Çubuğu tutup ortaya, sonra en alta çekin. Satırlar bir an sonra dolmalı, ekran donmamalı.
5. Firma süzgecinden "Taşeron A"yı seçin; altta sayı değişmeli. "Kaynatılanlar"ı seçin. Sayfayı yenileyin: süzgeçler durmalı.
6. Bir NDT sonuç sütununun başlığındaki saat simgesine gelin: neden boş olduğu yazmalı.
7. Gizli pencerede "Taşeron A" kişisiyle girin: yalnız kendi satırları ve onların sayısı görünmeli.
8. Aynısını telefonda yapın: kaynak numarası solda, altında izometri ve spool; gerisi parmakla kaymalı.

**6-2:** "Sütunlar"dan PMI ve sertliği gizleyin, "Test paketi"ni öne alın; telefonda aynı düzen gelmeli; ikinci kişinin ekranı değişmemeli. **6-3:** bir heat numarasını değiştirin, Tab ile sağa geçin; yanlış tarih yazın: hücre işaretlenmeli, kaydolmamalı. **6-4:** Ctrl+Z. **6-5:** Excel'den on satır yapıştırın, sonra tek Ctrl+Z ile hepsini geri alın. **6-6:** süzülmüş listeyi Excel'e alın ve satır sayısını karşılaştırın.

## Açık sorular

Proje sahibine sorulacaklar:

1. **NDT sonuç sütunları ilk aşamada boş görünecek.** Bu sütunlar NDT raporlarından kendiliğinden dolar ve o hesap programın ikinci fazındadır.
   - **A (önerilen):** Sütunlar yerinde dursun, başlığında "henüz dolmuyor" işareti olsun; toplama hesabı da Faz 2'yi beklemeden, tablo görününce hemen yapılacaklar arasına alınsın.
   - B: O gün gelene kadar bu sütunlar hiç görünmesin; tablo daha kısa olur, ama onayladığınız düzen görünmez.
   - C: NDT sonucu şimdilik Weld log'a elle yazılsın. Sonra rapordan gelen değerle çakışır; önermiyoruz.
2. **Telefonda tablo.**
   - **A (önerilen):** Aynı tablo; solda kaynak numarası, altında küçük yazıyla izometri ve spool, gerisi parmakla kayar.
   - B: Her kaynak bir kart; kartta yalnız altı yedi alan görünür.
3. **Satır yüksekliği.** Onayladığınız resimde bir ekrana 16 kaynak sığıyor.
   - **A (önerilen):** Böyle kalsın; isteyen kişi için "sık satır" seçeneği 6-2'de eklensin (bir ekrana yaklaşık 21 kaynak).
   - B: Baştan sık olsun.

Koordinatöre:

1. **"Hemen altında" her sıralamada mı?** Karar 0022 §5 başka sütuna göre sıralamada satırların dağılmasını istiyor; proje sahibinin sözü mutlak duruyor. Önerimiz 0022'deki hal: tarihe göre sıralayan kişi tamirin kendi tarihini görmek ister, işaret ve asıl numara bağı korur. Öteki seçenek (aile hep bir arada, asıl satırın değerine göre) 5-3b'nin sıralama ifadesini büyütür ve ölçülmemiştir.
2. Karar 0022'nin sütun başlığına kısa ad eklensin mi (§2). Önerimiz: evet.

## Bilinen sınırlar

- 400.000'den çok kayıt tek listede sonuna kadar kaydırılamaz.
- Araya satır girerken kaydıran kişi bir satırı atlayabilir; yenileyince düzelir (karar 0019, sayfalama).
- Tarayıcının kendi "sayfada bul"u (Ctrl+F) yalnız çizili satırları bulur; ekran bunu arama kutusunun açıklamasında söyler.
- Yavaş makinede çok hızlı kaydırırken satırlar geç dolar; boş çizgiler görünür, ekran donmaz.
- Prototip yalnız Chrome'da ve fareyle ölçüldü. Firefox, Safari, gerçek telefon ve ekran okuyucu 6-1b'de denenir.
- Yazdırma tablodan yapılmaz; Excel ve resmî şablon çıktısı onun yeridir.

## Bu karar onaylanınca güncellenecekler

`docs/05` (İş 6'nın parçaları, 6b'den kişisel düzenin çıkması, İş 8'de dışa aktarmanın yeri, dizin ölçütü), `docs/04` (`view_preference`), `docs/07` (bulgu 13, dar ekran, durum satırı), karar 0019 §1 (`view`, `saved`, cevapta tanım sürümü), `docs/bekleme-listesi.md` (kişinin kendi süzgecini kaydetmesi, çok alanla sıralama), `docs/sozluk.md`, `docs/acik-kararlar.md`.
