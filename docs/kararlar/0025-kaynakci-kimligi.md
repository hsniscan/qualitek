# 0025: Kaynakçının kimliği, numaraları ve çalışma dönemleri

Durum: **taslak** (23 Aralık 2026). İlk hali denetlendi, sonra proje sahibinin sözüyle sadeleşti; kalan bulgular işlendi. Kod yoktur.

## `welding` 1.2.0'a bugün girebilecekler

| Ne | Nasıl |
| --- | --- |
| `identity_type` ("Kimlik türü") | Seçim, zorunlu, varsayılan TC: TC kimlik, yabancı kimlik (Türkiye'nin verdiği), pasaport. Yeni seçim listesi `identity_types` |
| `identity_no` ("Kimlik no") | Metin, zorunlu |
| `company_no` ("Firma numarası") | Metin, isteğe bağlı |
| `id_document` | Kalkar |
| Rollerin gizli alan listeleri | `id_document` yerine iki kimlik alanı yazılır: `ndt_contractor` ve `read_only`. `subcon_quality` ve `client_qc` listesinden çıkar. `third_party`'nin görünür listesinde zaten yoktur |
| Şema eki: `"unique": ["identity_no"]` | Kayıt türünün yeni, isteğe bağlı özelliği (§1). Doğrulayıcı alanın türde bulunduğunu, düz metin ya da sayı olduğunu ve anahtarın kendisi olmadığını denetler. Şema, iki dildeki doğrulayıcı ve `docs/03` birlikte değişir |

Motor bugün kayıt yazmadığı için `unique` şimdi yalnız yazılır; uygulayan parça K-1'dir. **Sonraki paket sürümüne kalanlar:** `checked_as`, `key_reuse`, `also_known_by`, `within`, `welder_employment`.

## Bağlam

Proje sahibinin sözleri ve cevapları (23 Aralık 2026). "Müşteri" ve "işveren" derken **ana firmayı** (ana yüklenici) kasteder.

- Kaynakçı TC kimlik, yabancı kimlik ya da pasaport numarası olmadan **eklenemez**. Aynı adlı iki kişi aynı numarayı almasın, çıkıp dönen kişi yeni numara almasın.
- İki numara vardır: çalıştığı firmanın verdiği **firma numarası** ve ana firmanın kaynak mühendisinin atadığı, projede eşsiz **proje numarası**. Weld log'da proje numarası görünür. Taşeron numara atamaz.
- Aday T001 gibi bir deneme numarası alır, geçince proje numarası atanır.
- Ayrılmış kaynakçının ayrılış tarihinden sonraya kaynağı yazılamaz. Geç girilen ayrılış tarihinden sonra kaynağı varsa tarih reddedilir, kaynaklar gösterilir.
- Kimlik belgesinin PDF'i yüklenmez. Sertifikaları ana firma ve işverenin personeli zaten görür; ek koruma istenmez.
- İleride kaynakçının performansı projeler arasında izlenip ana firmalara sunulacaktır.

Sorulup cevabı gelmeyen: atölye, ana firma numara vermeden kaynağa başlayabiliyor mu? **Varsayılan hayır:** `welder_no` zorunlu anahtar kalır.

Bugün `welder_no` eşsizliği yalnız silinmemiş kayıtlar arasındadır; silinen ya da düzeltilen numara başkasına verilebilir. Kurulu proje paketin yeni sürümüne geçemez.

## Karar

### 1. Kimlik numarası olağan bir alandır

- **Projede eşsizdir** (`unique`). Karşılaştırma katlanmış yazımla yapılır (`qualitek_fold`; boşluk, tire, nokta ve eğik çizgi atılır). Motor alanın ne olduğunu bilmez: türün `unique` alanlarını tek değere çevirir ve `record.unique_match` sütununa yazar.
- **Eşsizliği veri tabanı tutar:** `(project_id, type, unique_match)` benzersiz dizini, dolu olanlarda, **silinmiş kayıtlar dahil**. Yalnız önce bakıp sonra yazmak iki kişinin aynı anda açtığı kaydı kaçırırdı. Yarışta `23505`, `key_match`'teki gibi baştan başlatır ve bu kez ön arama bulur.
- **İleti** `value_taken`. Kişi öteki kaydı görüyorsa numarası ve adı gelir: "Bu kişi kayıtlı: K-014". Görmüyorsa yalnız "Bu kişi projede kayıtlı, kaynak mühendisine başvurun".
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

- **Öneri:** proje numarası boşken firma numarası yazıldıysa ve projede boştaysa form onu önerir. Kendiliğinden yazılmaz.
- **Arama** (`also_known_by`; tablo hücresi, form ve Excel aynı kuralı kullanır): yazılan metin proje numarasında **ve** satırdaki firmanın firma numaralarında aranır. Tek kişi çıkarsa bağlanır; iki ayrı kişi çıkarsa **program seçmez**, ikisini gösterir. Excel'de kişi bir sütun için "hepsi firma numarası" diyebilir.
- Firma numarası dönemle birlikte durur (§4). Aramada kaynağın tarihindeki dönemin numarasına, dönem yoksa karttakine bakılır.

### 3. Kullanılmış proje numarası başkasına verilmez

Türe `"key_reuse": "never"` gelir. Numara başına **tek satır** tutan küçük bir proje tablosu eklenir: `record_key_owner` (`type`, `key_match`, `record_id`, `taken_at`), `(project_id, type, key_match)` benzersiz.

- Numarayı **alan** kayıt satırı ekler ya da boştaki satırı üstlenir; satır başka kayıttaysa `key_used_before`.
- Numarayı **bırakan** kayıt (numarası değişen, silinen) aynı işlemde satıra karar verir: o numarayı aldıktan sonra kendisine iş bağlanmışsa (kaynak, test, yeterlilik) satır onda **kalır**, bağlanmamışsa boşalır. Geri alınan işlemin kurduğu bağ sayılmaz.
- Geçmişe bakıp karar vermek yetmez: denetimde, numara değişirken açılan ikinci kaynakçı 20 denemenin 20'sinde numarayı aldı. Tek satır bunu veri tabanında durdurur.

| Durum | Numara |
| --- | --- |
| Yanlış yazıldı, iş girilmeden düzeltildi | Boşalır |
| O numarayla iş girildi, sonra düzeltildi | Eski sahibinde kalır |
| T001 test oldu, K-014 aldı | T001 onda kalır |
| Yanlış açılan kayıt silindi ya da yükleme geri alındı | Boşalır |
| İşi olan kaynakçı | Silinemez (`record_linked`), "Ayrıldı" olur |
| Kişi kendi eski numarasına döndü | İzinli |

- Yanlış yüklemede iş bağlanmış bir numarayı, `welder_no` yazabilen kişi nedenini yazarak boşaltabilir; kim ve neden satırda kalır.
- **Benzer yazım reddedilir:** `K014`, `K-14` ve `K-014` boruda aynıdır. Tire, boşluk ve baştaki sıfırlar atılınca başka bir numaraya eşitse `key_similar`; kişi "yine de" derse ikinci istek geçer.
- Aday ve kaynakçı aynı numara uzayındadır. Ayrı biçim gerekmez: çakışmayı eşsizlik önler, adaylığı `status` söyler.

### 4. Çalışma dönemleri

Paketin sonraki sürümüne `welder_employment` ("Çalışma dönemi") gelir: `welder`, `company`, `company_no`, `start_date`, `end_date`. Her giriş ayrı satırdır; dönemler örtüşmez. Karttaki `company`, `company_no` ve `status` bugünkü haldir; "İşten ayrıldı" ve "Yeni dönem" düğmeleri kartı ve dönemi tek işlemde yazar. Eski firma, dönem üzerinden bir yolla kaynakçıyı görmeyi sürdürür; yoksa kendi eski kaynaklarının kaynakçısı kapanırdı.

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

### 5. Excel

Kaynakçı listesi yüklemesi (bugün paketinde yoktur) İş 8 ile gelir. Kimliği boş ya da hatalı satır yazılmaz, nedeniyle listelenir; öteki satırlar yüklenir. Weld log yüklemesi kaynakçı açmaz: önce kaynakçılar yüklenir.

## Parçalar

| Parça | İçerik | Yeri |
| --- | --- | --- |
| K-0 | En baştaki tablo | `welding` 1.2.0 |
| K-1 | `unique` ve dizini, `checked_as` | 5-4a ile; silme ve geri alma yarısı 5-4b |
| K-2 | `record_key_owner`, benzer yazım, `also_known_by` | 5-4b'den sonra |
| K-3 | `welder_employment`, `within` | 5-4b'den sonra. **Sıkı** |
| Ekran ve Excel | Öneri, "bu kişi kayıtlı", ayrılış ve yeni dönem düğmeleri; yükleme | İş 7, İş 8 |

İlk tabloyu hiçbiri beklemez. K-1, K-2 ve K-3, yeni alanları taşıyan paket sürümüyle birlikte **ilk gerçek projeden önce** biter: kurulu proje yeni sürüme geçemez, iki kişiye verilmiş numaranın kaynakları sonradan ayrılamaz.

## Testler

- §3 ve §4'teki tabloların her satırı bir testtir.
- Aynı kimlikle ve aynı boşalan numarayla aynı anda iki açma: biri yazılır.
- Rastgele sırayla, birkaç kişiyle yazılan kaynak ve dönemlerden sonra dönemi dışında kaynak yoktur.
- Aynı kimlik iki firma hesabında girilir: ötekinde hiçbir cevap değişmez.
- Metin iki ayrı kişiye uyunca hücre ve Excel seçmez.
- Depoda gerçek ya da geçerli kimlik numarası durmaz; sınama değeri çalışırken üretilir.

**Bozma:** eşsizlik yalnız önce bakılarak sorulur; silinmiş kayıt aranmaz; numara satırı kilitlenmez; geri alınmış bağ iş sayılır; tarih değişince kaynakçı kilitlenmez; kilitten sonra kaynakçılar yeniden okunmaz; son dönem silinir; ilk dönem eklenirken kaynaklara bakılmaz.

## Vazgeçilen seçenekler

| Seçenek | Neden |
| --- | --- |
| Numarayı şifreli saklamak, özetle tanımak, görmeyi ayrı hak yapmak ve kaydetmek (ilk taslak) | Proje sahibi: bu belgeleri kaliteyle ilgili herkes zaten görüyor, bu kadar ağır olmasına gerek yok |
| Tek "ayrılış tarihi" alanı | Dönen kişide önceki çıkışı ve eski firma numarasını silerdi |
| Kullanılmış numarayı geçmişten aramak | Yarışta numara başkasına geçiyor (denendi) |
| Aday için ayrı numara alanı | Hücrede hangisinin yazacağı ve aramanın nereye bakacağı belirsiz |
| Firma numarasını anahtar yapmak | İki firmada aynı olabilir, boş kalabilir, firma değişince değişir |

## Bilinen sınırlar

- **Kimlik numarası değişiklik geçmişinde ve yedekte kalır.** Kişi verisinin silinmesini isterse bugünkü geçmiş tablosu buna izin vermez; ayrı bir iş gerekir.
- "Kullanılmış" yalnız bağa bakar: basılmış ya da dışa aktarılmış, ama işi olmayan numara boşalmış sayılır.
- Pasaportla açılmış kişi sonradan TC numarasıyla ikinci kez açılabilir; bunu yalnız ad benzerliği gösterir. Fark edilince kaynaklar bir kayda taşınır, öteki silinir.
- Kimliği bulunamayan, çoktan ayrılmış kaynakçının eski kaynakları yüklenirken sorunlu satır olur.

## İleride

**Kaynakçı kartı.** Kredi kartı boyutunda, QR kodlu kart; telefonla taranınca kaynakçının profili ve sertifikaları açılır. Bugünkü tasarımda onu engelleyen ya da bugünden alan isteyen bir şey yoktur: QR rastgele bir kod taşır (kimlik ya da kaynakçı numarası değil), kart kaybolunca kod yenilenir, sayfa olağan yetkiyle açılır. Oturum açmadan bakılabilsin denirse o ayrı bir karardır. Performansın projeler arasında izlenmesi de kendi kararıyla ve hukuki görüşten sonra gelir (`avukata-sorular.md`, proje sahibinde).
