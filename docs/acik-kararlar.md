# Açık kararlar

Proje sahibinden beklenen kararlar burada durur. Her biri sade dille yazılır: soru, seçenekler, öneri ve beklemenin bedeli. Karar verilince buradan çıkarılır ve ilgili karar kaydına işlenir.

Şu an on açık konu var; hepsi firma hesabı modeliyle ilgili ve aşağıda tek başlık altında duruyor. Önceki kararlar onun altında, "Verilen kararlar" başlığında.

## Firma hesabı modeli (karar bekliyor)

Bu on madde proje sahibinin 21 Aralık 2026'da yazdığı konu ve önerilerdir. Hiçbiri karara bağlanmadı. "Öneri" ve "Soru" satırları proje sahibinindir. "Bugün" satırları kodun ve dokümanların şu anki halini söyler. "Not" ve "En geç" satırları koordinatörün eklediği bilgi ve öneridir. Seçenekler ve beklemenin bedeli, konular tek tek ele alınırken eklenecek.

Kaynak (madde 1–8): SAP, Procore ve Autodesk Construction Cloud'un firma hesabı yaklaşımlarıyla karşılaştırma (genel bilgi, doğrulanmadı). Madde 9 ve 10 proje sahibinin ikinci notundandır.

Beşi daha önce verilmiş kararlara dokunur. Bu maddeler karara bağlanana kadar o kararlar geçerlidir.

- Madde 3: 21 Aralık'taki 11. karar (kişi başına 20 firma hesabı).
- Madde 5: 21 Aralık'taki 12. karar (giriş yapan herkes firma hesabı açabilir).
- Madde 4: ilk temel kararlardaki gelir modeli (küçük bir abonelik ve üstüne yapay zekâ kullanımı; `docs/kararlar/0001-temel-kararlar.md`).
- Madde 9 ve 10: ilk temel kararlardaki ödeme kararı (vergiyi ve faturayı bizim adımıza üstlenen bir ödeme sağlayıcısı; aday sağlayıcı `docs/01-mimari.md` içinde yazılı, seçim henüz doğrulanmadı).

Madde 3, 6 ve 10 aynı tür kullanıcıyı (birden çok firmayla çalışan danışman ya da muayeneci) üç ayrı yoldan çözüyor; birlikte karara bağlanmaları gerekir.

### 1. Firma hesabı şirkete aittir

**Öneri.** Firma hesabı kişiye değil şirkete aittir. Kişi şirketten ayrılınca üyeliği pasife alınır; kayıtları silinmez.

**Bugün.** Kayıtlar silinmiyor (projenin "hiçbir satır silinmez" kuralı); tek istisna, kişisel veriyle ilgili yasal silme talebidir. Proje üyeliğinde "etkin" işareti var, ama bugün onu değiştirmenin bir yolu yok; davet parçasında gelecek. Firma hesabı üyeliğinde böyle bir işaret de, üyeliği değiştiren bir ekran da henüz yok.

**En geç.** Davet ve üyelik yönetiminden önce (İş 3'ün dördüncü parçası).

### 2. Birden fazla sahip ve sahipliğin devri

**Öneri.** Bir firma hesabında birden fazla sahip ya da yönetici olabilmeli ve sahiplik devredilebilmeli.

**Bugün.** Veri tabanı birden fazla sahibe izin veriyor ve iki sahipli durum testlerde sınanıyor; ama ikinci sahibi eklemenin ya da sahipliği devretmenin bir ekranı ve sunucu tarafı yok. Firma hesabını açan kişi tek sahip olarak kalıyor.

**En geç.** Davet ve üyelik yönetiminden önce (İş 3'ün dördüncü parçası).

### 3. Kişi başına firma hesabı sınırı

**Öneri.** Kişi başına 20 firma hesabı sınırı bir iş kararı değil, kötüye kullanım frenidir. Kişi başına düşük bir sınır olsun (örneğin 3); danışman ya da muayene firması gibi çok hesapla çalışanlar için istekle artırılsın.

**Bugün.** Sınır 20; herkes için aynı. Sayı programın içine yazılı, bir ayarla değişmiyor. Sınırın bir kötüye kullanım freni olduğu karar 0011'de de yazılı.

**Not.** Sayıyı herkes için düşürmek küçük bir değişikliktir (yeni bir veri tabanı değişikliği ve testlerin güncellenmesi). İstekle artırma ise kişi başına ayrı bir sınır değeri tutmayı ve bunu değiştiren bir yönetim yolunu gerektirir.

**En geç.** İlk gerçek kullanıcılardan önce.

### 4. Ücretlendirme firma hesabına bağlı olsun

**Öneri.** Ücretsiz deneme: 1 firma hesabı, 1 proje, sınırlı sayıda kullanıcı. Ücretli paketlerde proje ve kullanıcı sayısı artar. "Küçük abonelik + yapay zekâ kullanımı" modeliyle uyumlu.

**Bugün.** Ücretlendirme yok. Bakiyenin firma hesabına ait olması mimari dokümanda yazılı (`docs/01-mimari.md`). Hesap başına proje sınırı herkes için 200; kullanıcı sayısı sınırı yok.

**Not.** Pakete göre değişen sınırlar, sınırın sabit sayı yerine firma hesabının paketinden okunmasını gerektirir. Kullanıcı ya da proje başına ücret, mimari dokümanda ayrı bir iş kararı olarak anılıyor; bu öneri o kararı da verir.

**En geç.** Faz 3'teki bakiye ve ödeme işlerinden önce.

### 5. Firma hesabı açma yolu

**Soru.** Firma hesabı serbest kayıtla mı açılsın, yoksa deneme ya da satış üzerinden mi?

**Bugün.** Giriş yapan herkes firma hesabı açabiliyor. Bunu kapatan sunucu ayarı bekleme listesinde.

**En geç.** İlk gerçek kullanıcılardan önce.

### 6. Davet akışı

**Öneri.** Birden çok firmayla çalışan kişi her biri için firma hesabı açmaz; her firmanın projesine davet edilir.

**Bugün.** Davetin veri tabanı tablosu hazır, ama davet göndermenin ve kabul etmenin yolu henüz yok; İş 3'ün dördüncü parçası olarak planlı. Görünürlük kuralı bu durumu şimdiden destekliyor: yalnız bir projeye üye olan kişi o projeyi ve firma hesabının adını görür, firma hesabında rolü olmaz.

**En geç.** İş 3'ün dördüncü parçası başlamadan.

### 7. Dış katılımcı için misafir rolü

**Öneri.** Müşteri, muayene firması ve taşeron gibi dış katılımcılar için projeye sınırlı yetkili bir misafir rolü.

**Bugün.** Hazır paketlerde dış taraflar için roller tanımlı: işveren kalite, işveren devreye alma, üçüncü taraf muayene, taşeron kalite sorumlusu, NDT yüklenicisi ve salt okunur. Bunlardan yalnız taşeron ve NDT yüklenicisi rolleri kendi firmasının kayıtlarıyla sınırlı; ötekiler bütün tarafların kayıtlarını görür. Bu roller bugün yalnız tanımda duruyor: rolleri ve yetkileri uygulayan bölüm henüz yazılmadı (İş 4). Bunların üstüne ayrı bir "misafir" kavramı yok. Bekleme listesindeki "Müşteri ve denetçi görünümü" satırı aynı konuya dokunuyor.

**Not.** Karar verilecek nokta: mevcut roller yeterli mi, yoksa dış katılımcının firma hesabında hiç görünmediği, yalnız davet edildiği projeyi gördüğü ayrı bir üyelik türü mü gerekli.

**En geç.** Rollerin ve yetkilerin uygulandığı işten önce (İş 4).

### 8. Şirketin kendi giriş sistemiyle giriş (SSO)

**Öneri.** Kurumsal müşteriler için, ileride.

**Bugün.** Giriş e-posta ve parolayla. Karar 0010 kurumsal tek oturum açmayı sonraki fazlara bıraktı.

**En geç.** İlk kurumsal müşteri görüşmesinden önce.

### 9. Firma hesabının şirkete ait olması

**Öneri.** Firma hesabı açılırken unvan ve vergi numarası alınır (fatura için). Sahiplik kişiye değil, devredilebilir bir role bağlıdır; birden fazla sahip olabilir. İleride: alan adı doğrulama (DNS kaydıyla o alan adındaki kullanıcıları firma hesabına bağlama), SSO, ve bütün sahipler ayrılırsa belgeyle hesap kurtarma yolu.

**Bugün.** Firma hesabı açılırken yalnız ad alınıyor. Tabloda ad, fatura e-postası, ülke ve durum alanları var; unvan ve vergi numarası alanı yok. Sahiplik bir rol olarak tutuluyor (madde 2'deki durum).

**Not.** Fatura ödeme sağlayıcısınca kesilecekse unvan ve vergi numarasını bizim saklamamız gerekmeyebilir; bu, ödeme sağlayıcısı seçimiyle birlikte netleşir. Bütün sahipler ayrılırsa hesabın kilitli kalmaması için kurtarma yolunun ne zaman gerektiği ayrıca konuşulmalı; proje sahibi bunu "ileride" olarak yazdı.

**En geç.** Unvan ve vergi numarası Faz 3'teki bakiye ve ödeme işlerinden önce; alan adı doğrulama, SSO ve kurtarma yolu proje sahibinin yazdığı gibi ileride.

### 10. Hesap türü: bireysel ya da kurumsal

**Öneri.** Kayıtta bireysel ya da kurumsal seçilir. Bireysel (serbest çalışan muayeneci ya da danışman) TC kimlik numarasıyla açılır, unvan zorunlu değildir; kurumsal unvan ve vergi numarasıyla açılır. Bireysel hesap sonradan kurumsala çevrilebilir; projeler ve kayıtlar olduğu gibi kalır. Yapı aynıdır; değişen, kayıtta istenen bilgi ve fiyat paketidir.

**Bugün.** Tek tür firma hesabı var.

**Not.** TC kimlik numarası kişisel veridir (KVKK). Toplanacaksa ne için toplandığı (fatura), kimin görebileceği ve ne kadar saklanacağı belli olmalı. Faturaya yazılacağı için geri okunabilir olması gerekir; bu yüzden şifrelenmiş ve yalnız fatura işleminin okuyabildiği bir yerde tutulması önerilir. Fatura ödeme sağlayıcısınca kesilecekse bu numarayı bizim hiç saklamamız gerekmeyebilir. Kayıt anında mı, yoksa ilk ücretli faturada mı isteneceği de bu kararın parçasıdır.

**En geç.** Faz 3'teki bakiye ve ödeme işlerinden önce.

## Verilen kararlar

Dokuzu da 20 Aralık 2026'da önerildiği gibi onaylandı.

1. **NDT sonuçları.** Faz 1'de weld log, NDT sonuç sütunları hariç yüklenir; geçmiş NDT sonuçları Faz 2'de NDT raporlarıyla gelir. Kayıt: `docs/kararlar/0005-ndt-iliskisi-ve-toplanan-deger.md` (karar 8); geçiş ölçütü `docs/01-mimari.md` ve `docs/05-faz1-is-listesi.md` içinde daraltıldı.
2. **Punch kayıtlarında kişi adları.** "Açan kişi", "kapatan kişi" ve benzeri alanlar (tarihleri, uygunsuzluk açılış tarihi, izometriyi yükleyen, yeterlilik kapsamını onaylayan) hesaptan gelmez, sıradan veri alanı olarak kalır. Kayıt: `docs/kararlar/0003-tablo-ve-durum-gosterimi.md`, "Sonradan karara bağlananlar".
3. **Yapay zekâ maliyeti.** Dolar olarak gösterilir, kredi olarak değil. Kayıt: `docs/kararlar/0003-tablo-ve-durum-gosterimi.md`, "Sonradan karara bağlananlar".
4. **Yama biçimi.** Seçilen biçim kalır. Kayıt: `docs/kararlar/0006-tanim-yamasi-bicimi.md` (durum: onaylandı).
5. **Onayın kaldırılması.** Bir adımı onaysız bırakan değişiklik reddedilir; yapan kişi ayrıca onaylarsa uygulanır. Kayıt: `docs/kararlar/0006-tanim-yamasi-bicimi.md`, "Onayın kaldırılması".
6. **Adım göndermek için yetki.** Kaydı görme yetkisi yeter; gönderme ve onaylama izni adımın kendi rol listesinden gelir. Kayıt: `docs/kararlar/0007-tanim-kitapligi-secimleri.md`, kural 2.
7. **Kayıt.** Varsayılan açık, bir ayarla kapatılabilir. Kayıt: `docs/kararlar/0010-kimlik-ve-oturum.md`.
8. **Oturum süresi.** En çok 30 gün; 7 gün kullanılmazsa kendiliğinden biter. Kayıt: `docs/kararlar/0010-kimlik-ve-oturum.md`.
9. **`https` olmayan kurulum.** Çalışır, sunucu açılışta uyarı yazar. Kayıt: `docs/kararlar/0010-kimlik-ve-oturum.md`.

Aynı gün giriş deneme sayaçlarıyla ilgili bir risk de kabul edildi (`docs/kararlar/0010-kimlik-ve-oturum.md`, "Kabul edilen risk"); kapatılması `docs/bekleme-listesi.md` içinde bekliyor.

### 21 Aralık 2026

Dördü de önerildiği gibi onaylandı. Kayıt: `docs/kararlar/0011-hesap-proje-ve-kapsam.md`.

10. **Hesap sahibi bütün projeleri görür.** Firma hesabının sahibi, hesabındaki bütün projeleri görür ve yönetir; öteki kişiler yalnız üyesi oldukları projeleri görür.
11. **Sayı sınırı.** Bir kişi en çok 20 firma hesabı açabilir; bir firma hesabında en çok 200 proje olabilir. Sayılar sonradan yükseltilebilir.
12. **Firma hesabını kimler açar.** Giriş yapmış herkes açabilir. Bunu kapatan sunucu ayarı ilk müşteri kurulumundan önce eklenir (`docs/bekleme-listesi.md`).
13. **Adlandırma.** Müşteri hesabına her yerde "Firma hesabı" denir, yalnız "firma" kullanılmaz; projedeki taraflara "Taraf" denir.

## Sizin yapmanız gerekenler (karar değil, iş)

- **Kodun bilgisayar dışında saklanması.** Proje şu an yalnız bu bilgisayarda. GitHub'da gizli bir depo açılıp kodun oraya gönderilmesi gerekiyor; böylece hem yedek olur hem de testler her değişiklikte kendiliğinden çalışır. Sonraya bıraktınız (20 Aralık 2026); hazır olduğunuzda birlikte kurulacak.
