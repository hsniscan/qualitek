# Karar 0034: Excel dosyası yükleme (İş 8)

Durum: tarif (31 Aralık 2026), kod yok; tasarımı denetlenecek. Proje sahibinin 190 ile 199 arasındaki kararlarını uygular (`docs/acik-kararlar.md`). Altı ekranın taslağı onaylandı. Karar 0005 §8'i ve karar 0027'nin "bir yapıştırma = bir istek" kuralını dosya için değiştirir; 0027'nin okuma, soru ve numara kuralları (§2, §3, §5, §6) geçerlidir ve burada yinelenmez.

## Bağlam

Kişi weld log'unu Excel'de tutuyor. İstenen iki şeydir: projenin ortasında başlayanın tek dosyayla kurulması ve aynı dosyanın yenisi her yüklendiğinde yalnız farkın sorulması. Olmayan eklenir, aynı olan atlanır, farklı olan onayla değişir.

Hazır olanlar: `apps/web/src/grid/paste/` (başlık, eşleme, sorular, değer okuma), yazıcının üç parçası ve `resumeOperation` (0019 §4), `resolve`, benzer numara (`model/alike.ts`), geri alma, işlem listesinin rotası. Eksik olanlar: dosya okuyucu, karşılaştırma, parça kaydı, 10.000'den büyük geri alma, saklanan eşleme, toplanan alana değer yazma.

İki gerçek düzen (adsız): 11.659 satır ve 100 sütun, tek başlık; 70.879 satır ve 87 sütun, iki katlı başlık, 255 yinelenen numara.

## Karar

### 1. Akış

1. **Dosya seç.** Dosya tarayıcıda, Web Worker içinde okunur. Sunucuya dosya gitmez ve saklanmaz; yalnız adı, SHA-256 özeti ve sayıları yazılır.
2. **Eşle.** Tanınan dosyada bu sayfa açılmaz (§6).
3. **Programda olmayanlar** (§4). Yoksa açılmaz.
4. **Karşılaştır** (§3). Buraya kadar hiçbir kayıt yazılmaz.
5. **Yaz**, parça parça (§2). Sonunda sayılar ve "Yüklemeyi geri al".

"Excel yükle" düğmesi, `submit_step` taşımayan bir `imports` girişi olan tabloda, o türde `import` ile birlikte `create` ya da `update` hakkı olana çizilir. Ekran tür adı bilmez.

### 2. Yazma hattı

**Tek `import` işlemi, birçok parça.** Bir parça en çok 400 kayıt, 20.000 değer ve 2 MiB'dir; geniş satırlarda küçülür. Her parça kendi veri tabanı işlemidir. `import_chunk` satırı, sayılar ve veri **aynı işlemde** yazılır: parça ya bütünüyle vardır ya yoktur.

`POST /imports/:runId/chunks/:part` (`runId` istemcide üretilir; ilk parça yüklemenin başlığını da taşır, sonuncusu `last: true` der):

1. Kapsam açılır, haklar yeniden sorulur, toplu yazma yeri istenir (0018 §4).
2. `(runId, part)` yazılmışsa: gövdenin özeti aynıysa saklı cevap döner (`replayed`), farklıysa 409 `chunk_taken`. Sıradaki parça değilse 409 `chunk_out_of_order`.
3. İlk parçada `prepareRows`, `openOperation`, `writeRows`; sonrakilerde `resumeOperation`, `prepareRows`, `writeRows`. İkinci bir yazıcı yazılmaz.
4. `import_chunk` eklenir, `import_run` güncellenir.

Bütün satırları reddedilen parça işlem açmaz ama kaydı yazılır. Reddedilen satır ötekileri durdurmaz; nedeni parçada saklanır, değeri saklanmaz.

| Durum | Ne olur |
| --- | --- |
| Cevap kaybolur | Aynı parça aynı numarayla yinelenir, ikinci kez yazılmaz |
| Sekme kapanır, bağlantı kopar | `writing` durumundaki yüklemenin son parçası 2 dakikadan eskiyse her yerde "Yarım kaldı 640 / 1.181" yazar. Durum saklanmaz, hesaplanır |
| Sürdürme | Aynı kişi aynı dosyayı seçer (özet aynıdır). Dosya **yeniden karşılaştırılır**: yazılanlar "aynı" çıkar, kalanlar aynı işleme yeni parçalarla yazılır. Nerede kalındığı ayrıca tutulmaz |
| Kişi çıkarılır, tarafı ya da tanım değişir | Sonraki parça yazılmaz (`not_resumable`, `party_changed`, `definition_changed`), nedeni söylenir. Yazılan bölüm geri alınabilir; kalanlar yeni yükleme olarak karşılaştırılır |
| Yazarken geri alma istenir | Geri alma işlem satırını veri tabanında bekler, parça onu `nowait` dener. İstemci parçalar arasında en az 100 ms bırakır. Geri alma başlayınca sonraki parça `not_resumable` alır |
| Kayıt arada değişti | Satır, karşılaştırmada okunan `version` ile gider; `version_conflict` alan yazılmaz, sonda "arada değişti" diye listelenir |

**Projenin sırası:** 400'lük parça 0,6 sn ölçüldü, sınır 5 sn (X9). Aynı kişinin aynı anda tek parçası yürür.

**Yeni tablolar** (göç `0044_import.sql`; üçü de `account_id`, `project_id`, satır güvenliği, silme yok):

| Tablo | Sütunlar |
| --- | --- |
| `import_run` | `id`, `operation_id` (ilk yazmaya kadar boş), `record_type`, `mapping_id`, `file_name`, `file_hash`, `file_rows`, `planned`, `opened`, `changed`, `refused`, `last_part`, `status` (`writing`, `done`, `undoing`, `undone`), `chunk_at`, `finished_at`, `created_by` |
| `import_chunk` | `run_id`, `part` (birlikte benzersiz), `digest`, `record_ids`, `opened`, `changed`, `refused` (satır ve kod), `undone_at`, `undone_by` (geri alma işlemi). Yalnız son iki sütun güncellenir |
| `import_mapping` | §6. Tablo burada, işlevleri 8-5'te |

Aynı göç `operation.revert_part` sütununu (varsayılan 0) ekler ve `operation_reverted_once` dizinini `(reverts_operation_id, revert_part)` yapar. `app_project_purge_step`, `INSTALL_TABLE_CLASSES`, yalıtım testi ve satır üreticisi güncellenir. `import_run` satırını yükleyen ile, o türde `import` hakkı ve bütün firmalar kapsamı olan kişi okur; dosya adı başkasına verilmez.

**Geri alma.** Her büyüklükteki yükleme aynı yoldan geri alınır; rota 13 `import` işleminde `not_revertible` döner.

1. **Önce yetki:** `POST /imports/:runId/undo/check` parçaları yazmadan sorar (0019 §6 koşulları). Biri "hayır" ise geri alma başlamaz.
2. `POST /imports/:runId/undo` her istekte geri alınmamış **en son** parçayı geri alır: önce kaynaklar, sonra spool ve isometric. Kayıtlar `import_chunk.record_ids` ile okunur, bütün işlem okunmaz.
3. Yazma `undo/` planlarıyla yapılır; her parçada haklar yeniden sorulur, asıl engel budur. Denetimden sonra dokunulan kayıt atlanır ve listelenir. Atlananın kodu, kişinin görmediği bir bağı söylemez.
4. Aynı kişi tek `revert` işlemini sürdürür (`resumeOperation` `revert` için açılır). Kişi, tarafı ya da tanım değişmişse yetkili kişi kalan parçaları **yeni** bir `revert` işlemiyle alır (`revert_part` 1, 2...). Yoksa yarısı geri alınmış yükleme sonsuza kadar öyle kalırdı.

Yüklemenin geri alınması yinelenmez (Ctrl+Y yoktur): dosya yeniden yüklenir.

### 3. Karşılaştırma

`POST /records/:type/import/compare`, yalnız okur; gövde sınırı parçanınki gibidir, kişi başına aynı anda bir istek.

- **Anahtar.** Bağ metinleri önce tekilleştirilip `resolve` ile çözülür. Numara `buildKey` ile kurulur, kayıtlar `key_match = any(...)` ile tek tablodan okunur (birleştirme yok: 0019, "Yanılan sorgu planı"); bulunamayan `record_key_history` içinde aranır.
- **Satır başına cevap:** `new`, `same`, `differs` (yalnız farklı alanlar ve bugünkü değerleri), `refused`; `id`, `version`, eski numarayla bulunduysa bugünkü numara, karışabilen numaralar (0027 §3). Eşitliği sunucu, `checkWrite`'ın kanonik değeriyle söyler; istemci karşılaştırmaz.
- **Görünmeyen kayıt olmayanla aynı cevabı alır** ("yeni"). Yazarken `key_taken` olur ve satır "bu numara kullanılıyor" diye listelenir.
- **Alan yetkisi:** kişiye kapalı sütun hedef listesinde yoktur; yazamadığı sütun gri durur; yalnız o satırda kilitli hücre atlanır ve sayılır.
- **Boş hücre hiçbir değeri silmez** (118). `-`, `N/A` bir kez sorulur.
- **Dosya içi yineleme yazmadan önce, bütün dosyada** aranır: önce katlanmış numarayla, sonra bulunan kayda göre (iki yazım aynı kaydı bulabilir). Her hücresi aynı satırlar bir kez yazılır; farklıysa **hiçbiri** yazılmaz.
- **Hatalı hücre:** numaranın parçasında ya da yeni kaydın zorunlu alanındaysa satır yazılmaz; başka hücredeyse yalnız o hücre yazılmaz. İkisi de satırı ve sütunuyla listelenir. Programda olmayan WPS bu kurala girer; o yarısı S1'in cevabını bekler.
- **Farklı olanlar** hücre hücre, işaretli gelir. "Boşken dolacaklar" tek satırda toplanır. Eski numarayla bulunan ve karışabilen satırlar ayrı gruptadır, **işaretsiz** gelir.

### 4. Programda olmayanlar

Hangi türün açılabildiğini tanım söyler: `imports.<id>.open` bir bağ alanları listesidir (weld log'da `line`, `iso`, `spool`, `welders`). Listede olmayan (WPS, PQR, test paketi) açılmaz, "önce listesine girin" denir.

- Her tür ayrı listelenir, tek onayla açılır. Açılanlar **aynı işlemin ilk parçalarıdır**; sıra bağ yönünden çıkar (line, isometric, spool, welder, weld). Yükleme geri alınınca onlar da gider.
- **Hak yükleyenindir ve sunucudaki tek yetki katmanında sorulur:** ana türde `import`, açılan her türde `create`. Yetmiyorsa o tür işaretlenemez ve açabilen rollerin adı yazar; öteki türler yine açılır. Rolleri göremeyen kişiye ad yerine "yetkiniz yok" denir.
- **Açılan kaydın değerleri** satırlardan gelir: açılan türün bir bağı ya da firması, satırların hepsinde aynı değerse yazılır, değilse boş kalır ve söylenir. Zorunlu olup dosyada bulunmayan alan (isometric'te Revision) tür başına bir kez sorulur.
- **Kaynakçı** firması, numarası, satır sayısı ve ilk ile son kaynak tarihiyle listelenir. Birden çok firmada geçen numarada firmayı kişi seçer. Adı ve durumu boş kalır (0025 §3). Sütun **proje numarası** sayılır; "firma numarası" seçeneği ve deneme numarası (T001) denetimi karar 0025'in K-2 parçasını bekler, o güne kadar seçenek çizilmez.
- **Firma** kayıt değil taraftır: `app_party_add` ile, yazma başlamadan, ayrı isteklerle açılır; türünü kişi seçer, yalnız `manage_users` hakkı olan açar. Benzer adlı taraf önerilir, kendiliğinden birleştirilmez. Göç `0045_party_close.sql`: `party.closed_at`, `party.import_run_id`. Geri alma bitince o yüklemenin açtığı ve hiçbir canlı kayıtta, üyelikte ve davette geçmeyen firma kapanır, seçimlerde çıkmaz; aynı adla açma onu yeniden açar. Geri alan kişinin firma hakkı yoksa firma açık kalır ve söylenir.
- **Bir hücrede birden çok kaynakçı** (`K-014 / K-027`): `/`, `,`, `;`, `+`, `&` ve satır sonunda bölünür. Programda hücrenin bütünü bir numaraysa bölünmez. Parçalar o yerin grubundaki (Root) boş sıralara yazılır; sığmazsa hücre sorunludur. Dosya başına bir kez, örnekleri ve sayısıyla onaylanır.
- **Isometric sütunu yoksa** hat numarası onun yerine geçer: `imports.<id>.stand_in: { "iso": "line" }`. Her hat için aynı numarayla isometric açılır, spool boş kalır. Yalnız sütun **hiç yoksa** ya da bütünüyle boşsa çalışır ve sorularda söylenir; tek tek boş hücre 0027 §3'e göre sorulur.

### 5. Toplanan alanın yüklenmiş değeri

NDT sonucu bugün `rollup` alanıdır (0005) ve hesabı motorda yoktur. Dosyadaki değer **aynı alan kimliğiyle `data` içinde** saklanır.

**Şema:** `field_rollup.importable: true`. `editable_by` bu alanda "kim doğrudan yükleyebilir" demektir. İki doğrulayıcı da şunları reddeder: `aggregate` `latest` değilse (`importable_not_latest`); değeri metin, sayı, tarih ya da seçim değilse (`importable_type`); `editable_by` boşsa (`importable_without_role`).

| Yer | Kural |
| --- | --- |
| Derleme | Alan, topladığı değerin tipiyle okunur ve `loaded` işareti taşır |
| Yazma | `checkWrite` onu yalnız yükleme yolunda kabul eder; hücre, form, toplu yama ve yapıştırma `field_read_only` alır |
| Okuma, süzme, sıralama | `stored.ts` ile `stored-sql.ts` olağan alan gibi okur. Gizlilik toplanan alanın bugünkü kuralıdır |
| Geçmiş, geri alma | Olağan `record_change` satırı; geri almak `editable_by` rolü ister |
| "Henüz çalışmıyor" notu | "Şimdilik yalnız Excel'den dolar" olur; `ANSWER_FORM` artırılır |
| Kurallar | Yüklenen değer hiçbir kuralı tetiklemez. `update:<toplanan alan>` yalnız kayıttan hesaplanan değer değişince çalışır |

**Rapor gelince (4. aşama).** Yüklenmiş değer hiç ezilmez; hangisinin **gösterildiği** değişir. Aynı `from` ve `where` taşıyan alanlar bir bütündür (sonuç, rapor no, tarih, hata), hepsi tek kaynaktan okunur:

1. Programda rapor yoksa yüklenen görünür.
2. Yüklenen rapor numarasıyla aynı numaralı rapor varsa (`foldKey`) rapor görünür.
3. Numaralar farklıysa tarihi yeni olan görünür; tarihsiz yüklenen en eskidir; tarih eşitse rapor görünür.
4. Aynı numaralı raporla yüklenen değer farklıysa "Yüklenen sonuç rapordan farklı" listesine düşer. Program düzeltmez.

Numara alanı toplanan türün anahtarını, tarih alanı `order_by` alanını okuyan `importable` alandır; motorda yöntem ya da NDT adı geçmez.

**Raporu eksik.** Sonuç var, rapor no ya da tarih yok: değer alınır, Weld log'da "Raporu eksik" hazır süzgecinde ve yükleme sonunda sayısıyla durur.

**Eski retler.** 8-3 ile "Yüklenen retler" hazır süzgeci gelir: sonucu ret olan bütün kaynaklar. **Karşılanıp karşılanmadığı ve ek çekim seçimi 4. aşamadadır:** ek çekimi atayan motor bugün yoktur ve dosya hangi ek çekimin hangi rete ait olduğunu söylemez. O aşamada liste, ek çekimi bağlanmamış retleri gösterir; kişi hangisi için ek çekim isteneceğini tek tek seçer. Kural geçmiş retten kendiliğinden çalışmaz.

### 6. Eşleme

**Hedef sütunlar** görünümün sütunları ile `imports` girişinin yollarıdır; her biri `isShown` ve yazma hakkıyla sorulur. "Tabloyu düzenle" ile eklenen sütun ve kaynakçı yeri bu yüzden kendiliğinden listededir. `imports.columns` yalnız **başlık sözlüğüdür:** sütunun bugünkü adı ile sözlükteki başlık birlikte tanınır.

**Paket** (`piping` 1.9.0): `weld_log_import` başlıklarına fit-up ve weld tarihi, WPS, dört kaynakçı yeri, iki heat no, RT kategorisi, oranlar, VT (rapor no, tarih, sonuç) ve yöntem başına NDT (request, rapor no, tarih, teknik, sonuç, hata tipi, boyu, ayrıntısı, film no) girer. Bu NDT alanları `importable` olur; `editable_by` proje yöneticisi, kalite mühendisi ve kaynak mühendisidir. Kaynak mühendisine `weld`, `spool`, `isometric`, `line` türlerinde `create` ve `import` verilir (0025 §3). `weld_log_import` ile `subcon_weld_update` içindeki `approval_roles` kalkar: karşılaştırmayı yükleyen onaylar, NDT onayını `editable_by` söyler. `welding` 1.4.0: kaynakçıda `name` ve `status` zorunlu olmaktan çıkar, `status` varsayılanı kalkar (0025'te kararlıydı).

**Kurulu projeler eski paketle kalır.** Onlarda var olan sütunlarla yükleme çalışır; tanınmayanları açma ve NDT sütunları yoktur, ekran söyler. Yetki "Roller"den verilebilir. Yenisi için yeni proje açılır; deneme projesinde "Baştan başlat" yeter.

**Saklanan eşleme** (`import_mapping`) tanımda değil proje tablosundadır. Tanımda olsaydı her düzeltme yeni sürüm açar, süren yüklemeyi durdurur ve `definition: "edit"` isterdi.

| Sütun | İçerik |
| --- | --- |
| `record_type`, `party_id` | Türü ve kimin olduğu. Bütün firmaları gören rolünki boştur; taşeronunki kendi tarafıdır ve yalnız o taraf görür (içinde başka firmanın adı geçebilir) |
| `name`, `sheet_name`, `header_hash`, `used_at`, `version`, `deleted_at` | İlk adı dosyanın adıdır |
| `document` | Tek veri biçimi (aşağıda), en çok 256 KiB |

```json
{
  "form": 1,
  "header_rows": 2,
  "columns": [
    { "group": "Root", "name": "Welder 1", "nth": 1, "path": "welders[0]", "place": "Root / Welder 1", "origin": "person" }
  ],
  "values": [{ "path": "vt_result", "text": "Acc.", "to": "acc", "origin": "person" }],
  "answers": [
    { "path": "weld_date", "question": "date_order", "seen": "12.08.2026", "answer": "day_first", "origin": "person" }
  ]
}
```

- Bağ ve firma eşlemesi (`WPS-01` şu belge, "ABC BORU LTD." şu taraf) `values` içinde kimlikle durur; kullanılırken hedef kişiye yeniden sorulur, görünmüyorsa cevapsız sayılır.
- **5. aşamadaki yapay zekâ aynı belgeyi `origin: "suggested"` ile doldurur.** Böyle satır kişi onaylamadan eşleme sayılmaz. Bugün `origin` değerleri `person` ve `name`dir (tam aynı ad); yapay zekâ bu işte yazılmaz.
- **Tanıma:** `header_hash`, katlanmış başlıkların (grup, ad, kaçıncı) **sırasız** özetidir; yeri değişen sütun dosyayı değiştirmez. Eşitse eşleme sayfası atlanır, karşılaştırma açılır. Değilse başlıklarının en az onda sekizi tutan eşleme dolu gelir, **yalnız yeni ya da değişen sütun ve yazım** sorulur. Hiçbiri tutmuyorsa sözlük önerir.
- İki firmanın düzeni iki ayrı satırdır; hangisinin kullanıldığı karşılaştırmanın üstünde yazar, yanında "Eşlemeyi düzelt" durur.
- **Cevap yalnız verildiği soruya cevaptır** (0027 §5): `seen` içindeki kanıt tutmuyorsa yeniden sorulur. Kalkmış alan ya da adı değişmiş yer (`place`) de yeniden sorulur; sunucu ayrıca `place_renamed` ile korur.
- "Karşılaştır"a basılınca saklanır. Değiştiren, o türde `import` hakkı olan ve aynı taraftaki kişidir; `version` uymazsa 409 alınır ve yenisi okunur.

### 7. Taşeronun dosyası

- Hazır taşeron rolünde `create` yoktur: numarası bulunamayan satır "yazılmaz" olur, tanınmayanlar sayfası açılmaz. Yalnız kendi firmasının kaynaklarını bulur (0014 kapsamı). Yazabildiği olağan hücreler kendi onayıyla hemen yazılır; onları tabloda da yazabiliyor.
- **NDT (parça 8-9):** `importable` alanda `editable_by` rolü olmayan kişinin değeri kayda **yazılmaz**, `import_proposal` satırı olur: `run_id`, `record_id`, `path`, `value`, `status` (`open`, `accepted`, `rejected`, `withdrawn`), `decided_by`, `decided_at`. Yalnız alan boşsa kabul edilir; dolu ve farklıysa "ana firmanın değeri duruyor" diye listelenir. 8-9'a kadar bu sütunlar ona gridir.
- **Onaylayan,** alanın `editable_by` rollerinden birini taşıyan ve kaydı görebilen kişidir. Weld log'daki "Onay bekleyen sonuçlar (24)" listesinde hepsini ya da seçtiklerini onaylar ya da reddeder. Onay olağan bir işlemdir ve geri alınır. Bu arada dolan alana yazılmaz.
- Geri alınan yüklemenin açık önerileri `withdrawn` olur. Taşeron yalnız kendi önerilerinin durumunu görür.

### 8. Okuyucu ve sınırlar

**Kendi akışlı okuyucumuz** (`fflate` ile XML ayrıştırıcı). Ölçüm, Chrome Worker, 100 sütun, uydurma dosya, satırlar bellekte tutulurken:

| Satır | Kendi okuyucumuz | `read-excel-file` |
| --- | --- | --- |
| 30.000 | 3,4 ile 3,6 sn, en çok 330 MB | 3,8 ile 4,1 sn, 460 MB |
| 100.000 | 10,5 ile 10,6 sn, en çok 523 MB | 12,4 ile 12,5 sn, en çok 1.127 MB |

Belirleyici olan süre değildir: kütüphane `#N/A` hücresini boş hücreden ayırmaz, "hatalı hücre söylenir" ölçütü onunla karşılanmaz. 811.347 hücrede iki okuyucu aynı değeri verdi. 8-1a deneme kodunu temel alır; üstüne CRC denetimi, otomatik testler ve gerçek Excel'in kaydettiği uydurma dosya eklenir.

**XML ayrıştırıcısı 8-1a'da kesinleşir.** Deneme `saxes` ile yapıldı; son sürümü 2021'dendir, bakım ölçütünü karşılamaz. Aday `sax` 2.0.1'dir (bağımlılıksız, BlueOak-1.0.0, bakımı sürüyor): süre, bellek ve aynı değerler ölçülür; tutarsa sürümü tam sabitlenir, tutmazsa seçim gerekçesiyle buraya yazılır. `saxen`in yeni sürümleri alınmaz: 31 Aralık'ta birkaç saatte beş sürüm çıktı. Ayrıştırıcı tek işlevin içindedir.

| Sınır | Değer |
| --- | --- |
| Dosya; açılmış hali | 100 MB; 1 GB, açılırken sayılır |
| Veri satırı; sütun | 100.000; 500 |
| Bir hücre | Alanın sınırı (0019 §2) |
| Karşılaştırma ve parça gövdesi | 400 kayıt, 20.000 değer, 2 MiB |
| Saklanan eşleme | Tür ve taraf başına 20 canlı |

- **Satır sınırı dosya başınadır, proje başına değildir:** iki dosyada 160.000 kaynak yüklenebilir. Başlık ve boş satır sayılmaz. Sınırın nedeni tarayıcının belleğidir; sayı tek yerde durur (`IMPORT_LIMITS`), ekrandaki metin de onu okur. 8-1a 200.000 satırı da ölçer, rahatsa sınır yükselir. Aşan dosya, eşleme açılmadan ve nedeniyle söylenir: "dosyayı bölüp yükleyin".
- Yalnız `.xlsx`. `.xls`, `.xlsb`, parolalı, bozuk ve bomba dosya kendi nedeniyle reddedilir. DOCTYPE ve dış varlık reddedilir, dış bağlantı açılmaz.
- **Formül çalıştırılmaz,** saklı sonucu okunur; sonucu yoksa hatalı hücredir. Metin her yerde veridir.
- Dosya adı en çok 200 harf, denetim harfleri atılır. Değer ve dosya adı günlüğe yazılmaz.
- Sunucu istemcinin karşılaştırmasına güvenmez: her parça yetki, tip, sürüm ve anahtar denetiminden yeniden geçer.

### 9. Ekran, erişilebilirlik, telefon

Pencere klavyeyle gezilir; adım değişince odak başlığa gider, kapanınca düğmeye döner. İlerleme `progressbar`dır ve en çok 5 saniyede bir sesli duyurulur. Listeler gerçek tablodur, onay kutuları kaydın ve sütunun adını taşır, renk tek işaret değildir. Yazarken sayfadan çıkış sorulur. Büyük listeler yalnız görünen satırı çizer; satırlar Worker'da durur. **Telefonda "Excel yükle" yoktur;** "Son işlemler" vardır.

**"Son işlemler"** (0029 §6) ilk yazan ekranla aynı anda gelir: sol menünün altında, yalnız toplu işlemler (yükleme, toplu değişiklik, kural uygulaması, geri almaları). Satırda kim, ne zaman, dosya adı, sayılar, durum, "Sürdür" ve "Geri al".

| Yer | Türkçe | İngilizce |
| --- | --- | --- |
| Düğme, pencere | Excel yükle | Upload Excel |
| Dosya kutusu | Excel dosyasını buraya bırakın. .xlsx, dosya başına en çok {sınır} satır | Drop the Excel file here. .xlsx, up to {sınır} rows per file |
| Dosya kutusu | Onaylamadan hiçbir şey yazılmaz. | Nothing is written until you confirm. |
| Okuma | Dosya okunuyor: {n} satır | Reading the file: {n} rows |
| Ret | Dosyada {sınır} satırdan çok var. Dosyayı bölüp yükleyin; aynı projeye birden çok dosya yüklenebilir. | The file has more than {sınır} rows. Split it; one project takes several files. |
| Ret | Bu dosya .xlsx değil. Excel'de "Farklı kaydet" ile .xlsx yapın. | This file is not .xlsx. Save it as .xlsx in Excel. |
| Ret | Dosya parolalı. Parolasını kaldırıp yeniden seçin. | The file has a password. Remove it and choose the file again. |
| Ret | Dosya bozuk, okunamadı. | The file is damaged and could not be read. |
| Eşleme | Hangi sütun nereye yazılsın? | Which column goes where? |
| Eşleme | Bir kez eşleyin, sonraki yüklemede yeniden sorulmaz. | Match it once; you will not be asked again. |
| Tanındı | Bu dosya tanındı: {ad}. Eşlemeyi düzelt | This file was recognised: {ad}. Edit the matching |
| Tanındı, değişmiş | Dosyada {n} yeni sütun ya da yazım var. | The file has {n} new columns or spellings. |
| Çok kaynakçı | {n} hücrede birden çok kaynakçı var. Örnek: {örnek}. Ayrı yerlere yazılsın mı? | {n} cells hold more than one welder. Example: {örnek}. Write them into separate places? |
| Isometric yok | Dosyada isometric yok; hat numarası onun yerine yazılacak. | The file has no isometric; the line number will be used instead. |
| Olmayanlar | Programda olmayanlar. İşaretli olanlar tek onayla açılır. | Not in the program yet. The ticked ones are opened together. |
| Olmayanlar | Bunu siz açamazsınız. Açabilenler: {roller} | You cannot open these. These roles can: {roller} |
| Olmayanlar | Buradan açılmaz. Önce {liste} listesine girin. | Not opened here. Add it to the {liste} list first. |
| Karşılaştırma | {n} yeni, eklenecek; {n} farklı, onayınızı bekliyor; {n} aynı, atlanacak; {n} sorunlu, yazılmaz | {n} new, will be added; {n} different, waiting for you; {n} the same, skipped; {n} with a problem, not written |
| Karşılaştırma | İşaretli olanlarda dosyadaki değer yazılır. Boş hücre hiçbir değeri silmez. | The value of the file is written where ticked. An empty cell deletes nothing. |
| Karşılaştırma | Numarası değişmiş: dosyada {eski}, programda {yeni} | Number has changed: {eski} in the file, {yeni} in the program |
| Yaz | {n} kaydı yaz | Write {n} records |
| Yazarken | Yazılıyor: {n} / {m}. Bitene kadar bu sekmeyi kapatmayın. | Writing: {n} / {m}. Keep this tab open until it is done. |
| Bitti | Yükleme bitti. Raporu eksik: {n}. Yüklenen ret: {n}. | Upload finished. Report missing: {n}. Loaded rejects: {n}. |
| Yarım | Yükleme yarım kaldı: {n} / {m}. Aynı dosyayı seçip sürdürün ya da yazılanı geri alın. | The upload stopped at {n} / {m}. Choose the same file to go on, or undo what was written. |
| Durdu | Proje düzeni değişti. Kalan satırlar için dosyayı yeniden yükleyin. | The project setup has changed. Upload the file again for the remaining rows. |
| Geri alma | Yüklemeyi geri al. Sonradan elle değiştirilen değerlere dokunulmaz. | Undo the upload. Values changed by hand since then are kept. |
| Taşeron | {n} NDT sonucu ana firmanın onayını bekliyor. | {n} NDT results are waiting for the main contractor. |

## Parçalar

Her satır bir PR'dır.

| Parça | Ne getirir | Dosyalar | Bekler | Denetim |
| --- | --- | --- | --- | --- |
| **8-1a** Okuyucu | Worker'da `.xlsx` okuma, sınırlar, ret nedenleri | `apps/web/src/import/read/` | Yok | Kod, bir |
| **8-1b** Yazma hattı | Göç 0044, parça, sürdürme, parçalı geri alma, hız ölçümü | `db/`, `libs/engine/src/records/import/{write,undo}*`, `write/operation.ts`, `apps/api/src/imports/{run,undo}*`, `bench/import/` | Yok | Tasarım (bu belge) ve kod |
| **8-1c** Karşılaştırma | Karşılaştırma rotası | `libs/engine/src/records/import/compare*`, `apps/api/src/imports/compare*` | Yok | Kod, bir |
| **8-1d** Son işlemler | Liste ekranı ve rota 12'nin eki | `libs/engine/src/access/operation-*`, `apps/web/src/operations/` | Yok; yükleme satırı 8-1b'den sonra | Ekran, tek |
| **8-1e** Ekran | **İlk denenen hal:** dosya seç, eşle, karşılaştır, var olan bağlarla ekle ve güncelle, geri al, sürdür | `apps/web/src/import/` (`read/` dışında), `api/imports-client.ts` | 8-1a ile 8-1d | Ekran, tek |
| **8-2** Paket ve şema | `importable`, `open`, `stand_in`, iki doğrulayıcı, `piping` 1.9.0, `welding` 1.4.0, roller, iki hazır süzgeç, `docs/03` | `schema/`, `libs/definition/`, `tools/`, `packages/`, `libs/engine/src/tables/field-places.ts` | Yok | Kod, bir (yetki) |
| **8-3** NDT sonuçları | §5; NDT sütunları eşlenir, iki süzgeç dolar | `libs/engine/src/records/{model,read,undo}`, `access/readiness.ts` | 8-2, 8-1e | Kod, bir |
| **8-4** Olmayanları açma | §4; göç 0045 | `import/open*` (üç katmanda), `apps/api/src/people/`, göç 0045 | 8-2, 8-1e | Kod, bir (yetki, göç) |
| **8-5** Saklanan eşleme | §6 | `import/mapping*` (üç katmanda) | 8-1e | Kod, bir |
| **8-6** Sorunlu satırlar dosyası | Özgün satır ve "Neden" sütunu; tarayıcıda, Worker'da üretilir (`write-excel-file`) | `apps/web/src/import/problems/` | 8-1e | Yok |
| **8-7** Öteki listeler | Welder, WPS, PQR, isometric, spool, line dosyaları; WPS sahibi bir kez; sayaç | `packages/`, `records/import/numbers*`, `import/owner*` | 8-4 | Kod, bir |
| **8-8** Tek dosyayla kurulum | 30.000 ve 100.000 satırlık uçtan uca deneme ve ölçüm | `e2e/`, `bench/import/` | 8-3 ile 8-6 | Yok |
| **8-9** Taşeronun NDT önerisi | §7; göç 0046 | `import/proposals*` (üç katmanda), göç 0046 | 8-3 | Kod, bir (yetki, göç) |
| **6-6** Dışa aktarma | `docs/05` içindeki (6-6) ölçütleri; kendi tarifi yazılır | `apps/web/src/export/`, `apps/api/src/export/` | 8-5 | Kendi tarifinde |
| **8b** Yeni sütun açma | `docs/05`, İş 8b; kendi karar kaydı | Kendi tarifinde | 8-5 | Kendi tarifinde |

- **Yan yana, birinci dalga:** 8-1a, 8-1b, 8-1c, 8-1d, 8-2 (beş ajan). İstek ve cevap tiplerini (`libs/engine/src/records/import/contract.ts`) ve rota dosyasını (`apps/api/src/imports/routes.ts`) ilk iş olarak 8-1b yazar, 8-1c kendi satırını ekler. **İkinci:** 8-1e. **Üçüncü:** 8-3, 8-4, 8-5, 8-6 (dört ajan; sihirbazın adım listesine her biri yalnız kendi adımını ekler). **Dördüncü:** 8-7, 8-9. Sonra 8-8, 6-6, 8b.
- Hızlı kurulum 8-3, 8-4 ve 8-5 ile tamamlanır; 8-1e, bağları hazır olan projede (deneme projesi) işe yarar.
- **Gerçek proje:** karar 0025, K-1 ile K-3'ün ilk gerçek projeden önce bitmesini ister ve bugün yazılmamıştır. Bu kararda değişmez.

## Kabul ölçütleri

- [ ] **X1** Uydurma köşe dosyaları (paylaşılan metin, birleşik başlık, 1904 tarihi, saklı formül sonucu, hata hücresi, gizli satır ve sütun, gerçek Excel'in kaydettiği dosya) doğru okunur; `#N/A` boş sayılmaz. Bozuk, CRC'si tutmayan, parolalı, `.xls`, bomba ve DOCTYPE'lı dosya kendi nedeniyle reddedilir, sekme donmaz. (8-1a)
- [ ] **X2** Satır sınırını aşan dosya eşlemeden önce nedeniyle söylenir; boş satır ve başlık sayılmaz; 100.000 ve 200.000 satırın süresi ve belleği ölçülür. (8-1a)
- [ ] **X3** 5.000 satırlık dosya yüklenir; ekrandaki sayılar, `import_run` ve kayıt sayısı tutar. (8-1b, 8-1e)
- [ ] **X4** Aynı parça iki kez, aynı anda iki kez ve farklı gövdeyle gönderilir: veri bir kez yazılır, farklı gövde reddedilir. (8-1b)
- [ ] **X5** Yazma her parçadan sonra kesilir ve sürdürülür: sonuç kesilmemiş yüklemeyle aynıdır, işlem tektir. Yarım yükleme listede ve ekranda yarım görünür. (8-1b, 8-1e)
- [ ] **X6** Kişi çıkarılır, tarafı değişir, tanım değişir: sonraki parça yazılmaz, neden söylenir, yazılan bölüm yetkili başkasınca geri alınır. (8-1b)
- [ ] **X7** Aralıksız yazarken istenen geri alma üç denemenin üçünde araya girer; sonraki parça yazılmaz. (8-1b)
- [ ] **X8** 12.000 ve 70.000 kayıtlık yükleme geri alınır: veri öncekiyle aynıdır, sonradan değişen değer durur ve listelenir. Yarıda kesilen geri alma aynı kişiyle tek işlemde, başka kişiyle ikinci işlemde tamamlanır. (8-1b)
- [ ] **X9** Bir parça ve bir geri alma parçası projenin sırasını 5 saniyeden az tutar; o sırada üye çıkarılır, başkası hücre yazar. (8-1b)
- [ ] **X10** Bir kayıtta yetkisi olmayan kişinin geri alması başlamaz; denetimi atlayan istek de o kaydı değiştirmez. (8-1b)
- [ ] **X11** Üç yeni tablo yalıtım testindedir; kalıcı temizlik onları da siler, olağan projede silinemezler. (8-1b)
- [ ] **X12** Taşeron başka firmanın kaydını değiştiremez ve yeni kaynak açamaz; doğrudan gönderilen parça da reddedilir. (8-1b)
- [ ] **X13** Karşılaştırma rastgele dünyalarda elle yazılmış beklentiyle aynıdır: yeni, aynı, farklı, eski numara, benzer numara. (8-1c)
- [ ] **X14** Görünmeyen kayıt ve gizli alan, olmayanla aynı cevabı alır; dosya adı yetkisiz kişinin işlem listesinde yoktur. (8-1c, 8-1d)
- [ ] **X15** Aynı dosya ikinci kez yüklenince hepsi "aynı" çıkar, geçmişe satır yazılmaz. (8-1c, 8-1e)
- [ ] **X16** 5.000 satır arayla yinelenen numara yazmadan önce bulunur; farklı satırların hiçbiri yazılmaz. (8-1e)
- [ ] **X17** Hatalı hücre satırı ve sütunuyla söylenir, öteki satırlar yüklenir. Boş hücre değer silmez. (8-1e)
- [ ] **X18** Karşılaştırmadan sonra başkasının değiştirdiği kayıt ezilmez, "arada değişti" diye listelenir. (8-1c, 8-1e)
- [ ] **X19** Eski numarayla bulunan ve karışabilen satır işaretsiz gelir; onaysız ikinci kaynak açılmaz. (8-1c, 8-1e)
- [ ] **X20** "Son işlemler" toplu işlemleri yetkiye göre gösterir; yüklemeyi oradan geri almak ve sürdürmek çalışır. (8-1d, 8-1e)
- [ ] **X21** Pencere yalnız klavyeyle baştan sona kullanılır; metinler iki dildedir; telefonda düğme yoktur. (8-1e)
- [ ] **X22** Şemanın üç yeni sözü iki doğrulayıcıda aynı sonucu verir, bozma testleri yakalanır; hazır rollerin tabloları elle güncellenir. (8-2)
- [ ] **X23** NDT sonucu yüklenir, tabloda ve kartta görünür, süzülür, geçmişe yazılır, geri alınır. Hücreden, formdan ve toplu yamadan yazılamaz. Hiçbir kural çalışmaz. (8-3)
- [ ] **X24** Rapor nosuz ya da tarihsiz sonuç "Raporu eksik"te, ret "Yüklenen retler"de listelenir. (8-3)
- [ ] **X25** Olmayan line, isometric, spool ve kaynakçı tek onayla açılır, geri almayla gider; hakkın yetmediği tür rolüyle söylenir, ötekiler açılır. Birden çok firmada geçen kaynakçı numarası sorulur. (8-4)
- [ ] **X26** Firma yalnız türü seçilerek ve yetkili kişice açılır; geri almada kullanılmayanı kapanır, yeniden yüklemede açılır; kullanılan ya da davet almış firma kapanmaz. (8-4)
- [ ] **X27** Birden çok kaynakçılı hücre onayla bölünür, sığmayan sorunlu sayılır; isometric'siz dosya hat numarasıyla açılır. (8-4)
- [ ] **X28** Tanınan dosyada, sütunları yer değiştirse de, doğrudan karşılaştırma açılır; yeni sütunda ve yeni yazımda yalnız o sorulur; iki düzen yan yana yaşar. (8-5)
- [ ] **X29** Taşeron başka tarafın eşlemesini göremez, kimliğini bilse de okuyamaz. `suggested` satır onaysız kullanılmaz. (8-5)
- [ ] **X30** "Tabloyu düzenle" ile eklenen sütun ve kaynakçı yeri hedeflerdedir; adı değişen yer yeniden sorulur. (8-5)
- [ ] **X31** Sorunlu satırlar dosyası özgün hücreleri ve nedeni taşır; `=` ile başlayan metin formül olmaz. (8-6)
- [ ] **X32** WPS listesinde sahip bir kez seçilir, ana yükleniciye çevrilen satırlar sayılıp onay ister; aynı numaralı iki WPS'te kişi seçer; yüklenen en büyük numaradan sonra yeni kayıt numara alır. (8-7)
- [ ] **X33** 30.000 satır, yalnız kod listeleri ve firmaları olan projeye tek dosyayla, proje yöneticisi ve kaynak mühendisi rolüyle yüklenir; sayılar tutar. 100.000 satır ve 100 sütun ölçülür; başkaları bu sırada yazar. (8-8)
- [ ] **X34** Taşeronun NDT değeri onaysız kayda girmez, dolu alana öneri olmaz; onay ve ret çalışır, başka taşeron öneriyi görmez. (8-9)

**Bozma testleri.** Her biri bir testi düşürmelidir: parça satırını ayrı işlemde yazmak; `resumeOperation`ı atlamak; geri almada parçaları düz sırayla almak; yineleneni parça içinde aramak; `version` göndermemek; hata hücresini boş saymak; `importable` alanı hücreye açmak; eşlemede tarafı sormamak.

**Süreler** (0009; 100.000 kayıtlı proje), hepsi ilerlemeyle: 5.000 satırda okuma 2 sn, karşılaştırma 10 sn, yazma 15 sn; pencerenin tepkisi 0,2 sn. 100.000 satır için hedef yoktur, ölçüm proje sahibine yazılır; 10 dakikayı aşarsa geçmiş satırının biçimi (0019, "Vazgeçilen seçenekler") ona sorulur.

## Deneme senaryosu (8-1e, proje sahibine)

1. Deneme projesinde weld log'u açın, "Excel yükle"ye basın, uydurma örnek dosyayı seçin.
2. Sütunları eşleyin, "Karşılaştır"a basın: kaç yeni, farklı, aynı ve sorunlu satır olduğunu okuyun.
3. Farklı bir hücrenin işaretini kaldırın, "Yaz"a basın. O hücre eski haliyle durur.
4. Aynı dosyayı yeniden yükleyin: işaretini kaldırdığınız dışında hepsi "aynı" çıkar.
5. Büyük dosyayı yüklerken sekmeyi kapatın. İki dakika sonra "Son işlemler"de "Yarım kaldı" yazar; sürdürün, sonra geri alın.

## Vazgeçilen seçenekler

- **Dosyayı sunucuda okumak ve saklamak:** dosya deposu ve iş kuyruğu yoktur; ikisi de ilk halden önce yazılırdı. `docs/03` ve `docs/04` içindeki dosya saklama bu yüzden kullanılmaz.
- **Tek veri tabanı işlemi:** projenin sırasını dakikalarca tutardı.
- **Kalınan satırı saklamak:** arada değişen kayıtlar görülmezdi; yeniden karşılaştırma hep doğrudur.
- **NDT sonucunu ayrı alana yazmak:** iki sütun çifti doğar, rapor gelince biri kaldırılmak zorunda kalırdı. **Dosyadan rapor kaydı üretmek:** raporsuz "ACC" için uydurma rapor gerekirdi.
- **Eşlemeyi tanımda tutmak:** §6. **`read-excel-file`:** §8.
- **Kurulu projenin paketini yükseltmek:** ayrı ve büyük iştir (bekleme listesi).

## Bilinen sınırlar

- Yükleme sekme açıkken sürer. Sürdürmede işaretini kaldırdığınız satırlar yeniden sorulur.
- Yüklenen yanlış NDT değeri hücrede düzeltilemez: doğru dosya yüklenir. Boşaltmak için yükleme geri alınır.
- Proje yöneticisi NDT oranı sütununu yazamaz (`editable_by`); oranlı dosyayı kaynak mühendisi yükler ya da oranı NDT kuralı yazar.
- Kişiye görünmeyen bir firmanın aynı numaralı kaydı karşılaştırmada "yeni" görünür, yazarken reddedilir.
- `W04R1` ayrı kaynak girer (0027, cevap 4). Tamire bağlama karar 0022 §11 ile gelir.

## Açık soru

**S1.** Dosyadaki WPS programda yoksa kaynak yazılsın mı? Öneri: yazılsın, WPS'i boş kalsın ve listelensin; WPS'ler girilince aynı dosya yeniden yüklenip dolar. Öteki seçenek o satırları hiç yazmamaktır. Tarif öneriye göredir; cevap yalnız §3'ün "Hatalı hücre" maddesini değiştirir ve 8-1'in öteki yanlarını durdurmaz.

## Öteki belgeler

Bu kararla: karar 0005 §8, `docs/01`, `docs/05`, `docs/acik-kararlar.md`, `docs/sozluk.md`, `docs/bekleme-listesi.md`, özet, `CLAUDE.md`. Parçalarla: `docs/03` (8-2, 8-5), `docs/04` ve karar 0019 §4 ile §6, 0018 §4 (8-1b), 0014 ile 0020'nin rol tabloları (8-2), `.claude/rules/` (her parça kendi alanı).
