# Ekran taslakları

**Görünüm 22 Aralık 2026'da değişti** (`docs/kararlar/0015-arayuz-gorunumu.md`): renkler, yazı, köşeler ve menünün yeri oradan okunur. Aşağıdaki taslaklar ekranların **içeriği ve düzeni** için geçerlidir, görünümleri için değil.

Geçerli taslaklar Claude'daki "Qualitek ekran taslakları v2" tasarım tuvalindedir:
https://claude.ai/artifact/RnrBxp86eA5GuJmzWSN7KK

İlk taslaklar (https://claude.ai/artifact/Xp5Q4zgRoSGfc8pL6scXz9) karşılaştırma için durur ama geçerli değildir: karar 0002'den önce çizildi, sol menüde alt menü gösterir, ortak modülleri ayırmaz ve tanımdan üretilemeyen parçalar içerir.

## İlke

Ekranlar tek tek çizim değil, bir sistemdir: bir kabuk, görünüm tipi başına bir şablon ve birkaç ortak bileşen. Boru ekranları bu şablonların örnekleridir. Ekranda, proje tanımından üretilemeyen hiçbir şey bulunmaz.

## Ekranlar

| No | Ekran | Görünüm tipi | İlgili iş |
| --- | --- | --- | --- |
| 0 | Temeller: renkler, yazı ölçeği, bileşenler | | Hepsi |
| 1 | Weld log | `grid` | İş 6 |
| 2 | Fit-up onayı (ret diyaloğu açık) | `queue` | Faz 2 |
| 3 | Kaynak kartı: sayfa değil, tablonun sağında açılan sekmeli kart (karar 0032) | `detail` | İş 7 |
| 4 | Gösterge paneli | `dashboard` | Faz 2 |
| 5 | Muayene planı (ITP) | `matrix` | Faz 2 |
| 6 | Gözlem / NCR: aynı tablo şablonu ortak modülde, başka modülün eklediği sütunlarla | `grid` | İş 6 |
| 7 | Tanım düzenleme: yapay zekâ önerisi | | Faz 3 |
| 8 | Telefon: fit-up gönder | `form` (telefon) | Faz 2 |
| 9 | Roller: solda roller, sağda seçili rolün kutuları (telefonda biri görünür) | Taslaksız yazıldı; düzeni karar 0014 §15 | İş 4 |
| 10 | Projelerim ve firma hesabının sayfası | Tanımdan gelmez; düzeni karar 0017 §3 ve §9 | 2-3 |

## Gezinme kuralı (karar 0002)

- Bu kural projenin içi içindir. Proje seçilmeden önceki sayfalarda ("Projelerim", firma hesabı) menü yoktur; üstte ürün adını, kişiyi ve "Çıkış yap"ı taşıyan bir şerit durur (karar 0017 §1).
- Üst çubuk yoktur (karar 0015). Sol menünün başında ürün işareti, proje değiştirici ve iş kolu (kurulu `discipline` paketleri; tekse yalnız adı), altında projenin yönetimi ("Kişiler ve davet", "Roller", "Proje ayarları") ve kişi durur (karar 0017 §5). Bildirimler kendi işiyle gelir.
- Sol menünün ortası: yalnız modüller, iki grup halinde. Üstte seçili disiplinin modülleri, altta "Ortak" başlığıyla `shared` paketlerin modülleri. Alt menü olmaz.
- Modülün görünümleri her zaman sayfa içinde sekmedir. Sığmayan sekmeler "Diğer" düğmesinin altına girer; etkin sekme her zaman görünür kalır. Tek görünümü olan modülde sekme çizilmez.
- Menüde olmayan görünümler (formlar, detaylar) başka görünümlerden açılır.
- Ekranı henüz yazılmamış görünüm menüde durur; sayfası "Bu ekran hazırlanıyor" der, örnek satır ya da boş tablo çizmez (karar 0017 §7).

## Sayfa düzeni

Sayfanın üstü ile içerik arasında en çok iki satır bulunur: modül başlığı ve sekmeler, sonra tek araç çubuğu (solda arama, süzgeçler ve kayıtlı süzgeçler; sağda işlemler). İçeriğin altında en çok bir durum satırı vardır (sayılar, seçim bilgisi, sayfalama). Toplu seçim gibi durumlar yeni satır eklemez, araç çubuğunun yerini alır. Geçici bildirim içeriğin üstünde belirir.

## Ölçüler

Renkler, yazı boyutları, aralıklar, köşeler ve yükseklikler `docs/kararlar/0015-arayuz-gorunumu.md` içindedir; onların dışında değer kullanılmaz. Kayıt tablosunda her yazı ortalıdır; öteki listelerde sayılar sağa hizalıdır. Durum yalnız renkle değil, her zaman etiketle gösterilir.

## Hız hedefleri (karar 0009)

Her ekran şu sürelerle ölçülür: tıklamaya tepki 0,2 saniyenin, ekran geçişi ve liste süzme 1 saniyenin, ilk açılış 2,5 saniyenin altında; 1.000 hücrelik toplu yazma 3 saniyenin altında ve ilerleme göstergesiyle. Ayrıntı ve gerekçe `docs/kararlar/0009-hiz-hedefleri.md` içindedir.

## Ortak bileşenler

Kabuk üç bileşendir: menü (kullanıcıyla birlikte), sayfa, modül başlığı ve sekmeler. Bunlara araç çubuğu, durum satırı ve durum etiketi eklenir. Tablo, bölüm kartı ve diyalog ortak stil sınıflarıdır. Kodda bunlar birer React bileşeni olur; ekranlar bileşenleri kopyalamaz, kullanır.

## Taslaklardan çıkan şema bulguları

Ekranlar tanımdan çizilirken tanımın eksik ya da belirsiz kaldığı yerler. Her biri ilgili işten önce karara bağlanmalıdır; taslaklar bu noktalarda uydurma arayüz içermez ya da aşağıda belirtilen varsayımı kullanır.

| No | Bulgu | Etkilediği iş | Durum |
| --- | --- | --- | --- |
| 1 | `frozen: 4` ilk dört sütunu dondurur; weld log'da bunlar firma, alan, hat ve izometridir, kaydın anahtarı (spool, kaynak no) kayar. Belirli sütunları dondurma yolu yok | İş 6 | Kapandı: karar 0003, madde 1 (`frozen` sütun listesi; varsayılan anahtar alanlar) |
| 2 | `group:ndt` yalnız bütün olarak gösterilebilir: 7 yöntem × 9 alan = 63 sütun. Alt alan seçme ya da grubu daraltma yok | İş 6 | Kapandı: karar 0003, madde 2 (`summary` ile daraltılmış grup) |
| 3 | İş akışı durumlarının etiketi ve rengi tanımda yok ("Fit-up onay bekliyor" gibi); motor adım etiketinden üretmek zorunda | İş 6, Faz 2 | Kapandı: karar 0003, madde 3 (motor üretir; dört ton) |
| 4 | Görünümdeki `actions` seçili satırlarda çalışır, ama tablonun seçimi hücre bazındadır; işlemlerin nerede görüneceği tanımsız | İş 6 | Kapandı: karar 0003, madde 4 (ayrı satır seçimi; toplu seçim çubuğu) |
| 5 | Kuyrukta bekleme süresi sütunu tanımda yok; taslak `due_days` değerinden türetti | Faz 2 | Açık |
| 6 | Telefondaki fit-up formunda fotoğraf ve not alanı yok; yalnız rette fotoğraf var. Taslak ikisini de çizdi | Faz 2 | Açık |
| 7 | Matris görünümü eksenlerini tanımlamıyor; satır, sütun ve hücre motorun varsayımı. Plan grubunda anılmayan rolün varsayılan noktayı koruyup korumadığı belirsiz | Faz 2 | Açık |
| 8 | Panodaki sayı kartlarının dönemi yok; yalnız çizgi grafikler dönem taşıyor | Faz 2 | Açık |
| 9 | Detay görünümünün başlığındaki altı alanın nasıl dizileceği tanımsız | İş 7 | Kapandı: karar 0032 §2 (başlık numaradır; altında numarada geçmeyen en çok dört alan) |
| 10 | NDT bağlantısı iki tarafta da duruyor (tanım şeması dokümanındaki "Değiştirilecek bir yapı"; İş 1'de düzeltilecek) | İş 1 | Kapandı: İş 1 (ilişki yalnız talep ve raporda; kaynaktaki yöntem alanları toplanan değer, eşitleme kuralları kaldırıldı) |
| 11 | `fitup_form` görünümü `weld_log` modülüne ait, adımı ise Saha muayeneleri'nde | İş 1 | Kapandı: karar 0003, madde 5 (adım formu akışın modülüne aittir) |
| 12 | Telefon formunun üstündeki kayıt özet kartının (anahtar, tip, çap, firma) tanımda karşılığı yok; form yalnız bölüm alanlarını taşıyor | Faz 2 | Açık |
| 13 | Tabloda süzgeçler araç çubuğuna sığmadığında ne olacağı tanımsız; taslak "Diğer süzgeçler" taşması çizdi | İş 6 | Açık |

**Gönderen ve onaylayan** (karar 0003, madde 6): kişi adı hiçbir formda elle yazılmaz ya da seçilmez. Kullanıcı kendi hesabıyla girer; gönderen ve onaylayan oturumdaki hesaptan gelir ve ekranda yalnız bilgi olarak görünür.

## Bilinen sınırlar

- Taslaklar çizildikten sonra kaynak dosyaları okunarak denetlendi; tuvaldeki görüntü ayrıca gözle doğrulanmalıdır.
- Weld log tablosunda NDT grubu daraltılmış (`summary`) çizilir (karar 0003, madde 2).
- Disiplin adı paketin etiketidir: "Boru" / "Piping" (karar 0003, madde 7).

Tasarım özgündür; başka bir ürünün görünümü kopyalanmamıştır. Bir ekranı kodlarken ilgili taslağın ekran görüntüsünü ve bu dokümanı Claude Code'a ver.
