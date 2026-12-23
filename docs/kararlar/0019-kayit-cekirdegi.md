# 0019: Kayıt çekirdeği

Durum: **taslak, tasarım denetimi bekliyor** (23 Aralık 2026). İş 5 (`docs/05`). Kodlanmadan önce yazmayan bir ajana denetletilir.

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
| 1 | `POST /records/:type/query` | `record`, `read` | Liste (ve `deleted: true` ile çöp kutusu) | 5-3 |
| 2 | `POST /records/:type/count` | `record`, `read` | Aynı süzgecin sayısı | 5-3 |
| 3 | `GET /records/:type/:id` | `record`, `read` | Tekil kayıt, bütün görünen alanlar | 5-3 |
| 4 | `POST /records/:type/options` | `record`, `read` | Bağ, taraf ve kişi alanının seçenekleri; metinden kayda çevirme | 5-3 |
| 5 | `POST /record-search` | `records`, okuma | Bütün türlerde numarayla arama, eski numara dahil | 5-3 |
| 6 | `POST /records/:type/create` | `record`, `create` | Bir kayıt açar | 5-4a |
| 7 | `POST /records/:type/batch` | `records`, yazma | Çok kayıt: açma, güncelleme, silme; tek işlem | 5-4a (açma), 5-4b |
| 8 | `POST /records/:type/:id/update` | `record`, `update` | Bir kaydı günceller | 5-4b |
| 9 | `POST /records/:type/:id/delete` | `record`, `delete` | Çöpe atar | 5-4b |
| 10 | `POST /records/:type/:id/restore` | `record`, `delete` | Çöpten getirir | 5-4b |
| 11 | `GET /records/:type/:id/history` | `record`, `read` | Kaydın geçmişi | 5-5 |
| 12 | `GET /operations` | `records`, okuma, `people: true` | İşlem listesi | 5-5 |
| 13 | `POST /operations/:operationId/revert` | `records`, yazma | İşlemi geri alır | 5-5 |
| 14 | `POST /records/:type/assign`, `.../unassign` | `record`, `assign` | Atar, bitirir; tekli ve toplu | 5-6 |
| 15 | `GET /records/:type/:id/assignments` | `record`, `read` | Kaydın atamaları | 5-6 |
| 16 | `POST /records/:type/assign-options` | `record`, `read` | Atanabilecek taraflar | 5-6 |

`records` türünün gerekçeleri rota tablosuna yazılır: 5'te tür belli değildir; 7'de bir istek birden çok eylem taşır; 12 ve 13'te türler işlemin içindedir. 12'de kapı kişi düzeyini de sorar ve `Access.people` alanını doldurur (karar 0014 §1); bunun için `records` türüne isteğe bağlı `people: true` eklenir.

**Ortak kurallar**

- Kimlikler küçük harfli UUID'dir; biçimi bozuk olan 400, bulunmayan ve görünmeyen 404.
- Her yazan gövdede `requestId` (istemcinin ürettiği UUID) zorunludur ve `operation.request_id` olarak saklanır. Aynı kişinin aynı `requestId` ile gelen ikinci isteği yeniden çalışmaz: `replayed: true`, ilk işlemin kimliği ve değiştirdiği görünen kayıtların bugünkü sürümleri döner. Cevabı kaybolan bir yazma böylece "başkası değiştirdi" diye reddedilmez. İşlemin kendi kimliği istemciden alınmaz: işlem listesi `id` sırasına dayanır (karar 0014 §9).
- Gövde sınırı: toplu yazma 2 MiB, öteki kayıt rotaları 64 KiB (`guards.ts`, bugün 8 KiB). Ayrıca iç sınırlar: §4, "Sınırlar".
- Bir kişinin aynı anda en çok 6 okuma, 3 tekli yazma ve 1 toplu yazma, geri alma ya da atama isteği yürür (`atOnce`); fazlası beklemeden 503 `service_busy`. Tablo ekranı yazmalarını sıraya koyar (İş 6).

#### Liste ve sayı

```json
{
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

- `columns`: en çok 200 yol. Boş ya da yok: yalnız `id`, `version`, `key`. Kişiye kapalı ya da olmayan yol bütün isteği 400 `unknown_field` ile reddeder; sütun listesini `viewDefinition` (İş 6) zaten süzer.
- `sort`: en çok 3 alan; sonuna her zaman `id` eklenir, sıra kesindir. Yazılmazsa anahtar. Boş değer her iki yönde sondadır.
- `search`: anahtarda ve türde `key_history: true` ise eski anahtarlarda geçen metin (büyük küçük harf ve Türkçe harf farkı yok sayılır). Eskiyle bulunan satır `oldKey` taşır.
- **Sayfalama `offset` ve `limit` iledir**, `limit` en çok 200, `offset` en çok 1.000.000. Kaydırma çubuğuyla ortaya atlanabilmesi için imleç (son satırın anahtarı) seçilmedi; ölçülen süre buna izin veriyor (§8). Araya kayıt girince aynı satır iki sayfada gelebilir: ekran satırları `id` ile tekilleştirir.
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
- 5-4b'den sonra satır, kişinin **bu satırda** yazabildiği alanları da taşır: `can: { delete, assign, writable }`. `writable`, cevabın başındaki `writableSets` dizisinin sıra numarasıdır (aynı küme her satırda yinelenmez).

`count` aynı `filter`, `search` ve `deleted` değerlerini alır, `{ "count": n }` döndürür. Ekran onu listeyle birlikte değil, ayrı ister.

**Süzgecin dili** tanımın koşul dilinin alt kümesidir: `all`, `any`, `not` ve alan koşulu (`is`, `is_not`, `in`, `gt`, `gte`, `lt`, `lte`, `contains`). En çok 5 düzey ve 50 koşul, `in` içinde en çok 500 değer.

- İstemciden gelen koşulda değerler sabittir; `settings.` ve `this.` gibi atıf, `each`, `shares` ve `related` 400 alır. Görünümün kendi koşulunu (`where`, `saved_filters`) sunucu tanımdan okur (İş 6); aynı işlev atıfları orada çözer.
- Değerin tipi alanınkiyle aynı kurallarla denetlenir (§2). `is: null` boş, `is_not: null` dolu; `is_not: x` boş satırı da getirir.
- `contains`: metinde geçme; çoklu seçimde öğe kimliği; bağda `{ "id": "…" }`. Bağ alanında `in: [{ "id": "…" }]` de yazılabilir: "test paketi şu olan kaynaklar". Hedef kişiye görünmüyorsa sonuç boştur. Bağlı kayıtların öbür yönden listesi (İş 7) böyle alınır, ayrı uç nokta yoktur.
- Her yol `queryPath` ile sorulur; `null` ise 400 `unknown_field`. Değer `valueQuery` ile okunur; satır içi `->>` yazan başka kod yoktur.
- Sayı ve tarih, metinden **güvenli** çevrilir (`case when pg_input_is_valid(v, 'numeric') then v::numeric end`): tanımı değişmiş bir alanda kalan eski bir değer listeyi 500'e düşürmesin. Ek süresi ölçülemeyecek kadar küçüktür (118 ve 115 ms).
- Sıralamada seçim alanı listesindeki sırayla (`array_position`), taraf adıyla, bağ hedefin anahtarıyla sıralanır. Kişi alanı ve dosya sıralanamaz: 400 `not_sortable`.
- Değeri bağ olan toplam (`spool.test_package`) `derived` içinde kayıt kimliklerinin dizisi olarak durur (Faz 2 yazar); süzme ve sıralaması Faz 2'ye kadar `unknown_field` kalır.

#### Seçenek kutusu

`POST /records/:type/options`: `{ "field": "iso", "for": "write", "search": "12", "limit": 20 }`.

- `for: "write"`: alan kişinin yazabildiği bir alan olmalıdır (kayıt iznine göre, `create` ya da `update`), değilse 403 `field_read_only`. `for: "filter"`: alan görünüyorsa yeter.
- Bağ: hedef türde `access.reference(tür)` kapsamındaki kayıtlar, anahtarıyla. Taraf: yazarken projedeki tarafların adları, süzgeçte dar rolde yalnız kendi firması. Kişi: etkin üyeler, alanın `roles` listesine uyanlar; dar rolde yalnız kendi firması. Seçim listesi tanımdadır, buradan gelmez (`choice` 400 alır).
- **Metinden kayda:** `{ "field": "spool", "for": "write", "resolve": [{ "text": "SP01", "with": { "iso": "<id>" } }] }`, en çok 1.000 öğe. Cevap sırayla `{ "id" }`, `{ "missing": true }` ya da `{ "many": true }`. Metin önce tam anahtarla, sonra aynı satırdaki bağın (`with`) altındaki kısa adla eşlenir; eski numara yalnız tam anahtarda ve tek kayıt bulursa sayılır. Yalnız görünen kayıtlar aranır: görünmeyen de `missing`'dir.

#### Yazma istekleri

```json
// 6: create
{ "requestId": "…", "id": "…", "values": { "company": "<taraf>", "iso": { "id": "…" }, "weld_no": "W01", "sides": { "side_1": { "heat_no": "H1" } } } }
// 8: update
{ "requestId": "…", "version": 4, "changes": { "weld_date": "2026-12-23", "spool": null } }
// 9: delete          10: restore
{ "requestId": "…", "version": 5 }      { "requestId": "…" }
// 7: batch
{ "requestId": "…", "items": [
  { "op": "create", "id": "…", "values": { … } },
  { "op": "update", "id": "…", "version": 4, "changes": { … } },
  { "op": "delete", "id": "…", "version": 2 } ] }
```

Tekli cevap: `{ "operationId", "record": <tekil okumanın cevabı>, "warnings": [] }` (açmada 201, tekrarında 200). Hiçbir değeri değiştirmeyen güncelleme işlem yazmaz, sürümü artırmaz: `{ "operationId": null, "record" }`.

Toplu cevap: `{ "operationId", "written": [{ "id", "version" }], "skipped": [{ "id", "code", "fields" }], "warnings" }`. Yazılan satır yoksa `operationId` boştur ve işlem satırı yazılmaz.

**Toplu yazmada satır bölünmez, istek bölünür.** Bir satırın tek alanı bile reddedilirse o satır hiç yazılmaz ve nedeni `skipped` içinde döner; öteki satırlar tek işlemde yazılır. `docs/04` ("çakışan satırlar atlanır") ve İş 6 ("hatalı hücre kaydedilmez, kilitli hücre atlanır") böyle karşılanır: ekran hatalı ve kilitli hücreyi, aynı denetim koduyla, göndermeden ayırır. Sunucunun hücre hücre ayıklaması seçilmedi: firma alanı düşünce satırın öteki alanlarının yetkisi de değişebilir.

`warnings` engellemez: `party_missing` (türün firma alanlarından biri boş kaldı, karar 0014 §6), `file_missing` (§2, "Dosya"). İş 6'daki "Firması yazılmamış" süzgeci `{ "field": <firma alanı>, "is": null }`'dir.

**Çakışma:** `version` tutmuyorsa tekli yazma 409 `version_conflict` ve `details.record` içinde kaydın bugünkü halini (izdüşümden geçmiş) verir; ekran iki değişikliği yan yana gösterir. Kayıt artık görünmüyorsa 404. Alan alan birleştirme yapılmaz: ölçüt, ikinci yazanın reddidir.

#### Hata kodları

| Durum | Kod | Ne zaman |
| --- | --- | --- |
| 400 | `invalid_request`, `validation_failed` | İstek biçimi; `details.fields: [{ path, item?, code, … }]` |
| 400 | `unknown_field`, `not_sortable`, `invalid_filter` | Süzme, sıralama, sütun |
| 403 | `forbidden`, `field_read_only`, `party_not_allowed` | Karar 0014 §3 |
| 404 | `not_found` | Tür, kayıt ya da işlem yok, görünmüyor |
| 409 | `version_conflict`, `key_taken`, `id_taken` | Çakışma; `key_taken` için §3 |
| 409 | `record_linked` | Bağlı kayıt silinemez; `details`: görünen bağlayanlardan en çok 20'si ve `hasHidden` |
| 409 | `record_deleted`, `not_deleted`, `target_deleted` | Çöpteki kayda yazma; canlı kaydı geri getirme; geri getirilen kaydın zorunlu ya da anahtar bağının hedefi silinmiş |
| 409 | `already_reverted`, `not_revertible` | Geri alma |
| 409 | `already_assigned` | Tekli atama; topluda satır kodudur |
| 409 | `type_not_ready`, `too_many_dependents`, `setup_pending`, `project_archived` | Tür çalıştırılamıyor; zincir sınırı (§3); kapının cevapları |
| 413 | `payload_too_large` | |
| 503 | `service_busy` | Kilit, sıra, kişi sınırı; `Retry-After` |

Alan kodları (`fields[].code`): `unknown_field`, `field_read_only`, `party_not_allowed`, `required`, `wrong_type`, `too_long`, `pattern`, `too_small`, `too_large`, `too_many_decimals`, `invalid_date`, `unknown_option`, `inactive_option`, `duplicate`, `too_many`, `link_not_found`, `link_malformed`, `party_unknown`, `user_unknown`, `key_empty`, `key_too_long`, `not_supported`. Birden çok hata birlikte döner (en çok 50). `path` rolün alan listesindeki yazımdır, `item` grubun öğesi ya da tablonun satırıdır. Değer iletide yinelenmez.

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
| `text` | Metin | Unicode NFC, kenar boşluğu kırpılır, iç denetim karakteri ve satır sonu reddedilir, en çok 500 karakter; `pattern` | Metin |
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
  - `{ "replace": [{ "id", "through"? }] }`: kişinin **gördüğü** bağların yeni listesi. Sunucu farkı bulur: aynı hedefi gösteren satır yerinde kalır (yazılmışsa ek alanı, sırası değişir), kalanı biter ya da eklenir. Görünmeyen bağlara dokunulmaz, sıra numaraları korunur, görünenler boş numaralara dizilir. Toplu atama ve yapıştırma bunu kullanır.
  - `{ "add": [{ "id", "position"?, "through"? }], "remove": ["<bağ>"], "update": [{ "link": "<bağ>", "position"?, "through"? }] }`. `through` içinde yazılmayan ek alan değişmez.
- `add` ve `replace` hedefi: türü doğru, silinmemiş ve kişiye `access.reference` ile görünür; değilse `link_not_found` (üçü aynı cevap). Kayıtta duran hedef yeniden sorulmaz.
- `max` görünmeyenler dahil sayılır (`too_many`). Zorunlu bağda en az bir canlı bağ kalmalıdır.
- `through` taşımayan çoklu bağda aynı hedef iki kez yazılamaz (`duplicate`); `through` varsa yazılabilir. Bu geçici ve dar yoldur: proje sahibine soruldu (Açık sorular, 2).
- Aynı işlemde açılan kayda bağ kurulabilir. Kendine bağ reddedilir.
- Hedef `parent` ise (üst kayıt) yetki kuralı olağan bağınkidir: `update` ya da `create` yetkisi olan ve alanı yazabilen yazar, hedefi görmelidir (karar 0014'ün İş 5'e bıraktığı soru). Kodlanması, onu kullanan ilk pakete kalır: bugün hiçbir pakette `parent` yoktur, yazma `not_supported` alır. O iş döngü denetimini ve üst zincirin kilidini de yazar.

**Tablo.** Serbest satırlı tabloda `{ "add": [{ sütun: değer }], "update": [{ "row", "values" }], "remove": ["<row>"] }`; satır anahtarını (UUID) sunucu üretir. Listeye bağlı tabloda (`rows.over`) satır anahtarı öğe kimliğidir: `{ "set": { "<öğe>": { sütun: değer } } }`. En çok 200 satır. Satır `deleted_at` ile çıkar. Sütunda `link` ve dosya tipi `not_supported`: `record_row` içindeki bağ yabancı anahtarla korunamaz; hazır pakette yoktur. Cevapta satırlar `row` anahtarıyla döner. `tolerance`, `result`, `summary` Faz 2'dedir.

**Otomatik numara.** Sayaç `sequence_counter` satırıdır, anahtarı `<tür>.<alan>`. Kayıt kilitlerinden sonra, birden çok sayaç varsa anahtar sırasıyla ve beklemeden kilitlenir (`nowait`, §4); toplu açmada gereken adet tek seferde alınır, numaralar istekteki sırayla dağıtılır. `OBS-{0000}` deseni 9999'dan sonra beş haneye çıkar.

- İşlem onaylanmazsa numara harcanmaz (`docs/04`, "boşluk bırakmaz" bu demektir). **Geri alınan ya da silinen kaydın numarası yeniden verilmez:** kalite kayıtlarında aynı numaranın iki ayrı uygunsuzluğu göstermesi, eksik numaradan kötüdür. Karar 0014'ün "boşluklar kaydın varlığını belli eder" sınırı bundandır.
- Kişi numara yazamaz. Eski numaralı listelerin yüklenmesi (punch, uygunsuzluk) İş 8'in sorusudur; sayacı yüklenen en büyük numaranın üstüne çıkarmak orada tasarlanır.

**Dosya.** Değer yalnız dosya kimliğidir; adı ve boyu `file` satırında durur, adresi hiçbir yerde saklanmaz. Depo, yükleme, indirme, boy ve tür sınırı ayrı bir parçadır (5-7) ve kendi karar kaydını ister. O güne kadar:

- dolu dosya değeri `not_supported` alır, alan cevapta `null` döner;
- **zorunlu dosya alanı açmayı engellemez**, `file_missing` uyarısı döner. Uygulansaydı izometri, dolayısıyla kaynak açılamazdı. Sonra ne olacağı proje sahibine soruldu (Açık sorular, 1).

**Hesaplanan, toplanan, durum ve adım alanları** Faz 1'de yazılmaz, `null` döner. Yazma isteği nereden gelirse gelsin (tekli, toplu, ileride içe aktarma) aynı denetimden geçer ve `field_read_only` alır; ikinci bir liste yazılmaz.

### 3. Anahtar

`record.key`, `key` alanlarının değerlerinin sırayla birleşimidir.

- **Parçalar.** Metin ve otomatik numara olduğu gibi; tarih `YYYY-MM-DD`; sayı en kısa yazımıyla; seçim öğesinin **kimliğiyle**; taraf değişmeyen `party.key` değeriyle, başına `@` konarak; bağ, hedefin anahtarının parçalarıyla. Başka tipi olan anahtar `type_not_ready`. Etiket ya da taraf adı değişince anahtar bu yüzden değişmez. `core` paketindeki `staff` anahtarında taraf bugün de vardır.
- **Birleşim.** Parçalar `|` ile birleşir; parça içindeki `\`, `|` ve baştaki `@` ters bölüyle yazılır. Boş parça boş metindir: spoolsuz saha kaynağı `ISO-1||W01`.
- **Aynı kayıt iki kez yazılmaz.** Kaynağın anahtarı `iso`, `spool`, `weld_no`; spool'un kendi anahtarı da `iso` ile başlar. Düz birleşim `ISO-1|ISO-1|SP01|W01` verirdi, `docs/04` örneği ise `ISO-1|SP01|W01` yazar. Kural: bağın hedef türünün anahtarı, bu anahtarda daha önce geçen bir bağla **aynı türe** giden bir bağla başlıyorsa ve hedefin anahtarı o öndeki parçalarla başlıyorsa, yinelenen baş atılır. Spool başka izometrideyse atılmaz ve parça sayısı farklı olduğu için iki yazım karışmaz. Kısa ad (`label`) aynı işlevdir.
- **Gösterim.** API anahtarı `" / "` ile birleştirir, taraf parçasını adıyla değiştirir. Anahtarı olmayan türde (`tp_document` gibi) sütuna kaydın kimliği yazılır, API `key: null` döndürür; kimlik ad gibi gösterilmez.
- En çok 500 karakter (`key_too_long`); bütün parçaları boş anahtar `key_empty`.

**Benzersizlik.** Proje ve tür içinde, silinmemiş kayıtlar arasında. Karşılaştırma büyük küçük harfe ve Türkçe i farkına bakmaz: `w01` ile `W01` aynı sayılır. Bunun için üretilen sütun `key_match` ve onun üzerinde benzersiz dizin gelir; bugünkü dizinin yerini alır. Cevap gelene kadar dar yol budur (Açık sorular, 3): sonradan gevşetmek tek göçtür, sonradan sıkmak yinelenmişleri ayıklamayı gerektirir.

- İleti `key_taken`; `details`: `field` (değişen anahtar alanları) ve kayıt kişiye görünüyorsa kimliği ile anahtarı. Görünmüyorsa yalnız "bu numara kullanılıyor" (karar 0014 §10).
- Yazmadan önce kilit altında aranır, satır satır söylenir. Aynı istekte aynı yeni anahtar iki kez geçiyorsa ikincisi `key_taken`. Araya giren yarışta veri tabanı `23505` verir; işlem geri alınıp baştan başlar ve bu kez ön arama bulur.
- **Yer değiştirme** (`W01` ile `W02`, ya da bir sütunda numaraların kayması): dizin satır satır sorduğu için tek deyim düşerdi. Yeni anahtarlardan biri kümedeki başka bir kaydın bugünkü anahtarıysa önce o kayıtlara geçici `~<kimlik>` yazılır, ikinci deyimde asıl anahtarlar. Ön arama kümenin kendi kayıtlarını saymaz.

**Bağın anahtarı değişince.** Bağlantı kimlikle olduğu için hiçbir kayıt kopmaz; ama `key` türetilmiş bir özettir ve eskir. İzometrinin numarası değişince spool'ların, sonra kaynakların anahtarı **aynı işlemde** yeniden hesaplanır.

- Bağımlılar tanımdan çıkan "hangi türün anahtarı hangi bağdan geçer" haritasıyla, `record_link` üzerinde aşağı doğru bulunur; türler bağımlılık sırasıyla hesaplanır. Döngü `type_not_ready`.
- Bağımlı kayıtta yalnız `key` ve `record_key_history` yazılır; `version`, `updated_at`, `updated_by` ve `record_change` **değişmez**: kişi o kaydı düzenlemedi, anahtar türetilmiş değerdir (kural 10). Bağımlıyı düzenleyen başka kişi bu yüzden çakışma almaz. İşlem geri alınınca aynı zincir geri hesaplar.
- Bağımlılar kişinin yetkisine bakılmadan yazılır; sayısı cevapta söylenmez. Bağımlılardan birinin yeni anahtarı doluysa bütün satır `key_taken` alır.
- En çok 10.000 bağımlı; fazlası `too_many_dependents`. 5.000 bağımlı 0,55 saniye sürdü (§8).
- Çöpteki bağımlı yeniden hesaplanmaz; geri getirilirken anahtarı baştan hesaplanır.

**Eski anahtar.** Anahtarı değişen **her** kayıt, zincirdekiler dahil, `record_key_history` satırı bırakır; yazılmayan geçmiş sonradan üretilemez. Gösterim ve arama yalnız türde `key_history: true` ise yapılır (`docs/03`). `docs/03` "saklanır" ile `docs/04` "yazılır" arasındaki fark böyle kapanır. Aramada `old_key` kaydın kendisiyle birleştirilir ve olağan süzgeçten geçer; görünmeyen kaydın eski numarası bulunmaz. Eski anahtarın bugün başka kayda ait olması hata değildir, ikisi de döner.

### 4. Yazma sırası

Bütün yazmalar (tekli, toplu, silme, geri getirme, geri alma, atama; ileride içe aktarma) tek bir yazıcıdan geçer. Tekli yazma tek satırlı toplu yazmadır; yalnız hata cevabı farklıdır.

1. **Kapsam** (`runInProjectScope`, bugünkü): erişim, projenin sırası, proje satırı `for share`, erişimin ve sürümün yeniden okunması. Kapı izni sorar.
2. **Tekrar mı:** aynı kişinin aynı `requestId` değerli işlemi varsa onun cevabı.
3. **Kilitlenecek küme** kilitsiz okunur: yazılacak kayıtlar; bağların yeni hedefleri; anahtarı değişecek kaydın bütün bağımlıları. Silinecek kaydı gösteren kayıtlar kilitlenmez: silinenin kendi kilidi yeni bağı durdurur.
4. **Kilit:** `app_lock_records(kimlikler, güçler, bekle)` hepsini tek kimlik sırasında alır. Güçler: silme ve geri alınan açma `for update`; öteki yazma ve bağımlılar `for no key update`; bağın yeni hedefi `for share`. İki kümede olan güçlüsünü alır (karar 0014 §11). Sonra sayaçlar (§2). `jit` bu deyimde kapatılır, işlemle biter.
5. **Yeniden okuma**, ayrı deyimlerle: kayıtlar (`version`, `data`, `key`, `deleted_at`, okuma işareti, `recordParties`), canlı bağları, hedefler ve işaretleri, taraflar, kişiler. Küme büyüdüyse (yeni bağımlı) işlem baştan başlar.
6. **Satır denetimi**, bellekte: var ve görünür mü (`not_found`), silinmiş mi, `version`, değerlerin tipi, yetki (`checkCreate`, `checkUpdate`, `checkRecordAction`: önceki ve sonraki hal), bağ kuralları, zorunlular, yeni anahtar. Reddedilen satır kümeden düşer.
7. **Anahtar çakışması:** yeni anahtarlar tek sorguda aranır; çakışan satır düşer, kalanlar için sonuç değişmeyene kadar yinelenir.
8. **`operation`** satırı, bütün kilitlerden sonra (karar 0014 §9, "Sıra"): `edit` (tek kayıt), `bulk_edit` (birden çok), `revert`. `record_count` değişen kayıt sayısıdır; zincirdeki bağımlılar sayılmaz. `summary` yazılmaz: cümleyi ekran kurar.
9. **Satırlar:** yeni kayıtlar tür ve `key_match` sırasıyla eklenir (`created_party_id` ile), var olanlar tek deyimde güncellenir (`version + 1`, `updated_at`, `updated_by`, `definition_version_id`); anahtarlar; bağlar; tablo satırları; `writePartyColumns`; `record_change`; `record_key_history`.
10. Cevap, aynı işlemde olağan okuma işlevinden geçer: kişi yazdığı kaydı artık göremiyorsa `record: null`.

**Bağlantı tutmadan bekleme.** Kilit `nowait` ile istenir. Alınamazsa (`55P03`) işlem geri alınır, bağlantı bırakılır ve istek projenin sırasını bekleyen yazanla **aynı** bekleyicide bekler (`inTurn`): 25 ms'den 200 ms'ye artan aralar, toplam 5 saniye, 500 ms'den sonra boş yer varsa kilit veri tabanında beklenir (proje başına 1, süreç başına 2 yer; `lock_timeout` kalan süre). Yer kilit alınınca bırakılır.

- `runInProjectScope` bunun için kayıt rotasında geri çağrılan işlevin **yeniden çalışabileceğini** kabul eder. İşlev yalnız `tx` üzerinde çalıştığı için bu güvenlidir; `beforeScope` ve gövde denetimi yinelenmez. Yeniden başlatan nedenler tek sınıftadır (`RestartScope`): satır kilitli, küme büyüdü, anahtar yarışı (`23505`), aynı `requestId` yarışı, kilitlenme (`40P01`, olmaması gerekir ve `error` günlüğüne yazılır). İlki yalnız süreyle, ötekiler en çok 3 denemeyle sınırlıdır; sonra 503.
- Kilitlerden sonraki deyimler için `lock_timeout` 500 ms'dir: benzersiz dizinde başka bir işlemi bekleyen ekleme de bağlantıyı uzun tutmaz, `55P03` alıp yeniden başlar.
- **Denendi:** bir kaydın satırı 3 saniye kilitliyken 30 yazma ve başka firmanın 60 okuması, 10 bağlantı. Bağlantı tutarak bekleyen biçimde 10 yazma geçti, 17 okuma düştü, geçen okumanın ortancası 1.310 ms. Bu biçimde 30 yazmanın 30'u ve 60 okumanın 60'ı geçti; okuma ortanca 56, en çok 80 ms, yazma en çok 3,4 saniye.

**Bağlı kayıt silinemez.** Kaydı gösteren canlı bağ varsa ve bağlayan kayıt aynı istekte silinmiyorsa `record_linked`. Aynı istekte silinenler birbirini engellemez; biri düşerse öteki yeniden sorulur. Silinen kaydın kendi bağları aynı işlemde biter (`docs/04`: "bunu motor yapar"; geçmişte `by_engine`). Böylece **canlı bağın iki ucu da canlıdır** ve bir test bunu her işlemden sonra arar. Atama canlı kalır (karar 0014 §7).

**Geri getirme** olağan bir `edit` işlemidir. Kayıt ve onu silen işlemin motorca bitirdiği bağlar geri gelir; anahtarı yeniden hesaplanır, doluysa `key_taken`. Bağın hedefi bu arada silinmişse: bağ zorunluysa ya da anahtardaysa `target_deleted`, değilse bağ gelmez ve cevapta `notRestored` içinde söylenir. `project.trash_days` İş 5'te uygulanmaz: arşiv durumunun sütunu yoktur, çöp kutusu bütün silinenleri gösterir.

**Sınırlar:** toplu yazmada 1.000 kayıt, toplam 20.000 değer, bağ alanı başına 500 değişiklik; atamada 1.000 kayıt; geri almada 10.000 kayıt (içe aktarma sınırını İş 8 koyar).

**Gidiş geliş sayısı kayıt sayısına bağlı değildir.** Kapsam 5, onay 1. Yalnız sıradan alan değiştiren toplu yazma 8 deyimdir (tekrar, küme, kilit, kayıtlar, taraf ve kişiler, işlem, güncelleme ve firma sütunları, geçmiş), bağ, anahtar ve sayaçla en çok 16. Satır başına sorgu atan kod testte düşer (deyim sayısı sayılır).

### 5. Geçmişin biçimi

`record_change` satırı tek bir şeyin değişmesidir. `path` ya rolün alan listesindeki yazımdır ya da `@` ile başlayan üç addan biridir; başka biçim veri tabanı kısıtıyla reddedilir.

| Ne | `path` | `item` | `link_id` | `old_value`, `new_value` |
| --- | --- | --- | --- | --- |
| Düz alan | `weld_no` | | | Saklanan değer; boşsa SQL `null` |
| Grup alanı | `ndt.requirement_percent` | `rt` | | Saklanan değer |
| Bağ eklendi, bitti | `welders` | | bağ satırı | `{ "id", "position" }`; eklemede eskisi, bitişte yenisi boş |
| Bağın sırası | `welders` | | bağ satırı | İkisi de dolu |
| Bağın ek alanı | `welds.result` | | bağ satırı | Değer. Bağ bitince ayrıca yazılmaz: değerler biten satırda durur |
| Tablo satırı eklendi, çıktı | `test_results` | satır | | `{ "position" }` |
| Tablo hücresi | `test_results.value` | satır | | Değer |
| Kayıt açıldı | `@created` | | | Boş, `true` |
| Silindi, geri geldi | `@deleted` | | | `false`, `true`; geri gelişte tersi |
| Atama, bitirme | `@assigned_party` | | | Taraf kimliği (karar 0014 §7) |

- Açmada önce `@created`, sonra dolu her alan için bir satır yazılır (kural 5: alan başına satır). Bir işlemin içinde sıra `id` sırasıdır.
- Türetilenler yazılmaz: `derived`, `state`, firma sütunları, bağımlı kaydın `key` değeri.

**Göç `0026_record_core.sql`:**

| Tablo | Değişen | Neden şimdi |
| --- | --- | --- |
| `record_change` | `record_type text not null`; `item text`; `link_id uuid`, `(link_id, project_id)` → `record_link`; `by_engine boolean not null default false`; `path` için `CHECK` | Satır güncellenemez; sonradan doldurulamaz. `record_type`, işlem listesinin alan süzgecini kayda gitmeden sorması içindir (§8) |
| `operation` | `request_id uuid`; `(project_id, actor_id, request_id)` benzersiz (dolu olanlar); `reverts_operation_id` benzersiz (dolu olanlar) | Tekrar istek; bir işlem en çok bir kez geri alınır |
| `record_link` | `unique (id, project_id)` | Yukarıdaki yabancı anahtar; alt satır başka projeye bağlanamaz kuralı |
| `record_row` | `deleted_at`, `deleted_by` ve ikisini birlikte tutan `CHECK`, güncelleme yetkisi | Satır çıkarılamıyordu |
| `record` | `key_match` (üretilen), onun üzerinde benzersiz dizin eskisinin yerine; `(project_id, type, key)` canlı satırlar için sıralama dizini | §3, §8 |
| İşlev | `qualitek_fold(text)`: `İIı` harflerini `i` yapar, öteki Türkçe büyük harfleri ve ASCII'yi küçültür; değişmez (`immutable`), veri tabanının diline bakmaz. TypeScript karşılığı aynı örnek dosyasıyla sınanır | Eşleme ve arama |
| İşlev | `app_lock_records(uuid[], text[], boolean)`: `SECURITY INVOKER`, satır güvenliği altında çalışır; kaç satır kilitlediğini döndürür. İki dizi `rows from (pg_catalog.unnest(..), pg_catalog.unnest(..))` ile açılır: şemalı adla yazılan çok parametreli `unnest` çalışmaz (denendi) | §4 |
| İşlev | `app_project_person_names(uuid[], uuid)` | §7 |

Tablolarda bugün satır yoktur; `record_type` varsayılansız eklenir, satır varsa göç bilerek durur. `operation.reverts_operation_id` benzersizliği kurulum ve rol geri almasıyla uyumludur (yama zaten bir kez geri alınır); var olan testler bunu gösterir. İki `app_*` işlevi `exposure.ts` izin listesine gerekçesiyle, `app_lock_records` kilit yolu tablosuna eklenir. Yedek biçimi (İş 9) yeni sütunları taşır.

### 6. Geri alma

`POST /operations/:operationId/revert`, `{ "requestId" }`. Yeni bir `revert` işlemi yazar, kendi `record_change` satırlarını bırakır ve kendisi de geri alınabilir ("yinele"). Cevap: `{ "operationId", "reverted": n, "skipped": [{ "type", "id", "key", "code", "fields": [{ "path", "item" }] }] }`.

**Sıra**

1. İşlem satırı `for no key update nowait` ile kilitlenir. Yoksa ya da kişi içindeki hiçbir değişikliği görmüyorsa 404. `membership` ve `definition_change` (ve onun geri alınması) `not_revertible`. Geri alınmışsa `already_reverted`.
2. İşlemin bütün değişiklik satırları okunur; kayıtları, eski bağ hedefleri ve anahtar bağımlıları §4'teki tek sırayla kilitlenir. Açılmış kayıtlar `for update` alır.
3. **Yetki, bütün satırlar için.** Biri sağlanmazsa hiçbir şey yazılmaz: 403 `forbidden`, sayı ve kimlik yok.
4. **Değişmiş mi, alan alan.** Değişmiş olan atlanır ve listelenir.
5. Kalanlar olağan yazıcıya verilir; eski değerler **bugünkü** tanımla yeniden denetlenir.

**Yetki koşulları**

| İşlemdeki değişiklik | Aranan |
| --- | --- |
| Alan, bağ, tablo | Kayıt bugün görünür; `update` izni; `by_engine = false` satırların her yolu için `checkUpdate` (önceki ve sonraki hal). Motorun yazdıkları sorulmaz, onlarla döner |
| Bitmiş bağın dirilmesi | Hedef kişiye görünür (motorun silmede bitirdiği bağda aranmaz) |
| `@deleted` | `delete`, silinmiş kaydı da kapsayan süzgeçle (§7) |
| `@assigned_party` | `checkEndAssignment` (iki yönde de) |
| `@created` | `delete`; **ya da** işlemi yapan kişinin kendisi, bugün o türde `create` yetkisi ve kaydın dokunulmamış olması |

**Dokunulmamış** (karar 0014 §9), kilitten sonra, ayrı deyimlerle; `$ids` bu işlemin açtığı kayıtlardır:

```sql
-- 1. başka bir kişi değiştirmiş mi (atama da değişikliktir)
select distinct c.record_id from record_change c
  join operation o on o.id = c.operation_id and o.project_id = $p
 where c.project_id = $p and c.record_id = any ($ids) and o.actor_id <> $me;
-- 2. dışarıdan bağlayan canlı kayıt var mı
select distinct l.to_id from record_link l
 where l.project_id = $p and l.to_id = any ($ids) and l.deleted_at is null
   and not (l.from_id = any ($ids))
union
select r.parent_id from record r
 where r.project_id = $p and r.parent_id = any ($ids) and r.deleted_at is null
   and not (r.id = any ($ids));
-- 3. adım ya da ilk durum dışında geçiş var mı
select s.record_id from step_instance s where s.project_id = $p and s.record_id = any ($ids)
union
select h.record_id from state_history h
 where h.project_id = $p and h.record_id = any ($ids) and h.from_state is not null;
-- 4. silinmemiş ve kapsamda: kayıtların kendi okuması (işaret)
```

Kilit `for update` olduğu ve bağ kuran yol hedefi `for share` istediği için, denetimle silme arasında yeni bağ kurulamaz.

- `delete` yetkisi olmayan kişide koşullardan biri tek kayıtta bile bozuksa bütün işlem 403.
- `delete` yetkisi olan kişide 1, 2 ve 3 yetki değil **değişmişlik** sayılır: o kayıt silinmez, `changed` ya da `linked` koduyla listelenir. Yoksa bir Ctrl+Z, başkasının sonradan girdiği bilgiyi çöpe atardı. Kalan kayıt kümedeki başka bir kaydı gösteriyorsa o da kalır; sonuç değişmeyene kadar yinelenir.

**Değişmiş mi**

- **Alan ve hücre:** bugünkü değer, işlemin yazdığı `new_value` ile aynıysa geri alınır, değilse atlanır (`changed`). Ölçüt zaman ya da kişi değil değerdir: alan işlemin bıraktığı haldeyse, arada değişip dönmüş olsa da geri almanın üstüne yazacağı kimsenin bilgisi yoktur. Kişinin kendi sonraki düzeltmesi de atlanır: silmek onu yok ederdi.
- Aynı işlem bir alanı bir kez yazar; iki kez yazarsa ilk eski ile son yeni değer alınır.
- **Tekli bağ** bütündür: bugünkü canlı bağ, işlemin eklediği satırsa (ya da işlem yalnız bitirdiyse hiç bağ yoksa) eskisi `deleted_at` boşaltılarak dirilir, değilse atlanır.
- **Çoklu bağ** satır satırdır: eklenen satır hâlâ canlı ve ek alanları işlemin bıraktığı gibiyse biter; bitirilen satır dirilir (hedef silinmişse `target_deleted`, `max` aşılacaksa `too_many`).
- **Silme:** §4'teki geri getirme; `key_taken`, `target_deleted` satır koduyla atlanır.
- **Atama:** işlemin atadığı canlıysa biter. Bitirdiği için **yeni satır** eklenir (eski satır bitireni taşımayı sürdürür), o firmaya yeniden atanmışsa atlanır.
- Tanımda artık olmayan alan `field_gone`, bugünkü kurala uymayan eski değer `invalid` ile atlanır. Pasif seçim öğesi ve ayrılmış kişi uymaz sayılmaz.
- Anahtar çakışan kayıt bütün alanlarıyla atlanır (`key_taken`): numarası dönmeyip kalan alanları dönseydi satır yarım kalırdı.
- Her satır atlandıysa işlem yazılmaz: 200, `operationId: null`, `reverted: 0`. İşlem geri alınmış sayılmaz. Bir kısmı geri alınan işlem ikinci kez geri alınamaz.

Atlananların listesi izdüşümden geçer: görünmeyen kayıt zaten 403 verir, görünmeyen alan söylenmez.

### 7. Yetki bağlantısı

Yeni yetki kuralı yoktur; katmana, bu işin sorduğu yeni sorular eklenir. Hepsi `libs/engine/src/access/` içindedir:

| Parça | Ne için |
| --- | --- |
| `binFilter(delete izni, read izni)` | Silinmiş kayıtlar: iki izin de kapsamalı. İzdüşüm okuma işaretiyle. Bugünkü süzgeç silinmiş satırı hiç göstermez |
| `writablePaths(access, tür, hedef)` | Listedeki `can.writable`; `checkUpdate` ile aynı işlevlerden kurulur |
| `changeFilter(izin)` | "Bu `record_change` satırı bu kişiye görünür mü"; işlem listesi ve geçmiş ortak kullanır |
| `LinkedRow.link`, `LinkedRecord.link` | Bağ satırının kimliği. Bugün izdüşüm vermiyor; o olmadan aynı hedefe giden iki bağdan biri çıkarılamaz |
| `seesOtherParties(access, tür)` | Kişi "geniş" mi: o türde kapsamı `all` olan okuma izni var mı |
| Bağ süzgecinde kimlik | `{ "id" }` ile süzme (§1); hedef önce kişiye sorulur |

- **Çöp kutusu rotası** `read` bildirir, çünkü kapı `delete` eylemini yalnız yazan rotada kabul eder. İşleyici `delete` iznini `access` nesnesinden ister; `listDeleted` işlevi `RecordGrant<'delete'>` almadan derlenmez. İzin yoksa 403.
- **İşaret yanlış kullanılamaz.** Ham satır motorun dışına çıkmaz: okuma işlevleri `ProjectedRecord` döndürür, `RecordRow` dışa verilmez. Süzgeci kuran, sütunu yazan ve okuyan tek yardımcıdır (`markedRows`): çağıran işaret sütununa ad vermez, başka süzgeçle okuyamaz. Bağların hedefleri tek deyimde, tür başına ayrı süzgeçle okunur (`case t.type when …`), okurken süzgeç `t.type` ile seçilir. Kaynak taraması, `libs/engine/src/records` ve `access` dışında kayıt tablosu adı geçen SQL'i yakalar.
- **Yazmada** işaret ve `recordParties` kilitten **sonraki** deyimdedir; `WriteTarget` ikisinin aynı satırdan olduğunu sorar.
- **Kişi adları.** `app_project_person_names(p_user_ids uuid[], p_party_id uuid)`: `SECURITY DEFINER`, `(user_id, display_name)` döndürür. Yalnız oturumda yazılı projede (`app.project_id`) üyelik satırı olan ya da projenin firma hesabında üyelik satırı olan kişiler; `p_party_id` doluysa yalnız o tarafın üyeleri. E-posta döndürmez, en çok 1.000 kimlik alır. Öteki `app_*` işlevleri gibi oturum özeti **almaz**: kayıt işleyicisi özeti bilerek görmez (karar 0014 §11). Kapsam ayarı ancak erişim sorulduktan sonra yazıldığı için proje dışına ad veremez; bir proje içindeki her üyelik satırını uygulama rolü bugün de okuyabiliyor, yeni olan yalnız addır. Seçenek değildi: özeti kayıt işlevlerine vermek.
- **Kim "başka firmadan":** geniş kişi herkesi adıyla görür. Dar kişi kendisini ve kendi tarafının bugünkü üyelerini görür; ötekiler `{ "other": true }` olur ve **kimlikleri cevaba yazılmaz**. Bu, izdüşümden sonra, `user` tipindeki her alanda, `created_by`, `updated_by`, geçmiş ve işlem listesinde aynı işlevle yapılır; çevrilmemiş kişi kimliği cevap tipine sığmaz (markalı tip).
- **Taraf adları** kayıtta görünür (yazma kutusunda da bütün adlar vardır). Geçmişte dar kişiye başka tarafın adı verilmez: `{ "other": true }` (karar 0014 §9).

Süzme, sıralama ve arama `queryPath` ve `valueQuery` dışında yol açmaz; `RecordStore` bağlaması tek yerdedir: `data`, grup yolu, `derived`, `state` ve motor sütunları.

### 8. İşlem listesi, geçmiş ve hız

**İşlem listesi** (`GET /operations?limit=50&before=<id>`). Bir kayıt işlemi, kişiye **görünen en az bir değişikliği** varsa listededir. Görünen değişiklik:

- kayıt görünür, `path` o kaydı kapsayan izinlerden birinde görünen alandır (`whole` ile kapalıysa değildir), ya da `@created` ya da `@deleted` (geri geliş);
- bağın ek alanında ayrıca hedef görünür olmalıdır (karar 0014 §9: yalnız adı gizlenseydi "bir satırın sonucu red oldu" okunurdu);
- `@assigned_party`: `assignmentFilter`;
- **silinmiş kayıtta** yalnız `@deleted` satırı, ve yalnız `delete` izni kaydı kapsayan kişiye. Kaydı silen işlem böyle görünür ve oradan geri alınır; silinmiş kaydın eski düzenlemeleri görünmez.

Kayıt sayısı aynı ölçütle sayılır. Tanımda olmayan yol kimseye görünmez. `actorId` yerine `actor` döner. Birden çok tür olabildiği için ölçüt katıdır: dar kişiye ad ancak kendisi, kendi tarafı ya da kişi düzeyi varsa verilir; okuduğu **her** türde geniş izni olan kişi herkesi görür. `state`: `open`, `reverted`, `not_revertible`. İmleç son dönen işlemin kimliğidir, atlanan bir işleminki değil: kimlik zamanı söyler.

**Geçmiş** (`GET .../history?limit=50&before=<id>`): kaydın görünen değişiklikleri `id` sırasıyla yeniden eskiye, işleme göre gruplu: `{ "operationId", "kind", "actor", "at", "changes": [{ "path", "item", "link", "old", "new", "byEngine" }] }`. Süzgeç SQL'dedir, sonradan ayıklanmaz: ayıklansaydı kısa sayfa ya da imleç gizli bir değişikliğin zamanını söylerdi. Bağın hedefi görünmüyorsa değer `{ "hidden": true }`, ek alan satırı hiç çıkmaz. Bir işlem sayfa sınırında bölünebilir; ekran aynı `operationId` olanları birleştirir. Kaydın "önceki numaraları" tekil okumadadır (`previousKeys`).

**Sorgu biçimi.** Alan süzgeci düz bir `and` olarak eklenince iki kişide liste 0,8 saniyeden 2,7 ve 1,2'den 4,9 saniyeye çıktı: veri tabanı bütün geçmişi baştan okuyup birleştiriyordu. İçteki alt sorgu `offset 0` ile bitince eski plan geri geldi:

```sql
exists (select 1 from (select c.record_id from record_change c
                        where c.operation_id = o.id and <proje> and <alan süzgeci> offset 0) c
         where (c.record_id in (select unnest(s.ids) from s)) is true)
```

`offset 0` tek başına, dıştaki koşula konunca ise dakikalarca sürdü. İki yazım da bozma testidir ve plan testi `record_change` üzerinde sıralı tarama olmadığını sınar.

**Prototip ölçümleri** (23 Aralık 2026; PostgreSQL 18.7, 25 göç ile bu kararın göçü, satır güvenliği açık, uygulama rolü; `bench/access` verisi: 100.000 kaynak, 108 alan, 900.000 bağ, 1 milyondan çok geçmiş satırı; tek bağlantı, veri bellekte, istemciden ölçülen süre, beş koşunun ortancası, parantezde en uzunu; HTTP ve kapsam payı yok; makine tam boş değildi). Prototip ve veri tabanı silindi.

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

Süzgecin bedeli yüzde 20'nin altındadır. Süreler 0014'ün tablolarından yüksektir: yazma denemeleri geçmişin başına 1.000 ile 5.000 kayıtlık otuz işlem bırakmıştı, yani "az önce toplu yükleme yapılmış proje" hali. Bu hal bugünkü sorguda da sınıra dayanıyor. **5-1b** ölçümü hem 0014'ün verisiyle hem bu başlangıçla yapar ve ilk aday olarak sayının 1.000'de kesilmesini ("1.000'den çok") dener: süreyi büyük işlemlerin satırlarını saymak uzatıyor. Sınırı aşan kalırsa nedeni buraya yazılır. Hazır rollerde olmayan "15.000 kayıt, işlem yok" kişisi için yol aranmaz.

**Hız ölçütleri**

| Ne | Sınır (veri tabanı süresi, 100.000 kaynak) |
| --- | --- |
| Liste sayfası, bağları ve adlarıyla; sayı; tekil | 750 ms; iki izinde 1.200 |
| Kaydın geçmişi, seçenek kutusu, numara araması | 300 ms |
| 1.000 kayıtlık toplu yama, geri alınması | 1.500 ms (HTTP üzerinden 3 saniye, karar 0009) |
| 1.000 kayıt açma, 40 alan | 3.000 ms |
| Tek hücre, HTTP üzerinden | 200 ms |
| İşlem listesi | 750 ms; iki izinde 1.200 |

Ölçüm `node bench/records/run.ts` ile yinelenir. Bir yazma 2 saniyeyi geçerse İş 5'in "boşalan yer anahtara göre de verilir" ölçütü (karar 0018, "Sonuçları") kodlanır; ölçülen süreler bunu bugün gerektirmiyor ve karar bu cümledir.

### 9. Atama

- `POST /records/:type/assign`: `{ "requestId", "partyId", "ids" }`. Kayıtlar `for no key update` ile kilitlenir, işaret ve firmalar ayrı deyimde okunur, her biri `checkAssign` ile sorulur. Satır kodları: `not_found`, `forbidden`, `party_not_allowed`, `already_assigned`. Tek kayıtta kod HTTP cevabıdır. `version` istenmez ve artmaz: atama kaydın bir özelliği değildir.
- `unassign` aynı biçimdedir, `checkEndAssignment`; atanmamış kayıt `not_assigned`.
- Biten işin yeniden verilmesi her zaman yeni satırdır. Kilit altında arandığı için aynı kaydı aynı firmaya atayan ikinci kişi `already_assigned` alır; yarışta gelen `23505` yeniden başlatır ve aynı cevaba varır.
- Silinmiş kayıt atanamaz.
- `GET .../assignments`: canlı satırlar `assignmentFilter` ile; `{ "party", "by", "at" }`. `assign-options`: türün `assignable` listesindeki taraflar ve `hasPeople` (o tarafın `assigned` kapsamlı rolü olan etkin üyesi var mı; motor derlenmiş rollerden bulur).
- **Öneri** (karar 0014 §7), kendiliğinden atama yok. Açma cevabı: yeni kayıt kendi türünden bir kayda bağlanıyorsa ve o kayıt atanmışsa `suggest: [{ "id", "party" }]`. Atama cevabı: atanan kayda bağlanan, atanabilir türden ve bu firmaya atanmamış kayıtların tür başına sayısı (`related: [{ "type", "field", "count" }]`). İkisi de kişiye görünen kayıtlardan ve yalnız `assign` yetkisi olana.

## Kabul ölçütlerinin karşılığı

| `docs/05`, İş 5 | Nerede | Parça |
| --- | --- | --- |
| Bilinmeyen alan, yanlış tip reddedilir ve söylenir | §1 kodlar, §2 | 5-2, 5-4a |
| Bağ değeri katı okunur | §2 "Bağ" | 5-2 |
| Anahtarı değişen kaynağa bağlılar bağlı kalır; eski anahtar bulunur | §3 | 5-4b, arama 5-3 |
| 1.000 kayıtlık yama tek işlem, tek çağrıyla geri; değişmiş alan atlanır ve listelenir | §4, §6 | 5-4b, 5-5 |
| Aynı sürümden ikinci yazan reddedilir | §1 "Çakışma" | 5-4b |
| Silinen çöpte görünür, geri getirilir | §4, §7 | 5-4b |
| Adım alanlarına yazma reddedilir | §2; içe aktarma aynı yazıcıyı kullanır | 5-2 |
| Yazan yol proje kuralına uyar, kurulumla yarışı sınanır | §4, 1. adım; `scope.locked` sürümü | 5-4a |
| Bir kişinin tek kurulum isteği, fazlası beklemeden ret | Kurulum ve geri alma rotalarına `atOnce` 1. 0018 bekleyeni belleğe aldığı için havuz bugün de korunuyor; ölçüt sözüyle de karşılanır | 5-4a |
| Kilitli kayda gelen yazma bağlantı tutmaz | §4 "Bağlantı tutmadan bekleme" | 5-4a |
| 1.000 kayıtlık yama ve geri alma süreyle ölçülür | §8 | 5-4b, 5-5 |
| Yer, anahtara göre de verilir (saniyeler süren yazma gelirse) | §8 son paragraf: gelmiyor, eşik yazılı | |
| Ters sırayla yazan iki toplu iş kilitlenmez | §4, 3 ile 5 ve 9 | 5-4a, 5-5 |
| (Önce) İşlem listesi yalnız görünen alanı sayar | §8 | **5-1b** |
| (Önce) `actorId` ham verilmez | §7, §8 | **5-1b** |
| İşlem listesi yeniden ölçülür | §8 | 5-1b |
| Atama ve bitirme | §9 | 5-6 |
| Silen işlem listede ve geri alınır | §8 | 5-1b (süzgeç), 5-5 |

Karar 0014'ün İş 5'e önerdiği ek ölçütler de bu parçalara girer: kişi adları (5-1a), "Firması yazılmamış" (5-3 süzgeç, 5-4a uyarı), bağdan geçen değer (5-3), firma sütunlarının ayrışmaması ve kanarya (her parça kendi rotalarıyla), geri alma koşulları (5-5), taşeron, WPS sahibi, izometri ve NDT dosyası senaryoları (`access_example.json` tanımıyla; dosya adresi 5-7), atama önerileri (5-6), anahtarda taraf (5-2).

## Testler

- **Saf (5-2):** her tip için geçerli, sınırda, yanlış ve boş değer; NFC, kırpma, `\n`; 0,1 + 0,2 ve 15 basamak; 29 Şubat; pasif öğe; grup ve `only_for`; bağın her yanlış biçimi; anahtar: boş parça, kaçış, yinelenen baş, farklı izometrili spool, taraf, döngü; `qualitek_fold` iki dilde. Uydurma tanımla; hazır üç paketin her türü derlenir.
- **Okuma:** koşul dilinin her işleci, SQL ile bellek içi değerlendirici rastgele verilerde aynı sonucu verir; `null` kuralları; gizli alanla süzme, sıralama, sütun; bağdan geçen gizli değer; sayfaların birleşimi listenin kendisidir; çöp kutusu yetkisi; tanımı değişmiş alandaki bozuk değer listeyi düşürmez.
- **Yazma:** her yanlış satırın ötekileri durdurmaması; deyim sayısının 1 ve 1.000 kayıtta aynı olması; her işlemden sonra genel değişmezler: canlı bağın iki ucu canlı, `findPartyMismatches` boş, `key` yeniden hesaplananla aynı, `data` içinde `null` yok, değişen her değerin bir geçmiş satırı var.
- **Geçmişten geri kurma:** rastgele işlem dizilerinden sonra kaydın hali yalnız `record_change` okunarak yeniden kurulur ve satırla karşılaştırılır.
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
11. Kilit iki ayrı sorguyla (önce yazılan, sonra hedef) alınır; hedef kilitlenmez.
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
23. Alan süzgeci düz `and` ile ya da dıştaki `offset 0` ile yazılır (plan testi).
24. `actor` kimliği dar kişiye gider; ad işlevi başka projenin kişisini verir; e-posta döner.
25. Geçmiş süzgeci SQL'den sonra uygulanır (sayfa kısalır); görünmeyen hedefin anahtarı çıkar.
26. Çöp kutusu `read` ile açılır.
27. Liste tek aşamada okunur; sıranın sonuna `id` eklenmez.
28. Güvenli çevirme kaldırılır.
29. `requestId` başka kişininkiyle eşleşir; tekrar istek yeniden yazar.
30. Atama `version` artırır; bitirmenin geri alınması eski satırı diriltir.
31. Toplu yazma satır başına sorgu atar (deyim sayısı).
32. Doğrulama, kilit altında okunan sürüm yerine önbellekteki eski sürümle yapılır.

## Parçalar ve sıra

Yetki ve veri bütünlüğü işidir: her parça ayrı dalda biter, sıkı denetlenir.

| Parça | İçerik | Beklediği | Göç |
| --- | --- | --- | --- |
| **5-1a Geçmişin biçimi** | Göç (§5), `path` okuyan ve yazan tek yardımcı, `qualitek_fold`, `app_lock_records`, kişi adları işlevi, veri tabanı testleri, `seed.ts` ve `bench/access` uyarlaması | | Var |
| **5-1b İşlem listesinin süzgeci** | `changeFilter`, silinen kayıt, `actor`, ölçüm (§8). Rota değil, motor. "İlk kayıt rotasından önce" ölçütleri burada kapanır | 5-1a | |
| **5-2 Kayıt modeli** | `compileRecords`, alan denetimi, bağ ve tablo değerleri, anahtar, bellek içi koşul; saf | (5-1a ile aynı anda başlayabilir) | |
| **5-3 Okuma** | Rota 1 ile 5, `binFilter`, `markedRows`, koşulun SQL'i, kısa ad, kanarya | 5-1b, 5-2 | |
| **5-4a Açma** | Yazıcının iskeleti: kilit, bekleyici, tekrar istek, sayaç, geçmiş; rota 6 ve 7 (yalnız `create`); örnek veri betiği | 5-1b, 5-2 (5-3 ile aynı anda) | |
| **5-4b Değiştirme ve silme** | Rota 7'nin kalanı, 8 ile 10; anahtar zinciri, `can` | 5-3, 5-4a | |
| **5-5 Geri alma ve geçmiş** | Rota 11 ile 13 | 5-4b | |
| **5-6 Atama** | Rota 14 ile 16, öneriler | 5-4b; geri alması 5-5 | |
| **5-7 Dosya** | Kendi karar kaydıyla: `file` tablosu, depo, yükleme, indirme, sınırlar. İş 7'nin formundan önce | 5-4b | Var |

**Görünen sonuç öne alınır.** İş 6'nın salt okunur ilk hali (**6a**: Weld log tablosu, dondurulmuş anahtar sütunları, sıralama, süzgeç, kaydırma) **5-3'ten sonra başlar**; `viewDefinition` onun içindedir. Proje sahibi onu, tabloda satır olması gerektiği için, **5-4a da bitince** görür: 5-3 ile 5-4a aynı anda yürür. Örnek veri betiği (`scripts/demo-records.ts`) geliştirme veri tabanındaki seçilen projeye uydurma izometri, spool ve kaynakları 5-4a'nın yazıcısıyla ekler; doğrudan SQL yazmaz, üretimde çalışmaz. En kısa zincir: 5-1a, 5-1b ve 5-2, sonra 5-3 ve 5-4a, sonra 6a. Tablonun yeri proje kabuğudur (2-4). Hücre düzenleme (6b değil, İş 6'nın kalanı) 5-4b ve 5-5'i bekler.

**Güncellenecek dokümanlar:** `docs/03` (anahtar, boş değer, `key_history`), `docs/04` (yeni sütunlar, `path` tablosu, "boşluk bırakmaz", "kullanıcıya sorulur"), `docs/05` (5-7 satırı; İş 8'e eski otomatik numaralar), karar 0011 §4 ve 0018 (yeniden çalışan işlev), 0014 "Bilinen sınırlar" (`parent`, silme işlemi, değeri bağ olan toplam), `db/migrations/README.md`, `docs/sozluk.md`, `docs/bekleme-listesi.md` (`pattern` sınırı, doğal sıra), `CLAUDE.md`.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Açmada bütün değerleri tek geçmiş satırına yazmak | 1.000 kayıtta geçmiş 945 yerine 32 ms sürüyor ve satır sayısı yaklaşık kırkta bire iniyor; ama kural 5 alan başına satır ister ve gizli alan süzgeci ikinci bir biçim öğrenirdi. 100.000 satırlık ilk yüklemede (yaklaşık 4,7 milyon satır, 1,2 GB, bir buçuk dakika) İş 8 bunu ölçümle yeniden sorar; kural değişikliği proje sahibinin onayını ister |
| İşlem kimliğini istemciden almak | İşlem listesinin sırası bozulurdu |
| İmleçle sayfalama | Kaydırma çubuğuyla ortaya atlanamaz; `offset` ölçüldü ve yetiyor |
| Reddedilen hücreyi atıp satırın kalanını yazmak | Yetki kaydın son haline bağlı; kısmi satır denetlenmemiş bir hal üretir. Ekran zaten önceden ayıklar |
| Kilidi `lock_timeout` ile veri tabanında beklemek | 30 yazmada başka firmanın 60 okumasından 17'si düştü |
| Bütün kümeyi tek güçle kilitlemek | Aynı izometriye kaynak açan iki kişi birbirini beklerdi |
| Bağımlının sürümünü artırmak | İzometri adı değişince yüzlerce kaynakta açık düzenleme çakışırdı |
| Anahtarda etiket ve firma adı | Etiket ya da ad değişince bütün anahtarlar değişirdi |
| Geri almada "arada değişti mi" sorusunu sürümle ya da zamanla sormak | Başka alanın düzenlenmesi bütün satırı atlatırdı |
| Tablo alanını `data` içinde tutmak | `record_row` tablosu ve `docs/04` bunu ayırmış; Faz 2'nin toplamları satır ister |
| Silinen kaydın bağlarını canlı bırakmak | Her sorgu iki ucu da sormak zorunda kalırdı; unutulan biri yanlış sayar |

## Bilinen sınırlar

- Dosya yüklenemez; zorunlu çizim denetlenmez (5-7'ye kadar).
- Anahtar ve metin sıralaması harf harftir: `W10`, `W2`'den önce gelir. Sayıya bakan sıra denendi, ilk sayfayı 2 yerine 144 ms yapıyor ve sonradan eklenebilir; bekleme listesine yazılır.
- Sayfalar arasında kayıt eklenir ya da silinirse bir satır yinelenebilir ya da atlanabilir.
- Bir kaydın geçmişi yalnız kendi alanlarını gösterir: kaynağın geçmişinde "NDT raporuna eklendi" yazmaz, raporunkinde yazar.
- Dar kişi, `delete` yetkisi yoksa kendi geri aldığı açmayı "yinele" ile geri getiremez.
- Kişi firma değiştirirse eski yazdıkları yeni firmasının adıyla sayılır: "başka firmadan" sorusu bugünkü üyeliğe bakar.
- Kaydın firması yazma sırasında kişiden çıkarsa yazma geçer, kişi kaydı artık görmez.
- Seçim ve taraf parçalı anahtarda arama, etiketi ya da firma adını bulmaz.
- Çöp kutusu süresizdir (`trash_days` uygulanmaz).
- `requestId` aynı, içeriği farklı ikinci istek ilkinin cevabını alır.
- Kişi başına istek sınırı süreç başınadır (karar 0018 ile aynı).
- `record_change.record_type` ile kaydın türünün aynı olduğunu veri tabanı değil, tek yazıcı ve bir test sağlar.

## Bulunan çelişki ve boşluklar

| Nerede | Çelişki ya da boşluk | Taslağın yolu |
| --- | --- | --- |
| `piping` ile `docs/05` | Çizim zorunlu dosya, dosya yükleme hiçbir işte yok | §2: engellemez, 5-7; proje sahibine soruldu |
| `docs/04` anahtar örneği ile paketler | Spool'un anahtarı izometriyi de taşıyor, düz birleşim iki kez yazar | §3 yinelenen baş kuralı |
| `docs/04` "boşluk bırakmaz" ile 0014 "boşluklar" | Biri sayacı, öteki geri alınanı anlatıyor | §2: numara yeniden verilmez |
| `docs/04` "kullanıcıya sorulur" ile `docs/05` "atlanır ve listelenir" | Geri almada değişmiş alan | `docs/05` geçerli |
| `docs/03` ile `docs/04` | Eski anahtar yalnız `key_history` ile mi, her zaman mı | Her zaman yazılır, yalnız işaretlide gösterilir |
| 0014 "açık soru 2" ile `core` | "Anahtarda taraf desteği cevaba bağlı" denmiş; `staff` anahtarında bugün var | §3: her durumda desteklenir |
| 0018 "işleyici iki kez çalışmaz" ile 0014 §11 "baştan başlar" | | §4: yalnız kayıt rotasında ve yalnız veri tabanı işi yinelenir |
| `docs/04`, `trash_days` arşivi | Arşiv durumunun yeri yok | Uygulanmaz, bilinen sınır |
| 0014 §9 (ad işlevi) ile §11 (işleyici özeti almaz) | Depodaki işlevler özetle çalışır | §7: kapsam ayarına bağlı işlev |
| Anahtarsız türler | `record.key` zorunlu, dört türün `key` alanı yok | §3: sütunda kimlik, cevapta `null` |
| `docs/05` kurulum ölçütü ile 0018 | "Beklemeden ret" ile kişi başına 20 bekleyen | `atOnce` 1 |

## Açık sorular (proje sahibine)

`docs/acik-kararlar.md` içinde sade dille, "Kayıt tabloları" başlığında (8 ile 10). Hiçbiri kodlamayı durdurmaz.

| Soru | Cevaba kadar | Başka cevapta değişen |
| --- | --- | --- |
| 1. İzometri çizimi yüklenmeden açılabilir mi | Açılır, uyarı verir | "Hayır" ise 5-7 zorunluluğu uygular; Excel yüklemesi çizimsiz izometri açamaz. "Evet" ise pakette `required` kalkar |
| 2. Aynı kaynakçı bir kaynakta iki sırada yazılabilir mi | Yazılamaz | "Evet" ise `through` taşımayan bağda yinelemeye izin verilir (motor) |
| 3. `w01` ile `W01` aynı numara mı | Aynı | "Farklı" ise benzersiz dizin `key` üzerine döner (tek göç) |
