# 0013: Davet ve üyelik

Durum: kabul edildi ve uygulandı (İş 3d, 22 Aralık 2026). Tasarım kodlanmadan önce iki tarafsız denetimden geçti ve ikisinin bulguları işlendi; yazılan her parça ayrıca denetlendi. Neyin değiştiği sondaki iki tabloda. Sekiz iş kararını proje sahibi 22 Aralık 2026'da önerilen A seçenekleriyle onayladı (aşağıda; `docs/acik-kararlar.md` 28 ile 35); metin A'ya göre yazılıdır. Saha sorusu da aynı gün cevaplandı: bir kişi aynı projede iki firma adına çalışmaz (37. karar), yani `project_member` satırı tek taraf taşır.

## Bağlam

3c'den sonra projede tanım ve roller vardır, ama projeye ikinci kişi giremez. 3d şunları getirir: projeye davet, taraflar, üyenin rolünü değiştirme ve pasife alma, birden fazla hesap sahibi, şirketten ayrılan kişinin çıkarılması.

Kabul edilmiş kararlar (`docs/acik-kararlar.md` 14, 15, 16, 20; karar 0011 "Sonradan karara bağlananlar" 1, 2, 3, 6) burada yeniden tartışılmaz.

Depoda bugün olanlar (okundu):

- `invitation` (`0001` satır 243): `email`, `role_keys`, `party_id`, `expires_at`, `accepted_at`. Anahtar, geri çekme ve kabul eden sütunu yoktur. Uygulama rolü ekleyebilir ve `email` dışındakileri güncelleyebilir.
- `project_member`: `active`, `role_keys`, `party_id`; uygulama rolü yalnız `party_id` günceller (0008). `party`: uygulama rolü ekler ve `key`, `name`, `kind` günceller.
- `account_member`: pasife alma sütunu **yoktur**. Bu tabloyu sekiz işlev okur: `app_can_see_project`, `app_account_create`, `app_project_create`, `app_my_accounts`, `app_my_projects`, `app_project_access` (0008), `app_project_install_owner`, `app_project_uninstall_roles` (0009).
- Geçerli tanım uygulama rolünün elindedir: `definition_version`'a ekleyebilir ve `project.current_definition_id`'yi güncelleyebilir (karar 0012 §6 "Korumanın asıl kaynağı").
- `operation.kind` üyelik için değer taşımaz; `record_change.record_id` boş olamaz (0006).
- Tek bir satır `party` ya da `invitation` (geri çekilmiş olsa bile) kurulumun geri alınmasını engeller; sahip olmayan etkin üye de engeller (karar 0012 §5).
- E-posta gönderme düzeneği ve e-posta doğrulaması yoktur (karar 0010 "Bu parçada olmayanlar").
- `projectRoute` işleyiciye `:projectId` dışında yol parametresi ve oturum özeti vermez; girdi gövdedir. `beforeScope` (3c-3a) özeti görür ve işleyiciye değer geçirebilir.
- Web'de giriş yapmamış kişi `/login` ve `/register` dışındaki her adresten `/login?next=...` adresine gider; `#` sonrası bu yolda kaybolur (`routing.ts`, `resolveRoute`, `currentLocation`).

## Karar

### 1. Terimler ve üç ayrı işlem

| İşlem | Kim yapar | Ne olur |
| --- | --- | --- |
| **Projeden çıkar** | Hesap sahibi, proje yöneticisi (§3) | Kişinin yalnız o projedeki üyeliği pasif olur |
| **Sahipliği kaldır** | Hesap sahibi (kendisi için de) | Kişi hesap sahibi olmaktan çıkar; projelerdeki üyelikleri kalır (5. iş kararı) |
| **Firma hesabından çıkar** (şirketten ayrıldı) | Yalnız hesap sahibi | Hesap üyeliği varsa pasif olur; o hesabın **bütün** projelerindeki (arşivli olanlar dahil) üyelikleri aynı işlemde pasif olur; bu projelerde **ona yapılmış ve onun yapmış olduğu** açık davetler geri çekilir. Yalnız hesap sahibi geri alabilir (aşağıda) |

Üçüncü işlem hesap sahibi olmayan çalışan için de gereklidir. 16. karara göre davet edilen kişi `account_member` satırı almaz; yalnız `account_member` satırını pasife alan bir işlem, sahip olmayan bir çalışan ayrıldığında hiçbir şey yapmazdı. Bu yüzden işlem kişiyi `account_member` satırıyla değil kullanıcı kimliğiyle alır.

**Kimler çıkarılabilir.** Hesapta herhangi bir `account_member` ya da projelerinden birinde herhangi bir `project_member` satırı olan kişi; satır pasif olsa da. Proje yöneticisi ayrılan çalışanı önce projeden çıkarmışsa sahip onu yine listede (pasif işaretli) görür ve firma hesabından çıkarır; `person_removed` olayı yazılmasaydı yönetici kişiyi geri alabilirdi. Böyle bir satırı olmayan kişi `person_not_found`.

**Firma hesabından çıkarılan kişi** (4. iş kararı). `account_member_event` içinde o hesap ve kişi için `person_removed` ve `person_restored` olaylarının sonuncusu `person_removed` ise kişi "çıkarılmış" sayılır (`app_person_is_removed(kişi, hesap)`; olay sırası `seq` ile). Sahiplik olayları (`owner_added`, `owner_removed`) bu durumu değiştirmez. Çıkarılmış kişi için:

- `manager` üyeliği yeniden etkinleştiremez: `person_removed` (403, "Bu kişiyi hesap sahibi firma hesabından çıkardı. Yalnız hesap sahibi geri alabilir.").
- `manager`'ın daveti: kişinin **bu projede** pasif üyeliği varsa davet açılırken aynı cevap döner (yönetici onu zaten pasif listede görür). Yoksa davet olağan biçimde açılır, çünkü ret e-postanın kayıtlı olduğunu ele verirdi; kabul edilirken `outdated` ile durur.
- Hesap sahibi üyeliği etkinleştirirse ya da sahibin daveti kabul edilirse aynı işlemde `person_restored` olayı yazılır; kişi artık çıkarılmış sayılmaz.

Hiçbir işlem satır silmez, kullanıcı hesabını kapatmaz, oturumu kapatmaz. Erişim her istekte veri tabanına sorulduğu için (`app_project_access`) çıkarılan kişinin sonraki isteği 404 alır.

### 2. Davetin yaşam döngüsü

Durum saklanmaz, sütunlardan hesaplanır: `accepted_at` dolu ise `accepted`; `revoked_at` dolu ise `revoked`; `expires_at <= now()` ise `expired`; değilse `open`.

İki koşul adıyla anılır ve karıştırılmaz: **kapanmamış** davet (`accepted_at` ve `revoked_at` boş; süresi dolmuş olabilir) ve **kullanılabilir** davet (kapanmamış ve süresi dolmamış). Bu metinde yalın "açık davet" kullanılabilir davettir; toplu geri çekme ve benzersizlik ise her zaman kapanmamış davete bakar.

- **Oluşturma.** Bir davet bir e-posta, en az bir rol ve bir taraf taşır. E-posta `btrim` ile kırpılır, `public.auth_email_ok` ile denetlenir (kayıtla aynı kural: yazdırılabilir ASCII, en çok 254 karakter, tek `@`) ve kırpılmış haliyle saklanır; uymuyorsa `QK010`, API bunu `email` alanının hatasına çevirir. Kural kayıttan gevşek olsaydı hiçbir zaman kabul edilemeyecek davetler açılırdı. Süre **7 gün** (SQL'de sabit). Aynı projede aynı e-postaya kapanmamış bir davet varsa (süresi dolmuş olsa da) yeni davet eskisini aynı işlemde geri çeker; projede e-posta başına en çok bir kapanmamış davet olur (kısmi benzersiz dizin). Yalnız kullanılabilir davet aranırsa süresi dolmuş satır bulunmaz ve yenileme dizine takılır (`23505`). Kişi projede etkin üyeyse `already_member`. Kullanılabilir davet yönetim yetkili bir rol taşıyorsa (§3) `manager` onun yerine yenisini açamaz (`role_not_allowed`); yoksa sahibin yaptığı daveti düşürebilirdi. Süresi dolmuş yönetici davetinde bu yasak yoktur. Aynı koruma üyelik yolunda da vardır (§3, dokunma kuralı).
- **Tekrar istek.** Aynı kimlikli bir davet varsa: bu projede, aynı kişi açmış, e-posta (`lower`), sıralı roller ve taraf aynı ve davet hâlâ açıksa `replayed`; öteki her durumda (değişmiş alan, kapanmış ya da kabul edilmiş davet, başka kişi, başka proje) `conflict`. Bu denetim öteki kurallardan ve sınırlardan önce gelir. Ekran, formda bir alan değişince yeni kimlik üretir.
- **Yeniden gönderme.** Ayrı bir işlev yoktur: ekrandaki "Yeni bağlantı oluştur", aynı değerlerle yeni kimlik ve yeni anahtar taşıyan bir davet açar. Eski bağlantı o anda ölür. Süresi dolmuş davet de böyle yenilenir.
- **Geri çekme.** `revoked_at`, `revoked_by` yazar. Zaten geri çekilmişse aynı cevap döner; kabul edilmişse `closed` (artık üyelik işidir).
- **Kabul.** Tek kullanımdır. Aynı kişinin ikinci isteği (çift tıklama), hâlâ etkin üyeyse `replayed` alır.
- Kabul edilmiş ya da geri çekilmiş satır donar; tek istisna e-postanın gizlenmesidir.
- **Toplu geri çekme** (`app_invitations_withdraw`: pasife alma, yeniden etkinleştirme, firma hesabından çıkarma) kapanmamış ve e-postası gizlenmemiş (`email_hidden_at is null`) davetlere dokunur. Gizlenmiş satıra dokunsaydı `invitation_frozen` reddeder ve kişi firma hesabından hiç çıkarılamazdı.
- **Davetlinin e-postası kişisel veridir** (8. iş kararı). Kabul edilmeyen davette, programa hiç kaydolmamış birinin adresi durur. Satır silinmez (kural 4), ama içeriği gizlenebilir olmalıdır. Tablo 3d'de buna hazırlanır: `email` boş olabilir, `email_hidden_at` ne zaman gizlendiğini söyler. `invitation_frozen` tetikleyicisi (`BEFORE UPDATE`, `ENABLE ALWAYS`, `QK002`) kapanmış satırda her değişikliği reddeder; yalnız şu geçiş serbesttir: `email` boşalır, `email_hidden_at` dolar, başka hiçbir sütun değişmez, davet kabul edilmemiştir ve geri çekilmiş ya da süresi dolmuştur. Gizleme geri alınamaz.
- Gizlemeyi yapan temizlik işi 3d'de yazılmaz; bekleme listesine "ilk gerçek kullanıcıdan önce" notuyla girer. Davet sayfasının kısa aydınlatma metni de aynı tarihe bağlıdır; metni proje sahibinin danışmanı verir.

### 3. Kim davet eder, hangi rolü verebilir (İş 4'e kadar geçici kural)

Yetki düzeyi tek yardımcıda hesaplanır, `app_people_level(kişi, proje)`:

- `owner`: projenin firma hesabının etkin sahibi.
- `manager`: projenin etkin üyesi ve rollerinden en az biri geçerli tanımda `manage_users` JSON `true` **ve** `party_scope` `"all"` taşıyor. Taraf isteyen rol, tarafı boş üyede sayılmaz ("4-0'da değişenler").
- Boş: ikisi de değil. Kişi işlemi yapamaz ve kişi listesini göremez.

Firma hesabı etkin değilse düzey her zaman boştur.

**Yönetim yetkili rol** ölçütü tek yardımcıdadır, `app_role_is_restricted(role jsonb)`; üç koşuldan biri yeter:

```sql
(role -> 'definition' in ('"none"'::jsonb, '"view"'::jsonb)) is not true
or role -> 'ai_spend' is distinct from 'false'::jsonb
or coalesce(role -> 'manage_users', 'false'::jsonb) is distinct from 'false'::jsonb
```

(Göçte tip ve işlev adları şemalı yazılır.) `definition` ve `ai_spend` şemada zorunludur; yokluğu ya da beklenmeyen değeri yönetim yetkisi sayılır. `manage_users` isteğe bağlıdır; **yokluğu** bilinçli olarak "yetkisiz" sayılır, `null`, `"true"` ya da `1` ise yönetim yetkisi sayılır. `<>` kullanılmaz: alan yokken sonuç boş çıkar ve rol yetkisiz sayılırdı. Rol adı kodda geçmez (kural 1).

| | `owner` | `manager` |
| --- | --- | --- |
| Yönetim yetkili rol vermek ya da almak | Evet | Hayır, `role_not_allowed` |
| Öteki roller | Evet | Evet |
| Yönetim yetkili bir üyeyi ya da etkin bir hesap sahibini değiştirmek, çıkarmak, yeniden etkinleştirmek | Evet | Hayır, `forbidden` |
| Firma hesabından çıkarılmış kişiyi geri almak | Evet | Hayır, `person_removed` |
| Kendi rolünü değiştirmek, kendini çıkarmak | Evet | Hayır, `forbidden` |
| Hesap sahipliğini değiştirmek, firma hesabından çıkarmak | Evet | Hayır |

"Yönetim yetkili üye", rollerinden en az biri geçerli tanımda yönetim yetkili olan üyedir; **pasif satırdaki eski roller de sayılır**. Dokunma kuralı tek yardımcıdadır (`app_member_touchable`) ve dört yerde kullanılır: rol değiştirme, pasife alma, kişinin bu projede satırı varken davet açma, kabul. Aynı yardımcı bir şeye daha bakar: kişinin e-postasına bu projede yönetim yetkili rol taşıyan kullanılabilir bir davet varsa `manager` o kişinin üyeliğine dokunamaz (`role_not_allowed`); soru ayrı yardımcıdadır (`app_restricted_invitation_waits(proje, e-posta)`), çünkü davet açılırken adres henüz kimseye ait olmayabilir ve orada doğrudan o sorulur. Yoksa pasif kişiyi sıradan rolle yeniden etkinleştirerek ya da bir daha "Projeden çıkar" diyerek sahibin yaptığı yönetici davetini sessizce düşürürdü.

Bu, "kendi yetkisinden fazlasını verememe" ilkesinin geçici karşılığıdır. Rolleri yetki yetki karşılaştırmak burada yapılamaz: onay yetkisi rolde değil adımın `approve_roles` listesindedir, bu yüzden proje yöneticisi hiçbir zaman "İşveren kalite" rolünün üst kümesi olmaz ve işvereni davet edemezdi. İş 4 bu iki yardımcıyı (`app_people_level`, `app_role_check`) tek yetki katmanına bağlar.

**Rol ve taraf uyumu** `app_role_check(proje, roller, taraf, düzey, taraf_zorunlu)`; sırayla ve ilk sorunda durur:

1. 1 ile 10 arası, yinelemesiz rol; hepsi projenin **geçerli** tanımında var; yoksa `role_unknown`. Saklanan dizi `collate "C"` ile sıralanır.
2. Düzey `manager` ve rollerden biri yönetim yetkili ise `role_not_allowed`.
3. Taraf boşsa: taraf zorunluysa ya da rollerden birinin `party_scope` değeri `"all"` değilse (`is distinct from`, yokluğu da) `party_required`. Böylece `own` rolü ve İş 4'te gelecek her dar kapsam tarafsız verilemez. 4-0'dan beri `party_kind` değeri `any` ya da `main_contractor` olmayan rol de taraf ister ("4-0'da değişenler").
4. Taraf bu projede değilse `party_unknown`.
5. Her rolün `party_kind` değeri tarafın türüyle aynı ya da `any` olmalı, değilse `party_mismatch`. `party_kind` şemada isteğe bağlıdır; yoksa `any` sayılır.

5. madde sayesinde bir kişi aynı projede hem yüklenici hem işveren rolü taşıyamaz. Bir kişi aynı tarafın birden çok rolünü taşıyabilir (kalite mühendisi ve kaynak mühendisi gibi). Bir kişi aynı projede iki firma adına çalışamaz; satırı tek taraf taşır.

**5. madde her şeyi kapatmaz.** `read_only` rolü `party_kind: "any"` ve `party_scope: "all"` taşır: tarafı taşeron olan kişiye verilirse bütün tarafların kayıtlarını görür. Bu bir yasak değil, uyarı konusudur (yönetici bunu bilerek isteyebilir). `app_project_roles` her rol için `sees_all` döndürür; ekran `sees_all` olan rolün yanında "Bütün tarafların kayıtlarını görür" yazar ve tarafın türü `main_contractor` ya da `client` değilse ayrı bir onay kutusu ister.

Ekranın rol listesi ve "verilebilir mi" bilgisi TypeScript'te yeniden hesaplanmaz; `app_project_roles` aynı yardımcılarla döndürür (kural 6).

Taraf davette her zaman zorunludur (6. iş kararı). Üyenin rolü değiştirilirken yalnız etkin hesap sahibi için zorunlu değildir: kurulumu yapan sahibin tarafı yoktur (karar 0012 §6).

### 4. Taraflar nereden gelir

**Geçerli kaynak `party` tablosudur.** Sunucu tanımdaki `project.parties` listesini yazmaz ve okumaz; kurulu projelerde boş dizi olarak kalır (şema alanı zorunlu tutar).

Gerekçe: `record.party_id`, `step_point.party_id`, `state_history.held_by_party_id` ve `project_member.party_id` bu tabloya yabancı anahtarla bağlıdır. Taşeron eklemek kural değişikliği değil günlük veridir; tanımda dursaydı her firma için yaklaşık 300 KB'lık yeni bir tanım sürümü yazılırdı ve sürümler değişmediği için bir yazım hatası da kalıcı olurdu. İki yerde tutmak iki kaynağın ayrışmasını getirirdi. `packages/example.project.json` içindeki taraflar yalnız örnek iskelettir.

- Alanlar: ad ve tür (`main_contractor`, `subcontractor`, `client`, `third_party`). Ad `qualitek_label_ok(name, 120)`, kenarda ASCII boşluk yok (`CHECK`), projede benzersiz (birebir eşitlik, `unique (project_id, name)`).
- `key` kullanıcıya sorulmaz: `'p' || replace(id, '-', '')`. Anlam taşımaz; İş 8 eşleştirmeyi ada göre yapabilir.
- Ad değiştirilebilir. Tür yalnız taraf **hiç kullanılmamışken** değiştirilebilir: onu gösteren `project_member` (pasif dahil), `invitation` (kapanmış dahil), `record`, `step_point` ve `state_history` satırı yokken; varsa `party_in_use` ve yeni taraf açılır. Bir test, `party`'ye giden yabancı anahtarları katalogdan okuyup bu listeyle karşılaştırır. Taraf silinmez; projede en çok 200 taraf.
- Tekrar istek: aynı kimlik, proje, kişi, ad ve tür ise `replayed`, değilse `conflict`.
- Taraf ancak kurulu projede eklenir (`setup_pending`), çünkü taraf satırı kurulumun geri alınmasını kalıcı olarak kapatır. Ekran ilk taraf ya da davetten önce bunu söyler.

### 5. Bağlantının güvenliği

- **Anahtar:** API'de `crypto.randomBytes(32)`, base64url (43 karakter). Bağlantı yalnız oluşturma cevabında bir kez görünür; kaybolursa yenisi üretilir.
- **Biçim:** `<APP_ORIGIN>/invite#<anahtar>`. `#` sonrası bizim sunucumuza, vekil sunucu günlüğüne ve `Referer` başlığına gitmez. **Bundan fazlası söylenmez:** iletiyi taşıyan e-posta ya da mesajlaşma hizmeti ve onun bağlantı denetimi adresin tamamını görür. Orada kalan koruma tek kullanım, 7 gün ve e-posta eşleşmesidir.
- **İki katlı özet.** API `h1 = sha256(anahtar baytları)` hesaplar ve veri tabanına yalnız `h1` gönderir; tabloda `token_hash = sha256(h1)` durur. Oluşturma işlevi `sha256(h1)` alır; önizleme ve kabul `h1` alır (`p_invite_key`) ve özetini kendisi hesaplar. Sonuç: tabloyu okuyabilen uygulama rolü `h1`'i bulamaz ve daveti kabul edemez (karar 0010 §1'deki tehdit); veri tabanı günlüğüne düşen bir `h1` siteden kullanılamaz; anahtarın kendisi, oturum anahtarı gibi, veri tabanına hiç gitmez. Hem günlüğü okuyan hem uygulama bağlantısını ele geçiren biri durdurulmaz.
- **E-posta eşleşmesi:** kabul edenin kullanıcı e-postası davetle `lower()` karşılaştırmasında aynı olmalıdır; karşılaştırma yalnız SQL'dedir.
- **Eşleşme tek başına kimlik kanıtı değildir.** E-posta doğrulanmadığı için, bağlantıyı ele geçiren biri davetlinin adresini biliyorsa ve o adresle henüz kayıt yoksa o adresle kaydolup daveti kabul edebilir. Bu yüzden: (a) önizleme e-postayı yalnız maskeli gösterir (`a•••@o•••`; maskeyi veri tabanı üretir, tam adres API'ye gelmez); (b) kişi listesinde kabul edenin adı, e-postası ve üyeliğin başladığı zaman görünür; (c) davet eden uyarılır: "Bağlantıyı yalnız davet ettiğiniz kişiye gönderin." E-posta doğrulaması gelince (a) kalır, açık kapanır.
- **Kişiye "sizi bekleyen davetler" listesi gösterilmez.** Doğrulanmamış e-postayla böyle bir liste, başkasının adresiyle kaydolan birine bağlantısız erişim verirdi.
- **Başka adreslerle denemeyi ne frenler.** Bağlantıyı bulan kişi maskeli adresi tahmin etmek için her adresle ayrıca kaydolmak zorundadır. Fren, kaydın istemci adresi başına saatte 10 sınırıdır (`auth_register`); davete özel bir uyuşmazlık sayacı **yoktur**. Yalnız davete bağlı bir sayaç gerçek davetliyi kilitlerdi; adrese bağlı bir sayaç da kayıt sınırından fazlasını vermezdi. Her uyuşmazlık `warn` günlüğüne yazılır (`userId`, davet kimliği; adres yazılmaz).
- **`invite_miss`** (`auth_throttle`, yeni amaç): istemci adresi başına, **bulunamayan** anahtar için 15 dakikada 30. Önce davet aranır; bulunan davet sayaca hiç bakılmadan ilerler. Bulunamayınca sayaç artar ve sınır aşıldıysa `throttled` döner. Böylece aynı ofisteki bozuk istekler geçerli bağlantıları durduramaz. 256 bitlik anahtar tahmin edilemez; sınır yalnız yükü frenler.
- Önizleme ve kabul `POST`'tur ve gövdede anahtar taşır; hiçbir `GET` daveti etkilemez. Anahtar, özet ve e-posta günlüğe yazılmaz.
- Oluşturma cevabı, e-postanın sistemde kayıtlı olup olmadığını hiçbir biçimde söylemez.

**Bağlantı nasıl iletilir.** Program e-posta göndermez. Davet eden bağlantıyı ekrandan kopyalar ve kendi e-postası ya da mesajlaşma programıyla gönderir. Otomatik e-posta, e-posta altyapısıyla gelir (bekleme listesi).

### 6. Daveti kabul etme

`/invite` hem girişli hem girişsiz açılan bir sayfadır.

1. Sayfa ilk çizimden önce (`main.tsx`) `#` sonrasını okur, `^[A-Za-z0-9_-]{43}$` ise `sessionStorage`'a (`qk_invite`; depolama kapalıysa bellekte) koyar ve adresten siler (`replaceState`). Aynı sekmede yeni bağlantı açılırsa `hashchange` ile aynısı yapılır. `replaceState` sekmenin geçmişini temizler; tarayıcının genel geçmişinde ilk adresin kalıp kalmadığı 3d-4b'de Chrome, Edge, Firefox ve Safari'de elle denenir, kalıyorsa Bilinen sınırlar'a yazılır. Aynı elle deneme listesinde `#` işaretinin `%23` yazıldığı bağlantı da vardır (`/invite%23<anahtar>`; bazı ileti programları işareti böyle değiştirebilir): anahtar o zaman yolun parçası olur, sunucu günlüğüne ve `next` değerine girer, kişi de girişten sonra nedeni söylenmeden ana sayfaya düşer. Yaygın ileti programlarının bağlantıyı bozup bozmadığına bakılır; bozan varsa çözümü koordinatöre bildirilir.
2. `POST /api/invitations/preview` ile firma hesabı, proje, roller, taraf, maskeli e-posta ve son gün gösterilir.
3. Girişsiz kişiye "Giriş yap" ve "Hesap oluştur" düğmeleri çıkar (`/login?next=/invite`, `/register?next=/invite`). Kayıt oturum açtığı için kişi aynı sayfaya döner.
4. Girişli kişiye kendi e-postası ve "Daveti kabul et" düğmesi çıkar. Kabul hiçbir zaman kendiliğinden yapılmaz.
5. E-posta uyuşmazsa: "Bu davet başka bir e-posta adresine yapılmış" iletisi, maskeli adres ve "Çıkış yap". Bu sayfadaki çıkış anahtarı silmez; kişi doğru hesapla girip devam eder. **Sonraki kişi öncekinin davetini görmez** (`invite/use-invite-guard.ts`): oturum yokken davete dönmeyen bir sayfada bulunulursa (başka sayfadan çıkış, kendiliğinden düşen oturum, davet sayfasındaki çıkıştan sonra başka sayfaya geçiş) ve sekmedeki kişi başka sekmedeki giriş yüzünden değişirse, tıklanan ve yapıştırılan anahtar silinir. Kalan sınır: davet sayfasının kendisinde çıkış yapılır ya da oturum düşerse davet ekranda kalır ve oradan giren kişi onu görür; başka sekmede başkası girer ve bu sekme, hangi sayfada olursa olsun, yenilenirse tıklanan davet yeni kişiye görünür. İki durumda da yalnız doğru e-postalı kişi kabul edebilir. Sekmedeki kişi davet sayfası açıkken değişirse eski davet silinmeden önce sunucuya bir kez daha sorulabilir; cevabı gösterilmez, istek daveti değiştirmez. Oturumun okunamadığı an da oturum yok sayılır: davet sayfası dışındaysa anahtar silinir, kişi bağlantıyı yeniden açar.
6. Başarıda, geri çekilmiş, kullanılmış, süresi dolmuş ya da bulunamayan davette anahtar silinir. `unavailable` ve `project_archived` geçici olabileceği için silmez; sayfa "Bu davet şu anda kullanılamıyor" der. `outdated` da silmez: davet edenin yetkisi geri gelirse aynı bağlantı yeniden çalışır. Biçimi bozuk (kopuk) bağlantı adresten yine silinir ve sekmedeki eski anahtarı düşürür; yoksa sayfa, kişinin açtığından başka bir daveti gösterirdi. Başarıda proje sayfasına gidilir. Kişi zaten etkin üyeyse (`already_member`) anahtar silinir, sayfa "Zaten bu projedesiniz." der ve cevapta proje kimliği varsa projeye giden bağlantıyı gösterir (§12).

**Bağlantıyı yapıştırma** (karar 0017 §4). `/invite` anahtarsız ya da eksik bağlantıyla açılınca ve ilk girişte bir kutu durur; kişi kendisine gelen iletiyi oraya yapıştırır. Yalnız bu sitenin davet bağlantısı tanınır. Yapıştırılan anahtar `sessionStorage`'a yazılmaz, yalnız bellektedir; sonrası (önizleme, giriş, kabul, silme) yukarıdaki adımlarla aynıdır. Sayaçlar ve sunucu uçları değişmez.

`REGISTRATION_ENABLED=false` ise kullanıcı hesabı olmayan kişi kaydolamaz; sayfa bunu söyler (Bilinen sınırlar).

### 7. Üyenin değiştirilmesi

- **Rol ve taraf değiştirme** tek işlevdir ve sonucu etkin bir üyeliktir; pasif üyede aynı işlev **yeniden etkinleştirmedir**. Roller her zaman yeniden seçilir ve §3 denetiminden geçer: pasiflik sırasında kurulum geri alınmış ya da rol kaldırılmış olabilir. Ekran, hâlâ geçerliyse eski rol ve tarafı seçili getirir. İşlem, kişinin e-postasına bu projede açık kalan daveti de geri çeker; yoksa kişi hem üye olur hem kullanılabilir bir davet taşırdı.
- **Görülen durum söylenir.** Rol değiştirme ile yeniden etkinleştirme aynı işlev olduğu için, rol formu açıkken başka bir yetkili kişiyi projeden ya da firma hesabından çıkarırsa "Kaydet" onu kimse karar vermeden geri alırdı (3d-4a denetimi, O2). Bu yüzden istek, ekranın üyeyi hangi durumda gördüğünü taşır (`p_expect_active`, `expectActive`). Kilit altında üyenin durumu bununla aynı değilse hiçbir şey yazılmaz ve `state_changed` döner. Soru yetki ve hedef denetimlerinden sonra, rol denetiminden önce gelir: üyeyi değiştiremeyecek kişiye durumu söylenmez.
- **Üyeliğin başlama zamanı** `activated_at` sütunundadır: satır eklenince ve her yeniden etkinleşmede yazılır. `created_at` değişmez sütundur ve geri dönen üyede eski tarihi gösterirdi; yanlış kişi eski bir satırla girerse fark edilmezdi.
- **Hesap sahibinin kendi rolü.** Hesap sahibi üyesi olmadığı ya da pasif olduğu projede kendine rol verebilir (`app_project_join`): yalnız çağıranın kendisi, yalnız etkin sahip. Başka kişi bu yolla eklenemez. Ekranda "Bu projede kendime rol ver".
- **Pasife alma** `active = false` yazar; `role_keys` ve `party_id` yerinde kalır (geçmişte ne olduğu görünür). Aynı işlemde o kişinin e-postasına yapılmış ve onun yaptığı açık davetler, bu projede, geri çekilir.
- Arşivlenmiş projede davet, kabul, taraf ve rol değişikliği yapılmaz (`project_archived`); pasife alma ve geri çekme yapılır, çünkü ikisi de erişimi daraltır.
- Bir hesap sahibini projeden çıkarmak onun projeyi görmesini engellemez (10. karar); yalnız proje rolü durur. Onay penceresi bunu söyler.
- **Yönetim yetkilisi kalmaması engellenmez, söylenir.** Pasife alma, rol değiştirme ya da firma hesabından çıkarma sonunda projede yönetim yetkili rol taşıyan etkin üye kalmıyorsa onay penceresi bunu yazar. Hesap sahibi projeyi her zaman yönetebildiği için kilitlenme olmaz. İş 4'ün "tanımı düzenleyebilecek kimse kalmıyorsa" koruması bu üç yolu da ele alır.
- Aynı üyeyi iki yönetici aynı anda değiştirirse son yazan geçerlidir; ikisi de geçmişte görünür.

### 8. Hesap sahipliği

- **Ekleme:** yalnız hesap sahibi yapar. Yeni sahip, bu firma hesabının en az bir projesinde **etkin üye** olan bir kişidir; e-posta yazılarak eklenmez. 15. karar "başka bir üyeye" der, ama 16. karar yüzünden sahipler dışında hesap üyesi yoktur; "üye" bu yüzden proje üyesi olarak okunur. E-postayla ekleme, bir adresin kayıtlı olup olmadığını ele verirdi. Kişinin herhangi bir `account_member` satırı varsa (pasif ya da başka rollü) aynı satır `account_role = 'owner'`, `active = true` yapılır ve `ended_at`, `ended_by` boşalır; yalnız etkinleştirmek, `member` rollü satırda sahip olmayan bir "sahip" bırakırdı.
- **Devretme** iki adımdır: önce yeni sahip eklenir, sonra eskisi sahipliği bırakır. Ekran ikisini "Sahipliği devret" altında sırayla sunar; arada kalırsa hesap iki sahipli olur, sahipsiz kalmaz.
- **Sahipliği kaldırma:** `account_member.active = false`. Projelerdeki üyelikler ve roller kalır; ekran bunları listeler ve istenirse tek tek çıkarılır (5. iş kararı). Sahip olmadığı için artık yalnız etkin üyesi olduğu projeleri görür. Paketi kuran kişi projede yönetici rolü taşıdığı için (karar 0012 §6) iki sonucu vardır ve onay penceresi ikisini de yazar: o projelere kişi davet etmeyi sürdürür; etkin üye kaldıkça o projelerde kurulum geri alınamaz (`install_in_use`).
- **Bir sahip ötekini çıkarabilir**, hesabı açan kişi dahil (2. iş kararı). Veri tabanı yalnız son sahibi korur. Yanlış kişiyi sahip yapmak bu yüzden geri dönülmez olabilir; iki önlem vardır: sahip yapma penceresi bunu açıkça söyler, ve hesap olayları (kim, kimi, ne zaman, ne yaptı) firma hesabı "Kişiler" ekranında bütün sahiplere görünür (`app_account_events`). Çıkarılmış sahip olayları da göremez.
- **Hesap etkin değilken** (askıda, kapalı): sahip ekleme `account_inactive` ile reddedilir; kişi listesi, olaylar, sahipliği kaldırma ve firma hesabından çıkarma çalışır, çünkü bunlar erişimi yalnız daraltır ve hesap yeniden açıldığında ayrılmış kişinin geri gelmesi istenmez. Bütün hesap işlevlerinde etkin hesap üyesi olmayan kişi (yalnız bir projesinin üyesi olsa bile) `not_found`, üye ama sahip olmayan `forbidden` alır (karar 0011 §5 ile aynı).
- **Son sahip** iki katmanda korunur:
  - İşlevler hesap satırını `for no key update` ile kilitler ve öteki etkin sahipleri sayar; yoksa `last_owner`.
  - `account_member_last_owner` tetikleyicisi (`AFTER UPDATE OR DELETE`, satır başına, `ENABLE ALWAYS`; `TRUNCATE` için ayrı, deyim başına, her zaman reddeden tetikleyici): etkin bir sahip satırı bu niteliğini yitirince (rol, etkinlik ya da `account_id` değişince, satır silinince) eski hesabın satırını `for no key update` ile kilitler ve başka etkin sahip arar; yoksa yeni kod **`QK014`**. `READ COMMITTED` dışında `QK012`. İşlevi atlayan yazma yolları ve eşzamanlı iki çıkarma burada durur; tablo sahibinin tetikleyiciyi DDL ile kaldırması hariç (karar 0008 §6).
- Hesap sahipliği proje rolü vermez. Yeni sahip bütün projeleri görür ve yönetir (10. karar), ama iş akışı rolü gerekiyorsa projede kendine verir (§7).

### 9. Veri tabanı değişikliği

Göç dosyaları adla anılır; numarayı birleştirme sırası verir (numara atlanmaz).

**`account_membership`** (3d-1):

- `account_member`: `active boolean not null default true`, `ended_at`, `ended_by` (`app_user`); `check (active = (ended_at is null))`, `check ((ended_at is null) = (ended_by is null))`.
- Yeni tablo `account_member_event` (yalnız ekleme): `id`, `seq bigint generated always as identity`, `account_id`, `user_id`, `action` (`owner_added`, `owner_removed`, `person_removed`, `person_restored`), `created_at`, `created_by`; dizin `(account_id, user_id, seq)`. "Son olay" `seq` ile bulunur: `created_at` işlemin başlama zamanıdır ve kilit bekleyen işlemde sırayı ters gösterebilir. Uygulama rolünün tabloda ve sırasında hiçbir yetkisi yoktur; muafiyet listesine gerekçesiyle yazılır. `UPDATE`, `DELETE` ve `TRUNCATE` tetikleyiciyle `QK001` (`0006` kalıbı, `ENABLE ALWAYS`).
- Son sahip tetikleyicileri (§8).
- `project_member`: `activated_at timestamptz not null` (var olan satırlarda `created_at` değeriyle doldurulur, sonra varsayılan `now()`); uygulamaya güncelleme yetkisi verilmez. Sütun burada gelir, çünkü `app_project_install_roles` bu göçte yeniden yazılır ve pasif satırı etkinleştirirken onu da yazar.
- Yardımcı `app_is_account_owner(p_user, p_account)`: `account_role = 'owner' and active`. Hesabın durumuna bakmaz; ona her çağıran kendisi bakar.
- Sekiz işlev `create or replace` ile yalnız **etkin** hesap üyeliğini sayacak biçimde yeniden tanımlanır; imzalar ve yetkiler değişmez. Pasif satır her yerde "üye değil" ile aynı cevabı verir. Koşulun yeri:

| İşlev | `active` nereye |
| --- | --- |
| `app_can_see_project`, `app_project_uninstall_roles` | `exists` içindeki sahip koşuluna |
| `app_account_create` | Tekrar istekteki üyelik `exists` koşuluna (role bakmaz) |
| `app_project_create` | Rolü okuyan sorgunun `where` koşuluna |
| `app_my_accounts` | Birinci parçanın `where` koşuluna **ve** ikinci parçanın `not exists` koşuluna; ikincisi unutulursa sahipliği bırakıp projede kalan kişi projesinin hesabını göremez |
| `app_my_projects` | Sahip parçasının `where` koşuluna |
| `app_project_access`, `app_project_install_owner` | `left join`'in `on` koşuluna. `where`'e yazılırsa proje üyesi olan eski sahip projeyi hiç açamaz |

- `app_project_install_roles` yeniden tanımlanır: çağıranın proje üyeliği pasifse satır rollerle birlikte etkinleştirilir ve `activated_at = now()` olur. Çağıranın etkin hesap sahibi olduğu o noktada kanıtlanmıştır. Bugünkü `member_inactive` cevabı 3d'den sonra çıkmaz sokak olurdu: üyeliği pasif olan tek sahip, kurulumu geri alınmış projeye bir daha hiç paket kuramazdı. API'deki `member_inactive` eşlemesi zararsız kalır (karar 0012 D3 bu ölçüde değişir).
- **Teslimde** dokuz işlevin eski ve yeni gövdesinin farkı denetçiye verilir; beklenen fark yalnız yukarıdaki koşullar ve `install_roles`'ün pasif dalıdır (`activated_at` dahil).

**`invitation_tables`** (3d-2a):

- `invitation`: `token_hash bytea not null unique check (octet_length(token_hash) = 32)`, `accepted_by`, `revoked_at`, `revoked_by` (`app_user`), `email_hidden_at`; `email` boş olabilir. Kısıtlar: `accepted_*` ve `revoked_*` çiftleri birlikte dolar; `accepted_at` ve `revoked_at` birlikte dolu olamaz; `check ((email is null) = (email_hidden_at is not null))`; `check (email_hidden_at is null or accepted_at is null)`; `check (email is null or (public.auth_email_ok(email) and email = btrim(email)))`; `cardinality(role_keys) between 1 and 10`; `party_id` boş olamaz (6. iş kararı). Kısmi benzersiz dizin `(project_id, lower(email)) where accepted_at is null and revoked_at is null`. Dizin `(created_by) where` aynı koşul. `invitation_frozen` tetikleyicisi (§2). Bugün davet açan bir yol olmadığı için tablo boştur; dolu tabloda göç hata verip durur.
- `party`: ad kısıtı ve `unique (project_id, name)`.
- `operation`: `kind` listesine `membership` eklenir; yeni sütun `detail jsonb` (güncelleme yetkisi verilmez).
- **Yetki daraltması:** uygulama rolünden `invitation` ve `party` üzerinde `INSERT` ve bütün `UPDATE`, `project_member` üzerinde `UPDATE (party_id)` geri alınır; `SELECT` kalır. Bu, kapsam içindeki hatalı bir işleyicinin üyelik, davet ve taraf satırını **doğrudan** yazmasını engeller. Tanım üzerinden dolaylı yolu kapatmaz: geçerli tanımı değiştirebilen bir işleyici bir role yönetim yetkisi ekleyerek kişiyi `manager` yapabilir (Bilinen sınırlar ve İş 4 maddesi).

**İşlevler.** Ortak kurallar 0008 ve 0009'daki gibidir: `SECURITY DEFINER`, `set search_path = ''`, tip adları dahil her ad şemalı, `execute` sözcüğü yok, `PUBLIC` kapalı, yalnız `qualitek_app_access`, izin listesine gerekçeyle yazılır, oturum özeti alır, işlemi yapanın kimliğini parametre almaz, geçersiz argüman `QK010`, yazanlarda `READ COMMITTED` dışında `QK012`. Yardımcılar (`app_is_account_owner`, `app_account_owner_lock`, `app_people_level`, `app_role_is_restricted`, `app_role_check`, `app_member_touchable`, `app_person_is_removed`, `app_people_lock`, `app_invitations_withdraw` ve 3d-2a'da eklenen `app_definition_roles`, `app_roles_restricted`, `app_restricted_invitation_waits`, `app_people_log`, `app_party_args`) uygulamaya kapalıdır.

**Sonuç sütunları.** Yazan işlevlerde sonucun sütunu `outcome`, sayılar `int4`'tür. Liste ve düzey işlevleri yazmaz, kilit almaz ve `READ ONLY` işlemde çağrılabilir. Yalnız `outcome` döndürmeyen işlevlerin sütunları; sunucu bu adları birebir bekler, eksik ya da başka adlı sütun 500 verir (`apps/api/src/people/`):

| İşlev | Sütunlar |
| --- | --- |
| `app_project_people_level` | tek değer (`text`) |
| `app_project_roles` | `role_key`, `label` (`jsonb`), `party_kind`, `needs_party`, `sees_all`, `restricted`, `assignable`; 0020'den beri `admin` (yönetici rolü mü) |
| `app_project_members` | `member_id`, `user_id`, `display_name`, `email`, `role_keys` (`text[]`), `party_id` (boş olabilir), `active`, `is_account_owner`, `person_removed`, `activated_at`, `can_change` |
| `app_project_invitations` | `invitation_id`, `email` (gizlenmişse boş), `role_keys` (`text[]`), `party_id`, `state` (`open`, `accepted`, `revoked`, `expired`), `created_at`, `expires_at`, `can_change` |
| `app_invitation_create` | `outcome`, `replaced` (`boolean`; `created` sonucunda boş olamaz) |
| `app_invitation_preview` | `outcome`, `account_name`, `project_name`, `role_labels` (`jsonb` dizi), `party_name`, `masked_email`, `expires_at`, `timezone`, `retry_after_seconds` (`int4`). `open` dışında yalnız `outcome`, `throttled` ise bir de `retry_after_seconds` dolar |
| `app_invitation_accept` | `outcome`, `project_id`, `invitation_id`, `retry_after_seconds` (`int4`, `throttled` sonucunda dolar) |
| `app_account_people` | `user_id`, `display_name`, `email`, `is_owner`, `active`, `person_removed`, `open_invitations` (`int4`), `projects` (`jsonb` dizi; kişinin projesi yoksa boş dizi) |
| `app_account_events` | `event_id`, `action`, `created_at`, `user_id`, `user_name`, `actor_id`, `actor_name` |
| `app_account_person_remove` | `outcome`, `projects`, `invitations` (`int4`; `removed` sonucunda dolu) |

- `projects` öğesi: `{ "id", "name", "active", "party": { "id", "name", "kind" } ya da null, "roles": [{ "key", "label" }], "sole_manager" }`. Tanımda artık olmayan rol listede kalır, `label` değeri `null` olur. `sole_manager`, 0020'den beri yönetim yetkili role değil **yönetici rolüne** bakar (karar 0014 §13): geride yönetici rolü işleyen başka etkin üye yoksa doğrudur; tarafsız üyedeki taraf isteyen rol sayılmaz.
- `role_labels` boş (`null`) öğe içermez: tanımda artık olmayan rol atlanır. Kişi daveti yine görür, kabul edince `outdated` alır.
- `masked_email` tam olarak bir karakter, üç `•`, `@`, bir karakter, üç `•`: `a•••@o•••`. Başka biçim 500 verir.

| İşlev | Ne yapar | Sonuç (ortak: `not_authenticated`, `not_found`, `forbidden`) |
| --- | --- | --- |
| `app_project_people_level(p_token_hash, p_project_id)` | Kişinin düzeyi; yazmaz | tek değer (`text`): `owner`, `manager` ya da boş |
| `app_project_roles(p_token_hash, p_project_id)` | Geçerli tanımdaki roller: kimlik, etiket, `party_kind`, `needs_party`, `sees_all`, `restricted`, çağıran için `assignable`; düzeyi olmayana satır yok | satırlar: `role_key`, `label` (`jsonb`), `party_kind`, `needs_party`, `sees_all`, `restricted`, `assignable` |
| `app_project_members(p_token_hash, p_project_id)` | Üyeler: üyelik ve kullanıcı kimliği, ad, e-posta, roller, taraf, etkin mi, hesap sahibi mi, firma hesabından çıkarılmış mı, `activated_at`, `can_change` (çağıran bu üyeye dokunabilir mi; `app_member_touchable` ile aynı sonuç, bir test karşılaştırır); düzeyi olmayana satır yok. Yönetim yetkili roller bir kez hesaplanıp üyelerle birleştirilir: üye başına yardımcı çağrısı 500 üyede 130 ile 490 ms arasında ölçüldü ve 200 ms'lik hedefi aşardı | satırlar |
| `app_project_invitations(p_token_hash, p_project_id)` | Açık ve süresi dolmuş davetler ile son 30 günde kapananlar: davet kimliği, e-posta (gizlenmişse boş), roller, taraf, durum, oluşturulma zamanı, son geçerlilik zamanı, `can_change` (çağıran bu daveti geri çekebilir ve yenileyebilir mi: kapanmamış ve e-postası gizlenmemiş davette `owner` için doğru, `manager` için yalnız davet yönetim yetkili rol taşımıyorsa doğru; öteki davetlerde herkes için yanlış, çünkü `invitation_frozen` geri çekmeyi reddederdi; bir test kapanmamış davetlerde `app_invitation_revoke` ile karşılaştırır); `token_hash` döndürmez | satırlar |
| `app_party_add(p_token_hash, p_project_id, p_party_id, p_name, p_kind)` | Taraf ekler | yalnız `outcome`: `created`, `replayed`, `conflict`, `name_taken`, `limit_reached`, `setup_pending`, `project_archived` |
| `app_party_update(p_token_hash, p_project_id, p_party_id, p_name, p_kind)` | Ad; kullanılmamış tarafta tür de (§4) | yalnız `outcome`: `updated`, `name_taken`, `party_in_use`, `project_archived`; bu projede olmayan taraf `not_found` |
| `app_invitation_create(p_token_hash, p_project_id, p_invitation_id, p_email, p_role_keys, p_party_id, p_invite_token_hash)` | §2, §3 | `created` (ve `replaced`), `replayed`, `conflict`, `already_member`, `person_removed`, `limit_reached`, `setup_pending`, `project_archived`, `app_role_check` sonuçları |
| `app_invitation_revoke(p_token_hash, p_project_id, p_invitation_id)` | Geri çeker; `manager`, yönetim yetkili rol taşıyan daveti geri çekemez | `revoked`, `closed`, `role_not_allowed` |
| `app_invitation_preview(p_invite_key, p_ip_key)` | Oturumsuz. Kullanılabilir davette adlar, rol etiketleri, taraf, maskeli e-posta, son gün, projenin saat dilimi; değilse yalnız durum. Hesabın ve projenin durumuna kabulle aynı biçimde bakar. `throttled` sonucunda bekleme süresini (saniye) de döndürür | `open`, `expired`, `revoked`, `used`, `unavailable`, `project_archived`, `not_found`, `throttled` |
| `app_invitation_accept(p_token_hash, p_invite_key, p_ip_key)` | Aşağıda. Dönüş sütunları: sonuç, `project_id` (yalnız `accepted`, `replayed`, `already_member`; sonuncusunda API bunu `error.details.projectId` içinde verir, §12), `invitation_id` (yalnız sunucu günlüğü için), bekleme süresi (`throttled`) | `accepted`, `replayed`, `already_member`, `email_mismatch`, `outdated`, `project_archived` ve önizlemedeki durumlar |
| `app_project_member_set(p_token_hash, p_project_id, p_member_id, p_role_keys, p_party_id, p_expect_active)` | Rol ve taraf; pasifse etkinleştirir, o e-postaya açık daveti geri çeker (§7). `p_expect_active`: çağıranın üyeyi etkin görüp görmediği; boşsa `QK010` | `updated`, `state_changed` (üyenin durumu görülenden farklı), `person_removed`, `project_archived`, `setup_pending`, `app_role_check` sonuçları |
| `app_project_join(p_token_hash, p_project_id, p_role_keys, p_party_id)` | Etkin sahip kendi satırını açar ya da etkinleştirir (§7) | `joined`, `already_member`, `project_archived`, `setup_pending`, `app_role_check` sonuçları |
| `app_project_member_deactivate(p_token_hash, p_project_id, p_member_id)` | §7 | `deactivated` (tekrarda da), `role_not_allowed` (§3, dokunma kuralı) |
| `app_account_people(p_token_hash, p_account_id)` | Sahipler ve projelerdeki üyeler, pasif olanlar işaretli: ad, e-posta, sahip mi, etkin mi, firma hesabından çıkarılmış mı, projeleri, taraf ve rolleri (etiketleriyle), kişinin tek yöneticisi olduğu projeler (`sole_manager`), `open_invitations` (bu firma hesabının projelerinde ona yapılmış ve onun yaptığı davetlerin sayısı; `app_invitations_withdraw`'un dokunacağı kümeyle aynı, yani kapanmamış ve e-postası gizlenmemiş; iki yönden de sayılan davet bir kez; bir test `app_account_person_remove` sonucuyla karşılaştırır); yalnız sahip | satırlar |
| `app_account_events(p_token_hash, p_account_id)` | Son 50 hesap olayı: kim, kimi, ne zaman, ne yaptı; yalnız sahip | satırlar |
| `app_account_owner_add(p_token_hash, p_account_id, p_user_id)` | §8. 3d-2b'de yeniden tanımlanır: kilit altında, etkin sahip denetiminden sonra, firma hesabından çıkarılmış kişiye `person_not_found` döner; kendiliğinden `person_restored` yazmaz | `added` (tekrarda da), `account_inactive`, `person_not_found` |
| `app_account_owner_remove(p_token_hash, p_account_id, p_user_id)` | §8 | `removed`, `last_owner`, `person_not_found` |
| `app_account_person_remove(p_token_hash, p_account_id, p_user_id)` | §1, üçüncü işlem | `removed` (ve pasif olan üyelik, geri çekilen davet sayısı), `last_owner`, `person_not_found` |

`p_user_id`, `p_member_id` işlemin **hedefidir**; işlemi yapan her zaman oturumdan bulunur ve hedef o hesap ya da projeyle süzülür.

**`app_invitation_accept` sırası:**

1. Oturumdan kişi. Davet `sha256(p_invite_key)` ile aranır; yoksa `invite_miss` artar, `not_found` ya da `throttled`.
2. Kilitsiz: durum (`used`, `revoked`, `expired`), sonra e-posta; uyuşmazsa `email_mismatch`. Reddedilen kişi hiçbir hesap, proje ya da davet satırını kilitlemez. (E-postası gizlenmiş davet her zaman kapalı ya da süresi dolmuştur; buraya gelmez.)
3. Kilitler: hesap `for share`, proje `for no key update`, davet `for update`; durum kilit altında yeniden okunur. Hesap etkin değilse `unavailable`, proje arşivliyse `project_archived`; önizleme de aynısını söyler. `not_found` denmez: sayfa o cevapta anahtarı siler ve hesap yeniden açıldığında davetli bağlantısını yitirmiş olurdu.
4. **Davet edenin düzeyi şimdi yeniden hesaplanır** ve roller, taraf o düzeyle `app_role_check`'ten geçer; düzey kalmamışsa, denetim düşerse, davet eden kişinin satırına dokunamıyorsa ya da davet eden `manager` iken kişi firma hesabından çıkarılmışsa `outdated`.
5. Kişi etkin üyeyse `already_member`, rolleri değişmez. Pasif satır varsa rol ve tarafla etkinleşir; yoksa satır eklenir (`created_by` davet eden); ikisinde de `activated_at = now()`. Kişi çıkarılmışsa ve davet eden hesap sahibiyse `person_restored` olayı yazılır.
6. Davet `accepted_at`, `accepted_by` alır; `operation` yazılır.

Sayacın kalıcı olması için bu işlev ve önizleme tek başına, kendi işleminde çağrılır; API hata cevabında geri alma yapmaz.

**Sınırlar** (kilit altında var olan satırlardan sayılır, yeni sayaç tablosu yok): proje başına son 24 saatte 100 davet; etkin üye ve açık davet toplamı 500. Yenilenen davet de sayılır ve sınır projede ortaktır. Kötüye kullanım frenidir; kalabalık bir projenin ilk gününe dar gelebilir, sayılar proje sahibine bilgi olarak söylenir. Fiyat paketinin kullanıcı sınırı (18. karar) ayrıdır.

### 10. Kilit sırası

Karar 0011 §4 kuralı aynen: önce hesap, sonra proje, sonra üyelik ve davet satırları. Yetki iki geçişte denetlenir: önce kilitsiz, sonra kilit altında.

| Yol | Hesap | Proje |
| --- | --- | --- |
| Taraf, davet oluşturma ve geri çekme, kabul, üye değiştirme ve pasife alma, sahibin kendi rolü | `for share` | `for no key update` |
| Sahip ekleme ve kaldırma | `for no key update` | yok |
| Firma hesabından çıkarma | `for no key update` | etkilenen projeler, kimlik sırasıyla, `for no key update` |

- Proje satırı kilidi, kurulumun geri alınmasındaki "taraf, davet, sahip olmayan üye var mı" denetimiyle yarışı kapatır. Yalnız yabancı anahtarın aldığı `key share` yetmez; `for no key update` ile çakışmaz.
- Hesap kilidi, şirketten çıkarma ile aynı kişinin o anda bir daveti kabul etmesini ya da yeniden etkinleştirilmesini sıraya koyar; "çıkarılmış mı" sorusu kilit altında yeniden sorulur.
- Tek işlemde hesap satırını önce `for share`, sonra `for no key update` ile isteyen iki işlev birlikte çağrılmaz (kilit yükseltme kilitlenme getirir).

### 11. İşlem ve geçmiş (kural 5)

- Projeye ait her yazma, aynı işlemde bir `operation` satırı bırakır: `kind = 'membership'`, `actor_id` işlemi yapan (kabulde kabul eden), `record_count = 0`, `source_ref` = `party:<id>`, `invitation:<id>` ya da `project_member:<id>`, `detail` = `{ "action", "before", "after" }` (üyelik ve davette `role_keys`, `party_id`, `active`; tarafta `name`, `kind`). Kişi adı ve e-posta `detail`'e yazılmaz. Taraf adı yazılır: firma adı kişisel veri değildir, projedeki her üye onu zaten okur, ve kullanılan bir tarafın adı değişince eski kayıtlarda hangi firmanın kastedildiği başka hiçbir yerden bulunamazdı. `action`: `party_added`, `party_changed`, `invited`, `invitation_revoked`, `invitation_accepted`, `member_changed`, `member_reactivated`, `member_joined`, `member_deactivated`, `person_removed`. Firma hesabından çıkarmanın bütün projelerdeki satırları `detail.event_id` içinde aynı `account_member_event.id` değerini taşır; yanlış bir çıkarmada hangi projelerin etkilendiği tek yerden bulunur.
- `record_change` yazılmaz: kayıt değişmez ve `record_id` boş olamaz (karar 0012 §5 ile aynı okuma).
- Hesap sahipliği işlemleri platform işlemidir (karar 0011 §8) ve `account_member_event`'e yazılır. `account_member` satırı üzerine yazıldığı için bu tablo olmadan kimin ne zaman sahip olduğu kaybolurdu.
- `operation` satırlarını proje kapsamındaki her üye okuyabilir. Bugün geçmiş ekranı yoktur; geldiğinde `membership` satırları kişi listesiyle aynı kurala (7. iş kararı) bağlanır (İş 4 maddesi).
- Üyelik işlemi genel "geri al" ile geri alınmaz; tersi yapılır (yeniden etkinleştirme, yeni rol).
- **Karar 0012 §5'e etki:** `INSTALL_TABLE_CLASSES` içindeki `operation` koşulu `kind = 'membership'` satırlarını engel saymaz. Taraf, davet ve sahip olmayan üye zaten kendi tablolarıyla engeller. Bu değişiklik olmadan, yalnız sahiplerin olduğu boş bir projede bir sahibin şirketten çıkarılması kurulumun geri alınmasını sessizce ve kalıcı olarak kapatırdı.

### 12. Uç noktalar

Proje içindekiler `projectRoute` ile kaydedilir; hedef kimlikler gövdededir (`/install/revert` ile aynı kalıp). `projectRoute` değişmez: işlevlerin istediği oturum özeti `beforeScope: ({ tokenHash }) => ({ ok: true, value: { tokenHash } })` ile işleyiciye geçer. `/api/invitations/*` istemci adresi anahtarını ister; bugün `authRoutes` içinde kapalı duran `ipKey` yardımcısı `client-address.ts` yanında ortak bir işleve alınır, davranışı değişmez. Hepsi 3a'nın istek denetimlerinden geçer.

| Uç nokta | İstek | Başarı |
| --- | --- | --- |
| `GET /api/projects/:projectId` (genişler) | | `access.peopleLevel`: `owner`, `manager`, `null` |
| `GET /api/projects/:projectId/people` | | 200 `{ level, members, invitations, parties, roles }` |
| `POST .../parties` | `{ id, name, kind }` | 201, tekrar 200 `{ party }` |
| `POST .../parties/update` | `{ partyId, name, kind }` | 200 `{ party }` |
| `POST .../invitations` | `{ id, email, roleKeys, partyId }` | 201 `{ invitation, link, replaced }`; tekrar 200, `link: null`, `replaced: false` |
| `POST .../invitations/revoke` | `{ invitationId }` | 200 `data: null` |
| `POST .../members/update` | `{ memberId, roleKeys, partyId, expectActive }` (`expectActive` doğru ya da yanlış, zorunlu: ekranın üyeyi gördüğü durum, §7) | 200 `{ member }` |
| `POST .../members/deactivate` | `{ memberId }` | 200 `data: null` |
| `POST .../members/join` | `{ roleKeys, partyId }` | 200 `{ member }` |
| `GET /api/accounts/:accountId/people` | | 200 `{ people, events }` |
| `POST /api/accounts/:accountId/owners/add` | `{ userId }` | 200 `data: null` |
| `POST /api/accounts/:accountId/owners/remove` | `{ userId }` | 200 `data: null` |
| `POST /api/accounts/:accountId/people/remove` | `{ userId }` | 200 `{ projects, invitations }` (sayılar) |
| `POST /api/invitations/preview` | `{ token }`, oturumsuz | 200 `{ state, invitation }`; bulunamayan anahtar da 200, `state: "not_found"` |
| `POST /api/invitations/accept` | `{ token }` | 201, tekrar 200 `{ projectId }` |

**Cevap alanları.** Ekranların istemcisi (`apps/web/src/api/`) bu adları birebir bekler; eksik ya da başka adlı bir alan bütün cevabı `unknown_error` yapar. Boş olabilen alan yazılmıştır ve cevapta `null` olarak bulunur, hiç gönderilmemesi olmaz. Zamanlar ISO 8601, etiketler `{ "tr": ..., "en": ... }` biçimindedir. İstemcinin tanımadığı fazla alan zararsızdır.

| Nesne | Alanlar |
| --- | --- |
| Üye (`members[]`, `member`) | `id`, `userId`, `displayName`, `email`, `roleKeys`, `partyId` (boş olabilir), `active`, `isAccountOwner`, `personRemoved`, `activatedAt`, `canChange` |
| Davet (`invitations[]`, `invitation`) | `id`, `email` (gizlenmişse `null`), `roleKeys`, `partyId`, `state` (`open`, `accepted`, `revoked`, `expired`), `createdAt`, `expiresAt`, `canChange` |
| Taraf (`parties[]`, `party`) | `id`, `name`, `kind` |
| Rol (`roles[]`; `app_project_roles`) | `key`, `label`, `partyKind` (dört tür ya da `any`), `needsParty`, `seesAll`, `restricted`, `assignable` |
| Oluşturulan davet | `invitation`, `link` (tekrarda `null`), `replaced` (doğru ya da yanlış: aynı adrese eski bir davet geri çekildi mi) |
| Hesaptaki kişi (`people[]`) | `userId`, `displayName`, `email`, `isOwner`, `active` (etkin sahip ya da en az bir projede etkin üye), `personRemoved`, `openInvitations` (sayı), `projects[]` |
| Kişinin projesi (`people[].projects[]`) | `id`, `name`, `active` (üyelik etkin mi), `party` (taraf nesnesi ya da `null`), `roles` (`{ key, label }` listesi), `soleManager` |
| Hesap olayı (`events[]`, yeniden eskiye) | `id`, `action` (§9'daki dört değer), `createdAt`, `actorName` (yapan), `personName` (kime yapıldı) |
| Önizleme | `state` (`open`, `expired`, `revoked`, `used`, `unavailable`, `project_archived`, `not_found`), `invitation` |
| Önizlemedeki davet (`state` `open` ise; ötekilerde `invitation: null`) | `accountName`, `projectName`, `roleLabels` (etiket listesi), `partyName`, `maskedEmail`, `expiresAt`, `timezone` (projenin saat dilimi; "Son gün" onunla yazılır, yoksa davetlide bir gün farklı görünebilirdi) |

Tekrar gelen oluşturma isteği bağlantıyı veremez, çünkü anahtar saklanmaz; ekran "Davet açıldı ama bağlantı gösterilemedi, yeni bağlantı oluşturun" der.

| Sonuç | HTTP | Kod |
| --- | --- | --- |
| `role_unknown`, `party_required`, `party_unknown`, `party_mismatch` | 400 | `validation_failed` (kural aynı ad; `role_unknown` `roleKeys` alanında, öteki üçü `partyId` alanında) |
| `name_taken` (taraf) | 409 | `party_name_taken` |
| `QK010`, `p_email` | 400 | `validation_failed` (alan `email`, kural `invalid`) |
| `QK010`, `p_name` (taraf adı) | 400 | `validation_failed` (alan `name`, kural `invalid_characters`) |
| `forbidden`, `role_not_allowed`, `person_removed`, `email_mismatch` | 403 | `forbidden`, `role_not_allowed`, `person_removed`, `invitation_email_mismatch` |
| `not_found`, `person_not_found` | 404 | `not_found`, `person_not_found` |
| `conflict`, `already_member`, `limit_reached`, `setup_pending`, `project_archived`, `party_in_use`, `account_inactive`, `last_owner`, `state_changed` | 409 | aynı ad |
| `closed`, `used`, `revoked`, `expired`, `outdated`, `unavailable` | 409 | `invitation_closed`, `invitation_used`, `invitation_revoked`, `invitation_expired`, `invitation_outdated`, `invitation_unavailable` |
| `throttled` | 429 | `too_many_attempts` ve `Retry-After` |

**İstek gövdesinin denetimi** (400 `validation_failed`). İstemci yalnız şu alan ve kural çiftlerini tanır; başka çift ekranda hiçbir alanı işaretlemez, bu yüzden sunucu başkasını göndermez:

| Alan | Kurallar |
| --- | --- |
| `id` | `invalid` |
| `name` (taraf) | `required`, `too_long`, `invalid_characters` (veri tabanının ad kuralına uymayan her ad da: `p_name` için `QK010`) |
| `kind` | `required`, `invalid` |
| `email` | `required`, `too_long`, `invalid` |
| `roleKeys` | `required` (yok ya da boş liste), `invalid` (biçim, yineleme, 10'dan çok), `role_unknown` |
| `partyId` | `required`, `invalid`, `party_required`, `party_unknown`, `party_mismatch` |

`memberId`, `invitationId` ve `userId` formda görünmez, ekran kendisi gönderir; biçimi bozuksa alan `id`, kural `invalid` olur. Taraf değiştirmedeki `partyId` ve üye değiştirmedeki `expectActive` de böyledir (`expectActive` yoksa ya da `true`, `false` dışında bir değerse; sunucu bir değer varsaymaz). Biçimi bozuk davet anahtarı, bulunamayan anahtarla aynı cevabı alır (önizlemede 200 ve `not_found`, kabulde 404) ve veri tabanına sorulmaz.

Önizleme bu tablodaki davet kodlarını kullanmaz: durum 200 cevabının `state` alanındadır; yalnız `throttled` 429 olur. Kabulde `already_member` cevabı kişinin projesini söyler: `error.details` = `{ "projectId": ... }`. Davet açma ve kendine rol verme uçlarının aynı kodu `details` taşımaz. İstemci kimliği okuyamazsa cevabı yine geçerli hata sayar.

`QK014` işlevlerden geçerken görülmemelidir; görülürse 500 ve `error` günlüğü. Günlük: işlem adı, `userId`, `projectId` ya da `accountId`, hedef kimliği; e-posta, bağlantı, anahtar ve özet yazılmaz.

### 13. Ekranlar

- **Projenin menüsü → "Kişiler ve davet"** (`/projects/:id/people`; öğe yalnız `peopleLevel` doluysa; karar 0017 §10): üyeler (ad, e-posta, rol, taraf, üyeliğin başladığı gün, "Hesap sahibi" etiketi), açık davetler (kalan gün ya da "Süresi doldu"; "Yeni bağlantı oluştur", "Geri çek"), taraflar. Davetin düğmeleri yalnız `canChange` doğruysa açıktır; arşivli projede "Yeni bağlantı oluştur" ayrıca kapalıdır ("Geri çek" açık kalır, §7). Son 30 günde kapanan davetler (kabul edilen, geri çekilen) ayrı, kapalı bir başlıktadır ve durumlarıyla yazılır. Pasif üyeler kapalı bir başlıktadır; firma hesabından çıkarılmış olan işaretlidir ve yöneticide "Yeniden etkinleştir" kapalıdır. Projede rolü olmayan hesap sahibine "Bu projede kendime rol ver" görünür.
- **Davet formu** ("Kişi davet et"; adresi `/projects/:id/people/invite`, karar 0017 §2): e-posta, taraf (listede yoksa aynı formda "Taraf ekle"), rol. Önce taraf seçilir; roller tarafın türüne göre süzülür, verilemeyecek rol nedeniyle birlikte kapalı görünür. Bütün tarafların kayıtlarını gören rolün yanında bu yazar; tarafın türü ana yüklenici ya da işveren değilse onay kutusu istenir (§3). Projede hiç taraf ve davet yoksa: "İlk tarafı eklediğinizde paket kurulumu artık geri alınamaz."
- **Bağlantı kutusu:** salt okunur alan, "Kopyala", "Bu bağlantı bir daha gösterilmez. Yalnız davet ettiğiniz kişiye gönderin. 7 gün geçerlidir." Pano erişimi yalnız `https` ve `localhost`'ta olduğu için kopyalama olmazsa metin seçili bırakılır.
- **Davet sayfası** `/invite` (§6; bağlantı yoksa kişinin adresi ve yapıştırma kutusu). Yönlendiriciye girişli ve girişsiz ortak ilk sayfa olarak eklenir.
- **Firma hesabı → "Kişiler"** (`/accounts/:id/people`, yalnız sahip): hesap sahipleri ve projelerdeki kişiler; hiçbir projede etkin olmayanlar kapalı bir başlıktadır ve onlarda da "Firma hesabından çıkar" çalışır (zaten çıkarılmışsa bunu yazar); "Hesap sahibi yap", "Sahipliği kaldır", "Firma hesabından çıkar". Son sahipte iki düğme kapalıdır ve nedeni yazar. Altta "Son değişiklikler": hesap olayları.
- Onay pencereleri sonucu sayar: "3 projedeki üyeliği kapanacak. Ona yapılmış ya da onun yaptığı 1 davet geri çekilecek. Eski kayıtlarda adı kalır." Davet sayısı `openInvitations` alanından gelir; 0 ise o cümle hiç yazılmaz. Sahip yaparken kişinin e-postası ve tarafı gösterilir; tarafı ana yüklenici değilse ayrıca uyarılır; pencere "Bu kişi bütün projeleri yönetir ve sizi de çıkarabilir" der. Projede başka yönetim yetkilisi kalmıyorsa bu da yazar. Kişi kendini çıkarıyorsa erişimini kaybedeceği yazar.
- Bütün metinler `messages.ts` içinde tr ve en; "Taraf" ve "Firma hesabı" sözleri karıştırılmaz (13. karar).

### 14. Hız (karar 0009)

500 üyeli, 200 taraflı projede `GET .../people` API veri tabanı testinde beş çalıştırmanın ortancasında 200 ms'nin, ekran 1 saniyenin altında. Kabul ve davet oluşturma 1 saniyenin altında. 3d-1'den sonra `app_my_projects` ve `app_project_access` yeniden ölçülür; belirgin yavaşlama kabul edilmez.

## Testler

Kabul ölçütleri (`docs/05-faz1-is-listesi.md`, İş 3):

1. Hesap sahibi bir kişiyi davet eder; kullanıcı hesabı olmayan kişi bağlantıyla kaydolur, kabul eder ve **yalnız** o projeyi görür.
2. Kullanılmış, geri çekilmiş, süresi dolmuş ya da başka e-postaya ait bağlantı üyelik vermez ve nedeni söylenir.
3. Firma hesabından çıkarılan kişi o hesabın hiçbir projesine giremez; başka hesaptaki projeleri etkilenmez; hiçbir satır silinmez.
4. Son hesap sahibi hiçbir yoldan çıkarılamaz.

Veri tabanı (`db/tests`):

- **Pasif sahip matrisi:** `account_member.active = false` iken token alan bütün `app_*` işlevleri tek tek çağrılır; hiçbiri sahip saymaz. İşlev listesi izin listesinden okunur, yeni işlev sınıflanmadan test geçmez.
- Rol denetimi: on bir gerçek rol ve uydurma roller (`manage_users: "true"`, `null` ve eksik; `ai_spend` ve `definition` eksik; `party_kind` eksik; `party_scope: "assigned"` ve eksik); `own` rolü tarafsız reddedilir; `manager` yönetim yetkili rol veremez, yönetim yetkili üyeye (pasif olana da), sahibe ve kendine dokunamaz. `app_project_roles` içindeki `assignable`, her rol için `app_role_check` sonucuyla karşılaştırılır.
- Çıkarılmış kişi: `manager` etkinleştiremez, daveti kabulde `outdated`; kişinin başka projedeki varlığı davet cevabından anlaşılmaz; sahip geri alınca `person_restored` ve ardından `manager` çalışır; olay sırası, kilit bekleyen işlemde de doğru.
- Davet içeriği: kırpılan ve reddedilen e-postalar; tekrar istek ölçütünün her dalı; kapanmış satırda yalnız e-posta gizleme geçer, açık ya da kabul edilmiş davette geçmez, gizlenen geri yazılamaz.
- Hesap: `member` rollü ve pasif satırla sahip ekleme; askıdaki hesapta çıkarma çalışır, ekleme `account_inactive`; yalnız proje üyesi `not_found`; olay listesi yalnız sahibe.
- Görülen durum (`p_expect_active`): etkin sanılan pasif ve pasif sanılan etkin üyede `state_changed`, hiçbir satır değişmez; değiştiremeyecek kişiye durum söylenmez; biri çıkarırken öteki rol değiştirir (iki sıra).
- `app_project_join` yalnız sahip ve yalnız kendisi; yeniden etkinleşmede `activated_at` yenilenir ve açık davet kapanır.
- Süresi dolmuş davet yenilenir; e-postası gizlenmiş daveti olan (ona yapılmış ya da onun yaptığı) kişi firma hesabından çıkarılabilir; önce projeden, sonra firma hesabından çıkarılan kişiyi `manager` geri alamaz; `account_id` değişimi son sahip tetikleyicisine takılır.
- Kabul: yukarıdaki sıranın her sonucu (askıdaki hesapta `unavailable`, önizlemeyle aynı); büyük küçük harf farkı olan e-posta; davetten sonra davet edenin yetkisinin kalkması ve rolün tanımdan çıkması `outdated`; pasif üyenin yeni davetle dönmesi.
- Eşzamanlılık (iki bağlantı): iki sahip birbirini aynı anda çıkarır, ikincisi `not_found` (kilidi alınca yetkisi yeniden denetlenir, artık sahip değildir); iki sahip aynı anda kendini çıkarır, ikincisi `last_owner`; ikisinde de bir etkin sahip kalır; aynı davet iki kez kabul edilir, tek üyelik; kabul ile geri çekme; kabul ile firma hesabından çıkarma; `manager`'ın yeniden etkinleştirmesi ile firma hesabından çıkarma; taraf ekleme ile kurulumu geri alma; aynı e-postaya iki davet, tek açık satır.
- Son sahip tetikleyicisi: yönetici hesapla doğrudan güncelleme ve silme, iki bağlantıdan eşzamanlı güncelleme `QK014`; tek deyimde devir geçer.
- Firma hesabından çıkarma: sahip olmayan kişi, çok projeli kişi, arşivli proje, başka hesaptaki üyelik dokunulmaz.
- Yalıtım: A'nın sahibi B'nin projesi, üyesi ve davetiyle her işlevi dener; `not_found`, satır değişmez, kilit alınmaz. Yetki, katalog, izin listesi ve `kysely-types` testleri güncellenir.

**Var olan testlerden kırılacaklar.** Anlamları korunarak uyarlanır; hiçbir test silinmez, tetikleyici ya da yetki test geçsin diye gevşetilmez:

| Test | Neden kırılır | Nasıl uyarlanır |
| --- | --- | --- |
| `db/tests/accounts-create.test.ts`, "a replay needs the creator to be a member still" (tek sahibin satırı silinir) | `QK014` | Önce ikinci bir sahip eklenir. Aynı senaryo pasif satırla da denenir: tekrar istek yine `conflict` |
| `db/tests/install-lock.test.ts`, `ROLE_TAKEN` kullanan testler (tek sahipli hesap) | `QK014` | Hesaba ikinci bir sahip eklenir; bekleyen çağrının `forbidden` beklentisi aynen kalır. Pasife alma için aynı yarış `not_found` ile eklenir |
| `db/tests/install-roles.test.ts`, `member_inactive` bekleyen test | Pasif sahip artık etkinleşir | `granted` ve etkin satır beklenir |
| `db/tests/isolation.test.ts` satır 76 ve 241 (`NO_APP_INSERT`) | `invitation` ve `party` eklemeye kapanır | Listeye iki tablo yazılır; bu tabloların başka projeden görünmezliği yönetici hesapla eklenen satırlarla sınanır |
| `db/tests/privileges.test.ts` satır 28 ile 46 | Aynı ve `party_id` | Beklenen yetki listeleri güncellenir |
| `db/tests/privileges.test.ts` satır 271 ile 286 (uygulama `party` ekler, yabancı anahtar sınanır) | `party` eklemeye kapanır | Deneme, uygulamanın eklemeye devam ettiği `operation` tablosuna taşınır |
| `db/tests/accounts-guards.test.ts` satır 155 (`party_id` güncellenebilir) | Yetki alınır | Artık reddedildiği sınanır |
| `db/tests/helpers/seed.ts` | Her taraf aynı ad (`Party`), davette `token_hash` yok | Benzersiz ad ve rastgele özet |
| `apps/api/src/projects/install/install.db.test.ts`, tek sahibin rolü istek sürerken düşer (**3d-1**) | `QK014`, istek 500 döner | Hesaba ikinci bir sahip eklenir; 403 beklentisi aynen kalır (yetki yarışını sınayan testtir, beklenti 500'e çevrilmez) |
| Aynı dosya, pasif üyelikte 409 `member_inactive` (**3d-1**) | Pasif sahip artık etkinleşir | 201 ve etkin üyelik beklenir |
| `apps/api/src/projects/install/revert.db.test.ts`, davet geri almayı engeller (**3d-2a**) | `party_id` boş olamaz, özet zorunlu | Davet uydurma bir taraf ve rastgele özetle eklenir |
| `apps/api/src/projects/install/speed.db.test.ts`, 5.000 davetlik hazırlık (**3d-2a**) | Rol, taraf ve özet yok | Hazırlık bu üçünü ve benzersiz e-postaları yazar; ölçülen büyüklük aynı kalır |

Uyarlama, testi kıran göçle **aynı parçada** yapılır; 3d-3a'ya bırakılırsa ana dal arada kırık kalır. `revert.db.test.ts` 3d-2a'da uyarlandı, `membership` satırının geri almayı engellemediği de orada sınanır.

API ve ekran: her sonucun HTTP kodu; bağlantının yalnız ilk cevapta geldiği; günlükte anahtar, özet, e-posta olmadığı (`privacy.db.test.ts` kalıbı); önizlemenin tam e-postayı döndürmediği; `/invite` için girişsiz, kayıt sonrası dönüş, yanlış hesap, sayfa yenileme, depolama kapalı durumları; anahtarın adres çubuğunda ve `next` içinde kalmadığı; uçtan uca 1. ölçüt.

**Bozma testleri** (her biri en az bir testi düşürmelidir):

1. `app_can_see_project` içinden `active` koşulu çıkarılır.
2. `app_my_accounts` ikinci parçasındaki `active` koşulu çıkarılır.
3. Son sahip tetikleyicisi kaldırılır.
4. Tetikleyicideki hesap kilidi kaldırılır (eşzamanlı güncelleme).
5. Kabulde e-posta karşılaştırması kaldırılır; ayrıca davet açarken e-posta kırpılmaz.
6. Kabulde kilit altındaki ikinci durum okuması kaldırılır.
7. `app_invitation_accept` tablodaki özeti anahtar olarak kabul eder (aldığı değeri özetlemeden karşılaştırır).
8. Kabulde davet edenin düzeyi yeniden hesaplanmaz.
9. Yönetim yetkili rol ölçütünden `ai_spend` ya da `definition` çıkarılır.
10. `party_scope` denetimi "`own` ise taraf iste" biçimine çevrilir (`assigned` değeri tarafsız geçer).
11. `party_kind` uyumu atlanır.
12. `manager` kendi rolünü değiştirebilir.
13. Taraf ekleme proje satırını kilitlemez.
14. Firma hesabından çıkarma yalnız `account_member` satırına bakar (sahip olmayan çalışan içeride kalır).
15. Firma hesabından çıkarma açık davetleri geri çekmez.
16. Firma hesabından çıkarma hesap süzgecini unutur (başka hesaptaki üyelik de kapanır).
17. `INSTALL_TABLE_CLASSES` içinde `membership` ayrımı kaldırılır.
18. Önizleme tam e-postayı döndürür.
19. `invite_miss` sayacı hata cevabında geri alınan bir işlemde çalıştırılır; ayrıca sayaç doluyken geçerli davet de durdurulur.
20. `manager`, sahibin yönetici davetini düşürebilir: aynı e-postaya yeni davetle, pasif kişiyi yeniden etkinleştirerek ya da pasif kişiye bir daha "Projeden çıkar" diyerek (üçü ayrı ayrı).
21. Uygulama rolüne `invitation` üzerinde `INSERT` geri verilir.
22. Üyelik yazması `operation` satırı bırakmaz.
23. `manager`, firma hesabından çıkarılmış kişiyi yeniden etkinleştirebilir.
24. Aynı kişi `manager`'ın başka projeden davetini kabul edebilir.
25. `app_project_access` içinde `active` koşulu `on`'dan `where`'e taşınır (projede kalan eski sahip projeyi açamaz).
26. `app_account_owner_add` yalnız `active` yazar, `account_role` yazmaz.
27. Yönetim yetkili rol ölçütünde `is distinct from` yerine `<>` kullanılır (`ai_spend` alanı olmayan rol).
28. Pasif satırdaki yönetici rolü "yönetim yetkili üye" sayılmaz.
29. Tekrar istek e-postayı karşılaştırmaz (değişmiş e-posta `replayed` alır).
30. `invitation_frozen` e-posta gizlerken başka bir sütunun da değişmesine izin verir.
31. "Son olay" `seq` yerine `created_at` ile bulunur.
32. Yeniden etkinleştirme açık daveti kapatmaz.
33. Sahip çıkarmada kilit altındaki ikinci yetki denetimi kaldırılır.
34. Davet açma eski daveti yalnız süresi dolmamışlar arasında arar.
35. Toplu geri çekme `email_hidden_at` koşuluna bakmaz.
36. `app_account_person_remove` yalnız etkin üyeyi kabul eder.
37. Kurulumun etkinleştirdiği satırda `activated_at` yazılmaz.
38. `app_project_member_set` görülen durumu karşılaştırmaz ya da kilitten önce okur.

## Parçalar ve sıra

Ön koşul: 3c'nin bütün parçaları ana dalda. Aynı anda çalışan her ajan kendi çalışma ağacında (`git worktree`) yazar. Her satır ayrı dalda biter ve ayrı denetlenir.

| Dalga | Parça | İçerik |
| --- | --- | --- |
| 0 | **Sınır göçü** (3d'nin parçası değil, önerilen ön adım) | 17. karar: `app_account_create` 3, `app_project_create` 10; testler ve hız notu. 3d-1 aynı işlevleri yeniden tanımladığı için **önce** yazılması önerilir; sonra yazılırsa biri ötekinin değişikliğini sessizce geri alabilir. Proje sahibi 22 Aralık 2026'da "şimdi" dedi: `0010_account_project_caps.sql`. 3d-1 iki işlevin gövdesini 0008'den değil **0010'dan** alır |
| 1 | **3d-0 Web ortak dosyaları** | `contract.ts` tipleri ve hata kodları; `messages.ts` metinleri; `routing.ts` içindeki yeni `Page` türleri ve adresler; `App.tsx` içindeki `titleKey`, `pageKey` ve sayfa seçimi; üç boş sayfa; `test/harness.tsx`; ortak biçim dosyaları. `access.peopleLevel` ayrıştırması **isteğe bağlıdır** (yoksa `null`): zorunlu olsaydı sunucu göndermeden önce proje sayfası `unknown_error` verirdi |
| 1 | **3d-1 Hesap üyeliği (veri tabanı)** | `account_membership`: sütunlar (`project_member.activated_at` dahil), olay tablosu, tetikleyiciler, dokuz işlevin yeniden tanımı, sahip ekleme ve kaldırma, olay listesi, pasif sahip matrisi |
| 2 | **3d-2a Tablolar, taraf ve yetki yardımcıları** | `invitation_tables`; yetki daraltması ve kırılan testler; bütün yardımcılar; `app_project_people_level`, `app_project_roles`, `app_party_add`, `app_party_update` |
| 3 | **3d-2b Üye işlevleri** | `app_project_members`, `app_project_member_set`, `app_project_member_deactivate`, `app_project_join`, `app_account_people`, `app_account_person_remove` |
| 3 | **3d-2c Davet işlevleri** | `app_invitation_create`, `app_invitation_revoke`, `app_project_invitations`, `app_invitation_preview`, `app_invitation_accept` |
| 2 | **3d-3 Sunucu** | 3d-3a proje kişileri, taraf ve davet (`ipKey` taşınması burada; `INSTALL_TABLE_CLASSES` değişikliği 3d-2a'da yapıldı); 3d-3b hesap kişileri. Sahte depoyla başlar; veri tabanı testleri 3d-2b ve 3d-2c birleşince eklenir |
| 2 | **3d-4a Kişiler ekranları** | Proje ve firma hesabı kişileri, davet formu; yalnız kendi yeni dosyaları |
| 2 | **3d-4b Davet sayfası** | `/invite` sayfası, `main.tsx` içinde anahtarın alınması, saklama, gerçek tarayıcı geçmişi denemesi |
| 4 | **3d-5 Birleştirme** | `peopleLevel` zorunlu yapılır; uçtan uca test, hız ölçümü, dokümanlar, deneme senaryosu |

- **Aynı anda yazılabilir:** 3d-0 ile 3d-1; 3d-2a, 3d-3, 3d-4a ve 3d-4b; sonra 3d-2b ile 3d-2c.
- **Aynı anda yazılamaz:** sınır göçü ile 3d-1; 3d-1 ile 3d-2a (ortak yardımcı); 3d-3a ile 3d-3b (aynı depo dosyası, aynı ajanda sırayla).
- **Ortak web dosyaları yalnız 3d-0'da değişir.** 3d-4a ya da 3d-4b bunlarda bir eksik bulursa kendisi değiştirmez, koordinatöre bildirir; küçük bir ek parça olarak ana dala girer.
- **Ortak veri tabanı dosyaları** (`exposure.ts`, `db/migrations/README.md`): 3d-2b ve 3d-2c yalnız satır ekler; ikinci birleşen çakışmayı çözer.
- **Göç numarası birleştirme sırasında verilir.** Dalda sıradaki boş numara kullanılır; araya başka göç girdiyse birleştirmeden önce yeniden adlandırılır ve veri tabanı testleri yeniden çalışır. Ana dala girmiş göç yeniden adlandırılmaz.

**Güncellenecek dokümanlar:** `docs/03` satır 72 (taraflar tabloda) ve `docs/04` (sütunlar, işlevler, `operation.kind`, yeni tablo, yetkiler, tablo sayısı); `docs/01` satır 90 (1. iş kararına göre); karar 0008 yetki tablosu notu; karar 0010 satır 177 ve §4 (davet anahtarı); karar 0011 "Sonradan karara bağlananlar" 1 ile 3; karar 0012 §5, §6, D3; `docs/05` İş 3 ölçütleri ve **İş 4'e beş madde**: (1) bir rolün yönetim yetkisini (`definition`, `manage_users`, `ai_spend`) artıran ya da yeni yönetim yetkili rol ekleyen yamayı yalnız hesap sahibi uygular, yoksa proje yöneticisi veremediği yetkiyi bir role ekleyerek verebilir; (2) "tanımı düzenleyebilecek kimse kalmıyorsa" koruması üye çıkarma, rol değiştirme ve firma hesabından çıkarmayı da kapsar; (3) bir rolü kaldıran yama, aynı işlemde o rolü taşıyan üyelikleri (pasif olanlar dahil) ve kapanmamış davetleri de temizler; yoksa rol ileride aynı adla geri gelince eski satır kendiliğinden yetki kazanır (3d-2a denetiminde denendi: düzeyi olmayan kişi `manager` oldu); (4) geçmiş ekranında `membership` satırları kişi listesinin görme kuralına bağlanır; (5) `app_people_level` ve `app_role_check` tek yetki katmanına bağlanır; `db/migrations/README.md` (`QK014`, satır 62); `docs/acik-kararlar.md`; `docs/sozluk.md` (davet, taraf, pasif üyelik, hesap sahibi); `CLAUDE.md` "Hazır dosyalar"; `docs/bekleme-listesi.md` (davet e-postası, e-posta doğrulama, kayıt kapalıyken davetle kayıt, toplu davet, projeden kendi isteğiyle ayrılma, taşeronun kendi elemanını davet etmesi; ilk gerçek kullanıcıdan önce: davet e-postasını gizleyen temizlik işi ve davet sayfasının aydınlatma metni); `docs/acik-kararlar.md` "Ertelenenler": kayıt kapalıyken davetle kayıt.

## Deneme senaryosu (proje sahibine)

1. Projenizde "Kişiler"e girin (ilk taraf ya da davetten sonra bu projede paket kurulumu geri alınamaz; deneme projesi kullanın). "Kişi davet et"e tıklayın, "Taraf ekle" ile uydurma bir taşeron ekleyin, "Taşeron kalite sorumlusu" rolünü seçin, uydurma bir e-posta yazın.
2. Çıkan bağlantıyı kopyalayın ve gizli pencerede açın. "Hesap oluştur" deyip aynı e-postayla hesap açın, daveti kabul edin. Yeni kişinin yalnız bu projeyi gördüğüne bakın.
3. Aynı bağlantıyı yeniden açın: kullanılmış olduğunu söylemeli.
4. Firma hesabınızın "Kişiler" sayfasında kendi yanınızdaki "Sahipliği kaldır" düğmesinin kapalı olduğunu ve nedenini görün.
5. Yeni kişiyi "Firma hesabından çıkar". Gizli pencereyi yenileyin: proje artık görünmemeli.

## Gerekçe

- Üyelik, davet ve taraf satırlarını yalnız işlevlerin yazması, karar 0011 §5'teki çizgiyi üyeliğe taşır; tanımın kendisi bu çizginin dışındadır (Bilinen sınırlar).
- Yeniden göndermenin yeni davet olması, anahtar değiştiren ayrı bir yolu ve onun hatalarını ortadan kaldırır.
- Kabulde her şeyin yeniden denetlenmesi, davetle kabul arasındaki 7 günde değişen yetki ve rolleri yakalar.
- Son sahip kuralının tetikleyicide de durması, ileride yazılacak işlevleri de bağlar.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Anahtarı adres yolunda ya da sorguda taşımak | Sunucu ve vekil günlüklerine, `Referer`'a ve bağlantı önizlemelerine düşer |
| Anahtarı gizli anahtar ve davet kimliğinden türetip her an gösterebilmek | Sızan tek gizli anahtar bütün açık davetleri açar |
| E-postayı bağlantı sayfasında tam göstermek | Bağlantıyı bulan kişi o adresle kaydolabilir |
| Davetsiz, e-postayla doğrudan üye eklemek | Adresin kayıtlı olduğunu ele verir; kişinin rızası olmaz |
| Sahipliği bırakan kişiye `member` hesap rolü vermek | 15. karar tek rol kullanır; ekranda karşılığı olmayan bir rol doğardı |
| Tarafı tanımda tutmak ya da iki yerde eşitlemek | §4 |
| Uyuşmayan e-postaları sayan `invite_match` sayacı | Davete bağlıysa gerçek davetliyi kilitler; istemci adresine bağlıysa kayıt sınırından fazlasını vermez |
| Davetlinin e-postasını ayrı tabloda tutmak | Aynı satırın tek sütunu için ikinci bir proje tablosu ve yalıtım; dar bir tetikleyici istisnası yeter |
| Üyelik geçmişi için ayrı proje tablosu | `operation` aynı soruya (kim, ne zaman, ne yaptı) cevap verir |

## Bu parçada olmayanlar

E-posta gönderme ve doğrulama; toplu davet; projeden kendi isteğiyle ayrılma; rol oluşturma ve değiştirme, rol ve kapsamların kayıtlara uygulanması (İş 4); üçüncü taraf muayenenin yalnız atanan işleri görmesi (İş 4); firma hesabı açma izni (karar 0011, 5); ayrılan kişinin açık görevlerini devretme (iş akışlarıyla).

## Bilinen sınırlar

- E-posta doğrulaması yok (§5): bağlantı ve adres birlikte başkasının eline geçerse o kişi daveti kabul edebilir. Biri davetlinin adresiyle önceden kaydolmuşsa davetli ne kaydolabilir ne girebilir; parola sıfırlama gelene kadar başka adrese davet edilir.
- Proje yöneticisi, kendine ait ikinci bir adresi başka tarafın rolüyle davet edip iki yerden onay verebilir. Program iki adresin aynı kişi olduğunu bilemez; davet ve kabul geçmişte görünür. Hesap sahibi için de aynıdır.
- **Tanım erişimin girdisidir.** `manager` düzeyi geçerli tanımdan okunur ve uygulama rolü geçerli tanımı değiştirebilir. Kapsam içindeki hatalı bir işleyici bir role yönetim yetkisi ekleyerek kişiyi yönetici yapabilir; hesap sahipliği bu yolla kazanılamaz. Bugün tanımı yalnız paket kurulumu yazar. İş 4 tanım düzenlemeyi açarken yukarıdaki (1) numaralı maddeyle kapatır. **Değişiklik (4-5a, 0018 göçü):** uygulama rolü geçerli tanımı artık değiştiremez; onu yalnız `app_install_set_definition` yazar ve kurulu bir projede başka bir tanımı geçerli yapmaz (karar 0014 §14). Kalan: tanımsız projede kurulum yapan işleyicinin yazdığı belge.
- Davetlinin adresini bilen ve bağlantıyı ele geçiren kişiyi kayıt sınırı durdurmaz; sınır yalnız adresi bilmeyenin deneme sayısını azaltır (§5).
- Davet e-postasını gizleyen iş yazılana kadar adresler durur; yazıldıktan sonra da eski yedeklerde kalır.
- İş 4'e kadar roller yalnız saklanır. `third_party` rolü bugün bütün tarafları görür tanımlıdır; kayıt uç noktaları açılmadan önce İş 4 bitmelidir.
- Bir hesap sahibi ötekini, hesabı açan kişi dahil, tek başına çıkarabilir (2. iş kararı); olay öteki sahiplere görünür, çıkarılana görünmez. Kurtarma yolu yoktur (22. karar).
- Tarafı taşeron olan kişiye bütün firmaları gören rol verilebilir; ekran uyarır, sunucu engellemez (§3).
- Yanlış "Firma hesabından çıkar" tek tuşla geri alınmaz; her projede üye yeniden etkinleştirilir (eski rol seçili gelir).
- `canRevert` üyelere bakmaz (karar 0012). Sahipliği bırakıp projede kalan kişi varken "Kurulumu geri al" düğmesi açık görünür, basılınca `install_in_use` (409) alır. 3d-4a bu cevabın iletisine nedenini ekler: projede hesap sahibi olmayan etkin bir üye var.
- 500 kişi sınırı yalnız davet açarken sorulur (§9). Pasif bir üyeyi yeniden etkinleştirmek toplamı sınırın üstüne çıkarabilir; sınır kötüye kullanım frenidir, kesin bir üst sayı değildir.
- Hesap sahibi, firma hesabından çıkarılmış birini hiç bulunmadığı bir projeye davet eder ve proje yöneticisi bu daveti yenilerse, yeni bağlantı kabulde `invitation_outdated` verir ve nedeni yöneticiye görünmez. Bilerek böyledir: davet açarken ret, o adresin çıkarılmış birine ait olduğunu söylerdi. Hesap sahibi yeniden davet edince düzelir.
- Hesapta kurulu proje yoksa ikinci sahip eklenemez, çünkü davet projeye yapılır.
- Çıkarıldığı anda süren bir istek tamamlanır; sonrakiler reddedilir.
- Davet edenin yetkisi rol değişikliğiyle kalkarsa davet listede açık görünür, kabul edilince `invitation_outdated` verir.
- Kayıt kapalı sunucuda hesabı olmayan kişi daveti kabul edemez.
- Davet bağlantısının tamamı tarayıcıda kalır: Chrome ve Edge'in genel geçmişinde ve oturum geri yükleme dosyalarında durduğu görüldü (22 Aralık 2026; Firefox ve Safari denenmedi), sayfa bunu silemez; ilk adres, sayfa kapanana kadar tarayıcının `performance` kaydında da durur (ileride hata izleme aracı eklenirse bu alan süzülmelidir). `#` işareti `%23` yazılmış bağlantı çalışır, ama anahtar ilk sayfa isteğinde ve ardından gelen JS ve CSS isteklerinin `Referer` başlığında kendi sunucumuza gider; vekil sunucu günlüğünde `/invite%23` ile başlayan yol ve `Referer` maskelenmelidir. Kalan koruma tek kullanım, 7 gün ve e-posta eşleşmesidir.
- Ayrılan kişinin açtığı firma hesapları kendi sayı sınırından sayılmayı sürdürür (`account.created_by`).

## Ne ters gidebilir

| Risk | Tasarımın cevabı |
| --- | --- |
| Pasif sahip, `active` bakmayan eski bir işlevle erişmeyi sürdürür | Sekiz işlev yeniden tanımlanır; bütün işlevleri gezen matris; bozma 1, 2 |
| Sahip olmayan çalışan ayrılır, "firma hesabından çıkar" hiçbir şey yapmaz | İşlem kişiyi kullanıcı kimliğiyle alır; bozma 14 |
| İki sahip aynı anda birbirini çıkarır, hesap sahipsiz kalır | Hesap satırı kilidi ve tetikleyici; bozma 3, 4 |
| Bağlantı başkasına iletilir | E-posta eşleşmesi, maskeli adres, kaydın saatte 10 sınırı, tek kullanım, 7 gün, görünür başlama zamanı; kalan açık Bilinen sınırlar'da ve 3. iş kararında |
| Veri tabanı bağlantısını ele geçiren biri davet özetini okuyup kullanır | Tabloda `sha256(h1)` durur, işlev `h1` ister; bozma 7 |
| Bağlantı günlüklere ya da önizleme robotlarına sızar | `#` sonrası bizim sunucumuza gitmez, veri tabanına `h1` gider, `GET` hiçbir şeyi değiştirmez, günlük testi; iletiyi taşıyan hizmete karşı koruma yoktur (§5) |
| Çıkarılan kişi eski davetiyle ya da kendi yaptığı davetle geri döner | Açık davetler aynı işlemde geri çekilir; kabulde davet edenin yetkisi yeniden denetlenir; bozma 8, 15 |
| Proje yöneticisi başka yönetici atar ya da kendini yükseltir | Yönetim yetkili rolü yalnız sahip verir, yönetici kendine dokunamaz; bozma 9, 12, 27, 28; tanım üzerinden yol İş 4 maddesi (1) |
| Hesap sahibinin çıkardığı kişiyi proje yöneticisi geri alır | `person_removed` kuralı hem etkinleştirmede hem kabulde; bozma 23, 24, 31 |
| Yanlış kişi hesap sahibi yapılır ve kurucuyu çıkarır | Açık uyarı penceresi, sahiplere görünen olay listesi; kural 2. iş kararında |
| Katılmayan davetlinin e-postası sonsuza kadar kalır ve silme talebi karşılanamaz | Tablo gizlemeye hazır; süre 8. iş kararı; bozma 30 |
| Taşeron çalışanına "Salt okunur" verilir, bütün firmaları görür | `sees_all` uyarısı ve onay kutusu (§3) |
| Kırılan eski testler düzeltilirken yarış testi zayıflar | Testler'deki uyarlama tablosu; denetçi bu testlerin farkına ayrıca bakar |
| Tarafsız taşeron rolü her şeyi ya da hiçbir şeyi görür | `all` olmayan her kapsamda taraf zorunlu, tür uyumu; bozma 10, 11 |
| Taraf ya da üye, kurulum geri alınırken eklenir; tanımsız projede üye kalır | Proje satırı kilidi; bozma 13 |
| Üyelik işlem satırı, boş projede kurulumu geri almayı kapatır | `operation` koşulunda `membership` ayrımı; bozma 17 |
| Üyeliği pasif tek sahip projeye hiç paket kuramaz | `app_project_install_roles` sahibin satırını etkinleştirir |
| Dış firmadan biri yanlışlıkla hesap sahibi yapılır, bütün projeleri görür | Onay penceresinde e-posta ve taraf, ana yüklenici dışında ek uyarı; sahiplik hemen kaldırılabilir |
| Bir kişinin çıkarılması başka firmanın hesabını etkiler | Her sorgu hesap kimliğiyle süzülür; bozma 16 |
| Davet cevabı kaybolur, yönetici bağlantıyı bulamaz | Aynı istek `link: null` döner, ekran yeni bağlantı önerir |
| Aynı e-postaya iki farklı rolle iki açık davet | Kısmi benzersiz dizin; yeni davet eskisini kapatır |
| Hatalı işleyici kapsam içinde üyelik ya da davet satırı yazar | Uygulama rolünden yazma yetkileri alınır; bozma 21. Tanım üzerinden dolaylı yol Bilinen sınırlar'da |
| Sayı sınırı göçü ile 3d-1 aynı işlevi yazar, biri ötekini geri alır | Sınır göçü önce; gövde farkı denetçiye verilir; sınır testleri ve pasif sahip matrisi düşer |

## Proje sahibinin onayladığı iş kararları

22 Aralık 2026'da sekizinde de A seçildi. Soruların sorulduğu hali kayıt için durur; 1 ile 8, `docs/acik-kararlar.md` içinde 28 ile 35 numaralı kararlardır.

1. **Projeye kişiyi kim davet etsin ve çıkarsın?**
   - A (öneri): Siz (hesap sahibi) ve o projenin "Proje yöneticisi". Yeni gelen inspektör aynı gün işe başlar.
   - Proje yöneticisi başka bir proje yöneticisi atayamaz, size dokunamaz.
   - B: Yalnız hesap sahibi. Kimin girdiği tek elden yönetilir, ama her giriş ve çıkış için siz beklenirsiniz.
2. **Bir hesap sahibi, öteki hesap sahibini tek başına çıkarabilsin mi?** Firma hesabını açan kişi de buna dahil.
   - A (öneri): Evet. Kimin kimi çıkardığı öteki sahiplere görünür. Yalnız çok güvendiğiniz kişiyi sahip yapın: sizi de çıkarabilir.
   - B: Hayır, herkes sahipliği yalnız kendisi bırakır. Kimse sizi çıkaramaz, ama ulaşılamayan bir sahip de çıkarılamaz.
3. **Daveti kabul eden kişi projeye hemen mi girsin?**
   - Risk: Bağlantı başkasının eline geçer ve o kişi davetlinin e-posta adresini de bilirse, davetli henüz kaydolmamışken onun yerine girebilir.
   - A (öneri): Hemen girer. Kimin ne zaman girdiği listede görünür; yanlış kişiyse çıkarırsınız.
   - B: Davet eden bir kez daha onaylar. Yanlış kişi içeri giremez, ama yeni gelen onay bekler.
4. **Firma hesabından çıkardığınız kişiyi proje yöneticisi yeniden ekleyebilsin mi?**
   - A (öneri): Hayır, yalnız hesap sahibi. Ayrılan kişi siz istemeden geri gelemez.
   - B: Evet, kendi projesine ekleyebilir. İş beklemez, ama kararınız haberiniz olmadan geri alınabilir.
5. **Hesap sahipliğini bırakan ama şirkette kalan kişi projelerinde kalsın mı?** (Şirketten ayrılan zaten hepsinden çıkar.)
   - A (öneri): Kalsın, yalnız kendi projelerini görsün. İşi yarım kalmaz.
   - A'nın sonucu: Paketi kendisi kurduğu projede yöneticidir; kişi davet etmeyi sürdürür ve o orada oldukça paket kurulumu geri alınamaz.
   - B: Bütün projelerden çıksın, gerekirse yeniden eklensin. Daha sıkıdır, ama süren iş kesilir.
6. **Davet edilen herkesin hangi firmadan olduğu yazılsın mı?**
   - A (öneri): Evet. Taşeron çalışanına yanlışlıkla işveren rolü verilemez. İlk davetten önce kendi firmanızı da eklersiniz.
   - B: Yalnız taşeron ve NDT firması gibi rollerde. Davet daha hızlıdır, ama bazı kişilerin firması boş kalır.
   - İkisinde de: "Salt okunur" rolü kime verilirse bütün firmaların kayıtlarını görür; ekran uyarır.
   - Sahada bir kişi aynı projede iki firma adına çalışır mı? Program buna izin vermiyor.
7. **Projedeki kişilerin adını, e-postasını, rolünü ve firmasını kim görsün?**
   - A (öneri): Hesap sahibi ve proje yöneticisi. Taşeron, öteki taşeronun ekibini görmez.
   - B: Herkes ad, rol ve firmayı görsün, e-postayı görmesin. Kalite mühendisini bulmak kolaylaşır, ama firmalar birbirinin ekibini görür.
8. **Davet edilip hiç katılmayan kişinin e-postası ne kadar dursun?**
   - A (öneri): 90 gün, sonra gizlensin. Davetin yapıldığı bilgisi kalır, adres görünmez.
   - B: Süresiz dursun. Eski davetlere bakmak kolaydır, ama kaydolmamış birinin kişisel bilgisini saklamış olursunuz.
   - Hukuki yönünü danışmanınıza sorun.

**Sorulmaz, bilgi verilir:** davet 7 gün geçerlidir; bir projede günde en çok 100 davet, en çok 500 kişi ve 200 firma olur. Sayılar sonradan değiştirilebilir.

**B seçilseydi tasarımda ne değişirdi** (karar ileride yeniden açılırsa diye):

| Soru | Değişen |
| --- | --- |
| 1 | Davet yetkisi listeyi görmekten ayrılır: `app_people_level` üçüncü bir düzey (`viewer`) döndürür; eski `manager` listeyi görür (7-A bozulmaz), davet edemez, rol değiştiremez, çıkaramaz |
| 2 | `app_account_owner_remove` ve `app_account_person_remove`, hedef etkin bir sahip ve çağıran değilse `forbidden` döner; son sahip kuralı kalır |
| 3 | Kabul "onay bekliyor" durumu yazar; bir işlev ve bir ekran adımı eklenir. 3d-2a'dan önce bilinmelidir |
| 4 | `person_removed` denetimi `manager`'a uygulanmaz; olay yine yazılır |
| 5 | Sahipliği kaldırma, firma hesabından çıkarmayla aynı işlem olur. A, 14. karardaki "projeler de kapanır" kuralını yalnız şirketten ayrılmaya bağlar. 3d-1'den önce bilinmelidir |
| 6 | `party_id` kısıtı yazılmaz, taraf davette isteğe bağlı olur. Taraf boşken roller arasında birden çok `party_kind` (`any` dışında) varsa `party_mismatch`; yoksa bir kişi hem yüklenici hem işveren rolü taşırdı |
| 7 | `app_project_members` düzeyi olmayan üyeye e-postasız satır döndürür; salt okunur liste eklenir |
| 8 | Yalnız temizlik işi yazılmaz; tablo yapısı aynı kalır |

## Açık sorular

1. Sayı sınırları: kapandı (22 Aralık 2026, 0010 göçü; sınırın üstünde kalmış satırların kuralı karar 0011, "Sonradan karara bağlananlar" 4).
2. Kabul ölçütleri: kapandı; "Testler" başındaki dört ölçüt `docs/05-faz1-is-listesi.md` İş 3'e eklendi.
3. Kayıt ayarla kapalıyken davetli kişi kaydolabilsin mi? Karar 0010 §8 ve `docs/acik-kararlar.md` 7. karar sessiz. Taslak "hayır" sayar. Pilotta kayıt açık olduğu için ertelendi (`docs/acik-kararlar.md`, "Ertelenenler").

## Birinci denetimden sonra değişenler

| Bulgu | Nerede | Ne değişti |
| --- | --- | --- |
| Y1 | §5, §9 kabul sırası, Vazgeçilen seçenekler | `invite_match` sayacı ve koruma iddiası çıkarıldı; gerçek fren (kaydın saatte 10 sınırı) ve sınırı yazıldı; uyuşmazlık günlüğe yazılır |
| Y2 | §1, §3, §9, 4. iş kararı, bozma 23, 24, 28, 31 | Çıkarılmış kişiyi yalnız hesap sahibi geri alır; `person_restored` olayı; pasif satırdaki eski rol sayılır; davet cevabı kayıtlılığı sızdırmaz |
| Y3 | Bağlam, §9, Gerekçe, Bilinen sınırlar, İş 4 maddesi (1) | İddia doğrudan yazmaya daraltıldı; tanım üzerinden dolaylı yol açıkça yazıldı |
| Y4 | §8, §13, `app_account_events`, 2. iş kararı | Sahibin sahibi çıkarması soruldu; olaylar ekranda görünür; uyarı penceresi |
| Y5 | §2, §9 `invitation_tables`, 8. iş kararı, bozma 30 | E-posta sonradan gizlenebilir (`email_hidden_at`, dar tetikleyici istisnası); temizlik işi ve aydınlatma metni ilk gerçek kullanıcıdan önce |
| Y6 | Testler, uyarlama tablosu | Kırılacak testler ve anlamı korunarak nasıl uyarlanacağı; `install-roles` testi eklendi |
| O1 | §3, §13, 6. iş kararı | `sees_all` uyarısı ve ek onay kutusu |
| O2 | §2, §9, §12 | `btrim`, `auth_email_ok`, `CHECK`, `QK010` alan hatası |
| O3 | §3, §9, §12 | `app_project_roles`; TypeScript'te ikinci ölçüt yok |
| O4 | §3, bozma 27 | Ölçüt SQL olarak, `is distinct from` ile; `manage_users` yokluğunun anlamı |
| O5 | §3, §8 | Etkin olmayan hesapta ekleme reddedilir, çıkarma çalışır; `not_found` ve `forbidden` ayrımı |
| O6 | §7, §13, İş 4 maddesi (2) | Engellenmez, onay penceresinde söylenir |
| O7 | §7, `app_project_join` | Sahip yalnız kendine rol verebilir |
| O8 | §7, `activated_at` | Üyeliğin başlama zamanı ayrı sütunda |
| O9 | §2, §4, bozma 29 | Tekrar isteğin ölçütü |
| O10 | §7, bozma 32 | Yeniden etkinleştirme açık daveti geri çeker |
| O11 | §5, §9, bozma 7 | İki katlı özet (`h1`); anahtar veri tabanına gitmez |
| O12 | §5, bozma 19 | Önce arama, yalnız bulunamayan sayılır |
| O13 | §5, §6 | İddia bizim sunucumuzla sınırlandı; tarayıcı geçmişi denenecek |
| O14 | §8, bozma 26 | Rol ve etkinlik birlikte yazılır |
| O15 | Parçalar | Web ortak dosyaları 3d-0'da; `peopleLevel` önce isteğe bağlı; 3d-2 üçe bölündü; göç numarası birleştirmede; sınır göçü önce |
| D1, D2 | Bağlam, §9 | İşlev başına koşulun yeri; gövde farkı denetçiye |
| D3 | §1 | Ona yapılan ve onun yaptığı davetler, bütün projelerde |
| D4 | §4 | Kullanılmamış tarafın türü değişebilir |
| D5 | §9, iş kararları "bilgi" | Sayılar proje sahibine söylenir |
| D6 | §8, §9 | `TRUNCATE` tetikleyicileri |
| D7 | §7, §11 | Eski rol seçili gelir; ortak `event_id` |
| D8 | §12 | Özetin `beforeScope` ile geçişi; `ipKey` ortak yere |
| D9 | §11, İş 4 maddesi (4) | Geçmiş ekranı kişi listesinin kuralına bağlanır |
| S1 ile S8 | İş kararları | Sekiz soru, önem sırasıyla ve kısaltılmış; "B seçilirse" notları ayrı tabloda ve düzeltilmiş |

**Kabul edilmeyen bulgular:** yok. Dört yerde denetçinin önerisinden farklı bir çözüm seçildi:

- Y1: denetçinin iki seçeneğinden sayacın çıkarılması seçildi; bu yüzden önerdiği sayaç bozma testi yazılmadı.
- O8: tarih son davetten ya da son işlemden okunmaz, `activated_at` sütununda durur. Davetsiz yeniden etkinleştirmeyi de doğru gösterir ve büyüyen `operation` tablosunda arama gerektirmez.
- O15: 3d-2 iki değil üç parçadır; tablo ve yardımcılar ayrı bitince üye ve davet işlevleri aynı anda yazılabilir.
- O1: ek onay yalnız ekrandadır, sunucu reddetmez; yöneticinin bilerek verebileceği bir roldür ve yetkinin kendisi değişmez.

## İkinci denetimden sonra değişenler

İkinci denetçi iki göçü ve işlevlerin çoğunu kısa karşılıklarıyla PostgreSQL 18'de çalıştırdı: yüksek bulgu yok, 5 orta, 6 düşük. Birinci tablodaki aynı harfli kodlarla karışmasın diye burada "2." ile yazılır.

| Bulgu | Nerede | Ne değişti |
| --- | --- | --- |
| 2.O1 | Testler, uyarlama tablosu | Kırılacak dört API veri tabanı testi ve hangi parçada uyarlanacakları eklendi |
| 2.O2 | §2, §3, bozma 20 | Yönetici, sahibin yönetici davetini üyelik yolundan da düşüremez |
| 2.O3 | Testler, bozma 33 | Birbirini çıkarma `not_found`, kendini çıkarma `last_owner` |
| 2.O4 | §2, bozma 34, 35 | "Kapanmamış" ve "kullanılabilir" ayrıldı; gizlenmiş satıra dokunulmaz |
| 2.O5 | §1, §9 `app_account_people`, §13, bozma 36 | Pasif üyeler de listelenir ve firma hesabından çıkarılabilir |
| 2.D1 | §9, 3d-1, bozma 37 | `activated_at` 3d-1'in göçüne alındı |
| 2.D2 | Bilinen sınırlar | Düğmenin 409 iletisi nedenini söyler |
| 2.D3 | §8 | Tetikleyici `account_id` değişimini de sayar |
| 2.D4 | §6, §9, §12 | `unavailable` sonucu; dönüş sütunları yazıldı |
| 2.D5 | §9 `app_project_members` | `can_change` sütunu, tek seferde hesaplanır |
| 2.D6 | Durum, Açık sorular | Kararlar işlendi, satır atıfları karar numarasına çevrildi |

Son düzeltmeler ayrıca denetlenmedi; her parçanın kod denetçisi, o parçayla ilgili satırları bu tablodan başlayarak sınar.

## 3d-1'de netleşenler

3d-1 (`0011_account_membership.sql`, `0012_account_owners.sql`) tarafsız denetimden geçti: yüksek bulgu yok; bir orta ve dört düşük bulgu kapatıldı. Tasarımın sessiz kaldığı yerlerde verilen ve denetçinin onayladığı kararlar:

1. İki yazan sahiplik işlevinin yetki, kilit ve sonuç sırası tek yardımcıdadır: `app_account_owner_lock` (iki geçiş, uygulamaya kapalı). 3d-2b'deki `app_account_person_remove` da onu kullanır.
2. `app_account_events` yetkisize satır döndürmez. Sunucu yetki kararını olaylardan değil `app_account_people` sonucundan verir (boş liste "olay yok" ile karışır).
3. Olay satırında kişilerin adı ve kimliği vardır; e-posta ve `seq` yoktur (`seq` bütün hesapların olay sayısını sızdırırdı).
4. `app_account_owner_remove` ikinci kez çağrılınca `person_not_found` döner; kendini çıkaran sahip `not_found` alır. Ekran ikisini de "zaten yapılmış" gibi karşılar.
5. Etkin sahibi yeniden eklemek `added` döner, hiçbir şey yazmaz.
6. Arşivli projedeki etkin üyelik sahip olmaya yeter; yoksa bütün projeleri arşivli bir firma hesabı devredilemezdi.
7. Kurulum pasif bir üyeliği etkinleştirirken `party_id` yerinde kalır (pratikte boştur).
8. `account_member` üzerinde `TRUNCATE` de `QK014` verir.

Göç iki dosyaya bölündü (800 satır sınırı); arada kalınırsa davranış bugünkü gibidir. Ölçüm (4.000 proje, geliştirme makinesi): `app_my_projects` yaklaşık 13 ms, `app_project_access` yaklaşık 1,5 ms; 0010'a göre yavaşlama yok.

## 3d-2a'da netleşenler

3d-2a (`0013_invitation_tables.sql`, `0014_people_rights_parties.sql`) yazılırken tasarımın sessiz kaldığı ya da çeliştiği yerlerde verilen kararlar. Tarafsız denetimden geçti: yüksek bulgu yok; iki orta ve üç düşük bulgu kapatıldı (6., 11. ve 12. madde).

1. **Tarafsız iki yanlı rol** (4-0 değiştirdi: cevap artık `party_required`). §3 madde 5 "kimse hem yüklenici hem işveren rolü taşıyamaz" der, ama madde yalnız taraf doluyken çalışırdı; tarafı boş kalabilen tek kişi olan hesap sahibi iki rolü birden alabilirdi. `app_role_check`, taraf boşken farklı türlere ait iki rolü `party_mismatch` ile reddeder (6-B seçeneğinde zaten yazılı olan kural).
2. **Tanımda artık olmayan rol** yönetim yetkili sayılmaz: "geçerli tanımda yönetim yetkili" ölçütünün karşılığıdır ve o rol bugün hiçbir yetki vermez. Rol aynı adla geri gelirse eski satır yeniden yetki kazanır; bunu İş 4'ün (3) numaralı maddesi kapatır.
3. **Düzeyi olmayan çağıran** yardımcılarda her zaman reddedilir: `app_member_touchable` `forbidden`, `app_role_check` `role_not_allowed` döner.
4. **Donmuş satır.** Kapanmış davet, aynı değerleri yeniden yazan güncellemeyi de reddeder; adresi gizlenmiş satır donuktur; açık davetin adresi de değişmez (başka adres başka davettir, `0001`).
5. **Toplu geri çekme** geri çekilen her davet için ayrı bir `invitation_revoked` işlem satırı yazar; yalnız davetleri etkilenen projenin de geçmişinde iz kalır. Firma hesabından çıkarmada bu satırlar da aynı `event_id` değerini taşır.
6. **Taraf işlem satırı** ad ve tür taşır (`{ "name", "kind" }`); §11'deki yasak kişi adı ve e-posta içindir. İlk yazımda yalnız tür vardı ve değişen firma adının eskisi hiçbir yerde kalmıyordu (denetim O1).
7. **Hiçbir şey değiştirmeyen** `app_party_update` çağrısı `updated` döner, işlem satırı yazmaz (3d-1'in 5. maddesiyle aynı).
8. **Taraf eklemede tekrar istek** öteki bütün denetimlerden önce gelir (davetteki gibi), arşivli projede de.
9. `party_in_use` sorgusunun `step_point` ve `state_history` bacağı dizinsizdir; yalnız hiç kullanılmamış bir tarafın türü değişirken bütün tablo okunur. Yavaşlarsa dizin eklenir.
10. PL/pgSQL'de `record` türü `pg_catalog.record` yazılır: yalın adı, çağıranın `record` adlı geçici tablosu gölgeliyordu.
11. **Bekleyen yönetici daveti adresle sorulur** (denetim O2): `app_restricted_invitation_waits`. `app_member_touchable` kişiyle sorulduğu için henüz kaydolmamış adresteki daveti göremez. `app_invitations_withdraw` hiçbir daveti korumaz; yapan `manager` ise bu soru ondan önce sorulur.
12. **Yanlış argüman güvenli yöne düşer** (denetim D1, D2): `app_person_is_removed` öteki yardımcılar gibi önce kişiyi alır; `app_member_touchable` bulunmayan projede `forbidden` döner; `app_people_log` bulunmayan projede `QK010` verir, değişiklik işlem satırı olmadan kalamaz.

**3d-2b ve 3d-2c yazarına.** (a) Aynı türde birden çok kimlik alan yardımcılar adlı argümanla çağrılır (`p_user => v_user`); yer değişince hata çıkmaz. `app_invitations_withdraw` içinde `p_sender` davetlerin sahibi, `p_actor` işlemi yapandır. (b) `app_role_check` tanımsız projede `role_unknown` döner; `setup_pending` ondan önce, `app_people_lock`'un `has_definition` sütunundan verilir. (c) `app_member_touchable` listede satır başına çağrılmaz; yalnız projede üyelik satırı olan kişi için sorulur, yoksa hesap sahibi olan bir adres `forbidden` cevabından anlaşılır.

## 3d-2b'de netleşenler

3d-2b (`0015_people_members.sql`) yazılırken tasarımın sessiz kaldığı yerlerde verilen kararlar:

1. **Sahibin firma hesabından çıkarılması iki olay yazar:** önce `owner_removed`, sonra `person_removed`. `account_member` satırının üzerine yazıldığı için birincisi olmadan sahipliğin ne zaman bittiği hiçbir yerde kalmazdı (§11). Durumu belirleyen `person_removed` sonda durur ve işlem satırlarının `event_id` değeri odur. Sahip olmayan kişide yalnız `person_removed` yazılır; `member` gibi başka rollü etkin hesap satırı da biter.
2. **Tekrar.** Çıkarılmış ve geride kapatılacak hiçbir şeyi kalmamış kişi yeniden çıkarılırsa cevap `removed` ve iki sıfırdır, hiçbir şey yazılmaz. Arada ona yeni bir davet yapılmışsa davet geri çekilir ve yeni bir `person_removed` olayı yazılır. Hiç çıkarılmamış ama bütün projelerinden daha önce ayrılmış kişide olay yazılır; sayılar yine sıfırdır.
3. **Yalnız daveti olan kişi** (hesapta ve projelerinde satırı yok) `person_not_found` alır ve `app_account_people` listesinde görünmez; daveti "Geri çek" ile kapanır. Kişinin satırı bir projede, daveti başka bir projedeyse davet de geri çekilir.
4. **`person_removed` dokunma kuralından önce sorulur.** Çıkarılmış kişi eskiden yönetim yetkili rol taşıyorsa da yönetici `person_removed` alır; ekrandaki işaretle aynı nedendir.
5. **`can_change` yalnız dokunma kuralıdır** (§9'daki tanım): çıkarılmış ama sıradan rollü kişide yönetici için de doğrudur, çünkü yeniden etkinleştirmeyi `person_removed` durdurur. Ekran, çıkarılmış kişinin "Yeniden etkinleştir" düğmesini yöneticide `personRemoved` ve düzeye bakarak kapatır; yalnız `canChange` yetmez.
6. **Değişmeyen üyelik yazılmaz.** Etkin üyeye aynı roller ve taraf gönderilirse `updated` döner, üyelik satırı ve işlem satırı yazılmaz; e-postasına bu projede kapanmamış davet varsa yine geri çekilir. Yeniden etkinleştirme ise değerler aynı olsa da yeni bir başlangıçtır.
7. **Pasif kişiye yeniden "Projeden çıkar"** `deactivated` döner; satır yazılmaz, sonradan açılmış davetler geri çekilir. Bu yüzden yöneticiye bekleyen yönetici daveti sorusu burada da sorulur (bozma 20).
8. **Kapatılan üyenin yaptığı davetler korunmaz.** Yönetici, sahipliğini bırakmış bir üyeyi projeden çıkarırsa o kişinin açtığı yönetici davetleri de geri çekilir. Bu davetler zaten kabul edilemezdi: kabulde davet edenin düzeyi yeniden hesaplanır. Hâlâ sahip olan biri projeden çıkarılırsa (bunu yalnız bir sahip yapabilir) onun bu projedeki davetleri de §7'deki kurala göre geri çekilir.
9. **Sonuç sırası.** Üye değiştirme: `not_found`, `project_archived`, `setup_pending`, `person_removed`, dokunma kuralı, `state_changed`, rol denetimi. Kendine rol verme: `forbidden`, `already_member` (arşivli projede de; kaybolan cevabın tekrarı doğru cevabı alır), `project_archived`, `setup_pending`, rol denetimi.
10. **Kendine rol verme** pasif satırı etkinleştirse de işlem satırında `member_joined` yazılır; `before` eski rolleri gösterir. Projede satırı olup rolü olmayan sahip (proje açan kişi) `already_member` alır ve rolünü üye değiştirme ile verir.
11. **Hangi projeler kilitlenir.** Firma hesabından çıkarma yalnız bir şeyin kapanacağı projeleri kimlik sırasıyla kilitler. Küme hesap kilidi altında hesaplanır; üyelik ve davet yazan her işlev hesap satırını en az `for share` ile tuttuğu için arada değişemez.
12. **Listeler** ada, sonra kimliğe göre sıralıdır. `app_account_people` `active` değeri yalnız etkin sahip ya da etkin proje üyesi için doğrudur (§12).

Yeni üç yardımcı uygulamaya kapalıdır: `app_member_activate` (üyeliği yazar, daveti geri çeker, gerekiyorsa `person_restored` yazar), `app_member_detail`, `app_account_open_invitations`. Ölçüm (geliştirme makinesi, üç paket büyüklüğünde tanım): 500 üye ve 200 tarafta `app_project_members` 10 ile 17 ms; `app_account_people` 500 kişide 24 ile 39 ms, on projeli ve 5.000 kişili hesapta yaklaşık 230 ms; dokuz projeli ve 400 daveti olan kişinin çıkarılması 96 ms.

**Denetimden İş 4'e kalanlar:** onay satırı, onaylayanın o andaki rolünü ve tarafını taşır; aynı kişi bir kaydın iki ayrı tarafa ait adımlarını onaylayamaz. İşlem geçmişi `created_at` yerine `id` ile sıralanır (eşzamanlı işlemlerde `created_at` sırayı ters gösterebilir). Tarafsız hesap sahibinin belirli bir tarafa ait rol alması `docs/acik-kararlar.md` içinde sorulmuştur.

## 3d-2c'de netleşenler

3d-2c (`0016_people_invitations.sql`) yazılırken tasarımın sessiz kaldığı yerlerde verilen kararlar.

1. **Davet açmada denetim sırası.** Tekrar istek, `project_archived`, `setup_pending`, `app_role_check`, sonra adresin kendisi (`already_member`; yöneticide `person_removed`, `app_member_touchable`, `app_restricted_invitation_waits`), en sonda sayı sınırları. Firma hesabından çıkarılmış ve eski rolü yönetim yetkili olan kişide `person_removed`, `forbidden`'dan önce gelir: nedeni o söyler.
2. **500 sınırında yenilenen davet sayılmaz.** Yoksa tam sınırdaki projede kimsenin bağlantısı yenilenemezdi. Günlük 100 sınırında yenileme sayılır (§9).
3. **Aynı kimlik ya da aynı anahtar özeti** iki projede aynı anda kullanılırsa `conflict` döner ve o sırada geri çekilen eski davet de geri gelir; kişi elinde hiçbir geçerli bağlantı olmadan kalmaz.
4. **Adresi gizlenmiş davetin geri çekilmesi** `closed` döner (satır donuktur); listede `can_change` de yanlıştır.
5. **Süresi dolmuş yönetici daveti:** proje yöneticisi onu geri çekemez (`role_not_allowed`, `can_change` yanlış), ama aynı adrese yeni davet açarsa eskisi kapanır (§2). İkisi de tasarımda yazılıdır; burada yan yana anılır.
6. **Kabulde kilitsiz ret.** `unavailable` ve `project_archived` de ilk, kilitsiz geçişte cevaplanır; sıra değişmez (durum, adres, hesap, proje) ve kilit altında hepsi yeniden sorulur. Adresi uymayan kişi, hesap askıdayken de `email_mismatch` alır.
7. **`replayed`** yalnız üyeliğin etkin olmasına bakar; hesap askıdaysa ya da proje arşivliyse de döner. Kişi zaten üyedir ve proje kimliğini bilir.
8. **`already_member` daveti kapatmaz.** Tasarım kapatılacağını söylemez; davet süresi dolana, geri çekilene ya da kişinin üyeliği değişene kadar (§7) listede açık görünür.
9. **`person_restored` olayını yapan** olarak davet eden hesap sahibi yazılır, kabul eden kişi değil: kişiyi geri alan karar onundur. Aynı kişi iki projeye ait iki sahip davetini aynı anda kabul ederse iki olay satırı oluşabilir; ikisi de aynı sonucu söyler.
10. **Hesap sahibi olan kişi**, üyesi olmadığı projeye yöneticinin davetini kabul edebilir. Kendi satırını kendisi açmış olur; davet açılırken de bu kişi ötekilerden ayrılmaz (ret, adresin bir sahibe ait olduğunu söylerdi).
11. **Kabul işlemi tek `operation` satırıdır** (`invitation:<id>`); `before` dönen üyede eski rolleri, tarafı ve `active: false` değerini taşır, yeni üyede boştur. Davetin kendi satırlarında (`invited`, `invitation_revoked`) `active` yoktur: davetin böyle bir alanı yoktur.
12. **Önizleme de `READ COMMITTED` ister** (`QK012`): bulunmayan anahtarı sayar, yani yazar.
13. **Süreler saatle yazılır** (`168 hours`, `720 hours`): PostgreSQL'de "gün" oturumun saat dilimine göre 23 ya da 25 saat olabilir ve o ayar çağıranın elindedir.
14. **Oturumsuz önizleme** pasif sahip matrisine girmez; testte gerekçesiyle ayrı listededir.

## 4-0'da değişenler

Proje sahibinin 45. kararı (22 Aralık 2026, `docs/acik-kararlar.md`): hesap sahibi, kendine başka bir tarafın rolünü verirken tarafını da seçer. Göç `0017_owner_party.sql`; tasarımı yetki katmanının karar kaydındadır (0014, "Hesap sahibinin tarafı").

1. **Tek ölçüt, `app_role_needs_party(role jsonb)`.** Rol taraf ister: `party_kind` değeri `any` ya da `main_contractor` değilse, ya da `party_scope` değeri `"all"` değilse. `party_kind` yoksa `any` sayılır; tanınmayan değer ve `null` taraf ister. Üç yer bunu sorar, hiçbiri yeniden yazmaz: `app_role_check` (§3, madde 3), `app_project_roles` (`needs_party`) ve `app_people_level`.
2. **`needs_party` ile `sees_all` artık birbirinin tersi değildir.** İşveren rolü bütün tarafların kayıtlarını görür ve yine de taraf ister.
3. **Taraf boşken farklı türlere ait iki rol** `party_mismatch` değil `party_required` alır: ikisinden en az biri taraf ister. Taraf seçilince öteki rol yüzünden yine `party_mismatch` olur; kimse iki taraf adına birden davranamaz.
4. **Ana yüklenicinin rolleri tarafsız kalabilir.** Paketi kuran sahibe yönetici rolü, projede henüz hiç taraf yokken verilir (`app_project_install_roles`). Hazır paketlerdeki yönetici rolünün taraf istemediği testle tutulur. Kurulum işlevi `party_kind` alanına bakmaz: başka bir tarafa ait yönetici rolü taşıyan bir paket yazılırsa, o rol kurana tarafsız verilir ve taraf seçilene kadar yetki vermez (kişi hesap sahibi olduğu için projeyi yine yönetir).
5. **Var olan tarafsız satırlar değişmez.** Hangi firmanın kastedildiğini göç bilemez. Üye listede tarafsız görünür; taraf isteyen rolü düzey vermez, yani sahipliği biten kişi böyle bir satırla `manager` olmaz ve onun açtığı davet kabulde `outdated` alır. Rol yönetim yetkili sayılmayı sürdürür: proje yöneticisi o kişiye dokunamaz. Satırda taraf isteyen rolü tutan her değişiklik, aynı değerler yeniden gönderilse bile, taraf ister. "Son yönetici" uyarısı (`sole_manager`, ekrandaki `leavesNoManager`) böyle bir satırı bugün hâlâ yönetici sayar; ölçüt 4-5b (veri tabanı) ve 4-7 (ekran) parçalarında zaten değişir (karar 0014 §13) ve orada tarafsız satırı da saymaz.
6. **Sunucuda kod değişmedi; ekran `needsParty` değerini zaten okuyordu.** Taraf seçilmeden rol kapalıdır ve nedeni altında yazar, taraf geri alınınca rol seçimden düşer. Projede hiç taraf yoksa neden "Önce projeye bir taraf ekleyin." olur: seçilecek bir şey yoktur.
7. **Eski satırın rolü sessizce düşmez.** Listede hangi rolün taraf seçilene kadar yetki vermediği yazar. Form açılınca, tarafı eksik ya da uygun olmadığı için işaretsiz gelen rolün adı ve nedeni tek satırda söylenir; uygun taraf seçilince rol kendiliğinden işaretlenir. Gerekçe: kişi bu rolü zaten taşıyor ve eksik olan yalnız taraftı; işaretsiz kalsaydı tarafı tamamlayıp kaydeden kişi rolü farkında olmadan silerdi. Yalnız form açılırken tarafı yüzünden işaretsiz gelen rol geri gelir; elle kaldırılan ya da formda işaretlenip taraf değişince düşen rol geri gelmez, istenirse elle işaretlenir.
