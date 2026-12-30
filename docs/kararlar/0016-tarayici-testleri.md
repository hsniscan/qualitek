# 0016: Tarayıcı testleri

Durum: uygulandı (22 Aralık 2026). Tarafsız denetim yapıldı (2 orta, 7 düşük bulgu), bulguları kapatıldı.

## Bağlam

Depoda 3.984 test var, ama ekran, sunucu ve veri tabanını birlikte gerçek tarayıcıda deneyen yoktu. Elle denemede testlerin görmediği iki hata çıktı. Proje sahibi tarayıcı testlerinin şimdi kurulmasını istedi. İş 6 ve İş 10'un kabul ölçütleri de bu takımı ister (`docs/05-faz1-is-listesi.md`).

## Karar

### 1. Araç ve yer

- `@playwright/test` 1.66.1, sürümü sabit. Lisansı Apache-2.0 (ticari kullanıma açık), bakımı sürüyor (17 Aralık 2026 sürümü).
- Ayrı çalışma alanı: `e2e/` (`@qualitek/e2e`), komutu `pnpm test:e2e`.
- Tarayıcı indirilmez. Yerelde bilgisayardaki Chrome, sürekli tümleştirmede `ubuntu-latest` ile gelen Chrome kullanılır (`channel: 'chrome'`).
- `pnpm check` içinde değildir: Chrome ister ve her küçük işte beklenmesi gerekmez. Ekrana, girişe ya da üyeliğe dokunan iş gönderilmeden önce elle koşulur; sürekli tümleştirme her istekte koşar.

### 2. Her test dosyasına bir kurulum

- Bir koşunun başında API ve web birer kez derlenir. Web kendi klasörüne derlenir (`e2e/dist/web-…`), API `apps/api/dist` içine.
- Her test dosyası kendi kurulumunu açar: geçici veri tabanı (`createScratchDatabase`), derlenmiş API (`dist/main.js`) ve derlenmiş web (`vite preview`), işletim sisteminin verdiği boş kapılarda.
- API yalnız kendi ayarlarını alır; veri tabanı sahibinin parolasını görmez, uygulama rolüyle bağlanır. Sınırların ve kuralların hiçbiri değiştirilmez: `APP_ORIGIN`, çerez, `Origin` denetimi, hız sınırları varsayılan değerindedir.
- **Dosya başına en çok 10 kişi.** Kayıt, istemci adresi başına saatte 10 ile sınırlıdır (karar 0010 §6). Sınır gevşetilmez; daha çok kişi gerektiren dosya ikiye bölünür.
- Kurulum ayrı ve ayrık bir süreçtir. Test çalıştırıcısı zorla kapatılsa da aradaki kanal kapandığı için bunu anlar, sunucuları durdurur ve veri tabanını siler.

### 3. Testlerin yazımı

- Öğeler rolü ve ekrandaki Türkçe adıyla bulunur. Metinler testte açıkça yazılır, `messages.ts` içinden alınmaz; yanlışlıkla değişen bir metin böyle yakalanır.
- Sabit bekleme yoktur. Yeniden deneme yoktur (`retries: 0`): ikinci denemede geçen test, araştırılacak bir hatadır.
- Testin konusu olan her şey ekranda yapılır. Önceden var olması gereken (firma hesabı, proje, davet) gerçek API ile, o kişinin oturumuyla açılır (`e2e/src/requests.ts`).
- Her testte her sayfa izlenir (`e2e/src/visitor.ts`): konsol hatası, yakalanmamış hata, 500 ve üstü cevap ya da testin beklediğini söylemediği bir ret (4xx) testi düşürür. Beklenen ret tam adıyla yazılır (`404 GET /api/projects/:id`); altındaki bir adresin reddi onun yerine geçmez ve beklenen ret hiç gelmezse test yine düşer.
- Bir testin sonunda, sorunlar okunmadan önce süren isteklerin bitmesi beklenir (`e2e/src/rest.ts`): son denetimden sonra gelen hatalı cevap da görülür. Sayfanın durduğu, bir kare çizdirildikten sonra sorulur: hiçbir şey çizmeyen sayfada Chrome boş zaman çağrısını hiç yapmayabiliyordu (4-7'de görüldü). Beklenen şey süre değil cevaptır; 10 saniyede gelmeyen cevap ayrı bir hatadır.
- Kişilerin adresi `.test` ile biter. Bu ad kimseye ait olamaz; e-posta gönderimi eklenince testler yabancı birine yazmaz.

### 4. Parola ve davet anahtarı

- Parolalar koşuda üretilir. Parola ve davet anahtarı `Secret` içinde taşınır; Playwright bir çağrının değerini hata iletisine yazdığı için değer iletiden çıkarılır.
- Davet anahtarı adreste, sekmenin geçmişinde, tarayıcının saklama alanlarında, çerezlerde, konsola yazılan her metinde ve bütün isteklerin adresinde aranır (`e2e/src/key-traces.ts`).
- Düşen testin izi (trace), ekran görüntüsü ve sayfa özeti tutulur. İz, yazılan her şeyi içerir; parola ve davet anahtarı da içindedir. Bu değerler o koşu için üretilmiştir ve veri tabanı silinmiştir. Yine de sürekli tümleştirmeye yalnız bir test düştüğünde ve üç günlüğüne yüklenir: hatanın nedeni çoğu zaman yalnız izden anlaşılır, üç gün araya giren hafta sonuna yeter.

### 5. Sürekli tümleştirme

Ayrı iş (`browser-tests`), öteki işlerle aynı anda ve altı parça halinde koşar (`--shard`): beş dakikalık sınırı önce tek koşu, sonra iki yarıdan, üç parçadan ve 30 Aralık 2026'da dört parçadan biri aştı. Hiçbir iş onu beklemez.

## Kapsanan senaryolar

| Dosya | Ne dener |
| --- | --- |
| `setup.spec.ts` | Kayıt, firma hesabı, proje, "Boru" seçilince gerekenlerin gelmesi, kurulumu geri alıp yeniden kurma; olmayan proje iletisinin başlığa taşmaması |
| `invitation.spec.ts` | İlk taraflar, taşeron rolüyle davet, bağlantının bir kez görünmesi, anahtarın iz bırakmaması; yanlış kişinin reddi, doğru kişinin büyük harfli e-postayla katılması, yalnız o projeyi görmesi |
| `membership.spec.ts` | Rol değişikliği, firma hesabından çıkarma, projenin kaybolması, kullanılmış bağlantı; tek sahibin çıkarılamaması; hesap sahibinin başka tarafın rolünü ancak o tarafı seçerek alması (karar 0013, "4-0'da değişenler") |
| `selection.spec.ts` | "Projelerim"de kendi ve davet edildiği projelerin ayrılması; kişi çıkarma, sahiplik devri ve davet formuna giden yollar; firma hesabı sayfasına girişten sonra dönüş ve yabancıya kapalı olması; 320 pikselde taşma ve dokunma boyu; yalnız klavyeyle seçim (karar 0017) |
| `project-shell.spec.ts` | Projenin içi (karar 0017 §5 ile §7, §11): sahip, taşeron ve yalnız gören kişinin menüsü, kapalı ve olmayan bölümün aynı cevabı, sekmeler ve "Diğer"; rolü değişen ve projeden çıkarılan kişinin açık sekmesi; proje değiştirici; telefonda menünün yalnız klavyeyle gezilmesi, 320 pikselde taşma ve dokunma boyu; 1366×768, 960×470 ve 932×430 pencerede her öğeye ulaşma |
| `first-visit.spec.ts` | İlk girişin iki yolu (karar 0017 §4): biri firma hesabı ve proje açıp davet eder, öteki iletiyi yapıştırıp katılır; başka sitenin bağlantısının reddi; oturumsuz yapıştırma, kayıt ve kabul boyunca anahtarın hiçbir yerde kalmaması; çıkış yapandan sonra aynı sekmede giren kişinin daveti görmemesi; yapıştırılan iletinin kutuda görünmesi; 320 pikselde taşma ve dokunma boyu |
| `project-list.spec.ts` | Proje listesinin yeniden okunması: başka yerde katılınan projenin sekmeye dönünce görünmesi; okunamayan listenin değiştiricide fareyle ve klavyeyle, geniş ekranda ve telefonda, liste kapanmadan yeniden denenmesi |
| `session.spec.ts` | Bilerek çıkıştan sonra giren başka kişinin kendi ana sayfasına inmesi; düşen oturumdan sonra aynı sayfaya dönüş |
| `roles.spec.ts` | Rol deneme senaryosunun altı adımı (karar 0014): kopyala ve tek kaydet, geri al, kişiye ver, kaldırırken hedef rol, görevli rolün kaldırılamaması, yöneticiye kilitli görünen rol. Ayrıca başka hedefin özetiyle verilen onayın reddi ve yalnız sahibin geri alabildiği değişiklik |
| `every-page.spec.ts` | Ekranda İngilizceyi seçip kaydolan kişiye bütün sayfaların İngilizce açılması, 375 piksel genişlikte taşma, rol ekranının 320 pikselde taşmaması ve dokunma boyu, davet formunun yalnız klavyeyle gönderilmesi |

## Ölçüm

- 5 dosya, 12 test (denetimden önce 11). O 11 testle art arda on koşunun onu da geçti: derleme dahil 21 ile 38 saniye. Sürekli tümleştirmedeki gibi iki işçiyle yerelde 34 saniye. GitHub üzerindeki süre ilk istekte ölçülür. Hedef 2 dakikanın altıdır.
- Ürün kodunda 17 bilerek bozma yapıldı, hepsini tarayıcı testleri yakaladı: çıkışta önceki sayfanın taşınması, anahtarın adreste, sekmede ya da davet edenin tarayıcısında kalması, çıkarılan kişinin projeyi görmesi, "Kişiler" düğmesinin herkese görünmesi, uzun hata cümlesinin başlık ya da sekme başlığı olması, gereken paketlerin gelmemesi, büyük harfli e-postanın tutmaması, tek sahibin düğmelerinin açılması, düşen oturumdan sonra sayfanın unutulması, İngilizcede Türkçe metin, telefonda taşma, klavyeyle ulaşılamayan rol kutusu, konsol hatası ve 500 cevabı.
- Denetimden sonra kaçan durumlar yeniden bozularak sınandı, hepsi artık yakalanıyor: kayıtta seçilen dilin yok sayılması, anahtarın konsola ya da istek adresine yazılması, sahibin tarafıyla rol alamaması, son denetimden 0,7 saniye sonra gelen 500 cevabı, beklenen adresin altındaki başka bir ret ve hiç gelmeyen beklenen ret.
- Test çalıştırıcısı koşu ortasında zorla kapatıldı: açık dört kurulumun sunucuları ve veri tabanları silindi.

## Gerekçe

- **Dosya başına kurulum:** testler birbirinin verisini görmez, dosyalar aynı anda koşabilir ve kayıt sınırına dokunmadan yeterli kişi açılabilir. Bir kurulumun açılması birkaç saniyedir.
- **Derlenmiş uygulama:** kullanıcıya giden dosyalar denenir; geliştirme sunucusunun davranışı değil.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Bütün koşuya tek kurulum | 11. kayıtta gerçek hız sınırına takılır; sınırı testte kapatmak ya da istemci adresini başlıkla değiştirmek güvenlik kuralını gevşetmek olurdu |
| Geliştirme sunucularına karşı koşmak | Geliştiricinin veri tabanını ve kapılarını kullanır, kullanıcıya giden derlemeyi denemez |
| Playwright'ın kendi tarayıcıları | Yüzlerce megabaytlık indirme; bugün tek tarayıcı yeterli |
| Kararsız testi yeniden denemek | Gerçek bir yarış durumunu gizler |

## Bilinen sınırlar

- Yalnız Chrome denenir. Firefox ve Safari elle denenir (karar 0013).
- Adres `http://localhost` olduğu için `https` ile gelen `Secure` çerez denenmez; onu API testleri sınar.
- Tarayıcının genel geçmişi (geçmiş sayfası) denenmez; sekmenin geçmişi denenir.
- Tıklanan bağlantının anahtarı, davetlinin sekmesinde kabul edilene kadar `sessionStorage` içinde durur; bu tasarımdır (karar 0013 §6). Test, o ana kadar yalnız orada olduğunu, kabulden sonra hiçbir yerde kalmadığını sınar.
- Aynı PostgreSQL sunucusunda o anda `pnpm test:db` de koşuyorsa kurulum "it owns objects" iletisiyle geri çevrilebilir: o testler uygulama rolüyle kısa süreli geçici tablo açar, rol sunucu genelinde ortaktır ve göç çalıştırıcısı nesne sahibi bir rolü reddeder. Kurulum bu durumda yeniden dener (`pastRoleCollisions`), en çok 20 kez. Sürekli tümleştirmede her işin sunucusu ayrı olduğu için görülmez.
- Bütün süreç ağacı birden zorla kapatılırsa (örneğin bilgisayar kapanırsa) geçici veri tabanı kalır. Adı `e2e/dist/databases/` klasöründe bir dosya adı olarak durur: kurulum açılınca yazılır, veri tabanı silinince silinir, sonraki koşular ona dokunmaz. Süren bir koşu yokken klasörde kalan her ad, elle silinecek bir veri tabanıdır.
- Test bittikten sonra, süren bir isteğe bağlı olmadan (örneğin bir zamanlayıcıyla) başlayan istek görülmez.
