# 0025: Kaynakçının kimliği, numaraları ve çalışma dönemleri

Durum: **taslak; tasarım denetimi kapandı** (23 Aralık 2026). İlk hali proje sahibinin sözüyle sadeleşti, üç denetimin bulguları işlendi. Bundan sonra kod denetlenir; bugün kodu yoktur.

## Hangi paket sürümünde ne var

- **`welding` 1.2.0:** `id_document` kalkar, isteğe bağlı `company_no` ("Firma numarası") gelir. Anahtar `welder_no`'dur ve zorunludur: geçici numara (§3) sonraki sürümle geldiği için 1.2.0'da numarasız kaynakçı açılamaz. Otomatik sicil (`registration_no`) ve 5-0b'nin `show` özelliği kaynakçıda kullanılmaz.
- **Sonraki sürüm** (ilk gerçek proje ondan sonra açılır): `identity_type` (TC kimlik, Türkiye'nin verdiği yabancı kimlik, pasaport) ve `identity_no`, ikisi de **isteğe bağlı**; `welder_employment`; şema ekleri `unique`, `checked_as`, `needs`, `fallback`, `key_reuse`, `also_known_by`, `accepts`, `within`. `status` ve `name` zorunlu olmaktan çıkar, `status` varsayılanı kalkar: bekleyen kaynakçıda ikisi de bilinmeyebilir. `welder_status` listesine `rejected`, `welding` paketine aday listesi eklenir (§3).

## Bağlam

Proje sahibinin sözleri ve cevapları (23 Aralık 2026). "Müşteri" ve "işveren" derken **ana firmayı** (ana yüklenici) kasteder.

- Kaynakçı TC kimlik, yabancı kimlik ya da pasaport numarası olmadan kalıcı olarak eklenemez. Aynı adlı iki kişi aynı numarayı almasın, çıkıp dönen kişi yeni numara almasın.
- İki numara vardır: çalıştığı firmanın verdiği **firma numarası** ve ana firmanın kaynak mühendisinin atadığı, projede eşsiz **proje numarası**. Weld log'da proje numarası görünür. Taşeron numara atamaz.
- Aday T001 gibi bir deneme numarası alır, geçince proje numarası atanır. Numara, kaynakçı testi oluşturulurken kendiliğinden verilebilir; aday listesi projenin onaylı welder listesinden ayrıdır.
- Ayrılmış kaynakçının ayrılış tarihinden sonraya kaynağı yazılamaz. Geç girilen ayrılış tarihinden sonra kaynağı varsa tarih reddedilir, kaynaklar gösterilir.
- Kimlik belgesinin PDF'i yüklenmez. Sertifikaları ana firma ve işverenin personeli zaten görür; ek koruma istenmez.
- Kaynakçının verisi ya da performansı başka firmalarla **paylaşılmaz**; yalnız gelecek fikri olarak durur (`docs/bekleme-listesi.md`). Kimlik numarası zorunluluğu kalır.
- **Proje numarası olmayan atölye kaynakçısı kaynağa başlayabilir:** weld log verileri de kaynakçı sertifikaları da gecikmeli gelebilir.

- Eski liste yüklenirken proje numarası kimlik olmadan da kabul edilir; kaynakçı "kimliği eksik" kalır, sonra tamamlanır. Aday T001'i kimliğinden önce alabilir.
- Taşeron kendi kaynakçısını geçici numarayla ekleyebilir.
- Atölye ya da taşeron programa sonradan katılabilir, ana firma programı projenin ortasında alabilir; weld log Excel'den yüklenir, ileride dışa da aktarılır.

Yani kimliği gelmemiş kaynakçı **bilgisi bekleyen** olarak yazılır; tek tek girişte kimlik gelmeden **proje numarası verilmez** (iki istisna §3'te).

Bugün `welder_no` eşsizliği yalnız silinmemiş kayıtlar arasındadır; silinen ya da düzeltilen numara başkasına verilebilir. Kurulu proje paketin yeni sürümüne geçemez.

## Karar

Ekran adları: Türkçe ekranda sektör terimleri İngilizcedir (Welder, Welder no, Weld date, Rejected); bu belgedeki "kaynakçı" ve "proje numarası" ekranda "Welder" ve "Welder no" yazar.

### 1. Kimlik numarası olağan bir alandır

- **Projede eşsizdir** (`unique`; yalnız dolu değerler). Yalnız numaraya bakılır, türüne değil: aynı numara "pasaport" seçilerek ikinci kez girilemez. Karşılaştırma katlanmış yazımla yapılır (`qualitek_fold`; boşluk, tire, nokta ve eğik çizgi atılır). Motor alanın ne olduğunu bilmez: türün `unique` alanlarını tek değere çevirir ve `record.unique_match` sütununa yazar.
- **Eşsizliği veri tabanı tutar:** `(project_id, type, unique_match)` benzersiz dizini, dolu olanlarda, **silinmiş kayıtlar dahil**. Yalnız önce bakıp sonra yazmak iki kişinin aynı anda açtığı kaydı kaçırırdı. Yarışta `23505`, `key_match`'teki gibi baştan başlatır ve bu kez ön arama bulur.
- **İleti** `value_taken`. Kişi öteki kaydı görüyorsa numarası ve adı gelir: "Bu kişi kayıtlı: K-014", yanında "Kayıtları birleştir" (§3). Görmüyorsa yalnız "Bu kişi projede kayıtlı, kaynak mühendisine başvurun".
- **Silinmiş kaynakçının kimliğiyle yeni kayıt açılmaz:** "Bu kişi silinmiş kayıtlarda var, geri getirin". Kişi eski numarasıyla döner. Açılışı geri alınan kayıt (yanlış yükleme) değerini bırakır; yoksa 200 kişilik yükleme geri alınınca aynı dosya yeniden yüklenemezdi.
- **Denetim basamağı** (`checked_as`): TC ve yabancı kimlikte 11 hane ve son iki basamak denetlenir. Motorda adlı, küçük bir denetim listesi durur; paket hangi koşulda hangisinin sorulacağını yazar. Pasaportta denetim yoktur.
- **Kim görür:** olağan alan yetkisi. Hazırda kaynakçıyı gören ana firma ve işveren rolleri; taşeron yalnız kendi kaynakçısınınkini (kayıt kapsamı bunu zaten yapar). NDT ve muayene firması ile salt okuyan rolde kapalıdır. "Roller" ekranından değişir.
- **Sertifika** (`qualification.certificate`, `wpqt_request.certificate`) kaydı görene açıktır, ayrı kural yoktur. Üzerinde kimlik numarası yazabilir; NDT ve muayene firması onu belgede görebilir, bilerek.
- **Projeler arası kod şimdi yazılmaz.** Numara saklandığı için ileride her an hesaplanabilir. Firma hesapları arası yalıtım bugün aynen sürer: hiçbir cevap, numaranın başka bir firma hesabında bulunduğunu söylemez.

### 2. İki numara

| | Proje numarası (`welder_no`) | Firma numarası (`company_no`) |
| --- | --- | --- |
| Kim verir | Ana firmanın kaynak mühendisi (hak "Roller"den değişir) | Çalıştığı atölye ya da firma |
| Eşsizlik | Projede eşsiz, anahtar | Yok; boş kalabilir |
| Adayda | T001; testi geçince K-014, eskisi `key_history` ile bulunur | Varsa yanında durur |
| Bilgisi beklerken | Geçici numara (§3) | Zorunlu: geçici numara ondan doğar |

- **Öneri:** proje numarası boşken firma numarası yazıldıysa ve projede boştaysa form onu önerir. Kendiliğinden yazılmaz.
- **Arama** (`also_known_by`; tablo hücresi, form ve Excel aynı kuralı kullanır): yazılan metin proje numarasında **ve** satırdaki firmanın firma numaralarında aranır. Tek kişi çıkarsa bağlanır; iki ayrı kişi çıkarsa **program seçmez**, ikisini gösterir. Excel'de kişi bir sütun için "hepsi firma numarası" diyebilir.
- Firma numarası dönemle birlikte durur (§5). Aramada kaynağın tarihindeki dönemin numarasına, dönem yoksa karttakine bakılır.

### 3. Bilgisi bekleyen kaynakçı

Firması ve firma numarasıyla açılır (Atölye A, 014); adı, kimliği, sertifikası sonra gelir. Kaynağa yazılır, "Eksik bilgi" süzgecinde görünür. Eksik kalmasının süresi yoktur: kimliği hiç bulunamayan, çoktan ayrılmış kaynakçı da böyle durabilir.

**Geçici numara.** Anahtar hep doludur: `welder_no` boş bırakılırsa motor onu yazar.

```json
"welder_no": { "type": "text", "required": true, "fallback": [{ "when": { "field": "status", "in": ["candidate", "rejected"] }, "sequence": "T{000}", "temporary": true }, "{company.code}/{company_no}"], "needs": { "field": "identity_no", "unless": { "field": "status", "in": ["candidate", "rejected", "left"] } } }
```

- `needs` kimliği iki yerde ister. Durumu aday, `rejected` ya da ayrılmış olanda ikisi de sorulmaz (`unless`): aday T001'i kimliğinden önce alır, ayrılış kimlik beklemez.
  1. Boş ya da geçici numaranın yerine **elle** proje numarası yazılırken.
  2. Durum, bu üçünün **dışında bir değere (boş dahil)** geçerken; numara `A/014` gibi firma numarasından doğan geçici numaraysa sorulmaz. Adaylık biterken yeni değer ne olursa olsun sorulur. Yalnız "aday aktif yapılırken" sorulsaydı, ayrılmış yapıp K-052 yazan ya da adayın durumunu boşaltan kişi kimliği atlardı.
- Verilmiş numaranın düzeltilmesi, yükleme, geri alma ve birleştirme kimlik beklemez.
- **Yükleme:** listedeki K-014 kimliksiz de kabul edilir (`needs` içe aktarmada uyarıdır); "kimliği eksik" sayısı önizlemede söylenir. Eski weld log'u **proje yöneticisi de kaynak mühendisi de** yükler, kaynakçı numaraları dahil: `welder_no` ikisine de açıktır (`welding` 1.2.0). Kaynak mühendisine `weld`, `spool`, `isometric` ve `line` türlerinde `create` ve `import` verilir. Yalnız içe aktarmanın tanıdığı gizli bir hak seçilmedi: "Roller" ekranında görünmezdi. Değişiklik `piping` 1.4.0'a girer (o sürüm kapanmışsa sonrakine); 0014 ve 0020'nin rol tabloları ile `ready-roles.test.ts` o parçada güncellenir. Listede yeni firma varsa onu yine kişi yönetimi yetkisi olan açar.
- `A/014` eğik çizgi taşır: bakınca geçici olduğu belli olur, `K-014` ile karışmaz. İki atölyenin 014'ü `A/014` ve `B/014`'tür. Aynı firmada numara yeni bir kişiye verildiyse ikincisi `A/014-2` olur.
- **Firmanın kısa kodu bugün yoktur** (`party.key` anlam taşımaz). `party.code` gelir: projede eşsiz, en çok 6 harf ya da rakam; program addan üretir, kişi değiştirebilir. O kodla bir numara verildikten sonra değişmez ve başka firmaya verilmez.
- Proje numarası verilince (K-052) `key_history` `A/014`'ü tutar; bağ kimlikle olduğu için bütün kaynaklar kendiliğinden K-052 gösterir.

**Kim açar.** Kaynak mühendisi ve proje yöneticisi; taşeronun kalite sorumlusu yalnız kendi firması için ve numarasız. Adı, firma numarasını ve kimliği **yalnız kaydı açarken** yazar: rolü kaynakçıda `create` taşır, `update` taşımaz. Yanlışını, kayda kimse dokunmadan geri alır (karar 0019, geri alma); sonrasını kaynak mühendisi düzeltir. Düzeltebilseydi, K-014 onaylandıktan sonra adı ve kimliği başkasınınkiyle değiştirir, numara ve bütün kaynaklar o kişinin olurdu. Numara ve `status` ona açarken de kapalıdır. Doğrulayıcının "yazamadığı zorunlu alan" kuralı, `fallback` taşıyan alanı saymaz.

**Nereden açılır.** Hücrede tanınmayan "014" için "Atölye A'nın 014'ü olarak ekle". Excel'de tanınmayan kaynakçılar önizlemede firmasıyla listelenir ve **tek onayla** açılır; onaylanmazsa satırları sorunlu kalır.

**Aynı kişi uyarısı.** Yeni kaynakçı açılırken ya da numara verilirken, kimliği eksik ve adı (ya da firması ile firma numarası) aynı bir kayıt varsa uyarır: "K-014 aynı kişi olabilir", yanında birleştirme. Engellemez.

**Başka işlerde.** Kaynağı NDT'de, sayımlarda ve performansta olağan sayılır. Yetkinlik denetimi (Faz 2) kimliği boş kaynakçıda "bilinmiyor" der ve uyarır, "yetkisiz" deyip durdurmaz. **Yöntemi boş sertifika da bilinmiyor sayılır, uyarır**, "kapsamıyor" denmez: welder listesiyle gelen sertifikanın yöntemi yazılmamış olabilir (231. karar, `welding` 1.6.0). Dönemi olmadığı için ayrılış kuralı susar.

**Aday (welder candidate).** Aday, `status` değeri `candidate` ya da `rejected` olandır; numaranın biçimine bakılmaz. Bilgisi bekleyen atölye kaynakçısının (`A/014`) durumu **boştur**, bu yüzden aday değildir ve kaynağa yazılır.

- **Aynı tür, iki liste.** Ayrı tür seçilmedi: test ve sertifika kaydı tek bir türe bağlanır, ayrı türde aday geçince kimliği, testleri ve sertifikası yeni kayda taşınmak zorunda kalırdı. "Welders" görünümü adayları dışarıda bırakır (`where`: durum `candidate` ve `rejected` değil; boş olan kalır), "Welder candidates" yalnız onları gösterir. Welder sayan göstergeler de aynı koşulu taşır.
- **Aday, testiyle birlikte açılır.** `wpqt_request.welder` bugün de zorunlu bağdır. Test formunda "Yeni aday" denince ad ve firma yazılır; aday ile test **tek işlemde** açılır, T001'i motor verir. Var olan aday (ikinci deneme) ve numaralı kaynakçı (yeni bir WPS için) da seçilebilir.
- **Deneme numarası:** `fallback` listesinin ilk satırı. Sayaç otomatik numaranınkidir (karar 0019 §3, satırı kilitlenir), kullanılmış numarayı atlar; aynı anda açılan iki test iki ayrı numara alır. Kalıp proje ayarıdır (varsayılan `T{000}`). Kişi elle de yazabilir; aynı numara iki kez verilemez.
- **Geçince:** testin "Welder no" adımı ya da listedeki "Numara ver" düğmesi K-052'yi ve `active` durumunu tek işlemde yazar; kimlik burada zorunludur. Kişi "Welders" listesine geçer; testleri ve sertifikası aynı kayda bağlı kalır, T001 eski numarasıdır ve aramada onu bulur. Adaylık **yalnız yeni numarayla** biter (`temporary`): durumu değiştirip T001'i bırakan yazma `key_required` alır, yoksa "ayrılmış" yapılan aday onaylı listeye ve kaynağa girerdi.
- **Kalınca:** karar `fail` ise `candidate` olan kişi `rejected` olur ("Rejected") ve aday listesinde durur. Yeni test açılırsa aynı T001 ile yeniden `candidate` olur. Numaralı kaynakçının kaldığı ek test durumunu ve numarasını **değiştirmez**; bugünkü `wpqt_assign_site_no` kuralına da "yalnız adaysa" koşulu eklenir. Kurallar Faz 2'de çalışır, o güne kadar durum elle yazılır.

**Aday proje kaynağına yazılamaz.**

- Bağ alanına genel bir koşul yazılır: `"accepts": { "not": { "field": "status", "in": ["candidate", "rejected"] } }`. İki listeye ayırmak onu gereksiz kılmaz: numara elle ve Excel'den de yazılır. Seçim kutusu koşula uymayanı **hiç göstermez**; numarası yazılırsa her yolda (hücre, form, toplu, Excel) `target_not_accepted` döner ve nedeni söylenir. Test ve yeterlilik bağı bu koşulu taşımaz.
- Yalnız **yeni** bağda sorulur. Geri almada ya da çöpten dönüşte dirilen bağ ve birleştirmede taşınan bağ da yenidir: kaynağı olan `A/014`, aday olan kayda katılamaz. Tersi de kapalıdır: kaynağı olan kaynakçı aday yapılamaz.
- **Yarış:** koşulun okuduğu alanı (`status`) değiştiren yazma kaynakçıyı `for update` ile kilitler ve bağlara kilitten sonra bakar; bağı yazan `for key share` alır ve durumu kilitten sonra okur (§5'teki sıra). Olağan alan yazmasının kilidi (`for no key update`) yetmez: ikisi birbirini beklemez, ikisi de geçerdi.
- **Excel'de "aday" kutusu yoktur.** Weld log yüklemesi aday açmaz: programdaki adayın numarası ya da deneme numarası kalıbına uyan tanınmayan numara geçen satır "deneme numarası, welder no yazın" diye sorunlu gösterilir, öteki satırlar yüklenir. Kalıp firmanın gerçek numaralarıyla çakışıyorsa proje ayarından değiştirilir. Eski aday listesi "Welder candidates" sayfasından yüklenir; orada her satır adaydır.

  > **Değişti (31 Aralık 2026, karar 0034 §4a).** Proje sahibi: dosyadaki bütün bilgiler yazılır. Deneme numaralı satır artık yazılır; numara kaynakçıya bağlanmaz, hücrede uymayan metin olarak kırmızı durur ve "Tanımsızlar" listesine girer. Aday yine açılmaz. §3'teki "onaylanmazsa satırları sorunlu kalır" sözü de böyle okunur.

**İki kaydın birleştirilmesi.** Kimlik gelince kişinin zaten K-014 olduğu anlaşılabilir. "Kayıtları birleştir", **kimliği boş** kaydı (geçici numaralı, T001'li ya da listeden yüklenmiş) ötekine katar:

1. Ona giden bütün canlı bağlar (kaynak, test, yeterlilik, dönem) aynı sırada ötekine geçer; ikisini de gösteren sırasız bağ bir kez kalır.
2. Numarası, §4'teki satırıyla birlikte K-014'ün eski numarası olur ve onu bulmayı sürdürür.
3. Boşalan kayıt silinir. Boş alanlar taşınmaz, dolu olup farklı olanlar onaydan önce gösterilir.
4. **Dönemler yazılır**, yoksa bekleyen kaydın firması kendi kaynağının kaynakçısını göremez olurdu. İki kaydın firması farklıysa, dönemi olmayan her firma için firma numarasıyla bir dönem önerilir ve **yalnız iki firma arasındaki sınır tarihlidir**: öncekinin bitişi son kaynağının tarihi, sonrakinin girişi ertesi gündür. Dış uçlar boştur, bugünkü firmanın bitişi hep boş önerilir; yoksa yarınki kaynak ve geç gelen eski satırlar "dönemin dışında" kalırdı. Firma aynıysa dönem önerilmez. Kişi tarihleri görüp onaylar; örtüşme varsa düzeltmeden birleştirilmez.

- Hak **tek eylemdir** (`merge`) ve yalnız türün bütün kayıtlarını gören kişide çalışır; hazırda kaynak mühendisi ve proje yöneticisi. Taşınan bağların türlerinde ayrıca yetki sorulmaz: onları motor yazar (`by_engine`). Geri almak da yalnız bu hakkı ister.
- Tek işlemdir, geçmişe yazılır ve olağan yolla geri alınır; en çok 10.000 bağ. Döneme uymayan kaynak kalırsa reddedilir ve gösterilir. Motor tür adı bilmez.

### 4. Kullanılmış proje numarası başkasına verilmez

Türe `"key_reuse": "never"` gelir. Numara başına **tek satır** tutan küçük bir proje tablosu eklenir: `record_key_owner` (`type`, `key_match`, `record_id`), `(project_id, type, key_match)` benzersiz. Kural üç cümledir:

- **Verilen numara hep o kişinindir**, numarası değişse de kayıt silinse de. Başkası alamaz (`key_used_before`), kendisi dönebilir. Aday T001'i, bekleyen `A/014`'ü geride bırakınca da böyledir.
- Numarayı yalnız **geri alma** ve yetkilinin **"numarayı boşalt"** işlemi bırakır; ikincisi yalnız kişinin **bugünkü numarası olmayan** numarada çalışır. Yanlış yazan Ctrl+Z ya da bunu kullanır.
- Geçici numara, firma numarası düzelince kendiliğinden bırakılır: o 014 başka birinindir.

Tablo gereklidir: geçmişe bakarak karar verince, numara değişirken açılan ikinci kaynakçı 20 denemenin 20'sinde numarayı aldı.

- **Benzer yazım reddedilir:** `K014`, `K-14` ve `K-014` boruda aynıdır. Tire, boşluk ve baştaki sıfırlar atılınca başka bir numaraya eşitse `key_similar`; kişi "yine de" derse ikinci istek geçer.
- Aday ve kaynakçı aynı numara uzayındadır. Ayrı biçim gerekmez: çakışmayı eşsizlik önler, adaylığı `status` söyler.

### 5. Çalışma dönemleri

Paketin sonraki sürümüne `welder_employment` ("Çalışma dönemi") gelir: `welder`, `company`, `company_no`, `start_date`, `end_date`. Her giriş ayrı satırdır; dönemler örtüşmez. Karttaki `company`, `company_no` ve `status` bugünkü haldir; "İşten ayrıldı" ve "Yeni dönem" düğmeleri kartı ve dönemi tek işlemde yazar. Eski firma, dönem üzerinden bir yolla kaynakçıyı görmeyi sürdürür; yoksa kendi eski kaynaklarının kaynakçısı kapanırdı. Bu yolda kimlik numarası kapalıdır (`whole`); yeni firmanın adı görünür, çünkü firma alanı gizlenemez.

**Kural:** kaynak tarihi, her kaynakçının bir döneminin içinde olmalıdır. İki uç dahildir, boş uç sınırsızdır. Şemada tek satır:

```json
"within": { "date": "weld_date", "of": "welders", "periods": "welder_employment.welder", "from": "start_date", "to": "end_date" }
```

Seçenek, mod ya da ileti ayarı yoktur; uymayan **reddedilir** (`outside_period`). Bugünkü `check` kuralları kullanılmadı: yalnız adım gönderilirken çalışırlar ve dönem sonradan değişince hiç çalışmazlar.

| Değişen | Sonuç |
| --- | --- |
| Kaynağın tarihi ya da kaynakçısı | Dışarıdaysa satır reddedilir |
| Ayrılış yazıldı, geriye çekildi; giriş ileri alındı; dönem silindi | Dışarıda kalan kaynak varsa reddedilir; görünenlerden en çok 20'si ve `hasHidden` gösterilir |
| **İlk dönem eklendi** | Girişinden önce kaynağı varsa reddedilir |
| **Son dönem siliniyor** | Bitiş tarihi varsa silinemez: "dönemi yoksa sorulmaz" kuralı ayrılışı ortadan kaldırırdı |
| Hiç dönemi olmayan kaynakçı, tarihi boş kaynak | Sorulmaz |
| Aynı istekte ikisi birden, geri alma | Son hale bakılır; geri almada uymayan kayıt atlanır ve listelenir |

İleti ayrılış tarihini, dönemi gören kişiye söyler; görmeyene "çalıştığı dönemin dışında" der.

**Yarış** (denetçi gerçek göçlerle denedi: 9 kişi, 4.492 yazma, dışarıda kaynak ve kilitlenme yok):

- Kaynağın tarihini ya da kaynakçısını yazan, **bütün** kaynakçılarını `for key share` ile kilitler. Dönemi yazan, kaynakçıyı `for update` ile kilitler ve kaynaklara kilitten sonra bakar.
- **Kilitten sonra kaynağın kaynakçıları yeniden okunur;** yeni biri çıktıysa işlem baştan başlar. Eksikliği 20 saniyede bir kez göründü: testte araya girme elle kurulur.
- Dönem yazan işlem, yoğun yazmada karar 0019 §4'ün "500 ms sonra veri tabanında sıraya gir" yolunu kullanır. Yalnız deneyerek 5 ayrılışın 4'ü 5 saniyede girilemedi, sırayla 5'i de 0,7 saniyede girildi.
- 30.000 kaynağı olan kişinin ayrılışında denetim 107 ms, 1.000 kaynaklık yazmada ek yük 12 ms.

### 6. Excel

Ölçütleri `docs/05`, İş 8'dedir (firma ve kaynakçı açma, gidiş dönüş). Buraya düşen kısmı:

- Kaynakçı listesinde kimliği boş satır yazılır: proje numarası varsa onunla (§3, yükleme), yoksa firma numarasından geçici numarayla. İkisi de yoksa ya da kimliği hatalıysa yazılmaz, listelenir.
- **Projenin ortasında yükleme:** 30.000 kaynakta kaynakçı en çok birkaç yüzdür; her biri bir kez açılır, satırlar ona bağlanır. Dönemi olmayan kaynakçıda ayrılış kuralı susar. Sonradan ilk dönem eklenirken giriş tarihi boş bırakılabilir ("bilinmiyor"); dolu yazılırsa daha eski kaynakları yüzünden reddedilir (§5).
- **Firma sonradan katılırsa** bu kararda yapılacak bir şey yoktur: firma, kişisi olmasa da projede taraftır; kaynak ve kaynakçı ona baştan bağlıdır.

## Parçalar

| Parça | İçerik | Yeri |
| --- | --- | --- |
| K-0 | `id_document` kalkar, `company_no` gelir; anahtar `welder_no` olur, kaynak mühendisi ve proje yöneticisi yazar | `welding` 1.2.0 |
| K-1 | `unique` ve dizini, `checked_as`, kimlik alanları | 5-4a ile; silme ve geri alma yarısı 5-4b |
| K-2 | `record_key_owner`, benzer yazım, `also_known_by`; `party.code`, `fallback`, `needs`, `accepts`; aday listesi | 5-4b'den sonra |
| K-2b | Birleştirme | K-2 ve 5-5'ten (geri alma) sonra. **Sıkı** |
| K-3 | `welder_employment`, `within` | 5-4b'den sonra. **Sıkı** |
| Ekran ve Excel | Hücreden ekleme, testle birlikte aday açma, "Numara ver", "Eksik bilgi", öneri, birleştirme, ayrılış ve yeni dönem düğmeleri; yükleme | İş 7, İş 8 |

İlk tabloyu hiçbiri beklemez. K-1 ile K-3, yeni alanları taşıyan paket sürümüyle birlikte **ilk gerçek projeden önce** biter: kurulu proje yeni sürüme geçemez, iki kişiye verilmiş numaranın kaynakları sonradan ayrılamaz.

## Testler

- §4'ün üç cümlesi ve §5'teki tablonun her satırı bir testtir.
- Aynı kimlikle ve aynı boşalan numarayla aynı anda iki açma: biri yazılır.
- Rastgele sırayla, birkaç kişiyle yazılan kaynak ve dönemlerden sonra dönemi dışında kaynak yoktur.
- Aynı kimlik iki firma hesabında girilir: ötekinde hiçbir cevap değişmez.
- Metin iki ayrı kişiye uyunca hücre ve Excel seçmez.
- Kimliksiz kayda numara hücrede, formda ve toplu düzenlemede yazılamaz; adayda ve yüklemede yazılır. Aday hiçbir yoldan kaynağa yazılamaz, durumu boş `A/014` yazılır. Kimliksiz aday aktif yapılamaz, durumu da boşaltılamaz; ayrılmış yapılıp numara verilen kimliksiz kişi geri aktif edilemez. Kimliksiz K-014'ün ayrılışı yazılır ve numarası düzeltilir. Taşeron başka firmaya kaynakçı açamaz, açtığının adını, firma numarasını ve kimliğini sonradan değiştiremez.
- Biri kaynakçıyı kaynağa yazarken öteki durumunu aday yapar: yalnız biri geçer.
- Aynı anda açılan iki test iki ayrı deneme numarası alır; elle yazılmış T004 atlanır. Aday "Welders" listesinde, kaynağın seçim kutusunda ve sayımlarda yoktur; `A/014` vardır. T001'i bırakmadan durumu değiştirilemez. Geçince testleri aynı kayıttadır ve T001 ile bulunur; numaralı kaynakçının kaldığı test durumunu değiştirmez.
- Birleştirme, araya giren kaynak yazmasıyla aynı anda çalışır: boşalan kayda giden canlı bağ kalmaz. Geri alınınca her bağ yerine döner. İki firma da kendi kaynağının kaynakçısını görmeyi sürdürür; ertesi günün kaynağı yazılır.
- Kimlik numarası günlükte, hata iletisinde, arka plan işinin verisinde ve adreste aranır; bulunmaz.
- Depoda gerçek ya da geçerli kimlik numarası durmaz; sınama değeri çalışırken üretilir.

**Bozma:** eşsizlik yalnız önce bakılarak sorulur; silinmiş kayıt aranmaz; numara satırı kilitlenmez; silinen kaydın numarası boşalır; tarih değişince kaynakçı kilitlenmez; kilitten sonra kaynakçılar yeniden okunmaz; birleştirme yalnız görünen bağları taşır; son dönem silinir; ilk dönem eklenirken kaynaklara bakılmaz.

## Vazgeçilen seçenekler

| Seçenek | Neden |
| --- | --- |
| Numarayı şifreli saklamak, özetle tanımak, görmeyi ayrı hak yapmak ve kaydetmek (ilk taslak) | Proje sahibi: bu belgeleri kaliteyle ilgili herkes zaten görüyor, bu kadar ağır olmasına gerek yok |
| Tek "ayrılış tarihi" alanı | Dönen kişide önceki çıkışı ve eski firma numarasını silerdi |
| Kullanılmış numarayı geçmişten aramak | Yarışta numara başkasına geçiyor (denendi) |
| Kimliği gelene kadar kaynakçıyı hücreye düz metin yazmak | Kaynak kimseye bağlanmaz; sonra hangi "014" olduğu tek tek aranır |
| Numarayı boş bırakabilmek | Anahtarsız kayıt hücrede, aramada ve Excel'de gösterilemez |
| Aday için ayrı kayıt türü | Geçince kimlik, test ve sertifika yeni kayda taşınırdı; test iki ayrı türe bağlanmak zorunda kalırdı |
| Aday için ayrı numara alanı | Hücrede hangisinin yazacağı ve aramanın nereye bakacağı belirsiz |
| Firma numarasını anahtar yapmak | İki firmada aynı olabilir, boş kalabilir, firma değişince değişir |

## Bilinen sınırlar

- **Kimlik numarası silinemez.** Durduğu yerler: kaydın kendisi ve `unique_match`, değişiklik geçmişi, yüklenen Excel ve sorunlu satırlar dosyası, sertifika PDF'i, yedekler; bir de dışarı verilmiş dosyalar. Başka yere yazılmaz. Hukuki cevap isterse geçmişte yalnız bu alanın değerini "silindi" yapan dar bir yol **ileride** açılabilir; bugün yapılmaz ve `record_change` koruması kapatılmaz.
- Taşeron, bir kimlik numarasını deneyerek kişinin projede kayıtlı olduğunu öğrenebilir. Eşsizliğin sonucudur.
- Aynı kişi, kimliği gelene kadar iki firmada iki bekleyen kayıt olabilir; bunu ancak kimlik ortaya çıkarır. Pasaportla açılıp sonra TC numarasıyla yeniden açılan kişiyi yalnız §3'teki uyarı gösterir.
- Birleştirme yalnız kimliği boş kayıtta çalışır; ikisinin de kimliği doluysa elle düzeltilir.

## İleride

**Kaynakçı kartı.** Kredi kartı boyutunda, QR kodlu kart; telefonla taranınca kaynakçının profili ve sertifikaları açılır. Bugünkü tasarımda onu engelleyen ya da bugünden alan isteyen bir şey yoktur: QR rastgele bir kod taşır (kimlik ya da kaynakçı numarası değil), kart kaybolunca kod yenilenir, sayfa olağan yetkiyle açılır. Oturum açmadan bakılabilsin denirse o ayrı bir karardır. Performansın projeler arasında izlenmesi de kendi kararıyla ve hukuki görüşten sonra gelir (`avukata-sorular.md`, proje sahibinde).
