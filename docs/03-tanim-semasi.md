# Qualitek tanım şeması

Dec 18, 2026 · @Hasan Basri İşcan

## Amaç

Tanım şeması, bir Qualitek projesinin yapısını tarif eden belgenin kurallarıdır: hangi parçalar yazılabilir, her parça hangi alanları taşır ve motor bunları nasıl yorumlar. Müşterinin ekranda ya da yapay zekâyla yaptığı her düzenleme, bu şemaya uyan bir tanım değişikliğidir.

Bu doküman üç okuyucu içindir: motoru yazan geliştirici, hazır paketleri (boru, tank, çelik) hazırlayan kişi ve tanımı düzenleyen yapay zekâ. Yapay zekâya verilecek talimat bu dokümandan türetilir.

**Okuma kuralları**

- Kod içindeki adlar İngilizce ve küçük harflidir (`record_types`, `weld_no`). Kullanıcının gördüğü her ad, Türkçe ve İngilizce etiket olarak ayrıca tutulur.
- Her parçanın değişmeyen bir kimliği (`id`) vardır. Etiket değişebilir, kimlik değişmez; veri kimliğe bağlıdır.
- Bir nesnenin anahtar sırası hiçbir şey ifade etmez; veri tabanı anahtarları kendi sırasıyla saklar. Sıra gereken yerde dizi (`menu`, `columns`, `frozen`, `sections`) ya da açık bir sıra alanı (`order`) kullanılır (karar 0012 §11).
- Örnekler kısaltılmıştır; `…` atlanan kısmı gösterir.
- Gereksinim kimlikleri (WL-1, ND-8 gibi) gereksinim listesine atıftır.

## Tanımın genel yapısı

Bir proje tanımı on dört üst düzey parçadan oluşan tek bir belgedir. Parçalar birbirine kimlikle atıf yapar; hiçbir bilgi iki yerde yazılmaz. Motor yalnız bu düz belgeyi okur; paketler kurulum anında bu belgeye kopyalanır ("Paketler" bölümü).

```json
{
  "schema_version": 1,
  "project":      { "name": "…", "languages": ["tr", "en"], "parties": [ … ], "packages": { … }, "settings": { … } },
  "modules":      { … },
  "option_lists": { … },
  "record_types": { … },
  "workflows":    { … },
  "rules":        [ … ],
  "metrics":      { … },
  "views":        { … },
  "imports":      { … },
  "templates":    { … },
  "scene":        { "sources": [ … ], "layers": [ … ] },
  "roles":        { … },
  "schedules":    [ … ],
  "data_sources": [ … ]
}
```

| Parça | Ne tutar | Bölüm |
| --- | --- | --- |
| `project` | Proje adı, diller, taraflar (firmalar), kurulu paketler ve adlandırılmış ayarlar | Bu bölüm |
| `modules` | Parçaların sahibi olan modüller; her biri menüde bir satırdır | Bu bölüm |
| `option_lists` | Seçim listeleri: kaynak tipleri, NDT yöntemleri, ret nedenleri | Kayıt türleri |
| `record_types` | Tablolar ve alanları | Kayıt türleri |
| `workflows` | Onay akışları ve durum zincirleri | İş akışları |
| `rules` | Otomatik işlemler ve denetimler | Kurallar |
| `metrics` | Göstergeler | Göstergeler |
| `views` | Liste, form, pano ve diğer ekranlar | Görünümler |
| `imports` | Excel içe aktarma eşleştirmeleri | İçe aktarma ve şablonlar |
| `templates` | Belge kalıpları ve paket çıktılar | İçe aktarma ve şablonlar |
| `scene` | 3D geometri kaynakları ve renk katmanları | 3D |
| `roles` | Proje rolleri ve yetkileri | Roller |
| `schedules` | Zamanlanmış işler | Zamanlanmış işler |
| `data_sources` | Dışarıdan gelen veri, örneğin hava durumu | Zamanlanmış işler |

**Sahiplik.** `project`, `modules` ve `roles` dışındaki parçaların her öğesi (muayene planı satırları, 3D kaynakları ve katmanları dahil) tek bir `module` alanı taşır ve o modüle aittir. Roller modüle ait değildir: birleştirilmiş tanımda proje düzeyindeki `roles` parçasında tanımlanır ve her rol geldiği paketi tek bir `package` alanında taşır. `project.settings`, `project.groupings` ve `project.lists` öğeleri de `module` taşır. Proje adı, diller, taraflar ve 3D `origin` ile `ground` hiçbir modüle ait değildir; proje iskeletinde durur.

**Kurulu paketler.** `project.packages` projede kurulu paketleri kimliğe göre kaydeder: `{ version, kind, label, requires }`. Motor paketi tanımadığı için disiplin seçicinin ihtiyacı olan tür ve etiket burada durur. Paket yönündeki atıf kuralı birleştirilmiş tanımda yalnız buradaki `requires` ile denetlenebilir.

```json
"packages": {
  "piping": { "version": "1.0.0", "kind": "discipline", "label": { "tr": "Boru", "en": "Piping" },
              "requires": { "core": "1", "welding": "1" } },
  "core":   { "version": "1.0.0", "kind": "shared", "label": { … }, "requires": {} }
}
```

**Taraflar.** `project.parties` projedeki firmaları ve rollerini sayar (ana yüklenici, taşeron, işveren, üçüncü taraf). Kayıtlar tarafa bağlanır; roller “yalnız kendi tarafının kayıtları” diye kısıtlanabilir. **Kurulu bir projede geçerli kaynak bu liste değil `party` tablosudur** (karar 0013 §4): sunucu `project.parties` listesini yazmaz ve okumaz, şema alanı zorunlu tuttuğu için boş dizi olarak kalır. Taraf eklemek kural değişikliği değil günlük veridir. `packages/example.project.json` içindeki taraflar yalnız örnek iskelettir.

**Ayarlar.** `project.settings`, kurallarda ve göstergelerde adıyla kullanılan değerlerdir. Mühendisin tercihine bağlı her eşik burada durur ve ayar ekranından değişir; kural ya da gösterge yeniden yazılmaz.

```json
"settings": {
  "reject_rate_length_threshold_inch": { "label": { "tr": "Boy hesabına geçiş çapı" }, "type": "number", "value": 24 },
  "penalty_welds_per_reject":          { "label": { "tr": "Ret başına ceza kaynağı" }, "type": "number", "value": 2 }
}
```

**Modüller.** Modül, bir işe ait parçaların sahibidir ve sol menüde bir satır olarak görünür. Modül kendi parçalarını listelemez; sahiplik her parçanın kendi `module` alanından okunur, böylece aynı bilgi iki yerde durmaz. Modül bir pakete aittir ve diğer modüllere yalnız `requires` listesi üzerinden bağlanır.

```json
"modules": {
  "ndt": {
    "label": { "tr": "NDT", "en": "NDT" },
    "package": "piping",
    "order": …,
    "requires": ["weld_log", "welding_resources"],
    "menu": ["ndt_requests_grid", "ndt_backlog", "ndt_reports_grid", "ndt_rules_grid", "penalty_grid"]
  }
}
```

| Özellik | Anlamı |
| --- | --- |
| `package` | Modülün geldiği paket |
| `order` | İsteğe bağlı sayı; modülün sol menüdeki yeri |
| `requires` | Bu modülün parçalarının atıf yapabileceği diğer modüllerin kimlik listesi ("Paketler" bölümündeki atıf kuralı). Sürüm taşımaz |
| `menu` | Modül sayfasında sekme olarak açılan görünümler, sırayla. Düz bir listedir; alt menü yoktur. Menüye yalnız `grid`, `queue`, `dashboard`, `matrix` ve `scene` görünümleri girer |

Form ve detay görünümleri menüye giremez; bunlar da bir modüle aittir ve başka görünümlerden açılır. Birden çok disiplinin kullandığı kayıt türleri (kaynakçı, WPS, uygunsuzluk, görev) `shared` türündeki paketlerin (`core`, `welding`) modüllerinde durur.

**Gezinme.** Kurulu `discipline` paketleri sol menünün başındaki disiplin seçiciden seçilir. Menüde yalnız modüller vardır, iki grup halinde: üstte seçili disiplinin modülleri, altta "Ortak" başlığıyla `shared` paketlerin modülleri. Modülün görünümleri her zaman sayfa içinde sekmedir.

## Paketler

Paket, kurulabilen ve sürüm taşıyan birimdir; bir ya da birkaç modül içerir. Paket bir proje tanımı değildir. Motor paketi tanımaz; paket kurulum anında proje tanımına kopyalanır ve müşteri kopyayı değiştirir. Kararın gerekçesi `docs/kararlar/0002-modul-ve-paket-modeli.md` dosyasındadır.

**Başlık.** Paket `project` parçası taşımaz, yerine `package` başlığı taşır. Diğer parçalar proje tanımındakiyle aynı biçimdedir. Paket dosyasının biçimi `schema/package.schema.json` dosyasındadır.

```json
{
  "package": {
    "id": "piping",
    "version": "1.0.0",
    "label": { "tr": "Boru", "en": "Piping" },
    "kind": "discipline",
    "requires": { "core": "1", "welding": "1" }
  },
  "modules": { … }, "record_types": { … }, "workflows": { … }, "…": "…"
}
```

| Özellik | Anlamı |
| --- | --- |
| `id` | Paket kimliği |
| `version` | Paket sürümü |
| `kind` | `discipline`: sol menünün başındaki disiplin seçicide görünür. `shared`: her disiplinde sol menünün "Ortak" grubunda görünür |
| `requires` | Bu paketin kurulabilmesi için projede bulunması gereken paketler ve ana sürümleri. Paketler arası bağımlılık döngüsüzdür |

Paketin önerdiği ayarlar, alıcı listeleri, gruplamalar ve roller paketle gelir. Her paket kendi rollerini önerir; bir rol tek bir pakete aittir ve `package` alanında onu taşır. Bir rol, ona atıf yapan en alttaki pakette durmak zorundadır.

**İlk paketler**

| Paket | Tür | Modüller |
| --- | --- | --- |
| `core` | shared | Gözlem / NCR, Görevler, Saha verisi, Analiz arşivi (`analysis`, ayrı modül) |
| `welding` | shared | Kaynakçı ve WPS, Kaynakçı testi |
| `piping` | discipline | Özet, Weld log, Saha muayeneleri, İzometriler, NDT, Test paketleri, Punch, 3D saha |

**Kurulum.** Paket kurulumu tek bir tanım yamasıdır. Önce `requires` ve kimlik çakışması denetlenir: gereken paket projede yoksa ya da paketin bir kimliği projede zaten varsa kurulum reddedilir. Sonra paketin parçaları proje tanımına eklenir, paket `project.packages` altına yazılır ve sonuç doğrulayıcıdan geçer.

**Kimlikler.** Kimlikler proje tanımının içinde benzersizdir ve önek taşımaz (`weld`, `piping.weld` değil).

**Başka paketin parçalarına ekleme.** Bir paket, gerektirdiği paketin kayıt türlerine ve rollerine yalnız ekleme yapabilir. Bunun için iki yapı vardır; ikisi de yalnız paket dosyasında ve kurulum anında vardır. Birleştirilmiş proje tanımında motor düz alanlar ve düz roller görür; görünümlerde eklenen alanlar ayrı bir `extensions` listesinde durur.

| Yapı | Biçim | Ne yapar |
| --- | --- | --- |
| `extend_record_types` | Liste: `{ record_type, module, fields, party_access, add_to_views, add_to_filters }`; `fields` ya da `party_access`'ten en az biri | Kayıt türüne alan ve firma kapsamı yolu ekler. Var olan alan ya da yol değiştirilemez, kaldırılamaz. `module`, eklenenlerin sahibi olan modüldür ve ekleyen paketin modülü olmak zorundadır. `party_access` içinde yalnız `via` olabilir; yollar türün listesinin sonuna eklenir ve her biri birleştirilmiş tanımda ekleyen modülü `module` alanında taşır ("Firma kapsamı"). `add_to_views`, eklenen alanların ekleneceği görünümleri sayar: tabloda sonda sütun, formda ve detayda modül etiketli bölüm. İsteğe bağlı `add_to_filters`, alanların süzgeç olarak da ekleneceği tablo görünümlerini sayar |
| `extend_roles` | Liste: `{ role, modules, records, hidden_fields, readonly_fields, visible_fields }` | Role yalnız eklenen paketin kendi modülleri, kayıt türleri ve alanları için yetki ekler. Var olan yetkiyi daraltamaz: `visible_fields` listesini bir türde yalnız role o türün `read` yetkisini veren paket açar, ötekiler açılmış listeye kendi alanlarını ekler. Motorun alanı da listeye yazılabilir; durum, "kimde" (`held_by`) ve adım alanlarının sahibi akışın modülü, ötekilerin sahibi türün modülüdür |

Boru paketi NCR'ye izometri ve kaynak bağlantılarını böyle ekler; `core` boruya atıf yapmaz.

**Görünümde eklemenin yeri.** Birleştirilmiş tanımda eklenen alanlar görünümün kendi sütunlarına karıştırılmaz; görünümün `extensions` listesine yazılır: `{ module, fields, filters }`. Motor tabloda bunları sona sütun olarak, formda ve detayda modül etiketli bölüm olarak çizer. Görünümün kendi içeriği (sütun, süzgeç, koşul, bölüm) yalnız kendi modülünün atıf kuralına tabidir; istisna yoktur. Modül çıkarılınca `extensions` içindeki satırı da çıkar.

**Eklemeyle taşınamayan görünüm.** Ekleme yalnız sütun, bölüm ve süzgeç ekler. İçeriğinin çoğu başka paketin verisine dayanan görünüm o pakete aittir: kaynakçı kartı `piping`'dedir, çünkü kartları weld log göstergeleridir.

**Alan düzeyinde sahiplik.** Başka modülün eklediği alan kendi `module` alanını taşır. `module` taşımayan alan kayıt türünün modülüne aittir. Firma kapsamının yolları (`party_access.via`) da böyledir: başka modülün eklediği yol kendi `module` değerini taşır ve kendi modülünün atıf kuralına uyar.

**Atıf kuralı.** Bir parça yalnız kendi modülündeki ya da modülünün `requires` listesindeki modüllerin parçalarına atıf yapabilir. Alan için kendi modülü esas alınır. Doğrulayıcı bu kuralı denetler.

- Aynı paketin modülleri birbirini karşılıklı gerektirebilir (Weld log ile NDT böyledir).
- Paket sınırını aşan atıf yalnız paketin `requires` yönünde olur. `core`, `piping`'e atıf yapamaz.
- Ayar ve seçim listesi atıfları da bu kurala tabidir: sahibi olan modül gerektirilen modüller arasında olmalıdır.
- Rol modüle değil pakete aittir ve tek bir `package` alanı taşır. Bir parça, kendi paketinin ya da paketinin gerektirdiği paketlerin rollerine atıf yapabilir.
- Paket `requires` değeri ana sürüm numarasıdır: `"core": "1"`, 1.x.y sürümlerinin hepsini kabul eder.
- Roldeki bir yetki (modül, kayıt türü, alan listesi) role değil hedefine aittir ve atıf kuralına tabi değildir. Rol, kurulu her modül için yetki taşıyabilir; proje yöneticisi rol ekranından her modül için yetki verebilir. Modül çıkarılınca o modüle ve kayıt türlerine verilmiş yetkiler de çıkar.

**Modül ve paket işlemleri**

| İşlem | Nasıl hesaplanır |
| --- | --- |
| Paket kur | `requires` ve kimlik çakışması denetlenir; parçalar proje tanımına tek yama olarak eklenir |
| Modül çıkar | `module` alanı o modül olan bütün parçalar arşive alınır. Başka bir modül onu gerektiriyorsa reddedilir. Veri silinmez |
| Modül kopyala | Modülün parçaları yeni kimliklerle çoğaltılır; iç atıflar yeni kimliklere çevrilir |
| Paket dışa aktar | Paketin modüllerine ait parçalar ve başlık tek dosyaya yazılır |

Hepsi tanım yamasıdır: doğrulayıcıdan geçer, sürüm olur, geri alınır. Kurulu bir projede paketi yeni sürüme yükseltmek bu kapsamda değildir; bekleme listesindedir.

**Kaynak düzeni.** Paket kaynakta modül başına bir JSON dosyası ve bir `package.json` başlığıdır: `packages/<id>/`. Proje iskeleti `packages/example.project.json` ad, diller, nötr taraflar, 3D zemin yer tutucusu ve kurulacak paketlerin listesini tutar. `tools/compose.py` iskeleti ve paketleri okuyup tek proje tanımı üretir (`packages/_build/example.definition.json`); üretilen dosya kaynak değildir, her an yeniden üretilir.
## Kayıt türleri ve alanlar

Kayıt türü bir tablodur; alanları aşağıdaki tiplerden biridir (tasarım sınavından sonra iki tip daha eklendi: table ve range). Motor her kayıt türü için liste, form, geçmiş ve Excel aktarımını kendiliğinden üretir.

```json
"record_types": {
  "weld": {
    "label": { "tr": "Kaynak", "en": "Weld" },
    "key": ["iso", "spool_no", "weld_no"],
    "key_history": true,
    "party_field": "company",
    "fields": {
      "iso":       { "type": "link", "to": "isometric", "required": true },
      "spool_no":  { "type": "text" },
      "weld_no":   { "type": "text", "required": true },
      "weld_type": { "type": "choice", "options": "weld_types" },
      "size_inch": { "type": "number", "unit": "in", "decimals": 2 },
      "location":  { "type": "choice", "options": "shop_field" },
      "welders":   { "type": "link", "to": "welder", "many": true, "max": 4, "slots": true },
      "wps":       { "type": "link", "to": "wps" },
      "company":   { "type": "party" }
    },
    "field_groups": { … },
    "measures": { "inch_dia": "size_inch", "joint": 1 }
  }
}
```

**Alan tipleri**

| Tip | Ne tutar | Ek özellikler |
| --- | --- | --- |
| `text`, `long_text` | Kısa ve uzun metin | `pattern` (biçim denetimi) |
| `number` | Sayı | `unit`, `decimals`, `min`, `max` |
| `date`, `datetime` | Tarih, tarih ve saat | Yalnız `date`: `happened` (yapılmış işin tarihi) |
| `boolean` | Evet ya da hayır |  |
| `choice` | Seçim listesinden bir ya da (`many`) birkaç değer | `options` (liste kimliği) |
| `link` | Başka bir kayıt türüne bağlantı | `to`, `many`, `max`, `slots` (sıralı yer), `through` (bağın ek alanları) |
| `user` | Proje kullanıcısı | `roles` (seçilebilecek roller) |
| `party` | Proje tarafı (firma) |  |
| `file`, `photo` | Dosya, fotoğraf | `many`, `accept` |
| `sequence` | Otomatik numara | `pattern`, örneğin `OBS-{0000}` |
| `computed` | Aynı kaydın alanlarından hesaplanan değer | `formula` |
| `rollup` | Bağlı kayıtlardan toplanan değer | Sonraki bölüm |
| `drawing` | Çizim alanı (kaynak ağzı, paso) | İlk sürümde yok; tip ayrılmıştır |
| `location` | Plan ya da 3D sahnede konum | İlk sürümde yok; tip ayrılmıştır |

Her alan ayrıca şunları taşıyabilir: `label`, `required`, `default`, `visible_when` (koşul), `editable_by` (roller), `replace_by` (roller), `help`, `empty_label`. `default` sabit bir değerdir: `settings.` ile başlayan varsayılanı doğrulayıcı reddeder (`default_is_setting`).

**Dolu değeri kim değiştirir.** `"replace_by": ["qc_engineer"]`, alanda bir değer varken onu değiştirebilen ya da boşaltabilen rolleri sayar (karar 0034 §7). Alanı yazabilen öteki roller yalnız boşken doldurur; boş mu dolu mu diye sunucu yazarken sorar. Yazılmazsa alanı yazabilen herkes değiştirir. Doğrulayıcı boş listeyi, bilinmeyen rolü, `importable` ile birlikte yazılmasını (`replace_by_importable`) ve tablo ya da `through` içindeki alanda yazılmasını (`replace_by_nested`) reddeder. Bu sözü taşıyan alan arşive giremez.

**Birlikte onaylanan alanlar.** Türün `decided_together` sözü, onaylayan için bir bütün olan alanları sayar (karar 0034 §7, 237. karar): `"decided_together": [["vt_date", "vt_report_no", "vt_result"]]`. Birinin gönderilen değeri onaya gidiyorsa aynı istekte gönderilen ötekiler de, yerleri boş olsa bile, onaya gider. Yazılmazsa her alan tek başına onaylanır. Söz bugün yalnız okunur; davranış parça 8-9b iledir. Kuralları:

- Türün kendi alanıdır (`decided_unknown_field`), düz değerdir: metin, sayı, aralık, tarih, evet hayır, seçim (`decided_field_kind`). Alan grubunun içindeki alan yazılamaz.
- Her alan `replace_by` taşır (`decided_without_roles`) ve grubun hepsi aynı rolleri söyler, sırası önemli değildir (`decided_other_roles`): bir grubu bir kişi bütün olarak onaylar.
- Bir alan tek grupta durur (`decided_twice`). Grup en az iki ayrı alandır.

**Projede eklenen alan.** `"custom": true`, alanın bir paketten gelmediğini, tabloyu düzenleyen kişinin eklediğini söyler (karar 0031 §3). Program yazar. Paket dosyasında yer alamaz: birleştirme (`tools/compose.py` ve TypeScript karşılığı) reddeder. Baştan açılan rolde böyle alan gizli başlar. Alan grubuna eklenen alan ayrıca `"order": 1` gibi bir sıra taşır (6b-5): grubun kendi alanlarından sonra, küçük sayı önce gelir. `order` yalnız `custom` alanda ve yalnız alan grubunun içinde yazılır.

**Kaldırılan alan.** Tabloyu düzenleyen kişi bir sütunu kaldırınca alan `fields` içinden türün `archived_fields` bölümüne taşınır (karar 0031 §9). Kayıtlardaki değerleri yerinde kalır; program için alan artık yoktur: yetki, görünüm, menü ve kayıt modeli bu bölümü okumaz. Bölüm yalnız geri getirmek içindir:

```json
"archived_fields": {
  "noi_no": {
    "field": { "type": "text", "label": { "tr": "NOI no", "en": "NOI no" } },
    "places": [
      { "at": ["views", "weld_log_grid", "columns"], "entry": "noi_no", "before": "test_package.test_date", "after": "noi_date" }
    ],
    "roles": { "qc_engineer": { "sees": true, "listed": false, "in": [] } }
  }
}
```

- `field`: alanın tanımı, olduğu gibi. `places`: hangi listeden hangi yazımın çıkarıldığı ve iki yandaki komşusu; `key` yalnız içe aktarmada Excel başlığıdır. `roles`: o gün var olan her rol alanı görüyor muydu (`sees`), rolün o tür için `visible_fields` listesi var mıydı (`listed`), alanı hangi listelerinde yazıyordu (`in`).
- Arşivdeki alan canlı alan gibi denetlenir: seçenek listesi, formülü, koşulu bugün de çözülmelidir. Bu yüzden arşivdeki alanın dayandığı alan kaldırılamaz.
- Kimliği o türde kullanılamaz: canlı alan, alan grubu, grubun öğesi ya da motorun kendi adı olamaz.
- `link` ve `table` alanı, zorunlu alan, `editable_by`, `replace_by` ya da `roles` taşıyan alan arşive giremez.
- `places` ve `roles` içindeki adlar denetlenmez: aylar sonra eskimiş olabilir, ne olacağına geri getiren hesap karar verir.
- Başka modülün eklediği alan arşivde de o modülündür (`module` durur).
- Program yazar. Paket dosyasında yer alamaz: birleştirme reddeder.

**Yapılmış işin tarihi.** `"happened": true`, alanın olup bitmiş bir şeyin gününü tuttuğunu söyler: Weld date, Fit-up date, Test date, Report date. Böyle bir tarihe bugünden sonrası yazılırsa ekran uyarır, değer yine kaydedilir; sunucu reddetmez. Planlanan, hedef ve bitiş günlerinde (NOI date, Due date, Expiry date) ve tahminin de yazıldığı günde (hava kaydı) yazılmaz: işaretsiz tarihte uyarı yoktur. `false` yazılmaz (karar 0024, "24 Aralık 2026'nın iki kararı").

**Boş değerin yazısı.** `empty_label`, alanı boş bırakmanın bir anlamı varsa boş hücrede ve boş kutuda ne yazacağını söyler: kural tablosunun boş ölçütünde "Hepsi". Yalnız görünüştür; değer boş kalır, süzgeç ve arama onu boş sayar.

**Anahtar ve eski adlar.** `key`, kaydı insanların tanıdığı alanlardır ve proje içinde benzersizdir. Anahtarda firma alanı da olabilir: WPS ve PQR'ın anahtarı numara ile sahibidir (`["wps_no", "owner"]`), bu yüzden iki firmanın belgesi aynı numarayı taşıyabilir ve görünen ad firmayı da yazar ("WPS-001 / firma adı"; karar 0020 §2). Motor ayrıca her kayda değişmeyen bir iç kimlik verir; bağlantılar bu iç kimliğe yapılır. Bu sayede revizyonda bir kaynağın numarası değiştiğinde bağlı NDT raporları ve muayeneler kopmaz. `key_history: true` ise eski anahtar değerleri kayıtta saklanır, ekranda “önceki numaralar” olarak görünür ve arama eski numarayı da bulur (IS-7).

**Listede ayırt etmek.** `describe`, bu türün bir kaydı listeden seçilirken numaranın yanında duracak en çok üç alandır: kaynakçıda ad, firma ve durum (`"describe": ["name", "company", "status"]`; karar 0024 §3). Yalnız gösterilir, onlarla aranmaz. Kişiye kapalı alan listede yoktur; türü yalnız bir bağın ucunda gören kişi yalnız numarayı görür. Kuralları:

- Türün kendi alanıdır: metin, sayı, aralık, tarih, evet hayır, seçim, firma ya da otomatik numara. Bağ, hesaplanan değer ve dosya yazılamaz.
- Anahtarın alanı yazılmaz (zaten görünür). Anahtarı olmayan tür `describe` taşıyamaz: kaydı listeden seçilemez.

**Alan grubu.** Aynı alanların bir listenin her öğesi için yinelenmesi tek kez tanımlanır. Aşağıdaki tanım, NDT yöntemleri listesindeki her yöntem için altı alan üretir (`rt.group_rate`, `mt_pt.report` gibi). Listeye yeni bir yöntem eklemek, o yöntemin altı alanını kendiliğinden ekler. NDT oranı (`group_rate`: kaynağın ait olduğu gruptan yüzde kaçına muayene yapılacağı) kayıtta saklanır; talep, rapor ve sonuç ise NDT talebi ile raporundan toplanan değerlerdir (sonraki bölüm): ilişki yalnız talep ve raporda durur.

```json
"field_groups": {
  "ndt": {
    "repeat_over": "ndt_methods",
    "fields": {
      "group_rate":  { "type": "number", "unit": "%" },
      "request":     { "type": "rollup", "from": "ndt_request.welds", "where": { "field": "method", "is": "{method}" },
                       "aggregate": "latest", "field": "request_no", "order_by": "request_date" },
      "report":      { "type": "rollup", "from": "ndt_report.welds", "where": { "field": "method", "is": "{method}" },
                       "aggregate": "latest", "field": "report_no", "order_by": "report_date" },
      "report_date": { "type": "rollup", "from": "ndt_report.welds", "where": { "field": "method", "is": "{method}" },
                       "aggregate": "latest", "field": "report_date", "order_by": "report_date" },
      "result":      { "type": "rollup", "from": "ndt_report.welds", "where": { "field": "method", "is": "{method}" },
                       "aggregate": "latest", "field": "link.result", "order_by": "report_date" },
      "defect":      { "type": "rollup", "from": "ndt_report.welds", "where": { "field": "method", "is": "{method}" },
                       "aggregate": "latest", "field": "link.defect", "order_by": "report_date",
                       "visible_when": { "field": "result", "is": "rej" } }
    }
  }
}
```

**Ölçüler.** `measures`, bu kayıt türünün ilerleme ve toplam hesaplarında sayılabilecek büyüklüklerini adlandırır: adet, inch-dia, tonaj, metraj. Göstergeler ve 3D ilerleme bu adları kullanır.

**Üst kayıt.** Bir kayıt türü `parent` alanıyla kendi türünden ya da başka türden bir üst kayda bağlanabilir (ekipman ve parçaları, tank ve levhaları). Üst kayıt zorunlu değildir; skid üzerindeki tek parça ekipmanın alt kaydı olmaz.

**Firma kapsamı.** `party_field` kaydın sahibi firmayı söyler. Dar kapsamlı bir rolün (`party_scope: "own"` ya da `"assigned"`) bunun dışında hangi kayıtlara ulaştığı `party_access` içinde yazılır (karar 0014, §6 ve §7):

```json
"ndt_report": {
  "party_field": "ndt_company",
  "party_access": {
    "via": [
      { "link": ["welds"], "party": "company", "scopes": ["own"],
        "whole": { "fields": ["report_file"], "link": ["welds"], "party": "company" } },
      { "link": ["welds"], "assigned": true, "scopes": ["assigned"] }
    ]
  }
}
```

Örnek, dosyaları kapalı tutan sıkı biçimdir. Hazır paketlerde NDT raporunun ve test paketi belgesinin dosyası açıktır (kararlar 61, 65, 66); `whole` yalnız montaj taşeronunun gördüğü spool'da kullanılır (karar 0020 §4).

| Özellik | Anlamı |
| --- | --- |
| `field` | İkinci firma alanı: kayıt o firmanındır da (okur ve yazar). Yalnız `own` kapsamda; ikinci firma olmak atanmış olmak değildir |
| `via` | Yalnız okutan yollar. `link` bir ya da iki adımdır: ya varılan kaydın kendi bağlantı alanı (`welds`) ya da ona bakan alan (`weld.wps`). Varılan kayıt bu firmanınsa (`party`: o türün `party_field` ya da `party_access.field` alanı) ya da bu firmaya atanmışsa (`assigned: true`) kayıt açılır; ikisinden tam biri yazılır. `scopes` yolun hangi kapsamlarda çalıştığını sayar ve zorunludur. `assigned: true` yolu yalnız `["assigned"]` alır. `scopes` içinde `assigned` geçen yolda `party` (`whole` içindeki de) yalnız o türün `party_field` alanı olabilir: ikinci firma olmak atanmak değildir |
| `via` içinde `whole` | Bölünemeyen alanlar (dosya): bu yolla açılan kayıtta yalnız kendi `link`'iyle varılan **bütün** kayıtlar bu firmanınsa ya da ona atanmışsa görünür. Varılan kayıt yoksa alan kapalıdır. Aynı kaydı birden çok yol açıyorsa birinde `whole` olmaması ya da şartının sağlanması yeter; hiçbirinde sağlanmıyorsa kapalıdır |
| `shared` | Sahibi (`party_field`), türü `owner_kinds` içinde olan bir tarafsa kayıt sayılan kapsamlarda okunur |
| `assignable` | Kaydın atanabileceği taraf türleri. `assign` yetkisi ve `assigned: true` yolu ancak böyle bir türde anlamlıdır |

Adım yalnız bildirilmiş `link` alanı olabilir: değeri bağ olan toplam ve `parent` bağı adım sayılmaz.

**İki adımlı yol** açılan kayıttan dışarıya doğru yazılır ve ikinci adım birincinin vardığı kayıttan başlar. Örnekte açılan kayıt PQR'dır: ona bakan WPS'e (`wps.pqrs`), oradan o WPS'e bakan kaynağa (`weld.wps`) gidilir; kaynak firmaya atanmışsa PQR açılır. Yol, başka paketin türüne `extend_record_types` ile eklenir, çünkü `welding` paketi `piping`'deki kaynağa bakamaz:

```json
"extend_record_types": [
  { "record_type": "pqr", "module": "weld_log",
    "party_access": { "via": [
      { "link": ["wps.pqrs", "weld.wps"], "assigned": true, "scopes": ["assigned"] }] } }
]
```

**`whole` ile kapanan alandan alan türetilmez.** Kapalı dosya, onu toplayan, hesaba katan ya da `visible_when` koşulunda okuyan başka bir alandan görünürdü; böyle alan hatadır. Tablonun bir sütunu kapanıyorsa tablonun bütününü toplayan alan da öyledir.

**Motorun adları.** `id`, `version`, `created_at`, `created_by`, `updated_at`, `updated_by`, `parent` ve `children` adıyla alan ya da alan grubu bildirilemez. Durum, "kimde" ve adım alanlarının adları da motorundur. İş akışının `state_field` ve `held_by.field` adları bu sekizinden biri olamaz ve birbiriyle aynı olamaz: `version` adını alan durum her role döner, hiçbir rolden gizlenemezdi.

**Kap içinde kap olmaz.** Alan grubunun, tablonun ve bağlantının `through` parçasının içindeki alan tablo ya da `through` taşıyan bağlantı olamaz; ek alansız bağlantı olabilir. Alan listeleri en çok iki parçalı yol yazdığı için daha içteki alan gizlenemez, gizli bir değerden hesaplansa da anlaşılmazdı.

**Seçim listeleri.** `option_lists` her öğe için kimlik, etiket, sıra ve isteğe bağlı renk ile kısa ad (`short`, örneğin "BW") tutar. Kısa ad cümle içinde ve dar yerde kullanılır; yazılmamışsa etiket kullanılır. Öğe silinmez, pasife alınır; eski kayıtlar bozulmaz.

**Projede yazılan liste.** `"custom": true`, listeyi paketin değil, sütun ekleyen kişinin yazdığını söyler (karar 0031, "6b-3'ün tarifi"). Liste yalnız o sütunundur: başka sütuna önerilmez. Etiketi sütunun ilk adıdır ve hiçbir cevapta söylenmez. Program yazar; paket dosyasında yer alamaz, birleştirme (`tools/compose.py` ve TypeScript karşılığı) reddeder.

## Bağlantılar ve toplanan değerler

Bağlantı her zaman iki yönlüdür ve toplanan değer bir bağlantı üzerinden hesaplanır; bu ikisi, modüllerin birbirinin verisini görmesini sağlar.

**Bağlantı.** `link` alanı bir kaydı başka bir kayda bağlar. `many: true` ise çok sayıda kayda bağlanır; böylece bir NDT talebi birçok kaynağı, bir kaynak da birkaç talebi taşıyabilir (ND-5, TP-1). Motor karşı tarafı kendiliğinden kurar: kaynak ekranında “bu kaynağın talepleri” ayrıca tanımlanmadan görünür. Bağlı kayıt silinemez; önce bağlantı kaldırılır ya da kayıt iptal durumuna alınır.

**Sıralı yer.** `slots: true`, çoklu bağlantının öğelerini numaralı yerlere koyar. Kaynakçıda sıra anlam taşır (kök, dolgu, kapak) ve aynı kişi birden çok sırada durabilir:

```json
"welders": { "type": "link", "to": "welder", "many": true, "max": 4, "slots": true }
```

- Yer sayısı `max`, yerlerin numarası 0 ile `max - 1` arasıdır. `alan[i]` i numaralı yerdeki kayıttır: `welders[0]` birinci sıra, `welders[3]` dördüncü sıradır. Yer boşsa değer de boştur; **boş yer kapanmaz**, sonraki sıradaki onun yerine geçmez.
- Bir yerde tek kayıt durur; aynı kayıt birden çok yerde durabilir.
- `slots` olmayan çoklu bağlantıda `alan[i]`, bağlı kayıtların sıradaki i. öğesidir: baştaki çıkarılınca ötekiler öne kayar, aynı kayıt iki kez bağlanamaz (bağın ek alanı yoksa).
- `alan[i]` ve `alan[i].sonrası`; koşulda, süzgeçte ve içe aktarma sütununda her çoklu bağlantıda yazılır. **Gösterilen, sıralanan ve kırılım yapılan yerde** (aşağıdaki "Tek yerin gösterilmesi") yalnız `slots` taşıyan alanda yazılır. Kişinin süzgeci ve bir görünümün hazır süzgeci de onu yalnız orada sorabilir: sırasız bağda numara, kişinin görmediği bağları da sayardı (karar 0019, "5-3b-1'in notları").
- `shares` ve `each` yerlere değil bağlı kayıtlara bakar.

Doğrulayıcının kuralları (iki dilde aynı):

| Kural | Neden |
| --- | --- |
| `slots`, `many: true` ve `max` ister | Kaç yer olduğu bilinmeden boş yer gösterilemez |
| Yalnız kayıt türünün kendi bağlantı alanında (eklenen alan dahil) yazılır; alan grubunun, tablonun ve `through` parçasının içinde yazılamaz | Oradaki alanın yerini gösteren bir yol yazılamaz |
| Yalnız `true` yazılır | Yeri olmayan alan özelliği hiç taşımaz |
| `alan[i]` içinde `i`, `max` değerinden küçüktür | Olmayan yer |
| Alan grubunun öğesi, `children` ve ters geçiş yer numarası almaz (`rt[0].result`, `weld[0].iso`) | Orada sayılacak bağlantı yoktur |
| `slot_labels` yalnız `slots` ile yazılır, sayısı `max` kadardır, iki yer aynı adı taşımaz | Adsız ya da ayırt edilemeyen yer |
| `slot_labels` içinde herhangi iki yer ya bütün dillerde aynı gruptadır ya hiçbirinde; aynı grubun yerleri yan yana numaralı olmak zorunda değildir | "Kök" ile "Kapak"ın ikisi de İngilizcede "Root" olsaydı dört sütun tek başlık altında toplanırdı; projede eklenen yer hep son numarayı alır, "Kök"e üçüncü yer başka türlü eklenemezdi |

**Bağın hücresi.** Bir bağ, hedefini anahtarıyla gösterir ve yazılan metin hedefin anahtarında aranır (karar 0019). Bu yüzden bir türün anahtarı sahada söylenen numara olmalıdır: kaynakçının anahtarı `welder_no` alanıdır ve hücrede "K-014" yazar. `welders[0]` bağın kendisidir, hücresi yazılır; ötesini okuyan sütun (`welders[0].name`) yalnız okunur.

**Yerlerin adları.** `slot_labels`, her yerin adını sırasıyla verir. `group` isteğe bağlıdır ve başlığı iki katlı yapar:

```json
"welders": {
  "type": "link", "to": "welder", "many": true, "max": 4, "slots": true,
  "slot_labels": [
    { "group": { "tr": "Kök", "en": "Root" },  "label": { "tr": "1. kaynakçı", "en": "Welder 1" } },
    { "group": { "tr": "Kök", "en": "Root" },  "label": { "tr": "2. kaynakçı", "en": "Welder 2" } },
    { "group": { "tr": "Kapak", "en": "Cap" }, "label": { "tr": "1. kaynakçı", "en": "Welder 1" } },
    { "group": { "tr": "Kapak", "en": "Cap" }, "label": { "tr": "2. kaynakçı", "en": "Welder 2" } }
  ]
}
```

- Hiç yazılmazsa yerin adı, alanın adı ve birden başlayan numaradır ("Kaynakçılar 1").
- Tek satırlık yerde (form alanı, süzgeç, Excel başlığı, geçmiş, ekran okuyucu) birleşik ad yazılır: "Kök, 1. kaynakçı". Birleştirmeyi yalnız `placeNames` yapar (`libs/definition/src/place-names.ts`); üst başlığı, alt başlığı ve birleşik adı o verir.
- Adlar alanındır, görünümde yinelenmez: sütun tanımında yalnız `welders[0]` yazar, tablo başlığı ve grubu alandan okur.
- **Üst başlık yalnız yan yana duran sütunları kaplar:** aynı alanın, aynı grubun, tabloda birbirini izleyen sütunları. Aralarına başka bir sütun girerse, biri dondurulup öteki kalırsa ya da kişi sütunun yerini değiştirirse üst başlık her parçanın üstünde yeniden yazılır; araya giren sütunun üstüne uzamaz. İki ayrı alanın aynı adlı grupları birleşmez.
- Bağlantının ötesinden okunan sütun (`welders[0].name`) da yerin adını taşır. Bir görünümde aynı yerin birden çok sütunu varsa her birine okunan alanın adı eklenir ("1. kaynakçı, Ad soyad").

**Tek yerin gösterilmesi.** `alan[i]` ve `alan[i].sonrası` şuralarda yazılır:

| Yer | Not |
| --- | --- |
| Tablonun `columns`, `frozen` ve `sort` listesi | `frozen` içindeki sütun `columns` içinde aynı yazımla durur |
| Formun ve ayrıntının bölümleri, ayrıntının `header` listesi | |
| Sıra bekleyen listenin `columns` ve `editable` listesi | |
| Matrisin satırı, sütunu ve hücresi | |
| Şablon tablosunun `columns` listesi | |
| Göstergenin `group_by` listesi | Pano da aynı yazımı kullanır |

- **Yalnız `slots` taşıyan alanda.** Sırasız bağlantıda `alan[i]` kalanların i. öğesidir: baştaki çıkarılınca "birinci" başlığının altında ikinci kişi görünürdü.
- **Yazılan listede her yer bir kez durur:** tablonun sütunlarında, formun bütün bölümlerinde, `editable` listesinde ve içe aktarmanın sütunlarında aynı yer iki kez ya da hem alanın bütünü (`welders`) hem bir yeri (`welders[1]`) yazılamaz; aynı değer iki kutudan girilirdi. Bağlantının ötesinden okunan sütun (`welders[1].name`) girilmez, bu kurala girmez.
- Numara baştaki sıfırsız yazılır (`welders[0]`, `welders[00]` değil).
- `welders` ile kırılım kaynağı kişi başına böler; `welders[0]` ile kırılım yalnız o yerdeki kişiye göre. İkisi ayrı sorudur ve ikincisinin toplamı, kaynağı bir kez sayar.
- **Yetki alanın bütünündedir.** Rolün alan listeleri yer numarası almaz. Sütun, sıralama, süzgeç ve kırılım sorulurken numara atılır ve alanın kendisi sorulur: `welders` gizliyse dört yer de, `welder` türünün bir alanı kapalıysa o alanı okuyan dört sütun da yoktur.
- Yerdeki kayıt kişiye görünmüyorsa hücrede "yetkiniz yok" yazar, boş görünmez. Süzgeçte, sıralamada ve kırılımda o yer boş sayılır; "Kök, 1. kaynakçı boş" süzgeci bu satırları da getirir. Öteki bağlantılardaki kuralla aynıdır.

Kayıt girilmiş bir alana `slots` sonradan eklenemez ve çıkarılamaz: girilmiş bağların sırası başka anlama gelirdi. Doğrulayıcı tek bir tanıma baktığı için bunu göremez; tanımı değiştiren iş (İş 6b) engeller.

**Toplanan değer.** `rollup` alanı, bağlı kayıtları süzer ve tek bir değere indirir.

```json
"welder": {
  "fields": {
    "weld_count":  { "type": "rollup", "from": "weld.welders", "aggregate": "count" },
    "rt_tested":   { "type": "rollup", "from": "weld.welders", "aggregate": "count",
                     "where": { "field": "rt.result", "is_not": null } },
    "reject_rate": { "type": "rollup", "metric": "rt_reject_rate", "by": "weld.welders" }
  }
}
```

| Özellik | Anlamı |
| --- | --- |
| `from` | Hangi bağlantı üzerinden: `kayıt_türü.alan` |
| `where` | Yalnız bu koşulu sağlayan bağlı kayıtlar |
| `aggregate` | `count`, `sum`, `min`, `max`, `avg`, `latest`, `previous`, `percent`, `count_distinct` |
| `field` | Toplanacak alan (`sum`, `min`, `max`, `avg`, `latest`, `previous`) ya da farklı değerleri sayılacak alan (`count_distinct`). `link.<alan>` bağın ek (`through`) alanını okur |
| `order_by` | Yalnız `latest` ve `previous` ile: bağlı kayıtları sıralayan tarih, tarih-saat, sayı ya da otomatik numara alanı (kaynak kayıtta ya da `link.<alan>`) |
| `measure` | Toplanacak ölçü adı (adet, inch-dia, tonaj) |
| `metric` | Hazır bir göstergeyi bu kayda göre hesapla |
| `importable` | Değer Excel'den de yüklenebilir (aşağıda) |

**Sıra.** `order_by` verilmezse `latest` ve `previous` kaynak kaydın oluşturulma zamanına göre sıralar; sonradan toplu yüklenen eski raporlar yüzünden yanlış sonuç çıkmasın diye iş tarihi olan yerde `order_by` yazılır (kaynaktaki NDT alanları rapor ya da talep tarihine göre).

**Yüklenebilen toplam.** `"importable": true`, programdan önce verilmiş bir değerin (eski NDT sonucu gibi) Excel'den yüklenebildiğini söyler (karar 0034 §5). Yüklenen değer kaynaktır, hesaplanan değerin yanında ayrı saklanır. Alanı kimin yükleyebildiğini `editable_by` sayar; hücreden ve formdan yine yazılmaz. Yüklenen değer süzülür, sıralanır ve geçmişe yazılır; hiçbir kuralı tetiklemez. Kaynak alanın `pattern` sözü sorulmaz, `happened` taşıyan tarih gelecekteyse işaretlenir. Doğrulayıcının istedikleri:

- `aggregate` değeri `latest` olmalıdır (`importable_not_latest`).
- Toplanan alan metin, uzun metin, sayı, tarih, seçim ya da otomatik numaradır (`importable_type`). Otomatik numara yüklenirken metin sayılır: eski programın verdiği talep numarası kalıba uymaz.
- `editable_by` yazılı ve doludur (`importable_without_role`).
- İçe aktarma girişi yalnız `importable` olan toplama yazar; onunla kayıt aranmaz (`match`).

**Farklı değer sayısı.** `count_distinct`, bağlı kayıtlarda `field` alanının kaç farklı dolu değer aldığını sayar; `field` zorunludur, `measure` alamaz. Kaynakçının çalıştığı gün sayısı böyle bulunur: `{ "from": "weld.welders", "aggregate": "count_distinct", "field": "weld_date" }`.

**Kayıt bir kez sayılır.** Toplanan değer ve göstergenin kırılımı, bir kaydı aynı hedefe kaç kez bağlı olursa olsun bir kez alır. Kaynakçı bir kaynağın hem kökünde hem kapağında yazılıysa `weld.welders` üzerinden sayan (`count`), toplayan (`sum`, `measure`), ortalama alan ve göstergeyi kaynakçıya göre veren (`by`, `group_by`) her değer o kaynağı bir kez sayar; yoksa inch-dia katlanırdı. Aynı kaynağın iki **ayrı** kaynakçısı varsa kaynak her birinde bir kez sayılır, bu yüzden kaynakçı satırlarının toplamı kaynak adedinden büyük olabilir. Tek istisna bağın kendi ek alanını (`link.<alan>`) okuyan toplamdır: o, bağ bağ okur.

**Bağın ek alanı.** Toplanan değer, yürüdüğü bağlantının `through` alanlarını `link.<alan>` ile okur; bağlantıda olmayan bir ad ya da `through` taşımayan bir bağlantı doğrulayıcıda hata verir. NDT raporundaki her kaynağın sonucu böyle kaynağa taşınır: `"field": "link.result"`.

**Alan grubunda yöntem.** Alan grubundaki bir toplanan değerin `where` koşulunda `{method}` değer olarak da yazılabilir ve grubun o anki öğesini gösterir: `{ "field": "method", "is": "{method}" }` RT alanında yalnız RT talep ya da raporlarını süzer. Karşılaştırılan alan, grubun yinelendiği listeye bağlı bir seçim alanı olmalıdır; doğrulayıcı denetler.

**Tek değer tutan toplamlar.** `min`, `max`, `latest` ve `previous` kaynak alanın değerlerinden birini verir; koşullarda bu alanın tipi geçerlidir. `rt.result` için `"is": "rej"` yazılır ve değer `acc_rej` listesine göre denetlenir.

**İlerleme.** `percent` toplamı, alt kayıtların ne kadarının bir koşulu sağladığını seçilen ölçüyle verir. Parçalı ekipmanın montaj yüzdesi tonajla, bir spool’un imalat yüzdesi inch-dia ile aynı yapıyla hesaplanır.

```json
"erected_percent": { "type": "rollup", "from": "children", "aggregate": "percent",
                     "measure": "weight", "where": { "field": "state", "is": "erected" } }
```

Toplanan değerler kayıt değiştiğinde arka planda yenilenir; kullanıcı “güncelle” düğmesine basmaz.

## İş akışları

İş akışı, bir kaydın geçtiği adımların sıralı listesidir. İki biçimi vardır: her adımın gönderen ve onaylayanı olan muayene akışı ve kaydın elle ilerletildiği durum zinciri. İkisi de aynı yapıyla tanımlanır.

```json
"workflows": {
  "weld_inspection": {
    "record_type": "weld",
    "state_field": "inspection_state",
    "steps": [
      { "id": "fitup",
        "label": { "tr": "Fit-up muayenesi" },
        "form": "fitup_form",
        "submit_roles": ["qc_inspector", "subcon_quality"],
        "approve_roles": ["qc_engineer"],
        "points": { "client_qc": "witness", "third_party": "review" },
        "reject": { "to": "fitup", "reason_list": "fitup_reject_causes", "photo": "optional" } },
      { "id": "welding",
        "label": { "tr": "Kaynak muayenesi" },
        "form": "weld_form",
        "requires": ["fitup"],
        "submit_roles": ["qc_inspector", "subcon_quality"],
        "approve_roles": ["qc_engineer"],
        "reject": { "to": "welding", "reason_list": "weld_reject_causes" } }
    ],
    "separation_of_duty": true
  }
}
```

| Özellik | Anlamı |
| --- | --- |
| `form` | Bu adımda doldurulan form görünümü; adımın alanları buradan gelir. Form, iş akışıyla aynı modüle ait olmak zorundadır; doğrulayıcı denetler |
| `submit_roles`, `approve_roles` | Kim gönderir, kim onaylar. `approve_roles` boşsa adım onaysızdır |
| `requires` | Önce tamamlanması gereken adımlar |
| `points` | Taraf bazında muayene noktası türü: `hold` (onayı beklenir), `witness` (davet edilir), `review` (belge görür) |
| `reject` | Ret yolu: hangi adıma döner, neden listesi, fotoğraf zorunluluğu |
| `due_days` | Adımın süresi; aşılırsa bildirim gider |
| `separation_of_duty` | Gönderen kişi aynı kaydı onaylayamaz |

**Motorun akıştan ürettiği ekranlar.** Her adım için bir gönderim ekranı, bekleyen sayısını gösteren bir onay kuyruğu ve bir reddedilenler listesi kendiliğinden oluşur (SI-2, SI-5, SI-11). Bunlar ayrıca tanımlanmaz.

**Gönderen ve onaylayan hesaptan gelir.** Bir adımı kimin gönderdiği ve kimin onayladığı elle yazılmaz ve seçilmez. Kullanıcı kendi hesabıyla girer; motor gönderimi, onayı ve reddi oturumdaki hesaba yazar. Adım formlarında kişiyi adlandıran alan bulunmaz; ekranda gönderen ve onaylayan yalnız bilgi olarak görünür.

**Motorun eklediği alanlar.** Motor her muayene akışı adımı için kayda dört salt okunur alan ekler: `<adım>_submitted_by`, `<adım>_submitted_at`, `<adım>_approved_by`, `<adım>_approved_at`. Bunlar adım olaylarından türetilir, tabloda sütun ve süzgeç olarak kullanılabilir, elle ya da içe aktarmayla değiştirilemez. Tanımda aynı adla alan yazılırsa, iş akışının durum alanında (`state_field`) olduğu gibi doğrulayıcı hata verir.

**Durumun gösterimi.** Durum dört tondan biriyle gösterilir: `done` (tamam), `wait` (bekliyor), `err` (ret ya da hata), `none` (başlamadı). Ton her zaman etiketle birlikte görünür. Muayene akışında etiketi motor üretir: adımın etiketi ve durumun sözcüğü ("Fit-up muayenesi · onay bekliyor"). Üç durum sözcüğü ve "Başlamadı" motorun kendi çeviri dosyasındadır, her dilde bulunur ve tanımda yazılmaz. Ton sabittir: `pending` → `wait`, `approved` → `done`, `rejected` → `err`, boş → `none`.

**Ret kaydı.** Her ret; adım, neden, reddeden, tarih ve fotoğrafla ayrı bir satır olarak saklanır ve silinmez. Kayıt yeniden gönderilip onaylansa bile ret geçmişi kalır; müfettiş ve kaynakçı ret oranları bu satırlardan hesaplanır (SI-9).

**Onay geri alma.** Onay silinmez; yetkili rol gerekçe yazarak geri alır ve geri alma da kaydedilir.

**Durum zinciri.** Test paketi gibi kayıtlarda adımlar form değil durumdur. Zincire iki alan eklenir: kaydın o an hangi tarafta olduğu ve konum geçmişi (TP-2, TP-3).

```json
"test_package_status": {
  "record_type": "test_package",
  "kind": "status",
  "states": ["not_received", "waiting_welding_ndt", "internal_line_check", "official_line_check",
             "test_released", "test_completed", "blowing_completed", "reinstated"],
  "held_by": { "field": "current_party", "history": true },
  "transitions": "forward_and_back",
  "guards": [ { "to": "test_released", "when": { "field": "open_punch_a", "is": 0 }, "else": "block" } ]
}
```

`guards`, bir duruma geçişin koşulunu yazar: yukarıda A kategorisi açık punch varken paket teste serbest bırakılamaz.

Durum zincirinde durumun etiketi tanımdadır. Duruma isteğe bağlı `tone` alanı (`done`, `wait`, `err`, `none`) eklenebilir; verilmezse `none` sayılır. Örnek kısaltılmıştır; durumların nesne biçimi "Paket yazımından gelen düzeltmeler" bölümündedir.

**Muayene planı.** Aynı akış her kalem için aynı adımları gerektirmeyebilir. `inspection_plans`, iş akışları parçasının içinde durur; kayıtları bir koşula göre gruplandırır ve her grup için hangi adımların geçerli olduğunu ve tarafların nokta türünü belirler. Bu, sahadaki ITP tablosunun karşılığıdır ve kalemler ile adımların matrisi olarak görüntülenir.

```json
"inspection_plans": [
  { "workflow": "weld_inspection",
    "when": { "field": "piping_class", "in": ["F06A", "F09A"] },
    "steps": { "fitup":   { "points": { "client_qc": "hold" } },
               "welding": { "points": { "client_qc": "witness" } } } }
]
```

## Kurallar

Kural, “şu olunca, şu koşulda, şunu yap” cümlesidir. Dört işi görür: alan doldurur, kayıt açar, aday arasından seçim yapar ve girişi denetler.

```json
"rules": [
  { "id": "ndt_requirement",
    "label": { "tr": "NDT rate by NDT rule" },
    "on": ["create", "update:weld_type", "update:size_inch"],
    "record_type": "weld",
    "lookup": { "table": "ndt_rule", "prefer": "highest", "match": [
      { "field": "weld_type", "in": "weld_types" },
      { "field": "size_inch", "from": "size_min", "to": "size_max" } ] },
    "do": [ { "set": "{method}.group_rate", "to": "lookup.{method}.percent", "row": { "{method}.group_rule": "rule_no" } } ],
    "bulk": true }
]
```

| Özellik | Değerler |
| --- | --- |
| `on` | `create`, `update` (isteğe bağlı alan adıyla), `step:<adım>:approved`, `step:<adım>:rejected`, `schedule`, `manual`. `update:<alan>` toplanan ya da hesaplanan bir alanı gösterebilir; kural, alanın yeniden hesaplanan değeri değiştiğinde çalışır (`update:rt.result`, RT raporu geldiğinde) |
| `when` | Koşul; boşsa her zaman |
| `lookup` | Bir kural tablosundan eşleşen satırı bul. Kural tablosu olağan bir kayıt türüdür; kullanıcı satır ekleyerek kuralı değiştirir |
| `do` | `set` (alan doldur), `create` (kayıt aç), `assign` (adaydan seç), `notify` (bildir), `task` (görev aç) |
| `check` | Denetim kuralı: koşul sağlanmazsa `block` (engelle) ya da `warn` (uyar). `on` yalnız `create` ve `update` taşıyan, `else` değeri `warn` olan ve yalnız kaydın kendi alanlarını soran kural yazmayı durdurmaz: değer hücrede sarı görünür (karar 0034 §4c). `when` alanların dolu olmasını ister, yoksa boş alan şüpheli sayılırdı |
| `bulk` | Mevcut kayıtlara toplu uygulanabilir. Uygulamadan önce etkilenecek kayıt sayısı gösterilir ve işlem tek adımda geri alınır (ND-2) |

**Satırın aranması.** `lookup.match` listesindeki her öğe bir ölçüttür ve hepsi uymalıdır. Üç biçimi vardır:

| Biçim | Uyan satır |
| --- | --- |
| `"piping_class"` | İki tarafta aynı adlı alan, aynı değer |
| `{ "field": "weld_type", "in": "weld_types" }` | Kaydın değeri, satırın çok seçimli alanında seçili |
| `{ "field": "size_inch", "from": "size_min", "to": "size_max" }` | Kaydın değeri satırdaki iki sınırın arasında. **İki uç da dahildir**; `from` ya da `to` yazılmayabilir |

```json
"on": ["create", "update:weld_type", "update:size_inch"],
"lookup": { "table": "rate_rule", "prefer": "highest", "match": [
  { "field": "weld_type", "in": "weld_types" },
  { "field": "size_inch", "from": "size_min", "to": "size_max" } ] },
"do": [ { "set": "{method}.rate", "to": "lookup.{method}.percent", "row": { "{method}.rule": "rule_no" } } ]
```

- **Satırda boş ölçüt "hepsi" demektir.** Satırda dolu olan ölçüt, kaydın o alanı boşsa uymaz. `match` en az bir ölçüt taşır.
- **`prefer: "highest"`** birden çok satır uyunca yüksek değeri alır. `in`, `from` ve `to` yazan aramada zorunludur; okunan değer sayı ya da tarih olmalıdır.
- **`lookup.{method}.<alan>`**, satırın alan grubundaki o anki öğenin değeridir. Yalnız `set` ile yazılır; `set` de aynı öğeyi yazar ve iki grup aynı listenin üstünde yinelenir. Böylece bir satır bütün yöntemlerin oranını yan yana taşır.
- **Cins.** Karşılaştırılan iki alan aynı cinstendir: aynı seçim listesi, aynı kayıt türüne bağ, aynı birimde sayı. İnç ile mm karşılaştırılmaz. `lookup.` değeri de yalnız kendi cinsinden alana yazılır: yüzde mm alanına, metin sayı alanına yazılamaz. Sıra numarası, metin ve uzun metin birbirine yazılabilir. Hesaplanan alanın cinsi yalnız birimi yazılıysa bilinir.
- Kayıt açılınca ya da değişince çalışan kural, aradığı her alanın değişmesini `on` içinde sayar (`update` ya da `update:<alan>`); yalnız `create` yazmak yetmez. Sayılmasaydı düzeltilen kayıt eski değerin sonucuyla kalırdı.
- Tablonun formu `reads_as` taşıyorsa, kuralın baktığı her satır alanı o cümlede geçer. Geçmeseydi dar bir kural "hepsinde" diye okunurdu.
- **Tablonun formu iki denetimini buradan alır**, ayrıca yazılmaz: `from` ile `to` bir aralığın iki ucudur ve ters olamaz; `do` içinde `lookup.` ile okunan değerlerden en az biri dolu olmalıdır, yoksa satır hiçbir şey söylemez.
- `from` ile `to` aynı alan olamaz. İkisinin ters yazılmasını doğrulayıcı anlayamaz; onu paketin eşleşme testi yakalar.

**Hangi satır sayılır.** Yazılan her değer için, yöntem yöntem ayrı sorulur:

1. Adaylar, bütün ölçütleri uyan ve bu değeri dolu olan satırlardır. Silinmiş satır aday olmaz.
2. Değer sayı ya da tarihse **en yüksek değerli** satır kazanır. `prefer` yazılmamışsa da böyledir: aynı adlı alanla aranırken de bir satır ölçütü boş bıraktığı için iki satır uyabilir.
3. Değer aynıysa sonuç aynıdır; kazanan, **anahtar sırasında ilk gelen** satırdır. Sırası olmayan değerde (metin, seçim, bağ; yalnız `prefer` yokken) de kazanan odur.
4. Aday yoksa bu kural o değeri de `row` alanlarını da vermez. Değeri daha önce bir kural yazmışsa alan varsayılanına, varsayılanı yoksa boşa döner ve `row` alanları boşalır; kişinin yazdığı değere dokunulmaz (karar 0030, §2).

Anahtar sırası `key` alanlarının yazıldığı sıradır ve parça parça karşılaştırılır: boş parça önce gelir; parçadaki rakam dizileri sayı olarak (K-2, K-10'dan önce), kalan yazı katlanmış haliyle (`qualitek_fold`) ve harflerin kod sırasıyla. Anahtarı olmayan satır sona kalır. Yine eşitse kayıt kimliği küçük olan önce gelir. Sonuç satırların eklenme ya da okunma sırasına bağlı değildir.

**Değeri veren satır (`row`).** `set` işleminin eki: değeri veren satırın başka alanlarını da kayda yazar. Solda kaydın alanı, sağda satırın alanı durur. Örnekte her yöntem, oranını veren kuralın numarasını taşır; RT'nin oranı K-3'ten, PT'ninki K-7'den gelmişse numaralar da öyledir.

- `to` bir `lookup.` değeri olmalıdır. `set` içinde `{method}` varsa soldaki yolda da olur (aynı liste üstünde), yoksa onda da olmaz.
- `row` alanları değerle birlikte yazılır, birlikte boşalır; değer ile numara ayrı satırlardan gelemez.
- Soldaki alan da kuralın yazdığı alandır: hesaplanan ya da motorun yazdığı alan olamaz, cinsi satırınkiyle aynıdır, birbirini tetikleyen kurallar aranırken sayılır.

**Hangi arama kuralı çalışır.** Kayıt açılınca ve `on` içindeki bir alanı değişince değeri aynı işlemde yazan kural, şunların hepsine uyar (karar 0030, §1):

- `do` yalnız `set` taşır; her `set` bir `lookup.` değeri yazar ve `row` taşır. `when` yoktur; `on` yalnız `create`, `update` ve `update:<alan>` yazar.
- Ölçütler iki tarafta da kaydın kendi düz alanıdır (seçim, sayı, tarih, metin). Bağ izlenmez.
- Yazılan alanlar düz alan ya da alan grubunun alanıdır; anahtarda, firma ya da kişi alanında, bağda, hesaplanan ya da zorunlu alanda değildir ve başka bir alanın zorunluluğunu belirlemez.
- `row` alanlarından en az birinin kaynağı kural tablosunda hiç boş kalamaz (sayaç ya da koşulsuz zorunlu alan). Değeri kuralın yazdığını o söyler. Çalışan kuralın `row` alanlarını istekte kimse yazamaz: `editable_by` ne derse desin `field_read_only` alır.
- Yazdığını başka bir arama kuralı yazmaz ve ölçüt olarak okumaz; tablo, kaydın kendi türü değildir.

Uymayan kural geçerlidir ama henüz çalışmaz: kayıtlar yazılmaya devam eder ve tablosunun üstünde bu söylenir.

**Atama kuralı.** Ceza kaynağı seçimi gibi işler, adayları süzen ve sıralı ölçütlerle seçen bir `assign` işlemidir. Kullanıcı seçilen adayı elle değiştirebilir; değişiklik işaretlenir (ND-8, ND-9).

```json
{ "id": "penalty_welds",
  "on": ["update:rt.result"],
  "record_type": "weld",
  "when": { "all": [ { "field": "rt.result", "is": "rej" }, { "field": "weld_type", "in": ["bw", "gw"] } ] },
  "do": [ { "assign": "penalty_assignment",
            "count": "settings.penalty_welds_per_reject",
            "candidates": { "record_type": "weld", "where": { "field": "welders", "shares": "source.welders" } },
            "prefer": [ "same:iso", "same:line_no", "nearest:size_inch", "nearest:weld_date" ] } ] }
```

**Denetim kuralı.** Giriş sırasında çalışır ve tutarsız kaydı engeller ya da uyarır. Kaynakçının seçilen WPS için nitelikli olup olmadığı böyle denetlenir.

```json
{ "id": "welder_qualified",
  "on": ["step:welding:submit"],
  "record_type": "weld",
  "check": { "each": "welders", "field": "qualified_wps", "contains": "wps" },
  "else": "block",
  "message": { "tr": "Kaynakçı bu WPS için nitelikli değil." } }
```

**Kural kütüphanesi.** Standartlara dayanan hazır kural setleri motorla birlikte gelir ve tanımda adıyla çağrılır. Kütüphane kuralları her zaman dayandıkları maddeyi gösterir ve sonuçları mühendisin onayına sunulur. İlk sürümde kütüphane boştur; yapı hazırdır.

**Koşul dili.** Koşullar küçük ve kapalı bir sözlükle yazılır: `is`, `is_not`, `in`, `gt`, `gte`, `lt`, `lte`, `contains`, `shares`, `all`, `any`, `not`. Serbest kod yazılamaz; bu, yapay zekânın ürettiği her kuralın otomatik denetlenebilmesini sağlar.

**Tablonun süzgeci daha azını sorar.** Bir tablonun `where` koşulu ve hazır süzgeçleri (`saved_filters`) alanı yalnız sabit değerle, ayarla ya da `today` ile karşılaştırır: `this.x`, `each`, `shares`, `related` ve saat dilimi yazılmamış tarih-saat (`2026-01-01T10:00:00`; doğrusu `2026-01-01T10:00:00Z` ya da yalnız gün) orada reddedilir (karar 0021, "Bilinen sınırlar"). Yerleri numaralı olmayan bağın bir yeri (`welds[5].weld_no`) ve 4'ten çok bağdan geçen yol da orada yazılamaz. Ayar bir listeyse ve içi boşsa `in` hiçbir kaydı bulmaz. Kurallarda ve toplanan değerlerde hepsi yazılabilir.

## Göstergeler

Gösterge, adı olan ve tek yerde tanımlanan bir hesaptır. Panolar, raporlar, kayıt kartları ve 3D katmanları göstergeyi adıyla çağırır; aynı sayı her yerde aynı çıkar (QA-3).

```json
"metrics": {
  "rt_reject_rate": {
    "label": { "tr": "RT ret oranı" },
    "record_type": "weld",
    "where": { "all": [ { "field": "rt.result", "is_not": null }, { "field": "is_repair", "is": false } ] },
    "variants": [
      { "when": { "field": "size_inch", "gte": "settings.reject_rate_length_threshold_inch" },
        "ratio": { "num": { "sum": "rt.defect_length" }, "den": { "sum": "weld_length" } } },
      { "otherwise": true,
        "ratio": { "num": { "count": { "field": "rt.result", "is": "rej" } }, "den": { "count": "*" } } }
    ],
    "format": "percent",
    "group_by": ["company", "welders", "week:weld_date", "size_inch"]
  }
}
```

| Özellik | Anlamı |
| --- | --- |
| `where` | Hesaba giren kayıtlar |
| Ölçüm | `count`, `sum`, `avg`, `count_distinct`, `ratio` ya da kayıt türünün bir ölçüsü (`measure: "inch_dia"`). `count_distinct` bir alanın farklı dolu değerlerini sayar; oranın payı ya da paydası da olabilir. Kaynakçı başına günlük ortalama inch-dia (PR-1): `"ratio": { "num": { "measure": "inch_dia" }, "den": { "count_distinct": "weld_date" } }`, `welders` kırılımıyla |
| `variants` | Koşula göre farklı hesap. Yukarıda büyük çaplar boy, küçük çaplar adet üzerinden hesaplanır ve eşik ayardan gelir (RR-1) |
| `group_by` | İzin verilen kırılımlar: alan, bağlı kayıt, sıralı bağın tek yeri (`welders[0]`) ya da zaman dilimi (`day`, `week`, `month`) |
| `target` | Hedef değer ya da eşik; aşılınca renk ve bildirim |

**Bekleyen iş de bir göstergedir.** NDT bekleyen işi, gereken adet ile raporlanan adedin farkıdır ve iki göstergenin birleşimi olarak yazılır. Hangi kaynakların süreç yüzdesine sayılacağı `where` koşuluyla belirlenir; kaynakçının ilk üretim kaynakları ve ceza kaynakları böyle dışarıda bırakılır (ND-3, ND-4).

**Gruplandırma.** Kaynakçı kategorileri gibi mühendisin tercihine bağlı sınıflandırmalar `groupings` altında koşul listesi olarak tanımlanır ve her göstergede kırılım olarak kullanılabilir. Kullanıcı grupları ayar ekranından değiştirir (PR-3).

**Göstergeler yapay zekâsız çalışır.** Hepsi veri tabanı sorgusuna çevrilir ve bakiye harcamaz. Yapay zekâ analizi göstergelerin sonucunu girdi olarak alır, sayıları yeniden hesaplamaz.

## Görünümler ve toplu düzenleme

Görünüm, kullanıcının gördüğü bir ekrandır ve sekiz tipten biridir. En önemlisi tablodur: Excel gibi davranır ve toplu veri girişini çözer.

| Tip | Ne gösterir | İlk sürüm |
| --- | --- | --- |
| `grid` | Kayıtların Excel benzeri tablosu | Evet |
| `form` | Tek kaydın giriş ya da düzenleme formu; iş akışı adımları bunu kullanır. Hiçbir adımın kullanmadığı form, türün tablosundaki ekleme düğmesinin açtığı penceredir; düğmenin yazısı formun `label` değeridir (karar 0023 §3) | Evet |
| `detail` | Tek kaydın tüm bilgisi, bağlı kayıtları ve geçmişi | Evet |
| `queue` | Onay kuyruğu; iş akışından kendiliğinden üretilir | Evet |
| `dashboard` | Gösterge kartları, grafikler ve özet tablolar | Evet |
| `matrix` | İki eksenli tablo: muayene planı, WPS matrisi, durum ve taraf dağılımı | Evet |
| `scene` | 3D saha görünümü | Faz 4 |
| `plan` | Plan resmi üzerinde işaretleme (RT güvenlik bölgesi) | Sonra |

```json
"views": {
  "weld_log_grid": {
    "type": "grid",
    "record_type": "weld",
    "columns": ["iso", "spool_no", "weld_no", "weld_type", "size_inch",
                { "group": "ndt", "summary": ["group_rate", "result"] }, "test_package"],
    "frozen": ["iso", "spool_no", "weld_no"],
    "filters": ["company", "area", "weld_date", "inspection_state"],
    "saved_filters": [ { "label": { "tr": "RT bekleyenler" }, "where": { … } } ],
    "edit": "inline",
    "export": ["xlsx", "template:official_weld_log"]
  }
}
```

**Kayıt kartı.** `detail` görünümü bir kaydın kartını dizer (karar 0032 §1, §2). Yazılması gerekmez: yazılmamış türün kartı da açılır ve görünen her alan, bir bölümde yazılmış olsun olmasın, kartta bir kez yer alır.

- `header`: numaranın altında duran alanlar; numaranın parçası olan ve henüz çalışmayan alan atlanır, en çok dördü yazılır. `header` yoksa türün `describe` alanları, o da yoksa türün menüdeki ilk tablosunun ilk alanları yazılır.
- `sections`: bölümün `fields` listesi alan, bağdan geçen alan (`iso.revision`), alan grubu (`group:sides`) ya da **ona bağlı liste** taşır. Ona bağlı liste `tür.alan` biçimindedir: `weld.test_package`, bu kaydı `test_package` alanında gösteren kaynaklardır ve kendi sekmesi olur. `detail` yazılmamış türde, bu kaydı numarasının parçası olarak gösteren her tür kendi sekmesidir.
- Dörtten çok öğesi ve kişinin gördüğü birden çok alanı olan grup kendi sekmesidir; adını bölümünden alır ve yalnız değeri olan satırları çizilir. `editable_by: []` yazan alan, programın başka bir değerin yanına yazdığı alandır ve satırı dolu saydırmaz.
- Başka modülün eklediği alanlar (`extensions`) modülün adını taşıyan bölümdür. Bir türün iki `detail` görünümü varsa kimliği alfabede önce gelen okunur.
- Hesaplanan, toplanan, durum ve adım alanları o parça çalışana kadar, dosya ve fotoğraf 5-7'ye kadar kartta yoktur. `visible_when` koşulu o kayıtta sağlanmayan alan çizilmez.
- Neyin düzeltilebildiği `detail` görünümünde yazılmaz: kişinin rolünden ve alanın tanımından (`editable_by`) gelir, tablonun hücresindeki hesabın aynısıdır. Tablosu olmayan ya da tabloda sütunu bulunmayan alan da kartta düzeltilebilir. Kartın cevabında alan, tablodaki sütun gibi `write` taşır; aynı alan yalnız kendi kutusunda taşır, başlıkta ve "Bu kaydın bağlandıkları" kutusunda taşımaz. Arşivlenmiş projede hiçbiri yoktur.

**Kartın ortak düzeni.** Kayıt türü isteğe bağlı `card_layout` taşır: projedeki herkes için kartın sekmeleri, başlıkları ve başlıkların altındaki bilgiler (karar 0032, "7c'nin tarifi"). Kartı düzenleyen kişi kaydedince program yazar; yazılmamışsa kart `detail` görünümünden ve alanlardan kurulur.

```json
"card_layout": {
  "tabs": [
    { "id": "general", "boxes": [
      { "id": "box_3f9a0c71be24", "label": { "tr": "Yeri", "en": "Location" }, "fields": ["iso", "line"] },
      { "id": "box_7c6b5a493827", "fields": ["group:sides"], "off": true },
      { "id": "rest", "fields": [] },
      { "id": "custom", "fields": [] }
    ] },
    { "id": "tab_a1b2c3d4e5f6", "boxes": [{ "id": "box_0d1e2f3a4b5c", "fields": ["group:ndt"] }] }
  ],
  "hidden": ["noi_no", "noi_date"]
}
```

- İlk sekme `general`'dır (Genel) ve `rest` ("Öteki bilgiler") ile `custom` ("Ek alanlar") başlıklarını birer kez taşır; bu üçünün `label`'ı olmaz, adlarını ekran yazar. `parents` "Bağlı olduğu kayıtlar" başlığıdır. Öteki kimlikler `tab_` ya da `box_` ve 12 onaltılık hanedir. Bir başlık kimliği kartta bir kez geçer. Bağlantılar ve Geçmiş burada yazılmaz, hep sondadır.
- `fields`, `detail` bölümünün diliyle yazılır (`iso.revision`, `group:sides:side_1`, ona bağlı liste `weld.iso`). Bir başlıkta ya düz alanlar ya da tek bir tablo durur: sıralı yer, çoklu bağ, satır tablosu, grup ya da bağlı liste.
- `label` yazılmamışsa tablonun başlığı tablonun adını, tek başlıklı sekme başlığının adını alır.
- `off: true` başlığı ve içindekileri herkesin kartından kaldırır, yerleri durur; `custom` kapatılamaz. `hidden` tek tek gizlenenlerdir. İkisi de yetki değildir: alan tabloda, kaydın cevabında ve yazmada değişmez.
- **Hiçbir yerde yazmayan ad düşmez:** projede eklenen alan `custom`'a, gerisi `rest`'e, tablodaki sırasıyla girer; yazılmamış bağlı liste Bağlantılar'dadır. Doğal yerindeki ad bu iki başlığa yazılmaz.
- **Bugün olmayan ad hata değildir, bir şey söylemez.** Kaldırılan sütunun adı düzende kalır, sütun geri gelince yerini bulur.
- Bir şeyi iki ad anlatıyorsa dar olan alır: hücre, öğe, bütün grup.
- En çok 60 sekme, 200 başlık ve `hidden` ile birlikte 800 ad. Kartı düzenleyenin yazabileceği bundan azdır (30, 100, 400): göremediği yerler onunkilere sayılmadan saklanır.
- Paket dosyasında yer alamaz: birleştirme (`tools/compose.py` ve TypeScript karşılığı) reddeder. Paketin düzeni `detail` görünümüdür.

**Bölümün açıklaması.** Görünüm isteğe bağlı bir `description` taşır: o bölümde ne görüldüğünü ve ne yapıldığını söyleyen bir ya da iki kısa cümle. Projenin bütün dillerinde yazılır, her dilde en çok 300 karakterdir ve boş olamaz.

```json
"weld_log_grid": {
  "label": { "tr": "Weld log", "en": "Weld log" },
  "description": {
    "tr": "Projedeki kaynakların listesi. Her satırda bir kaynak vardır: izometrisi, çapı, kaynakçıları, muayene ve NDT sonuçları.",
    "en": "The list of the welds in the project. Each row is one weld: its isometric, diameter, welders, inspection and NDT results."
  }
}
```

- Menü cevabıyla gelir; kapalı bölümün açıklaması da gelmez. Yazılmamışsa ekran yalnız onu göstermez, bölüm gizlenmez.
- Hazır paketlerde menüdeki her görünümün açıklaması vardır; açıklamasız görünüm eklenirse test düşer (`libs/engine/tests/ready-packages.test.ts`).
- Metin sahadaki kaliteciye yazılır. Tabloyu, içine yazılan sütunlarla anlatır. Adımların, kuralların ya da hesabın sonradan getireceği bir şeyi bugün oluyormuş gibi söylemez. "Bütün kayıtlar" demez: dar rol aynı metni okur, ama yalnız kendi kayıtlarını görür.

**Kaydın cümlesi.** `form` görünümü isteğe bağlı `reads_as` taşır: doldurulan kaydın ne dediğini bir cümleyle söyler. Yanlış seçim cümleyi okurken fark edilir.

```json
"reads_as": {
  "parts": [
    { "texts": [ { "tr": "{weld_types} kaynaklarında", "en": "{weld_types} welds" } ],
      "empty": { "tr": "Bütün kaynaklarda", "en": "All welds" } },
    { "texts": [ { "tr": "{size_min} ile {size_max} inç arasında", "en": "{size_min} to {size_max} inch" },
                 { "tr": "{size_min} inç ve üstünde", "en": "{size_min} inch and over" },
                 { "tr": "{size_max} inç ve altında", "en": "{size_max} inch and under" } ] } ],
  "values": [
    { "group": "rates", "texts": [ { "tr": "{item} %{percent}", "en": "{item} {percent}%" } ] } ]
}
```

Okunuşu: "BW ve GW kaynaklarında, 2 inç ve üstünde: RT %10".

- Parçalar virgülle, `values` iki noktadan sonra dizilir. Her parçada, alanlarının hepsi dolu olan **ilk** kalıp kullanılır; parçanın bütün alanları boşsa `empty` yazılır, o da yoksa parça atlanır.
- **Eksik kalıp olmaz.** Parçanın alanlarından hangileri dolu olursa olsun, tam onları söyleyen bir kalıp vardır: iki uçlu aralık üç kalıp ister (ikisi, yalnız alt, yalnız üst). Yoksa doğrulayıcı reddeder.
- **Söylenemeyen dolu değer varsa cümle hiç kurulmaz:** listeden çıkmış seçenek ya da yöntem, sayı alanında henüz metin duran değer. Atlansaydı "Bütün kaynaklarda" denir, kural olduğundan geniş okunurdu. Boş değer `null`, boş metin ve boş listedir; 0 bir değerdir.
- Cümle değerleri denetlemez: ters ya da eşit uçlar ("6 ile 2 inç arasında") ve oranı olmayan kural olduğu gibi okunur. Uyarı pencerenin ve satırın işidir.
- `group` yazan öğe, alan grubunun her öğesi için yinelenir; `{item}` öğenin adıdır.
- Türkçe ekler tanımda durur, program ek üretmez. Kalıp bütün proje dillerinde yazılır ve her dilde aynı alanları anar. Projede olmayan bir dildeki kalıp yok sayılır; o dili isteyen kişi cümleyi projenin ilk dilinde okur.
- Yalnız metin, sayı ve seçim alanları söylenir. Seçimler kısa adıyla, listedeki sırayla ve "ve" ile bağlanarak yazılır. Birimi `in` olan sayı on altıda bire kadar kesirle yazılır (0,75 yerine 3/4, 1,5 yerine 1 1/2), ötekiler dilin ondalık işaretiyle.
- Kalıplarda adı geçen alanlardan birini göremeyen kişiye cümle gösterilmez.
- Cümleyi yalnız `compileSentence` ve `sentenceOf` kurar (`libs/engine/src/records/model/sentence.ts`); ekran ve sunucu onu çağırır.

**Katlı gelen bölüm.** `form` görünümünün bölümü isteğe bağlı `"folded": true` taşır. Az kaydın gerek duyduğu alanlar içindir: bölümün yerinde, üstünde bölümün etiketi yazan bir düğme durur; basınca bölüm açılır.

```json
"sections": [
  { "label": { "tr": "Hangi kaynaklar", "en": "Which welds" }, "fields": ["weld_types", "size_min", "size_max"] },
  { "label": { "tr": "Not ekle", "en": "Add a note" }, "folded": true, "fields": ["note"] }
]
```

- Katlı bölümün etiketi zorunludur, çünkü düğmenin yazısı odur.
- Katlı bölümde zorunlu alan olamaz: açmayan kişi kaydedemez, nedenini de göremezdi.
- En az bir bölüm açık gelir. Katlı gelmeyen bölümde `folded` hiç yazılmaz (`false` reddedilir).

**Dondurulan sütunlar.** `frozen` bir sütun listesidir. Listedeki her öğe `columns` içinde bulunmak zorundadır; motor bu sütunları listedeki sırayla en solda çizer ve yatay kaydırmada sabit tutar. Varsayılan kural: bir tablonun dondurulan sütunları kayıt türünün `key` alanlarıdır; kaydın anahtarı her zaman görünür kalır.

**Ortak düzen.** `grid` görünümü isteğe bağlı `layout` taşır: projedeki herkes için sütunların sırası ve hangilerinin gizli **başladığı** (karar 0031, 6b-6). Tabloyu düzenleyen kişi kaydedince program yazar.

```json
"layout": { "id": "3f9a0c71be24", "order": ["company", "area", "side_1.heat_no", "welders[0]"], "hidden": ["fluid_code"] }
```

- Üç anahtar da zorunludur, başka anahtar olmaz. `id` 12 onaltılık hanedir (küçük harf) ve her kaydedişte yenilenir: kişinin eski düzen üstüne kurduğu kendi düzeni artık sayılmaz.
- `order` ve `hidden`, tablonun **açılmış** sütunlarının yollarıdır: grup (`group:sides`) değil, ekrandaki sütunları (`side_1.heat_no`) yazılır. Her listede bir yol bir kez geçer, bir listede en çok 400 yol olur. Boş `order`, sıranın `columns` ile aynı olduğunu söyler.
- **Tabloda olmayan yol hata değildir, bir şey söylemez.** Doğrulayıcı ne hata ne uyarı verir: kaldırılan sütunun adı düzende kalır, sütun geri gelince eski yerini ve gizliliğini bulur.
- Yetki değildir: gizli başlayan sütunu, onu görebilen herkes kendi ekranında açar.
- Paket dosyasında yer alamaz: birleştirme (`tools/compose.py` ve TypeScript karşılığı) reddeder. Paketin sırası `columns` listesidir.

**Sıralı bağın yerleri.** `welders[0]` tek bir yerin sütunudur; başlığı iki katlı olabilir ("Kök" altında "1. kaynakçı"). Kurallar "Sıralı yer" başlığındadır.

**Yeni satır.** `new_row`, tablonun altına peş peşe kayıt girilirken yeni satırın neyle başlayacağını söyler (karar 0024 §5). Yazılmamışsa satır boş açılır.

```json
"new_row": {
  "carry": ["company",
            { "field": "iso", "with": ["spool", { "field": "area", "from": "area" }] },
            "weld_type"],
  "next": "weld_no"
}
```

- `carry`: değeri önceki yeni satırdan gelen alanlar. `with` içindekiler de gelir, ama `field` bağı başka bir kayda çevrilince boşalır: eski izometrinin spool'u yenisinde kalmasın.
- `with` içinde `{ "field": "area", "from": "area" }`: değer bağlı kaydın `from` alanından gelir; onda boşsa öteki `with` alanları gibi önceki satırdan. Kişinin yazdığı ya da boşalttığı hücreye dokunulmaz, satır değer gelmeden kaydolmaz (karar 0024 §5.1). `from` bağlı türün kendi alanıdır; iki alanın tipi, seçenek listesi, hedef türü, birimi, en az ve en çok değeri, ondalık basamağı ve yazım kalıbı aynı olur, ikisi de tek değerlidir. Kişi `from` alanını görmüyorsa bu yazım yokmuş gibidir.
- `next`: sayıyla biten metin alanı; bir önceki satırınkinin bir fazlası önerilir.
- Her ad kaydın **kendi** alanıdır, tabloda sütunu vardır (yoksa değer görünmeden gelirdi) ve hücreye yazılabilen bir alandır; hesaplanan, otomatik ve dosya alanı olmaz. Grup alanı (`side_1.material_grade`) ve sıralı yer (`welders[0]`) yazılabilir. Bir alan `new_row` içinde bir kez geçer. Çalışan bir arama kuralının yazdığı alan buraya yazılsa da taşınmaz: önceki satırın oranı, yeni satırda kişinin yazdığı sayılırdı (karar 0030).
- `with` taşıyan alan bağdır.
- Kayıtları başka firmalara da açılan türde (`party_access.shared`) sahip alanı taşınmaz: yeni belgeyi kimin göreceğini giren kişi söylemelidir.
- Yalnız `edit: "inline"` olan ve kendi süzgeci (`where`) olmayan tabloda yazılır: ötekilerde satır eklenmez.

**Alan grubu sütunu.** Sütun listesinde bir alan grubu iki biçimde yazılır:

- `"group:ndt"`: grubun bütün öğeleri ve bütün alanları.
- `{ "group": "ndt", "summary": ["group_rate", "result"] }`: grup daraltılmışken her öğe için yalnız `summary` alanları görünür; kullanıcı grup başlığından genişletince bütün alanlar açılır.

Tablo, `summary` tanımlı grupları daraltılmış açar. Genişletme durumu tanımda değil, kullanıcının tercihinde saklanır. `summary` alanları grubun alanları olmak zorundadır. Yöntem eklendikçe grup yine kendiliğinden büyür; `summary` yalnız gösterimi daraltır.

**İki ayrı seçim.** Tabloda hücre aralığı seçimi (toplu düzenleme için) ve satır seçimi (satır başındaki kutuyla) ayrıdır. Görünümdeki `actions` satır seçimine uygulanır ve en az bir satır seçiliyken araç çubuğunun yerini alan toplu seçim çubuğunda görünür. Satır seçimi Faz 1'dedir. `actions` elle tetiklenen kurallardır ve kurallarla birlikte Faz 2'de çalışır; Faz 1'de toplu seçim çubuğu yalnız toplu atama, dışa aktarma ve silmeyi taşır.

**Tablonun toplu düzenleme davranışı.** Her `grid` görünümü, tanımda ayrıca yazılmadan şunları yapar. Bu liste motorun sözüdür ve ilk sürümün kabul ölçütüdür.

| Davranış | Ayrıntı |
| --- | --- |
| Hücrede düzenleme | Hücreye tıklayıp yazılır; Enter aşağı, Tab sağa geçer |
| Çoklu seçim | Fare ile sürükleyerek ya da Shift ve ok tuşlarıyla hücre aralığı seçilir |
| Aşağı doldurma | Ctrl+D, seçimin en üst hücresini aşağıdaki seçili hücrelere kopyalar |
| Sürükleyerek doldurma | Hücrenin köşesinden çekilerek değer aşağı ya da yana çoğaltılır |
| Kopyala ve yapıştır | Excel’den kopyalanan çok hücreli blok tabloya yapıştırılır; tablodan Excel’e de kopyalanır |
| Toplu atama | Satırlar seçilir, bir alan için tek değer girilir, hepsine yazılır |
| Denetim | Yazılan her değer alan tipine ve denetim kurallarına göre anında sınanır; hatalı hücre işaretlenir ve kaydedilmez |
| Geri alma | Ctrl+Z son işlemi geri alır; çok hücreli yapıştırma ya da doldurma tek işlem sayılır |
| Yetki | Kullanıcının düzenleyemeyeceği hücreler kilitlidir; toplu işlem onları atlar ve kaç hücrenin atlandığını bildirir |
| Geçmiş | Toplu değişiklik her kayıtta ayrı geçmiş satırı oluşturur ve tek bir işlem kimliğiyle birbirine bağlanır |

Ctrl+D yalnızca bir örnektir; ilke, Excel’de alışılmış her veri girişi kısayolunun tabloda da çalışmasıdır. İlk sürüm şunları da kapsar:

- Tüm satırı ya da tüm sütunu başlığından seçme, kopyalama ve başka satıra ya da sütuna yapıştırma.
- Ctrl+R ile sağa doldurma.
- Satırı çoğaltma: seçili kayıttan anahtar alanları boş bırakılmış yeni kayıt açma.
- Tablonun altına çok satır yapıştırarak toplu yeni kayıt açma.
- Sütunda bul ve değiştir.
- Ardışık numaraları sürükleyerek artırma (W01, W02, W03).
- Seçim listesi ve bağlantı alanlarında yazarak arama; yapıştırılan metin listedeki değerle eşleştirilir.

**İş akışı alanlarında toplu giriş.** Onay gerektiren alanlar tabloda doğrudan değiştirilemez; ancak gönderim toplu yapılabilir. Kullanıcı elli kaynağı seçer, fit-up tarihini ve heat numaralarını tabloda doldurur ve hepsini tek seferde onaya gönderir.

**Pano.** `dashboard` görünümü, her biri bir göstergeye bağlı parçalardan oluşur: sayı kartı, çizgi ya da çubuk grafik, kırılım tablosu. Parça yalnız göstergeyi, kırılımı ve dönemi adlandırır; hesap göstergededir.

## İçe aktarma, şablonlar ve paket çıktılar

Üç parça veriyi dosyalarla alıp verir: içe aktarma Excel’i kayda çevirir, şablon kaydı belgeye çevirir, paket çıktı birkaç belgeyi tek dosyada toplar.

**İçe aktarma eşleştirmesi.** Bir kez tanımlanır, her yüklemede yeniden kullanılır.

```json
"imports": {
  "subcon_weld_update": {
    "record_type": "weld",
    "match": ["iso", "spool", "weld_no"],
    "mode": "update",
    "columns": { "ISO NO": "iso", "SPOOL": "spool", "WELD NO": "weld_no", "WELD DATE": "weld_date", "WELDER 1": "welders[0]" },
    "restrict_to_party": true
  },
  "weld_log_import": {
    "record_type": "weld",
    "match": ["iso", "spool", "weld_no"],
    "mode": "upsert",
    "columns": { "LINE NO": "line", "ISO NO": "iso", "SPOOL": "spool", "WELD NO": "weld_no", "RT RESULT": "rt.result" },
    "open": ["line", "iso", "spool"],
    "stand_in": { "iso": "line" }
  }
}
```

| Özellik | Anlamı |
| --- | --- |
| `mode` | `insert` (yalnız yeni), `update` (yalnız mevcut), `upsert` (ikisi) |
| `match` | Satırı mevcut kayıtla eşleyen alanlar; eski anahtarlar da denenir |
| `restrict_to_party` | Yükleyen yalnız kendi tarafının kayıtlarını değiştirebilir (WL-7) |
| `columns` | Başlık sözlüğü: dosyadaki başlık ve yazıldığı alan. Görünümün sütunları burada olmasa da hedeftir |
| `open` | Programda olmayan numarası tek onayla kayıt olarak açılabilen bağlar. Listede olmayan bağın satırı yine yazılır, numara hücrede metin kalır |
| `stand_in` | Dosyada sütunu olmayan bağın yerine hangi bağın numarası geçer: isometric yoksa hat numarası |
| `then` | Aynı satırları ikinci kez okuyan giriş ve onun yazdığı kaydı satırın kaydına bağlayan alan: welder listesindeki sertifika |
| `approval_roles` | Artık okunmaz (karar 0034 §6). Eski projelerin ve şablonların tanımı geçerli kalsın diye şemada durur, pakette yazılmaz |

`open` ve `stand_in` denetimleri:

- `open` öğesi türün kendi bağıdır (`open_not_link`), girişte bir sütuna eşlenmiştir (`open_not_mapped`; `welders[0]` sütunu `welders` için yeter) ve türün kendisini göstermez (`open_itself`).
- Açılan kayıt, bağlı olduğu kayıttan sonra açılır; açılan türler birbirine halka halinde bağlıysa sıra kurulamaz (`open_cycle`). Türün kendine olan bağı sırayı bozmaz.
- `stand_in` içinde ikisi de türün bağıdır (`stand_in_not_link`) ve birbirinden farklıdır (`stand_in_itself`). Yeri tutulan, numaranın parçasıdır (`stand_in_not_in_key`) ve `open` içindedir (`stand_in_not_opened`). İki türün numarası da tek metin alanıdır (`stand_in_number`): biri ötekinin yerine ancak öyle yazılabilir.

**`then`.** Bir listenin satırında başka bir türün kaydı da varsa yazılır: `"then": { "import": "qualification_import", "link": "welder" }`. Dosyanın satırları o girişle bir kez daha okunur; ikinci kaydın `link` bağı, aynı satırın ilk kaydıdır ve dosyadan okunmaz. Denetimleri:

- `import` var olan bir giriştir (`then_unknown`) ve başka bir türü yazar (`then_itself`).
- İki giriş de `upsert`tir (`then_mode`). İkincisi `then`, `open`, `stand_in` ve `submit_step` taşımaz: zincir tek halkadır (`then_more`).
- `link`, ikinci türün kendi, tek değerli bağıdır ve ilk türe gider (`then_link`). İkinci türün numarasının parçası değildir (`then_link_in_key`) ve ikinci girişin hiçbir sütunu ona gitmez (`then_link_mapped`): bağın tek kaynağı satırın kendisidir.
- İkinci girişin modülü ilkininkinin `requires` listesindedir. Bir tablonun `imports` listesine yazılması gerekmez; yazılmazsa o tabloda yükleme düğmesi çıkmaz.

Yüklemenin adımları karar 0034'tedir. İlk tasarımı şuydu: yükle, analiz et, sonucu göster, onayla yaz. Analiz satırları yeni, değişen, değişmeyen ve sorunlu diye ayırır; sorunlu satırlar nedeniyle birlikte ayrı bir Excel olarak geri verilir. Yükleme kaydı dosyayı, yükleyeni, onaylayanı ve satır sayılarını tutar; yükleme bütün olarak geri alınabilir (WL-5, SI-7).

**Belge şablonu.** Müşterinin kendi Excel ya da Word dosyasıdır; içindeki yer tutucular alanlara bağlanır.

```json
"templates": {
  "ndt_request_form": {
    "file": "templates/ndt_request.xlsx",
    "scope": "record",
    "record_type": "ndt_request",
    "bindings": { "{{request_no}}": "request_no", "{{date}}": "request_date", "{{method}}": "method.label" },
    "tables": [ { "anchor": "{{welds}}", "rows": "welds", "columns": ["iso", "weld_no", "size_inch", "welders"] } ],
    "output": ["xlsx", "pdf"]
  }
}
```

`scope` üç değerden biridir: `record` (tek kayıt), `list` (süzülmüş kayıtlar, örneğin resmi weld log) ve `bundle` (paket çıktı).

**Paket çıktı.** Sıralı bir parça listesidir: şablondan üretilen belgeler ve kayıtlara ekli dosyalar. Test paketinin tamamı böyle tek PDF ya da ZIP olur (TP-5, TP-6).

```json
"test_package_dossier": {
  "scope": "bundle", "record_type": "test_package",
  "parts": [ { "template": "tp_cover" }, { "template": "tp_weld_list" },
             { "files": "welds.iso.drawing" }, { "files": "welds.ndt.report.file" }, { "files": "signed_documents" } ],
  "output": ["pdf", "zip"]
}
```

**İmzalı belgenin dönüşü.** Üretilen her belge bir belge kaydı oluşturur; imzalı taraması bu kayda geri yüklenir ve ilgili kaydın dosyası olur.

## 3D

`scene` parçası iki listedir: geometrinin nereden geldiğini söyleyen kaynaklar ve neyin hangi renkte görüneceğini söyleyen katmanlar. Geometri dosyası durum taşımaz; renk her zaman güncel kayıttan gelir.

```json
"scene": {
  "origin": { "e": 529.0, "n": 1094.3, "el": 108.4 },
  "ground": { "image": "files/layout.webp", "fit": [ { "px": [120, 80], "en": [0, 0] }, { "px": [2210, 1480], "en": [1300, 1900] } ] },
  "sources": [
    { "id": "iso_routes", "generator": "iso_pdf", "from": "isometric.drawing",
      "objects": { "segment": { "record_type": "spool", "match": ["iso", "spool_no"] },
                   "point":   { "record_type": "weld",  "match": ["iso", "weld_no"] } } }
  ],
  "layers": [
    { "id": "fabrication", "label": { "tr": "İmalat durumu" },
      "target": "spool", "color_by": "shop_done_percent",
      "scale": [ { "is": 100, "color": "green" }, { "gt": 0, "color": "gray" }, { "otherwise": true, "color": "faded" } ] },
    { "id": "by_test_package", "label": { "tr": "Test paketine göre" },
      "target": "spool", "color_by": "test_package", "palette": "categorical" }
  ]
}
```

**Geometri kaynakları.** Her kaynak bir üreteci adlandırır ve üretilen nesnelerin hangi kayda bağlanacağını söyler. Üreteçler motorun genişleme noktasıdır.

| Üreteç | Girdi | Durum |
| --- | --- | --- |
| `iso_pdf` | İzometri PDF’i | Faz 4; rota kurma adımı henüz kanıtlanmadı |
| `pipe_file` | Tasarım yazılımından boru dosyası (PCF, IDF) | Faz 4 |
| `model_file` | Hazır 3D model (IFC, glTF) | Sonra |
| `primitive` | Kayıttaki konum ve ölçülerden basit gövde: kutu, silindir | Sonra; ekipman için |
| `plate_layout` | Tank çapı, kat sayısı ve levha ölçüleri | Sonra |

**Katman.** `target` boyanacak kayıt türü, `color_by` bir alan, toplanan değer ya da göstergedir. Sayısal değer için `scale` (aralık ve renk), kategorik değer için `palette` kullanılır. `visible_when` ile koşula uymayan nesneler gizlenir. Kullanıcı “testi biten paketleri yeşil yap” dediğinde yapay zekâ bu listeye bir katman ekler.

**Nesne ve kayıt eşleşmesi.** Bir nesne kayıtla eşleşmezse sahnede nötr renkte görünür ve “kaydı olmayan nesneler” listesine düşer; kaydı olup nesnesi olmayanlar da ayrı listelenir. Mevcut 3D sitesindeki “weld log’da var, çizimi yok” listesi bunun karşılığıdır.

## Roller ve yetkiler

Rol, projeye özel bir yetki kümesidir ve dört düzeyde yazılır: modül, kayıt türü, iş akışı adımı ve alan. Aşağıdaki on bir rol, ilk paketlerle gelecek varsayılan öneridir ve müşteri değiştirebilir. Her rol birleştirilmiş tanımda proje düzeyinde tanımlanır ve geldiği paketi `package` alanında taşır. Bir rol, ona atıf yapan en alttaki pakette durur: NCR ve görev akışları dokuz role atıf yaptığı için dokuzu `core`'dadır; NDT firması `welding`'de, işveren saha ve devreye alma `piping`'dedir. Roldeki yetkiler hedeflerine aittir ve atıf kuralına tabi değildir; bir paket, gerektirdiği paketin rolüne `extend_roles` ile yetki ekler.

```json
"roles": {
  "subcon_quality": {
    "label": { "tr": "Taşeron kalite sorumlusu" },
    "package": "core",
    "party_scope": "own",
    "modules": ["weld_log", "inspections", "punch", "ncr"],
    "records": { "weld": ["read", "update"], "punch_item": ["read", "create", "update"] },
    "hidden_fields": { "line": ["weld_count", "progress_percent"] },
    "definition": "none", "ai_spend": false
  }
}
```

`party_scope: "own"` rolü yalnız kendi firmasının kayıtlarıyla sınırlar; `"assigned"` rolü kendi firmasının kayıtlarına ek olarak yalnız ona atanan işi görür; `"all"` bütün kayıtları. Hangi kaydın kime açıldığı kayıt türünün `party_access` parçasındadır ("Firma kapsamı"). İş akışı adımı yetkileri rolde değil, adımın `submit_roles` ve `approve_roles` listelerinde durur. Dar kapsamlı rol adımı yalnız kendi işi olan kayıtta gönderir: sahibi, ikinci firması, açanı ya da kendisine atanan. Bağdan (`via`) ya da ortaklıktan (`shared`) okuduğu kayıtta gönderemez (karar 0007 kural 2 eki; motorda `checkStep`).

**Eylemler** (`records`): okuma, oluşturma, düzenleme, silme, dışa aktarma, içe aktarma ve atama (`assign`). `read` olmadan öteki eylem hatadır; `assign` yalnız `party_access.assignable` yazan türde olur.

**Alan listeleri.** Rol, kayıt türü başına üç liste taşıyabilir (karar 0014, §5):

| Liste | Anlamı |
| --- | --- |
| `hidden_fields` | Rol bu alanları hiç görmez |
| `readonly_fields` | Görür, yazamaz. Alanın kendi kuralı olan `editable_by` ayrıca geçerlidir |
| `visible_fields` | Rol bu türde yalnız bunları görür. Anahtar ve firma alanları her zaman görünür; motorun öteki alanları (durum, "kimde", adım alanları, `created_at`, `created_by`, `updated_at`, `updated_by`) ve sonradan eklenen alanlar listede yoksa gizlidir. İki listede birden geçen alan gizli kalır |

`id` ve `version` her zaman döner: gizlenemez ve hiçbir listeye yazılmaz. `id` olmadan bağ kurulamaz, `version` olmadan eşzamanlı değişiklik fark edilemez; ikisi de bilgi taşımaz.

Üçü de (ve `whole.fields`) aynı dört yazımı kabul eder: alan (`note`), alan grubunun tamamı (`sides`), grubun bir alanı (`sides.material_grade`), bağlantının ek alanı ya da tablonun sütunu (`welds.result`, `readings.value`). Grup kendi kimliğiyle yazılır, öğesiyle (`side_1`) değil. Bir yol içindekileri de kapsar. `visible_fields` içinde yalnız iç yol yazılmışsa grup, bağlantı ya da tablo yalnız o parçasıyla görünür.

Doğrulayıcı şunları hata sayar:

- olmayan yol; listeye yazılmış `id` ya da `version`; gizlenen anahtar ya da firma alanı;
- `create` yetkisi olan role gizli, listesinin dışında ya da salt okunur kalan zorunlu ve varsayılansız alan. `own` kapsamlı rolde `party_field` bunun dışındadır: motor onu kişinin firmasıyla doldurur, rol yazmaz. Boş metin, yalnız boşluktan oluşan metin, boş liste ve boş nesne zorunlu alanın varsayılanı olamaz;
- `visible_fields` içinde yazılı olup gizli bir alandan hesaplandığı için gizli kalan alan. Neye bağlı olduğu izlenemeyen alan da gizli kalır ve söylenir;
- türü okuyan role gizli bir alandan türeyen (ya da `visible_when` koşulunda ona bakan) anahtar ya da firma alanı: her zaman göründüğü için gizli alanı açık ederdi.

Bir alanın hangi alanlardan hesaplandığını `visibilityDependencies` (`libs/definition`, karşılığı `tools/visibility.py`) sonuna kadar izleyerek verir: formül, koşul, toplamın bağı, alanı, süzgeci, sırası, ölçüsü ve göstergesinin okuduğu alanlar (göstergenin formülündeki koşul ve yollar dahil). Bağlantının ek alanı ve tablonun sütunu, kabının `visible_when` koşulunun okuduklarını da taşır.

**Varsayılan ret.** Dar kapsamlı rol, kendi kapsamına hiçbir şeyin açmadığı bir türde yetki taşıyamaz (`role_scope_undefined`). `party_field`, kapsamı sayan bir yol, `own` için `party_access.field`, `assigned` için `assignable` açar. Kural olağan doğrulamanın parçasıdır (4-1b). Hazır paketlerin `core` 1.0.0, `welding` 1.0.0 ve `piping` 1.1.0 dahil önceki sürümleri ona uymaz: onlarla kurulmuş proje açılır, ama tanımını değiştiren hiçbir istek (rol değişikliği dahil) kabul edilmez.

**Projede açılan rol** `package` taşımaz; paket dosyasındaki rolde `package` zorunludur.

**Roller sabit değildir.** Aşağıdaki liste yalnızca başlangıç önerisidir. Proje yöneticisi bir rol yönetimi ekranından yeni rol oluşturur, mevcut rolü kopyalar, adını değiştirir, kaldırır ve dört düzeydeki her yetkiyi tek tek açıp kapatır. Bu işlemler tanım değişikliğidir: yapay zekâ gerektirmez, bakiye harcamaz, sürüm olarak saklanır ve geri alınabilir. İki koruma vardır: bir adımı onaylayabilecek hiçbir rol kalmıyorsa değişiklik uygulanmaz, ve içinde kullanıcı bulunan bir rol kaldırılmadan önce kullanıcıların hangi role taşınacağı sorulur.

**Önerilen roller**

| Rol | Taraf | Özeti |
| --- | --- | --- |
| Proje yöneticisi | Yüklenici | Kullanıcılar, proje tanımı ve yapay zekâ bakiyesi |
| Kalite mühendisi | Yüklenici | Yüklenici tarafının onay yetkilisi |
| İnspektör | Yüklenici | Fit-up ve gözle muayeneyi gönderir, NDT talebi açar |
| Kaynak mühendisi | Yüklenici | WPS, PQR, kaynakçı sicili ve kaynakçı testleri |
| İmalat ve saha mühendisi | Yüklenici | Weld log, izometri, test paketi hazırlığı |
| Taşeron kalite sorumlusu | Taşeron | Kendi firmasının kayıtlarını görür ve girer; kendisine verilen izometriyi, montajını yapacağı spool'u, kaynağının bulunduğu NDT raporunu ve kendi test paketinin tamamını okur |
| NDT firması | Üçüncü taraf | Kendisine gönderilen talepleri görür, NDT raporu girer |
| İşveren kalite | İşveren | Durma ve tanık noktalarını, uygunsuzluk ve punch kapanışını onaylar |
| Üçüncü taraf muayene | Üçüncü taraf | Yalnız kendisine atanan işi ve onun belgelerini görür; tanık ve durma noktaları, kaynakçı testi şahitliği |
| İşveren saha ve devreye alma | İşveren | Test paketi ve punch kabulü |
| Salt okunur | Herhangi | Yönetim ve denetçi |

**Varsayılan kurallar**

- Gönderen kişi aynı kaydı onaylayamaz.
- Taşeron rolleri kendi firmasının kayıtlarını görür; başka firmaların kaynakçıları ve kaynakları gizlidir. Başka firmanın kaydını yalnız okuyarak gördüğü yerler karar 0020'de tek tek yazılıdır.
- İşveren ve üçüncü taraf rolleri yalnız muayene planında kendilerine durma ya da tanık noktası verilmiş adımları onaylar. İşveren öteki kayıtları da görür; üçüncü taraf yalnız kendi firmasının kayıtlarını ve kendisine atanan işi görür (`party_scope: "assigned"`, "Firma kapsamı").
- Onay silinmez, gerekçeyle geri alınır.
- Proje tanımını değiştirmek ve yapay zekâ bakiyesi harcamak ayrı iki yetkidir; varsayılan olarak yalnız proje yöneticisindedir. Kullanım kişi bazında raporlanır.

Eylem bazında tam yetki matrisi (on sekiz eylem, on bir rol) boru paketinin tanımıyla birlikte yazılacaktır; bu öneri sahadaki yaygın düzene dayanır ve 18 Aralık 2026’da onaylandı.

## Zamanlanmış işler ve dış veri

Zamanlanmış iş, belirli saatte kendiliğinden çalışan bir işlemdir; dış veri kaynağı, motorun dışından düzenli çekilen veridir.

```json
"schedules": [
  { "id": "daily_weld_log_mail", "at": "08:00", "days": "weekdays",
    "do": { "send": { "template": "official_weld_log", "to": "lists.daily_report" } } },
  { "id": "weekly_improvement", "at": "mon 08:00",
    "do": { "analysis": "welding_process_improvement", "period_days": 21 }, "uses_ai": true },
  { "id": "pending_approvals", "every": "4h",
    "do": { "notify": { "queue": "weld_inspection", "to": "approvers" } } }
],
"data_sources": [
  { "id": "weather", "type": "weather", "location": { "lat": 41.57, "lon": 32.05 },
    "history_days": 365, "forecast_days": 14,
    "fields": ["temp_min", "temp_max", "wind_max", "rain_mm", "humidity"],
    "record_type": "weather_day" }
]
```

- `do` dört işlemden biridir: `send` (şablonu üret ve gönder), `analysis` (yapay zekâ analizi çalıştır ve arşivle), `notify` (bildir) ve `rule` (bir kuralı çalıştır).
- `uses_ai: true` olan işler bakiye harcar. Bu işler için aylık üst sınır konur ve bakiye yetmezse iş atlanıp proje yöneticisine bildirilir.
- Dış veri olağan bir kayıt türüne yazılır. Hava verisi günlük kayıt olur; kurallar ve göstergeler onu diğer kayıtlar gibi kullanır. Örnekteki konum yer tutucudur.

## Boru paketinin şemadaki karşılığı

Mevcut sitenin her modülü şemanın parçalarıyla kurulabiliyor; aşağıdaki tablo hangi modülün hangi parçalardan oluşacağını gösterir. Boru paketinin tam tanımı bu tablodan yazılacaktır. Karar 0002'den sonra bu modüller üç pakete dağılır: Gözlem ve NCR ile Görevler `core`, Kaynakçı ve WPS `welding`, diğerleri `piping` paketindedir ("Paketler" bölümündeki tablo).

| Modül | Kayıt türleri | İş akışları | Kurallar | Göstergeler |
| --- | --- | --- | --- | --- |
| Weld log | Kaynak, spool, izometri, hat |  | NDT yüzdesi atama | Kaynak adedi, inch-dia, ilerleme |
| Saha muayeneleri | Kaynak (adım alanları), ret kaydı | Fit-up ve kaynak muayenesi | Kaynakçı nitelik denetimi | Müfettiş ret oranı |
| NDT | NDT kuralı, talep, rapor, ceza ataması | Talep durumu | Ceza kaynağı atama, talebe otomatik ekleme | Bekleyen iş, ret oranı, tamir oranı |
| İzometriler | İzometri, çıkarılan kaynak taslağı | Çıkar, incele, uygula | Revizyon farkı | Eşleşen ve eşleşmeyen kaynak |
| Test paketleri | Test paketi, punch kalemi, belge | Paket durum zinciri, punch kapanışı | Teste serbest bırakma koşulu | Durum ve taraf dağılımı |
| Gözlem ve NCR | Uygunsuzluk | Açma, kabul, faaliyet, kapatma, kalite güvence onayı | Süre aşımı bildirimi | Açık ve kapanan sayısı |
| Kaynakçı ve WPS | Kaynakçı, WPS, PQR, sarf malzeme, makine | Kaynakçı testi | Süre sonu uyarısı, ilk üç kaynak RT’si | Kaynakçı üretimi ve ret oranı |
| Görevler | Görev | Açık, tamamlandı | Analizden görev açma | Açık ve geciken görev |
| Raporlama |  |  |  | Yukarıdaki göstergelerden panolar |

**Şemada karşılığı eksik kalan iki iş**

- **İzometriden veri çıkarma** bir kural değil, motorun yapay zekâ katmanındaki hazır bir işlemdir. Tanım yalnız çıkarılan alanların hangi kayıt türüne yazılacağını söyler.
- **RT güvenlik bölgesi haritası** `plan` görünümünü gerektirir; ilk sürümde yoktur.

## Kaynakçı testi akışı önerisi

Kaynakçı testi, talepten kaynakçı numarasının verilmesine kadar sekiz adımlı bir akıştır. Mevcut sitede yoktur; aşağıdaki öneri sahadaki yaygın düzene dayanır ve 18 Aralık 2026’da onaylandı.

| No | Adım | Kim | Kaydedilen | Sonraki durum |
| --- | --- | --- | --- | --- |
| 1 | Talep | Kaynak mühendisi | Kaynakçı, firma, standart, WPS, yöntem, malzeme, kalınlık, çap, pozisyon | Talep edildi |
| 2 | Onay ve planlama | Kalite mühendisi; gerekirse işveren | Test eden kişi ve kuruluş, tarih | Planlandı |
| 3 | Test kaynağı | Test eden ya da üçüncü taraf şahitliğinde | Kupon numarası, parametreler, tarih, fotoğraf | Kaynak yapıldı |
| 4 | Gözle muayene | İnspektör | Sonuç | Uygun ya da ret |
| 5 | NDT ve mekanik test | NDT firması girer, kalite mühendisi onaylar | Yöntem, rapor numarası, sonuç, rapor dosyası | Sonuç bekleniyor |
| 6 | Karar | Test eden ya da üçüncü taraf | Başarılı ya da başarısız | Başarılı ya da başarısız |
| 7 | Sertifika | Kaynak mühendisi yükler, kalite mühendisi onaylar | Sertifika numarası, kapsam, tarih, dosya | Sertifikalı |
| 8 | Kaynakçı numarası | Kaynak mühendisi atar | Kaynakçı numarası (adaylıktaki deneme numarasının yerine geçer) | Aktif |

**Kayıt türleri.** Test talebi, test kuponu, test sonucu, yeterlilik (sertifika), kaynakçı ve test eden. Bir kaynakçının birden çok yeterliliği olur; her yeterlilik kendi kapsamını ve bitiş tarihini taşır.

**Kapsam önerisi.** Sistem testten yeterliliğin kapsamını önerir: yöntem, malzeme grubu, kalınlık ve çap aralığı, pozisyon, dolgu malzemesi türü. Değerler standardın tablolarından gelir; sistem öneriyi dayandığı maddeyle gösterir, kapsamı kaynak mühendisi onaylar. Bu, kural kütüphanesinin ilk içeriği olacaktır ve standart tabloları birincil metinden doğrulanmadan yüklenmeyecektir.

**Ret ve tekrar.** Başarısız testte yeni talep aynı kaynakçıya bağlanır ve deneme sayısı tutulur. Tekrar test koşulları standarda göre değişir ve doğrulanmalıdır.

**Süreklilik ve süre sonu.** Sistem kaynakçının her yöntemdeki son kaynak tarihini weld log’dan alır. Bitişe ya da süreklilik sınırına yaklaşıldığında uyarır, sınır aşılınca yeterliliği askıya alır. Süreler (altı ay kullanılmama, geçerlilik yılı) standarda göre ayardır; değerleri doğrulanmalıdır.

**Kaynak muayenesindeki denetimler**

| Denetim | Sonuç |
| --- | --- |
| Kaynakçı aktif | Engeller |
| Yeterlilik süresi dolmamış ve süreklilik bozulmamış | Engeller |
| Yöntem ve malzeme grubu kapsam içinde | Engeller |
| Kalınlık ve çap kapsam içinde | Engeller; mühendis gerekçeyle istisna açabilir |
| WPS onaylı ve PQR’a bağlı | Engeller |
| Yeterlilik bitişine 30 günden az kalmış | Uyarır |
| Kaynakçı başka firmaya kayıtlı | Uyarır |

Hangi denetimin engelleyeceği, hangisinin uyaracağı proje ayarıdır; tablo önerilen varsayılandır.

## Tasarım sınavı

Şema, boru dışındaki üç disiplinle sınandı ve dokuz bulgu çıktı: beşi şemanın ilk sürümüne eklendi, ikisi sonraya bırakıldı, ikisi şema değişikliği gerektirmiyor. Sınavı, şemayı yazmayan ayrı bir inceleyici yaptı: API 650 tank montajı, döner ekipman montajı ve çelik yapı montajını bu şemayla tarif etmeye çalıştı ve sığmayan yerleri raporladı.

**Sığan kısımlar.** Üç disiplinde de kayıt türleri, muayene akışları, durum zincirleri, tablodan kural, tonaj ve boy ile ilerleme, 3D renk katmanları ve parçalı ya da tek parça ekipman mevcut yapıyla tarif edilebildi.

**Bulgular ve kararlar**

| Bulgu | Nerede çıktı | Karar |
| --- | --- | --- |
| Ölçüm seti için yapı yok: bir muayenede çok okuma, tolerans, geçti ya da kaldı | Tank boyut kontrolleri, hizalama okumaları, boya kalınlığı | Şimdi eklendi: `table` alan tipi |
| Kayıtlar arası soru sorulamıyor: “kaynakçının daha önce onaylı dikişi var mı”, “bir önceki okuma” | Tankta kaynakçının ilk dikişi, oturma ölçümleri | Şimdi eklendi: `related` koşulu ve `previous` toplamı |
| Tekrarlayan adım yok: geçene kadar yinelenen deneme | Yağ flushing numuneleri, tekrar testler, hidrotest dolum aşamaları | Şimdi eklendi: adımda `repeat` |
| Çoktan çoğa bağlantıda ek bilgi tutulamıyor: hangi kaynakçı dikişin hangi metresini yaptı, hangi cıvata lotu hangi bağlantıda | Tank dikişleri, cıvatalı bağlantılar | Şimdi eklendi: bağlantıda `through` |
| Konum bilgisi yok: dikiş boyunca metre aralığı, tank çevresinde açı | RT noktası ve hata yeri | Şimdi eklendi: `range` alan tipi; görsel gösterimi sonra |
| Örnekleme kuralı yok: yüzde, en az adet, başarısızlıkta kapsamı genişlet, rastgele seçim | RT noktaları, cıvata sıkma kontrolü | Sonra; kurallarda `sample` işlemi için yer ayrıldı |
| İki katlı toplama yok: alan ortalamalarının en küçüğü | Boya kalınlığı kabul ölçütü | Sonra; `table` alanındaki grup toplamı çoğu durumu karşılar |
| Ölçü aleti ve kalibrasyon izlenebilirliği yok | Üç disiplin | Şema değişikliği gerekmez: ortak modülde ölçü aleti kayıt türü ve süresi dolmuş aleti engelleyen denetim kuralı |
| Standart tabloları boş | Üç disiplin | Bilinen durum; kural kütüphanesi paketlerle birlikte dolacak |

**Eklenen beş yapı**

`table` alan tipi, kaydın içinde satırlardan oluşan bir okuma setidir. Sütunları tanımlıdır, satırları serbest ya da bir listeye bağlıdır, tolerans bir ifadedir ve sonuç kendiliğinden hesaplanır. Tablo görünümündeki bütün toplu giriş davranışları burada da geçerlidir.

```json
"readings": {
  "type": "table",
  "rows": { "over": "dial_positions" },
  "columns": {
    "vertical":   { "type": "number", "unit": "mm", "decimals": 2 },
    "horizontal": { "type": "number", "unit": "mm", "decimals": 2 }
  },
  "tolerance": { "abs_max": "settings.alignment_tolerance_mm" },
  "result": "all_within",
  "summary": { "max_abs": "max", "average": "avg" },
  "instrument": { "type": "link", "to": "instrument", "required": true }
}
```

`related` koşulu, başka kayıtlara bakarak karar verir. Aşağıdaki koşul, kaynakçının daha önce RT’den geçmiş dikişi yoksa doğrudur.

```json
{ "related": "weld", "where": { "all": [ { "field": "welders", "shares": "this.welders" },
                                       { "field": "rt.result", "is": "acc" } ] },
  "count": { "is": 0 } }
```

`previous` toplamı, aynı üst kaydın bir önceki satırını verir; oturma ölçümünde “önceki okumaya göre fark” böyle hesaplanır.

`repeat`, bir adımın geçene kadar yinelenmesini sağlar. Her deneme kendi sonucu ve tarihiyle saklanır; deneme sayısı gösterge olarak kullanılabilir.

```json
{ "id": "flushing_sample", "form": "sample_form", "repeat": { "until": { "field": "result", "is": "pass" }, "max": 10 } }
```

`through`, çoklu bağlantının her bağına alan ekler.

```json
"welders": { "type": "link", "to": "welder", "many": true,
             "through": { "from_m": { "type": "number", "unit": "m" }, "to_m": { "type": "number", "unit": "m" }, "pass": { "type": "choice", "options": "weld_passes" } } }
```

`range` alan tipi bir başlangıç ve bitiş değeri tutar (metre, açı, kot). Hata yeri ve RT noktası böyle kaydedilir; 3D ve plan üzerinde gösterimi sonraki sürümdedir.

**Sınavın sınırı.** Sınav kâğıt üzerinde ve tek inceleyiciyle yapıldı; inceleyici API 650 ve benzeri standartların maddelerini metinden doğrulamadı. Asıl sınav, tank ya da ekipman paketinin gerçek belgelerle (ITP, form şablonları) tanımlanması olacaktır.

## Paket yazımından gelen düzeltmeler

Boru paketinin tamamı bu şemayla yazıldı ve yazım 47 belirsizlik ile 17 ifade edilemeyen gereksinim çıkardı. Bu bölüm her biri için verilen kararı kaydeder. Bundan sonra geçerli kaynak, makinece okunur şema dosyasıdır (`definition.schema.json`); bu doküman onu açıklar ve örnekleri kısaltılmıştır.

**Kabul edilen eklemeler.** Aşağıdakiler şema dosyasında ve boru paketinde uygulanmış durumdadır.

| Konu | Karar |
| --- | --- |
| Sabit ile atıf | Alan atıfları önekle yazılır: `this.`, `item.`, `source.`, `lookup.`, `link.`, `settings.`; ayrıca `today`. Öneksiz her metin sabittir |
| `each` | Koşul, çoklu bağlantıdaki her kayıt için ayrı sınanır; koşul sözlüğüne eklendi |
| Hesap ifadesi | Hesaplanan alan ve gösterge birleşimi için küçük bir ifade biçimi: sayı, alan yolu, `{op, args}` (toplama, çıkarma, çarpma, bölme, en küçük, en büyük, yuvarlama, gün farkı, gün ekleme, birleştirme) ve `{cases}`. Serbest kod yoktur |
| Kategorik hesap | Hesaplanan alan bir seçim listesine bağlanabilir; durum alanları kural yazmadan türetilir |
| Toplanan değerde alan | `sum`, `min`, `max`, `avg`, `latest`, `previous` için toplanacak alan `field` ile verilir |
| Alan grubunda istisna | `only_for` ile bir alan yalnız bazı öğelere açılır (hata boyu yalnız RT ve PAUT) |
| Akış durumu | Muayene akışının durum değeri `<adım>:pending`, `:approved` ya da `:rejected` olur |
| Adım olayları | Motor, gönderim, onay, ret ve geri alma olaylarını `step_event` adıyla sorgulanabilir kılar; inspektör ret oranı buradan hesaplanır |
| Muayene noktaları | `points` anahtarları taraf değil roldur |
| Durum zinciri | Durumlar etiket ve rol taşıyan nesnelerdir; `transitions`: `forward`, `forward_and_back`, `any` ya da açık liste. Kaydın kimde olduğu firma değil seçim listesidir (aynı firmanın kalite ve inşaat birimleri ayrılır) |
| Tetikleyiciler | `step:<adım>:submit` eklendi |
| Onay geri alma | Yetkili roller akışta `revoke_roles` ile yazılır |
| Motor işlemi | Adıma `operation` bağlanabilir; izometriden veri çıkarma ve weld log’a uygulama böyle çağrılır |
| Atama ve kayıt açma | `source_field`, `target_field` ve `collect` (seçili kayıtlardan tek kayıt açma); görev açmanın gövdesi tanımlandı |
| Denetimin şiddeti | `else` bir ayarı gösterebilir: engelle, uyar, kapalı. Mühendisin gerekçeli istisnası `exception_field` ile açılır |
| Bağın ek alanları | `through` alanları kuralda `link.<alan>` ile okunur |
| Görünümler | Tabloda kalıcı süzgeç, sıralama, bağlı içe aktarmalar ve seçili satırlarda çalışan işlemler; formda telefon işareti; alt menü (karar 0002 ile kaldırıldı); kuyruk ayrıca tanımlanabilir |
| İçe aktarma | `submit_step` ile yüklenen satırlar doğrudan onaya gönderilir |
| Roller | Kayıt düzeyinde altı eylem: okuma, oluşturma, düzenleme, silme, dışa aktarma, içe aktarma. Tanım yetkisi üç düzey: yok, görür, düzenler. Kullanıcı yönetimi ayrı yetkidir |
| Zamanlanmış analiz | Girdi göstergeleri, arşiv kayıt türü ve zorunlu aylık bakiye üst sınırı |
| Alıcı listeleri ve gruplamalar | `project.lists` ve `project.groupings` altında durur |
| Etiketler | Her etiket projenin bütün dillerinde bulunmak zorundadır |

**NDT ilişkisi tek yerde (İş 1'de uygulandı).** Kaynaktaki NDT talep ve rapor bağlantıları ile talep ve rapordaki kaynak listesi aynı ilişkiyi iki yerde tutuyor ve iki kuralla (`ndt_request_to_weld_log`, `ndt_report_to_weld_log`) eşitleniyordu. Bu, “hiçbir bilgi iki yerde yazılmaz” ilkesine aykırıydı. Uygulanan karar: ilişki yalnız talep (`ndt_request.welds`) ve raporda (`ndt_report.welds`) durur; her kaynağın sonucu, hata tipi, hata açıklaması, hata boyu, hata yeri ve film numarası rapor bağının ek alanlarıdır. Kaynağın `ndt` grubundaki `request`, `report`, `report_date`, `result`, `defect`, `defect_type`, `defect_length_mm` ve `film_no` alanları, aynı yöntemin talep ya da raporlarından `latest` ile toplanan değerlerdir; `requirement_percent` kayıtta saklanmaya devam eder. İki eşitleme kuralı kaldırıldı. Bunu yazabilmek için şemaya ve doğrulayıcıya iki şey eklendi: toplanan değerin `field` özelliğinde `link.<alan>` ve alan grubundaki toplanan değerin `where` koşulunda değer olarak `{method}`. `rt.result` gibi alanları okuyan göstergeler, kurallar, görünümler ve şablonlar değişmedi. Hiçbir içe aktarma bu alanlara yazmıyordu; Faz 1'de toplanan değerler boş gösterildiği için NDT sonuçları Faz 2'de toplanan değerlerle birlikte görünür.

**İfade edilemeyenler için kararlar**

| Gereksinim | Karar | Ne zaman |
| --- | --- | --- |
| Kaynakçı başına günlük ortalama (PR-1) | Toplamlara ve gösterge ölçümüne `count_distinct` eklendi; pakette `welder_daily_avg_inch_dia` göstergesi ve verimlilik panosunda tablosu var | Faz 1 (İş 1'de uygulandı) |
| Yüzde dağılım (TP-10) | Göstergeye `share_of` eklenir: değerin grup toplamına oranı | Faz 2 |
| Yöntem bazında yinelenen göstergeler | Göstergeye `repeat_over` eklenir; yedi yöntem için tek tanım yeter | Faz 2 |
| Kuyrukta kayıtlı süzgeç (SI-3) | Kuyruk görünümü tablonun süzgeç özelliklerini alır | Faz 2 |
| Bekleme nedeni (ND-4) | Koşullu hesaplanan alanla yazılabiliyor; pakete eklenecek | Faz 2 |
| Üretilen belge kaydı (SI-8, TP-5) | Motor `document` adıyla hazır bir kayıt türü sağlar | Faz 2 |
| Kaynakçının ilk üç kaynağı (ND-12) | Toplamlara sıra numarası (`rank`) eklenir; çok kaynakçılı kaynakta her kaynakçı ayrı sayılır | Faz 2 |
| Yöntem bazında süreklilik | Toplanan değer iki bağlantı üzerinden ve süzgeçle yazılabilir hale gelir | Faz 2, kaynakçı testi modülüyle |
| Anlık analiz ve tek öneriden görev (RR-4, RR-5) | Kural işlemlerine `analysis` eklenir; analiz önerileri satır olarak saklanır ve satırdan görev açılır | Faz 3 |
| Bildirim kanalları (TS-6) | `project.channels`: uygulama içi ve e-posta. Mesajlaşma uygulamaları sonra | Faz 2; mesajlaşma sonra |
| PDF havuzları (WL-7) | Dosya adı kalıbıyla kayda eşleyen dosya içe aktarması | Faz 2 |
| Bulut klasöründen çizim seçme (IS-1) | Bağlayıcı kavramı gerekir | Sonra |
| RT güvenlik bölgesi haritası (ND-11) | `plan` görünümü | Sonra |
| Destek asistanı (TS-5) | Tanımın değil motorun özelliğidir | Faz 3 |
| Telefondan giriş (SI-10, OB-4, TP-9) | Formdaki telefon işareti yeterlidir; ekran düzeni motorun işidir | Faz 2 |
| Panonun tek Excel olarak indirilmesi (QA-2) | Pano dışa aktarımı: her parça bir sayfa | Faz 2 |
| Kaynakçı testi kapsam önerisi | Kural kütüphanesinin ilk içeriği; standart tabloları birincil metinden doğrulanmadan yüklenmez | Sonra |

**Doğrulayıcının bilinen sınırları.** Koşullardaki değerlerin tipi, rolün ilgili modüle erişimi ve onaylayabilecek ikinci bir kişinin varlığı İş 1'de denetime girdi (kurallar `docs/06-paket-yazimi-notlari.md` içinde, "Doğrulayıcının bilinen sınırları"). Ayrılmalı görevde kesin denetim üye sayılarını gerektirir: motor rol başına üye sayısını verirse doğrulayıcı onaylayabilecek ikinci kişinin bulunmadığı adımı kesin olarak bulur; sayılar verilmezse yalnız hiçbir onaylayıcı rolün kayda erişemediği adımı bulur. Mevcut veriyle uyum denetimi veri gerektirdiği için motorun içinde çalışacak.

## Modül ve paket modelinden gelen düzeltmeler

18 Aralık 2026'da `docs/kararlar/0002-modul-ve-paket-modeli.md` onaylandı. Bu doküman "Modüller" ve "Paketler" bölümlerinde kararı açıklar; çelişki olursa karar kaydı ve şema dosyası geçerlidir.

| Konu | Karar |
| --- | --- |
| Kaldırılanlar | Modüldeki `discipline` alanı, modüldeki `record_types` listesi ve menüdeki alt menü nesnesi. Yukarıdaki "Görünümler" satırındaki alt menü kararı geçersizdir |
| Eklenenler | Her parçada `module` alanı; rolde `package` alanı; modülde `package`, `order` ve `requires`; düz `menu` listesi (yalnız tablo, kuyruk, pano, matris, sahne); `project.packages` (`requires` dahil); paket başlığı; paket dosyasında `extend_record_types` (`add_to_filters` dahil) ve `extend_roles`; birleştirilmiş görünümde `extensions` listesi |
| Taşınanlar | Analiz arşivi kayıt türü boru raporlamasından `core`'daki ayrı `analysis` modülüne taşınır. NCR'nin izometri ve kaynak bağlantıları `core`'dan çıkar, boru paketi bunları `extend_record_types` ile ekler |
| Doğrulayıcı | Sahiplik, atıf kuralı, paket bağımlılığı ve kimlik çakışması denetimleri; her biri için bozma testi |

## Tablo ve durum gösteriminden gelen düzeltmeler (karar 0003)

18 Aralık 2026'da `docs/kararlar/0003-tablo-ve-durum-gosterimi.md` onaylandı. Bu doküman "Görünümler ve toplu düzenleme" ile "İş akışları" bölümlerinde kararı açıklar; çelişki olursa karar kaydı ve şema dosyası geçerlidir.

| Konu | Karar |
| --- | --- |
| Dondurulan sütunlar | `frozen` sayı değil sütun listesidir; varsayılan olarak kayıt türünün `key` alanları dondurulur |
| Alan grubu sütunu | Sütunda `{ group, summary }` nesnesi; `summary` tanımlı grup daraltılmış açılır ve genişletilebilir |
| Durum gösterimi | Dört ton (`done`, `wait`, `err`, `none`). Muayene akışı etiketini motor adım etiketinden ve kendi çeviri dosyasındaki durum sözcüğünden üretir; durum zinciri durumunda isteğe bağlı `tone` |
| Satır seçimi | Hücre aralığından ayrı satır seçimi; `actions` toplu seçim çubuğunda görünür. Satır seçimi Faz 1, `actions` Faz 2 |
| Adım formu | Adımın `form` görünümü iş akışıyla aynı modüle aittir; doğrulayıcı denetler |
| Gönderen ve onaylayan | Oturumdaki hesaptan gelir, elle yazılmaz ya da seçilmez. Motor her adım için dört salt okunur alan ekler (`<adım>_submitted_by`, `_submitted_at`, `_approved_by`, `_approved_at`); aynı adla alan tanımlamak hatadır |
| Disiplin adı | Boru paketinin etiketi "Boru" / "Piping" |
| Doğrulayıcı | `frozen` ve `summary` denetimleri ile adım formunun modül denetimi, her biri için bozma testiyle; ayrıca motorun eklediği adım alanlarıyla ad çakışması hata verir |

## Yetki katmanından gelen düzeltmeler (karar 0014)

22 Aralık 2026, parça 4-1a. Şema, iki doğrulayıcı ve iki birleştirici bu yapıları tanır; hazır paketler 23 Aralık 2026'dan beri kullanır (4-1b; `core` ve `welding` 1.1.0, `piping` 1.2.0; içerik karar 0020). Dosyaları kapalı tutan sıkı biçimin örneği `tools/fixtures/access_example.json` içindedir.

| Konu | Karar |
| --- | --- |
| Rol | `readonly_fields`, `visible_fields`, dört yol yazımı, `party_scope: "assigned"`, `assign` eylemi, isteğe bağlı `package` ("Roller ve yetkiler") |
| Kayıt türü | `party_access`: `field`, `via`, `shared`, `assignable` ("Kayıt türleri ve alanlar", "Firma kapsamı") |
| Ekleme | `extend_record_types` yol da ekler, `fields` isteğe bağlıdır; `extend_roles` üç alan listesini de taşır ("Paketler") |
| Doğrulayıcı | Yol, alan listesi, eylem ve sahiplik kuralları, gizli ya da `whole` ile kapanan alandan türeyen alanlar, motorun ayrılmış adları; her biri için bozma testi (`tools/fixtures/access_cases.json`, iki dil aynı dosyayı okur). Alan grubunun kimliği türün bir alanıyla aynı olamaz, çünkü alan listesinde hangisinin yazıldığı anlaşılmazdı |

## Doğrulama ve sürümleme

Tanım her değiştiğinde motor önce değişikliği sınar, sonra yeni bir sürüm olarak kaydeder. Geçersiz bir tanım hiçbir zaman projeye uygulanmaz.

**Değişiklik bir yamadır.** Ekrandan ya da yapay zekâdan gelen her düzenleme, tanımın tamamı değil, “şu parçaya şunu ekle, şunu değiştir” biçiminde küçük bir değişiklik listesidir. Kullanıcı uygulamadan önce farkı görür; her yama yapanı, zamanı ve gerekçesiyle saklanır ve geri alınabilir.

**Yamanın biçimi.** Yama, sırayla uygulanan `add`, `replace`, `remove` işlemlerinin listesidir (`{ "ops": [...] }`). Yol `/` ile ayrılır, kaçış JSON Pointer'daki gibidir (`~0`, `~1`). Dizilerde öğe sıra numarasıyla değil `id` değeriyle, düz değer dizilerinde değerin kendisiyle adreslenir; `-` sona ekler, isteğe bağlı `before` araya ekler. `id` taşımayan nesne dizilerinde öğe adreslenmez; yalnız sona eklenir ya da dizi bütün olarak yazılır. Yama bütün ya da hiç uygulanır, sonuç doğrulayıcıdan geçmezse hiçbir şey değişmez. Ayrıntı ve gerekçe: `docs/kararlar/0006-tanim-yamasi-bicimi.md`; uygulayıcı `libs/definition` içindeki `applyPatch`.

```json
{
  "ops": [
    { "op": "add", "path": "/record_types/task/fields/remark", "value": { "type": "text", "label": { "tr": "Not", "en": "Remark" } } },
    { "op": "add", "path": "/views/task_grid/columns/-", "value": "remark", "before": "evidence" }
  ]
}
```

**Uygulamadan önce yapılan denetimler**

| Denetim | Örnek hata |
| --- | --- |
| Şemaya uygunluk | Bilinmeyen alan tipi, eksik zorunlu özellik |
| Atıfların geçerliliği | Kural, olmayan bir alana ya da role atıf yapıyor |
| Döngü | İki toplanan değer birbirine bağlı; iki kural birbirini tetikliyor |
| Mevcut veriyle uyum | Zorunlu yapılan alan 300 kayıtta boş; sayıya çevrilen alanda metin var |
| Kullanımdaki parça | Silinen alan bir şablonda, görünümde ya da kuralda kullanılıyor |
| Yetki açığı | Bir adımı onaylayabilecek rol kalmamış. Doğrulayıcı, onaylayıcı listesi dolu bir adımda ya da durumda listedeki rollerden en az birinin var olduğunu ve kayda erişebildiğini denetler; boş ya da hiç olmayan liste "onay gerekmez" demektir ve tek başına geçerlidir. Onayı daha önce olan bir adımın ya da durumun listesini boşaltan yamayı `applyPatch` reddeder (`patch.approval_removed`); çağıran açıkça izin verirse (`allowApprovalRemoval`) uygulanır ve etki özetinde listelenir |
| Etki sayımı | Kural değişikliği kaç mevcut kaydı etkileyecek |

**Veriyi koruyan kurallar**

- Alan silinmez, arşive alınır; verisi durur ve geri getirilebilir.
- Alanın adı ve etiketi serbestçe değişir; veri kimliğe bağlı olduğu için etkilenmez.
- Alan tipi yalnız veri kaybı olmayan yönde değişir (sayıdan metne olur, metinden sayıya ancak bütün değerler sayıysa).
- Seçim listesi öğesi silinmez, pasife alınır.
- İş akışına adım eklendiğinde sürmekte olan kayıtlar için ne olacağı sorulur: yeni adım yalnız yeni kayıtlara mı, yoksa henüz o noktayı geçmemiş kayıtlara da mı uygulanacak.

**Şema sürümü.** `schema_version` motorun anladığı şema sürümüdür. Motor yeni bir şema sürümüyle geldiğinde eski tanımları otomatik yükseltir; yükseltme adımları motorla birlikte gelir ve her biri test edilir.

**Yapay zekâ için sonuç.** Yapay zekâ yalnız yama üretir. Yaması bu denetimlerden geçmezse kullanıcıya gösterilmez; hata yapay zekâya geri verilir ve düzeltmesi istenir. Denetimden geçen yama, farkı ve etki sayımıyla birlikte kullanıcının onayına sunulur.
