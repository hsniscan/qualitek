# 0014: Yetki katmanı ve rol yönetimi

Durum: tasarım dört tarafsız denetimden geçti (son ikisi ikişer denetçiyle, 22 Aralık 2026), bulguların hepsi işlendi ve **kodlanıyor**. Açık yüksek ya da orta bulgu yoktur. Neyin değiştiği sondaki tablolardadır; her parçanın kod denetçisi son iki tablodan başlar.

Büyük saha soruları 22 Aralık 2026'da cevaplandı (`docs/acik-kararlar.md`, 38 ile 46). Kalan altı küçük soru 23 Aralık 2026'da cevaplandı (61 ile 66; "Cevaplanan son sorular"). Dördü bu belgedeki kapalı yolu açar: **paketlerin içeriği için geçerli belge karar 0020'dir**, burada yazan paket örnekleri onunla çelişirse o geçerlidir.

## Bağlam

Roller tanımda durur ve paketle gelir, ama bugün hiçbir şeyi kısıtlamaz. İş 4 üç şey getirir: rolleri okuyup her istekte uygulayan tek katman, rolleri değiştiren ekran, ve üçüncü taraf muayenenin yalnız kendisine atanan işleri görmesi (20. karar).

**Depoda bugün olanlar (dosyada doğrulandı, 3d'den sonra):**

- `libs/engine/src/index.ts` yer tutucudur; yetki kodu ve kayıt uç noktası yoktur.
- Şemada rol (`schema/definition.schema.json`, `$defs/role`): `party_scope` yalnız `own` ve `all`; kayıt türü başına altı eylem; `hidden_fields` var, "salt okunur alan" yok. `hidden_fields` öğesi `id` desenindedir: alan grubunun içindeki alanlar (`ndt` grubundaki sonuç gibi), bağın ek alanları ve tablo sütunları yazılamaz.
- `party_field` kayıt türü başına tek alandır, isteğe bağlıdır (`libs/definition/src/validator/fields.ts`).
- Adımda görevli rol akışın modülüne ve `read` yetkisine, `editable_by` içindeki rol alanın modülüne ve `update` yetkisine sahip olmalıdır (`validator/role-access.ts`, `tools/role_access.py`).
- `applyPatch` onayın kaldırılmasını reddeder (`patch/approval.ts`). Tanım yaması yazan tek yol hâlâ paket kurulumudur.
- `runInProjectScope`, `app_project_access`'ten `accountRole`, `isMember`, `roleKeys`, `partyId`, `projectStatus`, `hasDefinition` alır (`db/src/scope.ts`). Yalnız **etkin** hesap üyeliği ve etkin proje üyeliği sayılır. Geçerli sürümün kimliği kapsamda yoktur; rol kimlikleri tanımla karşılaştırılmaz. Kapsam hiçbir satırı kilitlemez. Hesap sahibi üyelik satırı olmadan da projeyi görür, o durumda `roleKeys` boştur.
- `projectRoute` (`apps/api/src/projects/project-route.ts`) yetki bilgisi istemez. Bugün onunla kayıtlı on bir rota vardır: proje sayfası, kurulum, geri alınması, `GET /people` ve kişileri, tarafları, davetleri değiştiren yedi rota. Proje altındaki her rotanın onunla kaydedildiğini `apps/api/src/projects/routes.test.ts` sınar. İşleyici oturum özetini yalnız `beforeScope` üzerinden alır.
- **Kişi yönetimi veri tabanındadır.** Düzey `app_people_level(p_user, p_project_id)` (`owner`, `manager`, boş), rol ve taraf uyumu `app_role_check(p_project_id, p_role_keys, p_party_id, p_level, p_party_required)`, yönetim yetkili rol `app_role_is_restricted(p_role)`, dokunma kuralı `app_member_touchable(p_actor, p_level, p_project_id, p_user)`, kilit `app_people_lock(p_token_hash, p_project_id)`, işlem satırı `app_people_log(...)` yardımcısındadır (hepsi `0014`, uygulamaya kapalı). Rolleri **geçerli tanımdan** okurlar. TypeScript bunları yeniden hesaplamaz; ekran `app_project_people_level` ve `app_project_roles` cevabını gösterir.
- `party`, `invitation` ve `project_member` satırlarını uygulama rolü yalnız okur; yazan işlevlerdir ve her yazma `kind = 'membership'` taşıyan bir `operation` satırı bırakır.
- `record.party_id` sütunu vardır (`0004_record_tables.sql`). Uygulama rolü `definition_version`'a ekler ve `project.current_definition_id`'yi günceller (karar 0012 §6; karar 0013 "Bilinen sınırlar": tanım erişimin girdisidir).
- Göçler ana dalda `0016`'da biter. `0017` ve `0018` 4-0 ile 4-5a'nındır; sonraki parçalar `0019`'dan başlar, sırayı birleştirme verir.

**Paketlerdeki boşluklar** (üç paketin rolleri birleştirilip kayıt türleriyle karşılaştırıldı):

| Bulgu | Sonucu |
| --- | --- |
| `ndt_contractor` `own` kapsamlıdır, ama `ndt_request`, `weld`, `wpqt_request` kayıtlarının `party_field` alanı taşerondur | NDT firması kendisine gönderilen talebi göremez |
| `ndt_report.party_field` NDT firmasıdır | Taşeron kendi kaynaklarının raporunu göremez |
| 27 kayıt türünün 17'sinde `party_field` yok; `subcon_quality` bunların beşini okur | Dar rolün bu türlerde ne göreceği yazmaz |
| Bazı roller modülüne erişemediği türde `read` taşır (`ndt_contractor` ile `weld`, `subcon_quality` ile `isometric` gibi) | Anlamı yazılı değil (§4) |
| `analysis` modülü hiçbir rolde yok | Analiz arşivi listesini kimse açamaz |
| `ndt_request.request_date` zorunludur ve `editable_by` listesinde `project_manager` yoktur | Proje yöneticisi, yetkisi olduğu halde NDT talebi açamaz; kopyaladığı rol de açamazdı (§13) |
| `wpqt_request` kaydında testi yapacak NDT firması alanı yok | Akışın NDT adımını gönderen firma kaydı göremez |

## Karar

### 1. Tek katman nerede durur

`libs/engine/src/access/` altında iki bölümdür; bağımlılık yönü `db` ← `engine` ← `api`:

- **Karar bölümü** saftır: tanımı ve kişinin projedeki yerini alır, ne yapabileceğini söyler. Veri tabanı ve HTTP bilmez.
- **Süzgeç bölümü** (`row-filter.ts` ve yanındakiler) kararı SQL'e çevirir. Yetki için SQL üreten tek yerdir. SQL'i `@qualitek/db/query` içindeki `sql` kurucusuyla yazar; `pg`'ye bağlanmaz. Beş giriş vardır:
  - `rowFilter(grant, { projectId })`: `covers(r)` (liste, sayı, tekil okuma), `marks(r)` ve `marksOf(değer, kimlik)` (satır işaretleri), `exists(r)` (bağın hedefi: silinmemiş kayıt; kapsamı `marks` söyler).
  - `valueQuery(steps, { projectId }, store)`: `queryPath`'in verdiği adımlarla süzme (`some`, `empty`) ve sıralama (`value`). Alanın kayıtta nerede durduğunu `store` söyler (İş 5).
  - `listOperations(tx, { access, people }, { limit, before }, { projectId })`: işlem listesi.
  - `recordParties(grant, { projectId })` (`parties(r)` ve `partiesOf(değer, kimlik)`) ve `assignmentFilter(access, grant, { projectId })` (`assignments.ts`, §7): yazma denetiminin sorduğu "kayıt kimin, kişinin firmasına atanmış mı" ve "bu atama bu kişiye söylenir mi".
  - `writePartyColumns` ve `findPartyMismatches` (`libs/engine/src/records/party-columns.ts`): firma sütunlarının tek yazıcısı ve ayrışma sorgusu (§8, 4. kural). `creatingParty(scope)` açan firmayı verir; değer yalnız `INSERT` ile yazılır.

```ts
compileAccess(definition: JsonObject): CompiledAccess          // tanım sürümü başına bir kez
effectiveAccess(compiled: CompiledAccess, person: {
  accountOwner: boolean; isMember: boolean; roleKeys: readonly string[]; partyId: string | null
  people: 'owner' | 'manager' | null                           // veri tabanının cevabı, burada hesaplanmaz
}): Access                                                     // istek başına, yalnız ProjectScope'tan

interface Access {
  definition: 'none' | 'view' | 'edit'
  manageRoles: boolean
  people: 'owner' | 'manager' | null
  modules: ReadonlySet<string>
  record(type: string, action: RecordAction): RecordGrant | null   // izin yoksa null
}
```

Kayıt okuyan ve yazan her işlev (İş 5) `RecordGrant` ister. Bu markalı tip yalnız burada üretilir; yetki sorulmadan kayıt işlevi çağırmak derlenmez. Motor hiçbir modül, tür, alan ya da rol adı bilmez (kural 1): bir test paketlerin kimliklerini `libs/engine/src` ve `apps/api/src` içindeki metin sabitlerinde arar. Ekran yetki hesaplamaz, sunucunun gönderdiği özete göre gizler (kural 6). İzin, özel alanlı bir sınıfın nesnesidir: elle yazılamaz, kopyası izin sayılmaz ve hangi eylem için verildiği tipinde yazar. Süzgecin satır işaretleri de üretildikleri izne bağlıdır; başka eylemin işareti derlenmez, başka türün ya da kişinin işareti çalışırken hata verir. Veri tabanından dönen sütun da böyledir: içinde onu üreten süzgecin damgası ve satırın kimliği vardır; `marksOf` başka süzgecin sütununu (başka kişinin, türün, eylemin, aynı izinle kurulmuş ikinci süzgecin) ve başka satırınkini reddeder. Bir satırda listenin ve birkaç bağın işareti yan yana döner; **her sütun için ayrı süzgeç kurulur**; satırları sırayla eşleyip karıştıran kodda da hata çıkar. Yazmanın sorduğu firmalar (`recordParties`) aynı biçimde damga ve kimlik taşır. Kimlik okunan işarette ve firmalarda **saklanır**: izdüşüm işaretin kendi satırından, yazma denetimi işaret ile firmaların aynı kayıttan olduğunu sorar, değilse hata verir. Yoksa bize yalnız atanmış kaydın işaretiyle bizim olan kaydın firmaları yan yana gelince, firma kendisine atanan işi başkasına atayabilirdi (denendi). `rowFilter` elle yapılmış ya da kopyalanmış izni de çalışırken reddeder. Rolde yazılı ama tanımda olmayan modül ve kayıt türü yetki vermez, `problems` listesinde bildirilir. Kural 1 testi metinlerden başka nesne anahtarlarını, nokta ile erişimi ve şablon içindeki kodu da arar; gerekçeli küçük bir istisna listesi vardır.

**Kişi yönetimi katmana nasıl bağlanır** (`docs/05`, İş 4, 5. madde). Üyelik, davet ve taraf satırlarını yazan işlevler yetkiyi kilit altında sormak zorundadır; bu yüzden ölçüt SQL'de **kalır** ve TypeScript'e kopyalanmaz. Bağ iki yerdedir:

- `app_people_level`: katman, kişi düzeyini isteyen rotada `app_project_people_level` cevabını kapsamın içinde bir kez sorar. Bugün (4-4a) onu yalnız `people` türündeki rotanın kapısı sorar (§11) ve işleyiciye `level` olarak verir; bu rotalar tanımı okumadığı için ortada `Access` yoktur. Öteki türlerde kapı düzeyi sormaz ve `Access.people` **boştur**. İşlem listesinin süzgeci (§9) düzey ister: o rotayı yazan iş, düzeyi kapıda sordurup `Access.people` alanını doldurur; yoksa üyelik satırları yöneticiye de görünmez. Proje sayfasındaki `peopleLevel` aynı işlevin cevabıdır. İşlevler aynı soruyu kilit altında yine kendileri sorar; kapı yalnız erken cevaptır.
- `app_role_check`: "bu rol bu kişiye verilebilir mi" sorusunun tek yeridir; rol kaldırılırken üyeler taşınırken de o çağrılır (§13). Katman "verilebilir mi" hesaplamaz, `app_project_roles` cevabını okur.

TypeScript'te iki ölçütün karşılığı bulunmak zorundadır, çünkü henüz yazılmamış bir tanım üzerinde sorulur: yönetici rolü (`adminRoleKeys`, var) ve yönetim yetkili rol (`isRestrictedRole`, yeni). İkisi SQL karşılığıyla (`app_role_is_admin`, yeni; `app_role_is_restricted`, var) aynı örnek rollerde, eksik ve beklenmeyen değerler dahil, karşılaştırılır.

### 2. Etkili yetkinin hesabı

**Satırda ve eylemde ret, alanda izin.** Yazılmamış kayıt türü, eylem ve kapsam yasaktır. Okunan bir kaydın alanları ise gizlenmedikçe görünür. Hiçbir rol ötekinin verdiğini geri alamaz.

**Birden çok rol.** Her rol, her eylem için ayrı bir **izin** üretir (kapsam, gizli alanlar, yazılabilir alanlar); tek torbaya atılmaz:

- Bir kayıtta bir eylem, o kaydı kapsamına alan en az bir izinle olur. "Kendi firmasını düzenler" ile "hepsini okur" taşıyan kişi hepsini okur, yalnız kendisininkini düzenler.
- Bir alan bir kayıtta, o kaydı okutan izinlerden en az biri onu gizlemiyorsa görünür.
- **Yarımlar birleştirilmez:** alanı yazmak için aynı rol hem `update` (ya da `create`) hem alan hakkını, rol yönetmek için aynı rol üç koşulu birden (§12) taşımalıdır. Dışa aktarma da ayrı bir izindir: dosyaya yalnız aynı rolün hem dışa aktardığı hem gösterdiği alan girer. Bağlı kayıtta da böyledir: kişinin o türde dışa aktarma yetkisi yoksa dosyada yalnız bağlı kaydın anahtarı yazar.

**Hesap sahibi.** Yetkisi `accountOwner`'dan gelir, üyelik satırından değil. 44. karar: her türde `read` ve `export`, kapsam `all`, gizli alan yok; tanım, rol ve kişi yönetimi. `create`, `update`, `delete`, `import` için projede kendine rol verir (`app_project_join`, ekranda "Bu projede kendime rol ver"; 3d'de yazıldı). Paketi kuran kişi yönetici rollerini zaten alır. İş atama (§7), adım gönderme ve onaylama hiçbir zaman sahiplikten gelmez.

**Öteki hesap rolleri** (`project_manager`, `member`) hiçbir yetki vermez ve atanmaz; karar 0011'in açık sorusu böyle kapanır.

**Tanınmayan ya da bozuk rol** hiçbir yetki vermez, `warn` günlüğüne yazılır; öteki roller çalışır. Rolü olmayan üye yalnız proje sayfasının bugünkü özetini (ad, durum, kurulu paketler) görür. 3d'den sonra böyle bir üye yalnız projeyi açmış ya da kurulumu geri alınmış hesap sahibidir; davetle gelen herkesin rolü vardır. Bozuk rol bütünüyle yetkisizdir; okunabilen yarısı kullanılmaz, çünkü gizleme listesi düşmüş bir rol fazlasını gösterirdi. Veri tabanı kişi düzeyini kendisi hesapladığı için, yalnız alan listesi bozuk bir yönetici rolü orada `manager` sayılmayı sürdürür. Bu bilinen sınırdır; doğrulayıcı böyle bir rolü tanıma almaz.

**Tarafsız kişi.** `party_kind` değeri `client`, `subcontractor` ya da `third_party` olan rol, tarafı boş olan üyede hiçbir yetki vermez (45. karar). Yeni satır böyle oluşamaz ("Hesap sahibinin tarafı"); kural, ondan önce verilmiş satırlar içindir.

### 3. "Göremediğin yoktur, yapamadığın yasaktır"

Görünmeyen tür, modül ya da kayıt var olmayanla **aynı** cevabı alır (404 `not_found`); görünmeyen alan 400 `unknown_field`. Kaydı görüp eylemi yapamayan 403 `forbidden`, alanı görüp yazamayan 403 `field_read_only` alır. Süzgeç sorgunun içindedir; önce okuyup sonra karar veren kod yazılmaz.

### 4. Modül ve kayıt türü

- **Modül** bir iş alanının kapısıdır. Olağan okuma (liste, tekil, arama) ve öteki eylemler (yeni `assign` dahil, §7), hem türün modülünü hem eylemi ister.
- **Modülsüz `read`, "bağlantıdan görme"dir:** kayıt yalnız başka bir kaydın bağlantı hücresinde ve kişinin yazabildiği bağlantı alanının seçme kutusunda, yalnız anahtarıyla görünür. Kapsam burada da geçerlidir.
- `read` olmadan öteki eylemler anlamsızdır; doğrulayıcı bunu hata sayar. Silinenler listesi ve geri getirme `delete` ister. Dosya, kaydın ve alanın yetkisinden geçer.

### 5. Alan: gizli ve salt okunur

- **Gizli** (`hidden_fields`): alan yanıtta hiç yer almaz; adı da, boş değeri de gönderilmez.
- **Salt okunur:** role `readonly_fields` eklenir. `editable_by` alanın kuralı olarak kalır ("yalnız şu roller yazar"); `readonly_fields` rolün kuralıdır.
- **Yalnız şunlar görünür** (`visible_fields`): rol, bir türde görünecek alanları tek tek sayar; anahtar ve firma alanı dışındaki her alan gizlidir, **sonradan eklenenler de**. NDT firması için kullanılır (42. karar): gizlenecekler sayılsaydı, başka bir paketin kaynağa eklediği alan kendiliğinden ona açılırdı.
  - **Motorun alanları da** listede yoksa gizlidir: durum alanı (`inspection_state`), durum zincirinin "kimde" alanı (`held_by`, örneğin `current_holder`), adım alanları (`<adım>_submitted_by`, `_submitted_at`, `_approved_by`, `_approved_at`), `created_at`, `created_by`, `updated_at`, `updated_by`. Yoksa gizlenen kaynak tarihi adım tarihinden okunurdu. Listeye yazılabilirler; motor alanının sahibi, durum, "kimde" ve adım alanlarında akışın modülü, ötekilerde türün modülüdür. `id` ve `version` her zaman döner ve listeye yazılmaz: bağ ve düzenleme onlarsız çalışmaz, bilgi taşımazlar. Durum alanı kişiye gizliyse o akışın adım alanları, "kimde" alanı ve bunlardan hesaplananlar da gizlidir, çünkü kimin ne zaman onayladığı ve kaydın kimde beklediği durumu söyler. Bu alanları `visible_fields` içine yazmak yetmez, durum alanı da yazılmalıdır.
  - `extend_roles` birleşimi: listeyi bir türde yalnız o türe `read` veren paket **açar**, öteki paketler açılmış listeye yalnız ekler; açılmamış türde liste yazmak birleştirme hatasıdır, çünkü var olan geniş yetkiyi daraltırdı. Liste varken aynı türe yazılmış `hidden_fields` hata sayılmaz: listede olmayan alan zaten gizlidir, ikisinde birden geçen alan gizli kalır.
- Üçü de alan adından başka **`grup`** (grubun tamamı), **`grup.alan`** (her öğede o alan, örneğin `ndt.result`, `sides.material_grade`), **`bağlantı.ek_alan`** ve **`tablo.sütun`** kabul eder. Grup, alan grubunun kimliğidir (`sides`), öğesi (`side_1`) değildir: tek bir öğe (yalnız RT, yalnız birinci taraf) ayrı gizlenemez.
- **Yazılabilir alan** = görünür, `readonly_fields` içinde değil, `editable_by` yok ya da rolü içeriyor, alanın kendi modülü rolde var, motorun yazdığı alan değil. `editable_by: []` "kimse yazamaz" demektir. **Adım formunun alanları ayrıdır:** adımı gönderen, formdaki alanları adımın rol listesiyle yazar; `update` yetkisi ve alan listesi aranmaz (karar 0007, kural 2). Yoksa kaynakçı testinde "Karar" adımını gönderen muayene firması kararını yazamazdı. **Kapsam yine aranır:** dar rol adımı ancak kaydı bir yazma yoluyla (sahibi, ikinci firma, açan, atama) kapsıyorsa gönderir, onaylar ya da kapatır; bağdan (`via`) ya da ortaklıktan (`shared`) okuduğu kayıtta gönderemez. Ölçüt motordaki `checkStep` işlevidir (4-1b; karar 0020 §7, karar 0007 kural 2 eki). Uygulaması Faz 2'dedir.
- Başka modülün eklediği alan modülüne bakılmadan görünür; gizlenecekse ekleyen paket `extend_roles` ile gizler. Sıfırdan açılan rolde, **kapsamı `all` olan rollerden en az birinde gizli olan alan gizli başlar**; ekran bunları sayar, istenirse açılır. Yoksa elle gizlenmiş kimlik belgesi yeni rolde açık kalırdı. Yalnız dar rolde gizli olan alan sayılmaz: NDT firmasından gizlenen kaynakçı ve sonuç alanları, sonradan açılan her rolü kör başlatırdı. **Projede eklenmiş alan (`custom`) her zaman gizli başlar** (karar 0031 §4): onu gizleyen hiçbir rol kalmamış olabilir. Gizli başlayan alanlar sunucuda yazılır, rolün okumadığı türlere de; ekran açılacakları `open_fields` ile tek tek bildirir. Rol bir türde `visible_fields` taşıyorsa o türde bu kural uygulanmaz. Var olan rolde bu koruma yoktur, ama söylenir: bir değişiklik böyle bir alanı role açıyorsa etki bunu ayrıca sayar (`opens_hidden`); rolün okumadığı türdeki gizleme satırının silinmesi de sayılır, çünkü tür sonradan açılınca alan da açılır. Kapsam genişleyince rolün gördüğü bu tür alanların hepsi sayılır: kendi firmasının kimlik belgesini gören rol artık bütün firmalarınkini görür.
- **Bulaşma.** Gizli alandan türeyen alan da gizlidir. Doğrulayıcının döngü haritası (`v.dep`) buna **yetmez**: göstergeden gelen ve yalnız sayan toplamlarda boştur. Ayrı bir işlev (`visibilityDependencies`) yazılır; hesaplanan alanın formülünü, toplamın `from` ya da `by` bağını, `field`, `where` ve `order_by` alanlarını, göstergenin okuduğu bütün alanları ve bunların bağımlılıklarını sonuna kadar izler. Bağımlılığı çözülemeyen türetilmiş alan, rolün herhangi bir gizli alanı varsa gizli sayılır ve sunucu hatası olarak `error` günlüğüne yazılır; bir test, paketlerde böyle alanın hiç olmadığını sınar. Döngü haritası değişmez.
- `visible_when` koşulu gizli alana dayanan alan o role gösterilmez; doğrulama iletisi de gizli alanın adını taşımaz.
- **Yeni doğrulayıcı kuralları:** anahtar ve firma alanı gizlenemez; zorunlu ve varsayılansız alan, `create` yetkisi olan role gizli ya da salt okunur yapılamaz; üç liste var olan yolları gösterir. `editable_by` yüzünden zorunlu alanı yazamayan rolde hata değil, rol ekranında uyarı çıkar: "Bu rol yeni kayıt açamaz." (`roleWarnings` ve etkideki `cannot_open`; dar rolün kendi firması sayılmaz, onu motor yazar, tablo satırının ve bağın zorunlu parçası, tablo ya da bağ da zorunluysa sayılır: yoksa satır eklemeden kayıt açılabilir.) Anahtar ya da firma alanı, türü okuyan role gizli bir alana dayanamaz: o alan her zaman göründüğü için gizlenen değeri söylerdi. Bir yolun `whole` ile kapattığı alana dayanan türetilmiş alan da yazılamaz: dosya, kapalı olduğu kayıttan değil toplandığı kayıttan açılırdı. Kap içinde kap (grubun, tablonun ya da bağın ek alanlarının içinde tablo ya da ek alanlı bağ) yazılamaz ve durum ile "kimde" alanı motorun ayrılmış adlarını alamaz: ikisi de gizlenemeyen bir alan doğururdu.

### 6. Firma kapsamı

Kayıt türüne isteğe bağlı `party_access` eklenir:

```json
"weld":        { "party_field": "company",
                 "party_access": { "assignable": ["third_party"],
                   "via": [{ "link": ["ndt_request.welds"], "party": "ndt_company", "scopes": ["own"] }] } },
"ndt_request": { "party_field": "company", "party_access": { "field": "ndt_company" } },
"ndt_report":  { "party_field": "ndt_company",
                 "party_access": { "via": [
                   { "link": ["welds"], "party": "company", "scopes": ["own"],
                     "whole": { "fields": ["report_file"], "link": ["welds"], "party": "company" } },
                   { "link": ["welds"], "assigned": true, "scopes": ["assigned"],
                     "whole": { "fields": ["report_file"], "link": ["welds"], "assigned": true } }] } },
"wps":         { "party_field": "owner",
                 "party_access": { "shared": { "scopes": ["own"], "owner_kinds": ["main_contractor"] },
                   "via": [{ "link": ["wpqt_request.wps"], "assigned": true, "scopes": ["assigned"] }] } },
"tp_document": { "party_access": { "via": [
                   { "link": ["test_package"], "party": "company", "scopes": ["own"],
                     "whole": { "fields": ["generated_file", "signed_file"],
                                "link": ["test_package", "weld.test_package"], "party": "company" } }] } },
"isometric":   { "party_field": "fabrication_company", "party_access": { "field": "erection_company" } },
"line":        { "party_access": { "via": [
                   { "link": ["isometric.line"], "party": "fabrication_company", "scopes": ["own"] },
                   { "link": ["isometric.line"], "party": "erection_company", "scopes": ["own"] }] } }
```

Başka bir paketin türüne yol eklemek (`piping` paketinden `welding` paketinin türüne):

```json
"extend_record_types": [
  { "record_type": "pqr", "module": "weld_log",
    "party_access": { "via": [
      { "link": ["wps.pqrs", "weld.wps"], "assigned": true, "scopes": ["assigned"] }] } }
]
```

| Yol | Anlamı | Okuma | Yazma |
| --- | --- | --- | --- |
| `party_field` | Kaydın sahibi firma | Evet | Evet |
| `field` | İşi alan ikinci firma; tek alandır (§8). Yalnız `own` kapsamda | Evet | Evet |
| `via` | Bağlı kayıt bu firmanınsa. Hangi bakımdan: `party` (o türün `party_field` ya da `field` alanının adı) **ya da** `assigned: true` (bağlı kayıt bu firmaya atanmış, §7); ikisinden tam biri. `scopes` içinde `assigned` varsa `party` yalnız o türün `party_field` alanı olabilir. `scopes` **zorunludur** ve yolun hangi kapsamlı rolde çalıştığını sayar; `assigned: true` yalnız `["assigned"]` ile yazılır | Evet | Hayır |
| Atama | Yalnız `assigned` kapsamda: kayıt bu firmaya açıkça atanmış (§7) | Evet | Evet |
| `shared` | Kaydın sahibi, türü `owner_kinds` içinde olan bir tarafsa. Açık olduğu **kapsamlar** sayılır | Evet | Hayır |
| Bizim açtığımız | Yalnız `assigned` kapsamda: kaydı açanın o günkü firması (§8) | Evet | Evet |

İkinci firma üzerinden geçen `via` yolu, ya da şartı ikinci firmaya bakan `whole`, `assigned` kapsamda sayılmaz. Motor böyle bir yolu kullanmaz ve bildirir; kurulu eski tanım için de geçerlidir.

- **`link` bir ya da iki adımdır**, açılan kayıttan dışarıya doğru. Adım ya kaydın kendi bağlantı alanıdır (`welds`) ya da kendisine bakan alandır (`ndt_request.welds`); ikinci adım birincinin vardığı kayıttan başlar. Hiçbir yol kendiliğinden uzamaz.
- **`scopes` neden var.** NDT firması ile muayene firması aynı türdendir (`third_party`), ve bir firma projede iki işi birden yapabilir. Yol kapsam saymasaydı, NDT için gönderilen kaynaklar aynı firmanın muayene rolüne atama olmadan açılırdı; yanlış firmaya yapılan bir atama da rakibin raporunu NDT rolüne açardı. Aynı nedenle `assigned` kapsama açık yolda `party` (`whole` içindeki de) `field` alanını gösteremez, doğrulayıcı reddeder: ikinci firma olmak atanmak değildir.
- **`whole`, bölünemeyen alan içindir** (dosya): sayılan alanlar, bu yolla açılan kayıtta yalnız `link` ile varılan **bütün** kayıtlar aynı firmanınsa (ya da ona atanmışsa) görünür. `link` ayrıca yazılır, çünkü test paketi belgesi kaynağa doğrudan bağlı değildir. Varılan kayıt yoksa alan kapalıdır. **Aynı kaydı birden çok yol açıyorsa** yollar birleşir: satırı açan yollardan en az birinde `whole` yoksa ya da şartı sağlanıyorsa alan görünür, yoksa kapalıdır (§2: hiçbir izin ötekinin verdiğini geri alamaz). Süzgeç satırın hangi yoldan açıldığını söylemezse, o izindeki bütün `whole` alanları kapalı sayılır.
- **Yolu ekleyen paket.** Bir türün yolu, o paketin gerektirmediği bir türe bakamaz (karar 0002). Kaynaktan geçen yollar bu yüzden `piping` paketindedir ve `extend_record_types` ile eklenir: satır `fields`, `party_access` ya da ikisini taşır; `party_access` içinde yalnız `via` olabilir ve yalnız eklenir. Birleştirilmiş tanımda eklenen her `via` öğesi kendi `module` değerini taşır. Sahiplik denetimi `link`, `party` ve `whole` içindeki tür ve alanları da izler.
- **Yalnız `core` ve `welding` kurulu projede de** tanım geçerli olmalıdır: `qualification`, kaynakçı testinden geçen kendi yolunu `welding` içinde taşır. Sunucu açılışta her paketi gerektirdikleriyle birlikte doğrular ve biri düşerse açılmaz.
- `via` alanı adıyla yazılmasaydı, A taşeronuna kesilmiş bir talebe konan B'nin kaynağı A'ya bütün satırıyla açılırdı: `via` role değil türe bağlıdır ve A da talebi görür.
- Yollar yalnız hangi satırlar sorusudur; rolün modül ve eylem yetkisi yine gerekir. Dar kapsamlı rol tarafsız verilmez; verilmiş olsa bile hiçbir kayıt görünmez. **Firması boş kayıt dar role hiçbir yoldan ortak sayılmaz.** `assigned` kapsamlı rol, firmasının sahibi olduğu (`party_field`) kaydı da görür: sorumlusu olduğu punch, firmasının yazdığı NDT raporu. `field` onun için **sayılmaz**: işi alan ikinci firma olmak atanmak değildir. Sayılsaydı, NDT ve muayene işini birlikte yapan firmanın muayene kişisi, firmasına NDT için verilmiş kaynakçı testini atama olmadan görürdü. `role_scope_undefined` da aynı ayrımı izler.
- **Varsayılan ret doğrulayıcıdadır:** dar kapsamlı bir rol, kendi kapsamına hiçbir yol açmayan bir türde yetki taşıyorsa tanım geçersizdir (`role_scope_undefined`); "bizim açtığımız" yol sayılmaz, atanabilir olmak (`assignable`, §7) yol sayılır.
- Tanımda `party_field` ya da `party_access.field` değişirse var olan satırların firma sütunu eskir ve kapsam yanlış satırı açar. Bugün bunu yapan yol yoktur; ilk yapan iş (tanım düzenleme, paket yükseltme) sütunları **aynı işlemde** yeniden doldurur ya da değişikliği reddeder.
- **Firması yazılmamış kayıt söylenir.** Dar bir role açılması gereken kayıt, firması boş kaldığı için sessizce kaybolabilir: kaynak listesindeki üç "talep aç" düğmesi NDT firmasını doldurmaz, talep hiç görülmezdi. `party_field` ya da `party_access.field` taşıyan **her** türde, tür adı geçmeden: (a) liste "Firması yazılmamış" süzgecini ve sayısını sunar; (b) kayıt açan işlem (form, düğme, yapıştırma, yükleme) bu alanlardan biri boş kaldıysa cevapta söyler ve ekran uyarır; (c) durum zinciri olan türde uyarı kayıt ilerletilirken yinelenir. Engellemez. Motor işi İş 5 ve 6'dadır.
- Bağlantı listesindeki her hedef kendi kapsamından ayrıca geçer; başka firmanın kaynağı bağın ek alanlarıyla birlikte düşer.
- Kimse bağ kurarak kendine kayıt açamaz: bağ kuran kişi hedefi önceden görmelidir (§10, "Tahmin edilen kimliğe bağ kurma"). Yoksa kimlik tahmin eden biri, `via` yolunu kendi kurduğu bağla açardı.

**WPS ve PQR'ın sahibi** (40. karar). İki tür de `welding` paketindedir (`wps`, `pqr`) ve bugün firma alanı taşımaz. İkisine zorunlu "Sahibi" (`owner`, taraf) alanı eklenir ve `party_field` olur:

- Ana yüklenicinin belgesini bütün taşeronlar okur. Taşeronun kendi belgesini yalnız o taşeron, ana yüklenici ve işveren (bütün kayıtları gören roller) okur; öteki taşeron için o belge yoktur (404). Muayene firması yalnız kendisine atanan kaynağın belgesini açar (§7).
- **Sahibi boş belge** kimseyle paylaşılmaz: "sahibi yazılmamış, demek ki ana firmanındır" denmez. Yanılırsa bir taşeronun belgesi hepsine açılırdı; bu yönde yanılınca yalnız biri "göremiyorum" der. Alan zorunlu olduğu için yeni belgede boş kalamaz. İki türün formu yoktur, yalnız tablosu vardır; bu yüzden "Sahibi" **tabloda sütundur**, yoksa yeni WPS açılamazdı. Alan **boş gelir** ve yazan kişi seçer (karar 0020 §3; dolu gelseydi değiştirilmesi unutulan belge bütün taşeronlara açılırdı); içe aktarmada sütun boşsa ve sahip toplu seçilmemişse satır hata verir.
- Kaynağın WPS hücresi, kaynakçının nitelikli olduğu WPS'ler ve WPS'in PQR listesi aynı kapsamdan geçer. Kaynak başka taşerona geçerse eski taşeronun WPS'i yeni taşerona görünmez, hücre "görmeye yetkiniz olmayan kayıt" der; ana yüklenici yeni WPS'i yazar.
- Sahibi yanlış yazılan belge düzeltilebilir; bunu yalnız geniş kapsamlı rol yapar ("Firma alanını yazma", 1).

**İzometri ve hattın taşeronu** (41. karar). Taşeron yalnız kendisine **verilen** izometriyi görür; kaynağı henüz girilmemiş olsa da.

- İzometriye iki alan eklenir: "İmalat taşeronu (atölye)" (`fabrication_company`) ve "Montaj taşeronu (saha)" (`erection_company`). İkisi de isteğe bağlıdır, aynı firma olabilir. İki taşeron da izometriyi ve çizim dosyasını bütün açar; çizim bölünemez. Kaynaklar ise ayrıdır: her taşeron yalnız `weld.company` değeri kendisi olan kaynağı görür.
- Vermek olağan bir alan düzenlemesidir: izometride `update` yetkisi olan yapar, tabloda toplu doldurulur (Ctrl+D, toplu yama), tek işlemdir, geçmişe yazılır, geri alınır. Alan değişince eski taşeron izometriyi bir sonraki istekte göremez. Üçüncü tarafa iş atamadan (§7) ayrıdır; orada firma alanı değil atama kaydı vardır.
- **Hatta ayrıca taşeron yazılmaz; hat izometriden türer.** Taşeron, izometrilerinden en az biri kendisine verilmiş hattı görür. Bir hat birden çok izometriden geçer ve her biri başka taşeronda olabilir: hatta tek alan yetmezdi, iki yerde tutulan bilgi de er geç ayrışırdı (kural 10). Sonucu: izometrisi henüz yüklenmemiş hat taşerona görünmez.
- Hattın toplamları (`weld_count`, `progress_percent`) taşeronda gizlenir, çünkü öteki taşeronların ilerlemesini gösterir. İzometrideki sayılar kalır.
- **İzometri verilmemişse** kaynak yine görünür: kaynağın firması kendisidir. İzometri hücresi "görmeye yetkiniz olmayan kayıt" der, ama kaynağın kendi numarası içindeki izometri numarasıyla birlikte okunur. Ekran bu tutarsızlığı ana yükleniciye söyler: "Bu kaynağın taşeronu izometride yazılı değil." İzometrinin taşeronu kaynaktan **kendiliğinden** yazılmaz; ekran öneri gösterir, kişi onaylar.
- **Taşeronun Excel yüklemesi.** Kaynak satırı izometri, spool ve kaynak numarasıyla eşlenir; taşeron, izometrisi kendisine verilmemiş spool'u göremez (verilenin spool'unu görür: 64. karar). Eşleme hedefin kapsamıyla yapılsaydı kendi kaynağının tarihini hiç yükleyemezdi. Kural: eşlemede kullanılan bağlantı, **kişinin gördüğü kayıtların kendi anahtarıyla** karşılaştırılır; bu numara zaten kaynağın numarasında okunur. Görünen kayıtlardan biriyle eşleşmeyen satır "bulunamadı" der. Bağı **değiştiren** sütunda hedefin görünmesi yine aranır (İş 8).
- Yeni kaynakta `company`, kaynağın yerine göre (atölye ya da saha) izometriden önerilir (İş 7, formda).

**NDT firması** (42. karar). Yalnız kendisine gönderilen talepleri görür. Talepteki kaynaktan `visible_fields` ile şunlar açılır: `size_inch`, `thickness_mm`, iki tarafın malzemesi (`sides.material_grade`), `piping_class`, `weld_type`, yer (`area`, `location`). Kaynak numarası ve taşeronun adı her zaman görünür. Kaynakçı, kaynak tarihi, WPS, bütün muayene sonuçları ve motorun durum ve adım alanları gizlidir. Role `weld_log` modülü eklenir; `spool` ve `line` için yetkisi olmadığından o listeler açılmaz. Kaynakçı testinde kendisine verilen testin kuponunu ve sorumlusu olduğu uygunsuzluğu da okur; ikisini de bilmeden işini yapamazdı.

**NDT raporu ve taşeron** (43. karar). Taşeron, kaynak listesinde kendi firmasının **en az bir** kaynağı bulunan raporu açar:

- Hesap: `ndt_report.welds` bağının hedefi olan kaynaklardan biri (bağ ve kaynak silinmemiş) taşeronun firmasına aitse rapor kapsamdadır. Ayrı bir liste ya da raporun üstünde bir firma sütunu tutulmaz.
- Görünen: raporun kendi alanları (numara, tarih, yöntem, NDT firması, teknisyen) ve **yalnız kendi kaynaklarının** satırları, sonuç ve hatayla. Öteki satırlar için "görmeye yetkiniz olmayan satırlar var" yazar.
- **Dosya da açılır** (61. karar, 23 Aralık 2026): karışık raporun dosyasında öteki taşeronların sonucu da okunur. 41. kararın ("öteki taşeronların işini görmez") bilerek seçilmiş tek istisnasıdır ve yalnız dosyadadır; kayıtlar kapalı kalır (karar 0020 §1). Bu belgedeki ilk tasarım dosyayı karışık raporda kapatıyordu (`whole`); motorun bu özelliği durur, hazır paket raporda kullanmaz.
- "Bütün kaynaklar" sayılırken canlı bağın hedefi silinmiş olsa da kaynak sayılır: dosyada yeri durur. Kaynaklardan biri sonradan başka firmaya geçerse rapor karışık olur ve dosya ikisine de kapanır.
- Kural satıra bağlıdır: aynı alan bir raporda görünür, ötekinde görünmez. Bu yüzden dosya alanıyla süzme ve sıralama dar rolde yoktur; geçmişteki dosya satırı ve dışa aktarma da aynı kuraldan geçer.
- Kural yalnız `via` ile açılan satırda çalışır: raporu yazan NDT firması ve bütün kayıtları gören roller dosyayı her zaman açar. Muayene firması, içinde kendisine atanmış kaynak bulunan raporun dosyasını açar (65. karar; karar 0020 §5).
- Kendi kaynağı hiç olmayan rapor yoktur (404). Yazma yolu açılmaz.

**Test paketi ve taşeron.** Test paketinin tek firması vardır, ama içinde başka taşeronların kaynağı olabilir. Paket dosyası kaynak listesini, izometrileri ve NDT rapor dosyalarını birleştirir; açık kalsaydı kapalı tutulan karışık rapor buradan inerdi. **66. karar** ikisini de açtı: paketin sahibi taşeron belge dosyalarını (`tp_document` içinde üretilen dosya ve imzalı tarama) ve paketteki bütün firmaların punch'larını görür. Öteki firmaların kaynak, izometri ve rapor **kayıtları** kapalı kalır (karar 0020 §6).

**Taşeron ve kendi kaynakçısı.** Kaynak adımını gönderirken program kaynakçının yeterliliğine bakıp taşeronu durdurabilir; hangi belgenin eksik olduğunu göremezse işini yapamaz. Taşeron kendi kaynakçılarının yeterliliğini okur.

**Firma alanını yazma.** Tek kural: dar kapsamlı izinle

1. `party_field` **hiçbir zaman güncellenemez** (NDT firması talebi, muayene firması açtığı uygunsuzluğu başkasına devredemez);
2. `party_access.field` yalnız `party_field` yoluyla görünen kayıtta değiştirilebilir;
3. yeni kayıtta `party_field`, `own` rolde kendi firması olarak kendiliğinden yazılır (başkası 403 `party_not_allowed`), `assigned` rolde seçilir; `field` ikisinde de seçilir. Yazılabilir firma alanının seçme kutusu projedeki firma adlarını gösterir; süzgeç listesi yalnız kendi firmasını. Yeni kayıtta firma yazılmamışsa (boş gönderilmişse de) ve kişinin `own` kapsamlı `create` izni varsa firma her zaman kişinin kendi firmasıdır; yanında geniş ya da `assigned` rolü olması ve alanın zorunlu olup olmaması bunu değiştirmez. İstek sonra kişinin bütün izinleriyle bu firmaya karşı denetlenir. Yalnız geniş ya da `assigned` izni olan kişide firma kendiliğinden yazılmaz. Böylece rol eklemek ne yeni kayıt açma yetkisini ne de açılan kaydın üstündeki yetkiyi azaltır.

**Dar rollerin gördükleri.** Cevaplardan önceki tablodur; geçerli olanı karar 0020, "Beklenen tablolar" içindedir (`isometric`, `spool`, `tp_document`, `ndt_report`, `punch_item` satırları değişti).

| Tür | Taşeron kalite (`own`) | NDT firması (`own`) | Üçüncü taraf (`assigned`) |
| --- | --- | --- | --- |
| `weld` | Kendisinin | Kendisine gönderilen taleptekiler, sayılı alanlar | Atanan |
| `isometric` | Kendisine verilen (imalat ya da montaj) | Yetkisi yok | Yetkisi yok |
| `line` | Verilen izometrilerin hatları; toplamlar gizli | Yetkisi yok | Yetkisi yok |
| `spool` | Kendisinin | Yetkisi yok | Yetkisi yok |
| `test_package` | Kendisinin | Yetkisi yok | Atanan |
| `tp_document` | Kendi paketinin; dosyalar yalnız paketin bütün kaynakları kendisininse | Yetkisi yok | Yetkisi yok |
| `wps`, `pqr` | Kendisinin ve ana yüklenicinin | Yetkisi yok | Atanan kaynağın, atanan testin |
| `welder` | Kendisinin | Yetkisi yok | Atanan kaynağın, atanan testin; yalnız kimlik ve yeterlilik bilgisi (`visible_fields`): öteki işlerinden gelen toplamlar gizli (kimlik belgesi alanı `welding` 1.2.0'da kalktı) |
| `qualification` | Kendi kaynakçısının | Yetkisi yok | Atanan kaynağın kaynakçısının, atanan testin |
| `wpqt_request` | Yetkisi yok | Yeni "NDT firması" alanıyla kendisine verilen | Atanan |
| `wpqt_result` | Yetkisi yok | Kendi girdiği (`party_field: "lab"`) | Atanan testin |
| `wpqt_coupon` | Yetkisi yok | Kendisine verilen testin | Atanan testin |
| `ndt_request` | Kendisinin | Kendisine gönderilen | Yetkisi yok (paketten çıkar) |
| `ndt_report` | İçinde kendi kaynağı olan; dosya yalnız hepsi kendisininse | Kendisinin | İçinde atanan kaynak olan; dosya yalnız hepsi atanmışsa |
| `ncr` | Sorumlusu olduğu | Sorumlusu olduğu (okur) | Sorumlusu olduğu, açtığı |
| `punch_item` | Sorumlusu olduğu | Yetkisi yok | Sorumlusu olduğu, açtığı |
| `staff` | Kendi firmasınınki (`party_field: "company"`) | Yetkisi yok | Yetkisi yok |

NDT firmasının `ndt_request` üzerindeki `update` yetkisi kalkar: yöntemi ve kaynak listesini değiştirebilirdi, durum adımları için `read` yeter (denendi, tanım geçerli kalıyor).

### 7. Üçüncü taraf: "atanan iş" ve atama

Yeni kapsam değeri **`assigned`**: kendi firmasının kaydı (yalnız `party_field`; `field` sayılmaz, §6), bizim açtıklarımız, **atama**, ve `scopes` içinde `assigned` yazan yollar. Değer 20. ve 38. kararların karşılığıdır. Kişi işlevleri ona hazırdır: `app_role_check`, kapsamı `"all"` olmayan her rolde taraf ister (3d testleri `assigned` değerini de sınar), yani üçüncü taraf rolü o günden sonra firmasız verilemez.

**38. karar.** İşi muayene firmasına projenin yetkili kalite ekibi atar; atanmayan iş hiç görünmez. İş kendiliğinden atanmış sayılmaz: ne bir muayene çağrısından, ne bir sütunun dolmasından. Yetkili bir kişi atamayı **açık bir işlem olarak** yapar.

| Soru | Cevap |
| --- | --- |
| Kim | O kayıt türünde **`assign`** yetkisi olan rol. Rolün yedinci eylemidir (`records` içinde, ötekiler gibi) ve rol ekranından açılıp kapanır; motor kodunda rol adı geçmez. Hazır paketlerde `qc_engineer` ve `project_manager` taşır. İkincisi, bu yetkiyi başka role verebilsin diyedir (§12: kişi kendisinde olmayan yetkiyi veremez). İnspektör taşımaz; istenirse rol ekranından açılır |
| Neyi | Türde `party_access.assignable` yazılıysa: atanabileceği taraf türlerinin listesi (hazır pakette `weld`, `test_package` ve `wpqt_request` için `["third_party"]`). Kişi kaydı görmeli ve onu atamadan değil başka bir yoldan görmelidir: kendisine atanmış kaydı başka firmaya atayamaz. Atama yetkisi yalnız kaydın sahibi firma, ikinci firma (`own` kapsamda) ya da kaydı açan firma olmaktan, veya `all` kapsamdan gelir; bağ (`via`), ortak kayıt (`shared`) ve atamanın kendisi vermez |
| Hangi firmaya | Projedeki taraflardan, türü bu listede olanlara. Bir kayıt aynı anda birden çok firmaya atanabilir. Seçilen firmanın projede `assigned` kapsamlı rolü olan etkin kişisi yoksa pencere uyarır: "Bu firmada muayene rolü olan kimse yok." NDT firmasını yanlışlıkla seçmek böyle fark edilir |
| Ne zaman | Satır atayanı ve zamanı taşır; bitirme de öyle |
| Geçmiş | Her atama ve bitirme olağan bir kayıt değişikliğidir: bir `operation` (`edit`, topluda `bulk_edit`) ve kayıt başına bir `record_change` satırı (`path` değeri `@assigned_party`, eski ve yeni firma). `@` ile başlayan ad tanımdaki alan kimlikleriyle çakışamaz. Kaydın geçmişinde "şu firmaya atandı" diye görünür |
| Toplu | Tablodan seçilen kayıtlar tek istekle, tek işlem olarak atanır; görünmeyen ya da yetki olmayan satır toplu yamadaki gibi satır satır söylenir (§9) |
| Geri alma | İşlem Ctrl+Z ile bütün olarak geri alınır; tersi de `assign` ister (§9). Tek kaydın ataması sonradan da bitirilebilir. Bitince kayıt o firmaya bir sonraki istekte görünmez; firmanın kendi açtığı uygunsuzluk ve punch kayıtları kalır |

**Nerede durur.** Yeni proje tablosu `record_assignment`: `record_id`, `party_id`, `created_at`, `created_by`, `deleted_at`, `deleted_by`. Satır silinmez, `record_link` gibi işaretlenir; canlı satırlarda `(record_id, party_id)` benzersizdir; `(project_id, party_id)` dizini canlı satırlar içindir. Kaydın `data` alanına ya da `second_party_id` sütununa yazılmaz: NDT talebinde ikinci firma zaten NDT firmasıdır, muayene firması üçüncüdür, ve atama kaydın bir özelliği değil, kimin yaptığı önemli bir karardır. Yeni proje tablosunun olağan yükü vardır: yalıtım kuralı, `seed.ts`, `INSTALL_TABLE_CLASSES` (`record`'a bağlı) ve `install-classes.ts`, `app_party_update` listesi, yedek biçimi (İş 9).

**4-3b'nin yazdığı** (göç `0024_record_assignment.sql`; motorda `assignments.ts`, `write.ts`):

- **Atama denetimi** `checkAssign(access, grant, target, tarafTürü)`: önce kaydı sorar (görünmüyorsa `not_found`; görünüyor ama sahibi, ikinci firması ya da açanı olmadığı için atanamıyorsa `forbidden`), sonra tarafı. Türü listede olmayan taraf ile projede olmayan taraf (başka projeninki dahil) **aynı** cevabı alır: `party_not_allowed`. Bitirme ve geri alma `checkEndAssignment` ile sorulur ve tarafa bakmaz: tanım değişip o tür listeden çıksa da verilmiş iş geri alınabilir. İkisi de `assign` için verilmiş `RecordGrant` ister; başka kişinin izni hata verir. `checkRecordAction` artık yalnız silmeyi sorar.
- `assignable` yazmayan türde `assign` hiçbir rolde yetki vermez; doğrulayıcının reddettiği böyle bir rol tanıma girmiş olsa da.
- **Kayıt kilitlendikten sonra okunur.** Atama başka bir tablodadır: kilidi bekleyen `select ... for update` deyimi kayıt satırını tazeler, atama satırını tazelemez ve bitmiş atamayı canlı görür (denendi; ayrı deyim doğru görüyor). Bu yüzden `recordParties` ve satır işaretleri, kilitleyen deyimden **sonra, ayrı bir deyimde** sorulur (§11, "Kayıt satırları", 2) ve atayan ya da bitiren yol da kaydın satırını kilitler. Yoksa işi az önce geri alınmış firmanın bekleyen yazması geçerdi.
- **Kime söylenir** (§9): `assignmentFilter` bir koşuldur, liste işlevi değildir. Hangi sütunların okunacağı, kişi adlarının dar role nasıl verileceği (§9, "Kişi adı") ve geçmişteki `@assigned_party` değerinin biçimi İş 5'tedir; koşul canlı satır için de geçmişteki değer için de çalışır.
- **Silinen kaydın ataması canlı kalır.** Kayıt çöpteyken atama onu firmaya açmaz; geri getirilince iş, atandığı firmaya yeniden açılır. Bilerek böyledir: silmek atamayı bitirmek değildir ve geri getirme kaydı silinmeden önceki haline döndürür. Firmadan alınacaksa atama ayrıca bitirilir.
- Biten atama satırı, `record_link` gibi, `deleted_at` boşaltılarak geri getirilebilir ya da yeni satır eklenir; veri tabanı ikisini de kabul eder, aynı anda ikinci bir canlı satırı kabul etmez (`23505`). Bitirmenin geri alınmasında yeni satır eklemek daha doğrudur: eski satır bitireni ve zamanı taşımayı sürdürür. Seçimi İş 5 yazar.

**Firma içi dağıtım yoktur.** Kapsam firma düzeyindedir: atanan işi firmanın bu projedeki bütün kişileri görür. İşi inspektörlere bölmek istenmedi.

**Atanan kaynakla birlikte açılanlar** (39. karar). Kaynağın Weld Log bilgisi, WPS'i, PQR'ları, kaynakçı belgesi ve NDT raporu; yalnız o işe ait olanlar. Her biri türün `via` yolunda `assigned: true` ile yazılır:

| Açılan | Yol | Yazan paket |
| --- | --- | --- |
| `wps` | `weld.wps` | `piping` |
| `pqr` | `wps.pqrs`, `weld.wps` | `piping` |
| `welder` | `weld.welders` | `piping` |
| `qualification` | `welder`, `weld.welders`: o kaynakçının bütün yeterlilikleri | `piping` |
| `ndt_report` | `welds`; dosyasıyla (65. karar) | `piping` |
| `isometric` | `weld.iso`; sayılı alanlar ve çizim (65. karar) | `piping` |
| Atanan kaynakçı testinde `wps`, `welder` | `wpqt_request.wps`, `wpqt_request.welder` | `welding` |
| ... `pqr` | `wps.pqrs`, `wpqt_request.wps` | `welding` |
| ... `qualification` | `wpqt_request` | `welding` |
| ... `wpqt_result`, `wpqt_coupon` | `request` | `welding` |

- İki adım **yalnız yazıldığı yerde** izlenir; PQR için gereklidir, çünkü kaynak PQR'a değil WPS'e bağlıdır. "Atanan kaydın her bağlısı açılır" diye genel bir kural yoktur.
- Taşeronun kendi WPS ve PQR'ı da bu yolla muayene firmasına açılır; atama bunu bilerek yapar (40. karar).
- Test paketi atanınca yalnız paket açılır; içindeki kaynaklar tablodan seçilip ayrıca atanır.
- Kaynağın izometrisi, çizimiyle birlikte açılır (65. karar): numara, revizyon, alan, sınıf, çap ve çizim. Kaynak sayıları ve inceleme durumu kapalıdır (karar 0020 §5).
- **Kaynakçı kaydındaki toplamlar** (kaynak adedi, ret oranı, inch-dia) bütün işlerinden gelir; "yalnız o işe ait olanlar" sözüne uymadığı için muayene firmasında gizlidir.
- **Tamir kaynağı atamayı devralmaz, ama ekran söyler.** Atanan kaynak reddedilince tamiri yeni bir kayıttır; kendiliğinden atamak 38. karara aykırı, susmak ise işin muayenesiz kapanması demektir. Genel kural, tür adı geçmeden: kayıt kendi türünden bir kayda bağlanıyorsa ve o kayıt atanmışsa ekran önerir: "Bu kaynağın aslı şu firmaya atanmış. Bunu da atayın." Test paketi atanınca içindeki kaynaklar için de aynı öneri çıkar (İş 5 ve 6).
- Atama bitince yanında açılanlar da kapanır, başka atanan bir işe bağlı olanlar kalır: hiçbiri saklanmaz, her istekte bağdan hesaplanır.
- Muayene çağrısı (Faz 2, `step_point`) ayrı bir şeydir ve atama yapmaz. Çağrılan firmaya iş atanmamışsa çağırma ekranı bunu söyler; yoksa firma göremediği bir işe çağrılırdı.
- Atama uç noktası İş 5'te yazılana kadar rol az görür; ekran bunu rolün yanında yazar.

### 8. SQL ve hız

**Yazım kuralları.** Her biri ölçümle seçildi; ölçümler altta.

1. **Yollar `or` ile değil, kimlik kümelerinin birleşimiyle yazılır.** `union all` denendi: kümeyi sıralamadığı için listede 50 ms kazandırıyor, ama hiç görünen işlemi olmayan kişinin işlem listesini 1,2 yerine çoğu kez 2,8 saniyeye çıkarıyordu; `union` kaldı.
2. **Küme koşulu `(r.id in (...)) is true` biçimindedir.** Düz `in` ile veri tabanı, `data ->> 'alan'` süzgeçlerinin kaç satır bırakacağını bilmediği için kümeyi her satırla tek tek karşılaştırabiliyor: iki alan süzgeciyle liste 4 ile 74 saniyeye çıktı. `is true` kümeyi bir kez hesaplatıp karma tabloyla aratır. Bedeli küçük kümede yaklaşık 100 ms'dir.
3. **Çok adımlı yolda her adım ayrı kümedir** ve bilinen uçtan (atama ya da firma) başlar: `= any (array(select distinct ...))`. Tek birleştirme 1,6 ile 7,5 saniye, adım adım küme 17 ile 444 ms sürdü. Ara kaydın silinmemiş ve doğru türde olduğu, bağlar tekilleştirildikten **sonra** kayıt başına bir kez sorulur (4-3b): 30.000 kaynağın 45.000 bağı 300 kaynakçıya gider.
4. **Firma hiçbir zaman `data` içinde aranmaz.** `record`'a iki sütun eklenir; `field` bu yüzden tektir:
   - `second_party_id`, `party_access.field` değerinin **türetilmiş kopyasıdır** (`party_id` gibi). `data` kaynaktır, sütun kapsamın okuduğu yerdir. İkisini **tek bir yazıcı işlev** yazar (`writePartyColumns`); açma, güncelleme, içe aktarma, geri alma, çöpten dönme ve yedekten yükleme `data` yazıldıktan sonra, aynı işlemde onu çağırır. İşlev değeri çağırandan almaz, yazılmış `data`'dan okur; değişmeyen satırı yazmaz. Ayrışmayı bulan sorgu testte ve yedekten yüklemede çalışır. Göç, güncelleme yetkisini bu sütun için açıkça verir (`grant update (second_party_id)`).
   - `created_party_id`, kaydı açanın o günkü firmasıdır. **Türetilmiş değil, kaynak veridir**: yeniden üretilemez, bir kez yazılır, güncelleme yetkisi yoktur, yedek biçimine girer (İş 9). Bugünkü üyelikten hesaplanmaz: ana yükleniciden muayene firmasına geçen biri, eski kayıtlarını yeni firmasına açardı. Otomatik kuralın açtığı kayıtta (Faz 2) boş kalır.
   - İki sütun da `party` tablosuna yabancı anahtar taşır. Aynı göç `app_party_update` işlevini de yeniden tanımlar: "taraf kullanımda mı" sorusu iki yeni sütuna da bakar (bugün beş sütuna bakar; `db/tests/people-parties.test.ts` listeyi katalogla karşılaştırır ve eksik kalırsa düşer). Yoksa yalnız ikinci firma olarak yazılmış bir tarafın türü değişebilirdi.
5. **Liste ve kapsam için tek yeni dizin `record_change (operation_id)`'dir** (4-3a göçü): işlem listesi onsuz çalışmıyor. `record` üzerine kapsam için dizin gerekmez. `data ->> 'alan'` ifade dizini çare değildir: satır güvenliği açıkken eşitlik ve aralıkta kullanılmadığı ölçüldü (`docs/04`, "Hız").
6. **Bağdan süzme ve sıralamada önce görünen hedeflerin kümesi hesaplanır**, kaynak ona karşı yine `(... in (...)) is true` biçimiyle aranır. Sıralamada değerler satırlarla **birleştirilmez**, bir kez hesaplanıp kimlikle aranır (`jsonb_object_agg`): veri tabanı değerleri az sanınca birleştirme her satırı her değerle karşılaştırıyordu (12 saniye, 4-3a). Çoklu bağda sıra soran yol (`welders[0]`) bütün sıraları tek seferde hesaplar; bağ başına sayınca 14 saniye sürüyordu. §9'daki "bağdan geçen değer" kuralı satır başına yazılırsa WPS'e göre sıralama 2,7 saniye sürüyor, önce küme hesaplanınca 0,5.
7. **İşlem listesi iki aşamalıdır.** Önce en yeni işlemlere tek tek bakılır: "değiştirdiği kayıtlardan biri kapsamda mı". Sayfa dolmazsa daha eskileri, görünen kayıtların kümesi önceden hesaplanarak sorulur. Yalnız birinci biçim, az kaydı olan firmada bütün geçmişi satır satır gezer (yeni katılan taşeronun ilk günü: 25 saniye); yalnız ikincisi, çok kaydı olanda gereksiz pahalıdır. 4-3a'nın ölçtüğü ve seçtiği:
   - Birinci aşama en çok **200** işleme (tasarımda 1.000'di) ve toplam 5.000 değişikliğe bakar. 1.000 işlem, hiç kaydı olmayanda tek başına 340 ms sürüyordu; pencerede 5.000 satırlık tek bir yükleme 300 ms ekliyordu.
   - İkinci aşama birincinin bittiği yerden sürer. Küme 10.000 kayda kadarsa kayıtların değişiklikleri çekilir, büyükse işlemler yeniden eskiye gezilir; hangisinin çalışacağını kümenin gerçek boyu, sorgunun içinde seçer. Tek biçim ya az ya çok kaydı olanda 1 ile 2 saniyeye çıkıyordu.
   - 5-1b'den beri sınır 20.000 kayıt ve 25.000 değişikliktir, işlem yalnız kişiye **görünen** değişikliğiyle sayılır ve `record_change` okuyan her alt sorgu `offset 0` ile biter (karar 0019 §8).
   - Sorgu `jit` kapalıyken çalışır (`set_config('jit', 'off', true)`, işlemle biter): derleme, sorgunun kendisinden uzun sürüyordu (390 yerine 140 ms).
   - Görünen kayıt sayısı, sayfadaki işlemler belli olduktan sonra aynı sorguda hesaplanır.
   - İkinci aşama bütün türleri birlikte sorar; birden çok yolun geçtiği küme (atanan kaynaklar, onların WPS'leri) `with` içinde bir kez hesaplanır (4-3b, `sharedSets`). Tek türün listesinde ortak küme yoktur, orada kullanılmaz.
8. **Satır işaretleri kümeden değil satırdan sorulur:** yalnız gösterilecek satırlar için, satırdan dışarıya doğru, dizinle. Alt sorgu bu yüzden `offset 0` ile biter: onsuz veri tabanı, süzgeçsiz listede çok satır beklediği için yolun açtığı bütün kümeyi bir kez daha hesaplıyordu (büyük NDT firmasında ilk 100 satır 379 yerine 168 ms). Plan testi bunu sınar. İki biçim (küme ve satır) aynı yolları iki kez yazar; rastgele küçük dünyalarda ikisi, elle yazılmış üçüncü bir hesapla karşılaştırılır (`libs/engine/tests/db/filter-random.db.test.ts`).

```sql
where r.project_id = $1 and r.type = $2 and r.deleted_at is null
  and (r.id in (
    select o.id from record o                              -- party_field ve field
     where o.project_id = $1 and o.type = $2 and o.deleted_at is null
       and (o.party_id = $3 or o.second_party_id = $3)     -- own
       -- assigned: and (o.party_id = $3 or o.created_party_id = $3)
    union
    select l.to_id from record s                           -- via, bir adım, karşı kaydın alanı
      join record_link l on l.from_id = s.id and l.project_id = $1
                        and l.field = $4 and l.deleted_at is null
     where s.project_id = $1 and s.type = $5 and s.deleted_at is null
       and s.second_party_id = $3                          -- via'nın adı yazılan alanı
    union
    select l.to_id from record_link l                      -- via, iki adım (PQR), atamadan başlar
     where l.project_id = $1 and l.field = $6 and l.deleted_at is null
       and l.from_id = any (array(
         select distinct k.to_id from record_link k
          where k.project_id = $1 and k.field = $7 and k.deleted_at is null
            and k.from_id = any (array(
              select a.record_id from record_assignment a
               where a.project_id = $1 and a.party_id = $3 and a.deleted_at is null))))
  )) is true
```

- Ara adımdaki kayıtların türü ve silinmemiş olması da sorulur (örnekte kısaltıldı).
- `shared` birleşime bir küme ekler: türü `owner_kinds` içinde olan tarafların kayıtları (`o.party_id in (select p.id from party p where p.project_id = $1 and p.kind = any ($n))`).
- `whole` satır kümesini değiştirmez: yalnız gösterilecek satırlar için "varılan kayıtların hepsi bu firmanın mı" sorusu sorulur.
- Düz bağlantıda (`ndt_report.welds`) uçlar yer değiştirir: firması bilinen kaynaktan (`to_id`) rapora (`from_id`) gidilir. `record_link_to_field` dizini buna uyar.
- Kapsam `all` ise koşul eklenmez; izin yoksa süzgeç kurulamaz. Birden çok izinde bütün yolların kümeleri tek birleşimdedir, iki rolde ortak olan yol bir kez yazılır; satırın hangi izinlere girdiği tek bir sütunla döner (§2): `[damga, satırın kimliği, cevaplar]`, `jsonb` olarak. Damga, süreç içinde her süzgeçte artan bir sayıdır ve parametre olarak gider; sorgu metni istekten isteğe değişmez. Silinmiş ya da başka türden satırda cevaplar boştur ve hiçbir izin onu kapsamış sayılmaz, bütün kayıtları gören izin de. Türünde `whole` olan izin yol yol sorulur: sütun, satırı açan her yolu ve şartının sağlanıp sağlanmadığını taşır. Tanımdan gelen her ad parametredir.
- `whole` için dışarıya giderken silinmiş kayıtlar da sayılır; bağ yanlış türden bir kayda gidiyorsa şart sağlanmamış sayılır.

**Kabul ölçütü (4-3a, 4-3b).** 100.000 kaynak, satır güvenliği açık, uygulama rolü, beş koşunun ortancası, veri tabanı süresi:

| Ne | Sınır |
| --- | --- |
| Tek izinli kişi, tablodaki her kapsam: ilk 100, **iki alan süzgeciyle** ilk 100, sayı, tekil | 750 ms |
| Bağdan geçen değerle (WPS numarası) süzme ve sayımı; aynı değere göre sıralama | 750 ms |
| İşlem listesinin ilk 50'si, her kapsamda; **hiç görünen işlemi olmayan firma** dahil | 750 ms |
| İki izinli kişi (bir firmanın iki dar rolü), iki alan süzgeciyle | 1.200 ms |

750 ms, karar 0009'daki 1 saniyelik liste hedefinden sunucu ve ağ payı düşülerek konmuştur. İki izinli kişi seyrektir ve bilinen sınırdır; işaretleri sonradan, kümeleri yeniden hesaplayarak bulmak daha yavaş çıktı (satırdan sormak öyle değil: 8. kural). Tutmazsa ilk adım `(project_id, type, party_id)` dizinidir, sonra süzülen alanlara ifade istatistiği (tek başına güvenilmez: alan listesi tanıma bağlıdır).

**Ölçülenler** (üçüncü ve dördüncü denetim; PostgreSQL 18.7, 16 göç, satır güvenliği açık, uygulama rolü; 100.000 kaynak, satır başına 108 alan, 5.000 izometri, 20.000 spool, 5.000 talep, 5.000 rapor, 769.600 bağ, 31.000 atama, 50.000 işlem, 1 milyon geçmiş satırı; tek kullanıcı, veri bellekte; ms).

Neden `is true` (üçüncü denetim; ilk 100, alan ve tarih aralığı süzgeci):

| Kapsam | Düz `in` | `(...) is true` |
| --- | --- | --- |
| Taşeron, 25.000 | 4.257 | 257 |
| NDT firması, 56.000 | 73.934 | 544 |
| NDT firması, 500 | 48 | 148 |
| Atama, 1.000 | 42 | 146 |
| Atama, 30.000 | 209 | 284 |

Seçilen biçim, `scopes` ve `whole` ile (dördüncü denetim; süzülmüş: iki alan koşulu):

| Kapsam | Görünen | İlk 100 | Süzülmüş | Sayı | Tekil |
| --- | --- | --- | --- | --- | --- |
| Kaynak, taşeron | 25.000 | 150 | 258 | 230 | 123 |
| Kaynak, NDT firması | 74.000 | 180 | 580 | 336 | 182 |
| Kaynak, NDT firması | 2.000 | 61 | 215 | 162 | 46 |
| Kaynak, atama | 1.000 | 54 | 178 | 179 | 49 |
| Kaynak, atama | 30.000 | 78 | 362 | 275 | 77 |
| Kaynak, kaydı olmayan taşeron | 0 | 200 | 145 | 126 | |
| NDT raporu, taşeron, `whole` | 3.125 | 199 | | 179 | 189 |
| NDT raporu, atama 30.000, `whole` | 4.750 | 332 | | 319 | 323 |
| Test paketi belgesi, `whole` iki adım | 750 | 276 | | 37 | 29 |
| PQR, atama 1.000 / 30.000 | 100 | 16 / 316 | | 15 / 326 | 15 / 320 |
| Yeterlilik, atama 30.000 | 400 | 341 | | 390 | 352 |
| Yeterlilik, taşeron | 300 | 4 | | 5 | 3 |
| Hat, taşeron | 175 | 22 | | 22 | 21 |
| İki izin (taşeron ve NDT) | 80.500 | | 1.004 | 653 | |
| İki izin (NDT ve muayene) | | | 1.020 | | |

Adım adım küme, tek birleştirmeye karşı (üçüncü denetim; atama 1.000 / 30.000): PQR 1.930 / 2.118 yerine 17 / 317, yeterlilik 6.752 / 7.486 yerine 26 / 444.

Bağdan geçen değer (dördüncü denetim; 25.000 kaynak):

| Sorgu | Satır başına | Önce görünen hedefler |
| --- | --- | --- |
| WPS numarasına göre süzme, ilk 100 | 297 | 163 |
| Aynısı, sayı | 2.154 | 268 |
| WPS'e göre sıralama, ilk 100 | 2.719 | 507 |

İşlem listesi, ilk 50 (dördüncü denetim; `operation_id` dizini var; üçüncü denetimin 472 ve 30 ms'si küme biçimiyle ölçülmüştü, bu tabloya yanlış biçimin adıyla girmişti):

| Kişi | Tek tek | Önce küme |
| --- | --- | --- |
| Taşeron, bütün türler | 202 | 1.060 |
| NDT firması, 74.000 kaynak | 148 | 650 |
| NDT firması, 2.000 kaynak | 632 | 613 |
| Atama, 30.000 | 21 | 635 |
| Atama, 1.000 | 64 | 163 |
| **Kaydı olmayan taşeron** | **25.489** | 433 |

**4-3a'nın ölçümü** (22 Aralık 2026; `node bench/access/run.ts`; PostgreSQL 18.7, 22 göç, satır güvenliği açık, uygulama rolü; gerçek paketlerin `access_example.json` ile yazılmış tanımı; 100.000 kaynak, satır başına 108 alan, 48.000 öteki kayıt, 900.000 bağ, 50.000 işlem, 1 milyon geçmiş satırı; tek bağlantı, veri bellekte, beş koşunun ortancası, istemciden ölçülen süre, ms). Ölçüm sürerken aynı makinede başka işler vardı (işlemci yükü yüzde 12 ile 46, sonunda 85). Yüzde 90 yükte alınan tablo da sınırların altındadır. Hiçbir sorgu sınırı aşmadı; `(project_id, type, party_id)` dizini gerekmedi.

| Kapsam | Görünen | İlk 100 | Süzülmüş | Süzülmüş sayı | Sayı | Tekil |
| --- | --- | --- | --- | --- | --- | --- |
| Kaynak, taşeron | 19.995 | 53 | 194 | 178 | 122 | 40 |
| Kaynak, büyük NDT firması | 76.820 | 258 | 373 | 353 | 205 | 108 |
| Kaynak, küçük NDT firması | 2.018 | 32 | 104 | 103 | 95 | 26 |
| Kaynak, muayene firması (açtıkları) | 1.000 | 28 | 95 | 94 | 93 | 26 |
| Kaynak, kaydı olmayan taşeron | 0 | 94 | 93 | 100 | 92 |  |
| NDT raporu, taşeron, `whole` | 2.383 | 237 |  |  | 116 | 121 |
| Test paketi belgesi, `whole` iki adım | 762 | 132 |  |  | 44 | 37 |
| İzometri, taşeron | 2.115 | 4 |  |  | 5 | 3 |
| Hat, taşeron | 349 | 167 |  |  | 14 | 21 |
| WPS, taşeron (`shared`) | 113 | 2 |  |  | 2 | 2 |
| Yeterlilik, taşeron | 296 | 3 |  |  | 2 | 3 |
| Kaynak, iki izin (NDT ve muayene) | 88.403 | 377 | 362 | 468 | 336 | 262 |
| Kaynak, iki izin (NDT ve taşeron) | 76.820 | 379 | 404 | 473 | 265 | 151 |

| Bağdan geçen değer | Süzme, ilk 100 | Süzme, sayı | Sıralama, ilk 100 |
| --- | --- | --- | --- |
| `wps`, taşeron | 119 | 199 | 571 |
| `wps`, bütün kayıtları gören | 74 | 150 | 328 |
| `welders[0]`, taşeron | 419 | 402 | 450 |
| `welders[0]`, bütün kayıtları gören | 170 | 276 | 389 |
| `iso.line`, taşeron | 369 | 455 | 523 |
| `iso.line`, bütün kayıtları gören | 93 | 217 | 308 |

| İşlem listesi, ilk 50 (iki aşama birlikte) | Bulunan | Süre |
| --- | --- | --- |
| Taşeron | 50 | 390 |
| Kaydı olmayan taşeron | 0 | 191 |
| 20 kaynağı olan taşeron | 10 | 204 |
| İşi eskide kalmış taşeron | 50 | 301 |
| 15.000 kaydı görüp hiçbir işlemi göremeyen | 0 | 731 |
| Büyük NDT firması | 50 | 375 |
| Küçük NDT firması | 50 | 264 |
| Muayene firması | 50 | 162 |
| İki izin (NDT ve muayene) | 50 | 515 |
| Bütün kayıtları gören | 50 | 235 |

Sınıra en yakın olan, 15.000 kaydı görüp hiçbir işlemini göremeyen kişidir: bütün geçmiş boşuna gezilir ve süre işlem sayısıyla uzar. Hazır rollerde böyle biri yoktur (öteki türlerdeki kayıtlarından işlem bulunur); denemede yalnız kaynağı okuyan uydurma bir rolle kuruldu.

**Denetimden sonraki ölçüm** (23 Aralık 2026; damga ve `offset 0` ile, aynı betik, art arda iki koşu). Makine tam boş değildi: sürekli çalışan bir oyun işlemcinin yaklaşık yüzde 27'sini, ötekiler yüzde 10'unu kullanıyordu. Bu yüzden bütün süreler yukarıdaki tablodan yüksektir.

| Sorgu | Sınır | 1. koşu | 2. koşu |
| --- | --- | --- | --- |
| Kaynak, büyük NDT firması: ilk 100 | 750 | 187 | 185 |
| Kaynak, büyük NDT firması: iki süzgeç, ilk 100 / sayı | 750 | 604 / 612 | 596 / 610 |
| Kaynak, iki izin (NDT ve muayene): iki süzgeç, ilk 100 / sayı | 1.200 | 571 / 584 | 718 / 655 |
| Kaynak, iki izin (NDT ve taşeron): iki süzgeç, ilk 100 / sayı | 1.200 | 609 / 583 | 791 / 1.040 |
| Bağdan `iso.line`, taşeron: süzme sayısı / sıralama | 750 | 582 / 674 | 604 / 581 |
| İşlem listesi, taşeron | 750 | 639 | 553 |
| İşlem listesi, büyük NDT firması | 750 | 519 | 548 |
| İşlem listesi, 15.000 kaydı görüp hiçbir işlemi göremeyen | 750 | **1.168** | **1.050** |

Sınırı yalnız son satır aştı. Süresi, 50.000 işlemin her biri için değişikliklerine bakmaktır (planda yaklaşık 870 ms). Kümenin sınırını 10.000'den 20.000'e çıkarmak bu kişiyi 232 ms'ye indiriyor, ama 20.000 kaydı çok değişmiş olağan kişiyi 251'den 1.136 ms'ye çıkarıyor: sınır yerinde kaldı. Tabloya gitmeden okunabilen `record_change (operation_id, record_id) include (project_id, account_id)` dizini denendi ve **önerilmiyor**: bu kişide 1.095 yerine 941 ms, ötekilerde yüzde 3'ten az kazandırıyor, sınırın altına indirmiyor ve 84 MB yer tutuyor (bugünkü 8 MB). İşlem listesinin rotasını yazan iş (İş 5) başka bir yol arar.

**4-3b'nin ölçümü** (23 Aralık 2026; aynı betik, 23 göç; 61.000 canlı ve 5.000 bitmiş atama: bir firmaya 1.000, bir firmaya 30.000, büyük NDT firmasına da 30.000; iki koşu). **Makine sakin değildi:** işlemci yükü birinci koşuda ortalama yüzde 66, ikincisinde yüzde 74 (oyun ve başka testler); süreler bu yüzden 4-3a'nın ilk tablosuyla karşılaştırılamaz.

| Kapsam | Görünen | İlk 100 | Süzülmüş | Süzülmüş sayı | Sayı | Tekil |
| --- | --- | --- | --- | --- | --- | --- |
| Kaynak, atama 1.000 | 1.000 | 60 / 57 | 183 / 198 | 171 / 195 | 158 / 179 | 34 / 61 |
| Kaynak, atama 30.000 | 30.000 | 95 / 90 | 323 / 350 | 304 / 340 | 208 / 277 | 55 / 93 |
| NDT raporu, atama 1.000 | 327 | 34 / 49 |  |  | 16 / 22 | 13 / 18 |
| NDT raporu, atama 30.000 | 3.432 | 185 / 271 |  |  | 168 / 238 | 160 / 173 |
| WPS, atama 1.000 | 200 | 104 / 133 |  |  | 12 / 14 | 12 / 18 |
| WPS, atama 30.000 | 200 | 290 / 274 |  |  | 159 / 172 | 159 / 232 |
| PQR, atama 1.000 | 100 | 100 / 137 |  |  | 14 / 16 | 17 / 23 |
| PQR, atama 30.000 | 100 | 267 / 375 |  |  | 162 / 180 | 167 / 163 |
| Kaynakçı, atama 1.000 | 290 | 139 / 142 |  |  | 14 / 12 | 17 / 14 |
| Kaynakçı, atama 30.000 | 300 | 248 / 233 |  |  | 152 / 221 | 163 / 213 |
| Yeterlilik, atama 1.000 | 1.160 | 118 / 127 |  |  | 15 / 18 | 16 / 15 |
| Yeterlilik, atama 30.000 | 1.200 | 229 / 319 |  |  | 154 / 177 | 158 / 164 |
| Kaynak, iki izin (NDT ve muayene) | 90.740 | 441 / 397 | 871 / 861 | 759 / 588 | 565 / 514 | 435 / 565 |

| Bağdan geçen değer, atama 30.000 | Süzme, ilk 100 | Süzme, sayı | Sıralama, ilk 100 |
| --- | --- | --- | --- |
| `wps` | 371 / 466 | 501 / 482 | 754 / 1.033 |
| `welders[0]` | 503 / 485 | 712 / 970 | 898 / 1.184 |

| İşlem listesi, ilk 50 | Sınır | Süre |
| --- | --- | --- |
| atama 1.000 | 750 | 405 / 373 |
| atama 30.000 | 750 | 722 / 666 |
| iki izin (NDT ve muayene) | 1.200 | 1.635 / 1.702 |
| taşeron | 750 | 714 / 673 |
| büyük NDT firması | 750 | 535 / 616 |
| 15.000 kaydı görüp hiçbir işlemi göremeyen | 750 | 1.136 / 1.304 |

- Atamanın her liste, sayı ve tekil okuması iki koşuda da sınırın altındadır. 1.000 kaydın atama denetimi (işaret ve firmalar) 87 / 54 ms, atamalarının okunması 29 / 18 ms.
- **Sınırı aşanlar:** 30.000 işi olan firmada bağdan sıralama ve (yalnız ikinci koşuda) `welders[0]` ile süzmenin sayısı; iki izinli kişinin işlem listesi; bilinen istisna (15.000 kayıt, işlem yok). İkinci koşuda atamayla ilgisi olmayan iki sorgu da aştı (büyük NDT firmasının iki süzgeçli sayısı 970, `iso.line` sıralaması 781), yani aşımın bir bölümü yüktür (aşağıda, "Denetimin koşusu").
- İşlem listesi atamayla önce 1.375 ms (tek izin) ve 2.647 ms (iki izin) sürdü: her tür, aynı 30.000 işi baştan hesaplıyordu. İki değişiklik 30.000'i sınırın altına indirdi: birden çok yolun geçtiği küme bir kez hesaplanır (`sharedSets`, `with ... as materialized`), ve ara kayıtların varlığı bağ başına değil kayıt başına sorulur (3. kural). İki izinli kişi 102.000 kayıt görür (kaynakların yüzde 91'i); süresi kümenin boyundandır.
- İşaret sütununa satırın kimliğini eklemenin hıza etkisi ölçülemeyecek kadar küçüktür: 21'er koşunun ortancası 100 ve 1.000 satırda, dört kapsamda en çok 1,4 ms fazla, çoğunda daha az; satır başına 39 bayt.

**Denetimin koşusu** (23 Aralık 2026; aynı betik ve veri, görece sakin an: işlemci yüzde 28 ile 53, veri tabanında başka iş yok). Yukarıdaki tablodan yalnız üç sorgu sınırı aşıyor; ilk ikisi yüzde 3 ve 6 ile.

| Sorgu | Sınır | Süre |
| --- | --- | --- |
| Atamanın bütün liste, sayı ve tekil sorguları | 750 | en çok 297 |
| Kaynak, büyük NDT firması: iki süzgeç, ilk 100 | 750 | 571 |
| Kaynak, iki izin (NDT ve muayene): iki süzgeç, ilk 100 | 1.200 | 681 |
| Bağdan `wps`, atama 30.000: sıralama | 750 | 608 |
| Bağdan `welders[0]`, atama 30.000: süzme, sayı | 750 | 594 |
| Bağdan `welders[0]`, atama 30.000: sıralama | 750 | **774** |
| İşlem listesi, atama 30.000 | 750 | 575 |
| İşlem listesi, iki izin (NDT ve muayene) | 1.200 | **1.272** |
| İşlem listesi, 15.000 kaydı görüp hiçbir işlemi göremeyen (bilinen) | 750 | **914** |

Üçü için kod değiştirilmedi: kalan süre 30.000 ile 102.000 kaydın kendisini gezmektir, kolay bir kazanç görülmedi. İzlemesi İş 5'in ölçütündedir (`docs/05`).

**Ölçülmedi:** eşzamanlı yük, soğuk önbellek, derin sayfa. İlk iki denetimin vazgeçilen biçimleri: `or exists (via)` 150 ile 224 ms, `data ->> 'alan' = firma` 300 ile 347 ms, üçü `or` ile birlikte 1.049 ms (yalnız sayım).

### 9. Nerede uygulanır

| Yer | Kural |
| --- | --- |
| Liste, toplam sayı, tekil okuma, seçenek listesi | Aynı süzgeç; sayı için ayrı sayaç ya da önbellek yok. Gizli alan seçilmez |
| Süzme, sıralama, arama | Değeri bağ olan toplam İş 5'e kadar `unknown_field` alır (Bilinen sınırlar). Alan, kişinin o türdeki her izninde görünmelidir, ya da bütün kayıtları gören tek bir izin onu göstermelidir (o izin değeri zaten her satırda gösterir); değilse `unknown_field`. Dışa aktarmada `export` izinlerine bakılır. Gruptan geçen yol hangi öğenin, çoklu bağdan geçen yol kaçıncı kaydın sorulduğunu taşır; kendi türüne giden bağ her kayıt için ayrı adımdır ve her adımda kapsam yeniden sorulur. Eski numara (`record_key_history`) kayıtla birleştirilip süzülür |
| **Bağdan geçen değer** | Bağlantı hücresi, noktalı yol (`iso.revision`, `test_package.test_date`), değeri bağ olan toplam (`spool.test_package`): hedef kişinin kapsamında değilse ya da okunan alan ona görünür değilse değer **boş** sayılır. Aynı kural **süzme, sıralama ve aramada** da geçerlidir. Yoksa taşeron, göremediği WPS'in numarasını sütunu "A-0", "A-01" diye süzerek harf harf bulurdu |
| Bağlı kayıtlar | Hedef kapsamdan geçer; bağ, iki uçtan da ancak **bağın alanı** görünüyorsa listelenir |
| Geçmiş (`record_change`) | Kaydı gören, görünen alanlarının **bütün** geçmişini görür; kaynak taşeron değiştirdiyse eski dönem de içindedir (46. karar). Gizli alanın satırı çıkmaz. Eski ve yeni değer izdüşümden geçer, görünmeyen firma adı gizlenir. Görünmeyen bağın satırı da **ek alan** satırı da (sonuç, hata tipi) bütünüyle düşer, işlem listesi de onları saymaz; yalnız adı gizlenseydi "bir satırın sonucu red oldu" ve bunun zamanı okunurdu (karar 0019 §8). Bağın `record_change` içinde nasıl yazıldığını İş 5 sabitler |
| Kişi adı | Adım alanlarındaki gönderen ve onaylayan adıyla görünür (14. karar); dar kişinin yalnız bağdan ya da ortaklıktan okuduğu kayıtta başka firmanın kişisi hariç (karar 0020 §7, 4). Dar role başka firmanın kişisi geçmişte, `created_by` ve `updated_by`'da ve `user` alanlarında "başka firmadan bir kişi" olur (34. karar: projedeki kişileri yalnız hesap sahibi ve proje yöneticisi görür). Bugün kişi adı döndüren tek proje işlevi düzey isteyen `app_project_members`'tır ve uygulama rolü `app_user` tablosunu okuyamaz: kayıt cevaplarındaki adlar ve kişi alanının seçme kutusu için İş 5 kendi dar işlevini getirir. O işlev e-posta döndürmez ve dar rolde yalnız kendi firmasının kişilerini verir |
| İşlem listesi (`operation`) | Kayıt işlemi: en az bir görünen kaydı değiştirenler; sayı görünen kayıtlardan. Silinmiş kaydın yalnız `@deleted` satırı, `delete` iznine sahip olana görünür; hangi değişikliğin sayıldığı karar 0019 §8'dedir (5-1b). `kind = 'membership'` (üye, davet, taraf): yalnız `access.people` doluysa, yani kişi listesiyle **aynı** kural (`docs/05`, İş 4, 4. madde). `definition_change` ve onun geri alınması: `definition` en az `view`. Tanınmayan türde satır gösterilmez. Süzgeç kişi düzeyini `Access.people` alanından okumaz, açık parametre olarak ister. `summary`, `source_ref` ve toplam `record_count` listeyle dönmez: görünmeyen kaydı anlatabilirler; `detail` yalnız üyelik işleminde döner |
| Sıra | Geçmiş ve işlem listesi `created_at` ile değil **`id`** ile sıralanır: kimlik satır yazılırken üretilir (`uuidv7()`), `created_at` ise işlemin başlama zamanıdır ve kilit bekleyen işlemde sırayı ters gösterebilir. Bunun doğru olması için **işlem satırı bütün kilitler alındıktan sonra yazılır**; önce yazılan işlem listede önce, kayıtta son görünürdü |
| Atama (kime, kim, ne zaman) | Kaydı başka yoldan gören ve `assign` ya da `all` kapsamlı `read` taşıyan görür; `assign` için ölçüt, iznin **bu kaydı** kapsamasıdır (4-3b): kaydı yalnız bağdan gören kişi onu atayamadığı gibi, kime atandığını da öğrenmez. Atanan firma yalnız kendi atamasını görür; işin başka bir muayene firmasına da atandığını görmez. Geçmişteki `@assigned_party` satırları da aynı kurala uyar |
| **İşlemi geri alma** (Ctrl+Z, yüklemeyi geri alma) | Aşağıda |
| Dışa aktarma | Aynı süzgeç, `export`, yalnız görünen sütunlar |
| İçe aktarma | Eşleşme görünen kayıtlarla, onların kendi anahtarı üstünden (§6, "Taşeronun Excel yüklemesi"); `restrict_to_party` geniş rolü daraltır, dar rolü genişletmez |
| Toplu yama | Her satır ayrı; görünmeyen satır `not_found` |
| Tanımın ekrana giden hali | İş 6 ham tanımı değil `viewDefinition(access, definition)` çıktısını gönderir: erişilmeyen modül ve türler, gizli alanlar, onlara dayanan sütun, süzgeç ve koşullar yoktur; kalıcı süzgeci gizli alana dayanan görünüm sunulmaz. Hangi görünümün sunulacağını menüyle aynı işlev söyler (`menuOf`, karar 0017 §6) |
| Yedek paketi (İş 9) | Bütün projeyi verir; yalnız hesap sahibi. `export` yetmez |
| Şablondan üretilen belge (Faz 2) | Belge, üreten kişinin gördükleriyle dolar: gizli alanın sütunu çıkmaz. Birden çok parçayı birleştiren dosyayı dar rol, bütün parçalar kapsamındaysa üretir. Saklanan dosyayı sonra açan kişi için kaydın kapsamı ve varsa `whole` geçerlidir; hazır pakette test paketinin sahibi bütün dosyaları açar (66. karar) |
| Bildirim ve zamanlanmış gönderi (Faz 2) | Her alıcı için kendi kapsamı ve gizli alanlarıyla hazırlanır; kapsamı olmayan alıcıya kayıt yazılmaz. O fazın kabulüne girer |
| 3D sahne (Faz 4) | Nesneler ve katman renkleri aynı süzgeçten geçer; dar rolde `site_3d` modülü rol ekranından açılsa bile. O fazın kabulüne girer |
| Uzun işler (İş 8) | İş çalışırken ve dosya indirilirken yetki yeniden sorulur; biçimi İş 8'in tasarımındadır |

**İşlemi geri alma** bir yazmadır; her satır **bugünkü** yetkiyle, §3 ve §6 kurallarıyla sorulur:

- Güncellemenin tersi `update`, silmenin tersi `delete`, atamanın ve bitirmenin tersi `assign` ister.
- Açmanın tersi `delete` ister; **ya da** kişi satırı bu işlemde kendisi açtıysa, bugünkü `create` yetkisi **bu kaydı kapsıyorsa** ve satır **dokunulmamışsa** ona da izin verilir. Kapsam, açarken sorulanla aynıdır ama kaydın bugünkü firmalarına sorulur: `own` rolde kayıt bugün kişinin firmasının, `assigned` rolde kaydı açan firma bugün kişinin firması olmalıdır. Kaydı bağ üzerinden okuyor olmak yetmez; yoksa rolü daralan ya da firma değiştiren kişi, değiştiremediği rakip kaydını çöpe atabilirdi. Açana verilen bu yol hiç olmasaydı yanlış sayfadan 50 kaynak yapıştıran inspektör Ctrl+Z yapamazdı: hazır rollerin dokuzunda açılabilen ama silinemeyen tür vardır.
- **Dokunulmamış**, satır `for update` ile kilitlendikten sonra şunların hepsi demektir:
  1. `record_change` içinde bu kayda ait, `operation.actor_id` değeri **başka** bir kişi olan satır yok (kişinin kendi sonraki düzeltmeleri engellemez);
  2. kaydı gösteren canlı `record_link` ve onu üst kayıt sayan (`parent_id`) canlı kayıt yok; aynı işlemde açılıp birlikte geri alınanlar sayılmaz;
  3. `step_instance` satırı ve ilk durum dışında (`from_state` dolu) `state_history` satırı yok;
  4. kayıt silinmemiş ve kişinin gördükleri arasında (açma yetkisinin kapsamı ayrıca, yukarıdaki gibi sorulur).
  Arka planda yenilenen `derived` geçmişe yazılmadığı için dokunma sayılmaz; `version` ya da `updated_at` bu yüzden ölçüt değildir. Kilit yeni yazmayı durdurur, ama yeni **bağı** yalnız bekletir: yabancı anahtar silinmiş satırı da geçerli sayar ve bağ, silme onaylanınca eklenirdi (denendi). Bu yüzden bağ kuran yol da hedefi kilitler (§11, "Kayıt satırları"). Bağlı kayıt silinemez kuralı ayrıca geçerlidir.
- Alan yetkisi yalnız **kişinin yazdığı** alanlar için sorulur. Motorun aynı işlemde yazdıkları (otomatik doldurma, Faz 2'de kural) onlarla birlikte geri döner; motorun açtığı satır da dokunulmamış olmalıdır. Cevapta kişinin görmediği alan ve kayıt sayılmaz.
- Üyelik işlemi (`membership`) genel "geri al" ile geri alınmaz; tersi yapılır (karar 0013 §11). Tanım değişikliği yalnız rol ekranından geri alınır (§13).
- Bunun için İş 5, `record_change` satırına kaydın **açıldığını** ve değeri **kişinin mi motorun mu** yazdığını işler. Geçmiş değişmediği için bu bilgi sonradan eklenemez.
- Koşulu sağlamayan tek satır varsa **bütün işlem** 403 ile reddedilir; ileti sayı ve kimlik vermez. Sonucu: 200 satırlık düzenlemenin bir satırı sonradan başka firmaya geçtiyse işlemi yalnız geniş yetkili biri geri alabilir. Arada değişmiş alanlar İş 5'teki gibi atlanır, listesi izdüşümden geçer.

### 10. Dolaylı sızıntı yolları

| Yol | Karar |
| --- | --- |
| Gizli alana göre süzme, sıralama, arama; gizli alana yazıp "değişmedi" cevabı alma | Değere bakılmadan bilinmeyen alan gibi reddedilir |
| Türetilmiş değer, `visible_when` | Bulaşma (§5) |
| Görünmeyen kayıtlardan toplanan değer | **Gizlenmez:** görünen kaydın kendi bilgisidir; kişi başına ayrı hesap yapılmaz (kural 10) |
| NDT raporunun dosyasında öteki taşeronların sonucu | **Bilerek açıktır** (61. karar): raporda en az bir kendi kaynağı olan taşeron dosyayı açar. Kayıtlar kapalı kalır. Dosya her indirmede o anki kapsamla yeniden sorulur; bir kez alınmış dosya adresi yetki yerine geçmez |
| Test paketi dosyasından öteki taşeronun sonucu, NDT raporu ve izometrisi | **Bilerek açıktır**, yalnız paketin sahibi taşerona (66. karar) |
| Bağdan okunan kayıtta adım gönderme (başka firmanın punch'ını kapatmaya göndermek) | Dar rol adımı yalnız yazma yoluyla kapsadığı kayıtta gönderir (§5; Faz 2) |
| Göremediği WPS'in numarasını süzgeç ya da sıralamayla bulma; başkasının paketinin test tarihini noktalı sütundan okuma | Bağdan geçen değer boş sayılır (§9) |
| Gizli kaynak tarihini adım tarihinden ya da kaydın değişme zamanından okuma | Motorun alanları da `visible_fields` kuralına uyar (§5) |
| Kaynakçı kaydından öteki işlerinin ret oranı | Toplamlar muayene firmasında gizlidir (§7) |
| İki işi birden yapan firma: NDT rolünden muayeneye ya da tersi | `via` kapsam sayar (§6) |
| Raporun karışık olduğunu anlama | Bilerek belli olur: "başka firmanın kaynağı olduğu için dosya kapalı". Hangi firma, kaç kaynak ve hangi numara olduğu yazılmaz |
| Öteki taşeronun WPS ya da PQR'ı | Numarası da görünmez: bağlantı hücresi, seçme kutusu, arama ve geçmiş kapsamdan geçer. Numara firmayla birlikte ayırt edildiği için "bu numara kullanılıyor" iletisi de öteki firmanınkini söylemez (62. karar) |
| İzometri çiziminden öteki taşeronun kaynağını okuma | Çizim iki taşerona da bütün açılır (§6): ne yapılacağını gösterir, kimin ne sonuç aldığını göstermez |
| Hattın ilerlemesinden öteki taşeronun durumunu okuma | Toplamlar taşeronda gizlidir (§6) |
| Rapor üzerinden başka kayda geçme | `via` kendiliğinden uzamaz: rapor açılınca öteki kaynaklar, onların talebi ya da WPS'i açılmaz. Taşerona kapalı bir talebe giden bağ yalnız "görmeye yetkiniz olmayan kayıt" olur |
| Raporda kendi kaynağı olmadığını anlama | Rapor yokmuş gibi 404; "bu rapor var ama sizin değil" denmez |
| Atama listesinden öteki muayene firmasını öğrenme | Atanan firma yalnız kendi satırını görür (§9) |
| Göstergeler ve günlük özetler (Faz 2) | Dar role önbellekten gösterilmez; Faz 2'nin kabulüne yazılır |
| Benzersizlik hatası, içe aktarmada eşleşme | İleti görünen ve görünmeyen kayıtta aynıdır ("bu numara kullanılıyor"); kayıt kimliği yalnız görünüyorsa eklenir |
| Tahmin edilen kimliğe bağ kurma | Hedef görünmüyorsa "bulunamadı" |
| Bağ yazılırken gizli ya da salt okunur ek alanı birlikte gönderme | Bağın değerindeki her ek alan `bağlantı.ek_alan` olarak ayrıca sorulur: gizliyse `unknown_field`, salt okunursa `field_read_only`. Denetim ek alanı yalnız `through` nesnesinde arar; bu yüzden bağ değerini okuyan yol (İş 5) bilinmeyen anahtarı ve nesne olmayan `through` değerini reddeder |
| Çoklu bağlantıyı kaydetme, "bağlı olduğu için silinemez" | Bağlar ekle ve çıkar olarak yazılır; görünmeyen bağ için yalnız `hasHidden: true`. **Bilinçli istisna:** yerleri numaralı bağda (`slots`) görünmeyenlerin yer numaraları söylenir (`hiddenSlots`, karar 0019 §1); yoksa dolu yer boş görünür ve üstüne yazılırdı. Kim olduğu yine söylenmez |
| Eşzamanlı düzenleme çakışması | Fark izdüşümden geçer; kayıt artık görünmüyorsa 404 |

Yazmada kapsam iki kez sorulur: önceki ve sonraki hal, ikisi de iznin kapsamında olmalıdır.

### 11. Uç nokta kapısı ve kaçanı yakalayan test

`projectRoute` tanımına **zorunlu** `access` eklenir:

```ts
type RouteAccess<I, P> =
  | { kind: 'project' }                              // projeye girebilen herkes; yalnız proje özeti
  | { kind: 'account_owner' }                        // kurulum, yedek
  | { kind: 'people'; level: 'manager' | 'owner' }   // app_project_people_level
  | { kind: 'definition'; level: 'view' | 'edit' }
  | { kind: 'roles' }
  | { kind: 'record'; action: RecordAction; type: (request: { input: I; params: P }) => string }
  | { kind: 'records' }                              // tür isteğin içinden bilinmiyor: geri alma, genel arama
  | { kind: 'view'; view: (request: { params: P }) => string } // menüdeki bir tablo; yalnız okur (karar 0021 §4)
```

Yetki kapsamın içinde, işleyiciden önce sorulur; ret işleyiciyi çağırmaz ve işlemi geri alır. Kapı bulduğunu işleyiciye verir: `people` düzeyi (`level`), `definition`, `roles`, `project` yetkiyi (`access`; tanımsız projede `project` için boş), `record` izni (`grant`) ve `access`'i. `people` ve `account_owner` tanımı okumaz. `record` ve `records` türündeki işleyici **`ScopedDb` almaz**, yalnız `RecordGrant` isteyen kayıt işlevlerini alır. `records` türünde izni işleyici, `access` nesnesinden her tür için ayrı ister; istemeden kayıt işlevi çağıramaz. Atama uç noktaları (İş 5) `record` türündedir, eylemi `assign`'dır.

- **Yol ve sorgu parametreleri.** Bugün `projectRoute` girdiyi yalnız JSON gövdeden üretir; `GET` kayıt rotası hangi türü istediğini söyleyemezdi. 4-4a, rota tanımına ayrı bir parametre doğrulaması ekler (`params`; `:projectId` dışındaki yol parçaları ve sorgu), gövdeyle aynı kurallarla: doğrulanmadan kapsam açılmaz, biçimi bozuk değer 400.
  Gövdeden önce doğrulanır; adresinde `:ad` olup `params` yazmayan rota açılışta reddedilir, işleyiciye parametre tipi vaat edip `params` yazmayan rota derlenmez. `params` yazmayan rotada sorgu değerleri bugünkü gibi yok sayılır.
- **Oturum özeti.** `beforeScope` özeti işleyiciye taşıyabilir. `record` ve `records` türünde `beforeScope` özeti **almaz** (tip düzeyinde), yoksa "işleyici kişi işlevlerini çağıramaz" sözü tutmazdı.
- **Yazan rota türleri.** `project` ve `definition` türünde yazan rota yoktur; kapı böyle bir rotayı kayıt anında (sunucu açılışında) reddeder. Gerekirse önce kilit tablosuna satır yazılır. Kayıt rotasında eylem ile kip de uyuşmalıdır: `read` yalnız okur, `create`, `update`, `delete`, `import`, `assign` yalnız yazar; `export` ikisi de olabilir (uzun iş, İş 8).
- **Tanımsız ya da arşivli proje.** Kayıt rotasında tanım boşsa 409 `setup_pending`; yazan kayıt rotasında proje arşivliyse 409 `project_archived`. İkisi kilit altında okunan değerle, kapıda sorulur; okuma arşivli projede açıktır. Projenin durumu yetkiden **önce** sorulur: cevap kişiye ve istenen türe göre değişmez, yani hiçbir şey sızdırmaz; ikisi birdense `project_archived` döner. `definition` ve `roles` rotası da tanımsız projede herkese 409 `setup_pending` verir, çünkü yetkinin okunacağı rol yoktur. Arşivli projede rol değişikliğini kapı değil, kilit altında işlevi reddeder (§14).

**Var olan on bir rotanın bildirimi** (4-4a'da taşınır, cevapları değişmez):

| Rota (`/api/projects/:projectId` altında) | `access` |
| --- | --- |
| `GET` (proje sayfası) | `project` |
| `POST /install`, `/install/revert` | `account_owner` |
| `GET /people`; `POST /parties`, `/parties/update`, `/invitations`, `/invitations/revoke`, `/members/update`, `/members/deactivate` | `people`, `manager` |
| `POST /members/join` | `people`, `owner` |

Kapının reddi, işlevin bugünkü reddiyle aynı cevaptır (403 `forbidden`; `apps/api/src/people/outcomes.ts`). `GET /people` işleyicisinin kendi düzey sorusu kapıya taşınır. Proje dışındaki rotalar (firma hesabının kişileri, davet önizleme ve kabul, proje listesi, firma hesabı ve proje açma, paket listesi, giriş) kapsamsızdır ve gerekçeli açık listeye yazılır; yetkilerini kendi işlevleri sorar.

**Test üç kattır:**

1. **Derleme ve kayıt anı:** `access` yazılmamış rota derlenmez; tip zorlanırsa `projectRoute` açılışta hata atar (`apps/api/src/projects/access/declare.test.ts`).
2. **Rota tablosu ve davranış:** test `app.routes` listesini gezer. Ara katmanların tam listesi de beklenir: fazladan biri, rotalardan önce cevap verebilirdi. `/api` altındaki her rota ya `projectRoute` ile kaydedilmiştir ya gerekçeli açık listededir. Her bildirim elle yazılmış beklenen tabloyla karşılaştırılır (`project` ve `records` ayrıca gerekçe ister) ve rolsüz üye, dar kapsamlı üye, yönetici, rolsüz hesap sahibiyle çağrılır; ret gerekende işleyici çağrılmamalıdır. Bildirimsiz bir rota ekleyip testin düştüğü de sınanır (`route-table.test.ts`; her tür için kapı `gate.test.ts`, gerçek veri tabanında `gate.db.test.ts`). Bugün `records` türünde rota yoktur; geldiğinde gerekçesi tabloya yazılır.
3. **Kanarya** (`libs/engine/tests/db/canary.db.test.ts`): başka firmanın kayıtlarına ve gizli alanlara işaret metinleri yazılır; dar kapsamlı kişiye dönen her başarı ve hata cevabında aranır. Veri kümesinde A'ya kesilmiş talepte B'nin kaynağı bulunur. İş 4'te süzgeçle, İş 5'ten sonra tablodaki bütün kayıt rotalarıyla çalışır.

**Önbellek.** `compileAccess` sonucu tanım **sürümü** kimliğiyle bellekte tutulur (en çok 50; tek sabit, `COMPILED_LIMIT`). Saklanan sürüm değişmediği için eskimez. Önbelleğe kapsam açıldıktan sonra, yalnız geçerli sürüm için bakılır: bir işlemin yeni yazdığı sürüm geri alınabilir, rol değişikliği (4-6) onu bu önbellekten geçirmez. Üç hazır paketin tanımı yaklaşık 10 ms'de derlenir ve bellekte yaklaşık 1 MB tutar (22 Aralık 2026), yani dolu önbellek yaklaşık 50 MB'tır. İlk tasarımdaki 200 kayıt yaklaşık 190 MB tutardı; düşen sürümü yeniden okuyup derlemek yaklaşık 14 ms olduğu için küçük sınır seçildi. Sınır sayıyladır: tanımlar büyürse bellek de büyür. Menünün tanım parçası da bu sonucun içindedir. Derlemede bulunan sorunlar (herkesten gizli kalan sekme dahil) her derlemede bir kez `error`, kişinin yetki vermeyen rolleri sürüm, kişi ve rol başına bir kez `warn` günlüğüne yazılır (son 1.000 uyarı hatırlanır; sunucu yeniden açılınca yeniden yazılır); yalnız kimlik biçimindeki metin yazılır, başka her metin yerine `(not an id)` geçer.

**Yetki istek sürerken değişirse.** Yetki oturumda saklanmaz, her istekte yeniden hesaplanır; değişiklik bir sonraki istekte geçerlidir, oturum kapanmaz. Süren okuma başladığı yetkiyle biter. Kayıt yazan rotada kapsam önce projenin sırasını alır (karar 0018), proje satırını `for share` ile kilitler (karar 0011 §4), **sonra** `app_project_access`'i ve geçerli sürümü yeniden okur; yetki ikinci okumadan hesaplanır. Bunu işleyici değil `runInProjectScope` yapar (`ScopeRequest`'e yeni alan), çünkü `ProjectScope` yalnız orada üretilir. Üye değiştirme, projeden ve firma hesabından çıkarma, davet kabulü ve tanım değişikliği aynı satırı `for no key update` ile kilitlediği için ya yazma önce biter ya reddedilir.

- `for share` için uygulama rolünün `project` üzerinde en az bir sütunda güncelleme yetkisi gerekir. §14 `current_definition_id` yetkisini geri alır; kalan sütunlar (ad, kod, saat dilimi, durum, çöp süresi) yeter ve bir test bunu sınar.
- **Roller ve sürüm birlikte okunur.** Yazan rotada ikisi de kilit altındadır (4-4b). Okuyan rotada ayrı iki sorgu olsaydı, arada kişi rolden çıkarılıp rol genişletilince kişi eski rolüyle yeni geniş yetkiyi bir istek boyunca alırdı. 4-4a, `app_project_access` işlevine `current_definition_id` sütununu ekledi (işlev düşürülüp yetkisiyle yeniden kuruldu) ve okuma da tek satırdan beslenir (`ProjectScope.definitionVersionId`).

**Kilit sırası.** Her yazan rotada kapıya aynı kilidi koymak 3d'nin sırasıyla çelişirdi: kişi, kurulum ve rol işlevleri önce hesabı `for share`, sonra projeyi `for no key update` ile kilitler (`app_people_lock`, `app_project_install_owner`). Kapı bu rotalarda da önce projeyi `for share` ile kilitleseydi iki ayrı kilitlenme (deadlock) doğardı: sıra ters olurdu (önce proje, sonra hesap), ve aynı anda gelen iki istek `for share` kilidini yükseltmek için birbirini beklerdi. Bu yüzden **kilidi rota türü belirler**:

| Yol | Hesap satırı | Projenin sırası (danışma kilidi) | Proje satırı | Kim kilitler |
| --- | --- | --- | --- | --- |
| `record`, `records`, yazan rota (atama dahil) | Hiç | Paylaşımlı, denemeyle | `for share` | `runInProjectScope` |
| `people` | `for share` | Tekil | `for no key update` | İşlevin kendisi (`app_people_lock`) |
| `roles` | `for share` | Tekil | `for no key update` | `app_definition_lock`, içinde `app_people_lock` (§14) |
| `account_owner` (kurulum, geri alma) | `for share` | Tekil | `for no key update` | `app_project_install_owner` |
| Davet kabulü (proje rotası değil) | `for share` | Tekil | `for no key update`, sonra davet satırı | `app_invitation_accept` |
| Firma hesabından çıkarma (proje rotası değil) | `for no key update` | Etkilenen projeler, anahtar sırasıyla, tekil | Etkilenen projeler, kimlik sırasıyla, `for no key update` | `app_account_person_remove` |
| Sahip ekleme, kaldırma (proje rotası değil) | `for no key update` | Hiç | Hiç | `app_account_owner_lock` |
| Proje açma (proje rotası değil) | `for no key update` | Hiç | Hiç (satır yeni) | `app_project_create` |

Danışma kilidi sütununu 4-4c ekledi (karar 0018): bekleyen bir değişikliğin önüne yeni yazma geçemez. `people`, `roles` ve `account_owner` türünde yazan rota, kapsam açılmadan değişikliklere ayrılmış bağlantı payından yer ister; bunu da rota türü belirler (`locksForItself`), rota yazarı bir şey yapmaz.

1. Hesap her zaman projeden önce; kayıt yazan yol hesaba hiç dokunmaz.
2. Bir işlem içinde kilit **yükseltilmez**: `for share` ile başlayan kayıt rotası, proje satırını daha güçlü kilitleyen bir işlevi (taraf ekleme, üye değiştirme, tanım değiştirme) çağıramaz. `record` ve `records` işleyicisi `ScopedDb` ve oturum özeti almadığı için bunu yapamaz da. Örnek: Excel yüklemesi (İş 8), listede olmayan bir firmayı yükleme işleminin içinde açmaz; firma önceden, ayrı istekle eklenir.
3. `app_people_lock` ve `app_definition_lock`, `app_account_owner_lock` ile aynı işlemde çağrılmaz (hesap kilidi yükselirdi; karar 0013 §10).
4. Aynı güçte ikinci kilit beklemez: `app_definition_activate`, kilitleri `app_definition_lock` ile alınmış işlemde yeni bir şey beklemeden yeniden sorar.

Bu tablo denendi: on iki yol, 12 bağlantı, yaklaşık 5.900 işlem, kilitlenme yok; kapı kişi ve rol yollarında da `for share` alınca 26 işlemin 24'ü kilitlendi (üçüncü denetim).

**Kayıt satırları.** Kayıt yazanlar projeyi `for share` ile tuttuğu için birbirini beklemez; çakışma kayıt satırlarındadır. İki toplu yama, ya da bir toplu yama ile bir Ctrl+Z, aynı iki kaydı ters sırayla yazınca kilitlendi (denendi). Kural, birden çok kayda dokunan **her** yol için (toplu yama, yükleme, geri alma, toplu atama, toplu onay, arka plan hesabı):

1. Önce dokunulacak bütün kayıt satırları **tek bir kimlik sırasında** kilitlenir: yazılacak satır `for no key update`, geri almada `for update`, bağın hedefi (ve `parent_id`) `for share`. Bir kayıt iki kümede de varsa güçlü kilit alınır. Güçler farklı olsa da sıra birdir; iki ayrı sorgu (önce yazılacaklar, sonra hedefler) sırayı yeniden bozardı. İş 5 bunu küçük bir veri tabanı yardımcısıyla yapar.
2. **Kilitten sonra yeniden okunur:** kaydın sürümü, hedefin `deleted_at` değeri ve kapsamı. Silinmiş ya da artık görünmeyen hedefe bağ kurulmaz. Bu okuma kilitlenecek kümeyi **büyütürse** (yeni bir hedef, yeni eşleşen bir satır) sonradan kilit eklenmez: sıra bozulurdu. İşlem geri alınır ve büyük kümeyle baştan başlar; en çok üç deneme, sonra 503.
   - **Yeni kayıtların** kilitlenecek satırı yoktur. İki yükleme aynı yeni numaraları ters sırayla ekleyince benzersiz dizinde kilitlendi (denendi). Yeni kayıtlar ve değişen anahtarlar **tür ve anahtar sırasıyla** yazılır.
3. Adım, muayene noktası, bağ, atama ve geçmiş satırları bundan sonra yazılır; `operation` satırı da.
4. Veri tabanındaki tetikleyicinin aldığı kayıt kilidi (§16) yalnız güvencedir. Tek başına yetmez: güncellenen adım satırı tetikleyiciden önce kilitlenir, yani sıra "adım, sonra kayıt" olur ve kurala uymayan bir yolla kilitlenir (denendi).

### 12. Rolleri kim değiştirir

Rol yönetimi **aynı rolde** `definition: "edit"`, `manage_users: true` ve `party_scope: "all"` ister (`adminRoleKeys` ölçütü). `manage_users`'ın "PROPOSED" işareti kalkar.

**Bu ölçüt kişi düzeyiyle aynı değildir.** `app_people_level` içindeki `manager`, `definition` yetkisine bakmaz: yalnız kişi yöneten bir rol `manager` düzeyi verir ama rolleri değiştiremez. Yönetici rolü taşıyan herkes ise `manager` düzeyindedir; bu yüzden rol kaldırırken üyeleri taşıma yetkisi ayrıca sorulmaz. Aşağıdaki "proje yöneticisi", yönetici rolü taşıyan ama hesap sahibi olmayan kişidir. (Hazır paketlerde iki ölçütü de yalnız `project_manager` sağlar; ayrım, roller düzenlenmeye başlayınca ortaya çıkar.)

| | Hesap sahibi | Proje yöneticisi |
| --- | --- | --- |
| Rol açma, kopyalama, adlandırma, yetki değiştirme, kaldırma | Evet | Aşağıdaki sınırlarla |
| Yönetim yetkili role (`definition: "edit"`, `manage_users`, `ai_spend`) dokunma ya da bir rolü böyle yapma | Evet | Hayır |
| Kendi taşıdığı role dokunma | Evet | Hayır |
| Kendisinde olmayan yetkiyi verme | Evet | Hayır |

Denetim yamanın yoluna değil **sonucuna** bakar: `accessDiff(önceki, sonraki)` her rolün kazandığı ve yitirdiği yetkileri çıkarır; kazanılan, yöneticinin kendi etkili yetkisinin içinde olmalıdır. Kapsamı `own`'dan `all`'a çevirmek tek sözcüktür, ama bütün firmaları açar. Fark kilitsiz hesaplanır; **karşılaştırma, kişinin kilit altında yeniden okunan rolleriyle yinelenir.** Yönetim yetkili rol ölçütü `app_role_is_restricted` ile aynıdır (`definition` değeri `none` ya da `view` değil, ya da `ai_spend` `false` değil, ya da `manage_users` yazılmış ve `false` değil). `assign` yönetim yetkisi sayılmaz, ama her yetki gibi yalnız onu taşıyan yönetici verebilir; taşımıyorsa hesap sahibi verir. Verilebilir yetki, yöneticinin kapsamı `all` olan rollerinden sayılır; dar kapsamlı rolü başkasına verebileceği bir şey katmaz. Kapsam genişlediğinde (`own` ile `assigned` arası dahil) rolün bütün yetkileri ve listelerdeki yerleri yöneticide de bulunmalıdır. Sonradan eklenecek alana kendiliğinden erişmek de bir yetkidir: eylem başına, türün kendisi ve her kap (grup, tablo, bağın ek alanları) için ayrı ayrı, listelerin metninden sayılır. Grubu bütünüyle gizlemek ile bugünkü bütün parçalarını tek tek gizlemek bu yüzden aynı değildir.

**Yönetim yetkisini artıran yamayı yalnız hesap sahibi uygular** (`docs/05`, İş 4, 1. madde). Kural iki ayrı yerde durur:

- Sunucuda: `accessDiff` sonucunda yönetim yetkili olan, ya da bunu yitiren, her rol için sahip olmayana 403 `role_escalation`.
- Veri tabanında: `app_definition_activate`, çağıran sahip değilse iki sürümün rollerini karşılaştırır; iki sürümden **birinde** yönetim yetkili olan her rol ötekinde birebir aynı olmalıdır. Yeni eklenen ve sonradan yönetim yetkili olan rol da bu kümededir. Sunucudaki denetim yanlış yazılsa bile yönetici, **yönetim yetkisini** bir role ekleyerek veremez. SQL bundan fazlasını tutmaz: kendi rolünü bir onay ya da düzenleme listesine eklemek, kapsamı genişletmek yalnız sunucudaki `accessDiff` ile durur. Bu yüzden onun testleri, rolün geçebildiği bütün listeleri (`editable_by`, `submit_roles`, `approve_roles`, `revoke_roles`, `approval_roles`, `points` ve ötekiler) elle değil **şemadan** sayar; şemaya yeni bir rol listesi girince test düşer.

### 13. Rol değişikliği bir tanım yamasıdır

İstek yama değil **niyet** taşır: `create`, `copy`, `rename`, `grants`, `remove`. Yamayı sunucu karar 0006 biçiminde kurar ve yalnız `/roles` ile rolün geçtiği listelere yazar. Ekran değişiklikleri biriktirir, tek "Kaydet" tek yamadır. `grants` rolün bütün yetkilerini, `editable_fields` rolün bulunacağı bütün `editable_by` listelerini taşır; `editable_fields` yazılmazsa listeler değişmez. Yeni rolün kimliği niyette yer almaz. `editable_by` listesi olmayan alan için liste açılmaz: o alanı herkes yazarken yalnız bu rol yazar olurdu. Hiçbir şey değiştirmeyen istek sürüm yazmaz (yama boş döner): anahtar, modül, eylem ve alan sırası, boş liste ve `false` yazılmış `manage_users` değişiklik sayılmaz; boş `visible_fields` listesi sayılır, çünkü "hiçbir alan görünmez" demektir. Rol, anlamı değişmeyen yerde eski yazımını korur. `rename` içinde yazılmayan açıklama kalır, bütün dillerde boş yazılan açıklama silinir.

**Akış:**

1. `{ id, baseVersionId, change, confirmed }`. `confirmed` boştur ya da etki cevabındaki `seen` değerini taşır: rolü taşıyan üyeliklerin (kimlik ve **etkin mi**) ve davetlerin kimliklerinden sunucunun hesapladığı özet. Etkinlik de girer: pencere açıkken pasif üye etkinleşirse kimlik aynı kalır, ama "temizlenecek" denen kişi taşınırdı. Yalnız sayı yetmez: biri çıkıp başkası girince sayı aynı kalır ve görülmeyen kişi taşınırdı. `id` yamanın kimliğidir; bu projede, aynı kişinin aynı **niyetiyle** tekrarı 200, değilse 409 `conflict`. Niyet `impact` içinde saklanır ve onunla karşılaştırılır, çünkü yeni rolün kimliğini sunucu rastgele ürettiği için yamalar aynı çıkmaz. Bu soru öteki bütün denetimlerden, `definition_changed`'den de önce gelir: kaybolan cevabın tekrarı doğru cevabı alır. Kilit altında, yine en önde, **yinelenir**: çift tıklamada iki istek de yamayı ilk soruda bulamaz ve ikincisi 200 yerine `definition_changed` alırdı (4-6). Geri almada niyet yerine geri alınan yamanın kimliği karşılaştırılır. Kopyada özete, bu kişinin veremediği için düşen yetkiler de girer: pencere açıkken kişinin bir rolü alınırsa kopya gösterilenden dar olurdu ve bunu kimse görmezdi. Özete **isteğin kendisi** de girer: niyet (anahtar sırası sayılmadan), temel sürüm ve geri almada geri alınan yamanın kimliği. Yoksa kimsede olmayan bir rolde özet hep aynı çıkar, zararsız bir ad değişikliğinin onayıyla yönetim yetkili rol açılır ya da üyeler gösterilenden başka bir role taşınırdı; şimdi hedefi değişen onay 409 `state_changed` alır.
2. Kilitsiz: temel sürüm okunur, yama kurulur, `applyPatch` ve `accessDiff` çalışır.
3. Hiçbir şey değişmiyorsa cevap burada biter (`unchanged`), onay istenmez. `confirmed` boşsa hiçbir şey yazılmaz, etki döner: rol ne kazanıyor, ne yitiriyor, kaç üye ve kaç kapanmamış davet onu taşıyor, kaldırmada kaç davet geri çekilecek, `ownerOnlyUndo`: bu değişikliği yapan kişi sonradan geri alamayacak, yalnız hesap sahibi alabilecek mi (yönetici, adım görevi olan bir rolü kaldırabilir ama görevi geri veremez). Ekran bunu gösterip aynı isteği `seen` değeriyle yollar; ayrı bir önizleme uç noktası yoktur.
4. Kilit: `app_definition_lock` (hesap `for share`, proje `for no key update`); yetki ve karşılaştırma yinelenir. Proje arşivliyse 409 `project_archived`. Geçerli sürüm `baseVersionId` değilse 409 `definition_changed`: eşzamanlı ikinci değişiklik yeniden yüklenir, kendiliğinden birleştirilmez. Kilit altında yeniden hesaplanan özet `confirmed` ile aynı değilse 409 `state_changed`. 3d'nin dersi budur (`expectActive`): pencere açıkken role biri daha katıldıysa kimsenin görmediği bir sonuç uygulanmaz.
5. `definition_version` (`source = 'screen'`), `definition_patch` (`applied`, etkisi ve değişen üyeliklerin kimlikleriyle), `operation` (`definition_change`) yazılır; `app_definition_activate` sürümü geçerli yapar, üyeleri ve davetleri düzeltir (§14). Tek işlemdir.

Rolün kimliğini **sunucu** üretir (`role_` ve 12 rastgele onaltılık hane); aynı adla yeniden açılan rol bu yüzden başka bir roldür. Kaldırılmış kimlik yalnız kaldırmanın geri alınmasıyla döner; o yolu aşağıdaki temizlik kapatır. Yeni rolün `party_kind` değeri formda seçilir (kopyada kaynağınki kalır) ve sonradan değişmez: `app_role_check` rolü verirken tarafın türüyle eşleştirmiştir. Aynı adda ikinci rol açılmaz. Projede en çok 50 rol, 24 saatte 50 rol değişikliği (silinemeyen sürümleri sınırlar; 429 `role_change_limit_reached`). Geri alma sayılmaz ve sınıra takılmaz: her değişiklik bir kez geri alınabildiği için sürüm sayısı en çok iki katına çıkar, yanlış yapılan son değişiklik de ertesi günü beklemez. Ad, aynı dilde büyük/küçük harf ve boşluk farkı gözetilmeden karşılaştırılır.

**Kopyalama** yetkileri ve kaynağın bulunduğu `editable_by` ile `replace_by` (karar 0034 §7) listelerini kopyalar; yoksa kopya "İnspektör" talep tarihini yazamaz ve NDT talebi açamazdı. Kişi alanlarının seçilebilir rol listelerine de eklenir. Rol ekranında `editable_by` taşıyan alanın kutusu aynı listeye yazar; yalnız yüklenebilen alanın (`importable`, karar 0034 §5) kutusu yoktur, ekran rolün o listedeki yerini `editable_fields` içinde olduğu gibi geri gönderir ve kaybını onay özetinde söyler; dolu bir liste buradan da boşaltılamaz (409 `role_has_duty`). Ret her yeri nedeniyle söyler (`last_role`: listede başka rol yok; `inspection_point`) ve ekran aynı yerleri önceden bilir (`roleWarnings`, `held`); projedeki son yönetici rolünü de ayrı bir işaretle söyler (`no_admin_role`, kaldırmanın ret koduyla aynı ad). Kimsenin yazamadığı alana (`editable_by: []`) konan rol o listeden bir daha tek başına çıkamaz; etki bunu konurken söyler (`filled`; bildirim listesi sayılmaz, rol ondan çıkabilir). Adım görevleri kopyalanmaz; onları düzenleme Faz 2'dedir. Yönetim yetkili rolü yönetici de kopyalayabilir; kopya yönetim yetkisi taşımaz. Kişi alanının rol listesine yönetici ancak kendisi o listedeyse kopyayı ekler. Bildirim listeleri ve kaynağın açıklaması kopyalanmaz; kopyalanmayan görev yerleri etkide sayılır.

Yöneticinin veremeyeceği yetkiler kopyadan düşer ve etkide sayılır. Bu yüzden 4-1b, `project_manager`'ı `ndt_request.request_date` listesine ekler. `welder_no` listesine de 1.2.0'da eklendi: alan zorunlu anahtar olunca onu yazamayan rol kaynakçı açamazdı. Öteki üç liste (`rt_category`, `cancel_flag`, `scope_exception_reason`) bilerek değişmez: bunlar kaynak ve kalite mühendisinin kararıdır, hiçbiri zorunlu değildir, kopya yeni kayıt açabilir. Onları içeren kopyayı hesap sahibi yapar.

**Kaldırma:**

- **Aynı işlemde temizlenir** (`docs/05`, İş 4, 3. madde); hepsini `app_definition_activate` yapar:

  | Rolü taşıyan | Ne olur |
  | --- | --- |
  | Etkin üye | `moveTo` zorunludur (409 `role_in_use`). Rol çıkarılır, hedef rol **yoksa** eklenir; öteki rolleri kalır. Hedef rolü zaten taşıyan üyede yalnız çıkarılır |
  | Pasif üye | Rol yalnız çıkarılır; hedef verilmez, yetki denetimi aranmaz |
  | Kapanmamış davet, süresi dolmuş olan dahil | Geri çekilir (`invitation_revoked`) |
  | Adresi gizlenmiş davet | Dokunulmaz: satır donuktur (`invitation_frozen`, `QK002`) ve süresi dolmuş ya da geri çekilmiş olduğu için kabul edilemez |
  | Kabul edilmiş ya da geri çekilmiş davet | Dokunulmaz; bir daha kullanılamaz |

  Temizlik olmasaydı, kaldırma geri alınıp aynı kimlik dönünce eski satır kendiliğinden yetki kazanırdı (3d-2a denetiminde denendi).
- **Etkin üyenin taşınması** 3d'nin kurallarından geçer. Çağıran hesap sahibi değilse dokunma kuralı (`app_member_touchable`): hesap sahibi, yönetim yetkili rol taşıyan ya da kendisine yönetim yetkili davet bekleyen kişi taşınamaz. Herkes için `app_role_check`: hedef rol var, bu düzeyle verilebilir, tarafla uyumlu. Uymayan tek kişi varsa hiçbir şey yazılmaz ve kod aynen döner (403 `forbidden`, `role_not_allowed`, `person_removed`; 400 `party_mismatch`, `party_required`, `role_unknown`); etki penceresi engeli kişinin adıyla söyler (tarafsız üyede "önce tarafını seçin"). Bir cevap tek neden söyler ve yalnız **o nedenle** engel olan kişileri sayar: `forbidden` ("hesap sahibi ya da yönetim yetkili; onu hesap sahibi taşır") ile `role_not_allowed` ("kendisini bekleyen yönetici daveti var") aynı listede karışmaz. Başka nedenle engel olan kişi bir sonraki cevapta çıkar; ekran "başka engel de olabilir" der. `role_not_allowed` iki nedenle daha gelir: seçilen hedef rolü çağıran veremiyordur (ekran önce hedefin `assignable` değerine bakar), ya da `blocked_members` boştur ve rolü sahibin açtığı bir yönetici daveti taşıyordur. Satırı `app_member_activate` yazar (`db/migrations/README.md` kuralı); bu işlev kişinin adresindeki kapanmamış daveti de geri çeker ve o da etkide sayılır. Üyenin rolleri arasında tanımda artık olmayan eski bir anahtar varsa denetime sokulmaz ve yerinde kalır; sokulsaydı o satır rolün kaldırılmasını sonsuza kadar kilitlerdi.
- **Pasif üyede** denetim aranmaz: yeniden etkinleştirmede roller zaten baştan seçilir (karar 0013 §7); aransaydı ayrılmış iki kişi rolün kaldırılmasını sonsuza kadar kilitlerdi. Eski rol kaybolmaz, işlem satırının `before` değerinde durur.
- **Davetin geri çekilmesi.** `app_invitations_withdraw` adrese ve gönderene göre arar, role göre aramaz. Role göre arayan ikinci bir kapalı yardımcı yazılır ve aynı koşulları taşır (kapanmamış, adresi gizlenmemiş). Çağıran sahip değilse ve kullanılabilir bir davet bu rolün yanında yönetim yetkili bir rol de taşıyorsa 403 `role_not_allowed`: yoksa yönetici, sahibin yaptığı yönetici davetini sıradan bir rolü kaldırarak düşürürdü. Süresi dolmuş olanda bu yasak yoktur (karar 0013 §2 ile aynı).
- Rol, geçtiği listelerden çıkarılır. Dolu bir listeyi boşaltacaksa ya da rol bir **muayene noktasında** (`points`, muayene planı) geçiyorsa kaldırma reddedilir (409 `role_has_duty`, yerler sayılır): boş onay listesi "onay gerekmez" demektir, silinen nokta kalite şartını sessizce düşürür. Yalnız bildirim alıcı listesi boşalabilir, etkide yazar. Görevler hedef role **aktarılmaz**; yoksa inspektörler kendiliğinden onay yetkisi kazanırdı.

**"Tanımı düzenleyebilecek kimse kalmıyor"** (`docs/05`, İş 4, 2. madde). Koruma bütün yollarda vardır, ama biçimi farklıdır:

| Yol | Ne olur |
| --- | --- |
| Rol değişikliği, kaldırma, geri alma | Sonuçta en az bir yönetici rolü kalmalıdır (409 `no_admin_role`, hesap sahibi için de). Yönetici rolü taşıyan etkin üye varsa değişiklikten sonra da kalmalıdır (409 `no_definition_editor`; hesap sahibi ancak bu rolü taşıyorsa sayılır). İkisini de `app_definition_activate` kilit altında kendisi sorar; `app_role_removal` önceden söyler |
| Projeden çıkarma, üyenin rolünü değiştirme, firma hesabından çıkarma | **Engellenmez, onay penceresinde söylenir** (karar 0013 §7, 3d'de yazıldı): ayrılan kişinin erişimini kapatmak beklemez |

İkinci satırda gerçek bir çıkmaz doğamaz: her firma hesabının etkin bir sahibi vardır (`QK014`) ve sahip rol taşımadan da tanımı düzenler. Bir test, projede yönetici rolü taşıyan tek kişi üç yolun her biriyle gittikten sonra sahibin rol değiştirebildiğini sınar.

3d'nin uyarısı bugün **yönetim yetkili** role bakar (`app_account_people` içindeki `sole_manager`, ekrandaki `leavesNoManager`). Roller düzenlenmeye başlayınca bu yetmez: geride yalnız `ai_spend` taşıyan biri kalırsa uyarı çıkmazdı, oysa tanımı düzenleyecek üye kalmamıştır. 4-5b ölçütü yönetici rolüne çevirdi (`app_role_is_admin`; `app_project_roles` yeni bir `admin` sütunu döndürür, `sole_manager` aynı adla yeni ölçütü kullanır), 4-7 ekranı ona bağladı. İki yerde de taraf isteyen rol, tarafı boş üyede sayılmaz (`app_role_needs_party`; ekranda `needsParty` ve boş taraf): o üyenin rolü yetki vermez, yani geride kalan yönetici değildir.

**Geri alma.** Yalnız geçerli sürümü yazan, yani **son** rol değişikliği geri alınır (409 `not_latest`); eski sürüm yeni sürüm olarak yazılır (`source = 'revert'`, `reverts_patch_id`). Yama satırına gerçek ters yama yazılır: değişen her yerin eski değeri; `applyPatch` sonucu eski belgeyi vermelidir. Anahtar sırası sayılmaz, çünkü veri tabanı onu saklamaz: sayılsaydı tek rolün geri gelmesi bütün `/roles` nesnesini yazardı. İki sürüm aynı şeyi söylüyorsa geri almanın yaması boştur.

- Geri almanın geri alınması yoktur (409 `not_latest`); değişiklik yeniden yapılır.
- Aynı yetki denetiminden geçer: sahibin aldığı yetkiyi yönetici "geri al" ile kendine veremez.
- **Roller geri gelir, kişiler gelmez:** kaldırma geri alınınca üyeler taşındıkları rolde, davetler geri çekilmiş, pasif üyeler o rolsüz kalır; ekran söyler. Rol **açma** geri alınırken rolde etkin üye varsa 409 `role_in_use`; önce kişiler başka role alınır. Geri almada hedef rol verilmez (verilirse `invalid_patch`). Pasif üye ve kapanmamış davetler kaldırmadaki gibi temizlenir.

**Paketten gelen rol.** Etiketi ve yetkileri değiştirilebilir, `package` değeri değişmez (karar 0002: projedeki kopya müşterinindir). Projede açılan rol pakete ait değildir: tanım şemasında `package` isteğe bağlı olur, yokluğu "projenin kendi rolü" demektir; paket dosyasında zorunlu kalır.

### 14. Veri tabanı ve kurulumun geri alınması

Not (karar 0033 §4, göç 0043): geçerli tanımı şablonla başlayan projede `app_template_set_definition` yazar; aynı koşulları sorar ve belgenin şablonunkiyle aynı olmasını ister. `app_install_set_definition` değişmedi: şablonu geçerli yapmaz, geri alınmasını yapar.

Rol yönetimi yeni tablo istemez; tek yeni tablo §7'deki `record_assignment`'tır. §8'deki iki sütun `(sütun, project_id)` → `party` bileşik yabancı anahtarıyla gelir; §16 onay satırına sütun ekler. Uygulamanın çağırdığı dört yeni işlev 0008 ve 0009 kurallarıyla yazılır, `db/tests/helpers/exposure.ts` izin listesine gerekçesiyle ve `db/tests/membership-inactive.test.ts` tablosuna eklenir:

| İşlev | Ne yapar |
| --- | --- |
| `app_definition_lock(p_token_hash, p_project_id)` | Rol değiştirmenin kapsam içindeki ilk kilidi. Tanımı düzenleme yetkisini kilitsiz sorar (`forbidden`, `not_found`; reddedilen hiçbir satırı kilitlemez), `app_people_lock` ile iki kilidi alır, yetkiyi kilit altında yeniden sorar. `locked` ile düzeyi (`owner`, `manager`), proje durumunu ve geçerli sürümü döndürür; hiçbir şey yazmaz |
| `app_role_removal(p_token_hash, p_project_id, p_role_key, p_move_to_role)` | Yalnız okur, kilit almaz. Rol kaldırılırsa ne olacağını söyler: taşınacak etkin üye, temizlenecek pasif üye, geri çekilecek davet sayısı ve varsa engel (`problem`): sırayla `forbidden` (yöneticide: rol yönetim yetkili ya da kendisinin), `no_admin_role`, `role_in_use`, `person_removed`, `forbidden` ve `role_not_allowed` (dokunma kuralı), `app_role_check` sonuçları, `role_not_allowed` (sahibin yönetici daveti), `no_definition_editor`. Engel kişilerle ilgiliyse o nedenle engel olan üyelikleri `blocked_members` sayar. Projenin durumuna bakmaz; onu çağıran `app_definition_lock` cevabından bilir. Rol geçerli tanımda yoksa sonuç `role_unknown`. Üyeliklerin kimliğini ve etkinliğini, davetlerin kimliğini de döndürür (`seen` özeti için). Etki penceresi ve `impact` buradan dolar: uygulama rolü kişilerin e-postasını okuyamadığı için sunucu bu sayıyı kendisi bulamaz. Bir test `app_definition_activate` sonucuyla karşılaştırır (3d'deki `open_invitations` kalıbı) |
| `app_definition_activate(p_token_hash, p_project_id, p_patch_id, p_move_to_role)` | Yalnız **rol değişikliği ve geri alınması**. Tabanı ve sonucu dolu yama ister; ortak koşullar aşağıda. Kaldırılan rolü parametreden değil **iki sürümün farkından** bulur (en çok bir rol; fazlası `invalid_patch`). Hiçbir rol kalkmıyorken verilen hedef rol de `invalid_patch` sayılır. Sürümü geçerli yapar, sonra §13'teki temizliği yapar; `app_role_check` geçerli tanımı okuduğu için denetim yeni sürüme karşıdır. Taşınan ve temizlenen üye, geri çekilen davet sayısını döndürür; `impact` içindekinden farklıysa işleyici hata döner ve her şey geri alınır. Sonunda **bu değişiklikte kaldırılan** rol, etkin ya da pasif bir üyede ya da kapanmamış ve adresi gizlenmemiş bir davette kalmışsa `roles_orphaned`. `activated` dışındaki her cevapta işlevin yaptığı her şey geri alınmıştır: iş tek blokta yapılır, işleyicinin geri almasına güvenilmez. **İşleyici de her rette işlemi geri alır (4-6):** işlev yalnız kendi yazdığını geri alır; önceden yazılmış yama satırı, işlem onaylanırsa `applied` olarak kalır ve hiç uygulanmamış bir değişikliği uygulanmış gösterirdi. Yazılan üyelikler ve davetler denetlenenlerle birebir aynı değilse `plan_mismatch`; oturum kilit beklerken kapandıysa rol kaldırma `not_authenticated` alır (4-5b denetimi, Y1: listeler oturumla okunduğu için boş geliyor ve bütün kişi denetimleri atlanıyordu). Değişiklikle ilgisiz eski bir ölü anahtar aranmaz: yoksa tek bir eski satır bütün rol değişikliklerini kilitlerdi |
| `app_install_set_definition(p_token_hash, p_project_id, p_patch_id)` | Yalnız **kurulum ve geri alınması**, yalnız hesap sahibi (`app_project_install_owner` ile başlar). Tabanı boş yamada sonucu geçerli yapar, sonucu boş geri almada boşaltır. Rol vermez ve almaz; kurulumda projede rol taşıyan tek bir üyelik (pasif de olsa) varsa `invalid_install`: önceki tanımdan kalmış rol, yeni tanımda aynı adlı rolün yetkisini kendiliğinden kazanırdı |

Kapalı yardımcılar: `app_role_is_admin(p_role)`; `app_definition_editor(p_user, p_project_id)` (etkin sahip ya da yönetici rolü taşıyan etkin üye, hesap etkinken; taraf isteyen rol tarafsız üyede sayılmaz, `app_role_needs_party`); rolü taşıyan üye ve davetlerin kümesi; daveti role göre geri çekme.

- **İşlem satırları.** Değişen her üyelik `app_people_log` ile bir `membership` işlemi bırakır: taşınanda `member_role_moved`, pasif üyede `member_role_cleared`; geri çekilen davette bugünkü `invitation_revoked`. `event_id` boş kalır (o alan `account_member_event` kimliğidir); hangi değişikliğe ait oldukları `definition_patch.impact` içindeki üyelik kimliklerinden bulunur.
- **Hız.** Dokunma kuralı üye başına çağrılmaz: 500 üyede yaklaşık yarım saniye ölçüldü (`0014` göçündeki not). `app_project_members`'taki gibi yönetim yetkili roller ve bekleyen davetleri bir kez hesaplanır, bir test `app_member_touchable` ile karşılaştırır. Bu hesap ikinci kez yazılmadı: `app_project_members` işlevinin `can_change` sütunu okunur ve engel varsa nedenini söylemek için `app_member_touchable` tek kişi için çağrılır. `app_role_check` her farklı rol kümesi, taraf ve "sahip mi" üçlüsü için bir kez çağrılır. Ölçülen (500 üye, 200 taraf, üç paket büyüklüğünde tanım): etki sorusu yaklaşık 0,1 saniye, taşıma 0,3 ile 0,35 saniye.
- **Aynı işlevi iki göç birden yazmaz.** `app_party_update` 4-3a, 4-3b ve 4-8, `app_project_roles` 4-0 ve 4-5b tarafından yeniden tanımlanır. `app_project_roles`'a sütun `create or replace` ile eklenemez (`42P13`): işlev düşürülüp yetkisiyle yeniden kurulur. Bunlar aynı anda yazılmaz; her biri gövdeyi bir öncekinin göçünden alır, yoksa biri ötekinin değişikliğini sessizce geri alır.

**Ret koşulları.** İki yazan işlev de `READ COMMITTED` dışında `QK012`, geçersiz argümanda `QK010` verir, kişi ve hesap denetimini kilitsiz ve kilit altında yapar (`not_authenticated`, `not_found`, `forbidden`), ve kilit altında şunların hepsini arar; biri eksikse hiçbir şey değişmez:

| Koşul | Rol değişikliği | Kurulum | Kurulumun geri alınması |
| --- | --- | --- | --- |
| Proje etkin | Evet | Evet | Evet |
| Yama bu projede, `decided_by` çağıran kişi, `decided_at = now()` (aynı işlem) | Evet | Evet | Evet |
| Geçerli tanım | Yamanın tabanı | **Boş** | Yamanın tabanı |
| Yamanın biçimi | Taban ve sonuç dolu, `applied` ya da `reverted` | Taban boş, `applied` | Sonuç boş, `reverted` |
| Sonuç sürümü | Bu projede, `parent_id` = taban; `source`, `applied` yamada `screen`, `reverted` yamada `revert` | Bu projede, `parent_id` boş, `source = 'package_install'` | Yok |
| Yama daha önce geri alınmamış (onu gösteren `reverts_patch_id` satırı yok) | | Evet | |
| Geri alınan yama, geçerli sürümü yazan rol değişikliğidir (`applied`, tabanı dolu, sonucu = geri almanın tabanı) | Geri almada: evet | | |
| Projede rol taşıyan üyelik yok, pasif de olsa | | Evet | |
| Çağıran | Sahip ya da yönetici rolü taşıyan (`app_definition_editor`) | Yalnız sahip | Yalnız sahip |
| Çağıran sahip değilse | İki sürümden birinde yönetim yetkili olan roller ve kendi taşıdığı roller iki sürümde birebir aynı; değilse `forbidden` | | |
| Ret | `invalid_patch` | `invalid_install` | `invalid_revert` |

"Geçerli tanım boş" koşulu olmasaydı, kurulu ve rolleri değiştirilmiş projede yeni bir kurulum yaması tanımın tamamını değiştirebilirdi; `source` değerini uygulama yazar ve tetikleyici projede tanım olup olmadığına bakmaz.

Uygulama rolünden `project.current_definition_id` üzerinde `UPDATE` geri alınır. Böylece karar 0013'ün "tanım erişimin girdisidir" sınırı kapanır: hatalı bir işleyici, yönetim yetkisi ekleyen bir tanımı geçerli yapamaz. SQL yalnız bu dar değişmezi korur (kural 6). `decided_at = now()` koşulunu yeni yamalarda tetikleyici değil işlev arar; işlev aynı kişiyi de aradığı için başkasının yaması kullanılamaz.

**Kurulumun yeni işlem sırası** (davranış ve cevaplar değişmez):

- Kurulum: sürüm, yama, `operation`, `app_install_set_definition`, `app_project_install_roles` (geçerli sürümü yamanın sonucu olarak görür).
- Geri alma: rolleri say, yama, `operation`, `app_install_set_definition` (boşaltır), `app_project_uninstall_roles` (geçerli tanım boşken çalışır ve rolleri boşaltır). Bugün boşaltma (`revert-handler.ts`, `setCurrentDefinition`) yamadan öncedir; yama satırının tetikleyicisi geçerli sürüme bakmadığı için sıra değişebilir. `app_project_install_roles` ve `app_project_uninstall_roles` `0011`'deki halleriyle kalır.

Öteki sonuçlar:

- Rol yönetimi `INSTALL_TABLE_CLASSES` listesini **değiştirmez** (`membership` işlemleri 3d'den beri engel sayılmaz). `source <> 'package_install'` olan sürüm ve kurulum dışı yama zaten engeldir: **ilk rol değişikliğinden sonra kurulum geri alınamaz**, değişiklik geri alınsa bile. Rol ekranı ilk kaydetmeden önce söyler. O andan sonra proje sayfasında düğme hiç görünmez, çünkü geçerli sürümü yazan artık kurulum değildir (`install: null`, `project-view.ts`); eski sekmeden gelen istek `install_not_current` alır ve iletisine bu neden eklenir. Taraf ya da davet eklenmiş projede kurulum zaten geri alınamaz.
- Kurma ve geri alma hesap sahibinde **kalır**. Karar 0012 §6'nın öngördüğü `definition: "edit"` uygulanamaz: kurulumdan önce rol yoktur. `account-owner.ts` içindeki yorum buna göre düzeltilir.

### 15. Uç noktalar ve ekran

| Uç nokta | Yetki | Not |
| --- | --- | --- |
| `GET /api/projects/:projectId` (genişler) | `project` | `access` bugün `accountRole`, `isMember`, `roleKeys`, `peopleLevel` taşır; `access.permissions` eklendi (4-4a): `{ definition, manageRoles, modules, actions }`; `actions`, kişiye açık her kayıt türü için izinli eylemlerdir, kapalı tür ve modülün adı geçmez. Tanımsız projede alan hiç gönderilmez. **Arşivli projede değişmez:** `permissions` rollerin yetkisidir, projenin durumunu taşımaz; yazma orada yine 409 alır. Ekran yazma düğmelerini gösterirken `project.status` değerine de bakar. Web kurulu projede alanı zorunlu okur (4-7); yalnız kurulum beklerken eksik olabilir. Cevapta `access`'in yanında `menu` da vardır (karar 0017 §6, parça 2-2): kişiye açık iş kolları, modüller ve sekmeler, adları ve sırasıyla; `permissions` ile aynı yetkiden üretilir, onunla birlikte gelir ve gelmez, arşivli projede durur |
| `GET .../roles` | `definition`, `view` | Roller (yetkileri, bulunduğu yazma listeleri, dokunulamıyorsa nedeni, uyarıları, `onlyAdmin`), modüller, türler ve alanlar adlarıyla (bağlantı alanında hedef tür de: `to`), yeni rolde gizli başlayan alanlar (`startsHidden`), çağıranın veremeyeceği yetkiler (`cannotGive`), son değişiklik (kim, ne zaman; `canRevert`: **soran kişi** geri alabilir mi; `ownerOnlyUndo`: o alamaz, hesap sahibi alır), `endsInstallUndo`. İkisi de geri almanın kendi yetki denetimiyle bulunur; arşivli projede, rolleri yönetmeyende ve son değişiklik bir geri almaysa ikisi de `false`tur. `onlyAdmin` motorun `no_admin_role` uyarısıdır, sunucuda ayrıca hesaplanmaz. Kişi sayıları ve "kim" yalnız `manageRoles` ile (`project_member` ve `invitation` kapsam içinde okunur). Değişikliği yapan kişi projenin üyesi değilse (örneğin üye olmayan hesap sahibi) adı boş gelir: ad döndüren tek proje işlevi üyeleri verir. Tanım sürümü başına bir kez hesaplanır, son 30 sürüm bellekte tutulur: bir kişinin açabileceği proje sayısı kadar. Ölçülen: üç hazır paketle sürüm başına yaklaşık 2,8 MB, 50 rolle 4,6 MB; geri dönüş karşılaştırması ayrıca son 10 sürüm için 1,5 ve 3,2 MB. En kötü durum, her projede 50 rolle, yaklaşık 170 MB; sınır 50 olsaydı 260 MB |
| `POST .../roles/change` | `roles` | `{ id, baseVersionId, change, confirmed }`; cevabın `result` alanı `effect` (200), `unchanged` (200) ya da `applied` (201, tekrarında 200). Gövde sınırı bu rotada 64 KiB'tır: rol bütün yetkilerini taşır ve görünen alanlarını sayan bir rol bugünkü paketlerle tek başına yaklaşık 8 KiB'tır; sınır 8 KiB kalsaydı kopyayla açılan böyle bir rol bir daha değiştirilemezdi. Bir kişinin iki rol rotasında aynı anda en çok üç isteği yürür; fazlası beklemeden 503 `service_busy` alır, hakkından düşmez (`projects/at-once.ts`). Sonra istek kişinin saatlik hakkından düşer, **ölçülür**, şemayla karşılaştırılır ve en son, kapsamdan hemen önce, değişiklik payından yer ister (karar 0018 §3): toplam 5.000 öğe, bir nesnede 300 anahtar, 10 düzey, 64 harflik anahtar (`too_many_parts`, `too_deep`, `long_key`; 400 `invalid_change`). Biçim denetimi kişinin projeye girip giremediği sorulmadan çalışır; ölçü olmasaydı hesabı olan herkes birkaç küçük istekle sunucuyu durdurabilirdi (denendi) |
| `POST .../roles/revert` | `roles` | `{ id, patchId, confirmed }`; etki ve onay değişiklikteki gibi |

İşlev sonuçlarının HTTP karşılığı `people/outcomes.ts` kalıbıyla tek tabloda durur: tabloda karşılığı olmayan sonuç derlenmez, tanınmayan sonuç 500 verir. Var olan kodlar aynen kullanılır: `state_changed`, `project_archived`, `setup_pending`, `conflict`, `forbidden`, `role_not_allowed`, `party_mismatch`, `party_required`. Yeni kodlar: 403 `role_escalation`, `party_not_allowed`, `field_read_only`; 409 `definition_changed`, `definition_outdated` (4-1b), `not_latest`, `role_in_use`, `role_has_duty`, `role_name_taken`, `no_admin_role`, `no_definition_editor`, `role_limit_reached`; 422 `role_rejected` (doğrulayıcı; yalnız kod ve yer; rolün alan listesindeki sorunda yer alanı da söyler, örneğin `roles.<rol>.hidden_fields.<tür>.<alan>`); 429 kişi başına saatte 60. En sık ret: adımda görevli rolün okuma yetkisi kapatılır; ileti "Bu rol şu adımlarda görevli olduğu için kaydı görmesi gerekir" der. Doğrulayıcıya üye sayıları (`roleMembers`) verilmez: yeni projede onaylayıcı rollerin çoğu boştur ve her değişiklik reddedilirdi. Günlüğe kimlikler ve eylem yazılır; anahtar, değer ve etiket yazılmaz. Rol değişikliği 1 saniyenin altındadır (hedef). Beş kod daha vardır: 400 `invalid_change` (istek bir rol değişikliği değil; yer ve kural), 400 `role_unknown`, taşınacak üyenin tarafı hedef role uymayınca 400 `party_required` ve `party_mismatch` (kişi formundaki aynı adlı alan kuralları ayrıdır), 429 `role_change_limit_reached`. Ret ayrıntıları ekranın cümle kurmasına yeter: yerler ve listeler tanımdaki adlarıyla (`labels`) gelir, kişiler adlarıyla (`people`), yeni rolün denenmiş kimliği hiç söylenmez (yer içinde `<new>` yazar). `problems` en çok 20 satırdır. Rol adı ve açıklaması yalnız projenin dillerinde yazılır (`invalid_change`, `unknown_language`). Rol değişikliğinin tablosu `apps/api/src/projects/roles/outcomes.ts` içindedir; `party_not_allowed` ve `field_read_only` kayıt yazmayla (İş 5) gelir, metinleri şimdiden vardır.

**"Roller" ekranı:** solda roller ve kişi sayısı, sağda modüller, türler ve eylemler (atanabilen türlerde "İş atama" da), kapsam ("Bütün firmalar", "Yalnız kendi firması", "Yalnız atanan işler"), gizli ve salt okunur alanlar. Dokunulamayan rol ve verilemeyen yetki nedeniyle kapalı görünür. Kaydetmeden önce etki, son değişiklikte "Geri al". Metinler iki dildedir.

**Ekranın kararları (4-7)**, `apps/web/src/roles/`:

- **Ekranda görünen ile kaydedilen ayrılmaz.** Özet hazırlanırken kutular ve ad değişmez; "Vazgeç" ya da başka role geçmek soruyu bırakır ve geç gelen cevap atılır. Kaynak rol form açıkken değiştiyse kopya `copy` değil `create` olarak gider. Yazma listesi olan alanın kutusu, tablonun "Değiştirme" kutusu kapalıyken kapalıdır ve nedenini yazar.
- **Sunucu yoğunsa** (`service_busy`) ya da ulaşılamıyorsa girilenler durur ve iletinin altında "Yeniden dene" çıkar; onay sırasında pencere açık kalır, aynı `id` yeniden gider.
- **Tek kaydetme, iki niyet.** "Kopyala" kaynağın kutularıyla dolu bir form açar. Kutular kaynağın bugünkü haliyle aynıysa istek `copy`, değilse `create` olur; kişi farkı görmez. `create` ile gelmeyen tek şey, kaynağın kişi alanlarında seçilebilir olmasıdır. Ekran bunu susmaz: `create` ile birlikte düz kopyanın etkisini de sorar (yazmaz) ve özetten kişi alanlarını, kopyalanmayan görevleri ve sizde olmadığı için düşen yetkileri gösterir. Hazır paketlerde yalnız "Kaynak mühendisi" etkilenir (yeterliliğin "Kapsamı onaylayan" alanı).
- **Adlandırma ayrı kaydedilir**, çünkü ayrı niyettir. Yetki kutuları birikir ve rol başına saklanır; başka role bakıp dönünce durur.
- **Araya giren değişiklik.** Kaydedilmemiş kutular "şundan şuna" farkı olarak tutulur. `definition_changed` gelince roller yeniden okunur, fark yeni halin üstüne konur ve özet yeniden gösterilir: olduğu gibi gönderilseydi öteki kişinin değişikliğini kimse görmeden geri alırdı. `state_changed` gelince özet kendiliğinden yenilenir ve bunu söyler. Cevap gelmezse pencere açık kalır, aynı `id` yeniden gönderilir.
- **Etki yalnız "Kaydet"te sorulur**, kutu başına değil (saatte 60 istek). Taşınacak rol değişince eski özet geçersiz olur ve yeni `id` ile yeniden sorulur.
- **Yalnız sahibin geri alabileceği değişiklik** (`ownerOnlyUndo`) kaydetmeden önce özette söylenir; sonra "Geri al" yerinde durur, kapalıdır ve nedenini yazar.
- **Kısmen açık kutu kapanır.** "Görünen bütün tablolarda" satırındaki ve gruplardaki yarım kutuya basmak yetki açmaz, kapatır. Kapatma, kapalı bölümlerdeki tabloları da kapsar: bölüm sonradan açılınca yetki geri gelmesin.
- **Yazma listeleri.** Tabloda "Değiştirme" kapanınca rol o tablonun `editable_by` listelerinden de çıkarılır; kalsaydı sunucu bütün değişikliği reddederdi.
- **Bölüm açmak** hiçbir tablosu görünmeyen rolde tablolarını da görünür yapar.
- Roller, tablolar ve alanlar ada göre sıralanır: veri tabanı tanımın sırasını saklamaz. Kimlik hiçbir yerde görünmez; adı olmayan parça "Adsız" yazar.

### 16. Onay satırı: kim, hangi rolle, hangi firma adına

`docs/05`, İş 4, 6. madde. Adım gönderme ve onaylama Faz 2'de çalışır, ama onay satırı donar ve sonradan tamamlanamaz: onaylayanın o günkü rolünün ve tarafının yeri ilk onaydan **önce** hazır olmalıdır. Tabloların bugün yazan yolu yoktur; değişiklik şimdi ucuzdur ve yalnız veri tabanındadır (parça 4-8).

**Bütün onaylar tek tablodadır: `step_instance`.** Onay yalnız adımda değildir; durum zincirinde de vardır (test paketinin "Teste serbest", "Test tamam" durumları). Durum geçişi bugün `state_history` satırıdır; o tablo yalnız eklenir ve bekleyen onayı, rolü, tarafı tutacak yeri yoktur. Seçilen: **onay isteyen durum, adım gibi işlenir.** `step` sütununa durumun kimliği yazılır; gönderim, karar, ret, ayrılmalı görev, donma ve geri alma `step_instance` kurallarıyla çalışır. Onay verilince `state_history` satırı eklenir ve onu doğuran onayı gösterir (yeni sütun `step_instance_id`). Onay istemeyen geçişte bu sütun boştur ve bugünkü gibi yalnız `state_history` yazılır. Zincirde geriye gidiş yeni bir geçiştir, eski onayı silmez; durum yeniden onaylanacaksa yeni denemedir.

| Tablo | Sütun | Anlamı |
| --- | --- | --- |
| `step_instance` | `decided_role_keys text[]` | Karar verenin, **kararı verirken kullandığı listedeki** rolleri: onay ve rette `approve_roles`, geri almada `revoke_roles`; en az bir |
| | `decided_party_id` | Karar verenin o andaki tarafı; tarafsız hesap sahibinde boş |
| | `decided_party_kind` | Tarafın türü; taraf boşsa `main_contractor`. **Onayda hiç boş kalmaz** |
| `step_point` | `attended_by`, `attended_at` | Noktaya kim, ne zaman katıldı (`attended`) |
| | `acted_role_keys text[]` | Noktayı kapatanın rolleri; en az bir. Taraf zaten satırdadır (`party_id`) |
| `state_history` | `step_instance_id` | Geçişi doğuran onay; onaysız geçişte boş |

**Kurallar**

- `decided_role_keys` ve `decided_party_kind`, `decided_by` ile aynı anda dolu ya da boştur (`CHECK`). `revoke_roles` ayrıdır, çünkü onayı geri alabilen kişi (proje yöneticisi) onay listesinde olmayabilir; "onay listesindeki rolü" denseydi geri alma satırı yazılamazdı.
- `decided_party_kind` değerini **tetikleyici** yazar, uygulama değil: tarafın türünü okur, taraf boşsa `main_contractor` koyar. Tarafsız kalabilen tek kişi `any` ya da ana yüklenici rolüyle hareket eden üyedir (45. karar); böylece "tarafı da türü de boş" bir onay oluşamaz ve iki taraf kuralının dışında kalamaz.
- Güncelleme yetkisi göçte açıkça verilir: `decided_role_keys`, `decided_party_id`, `acted_role_keys`, `attended_by`, `attended_at`. `decided_party_kind` için verilmez. Yetki yazılmazsa karar `42501` alır (denendi).
- **`step_point` da donar.** `acted_by`, `acted_at`, `acted_role_keys` birlikte dolar ve yalnız nokta kapanınca (`approved` ya da `waived`) doludur; dolunca satır bir daha değişmez (`qualitek_frozen_once_set('acted_at')`). `party_id` değişmez sütun olur (güncelleme yetkisi geri alınır). Bugün onaylı noktanın durumu, tarafı ve kişisi tek deyimle değiştirilebiliyor (denendi).
- **Katılmak kapatmak değildir.** Tanık noktası `attended` durumunda kalabilir; kimin katıldığı `acted_*` sütunlarına yazılamazdı, çünkü onlar kapanış içindir. `attended_by` ve `attended_at` birlikte dolar, `attended` durumunda zorunludur ve bir kez yazılır (`qualitek_write_once`). "Katıldı, sonra onayladı" akışında ikisi de satırda kalır.
- **Geçiş yalnız kendi onayını gösterir.** `state_history.step_instance_id`, `0005`'teki geri alma bağının kalıbıyla bileşik yabancı anahtardır: aynı proje, aynı kayıt, aynı akış, `step` = `to_state` ve durumu `approved`. Bir onay en çok bir geçiş doğurur (benzersiz dizin). Yalnız kimlikle bağlansaydı bir kaydın geçişi başka kaydın onaylanmamış adımını gösterebilirdi, ve tablo yalnız ekleme aldığı için yanlış bağ kalıcı olurdu (denendi).
- **Dizin:** `step_point (step_instance_id)`, aynı göçte. Tetikleyici her onayda noktaları bununla arar; onsuz 200 satırlık toplu onay 300.000 noktada 5 saniye uzuyordu.
- **Nokta onayı tek başına geri alınmaz.** Yanlışsa adımın onayı geri alınır ve yeni deneme yeni noktalarla açılır.
- `party` tablosuna yeni yabancı anahtar geldiği için aynı göç `app_party_update` işlevini de günceller; onayda kullanılan tarafın türü böylece değişemez ve `decided_party_kind` eskimez.
- **Tür kilit altında okunur.** Taraf adına verilen her kararda (onay, ret, geri alma) ve nokta onayında tetikleyici, türü okumadan önce proje satırını `for share` ile kilitler; `app_party_update` aynı satırı daha güçlü tuttuğu için tarafın türü o sırada değişemez. Kilitten sonra okunan görüntü gerektiği için bu yazmalar `READ COMMITTED` ister, yoksa `QK012`. Yazan yol bu kilidi zaten baştan alır (§11), tetikleyici ikinci kez beklemez.
- **Kapanmış denemenin noktası onaylanamaz** (`QK016`): denemesi reddedilmiş ya da onayı geri alınmış noktaya sonradan verilen onay hiçbir şey sayılmayan, ama donmuş bir satır olurdu. Feragat serbesttir. Onaylı nokta denemesinden önce de yazılamaz: ikisi tek deyimle, nokta önde yazılınca bu kural ve iki taraf kuralı soracak deneme bulamıyordu (denendi); tetikleyici artık yabancı anahtarın koduyla (`23503`) reddeder.
- **Onay ve doğurduğu geçiş aynı işlemde yazılır.** Geri alma onaylanmış satırı değiştirmediği için, sonradan yazılan geçiş arada geri alınmış bir onayı gösterebilirdi ve veri tabanı bunu göremez.
- **Eski karar satırları** (rolü ve tarafı yazılmamış) yerinde kalır, ama başka projeye `INSERT` ile yüklenemez. Nasıl taşınacaklarına yedek işi karar verir (`docs/05`, İş 9).

**Aynı kişi bir kaydın iki ayrı tarafa ait onayını veremez.** Yeni bir onay (`approved` adım ya da durum, `approved` nokta), kişinin o kayıttaki **geçerli** onaylarıyla karşılaştırılır: tür farklıysa, ya da iki taraf da dolu ve farklıysa reddedilir (`QK015`).

- Geçerli onay: geri alma satırı olmayan `approved` adım ya da durum; denemesi reddedilmemiş ve geri alınmamış `approved` nokta. Ret ve geri alma kural dışıdır ve kendileri engellenmez.
- Kural tetikleyicidedir (`ENABLE ALWAYS`), çünkü motorun atlaması geri dönülmez bir satır bırakırdı; `separation_of_duty` kısıtıyla aynı gerekçe. Tetikleyici kayıt satırını `for no key update` ile kilitler, böylece aynı anda gelen iki onay birbirini görür; `READ COMMITTED` dışında `QK012`: her onayda, ve türü kilit altında okunduğu için taraf adına verilen ret ve geri almada da (yukarıda, "Tür kilit altında okunur"). Taslakta, gönderimde, feragatte ve tarafsız ret ya da geri almada aranmaz. Bu kilit güvencedir; yazan yol kayıtları önceden, kimlik sırasıyla kilitler (§11, "Kayıt satırları").
- `app_role_check` bir kişiye aynı anda iki tarafın rolünü vermez. Bu kural **zaman içindeki** değişikliği kapatır: hesap sahibi kendi rolünü ve tarafını değiştirip aynı işi bir de işveren adına onaylayamaz; firma değiştiren kişi (37. karar) eski firmasıyla onayladığı kaydı yeni firmasıyla onaylayamaz.
- Sütunları `ProjectScope` ve tanımdan doldurmak, ekranda anlaşılır iletiyi göstermek Faz 2'nin işidir.

## Kabul ölçütleri: ne nerede sınanabilir

İş 4 bittiğinde yalnız son dört satır bitmiş sayılır; ötekiler son sütundaki işler de geçince işaretlenir.

| Ölçüt | İş 4'te | Sonra |
| --- | --- | --- |
| Taşeron başka firmanın kaydını listede ve tekil okumada göremez | Süzgeç, gerçek veri tabanında | İş 5, İş 6 |
| ... aramada göremez | Yok | İş 5 (eski numara), İş 6 |
| ... dışa aktarmada göremez | Yok | İş 8 |
| Gizli alan yanıtta yer almaz | İzdüşüm ve bulaşma işlevleri | İş 5, 7, 8 |
| Salt okunur alana yazma reddedilir | Yazma denetimi işlevi | İş 5, 6, 8 |
| Rol değişikliği yeni sürüm oluşturur ve geri alınabilir | **Tamamı** | |
| Yetki denetimi olmayan uç nokta yakalanır | **Tamamı** | Kanarya İş 5'te rotalara bağlanır |
| Proje yöneticisi, bir role yönetim yetkisi ekleyen yamayı uygulayamaz; hesap sahibi uygular | **Tamamı** (sunucu ve veri tabanı ayrı ayrı) | |
| Kaldırılıp aynı adla geri gelen rol, eski üyeye ya da eski davete yetki vermez | **Tamamı** | |

**3d'nin bıraktığı altı maddenin ve iki yeni ölçütün karşılığı** (`docs/05-faz1-is-listesi.md`, İş 4):

| Madde | Tasarım | Test | Parça |
| --- | --- | --- | --- |
| 1. Yönetim yetkisini artıran yamayı yalnız hesap sahibi uygular (ve 5. ölçüt) | §12; §14 ret koşulları | Üç yetkinin her biri ve yeni rol, yönetici ile sahip: sunucuda `role_escalation`; sunucu atlanıp işlev doğrudan çağrılınca `forbidden`; "geri al" ile de. Bozma 13, 14 | 4-2b, 4-5b, 4-6 |
| 2. Tanımı düzenleyebilecek kimse kalmaması | §13, yol tablosu | Rol yollarında 409; üç üyelik yolunda uyarı ve ardından sahibin rol değiştirebilmesi; geride yalnız `ai_spend` taşıyan üye kalınca uyarının çıkması. Bozma 17, 24 | 4-5b, 4-6, 4-7 |
| 3. Rolü kaldıran yama üyelikleri ve davetleri temizler (ve 6. ölçüt) | §13 temizlik tablosu, §14 | Kaldır, geri al: etkin üye, pasif üye, kullanılabilir, süresi dolmuş, adresi gizlenmiş davet; hiçbiri rolü kazanmaz, eski bağlantı `invitation_revoked` alır. Aynı adla açılan yeni rol başka kimliktir. Bozma 21, 22, 25 | 4-5b, 4-6 |
| 4. `membership` satırları kişi listesinin kuralına bağlanır; sıra `id` | §9 "İşlem listesi", "Sıra" | Düzeyi olmayan üye satırı almaz, yönetici ve sahip alır; kilit bekleyen işlemde sıra doğru. Bozma 26 | Süzgeç 4-3a; ekran İş 7 |
| 5. `app_people_level` ve `app_role_check` tek katmana bağlanır | §1, §11 | Kapı ile işlevin kararı her düzeyde aynı; `isRestrictedRole` ve `adminRoleKeys` SQL karşılıklarıyla aynı | 4-2b, 4-4a, 4-5b |
| 6. Onay satırı rol ve taraf taşır; iki tarafın adımını aynı kişi onaylayamaz | §16 | Adım ile adım, adım ile durum, adım ile nokta; geri alınmış onaydan sonra serbest; `any` rollü tarafsız sahip; yalnız `revoke_roles` içindeki kişinin geri alması; kapanmış noktanın değişmemesi; katılanın yazılması ve değişmemesi; geçişin başka kaydın ya da onaylanmamış adımın satırını gösterememesi; eşzamanlı iki onay. Bozma 27, 35, 36, 43 | 4-8; motor Faz 2 |

**İş 5'e önerilen ek ölçütler:** atama ve bitirme uç noktası (tekli ve toplu, §7): `assign` yetkisi olmayan 403 alır, atanan firma işi bir sonraki istekte görür, bitince görmez, işlem tek çağrıyla geri alınır ve geçmişte görünür; NDT raporunun dosyasını yalnız raporda kendi kaynağı olan taşeron indirir (61. karar); izometriye toplu taşeron verme tek işlemdir ve geri alınır; sahibi yazılmamış WPS taşerona görünmez; kişi adlarını veren dar işlev (§9); "Firması yazılmamış" süzgeci ve uyarısı (§6); tamir kaynağında ve test paketinde atama önerisi (§7); anahtarın bir parçası taraf alanı olabilir (Açık kalan sorular, 2); aynı kayıtları ters sırayla yazan iki toplu işlem ve bir geri alma kilitlenmez, aynı yeni numaraları ters sırayla ekleyen iki yükleme kilitlenmez, silinirken kurulan bağ reddedilir (§11, "Kayıt satırları"); bağdan geçen değer süzmede ve sıralamada da boştur (§9); firma sütunları `data`'dan ayrışmaz; kanarya bütün kayıt rotalarında geçer; yetkisi kapatılan kişi eski işlemini geri alamaz ve görünmeyen satır içeren işlem geri alınmaz; silme yetkisi olmayan kişi kendi açtığı dokunulmamış satırları geri alır, başkası dokunduysa alamaz (§9, dört koşul ayrı ayrı); süren yazma üye çıkarmayla yarışınca reddedilir; bir kişinin aynı anda tek yazma isteği işlenir (yoksa üst üste binen `for share` kilitleri üye çıkarmayı geciktirir). **İş 8'e:** izometrisi kendisine verilmemiş ve spool'u başkasında olan kaynak, taşeronun yüklemesiyle güncellenir. Yetkiye değen öteki ölçütler (adım alanlarına yazma, kilitli hücreler, içe aktarmada taşeron) kendi işlerindedir.

## Hesap sahibinin tarafı (45. karar)

Hesap sahibi, kendine başka bir tarafın rolünü verirken tarafını da seçmek zorundadır. Bugün `app_role_check` tarafı yalnız kapsamı `all` olmayan rolde ister (taşeron kalite, NDT firması); `client_qc`, `client_commissioning` ve bugünkü haliyle `third_party` tarafsız alınabiliyor. Bu, 3d kodunda küçük bir değişikliktir ve ayrı parçadır (**4-0**), öteki parçaları beklemez ve ilk o yazılır.

| Yer | Değişen |
| --- | --- |
| Göç (`0017`), `app_role_check` | Taraf boşken bir rolün `party_kind` değeri `any` ya da `main_contractor` değilse `party_required`. Alan yoksa `any` sayılır; tanınmayan değer taraf ister. "Tarafsız iki yanlı rol" dalı (`party_mismatch`) böylece hiç oluşmaz ve kaldırılır |
| Aynı göç, `app_project_roles` | `needs_party` aynı koşulu da sayar; `app_role_check` ile karşılaştıran test ikisini birlikte tutar |
| Kendiliğinden düzelen yollar | `app_project_join`, `app_project_member_set` ve rol kaldırmadaki taşıma (§13) `app_role_check` çağırır; davette taraf zaten zorunludur |
| Ekran ("Bu projede kendime rol ver", üyenin rol formu) | Kod değişmez: `blockedBy` (`apps/web/src/people/choice.ts`) sunucunun `needsParty` değerini okur ve rolü "önce taraf seçin" gerekçesiyle kapalı gösterir. Yalnız örnek veriler ve testler güncellenir |
| Sunucu | `outcomes.ts` içinde `party_required` zaten vardır (400, `partyId`) |

- `main_contractor` rolleri tarafsız kalabilir: kurulumu yapan sahibe yönetici rolü tarafsız verilir (`app_project_install_roles`) ve o anda projede hiç taraf yoktur.
- **Var olan tarafsız satırlar** değiştirilmez: hangi firmanın kastedildiğini göç bilemez. Üye "Kişiler" listesinde tarafsız görünür; bir sonraki rol değişikliğinde taraf istenir. O güne kadar rol, §2'deki "Tarafsız kişi" kuralıyla yetki vermez, yani eksik satırla işveren adına onay verilemez. Bugün yalnız deneme projelerinde olabilir.
- **Uyarlanacak testler:** `db/tests/people-roles.test.ts` ("without a party nobody gets roles meant for two sides either": iki rolün cevabı `party_required` olur; `needs_party` listesi; "`sees_all`, `needs_party`'nin tersidir" beklentisi ve `0014` göçündeki aynı açıklama artık doğru değildir, işveren rolünde ikisi de doğrudur), `db/tests/people-members.test.ts` ("only an active owner of the account may be without a party": tarafsız `client_qc` artık reddedilir, tarafsız kalabilen rolle de denenir). Yeni test: `client`, `subcontractor`, `third_party` ve tanınmayan tür, tek başına ve `any` rolüyle birlikte.
- **Yetki soran yardımcılar da bakar:** `app_people_level`, taraf isteyen rolü tarafsız üyede saymaz; ölçüt tek yardımcıdadır (`app_role_needs_party`) ve 4-5b'deki `app_definition_editor` da onu kullanır. Yoksa veri tabanı "yönetici" derken yetki katmanı "yetkisi yok" derdi.
- **Tarafsız üye her zaman hesap sahibi değildir:** sahipliği bırakan kişinin üyeliği tarafsız kalabilir (32. karar). Rolü taşınırken `party_required` çıkar; etki penceresi "önce tarafını seçin" der (§13).
- Onay satırında (§16) tarafsız onaylayanın türü `main_contractor` yazılır.

## Testler

- **Paketler (4-1b):** on bir hazır rolün elle yazılmış beklenen tablosu (dar roller §6'dan) gerçek paketlerle; her adım ve kuralda görevli rolün o adımda gereken kaydı görebildiği. 4-2a bunu beklemez.
- **Hesap (birim, 4-2a):** testin kendi uydurma tanımıyla, gerçek paket adı geçmeden: her kapsam, her yol ve her alan kuralı; iki rollü kişi; tanınmayan ve bozuk rol; hesap sahibi üyeliksiz, pasif, rollü; `definition` ve `manage_users` ayrı rollerde iken yönetici sayılmama; `grup.alan`, `bağlantı.ek_alan`; bulaşma: göstergeden gelen oran, yalnız sayan toplam, çözülemeyen bağımlılık; rol eklemek yetki azaltmaz.
- **Süzgeç (veri tabanı, satır güvenliği açık):** her kapsam ve yol; A'ya kesilmiş talepte B'nin kaynağı; silinmiş bağ ve silinmiş bağlı kayıt; ikinci adıma geçmeyen `via`; firması boş kişi ve kayıt; firması değişmiş kişinin eski kayıtları; başka proje.
- **Rol değişikliği:** beş niyet; eşzamanlı iki değişiklik; tekrar istek; on bir rolün her birini kaldırma; hedef rolü zaten taşıyan üye; tarafsız üye; sayısı aynı, kişileri farklı onay; pencere açıkken etkinleşen pasif üye; rastgele kimlikli tekrar istek, aynı anda gelen ikisi de (ikisi de başarı alır); ilgisiz ölü anahtar varken değişiklik. Yükseltme denemeleri, her biri "geri al" ile de: role yönetim yetkisi ekleme, yeni yönetim yetkili rol, kendi rolünü değiştirme, kendi rolünü bir listeye ekleme, kapsam genişletme, kopyalama, kaldırıp geri getirme, uygulama rolüyle doğrudan yazma; kilit beklerken rolü alınan yönetici; ters yamanın eski belgeyi vermesi; yarıda hata.
- **Kurulum:** 3c'nin API davranış testleri yeni işlem sırasıyla değişmeden geçer. Geçerli tanımı uygulama rolüyle doğrudan güncelleyen veri tabanı testleri (`db/tests/install-roles.test.ts`, `db/tests/helpers/install.ts`) yeni işlevi çağırır; anlamları ve beklentileri korunur, ret koşulları tablosunun her hücresi ayrı sınanır.
- **NDT raporu ve taşeron:** bütün kaynakları A'nınsa rapor ve dosya A'ya açılır; A'nın ve B'nin kaynağı varsa ikisi de raporu, dosyasını ve **yalnız kendi** satırını görür (61. karar; `whole` ile kapanan dosya ayrıca örnek tanımla sınanır: alan yanıtta, geçmişte ve dışa aktarmada yoktur, dosya adresi 404 verir); yalnız B'ninki olan rapor A'ya 404. Test paketinin dosyaları: sahibi açar, içinde yalnız kaynağı olan açamaz (66. karar). Kaynak başka firmaya geçince, silinince, rapordan çıkınca her üç sonuç yeniden denenir. NDT firması ve kalite mühendisi karışık raporun dosyasını açar. Rapordan öteki kaynağa, onun talebine ve WPS'ine geçilemez.
- **WPS ve PQR:** ana yüklenicinin belgesi iki taşerona da açık; A'nın belgesi B'ye 404 (bağlantı hücresi, seçme kutusu, arama, geçmiş, dışa aktarma ayrı ayrı); sahibi boş belge hiçbir taşerona açılmaz; sahibi değişince eski taşerondan kapanır; projede iki ana yüklenici tarafı varken de çalışır; NDT firması hiç görmez.
- **İzometri ve hat:** yalnız imalat, yalnız montaj, ikisi aynı firma, iki ayrı firma; kaynağı girilmemiş izometri açılır; verilmemiş izometri 404, ama kaynağın numarası okunur; hat iki yoldan da açılır, tek izometrisi başkasına verilince kapanır; hattın toplamları yanıtta yoktur; toplu verme tek işlemle geri alınır.
- **NDT firması:** kaynağın dönen alanları, motorun alanları dahil, elle yazılmış listeyle birebir aynıdır; kaynağa yeni alan ekleyen bir paketle de aynı kalır.
- **İki işi yapan firma:** aynı firmanın NDT rolündeki ve muayene rolündeki iki kişisi; biri talepteki kaynağı ve NDT için verilen kaynakçı testini, öteki yalnız atananı görür; NDT firmasına yanlışlıkla atanan kaynak ona rakibinin raporunu açmaz.
- **Bağdan geçen değer:** görünmeyen WPS'in numarasıyla süzme, sıralama ve arama boş sonuç verir; noktalı sütun boş döner (kanarya).
- **Atama (§7):** `assign` olmadan ret; atanabilir olmayan tür, atanabilir olmayan taraf türü ve başka projenin tarafı ret; kendisine atanmış kaydı başkasına atayamama; iki firmaya atama ve birinin ötekini görmemesi; bitirme, yeniden atama; atanmamış kayıt 404; atanan kaynakla açılanlar tablosunun her satırı, atanmamış kaynağın aynı türdeki kaydı kapalıyken; aynı WPS iki kaynağa bağlıyken birinin ataması bitince açık kalması; üçüncü adıma geçilmemesi; ikinci firması olan türde de çalışır; muayene noktası ya da dolu bir firma alanı tek başına işi açmaz.
- **Temizlik:** eşleme tablosunun 3. satırı; `app_role_removal` sayıları `app_definition_activate` ile aynı; 500 üyeli rolün taşınması 1 saniyenin altında.
- **Yarış:** üye çıkarma ve rol kapatma ile yazma (İş 4'te deneme rotasıyla); sürekli yazan kişinin çıkarılması (dört bağlantıdan art arda 200 ms'lik yazmalar sürerken en çok üç denemede ve 15 saniyede çıkar, sonraki yazması reddedilir; 4-4b'nin kilidiyle geçmiyordu, 4-4c ile geçer: karar 0018, `apps/api/src/projects/write-order.db.test.ts`); rol kaldırma ile davet kabulü, üyeye rol verme ve firma hesabından çıkarma (iki sıra); onay penceresi açıkken role üye katılması (`state_changed`).
- **Kilitlenme:** "Kilit sırası" tablosundaki her yol kendisiyle ve her kilit türünün bir temsilcisiyle, iki bağlantıdan ve iki başlangıç sırasıyla çalıştırılır; hiçbiri `40P01` vermez. Projeyi kilitleyen her yolun, proje satırını beklerken taraf, davet ve üye satırlarından hiçbirini tutmadığı ayrıca sınanır. Her rota türünün aldığı kilit ayrıca tek tek sınanır. 4-4b tabloyu var olan yollarla kurar, 4-5b kendi satırını ekler. İki kayıt yazan çiftler İş 5'tedir.
- **Var olan testlerden kırılacaklar.** 4-5a: `db/tests/definition-tables.test.ts` ("the project pointed at it": artık reddedildiği sınanır), `privileges.test.ts` (sütun listesi), `install-roles.test.ts`, `helpers/install.ts` ve onu kullananlar, `apps/api/src/projects/install/routes.test.ts` (`update "project"` beklentileri). 4-5b: `app_project_roles` sütunlarını sayan testler. 4-8: `step-decisions.test.ts`, `step-revocations.test.ts`, `integrity.test.ts`, `privileges.test.ts`, `column-privileges.test.ts` ve `helpers/seed.ts` (karar taşıyan satırlara rol yazılır, `step_point.party_id` güncellenemez). 4-3a, 4-3b ve 4-8: `people-parties.test.ts` (yabancı anahtar listesi). 4-3b: yeni tabloyu isteyen katalog, yalıtım ve kurulum sınıfı testleri. Hiçbir test silinmez, beklenti gevşetilmez.
- **Şema (4-1a):** her yeni kural için bozma testi, Python ve TypeScript aynı sonuç; `extend_roles` ile gelen `readonly_fields` ve `visible_fields`; `extend_record_types` ile gelen yol, `fields` olmadan da. Üç küme ayrı ayrı birleştirilip doğrulanır: `core`; `core` ve `welding`; üçü.

**Bozma testleri** (her biri en az bir testi düşürmelidir):

1. Tanınmayan rol okutur; iki rol tek torbada birleşir.
2. `via`'nın `party` alanı yok sayılır; `via` yazılandan bir adım fazla izlenir.
3. `shared` kapsam listesine ya da sahibin türüne bakmaz (üçüncü taraf bütün WPS'leri, taşeron ötekinin WPS'ini görür); sahibi boş kayıt ortak sayılır.
4. Kişinin firması boşken koşul düşer.
5. Toplam sayı süzgeçsiz hesaplanır.
6. Gizli alan `null` olarak kalır; gizli alanla sıralama kabul edilir.
7. Bulaşma `v.dep` haritasıyla yapılır.
8. NDT firması talebin `company` alanını değiştirir; muayene firması açtığı uygunsuzluğu devreder.
9. Görünmeyen kayda 403 döner.
10. Gizli bağlantı öbür uçtan listelenir; geçmişte görünmeyen kaydın anahtarı çıkar.
11. Yetki işleyiciden sonra sorulur; bildirimsiz ya da `project` bildirilmiş yeni rota eklenir.
12. Yazan rotada yetki kilitten sonra yenilenmez.
13. Yönetici kapsamı genişletir, `ai_spend` açar, kendi rolünü değiştirir; bunları "geri al" ile yapar.
14. `app_definition_activate` rol karşılaştırmasını yapmaz; uygulama rolüne sütun yetkisi geri verilir.
15. Kaldırma onay görevini aktarır, `editable_by`'ı boşaltır ya da muayene noktasını siler.
16. Yönetici, bir hesap sahibinin taşıdığı rolü kaldırarak onun satırını değiştirir.
17. Aradaki değişikliği silen geri alma kabul edilir; son yönetici rolü kaldırılır.
18. Yetki önbelleği proje kimliğiyle tutulur; motor koduna paket kimliği yazılır.
19. `created_party_id` bugünkü üyelikten hesaplanır; ikinci firma sütununu yazıcı işlev dışında bir yol yazar.
20. `app_install_set_definition` tanımı dolu projede çalışır ya da önceki bir işlemin yamasını kabul eder.
21. Rol kaldırma kapanmamış daveti (ayrıca yalnız süresi dolmuş olanı) geri çekmez; pasif üye kaldırmayı engeller.
22. Rol kaldırma pasif üyenin rolünü yerinde bırakır.
23. Kapı, `people` ya da `roles` rotasında da proje satırını `for share` ile kilitler.
24. "Kimse kalmıyor" uyarısı yönetim yetkili role bakmayı sürdürür.
25. Yönetici, sahibin yönetici davetini, davetin taşıdığı sıradan bir rolü kaldırarak düşürür.
26. `membership` satırları düzeyi olmayan üyeye döner; işlem listesi `created_at` ile sıralanır.
27. "İki taraf" kuralı yalnız `decided_party_id` karşılaştırır (tarafsız sahip geçer); tetikleyici kayıt satırını kilitlemez.
28. `app_definition_activate` iki rolün birden kaldırılmasını kabul eder; `confirmed` sayıları karşılaştırılmaz.
29. Taşerona bütün raporlar açılır; öteki taşeronun kaynak satırı listede kalır; `whole` yazılmış tanımda karışık raporun dosyası açılır ya da yalnız ilk kaynağa bakılır.
30. Bitmiş (`deleted_at` dolu) atama işi açmayı sürdürür; atama başka projenin ya da başka firmanın satırına bakar.
31. Atanan firma, kendisine atanmış işi başka firmaya atar; `assign` yerine `update` yetkisi yeterli sayılır.
32. `visible_fields` sonradan eklenen alanı gizlemez.
33. Hat, taşerona kaynağından açılır (verilmemiş izometrinin hattı görünür).
34. Tarafsız hesap sahibi işveren rolü alır; `needs_party` ile `app_role_check` ayrışır; tarafsız eski satır yetki verir.
35. Durum onayı `step_instance` yazmadan geçer; geri alma satırı onay listesindeki rolü ister; tarafsız `any` onayının türü boş kalır.
36. Kapanmış nokta değiştirilir; nokta onayı iki taraf kuralında sayılmaz.
37. `via` `scopes` listesine bakmaz (iki işi yapan firma).
38. Koşuldaki `is true` kaldırılır; iki adımlı yol tek birleştirmeyle yazılır; `record_change (operation_id)` dizini kaldırılır (hız testi düşer).
39. Bağdan geçen değer süzgeçte hedefin kapsamına bakmaz.
40. `visible_fields` motorun alanlarını açık bırakır.
41. `welding`, kaynağa bakan yolu kendi içinde taşır (yalnız iki paketle birleştirme düşer).
42. Okuyan rota rolleri ve sürümü iki sorguda okur; kayıt rotası arşivli projede yazar.
43. `attended` kişisiz yazılır; `state_history` başka kaydın ya da onaylanmamış adımın satırını gösterir.
44. `assigned` kapsam `field` yolunu sayar; iki yoldan birinin `whole` şartı ötekini kapatır.
45. İşlem listesi yalnız tek tek biçimle, bağdan sıralama satır başına yazılır (hız testi düşer).
46. Onay özeti niyeti, temel sürümü ya da geri alınan yamayı taşımaz.
47. Rol isteği ölçülmeden şemaya verilir ya da saatlik haktan önce denetlenir; şemanın `uniqueItems` denetimi her öğeyi her öğeyle karşılaştırır.
48. Etki sorusu kilit alır ya da onaylı isteğin hesabı kilidin içinde yapılır.
49. `canRevert` ve `ownerOnlyUndo` yetkiyi sormaz; geri almanın kilitsiz denetimi soran kişiyi sahip sayar.
50. Aynı kişinin aynı anda gelen rol istekleri sayılmaz ya da yer, ret ve hatada geri verilmez; geri dönüş önbelleği proje kimliğiyle tutulur.

## Parçalar ve sıra

Her parça ayrı dalda biter ve yazmayan bir ajana denetletilir. Proje sahibinin cevabını bekleyen tek parça 4-1b'dir ve hiçbir parça onu beklemez.

| Parça | İçerik | Beklediği | Göç |
| --- | --- | --- | --- |
| **4-0 Sahibin tarafı** | `app_role_needs_party`, `app_role_check`, `app_project_roles`, `app_people_level` ("Hesap sahibinin tarafı") | Yazılıyor | Var |
| **4-4b Yazma kilidi** | `runInProjectScope` içinde `for share` ve yeniden okuma; kilitlenme ve yarış testleri | Yazılıyor | |
| **4-4c Kilidin yük altındaki sınırları** | Kodlandı (karar 0018): proje başına sıralı danışma kilidi, bağlantı tutmadan bekleyen yazan, değişikliklere bağlantı payı. Dört kilit işlevi `0023` göçünde yeniden tanımlandı. 4-6'nın yazan rotaları paya kendiliğinden girer; etki ile onay aynı rota olduğu için etki sorusu da yer ister. İş 5'in ilk kayıt rotasından önce biter | 4-5b | Var |
| **4-5a Geçerli tanımı kim yazar** | `app_install_set_definition`, sütun yetkisinin geri alınması, kurulumun yeni sırası. Göç ile sunucu **birlikte** yayımlanır: eski sunucu yeni şemada paket kuramaz | Yazılıyor | Var |
| **4-1a Şema ve doğrulayıcı** | Aşağıda | Yok | |
| **4-8 Onay satırı** | §16'nın tamamı, `app_party_update` | Yok | Var |
| **4-2a Yetki hesabı** | `compileAccess`, `effectiveAccess`, izdüşüm (motor alanları, bağdan geçen değer), yazma denetimi; uydurma tanımla | 4-1a | |
| **4-2b Rol değişikliğinin hesabı** | Beş niyetten yama, `accessDiff`, `isRestrictedRole`, kopyalama ve kaldırma kuralları; veri tabanı ve HTTP bilmez | 4-2a | |
| **4-3a Süzgeç** | `row-filter.ts` (kayıt listesi, iki aşamalı işlem listesi; `via`, `shared`, `whole`, bağdan geçen değer); iki sütun, `record_change (operation_id)` dizini, `app_party_update`; kanarya; **§8'deki hız ölçütü** | 4-2a, 4-8 | Var |
| **4-3b Atama tablosu** | `record_assignment` (`0024`), süzgecin atama yolu, atama yetkisinin hesabı ve kime söylendiği (§7, "4-3b'nin yazdığı"), hız ölçütü; uç nokta ve toplu atama İş 5'te, ekranı İş 6'da | 4-3a | Var |
| **4-4a Uç nokta kapısı** | `projectRoute.access` ve `params`, on bir rotanın bildirimi, tanımsız ve arşivli proje, rota tablosu testi, önbellek; `app_project_access`'e sürüm sütunu | 4-2a, 4-4b | Var |
| **4-5b Rol değişikliği, veri tabanı** | `app_definition_lock`, `app_role_removal`, `app_definition_activate`, kapalı yardımcılar, `admin` sütunu ve `sole_manager` ölçütü | 4-0, 4-5a | Var |
| **4-6 Rol değişikliği, sunucu** | Uç noktalar, etki ve onay, korumalar, geri alma | 4-2b, 4-4a, 4-5b | |
| **4-7 Ekran ve birleştirme** | Ortak web dosyaları, "Roller" ekranı, `leavesNoManager` ölçütü, uçtan uca test, dokümanlar. **Yazıldı**; kararları §15'te. Chrome'da ölçülen (üç hazır paket): proje sayfasından geçiş 0,2 ile 0,35, doğrudan açılış 0,15, etki 0,25 ile 0,35, kutuları değişmiş kopyanın etkisi 0,5 ile 0,8 (iki soru), kayıt 0,4 ile 0,6 saniye | 4-6 (sahte cevapla daha önce başlayabilir) | |
| **4-1b Paketler** | Aşağıda ve karar 0020. **Yazıldı** (23 Aralık 2026) | 4-2a, 5-0; cevaplar geldi | |

**4-1a'nın kapsamı** (`schema/`, `libs/definition/`, `tools/`, `docs/03`; paketlere dokunmaz):

- Rol: `readonly_fields`, `visible_fields`, dört yol biçimi (§5); `party_scope: "assigned"`; `assign` eylemi; tanımda `package` isteğe bağlı. `role_extension` ilk ikisini de taşır; `visible_fields` birleşim kuralı (§5).
- Kayıt türü: `party_access` (`field`, `via`, `shared`, `assignable`), `via` öğesinde `link` (1 ya da 2 adım), `party` ya da `assigned`, zorunlu `scopes`, isteğe bağlı `whole` (§6).
- `record_type_extension`: `fields` isteğe bağlı, `party_access.via`; ikisinden en az biri. Birleştirmede eklenen `via` öğesine `module` yazılır.
- Doğrulayıcı: yoldaki tür, bağlantı ve firma alanları vardır ve doğru türdedir; adımlar birbirini izler; `assigned: true` yalnız `["assigned"]`; `assignable` olmayan türde `assign` hatadır; `assigned: true` yazan `via` ve `whole` yolunun vardığı tür `assignable` taşır (yoksa hiç açılmayacak bir yol, yol sayılırdı); `whole` içinde de `party` ile `assigned`'dan tam biri vardır, `link` ve `party` denetimi `via` ile aynıdır, alanlar türündür; `party_access.field` firma tipindedir ve `party_field`'dan farklıdır; `shared` için `party_field` zorunludur; `scopes`, `owner_kinds`, `assignable` boş olamaz; zorunlu ve varsayılansız alan, `create` yetkisi olan role gizli ya da salt okunur olamaz (`visible_fields` dışında bırakmak da gizlemektir); üç alan listesinin yolları vardır; `read` olmadan öteki eylem hatadır; anahtar ve firma alanı gizlenemez. Sahiplik denetimi `via` ve `whole` içini de izler.
- Üç alan listesi grup yollarını ve motor alanlarını da tanır; motor alanının sahibi §5'teki gibi bulunur (bugünkü `hidden_field_problems` yalnız düz alanlara bakar). `visible_fields` içinde yazılı, ama gizli bir alandan hesaplandığı için bulaşmayla gizlenen alan söylenir: "görünür yazılmış, ama gizli şu alandan hesaplanıyor."
- Şemada `party` ya da `assigned` için `oneOf`, "`fields` ya da `party_access`" için `anyOf` kullanılır; TypeScript şema doğrulayıcısı `dependentRequired` ve `patternProperties` bilmez.
- `role_scope_undefined` ayrı bir işlev olarak yazıldı ve 4-1b'de olağan doğrulamaya bağlandı; `--role-scopes` ve `roleScopes` seçeneği kalktı.
- `visibilityDependencies`; üretilen tipler; Python ve TypeScript aynı sonuç; üç kümenin ayrı ayrı doğrulanması. Kilitli paketler değişmeden geçerli kalır.

**4-1b'nin içeriği.** Cevaplar geldi; ayrıntı, beklenen tablolar, testler ve sürümler karar 0020'dedir. `core` ve `welding` 1.1.0, `piping` 1.2.0 olur (1.1.0 sıralı kaynakçıyla önce çıktı, karar 0019) ve `pnpm packages:lock` çalıştırılır. Flanşlı ve dişli bağlantılar ile tork ayrı parçadır (4-1c, `piping` 1.7.0; araya kaynakçı sıralarının ayrı sütunları girer, 5-0b, 1.3.0). `role_scope_undefined` bu parçada açılır.

| Paket | Değişen |
| --- | --- |
| `core` | `third_party` kapsamı `assigned`; `staff` için `party_field`; `analysis` modülü, arşivi zaten okuyan yedi role (`project_manager`, `qc_engineer`, `qc_inspector`, `welding_engineer`, `construction_engineer`, `client_qc`, `read_only`) |
| `welding` | `wps` ve `pqr`: zorunlu `owner`, `party_field`, `shared`, **tabloda sütunu**; kaynakçı testinden geçen atama yolları (§7 tablosu); `qualification` için `welder` üstünden taşeron yolu, taşerona okuma ve `wpqt` modülü; taşerona `pqr` okuma; `wpqt_request` içinde NDT firması alanı, `wpqt_plan_form` içinde de, `assignable`, `assign` (`qc_engineer`, `project_manager`); `wpqt_result` için `party_field: "lab"`; NDT firmasına `wpqt_coupon` (testin firması üstünden) ve `ncr` okuma; muayene firmasında `welder` için `visible_fields` |
| `piping` | `isometric` için iki taşeron alanı, formda ve tabloda sütunları; `isometrics` modülü taşerona; `line` yolları, taşeronda gizli toplamlar; `weld` ve `test_package` için `assignable` ve `assign` (`qc_engineer`, `project_manager`); kaynaktan geçen dört yol (`wps`, `pqr`, `welder`, `qualification`) `extend_record_types` ile; `ndt_report` ve `tp_document` yolları ve `whole`; NDT firmasının `weld_log` modülü ve `visible_fields` listesi, talepte `update` yetkisinin kalkması; `third_party` rolünden `ndt_request` yetkisinin çıkması; `request_date` listesine `project_manager` |
| Cevaplardan gelen | Karar 0020 §1 ile §8 |

Değişiklik `packages/_build` çıktısını, `tools/break_tests.py` beklentilerini, `docs/03` ve `docs/06` örneklerini de etkiler. Kurulu projeler eski sürümle kalır (Bilinen sınırlar).

**Sıra:**

1. Yazılıyor: 4-0, 4-4b, 4-5a. 4-1a ve 4-8 de başladı.
2. 4-1a bitince 4-2a; 4-0 ve 4-5a bitince 4-5b.
3. 4-2a bitince aynı anda 4-2b, 4-3a (4-8 de bitmişse), 4-4a (4-4b de bitmişse); cevaplar geldiyse 4-1b.
4. 4-3b, 4-6; sonra 4-7. 4-4c, 4-5b ile aynı kilit işlevlerine dokunduğu için ondan sonra, İş 5'ten önce.

En uzun zincir: 4-1a, 4-2a, 4-2b, 4-6, 4-7.

Göç numarası dalda sıradaki boş numaradır; araya başka göç girdiyse birleştirmeden önce yeniden adlandırılır, ana dala girmiş göç yeniden adlandırılmaz. Numarası değişen göçü almış bir veri tabanında çalıştırıcı durur, bu yüzden dallar ortak geliştirme veri tabanına göç uygulamaz. Aynı işlevi yeniden yazan parçalar aynı anda yazılmaz (§14): `app_party_update` 4-8, 4-3a, 4-3b sırasıyla; `app_project_roles` 4-0, 4-5b sırasıyla. `db/tests/helpers/exposure.ts`, `db/tests/membership-inactive.test.ts`, `db/tests/privileges.test.ts` ve `db/migrations/README.md` ortak dosyalardır: her parça yalnız kendi satırına dokunur, ikinci birleşen çakışmayı çözer.

**Güncellenecek dokümanlar:** `docs/01` satır 81 ile 92, `docs/03`, `docs/04`, `docs/05` (İş 4 ve 5 ölçütleri), karar 0011 §4 (kilit tablosu), "Sonradan karara bağlananlar" 6 ve "Açık kalan", 0012 §5, §6 ve §9, 0013 §3 ve "Bilinen sınırlar", `db/migrations/README.md` (`QK015`, geçerli tanımı yazan iki işlev, `app_party_update` listesi, `record_assignment`), `docs/sozluk.md` (iş atama), `CLAUDE.md`, `account-owner.ts` yorumu.

## Deneme senaryosu (proje sahibine)

İş 4 bittiğinde görebileceğiniz şey **Roller** ekranıdır. Taşeronun başka firmanın kaynağını görmediğini ancak kayıt tablosu gelince (İş 5 ve 6) deneyebilirsiniz.

1. Yeni bir deneme projesi açın, projenin menüsünde "Roller"e basın. (İlk rol değişikliğinden sonra bu projede paket kurulumu geri alınamaz.)
2. "İnspektör"ü seçip "Kopyala"ya basın. Adını "Gece vardiyası inspektörü" yapın, "Görünen bütün tablolarda" satırındaki "Dışa aktarma" kutusuna bir kez basıp kapatın, "Kaydet"e basın; çıkan özeti okuyup onaylayın.
3. Üstteki "Son değişiklik" satırında "Geri al"a basın: yeni rol kalkmalı.
4. Rolü 2. adımdaki gibi yeniden açın ve uydurma bir kişiye verin:
   1. "Projeye dön", sonra "Kişiler". En altta "Taraf ekle"ye basın: adı "Deneme Yüklenici", türü "Ana yüklenici".
   2. Yukarıda "Davet et"e basın. Uydurma bir e-posta yazın (örneğin `inspektor@ornek.test`; program e-posta göndermez), tarafı seçin, "Gece vardiyası inspektörü"nü işaretleyin, "Davet oluştur"a basın. Çıkan bağlantıyı "Kopyala" ile alın; bir daha gösterilmez.
   3. Tarayıcıda gizli pencere açın (Chrome'da Ctrl+Shift+N) ve bağlantıyı oraya yapıştırın. "Hesap oluştur"a basıp **aynı e-postayla** kaydolun, sonra "Daveti kabul et"e basın. Bu pencereyi açık bırakın.
   4. Kendi pencerenizde "Projeye dön", "Roller". Rolün altında "1 kişi" yazmalı. Rolü açıp "Rolü kaldır"a basın: o kişinin hangi role geçeceği sorulmalı. "İnspektör"ü seçin, özeti okuyup onaylayın.
5. "Kalite mühendisi" rolünü açın: "Rolü kaldır" kapalı olmalı ve nedeni yazmalı. "Kaldırılmasını engelleyen görevler"e basınca hangi adımlarda görevli olduğu görünmeli.
6. "Projeye dön", "Kişiler". Uydurma kişinin satırında "Rol ve tarafı değiştir"e basın, "Proje yöneticisi"ni işaretleyip kaydedin. Gizli pencerede sayfayı yenileyin, "Roller"e basın ve "Proje yöneticisi"ni açın: rol kilitli görünmeli ve nedenini yazmalı.

## Gerekçe

- Saf hesap, tek SQL üreticisi ve `RecordGrant`, "her yerde aynı kural"ı sözle değil yapıyla sağlar.
- Firma yolu açık yazılmak zorunda olduğu için yeni bir kayıt türü sessizce herkese açılamaz.
- Değişikliğin sonucuna bakmak, bugün akla gelmeyen yükseltme yollarını da kapatır.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Firma kapsamını satır güvenliğiyle uygulamak | İkinci yetki katmanı olurdu (kural 6); toplanan değer ve benzersizlik bütün satırları ister |
| Birden çok rolde en kısıtlayıcıyı almak | Rol eklemek yetki azaltırdı |
| Yetkiyi oturuma yazmak | Değişiklik yeniden girişe kadar geçmezdi |
| Ekranın yama göndermesi, iki değişikliği birleştirmek | Tanımın her yeri açılırdı; toplamı kimsenin istemediği bir yetki verebilir |
| Kaydın kendi firmaları (sahibi, işi alan) için ayrı tablo | Bugün en çok iki firma alanı var; iki sütun yeter ve ölçümde hızlı. Atama bundan ayrıdır: kimin, ne zaman yaptığı önemlidir ve birden çok olabilir, bu yüzden kendi tablosundadır (§7) |
| İş, muayene çağrısıyla kendiliğinden atanmış sayılsın | Proje sahibi atamayı yetkili bir kişinin açıkça yapmasını istedi. Ayrıca unutulan çağrı işi görünmez yapardı ve Faz 2 beklenirdi |
| Kayıttaki "Muayene firması" sütunu dolunca atanmış sayılsın | Aynı söz. Ayrıca kayıtta `update` yetkisi olan herkes, yükleme ya da yapıştırmayla bilmeden iş atamış olurdu; NDT talebinde ikinci firma sütunu zaten doludur |
| Görevden ya da muayene planından çıkarmak | İkisi de kendiliğinden atamadır; görev firmaya atanamaz, plan iki muayene firmasını ayırt edemez |
| Muayene firmasının işi kendi içinde kişilere dağıtması | İstenmedi (38. karar) |
| NDT raporunu taşerona bütünüyle kapatmak | 43. karar: açılacak |
| Karışık raporun dosyasını da açmak | 41. kararla çelişir; proje sahibine ayrıca soruldu, cevaba kadar kapalı |
| Sahibi yazılmamış WPS'i ana yüklenicinin saymak | Yazmayı unutmak bir taşeronun belgesini hepsine açardı (§6) |
| Hatta ayrıca taşeron yazmak | Bir hatta birden çok taşeron olabilir; izometriyle ayrışırdı (§6) |
| İzometrinin taşeronunu kaynaklardan kendiliğinden bulmak | Kaynak girilmeden önce de görünmesi istendi (41. karar); ekran yalnız öneri gösterir |
| NDT firmasından gizlenecek alanları saymak | Sonradan eklenen alan açık kalırdı; görünecekler sayılır (§5) |
| Durum onayını `state_history` satırında tutmak | Tablo yalnız eklenir; bekleyen onay, ret ve geri alma için `step_instance` kurallarının bir kopyası yazılırdı (§16) |
| Eşlemede görünmeyen bağlantıyı reddetmek | Montaj taşeronu hiçbir saha kaynağını Excel'le güncelleyemezdi (§6) |
| Tamir kaynağını kendiliğinden atamak | 38. karar kendiliğinden atamayı istemiyor; ekran önerir (§7) |
| Geri almada kişileri de döndürmek | Kişi başına liste, iki yönlü SQL denetimi ve atlananlar raporu gerektirirdi; kabul ölçütü istemiyor |
| Kişi düzeyini ve "verilebilir mi" sorusunu TypeScript'te hesaplamak | İki ölçüt ayrışırdı; işlevler kilit altında yine kendileri sormak zorundadır (karar 0013, O3) |
| Kurulumu ve rol değişikliğini tek işleve koymak | "Ölü rol kalmasın" denetimi, rolleri henüz boşalmamış geri almayı kilitlerdi |

## Bu işte olmayanlar

Kayıt uç noktaları ve atamanın uç noktası (İş 5); atanan işi firma içinde kişilere dağıtma; adım yetkisinin uygulanması ve düzenlenmesi, göstergelerde kapsam (Faz 2); bakiye (Faz 3); tanımın öteki parçalarının düzenlenmesi; kişiye özel istisna; kurulu projeye yeni paket sürümü.

## Bilinen sınırlar

- "Yalnız son değişiklik geri alınır" kuralı veri tabanında yama satırına bakar ve satırı uygulama yazar: hatalı bir sunucu, sonucu geçerli sürüm olan uydurma bir `applied` yama ekleyip onu "geri alarak" daha eskiye dönebilir (denendi). Yetki kazandırmaz: aynı yetki denetiminden geçer ve aynı sonuç olağan bir değişiklikle de yazılabilirdi.
- Üyenin satırında tanımda artık olmayan eski bir rol anahtarı kalmışsa ve aynı kimlikle sıradan bir rol açılırsa, o üye rolü kendiliğinden kazanır (denendi; yönetim yetkili rolü yönetici böyle de veremez). Bugün ulaşılmaz: kaldırma eski anahtar bırakmaz ve yeni rolün kimliğini **sunucu rastgele üretir**; kimlik hiçbir zaman istekten alınmaz (4-6).
- Bir alanı gizleyen ikinci bir rol eklenince kişi o alanı görmeyi sürdürür, ama onunla süzemez ve sıralayamaz olabilir (§9). Rol eklemenin azalttığı tek şey budur.
- `parent` bağını yazmanın olağan alan yazma sayılıp sayılmayacağı İş 5'te karara bağlanır; bugün `update` yetkisi olan yazar.
- `visible_fields` içinde adım alanı, "kimde" alanı ya da bunlardan hesaplanan bir alan yazılı, durum alanı yazılı değilse o alan gizli kalır; doğrulayıcı bunu bugün söylemez.
- `app_definition_activate`, geri alma sürümünün belgesini eski sürümünkiyle karşılaştırmaz; aynı olmasını sunucu sağlar ve sınar (4-6). Farklı bir belge de aynı yetki denetiminden geçer: yönetici, yönetim yetkisini böyle de veremez.
- `app_install_set_definition` önceki tanımdan kalan rolü arar, kalan açık daveti aramaz. Bugün oluşamaz: projede davet varken kurulum geri alınamaz. Oluşsaydı da davet kabul edilirken davet edenin yetkisi ve rol yeni tanıma göre yeniden denetlenir.
- **Kurulu projeler eski tanımla kalır:** yeni kurallar onları geçersiz sayar, rol değişikliği yapılamaz, dar roller eksik görür, `third_party` ise `all` kapsamıyla **geniş görmeyi sürdürür**. Bugün yalnız deneme projesi olduğu varsayıldı; 4-1b ilk gerçek kullanıcıdan önce bitmelidir. **Sınandı** (4-1b, `earlier-version.db.test.ts`): 1.0.0 ile kurulu proje ve "Roller" sayfası açılır; her rol değişikliği, ilgisiz bir ad değişikliği de, 409 `definition_outdated` alır ve hiçbir şey yazılmaz. Ekran bunu önceden bilir (`GET .../roles` içinde `outdated`), kutuları kapatır ve yeni proje açmayı söyler. Kod yalnız ret yolunda sorulur (`apps/api/src/projects/roles/outdated.ts`): değişiklik reddedildiyse ve değişiklikten **önceki** tanım da kuralları geçmiyorsa. Geçerli tanımda kişinin kendi hatası `role_rejected` olarak kalır; kaydı, daveti ve tarafı yoksa kurulum geri alınıp bugünkü sürümle yapılabilir.
- **On bir hazır rolün dokuzu kaldırılamaz** (sayıldı): `project_manager` tek yönetici rolüdür; `qc_engineer`, `welding_engineer`, `construction_engineer`, `ndt_contractor`, `client_qc`, `qc_inspector`, `client_commissioning` bir listede tek başınadır; `third_party` yalnız muayene noktası taşır. Adım görevleri düzenlenebilir olunca (Faz 2) çözülür. Kimseye verilmeyen rolün zararı yoktur.
- Sonradan eklenen alan, onu okuyan her role açılır (§2). Alan ekleme ekranı gelince alana "hassas" işareti o işte değerlendirilir.
- **Silme işlemi, işlem listesinde görünmez** (4-3a; **5-1b'de kapandı**, karar 0019 §8: `delete` yetkisi ve kapsamı olan görür): listede görünen kayıt silinmemiş kayıttır. "Silinenler" listesi `delete` ister (§4); silmeyi bu yetkiyi taşıyana göstermek İş 5'in kararıdır. O güne kadar silmenin geri alınması bu listeden değil çöpten yapılır. Hesap sahibi de göremez. Kapanışı İş 5'in kabul ölçütüdür (`docs/05`).
- **İşlem listesi, gizli alanın değiştiği anı ve değiştireni söyler** (4-3a denetimi, O3; **5-1b'de kapandı**, karar 0019 §7, §8): liste "görünen bir kayıt değişti mi" diye bakar, hangi alanın değiştiğine bakmaz. Yalnız gizli bir alanı değiştiren işlem de zamanı, `actorId` değeri ve kayıt sayısıyla çıkar: kaynak tarihi kapalı olan NDT firması, tarihin ne zaman ve kim tarafından girildiğini öğrenirdi. Bugün listeyi kullanan rota yoktur, sızıntı yaşanamaz. Kapanışı ilk kayıt rotasından önce, İş 5'in kabul ölçütüdür: yalnız en az bir görünen alanı (ya da görünen bağı) değişen işlem sayılır ve dar role `actorId` ham verilmez (`docs/05`). Sorguya eklenmesi, bağın ve alanın `record_change.path` içinde nasıl yazıldığını ister; onu İş 5 sabitler.
- Değeri bağ olan toplam (`person.last_doc` gibi) `record_link` içinde durmaz; onun üzerinden süzme ve sıralama bugün reddedilir (`queryPath` boş döner, cevap `unknown_field`): sorulsaydı "boş olanlar" süzgeci bütün satırları verirdi. Hazır paketlerde böyle tek sütun vardır, spool listesindeki `test_package`; gösterilir, ama onunla süzülmez ve sıralanmaz, görünümün süzgeçleri arasında değildir. Bağlı değerin nerede saklanacağını İş 5 söyler, süzgece o zaman eklenir.
- Çoklu bağda sıra sorulmadan sıralanınca satırın en küçük değeri alınır ve metin olarak karşılaştırılır.
- Benzersizlik hatası ve otomatik numaradaki boşluklar, görünmeyen kayıtların varlığını belli eder.
- Kaydın firması değişince eski firma kaydı göremez olur.
- Firması yazılmamış ve başka firmadan personel dar role görünmez; taşeron, ana yüklenicinin açtığı punch'ta "açan kişi"yi göremez.
- NDT firmasına kapalı alanlardan bulaşma, talepteki "raporlanan kaynak sayısı"nı (`ndt_request.reported_count`) da NDT firmasından gizler, çünkü kaynağın gizlenen sonucundan sayılır. Bilerek böyledir: sayı, aynı kaynağa başka firmanın verdiği sonucu da içerebilir. Firma ilerlemesini kendi raporlarından görür.
- Yedekten geri yükleme (İş 9) tanımı geçerli yapmak için kendi dar işlevini getirir: uygulama rolü sütunu artık yazamaz, buradaki iki işlev de ona uymaz.
- Karışık NDT raporunun dosyasında taşeronlar birbirinin sonucunu görür (61. karar). NDT firması her taşerona ayrı rapor keserse bu olmaz.
- Rapordan sonradan çıkarılan kaynağın sonucu eski dosyada durabilir: "bütün kaynaklar kendisinin mi" sorusu canlı bağlara bakar. Raporu düzelten NDT firması dosyayı da yeniler.
- Kendi kaynağı bulunan, ama sahibi olmadığı test paketini taşeron görmez; o paketteki öteki punch'ları ana yüklenici söyler.
- Aynı firma hem NDT hem muayene yapıyorsa, muayene rolündeki kişisi firmasının kendi yazdığı NDT raporlarını atama olmadan da görür.
- Bir firmanın iki dar rolünü birden taşıyan kişinin listesi tek izinliden yavaştır; sınırı 1.200 ms'dir (§8). Atamalarla (4-3b) listesi yüklü makinede en çok 871 ms sürdü. **İşlem listesi sınırı biraz aşıyor:** 102.000 kayıt gören böyle bir kişide görece sakin makinede 1.272 ms, yüklüde yaklaşık 1,7 saniye. Hazır rollerle bu, aynı firmanın hem büyük NDT işini yapması hem 30.000 kaynağa atanması ve iki işi tek kişinin yürütmesi demektir.
- **Yedekten yükleme sırası (İş 9).** "İki taraf" tetikleyicisi yüklemede de çalışır. Ana yüklenici adına onay, geri alma, sonra işveren adına onay geçerli bir geçmiştir, ama satırlar başka sırayla yüklenince `QK015` alır (denendi). Nokta onaylandıktan sonra denemesi reddedilmiş geçmiş de geçerlidir, ama nokta denemesinden önce yazılırsa `23503`, reddedilmiş denemeden sonra yazılırsa `QK016` alır. Sıra bu yüzden şudur: deneme önce `submitted` olarak eklenir, sonra noktaları, en son denemenin kararı güncellemeyle (`UPDATE`) yazılır; geri alma satırı da noktalardan sonra eklenir. Denemeler arasında kararlar ve nokta onayları karar zamanı sırasıyla yazılır; eşit zamanda geri alma öndedir.
- Muayene firması, tamir kaynağı ayrıca atanana kadar tamiri görmez; ekran yalnız önerir.
- Bir izometride en çok iki taşeron vardır (imalat, montaj). Üçüncü taşeronun kaynağı görünür, izometrisi görünmez. Gerekirse atama tablosu taşeronları da taşıyacak biçimde genişletilir.
- İzometrideki toplam sayılar öteki taşeronun kaynaklarını da içerir.
- Atanan kaynağın kaynakçısının bütün yeterlilikleri açılır; hangisinin o kaynağı kapsadığını program bu işte ayırt etmez.
- Kayıt yazan rota hesap satırını kilitlemez: sahipliği o anda kaldırılan ya da firma hesabı o anda askıya alınan kişinin süren tek yazması bitebilir, sonraki istek reddedilir. Rolle yazan kişinin üyeliği değişirken bu açık yoktur, çünkü o yol proje satırını kilitler.
- Bir rol sonradan yönetim yetkili yapılırsa, proje yöneticisinin o rolle açtığı davetler kabulde `invitation_outdated` verir (davet edenin düzeyi kabulde yeniden sorulur); hesap sahibi yeniden davet eder. Etki penceresi role ait davet sayısını gösterir.
- Kaldırılmış rolün kimliği, adresi gizlenmiş ve kapanmış davet satırlarında kalır (satırlar donuktur). Yetki veremez.
- Rol değişikliğinin yaklaşık 200 ms'lik eşzamanlı hesabı açık işlemde, ama kilitten önce çalışır. Karar 0011 §4'ten bilinçli sapmadır: tanım kapsam açılmadan okunamaz. İstek sınırı korur. Hesap onaylı istekte yeniden yapılır: sunucu, etki isteğinde bulduğunu saklamaz ve istemciden almaz. Ölçülen (üç hazır paket, 22 Aralık 2026): etki 0,14 ile 0,25, uygulama 0,35 ile 0,53, geri alma 0,2 ile 0,4 saniye; 500 üyeli rolün taşınması 0,27 ile 0,33 saniye.
- `no_definition_editor` kaldırmada ve açılan rolün geri alınmasında etki penceresinde söylenir; bir rolün **yetkisi** daraltılınca ancak onaydan sonra, ret olarak çıkar (yazılan bir şey kalmaz). Önceden söylemek, veri tabanındaki ölçütü sunucuda ikinci kez yazmak olurdu.
- `copy` niyeti yetki taşımaz. "Kopyala, kutuları değiştir, bir kez kaydet" bu yüzden `create` ile yapılır: ekran kaynağın yetkilerini, yazma listelerini (`editable_fields`) ve gördüğü gizli başlayan alanları (`open_fields`) yollar. `create`, kopyadan farklı olarak rolü kişi alanlarının seçilebilir rol listelerine eklemez (hazır paketlerde böyle tek liste vardır); ekran kaydetmeden önce söyler (§15, "Ekranın kararları").
- Etki ve onay isteklerinin hesabı kapsamın içinde, yani açık bir bağlantıda yapılır. İki sınır bunun başka firmayı durdurmasını önler ve biri ötekinin yerine geçmez. Bir kişinin üç istek sınırı (`atOnce`) en önde, biçim denetiminden ve saatlik haktan önce sorulur: işlemciyi korur, reddettiği istek haktan düşmez. Değişikliklerin bağlantı payı (karar 0018 §3) kapsamdan hemen önce sorulur: bağlantıları korur, kişi ve proje başına aynı anda tek değişiklik çalıştırır. Pay geldiğinde hak çoktan düşmüştür; yer gelmeyip 503 alan istek hakkı geri almaz. İkisinin cevabı aynıdır (503 `service_busy`, `Retry-After`).
- Bağlantı alanının yazılabilirliği (`writable`, `checkUpdate`) hedef türe bakmaz: hedefi okumayan rolde de alan açık sayılır, ama seçme kutusu boş kalır (`access.reference` yoktur) ve görünmeyen hedefe bağ kurulmaz (§11). Bağı yazan yol hedefi ayrıca sorar (İş 5). Rol ekranı bu yüzden bağlantıda "Değiştirme"yi ancak rol hedef türde `read` taşıyorsa açık gösterir; türün modülü gerekmez. Taşımıyorsa kutu işaretsiz ve kapalıdır, kayıtlı yetkiye dokunulmaz: yetki kayıtlıysa yanındaki yazı bunu ve hangi tablo görünür olunca işleyeceğini söyler, rol `editable_by` listesinden de düşmez. Hazır paketlerde örneği "Üçüncü taraf muayene" için uygunsuzluktaki "Hat"tır (65. karardan beri "İzometri" açıktır: rol, atanan kaynağın izometrisini görür).
- Etki sorusu veri tabanında kilit beklemez, ama aynı rotada olduğu için payda sırasını bekler: projede bir değişiklik kilit beklerken sorulan etki, aynı sunucuda ondan sonra gelir.
- Projenin 24 saatlik 50 rol değişikliği hakkı ortaktır: bir yönetici hepsini tek başına bitirebilir ve hesap sahibi o gün yeni bir değişiklik yapamaz. Son değişikliği geri almak ve yöneticiyi projeden çıkarmak açık kalır.
- Rol değişikliğinin süresi (hedef 1 saniye) olağan test koşusunda yalnız kaba bir sınırla (8 saniye) denetlenir ve yazdırılır; hedefe karşı ölçüm boş bir makinede elle yapılır: `ROLE_SPEED=1` ile `ready-roles.db.test.ts`. Kilidin kısa kaldığı süreyle değil, deyimlerin sırasıyla sınanır (`order.db.test.ts`).
- Sürekli yazan bir kişinin üst üste binen kilitleri, onu çıkarma isteğini 5 saniyede 503'e düşürebiliyordu; 4-4c ile kapandı (karar 0018).
- Yönetici, sonradan eklenecek alana kendisi erişemediği bir türü kutularını değiştirerek kopyalayamaz: ret, eksik yetkiyi adıyla sayar, ama bunu kapatan bir kutu yoktur. Kutulara dokunmadan kopyalayabilir ya da hesap sahibi yapar.
- Rol ekranı bir alanın, gizlenen başka bir alandan hesaplandığı için gizli olduğunu kutuda göstermez: cevapta bu bilgi yoktur. Altındaki not söyler ve kaydetmeden önceki özet hepsini sayar.
- Kaydedilmemiş rol değişikliği başka sayfaya geçince kaybolur.
- Veri döndüren bir rota `project` ya da `records` bildirilirse gerekçeyi insan yazar; yanlışı kanarya ve denetçi görür.

## Proje sahibinin verdiği iş kararları

22 Aralık 2026. Numaralar `docs/acik-kararlar.md` içindekilerdir.

| Karar | Sonuç | Yeri |
| --- | --- | --- |
| 38. Muayene firmasına işi kim atar | Projenin yetkili kalite ekibi, açıkça; atanmayan iş görünmez; firma içi dağıtım yok | §7 |
| 39. Atanan kaynakla açılanlar | Weld Log bilgisi, WPS, PQR, kaynakçı belgesi, NDT raporu; yalnız o işin | §7 |
| 40. WPS ve PQR'ın sahibi | Ana yüklenicininki bütün taşeronlara, taşeronunki yalnız kendisine açık | §6 |
| 41. Taşeron ve öteki taşeronların işi | İzometriye taşeron yazılır; yalnız verileni görür | §6 |
| 42. NDT firması | Yalnız kendi talepleri; kaynaktan sayılı alanlar | §5, §6 |
| 43. Taşeron ve NDT raporu | Açar; karışık raporda dosya cevaba kadar kapalı | §6 |
| 44. Rolü olmayan hesap sahibi | Görür, yönetir; kayıt değiştirmek için önce kendine rol verir | §2 |
| 45. Sahibin tarafı | Taraf isteyen rolde seçmek zorunda | "Hesap sahibinin tarafı" |
| 46. Taşeron değişince geçmiş | Yeni taşeron hepsini görür; eski firmanın kişileri "başka firmadan bir kişi" | §9 |

NDT firmasına **bütün** talepler açılamaz: kapsam rolün bütün eylemlerine uygulanır ve `all` ona rakibinin raporunu değiştirme yetkisi verirdi. İstenirse yalnız okuyan ikinci bir rol açılır; §2'deki birleşim kuralı bunu destekler.

## Cevaplanan son sorular

23 Aralık 2026. Cevaplar 1: açılsın (61), 2: evet (62), 3: ana yüklenicinin kaynak mühendisi (63), 4: evet (64), 5: ikisi de (65), 6: tamamını (66). Uygulaması karar 0020'dedir. Aşağıdaki tablo soruların sorulduğu günkü halidir; bu belgede "Açık kalan sorular" diye geçen yer burasıdır.
| Soru | Cevaba kadar | Başka cevapta pakette değişen |
| --- | --- | --- |
| 1. Karışık NDT raporunun dosyası taşerona | Kapalı | `ndt_report`, taşeron yolundan `whole` kalkar |
| 2. İki firmanın WPS'i aynı numarayı taşıyabilir mi | Hayır: numara projede tektir | `wps` ve `pqr` anahtarına `owner` eklenir. İş 5 anahtarda taraf alanını destekler: benzersizlik tarafın değişmeyen `key` değeriyle, görünen metin adıyla. İş 8 eşleştirmede "Sahibi" sütununu ister |
| 3. Taşeronun kendi WPS'ini kim girer | Ana yüklenicinin kaynak mühendisi | Taşerona `wps` ve `pqr` için `create`, `update`; `owner` kendi firması olarak yazılır |
| 4. Montaj taşeronu, başkasının atölyede yaptığı spool'u görsün mü | Hayır (41. karar) | `spool` için `iso`, `erection_company` yolu; kaynakları yine kapalı |
| 5. Muayene firması karışık raporun dosyasını ve izometriyi açsın mı | İkisi de kapalı | `ndt_report`, atama yolundan `whole` kalkar; `isometric` için `weld.iso` atama yolu, okuma ve `isometrics` modülü |
| 6. Karışık test paketinin sahibi taşeron bütün dosyayı ve başkasının açık punch'ını görsün mü | Hayır | `tp_document` yolundan `whole` kalkar; `punch_item` için `test_package`, `company` yolu |

## Bulunan çelişkiler

| Nerede | Çelişki | Taslağın yolu |
| --- | --- | --- |
| Paketler ile `docs/03` "Varsayılan kurallar" | Bağlam'daki yedi boşluk | §6 |
| `docs/03` satır 691 ile 20. karar | "Üçüncü taraf ... diğerlerini görür" ile "yalnız atanan" | 20. karar geçerli; `docs/03` düzeltilir |
| `docs/03` satır 651 ile 669 | Rol ekranı dört düzeyi, adım dahil, açıp kapatır | Adım düzeyi Faz 2; İş 4'ün listesi de saymıyor |
| `docs/03` ile `docs/05` | "İki koruma" farklı sayılıyor | Üçü de uygulanır |
| `docs/01` satır 88 ile 92 | Hesap düzeyinde üç rol; 15. karar tek rol kullanıyor | §2 |
| `docs/04` "Proje içi yetki" | Tek `party_id` koşulu | §6, §8 |
| Karar 0012 §6 | Kurulum yetkisi İş 4'te tanıma geçecekti | §14 |
| Karar 0013 §7 ile İş 4 maddesi (2) | Son yöneticinin çıkarılması bir yerde engellenmez, ötekinde korumaya girer | §13: üyelik yollarında uyarı, rol yollarında ret |
| Karar 0011 §4 "Proje tablosuna yazma" ile karar 0013 §10 | Biri proje satırını `for share`, öteki `for no key update` ile kilitler; tek kapıda birleşirse kilitlenme | §11 "Kilit sırası" |
| `db/migrations/README.md`, "Üyelik yazmak (0015)" | Üyenin rolünü değiştiren işlev satırı `app_member_activate` ile yazar; pasif üyenin rolünü çıkarmak ondan geçemez, çünkü o işlev üyeyi etkinleştirir | §13; README'ye istisna yazılır |
| 41. karar ile 43. karar | Taşeron öteki taşeronun işini görmez, ama rapor dosyası hepsini gösterir | Proje sahibi dosyayı bilerek açtı (61. karar); kayıtlar kapalı |
| `docs/03` ve paketler: "WPS'te firma yazmaz" | 40. karar sahip ister | §6; 4-1b |

## Birinci denetimden sonra değişenler

Bu ve sonraki tabloda geçen parça numaraları ve soru seçenekleri o günkü halleriyledir.

| Bulgu | Ne yapıldı |
| --- | --- |
| Y1 | `via` karşı kaydın firma alanını adıyla yazar (§6); kanarya ve bozma 2 |
| Y2 | `shared` kapsam sayar; dar rollerin tür tür tablosu (§6); bozma 3 |
| Y3 | Firma alanını yazmanın tek kuralı (§6); bozma 8 |
| Y4 | İşlemi geri alma bir yazmadır, ya hepsi ya hiçbiri (§9); `records` rota türü (§11); İş 5'e ölçüt |
| Y5 | İki alan listesi grup, ek alan ve tablo sütunu kabul eder (§5) |
| Y6 | Ayrı bağımlılık işlevi; çözülemeyen gizli sayılır (§5); bozma 7 |
| Y7 | Kurulum için ayrı küçük işlev, yeni sıra adım adım (§14) |
| Y8 | "Bütün talepler" seçeneği kalktı; 3. soru yeniden yazıldı |
| Y9 | Geçmiş değerleri izdüşümden geçer; bağ iki uçtan da alanıyla sorulur (§9); bozma 10 |
| O1 | Kimlik kümesi birleşimi, `second_party_id` sütunu, ölçülen ve tahmin ayrı (§8) |
| O2 | `created_party_id` (§8); bozma 19 |
| O3 | İlke cümlesi düzeltildi; yeni rolde gizli alanlar gizli başlar (§2, §5); "hassas" işareti ertelendi (Bilinen sınırlar) |
| O4 | Bilinen sınırlar, İş 5 ölçütü, yarış testi |
| O5 | Muayene noktası da `role_has_duty` (§13); bozma 15 |
| O6 | Bilinen sınırlar; bildirim listesi engel değil (§13); proje sahibine bilgi |
| O7 | `app_member_touchable` (§13); bozma 16 |
| O8 | Kopyalama `editable_by`'a da yazar; zorunlu alan için uyarı (§5, §13) |
| O9 | 4-1'in kapsamına eklendi |
| O10, O11, O12, O13 | §5; §9 ve §11; §2 ve §12; §12 ve §13 |
| D1, D3, D4, D5 | §2; §13; §13; §8 (dizin eklenmez) |
| D2, D6, D7 | Bilinen sınırlar |
| D8, D9 | Bulunan çelişkiler; §14 |
| Sadeleştirme | Geri almada kişiler dönmez; test üç kat; `fingerprint` İş 8'e; ayrı geçmiş ve önizleme uç noktaları kalktı; dokuz parça yediye indi; tekrar eden risk tablosu çıkarıldı |

Bütün bulgular kabul edildi; üçünde denetçininkinden farklı çözüm seçildi: O1'de ifade dizini ya da ayrı tablo yerine sütun, O3'te `sensitive` işareti yerine yeni rolün gizli alanla başlaması, sadeleştirmede önizlemeyi seyreltmek yerine değişiklik isteğinin onaysız hali. Düzeltme sırasında yeni bir paket boşluğu bulundu (proje yöneticisi NDT talebi açamıyor, Bağlam).

## İkinci denetimden sonra değişenler

| Bulgu | Ne yapıldı |
| --- | --- |
| N1 | Kendi açtığı dokunulmamış satır `create` ile geri alınır; "dokunulmamış" dört koşulla tanımlı; motorun yazdıkları ayrıca sorulmaz (§9) |
| N2 | Yeni rolde yalnız `all` kapsamlı bir rolde de gizli olan alan gizli başlar (§5) |
| N3 | Proje yöneticisi `request_date` listesine eklenir; öteki dört liste bilerek kalır (§13) |
| N4 | Pasif üyeden rol yalnız çıkarılır (§13) |
| N5 | Açık davetleri `app_definition_activate` geri çeker, sayı karşılaştırılır (§14); bozma 21 |
| N6 | Ret koşulları tablosu (§14); bozma 20 |
| N7 | Tek yazıcı işlev, tanım değişince yeniden doldurma, ayrışma sorgusu; `created_party_id` kaynak veri (§6, §8) |
| N8, N9 | Kişi adı kuralı bütün kişi alanlarında (§9); çözülemeyen bağımlılık günlüğe ve teste (§5) |
| N10, N11 | 1-B'de alan taşerona salt okunur (§7); NDT firmasının talepte `update` yetkisi kalkar (§6) |
| N12, N13, N16 | SQL örneği (§8); liste ekrandan boşaltılamaz, kişi alanı listeleri de kopyalanır (§13) |
| N14 | Uyarlanacak testler adıyla (Testler, 4-5) |
| N9 (`reported_count`), N15 | Bilinen sınırlar |
| Ölçümler | Seçilen SQL satır güvenliği açık ölçüldü; ifade dizininin eşitlik ve aralıkta kullanılmadığı ölçüldü (§8, `docs/04`) |

Bütün bulgular kabul edildi. N1'de denetçinin ölçütü daraltılarak kesinleştirildi: iş akışı hareketi ve alt kayıt da dokunma sayılır.

## 3d'den sonra değişenler

| Konu | Taslakta | Bugünkü kod | Yeni karar |
| --- | --- | --- | --- |
| 0013'e bağlı yerler | 0013 taslaktı, her soru iki cevaplıydı | Uygulandı, sorular A ile kapandı | İşaretler ve tablo kalktı; yerine "Hesap sahibinin tarafı" (45. karar) |
| Yazma kilidi | Yazan **her** rotada kapı önce projeyi `for share` ile kilitler | Kişi ve kurulum işlevleri önce hesabı, sonra projeyi `for no key update` ile kilitler | Kilidi rota türü belirler; kapı yalnız kayıt rotasında kilitler (§11). Eski hali iki ayrı kilitlenme getirirdi |
| Davetleri geri çekme | `app_invitations_withdraw` role göre çeker | İşlev yalnız adrese ve gönderene göre arar | Role göre arayan ikinci yardımcı; sahibin yönetici daveti korunur (§13) |
| "Açık davet" | Süresi dolmuş olandan söz yoktu | "Kapanmamış" ve "kullanılabilir" ayrıdır; adresi gizlenmiş satır donuktur | Kapanmamışların hepsi çekilir, gizlenmişe dokunulmaz (§13) |
| Kim rol değiştirir | İşlev 0013 düzeyine bakar | `manager`, `definition` yetkisine bakmaz | Ayrı ölçüt: `app_role_is_admin`, `app_definition_editor` (§12, §14) |
| `app_definition_activate` | `p_from_role`, `p_to_role` alır | | Kaldırılan rolü iki sürümden bulur; yalnız `p_move_to_role` alır (§14) |
| Üyeyi taşıma | İşlev satırı kendisi yazar | Rol yazan işlev `app_member_activate` kullanır, `app_people_log` bırakır | Aynı kural; yeni `action` adları (§14) |
| Etki sayıları | İşleyici hesaplar | Uygulama rolü e-posta okuyamaz; üye başına denetim 500 üyede yarım saniye | `app_role_removal` ve kümeyle hesap (§14) |
| Onay | `confirmed: true` | `expectActive`, `state_changed` | Onay, görülen sayıları taşır (§13) |
| "Kimse kalmıyor" uyarısı | Yazılacaktı | 3d'de yazıldı, yönetim yetkili role bakar | Ölçüt yönetici rolüne çevrilir (§13) |
| Firma sütunları | `app_party_update`'ten söz yoktu | `party` tablosuna yabancı anahtar ekleyen göç onu da günceller | §7, §8 ve §16'ya eklendi |
| İşlem listesi | `membership` satırlarından söz yoktu | Yazılıyor; kapsam içindeki sorgu hepsini okuyabilir | Kişi listesinin kuralı, sıra `id` (§9) |
| Kişi adı ve seçme kutusu | Kendiliğinden var sayılıyordu | Ad döndüren tek proje işlevi düzey ister | İş 5 dar bir işlev getirir (§9) |
| Onay satırı | Yoktu | Rol ve taraf sütunu yok | §16, parça 4-8 |
| Kurulumu geri alma düğmesi | "Geri alınamıyor" iletisi çıkar | Geçerli sürüm kurulumunki değilse `install: null`, düğme görünmez | §14 |
| Parçalar | Yedi parça; şema parçası 2, 3 ve 4. cevabı bekliyordu | | On dört parça; yalnız paketler (4-1b) cevap bekler, onu bekleyen yoktur |
| Göç numarası | Yazılmamıştı | Son göç `0016` | `0017`'den başlar |

## Proje sahibinin 22 Aralık 2026 cevaplarından sonra değişenler

| Karar | Taslakta | Şimdi |
| --- | --- | --- |
| 38 | Atama yolu dört seçenekti, seçilmemişti | Açık atama işlemi: `assign`, `assignable`, `record_assignment` (§7); parça 4-3b |
| 39 | Birlikte açılanlar soruydu; `via` tek adımdı | Yol tablosu (§7); `via` en çok iki adım, yalnız yazıldığı yerde |
| 40 | "WPS'te firma yazmaz, taşeron hepsini görür" | `owner` alanı, `shared` sahibin türüne bakar (§6); firması olmayan ortak kayıt kavramı kalktı |
| 41 | İzometri ve hat bütün taşeronlara açıktı | İki taşeron alanı; hat izometriden türer (§6) |
| 42 | Gizlenecek alanlar sayılıyordu | Görünecekler sayılır: `visible_fields` (§5) |
| 43 | Rapor taşerona kapalıydı | Açılır; dosya yalnız bütün kaynaklar kendisininse (`whole`, §6) |
| 44, 46 | A önerisiyle yazılıydı | Kesinleşti |
| 45 | Üç seçenekli açık karardı | Zorunlu; parça 4-0; tarafsız eski satır yetki vermez (§2) |
| Parçalar | Paketler dar değerle, sonra cevaplarla iki kez | Paket değişikliği tek parça (4-1b), tek sürüm artışı |

## Üçüncü denetimden sonra değişenler

İki denetçi, 22 Aralık 2026. "A" güvenlik ve eşzamanlılık (7 orta, 14 düşük), "B" kapsam, alan ve saha akışı (3 yüksek, 10 orta, 10 düşük). Bütün bulgular kabul edildi; farklı çözülenler "Not" sütunundadır.

| Bulgu | Ne yapıldı | Not |
| --- | --- | --- |
| A-O1 | Durum onayı da `step_instance` satırıdır; `state_history` onu gösterir (§16) | |
| A-O2 | Roller, kullanılan listeden: onayda `approve_roles`, geri almada `revoke_roles` (§16) | |
| A-O3 | Onayda tür boş kalamaz; tarafsızda `main_contractor` (§16) | Değeri uygulama değil tetikleyici yazar; "birden çok rolde hangisi" sorusu böylece hiç doğmaz |
| A-O4 | `step_point` donar, tarafı değişmez, onayı tek başına geri alınmaz (§16) | |
| A-O5 | "Kayıt satırları" kuralı: tek kimlik sırası, sonra adım ve bağ satırları (§11) | |
| A-O6 | Bağ kuran yol hedefi kilitler ve sonra yeniden okur (§9, §11) | Hedefin kilidi ayrı sorguda değil aynı kimlik sırasında alınır; ayrı alınsaydı A-O5 geri gelirdi |
| A-O7 | "Rol çıkarılır, hedef yoksa eklenir" (§13) | |
| A-D1 | `app_role_needs_party`, iki yetki yardımcısında da ("Hesap sahibinin tarafı", §14) | 4-0 kapatıyor |
| A-D2 | Tarafsız üye hesap sahibi olmayabilir; etki penceresi söyler (§13) | |
| A-D3 | İddia daraltıldı; `accessDiff` testi listeleri şemadan sayar (§12) | |
| A-D4 | Onay, üyelik ve davet kimliklerinin özetini taşır (§13) | |
| A-D5 | Niyet saklanır ve onunla karşılaştırılır; soru en önde (§13) | |
| A-D6 | Yalnız bu değişiklikte kaldırılan rol aranır (§14) | |
| A-D7 | Rol taşıyan üyelik varken kurulum `invalid_install` (§14) | 4-5a'da yazılmış durumda |
| A-D8 | Roller ve sürüm tek satırdan (§11) | 4-4a'nın göçü |
| A-D9 | Yazan `project` ve `definition` rotası reddedilir; proje açma satırı; arşivli ve tanımsız proje (§11) | Kapıda (4-4a); 4-4b değişmez |
| A-D10 | `params` doğrulaması; kayıt rotasında `beforeScope` özet almaz (§11) | |
| A-D11 | İşlem satırı kilitlerden sonra yazılır (§9, §11) | |
| A-D12 | Güncelleme yetkileri sayıldı (§16) | Dört değil üç sütun: türü tetikleyici yazar |
| A-D13 | Test listeleri ve `42P13` (§14, Testler) | |
| A-D14 | Hazır rollerin tablosu 4-1b'de sınanır; 4-2a uydurma tanımla | 4-2a, 4-1b'yi bekleseydi cevapları da beklerdi |
| A, eksik testler ve ölçülemeyen ölçütler | Testler'e eklendi; yükseltme yolları sayıldı, sürekli yazan kişi için süre yazıldı; geri almanın geri alınması yok (§13) | |
| B-Y1 | `extend_record_types` yol taşır; kaynaktan geçen dört yol `piping`'e; `qualification` kendi yolunu `welding`'de de taşır; üç küme ayrı doğrulanır (§6, §7, 4-1a, 4-1b) | Atanan testin PQR'ı için de `welding` içinde yol eklendi |
| B-Y2 | `(...) is true`; ölçüt iki alan süzgecini de kapsar (§8) | |
| B-Y3 | Her `via` öğesinde zorunlu `scopes`; yanlış firma uyarısı (§6, §7) | |
| B-O1 | Her adım ayrı küme, bilinen uçtan başlar (§8) | |
| B-O2 | `record_change (operation_id)` dizini; işlem listesi ölçütte (§8) | |
| B-O3 | Eşleme görünen kaydın kendi anahtarıyla (§6, §9); İş 8 ölçütü | |
| B-O4 | `tp_document` dosyalarına `whole`; kuralın bağı ayrıca yazılır (§6); soru 6 | `whole_fields` listesi, bağını da taşıyan `whole` nesnesi oldu |
| B-O5 | "Bağdan geçen değer" kuralı (§9); kanarya | |
| B-O6 | Sınır yazıldı ve soruldu (soru 5; 39. karara not) | |
| B-O7 | "Firması yazılmamış" süzgeci ve uyarısı, her türde (§6) | Yalnız uyarı: alan zorunlu yapılsaydı üç düğme hiç talep açamazdı |
| B-O8 | Taşeron kendi kaynakçısının yeterliliğini okur (§6, 4-1b) | |
| B-O9 | `sides.material_grade` (§5, §6) | |
| B-O10 | Tamir kaynağında atama önerisi, genel kural (§7) | |
| B-D1 | Motorun alanları da `visible_fields` kuralına uyar (§5) | `version` hariç |
| B-D2 | Görünmeyen bağın ek alan satırı düşer (§9) | |
| B-D3 | Şablon, bildirim, 3D satırları (§9) | |
| B-D4 | Kaynakçının toplamları muayene firmasında gizli (§7) | `visible_fields` ile: `piping` yeni toplam eklese de açılmaz |
| B-D5 | `owner` tabloda sütun; `wpqt_plan_form` (§6, 4-1b) | |
| B-D6 | Adım formunun alanları (§5) | |
| B-D7 | `visible_fields` birleşim kuralı (§5) | |
| B-D8 | NDT firmasına kupon ve sorumlusu olduğu uygunsuzluk (§6, 4-1b) | |
| B-D9 | Ölçüt 750 ms (§8) | |
| B-D10 | `assign` hangi pakette, `analysis` hangi rollerde sayıldı; `assignable` olmayan türde `assign` hatadır (4-1a, 4-1b) | |

## Dördüncü denetimden sonra değişenler

İki dar yeniden denetim, 22 Aralık 2026: "A" onay satırı, kilit ve rol değişikliği (1 orta, 6 düşük), "B" kapsam ve hız (2 orta, 6 düşük). Üçüncü denetimin bulgularından açık kalan yüksek ya da orta yoktur; kısmen kapananların ucu aşağıdaki satırlardadır. Hepsi kabul edildi.

| Bulgu | Ne yapıldı | Parça |
| --- | --- | --- |
| A-N1 | `attended_by`, `attended_at`: katılmak kapatmaktan ayrı (§16) | 4-8 |
| A-N2 | `state_history.step_instance_id` bileşik yabancı anahtar; bir onay tek geçiş (§16) | 4-8 |
| A-N3 | `step_point (step_instance_id)` dizini (§16) | 4-8 |
| A-N4 | Yeni kayıtlar tür ve anahtar sırasıyla; küme büyürse baştan (§11) | İş 5 ölçütü |
| A-N5 | `seen` özetine etkinlik de girer (§13, §14) | 4-5b |
| A-N6 | Tekrar sorusu kilit altında yinelenir (§13) | 4-6 |
| A-N7 | Yedekten yükleme karar zamanı sırasıyla (Bilinen sınırlar) | İş 9 ölçütü |
| B-N1 | Eksik doğrulayıcı kuralları ("4-1a'nın kapsamı") | 4-1a |
| B-N2 (üçüncü denetim B-D1'in ucu) | "Kimde" alanı ve motor alanının sahibi (§5) | 4-1a |
| B-N3 | Listede yazılı ama bulaşmayla gizlenen alan söylenir | 4-1a |
| B-N4 (B-O2'nin ucu) | İki aşamalı işlem listesi; yanlış adla yazılmış ölçüm düzeltildi (§8) | 4-3a |
| B-N5 | Bağdan süzme ve sıralamada önce hedef kümesi (§8, 6. kural) | 4-3a |
| B-N6 (B-D9'un ucu) | İki izinli kişi ölçütte ayrı satır, 1.200 ms (§8) | 4-3a |
| B-N7 | `assigned` kapsamda `field` sayılmaz (§6, §7) | 4-1a, 4-2a |
| B-N8 | Aynı kaydı açan yollar birleşir; `whole` taşımayan ya da şartı sağlanan bir yol yeter (§6) | 4-2a |
