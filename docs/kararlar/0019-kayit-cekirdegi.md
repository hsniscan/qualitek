# 0019: Kayıt çekirdeği

Durum: **iki tasarım denetiminden ve dar yeniden bakıştan geçti, kodlanabilir** (23 Aralık 2026). İş 5 (`docs/05`). Neyin değiştiği sondaki "Denetimlerden sonra değişenler" tablosundadır.

## Bağlam

Kayıt tabloları, yetki katmanı ve yazma sırası hazır, ama kayıt okuyan ve yazan hiçbir uç nokta yok. Bu karar onu tarif eder: uç noktalar, alan tipleri, anahtar, yazma sırası, geçmişin biçimi, geri alma ve atama. Tablo ekranı (İş 6), "Tabloyu düzenle" (6b), form (7) ve Excel (8) aynı işlevleri kullanır; ikinci bir okuma ya da yazma yolu açılmaz.

**Bugün olanlar (dosyada doğrulandı):**

- Yetki katmanı izni (`RecordGrant`), satır süzgecini, işaretleri, izdüşümü, yazma denetimlerini ve işlem listesini verir (`libs/engine/src/access/`). Kayıt rotasının işleyicisi veri tabanını görmez, yalnız `deps.records` ile bağlanan işlevleri alır (`route-spec.ts`).
- `runInProjectScope` projenin sırasını ve satırını kilitler, rolleri ve geçerli sürümü kilit altında okur (karar 0018).
- `writePartyColumns` firma sütunlarının tek yazıcısıdır.
- `record_change` satırında yalnız `path`, `old_value`, `new_value` vardır: kaydın bu işlemde açıldığı, değeri motorun yazdığı, grubun hangi öğesi ve hangi bağ olduğu yazılamaz. Satır değiştirilemez, bu yüzden biçim **ilk kayıttan önce** kesinleşir.
- `record_row` satırının `deleted_at` sütunu yoktur ve uygulama rolünün silme yetkisi yoktur: tablo alanından satır çıkarılamaz.
- `file` tablosu, dosya deposu ve yükleme yolu yoktur; `docs/05` bunları hiçbir işe yazmamıştır. Hazır pakette `isometric.drawing` **zorunlu** dosya, `weld.iso` da zorunlu bağdır: dosya zorunluluğu uygulansa bugün tek bir kaynak bile açılamazdı (§2, "Dosya").

## Karar

### 0. Kod nerede durur

| Yer | İçerik |
| --- | --- |
| `libs/engine/src/records/model/` | Saf: tanımdan kayıt modeli (`compileRecords`), alan denetimi, anahtar, koşul, yol. Veri tabanı bilmez; İş 6 aynı denetimi tarayıcıda da kullanır |
| `libs/engine/src/records/read/`, `write/`, `undo/` | Veri tabanı işlevleri. Kayıt tablolarına SQL yazan tek yer (yetki SQL'i `access/` içindedir). Her biri `RecordGrant` ister |
| `libs/engine/src/access/` | Bu işin eklediği yetki parçaları (§7) |
| `apps/api/src/records/` | Rotalar, istek biçimi, `outcomes.ts` (sonuç ve HTTP karşılığı tek tablo, karar 0013 kalıbı) |

`compileRecords` sonucu derlenmiş yetkiyle aynı önbellek satırında tutulur (`access-reader.ts`, sürüm kimliğiyle). Motor hiçbir tür ya da alan adı bilmez (kural 1).

Bir tür bu motorla çalıştırılamıyorsa (anahtarında desteklenmeyen tip, anahtar bağlarında döngü, bozuk `pattern`) sunucu düşmez: tür okunur, **yazma** 409 `type_not_ready` alır, neden sürüm başına bir kez `error` günlüğüne yazılır. Hazır paketlerde böyle tür yoktur; test bunu sınar.

### 1. Uç noktalar

Hepsi `/api/projects/:projectId` altında ve `projectRoute` iledir. Depodaki öteki rotalar gibi yalnız `GET` ve `POST` kullanılır. Süzgeç ve arama metni adreste değil gövdede gider: adres günlüğe yazılır, kayıt numarası orada görünmemelidir.

| # | Rota | `access` | Ne yapar | Parça |
| --- | --- | --- | --- | --- |
| 1 | `POST /records/:type/query` | `record`, `read` | Liste (ve `deleted: true` ile çöp kutusu) | 5-3b |
| 2 | `POST /records/:type/count` | `record`, `read` | Aynı süzgecin sayısı | 5-3b |
| 3 | `GET /records/:type/:id` | `record`, `read` | Tekil kayıt, bütün görünen alanlar | 5-3a |
| 4 | `POST /records/:type/options` | `record`, `read` | Bağ, taraf ve kişi alanının seçenekleri; metinden kayda çevirme; olmayan numaraya benzeyenler (`near`) | 5-3b; ek 6-3d-2b1 |
| 5 | `POST /record-search` | `records`, okuma | Bütün türlerde numarayla arama, eski numara dahil | 5-3b |
| 6 | `POST /records/:type/create` | `record`, `create` | Bir kayıt açar | 5-4a |
| 7 | `POST /records/:type/batch` | `records`, yazma | Çok kayıt: açma, güncelleme, silme; tek işlem | 5-4a, 5-4b |
| 8 | `POST /records/:type/:id/update` | `record`, `update` | Bir kaydı günceller | 5-4b |
| 9 | `POST /records/:type/:id/delete` | `record`, `delete` | Çöpe atar | 5-4b |
| 10 | `POST /records/:type/:id/restore` | `record`, `delete` | Çöpten getirir | 5-4b |
| 11 | `GET /records/:type/:id/history` | `record`, `read` | Kaydın geçmişi; alan adları (`fields`, `lists`), `opened` ve `stamp` ile (§8) | 5-5, 6-4b |
| 12 | `GET /operations` | `records`, okuma, `people: true` | İşlem listesi | 5-5 |
| 13 | `POST /operations/:operationId/revert` | `records`, yazma | İşlemi geri alır; istenirse bir kaydın yeni halini de verir (`record`, §6) | 5-5; ek 6-4a-1 |
| 14 | `POST /records/:type/assign`, `.../unassign` | `record`, `assign` | Atar, bitirir; tekli ve toplu | 5-6 |
| 15 | `GET /records/:type/:id/assignments` | `record`, `read` | Kaydın atamaları | 5-6 |
| 16 | `POST /records/:type/assign-options` | `record`, `read` | Atanabilecek taraflar | 5-6 |
| 17 | `GET /fills/:table` | `records`, okuma | Kural tablosunun duran kaç kaydı değiştireceği (karar 0030 §5) ve her kuraldan kaç kaydın değer aldığı (`used`, karar 0023 NK-3 §7) | NK-4b; ek NK-3a-1 |
| 18 | `POST /fills/:table/apply` | `records`, yazma | Kuralları duran kayıtlara tek işlemde uygular (karar 0030 §5) | NK-4b |

`records` türünün gerekçeleri rota tablosuna yazılır: 5'te tür belli değildir; 7'de bir istek birden çok eylem taşır; 12 ve 13'te türler işlemin içindedir; 17 ve 18'de bir tablonun kuralları birkaç türe birden yazar, hepsinin hakkını motor sorar (`access/fill-rights.ts`). 12'de kapı kişi düzeyini de sorar ve `Access.people` alanını doldurur (karar 0014 §1); bunun için `records` türüne isteğe bağlı `people: true` eklenir.

**Ortak kurallar**

- Kimlikler küçük harfli UUID'dir; biçimi bozuk olan 400, bulunmayan ve görünmeyen 404.
- Her yazan gövdede `requestId` (istemcinin ürettiği UUID) zorunludur ve `operation.request_id` olarak saklanır. Aynı kişinin aynı `requestId` ile gelen ikinci isteği yeniden çalışmaz: `replayed: true`, ilk işlemin kimliği ve değiştirdiği görünen kayıtların bugünkü sürümleri döner. Cevabı kaybolan bir yazma böylece "başkası değiştirdi" diye reddedilmez. İşlemin kendi kimliği istemciden alınmaz: işlem listesi `id` sırasına dayanır (karar 0014 §9).
- Gövde sınırı: toplu yazma 2 MiB, `options` 256 KiB (1.000 metin ve satırlarının geri kalanı 64 KiB'a sığmaz; 5-3b-2), öteki kayıt rotaları 64 KiB (`guards.ts`). Toplu yazmanın, `options` rotasının ve numara aramasının gövdesi oturum ve kişi sınırı sorulmadan okunmaz; uzunluğu yazılmamışsa okunurken ölçülür ve sınırı geçince 413 döner. Ayrıca iç sınırlar: §4, "Sınırlar".
- Bir kişinin aynı anda en çok 3 okuma, 3 tekli yazma ve 1 toplu yazma, geri alma ya da atama isteği yürür (`atOnce`, gövdeden önce sorulur); fazlası beklemeden 503 `service_busy`. Herkesin toplu yazması birlikte en çok 4'tür, fazlası bellekte bekler (karar 0018 §4). Okuma sınırı ölçümle seçildi: altışar okuma yapan dört kişi başka firmanın küçük isteğini 3 ms'den ortanca 700 ms'ye çıkardı, üçer okumayla 135. Tablo ekranı yazmalarını sıraya koyar ve kaydırırken aynı anda tek liste isteği yürütür, eskisini bırakır (İş 6).
- **`jit` kapalıdır:** kayıt rotasının kapsamı onu, kapsam ayarlarıyla aynı deyimde kapatır; işlemle biter, fazladan gidiş geliş yoktur. Açıkken izin verilen sınırlar içindeki tek bir süzgeç (50 bağ koşulu) 95 saniye sürdü, kapalıyken 0,9.

#### Liste ve sayı

```json
{
  "view": "weld_log_grid",
  "columns": ["iso", "iso.revision", "weld_no", "side_1.heat_no", "welders"],
  "filter": { "all": [{ "field": "area", "in": ["a1", "a2"] }, { "field": "weld_date", "is": null }] },
  "search": "w01",
  "sort": [{ "field": "iso" }, { "field": "weld_no", "desc": true }],
  "offset": 0,
  "limit": 100,
  "deleted": false
}
```

Sütun, süzgeç ve sıralamada **görünüm yolu** yazılır: grupta öğe ve alan (`rt.result`, `side_1.heat_no`), grubun kimliği yazılmaz. Tanımdaki sütunlar, süzgeçler ve `queryPath` böyledir. Grubun kimliğiyle yazım 400 `unknown_field` alır.

- `view`: satırların istendiği tablo, isteğe bağlı (karar 0021 §3). Tablonun kendi süzgeci her zaman eklenir; tablo kişide yoksa ya da başka türünse 404.
- `columns`: en çok 200 yol. Boş ya da yok: yalnız `id`, `version`, `key`. Kişiye kapalı ya da olmayan yol bütün isteği 400 `unknown_field` ile reddeder; sütun listesini `viewDefinition` (İş 6) zaten süzer.
- `sort`: en çok 3 alan; sonuna her zaman `id` eklenir, sıra kesindir. Yazılmazsa anahtar. Boş değer her iki yönde sondadır.
- `search`: anahtarda ve türde `key_history: true` ise eski anahtarlarda geçen metin (büyük küçük harf ve Türkçe harf farkı yok sayılır). Eskiyle bulunan satır `oldKey` taşır. Hiçbir işaretin özel anlamı yoktur: "W_1" yalnız kendisini bulur. Numara okunduğu gibi de aranır ("ISO-1 / SP01"). Anahtardaki taraf parçası aranmaz: ekranda görünen ad orada yazmaz, eski anahtardaki firma da kişiye söylenmiyor olabilir. Anahtarsız türde arama hiçbir şey bulmaz.
- **Sayfalama `offset` ve `limit` iledir**, `limit` en çok 200, `offset` en çok 1.000.000. Kaydırma çubuğuyla ortaya atlanabilmesi için imleç (son satırın anahtarı) seçilmedi; ölçülen süre buna izin veriyor (§8). Araya kayıt girince aynı satır iki sayfada gelebilir: ekran satırları `id` ile tekilleştirir.
- Gövdede tanınmayan ad 400 alır (`validation_failed`, `body`): yanlış yazılmış bir süzgeç adı atlansaydı bütün kayıtlar gelirdi ve kimse fark etmezdi.
- Sorgu iki aşamalıdır: önce yalnız kimlikler süzülür, sıralanır, sayfalanır; sonra yalnız o sayfanın satırları ve işaretleri okunur. Tek aşamada her satırın bütün `data` değeri sıralamaya girer (50.000. satırda 538 yerine 279 ms).

Cevap:

```json
{
  "rows": [{
    "id": "…", "version": 4, "key": "ISO-1 / SP01 / W01",
    "values": {
      "weld_no": "W01", "size_inch": 6, "weld_date": null,
      "company": { "id": "…", "name": "Deneme Taşeron" },
      "iso": { "items": [{ "link": "…", "id": "…", "key": "ISO-1", "label": "ISO-1", "values": { "revision": "2" } }], "hasHidden": false },
      "sides": { "side_1": { "heat_no": "H1" } }
    },
    "closed": []
  }],
  "hasMore": true
}
```

- `values` alan kimlikleriyle, grup iç içe döner. İstenen ve görünen her alan cevapta vardır, boşsa `null`; görünmeyen alan hiç yoktur. Hesaplanan, toplanan, durum ve adım alanları Faz 1'de `null` döner: yok sayılmaz, boş gösterilir.
- Noktalı sütunun değeri bağın öğesindedir (`iso.items[0].values.revision`). `label`, aynı satırda zaten görünen anahtar parçası atılmış kısa addır (§3): spool hücresi "ISO-1 / SP01" değil "SP01" gösterir.
- Kişi değeri `{ "id", "name" }`, başka firmanın kişisi `{ "other": true }`. Taraf değeri `{ "id", "name" }`.
- `closed`: yalnız bu satırda kapalı alanlar (`whole`, karar 0014 §6).
- Tablo alanı satırlarını sırayla verir: `[{ "row": "<anahtar>", "values": { … } }]`. Anahtar ayrı durur, çünkü bir sütunun adı da `row` olabilir.
- Bağın hedefi silinmişse hücre `hasDeleted: true` taşır, ama yalnız o türün **bütün** kayıtlarını gören kişide. Dar kişide aynı bağ `hasHidden`'dır: görmediği kaydın silindiğini öğrenmez. Türü alanınkinden başka olan hedef herkeste `hasHidden`'dır.
- Tekil okuma `key_history: true` olan türde `previousKeys` verir: eski anahtarlar yeniden eskiye, her biri parçalarıyla (`["WPS-001", { "other": true }]`). "Başka firma" sözünü ekran kendi dilinde yazar.
- Sıralı bağda (§2, "Sıralı yer") öğe `slot` numarasını, hücre görünmeyenlerin yerlerini (`hiddenSlots`) taşır.
- Çöp kutusunda (`deleted: true`) kaydın bağları bitmiştir: bağ sütunları ve bağ süzgeçleri boştur. Ekran anahtarı ve düz alanları gösterir.
- Satır, kişinin **bu satırda** yapabildiklerini de taşır: `can: { delete, assign, writable }`. Çok satırlı cevapta `writable`, cevabın başındaki `writableSets` dizisinin sıra numarasıdır (aynı küme her satırda yinelenmez); tek kayıtlı cevapta kümenin kendisidir. Çöp kutusundaki satırda `can` yoktur: onu gören geri getirebilir. Motorun yazdığı alan, dosya (5-7'ye kadar) ve yazılamayan tür kümeye girmez.

`count` aynı `filter`, `search` ve `deleted` değerlerini alır, `{ "count": n }` döndürür. Ekran onu listeyle birlikte değil, ayrı ister.

**Süzgecin dili** tanımın koşul dilinin alt kümesidir: `all`, `any`, `not` ve alan koşulu (`is`, `is_not`, `in`, `gt`, `gte`, `lt`, `lte`, `contains`). En çok 5 düzey ve 50 koşul, bunların en çok 10'u bağdan geçen yol; `in` içinde en çok 500 değer. Bir yol en çok 4 bağdan geçer (`LIMITS.pathLinks`); daha uzunu sütunda, sıralamada ve süzgeçte `unknown_field` alır.

- İstemciden gelen koşulda değerler sabittir; `settings.` ya da `this.` ile başlayan metin (alanın tipi ne olursa olsun), `each`, `shares` ve `related` 400 alır. `today`, `link.x` gibi öteki sözcükler metin alanında yalnız metindir. Görünümün kendi koşulunu (`where`, `saved_filters`) sunucu tanımdan okur (İş 6); aynı işlev atıfları orada çözer.
- **Değerin yalnız tipi denetlenir**, yazma kuralları değil: pasif seçim öğesi ve projeden ayrılmış kişi geçerli süzgeç değeridir, çünkü eski kayıtlarda dururlar (İş 6b). Dar kişinin başka firmanın kişisiyle süzmesi hata değil boş sonuç verir; "böyle biri var" denmiş olmaz.
- **Süzgeç, gösterimin gizlediğini söylemez.** Dar kişide `created_by` koşulu, kaydı açanın o günkü firması (`created_party_id`) kişinin firmasıysa ya da aranan kişi kendisiyse eşleşir; yoksa rakipten gelen kişinin "başka firmadan" görünen eski kayıtları süzgeçle bulunurdu. Olumsuz koşulda da (`is_not`, `not`) böyle bir satırın değeri "bilinen bir kişi değil" sayılır, boş sayılmaz. `updated_by` dar kişide süzülemez (400 `not_filterable`): firması satırda değil geçmiştedir.
- `is: null` boş, `is_not: null` dolu; `is_not: x` boş satırı da getirir. `in` içindeki `null` "ya da boş" demektir (hazır `fitup_submit_grid` görünümü `[null, "fitup:rejected"]` yazar).
- `contains`: metinde geçme; çoklu seçimde öğe kimliği; bağda `{ "id": "…" }`. Bağ alanında `in: [{ "id": "…" }]` de yazılabilir: "test paketi şu olan kaynaklar". Hedef kişiye görünmüyorsa sonuç boştur. Bağlı kayıtların öbür yönden listesi (İş 7) böyle alınır, ayrı uç nokta yoktur.
- Her yol `queryPath` ile sorulur; `null` ise 400 `unknown_field`. Değer `valueQuery` ile okunur; satır içi `->>` yazan başka kod yoktur.
- Sayı ve tarih, metinden **güvenli** çevrilir (`case when pg_input_is_valid(v, 'numeric') then v::numeric end`): tanımı değişmiş bir alanda kalan eski bir değer listeyi 500'e düşürmesin. Ek süresi ölçülemeyecek kadar küçüktür (118 ve 115 ms).
- Sıralamada seçim alanı listesindeki sırayla (`array_position`), taraf adıyla, bağ hedefin anahtarıyla sıralanır. Kişi alanı ve dosya sıralanamaz: 400 `not_sortable`.
- Değeri bağ olan toplam (`spool.test_package`) `derived` içinde kayıt kimliklerinin dizisi olarak durur (Faz 2 yazar); süzme ve sıralaması Faz 2'ye kadar `unknown_field` kalır.

#### Seçenek kutusu

`POST /records/:type/options`: `{ "field": "iso", "for": "write", "search": "12", "limit": 20 }`.

- `for: "write"` (6-3a; `resolve` 5-3b-2): alan kişinin yazabildiği bir alan olmalıdır (kayıt iznine göre, `create` ya da `update`), değilse 403 `field_read_only`. `for: "filter"`: alan görünüyorsa yeter.
- Bağ: hedef türde `access.reference(tür)` kapsamındaki kayıtlar, anahtarıyla. Taraf: yazarken projedeki tarafların adları, süzgeçte dar rolde yalnız kendi firması. Kişi: etkin üyeler, alanın `roles` listesine uyanlar; dar rolde yalnız kendi firması. Seçim listesi tanımdadır, buradan gelmez (`choice` 400 alır).
- **Satırın gerisi ve ayırt eden alanlar** (yalnız `for: "write"`, karar 0024 §7 S4): istek `"with": { "iso": "<id>" }` taşırsa liste, satırın o bağıyla uyuşan kayıtlardır (`link_mismatch` ile aynı kural). Cevap, hedef türün `describe` alanlarından kişinin gördüklerini `describe` (sütunlar ve listeleri) ile, değerlerini seçenek başına `values` ile verir; hiçbirini görmüyorsa ikisi de yoktur.
- **Metinden kayda:** `{ "field": "spool", "for": "write", "resolve": [{ "text": "SP01", "with": { "iso": "<id>" } }] }`, en çok 1.000 öğe. `with` içindeki kayıt da kişiye görünmelidir, değilse sonuç `missing`'dir. Cevap sırayla `{ "id" }`, `{ "missing": true }`, `{ "many": true }` ya da `{ "elsewhere": true }` (numaranın tamamı yazılmış, kayıt görünür ama `with` başka bir kaydı gösteriyor; karar 0024, "24 Aralık 2026'nın iki kararı"). Anahtarında taraf parçası olan türde (WPS, PQR, personel) metin önce görünen adın tamamıyla ("WPS-001 / Deneme Taşeron"), sonra tarafsız parçalarıyla karşılaştırılır; ikincisinde birden çok görünen kayıt uyarsa `many` (karar 0020 §7). Metin önce tam anahtarla, sonra aynı satırdaki bağın (`with`) altındaki kısa adla eşlenir; eski numara yalnız tam anahtarda, tek kayıt bulursa ve o numarayı bugün taşıyan görünür bir kayıt yoksa sayılır. Yalnız görünen kayıtlar aranır: görünmeyen de `missing`'dir. Taraf ve kişi alanında metin, adın tamamıdır. İstek isteğe bağlı `person` taşır (yazma isteklerindeki gibi); oturumdaki kişi değilse hiçbir şey aranmaz, 409 `person_changed` (6-3c). Ayrıntı: "5-3b-2'nin notları".
- **Benzer numara:** `{ "field": "iso", "for": "write", "near": { "text": "ISO-1013", "with": {} } }` (6-3d-2b1); olmayan kaydı açmadan önce sorulur. Aynı numaranın başka yazılışını (`same`), rakamları aynı olan kaydı (`meant`) ya da komşularından bir örneği (`like`) yalnız görünen kayıtlardan söyler. Hedef türü açamayan 403 `forbidden` alır; görünmeyen dayanak, olmayanla aynı boş cevabı alır. İsteğe bağlı `person`, `resolve` ile aynıdır. Ölçütü ve biçimi karar 0024 §7 S10 ve §10.4'tedir.

#### Numara araması

`POST /record-search`: `{ "text": "ISO-12", "limit": 20 }`, `limit` en çok 50. Cevap: `{ "rows": [{ "type", "id", "key", "oldKey"? }], "hasMore", "stamp" }`. Önce anahtarı ya da (`key_history` olan türde) eski anahtarı eşleşen kayıtlar bulunur, yetki yalnız onlara satırdan sorulur (`coversRow`). Tersi, her tür için görünen kümeyi hesaplamak, iki izinli kişide 1 ile 2,3 saniye sürdü; bu biçim 41 ile 98 ms.

- En az 3 karakterde metnin içinde aranır; daha kısasında yalnız tam anahtar eşleşir.
- **Yaygın numara.** `W01` her spool'da yinelenir ve 70.000 satırlık projede binlerce kayda uyar. Bütün eşleşenleri toplamak gerekmez, çünkü yalnız ilk 20 sonuç gösterilir: önce anahtarı tam eşit olanlar, sonra içinde geçenler, ikisi de anahtar sırasıyla; her türün ilk 1.000 kaydı numara dizininden (`record_key_order_live`) sırayla okunur, metni taşıyanlar sorulur ve sayfa bunlarla doluyorsa gerisine bakılmaz ("5-3b-2'nin notları", "Sırayla okuma"). Kaydın hatırı sayılır bölümünü gören kişi böylece hızlı cevap alır. Cevap `hasMore` taşır; ekran "aramayı daraltın" der.
- Sayfa böyle dolmazsa bütün eşleşenler toplanır; onların 5.000'ine bakılıp 20 görünen bulunamadıysa sorgu görünen kümeyle yeniden yazılır. Kesip bırakmak olmaz: denemede görünen kaydı "bulunamadı" diye gösterdi. Yedek yol yaygın bir numarayı arayıp o kayıtların çok azını gören kişide çalışır. Prototipte 304 ile 2.269 ms sürmüştü; 5-3b-2'de iki yol tek deyimdedir ve eşleşenler bir kez bulunur: `W01` için 318 ile 376 ms, yüklü makinede daha uzun. **Açık sınırdır** ("5-3b-2'nin notları").

#### Yazma istekleri

```json
// 6: create
{ "requestId": "…", "id": "…", "values": { "company": "<taraf>", "iso": { "id": "…" }, "weld_no": "W01", "sides": { "side_1": { "heat_no": "H1" } }, "welders": { "set": [{ "slot": 0, "id": "…" }] } } }
// 8: update
{ "requestId": "…", "version": 4, "changes": { "weld_date": "2026-12-23", "spool": null } }
// 9: delete          10: restore
{ "requestId": "…", "version": 5 }      { "requestId": "…" }
// 7: batch
{ "requestId": "…", "items": [
  { "op": "create", "id": "…", "values": { … } },
  { "op": "update", "id": "…", "version": 4, "changes": { … } },
  { "op": "delete", "id": "…", "version": 2 },
  { "op": "update", "type": "weld", "id": "…", "version": 1, "changes": { … } } ] }
```

**Toplu istekte öğenin türü.** `type` isteğe bağlıdır; yazılmazsa öğe adresteki türdendir. Spool ile kaynakları başka izometriye böyle, tek işlemde taşınır (karar 0024 §7). Sınırlar türlerin toplamınadır. Her türün hakkı ayrı sorulur ve biri eksikse isteğin bütünü yazılmaz; cevap tek türlü rotanınkidir (karar 0014 §3): okunmayan ya da olmayan tür 404 `not_found` (ikisi aynı cevaptır), okunan ama o iş için yazılamayan tür 403. Bir istekte ikisi de varsa 404 öne geçer. Hangi öğe olduğu söylenmez. Adresteki tür, ondan hiç öğe olmasa da okunabilmelidir. `columns` her türde kendi alanlarına uygulanır, türde olmayan sütun cevapta yoktur.

Tekli cevap: `{ "operationId", "record": <tekil okumanın cevabı>, "warnings": [] }` (açmada 201, tekrarında 200). Hiçbir değeri değiştirmeyen güncelleme işlem yazmaz, sürümü artırmaz: `{ "operationId": null, "record" }`.

Toplu cevap: `{ "operationId", "written": [{ "id", "version" }], "unchanged": [{ "id", "version" }], "skipped": [{ "id", "code", "fields" }], "warnings" }`. `unchanged`: isteğin hiçbir değerini değiştirmediği kayıtlar. Yazılan satır yoksa `operationId` boştur ve işlem satırı yazılmaz. Tekrar cevabı `skipped` yerine `notWritten` taşır: istekteki, ama işlemde olmayan kimlikler. Nedenleri saklanmaz; ekran o satırları yeniden gönderir ve nedeni o zaman öğrenir.

**Toplu yazmada satır bölünmez, istek bölünür.** Bir satırın tek alanı bile reddedilirse o satır hiç yazılmaz ve nedeni `skipped` içinde döner; öteki satırlar tek işlemde yazılır. `docs/04` ("çakışan satırlar atlanır") ve İş 6 ("hatalı hücre kaydedilmez, kilitli hücre atlanır") böyle karşılanır: ekran hatalı ve kilitli hücreyi, aynı denetim koduyla, göndermeden ayırır. Sunucunun hücre hücre ayıklaması seçilmedi: firma alanı düşünce satırın öteki alanlarının yetkisi de değişebilir.

`warnings` engellemez: `party_missing` (türün firma alanlarından biri boş kaldı, karar 0014 §6), `file_missing` (§2, "Dosya"). İş 6'daki "Firması yazılmamış" süzgeci `{ "field": <firma alanı>, "is": null }`'dir.

**Çakışma:** `version` tutmuyorsa tekli yazma 409 `version_conflict` ve `details.record` içinde kaydın bugünkü halini (izdüşümden geçmiş) verir; ekran iki değişikliği yan yana gösterir. Kayıt artık görünmüyorsa 404. Alan alan birleştirme yapılmaz: ölçüt, ikinci yazanın reddidir.

#### Hata kodları

| Durum | Kod | Ne zaman |
| --- | --- | --- |
| 400 | `invalid_request`, `validation_failed` | İstek biçimi; `details.fields: [{ path, item?, code, … }]` |
| 400 | `unknown_field`, `not_sortable`, `not_filterable`, `invalid_filter` | Süzme, sıralama, sütun |
| 403 | `forbidden`, `field_read_only`, `party_not_allowed` | Karar 0014 §3 |
| 404 | `not_found` | Tür, kayıt ya da işlem yok, görünmüyor |
| 409 | `version_conflict`, `key_taken`, `id_taken` | Çakışma; `key_taken` için §3. `id_taken` topluda da bütün isteği reddeder ve yeniden denenmez: kimliği istemci rastgele üretir, çakışması satır hatası değil istemci hatasıdır |
| 409 | `record_linked` | Bağlı kayıt silinemez; `details`: görünen bağlayanlardan en çok 20'si (tür, türün adı, kimlik, numara) ve `hasHidden` |
| 409 | `record_deleted`, `not_deleted`, `target_deleted` | Çöpteki kayda yazma; canlı kaydı geri getirme; geri getirilen kaydın zorunlu ya da anahtar bağının hedefi silinmiş |
| 409 | `already_reverted`, `not_revertible` | Geri alma |
| 409 | `person_changed` | İstek başka biri adına gönderilmiş (5-4a'nın notları) |
| 409 | `request_taken` | Tekli açma: bu `requestId` ile daha önce başka bir kayıt, iş ya da tür yazılmış; gönderilen yazılmadı |
| 409 | `rules_changed`, `too_many_records` | Rota 18: kurallar, kişinin gördüğü sayıdan sonra değişmiş (yeni sayı rota 17'den sorulur); 10.000'den çok kayıt değişecek |
| 409 | `already_assigned` | Tekli atama; topluda satır kodudur |
| 409 | `type_not_ready`, `too_many_dependents`, `setup_pending`, `project_archived` | Tür çalıştırılamıyor; zincir sınırı (§3); kapının cevapları |
| 413 | `payload_too_large` | |
| 503 | `service_busy` | Kilit, sıra, kişi sınırı; `Retry-After` |

Bir alan hatasının yeri `{ path, item?, index? }`'dir: `index`, istekte adı ilk kez geçen bağın ya da satırın kendi listesindeki sırasıdır (0'dan), var olan bağda `item` bağın kimliğidir. Adı alan adına benzemeyen anahtar `?` olarak döner.

Alan kodları (`fields[].code`): `unknown_field`, `field_read_only`, `party_not_allowed`, `required`, `wrong_type`, `too_long`, `pattern`, `too_small`, `too_large`, `too_many_decimals`, `invalid_date`, `unknown_option`, `inactive_option`, `duplicate`, `too_many`, `link_not_found`, `link_malformed`, `link_mismatch`, `slot_out_of_range`, `place_renamed` (karar 0031, 6b-5), `text_left` (karar 0034 §4a; yanında `left`: hücredeki metnin kalkacak parçaları), `party_unknown`, `user_unknown`, `invisible_character`, `key_empty`, `key_too_long`, `not_supported`, `closed_to_you`. Birden çok hata birlikte döner (en çok 50). `closed_to_you` alana değil kayda aittir (`path` boştur): kayıt, kişinin görmediği bir alanda değer istiyor. Kişinin düzeltebileceği hatalar önce söylenir; bu kod ancak onlar bitince, tek başına, alan adı ve sayı vermeden döner. Alanların adı yalnız günlüğe yazılır (`unseen`). `path` rolün alan listesindeki yazımdır, `item` grubun öğesi ya da tablonun satırıdır. Değer iletide yinelenmez.

Denetim sırası: önce yol ve görünürlük (`unknown_field`), sonra motor alanı (`field_read_only`), sonra tip, en son satırın yetkisi. Değer, yetki sorulmadan önceki değerle **karşılaştırılmaz**; yoksa gizli alana yazıp "değişmedi" cevabı alınabilirdi (karar 0014 §10).

### 2. Alan tipleri

Genel kurallar:

- **Boş değer tektir: alan `data` içinde yoktur.** İstekte `null`, boş metin (kırpılınca boş kalan dahil), boş dizi ve boş nesne "boşalt" demektir. `false` ve `0` doludur. `data` içinde `null` saklanmaz; içi boşalan grup öğesi de silinir.
- İstekte olmayan alan güncellemede değişmez. Bilinmeyen anahtar reddedilir, hangi alan olduğu söylenir.
- **Zorunlu:** açmada bütün zorunlu alanlar (varsayılandan sonra) dolu olmalıdır. Güncellemede yalnız istekte boşaltılan zorunlu alan reddedilir: sonradan zorunlu yapılmış bir alan eski kaydın düzenlenmesini kilitlemez. `visible_when` koşulu sağlanmayan alan zorunlu sayılmaz; koşul hesaplanan bir değere bakıyorsa (Faz 1'de bilinmez) yine sayılmaz.
- `visible_when` yazmayı engellemez: koşulu sağlanmayan alana gelen değer saklanır. Formda gizlemek İş 7'nin işidir.
- **Varsayılan** yalnız açmada ve alan istekte **hiç yoksa** yazılır; `null` gönderilmişse yazılmaz. Geçmişte motorun yazdığı değerdir (`by_engine`). Yalnız sabit değer desteklenir, `compileRecords` onu alanın kendi denetiminden geçirir.
- `data` güncellemesi yalnız değişen üst düzey anahtarları gönderir (`(data || yama) - silinenler`); grup, kilit altında okunan haliyle birleştirilip bütün olarak yazılır. Tanımda artık olmayan (arşivlenmiş) alanın değeri böylece yerinde kalır (İş 6b).

| Tip | İstekte | Denetim | Saklanan |
| --- | --- | --- | --- |
| `text` | Metin | Unicode NFC; her boşluk karakteri (bölünmez boşluk, sekme) olağan boşluğa çevrilir, kenardakiler kırpılır, **anahtar alanında** art arda boşluk teke iner; görünmeyen karakter (sıfır genişlikli boşluk, yön ve denetim; numara ve kod alanında emoji birleştiricileri de, sonda) `invisible_character`; satır sonu ret; en çok 500 karakter; `pattern` | Metin |
| `long_text` | Metin | Aynı, satır sonu serbest (`\n`), en çok 10.000 | Metin |
| `number` | JSON sayısı (metin değil) | Sonlu, mutlak değeri 10^15'ten küçük; `min`, `max` (sınırlar dahil); `decimals` aşılırsa ret, yuvarlama yok | JSON sayısı |
| `date` | `YYYY-MM-DD` | Takvimde var, yıl 1900 ile 2200 arası | Aynı metin |
| `datetime` | Saat farkı yazılmış ISO 8601 | Aynı | UTC, `2026-12-23T09:15:00.000Z` |
| `boolean` | `true`, `false` | | Aynı |
| `choice` | Öğe kimliği; `many` ise dizi | Listede ve etkin. Pasif öğe yalnız kayıtta zaten varsa kalır. Çokluda yineleme ret | Kimlik ya da dizi (gelen sırayla) |
| `link` | Aşağıda | Aşağıda | `record_link` satırı; `data` içinde iz yok |
| `party` | Taraf kimliği | Projenin tarafı. Yetki kuralı `checkCreate`, `checkUpdate` (karar 0014 §6) | Kimlik; firma alanı ayrıca sütunda (`writePartyColumns`) |
| `user` | Kişi kimliği | Etkin üye, `roles` varsa birini taşıyor, dar rolde kendi firmasından. Kayıtta duran değer, kişi ayrılmış olsa da kalır | Kimlik |
| `file`, `photo` | Dosya kimliği; `many` ise dizi | 5-7'ye kadar dolu değer `not_supported` | Kimlik ya da dizi |
| `range` | `{ "from": 1, "to": 2 }` | İki sayı da zorunlu, `from <= to`, `decimals` | Aynı nesne |
| `table` | Aşağıda | Sütunlar kendi tipiyle | `record_row` satırları |
| `sequence`, `computed`, `rollup`, durum, "kimde", adım alanları, `created_*`, `updated_*` | Yazılamaz | `field_read_only` | Aşağıda |
| `drawing`, `location` | Yazılamaz | `not_supported` | |

`pattern` tanımdan gelen bir düzenli ifadedir ve kötü yazılmışı sunucuyu oyalayabilir. Bugün tanıma yalnız hazır paketler ifade yazar; İş 6b kullanıcıya bu özelliği açmadan önce bunu tasarlar (bekleme listesine yazılır).

**Alan grubu.** İstek ve cevap iç içedir: `{ "ndt": { "rt": { "requirement_percent": 10 } } }`. Yalnız yazılan alan değişir. Olmayan öğe ya da `only_for` dışındaki alan `unknown_field`. `data` aynı biçimdedir (`data -> 'ndt' -> 'rt'`). Yetki, öğe değil `ndt.requirement_percent` yoluyla sorulur.

**Bağ.** Değer katı okunur: fazladan anahtar, nesne olmayan `through`, bilinmeyen ek alan `link_malformed` alır.

- Tekli: `{ "id": "<kayıt>", "through"?: { … } }` ya da `null`. Yeni hedef yeni satırdır; eski satır `deleted_at` ile biter.
- Çoklu, iki biçimden biri:
  - `{ "replace": [{ "id", "through"? }] }`: kişinin **gördüğü** bağların yeni listesi (sırasız alanda). Sunucu farkı bulur: aynı hedefi gösteren satır yerinde kalır (yazılmışsa ek alanı, sırası değişir), kalanı biter ya da eklenir. Görünmeyen bağlara dokunulmaz, sıra numaraları korunur, görünenler boş numaralara dizilir. Toplu atama ve yapıştırma bunu kullanır.
  - `{ "add": [{ "id", "position"?, "through"? }], "remove": ["<bağ>"], "update": [{ "link": "<bağ>", "position"?, "through"? }] }`. `through` içinde yazılmayan ek alan değişmez.
- `add` ve `replace` hedefi: türü doğru, silinmemiş ve kişiye `access.reference` ile görünür; değilse `link_not_found` (üçü aynı cevap). Kayıtta duran hedef yeniden sorulmaz.
- `max` görünmeyenler dahil sayılır (`too_many`). Zorunlu bağda en az bir canlı bağ kalmalıdır.
- `through` taşımayan çoklu bağda aynı hedef iki kez yazılamaz (`duplicate`): NDT talebinde aynı kaynağın iki kez durması hatadır. `through` varsa ya da alan sıralıysa yazılabilir.
- Aynı işlemde açılan kayda bağ kurulabilir. Kendine bağ reddedilir.
- Hedef `parent` ise (üst kayıt) yetki kuralı olağan bağınkidir: `update` ya da `create` yetkisi olan ve alanı yazabilen yazar, hedefi görmelidir (karar 0014'ün İş 5'e bıraktığı soru). Kodlanması, onu kullanan ilk pakete kalır: bugün hiçbir pakette `parent` yoktur, yazma `not_supported` alır. O iş döngü denetimini ve üst zincirin kilidini de yazar.

**Sıralı yer** (`slots`). İncelenen iki gerçek düzende kaynakçı yazılı satırların neredeyse hepsinde aynı kişi birden çok sırada durur ve sıra anlam taşır (kök, dolgu, kapak). Bugünkü çoklu bağ bunu tutamaz: aynı hedef reddedilir ve `welders[0]` "0. sıra" değil "kalanların ilki" demektir; kök kaynakçısı silinince program kökü başkasının yaptığını gösterirdi (denendi). Bu yüzden bağ alanına yeni bir özellik gelir:

```json
"welders": { "type": "link", "to": "welder", "many": true, "max": 4, "slots": true }
```

- `slots: true` yalnız `many: true` ve `max` ile yazılır; doğrulayıcı başka türlüsünü reddeder. `position` sıranın kendisidir: 0 ile `max - 1` arası (`slot_out_of_range`). Aynı sırada tek canlı bağ olur, aynı hedef birden çok sırada durabilir, **boş sıra yerinde kalır**.
- `alan[i]` her yerde (süzgeç, sıralama, içe aktarma, görünüm) `position = i` olan bağdır. Sırasız çoklu bağda yalnız tanımın kurallarında bugünkü anlamı kalır; **kişi onu soramaz** (`unknown_field`, 5-3b-1) ve **gösterilen yerde yazılamaz** (5-0b): görünüm sütunu, bölüm, sıralama, şablon tablosu ve kırılım yalnız `slots` taşıyan alanın yerini alır. Kurallar `docs/03`, "Tek yerin gösterilmesi".
- Yerlerin adı alandadır (`slot_labels`, isteğe bağlı grup ve ad; 70. karar). Tek satırlık birleşik adı yalnız `placeNames` üretir (`libs/definition`).
- Hücrede hedefin anahtarı görünür ve yazılan metin orada aranır (`resolve`). Kaynakçının anahtarı bu yüzden sicil değil kaynakçı numarasıdır (93. karar, `welding` 1.2.0).
- **5-3a bitmeden bu sütunlar ekranda gösterilmez.** Motor `alan[i]` yolunu bugün "kalanların i. öğesi" okur (`linked-values.ts`, `linksOf`); o güne kadar gösterilseydi kök kaynakçısı silinen kaynakta kökün altında kapağın kaynakçısı yazardı.
- Yerdeki kaynakçı kişiye görünmüyorsa hücrede "yetkiniz yok" yazar (`hiddenSlots`); süzgeçte, sıralamada ve kırılımda o yer boş sayılır. Yetki alanın bütününe sorulur, numara atılır (`queryPath`).
- İstek tek biçimdedir: `{ "set": [{ "slot": 0, "id": "…", "through"?: { … } }, { "slot": 2, "id": null }] }`. Yazılmayan sıra değişmez, `null` sırayı boşaltır, aynı sıra iki kez yazılırsa `duplicate`. `replace`, `add`, `remove` bu alanda `link_malformed` alır. Excel'deki "WELDER 1" sütunu böylece doğrudan sıraya yazılır.
- Dolu sıraya yazmak tekli bağdaki gibidir: eski satır biter, yenisi eklenir. Sıradaki kaynakçı kişiye görünmüyorsa cevap onu `hiddenSlots` ile söyler.
- **Toplamalar kaydı bir kez sayar.** `weld.welders` üzerinden sayan ya da toplayan her değer ve kırılım (`count`, `sum`, `by`, `group_by`) kaynağı kişi başına bir kez alır; yoksa inç-dia katlanırdı. Yalnız bağın ek alanını (`link.<alan>`) okuyan toplam bağ bağ okur. Hesabı yazan Faz 2'dir, kural `docs/03`'e bu işte girer.

**Tablo.** Serbest satırlı tabloda `{ "add": [{ sütun: değer }], "update": [{ "row", "values" }], "remove": ["<row>"] }`; satır anahtarını (UUID) sunucu üretir. Listeye bağlı tabloda (`rows.over`) satır anahtarı öğe kimliğidir: `{ "set": { "<öğe>": { sütun: değer } } }`. En çok 200 satır. Satır `deleted_at` ile çıkar. Sütunda `link` ve dosya tipi `not_supported`: `record_row` içindeki bağ yabancı anahtarla korunamaz; hazır pakette yoktur. Aynı nedenle bağın ek alanı (`through`) olan bağ da `not_supported`'tur. Alan grubunun içindeki bağ da: `record_link` satırı hangi öğeye ait olduğunu söyleyemez; geçmişin biçimi ona hazırdır, sütunu onu kullanan ilk pakette eklenir. Cevapta satırlar `row` anahtarıyla döner. `tolerance`, `result`, `summary` Faz 2'dedir.

**Otomatik numara.** Sayaç `sequence_counter` satırıdır, anahtarı `<tür>.<alan>`. Kayıt kilitlerinden sonra, birden çok sayaç varsa anahtar sırasıyla ve beklemeden kilitlenir (`nowait`, §4); toplu açmada gereken adet tek seferde alınır, numaralar istekteki sırayla dağıtılır. Excel yüklemesinin getirdiği numara korunur ve sayaç onun önüne geçer (karar 0034 §3, 8-7e). `OBS-{0000}` deseni 9999'dan sonra beş haneye çıkar.

- İşlem onaylanmazsa numara harcanmaz (`docs/04`, "boşluk bırakmaz" bu demektir). **Geri alınan ya da silinen kaydın numarası yeniden verilmez:** kalite kayıtlarında aynı numaranın iki ayrı uygunsuzluğu göstermesi, eksik numaradan kötüdür. Karar 0014'ün "boşluklar kaydın varlığını belli eder" sınırı bundandır.
- Kişi numara yazamaz. Eski numaralı listelerin yüklenmesi (punch, uygunsuzluk) İş 8'in sorusudur; sayacı yüklenen en büyük numaranın üstüne çıkarmak orada tasarlanır.

**Dosya.** Değer yalnız dosya kimliğidir; adı ve boyu `file` satırında durur, adresi hiçbir yerde saklanmaz. Depo, yükleme, indirme, boy ve tür sınırı ayrı bir parçadır (5-7) ve kendi karar kaydını ister. O güne kadar:

- dolu dosya değeri `not_supported` alır, alan cevapta `null` döner;
- **zorunlu dosya alanı açmayı engellemez**, `file_missing` uyarısı döner. Uygulansaydı izometri, dolayısıyla kaynak açılamazdı. Proje sahibi izometrinin çizimsiz girilebilmesini istedi (67. karar): 4-1b `isometric.drawing` alanının zorunluluğunu kaldırır. Kural, zorunlu dosya alanı yazan başka paketler için kalır.

**Kodlanırken kesinleşenler (5-2).** Yukarıdaki kuralların söylemediği yerler:

- **Tek sözle boşaltılmayanlar.** `null` grubu, grubun öğesini ve tabloyu boşaltmaz (`wrong_type`), çoklu bağı da (`link_malformed`): kişinin görmediği alanlar ve bağlar da giderdi. `{}` grupta "bir şey yazılmadı" demektir.
- **Metin.** Baştaki ve sondaki satır sonu da kırpılır (Excel hücresi çoğu kez öyle yapıştırılır); içerideki `text` için `invisible_character` alır. **Emoji:** notlar telefondan yazıldığı için serbest metinde (`text`, `long_text`) birleştirici (U+200D), birleştirmez (U+200C) ve biçim seçiciler (U+FE0E, U+FE0F) ile ülke parçası bayrakları (İngiltere, İskoçya, Galler) saklanır; görünen hiçbir şeyi olmayan metin (yalnız bunlar, Hangul boş harfi, boş braille hücresi) reddedilir. Bayrağın görünmeyen harfleri yalnız kısa bir bölge kodu olabilir, yoksa arkasına görünmeyen cümle saklanabilirdi. Numara ve kısa kod alanında, yani anahtara giren ya da `pattern` taşıyan metinde, bunlar ve çizilmeyen harfler (Hangul boş harfi) `invisible_character` alır: yoksa aynı görünen iki numara ayrı sayılırdı. Yön değiştiren işaretler, sıfır genişlikli boşluk ve öteki denetim karakterleri her yerde reddedilir. **Aramada ve `contains` karşılaştırmasında bu dört karakter iki tarafta da yok sayılır**, `is` ve `in` onları sayar; `qualitek_fold` değişmez, SQL onu çağırmadan önce `translate` ile çıkarır.
- **Sayı.** 10^15 ve üstü `too_large`, eksisi `too_small`; ters aralık `too_small`. **Saat** binde birden inceyse kesilir, yuvarlanmaz.
- **Kendine bağ** `link_not_found`. Kaydın kişiye görünen bağları denetime verilir; listede olmayan bağı değiştirmek ya da çıkarmak da `link_not_found`, olmayan tablo satırı `unknown_field` alır.
- **Yazıcıya kalan** (5-4): `replace` farkı ve denetimin tek başına bilemediği sorular. `checkWrite` yazılacak değer değil **açık** bir sonuç (`OpenWrite`) verir; içinde `data` yoktur, yetkiye sorulacak yollar (`asked`), planlanacak bağlar ve sorular (`questions`) vardır. Yazılacak değer (`SettledWrite`) yalnız `settleWrite(open, { owner, holds })` işlevinden çıkar: yazıcının işlevi bu tipi ister, soruyu cevaplamayan kod derlenmez. **Yanlış** cevap bunun dışındadır: `holds: () => true` yazan ya da bir soru türünü unutan kod derlenir; onu 5-4a'nın ölçütü ve testleri tutar. `true` olmayan her cevap "hayır"dır. Ret sonucu (`WriteRefused`) gizli alanların adını özel alanda taşır: kopyasında ve JSON'unda yoktur, yalnız `forLog()` verir. "Hayır" cevabının hatası sorunun içindedir:

  | Soru | Hayırsa |
  | --- | --- |
  | `party`, `user`, `link`: projede var mı, kişi onu görüp yazabilir mi | `party_unknown`, `user_unknown`, `link_not_found` |
  | `max`: görünmeyen bağlar dahil sınır aşılmıyor mu | `too_many` |
  | `once`: görünmeyenler dahil aynı kayda iki bağ yok mu (sırasız, ek alansız bağ) | `duplicate` |
  | `kept`: zorunlu çoklu bağda bir bağ kalıyor mu | `required` |
  | `stands`: `replace` ya da sıradaki bu bağ zaten var mı | Yeni bağın eksik zorunlu ek alanları |

  Tablonun 200 satır sınırı ve zorunlu tablonun boş kalması denetimde, duran satırlarla birlikte sayılır. Kaydın duran hali `visibleLinks` (yalnız kişinin gördüğü bağlar) ve `allRows` (bütün satırlar) ile verilir; istekte adı geçen alanınki verilmemişse hata fırlatılır, "yok" sayılmaz.
- **Gizli alan** ile hiç olmayan alan her istekte aynı cevabı verir: aynı tanımın gizli alanlı ve o alanlarsız hali rastgele isteklerle karşılaştırılır (kalıcı test). Kişinin görmediği bir ad, varsayılan ve eksik hesabında istekte yokmuş sayılır.
- **Tablonun yetkisi:** satır doğuran ya da çıkaran her istek tablonun bütününü (`readings`) sorar, hangi yolla doğduğu ve içinde ne olduğu fark etmez; duran satırın hücresini değiştirmek sütunun yolunu (`readings.value`) sorar.
- **Firma alanı** istekte yoksa yetki katmanı onu doldurabilir (`checkCreate().owner`). O belli olana kadar firma alanına bakan koşul "bilinmez" sayılır; `settleWrite` firmayla birlikte yeniden sorar ve zorunlu firma hâlâ yoksa `required` verir.
- **Pasif seçenek** tablo satırı ve grup öğesi başlatmaz (`inactive_option`), kayıtta duranı düzenlenir. Sıralı bağın ek alanında pasif seçenek yalnız kendi sırasındaki aynı kayda ait bağda kalır.
- **İsteğin maliyeti.** Node tek iş parçacığıdır: bir isteğin süresi boyuyla doğrusal olmalıdır. Uzunluk her pahalı işlemden önce sorulur; bir harfe otuzdan çok işaret binen metin Unicode sırasına hiç sokulmaz (sıralama işaret sayısının karesiyle büyür, 80.000 işaret 3,5 saniye sürdü); düzenli ifadelerin biçimi testle taranır. Tek kayıtta en çok 20.000 değer ve toplam 1.000.000 karakter: fazlası okunmadan `too_many` alır.
- **Varsayılan.** Listede artık pasif olan bir öğe varsayılansa yazılmaz ve günlüğe düşer, ama tür açılmaya devam eder: yoksa bir seçeneği kapatan yönetici herkesin kayıt açmasını durdururdu. Başka bozuk varsayılan, kişi ya da taraf kimliği türü `type_not_ready` yapar; `settings.` ile başlayan ve `today` olan varsayılan metin alanında da bozuktur (yoksa her yeni kayda bu yazı girerdi).
- **Koşul.** Birden çok değeri olan alanda (`many`) `is`, `in` ve `contains` "içlerinden biri", `is_not` "hiçbiri" demektir. Boş değerle büyüklük karşılaştırması yanlıştır, bilinmez değildir (`not` ile doğru olur). `contains` metinde katlanmış karşılaştırır (`foldKey`, `qualitek_fold`): `paso`, `PASO`'yu bulur. Tek kayıttan bilinemeyen değer (hesaplanan alan, bağın ötesi) üç değerlidir: `any` içinde başka bir koşul sağlanıyorsa sonuç yine doğrudur. 5-3b'nin SQL'i aynı kurallara uyar.
- **Koşul alanın tipine bakar, değerin görünüşüne değil.** Derlenmiş koşul ve okunan süzgeç, karşılaştırılan alanın tipini (`as`) taşır; tarihe benzeyen metin metindir. SQL için kesin cümleler:
  - Saklanan değer alanın bugünkü tipinden değilse (tanımı değişmiş alan) **boş** sayılır: `is: null` onu bulur, `is_not: x` de. Güvenli çevirme bu yüzden boşluk koşulunda da kullanılır.
  - Tekli ya da çoklu seçimde `contains` öğe kimliğinin **bütününe** bakar (`lu`, `blue`'yu bulmaz); metin arama yalnız metinde ve tipi bilinmeyen (`any`) değerdedir.
  - Aranan metinde görünen bir şey yoksa (boş ya da yalnız emoji birleştiricisi) `contains` hiçbir kaydı bulmaz; kişinin süzgecinde 400 `invalid_filter` alır.
  - Tipi `any` olan değerde metinler `collate "C"` ile (karakter numarası sırasıyla) karşılaştırılır; sayı ile metin arasında büyüklük yoktur, sonuç yanlıştır.
  - Saat alanıyla karşılaştırılan sabit, saat dilimi yazılmamış bir an ise koşul bilinmez sayılır: her sunucuda başka an olurdu.
- **Gün, projenin günüdür** (`project.timezone`). Saat taşıyan alan bir günle karşılaştırılınca, o anın projenin saat diliminde düştüğü gün alınır ve iki gün karşılaştırılır: `lte: 23 Aralık` ayın 23'ünün tamamını kapsar, `is: today` "bugün olan" demektir; yaz saati geçişi böylece ayrı bir kural istemez. `today` da aynı saatten (`clockAt(now, timeZone)`) gelir; `evaluate`, `checkWrite` ve `readFilter` saat dilimini ister, varsayılanı yoktur. 5-3b'nin SQL'i aynısını yapar: `(değer::timestamptz at time zone <dilim>)::date`, dilim `readFilter` sonucundaki `timeZone` değeridir; iki yolun aynı sonucu verdiği gün sınırında ve yaz saati geçişinde sınanır.

Hız (Node 24.13, geliştirme bilgisayarı, hazır üç paket; ortanca, ilk çalıştırma ayraçta): `compileRecords` 13 ms (51), yanında `compileAccess` 13 ile 22 ms. Weld log'a 1.000 kaynak açmanın denetimi ve cevaplanması (21 değer: dört sıralı kaynakçı, iki bağ, iki grup) 173 ms (242), 1.000 güncellemeninki 90 ms (123).

**Hesaplanan, toplanan, durum ve adım alanları** Faz 1'de yazılmaz, `null` döner. Yazma isteği nereden gelirse gelsin (tekli, toplu, ileride içe aktarma) aynı denetimden geçer ve `field_read_only` alır; ikinci bir liste yazılmaz.

### 3. Anahtar

`record.key`, `key` alanlarının değerlerinin sırayla birleşimidir.

- **Parçalar.** Metin ve otomatik numara olduğu gibi; tarih `YYYY-MM-DD`; sayı en kısa yazımıyla; seçim öğesinin **kimliğiyle**; taraf değişmeyen `party.key` değeriyle, başına `@` konarak; bağ, hedefin anahtarının parçalarıyla. Başka tipi olan anahtar `type_not_ready`. Etiket ya da taraf adı değişince anahtar bu yüzden değişmez. `core` paketindeki `staff` anahtarında taraf bugün de vardır.
- Anahtarı olmayan ya da kendisi yazılamayan bir türe giden bağ anahtarda olamaz: o tür de `type_not_ready` alır.
- **İki farklı kayıt aynı anahtarı üretemez.** Anahtarda hangi parçanın hangi alandan geldiği yazmaz, bu yüzden geri okunabilmesi tanımdan bellidir: bağın verebileceği parça sayıları tanım derlenirken hesaplanır. En çok bir alanın parça sayısı değişebilir; yoksa tür `type_not_ready` alır (`key_ambiguous`). Bu yüzden yinelenen baş yalnız **ilk** değişken bağda atılır, sonrakiler tam yazılır: iki spool'u birleştiren bir bağlantının anahtarı `ISO-1|SP01|ISO-1|SP02|J1` olur. İkisinde de atılsaydı farklı izometrideki bir spool öteki alana kayardı. Hedefinin kendi parça sayısı değişen iki bağı olan tür (iki kaynağı birden gösteren gibi) kapalı kalır. Boş bağ, hedefinin vereceği kadar boş parça yazar; yinelenen baş, geride yalnız boş parça kalacaksa atılmaz ("bağ yok" gibi görünürdü). Hazır paketlerin bütün türleri bu kurala uyar, saklanan ve gösterilen numaraları değişmedi.
- **Birleşim.** Parçalar `|` ile birleşir; parça içindeki `\`, `|` ve baştaki `@` ters bölüyle yazılır. Boş parça boş metindir: spoolsuz saha kaynağı `ISO-1||W01`.
- **Aynı kayıt iki kez yazılmaz.** Kaynağın anahtarı `iso`, `spool`, `weld_no`; spool'un kendi anahtarı da `iso` ile başlar. Düz birleşim `ISO-1|ISO-1|SP01|W01` verirdi, `docs/04` örneği ise `ISO-1|SP01|W01` yazar. Kural: bağın hedef türünün anahtarı, bu anahtarda daha önce geçen bir bağla **aynı türe** giden bir bağla başlıyorsa ve hedefin anahtarı o öndeki parçalarla başlıyorsa, yinelenen baş atılır. Spool başka izometrideyse atılmaz ve parça sayısı farklı olduğu için iki yazım karışmaz. Kısa ad (`label`) aynı işlevdir.
- **Gösterim.** API anahtarı `" / "` ile birleştirir, taraf parçasını adıyla değiştirir, boş parçayı atlar (`ISO-1 / W01`). Anahtarı olmayan türde (`tp_document` gibi) sütuna kaydın kimliği yazılır, API `key: null` döndürür; kimlik ad gibi gösterilmez.
- En çok 500 karakter (`key_too_long`); bütün parçaları boş anahtar `key_empty`.

**Benzersizlik.** Proje ve tür içinde, silinmemiş kayıtlar arasında. Karşılaştırma büyük küçük harfe, Türkçe i farkına ve tirenin türüne bakmaz: `w01` ile `W01` aynı sayılır (60. karar). Bunun için üretilen sütun `key_match` ve onun üzerinde benzersiz dizin gelir; bugünkü dizinin yerini alır. Yazım olduğu gibi saklanır ve gösterilir, yalnız karşılaştırma katlanır.

- İleti `key_taken`; `details`: `field` (değişen anahtar alanları) ve kayıt kişiye görünüyorsa kimliği ile anahtarı. Görünmüyorsa yalnız "bu numara kullanılıyor" (karar 0014 §10).
- Yazmadan önce kilit altında aranır, satır satır söylenir. Aynı istekte aynı yeni anahtar iki kez geçiyorsa ikincisi `key_taken`. Araya giren yarışta veri tabanı `23505` verir; işlem geri alınıp baştan başlar ve bu kez ön arama bulur.
- **Yer değiştirme** (`W01` ile `W02`, ya da bir sütunda numaraların kayması): dizin satır satır sorduğu için tek deyim düşerdi. Yeni anahtarlardan biri (yeni açılan kayıtlarınki dahil) kümedeki başka bir kaydın bugünkü anahtarıysa önce o kayıtlara geçici `~<kimlik>` yazılır, ikinci deyimde asıl anahtarlar. Ön arama kümede silinen ve anahtarı değişen kayıtları saymaz; bu yüzden yazma sırası §4'teki gibi olmak zorundadır.

**Bağın anahtarı değişince.** Bağlantı kimlikle olduğu için hiçbir kayıt kopmaz; ama `key` türetilmiş bir özettir ve eskir. İzometrinin numarası değişince spool'ların, sonra kaynakların anahtarı **aynı işlemde** yeniden hesaplanır.

- Bağımlılar tanımdan çıkan "hangi türün anahtarı hangi bağdan geçer" haritasıyla, `record_link` üzerinde aşağı doğru bulunur; türler bağımlılık sırasıyla hesaplanır. Döngü `type_not_ready`.
- Bağımlı kayıtta yalnız `key` ve `record_key_history` yazılır; `version`, `updated_at`, `updated_by` ve `record_change` **değişmez**: kişi o kaydı düzenlemedi, anahtar türetilmiş değerdir (kural 10). Bağımlıyı düzenleyen başka kişi bu yüzden çakışma almaz. İşlem geri alınınca aynı zincir geri hesaplar.
- Bağımlılar kişinin yetkisine bakılmadan yazılır; sayısı cevapta söylenmez. Bağımlılardan birinin yeni anahtarı doluysa bütün satır `key_taken` alır.
- En çok 10.000 bağımlı; fazlası `too_many_dependents`. 5.000 bağımlı 0,55 saniye sürdü (§8).
- Çöpteki bağımlı yeniden hesaplanmaz; geri getirilirken anahtarı baştan hesaplanır.

**Eski anahtar.** Anahtarı değişen **her** kayıt, zincirdekiler dahil, `record_key_history` satırı bırakır; yazılmayan geçmiş sonradan üretilemez. Gösterim ve arama yalnız türde `key_history: true` ise yapılır (`docs/03`). `docs/03` "saklanır" ile `docs/04` "yazılır" arasındaki fark böyle kapanır. Aramada `old_key` kaydın kendisiyle birleştirilir ve olağan süzgeçten geçer; görünmeyen kaydın eski numarası bulunmaz. Eski anahtarın bugün başka kayda ait olması hata değildir, ikisi de döner. **Eski anahtarın firması:** taraf parçası taşıyan eski anahtarda (sahibi düzeltilmiş WPS) dar kişi yalnız kendi firmasının adını görür, ötekinin yerine "başka firma" yazar. Eski numaranın parçaları (izometri, spool) da görünür; yalnız taraf parçası örtülür. Örtülünce aynı görünen yan yana satırlar tek satırdır: arada kaç ayrı firma olduğu anlaşılmaz (5-3a denetimi); tekil okumadaki `previousKeys`, aramanın `oldKey` değeri ve geçmiş aynı işlevden geçer (5-3a, 5-3b, 5-5; karar 0020 §7).

### 4. Yazma sırası

Bütün yazmalar (tekli, toplu, silme, geri getirme, geri alma, atama; ileride içe aktarma) tek bir yazıcıdan geçer. Tekli yazma tek satırlı toplu yazmadır; yalnız hata cevabı farklıdır.

1. **Kapsam** (`runInProjectScope`, bugünkü): erişim, projenin sırası, proje satırı `for share`, erişimin ve sürümün yeniden okunması. Kapı izni sorar.
2. **Tekrar mı:** önce kişi ve `requestId` için işlem düzeyinde bir danışma kilidi **denenir** (`pg_try_advisory_xact_lock`); alınamazsa aynı istek o anda sürüyordur, işlem baştan başlar. Sonra, ayrı deyimde, aynı kişinin aynı `requestId` değerli işlemi aranır; varsa onun cevabı döner. Kilit olmadan, ilk isteğin onayı sorudan sonraya kalınca ikincisi kendi yazması yüzünden ret alıyordu: 300 çift açmanın 63'ü, 300 çift güncellemenin 12'si. Kilitle ikisi de 0. Kimse bu kilidi beklemediği için sıraya girmez, kilitlenme doğurmaz.
3. **Kilitlenecek küme** kilitsiz okunur: yazılacak kayıtlar; bağların yeni hedefleri; anahtarı değişecek kaydın bütün bağımlıları. Silinecek kaydı gösteren kayıtlar kilitlenmez: silinenin kendi kilidi yeni bağı durdurur.
4. **Kilit:** `app_lock_records(kimlikler, güçler, bekle)` hepsini tek kimlik sırasında alır. İki kümede olan güçlüsünü alır (karar 0014 §11). Sonra sayaçlar (§2). Güçler:

   | Satır | Kilit |
   | --- | --- |
   | Çöpe atılan (silme, geri alınan açma, geri alınan geri getirme), çöpten dönen, **anahtarı değişen kayıt ve bağımlıları** | `for update` |
   | Öteki yazılan kayıt | `for no key update` |
   | Bağın yeni hedefi | `for key share` |

   Taslağın ve karar 0014 §11'in `for share` seçimi değişti: altı kişi aralıksız kaynak açarken WPS'in bir alanını düzenlemek ancak 6 denemenin 4'ünde ve ortanca 2 saniyede geçti, izometrinin adı hiç değişmedi. `for key share` ile düzenleme 6'da 6, ortanca 23 ms. Hedefi düzenlemek bağ kurmayı durdurmaz; silmek ve adını değiştirmek durdurur, korunması gereken de budur. Rastgele yükte (iki süreç, 16 istemci, 3.396 istek) bütün değişmezler tuttu.
5. **Yeniden okuma**, ayrı deyimlerle: kayıtlar (`version`, `data`, `key`, `deleted_at`, okuma işareti, `recordParties`), canlı bağları, hedefler ve işaretleri, taraflar, kişiler. Küme büyüdüyse (yeni bağımlı) işlem baştan başlar.
6. **Satır denetimi**, bellekte: var ve görünür mü (`not_found`), silinmiş mi, `version`, değerlerin tipi, yetki (`checkCreate`, `checkUpdate`, `checkRecordAction`: önceki ve sonraki hal), bağ kuralları, zorunlular, yeni anahtar. Reddedilen satır kümeden düşer.
7. **Anahtar çakışması:** yeni anahtarlar tek sorguda aranır; çakışan satır düşer, kalanlar için sonuç değişmeyene kadar yinelenir.
8. **`operation`** satırı, bütün kilitlerden sonra (karar 0014 §9, "Sıra"): `edit` (tek kayıt), `bulk_edit` (birden çok), `revert`. `record_count` değişen kayıt sayısıdır; zincirdeki bağımlılar sayılmaz. `summary` yazılmaz: cümleyi ekran kurar. `actor_party_id`, kişinin o andaki tarafıdır (`creatingParty`, §7).
9. **Satırlar, tam bu sırayla.** Anahtarı boşaltan her şey, onu alan her şeyden öncedir:
   1. silinen kayıtlar ve bağlarının bitmesi;
   2. geçici anahtarlar (§3, "Yer değiştirme");
   3. güncellemeler, tek deyimde (`version + 1`, `updated_at`, `updated_by`, `definition_version_id`);
   4. asıl anahtarlar, **tür ve `key_match` sırasıyla**, ve `record_key_history`;
   5. çöpten dönenler ve yeni kayıtlar, aynı sırayla (`created_party_id` ile);
   6. bağlar, tablo satırları, `writePartyColumns`, `record_change`.

   Taslağın sırasında (önce ekleme) "`W01` `W05` olsun, yeni `W01` açılsın" ve "`W02` silinsin, yerine yenisi açılsın" istekleri her denemede `23505` alıp 503 oluyordu.
   4\. adımda tek deyim satırları kendi seçtiği sırayla yazabilir; ters sırayla ad değiştiren dört istek 25 turun 2'sinde birbirini 5 saniye düşürdü. Sıra, o deyim için `enable_hashjoin` ve `enable_mergejoin` kapatılıp sıralı alt sorgudan (`offset 0`) iç içe döngüyle yazılarak tutulur; 25 turun 25'inde biri yazdı, ötekiler hemen `key_taken` aldı.
10. Cevap, aynı işlemde olağan okuma işlevinden geçer: kişi yazdığı kaydı artık göremiyorsa `record: null`.

**Bağlantı tutmadan bekleme.** Kilit `nowait` ile istenir. Alınamazsa (`55P03`) işlem geri alınır, bağlantı bırakılır ve istek projenin sırasını bekleyen yazanla **aynı** bekleyicide bekler (`inTurn`): 25 ms'den 200 ms'ye artan aralar, toplam 5 saniye, 500 ms'den sonra boş yer varsa kilit veri tabanında beklenir (proje başına 1, süreç başına 2 yer; `lock_timeout` kalan süre). Yer, projenin sırası gelince değil **satır kilitleri de alınınca** bırakılır; bu, `inTurn`'ün bugünkü davranışını değiştirir ve karar 0018'e yazılır.

- `runInProjectScope` bunun için kayıt rotasında geri çağrılan işlevin **yeniden çalışabileceğini** kabul eder. İşlev yalnız `tx` üzerinde çalıştığı için bu güvenlidir; `beforeScope` ve gövde denetimi yinelenmez, kapı her denemede yeniden sorulur. Yeniden başlatan nedenler tek sınıftadır (`RestartScope`):

  | Neden | Sınırı |
  | --- | --- |
  | Satır kilitli (`55P03`; kilit deyiminde `57014`: satır başına süre toplamı deyim sınırını aşabilir), aynı istek sürüyor, küme büyüdü | 5 saniye |
  | Anahtar ya da atama yarışı: `23505`, **yalnız** `key_match` dizininde ya da `record_assignment_live` üzerinde | 3 deneme |
  | Kilitlenme (`40P01`): olmaması gerekir, `error` günlüğüne yazılır | 3 deneme |

  `23505` kısıtın adıyla ayrılır: `record_pkey` ise yeniden denenmez, `id_taken` döner. Kimlik bütün projelerde tektir ve satır güvenliği öteki projedekini göstermez; ayrılmasa kişi nedensiz 503 alırdı. Başka kısıt 500'dür. Sınır dolunca 503.
- Kilitlerden sonraki deyimler için `lock_timeout` 500 ms'dir: benzersiz dizinde başka bir işlemi bekleyen ekleme de bağlantıyı uzun tutmaz, `55P03` alıp yeniden başlar.
- **Denendi:** bir kaydın satırı 3 saniye kilitliyken 30 yazma ve başka firmanın 60 okuması, 10 bağlantı. Bağlantı tutarak bekleyen biçimde 10 yazma geçti, 17 okuma düştü, geçen okumanın ortancası 1.310 ms. Bu biçimde 30 yazmanın 30'u ve 60 okumanın 60'ı geçti; okuma ortanca 56, en çok 80 ms, yazma en çok 3,4 saniye. Denetçi aynısını gerçek `projectRoute`, kapı ve `inTurn` ile HTTP üzerinden yineledi: işleyici 179 kez çalıştı, tam 30 kayıt ve 30 işlem yazıldı, okuma düşmedi.

**Bağlı kayıt silinemez.** Kaydı gösteren canlı bağ varsa ve bağlayan kayıt aynı istekte silinmiyorsa `record_linked`. Aynı istekte silinenler birbirini engellemez; biri düşerse öteki yeniden sorulur. Silinen kaydın kendi bağları aynı işlemde biter (`docs/04`: "bunu motor yapar"; geçmişte `by_engine`). Böylece **canlı bağın iki ucu da canlıdır** ve bir test bunu her işlemden sonra arar. Atama canlı kalır (karar 0014 §7).

**Yazıcının üç parçası.** Gerçek düzenlerden birinin ilk yüklemesi 70.000 satırı geçiyor: tek veri tabanı işlemi olamaz (projenin sırasını dakikalarca tutardı), ama "bütün olarak geri alınır". Bu yüzden 5-4a yazıcıyı baştan ayrı yazar:

| İşlev | Ne yapar |
| --- | --- |
| `prepareRows(tx, satırlar)` | 3 ile 7. adımlar: kilit, okuma, denetim. Hiçbir şey yazmaz; yazılabilir ve reddedilen satırları döndürür |
| `openOperation(tx, { kind, requestId, sourceRef, reverts })` | 8. adım. `resumeOperation(tx, kimlik)` var olan bir işleme döner: aynı proje, aynı kişi, `kind` `import`, geri alınmamış ve **kişinin bugünkü tarafı `actor_party_id` ile aynı** (değilse `party_changed`, hiçbir şey yazılmaz: sonraki satırlar yanlış firmayla kalırdı ve düzeltilemezdi) ve **projenin kilit altında okunan tanım sürümü işlemin `definition_version_id` değeriyle aynı** (değilse `definition_changed`, yine hiçbir şey yazılmaz: işlem ilk parçanın sürümünü taşır, sonraki satırlar başka tanımla yazılıp eski sürümle görünürdü); işlem satırını `nowait` kilitler ve kayıt kilitlerinden **önce** çağrılır (geri alma da işlem satırından başlar, sıra aynıdır) |
| `writeRows(tx, işlem, hazırlanan)` | 9. adım. Aynı işlem için birden çok kez, ayrı veri tabanı işlemlerinden de çağrılabilir; `record_count` değerini artırır |

Tekli ve toplu yazma, geri alma ve atama üçünü art arda çağırır. İş 8 parça başına yeni bir kapsam açar. İlk parça: `prepareRows`, `openOperation`, `writeRows`; sonrakiler: `resumeOperation`, `prepareRows`, `writeRows`. Böyle bir işlemin satırları işlem satırından sonra yazılmış olur; kaydın geçmişi `record_change.seq` ile sıralandığı için doğru kalır. **İş 8'e kalanlar** (ölçütleri `docs/05`'e yazıldı); hiçbiri geçmişe sonradan doldurulamayacak bir şey eklemez:

- **Yarım kalan yükleme:** yazılan parçalar geçerli kayıtlardır, ama işlem listede bitmiş gibi görünür. Yarım kaldığını söyleyen durum gerekir.
- **Yarım ya da büyük yüklemenin geri alınması:** İş 5'in geri alması 10.000 kayıtla sınırlıdır.
- **Sürdürecek kişinin ayrılması ya da firma değiştirmesi:** yükleme sürdürülemez. Yetkili başka kişi onu geri alır; başkasına devredilmez.
- **Yükleme sürerken tanımın değişmesi** (rol değişikliği dahil, o da yeni sürümdür): yükleme sürdürülemez (`definition_changed`). Yazılan bölüm geçerlidir; kişi onu geri alır ya da kalan satırları yeni bir yükleme olarak, yeni tanımla yeniden denetleterek yazar.
- **Sürerken geri alma:** işlem satırını bekler; aralıksız yüklemede üç denemenin ikisi ancak yükleme bitince geçti. Parçalar arasındaki boşluk bunu da çözmelidir.
- Tekrar gelen parçanın tanınması.

Denendi: 14 parçalı 6 yükleme, aynı anda toplu yama, izometri adı değiştirme, üye çıkarmayla aynı kilidi alan değişiklik ve geri alma; kilitlenme yok, geri alınan yüklemenin sonraki parçası reddedildi. `resumeOperation` İş 5'te rotaya bağlanmaz, testle sınanır.

**Geri getirme** olağan bir `edit` işlemidir. Kayıt ve onu **en son** silen işlemin motorca bitirdiği bağlar geri gelir; anahtarı yeniden hesaplanır, doluysa `key_taken`. Bağın hedefi bu arada silinmişse: bağ zorunluysa ya da anahtardaysa `target_deleted`, değilse bağ gelmez ve cevapta `notRestored` içinde söylenir. `project.trash_days` İş 5'te uygulanmaz: arşiv durumunun sütunu yoktur, çöp kutusu bütün silinenleri gösterir.

**Sınırlar:** toplu yazmada 1.000 kayıt, toplam 20.000 değer, bağ alanı başına 500 değişiklik; atamada 1.000 kayıt; geri almada 10.000 kayıt (içe aktarma sınırını İş 8 koyar).

**Saklanan sorgu planı.** Veri tabanı, yazılan her satır için sorduğu denetimin (yabancı anahtar, `record_change_belongs`) planını bağlantı boyunca saklar. Tablolar küçükken yapılan plan, tablo büyüyünce de her satır için bütün tabloyu ya da projenin bütün kayıtlarını okur; yeni bir projenin üçüncü, dördüncü bin kaydı 5 saniyelik sınıra çarpıyordu. Bu yüzden kayıt yazan kapsam işe başlamadan saklı planları bırakır (`discard plans`, `db/src/scope.ts`). Yalnız `enable_seqscan` kapatmak yetmez: denendi, bu kez projenin dizini baştan sona okundu. Testi okunan satırı sayar, süreyi değil (`records-write-plans.db.test.ts`).

**Gidiş geliş sayısı kayıt sayısına bağlı değildir.** Kapsam 6 (sonuncusu saklı planları bırakır), onay 1. Yalnız sıradan alan değiştiren toplu yazma 10 deyimdir (istek kilidi, tekrar, bekleme sınırı, kilit, kayıtlar, işlem, güncelleme, firma sütunları, geçmiş, işlemin sayısı); açma en çok 17, silme 13, geri getirme 22, bağı ve numarayı değiştirme 23, altında iki basamak kayıt olan numarayı değiştirme 27 (5-4b'de sayıldı). Taslağın "en çok 18" sözü tutmadı: zincir kilitten önce ve sonra okunur ve her basamak iki ayrı deyimdir ("5-4b'nin notları", "Yanılan sorgu planı"). Hepsini birden isteyen istek 45 deyimi geçmez. Satır başına sorgu atan kod testte düşer (deyim sayısı 1 ve 300 kayıtta aynı olmalıdır).

### 5. Geçmişin biçimi

`record_change` satırı tek bir şeyin değişmesidir. `path` ya rolün alan listesindeki yazımdır ya da `@` ile başlayan üç addan biridir; başka biçim veri tabanı kısıtıyla reddedilir.

| Ne | `path` | `item` | `link_id` | `old_value`, `new_value` |
| --- | --- | --- | --- | --- |
| Düz alan | `weld_no` | | | Saklanan değer; boşsa SQL `null` |
| Grup alanı | `ndt.requirement_percent` | `rt` | | Saklanan değer |
| Bağ eklendi, bitti | `welders` | | bağ satırı | `{ "id", "position" }`; eklemede eskisi, bitişte yenisi boş |
| Bağın sırası | `welders` | | bağ satırı | İkisi de dolu |
| Bağın ek alanı | `welds.result` | | bağ satırı | Değer. Bağ bitince ayrıca yazılmaz: değerler biten satırda durur |
| Grup içindeki bağ (ek alansız) | `<grup>.<alan>` | grubun öğesi | bağ satırı | Bağınki gibi |
| Tablo satırı eklendi, çıktı | `test_results` | `record_row` satırının kimliği | | `{ "id", "position" }`; `id` yine o `record_row` satırıdır |
| Tablo hücresi | `test_results.value` | `record_row` satırının kimliği | | Değer |
| Kayıt açıldı | `@created` | | | Boş, `true` |
| Silindi, geri geldi | `@deleted` | | | `false`, `true`; geri gelişte tersi |
| Atama, bitirme | `@assigned_party` | `record_assignment` satırının kimliği | | Taraf kimliği (karar 0014 §7) |

- Açmada önce `@created`, sonra dolu her alan için bir satır yazılır (kural 5: alan başına satır). Sıra `seq` sırasıdır (aşağıda).
- **Tablo satırını kimliği söyler, satır anahtarı değil.** Listeye bağlı tabloda satır çıkarılıp yeniden eklenince aynı `row_key` ile iki `record_row` olur; anahtar yazılsaydı geri alma hangisinin çıktığını bilemezdi. Satır anahtarı `record_row` satırından okunur; bu yüzden `record_row.field` ve `row_key` artık güncellenemez (göç, aşağıda).
- **Üç sütun tek başına ne olduğunu söyler.** Grubun öğesi tanımdaki bir kimliktir ve tire taşımaz, satır kimliği (UUID) her zaman taşır. `path`, `item` ve `link_id` sütunlarını yazan ve okuyan tek kod `libs/engine/src/records/model/change-path.ts` dosyasıdır; okunamayan satır kimseye gösterilmez ve geri alınmaz.
- **Sıra `seq` iledir, saatle değil.** `id` (`uuidv7()`) ve `changed_at` sunucunun saatidir; saat geri alınınca "silindi, geri geldi" dizisi ters görünüyordu (denendi). Kaydın geçmişi, "en son `@deleted`" ve "şundan sonra" soruları `seq` ile sorulur. Bir kaydın değişiklikleri o kaydın satır kilidi altında yazıldığı için aralarındaki sıra kesindir. `seq` **işlemlerin onay sırası değildir**: iki ayrı kaydı değiştiren iki işlemden küçük numaralı olan sonra onaylanmış olabilir, arada boş numara kalabilir. Uygulama rolü `seq` veremez (sütunda ekleme yetkisi yok). Yedekten dönüşte de alınmaz: satırlar eski `seq` sırasıyla eklenir, numarayı veri tabanı verir, sayaca dokunulmaz (İş 9).
- **Motorun işi `by_engine = true` taşır:** varsayılanlar, silinen kaydın biten bağları ve geri almada ya da geri getirmede motorun dirilttiği ve bitirdiği bağlar da. Yoksa yineleme, kişinin görmediği alan için yetki isterdi. Kodu 5-4b'dedir.
- **Boş `operation.actor_party_id`:** kayıt işleminde "kişinin tarafı yoktu" (üye olmayan hesap sahibi, tarafsız rol), üyelik ve tanım işleminde "sorulmadı" demektir. İkisini `kind` ayırır (`revert` için geri aldığı işlemin türü). Göçten önceki satırların hepsi ikinci türdendir ve boş kalır; bugünkü üyelikten doldurulmaz.
- **`operation.definition_version_id`:** kayıtların hangi tanım sürümüyle yazıldığı. Bir seçim değerinin o günkü etiketi ve alanın o günkü tipi buna bağlıdır; `record.definition_version_id` ise her yazmada üzerine yazılır. Değer, kilit altında okunan sürümdür (`scope.locked`), `INSERT` ile bir kez verilir. **Boş olması "bu işlem kayıt yazmadı" demektir:** üyelik ve tanım işlemlerinde (ve tanımın geri alınmasında) boştur, tanım işleminin sürümleri yamasındadır. Kayıt işleminde boş kalamaz: böyle bir işleme değişiklik satırı eklenemez (`QK020`, aşağıda). Doğru sürüm olduğunu 5-4a'nın testi arar.
- **Bozuk satır veri tabanında durur**, çünkü sonradan sıkılaştırılamaz: `link_id` yalnız kaydın **kendi** bağıdır; bağın ve tablo satırının değeri nesnedir, `id` bir kimlik, `position` sıfır ya da pozitif bir tam sayıdır ve yer değişince `id` değişmez; atamanın değeri bir taraf kimliğidir; eskisi ile yenisi aynı olan satır yazılamaz; boş değerin tek yazımı SQL `null`'dur (`""`, `[]` ve `{}` geçmişe girmez).
- **Başka satırlarda duran şartları tek tetikleyici sorar** (`record_change_belongs`, deyim başına bir kez, `QK020`): işlem tanım sürümünü taşır; `record_type` kaydın türüdür; tablo satırı ve hücre bu kaydın bu alanındaki bir satırdır; atama bu kaydındır ve değerdeki tarafa verilmiştir; bağ bu alanındır ve değerdeki `id` gerçek hedefidir. Çıkarılmış satır, bitmiş atama ve kaldırılmış bağ geçerlidir. Bu yüzden geçmiş satırları, andıkları satırlardan **sonra** yazılır (§4, 9. adım). Tetikleyici çağıranın yetkisiyle, satır güvenliği altında çalışır: başka projenin satırı ile olmayan satır aynı cevabı alır. Gruptaki bağın alanı sorulmaz, çünkü `record_link.field` değerinin orada nasıl yazılacağını 5-2 belirler.
- Türetilenler yazılmaz: `derived`, `state`, firma sütunları, bağımlı kaydın `key` değeri.

**Göç `0026_record_core.sql`:**

| Tablo | Değişen | Neden şimdi |
| --- | --- | --- |
| `record_change` | `record_type text not null`; `item text`; `link_id uuid`, `(link_id, record_id, project_id)` → `record_link (id, from_id, project_id)`; `by_engine boolean not null default false`; `seq bigint generated by default as identity`, `(record_id, seq)` benzersiz dizini `(record_id, changed_at)` yerine; ekleme yetkisi sütun sütun, `seq` hariç; yukarıdaki tabloyu koruyan altı `CHECK` (`record_change_path`, `_place`, `_member`, `_party`, `_empty`, `_changed`) ve bir tetikleyici (`record_change_belongs`) | Satır güncellenemez; sonradan doldurulamaz. `record_type`, işlem listesinin alan süzgecini kayda gitmeden sorması içindir (§8) |
| `operation` | `request_id uuid`; `(project_id, actor_id, request_id)` benzersiz (dolu olanlar); `reverts_operation_id` benzersiz (dolu olanlar) | Tekrar istek; bir işlem en çok bir kez geri alınır |
| `operation` | `actor_party_id uuid`, `(actor_party_id, project_id)` → `party`; güncelleme yetkisi yok. Yalnız kayıt işlemlerinde yazılır; üyelik ve tanım işlemlerinde boştur | İşi yapanın o günkü firması. Bugünkü üyelikten bulunamaz ve sonradan doldurulamaz (§7) |
| `operation` | `definition_version_id uuid`, `(definition_version_id, project_id)` → `definition_version`; güncelleme yetkisi yok. `CHECK`: yalnız ve her zaman `revert` işlemi `reverts_operation_id` taşır, hiçbir işlem kendini geri almaz; üyelik ve tanım işleminde `actor_party_id` boştur | O günkü tanım sonradan yalnız saatten tahmin edilirdi |
| `record_link` | `unique (id, from_id, project_id)` | Yukarıdaki yabancı anahtar; alt satır başka projeye bağlanamaz kuralı |
| `record_row` | `deleted_at`, `deleted_by` ve ikisini birlikte tutan `CHECK`, güncelleme yetkisi; `unique (record_id, field, row_key)` yalnız canlı satırlarda; `field` ve `row_key` için güncelleme yetkisi kalkar | Satır çıkarılamıyordu; listeye bağlı tabloda çıkarılan satır yeniden eklenemezdi. Geçmiş satırı kimliğiyle anar, alanını ve anahtarını ondan okur: sonradan değişselerdi geçmiş başka bir satırı anlatırdı |
| `record` | `key_match` (üretilen), onun üzerinde benzersiz dizin eskisinin yerine; `(project_id, type, key)` canlı satırlar için sıralama dizini | §3, §8 |
| İşlev | `qualitek_fold(text)`: `İIı` harflerini `i` yapar, öteki Türkçe büyük harfleri ve ASCII'yi küçültür, farklı tireleri (U+2010 ile U+2015, U+2212) `-` yapar; değişmez (`immutable`), veri tabanının diline bakmaz. TypeScript karşılığı aynı örnek dosyasıyla sınanır | Eşleme ve arama |
| İşlev | `app_lock_records(uuid[], text[], boolean)`: `SECURITY INVOKER`, satır güvenliği altında çalışır; kaç satır kilitlediğini döndürür. İki dizi `rows from (pg_catalog.unnest(..), pg_catalog.unnest(..))` ile açılır: şemalı adla yazılan çok parametreli `unnest` çalışmaz (denendi) | §4 |
| İşlev | `app_project_person_names(uuid[])`; kapsam yoksa ya da uyuşmuyorsa `QK018`. Adı kaynakta en çok bir dosyada geçer (test); o dosyadaki sarmalayıcı 5-3a'da yazılır ve kimlik listesi değil, yalnız karar işlevinin ürettiği markalı değeri alır | §7 |

`record_change` içinde bugün satır yoktur; satır varsa göç ilk deyiminde, nedenini söyleyerek bilerek durur (`QK019`) ve hiçbir şeyi değiştirmez: eski bir satırın hangi bağı ya da tablo satırını anlattığı sonradan bilinemez. `operation` dolu olabilir; satırları olduğu gibi kalır.

`operation.actor_party_id` `party` tablosuna yabancı anahtardır: aynı göç `app_party_update` işlevini de günceller ("taraf kullanımda mı"). `operation.reverts_operation_id` benzersizliği kurulum ve rol geri almasıyla uyumludur (yama zaten bir kez geri alınır); var olan testler bunu gösterir. İki `app_*` işlevi `exposure.ts` izin listesine gerekçesiyle, `app_lock_records` kilit yolu tablosuna eklenir. Yedek biçimi (İş 9) yeni sütunları taşır.

**Ölçüldü (5-1a, 23 Aralık 2026):**

- **Göçün süresi** dolu bir veri tabanında (148.150 kayıt, 902.840 bağ, 300.000 tablo satırı, 50.000 işlem, geçmiş boş): 3,9 ile 4,7 saniye. Bunun 3,3'ü `record.key_match` için kayıtların yeniden yazılması ve iki dizini, 0,6'sı `record_link` üzerindeki yeni benzersizlik, 0,4'ü `record_row` dizini; `operation` 55 ms.
- **Kilitler:** `operation`, `record`, `record_change`, `record_link` ve `record_row` göç bitene kadar `ACCESS EXCLUSIVE` (okuma da bekler), `party` ve `app_user` `SHARE ROW EXCLUSIVE` (yazma bekler). Göç sunucu durdurularak ya da boş bir anda uygulanır.
- **Yazma maliyeti**, geçmişte 1 milyon satır varken, dokuz turun ortancası (en az ile en çok), ms; makine boş değildi, turlar sırayla karıştırıldı:

  | Tek deyimde eklenen | Yeni biçim | Dört `CHECK` olmadan | Eski dizinle | İkisi de eski gibi |
  | --- | --- | --- | --- | --- |
  | 40.000 alan satırı (1.000 kayıt) | 1.326 (818 ile 1.913) | 1.211 | 1.099 | 1.334 |
  | 3.000 alan satırı | 127 (64 ile 262) | 124 | 108 | 112 |
  | 6.000 bağ satırı | 646 (321 ile 1.311) | 545 | 549 | 475 |

  Alan satırlarında fark ölçümün oynamasından küçüktür. Bağ satırında kısıtlar ve dizin birlikte üçte bire yakın ekler.
- **Sıkılaştırılan biçim** (5-1a denetimi; makine daha boş, 14 turun ortancası): 6.000 bağ satırı 314 yerine 387 ms; artışın neredeyse tamamı bağın kaydını da soran yabancı anahtardır, satır başına yaklaşık 0,012 ms. Doğruluk için kalır. 40.000 alan satırı 808 yerine 852, 3.000 alan satırı 65 yerine 75 ms: oynamanın içinde. Dolu veri tabanında göç aynı makinede 2,6 saniye sürdü; `record_link` üzerindeki yeni benzersiz dizin (902.840 bağ, 58 MB) bunun 0,35 saniyesidir ve göçün kendi işleminde, tablo kilitliyken kurulur.
- **Tetikleyicinin payı** (`record_change_belongs`; sakin makine, 13 turun ortancası, uygulama rolü, ms; onsuz ile birlikte): 40.000 alan satırı 811 ile 852, 3.000 alan satırı 61 ile 65, 6.000 bağ satırı 269 ile 390, 5.000 tablo satırı 126 ile 153, 1.000 atama 27 ile 36, tek satır 1,3 ile 1,5. İki yazım denenip bırakıldı: birleştirme (`join`), 40.000 satırlık deyimden sonra tek hücrenin değişmesini 2 yerine 30 ms yapıyordu (tetikleyicinin planı bağlantıda saklanır); metni sorgunun içinde kimliğe çevirmek satır güvenliği altında dizini kapatıyor, 5.000 tablo satırı 2 saniye sürüyordu.
- Kaydın son 50 değişikliği 2 ms; 1.000 kişi adı 3 ms; `app_lock_records` 1.000 satırda 17, 10.000 satırda 117 ms (aynı güçle tek deyim: 9 ve 67).

### 6. Geri alma

`POST /operations/:operationId/revert`, `{ "requestId" }`. Yeni bir `revert` işlemi yazar, kendi `record_change` satırlarını bırakır ve kendisi de geri alınabilir ("yinele"). Cevap: `{ "operationId", "reverted": n, "skipped": [{ "type", "id", "key", "code", "whole", "fields": [{ "path", "item" }] }] }`.

`whole: true`: kaydın **hiçbir şeyi** geri alınmadı (atanan iş dahil); `fields` o zaman nedeni gösterir, kalanların listesi değildir. `whole: false`: bu nedenle yalnız `fields` içindekiler kaldı (bir kayıt her neden için ayrı satır alabilir); `fields` boşsa kalan, kayda verilmiş iştir ya da `field_gone` ile tanımda artık olmayan bir alandır. Anlam her kodda aynıdır. Nedenin kişiye kapalı alanı `fields` içinde söylenmez.

**Cevap eki (karar 0029 §7; 6-4a-1).** İstek isteğe bağlı `record: { "type", "id", "columns" }` alır; cevap `record` taşır: o kaydın geri almadan sonraki hali, rota 8'in biçiminde, görülmüyorsa ya da silindiyse `null`. Tekrar cevabında ve her şey atlandığında da gelir. Yalnız yazma rotalarının `now` işleviyle okunur; kişinin okuma izni olmayan sütun düşer. Alan verilmezse cevap bugünküdür.

**Sıra**

1. İşlem satırı `for no key update nowait` ile kilitlenir. Yoksa ya da kişi içindeki hiçbir değişikliği görmüyorsa 404. `membership` ve `definition_change` (ve onun geri alınması) `not_revertible`. Geri alınmışsa `already_reverted`.
2. İşlemin bütün değişiklik satırları okunur; kayıtları, eski bağ hedefleri ve anahtar bağımlıları §4'teki tek sırayla kilitlenir. Açılmış kayıtlar `for update` alır.
3. **Yetki, bütün satırlar için.** Biri sağlanmazsa hiçbir şey yazılmaz: 403 `forbidden`, sayı ve kimlik yok.
4. **Değişmiş mi, alan alan.** Değişmiş olan atlanır ve listelenir.
5. Kalanlar olağan yazıcıya verilir; eski değerler **bugünkü** tanımla yeniden denetlenir.

**Yetki koşulları**

| İşlemdeki değişiklik | Aranan |
| --- | --- |
| Alan, bağ, tablo | Kayıt kişinin kapsamında, **`deleted_at` değerine bakılmadan** (§7, `coversAny`); `update` izni; `by_engine = false` satırların her yolu için `checkUpdate` (önceki ve sonraki hal). Motorun yazdıkları sorulmaz, onlarla döner. Kaydı bu işlemde yalnız kural yazmışsa o kuralları duran kayıtlara uygulama hakkı da aranır (karar 0030 §5, §6) |
| Bağın dirilmesi ya da işlemin eklediği bağın bitmesi | Hedef kişiye görünür (motorun silmede bitirdiği bağda aranmaz) |
| `@deleted`, iki yönde | `delete`, silinmiş kaydı da kapsayan süzgeçle (§7) |
| `@assigned_party` | `checkEndAssignment` (iki yönde de) |
| `@created` | `delete`; **ya da** işlemi yapan kişinin kendisi, bugünkü `create` yetkisinin **bu kaydı kapsaması** (`checkTakeBack`: `own` rolde kayıt bugün kişinin firmasının, `assigned` rolde açan firma kişinin firması; karar 0014 §9) ve kaydın dokunulmamış olması. Bu kaydın aynı işlemdeki alan satırları ayrıca sorulmaz: `create` yetkisi olup `update` yetkisi olmayan kişi kendi açtığını geri alabilmelidir |

Kaydın bu arada silinmiş olması yetki değil **değişmişliktir**: o satır `record_deleted` koduyla atlanır, `delete` yetkisi olmayan kişinin kendi açtığı kayıtta da (4. koşulun "silinmemiş" yarısı budur; 403 yalnız kapsam yarısında çıkar). Yoksa 1.000 satırlık bir düzenlemeden sonra başkası tek satır silince bütün işlem nedensiz 403 alırdı.

**Dokunulmuş kayıtta cevap** 403 `forbidden`'dır ve nedeni söylemez. Tek istisna (6-3d-2b2): işlemin açtığı tek kayda yalnız başka bir kayıt bağlanmışsa ve kişi o kaydı, bağın alanıyla birlikte görüyorsa cevap 409 `record_linked`'dir. Aynı işlemde açılan kayıt sayılmaz: engel o değildir, adı anılsa gizli bir bağı ele verirdi. Görmediği kayıt bağlıysa, ya da birden çok neden varsa yine 403 döner: gizli bir kaydın varlığı söylenmez.

**Dokunulmamış** (karar 0014 §9), kilitten sonra, ayrı deyimlerle. `$op` geri alınan işlemdir. `$ids`, bu geri almanın **çöpe atacağı** kayıtlardır: işlemin açtıkları ve işlemin çöpten getirdikleri. `$since`, o kaydın bu işlemdeki `@created` ya da `@deleted` satırının `seq` değeridir. `$ending`, bu geri almanın bitireceği bağlardır:

```sql
-- 1. ondan sonra başka bir kişi, başka bir işlemle değiştirmiş mi (atama da değişikliktir)
select distinct c.record_id from record_change c
  join operation o on o.id = c.operation_id and o.project_id = $p
  join rows from (unnest($ids::uuid[]), unnest($since::bigint[])) as s (id, since) on s.id = c.record_id
 where c.project_id = $p and c.seq > s.since and c.operation_id <> $op and o.actor_id <> $me;
-- 2. dışarıdan bağlayan canlı kayıt var mı
select distinct l.to_id from record_link l
 where l.project_id = $p and l.to_id = any ($ids) and l.deleted_at is null
   and not (l.from_id = any ($ids)) and not (l.id = any ($ending))
union
select r.parent_id from record r
 where r.project_id = $p and r.parent_id = any ($ids) and r.deleted_at is null
   and not (r.id = any ($ids));
-- 3. adım ya da ilk durum dışında geçiş var mı
select s.record_id from step_instance s where s.project_id = $p and s.record_id = any ($ids)
union
select h.record_id from state_history h
 where h.project_id = $p and h.record_id = any ($ids) and h.from_state is not null;
-- 4. kapsamda ve silinmemiş: kayıtların kendi okuması (coversAny, deleted_at)
```

- `c.operation_id <> $op` olmadan, başkasının açtığını geri alan yönetici hiçbir kaydı geri alamazdı: `@created` satırından sonraki alan satırları aynı işlemin ve kaydı açanındır (denendi).
- `$ending` olmadan, "yeni spool aç, var olan kaynağı ona taşı" işlemi geri alınamazdı: kaynağın bağı "dışarıdan" sayılırdı. O bağın bitmesi başka nedenle atlanırsa `$ending` içinden düşer ve kayıt `linked` olur.

Çöpten getirilen kayıtta 3. koşul yalnız `$since` satırının zamanından sonra eklenen adımlara bakar: kaydın silinmeden önceki adımları geri almaya engel değildir. Kilit `for update` olduğu ve bağ kuran yol hedefi `for key share` istediği için, denetimle silme arasında yeni bağ kurulamaz.

- `delete` yetkisi olmayan kişide koşullardan biri tek kayıtta bile bozuksa bütün işlem 403.
- `delete` yetkisi olan kişide 1, 2 ve 3 yetki değil **değişmişlik** sayılır: o kayıt silinmez, `changed` ya da `linked` koduyla listelenir. Geri getirmeyi geri almak da budur: kaydı yeniden çöpe atar ve `delete` ister. Yoksa bir Ctrl+Z, başkasının sonradan girdiği bilgiyi çöpe atardı.
- **Atlananlar kümesi, değişmeyene kadar yeniden hesaplanır.** Atlanan her satır ötekileri etkileyebilir: kalan kayıt kümedeki başka bir kaydı gösteriyorsa o da kalır; geri dönmeyen kayda giden bağ dirilmez; dönmeyen anahtar başkasına yer açar ya da kapatır. Bütün sorular geri almadan **sonraki** hale göre sorulur, bugünküne göre değil.

**Değişmiş mi**

- **Alan ve hücre:** bugünkü değer, işlemin yazdığı `new_value` ile aynıysa geri alınır, değilse atlanır (`changed`). Ölçüt zaman ya da kişi değil değerdir: alan işlemin bıraktığı haldeyse, arada değişip dönmüş olsa da geri almanın üstüne yazacağı kimsenin bilgisi yoktur. Kişinin kendi sonraki düzeltmesi de atlanır: silmek onu yok ederdi.
- Aynı işlem bir alanı bir kez yazar; iki kez yazarsa ilk eski ile son yeni değer alınır.
- **Tekli bağ** bütündür: bugünkü canlı bağ, işlemin eklediği satırsa (ya da işlem yalnız bitirdiyse hiç bağ yoksa) eskisi `deleted_at` boşaltılarak dirilir, değilse atlanır.
- **Çoklu bağ** satır satırdır: eklenen satır hâlâ canlı ve ek alanları işlemin bıraktığı gibiyse biter; bitirilen satır dirilir: hedef geri almadan sonra da silinmiş olacaksa `target_deleted` (aynı geri almada dönen hedef canlı sayılır), `max` aşılacaksa `too_many`, `through` taşımayan sırasız bağda aynı hedef bu arada yeniden eklenmişse `duplicate`.
- **Sıralı bağ** sıra sıradır; her sıra tekli bağ gibi sorulur.
- **Silme ve geri getirme:** yalnız kaydın **en son** (`seq`) `@deleted` satırı bu işleme aitse geri alınır, değilse `changed`. Değer karşılaştırması burada yetmez: silinip geri getirilmiş, bağları değişmiş ve yeniden silinmiş kayıtta ilk silmeyi geri almak "hâlâ silinmiş" deyip eski bağları diriltirdi. Geri gelen kayıt §4'teki geri getirme kurallarına uyar; `key_taken`, `target_deleted` satır koduyla atlanır.
- **Atama:** geçmiş satırının `item` değeri hangi atama satırı olduğunu söyler. İşlemin atadığı **o satır** canlıysa biter, değilse atlanır: aynı firmaya başkasının sonradan yaptığı atamaya dokunulmaz. Bitirdiği için **yeni satır** eklenir (eski satır bitireni taşımayı sürdürür), o firmaya yeniden atanmışsa atlanır.
- **`by_engine` geri almada da taşınır.** Motorun silmede bitirdiği bağ dirilirken, ya da geri alınan açmayla birlikte biterken, geri alma işleminin satırı da `by_engine = true` olur; kişinin yazdığı değerin geri dönmesi `false`. Yoksa geri almanın geri alınması, kişinin görmediği alan için yetki isterdi. Satır değişmediği için 5-4b'de baştan doğru yazılır.
- **Kural tablosundan dolan alan** (karar 0030 §6; `undo/plan-fills.ts`) tek başına sorulmaz. Değer ile kuralın numarası birlikte döner ya da birlikte kalır. Doldurmanın bütün ölçütleri işlemden önceki halindeyse eski değer aynen döner; değilse bugünkü değer kalır ya da bugünkü kuralla yeniden hesaplanır. Hangisi olduğunu o bölümün tablosu söyler.
- **Geri dönen bağ ve tablo satırı da bugünkü tanımla denetlenir**, alanların denetimiyle: ek alanlarından ya da hücrelerinden biri bugünkü biçimine uymuyorsa ya da bugün zorunlu olup boşsa bütünüyle `invalid` ile kalır (boş dosya alanı engel değildir, §2). Tekliye dönmüş alana işlemin bitirdiği birden çok bağ dönmez (`too_many`): hangisinin kalacağını kişi seçer. Tanımda artık olmayan ek alan ya da sütun engel değildir: hiç bitmemiş bağ ve satırlar da onu taşır, kimse görmez.
- Tanımda artık olmayan alan `field_gone`, bugünkü kurala uymayan eski değer `invalid` ile atlanır. Pasif seçim öğesi ve ayrılmış kişi uymaz sayılmaz.
- Anahtar çakışan kayıt bütün alanlarıyla atlanır (`key_taken`): numarası dönmeyip kalan alanları dönseydi satır yarım kalırdı.
- Her satır atlandıysa işlem yazılmaz: 200, `operationId: null`, `reverted: 0`. İşlem geri alınmış sayılmaz. Bir kısmı geri alınan işlem ikinci kez geri alınamaz.

Atlananların listesi izdüşümden geçer: görünmeyen kayıt zaten 403 verir, görünmeyen alan söylenmez.

Geri almanın `requestId` değeriyle gelen bir kayıt yazması yapılmış sayılmaz: tek kayıtta `request_taken`, çok kayıtta hepsi `notWritten`. Geri alma aynı kaydı değiştirmiş olsa da o istek başka bir istektir.

### 7. Yetki bağlantısı

Yeni yetki kuralı yoktur; katmana, bu işin sorduğu yeni sorular eklenir. Hepsi `libs/engine/src/access/` içindedir:

| Parça | Ne için |
| --- | --- |
| `binFilter(delete izni, read izni)` | Silinmiş kayıtlar: iki izin de kapsamalı. İzdüşüm okuma işaretiyle. Bugünkü süzgeç silinmiş satırı hiç göstermez. Çöp kutusunun listesi ve sayısı, geri getirme ve silmenin geri alınması bunu kullanır |
| `coversAny(izin)` | Aynı kapsam sorusu, kaydın silinmiş olup olmadığına bakmadan; `delete` izni istemez, satırın kendisini göstermez. **İki sınırı vardır:** (1) gevşetme yalnız sorulan kayıt içindir, yol üstündeki kayıtlar ve bağlar canlı aranır; (2) yalnız geri alma, geçmişteki silinmiş hedef ve **`delete` izniyle** silinmiş kaydın `@deleted` satırı (`changeFilter` ile işlem listesinin kümesi, 5-1b) sorar. İmzası `coversRow` ile aynıdır ve bir listede kullanılsa çöptekileri `delete` izni olmadan gösterirdi: `access/index.ts` dışına verilmez, çağıranların listesi testte sabittir |
| `writablePaths(access, tür, hedef)` | Listedeki `can.writable`; `checkUpdate` ile aynı işlevlerden kurulur |
| `changeFilter(izin)` | "Bu `record_change` satırı bu kişiye görünür mü"; işlem listesi ve geçmiş ortak kullanır |
| `LinkedRow.link`, `LinkedRecord.link` | Bağ satırının kimliği. Bugün izdüşüm vermiyor; o olmadan aynı hedefe giden iki bağdan biri çıkarılamaz |
| `CompiledField.holds` | Alan kişi (`person`) ya da taraf (`party`) taşıyor mu; toplanan (alt kayıtlardan, `children`, toplanan dahil) ve hesaplanan alanlarda da. Kaynağı izlenemeyen değer `unresolved`'dur ve izdüşüm onu hiç vermez: kişi kimliği olabilir |
| `slots` | `alan[i]` sıralı bağda `position = i` olur (`linked-values.ts`, `linksOf`) |
| `seesOtherParties(access, tür)` | Kişi "geniş" mi: o türde kapsamı `all` olan okuma izni var mı |
| Bağ süzgecinde kimlik | `{ "id" }` ile süzme (§1); hedef önce kişiye sorulur |

- **Çöp kutusu rotası** `read` bildirir, çünkü kapı `delete` eylemini yalnız yazan rotada kabul eder. İşleyici `delete` iznini `access` nesnesinden ister; `listDeleted` ve `countDeleted` işlevleri `RecordGrant<'delete'>` almadan derlenmez. İzin yoksa 403. `assign-options` aynı kalıptadır: `assign` izni yoksa 403. Kaydı yalnız okuyan taşeron, projedeki muayene firmalarını buradan öğrenmez.
- **İşaret yanlış kullanılamaz.** Ham satır motorun dışına çıkmaz: okuma işlevleri `ProjectedRecord` döndürür, `RecordRow` dışa verilmez. Süzgeci kuran, sütunu yazan ve okuyan tek yardımcıdır (`markedRows`): çağıran işaret sütununa ad vermez, başka süzgeçle okuyamaz. Bağların hedefleri tek deyimde, tür başına ayrı süzgeçle okunur (`case t.type when …`), okurken süzgeç `t.type` ile seçilir. Kaynak taraması, `libs/engine/src/records` ve `access` dışında kayıt tablosu adı geçen SQL'i yakalar.
- **Okuma tek görüntüdendir.** Bir cevap birkaç deyimle kurulur; arada kayıt başka firmaya geçerse cevap iki halin karışımı olurdu. Yalnız okuyan kapsam bu yüzden `REPEATABLE READ, READ ONLY` çalışır (`runInProjectScope`); yazan kapsam `READ COMMITTED` kalır, çünkü kilitten sonra en son hali görmelidir (karar 0018, `QK012`). İki bağlantılı test, tekil okumada ve listede.
- **Yazmada** işaret ve `recordParties` kilitten **sonraki** deyimdedir; `WriteTarget` ikisinin aynı satırdan olduğunu sorar.
- **Kişi adları.** `app_project_person_names(p_user_ids uuid[])`: `SECURITY DEFINER`, `(user_id, display_name)` döndürür. Yalnız oturumda yazılı projede üyelik satırı olan ya da projenin firma hesabında üyelik satırı olan kişiler. `app.project_id` ile `app.account_id` birlikte sorulur; biri boşsa ya da uyuşmuyorsa hata verir. E-posta döndürmez, en çok 1.000 kimlik alır. Tarafa göre süzmez: "başka firmadan" sorusu o günkü firmaya bakar (aşağıda), işlev bugünkü üyelikle süzseydi bizden ayrılan kişinin bizdeki işleri adsız kalırdı. Hangi adın sorulacağına yetki katmanındaki tek işlev karar verir ve bunu tip zorlar: ad okuyan sarmalayıcı kimlik listesi değil, yalnız o işlevin üretebildiği markalı değeri (`NameablePerson`, `RecordGrant` gibi özel alanlı sınıf) alır. SQL işlevinin adı kaynakta tek dosyada geçer; kaynak taraması ikinci bir yeri yakalar. Karar 0014 §9'un "dar rolde yalnız kendi firmasının kişilerini verir" sözü böyle karşılanır. Öteki `app_*` işlevleri gibi oturum özeti **almaz**: kayıt işleyicisi özeti bilerek görmez (karar 0014 §11). Kapsam ayarı ancak erişim sorulduktan sonra yazıldığı için proje dışına ad veremez; bir proje içindeki her üyelik satırını uygulama rolü bugün de okuyabiliyor, yeni olan yalnız addır. Seçenek değildi: özeti kayıt işlevlerine vermek.
- **Kim "başka firmadan":** geniş kişi herkesi adıyla görür. Dar kişi kendisini ve kendi firmasının kişilerini görür; ötekiler `{ "other": true }` olur ve **kimlikleri cevaba yazılmaz**. Firma, işin yapıldığı gündeki firmadır; rakipten gelen kişinin eski işleri yeni firmasında adıyla görünmez:

  | Nerede | Firma nereden |
  | --- | --- |
  | Geçmiş, işlem listesi | `operation.actor_party_id` |
  | `created_by` | `record.created_party_id` |
  | `updated_by` | Kaydı en son o kişinin değiştirdiği işlemin `actor_party_id` değeri |
  | Atamayı yapan ve bitiren (`by`) | Geçmişte `item` ile bulunan atama işleminin `actor_party_id` değeri |
  | `user` tipindeki alan (izometriyi yükleyen gibi) | Kişinin son üyelik satırının tarafı, üyelik bitmiş olsa da; satırı yoksa "başka firmadan". Alan bir iş değil bir addır, günü yazılı değildir |
  | Adım alanlarında gönderen ve onaylayan (Faz 2) | Sorulmaz: herkese adıyla görünür (karar 0014 §9, 14. karar). Dar kişinin yalnız `via` ya da `shared` ile okuduğu kayıtta sorulur: adımı yazan işlemin `actor_party_id` değeri (karar 0020 §7) |

- **Ham kimlik kaçamaz.** `values` alan adlarıyla açık bir nesne olduğu için tip denetimi orada bir şey yakalamaz; denetimde izdüşüm iki kişi kimliğini ham verdi. Bu yüzden izdüşüm `holds` değerine bakar: kişi ve taraf alanlarında çeviriciyi ister, çeviricinin tanımadığı değeri **düşürür**. Markalı tip yalnız `actor` ve `by` gibi sabit yerlerdedir. Geçmişin eski ve yeni değerleri `values` içinde değildir ve ayrı bir işlevde kurulur; onlar da aynı `holds` çeviricisinden geçer, yoksa "yükleyen" alanı değişince ham kimlik oradan çıkardı. Kanarya başka firmanın kişi kimliğini **ve adını** her cevapta arar.
- **Taraf adları** kayıtta görünür (yazma kutusunda da bütün adlar vardır). Geçmişte dar kişiye başka tarafın adı verilmez: `{ "other": true }` (karar 0014 §9).

Süzme, sıralama ve arama `queryPath` ve `valueQuery` dışında yol açmaz; `RecordStore` bağlaması tek yerdedir: `data`, grup yolu, `derived`, `state` ve motor sütunları.

### 8. İşlem listesi, geçmiş ve hız

**İşlem listesi** (`GET /operations?limit=50&before=<id>`). Bir kayıt işlemi, kişiye **görünen en az bir değişikliği** varsa listededir. Görünen değişiklik:

- kayıt görünür, `path` o kaydı kapsayan izinlerden birinde görünen alandır (`whole` ile kapalıysa değildir), ya da `@deleted` (geri geliş); `@created` yalnız `created_at` alanı görünüyorsa sayılır;
- bağda **ve** bağın ek alanında ayrıca hedef görünür olmalıdır (`docs/05`: "görünen bağ"). Yoksa karışık NDT raporuna rakibin kaynağı eklenince taşeron, yalnız o değişiklik için işlemi zamanı ve kişisiyle görürdü;
- `@assigned_party`: `assignmentFilter`;
- **silinmiş kayıtta** yalnız `@deleted` satırı, ve yalnız `delete` izni kaydı kapsayan kişiye. Kaydı silen işlem böyle görünür ve oradan geri alınır; silinmiş kaydın eski düzenlemeleri görünmez.

Kayıt sayısı aynı ölçütle sayılır. Tanımda olmayan yol kimseye görünmez. `actorId` yerine `actor` döner. Birden çok tür olabildiği için ölçüt katıdır: dar kişiye ad ancak kendisi, kendi tarafı ya da kişi düzeyi varsa verilir; okuduğu **her** türde geniş izni olan kişi herkesi görür. `state`: `open`, `reverted`, `not_revertible`. İmleç son dönen işlemin kimliğidir, atlanan bir işleminki değil: kimlik zamanı söyler. Aynı nedenle `revertsId`, geri alınan işlem kişiye görünmüyorsa boştur; geri alma olduğunu `kind` söyler.

**Geçmiş** (`GET .../history?limit=50&before=<seq>`): kaydın görünen değişiklikleri `seq` sırasıyla yeniden eskiye, işleme göre gruplu (`id` sunucunun saatine bağlıdır, saat geri alınınca sıra bozulur; `before` yine son dönen satırın `id` değeridir, sunucu `seq` değerini ondan bulur): `{ "operationId", "kind", "actor", "at", "changes": [{ "path", "item", "link", "old", "new", "byEngine" }] }`. Süzgeç SQL'dedir, sonradan ayıklanmaz: ayıklansaydı kısa sayfa ya da imleç gizli bir değişikliğin zamanını söylerdi. **Liste ile geçmiş aynı cevabı verir** (`changeFilter`): hedefi görünmeyen bağın satırı da ek alanının satırı da geçmişte hiç çıkmaz. `{ "hidden": true }` ile yer tutsaydı taşeron, karışık rapora rakibin kaynağının ne zaman ve kimin eliyle eklendiğini listeden değil geçmişten okurdu. Tek ayrıklık silinmiş hedeftir: kişi onu silinmeden önce görebilecek durumdaysa satır, anahtarıyla birlikte `{ "deleted": true }` ile kalır; değilse düşer. Bir işlem sayfa sınırında bölünebilir; ekran aynı `operationId` olanları birleştirir. Kaydın "önceki numaraları" tekil okumadadır (`previousKeys`).

**Geçmişin cevap eki (karar 0029 §7; 6-4b).** Cevap, sayfada geçen her alan için `fields` (`path`, varsa `item` ve `position`; ad, tip, birim, liste; çok bağlı alanda `many`) ve `lists` taşır. Bağın ek alanı, tablo hücresi ve serbest satır da adlandırılır. İkisi de yalnız kişiye verilen son sayfadan türetilir: gizli alanın adı söylenmez. Kaydı açan işlem `opened: true` taşır, `@created` satırı sonraki sayfada olsa da; açılma zamanını görmeyen kişiye söylenmez. Var olan ama söylenemeyen değer (dosya, tipi değişmiş alan) `null` değil `{ "unshown": true }` olur; `null` yalnız "yoktu" demektir. `stamp` tablonun damgasıdır.

**Sorgu biçimi.** Alan süzgeci düz bir `and` olarak eklenince ikinci aşama iki kişide 0,8 saniyeden 2,7 ve 1,2'den 4,9 saniyeye, birinci aşama ise geçmişin başında büyük işlemler varken **10 ile 20 saniyeye** çıktı: veri tabanı bütün geçmişi baştan okuyup birleştiriyordu. `record_change` okuyan iç sorgu `offset 0` ile bitince eski plan geri geldi (birinci aşama 57 ms). Kural **üç yerde** de geçerlidir: birinci aşama, ikinci aşama, kayıtları sayan alt sorgu:

```sql
exists (select 1 from (select c.record_id from record_change c
                        where c.operation_id = o.id and <proje> and <alan süzgeci> offset 0) c
         where (c.record_id in (select unnest(s.ids) from s)) is true)
```

`offset 0` tek başına, dıştaki koşula konunca ise dakikalarca sürdü. Yanlış yazımlar üç yerde de bozma testidir ve plan testi, başında 5.000 kayıtlık işlemler olan geçmişte `record_change` üzerinde sıralı tarama olmadığını sınar.

**5-1b'nin yazdığı** (`libs/engine/src/access/change-filter.ts`, `operation-sql.ts`, `operation-sets.ts`, `actor.ts`):

- **Bir ölçüt, iki yazım.** `changeFilter` satırı kaydından sorar: geçmiş ve en yeni işlemler onu kullanır. Eski işlemler kümelerle sorulur (`operationSets`); kişinin her kapsamı için bir küme vardır, çünkü iki rolün gösterdiği alanlar ayrıdır. `whole` ile kapanan dosya, atama ve silinmiş kayıt az olduğu için kümede de kaydından sorulur. İkisi, motoru çağırmayan elle yazılmış bir hesapla karşılaştırılır (`tests/db/told-by-hand.ts`, `operation-random.db.test.ts`: 24 kişi, üç rastgele dünya, yedi soruş biçimi, sayfa sayfa).
- **Bağın hedefi bugünkü haliyle sorulur.** Kaldırılmış bağın hedefi de aranır; hedef silinmişse bağ değişikliği sayılmaz. Hedefi görünen bir tür olarak okumak gerekmez, bağın hedefi olarak görmek (`reference`) yeter.
- **Atama satırı** yalnız ataması olan türde sorulur ve önce firmaya bakılır: başka firmaya verilen binlerce iş için kayda bakılmaz.
- **`actor`.** Kişi `NameablePerson` ya da `{ "other": true }` olarak döner. `NameablePerson` JSON'a çevrilince boştur: adı koymayı unutan bir cevap kimliği vermez. Hiçbir tür okumayan kişi (yalnız üyelik ya da tanım işlemlerini gören) kişi düzeyi yoksa yalnız kendisini görür. `listOperations` artık isteği yapanın kimliğini de ister.
- **`state`.** Üyelik ve tanım işlemleri ile tanımın geri alınması burada `not_revertible` döner; "Geri al" düğmesinin kişiye açık olup olmadığını geri alan rota söyler (5-5).
- **Çekilen değişikliğin de sınırı var.** Küme 20.000 kayda **ve** 25.000 değişikliğe kadarsa değişiklikler çekilir, yoksa işlemler gezilir. Karar 0014 §8'de kayıt sınırı 10.000'de bırakılmıştı, çünkü 20.000 kaydı çok değişmiş kişiyi 251'den 1.136 ms'ye çıkarıyordu; değişiklik sayısı da sınırlanınca o kişi gezmeye geçer ve 15.000 kayıtlı istisna kapanır.
- **Bütün kimlikler tek dizide.** İki kümenin dizilerini `||` ile birleştiren koşulda dizin kullanılmaz: satır güvenliği altında veri tabanı o işlevi süzgeçten önce çalıştırmaz ve bütün geçmişi baştan okur (20 kaynağı olan ve silebilen kişide 0,7 saniye). Plan testi bunu sınar.
- **Küme ucuza hesaplanır.** Kaydın kendi firma sütunları bir kez okunur, başka kayıtların gösterdikleri 5.000'e kadarsa kimlikle aranır, çoksa türün bütün kayıtları tek geçişte okunur. Az kaydı olan kişide liste 330'dan 140 ms'ye indi.
- **En yeni işlemlere bakış** ilk büyük işlemde durur; önceden 200 işlemin hepsinin değişikliği sayılıyordu (100 yerine 4 ms).

**Prototip ölçümleri** (yazarın; 23 Aralık 2026; PostgreSQL 18.7, 25 göç ile bu kararın göçü, satır güvenliği açık, uygulama rolü; `bench/access` verisi: 100.000 kaynak, 108 alan, 900.000 bağ, 1 milyondan çok geçmiş satırı; tek bağlantı, veri bellekte, istemciden ölçülen süre, beş koşunun ortancası, parantezde en uzunu; HTTP ve kapsam payı yok; makine tam boş değildi). Prototip ve veri tabanı silindi.

| Yazma | Süre (ms) |
| --- | --- |
| 1.000 kaynağa üçer alan: kilit, okuma, yetki, yazma, geçmiş; bütün kayıtları gören / taşeron | 173 (176) / 169 (187) |
| Aynısının geri alınması | 178 (183) / 180 (185) |
| 5.000 kaynağa üçer alan / geri alınması | 761 (792) / 809 (858) |
| 1.000 kaynak açma, 25 alan ve 6 bağ | 914 (924); 648'i geçmiş |
| 1.000 kaynak açma, 40 alan ve 6 bağ | 1.193 (1.239); 947'si geçmiş |
| Anahtarı değişen 1.000 / 5.000 bağımlı: kilit, iki adımlı yazma, eski anahtar | 109 / 541 |
| Bir izometrinin bağımlılarını bulma (45 kayıt, iki düzey) | 2 (65) |

| Okuma, ilk 100 satır ve işaretler | Bütün kayıtlar | Taşeron | Büyük NDT firması |
| --- | --- | --- | --- |
| Anahtar sırası, baştan | 2 | 86 | 124 |
| Anahtar sırası, 10.000. satırdan | 12 | 95 | 128 |
| Anahtar sırası, 50.000. satırdan | 50 | 313 (o kadar kaydı yok) | 279 |
| Metin alanına göre sıralı | 139 | 161 | 419 |
| Sayı alanına göre sıralı, güvenli çevirmeyle | 173 | 170 | 509 |
| Metin içinde arama | 30 | 179 | 144 |
| Sayı | 42 | 139 | 221 |
| 200 satırın altı türe giden 1.200 bağı ve hedeflerin işaretleri, tek deyim | | 35 | |

| İşlem listesi, ilk 50 | Bugünkü | Alan süzgeciyle |
| --- | --- | --- |
| Taşeron | 746 | 817 |
| Büyük NDT firması (sayılı alan) | 757 | 855 |
| Atama 1.000 | 589 | 570 |
| Atama 30.000 | 1.398 | 1.613 |
| İki izin (NDT ve muayene) | 1.325 | 1.359 |
| Bütün kayıtları gören | 577 | 691 |
| 15.000 kaydı görüp işlemi olmayan | 1.227 | 1.167 |
| Hiç kaydı olmayan taşeron | 238 | 243 |

Bu tablodaki süreler geçmişin başında otuz büyük işlem varken ve `offset 0` yalnız ikinci aşamadayken alındı. Denetçi bütün kuralları (izin izin alan, `whole`, bağ hedefi, atama, silinen kayıt) üç yerde de `offset 0` ile yazıp aynı durumda yeniden ölçtü; geçerli olan aşağıdaki tablodur. Kayıt sayısını 1.000'de kesmek süreyi kısaltmıyor (620'ye 593 ms), yapılmaz.

**Hız ölçütleri.** Veri tabanı süresi, ms, 100.000 kaynak, satır güvenliği açık, geçmişin başında büyük işlemler; "HTTP" yazanlar istemciden. Ölçülen sütunu prototiptendir; parça kendi koduyla yeniden ölçer.

| Sorgu | Sınır | Ölçülen | Kapandığı parça |
| --- | --- | --- | --- |
| Liste, ilk 100, kimlikler ve işaretler; anahtar sırası | 750 | 2 ile 124; 5-3b: 8 ile 397 ("5-3b-1'in notları", yüklü makine) | 5-3b |
| Liste, Weld log'un kendi sırası (`iso`, `weld_no`), baştan / 50.000. satırdan | 750 | en çok 376 / 427; iki izinde 368 / 410 | 5-3b |
| Aynı sayfa, bağları ve adlarıyla, HTTP | 1.000 (karar 0009) | 274 ile 835; iki izinde Weld log sırası 1.331 (yüklü makine) | 5-3b |
| Liste, bir alana göre sıralı | 750 | en çok 509 | 5-3b |
| Sayfanın bağları ve hedefleri (listeye eklenir) | | 35 (prototip); 5-3a: 130 ile 630 (aşağıda) | 5-3a |
| 50 koşullu, 10'u bağdan süzgeç | 750 | 15 bağ koşulu 304, 50'si 881 | 5-3b |
| Sayı | 750 | en çok 221 | 5-3b |
| 200 satırlık sayfada kişi ve taraf çevirisi, `updated_by` için geçmişten firma bulma dahil (listeye eklenir) | 100 | 0 ile 48 | 5-3a |
| Tekil okuma | 300 | 10 ile 27 | 5-3a |
| Seçenek kutusu | 300 | ölçülmedi | 5-3b |
| Metinden kayda, bir hücre / 1.000 hücre | 300 / 1.000 | 3 ile 128 / 23 ile 160 | 5-3b-2 |
| Numara araması, az eşleşen | 300 | 41 ile 98 (prototip); kodda 196 ile 228, yüklü makinede 551'e kadar; "Sırayla okuma"dan sonra yarı yüklü makinede 242 ile 332 (sınırda) | 5-3b-2 |
| **Numara araması, yaygın numara (`W01`, 20.000 kayıt) ve onu az gören kişi (yedek yol)** | 300 | 304 ile 2.269 (prototip); kodda **318 ile 376**, yüklü makinede 852'ye kadar. Sayfası dolan kişide artık 157 ile 204 (yarı yüklü makine); **az gören kişide açık sınır** ("Sırayla okuma") | 5-3b-2 |
| **Numara araması, neredeyse her numarada geçen metin (`ISO-`)** | 300 | **411 ile 605**, yüklü makinede 989'a kadar. Sayfası dolan kişide artık 179 ile 236 (yarı yüklü makine); **az gören kişide açık sınır** ("Sırayla okuma") | 5-3b-2 |
| Dört kişi üçer okuma yaparken başka firmanın küçük isteği, HTTP | 200 | 135 (prototip); 5-3b: **1.132, açık sınır** | 5-3b |
| İşlem listesi, tek izinli her kişi | 750 | 283 ile 715 (prototip); 5-1b'nin kodu yüklü makinede 126 ile 1.166 (aşağıda), **sınır değişmez** | 5-1b; sakin makinede **5-5** |
| **İşlem listesi, iki izin (NDT ve muayene)** | 1.200 | **1.387, bilinen istisna** (prototip); 5-1b'nin kodu eski kodun 1,33 katı | 5-1b; sakin makinede **5-5** |
| İşlem listesi, 15.000 kayıt görüp işlemi olmayan | 750 | 1.180 (prototip); 5-1b'de 130, istisna kapandı | 5-1b |
| Çok değişmiş tek kaydın geçmişi | 300 | 20.000 değişiklikte 27; hepsi kişiye gizliyken 94 (yüklü makine) | 5-5 |
| 1.000 kayda üçer alan yama | 1.500; HTTP 3.000 | 173 (prototip); kodda 177 ile 209 | 5-4b |
| Aynısının geri alınması | 1.500; HTTP 3.000 | 178 (prototip); kodda 175 ile 242 (yüklü makine) | 5-5 |
| 1.000 kayıt açma, 40 alan ve 6 bağ | 3.000 | 1.193 | 5-4a |
| 5.000 bağımlının anahtarı | 1.500 | 541 ile 570 (prototip); kodda 414 ile 428 | 5-4b |
| Tek hücre, HTTP | 200 | 19 ile 24 | 5-4b |

**5-1b'nin ölçtüğü** (23 Aralık 2026; aynı veri; geçmişin başında her biri 1.000 ile 5.000 kaynağa dokunan 30 işlem, 70.000 satırlık bir yükleme, 3.000 silme ve 3.000 atama; ilk 50). **Makine sakin değildi** (işlemci yükü yüzde 33 ile 100 arasında), süreler koşudan koşuya yüzde 50 oynadı; bu yüzden eski kod (5-1a'nınki, alan süzgeci yok) ile yenisi aynı koşuda sırayla ölçüldü ve en kısa süreler yazıldı. Yüklü makinenin sayısı sınırla değil eski kodla karşılaştırılır:

| Kişi | Eski kod | 5-1b |
| --- | --- | --- |
| Kaydı olmayan taşeron | 308 | 126 |
| 20 kaynağı olan taşeron | 337 | 133 |
| İşi eskide kalmış taşeron | 478 | 257 |
| 15.000 kaydı görüp işlemi olmayan | 1.318 | 130 |
| Muayene firması | 582 | 455 |
| Küçük NDT firması | 696 | 611 |
| Atama 1.000 | 708 | 723 |
| Taşeron | 869 | **848** |
| Bütün kayıtları gören | 664 | **767** |
| Büyük NDT firması | 839 | **1.054** |
| Atama 30.000 | 990 | **1.166** |
| İki izin (NDT ve muayene) | 1.757 | **2.333** |

Çok kaydı gören kişide yeni kod eskisinden yüzde 15 ile 35 yavaştır: her değişikliğin türü ve alanı da sorulur. Sürenin yarısı, sayfadaki 50 işlemin 360.000 satırından görünen kayıtları saymaktır; o satırları hiçbir şey sormadan okumak bile 200 ms sürer. İki izinli kişide fark en büyüktür, çünkü eski kod iki rolün kayıtlarını tek kümede toplardı; iki rolün gösterdiği alanlar ayrı olduğu için şimdi iki küme vardır (88.000 ve 65.000 kayıt) ve ilkinde görünmeyen değişiklik ikincide de aranır (planda görüldü; payları ayrı ayrı ölçülmedi).

`offset 0` denendi: kaldırılınca üç kişide 30 ile 80 ms kısalıyor ve plan bugünkü yazımda değişmiyor (okuma, işleme bağlı iç sorgudadır). **Kural duruyor**: kazancı küçük, plan değişirse bedeli saniyelerdir. Kaldırılmasını plan testi değil metin testi yakalar.

Sınırlar ve sorgu bugün değişmez. İşlem listesinin rotası 5-5'te gelir; tam ölçüm (`node bench/access/run.ts`) orada sakin makinede yapılır, sınırı aşan kalırsa **önce sorgu, sonra karar** ele alınır. 5-5'in geçmişi `changeFilter`'ı tek kaydın satırlarına sorar: küme hesabı ve büyük işlem okuma orada yoktur, bu yük geçmişe taşınmaz.

**İki istisna** öngörülmüştü ve `docs/05`'in "ya sınırın altına iner ya da nedeni karara yazılır" ölçütü böyle kapanır. İki izinli kişi 102.000 kayıt görür (kaynakların yüzde 91'i); süre o kümenin kendisini gezmektir, alan süzgecinin payı 87 ms'dir. Böyle biri, aynı firmanın hem büyük NDT işini yapması hem 30.000 kaynağa atanması ve ikisini tek kişinin yürütmesiyle oluşur; liste prototipte 1,5 saniyenin altındaydı (yüklü makinede 5-1b'nin koduyla 2,3). Öteki kişi hazır rollerde yoktur ve 5-1b'de sınırın altına indi. Deyim sınırına (5 saniye) ikisi de uzaktır.

**5-3a'nın ölçtüğü** (23 Aralık 2026; `node bench/records/run.ts`; aynı veri, 300 kişi eklenmiş; tek bağlantı, yedi koşunun ortancası, istemciden). 200 kaynağın Weld log'daki bütün sütunları (93 yol, altı türe giden bağlar), kişi ve taraf adlarıyla:

| Kişi | Yalnız düz alanlar | Kişi ve taraf çevirisi (eklenir) | Bütün sütunlar |
| --- | --- | --- | --- |
| Taşeron, izometri sırasıyla (tablonun kendi sırası) | 37 | 28 | **196** |
| Taşeron, projeye dağılmış 200 kaynak | 38 | 30 | **694** |
| Bütün kayıtları gören | 42 | 0 | 182 |
| Büyük NDT firması | 50 | 48 | 159 |
| İki izin (NDT ve muayene) | 48 | 42 | 211 |

- Dağılmış sayfada sürenin üçte ikisi **hat** sütunudur: taşeronun bir hattı görüp görmediği, o hattın bütün izometrilerine bakılarak bulunur ve bir hattın yaklaşık 290 bağı vardır. İşaret önce her bağ için ayrı soruluyordu (1.254 ms); artık her **hedef** için bir kez sorulur. Başka bir alana göre sıralanmış uzun listede bu süre, 5-3b'nin kimlik sorgusuna eklenir: o parça toplamı ölçer, 1 saniyeyi (karar 0009) geçerse hat kümesi baştan hesaplanır.
- `updated_by` pahalı çıkmadı; listede de doğrusu verilir.

`updated_by` pahalı çıksaydı listede bütün dar kişilere "başka firmadan bir kişi" yerine boş dönecek, doğrusu tekil okumada verilecekti; gerek kalmadı.

Ölçüm `node bench/records/run.ts` ile yinelenir. Bir yazma 2 saniyeyi geçerse İş 5'in "boşalan yer anahtara göre de verilir" ölçütü (karar 0018, "Sonuçları") kodlanır; ölçülen süreler bunu bugün gerektirmiyor ve karar bu cümledir.

### 9. Atama

- `POST /records/:type/assign`: `{ "requestId", "partyId", "ids" }`. Kayıtlar `for no key update` ile kilitlenir, işaret ve firmalar ayrı deyimde okunur, her biri `checkAssign` ile sorulur. Satır kodları: `not_found`, `forbidden`, `party_not_allowed`, `already_assigned`. Tek kayıtta kod HTTP cevabıdır. `version` istenmez ve artmaz: atama kaydın bir özelliği değildir.
- `unassign` aynı biçimdedir, `checkEndAssignment`; atanmamış kayıt `not_assigned`.
- Geçmiş satırının `item` değeri atama satırının kimliğidir (§5): biten ve yeniden verilen iş ayrı satırlardır, geri alma yalnız kendi satırına bakar.
- Biten işin yeniden verilmesi her zaman yeni satırdır. Kilit altında arandığı için aynı kaydı aynı firmaya atayan ikinci kişi `already_assigned` alır; yarışta gelen `23505` yeniden başlatır ve aynı cevaba varır.
- Silinmiş kayıt atanamaz.
- `GET .../assignments`: canlı satırlar `assignmentFilter` ile; `{ "party", "by", "at" }`. `assign-options`, yalnız `assign` izni olana (§7): türün `assignable` listesindeki taraflar ve `hasPeople` (o tarafın `assigned` kapsamlı rolü olan etkin üyesi var mı; motor derlenmiş rollerden bulur).
- **Öneri** (karar 0014 §7), kendiliğinden atama yok. Açma cevabı: yeni kayıt kendi türünden bir kayda bağlanıyorsa ve o kayıt atanmışsa `suggest: [{ "id", "party" }]`. Atama cevabı: atanan kayda bağlanan, atanabilir türden ve bu firmaya atanmamış kayıtların tür başına sayısı (`related: [{ "type", "field", "count" }]`). İkisi de kişiye görünen kayıtlardan ve yalnız `assign` yetkisi olana.

### 10. Paket sürümü: `piping` 1.1.0

**1.1.0 yalnız sıralı yeri taşır** (§2): `weld.welders` alanına `slots: true` yazılır, başka bir şey değişmez. `core` ve `welding` aynı kalır; `requires` yalnız ana sürüme baktığı için uyum bozulmaz.

**Sürüm sırası** (23 Aralık 2026):

| Sürüm | İçerik | Parça |
| --- | --- | --- |
| 1.1.0 | Sıralı yer | 5-0 |
| 1.2.0 | Yetkiler | 4-1b |
| 1.3.0 | Kaynakçı sıralarının ayrı sütunları (`welders[0]` ile `welders[3]`); 5-3a'dan sonra ekrana çıkar | 5-0b |
| 1.4.0 | NDT kuralları (karar 0023) | NK-1 |
| 1.5.0 | Weld log'da yeni satırın neyle başladığı (`new_row`, karar 0024); `welding` 1.3.0 ile aynı işte | 6-3a |
| 1.5.1 | Yapılmış işin tarihleri (`happened`, karar 0024); `core` 1.2.1 ve `welding` 1.3.1 ile aynı işte | 6-3c-2 |
| 1.5.2 | İzometriye ve spool'a `describe`; kalite mühendisine izometri ve spool açma yetkisi (karar 0024 §10, 129. karar) | 6-3d-2d |
| 1.6.0 | Yeni kaynakta Area ve Line izometriden gelir (`new_row` içinde `from`; 137. karar, karar 0024 §5.1) | 137 |
| 1.7.0 | Flanş ve tork (58. karar), muayene ayrıntısı, tamir (karar 0022) | 4-1c |
| 1.8.0 | Kaynakta Position yok, kaynağın kartı dört bölüm, RT category renkli etiket, kaynakta `describe` (160. karar, karar 0032); 1.7.0 ayrılmış olduğu için atlandı | 7a-P |
| 1.8.1 | Kaynağın kartının başlığında firma; izometrinin kartı (`isometric_detail`; karar 0032) | 7a-P2 |
| 1.9.0 | Excel yükleme: başlıklar, yüklenebilen NDT alanları, VT'de `replace_by`, kaynak mühendisinin açma ve yükleme yetkisi (karar 0034); `welding` 1.4.0 ile aynı işte | 8-2 |
| 1.9.1 | Weld log tablosunda VT date sütunu; alan ve yetki değişmez (karar 0034 §4c) | 8-1g |
| 1.10.0 | Line, isometric ve spool listeleri Excel'den yüklenir; alan ve yetki değişmez (karar 0034 §6) | 8-7a |
| 1.11.0 | VT tarihi, rapor no ve sonucu birlikte onaylanır; taşeronun girişi NDT başlıklarını tanır; yetki değişmez (karar 0034 §7) | 8-9b0 |

**58. karar (flanşlı ve dişli bağlantı) ve tork kaydı (69. karar) ayrı parçadadır:** 4-1c, `piping` 1.7.0. Yetki cevapları 4-1b'dedir (1.2.0). Düzelecek sayım yerlerinin listesi, tork alanları ve hangi adımın hangi tipe uygulandığı karar 0020 §9'dadır. 1.1.0'a konmadılar, çünkü 5-2'nin beklediği 5-0'ı uzatırlardı.

**Kurulu projeler eski sürümle kalır.** Kurulum kopyalamadır ve kurulu projeyi yeni sürüme yükselten yol yoktur (bekleme listesi). Bu şu demektir: 1.0.0 ile kurulmuş bugünkü deneme projelerinde aynı kaynakçı iki sıraya yazılamaz. Kaydı, daveti ve tarafı olmayan, rolleri hiç değişmemiş projede kurulum geri alınıp yeniden yapılabilir; ötekinde yeni proje açılır. Sıralı yer sonradan İş 6b ile de eklenemez, çünkü girilmiş bağların `position` değeri başka anlama gelirdi. Aynı şey 4-1b'de bir kez daha yaşanır: 1.1.0 ile açılan projede muayene firması bütün kayıtları görmeyi sürdürür (karar 0014, "Bilinen sınırlar"). **İlk gerçek proje bu yüzden 4-1b'den sonra açılır**; daha önce gerekirse önce yükseltme yolu tasarlanır.

## Kabul ölçütlerinin karşılığı
| `docs/05`, İş 5 | Nerede | Parça |
| --- | --- | --- |
| Bilinmeyen alan, yanlış tip reddedilir ve söylenir | §1 kodlar, §2 | 5-2, 5-4a |
| Bağ değeri katı okunur | §2 "Bağ" | 5-2 |
| Anahtarı değişen kaynağa bağlılar bağlı kalır; eski anahtar bulunur | §3 | 5-4b, arama 5-3b |
| 1.000 kayıtlık yama tek işlem, tek çağrıyla geri; değişmiş alan atlanır ve listelenir | §4, §6 | 5-4b, 5-5 |
| Aynı sürümden ikinci yazan reddedilir | §1 "Çakışma" | 5-4b |
| Silinen çöpte görünür, geri getirilir | §4, §7 | 5-4b |
| Adım alanlarına yazma reddedilir | §2; içe aktarma aynı yazıcıyı kullanır | 5-2 |
| Yazan yol proje kuralına uyar, kurulumla yarışı sınanır | §4, 1. adım; `scope.locked` sürümü | 5-4a |
| Bir kişinin tek kurulum isteği, fazlası beklemeden ret | Kurulum ve geri alma rotalarına `atOnce` 1. 0018 bekleyeni belleğe aldığı için havuz bugün de korunuyor; ölçüt sözüyle de karşılanır | 5-4a |
| Kilitli kayda gelen yazma bağlantı tutmaz | §4 "Bağlantı tutmadan bekleme"; HTTP üzerinden denendi | 5-4a |
| 1.000 kayıtlık yama ve geri alma süreyle ölçülür | §8 | 5-4b, 5-5 |
| Yer, anahtara göre de verilir (saniyeler süren yazma gelirse) | §8 son paragraf: gelmiyor, eşik yazılı | |
| Ters sırayla yazan iki toplu iş kilitlenmez | §4, 3 ile 5 ve 9 | 5-4a, 5-5 |
| (Önce) İşlem listesi yalnız görünen alanı sayar | §8 | **5-1b** |
| (Önce) `actorId` ham verilmez | §7, §8 | **5-1b** |
| İşlem listesi yeniden ölçülür; aşanın nedeni yazılır | §8, iki istisna | 5-1b |
| Atama ve bitirme | §9 | 5-6 |
| Silen işlem listede ve geri alınır | §8 | 5-1b (süzgeç), 5-5 |

Karar 0014'ün İş 5'e önerdiği ek ölçütler de bu parçalara girer: kişi adları (5-1a), "Firması yazılmamış" (5-3b süzgeç, 5-4a uyarı), bağdan geçen değer (5-3a, 5-3b), firma sütunlarının ayrışmaması ve kanarya (her parça kendi rotalarıyla), geri alma koşulları (5-5), taşeron, WPS sahibi, izometri ve NDT dosyası senaryoları (`access_example.json` tanımıyla; dosya adresi 5-7), atama önerileri (5-6), anahtarda taraf (5-2).

## Testler

- **Saf (5-2):** her tip için geçerli, sınırda, yanlış ve boş değer; NFC, kırpma, `\n`; 0,1 + 0,2 ve 15 basamak; 29 Şubat; pasif öğe; grup ve `only_for`; bağın her yanlış biçimi; anahtar: boş parça, kaçış, yinelenen baş, farklı izometrili spool, taraf, döngü; `qualitek_fold` iki dilde. Uydurma tanımla; hazır üç paketin her türü derlenir.
- **Okuma:** koşul dilinin her işleci, SQL ile bellek içi değerlendirici rastgele verilerde aynı sonucu verir; `null` kuralları; gizli alanla süzme, sıralama, sütun; bağdan geçen gizli değer; sayfaların birleşimi listenin kendisidir; çöp kutusu yetkisi; tanımı değişmiş alandaki bozuk değer listeyi düşürmez.
- **Yazma:** her yanlış satırın ötekileri durdurmaması; deyim sayısının 1 ve 1.000 kayıtta aynı olması; her işlemden sonra genel değişmezler: canlı bağın iki ucu canlı, `findPartyMismatches` boş, `key` yeniden hesaplananla aynı, `data` içinde `null` yok, değişen her değerin bir geçmiş satırı var.
- **Geçmişten geri kurma:** rastgele işlem dizilerinden sonra kaydın hali yalnız `record_change` okunarak yeniden kurulur ve satırla karşılaştırılır.
- **Sıralı yer:** aynı kişi üç sırada; ortadaki sıra boşken `alan[2]`; ilk sıra silinince `alan[0]` boş; görünmeyen sıra; sırasız alanda yineleme reddi; `slots` yanlış yazılınca iki doğrulayıcının aynı hatası.
- **Tekrar istek:** aynı `requestId` ile aynı anda gelen iki ve üç istek, ilk istek sürerken gelen ikincisi: tek işlem, ikisi de başarı.
- **Yazıcının parçaları:** iki veri tabanı işleminden tek işleme satır eklemek; başkasının, geri alınmış ya da `import` olmayan işleme eklenememesi.
- **Geri alma:** dört koşul ayrı ayrı, `delete` yetkisi olan ve olmayan kişiyle; her atlama kodu; yinele; iki kişinin aynı işlemi aynı anda geri alması; yetkisi kapatılmış kişi; numara yer değiştirmesinin geri alınması; rastgele dizide "yaz, geri al" kaydı eski haline getirir.
- **Yarış**, gerçek veri tabanında, iki bağlantıdan: aynı kayıt; ters sıralı iki yama; yama ile geri alma; aynı yeni numaralar ters sırayla; silinirken bağ kurma; izometri adı değişirken altına kaynak açma; iki kişinin aynı kaydı atamasını; işi geri alınmış firmanın bekleyen yazması; kurulumun geri alınması; üye çıkarma. Beklemeler süreyle değil `pg_locks` ve bildirimle görülür (karar 0018 kalıbı).
- **Havuz:** §4'teki deneme HTTP üzerinden.
- **Kanarya:** her rotanın başarı ve hata cevabı, işlem listesi ve geçmiş; ayrıca başka firmanın kişi kimliği hiçbir cevapta yoktur.
- **Hız:** §8 tablosu; plan testleri (listenin iki aşaması, işlem listesi) sürekli tümleştirmede.

**Bozma testleri** (her biri en az bir testi düşürmelidir):

1. Bilinmeyen alan sessizce atlanır; tip hatası yetkiden önce söylenir (gizli alan).
2. `through` nesne değilken geçer; bağın yanındaki fazla anahtar yok sayılır.
3. Görünmeyen hedefe bağ kurulur; "görünmüyor" ile "yok" ayrı cevap verir.
4. `replace` görünmeyen bağı bitirir ya da `max` görünmeyeni saymaz.
5. Boş değer `null` olarak saklanır; `false` boş sayılır.
6. Varsayılan, `null` gönderilen alana yazılır; `by_engine` işaretlenmez.
7. Sayaç kayıttan önce kilitlenir; geri alınan numara yeniden verilir.
8. Zincir bir düzeyde durur; bağımlının sürümü artar; eski anahtar yalnız asıl kayda yazılır.
9. Yer değiştirmede geçici anahtar kullanılmaz; ön arama kümenin kendisini sayar.
10. `key_taken` görünmeyen kaydın kimliğini verir.
11. Kilit iki ayrı sorguyla (önce yazılan, sonra hedef) alınır; hedef kilitlenmez; hedef `for share` alır (yoğun yazmada düzenleme geçmez); anahtarı değişen kayıt `for no key update` alır.
12. İşaret ya da `recordParties` kilitleyen deyimde okunur.
13. Kilitten sonra küme yeniden sorulmaz.
14. `nowait` kaldırılır; bekleme yeri iş bitene kadar tutulur; yeniden başlatma sınırsızdır.
15. `operation` satırı kilitlerden önce yazılır.
16. Sürüm denetimi kilitten önce yapılır.
17. Toplu yazmada bir satırın hatası ötekileri durdurur; reddedilen satır geçmişe girer.
18. Silmede bağlı kayıt denetimi atlanır; silinenin bağları canlı kalır; geri getirme başka işlemde bitmiş bağı da diriltir.
19. `@created` yazılmaz; `item` ya da `link_id` boş kalır.
20. Geri almada her koşul (1, 2, 3, 4) tek tek kaldırılır; değişmiş alanın üstüne yazılır; yetki yalnız ilk satırda sorulur; motorun yazdığı alan için yetki istenir.
21. Geri alma eski değeri denetlemeden yazar; bir işlem iki kez geri alınır.
22. İşlem listesinde alan süzgeci kaldırılır; hedefi görünmeyen ek alan sayılır; atama satırı rakibe görünür; silen işlem `delete` yetkisi olmayana görünür.
23. Alan süzgeci düz `and` ile ya da dıştaki `offset 0` ile yazılır: birinci aşama, ikinci aşama ve sayım ayrı ayrı (plan testi).
24. `actor` kimliği dar kişiye gider; ad işlevi başka projenin kişisini verir; e-posta döner.
25. Geçmiş süzgeci SQL'den sonra uygulanır (sayfa kısalır); görünmeyen hedefin anahtarı çıkar.
26. Çöp kutusu `read` ile açılır.
27. Liste tek aşamada okunur; sıranın sonuna `id` eklenmez.
28. Güvenli çevirme kaldırılır.
29. `requestId` başka kişininkiyle eşleşir; tekrar istek yeniden yazar.
30. Atama `version` artırır; bitirmenin geri alınması eski satırı diriltir.
31. Toplu yazma satır başına sorgu atar (deyim sayısı).
32. Doğrulama, kilit altında okunan sürüm yerine önbellekteki eski sürümle yapılır.
33. Yeni kayıtlar silme ve güncellemeden önce eklenir; asıl anahtarlar sırasız yazılır.
34. İstek kilidi kaldırılır; `record_pkey` hatası yeniden denenir.
35. `alan[i]` kalanların i. öğesini verir; `slots` olmayan alanda yineleme kabul edilir; boş sıra kapanır.
36. Sonradan silinmiş kayıt bütün geri almayı 403 yapar; eski silmenin geri alınması bağları diriltir; geri getirmenin geri alınması başkasının girdiğini çöpe atar; atamanın geri alınması başka atama satırını bitirir.
37. `jit` açık kalır (ayar her kayıt kapsamında sınanır); 11. bağ koşulu kabul edilir.
38. İzdüşüm kişi alanını çevirmeden verir; `actor_party_id` bugünkü üyelikten hesaplanır.
39. `assign-options` atama yetkisi sormaz; süzgeç pasif seçim öğesini reddeder; `in` içindeki `null` yok sayılır.
40. İşlem listesi, hedefi görünmeyen bağı sayar.
41. 1\. koşuldan `c.operation_id <> $op`, 2\. koşuldan `$ending` kaldırılır; atlananlar yalnız bir kez hesaplanır (dönen spool'un bağı kaybolur).
42. Çıkarılan bağ, aynı hedef yeniden eklenmişken dirilir; diriltilen bağın satırı `by_engine = false` yazılır (yinele 403 alır).
43. Geçmiş `seq` yerine `id` ile sıralanır (saati geri alınmış satırlarla).
44. `resumeOperation` kişinin tarafını ya da tanım sürümünü sormaz.
45. Liste ya da sayı `coversAny` kullanır; `coversAny` yol üstündeki silinmiş kaydı da sayar.
46. Ad işlevi `NameablePerson` olmadan çağrılır; geçmişin eski değeri çevrilmeden döner; `created_by` süzgeci o günkü firmaya bakmaz.
47. Numara araması 5.000'de kesilip "bulunamadı" der.

## Parçalar ve sıra

Yetki ve veri bütünlüğü işidir: her parça ayrı dalda biter, sıkı denetlenir.

| Parça | İçerik | Beklediği | Göç |
| --- | --- | --- | --- |
| **5-0 Sıralı yer ve paket** | `slots` şemada, `docs/03`'te, iki doğrulayıcıda ve bozma testlerinde birlikte (kural 2); `piping` 1.1.0 (§10), yalnız `slots`; kilit dosyası ve paket sürümünü yazan testler | | |
| **5-0b Yer numaralı sütun** | `alan[i]` görünümde, sıralamada, şablon tablosunda ve kırılımda; `slot_labels`; iki doğrulayıcı, bozma testleri ve `docs/03` birlikte; `piping` 1.3.0: weld log'da dört kaynakçı sütunu, "Kök" ve "Kapak" altında ikişer. **Ölçüt: 5-3a (`position = i`) bitmeden bu sütunlar ekranda gösterilmez** | 5-0, 4-1b (paket) | |
| **5-1a Geçmişin biçimi** | Göç (§5), `path` okuyan ve yazan tek yardımcı, `qualitek_fold`, `app_lock_records`, kişi adları işlevi, `app_party_update`, veri tabanı testleri, `seed.ts` ve `bench/access` uyarlaması | (5-0 ile aynı anda) | Var |
| **5-1b İşlem listesinin süzgeci** | `changeFilter`, silinen kayıt, `actor`, ölçüm (§8). Rota değil, motor. "İlk kayıt rotasından önce" ölçütleri burada kapanır | 5-1a | |
| **5-2 Kayıt modeli** (kodlandı, 23 Aralık 2026) | `compileRecords`, alan denetimi, bağ, sıra ve tablo değerleri, anahtar, bellek içi koşul, süzgeç değeri; `CompiledField.holds`; saf (`libs/engine/src/records/model/`). Kodlanırken kesinleşenler §2'nin sonunda | 5-0 (şema) | |
| **5-3a Tekil okuma** | **5-3b ile 5-4a'nın ortak temeli:** kapsamda `jit`, `markedRows`, bağ hedefleri, kişi ve taraf çevirisi, `alan[i]`, kısa ad; tek işlev `readRecords(kimlikler)` ve rota 3; kanarya | 5-1b, 5-2 | |
| **5-3b Liste** (5-3b-1: rota 1 ve 2 kodlandı, 23 Aralık 2026; 5-3b-2: rota 4 ve 5; rota 4'ün süzgeç yarısı 6-1c-2, `for: "write"` 6-3a ile geldi, `resolve` ve rota 5 24 Aralık 2026'da kodlandı) | Rota 1, 2, 4, 5; koşulun SQL'i, `binFilter`. **6-1a denetiminden ölçüt:** `not_sortable` ve `not_filterable` cevabı, tablo tanımının kullandığı aynı listeden çıkar (`UNSORTED`, `UNFILTERED`; `@qualitek/engine`), ikinci liste yazılmaz; test, `viewDefinition` cevabında `sort` ya da `filter` taşıyan her sütunu rotaya sorar, hiçbiri 400 almaz | 5-3a | |
| **5-4a Açma** | Yazıcının üç parçası (§4), kilit, bekleyici, tekrar istek, sayaç, geçmiş; rota 6 ve 7 (yalnız `create`); örnek veri betiği. Cevabı ve hedefin görünürlüğü `readRecords` iledir. **5-1a denetiminden test ölçütleri:** tarafı olan kişinin yazdığı işlemde `actor_party_id`, her kayıt işleminde `definition_version_id` kilit altında okunan sürümdür (boş kalmasını ve yanlış `record_type`'ı veri tabanı durdurur); `record_type` istekten değil kilitli kayıttan alınır. **5-2 denetiminden:** `holds` tek işlev değil, soru türü başına bir işlev taşıyan nesne olur (unutulan tür derlenmez); `owner` elle verilmez, `checkCreate` ya da `checkUpdate` sonucunun kendisi parametredir (ret almış sonuçla sürdürülemez); `OpenWrite.questions` içindeki `missing` kapalı alan adını taşıyabilir: cevaba, hata ayrıntısına ve iletiye konmaz | 5-3a (5-3b ile aynı anda) | |
| **5-4b Değiştirme ve silme** (kodlandı, 24 Aralık 2026) | Rota 7'nin kalanı, 8 ile 10; yazma sırasının tamamı, anahtar zinciri, `can` | 5-3b, 5-4a | |
| **5-5 Geri alma ve geçmiş** (kodlandı, 24 Aralık 2026) | Rota 11 ile 13. **Geçmişin ölçütü:** karışık NDT raporuna rakibin kaynağı ve sonucu eklenince taşeron raporun geçmişinde o değişikliği, zamanını ve kişisini görmez; rastgele dünyalarda bir kaydın geçmişinde satırı çıkan işlemler, listede o kayıtla sayılanlarla aynıdır (silinmiş hedef dışında, §8). **5-1a denetiminden test ölçütü:** bir işlem bir alanı `a → b → a` yazmışsa geri alma o alanı atlar; "aynı → aynı" satırı veri tabanı reddeder ve istek 500 alırdı. **5-1b'den süre ölçütü:** işlem listesi ve bütün `bench/access` sakin makinede tam ölçülür; tek izinde 750, iki izinde 1.200 ms'yi aşan kalırsa önce sorgu, sonra karar ele alınır (yüklü makinede eski koda oran: büyük NDT firması 1,26, atama 30.000 1,18, bütün kayıtları gören 1,16, iki izin 1,33; taşeron 0,98) | 5-4b | |
| **5-6 Atama** | Rota 14 ile 16, öneriler | 5-4b; geri alması 5-5 | |
| **5-7 Dosya** | Kendi karar kaydıyla: `file` tablosu, depo, yükleme, indirme, sınırlar. İş 7'nin formundan önce | 5-4b | Var |

Hangi parça hangi bulguyu kapatır (Y: yazma denetimi, O: okuma denetimi; dar yeniden bakışta B: geri alma, R: yükleme, K: okuma):

| Parça | Bulgular |
| --- | --- |
| 5-0 | Y-Y1 (şema, paket, `docs/03`) |
| 5-1a | Y-O7, Y-D2, O-O2 (sütun); kilit işlevinin gücü (Y-O2); katlama (Y-D7) |
| 5-1b | O-Y1, O-O6, O-O2 (kullanımı), O-D1 |
| 5-2 | Y-Y1 (değer), Y-D7, O-O1, O-O7 (süzgeç değeri), O-D2 |
| 5-3a | O-Y2, O-O1 (çeviri), Y-Y1 (`alan[i]`), O-D3, K1, K5, K7 |
| 5-3b | O-O3, O-O5, O-O7, O-D4, O-D5, O-D8, bağ koşulu sınırı (O-Y2), K3, K4 |
| 5-4a | Y-O1, Y-O2, Y-O6, Y-D1, Y-D3, Y-D5, Y-D6, R1 |
| 5-4b | Y-Y2, Y-O2, Y-O3, Y-O5 (geri getirme), `by_engine` |
| 5-5 | Y-O4, Y-O5, Y-O7, Y-D4, O-D7, B1 ile B4, K2, `coversAny` |
| 5-6 | O-O4, Y-O7, K6 |

**Sıra:** 5-0 ile 5-1a aynı anda; sonra 5-1b ile 5-2 aynı anda; 5-3a; 5-3b ile 5-4a aynı anda; 5-4b; 5-5; 5-6; 5-7.

**Görünen sonuç öne alınır.** İş 6'nın salt okunur ilk hali (**6a**): Weld log tablosu, dondurulmuş anahtar sütunları, sıralama, süzgeç, kaydırma. İki ucu vardır:

- **En erken başlangıç: 5-2'den sonra.** `viewDefinition` saftır ve o zaman yazılabilir; tablo bileşeni 5-3a'nın satır biçimiyle, sahte cevapla kurulur. `viewDefinition` grup sütunlarını (`group:sides`, `{ group, summary }`) görünüm yollarına açar ve seçim etiketlerini taşır; ikisi de 6a'nın kapsamıdır.
- **En erken görünen sonuç: 5-3b ile 5-4a bitince.** Tabloda satır olması için açma gerekir. Örnek veri betiği (`scripts/demo-records.ts`) geliştirme veri tabanındaki seçilen projeye uydurma izometri, spool ve kaynakları 5-4a'nın yazıcısıyla ekler; doğrudan SQL yazmaz, üretimde çalışmaz. Proje `piping` 1.1.0 ile yeni açılmış olmalıdır.

Tablonun yeri proje kabuğudur (2-4). Hücre düzenleme (İş 6'nın kalanı) 5-4b ve 5-5'i bekler; yeni açılan satırın listede kaçıncı olduğunu söyleyen yol da orada eklenir.

**Güncellenecek dokümanlar:** `docs/03` (5-0: `slots` ve toplamanın kaydı bir kez sayması; anahtar, boş değer, `key_history`), `docs/04` (yeni sütunlar, `path` tablosu, "boşluk bırakmaz", "kullanıcıya sorulur"), `docs/05` (5-0 ve 5-7 satırları; İş 6'ya okuma sırası; İş 8'e eski otomatik numaralar; yarım kalan yüklemenin ölçütleri yazıldı), karar 0014 §10 (`hiddenSlots`: sıralı bağda görünmeyenlerin yeri ve sayısı söylenir, "yalnız `hasHidden`" kuralının bilinçli istisnası; yoksa dolu sıra boş görünür ve üstüne yazılırdı), karar 0011 §4 ve 0018 (yeniden çalışan işlev, bekleme yerinin satır kilitlerine kadar tutulması, istek kilidi), 0014 §9 (kişi adı işlevi), §11 "Kayıt satırları" 1 (yeni kilit güçleri), "Bilinen sınırlar" (`parent`, silme işlemi, değeri bağ olan toplam), `db/migrations/README.md`, `docs/sozluk.md`, `docs/bekleme-listesi.md` (`pattern` sınırı, doğal sıra), `CLAUDE.md`.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Açmada bütün değerleri tek geçmiş satırına yazmak | 1.000 kayıtta geçmiş 945 yerine 32 ms sürüyor ve satır sayısı yaklaşık kırkta bire iniyor; ama kural 5 alan başına satır ister ve gizli alan süzgeci ikinci bir biçim öğrenirdi. 100.000 satırlık ilk yüklemede (yaklaşık 4,7 milyon satır, 1,2 GB, bir buçuk dakika) İş 8 bunu ölçümle yeniden sorar; kural değişikliği proje sahibinin onayını ister |
| İşlem kimliğini istemciden almak | İşlem listesinin sırası bozulurdu |
| İmleçle sayfalama | Kaydırma çubuğuyla ortaya atlanamaz; `offset` ölçüldü ve yetiyor |
| Reddedilen hücreyi atıp satırın kalanını yazmak | Yetki kaydın son haline bağlı; kısmi satır denetlenmemiş bir hal üretir. Ekran zaten önceden ayıklar |
| Bağın hedefini `for share` ile kilitlemek (taslak) | Paylaşımlı satır kilidi sıra tanımaz; yoğun yazmada hedef düzenlenemiyor (§4) |
| Ek alansız her çoklu bağda yinelemeye izin vermek | NDT talebinde aynı kaynağın iki kez durması yakalanmazdı; sıra da yine kayardı |
| Geçici kilit yerine `requestId` değerini satır kilitlerinden sonra yeniden sormak | 300 çift açmanın 52'si yine yanlış ret aldı |
| Kilidi `lock_timeout` ile veri tabanında beklemek | 30 yazmada başka firmanın 60 okumasından 17'si düştü |
| Bütün kümeyi tek güçle kilitlemek | Aynı izometriye kaynak açan iki kişi birbirini beklerdi |
| Bağımlının sürümünü artırmak | İzometri adı değişince yüzlerce kaynakta açık düzenleme çakışırdı |
| Anahtarda etiket ve firma adı | Etiket ya da ad değişince bütün anahtarlar değişirdi |
| Geri almada "arada değişti mi" sorusunu sürümle ya da zamanla sormak | Başka alanın düzenlenmesi bütün satırı atlatırdı |
| Tablo alanını `data` içinde tutmak | `record_row` tablosu ve `docs/04` bunu ayırmış; Faz 2'nin toplamları satır ister |
| Silinen kaydın bağlarını canlı bırakmak | Her sorgu iki ucu da sormak zorunda kalırdı; unutulan biri yanlış sayar |

## Bilinen sınırlar

- Dosya yüklenemez (5-7'ye kadar).
- Anahtar ve metin sıralaması harf harftir: `W10`, `W2`'den önce gelir. Sayıya bakan sıra denendi, ilk sayfayı 2 yerine 144 ms yapıyor ve sonradan eklenebilir; bekleme listesine yazılır.
- Sayfalar arasında kayıt eklenir ya da silinirse bir satır yinelenebilir ya da atlanabilir.
- Bir kaydın geçmişi yalnız kendi alanlarını gösterir: kaynağın geçmişinde "NDT raporuna eklendi" yazmaz, raporunkinde yazar.
- Dar kişi, `delete` yetkisi yoksa kendi geri aldığı açmayı "yinele" ile geri getiremez.
- Kişi firma değiştirirse, `user` tipindeki alanlardaki adı yeni firmasıyla sayılır (§7); yaptığı işlerin firması ise o günkü firmadır.
- Yoğun yükleme sürerken izometrinin adını değiştirmek 503 alabilir: ad değişimi, altına bağ kuranların hepsini bekler. İş 8 parçalar arasında boşluk bırakır.
- `id_taken`, tahmin edilen bir kimliğin var olduğunu söyler; `version`, kişiye gizli bir alan değişince de artar. İkisi de değeri söylemez.
- Çöp kutusunda bağ sütunları boştur.
- İki izinli kişinin işlem listesi sınırını aşar (§8).
- Tekrar gelen isteğin cevabı atlanan satırların nedenini taşımaz.
- **Çok kaydı değiştiren işlemin türü** kişi içinden yalnız bir kaydı görse de `bulk_edit` kalır: görmediği başka kayıtlar da değişmiş olduğunu anlar; hangileri, kaç tane ve kimin olduğu söylenmez.
- **`canRevert: false`**, işlemde kişiye kapalı bir alan ya da tür değiştiğini geri almayı denemeden de belli eder; denemenin 403 cevabı da aynısını söyler. `canRevert: true` yalnız rolün o türde bunu yapabildiğini söyler, tek tek kayıtlara bakmaz: rolü daralan ya da firma değiştiren kişi eski açmasında `true` görüp 403 alabilir.
- Kaydın firması yazma sırasında kişiden çıkarsa yazma geçer, kişi kaydı artık görmez.
- Seçim ve taraf parçalı anahtarda arama, etiketi ya da firma adını bulmaz.
- **Numara aramasının süresi, çok sayıda gizli eşleşmeyi sezdirebilir.** Hiç kaydı olmayan taşeronda hiç olmayan metin 186 ms, 24 gizli kayda uyan 210, 20.000 gizli kayda uyan 366, 120.000'e uyan 563 ms sürdü (denetimin ölçümü). "Bu metin binlerce gizli numarada geçiyor" anlaşılabilir; dar bir koşulda numara sırasında sınırın üstüne düşen tek bir gizli kaydın eklendiği ya da silindiği de sezilebilir (aşağıda). Hangi kayıtlar ve kimin olduğu söylenmez.
- **Sırayla okuma, sınırdaki tek bir gizli kaydı süreden belli edebilir (kabul edildi).** Arama önce her türün numara sırasındaki ilk 1.000 kaydını okur; bu 1.000 içinde görünmeyenler de sayılır. Sayfa bunlardan dolarsa hızlı, dolmazsa yavaş yol çalışır. Ölçüm (100.000 kaynak, `limit` 20; kişinin 21 kaynağı ve numarası onlardan önce gelen 980 gizli kaynak): gizli kayıtlardan biri yokken 203 ms, varken 328 ms (ortanca, 12 ölçüm). Sezilen şey "benim numaralarımdan önce bu türde kaç kayıt var" sayısının sınırı geçmesidir. Koşulu: kişinin aynı metni taşıyan en az 21 (sayfa boyu + 1) görünür kaydı olmalı ve öndeki kayıt sayısı tam 1.000 sınırında durmalı; kayıt açabilen kişi kendi kayıtlarıyla sınırı kaydırabilir. Neden kabul edildi: cevap, sıra ve `hasMore` değişmez; koşulu dışarıdan kurmak zordur; kapatmak (sırayla okumayı bırakmak) aramayı yeniden yavaşlatır.
- **Numara araması az gören kişide yavaş kalır:** görünen ilk sayfa her türün ilk 1.000 kaydı içinde dolmuyorsa bütün eşleşenler toplanır ("5-3b-2'nin notları").
- Çöp kutusu süresizdir (`trash_days` uygulanmaz).
- **Ayara bağlı varsayılan (kapandı, karar 0031, 6b-4):** doğrulayıcı `"default": "settings.<ad>"` yazımını artık reddeder (`default_is_setting`); eskiden geçer ve tür `type_not_ready` olurdu. `today` yazılmış ya da türüne uymayan varsayılan (sayı alanında metin gibi) doğrulayıcıdan yine geçer ve o türü yazılamaz yapar.
- **Saat dilimi adını veri tabanı da Node da bilmelidir.** Bugünkü sürümlerde PostgreSQL'in tanıyıp Node'un tanımadığı üç ad vardır (`localtime`, `posixrules`, `Factory`); proje açma artık Node'un tanımadığı adı reddeder. Yine de böyle bir projede (dilim sonradan doğrudan değiştirilmişse ya da Node'un listesi değişmişse) kayıt **okunur**: okuma güne bakmaz. Güne bakan istek (gün süzgeci, tarih denetimi) `clockAt` hatasını yakalayıp 409 `time_zone_unknown` döndürür ve günlüğe yazar; sessizce başka bir dilim kullanmak yanlış gün yazardı. Bunu ilk kullanan parçalar (5-3b, 5-4a) kodlar.
- **Kişi alanı metne çevrilirse** (İş 6b) eski kişi kimlikleri metin olarak görünürdü: saklanan değerin kimlik olduğu artık bilinmez. 6b bu tip değişikliğini engeller ya da değerleri temizler.
- Projede hiç bulunmamış kişinin ya da projede olmayan tarafın kimliği bir alanda duruyorsa (bozuk veri) geniş kişide hücre boştur, ama süzgeç onu dolu sayar: `is_not: null` satırı bulur.
- `requestId` aynı, kaydı ve işi de aynı (ikisi de değiştirme gibi) ama değerleri farklı ikinci istek ilkinin cevabını alır: işlem, isteğin değerlerini saklamaz. Başka iş, başka kayıt ya da başka tür ayırt edilir (5-4b'nin notları; tür 5-4c).
- **Bağın görünmeyen hedefi.** İstek, kişinin görmediği bir kaydın kimliğini bağ olarak yazarsa ve o kayıt tam o anda siliniyor ya da adı değişiyorsa istek onu bekler, 503 alabilir; olmayan kimlik ise hemen `link_not_found` alır. Kimliği bilen biri kaydın durduğunu böyle anlayabilir. İsteğin kendi yazdığı kayıtlarda bu fark yoktur.
- **Aynı numarayı isteyen iki satırın sırası.** Önceki satır, kendisi de aynı istekte başkasına yol veren bir kayda bağlı olduğu için düşerse sonraki yine de `key_taken` alabilir; yeniden gönderince yazılır. Aynısı iki durumda daha olur: başka yere taşınan kayda bağlanan kayıt `link_mismatch` alır, sonra taşıma da reddedilir; yeni adını alamayan kaydın altına açılan kayıt, o yeni adla hesaplandığı için `key_taken` alır.
- **Otomatik numara elle yazılmış bir numaraya denk gelirse** (alan sonradan otomatik numaraya çevrilmişse) o türde yeni kayıt açılamaz: numara verilmediği için sayaç ilerlemez, her deneme `key_taken` alır. 1.000 satırlık böyle bir istek 1,4 saniye çalışır, sunucuyu durdurmaz. Excel'den gelen numarada sayaç öne alınır (karar 0034 §3, 8-7e); alan tipini değiştiren 6b de aynısına bakar.
- Kişi başına istek sınırı süreç başınadır (karar 0018 ile aynı).

## 5-4a'nın notları (23 Aralık 2026)

Kod: `libs/engine/src/records/write/`; yeniden başlatma `db/src/project-turn.ts` (karar 0018 §2); rotalar 6 ve 7 `apps/api/src/records/write-*.ts`, sonuçların HTTP karşılığı tek tabloda (`write-outcomes.ts`). Örnek veri: `pnpm demo:records <proje kodu> --yes`.

- **Kimin adına.** Yazan her gövde `person` taşır: isteği gönderen ekranın bildiği kişi. Oturumdaki kişi değilse hiçbir şey yazılmaz: 409 `person_changed`. Tekrar istek aranmadan **önce** sorulur. Değer yetki vermez, günlüğe ve iletiye yazılmaz (karar 0024 §4).
- **Bağlar birbiriyle uyuşur.** Tekli bir bağın hedefinin anahtarı bir bağla başlıyorsa ve kaydın aynı türe giden başka bir tekli bağı varsa ikisi aynı kaydı göstermelidir: ISO-2'nin spool'u ISO-1'in kaynağına yazılamaz (`link_mismatch`, iki alanın yoluyla). İkisinden biri boşsa sorulmaz. Kilit altında, aynı istekte açılan kayıtlar için de sorulur. Değiştirme, bağımlılar, geri getirme ve geri alma 5-4b ile 5-5'tedir (karar 0024 §7).
- **Düşen kayıt, kendisine bağlananı da düşürür** (`link_not_found`) ve numarasını sonrakine bırakır; kimse düşmeyene kadar yinelenir. Bu yüzden otomatik numarada boşluk kalmaz.
- **Anahtar çakışması** `key_taken` ile anahtarın alanlarını, kayıt kişiye görünüyorsa onun kimliğini verir. Aynı istekteki çakışmada önce yazılan kalır; önce yazılan başka nedenle düşüyorsa numara sonrakine kalır.
- **Sayacın ilk satırı** hazırlıkta eklenir: yoksa ilk iki yazan aynı numarayı alırdı. Hazırlığın yazdığı tek şeydir. Otomatik numaralı türde aynı anda tek kişi kayıt açar, ötekiler sırasını bekler.
- **Sıra.** Yeni kayıtlar tür ve katlanmış anahtar sırasıyla eklenir: aynı numaraları ters sırayla yazan dört istekten biri yazar, ötekiler `key_taken` alır.
- **Anahtar değişimi kilidi kendiliğinden almaz.** `key_match` dizini kısmi olduğu için yalın `update` yalnız `for no key update` alır ve bağ kuranı durdurmaz: anahtarı değiştiren 5-4b yolu satırı önce `for update` ile kilitlemek zorundadır.
- **Aynı istek kimliğiyle başka kayıt** ya da aynı kayda başka iş (değiştirmeden sonra silme gibi) ya da aynı kayıt için başka tür tekli yolda 409 `request_taken` alır; toplu yol onu `notWritten` ile söyler. Ne yapıldığı işlemin geçmiş satırlarından okunur.
- **Cevap.** Tekli açma `record` ile okuma işlevinin cevabını verir; istek `columns` taşırsa yalnız o sütunları (kapalı ya da olmayan sütun yazmayı reddettirmez, cevapta yoktur). Toplu tekrarın cevabı yazılan kayıtların bugünkü halini `records`, ötekileri `notWritten` ile taşır. `key_taken` ayrıntısındaki `record`, numarayı taşıyan kayıttır (`id`, `key`); kişi görmüyorsa yoktur.
- **Kapalı alan yüzünden yazılamayan kayıt** cevapta yalnız `closed_to_you` alır. Alanın yolu günlüğe yazılır (değer yok); `OpenWrite.questions[].missing` cevaba, hataya ve iletiye girmez.
- Toplu isteğin rota türü `records`'tur, hakkı işleyici sorar.
- **Kurulum:** bir kişinin aynı anda tek kurulum ya da geri alma isteği yürür, ikincisi beklemeden 503 alır.
- **Örnek veri betiği** yalnız bu bilgisayardaki veri tabanında ve kaynağı olmayan projede çalışır. Önce firma hesabının ve projenin adını gösterir; ancak `--yes` ile yazar. Yarıda kalan çalıştırma tamamlanamaz (kayıtlar silinmez), betik bunu söyler ve yeni proje ister. Kayıtları yazıcıyla açar; doğrudan SQL ile yalnız projeyi ve kişiyi bulur ve o kişi adına bir saatlik oturum açıp iş bitince kapatır. Projenin paket sürümünde olmayan ya da kişinin yazamadığı alanı atlar.
- **Sınır.** Toplu istekte 20.000 değer, 1.000 satırda satır başına 20 değer demektir (bağın kimliği ve sırası ayrı ayrı sayılır). Ekran daha geniş yapıştırmayı bölmez: kaç satır sığdığını söyler (karar 0027 §9).

## 5-4b'nin notları (24 Aralık 2026)

Kod: `libs/engine/src/records/write/`. `look.ts` kilitleri alır ve altlarında okur (`reach.ts` neyin kilitleneceğini, `chain.ts` neyin asılı olduğunu söyler), `open-rows.ts` ile `settle-rows.ts` kaydı tek başına, `rules.ts` kayıtları birbirine göre, `rekey.ts` numaraları denetler (`key-book.ts` anahtarları, `claims.ts` kimin hangi numarayı istediğini, `hanging.ts` kimin asılı olduğunu tutar); `change-records.ts` ve `change-parts.ts` yazar, `history.ts` geçmişi kurar. Satırın hakları `access/row-rights.ts`, yazmanın okuduğu satır `access/write-rows.ts` içindedir. Rotalar 7 ile 10 `apps/api/src/records/write-routes.ts`.

- **Çöpteki kaydı kim öğrenir.** `record_deleted` yalnız kaydı çöp kutusunda görebilen kişiye söylenir; başkası `not_found` alır. Yoksa silme yetkisi olmayan kişi kaydın silindiğini öğrenirdi.
- **Sürüm** silmede ve geri getirmede de bir artar: silinmeden önceki hali açık duran ekran, geri gelen kaydın üstüne yazamaz.
- **Hakların sırası.** Toplu istek, içindeki her işin hakkını ister; biri yoksa bütünü 403 alır (açmadaki gibi), adresteki ya da bir öğenin andığı tür okunmuyorsa 404 (§1, "Yazma istekleri"). Kayıt başına ret satırdadır.
- **Bağlı kayıt.** `record_linked` ayrıntısı (`records`, `hasHidden`) yalnız tekli silmededir. Bağlayan kayıt görünse de bağın alanı kişiye kapalıysa yalnız `hasHidden` olur. Bağ aynı istekte kaldırılıyor olsa bile bağlı kayıt silinmez; yalnız bağlayanın kendisi de siliniyorsa silinir.
- **Zincir.** Numarası değişen kayda asılı olanlar kilitten önce ve sonra aranır; arada yenisi geldiyse işlem baştan başlar. Asılı kaydın numarası dolu ya da çok uzunsa reddedilen, adı değişendir; asılı kayıttan söz edilmez. Aynı istekte reddedilen bir satır da asılı olabilir: numarası yine de izler.
- **Bağ uyuşması** yalnız istekte değişen bağda sorulur. Başka kayda taşınan kaydın (spool) altında eski yerde kalan varsa taşınan reddedilir. Bunun için onu gösteren kayıtlar da kilitlenir (`for no key update`): yoksa aynı anda bağını değiştiren biri ikisini ayrı izometride bırakırdı.
- **Geri getirme.** Kaydı en son silen işlemin motorca bitirdiği bağlar döner. Hedefi silinmiş bağ anahtardaysa ya da zorunlu alanda geride bağ kalmıyorsa `target_deleted`; değilse `notRestored: [{ id, path }]` yalnız alanı söyler, kaydı söylemez.
- **`party_missing`** değişiklikte yalnız istek firmayı boşaltınca söylenir; öteden beri boş olan her değişiklikte yinelenmez.
- **Yanılan sorgu planı.** Yeni bir projeye büyük bir yükleme yapıldıktan sonra, veri tabanı istatistiğini yenileyene kadar (olağan ayarla bir dakika, çok kayıtlı bir veri tabanında çok daha uzun) proje "küçük" sanılır ve tek tek aranan her satır için projenin bütünü okunur: 1.000 kaydın adını değiştirmek 16 saniye sürdü. Bu yüzden yazıcının okumaları birleştirme (`join`) yapmaz: her deyim tek tabloyu kimlik listesiyle okur, eşleştirme bellektedir. Testi okunan satırı sayar (`records-write-plans.db.test.ts`). Aynı sorun iki veri tabanı işlevinde sürüyordu (asıl `app_lock_records`, daha az geçmişin tetikleyicisi); göç `0030` ile kapandı ("5-5'in notları").
- **Numaraların kayması.** Bir sütunda numaralar birer kayarken sonuncusu doluysa hepsi sırayla düşer. Bir kayıt düşünce yalnız ona asılı olanlar ve onun numarasını isteyenler yeniden hesaplanır, istek baştan hesaplanmaz.
- **Tek istek sunucuyu durduramaz.** Satırların sırayla birbirini düşürdüğü istekte (500 açma, 500 değiştirme) her turda her şey yeniden hesaplandığı için sunucu 1 ile 2 saniye, 9.500 bağımlıyla 14 ile 29 saniye hiçbir isteğe cevap vermiyordu. Şimdi en uzun duruş 21 ve 51 ms. Uzun süren hesap 20 ms'de bir ötekilere yol verir (`breath.ts`). `keys-cost.test.ts` süreyi değil okunan kayıt sayısını sınar; `keys-random.test.ts` sonucu eski hesapla (`keys-from-scratch.ts`) 4.000 rastgele istekte karşılaştırır.
- **Görünmeyen kayıt kilitlenmez.** İstekteki kayıtların görünüp görünmediği kilitten önce de sorulur (yazma başına, tür başına bir deyim): kişi görmediği kaydı kilitleyemez, başkasının kilidini beklemez ve `not_found` cevabını olmayan kayıttaki gibi hemen alır. Kilit altındaki soru yerinde durur.
- **Çok büyük satır** toplama 20.000 değer sayılır: tek başına kendi hatasını alır, yanında başka satır varsa istek `too_large` olur.
- **Ölçüldü** (geliştirme bilgisayarı, uydurma türler, motor): 1.000 kayda üçer alan 0,2 saniye; 1.000 kaydın numarasının kayması 0,3; 5.000 bağımlının numarası 0,43; 1.000 silme 0,2, geri getirme 0,3. Tek hücre, HTTP, 10.000 kaynaklı projede üç rolle: ortanca 19 ile 24 ms.
- **Spool kaynaklarıyla birlikte taşınır** (5-4c): toplu istekte öğe kendi türünü söyleyebilir (§1, "Yazma istekleri"). Her türün izni yetki katmanından ayrı alınır; izni alınmamış türden satır yazıcıya gitmez.

## 5-5'in notları (24 Aralık 2026)

- **Geri alma** `libs/engine/src/records/undo/` içindedir ve olağan yazıcıyla yazar (`withKeys`, `writeRows`; atama satırını `write/assign-records.ts` yazar, 5-6 da onu kullanır). Tasarımdan ayrılan tek yer: çöpteki kaydı, onu çöpte göremeyen kişi atlananlar arasında `record_deleted` değil `not_found` olarak ve numarasız görür (5-4b'nin kuralı). Tanımda kalmayan alanın (`field_gone`) adı söylenmez; yalnız motorun yazdığı gizli alan listeye hiç girmez. 10.000'den çok kayıt yazan işlem `not_revertible` alır; açtığı kayıtlar çöpe gittiği için artık listede durmayan geri alınmış işlem yine `already_reverted` der. Aynı anda silinen ve değişen kayıt (yalnız içe aktarma yapabilir) `changed` ile kalır: İş 8 bakar. Bütünüyle kalan kaydın atanan işi de kalır: söylenen ile yapılan aynıdır.
- **Geçmiş ve liste.** Geçmiş cevabı `{ operations, next }`, işlem listesi `{ operations, next }` biçimindedir; `next` sonraki isteğin `before` değeridir. Silinmiş hedefe giden bağ yalnız geçmişte, hedefi doğrudan (başka kayıt üzerinden değil) görebilen kişiye kalır. `canRevert: false` kesindir (artık yalnız motorun yazdığı alan engel sayılmaz, çünkü geri dönmez); `true`, tanıma göre engel olmadığını söyler: işlemin ilk 200 değişikliğine bakılır, her kaydı geri alma isteği sorar. İşlem listesi yüklü makinede, `canRevert` olmayan kodla art arda ölçüldü: fark ölçümün oynaması içinde (taşeron 841 ile 940, büyük NDT firması 903 ile 966, iki izin 2.090 ile 2.047 ms); sakin makinedeki tam ölçüm **açık kaldı**.
- **Göç `0030`.** Satır güvenliği her aramaya proje koşulunu ekler; istatistik yeni projeyi tanımadığı sürece veri tabanı her satır için projenin bütün kayıtlarını okuyordu. İki işlev artık her tabloyu bir kez, kimlik listesiyle okur. 7.000 kayıtlı yeni projede 1.000 kaydı değiştirmek 0,75 yerine 0,20, silmek 1,8 yerine 0,25 saniye. Göç yalnız iki işlevi değiştirir: tablo kilitlemez, satır okumaz, denetimin kapalı olduğu an yoktur.

## Bulunan çelişki ve boşluklar

| Nerede | Çelişki ya da boşluk | Taslağın yolu |
| --- | --- | --- |
| `piping` ile `docs/05` | Çizim zorunlu dosya, dosya yükleme hiçbir işte yok | §2: engellemez; 67. kararla zorunluluk paketten kalkar |
| `docs/04` anahtar örneği ile paketler | Spool'un anahtarı izometriyi de taşıyor, düz birleşim iki kez yazar | §3 yinelenen baş kuralı |
| `docs/04` "boşluk bırakmaz" ile 0014 "boşluklar" | Biri sayacı, öteki geri alınanı anlatıyor | §2: numara yeniden verilmez |
| `docs/04` "kullanıcıya sorulur" ile `docs/05` "atlanır ve listelenir" | Geri almada değişmiş alan | `docs/05` geçerli |
| `docs/03` ile `docs/04` | Eski anahtar yalnız `key_history` ile mi, her zaman mı | Her zaman yazılır, yalnız işaretlide gösterilir |
| 0014 "açık soru 2" ile `core` | "Anahtarda taraf desteği cevaba bağlı" denmiş; `staff` anahtarında bugün var | §3: desteklenir; WPS ve PQR de kullanır (62. karar) |
| 0018 "işleyici iki kez çalışmaz" ile 0014 §11 "baştan başlar" | | §4: yalnız kayıt rotasında ve yalnız veri tabanı işi yinelenir |
| `docs/04`, `trash_days` arşivi | Arşiv durumunun yeri yok | Uygulanmaz, bilinen sınır |
| 0014 §9 (ad işlevi) ile §11 (işleyici özeti almaz) | Depodaki işlevler özetle çalışır | §7: kapsam ayarına bağlı işlev |
| Anahtarsız türler | `record.key` zorunlu, dört türün `key` alanı yok | §3: sütunda kimlik, cevapta `null` |
| `docs/05` kurulum ölçütü ile 0018 | "Beklemeden ret" ile kişi başına 20 bekleyen | `atOnce` 1 |

## Cevaplanan sorular

İzometri çizimi yüklenmeden açılır (67. karar, 23 Aralık 2026): bugünkü davranış kalır, zorunluluk paketten kalkar (4-1b). Dosya parçası (5-7) onu uygulamaz.

Taslağın öteki iki sorusu, proje sahibinin verdiği iki örnek düzenle kapandı: aynı kaynakçı birden çok sırada yazılabilir (59. karar, §2 "Sıralı yer"); yalnız harf büyüklüğüyle ayrılan numara aynıdır (60. karar, §3).

Flanş yalnız tork kaydı ister, dişli bağlantı muayene istemez (69. karar; karar 0020 §9).

## 5-3a'nın notları (23 Aralık 2026)

Kod: `libs/engine/src/records/read/` (tek yol `readRecords(kimlikler, alanlar)`, tekil hali `readRecord`), `records/model/stored.ts` (saklanan değerin bugünkü tipiyle okunması), `access/marked-rows.ts` (işaretli satır), `access/people-of-records.ts` (kimin adı söylenir), `access/person-names.ts` (ad işlevinin tek yeri), `access/told.ts`; sunucuda `apps/api/src/records/`; web tipi `apps/web/src/api/records-client.ts`.

- **Kimliğin yerine geçen değer bir nesnedir** (`Told`), yalnız iki dosya üretir (test sayar). İzdüşüm kişi ve taraf alanında ondan başkasını vermez: çevirmeyi unutan kod ham kimlik değil boş değer verir. §7'nin "çevirici ister" sözü böyle karşılandı.
- **Yetki satırdan sorulur**, kümeden değil: `readRecords` az sayıda kayıt içindir. Listenin süzgeci ve sayısı yine `covers` ile küme kullanır (5-3b).
- **`jit` her proje kapsamında kapanır**, yalnız kayıt rotalarında değil: ayrı bir seçenek unutulabilirdi, öteki rotaların da ona ihtiyacı yoktur.
- **Kısa ad** (`label`) yalnız tek kayıtlı bağların yanında kısalır. Yanında birden çok kayıt varsa hangisinin altında olduğu anlaşılmazdı.
- **Olmayan kişi.** Projede hiç bulunmamış birinin kimliği bir alanda duruyorsa (bozuk veri) geniş kişide boş, dar kişide "başka firmadan" görünür.
- **`alan[i]`** sıralı bağda süzgeçte ve sıralamada `position = i`'dir; ilk sıra boşalınca ikinci öne geçmez.
- `compileRecords`, `compileAccess` ile aynı anda çalışır ve aynı yetkiye bağlı tutulur (`AccessReader.models`). Kaydı yazılamayan tür sürüm başına bir kez `error` olarak günlüğe düşer, yalnız kimlikler ve nedenle.
- Dosya alanı 5-7'ye kadar `null` döner.

## 5-3b-1'in notları (23 Aralık 2026)

Rota 1 ve 2. Kod: `libs/engine/src/records/read/`: `list-records.ts` (iki aşama, sayı, retler), `list-fields.ts` (sorulabilen alan ve satırların değerleri), `stored-sql.ts` (`storedValue`'nun SQL'i), `condition-sql.ts` (`evaluate`'in SQL'i), `order-sql.ts`, `search-sql.ts`, `old-keys.ts`; yetki tarafında `access/people-in-sql.ts` (kişiye göre süzme) ve `binFilter`; sunucuda `apps/api/src/records/input.ts` ve `outcomes.ts`.

- **Süzgeç, hücrenin gösterdiğini bulur.** Tanımı değişmiş alanda kalan değer hücrede boşsa süzgeçte ve sıralamada da boştur. Rastgele veride SQL ile `evaluate` karşılaştırılır; `evaluate`'e değeri `storedValue` ile okuyan elle yazılmış okuyucu verir.
- **`evaluate` bir yerde değişti:** bağların ötesinden gelen birden çok metinde `contains` her metnin içinde arar (eskiden bütününü karşılaştırıyordu). Bellekte o değer zaten "bilinmez"di, bugünkü hiçbir sonuç değişmedi.
- **Sütun ile süzgeç aynı soruyu sormaz.** Yalnız bazı satırlarda kapalı alan (`whole`) sütun olabilir, satır onu `closed` ile söyler; süzülemez ve sıralanamaz (`unknown_field`), çünkü sıra ve sayı kapalı değeri söylerdi.
- **`user` alanı** da `created_by` gibidir: dar kişi başka firmanın kişisiyle süzünce boş sonuç alır, o satırlar "boş" değil "bilinen bir kişi değil" sayılır.
- **Bağdan sayılan koşul:** bağın kendisine sorulan koşul da ("test paketi şu olan") 10 sınırına girer; bedeli aynıdır.
- **Saat dilimi** yalnız süzgeçte bir an bir günle karşılaştırılıyorsa okunur. Dilimi veri tabanı ya da Node tanımıyorsa 409 `time_zone_unknown`; günlüğe yalnız projenin kimliği yazılır.
- **Hesaplanan, durum ve adım alanı** Faz 2'ye kadar süzgeçte boştur, sıralamada yok sayılır; 400 vermez. Faz 2 `derived` ve `state` sütunlarını `stored-sql.ts` içinde okutur.
- **Sıralanamayan ve süzülemeyen tipler tek listededir** (6-1a denetiminin ölçütü): liste de tablo tanımı da `access/view-definition.ts` içindeki `UNSORTED` ve `UNFILTERED` listelerini sorar; yolun tanımdaki tipini ikisine de `CompiledAccess.typeAt` (`access/path-type.ts`), görünürlüğünü `showsSteps` (`access/query.ts`) söyler. `tests/records-list-views.test.ts` hazır paketlerin her rolüne verilen her tablonun her sütununu listeye sorar: `sort` ve `filter` taşıyan kabul edilir, taşımayan reddedilir. Aynı soru HTTP üzerinden, gerçek veri tabanında, iki kişiyle `records.db.test.ts` içindedir.
- **Görünümün kendi koşulu** (`where`, hazır süzgeçler) burada çalışmaz: `conditionSql` atıf ve `today` görünce hata verir. 6-1c-1 ayar atıflarını ve `today`'i sabit değere çevirip aynı işleve verir: gövdenin `view` alanı tablonun `where` koşulunu ekler, liste ve sayı cevabı görüş damgasını (`stamp`) taşır (karar 0021 §3). `this.x`, `each`, `shares` ve saat dilimsiz an bu süzgeçlerde yazılamaz: doğrulayıcı reddeder, eski tanımda kalmışsa tablo menüden düşer (karar 0021, "Bilinen sınırlar").
- **Numara sırasında `ISO-12`'nin kaynakları `ISO-1`'inkilerden önce gelir** (denendi, veri tabanının dili `en_US.utf8`): anahtarın parçalarını ayıran `|`, rakamlardan sonra sıralanır. Bir izometrinin kaynakları yine bir arada kalır. Weld log kendi sırasını (`iso`, `weld_no`) kullandığı için etkilenmez.

**Hız.** Üç şey belirledi; ikisinin süresi planla bulundu:

1. `data` sıkıştırılmış durur ve okunan her alan için bütünüyle açılır (100.000 kayıtta alan başına 400 ms). 50 koşul 5,6 saniye sürdü. Şimdi satır başına bir kez açılır ve her değer bir kez hesaplanır: 0,6 saniye. Tek alan okunuyorsa yerinde bırakılır, çünkü açma adımı veri tabanının işi işçilerine bölmesini engeller (herkesi gören kişide 486'ya 181 ms).
2. Dağılmış sayfada **hat** sütunu 380 ms sürüyordu. 50'den çok satır okunurken tek bağla geri gidilen yol satırdan değil kümeden sorulur (`marks(…, 'many')`): sayfanın tamamı 1.061'den 493 ms'ye indi. Cevap aynıdır, rastgele dünyalarda ikisi karşılaştırılır.
3. `qualitek_fold` işlevi satır satır çağrılmaz, aynı harf tablosu deyimin içine yazılır.

Ölçüm (`node bench/records/run.ts`; 100.000 kaynak, 93 sütun ve kişiler; ortanca, ms). **Makine sakin değildi** (işlemci yükü yüzde 57 dolayında): aynı koşuda prototipin deyimi de yeniden ölçüldü ve 5-3b'nin kodu onunla aynı çıktı (Weld log sırasında 381'e 412, 565'e 600, 1.251'e 1.261, 460'a 496); prototip sakin makinede en çok 427 sürmüştü.

| | Taşeron | NDT firması | İki izin | Hepsini gören | Sınır |
| --- | --- | --- | --- | --- | --- |
| Gördüğü kaynak | 19.995 | 76.820 | 90.740 | 100.000 | |
| İlk 100, numara sırası | 73 | 175 | 397 | 8 | 750 |
| İlk 100, Weld log sırası | 427 | 597 | **1.204 ile 2.013** | 518 | 750 |
| Bir alana göre sıralı | 280 | 587 | 672 | 189 | 750 |
| 50 koşul, 10'u bağdan | 425 | **926** | **1.327** | **818** | 750 |
| Metin arama | 435 | 712 | **1.620** | **802** | 750 |
| Sayı | 205 | 362 | 512 | 63 | 750 |
| **HTTP, 200 satır bütün sütunlarıyla**, Weld log sırası | 541 | 625 | **1.331** | 652 | 1.000 |
| **Aynısı, projeye dağılmış** | 419 | 615 | 835 | 274 | 1.000 |

- **Açık sınır, iki izinli kişi:** aynı firmanın hem NDT işini yapan hem 30.000 kaynağa atanan kişisi. Sürenin yarısı gördüğü 90.740 kaynağın kümesini kurmaktır (yalnız sayı 512); Weld log sırasında aynı hesap izometriler için bir daha yapılır. İşlem listesindeki istisnanın aynısıdır (§8) ve sakin makinede yeniden ölçülür.
- **Açık sınır, eşzamanlı okuma:** dört kişi üçer sayfa okurken başka firmanın küçük isteği ortanca 1.132 ms sürdü (sınır 200, prototip 135). Hiçbir istek reddedilmedi. Hesapla neden bağlantı sırasıdır: havuzda 10 bağlantı var, 12 okuma onları dolduruyor ve küçük istek bağlantıyı birkaç kez ayrı ayrı bekliyor. Karar ister: okumaların havuzda en çok kaç bağlantı tutacağı (öneri 6; fazlası, yazmalardaki gibi bağlantı tutmadan bellekte bekler).
- **Kapanan sınır, veri tabanının paylaşımlı belleği:** eşzamanlı okuma ağırlaşınca (üç koşu birden, 36 okuma) bazı sayfalar 503 değil **500** aldı. Günlükteki kod `53100`, yer `dsm_impl_posix`: PostgreSQL bir sorguyu işçilerine bölerken paylaşımlı bellek ister, Docker kabının varsayılanı 64 MB'tır. Tek koşuda (12 okuma) bir kez görüldü, bir kez görülmedi. **Yapıldı:** kap `shm_size: 1gb` ile kurulur (`docker-compose.yml`; kap yeniden kurulur, veri kalır). Sunucu `53100` ve `53200` için 503 `service_busy` verir ve günlüğe `error` düzeyinde "database out of disk or memory" yazar: `53100` gerçek "disk doldu" kodudur da, o durumda yeniden denemek işe yaramaz. Yukarıdaki okuma sınırı da baskıyı azaltır. Yedek seçenek: kapsamda `enable_parallel_hash` kapatılır; süreye etkisi ölçülmedi.

**Tarafsız denetimden sonra** (24 Aralık 2026):

- **Yer numarası olmayan bağda `alan[i]` sorulamaz.** Bağlar bütünü içinde sayılıyordu: `welds[5]` süzgecini tutan bir rapor, taşerona kendi kaynağından önce görmediği beş kaynak olduğunu söylüyordu. Artık sütunda, sıralamada, süzgeçte ve sayıda hiç olmayan alanın cevabını alır. Hangi yolun sorulabildiğini tek işlev söyler (`pathsToAsk`, `access/path-type.ts`); tablo tanımı da onu kullanır, böyle bir yolu yazan görünüm parçası kimseye verilmez ve günlüğe düşer. Doğrulayıcı bunu görünüm sütununda zaten reddeder; hazır paketlerde hiç yoktur.
- **Yolun uzunluğu sınırlıdır.** Kendine bağlanan alan (`repair_of`) yolu 18 bağa uzatabiliyor, tek kayıtlı veri tabanında bile istek saniyeler sürüyordu. Sınır 4 bağdır; hazır paketlerin en uzun yolu 2 bağdır ve bir test bütün yolları tarar.
- **Veri tabanının tutamadığı metin** (boş karakter `\u0000`, yarım karakter) sorguya gitmeden 400 alır: süzgeçte `invalid_filter`, aramada `validation_failed`.
- **Aramanın ucundaki `/` iki parçanın arasıdır:** `ISO-1 /`, `ISO-1 / SP01`'i bulur, `ISO-10 / SP01`'i bulmaz.

## 5-3b-2'nin notları (24 Aralık 2026)

Metinden kayda (`resolve`) ve numara araması (rota 5). Kod `libs/engine/src/records/read/`: `resolve.ts`, `numbers-in-sql.ts` (çok sayıda tam numarayı tek deyimde bulur), `search-records.ts`; numaranın nasıl arandığı `search-sql.ts` içindedir ve liste aramasıyla ortaktır. Alanın yazılıp yazılamadığını ve satırın gerisini `write-options.ts` söyler (`writtenField`, `groundsIn`): liste ile yazılan metin aynı soruyu sorar. Göç gerekmedi.

**`resolve` nasıl karar verir.** Şu sıranın ilk eşleşeni geçerlidir; o adımda birden çok kayıt varsa `many`: (1) görünen adın tamamı, (2) `with` kaydının altındaki kısa ad, (3) ve (4) aynı ikisi taraf adı olmadan, (5) eski numaranın tamamı. `with` ile çelişen kayıt hiçbir adımda bağlanmaz, ama görünen böyle bir kaydın bugünkü tam numarası yazılmışsa arama orada durur (`elsewhere`).

- **Çizginin yanındaki boşluk** (24 Aralık 2026): (1) ile (4) önce adın gösterildiği haliyle, hiçbiri tutmazsa çizgilerin yanındaki boşluklar atılarak sorulur ("ISO-1/SP01"); eski numara da öyle.
- **`elsewhere`:** metin, görünen ama `with` kaydından başka bir kaydın üstünde duran bir kaydın bugünkü tam numarasıysa. İki yazımın her birinde (1) ile (4) tutmayınca, öteki yazımdan ve eski numaradan **önce** sorulur; boşluk atılarak bulunan kısa ada (2 ve 4) da üstün gelir. Böylece yazılan numara sessizce başka bir kayda bağlanmaz. Hiçbir kaydın üstünde durmayan kaydın tam numarası da aramayı durdurur, cevap `missing`'dir. Numarayı bugün taşıyan kayıt kişiye görünmüyorsa hiç yokmuş gibi sürer. `with` kaydı kişiye görünmüyorsa söylenmez.
- SQL yalnız aday getirir, karar bellekte görünen adların karşılaştırılmasıyla verilir. Adaylar, iki parçanın arasında durabilen işaretler (`|`, `\`, `/`, `@`, boşluk) atılarak bulunur: "A / B" iki parça da, içinde çizgi olan tek numara da olabilir. Yetki yalnız adaylara sorulur (`coversRow`).
- **Eski numara birden çok kayda aitse sonuç `missing`'dir**, `many` değil: seçim listesi eski numarada aramaz, `many` diyen hücre boş liste açardı.
- **Eski numaradaki firma.** "S-3 / Rakip" yazan dar kişi `missing` alır, belge bugün kendisinin olsa da; yoksa cevap belgenin eskiden kimin olduğunu söylerdi. "S-3" yazınca bulur: numarayı "önceki numaralar"da zaten görür.
- `with` içinde kişinin görmediği alan ya da başka bir ad yok sayılır (seçenek listesiyle aynı). Yalnız kaydın üstünde durduğu bağ daraltır.
- Taraf ve kişi hücresinde de çalışır (karar 0024 §3); aynı adı taşıyan iki kişi `many`'dir.

**Numara araması**

- Hiçbir türü okumayan kişi 403 alır. Anahtarı olmayan tür aranmaz. Firma adı aranmaz (listedeki kural).
- Tam eşleşme (bugünkü ya da eski numara) önce gelir. "Üç karakter" boşluklar ve görünmeyen işaretler atılınca sayılır.
- Kaç kaydın eşleştiği hiçbir yere çıkmaz; `hasMore` yalnız görünen kayıtlardan hesaplanır.

**Hız** (100.000 kaynak, hepsinin bir eski numarası var; veri tabanında, ortanca, ms). **Makine sakin değildi**, aynı deyim koşudan koşuya iki katına çıktı. Her hücrede önce geliştirirken alınan daha sakin ölçüm (üç koşu), sonra `node bench/records/run.ts --numbers` (yedi koşu); **sakin makinede yeniden ölçülür**:

| | Bütün kayıtları gören | NDT firması | İki izin | 20 kaynağı olan | Kaydı olmayan |
| --- | --- | --- | --- | --- | --- |
| `ISO-0123` (tek izometri) | 226 / 404 | 228 / 382 | 214 / 242 | 198 / 226 | 196 / 212 |
| `W01` (20.000 kayıt) | 257 / 509 | 256 / 326 | 262 / 316 | 369 / 376 | 318 / 356 |
| `ISO-` (120.000 kayıt) | 503 / 526 | 411 / 447 | 461 / 958 | 574 / 605 | 556 / 594 |
| Hiç olmayan | 172 / 201 | 191 / 185 | 182 / 430 | 178 / 187 | 177 / 179 |

Dört taşerondan biri (kaynakların beşte biri onun) ikinci koşuda en uzun süreleri verdi: `W01` 852, `ISO-` 989, hiç olmayan 339; daha sakinken `W01` 333. Metinden kayda aynı koşuda sınırın çok altındadır: bir hücre 3 ile 128, 1.000 hücre 25 ile 160.

- Sürenin tabanı (yaklaşık 170 ms) bütün numaraların ve eski numaraların bir kez taranmasıdır. Harf tablosu düz ASCII eski numarada uygulanmaz (`foldedKey`): 100.000 eski numarada 730 ms sürüyordu. Bu, listedeki aramayı da hızlandırır.
- **Açık sınır:** sayfası aşağıdaki "Sırayla okuma" ile dolmayan kişide neredeyse her numarada geçen metin 0,4 ile 1 saniye sürer; eşleşen 120.000 kaydın sıralanması gerekir. Kısaltmak için metin parçası dizini (`pg_trgm`) gerekir: göç ve uzantı ister, bugün önerilmez.

**Sırayla okuma** (göç yok). En az üç karakterli metinde önce her türün ilk 1.000 kaydı `record_key_order_live` dizininden okunur (`firstSeen`), metni taşıyanlardan kişinin gördükleri numara sırasıyla alınır.

- Bir türün 1.000 kaydı dolmuşsa ondan sonrası bilinmez: böyle türlerin son okunan numaralarının en küçüğünü geçen kayıt sayılmaz, yoksa bir türün geride kalan kaydı ötekinin arkasında kalırdı.
- Sayfa dolduysa ikinci deyim yalnız öne geçebilecekleri arar: bugünkü ya da eski numarası tam eşleşenler (hangi sırada olursa olsun) ve bulunan son numaradan önce gelip metni yalnız eski numarasında taşıyanlar. Dolmadıysa önceki deyim olduğu gibi çalışır. Sonuç ve sıra değişmedi; eski kodla rastgele karşılaştırıldı.
- Kaç kaydın okunduğu metni kaç kaydın taşıdığına bağlı değildir. İlk deyim hiç kaydı olmayan kişide hiç olmayan metinde 22, `ISO-` için 38 ms sürdü: yetki, her türün okunan en çok 1.000 kaydından yalnız metni taşıyanlara sorulur. Sayfanın hangi yoldan dolduğu ise görünmeyen kayıtların sayısına da bağlıdır: sınırın üstündeki tek bir gizli kayıt süreden sezilebilir ("Bilinen sınırlar").
- Süre, eski ve yeni kod sırayla (beş koşunun ortancası, ms, önce / sonra). Makine sakin değildi: başka bir ölçüm ya da test koşmuyordu, ama öteki programlar işlemcinin yaklaşık yarısını kullanıyordu. `node bench/records/run.ts --numbers` aynı yükte yeni kod için aynı sonuçları verdi (`W01` 159 ile 204, dolmayan sayfada 470 ile 528):

| | Bütün kayıtları gören | Taşeron | NDT firması | İki izin | 20 kaynağı olan | Kaydı olmayan |
| --- | --- | --- | --- | --- | --- | --- |
| `W01` | 374 / 160 | 464 / 492 | 373 / 157 | 368 / 198 | 570 / 595 | 471 / 503 |
| `ISO-` | 651 / 179 | 653 / 214 | 562 / 204 | 624 / 236 | 931 / 982 | 799 / 826 |
| `ISO-0123` | 269 / 283 | 257 / 286 | 270 / 273 | 295 / 329 | 286 / 299 | 274 / 291 |
| Hiç olmayan | 239 / 253 | 241 / 264 | 221 / 234 | 284 / 314 | 258 / 284 | 244 / 268 |
| Yalnız eski numaralarda geçen (`ESKI`) | 695 / 720 | 741 / 767 | 660 / 660 | 748 / 777 | 849 / 861 | 815 / 845 |

Sayfası dolmayan arama ilk okumanın bedelini (en çok 35 ms, bir ölçümde 51) fazladan öder; bu yükte az eşleşen metin de 300 ms sınırına dayanır. **Açık kalan:** az gören kişi, kayıtları numara sırasının gerisinde duran taşeron (`W01`) ve binlerce eski numarada geçip bugünkünde geçmeyen metin.

Testler: `libs/engine/tests/db/records-numbers.db.test.ts` (24 rastgele dünya, beklenen sonuç `numbers-world.ts` içinde elle; bozulmuş kodla sınandı), birleşik yazım ve `elsewhere` `resolve-joined.db.test.ts`, HTTP `apps/api/src/records/records.db.test.ts`.

## Denetimlerden sonra değişenler

İki tarafsız denetim (23 Aralık 2026): yazma tarafı 2 Yüksek, 7 Orta, 7 Düşük; okuma tarafı 2 Yüksek, 7 Orta, 9 Düşük. Yazma denetçisi yazıcıyı, okuma denetçisi süzgeçleri kendi prototipiyle denedi. Dar yeniden bakış geri almayı da prototiple denedi: 107 rastgele yazmanın 107'si geri alınınca eski haline döndü; iki süreçte 16 istemciyle 1.179 geri almada yanlış anahtar, ölü uçlu bağ ve kilitlenme çıkmadı.

| Bulgu | Değişen | Yer |
| --- | --- | --- |
| Y-Y1 Kaynakçı sırası kayıyor, yineleme reddediliyor | `slots`; paket 1.1.0; toplamada kayıt bir kez | §2, §10 |
| Y-Y2 Yazma sırası geçerli isteği 503 yapıyor | Boşaltan her şey alandan önce | §4, 9. adım |
| Y-O1 Tekrar gelen istek ret alıyor | İstek kilidi | §4, 2. adım |
| Y-O2 `for share` hedefi aç bırakıyor | `for key share`, anahtar değişiminde `for update` | §4, 4. adım |
| Y-O3 Sırasız ad değişimi | Anahtar sırasıyla yazma | §4, 9. adım |
| Y-O4 Silinmiş satır bütün geri almayı durduruyor | Değişmişlik sayılır | §6 |
| Y-O5 Eski silme ve geri getirmenin geri alınması | En son `@deleted`; aynı üç koşul | §6 |
| Y-O6 Büyük yükleme | `prepareRows`, `openOperation`, `writeRows` | §4 |
| Y-O7 Hangi atama olduğu yazılmıyor | `item` = atama satırı | §5, §6, §9 |
| Y-D1 ile D7 | `id_taken` isteğin bütününe; canlı satır dizini; süreyle sınır; `@created` tek başına sorulur, eklenen bağın hedefi görünür olmalı; `notWritten`; `57014`; boşluk ve tire | §1 ile §6 |
| O-Y1 Birinci aşama da `offset 0` ister | Üç yerde | §8 |
| O-Y2 `jit` | Kayıt kapsamında kapalı; en çok 10 bağ koşulu | §1 |
| O-O1 Ham kişi kimliği | `holds` ve düşüren çevirici | §7 |
| O-O2 O günkü firma | `operation.actor_party_id` | §5, §7 |
| O-O3 Numara araması | Önce eşleşen, sonra yetki; 3 karakter | §1 |
| O-O4 `assign-options` | `assign` izni | §7, §9 |
| O-O5 Eşzamanlı okuma | 3 | §1 |
| O-O6 Görünmeyen hedefli bağ | Listede sayılmaz | §8 |
| O-O7 Süzgeç değeri | Yalnız tip | §1 |
| O-D1 ile D8 | Sayı kesilmez; `in` içinde `null`; adım alanlarında ad; çöpte bağ; kaçış; sınırlar; `deleted` işareti; `with` | §1, §7, §8 |
| O-D9 Anahtar önekiyle sıralama | **Alınmadı:** Weld log'un sırası `iso`, `weld_no`, anahtar ise `iso`, `spool`, `weld_no`; önek değildir, kural bu tabloda hiç çalışmazdı. Süre sınırın yarısındadır. Yalnız sırasız istek ve tam anahtar sırası dizini kullanır | §8 |

Dar yeniden bakıştan sonra (23 Aralık 2026). §5'in değişiklikleri 5-1a ile gelir ve bu tabloda yoktur.

| Bulgu | Değişen | Yer |
| --- | --- | --- |
| B1 Yönetici başkasının açtığını geri alamıyor | 1. koşul geri alınan işlemin kendi satırlarını saymaz | §6 |
| B2 Aynı istekte açılana taşınan bağ "dışarıdan" sayılıyor | `$ending` | §6 |
| B3 Çıkarılıp yeniden eklenen bağ iki kez duruyor | `duplicate` ile atlanır | §6 |
| B4 Dönen kayda giden bağ kayboluyor | Sorular geri almadan sonraki hale göre, küme değişmeyene kadar | §6 |
| O4, O5'ten kalan; `by_engine` | Kendi açtığı silinmiş kayıt atlanır; sıra `seq`; motorun satırı geri almada da motorundur | §6 |
| R1 Yükleme sürerken firma değişmesi | `party_changed`; yarım kalan yükleme İş 8'de | §4, `docs/05` |
| Yükleme sürerken tanım değişmesi (5-1a'dan sonra) | `definition_changed` | §4, `docs/05` |
| `through` içindeki bağ | `not_supported`; alan grubundaki bağ da | §2 |
| K1 Ad işlevini atlayan kod | `NameablePerson`, kaynak taraması, kanarya adı da arar | §7 |
| K2 Geçmişteki kişi değeri | Aynı çeviriciden geçer | §7 |
| K3 `created_by` süzgeci | O günkü firmaya bakar; `updated_by` dar kişide süzülmez | §1 |
| K4 Yaygın numara araması | İlk 20 görünende durulur; yedek yol açık sınırdır | §1, §8 |
| K5, K6, K7 | Son üyelik satırı; atamayı yapanın firması; `hiddenSlots` bilinçli istisna | §7, "Güncellenecek dokümanlar" |
| `coversAny` | İki sınır, sabit çağıran listesi, bozma 45 | §7 |
| **5-2 kod denetimi** Y1 boşluklu metin sunucuyu kilitliyor | Doğrusal kırpma, uzunluk önce, işaret yığını, istek boyu | §2 sonu |
| 5-2 O1 gizli zorunlu alanın adı | `closed_to_you` | §1, §2 sonu |
| 5-2 O2, O3, O4 | Satır doğuran istek tablonun bütününü sorar; atıf varsayılan olamaz; `unresolved` | §2 sonu, §7 |
| 5-2 O5 cevapsız soru başarı gibi dönüyor | `OpenWrite`, `settleWrite`, `SettledWrite` | §2 sonu |
| 5-2 O6, D4 koşulda tip | `as`; 5-3b için kesin cümleler | §1, §2 sonu |
| 5-2 O7 iki kayda bir anahtar | `key_ambiguous` | §3 |
| §10 | 1.1.0 yalnız `slots`; 58. karar sonraki sürümde (karar 0020: 4-1c, 1.7.0; sürüm sırası §10) | §10 |
