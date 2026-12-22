# Açık kararlar

Proje sahibinden beklenen kararlar burada durur. Her biri sade dille yazılır: soru, seçenekler, öneri ve beklemenin bedeli. Karar verilince buradan çıkarılır ve ilgili karar kaydına işlenir.

Şu an yedi açık karar var: hemen aşağıdaki bir tanesi ve sıradaki işin (roller ve yetkiler) altı sorusu. Şimdilik ertelenen konular "Ertelenenler" başlığında; verilen kararlar onun altında, "Verilen kararlar" başlığında.

## Açık karar

**Hesap sahibi, projede kendine işveren ya da taşeron rolü verirken firmasını da seçsin mi?** Bugün firma seçmeden bu rolleri alabiliyor. Kendi gönderdiği işi yine onaylayamaz, ama kendi çalışanının işini işveren adına onaylayabilir ve kayıtta hangi firma adına onayladığı boş kalır.

- A: Evet, seçsin. Rolü yine alabilir, ama listede ve geçmişte hangi firma adına davrandığı görünür (öneri).
- B: Bu rolleri hiç alamasın.
- C: Bugünkü gibi kalsın.
- Beklemenin bedeli: yok; roller kayıtlara İş 4'te uygulanmaya başlayacak. En geç o işten önce karar verilmeli.

## Roller ve yetkiler

Tasarım: `docs/kararlar/0014-yetki-katmani.md` (taslak).

Bu işte program "kim neyi görür, neyi değiştirir" kuralını uygulamaya başlayacak. Altı sorum var; hepsi saha düzeniyle ilgili. En önemlisi birincisi.

1. **Üçüncü taraf muayene firması hangi işi "kendisine atanmış" saysın, ve o işle birlikte neleri görsün?** Bu firmanın yalnız kendisine atanan işleri göreceğine karar vermiştiniz. Programın bunu neye bakarak anlayacağını siz söylemelisiniz.
   - A: Muayeneye çağrıldığı işler. Firma bir adıma tanık ya da durma noktası için davet edilince o iş ona açılır. Çağrılar programa muayene onaylarıyla birlikte, ikinci aşamada gelecek. Çağrı unutulursa iş görünmez.
   - B: Kayda adı yazılan işler. Kaynak ya da test paketi satırında "Muayene firması" sütunu olur; kalite mühendisi doldurur, tabloda toplu doldurabilir. Daha erken çalışır, ama boş kalan iş görünmez.
   - Önerim: Sahada düzenli muayene çağrısı yapılıyorsa A, yapılmıyorsa B. Sizde başka türlü yürüyorsa (görev verilerek, ya da muayene planında yazdığı için) onu yazın.
   - İkinci yarısı: Bir kaynak bu firmaya açılınca onun WPS'i, kaynakçının belgesi ve NDT raporu da açılsın mı? Hangilerini istediğinizi yazın. Kendiliğinden açılmazlar. Önerim: üçü de, yalnız o işe ait olanlar. A seçilirse bunlar da çağrılarla birlikte ikinci aşamada gelir.
   - Beklemenin bedeli: Öteki işler durmaz. Cevap gelene kadar firma yalnız sorumlusu olduğu ya da kendi açtığı uygunsuzluk, punch ve benzeri kayıtları görür.

2. **Taşeron WPS, hat ve izometri kayıtlarına bakabilsin mi?** Bu kayıtlarda firma yazmaz. Hazır rolde taşeron izometriyi açamıyor, yalnız numarasını görüyor.
   - A: Evet, hepsini açıp baksın, değiştiremesin. Çizimi ve WPS'i programdan görür.
   - B: Yalnız kendi kaynaklarının geçtiklerini açsın. Öteki taşeronun işi görünmez, ama henüz kaynağı girilmemiş bir izometriyi de göremez.
   - Önerim: A. Bu cevap yalnız taşeron içindir; muayene firması bütün listeleri görmez.
   - Beklemenin bedeli: Hazır paketlerdeki roller tamamlanamaz.

3. **NDT firması, kendisine gönderilen talepteki kaynağın hangi bilgilerini görsün?** NDT firması yalnız kendisine gönderilen talepleri görecek. Soru, o taleplerdeki kaynaklar.
   - A: Film çekmek için gerekenler: çap, kalınlık, malzeme ve boru sınıfı, kaynak tipi, yer. Kaynakçının adı ve öteki muayene sonuçları görünmez, hiçbir şeyi değiştiremez.
   - B: Yalnız kaynak numarası. Gerekli ölçüleri talep yazısında ya da ayrıca siz verirsiniz.
   - İkisinde de NDT firması kaynağın hangi taşerona ait olduğunu görür.
   - Önerim: A. Listede eksik ya da fazla olan varsa yazın.
   - Beklemenin bedeli: 2. soruyla aynı. Hazır paketteki rol bugün yanlış kurulu; olduğu gibi kalırsa bu firma kendisine gönderilen talebi bile göremez.

4. **Taşeron, NDT raporunun kendisini açabilsin mi?** Bir raporda birden çok taşeronun kaynağı varsa rapor dosyası hepsinin sonucunu gösterir; program dosyanın bir bölümünü gizleyemez.
   - A: Hayır. Kendi kaynağının sonucunu, rapor numarasını ve hatayı Weld Log satırında görür. (Bu sütunlar NDT raporlarıyla birlikte ikinci aşamada dolacak.)
   - B: Evet. Ama aynı rapordaki öteki taşeronların sonucunu da görür.
   - Önerim: A. Sizde her rapor tek taşerona kesiliyorsa B'yi seçin, sakıncası kalmaz.
   - Beklemenin bedeli: 2. soruyla aynı.

5. **Projede görevi olmayan hesap sahibi kayıtları değiştirebilsin mi?** Hesap sahibi bütün projeleri zaten görüyor ve yönetiyor. Soru, kaynak ya da punch gibi kayıtları değiştirmesi.
   - A: Görsün, dışa aktarsın, kişileri ve rolleri yönetsin; kayıt değiştirecekse önce bir düğmeyle kendine projede rol versin. Kimin hangi görevle değiştirdiği belli olur. Paketi kuran kişi bu rolü zaten alır.
   - B: Rol almadan her kaydı değiştirebilsin. Daha hızlıdır, ama geçmişte projede görevi olmayan birinin değişikliği görünür.
   - İkisinde de muayene onaylamak için rol gerekir.
   - Önerim: A.
   - Beklemenin bedeli: Yok; sonradan değiştirmek kolaydır.

6. **Bir kaynak başka taşerona geçince, yeni taşeron eski dönemin geçmişini görsün mü?** Geçmiş: kim, ne zaman, neyi değiştirdi. Eski taşeron o kaydı artık göremez.
   - A: Evet, hepsini görsün. Kaynağın başına ne geldiği tek yerde durur. Ne yapıldığını ve tarihini görür, ama eski taşeronun kişileri adlarıyla değil "başka firmadan bir kişi" diye görünür (projedeki kişileri kimin göreceği sorusuna A dediyseniz).
   - B: Yalnız kendisine geçtikten sonrasını görsün. Eski taşeronun yaptıkları gizli kalır, ama yeni taşeron eski bir hatanın kaynağını programdan bulamaz.
   - Önerim: A.
   - Beklemenin bedeli: Yok; geçmiş ekranı gelene kadar vakit var.

Bilgi olsun diye, karar istemeyen dört şey:

- Taşeronun başka firmanın kaydını görmediğini kendiniz ancak kayıt tabloları gelince deneyebilirsiniz; bu işin sonunda göreceğiniz şey "Roller" ekranıdır.
- Hazır on bir rolün dokuzu şimdilik kaldırılamaz, çünkü muayene adımlarında görevliler ya da projeyi yöneten tek roldür. Adları ve yetkileri değiştirilebilir; kullanmadığınız rolü kimseye vermemeniz yeter.
- Bir projede roller ilk kez değiştirildikten sonra o projenin paket kurulumu geri alınamaz; ekran bunu önceden söyler.
- Bu işten sonra hazır paketlerin yeni sürümü çıkar. Bugünkü deneme projeleriniz eski kurallarla kalır; yenilerini denemek için yeni bir proje açmanız gerekir.

## Ertelenenler (şimdi karar beklenmiyor)

Bunlar için şimdi karar gerekmiyor. Her birinin yanında ne zaman yeniden ele alınacağı yazılı; zamanı gelince seçenekleri ve öneriyle birlikte açık karar olarak buraya yazılır.

- **Ücretli fiyat paketlerinin sayıları** (18. karar): ücretsiz paketteki kullanıcı sayısı, ücretli paketlerin proje ve kullanıcı sınırları, fiyatlar. Faz 3'teki bakiye ve ödeme işlerinden önce.
- **Unvan ve vergi numarası** (22. karar): ödeme sağlayıcısı seçilirken.
- **Bireysel ya da kurumsal firma hesabı ayrımı** (23. karar): Faz 3'te, fiyat paketi olarak.
- **Firma hesabı açma izninin nasıl tutulacağı** (19. karar): en geç ilk gerçek kullanıcılardan önce; önce tasarımı yazılıp denetlenir.
- **Kayıt kapalıyken davetle kayıt:** kayıt ayarla kapatılmışsa kullanıcı hesabı olmayan davetli kaydolabilsin mi. Tasarım bugün "hayır" sayıyor; pilotta kayıt açık olduğu için acelesi yok. Kaydı kapalı ilk kurulumdan önce.
- **"Kendisine atanan iş" neye bakılarak belirlenir** (20. karar): rollerin ve yetkilerin uygulandığı iş (İş 4) tasarlanırken size saha sorusu olarak sorulacak.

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

17. **Sayı sınırları.** Bir kişi en çok 3 firma hesabı açabilir (önce 20'ydi); bir firma hesabında en çok 10 proje olabilir (önce 200'dü). İki sınır da herkes için aynıdır; amaçları kötüye kullanımı frenlemektir. Sınırı istekle artırma yolu şimdi kurulmaz: 16. karardan sonra danışman her firma için ayrı firma hesabı açmıyor; fikir bekleme listesinde duruyor. Bu karar 11. kararı değiştirir. 22 Aralık 2026'da programa geçti (36. karar). Sınır konurken elinde daha fazlası olan kişi ya da firma hesabı hiçbir şey kaybetmez; yalnız sayı sınırın altına inene kadar yenisini açamaz. Kayıt: `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar"; istekle artırma `docs/bekleme-listesi.md` içinde.
18. **Ücretlendirmenin yönü.** Ücret firma hesabına bağlıdır. Ücretsiz bir deneme ve ücretli fiyat paketleri olur; ücretli pakette proje ve kullanıcı sayısı artar. ("Fiyat paketi", projeye kurulan hazır paketle aynı şey değildir; `docs/sozluk.md`.) Kesinleşen tek sayı: ileride ücretsiz pakette 1 firma hesabı ve 2 proje. Öteki sayılar (ücretsiz paketteki kullanıcı sayısı, ücretli paketlerin sınırları, fiyatlar) henüz belli değil; Faz 3'teki bakiye ve ödeme işlerinden önce belirlenir. Paketler geldiğinde sınırlar programa sabit sayı olarak yazılmaz, firma hesabının paketinden okunur; o güne kadar 17. karardaki sınırlar herkes için geçerlidir. Kayıt: `docs/01-mimari.md`, "Yapay zekâ dışındaki ücretler"; sınırlarla ilgili kısmı `docs/kararlar/0011-hesap-proje-ve-kapsam.md`, "Sonradan karara bağlananlar".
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

Davet ve üyelikle ilgili dokuz karar önerildiği gibi (hepsi A) onaylandı. 28 ile 35 arası İş 3'ün dördüncü parçasında (3d) uygulandı; 35. karardaki gizleme işi henüz yazılmadı, ilk gerçek kullanıcıdan önce yazılacak (`docs/bekleme-listesi.md`). Kayıt: `docs/kararlar/0013-davet-ve-uyelik.md`, "Proje sahibinin onayladığı iş kararları". Aynı gün bir saha sorusu da cevaplandı (37).

28. **Projeye kişiyi kim davet eder ve çıkarır.** Hesap sahibi ve o projenin "Proje yöneticisi". Proje yöneticisi başka bir proje yöneticisi atayamaz, hesap sahibine dokunamaz.
29. **Hesap sahibi öteki hesap sahibini çıkarabilir.** Firma hesabını açan kişi de buna dahildir. Kimin kimi çıkardığı öteki sahiplere görünür. Son hesap sahibi çıkarılamaz (15. karar).
30. **Daveti kabul eden projeye hemen girer.** Kimin ne zaman girdiği listede görünür. Kabul edilen risk: davet bağlantısını ele geçiren ve davetlinin e-postasını bilen biri, davetli henüz kaydolmamışken onun yerine girebilir; fark edilince çıkarılır. E-posta doğrulaması gelince bu açık kapanır.
31. **Firma hesabından çıkarılan kişiyi yalnız hesap sahibi geri alır.** Proje yöneticisi yeniden ekleyemez.
32. **Sahipliği bırakan ama şirkette kalan kişi projelerinde kalır.** Yalnız kendi projelerini görür. Paketi kendisi kurduğu projede yönetici olarak kalır ve kişi davet etmeyi sürdürür; o orada oldukça paket kurulumu geri alınamaz.
33. **Davet edilen herkesin firması yazılır.** İlk davetten önce kendi firmanızı da eklersiniz. "Salt okunur" rolü kime verilirse bütün firmaların kayıtlarını görür; ekran uyarır.
34. **Projedeki kişileri hesap sahibi ve proje yöneticisi görür.** Taşeron, öteki taşeronun ekibini görmez.
35. **Katılmayan davetlinin e-postası 90 gün sonra gizlenir.** Davetin yapıldığı bilgisi kalır. Hukuki yönü danışmana sorulacak.
36. **Yeni sayı sınırları programa geçti.** 17. karardaki 3 firma hesabı ve 10 proje sınırı, davet işinden önce ayrı küçük bir parça olarak uygulandı. Sınıra takılan kişi yalnız sınıra ulaştığını görür; "destek ile iletişime geçin" cümlesi kaldırıldı, çünkü sınırı istekle artırma yolu henüz yok.
37. **Bir kişi aynı projede tek firma adına çalışır.** Saha cevabınız: kişi aynı anda iki firmada çalışmaz. Davet tasarımı buna göre yazılıdır; kişinin projede tek firması olur. Kişi firma değiştirirse üyeliğindeki firma ve rol değiştirilir.

## Sizin yapmanız gerekenler (karar değil, iş)

- **GitHub hesabında iki adımlı doğrulama.** Kod 21 Aralık 2026'dan beri GitHub'da gizli bir depoda da duruyor; her değişiklikte testler orada kendiliğinden çalışıyor. Deponun kilidi GitHub hesabınızdır: hesapta iki adımlı doğrulamayı açmanız gerekiyor (GitHub'da Settings, sonra "Password and authentication"). Bunu sizin yerinize kimse yapamaz.
- **Deponun gizli kalması.** Depo "Private" olarak açıldı; herkese açık yapılmamalı.
