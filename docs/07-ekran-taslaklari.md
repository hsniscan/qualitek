# Ekran taslakları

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
| 3 | Kaynak kartı | `detail` | İş 7 |
| 4 | Gösterge paneli | `dashboard` | Faz 2 |
| 5 | Muayene planı (ITP) | `matrix` | Faz 2 |
| 6 | Gözlem / NCR: aynı tablo şablonu ortak modülde, başka modülün eklediği sütunlarla | `grid` | İş 6 |
| 7 | Tanım düzenleme: yapay zekâ önerisi | | Faz 3 |
| 8 | Telefon: fit-up gönder | `form` (telefon) | Faz 2 |

## Gezinme kuralı (karar 0002)

- Üst çubuk: ürün işareti, proje seçici, disiplin seçici (kurulu `discipline` paketleri), bildirimler, ayarlar, kullanıcı.
- Sol menü: yalnız modüller, iki grup halinde. Üstte seçili disiplinin modülleri, altta "Ortak" başlığıyla `shared` paketlerin modülleri. Alt menü olmaz.
- Modülün görünümleri her zaman sayfa içinde sekmedir. Sığmayan sekmeler "Diğer" düğmesinin altına girer; etkin sekme her zaman görünür kalır.
- Menüde olmayan görünümler (formlar, detaylar) başka görünümlerden açılır.

## Sayfa düzeni

Üst çubuk ile içerik arasında en çok iki satır bulunur: modül başlığı ve sekmeler, sonra tek araç çubuğu (solda arama, süzgeçler ve kayıtlı süzgeçler; sağda işlemler). İçeriğin altında en çok bir durum satırı vardır (sayılar, seçim bilgisi, sayfalama). Toplu seçim gibi durumlar yeni satır eklemez, araç çubuğunun yerini alır. Geçici bildirim içeriğin üstünde belirir.

## Ölçüler

Bu değerlerin dışında renk ve yazı boyutu kullanılmaz.

| Ad | Değer |
| --- | --- |
| Metin | #1B1F24 |
| İkincil metin | #56606B |
| Ayraç | #DDE1E6 (ayraçlar ve kart kenarları) |
| Güçlü kenar | #848D98 (giriş alanı ve ikincil düğme kenarı; beyazda 3,36:1, hafif zeminde 3,08:1) |
| Yüzey | #FFFFFF |
| Hafif zemin | #F4F5F7 |
| Vurgu | #1F4FA8 (yalnız birincil düğme, seçim, etkin sekme ve menü) |
| Hafif vurgu | #EAF0FA |
| Tamam | #1E6B3E, zemin #E6F4EC |
| Bekliyor | #7A4A00, zemin #FFF1D6 |
| Ret ya da hata | #B42318, zemin #FDECEA |
| Başlamadı | #4A535E, zemin #EEF0F2 |

- Yazı tipi Inter; dört boyut: 12, 13 (gövde ve tablo), 15 (bölüm), 20 (sayfa başlığı).
- 4 piksellik aralık ızgarası; çubuklar 48, satır, düğme ve giriş 32, telefonda dokunma hedefi 44 piksel; köşe yarıçapı 4.
- 1 piksellik ayraçlar; gradyan ve süsleme yok; gölge yalnız üstte açılan pencerelerde.
- Sayılar sağa hizalı. Durum yalnız renkle değil, her zaman etiketle gösterilir.

## Hız hedefleri (karar 0009)

Her ekran şu sürelerle ölçülür: tıklamaya tepki 0,2 saniyenin, ekran geçişi ve liste süzme 1 saniyenin, ilk açılış 2,5 saniyenin altında; 1.000 hücrelik toplu yazma 3 saniyenin altında ve ilerleme göstergesiyle. Ayrıntı ve gerekçe `docs/kararlar/0009-hiz-hedefleri.md` içindedir.

## Ortak bileşenler

Kabuk üç bileşendir: üst çubuk, modül menüsü, modül başlığı ve sekmeler. Bunlara araç çubuğu, durum satırı ve durum etiketi eklenir. Tablo, bölüm kartı ve diyalog ortak stil sınıflarıdır. Kodda bunlar birer React bileşeni olur; ekranlar bileşenleri kopyalamaz, kullanır.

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
| 9 | Detay görünümünün başlığındaki altı alanın nasıl dizileceği tanımsız | İş 7 | Açık |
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
