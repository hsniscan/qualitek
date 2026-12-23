# 0002: Modül ve paket modeli

Durum: **onaylandı** (18 Aralık 2026). Şema, doküman, paketler ve Python başvuru doğrulayıcısı bu karara göre kodlamadan önce güncellenir; TypeScript'e taşıma İş 1'de kalır.

## Bağlam

Mimari doküman iki söz veriyor: müşteri bir modülü ekler, çıkarır, kopyalar; disiplinler aynı projede yan yana kurulan paketlerdir. Şemanın bugünkü hali ikisini de taşımıyor.

- **Modül yalnız menü etiketidir.** Modül dört şey tutar: etiket, disiplin, kayıt türleri, menü. İş akışları, kurallar, göstergeler, görünümler, içe aktarmalar, şablonlar ve zamanlanmış işler hiçbir modüle ait değildir. Bir modülü çıkarmak ya da kopyalamak için neyin ona ait olduğu hesaplanamaz.
- **Paket diye bir birim yoktur.** `packages/piping.definition.json` eksiksiz bir proje tanımıdır: proje ayarları, on bir rol, ortak modüller ve hava verisi de içindedir. İkinci bir disiplin eklemek iki düz belgeyi elle birleştirmek demektir; sürüm, bağımlılık ve çakışma kuralı tanımlı değildir.
- **Bağımlılıklar yazılı değildir ve yönü yanlıştır.** "Saha muayeneleri" modülünün kendi kayıt türü yoktur, bütünüyle Weld Log'un `weld` kaydı üzerinde çalışır. "Ortak" denen modüller boruya bağlıdır: `ncr` izometriye ve kaynağa, `tasks` boru raporlamasındaki analiz kaydına bağlantı taşır. Bu haliyle ortak modüller boru paketi olmadan kurulamaz.
- **Gezinmenin kuralı yoktur.** NDT'nin sayfaları sol menüde alt menü, Saha Muayeneleri'nin sayfaları sayfa içinde sekmedir. Ortak modüller ekranda disiplin modüllerinden ayırt edilmez.

## Karar

### 1. Üç kavram, üç ayrı iş

| Kavram | Nedir | Nerede durur |
| --- | --- | --- |
| Paket | Kurulabilen ve sürüm taşıyan birim. Bir ya da birkaç modül içerir | `packages/<id>/` |
| Modül | Bir işe ait parçaların sahibi. Menüde bir satırdır | Paketin ve proje tanımının içinde |
| Proje tanımı | Motorun okuduğu tek düz belge. Kurulan paketlerin kopyası ve projenin kendi değişiklikleri | Veri tabanında, sürümlü |

Motor yalnız proje tanımını okur; paketi tanımaz. Paket, kurulum anında proje tanımına **kopyalanır**. Bu, mimarideki "müşteri paketi kopyalayıp değiştirir" ilkesinin karşılığıdır.

### 2. Paket

Paket bir proje tanımı değildir: `project` parçası yoktur, yerine bir başlık taşır.

```json
{
  "package": {
    "id": "piping",
    "version": "1.0.0",
    "label": { "tr": "Boru ve kaynak", "en": "Piping and welding" },
    "kind": "discipline",
    "requires": { "core": "1", "welding": "1" }
  },
  "modules": { … }, "record_types": { … }, "workflows": { … }, "…": "…"
}
```

- `kind` iki değerden biridir: `discipline` (disiplin seçicide görünür; seçicinin yeri karar 0015 ile sol menünün başıdır) ya da `shared` (her disiplinde "Ortak" grubunda görünür). Modüldeki `discipline` alanı kalkar; modül `package` alanıyla paketine bağlanır.
- `requires` kurulumda denetlenir: gereken paket projede yoksa kurulum reddedilir. Paketler arası bağımlılık döngüsüzdür.
- Paketin önerdiği ayarlar, alıcı listeleri, gruplamalar ve roller paketle gelir ve kurulumda proje tanımına eklenir.
- Proje tanımı kurulu paketleri `project.packages` altında kimlik ve sürümle kaydeder.

İlk paketler:

| Paket | Tür | Modüller |
| --- | --- | --- |
| `core` | shared | Gözlem / NCR, Görevler, Saha verisi, analiz arşivi |
| `welding` | shared | Kaynakçı ve WPS, Kaynakçı testi |
| `piping` | discipline | Özet, Weld log, Saha muayeneleri, İzometriler, NDT, Test paketleri, Punch, 3D saha |

### 3. Modül her parçanın sahibidir

Tanımdaki her parça tek bir `module` alanı taşır: kayıt türü, seçim listesi, iş akışı, kural, gösterge, görünüm, içe aktarma, şablon, zamanlanmış iş, dış veri kaynağı, 3D katmanı, ayar. Roller modüle ait değildir; proje tanımının `roles` parçasında durur ve geldikleri paketi `package` alanında taşır.

Modülün kendisi şuna iner:

```json
"ndt": {
  "label": { "tr": "NDT", "en": "NDT" },
  "package": "piping",
  "order": 5,
  "requires": ["weld_log", "welding_resources"],
  "menu": ["ndt_requests_grid", "ndt_backlog", "ndt_reports_grid", "ndt_rules_grid", "penalty_grid"]
}
```

Modüldeki `record_types` listesi kalkar; sahiplik parçanın kendi `module` alanından okunur. Aynı bilgi iki yerde durmaz.

### 4. Atıf kuralı

Bir parça yalnız kendi modülündeki ya da modülünün `requires` listesindeki modüllerin parçalarına atıf yapabilir. Doğrulayıcı bunu denetler.

- Aynı paketin modülleri birbirini karşılıklı gerektirebilir (Weld log ile NDT gerçekte böyledir).
- Paket sınırını aşan atıf yalnız paketin `requires` yönünde olur. `core`, `piping`'e atıf yapamaz.

Bugünkü iki ters bağımlılık şöyle düzelir:

- Analiz arşivi kayıt türü boru raporlamasından `core`'a taşınır; görevler ona orada bağlanır.
- NCR'nin izometri ve kaynak bağlantıları `core`'dan çıkar. Boru paketi bu alanları NCR'ye **ekler**. Bunun için şemaya tek bir yeni yapı gelir: bir modül, gerektirdiği bir modülün kayıt türüne alan ekleyebilir (`extend_record_types`). Yalnız ekleme yapılır; var olan alan değiştirilemez ya da kaldırılamaz.

### 5. Kimlikler

Kimlikler proje tanımının içinde benzersizdir ve önek taşımaz (`weld`, `piping.weld` değil). Kurulumda çakışan kimlik varsa kurulum reddedilir. Müşterinin kopyaladığı modülün parçaları yeni kimlik alır.

### 6. Modül ve paket işlemleri

| İşlem | Nasıl hesaplanır |
| --- | --- |
| Paket kur | `requires` ve kimlik çakışması denetlenir; parçalar proje tanımına tek yama olarak eklenir |
| Modül çıkar | `module` alanı o modül olan bütün parçalar arşive alınır. Başka bir modül onu gerektiriyorsa reddedilir. Veri silinmez |
| Modül kopyala | Modülün parçaları yeni kimliklerle çoğaltılır; iç atıflar yeni kimliklere çevrilir |
| Paket dışa aktar | Paketin modüllerine ait parçalar ve başlık tek dosyaya yazılır |

Hepsi tanım yamasıdır: doğrulayıcıdan geçer, sürüm olur, geri alınır.

Paketin yeni sürümünü kurulu bir projeye taşımak bu kararın kapsamında değildir; `docs/bekleme-listesi.md` dosyasına eklenir.

### 7. Gezinme

- Disiplin seçici: kurulu ve kişiye en az bir modülü açık `discipline` paketleri. Ekranda "İş kolu" yazar; sol menünün başındadır, tek paketse yalnız adı görünür (karar 0015, karar 0017 §5).
- Sol menü yalnız projenin içindedir: modüller iki grup halinde, altlarında çizgiyle ayrılmış projenin yönetimi ("Kişiler ve davet", "Roller", "Proje ayarları"). Üstte seçili disiplinin modülleri, altta "Ortak" başlığıyla `shared` paketlerin modülleri.
- Modülün görünümleri her zaman sayfa içinde sekmedir. Sol menüde alt menü olmaz; şemadaki alt menü nesnesi kaldırılır ve `menu` düz bir görünüm listesi olur.
- Menüde olmayan görünümler (formlar, detaylar) yine bir modüle aittir ve başka görünümlerden açılır.

### 8. Paketin yazımı

Paket kaynakta modül başına bir dosyadır; derleme bunları tek pakette birleştirir.

```
packages/
  core/      package.json  ncr.json  tasks.json  site_data.json
  welding/   package.json  welding_resources.json  wpqt.json
  piping/    package.json  weld_log.json  inspections.json  ndt.json  …
```

135 KB'lık tek üreteç (`tools/build_piping.py`) yerine modül dosyaları geçerli kaynak olur.

## Gerekçe

- Motor tek düz belge okumaya devam eder; yama uygulayıcı, doğrulayıcı ve yapay zekâ için hiçbir şey karmaşıklaşmaz. Paket yalnız kurulum anında vardır.
- `module` alanı tek ve zorunlu olduğu için modül çıkarma, kopyalama ve dışa aktarma birer süzme işlemine iner.
- Atıf kuralı ortak modüllerin gerçekten ortak kalmasını doğrulayıcıya bağlar; tank ya da çelik paketi yazılırken boruya gizli bağımlılık oluşamaz.
- Gezinmedeki tek kural, ekran tasarımını bir kabuk ve görünüm tipi şablonlarına indirir.

## Vazgeçilen seçenekler

| Seçenek | Neden vazgeçildi |
| --- | --- |
| Proje tanımı pakete canlı atıf yapar, üstüne yalnız farkları yazar | Paket güncellemesi kendiliğinden gelir, ama motor her okumada katmanları çözmek zorunda kalır, yamalar karmaşıklaşır ve bir paket güncellemesi müşterinin projesini habersiz bozabilir |
| Modül bütün parçalarını liste olarak tutar | Sahiplik iki yerde yazılır; bugünkü `record_types` listesinin sorununu yedi parçaya yayar |
| Kimliklerde paket öneki (`piping.weld`) | Nokta alan yolu ayracıdır (`wps.status`, `rt.result`); önek her koşulu ve formülü uzatır ve yol sözdizimiyle karışır |
| Kaynakçı ve WPS'in `core` içinde kalması | Kaynak işi olmayan disiplinler (elektrik, boya) için gereksiz modül taşınır; bekleme listesindeki WPS ve WPQR paketi de ayrı bir pakettir |

## Etkilenen dosyalar

| Dosya | Değişiklik |
| --- | --- |
| `schema/definition.schema.json` | `module` alanı, modülde `package` ve `requires`, `project.packages`, `extend_record_types`, paket başlığı; `discipline`, modüldeki `record_types` ve alt menü kalkar |
| `docs/03-tanim-semasi.md` | "Modüller" bölümü yeniden yazılır; yeni "Paketler" bölümü |
| `docs/01-mimari.md` | "Modül kavramı" ve "Hazır paket" paragrafları |
| `packages/` | Boru paketi üç pakete ve modül dosyalarına bölünür |
| `tools/validate.py` | Sahiplik, atıf kuralı, paket bağımlılığı ve kimlik çakışması denetimleri; her biri için bozma testi |
| `docs/05-faz1-is-listesi.md` | İş 1'e bu maddeler, İş 3'e "paket kurulumu tek yamadır" kabul ölçütü |
| `docs/07-ekran-taslaklari.md` | Gezinme kuralı; taslaklar yeniden çizilir |
| `docs/bekleme-listesi.md` | Kurulu projede paket sürümü yükseltme |

## Onayla kapanan sorular

1. **Paket sayısı:** üç paket (`core`, `welding`, `piping`).
2. **Roller:** her paket kendi rollerini önerir. Bir rol tek bir pakete aittir.

## Kesinleşen ayrıntılar

Bunlar kararın uygulanabilmesi için gereken en küçük eklemelerdir. `extend_record_types` ve `extend_roles` yalnız paket dosyasında ve kurulum anında vardır. Birleştirilmiş proje tanımında motor düz alanlar ve düz roller görür; görünümlerde eklenen alanlar ayrı bir `extensions` listesinde durur.

| Konu | Karar |
| --- | --- |
| `project.packages` | Kimlikten nesneye eşleme: `{ "piping": { "version": "1.0.0", "kind": "discipline", "label": { … }, "requires": { "core": "1", "welding": "1" } } }`. Motor paketi tanımadığı için disiplin seçicinin ihtiyacı olan tür ve etiket burada durur |
| `module` taşıyan parçalar | Kayıt türü, seçim listesi, iş akışı, muayene planı satırı, kural, gösterge, görünüm, içe aktarma, şablon, zamanlanmış iş, dış veri kaynağı, 3D kaynağı ve katmanı, `project.settings`, `project.groupings` ve `project.lists` öğeleri |
| Proje düzeyinde kalanlar | Proje adı, diller, taraflar, 3D `origin` ve `ground`. Bunlar pakette değil proje iskeletinde durur |
| Alan düzeyinde sahiplik | Başka modülün eklediği alan kendi `module` alanını taşır; taşımayan alan kayıt türünün modülüne aittir. Atıf kuralı alanın kendi modülüne göre sınanır |
| `extend_record_types` | Paket dosyasında liste: `{ record_type, module, fields, add_to_views }`. `add_to_views`, eklenen alanların sonuna ekleneceği görünümleri sayar (tabloda sütun, formda ve detayda modül etiketli bölüm) |
| `add_to_filters` | `extend_record_types` satırında isteğe bağlı liste: eklenen alanların süzgeç olarak da ekleneceği tablo görünümleri. Buradaki her görünüm `add_to_views` içinde de bulunmalıdır |
| Görünümde eklemenin yeri | Birleştirilmiş tanımda eklenen alanlar görünümün kendi sütunlarına karıştırılmaz; görünümün `extensions` listesine yazılır: `{ module, fields, filters }`. Motor tabloda bunları sona sütun olarak, formda ve detayda modül etiketli bölüm olarak çizer. Görünümün kendi içeriği (sütun, süzgeç, koşul, bölüm) yalnız kendi modülünün atıf kuralına tabidir; istisna yoktur. Modül çıkarılınca `extensions` içindeki satırı da çıkar |
| Rol yetkilerinin sahibi | Roldeki bir yetki (modül, kayıt türü, gizli alan) hedefine aittir, role değil. Rol, kurulu her modül için yetki taşıyabilir; yetki atıf kuralına tabi değildir. Modül çıkarılınca o modüle ve kayıt türlerine verilmiş yetkiler de çıkar. Proje yöneticisinin rol ekranından her modül için yetki verebilmesi bunu gerektirir |
| `project.packages` içinde `requires` | Her kurulu paketin `requires` eşlemesi de burada durur: `{ version, kind, label, requires }`. Paket yönü birleştirilmiş tanımda yalnız böyle denetlenebilir |
| Menü | Menüye yalnız tablo, kuyruk, pano, matris ve sahne görünümleri girer; form ve detay giremez |
| Eklemeyle taşınamayan görünüm | Ekleme yalnız sütun, bölüm ve süzgeç ekler. İçeriğinin çoğu başka paketin verisine dayanan görünüm o pakete aittir (kaynakçı kartı `piping`'dedir, çünkü kartları weld log göstergeleridir) |
| Uygulamada rollerin dağılımı | Bir rol, ona atıf yapan en alttaki pakette durmak zorundadır. NCR ve görev akışları dokuz role atıf yaptığı için dokuzu `core`'dadır; NDT firması `welding`'de, işveren saha ve devreye alma `piping`'dedir |
| Analiz arşivi | `core` içinde ayrı bir modüldür (`analysis`) |
| `extend_roles` | Paket dosyasında liste: `{ role, modules, records, hidden_fields }`. Bir paket, gerektirdiği paketin rolüne yalnız kendi modülleri ve kayıt türleri için yetki ekler; var olan yetkiyi daraltamaz. Bu sınır paket dosyası içindir; kurulu projede rol her modül için yetki taşıyabilir ("Rol yetkilerinin sahibi" satırı) |
| Atıfın yönü | Ayar ve seçim listesi atıfları da atıf kuralına tabidir: sahibi olan modül gerektirilen modüller arasında olmalıdır |
| Rolün sahibi | Rol modüle değil pakete aittir ve tek bir `package` alanı taşır. Bir parça, kendi paketinin ya da paketinin gerektirdiği paketlerin rollerine atıf yapabilir |
| `requires` sürümü | Paket `requires` değeri ana sürüm numarasıdır (`"core": "1"`, 1.x.y sürümlerinin hepsini kabul eder). Modül `requires` yalnız kimlik listesidir |
| Modül sırası | Modül, menüdeki yerini belirleyen isteğe bağlı `order` sayısını taşır |
| Eklemenin sahibi | `extend_record_types` satırındaki `module`, eklenen alanların sahibi olan modüldür ve ekleyen paketin modülü olmak zorundadır |
| Proje iskeleti | `packages/example.project.json`: ad, diller, nötr taraflar, 3D zemin yer tutucusu ve kurulacak paketlerin listesi |
| Birleştirme aracı | `tools/compose.py`: iskeleti ve paketleri okur, tek proje tanımı üretir (`packages/_build/example.definition.json`). Üretilen dosya kaynak değildir, her an yeniden üretilir |
| Eski dosyalar | `packages/piping.definition.json` ve `tools/build_piping.py`, yeni yapı eski tanımla karşılaştırılıp doğrulanana kadar yerinde kaldı. Denklik iki bağımsız karşılaştırmayla doğrulandıktan sonra 18 Aralık 2026'da kaldırıldı |
