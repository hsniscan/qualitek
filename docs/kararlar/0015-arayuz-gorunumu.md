# 0015: Arayüzün görünümü

Durum: görünüm yönü onaylandı (22 Aralık 2026), uygulanıyor. Numara 0014 yetki katmanı taslağına ayrılmıştır.

## Bağlam

İlk ekranlar işlev için yazıldı; görünümleri proje sahibiyle birlikte seçilmemişti. Proje sahibi 22 Aralık 2026'da görünümden memnun olmadığını söyledi. İsteği: kurumsal, sade ve şık; aşırı resmî durmayan; yumuşak kenarlı.

Üç yön, aynı üç ekranla (ana sayfa, proje sayfası, kayıt tablosu) çizilip gösterildi: https://claude.ai/artifact/EEqUccBTB5ZXyqwt4xbcFZ (yalnız proje sahibi açabilir). Proje sahibi **B, "Lacivert çerçeve"** yönünü seçti.

## Karar

Koyu lacivert bir çerçeve içinde, büyük yuvarlak köşeli açık renk bir sayfa. Menü ve kullanıcı bilgisi çerçevede, iş sayfada durur. Vurgu rengi mavi; hardal yalnız çerçevede, küçük dokunuş olarak kullanılır.

### 1. Renkler

Yalnız aşağıdaki değerler kullanılır; hepsi `apps/web/src/styles.css` içinde değişkendir.

| Ad | Değer | Kullanım |
| --- | --- | --- |
| Çerçeve | `#16223E` | Sayfanın arkası, menü |
| Çerçeve, seçili | `#2A3E68` | Etkin menü öğesi |
| Çerçeve metni | `#FFFFFF`, ikincil `#C2CCE2`, soluk `#9DAAC8` | Menü, kullanıcı, grup başlığı |
| Çerçeve kenarı | `#6F80A8` | Çerçevedeki düğme ve seçici kenarı (4,0:1) |
| Hardal | `#F2BC57` | Yalnız çerçevede: ürün işareti, etkin simge, kişi dairesi, çerçevedeki odak halkası |
| Sayfa | `#FBFCFE` | İçeriğin zemini |
| Yüzey | `#FFFFFF` | Kart, satır, giriş alanı |
| Başlık şeridi | `#F5F7FB` | Bölüm ve tablo başlığı |
| Metin | `#141E33`, ikincil `#535F78` | |
| Ayraç | `#E3E7F0` | Kart kenarı ve satır çizgisi; giriş alanında kullanılmaz |
| Güçlü kenar | `#7C87A0` | Giriş alanı ve ikincil düğme kenarı (beyazda 3,6:1, başlık şeridinde 3,4:1) |
| Vurgu | `#2A52BE`, üzerine gelince `#2347A6`, hafif `#E8EDFB`, seçili satır `#EDF2FF` | Birincil düğme, bağlantı, etkin sekme, odak halkası |
| Tamam | `#17603C`, zemin `#DFF3E8` | |
| Bekliyor | `#764600`, zemin `#FFEECB` | |
| Ret ya da hata | `#A3242B`, zemin `#FCE4E4` | |
| Başlamadı | `#4B566E`, zemin `#ECEEF4` | |

Üzerine gelme: ikincil düğme ve tıklanan satır başlık şeridi rengini, çerçevedeki öğe çerçevenin seçili rengini alır. Pencere gölgesi ve arka karartması çerçeve renginin saydamıdır.

Seçenek resimlerindeki giriş kenarı (`#BFC7D8`) kullanılmaz: beyazda 3:1'in altında kaldığı için güç görenlere alanın yeri belli olmazdı.

### 2. Yazı

- Yazı tipi Manrope (OFL-1.1, ticari kullanıma açık), uygulamayla birlikte sunulur (`@fontsource-variable/manrope`); dışarıdaki bir hizmetten çağrılmaz, çünkü program müşterinin kendi sunucusunda, dışarıya kapalı bir ağda da çalışır. Yalnız Latin ve genişletilmiş Latin dosyaları gelir. Yüklenene kadar sistem yazı tipi görünür (`font-display: swap`), yedek yazı tipinin ölçüsü ayarlanır ki yazı değişince sayfa kaymasın.
- Boyutlar: 12 (etiket, tablo başlığı), 13 (tablo, yardımcı metin), 14 (gövde), 16 (bölüm başlığı), 26 (sayfa başlığı; dar ekranda 22). Ürün adı 16. Ağırlık 500 (gövde), 600, 700; 400 kullanılmaz, çünkü Manrope'un 400'ü küçük boyutta ince kalır ve parlak ışıkta zor okunur.
- Sayı, kod ve tarih sütunları eşit genişlikte rakamla yazılır.

### 3. Boşluk, köşe, yükseklik

- 4 piksellik aralık ızgarası; etiketin içindeki nokta aralığı (6) ayrıktır.
- Köşeler: sayfa ve giriş kartı 24, pencere 18, kart 14 ile 16, düğme, giriş ve menü öğesi 10, durum etiketi 8. Dar ekranda sayfanın ve giriş kartının köşesi 18.
- Düğme ve giriş yüksekliği 40, dokunmatik ekranda 44; menü öğesi 44; tablo satırı 40; proje satırı en az 60.
- Gölge yalnız üstte açılan pencerede. Kartlar gölgeyle değil ince çizgiyle ayrılır. Gradyan yok.

### 4. Kabuk

**Seçim çerçevesi** (karar 0017 §1, parça 2-3): "Projelerim", `/accounts/...` ve oturumlu `/invite` sayfalarında sol menü yoktur. Üstte tek lacivert şerit durur: ürün adı, kişinin dairesi ve adı (e-postası `title` içinde), "Çıkış yap". 900 pikselin altında ad gizlenir, dairesi kalır (ekran okuyucu adı okur); 360'ın altında ürün adının yazısı da gizlenir. İçerik en çok 960 pikseldir ve **ortalıdır**; dar formlar da ortalanır. Aşağıdaki maddeler yalnız projenin içindeki sayfalar içindir ve parça 2-4'te değişir.

- Geniş ekranda (en az 900 piksel) solda 228 piksellik menü: üstte ürün adı, projedeyken proje seçici, modüller, "Ortak" başlığı altında ortak modüller; altta kişi (adı, e-postası) ve "Çıkış yap". Bugün menüde yalnız "Projelerim" vardır; proje seçici ve modüller kendi işleriyle gelir, şimdi yer tutucu çizilmez.
- Dar ekranda menü yukarıda tek satırlık lacivert şerittir; sayfa onun altında yuvarlak üst köşelerle başlar. Kişinin adı ve "Çıkış yap" şeritte kalır; e-posta gizlenir. 600 pikselin altında ürün adının yazısı (işareti kalır, ekran okuyucu adı okur), menü simgesi ve kişi dairesi de gizlenir.
- Menü öğesi yalnız kendi sayfasında etkin görünür ("Projelerim" yalnız ana sayfada).
- **Gezinme kuralındaki değişiklik** (karar 0002, `docs/07`): proje ve disiplin seçici üst çubuktan sol menünün başına taşınır, üst çubuk kalkar. Kuralın geri kalanı aynıdır: menüde yalnız modüller, modülün görünümleri sayfa içinde sekme, alt menü yok.
- Kayıt tablosu gibi geniş ekranlarda sayfa bütün genişliği kullanır; form ve okuma sayfaları en çok 960 pikseldir ve sola yaslanır.

### 5. Bileşenler

- **Firma hesabı bölümü:** başlık şeridi (ad, rol, "Firma hesabı", "Yeni proje"), altında proje satırları. Satır ad, kod (davet edilen projede firma hesabı) ve durum taşır; 900 pikselin altında kod adın altına iner. Arşivlenenler kartın sonunda kapalı bir başlıktadır; satırın tamamı tıklanır ama bağlantı proje adıdır (ekran okuyucu her satırda bir bağlantı duyar).
- **Boş değer** ("—") yerine alan boş bırakılmaz ve çizgi de konmaz: listede hiç yazılmaz, proje bilgilerinde "Belirtilmemiş" yazar.
- **Bağlantılar** altı çizili değildir; yalnız cümle içindeki bağlantı altı çizili kalır (yalnız renkle ayrılan bağlantı fark edilmez).
- **Satırda yinelenen işlemler** ("Projeden çıkar", "Geri çek" gibi) çerçevesiz düğmedir: yalnız vurgu renginde yazı, üzerine gelince hafif vurgu zemini; yüksekliği öteki düğmelerle aynıdır. Her satırda çerçeve, adları boğardı. Yüksek karşıtlık kipinde kenar çizilir. Kullanılamayan düğme yerinde soluk durur ve nedeni yanında yazar.
- **Durum** her zaman yazıyla söylenir; renk ve nokta yalnız yineler.
- **Giriş ve kayıt:** lacivert zeminde ortada tek yuvarlak kart.
- **Simgeler** satır içi SVG'dir, simge kitaplığı eklenmez; yazısı olmayan düğmenin adı `aria-label` ile verilir.

### 6. Erişilebilirlik ve hız ölçütleri

- Metin karşıtlığı en az 4,5:1, denetim kenarı ve odak halkası en az 3:1 (WCAG AA); `styles.test.ts` değerleri dosyadan okuyup denetler.
- Odak her zaman görünür: sayfada mavi, çerçevede hardal halka.
- 320 piksel genişlikte yatay kaydırma yoktur (veri tablosu kendi kutusunda kayar).
- "Hareketi azalt" ayarında geçişler kapanır; yüksek karşıtlık kipinde (`forced-colors`) kenarlar ve odak görünür kalır.
- Karar 0009'daki süreler aynen geçerlidir. Yazı tipi dosyaları toplam 60 KB'ı geçmez.

## Gerekçe

- Koyu çerçeve gezinmeyi işten ayırır ve kurumsal görünümü verir; açık, yuvarlak sayfa ve hardal dokunuş onu yumuşatır.
- Satır düzeni proje sayısı arttığında da okunur; aynı düzen kayıt tablosuna doğal olarak uzar.
- Sol menü, modül sayısı arttığında aşağı doğru büyür.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| A, Ferah (açık menü, kartlar) | Proje sahibi B'yi seçti |
| C, Yumuşak ton (üst menü) | Proje sahibi B'yi seçti; üst menüye çok modül sığmaz |
| Hazır bileşen kitaplığı (Material ve benzeri) | Görünüm kitaplığınkine benzer; birkaç bileşen için büyük bağımlılık |
| Yazı tipini Google'dan çağırmak | Kapalı ağda çalışmaz; ziyaretçinin adresini dışarı verir |

## Uygulama parçaları

1. **T1:** değişkenler, yazı tipi, ortak bileşenler, kabuk, giriş ve kayıt ekranları.
2. **T2:** ana sayfa, firma hesabı ve proje formları, paket seçimi, proje sayfası, geri alma penceresi. İki yer değişikliği: "Firma hesabı oluştur" listenin altından sayfa başlığının yanına taşınır; proje sayfasının altındaki ikinci "Projelerime dön" bağlantısı kalkar, üstteki kalır.
3. "Kişiler" ve davet ekranları (karar 0013, 3d-4a ve 3d-4b) doğrudan bu görünümle yazılır.

Metinler ve işlevler değişmez; istisna yalnız yukarıda yazılı "Belirtilmemiş" ve menünün erişilebilir adıdır.
