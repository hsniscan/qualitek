# Kalite yönetim platformu: motor mimarisi

Dec 14, 2026 · @Hasan Basri İşcan

## Amaç ve kapsam

Ürün, inşaat ve endüstriyel projeler için ayarlanabilir bir kalite yönetim platformudur. Müşteri hesap açar, proje oluşturur, dokümanlarını yükler; platform o projeye özel kayıt tablolarını, muayene adımlarını, raporları ve 3D saha görünümünü kurar. Kurulumu ve sonraki değişiklikleri uygulamanın içindeki yapay zekâ yapar, müşteri kullandığı kadar öder.

Bu doküman platformun çekirdeğini, yani "motoru" tarif eder. Motor, bir projenin nasıl görüneceğini ve davranacağını bir tanım dosyasından okuyan sabit yazılımdır. Boru, çelik, elektrik ya da başka bir disiplin, aynı motorun farklı tanımlarıdır.

**Kapsam içi**

- Bir hesap altında birden çok proje; her projenin verisi ve görünümü ayrı.
- Tamamen düzenlenebilir kayıt tabloları, muayene iş akışları, dashboard'lar, kurallar ve doküman şablonları.
- Yapay zekâ ile kurulum, düzenleme ve analiz; yanında yapay zekâsız çalışan sabit istatistikler.
- Kullandıkça öde bakiye sistemi.
- Excel ve PDF içe-dışa aktarma.
- 3D saha görünümü ve kurala dayalı renklendirme.
- Her değişikliğin yedeği ve geri alınabilmesi.
- Verinin bizim sunucumuzda ya da müşterinin kendi sunucusunda durabilmesi.

**İlk sürümde yok**

- İnternetsiz çalışma ve sonradan eşitleme.
- Boru dışındaki disiplinler için hazır tanımlar. Motor bunları destekler, ama ilk hazır paket boru ve kaynak olur.
- Müşterinin kendi kodunu yazıp yüklemesi.

## Geliştirme süreci

Proje, bir yazılım şirketindeki sırayla yedi aşamada ilerler ve her aşama bir sonrakinin girdisi olan somut bir çıktı üretir. Şu an 2. aşamadayız; 1. aşamanın özeti "Amaç ve kapsam" bölümündedir.

| No | Aşama | Çıktı | Bittiğinin ölçütü |
| --- | --- | --- | --- |
| 1 | Keşif ve gereksinimler | Ürün gereksinim dokümanı: kullanıcı tipleri, senaryolar, kapsam | Kapsam içi ve kapsam dışı listesi onaylı |
| 2 | Mimari | Bu doküman ve karar kayıtları | "Kararlar" bölümü kapanmış |
| 3 | Detaylı tasarım | Tanım dosyasının şeması, veri tabanı şeması, ekran taslakları | Boru projesi kâğıt üzerinde bu şemayla eksiksiz tarif edilebiliyor |
| 4 | Geliştirme | Çalışan yazılım, iki haftalık dilimler halinde | Her dilimin sonunda denenebilir bir sürüm |
| 5 | Test | Otomatik testler ve gerçek proje verisiyle deneme | Örnek boru projesi baştan sona kurulup kullanılabiliyor |
| 6 | Pilot | Tek bir gerçek projede sahada kullanım | Pilot kullanıcılar günlük işini bu sistemde yapıyor |
| 7 | Yayın ve bakım | Satışa açık sürüm, izleme, destek | Ödeme alınabiliyor, yedekler doğrulanmış |

**Çalışma kuralları**

- Kod bir sürüm kontrol deposunda (Git) durur; her değişiklik ayrı bir dal ve inceleme ile girer.
- Her özellik önce kısa bir şartname olarak yazılır, sonra kodlanır.
- Mimariyi etkileyen her karar, gerekçesiyle birlikte kısa bir karar kaydı olarak saklanır.
- Her dilimin sonunda çalışan sürüm gösterilir; gösterilemeyen iş bitmiş sayılmaz.

## Temel ilkeler

Mimarinin tamamı tek bir kurala dayanır: yapay zekâ müşteri için kod yazmaz, projenin tanımını değiştirir. Diğer altı ilke bu kuralın sonucudur.

1. **Tanım, kod değil.** Bir projeyi diğerinden ayıran her şey (tablolar, alanlar, adımlar, ekranlar, renk kuralları) veri olarak saklanır. Motorun kodu bütün müşterilerde aynıdır.
2. **Yapay zekâ önerir, kullanıcı onaylar.** Yapay zekânın ürettiği her tanım değişikliği önce bir önizleme olarak gösterilir. Onaylanmadan projeye uygulanmaz.
3. **Her değişiklik bir sürümdür.** Hem tanımdaki hem verideki değişiklikler kim, ne zaman, neyi bilgisiyle saklanır ve geri alınabilir.
4. **Yapay zekâ olmadan da çalışır.** Kurulum bittikten sonra kayıt girişi, onaylar, raporlar ve sabit istatistikler bakiye harcamaz. Yapay zekâ yalnızca kurulumda, düzenlemede ve istenen analizlerde devreye girer.
5. **Proje verisi yalıtılmıştır.** Bir projenin verisi başka bir projeden ya da başka bir müşteriden okunamaz. Bu, uygulama kodunda değil veri tabanı düzeyinde zorlanır.
6. **Tek kod, üç kurulum.** Aynı yazılım bizim bulutumuzda, müşterinin sunucusunda ve masaüstü kabuğunda çalışır. Kuruluma özel kod yazılmaz.
7. **Hazır paketler tanımdır.** "Boru ve kaynak" paketi, motorun içine gömülü bir özellik değil, sürüm taşıyan hazır bir tanım parçasıdır. Paket kurulum anında projenin tanımına kopyalanır; müşteri kopyayı değiştirir. Çelik ya da elektrik paketi aynı yolla eklenir.

## Sistemin genel görünümü

Sistem dört katmandır: istemciler, motor, yardımcı servisler ve depolar. Motorun dört modülü de davranışını proje tanımından okur.

*(Diyagram: Bütün projeler aynı motoru kullanır, farkı proje tanımı belirler (sistem katmanları · 3 istemci, motor, 3 servis, 2 depo) — özgün dokümanda)*

Yapay zekâ katmanı veriye doğrudan yazmaz; proje tanımı için öneri üretir ve öneri kullanıcı onayıyla uygulanır. Çizim okuma servisi ürettiği geometriyi 3D görüntüleyiciye verir. Bütün kalıcı veri iki depoda durur: veri tabanı ve dosya deposu.

## Hesap, proje ve yetki modeli

Yapı üç katmanlıdır: hesap (müşteri firma), proje ve kullanıcı. Bakiye hesaba aittir; veri ve tanım projeye aittir.

| Kavram | Ne tutar | Not |
| --- | --- | --- |
| Hesap | Firma bilgisi, bakiye, fatura geçmişi, kullanıcı listesi | Bir müşteri bir hesaptır |
| Proje | Tanım dosyası, kayıtlar, dosyalar, 3D modeller | Bir hesapta istenen sayıda proje olur |
| Kullanıcı | Kimlik ve giriş bilgisi | Bir kullanıcı birden çok projede farklı rollerle bulunabilir |
| Rol | Projeye özel yetki kümesi | Roller de tanımın parçasıdır, proje bazında düzenlenir |
| Taraf | Ana yüklenici, taşeron, müşteri temsilcisi gibi firma etiketi | Kayıtları firmaya göre süzmek ve kısıtlamak için |

**Yetkiler dört düzeyde verilir**

- Modül: kullanıcı bu modülü görebilir mi.
- Kayıt türü: oluşturma, okuma, düzenleme, silme.
- İş akışı adımı: bu adımı kim onaylayabilir ya da reddedebilir.
- Alan: hassas alanları kim görebilir ya da değiştirebilir.

**Hesap düzeyinde üç sabit rol vardır**

- Hesap sahibi: bakiye yükler, proje açar ve siler, her projeye kişi davet eder ve çıkarır.
- Proje yöneticisi: bir projenin tanımını değiştirir, yapay zekâ ile düzenleme yapar ve o projeye kişi davet eder; başka bir proje yöneticisi atayamaz (karar 0013).
- Üye: yalnızca kendisine verilen proje rolleriyle çalışır.

Tanımı değiştirme yetkisi ayrı tutulur, çünkü yapay zekâ ile yapılan her düzenleme bakiye harcar ve bütün proje kullanıcılarını etkiler.

## Proje tanımı

Proje tanımı, bir projenin bütün yapısını tutan tek bir sürümlü belgedir ve dokuz parçadan oluşur. Motor bu belgeyi okuyarak ekranları, formları, onay adımlarını ve raporları üretir.

| Parça | Ne tarif eder | Boru projesinden örnek |
| --- | --- | --- |
| Kayıt türleri | Tablolar, alanları ve alan tipleri (metin, sayı, tarih, seçim, dosya, fotoğraf, bağlantı) | Kaynak, spool, izometri, kaynakçı, WPS, NDT talebi, test paketi |
| İlişkiler | Kayıt türleri arasındaki bağlar ve birleşik anahtarlar | Kaynak, ISO no + spool no + kaynak no ile tanınır; NDT talebi birçok kaynağa bağlanır |
| İş akışları | Bir kaydın geçtiği adımlar, her adımın formu, onaylayanı ve ret yolu | Fit-up muayenesi → fit-up onayı → kaynak muayenesi → onay |
| Kurallar | Koşul sağlandığında alan dolduran ya da kayıt açan otomatik işlemler | Hat sınıfı ve akışkana göre RT yüzdesi; ret alan kaynakçıya ceza kaynağı atama |
| Hesaplamalar | Kayıtlardan türetilen değerler ve sabit istatistikler | Kaynakçı ret oranı, günlük inch-dia, NDT bekleyen iş |
| Görünümler | Listeler, formlar, dashboard'lar ve içlerindeki grafikler | Weld log tablosu, ilerleme panosu |
| Şablonlar | Excel ve PDF çıktılarının kalıpları ve alan eşleştirmeleri | NDT talep formu, test paketi kapak sayfası |
| 3D katmanları | Hangi veriye göre neyin hangi renkte gösterileceği | İmalat durumu, saha durumu, test paketine göre renk |
| Roller | Proje rolleri ve yetkileri | QC mühendisi, saha müfettişi, taşeron |

**Modül kavramı.** Modül, bu parçalardan bir grubun sahibidir: birkaç kayıt türü, onların iş akışları, kuralları, görünümleri ve şablonları. Her parça ait olduğu modülü kendisi söyler. "NDT" ya da "Test paketleri" birer modüldür. Modüller paketlerle gelir: paket, bir ya da birkaç modülü taşıyan, kurulabilen ve sürüm taşıyan birimdir. Müşteri modül ekleyip çıkarabilir, bir modülü kopyalayıp değiştirebilir. Yeni bir modül kod gerektirmez; motorun zaten bildiği yapı taşlarından kurulur. Paket, modül ve proje tanımı ilişkisi `docs/kararlar/0002-modul-ve-paket-modeli.md` dosyasındadır.

**Motorun yapı taşları sabittir.** Tanım yalnızca motorun desteklediği alan tiplerini, adım tiplerini, kural işlemlerini ve grafik tiplerini kullanabilir. Bir müşteri bu listede olmayan bir şey isterse, o yapı taşı motora bizim tarafımızdan eklenir ve bütün müşterilere açılır.

**Örnek.** Muayene akışına "ölçü kontrol" adımı eklemek, tanımda şu kadar bir değişikliktir:

```json
{
  "workflow": "kaynak_muayene",
  "steps": [
    { "id": "fitup", "form": "fitup_formu", "approver": "saha_mufettisi" },
    { "id": "olcu_kontrol", "form": "olcu_formu", "approver": "qc_muhendisi" },
    { "id": "kaynak", "form": "kaynak_formu", "approver": "saha_mufettisi" },
    { "id": "onay", "approver": "qc_muhendisi", "on_reject": "kaynak" }
  ]
}
```

**Tanımın doğrulanması.** Her tanım değişikliği uygulanmadan önce otomatik denetimden geçer: şema geçerli mi, silinen alanı kullanan bir kural ya da şablon var mı, mevcut kayıtlar yeni yapıya uyuyor mu. Denetimden geçmeyen değişiklik uygulanmaz.

## Veri saklama, sürümleme ve yedekleme

Her projenin kayıtları kendi ayrılmış alanında durur ve silinen ya da değiştirilen hiçbir şey gerçekten kaybolmaz. Yalıtımın teknik biçimi (proje başına ayrı veri tabanı ya da ayrı şema) "Teknoloji seçimi" bölümünde karara bağlanır.

**Dört tür veri vardır**

| Tür | İçerik | Nerede durur |
| --- | --- | --- |
| Platform verisi | Hesaplar, kullanıcılar, bakiye defteri, proje listesi | Ortak platform veri tabanı |
| Proje tanımı | Önceki bölümdeki belge ve bütün eski sürümleri | Projenin kendi alanı |
| Proje kayıtları | Kaynaklar, muayeneler, talepler ve diğer bütün kayıtlar | Projenin kendi alanı |
| Dosyalar | PDF, fotoğraf, Excel, 3D model dosyaları | Dosya deposu, proje bazında ayrılmış klasörlerde |

**Geri alma üç katmanlıdır**

1. **Kayıt geçmişi.** Her kaydın her değişikliği eski ve yeni değeriyle, kimin ne zaman yaptığıyla saklanır. Tek bir kayıt ya da tek bir alan eski haline döndürülebilir.
2. **Çöp kutusu.** Silinen kayıtlar işaretlenir, veri tabanından kaldırılmaz. Süre sınırı proje ayarıdır; varsayılan 90 gün.
3. **Tam yedek.** Projenin tamamı (tanım, kayıtlar, dosyalar) her gece tek bir paket olarak yedeklenir. Bu paket başka bir sunucuya ya da müşterinin bilgisayarına indirilebilir ve oradan geri yüklenebilir.

**Toplu işlemler ayrıca korunur.** Excel içe aktarma, toplu kural uygulama ve yapay zekânın yaptığı tanım değişiklikleri tek bir "işlem" olarak kaydedilir. Bir işlem, etkilediği yüzlerce kayıtla birlikte tek tıkla geri alınır.

**Yerel kopya.** Müşteri isterse gece yedeği kendi bilgisayarındaki ya da ağındaki bir klasöre otomatik iner. Paket açık bir biçimdedir: kayıtlar Excel ve CSV olarak, dosyalar klasör yapısında, tanım JSON olarak. Platform kapansa bile müşteri verisine ulaşır.

## Yapay zekâ katmanı

Yapay zekâ dört işte kullanılır ve hiçbirinde veri tabanına ya da koda doğrudan dokunmaz. Yalnızca motorun ona verdiği sınırlı araçları çağırır; her çağrı ölçülür ve bakiyeden düşülür.

| İş | Girdi | Çıktı | Onay |
| --- | --- | --- | --- |
| Kurulum | Müşterinin yüklediği dokümanlar: weld log Excel'i, form şablonları, prosedürler, ITP | Projenin ilk tanım taslağı | Kullanıcı taslağı inceler, düzeltir, onaylar |
| Düzenleme | Sohbetle verilen istek: "ölçü kontrol adımı ekle", "boruları test paketine göre boya" | Tanımda bir değişiklik önerisi, önce-sonra farkıyla | Kullanıcı onaylar; değişiklik yeni tanım sürümü olur |
| Belgeden veri çıkarma | İzometri PDF'i, NDT raporu, sertifika | Kayıt taslakları ve her biri için güven notu | Şüpheli olanlar inceleme kuyruğuna düşer |
| Analiz | Projenin kayıtları ve sabit istatistikleri | Haftalık kaynakçı performansı, ret nedenleri, iyileştirme önerileri | Rapor arşive kaydedilir; önerilen aksiyonlar göreve dönüştürülebilir |

**Güvenlik sınırları**

- Yapay zekânın çıktısı her zaman tanım ya da kayıt taslağıdır, çalıştırılabilir kod değildir.
- Çıktı, kullanıcıya gösterilmeden önce tanım denetiminden geçer. Geçersiz öneri kullanıcıya ulaşmaz, yapay zekâya hata olarak geri döner.
- Yapay zekâ yalnızca içinde çalıştığı projenin verisini görür.
- Yüklenen dokümanların içindeki metin veri sayılır; içinde talimat gibi görünen ifadeler uygulanmaz.

**Sabit ve yapay zekâlı analiz ayrımı.** Ret oranı, günlük üretim ve bekleyen iş gibi sayılar tanımdaki hesaplamalardan gelir ve ücretsizdir. Yapay zekâ bu sayıları yeniden hesaplamaz; onları yorumlar ve açıklar. Böylece aynı rapor her açılışta aynı sayıyı gösterir.

**Model bağımsızlığı.** Motor tek bir model sağlayıcısına bağlanmaz. Bütün çağrılar tek bir ara katmandan geçer; hangi iş için hangi modelin kullanılacağı ayardır. Müşteri kendi sunucusuna kurulumda kendi model anahtarını da kullanabilir.

## Kredi ve faturalama

Müşteri hesabına ABD doları olarak ön ödemeli bakiye yükler ve her yapay zekâ işlemi gerçek maliyeti artı bizim payımız kadar bakiyeden düşer. Bakiyenin tek doğru kaynağı bizim veri tabanımızdaki defterdir; ödeme sağlayıcısı yalnızca yükleme işlemini yapar.

**Bakiye defteri.** Defter yalnızca ekleme yapılan bir kayıt listesidir; hiçbir satır değiştirilmez ya da silinmez. Bakiye, satırların toplamıdır.

| Satır türü | Ne zaman yazılır |
| --- | --- |
| Yükleme | Ödeme sağlayıcısı ödemeyi onayladığında |
| Ayırma | Yapay zekâ işlemi başlamadan önce, tahmini tutar kadar |
| Kullanım | İşlem bitince, modelin bildirdiği gerçek kullanım kadar; ayırma kapatılır |
| Düzeltme | İade, hediye bakiye ya da hata telafisi |

**İşlem akışı**

1. Kullanıcı bir yapay zekâ işi başlatır. Motor tahmini maliyeti gösterir.
2. Bakiye yeterliyse tahmini tutar ayrılır. Yetersizse iş başlamaz.
3. İş çalışır. Ara katman, kullanılan girdi ve çıktı miktarını kaydeder.
4. Gerçek maliyet hesaplanır, ayrılan tutar kapatılır, fark bakiyeye döner.
5. İş başarısız olursa ayrılan tutarın tamamı geri döner.

**Fiyatlandırma ayardır.** Her iş türü için model maliyetinin üstüne eklenen pay bir ayar tablosunda durur. Kullanıcı her işlemin maliyetini, hangi projede ve kim tarafından yapıldığını bir kullanım ekranında görür. Hesap sahibi proje başına aylık harcama sınırı koyabilir.

**Yapay zekâ dışındaki ücretler.** Kullanıcı sayısı, proje sayısı ya da depolama için ayrı bir abonelik ücreti alınıp alınmayacağı bir iş kararıdır ve "Kararlar" bölümündedir. Defter yapısı ikisini de destekler. Yön 21 Aralık 2026'da belirlendi (`docs/acik-kararlar.md`, 18. karar): ücret firma hesabına bağlıdır; ücretsiz bir deneme ve ücretli fiyat paketleri olur, ücretli pakette proje ve kullanıcı sayısı artar. Paketler için kesinleşen tek sayı ileride ücretsiz pakette 1 firma hesabı ve 2 projedir; öteki sınırlar ve fiyatlar Faz 3'teki bakiye ve ödeme işlerinden önce belirlenir. Paketler geldiğinde sınırlar sabit sayı yerine firma hesabının paketinden okunur; o güne kadar herkes için aynı sınırlar geçerlidir (karar 0011).

**Kendi sunucusuna kuran müşteri.** İki seçenek vardır: müşteri kendi model anahtarını kullanır ve bize yalnızca lisans ücreti öder, ya da yapay zekâ çağrıları bizim bulutumuzdan geçer ve bakiye sistemi aynen çalışır.

## İçe-dışa aktarma ve doküman üretimi

Her kayıt türü Excel'e alınabilir ve Excel'den yüklenebilir; her form ve rapor müşterinin kendi şablonuyla PDF ya da Excel olarak üretilebilir. Bunların hepsi tanımdaki şablonlar ve eşleştirmelerle çalışır.

**Excel içe aktarma dört adımdır**

1. Kullanıcı dosyayı yükler ve hedef kayıt türünü seçer.
2. Sütunlar alanlarla eşleştirilir. Eşleştirme bir kez yapılır ve şablon olarak saklanır; yapay zekâ ilk eşleştirmeyi önerebilir.
3. Motor her satırı denetler ve üç gruba ayırır: yeni kayıt, mevcut kaydı güncelleme, sorunlu satır. Kullanıcı sonucu görür.
4. Onaylanan satırlar tek bir işlem olarak yazılır. İşlem bütün olarak geri alınabilir.

**Doküman şablonları.** Müşteri kendi Excel ya da Word kalıbını yükler ve boşlukları alanlara bağlar. Motor kalıbı kayıt verisiyle doldurur. Örnekler: NDT talep formu, günlük kaynak raporu, test paketi kapak sayfası, kaynakçı kimlik kartı.

**Paket çıktılar.** Birden çok belgenin birleştiği çıktılar (örneğin bir test paketinin kapak sayfası, kaynak listesi, NDT raporları ve izometrileri) tanımda bir "paket şablonu" olarak tarif edilir ve tek PDF ya da ZIP olarak indirilir.

**Zamanlanmış gönderimler.** Bir rapor belirli saatte üretilip e-posta ile gönderilebilir. Alıcı listesi ve saat proje ayarıdır.

**Tam dışa aktarma.** Proje yöneticisi projenin bütün verisini istediği an açık biçimde indirebilir. Bu, yedek paketiyle aynı biçimdir.

## 3D modül

3D modül iki ayrı parçadır: çizimlerden geometri çıkaran üretim hattı ve bu geometriyi kayıt verisiyle boyayan görüntüleyici. Aralarında tek bir ortak veri biçimi vardır; görüntüleyici geometrinin nereden geldiğini bilmez.

**Ortak veri biçimi.** Her çizim için üç liste tutulur, hepsi gerçek saha koordinatlarında (doğu, kuzey, kot):

- Parçalar: başlangıç noktası, bitiş noktası, çap, parça tipi ve bağlı olduğu kayıt (örneğin spool).
- Noktalar: konum, yön ve bağlı olduğu kayıt (örneğin kaynak).
- Doğrulama sonucu: geçti, şüpheli ya da okunamadı; yanında nedenleri.

Bu biçim boruya özel değildir. Çelik kiriş bir parça, cıvatalı birleşim bir noktadır.

**Üretim hattı beş adımdır**

1. **Okuma.** PDF'ten metin ve çizgiler alınır. Taranmış sayfalar için önce yazı tanıma çalışır.
2. **Ayrıştırma.** Başlık bilgisi, malzeme listesi, kaynak listesi, kesim boyu tablosu, koordinat etiketleri ve devam referansları ayrılır.
3. **Rota kurma.** Bilinen koordinat noktalarından başlanır; aradaki parçalar ölçüler ve izometrik yönler kullanılarak yerleştirilir.
4. **Doğrulama.** Rota uç noktası çizimdeki koordinata kapanıyor mu, inch-dia kaynak listesiyle eşit mi, metraj malzeme listesiyle tutuyor mu, dirsek sayısı aynı mı, revizyon doğru mu.
5. **İnceleme.** Şüpheli çizimler bir inceleme ekranına düşer; kullanıcı düzeltir ya da onaylar.

**Örnek izometrilerde görülenler.** Paylaşılan klasörden dört çizim incelendi. Sonuçlar üretim hattının zor kısımlarını gösteriyor:

| Bulgu | Etkisi |
| --- | --- |
| Üç çizim vektör PDF; metin okunabiliyor. Üretici AutoCAD LT. | Okuma adımı bu dosyalarda yazı tanıma gerektirmez |
| Bir çizim taranmış, elle işaretli, metin katmanı yok | Bu tür sayfalar yazı tanıma ve büyük olasılıkla elle inceleme ister |
| Mutlak koordinat sayfa başına yalnızca 3 ila 5 noktada var | Geometri koordinatlardan değil, ölçülerden ve yönlerden kurulmak zorunda |
| Ölçü sayıları çizgilere yalnızca konumla bağlı; açılı yazılmış | Rota kurma adımının en zor kısmı |
| Tablolar gerçek tablo değil, dağınık metin | Satırlar konumdan yeniden kurulur |
| Kaynak listesi, spool etiketleri, kesim boyları, devam referansları metin olarak var | Doğrulama adımı için gereken bütün veri mevcut |
| Aynı dosyanın kopyaları ve eski revizyonlar ayrı klasörlerde | Yüklemede revizyon ve kopya denetimi gerekir |

Dört çizim küçük bir örnektir; klasörün tamamı taranmadı. Taranmış sayfaların oranı bilinmiyor.

**Erken deneme sonuçları (17 Aralık 2026).** Altı alan klasöründen 24 güncel revizyon çizimle okuma ve ayrıştırma adımları denendi. 19’u vektör, 5’i taranmış; taranmış beş çizimin hepsi aynı alan klasöründen.

| Ölçüm | Sonuç (19 vektör çizim) |
| --- | --- |
| ISO no, hat no ve revizyon çıkarıldı | 19 |
| Kaynak listesi çıkarıldı | 18 |
| Malzeme tabloları çıkarıldı | 17 ve 18 (imalat ve montaj) |
| Kesim boyu tablosu çıkarıldı | 18 |
| Spool etiketleri çıkarıldı | 17 |
| Koordinat etiketleri çıkarıldı | 16 |
| Atölye inch-dia toplamı çizimdekiyle tuttu | 18 çizimin 16’sı |
| Saha inch-dia toplamı çizimdekiyle tuttu | 18 çizimin 13’ü |
| Kesim boyları toplamı boru miktarıyla tuttu | 17 çizimin 15’i |

Üç çizim görüntüyle elle karşılaştırıldı ve kaynak, koordinat ve kesim listelerinde fark bulunmadı. Eksiklerin çoğu çizimde o bilginin gerçekten bulunmamasından kaynaklanıyor. Saha inch-dia uyuşmazlıklarının nedeni kesinleşmedi; harf ekli kaynak numaraları (7A gibi) olası nedendir.

Rota kurma adımı denenmedi, yalnızca gözlendi. Boru eksen çizgileri kalınlıklarıyla (yaklaşık 2 ila 2,5 punto) diğer çizgilerden ayrılabiliyor; katman adı ya da renk farkı yok. Ölçü sayılarını yalnızca yakınlıkla doğru boru parçasına bağlamak yetersiz kalıyor. Değerlendirme: okuma ve ayrıştırma vektör çizimlerde güvenilir çalışıyor; bağlı bir 3D rota kurmak hâlâ hattın zor ve kanıtlanmamış kısmı.

**Başka girdi biçimleri.** Tasarım yazılımından alınan yapısal dosyalar (PCF, IDF, IFC) varsa üretim hattının 1. ila 3. adımları atlanır ve sonuç çok daha güvenilirdir. Motor her iki yolu da aynı ortak biçime indirir.

**Görüntüleyici.** Renk ve görünürlük, tanımdaki 3D katmanlarından gelir. Bir katman şunu söyler: hangi kayıt türüne bak, hangi alanın hangi değerinde hangi rengi kullan. "Test paketine göre boya" ya da "testi biten paketleri yeşil yap" yeni bir katman tanımıdır; görüntüleyicinin kodu değişmez. Parçaya tıklamak bağlı kaydı açar; arama bir çizime, spool'a ya da kaynağa odaklanır.

**Zemin.** Genel yerleşim planı resim olarak zemine serilir ve iki bilinen noktayla koordinatlara oturtulur. Alan kutuları ve etiketler tanımın parçasıdır.

## Genişleme noktaları

Motor yedi genişleme noktası üzerinden büyür: yeni bir disiplin, yeni bir tanım ve gerekirse bu noktalardan birine eklenen yeni bir yapı taşıdır; çekirdek değişmez. İlk sürüm her noktayı en az bir örnekle kullanır, böylece arayüzler baştan sınanmış olur.

| Genişleme noktası | Ne eklenir | İlk sürümdeki örnek | Sonraki paketlerdeki örnek |
| --- | --- | --- | --- |
| Alan tipi | Yeni bir veri giriş bileşeni | Metin, sayı, tarih, seçim, dosya, fotoğraf | Çizim alanı: kaynak ağzı ve paso tasarımı |
| Adım tipi | İş akışında yeni bir adım türü | Form doldurma, onay, ret | Tanık ve durma noktası, periyodik görev (prezervasyon) |
| Kural kütüphanesi | Bir standardın hazır kural seti | Hat sınıfına göre NDT yüzdesi | WPS kapsam hesapları, tank dikişleri için RT kuralları |
| Geometri üretici | Bir kaynaktan ortak 3D biçimini üreten servis | Boru izometrisi | Tank plaka yerleşimi, ekipman modeli, çelik yapı |
| 3D katmanı | Kayıt verisinden renk ve görünürlük kuralı | İmalat durumu, saha durumu | Montaj yüzdesi, kaplin ayarı yapılanlar, flanş bağlantısı tamamlananlar |
| Hazır paket | Kurulabilen, sürüm taşıyan modül grubu; bir disiplin ya da disiplinler arası ortak iş | Ortak (`core`), kaynak (`welding`), boru (`piping`) | WPS ve WPQR yönetimi, statik ekipman, döner ekipman, tank, çelik |

**Yedinci nokta: dış veri kaynağı.** Motorun dışından düzenli gelen veri, proje konumuna ve tarihe bağlı bir kayıt türü olarak içeri alınır. İlk örnek hava durumudur: geçmiş günlerin ölçümleri ve önümüzdeki günlerin tahmini (sıcaklık, rüzgâr, yağış, nem) her gün otomatik çekilir. Bu veri üç yerde kullanılır: günlük raporlarda o günün havası, kurallarda sınır denetimi (örneğin rüzgâr ya da nem sınırı aşıldığında kaynak ve boya kayıtlarına uyarı) ve analizlerde üretim düşüşünün hava ile ilişkisi. Tahminin güvenilirliği ilk haftadan sonra belirgin düşer; ikinci hafta planlama için yön gösterir, kesin sayılmaz.

**Disiplinler ayrı sistem değil, aynı projenin paketleridir.** Boru, tank, çelik ve ekipman tek bir projenin içinde yan yana kurulur. Kullanıcı sol menünün başında disiplin seçer; menüde o disiplinin modüllerini ve altında "Ortak" grubunda ortak paketlerin modüllerini görür; arka planda veri tabanı, kullanıcılar ve 3D sahne tektir. Kaynakçılar, WPS’ler, uygunsuzluklar ve görevler disiplinler arasında ortaktır ve ortak paketlerde (`core`, `welding`) durur; ayrı sistemlerde bunların her biri kopyalanmak ve eşitlenmek zorunda kalırdı. Proje genel ilerlemesi ve tek 3D saha görünümü de ancak ortak veriyle mümkündür.

**Temeli genel tutan beş tasarım kuralı**

1. **3D nesnesi disiplinden bağımsızdır.** Her 3D nesne, bir kayda bağlı bir parçadır. Veri biçiminde boruya özel hiçbir alan yoktur; çap ya da malzeme gibi bilgiler bağlı kayıtta durur.
2. **Nesne tek parça da olabilir, parçalı da.** Skid üzerindeki bir ekipman tek nesnedir; parçalı gelen bir ekipman, parçalarından oluşan bir üst nesnedir. Parçalama zorunlu değildir ve derinliği proje belirler. Parçalı nesnede ilerleme üst nesneye toplanır ve toplamın ölçüsü tanımda seçilir: parça adedi, tonaj, inch-dia, metraj ya da kayıttaki başka bir sayısal alan. Tek parça nesnede ilerleme, o nesnenin iş akışında tamamlanan adımlardan gelir.
3. **Durum 3D dosyada saklanmaz.** Renk her zaman güncel kayıttan hesaplanır. Kaplin ayarı kaydı onaylandığı an ilgili nesne renk değiştirir; modelin yeniden üretilmesi gerekmez.
4. **Muayene planı çekirdek kavramdır.** Kalemler ile muayene adımlarının matrisi (ITP) motorun yerleşik bir yapısıdır. Boru kaynağı, ekipman montajı ve tank dikişi aynı yapının farklı kalem türleridir.
5. **Tanım şeması sürüm taşır.** Motora yeni yapı taşı eklendiğinde eski proje tanımları otomatik yükseltilir; hiçbir müşteri projesi elle taşınmaz.

**Ekipman geometrisinin kaynağı.** Ekipman modeli çizimden otomatik çıkarılmaz. İki yol desteklenir: tasarım yazılımından alınan 3D dosyanın içe aktarılması ya da ekipmanın konumu ve ölçüleriyle basit gövdeler olarak temsil edilmesi. İkisi de aynı ortak biçime iner.

**Tasarım sınavı.** Detaylı tasarım, dört örnek kâğıt üzerinde aynı şemayla tarif edilebildiğinde tamamlanmış sayılır: boru hattı, depolama tankı, döner ekipman ve çelik yapı. Biri şemaya sığmıyorsa şema düzeltilir, örnek değil.

## Dağıtım

Ürün bir web uygulamasıdır ve aynı kod üç biçimde kurulur. İlk sürüm yalnızca bizim bulutumuzda çalışır; diğer ikisi aynı kodun paketlenmesidir, ayrı bir ürün değildir.

| Kurulum | Veri nerede | Kim için | Ne zaman |
| --- | --- | --- | --- |
| Bizim bulutumuz | Bizim sunucumuzda | Hızlı başlamak isteyen müşteri | İlk sürüm |
| Müşterinin sunucusu | Müşterinin kendi sunucusunda | Verisini dışarı çıkarmak istemeyen firma | Faz 5 |
| Masaüstü kabuğu | Yukarıdaki ikisinden birinde; kabuk yalnızca penceredir | Masaüstü simgesi ve yerel klasöre otomatik yedek isteyen kullanıcı | Faz 5 |

**Telefon.** Saha ekranları (muayene girişi, gözlem, punch) telefonda tarayıcıdan çalışır ve ana ekrana uygulama gibi eklenebilir. Ayrı bir mobil uygulama ilk sürümde yoktur.

**Müşteri sunucusu kurulumu.** Uygulama, veri tabanı ve dosya deposu tek bir paket olarak verilir ve tek komutla kurulur. Güncellemeler yeni paket sürümü olarak gelir; veri tabanı değişiklikleri kurulum sırasında otomatik uygulanır.

**İnternetsiz çalışma.** İlk sürümde yoktur. Sonradan eklenebilmesi için iki önlem baştan alınır: her kayıt kimliği istemcide üretilir ve bütün yazma işlemleri düzenli bir arayüzden geçer.

## Teknoloji seçimi

Önerilen yığın tek dil (TypeScript), tek veri tabanı (PostgreSQL) ve tek kurulum paketi (Docker) üzerine kuruludur. Sürüm numaraları Aralık 2026 taramasından gelir ve kurulum günü yeniden doğrulanacaktır.

| Katman | Seçim | Gerekçe |
| --- | --- | --- |
| Dil | TypeScript, ön yüz ve arka uçta | Tanım şeması tek yerde yazılır, iki tarafta da aynı denetim çalışır |
| Ön yüz | React + Vite | Tek sayfa uygulaması müşteri sunucusuna ve masaüstü kabuğuna en kolay paketlenen biçimdir |
| Arka uç | Node.js (uzun destekli sürüm) + hafif bir HTTP çatısı (Hono) | Az bağımlılık, kolay kurulum |
| Veri tabanı | PostgreSQL 18 | 19 sürümü Kasım 2026'da çıktı ([duyuru](https://postgresql.org/about/news/postgresql-19-released-3449)); bir önceki sürüm daha oturmuş |
| Sorgu katmanı | Kysely | Çalışma anında değişen yapılarla, önceden kod üretimi isteyen araçlardan daha iyi geçinir |
| Dosya deposu | S3 uyumlu depolama | Bulutta ve müşteri sunucusunda aynı arayüz |
| Arka plan işleri | PostgreSQL üzerinde iş kuyruğu | Ek bir servis gerektirmez |
| 3D | three.js | Mevcut 3D saha sitesinde kullanılan ve işe yaradığı görülen kütüphane |
| Çizim okuma | Python ile ayrı bir işçi servis (PDF kütüphaneleri) | PDF ve geometri araçları Python'da daha güçlü; ana uygulamadan bağımsız gelişir |
| Yapay zekâ ara katmanı | Kendi ince katmanımız; gerekirse LiteLLM | Hazır geçitlerin harcama sınırları ya esnek ya da deneme aşamasında ([LiteLLM](https://docs.litellm.ai/docs/proxy/budgets), [Cloudflare](https://blog.cloudflare.com/ai-gateway-spend-limits/)); bakiye mantığı bizde durmalı |
| Paketleme | Docker Compose | Müşteri sunucusuna tek komutla kurulum |

**Proje verisinin saklanma biçimi.** Öneri: bütün projeler aynı veri tabanında, ortak tablolarda durur; her satır hesap ve proje kimliği taşır ve veri tabanının satır düzeyi güvenlik kuralları bir projenin başka projeyi okumasını engeller. Kayıtların sabit alanları gerçek sütun, müşterinin tanımladığı alanlar esnek bir JSON sütunudur.

Bu, "her proje için ayrı veri tabanı" isteğinin harfiyen karşılığı değildir. Gerekçeler:

- Proje başına ayrı veri tabanı en güçlü yalıtımı verir, ama her güncellemenin yüzlerce veri tabanına tek tek uygulanmasını ve bağlantı yönetimini zorlaştırır ([AWS karşılaştırması](https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/matrix.html)).
- Yapay zekânın yaptığı tanım değişiklikleri esnek sütunda veri tabanı yapısını değiştirmeden uygulanır; geri almak da aynı kolaylıktadır.
- Ortak tabloların zayıf yanı proje bazında yedek ve geri yüklemedir. Bunu "Veri saklama" bölümündeki proje paketi karşılar.
- Tam ayrı veri tabanı isteyen büyük müşteri kendi sunucusuna kurulum alır; bu zaten ayrı bir veri tabanıdır.

Kullanıcı açısından sonuç aynıdır: proje seçilir, yalnızca o projenin verisi görülür.

**Hazır bir motor gömmek yerine kendi motorumuz.** Baserow, NocoDB, Directus gibi açık kaynak tablo motorları benzer bir iş yapar. NocoDB 2026'da lisansını ticari yeniden satışı kısıtlayacak biçimde değiştirmiştir ([NocoDB lisansı](https://nocodb.com/docs/product-docs/getting-started/license)). Satmak istediğimiz ürünün çekirdeği başkasının lisansına bağlı olmamalıdır; yaklaşımlarından ([Baserow'un yöntemi](https://baserow.io/blog/how-baserow-lets-users-generate-django-models)) yararlanırız, kodlarını almayız.

**Ödeme sağlayıcısı.** Aday Polar'dır: satıcı adına vergi ve faturayı üstlenir, Türkiye'ye ödeme yaptığını belgeler ve ön ödemeli kredi desteği vardır ([desteklenen ülkeler](https://polar.sh/docs/merchant-of-record/supported-countries.md), [krediler](https://polar.sh/docs/features/usage-based-billing/credits.md)); belgelenen komisyon %5 + 0,50 dolardır. Stripe'ın Türkiye'de kurulu şirketlere açık olup olmadığı konusunda kaynaklar çelişiyor; doğrulanmadı.

**Masaüstü kabuğu.** Electron ve Tauri arasındaki seçim, 3D görüntüleyicinin Windows'ta iki kabukta da denenmesinden sonra yapılacaktır. Tauri işletim sisteminin kendi tarayıcı bileşenini kullandığı için ağır 3D çizimde davranışı sisteme göre değişebilir.

Kaynakların bir kısmı tek kaynaklıdır ya da üretici sayfasıdır; lisans ve ödeme maddeleri sözleşme aşamasında birincil belgelerden yeniden okunmalıdır.

## Güvenlik ve veri gizliliği

Müşteri verisi şirketlerin kalite kayıtlarıdır ve sözleşmeyle korunan bilgidir; güvenlik sonradan eklenen bir özellik değil, ilk sürümün koşuludur.

- **Yalıtım.** Proje ve hesap sınırı veri tabanı kurallarıyla zorlanır. Uygulama kodundaki bir hata başka projenin verisini gösteremez.
- **Kimlik.** E-posta ve parola ile giriş, iki adımlı doğrulama seçeneği. Kurumsal müşteri için tek oturum açma sonraki fazdadır.
- **Şifreleme.** Bağlantılar şifrelidir; veri tabanı ve dosya deposu diskte şifreli durur.
- **İşlem kaydı.** Kim, ne zaman, neyi değiştirdi kaydı silinemez ve proje yöneticisi tarafından görülebilir.
- **Yapay zekâya giden veri.** Model sağlayıcısına yalnızca o iş için gereken veri gönderilir. Sağlayıcının veriyi eğitimde kullanmadığı sözleşme koşulu aranır. Kendi sunucusuna kuran müşteri kendi model anahtarını kullanabilir.
- **Dosya erişimi.** Dosyalar herkese açık bağlantıyla değil, süreli ve kullanıcıya özel bağlantıyla açılır.
- **Yedeklerin denenmesi.** Yedekten geri yükleme her ay otomatik denenir; denenmemiş yedek yedek sayılmaz.
- **Kişisel veri.** Kaynakçı adı ve kimlik numarası gibi kişisel veriler için KVKK ve GDPR yükümlülükleri vardır; saklama süresi ve silme talebi proje ayarı olarak desteklenir. Hukuki metinler bir hukukçuyla hazırlanmalıdır.

**Mevcut sistemle ilişki.** Bu ürün, incelenen QAC Database sitesinin kodunu ya da verisini içermez. O siteden yalnızca hangi işlevlerin gerektiği öğrenilmiştir. Geliştirme ve test için gerçek proje verisi yalnızca sahibinin yazılı izniyle kullanılır.

## Yol haritası

Geliştirme, tasarım fazından sonra beş fazda ilerler ve her faz kendi başına kullanılabilir bir sürüm teslim eder. Süre tahmini, detaylı tasarım bitip iş kalemleri sayıldıktan sonra verilecektir.

| Faz | İçerik | Teslim | Geçiş ölçütü |
| --- | --- | --- | --- |
| 0. Tasarım | Tanım şeması, veri tabanı şeması, ekran taslakları, boru paketinin kâğıt üzerinde tanımı | Detaylı tasarım dokümanı | Mevcut sitedeki bütün modüller bu şemayla tarif edilebiliyor |
| 1. Motor çekirdeği | Hesap, proje, roller; kayıt türleri ve alanlar; liste ve form ekranları; kayıt geçmişi; Excel içe-dışa aktarma | Boş bir projede weld log kurulup Excel'den doldurulabiliyor | Gerçek bir weld log dosyası, NDT sonuç sütunlarıyla birlikte, kayıpsız yüklenip geri alınabiliyor (karar 0034) |
| 2. İş akışları ve raporlar | İş akışı adımları ve onaylar; kurallar; hesaplamalar; dashboard'lar; doküman şablonları; telefonda saha ekranları | Boru ve kaynak hazır paketi: muayene, NDT, test paketi, kaynakçı modülleri | Bir pilot ekip günlük muayene girişini sistemde yapıyor |
| 3. Yapay zekâ ve bakiye | Dokümanlardan kurulum, sohbetle düzenleme, analiz; bakiye defteri ve ödeme | Müşteri kendi başına proje kurup düzenleyebiliyor ve ödeme yapabiliyor | Boru dışı bir örnek proje (çelik) yalnızca yapay zekâ ile kurulabiliyor |
| 4. 3D | Görüntüleyici ve katmanlar; izometriden geometri üretim hattı; inceleme ekranı | 3D saha durumu ve kurala dayalı renklendirme | Örnek klasördeki vektör izometrilerin kabul edilen bir oranı doğrulamadan geçiyor |
| 5. Kurulum seçenekleri | Müşteri sunucusu paketi, masaüstü kabuğu, yerel klasöre otomatik yedek | Satışa hazır üç kurulum biçimi | Temiz bir sunucuya tek komutla kurulum ve yedekten geri yükleme |

**Sıranın gerekçesi.** Yapay zekâ fazdan önce motorun elle çalışır olması gerekir, çünkü yapay zekâ yalnızca motorun zaten yapabildiği şeyleri ayarlar. 3D üretim hattı en belirsiz iştir; diğer fazları bekletmemesi için ayrı tutulmuştur ve 1. fazla paralel bir deneme olarak erken başlatılabilir.

**Sonraki paketler.** Beş fazdan sonra sırayla WPS ve WPQR yönetimi, statik ve döner ekipman, tank ve çelik paketleri gelir. Bunlar ilk sürümün kapsamında değildir; ancak gerektirdikleri yapı taşları "Genişleme noktaları" bölümünde tanımlıdır ve detaylı tasarım bu paketleri taşıyacak biçimde yapılır.

**En büyük üç risk**

- **Motorun fazla genel ya da fazla dar kalması.** Önlem: Faz 0'da boru paketi ve bir çelik örneği kâğıt üzerinde aynı şemayla tarif edilir.
- **İzometriden 3D üretiminin düşük başarı oranı.** Önlem: erken deneme, doğrulama adımı ve elle düzeltme ekranı; yapısal dosya girişi alternatif yol olarak tutulur.
- **Kapsamın büyümesi.** Önlem: her fazın geçiş ölçütü sağlanmadan sonraki faza geçilmez; yeni istekler bir bekleme listesine yazılır.

## Kararlar

Detaylı tasarımın önündeki yedi karar 17 Aralık 2026’da verildi; açık karar kalmadı.

| No | Konu | Karar |
| --- | --- | --- |
| 1 | Proje verisinin saklanması | Ortak tablolar ve veri tabanı düzeyinde yalıtım; ayrı veri tabanı isteyene kendi sunucusuna kurulum |
| 2 | İlk hazır paket | Boru ve kaynak |
| 3 | Gelir modeli | Firma hesabına bağlı küçük bir abonelik (ücretsiz paket ve ücretli fiyat paketleri) ve üstüne yapay zekâ kullanımı |
| 4 | Şirket ve ödeme | Türkiye'de şirket ve satıcı adına vergi üstlenen bir ödeme sağlayıcısı; sağlayıcı seçimi Faz 3’ten önce doğrulanacak |
| 5 | İşverenle ilişki | Geliştirme izinli ve mesai dışında yapılıyor |
| 6 | Test verisi | Kullanılan proje verisi izinli |
| 7 | Ürün adı ve dil | Geçici ad Qualitek; arayüz Türkçe ve İngilizce |

**Bir sonraki doküman.** Faz 0 başlamıştır ve üç çıktı üretir: tanım şemasının tam tarifi, veri tabanı şeması ve boru paketinin bu şemayla yazılmış örnek tanımı.
