# Sözlük

Raporlarda ve dokümanlarda geçen yazılım terimlerinin günlük dille açıklaması. Her terimin yanında sektörde kullanılan İngilizce karşılığı da vardır; başka kaynaklarda ve araçlarda çoğunlukla İngilizcesiyle karşılaşılır. Yeni bir terim kullanıldığında buraya eklenir.

## Çalışma biçimi

| Terim | İngilizcesi | Ne demek |
| --- | --- | --- |
| Depo | repository (kısaca repo) | Projenin bütün dosyalarının ve bunların geçmişinin durduğu klasör. Şu an yalnız bu bilgisayarda. |
| Uzak depo | remote repository | Deponun internetteki kopyası (örneğin GitHub'da). Hem yedek hem ortak çalışma yeri. |
| İşleme | commit | Dosyaların o anki halinin, bir açıklamayla birlikte geçmişe kaydedilmesi. Geri dönülebilir bir kayıt noktası. |
| Dal | branch | Ana çalışmayı bozmadan yeni bir iş üzerinde çalışmak için açılan ayrı kol. İş bitince ana dala katılır. |
| Ana dal | main branch | Bitmiş ve denetlenmiş işlerin durduğu kol. |
| Birleştirme | merge | Bir daldaki bitmiş işin ana dala katılması. |
| Gönderme | push | Bilgisayardaki işlemelerin uzak depoya yollanması. |
| Birleştirme isteği | pull request (PR) | "Bu daldaki işi ana dala katmak istiyorum" başvurusu. Katılmadan önce incelenir ve testleri çalışır. |
| Test | test | Programın bir davranışını kendiliğinden deneyen küçük program. "Şunu yapınca şu olmalı" diye sınar; olmazsa hata verir. |
| Birim testi | unit test | Tek bir küçük parçayı tek başına deneyen test. |
| Bütünleşme testi | integration test | Parçaların birlikte çalışmasını deneyen test (örneğin program ile gerçek veri tabanı). |
| Uçtan uca test | end-to-end test (E2E) | Bir robotun siteyi gerçek kullanıcı gibi tıklayarak baştan sona denemesi. |
| Önce test | test-driven development (TDD) | Önce testin yazılıp başarısız olduğunun görülmesi, sonra onu geçirecek kodun yazılması. |
| Bozma denemesi | mutation testing | Kodu bilerek bozup testlerin bunu yakalayıp yakalamadığına bakmak. Testlerin gerçekten bekçilik yaptığını gösterir. |
| Denetim takımı | test suite / checks | Bütün testlerin ve denetimlerin tek komutla çalıştırılması (`pnpm check`). |
| Sürekli tümleştirme | continuous integration (CI) | Her değişiklikte testlerin temiz bir bilgisayarda kendiliğinden çalıştırılması. |
| Tarafsız denetim | independent code review | İşi yazmamış ayrı bir yardımcının, yazılanı bozmaya çalışarak incelemesi. |
| Tasarım denetimi | design review | Kod yazılmadan önce planın "ne ters gidebilir" diye incelenmesi. |
| Karar kaydı | architecture decision record (ADR) | Önemli bir seçimin ne olduğunu, nedenini ve vazgeçilen seçenekleri yazan kısa doküman (`docs/kararlar/`). |
| Kabul ölçütü | acceptance criterion | Bir işin bitmiş sayılması için sağlanması gereken koşul. |
| Bekleme listesi | backlog | Şimdi yapılmayan ama unutulmaması gereken işlerin listesi. |
| Kapsam büyümesi | scope creep | Bir işin ortasında yeni isteklerin eklenmesiyle işin fark edilmeden büyümesi. |
| Bağımlılık | dependency | Kendimiz yazmayıp hazır aldığımız yazılım parçası. |
| Alt ajan | subagent | Koordinatörün bir işi verdiği ayrı yapay zekâ yardımcısı. |
| Pilot dönem | pilot phase | Ürünün herkese açılmadan önce seçilmiş ilk kullanıcılarla denendiği dönem. |
| Fiyat paketi | pricing plan / tier | Firma hesabının ödediği abonelik türü (örneğin ücretsiz ya da ücretli); kaç proje ve kullanıcı olabileceğini belirler. Projeye kurulan hazır "paket" ile karıştırılmamalı. |

## Programın parçaları

| Terim | İngilizcesi | Ne demek |
| --- | --- | --- |
| Ön yüz | frontend | Kullanıcının tarayıcıda gördüğü ekranlar. |
| Arka uç, sunucu | backend, server | Ekranların arkasında çalışan, istekleri karşılayan ve veri tabanıyla konuşan program. |
| Uç nokta | API endpoint | Sunucunun tek bir işi yapan adresi (örneğin "giriş yap"). Ekranlar sunucuyla bunlar üzerinden konuşur. |
| Veri tabanı | database | Bütün verinin düzenli tablolar halinde saklandığı yer. Biz PostgreSQL kullanıyoruz. |
| Docker | Docker (container) | Bir programı (bizde veri tabanını) bilgisayara kurmadan, kapalı bir kutu içinde çalıştıran araç. |
| İmaj | image (container image) | Docker'ın çalıştırdığı hazır kutunun kalıbı; programı ve onun ihtiyaç duyduğu hazır parçaları içerir (örneğin resmî `postgres:18` imajı). |
| Geliştirme ortamı | development environment | Programın yazılıp denendiği yer; şu an sizin bilgisayarınız. |
| Deneme ortamı | staging environment | Yeniliklerin gerçek kullanıcılara açılmadan önce denendiği ayrı kopya. |
| Canlı ortam | production | Gerçek kullanıcıların kullandığı kurulum. |
| Barındırma | hosting | Programın ve veri tabanının bir sunucuda çalıştırılması. |
| Kendi sunucusuna kurulum | self-hosted / on-premises | Programın müşterinin kendi bilgisayarlarına kurulması. |
| Motor | engine | Proje tanımını okuyup ona göre davranan çekirdek program. Boruya ya da belirli bir müşteriye özel hiçbir şey içermez. |

## Proje tanımı

| Terim | İngilizcesi | Ne demek |
| --- | --- | --- |
| Proje tanımı | project definition | Bir projenin kural kitabı: hangi tablolar, hangi sütunlar, hangi adımlar, kim neyi onaylar. |
| Tanım sürümü | definition version | Kural kitabının bir baskısı. Her değişiklik yeni bir baskı çıkarır; eskiler saklanır ve değişmez. |
| Yama | patch | Kural kitabına yapılan tek bir değişikliğin kaydı: "şunu ekle, şunu değiştir". |
| Paket | package | Hazır kural seti. Örnek: boru paketi weld log'u, muayeneleri ve NDT'yi getirir. |
| Firma şablonu | company template | Bir projede kurduğunuz düzenin (tablolar, sütunlar, seçenekler, kartlar, roller) firma hesabında adıyla saklanan kopyası. Yeni proje onunla açılabilir; kayıt ve kişi taşımaz. Firma hesabındaki listesinin adı "Proje şablonları"dır. "Belge şablonu" başka bir şeydir: raporun basıldığı Excel ya da Word dosyası. |
| İş kolu | discipline | Projedeki işin türü: boru, çelik, tank gibi. Menünün başında seçilir; her iş kolunun kendi bölümleri vardır, ortak bölümler hepsinde aynıdır. Projede tek iş kolu varsa yalnız adı yazar. |
| Modül | module | Paketin içindeki bir bölüm; menüde bir başlık olarak görünür. Ekranda "bölüm" denir. |
| Şema | schema | Bir verinin hangi biçimde olması gerektiğini tarif eden kural dosyası. |
| Doğrulayıcı | validator | Kural kitabını okuyup hatalarını bulan parça. Hatalı bir tanım projeye uygulanmaz. |
| İş akışı | workflow | Bir kaydın geçtiği adımlar: gönderim, onay, ret. |
| Rol | role | Bir kişinin projede neleri yapabileceğini belirleyen yetki seti. |
| Yükleme | upload (import) | Excel dosyasındaki satırların programa alınması. Olmayan eklenir, aynı olan atlanır, farklı olan onayla değişir; bütün olarak geri alınabilir. Ekranda "içe aktarma" denmez. |
| Eşleme | matching (mapping) | Dosyadaki hangi sütunun ve yazımın programda neye karşılık geldiği. Projede saklanır, sonraki yüklemede yeniden sorulmaz. |
| Yüklenen sonuç | loaded value | NDT raporu programa girilmeden, Excel'den gelen sonuç. Rapor gelince onunla karşılaştırılır. |
| Uymayan metin | unfit text | Dosyadan gelen, sütununa uymayan ya da programda tanımlı olmayan yazı ("WPS-09", tarih sütununda "K-014"). Hücrede kırmızı durur, orana ve sayıma girmez; hücre düzeltilince gider. "Yüklemeden kalanlar" listesinde "Tanımsız" ve "Sütununa uymayan" diye durur. |
| Düzeltme önerisi | fix proposal | Yüklenen dosyada yanlış sütuna yazılmış değerleri yerine taşıma önerisi. Onaylanmadan uygulanmaz. |
| Kontrol edin | please check | Biçimi doğru ama mantığı şüpheli değerlerin listesi: VT tarihi kaynak tarihinden önce gibi. Hücrede sarı işaret vardır. |
| Toplanan değer | rollup | Başka kayıtlardan kendiliğinden hesaplanan alan (örneğin kaynağın son RT sonucu). |
| Ortak düzen | shared layout | Bir tablonun projedeki herkes için sütun sırası ve hangi sütunların gizli başladığı. Yönetici değiştirir, değişince herkes ona geçer. Yetki değildir. |
| Kişisel düzen | personal arrangement | Kişinin yalnız kendi ekranında yaptığı sıra ve gizleme. Ortak düzenin üstüne kurulur; başkasının ekranını etkilemez. |
| Herkes için gizle | hide for everybody | Sütun herkesin tablosunda gizli başlar. İsteyen "Sütunlar"dan kendi ekranında açar; içindeki bilgi silinmez. |
| Kaldırılmış sütun | removed (archived) column | Her ekrandan kalkmış, bilgisi arşivde duran sütun. Yönetici geri getirebilir. |
| Kapalı seçenek | option turned off | Listeden silinmemiş ama artık seçilemeyen seçenek. Eski kayıtlarda adıyla okunur, yeni kayıtta sunulmaz; yönetici "Seçenekleri düzenle"den yeniden açabilir. |

## Kişiler ve davet

| Terim | İngilizcesi | Ne demek |
| --- | --- | --- |
| Firma hesabı | company account | Müşterinin programdaki hesabı; projeler bunun altında açılır. |
| Hesap sahibi | account owner | Firma hesabını yöneten kişi: bütün projeleri görür ve yönetir, kişileri davet eder ve çıkarır. Birden fazla olabilir, hiçbir zaman sıfır olmaz. |
| Sahipliği devretme | ownership transfer | Önce yeni bir hesap sahibi eklemek, sonra kendi sahipliğini bırakmak. |
| Taraf | party | Projede yer alan ana yüklenici, taşeron, işveren ya da muayene kuruluşu. Firma hesabıyla karıştırılmamalı. |
| İş atama | assignment | Projenin yetkili kişisinin bir kaydı (örneğin bir kaynağı) muayene firmasına vermesi. Firma yalnız kendisine atanan işi ve o işin belgelerini görür. Atama bitirilince iş firmaya kapanır; kimin ne zaman atadığı ve bitirdiği silinmez. |
| Tork kaydı | torque record | Flanşlı bağlantının cıvatalarının hangi tarihte, hangi kuvvetle ve kim tarafından sıkıldığının kaydı. Kaynaktaki fit-up ve gözle muayenenin yerini tutar. |
| Davet | invitation | Bir kişiye projede rol ve taraf veren çağrı. Bağlantısı bir kez kullanılır, 7 gün geçerlidir ve yalnız davetin yapıldığı e-posta adresiyle kabul edilir. |
| Üyelik | membership | Bir kişinin bir projedeki yeri: rolü ve tarafı. |
| Pasif üyelik | inactive membership | Projeden çıkarılan kişinin kapatılmış üyeliği. Satır silinmez; kişi projeye giremez ama eski kayıtlarda adı kalır, gerekirse yeniden etkinleştirilir. |
| Yönetim yetkisi olan rol | role with management permission | Projenin kurallarını değiştirebilen, kişi yönetebilen ya da yapay zekâ harcaması yapabilen rol. Yalnız hesap sahibi verir. |

## Veri tabanı ve güvenlik

| Terim | İngilizcesi | Ne demek |
| --- | --- | --- |
| Tablo | table | Aynı türden bilgilerin satır satır durduğu liste. |
| Satır, sütun | row, column | Tablodaki tek bir kayıt; kaydın tek bir bilgisi. |
| Göç | migration | Veri tabanının yapısını değiştiren sıralı dosya. Tablolar bunlarla kurulur. |
| Dizin | index | Aramayı hızlandıran, kitabın arkasındaki fihrist gibi bir yapı. |
| Yalıtım | tenant isolation | Bir firmanın ya da projenin verisinin başkasına görünmemesi. Bizde bunu veri tabanının kendisi zorlar. |
| Çok kiracılı | multi-tenant | Birçok müşterinin aynı kurulumu, birbirini görmeden kullanması. |
| Satır düzeyi güvenlik | row-level security (RLS) | Veri tabanının her satır için "bu oturum bunu görebilir mi" diye bakması. Yalıtımın nasıl sağlandığı. |
| Uygulama hesabı | application role | Programın veri tabanına bağlandığı kısıtlı hesap. Silme yapamaz, şifreleri göremez. |
| Yönetici hesap | owner / admin role | Veri tabanının sahibi olan hesap. Yalnız kurulumda kullanılır. |
| En az yetki | least privilege | Her hesaba yalnız işini yapmaya yetecek kadar yetki verilmesi ilkesi. |
| Yumuşak silme | soft delete | Kaydın gerçekten silinmeyip "silindi" diye işaretlenmesi. Geri getirilebilir. |
| Denetim izi | audit trail | Kim, ne zaman, neyi değiştirdi kaydı. |
| Ayrılmalı görev | separation of duties / four-eyes principle | Bir işi gönderen ile onaylayan aynı kişi olamaz kuralı (dört göz ilkesi). |
| Kimlik doğrulama | authentication | "Bu kişi gerçekten kim?" sorusunun cevabı; giriş yapmak. |
| Yetkilendirme | authorization | "Bu kişi bunu yapabilir mi?" sorusunun cevabı. |
| Şifre özeti | password hash | Şifrenin geri çevrilemeyen karışık hali. Veri tabanında şifrenin kendisi değil bu durur. |
| Oturum | session | Giriş yaptıktan sonra, çıkış yapana kadar "bu kişi giriş yapmış" bilgisinin tutulması. |
| Çerez | cookie | Tarayıcının sakladığı küçük bilgi. Oturumun hangi kişiye ait olduğunu sunucuya bildirir. |
| İki adımlı doğrulama | two-factor authentication (2FA / MFA) | Şifreye ek olarak ikinci bir kanıt istenmesi (örneğin telefondaki kod). |
| Tek oturum açma | single sign-on (SSO) | Şirket hesabıyla, ayrı şifre olmadan giriş. |
| Deneme sınırlama | rate limiting | Art arda çok sayıda denemenin yavaşlatılması ya da geçici olarak reddedilmesi. |
| Yedek | backup | Verinin başka bir yerde saklanan kopyası. |
| Bilinen açık | known vulnerability (CVE) | Bir yazılım parçasında bulunup herkese duyurulmuş güvenlik zayıflığı. Güvenlik taraması, kullanılan parçalarda bunları arar. |
| Alan adı doğrulama | domain verification | Bir şirketin kendi alan adının (örneğin e-posta adreslerindeki @ sonrası) gerçekten ona ait olduğunu, alan adı ayarlarına eklenen bir kayıtla kanıtlaması. |

## Ekranda nasıl yazılır

Proje sahibinin 23 Aralık 2026 kararı (`docs/acik-kararlar.md`, 113): sahada İngilizce söylenen terim, Türkçe ekranda **ad ve başlık** olarak İngilizce yazılır. **Cümle düz Türkçedir.** İkisi karışmaz.

- **Ad ve başlık İngilizcedir:** tablo, sayfa, sütun, sütun grubu, adım, durum ve seçenek adları. Bütünüyle İngilizce yazılır: "Weld date"; "Weld tarihi" değil.
- **Cümle Türkçedir:** uyarı, hata, onay sorusu, yardım metni, bölüm açıklaması. "Kaynakçının sertifikası bitti." İngilizce terim cümlede Türkçe ek almaz: "Welder'ın", "weld'in" yazılmaz.
- **Düğme ve eylem de Türkçedir:** "İzometri yükle", "Seçili kaynaklardan NDT talebi aç".
- **Sahada Türkçe cümlede de söylenen adlar cümlede durur:** fit-up, spool, punch, heat no, weld log, WPS, PQR, NDT, RT, VT.
- **Cümle bir sütunu adıyla anıyorsa** adı tırnakla ve eksiz yazılır: "Weld date" sütunu boş olamaz.
- **Kararsız kalınan ad İngilizce yazılır.**

| Adda yazılan | Adda yazılmayan (cümlede yazılan) |
| --- | --- |
| Weld, Weld date, Weld no, Weld type | Kaynak, Kaynak tarihi |
| Welder, Welder no, Welder qualification test | Kaynakçı, Kaynakçı testi |
| Welding process, Base material, Filler metal, Consumable | Kaynak yöntemi, Ana malzeme, Dolgu, Sarf malzeme |
| Inspection, Visual inspection, Fit-up inspection, Inspection plan (ITP) | Muayene, Gözle muayene, Denetim |
| Repair, Penalty, Accept, Reject, Reject rate | Tamir, Ceza, Kabul, Ret, Ret oranı |
| Defect, Defect type, Defect length | Hata, Hata tipi |
| Isometric, Line, Piping class, Fluid, Spool, Drawing, Revision | İzometri, Hat, Boru sınıfı, Akışkan, Çizim |
| Diameter, Thickness, Position, Heat no | Çap, Et kalınlığı, Pozisyon, Isı no |
| Test package, Test pressure, Punch, Punch list | Test paketi, Test basıncı |
| Qualification, Certificate no, Calibration date | Yeterlilik, Sertifika no |
| Request, Report no, Report date (NDT sütunlarında) | Talep, Rapor no |
| Observation / NCR, Corrective action | Gözlem, Uygunsuzluk, Düzeltici faaliyet |
| Root, Cap (altında Welder 1, Welder 2) | Kök, Kapak |
| Shop, Field, Fabrication, Erection | Atölye, Saha (kaynağın yeri), İmalat, Montaj |

**Adda da Türkçe kalanlar**

| Yazılan | Not |
| --- | --- |
| NDT oranı | Proje sahibinin verdiği ad |
| Kalite mühendisi, Kaynak mühendisi, İmalat ve saha mühendisi, Proje yöneticisi | Görev adları. "Inspector" İngilizcedir |
| Firma, Taşeron, Ana firma, İşveren, Üçüncü taraf, NDT firması | |
| Tarih, Not, Açıklama, Ad soyad, Uyruk, Durum, Tür, Sahibi | Günlük kelimeler, tek başlarına |
| Görevler, personel, hava durumu, analiz bölümleri | İçlerindeki terim İngilizcedir ("Welder monitoring") |
