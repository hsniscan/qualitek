# Açık kararlar

Proje sahibinden beklenen kararlar burada durur. Her biri sade dille yazılır: soru, seçenekler, öneri ve beklemenin bedeli. Karar verilince buradan çıkarılır ve ilgili karar kaydına işlenir.

Cevap bekleyen soru yok. Son kararlar 2 Ocak 2027'de verildi (239 ile 259). Şimdilik ertelenen konular "Ertelenenler" başlığında; verilen kararlar onun altında, "Verilen kararlar" başlığında.

## Cevap bekleyenler

Şimdi yok.

## Bilgi olsun diye (karar istemez)

- Hazır on bir rolün dokuzu şimdilik kaldırılamaz, çünkü muayene adımlarında görevliler ya da projeyi yöneten tek roldür. Adları ve yetkileri değiştirilebilir; kullanmadığınız rolü kimseye vermemeniz yeter.
- Bir projede roller ilk kez değiştirildikten sonra o projenin paket kurulumu geri alınamaz; ekran bunu önceden söyler.
- Cevaplarınız hazır paketlerin yeni sürümleriyle programa girecek. Bugünkü deneme projeleriniz eski kurallarla kalır; yenilerini denemek için yeni bir proje açmanız gerekir.
- Taşeronun ve muayene firmasının ne gördüğünü kendiniz ancak kayıt tabloları gelince deneyebilirsiniz.

## Ertelenenler (şimdi karar beklenmiyor)

Bunlar için şimdi karar gerekmiyor. Her birinin yanında ne zaman yeniden ele alınacağı yazılı; zamanı gelince seçenekleri ve öneriyle birlikte açık karar olarak buraya yazılır.

- **Ücretli fiyat paketlerinin sayıları** (18. karar): ücretsiz paketteki kullanıcı sayısı, ücretli paketlerin proje ve kullanıcı sınırları, fiyatlar. Faz 3'teki bakiye ve ödeme işlerinden önce.
- **Unvan ve vergi numarası** (22. karar): ödeme sağlayıcısı seçilirken.
- **Bireysel ya da kurumsal firma hesabı ayrımı** (23. karar): Faz 3'te, fiyat paketi olarak.
- **Firma hesabı açma izninin nasıl tutulacağı** (19. karar): en geç ilk gerçek kullanıcılardan önce; önce tasarımı yazılıp denetlenir.
- **Kayıt kapalıyken davetle kayıt:** kayıt ayarla kapatılmışsa kullanıcı hesabı olmayan davetli kaydolabilsin mi. Tasarım bugün "hayır" sayıyor; pilotta kayıt açık olduğu için acelesi yok. Kaydı kapalı ilk kurulumdan önce.

## Verilen kararlar

Dokuzu da 20 Aralık 2026'da önerildiği gibi onaylandı.

1. **NDT sonuçları.** (192. kararla değişti: dosyadaki NDT sonuçları da yüklenir.) Faz 1'de weld log, NDT sonuç sütunları hariç yüklenir; geçmiş NDT sonuçları Faz 2'de NDT raporlarıyla gelir. Kayıt: `docs/kararlar/0005-ndt-iliskisi-ve-toplanan-deger.md` (karar 8); geçiş ölçütü `docs/01-mimari.md` ve `docs/05-faz1-is-listesi.md` içinde daraltıldı.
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
11. **Sayı sınırı.** Bir kişi en çok 20 firma hesabı açabilir; bir firma hesabında en çok 200 proje olabilir. Sayılar sonradan yükseltilebilir. (17. kararla değişti.)
12. **Firma hesabını kimler açar.** Giriş yapmış herkes açabilir. Bunu kapatan sunucu ayarı ilk müşteri kurulumundan önce eklenir (`docs/bekleme-listesi.md`). (19. kararla değişti.)
13. **Adlandırma.** Müşteri hesabına her yerde "Firma hesabı" denir, yalnız "firma" kullanılmaz; projedeki taraflara "Taraf" denir.

Aynı gün, proje sahibinin yazdığı on konudan üçü koordinatörün önerdiği ayrıntılarla onaylandı. Koordinatörün 14. karara eklediği iki netleştirmeyi proje sahibi aynı gün ayrıca onayladı. Kayıt: `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar". Üçü de İş 3'ün dördüncü parçasında (davet ve üyelik) uygulanacak; bugün kodda yoklar.

14. **Firma hesabı şirkete aittir.** Kişi şirketten ayrılınca firma hesabındaki üyeliği pasife alınır: o firma hesabını ve projelerini artık göremez. Kendi kullanıcı hesabı kapanmaz, çünkü başka firmalarla çalışıyor olabilir. Firma hesabındaki üyeliği pasife alınan kişinin o firma hesabının projelerindeki üyelikleri de birlikte pasife alınır. Kayıtları silinmez; eski kayıtlarda ve onaylarda adı görünmeye devam eder.
15. **Birden fazla hesap sahibi.** Firma hesabı düzeyinde şimdilik tek rol kullanılır: "Hesap sahibi". Bir firma hesabında birden fazla hesap sahibi olabilir ve sahiplik başka bir üyeye verilebilir. Son hesap sahibi kendini çıkaramaz; başkası da onu çıkaramaz ya da pasife alamaz, yani firma hesabı sahipsiz kalmaz. Ayrı bir "yönetici" rolü şimdilik eklenmez; ücretlendirmeyle birlikte yeniden ele alınır. Veri tabanında tanımlı öteki iki hesap rolü (proje yöneticisi ve üye) bugün kullanılmıyor; ne işe yarayacakları İş 4'te ele alınır.
16. **Davet projeye yapılır.** Birden çok firmayla çalışan kişi her firma için firma hesabı açmaz; her firmanın projesine davet edilir. Davet edilen kişi firma hesabında rol almaz, yalnız davet edildiği projeyi görür.

Aynı gün, proje sahibinin yazdığı on konudan kalan yedisi de karara bağlandı. Proje sahibi koordinatörün önerilerini kabul etti; iki konuda kendi kararını yazdı (üçüncü taraf muayene firması yalnız kendisine atanan işleri görür; proje sayısı sınırlanır ve ileride ücretsiz pakette 1 firma hesabı ve 2 proje olur) ve firma hesabı başına proje sınırı için ayrıca sorulduğunda 10'u seçti. Aşağıda "Bugün kodda yok" diye işaretlenenler programda henüz uygulanmıyor.

17. **Sayı sınırları.** (Kişi başına firma hesabı sayısı değişti: 50. kararla 1 oldu. Firma hesabı başına 10 proje geçerlidir.) Bir kişi en çok 3 firma hesabı açabilir (önce 20'ydi); bir firma hesabında en çok 10 proje olabilir (önce 200'dü). İki sınır da herkes için aynıdır; amaçları kötüye kullanımı frenlemektir. Sınırı istekle artırma yolu şimdi kurulmaz: 16. karardan sonra danışman her firma için ayrı firma hesabı açmıyor; fikir bekleme listesinde duruyor. Bu karar 11. kararı değiştirir. 22 Aralık 2026'da programa geçti (36. karar). Sınır konurken elinde daha fazlası olan kişi ya da firma hesabı hiçbir şey kaybetmez; yalnız sayı sınırın altına inene kadar yenisini açamaz. Kayıt: `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar"; istekle artırma `docs/bekleme-listesi.md` içinde.
18. **Ücretlendirmenin yönü.** (Bir kısmı değişti: "1 firma hesabı" artık yalnız ücretsiz paketin değil, herkesin sınırıdır; 50. karar. Ücretsiz pakette 2 proje kararı geçerlidir.) Ücret firma hesabına bağlıdır. Ücretsiz bir deneme ve ücretli fiyat paketleri olur; ücretli pakette proje ve kullanıcı sayısı artar. ("Fiyat paketi", projeye kurulan hazır paketle aynı şey değildir; `docs/sozluk.md`.) Kesinleşen tek sayı: ileride ücretsiz pakette 1 firma hesabı ve 2 proje. Öteki sayılar (ücretsiz paketteki kullanıcı sayısı, ücretli paketlerin sınırları, fiyatlar) henüz belli değil; Faz 3'teki bakiye ve ödeme işlerinden önce belirlenir. Paketler geldiğinde sınırlar programa sabit sayı olarak yazılmaz, firma hesabının paketinden okunur; o güne kadar 17. karardaki sınırlar herkes için geçerlidir. Kayıt: `docs/01-mimari.md`, "Yapay zekâ dışındaki ücretler"; sınırlarla ilgili kısmı `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar".
19. **Firma hesabını kim açar.** Pilot dönemde (ürünün seçilmiş ilk kullanıcılarla denendiği dönem) yalnız sizin izin verdiğiniz kişiler firma hesabı açabilir. Ürün oturunca herkese açık kayıt ve ücretsiz deneme açılır. Bu karar 12. kararı değiştirir. **Bugün kodda yok:** giriş yapan herkes firma hesabı açabiliyor. İznin nasıl tutulacağı henüz tasarlanmadı; güvenliği etkilediği için önce tasarımı yazılıp tarafsız denetimden geçer, sonra kodlanır; en geç ilk gerçek kullanıcılardan önce. Kayıt: `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar"; `docs/bekleme-listesi.md`.
20. **Dış katılımcı.** Ayrı bir "misafir" türü yapılmaz. Müşteri, muayene firması ya da taşeron gibi dış katılımcı projeye davet edilir (16. karar) ve hazır paketteki dış taraf rollerinden birini alır. Saha kararınız: üçüncü taraf muayene firması öteki tarafların kayıtlarını görmez, yalnız kendisine atanan işleri görür. **Bugün:** paketteki "Üçüncü taraf muayene" rolü bütün tarafların kayıtlarını görecek biçimde tanımlı. Tanımın kuralları da yalnız iki görme kapsamı biliyor: "kendi tarafının kayıtları" ve "bütün tarafların kayıtları"; "kendisine atanan işler" diye bir kapsam yok. Bu yüzden değişiklik rollerin ve yetkilerin uygulandığı işte (İş 4) tasarlanır; tanım kuralları, doküman ve paket aynı işte birlikte değişir. Bir işin "kendisine atanmış" sayılmasının neye bakılarak belirleneceği (örneğin muayene çağrısı mı, adım ataması mı, başka bir şey mi) bir saha sorusudur; İş 4 tasarlanırken size sorulacak. Kayıt: `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar"; `docs/05-faz1-is-listesi.md`, İş 4.
21. **Şirketin kendi giriş sistemiyle giriş (SSO).** İleride. Kayıt: `docs/bekleme-listesi.md`.
22. **Unvan ve vergi numarası.** Ödeme sağlayıcısı seçilene kadar toplanmaz; seçimle birlikte yeniden ele alınır. Faturayı sağlayıcı kesecekse hiç toplamamız gerekmeyebilir. Alan adı doğrulama (bir şirketin alan adındaki kullanıcıları firma hesabına bağlama) ve bütün hesap sahiplerine ulaşılamazsa belgeyle hesap kurtarma ileride yapılır. (Aynı konunun "birden fazla sahip olabilir, sahiplik devredilebilir" kısmı 15. kararla verilmişti.) Kayıt: alan adı doğrulama ve hesap kurtarma `docs/bekleme-listesi.md` içinde; unvan ve vergi numarası yukarıda "Ertelenenler" başlığında.
23. **Hesap türü.** Şimdilik tek tür firma hesabı var; TC kimlik numarası toplanmaz. Bireysel ve kurumsal ayrımı Faz 3'te bir fiyat paketi olarak ele alınır. Kayıt: `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar".

Aynı gün, hazır paketlerin projeye kurulmasıyla ilgili üç karar önerildiği gibi onaylandı (24, 25, 26) ve bir adlandırma konusu kapandı (27). 24, 25 ve 26, İş 3'ün üçüncü parçasıyla (paket kurulumu) programa girdi.

24. **Kurulum ne zaman geri alınır.** Bir projeye kurulan paketler, projeye henüz hiç kayıt girilmemişken tek adımda geri alınabilir. Kayıt girildikten sonra geri alınamaz; yanlış paket sonradan fark edilirse ileride gelecek "modül çıkarma" kullanılır. Kayıt: `docs/kararlar/0012-paket-kurulumu.md`, "Proje sahibinin onayladığı iş kararları" 1.

    Ek koşul (24. kararın kendisi değil, tasarımın getirdiği): projeye bir kez davet gönderildiyse ya da taraf eklendiyse (sonradan silinse bile) kurulum geri alınamaz; firma hesabının sahibi olmayan etkin bir üye varken de alınamaz. Roller paketle geldiği için, paket kalkarsa bu kişilerin projede ne yapabileceği belirsiz kalırdı. Koşulların tam listesi: `docs/kararlar/0012-paket-kurulumu.md` §5.

25. **Gerekli paketler kendiliğinden seçilir.** Yeni proje formunda Boru paketi seçilince, onun çalışması için gereken Ortak ve Kaynak paketleri de kendiliğinden seçilir. Boru seçili kaldıkça bu ikisinin işareti kaldırılamaz; yanında nedeni yazar. Kayıt: `docs/kararlar/0012-paket-kurulumu.md`, "Proje sahibinin onayladığı iş kararları" 2.
26. **Kurulum hakkı.** Bir projeye en çok 5 kez paket kurulabilir; geri alınan kurulumlar da sayılır. Beşinci kurulum geri alınamaz, böylece proje hiçbir zaman "kurulamaz ve boş" kalmaz; farklı paket gerekirse yeni proje açılır. Proje sayfasında kalan kurulum hakkı görünür. Ayrıca bir kişi saatte en çok 20 kez kurulum ya da geri alma yapabilir. Kayıt: `docs/kararlar/0012-paket-kurulumu.md`, "Proje sahibinin onayladığı iş kararları" 3.
27. **Ekrandaki adlar şimdilik kalır.** "Hazır paket", "Hesap sahibi", "Proje kodu", "Kurulum bekliyor", "Ad Soyad", "Parola" ve "Hesap dili" olduğu gibi kalır. Sizin sözünüz: değiştirmek kolay, şu anda böyle dursun. Kayıt: yalnız bu dosya (ayrı bir karar kaydı yok).

### 22 Aralık 2026

Davet ve üyelikle ilgili dokuz karar önerildiği gibi (hepsi A) onaylandı. 28 ile 35 arası İş 3'ün dördüncü parçasında (3d) uygulandı; 35. karardaki gizleme işi henüz yazılmadı, ilk gerçek kullanıcıdan önce yazılacak (`docs/bekleme-listesi.md`). Kayıt: `docs/kararlar/0013-davet-ve-uyelik.md`, "Proje sahibinin onayladığı iş kararları". Aynı gün bir saha sorusu (37) ve roller ve yetkilerle ilgili bütün sorular (38 ile 46) da cevaplandı.

28. **Projeye kişiyi kim davet eder ve çıkarır.** Hesap sahibi ve o projenin "Proje yöneticisi". Proje yöneticisi başka bir proje yöneticisi atayamaz, hesap sahibine dokunamaz.
29. **Hesap sahibi öteki hesap sahibini çıkarabilir.** Firma hesabını açan kişi de buna dahildir. Kimin kimi çıkardığı öteki sahiplere görünür. Son hesap sahibi çıkarılamaz (15. karar).
30. **Daveti kabul eden projeye hemen girer.** Kimin ne zaman girdiği listede görünür. Kabul edilen risk: davet bağlantısını ele geçiren ve davetlinin e-postasını bilen biri, davetli henüz kaydolmamışken onun yerine girebilir; fark edilince çıkarılır. E-posta doğrulaması gelince bu açık kapanır.
31. **Firma hesabından çıkarılan kişiyi yalnız hesap sahibi geri alır.** Proje yöneticisi yeniden ekleyemez.
32. **Sahipliği bırakan ama şirkette kalan kişi projelerinde kalır.** Yalnız kendi projelerini görür. Paketi kendisi kurduğu projede yönetici olarak kalır ve kişi davet etmeyi sürdürür; o orada oldukça paket kurulumu geri alınamaz.
33. **Davet edilen herkesin firması yazılır.** İlk davetten önce kendi firmanızı da eklersiniz. "Salt okunur" rolü kime verilirse bütün firmaların kayıtlarını görür; ekran uyarır.
34. **Projedeki kişileri hesap sahibi ve proje yöneticisi görür.** Taşeron, öteki taşeronun ekibini görmez.
35. **Katılmayan davetlinin e-postası 90 gün sonra gizlenir.** Davetin yapıldığı bilgisi kalır. Hukuki yönü danışmana sorulacak.
36. **Yeni sayı sınırları programa geçti.** (Firma hesabı sınırı ve iletisi 50. kararla değişti.) 17. karardaki 3 firma hesabı ve 10 proje sınırı, davet işinden önce ayrı küçük bir parça olarak uygulandı. Sınıra takılan kişi yalnız sınıra ulaştığını görür; "destek ile iletişime geçin" cümlesi kaldırıldı, çünkü sınırı istekle artırma yolu henüz yok.
37. **Bir kişi aynı projede tek firma adına çalışır.** Saha cevabınız: kişi aynı anda iki firmada çalışmaz. Davet tasarımı buna göre yazılıdır; kişinin projede tek firması olur. Kişi firma değiştirirse üyeliğindeki firma ve rol değiştirilir.

Aşağıdaki dokuz karar rollerin ve yetkilerin uygulandığı işte (İş 4) hazır paketlere ve programa yazılacak. **Bugün kodda yoklar** (44. karardaki düğme ve 45. karar hariç); çoğunun sonucunu kayıt tabloları gelince göreceksiniz. Kayıt: `docs/kararlar/0014-yetki-katmani.md`.

38. **Muayene firmasına işi projenin kalite ekibi atar.** Atama açık bir işlemdir: yetkili kişi kaynağı, test paketini ya da kaynakçı testini seçip firmaya atar, isterse toplu. Kimin ne zaman atadığı geçmişte görünür, yanlış atama geri alınır. Atanmayan işi firma hiç görmez. Hazır rollerde bu yetki "Kalite mühendisi" ve "Proje yöneticisi"ndedir; "Roller" ekranından değiştirilebilir. Firmanın işi kendi inspektörlerine bölmesi yoktur: atanan işi firmanın bütün kişileri görür. (20. kararın açık kalan sorusu böyle kapandı.)
39. **Atanan kaynakla birlikte açılanlar.** Kaynağın Weld Log bilgisi, WPS'i, PQR'ı, kaynakçısının belgesi ve NDT raporu; yalnız o işe ait olanlar. İzometri ve rapor dosyasının sınırı 65. kararla belli oldu: ikisi de açılır.
40. **WPS ve PQR'ın sahibi vardır.** Ana firmanın WPS ve PQR'larını bütün taşeronlar görür. Bir taşeronun kendi WPS ve PQR'ını yalnız o taşeron, ana firma ve işveren görür; muayene firması ancak kendisine atanan işteyse. Belgeye "Sahibi" alanı eklenir ve doldurulması zorunludur; sahibi yazılmamış belge taşeronlara gösterilmez.
41. **Taşeron öteki taşeronların işini görmez; izometriye taşeron yazılır.** İzometride iki yer olur: "İmalat taşeronu (atölye)" ve "Montaj taşeronu (saha)"; aynı firma da olabilir. Tabloda toplu verilir. Taşeron kendisine verilen izometriyi, kaynağı girilmeden önce de görür. Hatta ayrıca taşeron yazılmaz: taşeron, izometrisi kendisine verilmiş hatları görür.
42. **NDT firması yalnız kendisine gönderilen talepleri görür.** Talepteki kaynaktan çap, kalınlık, malzeme, boru sınıfı, kaynak tipi ve yer görünür; kaynakçının adı ve öteki sonuçlar görünmez. Kaynak numarasını ve taşeronun adını da görür.
43. **Taşeron, NDT raporunu açabilir.** İçinde kendi kaynağı olan raporu görür, değiştiremez. Raporda başka taşeronun kaynağı da olsa dosyasını açar (61. karar); programdaki satırlardan yalnız kendi kaynaklarının sonucunu görür. Muayene firması için aynı kural, kendisine atanan kaynağın raporunda geçerlidir (65. karar).
44. **Projede görevi olmayan hesap sahibi** her şeyi görür, dışa aktarır, kişileri ve rolleri yönetir; kayıt değiştirmek için önce kendine rol verir. Bunun düğmesi programda var.
45. **Hesap sahibi, kendine başka bir tarafın rolünü verirken tarafını da seçer.** İşveren, taşeron ya da üçüncü taraf rolü tarafsız alınamaz. Önceden tarafsız alınmış rol silinmez, ama taraf seçilene kadar yetki vermez. Ana yüklenicinin rollerinde ve her tarafa verilebilen rollerde (örneğin "Salt okunur") taraf seçmek gerekmez. **Bu karar programda.** Kayıt: `docs/kararlar/0013-davet-ve-uyelik.md`, "4-0'da değişenler".
46. **Kaynak başka taşerona geçince yeni taşeron bütün geçmişi görür.** Eski taşeronun kişileri "başka firmadan bir kişi" diye görünür. Eski taşeron kaydı artık göremez.

Aynı gün iş sırası ve yeni ekranlarla ilgili beş karar verildi. **Bugün kodda yoklar** (51. karar hariç; o bir çalışma kuralıdır). Ekranların taslakları kodlanmadan önce size gösterildi (52 ile 54). 48, 49 ve 50'nin kaydı: `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md`.

47. **İşlerin sırası.** Beş aşama: (1) roller ve yetkiler, (2) projenin içi ve kayıt tabloları, (3) Excel ve yedek, (4) muayene ve raporlar, (5) yapay zekâ. 3D görünüm ve müşterinin kendi sunucusuna kurulum sonra gelir. İkinci aşama bitince size yeniden sorulacak: yapay zekânın ilk halini öne alalım mı? Kayıt: yalnız bu dosya. (İlk üç aşama `docs/05-faz1-is-listesi.md` içindeki İş 4 ile İş 10'dur; dördüncüsü Faz 2, beşincisi Faz 3. `docs/01-mimari.md` içindeki yedi aşamalı geliştirme süreci başka bir şeydir.)
48. **Önce seçim sayfası, sonra projenin menüsü.** Girişten sonra firma hesabının ve projelerin seçildiği bir sayfa açılır; bu sayfada sol menü yoktur. "Firmamın projeleri" ile "Davet edildiğim projeler" ayrı durur. Sol menü projeye girince açılır: üstte proje ve iş kolu değiştirici, altında o iş kolunun bölümleri, sonra "Ortak", en altta kişiler ve davet, roller, proje ayarları. Kişi yalnız rolüne açık bölümleri görür. İlk kez giren kişiye iki yol gösterilir: "Şirketim için başlatıyorum" ve "Davet bekliyorum". ("Firmamın projeleri" başlığı 13. kararın tek istisnasıdır; başka her yerde "Firma hesabı" denir.)
49. **Firma hesabının kendi sayfası olur.** Hesabın adı, projeleri ve kişileri tek sayfada görünür. Kişi davet etme düğmesi burada, projenin yanında da bulunur.
50. **Kişi başına en çok bir firma hesabı.** Önce üçtü; bu karar 17. kararı değiştirir. Elinde daha fazlası olan kişi hiçbir şey kaybetmez, yalnız yenisini açamaz. İkinci bir şirketi olanın hesabını biz açarız. Bu şu demektir: açma hakkını biz artırırız, hesabı kişi kendi girişiyle kendisi açar. Hakkı artıran komut 23 Aralık 2026'da geldi (`pnpm db:limits`; yalnız yönetici bağlantısıyla çalışır); 19. karardaki izin hâlâ yoktur, en geç ilk gerçek kullanıcılardan önce gelir. Başka bir firmanın projesinde çalışmak için firma hesabı gerekmez, davet yeter (16. karar).
51. **Denetimin sıklığı.** Yetki, güvenlik ve veri işlerinde sıkı düzen sürer: önce tasarım denetlenir, sonra yazılan denetlenir, düzeltme yeniden denetlenir. Riski az işte (ekran, metin, test, doküman) her adımda yalnız ilgili testler çalışır; bütün testler ve tarafsız denetim parça bitince bir kez yapılır. Kayıt: `CLAUDE.md`, "Çalışma biçimi".

Aynı gün ekran resimlerini gördünüz ve onayladınız; üç küçük soru da önerildiği gibi (A) kapandı. **Bugün kodda yoklar.** Kayıt: `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md`.

52. **Tek projesi olan da seçim sayfasını görür.** Herkes girişten sonra aynı sayfayı görür ve projesine oradan girer; ikinci bir projeye davet edilince alıştığı ekran değişmez.
53. **Projeye girince menüdeki ilk hazır ekran açılır.** Her girişte aynı yer açılır; kişinin en son açtığı sayfa değil. Kayıt tablosu gelene kadar ilk açılan Proje ayarlarıdır. Tablo gelince çoğu kişide Weld log olur; NDT firmasında NDT, devreye almada Test paketleri. Gösterge panelleri yapılınca, onu gören kişide Özet olur.
54. **"Kaynakçı ve WPS" ile "Kaynakçı testi" menüde "Ortak" altında durur.** Boru, çelik ve tank aynı kaynakçı listesini kullanır; projede ikinci bir iş kolu olunca aynı liste iki yerde görünmez.

Aynı gün üç iş eklendi: firmaların kendi düzenlerini yapay zekâyı beklemeden kurması için. **Bugün kodda yoklar.** Kapsamları ve taslak ölçütleri `docs/05-faz1-is-listesi.md` içindedir; her birinin ayrıntılı tasarımı kendi karar kaydında yazılır ve kodlanmadan önce denetlenir.

55. **"Tabloyu düzenle".** Yetkili kişi projenin tablosuna sütun ekler, sütunun adını değiştirir, kullanılmayanı kaldırır; bu değişikliği projedeki herkes görür ve geri alınabilir. "Kaldırır" şu demektir: sütun ekranlardan kalkar, içindeki bilgi arşivde kalır ve sütun sonradan geri getirilebilir. İlk sütun değişikliğinden sonra paket kurulumu geri alınamaz; ekran bunu önceden söyler. Her kişi ayrıca yalnız kendi ekranı için sütun gizler ve sırasını değiştirir. İkinci aşamada, tablo ekranından hemen sonra yapılır; yapay zekâ (beşinci aşama) sonra aynı altyapıyı kullanır. Kayıt: `docs/05`, İş 6b.
56. **Firma kalıbı.** Bir projede kurduğunuz düzeni firma hesabınızda adıyla saklarsınız; yeni projeyi onunla açabilirsiniz. Yalnız düzen taşınır; kayıtlar, kişiler, davetler, taraflar ve geçmiş taşınmaz. Kalıbı hesap sahibi ve proje yöneticisi görür; yeni projeyi hesap sahibi açtığı için projeye uygulayan da odur. Başka firma da, projeye davet ettiğiniz taşeron da göremez. Kimin göreceği ileride roldeki bir yetkiyle ayarlanabilir olmalıdır. Kalıp sonradan değişirse eski projeler değişmez. İkinci aşamanın sonunda, "Tabloyu düzenle"den sonra yapılır. Kayıt: `docs/05`, İş 7b. (Adı 186., kimin gördüğü 189. kararla değişti; bugünkü adı "firma şablonu"dur.)
57. **Excel'den tablo kurma.** Yüklediğiniz dosyada programda karşılığı olmayan sütunlar varsa program onlar için yeni sütun önerir (sütun başlığını ad olarak alır, türünü tahmin eder); yetkili kişi düzeltebilir ve onaylarsa eklenir. Yetkisi olmayan kişiye bu sütunlar yalnız bildirilir. Yapay zekâ kullanmaz. Sütun eklemek ile veriyi yüklemek ayrı ayrı geri alınır: yükleme geri alınınca sütun kalır, istenirse ayrıca kaldırılır. Üçüncü aşamada, Excel yüklemesiyle birlikte yapılır. Kayıt: `docs/05`, İş 8b.

23 Aralık 2026'da proje sahibi iki firmanın gerçek weld log düzenini gösterdi. Dosyalar onun bilgisayarındadır ve depoya girmez (kural 9); buradaki maddeler yalnız düzenlerin farkından çıktı.

58. **Flanşlı ve dişli bağlantılar weld log'da, kaynaklarla aynı tabloda durur.** Kaynak adedine ve inç-dia hesabına katılmazlar. Hazır pakette bugün bu bağlantı tipleri yoktur; boru paketinin yeni sürümüyle eklenir (parça 4-1c; düzelecek yerlerin listesi karar 0020 §9). Muayeneleri 69. karardadır. O sürümde ölçüler bağlantı tipine bakmalıdır: bugün `joint` her satırı 1 sayar. Kayıt: `docs/05`, İş 6b ve İş 8.

Aynı gün kayıt tablolarının tasarımında çıkan iki soru, verdiğiniz iki örnek düzene bakılarak kapandı; ayrıca cevaplamanız gerekmiyor, yanlış anlaşıldıysa söyleyin. **Bugün kodda yoklar.** Kayıt: `docs/kararlar/0019-kayit-cekirdegi.md`.

59. **Aynı kaynakçı bir kaynakta birden çok sıraya yazılabilir.** Verdiğiniz iki örnek düzende kaynakçısı yazılı satırların neredeyse hepsi böyle (örneğin kökü ve kapağı aynı kişi yapınca). Her sıra kendi yerinde durur: 1. kaynakçı silinince 2. kaynakçı onun yerine kaymaz, boş sıra boş kalır. Kaynakçının kaynak adedinde ve inç-dia toplamında o kaynak bir kez sayılır. Bunun için boru paketinin yeni sürümü çıkar; bugünkü deneme projeleriniz eski sürümle kalır, denemek için yeni proje açmanız gerekir.
60. **Numarada büyük ve küçük harf farkı yoktur.** "W01A" ile "W01a" aynı kaynaktır; biri varken öteki açılmaz, program "bu numara kullanılıyor" der. Kural bütün numaralar için geçerlidir (izometri, spool, WPS). Verdiğiniz iki örnek düzende yalnız harf büyüklüğüyle ayrılan numara yoktur. Yazdığınız biçim olduğu gibi görünür.

Aynı gün kalan dokuz açık soruyu cevapladınız. **Bugün kodda yoklar.** 61 ile 67 ve 69 hazır paketlerin yeni sürümleriyle gelir. Kayıt: `docs/kararlar/0020-hazir-paketlerin-yeni-surumu.md`.

61. **NDT raporunun dosyasını, raporda kaynağı olan taşeron açar.** Raporda başka taşeronların kaynağı olsa da açar; bu durumda birbirlerinin sonucunu dosyada görürler, bunu bilerek seçtiniz. Programdaki kayıtlar kapalı kalır: öteki taşeronun kaynağı ve sonucu listelerde görünmez. Raporda hiç kaynağı olmayan taşeron raporu da göremez.
62. **İki firmanın WPS'i aynı numarayı taşıyabilir.** PQR için de geçerlidir. Program numarayı her yerde firmanın adıyla birlikte yazar: "WPS-001 / firma adı". Excel'de yalnız numara yazılmışsa ve iki WPS uyuyorsa program kendisi seçmez, size sorar ve cevabı hatırlar.
63. **Taşeronun WPS ve PQR'ını ana yüklenicinin kaynak mühendisi girer.** Taşeron onları yalnız görür.
64. **Montaj taşeronu, montajı kendisine verilen izometrilerin spool'larını görür,** onları atölyede başka taşeron hazırlamış olsa da: numarasını ve yüzde kaçının bittiğini. O spool'un kaynakları, sonuçları, kaynak sayısı ve test paketi kapalı kalır. Spool'u hazırlayan firmanın adı görünür.
65. **Muayene firması, kendisine atanan kaynağın izometrisini ve NDT raporunun dosyasını açar.** İkisinde atanmamış kaynaklar da bulunabilir; onların programdaki kayıtları kapalı kalır. İzometride çizimi, numarayı, revizyonu, bölgeyi, boru sınıfını, akışkanı ve çapı görür; kaynak sayılarını görmez. İzometrinin iki taşeronunun adı görünür.
66. **Test paketinin sahibi olan taşeron paketin tamamını görür.** Bütün belgelerini ve öteki firmaların punch'larını görür; yalnız açık olanları değil, kapanmışları da (bunu aynı gün ayrıca sorduk, doğruladınız). Başka firmanın punch'ını değiştiremez ve kapatmaya gönderemez. Paketin sahibi olmayan taşeron, içinde kaynağı olsa da paketi görmez.
67. **İzometri, çizimi yüklenmeden girilebilir.** Çizimi eksik olanlar ayrı bir süzgeçle listelenir. Çizimden veri çıkarmak için çizim yine gerekir.
68. **İletişim adresi, şirketin alan adıyla ayrı bir destek adresi olur.** Adresi siz açacaksınız ("Sizin yapmanız gerekenler"). O zamana kadar ekranda adres yazmaz. Kayıt: `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md` §8.
69. **Flanşlı bağlantının tork kaydı olur, dişli bağlantı muayene istemez.** İkisi de fit-up ve kaynak muayenesinden geçmez. Flanşta sıkma tarihi, tork değeri ve sıkan kişi girilir; kontrol eden, kaydı gönderen kişidir. Dişli bağlantı yalnız listede durur. İkisi de kaynak adedine ve inç-dia hesabına katılmaz (58. karar).

Aynı gün son sorular da cevaplandı. 70 ile 90'daki ad boru paketinin 1.3.0 sürümündedir ve ekranda kayıt tablosuyla birlikte görünür. 71 ile 87, VT'nin oranı ve 91 ondan sonraki sürümle gelir (parça 4-1c). 88 dördüncü aşamadadır, 89'un kendi tasarımı vardır (karar 0023). 92 programdadır, 93 kaynakçı paketinin 1.2.0 sürümündedir; 99'daki iki numara da oradadır; 94 ile 98 ve 100, 102, 103 sonra gelir (kararlar 0024 ve 0025).

70. **Weld log'da kaynakçı sütunlarının başlığı iki katlıdır.** "Kök" altında "1. kaynakçı" ve "2. kaynakçı", "Kapak" altında "1. kaynakçı" ve "2. kaynakçı". Tek satırlık yerlerde (form, süzgeç, Excel başlığı, geçmiş) "Kök, 1. kaynakçı" yazar. Dörtten çok kaynakçı ya da ayrı "Dolgu" isteyen firma sayıyı ve adları "Tabloyu düzenle" ile kendisi değiştirir. Kaynakçı doğrudan hücreye, numarasıyla yazılır (K-014 gibi; 93). Görünüşünü taslak resimde onayladınız. Kayıt: `docs/03-tanim-semasi.md`, "Yerlerin adları"; `docs/05`, İş 6b.
71. **Flanşın tork kaydını inspektör ya da taşeronun kalite sorumlusu girer, kalite mühendisi onaylar.** Fit-up ile aynı düzendir. Kayıt: karar 0020 §9.
72. **SOB, SOW, TW ve SP kaynak sayılır.** Dördü de bağlantı tipi listesine eklenir; muayeneden geçer, kaynak adedine ve inç-dia hesabına katılır. Açılımlarını bilmediğimiz için listede kısaltmanın kendisi yazar; doğru adlarını yazarsanız ekleriz. Kayıt: karar 0020 §9.
73. **Weld log tablosunda muayeneler ayrıntılı sütunlardır; tablo yana kayar.** Gözle muayenenin (VT) tarihi, rapor numarası ve sonucu; her NDT yönteminin oranı, talep numarası, rapor numarası, tarihi ve sonucu ayrı sütundur. RT, UT ve PAUT'ta hata tipi ve hatanın ölçüleri de yer alır. Tablonun sayfaya sığması gerekmez, yeter ki kaydırması rahat olsun. Ekranın taslağını geniş ekran ve telefon için onayladınız. **Bugün pakette yok:** boru paketinin 1.7.0 sürümünde gelir (parça 4-1c). Kayıt: karar 0022; `docs/05`, İş 6.
74. **Bir kaynaktaki bütün hatalar ayrı ayrı girilir, tabloda toplam tamir boyu yazar.** Dökümü ayrı açılan ayrıntı bölümündedir: hangi hata tipi, nerede, ne kadar, hangi boyutta. UT ve PAUT'ta yükseklik ve derinlik de dökümdedir. **Bugün programda yok:** 73 ile birlikte gelir. Kayıt: karar 0022; `docs/05`, İş 4 ve İş 6.
75. **Reddedilen kaynaktan tek işlemle yeni satır açılır; onu yetkili kişi açar, kendiliğinden açılmaz.** W04 reddedilince yetkili kişi satırındaki düğmeyle W04R1'i açar. Yeni satır aslının hemen altında durur. Kimlik ve malzeme bilgileri kopyalanır; kaynakçı, tarih, muayene ve hata alanları boş gelir; hangi kaynaktan açıldığı yazılır. **Bugün programda yok.** Kayıt: karar 0022; `docs/05`, İş 4 ve İş 6.
76. **Tamir satırı kaynak adedine ve inç-dia hesabına katılmaz. Tamirden başka iki tür daha vardır:** boru tamamen kesilip yeniden kaynatılınca kesme (C1), bazı durumlarda yeniden kaynak (RW). Türü açan kişi seçer, program yalnız önerir (bunu bize bıraktınız; ret yoksa seçim yalnız RW'dir, 80). Kayıt: karar 0022.
77. **Yeni satırı hazır rollerde kalite mühendisi ve kaynak mühendisi açar.** Bu hak ayarlanabilir: rolleri yönetebilen kişi "Roller" ekranından başka bir role, gerekirse taşerona da verebilir. Kayıt: karar 0022.
78. **Kesme (C1) ya da yeniden kaynak (RW) açılınca eski kaynak "kesildi" olur ve bitmiş sayılmaz.** Yenisi kaynatılınca bağlantı yeniden bitmiş olur. Toplam adet hep bir kalır. Kayıt: karar 0022.
79. **İki tamirden sonra program kesmeyi önerir.** Sayı projeye göre değişen bir ayardır; kişi yine istediğini seçer. Kayıt: karar 0022.
80. **Numara ve neden.** İki tamirden sonra kesilen W04'ün yeni satırı W04C1 olur. Ret olmadan, örneğin revizyon yüzünden kesilip yeniden yapılan kaynak RW'dir ve nedeni yazılır. Ret almamış kaynaktan tamir (R) ya da kesme (C) satırı açılamaz, yalnız RW açılır. Kayıt: karar 0022.
81. **Yeni satır hangi muayeneden geçer.** Tamir satırı (R) fit-up'tan geçmez; kesme (C) ve yeniden kaynak (RW) geçer. Yeni satırda WPS boş gelir. Kayıt: karar 0022.
82. **Kesilen kaynak, kaynatıldığı ayın adedinden düşer.** Kasımda kaynatılıp aralıkta kesilen kaynak kasımın adedinde kalmaz; geçmiş ayın raporu bu yüzden sonradan değişebilir. Kayıt: karar 0022.
83. **NDT oranı kaynağa değil gruba aittir.** %10 RT, gruptaki 100 kaynağın 10'unda RT yapılması demektir; RT yapılan kaynağın kendisi bütün çevresiyle (%100) çekilir. Oran bütün projedeki o gruptan hesaplanır, taşeron ayrımı yapılmaz. Kayıt: karar 0022.
84. **Oranlar bir kural sayfasından ayarlanır.** Boru sınıfı, akışkan, hizmet sınıfı gibi ölçütlere göre değişir; basınç sınıfı (150, 300, 600) ölçüt değildir, çünkü standartlarda oranı belirlemez. Yetkili kişi "NDT kuralları" sayfasından belirler (89). Kayıt: karar 0022.
85. **Tamir ve kesme satırında RT zorunludur, ama yalnız alın ve oluk kaynağında;** RT yerine UT ya da PAUT da yeter (91). Soket ve köşe kaynağının tamirinde RT istenmez: MT ya da PT yeniden yapılır, hangisinden ret almış olursa olsun ikisinden biri yeter. Ret olmadan açılan RW'de RT zorunlu değildir, grubun oranına uyar. Kayıt: karar 0022.
86. **Ceza.** Tamirin (R) reddi yeni ceza kaynağı doğurmaz; kesilip yeniden yapılan kaynağın (C) reddi doğurur. Kayıt: karar 0022.
87. **Test paketinin NDT'si,** içindeki zorunlu muayeneler kabul edilip açık ret kalmayınca tamamdır. Grubun oranı henüz dolmadıysa program yalnız uyarır, paketi durdurmaz. Kayıt: karar 0022.
88. **NDT sonuçlarının raporlardan weld log'a kendiliğinden toplanması öne alınmaz,** sırasında (dördüncü aşama) yapılır. Weld log'daki talep, rapor, tarih, sonuç ve tamir boyu sütunları o zamana kadar boş durur. Kayıt: karar 0022.
89. **"NDT kuralları" sayfası hazır kurallarla başlatılabilir ve bütünüyle özelleştirilir.** Hazır kurallar ASME B31.3, ASME B31.1 ve bunlara denk gelen EN standartlarına göre yazılır. Projede her kural değiştirilir, silinir, yenisi eklenir. Tasarımı yazılıyor. Kayıt: karar 0023.
90. **Sütunun adı "NDT oranı"dır.** VT, MT, PT, RT, UT ve PAUT'un oranları ayrı ayrı bulunur ve farklı olabilir; yalnız MT ile PT tek oranı paylaşır (91). Kayıt: karar 0022.
91. **Birbirinin yerine geçen muayeneler.** MT ile PT birbirinin yerine geçer ve tek oranı paylaşır. RT, UT ve PAUT da birbirinin yerine geçer, birinin yapılması yeter; tamir (R) ve kesme (C) satırlarında da böyledir. Şartnamesi "mutlaka RT" diyen proje bunu ayardan kapatır. Kayıt: karar 0022.
92. **Her bölümde ne işe yaradığını söyleyen kısa bir yazı bulunur.** Ekranı hazırlanan bölümde önce bu yazı, altında "Bu ekran hazırlanıyor" durur. Yazılar hazır paketlerle gelir; eski deneme projelerinizde görünmez, yeni proje açmanız gerekir. Ekranı hazır olan bölümde başlığın yanındaki "i" düğmesiyle açılır (tablo ekranıyla gelir). Kayıt: `docs/03-tanim-semasi.md`, "Bölümün açıklaması"; `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md` §7.
93. **Kaynakçı numarası projede eşsizdir ve tek kişiye aittir.** İşten çıkıp dönen kaynakçı aynı numarayı alır. Aday kaynakçı deneme numarasıyla (T001 gibi) yazılır, testi geçince kaynakçı numarasını (K-014 gibi) alır; eski numarayla arayan onu yine bulur. Programın verdiği sicil numarası kalktı. Numarayı ana firmanın kaynak mühendisi atar, taşeron veremez. Projeyi yöneten kişi de kaynakçı açabildiği için numarayı yazabilir; bu hak "Roller" ekranından değişir. Kayıt: karar 0025; paketteki hali `docs/06-paket-yazimi-notlari.md`, 43.
94. **Ayrılmış kaynakçı kaynağa yazılabilir,** ama kaynak tarihi onun ayrılma tarihinden sonra olamaz. Kayıt: karar 0025.
95. **Kaynakçının bilgileri ve performansı başka firmalarla paylaşılmaz.** Bütün şantiyelerdeki performansını izleyip müşterilere sunmak yalnız gelecek fikri olarak duruyor; ele alınmadan önce hukuki görüş ister. Kayıt: karar 0025, `docs/bekleme-listesi.md`.
96. **Çap 3/4 diye yazılabilir,** kayda 0,75 geçer. Kayıt: karar 0024.
97. **Peş peşe girişte yeni satır hazır gelir:** önceki satırın yer ve boru bilgileri yazılı, numara bir artmış olur. Heat numarası gelmez, elle yazılır. Kayıt: karar 0024.
98. **Kaynağın izometrisi ile spool'unun izometrisi farklı olamaz.** Önerimizi kabul ettiniz. Kayıt: karar 0024.
99. **Kaynakçının iki numarası vardır.** "Kaynakçı no"yu ana firmanın kaynak mühendisi verir, projede eşsizdir. "Firma numarası" kaynakçının kendi firmasındaki ya da atölyedeki numarasıdır; isteğe bağlıdır ve iki kişide aynı olabilir. Kayıt: karar 0025.
100. **Numarası ve sertifikası gelmemiş atölye kaynakçısı kaynağa yazılabilir,** bilgileri sonra tamamlanır. Ana firma numarayı verene kadar geçici numara taşır (A/014 gibi: firma kodu ve atölye numarası). Kayıt: karar 0025.
102. **İleride sertifika yüklenir ve kaynakçının bilgileri ondan okunur.** Kayıt: karar 0025.
103. **Geç girilen ayrılış tarihi,** o tarihten sonra yazılmış kaynak varsa reddedilir. Kayıt: karar 0025.
104. **"Müşteri" ve "işveren" derken ana firmayı kastediyorsunuz.** Programdaki "İşveren" rolü ise ana firmaya işi veren firmadır. Kayıt: karar 0025.

Kaynakçılarla ilgili kararlar (23 Aralık 2026). **Bugün kodda yoklar.** Kayıt: `docs/kararlar/0025-kaynakci-kimligi.md`.

105. **Kimlik numarası gelmemiş kaynakçı da yazılabilir;** bilgisi "eksik" görünür, sonra tamamlanır. Kimlik gelmeden proje numarası (K-014 gibi) verilmez, firma kodu ve atölye numarasından geçici numara taşır (A/014 gibi). "TC'siz kaynakçı eklenemez" sözünüzün yerini bu aldı. Kimlik TC, yabancı kimlik ya da pasaport numarasıdır ve projede tek kişiye aittir.
106. **Eski liste yüklenirken proje numarası kimlik olmadan da kabul edilir.** Program kaç kaynakçının kimliğinin eksik olduğunu söyler.
107. **Aday kaynakçı deneme numarasını (T001) kimliğinden önce alabilir, ama proje kaynağına yazılamaz.** Testi geçip kimliği girilince proje numarası atanır. Deneme numarasını program, kaynakçı testi oluşturulurken kendiliğinden verir; elle de yazılabilir.
108. **Taşeron kendi kaynakçısını geçici numarayla ekler.** Adı, firma numarasını ve kimliği yalnız eklerken yazar; sonraki düzeltmeyi kaynak mühendisi yapar. Son cümle bizim önerimizdir: yoksa numarası verilmiş bir kaynakçı sonradan başka bir kişiye çevrilebilirdi.
109. **Aynı kişinin iki kaydı birleştirilebilir.** Geçici numarayla yazılmış kişinin zaten numarası olduğu anlaşılırsa bütün kaynakları tek kayıtta toplanır. Bunu kaynak mühendisi ya da proje yöneticisi yapar.
110. **Program projenin ortasında da alınabilir.** Eski weld log'u proje yöneticisi de kaynak mühendisi de Excel'den yükler. Atölye ya da taşeron sonradan katılınca kendi eski kayıtlarını görür. Weld log ileride Excel'e de aktarılır.
111. **İleride: QR kodlu kaynakçı kartı.** Kredi kartı boyutunda; telefonla taranınca kaynakçının profili ve sertifikası açılır. Bugün yapılmaz, tasarım onu engellemez.
112. **Aday listesi, onaylı welder listesinden ayrı bir sayfadır.** Aday, onaylı listede, seçim kutularında ve sayımlarda görünmez. Testi geçip numarasını alınca onaylı listeye geçer; testleri ve T001 numarası geçmişinde kalır. Kalan aday, aday listesinde "Rejected" olarak durur. Numarası bekleyen atölye kaynakçısı (A/014) aday değildir, onaylı listede "eksik bilgi" ile görünür.
113. **Sektörün kelimeleri ad ve başlıklarda İngilizce, cümlelerde Türkçedir.** Tablo, sütun, adım, durum ve seçenek adları çevrilmez: Welder, Weld date, Defect type, Reject rate, Test package, Isometric. Uyarı, yardım metni ve bölüm açıklaması düz Türkçedir: "Kaynakçının sertifikası bitti."; "Welder'ın sertifikası bitti" yazılmaz. Fit-up, spool, punch, WPS, NDT gibi sahada zaten böyle söylenenler cümlede de durur. Görev adları (Inspector dışında), firma, taşeron, ana firma ve düğmeler Türkçedir; "NDT oranı" adı Türkçe kalır. Weld log başlıkları "Root" ve "Cap" altında "Welder 1", "Welder 2" oldu (70). Kayıt: `docs/sozluk.md`, "Ekranda nasıl yazılır".

### 24 Aralık 2026

114. **İleri tarih yalnız yapılmış işte uyarır.** Fit-up, kaynak ve test gibi yapılmış işin tarihine bugünden sonrası yazılırsa program uyarır, yine kaydeder. NOI date gibi planlanan tarihte uyarmaz. Hangi tarihin hangisi olduğu pakette yazılıdır, eski deneme projelerinizde uyarı çıkmaz. Kayıt: karar 0024.
115. **Spool iki türlü yazılabilir:** `SP-01` ya da izometrisiyle birlikte `ISO-01001/SP-01`. Yazılan izometri satırdakiyle uyuşmazsa kabul edilmez. Kayıt: karar 0024.
116. **LET kaynağında branş çapı yeter,** ikinci çap alanı yoktur. Kayıt: karar 0023.
117. **NDT request numarası `NDTR-00001` biçimindedir;** kural numarasıyla (`NDT-001`) karışmaz. Kayıt: karar 0023. **258. kararla değişti:** 4. aşamada biçimi kullanıcı belirler.
118. **Excel'den yapıştırırken boş duran hücre programdaki değeri silmez.** Silmek için hücrede Delete tuşu vardır. Kayıt: karar 0027 (118 ile 123).
119. **Programda olmayan izometri ve spool, liste görülüp tek onayla açılır; ama sonraki sürümde.** O güne kadar önce izometri ve spool listeleri yapıştırılır. Kaynakçı ve WPS yapıştırmadan hiç açılmaz.
120. **Yapıştırarak yeni kaynağı ana firma açar.** Taşeronun kalite sorumlusu yalnız var olan kaynakları doldurur. İsteyen projede "Roller" ekranından izin verilir.
121. **Excel'deki tamir satırları (W04R1) weld log'a girer:** ayrı kaynak gibi eklenir, adede ve inch-dia'ya katılır; önizleme kaç tane olduğunu söyler. Flanş ve dişli gibi kaynak olmayan bağlantılar girmez.
122. **Her yapıştırma önce ne yazacağını gösterir,** siz onaylamadan yazmaz.
123. **Bir yapıştırmada 20 sütunla yaklaşık 800, bütün sütunlarla yaklaşık 400 satır yeter.** Program kaç satır sığdığını kendisi söyler.
124. **NDT Request date ve Test release date ileri tarihte uyarmaz.** İkisi planlanan tarihtir (114). Kayıt: karar 0024, 0027.
125. **"Sütuna git" ile "Sütunlar" tek düğmedir ("Sütunlar"):** adına basınca o sütuna gidilir, kutusu gösterir ya da gizler. Yer açıldığı için Firma, Area ve Weld date süzgeçleri yeniden satırda durur. Kayıt: karar 0021, "6-2'nin notları".
126. **"Excel'den yapıştır" ekrandan kalktı;** kodu şimdilik duruyor. Yerine Excel dosyası yükleme gelecek. Kayıt: karar 0027.

### 25 Aralık 2026

127. **Tabloda geri alma ve satırın geçmişi.** Dört soruda da öneriyi seçtiniz; ekranı sırayla yapılacak. Kayıt: karar 0029.
     - Yanlış açtığınız satırı Ctrl+Z ile geri alırken program önce sorar ("W22 silinsin mi?"), çünkü satır bütün bilgileriyle silinir.
     - Satırın geçmişinde eski bir değerin yanında "Eski değeri yaz" düğmesi olur; basınca o değer hücreye yeniden yazılır.
     - "Projede son yapılanlar" listesi şimdi değil, toplu düzenleme ya da Excel yükleme ile birlikte gelir; onlar bu liste olmadan açılmaz.
     - Geri alınan hücre ekranda değilse tablo oraya kendiliğinden gitmez: altta ne değiştiği yazar, yanında "Hücreye git" düğmesi durur.

128. **NDT oranı kuraldan dolar.** Dört soruda da öneriyi ve "Uygula" ekranının taslağını seçtiniz. Kayıt: karar 0030.
     - Elle yazdığınız oranı silerseniz hücre boş kalır; "Uygula" deyince ya da kaynağın bilgisi değişince kuralın oranı gelir. "İstenmiyor" için 0 yazılır.
     - Kuralları daha önce girilmiş kaynaklara kuralı yazabilenler uygular: proje yöneticisi ve kalite mühendisi.
     - "Uygula" denince kaynatılmış, hatta RT'si yapılmış kaynağın oranı da değişir; tek adımda geri alınır.
     - Taşeron çapı, tipi ya da sınıfı değiştirince oran da değişir; geçmişte kimin değiştirdiği görünür.

129. **Olmayan izometri ve spool weld log'dan açılır; telefonda da yeni kaynak girilir.** Taslağın dört resmini ve dört öneriyi onayladınız. Yetki hazır pakette (1.5.2), weld log'dan açma ve telefon sayfası sırada. Kayıt: karar 0024.
     - Kalite mühendisi de izometri ve spool açabilir; Inspector açamaz. Yeni projelerde hazır gelir, eskisinde "Roller" ekranından verilir. Kaynakçı ve WPS weld log'dan açılmaz.
     - İzometri açılırken Revision ile birlikte taşeronlar da sorulur, boş geçilebilir.
     - Telefonda ilk bakışta numara, yer ve boru bilgileri durur; heat no, tarih, WPS ve kaynakçı "Öteki alanlar" altındadır.
     - Aynı numara başka yazılışla varsa (ISO-1013 ve ISO-01013) program uyarır ve var olanı önerir; ısrar eden yenisini açabilir.

### 26 Aralık 2026

130. **Satır silme.** Üç soruda da öneriyi seçtiniz. Kayıt: karar 0023, "NK-3".
     - Yanlış silinen kayıt sonradan da geri gelir: tabloda "Silinenler" penceresi olur, silme yetkisi olan görür.
     - Weld date yazılmış kaynak da silinebilir; program her silmede olduğu gibi önce sorar.
     - Silen sorulardaki "Kaydı sil" düğmesi kırmızı (26 Aralık 2026).
     - Satırlar şimdilik tek tek silinir. Birden çok satırı birlikte silmek, toplu düzenleme ya da Excel yüklemesiyle gelir.
131. **"Tabloyu düzenle": yeni sütunu dış firmalar görmez.** Taşeron, işveren ve muayene firması, siz eklerken açmadıkça görmez. Kayıt: karar 0031.
132. **Sütunu proje yöneticisi ve hesap sahibi ekler ve kaldırır.** Kayıt: karar 0031.
133. **Başlangıçta yedi sütun türü:** metin, sayı, tarih, evet/hayır, seçenek listesi, kişi, firma. Hesaplanan sütun ile dosya ve fotoğraf sütunu ileride bakmanız için bekleme listesindedir. Kayıt: karar 0031.
134. **Yönetici bütün ekip için ortak sütun düzeni kurar;** isteyen kendi ekranında değiştirir. Kayıt: karar 0031.
135. **İçinde kaynakçı yazılı yerin adı değişebilir;** program önce kaç kaynağı etkilediğini söyler. Kayıt: karar 0031.
136. **"Uygula"dan sonra Ctrl+Z uygulamayı geri alır:** değişen bütün kaynakların oranı eski haline döner. Kayıt: karar 0029.
137. **Yeni kaynak satırında Area ve Line izometriden dolar,** eğik yazıyla; yalnız bu ikisi. Kayıt: karar 0024 §5.1.
     - Her yeni satır izometrideki değerle başlar: önceki satırda Area'yı elle "A2" yapmış olsanız da izometride "A1" yazıyorsa yeni satıra A1 gelir. Üstüne yazabilirsiniz.
     - İzometriyi değiştirirseniz sizin yazmadığınız değer de değişir; yazdığınız kalır.
     - İzometride o alan boşsa bugünkü gibi önceki satırdan gelir (size sorulmadı, bugünkü davranış korundu).
     - Yalnız bundan sonra açacağınız projelerde çalışır (hazır boru paketi 1.6.0). TEST-001 dahil bugünkü projelerde hiçbir şey değişmez.
138. **Kalite mühendisi izometri ve spool silemez** (bugünkü gibi). Kayıt: karar 0023.
139. **Gizlenen sütunun değeri yeni satıra bugünkü gibi gelir,** ayrıca söylenmez. Kayıt: karar 0024.
140. **"Tabloyu düzenle" parça parça yayımlanır.** Önce sütun ekleme ve doldurma çıkar; içine yazılmış sütun, ikinci parça gelene kadar geri alınamaz ve kaldırılamaz. Ad değiştirme, kaldırma ve geri getirme ikinci parçadadır. Kayıt: karar 0031.
141. **"Yeni Isometric aç" penceresi Area ve Line'ı da sorar** (27 Aralık 2026). İkisi boş geçilebilir. Kayıt: karar 0024 §10.3.
     - Yazarsanız o izometriyi bekleyen bütün yeni kaynak satırlarına kendiliğinden gelir; telefonda da böyledir.
     - Area listeden seçilir, Line'ın numarası yazılır. Programda olmayan bir Line yazarsanız izometri açılmaz, hangi alanın yanlış olduğu söylenir; düzeltir ya da boş bırakırsınız.
     - Bu iki alanı görme ya da yazma yetkisi olmayan kişiye sorulmaz.
     - Yalnız bundan sonra açacağınız projelerde vardır (hazır boru paketi 1.6.0).
142. **"Tabloyu düzenle" listesinde ok her satırda durur** (27 Aralık 2026). Kaynakçı yerleri, NDT grubu ve başka tablodan gelen sütunların adı bu parçada değişmez; satıra basınca açılan sayfa bunu yazar. Kayıt: karar 0031.
143. **Kaldırılmış sütun geri gelince kendi firmanızın rolleri onu görür** (27 Aralık 2026), sütun yokken açtığınız yeni rol de. Kaldırılmadan önce gizlediğiniz rolde gizli kalır. Dış firmaların rolleri onu ancak eskiden de görüyorsa görür. Kayıt: karar 0031.
144. **NDT rules'taki "Note" ve Isometrics'teki "Area" şimdilik kaldırılamaz** (27 Aralık 2026). Program nedenini yazar. Kayıt: karar 0031.
145. **Herkes için gizlediğiniz sütunu isteyen kendi ekranında açabilir** (27 Aralık 2026). Kimsenin görmemesi gereken sütun için "Roller" ya da "Sütunu kaldır" kullanılır. Kayıt: karar 0031.
146. **Ortak düzeni değiştirince herkes ona geçer** (27 Aralık 2026). Kişilerin o tabloda kendi yaptığı sıra ve gizlemeler kalkar, program bunu onlara bir kez söyler; isteyen sonra kendi ekranını yine değiştirir. "Geri al" derseniz, bu arada ekranını yeniden değiştirmemiş kişilerin kendi düzeni de geri gelir. Kayıt: karar 0031.
147. **"Tablodan çıkar" yerine "herkes için gizle"** (27 Aralık 2026); on taslak resmi onayladınız. Kayıt: karar 0031.
     - Yeni kayıtta mutlaka gereken sütun (weld log'da Firma ve Weld type) herkes için gizlenemez, ama taşınabilir.
     - Gizlenen sütun yeni satırda kendiliğinden dolmayı sürdürür (139. karardaki gibi); kaydetmeden önceki sayfa bunu yazar.
148. **"Tabloyu düzenle"nin kalan sırası** (27 Aralık 2026): önce ortak sütun düzeni, sonra eklerken taşerona açma ile seçenek, kişi ve firma sütunları, sonra kayıt detayı. Seçenek listelerini düzenleme ve kaynakçı yerleri 2. aşamanın sonuna kaldı. Kayıt: karar 0031.
149. **Seçenek listesi sütunu eklerken kendi seçeneklerinizi de yazarsınız** (28 Aralık 2026; örneğin Shift: Day, Night). Kaydettikten sonra seçenek eklemek ve adını değiştirmek 2. aşamanın sonundadır. Kayıt: karar 0031.
150. **Firma sütununu taşerona yazmaya açarken program uyarır** (28 Aralık 2026): taşeron firma seçerken projedeki bütün firmaların adını görür. Karar sizindir. Kayıt: karar 0031.
151. **Birkaç sütunu birden eklemek Excel dosyası yükleme işine kaldı** (28 Aralık 2026). Panelde sütunlar tek tek eklenir, "Geri al" hep tek sütun içindir. Kayıt: karar 0031.
152. **Sütunu seçenek listesi, kişi ya da firma olarak ekleme ve taşerona açma ekranları** (28 Aralık 2026): yedi taslak resmi onayladınız. Kayıt: karar 0031.
153. **Çalışma biçimine dört kural** (27 Aralık 2026). Kayıt: `CLAUDE.md`, "Çalışma biçimi".
     - Uzun bir iş beklenirken durmadan "bitti mi" diye bakılmaz; iş bitince haber gelir.
     - Uzun çalışan yardımcı (ajan) belleği dolmaya yaklaşınca kısa bir not bırakır, kalanı yenisi alır.
     - Her özelliğin önce en basit çalışan hali çıkar, siz denersiniz, sonra derinleşir.
     - Geri dönüşü kolay küçük kararlar size sorulmaz, verilir ve bildirilir. Sahada nasıl çalışıldığı, yetki, veri kaybı ve geri dönüşü zor seçimler sorulmayı sürdürür.
154. **GitHub'daki testler hızlandırılır, hiçbiri silinmez** (27 Aralık 2026). Testler daha çok parçaya bölünüp yan yana koşar. Değişiklik ana koda alınmadan önce iki uzun rastgele test daha az denemeyle koşar; ana kodda eskisi kadar, her gece de çok daha uzun koşar. Kayıt: `README.md`.
155. **Kaydın kartı tablonun sağında, sekmeli açılır** (28 Aralık 2026): Genel, NDT, Bağlantılar, Geçmiş. Tablo kullanılır kalır, kart basılan satıra geçer; karttaki bağlı kayıt aynı yerde açılır. Kartın bağlantısını açana tablo o kartla gelir. Kayıt: karar 0032.
156. **Bütün kayıtların kartı olur** (28 Aralık 2026). Kartı hazır pakette yazılmamış kayıtta (Isometric, Spool, NDT report, Punch, Welder) program kendisi kurar; bugünkü projelerde de çalışır. Kayıt: karar 0032.
157. **Kart sabit değildir** (28 Aralık 2026). Tabloya eklenen, adı değişen ya da kaldırılan sütun karta kendiliğinden yansır. Sıra: okunan kart, kartta değer düzeltme, sonra yöneticinin kutu eklediği, alanları taşıdığı ve gizlediği "Kartı düzenle". Kayıt: karar 0032.
158. **Kartın içi** (28 Aralık 2026): Material ayrı sekme değil, Genel'dedir. Kaynakçılar weld log'daki gibi Root ve Cap altında Welder 1 ve Welder 2 olarak durur. Isometric, Line, Spool ve Test package Genel'dedir ve basılınca açılır. Kayıt: karar 0032.
159. **Kartın taslak resimlerini onayladınız** (28 Aralık 2026). Kayıt: karar 0032.
160. **Position kaynaktan bütünüyle kalkar** (28 Aralık 2026): kartta, formda ve kaynakçı kontrolünde olmaz, çünkü sahada ne bilinir ne izlenir. Kaynakçı testindeki Position durur. Yalnız bundan sonra açacağınız projelerde. Kayıt: karar 0032.
161. **NDT sekmesi üç kutudur** (28 Aralık 2026): kaynağın kendi NDT'si, penalty ve welder production, aynı hatta hangi kaynakta ne yapıldığı. İstenmeyen yöntem hiç görünmez, talepsiz girilen görünür. Bu kaynakta yapılmamış yöntemde hattın durumu yazar: oran dolduysa "Tamamlandı 4 / 4", dolmadıysa "Sürüyor 3 / 4". Penalty ve production, weld log'da da renkli etiketle ayrılır. Kayıt: karar 0032 §6.
162. **Bu üç kutu NDT girişiyle birlikte, dördüncü aşamada yapılır** (28 Aralık 2026). Talep, rapor ve sonuç bugün ekrandan girilemez; o zamana kadar kartta yalnız istenen yöntemler ve oranları görünür. 88. karar değişmedi. Kayıt: karar 0032 §6.
163. **Yalnız okunan tablodan açılan kartta da değer değiştirilir** (29 Aralık 2026). NDT log ve Penalty welds gibi tabloların hücrelerine yazılmaz; oradan açılan kaynağın kartında kişi, weld log'da zaten değiştirebildiği değerleri (örneğin Weld date) değiştirir. Kayıt: karar 0032.
164. **Kartta yazılan, eski değerin yerine geçer** (29 Aralık 2026). Değere basınca kutu, eski değer seçili açılır; yazmaya başlayınca eskisi silinir, tablodaki gibi. Yalnız bir harfini düzeltmek isteyen kutunun içine bir kez daha basar ya da ok tuşuna basar. Kayıt: karar 0032.
165. **Birden çok değer tutan alanda ötekiler kalır** (29 Aralık 2026): NDT request'in kaynakları, kaynakçının WPS'leri, Welding process gibi alanlarda kutu, eskiler seçilmeden, imleç sonda açılır; listeden basılan yanlarına eklenir. Tek değerli alanda 164. karar geçerlidir. Kayıt: karar 0032.
166. **"Kartı düzenle" ve resimleri onaylandı** (29 Aralık 2026). Kartın üstündeki düğmeye basılır, alanlar işaretlenir, "Taşı" ya da "Gizle" denir. Kaydetmeden önce özet çıkar, sonra geri alınabilir. Değişiklik projedeki herkesin kartını değiştirir. Düğmeyi yalnız rolleri düzenleyebilen kişi görür. Kayıt: karar 0032.
     - İsteğiniz üzerine: yeni sekme açılır, bir sekmenin içinde istediğiniz kadar başlık olur; her bilginin hangi sekmede, hangi başlığın altında duracağını siz seçersiniz.
     - Bugünkü başlıklar da (Yeri, Fabrication) düzenlenir: adı, sekmesi, sırası ve içindekiler. İçindekiler listeden işaretlenerek seçilir; işareti kalkan "Öteki bilgiler"e döner.
167. **Karttan gizlenen alan kartta hiç görünmez** (29 Aralık 2026). Kartta "gizlenenleri göster" düğmesi yoktur. Bilgi silinmez, tabloda durur; hiçbir tabloda sütunu olmayan alan gizlenirken program bunu ayrıca söyler. Kimin neyi görebildiği değişmez. Kayıt: karar 0032.
168. **Başlık kaldırılır, kapatılır ve katlanır** (29 Aralık 2026). Kayıt: karar 0032.
     - *Kaldırınca* başlık gider, içindeki bilgiler "Öteki bilgiler"e döner; hiçbiri kaybolmaz.
     - *Kapatınca* (yönetici, herkes için) başlık ve altındakiler kimsenin kartında görünmez; yeri ve içi durur, yeniden açılınca aynen gelir.
     - *Katlayınca* (kartı okuyan kişi, okla) yalnız adı kalır; yalnız kendi ekranında olur, başkasını etkilemez. Kaydedilmemiş bir değer varsa katlı başlıkta da görünür.
169. **Welders, Material ve NDT tabloları önce bütün olarak düzenlenir** (29 Aralık 2026): adı, sekmesi, sırası ve açık ya da kapalı oluşu. İçlerindeki sütunları gizlemek ve sıralamak sonraki ayrı bir parçadır. Kayıt: karar 0032.
170. **Karttan gizlenen bilginin eski değişiklikleri Geçmiş sekmesinde görünür** (29 Aralık 2026): Geçmiş, kimin neyi değiştirdiğinin kaydıdır ve eksiksiz durur. Kayıt: karar 0032.
171. **Sekme de tutamacından sürüklenerek taşınır; Genel hep ilktir** (30 Aralık 2026): sekme bütün başlıklarıyla gider. Sekmenin sayfasındaki "Sekmenin sırası" listesi de durur, ikisi aynı sonucu verir. Kayıt: karar 0032.
172. **Başlığın adı değişince sekmenin adı değişmez** (30 Aralık 2026): tek başlıklı sekmede (NDT) yalnız değiştirilen ad değişir; sekmenin adı kendi "Düzenle"sinden değiştirilir. Kayıt: karar 0032.
173. **Deneme projesinin ekranı onaylandı** (30 Aralık 2026): "Projelerim"de "Deneme projesi aç", projenin içinde sarı şerit ve "Baştan başlat". Proje sayısına eklenmez, başkası davet edilemez. Kayıt: karar 0026 §5.
174. **Deneme projesi yaklaşık 3.000 kaynakla açılır** (30 Aralık 2026); 300 kaynak önerilmişti. Kayıt: karar 0026 §5.
175. **"Baştan başlat"a firma hesabının her sahibi basabilir** (30 Aralık 2026), önce onay sorulur. Kayıt: karar 0026 §5.
176. **Silinen deneme projesi bir ay beklemez** (30 Aralık 2026): yaklaşık 10 dakika içinde kalıcı silinir, geri açılmaz. Öteki projelerde 30 gün sürer. Kayıt: karar 0026 §5.
177. **"Seçenekleri düzenle" ekranı onaylandı** (30 Aralık 2026): "Tabloyu düzenle"de sütunun sayfasından açılır. Seçeneğin adı değişir, yeni seçenek eklenir, seçenek kapatılır ve yeniden açılır. Kapatılan silinmez: eski kayıtta okunur, yeni kayıtta seçilemez. Liste birkaç tabloda kullanılıyorsa hepsinde birlikte değişir. Kayıt: karar 0031.
178. **Yeni seçenek listenin sonuna eklenir** (30 Aralık 2026); seçenekler sürüklenip sıralanmaz. Kayıt: karar 0031.
179. **Kapalı seçenek bağlı kayıttan da taşınmaz** (30 Aralık 2026): kapatılmış bölgedeki izometriye yeni kaynak eklenince Area boş gelir, kişi seçer. Kayıt: karar 0031, "6b-4'ün tarifi".
180. **NDT rules'ta yazılı seçenek kapatılamaz** (30 Aralık 2026): kuralın aradığı piping class, fluid code ya da weld type önce kural satırından kaldırılır, sonra kapatılır. Yoksa yeni kaynağın NDT oranı uyarısız düşerdi. Kayıt: karar 0031, "6b-4'ün tarifi".
181. **"Welder yerleri" ve Side 1 / Side 2'ye sütun ekleme ekranı onaylandı** (31 Aralık 2026): yerin üst başlığı ve adı değişir, yeni yer (Fill gibi) eklenir ve tablodaki yeri seçilir, kaydetmeden önce özet çıkar. İçine kaynakçı yazılmış yer kaldırılamaz. Kayıt: karar 0031, "6b-5'in tarifi".
182. **Yeni yere yazılan kaynakçı, Root ve Cap'teki gibi sayılır** (31 Aralık 2026): sertifika uyarısı, kaynak sayısı, ret oranı, ilk üretim kaynakları ve ceza kaynağı onun için de işler. Kayıt: karar 0031.
183. **Side 1 / Side 2'ye eklenen sütun dolduktan sonra yalnız gizlenir** (31 Aralık 2026): boşken eklemesi geri alınır; kaldırıp geri getirmek bekleme listesindedir. Kayıt: karar 0031.
184. **Telefonda yeni kayıt sayfası, tablo değişirse açık kalır** (31 Aralık 2026): satır doldurulurken yönetici tabloyu değiştirirse yazılanlar durur, satır yalnız kişi "Kaydet"e basınca gider. Kayıt: karar 0024, §10.14.
185. **Yapay zekâ öne alınmaz** (31 Aralık 2026): 5. aşamada gelir, aşamaların sırası değişmez. Sıradaki iş firma şablonudur (İş 7b). Kayıt: `docs/05`, İş 7b.
186. **Firma kalıbının adı "şablon" oldu, dört ekranı onaylandı** (31 Aralık 2026): düğmede "Şablon olarak kaydet", firma hesabında "Proje şablonları", yeni proje formunda "Firma şablonu" yazar. Ekranların kalanı taslaktaki gibidir. Kayıt: karar 0033.
187. **Roller şablona projede değiştirdiğiniz halleriyle girer** (31 Aralık 2026): adları ve yetkileri yeni projeye taşınır. Kişiler hiçbir durumda taşınmaz. Kayıt: karar 0033 §2.
188. **Şablonu hesap sahibi ve proje yöneticisi kaydeder** (31 Aralık 2026). Şablonla proje açmak, şablonun adını değiştirmek ve kaldırmak yalnız hesap sahibinindir. Kayıt: karar 0033 §1.
189. **Hesap sahibi olmayan yönetici yalnız yönettiği projeden kaydedilen şablonları görür** (31 Aralık 2026): başka projelerinkini görmez, çünkü yönetici başka firmanın çalışanı olabilir. Liste "Proje ayarları"ndadır ve yalnız okunur. 56. kararı daraltır. Kayıt: karar 0033 §1.
190. **Excel yüklemenin altı ekranı onaylandı, eşleme bir kez yapılır** (31 Aralık 2026): hangi sütunun nereye yazılacağı ve "Acc." gibi yazımların karşılığı projede saklanır. Aynı dosyanın yenisi yüklenince doğrudan karşılaştırma açılır; yalnız yeni ya da değişen sütun ve yazım sorulur. İsterseniz eşlemeyi açıp düzeltirsiniz. Kayıt: karar 0034 §6.
191. **Eşlemeyi 5. aşamada yapay zekâ önerir, siz kontrol edip onaylarsınız** (31 Aralık 2026). Bugün yapılmaz; eşleme, önerinin sonradan yazılabileceği biçimde saklanır. Kayıt: karar 0034 §6.
192. **Dosyada NDT sonuçları varsa alınır** (31 Aralık 2026). Projenin ortasında başlayan kişi tek yüklemeyle kurulur. 1. kararın yerini aldı. Kayıt: karar 0034 §5.
193. **NDT raporu sonradan yüklenirse weld log'daki sonuçla karşılaştırılır** (31 Aralık 2026): fark varsa listelenir, program kendisi düzeltmez. Raporlarla birlikte 4. aşamada gelir. Kayıt: karar 0034 §5.
194. **Raporu ya da tarihi yazmayan sonuç da alınır** (31 Aralık 2026) ve "Raporu eksik" listesinde durur. Kayıt: karar 0034 §5.
195. **Eski retlerin karşılanmamış olanları listelenir** (31 Aralık 2026); hangisi için ek çekim (penalty) isteneceğini siz seçersiniz, program kendiliğinden istemez. Yüklemeyle birlikte bütün eski retlerin listesi gelir. Karşılanıp karşılanmadığı ve ek çekim seçimi 4. aşamadadır, çünkü ek çekimi atayan bölüm o zaman yazılır. Kayıt: karar 0034 §5.
196. **Taşeronun dosyası yalnız kendi kaynaklarını günceller, yeni kaynak açmaz** (31 Aralık 2026). NDT'de yalnız boş sonuçları doldurabilir ve değer ana firmanın yetkilisi onaylayınca yazılır. Onaylayanlar hazırda proje yöneticisi, kalite mühendisi ve kaynak mühendisidir. Kayıt: karar 0034 §7.
197. **Bir hücrede birden çok kaynakçı varsa program ayırır** (31 Aralık 2026) ("K-014 / K-027"); dosya başına bir kez onayınızı ister. Kayıt: karar 0034 §4.
198. **Isometric ve spool numarası olmayan dosyada hat numarası isometric yerine yazılır** (31 Aralık 2026). Kayıt: karar 0034 §4.
199. **Bize ait küçük kararlar** (31 Aralık 2026; kolay geri alınır): Excel dosyanız sunucuda saklanmaz, yalnız adı ve sayıları yazılır. Dosya tarayıcınızda okunur. 100.000 satır sınırı **dosya başınadır**, projeye birden çok dosya yüklenebilir; nedeni tarayıcının belleğidir, ölçüm rahat çıkarsa yükselir. Kayıt: karar 0034 §1, §8.
200. **Dosyadaki bütün bilgiler yazılır; programda tanımlı olmayan WPS, PQR, welder kırmızı görünür** (31 Aralık 2026): kaynak yazılır, dosyadaki numara hücrede kırmızı yazı olarak durur, tanımsızlar ayrıca listelenir. Kırmızı hücre hiçbir orana ve sayıma girmez. İki istisna: isometric, spool ve weld no kaynağın numarasıdır, firma da kaydı kimin göreceğini belirler; bunlar açılmazsa ya da okunamazsa satır yazılmaz ve kaç satır olduğu söylenir. Kayıt: karar 0034 §4, §4a.
201. **Yanlış sütuna yazılmış değerleri program yerine koymayı önerir, siz onaylarsınız** (31 Aralık 2026): welder no tarih sütununa kaymışsa aynı hatayı taşıyan satırlar tek öneride, örneğiyle gösterilir. Onaysız hiçbir değer yer değiştirmez, dolu hücre ezilmez; tarih iki sütuna da uyuyorsa program tahmin etmez, sorar. 5. aşamada önerileri yapay zekâ da hazırlayabilecek. Kayıt: karar 0034 §4b.
202. **Yerine konamayan değer hücresinde kırmızı durur** (31 Aralık 2026): kaynak tarihinde "K-014" gibi. Listelenir, orana, sayıma ve kurallara girmez; hücreyi düzeltince kırmızı yazı gider. Kayıt: karar 0034 §4a.
203. **Biçimi doğru ama mantığı şüpheli değer yazılır, sarı işaretlenir** (31 Aralık 2026) ve "Kontrol edin" listesine girer: VT tarihi kaynak tarihinden önce, tarih gelecekte, çap 600 inch gibi. Kayıt: karar 0034 §4c.
204. **Daha önce sildiğiniz kaynak dosyada hâlâ varsa ayrı grupta, işaretsiz gelir** (31 Aralık 2026); işaretlemezseniz yeniden açılmaz. Kayıt: karar 0034 §3.
205. **Taşeron dosyasıyla boş VT sonucunu doğrudan yazar, dolu olanı değiştirmesi onayınızı bekler** (31 Aralık 2026). NDT'de 196. karar geçerlidir. Kayıt: karar 0034 §7.
206. **Bize ait küçük kararlar** (31 Aralık 2026; kolay geri alınır): (a) Dosyada deneme numarası (T001) yazan kaynak da yazılır, numara kırmızı kalır; karar 0025'teki "satır yazılmaz" kuralı böyle değişti. (b) WPS'i sonradan listeye girince kırmızı hücreler kendiliğinden bağlanmaz: dosyayı yeniden yüklersiniz ya da listeden "Bağla" dersiniz. (c) Weld type gibi zorunlu bir hücre dosyada boşsa bir kez sorulur; cevap vermezseniz o satırlar yazılmaz. (d) Yüklemeyi geri alırken, sonradan sizin değiştirdiğiniz kayıtlar da yerinde kalır; kaç tane olduğu önceden söylenir. Kayıt: karar 0034 §2, §3, §4, §4a.
207. **Dosyada aynı sütun adı birkaç kez geçiyorsa program yalnız ayırt edemeyince sorar** (31 Aralık 2026): RT'nin de UT'nin de altında "Report No, Date, Result" olması gibi. Grup başlığından ya da yakındaki tek geçen başlıktan tanıyorsa sormaz; yerleri değişmişse ya da başlık ayırmaya yetmiyorsa bu sütunların hepsini tek ekranda onaylatır. Kayıt: karar 0034 §6.
208. **Önce isometric'siz, sonra isometric'li yüklenen kaynak ikinci kez eklenmez** (31 Aralık 2026): aynı hatta aynı weld no bulunur, "zaten var, isometric'i eklensin mi" diye topluca sorulur; ikili kalanlar tek tek sorulur. Kayıt: karar 0034 §4.
209. **Taşeronun dolu VT sonucunu değiştirmesi tabloda da onayınızı bekler** (31 Aralık 2026): boş olanı doğrudan yazar. 205. kararı tabloya genişletir. Onay ekranı gelene kadar dolu sonuç taşerona kapalıdır; onaysız değişiklik mümkün olmaz. Kayıt: karar 0034 §7.
210. **Kötü tutulmuş dosyanın üç ekranı onaylandı** (31 Aralık 2026): düzeltme önerileri, kırmızı ve sarı hücreler, "Yüklemeden kalanlar". Yalnız kırmızı hücreler oranlara ve sayımlara girmez, sarılar girer; şerit tablonun hemen üstünde durur. Kayıt: karar 0034 §9.
211. **Dolu VT sonucunu dört rol değiştirir** (31 Aralık 2026): proje yöneticisi, kalite mühendisi, inspector ve kaynak mühendisi. Taşeronun değişiklik isteğini de bunlar onaylar. İmalat ve saha mühendisi boş VT'yi yazmayı sürdürür, dolu olanı kendisi değiştiremez. Yalnız yeni kurulan projelerde geçerlidir. Kayıt: karar 0034 §7.
212. **Aynı hattın iki ayrı isometric'inde aynı weld no varsa bunlar ayrı kaynaktır, sorulmaz** (31 Aralık 2026): programda ISO-001 / W01 varken dosyada ISO-002 / W01 gelirse yeni kaynak olarak eklenir. Soru yalnız iki taraftan birinin isometric'i yoksa ya da yerine hat numarası yazılmışsa sorulur (208). Kayıt: karar 0034 §4.
213. **Dosyadaki bir numara programda birden çok kayda uyuyorsa hangisi olduğu firma başına sorulur** (31 Aralık 2026): iki firmanın da WPS-01'i varsa her firmanın satırları için ayrı cevap verilir, cevap yazana kadar değiştirilebilir. Kayıt: karar 0034 §3.
214. **Karşılaştırmada işareti kaldırılan satırın isometric, spool ve welder'ı da açılmaz** (1 Ocak 2027): yalnız yazılacak satırların gerektirdiği kayıtlar açılır. Kayıt: karar 0034 §4.
215. **"WELDER 1" gibi tabloda iki yere uyan başlık bir kez sorulur, sonra hatırlanır** (1 Ocak 2027). Kayıt: karar 0034 §6.
216. **"Yüklemeden kalanlar" şeridini yalnız düzeltebilen görür** (1 Ocak 2027): yalnız okuyan işveren görmez. Kayıt: karar 0034 §4a.
217. **"Doğru, işareti kaldır"a o değeri değiştirebilen herkes basar** (1 Ocak 2027). Yükleme geri alınırsa uyarısı onaylanmış kayıt da gider: onay veri girmek sayılmaz. Kayıt: karar 0034 §4c.
218. **Başlığında yöntem adı yazmayan, yinelenen sütunlar her yüklemede sorulur** (1 Ocak 2027): "Report No, Date, Result" iki kez geçiyor ve hangisinin RT olduğu yazmıyorsa; geçen seferki cevap yanında yazar. 207. kararı daraltır. Kayıt: karar 0034 §6.
219. **Kapanmış firma, onu gösteren kayıt geri gelince kendiliğinden açılır** (1 Ocak 2027): çöpten geri getirme ve Ctrl+Z dahil. Kayıt: karar 0034 §4.
220. **Firma açıp hiçbir satır yazmadan yarım kalan yükleme "Son işlemler"de görünür** (1 Ocak 2027) ve oradan geri alınır. Kayıt: karar 0034 §2.
221. **"RT bekleyenler" hazır süzgeci kalır** (1 Ocak 2027): sonucu yüklenmemiş kaynak, filmi çekilmiş olsa da listededir. Kayıt: karar 0034 §5.
222. **Weld log'a VT date sütunu eklendi** (1 Ocak 2027); yeni kurulan projelerde gelir. Kayıt: karar 0034 §4c.
223. **Kartta ve telefonda kırmızı yazı için "Boşalt" düğmesi yapılmaz** (1 Ocak 2027): doğru değer yazılınca kırmızı gider, tabloda Delete ile boşalır. Kayıt: karar 0034 §4a.
224. **Bütünüyle geri alınmış yükleme "sonradan değişti" sayılmaz** (1 Ocak 2027): iki yükleme sırayla geri alınınca tablo ilk haline döner. Elle yapılmış değişiklik kaydı yerinde tutmayı sürdürür. Kayıt: karar 0034 §2.
225. **Başka firmanın WPS'ine toplu bağlama uyarıyla olur** (1 Ocak 2027): kaynaklar ABC firmasının, programdaki tek WPS-09 XYZ firmasınınsa program bunu açıkça söyler ve kaydı seçili getirmez; seçip onaylarsanız bağlanır. Kayıt: karar 0034 §4a.
226. **Bütünüyle geri alınmış toplu bağlama "sonradan değişti" sayılmaz** (1 Ocak 2027): bağlamayı, sonra Excel yüklemesini geri alınca o kaynaklar da gider. Bağlama duruyorsa (geri alınıp yeniden yapıldıysa da) ya da kayıtta elle bir değişiklik varsa kaynak yerinde kalır. Kayıt: karar 0034 §2 ve §4a.
227. **Numarası başka firmada kayıtlı olan satır ayrı grupta, işaretsiz gelir** (1 Ocak 2027): programda K-014 ABC firmasının welder'ıyken listede XYZ firmasında yazıyorsa "Başka firmada kayıtlı" diye gösterilir; işaretlemezseniz hiçbir bilgisi değişmez. Weld log'da firması değişen kaynak da böyledir. Yapımı 8-7b'dedir. Kayıt: karar 0034 §3.
228. **Welder listesindeki sertifika no ve bitiş tarihi tek yüklemede welder ile birlikte yazılır** (1 Ocak 2027). Yapıldı (8-7f). Kayıt: karar 0034 §6.
229. **Punch listesi, kapatma onayıyla birlikte sonraki aşamada yüklenir** (1 Ocak 2027): numarasız punch'lar ikinci yüklemede yeniden açılırdı. Numarasını programın verdiği listelerden şimdi yalnız NDT kuralları, numarası yazılıysa yüklenir (8-7e). Kayıt: karar 0034 §1.
230. **Numarasını programın verdiği listede aynı numaralı farklı satır işaretsiz gelir** (1 Ocak 2027): programda elle açtığınız NDT-001 varken yüklediğiniz listedeki NDT-001 başka bir kural olabilir. İşaretlemezseniz hiçbir oranı değişmez; isterseniz hepsini tek basışla işaretlersiniz. Kayıt: karar 0034 §3.
231. **Sertifikanın kaynak yöntemi ve tarihi listede yoksa boş kalır** (1 Ocak 2027): welder listesiyle gelen sertifika yine yazılır, iki alan "eksik bilgi" diye görünür ve sonra tamamlanır. İki alan `welding` 1.6.0 ile zorunlu olmaktan çıktı, "Eksik bilgi" süzgeci geldi (8-7f1); sertifika welder listesiyle Excel'den gelir (8-7f2). Kayıt: karar 0034 §3 ve §6.
232. **Taşeronun NDT sonucu ve dolu VT değişikliği ana firmanın onayına düşer; ekran taslağı onaylandı** (1 Ocak 2027): öteki bilgiler hemen yazılır. Onaylayan, Weld log'un üstündeki şeritten listeyi açar; liste taşerona göre gruplanır, hiçbir satır işaretli gelmez, onay sonradan geri alınabilir. Onaylanana kadar tabloda eski değer durur. Ekranı yapıldı (8-9c); öneri dosyadan (8-9d), tablodan ve karttan (8-9e) gönderilir. Kayıt: karar 0034 §7.
233. **Reddederken isteğe bağlı kısa not yazılır** (1 Ocak 2027): toplu rette bir kez yazılır, hepsine geçer; taşeron nedeni görür. Ekranı yapıldı (8-9c); öneri dosyadan (8-9d), tablodan ve karttan (8-9e) gönderilir.
234. **Bekleyen öneriyi, gönderenin firmasındaki herkes görür; yalnız gönderen geri çeker** (1 Ocak 2027). Başka taşeron görmez. Ekranı yapıldı (8-9c); öneri dosyadan (8-9d), tablodan ve karttan (8-9e) gönderilir.
235. **Bir kaynağın gelen değerleri ayrı ayrı onaylanabilir** (1 Ocak 2027): kaynağın kutusu hepsini seçer, istenmeyen çıkarılır. Ekranı yapıldı (8-9c); öneri dosyadan (8-9d), tablodan ve karttan (8-9e) gönderilir.
236. **Numarası ve firması aynı olan welder'da ad farkı kabul edilmese de sertifika yazılır** (1 Ocak 2027): ad olduğu gibi kalır. Firması farklıysa sertifika bekler. Yapıldı (8-7f2).
237. **Taşeronun gönderdiği VT sonucu, tarihi ve rapor numarası birlikte onaya gider** (1 Ocak 2027): biri onaya düşüyorsa boş olanı da hemen yazılmaz, yeni rapor numarası eski sonucun yanında durmaz. Hangi alanların bir bütün olduğu tanımda yazılıdır (`decided_together`, 8-9b0); davranış henüz yapılmadı (8-9b). Kayıt: karar 0034 §7.
238. **Öneriden sonra kaynağın VT bilgisi değiştiyse onay ekranı uyarır, yine de onaylanabilir** (1 Ocak 2027). Önerilen değerin kendisi değiştiyse onaylanamaz. Ekranı yapıldı (8-9c); öneri dosyadan (8-9d), tablodan ve karttan (8-9e) gönderilir.
239. **Düzeltilmiş dosya, bekleyen eski öneriyi kapatır** (2 Ocak 2027): taşeron programdaki değerin aynısını yeniden gönderirse orada bekleyen kendi önerisi kapanır; yazmadan önce "geri çekilecek önerileriniz" listesinde görür, işaretini kaldırabilir. Eski bir liste yeniden yüklenince de böyledir. (8-9)
240. **Sonuç onay beklerken yalnız tarihi getiren ikinci dosya onu tamamlar** (2 Ocak 2027): tarih bekleyen sonuçla birlikte onaya gider, sonuç kapanmaz. Dosyada olmayan sütun "değişmesin" demektir. (8-9)
241. **Onay listesinde "Hepsini seç" yalnız ekrana gelen değerleri seçer** (2 Ocak 2027): görülmeyen değer onaylanmaz. (8-9)
242. **"Değiştir" penceresinde dolu VT'yi değiştirmek de onaya gider** (2 Ocak 2027): tablo ile aynı davranır. Yapıldı (8-9f); weld'in satır menüsünde bugün "Değiştir" yoktur, ekleme formu olan türde görülür.
243. **Weld log'da "Değiştir" olsun** (2 Ocak 2027): satırın menüsünde ve kartında; pencere kişinin yazabildiği alanları kartın bölümleriyle gösterir, dolu VT onaya gider. Yeni weld yine satırdan açılır. Yapıldı (8-9g).
244. **Onay bekleyen sonuçlar Özet sayfasında değil, Site inspections'ta görünür** (2 Ocak 2027). Proje sahibinin sözü: "Site inspection kısmına eklenecek orası şuanda çok işlevsiz şuanki tasarımı yanlış. Orada fit-up talebi onayı VT talebi onayı vs yönetilecek ama şuanda sadece kaynakları gösteriyor." Özet kutusu yapılmaz. Sayfa, fit-up ve VT taleplerinin onaylandığı yer olarak yeniden tasarlanır; taşeronun onay bekleyen sonuçları da (232. karar) oraya girer. O güne kadar Weld log'un üstündeki şerit durur. Muayene adımlarıyla birlikte 4. aşamada yapılır (47. karar); taslağı önce proje sahibine gösterilir.
245. **"Değiştir" penceresinde boş NDT yöntemleri katlı kalır** (2 Ocak 2027): yalnız başlığı görünür, basınca alanları açılır. Bugünkü hal budur.
246. **Sıradaki parça Excel'e aktarmadır (6-6)** (2 Ocak 2027); dosyadaki yeni sütunu tabloya eklemek (8b) ondan sonra gelir.
247. **Excel'e aktarma ekranının taslağı onaylandı** (2 Ocak 2027): tablonun üstündeki "Excel'e aktar" süzülmüş kayıtları indirir; dosya düzeltilip "Excel yükle" ile geri verilir, program yalnız değiştirilen hücreleri yazar. Kayıt: karar 0035 §7.
248. **Dosyaya girecek sütunlar her seferinde seçilir** (2 Ocak 2027): "Ekranda gördüğüm sütunlar" hazır seçilidir, öteki seçenek "Tablonun bütün sütunları"dır. Kayıt: karar 0035 §3.
249. **Aktarılan dosyada silinen değer sorulur ve işaretsiz gelir** (2 Ocak 2027): işaretlenmezse programda kalır. Kayıt: karar 0035 §6.
250. **Excel'de kopyalanıp numarası değiştirilen satır topluca sorulur** (2 Ocak 2027): "yeni kayıt olarak açılsın mı"; sorulmadan açılmaz. Kayıt: karar 0035 §5.
251. **Yeniden seçilen izometriyle geri gelen spool görülmeden kaydolmaz** (2 Ocak 2027): yeni satırda olmayan bir izometri yazılıp pencerede "Var olanı kullan" ile önceki izometri seçilirse spool geri gelir, satır ise kişi o satıra girip Enter'a basana kadar bekler. Kayıt: karar 0024, "Geri gelen değer".
252. **Aynı aktarılan dosya ikinci kez yüklenince fark gösterilir** (2 Ocak 2027): bu dosyayla değişen hücrede dosya yeniden eski değeri taşıyorsa "programda 7, dosyada 4" diye işaretsiz gelir; işaretlenirse yazılır. Aynı dosyayla günlerce çalışılabilir. Kayıt: karar 0035 §5.
253. **Dosyada olup programda olmayan sütunlar işaretsiz listelenir** (2 Ocak 2027): yalnız işaretlenen sütun tabloya eklenir, verisi aynı yüklemede yazılır. Kayıt: karar 0036 §2.
254. **Excel'den eklenen sütunu taşeronun görüp görmeyeceği yüklerken sorulur** (2 Ocak 2027): eklenenlerin hepsi için tek kutu, "Taşeron da görsün"; işaretlenmezse 131. karar geçerlidir, sütun dış firmalara kapalı kalır. Kayıt: karar 0036 §2. 257 ile değişti.
255. **Program yeni sütunun türünü tahmin ederken seçenek listesini de önerir** (2 Ocak 2027): metin, sayı, tarih, evet/hayır ve az sayıda sözün döndüğü sütunda liste; kişi değiştirebilir. Kayıt: karar 0036 §3.
256. **Yükleme geri alınınca boş kalan yeni sütun sorulur** (2 Ocak 2027): "2 sütun boş kaldı, tablodan kaldırılsın mı?" Başkası bir şey yazmışsa sorulmaz, sütun kalır. Kayıt: karar 0036 §6.
257. **Excel'den eklenen sütunu hangi dış firma gruplarının göreceği seçilir** (2 Ocak 2027): taşeronlar, işveren ve muayene firmaları ayrı ayrı işaretlenir; hiçbiri işaretli gelmez. Firma firma seçim yapılmaz.
258. **Request ve rapor numaralarının biçimini kullanıcı belirler, program sırayla artırır** (2 Ocak 2027; 4. aşama, muayene ve raporlar). Numaralar sabit değildir; 117. kararın yerine geçer, yapılana kadar bugünkü biçim sürer.
     - Yalnız ön ek girilirse (RET-NDT) program -0001'den başlayarak devam eder.
     - Numara da yazılırsa (sonu 0001'e kadar) program sonuna bir şey eklemez, oradan devam eder.
     - Her firmanın ayrı isimlendirme tarzı olabilir.
     - Request ve rapor isimleri ayrı ayrı belirlenebilir; örneğin boru için ayrı, çelik için ayrı. Boru ve çelik yalnız örnektir, kural geneldir.
259. **Her ismin numara sırası kendi içinde ilerler** (2 Ocak 2027; 4. aşama): RET-NDT-0007 ile RET-VT-0003 birbirini etkilemez. 258. kararı tamamlar.

## Sizin yapmanız gerekenler (karar değil, iş)

- **GitHub hesabında iki adımlı doğrulama.** Kod 21 Aralık 2026'dan beri GitHub'da bir depoda da duruyor; her değişiklikte testler orada kendiliğinden çalışıyor. Deponun kilidi GitHub hesabınızdır: hesapta iki adımlı doğrulamayı açmanız gerekiyor (GitHub'da Settings, sonra "Password and authentication"). Bunu sizin yerinize kimse yapamaz.
- **Destek e-posta adresini açmak** (68. karar). Şirketin alan adıyla, örneğin `destek@...`; birden çok kişi okuyabilmeli. Açınca bize yazın, ekrana koyalım. En geç ilk gerçek kullanıcıdan önce gerekir; bugün acelesi yok.
- **Depo herkese açık.** 23 Aralık 2026'da siz açtınız. Gerçek firma, kişi, hat ya da çizim adı ve parola hiçbir dosyaya yazılmaz.
