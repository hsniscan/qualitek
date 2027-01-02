# Karar 0035: Excel'e aktarma ve aktarılan dosyanın geri yüklenmesi (6-6)

Durum: **tasarım denetlendi, iki turda 15 ciddi bulgu işlendi; ekran taslağı onaylandı** (2 Ocak 2027, 246 ile 250. kararlar). Dayandığı yerler: `docs/05` İş 8'in "(6-6)" ölçütleri; karar 0014 §2 (dışa aktarma ayrı izin), 0021 (tablo), 0034 (yükleme).

Kişi tabloda gördüğü süzülmüş kayıtları `.xlsx` olarak indirir, Excel'de düzeltir ve "Excel yükle" ile geri verir. Program yalnız kişinin **dokunduğu** hücreleri yazar.

## 1. Dosya nerede ve nasıl oluşur

- Dosya tarayıcıda, Web Worker'da yazılır; sunucuda dosya oluşmaz ve saklanmaz. Yazıcı 8-6'nın `xlsx-writer.ts` dosyasıdır; genişletilir (§3).
- İki yeni rota, ikisi de `mode: read`, `action: export`:
  - `POST /records/:type/export`: gövdesi liste isteğidir (`view`, `saved`, `filter`, `search`, `sort`; sayfa yok). Cevap: sıralı kayıt kimlikleri, `stamp`. En çok `IMPORT_LIMITS` satır sınırı (100.000) kadar; fazlası varsa `too_many` ile sayı döner, dosya yazılmaz, kişiye süzmesi söylenir.
  - `POST /records/:type/export/rows`: en çok 200 kimlik ve sütunlar. Cevap: satırlar, her birinde `mark` ve `cellKey` (§4), `stamp`. Değerler ile kaydın son değişikliği aynı anlık görüntüden okunur (okuyan rota REPEATABLE READ'dir).
- Kimlikler bir kez alındığı için aktarma sürerken eklenen ya da silinen kayıt satır atlatmaz, yineletmez. Arada silinen ya da kişiye kapanan kayıt cevapta yoktur; dosyaya girmez ve sonunda sayısı söylenir ("3 kayıt arada silindi ya da size kapandı").
- Parçalar en çok ikişer istenir. 503 `service_busy` beklenip yinelenir. `stamp` değişirse (yetki ya da tanım değişti) yazılan atılır, baştan bir kez yeniden denenir, yine değişirse söylenir.
- İlerleme sayıyla görünür, vazgeçilebilir. Yarım dosya hiç verilmez.

## 2. Yetki

- Her değer `export` izninden geçer, `read` yetmez: dosyaya yalnız **aynı rolün hem aktardığı hem gösterdiği** alan girer. Süzme, sıralama ve arama da `export` izinlerine bakar; yoksa görünmeyen alan süzgeçle sorulabilirdi.
- Bağlı türde `export` izni yoksa yalnız bağlı kaydın anahtarı yazar, oradan geçen sütun (`iso.revision`) dosyada yoktur.
- Rolde bütünüyle kapalı sütun dosyada yoktur ve adı hiçbir yerde, gizli satırda da geçmez. Yalnız o satırda kapalı hücrede ve kişinin göremediği bir kayda giden bağda "Görmeye yetkiniz yok" yazar; çoklu bağda görünenlerin yanına eklenir.
- Görünümün kendi koşulu da sorulur: koşuldaki bir yol `export` izniyle okunamıyorsa düğme çizilmez, rota reddeder. Yoksa o alan boş sayılır ve dosya sessizce yanlış kümeyi taşırdı.
- Kişi adları (kendi firmasının dışındakiler) ve kişi süzgeci de `export` izninden hesaplanır, `read`'den değil.
- Motor: `listRecords`, `listFields`, `loadRecords`, `doubtsIn` ve `access.reference` çağrıları `SeeAction` alacak biçimde genişletilir; `as` ile tip zorlanmaz (bağdan gelen değer yoksa `read` ile dolardı).
- Düğme, görünümü `export: ["xlsx"]` diyen ve türü aktarabilen kişiye çizilir; bunu sunucunun görünüm cevabı söyler.
- Süzgeçteki ya da sıralamadaki alan kişiye görünür ama aktarılamazsa (`unknown_field`) ekran söyler: "Bu süzgeçle aktaramazsınız."

## 3. Dosyanın biçimi

- Tek sayfa. 1. satır gizlidir (programın satırı), 2. satır grup adı, 3. satır sütun adı; veriler 4. satırdan başlar. Grup adı birleşik hücredir. Başlık kalın, üstte ve numara sütunlarının solunda dondurulmuş. Excel'in süzgeci açıktır ve aralığı **A3'ten** son sütun ve satıra kadardır; A3 dolu yazılır. Aralık A'yı almasaydı, sıralayan kişi bütün izleri kaydırırdı.
- Diller: başlık ve seçenekler kişinin dilinde yazılır; yükleme iki dili de tanır.
- **Sütunlar:** kişi seçer: "Ekranda gördüğüm sütunlar" (önerilen; kişisel düzenin sırasıyla) ya da "Tablonun bütün sütunları". Numaranın parçaları her durumda girer.
- Değer ekranda göründüğü gibi değil, Excel'in anladığı gibi yazılır: sayı sayı, tarih tarih, seçenek etiketi, çoklu değer `; ` ile. Bağ, yüklemenin aynı kayda geri çevirdiği yazımla yazılır. Uymayan (kırmızı) metin olduğu gibi ve kırmızı yazılır; yerindeki sütun boş sayılmaz.
- Onay bekleyen değerde kayıttaki değer yazar, beklediği dosyada söylenmez.
- Yüklenemeyen sütunun (hesaplanan, bağdan gelen) başlığı gridir: "bu sütun geri yüklenmez".
- Dosya adı: proje numarası, tablo adı, gün.

**Gizli A sütunu ve 1. satır.** A1: `qualitek:1`, proje kimliği, tür, görünüm, dil. Öteki sütunların 1. satırında `qk:` önekiyle alanın yolu yazar (öneksiz `spool`, `wps` başlık sanılıyordu; denendi). A4'ten aşağısı satırın **izi**dir: sunucunun verdiği `mark` ve hücre özetleri. Özetlerin yolları A2'dedir. Sütun yer değiştirirse yolu onunla gider; sütun silinirse özetleri boşta kalır.

A1'i `qualitek:` olan sayfada, hangi yolla okunursa okunsun, 1. satır ve A sütunu veri sayılmaz, başlık 2. ve 3. satırdır. Bu, 6-6b'de yapılır. "Görmeye yetkiniz yok" yazısı da her dosyada, iki dilde tanınır ve hücre atlanır.

## 4. İz: kimseye bir şey söylemeyen işaret

- `mark` **şifreli** bir metindir (AES-256-GCM; anahtar `APP_SECRET`'tan bu iş için türetilir, 12 baytlık rastgele nonce, proje ve tür ek veridir). İçinde kaydın kimliği, aktarma anındaki son `record_change.seq` ve 16 baytlık rastgele bir sayı vardır; boyu sabittir. Açık yazılsaydı `seq` bütün projelerin sayacını, değişiklik sayısı da kapalı alanların ve iş atamasının değiştiğini söylerdi.
- `cellKey`, işaretin içindeki **rastgele sayıdan** ve sunucunun gizli anahtarından türetilir; her aktarmada her satırda yenidir ve **dosyaya yazılmaz**. Alanın anahtarı ondan ve yoldan türetilir (`HMAC(cellKey, yol)`).
- **Hücre özeti:** alanın anahtarı ve hücrenin değeri üzerinden 30 bit (5 harf). "Boş", "görmeye yetkiniz yok" ve "kesilmiş metin" de özetlenir, açık yazılmaz; yoksa silinen VT sütununun hangi satırda dolu olduğu okunurdu. Değer, okuyucunun geri vereceği haliyle alınır: `özet(oku(yaz(değer)))`, sayıda 15 basamak; yoksa satır sonu ya da saniye kesri dokunulmamış hücreyi değişmiş gösterirdi (denendi).
- **Dosyanın işareti** (`fileMark`, A2'de) aktarılan yolların listesini şifreli taşır; silinmiş ya da kapalı bir sütunun adı dosyada açık durmaz.
- Kişi welder sütununu silip dosyayı işverene gönderirse, o değerler dosyadan hiçbir yolla okunamaz.
- Yüklemede `POST /records/:type/export/open` işaretleri parça parça açar; `import` izni ister. Cevap **alan alan** verilir: yolun adı ve anahtarı yalnız kişinin **o kayıtta gördüğü** alan için gelir. Ana firmanın dosyasını yükleyen taşeron kendi gördüğü sütunlarda olağan çalışır; görmediği sütunun hücresi "kapalı" sayılır ve atlanır. Görünmeyen, silinmiş, olmayan, başka projenin ve bozuk işaretin cevabı aynıdır: "tanınmadı". Rota kimlik ve `seq` söylemez.
- Karşılaştırma isteği `mark` taşır; sunucu onu kendisi açar ve görünürlüğü yeniden sorar.
- `APP_SECRET` değişirse eski dosyaların hiçbir işareti tanınmaz. Bunun ayrı yolu yoktur: satırlar §5'in "Tanınmadı" kuralına girer. Olağan dosya sayılsaydı silinmiş kayıtlar yeniden açılırdı.

## 5. Geri yükleme

A1'i `qualitek:` ile başlayan sayfa **kendi dosyamızdır**; "Sütunlar" adımında hiçbir şey sorulmaz, eşleme yollardan gelir ve saklanan eşlemeye yazılmaz. Yolu olmayan (kişinin eklediği) sütun bugünkü gibi eşlenir. 1. satırı silinmiş dosya olağan dosyadır.

- **Başka proje:** A1'deki proje bu proje değilse bir kez uyarılır: "Bu dosya başka bir projeden". Kişi sürdürürse izler hiç kullanılmaz, dosya olağan dosya gibi okunur. Başka türün dosyası reddedilir.
- **Dokunulmamış satır** (hiçbir hücresi değişmemiş, kişinin eklediği sütunda da dolu hücresi olmayan) sunucuya hiç gitmez ve "değişmeyen" sayılır. Bu yüzden hiç değiştirilmemiş dosya tek geçmiş satırı yazmaz, taşeronun bekleyen önerisini geri çekmez, yüzde, "-" ya da iki anlamlı değer sormaz. Ekran iki sayıyı ayrı söyler: "29.988 satıra dokunulmamış".
- **Dokunulmuş satır bütün hücreleriyle**, `mark` ve dokunulmuş yolların listesiyle (`touched`) gider. Var olan kayıtta yalnız dokunulmuş yollar karşılaştırılır ve yazılır; yeni kayıt bütün hücrelerle açılır (kopyadan açılan W08 çapsız, WPS'siz kalmaz).
- **Numaranın dokunulmamış parçası** yalnız satırı bulmaya yarar, hiçbir zaman fark sayılmaz ve yazılmaz. Yoksa ISO-1 adı başka izometriye geçmişse kaynak oraya taşınırdı. Tek ayrık: dayandığı parçaya dokunulmuşsa (izometri değişti, spool aynı) yeni yerinde dosyadaki adıyla yeniden bulunur ve yazılır.
- **Dokunulduğu halde yazılamayan hücre** sessizce düşmez, nedeniyle listelenir: yüklenmeyen sütun, çoklu bağdan çıkarılan numara (yükleme yalnız ekler), kesilmiş metin.
- Düzeltme önerileri, sütun ve değer soruları yalnız dokunulmuş hücrelere bakar.
- İşareti tanınan satırda kayıt, numara okunmadan **önce** bulunur; numaranın dokunulmamış parçası için kaydın bugünkü bağı kullanılır. İzometrisinin adı değişmiş kaynak yoksa daha baştan reddedilirdi.
- İzi olmayan satır (kişinin eklediği) olağan satırdır. Anahtarı olmayan tür yüklenemez; aktarma penceresi bunu söyler.

**Satır hangi kayıttır** (sunucu söyler). Karar, numaraya **dokunulup dokunulmadığına** bakar:

| İz | Satırdaki numara | Sonuç |
| --- | --- | --- |
| Görünen kayıt X | Dokunulmamış | X'tir; bugünkü numarası değişmiş ya da numara başkasına verilmiş olsa da |
| Görünen kayıt X | Değiştirilmiş, X'in bugünkü numarası | X'tir |
| Görünen kayıt X | Değiştirilmiş, başka | Sorulur: `moved` |
| Tanınmadı (silinmiş, görünmeyen, hiç olmamış) | Dokunulup dokunulmadığı bilinmez | Ayrı grup, işaretsiz: "Aktarılan kayıt artık yok ya da size açık değil". Numarası bugün görünen bir kaydınsa o kayıtla karşılaştırılır, o da işaretsizdir |

Elle yazılan **eski** numara X saymaz: W05 bugün başka bir kaynağınsa değerler sorulmadan yanlış kayda giderdi. `docs/05`'teki "bugünkü ya da eski numarası" sözü böyle daralır.

- `moved` satırında hiçbir şey işaretli gelmez. İki grup vardır:
  - **Numarası değiştirilmiş** (iz dosyada tek satırda): tek tek ya da topluca "numarası değişti" seçilir; boş spool'u dolduran kişi 300 satırı bir basışla yanıtlar. Numarayı program veriyorsa ya da kişi yazamıyorsa seçenek yoktur.
  - **Kopyalanmış satır** (iz birden çok satırda; numarası dokunulmamış olan X'tir): tek tek ya da topluca "yeni kayıt olarak aç"; karar 0034'ün "zaten var" ve "benzer" soruları yine sorulur.
  - Numara bugün görünen bir Y kaydınınsa seçenekler "Y'yi değiştir" ve "atla"dır.
- **Numarası değiştirilmemiş kopya:** aynı iz ve aynı numara, dokunulmamış satırlar ayrılmadan **önce** dosyanın bütün satırlarında aranır. Hücreleri farklıysa ikisi de yazılmaz (`key_twice`), yoksa W07'nin kopyasına yazılan değerler W07'yi sorulmadan ezerdi; aynıysa biri atlanır.
- **Karışmış dosya:** izlerin çoğunun numarası tutmuyorsa bir kez uyarılır. Yalnız bir sütun sıralanmışsa numaralar tutar ama değerler yer değiştirmiştir: bir sütunda, aktarmadan sonra programda değişmemiş ve dokunulmuş en az üç hücrenin programdaki değerleri ile dosyadaki değerleri (boşlar dahil) aynı çokluksa, ya da en az on hücrede onda dokuzu örtüşüyorsa, o sütun "yer değiştirmiş görünüyor" diye sorulur ve hücreleri işaretsiz gelir. Hücrelerin çoğunun dokunulmuş olması tek başına ölçüt değildir: %90'ı Accept olan sonuç sütununda sıralama hücrelerin ancak %18'ine dokunur (denendi).

**Arada değişmiş (alan alan).** Dokunulmuş hücre için sunucu, o yerin işaretteki `seq`'ten sonra değişip değişmediğini geçmişten söyler. Yer `compare-since.ts` kuralıyla bulunur ve değişikliğin eski **ve** yeni yerine bakılır (1. sıradan 2. sıraya kaydırılan welder ikisine de sayılır); aynı yerin kırmızı metin satırı da sayılır. Görünürlük `showsField` ile, bağda hedefinkiyle birlikte sorulur.

| Dosyada | Programda sonradan | Sonuç |
| --- | --- | --- |
| Dokunulmamış | Ne olursa olsun | Atlanır |
| Dokunulmuş | Değişmemiş | İşaretli gelir, yazılır |
| Dokunulmuş | Değişmiş, bugünkü değer dosyadakiyle aynı | Atlanır |
| Dokunulmuş | Değişmiş, farklı | İki değer yan yana, işaretsiz, "siz aktardıktan sonra değişmiş" |

Değişip eski haline dönen alan da "değişmiş" sayılır; güvenli yöndür. Geçmişi kişiye kapalı alanda hücre işaretsiz ve "aktarıldığından beri değişmediği bilinmiyor" diye gelir. Yazarken `version` yine sınanır.

**Aynı dosya yeniden yüklenince** (252. karar). "Bu dosyanın yüklemeleri", soran kişinin aynı dosyayla (`import_run.file_source`) yaptığı kendi yüklemeleridir; bütünüyle geri alınmış olanlar sayılmaz. Aynı dosyanın kopyasıyla çalışan iki kişi, aynı firmadan da olsalar, birbirine göre başkasıdır: birinin yazdığı değer ötekinde "arada değişmiş"tir, birinin açtığı kopya ötekine sorulur, birinin önerisini ötekinin dokunmadığı hücre geri çekmez.

- Bu dosyanın yüklemesinin değiştirdiği hücre, dosyada yeniden ilk değerini taşısa da karşılaştırılır. Programdaki değer aynıysa bir şey denmez; farklıysa işaretsiz gelir: "Bu dosyayla daha önce değiştirilmiş; dosyada eski değer duruyor."
- Bu dosyanın kendi yazdığı "arada değişmiş" sayılmaz, geri alması da sayılmaz. Ondan sonra başka biri değiştirdiyse çakışmadır ve yukarıdaki tablo geçerlidir.
- Kopyadan açılan kayıt yeniden sorulmaz: satır bütün hücreleriyle o kayıtla karşılaştırılır. Numarası bu dosyayla değişen satır da sorulmaz.

Dolu VT, onaya giden değer, kırmızı metin ve öteki bütün kurallar karar 0034'teki gibidir; yeni yazma yolu yoktur.

## 6. Boşaltılan hücre

Değeri varken aktarılmış, dosyada boş gelen hücre **boşaltılmıştır**. Olağan dosyada boş hücre hiçbir şey demez; kendi dosyamızda özet, kişinin sildiğini söyler. "Boşaltılan hücreler" ayrı bir gruptur ve işaretsiz gelir; kişi tek basışla hepsini ya da tek tek seçer, yalnız o zaman alan boşalır. Zorunlu alan ve numaranın parçası boşaltılamaz. Dolu değerini değiştirmek onay isteyen alanda (dolu VT) boşaltma, tabloda Delete'e basmak gibi öneri olur ve onay bekler (karar 0034 §7, 209. karar). Silinmiş sütun boşaltma değildir, "Görmeye yetkiniz yok" yazısını silmek de.

Boşaltılamaz: firma alanı (taşeron kaydı artık göremezdi), görünmeyen üyesi olan çoklu bağ, yüklenmiş NDT sonucu (`importable`). Kuralın yazdığı oran boşaltılırsa kural yeniden doldurabilir; ekran "istenmiyorsa 0 yazın" der. İstek `null` değil ayrı bir "boşalt" işareti taşır.

## 7. Ekran

- Tablonun üstünde, "Excel yükle"nin yanında "Excel'e aktar". Telefonda çizilmez ("Excel yükle" gibi).
- Küçük pencere: kaç kaydın aktarılacağı, süzgeç varsa bunun söylenmesi, sütun seçimi, "Aktar". Sonra ilerleme ve vazgeçme; bitince dosya iner.
- Yükleme ekranında kendi dosyamız tanınınca: "Bu dosya 2 Ocak'ta bu tablodan aktarılmış. 12 satırda 15 hücre değiştirilmiş."

## 8. Sözleşme (6-6a ile 6-6b arasında)

Tipler `libs/engine/src/records/export/contract.ts` dosyasındadır; ekran onları `apps/web/src/api/` altındaki şemayla okur.

```ts
type ExportAsked = Pick<ListRequest, 'view' | 'saved' | 'filter' | 'search' | 'sort' | 'columns'>
type ExportIds =
  | { ok: true; ids: readonly string[]; fileMark: string; stamp: string }
  | { ok: false; code: 'too_many'; count: number; max: number }
interface ExportRowsAsked { ids: readonly string[]; columns: readonly string[] } // en çok 200 ve 200
interface ExportRow extends Omit<ReadRecord, 'version' | 'can' | 'doubts' | 'approved'> {
  mark: string
  cellKey: string
} // `closed` ve `texts` kalır
interface ExportRows { rows: readonly ExportRow[]; stamp: string } // olmayan kayıt cevapta yok
interface OpenMarks { fileMark: string; marks: readonly string[] } // en çok 400
interface OpenedMarks {
  paths: readonly (string | null)[] // dosyanın sırasıyla; null: kişiye kapalı
  rows: readonly (readonly (string | null)[] | null)[] // işaret başına alan anahtarları; null: tanınmadı
}
```

Görünümün cevabına `exports: { columns: readonly string[] } | null` eklenir: aktarılabilen yollar, görünümün sırasıyla; `null` ise düğme çizilmez. Ekran kişisel düzeni bunun üstüne uygular.

### 8a. Karşılaştırmanın sözleşmesi (6-6c1 ile 6-6c2 arasında)

Tipler `libs/engine/src/records/import/contract.ts` içindedir; rota bugünküdür (`POST /records/:type/import/compare`). `own` taşımayan satırın cevabı değişmez.

```ts
// istekte satır başına, isteğe bağlı
interface OwnRow {
  mark: string // dosyadaki haliyle; ekran açamamış olsa da gider
  touched: readonly string[] // dokunulmuş yollar; işareti tanınmayan satırda bütün yollar
  clears?: readonly string[] // `touched` içinden, değeri dosyada silinenler; `cells` içinde bulunmaz (§6)
  answer?: { do: 'renumber' } | { do: 'new' } | { do: 'other'; id: string } // `moved` sorusunun cevabı
}
// cevapta
is: 'moved' // id, version, key: işaretin kaydı, bugünkü haliyle
  canRenumber: boolean; canOpen: boolean
  holders: { id; version; key }[] // yazılan numaranın bugünkü, kişinin gördüğü sahibi
lost?: true // her cevapta olabilir: işaret tanınmadı; gerisi numaraya göre verilen olağan cevaptır
takenOut?: { path; links: { id; key }[] }[] // çoklu bağdan çıkarılmış, yerinde kalan numaralar ("same" ile de gelir)
cells[].changedSince: true; cells[].sinceUnknown?: true // aktarıldıktan sonra değişmiş; değişmediği bilinmiyor
clears?: { path; now; changedSince; sinceUnknown?; isAgain?; approval; waited?; isOfRule? }[] // "differs" ile: dosyada silinmiş, programda duran değer
notCleared?: { path; why }[] // her cevapta olabilir: number, required, party, loaded, hidden, no_right
// yazma parçasında, yalnız `op: 'update'` satırında
clears?: readonly string[]
```

- **Ekranın göndereceği:** dokunulmuş satırın bütün dolu hücreleri, dokunulmamışlar da (yeni kayıt onlarla açılır). Yazarken yalnız cevabın söylediği hücreler gider; var olan kayıtta dokunulmamış hücre cevapta hiç yoktur.
- **`moved`:** hiçbir şey işaretli gelmez. Kişi seçince aynı satır `answer` ile yeniden sorulur ve olağan cevabı alır (`differs`, `new`, `same` ...). Seçim artık geçerli değilse yine `moved` gelir. `holders` doluyken `canRenumber` ile `canOpen` hep `false`'tur. `new` cevabından sonra `similar` sorusu olağan yoldan (`as`) sorulur.
- **Dokunulan parçaya dayanan parça** (izometri değişti, spool'un adı aynı): sunucu onu kendisi yeni izometride adıyla arar ve `cells` içinde verir. Ekran onu `touched` içinde de gönderebilir; cevap aynıdır. Yeni izometride o spool yoksa satır `refused` (`key_text`, `fields` içinde spool `link_not_found`) gelir ve olağan satır gibi "programda olmayanlar"dan açılabilir. Bu iki hücre birlikte yazılır: biri işaretsiz bırakılırsa yazıcı satırı reddeder.
- **`canRenumber: false` ve `kept` dolu:** yazıcı reddederdi. `kept` eski izometride kalacak bağı söyler (`path` ve bugünkü adı: dosyada boş olan spool, tamiri olduğu kaynak). Kişiye söylenemeyen bir bağ ya da bu kayda bağlı başka bir kayıt engelse `path` dokunulan parçanın kendisidir. `kept` boşsa neden `holders`, yetki ya da boşaltılan numaradır.
- **Yalnız harf büyüklüğü değişen numara** (W01 yerine w01) yazılmaz, `kept` içinde söylenir; `same` ile de gelir.
- **`takenOut`** hücrede tanınmayan bir numara varken de gelir; hücrenin kendisi `kept` içindedir.
- **`lost`:** satır işaretsiz gelir; ayrı bir cevap istemez. Numara yalnız bugünkü numaralarda aranır, eskilerde aranmaz.
- **İşaretsiz gelecek hücre:** `changedSince` olan her hücre. `sinceUnknown` yalnız söylenecek sözü değiştirir.
- **Boşaltma** (6-6d): silinen değer `null` ile değil `clears` ile söylenir. `touched` dışındaki ya da `cells` içinde de bulunan yol isteği geçersiz kılar. Programda da boşsa cevapta yoktur; `clears` içindeki hiçbir şey işaretli gelmez. Parçada `clears`, kaynağı (`file_source`) olmayan yüklemede ya da boşaltılamayan yerde satırı reddeder.
- **Ekranın kendisinin söyleyeceği:** yüklenmeyen sütun, kesilmiş metin.
- İkinci girişin (`then`) satırı `own` taşımaz: işaret ilk türündür.
- Aynı izin dosyada kaç satırda olduğunu, numarası değiştirilmemiş kopyayı ve karışmış sütunu ekran bulur.

## 9. Hız

30.000 kayıt ve bütün sütunlar hedefi 60 saniye, 100.000 kayıt 4 dakikadır; arada ekran donmaz. Ölçülmeden söz verilmez. Dokunulmamış dosyanın karşılaştırılması sunucuya gitmediği için okuma süresi kadardır.

## Parçalar

| Parça | Ne | Denetim |
| --- | --- | --- |
| 6-6a | Sunucu: `export` izniyle liste ve satır rotaları, şifreli işaret, görünüm cevabında düğme bilgisi | Sıkı |
| 6-6b | Dosya, iz, özet, düğme ve pencere (ilk denenen hal: dosya iner, olağan yolla da yüklenir) | Ekran |
| 6-6c | Geri yükleme: tanıma, dokunulmamışı ayırma, kimlik ve "arada değişmiş" | Sıkı |
| 6-6d | Boşaltılan hücreler | Sıkı |
| 6-6e | Aynı dosyanın ikinci yüklemesi (252) | Sıkı |

## 6-6a'nın notları (sunucu)

- Motor: `records/export/` (`contract.ts` sözleşme, `rows.ts` satırlar ve son `seq`, `seen.ts` geri gelen dosyada hangi alanın anahtarı verilir). Kimlikleri `listIds` verir; liste, okuma, bağ ve kişi adları iznin kendi eylemiyle sorulur. Uçlar `apps/api/src/records/export-routes.ts`, işaret `export-marks.ts`.
- **Anahtar:** `cellKey` 16 bayttır. Alanın anahtarı `HMAC-SHA256(cellKey'in baytları, yolun UTF-8'i)` çıktısının ilk 16 baytıdır; ikisi de dolgusuz base64url, 22 harf. Deneme değerleri sözleşmede, `FIELD_KEY_VECTORS`.
- `fileMark` 1024 baytın katına doldurulur: silinmiş sütunun adı boydan da okunmasın. Dosyanın işareti tanınmazsa `paths` boştur, bütün satırlar `null`'dır.
- `too_many` bir hata değildir: 200 ile `{ ok: false, code, count, max }` döner. Öteki retler listeninkiyle aynıdır; görünümün koşulu sorulamıyorsa `unknown_field` (yolsuz).
- `export/open` yalnız okuduğu için kapıdan `read` ile geçer, `import` iznini işleyici sorar (yüklemenin karşılaştırması gibi).
- **Anahtar yalnız bütün görülen değere verilir:** hücrede kişiye kapalı bir bağ, başka firmanın kişisi ya da kapalı bir iç alan varsa anahtar `null`'dır. Yoksa ana firmanın dosyasındaki WPS numarası denenerek bulunurdu.
- Aynı kişinin aktarmayan rolü bağlı bir kaydı görüyorsa dosyada onun yalnız numarası yazar (karar 0014 §9); alanları yazmaz.
- **Bilinen sınır:** anahtar, hücrenin bugünkü görünürlüğüne göre verilir. Bir bağ, bir kişi alanı ya da `updated_by` aktarmadan sonra değiştiyse ve yenisi kişiye açıksa, dosyadaki eski değer ona o gün kapalı olsa da denenebilir (okunamaz, tahmin gerekir). Değişikliği kişinin kendi yazması da yapabilir: kaydı son değiştiren o olunca `updated_by`'ın anahtarı ona açılır.

## 6-6b'nin notları

- Kod `apps/web/src/export/`: `plan.ts` (sütunlar), `cells.ts` (değerin yazımı), `sheet.ts` (dosya), `row-mark.ts` ve `hmac.ts` (özet), `own-sheet.ts` (dosyayı tanıma), `run.ts` (istekler), `port.ts` ve `worker.ts`. Düğme `modules/use-export.tsx`.
- A1: `qualitek:1;proje;tür;görünüm;dil;gün`. Gün, §7'deki "2 Ocak'ta aktarılmış" sözü içindir. A3'te "Qualitek", A2'de yalnız `fileMark` yazar; özetler o listenin sırasındadır. İz hücresi `mark`, boşluk, sütun başına 5 harftir.
- Özete giren söz `saidBy`dır: türün harfi ve değer (`s` metin, `n` sayı, `d` gün, `e` boş, `c` kapalı, `k` kesilmiş). Değiştirilirse eski dosyaların her hücresi dokunulmuş görünür.
- Numarası aynı satırdaki başka bir numara sütununa dayanan bağ kısa yazılır (ISO-1'in yanında SP-01), ötekiler tam numarayla. Adı başka bir seçenekle aynı olan seçenek kimliğiyle yazılır.
- "Ekranda gördüğüm sütunlar" katlı grubun yalnız görünen sütunlarını sayar.
- Grubu olmayan sütunun adı okunurken iki satıra birleşmiş sayılır; yoksa solundaki grubun altında sanılıyordu.
- Kapalı yazısı numara sütununda boş değil hatalı hücre sayılır: boş sayılsaydı numara üstteki satırdan dolardı.
- **Sütunların yeri (§5'in ilk paragrafı) 6-6c'den buraya alındı.** Proje ve tür A1'dekiyle aynıysa sütunlar yoldan eşlenir (`mapByPaths`, `import/mapping.ts`); başka projenin ya da türün dosyası şimdilik olağan dosyadır, uyarı ve ret 6-6c'dedir. "Sütunlar" adımı görünür, cevap beklemez. Yüklenmeyen sütunlar "Yazılmasın" gelir ve sayılır. Aynı yol iki sütundaysa ikisi de, kişinin eklediği sütunun başlığı yeri dolu bir sütunu gösteriyorsa o sütun sorulur. Saklanan eşlemeler bu dosyada ne okunur ne yazılır.
- Gerçek Excel'de denendi (uydurma 300 satır): açılır, süzgeçten sıralama gizli A sütununu da taşır, kaydedilen dosyada hiçbir hücre değişmiş görünmez.
- Hız (Node'da, yalnız dosyanın yazılması): 20.000 satır x 60 sütun 19 sn; 100.000 satır için kabaca 1,5 dakika beklenir, ölçülmedi.

## 6-6c1'in notları (geri yüklemenin sunucusu)

- Dosyalar: `records/import/compare-own.ts` (işaretten kayıt, satırın iki okunuşu), `compare-moved.ts` (satır hangi kayıttır), `compare-after.ts` (aktarıldıktan sonra ne değişmiş). İşareti `CompareParts.openMark` açar; api onu `export-marks.ts` ile bağlar.
- **Numarasına dokunulan satır iki kez okunur:** bir kez kaydının değişikliği olarak (yalnız dokunulmuş hücreler, yanında kaydın bugünkü bağları), bir kez dosyanın gösterdiği satır olarak (yeni kayıt için). `holders` iki okunuşun numarasıyla da aranır; ikisi yalnız kayıt arada taşındıysa ayrılır.
- **Yeni kayıtta dokunulmamış bağ adıyla değil, aktarma anında gösterdiği kayıtla açılır** (geçmişten). ISO-1 adı arada başka izometriye geçtiyse kopya yanlış yere açılmaz. O kayıt artık yoksa ya da görünmüyorsa yazı metin olarak kalır; numaranın parçasıysa kayıt açılamaz. Dayandığı bağa dokunulduysa (izometri değişti, spool aynı) yazıldığı gibi aranır.
- **Var olan kayıtta** izometri değiştirilip spool'a dokunulmadıysa spool yeni izometride dosyadaki adıyla aranır (`followsOf`, genel kural `narrowedBy`). Yazılan izometri kaydın bugünkü izometrisiyse spool'a dokunulmaz. Yazıcının reddedeceğini önceden yalnız `compare-fits.ts` söyler; kuralı yazıcının `mismatches` ve `readBeside` işlevlerindendir. Aynı dosyada birlikte taşınan kaynak ile tamiri ayrı ayrı sorulduğu için ikisi de engelli görünür.
- "Bilinmiyor" üç yerdedir: yerdeki değişiklik kişinin görmediği bir bağsa, işaret tanınmadıysa, `other` ile başka kayıt seçildiyse (dosya onu hiç göstermedi).
- Sürdürülen yüklemenin kendi yazdığı "sonradan değişmiş" sayılmaz. Yarım kalan yüklemede açılmış kopya yeniden sorulur ve `holders` içinde gelir.

## 6-6c2'nin notları (geri yüklemenin ekranı)

- Kod `apps/web/src/import/`: `own-work.ts` (Worker: dokunulmuş hücre, kopyalar, karışmış sütun, özet sayıları), `OwnPart.tsx` (listeler), `session.ts` içinde `openMarked` (işaretler 400'er açılır). İşaretler açılamazsa dosya okunmaz: bilinmeden sürseydi her satır dokunulmuş sayılırdı.
- Yeni gruplar `renumbered`, `copied`, `taken` ve `lost`tur; cevaplanmayan satır yazılmaz ve "Yazılmayanlar" dosyasına girer. Kopyada "numarası değişti" seçeneği yoktur.
- Numaradaki bağa (izometri) dokunulunca ona dayanan kısa bağ da (spool) dokunulmuş sayılır ve yeni izometride aranır.
- **Kesilmiş metin:** özeti artık yalnız "kesilmiş" der, kalan metni katmaz (`saidBy`). Kişi metni kısaltsa da hücre tanınır, yüklenmez ve "Yazılmayanlar"da nedeniyle durur; kopyadan açılan kayda da yarım metin girmez. Hâlâ sınır boyundaki metne dokunulup dokunulmadığı bilinemez; bu yüzden bütün kesilmiş hücrelerin sayısı özette hep söylenir.
- "Size sorulan hücreler" üç nedeni satır satır yazar: aktarıldıktan sonra değişmiş, değişip değişmediği bilinmiyor, dosyada dokunulup dokunulmadığı bilinmiyor.
- Karışmış sütunda boşaltılan hücrenin eski değeri bilinmez, yer değiştirmiş olabileceği varsayılır: fazla sorabilir, eksik sormaz.
- Kişinin yazamadığı sütun (proje yöneticisinde NDT oranı) kopyadan açılan kayda da girmez; değeri programın kuralı verir.
- **İzsiz satır** (gizli sütun olmadan yapıştırılan) numarasıyla eşleşir. Numarası dosyadaki başka bir satırınkiyle aynıysa, o satıra dokunulmamış olsa da, hücreler karşılaştırılır: farklıysa ikisi de yazılmaz (`key_twice`), aynıysa biri atlanır. Bu yüzden numarası uyabilecek dokunulmamış satırlar da okunur ve sorulur (`isQuiet`); ekranda ayrıca söylenmezler. Eklenen satırların sayısı özette yazar.
- **Programda olmayan izometriye geçen ya da kopyalanan satır:** açılacak izometri ve spool, satırın ne olduğu sorulurken de listede kalır; firma gibi değerlerini satırın bütün hücrelerinden alır (`#shown`).
- **Numarası değişemeyen satırın nedeni** ayrı sütundadır: uymayan bağ, ona bağlı kayıt, dosyada boşaltılan kısım ya da yetki. Toplu düğme yalnız yapılabilenleri sayar ve onlara uygulanır.
- Kopyadan açılan kayda geçmeyen sütunlar (kişinin yazamadığı) karşılaştırmada adıyla söylenir; hesaplanan ve bağlı kayıttan gelen sütunlar sayılmaz.
- Aynı welder'ın ikinci sertifikası: aynı izli ve aynı numaralı satırlar tek numara sayılır, sertifikalar yazılan satıra bağlanır.
- Hız (`node src/import/test-own-speed.ts`, `apps/web` içinde, ağ hariç): 30.000 satır, 60 sütun, 50 dokunulmuş satır 9,5 sn; bunun 8,8 sn'si özetlerdir, en uzun parça 0,15 sn. İşaretler 75 istekte açılır.

## 6-6e'nin notları (aynı dosyanın ikinci yüklemesi)

- **Kaynak:** `export/open` cevabındaki `source`, `fileMark`'ın gizli anahtarlı 22 harflik özetidir; `fileMark` saklanmaz. Ekran onu yükleme açarken ve her karşılaştırmada `fileSource` olarak geri yollar. Yetki vermez: yanlış bir kaynak yalnız gönderenin kendi uyarılarını değiştirir. Kaynağı olmayan istek önceki gibidir.
- **`again`** (`export/open`): işaret başına, `seq`'ten sonra bu dosyanın değiştirdiği yollar; yalnız kişinin bütünüyle gördüğü değer ve kendisine söylenen bağ için. Dosya hiç yüklenmemişse cevapta yoktur. Ekran aynı yolları `own.again` ile geri söyler, işaretsiz gelme nedenini sunucu verir (`isAgain`).
- **Kod:** hangi işlemlerin bu dosyadan olduğunu yalnız `records/import/file-uploads.ts` söyler; `compare-after.ts` bir yerdeki yazılıp geri alınmış değişikliği yok sayar. Böylece geri alınan yükleme, kendisinden önce başkasının yazdığı değeri gizlemez.
- **Eski numara:** bu dosya W05'i W05A yaptıysa ve dosyada yeniden W05 yazıyorsa satır yine o kayıttır, soru sorulmaz; numara işaretsiz bir fark olarak gelir. Numara artık başkasındaysa `kept` içinde söylenir, satırın gerisi yazılır.
- **Kopya** (`fromFile`): satır bu dosyanın açtığı kayda gider. Kopyayla gelen ama kişinin yazamadığı değerler (NDT oranı) yeniden söylenmez. Dosyanın doldurduğu, sonra dosyada boşaltılan hücre `clears` ile gelir (6-6d; önce `stays` idi); hangi hücrelerin boş olduğunu ekran `own.empty` ile söyler.
- Çoklu bağa bu dosyanın eklediği, sonra hücreden çıkarılan numara `takenOut` içinde söylenir.
- Kişinin dosyaya eklediği işaretsiz satır da kaynağa bakar: dosyanın açtığı ya da yazdığı kaydı sonra başkası değiştirdiyse fark işaretsiz gelir.
- Yarım kalan yüklemede açılmış kopya da artık yeniden sorulmaz (6-6c1'in son notunun yerine geçer).
- **Onay bekleyen değer** (239. kararın uygulanması): bu dosyanın yüklemelerinin istediği ve hâlâ bekleyen değer de dosyanın yazdığı yer sayılır. Taşeron 7 isteyip dosyada 4'e dönerse hücre karşılaştırılır ve öneri "Geri çekilecek öneriler" listesinde, 239'daki gibi işaretli gelir; dosyada 7 duruyorsa bekleyiş sürer. Yalnız soran tarafın kendi önerisi sayılır (`openProposals`), başka tarafınki `again` içinde de söylenmez. Dokunulmamış hücre, başka bir dosyanın ya da tablonun açtığı öneriyi geri çekmez.
- **Bilinen sınır:** programda boş olan yere istenen değer dosyada yeniden silinirse öneri bekler ve bu söylenmez; boş hücre bir şey söylemez (240).
- **İzsiz satırla birlikte** (6-6c2'nin C1 kuralı): bu dosyanın değiştirdiği kaydın ya da açtığı kopyanın numarasını taşıyan izsiz satır, değerleri farklıysa ikisini de durdurur (`key_twice`).
- **Hız:** 90.000 değişiklik ve 20.000 bekleyen öneri olan projede, istatistiksiz, 400 işaretli `export/open` en çok 0,13 saniye.
- **İki kişi:** yüklemeler `import_run.created_by` ile soran kişiye daraltılır (`uploadsOf`). Dosyayı devralan kişi, ötekinin yazdıklarını kendi değiştirdiği hücrelerde "arada değişmiş" diye işaretsiz görür; dokunmadığı hücreler karşılaştırılmaz.
- **Onaylanan değer:** kişinin bu dosyayla istediği değer başkasınca onaylanıp yazıldıysa (`grantedTo`) yeri `again` içindedir: dosya eski değere dönünce fark işaretsiz gelir. Yazan onaylayandır, bu yüzden "arada değişmiş" denir.
- **Kuralın yazdığı** (`record_change.by_engine`) değer "bu dosyayla değiştirilmiş" sayılmaz; dokunulmamış oran hücresi karşılaştırılmaz.

## 6-6d'nin notları (silinen değer)

- **Sunucu:** neyin boşaltılamayacağını ve boşaltmanın hangi değişikliğe çevrileceğini yalnız `records/import/clears.ts` söyler (`whyNotCleared`, `withCleared`); karşılaştırma ile parça ikisi de onu sorar. Yazıcı aynıdır, geri alma ve geçmiş olağan yoldan gelir.
- Yerde bekleyen bir öneri varsa boşaltma onun yerine geçer (`GivenValue.isCleared`); olağan boş hücre eskisi gibi hiçbir şey demez (240). Yalnız kırmızı metni boşaltmak bekleyen öneriye dokunmaz.
- `isOfRule`: alanı bir kural yazıyor; ekran "istenmiyorsa 0 yazın" der.
- **Ekran:** silinen hücreyi `own-work.ts` bulur (`#clears`, `isCleared`) ve `own.clears` ile gönderir; numaranın parçası gönderilmez, düzeltme önerisiyle değer taşınan hücre silinmiş sayılmaz. Liste `OwnPart.tsx` içinde `ClearedValues`tır: alan, programdaki değer, not (arada değişmiş, onaya gider, kuralın alanı).
- **İşaret:** bir değeri yalnız kendi işareti siler. Satırın, sütunun ya da başka bir grubun toplu işareti ona uymaz (`#isCellTicked`). Başlıktaki kutu o anda listede duran değerleri tek tek işaretler; aktarıldıktan sonra değişmiş ve "yer değiştirmiş görünen" sütundaki değerleri dışarıda bırakır. Sonradan gelen ya da yeniden sorulunca başka çıkan değer işaretsizdir.
- **Birlikte karar verilen alanlarda** (VT sonucu, tarihi) silme ile değişiklik tek işarettir; içinde silme varsa işaretsiz gelir.
- **Uyarı:** bir sütunun dosyadaki bütün değerleri silinmişse ve en az 10 taneyse listede söylenir.
- **Özet:** düğme "3 kaydı yaz, 2 değeri sil" der; onaya giden silme "onaya gönder" sayısındadır. Bitişte "2 değer silindi" yazar. Başka pencerede sürdürülen yüklemede bu sayı yalnız o pencerenin sildikleridir; sunucu silinen değeri ayrıca saymaz.
- Silinemeyen değer nedeniyle "Yazılmayan hücreler" listesinde ve "Yazılmayanlar" dosyasındadır; programda da boşsa hiçbir şey söylenmez.

## Kabul ölçütleri

- **E1** `docs/05`'in beş "(6-6)" ölçütü. Birinci ölçüt ana firma ve taşeronla, her hazır yüklenebilir türde, tarayıcıda gerçek dosyayla sınanır; Excel'in dosyayı açıp kaydetmesi taklit edilir (metin `sharedStrings`, sütun biçimleri).
- **E2** `read` var `export` yok: rota 403, düğme yok. İki rolün yarımları birleşmez; rastgele rollerle dosya elle hesapla aynıdır. Görünmeyen alanın adı, sayısı ya da değeri dosyanın hiçbir baytında yoktur.
- **E3** Aktarılamayan alanla süzme ve sıralama reddedilir.
- **E4** Aktarma sürerken eklenen, silinen ve değişen kayıt: satır yinelenmez, atlanmaz; işaret değerlerle aynı andandır.
- **E5** Kopyalanmış satır, sıralanmış dosya, tek sütunu sıralanmış dosya, silinmiş ve yer değiştirmiş sütun, silinmiş 1. satır, silinmiş A sütunu: sessiz yanlış yazma 0 (rastgele dünya; bağ, welder sırası ve kırmızı metin dahil). Kopyadan açılan kayıt kaynağıyla hücre hücre aynıdır.
- **E6** Numarası sonradan değişmiş kayıt ve numarası başkasına verilmiş kayıt doğru bulunur.
- **E7** Görünmeyen, silinmiş, olmayan ve başka projenin işaretinin cevabı harfi harfine aynıdır. Dosyadaki işaret ve özetlerden değer, sayaç ya da değişiklik sayısı çıkmaz.
- **E9** Gerçek Excel'de süzgeç okuyla sıralayıp kaydetmek izleri bozmaz (elle sınanır). 100.000 satırlık dosya Excel'de kaydedildikten sonra okuyucunun sınırlarına takılmaz.
- **E8** Formül gibi başlayan metin (`=`, `+`, `-`, `@`) Excel'de metin kalır.

## Vazgeçilenler

- **Sunucuda dosya yazmak:** dosyayı saklama, silme ve indirme yetkisi gerektirirdi.
- **Gizli sayfada ilk değerler, anahtarsız özet:** §4'teki sızma.
- **Dosya için tek an:** onay sırası değildir (karar 0019 §5).
- **Alanın aktarma anındaki değerini geçmişten kurmak** (`docs/05`'in ilk tarifi): bağlı kaydın numarası ya da seçeneğin adı sonradan değişince dokunulmamış hücre de "farklı" çıkardı. Özet aynı soruyu kesin cevaplar.
- Resmî şablona aktarma (`template:`), seçili satırları aktarma (satır seçimi yok) ve aktarmanın günlüğü: `docs/bekleme-listesi.md`.
