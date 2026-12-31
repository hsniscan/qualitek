# 0017: Seçim sayfası, proje kabuğu ve firma hesabının sayfası

Durum: **iki tasarım denetiminden geçti, proje sahibi ekranları onayladı** (22 Aralık 2026). Parça 2-1 ile 2-4 arası kodlandı (23 Aralık 2026) ve tarafsız denetimden geçti; 2-5 kodlandı (23 Aralık 2026), tarafsız denetimi bekliyor. İş kararları `docs/acik-kararlar.md` içinde 47 ile 54'tür. Denetimlerin bulguları ilgili bölümlere işlendi.

Onaylanan resimlerde iş kolu tek iken de açılır liste çizilidir; o çizim iki iş kollu hali gösterir. Tek iş kolunda kural §5'tedir: yalnız adı yazar.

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
| **Seçim çerçevesi** | `/`, `/accounts/...`, girişli `/invite`, "proje bulunamadı" | Üstte tek lacivert şerit: ürün adı, kişi, "Çıkış yap". Sol menü yoktur. İçerik en çok 960 piksel ve ortalıdır |
| **Proje kabuğu** | `/projects/:projectId` ve altı | Solda projenin menüsü, sağda sayfa |

Menüde "Projelerim" öğesi kalmaz. Seçim sayfasına proje değiştiricideki "Bütün projelerim" ve ürün adı götürür.

**Proje okunurken ve okunamazken** kabuk yerinde durur: menüde ürün adı, "Bütün projelerim", kişi ve "Çıkış yap" vardır, modüllerin yeri okunurken yer tutucudur. Okunamazsa sayfada hata ve "Yeniden dene" görünür. Proje yoksa (404) ya da adresteki kimlik bozuksa kabuk çizilmez; bugünkü "proje bulunamadı" iletisi seçim çerçevesinde çıkar.

### 2. Adresler

Bugünkü adreslerin hepsi yaşar ve aynı işi görür. Yeniler:

| Adres | Sayfa |
| --- | --- |
| `/accounts/:accountId` | Firma hesabının sayfası |
| `/projects/:projectId/m/:moduleId` | Modül; ekranı hazır ilk sekmesi, yoksa ilk sekmesi |
| `/projects/:projectId/m/:moduleId/:viewId` | Modülün bir sekmesi |
| `/projects/:projectId/settings` | Proje ayarları: bugün proje sayfasında duran bilgiler, kurulu paketler, "Kurulumu geri al" |
| `/projects/:projectId/roles` | "Roller" ekranı (İş 4, parça 4-7 ile gelir) |
| `/projects/:projectId/people/invite` | "Kişiler ve davet", davet formu açık |

- Araya `m` girer, çünkü modül kimlikleri tanımdan gelir ve bir gün `people` ya da `settings` adında bir modül olabilir.
- `/projects/:projectId` bir giriş adresidir. Kurulum bekliyorsa kurulum ekranını gösterir. Kuruluysa menüdeki **ekranı hazır ilk modüle** geçer (53. karar; `replace`, geri düğmesi seçim sayfasına döner). Hazır ekran ya da açık modül yoksa proje ayarlarına geçer. Kod bir modülün adını bilmez: bugün herkes için proje ayarları açılır; İş 6'dan sonra çoğu rolde Weld log, NDT firmasında NDT, devreye almada Test paketleri; gösterge panelleri gelince Özet.
- **Kurulumdan sonra** kurulumu yapan ekran (kurulum ekranı ya da yeni proje formu) kişiyi `replace` ile `/projects/:id/settings` adresine götürür. Orada "Paketler kuruldu. Projenin bölümleri menüde." yazar ve odak "Kurulu paketler" başlığına gider. İleti bellekte taşınır, adrese ve geçmişe yazılmaz. Kurulum yarıda kalırsa bugünkü gibi `/projects/:id` nedeni gösterir.
- **Kurulum geri alınınca** `replace` ile `/projects/:id`'ye geçilir; kurulum ekranında "Kurulum geri alındı" yazar, odak başlığına gider. Kurulumsuz projede `/m/...` ve `/roles` `/projects/:id`'ye döner; `/settings` ve `/people` açık kalır.
- **`/people/invite`** formu açık gösterir; ayrı bir sayfa değildir, `/people` ile aynı sayfa anahtarını paylaşır. Yoksa bir kez gösterilen davet bağlantısı adres değişince kaybolurdu. Form kapatılınca ve davet oluşunca `replace` ile `/people`'a geçilir. Arşivli ya da kurulumsuz projede form açılmaz, bugünkü neden yazılır. Kişi listesini göremeyen kişi `/people`'daki ret iletisini görür.
- Var olmayan ya da kişiye kapalı modül ve sekme aynı cevabı verir: "Bu bölüm bulunamadı ya da bu bölüme erişiminiz yok." Menü yerinde kalır.
- Yönlendirme kitaplığı eklenmez. Karar 0011 bunu kabuk işine bırakmıştı; adres sayısı on beştir ve proje verisini kabuk bir kez okur, bugünkü desen tablosu yeter.

### 3. Seçim sayfası (`/`)

- Başlık "Projelerim" kalır (27. karar). İki bölüm vardır: **Firmamın projeleri** (hesaptaki rolü `owner`) ve **Davet edildiğim projeler** (geri kalanlar). Boş bölüm çizilmez.
- Firmamın projeleri: hesap başına bir kart. Başlığında hesabın adı, "Hesap sahibi", "Firma hesabı" ve "Yeni proje".
- Davet edildiğim projeler: tek kart; satırda projenin adının yanında onu açan firma hesabı yazar.
- Satır proje adı, kodu (davetlide firma hesabı) ve durumdan oluşur. Saat dilimi satırdan çıkar, proje ayarlarında durur: proje seçerken işe yaramaz.
- Altta "Yeni bir davet mi bekliyorsunuz? Davet bağlantısını aç" bağlantısı `/invite` adresine gider.
- Onun yanında, `canCreateAccount` doğruysa kısa "Kendi şirketiniz için firma hesabı açın" bağlantısı, değilse §8'deki açıklama durur. Üstteki "Firma hesabı oluştur" düğmesi kalkar. (Kodda kısa açıklamanın sonunda "Ayrıntı" durur; `/accounts/new` sayfasındaki uzun açıklamaya götürür.)
- En altta bugünkü kapalı "Sistem durumu" başlığı kalır.
- Projesi ondan çok olana arama kutusu çıkar; süzme tarayıcıda yapılır. (Kodda projenin adı, kodu ve firma hesabı aranır, sözcüklerin sırası önemsizdir; arşivlenenler sayıya girer ve ararken kendi satırlarında, etiketiyle görünür.)

**Durumlar:**

| Durum | Ne görünür |
| --- | --- |
| Hiç hesap ve proje yok (ilk giriş) | İki yol (§4) |
| Firma hesabı var, projesi yok | Hesap kartı, "Bu firma hesabında henüz proje yok" ve "Yeni proje" |
| Yalnız davetli | Yalnız "Davet edildiğim projeler" |
| Tek proje | Yine seçim sayfası (52. karar) |
| Kurulum bekleyen proje | "Kurulum bekliyor" etiketi. Girince menüde modül yerine "Projenin bölümleri, hazır paket kurulunca gelir" yazar. Hesap sahibi paketleri seçer, öteki kişi "Hesap sahibinin hazır paketleri kurması bekleniyor" okur |
| Arşivli proje | Kartın sonunda kapalı "Arşivlenen projeler (n)" başlığında. Girilebilir; menü aynıdır, sayfanın üstünde "Bu proje arşivlendi; kayıtlar okunur, değiştirilemez" şeridi durur. Yazma düğmeleri `project.status` ile gizlenir, çünkü `permissions` projenin durumunu taşımaz (karar 0014 §15) |
| Askıdaki ya da kapalı firma hesabı | Sahibine bugünkü gibi: etiket ve "projeleri gösterilmiyor". Davetliye sunucu bu hesabı hiç göndermez; projesi listeden düşer (2-3 notları) |
| Birden çok firma hesabının sahibi | Hesap başına bir kart, hepsi "Firmamın projeleri" altında |

Davetle gelen kişi daveti kabul edince bugünkü gibi doğrudan projesine girer; seçim sayfasından geçmez.

### 4. İlk giriş: iki yol

"Hoş geldiniz. Nasıl başlıyorsunuz?" başlığı altında iki kart:

1. **Şirketim için başlatıyorum.** Üç adımlı kısa açıklama ve "Firma hesabı oluştur" düğmesi (`/accounts/new`). `canCreateAccount` yanlışsa (§8) düğme yoktur; kart nedenini yazar: "Yeni bir firma hesabı açamıyorsunuz." ve altında §8'deki açıklama. Bu, kendi açtığı hesaptan çıkarılan kişinin (29. karar) halidir: listesi boştur, hakkı da yoktur.
2. **Davet bekliyorum.** Kişinin kendi e-posta adresi ve "Kopyala" (davet bu adrese yapılmazsa kabul edilemez); altında gelen bağlantıyı yapıştırma kutusu ve "Daveti aç".

Seçim saklanmaz ve ötekini kapatmaz; sayfa yalnız kişinin hesabı ya da projesi olana kadar görünür. Aynı ikinci kart anahtarsız ya da eksik bağlantıyla açılan `/invite` sayfasında da durur; oturum yoksa yalnız yapıştırma kutusu vardır.

**Program bekleyen davetleri kendiliğinden listelemez.** E-posta adresi doğrulanmıyor (karar 0013 §5); başkasının adresiyle kaydolan biri o kişinin davetini, projenin ve firmanın adını görürdü. Liste, e-posta doğrulamasıyla birlikte yeniden ele alınır.

**Yapıştırılan bağlantı.** Anahtar bugün `invite-link.ts` dışına yalnız `useInviteLink()` ile çıkar. Kutu onu bir giriş alanına koyduğu için kurallar şunlardır:

Kodlanırken iki kural sıkılaştı (2-5): başka sitenin bağlantısı hiç kabul edilmez ve yapıştırılan anahtar sekmenin deposuna da yazılmaz.

- **Tek işlev.** Ayrıştırma ve saklama `invite-link.ts` içindeki `openPasted(text): boolean` işlevindedir; kutu metni ona verir ve sonuçtan başka bir şey tutmaz.
- **Ayrıştırma.** Metinde bu sitenin davet bağlantısı aranır: sitenin adresi (`window.location`; başındaki `http://` ya da `https://` yazılmamış olabilir), hemen ardından `/invite` ve `#`, `%23` ya da `%2523` (genel hali `%(25)*23`), sonra arkasında başka anahtar karakteri (`A-Za-z0-9_-`) olmayan 43 karakter. İlk uyan alınır. 20.000 karakterden uzun metne bakılmaz. Böylece çevresindeki boşluk, satır sonu, nokta, `<…>` ya da "Merhaba, davetiniz: …" gibi sözler sorun olmaz. Yalnız anahtarın kendisi, kısa kalan ya da ortasından bölünmüş bağlantı kabul edilmez.
- **Adres yalnız tanınır, açılmaz.** Başka sitenin, başka kapının (port) ve adı bizimkine benzeyen sitenin bağlantısı kabul edilmez; kişi nedenini kutunun altında okur ve hiçbir yere istek gitmez. E-posta güvenlik hizmetinin sardığı bağlantı (`https://denetim…/?url=…`) içinde bizim adresimiz tam geçiyorsa kabul edilir; dıştaki adrese gidilmez.
- **Alan** çok satırlıdır (`textarea`; boşken tek satırdır, metinle beş satıra kadar uzar): tek satırlık alan yapıştırılan iletinin satırlarını birleştirir, sonraki sözcük anahtara yapışırdı. React durumunda tutulmaz (`ref`), `name` taşımaz, bir `<form>` içinde durmaz (Enter tuşu düğmeyle aynı işlevi çağırır), `autocomplete="off"`, `autocapitalize="off"` ve `spellcheck={false}` taşır. `name` olsaydı betik hatasında form gönderimi anahtarı adrese ve günlüğe yazardı; öteki üçü olmadan tarayıcı değeri form geçmişine ya da dış yazım denetimine verebilirdi.
- **Bulununca** önce kutu boşaltılır, sonra anahtar yalnız bellekte tutulur, sekmedeki eski anahtar silinir ve `/invite` açılır. Girişe ya da kayda gidip dönmek anahtarı yitirmez; davet sayfası dışında çıkış yapmak ya da sekmedeki kişinin değişmesi siler (karar 0013 §6 madde 5); sayfayı yenileyen kişi bağlantıyı yeniden yapıştırır. (Tıklanan bağlantının anahtarı karar 0013 §6'daki gibi `sessionStorage` içinde bekler; onu yeniden yapıştıracak bir metin kişinin elinde olmayabilir.)
- **Bulunamazsa** kutunun altında "Burada bu sitenin davet bağlantısı yok ya da bağlantı eksik…" yazar (ileti yapıştırılan metni yinelemez); kutu boşalmaz ve sekmede saklı önceki anahtar silinmez. (Adresten gelen eksik bağlantının önceki anahtarı silmesi bugünkü gibi kalır.)
- **İz testi.** `e2e/src/key-traces.ts` bakılan yerlere "sayfadaki bir alan"ı ekler: bütün `input` ve `textarea` değerleri okunur. Kutudan açılan davette anahtar bu yerlerin hiçbirinde yoktur; tıklanan bağlantıda kabul edilene kadar yalnız `sessionStorage` içindedir. Davet edenin ekranında bağlantı bir kez gösterilirken tek yer o salt okunur alandır; sayfa yenilenince hiçbir yerde kalmaz.

### 5. Projenin menüsü

Yukarıdan aşağı:

1. Ürün adı.
2. **Proje değiştirici:** projenin ve firma hesabının adı. Basınca projeler iki grupta listelenir, onundan çoksa arama çıkar, en altta "Bütün projelerim" durur. Seçilen projenin giriş adresine gidilir.
3. **İş kolu:** kurulu ve kişiye en az bir modülü açık `discipline` paketleri. Hiç yoksa satır çizilmez (örneğin yalnız "Ortak" ve "Kaynak" kurulu proje). Bir taneyse yalnız adı yazar, düğme değildir; iki ya da daha çoksa açılır liste olur.
4. **Seçili iş kolunun modülleri**, `order` sırasıyla.
5. **"Ortak"** başlığı ve `shared` paketlerin modülleri. Kişiye açık ortak modül yoksa başlık da yoktur. "Kaynakçı ve WPS" ile "Kaynakçı testi" burada durur (54. karar), çünkü "Kaynak" paketi `shared` türündedir; kodda ayrı kural yoktur.
6. Çizgi, sonra projenin yönetimi: "Kişiler ve davet", "Roller", "Proje ayarları".
7. Kişinin dairesi ve adı (e-postası `title` içinde), yanında "Çıkış yap" simgesi (`aria-label` ve `title` ile).

**Açık modül yoksa** 4 ile 5'in yerinde "Bu projede size açık bir bölüm yok. Hesap sahibine ya da proje yöneticisine yazın." yazar; aynı cümle, kişinin düştüğü proje ayarlarının başında da durur. Rolü olmayan üye, rolü kaldırılmış kişi ve tarafı seçilmemiş dış rol (45. karar) bu durumdadır.

Menü ekrana sığmazsa yalnız 4 ve 5 kayar; üst ve alt yerinde durur. Bunun için proje menüsünde öğe yüksekliği fareyle 34 ("Son işlemler" gelince 36 iken 34 oldu, 31 Aralık 2026), dokunmatikte 44 pikseldir: hazır paketlerin on dört modülü 900 piksellik ekrana kaydırmadan sığar. Dokunmatik ekranı olan dizüstünde birincil aygıt fare sayılır ve öğe 34 kalır; WCAG 2.5.8 alt sınırı (24) sağlanır, bu bilinen bir sınırdır.

**Pencere yüksekliği 640 pikselin altındaysa** (küçük dizüstünde büyütme, yatay tutulan telefon) bugünkü gibi bütün menü birlikte kayar; yoksa modüllere bir iki satırlık yer kalırdı. Telefondaki panel de bu kurala uyar.

Modül öğesinde simge yoktur. Tanım simge taşımaz; kodun modül adına göre simge seçmesi 1. kuralı bozardı. Etkin modül zemin rengi ve hardal çubukla gösterilir. Alttaki üç öğe programın sabit parçasıdır ve simgelidir.

**Seçili iş kolu açık modülden türer.** Açık modül bir iş kolununsa seçili olan odur. Ortak modülde ve yönetim sayfalarında son seçili iş kolu bellekten okunur; sayfa yenilenince ilk iş kolu seçilir. Listeden iş kolu seçmek o kolun ekranı hazır ilk modülüne, yoksa ilk modülüne götürür; bu olağan bir gezinmedir. Geri düğmesi bir iş kolunun modülüne dönerse iş kolu da geri gelir; ortak modüle ya da yönetim sayfasına dönerse son seçilen iş kolu kalır.

**Klavye.** Proje ve iş kolu listeleri açılır bağlantı listesidir (düğmede `aria-expanded`), seçim kutusu değildir. Esc kapatır ve odağı düğmeye döndürür; dışarı tıklamak ve odağın listeden çıkması da kapatır. Uzun ad kesilir, tam adı `title` ve erişilebilir ad taşır. Modül değişince odak yeni başlığa gider; aynı modülde **sekme değişince odak sekmede kalır**: sayfa anahtarı modüldür, sekme değil.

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
        "views": [
          { "id": "weld_log_grid", "type": "grid", "label": { "tr": "…", "en": "…" }, "description": { "tr": "…", "en": "…" } }
        ]
      }
    ]
  }
}
```

- `discipline`, ortak modülde `null` olur. Dizilerin sırası menünün sırasıdır: modüller `order` ile, `order` yazılmamışsa sonda, eşitlikte kimlikle; iş kolları bugünkü `packageList` sırasıyla (`project-view.ts`: katalog sırası, sonra kimlik).
- `description`, bölümün ne işe yaradığıdır (92. karar, `docs/03`); onu taşımayan paketle kurulmuş projede `null` olur, bölüm yine gösterilir.
- Ad, sıra, paket ve sekmeler tanımdan; hangi modülün açık olduğu tek yetki katmanından (`effectiveAccess`) gelir. Hesap `libs/engine` içinde tek işlevdedir ve İş 6'daki `viewDefinition` (karar 0014 §9) onu kullanır; ikinci bir süzgeç yazılmaz. Yoksa menüde görünen sekme açılınca "bulunamadı" derdi.
- Kişiye kapalı modülün adı cevapta geçmez. Modülün içinde bir sekme aşağıdaki tabloya göre gösterilir; sekmesi kalmayan modül de çıkar.
- `menu` ile `permissions.modules` aynı `Access` nesnesinden üretilir. `menu.modules` onun alt kümesidir; bugünkü paketlerin her hazır rolünde ikisi eşittir (denendi) ve test bunu denetler.
- Tanımsız projede `menu` hiç gönderilmez (`permissions` gibi); açık modülü olmayan kişide gönderilir ve `modules` boştur. Web alanı 2-5'ten beri zorunlu okur: kurulu projede eksikse cevap okunamamış sayılır.
- Tanımın menü parçası, derlenmiş yetkiyle birlikte sürüm kimliğine göre bellekte tutulur; her istekte tanım okunmaz.

**Sekme ne zaman gösterilir:**

| Görünüm | Koşul |
| --- | --- |
| `grid`, `queue`, `matrix` | Türü kişiye açık: `access.record(tür, 'read')`. Tür görünümün `record_type` değeri, yoksa iş akışının kayıt türüdür |
| `dashboard`, `scene` | Parçalarından (göstergenin `record_type`'ı) ya da katmanlarından (`target`) **en az birinin** türü kişiye bağlantıdan da olsa açık: `access.reference(tür)`. Burada `record` istenseydi "İşveren saha ve devreye alma" rolü 3D modülünü ve üç panelini yitirirdi: `weld` türünü bilerek modülsüz okur (karar 0014 §4) |
| Türü `step_event` olan görünüm ya da parça | `step_event` motorun yerleşik türüdür, yetki modelinde yoktur; yerine olayın iş akışının kayıt türü, görünümün kendi satırındaki soruyla sorulur. İş akışı `where` koşulunun kökünde ya da `all` içinde duran `workflow` değerinden (`is`, `in`) okunur; birden çoksa hepsinin türü açık olmalıdır |
| Öteki tipler, türü ya da iş akışı çözülemeyen görünüm | Gizlenir. Nedeni, tanım sürümü derlenirken bir kez `error` günlüğüne yazılır |

**Gizli alana dayanan süzgeç.** Kalıcı süzgecinde (`where`) kişinin süzemediği bir alan geçen tablo gösterilmez (karar 0014 §9): her yol `queryPath` ile sorulur, biri `null` ise ya da koşul yola çevrilemiyorsa (`related`) sekme çıkar. **`step_event` görünümünde `where` yolları sorulmaz, yalnız iş akışının durum alanı sorulur:** `workflow` ve `action` kaydın alanı değildir, sorulsaydı sekme herkesten silinirdi. Kuyrukta da durum alanı sorulur. Bugünkü paketlerde bu kuralın çıkardığı sekme yoktur (denendi); 4-1b'de NDT firmasına `visible_fields` gelince önem kazanır, bu yüzden uydurma tanımla sınanır.

Yolu olan her şey sorulur: `any`, `all` ve `not` içindekiler, alanın karşılaştırıldığı başka alan (`this.x`) ve bağlı kayıtta aranan (`each`; yol `bağ.alan` olur). Hiç kimsenin süzemeyeceği alan ya da kaydı olmayan bir değer (`source.x`) geçen sekme herkesten gizlenir ve günlüğe yazılır.

Bu kural panoları kapsamaz: göstergesinin süzgeci, kırılımı ya da iş akışının durum alanı gizli olan pano menüde adıyla görünür. Değeri göstermemek panoların işidir (Faz 2) ve onun kabulüne girer (`docs/bekleme-listesi.md`).

Alttaki öğeler cevapta bulunan alanlara bakar:

| Öğe | Koşul |
| --- | --- |
| Kişiler ve davet | `access.peopleLevel` dolu |
| Roller | `access.permissions.definition` `none` değil |
| Proje ayarları | Herkes. Bugün de her üye bu bilgileri görüyor; düğmeleri sunucunun dediği kadar açıktır |

**Menünün tazelenmesi.** Proje kaydı kabukta tek yerdedir ve sayfalar onu kullanır; bugün projeyi ayrıca okuyan kişi sayfası (`use-project-people.ts`) da ona bağlanır. Kayıt şu dört durumda sessizce yeniden okunur: sekmeye dönünce (oturum denetimiyle aynı anda), bir istek 403 ya da 404 alınca, kurulumdan ve geri almadan sonra, kişi kendi rolünü değiştirince. Yenileme sayfanın kendi isteğini yeniden başlatmaz; yoksa 403 alan sayfa sonsuz döngüye girerdi. Okuma ağ yüzünden düşerse ekrandaki kalır. 404 gelirse kabuk kapanır ve proje listesi `invalidate` edilir. Yalnız ret beklenseydi, modül sayfaları İş 6'ya kadar hiç istek atmadığı için projeden çıkarılan kişi eski menüyü sekmeyi kapatana kadar görürdü. Koruma her durumda sunucudadır.

### 7. Modül sayfası ve henüz olmayan ekran

Sayfanın üstünde modülün adı ve aynı satırda sekmeleri durur (`docs/07`, "Sayfa düzeni"). Sığmayan sekmeler "Diğer" düğmesine girer.

Kayıt tablosu İş 6 ile gelir. O güne kadar menü bütün açık modülleri **gösterir**, ama sayfada veri varmış gibi yapılmaz: "Bu ekran hazırlanıyor. “Weld log” projenizin kurulumunda var, ama programda ekranı henüz yok. Şimdilik burada kayıt görülemez ve girilemez." Örnek satır, boş tablo çerçevesi, tarih ya da çalışmayan düğme çizilmez.

Bu iletinin üstünde bölümün açıklaması açık durur (92. karar): kişi, ekran gelmeden orada ne olacağını okur. Önce açıklama, sonra ekranın durumu yazar. Açıklaması olmayan bölümde yalnız ileti vardır. Ekranı hazır olan bölümde açıklamanın yeri karar 0021'dedir.

Hangi görünüm **tipinin** (`grid`, `queue`, `dashboard`, `matrix`, `scene`) ekranı olduğunu web'deki tek liste söyler. İş 6 listeye `grid` ekleyince otuz kayıt tablosunun hepsi birden açılır; modül başına kod yazılmaz. Otuz birinci tablo ("Reddedilen muayeneler") kayıt değil `step_event` listeler ve satırlarını Faz 2'deki adımlar doldurur: menüde `type` değeri `events` gelir ve ekranı ayrı sayılır.

"Hazırlanıyor" ile "bu tabloda henüz kayıt yok" ayrı iletilerdir ve karıştırılmaz. Süzgeci muayene durumuna bakan tablo ("Kaynak gönder" gibi) Faz 2'ye kadar boş kalır; İş 6 orada nedenini yazar (`docs/05`, İş 6).

### 8. Kişi başına bir firma hesabı

- Sınır 3'ten 1'e iner. Yeni bir göç `app_account_create` işlevini **0011'deki** gövdesiyle (`0011_account_membership.sql`), yalnız sayısı değişerek yeniden tanımlar. Sınırı anlatan yerler 0010'u gösterir, ama geçerli gövde 0011'dedir; 0010'dan kopyalanırsa pasif üye yeniden `replayed` alırdı. Göç: `0025_one_account_per_user.sql`.
- **Sayılan şey değişmez:** kişinin **açtığı** hesaplar (`account.created_by`). Bir hesaba sonradan ortak sahip yapılmak sayılmaz ve engellenmez; yoksa ikinci sahip ekleme (15. karar) bozulurdu.
- **Fazlası olan bir şey kaybetmez.** Sınır yalnız yeni hesap açılırken okunur. İki ya da üç hesabı olan kişi hepsini kullanır, aynı kimlikli tekrar istek `replayed` alır, yalnız yenisini açamaz. Göç hiçbir satıra dokunmaz.
- `GET /api/projects` cevabına, `accounts` ile yan yana, `canCreateAccount` eklenir. Değeri yalnız okuyan ve kilit almayan yeni `app_account_can_create(p_token_hash)` işlevi verir. Sayı, iki işlevin ortak çağırdığı tek yardımcıda durur (`app_account_cap()`, `immutable`, uygulama rolüne kapalı). Ekran sayı bilmez. İzin kuralı (19. karar) gelince aynı alana bağlanır.
- Yanıt yalnız bir gösterimdir, kararı oluşturma işlevi kilit altında verir. **`/accounts/new`** listeyi açılışta bir kez sorar: değer yanlışsa form yerine açıklama görünür; liste okunamazsa form açılır, sunucu karar verir. Gönderim başladıktan sonra değer yeniden sorulmaz ve form kalkmaz: yanıtı kaybolan istek aynı kimlikle yinelenip `replayed` alabilmelidir. Yanıt kaybolunca (`network_error`, `unknown_error`) proje listesi de `invalidate` edilir; yoksa açılmış hesap ana sayfada görünmezdi. (Kodda her denemeden sonra yapılır: sınırda reddedilen ve cevap gelmeden sayfadan ayrılan kişinin listesi de eskidir.)
- **Açıklama:** "Bir kişi en çok bir firma hesabı açabilir; daha önce açtığınız hesap, artık içinde olmasanız da sayılır. Yeni bir hesap gerekiyorsa, örneğin ikinci bir şirketiniz için, biz açarız; bize yazın. Başka bir firma hesabının projesine davetle katılırsınız." `/accounts/new` sayfasında, hesabı ve projesi olmayan kişinin ana sayfasında ve sınırda reddedilen formda durur. Herkese aynı metindir: ekran hangi hesabı kişinin açtığını bilmez, açtığı hesaptan çıkarılan kişi de o hesabın sayıldığını okumalıdır. Hesabı olan kişi ana sayfada her girişte yalnız kısa halini görür: "Bir kişi en çok bir firma hesabı açabilir; yenisi gerekiyorsa bize yazın." "En çok bir" denir, çünkü "bir kişi bir firma hesabı açabilir" sınır değil izin gibi okunuyordu. Ekranda "firma hesabı" yazar, yalnız "firma" değil (13. karar). Yazılacak adres programda yoktur. Şirketin alan adıyla ayrı bir destek adresi olacaktır (68. karar, 23 Aralık 2026) ve onu proje sahibi açar; adres gelene kadar ekranda adres yazmaz, metin bugünkü haliyle kalır. Adres koda yazılmaz, bir ayardan okunur ve boşken hiçbir yerde boş bağlantı görünmez. İlk gerçek kullanıcıdan önce gerekir (`docs/bekleme-listesi.md`).

**Göçün değişmezleri ve testleri:**

- **Önce göç, sonra sunucu.** Yeni göç eski sunucuyla çalışır; yeni sunucu eski göçle `GET /api/projects`'i herkes için 500 yapar. Web alanı 2-1'de isteğe bağlı okur (yoksa doğru sayar), 2-3'te zorunlu yapar.
- 2-1 bugünkü ana sayfada "Firma hesabı oluştur" düğmesinin yerine, değer yanlışken açıklamanın kısa halini koyar (boş durumda uzun halini); 2-3 ve 2-5 onu yeni yerlerine taşır. Açıklama başlığın yanında değil, §3'teki gibi listenin altında durur.
- Yeni işlev oturum özeti aldığı için `db/tests/membership-inactive.test.ts` tablosuna ve `exposure.ts` izin listesine girer. O tablodaki "eski sahip yabancıyla aynı cevabı alır" kuralı burada **tasarım gereği tutmaz**: hesabı açıp çıkarılan kişi `false`, yabancı `true` alır, çünkü sayılan üyelik değil açmaktır. Test bu işlev için adıyla ve gerekçesiyle bir istisna taşır; kural öteki işlevlerde aynen kalır.
- Sınır 1 olunca güncellenecek testler (okuyarak sayıldı): `accounts-create.test.ts` içinde sekiz, `install-lock.test.ts` içinde bir; ikisi sınırdan 2 çıkarır ve eksi sayı üretir. İkinci hesap isteyen test onu yönetici bağlantısıyla ekler. Web'de `messages.test.ts` ileti metnini sabitler; hesap listesi örnekleri yeni alanı alır.

**Uygulandı (23 Aralık 2026, `0027_caps_per_person.sql`):** aşağıdaki hak sayısı artık vardır; `pnpm db:limits --email <adres> --accounts <sayı> --projects <sayı>` kişinin iki sınırını yönetici bağlantısıyla yazar, `--default` olağana (1 ve 10) döndürür; `app_account_cap` artık kişiyi parametre alır. 19. kararın izni (varsayılan 0) bununla gelmedi. Aşağıdaki iki paragraf bu göçten önceki durumu anlatır.

**İkinci hesabı "bizim açmamız" bugün mümkün değil:** yönetim ekranı ya da komutu yoktur, `app_account_create` yalnız kişinin kendi oturumuyla çalışır ve sınıra takılır. Gereken en küçük şey, kişi başına bir **hak sayısı** ve onu yalnız bizim, yönetici bağlantısıyla değiştirebildiğimiz bir komuttur. 50. karardaki "hesabını biz açarız" bu demektir: hakkı 2 yaparız, hesabı kişi kendisi açar. Aynı düzenek 19. kararı da karşılar (pilotta varsayılan hak 0, izin verilen kişide 1). Bu yüzden ikisi tek tasarımda, ayrı karar kaydıyla yazılır; güvenliği etkilediği için kodlanmadan önce denetlenir. En geç ilk gerçek kullanıcıdan önce.

O güne kadar çalışan yol: ikinci şirketten başka bir kişi hesabı açar, bizim kişiyi bir projeye davet eder ve hesap sahibi yapar.

**Bilinen sonuç:** hesabını başkasına devredip şirketten ayrılan kişi, açtığı hesap sayılmayı sürdürdüğü için yeni şirketi için kendisi hesap açamaz; hakkını biz artırırız. Sınır 3 iken bu seyrek görülürdü, 1 iken beklenen bir durumdur.

### 9. Firma hesabının sayfası (`/accounts/:accountId`)

Yalnız hesap sahibi açar (başkasına `/accounts/:id/people` gibi "bulunamadı ya da yetkiniz yok"). Hesabın adı ve durumu, altında iki bölüm:

- **Projeler:** "Yeni proje"; satırda ad, kod, durum ve bir işlem: kurulu projede "Kişi davet et" (`/projects/:id/people/invite`), kurulum bekleyende "Paketleri kur" (`/projects/:id`), arşivlide işlem yok.
- **Kişiler:** hesap sahipleri ve projelerdeki kişilerden ilk beşi, "Kişileri yönet" ile bugünkü `/accounts/:id/people`. Altında "Yeni kişi bir projeye davet edilerek eklenir" notu (16. karar).

Projeler listesi yüklüyse beklemeden çizilir; kişiler ayrı istekle gelir ve gelmezse yalnız o bölüm hata gösterir. Sunucu kişiler isteğine "bulunamadı" ya da "yetkiniz yok" derse sahiplik bitmiştir: bütün sayfa kapanır ve liste yeniden okunur. Hesabın adını değiştirme bu işte yoktur: bugün veri tabanında bunun işlevi yok.

### 10. Davete giden yollar

| Kim | Yol |
| --- | --- |
| Davet eden | Proje menüsünde "Kişiler ve davet"; sayfada "Kişi davet et"; firma hesabı sayfasında projenin yanında "Kişi davet et" |
| Davet edilen | Gelen bağlantı; ilk girişte ve `/invite` sayfasında yapıştırma kutusu; seçim sayfasının altındaki bağlantı |

"Projedeki kişiler" başlığı menüyle aynı olsun diye "Kişiler ve davet" olur. Formun alanları ve kuralları değişmez.

### 11. Dar ekran (900 pikselin altı)

- Seçim çerçevesi: şerit aynı kalır, kişinin adı gizlenir (dairesi ve "Çıkış yap" kalır). Proje satırında kod ya da firma hesabı adın altına iner.
- Proje kabuğu: üstte tek satır; solda "Menü" düğmesi, yanında projenin adı, altında firma hesabı ve iş kolu.
- "Menü" bütün ekranı kaplayan paneli açar: aynı öğeler, aynı sıra, 44 piksel. Bir öğe seçilince (açık sayfanın kendi öğesi de), adres değişince, Esc ile ya da kapatma düğmesiyle kapanır; odak panelde kalır, kapanınca düğmeye, yeni sayfaya geçilince başlığa gider; arkadaki sayfa kaymaz.
- **Panel geçmişe satır eklemez.** Telefonun geri düğmesi panel açıkken de önceki sayfaya götürür ve panel kapanır. "Geri düğmesi yalnız paneli kapatsın" sözü bu işten çıkarıldı (`docs/bekleme-listesi.md`): bugünkü yönlendirici aynı adreste ikinci bir geçmiş satırını bilmez, satır eklemek geçmişte boş adım bırakır ve Esc'teki eşzamansız `history.back()` gezinmeyle yarışırdı.
- Kişi ve "Çıkış yap" panelin altındadır.
- 320 pikselde yatay kaydırma yoktur (karar 0015 §6). Kayıt tablosunun telefondaki hali İş 6'nın konusudur.

### 12. Hız (karar 0009)

| Hareket | Hedef | Nasıl |
| --- | --- | --- |
| Menü ve proje değiştirici açılması, modül seçince başlığın değişmesi | 0,2 sn | Proje bir kez okunur; modüller arasında gezerken istek beklenmez. Doğrudan `/projects/...` açıldıysa proje listesi henüz okunmamıştır: değiştirici yine hemen açılır, liste yer tutucuyla gelir |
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
| 0015 §4: menünün altında kişinin adı, e-postası ve "Çıkış yap" yazısı | Proje kabuğunda e-posta `title` içindedir, "Çıkış yap" adı olan bir simgedir. Seçim çerçevesindeki şeritte yazı kalır |
| 0015 §4: dar ekranda kişi ve "Çıkış yap" şeritte kalır | Proje kabuğunda "Menü" panelinin altına iner |
| 0015 §5: proje satırı saat dilimi taşır; "Yeni proje" kart başlığında tek düğme | Saat dilimi satırdan çıkar; başlığa "Firma hesabı" gelir |
| 0002 §7 ve `docs/07`: sol menüde yalnız modüller | Modüllerin altında, çizgiyle ayrılmış projenin yönetimi (üç öğe) |
| 0013 §13: "Davet et" düğmesi, "Projedeki kişiler" başlığı | "Kişi davet et" ve "Kişiler ve davet" |
| `docs/07`: menünün altında bildirimler ve ayarlar | Ayarlar "Proje ayarları" olur; bildirimler kendi işiyle gelir, yeri şimdi çizilmez |
| `docs/07`: "disiplin seçici" | Ekranda "İş kolu" yazar. Tanımdaki ve koddaki ad (`discipline`) değişmez |
| 13. karar: yalnız "firma" denmez | Tek istisna, proje sahibinin onayladığı "Firmamın projeleri" başlığıdır. Her yerde "Firma hesabı" kalır |
| 36. karar: sınırda "destek ile iletişime geçin" denmez, çünkü yolu yok | İleti yeniden bize yönlendirir, çünkü artık ikinci hesabı biz açıyoruz (§8) |

**Güncellenecek dokümanlar.** Her parça kendi satırını kodla birlikte günceller; o güne kadar bu dosya öncelidir.

| Parça | Doküman |
| --- | --- |
| 2-1 | `CLAUDE.md` ("kişi başına 3 firma hesabı"), karar 0011 §1, §5, §6, §7 ve "Sonradan karara bağlananlar" 4, `docs/04` (`app_account_create`, yeni işlev), `db/migrations/README.md` |
| 2-2 | Karar 0014 §15 (`menu`) |
| 2-3 | Karar 0015 §4 ve §5, karar 0011 §7 |
| 2-4 | Karar 0015 §3 ve §4, `docs/07` "Gezinme kuralı", karar 0002 §7, karar 0013 §13 (başlık), `docs/sozluk.md` ("İş kolu") |
| 2-5 | Karar 0013 §5, §6 ve §13 (yapıştırma kutusu, "Kişi davet et") |

## Kabul ölçütleri

- [x] (2-3 ve 2-4) Eski adreslerin hepsi (`/`, `/accounts/new`, `/accounts/:id/projects/new`, `/accounts/:id/people`, `/projects/:id`, `/projects/:id/people`, `/invite`) çalışır; girişten sonra `next` ile bunlara dönülür.
- [x] (2-3 ve 2-5) Projesi, hesabı ya da ikisi olmayan, yalnız davetli olan, birden çok hesabı olan kişinin her birinde §3 tablosundaki içerik çıkar.
- [x] (2-2) Menüde her hazır rol için yalnız o role açık modüller vardır; kapalı modülün adı cevapta hiç geçmez. Rolsüz hesap sahibi hepsini görür.
- [x] (2-2) §6 tablosunun her satırı sınanır: gösterge paneli ve 3D sahne en az bir parçası açıkken görünür, hiçbiri açık değilken görünmez (hazır paketlerde NDT firmasında "Ceza özeti" yoktur); "Reddedilen muayeneler" kaynağı okuyan ve modülü olan rolde vardır; çözülemeyen görünüm gizlenir ve günlüğe yazılır; süzgeci gizli alana dayanan tablo uydurma tanımda çıkmaz.
- [x] (2-4) Rolsüz üye menünün yerinde ne yapacağını okur ve proje ayarlarına düşer.
- [x] (2-4; `apps/web/src/rule-one.test.ts` web kodunda hazır paketlerin kimliklerini arar) Uydurma bir tanımdaki uydurma modül (kodun hiç bilmediği adla) menüde doğru yerde çıkar ve sayfası açılır. Motor ve web kodunda hazır paketlerin modül adı geçmez.
- [x] (2-4) İki `discipline` paketi olan uydurma tanımda bir iş kolunun modülündeyken ötekisi seçilince o kolun ilk modülü açılır, üst grup değişir, "Ortak" kalır; geri düğmesi ikisini de geri alır. Tek pakette değiştirici düğme değildir, hiç yoksa satır çizilmez.
- [x] (2-4) Ekranı olmayan görünüm "hazırlanıyor" der; sayfada tablo, satır ya da yazma düğmesi yoktur.
- [x] (2-1 ve 2-5) Bir firma hesabı açan kişi ikincisini açamaz ve ne yapacağını okur; aynı anda gelen iki istekten biri geçer. Üç hesabı olan kişi üçünü de görür ve kullanır. Kendi açtığı hesaptan çıkarılan kişi açık bir form değil, nedenini görür. Yanıtı kaybolan açma isteği yinelenince hesap bir kez açılır.
- [x] (2-4) Kurulum ve geri alma bitince kişi sonucu okur ve odak kaybolmaz; kurulumsuz projede modül adresi kurulum ekranına döner.
- [x] (2-4) Projeden çıkarılan kişi sekmeye dönünce menü kapanır; rolü değişen kişinin menüsü sekmeye dönünce düzelir.
- [x] (2-5) Davetli kişi, bağlantıyı yapıştırarak daveti açar (çevresinde söz, boşluk ya da nokta varken ve `%23`'lü bağlantıyla da); anahtar adreste, geçmişte, günlükte ve sayfadaki hiçbir alanda kalmaz (`e2e/src/key-traces.ts`). Yanlış metin kutuyu boşaltmaz, saklı anahtarı silmez.
- [x] (2-5'ten beri iki tıklama: "Firma hesabı", projenin yanında "Kişi davet et") Hesap sahibi seçim sayfasından en çok üç tıklamayla davet formuna ulaşır.
- [x] (2-4) Telefon genişliğinde menü yalnız klavyeyle açılır, gezilir ve kapanır; odak kaybolmaz. 320 pikselde yatay kaydırma yoktur.
- [x] (2-4) 960×470 ve 932×430 pencerede her menü öğesine kaydırarak ve klavyeyle ulaşılır; odaklanan öğe görünür.
- [x] (2-2, 2-3 ve 2-4'ün notları) §12'deki süreler ölçülmüş ve yazılmıştır.

## Parçalar ve sırası

Her parça kendi dalında biter. "Sıkı" olanda yetki ya da veri kuralı vardır: tasarım denetimi, tarafsız denetim ve düzeltmenin yeniden denetimi eksiksiz sürer. Ötekilerde tam test ve denetim parça sonunda bir kez yapılır (51. karar).

| Sıra | Parça | İçerik | Denetim | Göç |
| --- | --- | --- | --- | --- |
| 1 | **2-1 Bir firma hesabı** (kodlandı) | Sınır 1, `canCreateAccount`, ileti, `/accounts/new`'ün kapalı hali (§8) | Sıkı | Var |
| 1 | **2-2 Menünün verisi** | `libs/engine` menü işlevi, `menu` alanı, her rol için test, hız ölçümü (§6) | Sıkı | Yok |
| 2 | **2-3 Seçim sayfası ve firma hesabı sayfası** (kodlandı) | Seçim çerçevesi, iki bölüm, durumlar, `/accounts/:id` (§3, §9) | Olağan | Yok |
| 3 | **2-4 Proje kabuğu** (kodlandı) | Sol menü, yeni adresler, proje ve iş kolu değiştirici, telefon paneli, modül sayfası ve "hazırlanıyor", proje ayarları, tazeleme, arşiv şeridi (§2, §5, §7, §11) | Olağan | Yok |
| 4 | **2-5 İlk giriş ve davet yolları** (kodlandı) | İki yol, yapıştırma kutusu, `/people/invite` (§4, §10) | Olağan; anahtara dokunan bölüm sıkı | Yok |

- 2-1 ve 2-2 birbirini beklemez. 2-3, 2-1'i; 2-4, 2-2 ile 2-3'ü; 2-5, 2-4'ü bekler.
- **Bir parça ana koda alınınca kimse bir bağlantı yitirmez:**
  - 2-3'te kart başlığındaki "Kişiler" yerini "Firma hesabı"na bırakır; gittiği sayfa aynı parçada gelir ve "Kişileri yönet"i taşır. Proje sayfaları bugünkü kabukla ve bütün bağlantılarıyla kalır.
  - 2-5'e kadar hesabı ve projesi olmayan kişi bugünkü boş durumu görür; "Davet bağlantısını aç" ve iki yol çizilmez.
  - 2-4'te proje sayfasının "Kişiler" bağlantısı menüye taşınır; "Projeye dön" kalkar.
- 2-4 büyük gelirse değiştirici ayrılıp ikinci alınır; o arada menüde "Bütün projelerim" bağlantısı durur. Telefon paneli kabukla birlikte gelir: on dört modül kayan tek satırda durmaz.
- "Roller" öğesi ekranı gelmeden (4-7) çizilmez.
- Tarayıcı testlerinde değişecekler: `every-page.spec.ts` (`/projects/:id` ve kişi sayfasının başlığı), `setup.spec.ts` (kur, geri al, yeniden kur), `invitation.spec.ts` ("Kişiler", "Projeye dön", kart sayısı). Çoğu 2-4'tedir ve onun boyunu bunlar belirler. 2-5'te `key-traces.ts` alanlara da bakınca `invitation.spec.ts` içindeki ilk test değişir: bağlantı ekrandayken "hiçbir yer" yerine yalnız o alan beklenir.
- Sonra İş 5 (kayıt çekirdeği; önce 4-4c biter), İş 6 (tablo), hemen ardından "Tabloyu düzenle" (İş 6b; 55. karar), İş 7 ve 2. aşamanın sonunda "Firma kalıbı" (İş 7b; 56. karar). Bu ikisinin kapsamı `docs/05` içindedir, bu kararın konusu değildir. Görünen parçalar öne alındı, çünkü İş 5'in ekranda sonucu yoktur.
- Hak sayısı tasarımı (§8) ayrı karar kaydıdır; bu parçaları bekletmez.

**2-2'nin notları (23 Aralık 2026).** Kod: `libs/engine/src/access/menu.ts` (`menuOf`: kişinin menüsü), `menu-compile.ts` (tanım sürümü başına bir kez, `compileAccess` içinde), `menu-filter.ts` (süzgecin okuduğu yollar). Her hazır rolün beklenen menüsü elle yazılmıştır: `libs/engine/tests/ready-roles-menu.test.ts`.

| Rol | Modül / sekme |
| --- | --- |
| Hesap sahibi (rolsüz) | 14 / 50 |
| Proje yöneticisi, kalite mühendisi, kaynak mühendisi, imalat ve saha mühendisi, işveren kalite, salt okunur | 13 / 49 |
| İnspektör | 10 / 43 |
| Üçüncü taraf muayene | 8 / 28 |
| Taşeron kalite sorumlusu | 7 / 24 |
| İşveren saha ve devreye alma | 4 / 12 |
| NDT firması | 2 / 4 |
| Rolsüz üye; tarafı seçilmemiş dış rol | 0 / 0 |

Hız: `GET /api/projects/:projectId`, üç hazır paket kurulu, gerçek HTTP ve veri tabanı, eski ve yeni kod dönüşümlü dört tur; her turda beş isteğin ortancası (hedef 200 ms):

| Kim | Önce | Sonra | Sunucu açıldıktan sonraki ilk istek, önce ve sonra |
| --- | --- | --- | --- |
| Hesap sahibi | 11,5 ile 14,0 ms | 10,6 ile 11,7 ms | 40 ile 45 ms; 41 ile 46 ms |
| Taşeron | 7,6 ile 9,9 ms | 7,8 ile 9,2 ms | 26 ile 29 ms; 26 ile 28 ms |

Fark ölçüm gürültüsünün içindedir. Menünün kendisi istek başına yaklaşık 0,04 ms, sürüm başına (derlerken) 0,2 ms tutar; cevap hesap sahibinde 2,8 KB'tan 8,9 KB'a çıkar.

Tasarımın sustuğu yerlerde seçilen:

- Paketi `project.packages` içinde bulunmayan modül "Ortak" sayılır (`discipline: null`). Doğrulayıcı böyle bir tanımı zaten geçirmez.
- Başka modülün görünümünü gösteren sekme gizlenir ve günlüğe yazılır: adı kapalı bir modülü ele verebilirdi. Bunu da doğrulayıcı reddeder.
- Panonun ya da sahnenin çözülemeyen tek parçası sekmeyi kapatmaz, ama günlüğe yazılır; hiçbiri çözülemezse sekme de gizlenir ve yazılır.
- Adı olmayan modül ve sekme gizlenir ve günlüğe yazılır (`no_name`): web adsız parçayı okuyamaz ve proje sayfası bütünüyle açılmazdı. Doğrulayıcı böyle bir tanımı geçirmez; kural eski ya da elle bozulmuş tanım içindir.
- Matriste satır ve sütun alanı sorulmaz, yalnız tür sorulur (tablodaki gibi). Eksen alanı kişiye gizliyse matris menüde görünür; onu boş ya da kapalı çizmek matris ekranının işidir (`docs/bekleme-listesi.md`).
- Süzgecini hiç kimsenin soramayacağı tablo herkesten gizlenir ve günlüğe yazılır (`unreadable_filter`): bilinmeyen alan, başka kayıtlara bakan koşul (`related`), değeri bağ olan toplam (İş 5'e kadar süzülemez) ve listenin SQL'e çeviremediği koşul (`this.x`, `each`, `shares`, saat dilimsiz an; motorda `isListable`). Gösterilseydi açılınca süzgeci uygulanamazdı.

**Deneme senaryosu (2-1):** programı güncelledikten sonra önce `pnpm db:migrate` çalıştırın; yoksa "Projelerim" herkeste hata verir. Yeni bir kişiyle kaydolun, "Firma hesabı oluştur" ile hesabınızı açın: düğme kalkmalı, listenin altında bir kişinin en çok bir firma hesabı açabildiği yazmalı. Adres satırına `/accounts/new` yazın: form yerine nedeni görünmeli. Bugün birden çok hesabı olan bir kişiyle girin: hepsi yerinde durmalı, yalnız düğme olmamalı.

**2-3 notları (23 Aralık 2026):**

- Seçim çerçevesi `apps/web/src/shell/SelectionFrame.tsx` içindedir. `/projects/...` altı 2-4'te kendi kabuğunu aldı; "proje bulunamadı" da o parçayla bu çerçeveye geçti.
- "Firma hesabındaki kişiler" sayfasının üstteki bağlantısı artık bir basamak yukarıya, firma hesabının sayfasına döner. Sayfa kişiye kapalıysa "Projelerim"e döner.
- Birden çok projede olan kişinin yanında projelerin adı değil sayısı yazar ("3 proje"). Beşten çok kişi varsa listede olmayanların sayısı yazılır.
- Davet eden firma hesabı askıya alınır ya da kapanırsa sunucu o hesabı ve projelerini davetliye göndermez (`app_my_accounts`); proje listesinden sessizce düşer. Başka projesi olmayan davetli boş durumu görür. Boş durum bu yüzden davet edilene ayrıca seslenir: firma hesabı açması gerekmediğini ve göremediği proje için davet edene sorması gerektiğini söyler; yoksa tek hesap açma hakkını boşuna harcardı. Nedenin kendisini söylemek sunucu işidir (`docs/bekleme-listesi.md`). 2-5 boş durumu yeniden çizerken bu cümleyi korur.
- Arama metni projeye girip dönünce durur; sayfa yenilenince silinir. "Yeni proje"den vazgeçen, firma hesabının sayfasından geldiyse oraya döner. "Yeniden dene"ye basınca odak bölümün ya da sayfanın başlığına geçer (bütün sayfalarda).
- **Açık duran sekmede proje listesi de tazelenir** (2-4'te karara bağlandı): kişi sekmeye dönünce liste, §6'daki proje kaydı gibi sessizce yeniden okunur. Başka yerde davete katılan ya da hesap sahibi yapılan kişi sayfayı yenilemeden görür. Yalnız daha önce okunmuş liste sorulur, aynı anda tek istek gider, ağ hatasında ekrandaki kalır. Yazılmakta olan arama ve odak bozulmaz: liste kısalsa da arama kutusu, sayfa açık kaldıkça yerinde durur.
- Web `canCreateAccount` alanını artık zorunlu okur (§8).
- Kart başlığı tek satıra sığmayan telefonda (320 piksel) iki düğme alt alta durur.

Süreler (derlenmiş web, geliştirme makinesinde Chrome, yedi açılışın ortancası; sunucu cevabı taklit edildiği için ağ ve sunucu süresi içinde değildir; `GET /api/projects` ayrıca ölçüldü: 3,2 ms ve 27,5 ms). Parantez içi, işlemci dört kat yavaşlatılmışken:

| Hareket | 1 hesap × 10 proje | 20 hesap × 200 proje | Hedef |
| --- | --- | --- | --- |
| Sitenin ilk açılışı, liste ekranda | 99 ms (433) | 216 ms (895) | 2,5 sn |
| "Firma hesabı"na basınca sayfa | 8 ms (42) | 60 ms (313) | 1 sn |
| "Projelerim"e dönüş | 6 ms (31) | 102 ms (549) | 1 sn |
| Aramada yazılan harfin kutuda görünmesi | arama yok | 11 ms (62) | 0,2 sn |
| Aramada listenin süzülmesi | arama yok | 74 ms (359) | 1 sn |
| Aramayı temizleyip bütün listeye dönüş | arama yok | 111 ms (619) | 1 sn |

**Deneme senaryosu (2-3):** "Projelerim"i açın: sol menü yok, kendi hesabınızın projeleri "Firmamın projeleri", başkasının sizi davet ettikleri "Davet edildiğim projeler" altında durmalı. Kartınızdaki "Firma hesabı"na basın: projeleriniz ve ilk kişiler görünmeli. "Kişileri yönet" ile sahiplik devri ve kişi çıkarma ekranını, bir projenin yanındaki "Kişiler" ile o projenin davet ekranını bulun. Aynısını telefonda yapın.

**2-4 notları (23 Aralık 2026).** Kod: `apps/web/src/projects/ProjectArea.tsx` (projenin tek kaydı, hangi sayfa), `shell/ProjectShell.tsx` ve `ProjectMenu.tsx` (menü), `shell/menu-model.ts` (sıra, seçili iş kolu, açılacak modül), `modules/` (modül sayfası ve sekmeleri; ekranı hazır tipler `modules/ready-views.ts` içinde, bugün boş). `AppShell` ve eski proje sayfası kalktı.

Tasarımın sustuğu yerlerde seçilen:

- **Kayıt iki durumda daha tazelenir** (§6'daki dördün üstüne): "Kişiler ve davet" ve "Roller" sayfasında yapılan her işten sonra (taraf ya da davet eklenince, rol değişince kurulum artık geri alınamaz; proje ayarları bunu bilmelidir) ve 409 `project_archived` ya da `setup_pending` cevabından sonra. Sayfanın kendi isteği hiçbirinde yinelenmez.
- **Kurulum bittiğinde hata varsa giriş adresinde kalınır.** Paketleri o sırada başkası kurduysa kişi nedenini okur, sonra menüden ilerler. Cevabı kaybolan ama kurulmuş olan istek başarı sayılır.
- **Kurulumsuz projede "Proje ayarları"** paket seçimini yinelemez; hesap sahibine "Paketleri kur" bağlantısını gösterir.
- **Tek görünümü olan modülde sekme çizilmez**; adı başlığı yinelerdi.
- **Değiştiricide** kendi hesaplarının projeleri hesabın adı altında, ötekiler "Davet edildiğim projeler" altında ve firma hesabının adıyla durur. Arşivlenenler grubun sonundadır; yalnız olağan dışı durum ("Arşivlendi", "Kurulum bekliyor") yazar.
- **Telefonda ve alçak pencerede açılan liste menünün içinde yer açar**, üstüne binmez. Dışarı dokunuş listeyi dokunuş bitince kapatır; başında kapatsaydı altındaki öğeler parmağın altından kayar, başka modül açılırdı.
- **Menü sığmazsa** açık modül kendiliğinden görünür yere kayar (sayfa yenilenince ve geri düğmesinde).
- **Menünün altında başka bölüm varsa** görünen son satır solar, sona gelince solma kalkar. Telefon menüyü tam iki satırın arasından kesebilir; o zaman aşağıda bölüm olduğu anlaşılmıyordu. Destekleyen tarayıcıda çalışır, ötekinde ve "hareketi azalt" ayarında menü eskisi gibi görünür.
- **Kurulum yarıda kalınca da** yeni proje formu geçmişte kalmaz (`replace`); geri düğmesiyle dönülüp yeniden gönderilseydi ikinci proje açılırdı.
- **"Yeniden dene"** açılan bir listenin içindeyse odak listenin düğmesine geçer ve liste açık kalır; proje okunamadıysa odak, gelen sayfanın başlığına geçer. Okunamayan projede sekme de başlık da "Proje" der.
- Açık modülü kapanan kişi (rolü değişti) aynı "bulunamadı" iletisini okur; menü düzelmiş olarak yerinde durur.

Süreler (derlenmiş web, gerçek sunucu ve veri tabanı, geliştirme makinesinde Chrome, yedi denemenin ortancası; basıştan sonucun çizildiği kareye kadar). Parantez içi, işlemci dört kat yavaşlatılmışken:

| Hareket | Süre | Hedef |
| --- | --- | --- |
| Modülden modüle | 14 ms (35) | 0,2 sn |
| Sekmeden sekmeye | 12 ms (14) | 0,2 sn |
| Proje değiştiricinin açılması, liste okunmuş (2 proje) | 14 ms (18) | 0,2 sn |
| Aynısı, 20 hesap × 200 proje | 108 ms (384) | 0,2 sn |
| Aynısı, liste okunmamış: kutunun açılması | 7 ms (23) | 0,2 sn |
| Telefonda "Menü" panelinin açılması | 8 ms (29) | 0,2 sn |
| Seçim sayfasından projeye | 58 ms (84) | 1 sn |
| Projeden projeye | 50 ms (142) | 1 sn |
| "Kişiler ve davet" | 58 ms (63) | 1 sn |
| Site doğrudan `/projects/.../m/...` adresinde açılır | 113 ms (172) | 2,5 sn |

**Deneme senaryosu (2-4):**

1. "Projelerim"den kurulu bir projeye girin. Solda projenin menüsü açılmalı; ilk sayfa "Proje ayarları" olmalı (tablolar gelince Weld log olacak).
2. "Weld log"a, sonra "NDT"ye basın. Başlık ve sekmeler değişmeli, sayfada önce bölümün ne işe yaradığı, altında "Bu ekran hazırlanıyor" yazmalı (açıklama yalnız 23 Aralık 2026'dan sonra kurulan projelerde vardır). "NDT"de "Diğer"den bir sekme seçin: seçtiğiniz sekme sıraya geçmeli. Tarayıcının geri düğmesi önceki sekmeye ve modüle dönmeli.
3. Menünün üstündeki proje adına basın, başka bir proje seçin; sonra "Bütün projelerim" ile çıkın.
4. Yeni bir deneme projesi açın. "Paketler kuruldu. Projenin bölümleri menüde." yazmalı. "Kurulumu geri al"a basın: menüde modüller gitmeli, "Kurulum geri alındı." yazmalı. Yeniden kurun.
5. Taşeron olarak davet ettiğiniz ikinci kişiyle gizli pencerede girin: menüde yalnız kendine açık bölümler olmalı, "Kişiler ve davet" olmamalı. İlk pencerede o kişiyi projeden çıkarın, gizli pencereye dönün: menü kapanmalı ve nedeni yazmalı.
6. Aynısını telefonda "Menü" düğmesiyle deneyin.

**2-5 notları (23 Aralık 2026).** Kod: `apps/web/src/home/FirstVisit.tsx` (iki yol), `invite/invite-link.ts` (`openPasted`), `invite/PasteLink.tsx` (kutu), `invite/WaitForInvitation.tsx` (kişinin adresi ve kutu; ilk girişte ve `/invite` sayfasında), `people/ProjectPeoplePage.tsx` (`useInvitingAddress`: açık formun adresi).

- İlk girişte sayfanın başlığı ve sekmenin adı "Hoş geldiniz. Nasıl başlıyorsunuz?" olur. Liste okunana kadar "Projelerim" yazar; başlık aynı öğedir, üstündeki odak kaybolmaz.
- 2-3'te davet edilene seslenen söz ikiye ayrıldı: "Firma hesabı açmanız gerekmez" kartın başında, "Katıldığınız bir proje burada görünmüyorsa…" kutunun altındadır.
- Telefonda kartların simgesi ve üç adım gizlenir (onaylı taslaktaki gibi).
- Form açıkken başka bir form açılırsa davet formu kapanır ve adres de `/people` olur. Proje bu sırada arşivlenmişse sekmeye dönünce form kapanır ve nedeni yazar. Geri düğmesi `/people/invite`'tan `/people`'a dönerse form ve içinde yazılı olan kalır: ikisi tek sayfadır.
- Sessiz tazelemede odaklı satırın projesi listeden kalkarsa odak sayfanın başlığına geçer (`home/use-focus-kept.ts`).

Süreler (2-4'teki gibi ölçüldü: gerçek sunucu, yedi denemenin ortancası; parantez içi, işlemci dört kat yavaşlatılmışken):

| Hareket | Süre | Hedef |
| --- | --- | --- |
| Site ilk girişin iki yoluyla açılır | 56 ms (218) | 2,5 sn |
| "Daveti aç"a basınca davetin bilgileri | 24 ms (37) | 1 sn |
| Firma hesabı sayfasında "Kişi davet et"e basınca form | 38 ms (122) | 1 sn |

**Deneme senaryosu (2-5):** yeni bir kişiyle kaydolun, "Şirketim için başlatıyorum" ile hesabı ve projeyi açın; menüde modülleri, sonra "Kişiler ve davet"i bulun. Gizli pencerede ikinci kişiyle "Davet bekliyorum"dan bağlantıyı yapıştırın. İkinci bir firma hesabı açmayı deneyin: açılmamalı ve nedeni yazmalı.

## Kapanan saha soruları

Proje sahibi 22 Aralık 2026'da resimleri görüp üçünde de öneriyi seçti: tek projesi olan da seçim sayfasını görür (52); projeye girince menüdeki ilk hazır ekran açılır, son açılan sayfa değil (53); "Kaynakçı ve WPS" ile "Kaynakçı testi" "Ortak" altında durur (54). Sonuncusu için şemaya ya da pakete alan eklenmez.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Seçim sayfasında da sol menü, içinde projeler | Proje sahibi menünün projenin içinde olmasını istedi; iki menü birbirine benzerdi |
| Girişten sonra son projeyi ya da tek projeyi açmak | Hangi firmada ve projede olduğunu seçerek girmesi istendi; ikinci projeye davet edilince alıştığı ekran değişmez (52. karar) |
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
