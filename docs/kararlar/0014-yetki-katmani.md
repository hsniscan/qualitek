# 0014: Yetki katmanı ve rol yönetimi

Durum: taslak, kodlanmadı (22 Aralık 2026). İki tarafsız denetimin bulguları işlendi. Davet ve üyelik işi (3d, karar 0013) bittikten sonra bitmiş kodla (`0011` ile `0016` göçleri, `apps/api/src/people/`) karşılaştırılıp güncellendi, aynı gün proje sahibinin dokuz kararı eklendi; neyin değiştiği son iki tablodadır. **Bu güncelleme (özellikle §6'daki firma kapsamı, §7'deki atama, §11'deki kilit sırası, §13'teki temizlik ve §16) ayrıca denetlenmedi.**

Saha soruları 22 Aralık 2026'da cevaplandı ve metin kesinleşti (`docs/acik-kararlar.md`, 38 ile 46). Açık kalan tek eski soru, içinde birden çok taşeronun kaynağı olan NDT raporunun dosyasıdır; metin güvenli hale göre yazılıdır (dosya kapalı). Cevaplardan üç küçük yeni soru doğdu; hepsinin geçici cevabı bellidir ve hiçbir parçayı bekletmez ("Açık kalan sorular").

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
- Göçler `0016`'da biter; İş 4'ün ilk göçü `0017` olur, sırayı birleştirme verir.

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
- **Süzgeç bölümü** (`row-filter.ts`) kararı SQL'e çevirir. Yetki için SQL üreten tek yerdir.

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

Kayıt okuyan ve yazan her işlev (İş 5) `RecordGrant` ister. Bu markalı tip yalnız burada üretilir; yetki sorulmadan kayıt işlevi çağırmak derlenmez. Motor hiçbir modül, tür, alan ya da rol adı bilmez (kural 1): bir test paketlerin kimliklerini `libs/engine/src` ve `apps/api/src` içindeki metin sabitlerinde arar. Ekran yetki hesaplamaz, sunucunun gönderdiği özete göre gizler (kural 6).

**Kişi yönetimi katmana nasıl bağlanır** (`docs/05`, İş 4, 5. madde). Üyelik, davet ve taraf satırlarını yazan işlevler yetkiyi kilit altında sormak zorundadır; bu yüzden ölçüt SQL'de **kalır** ve TypeScript'e kopyalanmaz. Bağ iki yerdedir:

- `app_people_level`: katman, kişi düzeyini isteyen rotada `app_project_people_level` cevabını kapsamın içinde bir kez sorar ve `Access.people` olarak taşır. Rota kapısı (§11) ve işlem listesinin süzgeci (§9) bu değerden beslenir; proje sayfasındaki `peopleLevel` aynı işlevin cevabıdır. İşlevler aynı soruyu kilit altında yine kendileri sorar; kapı yalnız erken cevaptır.
- `app_role_check`: "bu rol bu kişiye verilebilir mi" sorusunun tek yeridir; rol kaldırılırken üyeler taşınırken de o çağrılır (§13). Katman "verilebilir mi" hesaplamaz, `app_project_roles` cevabını okur.

TypeScript'te iki ölçütün karşılığı bulunmak zorundadır, çünkü henüz yazılmamış bir tanım üzerinde sorulur: yönetici rolü (`adminRoleKeys`, var) ve yönetim yetkili rol (`isRestrictedRole`, yeni). İkisi SQL karşılığıyla (`app_role_is_admin`, yeni; `app_role_is_restricted`, var) aynı örnek rollerde, eksik ve beklenmeyen değerler dahil, karşılaştırılır.

### 2. Etkili yetkinin hesabı

**Satırda ve eylemde ret, alanda izin.** Yazılmamış kayıt türü, eylem ve kapsam yasaktır. Okunan bir kaydın alanları ise gizlenmedikçe görünür. Hiçbir rol ötekinin verdiğini geri alamaz.

**Birden çok rol.** Her rol, her eylem için ayrı bir **izin** üretir (kapsam, gizli alanlar, yazılabilir alanlar); tek torbaya atılmaz:

- Bir kayıtta bir eylem, o kaydı kapsamına alan en az bir izinle olur. "Kendi firmasını düzenler" ile "hepsini okur" taşıyan kişi hepsini okur, yalnız kendisininkini düzenler.
- Bir alan bir kayıtta, o kaydı okutan izinlerden en az biri onu gizlemiyorsa görünür.
- **Yarımlar birleştirilmez:** alanı yazmak için aynı rol hem `update` (ya da `create`) hem alan hakkını, rol yönetmek için aynı rol üç koşulu birden (§12) taşımalıdır.

**Hesap sahibi.** Yetkisi `accountOwner`'dan gelir, üyelik satırından değil. 44. karar: her türde `read` ve `export`, kapsam `all`, gizli alan yok; tanım, rol ve kişi yönetimi. `create`, `update`, `delete`, `import` için projede kendine rol verir (`app_project_join`, ekranda "Bu projede kendime rol ver"; 3d'de yazıldı). Paketi kuran kişi yönetici rollerini zaten alır. İş atama (§7), adım gönderme ve onaylama hiçbir zaman sahiplikten gelmez.

**Öteki hesap rolleri** (`project_manager`, `member`) hiçbir yetki vermez ve atanmaz; karar 0011'in açık sorusu böyle kapanır.

**Tanınmayan ya da bozuk rol** hiçbir yetki vermez, `warn` günlüğüne yazılır; öteki roller çalışır. Rolü olmayan üye yalnız proje sayfasının bugünkü özetini (ad, durum, kurulu paketler) görür. 3d'den sonra böyle bir üye yalnız projeyi açmış ya da kurulumu geri alınmış hesap sahibidir; davetle gelen herkesin rolü vardır.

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
- **Yalnız şunlar görünür** (`visible_fields`): rol, bir türde görünecek alanları tek tek sayar; anahtar ve firma alanı dışındaki her alan gizlidir, **sonradan eklenenler de**. Aynı türde `hidden_fields` ile birlikte yazılamaz. NDT firması için kullanılır (42. karar): gizlenecekler sayılsaydı, başka bir paketin kaynağa eklediği alan kendiliğinden ona açılırdı.
- Üçü de alan adından başka **`grup`** (grubun tamamı), **`grup.alan`** (her öğede o alan, örneğin `ndt.result`), **`bağlantı.ek_alan`** ve **`tablo.sütun`** kabul eder. Grubun tek bir öğesi (yalnız RT) ayrı gizlenemez.
- **Yazılabilir alan** = görünür, `readonly_fields` içinde değil, `editable_by` yok ya da rolü içeriyor, alanın kendi modülü rolde var, motorun yazdığı alan değil. `editable_by: []` "kimse yazamaz" demektir.
- Başka modülün eklediği alan modülüne bakılmadan görünür; gizlenecekse ekleyen paket `extend_roles` ile gizler. Sıfırdan açılan rolde, **kapsamı `all` olan rollerden en az birinde gizli olan alan gizli başlar**; ekran bunları sayar, istenirse açılır. Yoksa elle gizlenmiş kimlik belgesi yeni rolde açık kalırdı. Yalnız dar rolde gizli olan alan sayılmaz: NDT firmasından gizlenen kaynakçı ve sonuç alanları, sonradan açılan her rolü kör başlatırdı.
- **Bulaşma.** Gizli alandan türeyen alan da gizlidir. Doğrulayıcının döngü haritası (`v.dep`) buna **yetmez**: göstergeden gelen ve yalnız sayan toplamlarda boştur. Ayrı bir işlev (`visibilityDependencies`) yazılır; hesaplanan alanın formülünü, toplamın `from` ya da `by` bağını, `field`, `where` ve `order_by` alanlarını, göstergenin okuduğu bütün alanları ve bunların bağımlılıklarını sonuna kadar izler. Bağımlılığı çözülemeyen türetilmiş alan, rolün herhangi bir gizli alanı varsa gizli sayılır ve sunucu hatası olarak `error` günlüğüne yazılır; bir test, paketlerde böyle alanın hiç olmadığını sınar. Döngü haritası değişmez.
- `visible_when` koşulu gizli alana dayanan alan o role gösterilmez; doğrulama iletisi de gizli alanın adını taşımaz.
- **Yeni doğrulayıcı kuralları:** anahtar ve firma alanı gizlenemez; zorunlu ve varsayılansız alan, `create` yetkisi olan role gizli ya da salt okunur yapılamaz; üç liste var olan yolları gösterir. `editable_by` yüzünden zorunlu alanı yazamayan rolde hata değil, rol ekranında uyarı çıkar: "Bu rol yeni kayıt açamaz."

### 6. Firma kapsamı

Kayıt türüne isteğe bağlı `party_access` eklenir:

```json
"weld":        { "party_field": "company",
                 "party_access": { "assignable": ["third_party"],
                                   "via": [{ "link": "ndt_request.welds", "party": "ndt_company" }] } },
"ndt_request": { "party_field": "company", "party_access": { "field": "ndt_company" } },
"ndt_report":  { "party_field": "ndt_company",
                 "party_access": { "via": [
                   { "link": "welds", "party": "company", "whole_fields": ["report_file"] },
                   { "link": "welds", "assigned": true, "whole_fields": ["report_file"] }] } },
"wps":         { "party_field": "owner",
                 "party_access": { "shared": { "scopes": ["own"], "owner_kinds": ["main_contractor"] },
                                   "via": [{ "link": "weld.wps", "assigned": true }] } },
"pqr":         { "party_field": "owner",
                 "party_access": { "shared": { "scopes": ["own"], "owner_kinds": ["main_contractor"] },
                                   "via": [{ "link": ["wps.pqrs", "weld.wps"], "assigned": true }] } },
"isometric":   { "party_field": "fabrication_company", "party_access": { "field": "erection_company" } },
"line":        { "party_access": { "via": [
                   { "link": "isometric.line", "party": "fabrication_company" },
                   { "link": "isometric.line", "party": "erection_company" }] } }
```

| Yol | Anlamı | Okuma | Yazma |
| --- | --- | --- | --- |
| `party_field` | Kaydın sahibi firma | Evet | Evet |
| `field` | İşi alan ikinci firma; tek alandır (§8) | Evet | Evet |
| `via` | Bağlı kayıt, **adı yazılan firma alanıyla** bu firmanınsa. `party` o türün `party_field` ya da `field` alanıdır; onun yerine yalnız `assigned: true` yazılabilir (bağlı kayıt bu firmaya **atanmışsa**, §7). İkisinden biri zorunludur. `link` bir ya da **en çok iki** bağ sayar, açılan kayıttan dışarıya doğru; hiçbir yol kendiliğinden uzamaz | Evet | Hayır |
| Atama | Yalnız `assigned` kapsamda: kayıt bu firmaya açıkça atanmış (§7) | Evet | Evet |
| `shared` | Kaydın sahibi, türü `owner_kinds` içinde olan bir tarafsa. Açık olduğu **kapsamlar** sayılır | Evet | Hayır |
| Bizim açtığımız | Yalnız `assigned` kapsamda: kaydı açanın o günkü firması (§8) | Evet | Evet |

- `via` alanı adıyla yazılmasaydı, A taşeronuna kesilmiş bir talebe konan B'nin kaynağı A'ya bütün satırıyla açılırdı: `via` role değil türe bağlıdır ve A da talebi görür.
- Yollar yalnız hangi satırlar sorusudur; rolün modül ve eylem yetkisi yine gerekir. Dar kapsamlı rol tarafsız verilmez; verilmiş olsa bile hiçbir kayıt görünmez. **Firması boş kayıt dar role hiçbir yoldan ortak sayılmaz.**
- **Varsayılan ret doğrulayıcıdadır:** dar kapsamlı bir rol, kendi kapsamına hiçbir yol açmayan bir türde yetki taşıyorsa tanım geçersizdir (`role_scope_undefined`); "bizim açtığımız" yol sayılmaz, atanabilir olmak (`assignable`, §7) yol sayılır.
- Tanımda `party_field` ya da `party_access.field` değişirse var olan satırların firma sütunu eskir ve kapsam yanlış satırı açar. Bugün bunu yapan yol yoktur; ilk yapan iş (tanım düzenleme, paket yükseltme) sütunları **aynı işlemde** yeniden doldurur ya da değişikliği reddeder.
- Bağlantı listesindeki her hedef kendi kapsamından ayrıca geçer; başka firmanın kaynağı bağın ek alanlarıyla birlikte düşer.
- Kimse bağ kurarak kendine kayıt açamaz: bağ kuran kişi hedefi önceden görmelidir (§10, "Tahmin edilen kimliğe bağ kurma"). Yoksa kimlik tahmin eden biri, `via` yolunu kendi kurduğu bağla açardı.

**WPS ve PQR'ın sahibi** (40. karar). İki tür de `welding` paketindedir (`wps`, `pqr`) ve bugün firma alanı taşımaz. İkisine zorunlu "Sahibi" (`owner`, taraf) alanı eklenir ve `party_field` olur:

- Ana yüklenicinin belgesini bütün taşeronlar okur. Taşeronun kendi belgesini yalnız o taşeron, ana yüklenici ve işveren (bütün kayıtları gören roller) okur; öteki taşeron için o belge yoktur (404). Muayene firması yalnız kendisine atanan kaynağın belgesini açar (§7).
- **Sahibi boş belge** kimseyle paylaşılmaz: "sahibi yazılmamış, demek ki ana firmanındır" denmez. Yanılırsa bir taşeronun belgesi hepsine açılırdı; bu yönde yanılınca yalnız biri "göremiyorum" der. Alan zorunlu olduğu için yeni belgede boş kalamaz. Formda yazan kişinin tarafı seçili gelir (tarafsız kişi kendisi seçer), içe aktarmada sütun boşsa satır hata verir. Ekran "Sahibi yazılmamış" süzgeci sunar.
- Kaynağın WPS hücresi, kaynakçının nitelikli olduğu WPS'ler ve WPS'in PQR listesi aynı kapsamdan geçer. Kaynak başka taşerona geçerse eski taşeronun WPS'i yeni taşerona görünmez, hücre "görmeye yetkiniz olmayan kayıt" der; ana yüklenici yeni WPS'i yazar.
- Sahibi yanlış yazılan belge düzeltilebilir; bunu yalnız geniş kapsamlı rol yapar ("Firma alanını yazma", 1).

**İzometri ve hattın taşeronu** (41. karar). Taşeron yalnız kendisine **verilen** izometriyi görür; kaynağı henüz girilmemiş olsa da.

- İzometriye iki alan eklenir: "İmalat taşeronu (atölye)" (`fabrication_company`) ve "Montaj taşeronu (saha)" (`erection_company`). İkisi de isteğe bağlıdır, aynı firma olabilir. İki taşeron da izometriyi ve çizim dosyasını bütün açar; çizim bölünemez. Kaynaklar ise ayrıdır: her taşeron yalnız `weld.company` değeri kendisi olan kaynağı görür.
- Vermek olağan bir alan düzenlemesidir: izometride `update` yetkisi olan yapar, tabloda toplu doldurulur (Ctrl+D, toplu yama), tek işlemdir, geçmişe yazılır, geri alınır. Alan değişince eski taşeron izometriyi bir sonraki istekte göremez. Üçüncü tarafa iş atamadan (§7) ayrıdır; orada firma alanı değil atama kaydı vardır.
- **Hatta ayrıca taşeron yazılmaz; hat izometriden türer.** Taşeron, izometrilerinden en az biri kendisine verilmiş hattı görür. Bir hat birden çok izometriden geçer ve her biri başka taşeronda olabilir: hatta tek alan yetmezdi, iki yerde tutulan bilgi de er geç ayrışırdı (kural 10). Sonucu: izometrisi henüz yüklenmemiş hat taşerona görünmez.
- Hattın toplamları (`weld_count`, `progress_percent`) taşeronda gizlenir, çünkü öteki taşeronların ilerlemesini gösterir. İzometrideki sayılar kalır.
- **İzometri verilmemişse** kaynak yine görünür: kaynağın firması kendisidir. İzometri hücresi "görmeye yetkiniz olmayan kayıt" der, ama kaynağın kendi numarası içindeki izometri numarasıyla birlikte okunur. Ekran bu tutarsızlığı ana yükleniciye söyler: "Bu kaynağın taşeronu izometride yazılı değil." İzometrinin taşeronu kaynaktan **kendiliğinden** yazılmaz; ekran öneri gösterir, kişi onaylar.
- Yeni kaynakta `company`, kaynağın yerine göre (atölye ya da saha) izometriden önerilir (İş 7, formda).

**NDT firması** (42. karar). Yalnız kendisine gönderilen talepleri görür. Talepteki kaynaktan `visible_fields` ile şunlar açılır: `size_inch`, `thickness_mm`, iki tarafın malzemesi (`side_1.material_grade`, `side_2.material_grade`), `piping_class`, `weld_type`, yer (`area`, `location`). Kaynak numarası ve taşeronun adı her zaman görünür. Kaynakçı, kaynak tarihi, WPS ve bütün muayene sonuçları gizlidir. Role `weld_log` modülü eklenir; `spool` ve `line` için yetkisi olmadığından o listeler açılmaz.

**NDT raporu ve taşeron** (43. karar). Taşeron, kaynak listesinde kendi firmasının **en az bir** kaynağı bulunan raporu açar:

- Hesap: `ndt_report.welds` bağının hedefi olan kaynaklardan biri (bağ ve kaynak silinmemiş) taşeronun firmasına aitse rapor kapsamdadır. Ayrı bir liste ya da raporun üstünde bir firma sütunu tutulmaz.
- Görünen: raporun kendi alanları (numara, tarih, yöntem, NDT firması, teknisyen) ve **yalnız kendi kaynaklarının** satırları, sonuç ve hatayla. Öteki satırlar için "görmeye yetkiniz olmayan satırlar var" yazar.
- **Dosya, rapordaki bütün kaynaklar kendisininse açılır** (`whole_fields`). Raporda başka bir taşeronun tek kaynağı bile varsa dosya alanı yanıtta yer almaz ve yanında nedeni yazar: "Bu raporda başka firmanın kaynağı olduğu için dosya kapalı." Yoksa 41. kararla ("öteki taşeronların işini görmez") çelişirdi. Karışık raporun dosyası proje sahibine ayrıca soruldu; cevap "açılsın" olursa paketten `whole_fields` satırı kalkar, kod değişmez.
- "Bütün kaynaklar" sayılırken canlı bağın hedefi silinmiş olsa da kaynak sayılır: dosyada yeri durur. Kaynaklardan biri sonradan başka firmaya geçerse rapor karışık olur ve dosya ikisine de kapanır.
- Kural satıra bağlıdır: aynı alan bir raporda görünür, ötekinde görünmez. Bu yüzden dosya alanıyla süzme ve sıralama dar rolde yoktur; geçmişteki dosya satırı ve dışa aktarma da aynı kuraldan geçer.
- Kural yalnız `via` ile açılan satırda çalışır: raporu yazan NDT firması ve bütün kayıtları gören roller dosyayı her zaman açar. Muayene firmasında da aynıdır: dosya, rapordaki bütün kaynaklar ona atanmışsa açılır.
- Kendi kaynağı hiç olmayan rapor yoktur (404). Yazma yolu açılmaz.

**Firma alanını yazma.** Tek kural: dar kapsamlı izinle

1. `party_field` **hiçbir zaman güncellenemez** (NDT firması talebi, muayene firması açtığı uygunsuzluğu başkasına devredemez);
2. `party_access.field` yalnız `party_field` yoluyla görünen kayıtta değiştirilebilir;
3. yeni kayıtta `party_field`, `own` rolde kendi firması olarak kendiliğinden yazılır (başkası 403 `party_not_allowed`), `assigned` rolde seçilir; `field` ikisinde de seçilir. Yazılabilir firma alanının seçme kutusu projedeki firma adlarını gösterir; süzgeç listesi yalnız kendi firmasını.

**Dar rollerin gördükleri.** Doğrulayıcı kuralının, paket düzeltmesinin ve testlerin ortak kaynağı bu tablodur.

| Tür | Taşeron kalite (`own`) | NDT firması (`own`) | Üçüncü taraf (`assigned`) |
| --- | --- | --- | --- |
| `weld` | Kendisinin | Kendisine gönderilen taleptekiler, sayılı alanlar | Atanan |
| `isometric` | Kendisine verilen (imalat ya da montaj) | Yetkisi yok | Yetkisi yok |
| `line` | Verilen izometrilerin hatları; toplamlar gizli | Yetkisi yok | Yetkisi yok |
| `spool` | Kendisinin | Yetkisi yok | Yetkisi yok |
| `test_package` | Kendisinin | Yetkisi yok | Atanan |
| `tp_document` | Kendi paketinin | Yetkisi yok | Yetkisi yok |
| `wps`, `pqr` | Kendisinin ve ana yüklenicinin | Yetkisi yok | Atanan kaynağın, atanan testin (WPS) |
| `welder` | Kendisinin | Yetkisi yok | Atanan kaynağın, atanan testin; kimlik belgesi gizli |
| `qualification` | Yetkisi yok | Yetkisi yok | Atanan kaynağın kaynakçısının |
| `wpqt_request` | Yetkisi yok | Yeni "NDT firması" alanıyla kendisine verilen | Atanan |
| `wpqt_result` | Yetkisi yok | Kendi girdiği (`party_field: "lab"`) | Atanan testin |
| `wpqt_coupon` | Yetkisi yok | Yetkisi yok | Atanan testin |
| `ndt_request` | Kendisinin | Kendisine gönderilen | Yetkisi yok (paketten çıkar) |
| `ndt_report` | İçinde kendi kaynağı olan; dosya yalnız hepsi kendisininse | Kendisinin | İçinde atanan kaynak olan; dosya yalnız hepsi atanmışsa |
| `ncr`, `punch_item` | Sorumlusu olduğu | Yetkisi yok | Sorumlusu olduğu, açtığı |
| `staff` | Kendi firmasınınki (`party_field: "company"`) | Yetkisi yok | Yetkisi yok |

NDT firmasının `ndt_request` üzerindeki `update` yetkisi kalkar: yöntemi ve kaynak listesini değiştirebilirdi, durum adımları için `read` yeter (denendi, tanım geçerli kalıyor).

### 7. Üçüncü taraf: "atanan iş" ve atama

Yeni kapsam değeri **`assigned`**: `own` yolları, bizim açtıklarımız, ve **atama**. Değer 20. ve 38. kararların karşılığıdır. Kişi işlevleri ona hazırdır: `app_role_check`, kapsamı `"all"` olmayan her rolde taraf ister (3d testleri `assigned` değerini de sınar), yani üçüncü taraf rolü o günden sonra firmasız verilemez.

**38. karar.** İşi muayene firmasına projenin yetkili kalite ekibi atar; atanmayan iş hiç görünmez. İş kendiliğinden atanmış sayılmaz: ne bir muayene çağrısından, ne bir sütunun dolmasından. Yetkili bir kişi atamayı **açık bir işlem olarak** yapar.

| Soru | Cevap |
| --- | --- |
| Kim | O kayıt türünde **`assign`** yetkisi olan rol. Rolün yedinci eylemidir (`records` içinde, ötekiler gibi) ve rol ekranından açılıp kapanır; motor kodunda rol adı geçmez. Hazır paketlerde `qc_engineer` ve `project_manager` taşır. İkincisi, bu yetkiyi başka role verebilsin diyedir (§12: kişi kendisinde olmayan yetkiyi veremez). İnspektör taşımaz; istenirse rol ekranından açılır |
| Neyi | Türde `party_access.assignable` yazılıysa: atanabileceği taraf türlerinin listesi (hazır pakette `weld`, `test_package` ve `wpqt_request` için `["third_party"]`). Kişi kaydı görmeli ve onu atamadan değil başka bir yoldan görmelidir: kendisine atanmış kaydı başka firmaya atayamaz |
| Hangi firmaya | Projedeki taraflardan, türü bu listede olanlara. Bir kayıt aynı anda birden çok firmaya atanabilir |
| Ne zaman | Satır atayanı ve zamanı taşır; bitirme de öyle |
| Geçmiş | Her atama ve bitirme olağan bir kayıt değişikliğidir: bir `operation` (`edit`, topluda `bulk_edit`) ve kayıt başına bir `record_change` satırı (`path` değeri `@assigned_party`, eski ve yeni firma). `@` ile başlayan ad tanımdaki alan kimlikleriyle çakışamaz. Kaydın geçmişinde "şu firmaya atandı" diye görünür |
| Toplu | Tablodan seçilen kayıtlar tek istekle, tek işlem olarak atanır; görünmeyen ya da yetki olmayan satır toplu yamadaki gibi satır satır söylenir (§9) |
| Geri alma | İşlem Ctrl+Z ile bütün olarak geri alınır; tersi de `assign` ister (§9). Tek kaydın ataması sonradan da bitirilebilir. Bitince kayıt o firmaya bir sonraki istekte görünmez; firmanın kendi açtığı uygunsuzluk ve punch kayıtları kalır |

**Nerede durur.** Yeni proje tablosu `record_assignment`: `record_id`, `party_id`, `created_at`, `created_by`, `deleted_at`, `deleted_by`. Satır silinmez, `record_link` gibi işaretlenir; canlı satırlarda `(record_id, party_id)` benzersizdir; `(project_id, party_id)` dizini canlı satırlar içindir. Kaydın `data` alanına ya da `second_party_id` sütununa yazılmaz: NDT talebinde ikinci firma zaten NDT firmasıdır, muayene firması üçüncüdür, ve atama kaydın bir özelliği değil, kimin yaptığı önemli bir karardır. Yeni proje tablosunun olağan yükü vardır: yalıtım kuralı, `seed.ts`, `INSTALL_TABLE_CLASSES` (`record`'a bağlı) ve `install-classes.ts`, `app_party_update` listesi, yedek biçimi (İş 9).

**Firma içi dağıtım yoktur.** Kapsam firma düzeyindedir: atanan işi firmanın bu projedeki bütün kişileri görür. İşi inspektörlere bölmek istenmedi.

**Atanan kaynakla birlikte açılanlar** (39. karar). Kaynağın Weld Log bilgisi, WPS'i, PQR'ları, kaynakçı belgesi ve NDT raporu; yalnız o işe ait olanlar. Her biri türün `via` yolunda `assigned: true` ile yazılır:

| Açılan | Yol |
| --- | --- |
| `wps` | `weld.wps`; kaynakçı testinde `wpqt_request.wps` |
| `pqr` | `wps.pqrs`, `weld.wps` (iki adım) |
| `welder` | `weld.welders`; testte `wpqt_request.welder` |
| `qualification` | `welder`, `weld.welders` (iki adım): o kaynakçının bütün yeterlilikleri |
| `ndt_report` | `welds`; dosya yalnız bütün kaynaklar atanmışsa (§6) |
| `wpqt_result`, `wpqt_coupon` | `request` |

- İki adım **yalnız yazıldığı yerde** izlenir; PQR için gereklidir, çünkü kaynak PQR'a değil WPS'e bağlıdır. "Atanan kaydın her bağlısı açılır" diye genel bir kural yoktur.
- Taşeronun kendi WPS ve PQR'ı da bu yolla muayene firmasına açılır; atama bunu bilerek yapar (40. karar).
- Test paketi atanınca yalnız paket açılır; içindeki kaynaklar tablodan seçilip ayrıca atanır. Ekran bunu önerir.
- Kaynağın izometrisi açılmaz; numarası kaynak numarasında görünür.
- Atama bitince yanında açılanlar da kapanır, başka atanan bir işe bağlı olanlar kalır: hiçbiri saklanmaz, her istekte bağdan hesaplanır.
- Muayene çağrısı (Faz 2, `step_point`) ayrı bir şeydir ve atama yapmaz. Çağrılan firmaya iş atanmamışsa çağırma ekranı bunu söyler; yoksa firma göremediği bir işe çağrılırdı.
- Atama uç noktası İş 5'te yazılana kadar rol az görür; ekran bunu rolün yanında yazar.

### 8. SQL ve hız

**Ölçülen, seçilen biçim** (ikinci denetim; PostgreSQL 18.7, satır güvenliği **açık**, sahip olmayan rol, 100.000 kaynak, satır başına 109 alan, 5.000 talep, 300.000 bağ, tek kullanıcı, az sayıda koşu):

| Kapsam | İlk 100 satır | Toplam sayı | Ek alan süzgeciyle sayı |
| --- | --- | --- | --- |
| Kapsamsız | 0,4 ile 3 ms | 21 ile 23 ms | |
| `via`, 1.000 kaynak | 13 ile 18 ms | 12 ile 13 ms | 22 ms |
| `via`, 49.000 kaynak | 83 ile 92 ms | 82 ile 83 ms | 147 ms |
| Kendi firması, 24.000 kaynak | 52 ile 53 ms | 50 ile 59 ms | 150 ms |
| Hiç kaydı olmayan firma | 11 ile 13 ms | | |

**Ölçülen, vazgeçilen biçimler** (birinci denetim; 58 alan, satır güvenliği kapalı; toplam sayı): `or exists (via)` 150 ile 224 ms, `data ->> 'alan' = firma` 300 ile 347 ms, üçü `or` ile birlikte 1.049 ms.

Bundan üç karar çıkar:

1. **Yollar `or` ile değil, kimlik kümelerinin birleşimiyle yazılır.**
2. **Firma hiçbir zaman `data` içinde aranmaz.** `record`'a iki sütun eklenir; `field` bu yüzden tektir:
   - `second_party_id`, `party_access.field` değerinin **türetilmiş kopyasıdır** (`party_id` gibi). `data` kaynaktır, sütun kapsamın okuduğu yerdir. İkisini **tek bir yazıcı işlev** yazar; açma, güncelleme, içe aktarma, geri alma, çöpten dönme ve yedekten yükleme ondan geçer. Ayrışmayı bulan sorgu testte ve yedekten yüklemede çalışır. Göç, güncelleme yetkisini bu sütun için açıkça verir (`grant update (second_party_id)`).
   - `created_party_id`, kaydı açanın o günkü firmasıdır. **Türetilmiş değil, kaynak veridir**: yeniden üretilemez, bir kez yazılır, güncelleme yetkisi yoktur, yedek biçimine girer (İş 9). Bugünkü üyelikten hesaplanmaz: ana yükleniciden muayene firmasına geçen biri, eski kayıtlarını yeni firmasına açardı. Otomatik kuralın açtığı kayıtta (Faz 2) boş kalır.
   - İki sütun da `party` tablosuna yabancı anahtar taşır. Aynı göç `app_party_update` işlevini de yeniden tanımlar: "taraf kullanımda mı" sorusu iki yeni sütuna da bakar (bugün beş sütuna bakar; `db/tests/people-parties.test.ts` listeyi katalogla karşılaştırır ve eksik kalırsa düşer). Yoksa yalnız ikinci firma olarak yazılmış bir tarafın türü değişebilirdi.
3. **Yeni dizin eklenmez.** Bütün kapsamlar 500 ms sınırının çok altındadır. `data ->> 'alan'` ifade dizini zaten çare değildir: satır güvenliği açıkken eşitlik ve aralıkta kullanılmadığı ölçüldü (`docs/04`, "Hız").

```sql
where r.project_id = $1 and r.type = $2 and r.deleted_at is null
  and r.id in (
    select o.id from record o                              -- party_field ve field
     where o.project_id = $1 and o.type = $2 and o.deleted_at is null
       and (o.party_id = $3 or o.second_party_id = $3)     -- assigned: or o.created_party_id = $3
    union
    select l.to_id from record s                           -- via, ters bağlantı
      join record_link l on l.from_id = s.id and l.project_id = $1
                        and l.field = $4 and l.deleted_at is null
     where s.project_id = $1 and s.type = $5 and s.deleted_at is null
       and s.second_party_id = $3 )                        -- via'nın adı yazılan alanı
```

- `assigned` kapsamda birleşime bir küme daha girer: `select a.record_id from record_assignment a where a.project_id = $1 and a.party_id = $3 and a.deleted_at is null`. `via` içindeki `assigned: true` da karşı kaydın kümesini buradan alır.
- `shared` birleşime bir küme ekler: türü `owner_kinds` içinde olan tarafların kayıtları (`o.party_id in (select p.id from party p where p.project_id = $1 and p.kind = any ($n))`). İki adımlı `via`, `record_link`'e ikinci bir birleştirme ekler; üçüncüsü yazılamaz.
- `whole_fields` satır kümesini değiştirmez: yalnız gösterilecek satırlar için "kapsam dışında bir hedefi var mı" sorusu sorulur ve sonucu bir mantıksal sütunla döner.
- Düz bağlantıda (`ndt_report.welds`) uçlar yer değiştirir: firması bilinen kaynaktan (`to_id`) rapora (`from_id`) gidilir. `record_link_to_field` dizini buna uyar.
- Kapsam `all` ise koşul eklenmez; izin yoksa sorgu çalışmaz. Birden çok izinde her iznin kimlik kümesi ayrı yazılır; satır kümelerden birindeyse gelir, hangilerinde olduğu izin başına bir mantıksal sütunla döner (§2). Tanımdan gelen her ad parametredir.
- **Ölçülmedi:** eşzamanlı yük, `assigned` ve atama tablosu, düz bağlantılı `via` (taşeronun raporları), iki adımlı `via` (PQR, yeterlilik), `shared`, `whole_fields`, birden çok izinli biçim. 4-3a ve 4-3b ilkinin dışındakileri ve yukarıdakileri kendi koduyla, satır güvenliği açık ölçer: ilk 100 satır, süzülmüş liste ve toplam sayı her kapsamda 500 ms'nin altında olmalıdır (veri tabanı süresi, beş koşunun ortancası). Tutmazsa ilk adım `(project_id, type, party_id)` dizinidir.

### 9. Nerede uygulanır

| Yer | Kural |
| --- | --- |
| Liste, toplam sayı, tekil okuma, seçenek listesi | Aynı süzgeç; sayı için ayrı sayaç ya da önbellek yok. Gizli alan seçilmez |
| Süzme, sıralama, arama | Yalnız kişinin o türdeki **her** okuma izninde görünen alan; değilse `unknown_field`. Eski numara (`record_key_history`) kayıtla birleştirilip süzülür |
| Bağlı kayıtlar | Hedef kapsamdan geçer; bağ, iki uçtan da ancak **bağın alanı** görünüyorsa listelenir |
| Geçmiş (`record_change`) | Kaydı gören **bütün** geçmişini görür; kaynak taşeron değiştirdiyse eski dönem de içindedir (46. karar). Gizli alanın satırı çıkmaz. Eski ve yeni değer izdüşümden geçer: görünmeyen bağlı kayıt "görmeye yetkiniz olmayan kayıt" olur, firma adı da öyle. Bağın `record_change` içinde nasıl yazıldığını İş 5 sabitler |
| Kişi adı | Adım alanlarındaki gönderen ve onaylayan adıyla görünür (14. karar). Dar role başka firmanın kişisi geçmişte, `created_by` ve `updated_by`'da ve `user` alanlarında "başka firmadan bir kişi" olur (34. karar: projedeki kişileri yalnız hesap sahibi ve proje yöneticisi görür). Bugün kişi adı döndüren tek proje işlevi düzey isteyen `app_project_members`'tır ve uygulama rolü `app_user` tablosunu okuyamaz: kayıt cevaplarındaki adlar ve kişi alanının seçme kutusu için İş 5 kendi dar işlevini getirir. O işlev e-posta döndürmez ve dar rolde yalnız kendi firmasının kişilerini verir |
| İşlem listesi (`operation`) | Kayıt işlemi: en az bir görünen kaydı değiştirenler; sayı görünen kayıtlardan. `kind = 'membership'` (üye, davet, taraf): yalnız `access.people` doluysa, yani kişi listesiyle **aynı** kural (`docs/05`, İş 4, 4. madde). `definition_change` ve onun geri alınması: `definition` en az `view`. Tanınmayan türde satır gösterilmez |
| Sıra | Geçmiş ve işlem listesi `created_at` ile değil **`id`** ile sıralanır: kimlik satır yazılırken üretilir (`uuidv7()`), `created_at` ise işlemin başlama zamanıdır ve kilit bekleyen işlemde sırayı ters gösterebilir |
| Atama (kime, kim, ne zaman) | Kaydı başka yoldan gören ve `assign` ya da `all` kapsamlı `read` taşıyan görür. Atanan firma yalnız kendi atamasını görür; işin başka bir muayene firmasına da atandığını görmez. Geçmişteki `@assigned_party` satırları da aynı kurala uyar |
| **İşlemi geri alma** (Ctrl+Z, yüklemeyi geri alma) | Aşağıda |
| Dışa aktarma | Aynı süzgeç, `export`, yalnız görünen sütunlar |
| İçe aktarma | Eşleşme aynı süzgeçle; `restrict_to_party` geniş rolü daraltır, dar rolü genişletmez |
| Toplu yama | Her satır ayrı; görünmeyen satır `not_found` |
| Tanımın ekrana giden hali | İş 6 ham tanımı değil `viewDefinition(access, definition)` çıktısını gönderir: erişilmeyen modül ve türler, gizli alanlar, onlara dayanan sütun, süzgeç ve koşullar yoktur; kalıcı süzgeci gizli alana dayanan görünüm sunulmaz |
| Yedek paketi (İş 9) | Bütün projeyi verir; yalnız hesap sahibi. `export` yetmez |
| Uzun işler (İş 8) | İş çalışırken ve dosya indirilirken yetki yeniden sorulur; biçimi İş 8'in tasarımındadır |

**İşlemi geri alma** bir yazmadır; her satır **bugünkü** yetkiyle, §3 ve §6 kurallarıyla sorulur:

- Güncellemenin tersi `update`, silmenin tersi `delete`, atamanın ve bitirmenin tersi `assign` ister.
- Açmanın tersi `delete` ister; **ya da** kişi satırı bu işlemde kendisi açtıysa, bugün o türde `create` yetkisi varsa ve satır **dokunulmamışsa** ona da izin verilir. Yoksa yanlış sayfadan 50 kaynak yapıştıran inspektör Ctrl+Z yapamazdı: hazır rollerin dokuzunda açılabilen ama silinemeyen tür vardır.
- **Dokunulmamış**, satır `for update` ile kilitlendikten sonra şunların hepsi demektir:
  1. `record_change` içinde bu kayda ait, `operation.actor_id` değeri **başka** bir kişi olan satır yok (kişinin kendi sonraki düzeltmeleri engellemez);
  2. kaydı gösteren canlı `record_link` ve onu üst kayıt sayan (`parent_id`) canlı kayıt yok; aynı işlemde açılıp birlikte geri alınanlar sayılmaz;
  3. `step_instance` satırı ve ilk durum dışında (`from_state` dolu) `state_history` satırı yok;
  4. kayıt silinmemiş ve kişinin kapsamında.
  Arka planda yenilenen `derived` geçmişe yazılmadığı için dokunma sayılmaz; `version` ya da `updated_at` bu yüzden ölçüt değildir. Kilit, denetimle silme arasında yeni bağ ve yazmayı durdurur. Bağlı kayıt silinemez kuralı ayrıca geçerlidir.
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
| NDT raporunun dosyasında öteki taşeronların sonucu | Karışık raporda dosya kapalıdır (`whole_fields`, §6). Dosya her indirmede o anki kapsamla yeniden sorulur; bir kez alınmış dosya adresi yetki yerine geçmez |
| Raporun karışık olduğunu anlama | Bilerek belli olur: "başka firmanın kaynağı olduğu için dosya kapalı". Hangi firma, kaç kaynak ve hangi numara olduğu yazılmaz |
| Öteki taşeronun WPS ya da PQR'ı | Numarası da görünmez: bağlantı hücresi, seçme kutusu, arama ve geçmiş kapsamdan geçer. Tek iz, aynı numarayı yazan taşeronun "bu numara kullanılıyor" iletisidir (Açık kalan sorular, 2) |
| İzometri çiziminden öteki taşeronun kaynağını okuma | Çizim iki taşerona da bütün açılır (§6): ne yapılacağını gösterir, kimin ne sonuç aldığını göstermez |
| Hattın ilerlemesinden öteki taşeronun durumunu okuma | Toplamlar taşeronda gizlidir (§6) |
| Rapor üzerinden başka kayda geçme | `via` kendiliğinden uzamaz: rapor açılınca öteki kaynaklar, onların talebi ya da WPS'i açılmaz. Taşerona kapalı bir talebe giden bağ yalnız "görmeye yetkiniz olmayan kayıt" olur |
| Raporda kendi kaynağı olmadığını anlama | Rapor yokmuş gibi 404; "bu rapor var ama sizin değil" denmez |
| Atama listesinden öteki muayene firmasını öğrenme | Atanan firma yalnız kendi satırını görür (§9) |
| Göstergeler ve günlük özetler (Faz 2) | Dar role önbellekten gösterilmez; Faz 2'nin kabulüne yazılır |
| Benzersizlik hatası, içe aktarmada eşleşme | İleti görünen ve görünmeyen kayıtta aynıdır ("bu numara kullanılıyor"); kayıt kimliği yalnız görünüyorsa eklenir |
| Tahmin edilen kimliğe bağ kurma | Hedef görünmüyorsa "bulunamadı" |
| Çoklu bağlantıyı kaydetme, "bağlı olduğu için silinemez" | Bağlar ekle ve çıkar olarak yazılır; görünmeyen bağ için yalnız `hasHidden: true` |
| Eşzamanlı düzenleme çakışması | Fark izdüşümden geçer; kayıt artık görünmüyorsa 404 |

Yazmada kapsam iki kez sorulur: önceki ve sonraki hal, ikisi de iznin kapsamında olmalıdır.

### 11. Uç nokta kapısı ve kaçanı yakalayan test

`projectRoute` tanımına **zorunlu** `access` eklenir:

```ts
type RouteAccess<I> =
  | { kind: 'project' }                              // projeye girebilen herkes; yalnız proje özeti
  | { kind: 'account_owner' }                        // kurulum, yedek
  | { kind: 'people'; level: 'manager' | 'owner' }   // app_project_people_level
  | { kind: 'definition'; level: 'view' | 'edit' }
  | { kind: 'roles' }
  | { kind: 'record'; action: RecordAction; type: (input: I) => string }
  | { kind: 'records' }                              // tür isteğin içinden bilinmiyor: geri alma, genel arama
```

Yetki kapsamın içinde, işleyiciden önce sorulur; ret işleyiciyi çağırmaz. `record` ve `records` türündeki işleyici **`ScopedDb` almaz**, yalnız `RecordGrant` isteyen kayıt işlevlerini alır. `records` türünde izni işleyici, `access` nesnesinden her tür için ayrı ister; istemeden kayıt işlevi çağıramaz. Atama uç noktaları (İş 5) `record` türündedir, eylemi `assign`'dır.

**Var olan on bir rotanın bildirimi** (4-4a'da taşınır, cevapları değişmez):

| Rota (`/api/projects/:projectId` altında) | `access` |
| --- | --- |
| `GET` (proje sayfası) | `project` |
| `POST /install`, `/install/revert` | `account_owner` |
| `GET /people`; `POST /parties`, `/parties/update`, `/invitations`, `/invitations/revoke`, `/members/update`, `/members/deactivate` | `people`, `manager` |
| `POST /members/join` | `people`, `owner` |

Kapının reddi, işlevin bugünkü reddiyle aynı cevaptır (403 `forbidden`; `apps/api/src/people/outcomes.ts`). `GET /people` işleyicisinin kendi düzey sorusu kapıya taşınır. Proje dışındaki rotalar (firma hesabının kişileri, davet önizleme ve kabul, proje listesi, firma hesabı ve proje açma, paket listesi, giriş) kapsamsızdır ve gerekçeli açık listeye yazılır; yetkilerini kendi işlevleri sorar.

**Test üç kattır:**

1. **Derleme ve kayıt anı:** `access` yazılmamış rota derlenmez; tip zorlanırsa `projectRoute` açılışta hata atar.
2. **Rota tablosu ve davranış:** test `app.routes` listesini gezer. `/api` altındaki her rota ya `projectRoute` ile kaydedilmiştir ya gerekçeli açık listededir. Her bildirim elle yazılmış beklenen tabloyla karşılaştırılır (`project` ve `records` ayrıca gerekçe ister) ve rolsüz üye, dar kapsamlı üye, yönetici, rolsüz hesap sahibiyle çağrılır; ret gerekende işleyici çağrılmamalıdır. Bildirimsiz bir rota ekleyip testin düştüğü de sınanır.
3. **Kanarya:** başka firmanın kayıtlarına ve gizli alanlara işaret metinleri yazılır; dar kapsamlı kişiye dönen her başarı ve hata cevabında aranır. Veri kümesinde A'ya kesilmiş talepte B'nin kaynağı bulunur. İş 4'te süzgeçle, İş 5'ten sonra tablodaki bütün kayıt rotalarıyla çalışır.

**Önbellek.** `compileAccess` sonucu tanım **sürümü** kimliğiyle bellekte tutulur (en çok 200). Saklanan sürüm değişmediği için eskimez. Önbelleğe kapsam açıldıktan sonra bakılır.

**Yetki istek sürerken değişirse.** Yetki oturumda saklanmaz, her istekte yeniden hesaplanır; değişiklik bir sonraki istekte geçerlidir, oturum kapanmaz. Süren okuma başladığı yetkiyle biter. Kayıt yazan rotada kapsam önce proje satırını `for share` ile kilitler (karar 0011 §4), **sonra** `app_project_access`'i ve geçerli sürümü yeniden okur; yetki ikinci okumadan hesaplanır. Bunu işleyici değil `runInProjectScope` yapar (`ScopeRequest`'e yeni alan), çünkü `ProjectScope` yalnız orada üretilir. Üye değiştirme, projeden ve firma hesabından çıkarma, davet kabulü ve tanım değişikliği aynı satırı `for no key update` ile kilitlediği için ya yazma önce biter ya reddedilir.

- `for share` için uygulama rolünün `project` üzerinde en az bir sütunda güncelleme yetkisi gerekir. §14 `current_definition_id` yetkisini geri alır; kalan sütunlar (ad, kod, saat dilimi, durum, çöp süresi) yeter ve bir test bunu sınar.
- Geçerli sürüm, kapsam açıldıktan sonra `project` satırından okunur. Roller ondan önce okunduğu için arada bir rol kaldırılmışsa kişi eski kimlikle gelir, kimlik yeni tanımda bulunmaz ve yetki vermez: sıra güvenli yöne düşer.

**Kilit sırası.** Her yazan rotada kapıya aynı kilidi koymak 3d'nin sırasıyla çelişirdi: kişi, kurulum ve rol işlevleri önce hesabı `for share`, sonra projeyi `for no key update` ile kilitler (`app_people_lock`, `app_project_install_owner`). Kapı bu rotalarda da önce projeyi `for share` ile kilitleseydi iki ayrı kilitlenme (deadlock) doğardı: sıra ters olurdu (önce proje, sonra hesap), ve aynı anda gelen iki istek `for share` kilidini yükseltmek için birbirini beklerdi. Bu yüzden **kilidi rota türü belirler**:

| Yol | Hesap satırı | Proje satırı | Kim kilitler |
| --- | --- | --- | --- |
| `record`, `records`, yazan rota (atama dahil) | Hiç | `for share` | `runInProjectScope` |
| `people` | `for share` | `for no key update` | İşlevin kendisi (`app_people_lock`) |
| `roles` | `for share` | `for no key update` | `app_definition_lock`, içinde `app_people_lock` (§14) |
| `account_owner` (kurulum, geri alma) | `for share` | `for no key update` | `app_project_install_owner` |
| Davet kabulü (proje rotası değil) | `for share` | `for no key update`, sonra davet satırı | `app_invitation_accept` |
| Firma hesabından çıkarma (proje rotası değil) | `for no key update` | Etkilenen projeler, kimlik sırasıyla, `for no key update` | `app_account_person_remove` |
| Sahip ekleme, kaldırma (proje rotası değil) | `for no key update` | Hiç | `app_account_owner_lock` |

1. Hesap her zaman projeden önce; kayıt yazan yol hesaba hiç dokunmaz.
2. Bir işlem içinde kilit **yükseltilmez**: `for share` ile başlayan kayıt rotası, proje satırını daha güçlü kilitleyen bir işlevi (taraf ekleme, üye değiştirme, tanım değiştirme) çağıramaz. `record` ve `records` işleyicisi `ScopedDb` ve oturum özeti almadığı için bunu yapamaz da. Örnek: Excel yüklemesi (İş 8), listede olmayan bir firmayı yükleme işleminin içinde açmaz; firma önceden, ayrı istekle eklenir.
3. `app_people_lock` ve `app_definition_lock`, `app_account_owner_lock` ile aynı işlemde çağrılmaz (hesap kilidi yükselirdi; karar 0013 §10).
4. Aynı güçte ikinci kilit beklemez: `app_definition_activate`, kilitleri `app_definition_lock` ile alınmış işlemde yeni bir şey beklemeden yeniden sorar.

### 12. Rolleri kim değiştirir

Rol yönetimi **aynı rolde** `definition: "edit"`, `manage_users: true` ve `party_scope: "all"` ister (`adminRoleKeys` ölçütü). `manage_users`'ın "PROPOSED" işareti kalkar.

**Bu ölçüt kişi düzeyiyle aynı değildir.** `app_people_level` içindeki `manager`, `definition` yetkisine bakmaz: yalnız kişi yöneten bir rol `manager` düzeyi verir ama rolleri değiştiremez. Yönetici rolü taşıyan herkes ise `manager` düzeyindedir; bu yüzden rol kaldırırken üyeleri taşıma yetkisi ayrıca sorulmaz. Aşağıdaki "proje yöneticisi", yönetici rolü taşıyan ama hesap sahibi olmayan kişidir. (Hazır paketlerde iki ölçütü de yalnız `project_manager` sağlar; ayrım, roller düzenlenmeye başlayınca ortaya çıkar.)

| | Hesap sahibi | Proje yöneticisi |
| --- | --- | --- |
| Rol açma, kopyalama, adlandırma, yetki değiştirme, kaldırma | Evet | Aşağıdaki sınırlarla |
| Yönetim yetkili role (`definition: "edit"`, `manage_users`, `ai_spend`) dokunma ya da bir rolü böyle yapma | Evet | Hayır |
| Kendi taşıdığı role dokunma | Evet | Hayır |
| Kendisinde olmayan yetkiyi verme | Evet | Hayır |

Denetim yamanın yoluna değil **sonucuna** bakar: `accessDiff(önceki, sonraki)` her rolün kazandığı ve yitirdiği yetkileri çıkarır; kazanılan, yöneticinin kendi etkili yetkisinin içinde olmalıdır. Kapsamı `own`'dan `all`'a çevirmek tek sözcüktür, ama bütün firmaları açar. Fark kilitsiz hesaplanır; **karşılaştırma, kişinin kilit altında yeniden okunan rolleriyle yinelenir.** Yönetim yetkili rol ölçütü `app_role_is_restricted` ile aynıdır (`definition` değeri `none` ya da `view` değil, ya da `ai_spend` `false` değil, ya da `manage_users` yazılmış ve `false` değil). `assign` yönetim yetkisi sayılmaz, ama her yetki gibi yalnız onu taşıyan yönetici verebilir; taşımıyorsa hesap sahibi verir.

**Yönetim yetkisini artıran yamayı yalnız hesap sahibi uygular** (`docs/05`, İş 4, 1. madde). Kural iki ayrı yerde durur:

- Sunucuda: `accessDiff` sonucunda yönetim yetkili olan, ya da bunu yitiren, her rol için sahip olmayana 403 `role_escalation`.
- Veri tabanında: `app_definition_activate`, çağıran sahip değilse iki sürümün rollerini karşılaştırır; iki sürümden **birinde** yönetim yetkili olan her rol ötekinde birebir aynı olmalıdır. Yeni eklenen ve sonradan yönetim yetkili olan rol da bu kümededir. Sunucudaki denetim yanlış yazılsa bile yönetici, veremediği yetkiyi bir role ekleyerek veremez.

### 13. Rol değişikliği bir tanım yamasıdır

İstek yama değil **niyet** taşır: `create`, `copy`, `rename`, `grants`, `remove`. Yamayı sunucu karar 0006 biçiminde kurar ve yalnız `/roles` ile rolün geçtiği listelere yazar. Ekran değişiklikleri biriktirir, tek "Kaydet" tek yamadır.

**Akış:**

1. `{ id, baseVersionId, change, confirmed }`. `confirmed` boştur ya da ekranın gösterdiği sayıları taşır: `{ members, invitations }`. `id` yamanın kimliğidir; aynı kişi aynı istekle tekrar gelirse 200, içerik farklıysa 409 `conflict`.
2. Kilitsiz: temel sürüm okunur, yama kurulur, `applyPatch` ve `accessDiff` çalışır.
3. `confirmed` boşsa hiçbir şey yazılmaz, etki döner: rol ne kazanıyor, ne yitiriyor, kaç üye ve kaç kapanmamış davet onu taşıyor, kaldırmada kaç davet geri çekilecek. Ekran bunu gösterip aynı isteği, gösterdiği sayılarla yollar; ayrı bir önizleme uç noktası yoktur.
4. Kilit: `app_definition_lock` (hesap `for share`, proje `for no key update`); yetki ve karşılaştırma yinelenir. Proje arşivliyse 409 `project_archived`. Geçerli sürüm `baseVersionId` değilse 409 `definition_changed`: eşzamanlı ikinci değişiklik yeniden yüklenir, kendiliğinden birleştirilmez. Üye ya da davet sayısı `confirmed` içindekinden farklıysa 409 `state_changed`. 3d'nin dersi budur (`expectActive`): pencere açıkken role biri daha katıldıysa kimsenin görmediği bir sonuç uygulanmaz.
5. `definition_version` (`source = 'screen'`), `definition_patch` (`applied`, etkisi ve değişen üyeliklerin kimlikleriyle), `operation` (`definition_change`) yazılır; `app_definition_activate` sürümü geçerli yapar, üyeleri ve davetleri düzeltir (§14). Tek işlemdir.

Rolün kimliğini **sunucu** üretir (`role_` ve 12 rastgele onaltılık hane); aynı adla yeniden açılan rol bu yüzden başka bir roldür. Kaldırılmış kimlik yalnız kaldırmanın geri alınmasıyla döner; o yolu aşağıdaki temizlik kapatır. Yeni rolün `party_kind` değeri formda seçilir (kopyada kaynağınki kalır) ve sonradan değişmez: `app_role_check` rolü verirken tarafın türüyle eşleştirmiştir. Aynı adda ikinci rol açılmaz. Projede en çok 50 rol, 24 saatte 50 rol değişikliği (silinemeyen sürümleri sınırlar).

**Kopyalama** yetkileri ve kaynağın bulunduğu `editable_by` listelerini kopyalar; yoksa kopya "İnspektör" talep tarihini yazamaz ve NDT talebi açamazdı. Kişi alanlarının seçilebilir rol listelerine de eklenir. Rol ekranında `editable_by` taşıyan alanın kutusu aynı listeye yazar; dolu bir liste buradan da boşaltılamaz (409 `role_has_duty`). Adım görevleri kopyalanmaz; onları düzenleme Faz 2'dedir.

Yöneticinin veremeyeceği yetkiler kopyadan düşer ve etkide sayılır. Bu yüzden 4-1b, `project_manager`'ı `ndt_request.request_date` listesine ekler. Öteki dört liste (`welder_no`, `rt_category`, `cancel_flag`, `scope_exception_reason`) bilerek değişmez: bunlar kaynak ve kalite mühendisinin kararıdır, hiçbiri zorunlu değildir, kopya yeni kayıt açabilir. Onları içeren kopyayı hesap sahibi yapar.

**Kaldırma:**

- **Aynı işlemde temizlenir** (`docs/05`, İş 4, 3. madde); hepsini `app_definition_activate` yapar:

  | Rolü taşıyan | Ne olur |
  | --- | --- |
  | Etkin üye | `moveTo` zorunludur (409 `role_in_use`). Rol, hedef rolle değişir; öteki rolleri kalır |
  | Pasif üye | Rol yalnız çıkarılır; hedef verilmez, yetki denetimi aranmaz |
  | Kapanmamış davet, süresi dolmuş olan dahil | Geri çekilir (`invitation_revoked`) |
  | Adresi gizlenmiş davet | Dokunulmaz: satır donuktur (`invitation_frozen`, `QK002`) ve süresi dolmuş ya da geri çekilmiş olduğu için kabul edilemez |
  | Kabul edilmiş ya da geri çekilmiş davet | Dokunulmaz; bir daha kullanılamaz |

  Temizlik olmasaydı, kaldırma geri alınıp aynı kimlik dönünce eski satır kendiliğinden yetki kazanırdı (3d-2a denetiminde denendi).
- **Etkin üyenin taşınması** 3d'nin kurallarından geçer. Çağıran hesap sahibi değilse dokunma kuralı (`app_member_touchable`): hesap sahibi, yönetim yetkili rol taşıyan ya da kendisine yönetim yetkili davet bekleyen kişi taşınamaz. Herkes için `app_role_check`: hedef rol var, bu düzeyle verilebilir, tarafla uyumlu. Uymayan tek kişi varsa hiçbir şey yazılmaz ve kod aynen döner (403 `forbidden`, `role_not_allowed`; 400 `party_mismatch`, `party_required`). Satırı `app_member_activate` yazar (`db/migrations/README.md` kuralı); bu işlev kişinin adresindeki kapanmamış daveti de geri çeker ve o da etkide sayılır.
- **Pasif üyede** denetim aranmaz: yeniden etkinleştirmede roller zaten baştan seçilir (karar 0013 §7); aransaydı ayrılmış iki kişi rolün kaldırılmasını sonsuza kadar kilitlerdi. Eski rol kaybolmaz, işlem satırının `before` değerinde durur.
- **Davetin geri çekilmesi.** `app_invitations_withdraw` adrese ve gönderene göre arar, role göre aramaz. Role göre arayan ikinci bir kapalı yardımcı yazılır ve aynı koşulları taşır (kapanmamış, adresi gizlenmemiş). Çağıran sahip değilse ve kullanılabilir bir davet bu rolün yanında yönetim yetkili bir rol de taşıyorsa 403 `role_not_allowed`: yoksa yönetici, sahibin yaptığı yönetici davetini sıradan bir rolü kaldırarak düşürürdü. Süresi dolmuş olanda bu yasak yoktur (karar 0013 §2 ile aynı).
- Rol, geçtiği listelerden çıkarılır. Dolu bir listeyi boşaltacaksa ya da rol bir **muayene noktasında** (`points`, muayene planı) geçiyorsa kaldırma reddedilir (409 `role_has_duty`, yerler sayılır): boş onay listesi "onay gerekmez" demektir, silinen nokta kalite şartını sessizce düşürür. Yalnız bildirim alıcı listesi boşalabilir, etkide yazar. Görevler hedef role **aktarılmaz**; yoksa inspektörler kendiliğinden onay yetkisi kazanırdı.

**"Tanımı düzenleyebilecek kimse kalmıyor"** (`docs/05`, İş 4, 2. madde). Koruma bütün yollarda vardır, ama biçimi farklıdır:

| Yol | Ne olur |
| --- | --- |
| Rol değişikliği, kaldırma, geri alma | Sonuçta en az bir yönetici rolü kalmalıdır (409 `no_admin_role`, hesap sahibi için de). Yönetici rolü taşıyan etkin üye varsa değişiklikten sonra da kalmalıdır (409 `no_definition_editor`; hesap sahibi ancak bu rolü taşıyorsa sayılır) |
| Projeden çıkarma, üyenin rolünü değiştirme, firma hesabından çıkarma | **Engellenmez, onay penceresinde söylenir** (karar 0013 §7, 3d'de yazıldı): ayrılan kişinin erişimini kapatmak beklemez |

İkinci satırda gerçek bir çıkmaz doğamaz: her firma hesabının etkin bir sahibi vardır (`QK014`) ve sahip rol taşımadan da tanımı düzenler. Bir test, projede yönetici rolü taşıyan tek kişi üç yolun her biriyle gittikten sonra sahibin rol değiştirebildiğini sınar.

3d'nin uyarısı bugün **yönetim yetkili** role bakar (`app_account_people` içindeki `sole_manager`, ekrandaki `leavesNoManager`). Roller düzenlenmeye başlayınca bu yetmez: geride yalnız `ai_spend` taşıyan biri kalırsa uyarı çıkmazdı, oysa tanımı düzenleyecek üye kalmamıştır. 4-5b ölçütü yönetici rolüne çevirir (`app_role_is_admin`; `app_project_roles` yeni bir `admin` sütunu döndürür, `sole_manager` aynı adla yeni ölçütü kullanır), 4-7 ekranı ona bağlar.

**Geri alma.** Yalnız geçerli sürümü yazan, yani **son** rol değişikliği geri alınır (409 `not_latest`); eski sürüm yeni sürüm olarak yazılır (`source = 'revert'`, `reverts_patch_id`). Yama satırına gerçek ters yama yazılır: değişen her yerin eski değeri; `applyPatch` sonucu eski belgeyi vermelidir.

- Aynı yetki denetiminden geçer: sahibin aldığı yetkiyi yönetici "geri al" ile kendine veremez.
- **Roller geri gelir, kişiler gelmez:** kaldırma geri alınınca üyeler taşındıkları rolde, davetler geri çekilmiş, pasif üyeler o rolsüz kalır; ekran söyler. Rol **açma** geri alınırken rolde etkin üye varsa 409 `role_in_use`; önce kişiler başka role alınır. Pasif üye ve kapanmamış davetler kaldırmadaki gibi temizlenir.

**Paketten gelen rol.** Etiketi ve yetkileri değiştirilebilir, `package` değeri değişmez (karar 0002: projedeki kopya müşterinindir). Projede açılan rol pakete ait değildir: tanım şemasında `package` isteğe bağlı olur, yokluğu "projenin kendi rolü" demektir; paket dosyasında zorunlu kalır.

### 14. Veri tabanı ve kurulumun geri alınması

Rol yönetimi yeni tablo istemez; tek yeni tablo §7'deki `record_assignment`'tır. §8'deki iki sütun `(sütun, project_id)` → `party` bileşik yabancı anahtarıyla gelir; §16 onay satırına sütun ekler. Uygulamanın çağırdığı dört yeni işlev 0008 ve 0009 kurallarıyla yazılır, `db/tests/helpers/exposure.ts` izin listesine gerekçesiyle ve `db/tests/membership-inactive.test.ts` tablosuna eklenir:

| İşlev | Ne yapar |
| --- | --- |
| `app_definition_lock(p_token_hash, p_project_id)` | Rol değiştirmenin kapsam içindeki ilk kilidi. Tanımı düzenleme yetkisini kilitsiz sorar (`forbidden`, `not_found`; reddedilen hiçbir satırı kilitlemez), `app_people_lock` ile iki kilidi alır, yetkiyi kilit altında yeniden sorar. `locked` ile düzeyi (`owner`, `manager`), proje durumunu ve geçerli sürümü döndürür; hiçbir şey yazmaz |
| `app_role_removal(p_token_hash, p_project_id, p_role_key, p_move_to_role)` | Yalnız okur, kilit almaz. Rol kaldırılırsa ne olacağını söyler: taşınacak etkin üye, temizlenecek pasif üye, geri çekilecek davet sayısı ve varsa engel (`role_in_use`, `forbidden`, `role_not_allowed`, `app_role_check` sonuçları). Etki penceresi ve `impact` buradan dolar: uygulama rolü kişilerin e-postasını okuyamadığı için sunucu bu sayıyı kendisi bulamaz. Bir test `app_definition_activate` sonucuyla karşılaştırır (3d'deki `open_invitations` kalıbı) |
| `app_definition_activate(p_token_hash, p_project_id, p_patch_id, p_move_to_role)` | Yalnız **rol değişikliği ve geri alınması**. Tabanı ve sonucu dolu yama ister; ortak koşullar aşağıda. Kaldırılan rolü parametreden değil **iki sürümün farkından** bulur (en çok bir rol; fazlası `invalid_patch`). Sürümü geçerli yapar, sonra §13'teki temizliği yapar; `app_role_check` geçerli tanımı okuduğu için denetim yeni sürüme karşıdır. Taşınan ve temizlenen üye, geri çekilen davet sayısını döndürür; `impact` içindekinden farklıysa işleyici hata döner ve her şey geri alınır. Sonunda geçerli tanımda olmayan bir rol, etkin ya da pasif bir üyede ya da kapanmamış ve adresi gizlenmemiş bir davette kalmışsa `roles_orphaned` |
| `app_install_set_definition(p_token_hash, p_project_id, p_patch_id)` | Yalnız **kurulum ve geri alınması**, yalnız hesap sahibi (`app_project_install_owner` ile başlar). Tabanı boş yamada sonucu geçerli yapar, sonucu boş geri almada boşaltır. Rollere bakmaz |

Kapalı yardımcılar: `app_role_is_admin(p_role)`; `app_definition_editor(p_user, p_project_id)` (etkin sahip ya da yönetici rolü taşıyan etkin üye, hesap etkinken); rolü taşıyan üye ve davetlerin kümesi; daveti role göre geri çekme.

- **İşlem satırları.** Değişen her üyelik `app_people_log` ile bir `membership` işlemi bırakır: taşınanda `member_role_moved`, pasif üyede `member_role_cleared`; geri çekilen davette bugünkü `invitation_revoked`. `event_id` boş kalır (o alan `account_member_event` kimliğidir); hangi değişikliğe ait oldukları `definition_patch.impact` içindeki üyelik kimliklerinden bulunur.
- **Hız.** Dokunma kuralı üye başına çağrılmaz: 500 üyede yaklaşık yarım saniye ölçüldü (`0014` göçündeki not). `app_project_members`'taki gibi yönetim yetkili roller ve bekleyen davetleri bir kez hesaplanır, bir test `app_member_touchable` ile karşılaştırır. `app_role_check` her farklı rol kümesi, taraf ve "sahip mi" üçlüsü için bir kez çağrılır.
- **Aynı işlevi iki göç birden yazmaz.** `app_party_update` 4-3a, 4-3b ve 4-8, `app_project_roles` 4-0 ve 4-5b tarafından yeniden tanımlanır. Bunlar aynı anda yazılmaz; her biri gövdeyi bir öncekinin göçünden alır, yoksa biri ötekinin değişikliğini sessizce geri alır.

**Ret koşulları.** İki yazan işlev de `READ COMMITTED` dışında `QK012`, geçersiz argümanda `QK010` verir, kişi ve hesap denetimini kilitsiz ve kilit altında yapar (`not_authenticated`, `not_found`, `forbidden`), ve kilit altında şunların hepsini arar; biri eksikse hiçbir şey değişmez:

| Koşul | Rol değişikliği | Kurulum | Kurulumun geri alınması |
| --- | --- | --- | --- |
| Proje etkin | Evet | Evet | Evet |
| Yama bu projede, `decided_by` çağıran kişi, `decided_at = now()` (aynı işlem) | Evet | Evet | Evet |
| Geçerli tanım | Yamanın tabanı | **Boş** | Yamanın tabanı |
| Yamanın biçimi | Taban ve sonuç dolu, `applied` ya da `reverted` | Taban boş, `applied` | Sonuç boş, `reverted` |
| Sonuç sürümü | Bu projede, `parent_id` = taban, `source` `screen` ya da `revert` | Bu projede, `parent_id` boş, `source = 'package_install'` | Yok |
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
| `GET /api/projects/:projectId` (genişler) | `project` | `access` bugün `accountRole`, `isMember`, `roleKeys`, `peopleLevel` taşır; `permissions` eklenir: modüller, eylemler, `definition`, `manageRoles`. Web önce isteğe bağlı okur, 4-7'de zorunlu olur (`peopleLevel` de böyle geldi) |
| `GET .../roles` | `definition`, `view` | Roller, kullanılabilir modül ve türler, son değişiklik (kim, ne zaman, geri alınabilir mi). Kişi sayıları yalnız `manageRoles` ile (`project_member` ve `invitation` kapsam içinde okunur) |
| `POST .../roles/change` | `roles` | 200 etki (onaysız), 201 uygulandı |
| `POST .../roles/revert` | `roles` | `{ id, patchId, confirmed }`; etki ve onay değişiklikteki gibi |

İşlev sonuçlarının HTTP karşılığı `people/outcomes.ts` kalıbıyla tek tabloda durur: tabloda karşılığı olmayan sonuç derlenmez, tanınmayan sonuç 500 verir. Var olan kodlar aynen kullanılır: `state_changed`, `project_archived`, `setup_pending`, `conflict`, `forbidden`, `role_not_allowed`, `party_mismatch`, `party_required`. Yeni kodlar: 403 `role_escalation`, `party_not_allowed`, `field_read_only`; 409 `definition_changed`, `not_latest`, `role_in_use`, `role_has_duty`, `role_name_taken`, `no_admin_role`, `no_definition_editor`, `role_limit_reached`; 422 `role_rejected` (doğrulayıcı; yalnız kod ve yer); 429 kişi başına saatte 60. En sık ret: adımda görevli rolün okuma yetkisi kapatılır; ileti "Bu rol şu adımlarda görevli olduğu için kaydı görmesi gerekir" der. Doğrulayıcıya üye sayıları (`roleMembers`) verilmez: yeni projede onaylayıcı rollerin çoğu boştur ve her değişiklik reddedilirdi. Günlüğe kimlikler ve eylem yazılır; anahtar, değer ve etiket yazılmaz. Rol değişikliği 1 saniyenin altındadır (hedef).

**"Roller" ekranı:** solda roller ve kişi sayısı, sağda modüller, türler ve eylemler (atanabilen türlerde "İş atama" da), kapsam ("Bütün firmalar", "Yalnız kendi firması", "Yalnız atanan işler"), gizli ve salt okunur alanlar. Dokunulamayan rol ve verilemeyen yetki nedeniyle kapalı görünür. Kaydetmeden önce etki, son değişiklikte "Geri al". Metinler iki dildedir.

### 16. Onay satırı: kim, hangi rolle, hangi firma adına

`docs/05`, İş 4, 6. madde. Adım gönderme ve onaylama Faz 2'de çalışır, ama onay satırı donar ve sonradan tamamlanamaz: onaylayanın o günkü rolünün ve tarafının yeri ilk onaydan **önce** hazır olmalıdır. Tabloların bugün yazan yolu yoktur; değişiklik şimdi ucuzdur ve yalnız veri tabanındadır (parça 4-8).

| Sütun (`step_instance`) | Anlamı |
| --- | --- |
| `decided_role_keys text[]` | Karar verenin o anda taşıdığı ve adımın onay listesinde bulunan rolleri; en az bir |
| `decided_party_id` | Karar verenin o andaki tarafı; tarafsız hesap sahibinde boş |
| `decided_party_kind` | Tarafın türü; taraf boşsa kullandığı rolün `party_kind` değeri, o da `any` ise boş |

- Kararla birlikte dolar (rol, `decided_by` ile aynı anda dolu ya da boş), sonra var olan tetikleyiciyle donar. `step_point` üzerinde taraf zaten vardır (`party_id`); yalnız `acted_role_keys` eklenir. `party` tablosuna yeni yabancı anahtar geldiği için aynı göç `app_party_update` işlevini de günceller; onayda kullanılan tarafın türü böylece değişemez ve `decided_party_kind` eskimez.
- **Aynı kişi bir kaydın iki ayrı tarafa ait adımlarını onaylayamaz.** Kişinin o kayıttaki geri alınmamış onayları (`approved` adımlar ve `approved` muayene noktaları) birlikte ele alınır: iki dolu taraf farklıysa ya da iki dolu tür farklıysa yeni onay reddedilir. Kural tetikleyicidedir (yeni kod `QK015`, `ENABLE ALWAYS`), çünkü motorun atlaması geri dönülmez bir satır bırakırdı; `separation_of_duty` kısıtıyla aynı gerekçe. Tetikleyici önce kayıt satırını `for no key update` ile kilitler, böylece aynı anda gelen iki onay birbirini görür; `READ COMMITTED` dışında `QK012`. Birden çok kaydı onaylayan işlem kayıtları kimlik sırasıyla kilitler.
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
| 6. Onay satırı rol ve taraf taşır; iki tarafın adımını aynı kişi onaylayamaz | §16 | Adım ile adım, adım ile nokta, geri alınmış onaydan sonra serbest, tarafsız sahip, eşzamanlı iki onay. Bozma 27 | 4-8; motor Faz 2 |

**İş 5'e önerilen ek ölçütler:** atama ve bitirme uç noktası (tekli ve toplu, §7): `assign` yetkisi olmayan 403 alır, atanan firma işi bir sonraki istekte görür, bitince görmez, işlem tek çağrıyla geri alınır ve geçmişte görünür; NDT raporunun dosyası karışık raporda taşerona inmez; izometriye toplu taşeron verme tek işlemdir ve geri alınır; sahibi yazılmamış WPS taşerona görünmez; kişi adlarını veren dar işlev (§9); firma sütunları `data`'dan ayrışmaz; kanarya bütün kayıt rotalarında geçer; yetkisi kapatılan kişi eski işlemini geri alamaz ve görünmeyen satır içeren işlem geri alınmaz; silme yetkisi olmayan kişi kendi açtığı dokunulmamış satırları geri alır, başkası dokunduysa alamaz (§9, dört koşul ayrı ayrı); süren yazma üye çıkarmayla yarışınca reddedilir; bir kişinin aynı anda tek yazma isteği işlenir (yoksa üst üste binen `for share` kilitleri üye çıkarmayı geciktirir). Yetkiye değen öteki ölçütler (adım alanlarına yazma, kilitli hücreler, içe aktarmada taşeron) kendi işlerindedir.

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
- **Uyarlanacak testler:** `db/tests/people-roles.test.ts` ("without a party nobody gets roles meant for two sides either": iki rolün cevabı `party_required` olur; `needs_party` listesi), `db/tests/people-members.test.ts` ("only an active owner of the account may be without a party": tarafsız `client_qc` artık reddedilir, tarafsız kalabilen rolle de denenir). Yeni test: `client`, `subcontractor`, `third_party` ve tanınmayan tür, tek başına ve `any` rolüyle birlikte.
- Onay satırında (§16) tarafsız onaylayan yalnız ana yüklenici ya da `any` rolüyle hareket eden hesap sahibi olabilir; "iki taraf" kuralı bu yüzden türe de bakar.

## Testler

- **Hesap (birim):** on bir rolün elle yazılmış beklenen tablosu (dar roller §6'dan); iki rollü kişi; tanınmayan ve bozuk rol; hesap sahibi üyeliksiz, pasif, rollü; `definition` ve `manage_users` ayrı rollerde iken yönetici sayılmama; `grup.alan`, `bağlantı.ek_alan`; bulaşma: göstergeden gelen oran, yalnız sayan toplam, çözülemeyen bağımlılık; rol eklemek yetki azaltmaz.
- **Süzgeç (veri tabanı, satır güvenliği açık):** her kapsam ve yol; A'ya kesilmiş talepte B'nin kaynağı; silinmiş bağ ve silinmiş bağlı kayıt; ikinci adıma geçmeyen `via`; firması boş kişi ve kayıt; firması değişmiş kişinin eski kayıtları; başka proje.
- **Rol değişikliği:** beş niyet; eşzamanlı iki değişiklik; tekrar istek; on bir rolün her birini kaldırma; her yükseltme denemesi, geri almayla olan dahil; kilit beklerken rolü alınan yönetici; ters yamanın eski belgeyi vermesi; yarıda hata.
- **Kurulum:** 3c'nin API davranış testleri yeni işlem sırasıyla değişmeden geçer. Geçerli tanımı uygulama rolüyle doğrudan güncelleyen veri tabanı testleri (`db/tests/install-roles.test.ts`, `db/tests/helpers/install.ts`) yeni işlevi çağırır; anlamları ve beklentileri korunur, ret koşulları tablosunun her hücresi ayrı sınanır.
- **NDT raporu ve taşeron:** bütün kaynakları A'nınsa rapor ve dosya A'ya açılır; A'nın ve B'nin kaynağı varsa ikisi de raporu ve kendi satırını görür, dosya ikisine de kapalıdır (alan yanıtta yoktur, geçmişte ve dışa aktarmada da yoktur, dosya adresi 404 verir); yalnız B'ninki olan rapor A'ya 404. Kaynak başka firmaya geçince, silinince, rapordan çıkınca her üç sonuç yeniden denenir. NDT firması ve kalite mühendisi karışık raporun dosyasını açar. Rapordan öteki kaynağa, onun talebine ve WPS'ine geçilemez.
- **WPS ve PQR:** ana yüklenicinin belgesi iki taşerona da açık; A'nın belgesi B'ye 404 (bağlantı hücresi, seçme kutusu, arama, geçmiş, dışa aktarma ayrı ayrı); sahibi boş belge hiçbir taşerona açılmaz; sahibi değişince eski taşerondan kapanır; projede iki ana yüklenici tarafı varken de çalışır; NDT firması hiç görmez.
- **İzometri ve hat:** yalnız imalat, yalnız montaj, ikisi aynı firma, iki ayrı firma; kaynağı girilmemiş izometri açılır; verilmemiş izometri 404, ama kaynağın numarası okunur; hat iki yoldan da açılır, tek izometrisi başkasına verilince kapanır; hattın toplamları yanıtta yoktur; toplu verme tek işlemle geri alınır.
- **NDT firması:** kaynağın dönen alanları elle yazılmış listeyle birebir aynıdır; kaynağa yeni alan ekleyen bir paketle de aynı kalır.
- **Atama (§7):** `assign` olmadan ret; atanabilir olmayan tür, atanabilir olmayan taraf türü ve başka projenin tarafı ret; kendisine atanmış kaydı başkasına atayamama; iki firmaya atama ve birinin ötekini görmemesi; bitirme, yeniden atama; atanmamış kayıt 404; atanan kaynakla açılanlar tablosunun her satırı, atanmamış kaynağın aynı türdeki kaydı kapalıyken; aynı WPS iki kaynağa bağlıyken birinin ataması bitince açık kalması; üçüncü adıma geçilmemesi; ikinci firması olan türde de çalışır; muayene noktası ya da dolu bir firma alanı tek başına işi açmaz.
- **Temizlik:** eşleme tablosunun 3. satırı; `app_role_removal` sayıları `app_definition_activate` ile aynı; 500 üyeli rolün taşınması 1 saniyenin altında.
- **Yarış:** üye çıkarma ve rol kapatma ile yazma (İş 4'te deneme rotasıyla); sürekli yazan kişinin çıkarılması; rol kaldırma ile davet kabulü, üyeye rol verme ve firma hesabından çıkarma (iki sıra); onay penceresi açıkken role üye katılması (`state_changed`).
- **Kilitlenme:** "Kilit sırası" tablosundaki yollar ikişer ikişer, iki bağlantıdan ve iki başlangıç sırasıyla çalıştırılır; hiçbiri `40P01` vermez. Her rota türünün aldığı kilit ayrıca tek tek sınanır. 4-4b tabloyu var olan yollarla kurar, 4-5b kendi satırını ekler.
- **Var olan testlerden kırılacaklar.** 4-5a: `db/tests/definition-tables.test.ts` ("the project pointed at it": artık reddedildiği sınanır), `privileges.test.ts` (sütun listesi), `install-roles.test.ts`, `helpers/install.ts` ve onu kullananlar. 4-5b: `app_project_roles` sütunlarını sayan testler. 4-8: `step-decisions.test.ts`, `step-revocations.test.ts`, `integrity.test.ts`, `privileges.test.ts` (karar taşıyan satırlara rol yazılır). 4-3a, 4-3b ve 4-8: `people-parties.test.ts` (yabancı anahtar listesi). 4-3b: yeni tabloyu isteyen katalog, yalıtım ve kurulum sınıfı testleri. Hiçbir test silinmez, beklenti gevşetilmez.
- **Şema:** her yeni kural için bozma testi, Python ve TypeScript aynı sonuç; `extend_roles` ile gelen `readonly_fields`.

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
29. Taşerona bütün raporlar açılır; öteki taşeronun kaynak satırı listede kalır; karışık raporun dosyası açılır ya da yalnız ilk kaynağa bakılır.
30. Bitmiş (`deleted_at` dolu) atama işi açmayı sürdürür; atama başka projenin ya da başka firmanın satırına bakar.
31. Atanan firma, kendisine atanmış işi başka firmaya atar; `assign` yerine `update` yetkisi yeterli sayılır.
32. `visible_fields` sonradan eklenen alanı gizlemez.
33. Hat, taşerona kaynağından açılır (verilmemiş izometrinin hattı görünür).
34. Tarafsız hesap sahibi işveren rolü alır; `needs_party` ile `app_role_check` ayrışır; tarafsız eski satır yetki verir.

## Parçalar ve sıra

Her parça ayrı dalda biter ve yazmayan bir ajana denetletilir. Hiçbir parça proje sahibinden cevap beklemez.

| Parça | İçerik | Beklediği parça | Göç |
| --- | --- | --- | --- |
| **4-0 Sahibin tarafı** | `app_role_check`, `app_project_roles`; testler ("Hesap sahibinin tarafı") | Yok | Var (`0017`) |
| **4-1a Şema ve doğrulayıcı** | Tanım **ve paket** şeması (`role_extension` dahil): `readonly_fields`, `visible_fields`, alan yolları, `party_access` (`field`, `via`, `whole_fields`, `shared`, `assignable`), `assigned` kapsamı, `assign` eylemi, paketi olmayan rol; iki doğrulayıcı, iki birleştirici (`compose.ts`, `compose.py`), `visibilityDependencies`, tipler; `docs/03`. Paketlere dokunmaz: `role_scope_undefined` kuralı 4-1b ile açılır, yoksa bugünkü paketler geçersiz olurdu | Yok | |
| **4-1b Paketler** | Aşağıdaki liste; `role_scope_undefined`; üç paketin sürümü ve `packages/catalog.lock.json` | 4-1a | |
| **4-2a Yetki hesabı** | `compileAccess`, `effectiveAccess`, izdüşüm, yazma denetimi | 4-1a | |
| **4-2b Rol değişikliğinin hesabı** | Beş niyetten yama, `accessDiff`, `isRestrictedRole`, kopyalama ve kaldırma kuralları; veri tabanı ve HTTP bilmez | 4-2a | |
| **4-3a Süzgeç** | `row-filter.ts` (kayıt ve işlem listesi; `via`, `shared`, `whole_fields`); iki sütun ve `app_party_update`; kanarya, hız ölçümü | 4-2a, 4-8 | Var |
| **4-3b Atama tablosu** | `record_assignment`, süzgecin atama yolu, atama yetkisinin hesabı; uç nokta ve toplu atama İş 5'te, ekranı İş 6'da | 4-3a | Var |
| **4-4a Uç nokta kapısı** | `projectRoute.access`, on bir rotanın bildirimi, rota tablosu testi, önbellek | 4-2a, 4-4b | |
| **4-4b Yazma kilidi** | `runInProjectScope` içinde `for share` ve yeniden okuma; kilitlenme ve yarış testleri, deneme rotasıyla | Yok | |
| **4-5a Geçerli tanımı kim yazar** | `app_install_set_definition`, sütun yetkisinin geri alınması, kurulumun yeni sırası, kırılan testlerin uyarlanması | Yok | Var |
| **4-5b Rol değişikliği, veri tabanı** | `app_definition_lock`, `app_role_removal`, `app_definition_activate`, kapalı yardımcılar, `admin` sütunu ve `sole_manager` ölçütü | 4-0, 4-5a | Var |
| **4-6 Rol değişikliği, sunucu** | Uç noktalar, etki ve onay, korumalar, geri alma | 4-2b, 4-4a, 4-5b | |
| **4-7 Ekran ve birleştirme** | Ortak web dosyaları, "Roller" ekranı, `leavesNoManager` ölçütü, uçtan uca test, dokümanlar | 4-1b, 4-6 (sahte cevapla daha önce başlayabilir) | |
| **4-8 Onay satırı** | §16: üç sütun, `acted_role_keys`, tetikleyici, `app_party_update` | Yok | Var |

**4-1b'nin içeriği.** Üçünün sürümü `1.1.0` olur (`requires` yalnız ana sürüme bakar) ve `pnpm packages:lock` çalıştırılır. Ana dala girmiş sürümün içeriği değişemediği için bütün değişiklik tek parçada ve tek sürüm artışıyla girer; ikinci bir artış ancak karışık rapor cevabı "açılsın" olursa gerekir.

| Paket | Değişen |
| --- | --- |
| `core` | `third_party` kapsamı `assigned`; `staff` için `party_field`; `analysis` modülü rollere |
| `welding` | `wps` ve `pqr` için zorunlu `owner`, `party_field`, `shared`, atama yolları; `subcon_quality` rolüne `pqr` okuma; `welder`, `qualification`, `wpqt_result`, `wpqt_coupon` atama yolları; `wpqt_request` içinde NDT firması alanı, `assignable`; `wpqt_result` için `party_field: "lab"`; `qc_engineer` ve `project_manager` rollerine `assign` |
| `piping` | `isometric` için iki taşeron alanı, formda ve tabloda sütunları; `line` yolları, taşeronda gizli toplamlar; `isometrics` modülü taşerona; `weld`, `test_package` için `assignable`; `ndt_report` yolları ve `whole_fields`; NDT firmasının `weld_log` modülü ve `visible_fields` listesi, talepte `update` yetkisinin kalkması; `third_party` rolünden `ndt_request` yetkisinin çıkması; `request_date` listesine `project_manager` |

Değişiklik `packages/_build` çıktısını, `tools/break_tests.py` beklentilerini, `docs/03` ve `docs/06` örneklerini de etkiler. Kurulu projeler eski sürümle kalır (Bilinen sınırlar).

**Sıra:**

1. Aynı anda: 4-0, 4-1a, 4-4b, 4-5a, 4-8. Beşi de bugün başlayabilir. (4-0 ve 4-5a önce birleşirse 4-5b erken başlar.)
2. Aynı anda: 4-1b, 4-2a, 4-5b.
3. Aynı anda: 4-2b, 4-3a, 4-4a.
4. Aynı anda: 4-3b, 4-6; sonra 4-7.

En uzun zincir: 4-1a, 4-2a, 4-2b, 4-6, 4-7.

Göç numarası dalda sıradaki boş numaradır (`0017`'den başlar); araya başka göç girdiyse birleştirmeden önce yeniden adlandırılır, ana dala girmiş göç yeniden adlandırılmaz. Aynı işlevi yeniden yazan parçalar aynı anda yazılmaz (§14): `app_party_update` 4-8, 4-3a, 4-3b sırasıyla; `app_project_roles` 4-0, 4-5b sırasıyla. `db/tests/helpers/exposure.ts`, `db/tests/membership-inactive.test.ts`, `db/tests/privileges.test.ts` ve `db/migrations/README.md` ortak dosyalardır: her parça yalnız kendi satırına dokunur, ikinci birleşen çakışmayı çözer.

**Güncellenecek dokümanlar:** `docs/01` satır 81 ile 92, `docs/03`, `docs/04`, `docs/05` (İş 4 ve 5 ölçütleri), karar 0011 §4 (kilit tablosu), "Sonradan karara bağlananlar" 6 ve "Açık kalan", 0012 §5, §6 ve §9, 0013 §3 ve "Bilinen sınırlar", `db/migrations/README.md` (`QK015`, geçerli tanımı yazan iki işlev, `app_party_update` listesi, `record_assignment`), `docs/sozluk.md` (iş atama), `CLAUDE.md`, `account-owner.ts` yorumu.

## Deneme senaryosu (proje sahibine)

İş 4 bittiğinde görebileceğiniz şey **Roller** ekranıdır. Taşeronun başka firmanın kaynağını görmediğini ancak kayıt tablosu gelince (İş 5 ve 6) deneyebilirsiniz.

1. Yeni bir deneme projesi açın, "Roller"e girin. (İlk rol değişikliğinden sonra bu projede paket kurulumu geri alınamaz.)
2. "İnspektör"ü kopyalayın, adını "Gece vardiyası inspektörü" yapın, "Dışa aktarma" kutularını kapatın; kaydetmeden önce çıkan özeti okuyun.
3. "Geri al"a basın: yeni rol kalkmalı.
4. Rolü yeniden açın, "Kişiler"den uydurma bir kişiye verin, sonra kaldırmayı deneyin: hangi role taşınacağı sorulmalı.
5. "Kalite mühendisi" rolünü kaldırmayı deneyin: hangi adımlarda görevli olduğunu söyleyip izin vermemeli.
6. Uydurma kişiye "Proje yöneticisi" rolünü verin, gizli pencerede onunla girin: "Proje yöneticisi" rolü kilitli görünmeli.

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
| Geri almada kişileri de döndürmek | Kişi başına liste, iki yönlü SQL denetimi ve atlananlar raporu gerektirirdi; kabul ölçütü istemiyor |
| Kişi düzeyini ve "verilebilir mi" sorusunu TypeScript'te hesaplamak | İki ölçüt ayrışırdı; işlevler kilit altında yine kendileri sormak zorundadır (karar 0013, O3) |
| Kurulumu ve rol değişikliğini tek işleve koymak | "Ölü rol kalmasın" denetimi, rolleri henüz boşalmamış geri almayı kilitlerdi |

## Bu işte olmayanlar

Kayıt uç noktaları ve atamanın uç noktası (İş 5); atanan işi firma içinde kişilere dağıtma; adım yetkisinin uygulanması ve düzenlenmesi, göstergelerde kapsam (Faz 2); bakiye (Faz 3); tanımın öteki parçalarının düzenlenmesi; kişiye özel istisna; kurulu projeye yeni paket sürümü.

## Bilinen sınırlar

- **Kurulu projeler eski tanımla kalır:** yeni kurallar onları geçersiz sayar, rol değişikliği yapılamaz, dar roller eksik görür, `third_party` ise `all` kapsamıyla **geniş görmeyi sürdürür**. Bugün yalnız deneme projesi olduğu varsayıldı; 4-1b ilk gerçek kullanıcıdan önce bitmelidir.
- **On bir hazır rolün dokuzu kaldırılamaz** (sayıldı): `project_manager` tek yönetici rolüdür; `qc_engineer`, `welding_engineer`, `construction_engineer`, `ndt_contractor`, `client_qc`, `qc_inspector`, `client_commissioning` bir listede tek başınadır; `third_party` yalnız muayene noktası taşır. Adım görevleri düzenlenebilir olunca (Faz 2) çözülür. Kimseye verilmeyen rolün zararı yoktur.
- Sonradan eklenen alan, onu okuyan her role açılır (§2). Alan ekleme ekranı gelince alana "hassas" işareti o işte değerlendirilir.
- Benzersizlik hatası ve otomatik numaradaki boşluklar, görünmeyen kayıtların varlığını belli eder.
- Kaydın firması değişince eski firma kaydı göremez olur.
- Firması yazılmamış ve başka firmadan personel dar role görünmez; taşeron, ana yüklenicinin açtığı punch'ta "açan kişi"yi göremez.
- NDT firmasına kapalı alanlardan bulaşma, talepteki "raporlanan kaynak sayısı"nı (`ndt_request.reported_count`) da NDT firmasından gizler, çünkü kaynağın gizlenen sonucundan sayılır. Bilerek böyledir: sayı, aynı kaynağa başka firmanın verdiği sonucu da içerebilir. Firma ilerlemesini kendi raporlarından görür.
- Yedekten geri yükleme (İş 9) tanımı geçerli yapmak için kendi dar işlevini getirir: uygulama rolü sütunu artık yazamaz, buradaki iki işlev de ona uymaz.
- Karışık NDT raporunda taşeron imzalı dosyayı programdan alamaz; ana yüklenici isterse ayrıca verir. NDT firması her taşerona ayrı rapor keserse sorun doğmaz.
- Rapordan sonradan çıkarılan kaynağın sonucu eski dosyada durabilir: "bütün kaynaklar kendisinin mi" sorusu canlı bağlara bakar. Raporu düzelten NDT firması dosyayı da yeniler.
- Bir izometride en çok iki taşeron vardır (imalat, montaj). Üçüncü taşeronun kaynağı görünür, izometrisi görünmez. Gerekirse atama tablosu taşeronları da taşıyacak biçimde genişletilir.
- İzometrideki toplam sayılar öteki taşeronun kaynaklarını da içerir.
- Atanan kaynağın kaynakçısının bütün yeterlilikleri açılır; hangisinin o kaynağı kapsadığını program bu işte ayırt etmez.
- Kayıt yazan rota hesap satırını kilitlemez: sahipliği o anda kaldırılan ya da firma hesabı o anda askıya alınan kişinin süren tek yazması bitebilir, sonraki istek reddedilir. Rolle yazan kişinin üyeliği değişirken bu açık yoktur, çünkü o yol proje satırını kilitler.
- Bir rol sonradan yönetim yetkili yapılırsa, proje yöneticisinin o rolle açtığı davetler kabulde `invitation_outdated` verir (davet edenin düzeyi kabulde yeniden sorulur); hesap sahibi yeniden davet eder. Etki penceresi role ait davet sayısını gösterir.
- Kaldırılmış rolün kimliği, adresi gizlenmiş ve kapanmış davet satırlarında kalır (satırlar donuktur). Yetki veremez.
- Rol değişikliğinin yaklaşık 200 ms'lik eşzamanlı hesabı açık işlemde, ama kilitten önce çalışır. Karar 0011 §4'ten bilinçli sapmadır: tanım kapsam açılmadan okunamaz. İstek sınırı korur.
- Sürekli yazan bir kişinin üst üste binen kilitleri, onu çıkarma isteğini 5 saniyede 503'e düşürebilir; yeniden denenir. Kalıcı çözüm İş 5'in ek ölçütündedir.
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

## Açık kalan sorular

Hiçbiri bir parçayı bekletmez; `docs/acik-kararlar.md` içinde sade dille durur.

| Soru | Cevaba kadar | Başka cevapta değişen |
| --- | --- | --- |
| 1. Karışık NDT raporunun dosyası | Kapalı | Paketten `whole_fields` kalkar, `piping` sürümü artar |
| 2. İki firmanın WPS'i aynı numarayı taşıyabilir mi | Hayır: numara projede tektir (bugünkü anahtar `wps_no`, `pqr_no`) | Anahtara `owner` eklenir. Taraf alanının anahtarda nasıl yazılacağını ve Excel'de eşleştirmeyi İş 5 ve 8 çözer; WPS girilmeye başlamadan önce kesinleşmelidir |
| 3. Taşeronun kendi WPS'ini kim girer | Ana yüklenicinin kaynak mühendisi (bugünkü roller) | Taşeron rolüne `wps` ve `pqr` için `create`, `update`; `owner` kendi firması olarak kendiliğinden yazılır |
| 4. Montaj taşeronu, atölyede başkasının yaptığı spool'u görsün mü | Hayır (41. karar) | `spool` için `via`: `iso`, `erection_company`; kaynakları yine kapalı |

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
| 41. karar ile 43. karar | Taşeron öteki taşeronun işini görmez, ama rapor dosyası hepsini gösterir | §6: karışık raporda dosya kapalı; proje sahibine soruldu |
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
| Parçalar | Yedi parça; şema parçası 2, 3 ve 4. cevabı bekliyordu | | On dört parça; hiçbiri cevap beklemez |
| Göç numarası | Yazılmamıştı | Son göç `0016` | `0017`'den başlar |

## Proje sahibinin 22 Aralık 2026 cevaplarından sonra değişenler

| Karar | Taslakta | Şimdi |
| --- | --- | --- |
| 38 | Atama yolu dört seçenekti, seçilmemişti | Açık atama işlemi: `assign`, `assignable`, `record_assignment` (§7); parça 4-3b |
| 39 | Birlikte açılanlar soruydu; `via` tek adımdı | Yol tablosu (§7); `via` en çok iki adım, yalnız yazıldığı yerde |
| 40 | "WPS'te firma yazmaz, taşeron hepsini görür" | `owner` alanı, `shared` sahibin türüne bakar (§6); firması olmayan ortak kayıt kavramı kalktı |
| 41 | İzometri ve hat bütün taşeronlara açıktı | İki taşeron alanı; hat izometriden türer (§6) |
| 42 | Gizlenecek alanlar sayılıyordu | Görünecekler sayılır: `visible_fields` (§5) |
| 43 | Rapor taşerona kapalıydı | Açılır; dosya yalnız bütün kaynaklar kendisininse (`whole_fields`, §6) |
| 44, 46 | A önerisiyle yazılıydı | Kesinleşti |
| 45 | Üç seçenekli açık karardı | Zorunlu; parça 4-0; tarafsız eski satır yetki vermez (§2) |
| Parçalar | Paketler dar değerle, sonra cevaplarla iki kez | Paket değişikliği tek parça (4-1b), tek sürüm artışı |
