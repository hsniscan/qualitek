# Faz 1 iş listesi: motor çekirdeği

Faz 1'in teslimi: boş bir projede boru paketi yüklenir, weld log tablosu Excel gibi doldurulur ve düzenlenir, her değişiklik geçmişe yazılır ve geri alınabilir, veri Excel'e alınıp Excel'den yüklenir.

Geçiş ölçütü: uydurma 5.000 satırlık bir weld log dosyası, NDT sonuç sütunları hariç, kayıpsız yüklenir (geçmiş NDT sonuçları Faz 2'de NDT raporlarıyla gelir; karar 0005), tabloda toplu düzenlenir, bir toplu işlem geri alınır ve sonuç Excel'e aktarılır.

Faz 1'de **yok**: iş akışları ve onaylar, kurallar, göstergeler ve panolar, belge şablonları, yapay zekâ, bakiye, 3D. Bunlar sonraki fazlardır; tabloları ve şemadaki yerleri hazır olsa da kodlanmaz.

İşler sırayla yapılır. Her işin başında ilgili doküman bölümü okunur.

---

## İş 0: Depo iskeleti

Oku: `CLAUDE.md`.

- Tek depoda çalışma alanları: `apps/web`, `apps/api`, `libs/definition`, `libs/engine`, `db/migrations`.
- Docker Compose ile PostgreSQL; tek komutla yerel kurulum.
- Biçimlendirme, tip denetimi, test çalıştırıcı ve bunları koşan sürekli tümleştirme iş akışı.

Kabul:
- [ ] Temiz bir makinede belgelenmiş üç komutla uygulama açılır ve boş bir "çalışıyor" sayfası görünür.
- [ ] Test komutu çalışır ve en az bir örnek test geçer.
- [ ] `README.md` kurulumu ve komutları anlatır.

## İş 1: Tanım paketi

Oku: `docs/03-tanim-semasi.md`, `docs/kararlar/0002-modul-ve-paket-modeli.md`, `docs/kararlar/0003-tablo-ve-durum-gosterimi.md`, `docs/06-paket-yazimi-notlari.md`, `schema/definition.schema.json`, `schema/package.schema.json`.

- Şemadan TypeScript tipleri üretilir; proje tanımı şeması ve paket şeması birlikte.
- Doğrulayıcı TypeScript'e taşınır: şema denetimi ve çapraz atıf denetimleri. Python sürümü başvuru olarak kalır.
- Karar 0002'nin denetimleri TypeScript'e taşınır: sahiplik (her parçada geçerli bir `module`), atıf kuralı (modülün `requires` listesi ve paketin `requires` yönü), paket bağımlılığı (gereken paket var, döngü yok) ve kimlik çakışması.
- Karar 0003'ün denetimleri TypeScript'e taşınır: `frozen` öğeleri görünümün sütunlarındadır; `summary` alanları grubun alanlarıdır; adımın `form` görünümü iş akışıyla aynı modüldedir; tanımda motorun eklediği adım alanlarıyla (`<adım>_submitted_by` ve diğer üçü) aynı adla alan yoktur.
- Birleştirme (`compose`) TypeScript'e taşınır: proje iskeletini ve paketleri okur, `extend_record_types` ve `extend_roles` uygulanmış tek düz proje tanımı üretir; görünümlere eklenen alanlar görünümün `extensions` listesine yazılır.
- Tanım şeması dokümanındaki "Değiştirilecek bir yapı" kararı uygulanır: NDT ilişkisi yalnız talep ve raporda durur, kaynaktaki yöntem alanları toplanan değere döner. Şema, paket ve doküman birlikte güncellenir.
- `count_distinct` toplamı şemaya eklenir.
- Yama uygulayıcı: bir tanıma yama uygular, sonucu doğrular, etki özetini döndürür.

Kabul:
- [x] `core`, `welding` ve `piping` paketlerinden birleştirilen örnek proje tanımı TypeScript doğrulayıcısından hatasız geçer.
- [x] TypeScript `compose` ile `tools/compose.py` aynı iskelet ve paketlerden aynı proje tanımını üretir.
- [x] Sahiplik, atıf kuralı, paket bağımlılığı ve kimlik çakışması denetimlerinin her biri için onu bozan bir tanımla birim testi vardır ve yakalanır.
- [x] Karar 0003'ün dört denetiminin (`frozen`, `summary`, adım formunun modülü, motor alanıyla ad çakışması) her biri için onu bozan bir tanımla birim testi vardır ve yakalanır.
- [x] `tools/break_tests.py` içindeki her bozma testi birim testi olarak vardır ve yakalanır.
- [x] Python ve TypeScript doğrulayıcıları bu bozuk tanımların hepsinde aynı sonucu verir.
- [x] Doğrulayıcının bilinen üç sınırı kapanmıştır: koşul değerlerinin tipi, rolün modüle erişimi, onaylayabilecek ikinci kişinin varlığı.
- [x] Geçersiz bir yama uygulanmaz ve nedeni okunur biçimde döner.

## İş 2: Veri tabanı ve yalıtım

Oku: `docs/04-veri-tabani-semasi.md`.

- Platform, tanım, kayıt, iş akışı ve geçmiş gruplarındaki tablolar için göç dosyaları. Diğer gruplar ilgili fazda eklenir.
- Proje verisi taşıyan her tabloda satır düzeyi güvenlik; uygulama kullanıcısı tablo sahibi değildir.
- `record_change` üzerinde güncelleme ve silmeyi engelleyen kısıt.
- Hız denemesinin sonucuna göre genel JSON dizini kurulmaz; yalnız temel dizinler kurulur. Alan bazında dizin üretimi İş 6'dadır.

Kabul:
- [x] Yalıtım testi şemadaki tabloları kendisi listeler ve her biri için sınar: iki hesap, iki proje; B oturumu A'nın satırını okuyamaz, yazamaz, sayamaz. Kuralı olmayan bir tablo testi düşürür.
- [x] Proje kimliği ayarlanmamış oturumda sorgu veri döndürmez.
- [x] `record_change` satırı güncellenemez ve silinemez.
- [x] Göçler boş veri tabanında baştan sona, sonra tekrar çalıştırıldığında hatasız geçer.

## İş 3: Kimlik, hesap ve proje

Oku: `docs/01-mimari.md` (hesap, proje ve yetki modeli), `docs/04-veri-tabani-semasi.md` (platform tabloları).

- E-posta ve parolayla kayıt ve giriş; parola güvenli özetle saklanır; oturum çerezi.
- Hesap oluşturma, proje oluşturma, projeye davet.
- Proje oluşturulurken kurulacak hazır paketler seçilir. Kurulum tek bir tanım yamasıdır: `requires` ve kimlik çakışması denetlenir, paketlerin parçaları proje iskeletine eklenir, `project.packages` yazılır, sonuç doğrulanır ve `definition_version` olarak kaydedilir.
- Proje seçimi: her istek oturumun hesap ve proje kimliğini veri tabanı oturumuna yazar.
- Kapı (İş 2'den, karar 0008): uygulama rolünün `account` ve `app_user` üzerinde hiçbir yetkisi yok. Bu iş erişimi yalnız dar yollarla açar (satır kuralı ya da `SECURITY DEFINER` işlev), her biri için yalıtım testi ekler; `mfa_secret` uygulama rolünün doğrudan erişimine kapalı kalır.

İş 3 dört parçada teslim edilir (3a kayıt ve giriş, 3b hesap, proje ve kapsam, 3c paket kurulumu, 3d davet); bölünme ve sıra `docs/kararlar/0011-hesap-proje-ve-kapsam.md` içindedir.

Kabul:
- [x] İki kullanıcı, iki hesap, üç proje oluşturulur; her kullanıcı yalnız üyesi olduğu ya da sahibi olduğu hesaptaki projeleri görür.
- [x] `core`, `welding` ve `piping` paketleriyle açılan projenin tanımı doğrulayıcıdan geçer ve `project.packages` üç paketi sürümüyle listeler.
- [x] Paket kurulumu tek yama olarak yazılır ve tek adımda geri alınır.
- [x] Gerektirdiği paket seçilmeden kurulmak istenen paket (örneğin `core` olmadan `piping`) reddedilir ve nedeni söylenir.
- [x] Projede zaten bulunan bir kimliği taşıyan paket kurulmaz ve çakışan kimlik söylenir. (3c'de aynı kurulumdaki paketler arasında sınandı; kurulu projeye paket eklemede yeniden sınanır.)
- [x] Parola düz metin olarak hiçbir yerde saklanmaz ve günlüklere yazılmaz.
- [x] Hesap sahibi bir kişiyi davet eder; kullanıcı hesabı olmayan kişi bağlantıyla kaydolur, kabul eder ve yalnız o projeyi görür.
- [x] Kullanılmış, geri çekilmiş, süresi dolmuş ya da başka e-postaya ait davet bağlantısı üyelik vermez ve nedeni söylenir.
- [x] Firma hesabından çıkarılan kişi o hesabın hiçbir projesine giremez; başka hesaptaki projeleri etkilenmez; hiçbir satır silinmez.
- [x] Son hesap sahibi hiçbir yoldan çıkarılamaz.

## İş 4: Yetki katmanı ve rol yönetimi

Oku: `docs/03-tanim-semasi.md` (roller ve yetkiler).

- Tanımdaki rolleri okuyan tek yetki katmanı: modül, kayıt türü (altı eylem), alan (gizli, salt okunur), firma kapsamı.
- Rol yönetimi ekranı: rol oluştur, kopyala, yeniden adlandır, kaldır; yetkileri tek tek aç ve kapat. Her değişiklik bir tanım yamasıdır.
- Korumalar: içinde kullanıcı olan rol kaldırılırken kullanıcıların taşınacağı rol sorulur; proje tanımını düzenleyebilecek kimse kalmıyorsa değişiklik uygulanmaz.
- Üçüncü taraf muayene rolünün yalnız kendisine atanan işleri görmesi (`docs/acik-kararlar.md`, 20. karar) bu işte tasarlanır. Bugün rol bütün tarafların kayıtlarını görür ve şema "atanan işler" diye bir firma kapsamı tanımaz; şema, paket ve doküman birlikte değişir. İş kendiliğinden atanmış sayılmaz; projenin yetkili kalite ekibi açıkça atar (açık kararlar 38 ve 39; tasarım karar 0014 §7).
- Proje sahibinin 22 Aralık 2026 kararları (açık kararlar 40 ile 46): WPS ve PQR'ın sahibi, izometride imalat ve montaj taşeronu, NDT firmasının göreceği alanlar, taşeronun NDT raporu, sahibin tarafı. Paketlerin yeni sürümü tek parçada çıkar (karar 0014, parça 4-1b).
- Davet ve üyelik işinin (karar 0013) bu işe bıraktıkları:
  1. Bir rolün yönetim yetkisini (`definition`, `manage_users`, `ai_spend`) artıran ya da yeni yönetim yetkili rol ekleyen yamayı yalnız hesap sahibi uygular. Yoksa proje yöneticisi, veremediği yetkiyi bir role ekleyerek verebilir.
  2. "Tanımı düzenleyebilecek kimse kalmıyorsa" koruması üye çıkarmayı, rol değiştirmeyi ve firma hesabından çıkarmayı da kapsar.
  3. Bir rolü kaldıran yama, aynı işlemde o rolü taşıyan üyelikleri (pasif olanlar dahil) ve kapanmamış davetleri de temizler. Yoksa rol aynı adla geri gelince eski satır kendiliğinden yetki kazanır.
  4. Geçmiş ekranında `membership` satırları kişi listesinin görme kuralına bağlanır; geçmiş `created_at` yerine `id` ile sıralanır.
  5. `app_people_level` ve `app_role_check` tek yetki katmanına bağlanır.
  6. Onay satırı, onaylayanın o andaki rolünü ve tarafını taşır; aynı kişi bir kaydın iki ayrı tarafa ait adımlarını onaylayamaz.
- **4-4c Yazma sırasında çıkarma ve bekleyen yazma sınırı.** 4-4b'nin denetiminde ölçülen iki sınır (karar 0011, "Bilinen sınırlar") ilk kayıt rotasından (İş 5) önce kapanır: aralıksız yazma sürerken üye çıkarma tamamlanamıyor, kilit bekleyen yazmalar da ortak bağlantı havuzunu doldurup başka firmaları durduruyor. Aday çözümler: proje başına danışma kilidi (denetçinin prototipi) ve proje başına bekleyen yazma sınırı. Tasarımı karar kaydı taslağı olarak yazılır ve kodlanmadan önce denetletilir.

Kabul:
- [ ] Taşeron rolündeki kullanıcı başka firmanın kaydını listede, tekil okumada, aramada ve dışa aktarmada göremez.
- [ ] Gizli alan yanıtta hiç yer almaz; salt okunur alana yazma reddedilir.
- [ ] Rol değişikliği yeni tanım sürümü oluşturur ve geri alınabilir.
- [ ] Yetki denetimi olmayan bir uç nokta eklendiğinde bunu yakalayan bir test vardır.
- [ ] Proje yöneticisi, bir role yönetim yetkisi ekleyen yamayı uygulayamaz; hesap sahibi uygular.
- [ ] Kaldırılıp aynı adla geri gelen rol, eski üyeye ya da eski davete yetki vermez.
- [ ] (4-4c, İş 5'ten önce) Dört ayrı kişi aralıksız yazarken (her yazma 200 ms) üye çıkarma en çok 3 denemede ve 15 saniyede biter.
- [ ] (4-4c, İş 5'ten önce) Kilitli projeye gelen yazmalar başka firmanın okumalarını düşürmez.

## İş 5: Kayıt çekirdeği

Oku: `docs/03-tanim-semasi.md` (kayıt türleri ve alanlar, bağlantılar), `docs/04-veri-tabani-semasi.md` (kayıt tabloları, geçmiş).

- Genel kayıt uç noktaları: oluştur, oku, güncelle, sil (işaretle), geri getir.
- Alan tiplerine göre denetim: metin, sayı, tarih, evet/hayır, seçim, bağlantı, kullanıcı, firma, dosya, otomatik numara. Hesaplanan ve toplanan değerler Faz 2'dedir; tanımda varsa yok sayılmaz, boş gösterilir.
- Motorun her muayene akışı adımı için eklediği dört alan (`<adım>_submitted_by`, `<adım>_submitted_at`, `<adım>_approved_by`, `<adım>_approved_at`) salt okunurdur. Değerlerini iş akışları çalışınca Faz 2'de alırlar; Faz 1'de vardırlar ve hesaplanan alanlar gibi boş gösterilirler.
- Anahtar hesabı, benzersizlik, anahtar değişince eski anahtarın saklanması.
- Bağlantılar ayrı tabloda, ek alanlarıyla; bağlı kayıt silinemez.
- Eşzamanlı düzenleme denetimi (`version`).
- Her yazma bir işlem ve alan değişikliği satırları üretir; işlem geri alınabilir.
- Toplu yama uç noktası: tek istekte çok kayıt, tek işlem.
- Geçmiş satırı (`record_change`), kaydın bu işlemde açıldığını ve değeri kişinin mi motorun mu yazdığını da taşır. Geçmiş sonradan değiştirilemediği için ilk kayıt yazılmadan önce eklenmelidir; kişinin kendi açtığı satırı geri alabilmesi buna bakar (karar 0014).

Kabul:
- [ ] Tanımda olmayan alan ya da yanlış tipte değer reddedilir ve hangi alan olduğu söylenir.
- [ ] Bağ değeri katı biçimde okunur: bilinmeyen anahtar ve nesne olmayan `through` reddedilir. Yetki denetimi ek alanları yalnız `through` içinde arar; başka yere yazılmış ek alan sessizce geçmemelidir (karar 0014 §10).
- [ ] Anahtarı değişen kaynağa bağlı kayıtlar bağlı kalır; eski anahtarla arama kaydı bulur.
- [ ] 1.000 kayıtlık toplu yama tek işlem olarak yazılır ve tek çağrıyla geri alınır; arada başka biri tarafından değiştirilmiş alanlar geri almada atlanır ve listelenir.
- [ ] İki kullanıcı aynı kaydı aynı sürümden değiştirirse ikincisi reddedilir.
- [ ] Silinen kayıt çöp kutusunda görünür ve geri getirilebilir.
- [ ] Motorun eklediği adım alanlarına kayıt uç noktasından, toplu yamadan ya da içe aktarmadan yazma reddedilir.
- [ ] Kayıt yazan yol, proje tablosuna yazma kuralına uyar (karar 0011 §4: proje satırı kilitlenir, doğrulama ve `definition_version_id` kilit altında okunan sürümle yapılır); kurulumun geri alınması ve yeniden kurulumla yarışı kendi testiyle sınanır.
- [ ] Bir kişinin aynı anda en çok bir paket kurulumu ya da geri alma isteği işlenir, fazlası beklemeden reddedilir: kayıt yazanlar proje satırını tutarken bekleyen istekler ortak bağlantı havuzunu dolduramaz (karar 0012, "Bilinen sınırlar").
- [ ] Çok kayda dokunan iki işlem (toplu yama, yükleme, geri alma) aynı anda ve ters sırayla çalışınca kilitlenmez: var olan kayıtlar kimlik, yeni kayıtlar tür ve anahtar sırasıyla ele alınır; kilitten sonra küme büyürse işlem baştan başlar (karar 0014 §11, "Kayıt satırları").

## İş 6: Tablo ekranı

Oku: `docs/03-tanim-semasi.md` (görünümler ve toplu düzenleme), ekran taslakları ("Weld Log tablosu").

- Tanımdaki `grid` görünümünden üretilen tablo: sütunlar, dondurulmuş sütunlar, süzgeçler, kayıtlı süzgeçler, sıralama. Süzme ve sıralama sunucuda; yalnız görünen satırlar çizilir.
- Görünümde süzgeç ya da sıralama olarak kullanılan alanlar için dizinlerin arka planda üretilmesi.
- Süzgeç dizinlerinin satır güvenliği açıkken gerçekten kullanıldığı `EXPLAIN` ile sınanır: bugünkü ifade dizinleri yalnız sıralamada kullanılıyor. Ölçüm ve seçenekler `docs/04-veri-tabani-semasi.md`, "Hız".
- Toplu düzenleme davranışlarının tamamı.

Uçtan uca testler gerçek tarayıcıda koşan takıma eklenir (`e2e/`, `pnpm test:e2e`; kurallar `docs/kararlar/0016-tarayici-testleri.md`).

Kabul (her biri otomatik uçtan uca testle):
- [ ] Hücrede düzenleme; Enter aşağı, Tab sağa geçer.
- [ ] Fareyle ve Shift ile hücre aralığı seçimi; tüm satır ve tüm sütun seçimi.
- [ ] Ctrl+D aşağı, Ctrl+R sağa doldurur; köşeden sürükleyerek doldurma; ardışık numaralar artar (W01, W02, W03).
- [ ] Excel'den kopyalanan çok hücreli blok yapıştırılır; tablodan Excel'e kopyalanır.
- [ ] Tablonun altına çok satır yapıştırarak toplu yeni kayıt açılır.
- [ ] Seçili satırlarda bir alana toplu değer atanır; sütunda bul ve değiştir çalışır.
- [ ] Hatalı hücre işaretlenir ve kaydedilmez; kilitli hücreler toplu işlemde atlanır ve sayısı bildirilir.
- [ ] Ctrl+Z son işlemi bütün olarak geri alır.
- [ ] Anahtar sütunları (`frozen`) yatay kaydırmada en solda sabit kalır.
- [ ] `summary` tanımlı alan grubu daraltılmış açılır; grup başlığından genişletilir ve yeniden daraltılır; genişletme durumu kullanıcının tercihinde saklanır.
- [ ] Satır seçimi (satır başındaki kutu) hücre aralığı seçiminden ayrıdır; en az bir satır seçiliyken toplu seçim çubuğu araç çubuğunun yerini alır ve Faz 1'de toplu atama, dışa aktarma ve silmeyi taşır.
- [ ] Motorun doldurduğu adım alanları ve kilitli hücreler düzenlenemez; bunlara yapıştırma ve doldurma yazmaz.
- [ ] 100.000 kayıtlı projede süzülmüş liste bir saniyenin, 1.000 hücrelik toplu yazma üç saniyenin altındadır (bench betikleriyle ölçülür).

## İş 7: Form ve kayıt detayı

Oku: ekran taslakları ("Kayıt detayı").

- Tanımdaki `form` ve `detail` görünümlerinden üretilen ekranlar.
- Bağlı kayıtlar iki yönde listelenir; önceki numaralar görünür.
- Geçmiş zaman çizelgesi: kim, ne zaman, hangi alan, eski ve yeni değer; toplu işlemler tek satırda gruplanır.

Kabul:
- [ ] Tanıma yeni bir alan eklendiğinde kod değişmeden formda ve detayda görünür.
- [ ] `visible_when` koşulu sağlanmayan alan gizlenir.
- [ ] Geçmişteki her satır doğru kullanıcıyı ve zamanı gösterir.

## İş 8: Excel içe ve dışa aktarma

Oku: `docs/03-tanim-semasi.md` (içe aktarma), `docs/02-gereksinim-listesi.md` (WL-4 ila WL-7).

- Dışa aktarma: tablodaki süzülmüş kayıtlar Excel'e.
- İçe aktarma dört aşamada: yükle, analiz et, sonucu göster, onayla yaz. Satırlar yeni, değişen, değişmeyen ve sorunlu olarak ayrılır; sorunlu satırlar nedeniyle birlikte ayrı Excel olarak geri verilir.
- Eşleştirme tanımdaki `imports` parçasından okunur; eski anahtarlar da denenir.
- Yükleme kaydı tutulur; yükleme bütün olarak geri alınır.

Kabul:
- [ ] 5.000 satırlık dosya yüklenir; satır sayıları analiz ekranıyla ve veri tabanıyla tutar.
- [ ] Aynı dosya ikinci kez yüklendiğinde hepsi "değişmeyen" çıkar ve hiçbir geçmiş satırı yazılmaz.
- [ ] Sorunlu satırlar dosyası her satır için nedeni içerir.
- [ ] Taşeron kullanıcısı başka firmanın kaydını içe aktarmayla değiştiremez.
- [ ] Geri alınan yükleme veriyi yükleme öncesi haline döndürür.

## İş 9: Yedek paketi

Oku: `docs/04-veri-tabani-semasi.md` (yedek paketi biçimi).

- Projenin tamamını açık biçimde tek dosyaya çıkarma ve bu dosyadan yeni projeye geri yükleme.
- Geri yükleme, yüklenen tanımı geçerli yapmak için kendi dar veri tabanı işlevini getirir: karar 0014'ten sonra uygulama rolü geçerli tanımı doğrudan değiştiremez.
- Rolü ve tarafı yazılmamış eski karar satırları (onay satırı göçünden önce) `INSERT` ile yüklenemez; kısıt gevşetilmeden nasıl taşınacakları bu işte kararlaştırılır (`db/migrations/README.md`, `NOT VALID` maddesi).

Kabul:
- [ ] Yedeklenip yeni projeye yüklenen proje, kayıt sayıları, bağlantılar ve geçmiş bakımından özgünüyle aynıdır (otomatik karşılaştırma testi).
- [ ] Bozulmuş ya da eksik paket yüklenmez ve nedeni söylenir.
- [ ] Geri yükleme mevcut bir projenin üstüne yazmaz.
- [ ] Onayı geri alınıp sonra başka taraf adına yeniden onaylanmış kayıt yedekten yüklenir; noktası onaylandıktan sonra reddedilmiş deneme de. Deneme önce `submitted` olarak eklenir, sonra noktaları, en son kararı güncellemeyle yazılır; denemeler arasında karar zamanı sırası geçerlidir, eşit zamanda geri alma öndedir (karar 0014, "Bilinen sınırlar").

## İş 10: Faz 1 kabulü

- Uydurma veriyle baştan sona senaryo: hesap aç, boru paketiyle (ve gerektirdiği `core` ve `welding` paketleriyle) proje aç, bir taşeron kullanıcısı davet et, 5.000 kaynağı Excel'den yükle, tabloda 200 hücreyi Ctrl+D ile doldur, geri al, bir kaynağın numarasını değiştir, eski numarayla ara, Excel'e aktar, yedek al, yeni projeye geri yükle.

Kabul:
- [ ] Senaryo otomatik uçtan uca test olarak geçer (`e2e/`, `pnpm test:e2e`; kurallar `docs/kararlar/0016-tarayici-testleri.md`).
- [ ] Kullanıcı aynı senaryoyu elle yürütmek için bir sayfalık kılavuz alır.
- [ ] Bilinen eksikler ve Faz 2'ye devredilenler listelenmiştir.
