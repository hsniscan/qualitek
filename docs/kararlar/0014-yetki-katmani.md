# 0014: Yetki katmanı ve rol yönetimi

Durum: taslak, kodlanmadı (22 Aralık 2026). İş 4 bu tasarımla yazılır; kodlanmadan önce tarafsız denetimden geçer. Beş iş kararı proje sahibine sorulacak (aşağıda, "Proje sahibine sorulacak iş kararları"); taslak 2 ile 5. soruda önerilen seçenekle yazıldı, 1. soruda ("atanan iş") hiçbir seçenek seçilmedi. Karar 0013 de taslaktır: ona dayanan her yer **[0013]** ile işaretlidir ve "0013'ün açık sorularına bağlı yerler" tablosunda iki cevabın sonucu yazar.

## Bağlam

Roller tanımda durur ve paketle gelir, ama bugün hiçbir şeyi kısıtlamaz. İş 4 üç şey getirir: rolleri okuyup her istekte uygulayan tek katman, rolleri değiştiren ekran, ve üçüncü taraf muayenenin yalnız kendisine atanan işleri görmesi (20. karar). Kabul ölçütleri `docs/05-faz1-is-listesi.md`, İş 4.

**Depoda bugün olanlar (dosyada doğrulandı):**

- `libs/engine/src/index.ts` yalnız yer tutucudur; yetki kodu hiçbir yerde yoktur. Kayıt okuyan ya da yazan uç nokta da yoktur (İş 5).
- Şemada rol (`schema/definition.schema.json`, `$defs/role`): `label`, `package`, `party_scope`, `modules`, `records`, `definition`, `ai_spend` zorunlu; `party_kind`, `hidden_fields`, `manage_users` isteğe bağlı. `party_scope` yalnız `own` ve `all` tanır. Kayıt türü başına altı eylem vardır: `read`, `create`, `update`, `delete`, `export`, `import`.
- Rolde "salt okunur alan" yoktur. Salt okunurluk yalnız alanın `editable_by` listesiyle yazılabilir.
- `party_field` kayıt türü başına tek alandır ve isteğe bağlıdır; doğrulayıcı yalnız `party` tipinde olduğuna bakar (`libs/definition/src/validator/fields.ts`).
- Rol erişimi denetimi (`libs/definition/src/validator/role-access.ts`, Python karşılığı `tools/role_access.py`): adımda görevli rol akışın modülüne ve kayıt türünde `read` yetkisine, `editable_by` içindeki rol alanın modülüne ve `update` yetkisine sahip olmalıdır. Rol atıfları `checkRoleList` ile denetlenir (`validator/conditions.ts`).
- Yama uygulayıcı `applyPatch` onayın kaldırılmasını reddeder (`libs/definition/src/patch/approval.ts`). Tanım yaması yazan tek yol bugün paket kurulumudur.
- Kapsam `runInProjectScope` ile açılır ve `app_project_access`'in döndürdüğü `accountRole`, `isMember`, `roleKeys`, `partyId` değerlerini taşır (`db/src/scope.ts`). Rol kimlikleri tanımla karşılaştırılmaz.
- `projectRoute` (`apps/api/src/projects/project-route.ts`) yetki bilgisi istemez. Proje altındaki her rotanın onunla kaydedildiğini `apps/api/src/projects/routes.test.ts` sınar (`isProjectRouteHandler`, `app.routes`).
- Hesap sahibi, üyelik satırı olmadan da projeyi görür (`app_can_see_project`, 0008 göçü); o durumda `roleKeys` boştur.
- `record.party_id` sütunu vardır, dizini yoktur (`0004_record_tables.sql`); `record (project_id, type, key)` silinmemişler arasında benzersizdir. `step_point.party_id` vardır (`0005_workflow_tables.sql`).
- Uygulama rolü `definition_version`'a ekler ve `project.current_definition_id`'yi günceller; `project_member.role_keys`'i güncelleyemez (karar 0012 §6).

**Paketlerde bulunan ve bu işi doğrudan etkileyen boşluklar** (üç paketin rolleri birleştirilip kayıt türleriyle karşılaştırıldı):

| Bulgu | Sonucu |
| --- | --- |
| `ndt_contractor` rolü `party_scope: "own"` taşır, ama okuduğu `ndt_request`, `weld` ve `wpqt_request` kayıtlarında `party_field` taşeronun firmasıdır (`company`). Talepteki `ndt_company` alanı kapsamda sayılmaz | Kural olduğu gibi uygulanırsa NDT firması kendisine gönderilen talepleri **hiç göremez** |
| `subcon_quality` `ndt_report` okur, ama raporun `party_field` alanı `ndt_company`'dir | Taşeron, kendi kaynaklarının raporlarını hiç göremez |
| `staff`, `wps`, `line`, `isometric`, `tp_document`, `wpqt_result` ve on bir tür daha `party_field` taşımaz; `subcon_quality` bunların beşini okur | "Yalnız kendi firması" rolünün bu türlerde ne göreceği tanımda yazmaz. "Firma alanı yoksa hepsi görünür" diye yorumlanırsa taşeron bütün firmaların personelini (`staff`) ve test paketi belgelerini görür |
| Bazı roller, modülüne erişemedikleri kayıt türünde `read` taşır (`ndt_contractor` ile `weld`, `subcon_quality` ile `isometric` ve `staff`, `client_commissioning` ile `weld`) | Modülsüz okumanın ne anlama geldiği yazılı değildir (§4) |
| `analysis` modülü hiçbir rolün `modules` listesinde yoktur | Modül kuralı uygulanınca analiz arşivi listesini proje yöneticisi bile açamaz |

## Karar

### 1. Tek katman nerede durur

İki parçadır, ikisi de `libs/engine/src/access/` altındadır:

- **Karar bölümü** saftır: veri tabanı, HTTP ve saat bilmez. Tanımı ve kişinin projedeki yerini alır, ne yapabileceğini söyler.
- **Süzgeç bölümü** (`row-filter.ts`) kararı SQL koşuluna çevirir. Yetki için SQL üreten tek yerdir; `@qualitek/db/query`'ye bağlıdır. Bağımlılık yönü `db` ← `engine` ← `api` olur.

```ts
/** Tanım sürümü başına bir kez; sonuç dondurulur ve önbelleğe girer (§11). */
compileAccess(definition: JsonObject): CompiledAccess

/** İstek başına; ProjectScope'tan gelir, istemciden hiçbir şey almaz. */
effectiveAccess(compiled: CompiledAccess, person: {
  accountOwner: boolean; isMember: boolean; roleKeys: readonly string[]; partyId: string | null
}): Access

interface Access {
  definition: 'none' | 'view' | 'edit'
  manageRoles: boolean
  modules: ReadonlySet<string>
  unknownRoleKeys: readonly string[]
  /** İzin yoksa null. RecordGrant yalnız burada üretilir (markalı tip). */
  record(type: string, action: RecordAction): RecordGrant | null
}
```

Kayıt okuyan ve yazan her işlev (İş 5) ilk argüman olarak `RecordGrant` ister. Bu tip başka yerde üretilemediği için yetki sorulmadan kayıt işlevi çağırmak derlenmez. `ScopedDb` ile aynı kalıptır.

Motor hiçbir modül, kayıt türü, alan ya da rol adı bilmez; hepsi tanımdan gelen kimliktir (kural 1). Bir test, üç paketin kimliklerini paket dosyalarından okuyup `libs/engine/src` ve `apps/api/src` içindeki metin sabitlerinde arar (test dosyaları hariç); bulursa düşer. İngilizce genel sözcükle çakışan kimlik çıkarsa istisna, dosya ve gerekçesiyle listelenir.

Ekran yetki hesaplamaz: sunucu kişinin yetki özetini gönderir, ekran izin verilmeyeni gizler (kural 6).

### 2. Etkili yetkinin hesabı

**Varsayılan ret.** Yazılmamış her şey yasaktır. Bir rol yalnız kendi söylediğini verir; hiçbir rol ötekinin verdiğini geri alamaz.

**Birden çok rol: birleşim, ama satır ve alan bazında.** Roller tek bir torbaya atılmaz. Her rol, her eylem için ayrı bir **izin** üretir: `{ kapsam, gizli alanlar, yazılabilir alanlar }`. Kurallar:

- Bir kayıtta bir eylem, o kaydı kapsamına alan **en az bir** iznin bulunmasıyla olur. "Kendi firmasını düzenler" ve "hepsini okur" rollerini taşıyan kişi hepsini okur, yalnız kendisininkini düzenler.
- Bir alan bir kayıtta, o kaydı okutan izinlerden en az biri onu gizlemiyorsa görünür.
- Bir alanın yazılabilmesi için tek bir rolün hem `update` (ya da `create`) yetkisini hem o alanı yazma hakkını taşıması gerekir; iki rolün yarımları birleştirilmez.

**Hesap sahibi.** Yetkisi `accountOwner` bilgisinden gelir, üyelik satırından değil. 10. karar "görür ve yönetir" der. Taslak (5. iş kararı, A):

- Bütün modüller ve kayıt türlerinde `read` ve `export`, kapsam `all`, gizli alan yok; `definition: "edit"`, `manageRoles`, bakiye harcama.
- `create`, `update`, `delete`, `import` **yoktur**; bunun için projede kendine rol verir (**[0013]** `app_project_join`). Projede rolü varsa rolü ayrıca eklenir. Paketleri kuran sahip yönetici rolünü zaten alır (karar 0012 §6), yani tek kişilik kullanımda fark hissedilmez.
- Bir adımı göndermek ya da onaylamak hiçbir zaman sahiplikten gelmez; iş akışı görevi yalnız roldendir (**[0013]** §8 ile aynı).

**Öteki hesap rolleri.** `account_member.account_role` içindeki `project_manager` ve `member` hiçbir yetki vermez ve atanmaz. Karar 0011'in ve 15. kararın açık bıraktığı soru böyle kapanır: hesap düzeyinde tek rol `owner`'dır; proje yöneticiliği projedeki roldür. Sütun ve kısıt değişmez, `docs/01-mimari.md` satır 88 ile 92 düzeltilir.

**Tanınmayan ya da bozuk rol.** `roleKeys` içinde olup geçerli tanımda bulunmayan kimlik hiçbir yetki vermez; kişinin öteki rolleri çalışır. Rol nesnesi beklenmeyen bir değer taşıyorsa (`party_scope` tanınmıyor, `records` nesne değil gibi) o rolün tamamı yok sayılır. İkisi de `warn` günlüğüne yazılır (kişi, proje, rol kimliği). Rolü olmayan üye projenin adını ve kendi üyeliğini görür, başka hiçbir şey görmez.

**Tanımı olmayan proje** (kurulum bekliyor): yalnız hesap sahibinin kurulum yetkisi vardır.

### 3. "Göremediğin yoktur, yapamadığın yasaktır"

| Durum | Cevap |
| --- | --- |
| Kayıt türü, modül, kayıt ya da alan kişiye görünmüyor | Var olmayanla **aynı** cevap: 404 `not_found`, alan için 400 `unknown_field` |
| Kişi kaydı görüyor ama eylemi yapamıyor | 403 `forbidden` |
| Kişi alanı görüyor ama yazamıyor | 403 `field_read_only`, alan adıyla |

Görünmeyen kayıt ile hiç olmayan kayıt aynı sorgudan geçer (süzgeç sorgunun içindedir); önce okuyup sonra karar veren kod yazılmaz.

### 4. Modül ve kayıt türü

- **Modül** bir iş alanının kapısıdır: menüsü, listeleri, araması, sayımı, dışa ve içe aktarması. Bir kayıt türünde `create`, `update`, `delete`, `export`, `import` ve olağan okuma (liste, tekil, arama), hem türün modülünü hem eylemi ister. Doğrulayıcı da bugün aynı ikiliyi arar.
- **Modülsüz `read`, "bağlantıdan görme"dir.** Kayıt yalnız başka bir kaydın bağlantı hücresinde ve kişinin yazabildiği bir bağlantı alanının seçme kutusunda görünür; dönen tek şey kimlik ve anahtardır (`key`). Liste, tekil okuma ve genel arama kapalıdır. NDT firmasının Weld Log menüsünü görmeden talebindeki kaynak numarasını görmesi böyle olur. Firma kapsamı burada da geçerlidir.
- Altı eylem bağımsızdır, ama `read` olmadan öteki beşi işe yaramaz. Doğrulayıcı "öteki eylemlerden biri var, `read` yok" durumunu hata sayar.
- Silinenler listesi ve geri getirme `delete` yetkisi ister.
- Dosya ve fotoğrafın ayrı bir okuma yolu yoktur; kaydın ve alanın yetkisinden geçer.

### 5. Alan: gizli ve salt okunur

- **Gizli** (`hidden_fields`): alan yanıtta hiç yer almaz; adı da, boş değeri de gönderilmez.
- **Salt okunur:** role yeni bir isteğe bağlı liste eklenir, `readonly_fields`, `hidden_fields` ile aynı biçimde. `editable_by` kalır. İkisi farklı soruya cevap verir: `editable_by` alanın kuralıdır ("bu alanı yalnız şu roller yazar", sonradan açılan rol yazamaz); `readonly_fields` rolün kuralıdır ("bu rol bu alanı yazamaz"). Yalnız `editable_by` ile yetinilseydi, tek bir rol için tek bir alanı kapatmak öteki bütün rolleri listeye yazmayı gerektirirdi.
- **Yazılabilir alan** = görünür, `readonly_fields` içinde değil, `editable_by` yok ya da rolü içeriyor, alanın kendi modülü rolde var, ve motorun yazdığı bir alan değil (hesaplanan, toplanan, otomatik numara, durum ve dört adım alanı).
- `editable_by: []` "kimse yazamaz" demektir, "herkes" değil.
- Başka modülün eklediği alan (`extend_record_types`), okurken modülüne bakılmadan görünür; gizlenmesi gerekiyorsa ekleyen paket `extend_roles` içinde `hidden_fields` yazar. Yazarken modülü aranır.
- **Bulaşma.** Gizli alandan hesaplanan ya da toplanan alan da gizlidir. Doğrulayıcının topladığı bağımlılık haritası (`v.dep`; `validator/fields.ts`, `validator/rollups.ts`) kullanılır ve sonuna kadar izlenir. Rol ekranı "bununla birlikte şu alanlar da gizlenir" der.
- **Doğrulayıcıya giren yeni kurallar:** anahtar alanı ve `party_field` gizlenemez (anahtar her bağlantıda görünür); zorunlu ve varsayılanı olmayan bir alan, `create` yetkisi olan role gizli ya da salt okunur yapılamaz; `readonly_fields` var olan alanları gösterir.

### 6. Firma kapsamı

Bugünkü "kayıttaki `party_field` benim firmam" kuralı, yukarıdaki tabloda görüldüğü gibi NDT firmasını işsiz bırakır ve on yedi kayıt türünde sessizdir. Kayıt türüne isteğe bağlı bir `party_access` eklenir:

```json
"ndt_request": { "party_field": "company", "party_access": { "fields": ["ndt_company"] } },
"weld":        { "party_field": "company", "party_access": { "via": ["ndt_request.welds"] } },
"tp_document": { "party_access": { "via": ["test_package"] } },
"wps":         { "party_access": { "shared": true } }
```

| Özellik | Anlamı | Okuma | Yazma |
| --- | --- | --- | --- |
| `party_field` (var) | Kaydın sahibi olan firma; `record.party_id` bundan yazılır | Evet | Evet |
| `fields` | Kayıtta adı geçen öteki firma alanları (işi alan firma) | Evet | Evet |
| `via` | Bir bağlantının öbür ucundaki kayıt `party_field` ya da `fields` ile o firmanınsa. Kendi bağlantı alanı (`test_package`) ya da ters bağlantı (`ndt_request.welds`). **Tek adım**, zincirlenmez | Evet | Hayır |
| `shared: true` | Firmaya ait olmayan ortak kayıt (WPS, hat gibi) | Herkes | Hayır, `all` dışındaki kapsamlarda |

- Hiçbiri tek başına yetki vermez: rolün modül ve eylem yetkisi yine gerekir; kapsam yalnız hangi satırlar sorusudur.
- **`own`** = bu dört yoldan biri. Kişinin firması (`party_id`) boşsa yalnız `shared` türler görünür. Firması boş olan kayıt `own` role görünmez.
- **Varsayılan ret doğrulayıcıdadır:** `all` dışında kapsam taşıyan bir rol, ne `party_field` ne `party_access` taşıyan bir kayıt türünde yetki taşıyorsa tanım geçersizdir (`role_scope_undefined`). Böylece "sessiz" tür kalamaz. Motor yine de böyle bir türü görürse satır döndürmez.
- `via` görünürlüğü kaydı açar, yanındaki bağları açmaz: bağlantı listesindeki her hedef kendi kapsamından ayrıca geçer. Birden çok taşeronun kaynağını taşıyan bir raporda taşeron yalnız kendi kaynaklarının satırlarını (ve o satırların `through` sonuçlarını) görürdü. **Rapora ekli PDF bölünemez** ve hepsini gösterir; bu yüzden taşeronun raporu görüp görmeyeceği 4. iş kararıdır.
- **Açık kalan paket boşluğu:** kaynakçı testi talebinde (`wpqt_request`) testi yapacak NDT firmasını gösteren bir alan yoktur, yalnız kaynakçının firması vardır; oysa akışın NDT adımını `ndt_contractor` gönderir. Hiçbir yol bu kaydı ona açamaz. 4-1b talebe bir NDT firması alanı ekler ve `fields` ile açar; adım zaten Faz 2'de çalıştığı için aciliyeti yoktur.
- Paketlerin yeni değerleri 2, 3 ve 4. iş kararının cevabıyla yazılır (4-1b). `staff` için `party_field: "company"` ve `analysis` modülünün rollere eklenmesi cevaptan bağımsız düzeltmelerdir.

### 7. Üçüncü taraf: "atanan iş"

Yeni kapsam değeri **`assigned`** şemaya eklenir ve `third_party` rolüne verilir. Anlamı: `own` yolları, **artı** kendi firmasından birinin açtığı kayıtlar (yoksa muayene firması açtığı uygunsuzluğu bir daha göremezdi), **artı** atama yolu.

Atama yolunun ne olduğu proje sahibinin saha kararıdır ve **burada seçilmedi**. Gerçekçi seçenekler:

| Seçenek | Sahada karşılığı | Motorda karşılığı | Ne zaman çalışır | Zayıf yanı |
| --- | --- | --- | --- | --- |
| A. Muayene çağrısı | Bir adım için o firma davet edilir (tanık, durma ya da inceleme noktası) | `step_point.party_id` | Faz 2 (iş akışları); o güne kadar firma yalnız kendi açtıklarını görür | Çağrıdan önce hazırlık yapamaz; çağrıyı unutmak işi görünmez yapar |
| B. Kayıtta "Muayene firması" alanı | Kalite mühendisi kayda firmayı yazar; tabloda toplu doldurulur | Tanımda yeni bir `party` alanı ve `party_access` içinde onu gösteren bir liste | İş 5 | Elle doldurulur; boş kalan iş görünmez |
| C. Görev | "Görevler" modülünde firmaya görev açılır | Görevin bağlı olduğu kayıt | Faz 2; bugün görev bir personel kaydına atanır, firmaya değil | Muayene işi ayrı bir listede ikinci kez tutulur |
| D. Muayene planı | ITP'de o firmaya nokta verilen her iş kendiliğinden atanmış sayılır | `inspection_plans` koşulu ve rolün `points` kaydı | Faz 2 | Projede iki muayene firması varsa hangisinin olduğu bilinmez; plan değişince görünürlük toplu değişir |

- Tasarım seçeneğe bağlı değildir: dördü de "bu kayıt bu firmaya açık mı" sorusuna bir koşul ekler (§8). Değişen, şemadaki yolun adı ve paketin değeridir.
- **Cevap gelene kadar, ve A, C ya da D seçilirse Faz 2'ye kadar,** atama yolu boştur: rol fazla değil az görür. Bu bilerek seçilen güvenli taraftır; ekran bunu rolün yanında yazar.
- `assigned` rol yeni kayda başka firma yazabilir (uygunsuzluğu taşerona açar). `own` rol yazamaz (§10).

### 8. SQL'e iniş

Süzgeç, izinlerin birleşimini tek koşula çevirir. Alan adları ve firma her zaman parametredir; `project_id` satır kuralına bırakılmaz, açıkça yazılır (`table-classes.ts` içindeki aynı gerekçe: planlayıcı hangi proje olduğunu bilsin).

```sql
where r.project_id = $1 and r.type = $2 and r.deleted_at is null
  and ( r.party_id = $3                                   -- party_field
     or r.data ->> $4 = $3::text                          -- fields
     or exists (select 1                                  -- via, ters bağlantı
                  from record_link l
                  join record s on s.id = l.from_id and s.project_id = $1
                 where l.to_id = r.id and l.field = $5 and l.deleted_at is null
                   and s.type = $6 and s.deleted_at is null
                   and (s.party_id = $3 or s.data ->> $7 = $3::text)) )
```

- Kapsam `all` ise koşul eklenmez; izin yoksa sorgu hiç çalışmaz.
- Birden çok izin varsa sorgu, satırın hangi kapsamlara girdiğini de döndürür; alan gizleme bununla satır bazında yapılır (§2).
- `data` içindeki `party` değerinin `party.id` metni olduğu **varsayıldı**; biçim hiçbir belgede yazmıyor. İş 5 sabitler; farklı çıkarsa yalnız bu dosya değişir.
- `record.party_id`, `data` içindeki `party_field` değerinin kopyasıdır. İkisi aynı deyimde yazılır; İş 5 bunu sınar, çünkü ayrışırlarsa kapsam yanlış satırı açar.
- **Dizin:** `record (project_id, type, party_id, updated_at) where deleted_at is null`. Bugün firma süzgeci için dizin yoktur; az kaydı olan bir firma için liste 100.000 satırı gezerdi. Göç, §17'deki ölçümle birlikte gelir; ölçüm kazanç göstermezse dizin eklenmez.
- `via` ölçümde pahalı çıkarsa saklanan bir özet (`record` üzerinde firma listesi) sonraki adımdır; ilk sürümde yazılmaz, çünkü eskiyen bir özet güvenlik açığıdır.

### 9. Nerede uygulanır

Bütün okuma yolları aynı süzgeci ve aynı alan izdüşümünü (`projectFields`) kullanır.

| Yer | Satır | Alan |
| --- | --- | --- |
| Liste, sayfalama | Süzgeç | Gizli alan seçilmez |
| Toplam satır sayısı | **Aynı** süzgeç; ayrı bir sayaç ya da önbellek yok | |
| Tekil okuma | Süzgeç; yoksa 404 | İzdüşüm |
| Süzme ve sıralama | | Yalnız kişinin o türdeki **her** okuma izninde görünen alan; değilse `unknown_field` |
| Arama, eski numarayla arama (`record_key_history`) | Kayıtla birleştirilip süzülür | Yalnız görünen alanlar |
| Süzgeçteki seçenek listesi | Süzgeç | Görünen alan. `own` ve `assigned` kişi firma listesinde yalnız kendi firmasını görür |
| Bağlı kayıtlar, iki yönde | Her hedef kendi kapsamından geçer | §10 |
| Geçmiş | Kaydı gören, geçmişinin tamamını görür | Gizli alanın `record_change` satırı çıkmaz |
| İşlem listesi | En az bir görünen kaydı değiştiren işlemler; kayıt sayısı **görünen** kayıtlardan | Tanım değişikliği `definition` yetkisiyle; üyelik satırları **[0013]** kişi listesinin kuralıyla |
| Dışa aktarma | Aynı süzgeç ve `export` | Yalnız görünen sütunlar |
| İçe aktarma | Eşleşme aynı süzgeçle; `restrict_to_party` geniş rolü daraltır, dar rolü genişletmez | Gizli alana bağlı sütun tanınmaz |
| Hata iletileri | Görünmeyen kaydın kimliği, anahtarı, firması yazılmaz | Görünmeyen alanın adı yazılmaz |
| Tanımın ekrana gönderilen hali | Yalnız erişilen modül ve türler | Gizli alanlar, onları kullanan sütun, süzgeç ve kayıtlı süzgeçler çıkarılır |

Ekran listeleri çizmek için tanıma ihtiyaç duyar; tanımın tamamı `definition: "none"` olan bir role gönderilirse gizli alanların ve öteki rollerin yapısı açılır. Bu yüzden İş 6 tanımı ham göndermez, `viewDefinition(access, definition)` çıktısını gönderir; işlev onu ilk kullanan işte yazılır. Kalıcı süzgeci ya da sıralaması gizli bir alana dayanan görünüm o role sunulmaz.

### 10. Dolaylı sızıntı yolları

| Yol | Nasıl sızar | Karar |
| --- | --- | --- |
| Gizli alana göre süzme ya da sıralama | Satır çıktı mı, kaçıncı çıktı, değeri verir | Bilinmeyen alanla aynı ret (400 `unknown_field`) |
| Aramada gizli alan | Eşleşme değeri verir | Aranan alanlar görünenlerdir |
| Hesaplanan ve toplanan değer | Gizli değerden türetilir | Bulaşma (§5) |
| Toplanan değer, görünmeyen kayıtlardan | Kaynağın sonucu, görülmeyen rapordan gelir | **Gizlenmez.** Sonuç, kişinin gördüğü kaydın kendi bilgisidir; kişi başına ayrı hesap yapılmaz (kural 10) |
| Göstergeler ve günlük özetler (Faz 2) | Bütün projenin sayısını verir | Dar kapsamlı role önbellekten ve `metric_snapshot`'tan gösterilmez; süzgeçle hesaplanır. Faz 2'nin kabulüne yazılır |
| Benzersizlik hatası | "Bu numara var" der, görünmeyen kaydı ele verir | Numaranın kullanıldığını söylemek zorunludur; ileti iki durumda da aynıdır, kaydın kimliği yalnız kayıt görünüyorsa eklenir (Bilinen sınırlar) |
| İçe aktarmada eşleşme | "Güncellendi" ya da "yeni" ayrımı varlığı verir | Görünmeyen satır sorunlu sayılır ve benzersizlik hatasıyla aynı iletiyi alır |
| Yazarken "değişmedi" cevabı | Gizli alanın değeri denenerek bulunur | Gizli alana yazma, değere bakılmadan bilinmeyen alan gibi reddedilir |
| Bağlantı kurma | Tahmin edilen kimliğe bağ kurulur, anahtarı görünür | Hedef görünmüyorsa "bulunamadı" |
| Çoklu bağlantıyı kaydetme | Görünmeyen bağlar listede yoktur; liste bütün yazılırsa silinirler | Bağlar ekle ve çıkar olarak yazılır, liste değiştirilmez. Cevap sayısız bir `hasHidden: true` taşır: "Görmeye yetkiniz olmayan bağlı kayıt var" |
| "Bağlı olduğu için silinemez" | Görünmeyen bağlı kaydı ele verir | Yalnız görünenler listelenir, gerisi için `hasHidden` |
| Eşzamanlı düzenleme çakışması | Ötekinin değişikliğini gösterir | Fark izdüşümden geçer; kayıt artık görünmüyorsa 404 |
| Otomatik numarada boşluk | 3'ten sonra 7 görünür | Kabul edildi (Bilinen sınırlar) |
| Kişi seçme listesi | Öteki firmanın çalışanları | **[0013]** 7. sorunun cevabı |

**Yazmada kapsam iki kez sorulur:** önceki hal ve **sonraki** hal, ikisi de iznin kapsamında olmalıdır. Taşeron kaydı başka firmaya devredemez, başka firmanın kaydını kendine çekemez; yeni kayıtta kendi firması kendiliğinden yazılır, başkası gönderilirse 403 `party_not_allowed`. Tek istisna `assigned` rolün yeni kayıtta başka firma yazmasıdır (§7). Toplu yamada her satır ayrı denetlenir; görünmeyen satır `not_found` sayılır.

### 11. Uç noktada uygulanması ve kaçanı yakalayan test

`projectRoute` tanımına **zorunlu** `access` alanı eklenir:

```ts
type RouteAccess<I> =
  | { kind: 'project' }                                   // projeye girebilen herkes; yalnız ad ve kendi üyeliği
  | { kind: 'account_owner' }                             // kurulum ve geri alınması
  | { kind: 'people'; level: 'manager' | 'owner' }        // [0013]
  | { kind: 'definition'; level: 'view' | 'edit' }
  | { kind: 'roles' }                                     // tanım yetkisi ve rol yönetimi
  | { kind: 'records'; action: RecordAction; type: (input: I) => string }
```

Sıra: oturum, kimlik, gövde, `beforeScope`, kapsam, **yetki**, işleyici. Yetki kapsamın içinde, işleyiciden önce sorulur; ret işleyiciyi hiç çağırmaz. `records` türündeki işleyici `ScopedDb` almaz: yalnız `RecordGrant` ile çalışan kayıt işlevlerini alır, bu yüzden denetimi atlayan bir sorgu yazamaz. Öteki türler bugünkü gibi tutamacı alır.

**Test beş kattır;** her biri ötekinin göremediğini yakalar:

1. **Derleme:** `access` yazılmamış rota derlenmez.
2. **Kayıt anı:** tip zorlaması atlanırsa (`as`) `projectRoute` açılışta hata atar; bugünkü `validate` denetimiyle aynı yerdedir.
3. **Rota tablosu:** test `app.routes` listesini gezer. `/api` altındaki her rota ya `projectRoute` ile kaydedilmiştir (bugünkü `WeakSet`, bildirimi de tutan bir `WeakMap` olur) ya da gerekçeli açık listededir (sağlık, giriş, kendi projelerim gibi). Her bildirim, elle yazılmış beklenen tabloyla birebir karşılaştırılır. Yeni rota tabloya yazılmadan test geçmez; `project` türü ayrıca gerekçe ister, çünkü en gevşek türdür.
4. **Davranış:** aynı tablodaki her rota beş kişiyle çağrılır (rolsüz üye, tanınmayan rollü üye, dar kapsamlı üye, yönetici, rolsüz hesap sahibi). Reddedilmesi gerekende işleyicinin çağrılmadığı sınanır.
5. **Ham tablo adı:** kaynak taraması; kayıt, iş akışı ve geçmiş tablolarının adı yalnız izin verilen dosyalarda (kayıt işlevleri, `install/table-classes.ts`, tip tanımı) geçebilir.

Testin kendisi de sınanır: `access` bildirimi olmayan bir rota eklenir ve 3. katın yakaladığı görülür; bugün `routes.test.ts` aynı yöntemi kapsam için kullanıyor.

Bildirim doğru ama veri yanlış süzülmüşse bunu yalnız veriyle test görür: **kanarya testi.** Başka firmanın kayıtlarına ve gizli alanlara tanınabilir işaret metinleri yazılır; dar kapsamlı kişiyle çağrılan her okuma isteğinin ve her hata cevabının gövdesinde bu metinler aranır. İş 4'te süzgeç işlevleriyle, İş 5'ten başlayarak kayıt okuyan her uç noktayla çalışır; tablodaki `records` rotalarını kendisi gezdiği için yeni uç nokta kendiliğinden kapsama girer.

**Tanım önbelleği.** Tanım yaklaşık 309 KB'tır; her istekte okunmaz. `compileAccess` sonucu sürüm kimliğiyle bellekte tutulur (en çok 200 sürüm, en az kullanılan çıkar). Saklanan sürüm hiç değişmediği için eskime olmaz ve birden çok sunucu kopyasında da doğrudur. İstek yalnız `current_definition_id`'yi okur; önbelleğe kapsam açıldıktan sonra bakılır.

### 12. Yetki istek sürerken değişirse

- Yetki oturumda ya da çerezde saklanmaz; her istekte `app_project_access` ve geçerli tanımdan yeniden hesaplanır. Rol değişikliği, üyelikten çıkarma ve tanım değişikliği **bir sonraki istekte** geçerlidir. Oturum kapatılmaz: kişinin başka projeleri olabilir (14. karar). Açık ekran bir sonraki istekte 403 ya da 404 alınca projeyi yeniden okur; ekranda o ana kadar gösterilmiş veri o ana kadar durur.
- **Süren okuma** başladığı yetkiyle biter. Her sorgusu `statement_timeout` ile (5 saniye) sınırlıdır.
- **Süren yazma** eski yetkiyle onaylanamaz. Yazan her rota önce proje satırını `for share` ile kilitler (karar 0011 §4 zaten ister), **sonra** `app_project_access`'i ve `current_definition_id`'yi yeniden okur ve yetkiyi bunlarla hesaplar. Üye çıkarma ve rol değiştirme (**[0013]** §10) ve tanım değişikliği (§14) aynı satırı `for no key update` ile kilitler. Bu yüzden ya yazma önce biter ya da çıkarma önce biter ve yazma reddedilir. Bu adım `projectRoute` içindedir; işleyiciye bırakılmaz. Kendi daha güçlü kilidini alan rotalar (kurulum, rol değişikliği) aynı sorgulamayı o kilitten sonra yapar.
- Hesap sahipliğinin kaldırılması proje satırını kilitlemez (**[0013]** §10). Süren bir yazma bu durumda tamamlanabilir; taslakta sahiplik kayıt yazma yetkisi vermediği için (§2) bu yalnız tanım ve kişi işlemlerini ilgilendirir, onlar da hesap satırını `for share` ile tutar.
- **Uzun işler** (dışa aktarma dosyası, içe aktarma, İş 8): iş çalışırken isteyenin yetkisi yeniden hesaplanır; dosya indirilirken isteyen kişi, `export` yetkisi ve kapsam özeti (`access.fingerprint`) yeniden karşılaştırılır. Yetkisi değişen kişi eski dosyayı indiremez.

### 13. Rolleri kim değiştirir

Rol değişikliği `definition: "edit"` **ve** `manage_users: true` **ve** `party_scope: "all"` ister (karar 0012'nin yönetici rolü ölçütü). `manage_users`'ın şemadaki "PROPOSED" işareti kalkar ve anlamı "kişileri ve rolleri yönetir" olarak kesinleşir; `adminRoleKeys` ve `app_project_install_roles` değişmez.

| | Hesap sahibi | Proje yöneticisi (yetkili üye) |
| --- | --- | --- |
| Rol açma, kopyalama, adını değiştirme, yetkisini açıp kapatma, kaldırma | Evet | Evet, aşağıdaki sınırlarla |
| Yönetim yetkili role (`definition`, `manage_users`, `ai_spend`) dokunma, böyle bir rol açma ya da bir rolü böyle yapma | Evet | **Hayır** |
| Kendi taşıdığı role dokunma | Evet | **Hayır** |
| Kendisinde olmayan bir yetkiyi verme | Evet | **Hayır** |

Denetim yamanın yoluna değil **sonucuna** bakar: `accessDiff(önceki, sonraki)` her rol için kazanılan ve yitirilen yetkileri (modül, eylem, kapsam, görünen alan, yazılabilir alan, yönetim yetkisi) çıkarır. Yöneticinin değiştirdiği her şey için kazanılan yetki, yöneticinin kendi etkili yetkisinin içinde olmalıdır. Yolu denetlemek yetmezdi: kapsamı `own`'dan `all`'a çevirmek tek sözcüktür, ama bütün firmaları açar.

"Yönetim yetkili rol" ölçütü **[0013]** `app_role_is_restricted` ile aynıdır (`definition: "view"` yönetim yetkisi sayılmaz); TypeScript karşılığı onunla karşılaştırılarak sınanır.

Onaylama yetkisi rolde değil adımın listesindedir ve bu işte adım listeleri değiştirilemez; bu yüzden onay yetkisi rol ekranından dağıtılamaz (§14, kaldırma).

### 14. Rol değişikliği bir tanım yamasıdır

**İstek yama taşımaz, niyet taşır:** `create`, `copy`, `rename`, `grants`, `remove`. Yamayı sunucu karar 0006 biçiminde kurar; böylece bu uç noktadan `/roles` dışındaki bir parça değiştirilemez (kaldırmadaki atıf temizliği hariç, onu da sunucu yazar). Ekran değişiklikleri biriktirir ve tek "Kaydet" ile tek yama gönderir; her işaret kutusu ayrı sürüm olsaydı her tıklamada yaklaşık 300 KB'lık bir satır yazılırdı.

**Akış:**

1. İstek: `{ id, baseVersionId, change }`. `id` yamanın kimliğidir, istemci üretir; aynı kişi aynı `id` ve aynı içerikle yeniden gönderirse 200 ve bugünkü durum, içerik farklıysa 409 `conflict`.
2. Kapsam içinde, **kilit almadan**: temel sürüm okunur, yama kurulur, `applyPatch` uygulanır ve doğrulanır, `accessDiff` ve etki hesaplanır. Bu eşzamanlı hesap kilit altında yapılmaz (paket kurulumunun yaması için yaklaşık 180 ms ölçülmüştü).
3. `app_definition_lock` ile hesap satırı `for share`, proje satırı `for no key update` kilitlenir; yetki kilit altında yeniden sorulur.
4. Geçerli sürüm `baseVersionId` değilse 409 `definition_changed`. **İki kişi aynı anda değiştirirse** ikincisi bunu alır; ekran yeni hali getirir ve kaydedilmemiş değişiklikleri gösterir. Kendiliğinden birleştirme yapılmaz: iki yetki değişikliğinin toplamı kimsenin istemediği bir yetki verebilir.
5. `definition_version` (`source = 'screen'`, `parent_id` = temel), `definition_patch` (`applied`, `impact` içinde yetki farkı ve taşınan üyeler), `operation` (`definition_change`, `source_ref = 'definition_patch:<id>'`) yazılır. Kayıt değişmediği için `record_change` yazılmaz (karar 0012 §5 ile aynı okuma).
6. `app_definition_activate` sürümü geçerli yapar ve üyeleri taşır (§15). Hepsi tek işlemdir.

Önizleme aynı 2. adımı çalıştırır, hiçbir şey yazmaz: "Şu 3 kişi şunları görebilecek, şu 2 alan kapanacak."

**Yeni rolün kimliği** etiketten türetilmez: `role_` ve istek kimliğinin son 12 onaltılık hanesi (rastgele bölüm). Kaldırılmış bir rolün kimliği **bir daha verilmez**; yoksa bir yerde kalmış eski kimlik yeni rolün yetkisini kazanırdı. Sunucu, kimliğin eski sürümlerin rollerinde de geçmediğini denetler. Aynı adda ikinci rol açılmaz. Bir projede en çok 50 rol, son 24 saatte en çok 50 rol değişikliği olabilir (silinemeyen tanım sürümlerini sınırlar).

**Kopyalama** modül, kayıt, alan ve kapsam yetkilerini kopyalar; adım görevlerini **kopyalamaz** ve ekran bunu söyler. Adım görevi verme iş akışı ekranlarıyla (Faz 2) gelir.

**Kaldırma:**

- Rolü taşıyan üye (etkin ya da pasif) varsa `moveTo` zorunludur, yoksa 409 `role_in_use` ve kişi sayısı döner. Üyenin listesinde eski rol çıkarılır, hedef eklenir; rol yinelenmez. Taşıma **[0013]** `app_role_check` kurallarından geçer (tarafın türü, taraf zorunluluğu); uymayan kişi varsa hiçbir şey yazılmaz ve kişiler sayılır; önce o kişilerin rolü "Kişiler"den değiştirilir. Hedef yönetim yetkili ise yalnız hesap sahibi seçebilir.
- Rolü taşıyan açık davetler aynı işlemde geri çekilir (**[0013]** İş 4 maddesi 3); ekran bunu önceden sayar. Kabul zaten rolü yeniden denetliyor; geri çekme, listede ölü davet kalmasın diyedir.
- Tanımdaki bütün rol atıfları (adım, durum, geçiş, `points`, muayene planı, geri alma, içe aktarma onayı, `editable_by`, kişi alanı, alıcı listesi, kural alıcıları) aynı yamada temizlenir. **Dolu bir rol listesini boşaltacak kaldırma reddedilir** (409 `role_has_duty`, yerler sayılır): boş onay listesi "onay gerekmez" demektir, boş `editable_by` alanı kilitler. Görevler hedef role **aktarılmaz**; yoksa "Kalite mühendisi" rolünü kaldırıp kişileri "İnspektör"e taşımak bütün inspektörlere onay yetkisi verirdi.

**"Tanımı düzenleyebilecek kimse kalmıyor" koruması:**

- Rol düzeyinde: sonuçta en az bir yönetici rolü (`adminRoleKeys` boş değil) kalmalıdır; yoksa 409 `no_admin_role`. Hesap sahibi için de geçerlidir.
- Kişi düzeyinde: değişiklikten önce yönetici rolü taşıyan en az bir etkin üye varsa sonra da olmalıdır; yoksa 409 `no_definition_editor`. Hesap sahibi projeyi her zaman düzenleyebilir, ama sayıma ancak yönetici rolü taşıyorsa girer; yoksa bu koruma hiç çalışmazdı.
- **Üye çıkarma ve firma hesabından çıkarma engellenmez, uyarılır.** Ayrılan son yöneticinin erişimini kapatmak hiçbir zaman beklememelidir; kilitlenme olmaz, çünkü hesap sahibi düzenleyebilir. (**[0013]** §7 böyle der; aynı kaydın İş 4 maddesi (2) tersi gibi okunabilir, bkz. "Bulunan çelişkiler".)

**Geri alma** (`POST .../roles/revert`): `docs/04`'teki gibi eski sürüm yeni sürüm olarak yazılır (`source = 'revert'`, yama satırı `reverted`, `reverts_patch_id`).

- Yalnız **geçerli sürümü yazan** rol değişikliği geri alınır; arada başka değişiklik varsa 409 `not_latest`. Yoksa geri alma, sonraki değişiklikleri de sessizce silerdi. Bir geri almanın kendisi geri alınmaz; değişiklik yeniden yapılır.
- Bunun sonucu: ekrandan arka arkaya geriye gidilemez. İki önceki hale dönmek isteyen, değişikliği elle yapar.
- **Aynı yetki denetiminden geçer.** Hesap sahibinin yöneticiden aldığı bir yetkiyi, yönetici "geri al" ile kendine veremez.
- Kaldırma geri alınırken taşınan üyeler eski rollerine döner; arada rolü yeniden değiştirilmiş üye olduğu gibi kalır ve listelenir. Geri çekilen davetler geri gelmez.
- Geri alınan değişiklik bir rol **açmıştı** ve o rolde üye varsa, kaldırmadaki gibi `moveTo` sorulur.
- Sonuç bugünün doğrulayıcısından ve iki korumadan geçmezse uygulanmaz.

**Paketten gelen rol ve sahiplik.** Kurulu projede roller müşterinin kopyasıdır (karar 0002); paket rolünün etiketi ve yetkileri değiştirilebilir, `package` değeri değişmez. Projede açılan rol (sıfırdan ya da kopya) hiçbir pakete ait değildir: şemada rolün `package` alanı **isteğe bağlı** olur; yokluğu "projenin kendi rolü" demektir. Paket dosyasında alan zorunlu kalır. Atıf kuralı projenin kendi rolüne her modülden izin verir. Paket yükseltme gelince (bekleme listesi) değiştirilmiş paket rolü çakışma sayılır; bugün bir şey gerekmez, çünkü ilk hali eski sürümde durur.

### 15. Veri tabanı

Yeni tablo yoktur. Göç (`access_roles`, numarası birleştirmede; §8'deki dizin ayrı göçle, 4-3'te):

- `app_definition_lock(p_token_hash, p_project_id)`: iki geçişli denetim; kilit sırası hesap, sonra proje (karar 0011 §4). Düzeyi **[0013]** `app_people_level` ile bulur, geçerli sürümü döndürür.
- `app_definition_activate(p_token_hash, p_project_id, p_patch_id)`: geçerli tanımı değiştiren **tek yol**. Yama aynı işlemde aynı kişi tarafından yazılmış (`decided_at = now()`, karar 0012 kalıbı), tabanı kilit altındaki geçerli sürüm olmalıdır. Çağıran hesap sahibi değilse: temel sürüme göre düzeyi `manager` olmalı ve temel ile sonuç arasında yönetim yetkili rollerin ve kendi taşıdığı rollerin tamamı aynı kalmalıdır; değilse `forbidden`. Sonra `impact` içindeki üye taşımalarını yapar: her satırın eski değeri listedekiyle aynı olmalı, yeni değeri yalnız kaldırılan rolün hedefle değişmesinden (geri almada tersinden) oluşmalıdır. İş bitince projede geçerli tanımda olmayan bir rol taşıyan üye kalırsa `roles_orphaned` döner ve her şey geri alınır.
- Uygulama rolünden `project.current_definition_id` üzerinde `UPDATE` geri alınır. Kurulum ve geri alınması da bu işlevi çağırır (tabanı boş kurulum ve sonucu boş geri alma yalnız hesap sahibiyle).

Bu, **[0013]**'ün "Tanım erişimin girdisidir" sınırını kapatır: bugün kapsam içindeki hatalı bir işleyici bir role yönetim yetkisi ekleyen bir tanımı geçerli yapabilir. SQL yalnız bu dar değişmezi korur; yetkinin tamamı orada ikinci kez yazılmaz (kural 6). İşlevler 0008 ve 0009 kurallarıyla yazılır ve izin listesine gerekçesiyle girer.

### 16. Kurulumun geri alınmasına etkisi (karar 0012 §5)

- `INSTALL_TABLE_CLASSES` **değişmez**: yeni proje tablosu yoktur.
- Bugünkü koşullar rol değişikliğini zaten engel sayar: `definition_version` içinde `source <> 'package_install'` olan satır ve kurulum dışı `definition_patch`. Yani **ilk rol değişikliğinden sonra kurulum geri alınamaz**, değişiklik sonradan geri alınsa bile. Bu doğrudur: geri alma müşterinin rol çalışmasını sessizce yok ederdi. Gevşetilmez.
- Geri alma isteği bu durumda bugünkü kodla `install_not_current` alır (sonuç sürümü artık geçerli değildir); ekran düğmeyi zaten göstermez.
- İki şey eklenir: rol ekranı ilk kaydetmeden önce bunu söyler, ve "Bu kurulum şu anda geri alınamıyor" iletisindeki nedenlere rol değişikliği yazılır.
- **[0013]**'ün `membership` ayrımı etkilenmez: rol kaldırmanın üye taşıması `definition_change` işleminin parçasıdır, ayrı `membership` satırı yazmaz; taşınanlar yamanın `impact` alanındadır.
- Kurma ve geri alma yetkisi hesap sahibinde **kalır**. Karar 0012 §6 İş 4'ün buraya `definition: "edit"` koyacağını söylüyordu; uygulanamaz, çünkü kurulumdan önce rol yoktur ve geri alma, sahip olmayan etkin üye varken zaten yasaktır. `account-owner.ts` yorumu düzeltilir.

### 17. Uç noktalar, hatalar, hız

| Uç nokta | Yetki | İstek | Başarı |
| --- | --- | --- | --- |
| `GET /api/projects/:projectId` (genişler) | `project` | | `access.permissions`: modüller, tür başına eylemler, `definition`, `manageRoles` |
| `GET .../roles` | `definition`, `view` | | 200 `{ versionId, roles, recordTypes, modules }`; kişi sayıları yalnız `manageRoles` ile |
| `POST .../roles/preview` | `roles` | `{ baseVersionId, change }` | 200 `{ impact }`, yazmaz |
| `POST .../roles/change` | `roles` | `{ id, baseVersionId, change }` | 201, tekrar 200 `{ versionId, impact }` |
| `GET .../roles/history` | `definition`, `view` | | Son 50 rol değişikliği: kim, ne zaman, ne, geri alınabilir mi |
| `POST .../roles/revert` | `roles` | `{ id, patchId, moveTo? }` | 201, tekrar 200 `{ versionId, impact, skipped }` |

| Kod | HTTP | Ne zaman |
| --- | --- | --- |
| `role_escalation` | 403 | Yönetici kendisinde olmayan yetkiyi veriyor, yönetim yetkili ya da kendi rolüne dokunuyor |
| `definition_changed`, `not_latest`, `role_in_use`, `role_has_duty`, `role_name_taken`, `no_admin_role`, `no_definition_editor`, `role_limit_reached`, `project_archived`, `conflict` | 409 | §14 |
| `role_rejected` | 422 | Doğrulayıcı reddetti; yalnız kod ve yer, ekran iletiyi kurar |
| `rate_limited` | 429 | Kişi başına saatte 60 önizleme ve değişiklik (`packages/rate-limit.ts` kalıbı) |

Kurulumdaki `no_admin_role` 422 idi; burada 409'dur, çünkü istek geçerlidir, projenin durumu izin vermez.

Doğrulayıcı hatası sık görülecektir: "Kalite mühendisi"nin kaynak kaydını okuma yetkisi kapatılırsa, o rol adım onayladığı için tanım geçersiz olur. İleti "Bu rol şu adımlarda görevli olduğu için kaydı görmesi gerekir" der. Doğrulayıcıya üye sayıları (`roleMembers`) **verilmez**: yeni projede onaylayıcı rollerin çoğunda kimse yoktur ve her değişiklik reddedilirdi. Kesin denetim iş akışlarıyla gelir.

**Hız (karar 0009):** ölçüm verisi 100.000 kayıt, 110 alan, beş firma (biri kayıtların yüzde 1'i), 5.000 talep. Dört durumun (`all`, `own`, `via` ile `own`, `assigned`) her biri için ilk 100 satır, süzülmüş liste ve toplam sayı: veri tabanı süresi beş koşunun ortancasında 500 ms'nin altında ve aynı sorgunun kapsamsız halinden en çok 100 ms fazla. Bir saniyelik hedefin geri kalanı sunucuya ve ekrana kalır. Yetki hesabı önbellekliyken 1 ms'nin, ilk derleme 50 ms'nin altında. Rol değişikliği 1 saniyenin altında. İlk hız denemesi firma süzgecini `data` içindeki metin alanında ölçmüştü (`docs/04`, 243 ms); `party_id` ve `via` hiç ölçülmedi. `assigned` durumu 1. sorunun cevabından sonra yeniden ölçülür.

Günlük: ret `warn` `access denied` `{ userId, projectId, route, action, type }`; rol değişikliği `info` `{ userId, projectId, patchId, roles }`. Kayıt anahtarı, alan değeri ve rol etiketi yazılmaz.

### 18. Ekranlar

- **Proje → "Roller"** (`manageRoles` olan düzenler, `view` yetkilisi salt okunur görür, ötekiler görmez). Solda roller ve kişi sayısı, sağda seçili rol: hangi modüller, modül altında kayıt türleri ve altı eylem, kapsam ("Bütün firmalar", "Yalnız kendi firması", "Yalnız atanan işler"), tür başına gizli ve salt okunur alanlar.
- Yöneticinin dokunamayacağı rol kilitli görünür ve nedeni yazar. Veremeyeceği yetkinin kutusu kapalıdır; bu bilgi sunucudan gelir.
- "Kaydet"ten önce özet: "Şu kişiler şunları görebilecek / artık göremeyecek." Kapsamı genişleten değişiklik ayrıca onay ister.
- "Rolü kaldır": kişiler nereye taşınacak, hangi davetler geri çekilecek.
- "Son değişiklikler": en üstteki satırda "Geri al".
- Metinler `messages.ts` içinde iki dilde. Yeni rolün adı iki dilde sorulur; ikincisi boş bırakılırsa birincisi kopyalanır (şema bütün dilleri ister).

## Kabul ölçütleri: ne nerede sınanabilir

Kayıt uç noktaları İş 5 ile gelir. İş 4 bittiğinde yalnız son iki satır bitmiş sayılır; ötekilerin kutusu, "Sonra" sütunundaki son iş de geçince işaretlenir.

| Ölçüt | İş 4'te sınanan | Sonra |
| --- | --- | --- |
| Taşeron başka firmanın kaydını **listede** göremez | Süzgeç, gerçek veri tabanında, yönetici hesapla eklenmiş kayıtlarla | İş 5 (uç nokta), İş 6 (tablo) |
| ... **tekil okumada** göremez | Aynı süzgeç, kimlikle | İş 5 |
| ... **aramada** göremez | Yok; arama yok | İş 5 (eski numara), İş 6 |
| ... **dışa aktarmada** göremez | Yok | İş 8 |
| Gizli alan yanıtta hiç yer almaz | İzdüşüm işlevi ve bulaşma | İş 5 (yanıt), İş 7 (geçmiş), İş 8 (dosya) |
| Salt okunur alana yazma reddedilir | Yazma denetimi işlevi | İş 5 (tekil ve toplu yama), İş 6 (yapıştırma), İş 8 (içe aktarma) |
| Rol değişikliği yeni sürüm oluşturur ve geri alınabilir | **Tamamı** | |
| Yetki denetimi olmayan uç nokta yakalanır | **Tamamı** (bugünkü ve eklenen rotalarla) | Kanarya testi İş 5'te uç noktalara bağlanır |

**Sonraki işlerin yetkiye değen ölçütleri** (sahibi o işlerdir): adım alanlarına yazma reddi (İş 5, 6); kilitli hücrelerin atlanması ve sayılması (İş 6); geçmişin doğru kişiyi göstermesi (İş 7); taşeronun içe aktarmayla başka firmanın kaydını değiştirememesi (İş 8). İş 5'e önerilen ek ölçütler: `party_id` ile `party_field` hiç ayrışmaz; kanarya testi bütün kayıt rotalarında geçer; üyelikten çıkarma ile süren yazma yarışında yazma reddedilir.

## 0013'ün açık sorularına bağlı yerler

Numaralar `docs/acik-kararlar.md` içindekilerdir. Taslak hepsinde A ile yazıldı.

| Soru | A ise | B ise | İş 4'te değişen |
| --- | --- | --- | --- |
| 1. Kim davet eder | Yönetici rolleri değiştirir ve kaldırırken kişileri taşır | Üyelik yalnız sahibindir; yönetici yine rol açar ve yetki düzenler, ama **üyesi olan rolü kaldıramaz** ve taşıma gerektiren geri almayı yapamaz | §13, §14; `app_people_level` yöneticiye yeni bir düzey döndüreceği için iki işlevin düzey koşulu |
| 2. Sahip sahibi çıkarır | Etkisi yok | Etkisi yok | |
| 3. Kabulde hemen girer | Kabul eden üye olur | "Onay bekleyen" kişinin üyeliği yoktur, yetkisi de yoktur | Rol kaldırılınca onay bekleyen davetler de geri çekilir |
| 4. Çıkarılanı kim geri ekler | Etkisi yok | Etkisi yok | Pasif satırdaki rol iki durumda da taşınır |
| 5. Sahipliği bırakan projede kalır | Sahiplikten gelen yetki o anda düşer, yalnız rolü kalır | Bütün üyelikleri de kapanır, hiçbir yetkisi kalmaz | Hesap değişmez; testin beklentisi değişir |
| 6. Herkesin firması yazılır | Davetle gelen herkesin firması vardır (kendine rol veren sahip hariç) | `all` rollü kişinin firması boş olabilir; dar kapsamlı rolde yine zorunlu | "Kendi firmasından birinin açtığı kayıt" (§7) firması boş açanı saymaz |
| 7. Kişi listesini kim görür | Üyelik işlemleri ve kişi seçme listesi yalnız sahip ve yöneticiye açık; ötekiler görebildikleri kayıtlardaki adları görür | Herkes ad, rol ve firmayı görür; e-posta yine kapalı | §9 işlem listesi, §10 kişi seçme listesi |
| 8. Davet e-postası | Etkisi yok | Etkisi yok | |
| 9. Sınırlar | Etkisi yok | Etkisi yok | |

7-A'nın bir sonucu proje sahibine 0013 cevaplanırken söylenmelidir: bir `user` alanına kişi seçmek gereken rol (örneğin kaynak mühendisi) kişi listesini göremezse alanı dolduramaz. Taslak, seçme kutusunda yalnız alanın `roles` listesine uyan ve kişinin görebildiği firmalardan olan adları gösterir.

Karar 0013'ün işlevleri (`app_people_level`, `app_role_is_restricted`, `app_role_check`, `app_project_join`) uygulanmadan 4-5 ve sonrası başlayamaz. 4-1 ile 4-4 onlara dayanmaz. 0013'ün İş 4'e bıraktığı beş madde: (1) §13 ve §15, (2) §14 korumalar, (3) §14 kaldırma, (4) §9 işlem listesi, (5) §13 ve §15.

## Testler

**Yetki hesabı (birim):** on bir gerçek rolün her biri için, paketlerden bağımsız elle yazılmış beklenen tablo; iki rollü kişide satır ve alan bazında birleşim; tanınmayan, bozuk ve boş rol; hesap sahibi üyeliksiz, üyeliği pasif, rollü; `project_manager` ve `member` hesap rolleri hiçbir şey vermez; bulaşma iki adım ötede; `editable_by: []`; rastgele üretilmiş tanımlarla: rol eklemek hiçbir yetkiyi azaltmaz.

**Süzgeç (veri tabanı):** iki proje, üç firma, her kapsam ve her yol; firması boş kayıt ve kişi; silinmiş bağ ve silinmiş bağlı kayıt `via` açmaz; `via` ikinci adıma geçmez; toplam sayı listeyle aynı; gizli alanla süzme, sıralama ve arama `unknown_field`; başka projedeki kaydın bağ üzerinden açılmadığı.

**Rol değişikliği:** beş niyetin her biri; eşzamanlı iki değişiklik (biri 201, öteki 409 `definition_changed`); aynı istek iki kez; on bir rolün her biri kaldırılmaya çalışılır ve sonuç ya geçerli bir tanımdır ya adı konmuş bir ret (atıf temizliğinin unuttuğu yer burada düşer); yöneticinin her yükseltme denemesi, geri alma yoluyla olan dahil; geri almada taşınan ve arada değişen üyeler; işleyici yarıda hata atarsa hiçbir satır kalmaz; kurulumun geri alınması rol değişikliğinden sonra reddedilir.

**Yarış:** üye çıkarma ile yazma, rol yetkisi kapatma ile yazma, rol kaldırma ile davet kabulü, rol kaldırma ile aynı role üye atama. İş 4'te yazan taraf, test desteğindeki küçük bir deneme rotasıdır; gerçek kayıt yolu İş 5'te sınanır.

**Şema ve doğrulayıcı:** her yeni kural için bozma testi, Python ve TypeScript aynı sonuç (`check:parity`).

**Bozma testleri** (her biri en az bir testi düşürmelidir):

1. Tanınmayan rol, okuma yetkisi verir.
2. İki rolün yetkileri tek torbada birleştirilir (kendi firmasını düzenleyen ve hepsini okuyan kişi hepsini düzenler).
3. Süzgeçten `fields`, `via` ya da `shared` yollarından biri çıkarılır; ayrıca `via` iki adım izlenir.
4. Kişinin firması boşken koşul düşürülür (herkesi görür).
5. Toplam sayı süzgeçsiz hesaplanır.
6. Gizli alan yanıtta `null` olarak kalır.
7. Gizli alanla sıralama kabul edilir.
8. Bulaşma yalnız bir adım izlenir.
9. Yazmada yalnız önceki hal denetlenir (taşeron kaydı başkasına devreder).
10. Görünmeyen kayda 404 yerine 403 döner.
11. `projectRoute` yetkiyi işleyiciden sonra sorar; ayrıca bildirimsiz rota eklenir; ayrıca bildirimi `project` yapılmış yeni bir rota eklenir.
12. Yazan rotada yetki, kilitten önce okunur ve yenilenmez.
13. Yönetici, rolü `own`'dan `all`'a çevirir (kendisi dar kapsamlıyken); `ai_spend` açar; kendi rolünü değiştirir; bunları "geri al" ile yapar.
14. `app_definition_activate` içinden yönetim yetkili rol karşılaştırması kaldırılır.
15. Uygulama rolüne `current_definition_id` güncelleme yetkisi geri verilir.
16. Rol kaldırma, onay görevini hedef role aktarır; ayrıca boşalan `editable_by` listesini kabul eder.
17. Kaldırılmış rolün kimliği yeni role verilir.
18. Geçerli olmayan sürümü yazan değişiklik geri alınır (aradaki değişiklik kaybolur).
19. Son yönetici rolü kaldırılır; ayrıca son yönetici üyenin rolünden yönetim yetkisi alınır.
20. Yetki önbelleği sürüm yerine proje kimliğiyle tutulur.
21. Motor koduna bir paket kimliği yazılır (kural 1 testi).
22. `third_party` rolü `all` kapsama döndürülür.

## Parçalar ve sıra

Her satır ayrı dalda biter ve yazmayan bir ajana denetletilir.

| Parça | İçerik | Ön koşul |
| --- | --- | --- |
| **4-0 Web ortak dosyaları** | Sözleşme tipleri, metinler, adresler, boş sayfa (karar 0013'teki 3d-0 kalıbı) | 3d'nin web parçaları ana dalda |
| **4-1a Şema ve doğrulayıcı** | `party_scope: assigned`, `readonly_fields`, `party_access`, rolde isteğe bağlı `package`; yeni kurallar Python ve TypeScript'te; tipler; `docs/03` | Bu taslağın denetimi |
| **4-1b Paketler** | Rollerin ve kayıt türlerinin yeni değerleri, yeni paket sürümleri, `packages:lock`. Yeni kural bugünkü paketleri geçersiz saydığı için 4-1a ile **aynı birleştirmede** ana dala girer | 4-1a; 2 ile 4. sorunun cevabı. 1. cevap gelmezse `assigned` boş atama yoluyla yazılır |
| **4-2 Yetki hesabı** | `compileAccess`, `effectiveAccess`, izdüşüm, yazma denetimi, `accessDiff`; saf kod ve birim testleri | 4-1a; 5. sorunun cevabı |
| **4-3 Süzgeç ve dizin** | `row-filter.ts`, dizin göçü, kanarya testinin süzgeç hali, hız ölçümü | 4-2 |
| **4-4 Uç nokta kapısı** | `projectRoute.access`, kilit sonrası yeniden okuma, önbellek, beş katlı test; var olan rotaların taşınması | 4-2 |
| **4-5 Veri tabanı işlevleri** | `app_definition_lock`, `app_definition_activate`, yetki daraltması, kurulum ve geri almanın bu yola taşınması | 3d ana dalda |
| **4-6 Rol değişikliği, sunucu** | Niyetten yama, korumalar, geri alma, uç noktalar | 4-4, 4-5 |
| **4-7 Roller ekranı** | Ekran, iletiler, ekran testleri | 4-0 ve §17'deki sözleşme |
| **4-8 Birleştirme** | Uçtan uca test, hız, dokümanlar, deneme senaryosu | hepsi |

Aynı anda yazılabilir: 4-1b ile 4-2; 4-3, 4-4 ve 4-5; 4-6 ile 4-7. 4-5 kurulumun çalışan koduna dokunduğu için tek başına denetlenir.

**Güncellenecek dokümanlar:** `docs/03` (roller, kayıt türü, korumalar), `docs/04` (firma kapsamı satırı, dizin, işlevler, yetkiler), `docs/01` satır 81 ile 92, `docs/05` İş 4 ve İş 5 ölçütlerinin bölünmesi, karar 0011 "Açık kalan", karar 0012 §6 ve §9 iletisi, karar 0013 "Tanım erişimin girdisidir", `docs/sozluk.md` (kapsam, etkili yetki, gizli alan), `CLAUDE.md` "Hazır dosyalar".

## Deneme senaryosu (proje sahibine)

İş 4 bittiğinde görebileceğiniz şey **Roller** ekranıdır. Taşeronun başka firmanın kaynağını görmediğini kendi gözünüzle ancak kayıt tablosu gelince (İş 5 ve 6) deneyebilirsiniz; o zamana kadar bunu otomatik testler sınar.

1. Yeni bir deneme projesi açın ve "Roller"e girin. (İlk rol değişikliğinden sonra bu projede paket kurulumu geri alınamaz; ekran da bunu söyler.)
2. "İnspektör"ü kopyalayın, adını "Gece vardiyası inspektörü" yapın, "Dışa aktarma" kutularını kapatın. "Kaydet"e basmadan önce çıkan özeti okuyun.
3. "Son değişiklikler"de değişikliğinizi görün ve "Geri al"a basın: yeni rol kalkmalı.
4. Aynı rolü yeniden açın, "Kişiler"den uydurma bir kişiye verin. Sonra rolü kaldırmayı deneyin: kişinin hangi role taşınacağı sorulmalı.
5. "Proje yöneticisi" rolünü kaldırmayı deneyin: izin vermemeli ve nedenini söylemeli.
6. Uydurma kişiye "Proje yöneticisi" rolünü verin ve gizli pencerede onunla girin: "Proje yöneticisi" rolü kilitli görünmeli.

## Gerekçe

- Yetkinin saf bir hesap ve tek bir SQL üreticisi olması, "her yerde aynı kural"ı sözle değil yapıyla sağlar; ikinci bir yorum yazacak yer kalmaz.
- Firma kapsamı açık yazılmak zorunda olduğu için yeni bir kayıt türü sessizce herkese açılamaz; hatayı paket yazarı görür, müşteri değil.
- Rol değişikliğinin sonucuna bakmak, bugün akla gelmeyen yükseltme yollarını da kapatır.
- Geçerli tanımı değiştirmenin tek bir veri tabanı işlevinden geçmesi, tanımın yetkinin girdisi olmasından doğan dolaylı yolu kapatır.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Firma kapsamını satır düzeyi güvenlikle veri tabanında uygulamak | Kural 6'ya aykırı ikinci katman olurdu; kural tanımdan gelir, veri tabanı tanımı bilmez. Toplanan değer, benzersizlik ve anahtar geçmişi gibi motor işleri de bütün satırlara ihtiyaç duyar |
| Birden çok rolde en kısıtlayıcıyı almak | Rol eklemek yetki azaltırdı; kimse sonucu öngöremez |
| Rolü yasak listesiyle yazmak ("şunu yapamaz") | Yeni kayıt türü kendiliğinden herkese açılırdı |
| Yetkiyi oturuma yazmak | Rol değişikliği yeniden girişe kadar geçmezdi |
| Hesap sahibini gizli bir proje rolüyle üyelere yazmak | Pasif üyelik ve kurulumun geri alınması kurallarıyla çakışır; sahiplik değişince temizlenmesi gerekir |
| Ekranın yama göndermesi | Uç nokta tanımın her yerini değiştirebilir hale gelirdi; yapay zekâ yaması ayrı bir işte, kendi denetimiyle gelir |
| İki rol değişikliğini birleştirmek | §14, 4. adım |
| Görünmeyen satır için "yetkiniz yok" demek | Kaydın var olduğunu söyler |
| Kapsamı saklanan bir özette tutmak | Eskiyen özet sızıntıdır; ölçüm gerektirirse yeniden ele alınır |

## Bu işte olmayanlar

Kayıt uç noktaları (İş 5); adım gönderme ve onaylama yetkisinin uygulanması ve düzenlenmesi (Faz 2); göstergelerde kapsam (Faz 2); tanımın rol dışındaki parçalarının düzenlenmesi; bakiye harcamanın uygulanması (Faz 3); kişiye özel istisna yetki (rol dışında yetki yazılmaz); kurulu projeye yeni paket sürümü.

## Bilinen sınırlar

- **Bugün kurulu projeler eski tanımla kalır.** Yeni kurallar onları geçersiz sayar ve rol değişikliği yapılamaz; dar kapsamlı roller eksik görür. Yükseltme yolu yoktur (bekleme listesi). Bugün yalnız deneme projeleri olduğu için yenisi açılır. Bu yüzden 4-1 **ilk gerçek kullanıcıdan önce** bitmelidir.
- Benzersizlik hatası, görünmeyen bir kaydın numarasının kullanıldığını söyler; numaranın proje içinde tek olması bunu gerektirir. Otomatik numaradaki boşluklar da başka kayıtların varlığını belli eder.
- Bir kaydın firması değişirse eski firma kaydı artık göremez, yeni firma eski dönemin geçmişini de görür. Kapsam yalnız bugünkü sahibe bakar.
- Taşeron, kendi kaydındaki toplanan değerden (son NDT sonucu gibi) göremediği bir raporun sonucunu öğrenir; bilerek böyledir (§10).
- Ekli dosyanın içi süzülemez (§6).
- Okuma yetkisi olan kişi ekranı kopyalayabilir; `export` yalnız dosya üretmeyi kapatır.
- Hesap sahibi kendine her rolü verebilir; 5. iş kararının A seçeneği bir engel değil, bir izdir.
- Bir adımın tek görevlisi olan rol, adım görevleri düzenlenebilir olana kadar (Faz 2) kaldırılamaz. Kimseye verilmezse zararı yoktur.
- `project` türüyle bildirilip veri döndüren hatalı bir rotada testin 3. katı gerekçe ister, ama gerekçeyi insan yazar; veriyi ancak denetçi ve kanarya testi görür.
- Yama doğrulaması ana iş parçacığını yaklaşık 200 ms tutar; istek sınırı korur, yetmezse ayrı iş parçacığı (bekleme listesindeki aynı satır).

## Ne ters gidebilir

| Risk | Tasarımın cevabı |
| --- | --- |
| Taşeron öteki firmanın kaydını bir yan yoldan görür | Tek süzgeç; §9 ve §10 tabloları; kanarya testi |
| Yeni uç nokta yetkisiz yayına girer | Beş katlı test (§11) |
| NDT firması ya da taşeron işini göremez, saha durur | `party_access`; doğrulayıcı sessiz türü reddeder; on bir rolün beklenen tablosu proje sahibinin cevabıyla yazılır |
| Yönetici rol üzerinden kendini yükseltir | `accessDiff`, yönetim yetkili rol ve kendi rolü kapalı, geri alma aynı denetimden, SQL değişmezi; bozma 13, 14 |
| Son yönetici kalkar, proje yönetilemez | İki koruma; hesap sahibi her zaman düzenler; bozma 19 |
| Rol kaldırılır, üyede ölü rol kalır ya da adım onaysız kalır | `moveTo`, `roles_orphaned`, `role_has_duty`; bozma 16, 17 |
| Çıkarılan kişinin süren isteği kayıt yazar | Kilitten sonra yeniden okuma; bozma 12 |
| İki yönetici aynı anda kaydeder, biri ötekini siler | `baseVersionId` ve kilit; 409 |
| Geri alma, sonraki değişiklikleri de siler | Yalnız son değişiklik geri alınır; bozma 18 |
| Süzgeç 100.000 kayıtta yavaşlar | Dizin, ölçüm sınırı, `via` tek adım; ölçüm 4-3'ün kabulüdür |
| 4-5, çalışan kurulumu bozar | Ayrı parça ve denetim; 3c'nin davranış testleri değişmeden geçmelidir (yalnız sütun yetkisini sınayan testler güncellenir) |
| Atanan işin tanımı gecikir | Rol az görür, fazla görmez; öteki parçalar beklemez |

## Proje sahibine sorulacak iş kararları

Beş soru vardır; `docs/acik-kararlar.md` dosyasına, oradaki dokuz soru cevaplanınca eklenir. Öteki seçenek seçilirse tasarımda değişen:

| Soru | Taslaktaki | Öteki seçenekte değişen |
| --- | --- | --- |
| 1. Üçüncü taraf muayene için "atanan iş" | Seçilmedi (§7) | Şemadaki atama yolunun adı ve paket; süzgecin biçimi aynı |
| 2. Taşeron ortak listeleri (WPS, hat, izometri) görür mü | A: görür, `shared` | `via` ile yalnız kendi kaynaklarının bağlı olduğu satırlar; ölçüme girer |
| 3. NDT firması neyi görür | A: yalnız kendisine gönderilen talepler ve içindeki kaynaklar | Rolün kapsamı `all` olur; şema ve süzgeç değişmez |
| 4. Taşeron NDT raporunu görür mü | A: yalnız sonucu görür; `ndt_report` yetkisi kalkar | `via: ["welds"]`; rapor dosyası bütün firmaların sonucunu gösterir |
| 5. Projede rolü olmayan hesap sahibi kayıt değiştirir mi | A: görür, değiştirmek için kendine rol verir | §2'de altı eylemin hepsi; §12'deki sahiplik kilidi notu kayıt yazmayı da kapsar |

## Bulunan çelişkiler

| Nerede | Çelişki | Taslağın yolu |
| --- | --- | --- |
| Paketler ile `docs/03` "Varsayılan kurallar" | Bağlam'daki bulgular: `own` kuralı NDT firmasını ve taşeronun raporunu kapatıyor, on yedi tür sessiz, `analysis` modülü kimsede yok | §6 |
| `docs/03` ile `docs/05` | "İki koruma" farklı sayılıyor: `docs/03` onaylayacak rol kalmamasını, `docs/05` tanımı düzenleyecek kişi kalmamasını yazıyor; ortak olan yalnız üyelerin taşınması | Üçü de uygulanır |
| `docs/01` satır 88 ile 92 | Hesap düzeyinde "Proje yöneticisi" ve "Üye" rolleri anlatılıyor; 15. karar yalnız sahip rolünü kullanıyor | §2; `docs/01` düzeltilir |
| `docs/04` "Proje içi yetki" | Firma kapsamı "`party_id` koşulu" diye anlatılıyor; tek koşul NDT firmasını çalışmaz yapıyor | §6, §8 |
| Karar 0012 §6 | Kurma ve geri alma yetkisi İş 4'te `definition: "edit"` olacaktı; uygulanamaz | §16: hesap sahibinde kalır |
| Karar 0013 §7 ile İş 4 maddesi (2) | Biri son yöneticinin çıkarılması "engellenmez" diyor, öteki korumanın onu "kapsamasını" istiyor | §14: rol değişikliğinde engellenir, kişi çıkarmada uyarılır |
| Şema, `manage_users` | "user & role management screen" diyor, `docs/03` rol değişikliğini tanım değişikliği sayıyor | §13: ikisi birden |
