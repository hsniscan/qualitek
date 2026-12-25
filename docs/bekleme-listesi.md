# Bekleme listesi

İlk sürümün kapsamında olmayan fikirler. Yeni bir fikir geldiğinde buraya bir satır eklenir; kodlanmaz.

| Fikir | Not |
| --- | --- |
| WPS ve WPQR yönetimi (kaynak ağzı ve paso çizimi) | İlk sürümden sonraki paket |
| Statik ekipman, döner ekipman, tank, çelik yapı paketleri | İlk sürümden sonra |
| E&I, Civil, Painting | Süresi belirsiz |
| Teslim dosyası üretimi | |
| Malzeme izlenebilirliği | |
| QR kod etiketleri | |
| **Bütün proje punchlarının takibi** (proje sahibinin fikri, 25 Aralık 2026): bütün proje punchlarını takip etmek için ayrı bir özellik eklenecek | Kapsamı henüz konuşulmadı. Boru paketinde Punch list bugün vardır; bu fikir ondan ayrıdır. Tasarımından önce proje sahibine sorulacak: hangi punchlar (boru dışındaki işler de mi), kim açar ve kapatır, neye göre izlenir |
| **QR kodlu kaynakçı kartı** (proje sahibinin fikri, 23 Aralık 2026): sistem kredi kartı boyutunda kart basar; sahada telefonla taranınca kaynakçının profili ve sertifikaları açılır, yetkinliği (yöntem, malzeme, pozisyon, çap, kalınlık, bitiş tarihi) yerinde görülür | Karar 0025. Beklediği: kaynakçı ve yeterlilik kayıtları, dosya yükleme (5-7), sertifikalar (4. aşama). QR kimlik ya da kaynakçı numarasını değil rastgele bir kod taşır; kart kaybolursa kod yenilenir |
| Müşteri ve denetçi görünümü | 21 Aralık 2026, açık kararlar 20: dış katılımcı için ayrı misafir türü yapılmaz, projeye davet edilir ve paketteki dış taraf rolünü alır; üçüncü taraf muayenenin yalnız kendisine atanan işleri görmesi İş 4'te tasarlanır |
| Doküman kontrolü | |
| Kalibrasyon takibi ve ölçü aleti kaydı | |
| Hava durumu takibi | Şemada dış veri kaynağı olarak yeri hazır |
| İnternetsiz çalışma | |
| RT güvenlik bölgesi haritası (plan görünümü) | |
| Bulut klasöründen çizim seçme | |
| Mesajlaşma uygulamasıyla bildirim ve onay | |
| Örnekleme kuralı, iki katlı toplama | Tasarım sınavından |
| Kurulu bir projede paketi yeni paket sürümüne yükseltme | Karar 0002'nin kapsamı dışında bırakıldı; kurulum bugün yalnız kopyalamadır |
| Kurulu projeye sonradan paket ekleme | Karar 0012, "Bu parçada olmayanlar"; İş 3 kabulünün 4. ölçütü (projede zaten bulunan kimlik) orada yeniden sınanır |
| Projede dil seçimi (bugün her proje `tr` ve `en` ile kurulur) | Karar 0012, "Bu parçada olmayanlar" |
| Kurulum hesabını (birleştirme ve doğrulama) ayrı iş parçacığına taşımak | Karar 0012, "Bilinen sınırlar"; yalnız önbellek yetmezse |
| Kurulum istek sınırını sunucu kopyaları arasında paylaşmak | Karar 0012, "Bilinen sınırlar"; bugün sayaç sunucunun belleğindedir, kopya başına sayılır |
| Toplanan değerin kaydın kendisini döndürmesi (tablodan NDT raporuna tıklayarak geçiş) | Karar 0005; bugün yalnız numara gösterilir |
| Giriş deneme sayaçlarının işlem geri alınarak atlatılmasını kapatmak (üç adımlı giriş: deneme önce kesin kaydedilir, sonuç ayrı işlemde açıklanır) | Karar 0010, "Kabul edilen risk"; gerçek kullanıcılar gelmeden önce "parolamı unuttum" ile birlikte yeniden ele alınır |
| Yeni parolaları sızdırılmış parola listesiyle karşılaştırma | Karar 0010, "Bu parçada olmayanlar" |
| Üretimde sayfayı sunan katmanın güvenlik başlıkları (`Content-Security-Policy: frame-ancestors 'none'` gibi; ayrıca `Cross-Origin-Opener-Policy: same-origin`) | Karar 0010, "Bu parçada olmayanlar"; ikincisi davet sayfası için: sayfayı açan başka bir site, açık daveti başka bir davetle değiştirebilir (karar 0013, 3d-4b denetimi) |
| Yapay zekâ üst sınırı ayarının adı ve birimi (`ai_monthly_cap_credits`): maliyet dolar olarak gösterileceği için kredi yerine tutar olmalı; `docs/01-mimari.md` içindeki "Kredi ve faturalama" başlığı da buna göre adlandırılmalı | Karar 0003, 20 Aralık 2026; Faz 3ten önce, şema ve paket birlikte değişir |
| Firma hesabı açmayı izinle sınırlamak: pilot dönemde yalnız proje sahibinin izin verdiği kişiler firma hesabı açar; ürün oturunca serbest açma ve ücretsiz deneme (tek firmalı, kendi sunucusuna kurulumda da gerekir) | Karar 0011, "Sonradan karara bağlananlar", 5. madde (21 Aralık 2026, açık kararlar 19); düzenek tasarlanmadı, güvenliği etkilediği için önce tasarımı yazılıp denetlenir; ilk gerçek kullanıcılardan önce |
| Kurumsal tek oturum açma (SSO): şirketin kendi giriş sistemiyle giriş | Karar 0010 sonraki fazlara bıraktı; 21 Aralık 2026, açık kararlar 21: ileride |
| Alan adı doğrulama: bir şirketin alan adındaki kullanıcıları (DNS kaydıyla) firma hesabına bağlama | 21 Aralık 2026, açık kararlar 22: ileride |
| Bütün hesap sahiplerine ulaşılamazsa belgeyle firma hesabını kurtarma | 21 Aralık 2026, açık kararlar 22: ileride. Son hesap sahibi çıkarılamadığı için (açık kararlar 15) gereken durum, son sahibin kendi kullanıcı hesabına erişimini yitirmesi ya da kendisine ulaşılamamasıdır |
| Kişi ya da firma hesabı başına istekle sınır artırma | 21 Aralık 2026, açık kararlar 17: şimdilik sınırlar herkes için aynı; fiyat paketleri gelince sınırlar paketten okunur (açık kararlar 18). 22 Aralık 2026, açık kararlar 50: kişi başına firma hesabı için bu gerekli oldu (sınır 1 olur, ikincisinin hakkını biz artırırız); hesap açma izniyle (açık kararlar 19) tek tasarımda, ilk gerçek kullanıcılardan önce (karar 0017 §8). Firma hesabı başına proje sınırı için beklemede kalır |
| Veri tabanı imajının (`postgres`) güvenlik taraması, düzenli yenilenmesi ve taramanın otomatik denetime eklenmesi | 21 Aralık 2026'da Docker Scout resmî `postgres:18` imajında 142 bilinen açık raporladı; bulgular imajın içindeki hazır parçalardan, bizim koddan değil; gerçek kullanıcılardan önce ele alınır |
| Bir sekmede çıkış yapılınca öteki açık sekmelerin de çıkışı bilmesi | 22 Aralık 2026, 3d denemesi: bilerek çıkışta sonraki kişiye önceki sayfa taşınmaz; aynı tarayıcıda ikinci bir sekme açıksa o sekme çıkışı "oturum düştü" sayar ve adresi taşır. Sekmeler arası haberleşme ister |
| Katılmayan davetlinin e-postasını 90 gün sonra gizleyen temizlik işi | Karar 0013 §2 ve açık kararlar 35; ilk gerçek kullanıcıdan önce. Hukuki yönü danışmana sorulacak |
| Davet sayfasının kısa aydınlatma metni | Karar 0013 §2; ilk gerçek kullanıcıdan önce, metni proje sahibinin danışmanı verir |
| Davetin e-postayla kendiliğinden gönderilmesi ve e-posta doğrulaması | Karar 0013 §5 ve açık kararlar 30; e-posta altyapısıyla gelir. Doğrulama, davet bağlantısını ele geçirenin davetlinin yerine girmesini kapatır |
| Proofpoint'in sardığı davet bağlantısı yapıştırma kutusunda da tanınsın | Karar 0017 §4, 2-5 denetimi: bu hizmet `#` yerine `*` ya da `-23` yazar, kutu "bağlantı eksik" der. Bağlantıya tıklayan kişi etkilenmez, hizmet onu kendisi çözer |
| Kayıt kapalıyken davetle kayıt | Karar 0013 ve açık kararlar, "Ertelenenler" |
| Toplu davet | Karar 0013; bugün davetler tek tek açılır |
| Projeden kendi isteğiyle ayrılma | Karar 0013; bugün kişiyi hesap sahibi ya da proje yöneticisi çıkarır |
| Taşeronun kendi elemanını davet etmesi | Karar 0013; bugün yalnız hesap sahibi ve proje yöneticisi davet eder |
| Doğrulayıcı, rolün okuyamadığı türe yazılmış `visible_fields` listesini söylesin | Karar 0014, 4-1a denetimi: satır ölüdür, bugün susarak geçer; sızıntı değildir |
| Doğrulayıcı, `editable_by` listesinde olup aynı alanı gizli ya da salt okunur olan rolü söylesin | Karar 0014, 4-1a denetimi: iki satır çelişir, bugün dar olan sessizce geçerlidir; sızıntı değildir |
| Doğrulayıcı, `{method}` ile yazılan alan birden çok alan grubunda varsa hata versin | Karar 0014, 4-1a ikinci denetimi: bugün ilk grup seçilir ve bulaşma haritası öteki grubu görmez; hazır paketlerde ad çakışması yok |
| Adım olaylarını (`step_event`) okuyan alan, durum alanı gizli olan rolden de gizlensin | Karar 0014, 4-1a ikinci denetimi: böyle bir koşul gizli durumu söyler, haritada yalnız `step_event` görünür; bugün hazır paketlerde böyle alan yok, yetki hesabı (4-2a) ile birlikte ele alınır |
| Kilit beklerken oturumu kapanan kişinin süren tek isteği de reddedilsin | Karar 0014, 4-5b ikinci denetimi: yetki kazandırmaz, çıkıştan önce gönderilmiş istek çıkıştan hemen sonra tamamlanabilir; yapılırsa yeri `app_people_lock` içidir, bütün kişi işlevleri birlikte değişir |
| Telefonda geri düğmesinin açık menü panelini kapatması | Karar 0017 §11: bugün geri düğmesi önceki sayfaya götürür ve panel kapanır. Paneli geçmişe yazmak, yönlendiricinin aynı adreste ikinci satırı bilmesini ister; sahada istenirse yapılır |
| Pano, kişiye gizli alana dayanan göstergeyi çizmesin | Karar 0017 §6, ikinci tasarım denetimi: panonun adı menüde görünür kalır, değeri göstermemek panoların işidir. Faz 2'nin kabulüne girer |
| Matris, ekseni kişiye gizli olan tabloyu boş ya da kapalı çizsin | Karar 0017, "2-2'nin notları": satır ya da sütun alanı gizli olan matris menüde adıyla görünür, çünkü menü yalnız türü sorar. Sızıntı değildir; matris ekranını yapan işin kabulüne girer |
| Kaydedilmemiş rol değişikliği varken sayfadan ayrılırken sorulsun | Karar 0014, 4-7: bugün kutular başka sayfaya geçince kaybolur. Yönlendiricinin gezinmeyi durdurabilmesini ister ve öteki formları da kapsamalıdır |
| "Bize yazın" sözünün karşılığı: ekranlarda görünecek iletişim adresi (ayar) ve kişinin firma hesabı açma hakkını artıran komut (hak sayısı) | Karar 0017 §8, 2-1 denetimi: sınıra gelen kişi bugün "biz açarız; bize yazın" okur, ama adres yazmaz ve hakkı artıracak yol yoktur. İkisi de ilk gerçek kullanıcıdan önce. Adres şirketin alan adıyla ayrı bir destek adresi olacak (68. karar); proje sahibi açıp bildirecek. Hak sayısı hesap açma izniyle (açık kararlar 19) tek tasarımdadır |
| Davetli, firma hesabı askıya alınan ya da kapanan projesinin neden görünmediğini okusun | Karar 0017 "2-3 notları", 2-3 denetimi: sunucu (`app_my_accounts`) hesap üyesi olmayana yalnız etkin hesabı döner, proje listeden sessizce düşer. Ekran bugün "sizi davet eden kişiye sorun" der. Askıdaki hesabın davetliye söylenmesi yetki işidir: yeni göç ve sıkı denetim ister |
| Test paketi teste serbest bırakılırken flanş torku eksikse uyarmak | Karar 0020 §9: tork kaydı 4-1c ile gelir; paketin durum zincirindeki koşul bugün yalnız A punch'a bakar. Faz 2'de sorulur |
| Yalnız koşula uyan bağlı kayıtlarla yol açmak (örnek: yalnız açık punch) ve yola özel alan listesi | Karar 0020, "Vazgeçilen seçenekler": bugünkü cevaplar gerektirmiyor |
| Kullanıcının yazdığı düzenli ifade (`pattern`) için güvenlik sınırı | Bugün yalnız hazır paketler yazar. İş 6b bunu kullanıcıya açmadan önce, kötü yazılmış ifadenin sunucuyu oyalayamayacağı bir yol gerekir (karar 0019 §2) |
| Doğrulayıcı, rolün göremediği zorunlu alanı bulaşmayla gizlenende ve varsayılanı pasifleşende de söylesin | Karar 0019, 5-2 denetimi: `required_field_not_writable` yalnız rolün kendi listelerine bakıyor. Böyle rol kayıt açamaz ve nedenini okuyamaz ("bu kaydı siz açamazsınız"); neden yalnız günlüktedir. Kural iki dilde yazılır |
| İki kez açılmış firmayı (taraf) birleştirmek | Karar 0025, ikinci denetim: aynı firma iki yazımla iki taraf olarak onaylanırsa kayıtlar bugün toplu düzenlemeyle öteki tarafa taşınır, boş kalan taraf listede durur; taraf silinemez |
| NDT kuralları için standartlardan hazır kurallar (ASME B31.3, B31.1, EN 13480): kalıptan ekleme, köken, "gözden geçirildi" onayı, hizmet sınıfı ve malzeme ölçütü | Proje sahibi, 23 Aralık 2026: ileride, şimdi değil. Araştırması ve tasarımı karar 0023, "Sonraya" başlığında durur. Kurulu projelere ulaşması paket yükseltme yoluna bağlıdır |
| Kaynakçının performansını projeler arasında birleştirip başka firmalara göstermek | Proje sahibi, 23 Aralık 2026: şimdilik uygulanmayacak, gelecek fikri olarak dursun. Kişisel veri sorusudur; ele alınmadan önce hukuki görüş ister (karar 0025) |
| Kişi kendi kullanıcı hesabını silebilsin | Karar 0026, "Bilinen sınırlar": proje ve firma hesabı silinir, kişinin kaydı kalır. Geçmişteki ad ve kişisel veri yükümlülüğü birlikte düşünülmeli |
| Projenin adını, kodunu ve arşiv durumunu değiştirme | Karar 0026, "Bilinen sınırlar": geri açılırken kodu başka projeye geçmiş olan proje kodsuz kalır ve kod geri verilemez; bugün bunları değiştiren rota yoktur |
| Tabloda sütun genişliğini kişinin değiştirmesi | Karar 0021 §2 kişisel düzende sayar; 6-2'nin ölçütünde ve denemesinde yoktu, eklenmedi. Göç istemez (`view_preference.data`) |
| Sıralanan sütun gizlenince sıralamayı ekranda söylemek | 6-2 denetimi: sıralama sürer ama başlığı görünmez ve "Süzgeçleri temizle" ona dokunmaz (karar 0021, "6-2'nin notları") |
| Tarih kutusunda gün ve ay sırası tarayıcının dilindendir: İngilizce tarayıcıda 05/12/2026, 12 Mayıs okunur. Süzgecin düğmesi okunan günü yazar (12.05.2026). Kendi tarih kutumuz ya da kutunun yanında okunan gün | 6-1c-2'nin GitHub koşusu, 24 Aralık 2026. Hücreye yazma metin okuyucusunu kullanır, bundan etkilenmez |
| Dar ekranda çok sayıda dolu süzgeç üçüncü satıra taşar (hazır süzgecin yanında 900 pikselde üç, 1024'te dört): dolu süzgeçlerin bir kısmı da "Diğer süzgeçler"e girsin | 6-1c-2 ile 6-2 birleşirken, 24 Aralık 2026: hesapla bulundu, denenmedi |
| Geri almada bağın eski yerine dönmesi, alanın biçimi arada değişmişse (listeden sıralı yere) dolu ya da kalkmış yere düşebilir: "Tabloyu düzenle" (İş 6b) alan biçimini değiştirebilir olmadan önce sınansın | 5-5'in düzeltmesi, 24 Aralık 2026: kod okunurken görüldü, bugün tanım değişmediği için ulaşılamaz |
| Koşullu zorunlu (`required` ile `visible_when` birlikte) ek alanı ya da hücresi boş olan bağ ve tablo satırı, kaldırılması geri alınınca dönmez; kişiye söylenir. Hazır paketlerde böyle bir alan yok | 5-5'in yeniden denetimi, 24 Aralık 2026 |
| Bağ hücresine yazılan numarada iki seyrek durum: numarasında `/` olan iki eski numaradan boşluk atılınca uyan alınır; firmasız kısa ad, başka yerdeki kaydın gösterilen adının önüne geçer. Hazır paketlerde ikisi de yok (`resolve.ts`) | 6-3c'nin numara denetimi, 24 Aralık 2026 |
| Yeni satırın cevabı kaybolup sayfa yenilenince aynı kayıt sayıda iki kez geçer ("24 kayıt (2 yeni)", gerçekte 22); "Yenile" düzeltir, kayıt iki kez açılmaz. Düzeltmek için sunucunun "bu istek önceden yazılmıştı" demesi gerekir | 6-3d-1 denetimi, 25 Aralık 2026 |
| Dil değişince ya da tanım yeniden okununca yazma parçası yeniden kurulur ve kişi yeni satırdan çıkmış sayılır: başlanmamış boş satır gider, dolu satır kaydolur (`use-table-writes.ts`) | 6-3d-1 denetimi, 25 Aralık 2026: koddan okundu, denenmedi |
| Satır kaydedilirken izometri ve spool değişince, yeni izometride aynı numaralı spoolsuz bir kaynak varsa ilk istek "Bu numara kullanılıyor" diye reddedilir, oysa son numara boştur. Kayıp yok, söylenir | 6-3d-1 düzeltmesinin denetimi, 25 Aralık 2026; yalnız sahte sunucuyla görüldü |
| Kuralı tanımdan kalkmış ve oranını hiçbir rolün yazamadığı tabloda, eski uygulamayı kaydı bütün projede değiştirebilen herkes geri alabiliyor (karar 0030 §6 kapalı olmasını ister). Tanımdan kural kaldırabilen ilk işten ("Tabloyu düzenle", yapay zekâ yaması) **önce** kapatılır | NK-4b denetimi, 25 Aralık 2026; bugün hiçbir yol kural kaldırmıyor |
| Yeni satırda, kaydedilmeyi bekleyen değerin üstüne okunamayan metin yazılınca altta "Hücre boş duruyor" yazıyor; oysa önceki değer kaydolacak (`ProblemText.tsx`) | 749. sınamanın araştırması, 25 Aralık 2026 |
| Tabloda olmayan **koşullu** zorunlu alan eksikken "boş bırakılamaz" sözü yanlış hücrede çıkıyor | 6-3d-2a denetimi, 25 Aralık 2026: hazır paketlerde örneği yok |
| Hücresini başka nedenle yitiren kişi (kayıt listeden çıktı, hücre kapandı) yazmayı sürdürüp Tab ve Enter'a basarsa "Geri al" düğmesine düşebilir. Gri satırdaki kural (reddedilince bütün tuşlar durur) oraya da uygulanabilir | Gri satır düzeltmesi, 25 Aralık 2026: koddan görüldü, denenmedi; eskiden beri böyle |
| Kişinin göremediği değer araya girince sorulan cümle bozuk okunuyor: "… burayı Görmeye yetkiniz yok yaptı" | "Eski değeri yaz" denetimi, 25 Aralık 2026; olağan yazmanın eski cümlesi |
| Kişinin gizlediği sütunun değeri de yeni satıra önceki satırdan gelir ve kaydolur. Gelsin mi, yoksa satırda "gizli sütunlardan da değer geldi" mi densin: proje sahibine sorulacak | 6-3d-1 denetimi, 25 Aralık 2026 |
| Projenin son işlemler listesi ve "işlemi geri al" düğmesi | Karar 0029 §6 ve açık kararlar 127: ilk toplu yazan ekranla (6-5 ya da Excel yükleme) **aynı anda** gelir, o ekran bu liste olmadan açılmaz. Sunucusu hazır; hangi kayıt ve alan olduğunu söyleyen ek eksik |
| Çöp kutusu: silinen kayıtları tabloda gösteren hazır süzgeç ve "Geri getir" | Karar 0029 §6: toplu silmeyle birlikte. Sunucusu hazır |
| Ctrl+Z adımlarının sayfa yenilenince de durması | Karar 0029, "Vazgeçilen seçenekler": eski değerler satırın geçmişinden geri yazılacak; sahada istenirse yapılır |
| Telefonda geri tuşu, ekranı kaplayan pencereyi (geçmiş, süzgeç, sütunlar, menü) kapatsın; bugün tablodan çıkarır. Hücre bölmesi ile yeni kayıt sayfasının geri tuşu 6-3d-2c'dedir (karar 0024 §10.7) | 6-4b denetimi, 25 Aralık 2026: hiçbir pencere geri tuşunu dinlemiyor. Tarayıcı geçmişine satır eklemek ister; tablonun orada sakladığı süzgeçle ve ayrılırken sorulan soruyla birlikte, hepsi için tek çözüm olarak yapılmalı |
| Eksik bilgisi olan kaynakların hazır süzgeci (tipi, çapı, kalınlığı, sınıfı ya da akışkanı boş) | Karar 0030, "Bilinen sınırlar": böyle bir kaynak daha genel kuralın oranını alabilir ve oranı dolu olduğu için "Kuralı olmayan kaynaklar" süzgecine düşmez. Paket sürümü ister |
| Geri alma yoldayken satırlar yeniden okunur ya da yetki değişirse, o sırada aynı satıra yazılmış numara için kişiye kendi geri alması "yanındaki değişti" diye sorulabilir. Hiçbir değer ezilmez, soru fazladandır | 6-4a-1 denetimi, 25 Aralık 2026: rastgele dizilerde 12.000'de 312 (yenileme) ve 3 (yetki). Düzeltmek için okunan satırın geri almadan önceki mi sonraki mi olduğu bilinmeli |
| Aynı olmayan numarayı hem listedeki bir kaynak hem yeni satır bekliyorsa "Kaydedilmedi" listesindeki tek satırda "Bırak" çıkmaz ve "Hücreye git" yalnız ilkine götürür; ötekine kişi kendisi gider | 6-3d-2b2 denetimi, 25 Aralık 2026: koddan görüldü. Kayıp yok; düğmenin kaç satırı bırakacağını söyleyen bir söz ister |
| Olmayan izometriyi açan pencerede firma listesi, benzer numaraların cevabını bekler (istekler tek sıradadır): cevap yavaşsa kutuda o sürede yalnız "Satırdaki firma" vardır | 6-3d-2b2 denetimi, 25 Aralık 2026: 1,6 saniye geciktirilerek görüldü |
| Numarasında " / " geçen spool listeden seçilip izometri değişince yeni izometride yalnız son parçasıyla aranır; aynı adda başka spool varsa ona bağlanır (hücrede yeni ad görünür) | 6-3d-2b2 ikinci denetimi, 25 Aralık 2026: uydurma veriyle görüldü, sahada beklenmez |
| `new-rows-random` 435. tohumda yanlış alarm verir: satırları kimliğiyle değil sırasıyla eşler | 6-3d-2b2 ikinci denetimi, 25 Aralık 2026: 1-400 temiz, CI 1-16 koşar |
| Satırın spool'u yeniden aranırken Ctrl+Z sırasını koruyan çağrının (`soughtSteps`) testi yok: yalnız işlevin kendisi sınanıyor | 6-3d-2b2 ikinci denetimi, 25 Aralık 2026: çağrı kaldırılınca hiçbir test düşmedi; davranış doğru |
| Yeni satırda Area ve Line boşsa izometridekiyle eğik dolsun (sahibine sorulacak) | 6-3d-2c denetimi, 25 Aralık 2026: bugün yalnız önceki satırdan taşınırlar |
