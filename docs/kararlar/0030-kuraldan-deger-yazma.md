# 0030: Kural tablosundan değer yazma (NK-4)

Durum: **yazıldı** (25 Aralık 2026; "4a'nın notları", "4b'nin notları", "4c'nin notları"). Proje sahibinin cevapları sondadır.

## Bağlam

Karar 0023, kaynağın NDT oranının kural tablosundan gelmesini istedi (§2, §4, "NK-4 ne yapar", ölçüt N6 ile N9). Tablo ve ekleme penceresi (NK-1, NK-2) çalışıyor; kuralı çalıştıran kod yok. Bu karar o kodun nerede duracağını ve nasıl davranacağını söyler. 0023'te verilmiş kararlar yeniden açılmaz.

**Kodda bulunan ve tasarımı belirleyenler**

1. Yazıcı üç parçadır (`prepareRows`, `openOperation`, `writeRows`). `SettledWrite.filled` motorun yazdığı yerleri taşır ve `history.ts` onlardan `by_engine` satırı üretir: yeni bir geçmiş biçimi gerekmez.
2. Geri alma, yetki sormadan hazırlanmış satırları aynı yazıcıya verir (`preparedToUndo`). Toplu uygulama aynı kapıdan girebilir.
3. Geri alma motorun yazdığını kişiye sormaz, birlikte döndürür (`undo/rights.ts`, `plan-fields.ts`).
4. `operation.kind` içinde `rule_apply` baştan vardır (göç 0003); işlem listesi onu tanır.
5. Hücreye yazınca cevap, tablonun **bütün** sütunlarını taşır (`columns`). Motorun aynı istekte yazdığı oran ekrana kendiliğinden gelir.
6. Kural tablosu hücreden yazılabilir (`ndt_rules_grid`, `edit: "inline"`; 6-3c). Yani kuralı **değiştirmek** bugün de mümkündür; satır menüsü ve silme NK-3a-2 ile, pencereyle değiştirme NK-3c ile geldi.
7. `ndt_requirement` kuralı 1.4.0, 1.5.0 ve 1.5.1'de aynıdır. 1.3.0 ve öncesinde ne `match` ne `row` vardır, kaynakta da başka alanlar durur.

## Karar

### 1. Ne çalışır: "doldurma"

Motor, tanımdaki bir kuralı ancak şunların **hepsi** varsa çalıştırır; çalışan kurala kodda `fill` denir:

- `lookup` ve yalnız `set` işlemleri; her `set` bir `lookup.` değeri yazar ve `row` taşır. `row` yoksa değeri kimin yazdığı bilinemezdi.
- Numara, `row` içindeki ilk alandır; kaynağı kural tablosunda hiç boş kalamaz (sayaç ya da zorunlu alan). Doldurmanın `row` alanlarını istekte kimse yazamaz: `editable_by` ne derse desin `field_read_only` ile reddedilir.
- `on` yalnız `create`, `update` ve `update:<alan>`; `when` yoktur.
- Ölçütler kaydın ve satırın **kendi** düz alanlarıdır (seçim, sayı, tarih, metin); bağ izlenmez, bağlı kaydın alanı okunmaz. Hedefler ve `row` alanları düz alan ya da listeye bağlı grubun alanıdır.
- Hedef; anahtarda, firma alanında, bağda, hesaplanan ya da zorunlu alanda değildir. Bu yüzden doldurma numarayı, kaydın kimin olduğunu ve zorunluluğu hiç değiştirmez.
- Hedefi başka bir doldurma yazmaz ya da ölçüt olarak okumaz; kural tablosu kaydın kendi türü değildir. Zincir yoktur, tek geçiş yeter.

Uymayan kural çalışmaz (tanım sonradan değişip uymaz olursa da durur): tür yazılabilir kalır, neden günlüğe bir kez yazılır, tablosunun üstünde bugünkü "henüz uygulanmıyor" sözü durur. Hazır paketteki ceza ve ilk üretim kuralları da böyledir (Faz 2).

`compileRecords` bunları sürüm başına bir kez çıkarır (`models.fills`: kayıt türü → doldurmalar). Motorda NDT ya da kaynak sözü geçmez.

### 2. Hesap: saf işlev

`libs/engine/src/records/model/fills.ts`, veri tabanı bilmez. Bir **eş**, bir hedefin değeri ile onun `row` alanlarıdır (bugün: oran ile kural numarası; aşağıda "numara"); hep birlikte ele alınır. İşlev eşi, sahibini, ölçütleri ve kural satırlarını alır, yeni eşi verir.

- **Uyan satırlar** docs/03 "Hangi satır sayılır" ile: boş ölçüt hepsine uyar; dolu ölçüte boş değer uymaz; aralığın iki ucu dahildir.
- **Kazanan** her hedef için ayrıdır: yüksek değer, eşitlikte anahtar sırasında ilk gelen (rakam dizileri sayı olarak). Boş değer aday değildir, 0 adaydır.
- **Eşin sahibi** şu dörtten biridir:

| Sahip | Nasıl anlaşılır | Kazanan varsa | Kazanan yoksa |
| --- | --- | --- | --- |
| Kural | Numara dolu | Yazılır | Değer alanın varsayılanına (VT: %100), varsayılanı yoksa boşa döner; numara boşalır |
| Kimse | Değer de numara da boş | Yazılır | Dokunulmaz |
| Varsayılan | Numara boş, değer alanın varsayılanına eşit **ve** onu motor yazmış (§4) | Yazılır | Dokunulmaz |
| Kişi | Öteki bütün haller | Dokunulmaz | Dokunulmaz |

- **Kişinin bu istekte değiştirdiği değere** doldurma dokunmaz, yalnız numarayı boşaltır. Yeni kayıtta kişinin yazdığı değer, varsayılana eşit olsa da kişinindir; açılışta bilerek boş gönderdiği değer de o istekte boş kalır.
- **Ekranın kendiliğinden gösterdiği değer kişinin değildir ve gönderilmez.** Tablonun altındaki yeni satır varsayılanı gösterir (VT 100); kişi hücreye yazmadıkça istekte yoktur, sunucu yazar ve kural üstüne yazabilir. Kuralın yazdığı alan önceki satırdan ve tablonun süzgecinden de gelmez ("4a'nın notları", "Yeni satır").
- **Aynı değeri yazmak oranı kişinin yapmaz.** Kuralın 10 yazdığı hücreye 10 yazmak "değişmedi"dir: numara kalır, sonraki kural onu değiştirir.
- Kişi oranı **silerse** ikisi de boş kalır. Boş hedef kimsenindir: uyan bir kural varsa sonraki ölçüt değişikliği ya da "Uygula" onu doldurur; kural yoksa boş kalır, varsayılan geri gelmez. "İstenmiyor" demek için 0 yazılır.
- **Kullanımda olmayan öğenin** (`active: false`) eşine doldurma dokunmaz: ne yazar ne boşaltır. Kişi eski değerini değiştirirse numara yine boşalır.

### 3. Yazıcının neresinde

`prepareRows` içinde, kilitler alındıktan, satırlar denetlenip numaralar verildikten **sonra**, sonuç kurulmadan önce tek adım: `withFills(tx, writer, keyed)`.

- **Denetimden sonra**, çünkü yalnız gerçekten yazılacak kayıtlar için çalışır; reddedilen satır kural okutmaz. Yazdığı değer yeniden denetlenmez: kaynağı aynı cinsten, sınırlanmış bir alandır (doğrulayıcı); yine de `checkValue` ile bir kez geçirilir, uymayan değer yazılmaz ve günlüğe düşer.
- **Ne zaman çalışır:** kayıt açılınca; ya da `on` içindeki bir alan gerçekten değişince. Yalnız numarayı boşaltmak için kural okunmaz. Hiçbir şey değiştirmeyen istek "değişmedi" kalır.
- **Yetki sorulmaz:** kişi değil motor yazar. `editable_by: []` olan numara alanı kişiye kapalı kalır.
- Yeni `SettledWrite` aynı `filled` listesine eklenerek kurulur. İşlem bir tanedir, sürüm bir artar, `by_engine` kendiliğinden doğrudur.
- Tekli, toplu ve ileride içe aktarma aynı yoldan geçer. **Çöpten geri getirme doldurmaz:** `create` ya da `update` değildir. Geri alma bu adımdan geçmez, §6'ya uyar.

**Kuralların okunması.** Aynı işlemde, doldurma gerekiyorsa tür başına tek deyim: kural tablosunun silinmemiş bütün satırları (`write/chain.ts` gibi kişinin süzgeci olmadan).

- **Kişinin göremediği kural sonucu etkiler.** Oran, onu kimin yazdığına bağlı olamaz: taşeron kural tablosunu görmez ama kaynağın çapını değiştirir. Okunan satırlar kişiye giden hiçbir cevaba girmez; işlevi yalnız doldurma ve geri alma çağırır (test çağıranları sayar).
- Kişi kendi kaydını olağan okumayla alır: oran ya da numara ona kapalıysa cevapta yoktur.

**Kural o sırada değişirse: kilit yok.** Kaynağı yazan A, kuralı yazan B olsun. A eski kuralları okuduysa sonuç "önce A, sonra B" sırasıyla aynıdır ve kural değişince duran kaynakların kendiliğinden değişmemesi zaten karardır. Geride kalan kaynağı §5'in sayısı gösterir. Kilit konsaydı her kural yazması projedeki bütün kaynak yazmalarını beklerdi.

**Eşzamanlı yazma ve tekrar.** Kaynak satırı kilitlidir, iki yazan sırayla hesaplar. Bekleyen istek baştan başlar (`RestartScope`): doldurma yalnız `tx` üzerinde çalıştığı ve hiçbir şey saklamadığı için kurala uyar. Aynı `requestId` ilk cevabı alır, yeniden hesap yapılmaz. 503 davranışı değişmez.

### 4. "Varsayılanı mı, kişi mi yazdı"

Yalnız **kazananı olan**, değeri varsayılana eşit ve numarası boş eşler için sorulur (bugün yalnız VT); ötekilerde cevap sonucu değiştirmez. Kuralı olmayan projede yazarken ve sayarken geçmiş okunmaz; geri almada sahip, kazanan aranmadan sorulur (§6).

1. O kayıtların o yoldaki bütün geçmiş satırları tek deyimde okunur (`record_id = any(...)`, `(record_id, seq)` dizini), işlemleri ikinci bir deyimde. Gerisi bellekte yürünür.
2. Son satıra bakılır. Bir **geri alma** işlemine aitse ve yazdığı değer, geri alınan işlemin o yerdeki ilk eski değerine eşitse değer aynen dönmüştür: aynı soru o işlemin ilk satırından öncesi için yinelenir. Yoksa "VT'yi 50 yap, geri al" dizisinden sonra varsayılan 100 kişinin sayılır ve hiçbir kural ona dokunamazdı.
3. Bir geri alma işlemine ait ama değer farklıysa (ya da geri alınan işlemin o yerde satırı yoksa) onu geri almada motor hesaplamıştır (§6): varsayılandır, `by_engine` ne derse desin.
4. Olağan bir işleme aitse `by_engine` söyler: `true` varsayılan, `false` kişi.
5. Hiç satır yoksa ya da zincir kopuksa kişinin sayılır: belirsizlikte üstüne yazılmaz.

İşlev "şu `seq` değerinden önce" diye de sorulabilir; §6 geri alınan işlemden önceki sahibi böyle öğrenir.

### 5. Duran kayıtlar: sayı ve "Uygula"

**Kural ekranında** (yalnız uygulayabilene), tablonun üstünde bir şerit:

> Bu kurallara göre **340 kayıt** değişecek (Weld). Elle yazılmış 12 kayda dokunulmaz. **[Uygula]**

- Sonra: "340 kayıt değişti. **[Geri al]**". Fark yoksa şerit yoktur.
- 0023'ün sorusu ("340 kaynağın NDT oranı değişecek. Uygulansın mı?") böyle sorulur. Kaynak ve NDT sözü motorda ve web'de olamayacağı için tür adı tanımdan gelir.
- **Şerit kural başına değil tablo başınadır:** ekleme, hücrede değiştirme, silme, Excel, geri alma ve §3'teki yarış aynı sayıda toplanır. Beş kural yazan kişiye beş kez değil bir kez sorulur.
- Sayfa açılınca ve kural kaydedilince sorulur; tabloyu bekletmez, hesaplanırken "Sayılıyor" yazar.

**Rotalar** (`apps/api/src/records/`, tür `records`; `:table` kural tablosunun türü):

| Rota | Cevap |
| --- | --- |
| `GET .../fills/:table` | `{ types: [{ type, changes, kept }], seen }` ya da `{ tooMany: true, seen }` |
| `POST .../fills/:table/apply`, `{ requestId, person, seen }` | `{ operationId, types: [{ type, changed }] }`; kurallar değişmişse 409 `rules_changed` (yeni sayıyı ekran birinci rotadan sorar); sınır aşılırsa 409 `too_many_records` |

- **Yalnız `bulk: true` taşıyan doldurmalar** sayılır ve uygulanır (docs/03). Tablonun öyle bir doldurması yoksa şerit de yoktur.
- **Bir tabloyu birden çok kayıt türü kullanabilir.** Cevap türleri ayrı sayar, şerit her birini yazar ("Weld 340, ..."); 10.000 sınırı toplama uygulanır, uygulama hepsi için tek işlemdir.
- `seen`, kural satırlarının (kimlik, sürüm) ve tanım sürümünün özetidir: kişi gördüğü kuralları onaylar. Arada bir kaynağın değişmesi yeniden sordurmaz; cevap gerçekten değişen sayıyı söyler.
- `kept`: en az bir hedefinde kazananı olan, kazananın değeri duran değerden farklı olan ve o değeri kişinin yazdığı kayıt. Kuralın hiçbir şey vermediği hedef sayılmaz.
- **Sayma** kayıtların yalnız gereken alanlarını numara (`key`) sırasıyla 5.000'lik sayfalarda okur; aynı ölçütler bir kez hesaplanır, arada ötekilere yol verilir (`breath.ts`). 10.000'i geçince durur. Aynı anda bir sayma yürür; kural sayfası her açıldığında yinelenir.
- **Uygulama tek işlemdir** (`rule_apply`): kuralları okur, `seen` ile karşılaştırır, farklı kayıtları bulur, kilitler, kilit altında yeniden okuyup yeniden hesaplar, artık farkı olmayanı bırakır, `openOperation` ve `writeRows` ile yazar. Toplu yazanların ortak yerini ister (`BATCH_SLOTS`). İkinci bir yazıcı yoktur.
- **503 hiçbir şey yazmamıştır.** Kilitlenecek satırlardan biri o an doluysa istek taramayla birlikte baştan başlar ve bekleme sınırını (5 sn) aşabilir. Şerit aynı `requestId` ile kendiliğinden yeniden dener (`patience.ts` gibi), sonra "Şu an başkaları bu kayıtlara yazıyor, yeniden deneyin" der.
- **İlerlemiş iş ayrılmaz:** kaynatılmış ya da muayenesi yapılmış kaydın değeri de değişir (cevap 3). Motor bir kaydın ne kadar ilerlediğini bilmez.
- **Sınır 10.000 kayıttır** (geri almanınki). Aşan uygulama reddedilir: "10.000'den çok kayıt değişecek; bu kadarı bir seferde uygulanamıyor." İş 8'in parçalı yolu gelince kalkar.
- **`insertChanges` parçalanır:** uygulama kayıt başına 10 ile 18 geçmiş satırı yazar. 180.000 satırlık tek deyim 5 saniyelik sınırı aşabilir; deyim başına en çok 20.000 satır yazılır, sıra korunur. Geri alma da aynı yazıcıyı kullandığı için yararlanır.

**Uygulama hakkı (N9).** Hepsi birden:

- kural tablosunda `create` ya da `update`; tabloyu **bütün projede** ve doldurmanın okuduğu **bütün alanlarıyla** okuyabilmek (göremediği kuralı uygulayamaz);
- tablonun doldurduğu kayıt türlerinin **hepsinde** `update`, bütün projeyi kapsaması; ölçütlerin, hedeflerin ve numaranın kendisine açık olması. Türlerden yalnız birine hakkı olan kişiye ötekinin adedi de söylenmez, şerit hiç çıkmaz;
- projenin arşivde olmaması.

Hazır rollerde proje yöneticisi ve kalite mühendisidir. Başkasına görünümün cevabında `fills` hiç gelmez, iki rota 403 verir; sayı, kimlik ve "tooMany" söylenmez.

### 6. Geri alma

Geri alma, kaydın o doldurmasını **ya işlemden önceki haline aynen döndürür ya da bugünkü kuralla yeniden hesaplar**; eski oranı yeni ölçütün yanına koymaz. Kural yalnız işlemin **değiştirdiği** kayıtlar içindir. Açılışı geri alınan kayıt bütün olarak çöpe gider, silinmesi ya da açılışı geri alınıp yinelenen kayıt çöpe gittiği haliyle döner: ikisinde de motor çalışmaz.

Her eş için, öteki alanların planı çıktıktan sonra şunlar sorulur:

- **Ölçüt dönüyor:** geri alma, doldurmanın ölçütlerinden en az birinin bugünkü değerini değiştiriyor.
- **Eş sağlam:** değer de numara da işlemin bıraktığı gibi; eski değer ve eski numara bugünkü tanıma uyuyor, biri uymuyorsa kod `invalid`. İşlemin yazmadığı yarı için "bıraktığı", o günkü değerdir: arada değişmişse eş sağlam değildir. Bugünkü eş kişininse ayrıca §4'ün yürüyüşü bugünkü değerden bu işlemin satırına (işlem değeri yazmadıysa işlemden önceki bir satıra) varmalıdır; varmıyorsa değeri sonradan biri yazmıştır ve sayı aynı olsa da eş sağlam değildir. 0019'un "değere bakılır" kuralından yalnız burada ayrılınır.
- **Önceki eş:** işlem eşe yazdıysa işlemden önceki eş ve o günkü sahibi; yazmadıysa bugünkü eş ve bugünkü sahibi.
- **Ölçütler yerinde:** geri almadan sonra doldurmanın **bütün** ölçütleri işlemden önceki değerindedir.

| Geri almada ne oluyor | Eş sağlam | Eş sağlam değil |
| --- | --- | --- |
| Ölçüt dönüyor | **Önceki eşe dönülür** | Bugünkü eş kişininse kalır; değilse bugünkü eşten yeniden hesaplanır |
| Ölçüt dönmüyor, değeri bu işlemde kişi yazmış | **Önceki eşe dönülür** | Kalır |
| Ölçüt dönmüyor, eşi yalnız motor yazmış ve işlem o doldurmanın hiçbir ölçütünü değiştirmemiş (toplu uygulama) | Ölçütler yerindeyse önceki eş döner, değilse kalır | Kalır |
| Öteki haller | Kalır | Kalır |

- **"Kişi yazmış":** işlemin değer satırında `by_engine` `false`'tur; geri alma işleminde de böyle okunur.
- **"Önceki eşe dönülür":** ölçütler yerindeyse ya da önceki eş kişininse önceki eş aynen yazılır. Değilse önceki eşten yeniden hesaplanır.
- **"Yeniden hesaplanır":** §2'nin işlevi; verilen eş ve onun sahibi, geri almadan **sonraki** ölçütler, bugünkü kurallar. Sonuç bugünküyle aynıysa yazılmaz. Öğe kullanımda değilse hesap yapılmaz: aynen dönülemeyen eş bugünkü haliyle kalır ve söylenir.
- **Kural değişmiş ama ölçütler yerindeyse** eski oran aynen döner: kişi gördüğü hali geri alır. Bugünkü kurala uymuyorsa §5'in şeridi sayar.
- **Eş ayrılmaz:** ikisi birlikte döner, birlikte kalır. İşlemin değiştirdiği eş eski haline dönmediyse tek yer olarak `changed` (eskisi uymuyorsa `invalid`) diye söylenir. Söylenen yer, işlemin değiştirdiği yarının yoludur: değer değiştiyse değer, yalnız numara değiştiyse numara. Kişiye kapalı hedef de aynı hesaptan geçer ama hiç söylenmez (`told`, bugünkü gibi).
- **`by_engine`** bugünkü gibi geri alınan satırdan taşınır, yeniden hesapta da: kişinin yazdığı değerin yerine hesaplanan değer `false` kalır. Böylece geri almayı geri almak, o değeri yazma hakkını yine ister. İşlemin yazmadığı yere yeniden hesap `true` yazar.

| Örnek (kural: 2 inç ve üstü, RT 10, NDT-001) | Geri alınca |
| --- | --- |
| Kural kaynaktan sonra eklenmiş, RT boş. Ali çapı 2'den 4'e yazar, RT 10 olur; kimse dokunmaz | Çap 2, RT ve numara boş; şerit bu kaydı sayar |
| Ali'den sonra Veli çapı 5 yapar | Çap 5, RT 10, NDT-001 kalır; ikisi atlandı diye söylenir, işlem yazılmaz |
| Mühendis RT'yi 10'dan 50 yapar, başkası çapı 1 yapar | Çap 1, RT ve numara boş |
| Mühendis RT'yi 10'dan 50 yapar, başkası 60 yapar | 60 kalır, numara boş |
| Ali çapı 4'ten 5'e yazar (10 kalır); "5 ve üstü: 20" kuralı eklenip uygulanır | Çap 4, RT 10, NDT-001 |

**Nerede:**

| Dosya (`libs/engine/src/records/`) | Ne yapar |
| --- | --- |
| `model/fills.ts` | §2'nin hesabı; yazma, sayma ve geri alma aynı işlevi çağırır |
| `undo/plan-fills.ts` (yeni) | Yukarıdaki tablo; saf işlev. `planFields` onu, alanları seçtikten sonra ve "zorunlu alan boş kalıyor mu" döngüsünün **içinde** çağırır: bir alan vazgeçilip kalırsa eşler yeniden sorulur. Doldurmanın değer ve numara yerleri `planFields` içinde artık tek tek sorulmaz |
| `write/fill-facts.ts`, `readLeft` (yeni) | İşlemden sonra başka işlemlerin ölçütlere, değere ve numaraya yazdıkları, tek deyim. Bir yerin işlem günkü değeri, sonraki ilk satırın eski değeridir; satır yoksa bugünküdür |
| `undo/read-fills.ts` (yeni) | Yalnız işlem bir doldurmanın yerine dokunmuşsa, `lockAndRead` sonrasında `readLeft`, kural satırları ve gerekiyorsa §4 okunur; `PlanAsked` ile `planRecords`'a gider |

**Uygulamayı geri alma hakkı.** Toplu uygulamada bütün satırlar `by_engine` olduğu için bugünkü `mayUndo` hiçbir alanı sormazdı: yalnız `update` hakkı olan taşeron, uygulama yalnız kendi kaynaklarına denk gelmişse onu geri alabilirdi. Kaydı değişmiş ama kişinin yazdığı satırı olmayan kayıtta, değişen hedeflerin kural tabloları için §5'in uygulama hakkı aranır; bu, uygulamanın geri alınmasını geri almayı da kapsar. `closedToUndo` aynı soruyu `rule_apply` için sorar (`canRevert`).

**Kuralı tanımdan kalkmışsa** o yeri uygulama hakkıyla soracak kural yoktur. Onu, değişen alanı **bütün projede elle yazabilen** geri alır: kayıt türünde bütün projeyi kapsayan `update`, alanı her kayıtta görmek ve yazabilmek. Hiçbir rolün yazmadığı kural numarasını görmek yeter. Gerekçe: geri almak burada değeri elle yazmakla aynı şeydir, kimseye yeni bir güç vermez. Hazır rollerde kalite mühendisi ile kaynak mühendisidir; proje yöneticisi oranı yazmadığı için geri alamaz. Böyle biri yoksa kimse geri alamaz ve düğme kimseye görünmez. Vazgeçilen: "kimse geri alamaz" (yanlış uygulamayı düzeltmek kayıt kayıt elle yazmak olurdu); kural tablosunu yazabilene bırakmak (tablo da kalkmış olabilir, tabloyu yazmak oranı yazmak değildir).

### 7. "Henüz çalışmıyor" bilgisi

`RUNS` içine `fills: true` eklenir, `rules` kapalı kalır. Tablonun uyarısı ancak **o projedeki** kural §1'e uyuyorsa kalkar: 1.3.0 ile kurulu projede uyarı doğru olarak durur. Damga ve `ANSWER_FORM` değişir.

NK-4a ile NK-4c arasında uyarı şudur: "Bu kurallar yeni açılan ve bilgisi değişen kayıtlara kendiliğinden uygulanır. Daha önce girilmiş kayıtlara henüz uygulanmaz. Kuralı değiştirmek, daha önce dolmuş değerleri de henüz değiştirmez." NK-4c'de, kuralları duran kayıtlara uygulayabilen kişide kalkar; onun yerine şerit konuşur.

### 8. Ekranın yazma kuyruğu

Kişi çapı yazıp cevap gelmeden aynı satırın oranına 20 yazarsa, cevap oranı 10 gösterir ve bugünkü kuyruk "bu arada değişti" diye sorar. Değiştiren başkası değil kişinin kendi yazmasıdır. Yazılan sürüm bir öncekinin tam bir sonrasıysa (araya kimse girmemişse) ve bekleyen hücre o yazmadan önce tabanına uyuyorduysa, yeni taban cevaptaki değerdir; kişinin 20'si gider ve kişinin yazdığı sayılır. Araya başkası girmişse soru aynen kalır.

### 9. Kurulu projeler ve paket

**Paket sürümü artmaz.** Gereken her şey 1.4.0'dan beri tanımdadır. 1.4.0 ve sonrasıyla kurulu proje (deneme projesi dahil, o sürümdeyse) sunucu yenilenince çalışır; `NDT rules` sayfasında "Kural ekle" düğmesi varsa proje bu sürümlerdendir. 1.3.0 ve öncesinde hiçbir şey değişmez, denemek için yeni proje gerekir. Var olan kaynaklar yalnız "Uygula" ile ya da ölçütü değişince dolar.

## Hız

Tasarımdan önce ölçüldü; yazılan kodun süreleri "4b'nin notları"ndadır (25 Aralık 2026; geçici veri tabanı, 100.000 kaynak, 108 alan, 200 kural, 3,9 milyon geçmiş satırı; eşleşme deneme kodu, yazma gerçek yazıcı; makine boş değildi):

| Ne | Ortanca |
| --- | --- |
| 200 kuralın okunması | 9 ms |
| Bir kaynak × 200 kural, 9 hedef | 0,015 ms |
| "Varsayılan mı" sorusu: 1, 1.000, 10.000 kaynak | 6, 42, 262 ms |
| 100.000 kaynağın sayılması | 3,6 sn (2,4'ü veri tabanı; 97.883 ayrı ölçüt, en kötü hal) |
| Uygulama, VT + 4 yöntem: 1.000, 5.000, 10.000 kaynak | 0,6, 3,2, 7,1 sn |
| Uygulama, VT + 8 yöntem: 10.000 kaynak | 10,9 sn |

- **Tek hücre:** bugün HTTP'de 19 ile 24 ms (0019 §8); ölçüt değişince yaklaşık 15 ms, öteki hücrelerde 0 eklenir. Sınır 0,2 sn (0019 §8) ve istenen 0,5 sn rahat tutar. En çok üç deyim eklenir (kurallar; gerekirse §4'ün ikisi), geri almada dört; sayı kayıt sayısına bağlı değildir.
- **Uygulama** bir saniyeyi aşınca ilerleme gösterir (0009). 10.000 kaynakta sayma dahil 11 ile 15 saniye sürer; o sırada **aynı** kaynaklara yazan kişi 503 alabilir, ekran kendiliğinden yeniden dener. Rol değişikliği ve kişi işlemleri de bekleyebilir.

## Gerekçe

- Hesabın tek yeri saf işlevdir: tek hücre, toplu yazma, sayma, uygulama ve geri alma onu çağırır; sonuçları ayrılamaz.
- Yazıcının içinde olduğu için kaydın kısa süre de olsa oransız durduğu bir an yoktur.
- Geri almada tek ölçü "oran, yanındaki ölçütün oranı mı" sorusudur: ölçütler eski halindeyse eski oran doğrudur, değilse ancak yeniden hesap doğrudur.
- Şerit kalıcı bir ölçüdür ("kurallarla kayıtlar arasındaki fark"); olay kaçıran bir hatırlatma değildir.

**Faz 2'nin önü kapanmaz.** Genel motor `when`, adım ve öteki işlemleri getirince §1'in şartları gevşer; sahiplik tablosu, `withFills` adımı ve `rule_apply` işlemi kalır. O gün ceza kuralı oranı motor olarak yazıp numarayı boşaltacaktır: varsayılanı olmayan alanda bu "kişinin" gibi korunur, istenen de budur (0023 §4). Varsayılanı olan alana böyle yazan kural gelirse §4 yeniden ele alınır.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Kural tablosuna paylaşımlı kilit | §3: sonuç zaten geçerli bir sıradır; bedeli her yazmaya biner |
| Kural kaydedilince pencerede sormak | Hücreden, Excel'den ve geri almadan gelen değişikliği kaçırır; her kuralda sorar |
| Hesabı istekteki değerlere denetimden önce katmak | Kişinin yetkisine ve kapalı alana takılır; motorun değeri kişinin sayılır |
| Veri tabanı tetikleyicisi | Geçmiş, `by_engine` ve tanım ikinci kez SQL'de yazılırdı |
| "Bunu kim yazdı" bilgisini kayda işaret olarak koymak | İkinci kaynak olur ve geri almada ayrıca taşınır; yalnız VT için sorulan geçmiş 6 ms |
| Kişi oranı silince kuralınkini hemen geri yazmak | Hücre "silinmiyor" gibi görünür; bu işlemi alanı yazamayan kişi geri alabilir hale gelirdi |
| Geri almada motoru her zaman çalıştırmak | "Geri al" kişinin gördüğü eski hali vermezdi; uygulamayı geri almak onu yeniden uygulardı |
| Geri almada motoru hiç çalıştırmamak | Ölçütü arada değişmiş kayda eski ölçütün oranı dönerdi |
| Yalnız "ölçüt sonradan değişti mi" diye sormak | Ölçüt değil oran değişmişse (kural eklenip uygulanmışsa) dönen ölçütün yanında yeni oran kalırdı |
| 10.000'i aşanı kendiliğinden parçalamak | "Tek işlemdir, geri alınır" sözü bozulur (0023); İş 8'in yolu gelince yapılır |

## Parçalar

| Parça | İçerik | Satır (kod + test) | Beklediği |
| --- | --- | --- | --- |
| **NK-4a** Yazınca dolar | §1 ile §4, §6 (uygulama hakkı hariç), §7'nin ara uyarısı, §8, `demo:records` | 950 + 1.450 | Yok |
| **NK-4b** Say ve uygula, sunucu | §5'in rotaları ve hakları, `insertChanges` parçaları, §6'nın hak kuralı | 550 + 850 | 4a |
| **NK-4c** Şerit | Şerit, ilerleme, "Geri al", uyarının kalkması, tarayıcı testi, hız ölçümü (`bench/records`) | 300 + 450 | 4b |

**NK-4a tek başına görünür sonuç verir:** Weld log'da çap değişince oran dolar. Parçaların hiçbiri NK-3'ü beklemez. NK-3 ile eklenen yalnız silinen kuraldır (NK-3a-2, 26 Aralık 2026): kural satırının menüsünden silinir, hiçbir kaynak değişmez, şerit farkı sayar ve "Uygula" kalan kurallara göre yeniler. Güvenliği ve veri bütünlüğünü etkilediği için 4a ve 4b kodlandıktan sonra ayrı ayrı denetlenir.

**`demo:records` (4a).** `scripts/demo/weld-log.ts` her BW kaynağa RT oranı yazıyor ve bunu kişi adına yapıyor; motor o kaynaklara hiç dokunmazdı. O satır kalkar: örnek veri hiçbir NDT oranı ve kural numarası göndermez, `weld-log.test.ts` bunu arar. Önceden doldurulmuş projede yazılmış oranlar kişinin kalır, veri düzeltmesi yapılmaz.

### Kabul ölçütleri

Her biri bir test ve bir bozmayla kapanır; bozma, testin düşürmesi gereken yanlış koddur.

| No | Ölçüt | Bozma | Parça |
| --- | --- | --- | --- |
| F1 | N6 ve N7, `made_up_packages` benzeri uydurma türle ve hazır paketle; eşitlikte NDT-2, NDT-10'dan önce | Uçlardan biri hariç; 0 boş sayılır; anahtar harf harf sıralanır | 4a |
| F2 | Yeni ve ölçütü değişen kayıtta değer ile numara aynı işlemde, `by_engine` ile yazılır; öteki alan değişince kural okunmaz (deyim sayılır) | Doldurma ayrı işlemde; `filled` unutulur | 4a |
| F3 | N8: kişinin oranı değişmez, VT'nin elle yazılmış %100'ü de; varsayılan VT değişir; kişi yazınca numara boşalır, aynı değeri yazınca boşalmaz; kural uymayınca VT 100'e, ötekiler boşa döner; kural yokken silinmiş VT boş kalır; kullanımda olmayan öğeye yazılmaz | Sahip yalnız değere bakar; numara boşalmaz; kazanan yokken kimsenin hedefi varsayılana döner | 4a |
| F4 | "VT'yi 50 yap, geri al, yinele, geri al" dizisinin her adımında sahip doğrudur; geri almada hesaplanan 100 varsayılandır | Zincir yürünmez; değer eşitliği sorulmaz | 4a |
| F5 | Kural tablosunu göremeyen kişinin yazdığı da dolar; cevabı kural satırından hiçbir şey taşımaz; kapalı oran cevapta yoktur | Kurallar kişinin süzgeciyle okunur | 4a |
| F6 | Geri alma §6'nın tablosuna uyar: her hücresi ve beş örneği ayrı test; kişinin elle yeniden yazdığı 100, başka bir işlem geri alınınca kişinin kalır (A: geri almanın hesapladığı 100'ün yerine 60, sonra elle 100 yazılır, geri alma geri alınır); ikinci kişinin yeniden yazdığı 50, birincinin 50'si geri alınınca kalır ve atlandı denir (B); kullanımda olmayan öğede hesap yapılmaz; eş ayrılmaz; ölçütler yerindeyse kural değişmiş olsa da eski hal aynen döner | Yalnız değer eşitliği sorulur (A ve B); eş kuralı kalkar; ölçütler sorulmadan eski eş döner (2. ve 3. örnek); yalnız ölçüte bakılır (5. örnek); her geri almada yeniden hesaplanır | 4a |
| F7 | §1'e uymayan kural çalışmaz, tür yazılabilir kalır, uyarı durur; 1.3.0 biçimiyle kurulu proje değişmez; numara alanını yazan istek, rolü açık olsa da `field_read_only` alır | Şartlardan biri sorulmaz; numaraya yazma reddi kalkar | 4a |
| F8 | Yeniden başlayan ve tekrar gelen istek ikinci kez yazmaz; iki kişi aynı kaydı yazınca son hal, son ölçütlerin sonucudur | Tekrar istek yeniden hesaplar | 4a |
| F9 | Hızlı yazılan çap ve oran sorusuz kaydolur; araya başkası girerse sorulur | Sürüm bakılmadan taban yenilenir | 4a |
| F10 | Hedefi göremeyen kişi ölçütü geri alınca oran da döner ya da yeniden hesaplanır; cevap ondan söz etmez. Kişinin yazdığı oranın geri alınmasını, oranı yazamayan kişi geri alamaz | Kapalı eş hesaptan çıkarılır; yeniden hesap `by_engine: true` yazar | 4a |
| F11 | Sayı, uygulamanın değiştirdiğiyle aynıdır; hemen ardından sayı 0'dır; tek işlemdir, geri alınca her şey eski halindedir; `kept` §5'teki tanımdır | Sayma ayrı bir hesap kullanır; kazananı olmayan kayıt `kept` sayılır | 4b |
| F12 | Kural arada değişmişse 409, sayı yeniden sorulur; kaynak arada değişmişse kilit altındaki haline göre yazılır | `seen` sorulmaz; kilitten önceki okuma yazılır | 4b |
| F13 | N9: dar kapsamlı, yalnız kural okuyan, kural tablosunun bir kısmını ya da bir alanını göremeyen, hedefi kapalı olan ve iki türden yalnız birine hakkı olan rol `fills` görmez, rotalar 403 verir, uygulamayı geri alamaz | Hak yalnız `update` sorar; türlerden biri yeterli sayılır | 4b |
| F14 | `bulk` taşımayan doldurma sayılmaz ve uygulanmaz; iki tür ayrı sayılır, tek işlemde yazılır | `bulk` sorulmaz | 4b |
| F15 | 10.000 kayıt yazılır ve geri alınır, hiçbir deyim 5 saniyeyi aşmaz; 10.001'de hiçbir şey yazılmaz; satırlardan biri sürekli doluysa 503 gelir, hiçbir şey yazılmaz, aynı `requestId` ile yinelenince bir kez yazılır | `insertChanges` tek deyim | 4b |
| F16 | Uygulanıp bir kısmı değişmiş kayıtlarla geri alma: dokunulmamış her eş döner, ötekiler kalır ve söylenir | Bütün kayıt atlanır; ölçütü değişmiş kayda eski oran yazılır | 4b |
| F17 | Şerit yalnız uygulayabilene çıkar, tabloyu bekletmez; tek hücre 0,2 saniyenin altındadır | Şerit cevabı beklenir | 4c |

### Testler

- **Elle hesap:** `tests/ready-ndt-fills.test.ts`, 12 kaynak ve 6 kuralın beklenen tablosu 0023'ün cümlelerinden elle yazılır (LET'te branş çapı, 3/8 inç, sınırda iki kural, VT). Kural değişince birlikte değişir.
- **Rastgele dünya:** `tests/db/fills-random.db.test.ts`. Uydurma türle rastgele dizi: kural aç, değiştir, sil; kayıt aç; ölçüt, oran ya da ikisini yaz; uygula; geri al. Beklenen hal `fills-by-hand.ts` içinde motorun kodunu kullanmadan, docs/03'ten yazılmış düz döngüyle hesaplanır. Değişmezler: kişinin değeri, onu yazan işlem geri alınmadıkça motorca değişmez; numara doluysa oran da doludur; uygulamadan sonra kullanımdaki ve kişinin olmayan her hedef elle hesaba uyar; geri alınan işlemden sonra doldurmanın hiçbir yerine dokunulmamışsa önceki hal aynen döner; geri almanın değiştirdiği ve kişinin olmayan her eş ya işlemden önceki ölçütleriyle birlikte işlemden önceki eştir ya da elle hesaba uyar; bütün satırlarda `by_engine` §3 ve §6'ya uyar.
- **Eşzamanlı:** kilitte bekleyen iki yazan; kural değişirken uygulama; tekrar istek.
- **API ve web:** rota tablosu, kilit yolu, `view-hidden.test.ts` satırı, `write-store-random.test.ts` içine motorun yan hücreyi değiştirdiği cevap.
- **Tarayıcı (4c):** kural ekle, Weld log'da çapı değiştir, oranı gör; "Uygula", "Geri al".

### Proje sahibinin denemesi

Yeni kaynak tablonun altındaki satırdan ("Yeni Weld", 6-3d-1) ya da `demo:records` ile açılır. Deneme, **bu parçadan sonra yeni açılıp örnek veriyle doldurulmuş bir projede** yapılır. Eski deneme projesinde BW kaynakların RT oranı elle yazılmış sayılır ve değişmez; orada denenecekse önce o kaynağın RT oranı silinir.

NK-4a:

1. "NDT rules" sayfasında "Kural ekle": Weld type BW, Diameter en az 2, RT 10; kaydedin.
2. Weld log'da RT oranı boş bir BW kaynağın çapını 5 yapın: RT oranı 10 olmalı; RT sütunlarını açınca yanında kuralın numarası (NDT-001) görünmeli.
3. Çapı 1 yapın: ikisi de boşalmalı. Çapı 4 yapın: ikisi de dönmeli.
4. RT oranına kendiniz 50 yazın: NDT-001 kaybolmalı. Çapı 5 yapın: 50 kalmalı.
5. Yalnız RT 20 yazan ikinci bir kural ekleyip RT oranı boş başka bir BW kaynağın çapını 5 yapın: 20 ve NDT-002 görünmeli.

NK-4c, aynı projede:

1. Kural sayfasını açın: kaç kaydın değişeceği ve elle yazılmış kaçına dokunulmayacağı yazmalı.
2. "Uygula" deyin, Weld log'a bakın: oranlar dolmuş, sizin 50'niz durmalı.
3. Kural sayfasında "Geri al" deyin: oranlar eski haline dönmeli, şerit yeniden çıkmalı.
4. Taşeron olarak girin: ne şerit ne sayı görünmeli.

## 4a'nın notları

**Nerede ne var** (`libs/engine/src/records/`)

| Dosya | Ne yapar |
| --- | --- |
| `model/compile-fills.ts` | §1: sürüm başına bir kez hangi kuralın çalışacağını seçer (`models.fills`), çalışmayan arama kuralını nedeniyle verir (`idleRules`), bütün kuralları çalışan tabloları söyler (`appliedTables`), numara alanlarını işaretler (`byRule`) |
| `model/fills.ts` | §2: uyan satırlar, kazanan, sahip, yazılacak eş |
| `model/fill-history.ts` | §4'ün yürüyüşü: varsayılanı kim yazdı, kişinin değeri işlemden beri duruyor mu |
| `write/fill-records.ts` | §3: `withFills`, `withKeys` ile sonuç arasındaki adım |
| `write/fill-facts.ts` | Kural satırları, bir yerin geçmişi, işlemden sonra yazılanlar. Kişinin süzgeci yoktur; çağıranları `fill-callers.test.ts` sayar |
| `undo/plan-fills.ts`, `undo/read-fills.ts` | §6'nın tablosu (saf) ve onun okuduğu |

**Kodlanırken kesinleşenler**

- **`row` içindeki sıra saklanmaz.** Tanım veri tabanında alan sırasını korumaz; "ilk alan" bu yüzden, kaynağı hiç boş kalamayanların ad sırasında ilki olarak okunur. Hazır pakette tek alan vardır.
- **Numara alanında varsayılan olamaz**, kural çalışmaz: baştan dolu numara, değeri kuralın yazdığını söylerdi.
- **Hedef, başka bir alanın zorunluluğunu belirleyemez.** Zorunlu bir alanın `visible_when` koşulu hedefi soruyorsa kural çalışmaz; §1'in "zorunluluğu değiştirmez" sözü ancak böyle doğrudur.
- `on` içindeki `update:<alan>` hesaplanan alanı ya da bağın ötesini gösteriyorsa kural çalışmaz: o değişiklik bugün görülmez.
- **Alana uymayan kural değeri** eşin tamamını olduğu gibi bırakır (numara değersiz, değer numarasız yazılmaz); kuralın ve alanın kimliği günlüğe düşer, kişiye söylenmez.
- **Geri alınan işlemin eski hali bugünküyle aynıysa** bir şey söylenmez: kural 10 yazmış, sonra ölçüt değişip boşalmışsa ve işlemden önce de boşsa atlanan bir şey yoktur.
- Uyarının yeni hali `waits: "standing"` adını taşır; arşivdeki projede de doğrudur. Tablonun kurallarından biri bile çalışmıyorsa eski söz kalır.
- **Yeni satır** (tarafsız denetimin E1 bulgusu, 25 Aralık 2026). 6-3d-1'in satırı, dokunulmamış varsayılanı da gönderiyordu; kalite mühendisinin açtığı kaynakta VT 100 "elle yazılmış" oluyor, kural VT'ye hiç dokunmuyordu.
  - Satırdaki varsayılan `isPreset` taşır (`grid/write/pending.ts`): görünür, zorunlu alanı doldurur, gönderilmez; sayfa yenilense de öyle kalır. Kişi hücreye yazarsa (aynı değeri de) ya da boşaltırsa gider. Hücreyi yalnız açıp kapatmak yazmak değildir.
  - Kaydolunca satır, cevaptaki değeri gösterir: VT 100 görünen satır kural 50 diyorsa 50 olur. Satır yoldayken yazılan 100, kuralın 50'sinin üstüne ayrı bir yazma olarak gider.
  - `create.byRule`: kuralın yazdığı, kişinin de yazabildiği sütunlar. Önceki satırdan (`carry`, `with`) gelmezler, süzgecin tek değeri de onlara konmaz. Hazır pakette `carry` içinde oran yoktur; süzgeç yolu vardı ("RT oranı: 10" süzülüyken "Yeni Weld").
  - "Kural ekle" penceresinde (`form/`) bu yanlış yoktu: varsayılan göstermez, yalnız doldurulanı gönderir.
- **Geri almada alana uymayan kural değeri:** yeniden hesabın kazananı hedefin sınırına uymuyorsa eş olduğu gibi kalır ve "değişti" denir. Eskiden, işlemden önceki oran yeni ölçütün yanına söylenmeden dönüyordu.
- **Yarım öğe günlüğe düşer:** hedefi olan ama numara ya da kaynak alanı bulunmayan yöntem (`only_for`) doldurulmaz; kural ötekilerde çalışır, `idleRules` içinde `reason: "item"` ve öğenin kimliği durur.
- **Ekranın kuyruğunda** yalnız bekleyen hücrenin değil, yanındaki hücrelerin tabanı da yenilenir (`besideAnswer`); yoksa aynı yöntemin başka hücresine yazan kişiye "yanındaki değişti" diye sorulurdu.
- **Sırada bekleyenlerin sonucu** (`placed`, `pending.ts`; 26 Aralık 2026). Genel kural: **sonuç, her yazış anında kaydolsaydı ne olacaksa odur; olamıyorsa kişiye söylenir.** Kural kaydın o andaki haline bakar: boşaltılmış oranı sonradan yazılan çapla doldurur, kişinin yazdığına dokunmaz. Bu yüzden yazışların sırası sonucu değiştirir ve bekleyen bir yazış ancak sonucu değiştirmeyecekse kısaltılır:
  - Aynı hücreye arada o kaydın başka bir yazışı ya da geri alması olmadan yeniden yazılırsa yalnız sonuncusu gider. İlk duran değere dönmek bunun dışındadır, ikisi de gider: çapı 4 yazıp 1'e döndürmek, boş oranı 1'in kuralıyla doldurur.
  - Arada başka bir şey varsa eskisi yerinde kalır, yenisi sona eklenir. Oranda Delete, çap 4, oranda Delete: oran boş kalır. Çap 4, oranda Delete, çap 6: oranı 6'nın kuralı doldurur.
  - Ekranda duranın aynısı yazılırsa (boş hücrede Delete de) ve o kayıtta bekleyen bir şey varsa yazış sıraya girer; sırası gelince gerçekten bir şey değiştirmiyorsa istek gönderilmeden düşer. Kişinin kendi yazdığı değeri yinelemesi de böyledir: arada o kaydın başka bir yazışı ya da geri alması varsa sona eklenen ayrı bir yazıştır, çünkü ilki kuralın o arada koyduğu değerle aynı çıkıp düşmüş, kural da onu sonraki çapla değiştirmiş olabilir. Arada bir şey yoksa değişiklik değildir.
  - "Değiştir" penceresi yoldayken bırakılıp aynı kayda tabloda yazılırsa: ekranda hâlâ duran eski değerin aynısı da gider (`isChanging`), çünkü orada ne durduğunu yalnız sunucu bilir. Önceden sessizce atılıyor, hücrede penceredeki değer kalıyordu.
  - Bağ, firma ve kişi hücreleri bunun dışındadır: kural onları yazmaz, onlara bakmaz.
  - İki kez yazılan hücre "kaydedilmedi" sayısında bir kez sayılır. Olağan yazışta istek sayısı değişmez; yalnız bağlantı yavaşken yeniden yazılan hücrede artar (arada başka hücre varsa bir, ilk değere dönülürse iki istek).
  - **Kalan sapmalar.** Birincisi: sırası gelmemiş, sonunda hiçbir şey değiştirmeyecek bir yazışın ardından basılan Ctrl+Z onu geri alır (bekleyen geri almada da böyledir, 0029): alttakini geri almak için bir kez daha basılır. Önceden bilinemez; atlansaydı, kural hücreyi doldurunca daha eski bir yazış geri alınmış olurdu. İkincisi: kişi kuralın yazdığı hücreye hemen üst üste iki değer yazar ve ikincisi, sırası geldiğinde hücrede duran kural değerinin aynısıdır. İlki gönderilmeden ikisi bire iner, kalanı bir şey değiştirmemiş görünür, hücre kuralın sayılır; çap sonra değişirse kural o değeri de **söylemeden** değiştirir. Her yazış anında kaydolsaydı değer kişinin olur ve kalırdı. Örnek (ilk istek yoldayken): çap 4, oranda Delete, orana 4'ün kuralının oranı, çap 6. Bilerek bırakıldı (26 Aralık 2026): kapatmak, gönderilmeden üstüne yazılanın tek adım ve tek istek olmasını bozardı. Sınama bu dizileri tek tek sayar (`LOST_BEHIND_WINDOW`). Üçüncüsü: başkası kaydı değiştirmiş ve kişinin satırı henüz eskiyken, ilk istek yoldayken aynı hücreye iki kez, arada da ölçüte yazılırsa, sırası gelen ilk yazış soruya düşer ve arkasında yenisi durduğu için `listed` onu listeye koymadan atar; kurala etkisi de gider. Kuralın o anki değerine eşit olan son yazış o zaman kuralın sayılır (ender olarak da boşaltılan hücre dolar), söylenmez. En az beş yazış ister; `docs/bekleme-listesi.md`. Dördüncüsü: "Değiştir" penceresi çapı değiştirirken ayrılan kişi tabloda çapı pencerenin yazdığı değere getirirse kural bir kez az çalışabilir, boş oran boş kalır. Beşincisi: aradaki çapın kural satırı alanın sınırına uymayan bir değer taşıyorsa (`misfit`), bire inen iki çap başka sonuç verebilir (koddan okundu).
  - Ölçüt `write-order.test.ts` içindedir: kısa dizilerin hepsi, her yazışı anında kaydolan dünyayla karşılaştırılır. Uzun koşu: `ORDER_LENGTH=4`.

**Süre** (25 Aralık 2026; 100.000 kaynak, 200 kural, 3,9 milyon geçmiş satırı; işlev süresi, HTTP hariç; makine boş değildi): tek kaynağın çapını yazmak kural çalışmasa 28 ms, dört yöntemi ve VT'yi kural yazınca 36 ms: eklenen 8 ms. Ölçüt dışı alanda fark yok. Eşi de geri alan işlem 60 ms. Sınır 0,2 saniyedir (0019 §8).

## 4b'nin notları

Yalnız sunucu ve motor. Göç, paket ve şema değişmedi.

**Nerede ne var** (`libs/engine/src/`)

| Dosya | Ne yapar |
| --- | --- |
| `access/fill-rights.ts` | §5'in uygulama hakkı ve §6'nın geri alma hakkı; tek yerdir (soru 2 başka cevaplanırsa yalnız `mayPut` değişir) |
| `records/write/fill-turns.ts` | Bir eşin ne olacağı: kazanan, sahip, geçmiş sorusu. Yazma, sayma ve uygulama aynı işlevi çağırır (`outcomesOf`) |
| `records/write/standing-fills.ts` | Kuralların özeti (`seen`), 5.000'lik sayfalarla tarama, sayı |
| `records/write/apply-fills.ts` | Uygulama: tara, kilitle, yeniden oku, yaz |
| `apps/api/src/records/fill-routes.ts` | İki rota |

**Kodlanırken kesinleşenler**

- **Kurallar kilitten sonra bir daha sorulur.** Tarama sürerken biri kuralı değiştirip ardından bir kaynağı yazarsa, baştaki kurallarla devam eden uygulama o kaynağa eski oranı geri yazardı. Özet değişmişse istek baştan başlar ve 409 `rules_changed` alır.
- **Hakkı olmayan herkes aynı cevabı alır:** 403 `forbidden`. Tablo yoksa, kuralı yoksa ya da kişi onu okuyamıyorsa da öyledir (0014 §3'ün 404'ü burada tablonun varlığını söylerdi). Arşivdeki projede sayma 403, uygulama kapının `project_archived` cevabıdır.
- **Hak kişiye sorulur, tek role değil:** kuralı bir rolü, kaynakları öteki rolü yazdıran kişi uygulayabilir. Hesap sahipliği tek başına yetmez: sahip yalnız okur.
- **Görünümün cevabında `fills: true`** yalnız uygulayabilene ve etkin projede gelir; `ANSWER_FORM` 11 oldu. Kapalı alanı olan kişinin cevabı, kuralı `bulk` taşımayan tablonunkiyle aynıdır.
- **Bir kayıt iki sayıda birden olabilir:** bir oranı değişecek, öteki oranı elle yazılmışsa hem `changes` hem `kept` içindedir.
- **Yalnız kuralın yazdığı kaydın geri alınması** (`undo/rights.ts`): değişen yerleri yazan kuralların tabloları sorulur. Bugünkü tanımda o yeri yazan kural kalmamışsa alanı bütün projede elle yazabilen geri alır (§6). İşlem listesi (`canRevert`) aynı işlevi sorar (`ruledUndo`); yalnız işlemin ilk 200 değişikliğine baktığı için iki türe birden uygulanmış büyük bir işlemde açık düğme yine 403 alabilir.
- **Tekrar gelen istek:** işlem `source_ref` alanında tablonun kimliğini taşır. Aynı `requestId` başka bir tablo ya da olağan yazma için gelirse `request_taken` denir; olağan yazma da kural uygulamasının kimliğini kendi işi saymaz.
- **Sayma** herkes için birlikte **bir** tanedir (`COUNT_SLOTS`; bağlantı hesabı 0018 §4). Büyük projede bağlantıyı saniyelerce tutar. Sonra gelen, bağlantı tutmadan en çok 5 saniye bekler, sonra 503 alır ve ekran yeniden dener; aynı kişinin ikinci isteği de bekler (kural kaydedilince gelen yeni sayma), üçüncüsü hemen 503 alır.
- **`rules_changed` sayı taşımaz.** Yeni sayıyı uygulama hesaplasaydı 200.000 kaynakta 9 saniye boyunca projenin kilidini ve toplu yazma yerini tutardı; ekran sayıyı birinci rotadan sorar.
- **Çok alanlı kural:** PostgreSQL bir çağrıda en çok 50 adı nesneye koyar; sayma alanları 50'lik parçalarla okur.
- **Sayfalar kimlikle değil numarayla sıralanır:** onun dizini hazırdır (`record_key_order_live`). Kimlikle sıralanınca büyük bir projenin yanındaki küçük proje her sayfada baştan sıralanıyordu. Tarama sürerken numarası büyüyen kayıt ikinci kez görülür ve bir kez sayılır; numarası küçülen kayıt o uygulamada atlanabilir, sonraki sayıda görünür. Bulunanlar kimlik sırasıyla yazılır.
- **Deyimler parçalanır:** geçmiş 20.000 satır, kayıt güncellemesi 2.500 kayıt. İkincisi tasarımda yoktu: 10.000 kaynakta 2,1 saniye süren tek deyimdi.
- **Kural satırları bir kez okunur** (`giver`): her kayıt için yeniden okumak, 100.000 kaynağın sayımını 20 saniyeye çıkarıyordu. On bin kaydın geri alınması da bu yüzden iki deyim arasında 10 saniyeyi aşıp bağlantıyı düşürdü (`idle_in_transaction_session_timeout`); gerçek sınırlarla ölçülünce görüldü.
- **Soru 3** (kaynatılmış kaynak) öneriyle yazıldı: hepsi değişir. Ayrılacaksa yeri `standingOutcomes` işlevidir; sayma ile uygulama birlikte değişir.

**Süre** (25 Aralık 2026; 100.000 kaynak, 200 kural, sekiz yöntem ve VT, 3,9 milyon geçmiş satırı; sunucunun sınırlarıyla: deyim 5 sn, işlem içinde boş bekleme 10 sn; HTTP hariç; makine boş değildi)

| Ne | Süre | En uzun deyim |
| --- | --- | --- |
| Say: 10.000 kayıt değişecek, ötekilerin ölçütü ayrı ayrı | 6,3 ile 6,6 sn | 0,15 sn |
| Say: değişecek bir şey yok | 3,7 sn | 0,13 sn |
| Say: 100.000 kaydın hepsinde VT %100'ü kimin yazdığı sorulur (en kötü hal) | 13 sn | 3,4 sn (bir kez; ötekiler yaklaşık 0,4) |
| Uygula: 10.000 kayıt, 180.000 geçmiş satırı, tarama dahil | 17,6 ile 17,8 sn | 0,8 sn |
| Geri al: aynı 10.000 kayıt | 15,5 sn | 0,8 sn |

- Uygulama, tasarımın 11 ile 15 saniyelik tahmininden uzundur; sürenin çoğu geçmişin yazılmasıdır. O sırada aynı kaynaklara yazan 503 alabilir, rol ve kişi değişikliği de 5 saniyede sırası gelmediği için 503 alır (karar 0018).
- Sunucu başkalarına en çok 0,8 saniye cevap vermeden kalır (geri alma); sayarken 0,07.
- **200.000 kaynakta** (aynı gün, numarayla sayfalama; kimlikle olanla dönüşümlü ölçüldü, makine boş değildi): sayma 10 ile 15 sn (kimlikle 10 ile 14; geçmiş dağınık okunduğu için yaklaşık onda bir yavaş), 8.868 kaydı uygulama 19 ile 25 sn (kimlikle 19 ile 24; bir koşu 40 sn sürdü, nedeni bulunmadı), geri alma 14 ile 19 sn. Yanındaki 12.000 kaynaklı ikinci projede sayma 0,3 sn (kimlikle 0,4 ile 0,5), sayfa okuma üçte birine indi.

## 4c'nin notları

Yalnız web. Şerit `apps/web/src/standing/` altındadır; tür, alan ve paket adı bilmez.

| Dosya | Ne yapar |
| --- | --- |
| `standing-run.ts` | Bir tablonun sayması, uygulaması ve geri alması: ne zaman istek gider, cevap ne demektir. React bilmez |
| `standing-runs.ts` | Tablo başına bir tane; yazma masasındadır (`session/write-desk.ts`), sayfadan uzun yaşar, kişi değişince biter |
| `use-standing.ts` | Sayfaya bağlar: kural yazılınca haber verir; `fills` gelmeyen kişide hiçbir şey sormaz |
| `strip-text.ts`, `StandingStrip.tsx` | Cümleler ve çizim |

- **Yeri hep durur.** Uygulayabilen kişide tablonun üstünde şeridin yüksekliği boş da olsa ayrılıdır (iki satır; telefonda küçük yazıyla beş satır); içine bir şey gelince ya da gidince satırlar oynamaz. Cümleler buna sığacak kadar kısadır: yeni bir cümle ekleyen iş 390, 768 ve 1024 pikselde ölçer. Fark yoksa orada hiçbir şey çizilmez.
- **Ctrl+Z de aynı şeyi yapar** (26 Aralık 2026; karar 0029, "Uygula"dan sonra Ctrl+Z): isteği yine şerit gönderir, `StandingRun.follow` tablonun kuyruğuna ne olduğunu söyler.
- **"Geri al" kaybolmaz.** Başka sayfaya bakıp dönünce de durur; kişi kural yazınca, geri alınca ya da yeniden uygulayınca gider. Yanında yeni bir fark varsa iki söz ve iki düğme birlikte durur: "Önceki uygulama: 340 kayıt. Bu kurallara göre 5 kayıt değişecek (Weld). [Geri al] [Uygula]".
- **Basınca ne olduğu her zaman yazar.** Reddedilen ya da değiştirecek kayıt bulamayan basışın sözü başta durur; eski uygulama onun yanında "340 kayıt değişti" diye değil "Önceki uygulama: 340 kayıt" diye geçer.
- **Sayma** sayfa açılınca, tablo beklenmeden başlar. Kural yazılınca eski sayı o anda kalkar, "Sayılıyor" yazar; istek son yazmadan 1,5 saniye sonra gider. Hücre açıkken 15 saniye, "Kural ekle" penceresi açıkken kapanana kadar beklenir: art arda beş kural bir kez sayılır. Aynı anda bir sayma yürür; yoldayken kural değişirse cevabı alınmaz. 503'te 2, 4, 8, 15, 30 saniye arayla yeniden sorulur.
- **Uygula ve Geri al** tek kimlikle gider; 503 ve cevapsız kalan istek aynı kimlikle 90 saniye boyunca kendiliğinden yinelenir, nedeni şeritte yazar. Sonra "Yeniden dene" düğmesi aynı istekle sürer. Cevap gelmemişse, okunamamışsa ya da sunucu beklenmedik bir hata vermişse "hiçbir kayıt değişmedi" denmez: "değişmiş olabilir" yazar ve başka sayfadan dönünce de durur.
- **Yeni gelen düğme 0,8 saniye kilitlidir**, işin ne kadar sürdüğünden bağımsız. O sırada basmayı sürdüren kişi eski düğmeyi kastediyordur: her basış kilidi uzatır. Basılı tutulan Enter bir basıştır; odak yerine gelen düğmeye geçmez, şeritte kalır.
- **Başka sayfaya geçince iş sürer.** Dönünce sürdüğü ya da nasıl bittiği görünür. Bitince ekrandaki kayıt tablosu satırlar oynamadan yenilenir (`GridPanel`, `written`).
- **İstek süresi:** bu üç istek 60 saniye bekler; öteki isteklerin 15 saniyelik sınırı büyük projede yetmezdi.
- **"Kendiliğinden uygulanmaz" uyarısı** yalnız uygulayabilen kişide kalkar. Ötekilerde "henüz" sözü kalktı: biri uygulayınca doğru olmazdı.
- **Tür adı** tablonun `appliesTo` listesinden gelir; adların yanında kimlik yoktur. Birden çok türü olan tabloda şerit toplamı ve (hepsi değişiyorsa) adları yazar, türlerin sayısını ayrı ayrı yazamaz (§5 ayrı yazmasını ister). Hazır paketlerde böyle tablo yok. Gelirse görünüm cevabına türün kimliği eklenir.

## Bilinen sınırlar

- **Sayma yeri herkese ortaktır ve tektir.** Büyük projede bir sayma 10 saniyeyi aşabilir; o sırada başka firmanın sayması da 5 saniye bekleyip 503 alır. Okuma ve yazma etkilenmez. Saatlik hak yoktur. Şerit (4c) 503'te aralığı açarak yeniden dener.
- **Kuralı tanımdan kalkmış uygulamada** yalnız numarası değişmiş kaydı, oranı yazamasa da bütün projede kaydı değiştirebilen ve numarayı gören geri alabilir; oran aynı kalır.
- **Tarayıcı sekmesi uygulama sürerken kapanırsa ya da yenilenirse** sunucuya ulaşmış istek biter, ama "Geri al" düğmesi şeritte bir daha çıkmaz (işlem listesi 6-4'le gelir). Uygulama bittikten sonra yenilenince ve kural yazılınca da böyledir. Yeniden denemeyi bekleyen istek gitmez.
- **Başkasının yazdığı kural** açık sayfadaki sayıyı değiştirmez; "Uygula" deyince sunucu reddeder ve yeniden sayılır. Sayfa yeniden açılınca da sayılır.

- **Şeridin yeri 390 pikselden dar telefonda** en uzun sözlere yetmez: satırlar bir iki satır iner. 390'da yalnız "kurallar değişti", eski uygulama ve "10.000’den çok" birlikte gelince olur.
- **Uygularken dolu satıra denk gelen istek** taramayı yineler; tarama 5 saniyeyi aşan bir projede yinelemeye vakit kalmaz ve istek hemen 503 alır. Hiçbir şey yazılmamıştır, aynı `requestId` ile yeniden denenir.
- **10.000'den çok kaydı değiştiren uygulama yapılamaz** (0023). Büyük bir projede ilk uygulama buna takılabilir. Kural önce dar yazılıp uygulanır, her uygulamadan sonra **genişletilir**: "4 inç ve üstü", sonra "2 inç ve üstü". Aralık kaydırılırsa önceki kaynaklar kuralsız kalır ve ikinci uygulama onları boşaltır. İş 8'e kadar sürer.
- **Ölçütü yazabilen, oranı dolaylı olarak değiştirir; taşeron da.** Oran taşerona kapalıdır (0022 §7) ama kaynağın sınıfını ya da çapını değiştirince RT %100'den %10'a inebilir. Geçmişte görünür, kimseye ayrıca söylenmez (soru 4).
- **Ölçütü boş kaynak daha genel kuralın oranını alabilir:** "BW: 10" ve "BW, sınıf F09A: 100" varken sınıfı yazılmamış BW 10 alır. Oranı boş kalmadığı için "Kuralı olmayan kaynaklar" süzgecine düşmez. Eksik bilgisi olan kaynakların süzgeci bekleme listesindedir.
- **İzometride ya da hatta düzeltilen sınıf kaynaklara geçmez.** Kaynağın sınıfı kendi alanıdır, izometrininki yalnız yeni satır açılırken kopyalanır; oran, kaynağın kendi sınıfı değişince değişir. Şerit de böyle bir farkı saymaz.
- Excel'den ya da elle gelmiş oran hiçbir zaman kuralla değişmez. Kurala geçirmek için silinir, sonra uygulanır. Geri almada hesaplanan değer, elle yazılmış aynı sayıya (VT 100) denk gelir ve değer için geçmişe satır düşmezse ya da geri alınan işlemin kişiye ait eski değerine denk gelirse, numarası boşken sayı kişinin sayılır (çok seyrek, üstüne yazılmaz; `fills-by-hand.ts` de böyle sayar).
- **Kuralın numarası kapalı, oranı açık olan role** `byRule` söylenmez: cevap, orada bir kural olduğunu ele verirdi. Böyle bir rolde süzgeçten ya da önceki satırdan gelen oran elle yazılmış sayılır. Hazır rollerde ve paketlerde yoktur.
- Yeni satır yoldayken kişi varsayılanla aynı sayıyı yazar ve cevap da o sayıyı getirirse yazdığı değişiklik sayılmaz, değer varsayılanın kalır; sonraki kural onu değiştirebilir. Kayıtlı satırda aynı değeri yazmak da böyledir (§2).
- Aynı istekte hem kural hem kayıt yazılırsa kayıt yeni kuralı görmez; şerit sayar. Ekranda böyle bir istek yoktur.
- "RT bekleyenler" süzgeci oranı yüzde 100 olmayan kaynakları da listelerdi (0022 §7); hesaplanan alanlar çalışmadığı için bugün sunulmuyor. Onlar `piping` 1.6.0'dan önce açılırsa süzgeç yeniden ele alınır.

## Proje sahibinin cevapları

Dört soruya da öneri seçildi, ekran da onaylandı (25 Aralık 2026; `docs/acik-kararlar.md`, 128):

1. **Elle yazılmış oran silinince boş kalır.** "Uygula" deyince ya da kaynağın bilgisi değişince kuralın oranı gelir; "istenmiyor" için 0 yazılır.
2. **Kuralları duran kaynaklara kuralı yazabilen uygular:** proje yöneticisi ve kalite mühendisi.
3. **Kaynatılmış, RT'si yapılmış kaynağın oranı da "Uygula" ile değişir** ve geri alınabilir.
4. **Taşeron kaynağın çapını, tipini ya da sınıfını değiştirince oran da değişir;** geçmişte görünür.

Bu karar kodlanınca güncellenecekler: `docs/03` ("Hangi satır sayılır", 4. madde; bugün "Faz 2" diyor), 0019 özeti ve §6'daki "5-5'in notları"na `plan-fills.ts`, 0023'ün parça tablosu, `docs/05`, `CLAUDE.md`.
