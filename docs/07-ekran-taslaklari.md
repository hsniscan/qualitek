# Ekran taslakları

Altı ekranın görsel taslağı Claude'daki "Qualitek ekran taslakları" tasarım tuvalindedir:
https://claude.ai/artifact/Xp5Q4zgRoSGfc8pL6scXz9

| Ekran | İlgili iş |
| --- | --- |
| Weld Log tablosu (Excel benzeri tablo, toplu düzenleme) | İş 6 |
| Onay kuyruğu (ret diyaloğu açık) | Faz 2 |
| Kayıt detayı | İş 7 |
| Pano | Faz 2 |
| Tanım düzenleme: yapay zekâ önerisi | Faz 3 |
| Telefon: fit-up gönder | Faz 2 |

Tasarım dili: açık ve nötr arayüz, üstte ince çubuk ve disiplin seçici, solda açık renkli menü, 1 piksellik ayraçlar; gradyan, gölge ve süsleme yok. Vurgu rengi koyu mavi (#1F4FA8), yalnız birincil düğmelerde ve seçimde. Yazı tipi Inter. Veri satırları sıkışık (32 piksel), sayılar sağa hizalı. Durum renkleri: yeşil tamam, sarı bekliyor, kırmızı ret ya da hata, gri başlamadı.

**Gezinme kuralı** (karar 0002, 18 Aralık 2026):

- Üst çubuk: kurulu `discipline` paketleri (disiplin seçici).
- Sol menü: yalnız modüller, iki grup halinde. Üstte seçili disiplinin modülleri, altta "Ortak" başlığıyla `shared` paketlerin modülleri.
- Modülün görünümleri her zaman sayfa içinde sekmedir. Sol menüde alt menü olmaz.
- Menüde olmayan görünümler (formlar, detaylar) başka görünümlerden açılır.

**Taslakların durumu.** Yukarıdaki altı taslak bu kuraldan önce çizildi: sol menüde NDT için alt menü gösterir ve ortak modülleri disiplin modüllerinden ayırmaz. Taslaklar bir kabuk ve görünüm tipi şablonları olarak yeniden çizilecektir. Yeniden çizilene kadar gezinme konusunda bu kural geçerlidir; taslaklardaki tasarım dili geçerliliğini korur.

Tasarım özgündür; başka bir ürünün görünümü kopyalanmamıştır. Bir ekranı kodlarken ilgili taslağın ekran görüntüsünü Claude Code'a ver.
