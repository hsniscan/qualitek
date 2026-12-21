# 0003: Tablo ve durum gösterimi

Durum: **onaylandı** (18 Aralık 2026).

## Bağlam

Ekran taslakları proje tanımından çizilirken tanımın sessiz ya da yetersiz kaldığı on bir nokta çıktı (`docs/07-ekran-taslaklari.md`). Beşi Faz 1'in işlerini (İş 1, İş 6) doğrudan etkiliyor; bu kayıt o beşini karara bağlar. Kalan altısı Faz 2'ye aittir ve o faz başlamadan ele alınır.

## Karar

### 1. Dondurulan sütunlar liste olarak yazılır

`grid` görünümündeki `frozen` bir sayı değil, sütun listesidir. Listedeki her öğe görünümün `columns` listesinde bulunmak zorundadır; motor bu sütunları listedeki sırayla en solda çizer ve kaydırmada sabit tutar.

```json
"frozen": ["iso", "spool", "weld_no"]
```

Varsayılan kural: bir tablonun dondurulan sütunları, kayıt türünün `key` alanlarıdır. Mevcut tablolar buna göre çevrilir: `key` alanlarından görünümde bulunanlar dondurulur; hiçbiri yoksa bugünkü ilk N sütun korunur.

### 2. Alan grubu sütunu özetle gösterilebilir

Sütun listesinde grup iki biçimde yazılır:

- `"group:ndt"`: grubun bütün öğeleri ve bütün alanları.
- `{ "group": "ndt", "summary": ["requirement_percent", "result"] }`: grup daraltılmışken her öğe için yalnız `summary` alanları görünür; kullanıcı grup başlığından genişletince bütün alanlar açılır.

Tablo, `summary` tanımlı grupları daraltılmış açar. Genişletme durumu tanımda değil, kullanıcının tercihinde saklanır. `summary` alanları grubun alanları olmak zorundadır.

Weld log tablosundaki NDT grubu `summary` ile yazılır: 63 sütun yerine 14 sütunla açılır, hiçbir alan kaybolmaz.

### 3. İş akışı durumunun etiketi ve rengi

Durum dört tondan biriyle gösterilir: `done` (tamam), `wait` (bekliyor), `err` (ret ya da hata), `none` (başlamadı). Ton her zaman etiketle birlikte görünür.

- **Muayene akışı.** Durum değeri `<adım>:pending`, `:approved` ya da `:rejected` biçimindedir. Etiketi motor üretir: adımın etiketi ve durumun sözcüğü ("Fit-up muayenesi · onay bekliyor"). Üç durum sözcüğü ve "Başlamadı" motorun kendi çeviri dosyasındadır, her dilde bulunur ve tanımda yazılmaz. Ton sabittir: `pending` → `wait`, `approved` → `done`, `rejected` → `err`, boş → `none`.
- **Durum zinciri.** Durumun etiketi zaten tanımdadır. Duruma isteğe bağlı `tone` alanı eklenir; verilmezse `none` sayılır.

### 4. Satır seçimi ve satır işlemleri

Tabloda iki ayrı seçim vardır: hücre aralığı (toplu düzenleme için) ve satır seçimi (satır başındaki kutuyla). Görünümdeki `actions` satır seçimine uygulanır ve en az bir satır seçiliyken araç çubuğunun yerini alan toplu seçim çubuğunda görünür. Bu motorun davranışıdır; şemada değişiklik gerektirmez.

Satır seçimi Faz 1'dedir (İş 6). `actions` elle tetiklenen kurallardır ve kurallarla birlikte Faz 2'de çalışır; Faz 1'de toplu seçim çubuğu yalnız toplu atama, dışa aktarma ve silmeyi taşır.

### 5. Adım formu, iş akışının modülüne aittir

Bir iş akışı adımının `form` görünümü, iş akışıyla aynı modüle ait olmak zorundadır. Doğrulayıcı bunu denetler. Kaynak muayenesi akışının formları Weld log modülünden Saha muayeneleri modülüne taşınır.

### 6. Gönderen ve onaylayan hesaptan gelir

Bir adımı kimin gönderdiği ve kimin onayladığı elle yazılmaz ve seçilmez. Kullanıcı kendi hesabıyla girer; motor gönderimi, onayı ve reddi oturumdaki hesaba yazar. Adım formlarında kişiyi adlandıran alan bulunmaz; ekranda gönderen ve onaylayan yalnız bilgi olarak görünür.

Motor, her muayene akışı adımı için kayda dört salt okunur alan ekler: `<adım>_submitted_by`, `<adım>_submitted_at`, `<adım>_approved_by`, `<adım>_approved_at`. Bunlar adım olaylarından türetilir, tabloda sütun ve süzgeç olarak kullanılabilir, elle ya da içe aktarmayla değiştirilemez. Tanımda aynı adla alan yazılırsa doğrulayıcı hata verir (iş akışının durum alanında olduğu gibi).

Pakette bugün elle doldurulan inspektör ya da onaylayan alanları kaldırılır; görünümler motorun alanlarını kullanır.

### 7. Disiplin adı

Boru paketinin etiketi "Boru" / "Piping" olur (önceki: "Boru ve kaynak"). Disiplin seçicide ve sol menü grubunda bu ad görünür.

## Gerekçe

- Yetki hesaba bağlıdır; ad elle yazılabilseydi kayıttaki kişi ile işlemi yapan hesap ayrışabilirdi ve "gönderen kişi aynı kaydı onaylayamaz" kuralı dolanılabilirdi.
- Kaydın anahtarı her zaman görünür kalır; bu, Excel benzeri bir tabloda satırın hangi kayda ait olduğunu bilmenin tek yoludur.
- `summary`, yöntem eklendikçe büyüyen grupları okunur tutar ve "yöntem eklemek sütunları kendiliğinden ekler" kuralını bozmaz.
- Durum sözcükleri motorun sabit yapı taşlarına (onay, ret) aittir; her pakette yeniden yazılmaları tutarsızlık üretirdi.
- Formun akışla aynı modülde durması, modül çıkarıldığında adımın formsuz kalmasını önler.

## Vazgeçilen seçenekler

| Seçenek | Neden vazgeçildi |
| --- | --- |
| `frozen` sayı olarak kalsın, anahtar sütunları başa taşınsın | Dondurma sütun sırasına bağlı kalır; kullanıcı sütunları yeniden sıraladığında anahtar yine kayar |
| Grupta gösterilecek alanları ve öğeleri ayrı ayrı seçme (`fields`, `items`) | Daha esnek, ama bugün ihtiyaç yok; `summary` tek başına 63 sütun sorununu çözüyor |
| Muayene akışı durum etiketlerini tanımda yazma | Her akışta adım sayısının üç katı etiket; iki dilde tutarlı tutmak zor |

## Etkilenen dosyalar

| Dosya | Değişiklik |
| --- | --- |
| `schema/definition.schema.json` | `frozen` sütun listesi; sütunda grup nesnesi (`group`, `summary`); durum zinciri durumunda `tone` |
| `packages/` | Tabloların `frozen` değerleri; weld log'da NDT grubu `summary` ile; adım formlarının modülü; durum zincirlerinde `tone` |
| `tools/validate.py`, `tools/ownership.py` | `frozen` ve `summary` denetimleri; adım formunun modül denetimi; her biri için bozma testi |
| `docs/03-tanim-semasi.md` | Görünümler ve iş akışları bölümleri |
| `docs/05-faz1-is-listesi.md` | İş 6 kabul ölçütleri: dondurulan anahtar sütunları, grubun daraltılıp genişletilmesi, satır seçimi |
| `docs/07-ekran-taslaklari.md` | Bulgu tablosunda 1, 2, 3, 4 ve 11 kapanır |

## Uygulama notları

- Kaldırılan üç alan: `weld.fitup_inspector`, `weld.weld_inspector`, `ncr.raised_by`. Görünümler, bir şablon ve bir bildirim kuralı artık motorun `fitup_submitted_by`, `welding_submitted_by` ve `open_submitted_by` alanlarını kullanıyor. Hiçbir içe aktarma bu alanlara yazmıyordu.
- Özet alanı grubun her öğesinde bulunmak zorundadır; `only_for` ile sınırlı bir alan özet olamaz.
- Anahtarının yalnız bir kısmı görünümde bulunan tabloda yalnız o kısım dondurulur. Anahtar alanı hiç bulunmayan dört tabloda dondurma yoktur.

## Sonradan karara bağlananlar (20 Aralık 2026)

İkisi de proje sahibince önerildiği gibi onaylandı.

**Madde 6'ya benzeyen alanlar sıradan veri alanı olarak kalır.** Aşağıdaki alanlar hesaptan türetilmez; personel listesine bağlantı ya da elle girilen tarih olarak durur, içe aktarma onlara yazabilir. Gerekçe: eski punch ve uygunsuzluk listeleri kayıpsız yüklenir, bu kişilerin sistemde hesabı olmayabilir (örneğin işveren temsilcisi).

| Alan | Karar öncesi not |
| --- | --- |
| `punch_item.raised_by`, `punch_item.closed_by` | Hesaba değil personel listesine bağlantıdır ve punch içe aktarması "RAISED BY" sütununu buraya yazar; geçmiş verinin yüklenmesi etkilenir |
| `punch_item.raised_date`, `punch_item.closed_date`, `ncr.raised_date` | Gönderim zamanı olabilir, elle girilen olay tarihi de olabilir |
| `isometric.uploaded_by` | Hiçbir form doldurmuyor; büyük olasılıkla yükleyen hesap |
| `qualification.scope_approved_by` | Yeterlilik kaydının iş akışı yok; türetilecek adım yok |

**Yapay zekâ maliyeti dolar olarak gösterilir**, kredi olarak değil. Gerekçe: müşteri gerçek bedeli görür, neye ne ödediğini hesaplamak zorunda kalmaz; mimari doküman da bakiyeyi dolar olarak tanımlıyor. Paketteki `ai_monthly_cap_credits` ayarı hâlâ krediyi kullanıyor; adı ve birimi yapay zekâ işlerinden önce (Faz 3) buna göre düzeltilir.
