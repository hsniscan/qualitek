# Karar 0034: Excel dosyası yükleme (İş 8)

Durum: tarif (31 Aralık 2026). Tasarımı iki kez denetlendi (ikincisi yalnız düzeltilen yerler), bulgular ve proje sahibinin son kararları işlendi; üçüncü tur açılmaz. Proje sahibinin 190 ile 210 arasındaki kararlarını ve 213. kararı uygular (`docs/acik-kararlar.md`). Tipler, hata kodları ve dosyaların sahibi: `0034-ek-sozlesme.md` (aşağıda "sözleşme"). Dokuz ekranın taslağı onaylandı. Karar 0005 §8'i ve karar 0027'nin "bir yapıştırma = bir istek" kuralını dosya için değiştirir; 0027'nin okuma, soru ve numara kuralları (§2, §3, §5, §6) geçerlidir ve burada yinelenmez.

## Bağlam

Kişi weld log'unu Excel'de tutuyor. İstenen iki şeydir: projenin ortasında başlayanın tek dosyayla kurulması ve aynı dosyanın yenisi her yüklendiğinde yalnız farkın sorulması. Olmayan eklenir, aynı olan atlanır, farklı olan onayla değişir.

Hazır olanlar: `apps/web/src/grid/paste/` (başlık, eşleme, sorular, değer okuma), yazıcının üç parçası ve `resumeOperation` (0019 §4), `resolve`, benzer numara (`model/alike.ts`), geri alma, işlem listesinin rotası. Eksik olanlar: dosya okuyucu, karşılaştırma, parça kaydı, 10.000'den büyük geri alma, saklanan eşleme, toplanan alana değer yazma, alana uymayan metni saklama.

**İlke (200. karar): dosyadaki bütün bilgiler yazılır.** Yazılamayan her şey nedeni ve sayısıyla söylenir; hiçbir değer sessizce düşmez, yer değiştirmez ya da ezilmez.

İki gerçek düzen (adsız): 11.659 satır ve 100 sütun, tek başlık; 70.879 satır ve 87 sütun, iki katlı başlık, 255 yinelenen numara.

## Karar

### 1. Akış

1. **Dosya seç.** Dosya tarayıcıda, Web Worker içinde okunur. Sunucuya dosya gitmez ve saklanmaz; yalnız adı, SHA-256 özeti ve sayıları yazılır.
2. **Eşle.** Tanınan dosyada bu sayfa açılmaz (§6).
3. **Düzeltme önerileri** (§4b). Kayan değer yoksa açılmaz.
4. **Programda olmayanlar** (§4). Yoksa açılmaz.
5. **Karşılaştır** (§3). Buraya kadar hiçbir kayıt yazılmaz.
6. **Yaz**, parça parça (§2). Sonunda sayılar, listeler (§4a, §4c) ve "Yüklemeyi geri al".

**Düğme ve giriş.** "Excel yükle", görünümün `imports` listesinde kişinin kullanabileceği bir giriş varsa çizilir. Kullanılabilir giriş: `submit_step` taşımaz; `match` doludur; `insert` girişi kapalıdır (sürdürme ve ikinci yükleme her satırı yeniden açardı; punch yüklemesi kapatma onayıyla birlikte sonraki aşamada gelir, 229. karar). `match` içinde numarasını programın verdiği (`sequence`) alan varsa (NDT kuralı, 8-7e) numara sütununun eşlenmesi zorunludur, numarası boş satır yazılmaz ve "Numarası yok" diye listelenir (§3, "Programın verdiği numara"). Kişide `import` ile `create` aynı izin satırındaysa ilk `upsert`, yalnız `import` ile `update` varsa ilk `update` girişi seçilir. `update` girişi yeni kayıt açmaz, sunucu da reddeder. `restrict_to_party` okunmaz: kapsamı rol verir. Ekran tür adı bilmez.

### 2. Yazma hattı

**Tek `import` işlemi, birçok parça.** Bir parça en çok 400 kayıt, 20.000 değer ve 2 MiB'dir; geniş satırlarda küçülür. Her parça kendi veri tabanı işlemidir. `import_chunk` satırı, sayılar ve veri **aynı işlemde** yazılır: parça ya bütünüyle vardır ya yoktur.

`PUT /imports/:runId` yüklemeyi açar (`runId` istemcide üretilir; dosyanın adı, özeti, sayısı) ve hiçbir kayıt yazmaz. Ayrı istek olmasının nedeni firmadır: açılan firma yükleme satırını gösterir ve ilk parçadan önce açılır. Sonra `POST /imports/:runId/chunks/:part`:

1. Kapsam açılır, haklar yeniden sorulur, toplu yazma yeri istenir (0018 §4). `import_run` satırı kilitlenir; yükleyen, tarafı, tanım ve durum **her parçada** sorulur, saklı cevap da ancak bundan sonra döner.
2. `(runId, part)` yazılmışsa: ham gövdenin özeti aynıysa saklı cevap (`replayed`), farklıysa `chunk_taken`. Sıradaki parça değilse `chunk_out_of_order`.
3. `prepareRows`, sonra `operation_id` boşsa `openOperation`, doluysa `resumeOperation`, sonra `writeRows`. İkinci bir yazıcı yazılmaz.
4. `import_chunk`, yazdığı değişikliklerin ilk ve son `record_change.seq` değeriyle eklenir; `import_run` güncellenir.

Bütün satırları reddedilen parça işlem açmaz ama kaydı yazılır. Reddedilen satır ötekileri durdurmaz; nedeni parçada saklanır, değeri saklanmaz. Kalan satır yoksa istemci boş ve `last: true` parça gönderir; yükleme "bitti" olur.

| Durum                                                            | Ne olur                                                                                                                                                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cevap kaybolur                                                   | Aynı baytlar aynı numarayla yinelenir, ikinci kez yazılmaz                                                                                                                                                                      |
| Sekme kapanır, bağlantı kopar                                    | `writing` durumundaki yüklemenin son parçası 2 dakikadan eskiyse her yerde "Yarım kaldı 640 / 1.181" yazar. Hesaplanır, saklanmaz                                                                                               |
| Sürdürme                                                         | Aynı kişi aynı dosyayı seçer (özet aynıdır). Dosya **yeniden karşılaştırılır**, kalanlar aynı işleme yeni parçalarla yazılır. **Bu yüklemenin yazdığı ve sonra değişmiş hücre ayrı grupta ve işaretsiz gelir** (`changedSince`) |
| İki sekmede sürdürme                                             | Numarayı yitiren sekme `chunk_taken` alır: durur, okur, yeniden karşılaştırır. Numarayı artırıp aynı satırları göndermez                                                                                                        |
| Kişi çıkarılır, tarafı ya da tanım değişir                       | Sonraki parça yazılmaz, nedeni söylenir. Yazılan bölüm geri alınabilir                                                                                                                                                          |
| Sürdürülemeyen yükleme (dosya yeniden kaydedildi, tanım değişti) | "Böyle bırak": durum `stopped` olur, "yarım" görünmez, geri alma hakkı sürer. Kalanlar yeni yükleme olarak karşılaştırılır                                                                                                      |
| Yazarken geri alma istenir                                       | Geri alma `import_run` satırını en çok 3 saniye bekler (0018 §4'ün tek istisnası), parça onu `nowait` dener. Parçalar arasında en az 100 ms bırakılır. Geri alma başlayınca sonraki parça `not_resumable` alır                  |
| Kayıt arada değişti                                              | Satır, karşılaştırmada okunan `version` ile gider; `version_conflict` **satırın hiçbir hücresini** yazdırmaz, sonda "arada değişti" diye listelenir                                                                             |

**Projenin sırası:** 400'lük parça 0,6 sn ölçüldü, sınır 5 sn (X9). `atOnce` parça, geri alma ve karşılaştırma için ayrı sayılır: aynı kişi bir sekmede yazarken ötekinden geri alabilir.

**Yeni tablolar** (üçü de `id`, `account_id`, `project_id` taşır; satır güvenliği açık, silme yok). Göçlerin adı aşağıdadır, numarası birleşirken verilir.

| Tablo (göç `import`) | Sütunlar                                                                                                                                                                                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `import_run`         | `operation_id` (ilk yazmaya kadar boş), `actor_party_id`, `definition_version_id`, `record_type`, `import_id`, `mapping_id`, `file_name`, `file_hash`, `file_rows`, `planned`, `opened`, `changed`, `refused`, `texts`, `last_part`, `status`, `chunk_at`, `finished_at`, `created_by` |
| `import_chunk`       | `run_id`, `part` (birlikte benzersiz), `digest`, `reply`, `record_ids`, `first_seq`, `last_seq`, `undone_at`, `undone_by`, `undo_reply`. Yalnız son üçü güncellenir                                                                                                                    |
| `import_mapping`     | §6. Tablo burada, işlevleri 8-5'te                                                                                                                                                                                                                                                     |

Durum geçişleri sözleşmededir (`writing`, `done`, `stopped`, `undoing`, `undone`). Aynı göç `operation.revert_part` sütununu (varsayılan 0) ekler ve `operation_reverted_once` dizinini `(reverts_operation_id, revert_part)` yapar. `INSTALL_TABLE_CLASSES`, yalıtım testi ve satır üreticisi güncellenir. `app_project_purge_step` sırası: `value_proposal`, `import_chunk`; sonra `party.import_run_id` **boşaltılır** (yoksa `party`, `import_run`, `operation`, `party` halkası silinemez), `import_run`, `import_mapping` (yükleme eşlemesini gösterir), `operation`, `party`. `operation_id`, `mapping_id`, `undone_by` için dizin açılır; çöpte numara aramak için `record` tablosuna `(project_id, type, key_match) where deleted_at is not null` dizini de bu göçtedir. Dosya adını yükleyen ile, o türde `import` hakkı ve o hakta bütün firmalar kapsamı olan kişi görür.

**Geri alma.** Her büyüklükteki yükleme aynı yoldan geri alınır; rota 13 `import` işleminde **ve hedefi `import` olan `revert` işleminde** `not_revertible` döner, listede olağan "Geri al" düğmesi çıkmaz (`canUndo` ayrı alandır, 10.000 sınırı ona uygulanmaz).

1. **Önce yetki:** `undo/check` parçaları yazmadan sorar (0019 §6 koşulları) ve sonradan değişen kayıtların sayısını verir; iki parçada geçen kayıt yalnız geçtiği en son parçada sayılır. Biri "hayır" ise geri alma başlamaz.
2. `undo` her istekte beklenen parçayı, yani geri alınmamış **en son** parçayı alır: önce kaynaklar, sonra spool ve isometric. Cevap kaybolursa aynı parça saklı cevabı, atlananlarıyla verir.
3. **Yalnız o parçanın değişiklikleri** geri çevrilir: `operation_id` ile birlikte `first_seq` ile `last_seq` arası (aralığa başka işlemin satırı da düşebilir). Bütün işlem tek değişikliğe indirilseydi, 1'den 2'ye yazılan, başkasının 3 yaptığı, sürdürmede yeniden 2 yazılan hücre 1'e döner, 3 kaybolurdu.
4. **Bu yükleme ve onun geri almaları dışındaki her işlem "sonradan değişti" sayılır, yükleyenin kendi işi de.** Açılmış kayıtta böyle bir değişiklik varsa kayıt durur ve listelenir; değişen kayıtta yalnız o hücre durur. "Sonradan" bugünkü değerle değil `seq` ile sorulur: 2 yazılan, elle 3 ve yine 2 yapılan hücre de sonradan değişmiştir ve durur. Yoksa üç haftalık el emeği geri dönüşsüz silinirdi: yüklemenin geri alınması yinelenmez. Ekran başlamadan sayıyı söyler: "342 kayıt sonradan değişti, kalacak." Silme hakkı olmayanın `untouched` koşulu bugünkü gibi yalnız başkasına bakar.

   **Ek (1 Ocak 2027, proje sahibi):** bütünüyle geri alınmış (`import_run.status = 'undone'`) başka bir yüklemenin yazdıkları ve onu geri alan işlemler "sonradan değişti" sayılmaz. 1. yükleme kaydı açar, 2. onun tarihini değiştirir, 2. geri alınırsa 1.'nin geri alması kaydı da götürür; 1. bir hücreyi değiştirmişse hücre özgün değerine döner. Sınırları:
   - Toplu bağlama (§4a) da böyledir (226. karar): son hali "geri alınmış" olan bağlama, bütün geri alma zinciriyle birlikte sayılmaz. Geri alması geri alınmışsa bağlama duruyordur ve bütün kayıtlarında sayılır, yeniden bağlarken atladığı kayıtta da. Başka hiçbir toplu işlem (yapıştırma, toplu düzenleme, kural uygulama) bu ayrığa girmez.
   - Yarım geri alınmış yükleme ve elle yapılan her değişiklik (olağan Ctrl+Z ile geri alınmış olsa da) eskisi gibi sayılır.
   - 2. yükleme geri alınırken bir hücresi yerinde kaldıysa (o yerde ilk eski değer ile son yeni değer farklıysa) kayıt, değişen kayıtta o hücre, durur.
   - Yüklemenin değiştirdiği tek bağı (ya da bağın bir yerini) kişi elle boşalttıysa boş kalır; ondan önce duran bağ geri gelmez.
   - Yetki genişlemez: silme hakkı olmayanın `untouched` koşulu başkasının geri alınmış yüklemesini ve bağlamasını da sayar; `replace_by` ile kapalı hücrede araya giren yükleme geri alınmış olsa bile kapı sorulur (§7).
   - Sıra ters değilse (1. önce, 2. sonra geri alınırsa) kayıt 1.'de "sonradan değişti" diye kalır; 2. yalnız kendi yazdığını alır, 1.'nin açtığı kaydı silmez.
5. Yazma `undo/` planlarıyla yapılır; her parçada haklar yeniden sorulur, asıl engel budur. Atlananın kodu, kişinin görmediği bir bağı söylemez.
6. Aynı kişi tek `revert` işlemini sürdürür (`resumeOperation` `revert` için açılır). Kişi, tarafı ya da tanım değişmişse yetkili kişi kalan parçaları **yeni** bir `revert` işlemiyle alır (`revert_part` 1, 2...).
7. **"Geri alındı" yalnız `import_run.status = 'undone'` iken yazar,** arada "Geri alınıyor 400 / 70.000". Listenin ve rota 13'ün bugün `revert` işleminin varlığına bakan dört yeri buradan okur (sözleşme, §7).

Yüklemenin geri alınması yinelenmez (Ctrl+Y yoktur): dosya yeniden yüklenir.

**Hiçbir satırı yazılmamış ama firma açmış yükleme** de "Son işlemler"de durur (proje sahibi, 1 Ocak 2027): "yalnız taraf açıldı, kayıt yazılmadı", oradan geri alınır ve kullanılmayan firması kapanır. İşlemi olmadığı için yeri açıldığı andır ve onu yalnız yükleyen görür (`seesRun`). Firma da açmamış, satır da yazmamış yükleme gösterilmez. Yükleyen, bütün kayıtları geri alınıp çöpe gitmiş yüklemesini de "Geri alındı" durumuyla görmeyi sürdürür; başkaları için görünürlük değişmez.

### 3. Karşılaştırma

`POST /records/:type/import/compare`, yalnız okur; gövde sınırı parçanınki gibidir, kişi başına aynı anda bir istek.

- **Anahtar.** Bağ metinleri önce tekilleştirilip kişinin yetkisinde `resolve` ile çözülür. Numara `buildKey` ile kurulur, kayıtlar `key_match = any(...)` ile tek tablodan okunur (birleştirme yok: 0019, "Yanılan sorgu planı"); bulunamayan `record_key_history` içinde aranır.
- **Satır başına cevap** (sözleşme §3): `new`, `binned`, `same`, `differs` (yalnız farklı alanlar ve bugünkü değerleri), `refused`; `id`, `version`, eski numarayla bulunduysa bugünkü numara, karışabilen numaralar (0027 §3), metin kalacak yerler (§4a). Eşitliği sunucu, `checkWrite`'ın kanonik değeriyle söyler; istemci karşılaştırmaz.
- **Çöpteki kayıt** (204. karar): numarası çöpte olan satır "Daha önce silinmiş" grubunda, **işaretsiz** gelir; işaretlenirse yeni kayıt açılır, eskisi çöpte kalır. Kaydı bir yüklemenin geri alınması sildiyse olağan "yeni" sayılır. Çöpü görmeyen kişiye de "yeni" denir.
- **Görünmeyen kayıt olmayanla aynı cevabı alır** ("yeni"). Yazarken `key_taken` olur ve satır "bu numara kullanılıyor" diye listelenir.
- **Alan yetkisi:** kişiye kapalı sütun hedef listesinde yoktur; yazamadığı sütun gri durur; yalnız o satırda kilitli hücre atlanır ve sayılır.
- **Boş hücre hiçbir değeri silmez** (118). `-`, `N/A` bir kez sorulur.
- **Dosya içi yineleme yazmadan önce, bütün dosyada** aranır: önce katlanmış numarayla, sonra bulunan kayda göre (iki yazım aynı kaydı bulabilir). Her hücresi aynı satırlar bir kez yazılır; farklıysa **hiçbiri** yazılmaz.
- **Okunamayan hücre.** Numaranın parçasında satır yazılmaz. Başka yerde hücredeki yazı uymayan metin olarak yazılır (§4a). Excel hatası (`#N/A`) da böyledir: hatanın adı uymayan metin olarak yazılır, hücre kırmızı görünür ve "Uymayanlar"da durur (onaylı taslak 9). Sonucu saklı olmayan formülün yazacak metni yoktur: hücre yazılmaz, satırı ve sütunuyla listelenir.
- **Zorunlu alan boşsa** (Weld type) dosya başına bir kez sorulur: "38 yeni satırda {alan} boş. Hepsine ne yazılsın?" Cevaplanmazsa o satırlar yazılmaz ve listelenir. Doluysa ama tanınmıyorsa (`BWX`) satır yazılır, yazı kırmızı durur.
- **Birden çok kayda uyan bağ firma başına sorulur** (213. karar): yazı, satırın firması ve aday listesi aynı olan satırlar tek sorudur. Firmayı dosya değil sunucu söyler (`party`, sözleşme §3): var olan kayıtta kaydın bugünkü firması, yeni satırda dosyanın, "Hepsine ne yazılsın?" cevabının ya da kişinin hakkının söylediği firma. Böylece firma sütunu olmayan dosyada da iki firmanın kayıtları ayrı sorulur. Tek firma varsa adı yazılmaz. Firma kişiye gösterilmiyorsa, belli değilse ya da dosya kaydın firmasını değiştiriyorsa soru cevaplanamaz: nedeni yazar, hücre yazılmaz ve listelenir. Seçim ayrı düğmeyle onaylanır ve "Hepsine ne yazılsın?" cevabı gibi yazana kadar değiştirilebilir. Sorunun anahtarı her karşılaştırmadan ve her cevaptan sonra yeniden kurulur; bir firma için verilen seçim başka firmanın satırına uygulanmaz. Zorunlu alanı boş satırda soru, o alan doldurulunca gelir.
- **Farklı olanlar** hücre hücre, işaretli gelir. "Boşken dolacaklar" tek satırda toplanır. Eski numarayla bulunan, karışabilen, çöpte olan ve "bu yükleme yazdı, sonra değişti" satırları ayrı gruplardadır, **işaretsiz** gelir. Her eşlenen sütunun ilk üç değeri karşılaştırmanın üstünde açılabilir: kayan sütun orada görülür.
- **Welder ile sertifikası** (228 ve 231. kararlar, 8-7f, henüz yapılmadı): tek yüklemede ikisi yazılır; dosyada kaynak yöntemi ya da sertifika tarihi yoksa sertifika yine yazılır, iki alan boş kalır ve "eksik bilgi" görünür.
- **Başka firmada kayıtlı** (227. karar, 8-7b): dosyadaki satırın numarası programda başka firmanın kaydındaysa (welder K-014 programda ABC, dosyada XYZ; weld log'da firması değişen kaynak) satır bu adla ayrı gruptadır ve **bütünüyle işaretsiz** gelir. Kişi işaretlemezse kaydın hiçbir bilgisi değişmez: aynı kişi firma değiştirmiş de olabilir, iki firma aynı numarayı iki kişiye vermiş de. Firması boş kayda firma yazmak olağan farktır.
- **Dosyanın sahibi bir kez sorulur** (8-7b): numarasında sahip olan türde (WPS, PQR), ya da numarası hiçbir bağa dayanmayan ve sahibi zorunlu olan türde (welder) dosyada o sütun yoksa "kimin?" diye karşılaştırmadan **önce** sorulur; yoksa başka firmanın K-014'ü programdaki K-014 sayılır ve 227 atlanırdı. Cevap bütün satırlara dosyadan gelmiş gibi gider, önerilmez, hatırlanmaz. Bütün taşeronların göreceği belgeler sayılıp onay ister. Karışık listede sütun eklenir; "dosyada yazmıyor" cevabı yoktur. **Birleştirilmiş firma hücresi** kapladığı her satır için geçerlidir ve sorulmaz: Excel yazıyı yalnız ilk satırda tutar ama hepsinin üstünde gösterir (weld log'da da). Yalnız hiçbir şey yazmayan satırlar sorulur.
- **Programın verdiği numara** (230. karar, 8-7e): numarasını programın verdiği türde dosyadaki numara yeni kayda aynen yazılır, var olan kaydın numarası yüklemeyle değişmez (hücre "kilitli" sayılır).
  - Aynı numaralı **farklı** satır işaretsiz gelir, grup tek basışla işaretlenir: numarayı program vermiş olabilir, dosyadaki başka bir kuraldır. Boşken dolacak hücreler de işaretsizdir.
  - Sayaç, yazılan en büyük numaranın bir sonrasına geçer ve hiç geri gitmez: `max(bugünkü, verilen + 1)`. Numara, anahtarların karşılaştırıldığı biçimde (`foldKey`) ve hane sayısına bakılmadan okunur: `ndt-008`, uzun tireli `NDT‑008` ve `NDT-8` sekizdir. Yoksa program o numarayı bir daha vermeye çalışır ve türde hiç kayıt açılamaz. Kalıba uymayan (`P-12`) ve dokuz haneden uzun numara yazılır, sayacı oynatmaz. Reddedilen satır sayacı oynatmaz; geri alma sayacı geri çekmez.
  - Aynı parçada numarasını programın vereceği kayıt da varsa önce dosyanın numaraları sayılır; yanındaki satır düşünce dosyanın numarası kaymaz.
  - Numarayı yalnız yükleme yolu, yalnız yeni kayıtta, yalnız giriş o alanla eşleştiriyorsa ve `create` ile `import` aynı izin satırındaysa verir. Hücre, form, toplu yama ve yapıştırma `field_read_only` alır.

### 4. Programda olmayanlar

Hangi türün açılabildiğini tanım söyler: `imports.<id>.open` bir bağ alanları listesidir (weld log'da `line`, `iso`, `spool`, `welders`). Listede olmayan (WPS, test paketi) ya da işareti kaldırılan bağın **satırı yine yazılır, numarası hücrede kırmızı metin olarak durur** (§4a). PQR kaynağın alanı değildir, WPS dosyasında aynı kural geçerlidir (8-7). İstisna: isometric, spool ve firma metin olarak kalamaz; açılmayanın satırları yazılmaz ve sayısıyla söylenir.

- Her tür ayrı listelenir, tek onayla açılır. Açılanlar **aynı işlemin ilk parçalarıdır**; sıra bağ yönünden çıkar (line, isometric, spool, welder, weld). Açılacak numara listedekine benziyorsa (`K14`, `K-014`) işaretsiz gelir ve sorulur: aynı mı, ayrı mı (0025 §4). Yükleme geri alınınca onlar da gider.
- **Yalnız yazılacak satırın gerektirdiği açılır** (proje sahibi, 1 Ocak 2027): karşılaştırmada işareti kaldırılan satırın ya da hücrenin isometric'i, spool'u, kaynakçısı ve firması açılmaz; açılanın dayandığı kayıtlar (isometric, line) birlikte açılır. Sayılar işaretle değişir. Firma karşılaştırmadan önce açıldığı için yazarken düzeltilir: gerekmeyen firma varsa, henüz satırı olmayan yükleme geri alınır ve gerekenler yeni yüklemenin altında aynı kimlikle yeniden açılır. Yarıda kalıp sürdürülen yüklemede bu yapılamaz, firma açık kalır.
- **Hak yükleyenindir ve sunucudaki tek yetki katmanında sorulur:** ana türde `import`, açılan her türde `create`; ana türde ikisi aynı izin satırından gelir (0014 §2). Yetmiyorsa o tür işaretlenemez ve açabilen rollerin adı yazar; öteki türler yine açılır. Rolleri göremeyen kişiye ad yerine "yetkiniz yok" denir.
- **Açılan kaydın değerleri** satırlardan gelir: açılan türün bir bağı ya da firması, satırların hepsinde aynı değerse yazılır, değilse boş kalır ve söylenir. Zorunlu olup dosyada bulunmayan alan (isometric'te Revision) tür başına bir kez sorulur.
- **Kaynakçı** firması, numarası, satır sayısı ve ilk ile son kaynak tarihiyle listelenir. Birden çok firmada geçen numarada firmayı kişi seçer. Adı ve durumu boş kalır (0025 §3). Sütun **proje numarası** sayılır; "firma numarası" seçeneği karar 0025'in K-2 parçasını bekler, o güne kadar çizilmez. **Deneme numarası** (T001, ya da programdaki adayın numarası): satır yazılır, numara kırmızı metin kalır, kaynakçı olarak açılmaz. Onu K-2 tanır; o güne kadar T001 öteki tanınmayanlarla listelenir, işaretini kişi kaldırır.
- **Firma** kayıt değil taraftır: `app_party_add` ile, `PUT` ile ilk parça arasında, ayrı isteklerle açılır; türünü kişi seçer, yalnız `manage_users` hakkı olan açar. Benzer adlı taraf önerilir, kendiliğinden birleştirilmez. Göç `party_close`: `party.closed_at`, `party.import_run_id`. Yükleme geri alınınca (hiç parçası yazılmamış olanı da) açtığı firma, hiçbir yerde geçmiyorsa kapanır ve seçimlerde çıkmaz: canlı kaydın herhangi bir firma alanı, atama, adım noktası, üyelik, davet, `import_mapping.party_id`. Aynı adla açma onu yeniden açar. **Onu gösteren kayıt geri gelirse de kendiliğinden açılır** (proje sahibi, 1 Ocak 2027; göç `party_reopen`): çöpten geri getirme, silmenin ya da firma değişikliğinin geri alınması. Firma hakkı aranmaz; veri tabanı yalnız o işlemin geri getirdiği kaydın firmasını açar ve firma geçmişine yazar. Geri alan kişinin firma hakkı yoksa firma açık kalır ve söylenir.
- **Bir hücrede birden çok kaynakçı** (`K-014 / K-027`): yerli (`slots`) her bağ alanı için geneldir. `/`, `,`, `;`, `+`, `&` ve satır sonunda bölünür. `N/A` gibi boş yerine yazılanlar bölmeden **önce** ayrılır. Hücrenin bütünü programda bir numaraysa bölünmez; parçalardan biri numaraya benzemiyorsa (`A/014`) hazır cevap "bölme"dir. Her parça rakam taşıyorsa ve hepsi aynı biçimde (hepsi harfle ya da hepsi rakamla) başlıyorsa numaraya benzer: `K-14/15` bu yüzden hazır cevapta bölünmez. Aynı numara bir hücrede iki kez geçerse bir yere yazılır. Parçalar o yerin grubunda **aynı dosya satırında** boş olan sıralara yazılır (programdaki doluluğa bakılsaydı ikinci yükleme "aynı" çıkmazdı); sığmazsa hücrenin bütünü kendi yerinde kırmızı metin kalır. Dosya başına bir kez, örnekleri ve sayısıyla onaylanır.
- **Isometric sütunu yoksa** hat numarası onun yerine geçer: `imports.<id>.stand_in: { "iso": "line" }`. Her hat için aynı numarayla isometric açılır, spool boş kalır. Yalnız sütun **hiç yoksa** ya da bütünüyle boşsa çalışır ve söylenir; tek tek boş hücre 0027 §3'e göre sorulur. Programda hatla aynı numaralı bir isometric zaten varsa ilk kullanımda bir kez sorulur, cevapsız bağlanmaz.

**Aynı kaynak ikinci kez açılmaz: koruma iki yönlüdür** (208. ve 212. karar). Bir firma önce isometric'siz, sonra isometric'li dosya yükler; ya da tersini yapar. Kural `stand_in` sözüyle geneldir, kodda isometric ya da weld adı geçmez: `stand_in` bir **yer tutan bağı** (`iso`) ve **yerine geçen bağı** (`line`) söyler.

1. "Yeni" çıkacak **her** satır için, girişte `stand_in` tanımlıysa ve satırda yerine geçen bağ çözülmüşse, aynı yerine geçen bağı ve numaranın bağ olmayan parçalarını (weld no; yazımı benzer olan da: `W05`, `W-05`, `W5`) taşıyan görünür kayıtlar aranır. Kayıt yalnız şu iki halde adaydır: **(a)** programdaki kaydın yer tutan bağının numarası yerine geçenin numarasıdır (yer tutucu), **(b)** satırın yer tutan bağı boştur, `stand_in`den gelmiştir ya da numarası yerine geçenin numarasıdır (isometric sütununa elle hat numarası yazılmıştır). O dosyada `stand_in` çalışıp çalışmadığına ayrıca bakılmaz. **İki taraf da kendi gerçek isometric'ini taşıyor ve isometric'ler farklıysa kaynaklar ayrıdır, sorulmaz** (212. karar, proje sahibi, 31 Aralık 2026): aynı hatta ISO-001 / W01 programdayken gelen ISO-002 / W01 olağan "yeni"dir. İki dolu ve farklı spool da ayrıdır (0027 §3).
2. Bu iki halden birinde aday bulunursa satır "yeni" değil **"zaten var"** grubuna düşer (`similar`, `why: "stand_in"`), işaretsizdir ve kendiliğinden yazılmaz.
3. **Toplu onay** yalnız bire bir eşleşenler içindir: satırın tek adayı vardır, o adayı başka satır istemez ve weld no aynı yazılmıştır ve adayın yer tutan bağının numarası yerine geçenin numarasıyla aynıdır (`foldKey`; yani isometric'i gerçekten hat numarasıdır). Tek soru: "412 kaynak zaten var, isometric'i eklensin mi?" Cevap grubu bütün olarak yazdırır ya da bırakır.
4. **Ötekiler tek tek sorulur:** birden çok aday, bir adayı isteyen iki satır (programda hatla açılmış tek W01 varken dosyada ISO-001 / W01 ve ISO-002 / W01), weld no'su benzer yazılmış aday, ya da programdaki isometric'i gerçek olan kayıt (dosya isometric'siz gelmiştir). Seçenekler "Programdakine yaz / Ayrı kaynak / Yazma". Bir kayda iki satır yazılamaz. Kaydın numarası soru ekrandayken değiştiyse verilen cevap geri alınır ve söylenir: satır yeni haliyle yeniden sorulur, aday kalmadıysa 212. karara göre "yeni"dir.
5. "Programdakine yaz" yer tutan bağı ve numaranın öteki parçalarını (isometric, spool) dosyadakiyle değiştirir. Kişi o alanları yazamıyorsa seçenek çizilmez (`canWrite`). Dosya isometric'siz ise ya da isometric yerine hat numarası yazılmışsa yer tutan bağ **değiştirilmez**: gerçek isometric'in üstüne hat numarası yazılmaz.
6. **Kaydın numarası değişir, kaydın kendisi değişmez.** Yazma olağan `update` yoludur (0019 §3, §4): kimlik aynı kalır, ona bağlı kayıtlar kimlikle bağlı olduğu için yerindedir, eski numara `record_key_history` içine girer, numarası ondan geçen kayıtlarınki aynı işlemde yeniden hesaplanır. Yükleme geri alınınca eski numara döner. İkinci bir anahtar değiştirme yolu yazılmaz.
7. Eski düzendeki dosya sonra yeniden gelirse kayıt eski numarasıyla bulunur; `stand_in`den doğan değer o satırda fark **sayılmaz**, isometric geri çevrilmez.
8. "Bu yolla açılmış" diye işaret tutulmaz; ölçüt 3. maddedeki numara eşitliğidir. Numarası hatla aynı gerçek isometric ayırt edilemez, sorulduğu için zararsızdır. Kaynağı kalmayan yer tutucu isometric silinmez, yükleme sonunda sayısıyla söylenir.

### 4a. Alana uymayan metin

Programda olmayan WPS ("WPS-09") ile tarih sütunundaki "K-014" motor için aynı şeydir: **yerinde duran, alana uymayan metin** (200, 202. kararlar). Tek yetenektir, tür adı bilmez, şemaya söz eklemez, kurulu projelerde de çalışır.

**Yer.** `record.data` içindeki ayrılmış anahtar: `"$text": { "wps": "WPS-09" }`. Aynı yerde değer ile metin birlikte durmaz. Satır kilidi, `version`, yalıtım, silme ve çöp hazır gelir. Ayrı tablo bunların hepsini yeniden isterdi; `record_link` ise hedefsiz satır taşıyamaz.

| Konu                                  | Kural                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hangi alan                            | Dosya ve kalıpsız metin dışındaki her tür: tarih, sayı, seçim, evet / hayır, tek bağ, yerli bağ (yerleriyle), grubun alanı, `importable` alan. Tablo hücresi, bağın ek alanı, yersiz çoklu bağ ve grubun içindeki bağ metin **tutmaz**: hücre yazılmaz ve listelenir. Numaranın parçası (`key`) ve firma (`party`) **olamaz**: numara kurulamaz, tekillik aranamaz; firma kaydı kimin göreceğini belirler |
| Neler metin olur                      | Okunamayan yazım, listede olmayan ya da kapatılmış seçenek, sınır dışı sayı (%400), bulunamayan bağ, birden çok adayda seçilmeyen bağ. Önce eşlemenin soruları gelir (tarih sırası, "Acc."), metin son çaredir                                                                                                                                                                                            |
| Kim yazar                             | Yalnız yükleme yolu; hak alanın yazma hakkıdır. Hücre, form, toplu yama ve yapıştırma göndermeye kalkarsa `unknown_field`                                                                                                                                                                                                                                                                                 |
| Dolu yer                              | Geçerli değeri metin **ezmez**: hücre "programdaki değer duruyor" diye listelenir. Başka metni ezmek "farklı"dır, onay ister                                                                                                                                                                                                                                                                              |
| Elle düzeltme                         | Yere değer yazan ya da onu boşaltan her yazma metni **aynı işlemde** kaldırır                                                                                                                                                                                                                                                                                                                             |
| Zorunlu alan                          | Metin durdukça dolu sayılır, kaydın öteki hücreleri yazılabilir. Boşaltmak bugünkü gibi `required` alır                                                                                                                                                                                                                                                                                                   |
| Kırmızı ve sarı                       | Kırmızı (metin) orana ve sayıma girmez. **Sarı (§4c) girer:** değer geçerlidir, yalnız şüphelidir                                                                                                                                                                                                                                                                                                         |
| Oran, sayım, sıralama, kural, `carry` | Metni görmez, yer boştur. Metin yazmak kural tetiklemez; kural metnin üstüne yazmaz. Yerine değer yazılınca `update:<alan>` olağan biçimde çalışır                                                                                                                                                                                                                                                        |
| Süzgeç                                | Değer süzgeçleri bulmaz; "boş" süzgeci bulur; yeni `has_text` süzgeci yalnız onları gösterir. Genel arama ilk halde bulmaz                                                                                                                                                                                                                                                                                |
| Yetki                                 | Alan o satırda görünmüyorsa metin de, sayısı da görünmez                                                                                                                                                                                                                                                                                                                                                  |
| Geçmiş                                | `@text.<yol>` ile olağan `record_change` satırı (sözleşme §6): "Excel'den: WPS-09 (tanımsız)". `record_change_path` ve `record_change_place` kısıtları bu biçimi tanımaz: göç `text_change` onları genişletir                                                                                                                                                                                             |
| Geri alma                             | Olağan plan. Metni geri getirecek geri alma, yerde artık değer varsa ya da metnin yerine yazılan değer sonradan boşaltıldıysa `changed` ile atlar                                                                                                                                                                                                                                                         |
| Yer, sütun, seçenek kaldırma          | "İçinde veri var" sayımı metni de sayar (`place-counts`, `filled-counts`)                                                                                                                                                                                                                                                                                                                                 |
| Uzunluk                               | En çok 200 harf, denetim harfleri atılır. Uzunu yazılmaz, listelenir                                                                                                                                                                                                                                                                                                                                      |

Beş kural daha; hepsi yerde değer ile metnin birlikte durmasını ya da metnin yanlış yere düşmesini önler:

1. **Ön değer konmaz.** Yeni kayıtta metin yazılan yere ön değer (`preset`) ve kuralın değeri yazılmaz: okunamayan VT oranının yerine 100 yazılsaydı oran yanlış sayılırdı.
2. **Yerde metin varsa geri alma değeri geri getirmez,** `changed` ile atlar (kişi WPS'i boşaltır, yükleme oraya metin yazar, kişi boşaltmayı geri alır). Metnin geri gelip gelmeyeceği **bağ planından sonra** sorulur; bağ planı atlandıysa metin de gelmez.
3. **Metnin artık duramadığı alana** (türü değişmiş, numaraya girmiş, kalkmış) geri alma metin yazmaz, `invalid` ile atlar.
4. **Metin yazılmış yer "bir kez yazılmış" sayılır.** `placesWritten` bugün yalnız `record_link` okur; `@text.<alan>` geçmişini de sorar. Yoksa yalnız metin taşıyan kaynakçı yeri kaldırılır, numarası başka yere verilir ve çöpten dönen kaydın metni yeni yerde görünürdü.
5. **Yerde kişinin görmediği bir bağ varsa** metin yazılmaz; karşılaştırma ve parça bunu `kept` ile söyler, nedenini ayırmaz.

**Sonradan bağlama hiçbir zaman kendiliğinden olmaz.** WPS listeye girilince:

1. **Aynı dosya yeniden yüklenir:** karşılaştırma metni artık bulunan kayda çözer, "boşken dolacaklar" gibi işaretli gelir; birden çok uyan varsa kişi seçer.
2. **Hücreden** tek tek seçilir.
3. **"Yüklemeden kalanlar"ın "Tanımsız" bölümünden toplu bağlama** (8-12): "WPS-09, ABC firması, 412 kaynak: Bağla". Satır alan, metin ve **kaynağın firmasına** göre ayrılır, çünkü aynı numaralı WPS iki firmada olabilir. Program adayı firmasıyla gösterir, kişi onaylar; yazan olağan toplu yazmadır (1.000'lik parçalar, `version`, kişinin kendi hakları) ve geri alınır. Bütün parçalar **tek işlemdir**, en çok 10.000 kayıt (fazlası geri alınamazdı, listede kalır). Rotaları ve cevapları sözleşme §6, "Toplu bağlama".
   - **Adaylar:** aynı numaralı kayıtların hepsi, firmasız yazılmış olan da. Görünmeyen aday ne sayılır ne anılır. Numarası değişmiş kaydın eski numarası aday bulmaz; kişi "Başka kayıt seç" ile arar.
   - **Firma farkı** (225. karar): kaynağın firması ile adayın firması farklıysa bağlama uyarıyla olur, aday seçili gelmez. Sunucu farkı yalnız kişi iki firmayı da görüyorsa söyler, yazmayı durdurmaz.
   - **Onaylanan hal:** soru ile yazma arasında değişen kayıt atlanır ve metni durur; aday değiştiyse hiçbiri yazılmaz.
   - **Gizli alan:** soran ve yazan yol, listeyle aynı işlevden (`askedPaths`) sorar. Alan kişiye kayıtların bir kısmında kapalıysa cevap hiç olmayan alanınkidir; firma alanını göremeyenin gönderdiği firma hiçbir cevabı değiştirmez.
   - **Yüklemenin geri alınması:** bağlama yükleme dışı bir değişikliktir, bağlanan kayıt yerinde kalır. Yüklemeyi yapanın silme hakkı yoksa ve kaydı başkası bağladıysa yükleme geri alınamaz; elle yazılan tek hücrede de böyledir. Bütünüyle geri alınmış toplu bağlama "sonradan değişti" sayılmaz (226. karar, 8-12c2): önce bağlama, sonra yükleme geri alınınca kayıtlar da gider; sınırları §2 madde 4'tedir.

Motorun kendiliğinden bağlaması yasaktır: taşeronun yazdığı metin başka firmanın belgesine bağlanır, `via` yolu o belgeyi ona açardı.

**Varlık sızdırmaz.** Görünmeyen WPS ile hiç olmayan WPS aynı cevabı alır, herkese aynı söz yazar: "tanımsız ya da size açık değil". Kırmızılık bakana göre ya da kayıt sonradan açılınca yeniden hesaplanmaz; "artık var" da denmez.

### 4b. Yanlış sütundaki değerler: düzeltme önerileri

Kötü tutulmuş dosyada welder no tarih sütununda, tarih VT sonucunda durabilir (201. karar). Program **önerir, kişi öneri başına onaylar.** Tarayıcıda, Worker'da çalışır; sunucudan yalnız bugünkü `resolve` rotası istenir. Eşlemeden sonra, "Programda olmayanlar"dan önce gelir.

**İlk halin kuralları.** Yalnız kendi sütununa uymayan hücreye bakılır ve değer ancak **güçlü** kanıtla tanınır:

| Değer                                                                       | Aday sütun                  |
| --------------------------------------------------------------------------- | --------------------------- |
| Tam tarih (gün, ay, yıl)                                                    | Eşlenmiş tarih sütunları    |
| Projenin seçim listesindeki ya da saklanan eşlemedeki yazım (`ACC`, `Rej.`) | O listeyi kullanan sütunlar |
| Kişinin gördüğü kayıtlardan **tam bir** tanesinin numarası                  | O türe bağlı sütunlar       |

Sayı ve düz metin (heat no, çap, rapor no) tanınmaz: her sütuna benzerler. Aynı satırdaki taşımalar bir **örüntüdür**; aynı örüntülü satırlar tek öneride toplanır: "126 satırda Weld date sütununda Welder 1 değeri var. Örnek, satır 14: K-014." Kayan blok ve yeri karşılıklı değişmiş iki sütun da aynı biçimdir.

**Değişmez kurallar**

- Onaysız hiçbir değer yer değiştirmez; "hepsini onayla" düğmesi yoktur, hiçbir öneri seçili gelmez.
- Hedef hücre boştur ya da değeri aynı öneride başka yere taşınır; **dolu hedef ezilmez**, iki değer tek hedefe gitmez.
- Belirsizde tahmin edilmez: tarih iki boş sütuna (fit-up, weld) da uyuyorsa öneri yer söylemez, "nereye?" diye sorar. Aynı numara iki listede varsa da öyledir.
- Numaranın parçası olan sütunlar ile firma ne kaynak ne hedeftir: yanlış taşıma başka kayda yazardı.
- Bir sütunun yarısından çoğu uymuyorsa sorun hücrede değil eşlemededir: öneri yerine "Eşlemeyi düzelt" gösterilir.
- Onaylanmayan ya da yeri bulunmayan değer yerinde kırmızı metin olur (§4a).
- Onaylanan taşıma karşılaştırmada "taşındı" işaretiyle görünür, yüklemeyle birlikte geri alınır.
- Cevap eşlemede saklanır (§6, `fixes`): sonraki yüklemede adım **yine açılır**, önceki cevap yanında yazar ("Geçen sefer: Taşı") ama **seçili gelmez**: geçen ay 1 satır için verilen cevap bu ay 500 satır için onay sayılmaz (201. karar).

**8-10'da netleşenler**

- Birbirinin sütununda duran iki değer ile aynı uzaklıkta kaymış, aralıksız blok kendi başına kanıttır: başka boş sütunlar olsa da yer sorulmaz. Ötekilerde değere uyan birden çok boş sütun varsa sorulur.
- Çoğunluk ölçüsünde bağ ve seçim sütununda yalnız **başka sütunda tanınan** değer sayılır: programda henüz olmayan kaynakçılar ve listede olmayan yazımlar sütunun yanlış eşlendiğini göstermez. Hiçbir değeri başka yerde tanınmayan sütun için bir şey söylenmez.
- Yalnız rakamdan oluşan yazı ("12052026") gün sayılmaz. Dosyanın hat sütunu gibi, numarası isometric'in yerine geçebilen sütun da (`stand_in`) kapalıdır.
- Uygulanmış sayfada bir işaret değişirse onay yeniden istenir; o ana kadar hiçbir öneri, daha önce onaylanan da, taşınmaz.
- Taşınan tarih, gittiği sütunun "gün mü ay mı" sorusunu kapatmaz; sütunda sorulacak tarih varsa yalnız cevabı işaretli getirir.
- Adım, tarih ve yazım sorularından öncedir. Bir yazım cevaplanınca yeni öneri doğarsa ya da bir önerinin satırları değişirse adım yeniden açılır ve o önerinin cevabı düşer.

**Tek biçim.** `FixProposal` (sözleşme §4) taşımaları, satır aralıklarını, örnekleri ve kaynağını (`rule`, `suggested`) taşır. 5. aşamada yapay zekâ aynı biçimi doldurur; kim üretirse üretsin aynı denetimden (`FixCheck`; eşlemeyi de alır, çünkü hangi sütunun numara, firma ya da dolu hedef olduğunu o söyler) geçer ve aynı ekranda onaylanır.

**Yanlış öneri riski.** Dolu ve sütununa uyan yanlış değer (weld date sütununda VT tarihi) hiç yakalanmaz; onu §4c ya da kişi görür. Karışık bir örüntüde birkaç satır gerçekten başka anlama gelebilir: öneri örneklerin yanında bütün satırları açabilir. Üçüncü güvence geri almadır. Değer örüntüsünden öğrenme (heat no) ilk halde yoktur (bekleme listesi).

### 4c. Biçimi doğru, mantığı şüpheli değer

Yazılır, hücrede sarı işaret durur ve "Kontrol edin" listesine girer (203. karar). **Şemaya söz eklenmez;** iki hazır söz yeter:

- `happened: true` olan tarih bugünden sonraysa. Bugün yalnız yazarken uyarır, artık okurken de işaretlenir.
- `rules` içindeki `check` kuralı: `on` yalnız `create` ve `update` taşır, `else` `"warn"`dır, koşulu **aynı kaydın olağan alanları** ile sabitlerdir. Paket üç kural ekler: VT tarihi weld date'ten önce olamaz; weld date fit-up date'ten önce olamaz; çap 0 ile 60 inch arasındadır. `when` alanların dolu olmasını ister, boş alan şüphe değildir. Sözü kuralın `message` etiketidir.

İşaret **saklanmaz, okurken hesaplanır** (kural 10): değer düzelince kendiliğinden kalkar, elle girilen değerde de görünür. Liste ile süzgeç aynı koşulun SQL halidir; `condition-sql.ts` bugün yalnız sabitle karşılaştırır, aynı kaydın alanıyla ve bugünle karşılaştırma eklenir. İşaret, koşulun sorduğu **bütün** alanları o satırda gören kişiye çizilir. Hiçbir yazmayı durdurmaz; `block` kurallarını çalıştırmak bu işte yoktur. Kurulu projede yalnız gelecekteki tarih işaretlenir. VT tarihinin işareti tabloda da görünsün diye `piping` 1.9.1 weld log'a VT date sütununu ekler (1 Ocak 2027).

**"Doğru, işareti kaldır" (8-11c).** Onay saklanır: kaydın `data.$ok` anahtarında, kural başına bir tane, kuralın okuduğu bütün değerlerin kopyası ve koşulunun özetiyle (biçim sözleşme §6).

- Bugünkü değerler ve kural kopyayla aynıysa işaret çizilmez. Değer değişince işaret döner, eski değer gelince yine kalkar; kuralın koşulu ya da sınırı değişince de döner. Kuralın adı ya da sözü değişince onay durur.
- Onaylayan, sarı duran değeri değiştirebilendir (`replace_by` dahil); karşılaştırılan öteki değeri görmesi yeter. Onayı kaldıran ve geri alan da aynı haktan geçer. Kuralın bir alanını görmeyene ne işaret ne onay söylenir, isteği de ikisinde aynı cevabı alır.
- Onay herkesin işaretini kaldırır: kişinin değil, kaydındır. Geçmişte durur ve geri alınır.
- Onay, kayıtta yapılmış iş sayılmaz: yükleme ya da kaydın elle açılması geri alınınca onaylı kayıt da gider, sayısı önceden söylenmez. Başka bir değer de yazılmışsa kayıt kalır.
- Hiçbir kuralı çalıştırmaz. Onay tek tektir; toplu onay yoktur. Kural başına yalnız son onay hatırlanır.
- Ekranda (8-11c-2) düğme kartta sarı değerin altında, tabloda satırın menüsündedir ("Doğru, işareti kaldır: Weld date"); yalnız onaylayabilen görür. Kartta onaylanan değerin altında "Onayı kaldır" durur. Kişinin o satırda kaydedilmemiş yazısı varken düğme basış almaz. Ctrl+Z onayı da geri alır. "Kontrol edin" listesinde onaylanan satır, liste yenilenene kadar yerinde kalır.

### 5. Toplanan alanın yüklenmiş değeri

NDT sonucu bugün `rollup` alanıdır (0005) ve hesabı motorda yoktur. Dosyadaki değer **aynı alan kimliğiyle `data` içinde** saklanır. Yüklenmiş değer kaynaktır, hesaplanan değildir: silinirse yeniden üretilemez; hesaplanan `derived` içinde kalır (kural 10).

**Şema:** `field_rollup.importable: true`. `editable_by` bu alanda "kim doğrudan yükleyebilir" demektir. İki doğrulayıcı da şunları reddeder: `aggregate` `latest` değilse (`importable_not_latest`); değeri metin, sayı, tarih ya da seçim değilse (`importable_type`); `editable_by` boşsa (`importable_without_role`).

| Yer                     | Kural                                                                                                                                                                                                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Derleme                 | Alan, topladığı değerin tipiyle okunur ve `loaded` işareti taşır                                                                                                                                                                                                                        |
| Yazma                   | Alan `engineWritten` ve `closed` **kalır**; yanına yalnız yükleme ve öneri onayı (§7) yolunda, `import` izniyle sorulan `loadable` yolu eklenir. Hücre, form, adım formu, toplu yama, yapıştırma, kuralın `set`i, `carry`, `derive` kopyası ve gruba alan ekleme `field_read_only` alır |
| Okuma, süzme, sıralama  | `stored.ts` ile `stored-sql.ts` olağan alan gibi okur. Gizlilik toplanan alanın bugünkü kuralıdır                                                                                                                                                                                       |
| Geçmiş, geri alma       | Olağan `record_change` satırı; geri almak `editable_by` rolü ister (`undo/rights.ts` bugün `closed` alanı sormadan atlar, `loaded` alanda sorar)                                                                                                                                        |
| Sayım                   | Seçenek kapatma ve sütun kaldırma sayımları (`option-counts`, `filled-counts`) `importable` alanı da sayar                                                                                                                                                                              |
| "Henüz çalışmıyor" notu | "Şimdilik yalnız Excel'den dolar" olur; `ANSWER_FORM` artırılır                                                                                                                                                                                                                         |
| Kurallar                | Yüklenen değer hiçbir kuralı tetiklemez. 4. aşamada `update:<toplanan alan>` **gösterilen** değer değişince çalışır; yüklenmiş değeri ilk kez karşılayan rapor hiç tetiklemez, retse seçim listesine düşer                                                                              |

**Rapor gelince (4. aşama).** Yüklenmiş değer hiç ezilmez; hangisinin **gösterildiği** değişir. Aynı `from` ve `where` taşıyan alanlar bir bütündür (sonuç, rapor no, tarih, hata), hepsi tek kaynaktan okunur:

1. Programda rapor yoksa yüklenen görünür.
2. Yüklenen rapor numarasıyla aynı numaralı rapor varsa (`foldKey`) rapor görünür.
3. Numaralar farklıysa tarihi yeni olan görünür; tarihsiz yüklenen en eskidir; tarih eşitse rapor görünür.
4. Aynı numaralı raporla yüklenen değer farklıysa "Yüklenen sonuç rapordan farklı" listesine düşer. Program düzeltmez. Numarası olmayan ya da yazımı benzeyen (`RT-1`, `RT-001`) sonuç "Karşılaştırılamadı" listesine düşer.

Yeniden yükleme gösterilenle değil, yüklenmiş değerle karşılaştırılır.

Numara alanı toplanan türün anahtarını, tarih alanı `order_by` alanını okuyan `importable` alandır; motorda yöntem ya da NDT adı geçmez.

**Raporu eksik.** Sonuç var, rapor no ya da tarih yok: değer alınır, Weld log'da "Raporu eksik" hazır süzgecinde ve yükleme sonunda sayısıyla durur.

**Eski retler.** 8-3 ile "Yüklenen retler" hazır süzgeci gelir: sonucu ret olan bütün kaynaklar. **Karşılanıp karşılanmadığı ve ek çekim seçimi 4. aşamadadır:** ek çekimi atayan motor bugün yoktur ve dosya hangi ek çekimin hangi rete ait olduğunu söylemez. O aşamada liste, ek çekimi bağlanmamış retleri gösterir; kişi hangisi için ek çekim isteneceğini tek tek seçer. Geriye dönük rapor girilince de kendiliğinden ek çekim atanmaz.

### 6. Eşleme

**Hedef sütunlar** görünümün sütunları ile `imports` girişinin yollarıdır; her biri `isShown` ve yazma hakkıyla sorulur. "Tabloyu düzenle" ile eklenen sütun ve kaynakçı yeri bu yüzden kendiliğinden listededir. `imports.columns` yalnız **başlık sözlüğüdür:** sütunun bugünkü adı ile sözlükteki başlık birlikte tanınır. Sözlükteki başlık, dosyada tablonun başka sütunlarına ait bir üst başlığın altındaysa kendiliğinden eşlenmez, sorulur.

**Paket** (`piping` 1.9.0): `weld_log_import` başlıklarına fit-up ve weld tarihi, WPS, dört kaynakçı yeri, iki heat no, RT kategorisi, oranlar, VT (rapor no, tarih, sonuç) ve yöntem başına NDT (request, rapor no, tarih, teknik, sonuç, hata tipi, boyu, ayrıntısı, film no) girer. Bu NDT alanları `importable` olur; `editable_by` proje yöneticisi, kalite mühendisi ve kaynak mühendisidir. Kaynak mühendisine `weld`, `spool`, `isometric`, `line` türlerinde `create` ve `import` verilir (0025 §3). VT alanlarına `replace_by` (§7), `rules` içine §4c'nin üç kuralı, saklı süzgeçlere "Raporu eksik" ile "Yüklenen retler" girer. `approval_roles` paketten kalkar, **şemada kalır ve okunmaz**: şemadan silinseydi kurulu projelerin ve firma şablonlarının tanımı geçersiz olurdu. `welding` 1.4.0: kaynakçıda `name` ve `status` zorunlu olmaktan çıkar, `status` varsayılanı kalkar (0025'te kararlıydı).

**Öteki listeler** (`piping` 1.10.0, 8-7a): line, isometric ve spool tabloları birer `upsert` girişi taşır (`line_import`, `isometric_import`, `spool_import`). Line listesi numarası, Area ve açıklamasıyla; isometric listesi revizyonu, line'ı, iki firması, Fluid code, Piping class ve çapıyla; spool listesi isometric'i, numarası ve firmasıyla yüklenir. Isometric dosyası programda olmayan line'ı, spool dosyası programda olmayan isometric'i açar (`open`); açılmayan line kırmızı metin kalır, isometric'i açılmayan spool satırı yazılmaz. Revizyon numaranın parçası değildir: yeni revizyonlu satır aynı kaydı değiştirir. Yetki değişmez: proje yöneticisi ile imalat ve saha mühendisi ekler ve değiştirir, kaynak mühendisi yalnız ekler. Çizim dosyası ve hesaplanan sütun yüklenmez. **Sertifika** welder listesiyle tek yüklemede yazılır (228. karar, 8-7f); o parça gelene kadar Excel'den yüklenmez.

**Welder, WPS ve PQR** (`welding` 1.5.0, 8-7c): üç tablo da birer `upsert` girişi taşır (`welder_import`, `wps_import`, `pqr_import`). Welder'ı numarası bulur; zorunlu olan numara ile firmadır. WPS ve PQR'ı numarası ile sahibi birlikte bulur: iki firmanın aynı numarası iki ayrı belgedir. Durumu yazılmayan yeni WPS "Draft" olur. Hesaplanan sütun, PDF dosyası ve PQR'ın test sonuçları yüklenmez; `open` yazılmaz, WPS ve PQR dosyadan açılmaz (200. karar). Yetki değişmez: proje yöneticisi ve kaynak mühendisi ekler ve değiştirir, ötekilerde düğme yoktur. Welder'ın WPS sütununda ve WPS'in PQR sütununda hücrede **tek numara** varsa bağlanır, o alanda duran bağa eklenir. Birden çok numara ya da programda olmayan numara 8-7d'ye kadar yazılmaz: kırmızı da durmaz, "Yazılmayan hücreler" listesindedir, satırın kalanı yazılır. `welder_status_update` girişi durur; ekran önce `welder_import` girişini seçer.

**Kurulu projeler eski paketle kalır.** Onlarda var olan sütunlarla yükleme çalışır; tanınmayanları açma, NDT sütunları, VT onayı ve §4c'nin paket kuralları yoktur, ekran söyler: isometric ya da spool'u programda olmayan satırların yanında nedeni ve çıkışı yazar (girişte `isFromBefore`, sözleşme §9; yetki eksikse bu cümle çıkmaz). **Eski firma şablonuyla açılan yeni proje de öyledir.** Yetki "Roller"den verilebilir. Yenisi için hazır paketle yeni proje açılır; deneme projesinde "Baştan başlat" yeter. Line, isometric ve spool tablolarında "Excel yükle" düğmesi de yalnız `piping` 1.10.0, WPS ve PQR tablolarında yalnız `welding` 1.5.0 ile kurulan projede vardır (eski projede welder tablosunun düğmesi yalnız var olan welder'ı değiştirir); eskisinde düğme çıkmaz, başka bir şey değişmez ve kurulu projenin paketi kendiliğinden yükselmez.

**Saklanan eşleme** (`import_mapping`) tanımda değil proje tablosundadır. Tanımda olsaydı her düzeltme yeni sürüm açar, süren yüklemeyi durdurur ve `definition: "edit"` isterdi.

| Sütun                                                                   | İçerik                                                                                                                                                                   |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `record_type`, `party_id`                                               | Türü ve kimin olduğu. `import` izninin kapsamı bütün firmalar olanınki boştur; taşeronunki kendi tarafıdır ve yalnız o taraf görür (içinde başka firmanın adı geçebilir) |
| `name`, `sheet_name`, `header_hash`, `used_at`, `version`, `deleted_at` | İlk adı dosyanın adıdır                                                                                                                                                  |
| `document`                                                              | `MappingDocument` (sözleşme §4): sütunlar, yazım karşılıkları, soruların cevapları, düzeltme önerilerinin cevapları; en çok 256 KiB                                      |

- Bağ ve firma eşlemesi (`WPS-01` şu belge, "ABC BORU LTD." şu taraf) `values` içinde kimlikle durur; kullanılırken hedef kişiye yeniden sorulur, görünmüyorsa cevapsız sayılır.
- **Seçenek yazımı** ("R", "OK", "KABUL"): tek seçenek alan sütunda listeye uymayan her ayrı yazım, hücre sayısıyla bir kez sorulur: bir seçenek ya da "Olduğu gibi kalsın, kırmızı dursun". Cevap **seçenek listesinedir**: aynı listeyi kullanan bütün sütunlarda geçerlidir ve hepsi için `values` içine yazılır. Program öneri getirmez; cevapsız yazım, öteki sorular gibi karşılaştırmayı durdurur. Seçenek kalkmış ya da kapatılmışsa, ya da saklanan satırlar birbirini tutmuyorsa yeniden sorulur. Bir sütunda 20'den çok **yeni** yazım varsa tek tek sorulmaz: "Bu sütun uymuyor olabilir, eşlemeyi düzeltin" denir, kişi sürerse o sütunun listeye uymayan bütün hücreleri kırmızı yazılır: başka sütun için verilen ya da hatırlanan cevap orada kullanılmaz. Karşılaştırma, kullanılan her karşılığı hücre sayısıyla gösterir ("R = Rejected (12 hücre)"), hatırlananı da.
- **5. aşamadaki yapay zekâ aynı belgeyi `origin: "suggested"` ile doldurur.** Böyle satır kişi onaylamadan eşleme sayılmaz. Bugün `origin` değerleri `person` ve `name`dir (tam aynı ad); yapay zekâ bu işte yazılmaz.
- **Tanıma:** `header_hash`, katlanmış başlıkların (grup, ad) **sırasız** özetidir; yeri değişen, dosyada **bir kez geçen** sütun dosyayı değiştirmez. Eşitse ve yinelenen başlık sorusu yoksa eşleme sayfası atlanır. Değilse başlıklarının en az onda sekizi tutan eşleme dolu gelir, **yalnız yeni ya da değişen sütun ve yazım** sorulur. Hiçbiri tutmuyorsa sözlük önerir. Aynı başlıklı birden çok eşleme varsa program seçmez, sorar.
- **Yinelenen başlık** ("Report No", "Date", "Result" her yöntemde; 207. karar). Kural: ayırt edilebiliyorsa sorulmaz, edilemiyorsa **yinelenen adı taşıyan sütunların hepsi** tek ekranda, ilk üç değeriyle onaylatılır; hiçbiri sessizce eşlenmez.
  - **Kimlik:** önce grup başlığı: (grup, ad) çifti dosyada bir kez geçiyorsa sütun yinelenen sayılmaz. Değilse solunda ve sağında dosyada **bir kez geçen** en yakın başlık ile ona uzaklığı (`left`, `left_gap`, `right`, `right_gap`). Bitişik komşu yetmez: bloğun ortasındaki sütunun komşuları her blokta aynıdır.
  - **Ne zaman sorulur:** (a) dosyadaki **herhangi bir** yinelenen adın sayısı ya da kimliği saklanandan farklıysa, yinelenen adların hepsi; (b) iki sütunun solundaki ve sağındaki bir kez geçen başlık aynıysa (aynı ad iki ortak başlık arasında birden çok geçiyorsa) başlık onları ayıramaz: **her yüklemede**, başlık satırı bayt bayt aynı olsa da.
  - **Grubunu söylemeyen yinelenen ad her yüklemede sorulur** (proje sahibi, 1 Ocak 2027): kendi başlığında ya da üstündeki başlıkta tablonun grup adı (`RT`, `UT`) geçmeyen ad, arada ayırt eden sütun olsa da ("Report No, Date, Result | Remarks | Report No, Date, Result") sorulur. Her birinin aynı yanında, değerin gittiği yöntemi söyleyen bir sütun varsa ("RT Request, Report No, Date, Result, UT Request, Report No, Date, Result") blok tanınır, sorulmaz. Grup adları tanımdan okunur: aynı adı taşıyan sütunların üst başlığı ve böyle bir adın önündeki söz ("VT result" içinde "VT"). Adı geçenler eskisi gibi hatırlanır.
  - Önceki cevap yanında yazar, seçili gelmez. Onaylanana kadar karşılaştırma açılmaz.
- **Adı tek başına belirsiz başlık** dosyada bir kez geçse de komşusuyla saklanır; komşusu ya da ona uzaklığı değişince yalnız o başlık, önceki cevabıyla yeniden sorulur. Belirsiz: adı tablonun birden çok sütununa uyan ya da programın tanımadığı, kişinin adı ortak bir sütuna ("Report No") eşlediği başlık. Komşu, dosyada bir kez geçen ve adı belirsiz olmayan başlıktır. Belirsiz olmayan başlığın çevresi değişince soru doğmaz.
- **Tek satırlık başlığın üstündeki satır** (`RT`, `UT`) belirsiz ve yinelenen başlıkta `group` içinde saklanır; değişince o sütunlar sorulur; içindeki rakamlar (tarih, revizyon) karşılaştırılmaz. Tanımada ve özette sayılmaz.
- **Başlık değişimi:** saklanan bir başlık dosyadan gitmiş ve yeni biri gelmişse belirsiz ve yinelenen başlıkların hepsi sorulur (`RT Request, Rate, Date` yerine `UT Request, Rate, Date`: aradaki sütun değişimi gizler).
- Tanınan dosyada karşılaştırma, "dosyadaki sütun → programdaki sütun" listesini ilk değerleriyle açık gösterir.
- **Kapalı alan:** eşleme okunurken kişiye kapalı yollar (`isShown`) süzülür, kaydederken görmediği satırlar korunur.
- İki firmanın düzeni iki ayrı satırdır; hangisinin kullanıldığı karşılaştırmanın üstünde yazar, yanında "Eşlemeyi düzelt" durur.
- **Cevap yalnız verildiği soruya cevaptır** (0027 §5): `seen` içindeki kanıt tutmuyorsa yeniden sorulur. Kalkmış alan ya da adı değişmiş yer (`place`) de yeniden sorulur; sunucu ayrıca `place_renamed` ile korur.
- "Karşılaştır"a basılınca saklanır. Değiştiren, o türde `import` hakkı olan ve aynı taraftaki kişidir; `version` uymazsa 409 alınır ve yenisi okunur.

### 7. Taşeronun dosyası

- Hazır taşeron rolünde `create` yoktur: numarası bulunamayan satır "yazılmaz" olur, tanınmayanlar sayfası açılmaz. Yalnız kendi firmasının kaynaklarını bulur (0014 kapsamı). Yazabildiği olağan hücreler kendi onayıyla hemen yazılır; onları tabloda da yazabiliyor.
- **Onay bekleyen değer (parça 8-9)** iki durumda doğar; ikisi de alan düzeyinde ayardır, kodda NDT ya da VT adı geçmez:

  | Alan                                                                                    | Boşsa            | Doluysa, farklıysa                                      |
  | --------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------- |
  | `importable`, kişi `editable_by` rolünde değil (NDT; 196. karar)                        | Öneri            | Yazılmaz, "ana firmanın değeri duruyor" diye listelenir |
  | `replace_by: [roller]`, kişi o rollerde değil (VT tarihi, rapor no, sonucu; 205. karar) | Doğrudan yazılır | Öneri                                                   |

  Yeri uymayan metin tutuyorsa boş sayılır.

- **VT'nin `replace_by` rolleri** (211. karar): proje yöneticisi, kalite mühendisi, inspector ve kaynak mühendisi. Dolu VT rapor no'sunu, tarihini ve sonucunu bunlar değiştirir, gelen öneriyi de bunlar onaylar. İmalat ve saha mühendisi listede yoktur: taşeron gibi boş yeri doğrudan yazar, dolu yerdeki değişikliği onay bekler.
- **`replace_by` her yazma yolunda sorulur** (209. karar): yükleme, hücre, form, kart, toplu yama ve yapıştırma. Dolu değeri değiştirmek gibi **boşaltmak** da onay ister. Değeri aynı bırakan yazma sorulmaz. Kişinin kendi yazdığını, araya başka değişiklik girmeden geri alması (Ctrl+Z) onay istemez: hücre onun yazmasından önceki haline döner. Araya başka işlem girdiyse, aynı değer yeniden yazılmış olsa bile, kapı sorulur: hakkı yoksa **o yer** olduğu gibi kalır ve `changed` ile söylenir, işlemin geri kalanı geri alınır. Bu, geçmişin sırasıyla (`seq`) sorulur, değerle değil.
- **Hangi parçada, o güne kadar ne olur:**

  | Parça | Ne getirir                                                                                                                                                                                                                                                                                             |
  | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | 8-2   | Şemada `replace_by`, pakette VT alanları. Yalnız yeni kurulan projede vardır; kurulu projede kural da onay da yoktur                                                                                                                                                                                   |
  | 8-1f  | **Kapı.** Yazıcı, kilitli satırın bugünkü değerini görünce sorar (`access/replace.ts`; çağıran `write/open-rows.ts`): dolu, farklı ve kişi o rollerde değilse alan `field_read_only` alır. Tek kapıdır; tablo ile yükleme parçası aynı yazıcıdan geçtiği için ikisi birden kapanır. 8-1b ayrıca sormaz |
  | 8-1c  | Karşılaştırma aynı işlevi sorar ve hücreyi `locked` verir: yükleme ekranında gridir, "ana firmanın onayı gerekir, şimdilik yazılmaz" diye sayılır; satırın öteki hücreleri yazılır                                                                                                                     |
  | 8-9   | **Onay yolu.** Kapıda kalan değer reddedilmek yerine öneri olur: yüklemede ve tabloda. Tabloda hücre eski değeriyle durur, yanında "onay bekliyor" yazar                                                                                                                                               |

  Yani 8-1f'den 8-9'a kadar taşeron dolu VT sonucunu **hiçbir yoldan** değiştiremez; boş olanı yazar. Onaysız değişiklik hiçbir ara halde mümkün değildir: 8-1e, 8-1f birleşmeden birleşmez. NDT sütunları da 8-9'a kadar taşerona gridir.

- **Öneri** kayda yazılmaz, `value_proposal` satırı olur (göç `value_proposal`): `run_id` (tabloda elle yazılandan doğduysa boş), `record_id`, `path`, `before`, `value`, `status` (`open`, `accepted`, `rejected`, `withdrawn`), `decided_by`, `decided_at`. Yalnız geçerli değer öneri olur; okunamayan yazı "sorunlu" listesindedir.
- **"Boş mu" sorusundan önce** alanın o satırda taşerona görünüp görünmediği sorulur; görünmüyorsa cevap olmayan alanınkidir.
- **Onaylayan,** alanın `editable_by` (NDT) ya da `replace_by` (VT) rollerinden birini **o kaydı kapsayan ve `update` veren** izin satırında taşır: `checkUpdate` olağan yazmadaki gibi sorulur, kaydı yalnız bir bağdan görmek yetmez. Weld log'daki "Onay bekleyen sonuçlar (24)" listesinde eski ve yeni değeri görür, hepsini ya da seçtiklerini onaylar ya da reddeder. Bugünkü değer `before` ile aynı değilse yazılmaz, söylenir. Onay olağan bir işlemdir ve geri alınır.
- Geri alınan yüklemenin açık önerileri `withdrawn` olur. Taşeron yalnız kendi önerilerinin durumunu görür.

### 8. Okuyucu ve sınırlar

**Kendi akışlı okuyucumuz** (`fflate` ile `sax`). Deneme ölçümü (`saxes` ile), Chrome Worker, 100 sütun, uydurma dosya, satırlar bellekte tutulurken:

| Satır   | Kendi okuyucumuz                | `read-excel-file`                 |
| ------- | ------------------------------- | --------------------------------- |
| 30.000  | 3,4 ile 3,6 sn, en çok 330 MB   | 3,8 ile 4,1 sn, 460 MB            |
| 100.000 | 10,5 ile 10,6 sn, en çok 523 MB | 12,4 ile 12,5 sn, en çok 1.127 MB |

Belirleyici olan süre değildir: kütüphane `#N/A` hücresini boş hücreden ayırmaz, "hatalı hücre söylenir" ölçütü onunla karşılanmaz. 811.347 hücrede iki okuyucu aynı değeri verdi. 8-1a deneme kodunu temel alır; üstüne CRC denetimi, otomatik testler ve gerçek Excel'in kaydettiği uydurma dosya eklenir.

**XML ayrıştırıcısı `sax` 2.0.1'dir** (bağımlılıksız, BlueOak-1.0.0, bakımı sürüyor; sürüm tam sabit). `saxes`in son sürümü 2021'dendir. Aynı okuyucuda `sax` daha hızlı çıktı (Node, 100.000 satır: 7,9-8,3 sn; `saxes` 10,7-11,0 sn) ve 10.670.824 dolu hücrede aynı değeri verdi. `saxen`in yeni sürümleri alınmaz: 31 Aralık'ta birkaç saatte beş sürüm çıktı. Ayrıştırıcı tek işlevin içindedir.

**8-1a'nın ölçümü** (derlenmiş Worker, Chrome, 100 sütun, satırlar pencerede tutulurken; tek bilgisayar, zayıf bilgisayar denenmedi):

| Satır   | Süre       | Bellek, en çok | Sayfanın en uzun duraksaması |
| ------- | ---------- | -------------- | ---------------------------- |
| 100.000 | 8,5-9,1 sn | 510 MB         | 25 ms                        |
| 200.000 | 17-18,2 sn | 767 MB         | 166 ms                       |

**Numara Excel'de göründüğü gibi okunur:** hücrede 1 durup `000` biçimiyle `001`, 14 durup `"K-"000` ile `K-014` görünen tam sayı, yapıştırmadaki gibi görünen metniyle gelir ve ham sayısını da taşır (`{ text, number }`); miktar, para, yüzde ve tarih sayı ya da tarih kalır, metni kesin olmayan ya da eksi sayı sanılacak olan sayı biçimiyle birlikte bildirilir (`{ number, format }`).

| Sınır                          | Değer                           |
| ------------------------------ | ------------------------------- |
| Dosya; açılmış hali            | 100 MB; 1 GB, açılırken sayılır |
| Veri satırı; sütun             | 100.000; 500                    |
| Bir hücre                      | Alanın sınırı (0019 §2)         |
| Karşılaştırma ve parça gövdesi | 400 kayıt, 20.000 değer, 2 MiB  |
| Saklanan eşleme                | Tür ve taraf başına 20 canlı    |

- **Satır sınırı dosya başınadır, proje başına değildir:** iki dosyada 160.000 kaynak yüklenebilir. Başlık ve boş satır sayılmaz. Sınırın nedeni tarayıcının belleğidir; sayı tek yerde durur (`IMPORT_LIMITS`), ekrandaki metin de onu okur. 8-1a 200.000 satırı ölçtü, okuma rahat; sınır, eşleme ve karşılaştırmanın belleği de 8-1e'de ölçüldükten sonra yükseltilir (dosya boyu ve farklı metin sınırıyla birlikte). Aşan dosya, eşleme açılmadan ve nedeniyle söylenir: "dosyayı bölüp yükleyin".
- Yalnız `.xlsx`. `.xls`, `.xlsb`, parolalı, bozuk ve bomba dosya kendi nedeniyle reddedilir. DOCTYPE ve dış varlık reddedilir, dış bağlantı açılmaz.
- **Formül çalıştırılmaz,** saklı sonucu okunur; sonucu yoksa hatalı hücredir. Metin her yerde veridir.
- Dosya adı en çok 200 harf, denetim harfleri atılır. Değer ve dosya adı günlüğe yazılmaz.
- Sunucu istemcinin karşılaştırmasına güvenmez: her parça yetki, tip, sürüm ve anahtar denetiminden yeniden geçer.

**Yazılmayanların dosyası (8-6).** "Yazılmayanları Excel olarak indir" düğmesi karşılaştırmada ve yükleme sonunda durur; dosya Worker'da üretilir, sunucuya gitmez.

- **İçinde:** başlığa kadar olan satırlar, bir hücresi bile yazılmayan satırlar özgün hücreleriyle, sonda "Neden yazılmadı" sütunu (ekrandaki listelerin sözü; hücrede kalan için sütunun adı ve harfi). Kişinin işaretini kaldırdığı satır sorunlu sayılmaz, girmez.
- **Yeniden yüklenir:** okuyucudan sonra bu sütun, başka hiçbir şey başlıklara bakmadan çıkarılır; tanınan eşleme aynen tanınır. Adı bu yüzden yalın "Neden" değildir: kişinin dosyasında "Neden" adlı kendi sütunu olabilir.
- **Birleşik hücre:** numaranın yukarıdan gelen parçası satıra yazılır; numarası eksik satırın önünde boş satır durur. İkisi de olmasaydı satır, yeni dosyada üstüne gelen başka kaydın numarasını alırdı.
- **Yazıcı kendimizindir** (`fflate` ile, `problems/xlsx-writer.ts`). `write-excel-file` 4.1.24 denendi (MIT, bakımı sürüyor) ve alınmadı: hata hücresi yazamaz (`#N/A` metin olur, yeniden yüklenince metin alanına yazılırdı), metni "metin olarak yazılmış" diye işaretleyemez (`=1+1` hücresi düzenlenince formül olur), 32.767 harften uzun metinde durur ve kuruluma 35'ten çok dolaylı bağımlılık getirir (`archiver-node`).

### 9. Ekran, erişilebilirlik, telefon

Pencere klavyeyle gezilir; adım değişince odak başlığa gider, kapanınca düğmeye döner. İlerleme `progressbar`dır ve en çok 5 saniyede bir sesli duyurulur. Listeler gerçek tablodur, onay kutuları kaydın ve sütunun adını taşır. Yazarken sayfadan çıkış sorulur. Büyük listeler yalnız görünen satırı çizer; satırlar Worker'da durur. **Telefonda "Excel yükle" yoktur;** "Son işlemler" ile hücrelerin işareti vardır. **Metinler** sözleşmenin §8'indedir; tür ve alan adı tanımdaki etiketten gelir ({tür}, {alan}), ekranda "welder" ya da "NDT" sabit yazılmaz.

**"Son işlemler"** (0029 §6) ilk yazan ekranla aynı anda gelir: sol menünün altında, yalnız toplu işlemler (yükleme, toplu değişiklik, kural uygulaması, geri almaları). Satırda kim, ne zaman, dosya adı, sayılar, durum, "Sürdür", "Böyle bırak" ve "Geri al".

**Onaylı dokuz taslak:** altı yükleme ekranı; düzeltme önerileri (7), kırmızı ve sarı hücre (8), "Yüklemeden kalanlar" (9). 31 Aralık 2026'da "böyle kodla" dendi; iki düzeltmeyle: "oranlara ve sayımlara girmez" sözü yalnız kırmızı bölümlerin (Tanımsız, Sütununa uymayan) altında yazar, sarılar girer; şerit tablonun hemen üstünde durur. Şeridi yalnız o tabloda var olan kayda yazabilen kişi görür (proje sahibi, 1 Ocak 2027): sunucunun sütunlara koyduğu `write` ve `load` bilgisine bakılır, yalnız okuyan için istek de gitmez.

| Ekran                                                         | Ne gösterir                                                                                                                                                                                                              | Parça |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| Kırmızı hücre                                                 | Dosyadaki yazı, kırmızı zemin, önünde ünlem simgesi; ipucunda ve ekran okuyucuda "tanımsız ya da size açık değil" ya da "bu sütuna uymuyor". Kartta da öyle                                                              | 8-1g  |
| "Yüklemeden kalanlar"                                         | Tablonun **hemen üstündeki** şeritten ve yükleme sonundan açılır: "Tanımsız", "Sütununa uymayan", "Kontrol edin" (8-11 doldurur). Alan, yazı, firma, kaç kayıt, "Göster" (tablo ona süzülür), "Excel olarak indir" (8-6) | 8-1g  |
| "Düzeltme önerileri"                                          | §4b: öneri başına örnek satırlar, "Taşı", "Olduğu yerde kalsın", gerekiyorsa "Nereye?"                                                                                                                                   | 8-10  |
| Sarı hücre ve "Kontrol edin"                                  | Değerin yanında üçgen simge, ipucunda kuralın sözü; aynı biçimde liste. Onaylı taslakta satırın "Doğru, işareti kaldır" düğmesi vardır (§4c)                                                                             | 8-11  |
| Toplu bağlama                                                 | "Tanımsız" bölümünde "28 hücreyi bağla": aday kayıt, firması, kaç kaynak. "Welder olarak aç" 8-4'ün açma yolunu, "Var olanı seç" bunu çağırır                                                                            | 8-12  |
| "Daha önce silinmiş" ve "zaten var" grupları, "Böyle bırak"   | §2, §3, §4                                                                                                                                                                                                               | 8-1e  |
| "Onay bekleyen sonuçlar" listesi ve hücredeki "onay bekliyor" | §7. **Taslağı yok:** 8-9'dan önce gösterilir                                                                                                                                                                             | 8-9   |

**Renk tek işaret değildir:** kırmızı ile sarı ayrı simge ve ayrı söz taşır, karşıtlık en az 4,5'tir, simge klavyeyle odaklanan hücrede okunur. Bir hücre iki işaret taşımaz: metin duran yerde değer yoktur.

## Parçalar

Her satır bir PR'dır. "Taslak" yazanın ekranı önce gösterilir. Dalga 1'in dosya sahipliği sözleşmenin §7'sinde kesindir.

| Parça                                                 | Ne getirir                                                                                                                                                                                    | Dosyalar                                                                                                                                                                                                | Bekler              | Denetim                    |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | -------------------------- |
| **8-1s** Sözleşme                                     | Tipler, sınırlar, kodlar, metnin saf işlevleri, istemci şemaları, boş rota kaydı                                                                                                              | Sözleşme §1                                                                                                                                                                                             | Yok                 | Tasarımla birlikte         |
| **8-1a** Okuyucu                                      | Worker'da `.xlsx` okuma, sınırlar, ret nedenleri                                                                                                                                              | `apps/web/src/import/read/`                                                                                                                                                                             | Yok                 | Kod, bir                   |
| **8-1b** Yazma hattı                                  | Göç `import`, aç, parça, sürdürme, bırakma, parçalı geri alma                                                                                                                                 | `db/`, `records/import/{run,write,undo}*`, `write/operation.ts`, `undo/{undo-operation,since,changes}.ts`, `access/import-rights.ts`, `apps/api/src/imports/{run,undo}*`, `bench/import/`               | 8-1s                | Kod                        |
| **8-1c** Karşılaştırma                                | Karşılaştırma rotası                                                                                                                                                                          | `records/import/compare*`, `apps/api/src/imports/compare*`                                                                                                                                              | 8-1s                | Kod, bir                   |
| **8-1d** Son işlemler                                 | Liste ekranı, rota 12'nin eki; `operation-*` dosyalarının **tek sahibi**                                                                                                                      | `libs/engine/src/access/operation-*`, `apps/web/src/operations/`                                                                                                                                        | 8-1s                | Ekran, tek                 |
| **8-1f** Uymayan metin, çekirdek; dolu değerin kapısı | §4a'nın sunucusu, §7'nin kapısı; göç `text_change`                                                                                                                                            | `records/{model,read}/`, `records/write/` (`operation.ts` dışında), `undo/` (8-1b'ninkiler dışında), `access/{change-filter,past-fields,replace}.ts`, `apps/api/src/records/{texts*,write-outcomes.ts}` | 8-1s                | Kod (kayıt çekirdeği, göç) |
| **8-2** Paket ve şema                                 | `importable`, `replace_by`, `open`, `stand_in`, iki doğrulayıcı, paketler, roller, süzgeçler, üç `check` kuralı, `docs/03`                                                                    | `schema/`, `libs/definition/`, `tools/`, `packages/`, `tables/field-places.ts`                                                                                                                          | 8-1s                | Kod, bir (yetki)           |
| **8-1e** Ekran                                        | **İlk denenen hal:** dosya seç, eşle, karşılaştır, var olan bağlarla ekle ve güncelle, geri al, sürdür. Uymayan ve tanımsız hücre bu halde listelenir, yazılmaz (zorunlu alandaysa satırı da) | `apps/web/src/import/` (`read/` dışında), `api/imports-client.ts`                                                                                                                                       | 8-1a ile 8-1d, 8-1f | Ekran, tek                 |
| **8-11** Kontrol edin                                 | §4c: sarı işaret, süzgeç, liste, "Doğru, işareti kaldır"                                                                                                                                      | `records/read/{doubts,condition-sql,read-records}.ts`, `apps/web/src/grid/marks/`                                                                                                                       | 8-1f, 8-2           | Kod, bir                   |
| **8-1h** Girişin cevabı                               | Görünümün cevabı `imports` taşır: girişler, kişinin hakları, tabloda olmayan hedef sütunlar (sözleşme §9)                                                                                     | `access/view-imports.ts`, `access/view-{compile,definition}.ts`, `api/views-client.ts`                                                                                                                  | 8-1b                | Kod, bir (yetki)           |
| **8-1g** Uymayan metnin ekranı                        | Yükleme metinleri yazar; kırmızı hücre, "Yüklemeden kalanlar"                                                                                                                                 | `apps/web/src/{grid/marks,card,texts,import/texts}/`                                                                                                                                                    | 8-1e, 8-1f, 8-11    | Ekran, tek                 |
| **8-3** NDT sonuçları                                 | §5                                                                                                                                                                                            | `records/{model,read,undo}`, `access/readiness.ts`                                                                                                                                                      | 8-2, 8-1e, 8-11     | Kod, bir                   |
| **8-4** Olmayanları açma                              | §4; göç `party_close`                                                                                                                                                                         | `import/open*` (üç katmanda), `apps/api/src/people/`                                                                                                                                                    | 8-2, 8-1e           | Kod, bir (yetki, göç)      |
| **8-5** Saklanan eşleme                               | §6                                                                                                                                                                                            | `import/mapping*` (üç katmanda)                                                                                                                                                                         | 8-1e                | Kod, bir                   |
| **8-6** Sorunlu satırlar dosyası                      | Özgün satır ve "Neden" sütunu; tarayıcıda, Worker'da (kendi yazıcımız, §8)                                                                                                                     | `apps/web/src/import/problems/`                                                                                                                                                                         | 8-1e                | Yok                        |
| **8-10** Düzeltme önerileri                           | §4b                                                                                                                                                                                           | `apps/web/src/import/fix/`                                                                                                                                                                              | 8-1e                | Ekran, tek                 |
| **8-7a** Line, isometric, spool                       | `piping` 1.10.0: üç liste yüklenir; yalnız tanım ve test                                                                                                                                      | `packages/piping/`                                                                                                                                                                                      | 8-4                 | Kod, bir                   |
| **8-7b** Sahip ve firma                               | WPS ve PQR sahibi bir kez seçilir; "Başka firmada kayıtlı" grubu (227. karar), weld log'da da                                                                                                 | `apps/web/src/import/{owner-work,groups}*`                                                                                                                                                              | 8-4                 | Ekran, tek                 |
| **8-7c** Welder, WPS, PQR                             | `welding` 1.5.0: bu üç listenin girişleri; sertifika yüklenmez                                                                                                                               | `packages/welding/`                                                                                                                                                                                     | 8-7b                | Kod, bir                   |
| **8-7d** Çok değerli hücre                            | Bir hücrede birden çok WPS, PQR ya da process                                                                                                                                                 | `records/import/`, `records/model/texts.ts`                                                                                                                                                             | 8-7c                | Tasarım ve kod, birer      |
| **8-7e** Sayaç                                        | NDT kuralları numarasıyla yüklenir, sayaç en büyük numarayı geçer; punch yoktur (229. karar). Yapıldı                                                                                                  | `records/import/numbers*`                                                                                                                                                                               | 8-4                 | Tasarım ve kod, birer      |
| **8-7f** Welder ile sertifikası                       | Welder listesindeki sertifika no ve bitiş tarihi tek yüklemede welder ile yazılır (228. karar)                                                                                                | Kendi tarifinde                                                                                                                                                                                         | 8-7c                | Kendi tarifinde            |
| **8-9** Taşeronun önerileri                           | §7, yüklemede ve tabloda; göç `value_proposal`. Taslak                                                                                                                                        | `records/proposals/` (üç katmanda), `apps/web/src/grid/write/`                                                                                                                                          | 8-3                 | Kod, bir (yetki, göç)      |
| **8-12a** Toplu bağlama, sunucu                       | §4a, üçüncü yol: soru, yazma, tek işlem                                                                                                                                                       | `records/read/{bind-check,called}.ts`, `records/write/bind-texts.ts`, `apps/api/src/records/bind-*`                                                                                                     | 8-1g                | Kod, bir (yetki)           |
| **8-12b** Toplu bağlama, ekran                        | "Yüklemeden kalanlar"da "Bağla": adaylar, firma uyarısı, ilerleme, geri alma                                                                                                                  | `apps/web/src/texts/bind/`                                                                                                                                                                              | 8-12a               | Bir, en çok 5 bulgu        |
| **8-12c** "Welder olarak aç"                          | Listeden kayıt açıp aynı pencereye dönmek: 8-4'ün açma yolu bir yüklemenin içinde çalışır, burada yükleme yoktur                                                                              | `apps/web/src/texts/bind/`                                                                                                                                                                              | 8-12b               | Bir, en çok 5 bulgu        |
| **8-12c2** Geri alınmış bağlama                       | 226. karar: bütünüyle geri alınmış toplu bağlama "sonradan değişti" sayılmaz                                                                                                                  | `records/import/{undone-binds,undo}.ts`                                                                                                                                                                 | 8-12a               | Kod, bir                   |
| **8-8** Tek dosyayla kurulum                          | 30.000 ve 100.000 satırlık uçtan uca deneme ve ölçüm                                                                                                                                          | `e2e/`, `bench/import/`                                                                                                                                                                                 | 8-1g, 8-3 ile 8-6   | Yok                        |
| **6-6** Dışa aktarma; **8b** Yeni sütun açma          | `docs/05`; kendi tarifleri yazılır. 6-6 uymayan metni de taşır                                                                                                                                | Kendi tariflerinde                                                                                                                                                                                      | 8-5                 | Kendi tariflerinde         |

| Dalga | Yan yana                                                                                                                                                                                             |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | 8-1s (8-1a bundan bağımsız sürer)                                                                                                                                                                    |
| 1     | 8-1a, 8-1b, 8-1c, 8-1d, 8-1f, 8-2 (altı)                                                                                                                                                             |
| 2     | 8-1e, 8-11. **8-1e birleşince proje sahibi dener**                                                                                                                                                   |
| 3     | 8-1g, 8-3, 8-4, 8-5, 8-6, 8-10 (altı). Sihirbazın adım listesine (`import/steps.ts`) her biri yalnız kendi satırını ekler. Önceki cevabın saklanması (`fixes`) 8-5 ile 8-10'dan ikinci birleşenindir |
| 4     | 8-7, 8-9, 8-12 (üç)                                                                                                                                                                                  |
| 5     | 8-8, sonra 6-6 ve 8b                                                                                                                                                                                 |

- 8-1b, 8-1f'yi beklemez: `texts` bağlantısını ikinci birleşen PR (8-1f) taşır. `replace_by` için de öyledir: 8-2 birleşene kadar 8-1c ile 8-1f onu uydurma tanımla sınar.
- Göç getiren iki parça aynı dalgadaysa (8-1b, 8-1f) numarayı birleşme sırası verir. 8-2 ile 8-1f aynı dosyaya değmez: uymayan metin şemaya söz eklemez.
- Hızlı kurulum 8-1g, 8-3, 8-4 ve 8-5 ile tamamlanır; 8-1e, bağları hazır olan projede (deneme projesi) işe yarar.
- **Gerçek proje:** karar 0025, K-1 ile K-3'ün ilk gerçek projeden önce bitmesini ister ve bugün yazılmamıştır. Bu kararda değişmez.

**8-2'nin doğrulayıcı kuralları** (iki doğrulayıcıda aynı): `open` elemanı türün kendi bağıdır, girişte eşlenmiştir, döngü yoktur; `stand_in` anahtarı ve değeri bağdır, anahtar numaranın parçasıdır, değer türün başka bir bağıdır (`stand_in_itself`); anahtarın hedefi `open` içindedir, iki hedefin numarası tek parçalı metindir; `replace_by` bilinen rollerdir, boş değildir, `importable` ile birlikte yazılmaz.

## Kabul ölçütleri

- [x] **X1** Uydurma köşe dosyaları (paylaşılan metin, birleşik başlık, 1904 tarihi, saklı formül sonucu, hata hücresi, gizli satır ve sütun, gerçek Excel'in kaydettiği dosya) doğru okunur; `#N/A` boş sayılmaz. Bozuk, CRC'si tutmayan, parolalı, `.xls`, bomba ve DOCTYPE'lı dosya kendi nedeniyle reddedilir, sekme donmaz. (8-1a)
- [ ] **X2** Satır sınırını aşan dosya eşlemeden önce nedeniyle söylenir; boş satır ve başlık sayılmaz; 100.000 ve 200.000 satırın süresi ve belleği ölçülür. (8-1a; okuyucunun reddi ve ölçüm tamam (§8), başlığı bilen kesin sınır ve ekrandaki söz 8-1e'de)
- [ ] **X3** 5.000 satırlık dosya yüklenir; ekrandaki sayılar, `import_run` ve kayıt sayısı tutar. (8-1b, 8-1e)
- [ ] **X4** Aynı parça iki kez, aynı anda iki kez ve farklı gövdeyle gönderilir: veri bir kez yazılır, farklı gövde reddedilir. (8-1b)
- [ ] **X5** Yazma her parçadan sonra kesilir ve sürdürülür: sonuç kesilmemiş yüklemeyle aynıdır, işlem tektir, yarım yükleme her yerde yarım görünür. Ayrıca: kesintide başkasının düzelttiği hücre işaretsiz gelir; kalan satır yoksa yükleme biter; ilk parçası bütünüyle reddedilen yükleme sürer ve denetlenir; iki sekmede sürdürmede hiçbir satır iki kez yazılmaz. (8-1b, 8-1c, 8-1e)
- [ ] **X6** Kişi çıkarılır, tarafı değişir, tanım değişir (yazarken ve geri alırken): sonraki parça yazılmaz, neden söylenir, yazılan bölüm yetkili başkasınca geri alınır; `stop` sonrası "yarım" görünmez. (8-1b)
- [ ] **X7** Aralıksız yazarken istenen geri alma üç denemenin üçünde araya girer; sonraki parça yazılmaz. İki ayrı sınama: başka kişi; aynı kişi, ikinci sekme. (8-1b)
- [ ] **X8** 12.000 ve 70.000 kayıtlık yükleme geri alınır, veri öncekiyle aynıdır. Sürdürülen yüklemede arada yazılan değer kaybolmaz (1, 2, 3, 2 sırası: geri almadan sonra 3 durur). **Yükleyenin kendi sonraki değişikliği** durur ve sayısı önceden söylenir. Yarıda kesilen geri alma aynı kişiyle tek, başka kişiyle ikinci işlemde tamamlanır; o arada liste "geri alındı" demez; `revert` işlemi rota 13'ten geri alınamaz; kaybolan cevap atlananlarıyla yinelenir. (8-1b, 8-1d)
- [ ] **X9** Bir parça ve bir geri alma parçası sürerken üye çıkarılır, başkası hücre yazar (kilit düzeni testte). Projenin sırasını tutma süresi 5 saniyenin altındadır (`bench/import/` ölçer). (8-1b)
- [ ] **X10** Bir kayıtta yetkisi olmayan kişinin geri alması başlamaz; denetimi atlayan istek de o kaydı değiştirmez. (8-1b)
- [ ] **X11** Üç yeni tablo yalıtım testindedir; kalıcı temizlik onları, kapanmış firmayı ve halkayı siler, olağan projede silinemezler. (8-1b; `party` yarısı 8-4)
- [ ] **X12** Taşeron başka firmanın kaydını değiştiremez ve yeni kaynak açamaz; doğrudan gönderilen parça da reddedilir. `import` ile `update` hakkı ayrı iki rolden gelen kişi yazamaz. Kaynağını görünmeyen WPS'e bağlayamaz. (8-1b)
- [ ] **X13** Karşılaştırma rastgele dünyalarda elle yazılmış beklentiyle aynıdır: yeni, aynı, farklı, eski numara, benzer numara. (8-1c)
- [ ] **X14** Görünmeyen kayıt, çöpteki kayıt ve gizli alan, olmayanla aynı cevabı alır (8-1c; 8-4 ve 8-9'un cevaplarında da). Dosya adı yetkisiz kişinin listesinde ve geri alma cevabında yoktur. (8-1b, 8-1c)
- [ ] **X15** Aynı dosya ikinci kez yüklenince hepsi "aynı" çıkar (8-1c), geçmişe satır yazılmaz (8-1e). Uymayan metin, bölünen kaynakçı hücresi ve onaylanmış taşıma içeren dosyada da öyledir (8-1g, 8-4, 8-10).
- [ ] **X16** 5.000 satır arayla yinelenen numara yazmadan önce bulunur; farklı satırların hiçbiri yazılmaz. (8-1e)
- [ ] **X17** Hatalı hücre satırı ve sütunuyla söylenir, öteki satırlar yüklenir. Boş hücre değer silmez. Zorunlu alanı boş satırlar bir kez sorulur. (8-1e)
- [ ] **X18** Karşılaştırmadan sonra başkasının değiştirdiği kaydın **hiçbir hücresi** yazılmaz, "arada değişti" diye listelenir. (8-1b, 8-1e)
- [ ] **X19** Eski numarayla bulunan ve karışabilen satır işaretsiz gelir; onaysız ikinci kaynak açılmaz. (8-1c, 8-1e)
- [ ] **X20** "Son işlemler" toplu işlemleri yetkiye göre gösterir; yüklemeyi oradan geri almak ve sürdürmek çalışır. (8-1d, 8-1e)
- [ ] **X21** Pencere yalnız klavyeyle baştan sona kullanılır; metinler iki dildedir; telefonda düğme yoktur. (8-1e)
- [ ] **X22** Şemanın dört yeni sözü iki doğrulayıcıda aynı sonucu verir, bozma testleri yakalanır; hazır rollerin tabloları elle güncellenir. Eski paketle kurulmuş tanım ve eski firma şablonu iki doğrulayıcıdan geçer. (8-2)
- [x] **X23** NDT sonucu yüklenir, tabloda ve kartta görünür, süzülür, geçmişe yazılır; geri almak `editable_by` rolü olmayana kapalıdır. Hücreden, formdan, adım formundan, toplu yamadan, kuraldan ve `carry` ile yazılamaz. Hiçbir kural çalışmaz. Seçenek kapatma sayımı onu sayar. (8-3)
- [x] **X24** Rapor nosuz ya da tarihsiz sonuç "Raporu eksik"te, ret "Yüklenen retler"de listelenir. (8-3)
- [ ] **X25** Olmayan line, isometric, spool ve kaynakçı tek onayla açılır, geri almayla gider; hakkın yetmediği tür rolüyle söylenir, ötekiler açılır. Birden çok firmada geçen kaynakçı numarası ve benzeyen numara sorulur. (8-4)
- [ ] **X26** Firma yalnız türü seçilerek ve yetkili kişice açılır; geri almada ve hiç yazılmadan bırakılan yüklemede kullanılmayanı kapanır, yeniden yüklemede açılır; §4'te sayılan yerlerden herhangi birinde geçen firma kapanmaz. (8-4)
- [ ] **X27** Birden çok kaynakçılı hücre onayla bölünür; `N/A` ve `A/014` bölünmez, sığmayan metin kalır. Isometric'siz dosya hat numarasıyla açılır; aynı hatta aynı weld no varsa ve iki taraftan birinin gerçek isometric'i yoksa ikinci kaynak **sorulmadan açılmaz**, iki gerçek ve farklı isometric'te sorulmadan ayrı açılır (212), hatla aynı numaralı gerçek isometric'e sorulmadan bağlanmaz. İki yön de sınanır: önce isometric'siz sonra isometric'li dosya; önce isometric'li sonra isometric'siz; sütunun yarısı dolu. Bire bir eşleşenler tek onayla yazılır; iki aday ve bir adayı isteyen iki satır tek tek sorulur. Onaydan sonra kayıt sayısı aynıdır, kimlik, bağlar ve geçmiş durur, eski numarayla arama kaydı bulur, geri alma eski numarayı döndürür, isometric'siz dosya yeniden gelince isometric geri çevrilmez. Aynı kural uydurma tür adlarıyla da geçer. (8-1c karşılaştırma, 8-4)
- [ ] **X28** Tanınan dosyada, bir kez geçen sütunları yer değiştirse de, doğrudan sıradaki adım açılır; yeni sütunda ve yeni yazımda yalnız o sorulur; iki düzen yan yana yaşar. Yinelenen başlıkta hiçbir değer yanlış sütuna yazılmaz (8-5). Bir kez geçen ama adı belirsiz başlık, komşusu ya da üstündeki satırın metni değişince yeniden sorulur; belirsiz olmayan başlıkta araya sütun girmesi soru doğurmaz. Her satırda yinelenen adların **hepsi** sorulur, sonuncular dışında:

  | Eski dosya, yeni dosya                                                                                | Beklenen                                    |
  | ----------------------------------------------------------------------------------------------------- | ------------------------------------------- |
  | A. `RT Request, Report No, Date, Result, UT Request, Report No, Date, Result`; bloklar yer değiştirir | Report No, Date ve Result sorulur (Date de) |
  | B. Bloklar arasında bir kez geçen sütun yok; yer değiştirir, başlık satırı bayt bayt aynıdır          | Üçü de sorulur                              |
  | C. A'nın başına PT bloğu eklenir                                                                      | Sorulur                                     |
  | D. Ayırıcısız; PT eklenir, UT kalkar, başlık satırı aynıdır                                           | Üçü de sorulur                              |
  | E. A'nın aynısı yeniden gelir                                                                         | Sorulmaz                                    |
  | F. İki katlı başlık, grup adları (`RT`, `UT`) bir kez geçer; bloklar yer değiştirir                   | Sorulmaz, değerler doğru yere gider         |

- [ ] **X29** Taşeron başka tarafın eşlemesini göremez, kimliğini bilse de okuyamaz; ortak eşlemede kişiye kapalı alanın yolu ve yazımı yoktur, o kişinin kaydı onları silmez. `suggested` satır onaysız kullanılmaz. (8-5)
- [ ] **X30** "Tabloyu düzenle" ile eklenen sütun ve kaynakçı yeri hedeflerdedir; adı değişen yer yeniden sorulur. (8-5)
- [ ] **X31** Sorunlu satırlar dosyası özgün hücreleri ve nedeni taşır; `=` ile başlayan metin formül olmaz. (8-6)
- [ ] **X32** Line, isometric ve spool listesi yüklenir, ikinci kez yüklenince hepsi "aynı" çıkar, geri alınca tablo ilk haline döner (8-7a, yapıldı); welder, WPS ve PQR listesi de (8-7c, yapıldı); WPS listesinde sahip bir kez seçilir, ana yükleniciye çevrilen satırlar sayılıp onay ister; aynı numaralı iki WPS'te kişi seçer; numarası başka firmada kayıtlı satır ayrı grupta ve işaretsizdir; yüklenen en büyük numaradan sonra yeni kayıt numara alır (8-7e, yapıldı). (8-7a ile 8-7f)
- [ ] **X33** 30.000 satır, yalnız kod listeleri ve firmaları olan projeye tek dosyayla, proje yöneticisi ve kaynak mühendisi rolüyle yüklenir; sayılar tutar. 100.000 satır ve 100 sütun ölçülür; başkaları bu sırada yazar. (8-8)
- [ ] **X34** Taşeronun NDT değeri onaysız kayda girmez, dolu alana öneri olmaz. VT'de boş hücre doğrudan yazılır, dolu sonucun değişmesi **dosyayla da tabloda elle de** onay bekler. Onay ve ret çalışır; kapsam dışı ya da yalnız bağdan gören onaylayamaz; arada değişen değerin üstüne yazılmaz; başka taşeron öneriyi görmez; tablo yalıtım ve kalıcı temizlik testindedir. (8-9)
- [ ] **X35** Sözleşmenin tipleri iki yanda aynıdır (tip testi); gövde sınırları yeni yollarda sınanır; `rolePathOf` bugünkü bütün yollarda bugünkü cevabı verir; metnin saf işlevleri hangi alanın metin tutabildiğini uydurma türlerle söyler. (8-1s)
- [ ] **X36** Kullanılabilir `imports` girişi olmayan türde düğme yoktur; `mode: "update"` girişinde `create` satırı sunucuda da reddedilir; iki girişli görünümde §1'in seçimi yapılır. (8-1b, 8-1e)
- [ ] **X37** Silinmiş kaydın satırı ayrı grupta ve işaretsiz gelir; yüklemenin geri alınmasıyla silinen kayıt "yeni"dir; çöpü görmeyene fark sezdirilmez. (8-1c, 8-1e)
- [ ] **X38** Tanımsız WPS'li ve tarihinde "K-014" yazan satır yazılır, metin okunur; tanınmayan weld type'lı yeni kaynak açılır ve öteki hücreleri elle yazılabilir; geçerli değer metinle ezilmez; yerde değer ile metin hiçbir yazmadan sonra birlikte durmaz (rastgele işlem dizileriyle); metin yazılan yere ön değer konmaz. (8-1f)
- [ ] **X39** Metin orana, sayıma, sıralamaya, kurala, `carry`ye girmez; "boş" ve `has_text` süzgeçleri bulur; yer ve sütun kaldırma sayımı onu sayar; yalnız metin yazılmış yer "yazılmış" sayılır (`placesWritten`). Yalnız yükleme yolu yazar. (8-1f)
- [ ] **X40** Metnin yazılması, elle düzeltilmesi ve ikisinin geri alınması geçmişte görünür ve veriyi öncekine döndürür; araya değer girmişse metin, araya metin girmişse değer geri gelmez; metin tutamayan alana dönmez. Alanı görmeyen kişi metni, sayısını ve geçmişini görmez. (8-1f)
- [ ] **X41** Görünmeyen WPS ile olmayan WPS taşerona bayt bayt aynı cevabı verir; WPS sonradan açılınca hiçbir hücre kendiliğinden değişmez. (8-1c, 8-1f)
- [ ] **X42** Kırmızı ve sarı hücre renksiz ekranda ve ekran okuyucuda ayırt edilir; iki listenin sayısı veri tabanıyla tutar, satırı tabloyu süzer. İsometric, spool ve firması açılmayan satır yazılmaz ve söylenir. (8-1g)
- [x] **X43** Kayan blok, yer değiştirmiş iki sütun ve tek taşıma tek öneride toplanır. Onaysız değer taşınmaz, dolu hedef ezilmez, iki yere uyan tarihte yer sorulur, numara sütunları ve firma hiç önerilmez. Bütün satırları kötü olan sütunda eşleme sorulur. Önceki cevap yazar, seçili gelmez. (8-10)
- [x] **X44** Elle yazılmış bir `suggested` öneri aynı ekrandan, aynı denetimden geçer; kurala uymayanı gösterilmez. (8-10)
- [ ] **X45** Fit-up'tan önceki weld date, gelecekteki tarih ve 600 inch çap yazılır, işaretlenir, listelenir; düzelince işaret kalkar. "Doğru, işareti kaldır" işareti kaldırır, değer değişince işaret döner. Bellekteki ve SQL'deki cevap rastgele kayıtlarda aynıdır; koşulun bir alanını görmeyene işaret çizilmez. (8-11)
- [ ] **X46** Toplu bağlama yalnız onaylanan metni, firmayı ve kişinin yazabildiği kayıtları bağlar; aynı numaralı iki WPS'te kişi seçer; geri alınca metin döner. (8-12)
- [ ] **X47** `replace_by` alanında dolu değeri o rollerde olmayan kişi hiçbir yoldan (hücre, form, toplu yama, yükleme parçası, doğrudan istek) değiştiremez ve boşaltamaz; boş ya da kırmızı yeri yazar; kendi yazdığını hemen geri alabilir. Sözü taşımayan tanımda davranış bugünküdür. (8-1f; karşılaştırma yarısı 8-1c)

**Bozma testleri.** Her biri bir testi düşürmelidir: parça satırını ayrı işlemde yazmak; `resumeOperation`ı atlamak; geri almada parçaları düz sırayla almak; yineleneni parça içinde aramak; `version` göndermemek; hata hücresini boş saymak; `importable` alanı hücreye açmak; eşlemede tarafı sormamak; geri almada `seq` aralığını yok saymak; parçada `created_by` sormamak; "geri alındı"yı `revert` varlığından okumak; yükleyenin kendi değişikliğini "sonradan" saymamak; yinelenen başlığın uzaklığını ya da ortak başlık arasını sormamak; `stand_in` adayını yalnız isometric'siz dosyada aramak; dolu değerin kapısını kaldırmak; metni silmeden değer yazmak; metnin geçmişinde yetki sormamak; öneride hedefin doluluğunu sormamak.

**Süreler** (0009; 100.000 kayıtlı proje), hepsi ilerlemeyle: 5.000 satırda okuma 2 sn, karşılaştırma 10 sn, yazma 15 sn; pencerenin tepkisi 0,2 sn. 100.000 satır için hedef yoktur, ölçüm proje sahibine yazılır; 10 dakikayı aşarsa geçmiş satırının biçimi (0019, "Vazgeçilen seçenekler") ona sorulur.

**Yazma hattının ölçümü** (31 Aralık 2026; 70.000 kayıt, 400'lük parça, `bench/import/run.ts`):

| İş                     | Ortanca | En kötü  | Toplam |
| ---------------------- | ------- | -------- | ------ |
| Parça yazma            | 634 ms  | 1.000 ms | 119 sn |
| Parça geri alma        | 126 ms  | 833 ms   | 33 sn  |
| Hak denetimi (3 parça) | 146 ms  | 695 ms   |        |

## Deneme senaryosu (8-1e, proje sahibine)

1. Deneme projesinde weld log'u açın, "Excel yükle"ye basın, uydurma örnek dosyayı seçin.
2. Sütunları eşleyin, "Karşılaştır"a basın: kaç yeni, farklı, aynı ve sorunlu satır olduğunu okuyun. Programda olmayan WPS bu halde yalnız listelenir; kırmızı hücre sonraki parçadadır.
3. Farklı bir hücrenin işaretini kaldırın, "Yaz"a basın. O hücre eski haliyle durur.
4. Aynı dosyayı yeniden yükleyin: işaretini kaldırdığınız dışında hepsi "aynı" çıkar.
5. Büyük dosyayı yüklerken sekmeyi kapatın. İki dakika sonra "Son işlemler"de "Yarım kaldı" yazar; sürdürün, sonra geri alın.

## Vazgeçilen seçenekler

- **Dosyayı sunucuda okumak ve saklamak:** dosya deposu ve iş kuyruğu yoktur; ikisi de ilk halden önce yazılırdı. `docs/03` ve `docs/04` içindeki dosya saklama bu yüzden kullanılmaz.
- **Tek veri tabanı işlemi:** projenin sırasını dakikalarca tutardı.
- **Kalınan satırı saklamak:** arada değişen kayıtlar görülmezdi; yeniden karşılaştırma hep doğrudur.
- **NDT sonucunu ayrı alana yazmak:** iki sütun çifti doğar, rapor gelince biri kaldırılmak zorunda kalırdı. **Dosyadan rapor kaydı üretmek:** raporsuz "ACC" için uydurma rapor gerekirdi.
- **Uymayan metni ayrı tabloda ya da `record_link` içinde tutmak:** §4a. **Yanlış sütunu kendiliğinden düzeltmek:** yanlış tahmin sessizce yanlış kayda yazardı. **Şüpheyi saklamak:** kural değişince eskirdi (§4c).
- **Eşlemeyi tanımda tutmak:** §6. **`read-excel-file`, `write-excel-file`:** §8.
- **Kurulu projenin paketini yükseltmek:** ayrı ve büyük iştir (bekleme listesi).

## Bilinen sınırlar

- Yükleme sekme açıkken sürer. Aynı pencerede sürdürmede ("Durdur", kesinti, "Geri dön") işaretler korunur, sütunun ve grubun toplu işareti sonradan cevaplanan ya da çözülen hücre için de geçerlidir; cevabı bu arada değişen hücre işaretsiz gelir. Pencere kapanıp dosya "Son işlemler"den yeniden seçilince işaretler bilinmez: karşılaştırma bunu açıkça yazar, farklı olanlar işaretsiz, yeni satırlar işaretli gelir. Sütunların yeri ya da bir okuma sorusunun cevabı değiştirilirse işaretler baştan başlar.
- Yüklenen yanlış NDT değeri hücrede düzeltilemez: doğru dosya yüklenir. Boşaltmak için yükleme geri alınır.
- Proje yöneticisi NDT oranı sütununu yazamaz (`editable_by`); oranlı dosyayı kaynak mühendisi yükler ya da oranı NDT kuralı yazar.
- Uymayan metin genel aramada bulunmaz. Yüklenen NDT alanındaki metin de elle düzeltilemez, doğru dosya yüklenir.
- Yer tutan isometric'in yerine gerçeği gelince boş kalan isometric kaydı kendiliğinden silinmez (§4).
- Yüklemeden sonra "Uygula" (duran kayıtlara kural) çalıştıysa onun yazdığı kayıtlar "sonradan değişti" sayılır; önce o işlem geri alınır (bekleme listesi).
- Kişiye görünmeyen bir firmanın aynı numaralı kaydı karşılaştırmada "yeni" görünür, yazarken reddedilir.
- `W04R1` ayrı kaynak girer (0027, cevap 4). Tamire bağlama karar 0022 §11 ile gelir.

## Öteki belgeler

Bu kararla: karar 0005 §8, 0025 §5 notu, `docs/01`, `docs/05`, `docs/acik-kararlar.md`, `docs/sozluk.md`, `docs/bekleme-listesi.md`, özet, `CLAUDE.md`. Parçalarla: `docs/03` (8-2, 8-5), `docs/04` ve karar 0019 §4, §5, §6 (8-1b, 8-1f), 0018 §4 (8-1b), 0014 ile 0020'nin rol tabloları (8-2), `.claude/rules/excel-yukleme.md` ve öteki alan kuralları.
