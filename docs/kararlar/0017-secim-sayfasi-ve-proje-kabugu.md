# 0017: Seçim sayfası, proje kabuğu ve firma hesabının sayfası

Durum: **taslak** (22 Aralık 2026). Yönü proje sahibi onayladı (`docs/acik-kararlar.md`, 47 ile 51). Ayrıntılar kodlanmadan önce proje sahibine resimle gösterilir ve işi yazmayacak bir ajana denetletilir. Üç küçük saha sorusu açıktır; cevap gelene kadar önerilen seçenek geçerlidir.

## Bağlam

Proje sahibi bugünkü programı denedi ve üç şeyi söyledi:

- Sol menü projenin içinde açılmalı; ana sayfada önce firma hesabı ve proje seçilmeli. Weld log, kaynak ve gösterge paneli o menüde görünmeli.
- Yeni açtığı firma hesabını nereden göreceğini bulamadı.
- Daveti bulamadı.

Kodda bugün olan (okundu):

- `AppShell` her sayfada aynı sol menüyü çizer; menüde yalnız "Projelerim" vardır.
- Projeye girince modül yoktur. `/projects/:id` proje bilgilerini ve kurulu paketleri gösterir.
- Firma hesabının kendi sayfası yoktur, yalnız `/accounts/:id/people` vardır.
- Davet açmanın tek yolu proje, sonra "Kişiler", sonra "Davet et"tir. Anahtarsız açılan `/invite` yalnız "Açık bir davet yok" der.
- `GET /api/projects` firma hesaplarını kişinin rolüyle döner. Davetle görülen hesapta `role` boştur. Yani "firmamın" ve "davet edildiğim" ayrımı için yeni veri gerekmez.
- `GET /api/projects/:projectId` içindeki `access.permissions.modules` yalnız kimlik listesidir; modülün adı, sırası ve paketi hiçbir cevapta yoktur.
- Arşivli proje durumu vardır, ama projeyi arşivleyen bir düğme ya da uç nokta yoktur.

## Karar

### 1. İki çerçeve

| Çerçeve | Nerede | Ne taşır |
| --- | --- | --- |
| **Seçim çerçevesi** | `/`, `/accounts/...`, girişli `/invite` | Üstte tek lacivert şerit: ürün adı, kişi, "Çıkış yap". Sol menü yoktur. İçerik en çok 960 piksel ve ortalıdır |
| **Proje kabuğu** | `/projects/:projectId` ve altı | Solda projenin menüsü, sağda sayfa |

Menüde "Projelerim" öğesi kalmaz. Seçim sayfasına proje değiştiricideki "Bütün projelerim" ve ürün adı götürür.

### 2. Adresler

Bugünkü adreslerin hepsi yaşar ve aynı işi görür. Yeniler:

| Adres | Sayfa |
| --- | --- |
| `/accounts/:accountId` | Firma hesabının sayfası |
| `/projects/:projectId/m/:moduleId` | Modül; ilk sekmesi |
| `/projects/:projectId/m/:moduleId/:viewId` | Modülün bir sekmesi |
| `/projects/:projectId/settings` | Proje ayarları: bugün proje sayfasında duran bilgiler, kurulu paketler, "Kurulumu geri al" |
| `/projects/:projectId/roles` | "Roller" ekranı (İş 4, parça 4-7 ile gelir) |
| `/projects/:projectId/people/invite` | "Kişiler ve davet", davet formu açık |

- Araya `m` girer, çünkü modül kimlikleri tanımdan gelir ve bir gün `people` ya da `settings` adında bir modül olabilir.
- `/projects/:projectId` bir giriş adresidir. Kurulum bekliyorsa kurulum ekranını gösterir. Kuruluysa menüdeki **ekranı hazır ilk modüle** geçer (`replace`; geri düğmesi seçim sayfasına döner). Hazır ekran yoksa proje ayarlarına geçer. Kod bir modülün adını bilmez: boru paketinde bu bugün proje ayarları, İş 6'dan sonra Weld log, gösterge panelleri gelince Özet olur.
- Var olmayan ya da kişiye kapalı modül ve sekme aynı cevabı verir: "Bu bölüm bulunamadı ya da bu bölüme erişiminiz yok." Menü yerinde kalır.
- Yönlendirme kitaplığı eklenmez. Karar 0011 bunu kabuk işine bırakmıştı; adres sayısı on beştir ve proje verisini kabuk bir kez okur, bugünkü desen tablosu yeter.

### 3. Seçim sayfası (`/`)

- Başlık "Projelerim" kalır (27. karar). İki bölüm vardır: **Firmamın projeleri** (hesaptaki rolü `owner`) ve **Davet edildiğim projeler** (geri kalanlar). Boş bölüm çizilmez.
- Firmamın projeleri: hesap başına bir kart. Başlığında hesabın adı, "Hesap sahibi", "Firma hesabı" ve "Yeni proje".
- Davet edildiğim projeler: tek kart; satırda projenin adının yanında onu açan firma hesabı yazar.
- Satır proje adı, kodu (davetlide firma hesabı) ve durumdan oluşur. Saat dilimi satırdan çıkar, proje ayarlarında durur: proje seçerken işe yaramaz.
- Altta "Yeni bir davet mi bekliyorsunuz? Davet bağlantısını aç" bağlantısı `/invite` adresine gider.
- Projesi ondan çok olana arama kutusu çıkar; süzme tarayıcıda yapılır.

**Durumlar:**

| Durum | Ne görünür |
| --- | --- |
| Hiç hesap ve proje yok (ilk giriş) | İki yol (§4) |
| Firma hesabı var, projesi yok | Hesap kartı, "Bu firma hesabında henüz proje yok" ve "Yeni proje" |
| Yalnız davetli | Yalnız "Davet edildiğim projeler"; altta kısa "Kendi şirketiniz için firma hesabı açın" bağlantısı (açabiliyorsa) |
| Tek proje | Yine seçim sayfası (açık soru 1) |
| Kurulum bekleyen proje | "Kurulum bekliyor" etiketi. Girince menüde modül yerine "Modüller, hazır paket kurulunca gelir" yazar. Hesap sahibi paketleri seçer, öteki kişi "Hesap sahibinin hazır paketleri kurması bekleniyor" okur |
| Arşivli proje | Kartın sonunda kapalı "Arşivlenen projeler (n)" başlığında. Girilebilir; menü aynıdır, sayfanın üstünde "Bu proje arşivlendi; kayıtlar okunur, değiştirilemez" şeridi durur. Yazma düğmeleri `project.status` ile gizlenir, çünkü `permissions` projenin durumunu taşımaz (karar 0014 §15) |
| Askıdaki ya da kapalı firma hesabı | Bugünkü gibi: etiket ve "projeleri gösterilmiyor" |
| Birden çok firma hesabının sahibi | Hesap başına bir kart, hepsi "Firmamın projeleri" altında |

Davetle gelen kişi daveti kabul edince bugünkü gibi doğrudan projesine girer; seçim sayfasından geçmez.

### 4. İlk giriş: iki yol

"Hoş geldiniz. Nasıl başlıyorsunuz?" başlığı altında iki kart:

1. **Şirketim için başlatıyorum.** Üç adımlı kısa açıklama ve "Firma hesabı oluştur" düğmesi (`/accounts/new`).
2. **Davet bekliyorum.** Kişinin kendi e-posta adresi ve "Kopyala" (davet bu adrese yapılmazsa kabul edilemez); altında gelen bağlantıyı yapıştırma kutusu ve "Daveti aç".

Seçim saklanmaz ve ötekini kapatmaz; sayfa yalnız kişinin hesabı ya da projesi olana kadar görünür. Aynı ikinci kart anahtarsız `/invite` sayfasında da durur.

**Program bekleyen davetleri kendiliğinden listelemez.** E-posta adresi doğrulanmıyor (karar 0013 §5); başkasının adresiyle kaydolan biri o kişinin davetini, projenin ve firmanın adını görürdü. Liste, e-posta doğrulamasıyla birlikte yeniden ele alınır.

**Yapıştırılan bağlantı** `invite-link.ts` içinde bugünkü kurallarla okunur: yalnız anahtarın biçimine bakılır, adresin geri kalanı kullanılmaz ve hiçbir yere gidilmez. Anahtar adrese, geçmişe ve günlüğe yazılmaz; kutu okunduktan sonra boşaltılır. Anahtar bulunamazsa bugünkü "Davet bağlantısı eksik" iletisi çıkar.

19. karardaki izin kuralı gelince birinci kart, izni olmayanda kapalı görünür ve nedenini yazar (§8).

### 5. Projenin menüsü

Yukarıdan aşağı:

1. Ürün adı.
2. **Proje değiştirici:** projenin ve firma hesabının adı. Basınca projeler iki grupta listelenir, onundan çoksa arama çıkar, en altta "Bütün projelerim" durur. Seçilen projenin giriş adresine gidilir.
3. **İş kolu:** kurulu ve kişiye en az bir modülü açık `discipline` paketleri. Bir taneyse yalnız adı yazar, düğme değildir; iki ya da daha çoksa açılır liste olur.
4. **Seçili iş kolunun modülleri**, `order` sırasıyla.
5. **"Ortak"** başlığı ve `shared` paketlerin modülleri. Kişiye açık ortak modül yoksa başlık da yoktur.
6. Çizgi, sonra projenin yönetimi: "Kişiler ve davet", "Roller", "Proje ayarları".
7. Kişi ve "Çıkış yap".

Menü ekrana sığmazsa yalnız 4 ve 5 kayar; üst ve alt yerinde durur. Bunun için proje menüsünde öğe yüksekliği fareyle 36, dokunmatikte 44 pikseldir: hazır paketlerin on dört modülü 900 piksellik ekrana kaydırmadan sığar.

Modül öğesinde simge yoktur. Tanım simge taşımaz; kodun modül adına göre simge seçmesi 1. kuralı bozardı. Etkin modül zemin rengi ve hardal çubukla gösterilir. Alttaki üç öğe programın sabit parçasıdır ve simgelidir.

Ortak modül açıkken seçili iş kolu değişmez. Bu seçim yalnız sekme açık kaldıkça bellekte tutulur; sayfa yenilenirse açık modülün iş kolu, ortak modüldeyse ilk iş kolu seçilir.

### 6. Menünün verisi

Menü sunucudan hazır gelir; ekran yetki hesaplamaz (6. kural).

`GET /api/projects/:projectId` cevabına `menu` eklenir:

```json
{
  "menu": {
    "disciplines": [{ "id": "piping", "label": { "tr": "Boru", "en": "Piping" } }],
    "modules": [
      {
        "id": "weld_log",
        "discipline": "piping",
        "label": { "tr": "Weld log", "en": "Weld log" },
        "views": [{ "id": "weld_log_grid", "type": "grid", "label": { "tr": "…", "en": "…" } }]
      }
    ]
  }
}
```

- `discipline`, ortak modülde `null` olur. Dizilerin sırası menünün sırasıdır.
- Ad, sıra, paket ve sekmeler tanımdan; hangi modülün açık olduğu tek yetki katmanından (`effectiveAccess`) gelir. Hesap `libs/engine` içinde tek işlevdedir ve İş 6'daki `viewDefinition` onu kullanır; ikinci bir süzgeç yazılmaz.
- Kişiye kapalı modülün adı cevapta geçmez. Kaydı kişiye kapalı türde olan sekme (görünümün `record_type` değeri ya da iş akışının kayıt türü) çıkar; sekmesi kalmayan modül de çıkar.
- `menu` ile `permissions.modules` aynı `Access` nesnesinden üretilir. `menu.modules` onun alt kümesidir; test bunu her hazır rol için denetler.
- Tanımsız projede `menu` hiç gönderilmez (`permissions` gibi). Web önce isteğe bağlı okur, son parçada zorunlu yapar.
- Tanımın menü parçası, derlenmiş yetkiyle birlikte sürüm kimliğine göre bellekte tutulur; her istekte tanım okunmaz.

Alttaki öğeler cevapta bulunan alanlara bakar:

| Öğe | Koşul |
| --- | --- |
| Kişiler ve davet | `access.peopleLevel` dolu |
| Roller | `access.permissions.definition` `none` değil |
| Proje ayarları | Herkes. Bugün de her üye bu bilgileri görüyor; düğmeleri sunucunun dediği kadar açıktır |

Rol ya da tanım başkası tarafından değişince açık sekmedeki menü eski kalabilir. Koruma ekranda değil sunucudadır: istek 403 ya da 404 alınca proje yeniden okunur ve menü düzelir.

### 7. Modül sayfası ve henüz olmayan ekran

Sayfanın üstünde modülün adı ve aynı satırda sekmeleri durur (`docs/07`, "Sayfa düzeni"). Sığmayan sekmeler "Diğer" düğmesine girer.

Kayıt tablosu İş 6 ile gelir. O güne kadar menü bütün açık modülleri **gösterir**, ama sayfada veri varmış gibi yapılmaz: "Bu ekran hazırlanıyor. “Weld log” projenizin kurulumunda var, ama programda ekranı henüz yok. Şimdilik burada kayıt görülemez ve girilemez." Örnek satır, boş tablo çerçevesi, tarih ya da çalışmayan düğme çizilmez.

Hangi görünüm **tipinin** (`grid`, `queue`, `dashboard`, `matrix`, `scene`) ekranı olduğunu web'deki tek liste söyler. İş 6 listeye `grid` ekleyince otuz bir tablonun hepsi birden açılır; modül başına kod yazılmaz. "Hazırlanıyor" ile "bu tabloda henüz kayıt yok" ayrı iletilerdir ve karıştırılmaz.

### 8. Kişi başına bir firma hesabı

- Sınır 3'ten 1'e iner. Yeni bir göç `app_account_create` işlevini aynı gövdeyle, yalnız sayısı değişerek yeniden tanımlar. Göç numarası dalda sıradaki boş numaradır.
- **Sayılan şey değişmez:** kişinin **açtığı** hesaplar (`account.created_by`). Bir hesaba sonradan ortak sahip yapılmak sayılmaz ve engellenmez; yoksa ikinci sahip ekleme (15. karar) bozulurdu.
- **Fazlası olan bir şey kaybetmez.** Sınır yalnız yeni hesap açılırken okunur. İki ya da üç hesabı olan kişi hepsini kullanır, aynı kimlikli tekrar istek `replayed` alır, yalnız yenisini açamaz. Göç hiçbir satıra dokunmaz.
- `GET /api/projects` cevabına `canCreateAccount` eklenir. Değeri veri tabanındaki aynı kuraldan gelir (yalnız okuyan küçük bir işlev; sayı ikisinin ortak kullandığı tek yerde durur). Ekran sayı bilmez: değer yanlışsa "Firma hesabı oluştur" yerine açıklama gösterir. İzin kuralı (19. karar) gelince aynı alana bağlanır.
- **İleti:** "Bir kişi bir firma hesabı açabilir. İkinci bir şirketiniz varsa hesabını biz açarız; bize yazın." Başka firmanın projesinde çalışmak için hesap gerekmediği de yazar: "Başka bir firmanın projesine davetle katılırsınız." Yazılacak adres programda yoktur; ilk gerçek kullanıcıdan önce bir iletişim adresi ayarı gerekir.

**İkinci hesabı "bizim açmamız" bugün mümkün değil:** yönetim ekranı ya da komutu yoktur, `app_account_create` yalnız kişinin kendi oturumuyla çalışır ve sınıra takılır. Gereken en küçük şey, kişi başına bir **hak sayısı** ve onu yalnız bizim, yönetici bağlantısıyla değiştirebildiğimiz bir komuttur: hakkı 2 yaparız, kişi hesabı kendisi açar. Aynı düzenek 19. kararı da karşılar (pilotta varsayılan hak 0, izin verilen kişide 1). Bu yüzden ikisi tek tasarımda, ayrı karar kaydıyla yazılır; güvenliği etkilediği için kodlanmadan önce denetlenir. En geç ilk gerçek kullanıcıdan önce.

O güne kadar çalışan yol: ikinci şirketten başka bir kişi hesabı açar, bizim kişiyi bir projeye davet eder ve hesap sahibi yapar.

**Bilinen sonuç:** hesabını başkasına devredip şirketten ayrılan kişi, açtığı hesap sayılmayı sürdürdüğü için yeni şirketi için kendisi hesap açamaz; hakkını biz artırırız. Sınır 3 iken bu seyrek görülürdü, 1 iken beklenen bir durumdur.

### 9. Firma hesabının sayfası (`/accounts/:accountId`)

Yalnız hesap sahibi açar (başkasına `/accounts/:id/people` gibi "bulunamadı ya da yetkiniz yok"). Hesabın adı ve durumu, altında iki bölüm:

- **Projeler:** "Yeni proje"; satırda ad, kod, durum ve bir işlem: kurulu projede "Kişi davet et" (`/projects/:id/people/invite`), kurulum bekleyende "Paketleri kur" (`/projects/:id`), arşivlide işlem yok.
- **Kişiler:** hesap sahipleri ve projelerdeki kişilerden ilk beşi, "Kişileri yönet" ile bugünkü `/accounts/:id/people`. Altında "Yeni kişi bir projeye davet edilerek eklenir" notu (16. karar).

Projeler listesi yüklüyse beklemeden çizilir; kişiler ayrı istekle gelir ve gelmezse yalnız o bölüm hata gösterir. Hesabın adını değiştirme bu işte yoktur: bugün veri tabanında bunun işlevi yok.

### 10. Davete giden yollar

| Kim | Yol |
| --- | --- |
| Davet eden | Proje menüsünde "Kişiler ve davet"; sayfada "Kişi davet et"; firma hesabı sayfasında projenin yanında "Kişi davet et" |
| Davet edilen | Gelen bağlantı; ilk girişte ve `/invite` sayfasında yapıştırma kutusu; seçim sayfasının altındaki bağlantı |

"Projedeki kişiler" başlığı menüyle aynı olsun diye "Kişiler ve davet" olur. Formun alanları ve kuralları değişmez.

### 11. Dar ekran (900 pikselin altı)

- Seçim çerçevesi: şerit aynı kalır, kişinin adı gizlenir (dairesi ve "Çıkış yap" kalır). Proje satırında kod ya da firma hesabı adın altına iner.
- Proje kabuğu: üstte tek satır; solda "Menü" düğmesi, yanında projenin adı, altında firma hesabı ve iş kolu.
- "Menü" bütün ekranı kaplayan paneli açar: aynı öğeler, aynı sıra, 44 piksel. Bir öğe seçilince, Esc ile ya da kapatma düğmesiyle kapanır; odak panelde kalır, kapanınca düğmeye döner; arkadaki sayfa kaymaz. Telefonun geri düğmesi paneli kapatır, sayfadan çıkarmaz.
- Kişi ve "Çıkış yap" panelin altındadır.
- 320 pikselde yatay kaydırma yoktur (karar 0015 §6). Kayıt tablosunun telefondaki hali İş 6'nın konusudur.

### 12. Hız (karar 0009)

| Hareket | Hedef | Nasıl |
| --- | --- | --- |
| Menü ve proje değiştirici açılması, modül seçince başlığın değişmesi | 0,2 sn | Proje bir kez okunur; modüller arasında gezerken istek atılmaz |
| Seçim sayfasından projeye giriş, projeden projeye geçiş | 1 sn | Tek istek; `menu` onun içindedir |
| Site ilk açılışı | 2,5 sn | Proje kabuğunun kodu ayrı parça olarak yüklenebilir; ölçüm gerektirirse yapılır |

`GET /api/projects/:projectId`, hazır üç paket kuruluyken beş çalıştırmanın ortancasında 200 ms'nin altında kalır; `menu` eklenmeden önceki ve sonraki süre parçanın notuna yazılır. Seçim sayfası 20 hesap ve 200'er projelik uydurma listeyle de ölçülür (karar 0011 §7).

## Karar 0015, 0002 ve `docs/07` ile çelişenler

| Yazan | Yeni kural |
| --- | --- |
| 0015 §4: geniş ekranda her sayfada 228 piksellik sol menü; menüde "Projelerim" | Sol menü yalnız projenin içinde. Seçim çerçevesinde üst şerit vardır |
| 0015 §4 ve `docs/07`: üst çubuk yoktur | Projenin içinde hâlâ yoktur. Seçim çerçevesindeki şerit gezinme taşımaz |
| 0015 §4: form ve okuma sayfaları sola yaslanır | Seçim çerçevesinde ortalıdır (solda menü olmadığı için boşluk tek yana yığılırdı); proje kabuğunda sola yaslı kalır |
| 0015 §3: menü öğesi 44 | Proje menüsünde fareyle 36, dokunmatikte 44 |
| 0015 §3: menü öğelerinde etkin **simge** hardal | Modülde simge yok; hardal çubuk |
| 0015 §4: dar ekranda kişi ve "Çıkış yap" şeritte kalır | Proje kabuğunda "Menü" panelinin altına iner |
| 0015 §5: proje satırı saat dilimi taşır; "Yeni proje" kart başlığında tek düğme | Saat dilimi satırdan çıkar; başlığa "Firma hesabı" gelir |
| 0002 §7 ve `docs/07`: sol menüde yalnız modüller | Modüllerin altında, çizgiyle ayrılmış projenin yönetimi (üç öğe) |
| `docs/07`: menünün altında bildirimler ve ayarlar | Ayarlar "Proje ayarları" olur; bildirimler kendi işiyle gelir, yeri şimdi çizilmez |
| `docs/07`: "disiplin seçici" | Ekranda "İş kolu" yazar. Tanımdaki ve koddaki ad (`discipline`) değişmez |
| 13. karar: yalnız "firma" denmez | Tek istisna, proje sahibinin onayladığı "Firmamın projeleri" başlığıdır. Her yerde "Firma hesabı" kalır |
| 36. karar: sınırda "destek ile iletişime geçin" denmez, çünkü yolu yok | İleti yeniden bize yönlendirir, çünkü artık ikinci hesabı biz açıyoruz (§8) |

Bu dosya onaylanınca 0015 §4 ve `docs/07` "Gezinme kuralı" aynı işte güncellenir. `docs/sozluk.md` "İş kolu" satırını alır.

## Kabul ölçütleri

- [ ] Eski adreslerin hepsi (`/`, `/accounts/new`, `/accounts/:id/projects/new`, `/accounts/:id/people`, `/projects/:id`, `/projects/:id/people`, `/invite`) çalışır; girişten sonra `next` ile bunlara dönülür.
- [ ] Projesi, hesabı ya da ikisi olmayan, yalnız davetli olan, birden çok hesabı olan kişinin her birinde §3 tablosundaki içerik çıkar.
- [ ] Menüde her hazır rol için yalnız o role açık modüller vardır; kapalı modülün adı cevapta hiç geçmez. Rolsüz hesap sahibi hepsini görür.
- [ ] Uydurma bir tanımdaki uydurma modül (kodun hiç bilmediği adla) menüde doğru yerde çıkar ve sayfası açılır. Motor ve web kodunda hazır paketlerin modül adı geçmez.
- [ ] İki `discipline` paketi olan uydurma tanımda iş kolu değişince üst grup değişir, "Ortak" kalır; tek pakette değiştirici düğme değildir.
- [ ] Ekranı olmayan görünüm "hazırlanıyor" der; sayfada tablo, satır ya da yazma düğmesi yoktur.
- [ ] Bir firma hesabı açan kişi ikincisini açamaz ve ne yapacağını okur; aynı anda gelen iki istekten biri geçer. Üç hesabı olan kişi üçünü de görür ve kullanır.
- [ ] Davetli kişi, bağlantıyı yapıştırarak daveti açar; anahtar adreste, geçmişte ve günlükte görünmez (`e2e/src/key-traces.ts`).
- [ ] Hesap sahibi seçim sayfasından en çok üç tıklamayla davet formuna ulaşır.
- [ ] Telefon genişliğinde menü yalnız klavyeyle açılır, gezilir ve kapanır; odak kaybolmaz. 320 pikselde yatay kaydırma yoktur.
- [ ] §12'deki süreler ölçülmüş ve yazılmıştır.

## Parçalar ve sırası

Her parça kendi dalında biter. "Sıkı" olanda yetki ya da veri kuralı vardır: tasarım denetimi, tarafsız denetim ve düzeltmenin yeniden denetimi eksiksiz sürer. Ötekilerde tam test ve denetim parça sonunda bir kez yapılır (51. karar).

| Sıra | Parça | İçerik | Denetim | Göç |
| --- | --- | --- | --- | --- |
| 1 | **2-1 Bir firma hesabı** | Sınır 1, `canCreateAccount`, ileti | Sıkı | Var |
| 1 | **2-2 Menünün verisi** | `libs/engine` menü işlevi, `menu` alanı, her rol için test, hız ölçümü | Sıkı | Yok |
| 2 | **2-3 Seçim sayfası** | Seçim çerçevesi, iki bölüm, durumlar; proje sayfaları bu parçada bugünkü haliyle kalır | Olağan | Yok |
| 3 | **2-4 Proje kabuğu** | Sol menü, yeni adresler, modül sayfası ve "hazırlanıyor", proje ayarları, arşiv şeridi | Olağan | Yok |
| 4 | **2-5 Değiştirici ve dar ekran** | Proje ve iş kolu değiştirici, telefonda menü paneli | Olağan | Yok |
| 5 | **2-6 İlk giriş ve davet yolları** | İki yol, yapıştırma kutusu, `/people/invite` | Olağan; anahtara dokunan bölüm sıkı | Yok |
| 6 | **2-7 Firma hesabı sayfası** | `/accounts/:id` | Olağan | Yok |

- 2-1 ve 2-2 birbirini beklemez. 2-3, 2-1'i; 2-4, 2-2'yi bekler.
- 2-4 ile 2-5 arasında dar ekran bugünkü üst şeridi kullanır ve modüller orada kaydırılan bir satırdır; ikisi ana koda peş peşe alınır.
- "Roller" öğesi ekranı gelmeden (4-7) çizilmez.
- Sonra İş 5 (kayıt çekirdeği; önce 4-4c biter), İş 6 (tablo) ve İş 7. Görünen parçalar öne alındı, çünkü İş 5'in ekranda sonucu yoktur.
- Hak sayısı tasarımı (§8) ayrı karar kaydıdır; bu parçaları bekletmez.

**Deneme senaryosu (2-7'den sonra):** yeni bir kişiyle kaydolun, "Şirketim için başlatıyorum" ile hesabı ve projeyi açın; menüde modülleri, sonra "Kişiler ve davet"i bulun. Gizli pencerede ikinci kişiyle "Davet bekliyorum"dan bağlantıyı yapıştırın. İkinci bir firma hesabı açmayı deneyin: açılmamalı ve nedeni yazmalı.

## Açık saha soruları

`docs/acik-kararlar.md` içinde 7, 8 ve 9.

1. **Tek projesi olan kişi:** seçim sayfasını görsün (A, öneri) ya da doğrudan projeye girsin (B).
2. **Projeye girince ilk açılan sayfa:** menüdeki ilk hazır ekran (A, öneri) ya da kişinin o projede en son açtığı sayfa (B).
3. **"Kaynakçı ve WPS" ile "Kaynakçı testi"nin yeri:** "Ortak" altında (A, öneri) ya da Boru'nun modülleri arasında (B). B seçilirse şemaya, modülün hangi iş kolunda gösterileceğini söyleyen bir alan gerekir; paketlerin yeni sürümüyle (4-1b) birlikte çıkar.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Seçim sayfasında da sol menü, içinde projeler | Proje sahibi menünün projenin içinde olmasını istedi; iki menü birbirine benzerdi |
| Girişten sonra son projeyi açmak | Hangi firmada ve projede olduğunu seçerek girmesi istendi |
| Menüyü ekranda, ham tanımdan ve `permissions` listesinden kurmak | Tanımın tamamı her kişiye giderdi, kapalı modüllerin adı da görünürdü |
| Ayrı `GET .../menu` uç noktası | Projeye girişte ikinci istek; ikisi arasında rol değişirse çelişirlerdi |
| Ekranı olmayan modülü menüde gizlemek | Bugün menü boş kalırdı; kişi kurduğu paketin ne getirdiğini göremezdi |
| Ekranı olmayan modülde örnek satır göstermek | Gerçek kayıt sanılır |
| Bekleyen davetleri e-postaya göre listelemek | E-posta doğrulanmıyor; başkasının daveti görünürdü (§4) |
| Sınırda ortak sahipliği de saymak | İkinci sahip eklemeyi ve sahiplik devrini bozardı (§8) |
| Fazla hesapları kapatmak ya da birleştirmek | Kimse bir şey kaybetmez kuralı (17. ve 50. karar) |
| Telefonda altta sabit sekme çubuğu | En çok beş öğe taşır; modül sayısı tanıma bağlıdır ve on dörde çıkar |
| Şemaya modül simgesi eklemek | Bugün gerek yok; istenirse paketlerin bir sonraki sürümünde isteğe bağlı alan olur |

## Bu işte olmayanlar

Firma hesabının adını değiştirme, projeyi arşivleme, bildirimler, bekleyen davet listesi, hak sayısı ve izin düzeneği, e-posta gönderme, modül simgesi.
