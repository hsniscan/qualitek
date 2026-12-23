# Açık kararlar

Proje sahibinden beklenen kararlar burada durur. Her biri sade dille yazılır: soru, seçenekler, öneri ve beklemenin bedeli. Karar verilince buradan çıkarılır ve ilgili karar kaydına işlenir.

Şu an dokuz açık karar var: altısı roller ve yetkilerle, biri iletişim adresiyle, ikisi kayıt tablolarıyla ilgili. Şimdilik ertelenen konular "Ertelenenler" başlığında; verilen kararlar onun altında, "Verilen kararlar" başlığında.

## Roller ve yetkiler

Tasarım: `docs/kararlar/0014-yetki-katmani.md`. Büyük soruların hepsini cevapladınız (38 ile 46); aşağıdakiler o cevaplardan doğdu.

**Beklemenin bedeli hepsinde aynı:** programın yazımı durmaz, ama hazır paketlerin yeni sürümü altı cevap birlikte gelince çıkar. Cevap gelene kadar tasarım en kapalı yolu izler; her soruda bu yol A'dır.

1. **Bir NDT raporunda birden çok taşeronun kaynağı varsa, rapor dosyasını taşeronlar açabilsin mi?** Dosya bölünemez: açılırsa hepsinin sonucu görünür.
   - A: Kapalı kalsın. Taşeron kendi kaynaklarının sonucunu programda yine görür; rapor tamamen kendisininse dosyayı açar.
   - B: Açılsın.
   - Önerim: A.

2. **İki firmanın WPS'i aynı numarayı taşıyabilir mi?** Örneğin iki taşeronun da kendi "WPS-001"i olabilir mi? PQR için de aynı kural geçerli olur.
   - A: Hayır, her numara projede bir kez kullanılır.
   - B: Evet, program numarayı firmayla birlikte ayırt eder.
   - Önerim: Sahada karşılaşıyorsanız B, yoksa A. Sonradan değiştirmek zahmetlidir.

3. **Taşeronun kendi WPS ve PQR'ını programa kim girsin?**
   - A: Ana yüklenicinin kaynak mühendisi.
   - B: Taşeronun kendisi.
   - Önerim: A.

4. **Sahada montaj yapan taşeron, atölyede başka bir taşeronun hazırladığı spool'u görsün mü?** Kaynakları ve muayene sonuçları her durumda kapalı kalır.
   - A: Hayır. Hazır olanı ana yüklenici söyler.
   - B: Evet, yalnız kendisine verilen izometrilerin spool'larını: numarasını ve ne kadarının bittiğini.
   - Önerim: B. Montaj ekibi hangi spool'un hazır olduğunu bilmeden işe başlayamaz.

5. **Muayene firması, kendisine atanan kaynağın izometrisini ve NDT rapor dosyasını açsın mı?** Bir raporda çoğu zaman ona atanmamış kaynaklar da bulunur.
   - A: İzometri kapalı. Rapor dosyası yalnız içindeki bütün kaynaklar ona atanmışsa açılır; bu nadiren olur. Atanan kaynağın sonucunu programda yine görür.
   - B: İkisi de açılsın. Rapor dosyasında atanmamış kaynakların sonucu da görünür.
   - Önerim: B. Muayeneci sahada çizimle çalışır ve raporu görmeden onay vermek istemez.

6. **Bir test paketinde başka taşeronların da kaynağı varsa, paketin sahibi olan taşeron paketin bütün dosyasını ve öteki firmaların açık punch'larını görsün mü?** Paket dosyasının içinde kaynak listesi, izometriler ve NDT raporları vardır.
   - A: Hayır. Dosya kapalıdır; kaç açık punch olduğunu görür, hangileri olduğunu görmez.
   - B: Evet, paketin tamamını görür.
   - Önerim: 1. soruya ne dediyseniz o. Farklı cevap verilirse biri ötekinin kapattığını açar.

Bilgi olsun diye, karar istemeyen dört şey:

- Taşeronun başka firmanın kaydını görmediğini kendiniz ancak kayıt tabloları gelince deneyebilirsiniz; bu işin sonunda göreceğiniz şey "Roller" ekranıdır.
- Hazır on bir rolün dokuzu şimdilik kaldırılamaz, çünkü muayene adımlarında görevliler ya da projeyi yöneten tek roldür. Adları ve yetkileri değiştirilebilir; kullanmadığınız rolü kimseye vermemeniz yeter.
- Bir projede roller ilk kez değiştirildikten sonra o projenin paket kurulumu geri alınamaz; ekran bunu önceden söyler.
- Bu işten sonra hazır paketlerin yeni sürümü çıkar. Bugünkü deneme projeleriniz eski kurallarla kalır; yenilerini denemek için yeni bir proje açmanız gerekir.

## İletişim adresi

7. **İkinci firma hesabı ve destek için ekranda hangi e-posta adresi yazsın?** Bir kişi en çok bir firma hesabı açabilir; ikincisi gerekenlere program "biz açarız; bize yazın" der, ama bugün yazılacak adresi göstermez.
   - A: Şirketin alan adıyla ayrı bir destek adresi (örneğin `destek@...`). Birden çok kişi okuyabilir, kişi değişse de adres kalır; önce açılması gerekir.
   - B: Şimdilik sizin adresiniz. Hemen hazırdır, ama ekranda herkese görünür ve sonra değişmesi gerekir.
   - Önerim: A.
   - Beklemenin bedeli: bugün yok, programın yazımı durmaz. En geç ilk gerçek kullanıcıdan önce gerekir.

## Kayıt tabloları

Tasarım: `docs/kararlar/0019-kayit-cekirdegi.md`. Programın yazımı cevabı beklemez; cevap gelene kadar geçerli olan yol yazılı.

8. **İzometri, çizim dosyası yüklenmeden programa girilebilsin mi?** Hazır pakette izometrinin çizimi zorunlu görünüyor. Kaynaklar da izometriye bağlı olduğu için, çizim beklenirse kaynak listesi de yüklenemez.
   - A: Evet. İzometri numarası ve revizyonuyla açılır; çizimi eksik olanlar listelenir ve sonra yüklenir.
   - B: Hayır. Çizimi olmayan izometri açılamaz. Excel'den izometri ve kaynak yüklemek için önce bütün çizimlerin yüklenmesi gerekir.
   - Önerim: A.
   - Cevaba kadar: A. Dosya yükleme henüz programda yok; B ancak o gelince uygulanabilir.
   - Beklemenin bedeli: bugün yok. En geç dosya yükleme yapılırken gerekir.

9. **Flanşlı ve dişli bağlantılar fit-up ve gözle muayeneden geçer mi, yoksa ayrı bir tork kaydı mı ister?** Bu bağlantılar weld log'da kaynaklarla aynı tabloda duracak (58. karar). Program bugün her satıra fit-up ve kaynak muayenesi adımı veriyor; flanşa da verirse o satır "muayenesi eksik" görünür.
   - A: Kaynak gibi: fit-up ve gözle muayene adımlarından geçer.
   - B: Kaynak adımlarından geçmez. Kendi kısa kaydı olur: sıkma (tork) tarihi, tork değeri, sıkan ve kontrol eden. Dişli bağlantıda tork istenmiyorsa bunu da yazın.
   - C: Hiçbir muayene adımı istemez; yalnız listede durur.
   - Önerim: B. Flanşta kontrol edilen kaynak değil sıkmadır; ayrı kayıt, eksik muayene listelerini de doğru tutar.
   - Cevaba kadar: bu bağlantı tipleri programa eklenmez.
   - Beklemenin bedeli: hazır paketlerin yeni sürümü yukarıdaki altı soruyla birlikte bunu da bekler. Kayıt tablolarının yazımı durmaz.

## Ertelenenler (şimdi karar beklenmiyor)

Bunlar için şimdi karar gerekmiyor. Her birinin yanında ne zaman yeniden ele alınacağı yazılı; zamanı gelince seçenekleri ve öneriyle birlikte açık karar olarak buraya yazılır.

- **Ücretli fiyat paketlerinin sayıları** (18. karar): ücretsiz paketteki kullanıcı sayısı, ücretli paketlerin proje ve kullanıcı sınırları, fiyatlar. Faz 3'teki bakiye ve ödeme işlerinden önce.
- **Unvan ve vergi numarası** (22. karar): ödeme sağlayıcısı seçilirken.
- **Bireysel ya da kurumsal firma hesabı ayrımı** (23. karar): Faz 3'te, fiyat paketi olarak.
- **Firma hesabı açma izninin nasıl tutulacağı** (19. karar): en geç ilk gerçek kullanıcılardan önce; önce tasarımı yazılıp denetlenir.
- **Kayıt kapalıyken davetle kayıt:** kayıt ayarla kapatılmışsa kullanıcı hesabı olmayan davetli kaydolabilsin mi. Tasarım bugün "hayır" sayıyor; pilotta kayıt açık olduğu için acelesi yok. Kaydı kapalı ilk kurulumdan önce.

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
39. **Atanan kaynakla birlikte açılanlar.** Kaynağın Weld Log bilgisi, WPS'i, PQR'ı, kaynakçısının belgesi ve NDT raporu; yalnız o işe ait olanlar. İki sınır yukarıdaki 5. soruda duruyor: raporda atanmamış kaynak da varsa dosya, cevabınıza kadar kapalıdır; izometri de açılmaz.
40. **WPS ve PQR'ın sahibi vardır.** Ana firmanın WPS ve PQR'larını bütün taşeronlar görür. Bir taşeronun kendi WPS ve PQR'ını yalnız o taşeron, ana firma ve işveren görür; muayene firması ancak kendisine atanan işteyse. Belgeye "Sahibi" alanı eklenir ve doldurulması zorunludur; sahibi yazılmamış belge taşeronlara gösterilmez.
41. **Taşeron öteki taşeronların işini görmez; izometriye taşeron yazılır.** İzometride iki yer olur: "İmalat taşeronu (atölye)" ve "Montaj taşeronu (saha)"; aynı firma da olabilir. Tabloda toplu verilir. Taşeron kendisine verilen izometriyi, kaynağı girilmeden önce de görür. Hatta ayrıca taşeron yazılmaz: taşeron, izometrisi kendisine verilmiş hatları görür.
42. **NDT firması yalnız kendisine gönderilen talepleri görür.** Talepteki kaynaktan çap, kalınlık, malzeme, boru sınıfı, kaynak tipi ve yer görünür; kaynakçının adı ve öteki sonuçlar görünmez. Kaynak numarasını ve taşeronun adını da görür.
43. **Taşeron, NDT raporunu açabilir.** İçinde kendi kaynağı olan raporu görür, değiştiremez. Raporda başka taşeronun kaynağı da varsa dosyanın açılıp açılmayacağı yukarıdaki 1. sorudur; cevap gelene kadar dosya kapalıdır, kendi kaynaklarının sonucunu yine görür.
44. **Projede görevi olmayan hesap sahibi** her şeyi görür, dışa aktarır, kişileri ve rolleri yönetir; kayıt değiştirmek için önce kendine rol verir. Bunun düğmesi programda var.
45. **Hesap sahibi, kendine başka bir tarafın rolünü verirken tarafını da seçer.** İşveren, taşeron ya da üçüncü taraf rolü tarafsız alınamaz. Önceden tarafsız alınmış rol silinmez, ama taraf seçilene kadar yetki vermez. Ana yüklenicinin rollerinde ve her tarafa verilebilen rollerde (örneğin "Salt okunur") taraf seçmek gerekmez. **Bu karar programda.** Kayıt: `docs/kararlar/0013-davet-ve-uyelik.md`, "4-0'da değişenler".
46. **Kaynak başka taşerona geçince yeni taşeron bütün geçmişi görür.** Eski taşeronun kişileri "başka firmadan bir kişi" diye görünür. Eski taşeron kaydı artık göremez.

Aynı gün iş sırası ve yeni ekranlarla ilgili beş karar verildi. **Bugün kodda yoklar** (51. karar hariç; o bir çalışma kuralıdır). Ekranların taslakları kodlanmadan önce size gösterildi (52 ile 54). 48, 49 ve 50'nin kaydı: `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md`.

47. **İşlerin sırası.** Beş aşama: (1) roller ve yetkiler, (2) projenin içi ve kayıt tabloları, (3) Excel ve yedek, (4) muayene ve raporlar, (5) yapay zekâ. 3D görünüm ve müşterinin kendi sunucusuna kurulum sonra gelir. İkinci aşama bitince size yeniden sorulacak: yapay zekânın ilk halini öne alalım mı? Kayıt: yalnız bu dosya. (İlk üç aşama `docs/05-faz1-is-listesi.md` içindeki İş 4 ile İş 10'dur; dördüncüsü Faz 2, beşincisi Faz 3. `docs/01-mimari.md` içindeki yedi aşamalı geliştirme süreci başka bir şeydir.)
48. **Önce seçim sayfası, sonra projenin menüsü.** Girişten sonra firma hesabının ve projelerin seçildiği bir sayfa açılır; bu sayfada sol menü yoktur. "Firmamın projeleri" ile "Davet edildiğim projeler" ayrı durur. Sol menü projeye girince açılır: üstte proje ve iş kolu değiştirici, altında o iş kolunun bölümleri, sonra "Ortak", en altta kişiler ve davet, roller, proje ayarları. Kişi yalnız rolüne açık bölümleri görür. İlk kez giren kişiye iki yol gösterilir: "Şirketim için başlatıyorum" ve "Davet bekliyorum". ("Firmamın projeleri" başlığı 13. kararın tek istisnasıdır; başka her yerde "Firma hesabı" denir.)
49. **Firma hesabının kendi sayfası olur.** Hesabın adı, projeleri ve kişileri tek sayfada görünür. Kişi davet etme düğmesi burada, projenin yanında da bulunur.
50. **Kişi başına en çok bir firma hesabı.** Önce üçtü; bu karar 17. kararı değiştirir. Elinde daha fazlası olan kişi hiçbir şey kaybetmez, yalnız yenisini açamaz. İkinci bir şirketi olanın hesabını biz açarız. Bu şu demektir: açma hakkını biz artırırız, hesabı kişi kendi girişiyle kendisi açar. Bunun düzeneği henüz yok; 19. karardaki izinle birlikte tasarlanır, en geç ilk gerçek kullanıcılardan önce. Başka bir firmanın projesinde çalışmak için firma hesabı gerekmez, davet yeter (16. karar).
51. **Denetimin sıklığı.** Yetki, güvenlik ve veri işlerinde sıkı düzen sürer: önce tasarım denetlenir, sonra yazılan denetlenir, düzeltme yeniden denetlenir. Riski az işte (ekran, metin, test, doküman) her adımda yalnız ilgili testler çalışır; bütün testler ve tarafsız denetim parça bitince bir kez yapılır. Kayıt: `CLAUDE.md`, "Çalışma biçimi".

Aynı gün ekran resimlerini gördünüz ve onayladınız; üç küçük soru da önerildiği gibi (A) kapandı. **Bugün kodda yoklar.** Kayıt: `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md`.

52. **Tek projesi olan da seçim sayfasını görür.** Herkes girişten sonra aynı sayfayı görür ve projesine oradan girer; ikinci bir projeye davet edilince alıştığı ekran değişmez.
53. **Projeye girince menüdeki ilk hazır ekran açılır.** Her girişte aynı yer açılır; kişinin en son açtığı sayfa değil. Kayıt tablosu gelene kadar ilk açılan Proje ayarlarıdır. Tablo gelince çoğu kişide Weld log olur; NDT firmasında NDT, devreye almada Test paketleri. Gösterge panelleri yapılınca, onu gören kişide Özet olur.
54. **"Kaynakçı ve WPS" ile "Kaynakçı testi" menüde "Ortak" altında durur.** Boru, çelik ve tank aynı kaynakçı listesini kullanır; projede ikinci bir iş kolu olunca aynı liste iki yerde görünmez.

Aynı gün üç iş eklendi: firmaların kendi düzenlerini yapay zekâyı beklemeden kurması için. **Bugün kodda yoklar.** Kapsamları ve taslak ölçütleri `docs/05-faz1-is-listesi.md` içindedir; her birinin ayrıntılı tasarımı kendi karar kaydında yazılır ve kodlanmadan önce denetlenir.

55. **"Tabloyu düzenle".** Yetkili kişi projenin tablosuna sütun ekler, sütunun adını değiştirir, kullanılmayanı kaldırır; bu değişikliği projedeki herkes görür ve geri alınabilir. "Kaldırır" şu demektir: sütun ekranlardan kalkar, içindeki bilgi arşivde kalır ve sütun sonradan geri getirilebilir. İlk sütun değişikliğinden sonra paket kurulumu geri alınamaz; ekran bunu önceden söyler. Her kişi ayrıca yalnız kendi ekranı için sütun gizler ve sırasını değiştirir. İkinci aşamada, tablo ekranından hemen sonra yapılır; yapay zekâ (beşinci aşama) sonra aynı altyapıyı kullanır. Kayıt: `docs/05`, İş 6b.
56. **Firma kalıbı.** Bir projede kurduğunuz düzeni firma hesabınızda adıyla saklarsınız; yeni projeyi onunla açabilirsiniz. Yalnız düzen taşınır; kayıtlar, kişiler, davetler, taraflar ve geçmiş taşınmaz. Kalıbı hesap sahibi ve proje yöneticisi görür; yeni projeyi hesap sahibi açtığı için projeye uygulayan da odur. Başka firma da, projeye davet ettiğiniz taşeron da göremez. Kimin göreceği ileride roldeki bir yetkiyle ayarlanabilir olmalıdır. Kalıp sonradan değişirse eski projeler değişmez. İkinci aşamanın sonunda, "Tabloyu düzenle"den sonra yapılır. Kayıt: `docs/05`, İş 7b.
57. **Excel'den tablo kurma.** Yüklediğiniz dosyada programda karşılığı olmayan sütunlar varsa program onlar için yeni sütun önerir (sütun başlığını ad olarak alır, türünü tahmin eder); yetkili kişi düzeltebilir ve onaylarsa eklenir. Yetkisi olmayan kişiye bu sütunlar yalnız bildirilir. Yapay zekâ kullanmaz. Sütun eklemek ile veriyi yüklemek ayrı ayrı geri alınır: yükleme geri alınınca sütun kalır, istenirse ayrıca kaldırılır. Üçüncü aşamada, Excel yüklemesiyle birlikte yapılır. Kayıt: `docs/05`, İş 8b.

23 Aralık 2026'da proje sahibi iki firmanın gerçek weld log düzenini gösterdi. Dosyalar onun bilgisayarındadır ve depoya girmez (kural 9); buradaki maddeler yalnız düzenlerin farkından çıktı.

58. **Flanşlı ve dişli bağlantılar weld log'da, kaynaklarla aynı tabloda durur.** Kaynak adedine ve inç-dia hesabına katılmazlar. Hazır pakette bugün bu bağlantı tipleri yoktur; hazır paketlerin yeni sürümüyle, rollerle ilgili değişikliklerle birlikte eklenir (karar 0014, parça 4-1b; düzelecek yerlerin listesi karar 0019 §10). Bu bağlantıların muayenesi 9. açık sorudadır. O sürümde ölçüler bağlantı tipine bakmalıdır: bugün `joint` her satırı 1 sayar. Kayıt: `docs/05`, İş 6b ve İş 8.

Aynı gün kayıt tablolarının tasarımında çıkan iki soru, verdiğiniz iki örnek düzene bakılarak kapandı; ayrıca cevaplamanız gerekmiyor, yanlış anlaşıldıysa söyleyin. **Bugün kodda yoklar.** Kayıt: `docs/kararlar/0019-kayit-cekirdegi.md`.

59. **Aynı kaynakçı bir kaynakta birden çok sıraya yazılabilir.** Verdiğiniz iki örnek düzende kaynakçısı yazılı satırların neredeyse hepsi böyle (örneğin kökü ve kapağı aynı kişi yapınca). Her sıra kendi yerinde durur: 1. kaynakçı silinince 2. kaynakçı onun yerine kaymaz, boş sıra boş kalır. Kaynakçının kaynak adedinde ve inç-dia toplamında o kaynak bir kez sayılır. Bunun için boru paketinin yeni sürümü çıkar; bugünkü deneme projeleriniz eski sürümle kalır, denemek için yeni proje açmanız gerekir.
60. **Numarada büyük ve küçük harf farkı yoktur.** "W01A" ile "W01a" aynı kaynaktır; biri varken öteki açılmaz, program "bu numara kullanılıyor" der. Kural bütün numaralar için geçerlidir (izometri, spool, WPS). Verdiğiniz iki örnek düzende yalnız harf büyüklüğüyle ayrılan numara yoktur. Yazdığınız biçim olduğu gibi görünür.

## Sizin yapmanız gerekenler (karar değil, iş)

- **GitHub hesabında iki adımlı doğrulama.** Kod 21 Aralık 2026'dan beri GitHub'da gizli bir depoda da duruyor; her değişiklikte testler orada kendiliğinden çalışıyor. Deponun kilidi GitHub hesabınızdır: hesapta iki adımlı doğrulamayı açmanız gerekiyor (GitHub'da Settings, sonra "Password and authentication"). Bunu sizin yerinize kimse yapamaz.
- **Deponun gizli kalması.** Depo "Private" olarak açıldı; herkese açık yapılmamalı.
