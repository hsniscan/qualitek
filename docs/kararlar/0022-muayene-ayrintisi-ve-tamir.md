# 0022: Muayene ayrıntısı, hatalar ve kayıttan türetilen satırlar

Durum: **taslak; proje sahibinin cevapları ve tarafsız denetimin bulguları işlendi** (23 Aralık 2026; "Denetimden sonra değişenler"). Parça 4-1c, `piping` 1.4.0 (sütunlar, hatalar, oran, flanş ve tork) ve 1.5.0 (tamir, kesme, yeniden kaynak). Kararlar: 58, 69, 71 ile 76 ve proje sahibinin aynı gün verdiği ek kararlar (aşağıda). Karar 0020 §9'un flanş, dişli ve tork bölümü geçerlidir ve 1.4.0'a girer; **sayım tablosunun yerini §6 alır**.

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
8. NDT oranı bir kaynağın değil, **aynı gruptaki kaynakların** oranıdır: %10 RT, 100 kaynaktan 10'unun çekilmesi demektir; çekilen kaynağın tamamı çekilir. R ve C satırlarında RT kesin zorunludur ve grubun oranına bağlı değildir (yalnız alın ve oluk kaynağında, 14. karar).
9. Tamirin reddi yeni ceza doğurmaz, C1'in reddi doğurur.
10. Retsiz nedenle açılan RW'de RT zorunlu değildir: yeni kaynak gibi grubun oranına uyar.
11. Tamir satırı fit-up'tan geçmez; kesme ve yeniden kaynak geçer.
12. Yeni satırda WPS boş gelir.
13. Geçen ay kaynatılıp bu ay kesilen kaynak, geçen ayın adedinden düşer.
14. Soket, köşe ve öteki kaynakların tamirinde RT zorunlu değildir, reddeden muayene yinelenir. RT yalnız alın ve oluk kaynağının (BW, GW) R ve C satırlarında zorunludur.
15. %10 **bütün projenin** kaynaklarından sayılır, taşeron ayrımı yoktur. Oran boru sınıfına, basınç sınıfına ve benzerlerine göre değişir; bu oranlar ayarlanabilen bir kural sayfasında durur.
16. Test paketinin NDT'si, paketteki iş bitince tamamdır: zorunlu muayeneler kabul edilmiş ve açık ret kalmamış. Grubun açığı yalnız uyarıdır.
17. NDT sütunlarını raporlardan dolduran hesap öne alınmaz, Faz 2'de kalır.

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
           "thickness_mm", "pressure_class", "position", "sides", "ndt.group_rate", "ndt.group_rule"],
  "kinds": [
    { "id": "repair", "label": { "tr": "Tamir" }, "suffix": "R", "number_from": "base",
      "when": <reddedilmiş>,
      "set": { "rt_category": "repair", "{method}.mandatory": <reddeden yöntem ve RT> } },
    { "id": "cut", "label": { "tr": "Kesme" }, "suffix": "C", "number_from": "first", "replaces": true,
      "when": <reddedilmiş>,
      "suggest_when": { "all": [ { "field": "row_kind", "is": "repair" },
                                 { "field": "row_no", "gte": "settings.max_repairs" } ] },
      "set": { "rt_category": "repair", "{method}.mandatory": <reddeden yöntem ve RT> } },
    { "id": "reweld_rejected", "label": { "tr": "Yeniden kaynak (ret nedeniyle)" }, "suffix": "RW",
      "number_from": "first", "replaces": true, "reason": true,
      "when": <reddedilmiş>,
      "set": { "rt_category": "repair", "{method}.mandatory": <reddeden yöntem ve RT> } },
    { "id": "reweld", "label": { "tr": "Yeniden kaynak (başka neden)" }, "suffix": "RW",
      "number_from": "first", "replaces": true, "reason": true,
      "when": { "not": <reddedilmiş> },
      "set": { "rt_category": "process" } }
  ]
}
```

`<reddedilmiş>`: `vt_result` ya da bir NDT yönteminin sonucu "Ret" (`any` ile yazılır). `<reddeden yöntem ve RT>`: aslında "Ret" olan yöntem; RT'de ayrıca kaynak tipi `settings.rt_mandatory_weld_types` içindeyse (§7).

| Özellik | Anlamı |
| --- | --- |
| `number_field` | Numaranın alanı: metin ve türün anahtarında. Yeni kaydın numarası = dayanağın numarası + `suffix` + sayaç |
| `fields` | Motorun eklediği beş alan (durum alanı gibi). Tanımda ayrıca bildirilmez, **kimse elle yazamaz** (`field_read_only`). `kind` ve `state` seçim gibi, `count` sayı gibi, `source` ve `first` aynı türe tekli bağ gibi okunur; koşulda, süzgeçte, toplamda ve görünümde kullanılır |
| `when` | Zorunlu koşul: sağlanmıyorsa satır açılmaz (`not_derivable`). Flanş ve dişliden tamir açılmaz |
| `kinds[].when` | Bu türün açılabildiği durum. Üç cevaplıdır: **sağlanıyorsa** açılır; **sağlanmıyorsa** tür seçilemez (`kind_not_allowed`); **bilinemiyorsa** seçilebilir ve pencere "ret kaydı görünmüyor" der |
| `kinds[].reason` | `reason_field` doldurulmadan açılmaz |
| `states` | Satırın halinin iki dilde adı (aşağıda) |
| `follow` | Zincirin ilk kaydıyla **hep aynı** kalan alanlar. Türetilen satırda kilitlidir; ilk kayıtta değişince motor hepsinde değiştirir (kimin değiştirebildiği §4'te) |
| `copy` | Bir kez kopyalanan, sonra serbestçe düzeltilen alanlar. Grup adı bütün grubu, `grup.alan` o alanı her öğede kopyalar |
| `kinds[].replaces` | Yeni satır eskisinin **yerine geçer**: zincirde önündeki bütün satırlar "yerine yenisi geldi" olur |
| `kinds[].suffix` | Aynı soneki iki tür taşıyabilir; o zaman `number_from` ve `replaces` değerleri aynı olmalıdır ve **sayaç ortaktır** |
| `kinds[].number_from` | `base`: en yakın dayanak satır (ilk kayıt ya da `replaces` taşıyan satır). `first`: zincirin ilk kaydı |
| `kinds[].set` | Kopyanın üstüne yazılan sabit ya da koşullu değer (hesaplanan alanın `cases` yazımı; koşul **asıl** kayda bakar). Gruplarda `{method}` yazılabilir |
| `kinds[].suggest_when` | Öneri. Seçilebilen türler sırayla sorulur, koşulu sağlanan ilk tür önerilir; hiçbiri değilse seçilebilenlerin ilki |

**Hangi tür ne zaman** (7. karar):

| Durum | Seçilebilen | Önerilen |
| --- | --- | --- |
| Ret var, son satır tamir değil ya da tamir sayısı ayarın altında | Tamir, Kesme, Yeniden kaynak (ret nedeniyle) | Tamir |
| Ret var, ayardaki sayıda tamir yapılmış | Aynı üçü | Kesme |
| Ret yok | Yalnız Yeniden kaynak (başka neden) | O |
| Bilinmiyor (NDT sonucu henüz hesaplanmıyorsa) | Dördü de | Tamir; sayı dolmuşsa Kesme |

**Yeniden kaynak iki seçenektir, numarası tektir (RW).** Pencere "ret nedeniyle" mi "başka neden" mi diye böyle sorar; NDT reddini program henüz bilmediği için bunu kendisi anlayamaz. İki seçenekte de neden yazılır.

- **Ret nedeniyle açılan RW muayenede C gibidir:** zorunlu muayeneleri C'ninkidir (§7), gruba sayılmaz. Yoksa C yerine RW seçmek zorunlu RT'den kaçmanın yolu olurdu; ret kayıtlıyken "başka neden" bu yüzden seçilemez.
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

- **`create` ve `update` istemez.** Kaynak mühendisinin bugün `weld` için `create` yetkisi yoktur ve olması da gerekmez: serbest kayıt açmak ile reddedilen kaynağın satırını açmak ayrı haklardır. `read` ister. `derive` taşımayan türe yazılırsa doğrulayıcı reddeder.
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

Adetleri dört hesaplanan alan taşır (NDT oranınınki ayrıdır, §7). **Dördü de 1.4.0'da yazılır ve her gösterge koşulunu bir kez, orada alır; 1.5.0 yalnız bu alanların formülünü değiştirir.** 1.4.0'da tamir `is_repair` işaretinden okunur ve `joint_unit` ile `whole_weld` aynıdır; 1.5.0'da tür ve hal girer. Sürümü bölmenin "koşullar iki kez yazılır" bedeli böylece kalkar; yalnız "hali `last`" arayan iki yer 1.5.0'da eklenir.

| Alan | 1 olduğu satır | Ne sorar |
| --- | --- | --- |
| `weld_row` | Kaynak sayılan tip (flanş ve dişli değil), her satır türü | "Burada kaynak yapıldı mı" |
| `whole_weld` | `weld_row` ve tamir değil | "Baştan yapılan bir kaynak mı" (kesilmiş olan dahil) |
| `joint_unit` | `whole_weld` ve hali `replaced` değil | "Bağlantının bugünkü kaynağı mı": her zincirde tam bir satır |
| `weld_inch` | `size_inch` ile `joint_unit` çarpımı | İnç-dia |

W04, R1, R2, C1 zincirinde sayılan satır C1'dir. C1'in kaynak tarihi boşken bağlantı kapsamda bir, bitende sıfırdır; kaynatılınca bitende birdir. Kesmeden önce sayılan W04'tür ve tamir beklerken de kaynatılmış sayılır.

| Sayan | Koşul |
| --- | --- |
| `weld_scope_joints`, `weld_scope_inch_dia`, `welded_joints`, `welded_inch_dia`, `progress_joints_percent`, `progress_inch_dia_percent` | `joint_unit` |
| `isometric`, `spool`, `line` içindeki `weld_count`; `spool.fabrication_percent`, `line.progress_percent`; `test_package.weld_total`, `weld_done` | `joint_unit` (yüzdeler `weld_inch` ölçüsünden) |
| `welder.weld_count`, `welder.inch_dia`, `welder_avg_diameter`, `welder_daily_avg_inch_dia`, **`welder_bw_count`** | `joint_unit`. Sonuncusu 0020'de "değişmez" yazıyordu; tamir satırının tipi de BW olduğu için değişir |
| `rt_reject_rate`, `welder.rt_tested`, `first_rt_count`, `first_rt_accepted`, `first_rt_rejected`; `welder_first_production_rt` kuralının sayımı | **`whole_weld`**. `joint_unit` olsaydı reddedilip kesilen kaynak ret oranından silinirdi: en kötü kaynaklar istatistikten düşerdi. Tamirin reddi bugünkü gibi orana girmez |
| `weld_length_mm` | `whole_weld` ile çarpılır (boy üzerinden ret oranının paydası) |
| `repair_rate` | Payda: kaynatılmış `whole_weld`. Pay: içlerinden ardında tamir açılmış olanlar (yeni toplam `repair_count`, `derived_from` bağından). Bugün tamir satırını sayıyor ve onu **tamiri yapan** kaynakçıya yazıyor; doğrusu tamire yol açandır |
| `ndt_<yöntem>_applied`, `_accepted`, `_rejected` (9 yöntem, 27 gösterge) | `weld_row`: tamirin filmi de yapılmış bir muayenedir |
| `welder.last_weld_date` | `weld_row`: tamir kaynağı da sürekliliği korur |
| `ndt_request.weld_count`, `reported_count`; talebe ve rapora yalnız kaynak alan iki kural | `weld_row` |
| `pt_`, `rt_`, `ht_required_percent_sum`, `_required`, `_reported`, `_backlog` | `in_lot`, kural başına ve bütün projede (§7). `weld_row` olsaydı tamir satırı gruba ikinci kez girerdi: 100 kaynak ve 20 tamirde 10 yerine 12 |
| `rt_backlog_by_category` | Yalnız **zorunlu** muayeneler: `weld_row`, hali `last`, zorunlu, sonuç boş (§7) |
| `test_package.ndt_progress` | `weld_row`, hali `last`; gerekene zorunlular ve reddi duranlar girer (§7). Bağlantının son haline bakar: W04 ret, R1 kabul ise tamamdır; yalnız W04'e bakılsaydı paket hiç tamamlanmazdı |
| `rt_`, `ut_`, `paut_defect_distribution` | `weld_defect` satırları, yalnız sonucu "Ret" olan kaynağın son raporundan (§8) |
| `isometric.draft_count`, `matched_count`, `unmatched_count`; `iso_matched_welds`, `iso_unmatched_welds` | Tip koşulu (0020 §9): taslak satırında hesaplanan alan yoktur |
| `welder.reject_rate`; `penalty_*`; `inspector_reject_rate`, `inspection_summary`; `spool.test_package` | Değişmez: ötekilerden hesaplanır ya da kaynak saymaz |

**0020 §9'dan taşınanlar** (tablo oradan buraya geçtiği için burada da yazılıdır; hepsi 1.4.0):

| Yer | Değişen |
| --- | --- |
| NDT firmasının `weld` için görünür listesi | `weld_row` eklenir (0020'deki `joint_unit` yerine; talebin sayısı ona bakar). Eklenmezse `ndt_request.weld_count` NDT firmasından gizlenir (denendi). 1.5.0'da `row_kind` da |
| `ndt_requirement`, `create_ndt_request` kuralları | Tip koşulu: flanşa oran yazılmaz, flanş talebe girmez |
| `rt_category` | `visible_when`: kaynak sayılan tip |

- Test paketine `open_rows` toplamı eklenir ("Bekleyen tamir ve yeniden kaynak"): türetilmiş, hali `last`, kaynak tarihi boş; tamir, kesme ve RW. Tamiri bekleyen kaynak "bitti" sayıldığı için (5. karar) paket ekranında ayrıca görünmelidir. Paketi "Teste serbest" olan kaynaktan satır açılırsa uyarı çıkar (`derive` olayında kural, Faz 2; engellemez).
- Test: kaynak sayan her gösterge ve toplam bu dört alandan birini kullanır; istisnalar gerekçeli listededir. Ayrıca elle yazılmış beş zincir (tamirsiz, tamirli, iki tamir ve kesme, kesme ve tamir, kaynatılmamış kesme) için her göstergenin beklenen sayısı.
- Kesilen kaynak, kaynatıldığı haftanın ve ayın adedinden de düşer; C1 ya da RW1 kendi tarihinde sayılır (13. karar). Basılmış eski bir rapor bugünkü sayıyla bu yüzden tutmayabilir; panoda adedin yanında açıklaması yazar.

### 7. Oran kaynağın değil grubundur

Proje sahibinin düzeltmesi (8. karar): %10 RT, o gruptaki 100 kaynaktan 10'unun çekilmesidir. Paket bugün iki ayrı şeyi **tek alanda** (`requirement_percent`, "Gereken yüzde") tutar: grubun oranı ve "bu kaynak mutlaka muayene edilecek". Kurallar ikincisini söylemek için alana 100 yazar. Yarısı doğru çalışır (firma toplamı oranları toplayıp 100'e böler), yarısı oranı kaynağın kendi borcu sayar.

**Bugün nerede ne okunuyor:**

| Yer | Bugün | %10'luk grupta sonucu | Düzeltme |
| --- | --- | --- | --- |
| Weld log sütunu "Gereken yüzde" | Kaynağın yanında %10 | "Bu kaynağın %10'u çekilecek" diye okunur | "Grup oranı"; yanında ayrı "Zorunlu" sütunu |
| Hazır süzgeç "RT bekleyenler" | Oranı 0'dan büyük, sonucu boş | **Yanlış:** çekilmeyecek 90 kaynak da "bekliyor" görünür | Zorunlu ya da talebe girmiş olup sonucu boş olanlar |
| Test paketi "NDT tamamlanma: Gereken" (`ndt_progress.required_count`; `tp_grid` gösterir) | Oranı 0'dan büyük kaynakları sayar | **Yanlış:** 20 kaynaklı pakette "Gereken 20, Kabul 2"; paket hiç tamamlanmaz | Zorunlu olanlar ve reddi duranlar (aşağıda) |
| `rt_backlog_by_category` (ND-4) | Oranı 100 ve üstü olanlar | Ceza ve üretim doğru, çünkü onlara 100 yazılır; süreç satırı hep boş | Zorunlular kategoriyle; süreç satırı **grup açığından** gelir |
| Bekleyen iş (ND-3): `pt_`, `rt_`, `ht_required_percent_sum`, `_required`, `_backlog`; ana pano ve kalite raporu da bunu gösterir | Oranların firma toplamı / 100, yukarı yuvarlanır | Anlamı doğru, **hesabı yanlış olabilir:** bir grubun fazlası ötekinin açığını kapatır (aşağıdaki örnek) | Kural kural, firma ayrımı olmadan hesaplanır, sonra toplanır |
| Aynı hesap, PT ve HT | Kategoriye bakmaz | Tamir satırı da %10 ekler, grubu şişirir | `in_lot` |
| `welder_first_production_rt`, `penalty_mark_weld` kuralları | Orana 100 yazar | Kaynağın grubunun gerçek oranı silinir | Zorunlu işaretini yazar, orana dokunmaz |
| `welder_first_rt_percent` ayarı (%100) | Üretim kaynağının "yüzdesi" | Anlamsız: çekilen kaynağın tamamı çekilir | Kalkar |
| `ndt_rule.percent` ("Yüzde") | Kural tablosu | Doğru, adı belirsiz | "Grup oranı"; sayfa ve ölçütler aşağıda |
| `iso_weld_draft.ndt_percent` ("NDT yüzdesi") | Çizimden okunan | Çizimdeki de grup oranıdır | "Çizimdeki grup oranı" |
| `ndt_requirement` kuralı | Grubun oranını her kaynağa yazar; toplu uygulanınca elle yazılmış %100'ü ezer | Saklamak doğru | Oranla birlikte hangi kuraldan geldiğini de yazar; zorunluluk ayrı alanda olduğu için ezilecek bir şey kalmaz |
| `create_ndt_request` (bekleyen işten talep, ND-5) | Kişi satır seçer | Süzgeç yanlış olduğu için yanlış satırlardan seçer | Grup açığından açılır, aday listesi aşağıda |
| `ndt_<yöntem>_applied`, `_accepted`, `_rejected`; `<yöntem>_reported`; `ndt_progress.done_count`; `rt_reject_rate`; ceza sayıları; NDT raporu ve talebi | Orana bakmaz | Doğru | Oran yüzünden değişmez (sayım koşulları §6) |

**Alanlar** (`ndt` grubunda, yöntem başına):

| Alan | Etiket | Anlamı |
| --- | --- | --- |
| `group_rate` (eski `requirement_percent`) | Grup oranı | Yardım metni: "Projede aynı NDT kuralına uyan her 100 kaynaktan kaçının bu yöntemle muayene edileceği. Kaynağın kendisinin ne kadarının muayene edileceği değildir." |
| `group_rule` | NDT kuralı | Oranın geldiği kuralın numarası (`K-012`). **Grup budur:** aynı kuraldan oran almış kaynaklar. Yalnız kural yazar. Bağ değil metindir, çünkü alan grubunda bağ yazılamıyor (karar 0019 §2) |
| `mandatory` | Zorunlu | Evet ya da hayır: **bu kaynak** mutlaka muayene edilir. Tamir ve kesmede açılırken, cezada ve ilk üretim kaynağında kural yazar; kalite ve kaynak mühendisi elle de işaretler |
| `must_test` | (hesaplanan) | `mandatory` **ya da** grup oranı 100. "Zorunlu" sayan her koşul buna bakar |

`group_rate` ve `mandatory` alanlarını yalnız kalite mühendisi ve kaynak mühendisi yazar (`editable_by`, `rt_category` gibi). Bugün kısıt yoktur: kaynağını düzenleyebilen taşeron kendi oranını değiştirebiliyor.

**Zorunluluk neden `rt_category` alanından okunmuyor** (denetçinin önerisi): kategori yalnız RT'nindir, UT ya da PT'den reddedilen kaynağın tamirini söyleyemez; ayrıca PT'den reddedilmiş bir soket kaynağının tamiri "Tamir" kategorisindedir ama RT'si zorunlu değildir (14. karar). Kategori işin **nedeni**, `mandatory` **borcudur**. Ayrı düşmesinler diye, RT'nin zorunlu olduğu tiplerde kategori süreç dışına çevrilince işareti kural koyar (Faz 2).

Kimliğin değişmesi bilerekdir: `requirement_percent` okuyan her koşul tek tek ele alınsın, eskisi kalırsa doğrulayıcı bulur. Süzgeç, hesaplanan alana Faz 1'de bakamadığı için iki koşulu açık yazar.

**Zorunluluk nereden gelir:**

| Satır | Zorunlu yöntem | Gruba sayılır mı |
| --- | --- | --- |
| R, C; alın ve oluk kaynağı | **RT**, ve reddeden yöntem (UT, PAUT, PT, MT) | Hayır |
| R, C; öteki tipler | Yalnız reddeden yöntem | Hayır |
| RW, ret nedeniyle | C gibi | Hayır |
| RW, başka neden | Yok; oran işler (10. karar) | Evet, aslının yerine |
| Ceza kaynağı | RT | Hayır (ND-9) |
| Kaynakçının ilk üretim kaynakları | RT | Hayır (ND-4) |
| Oranı %100 olan grup | O yöntem | Evet; hepsi zaten çekilir |
| Mühendisin elle işaretlediği | O yöntem | Evet: grubun içinden seçilmiştir |

- RT'nin zorunlu olduğu tipler tek yerde, bir proje ayarında durur: `rt_mandatory_weld_types = ["bw", "gw"]`. Satır açma, üretim RT'si ve ceza kuralları aynı ayara bakar; bugün ikisi bu listeyi kendi koşulunda taşıyor. Branş çıkışı (LET) ve "Diğer" listede değildir; firma ayardan ekler.
- Reddeden yöntem bilinmiyorsa (Faz 1'de NDT) BW ve GW'de RT işareti konur; öteki tiplerde hiçbiri konmaz ve pencere söyler: "Reddeden muayeneyi yeni satırda Zorunlu işaretleyin."
- VT'den ret alan soket kaynağında zorunlu NDT doğmaz: VT, kaynak muayenesi adımında zaten yinelenir.
- İşaret kapalı değildir; mühendis tek kaynakta değiştirebilir ve bu geçmişte görünür.

**Gruba sayılmak** (`in_lot`, yöntem başına hesaplanan): `whole_weld`, ve satır türü boş ya da "yeniden kaynak (başka neden)"; RT'de ayrıca kategori `process` olmalıdır. **Hem kaynatılan adet hem çekilen adet bu satırlardan** sayılır; ND-9'un ceza için dediği R ve C için de geçerlidir.

- **Kesilmiş satır** yalnız o yöntemde **reddedilmişse** grupta kalır: çekilmiş bir örnektir, kalmasaydı her kesme gruba sahte bir eksik yazardı.
- Öteki kesilenler düşer. Revizyonla kesilen W04'ün yerini RW1 alır; W04'ün RT'si kabul edilmiş olsa da o kaynak artık sahada yoktur ve oranı doldurmuş sayılmaz.
- Bu bilerek seçildi. 100 kaynak, %10, 10'u çekilmiş, çekilenlerin 5'i revizyonla kesilip yeniden yapılmış: burada gereken 10, yapılan 5'tir. Denetçinin önerdiği gibi kesilenler de grupta kalsaydı gereken 11, yapılan 10 olurdu: daha az iş doğurur, ama borudaki 100 kaynağın yalnız 5'i çekilmişken oranı neredeyse dolmuş gösterir. Kesilen kaynağın bütün adetlerden düşmesiyle de (13. karar) bu tutarlıdır.

**Grubun açığı.** Gereken = gruptaki oranların toplamı / 100, yukarı yuvarlanır; açık = gereken eksi çekilen, en az 0. Oran kaynağa kopyalandığı ve kural sonradan değişebildiği için adet x oran değil, oranların toplamı alınır.

| Grup (kural) | Kaynatılan | Oran | Gereken | Çekilen | Açık |
| --- | --- | --- | --- | --- | --- |
| K-001: A sınıfı, alın | 50 | %10 | 5 | 11 | 0 |
| K-002: B sınıfı, alın | 30 | %20 | 6 | 0 | **6** |
| Bugünkü hesap (tek toplam) | 80 | | 11 | 11 | **0: yanlış** |

- **Topluluk bütün projedir** (15. karar). İki taşeron aynı kurala uyan 100'er kaynak yaptıysa 200 kaynaktan 20'si çekilir; hangisinden kaç tane olduğuna bakılmaz. **ND-3 ile çelişir:** istek listesi gerekeni ve farkı "firma bazında" istiyordu. Karar onun yerine geçer: gereken ve açık firmaya bölünmez, firma kırılımında yalnız kaynatılan ve çekilen adet bilgi olarak görünür. Ana pano, kalite raporu ve bekleyen iş sayfasındaki firma kırılımlı `_required` ve `_backlog` parçaları buna göre değişir.
- **Şema eki:** göstergeye `per`: `"per": ["rt.group_rule"]`. Hesap (`formula`) her kural için ayrı yapılır, sonra **toplanır**; kırılım yalnız `per` alanlarıyla yapılabilir. Olmadan "her grubun açığını bul, sonra topla" yazılamıyor. `per` alanları bileşen göstergelerin kırılımlarında bulunmalıdır; doğrulayıcı denetler.
- `rt_`, `pt_`, `ht_required` ve `_backlog` bunu taşır. "NDT bekleyen iş" sayfasına kural satırlı bir tablo eklenir: kural, oran, kaynatılan, gereken, çekilen, açık.
- Oranı elle girilmiş, kuralı boş kaynaklar o tabloda tek bir "Kuralsız" satırında toplanır ve öyle görünür.
- **Aday listesi (Faz 2):** açığı olan grup açılınca kaynatılmış, sonucu ve talebi olmayan, gruba sayılan kaynaklar gelir; firması yazar. **Program seçmez;** hangi kaynağın çekileceği mühendisindir. Kaynak talebe girince satırında "Zorunlu" yazmaz, talep numarası yazar.

**NDT kuralları sayfası.** Proje sahibinin istediği sayfa vardır: `ndt_rules_grid` ("NDT kuralları"), `ndt_rule` kayıtlarının tablosu. Bugünkü eksikleri ve düzeltmeleri:

| Konu | Bugün | 1.4.0 |
| --- | --- | --- |
| Ölçütler | Boru sınıfı ve akışkan zorunlu, kaynak tipi isteğe bağlı | Hepsi isteğe bağlı: boru sınıfı, **basınç sınıfı**, akışkan, kaynak tipi, **çap aralığı**, **et kalınlığı aralığı**, **atölye / saha** |
| Boş ölçüt | Yalnız kaynak tipinin etiketinde "boşsa hepsi" yazıyor, şemada kuralı yok | Boş = hepsi; `docs/03`'e yazılır. Hepsi boşsa projenin genel oranıdır |
| Birden çok kural uyunca | Tanımsız | **En çok ölçütü dolu olan** geçer; eşitse oranı yüksek olan, o da eşitse numarası küçük olan (soru 1) |
| Hiçbiri uymayınca | Oran boş kalır, kimse görmez | "Kuralı olmayan kaynaklar" hazır süzgeci ve bekleyen iş sayfasında adedi. Muayene istenmiyorsa %0 yazan bir kural konur |
| Numara | Yok | Otomatik `rule_no` (`K-001`); anahtar yine ölçütlerdir, aynı ölçütlerle ikinci kural açılamaz |
| Kim değiştirir | Proje yöneticisi ve kalite mühendisi açar, düzenler, siler; ötekiler okur ya da görmez | Aynı; "Roller" ekranından değişir |

- **Basınç sınıfı bugün hiçbir yerde yoktur** (yalnız test paketinde test basıncı var). Çoğu projede boru sınıfının kodu onu zaten içerir; proje sahibi ikisini ayrı saydı. Kaynağa ve kurala isteğe bağlı bir seçim alanı eklenir (`pressure_class`: 150, 300, 600, 900, 1500, 2500); kullanmayan proje boş bırakır, gizler. Kazancı: "basınç sınıfı 600 ise %100" tek kuraldır, yoksa o basınçtaki her boru sınıfı için ayrı kural yazılırdı. Ayrı yazılıp yazılmayacağı soruluyor (soru 2).
- **Dolu ölçütün karşılığı kaynakta boşsa kural uymaz:** çapı yazılmamış kaynağa çap kuralı uygulanmaz. Aralığın iki ucu da dahildir ve biri boş bırakılabilir ("2 inç ve altı").
- **"Ve benzerleri" için:** firma kendi ölçütünü İş 6b ile ekler: kaynağa ve kurala aynı sütun eklenir, "NDT kurallarında ölçüt olsun" işaretlenir. Bu, kuralın `lookup.match` listesine bir öğe ekleyen tanım yamasıdır; İş 6b'nin kapsamına alınması ayrıca kararlaştırılır.
- **Şema eki:** `lookup.match` öğesi bugünkü gibi alan adı ya da aralık olur: `{ "field": "size_inch", "from": "size_from", "to": "size_to" }`; yanına `"then_highest": "percent"`. Kuralın `on` listesi her ölçütün değişmesini de saymalıdır (`update:size_inch` gibi), yoksa çapı düzeltilen kaynak eski oranıyla kalır; doğrulayıcı denetler. Motor "NDT" bilmez: bu, her kural tablosunun eşleşme biçimidir.

**Kaynağın oranı nereden ve ne zaman dolar:**

| Zaman | Oran |
| --- | --- |
| İlk tablo (6-1c) | Kural çalışmaz. Oran sütunu boştur ya da Excel'den (İş 8) ve elle girilir. Kurallar sayfası açılır ve doldurulabilir; üstünde "Bu kurallar henüz kaynaklara uygulanmıyor" yazmalıdır, yoksa kural yazan kişi oranların dolmasını bekler |
| Faz 2, kural motoru gelince | "Var olan kaynaklara uygula" (ND-2) kaç kaynağın değişeceğini, elle girilmiş orandan farklı olanları ayrıca gösterir; tek işlemdir, geri alınır |
| Ondan sonra | Yeni kaynakta ve ölçütlerden biri değişince kural yazar. **Oranın elle yazılacağı bir durum kalmaz:** belli bir kaynak çekilecekse oranı değil "Zorunlu" işareti değiştirilir |
| Kural değişince | Var olan kaynaklar kendiliğinden değişmez. Kaydeden kişiye sorulur: "Bu kuraldan oran almış 340 kaynak var, yeni oran onlara da uygulansın mı?" Uygulanmazsa grup iki oranı birlikte taşır; gereken adet oranların toplamı olduğu için yine doğru çıkar |
| Kural silinince | Kaynaklar oranını ve kural numarasını korur; aynı soru sorulur |

**Test paketinin hazır sayılması** (16. karar). Paket, grubun kendisi değildir: %10'luk grubun çekilen 10 kaynağı başka paketlerde olabilir. Bu yüzden paket "oranı doldurdu mu" diye sorulamaz.

- **Gereken:** zincirinin son satırı olan ve muayenesi zorunlu ya da sonucu "Ret" duran kaynaklar. **Yapılan:** zorunlulardan kabul edilenler. İkisi eşitse NDT tamamdır. Örnekleme için çekilip reddedilen kaynak böylece paketi açık tutar; R1'i açılınca R1'in zorunlu muayenesi onun yerine geçer.
- Örnekleme için talebe girmiş ama sonucu gelmemiş kaynak paketi açık **tutmaz**; "Sonucu beklenen talep" adedi olarak yanında yazar. "RT bekleyenler" süzgeci ise onu listeler: o bir iş listesidir, bitme ölçütü değil. Denetçi talebi de gereken saymayı önermişti; proje sahibinin cevabı zorunlu muayeneler ve açık rettir.
- Paketteki kaynakların kurallarından açığı olan varsa uyarı olarak yazılır, engellemez. Paketin durumunu bu sayı değiştirmez: "Teste serbest" bugün yalnız açık A punch'a bakar.

**Yeni göstergeler:** `rt_mandatory_pending` ve öteki yöntemler için aynısı (zorunlu, kaynatılmış, sonucu boş). ND-4'ün dört kategorisi böylece ayrılır: üretim, ceza ve tamir tek tek kaynaktır; süreç bir **adettir** ve listede kaynak adı taşımaz.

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

**Hatanın sahibi raporunkidir.** Firma elle seçilseydi yanlış seçimde hata başka NDT firmasına açılır, yazanına kapanırdı; kaynağı olduğu için raporu gören bir taşeron da başkasının raporuna hata ekleyebilirdi. Şemaya küçük bir özellik girer: `"party_from": "report"` (kaydın sahibi, zorunlu tekli bir bağın gösterdiği kaydın sahibidir). Anlamı üç cümledir:

1. `ndt_company` alanını motor doldurur; istekte gelirse `field_read_only`.
2. Hatayı açmak, değiştirmek ve silmek, o anda **raporu değiştirebilmeyi** ister (`checkUpdate`, raporun üstünde): bağdan okunan rapor yetmez. Hatayı başka rapora taşımak iki raporda da ister.
3. Raporun firması değişince hatalarının sahibi aynı işlemde değişir.

Faz 2 kuralına bırakılmaz: 5-4a ve 5-4b yazıcısı uygular.

- Rapor bağında `result`, `film_no` ve serbest metin `defect` kalır (PT, MT ve öteki yöntemlerin açıklaması). `defect_type`, `defect_length_mm`, `defect_location` kalkar.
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

- `ndt_methods` listesine `ut` ve `mt` eklenir; yöntemle yinelenen her şey (alan grubu, 6 gösterge, test paketinin ilerlemesi) onlarla genişler.
- `weld_log_grid` içinde kısaltılmış grup (`{ "group": "ndt", "summary": [...] }`) yerine bütün alanlar yazılır: grup oranı, zorunlu, talep, rapor, tarih, sonuç; RT, UT ve PAUT'ta toplam tamir boyu ve hata sayısı. Film numarası ve açıklama ayrıntıdadır.
- **VT başlığı.** Taslak resimde VT'nin üç sütunu "Gözle muayene (VT)" altındadır. `slot_labels` yalnız sıralı bağın yerleri içindir; düz alanlar için görünüm sütununa küçük bir biçim eklenir: `{ "heading": { "tr": "Gözle muayene (VT)" }, "columns": [{ "field": "vt_date", "short": { "tr": "Tarih" } }, …] }`. **Kısa ad** (`short`, isteğe bağlı) yalnız üst başlığın altında yazılır: "Gözle muayene (VT)" altında "Rapor no". Sütun tek başına anıldığında (sütun listesi, süzgeç, ekran okuyucu, Excel başlığı) alanın tam adı kullanılır; kısa ad oraya sızarsa hangi rapor olduğu bilinmez. Düz metin sütun da yazılabilir; aynı başlık altında iki kısa ad aynı olamaz. Dondurma, süzgeç ve yetki sütunların kendisine bakar. VT'yi NDT yöntemi yapmak seçilmedi: raporu NDT firmasından gelmez, kaynak muayenesinin adımında girilir.
- (1.5.0) Weld log'a "Satır türü" ve "Satırın hali" sütunları ve süzgeçleri eklenir. Hazır süzgeç: "Kaynak adedi" (kaynak sayılan tip, tamir değil, kesilmemiş); Faz 1'de de doğru sayar, çünkü hesaplanan alana değil saklananlara bakar.
- "RT bekleyenler" süzgeci §7'deki ölçüte geçer; adı kalır.
- Yaklaşık 60 NDT sütunu çıkar. Dokuz yöntemin hepsi her projede kullanılmaz: kişi kendi ekranında gizler, firma İş 6b ile kaldırır.

### 10. Öteki kurallarla ilişkisi

| Konu | Karar |
| --- | --- |
| **RT kategorisi** | R, C ve ret nedeniyle açılan RW `repair` ("Tamir") kategorisiyle açılır; ND-4'ün "tamir" beklemesi bunlardır. Başka nedenle açılan RW `process` ile. Üretim RT'si kuralı (`welder_first_production_rt`) yalnız satır türü boş ya da bu ikinci RW olan kaynakta çalışır |
| **NDT** | Grup oranı kopyalanır; R, C ve ret nedeniyle açılan RW'de RT ve reddeden yöntem zorunlu işaretlenir, gruba sayılmazlar (§7) |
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
| Grup oranı ve "Zorunlu" işareti | Elle ya da Excel'le girilir; BW ve GW'de R ve C açılırken RT işareti konur | Oranı kural yazar (§7) |

### Hangisi hangi parçada gerçekten görünür

| Ne | Parça | Toplama hesabını bekler mi |
| --- | --- | --- |
| VT tarihi, rapor no, sonuç | 6-1c'de görünür, 6-3'te yazılır | Hayır, düz alanlardır |
| Grup oranı, "Zorunlu" işareti | 6-1c, 6-3 | Hayır |
| Yeni satır (R1, C1, RW1), numara, hal | 6c | Hayır |
| Hataların girilmesi | İş 7'de raporun formunda. 6-3'ten sonra hataların kendi listesinden de yazılabilir; paket bu listeyi (`weld_defect_grid`) taşır | Hayır, ama raporun kendisi gerekir |
| Hataların dökümü (satır altında açılan) | 6c; hatalar girilince dolar | Hayır, hata kayıtlarının listesidir |
| NDT talep no, rapor no, tarih, **sonuç**, **toplam tamir boyu** | Sütunları 6-1c'de durur, **boştur** | **Evet** |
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
| `schema/definition.schema.json` | **1.4.0 için:** görünüm sütununda `{ heading, columns }` ve içindeki sütunda `{ field, short }`; göstergede `per`; kuralda `lookup.match` aralığı ve `then_highest`; kayıt türünde `party_from`. **1.5.0 için:** `record_types.<tür>.derive`; rol eylemi `derive`; kural olayı `derive` |
| İki doğrulayıcı ve bozma testleri, 1.4.0 | Başlık içindeki sütun bir kez geçer, aynı başlıkta kısa adlar ayrı; `per` alanları bileşenlerin kırılımında ve kırılım yalnız `per` içinden; eşleşen alanların tipi ve listesi aynı, aralık uçları sayı, `then_highest` sayı alanı, her ölçüt kuralın `on` listesinde; `party_from` zorunlu tekli bağdır, hedef türün `party_field` alanı vardır ve hedefin kendisi `party_from` taşımaz |
| İki doğrulayıcı ve bozma testleri, 1.5.0 | Numara alanı metin ve anahtarda; beş alanın adı bildirilmemiş ve ayrılmış değil; `follow`, `copy`, `set` yolları var, yazılabilir ve birbirini dışlar; **anahtarın öteki alanları `follow` içinde**; zorunlu her alan kopyalanır ya da doldurulur; sonek rakamla bitmez, aynı soneki taşıyan türlerin `number_from` ve `replaces` değerleri aynı; koşullar tür denetiminden geçer ve **`derive` taşıyan role açıktır**; `states` iki değeri de adlandırır; `reason_field` uzun metin; `derive` eylemi yalnız `derive` taşıyan türde |
| `libs/definition` | Türetme alanları modele eklenir (`model.ts`), gizlilik bağımlılığı: `state` ve `kind` zinciri açık eder, `number_field` gibi değerlendirilir |
| `libs/engine/src/access` | `RECORD_ACTIONS`, `checkDerive`, satıra bağlı yazılabilir alanlar |
| `libs/engine/src/records` | `party_from`: yazıcıda sahip, rapor üstünde `checkUpdate`, sahip değişince hizalama. Modelde `derive`; saf `planDerive` (numara, değerler, hal, öneri); yazıcıda zincir kilidi, `follow`, `chain_shared`, `$chain`; okuyucuda sıralama; geri almada `derive` koşulu ve zincirin yeniden hizalanması |
| `libs/engine/src/roles` ve web | Eylemin kutusu ve etiketi. Ad tanımdan okunur (`derive.label`), ekranda sabit yazılmaz |
| Göç | Sıralama dizini: `$chain` ifadeleri üstünde, `record_key_order_live` yerine (5-8) |

`docs/02` (ND-1 ölçütleri, ND-3 firma kırılımı), `docs/03` (türetme, eylem, olay, sütun başlığı, kural tablosunun eşleşmesi), `docs/04` (`$chain`), 0014 §7 ve §12, 0019 §4 ve §6, 0020 §9 (sayım tablosu buraya taşındı), `docs/05`, `docs/06`, `docs/sozluk.md` ve `CLAUDE.md` kodlayan parçalarla güncellenir.

## Parçalar ve sıra

| Parça | İçerik | Beklediği |
| --- | --- | --- |
| **4-1c-a Şema, birinci bölüm** | Sütun başlığı ve kısa ad, `per`, `party_from`, kural tablosunun eşleşmesi (aralık, boş ölçüt, öncelik); iki doğrulayıcı, bozma testleri, `docs/03` | 5-0b |
| **4-1c-b Paket 1.4.0** | Bir dalda üç işleme: (1) flanş, dişli, tork, yeni tipler (0020 §9); (2) UT, MT, VT ve NDT sütunları, `weld_defect`; (3) **grup oranı, zorunluluk ve NDT kuralları sayfası (§7)**, dört sayım alanı ve gösterge koşulları (§6). `is_repair` ve `repair_of` durur | 4-1c-a |
| **4-1c-c Türetme şeması ve hak** | `derive` özelliği, eylemi ve olayı, iki doğrulayıcı, `checkDerive`, "Roller" ekranındaki kutu. Yetki işidir: sıkı denetim | 4-1c-a |
| **4-1c-d Paket 1.5.0** | Türetme tanımı, rol hakları, sayım alanlarının yeni formülleri, `open_rows`, `repair_rows` planı ve iki muayene listesi, ceza ve üretim koşulları; `is_repair` ve `repair_of` kalkar | 4-1c-b, 4-1c-c |
| **5-8 Türetme** | `planDerive`, iki rota, zincir, sıralama ve dizini (göç), geri alma; ölçüm | 5-4b, 5-5, 4-1c-c |
| **6c Ekran** | §12 | 5-8, 4-1c-d, 6-3 |
| **İş 8** | §11 | 5-8, 4-1c-d |
| **Faz 2** | Toplama ve hesap, kurallar (NDT kurallarının uygulanması dahil), planlar, göstergeler | |

- **İlk tablo (6-1c) 1.4.0'ı bekler, 1.5.0'ı beklemez.** Kurulu proje yükseltilemediği için sütunlar ilk tablodan önce gelmelidir; satır açma ise 5-8'den önce zaten çalışmaz. Bedeli: 1.5.0 gelince proje sahibi bir deneme projesi daha açar.
- **`party_from` yazma yoluyla birlikte gelir:** 4-1c-a, 5-4a'dan önce girerse kuralı 5-4a ve 5-4b yazar. Yetişmezse sonraki yazma parçası yazar ve o güne kadar `party_from` taşıyan tür yazmaya kapalıdır (`not_supported`).
- 5-3b'yi yazan bu kararı beklemez: zinciri olmayan veride sıralama aynıdır. Sıralama ifadesini tek yerde kurması yeter.
- 4-1c-c ile 5'in parçaları aynı anda yürüyebilir; ortak dosyaları `access/types.ts` ve `write.ts`.

## Testler

- **`planDerive`, uydurma türle:** her tür zincirin numarası, hali ve sırası; kopyalanan, kilitli, doldurulan ve boş alanlar; pasif seçenek ve gizli alanın kopyalanması; öneri; elle yazılmış aynı numara; rastgele zincirde değişmezler (tek `last`, tek sayılan satır, ayrı numaralar).
- **Hak:** sahibi, ikinci firma, açan geçer; `via`, `shared`, atanan ve başka firma geçmez; `create` yetkisi olmayan ama `derive` olan geçer, tersi geçmez; taşerona verilince yalnız kendi kaynağı; cevapta gizli alan ve görünmeyen ardıl yok.
- **Başka firmanın satırı:** W04 A'nın, C1 B'nin: A'nın `follow` alanı, numara ve iptal yazması tekli, toplu, içe aktarma ve geri almada `chain_shared` alır, B'nin kaydı, sürümü ve geçmişi değişmez; ana yüklenici değiştirir.
- **Yarış:** aynı kayıttan iki kişi; satır açılırken aslının silinmesi, izometrisinin değişmesi, numarasının değişmesi; geri alma ile ikinci tamir.
- **Geri alma:** satır açma geri alınınca aslının hali döner; ardılı varken `linked`; `create` yetkisi olmayan kaynak mühendisi kendi açtığını geri alır; izometri değişikliği araya R2 girdikten sonra geri alınınca zincir tek izometridedir; çöpten dönen satır güncel numarayla gelir; başkasının paket değişikliği geri almayı engellemez.
- **İptal:** ilk satırda yazılınca bütün zincir sayımdan düşer; türetilen satırda yazılamaz; rastgele zincirde iptalle birlikte de sayılan satır bir ya da sıfırdır.
- **Oran:** %10'luk grupta çekilmeyen kaynak hiçbir "bekleyen" listesinde ve paketin gerekeninde yoktur; bir grubun fazlası ötekinin açığını kapatmaz; R, C, ceza ve üretim kaynağı grubun iki tarafında da sayılmaz; elle işaretlenen kaynak sayılır; iki taşeronun kaynağı tek grupta toplanır; reddedilip kesilen kaynak çekilmiş sayılmayı sürdürür. `requirement_percent` pakette hiçbir yerde geçmez.
- **NDT kuralları:** boş ölçüt hepsine uyar, dolu ölçüt kaynağın boş değerine uymaz; aralık uçları dahil; öncelik sırası ve eşitlik; ölçüt değişince oran ve kural numarası değişir; kuralı olmayan kaynak süzgeçte çıkar; tanıma eklenen yeni ölçüt kod değişmeden çalışır (Faz 2, uydurma türle). 1.4.0'da yalnız tanım sınanır. Taşeron oran ve "Zorunlu" yazamaz.
- **Zorunlu tipler:** BW ve GW'nin R ve C'si RT işareti alır, FW, SW ve LET'inki almaz; ayara tip eklenince alır.
- **Test paketi:** zorunlusu kabul edilmiş paket, grubun açığı varken de tamamdır; örnekleme için çekilip reddedilen kaynak onu açar; tamiri kabul edilince kapanır.
- **Tür seçimi:** ret var, yok ve bilinmiyor; her tür için sunucunun cevabı; RW nedensiz açılmaz; ret nedeniyle açılan RW C'nin zorunlularını taşır, öteki taşımaz; ikisinin sayacı ortaktır (RW1, RW2); C2'ye kesme önerilmez.
- **Hatanın sahibi:** firma istekte yazılamaz; raporu yalnız bağdan gören taşeron hata ekleyemez; raporun firması değişince hatalar yeni firmaya açılır, eskisine kapanır; on bir rolün eylem tablosu.
- **Sayım:** §6. 1.4.0 ve 1.5.0 formülleri zincirsiz veride aynı sonucu verir. **Hata:** iki rapor, iki yöntem, "Kabul" sonuçlu kaynağın hatası toplama ve dağılıma girmez, karışık raporda rakibin hatası (kanarya).

**Bozma testleri:** (1) tamir `joint_unit` içinde sayılır; (2) `replaced` yalnız doğrudan aslına yazılır; (3) ret oranı `joint_unit` kullanır; (4) atanan firma satır açar; (5) `derive` için `create` aranır; (6) sayaç silinen satırı sayar; (7) C1'in tamiri `W04R3` olur; (8) metin sırası kullanılır ya da azalan sırada tamir aslının üstüne çıkar; (9) `follow` alanı türetilen satırda yazılır ya da ilk kayıtta değişince kalır; (10) ikinci ardıl açılır; (11) kopyalanan gizli alan cevapta görünür; (12) `create` olayı çalışır ve oranı ezer; (13) hata toplamı bütün raporları toplar; (14) test paketinin ilerlemesi asıl satıra bakar; (15) NDT firması başka firmanın hatasını görür; (16) "bekleyen" süzgeci orana bakar; (17) grup açığı firma toplamından hesaplanır; (18) tamir satırı gruba sayılır; BW'nin tamiri RT işareti almaz, soketinki alır; (19) retsiz kaynaktan C açılır; (20) tamirin reddi ceza doğurur; (21) kural, zorunluluğu orana 100 yazarak söyler; (22) başka firmanın satırına `follow` yazılır; (23) geri alma türetilen satıra eski değeri yazar; (24) `cancel_flag` `follow` dışında kalır; (25) hata toplamı sonuca bakmaz; (26) hatanın firması istekten alınır ya da raporu görmek yeter; (27) `weld_submit_grid` tamiri göstermez; (28) `weld_row` NDT firmasının listesinden çıkar; (29) öneri `row_kind` sormaz; (30) koşul alanı gizli role `derive` verilir; (31) reddi duran örnekleme kaynağı paketi açık tutmaz ya da grubun açığı tutar; (32) grup firmaya bölünür; (33) boş ölçüt hiçbir kaynağa uymaz; (34) iki kuraldan ilk yazılan geçer.

## Verilen cevaplar

Sorulan on bir sorunun hepsi 23 Aralık 2026'da kapandı:

| Soru | Cevap | Karar |
| --- | --- | --- |
| İki tamirden sonra kesilenin numarası | `W04C1` | 6 |
| Ret olmadan satır açılır mı | Açılır, nedeniyle; kesilen kaynak RW1 olur | 7 |
| R ve C'nin NDT'si | RT kesin zorunlu; oran kaynağın değil grubundur. Retsiz RW oranına uyar | 8, 10 |
| Tamirin reddi ceza doğurur mu | Hayır; C1'inki doğurur | 9 |
| Tamir fit-up'tan geçer mi | Hayır; C ve RW geçer | 11 |
| WPS dolu mu gelir | Boş gelir | 12 |
| Kesilen kaynak geçmiş ayın adedinden düşer mi | Düşer | 13 |
| Soket ya da köşe kaynağının tamirinde RT | Zorunlu değil, reddeden muayene yinelenir | 14 |
| %10 hangi topluluktan | Bütün projeden; oranlar kural sayfasından | 15 |
| Test paketinin NDT'si ne zaman tamam | Paketteki iş bitince | 16 |
| NDT sütunlarının hesabı öne alınsın mı | Hayır | 17 |

Ona sorulmadan yazılan üç yorum: ret varken RW seçilebilir ve C gibi muayene edilir (§1); RW1'in reddi C1 gibi ceza doğurur; başka nedenle açılan RW ceza adayıdır (§10).

### Kural sayfasından doğan iki soru

Hiçbiri bir parçayı durdurmaz: cevap gelene kadar yazılan hal geçerlidir ve sonradan yalnız şema özelliğinin değeri ya da paket değişir. 1.4.0 ana koda girmeden cevaplanması iyi olur.

1. **Bir kaynağa iki NDT kuralı birden uyuyorsa hangisi geçsin?** Örnek: "A sınıfı, su: %5" ve "sahadaki bütün kaynaklar: %100". Kaynak A sınıfı, su ve sahada.
   - A) Daha ayrıntılı olan geçer; burada %5. Eşitse yüksek oran. **(Önerimiz ve yazılan hal:** genel kural yazıp istisnasını ayrıntılı kuralla söylersiniz**)**
   - B) Her zaman yüksek oran geçer; burada %100. Düşük istisna yazılamaz.
   - C) Kurallara siz sıra verirsiniz, ilk uyan geçer.
2. **Basınç sınıfı (150, 300, 600) ayrı bir bilgi mi, yoksa boru sınıfının kodundan zaten belli mi?**
   - A) Ayrı bir sütun olsun, isteyen kullansın. **(Önerimiz ve yazılan hal)**
   - B) Boru sınıfı yeter, sütun eklenmesin.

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
- 1.3.0 ve öncesiyle kurulu projede oran eski anlamıyla kalır. 1.4.0 ve öncesinde satır açılamaz, tamir `is_repair` işaretiyle elle gösterilir.
- Grubun bütün proje olması, bir taşeronun hiç çekilmemesine izin verir; bekleyen iş sayfasındaki firma kırılımı bunu gösterir, engellemez.
- Faz 2'ye kadar kural sayfası yazılır ama uygulanmaz; oran sütunu Excel'den ya da elle gelir ve kurala uyup uymadığı denetlenmez.
- Taşeronun yüklediği weld log'daki oran sütunu alınmaz (yazma hakkı mühendislerindir); analiz ekranı söyler.
- Faz 1'de ret bilinmediği için kişi retsiz kaynaktan C açabilir; Faz 2'de aynı istek reddedilir, açılmış satırlar kalır.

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
| Sıralama, sürüm | Dizin göçle baştan; 1.4.0 ve 1.5.0 ayrıldı | §5, "Parçalar ve sıra" |
