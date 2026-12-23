# Qualitek gereksinim listesi

Dec 17, 2026 · @Hasan Basri İşcan

## Kapsam ve yöntem

Bu liste, Qualitek’in boru ve kaynak paketinin karşılaması gereken işlevleri sayar. Kaynağı, mevcut QAC Database sitesinin 17 Aralık 2026’da salt okunur gezilmesidir: 20 menü sayfası ve içlerindeki 30 kadar sekme açıldı, hiçbir kayıt değiştirilmedi.

Her gereksinim bir kimlik taşır (örneğin WL-3). Kimlikler detaylı tasarımda ve testlerde bu gereksinime atıf yapmak için kullanılır.

**Görülmeyen ekranlar.** Şu ekranlar gezilmedi ve yalnızca adlarından ve veri tablolarından biliniyor: kayıt ekleme ve düzenleme formları, ISO çıkarma ve inceleme ekranları, WPQT talep ve test formları, mobil muayene, gözlem ve punch ekranları, e-posta paylaşım ayarları, Telegram ayarları, Welding School ve rol yönetimi. Bunlar için “Sahadan doğrulanacak sorular” bölümüne bak.

**Bu liste bir kopya tarifi değildir.** Mevcut sitenin ne yaptığını kaydeder; Qualitek’te her işlev proje tanımıyla kurulur ve müşteri tarafından değiştirilebilir.

## Genel yapı

Mevcut site tek bir proje için kurulmuş, dört disiplin arasında geçiş yapılan ve sol menüden 20 sayfaya ulaşılan bir uygulamadır.

| Kimlik | Gereksinim |
| --- | --- |
| GN-1 | Kullanıcı giriş yapar; adı ve rolü ekranda görünür (örnek: QAC Engineer). |
| GN-2 | Kullanıcı disiplin seçer (Piping, E&I, Civil, Painting) ve menü o disipline göre değişir. |
| GN-3 | Sol menü modülleri gruplar; NDT gibi çok sayfalı modüller açılır alt menü olur. Qualitek'te alt menü yoktur: modülün sayfaları sayfa içinde sekmedir (karar 0002). |
| GN-4 | Kayıtlar iki firmaya göre ayrılır ve süzülür (ana yüklenici ve taşeron). |
| GN-5 | Her liste ekranında arama, süzme, sayfalama ve Excel’e aktarma vardır. |
| GN-6 | Her kullanıcı işlemi kim, ne zaman, ne yaptı bilgisiyle kaydedilir. |
| GN-7 | Roller ve yetkiler tanımlanır; bazı tablolar (kullanıcı listesi gibi) yalnızca yetkili role açıktır. |
| GN-8 | Arayüz Türkçe ve İngilizce karışıktır; Qualitek’te iki dil ayrı ve tam olmalıdır. |

**Menü haritası (boru disiplini)**

| Grup | Sayfalar |
| --- | --- |
| Özet | Dashboard, Productivity, Rejection Rate, QA Reporting, 3D Site Status |
| Kayıt | Weld Log, Site Inspections, Isometrics, Subcon Import |
| NDT | NDT Requests, NDT Backlog, NDT Inspections, NDT Rules Panel, Penalty Management, RT Location |
| Paket ve kapanış | Test Packages (içinde Punch List), Observation / NCR |
| Kaynaklar | Welder & WPS |
| Takip | Site Actions, Support |

## Dashboard ve raporlama

Dört özet sayfasının hepsi weld log ve NDT kayıtlarından hesaplanır; hiçbirine elle veri girilmez.

| Kimlik | Sayfa | Gereksinim |
| --- | --- | --- |
| DB-1 | Dashboard | Toplam kapsam, kaynatılan miktar ve ilerleme yüzdesi; hem kaynak adedi hem inch-dia olarak; toplam ve firma bazında. |
| DB-2 | Dashboard | Günlük kaynak trendi grafiği: adet ve inch-dia, firma ve toplam çizgileriyle. |
| DB-3 | Dashboard | NDT ilerlemesi ve bekleyen iş: uygulanan, kabul edilen ve reddedilen miktar, firma bazında. |
| PR-1 | Productivity | Kaynakçı bazında üretim tablosu: kaynak adedi, inch-dia, günlük inch-dia, ortalama çap, alın kaynağı adedi. |
| PR-2 | Productivity | Dönem, firma, kaynak tipi ve kaynakçı süzgeçleri. |
| PR-3 | Productivity | Kaynakçıların sahip oldukları test kuponlarına göre kategorilere ayrılması ve ekip dağılımı. |
| RR-1 | Rejection Rate | Ret oranı iki ayrı yöntemle: büyük çaplarda boy üzerinden, küçük çaplarda adet üzerinden; firma kırılımıyla. Çap eşiği proje ayarıdır. |
| RR-2 | Rejection Rate | Kaynakçı performansı: firma ve durum süzgeci, sıralama, Excel çıktısı. |
| RR-3 | Rejection Rate | Proje performansı: hata tipine göre dağılım (RT ve PAUT ayrı), çapa göre ret oranı, haftalık görünüm, atölye ve saha ayrımı. |
| RR-4 | Rejection Rate | Süreç iyileştirme analizi: haftalık otomatik analiz, istenince anlık analiz ve analiz arşivi. İçeriği: dönem özeti, kök nedenler, kritik kaynakçılar, düzeltici ve önleyici faaliyetler. |
| RR-5 | Rejection Rate | Analizdeki bir öneri tek tıkla göreve dönüştürülür ve kanıt dosyası eklenebilir. |
| QA-1 | QA Reporting | Tek sayfada birleşik kalite raporu: RT ret oranları, kaynakçı sayısı ve performansı, RT bekleyen iş (kaynakçı üretim RT’si, ceza, tamir, süreç), haftalık RT istatistiği, muayene özeti, NDT yöntemi bazında kabul ve ret, test paketi özeti. |
| QA-2 | QA Reporting | Raporun tamamı tek Excel dosyası olarak indirilir. |
| QA-3 | Hepsi | Aynı gösterge farklı sayfalarda aynı sonucu verir. Mevcut sitede bu, sayfalara “aynı hesaplama” notu düşülerek sağlanmış; Qualitek’te her gösterge tek yerde tanımlanır. |

## Weld Log

Weld Log sistemin ana tablosudur: her satır bir kaynaktır ve diğer bütün modüller bu tabloya yazar ya da ondan okur. Ekranda 97 sütun görünür.

**Sütun grupları**

| Grup | İçerik | Kim doldurur |
| --- | --- | --- |
| Kimlik | Kapsam, firma, alan, hat no, ISO no ve revizyonu, spool no, kaynak no, kaynak tipi, atölye ya da saha | İzometriden ya da Excel’den |
| Hat bilgisi | Çap, akışkan kodu, boru sınıfı | İzometriden |
| Malzeme | İki taraf için malzeme tipi, kalite, kalem kodu ve heat no; kaynak çapı, kalınlığı ve boyu | İzometriden ve fit-up muayenesinden |
| İmalat | Fit-up tarihi ve sonucu, kaynak tarihi ve sonucu, müfettiş, yöntem, WPS no, dört kaynakçıya kadar. Qualitek'te müfettiş ve onaylayan elle yazılmaz ya da seçilmez; motor oturumdaki hesaptan doldurur (karar 0003, madde 6). | Saha muayenelerinden |
| Gözle muayene | Rapor no, tarih, sonuç | Saha muayenelerinden |
| NDT ve ısıl işlem | Yedi yöntemin her biri için gereken yüzde, talep no ve tarihi, rapor no ve tarihi, sonuç: PT, RT, PAUT, PMI, ferrit, PWHT, sertlik (HT). RT ve PAUT’ta ayrıca hata detayı ve boyu, RT’de film numaraları | NDT kurallarından, taleplerden ve raporlardan |
| Kapanış | Test paketi no, test serbest bırakma ve test tarihi, NOI no, tarihi ve sonucu, spool release formu | Test paketlerinden ve muayenelerden |
| İptal | İptal ya da yeniden işleme işareti ve nedeni | Elle |

**Gereksinimler**

| Kimlik | Gereksinim |
| --- | --- |
| WL-1 | Her kaynak, ISO no, spool no ve kaynak nodan oluşan benzersiz bir anahtarla tanınır. |
| WL-2 | Kullanıcı tek kaynak ekler, görüntüler ve düzenler; birden çok satırı seçip toplu işlem yapar. |
| WL-3 | Arama kutusu ve kaynak tarihi süzgeci vardır; liste sayfalanır ve toplam kayıt ile kaynatılmış kayıt sayısı görünür. |
| WL-4 | Excel’den içe aktarma iki biçimde yapılır: şablonla ve doğrudan veri yapıştırarak. |
| WL-5 | İçe aktarmada her satır denetlenir; sorunlu satırlar ayrı gösterilir ve içe aktarma kaydı tutulur (dosya, tarih, onaylayan, satır sayıları). |
| WL-6 | İki ayrı Excel çıktısı vardır: ekrandaki tablo ve resmi weld log formatı. |
| WL-7 | Taşeron kendi kaynaklarını toplu günceller: Excel yükler, sistem farkları analiz eder, onaydan sonra yazar. NDT rapor PDF’leri ve muayene raporu PDF’leri ayrı havuzlara yüklenir ve ilgili kaynaklarla eşleştirilir. |
| WL-8 | NDT gereksinim yüzdeleri yeni kaynağa kurallardan otomatik yazılır. |
| WL-9 | Günlük weld log belirlenen alıcılara e-posta ile gönderilir. |

## Saha muayeneleri

Saha muayeneleri iki adımlı iki akıştır: müfettiş fit-up ya da kaynak muayenesini gönderir, kalite mühendisi onaylar ya da reddeder. Sayfa sekiz sekmeden oluşur.

| Kimlik | Sekme | Gereksinim |
| --- | --- | --- |
| SI-1 | Fit-up Inspection | Müfettiş ISO ya da kaynak no ile arar, kaynakları seçer, fit-up tarihini girer ve rapora ekler. |
| SI-2 | Fit-up Approve | Onay bekleyenler sayısıyla listelenir. Her satırda kaynak, ISO, spool, iki heat no, sonuç, ret nedeni, saha ve müfettiş görünür; heat no burada girilebilir. |
| SI-3 | Fit-up Approve | Onaylayan sonucu verir, kaydı düzenler, saha föyünü ve NOI belgesini indirir. Belge numarası eksik olanlar ayrıca süzülür. |
| SI-4 | Weld Inspection | Müfettiş kaynakları seçer, kaynak tarihini girer ve rapora ekler; seçimi Excel’e alabilir. |
| SI-5 | Weld Inspection Approve | Her satırda boru sınıfı, WPS no ve dört kaynakçı alanı vardır; ilk kaynakçı zorunludur. WPS ve kaynakçı listeden seçilir. |
| SI-6 | Weld Inspection Approve | Onaylayan sonucu verir; saha föyü, Excel ve NOI indirilir. |
| SI-7 | Excel’den Fit-up, Excel’den Weld | Muayeneler Excel ile toplu yüklenir: boş şablon indirilir, dosya yüklenir, eşleşmeyen satırlar ayrı dosya olarak geri alınır. Her yükleme dosya, tarih, onaylayan, satır sayısı ve rapor numarasıyla kaydedilir. |
| SI-8 | Excel Templates | NOI ve RFI belgelerinin Excel şablonları yüklenir ve değiştirilir. |
| SI-9 | Construction Efficiency | Reddedilen muayeneler müfettiş bazında izlenir: müfettişin ret oranı, her ret için gönderim ve ret tarihi, reddeden ve neden. |
| SI-10 | Mobil | Aynı muayeneler telefondan fotoğraflı gönderilir. Ekran gezilmedi. |
| SI-11 | Hepsi | Her ret, nedeni ve fotoğrafıyla ayrı bir ret kaydı olarak saklanır. Reddedilen kaynak ayrı bir reddedilenler listesinde ret tarihi ve nedeniyle görünür ve oradan yeniden muayeneye gönderilir. |

**Qualitek farkı.** Bu iki akışın adımları mevcut sitede sabittir. Qualitek’te adım sayısı, her adımın formu ve onaylayan rol proje tanımından gelir; örneğin araya ölçü kontrol adımı eklenebilir.

## NDT yönetimi

NDT modülü altı sayfadır ve şu zinciri yönetir: kural gereken yüzdeyi belirler, bekleyen iş listesi hangi kaynağın test edileceğini gösterir, talep açılır, rapor girilir, ret varsa ceza kaynakları atanır.

| Kimlik | Sayfa | Gereksinim |
| --- | --- | --- |
| ND-1 | NDT Rules Panel | Kural, hangi kaynaklarda her NDT yönteminin yüzde kaç uygulanacağını tanımlar. Ölçütleri isteğe bağlıdır: kaynak tipi, çap ve et kalınlığı aralığı, boru sınıfı, akışkan; boş ölçüt bütün kaynaklara uyar (karar 0023). |
| ND-2 | NDT Rules Panel | Kurallar yeni eklenen kaynağa otomatik uygulanır; mevcut kaynaklara kural bazında toplu uygulanır ve etkilenen kaynak sayısı gösterilir. |
| ND-3 | NDT Backlog | Bekleyen iş RT, MT/PT ve HT için ayrı sekmelerde hesaplanır: firma bazında gereken yüzde, kaynatılan adet, raporlanan adet, yukarı yuvarlanmış gereken adet ve fark. |
| ND-4 | NDT Backlog | RT bekleyen işi dört kategoriye ayrılır: kaynakçı üretim RT’si, ceza, tamir ve süreç. Süreç, şartname ve prosedürün istediği yüzdedir (örneğin %10). Kaynakçı üretim RT’si her kaynakçının ilk kaynaklarına yapılan %100 kontroldür ve süreç yüzdesine sayılmaz. Her kaynak için test paketi, paket durumu ve bekleme nedeni görünür. |
| ND-5 | NDT Requests | Talep bir yöntem için bir grup kaynağı toplar. Dört açma yolu vardır: bekleyen işten otomatik, elle, ceza talebi ve üretim kaynağı talebi. |
| ND-6 | NDT Requests | Talep listesi numara, yöntem, tarih, kaynak sayısı ve durum gösterir; talebin kaynakları görüntülenir ve talep tarihi düzeltilebilir. |
| ND-7 | NDT Inspections | Rapor yöntem bazında girilir; bir rapora kaynak eklenir ya da çıkarılır. Sonuçlar weld log’daki ilgili sütunlara yazılır. Ayrıca tüm raporların NDT log görünümü vardır. |
| ND-8 | Penalty Management | RT’den ret alan ve tamir edilen her kaynak için aynı kaynakçıya iki ceza RT kaynağı atanır. Seçim sırası: aynı ISO, aynı hat, benzer kaynak (çap, kalınlık, tarih yakınlığı). |
| ND-9 | Penalty Management | Yalnızca alın ve oluk kaynakları izlenir. Ceza kaynakları normal NDT yüzdesi hesabına katılmaz. Kullanıcı atanan ceza kaynağını başka bir kaynakla değiştirebilir. |
| ND-10 | Penalty Management | Her ceza kaynağının RT durumu, rapor no ve talep no izlenir; özet kartları bekleyen, kabul ve ret sayılarını gösterir. |
| ND-11 | RT Location | Saha planı üzerinde seçilen konum için girilen güvenlik mesafesi kadar yarıçaplı bir daire çizilir; görsel PNG ya da PDF olarak indirilir. Harita ve ölçeği ayrı bir kurulum sekmesinde tanımlanır. |
| ND-12 | Welder & WPS | Her kaynakçının ilk üç üretim kaynağı RT için ayrıca izlenir; sonuçlar RT raporlarıyla eşitlenir ve kaynakçı durumu (nitelikli, devam ediyor, tamamlandı, diskalifiye) buna göre değişir. |

## İzometriler

İzometri modülü, çizim PDF’inden kaynak listesini çıkarıp weld log’a aktarır; böylece kaynaklar elle girilmez.

| Kimlik | Gereksinim |
| --- | --- |
| IS-1 | Kullanıcı yeni ISO PDF’i yükler ya da bağlı bulut klasöründeki ISO listesinden seçer. |
| IS-2 | Sistem çizimden başlık bilgisini (ISO no, revizyon, hat no, alan, akışkan, boru sınıfı, çap) ve kaynak listesini (kaynak no, çap, tip, konum, malzeme, kalınlık, NDT yüzdesi) çıkarır. |
| IS-3 | Çıkarılan veri bir inceleme ekranında kullanıcıya gösterilir; onaydan sonra weld log’a aktarılır. Ekran gezilmedi. |
| IS-4 | ISO listesi her çizim için revizyon, hat, yükleyen, kaynak sayısı, durum (taslak ya da uygulanmış) ve tarih gösterir; çizim görüntülenir ve silinir. |
| IS-5 | Her ISO için weld log ile eşleşen ve eşleşmeyen kaynak sayısı tutulur. |
| IS-6 | Alan yönetimi sekmesinde çizimler alanlara atanır ve toplu güncellenir. |
| IS-7 | Yeni revizyonda değişen kaynaklar mevcut sitede elle düzeltiliyor. Qualitek revizyon farkını (eklenen, silinen, numarası değişen kaynaklar) göstermeli ve bir kaynağın önceki numaralarını kayıtta saklamalıdır. |

## Test paketleri

Test paketi, birlikte basınç testine girecek kaynakların grubudur; modül paketin hazırlıktan yeniden devreye alınmasına kadar durumunu ve eksiklerini izler. Sayfa beş sekmedir.

| Kimlik | Sekme | Gereksinim |
| --- | --- | --- |
| TP-1 | Status | Paket oluşturulur ve kaynaklar pakete atanır. Her paket için sistem ve alt sistem, akışkan, boru sınıfı, PED kategorisi, test tipi ve test basıncı tutulur. |
| TP-2 | Status | Paket bir durum zincirinden geçer. Mevcut zincir: alınmadı, çizim düzeltmesi gerekli, kaynak ve NDT bekleniyor, iç hat kontrolü bekleniyor, iç hat kontrolü tamam, resmi hat kontrolü tamam, test serbest, test tamam, üfleme tamam, yeniden devreye alma tamam. |
| TP-3 | Status | Paketin o an hangi tarafta olduğu izlenir (yüklenici kalite, yüklenici inşaat, işveren kalite, işveren inşaat) ve konum geçmişi saklanır. |
| TP-4 | Status | Her paket satırında kaynak tamamlanma sayısı, yöntem ve firma bazında NDT tamamlanma sayıları ve A, B, C kategorisinde açık punch sayıları görünür. Durum, konum ve boru sınıfına göre süzülür. |
| TP-5 | Preparation | Paket dokümanları şablonlardan üretilir: paket ve doküman seçilir, sistem doldurup indirir. Şablonlar yüklenir ve değiştirilir; imzalı dokümanlar pakete geri yüklenir. |
| TP-6 | Preparation | Paketin tamamı tek dosya olarak indirilir; ayrıca tüm paketlerin durum listesi (TP log) indirilir. |
| TP-7 | Punch List | Punch kalemi bir pakete bağlanır: kategori, açıklama, açan ve tarihi, sorumlu taraf, kapatan ve tarihi, durum, alt sistem, izometri no. |
| TP-8 | Punch List | Punch kalemleri tek tek ya da toplu eklenir, Excel’e alınır, paket bazında punch listesi indirilir; açan ve sorumlu kişi listeleri yönetilir. |
| TP-9 | Mobil Punch Onay | Telefondan açılan punch kalemleri onay kuyruğuna düşer; onaylanır ya da nedeniyle reddedilir. |
| TP-10 | Summary | Paketler duruma ve alt sisteme göre sayılır; her durumdaki paketlerin taraflara dağılımı ve yüzdesi gösterilir. |

**Qualitek farkı.** Durum zinciri, taraf listesi ve punch kategorileri mevcut sitede bu projeye göre sabitlenmiştir; Qualitek’te üçü de proje tanımının parçasıdır.

## Gözlem ve NCR

Sahada görülen her uygunsuzluk bir gözlem ya da NCR kaydı olarak açılır ve onaylı bir kapanış akışından geçer.

| Kimlik | Gereksinim |
| --- | --- |
| OB-1 | Kayıt numarası otomatik verilir. Kayıt türü (gözlem ya da NCR), bölge, konum, sorumlu kuruluş, hat ve ISO no, açıklama, açan kişi ve tarih tutulur; fotoğraf eklenir. |
| OB-2 | Kayıt şu durumlardan geçer: beklemede, açık, kapatma onayı bekliyor, reddedildi, kapandı. Liste duruma göre süzülür ve her durumun sayısı görünür. |
| OB-3 | Açılış onaylanır, sorumlu taraf kabul eder, düzeltici ve önleyici faaliyet yazılır, kapatma istenir, kapatma onaylanır ve kalite güvence ayrıca onaylar. Her adımda kim ve ne zaman bilgisi saklanır. |
| OB-4 | Kayıt telefondan da açılır. Ekran gezilmedi. |
| OB-5 | Liste Excel’e aktarılır. |

## Kaynakçı ve WPS

Bu modül kaynakta kullanılan kaynakların sicilidir: kaynakçılar, prosedürler, sarf malzemeler ve makineler. Sayfa dört sekmedir.

| Kimlik | Sekme | Gereksinim |
| --- | --- | --- |
| WW-1 | Welders | Her kaynakçı bir karttır: numara, ad, firma, durum, nitelikli olduğu yöntemler ve canlı üç sayı: kaynak adedi, NDT adedi, ret oranı. |
| WW-2 | Welders | Kaynakçı eklenir, düzenlenir, silinir, aranır; liste Excel’e alınır. Kimlik belgesi PDF olarak eklenir. |
| WW-3 | Welders | Kaynakçının nitelikli olduğu WPS’ler, test kuponları, nitelik ve bitiş tarihi tutulur. |
| WW-4 | WPS Management | WPS eklenir ve silinir; PDF’i yüklenir ve değiştirilir. Ana malzeme, yöntem, dolgu malzemesi, kalınlık ve çap aralığı, revizyon ve onay tarihi tutulur. |
| WW-5 | WPS Management | WPS matrisi: boru sınıfı, malzeme grubu, yöntem, kalınlık aralığı, PWHT ve destekleyen PQR’a göre hangi WPS’in kullanılacağını gösteren tablo. |
| WW-6 | Production Weld First 3 Weld | Her kaynakçının ilk üç üretim kaynağının RT takibi (ND-12). |
| WW-7 | Welder List | Kaynakçıların uyruk ve çalışma durumu (aktif ya da ayrıldı) toplu güncellenir. |
| WW-8 | Veri tablolarından | PQR kayıtları (test edilen ve kapsanan aralıklar, test sonuçları, sertifika), sarf malzeme sertifikaları ve bitiş tarihleri, kaynak makineleri ve kalibrasyon tarihleri tutulur. Ekranları gezilmedi. |
| WW-9 | Veri tablolarından | Kaynakçı testi (WPQT) akışı mevcut sitede kullanılmıyor. Qualitek’te planlanacak: test talebi, test eden bilgisi, sonuç takibi, NDT raporlarının işlenmesi, sertifika yükleme ve saha için kaynakçı numarası atama. |

**Qualitek’te eklenecek denetim.** Mevcut sitede kaynak muayenesinde WPS ve kaynakçı listeden seçiliyor. Seçilen kaynakçının o WPS için nitelikli olup olmadığının denetlendiği görülmedi; Qualitek bunu kural olarak denetlemelidir.

## Görevler ve destek

Görev modülü analizlerden ve uygunsuzluklardan doğan işleri kişilere atar ve kanıtla kapatır; destek sayfası veriyi okuyan bir yapay zekâ asistanıdır.

| Kimlik | Sayfa | Gereksinim |
| --- | --- | --- |
| TS-1 | Site Actions | Görev türleri: kaynakçı izleme, iyileştirme önerisi, düzeltici, önleyici. Her görevde başlık, açıklama, atanan kişi, departman, öncelik, tarih ve durum vardır. |
| TS-2 | Site Actions | Görev bir kaynağa bağlıdır: analiz, kaynakçı ya da uygunsuzluk. Kaynakçı izleme görevinde ilgili kaynakçı görünür. |
| TS-3 | Site Actions | Göreve not ve kanıt dosyası eklenir; durum açıktan tamamlandıya çekilir. Özet kartları toplam, açık, geciken ve tamamlanan sayılarını gösterir. |
| TS-4 | Site Actions | Görev atanabilecek personel listesi ayrıca yönetilir. Türe, duruma ve kişiye göre süzülür. |
| TS-5 | Support | Kullanıcı sohbetle soru sorar; asistan ilgili tabloları okuyup yanıtlar ve hangi tabloyu okuduğunu gösterir. |
| TS-6 | Bildirim | Onay bekleyen fit-up ve kaynak muayeneleri için ilgili kişilere bildirim gider; sahadan Telegram ile fotoğraflı onay alınır. Ayarları gezilmedi. |

## Motor için çıkarımlar

Yukarıdaki gereksinimler, tanım şemasının taşıması gereken on iki yeteneği gösteriyor. Detaylı tasarım bu listeyi denetim listesi olarak kullanacak.

| No | Yetenek | Dayandığı gereksinim |
| --- | --- | --- |
| 1 | Birleşik anahtar ve çoktan çoğa bağlantı: bir talep ya da paket birçok kaynağa bağlanır | WL-1, ND-5, TP-1 |
| 2 | Tekrarlayan alan grubu: aynı altı alanın her NDT yöntemi için yinelenmesi tek grup olarak tanımlanır, yöntem eklemek sütunları elle çoğaltmayı gerektirmez | Weld Log sütun grupları |
| 3 | Başka kayıtlardan toplanan değerler: kaynakçı kartındaki sayılar, paket satırındaki NDT ve punch sayıları | WW-1, TP-4 |
| 4 | Tek yerde tanımlanan gösterge: koşula göre ölçü değiştiren hesap (çapa göre boy ya da adet), her sayfada aynı sonuç | RR-1, QA-3 |
| 5 | İki tür kural: kayıt oluşurken otomatik uygulanan ve mevcut kayıtlara toplu uygulanan | ND-2, WL-8 |
| 6 | Öncelik sıralı atama kuralı: aday kayıtlar arasından sıralı ölçütlerle seçim ve elle değiştirme | ND-8, ND-9 |
| 7 | Durum zinciri: durum, o anki sorumlu taraf ve konum geçmişi | TP-2, TP-3, OB-2 |
| 8 | Onay kuyruğu görünümü: bekleyen sayısıyla sekme, satırda onay ve ret | SI-2, SI-5, TP-9 |
| 9 | Aşamalı toplu yükleme: yükle, analiz et, eşleşmeyeni geri ver, onayla yaz, kaydını tut | WL-4, WL-5, WL-7, SI-7 |
| 10 | Şablondan belge ve paket üretimi; imzalı belgenin geri yüklenmesi | SI-3, SI-8, TP-5, TP-6 |
| 11 | Zamanlanmış işler: haftalık analiz, günlük e-posta, bildirim | RR-4, WL-9, TS-6 |
| 12 | Telefondan fotoğraflı giriş ve masaüstünde onay | SI-10, OB-4, TP-9 |

**Mimaride karşılığı olmayan tek kalem.** RT güvenlik bölgesi haritası (ND-11), bir plan resmi üzerinde ölçekli işaretleme gerektirir. Bu, genişleme noktalarında yeni bir görünüm tipi olarak ele alınmalıdır; ilk sürüm için zorunlu değildir.

**En büyük eksik: toplu veri girişi.** Mevcut sitede günlük işte en çok zamanı kayıtların tek tek elle girilmesi alıyor. Qualitek’in her liste ekranı üç toplu işlemi desteklemelidir: tabloda doğrudan hücre düzenleme, Excel’den kopyalanıp yapıştırma ve seçili satırlarda bir alanı topluca doldurma. Tablo Excel’deki klavye alışkanlıklarını da destekler: Ctrl+D ile aşağı doldurma, çoklu hücre seçimi, sürükleyerek doldurma ve çok hücreli kopyala-yapıştır. Mevcut sitede bunların hiçbiri yok ve her hücre tek tek değiştiriliyor. Her toplu işlem tek adımda geri alınabilir.

**Kişiye bağlı tercihler ayardır.** Ret oranındaki çap eşiği ve kaynakçı kategorileri mevcut sitede sorumlu mühendisin tercihidir. Qualitek’te bu tür eşikler ve gruplandırmalar kullanıcının proje tanımında değiştirebildiği ayarlardır.

## Sahadan gelen yanıtlar

Ekrandan yanıtlanamayan on soru 18 Aralık 2026’da yanıtlandı; ikisi Qualitek için yeni tasarım işi olarak kaldı.

| Soru | Yanıt | Etkisi |
| --- | --- | --- |
| Reddedilen muayene nereye döner | Reddedilenler listesinde görünür ve yeniden fit-up’a gönderilebilir | SI-11 güncellendi |
| Revizyon değişiminde kaynaklara ne olur | Şu an elle değiştiriliyor; kaynağın geçmiş numaraları görünmeli | IS-7 güncellendi |
| HT sertlik testi mi | Evet | Weld Log sütun grupları güncellendi |
| Çap eşiği nereden geliyor | Sorumlu mühendisin tercihi | Ayar olarak tanımlanacak |
| Süreç ve kaynakçı üretim RT farkı | Süreç şartnamenin istediği yüzde; kaynakçı üretim ilk kaynaklara %100 kontrol ve süreç yüzdesine sayılmaz | ND-4 güncellendi |
| Kaynakçı kategorileri genel mi | Projeye özel, mühendisin tercihi | Kullanıcının tanımladığı gruplama olacak |
| Roller ve onay yetkileri | Mevcut yapı esas alınmayacak | Detaylı tasarımda planlanacak |
| WPQT akışı | Mevcut sitede yok | WW-9 güncellendi; detaylı tasarımda planlanacak |
| E&I, Civil, Painting kullanılıyor mu | Bilinmiyor; süresi belirsiz ileri paketler olarak eklenecek | Yol haritası panosuna eklendi |
| En çok zaman alan eksik | Veri girişi tek tek elle yapılıyor, toplu yapılamıyor | “Motor için çıkarımlar” bölümüne toplu veri girişi eklendi |
