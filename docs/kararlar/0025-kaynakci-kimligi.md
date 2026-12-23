# 0025: Kaynakçı kimliği, numarası ve çalışma dönemleri

Durum: **taslak, denetlenmedi** (23 Aralık 2026). Proje sahibinin cevapları ("Proje sahibine sorular") ve hukuki görüş ("Avukata sorular") beklenir. Kod yoktur.

## Bağlam

Proje sahibinin sözleri (23 Aralık 2026):

- İleride kaynakçının hangi şantiyede olursa olsun genel performansı izlenecek ve müşterilere sunulacak. Eklenen her kaynakçı TC kimlik numarasıyla takip edilmeli; sistem ona, müşterinin göremediği, kimlik numarasına bağlı eşsiz bir kod atamalı.
- Projede bir numara bir kaynakçıya aittir ve eşsizdir. Numara kimliğe bağlanmalı: aynı adlı iki kaynakçı aynı numarayı almasın, çıkıp dönen kaynakçı yeni numara almasın.
- Kaynakçı numarasını işveren verir, taşeron vermez. Kaynakçı taşeronda ya da ana firmada olabilir. "İşveren" kim sorusunun cevabı: numarayı **kaynak mühendisi** atar (ana yüklenicinin kişisi).
- Ayrılmış kaynakçı kaynağa yazılabilir, ama kaynak tarihi ayrılış tarihinden sonra olmamalıdır.
- Aday numara almaz; müşterinin belirlediği bir deneme numarası (T001 gibi) alır, geçerse kaynakçı numarası verilir.

**Bugün olanlar (dosyada doğrulandı):**

- Kaynakçının anahtarı `welder_no`'dur, zorunludur ve `key_history` taşır (`welding` 1.2.0, 93. karar). Eşsizlik yalnız silinmemiş kayıtlar arasındadır.
- `record_change` değiştirilemez ve silinemez: oraya yazılan bir kimlik numarası sonsuza kadar durur. Uygulama rolü onu projede okuyabilir, yedek paketi onu müşteriye verir.
- `welder.id_document` ("Kimlik belgesi", PDF) kimlik numarasını **düz metin olarak** taşır. Dosya yükleme henüz yoktur (5-7).
- `import_run.file_id` yüklenen Excel'i saklar, "sorunlu satırlar" dosyası geri verilir (İş 8). İkisi de kimlik sütununu taşırdı.
- Kurulu proje paketin yeni sürümüne geçemez (bekleme listesi). İlk gerçek projenin kurulduğu sürümde olmayan alan oraya kendiliğinden gelmez.
- Kurallar (`rules`) Faz 2'de çalışır, üstelik yalnız adım gönderilirken: tabloda ya da Excel'de yazılan tarihi durdurmazlar.
- 23. karar ("TC kimlik numarası toplanmaz") programı kullanan firma hesabı içindir, kaynakçıyı ilgilendirmez.

## Karar

### 1. Kimlik numarası saklanmaz, yalnız anahtarlı özeti saklanır

Kişi numarayı yazar; sunucu ondan geri çevrilemeyen bir özet üretir ve numarayı unutur. Numara veri tabanına **hiç gitmez**, bu yüzden geçmişe, yedeğe, aramaya ve veri tabanı günlüğüne de giremez.

**Neden anahtarlı.** On bir haneli numaranın en çok 900 milyon geçerli değeri vardır; anahtarsız özet (SHA-256) bütün değerler denenerek dakikalar içinde açılır. Özet bu yüzden HMAC-SHA256'dır ve anahtarı yalnız sunucu ortamında durur (`IDENTITY_KEY`). Veri tabanını ya da yedeği ele geçiren, anahtar olmadan numarayı bulamaz. Sunucunun kendisini ele geçiren bulabilir; bu sınır saklanır, gizlenmez.

**Özetin girdisi değişmez.** Biçim ilk gerçek kimlikten önce kesinleşir, çünkü numara elde olmadığı için sonradan yeniden hesaplanamaz: `id1|<tür>|<ülke>|<numara>`. Numara NFKC ile sadeleşir, boşluk, tire, nokta ve eğik çizgi atılır, ASCII harf büyütülür; kalan karakter `A-Z0-9` değilse reddedilir. Biçim, sınama değerleriyle dondurulur.

| Tür | Denetim |
| --- | --- |
| `tr_id` | 11 hane, ilki sıfır değil, son iki hane denetim basamağı. 99 ile başlayan yabancı kimlik numarası da budur. Hatalıysa `identity_invalid` |
| `passport` | Ülke (ISO 3166, iki harf) zorunlu, 5 ile 20 karakter. Denetim basamağı yoktur |
| `foreign_id` | Başka ülkenin kimlik numarası; ülke zorunlu |

Denetim basamağı yazım hatasını yakalar, numaranın o kişiye ait olduğunu göstermez. Resmî doğrulama hizmeti bu kararda yoktur.

**Bir kayıtta birden çok kimlik olabilir.** Pasaport yenilenince numarası değişir, yabancı kaynakçı sonradan 11 haneli numara alabilir: yenisi eklenir, eskisi yerinde kalır ve ikisi de kaydı bulur.

**İki özet, iki amaç:**

| Özet | Ne için | Ne zaman yazılır |
| --- | --- | --- |
| `project_tag` | Projede aynı kişiyi bulmak | Her zaman. Girdisine projenin rastgele kimlik alanı (`identity_space`) katılır: aynı kişinin iki projedeki değeri farklıdır, iki müşterinin verisi yan yana konsa da eşleşmez |
| `person_tag` | İleride kişiyi projeler arasında birleştirmek. **Proje sahibinin istediği gizli eşsiz kod budur** | Yalnız kurulumun ayarı açıksa (`IDENTITY_ACROSS_PROJECTS`). **Kapalı gelir**, hukuki görüşten sonra açılır |

İkisi ayrıdır, çünkü hukuki dayanakları ayrı olabilir. Cevap "hayır" olursa ikinci sütun boş kalır, birinci işini sürdürür. Bedeli: ayar kapalıyken girilen kaynakçının kodu sonradan üretilemez, numarası yeniden girilir. Bu yüzden görüş **ilk gerçek projeden önce** alınmalıdır.

**Anahtarın kaybı ve değişmesi:**

- Kaybolursa eski özetler hiçbir numarayla eşleşmez. Anahtar, yedeklerden **ayrı bir yerde** saklanır; yedeğin yanına konursa koruma kalkar.
- Yeni sunucuya yanlış anahtar yazılması sessiz bir hatadır: her numara "yeni kişi" görünürdü. Veri tabanında anahtarın denetim değeri durur (sabit bir metnin özeti). Tutmuyorsa sunucu açılır ve günlüğe yazar, ama kimlik yazma ve sorma 503 `identity_unavailable` verir.
- Değiştirmek için numara gerekmez: eski özetin üstüne yeni anahtarla bir özet daha alınır, satır kaç kat olduğunu taşır (`key_no`). Aramada numaradan başlayıp aynı katlar uygulanır; eski anahtar da saklanır. İş, sunucu durmuşken bir komutla yapılır.
- `APP_SECRET` kullanılmaz: onu değiştirmek bugün zararsızdır, kimlik anahtarını değiştirmek değildir.
- Müşterinin kendi sunucusundaki kurulumun anahtarı ayrıdır; oradaki kişiler buradakilerle birleştirilemez.

### 2. Nerede durur

Motora genel bir alan tipi gelir, kaynakçı adı motorda geçmez:

```json
"identity": { "type": "identity", "many": true, "schemes": ["tr_id", "passport", "foreign_id"] }
```

Kaydın `data` değeri, dosya alanında olduğu gibi yalnız **satır kimliklerini** taşır; asıl satır ayrı tablodadır. Geçmişe, geri almaya ve cevaplara giren yalnız bu rastgele kimliklerdir. Geçmişin biçimi (karar 0019 §5) değişmez.

Yeni proje tablosu `record_identity`: `account_id`, `project_id`, `record_id`, `record_type`, `field`, `scheme`, `project_tag`, `person_tag`, `key_no`, `created_at`, `created_by`, `ended_at`, `ended_by`, `erased_at`.

- Satır güvenliği açıktır ve yalıtım testine girer (kural 3).
- `(project_id, record_type, field, project_tag)` bitmemiş satırlarda benzersizdir: aynı kişinin ikinci kaydını, yarışta bile veri tabanı durdurur.
- **Uygulama rolü iki özet sütununu okuyamaz.** "Bu özet bu projede kimde" sorusunu kapsamdaki projeyle sınırlı dar bir işlev cevaplar.
- Ülke saklanmaz (yalnız özetin girdisidir), tür saklanır.
- Kayıt silinince satır, bağlar gibi biter; geri gelince dirilir (o kimlik bu arada başka kayda yazılmışsa `identity_taken`).

**Numara yolda.** Gövdeden okunur okunmaz, başka hiçbir kod görmeden özete çevrilir ve markalı bir değere konur (`NameablePerson` gibi özel alanlı sınıf; JSON'u ve yazdırılmış hali boştur). Motor numarayı hiç almaz. Adreste, günlükte, hata iletisinde, tarayıcı deposunda, "geri al" yığınında yer almaz. Yapay zekâya gönderilen veriye kimlik alanı hiç girmez.

### 3. Yanlış girilen numara

- Yetkili kişi yanlışı kaldırır ve doğrusunu ekler. "Yanlış girildi" denilen satırın özetleri **o anda silinir** (`erased_at`): başka birinin numarası olabilir. Satır ve geçmişi kalır.
- Bu değişiklik geri alınamaz; geri alma o alanı `identity_erased` koduyla atlar.
- Doğru numara başka bir kayda aitse iki kayıt aynı kişidir: `identity_taken`, öteki kaydı gösterir. Kaynaklar toplu düzenlemeyle ona taşınır, fazlası silinir. Tek tuşla birleştirme bekleme listesine yazılır.

### 4. Kim ne görür

**Numarayı kimse geri okuyamaz.** Alanı gören kişi yalnız "TC kimlik no girilmiş, tarih, giren" görür. Elindeki numarayı yazıp "bu kaydın numarası mı" diye sorabilir.

| Rol | Kimlik alanı |
| --- | --- |
| Kaynak mühendisi, proje yöneticisi | Girer, kaldırır, doğrular |
| Öteki ana yüklenici rolleri | Yalnız var mı yok mu |
| Taşeron, muayene ve NDT firması, işveren, salt okuyan | Alan gizli |

Roller "Roller" ekranından değişir. Süzgeçte yalnız "girilmiş" ve "girilmemiş" sorulur; sıralanmaz, aranmaz, dışa aktarmada "var" ya da "yok" yazar.

**Sorma sınırı.** Doğrulama ve reddedilen giriş kişi başına saatte 60 ile sınırlıdır; yoksa numara denenerek bulunurdu. Excel yüklemesi tek istek sayılır ve `import` yetkisi ister.

### 5. Projede aynı kişi

- Aynı kimlikle ikinci kayıt açılmaz: `identity_taken`. Kişi öteki kaydı görüyorsa numarası, adı ve bağlantısı gelir: "Bu kişi kayıtlı: K-014. Yeni dönem ekleyin."
- Görmüyorsa yalnız "Bu kişi projede zaten kayıtlı, kaynak mühendisine başvurun" yazar; ad, numara ve firma söylenmez. Kişinin projede bulunduğu böylece belli olur. Kabul edilir, çünkü soran kimlik numarasını biliyordur; hazır rollerde kaynakçı açan herkes zaten hepsini görür.
- Aynı adlı başka kaynakçı varsa uyarı çıkar, engellemez.
- **Kimlik eksikse kayıt açılır, uyarır** (`identity_missing`) ve "Kimliği girilmemiş" süzgecinde kalır. Zorunlu olsaydı elinde yalnız ad ve numara bulunan kişi 200 kaynakçısını yükleyemez ya da uydurma numara yazardı.

**Müşteriler arası.** Hiçbir işlev, cevap ya da benzersizlik kuralı başka projeye bakmaz: girilen numaranın başka müşteride bulunup bulunmadığı ne sözle ne hata koduyla belli olur. Bu işte kural 3'ün istisnası **yoktur**; yalnız ileride birleştirmeye yarayacak bir sütun yazılır ve uygulama onu okuyamaz. Birleştiren iş kendi kararıyla, kendi dar işleviyle ve hukuki dayanağı yazılı kişilerle sınırlı gelir. O güne kadar müşterilere performans gösterilmez.

### 6. Numara

Numara `welder_no` anahtarıdır; adayda T001, testi geçince K-014. Kimlik numaraya değil kayda bağlıdır: numara değişse de kişi aynıdır. Çıkıp dönen kişi kimliğiyle bulunur ve numarasını korur.

**Numarayı kaynak mühendisi atar**, deneme numarasını da. Hak `welder_no` alanının `editable_by` listesidir ve "Roller" ekranından başka role verilebilir. `welding` 1.2.0'da listede proje yöneticisi de vardır: numara zorunlu anahtar olduğu için onu yazamayan rol kaynakçı açamazdı. Taşeron numara yazamaz.

**Kullanılmış numara başkasına verilmez.** Bugünkü eşsizlik bunu sağlamaz: silinen ya da numarası düzeltilen kaynakçının eski numarası boşta görünür. Türe genel bir özellik gelir: `"key_reuse": "never"`. Yeni numara, aynı türün silinmiş kayıtlarında ve `record_key_history` içinde de aranır; bulunursa ve **kullanılmışsa** `key_used_before` ile reddedilir.

"Kullanılmış" şudur: kayıt o numarayı taşırken ona başka bir kayıttan bağ kurulmuştur (kaynak, test talebi, yeterlilik). Geri alınmış işlemin kurduğu bağ sayılmaz.

| Durum | Eski numara |
| --- | --- |
| K-041 yerine K-014 yazıldı, hemen düzeltildi, arada iş girilmedi | Serbest |
| Yanlış numarayla kaynak girildi, sonra düzeltildi | Kapalı: çıktılarda ve boruda o numara durur |
| Aday T001 test oldu, K-014 aldı ya da kaldı | T001 kapalı; yeni aday T002 alır |
| Kaynakçı yanlışlıkla açıldı, işi yok, silindi | Serbest |
| İşi olan kaynakçı | Silinemez (`record_linked`), "Ayrıldı" olur; numarası onda kalır |
| Yükleme bütün olarak geri alındı | Serbest |
| Kişi kendi eski numarasına döndü | İzinli |

- **Yanlış yüklenmiş numarayı açmak gerekebilir:** K-041'le 500 kaynak yanlış kişiye yazıldıysa asıl sahibi numarasını alamazdı. Numarayı yazabilen kişi, nedenini yazarak o numarayı serbest bırakır (`key_release`, yalnız ekleme alan küçük tablo). Kim ve neden açtığı kalır.
- Ret, görünmeyen kayıtta yalnız "bu numara daha önce kullanılmış" der. Excel'de sorunlu satırdır.
- `record_key_history` satırını anahtar değişince motor zaten yazar. Karşılaştırma `key_match` gibi katlanır; eski tabloya üretilen sütun ve dizin gelir. Geçmiş yalnız numara bulununca sorulur, olağan yazma yavaşlamaz.
- Bu kural karar 0019 §3'ün "eski anahtarın bugün başka kayda ait olması hata değildir" cümlesini **yalnız bu özelliği taşıyan türde** değiştirir. WPS ve kaynak numarasında bugünkü davranış kalır.

**Aday ve kaynakçı aynı numara uzayındadır, ayrılması gerekmez.** Tek alan ve tek eşsizlik, iki kişinin aynı numarayı taşımasını zaten engeller; iki alan olsaydı hücrede hangisinin yazacağı belirsiz kalırdı. Kişinin aday olduğunu numaranın biçimi değil `status` söyler; numaraya bakan kural yazılmaz. Biçim iki iş için yararlıdır ve **isteğe bağlı** proje ayarıdır:

- Kalıp (`T{000}`, `K-{000}`; otomatik numaranın yazımı, düzenli ifade değil) sıradaki boş numarayı önerir, uymayan numarada uyarır, engellemez. Müşterinin düzeni "yalnız sayı" da olabilir.
- **Benzer numara uyarısı.** `K-014`, `K014` ve `K-14` programda üç ayrı numaradır, boruda aynı görünür. Tire, boşluk ve baştaki sıfırlar atılınca başka bir numarayla aynıysa uyarır.

Aday üretim kaynağına yazılamaz: bunu bugün `check_welder_active` söyler ve Faz 2'de çalışır.

### 7. Çalışma dönemleri

Pakete `welder_employment` türü gelir: `welder` (bağ, zorunlu), `company` (firma, zorunlu), `start_date`, `end_date`, `note`. Giriş ve çıkış yeni satırdır; eskisi değişmez. Tek "ayrılış tarihi" alanı seçilmedi: dönen kişide önceki çıkışı silerdi.

- `start_date` boş olabilir (bilinmiyor). `end_date` boşsa dönem sürüyor.
- Aynı kişinin iki dönemi örtüşemez, sürmekte olan en çok bir dönemi vardır. Firma değişikliği: eskisi biter, yenisi açılır, numara kalır.
- `welder.company` ve `status` bugünkü hali söyler. İki yerde iki doğru olmaması için "Ayrıldı", "Yeniden girdi" ve "Firma değiştirdi" tek işlemde dönemle birlikte yazan komutlardır. Faz 2'de ikisi dönemden hesaplanır.
- **Eski firma kendi kaynaklarının kaynakçısını görmeyi sürdürür:** türe `welder_employment.welder` üzerinden, `company` ile yol eklenir. Yoksa kaynakçı firma değiştirince eski taşeronun kaynaklarındaki kaynakçı hücresi "görmeye yetkiniz yok" olurdu. Bedeli: firma alanı gizlenemediği için yeni firmasını da görür. Yeterlilikleri açılmaz.

**Kural: kaynak tarihi, kaynakçının bir döneminin içinde olmalıdır.** Genel biçimiyle, motorun yeni kural türü:

```json
{ "id": "weld_within_employment", "record_type": "weld",
  "within": { "date": "weld_date", "of": "welders",
              "periods": "welder_employment.welder", "from": "start_date", "to": "end_date" },
  "else": "block",
  "message": { "tr": "Kaynak tarihi, kaynakçının çalıştığı dönemin dışında." } }
```

Aynı biçim cihazın kalibrasyon süresi ve belgenin geçerliliği için de kullanılır. Adım kuralı değildir: **yazıcının içinde**, her yolda (hücre, form, toplu, Excel, geri alma) çalışır.

| Ne değişir | Ne olur |
| --- | --- |
| Kaynak tarihi ya da kaynakçısı | Dönem dışındaysa satır `outside_period` alır. İleti kaynakçıyı ve ayrılış tarihini söyler |
| Ayrılış geriye çekilir, dönem silinir, giriş ileri alınır | Dışarıda kalan kaynak varsa **ret**; görünenlerden en çok 20'si ve `hasHidden` döner. Önce kaynaklar düzeltilir. Uyarıyla geçilseydi kural sessizce bozulurdu |
| İkisi aynı istekte | Son hale bakılır |
| Geri alma kuralı bozacaksa | O kayıt atlanır ve listelenir |

- Ayrıldığı gün dahildir. Kaynak tarihi boşsa sorulmaz.
- **Hiç dönemi olmayan kaynakçıda sorulmaz**, yoksa yalnız adı ve numarası yüklenen kaynakçılarla weld log girilemezdi. Ayrılmış kişinin dönemi olmak zorundadır: "Ayrıldı" komutu tarih ister.
- **Yarış:** kaynağı yazan, tarihi değiştirirken kaynakçılarını da `for key share` ile kilitler; dönemi yazan kaynakçıyı `for update` ile kilitler ve kaynaklara kilitten sonra bakar. `app_lock_records` ikisini de bugün yapar.

### 8. Excel

- 200 kaynakçı tek dosyadan yüklenir: numara, ad, firma; isteğe bağlı kimlik, giriş ve çıkış tarihi. Kimliği hatalı satır sorunludur, boş olan uyarıyla yazılır.
- **Yüklenen dosya kimlik sütunuyla saklanmaz.** Sunucu dosyayı bellekte okur, kimlik sütununu özete çevirir ve hücreleri boşaltılmış kopyayı saklar. Sorunlu satırlar dosyasında kimlik yerine satır numarası ve neden yazar. Analiz ile onay arasında da yalnız özet durur.
- **Eşlenmemiş sütun da taranır.** Değerlerinin çoğu denetim basamağı tutan 11 haneli sayı olan sütun metin alanına eşlenemez, kimlik alanı önerilir. Yoksa "Excel'den tablo kurma" (İş 8b) "TC NO" sütununu olağan metin alanı yapar ve bütün numaraları geçmişe yazardı.
- Tek tek yazılan metinde (açıklama gibi) böyle bir sayı uyarı verir, engellemez: rastgele 11 haneli sayının yaklaşık yüzde biri denetimden geçer.

### 9. Kimlik belgesi (PDF)

Belgenin içinde numara, fotoğraf ve doğum bilgisi vardır; o alan durdukça §1'in koruması anlamsızdır. Öneri: `id_document` hazır paketten **kalkar**. Bugün yükleme olmadığı için hiçbir veri kaybolmaz. Yeterlilik sertifikasında kimlik numarası yazıyor olabilir; sertifika iş için gereklidir ve kalır, bu soru avukat listesindedir.

### 10. Yedek ve geri yükleme (İş 9)

- Müşterinin indirdiği paket `project_tag` ile `identity_space` taşır: anahtarsız bir işe yaramaz. `person_tag` pakete **girmez**; aynı kişi iki müşterinin paketinde eşleştirilemesin. Bu yüzden geri yüklenen projede boş gelir; aynı kurulumda asıl satır hâlâ duruyorsa sunucu onu satır kimliğinden kendisi tamamlar.
- Aynı kuruluma geri yüklenince özetler çalışır. Başka kurulumda anahtar farklıdır: denetim değeri bunu söyler, kimlikler "yeniden girilmeli" görünür.

### 11. Kişisel veri: tasarımın mümkün kılması gerekenler

Bu bölüm hukuki görüş değildir; hangi işlemin yapılabilir olması gerektiğini söyler.

| Gereken | Nasıl |
| --- | --- |
| Amaç ayrımı | Projede tanıma ve projeler arası izleme iki ayrı özet, iki ayrı ayardır |
| Aydınlatma kaydı | Kaynakçıda: metnin sürümü, tarihi, kim kaydetti. Metni avukat verir |
| Açık rıza (projeler arası izleme için gerekirse) | Kişi başına ayrı kayıt, geri alınabilir. Geri alınınca `person_tag` boşalır |
| "Hakkımda ne var" isteği | Kaynakçının bütün verisini veren çıktı |
| Silme ya da anonimleştirme | Aşağıda |
| Saklama süresi | Proje ayarı; süresi dolanı listeler, kendiliğinden silmez |
| Erişimin izi | Doğrulama sorusu günlüğe kişi ve sonuçla yazılır, numara yazılmaz |

**"Satır silinmez" ile silme isteği.** Davetlinin e-postasında seçilen yol izlenir (karar 0013 §2): satır kalır, içeriği boşalır. Ad yerine "Adı silinmiş kaynakçı" yazar, özetler silinir, dosyası kaldırılır, numarası (K-014) ve kaynaklarıyla bağı kalır; böylece kaynağın izlenebilirliği bozulmaz. Geçmişteki eski ad da boşalmalıdır. `record_change` bugün hiçbir değişikliğe izin vermez; bunu yalnız bu iş için açan, yaptığını kaydeden dar bir işlev gerekir. Sonradan yazılabilir, çünkü adın hangi alanda durduğu tanımdan bellidir. Kimlik numarası için gerekmez: geçmişte hiç yoktur. Eski yedeklerde ad, yedeğin ömrü kadar kalır.

## Proje sahibine sorular

1. **Girilen kimlik numarası sonradan ekranda görülebilsin mi?** A: Hayır, kimse göremez; elinizdeki numarayı yazıp "bu mu" diye sorabilirsiniz. B: Son iki hanesi görünür. C: Yetkili kişi tamamını görür, programın bastığı belgeye de yazılabilir. *Önerim A:* çalınabilecek bir liste oluşmaz. C'yi sonradan istemek bütün numaraları yeniden girmek demektir.
2. **Kimlik numarası olmadan kaynakçı açılabilsin mi?** A: Açılır, program uyarır ve eksikleri listeler. B: Açılmaz. *Önerim A:* Excel'den 200 kaynakçı yükleyen kişinin elinde numaralar olmayabilir.
3. **Kimlik belgesinin PDF'i programda dursun mu?** A: Durmasın. B: Dursun, yalnız kaynak mühendisi açsın. *Önerim A.*
4. **Taşeron kendi kaynakçısının adını ve kimlik numarasını programa kendisi yazabilsin mi?** (Numarayı her durumda kaynak mühendisi atar.) A: Şimdilik hayır, hepsini ana yüklenici girer. B: Taşeron aday olarak yazar. *Önerim A;* B, kimlik listesinin e-postayla gezmesini önler ve sonra eklenebilir.
5. **Ayrılış tarihi geç girildi ve o tarihten sonra kaynağı var. Program ne yapsın?** A: Tarihi kabul etmez, o kaynakları gösterir. B: Kabul eder, o kaynakları hatalı işaretler. *Önerim A.*
6. **İşe girişinden önceki tarihe kaynak yazılabilsin mi?** A: Yazılamaz (giriş tarihi girilmişse). B: Yalnız uyarır. *Önerim A.*
7. **Kaynakçı başka taşerona geçince eski taşeron kendi kaynaklarında onun adını ve numarasını görmeyi sürdürsün mü?** A: Evet; yeni firmasını da görür. B: Hayır. *Önerim A.*

## Avukata sorular

1. Kaynakçının kimlik numarasını işlemenin dayanağı nedir (sözleşme, hukuki yükümlülük, meşru menfaat, açık rıza)? Projede tanıma ile projeler arası izleme için cevap ayrı mı?
2. Yalnız anahtarlı özet saklamak kişisel veri işlemek sayılır mı? Numarayı bir an alıp saklamamak yükümlülüğü azaltır mı?
3. Performansı projeler arasında izleyip **başka müşterilere** göstermek mümkün mü; hangi koşulla? Profil çıkarma ya da çalışan aleyhine sonuç doğuran karar sayılır mı? Kaynakçı itiraz edebilir mi?
4. İşçinin işverenine verdiği rıza özgür iradeyle verilmiş sayılır mı? Sayılmazsa 3. soru için başka yol var mı?
5. Bugünden `person_tag` yazmak "ileride lazım olur" diye veri toplamak mı olur? Hangi tarihten ve hangi belgeden sonra yazılabilir?
6. Veri sorumlusu kim: ana yüklenici mi, taşeron mu, Qualitek mi? Projeler arası izlemede Qualitek kendi adına sorumlu olur mu? Müşteriyle hangi sözleşme, hangi sicil kaydı gerekir?
7. Aydınlatma metnini kim, ne zaman, hangi dilde verir? Yabancı kaynakçıda ne değişir? Kâğıtta imzalanırsa programa ne kaydedilmeli?
8. Silme isteğinde kalite kayıtlarındaki numara ve kaynakçı bağı kalabilir mi? Adı da saklamak zorunlu mu, ne kadar süre?
9. Testi geçemeyen, sahada hiç çalışmamış adayın verisi ne kadar saklanabilir?
10. Silinen verinin eski yedeklerde kalması kabul edilir mi, en çok ne kadar?
11. Kimlik belgesi kopyası tutmak gerekli ya da uygun mu? Yeterlilik sertifikasında yazan numara ve fotoğraf için ne yapılmalı?
12. Sunucu yurt dışındaysa ya da yabancı müşterinin projesiyse ne eklenir? Avrupa'daki proje için ek koşul var mı?
13. Veri sızarsa kime, ne kadar sürede bildirilir; program hangi bilgiyi hazır tutmalı?

## Parçalar

İlk tabloyu (İş 6) hiçbiri beklemez: weld log kaynakçıyı numarasıyla gösterir.

| Parça | İçerik | Yeri |
| --- | --- | --- |
| **K-0 Şimdi atılacak küçük adım** | `welding`'in çıkmamış sürümünden `id_document` kalkar (3. sorunun cevabıyla). Şemaya `identity` tipi ayrılır; `drawing` gibi yazması `not_supported` | Sıradaki paket sürümü |
| **K-1 Kimlik alanı** | Özet, denetim basamağı, `record_identity`, dar işlev, markalı değer, anahtar denetimi, sorma sınırı; `identity_taken` | 5-4a ve 5-4b'den sonra. **Sıkı** |
| **K-2 Numara** | `key_reuse: "never"`, `key_release`, benzer numara uyarısı | 5-4b'den sonra |
| **K-3 Dönemler** | `welder_employment`, eski firma yolu, `within` kuralı ve kilidi | 5-4b'den sonra. **Sıkı** |
| **K-4 Ekran** | Kaynakçı formunda kimlik kutusu, "zaten kayıtlı", ayrıldı ve yeniden girdi komutları, eksik listesi | İş 7 |
| **K-5 Excel** | §8 | İş 8, onun ölçütü olarak |
| **K-6 Kişisel veri** | Aydınlatma kaydı, anonimleştirme, veri çıktısı, saklama süresi | İlk gerçek kullanıcıdan önce |
| Sonra | Projeler arası birleştirme ve gösterim; kayıt birleştirme | Kendi kararı, hukuki görüşten sonra |

**İlk gerçek projeden önce şart olanlar**, çünkü sonradan düzeltilemez:

1. Hiçbir yerde düz kimlik numarası yazılmaması (K-0, K-1, K-5). Yazılmış geçmiş geri alınmaz, yedeğe geçer.
2. Özetin biçimi, anahtarı ve saklandığı yer (K-1).
3. `person_tag` kararı: kapalıyken girilen kişi yeniden sorulur (avukat, 3 ile 5).
4. Paketin kimlik alanını ve dönemi taşıması: kurulu proje yeni sürüme geçemez.
5. Numaranın yeniden verilmemesi (K-2): iki kişinin aynı numarayla girdiği kaynaklar sonradan ayrılamaz.
6. Aydınlatma kaydı ve silme yolu (K-6).

## Testler

- **Sızıntı (kanarya):** sınama numarası her yoldan girilir (açma, güncelleme, toplu, Excel, doğrulama, hata, tekrar istek); veri tabanının bütün tablolarında, günlükte, cevaplarda, yedekte ve saklanan dosyada aranır. Hiçbirinde bulunmaz.
- **Yalıtım:** aynı kimlik iki müşteride girilir; cevaplar başka müşteride hiç yokmuş gibi aynıdır. Uygulama rolü özet sütunlarını okuyamaz. Aynı kişinin iki projedeki `project_tag` değeri farklıdır.
- Aynı kimlikle aynı anda iki açma: biri yazılır, öteki `identity_taken` alır. Yanlış anahtarla açılan sunucu kimlik yazmaz. Anahtar değiştikten sonra eski kişi yine bulunur.
- §6 ve §7'deki tabloların her satırı bir testtir. Rastgele sırayla yazılan kaynak ve dönemlerden sonra dönemi dışında kaynak yoktur; iki yön aynı anda yazılırken de.
- Depoda denetim basamağı tutan 11 haneli sayı aranır, bulunursa test düşer. Sınama değerleri çalışırken üretilir.

**Bozma testleri:** numara özetten önce günlüğe ya da hataya yazılır; anahtarsız özet kullanılır; `project_tag` projeye bağlı olmaz; "başka projede var" cevabı farklı çıkar; yanlış numaranın özeti silinmez; Excel'in asıl dosyası saklanır; silinmiş ya da eski numara aranmaz; geri alınmış işlemin bağı "kullanılmış" sayılır; dönem değişince kaynaklara bakılmaz; bakılır ama kaynakçı kilitlenmez.

## Vazgeçilen seçenekler

| Seçenek | Neden |
| --- | --- |
| Numarayı şifreli saklamak | Anahtarı elinde tutan sunucu hepsini açabilir: ad ve kimlik numaralarının listesi oluşur. İstenen iş (aynı kişiyi tanımak) için gerekmez. 1. sorunun C cevabı bunu getirir |
| Anahtarsız ya da yavaş özet (argon2) | Tuzlu özetle arama yapılamaz; tuzsuzu 900 milyon değer denenerek açılır |
| Bütün müşterilerin kişilerini tutan ortak tablo, şimdi | Kural 3'ün istisnasını kullanılmayan bir özellik için açardı. `person_tag` yazılmışsa sonradan kurulabilir |
| Son haneleri saklamak | Yazım hatasını denetim basamağı, kimliği doğrulama sorusu yakalar; adla birlikte kişiyi ele veren bir parçadır |
| Aday ve kaynakçı için iki numara alanı | Hücrede hangisinin yazacağı ve aramanın nereye bakacağı belirsiz; eşsizlik ikiye bölünür |
| Kullanılmış numarada yalnız uyarı | Proje sahibinin sözü kesindir; Excel yüklemesinde uyarı okunmaz |
| Dönemi tablo alanı yapmak | Yetki yolu ve kural bağdan geçer; tablo satırına bağ kurulamaz |
| Dönem kuralını adım kuralı olarak yazmak (`related`) | Yalnız adım gönderilirken çalışır; ayrılış sonradan değişince hiç çalışmaz |

## Bilinen sınırlar

- Yanlış kişinin geçerli numarası girilirse program bilemez.
- Aynı kişi bir projede pasaportla, ötekinde 11 haneli numarayla girilirse projeler arasında kendiliğinden eşleşmez.
- Sunucuyu (anahtarıyla) ele geçiren, özetleri deneyerek numaraları bulabilir.
- Kimliği girilmemiş kaynakçı iki kez açılabilir; bunu yalnız aynı ad uyarısı yakalar.
- Serbest metne ve fotoğrafa yazılan kimlik numarası engellenemez.
- Ülkesi yanlış seçilen pasaport başka bir kişi sayılır.

## Bu karar onaylanınca güncellenecekler

`docs/03` (alan tipi, `key_reuse`, `within`), `docs/04` (iki tablo, `import_run` dosyası), `docs/05` (İş 5, 7, 8, 8b, 9 ölçütleri), karar 0019 §3 ve §5 (eski anahtar; yeni alan tipi), `docs/acik-kararlar.md` (yedi soru), `docs/bekleme-listesi.md` (birleştirme, projeler arası gösterim), `docs/sozluk.md` (özet, anahtarlı özet, dönem), `CLAUDE.md`.
