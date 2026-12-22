# 0014: Yetki katmanı ve rol yönetimi

Durum: taslak, kodlanmadı (22 Aralık 2026). İki tarafsız denetimin bulguları işlendi (sondaki iki tablo). Altı iş kararı proje sahibine sorulacak ("Proje sahibine sorulacak iş kararları"). 1. soruda ("atanan iş") hiçbir seçenek seçilmedi; ötekiler önerilen seçenekle yazıldı. Karar 0013 de taslaktır: ona dayanan her yer **[0013]** ile işaretlidir, iki cevabın sonucu "0013'ün açık sorularına bağlı yerler" tablosundadır.

## Bağlam

Roller tanımda durur ve paketle gelir, ama bugün hiçbir şeyi kısıtlamaz. İş 4 üç şey getirir: rolleri okuyup her istekte uygulayan tek katman, rolleri değiştiren ekran, ve üçüncü taraf muayenenin yalnız kendisine atanan işleri görmesi (20. karar).

**Depoda bugün olanlar (dosyada doğrulandı):**

- `libs/engine/src/index.ts` yer tutucudur; yetki kodu ve kayıt uç noktası yoktur.
- Şemada rol (`schema/definition.schema.json`, `$defs/role`): `party_scope` yalnız `own` ve `all`; kayıt türü başına altı eylem; `hidden_fields` var, "salt okunur alan" yok. `hidden_fields` öğesi `id` desenindedir: alan grubunun içindeki alanlar (`ndt` grubundaki sonuç gibi), bağın ek alanları ve tablo sütunları yazılamaz.
- `party_field` kayıt türü başına tek alandır, isteğe bağlıdır (`libs/definition/src/validator/fields.ts`).
- Adımda görevli rol akışın modülüne ve `read` yetkisine, `editable_by` içindeki rol alanın modülüne ve `update` yetkisine sahip olmalıdır (`validator/role-access.ts`, `tools/role_access.py`).
- `applyPatch` onayın kaldırılmasını reddeder (`patch/approval.ts`). Tanım yaması yazan tek yol paket kurulumudur.
- `runInProjectScope`, `app_project_access`'ten `accountRole`, `isMember`, `roleKeys`, `partyId` alır (`db/src/scope.ts`); rol kimlikleri tanımla karşılaştırılmaz. Hesap sahibi üyelik satırı olmadan da projeyi görür, o durumda `roleKeys` boştur.
- `projectRoute` yetki bilgisi istemez; proje altındaki her rotanın onunla kaydedildiğini `apps/api/src/projects/routes.test.ts` sınar.
- `record.party_id` sütunu vardır (`0004_record_tables.sql`). Uygulama rolü `definition_version`'a ekler ve `project.current_definition_id`'yi günceller (karar 0012 §6).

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
}): Access                                                     // istek başına, yalnız ProjectScope'tan

interface Access {
  definition: 'none' | 'view' | 'edit'
  manageRoles: boolean
  modules: ReadonlySet<string>
  record(type: string, action: RecordAction): RecordGrant | null   // izin yoksa null
}
```

Kayıt okuyan ve yazan her işlev (İş 5) `RecordGrant` ister. Bu markalı tip yalnız burada üretilir; yetki sorulmadan kayıt işlevi çağırmak derlenmez. Motor hiçbir modül, tür, alan ya da rol adı bilmez (kural 1): bir test paketlerin kimliklerini `libs/engine/src` ve `apps/api/src` içindeki metin sabitlerinde arar. Ekran yetki hesaplamaz, sunucunun gönderdiği özete göre gizler (kural 6).

### 2. Etkili yetkinin hesabı

**Satırda ve eylemde ret, alanda izin.** Yazılmamış kayıt türü, eylem ve kapsam yasaktır. Okunan bir kaydın alanları ise gizlenmedikçe görünür. Hiçbir rol ötekinin verdiğini geri alamaz.

**Birden çok rol.** Her rol, her eylem için ayrı bir **izin** üretir (kapsam, gizli alanlar, yazılabilir alanlar); tek torbaya atılmaz:

- Bir kayıtta bir eylem, o kaydı kapsamına alan en az bir izinle olur. "Kendi firmasını düzenler" ile "hepsini okur" taşıyan kişi hepsini okur, yalnız kendisininkini düzenler.
- Bir alan bir kayıtta, o kaydı okutan izinlerden en az biri onu gizlemiyorsa görünür.
- **Yarımlar birleştirilmez:** alanı yazmak için aynı rol hem `update` (ya da `create`) hem alan hakkını, rol yönetmek için aynı rol üç koşulu birden (§12) taşımalıdır.

**Hesap sahibi.** Yetkisi `accountOwner`'dan gelir, üyelik satırından değil. Taslak (5. iş kararı, A): her türde `read` ve `export`, kapsam `all`, gizli alan yok; tanım, rol ve kişi yönetimi. `create`, `update`, `delete`, `import` için projede kendine rol verir (**[0013]** `app_project_join`). Adım gönderme ve onaylama hiçbir zaman sahiplikten gelmez.

**Öteki hesap rolleri** (`project_manager`, `member`) hiçbir yetki vermez ve atanmaz; karar 0011'in açık sorusu böyle kapanır.

**Tanınmayan ya da bozuk rol** hiçbir yetki vermez, `warn` günlüğüne yazılır; öteki roller çalışır. Rolü olmayan üye yalnız proje sayfasının bugünkü özetini (ad, durum, kurulu paketler) görür.

### 3. "Göremediğin yoktur, yapamadığın yasaktır"

Görünmeyen tür, modül ya da kayıt var olmayanla **aynı** cevabı alır (404 `not_found`); görünmeyen alan 400 `unknown_field`. Kaydı görüp eylemi yapamayan 403 `forbidden`, alanı görüp yazamayan 403 `field_read_only` alır. Süzgeç sorgunun içindedir; önce okuyup sonra karar veren kod yazılmaz.

### 4. Modül ve kayıt türü

- **Modül** bir iş alanının kapısıdır. Olağan okuma (liste, tekil, arama) ve öteki beş eylem, hem türün modülünü hem eylemi ister.
- **Modülsüz `read`, "bağlantıdan görme"dir:** kayıt yalnız başka bir kaydın bağlantı hücresinde ve kişinin yazabildiği bağlantı alanının seçme kutusunda, yalnız anahtarıyla görünür. Kapsam burada da geçerlidir.
- `read` olmadan öteki eylemler anlamsızdır; doğrulayıcı bunu hata sayar. Silinenler listesi ve geri getirme `delete` ister. Dosya, kaydın ve alanın yetkisinden geçer.

### 5. Alan: gizli ve salt okunur

- **Gizli** (`hidden_fields`): alan yanıtta hiç yer almaz; adı da, boş değeri de gönderilmez.
- **Salt okunur:** role `readonly_fields` eklenir. `editable_by` alanın kuralı olarak kalır ("yalnız şu roller yazar"); `readonly_fields` rolün kuralıdır.
- İkisi de alan adından başka **`grup`** (grubun tamamı), **`grup.alan`** (her öğede o alan, örneğin `ndt.result`), **`bağlantı.ek_alan`** ve **`tablo.sütun`** kabul eder. Grubun tek bir öğesi (yalnız RT) ayrı gizlenemez.
- **Yazılabilir alan** = görünür, `readonly_fields` içinde değil, `editable_by` yok ya da rolü içeriyor, alanın kendi modülü rolde var, motorun yazdığı alan değil. `editable_by: []` "kimse yazamaz" demektir.
- Başka modülün eklediği alan modülüne bakılmadan görünür; gizlenecekse ekleyen paket `extend_roles` ile gizler. Sıfırdan açılan rolde, **kapsamı `all` olan rollerden en az birinde gizli olan alan gizli başlar**; ekran bunları sayar, istenirse açılır. Yoksa elle gizlenmiş kimlik belgesi yeni rolde açık kalırdı. Yalnız dar rolde gizli olan alan sayılmaz: 3-A ile NDT firmasından gizlenen kaynakçı ve sonuç alanları, sonradan açılan her rolü kör başlatırdı.
- **Bulaşma.** Gizli alandan türeyen alan da gizlidir. Doğrulayıcının döngü haritası (`v.dep`) buna **yetmez**: göstergeden gelen ve yalnız sayan toplamlarda boştur. Ayrı bir işlev (`visibilityDependencies`) yazılır; hesaplanan alanın formülünü, toplamın `from` ya da `by` bağını, `field`, `where` ve `order_by` alanlarını, göstergenin okuduğu bütün alanları ve bunların bağımlılıklarını sonuna kadar izler. Bağımlılığı çözülemeyen türetilmiş alan, rolün herhangi bir gizli alanı varsa gizli sayılır ve sunucu hatası olarak `error` günlüğüne yazılır; bir test, paketlerde böyle alanın hiç olmadığını sınar. Döngü haritası değişmez.
- `visible_when` koşulu gizli alana dayanan alan o role gösterilmez; doğrulama iletisi de gizli alanın adını taşımaz.
- **Yeni doğrulayıcı kuralları:** anahtar ve firma alanı gizlenemez; zorunlu ve varsayılansız alan, `create` yetkisi olan role gizli ya da salt okunur yapılamaz; iki liste var olan yolları gösterir. `editable_by` yüzünden zorunlu alanı yazamayan rolde hata değil, rol ekranında uyarı çıkar: "Bu rol yeni kayıt açamaz."

### 6. Firma kapsamı

Kayıt türüne isteğe bağlı `party_access` eklenir:

```json
"ndt_request": { "party_field": "company", "party_access": { "field": "ndt_company" } },
"weld":        { "party_field": "company",
                 "party_access": { "via": [{ "link": "ndt_request.welds", "party": "ndt_company" }] } },
"tp_document": { "party_access": { "via": [{ "link": "test_package", "party": "company" }] } },
"wps":         { "party_access": { "shared": ["own"] } }
```

| Yol | Anlamı | Okuma | Yazma |
| --- | --- | --- | --- |
| `party_field` | Kaydın sahibi firma | Evet | Evet |
| `field` | İşi alan ikinci firma; tek alandır (§8) | Evet | Evet |
| `via` | Bağlı kayıt, **adı yazılan firma alanıyla** bu firmanınsa. `party` zorunludur ve o türün `party_field` ya da `field` alanıdır. Tek adım, zincirlenmez | Evet | Hayır |
| `shared` | Firması olmayan ortak kayıt; açık olduğu **kapsamlar** sayılır | Evet | Hayır |
| Bizim açtığımız | Yalnız `assigned` kapsamda: kaydı açanın o günkü firması (§8) | Evet | Evet |

- `via` alanı adıyla yazılmasaydı, A taşeronuna kesilmiş bir talebe konan B'nin kaynağı A'ya bütün satırıyla açılırdı: `via` role değil türe bağlıdır ve A da talebi görür.
- Yollar yalnız hangi satırlar sorusudur; rolün modül ve eylem yetkisi yine gerekir. Kişinin firması boşsa yalnız `shared` görünür. Firması boş kayıt dar role görünmez.
- **Varsayılan ret doğrulayıcıdadır:** dar kapsamlı bir rol, kendi kapsamına hiçbir yol açmayan bir türde yetki taşıyorsa tanım geçersizdir (`role_scope_undefined`); "bizim açtığımız" yol sayılmaz.
- Tanımda `party_field` ya da `party_access.field` değişirse var olan satırların firma sütunu eskir ve kapsam yanlış satırı açar. Bugün bunu yapan yol yoktur; ilk yapan iş (tanım düzenleme, paket yükseltme) sütunları **aynı işlemde** yeniden doldurur ya da değişikliği reddeder.
- Bağlantı listesindeki her hedef kendi kapsamından ayrıca geçer; başka firmanın kaynağı bağın ek alanlarıyla birlikte düşer. Rapora ekli PDF bölünemez (4. iş kararı).

**Firma alanını yazma.** Tek kural: dar kapsamlı izinle

1. `party_field` **hiçbir zaman güncellenemez** (NDT firması talebi, muayene firması açtığı uygunsuzluğu başkasına devredemez);
2. `party_access.field` yalnız `party_field` yoluyla görünen kayıtta değiştirilebilir;
3. yeni kayıtta `party_field`, `own` rolde kendi firması olarak kendiliğinden yazılır (başkası 403 `party_not_allowed`), `assigned` rolde seçilir; `field` ikisinde de seçilir. Yazılabilir firma alanının seçme kutusu projedeki firma adlarını gösterir; süzgeç listesi yalnız kendi firmasını.

**Dar rollerin gördükleri.** Doğrulayıcı kuralının, paket düzeltmesinin ve testlerin ortak kaynağı bu tablodur; "S" sütunu hangi iş kararına bağlı olduğunu söyler. Bütün satırlar öneridir ve proje sahibinin cevabıyla kesinleşir.

| Tür | Taşeron kalite (`own`) | NDT firması (`own`) | Üçüncü taraf (`assigned`) | S |
| --- | --- | --- | --- | --- |
| `weld` | Kendisinin | Kendisine gönderilen taleptekiler | Atanan | 1, 3 |
| `spool`, `test_package` | Kendisinin | Yetkisi yok | Atanan (yalnız test paketi) | 1 |
| `tp_document` | Kendi paketinin | Yetkisi yok | Yetkisi yok | |
| `wps`, `line`, `isometric` | Hepsi (`shared: ["own"]`) | Yetkisi yok | Kapalı (yalnız `wps` yetkisi var) | 1, 2 |
| `welder` | Kendisinin | Yetkisi yok | Atanan işteki | 1 |
| `pqr`, `qualification`, `wpqt_coupon` | Yetkisi yok | Yetkisi yok | Kapalı | 1 |
| `wpqt_request` | Yetkisi yok | Yeni "NDT firması" alanıyla kendisine verilen | Atanan | 1 |
| `wpqt_result` | Yetkisi yok | Kendi girdiği (`party_field: "lab"`) | Atanan | 1 |
| `ndt_request` | Kendisinin | Kendisine gönderilen | Atanan | 1 |
| `ndt_report` | Kapalı | Kendisinin | Atanan | 1, 4 |
| `ncr`, `punch_item` | Sorumlusu olduğu | Yetkisi yok | Sorumlusu olduğu, açtığı, atanan | 1 |
| `staff` | Kendi firmasınınki (`party_field: "company"`) | Yetkisi yok | Yetkisi yok | |

NDT firmasının `ndt_request` üzerindeki `update` yetkisi 4-1'de kalkar: yöntemi ve kaynak listesini değiştirebilirdi, durum adımları için `read` yeter (denendi, tanım geçerli kalıyor). "Kapalı": 1. cevap gelene kadar o yetki paketten çıkarılır; adımda görevli rolün gerektirdiği tek tür `wpqt_request`'tir, o kalır.

### 7. Üçüncü taraf: "atanan iş"

Yeni kapsam değeri **`assigned`**: `own` yolları, bizim açtıklarımız, ve atama yolu. Atama yolu saha kararıdır, **burada seçilmedi** ve cevap gelmeden şemaya girmez:

| Seçenek | Sahada | Motorda | Ne zaman | Zayıf yanı |
| --- | --- | --- | --- | --- |
| A. Muayene çağrısı | Firma bir adıma davet edilir | `step_point.party_id` | Faz 2 | Çağrıyı unutmak işi görünmez yapar |
| B. Kayıtta "Muayene firması" | Kalite mühendisi yazar, toplu doldurulur | Kaynakta `party_access.field` | İş 5 | Boş kalan iş görünmez |
| C. Görev | Firmaya görev açılır | Görevin bağlı olduğu kayıt | Faz 2; bugün görev firmaya atanmaz | İş ikinci bir listede yinelenir |
| D. Muayene planı | ITP'de nokta verilen her iş | `inspection_plans`, `points` | Faz 2 | İki muayene firması ayırt edilemez |

- **İş açılınca onunla birlikte ne açılır** sorunun parçasıdır: `via` tek adım olduğu için kaynağın WPS'i, kaynakçı belgesi ve NDT raporu kendiliğinden açılmaz. B'de bunlar `via` ile yazılır ve muayene firması alanı taşeron rolünde `readonly_fields`'a girer (yoksa kural 2 yüzünden taşeron kendi kaynağının muayene firmasını silebilirdi); A, C ve D'de "atanan kaydın bağlısı" diye bir yol daha tasarlanır.
- Cevap gelene kadar, ve A, C, D'de Faz 2'ye kadar, rol az görür; ekran bunu rolün yanında yazar.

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
   - `second_party_id`, `party_access.field` değerinin **türetilmiş kopyasıdır** (`party_id` gibi). `data` kaynaktır, sütun kapsamın okuduğu yerdir. İkisini **tek bir yazıcı işlev** yazar; açma, güncelleme, içe aktarma, geri alma, çöpten dönme ve yedekten yükleme ondan geçer. Ayrışmayı bulan sorgu testte ve yedekten yüklemede çalışır. Göç, güncelleme yetkisini bu sütun için açıkça verir.
   - `created_party_id`, kaydı açanın o günkü firmasıdır. **Türetilmiş değil, kaynak veridir**: yeniden üretilemez, bir kez yazılır, güncelleme yetkisi yoktur, yedek biçimine girer (İş 9). Bugünkü üyelikten hesaplanmaz: ana yükleniciden muayene firmasına geçen biri, eski kayıtlarını yeni firmasına açardı. Otomatik kuralın açtığı kayıtta (Faz 2) boş kalır.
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

- Kapsam `all` ya da `shared` ise koşul eklenmez; izin yoksa sorgu çalışmaz. Birden çok izinde her iznin kimlik kümesi ayrı yazılır; satır kümelerden birindeyse gelir, hangilerinde olduğu izin başına bir mantıksal sütunla döner (§2). Tanımdan gelen her ad parametredir.
- **Ölçülmedi:** eşzamanlı yük, `assigned`, birden çok izinli biçim. 4-3 son ikisini ve yukarıdakileri kendi koduyla, satır güvenliği açık ölçer: ilk 100 satır, süzülmüş liste ve toplam sayı her kapsamda 500 ms'nin altında olmalıdır (veri tabanı süresi, beş koşunun ortancası). Tutmazsa ilk adım `(project_id, type, party_id)` dizinidir.

### 9. Nerede uygulanır

| Yer | Kural |
| --- | --- |
| Liste, toplam sayı, tekil okuma, seçenek listesi | Aynı süzgeç; sayı için ayrı sayaç ya da önbellek yok. Gizli alan seçilmez |
| Süzme, sıralama, arama | Yalnız kişinin o türdeki **her** okuma izninde görünen alan; değilse `unknown_field`. Eski numara (`record_key_history`) kayıtla birleştirilip süzülür |
| Bağlı kayıtlar | Hedef kapsamdan geçer; bağ, iki uçtan da ancak **bağın alanı** görünüyorsa listelenir |
| Geçmiş | Kaydı gören geçmişini görür (6. iş kararı). Gizli alanın satırı çıkmaz. Eski ve yeni değer izdüşümden geçer: görünmeyen bağlı kayıt "görmeye yetkiniz olmayan kayıt" olur, firma adı da öyle. Bağın `record_change` içinde nasıl yazıldığını İş 5 sabitler |
| Kişi adı | Adım alanlarındaki gönderen ve onaylayan adıyla görünür (14. karar). Dar role başka firmanın kişisi geçmişte, `created_by` ve `updated_by`'da ve `user` alanlarında "başka firmadan bir kişi" olur (**[0013]** 7) |
| İşlem listesi | En az bir görünen kaydı değiştiren işlemler; sayı görünen kayıtlardan |
| **İşlemi geri alma** (Ctrl+Z, yüklemeyi geri alma) | Aşağıda |
| Dışa aktarma | Aynı süzgeç, `export`, yalnız görünen sütunlar |
| İçe aktarma | Eşleşme aynı süzgeçle; `restrict_to_party` geniş rolü daraltır, dar rolü genişletmez |
| Toplu yama | Her satır ayrı; görünmeyen satır `not_found` |
| Tanımın ekrana giden hali | İş 6 ham tanımı değil `viewDefinition(access, definition)` çıktısını gönderir: erişilmeyen modül ve türler, gizli alanlar, onlara dayanan sütun, süzgeç ve koşullar yoktur; kalıcı süzgeci gizli alana dayanan görünüm sunulmaz |
| Yedek paketi (İş 9) | Bütün projeyi verir; yalnız hesap sahibi. `export` yetmez |
| Uzun işler (İş 8) | İş çalışırken ve dosya indirilirken yetki yeniden sorulur; biçimi İş 8'in tasarımındadır |

**İşlemi geri alma** bir yazmadır; her satır **bugünkü** yetkiyle, §3 ve §6 kurallarıyla sorulur:

- Güncellemenin tersi `update`, silmenin tersi `delete` ister.
- Açmanın tersi `delete` ister; **ya da** kişi satırı bu işlemde kendisi açtıysa, bugün o türde `create` yetkisi varsa ve satır **dokunulmamışsa** ona da izin verilir. Yoksa yanlış sayfadan 50 kaynak yapıştıran inspektör Ctrl+Z yapamazdı: hazır rollerin dokuzunda açılabilen ama silinemeyen tür vardır.
- **Dokunulmamış**, satır `for update` ile kilitlendikten sonra şunların hepsi demektir:
  1. `record_change` içinde bu kayda ait, `operation.actor_id` değeri **başka** bir kişi olan satır yok (kişinin kendi sonraki düzeltmeleri engellemez);
  2. kaydı gösteren canlı `record_link` ve onu üst kayıt sayan (`parent_id`) canlı kayıt yok; aynı işlemde açılıp birlikte geri alınanlar sayılmaz;
  3. `step_instance` satırı ve ilk durum dışında (`from_state` dolu) `state_history` satırı yok;
  4. kayıt silinmemiş ve kişinin kapsamında.
  Arka planda yenilenen `derived` geçmişe yazılmadığı için dokunma sayılmaz; `version` ya da `updated_at` bu yüzden ölçüt değildir. Kilit, denetimle silme arasında yeni bağ ve yazmayı durdurur. Bağlı kayıt silinemez kuralı ayrıca geçerlidir.
- Alan yetkisi yalnız **kişinin yazdığı** alanlar için sorulur. Motorun aynı işlemde yazdıkları (otomatik doldurma, Faz 2'de kural) onlarla birlikte geri döner; motorun açtığı satır da dokunulmamış olmalıdır. Cevapta kişinin görmediği alan ve kayıt sayılmaz.
- Bunun için İş 5, `record_change` satırına kaydın **açıldığını** ve değeri **kişinin mi motorun mu** yazdığını işler. Geçmiş değişmediği için bu bilgi sonradan eklenemez.
- Koşulu sağlamayan tek satır varsa **bütün işlem** 403 ile reddedilir; ileti sayı ve kimlik vermez. Sonucu: 200 satırlık düzenlemenin bir satırı sonradan başka firmaya geçtiyse işlemi yalnız geniş yetkili biri geri alabilir. Arada değişmiş alanlar İş 5'teki gibi atlanır, listesi izdüşümden geçer.

### 10. Dolaylı sızıntı yolları

| Yol | Karar |
| --- | --- |
| Gizli alana göre süzme, sıralama, arama; gizli alana yazıp "değişmedi" cevabı alma | Değere bakılmadan bilinmeyen alan gibi reddedilir |
| Türetilmiş değer, `visible_when` | Bulaşma (§5) |
| Görünmeyen kayıtlardan toplanan değer | **Gizlenmez:** görünen kaydın kendi bilgisidir; kişi başına ayrı hesap yapılmaz (kural 10) |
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
  | { kind: 'people'; level: 'manager' | 'owner' }   // [0013]
  | { kind: 'definition'; level: 'view' | 'edit' }
  | { kind: 'roles' }
  | { kind: 'record'; action: RecordAction; type: (input: I) => string }
  | { kind: 'records' }                              // tür isteğin içinden bilinmiyor: geri alma, genel arama
```

Yetki kapsamın içinde, işleyiciden önce sorulur; ret işleyiciyi çağırmaz. `record` ve `records` türündeki işleyici **`ScopedDb` almaz**, yalnız `RecordGrant` isteyen kayıt işlevlerini alır. `records` türünde izni işleyici, `access` nesnesinden her tür için ayrı ister; istemeden kayıt işlevi çağıramaz.

**Test üç kattır:**

1. **Derleme ve kayıt anı:** `access` yazılmamış rota derlenmez; tip zorlanırsa `projectRoute` açılışta hata atar.
2. **Rota tablosu ve davranış:** test `app.routes` listesini gezer. `/api` altındaki her rota ya `projectRoute` ile kaydedilmiştir ya gerekçeli açık listededir. Her bildirim elle yazılmış beklenen tabloyla karşılaştırılır (`project` ve `records` ayrıca gerekçe ister) ve rolsüz üye, dar kapsamlı üye, yönetici, rolsüz hesap sahibiyle çağrılır; ret gerekende işleyici çağrılmamalıdır. Bildirimsiz bir rota ekleyip testin düştüğü de sınanır.
3. **Kanarya:** başka firmanın kayıtlarına ve gizli alanlara işaret metinleri yazılır; dar kapsamlı kişiye dönen her başarı ve hata cevabında aranır. Veri kümesinde A'ya kesilmiş talepte B'nin kaynağı bulunur. İş 4'te süzgeçle, İş 5'ten sonra tablodaki bütün kayıt rotalarıyla çalışır.

**Önbellek.** `compileAccess` sonucu tanım **sürümü** kimliğiyle bellekte tutulur (en çok 200). Saklanan sürüm değişmediği için eskimez. Önbelleğe kapsam açıldıktan sonra bakılır.

**Yetki istek sürerken değişirse.** Yetki oturumda saklanmaz, her istekte yeniden hesaplanır; değişiklik bir sonraki istekte geçerlidir, oturum kapanmaz. Süren okuma başladığı yetkiyle biter. Yazan rotada `projectRoute` önce proje satırını `for share` ile kilitler (karar 0011 §4), **sonra** `app_project_access`'i ve geçerli sürümü yeniden okur. Üye çıkarma, rol değiştirme (**[0013]** §10) ve tanım değişikliği aynı satırı `for no key update` ile kilitlediği için ya yazma önce biter ya reddedilir.

### 12. Rolleri kim değiştirir

Rol yönetimi **aynı rolde** `definition: "edit"`, `manage_users: true` ve `party_scope: "all"` ister (`adminRoleKeys` ölçütü). `manage_users`'ın "PROPOSED" işareti kalkar.

| | Hesap sahibi | Proje yöneticisi |
| --- | --- | --- |
| Rol açma, kopyalama, adlandırma, yetki değiştirme, kaldırma | Evet | Aşağıdaki sınırlarla |
| Yönetim yetkili role (`definition: "edit"`, `manage_users`, `ai_spend`) dokunma ya da bir rolü böyle yapma | Evet | Hayır |
| Kendi taşıdığı role dokunma | Evet | Hayır |
| Kendisinde olmayan yetkiyi verme | Evet | Hayır |

Denetim yamanın yoluna değil **sonucuna** bakar: `accessDiff(önceki, sonraki)` her rolün kazandığı ve yitirdiği yetkileri çıkarır; kazanılan, yöneticinin kendi etkili yetkisinin içinde olmalıdır. Kapsamı `own`'dan `all`'a çevirmek tek sözcüktür, ama bütün firmaları açar. Fark kilitsiz hesaplanır; **karşılaştırma, kişinin kilit altında yeniden okunan rolleriyle yinelenir.** "Yönetim yetkili rol" ölçütü **[0013]** `app_role_is_restricted` ile aynıdır ve onunla karşılaştırılarak sınanır.

### 13. Rol değişikliği bir tanım yamasıdır

İstek yama değil **niyet** taşır: `create`, `copy`, `rename`, `grants`, `remove`. Yamayı sunucu karar 0006 biçiminde kurar ve yalnız `/roles` ile rolün geçtiği listelere yazar. Ekran değişiklikleri biriktirir, tek "Kaydet" tek yamadır.

**Akış:**

1. `{ id, baseVersionId, change, confirmed }`. `id` yamanın kimliğidir; aynı kişi aynı istekle tekrar gelirse 200, içerik farklıysa 409 `conflict`.
2. Kilitsiz: temel sürüm okunur, yama kurulur, `applyPatch` ve `accessDiff` çalışır.
3. `confirmed` doğru değilse hiçbir şey yazılmaz, etki döner: kim ne kazanıyor, ne yitiriyor, kaç davet geri çekilecek. Ekran bunu gösterip aynı isteği onayla yollar; ayrı bir önizleme uç noktası yoktur.
4. Kilit: hesap satırı `for share`, proje satırı `for no key update` (`app_definition_lock`); yetki ve karşılaştırma yinelenir. Geçerli sürüm `baseVersionId` değilse 409 `definition_changed`: eşzamanlı ikinci değişiklik yeniden yüklenir, kendiliğinden birleştirilmez.
5. `definition_version` (`source = 'screen'`), `definition_patch` (`applied`, etkisiyle), `operation` (`definition_change`) yazılır; `app_definition_activate` sürümü geçerli yapar (§14). Tek işlemdir.

Rolün kimliğini **sunucu** üretir (`role_` ve 12 rastgele onaltılık hane); kaldırılmış rolün kimliği böylece yeniden doğmaz. Aynı adda ikinci rol açılmaz. Projede en çok 50 rol, 24 saatte 50 rol değişikliği (silinemeyen sürümleri sınırlar).

**Kopyalama** yetkileri ve kaynağın bulunduğu `editable_by` listelerini kopyalar; yoksa kopya "İnspektör" talep tarihini yazamaz ve NDT talebi açamazdı. Kişi alanlarının seçilebilir rol listelerine de eklenir. Rol ekranında `editable_by` taşıyan alanın kutusu aynı listeye yazar; dolu bir liste buradan da boşaltılamaz (409 `role_has_duty`). Adım görevleri kopyalanmaz; onları düzenleme Faz 2'dedir.

Yöneticinin veremeyeceği yetkiler kopyadan düşer ve etkide sayılır. Bu yüzden 4-1, `project_manager`'ı `ndt_request.request_date` listesine ekler. Öteki dört liste (`welder_no`, `rt_category`, `cancel_flag`, `scope_exception_reason`) bilerek değişmez: bunlar kaynak ve kalite mühendisinin kararıdır, hiçbiri zorunlu değildir, kopya yeni kayıt açabilir. Onları içeren kopyayı hesap sahibi yapar.

**Kaldırma:**

- Üyesi olan rol için `moveTo` zorunludur (409 `role_in_use`). Her etkin üye **[0013]** `app_role_check` ve çağıran hesap sahibi değilse `app_member_touchable` denetiminden geçer; uymayan varsa hiçbir şey yazılmaz. **Pasif** üyeden rol yalnız çıkarılır, hedef verilmez ve denetim aranmaz: yeniden etkinleştirmede roller zaten baştan seçilir, yoksa ayrılmış iki kişi rolün kaldırılmasını sonsuza kadar kilitlerdi. Rolü taşıyan açık davetleri aynı işlev geri çeker (§14).
- Rol, geçtiği listelerden çıkarılır. Dolu bir listeyi boşaltacaksa ya da rol bir **muayene noktasında** (`points`, muayene planı) geçiyorsa kaldırma reddedilir (409 `role_has_duty`, yerler sayılır): boş onay listesi "onay gerekmez" demektir, silinen nokta kalite şartını sessizce düşürür. Yalnız bildirim alıcı listesi boşalabilir, etkide yazar. Görevler hedef role **aktarılmaz**; yoksa inspektörler kendiliğinden onay yetkisi kazanırdı.

**"Tanımı düzenleyebilecek kimse kalmıyor":** sonuçta en az bir yönetici rolü kalmalıdır (409 `no_admin_role`, hesap sahibi için de). Yönetici rolü taşıyan etkin üye varsa değişiklikten sonra da kalmalıdır (409 `no_definition_editor`; hesap sahibi ancak bu rolü taşıyorsa sayılır). Üye çıkarma bu yüzden **engellenmez**, uyarılır (**[0013]** §7): ayrılan kişinin erişimini kapatmak beklemez ve hesap sahibi projeyi her zaman düzenleyebilir.

**Geri alma.** Yalnız geçerli sürümü yazan, yani **son** rol değişikliği geri alınır (409 `not_latest`); eski sürüm yeni sürüm olarak yazılır (`source = 'revert'`, `reverts_patch_id`). Yama satırına gerçek ters yama yazılır: değişen her yerin eski değeri; `applyPatch` sonucu eski belgeyi vermelidir.

- Aynı yetki denetiminden geçer: sahibin aldığı yetkiyi yönetici "geri al" ile kendine veremez.
- **Roller geri gelir, kişiler gelmez:** kaldırma geri alınınca üyeler taşındıkları rolde, davetler geri çekilmiş kalır; ekran söyler. Rol **açma** geri alınırken rolde etkin üye varsa 409 `role_in_use`; önce kişiler başka role alınır. Pasif üyeden rol çıkarılır, açık davet geri çekilir.

**Paketten gelen rol.** Etiketi ve yetkileri değiştirilebilir, `package` değeri değişmez (karar 0002: projedeki kopya müşterinindir). Projede açılan rol pakete ait değildir: tanım şemasında `package` isteğe bağlı olur, yokluğu "projenin kendi rolü" demektir; paket dosyasında zorunlu kalır.

### 14. Veri tabanı ve kurulumun geri alınması

Yeni tablo yoktur. §8'deki iki sütun `(sütun, project_id)` → `party` bileşik yabancı anahtarıyla gelir. İşlevler 0008 ve 0009 kurallarıyla yazılır:

| İşlev | Ne yapar |
| --- | --- |
| `app_definition_lock(p_token_hash, p_project_id)` | İki geçişli denetim, iki kilit; **[0013]** düzeyini ve geçerli sürümü döndürür |
| `app_definition_activate(p_token_hash, p_project_id, p_patch_id, p_from_role, p_to_role)` | Yalnız **rol değişikliği ve geri alınması**. Tabanı ve sonucu dolu yama ister; ortak koşullar aşağıda. Sahip değilse yönetim yetkili roller ve kendi rolleri iki sürümde aynı olmalı. `p_from_role` yeni sürümde bulunmamalıdır: pasif üyelerden çıkarılır; etkin üyelerde, §13 denetiminden geçerse, yeni sürümde bulunan `p_to_role` ile değişir; onu taşıyan açık davetler geri çekilir (`app_invitations_withdraw`). Taşınan üye ve geri çekilen davet sayısını döndürür; `impact` içindekinden farklıysa işleyici hata döner ve her şey geri alınır. Sonunda geçerli tanımda olmayan rol taşıyan üye kalırsa `roles_orphaned` |
| `app_install_set_definition(p_token_hash, p_project_id, p_patch_id)` | Yalnız **kurulum ve geri alınması**, yalnız hesap sahibi. Tabanı boş yamada sonucu geçerli yapar, sonucu boş geri almada boşaltır. Rollere bakmaz |

**Ret koşulları.** İki yazan işlev de `READ COMMITTED` dışında `QK012`, geçersiz argümanda `QK010` verir, kişi ve hesap denetimini kilitsiz ve kilit altında yapar (`not_authenticated`, `not_found`, `forbidden`), ve kilit altında şunların hepsini arar; biri eksikse hiçbir şey değişmez:

| Koşul | Rol değişikliği | Kurulum | Kurulumun geri alınması |
| --- | --- | --- | --- |
| Proje etkin | Evet | Evet | Evet |
| Yama bu projede, `decided_by` çağıran kişi, `decided_at = now()` (aynı işlem) | Evet | Evet | Evet |
| Geçerli tanım | Yamanın tabanı | **Boş** | Yamanın tabanı |
| Yamanın biçimi | Taban ve sonuç dolu, `applied` ya da `reverted` | Taban boş, `applied` | Sonuç boş, `reverted` |
| Sonuç sürümü | Bu projede, `parent_id` = taban, `source` `screen` ya da `revert` | Bu projede, `parent_id` boş, `source = 'package_install'` | Yok |
| Çağıran | Sahip ya da yönetici | Yalnız sahip | Yalnız sahip |
| Ret | `invalid_patch` | `invalid_install` | `invalid_revert` |

"Geçerli tanım boş" koşulu olmasaydı, kurulu ve rolleri değiştirilmiş projede yeni bir kurulum yaması tanımın tamamını değiştirebilirdi; `source` değerini uygulama yazar ve tetikleyici projede tanım olup olmadığına bakmaz.

Uygulama rolünden `project.current_definition_id` üzerinde `UPDATE` geri alınır. Böylece **[0013]**'ün "tanım erişimin girdisidir" sınırı kapanır: hatalı bir işleyici, yönetim yetkisi ekleyen bir tanımı geçerli yapamaz. SQL yalnız bu dar değişmezi korur (kural 6). `decided_at = now()` koşulunu yeni yamalarda tetikleyici değil işlev arar; işlev aynı kişiyi de aradığı için başkasının yaması kullanılamaz.

**Kurulumun yeni işlem sırası** (davranış ve cevaplar değişmez):

- Kurulum: sürüm, yama, `operation`, `app_install_set_definition`, `app_project_install_roles` (geçerli sürümü yamanın sonucu olarak görür).
- Geri alma: rolleri say, yama, `operation`, `app_install_set_definition` (boşaltır), `app_project_uninstall_roles` (geçerli tanım boşken çalışır ve rolleri boşaltır). Bugün boşaltma yamadan öncedir; yama satırının tetikleyicisi geçerli sürüme bakmadığı için sıra değişebilir.

Öteki sonuçlar:

- `INSTALL_TABLE_CLASSES` **değişmez**. `source <> 'package_install'` olan sürüm ve kurulum dışı yama zaten engeldir: **ilk rol değişikliğinden sonra kurulum geri alınamaz**, değişiklik geri alınsa bile. Rol ekranı ilk kaydetmeden önce söyler; "geri alınamıyor" iletisine bu neden eklenir.
- Kurma ve geri alma hesap sahibinde **kalır**. Karar 0012 §6'nın öngördüğü `definition: "edit"` uygulanamaz: kurulumdan önce rol yoktur.

### 15. Uç noktalar ve ekran

| Uç nokta | Yetki | Not |
| --- | --- | --- |
| `GET /api/projects/:projectId` (genişler) | `project` | `access.permissions`: modüller, eylemler, `definition`, `manageRoles` |
| `GET .../roles` | `definition`, `view` | Roller, kullanılabilir modül ve türler, son değişiklik (kim, ne zaman, geri alınabilir mi). Kişi sayıları yalnız `manageRoles` ile |
| `POST .../roles/change` | `roles` | 200 etki (onaysız), 201 uygulandı |
| `POST .../roles/revert` | `roles` | `{ id, patchId }` |

Yeni kodlar: 403 `role_escalation`, `party_not_allowed`, `field_read_only`; 409 `definition_changed`, `not_latest`, `role_in_use`, `role_has_duty`, `role_name_taken`, `no_admin_role`, `no_definition_editor`, `role_limit_reached`; 422 `role_rejected` (doğrulayıcı; yalnız kod ve yer); 429 kişi başına saatte 60. En sık ret: adımda görevli rolün okuma yetkisi kapatılır; ileti "Bu rol şu adımlarda görevli olduğu için kaydı görmesi gerekir" der. Doğrulayıcıya üye sayıları (`roleMembers`) verilmez: yeni projede onaylayıcı rollerin çoğu boştur ve her değişiklik reddedilirdi. Günlüğe kimlikler ve eylem yazılır; anahtar, değer ve etiket yazılmaz. Rol değişikliği 1 saniyenin altındadır (hedef).

**"Roller" ekranı:** solda roller ve kişi sayısı, sağda modüller, türler ve altı eylem, kapsam ("Bütün firmalar", "Yalnız kendi firması", "Yalnız atanan işler"), gizli ve salt okunur alanlar. Dokunulamayan rol ve verilemeyen yetki nedeniyle kapalı görünür. Kaydetmeden önce etki, son değişiklikte "Geri al". Metinler iki dildedir.

## Kabul ölçütleri: ne nerede sınanabilir

İş 4 bittiğinde yalnız son iki satır bitmiş sayılır; ötekiler son sütundaki işler de geçince işaretlenir.

| Ölçüt | İş 4'te | Sonra |
| --- | --- | --- |
| Taşeron başka firmanın kaydını listede ve tekil okumada göremez | Süzgeç, gerçek veri tabanında | İş 5, İş 6 |
| ... aramada göremez | Yok | İş 5 (eski numara), İş 6 |
| ... dışa aktarmada göremez | Yok | İş 8 |
| Gizli alan yanıtta yer almaz | İzdüşüm ve bulaşma işlevleri | İş 5, 7, 8 |
| Salt okunur alana yazma reddedilir | Yazma denetimi işlevi | İş 5, 6, 8 |
| Rol değişikliği yeni sürüm oluşturur ve geri alınabilir | **Tamamı** | |
| Yetki denetimi olmayan uç nokta yakalanır | **Tamamı** | Kanarya İş 5'te rotalara bağlanır |

**İş 5'e önerilen ek ölçütler:** firma sütunları `data`'dan ayrışmaz; kanarya bütün kayıt rotalarında geçer; yetkisi kapatılan kişi eski işlemini geri alamaz ve görünmeyen satır içeren işlem geri alınmaz; silme yetkisi olmayan kişi kendi açtığı dokunulmamış satırları geri alır, başkası dokunduysa alamaz (§9, dört koşul ayrı ayrı); süren yazma üye çıkarmayla yarışınca reddedilir; bir kişinin aynı anda tek yazma isteği işlenir (yoksa üst üste binen `for share` kilitleri üye çıkarmayı geciktirir). Yetkiye değen öteki ölçütler (adım alanlarına yazma, kilitli hücreler, içe aktarmada taşeron) kendi işlerindedir.

## 0013'ün açık sorularına bağlı yerler

Numaralar `docs/acik-kararlar.md` içindekilerdir. Taslak hepsinde A ile yazıldı; 2, 4, 8 ve 9'un etkisi yoktur.

| Soru | A ise | B ise |
| --- | --- | --- |
| 1. Kim davet eder | Yönetici rolleri değiştirir, kaldırırken kişileri taşır | Yönetici rol düzenler, ama üyesi olan rolü kaldıramaz; iki işlevin düzey koşulu yeni düzeyi tanır |
| 3. Kabulde hemen girer | Kabul eden üyedir | Onay bekleyenin yetkisi yoktur; rol kaldırılınca onay bekleyen davet de geri çekilir |
| 5. Sahipliği bırakan kalır | Sahiplik yetkisi düşer, rolü kalır | Hiçbir yetkisi kalmaz |
| 6. Herkesin firması yazılır | Davetle gelen herkesin firması vardır | `all` rollü kişinin firması boş olabilir; açtığı kaydın `created_party_id` değeri boş kalır |
| 7. Kişi listesini kim görür | Dar role başka firmanın kişisi geçmişte ve seçme kutusunda adıyla görünmez; adım alanlarında görünür | Ad her yerde görünür, e-posta görünmez |

7-A'nın sonucu 0013 cevaplanırken söylenmelidir: kişi seçme kutusu, listeyi göremeyen rolde yalnız kendi firmasının uygun kişilerini gösterir. 0013'ün işlevleri uygulanmadan 4-5 ve sonrası başlayamaz.

## Testler

- **Hesap (birim):** on bir rolün elle yazılmış beklenen tablosu (dar roller §6'dan); iki rollü kişi; tanınmayan ve bozuk rol; hesap sahibi üyeliksiz, pasif, rollü; `definition` ve `manage_users` ayrı rollerde iken yönetici sayılmama; `grup.alan`, `bağlantı.ek_alan`; bulaşma: göstergeden gelen oran, yalnız sayan toplam, çözülemeyen bağımlılık; rol eklemek yetki azaltmaz.
- **Süzgeç (veri tabanı, satır güvenliği açık):** her kapsam ve yol; A'ya kesilmiş talepte B'nin kaynağı; silinmiş bağ ve silinmiş bağlı kayıt; ikinci adıma geçmeyen `via`; firması boş kişi ve kayıt; firması değişmiş kişinin eski kayıtları; başka proje.
- **Rol değişikliği:** beş niyet; eşzamanlı iki değişiklik; tekrar istek; on bir rolün her birini kaldırma; her yükseltme denemesi, geri almayla olan dahil; kilit beklerken rolü alınan yönetici; ters yamanın eski belgeyi vermesi; yarıda hata.
- **Kurulum:** 3c'nin API davranış testleri yeni işlem sırasıyla değişmeden geçer. Geçerli tanımı uygulama rolüyle doğrudan güncelleyen veri tabanı testleri (`db/tests/install-roles.test.ts`, `db/tests/helpers/install.ts`) yeni işlevi çağırır; anlamları ve beklentileri korunur, ret koşulları tablosunun her hücresi ayrı sınanır.
- **Yarış:** üye çıkarma ve rol kapatma ile yazma (İş 4'te deneme rotasıyla); sürekli yazan kişinin çıkarılması; rol kaldırma ile davet kabulü.
- **Şema:** her yeni kural için bozma testi, Python ve TypeScript aynı sonuç; `extend_roles` ile gelen `readonly_fields`.

**Bozma testleri** (her biri en az bir testi düşürmelidir):

1. Tanınmayan rol okutur; iki rol tek torbada birleşir.
2. `via`'nın `party` alanı yok sayılır; `via` iki adım izlenir.
3. `shared` kapsam listesine bakmaz (üçüncü taraf bütün WPS'leri görür).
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
21. Rol kaldırma açık daveti geri çekmez; pasif üye kaldırmayı engeller.

## Parçalar ve sıra

Her parça ayrı dalda biter ve yazmayan bir ajana denetletilir.

| Parça | İçerik | Ön koşul |
| --- | --- | --- |
| **4-1 Şema ve paketler** | Tanım **ve paket** şeması (`role_extension` dahil), doğrulayıcı (sahiplik denetiminde paketi olmayan rol), iki birleştirici (`compose.ts`, `compose.py`), bağımlılık işlevi, tipler; paketlerin yeni değerleri (§6 tablosu, `request_date`, NDT firmasının `update` yetkisi) ve sürümleri; `docs/03` | Bu taslağın denetimi; 2, 3, 4. cevap. 1. cevap gelmezse atama yolu olmadan |
| **4-2 Yetki hesabı** | `compileAccess`, `effectiveAccess`, izdüşüm, yazma denetimi, `accessDiff` | 4-1'in şeması |
| **4-3 Süzgeç** | `row-filter.ts`, iki sütun, kanarya, hız ölçümü | 4-2 |
| **4-4 Uç nokta kapısı** | `projectRoute.access`, kilitten sonra yeniden okuma, önbellek, var olan rotaların taşınması | 4-2 |
| **4-5 Veri tabanı işlevleri** | Üç işlev, yetki daraltması, kurulumun yeni sırası, kırılan veri tabanı testlerinin uyarlanması | 3d ana dalda |
| **4-6 Rol değişikliği, sunucu** | Niyetler, korumalar, geri alma | 4-4, 4-5 |
| **4-7 Ekran ve birleştirme** | Ortak web dosyaları, "Roller" ekranı, uçtan uca test, dokümanlar | 4-6 |

4-3, 4-4 ve 4-5 aynı anda yazılabilir. 5 ve 6. sorunun cevabı hiçbir parçayı bekletmez: 5'in iki seçeneği arasındaki fark bir satırdır, 6 İş 7'de uygulanır.

**Güncellenecek dokümanlar:** `docs/01` satır 81 ile 92, `docs/03`, `docs/04`, `docs/05` (İş 4 ve 5 ölçütleri), karar 0011, 0012 §5, §6 ve §9, 0013, `docs/sozluk.md`, `CLAUDE.md`, `account-owner.ts` yorumu.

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
| Kayıt ve firma eşlemesi için ayrı tablo | Bugün en çok iki firma alanı var; iki sütun yeter ve ölçümde hızlı. Üçüncü alan gerekirse yeniden ele alınır |
| Geri almada kişileri de döndürmek | Kişi başına liste, iki yönlü SQL denetimi ve atlananlar raporu gerektirirdi; kabul ölçütü istemiyor |
| Kurulumu ve rol değişikliğini tek işleve koymak | "Ölü rol kalmasın" denetimi, rolleri henüz boşalmamış geri almayı kilitlerdi |

## Bu işte olmayanlar

Kayıt uç noktaları (İş 5); adım yetkisinin uygulanması ve düzenlenmesi, göstergelerde kapsam (Faz 2); bakiye (Faz 3); tanımın öteki parçalarının düzenlenmesi; kişiye özel istisna; kurulu projeye yeni paket sürümü.

## Bilinen sınırlar

- **Kurulu projeler eski tanımla kalır:** yeni kurallar onları geçersiz sayar, rol değişikliği yapılamaz, dar roller eksik görür, `third_party` ise `all` kapsamıyla **geniş görmeyi sürdürür**. Bugün yalnız deneme projesi olduğu varsayıldı; 4-1 ilk gerçek kullanıcıdan önce bitmelidir.
- **On bir hazır rolün dokuzu kaldırılamaz** (sayıldı): `project_manager` tek yönetici rolüdür; `qc_engineer`, `welding_engineer`, `construction_engineer`, `ndt_contractor`, `client_qc`, `qc_inspector`, `client_commissioning` bir listede tek başınadır; `third_party` yalnız muayene noktası taşır. Adım görevleri düzenlenebilir olunca (Faz 2) çözülür. Kimseye verilmeyen rolün zararı yoktur.
- Sonradan eklenen alan, onu okuyan her role açılır (§2). Alan ekleme ekranı gelince alana "hassas" işareti o işte değerlendirilir.
- Benzersizlik hatası ve otomatik numaradaki boşluklar, görünmeyen kayıtların varlığını belli eder.
- Kaydın firması değişince eski firma kaydı göremez olur.
- Firması yazılmamış ve başka firmadan personel dar role görünmez; taşeron, ana yüklenicinin açtığı punch'ta "açan kişi"yi göremez.
- 3-A ile bulaşma, talepteki "raporlanan kaynak sayısı"nı (`ndt_request.reported_count`) da NDT firmasından gizler, çünkü kaynağın gizlenen sonucundan sayılır. Bilerek böyledir: sayı, aynı kaynağa başka firmanın verdiği sonucu da içerebilir. Firma ilerlemesini kendi raporlarından görür.
- Yedekten geri yükleme (İş 9) tanımı geçerli yapmak için kendi dar işlevini getirir: uygulama rolü sütunu artık yazamaz, buradaki iki işlev de ona uymaz.
- Rol değişikliğinin yaklaşık 200 ms'lik eşzamanlı hesabı açık işlemde, ama kilitten önce çalışır. Karar 0011 §4'ten bilinçli sapmadır: tanım kapsam açılmadan okunamaz. İstek sınırı korur.
- Sürekli yazan bir kişinin üst üste binen kilitleri, onu çıkarma isteğini 5 saniyede 503'e düşürebilir; yeniden denenir. Kalıcı çözüm İş 5'in ek ölçütündedir.
- Veri döndüren bir rota `project` ya da `records` bildirilirse gerekçeyi insan yazar; yanlışı kanarya ve denetçi görür.

## Proje sahibine sorulacak iş kararları

`docs/acik-kararlar.md` dosyasına, oradaki dokuz soru cevaplanınca eklenir.

| Soru | Taslaktaki | Öteki seçenekte değişen |
| --- | --- | --- |
| 1. "Atanan iş" ve onunla açılanlar | Seçilmedi (§7) | Şemadaki atama yolu, paket |
| 2. Taşeron WPS, hat ve izometriye bakabilsin mi | A: hepsine; role `isometrics` modülü eklenir | `via` ile yalnız kendi kaynağının geçtikleri |
| 3. NDT firması talebindeki kaynağın nesini görsün | A: çap, kalınlık, malzeme gibi özellikler; role `weld_log` modülü eklenir, kaynakçı ve muayene alanları gizlenir | Yalnız kaynak numarası (modülsüz okuma) |
| 4. Taşeron NDT raporunu açabilsin mi | A: hayır | `via: [{ "link": "welds", "party": "company" }]`; PDF bölünemez |
| 5. Rolü olmayan hesap sahibi kayıt değiştirsin mi | A: kendine rol versin | §2'de altı eylemin hepsi |
| 6. Kaynak başka taşerona geçince eski geçmiş | A: yeni taşeron hepsini görür | Geçmiş, `party_field`'ın son değişiminden sonrasıyla sınırlanır |

NDT firmasının **bütün** talepleri görmesi seçenek olarak sunulmaz: kapsam rolün bütün eylemlerine uygulanır ve `all` ona rakibinin raporunu değiştirme yetkisi verirdi. İstenirse yalnız okuyan ikinci bir rol açılır; §2'deki birleşim kuralı bunu destekler.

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
| Karar 0013 §7 ile İş 4 maddesi (2) | Son yöneticinin çıkarılması bir yerde engellenmez, ötekinde korumaya girer | §13 |

## Birinci denetimden sonra değişenler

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
