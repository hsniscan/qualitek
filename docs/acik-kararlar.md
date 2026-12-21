# Açık kararlar

Proje sahibinden beklenen kararlar burada durur. Her biri sade dille yazılır: soru, seçenekler, öneri ve beklemenin bedeli. Karar verilince buradan çıkarılır ve ilgili karar kaydına işlenir.

Şu an yedi açık konu var; hepsi firma hesabı modeliyle ilgili ve aşağıda tek başlık altında duruyor. Önceki kararlar onun altında, "Verilen kararlar" başlığında.

## Firma hesabı modeli (karar bekliyor)

Proje sahibi 21 Aralık 2026'da on konu ve öneri yazdı. Üçü (madde 1, 2 ve 6) aynı gün karara bağlandı ve aşağıda "Verilen kararlar" başlığına taşındı; kalan yedisi burada duruyor ve hiçbiri karara bağlanmadı. Maddeler ilk numaralarını korur. "Öneri" ve "Soru" satırları proje sahibinindir. "Bugün" satırları kodun ve dokümanların şu anki halini söyler. "Not" ve "En geç" satırları koordinatörün eklediği bilgi ve öneridir. Seçenekler ve beklemenin bedeli, konular tek tek ele alınırken eklenecek.

Kaynak (madde 3, 4, 5, 7 ve 8): SAP, Procore ve Autodesk Construction Cloud'un firma hesabı yaklaşımlarıyla karşılaştırma (genel bilgi, doğrulanmadı). Madde 9 ve 10 proje sahibinin ikinci notundandır.

Beşi daha önce verilmiş kararlara dokunur. Bu maddeler karara bağlanana kadar o kararlar geçerlidir.

- Madde 3: 21 Aralık'taki 11. karar (kişi başına 20 firma hesabı).
- Madde 5: 21 Aralık'taki 12. karar (giriş yapan herkes firma hesabı açabilir).
- Madde 4: ilk temel kararlardaki gelir modeli (küçük bir abonelik ve üstüne yapay zekâ kullanımı; `docs/kararlar/0001-temel-kararlar.md`).
- Madde 9 ve 10: ilk temel kararlardaki ödeme kararı (vergiyi ve faturayı bizim adımıza üstlenen bir ödeme sağlayıcısı; aday sağlayıcı `docs/01-mimari.md` içinde yazılı, seçim henüz doğrulanmadı).

Madde 3, 7 ve 10, firma dışından gelen ya da birden çok firmayla çalışan kişiyi (danışman, muayeneci, dış katılımcı) ilgilendiriyor. 16. karar (davet projeye yapılır) bu kişinin her firma için ayrı firma hesabı açma ihtiyacını kaldırdı; madde 3, 7 ve 10 buna göre değerlendirilmelidir.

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

### 7. Dış katılımcı için misafir rolü

**Öneri.** Müşteri, muayene firması ve taşeron gibi dış katılımcılar için projeye sınırlı yetkili bir misafir rolü.

**Bugün.** Hazır paketlerde dış taraflar için roller tanımlı: işveren kalite, işveren devreye alma, üçüncü taraf muayene, taşeron kalite sorumlusu, NDT yüklenicisi ve salt okunur. Bunlardan yalnız taşeron ve NDT yüklenicisi rolleri kendi firmasının kayıtlarıyla sınırlı; ötekiler bütün tarafların kayıtlarını görür. Bu roller bugün yalnız tanımda duruyor: rolleri ve yetkileri uygulayan bölüm henüz yazılmadı (İş 4). Bunların üstüne ayrı bir "misafir" kavramı yok. Bekleme listesindeki "Müşteri ve denetçi görünümü" satırı aynı konuya dokunuyor.

**Not.** Dış katılımcının firma hesabında görünmeden yalnız davet edildiği projeyi görmesi 16. kararla çözüldü. Geriye kalan soru rollerin yetkisidir: paketteki dış taraf rolleri yeterli mi, yoksa bunlardan daha dar yetkili ayrı bir "misafir" rolü mü gerekli. Bir de saha sorusu var: üçüncü taraf muayene firması öteki taşeronların kayıtlarını da görmeli mi, yoksa yalnız kendisine atanan işleri mi?

**En geç.** Rollerin ve yetkilerin uygulandığı işten önce (İş 4).

### 8. Şirketin kendi giriş sistemiyle giriş (SSO)

**Öneri.** Kurumsal müşteriler için, ileride.

**Bugün.** Giriş e-posta ve parolayla. Karar 0010 kurumsal tek oturum açmayı sonraki fazlara bıraktı.

**En geç.** İlk kurumsal müşteri görüşmesinden önce.

### 9. Firma hesabının şirkete ait olması

**Öneri.** Firma hesabı açılırken unvan ve vergi numarası alınır (fatura için). Sahiplik kişiye değil, devredilebilir bir role bağlıdır; birden fazla sahip olabilir. İleride: alan adı doğrulama (DNS kaydıyla o alan adındaki kullanıcıları firma hesabına bağlama), SSO, ve bütün sahipler ayrılırsa belgeyle hesap kurtarma yolu.

**Bugün.** Firma hesabı açılırken yalnız ad alınıyor. Tabloda ad, fatura e-postası, ülke ve durum alanları var; unvan ve vergi numarası alanı yok. Sahiplik bir rol olarak tutuluyor. Bu maddenin "birden fazla sahip olabilir ve sahiplik devredilebilir" kısmı 15. kararla karara bağlandı; açık kalan, unvan ve vergi numarası ile "ileride" sayılan üç konudur.

**Not.** Fatura ödeme sağlayıcısınca kesilecekse unvan ve vergi numarasını bizim saklamamız gerekmeyebilir; bu, ödeme sağlayıcısı seçimiyle birlikte netleşir. 15. karardan sonra son hesap sahibi firma hesabından çıkarılamıyor; kurtarma yolunun gerektiği durum, son hesap sahibinin kendi kullanıcı hesabına erişimini yitirmesi ya da kendisine ulaşılamamasıdır. Bunun ne zaman gerektiği ayrıca konuşulmalı; proje sahibi "ileride" olarak yazdı.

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

Aynı gün, proje sahibinin yazdığı on konudan üçü koordinatörün önerdiği ayrıntılarla onaylandı. Koordinatörün 14. karara eklediği iki netleştirmeyi proje sahibi aynı gün ayrıca onayladı. Kayıt: `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar". Üçü de İş 3'ün dördüncü parçasında (davet ve üyelik) uygulanacak; bugün kodda yoklar.

14. **Firma hesabı şirkete aittir.** Kişi şirketten ayrılınca firma hesabındaki üyeliği pasife alınır: o firma hesabını ve projelerini artık göremez. Kendi kullanıcı hesabı kapanmaz, çünkü başka firmalarla çalışıyor olabilir. Firma hesabındaki üyeliği pasife alınan kişinin o firma hesabının projelerindeki üyelikleri de birlikte pasife alınır. Kayıtları silinmez; eski kayıtlarda ve onaylarda adı görünmeye devam eder.
15. **Birden fazla hesap sahibi.** Firma hesabı düzeyinde şimdilik tek rol kullanılır: "Hesap sahibi". Bir firma hesabında birden fazla hesap sahibi olabilir ve sahiplik başka bir üyeye verilebilir. Son hesap sahibi kendini çıkaramaz; başkası da onu çıkaramaz ya da pasife alamaz, yani firma hesabı sahipsiz kalmaz. Ayrı bir "yönetici" rolü şimdilik eklenmez; ücretlendirmeyle birlikte yeniden ele alınır. Veri tabanında tanımlı öteki iki hesap rolü (proje yöneticisi ve üye) bugün kullanılmıyor; ne işe yarayacakları İş 4'te ele alınır.
16. **Davet projeye yapılır.** Birden çok firmayla çalışan kişi her firma için firma hesabı açmaz; her firmanın projesine davet edilir. Davet edilen kişi firma hesabında rol almaz, yalnız davet edildiği projeyi görür.

## Sizin yapmanız gerekenler (karar değil, iş)

- **GitHub hesabında iki adımlı doğrulama.** Kod 21 Aralık 2026'dan beri GitHub'da gizli bir depoda da duruyor; her değişiklikte testler orada kendiliğinden çalışıyor. Deponun kilidi GitHub hesabınızdır: hesapta iki adımlı doğrulamayı açmanız gerekiyor (GitHub'da Settings, sonra "Password and authentication"). Bunu sizin yerinize kimse yapamaz.
- **Deponun gizli kalması.** Depo "Private" olarak açıldı; herkese açık yapılmamalı.
