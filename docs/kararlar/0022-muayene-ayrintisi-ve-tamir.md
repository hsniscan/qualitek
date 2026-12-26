# 0022: Muayene ayrıntısı, hatalar ve kayıttan türetilen satırlar

Durum: **taslak; tasarım denetimi ve dar yeniden bakış kapandı** (23 Aralık 2026; "Denetimden sonra değişenler"). Bundan sonra kod denetlenir. Parça 4-1c: `piping` **1.7.0** (1.6.0 diye yazılmıştı; o numarayı 137. karar aldı, karar 0024 §5.1) (kişinin girdiği sütunlar, flanş ve tork; sayım, hatalar, tamir, kesme, yeniden kaynak). 1.4.0 yalnız NDT kurallarını ve onların istediği alanları taşır (karar 0023; 24 Aralık 2026): `mt_pt` ve `ut` yöntemleri, `group_rate`, `group_rule`, `vt_rate`, `vt_rule`, `technique`. NDT kurallarının ölçütleri ve standart kalıpları karar 0023'tedir. Kararlar: 58, 69, 71 ile 76 ve proje sahibinin aynı gün verdiği ek kararlar (aşağıda). Karar 0020 §9'un flanş, dişli ve tork bölümü geçerlidir ve 1.7.0'a girer; **sayım tablosunun yerini §6 alır**.

## Bağlam

Weld log bugün VT'nin yalnız sonucunu, NDT'nin yalnız oranını ve sonucunu gösterir; o oranı da kaynağın kendi yüzdesi gibi okur (§7). Bir raporda kaynak başına tek hata yazılabilir. Tamir, `is_repair` işareti ve elle kurulan bir bağdır; satırı kim, nasıl açar ve neyi sayar belli değildir.

**Proje sahibinin kararları:**

1. VT ve bütün NDT yöntemleri weld log'da ayrıntılı sütunlardır. VT: tarih, rapor no, sonuç. NDT: oran, talep no, rapor no, tarih, sonuç. UT ve MT listeye eklenir.
2. RT, UT ve PAUT'ta bir kaynaktaki bütün hatalar ayrı ayrı girilir (tip, boy, yer; UT ve PAUT'ta yükseklik ve derinlik de). Tabloda toplam tamir boyu yazar, döküm ayrı açılır.
3. Reddedilen kaynaktan yetkili kişi yeni satır açar; kendiliğinden açılmaz. Üç tür: Tamir (R1), Kesme (C1), Yeniden kaynak (RW1). Türü kişi seçer, program önerir.
4. Hazır rollerde kalite mühendisi ve kaynak mühendisi açar. Bu hak "Roller" ekranından başka role, gerekirse taşerona verilebilir.
5. Tamir satırı adede ve inç-dia'ya katılmaz. C1 ya da RW1 açılınca eski kaynak "kesildi" olur ve bitmiş sayılmaz; yenisi kaynatılınca bağlantı yeniden bitmiş olur. Toplam adet hep birdir.
6. İki tamirden sonra program kesmeyi önerir; sayı projenin ayarıdır. Kesilenin numarası `W04C1`'dir, aradaki tamirler numaraya girmez.
7. Ret olmadan da satır açılır ve nedeni yazılır. Revizyon ya da hasar gibi **retsiz** bir nedenle kesilen kaynak C1 değil **RW1**'dir.
8. NDT oranı bir kaynağın değil, **aynı gruptaki kaynakların** oranıdır: %10 RT, 100 kaynaktan 10'unun çekilmesi demektir; çekilen kaynağın tamamı çekilir. R ve C satırları grubun oranına bağlı değildir, muayeneleri zorunludur (hangisi: 14. karar).
9. Tamirin reddi yeni ceza doğurmaz, C1'in reddi doğurur.
10. Retsiz nedenle açılan RW'de RT zorunlu değildir: yeni kaynak gibi grubun oranına uyar.
11. Tamir satırı fit-up'tan geçmez; kesme ve yeniden kaynak geçer.
12. Yeni satırda WPS boş gelir.
13. Geçen ay kaynatılıp bu ay kesilen kaynak, geçen ayın adedinden düşer.
14. R ve C satırlarında **bir muayene yeter:** alın ve oluk kaynağında (BW, GW) RT, UT ya da PAUT'tan biri; soket, köşe ve öteki tiplerde MT ya da PT'den biri. Hangisi olduğu fark etmez. (Önceki "kesinlikle RT" ve "reddeden muayene yinelenir" sözlerinin yerine geçer.)
15. %10 **bütün projenin** kaynaklarından sayılır, taşeron ayrımı yoktur. Oran boru sınıfına, basınç sınıfına ve benzerlerine göre değişir; bu oranlar ayarlanabilen bir kural sayfasında durur.
16. Test paketinin NDT'si, paketteki iş bitince tamamdır: zorunlu muayeneler kabul edilmiş ve açık ret kalmamış. Grubun açığı yalnız uyarıdır.
17. NDT sütunlarını raporlardan dolduran hesap öne alınmaz, Faz 2'de kalır.
18. Ekranda "grup oranı" değil **"NDT oranı"** yazar. VT, RT, UT ve PAUT'un her birinin kendi oranı vardır; MT ile PT'nin oranı **tektir**.
19. RT, UT ve PAUT **birbirinin yerine geçer**, birinin yapılması yeterlidir. Proje ayarıdır: şartname isterse kapatılır ve her biri kendi gereğini ister.

## Karar

### 1. Kayıttan türetme: tanımdaki yeri

Motorda "tamir" ya da "kaynak" sözü geçmez. Bir kayıt türü `derive` taşıyabilir: "bu türün bir kaydından, aynı türden yeni bir kayıt açılabilir". Kayıtlar **tek sıralı bir zincir** oluşturur: ilk kayıt, ondan açılan, ondan açılan. Bir kaydın aynı anda en çok bir canlı ardılı vardır ve yeni satır yalnız zincirin **son** kaydından açılır.

Neden zincir: sahada aynı bağlantının işleri art arda yapılır. W04 reddedilir, R1 yapılır, o da reddedilirse R2. Aynı kaynaktan yan yana iki tamir satırı açılabilseydi hangisinin son hali olduğu bilinmez, aynı anda basan iki kişi de iki satır açardı.

```json
"derive": {
  "label": { "tr": "Yeni satır aç", "en": "Open new row" },
  "number_field": "weld_no",
  "fields": {
    "source": { "id": "derived_from", "label": { "tr": "Aslı" } },
    "first":  { "id": "first_row",    "label": { "tr": "İlk kaynak" } },
    "kind":   { "id": "row_kind",     "label": { "tr": "Satır türü" } },
    "count":  { "id": "row_no",       "label": { "tr": "Kaçıncı" } },
    "state":  { "id": "row_state",    "label": { "tr": "Satırın hali" } }
  },
  "when":     { "all": [ { "not": { "field": "weld_type", "in": "settings.non_weld_joint_types" } },
                         { "field": "cancel_flag", "is": null } ] },
  "reason_field": "derive_reason",
  "states": { "continued": { "tr": "Devamı var" }, "replaced": { "tr": "Kesildi" } },
  "follow": ["iso", "spool", "line", "area", "test_package", "cancel_flag", "cancel_reason"],
  "copy": ["scope", "company", "weld_type", "location", "piping_class", "fluid_code", "size_inch",
           "thickness_mm", "service_class", "material_band", "vt_rate", "vt_rule", "position", "sides", "ndt.group_rate", "ndt.group_rule"],
  "kinds": [
    { "id": "repair", "label": { "tr": "Tamir" }, "suffix": "R", "number_from": "base",
      "when": <reddedilmiş>,
      "set": { "rt_category": "repair", <zorunlu muayene> } },
    { "id": "cut", "label": { "tr": "Kesme" }, "suffix": "C", "number_from": "first", "replaces": true,
      "when": <reddedilmiş>,
      "suggest_when": { "all": [ { "field": "row_kind", "is": "repair" },
                                 { "field": "row_no", "gte": "settings.max_repairs" } ] },
      "set": { "rt_category": "repair", <zorunlu muayene> } },
    { "id": "reweld_rejected", "label": { "tr": "Yeniden kaynak (ret nedeniyle)" }, "suffix": "RW",
      "number_from": "first", "replaces": true, "reason": true,
      "when": <reddedilmiş>,
      "set": { "rt_category": "repair", <zorunlu muayene> } },
    { "id": "reweld", "label": { "tr": "Yeniden kaynak (başka neden)" }, "suffix": "RW",
      "number_from": "first", "replaces": true, "reason": true,
      "when": { "not": <reddedilmiş> },
      "set": { "rt_category": "process" } }
  ]
}
```

`<reddedilmiş>` (`any` ile yazılır): `vt_result` "Ret", **ya da** kaynak muayenesi adımı reddedilmiş (`inspection_state is welding:rejected`), **ya da** bir NDT yönteminin sonucu "Ret". Fit-up reddi sayılmaz: o aşamada kaynak yoktur. Beş yerde yinelenmesin diye bir kez adıyla yazılır (`"facts": { "rejected": { "any": [...] } }`) ve `{ "fact": "rejected" }` ile anılır. **Adım koşulunu `inspections` modülü ekler** (`extend_record_types` içinde `derive_facts`): `weld_log` onu doğrudan yazamaz, çünkü `inspections` zaten `weld_log` ister ve doğrulayıcı ters yöndeki atfı reddeder (denendi). Muayene modülü kurulmamış projede ret yalnız VT ve NDT sonucundan okunur. `<zorunlu muayene>`: kaynak tipi `settings.volumetric_weld_types` içindeyse `rt.mandatory`, değilse `mt_pt.mandatory` (§7).

| Özellik | Anlamı |
| --- | --- |
| `number_field` | Numaranın alanı: metin ve türün anahtarında. Yeni kaydın numarası = dayanağın numarası + `suffix` + sayaç |
| `fields` | Motorun eklediği beş alan (durum alanı gibi). Tanımda ayrıca bildirilmez, **kimse elle yazamaz** (`field_read_only`). `kind` ve `state` seçim gibi, `count` sayı gibi, `source` ve `first` aynı türe tekli bağ gibi okunur; koşulda, süzgeçte, toplamda ve görünümde kullanılır |
| `when` | Zorunlu koşul: sağlanmıyorsa satır açılmaz (`not_derivable`). Flanş ve dişliden tamir açılmaz |
| `kinds[].when` | Bu türün açılabildiği durum. Üç cevaplıdır: **sağlanıyorsa** açılır; **sağlanmıyorsa** tür seçilemez (`kind_not_allowed`); **bilinemiyorsa** seçilebilir ve pencere "ret kaydı görünmüyor" der |
| `facts` | Adı olan koşullar; türler onları adıyla anar. Başka modül, `any` listesine kendi koşulunu ekleyebilir; kaldıramaz ve değiştiremez |
| `kinds[].reason` | `reason_field` doldurulmadan açılmaz |
| `states` | Satırın halinin iki dilde adı (aşağıda) |
| `follow` | Zincirin ilk kaydıyla **hep aynı** kalan alanlar. Türetilen satırda kilitlidir; ilk kayıtta değişince motor hepsinde değiştirir (kimin değiştirebildiği §4'te) |
| `copy` | Bir kez kopyalanan, sonra serbestçe düzeltilen alanlar. Grup adı bütün grubu, `grup.alan` o alanı her öğede kopyalar |
| `kinds[].replaces` | Yeni satır eskisinin **yerine geçer**: zincirde önündeki bütün satırlar "yerine yenisi geldi" olur |
| `kinds[].suffix` | Aynı soneki iki tür taşıyabilir; o zaman `number_from` ve `replaces` değerleri aynı olmalıdır ve **sayaç ortaktır** |
| `kinds[].number_from` | `base`: en yakın dayanak satır (ilk kayıt ya da `replaces` taşıyan satır). `first`: zincirin ilk kaydı |
| `kinds[].set` | Kopyanın üstüne yazılan sabit ya da koşullu değer (hesaplanan alanın `cases` yazımı; koşul **asıl** kayda bakar). Gruplarda `{method}` yazılabilir |
| `kinds[].suggest_when` | Öneri. Seçilebilen türler sırayla sorulur, koşulu sağlanan ilk tür önerilir; hiçbiri değilse seçilebilenlerin ilki |

**Hangi tür ne zaman** (7. karar; "Ret yoksa RW" diye ayrıca soruldu ve onaylandı):

| Durum | Seçilebilen | Önerilen |
| --- | --- | --- |
| Ret var, son satır tamir değil ya da tamir sayısı ayarın altında | Tamir, Kesme, Yeniden kaynak (ret nedeniyle) | Tamir |
| Ret var, ayardaki sayıda tamir yapılmış | Aynı üçü | Kesme |
| Ret yok | Yalnız Yeniden kaynak (başka neden), nedeni zorunlu. **Tamir ve Kesme açılamaz** | O |
| Bilinmiyor (NDT sonucu henüz hesaplanmıyorsa) | Dördü de | Tamir; sayı dolmuşsa Kesme |

**Yeniden kaynak iki seçenektir, numarası tektir (RW).** Pencere "ret nedeniyle" mi "başka neden" mi diye böyle sorar; NDT reddini program henüz bilmediği için bunu kendisi anlayamaz. İki seçenekte de neden yazılır.

- **Ret nedeniyle açılan RW muayenede C gibidir:** zorunlu muayeneleri C'ninkidir (§7), gruba sayılmaz. Yoksa C yerine RW seçmek zorunlu muayeneden kaçmanın yolu olurdu; ret kayıtlıyken "başka neden" bu yüzden seçilemez.
- **Başka nedenle açılan RW yeni bir üretim kaynağıdır:** grubun oranına uyar (10. karar), ceza adayıdır, kaynakçının ilk üretim kaynaklarından sayılabilir.
- Ayrı bir "neden türü" alanı eklenmedi: satırın türü cevabı zaten saklar, süzülür ve sayımlar ona bakar.

**`copy`, `follow` ve `set` içinde olmayan her alan boş gelir.** Tablodaki ayrım, hazır pakette:

| Boş gelen | Neden |
| --- | --- |
| `welders`, `weld_date`, `fitup_date`, VT, tork, NOI, spool serbest bırakma, kapsam istisnası | Yeni iştir, yeniden yapılır |
| `wps`, `process` | Tamirin çoğu kez kendi prosedürü vardır. Yanlış kopyalanmış WPS'i kimse fark etmez, boş WPS'i kaynak muayenesi zaten ister (12. karar) |

`sides` (iki tarafın malzemesi ve heat numarası) kopyalanır ama kilitlenmez: kesmede araya yeni boru girebilir. `company` de kilitli değildir: tamiri başka taşeron yapabilir.

"Tabloyu düzenle" ile eklenen sütun kendiliğinden boş gelir; İş 6b eklerken "yeni satırda kopyalansın mı" diye sorar.

**Satırın hali** (`state`) üç sabit değer alır ve motor yazar:

| Değer | Etiket | Anlamı |
| --- | --- | --- |
| `last` | (gösterilmez) | Zincirin sonu. Hiç satır türetilmemiş kayıt da böyledir |
| `continued` | `states.continued`: "Devamı var" | Ardından tamir açılmış |
| `replaced` | `states.replaced`: "Kesildi" | Ardından, araya kaç tamir girmiş olursa olsun, yerine geçen bir satır açılmış |

"Kesildi" sözü RW için de kalır: proje sahibi iki durumda da kaynağın kesildiğini söylüyor (5. ve 7. kararlar). Boya gibi başka bir işte firma adı kendisi yazar.

Asıl kayda başka hiçbir şey **yazılmaz**: hali ve `replaced` zincirden hesaplanır, `derived` içinde durur, silinip yeniden üretilebilir (kural 10). Bu yüzden satır açmak aslının sürümünü artırmaz ve geri almak aslını kendiliğinden eski haline döndürür. Yalnız doğrudan ardıla bakan bir toplam yetmezdi: W04, R1, R2, C1 zincirinde C1'in aslı R2'dir, ama kesilen kaynak W04'tür.

### 2. Numara

| Zincir | |
| --- | --- |
| İki tamir, kesme, kesilenin tamiri, ikinci kesme | `W04`, `W04R1`, `W04R2`, `W04C1`, `W04C1R1`, `W04C2` |
| Kesmeden sonra yeniden kaynak ve tamiri | `W04C1`, `W04RW1`, `W04RW1R1` |

- **Tamir**, o anda duran kaynağın tamiridir ve sayacı orada birden başlar. C1'den sonraki tamir bu yüzden `W04C1R1`'dir.
- **Kesme ve yeniden kaynak** bağlantının kaçıncı kez kesildiğini söyler; ilk kaynağa göre sayılır, aradaki tamirleri taşımaz (6. karar).
- Sayaç = aynı dayanak ve sonekteki canlı satırların en büyüğü + 1. Geri alınan ya da silinen son satırın numarası yeniden kullanılır: yanlış basılıp geri alınan R1'den sonra gerçek ilk tamir yine R1 olmalıdır. Otomatik numaralardaki "boşluk doldurulmaz" kuralı (karar 0019 §2) burada geçmez, çünkü numara "kaçıncı tamir" demektir.
- **Numara türetilen satırda kilitlidir ve ilk kaydı izler:** `W04`, `W004` olunca `W04R1` de aynı işlemde `W004R1` olur. Eski anahtarlar saklanır. Elle düzeltilebilseydi tamir, aslından koparak listenin başka yerine giderdi.
- Oluşan numarayı elle açılmış başka bir kayıt taşıyorsa satır açılmaz (`key_taken`, o kayıt görünüyorsa numarasıyla). Sayacı atlatmak, ilk tamire "R2" adını verirdi.
- Kişi, olağan açmayla `W04R1` gibi bir numara yazarsa (dayanağı var olan numara + tanımdaki sonek) kayıt açılır, ama `looks_derived` uyarısı döner: "Bu numara bir tamir satırına benziyor. Olağan kaynak olarak sayılır; aslına bağlamak için W04 satırından açın."
- Sonek ve araya konan işaret tanımdadır; firma `-R1` isterse İş 6b ile değiştirir, yalnız yeni satırları etkiler.

Zincir, numara, hal ve "adet hep bir" kuralı 200.000 rastgele zincirde denendi: her zincirde sayılan satır tam bir, numaralar ayrı, son satır tek.

### 3. Hak: `derive` eylemi

Rolün `records` listesine sekizinci eylem eklenir: `derive`. Atama (`assign`) ile aynı kalıptır ve aynı nedenle: "Roller" ekranında kutu olarak durur, kopyalanır, farkı `accessDiff` ile hesaplanır, kimse kendisinde olmayanı veremez. Tür başına rol listesi (`submit_roles` gibi) seçilmedi: rol ekranı adım görevlerini Faz 2'ye kadar düzenleyemiyor.

| Hazır rol | `weld` için `derive` |
| --- | --- |
| Kalite mühendisi, kaynak mühendisi | Evet (4. karar) |
| Proje yöneticisi | Evet: bu hakkı başka role **verebilsin** diye (karar 0014 §12: kişi kendisinde olmayanı veremez; `assign` için de böyle yapıldı) |
| Ötekiler | Hayır; ekrandan açılır |

- **`create` ve `update` istemez.** Serbest kayıt açmak ile reddedilen kaynağın satırını açmak ayrı haklardır. Kaynak mühendisinin bugün `weld` için `create` yetkisi yoktur; eski weld log'u yükleyebilsin diye karar 0025 §3 ile verilir, `derive` ona bağlı değildir. `read` ister. `derive` taşımayan türe yazılırsa doğrulayıcı reddeder.
- **Hangi kayıtta:** `checkDerive(access, grant, target)`; kural `checkAssign` ile birebir aynıdır. Kişi kaydı görmeli ve onun sahibi (`party_field`), ikinci firması (`own` kapsamda) ya da açanı olmalıdır, ya da kapsamı `all`. Bağdan (`via`), ortak kayıttan (`shared`) ve **atamadan** gelen görme yetmez. Böylece hak taşerona verilince yalnız kendi kaynağında çalışır; NDT firması ve muayene firması, eylem verilse de başkasının kaynağından satır açamaz.
- **Koşulların alanları gizli olamaz.** Neden sorulması, önerilen tür ve "açılamaz" cevabı, kişiye gizli bir sonucu belli ederdi. `derive` eylemi taşıyan rol, `when`, `suggest_when` ve `set` koşullarının okuduğu bütün alanları görmelidir; doğrulayıcı aksini reddeder (`derive_condition_hidden`). Bugünkü NDT firması rolüne bu hak bu yüzden verilemez; "Roller" ekranı nedenini söyler.
- Kişi yalnız türü ve (gerekiyorsa) nedeni yazar. Kopyalanan değerler motorundur (`by_engine`): alan alan yetki sorulmaz ve **kişinin görmediği alan kopyalanır ama cevapta yer almaz**. Sorulsaydı bir alanı gizli olan taşeronun açtığı satır eksik kalırdı ve bunu kimse bilmezdi.

### 4. İşlem

`POST /records/:type/:id/derive` (`record`, `derive`): `{ "requestId", "id", "version", "kind", "reason"? }`. Cevap açmanınkidir (kayıt, uyarılar, atama önerisi). `GET /records/:type/:id/derive`: türler, her birinin alacağı numara, önerilen, neden gerekip gerekmediği, zincir.

- **Yazma sırası karar 0019 §4'tür;** ayrı yazıcı yoktur. Kilitlenecek kümeye zincirin bütün canlı kayıtları girer (`for no key update`; numara değişiyorsa `for update`), yeni satırın bağları `for key share`.
- **İki kişi aynı anda:** ikincisi kilidi bekler, küme yeniden okununca aslının ardılı vardır: 409 `already_derived`, kişiye görünüyorsa o satırın numarasıyla. Aynı kişinin çift basışı aynı `requestId` ile aynı cevabı alır. `version` istenir: pencere açıkken sonucu değişen kaynakta 409 `version_conflict`.
- **Olay:** kurallar `create` değil **`derive`** olayı alır (`on` listesine eklenir). `create` olsaydı üretim RT'si ve oran kuralları tamir satırına da çalışırdı.
- Geçmiş: yeni kayıtta `@created` ve dolu alan başına satır; aslında satır yoktur, zincir bağdan okunur. İşlemin türü `edit`'tir; işlem listesi onu "W04'ten W04R1 açıldı" diye gösterir (bağ alanı `derive` alanı olduğu için ekran bilir).
- **`follow`:** ilk kaydın o alanı ya da numarası değişince zincirdeki kayıtlar aynı işlemde yazılır (`by_engine`, sürümleri artar, `record_count` içinde sayılmazlar). Türetilen satırda bu alanlara yazma `field_read_only` alır; satırın `can.writable` listesinde yer almazlar.
- **Başka firmanın satırına dolaylı yazılmaz.** Zincirde kişinin **yazma yoluyla** kapsamadığı canlı bir satır varsa (W04 A'nın, C1 B'nin) `follow` alanları ve numara o kişiye kilitlidir: `chain_shared`, "Bu kaynağın devamı başka firmada; değişikliği ana yüklenici yapar". Denetim kilit altında, zincir okunduktan sonra yapılır; toplu düzenlemede, içe aktarmada ve geri almada da geçerlidir. Kapsamı `all` olan rol değiştirir. Anahtar zincirindeki "göremese de yazılır" kuralı buna örnek olamaz: orada yalnız türetilmiş anahtar yazılır, burada öteki firmanın verisi, sürümü ve geçmişi değişirdi. `can.writable` bu alanları içermez; söylediği şeyi satırın hali zaten söyler.
- **Silme:** ardılı olan kayıt silinemez (`record_linked`, bugünkü kural). Zincir sondan başlayarak ya da tek istekte silinir.
- **Geri alma** (karar 0019 §6'ya ek): `@created` için aranan "bugün `create` yetkisi" koşuluna "ya da kayıt türetilmişse `derive`" eklenir; yoksa kaynak mühendisi yanlış bastığını geri alamazdı. Ardılı açılmışsa `linked`.
- **Geri alma zinciri yeniden hizalar.** Türetilen satırın `follow` alanları ve numarası **hiçbir yolda eski değerden yazılmaz**, ilk satırın o anki değerinden hesaplanır. İzometri değişip R2 açıldıktan sonra değişiklik geri alınırsa W04 ile birlikte R1 **ve R2** döner; numara değiştikten sonra çöpten dönen R1 yeni numarayla gelir. Oluşan numara doluysa `key_taken`.
- **"Dokunulmamış" sorusunda motorun `follow` yazması sayılmaz:** biri W04'ün paketini değiştirdi diye mühendis kendi açtığı R1'i geri alamaz duruma düşmez.
- **Çöpten getirme ve geri almanın geri alınması:** bu arada aynı kayıttan başka satır açılmışsa `already_derived`.
- Bir zincirde en çok 50 satır.
- Toplu açma yoktur: her satır için tür seçilir. İstenirse sonra eklenir (bekleme listesi).

### 5. Sıralama: satır aslının altında

Metin sırası yetmez: `W1`, `W10`, `W1R1` diye dizilir ve R1 aslından ayrılır. Türetilen satır, **ilk kaydın numarası ve zincirdeki sırası** ile sıralanır:

`W1`, `W1R1`, `W1R2`, `W1C1`, `W1C1R1`, `W10`, `W2`

- Motor `derived` içinde `$chain` anahtarını tutar: ilk kaydın numarası, anahtarı, satırın zincirdeki sırası ve hali. Yalnız zinciri olan kayıtlarda vardır; ötekinde `coalesce` kaydın kendi numarasına düşer. Alan adı `$` ile başlayamadığı için tanımla çakışmaz.
- `number_field` ile ve anahtarla sıralama bu iki değeri kullanır. Zincirin içi iki yönde de yukarıdan aşağıdır: azalan sırada `W10`, `W1`, `W1R1`; tamir aslının üstüne çıkmaz.
- **Aslının altında kalma yalnız numara sırasında geçerlidir.** Başka sütunla sıralanınca (tarih, kaynakçı) satırlar o değere göre dağılır, satırda aslının numarası yazar. Weld log'un kendi sırası `iso`, `weld_no` olduğu için olağan görünüm hep doğrudur.
- Süzgeç zinciri tamamlamaz: "RT ret" süzgecinde yalnız reddedilen satırlar gelir. Türetilen satır aslı listede yokken de "↳" işareti ve aslının numarasıyla görünür.
- `W2`'nin `W10`'dan önce gelmesi (doğal sıra) ayrı iştir ve bekleme listesindedir.
- **Dizin baştan yazılır.** Denetim ölçtü (107.000 satır, yetki süzgeci olmadan, ortanca): 50.000. satırdan okuma dizinsiz 569 ms, ifade diziniyle 52 ms; baştan okuma 64 ve 2 ms. Tek dizin iki yöne yeter (azalan 134 ms), 5 MB'tır ve anahtar sırasının bugünkü dizininin (`record_key_order_live`) yerini alır. 5-8'in göçü yazar; parça yetki süzgeciyle yeniden ölçer. Weld log'un kendi sırasını yavaşlatmaz (bugün 349, yeni halde 224 ms).

### 6. Sayım ve ilerleme

Adetleri dört hesaplanan alan taşır (NDT oranınınki ayrıdır, §7). Bu bölümün tamamı **1.7.0**'dadır: Faz 1'de hiçbir hesap çalışmadığı için 1.4.0'da durması bir şey kazandırmazdı. 1.4.0'da göstergeler bugünkü koşullarıyla kalır.

| Alan | 1 olduğu satır | Ne sorar |
| --- | --- | --- |
| `weld_row` | Kaynak sayılan tip (flanş ve dişli değil), her satır türü | "Burada kaynak yapıldı mı" |
| `whole_weld` | `weld_row` ve tamir değil | "Baştan yapılan bir kaynak mı" (kesilmiş olan dahil) |
| `joint_unit` | `whole_weld`, hali `replaced` değil ve **iptal edilmemiş** | "Bağlantının bugünkü kaynağı mı": her zincirde tam bir satır, iptal edilmiş zincirde hiçbiri |
| `weld_inch` | `size_inch` ile `joint_unit` çarpımı | İnç-dia |

İptal koşulu alanın içindedir, çünkü bugün göstergeler `cancel_flag` sorar ama izometri, spool, hat, kaynakçı ve paket üzerindeki toplamlar sormaz: iptal edilen kaynak onlarda sayılmayı sürdürüyor. `whole_weld` iptali sormaz: ret oranı geçmişi tutmalıdır.

W04, R1, R2, C1 zincirinde sayılan satır C1'dir. C1'in kaynak tarihi boşken bağlantı kapsamda bir, bitende sıfırdır; kaynatılınca bitende birdir. Kesmeden önce sayılan W04'tür ve tamir beklerken de kaynatılmış sayılır.

| Sayan | Koşul |
| --- | --- |
| `weld_scope_joints`, `weld_scope_inch_dia`, `welded_joints`, `welded_inch_dia`, `progress_joints_percent`, `progress_inch_dia_percent` | `joint_unit` |
| `isometric`, `spool`, `line` içindeki `weld_count`; `spool.fabrication_percent`, `line.progress_percent`; `test_package.weld_total`, `weld_done` | `joint_unit` (yüzdeler `weld_inch` ölçüsünden) |
| `welder.weld_count`, `welder.inch_dia`, `welder_avg_diameter`, `welder_daily_avg_inch_dia`, **`welder_bw_count`** | `joint_unit`. Sonuncusu 0020'de "değişmez" yazıyordu; tamir satırının tipi de BW olduğu için değişir |
| `rt_reject_rate`, `welder.rt_tested`, `first_rt_count`, `first_rt_accepted`, `first_rt_rejected`; `welder_first_production_rt` kuralının sayımı | **`whole_weld`**. `joint_unit` olsaydı reddedilip kesilen kaynak ret oranından silinirdi: en kötü kaynaklar istatistikten düşerdi. Tamirin reddi bugünkü gibi orana girmez |
| `weld_length_mm` | `whole_weld` ile çarpılır (boy üzerinden ret oranının paydası) |
| `repair_rate` | Payda: kaynatılmış `whole_weld`. Pay: içlerinden ardında tamir açılmış olanlar (yeni toplam `repair_count`, `derived_from` bağından). Bugün tamir satırını sayıyor ve onu **tamiri yapan** kaynakçıya yazıyor; doğrusu tamire yol açandır |
| `ndt_<yöntem>_applied`, `_accepted`, `_rejected` (8 yöntem, 24 gösterge) | `weld_row`: tamirin filmi de yapılmış bir muayenedir |
| `welder.last_weld_date` | `weld_row`: tamir kaynağı da sürekliliği korur |
| `ndt_request.weld_count`, `reported_count`; talebe ve rapora yalnız kaynak alan iki kural | `weld_row` |
| `mt_pt_`, `rt_`, `ht_required_percent_sum`, `_required`, `_reported`, `_backlog`; aynıları `ut_`, `paut_` ve `vt_` için | `in_lot`, kural başına ve bütün projede (§7). `weld_row` olsaydı tamir satırı gruba ikinci kez girerdi: 100 kaynak ve 20 tamirde 10 yerine 12 |
| `rt_backlog_by_category` | Yalnız **zorunlu** muayeneler: `weld_row`, hali `last`, iptal değil, zorunlu, sonuç boş (§7). **Süreç kategorisi burada sayılmaz**, yoksa oranı %100 olan kaynak hem burada hem grup açığında çıkardı |
| `test_package.ndt_progress` | `weld_row`, hali `last`, **iptal değil**; gerekene zorunlular ve reddi duranlar girer (§7). Bağlantının son haline bakar: W04 ret, R1 kabul ise tamamdır; yalnız W04'e bakılsaydı paket hiç tamamlanmazdı |
| `rt_`, `ut_`, `paut_defect_distribution` | `weld_defect` satırları, yalnız sonucu "Ret" olan kaynağın son raporundan (§8) |
| `isometric.draft_count`, `matched_count`, `unmatched_count`; `iso_matched_welds`, `iso_unmatched_welds` | Tip koşulu (0020 §9): taslak satırında hesaplanan alan yoktur |
| `welder.reject_rate`; `penalty_*`; `inspector_reject_rate`, `inspection_summary`; `spool.test_package` | Değişmez: ötekilerden hesaplanır ya da kaynak saymaz |

**0020 §9'dan taşınanlar** (tablo oradan buraya geçtiği için burada da yazılıdır):

| Yer | Değişen |
| --- | --- |
| NDT firmasının `weld` için görünür listesi | `weld_row` eklenir (0020'deki `joint_unit` yerine; talebin sayısı ona bakar). Eklenmezse `ndt_request.weld_count` NDT firmasından gizlenir (denendi). `row_kind` da eklenir. (1.7.0) |
| `ndt_requirement`, `create_ndt_request` kuralları | Tip koşulu: flanşa oran yazılmaz, flanş talebe girmez (1.7.0) |
| `rt_category` | `visible_when`: kaynak sayılan tip (1.7.0) |

- Test paketine `open_rows` toplamı eklenir ("Bekleyen tamir ve yeniden kaynak"): türetilmiş, hali `last`, kaynak tarihi boş; tamir, kesme ve RW. Tamiri bekleyen kaynak "bitti" sayıldığı için (5. karar) paket ekranında ayrıca görünmelidir. Paketi "Teste serbest" olan kaynaktan satır açılırsa uyarı çıkar (`derive` olayında kural, Faz 2; engellemez).
- Test: kaynak sayan her gösterge ve toplam bu dört alandan birini kullanır; istisnalar gerekçeli listededir. Ayrıca elle yazılmış beş zincir (tamirsiz, tamirli, iki tamir ve kesme, kesme ve tamir, kaynatılmamış kesme) için her göstergenin beklenen sayısı.
- Kesilen kaynak, kaynatıldığı haftanın ve ayın adedinden de düşer; C1 ya da RW1 kendi tarihinde sayılır (13. karar). Basılmış eski bir rapor bugünkü sayıyla bu yüzden tutmayabilir; panoda adedin yanında açıklaması yazar.

### 7. Oran kaynağın değil grubundur

Proje sahibinin düzeltmesi (8. karar): %10 RT, o gruptaki 100 kaynaktan 10'unun çekilmesidir. Paket bugün iki ayrı şeyi **tek alanda** (`requirement_percent`, "Gereken yüzde") tutar: grubun oranı ve "bu kaynak mutlaka muayene edilecek". Kurallar ikincisini söylemek için alana 100 yazar. Yarısı doğru çalışır (firma toplamı oranları toplayıp 100'e böler), yarısı oranı kaynağın kendi borcu sayar.

**Bugün nerede ne okunuyor:**

| Yer | Bugün | %10'luk grupta sonucu | Düzeltme |
| --- | --- | --- | --- |
| Weld log sütunu "Gereken yüzde" | Kaynağın yanında %10 | "Bu kaynağın %10'u çekilecek" diye okunur | "NDT oranı"; yanında ayrı "Zorunlu" sütunu |
| Hazır süzgeç "RT bekleyenler" (yeni adı "RT/UT/PAUT bekleyenler") | Oranı 0'dan büyük, sonucu boş | **Yanlış:** çekilmeyecek 90 kaynak da "bekliyor" görünür | Zorunlu ya da talebe girmiş olup sonucu boş olanlar |
| Test paketi "NDT tamamlanma: Gereken" (`ndt_progress.required_count`; `tp_grid` gösterir) | Oranı 0'dan büyük kaynakları sayar | **Yanlış:** 20 kaynaklı pakette "Gereken 20, Kabul 2"; paket hiç tamamlanmaz | Zorunlu olanlar ve reddi duranlar (aşağıda) |
| `rt_backlog_by_category` (ND-4) | Oranı 100 ve üstü olanlar | Ceza ve üretim doğru, çünkü onlara 100 yazılır; süreç satırı hep boş | Zorunlular kategoriyle; süreç satırı **grup açığından** gelir |
| Bekleyen iş (ND-3): `pt_` (yeni adıyla `mt_pt_`), `rt_`, `ht_required_percent_sum`, `_required`, `_backlog`; ana pano ve kalite raporu da bunu gösterir | Oranların firma toplamı / 100, yukarı yuvarlanır | Anlamı doğru, **hesabı yanlış olabilir:** bir grubun fazlası ötekinin açığını kapatır (aşağıdaki örnek) | Kural kural, firma ayrımı olmadan hesaplanır, sonra toplanır |
| Aynı hesap, PT ve HT | Kategoriye bakmaz | Tamir satırı da %10 ekler, grubu şişirir | `in_lot` |
| `welder_first_production_rt`, `penalty_mark_weld` kuralları | Orana 100 yazar | Kaynağın grubunun gerçek oranı silinir | Zorunlu işaretini yazar, orana dokunmaz |
| `welder_first_rt_percent` ayarı (%100) | Üretim kaynağının "yüzdesi" | Anlamsız: çekilen kaynağın tamamı çekilir | Kalkar |
| `ndt_rule.percent` ("Yüzde") | Kural tablosu | Doğru, adı belirsiz | "NDT oranı"; sayfa ve ölçütler aşağıda |
| `iso_weld_draft.ndt_percent` ("NDT yüzdesi") | Çizimden okunan | Çizimdeki de grubun oranıdır | "Çizimdeki NDT oranı" |
| `ndt_requirement` kuralı | Grubun oranını her kaynağa yazar; toplu uygulanınca elle yazılmış %100'ü ezer | Saklamak doğru | Oranla birlikte hangi kuraldan geldiğini de yazar; zorunluluk ayrı alanda olduğu için ezilecek bir şey kalmaz |
| `create_ndt_request` (bekleyen işten talep, ND-5) | Kişi satır seçer | Süzgeç yanlış olduğu için yanlış satırlardan seçer | Grup açığından açılır, aday listesi aşağıda |
| `ndt_<yöntem>_applied`, `_accepted`, `_rejected`; `<yöntem>_reported`; `ndt_progress.done_count`; `rt_reject_rate`; ceza sayıları; NDT raporu ve talebi | Orana bakmaz | Doğru | Oran yüzünden değişmez (sayım koşulları §6) |

**Alanlar** (`ndt` grubunda, yöntem başına):

| Alan | Etiket | Anlamı |
| --- | --- | --- |
| `group_rate` (eski `requirement_percent`) | NDT oranı | Yardım metni: "Projede aynı NDT kuralına uyan her 100 kaynaktan kaçının bu yöntemle muayene edileceği. Kaynağın kendisinin ne kadarının muayene edileceği değildir." |
| `group_rule` | NDT kuralı | Oranın geldiği kuralın numarası (`NDT-012`). **Grup budur:** aynı kuraldan oran almış kaynaklar. Yalnız kural yazar. Bağ değil metindir, çünkü alan grubunda bağ yazılamıyor (karar 0019 §2) |
| `mandatory` | Zorunlu | Evet ya da hayır: **bu kaynak** mutlaka muayene edilir. Tamir ve kesmede açılırken, cezada ve ilk üretim kaynağında kural yazar; kalite ve kaynak mühendisi elle de işaretler |
| `must_test` | (hesaplanan) | `mandatory` **ya da** NDT oranı 100 **ya da aslının o yöntemdeki sonucu "Ret"** (`derived_from.{method}.result`). "Zorunlu" sayan her koşul buna bakar |

`group_rate` ve `mandatory` alanlarını yalnız kalite mühendisi ve kaynak mühendisi yazar (`editable_by`, `rt_category` gibi). Bugün kısıt yoktur: kaynağını düzenleyebilen taşeron kendi oranını değiştirebiliyor.

**Aslının reddi neden formülde:** Faz 1'de program NDT reddini bilmez; PT'den ret alan soketin R1'inde işareti kişi koyar. Unutursa R1 zorunlu görünmez, W04 da artık son satır değildir ve paket eksik muayeneyle "tamam" olurdu. Formül bunu Faz 2'de hesap gelince kendiliğinden yakalar; reddedilmiş kaynak "başka neden" ile açılmışsa da yakalar. RT'nin BW ve GW'de ayrıca zorunlu oluşu işaretten gelir; onu unutmuş ya da kaçırmış satırlar için hazır süzgeç: "Aslı reddedilmiş, başka nedenle açılmış".

**Hangi muayenenin oranı nerede durur** (18. karar). Dördünün oranı **1.4.0**'dadır (karar 0023). MT/PT'de istenenin ve yapılanın adı (`technique`) da 1.4.0'dadır. "Zorunlu" işaretleri, weld log'daki başlıklar ve hesaplar **1.7.0**'dadır:

| Muayene | Oranı | Weld log'da başlık |
| --- | --- | --- |
| VT | Kendi alanı `vt_rate`, varsayılanı **%100**; oranı veren kural `vt_rule` | "Gözle muayene (VT)": NDT oranı, zorunlu, tarih, rapor no, sonuç |
| RT, UT, PAUT | Her birinin kendi `group_rate` alanı | Her biri ayrı başlık |
| MT ve PT | **Tek oran**, tek zorunlu işareti, tek sonuç | Tek başlık "MT/PT": NDT oranı, zorunlu, talep, rapor, tarih, **yapılan** (MT ya da PT), sonuç |
| PMI, ferrit, ısıl işlem, sertlik | Kendi alanı | Ayrı başlıklar |

- **MT/PT listede tek yöntemdir:** `ndt_methods` içindeki `pt` yerine `mt_pt` gelir, ayrıca `mt` eklenmez. Hangisinin istendiği talepte, hangisinin yapıldığı raporda (`technique`; ikisinde de isteğe bağlı) yazar. Motor "MT", "PT" ya da "ortak gerek" bilmez, şema değişmez; oran, zorunluluk, bekleyen iş, test paketi, tamir ve kural sayfası kendiliğinden doğru çalışır.
  - **Ret sonrası:** PT'den ret alan kaynağın tamiri MT ile kapanabilir; gerek birdir, son rapor geçer.
  - Aynı kaynağa ikisi de yapılırsa weld log son raporu gösterir, öteki raporlar listesindedir. Eski dosyadaki ayrı PT ve MT sütunları Excel'de bu tek yönteme eşlenir, yöntemin adı `technique` olur.
- **VT neden ayrı durur:** raporu NDT firmasından gelmez, kaynak muayenesi adımında elle girilir; öteki yöntemlerin sonucu raporlardan toplanır. Alanları (`vt_rate`, `vt_rule`, `vt_mandatory`) bu yüzden grubun dışındadır, başlıkta birlikte görünürler.
  - **%100 önerisi:** B31.1 ve EN 13480'de gözle muayene bütün kaynaklara istenir; B31.3'te kaynaklar en az %5 ile %100 arasında çelişiyor. Program zaten her kaynağı kaynak muayenesi adımına gönderir.
  - **Zorunluluk:** oranı 100 olan ya da `vt_mandatory` işaretli kaynak. R, C ve RW'de oran kopyalanır; tamir yeniden gözle muayene edilir.
  - **Bekleyen iş:** listesi bugünkü "Kaynak muayenesine gönder" listesidir. NDT sayfasında yalnız oranı 100'den az olan projede grup açığı görünür.
  - **Test paketi:** `vt_required` ve `vt_done` toplamları eklenir (1.7.0); VT'si zorunlu olup kabul edilmemiş kaynak paketi açık tutar.
- **RT, UT ve PAUT birbirinin yerine geçer** (19. karar); aşağıda.

Tek yöntemli MT/PT, `technique`, VT alanları ve aşağıdaki aile alanları geçici bir kopyada yazıldı: TypeScript doğrulayıcısı kabul etti. Ayara bakan koşul (`setting`) şemada yoktur, 1.7.0'da eklenir ve denenmedi.

**Hacimsel aile: RT, UT, PAUT.** Üçünün oranı tabloda ayrı ayrı durur; **gerekleri toplanmaz, en yükseği geçer.**

- **Neden en yükseği:** oranlar birbirinin seçeneğidir. Toplansaydı (%10 + %20 = %30) birinin yapılması yetmezdi; en düşüğü alınsaydı şartnamenin yazdığı yüksek oran delinirdi. İki kural uyunca da yüksek oran geçiyor (karar 0023 §5).
- **Bir kaynak bir kez sayılır**, kaç yöntemle muayene edilmiş olursa olsun. Biri kabul öteki ret ise **ret geçer**.

Örnek: aynı kuralda 100 kaynak; RT %10, PAUT %20, UT oranı yok. 8 kaynağa RT, 14 kaynağa PAUT yapılmış, ikisi ortak: 20 ayrı kaynak.

| Ayar | Muayene | Gereken | Yapılan | Eksik |
| --- | --- | --- | --- | --- |
| **Açık (varsayılan):** biri yeter | RT/UT/PAUT birlikte | 20 (en yüksek oran) | 20 (ayrı kaynak) | **0** |
| **Kapalı:** her biri kendi gereğini ister | RT | 10 | 8 | **2** |
| | UT | 0 | 0 | 0 |
| | PAUT | 20 | 14 | **6** |

**Tanımda nasıl durur.** Motor "aile" ya da yöntem adı bilmez; pakette üç hesaplanan alan ve bir ayar vardır (1.7.0):

| | Anlamı |
| --- | --- |
| `settings.volumetric_interchange` | "RT, UT ve PAUT birbirinin yerine geçer": evet ya da hayır; varsayılan **evet** |
| `vol_result` | Üç sonuçtan biri "Ret" ise Ret; değilse biri "Kabul" ise Kabul; yoksa boş |
| `vol_rate`, `vol_rule` | Üç oranın en yükseği ve geldiği kural (eşitse RT, UT, PAUT sırası). Ailenin grubu bu kuraldır |
| `met` (yöntem başına) | "Bu yöntemin gereği karşılandı mı". Ayar açıkken RT, UT ve PAUT'ta `vol_result` Kabul; kapalıyken ve öteki yöntemlerde kendi sonucu Kabul |

- **MT/PT neden aynı yolla yazılmadı:** onların oranı, zorunluluğu ve başlığı da tektir; ayrı duran hiçbir şeyleri yoktur, bu yüzden tek yöntemdir. RT, UT ve PAUT'un oranı ve sonucu ayrı durur, ortak olan yalnız gereğin karşılanmasıdır. Tek yola indirmek ya MT ile PT'ye iki oran yazdırır ya da üç hacimsel yöntemi tek sütuna sıkıştırırdı.
- **"Zorunlu" yöntemin yanında durur, aileye ayrı alan açılmaz.** Ayar açıkken RT'deki işaret "RT, UT ya da PAUT'tan biri" demektir ve başlığın açıklaması bunu söyler. Ayar kapatılınca aynı işaret "mutlaka RT" olur: veri değişmez, R ve C şartnamenin istediği gibi RT ister. Ayar yeniden açılınca da kayıp olmaz.
- **Ayarı kim değiştirir:** proje ayarıdır, tanımı değiştirme yetkisi ister. Değişince eksikler yeniden hesaplanır, hiçbir kayıt değişmez.

**Zorunluluk neden `rt_category` alanından okunmuyor** (denetçinin önerisi): kategori yalnız RT'nindir, soket kaynağının tamiri "Tamir" kategorisindedir ama RT'si zorunlu değildir (14. karar). Kategori işin **nedeni**, `mandatory` **borcudur**. Ayrı düşmesinler diye, hacimsel muayenenin zorunlu olduğu tiplerde kategori süreç dışına çevrilince işareti kural koyar (Faz 2).

Kimliğin değişmesi bilerekdir: `requirement_percent` okuyan her koşul tek tek ele alınsın, eskisi kalırsa doğrulayıcı bulur. Süzgeç, hesaplanan alana Faz 1'de bakamadığı için iki koşulu açık yazar.

**Zorunluluk nereden gelir:**

| Satır | Zorunlu yöntem | Gruba sayılır mı |
| --- | --- | --- |
| R, C; alın ve oluk kaynağı | **RT, UT ya da PAUT'tan biri** (işaret RT'dedir) | Hayır |
| R, C; öteki tipler | **MT ya da PT'den biri** | Hayır |
| RW, ret nedeniyle | C gibi | Hayır |
| RW, başka neden | Yok; oran işler (10. karar) | Evet, aslının yerine |
| Ceza kaynağı | RT (ayar açıkken üçünden biri) | Hayır (ND-9) |
| Kaynakçının ilk üretim kaynakları | RT (ayar açıkken üçünden biri) | Hayır (ND-4) |
| Oranı %100 olan grup | O yöntem | Evet; hepsi zaten çekilir |
| Mühendisin elle işaretlediği | O yöntem | Evet: grubun içinden seçilmiştir |

- Hacimsel muayenenin zorunlu olduğu tipler tek yerde, bir proje ayarında durur: `volumetric_weld_types = ["bw", "gw"]`. Satır açma, üretim RT'si ve ceza kuralları aynı ayara bakar; bugün ikisi bu listeyi kendi koşulunda taşıyor. Branş çıkışı (LET) ve "Diğer" listede değildir, MT/PT ister; firma ayardan değiştirir.
- **Reddeden muayene başka ailedense o da istenir** (varsayılan, ona sorulmadı): PT'den ret alan alın kaynağının R1'inde RT/UT/PAUT'tan biri yanında MT/PT de gerekir, çünkü yüzey hatasının giderildiğini hacimsel muayene göstermeyebilir. Bunu `must_test` içindeki "aslının sonucu Ret" koşulu sağlar; Faz 1'de ret bilinmediği için yalnız tipin muayenesi işaretlenir.
- Yalnız VT'den ret alan soket ve köşe kaynağında da MT/PT işaretlenir (varsayılan); mühendis gerekmiyorsa kaldırır.
- İşaret kapalı değildir; mühendis tek kaynakta değiştirebilir ve bu geçmişte görünür.

**Gruba sayılmak** (`in_lot`, yöntem başına hesaplanan): `whole_weld`, ve satır türü boş ya da "yeniden kaynak (başka neden)"; RT'de ayrıca kategori `process` olmalıdır. **Hem kaynatılan adet hem çekilen adet bu satırlardan** sayılır; ND-9'un ceza için dediği R ve C için de geçerlidir.

- **Kesilmiş satır** yalnız o yöntemde **reddedilmişse** grupta kalır: çekilmiş bir örnektir, kalmasaydı her kesme gruba sahte bir eksik yazardı.
- Öteki kesilenler düşer. Revizyonla kesilen W04'ün yerini RW1 alır; W04'ün RT'si kabul edilmiş olsa da o kaynak artık sahada yoktur ve oranı doldurmuş sayılmaz.
- Bu bilerek seçildi. 100 kaynak, %10, 10'u çekilmiş, çekilenlerin 5'i revizyonla kesilip yeniden yapılmış: burada gereken 10, yapılan 5'tir. Denetçinin önerdiği gibi kesilenler de grupta kalsaydı gereken 11, yapılan 10 olurdu: daha az iş doğurur, ama borudaki 100 kaynağın yalnız 5'i çekilmişken oranı neredeyse dolmuş gösterir. Kesilen kaynağın bütün adetlerden düşmesiyle de (13. karar) bu tutarlıdır.

**Grubun açığı.** Gereken = gruptaki oranların toplamı / 100, yukarı yuvarlanır; açık = gereken eksi çekilen, en az 0. Oran kaynağa kopyalandığı ve kural sonradan değişebildiği için adet x oran değil, oranların toplamı alınır.

| Grup (kural) | Kaynatılan | Oran | Gereken | Çekilen | Açık |
| --- | --- | --- | --- | --- | --- |
| NDT-001: A sınıfı, alın | 50 | %10 | 5 | 11 | 0 |
| NDT-002: B sınıfı, alın | 30 | %20 | 6 | 0 | **6** |
| Bugünkü hesap (tek toplam) | 80 | | 11 | 11 | **0: yanlış** |

- **Topluluk bütün projedir** (15. karar). İki taşeron aynı kurala uyan 100'er kaynak yaptıysa 200 kaynaktan 20'si çekilir; hangisinden kaç tane olduğuna bakılmaz.
- **Kim görür:** gereken, açık ve paketteki "kuralın açığı var" uyarısı yalnız kapsamı `all` olan role gösterilir. "NDT bekleyen iş" sayfası bugün taşeronun, NDT firmasının ve muayene firmasının menüsündedir: bütün projenin sayısı onlara öteki firmanın iş hacmini söylerdi, kendi kapsamlarıyla hesaplanan sayı ise yanlış olurdu. Dar rol aynı sayfada yalnız **kendi** kaynatılan, çekilen ve zorunlu bekleyen adedini görür. Bu, `per` taşıyan her göstergenin genel kuralıdır ve sunucu uygular; ekran yalnız gizler.
- **ND-3 ile çelişir:** istek listesi gerekeni ve farkı "firma bazında" istiyordu. Karar onun yerine geçer: gereken ve açık firmaya bölünmez, firma kırılımında yalnız kaynatılan ve çekilen adet bilgi olarak görünür. Ana pano, kalite raporu ve bekleyen iş sayfasındaki firma kırılımlı `_required` ve `_backlog` parçaları buna göre değişir.
- **Şema eki:** göstergeye `per`: `"per": ["rt.group_rule"]`. Hesap (`formula`) her kural için ayrı yapılır, sonra **toplanır**; kırılım yalnız `per` alanlarıyla yapılabilir. Olmadan "her grubun açığını bul, sonra topla" yazılamıyor. `per` alanları bileşen göstergelerin kırılımlarında bulunmalıdır; doğrulayıcı denetler.
- `_required` ve `_backlog` taşıyan her yöntem (`mt_pt_`, `rt_`, `ut_`, `paut_`, `ht_`, `vt_`) bunu taşır. "NDT bekleyen iş" sayfasına kural satırlı bir tablo eklenir: kural, oran, kaynatılan, gereken, çekilen, açık.
- Oranı elle girilmiş, kuralı boş kaynaklar o tabloda tek bir "Kuralsız" satırında toplanır ve öyle görünür.
- **Aday listesi (Faz 2):** açığı olan grup açılınca kaynatılmış, sonucu ve talebi olmayan, gruba sayılan kaynaklar gelir; firması yazar. **Program seçmez;** hangi kaynağın çekileceği mühendisindir. Kaynak talebe girince satırında "Zorunlu" yazmaz, talep numarası yazar.

**NDT kuralları sayfası.** Proje sahibinin istediği sayfa vardır: `ndt_rules_grid` ("NDT kuralları"), `ndt_rule` kayıtlarının tablosu. Satır eklenir, değiştirilir, silinir ve geri alınır. **Satırın alanları, eşleşme ve sayfa karar 0023'tedir (1.4.0);** hazır kalıplar şimdi yapılmaz. Aşağısı özettir; ayrıldıkları yerde 0023 geçerlidir:

| Konu | Bugün | Karar |
| --- | --- | --- |
| Boş ölçüt | Yalnız kaynak tipinin etiketinde "boşsa hepsi" yazıyor, şemada kuralı yok | Boş = hepsi; `docs/03`'e yazılır |
| Dolu ölçüt, kaynakta boş | Tanımsız | Kural uymaz: çapı yazılmamış kaynağa çap kuralı uygulanmaz |
| Birden çok kural uyunca | Tanımsız | **Yüksek oran geçer** (proje sahibine söylenen varsayılan: standartların oranı alt sınırdır). Sıra tanımdadır, motorda değil: `"prefer": "highest"`, her yöntem için ayrı; kalan eşitliği kural numarası bozar |
| Hiçbiri uymayınca | Oran boş kalır, kimse görmez | "Kuralı olmayan kaynaklar" (hiçbir yöntemde kural almamış) hazır süzgeci ve bekleyen iş sayfasında adedi |
| Numara | Yok | Otomatik `rule_no` (`NDT-001`), anahtar odur. Aynı ölçütlü ikinci kural engellenmez, sayfa uyarır |
| Kim değiştirir | Proje yöneticisi ve kalite mühendisi | Aynı; "Roller" ekranından değişir |

- **Şema:** `lookup.match` öğesi üç biçim alır: eşit, kuralda çok seçimli, aralık (**iki uç da dahil**). Yazımı karar 0023 §4'tedir.
- Başka bir öncelik (ayrıntılı kural, elle sıra) bugün yazılmaz; istenirse `prefer` alanına yeni bir değer olarak eklenir.
- **VT'nin oranı da aynı satırdadır:** kural satırı bütün yöntemlerin oranını yan yana taşır (karar 0023 §1). VT kuralı yoksa varsayılan %100 kalır.
- Kuralın `on` listesi her ölçütün değişmesini saymalıdır (`update:size_inch` gibi), yoksa çapı düzeltilen kaynak eski oranıyla kalır; doğrulayıcı denetler. Motor "NDT" bilmez: bu, her kural tablosunun eşleşme biçimidir.
- **Yeni ölçüt:** firma, kaynağa ve kurala aynı sütunu ekler ve "ölçüt olsun" der. Bu, `lookup.match` listesine bir öğe ekleyen tanım yamasıdır; İş 6b'nin kapsamına alınması ayrıca kararlaştırılır.

**Kaynağın oranı nereden ve ne zaman dolar:**

| Zaman | Oran |
| --- | --- |
| Faz 1 | Kural çalışmaz. Oran sütunu boştur ya da Excel'den (İş 8) ve elle girilir. Kurallar sayfası açılır ve doldurulabilir (yeni ölçütler 1.4.0 ile); üstünde "Bu kurallar henüz kaynaklara uygulanmıyor" yazmalıdır, yoksa kural yazan kişi oranların dolmasını bekler |
| Faz 2, kural motoru gelince | "Var olan kaynaklara uygula" (ND-2) kaç kaynağın değişeceğini, elle girilmiş orandan farklı olanları ayrıca gösterir; tek işlemdir, geri alınır |
| Ondan sonra | Yeni kaynakta ve ölçütlerden biri değişince kural yazar. **Oranın elle yazılacağı bir durum kalmaz:** belli bir kaynak çekilecekse oranı değil "Zorunlu" işareti değiştirilir |
| Kural değişince | Var olan kaynaklar kendiliğinden değişmez. Kaydeden kişiye sorulur: "Bu kuraldan oran almış 340 kaynak var, yeni oran onlara da uygulansın mı?" Uygulanmazsa grup iki oranı birlikte taşır; gereken adet oranların toplamı olduğu için yine doğru çıkar |
| Kural silinince | Kaynaklar oranını ve kural numarasını korur; aynı soru sorulur |

**Test paketinin hazır sayılması** (16. karar). Paket, grubun kendisi değildir: %10'luk grubun çekilen 10 kaynağı başka paketlerde olabilir. Bu yüzden paket "oranı doldurdu mu" diye sorulamaz.

- **Gereken:** zincirinin son satırı olan ve muayenesi zorunlu ya da sonucu "Ret" duran kaynaklar. **Yapılan:** gereği karşılananlar (`met`): RT'si zorunlu kaynak, ayar açıkken UT ya da PAUT kabulüyle de tamamdır. İkisi eşitse NDT tamamdır. Örnekleme için çekilip reddedilen kaynak böylece paketi açık tutar; R1'i açılınca R1'in zorunlu muayenesi onun yerine geçer.
- Örnekleme için talebe girmiş ama sonucu gelmemiş kaynak paketi açık **tutmaz**; "Sonucu beklenen talep" adedi olarak yanında yazar. "RT/UT/PAUT bekleyenler" süzgeci ise onu listeler: o bir iş listesidir, bitme ölçütü değil. Denetçi talebi de gereken saymayı önermişti; proje sahibinin cevabı zorunlu muayeneler ve açık rettir.
- Paketteki kaynakların kurallarından açığı olan varsa uyarı olarak yazılır, engellemez. Paketin durumunu bu sayı değiştirmez: "Teste serbest" bugün yalnız açık A punch'a bakar.

**Bekleyen iş sayfası:** ayar açıkken RT, UT ve PAUT tek bölümdür (`vol_required`, `vol_reported`, `vol_backlog`; `per` alanı `vol_rule`); kapalıyken üç ayrı bölüm. İki göstergeden biri ayara göre boştur ve boş bölüm çizilmez. `rt_backlog_by_category` de aileye bakar: gereği karşılanmamış olanlar.

**Yeni göstergeler:** yöntem başına `_mandatory_pending` (zorunlu, kaynatılmış, gereği karşılanmamış, sonucu boş). ND-4'ün dört kategorisi böylece ayrılır: üretim, ceza ve tamir tek tek kaynaktır; süreç bir **adettir** ve listede kaynak adı taşımaz.

### 8. Hatalar

**Yeni kayıt türü `weld_defect`** ("Kaynak hatası", `ndt` modülü). Bir satır bir hatadır:

| Alan | |
| --- | --- |
| `report`, `weld` | Rapora ve kaynağa bağ, zorunlu |
| `ndt_company` | Taraf; kaydın sahibi. **Rapordan gelir, kimse yazmaz** (`party_from`) |
| `defect_type` | Seçim, zorunlu |
| `length_mm` | Sayı, zorunlu: tamir edilecek boy |
| `place_cm` | Aralık, cm (film üzerindeki yer) |
| `height_mm`, `depth_mm` | Yalnız UT ve PAUT raporunda sorulur |
| `note` | Uzun metin |

Seçilmeyenler: rapor bağının ek alanı (bağ başına tek hata taşır; aynı kaynağı hata başına yeniden bağlamak sonucu ve film numarasını yineletirdi); bağın içinde tablo (alan listeleri iç içe kabı adlandıramadığı için doğrulayıcı yasaklar, bütün yetki yazımı değişirdi); raporda tablo (`record_row` içindeki bağ korunamaz, karar 0019 §2). Ayrı türde her hata tek tek sayılabilir.

**Hatanın sahibi raporunkidir.** Firma elle seçilseydi yanlış seçimde hata başka NDT firmasına açılır, yazanına kapanırdı; kaynağı olduğu için raporu gören bir taşeron da başkasının raporuna hata ekleyebilirdi. Şemaya küçük bir özellik girer: `"party_from": "report"` (kaydın sahibi, zorunlu tekli bir bağın gösterdiği kaydın sahibidir). Anlamı dört cümledir:

1. `ndt_company` alanını motor doldurur; istekte gelirse `field_read_only`.
2. Hatayı açmak, değiştirmek ve silmek, o anda **raporu değiştirebilmeyi** ister (`checkUpdate`, raporun üstünde): bağdan okunan rapor yetmez. Hatayı başka rapora taşımak iki raporda da ister.
3. Raporun firması değişince hatalarının sahibi aynı işlemde değişir.
4. **Sahip hiçbir yolda eski değerden yazılmaz**, raporun o anki değerinden hesaplanır; geri alma ve çöpten dönüş dahil (§4'teki zincir kuralının aynısı). Yoksa raporun firması X'ten Y'ye değişip araya bir hata eklendikten sonra değişiklik geri alınınca rapor X'in, yeni hata Y'nin olurdu.

Faz 2 kuralına bırakılmaz, 5-10 yazar. Tür 1.7.0'dadır; hata girişi zaten İş 7'yi bekler.

- Rapor bağında `result`, `film_no` ve serbest metin `defect` kalır (MT/PT ve öteki yöntemlerin açıklaması). `defect_type`, `defect_length_mm`, `defect_location` kalkar.
- **Toplam tamir boyu** (`ndt.defect_length_mm`) hesaplanır: o kaynağın, o yöntemdeki **son raporunun** hatalarının boy toplamı. Yanında hata sayısı (`defect_count`). İkisi yalnız RT, UT ve PAUT'ta vardır (`only_for`). Son rapor koşulu bugünkü koşul diliyle yazılır (`report.report_no` ile `this.{method}.report` karşılaştırması); filmi yeniden çekilen kaynağın iki raporu toplanmaz. **Yalnız sonuç "Ret" ise toplanır:** kabul sınırı içindeki hata da yazılabildiği için, koşul olmasaydı boy üzerinden ret oranının payı ve dağılım şişerdi. Bu tür, toplamlar, sayım alanları ve tamir planı geçici bir kopyada yazıldı; TypeScript doğrulayıcısı yalnız `reporting` modülünde düzeltilecek yerleri buldu (ret panosunun iki parçası ve `requires` listesine `ndt`). "Ret" koşulu, zorunluluk ve 1.4.0'ın sayım formülleri de (kısaltılmış halleriyle) aynı yolla denendi, sonuç aynı. Python doğrulayıcısı, `party_from`, `per` ve `derive` şeması denenmedi.
- Elle yazılan ayrı bir toplam yoktur: dökümle tutmayan ikinci bir sayı olurdu. Onarılan yer hatadan uzunsa boy, onarılacak boy olarak girilir.
- Dağılım göstergeleri hataları sayar: `rt_`, `ut_`, `paut_defect_distribution` bu türden, `defect_type` ve hafta kırılımıyla, aynı iki koşulla (son rapor, "Ret"). Bugün kaynak başına tek hata sayıyorlardı.
- **Kurallar (Faz 2):** hatanın kaynağı raporun kaynaklarından biri olmalıdır; hatası olan kaynak rapordan çıkarılamaz; RT, UT ya da PAUT'ta "Ret" yazılıp hata girilmemişse uyarılır; "Kabul" yazılıp hata girilmişse engellenmez (kabul sınırı içindeki hata da yazılabilir).
- Giriş yeri raporun formudur: altında o raporun hataları (form bölümü, `weld_defect.report`). Weld log'da döküm yalnız okunur açılır.

**Kim ne görür:**

| Kişi | Hatalar | Zincir |
| --- | --- | --- |
| Taşeron | Kendi kaynağınınkiler (`via` `weld`, `company`); karışık raporda ötekilerinki yok | Kendi satırları. C1 başka taşerona verildiyse eskisi "Kesildi" görünür, yeni satır görünmez |
| NDT firması | Kendi raporlarınınkiler; yalnız onlara yazar | Talebindeki kaynağın numarası (`W04R1`) ve türü; `row_kind` görünür listesine eklenir. Başka firmanın raporundaki hatayı görmez |
| Muayene firması | Atanan kaynağınkiler | Yalnız atanan satır: W04 atanmışsa R1 kendiliğinden açılmaz |

Rapor **dosyası** 61 ve 65. kararlardaki gibi açık kalır.

**`weld_defect` eylemleri, on bir hazır rol:**

| Rol | Eylemler |
| --- | --- |
| Proje yöneticisi, kalite mühendisi, NDT firması | Okur, açar, düzenler, siler, dışa aktarır |
| Kalite inspektörü, kaynak mühendisi, inşaat mühendisi, müşteri kalite | Okur, dışa aktarır |
| Taşeron kalite, üçüncü taraf, salt okunur | Okur |
| Müşteri devreye alma | Yok (raporu da görmez) |

Kimin okuduğu, açtığı ve düzenlediği rapordakiyle aynıdır; tek fark silmedir: raporu açan rol, yanlış yazdığı hata satırını silebilmelidir. Raporun kendisini silmek yine yalnız proje yöneticisindedir.

### 9. Tabloda VT ve NDT

- `ndt_methods` listesine `ut` eklenir, `pt` yerine `mt_pt` gelir (sekiz yöntem); alan grubu ve test paketinin ilerlemesi onlarla genişler (1.4.0, karar 0023). UT göstergeleri 1.7.0'dadır.
- (1.7.0) `weld_log_grid` içinde kısaltılmış grup (`{ "group": "ndt", "summary": [...] }`) yerine bütün alanlar yazılır: NDT oranı, zorunlu, talep, rapor, tarih, sonuç; RT, UT ve PAUT'ta toplam tamir boyu ve hata sayısı. Film numarası ve açıklama ayrıntıdadır.
- **VT başlığı.** VT'nin sütunları (NDT oranı, zorunlu, tarih, rapor no, sonuç) "Gözle muayene (VT)" altındadır. `slot_labels` yalnız sıralı bağın yerleri içindir; düz alanlar için görünüm sütununa küçük bir biçim eklenir: `{ "heading": { "tr": "Gözle muayene (VT)" }, "columns": [{ "field": "vt_date", "short": { "tr": "Tarih" } }, …] }`. **Kısa ad** (`short`, isteğe bağlı) yalnız üst başlığın altında yazılır: "Gözle muayene (VT)" altında "Rapor no". Sütun tek başına anıldığında (sütun listesi, süzgeç, ekran okuyucu, Excel başlığı) alanın tam adı kullanılır; kısa ad oraya sızarsa hangi rapor olduğu bilinmez. Düz metin sütun da yazılabilir; aynı başlık altında iki kısa ad aynı olamaz. Dondurma, süzgeç ve yetki sütunların kendisine bakar. VT'yi NDT yöntemi yapmak seçilmedi: raporu NDT firmasından gelmez, kaynak muayenesinin adımında girilir.
- (1.7.0) Weld log'a "Satır türü" ve "Satırın hali" sütunları ve süzgeçleri eklenir. Hazır süzgeç: "Kaynak adedi" (kaynak sayılan tip, tamir değil, kesilmemiş); Faz 1'de de doğru sayar, çünkü hesaplanan alana değil saklananlara bakar.
- "RT bekleyenler" süzgecinin adı **"RT/UT/PAUT bekleyenler"** olur ve orana bakmayı bırakır (1.7.0): üçünden biri "Zorunlu" işaretli ya da oranı 100, kaynatılmış, ayara göre `met` değil; talebe girenler eklenir. 1.4.0'da süzgeç bugünkü gibi kalır, yalnız alanın adı değişir.
- Yaklaşık 60 NDT sütunu çıkar. Dokuz yöntemin hepsi her projede kullanılmaz: kişi kendi ekranında gizler, firma İş 6b ile kaldırır.

### 10. Öteki kurallarla ilişkisi

| Konu | Karar |
| --- | --- |
| **RT kategorisi** | R, C ve ret nedeniyle açılan RW `repair` ("Tamir") kategorisiyle açılır; ND-4'ün "tamir" beklemesi bunlardır. Başka nedenle açılan RW `process` ile. Üretim RT'si kuralı (`welder_first_production_rt`) yalnız satır türü boş ya da bu ikinci RW olan kaynakta çalışır |
| **NDT** | NDT oranı kopyalanır; R, C ve ret nedeniyle açılan RW'de tipin muayenesi zorunlu işaretlenir (BW, GW: hacimsel; ötekiler: MT/PT), gruba sayılmazlar (§7) |
| **Ceza** (9. karar) | İlk kaynağın ve C1'in reddi iki ceza doğurur, tamirin reddi doğurmaz. RW1'in reddi C1 gibidir: ikisi de baştan yapılmış kaynaktır. Aday koşuluna `joint_unit` ve "satır türü boş ya da yeniden kaynak (başka neden)" eklenir: o RW olağan bir üretim kaynağıdır ve adaydır; R, C ve ret nedeniyle açılan RW aday değildir. Reddedilen ceza kaynağının tamirinde ceza izi asıl kaynakta kalır |
| **Muayene adımları** | Kesme ve yeniden kaynak iki adımdan da geçer. Tamirde fit-up uygulanmaz (yeni plan `repair_rows`; 11. karar). İki listenin koşulu değişir: `fitup_submit_grid` tamiri dışarıda bırakır; `weld_submit_grid` "fit-up onaylı ya da kaynağı reddedilmiş" yanında **"tamir ve adımı başlamamış"** satırı da listeler, yoksa R1 hiçbir listede çıkmaz ve gönderilemezdi. `requires: ["fitup"]` için `docs/03`'e yazılır: **planın uygulamadığı adım aranmaz** |
| **Test paketi** | `follow`: kaynak pakete girince ya da çıkınca zinciri de girer çıkar. `tp_weld_list` ve resmi weld log tamir satırlarını da basar |
| **İptal** | İptal bağlantınındır, satırın değil: `cancel_*` `follow` içindedir, ilk satırda yazılır ve bütün zincire geçer. Yalnız C1 iptal edilebilseydi W04 "Kesildi" kalır, bağlantı sayımdan kaybolur, yeni satır da açılamazdı. Yanlış açılan C1 iptal edilmez, geri alınır ya da silinir. İptal edilmiş zincirden yeni satır açılmaz. `weld_cancel_flags` içindeki "Yeniden işleme" kalkar: aynı şeyi söyleyen ikinci yol olurdu |
| **Atama** | Devralınmaz (karar 0014 §7). Açma cevabı, atama yetkisi olana öneriyi verir (karar 0019 §9). Kaynak mühendisinde bu yetki yoktur: ona "Aslı şu muayene firmasına atanmış, atama yetkisi olan birine söyleyin" yazılır, yoksa iş muayenesiz kapanırdı |
| **Eski alanlar** | `is_repair` ve `repair_of` kalkar, yerlerini `row_kind` ve `derived_from` alır |
| **Anahtar** | Biçim değişmez: `ISO-1`, `SP01`, `W04R1`. Zincirin satırları `follow` sayesinde aynı izometri ve spool'dadır |

### 11. Excel'den yükleme (İş 8)

Eski weld log'larda R, C ve RW satırları zaten vardır ve dosyada yalnız numaralarından bellidir.

- **Tanıma:** numara, dosyada ya da projede var olan bir numarayla başlayıp tanımdaki soneklerle bitiyorsa (`W04R1`, `W04-R1`, `W04 C1`, `W04RW`) satır **aday** olur. En uzun sonek önce denenir (`RW`, `R`'den önce); sayı yoksa 1 sayılır. Dayanağı bulunmayan numara aday değildir.
- **Program karar vermez, sorar:** analiz ekranı sayıyı ve örnekleri gösterir ("124 satır tamir, 9 satır kesme gibi görünüyor"). Kişi hepsi için ya da satır satır "bağla" ya da "ayrı kaynak say" der. Seçilmeden yazılmaz: adet buna bağlıdır.
- **Hak:** bağlamak `import` yanında `derive` ister; yoksa o satırlar nedeniyle birlikte geri verilir. Taşeron yalnız kendi kaynağında.
- **RW'nin nedeni** numaradan okunamaz: "ret nedeniyle" mi "başka neden" mi, analiz ekranı hepsi için bir kez sorar, satır satır değiştirilebilir.
- **Zincir kurma:** ilk kayıt, tamirleri, sonra kesmeler sırasıyla. C ile RW arasında sıra numaradan bilinemez: kaynak tarihine, o da yoksa C'ye öncelik verilir. R1'i olmayan R2 kabul edilir, uyarılır.
- **Değerler dosyadandır:** kopyalama ve `set` çalışmaz, boş hücre boş kalır. Yalnız `follow` alanları ilk kayıttan gelir (iptal dahil); dosyada başka değer varsa satır hatalıdır.
- Numara tanımdaki yazıma çevrilir (`W04-R1` → `W04R1`) ve eşleme sonraki yüklemede iki yazımı da tanır.
- Daha önce "ayrı kaynak" diye girilmiş satırı zincire bağlamanın tek yolu budur; tabloda ayrı bir "bağla" düğmesi istenirse sonra eklenir.

### 12. Ekran (İş 6)

- Satırın düğmesi yalnız hakkı olana, zincirin son satırında ve `when` sağlanınca görünür; kaynak reddedilmişse satırda belirgin durur, değilse satır menüsündedir.
- Pencere (taslak 8): seçilebilen türler, alacakları numaralar, öneri ve nedeni ("iki tamir yapılmış"). Yeniden kaynak iki satırdır: "ret nedeniyle" ve "başka neden"; ikisinde de neden kutusu zorunludur. Seçilemeyen tür nedeniyle birlikte soluk durur ("Ret yok: kesilen kaynak RW olur").
- Tamir boyu hücresinden döküm açılır (taslak 7). Döküm `weld_defect` listesidir, kendi yetkisiyle okunur.
- Türetilen satırın kilitli hücreleri nedenini söyler: "İlk kaynaktan gelir: W04".

## Ne zaman ne çalışır

| | Faz 1 (İş 5, 6) | Faz 2 |
| --- | --- | --- |
| Satır açma, numara, zincir, hal, kilitli alanlar, sıralama, geri alma | Evet | |
| Önerinin tamir sayısına bakması | Evet (`row_no` saklanır) | |
| "Reddedilmiş" bilgisi | Yalnız VT; NDT sonucu toplanan alandır, bilinmez sayılır ve engellemez | Evet |
| Hataların girilmesi ve dökümü | Rapor türüyle birlikte evet | |
| Toplam tamir boyu, NDT sonucu, kayıt içi adetler | Boş görünür | Evet |
| Göstergeler, grup açığı, muayene planı, ceza | Boş görünür | Evet |
| NDT oranı ve "Zorunlu" işareti | Elle ya da Excel'le girilir; R ve C açılırken BW ve GW'de RT, ötekilerde MT/PT işareti konur | Oranı kural yazar (§7) |

### Hangisi hangi parçada gerçekten görünür

| Ne | Parça | Toplama hesabını bekler mi |
| --- | --- | --- |
| VT tarihi, rapor no, sonuç | 1.7.0 ile tabloda, 6-3'te yazılır | Hayır, düz alanlardır |
| NDT oranı (VT dahil) | 1.4.0, 6-3 | Hayır |
| "Zorunlu" işareti | 1.7.0, 6-3 | Hayır |
| Yeni satır (R1, C1, RW1), numara, hal | 6c | Hayır |
| Hataların girilmesi | 1.7.0, 5-10 ve İş 7: raporun formunda; hataların kendi listesinden de (`weld_defect_grid`) | Hayır, ama raporun kendisi gerekir |
| Hataların dökümü (satır altında açılan) | 6c; hatalar girilince dolar | Hayır, hata kayıtlarının listesidir |
| NDT talep no, rapor no, tarih, **sonuç**, **toplam tamir boyu** | Sütunları grubun içindedir, 1.7.0 ile açık gelir; **boştur** | **Evet** |
| "Reddedilmiş" bilgisi, türün buna göre daraltılması, reddeden yöntem | VT için 6c | NDT için **evet** |
| Test paketinin ilerlemesi, izometri ve spool'un kaynak adedi | Sütun boş | Evet |
| Grup açığı, panolar, ceza ve oran kuralları, muayene planı | Faz 2 | Bu hesap yetmez; gösterge ve kural motoru ister |

**Toplama öne alınmaz** (17. karar). Raporlardan toplanan ve kayıt içinde hesaplanan değerler Faz 2'de dolar. Bunun sonuçları bilinerek kabul edilmiştir:

- Kişi raporu ve hataları girse de weld log'da sonucu, rapor numarasını ve toplam tamir boyunu göremez; onları raporun kendisinde ve hata dökümünde görür.
- Tamir penceresi NDT reddini bilmez: dört seçenek de açıktır, "ret kaydı görünmüyor" der, öneri yalnız tamir sayısına bakar.
- Boş sütun "muayene yapılmamış" diye okunmasın diye nedeni başlığında yazar (karar 0021, `later`); süzgeci de sunulmaz.
- Faz 2'de hesap gelince bütün kayıtlar bir kez baştan hesaplanır (kural 10); paket sürümü değişmez.

## Şema ve motor değişiklikleri

| Yer | Değişen |
| --- | --- |
| `schema/definition.schema.json` | **1.4.0 için yalnız** karar 0023'ün ekleri (§3 `folded` ve cümle, §4 eşleşme). **1.7.0 için:** görünüm sütununda `{ heading, columns }` ve içindeki sütunda `{ field, short }`; hazır süzgeç öğesinde (`saved_filters`) `id`; göstergede `per`; koşulda `{ "setting": "<ayar>", "is": … }`; kayıt türünde `party_from`; `record_types.<tür>.derive`; rol eylemi `derive`; kural olayı `derive` |
| İki doğrulayıcı ve bozma testleri, 1.7.0 (başlık) | Başlık içindeki sütun bir kez geçer, alanı vardır; aynı başlıkta kısa adlar ayrı; başlık iç içe geçmez; hazır süzgecin `id` değeri vardır ve görünümde tektir |
| İki doğrulayıcı ve bozma testleri, (kurallar) | 1.4.0 (NK-1): eşleşen alanların tipi ve listesi aynı, `in` çok seçimli, aralık uçları sayı, `prefer` ile yazılan değer sayı, her ölçüt kuralın `on` listesinde. 1.7.0: `per` alanları bileşenlerin kırılımında ve kırılım yalnız `per` içinden; `party_from` zorunlu tekli bağdır, hedef türün `party_field` alanı vardır ve hedefin kendisi `party_from` taşımaz |
| İki doğrulayıcı ve bozma testleri, 1.7.0 (türetme) | Numara alanı metin ve anahtarda; beş alanın adı bildirilmemiş ve ayrılmış değil; `follow`, `copy`, `set` yolları var, yazılabilir ve birbirini dışlar; **anahtarın öteki alanları `follow` içinde**; zorunlu her alan kopyalanır ya da doldurulur; sonek rakamla bitmez, aynı soneki taşıyan türlerin `number_from` ve `replaces` değerleri aynı; koşullar tür denetiminden geçer ve **`derive` taşıyan role açıktır**; `states` iki değeri de adlandırır; anılan her `fact` vardır ve ek yalnız `any` listesine olur; `reason_field` uzun metin; `derive` eylemi yalnız `derive` taşıyan türde |
| `libs/definition` | Türetme alanları modele eklenir (`model.ts`), gizlilik bağımlılığı: `state` ve `kind` zinciri açık eder, `number_field` gibi değerlendirilir |
| `libs/engine/src/access` | `RECORD_ACTIONS`, `checkDerive`, satıra bağlı yazılabilir alanlar |
| `libs/engine/src/records` | `party_from`: yazıcıda sahip, rapor üstünde `checkUpdate`, sahip değişince ve geri almada hizalama. Göstergede `per` ve kapsam kuralı (Faz 2). Modelde `derive`; saf `planDerive` (numara, değerler, hal, öneri); yazıcıda zincir kilidi, `follow`, `chain_shared`, `$chain`; okuyucuda sıralama; geri almada `derive` koşulu ve zincirin yeniden hizalanması |
| `libs/engine/src/roles` ve web | Eylemin kutusu ve etiketi. Ad tanımdan okunur (`derive.label`), ekranda sabit yazılmaz |
| Göç | Sıralama dizini: `$chain` ifadeleri üstünde, `record_key_order_live` yerine (5-8) |

`docs/02` (ND-1 ölçütleri, ND-3 firma kırılımı), `docs/03` (türetme, eylem, olay, sütun başlığı, kural tablosunun eşleşmesi), `docs/04` (`$chain`), 0014 §7 ve §12, 0019 §4 ve §6, 0020 §9 (sayım tablosu buraya taşındı), `docs/05`, `docs/06`, `docs/sozluk.md` ve `CLAUDE.md` kodlayan parçalarla güncellenir.

## Parçalar ve sıra

| Parça | İçerik | Beklediği |
| --- | --- | --- |
| **4-1c-a Sütun başlığı** | Şemada yalnız başlık, kısa ad ve hazır süzgecin `id` değeri; iki dilde tip, doğrulayıcı, bozma testleri, `docs/03` | 5-0b |
| **4-1c-b Kişinin girdiği sütunlar, flanş ve tork** | Aşağıdaki kapsam listesi; 1.7.0'ın ilk işlemesi | 4-1c-a |
| **4-1c-c Kural başına hesap, sahibi bağdan gelen kayıt** | `per`, `party_from`; iki doğrulayıcı. `lookup.match` ve `prefer` karar 0023'ün NK-1 parçasındadır (1.4.0); kayıt kalıpları ertelendi | 4-1c-a |
| **4-1c-d Türetme şeması ve hak** | `derive` özelliği, eylemi ve olayı, iki doğrulayıcı, `checkDerive`, "Roller" ekranındaki kutu. Yetki işidir: sıkı denetim | 4-1c-a |
| **4-1c-e Paket 1.7.0** | Bir dalda dört işleme: (1) sayım alanları ve gösterge koşulları (§6), UT ve VT göstergeleri, paketin VT toplamları, hacimsel aile (ayar, `vol_*`, `met`); (2) `must_test`, `in_lot`, grup açığı; (3) `weld_defect`; (4) türetme, rol hakları, `open_rows`, `repair_rows` planı ve iki muayene listesi, ceza ve üretim koşulları. `is_repair` ve `repair_of` kalkar | 4-1c-b, 4-1c-c, 4-1c-d |
| **5-10 Sahibi bağdan gelen kayıt** | `party_from` yazma, geri alma ve çöpten dönüşte | 5-4b, 5-5, 4-1c-c |
| **5-8 Türetme** | `planDerive`, iki rota, zincir, sıralama ve dizini (göç), geri alma; ölçüm | 5-4b, 5-5, 4-1c-d |
| **6c Ekran** | §12 | 5-8, 4-1c-e, 6-3 |
| **İş 8** | §11 | 5-8, 4-1c-e |
| **Faz 2** | Toplama ve hesap, kurallar (NDT kurallarının uygulanması dahil), planlar, göstergeler | |

- **İlk tablo (6-1c) hiçbirini beklemez**, 1.3.0 ile açılır (karar 0021). 1.7.0 hazır olunca tabloya VT, NDT, flanş ve tork sütunları gelir; bunun için yeni bir deneme projesi açılır, çünkü kurulu proje yükselmez.
- **1.7.0, ilk gerçek projeden ve Faz 2'den önce bitmek zorundadır.** 1.4.0 ya da 1.5.0 ile kurulmuş bir proje tamir satırı, hata kaydı, doğru sayım, flanş, tork ve "Zorunlu" işareti olmadan kalır ve sonradan kazanamaz. Gerçek proje açılmadan önce bu, geçiş ölçütü olarak denetlenir.
- **`party_from` taşıyan tür, 5-10 gelene kadar yazmaya kapalıdır** (`not_supported`).

**4-1c-a kapsamı.** (1) `view_grid.columns` içinde `{ "heading": <etiket>, "columns": [ "<alan>" | { "field", "short" } ] }`; (2) Python ve TypeScript doğrulayıcısı aynı kodlarla: bilinmeyen alan, iki kez geçen sütun, aynı başlıkta aynı kısa ad, iç içe başlık, boş liste; (3) başlık içindeki sütun yetki, sahiplik, `frozen`, yama etkisi ve menü hesabında düz sütun gibi görünür; (4) hazır süzgeç öğesine (`saved_filters`) `id`: adres ve kişinin tercihi süzgeci sırasıyla değil kimliğiyle anar (karar 0021); görünüm içinde tektir; (5) üretilen tipler, bozma testleri, `docs/03`. `id` zorunlu olursa hazır paketler aynı işte alır ve bu bir paket sürümü ister; isteğe bağlı başlar, 1.7.0 hepsine yazar, doğrulayıcı hazır paketlerde eksik olanı bildirir.

**4-1c-b kapsamı (`piping` 1.7.0).** Önce 1.4.0 için yazılmıştı. NDT kurallarının istediği kısmı 1.4.0'la geldi ve aşağıda "(1.4.0'da)" diye yazar; kalanı 1.7.0'dadır.

- **Bağlantı tipleri ve tork** (0020 §9): `fj`, `thd`; `non_weld_joint_types` ve `torque_joint_types` ayarları; tork alanları, `torque` adımı, iki plan, üç görünüm, `fitup_submit_grid` koşulu, `ndt_requirement` ve `create_ndt_request` tip koşulu, `rt_category` görünürlüğü. 0020'nin **sayım** tablosu 1.7.0'dadır.
- **Yöntemler:** `ut` eklenir, `pt` yerine `mt_pt` ("MT/PT") gelir ve `pt_` ile başlayan göstergelerin adı değişir; `only_for` listelerine `ut` (1.4.0'da). Talep ve raporda `technique` (MT ya da PT; 1.4.0'da).
- **VT:** `vt_rate` (varsayılan 100) ile `vt_rule` (ikisi 1.4.0'da) ve `vt_mandatory`.
- **Oran:** `requirement_percent` alanı `group_rate` olur (etiketi "NDT oranı", yardım metniyle), yanına `group_rule` gelir (1.4.0'da); `mandatory` ("Zorunlu") eklenir; ikisini ve VT'ninkileri yalnız kalite ve kaynak mühendisi yazar. `penalty_mark_weld` ve `welder_first_production_rt` orana 100 yazıp kural numarasını boşaltmak yerine `rt.mandatory` yazar; `welder_first_rt_percent` ayarı kalkar. `ndt_progress.required_count` ve `rt_backlog_by_category` "Zorunlu ya da oranı 100"e bakar. Üç toplam göstergesinde yalnız ad değişir.
- **Sütunlar:** weld log'da VT başlığı, sekiz yöntemin bütün sütunları, tork tarihi; "RT/UT/PAUT bekleyenler" süzgeci; her hazır süzgece `id`. `iso_weld_draft.ndt_percent` etiketi.
- **Testler:** rol tabloları (yeni alanların kime kapalı olduğu), menü tablosu, kilit dosyası.
- **NDT kuralının ölçütleri ve eşleşmesi:** karar 0023 §4 (1.4.0'da).
- **Bu parçada yoktur** (1.7.0'ın öteki işlemeleridir): `weld_defect`, sayım alanları, `per`, türetme.

- 5-3b'yi yazan bu kararı beklemez: zinciri olmayan veride sıralama aynıdır. Sıralama ifadesini tek yerde kurması yeter.
- 4-1c-d ile 5'in parçaları aynı anda yürüyebilir; ortak dosyaları `access/types.ts` ve `write.ts`.

## Testler

- **`planDerive`, uydurma türle:** her tür zincirin numarası, hali ve sırası; kopyalanan, kilitli, doldurulan ve boş alanlar; pasif seçenek ve gizli alanın kopyalanması; öneri; elle yazılmış aynı numara; rastgele zincirde değişmezler (tek `last`, tek sayılan satır, ayrı numaralar).
- **Hak:** sahibi, ikinci firma, açan geçer; `via`, `shared`, atanan ve başka firma geçmez; `create` yetkisi olmayan ama `derive` olan geçer, tersi geçmez; taşerona verilince yalnız kendi kaynağı; cevapta gizli alan ve görünmeyen ardıl yok.
- **Başka firmanın satırı:** W04 A'nın, C1 B'nin: A'nın `follow` alanı, numara ve iptal yazması tekli, toplu, içe aktarma ve geri almada `chain_shared` alır, B'nin kaydı, sürümü ve geçmişi değişmez; ana yüklenici değiştirir.
- **Yarış:** aynı kayıttan iki kişi; satır açılırken aslının silinmesi, izometrisinin değişmesi, numarasının değişmesi; geri alma ile ikinci tamir.
- **Geri alma:** satır açma geri alınınca aslının hali döner; ardılı varken `linked`; `create` yetkisi olmayan kaynak mühendisi kendi açtığını geri alır; izometri değişikliği araya R2 girdikten sonra geri alınınca zincir tek izometridedir; çöpten dönen satır güncel numarayla gelir; başkasının paket değişikliği geri almayı engellemez.
- **İptal:** ilk satırda yazılınca bütün zincir sayımdan düşer; türetilen satırda yazılamaz; rastgele zincirde iptalle birlikte de sayılan satır bir ya da sıfırdır.
- **Oran:** %10'luk grupta çekilmeyen kaynak hiçbir "bekleyen" listesinde ve paketin gerekeninde yoktur; bir grubun fazlası ötekinin açığını kapatmaz; R, C, ceza ve üretim kaynağı grubun iki tarafında da sayılmaz; elle işaretlenen kaynak sayılır; iki taşeronun kaynağı tek grupta toplanır; reddedilip kesilen kaynak çekilmiş sayılmayı sürdürür. `requirement_percent` pakette hiçbir yerde geçmez.
- **NDT kuralları:** boş ölçüt hepsine uyar, dolu ölçüt kaynağın boş değerine uymaz; aralık uçları dahil; öncelik sırası ve eşitlik; ölçüt değişince oran ve kural numarası değişir; kuralı olmayan kaynak süzgeçte çıkar; tanıma eklenen yeni ölçüt kod değişmeden çalışır (Faz 2, uydurma türle). 1.7.0'da yalnız tanım sınanır.
- **Zorunlu tipler:** BW ve GW'nin R ve C'si RT işareti alır, FW, SW ve LET'inki MT/PT; ayara tip eklenince değişir.
- **Hacimsel aile:** yukarıdaki 100 kaynaklık örnek iki ayarda; ortak kaynak bir kez; biri ret biri kabul; oranlar eşit; yalnız birinin oranı var.
- **Test paketi:** zorunlusu kabul edilmiş paket, grubun açığı varken de tamamdır; örnekleme için çekilip reddedilen kaynak onu açar; tamiri kabul edilince kapanır.
- **Tür seçimi:** ret var, yok ve bilinmiyor; her tür için sunucunun cevabı; RW nedensiz açılmaz; ret nedeniyle açılan RW C'nin zorunlularını taşır, öteki taşımaz; ikisinin sayacı ortaktır (RW1, RW2); C2'ye kesme önerilmez.
- **Hatanın sahibi:** firma istekte yazılamaz; raporu yalnız bağdan gören taşeron hata ekleyemez; raporun firması değişince hatalar yeni firmaya açılır, eskisine kapanır; on bir rolün eylem tablosu.
- **Sayım:** §6. **Hata:** iki rapor, iki yöntem, "Kabul" sonuçlu kaynağın hatası toplama ve dağılıma girmez, karışık raporda rakibin hatası (kanarya).

**Bozma testleri:** (1) tamir `joint_unit` içinde sayılır; (2) `replaced` yalnız doğrudan aslına yazılır; (3) ret oranı `joint_unit` kullanır; (4) atanan firma satır açar; (5) `derive` için `create` aranır; (6) sayaç silinen satırı sayar; (7) C1'in tamiri `W04R3` olur; (8) metin sırası kullanılır ya da azalan sırada tamir aslının üstüne çıkar; (9) `follow` alanı türetilen satırda yazılır ya da ilk kayıtta değişince kalır; (10) ikinci ardıl açılır; (11) kopyalanan gizli alan cevapta görünür; (12) `create` olayı çalışır ve oranı ezer; (13) hata toplamı bütün raporları toplar; (14) test paketinin ilerlemesi asıl satıra bakar; (15) NDT firması başka firmanın hatasını görür; (16) "bekleyen" süzgeci orana bakar; (17) grup açığı firma toplamından hesaplanır; (18) tamir satırı gruba sayılır; BW'nin tamiri RT işareti almaz, soketinki alır; hacimsel oranlar toplanır ya da ortak kaynak iki kez sayılır; (19) retsiz kaynaktan C açılır; (20) tamirin reddi ceza doğurur; (21) kural, zorunluluğu orana 100 yazarak söyler; (22) başka firmanın satırına `follow` yazılır; (23) geri alma türetilen satıra eski değeri yazar; (24) `cancel_flag` `follow` dışında kalır; (25) hata toplamı sonuca bakmaz; (26) hatanın firması istekten alınır ya da raporu görmek yeter; (27) `weld_submit_grid` tamiri göstermez; (28) `weld_row` NDT firmasının listesinden çıkar; (29) öneri `row_kind` sormaz; (30) koşul alanı gizli role `derive` verilir; (31) reddi duran örnekleme kaynağı paketi açık tutmaz ya da grubun açığı tutar; (32) grup firmaya bölünür; (33) boş ölçüt hiçbir kaynağa uymaz; (34) iki kuraldan düşük oranlı geçer; (35) aralığın alt ucu dahil sayılır; (36) `must_test` aslının reddine bakmaz; (37) süreç kaynağı iki yerde birden sayılır.

### Yetki ve bütünlük ölçütleri

Bu kararın yetki ve veri bütünlüğüyle ilgili her cümlesi burada bir ölçüte bağlıdır. Ölçüt, kendi parçasında geçen bir testle ve o cümleyi bozan bir bozmayla kapanır; parça bunlar olmadan bitmez.

| No | Ölçüt | Yer | Parça |
| --- | --- | --- | --- |
| Y1 | Oran ve "Zorunlu" alanına (VT'ninkiler dahil) taşeron, NDT ve muayene firması, inspektör yazamaz: tekli, toplu ve içe aktarmada `field_read_only` | §7 | 4-1c-b, 5-4b |
| Y2 | Başlık içine konmuş kapalı alan, düz sütundaki gibi hiç gösterilmez; başlığı da tek başına kalmaz | §9 | 4-1c-a, 6-1a |
| Y3 | `derive` hakkı: sahibi, ikinci firma, açan ve `all` geçer; `via`, `shared`, atanan, başka firma geçmez; `create` yetmez ve gerekmez | §3 | 4-1c-d, 5-8 |
| Y4 | `derive` taşıyan rol, koşulların okuduğu her alanı görür; görmüyorsa tanım reddedilir | §3 | 4-1c-d |
| Y5 | Kopyalanan ama kişiye kapalı alan cevapta, hata ayrıntısında ve pencerede yoktur | §3 | 5-8 |
| Y6 | Başka firmanın satırına dolaylı yazılmaz: `chain_shared`; tekli, toplu, içe aktarma, geri alma | §4 | 5-8, İş 8 |
| Y7 | Görünmeyen ardıl ne `already_derived` ne `key_taken` cevabında numarasıyla geçer | §2, §4 | 5-8 |
| Y8 | Hatayı yalnız raporu değiştirebilen yazar ve siler; raporu bağdan gören taşeron yazamaz | §8 | 5-10 |
| Y9 | Karışık raporda taşeron ötekinin hatasını, sayısını ve boyunu hiçbir uçta görmez (kanarya) | §8 | 4-1c-e, 5-10 |
| Y10 | On bir rolün `weld_defect` eylemleri elle yazılmış tabloyla aynıdır | §8 | 4-1c-e |
| Y11 | `per` taşıyan gösterge ve paket uyarısı dar role verilmez; dar rolün sayısı yalnız kendi kayıtlarındandır | §7 | Faz 2 |
| Y12 | Kural sayfasını yalnız yetkisi olan değiştirir; taşeron, NDT ve muayene firması göremez | §7 | 4-1c-e |
| V1 | Bir kayıttan iki canlı ardıl açılamaz: aynı anda iki kişi, çift basış, çöpten dönüş | §4 | 5-8 |
| V2 | Her zincirde sayılan satır tam birdir, iptal edilmiş zincirde sıfır; son satır tektir; numaralar ayrıdır (rastgele zincir) | §1, §6 | 4-1c-e, 5-8 |
| V3 | Türetilen satırın `follow` alanları ve numarası her işlemden sonra ilk satırınkiyle aynıdır: değiştirme, geri alma, çöpten dönüş | §4 | 5-8 |
| V4 | İptal yalnız ilk satırda yazılır ve bütün zincirdedir | §10 | 5-8 |
| V5 | Hatanın sahibi her işlemden sonra raporunkiyle aynıdır | §8 | 5-10 |
| V6 | Satır açma, zincir ve sahip yazmaları tek işlemdir; değişen her değerin bir geçmiş satırı vardır, tek adımda geri alınır | §4 | 5-8, 5-10 |
| V7 | Ret kayıtlıyken "başka neden", ret yokken Tamir ve Kesme açılamaz; nedensiz RW açılamaz; bilinmiyorsa hepsi açıktır | §1 | 5-8 |
| V8 | `derived` bütünüyle silinip yeniden kurulunca aynı değer çıkar | §1 | 5-8, Faz 2 |
| V9 | Muayenesi yinelenmemiş tamir paketi "tamam" göstermez, işaret unutulmuş olsa da | §7 | Faz 2 |
| V10 | Yerine geçme açıkken PAUT ya da UT kabulü RT gereğini kapatır, biri ret ise kapatmaz; kapalıyken kapatmaz. Ayarı açıp kapamak hiçbir kaydı değiştirmez | §7 | Faz 2 |
| V11 | MT/PT'de son rapor geçer: PT reddinden sonra MT kabulü gereği kapatır | §7 | Faz 2 |

## Verilen cevaplar

Sorulan soruların hepsi 23 Aralık 2026'da kapandı:

| Soru | Cevap | Karar |
| --- | --- | --- |
| İki tamirden sonra kesilenin numarası | `W04C1` | 6 |
| Ret olmadan satır açılır mı | Açılır, nedeniyle; kesilen kaynak RW1 olur | 7 |
| R ve C'nin NDT'si | Muayenesi zorunlu, biri yeter: BW ve GW'de RT, UT ya da PAUT; ötekilerde MT ya da PT. Retsiz RW oranına uyar | 8, 10, 14 |
| Tamirin reddi ceza doğurur mu | Hayır; C1'inki doğurur | 9 |
| Tamir fit-up'tan geçer mi | Hayır; C ve RW geçer | 11 |
| WPS dolu mu gelir | Boş gelir | 12 |
| Kesilen kaynak geçmiş ayın adedinden düşer mi | Düşer | 13 |
| Soket ya da köşe kaynağının tamirinde RT | Zorunlu değil, MT ya da PT'den biri | 14 |
| %10 hangi topluluktan | Bütün projeden; oranlar kural sayfasından | 15 |
| Test paketinin NDT'si ne zaman tamam | Paketteki iş bitince | 16 |
| NDT sütunlarının hesabı öne alınsın mı | Hayır | 17 |
| Ret yokken Tamir (R1) da açılabilsin mi | Hayır: "Ret yoksa RW"; nedeni zorunlu, RT'si grubun oranına uyar | 7, 10 |
| İki NDT kuralı uyarsa hangisi | Yüksek oran (ona söylenen varsayılan) | §7 |
| Oranın adı ve hangi muayenelerde olduğu | "NDT oranı"; VT, RT, UT, PAUT ayrı, MT/PT tek (doğrulandı) | 18 |
| RT, UT ve PAUT birbirinin yerine geçer mi | Evet, biri yeter; projeye göre kapatılabilen ayar | 19 |
| Basınç sınıfı kural ölçütü mü | Zorunlu değil; standartlar ona bakmadığı için ölçüt olmadı | 0023 |

Ona sorulmadan yazılan varsayılanlar: üç yöntemin oranı farklıysa en yükseği geçer; reddeden muayene başka ailedense o da istenir; yalnız VT'den ret alan soket ve köşede MT/PT işaretlenir (§7); ret varken RW seçilebilir ve C gibi muayene edilir (§1); RW1'in reddi C1 gibi ceza doğurur; başka nedenle açılan RW ceza adayıdır (§10).

Bu kararda açık soru kalmadı. NDT kurallarının soruları karar 0023'tedir.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Oranı tek alanda bırakıp yalnız adını değiştirmek | Ceza ve tamir "100" yazmayı sürdürürdü; grubun gerçek oranı silinir, %10'luk kaynağın borcu var mı yine bilinmezdi |
| "Zorunlu"yu `rt_category` alanından okumak | §7: kategori yalnız RT'nindir ve nedeni söyler, borcu değil |
| Grubu taşeron başına saymak | 15. karar; önerimizdi, proje sahibi seçmedi |
| Grubu sınıf, akışkan ve tip birleşiminden kurmak | Ölçütler projeye göre değişir; genel bir kuralın kaynakları tiplerine göre ayrı gruplara bölünür, her birinde yukarı yuvarlanırdı |
| Oranı kaynakta saklamayıp her okumada kuraldan hesaplamak | Kural değişince eski kaynakların gerekeni kimse onaylamadan değişirdi (ND-2 sayıyı gösterip sormayı istiyor) |
| RW için tek tür ve ayrı bir "neden türü" alanı | Pencereye soru biçimi, tanıma yeni bir özellik isterdi; aynı soneki paylaşan iki tür aynı işi görür |
| İptali satır satır yazmak | Rastgele zincirlerde bağlantı sayımdan kayboluyor ya da iptal edilen sayılmayı sürdürüyordu |
| Grubun hangi kaynaklarının çekileceğini programa seçtirmek | Seçim mühendisin işidir (ND-5 "elle"); ceza seçimi gibi bir öneri sonra eklenebilir |
| Kural motorunun `create` eylemiyle açmak | Faz 2'dedir; numara, zincir, kilitli alan ve "tek ardıl" bilmez |
| Var olan `parent` (üst kayıt) özelliği | Üst kayıt ağaçtır, zincir değil; motorda yazması yoktur (karar 0019 §2) |
| Aslına "kesildi" alanı yazmak | Geri almada iki kayıt birden tutarlı kalmalıydı; zincirden hesaplanınca kendiliğinden tutar |
| `cancel_flag` ile "kesildi" demek | Sayımdan doğru düşürürdü, ama neden ister, ret oranında ve süreç RT'sinde iptal edilmişle karışırdı |
| Numarayı elle yazdırmak | Sayaç, sıralama ve öneri numaraya güvenemezdi |
| Hataları metin ya da en büyük hata olarak tutmak | 2. karara aykırı; dağılım göstergesi yanlış sayar |
| Tamiri ayrı kayıt türü yapmak | Kendi fit-up'ı, NDT'si, kaynakçısı ve paketi vardır: her talep, rapor ve sayım iki türü birden bilmek zorunda kalırdı |

## Bilinen sınırlar

- Aynı kaynakta iki ayrı yer tamir edilecekse tek R1 satırı açılır; yerler hata dökümündedir.
- Rapor sonradan "Kabul"e çevrilirse açılmış R1 kendiliğinden kapanmaz; kişi geri alır.
- **Satırın hali, atanan muayene firmasına kendisine atanmamış bir işin varlığını söyler** ("Devamı var", "Kesildi"). 38. karar atanmayan işin hiç görülmemesini istiyor; o işin numarası, tarihi ve içeriği görünmez. Hal o role gizlenseydi kesilmiş kaynağı duruyor sanırdı.
- Çap, kalınlık, tip ve malzeme bir kez kopyalanır: W04'teki yazım hatası sonradan düzeltilirse açılmış satırda elle düzeltilir. Tamir sayılmadığı için adetleri bozmaz; C1 ve RW1'de inç-dia düzeltilene kadar eski çapla kalır.
- Zincirin bir satırı başka taşerondaysa ilk taşeron kendi kaynağının izometrisini, paketini, numarasını ve iptalini değiştiremez; ana yüklenici değiştirir.
- `row_kind`, NDT firmasına kaynağın tamir olduğunu söyler; numara zaten söylüyor.
- C1 başka taşerona verilince ilk taşeronun adedi bir düşer, ötekininki bir artar.
- Kaynak tarihi boş olan kaynaktan da satır açılabilir: tarihi eksik girilmiş eski kayıtlar engellenmesin diye koşul konmadı.
- Yeni bir hacimsel yöntem eklenince `vol_*` alanlarının formülüne de eklenmelidir; "Tabloyu düzenle" (İş 6b) bunu kendiliğinden yapmaz.
- Faz 1'de hesap olmadığı için "biri yeter" görünmez: RT'si zorunlu işaretli kaynakta PAUT sütunu da ayrı durur.
- VT oranını 100'den az yazan projede de kaynak muayenesi adımı her kaynak için açılır; muayene edilmeyen kaynak "gönderilmedi" kalır, engel olmaz.
- 1.3.0 ve öncesiyle kurulu projede oran eski anlamıyla kalır. 1.4.0'da "Zorunlu" alanı yoktur; ceza ve ilk üretim kuralları RT oranına 100 yazmayı sürdürür ve kural numarasını boşaltır: kaynak grubundan çıkar, oranı artık bir kuralın değildir. 1.4.0 ve öncesinde satır açılamaz, tamir `is_repair` işaretiyle elle gösterilir.
- Grubun bütün proje olması, bir taşeronun hiç çekilmemesine izin verir; bekleyen iş sayfasındaki firma kırılımı bunu gösterir, engellemez.
- Faz 2'ye kadar kural sayfası yazılır ama uygulanmaz; oran sütunu Excel'den ya da elle gelir ve kurala uyup uymadığı denetlenmez.
- Taşeronun yüklediği weld log'daki oran sütunu alınmaz (yazma hakkı mühendislerindir); analiz ekranı söyler.
- Faz 1'de ret bilinmediği için kişi retsiz kaynaktan R ya da C, reddedilmiş kaynaktan "başka neden" ile RW açabilir; Faz 2'de aynı istekler reddedilir, açılmış satırlar kalır. İkinci durumda reddeden muayene yine zorunlu olur ve satır "Aslı reddedilmiş, başka nedenle açılmış" süzgecinde çıkar.

## Denetimden sonra değişenler

| Bulgu | Değişen | Yer |
| --- | --- | --- |
| Y1 Oran grubundur | `group_rate` ve `mandatory` ayrımı, iki listenin birleşimi, paketin gerekeni. Zorunluluğu kategoriden okuma önerisi alınmadı (gerekçesi yerinde) | §7 |
| O1 Başka firmanın satırına yazma | `chain_shared` | §4 |
| O2 Geri alma zinciri bozuyor | Zincir ilk satırdan yeniden hizalanır; motorun yazması "dokunma" sayılmaz | §4 |
| O3 İptal | `cancel_*` `follow` içinde; ayrı "dayanağı izle" özelliği kalktı | §1, §10 |
| O4 0020'den düşenler | Tablo geri geldi | §6 |
| O5 Tamir gönderilemiyor | İki listenin koşulu, "uygulanmayan adım aranmaz" | §10 |
| O6 "Kabul"ün hatası | "Ret" koşulu | §8 |
| O7 Hatanın sahibi | `party_from`, on bir rolün tablosu | §8 |
| S1, S3 RW'nin nedeni | İki seçenek, ortak sayaç; başka nedenli RW ceza adayı | §1, §10 |
| Sonraki cevaplar | 14 ile 17. kararlar: zorunlu tipler ayarda, topluluk bütün proje, kural sayfası, paketin ölçütü, hesap Faz 2'de | §7, "Ne zaman ne çalışır" |
| S2 Kesilen kaynak grupta mı | Alınmadı, düşer; gerekçesi ve örneği yazıldı | §7 |
| D1, D2, D3, D6, D8 | Öneri koşulu, tür başına ret koşulu, `derive_condition_hidden`, `open_rows` ve uyarı, oranın ezilmesi | §1, §3, §6, §7 |
| D4, D5 | Bilinen sınır | "Bilinen sınırlar" |
| D7 Halin adı | `states`; "Kesildi" RW'de de kaldı, proje sahibinin sözüdür | §1 |
| Sıralama, sürüm | Dizin göçle baştan; 1.4.0 ve 1.7.0 ayrıldı | §5, "Parçalar ve sıra" |

**Dar yeniden bakış** (aynı gün):

| Bulgu | Değişen | Yer |
| --- | --- | --- |
| B1 Grup açığı dar role | Gereken, açık ve paket uyarısı yalnız kapsamı `all` olana | §7 |
| B2, B3 Unutulan işaret | `must_test` aslının reddine de bakar; hazır süzgeç | §7 |
| B4 Sahip geri almada kayıyor | Raporun o anki değerinden hesaplanır | §8 |
| B5 İptal sayımda kalıyor | `joint_unit` ve `ndt_progress` iptali sorar | §6 |
| B6 Ret yokken tamir | Soruldu: "Ret yoksa RW" | §1 |
| B7 İki kez sayılan süreç kaynağı | Kategori göstergesi süreci saymaz | §6 |
| B8 "Zorunlu yöntem" ayarı | "Biri yeter" ayarıyla kapandı | §7 |
| 1.4.0'ın boyu, iki kuralda öncelik | Küçültüldü; `prefer` tanımda | "Parçalar ve sıra", §7 |
