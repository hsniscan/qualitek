# 0022: Muayene ayrıntısı, hatalar ve kayıttan türetilen satırlar

Durum: **taslak, tarafsız denetimde; proje sahibinin aynı gün verdiği cevaplar işlendi** (23 Aralık 2026). Parça 4-1c, `piping` 1.4.0. Kararlar: 58, 69, 71 ile 76 ve proje sahibinin aynı gün verdiği ek kararlar (aşağıda). Karar 0020 §9'un flanş, dişli ve tork bölümü geçerlidir ve bu sürüme girer; **sayım tablosunun yerini §6 alır**.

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
8. NDT oranı bir kaynağın değil, **aynı gruptaki kaynakların** oranıdır: %10 RT, 100 kaynaktan 10'unun çekilmesi demektir; çekilen kaynağın tamamı çekilir. R ve C satırlarında RT kesin zorunludur ve grubun oranına bağlı değildir.
9. Tamirin reddi yeni ceza doğurmaz, C1'in reddi doğurur.
10. Retsiz nedenle açılan RW'de RT zorunlu değildir: yeni kaynak gibi grubun oranına uyar.
11. Tamir satırı fit-up'tan geçmez; kesme ve yeniden kaynak geçer.
12. Yeni satırda WPS boş gelir.
13. Geçen ay kaynatılıp bu ay kesilen kaynak, geçen ayın adedinden düşer.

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
  "follow":      ["iso", "spool", "line", "area", "test_package"],
  "follow_base": ["cancel_flag", "cancel_reason"],
  "copy": ["scope", "company", "weld_type", "location", "piping_class", "fluid_code", "size_inch",
           "thickness_mm", "position", "sides", "ndt.group_rate"],
  "kinds": [
    { "id": "repair", "label": { "tr": "Tamir" }, "suffix": "R", "number_from": "base",
      "when": <reddedilmiş>,
      "set": { "rt_category": "repair", "{method}.mandatory": <reddeden yöntem ve RT> } },
    { "id": "cut", "label": { "tr": "Kesme" }, "suffix": "C", "number_from": "first", "replaces": true,
      "when": <reddedilmiş>,
      "suggest_when": { "field": "row_no", "gte": "settings.max_repairs" },
      "set": { "rt_category": "repair", "{method}.mandatory": <reddeden yöntem ve RT> } },
    { "id": "reweld", "label": { "tr": "Yeniden kaynak" }, "suffix": "RW", "number_from": "first",
      "replaces": true, "reason": true,
      "set": { "rt_category": <reddedilmişse "repair", değilse "process">,
               "{method}.mandatory": <asıl reddedilmişse: reddeden yöntem ve RT> } }
  ]
}
```

`<reddedilmiş>`: `vt_result` ya da bir NDT yönteminin sonucu "Ret" (`any` ile yazılır).

| Özellik | Anlamı |
| --- | --- |
| `number_field` | Numaranın alanı: metin ve türün anahtarında. Yeni kaydın numarası = dayanağın numarası + `suffix` + sayaç |
| `fields` | Motorun eklediği beş alan (durum alanı gibi). Tanımda ayrıca bildirilmez, **kimse elle yazamaz** (`field_read_only`). `kind` ve `state` seçim gibi, `count` sayı gibi, `source` ve `first` aynı türe tekli bağ gibi okunur; koşulda, süzgeçte, toplamda ve görünümde kullanılır |
| `when` | Zorunlu koşul: sağlanmıyorsa satır açılmaz (`not_derivable`). Flanş ve dişliden tamir açılmaz |
| `kinds[].when` | Bu türün açılabildiği durum. Üç cevaplıdır: **sağlanıyorsa** açılır; **sağlanmıyorsa** tür seçilemez (`kind_not_allowed`); **bilinemiyorsa** seçilebilir ve pencere "ret kaydı görünmüyor" der |
| `kinds[].reason` | `reason_field` doldurulmadan açılmaz |
| `follow` | Zincirin ilk kaydıyla **hep aynı** kalan alanlar. Türetilen satırda kilitlidir; ilk kayıtta değişince motor hepsinde değiştirir |
| `follow_base` | Aynısı, ama dayanak satırdan (aşağıda) kendi tamirlerine |
| `copy` | Bir kez kopyalanan, sonra serbestçe düzeltilen alanlar. Grup adı bütün grubu, `grup.alan` o alanı her öğede kopyalar |
| `kinds[].replaces` | Yeni satır eskisinin **yerine geçer**: zincirde önündeki bütün satırlar "yerine yenisi geldi" olur |
| `kinds[].number_from` | `base`: en yakın dayanak satır (ilk kayıt ya da `replaces` taşıyan satır). `first`: zincirin ilk kaydı |
| `kinds[].set` | Kopyanın üstüne yazılan sabit ya da koşullu değer (hesaplanan alanın `cases` yazımı; koşul **asıl** kayda bakar). Gruplarda `{method}` yazılabilir |
| `kinds[].suggest_when` | Öneri. Seçilebilen türler sırayla sorulur, koşulu sağlanan ilk tür önerilir; hiçbiri değilse seçilebilenlerin ilki |

**Hangi tür ne zaman** (7. karar):

| Durum | Seçilebilen | Önerilen |
| --- | --- | --- |
| Ret var, tamir sayısı ayarın altında | Tamir, Kesme, Yeniden kaynak (nedeniyle) | Tamir |
| Ret var, ayardaki sayıda tamir yapılmış | Aynı üçü | Kesme |
| Ret yok | Yalnız Yeniden kaynak; neden zorunlu | Yeniden kaynak |
| Bilinmiyor (NDT sonucu henüz hesaplanmıyorsa) | Üçü de | Tamir; sayı dolmuşsa Kesme |

Ret varken RW önerilmez ama kapalı da değildir: proje sahibi "bazı durumlarda reweld, yani RW da olabilir" dedi. Neden her durumda yazılır. **Reddedilmiş kaynaktan açılan RW, muayenede C gibidir:** RT ve reddeden yöntem zorunludur, gruba sayılmaz. Yoksa C yerine RW seçmek zorunlu RT'den kaçmanın yolu olurdu.

**`copy`, `follow`, `follow_base` ve `set` içinde olmayan her alan boş gelir.** Tablodaki ayrım, hazır pakette:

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
| `continued` | "Devamı var" | Ardından tamir açılmış |
| `replaced` | "Kesildi" (adı tanımdan) | Ardından, araya kaç tamir girmiş olursa olsun, yerine geçen bir satır açılmış |

Asıl kayda başka hiçbir şey **yazılmaz**: hali ve `replaced` zincirden hesaplanır, `derived` içinde durur, silinip yeniden üretilebilir (kural 10). Bu yüzden satır açmak aslının sürümünü artırmaz ve geri almak aslını kendiliğinden eski haline döndürür. Yalnız doğrudan ardıla bakan bir toplam yetmezdi: W04, R1, R2, C1 zincirinde C1'in aslı R2'dir, ama kesilen kaynak W04'tür.

### 2. Numara

| Zincir | |
| --- | --- |
| İki tamir, kesme, kesilenin tamiri, ikinci kesme | `W04`, `W04R1`, `W04R2`, `W04C1`, `W04C1R1`, `W04C2` |
| Kesmeden sonra yeniden kaynak ve tamiri | `W04C1`, `W04RW1`, `W04RW1R1` |

- **Tamir**, o anda duran kaynağın tamiridir ve sayacı orada birden başlar. C1'den sonraki tamir bu yüzden `W04C1R1`'dir.
- **Kesme ve yeniden kaynak** bağlantının kaçıncı kez kesildiğini söyler; ilk kaynağa göre sayılır, aradaki tamirleri taşımaz (6. karar).
- Sayaç = aynı dayanak ve türdeki canlı satırların en büyüğü + 1. Geri alınan ya da silinen son satırın numarası yeniden kullanılır: yanlış basılıp geri alınan R1'den sonra gerçek ilk tamir yine R1 olmalıdır. Otomatik numaralardaki "boşluk doldurulmaz" kuralı (karar 0019 §2) burada geçmez, çünkü numara "kaçıncı tamir" demektir.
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
- Kişi yalnız türü ve (gerekiyorsa) nedeni yazar. Kopyalanan değerler motorundur (`by_engine`): alan alan yetki sorulmaz ve **kişinin görmediği alan kopyalanır ama cevapta yer almaz**. Sorulsaydı bir alanı gizli olan taşeronun açtığı satır eksik kalırdı ve bunu kimse bilmezdi.

### 4. İşlem

`POST /records/:type/:id/derive` (`record`, `derive`): `{ "requestId", "id", "version", "kind", "reason"? }`. Cevap açmanınkidir (kayıt, uyarılar, atama önerisi). `GET /records/:type/:id/derive`: türler, her birinin alacağı numara, önerilen, neden gerekip gerekmediği, zincir.

- **Yazma sırası karar 0019 §4'tür;** ayrı yazıcı yoktur. Kilitlenecek kümeye zincirin bütün canlı kayıtları girer (`for no key update`; numara değişiyorsa `for update`), yeni satırın bağları `for key share`.
- **İki kişi aynı anda:** ikincisi kilidi bekler, küme yeniden okununca aslının ardılı vardır: 409 `already_derived`, kişiye görünüyorsa o satırın numarasıyla. Aynı kişinin çift basışı aynı `requestId` ile aynı cevabı alır. `version` istenir: pencere açıkken sonucu değişen kaynakta 409 `version_conflict`.
- **Olay:** kurallar `create` değil **`derive`** olayı alır (`on` listesine eklenir). `create` olsaydı üretim RT'si ve oran kuralları tamir satırına da çalışırdı.
- Geçmiş: yeni kayıtta `@created` ve dolu alan başına satır; aslında satır yoktur, zincir bağdan okunur. İşlemin türü `edit`'tir; işlem listesi onu "W04'ten W04R1 açıldı" diye gösterir (bağ alanı `derive` alanı olduğu için ekran bilir). Göç gerekmez.
- **`follow`:** ilk kaydın o alanı ya da numarası değişince zincirdeki kayıtlar aynı işlemde yazılır (`by_engine`, sürümleri artar, `record_count` içinde sayılmazlar). Kişi onları göremese de yazılır (anahtar zincirindeki kural). Türetilen satırda bu alanlara yazma `field_read_only` alır; satırın `can.writable` listesinde yer almazlar.
- **Silme:** ardılı olan kayıt silinemez (`record_linked`, bugünkü kural). Zincir sondan başlayarak ya da tek istekte silinir.
- **Geri alma** (karar 0019 §6'ya ek): `@created` için aranan "bugün `create` yetkisi" koşuluna "ya da kayıt türetilmişse `derive`" eklenir; yoksa kaynak mühendisi yanlış bastığını geri alamazdı. Ardılı açılmışsa `linked`.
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
- **Ölçülmedi.** İki `coalesce` ifadesi anahtar sırasındaki dizini kullanılmaz yapar (bugün 2 ile 50 ms); alanla sıralamanın süresine (100 ile 500 ms, sınır 750) yaklaşması beklenir. Parça ölçer; tutmazsa ifade dizini eklenir.

### 6. Sayım ve ilerleme

Adetleri dört hesaplanan alan taşır (NDT oranınınki ayrıdır, §7):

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
| Grup oranından gereken ve raporlanan (`<yöntem>_required_percent_sum`, `_reported`) | `in_lot` (§7) |
| `rt_backlog_by_category` | Yalnız **zorunlu** muayeneler: `weld_row`, hali `last`, zorunlu, sonuç boş (§7) |
| `test_package.ndt_progress` | `weld_row`, hali `last`, zorunlu (§7). Bağlantının son haline bakar: W04 ret, R1 kabul ise tamamdır; yalnız W04'e bakılsaydı paket hiç tamamlanmazdı |
| `welder.reject_rate`; `penalty_*`; `inspector_reject_rate`, `inspection_summary`; `spool.test_package`; `isometric` çizim taslağı sayıları | Değişmez: ötekilerden hesaplanır ya da kaynak saymaz |

- Test paketine `open_repairs` toplamı eklenir: türü tamir, hali `last`, kaynak tarihi boş. Tamiri bekleyen kaynak "bitti" sayıldığı için (5. karar) paket ekranında ayrıca görünmelidir.
- Test: kaynak sayan her gösterge ve toplam bu dört alandan birini kullanır; istisnalar gerekçeli listededir. Ayrıca elle yazılmış beş zincir (tamirsiz, tamirli, iki tamir ve kesme, kesme ve tamir, kaynatılmamış kesme) için her göstergenin beklenen sayısı.
- Kesilen kaynak, kaynatıldığı haftanın ve ayın adedinden de düşer; C1 ya da RW1 kendi tarihinde sayılır (13. karar). Basılmış eski bir rapor bugünkü sayıyla bu yüzden tutmayabilir; panoda adedin yanında açıklaması yazar.

### 7. Oran kaynağın değil grubundur

Proje sahibinin düzeltmesi (8. karar): %10 RT, o gruptaki 100 kaynaktan 10'unun çekilmesidir. Paket bugün iki ayrı şeyi **tek alanda** (`requirement_percent`, "Gereken yüzde") tutar: grubun oranı ve "bu kaynak mutlaka muayene edilecek". Kurallar ikincisini söylemek için alana 100 yazar. Yarısı doğru çalışır (firma toplamı oranları toplayıp 100'e böler), yarısı oranı kaynağın kendi borcu sayar.

**Bugün nerede ne okunuyor:**

| Yer | Bugün | %10'luk grupta sonucu | Düzeltme |
| --- | --- | --- | --- |
| Weld log sütunu "Gereken yüzde" | Kaynağın yanında %10 | "Bu kaynağın %10'u çekilecek" diye okunur | "Grup oranı"; yanında ayrı "Zorunlu" sütunu |
| Hazır süzgeç "RT bekleyenler" | Oranı 0'dan büyük, sonucu boş | **Yanlış:** çekilmeyecek 90 kaynak da "bekliyor" görünür | Zorunlu ve sonucu boş olanlar |
| Test paketi "NDT tamamlanma: Gereken" | Oranı 0'dan büyük kaynakları sayar | **Yanlış:** 20 kaynaklı pakette "Gereken 20, Kabul 2"; paket hiç tamamlanmaz | Zorunlu olanlar (aşağıda) |
| `rt_backlog_by_category` (ND-4) | Oranı 100 ve üstü olanlar | Ceza ve üretim doğru, çünkü onlara 100 yazılır; süreç satırı hep boş | Zorunlular kategoriyle; süreç satırı **grup açığından** gelir |
| Bekleyen iş: `pt_`, `rt_`, `ht_required` (ND-3) | Oranların firma toplamı / 100, yukarı yuvarlanır | Anlamı doğru, **hesabı yanlış olabilir:** bir grubun fazlası ötekinin açığını kapatır (aşağıdaki örnek) | Grup grup hesaplanır, sonra toplanır |
| Aynı hesap, PT ve HT | Kategoriye bakmaz | Tamir satırı da %10 ekler, grubu şişirir | `in_lot` |
| `welder_first_production_rt`, `penalty_mark_weld` kuralları | Orana 100 yazar | Kaynağın grubunun gerçek oranı silinir | Zorunlu işaretini yazar, orana dokunmaz |
| `welder_first_rt_percent` ayarı (%100) | Üretim kaynağının "yüzdesi" | Anlamsız: çekilen kaynağın tamamı çekilir | Kalkar |
| `ndt_rule.percent` ("Yüzde") | Kural tablosu | Doğru, adı belirsiz | "Grup oranı" ve yardım metni |
| `iso_weld_draft.ndt_percent` ("NDT yüzdesi") | Çizimden okunan | Çizimdeki de grup oranıdır | "Çizimdeki grup oranı" |
| `create_ndt_request` (bekleyen işten talep, ND-5) | Kişi satır seçer | Süzgeç yanlış olduğu için yanlış satırlardan seçer | Grup açığından açılır, aday listesi aşağıda |
| `ndt_<yöntem>_applied`, `_accepted`, `_rejected`; `rt_reject_rate`; NDT raporu ve talebi | Orana bakmaz | Doğru | Değişmez |

**Alanlar** (`ndt` grubunda, yöntem başına):

| Alan | Etiket | Anlamı |
| --- | --- | --- |
| `group_rate` (eski `requirement_percent`) | Grup oranı | Yardım metni: "Bu kaynakla aynı gruptaki (boru sınıfı, akışkan, kaynak tipi) her 100 kaynaktan kaçının bu yöntemle muayene edileceği. Kaynağın kendisinin ne kadarının muayene edileceği değildir." NDT kuralından gelir |
| `mandatory` | Zorunlu | Evet ya da hayır: **bu kaynak** mutlaka muayene edilir. Tamir ve kesmede açılırken, cezada ve ilk üretim kaynağında kural yazar; kalite ve kaynak mühendisi elle de işaretler |
| `must_test` | (hesaplanan) | `mandatory` **ya da** grup oranı 100. "Zorunlu" sayan her koşul buna bakar |

Kimliğin değişmesi bilerekdir: `requirement_percent` okuyan her koşul tek tek ele alınsın, eskisi kalırsa doğrulayıcı bulur. Süzgeç, hesaplanan alana Faz 1'de bakamadığı için iki koşulu açık yazar.

**Zorunluluk nereden gelir:**

| Satır | Zorunlu yöntem | Gruba sayılır mı |
| --- | --- | --- |
| R, C | **RT**, ve reddeden yöntem (UT, PAUT, PT, MT) | Hayır |
| RW, asıl reddedilmemiş | Yok; oran işler (10. karar) | Evet, aslının yerine |
| RW, asıl reddedilmiş | C gibi | Hayır |
| Ceza kaynağı | RT | Hayır (ND-9) |
| Kaynakçının ilk üretim kaynakları | RT | Hayır (ND-4) |
| Oranı %100 olan grup | O yöntem | Evet; hepsi zaten çekilir |
| Mühendisin elle işaretlediği | O yöntem | Evet: grubun içinden seçilmiştir |

- R ve C'de RT, kaynak tipine bakılmadan zorunludur: proje sahibinin sözü istisna taşımıyor. RT soket ve köşe kaynağında çoğu kez çekilemediği için istisna isteyip istemediği soruluyor (soru 1). İşaret kapalı değildir; mühendis tek kaynakta kaldırabilir ve bu geçmişte görünür.
- Reddeden yöntem bilinmiyorsa yalnız RT işareti konur, ötekini kişi işaretler.

**Gruba sayılmak** (`in_lot`, yöntem başına hesaplanan): `whole_weld`, ve satır türü boş ya da kategorisi `process` olan yeniden kaynak; RT'de ayrıca kategori her satırda `process` olmalıdır. **Hem kaynatılan adet hem çekilen adet bu satırlardan** sayılır; ND-9'un ceza için dediği R ve C için de geçerlidir.

- **Kesilmiş satır** yalnız o yöntemde **reddedilmişse** grupta kalır: çekilmiş bir örnektir, kalmasaydı her kesme gruba sahte bir eksik yazardı.
- Öteki kesilenler düşer. Revizyonla kesilen W04'ün yerini RW1 alır; W04'ün RT'si kabul edilmiş olsa da o kaynak artık sahada yoktur ve oranı doldurmuş sayılmaz.

**Grubun açığı.** Gereken = gruptaki oranların toplamı / 100, yukarı yuvarlanır; açık = gereken eksi çekilen, en az 0. Oran kaynağa kopyalandığı ve kural sonradan değişebildiği için adet x oran değil, oranların toplamı alınır.

| Grup | Kaynatılan | Oran | Gereken | Çekilen | Açık |
| --- | --- | --- | --- | --- | --- |
| A sınıfı, alın | 50 | %10 | 5 | 11 | 0 |
| B sınıfı, alın | 30 | %20 | 6 | 0 | **6** |
| Bugünkü hesap (firma toplamı) | 80 | | 11 | 11 | **0: yanlış** |

- **Şema eki:** göstergeye `per`: `"per": ["company", "piping_class", "fluid_code", "weld_type"]`. Hesap (`formula`) her birleşim için ayrı yapılır, istenen kırılıma göre **toplanır**. Olmadan "her grubun açığını bul, sonra topla" yazılamıyor. `per` alanları bileşen göstergelerin kırılımlarında bulunmalıdır; doğrulayıcı denetler.
- `rt_`, `pt_`, `ht_required` ve `_backlog` bunu taşır. "NDT bekleyen iş" sayfasına grup satırlı bir tablo eklenir: sınıf, akışkan, tip, oran, kaynatılan, gereken, çekilen, açık.
- **Aday listesi (Faz 2):** açığı olan grup açılınca kaynatılmış, sonucu ve talebi olmayan, gruba sayılan kaynaklar gelir. **Program seçmez;** hangi kaynağın çekileceği mühendisindir. Kaynak talebe girince satırında "Zorunlu" yazmaz, talep numarası yazar.
- Taşeronun grubu ayrı mı sayılır, soruluyor (soru 2). Cevaba kadar her taşeronunki ayrıdır.

**Test paketinin hazır sayılması.** Paket, grubun kendisi değildir: %10'luk grubun çekilen 10 kaynağı başka paketlerde olabilir. Bu yüzden paket "oranı doldurdu mu" diye sorulamaz. Önerimiz (soru 3): paketin gerekeni, içindeki **zorunlu** muayenelerdir; ayrıca reddi giderilmemiş kaynak sayısı (`open_rejects`: hali `last`, bir sonucu "Ret") sıfır olmalıdır. Çekilmiş ama zorunlu olmayan kaynak kabul edildiyse sayıyı değiştirmez, reddedildiyse `open_rejects` içinde görünür. Paketteki kaynakların gruplarından açığı olan varsa uyarı olarak yazılır, engellemez.

**Yeni göstergeler:** `rt_mandatory_pending` ve öteki yöntemler için aynısı (zorunlu, kaynatılmış, sonucu boş). ND-4'ün dört kategorisi böylece ayrılır: üretim, ceza ve tamir tek tek kaynaktır; süreç bir **adettir** ve listede kaynak adı taşımaz.

### 8. Hatalar

**Yeni kayıt türü `weld_defect`** ("Kaynak hatası", `ndt` modülü). Bir satır bir hatadır:

| Alan | |
| --- | --- |
| `report`, `weld` | Rapora ve kaynağa bağ, zorunlu |
| `ndt_company` | Taraf, zorunlu; kaydın sahibi. Dar rolde kendiliğinden dolar |
| `defect_type` | Seçim, zorunlu |
| `length_mm` | Sayı, zorunlu: tamir edilecek boy |
| `place_cm` | Aralık, cm (film üzerindeki yer) |
| `height_mm`, `depth_mm` | Yalnız UT ve PAUT raporunda sorulur |
| `note` | Uzun metin |

Seçilmeyenler: rapor bağının ek alanı (bağ başına tek hata taşır; aynı kaynağı hata başına yeniden bağlamak sonucu ve film numarasını yineletirdi); bağın içinde tablo (alan listeleri iç içe kabı adlandıramadığı için doğrulayıcı yasaklar, bütün yetki yazımı değişirdi); raporda tablo (`record_row` içindeki bağ korunamaz, karar 0019 §2). Ayrı tür **şema değişikliği istemez** ve her hata tek tek sayılabilir.

- Rapor bağında `result`, `film_no` ve serbest metin `defect` kalır (PT, MT ve öteki yöntemlerin açıklaması). `defect_type`, `defect_length_mm`, `defect_location` kalkar.
- **Toplam tamir boyu** (`ndt.defect_length_mm`) hesaplanır: o kaynağın, o yöntemdeki **son raporunun** hatalarının boy toplamı. Yanında hata sayısı (`defect_count`). İkisi yalnız RT, UT ve PAUT'ta vardır (`only_for`). Son rapor koşulu bugünkü koşul diliyle yazılır (`report.report_no` ile `this.{method}.report` karşılaştırması); filmi yeniden çekilen kaynağın iki raporu toplanmaz. Bu tür, toplamlar, sayım alanları ve tamir planı geçici bir kopyada yazıldı; TypeScript doğrulayıcısı yalnız `reporting` modülünde düzeltilecek yerleri buldu (ret panosunun iki parçası ve `requires` listesine `ndt`). Python doğrulayıcısı ve `derive` şeması denenmedi.
- Elle yazılan ayrı bir toplam yoktur: dökümle tutmayan ikinci bir sayı olurdu. Onarılan yer hatadan uzunsa boy, onarılacak boy olarak girilir.
- Dağılım göstergeleri hataları sayar: `rt_`, `ut_`, `paut_defect_distribution` bu türden, `defect_type` ve hafta kırılımıyla. Bugün kaynak başına tek hata sayıyorlardı.
- **Kurallar (Faz 2):** hatanın kaynağı raporun kaynaklarından biri olmalıdır; hatası olan kaynak rapordan çıkarılamaz; RT, UT ya da PAUT'ta "Ret" yazılıp hata girilmemişse uyarılır; "Kabul" yazılıp hata girilmişse engellenmez (kabul sınırı içindeki hata da yazılabilir).
- Giriş yeri raporun formudur: altında o raporun hataları (form bölümü, `weld_defect.report`). Weld log'da döküm yalnız okunur açılır.

**Kim ne görür:**

| Kişi | Hatalar | Zincir |
| --- | --- | --- |
| Taşeron | Kendi kaynağınınkiler (`via` `weld`, `company`); karışık raporda ötekilerinki yok | Kendi satırları. C1 başka taşerona verildiyse eskisi "Kesildi" görünür, yeni satır görünmez |
| NDT firması | Kendi yazdıkları; kendi raporuna yazar | Talebindeki kaynağın numarası (`W04R1`) ve türü; `row_kind` görünür listesine eklenir. Başka firmanın raporundaki hatayı görmez |
| Muayene firması | Atanan kaynağınkiler | Yalnız atanan satır: W04 atanmışsa R1 kendiliğinden açılmaz |

Rapor **dosyası** 61 ve 65. kararlardaki gibi açık kalır.

### 9. Tabloda VT ve NDT

- `ndt_methods` listesine `ut` ve `mt` eklenir; yöntemle yinelenen her şey (alan grubu, 6 gösterge, test paketinin ilerlemesi) onlarla genişler.
- `weld_log_grid` içinde kısaltılmış grup (`{ "group": "ndt", "summary": [...] }`) yerine bütün alanlar yazılır: grup oranı, zorunlu, talep, rapor, tarih, sonuç; RT, UT ve PAUT'ta toplam tamir boyu ve hata sayısı. Film numarası ve açıklama ayrıntıdadır.
- **VT başlığı.** Taslak resimde VT'nin üç sütunu "Gözle muayene (VT)" altındadır. `slot_labels` yalnız sıralı bağın yerleri içindir; düz alanlar için görünüm sütununa küçük bir biçim eklenir: `{ "heading": { "tr": "Gözle muayene (VT)" }, "columns": [{ "field": "vt_date", "short": { "tr": "Tarih" } }, …] }`. **Kısa ad** (`short`, isteğe bağlı) yalnız üst başlığın altında yazılır: "Gözle muayene (VT)" altında "Rapor no". Sütun tek başına anıldığında (sütun listesi, süzgeç, ekran okuyucu, Excel başlığı) alanın tam adı kullanılır; kısa ad oraya sızarsa hangi rapor olduğu bilinmez. Düz metin sütun da yazılabilir; aynı başlık altında iki kısa ad aynı olamaz. Dondurma, süzgeç ve yetki sütunların kendisine bakar. VT'yi NDT yöntemi yapmak seçilmedi: raporu NDT firmasından gelmez, kaynak muayenesinin adımında girilir.
- Weld log'a "Satır türü" ve "Satırın hali" sütunları ve süzgeçleri eklenir. Hazır süzgeç: "Kaynak adedi" (kaynak sayılan tip, tamir değil, kesilmemiş); Faz 1'de de doğru sayar, çünkü hesaplanan alana değil saklananlara bakar.
- "RT bekleyenler" süzgeci "Zorunlu RT'si bekleyenler" olur (§7).
- Yaklaşık 60 NDT sütunu çıkar. Dokuz yöntemin hepsi her projede kullanılmaz: kişi kendi ekranında gizler, firma İş 6b ile kaldırır.

### 10. Öteki kurallarla ilişkisi

| Konu | Karar |
| --- | --- |
| **RT kategorisi** | R ve C `repair` ("Tamir") kategorisiyle açılır; ND-4'ün "tamir" beklemesi bunlardır. RW, aslı reddedilmişse `repair`, değilse `process` ile. Üretim RT'si kuralı (`welder_first_production_rt`) türetilen satıra çalışmaz |
| **NDT** | Grup oranı kopyalanır; R ve C'de RT ve reddeden yöntem zorunlu işaretlenir, gruba sayılmazlar (§7) |
| **Ceza** (9. karar) | İlk kaynağın ve C1'in reddi iki ceza doğurur, tamirin reddi doğurmaz. RW1'in reddi C1 gibidir: ikisi de baştan yapılmış kaynaktır. Türetilen satır ceza adayı olamaz: aday koşuluna `joint_unit` ve satır türünün boş olması eklenir. Reddedilen ceza kaynağının tamirinde ceza izi asıl kaynakta kalır |
| **Muayene adımları** | Kesme ve yeniden kaynak iki adımdan da geçer. Tamirde fit-up uygulanmaz (yeni plan `repair_rows`; 11. karar) |
| **Test paketi** | `follow`: kaynak pakete girince ya da çıkınca zinciri de girer çıkar. `tp_weld_list` ve resmi weld log tamir satırlarını da basar |
| **İptal** | `follow_base`: iptal edilen kaynağın tamirleri de iptaldir. İptal edilmiş satırdan yeni satır açılmaz. `weld_cancel_flags` içindeki "Yeniden işleme" kalkar: aynı şeyi söyleyen ikinci yol olurdu |
| **Atama** | Devralınmaz (karar 0014 §7). Açma cevabı, atama yetkisi olana öneriyi verir (karar 0019 §9). Kaynak mühendisinde bu yetki yoktur: ona "Aslı şu muayene firmasına atanmış, atama yetkisi olan birine söyleyin" yazılır, yoksa iş muayenesiz kapanırdı |
| **Eski alanlar** | `is_repair` ve `repair_of` kalkar, yerlerini `row_kind` ve `derived_from` alır |
| **Anahtar** | Biçim değişmez: `ISO-1`, `SP01`, `W04R1`. Zincirin satırları `follow` sayesinde aynı izometri ve spool'dadır |

### 11. Excel'den yükleme (İş 8)

Eski weld log'larda R, C ve RW satırları zaten vardır ve dosyada yalnız numaralarından bellidir.

- **Tanıma:** numara, dosyada ya da projede var olan bir numarayla başlayıp tanımdaki soneklerle bitiyorsa (`W04R1`, `W04-R1`, `W04 C1`, `W04RW`) satır **aday** olur. En uzun sonek önce denenir (`RW`, `R`'den önce); sayı yoksa 1 sayılır. Dayanağı bulunmayan numara aday değildir.
- **Program karar vermez, sorar:** analiz ekranı sayıyı ve örnekleri gösterir ("124 satır tamir, 9 satır kesme gibi görünüyor"). Kişi hepsi için ya da satır satır "bağla" ya da "ayrı kaynak say" der. Seçilmeden yazılmaz: adet buna bağlıdır.
- **Hak:** bağlamak `import` yanında `derive` ister; yoksa o satırlar nedeniyle birlikte geri verilir. Taşeron yalnız kendi kaynağında.
- **Zincir kurma:** ilk kayıt, tamirleri, sonra kesmeler sırasıyla. C ile RW arasında sıra numaradan bilinemez: kaynak tarihine, o da yoksa C'ye öncelik verilir. R1'i olmayan R2 kabul edilir, uyarılır.
- **Değerler dosyadandır:** kopyalama ve `set` çalışmaz, boş hücre boş kalır. Yalnız `follow` alanları ilk kayıttan gelir; dosyada başka değer varsa satır hatalıdır.
- Numara tanımdaki yazıma çevrilir (`W04-R1` → `W04R1`) ve eşleme sonraki yüklemede iki yazımı da tanır.
- Daha önce "ayrı kaynak" diye girilmiş satırı zincire bağlamanın tek yolu budur; tabloda ayrı bir "bağla" düğmesi istenirse sonra eklenir.

### 12. Ekran (İş 6)

- Satırın düğmesi yalnız hakkı olana, zincirin son satırında ve `when` sağlanınca görünür; kaynak reddedilmişse satırda belirgin durur, değilse satır menüsündedir.
- Pencere (taslak 8): seçilebilen türler, alacakları numaralar, öneri ve nedeni ("iki tamir yapılmış"). Seçilemeyen tür nedeniyle birlikte soluk durur ("Ret yok: kesilen kaynak RW olur"). Yeniden kaynakta, ret olsa da olmasa da, neden kutusu zorunludur.
- Tamir boyu hücresinden döküm açılır (taslak 7). Döküm `weld_defect` listesidir, kendi yetkisiyle okunur.
- Türetilen satırın kilitli hücreleri nedenini söyler: "İlk kaynaktan gelir: W04".

## Ne zaman ne çalışır

| | Faz 1 (İş 5, 6) | Faz 2 |
| --- | --- | --- |
| Satır açma, numara, zincir, hal, kilitli alanlar, sıralama, geri alma | Evet | |
| Önerinin tamir sayısına bakması | Evet (`row_no` saklanır) | |
| "Reddedilmiş" bilgisi | Yalnız VT; NDT sonucu toplanan alandır, bilinmez sayılır ve engellemez | Evet (5-9 öne alınırsa Faz 1) |
| Hataların girilmesi ve dökümü | Rapor türüyle birlikte evet | |
| Toplam tamir boyu, NDT sonucu, kayıt içi adetler | Boş görünür | Evet (5-9 öne alınırsa Faz 1) |
| Göstergeler, grup açığı, muayene planı, ceza | Boş görünür | Evet |
| Grup oranı ve "Zorunlu" işareti | Elle ya da Excel'le girilir; R ve C açılırken RT işareti konur | Kurallar da yazar |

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

**Toplama öne alınsın (öneri).** Hesap Faz 2'de kalırsa kişi raporu ve hatayı İş 7'de girer, ama weld log'da sonucu ve boyu göremez; ret bilinmediği için tamir penceresi de öneremez: 4-1c'nin görünen yarısı boş durur. Bu yüzden toplanan ve kayıt içi hesaplanan alanların motoru ayrı bir parça olarak (**5-9 Hesap**) Faz 2'den çekilir; ikisi birlikte gelmelidir, çünkü tamir boyu "son rapor"u bilen başka bir toplama, sayım alanları da hesaplanan alanlara dayanır. Yeri: 5-5 (geri alma) ve 5-8'den **sonra**, İş 7'nin rapor formundan **önce**. Öncesine alınamaz: hesap her yazma yolunun (açma, değiştirme, silme, geri alma, satır açma) ardından çalışmalıdır. 6-1c'yi ve paket 1.4.0'ı bekletmez; sütunlar o güne kadar boş ve işaretli durur, parça gelince bütün kayıtlar bir kez baştan hesaplanır (kural 10), paket sürümü değişmez. 6c de beklemez; 5-9'dan önce çıkarsa üç tür de seçilebilir ve pencere "ret kaydı görünmüyor" der. Gösterge, kural ve muayene motoru Faz 2'de kalır. Dikkat isteyen yanı bir raporun yüzlerce kaynağı aynı işlemde yeniden hesaplatmasıdır (kilit sırası, hız); veri bütünlüğü işidir, kendi karar kaydı ve tasarım denetimi olmalıdır. Kapsamı büyüttüğü için proje sahibinin onayını ister; soru karar 0021'in birinci sorusudur.

## Şema ve motor değişiklikleri

| Yer | Değişen |
| --- | --- |
| `schema/definition.schema.json` | `record_types.<tür>.derive`; rol eylemi `derive`; kural olayı `derive`; görünüm sütununda `{ heading, columns }` ve içindeki sütunda `{ field, short }`; göstergede `per` |
| İki doğrulayıcı ve bozma testleri | Numara alanı metin ve anahtarda; beş alanın adı bildirilmemiş ve ayrılmış değil; `follow`, `copy`, `set` yolları var, yazılabilir ve birbirini dışlar; **anahtarın öteki alanları `follow` içinde**; zorunlu her alan kopyalanır ya da doldurulur; sonekler ayrı ve hiçbiri rakamla bitmez; `follow_base` ile `follow` kesişmez; koşullar tür denetiminden geçer; `per` alanları bileşenlerin kırılımında; `reason_field` uzun metin; `derive` eylemi yalnız `derive` taşıyan türde; başlık içindeki sütun bir kez geçer, aynı başlıkta kısa adlar ayrı |
| `libs/definition` | Türetme alanları modele eklenir (`model.ts`), gizlilik bağımlılığı: `state` ve `kind` zinciri açık eder, `number_field` gibi değerlendirilir |
| `libs/engine/src/access` | `RECORD_ACTIONS`, `checkDerive`, satıra bağlı yazılabilir alanlar |
| `libs/engine/src/records` | Modelde `derive`; saf `planDerive` (numara, değerler, hal, öneri); yazıcıda zincir kilidi, `follow`, `$chain`; okuyucuda sıralama; geri almada `derive` koşulu |
| `libs/engine/src/roles` ve web | Eylemin kutusu ve etiketi. Ad tanımdan okunur (`derive.label`), ekranda sabit yazılmaz |
| Göç | Yok. Ölçüm gerektirirse sıralama dizini |

`docs/03` (türetme, eylem, olay, sütun başlığı), `docs/04` (`$chain`), 0014 §7 ve §12, 0019 §4 ve §6, 0020 §9 (sayım tablosu buraya taşındı), `docs/05`, `docs/06`, `docs/sozluk.md` ve `CLAUDE.md` kodlayan parçalarla güncellenir.

## Parçalar ve sıra

| Parça | İçerik | Beklediği |
| --- | --- | --- |
| **4-1c-a Şema ve hak** | Yukarıdaki şema değişiklikleri, iki doğrulayıcı, `derive` eylemi, `checkDerive`, "Roller" ekranındaki kutu. Yetki işidir: sıkı denetim | 5-0b |
| **4-1c-b Paket 1.4.0** | Bir dalda üç işleme: (1) flanş, dişli, tork, yeni tipler; (2) UT, MT, VT ve NDT sütunları, `weld_defect`, **grup oranı ve zorunluluk (§7)**; (3) türetme tanımı ve §6'daki sayım. Ana dala tek sürüm girer | 4-1c-a |
| **5-8 Türetme** | `planDerive`, iki rota, zincir, sıralama, geri alma; ölçüm | 5-4b, 5-5, 4-1c-a |
| **5-9 Hesap** (öneri) | Toplanan ve hesaplanan alanların motoru, kendi karar kaydıyla; İş 7'nin rapor formundan önce | 5-5, 5-8, onay |
| **6c Ekran** | §12 | 5-8, 6'nın düzenleme bölümü |
| **İş 8** | §11 | 5-8 |
| **Faz 2** | Planlar, kurallar, göstergeler (5-9 onaylanmazsa hesap da) | |

- **4-1c-b, 6a'dan önce ana koda girmelidir:** kurulu proje yükseltilemiyor. İlk tablo 1.3.0 ile açılırsa proje sahibi ikinci kez deneme projesi açar.
- 5-3b'yi yazan bu kararı beklemez: zinciri olmayan veride sıralama aynıdır. Sıralama ifadesini tek yerde kurması yeter.
- 4-1c-a ile 5'in parçaları aynı anda yürüyebilir; ortak dosyaları `access/types.ts` ve `write.ts`.

## Testler

- **`planDerive`, uydurma türle:** her tür zincirin numarası, hali ve sırası; kopyalanan, kilitli, doldurulan ve boş alanlar; pasif seçenek ve gizli alanın kopyalanması; öneri; elle yazılmış aynı numara; rastgele zincirde değişmezler (tek `last`, tek sayılan satır, ayrı numaralar).
- **Hak:** sahibi, ikinci firma, açan geçer; `via`, `shared`, atanan ve başka firma geçmez; `create` yetkisi olmayan ama `derive` olan geçer, tersi geçmez; taşerona verilince yalnız kendi kaynağı; cevapta gizli alan ve görünmeyen ardıl yok.
- **Yarış:** aynı kayıttan iki kişi; satır açılırken aslının silinmesi, izometrisinin değişmesi, numarasının değişmesi; geri alma ile ikinci tamir.
- **Geri alma:** satır açma geri alınınca aslının hali döner; ardılı varken `linked`; `create` yetkisi olmayan kaynak mühendisi kendi açtığını geri alır.
- **Oran:** %10'luk grupta çekilmeyen kaynak hiçbir "bekleyen" listesinde ve paketin gerekeninde yoktur; bir grubun fazlası ötekinin açığını kapatmaz; R, C, ceza ve üretim kaynağı grubun iki tarafında da sayılmaz; elle işaretlenen kaynak sayılır; reddedilip kesilen kaynak çekilmiş sayılmayı sürdürür. `requirement_percent` pakette hiçbir yerde geçmez.
- **Tür seçimi:** ret var, yok ve bilinmiyor; her tür için sunucunun cevabı; RW nedensiz açılmaz; reddedilmiş kaynaktan açılan RW zorunlu RT taşır, retsiz açılan taşımaz.
- **Sayım:** §6. **Hata:** iki rapor, iki yöntem, karışık raporda rakibin hatası (kanarya).

**Bozma testleri:** (1) tamir `joint_unit` içinde sayılır; (2) `replaced` yalnız doğrudan aslına yazılır; (3) ret oranı `joint_unit` kullanır; (4) atanan firma satır açar; (5) `derive` için `create` aranır; (6) sayaç silinen satırı sayar; (7) C1'in tamiri `W04R3` olur; (8) metin sırası kullanılır ya da azalan sırada tamir aslının üstüne çıkar; (9) `follow` alanı türetilen satırda yazılır ya da ilk kayıtta değişince kalır; (10) ikinci ardıl açılır; (11) kopyalanan gizli alan cevapta görünür; (12) `create` olayı çalışır ve oranı ezer; (13) hata toplamı bütün raporları toplar; (14) test paketinin ilerlemesi asıl satıra bakar; (15) NDT firması başka firmanın hatasını görür; (16) "bekleyen" süzgeci orana bakar; (17) grup açığı firma toplamından hesaplanır; (18) tamir satırı gruba sayılır ya da RT işareti almaz; (19) retsiz kaynaktan C açılır; (20) tamirin reddi ceza doğurur; (21) kural, zorunluluğu orana 100 yazarak söyler.

## Verilen cevaplar

Taslağın yedi sorusu 23 Aralık 2026'da kapandı:

| Soru | Cevap | Karar |
| --- | --- | --- |
| İki tamirden sonra kesilenin numarası | `W04C1` | 6 |
| Ret olmadan satır açılır mı | Açılır, nedeniyle; kesilen kaynak RW1 olur | 7 |
| R ve C'nin NDT'si | RT kesin zorunlu; oran kaynağın değil grubundur. Retsiz RW oranına uyar | 8, 10 |
| Tamirin reddi ceza doğurur mu | Hayır; C1'inki doğurur | 9 |
| Tamir fit-up'tan geçer mi | Hayır; C ve RW geçer | 11 |
| WPS dolu mu gelir | Boş gelir | 12 |
| Kesilen kaynak geçmiş ayın adedinden düşer mi | Düşer | 13 |

Ona sorulmadan yazılan iki yorum: ret varken RW seçilebilir ve C gibi muayene edilir (§1); RW1'in reddi C1 gibi ceza doğurur (§10).

### Oranın anlamı düzelince çıkan üç soru (cevap bekliyor)

Hiçbiri 4-1c-a'yı durdurmaz; 1 ve 2'nin cevabı 4-1c-b'den önce gerekir. Cevap gelene kadar yazılan hal yanında durur.

1. **Soket ya da köşe kaynağı PT'den ret aldı ve tamir edildi. Tamirinde de RT zorunlu mu?**
   - A) Evet, istisnasız. **(Yazılan hal: sözünüz böyle)**
   - B) Hayır: RT yalnız alın ve oluk kaynağında zorunlu, ötekilerde reddeden yöntem yinelenir. **(Önerimiz:** bu tiplerde RT çoğu kez çekilemez, çekilemeyen muayene paketi açık tutar**)**
2. **%10 hangi topluluktan sayılır?** İki taşeron aynı sınıfta 100'er kaynak yaptı.
   - A) Her taşeronun kendi grubu vardır: ikisinden de 10'ar kaynak çekilir. **(Önerimiz ve yazılan hal; istek listesindeki "firma bazında" böyle diyor)**
   - B) Proje tek gruptur: 200 kaynaktan 20'si, hangi taşerondan olduğuna bakılmaz.
3. **Test paketinin NDT'si ne zaman tamam sayılır?** Pakette %10'luk gruptan 20 kaynak var.
   - A) İçindeki zorunlu muayeneler kabul edilmiş ve giderilmemiş ret kalmamışsa. Grubun açığı uyarı olarak yazar. **(Önerimiz ve yazılan hal)**
   - B) Ayrıca paketteki kaynakların grupları da bütün projede oranını doldurmuşsa.
   - C) Oran paketin kendi içinde dolmalı: 20 kaynaktan en az 2'si.

1 ve 2 yalnız paketi değiştirir. 3'ün B ve C'si yeni bir gösterge ister.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Oranı tek alanda bırakıp yalnız adını değiştirmek | Ceza ve tamir "100" yazmayı sürdürürdü; grubun gerçek oranı silinir, %10'luk kaynağın borcu var mı yine bilinmezdi |
| "Zorunlu"yu `rt_category` alanından okumak | Kategori yalnız RT'nindir; UT ya da PAUT'tan reddedilen kaynağın tamirini söyleyemez |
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
- `row_kind`, NDT firmasına kaynağın tamir olduğunu söyler; numara zaten söylüyor.
- C1 başka taşerona verilince ilk taşeronun adedi bir düşer, ötekininki bir artar.
- Kaynak tarihi boş olan kaynaktan da satır açılabilir: tarihi eksik girilmiş eski kayıtlar engellenmesin diye koşul konmadı.
- 1.3.0 ve öncesiyle kurulu projede satır açılamaz ve oran eski anlamıyla kalır.
- Kaynak tipi yazılmamış genel bir NDT kuralı, tipleri ayrı gruplar olarak saydırır: yuvarlama yüzünden gereken adet birkaç fazla çıkabilir, eksik çıkmaz.
- Kural tablosundaki oran değişince eski kaynaklar kendi oranını taşır; toplu uygulama (ND-2) istenirse yapılır.
- Faz 1'de ret bilinmediği için kişi retsiz kaynaktan C açabilir; Faz 2'de aynı istek reddedilir, açılmış satırlar kalır.
