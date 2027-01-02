# 0024: Hücreye yazma ve yeni kayıt

Durum: **tasarım denetiminin bulguları ve proje sahibinin ilk cevapları işlendi** (23 Aralık 2026; neyin değiştiği sondaki tabloda). Resimler onaylandı (24 Aralık 2026); beş soru bekliyor. İş 6, parça 6-3 (`docs/05`, karar 0021 "Parçalar"). 6-3a, 6-3b-1, 6-3b-2, 6-3c ve yeni kaydın ilk yarısı (6-3d-1) kodlandı (24 Aralık 2026); 6-3d-2'nin tasarımı §10'dadır (25 Aralık 2026), kodu yok.

## Bağlam

Kayıt tablosu (karar 0021) satırları gösterir. Bu karar tabloya yazmayı tarif eder: var olan hücreyi değiştirmek ve yeni kayıt açmak. `docs/02`, mevcut sitenin en büyük eksiğinin toplu veri girişi olduğunu söyler: en çok zaman tek tek girişte harcanıyor. Ölçü bu yüzden Excel'dir: orada elin alıştığı her tuş burada aynı işi yapmalı.

Sunucu tarafı karar 0019'dadır (rota 4 ile 10, sürüm, `requestId`, hata kodları) ve burada yinelenmez. Toplu yapıştırma, doldurma ve aralık seçimi 6-5'te, geri alma (Ctrl+Z) 6-4'te, tamir satırı 6c'dedir (karar 0022).

**Dosyalarda bulunan ve tasarımı belirleyen üç şey:**

1. **Hücrede bağlanan kaydın anahtarı yazar, aranan da odur.** Kaynakçının anahtarı proje numarasıdır (`welder_no`, "Kaynakçı no"; aday T001, geçince K-014; eski numara `key_history` ile bulunur), sütun bağın kendisidir (`welders[0]`). Arama karar 0019'un anahtar aramasıdır; tanıma ayrı bir "görünen ad" (`show`) eklenmedi.
2. **Tarayıcı, alanın kurallarını bilmiyor.** `viewDefinition` sütunun adını ve tipini verir; zorunlu mu, kaç ondalık, yazılabilir mi demez. Ham tanım da gönderilmez (karar 0014 §9). §7 bunu kapatır.
3. **Kaynak giren herkes izometri açamaz.** Hazır rollerde kaynağı proje yöneticisi, kalite mühendisi, inspektör ve inşaat mühendisi açar; izometri ve spool'u inspektör dışındaki üçü (`piping` 1.5.2; öncesinde yalnız proje yöneticisi ile inşaat mühendisi). Olmayan izometriyi kendiliğinden açmak bu yüzden olmaz (§5).

## Karar

### 1. Hücreye yazma

**Üç hal vardır:** _gezme_ (0021), _yazma_, _düzeltme_. Son ikisinin farkı ok tuşlarındadır, Excel'deki gibi.

| Nasıl başlar | Hal | İçinde ne vardır |
| --- | --- | --- |
| Bir harf ya da rakam yazmak | Yazma | Yalnız o harf; eskisinin üstüne yazılır |
| Yazarken Tab ya da Enter ile gelinen hücre | Yazma | Eski değer, tamamı seçili: yazınca silinir, yazmadan geçilirse değişmez |
| F2, Enter, çift tıklama, etkin hücreye ikinci dokunuş | Düzeltme | Eski değer, imleç sonda |

| Tuş | Yazarken | Düzeltirken |
| --- | --- | --- |
| Enter / Shift+Enter | Yazar; aşağı / yukarı iner, orada yazma sürer | Aynı |
| Tab / Shift+Tab | Yazar; sağdaki / soldaki **yazılabilir** hücreye geçer, orada yazma sürer | Aynı |
| Oklar | Yazar, o yöne geçer, gezmeye döner | İmleç metnin içinde gider |
| Esc | Vazgeçer, eski değer döner, gezmeye döner | Aynı |
| Alt+Enter | Yalnız uzun metinde satır atlar | Aynı |
| Ctrl+; | Tarih hücresinde bugün | Aynı |

Gezerken Delete ve Backspace hücreyi boşaltır.

**Ctrl+Z ve Ctrl+Y** (karar 0029): gezerken ve açık ama dokunulmamış kutuda tablodaki son yazmayı geri alır ya da yineler; dokunulmamış kutu, hücrede duran kaydedilmemiş metin silinmeden kapanır. Harf yazılmış kutuda tarayıcının metin geri almasıdır. Yazma parçası gelmemişken bekleyen harf varsa Esc gibidir. Etkin hücre hiçbirinde yer değiştirmez.

- **Tab dizisi.** Tab'larla sağa gidilip Enter'a basılınca imleç, dizinin başladığı sütunda bir alt satıra iner (Excel'in davranışı). Elli satırın aynı dört sütununu doldurmak böylece fare istemez.
- **Klavye tabloda hapsolmaz.** Tab yalnız yazma sürerken hücre değiştirir; Esc gezmeye döndürür, sonraki Tab tablodan çıkar (karar 0021 §5'in kuralı).
- Tab kilitli hücreleri atlar; gezerken oklar hiçbirini atlamaz (kilitli hücre de okunur).
- Başka yere tıklamak yazar (Excel). Pencere ya da sekme değiştirmek yazmaz: hücre açık kalır.
- **Enter artık düzeltmeyi açar.** Karar 0021 §5 Enter'ı bağlı kaydı açmak için de yazmıştı. Yazılabilen hücrede bağlı kayıt Ctrl+Enter ya da hücredeki küçük okla, yazılamayanda Enter ile açılır (İş 7 gelince).
- "Kaydet" düğmesi yoktur; bilgisayarda hücreden çıkmak yazmaktır.
- **Değişmeden bırakılan hücre hiçbir şey göndermez** ve aramaz (F2, sonra Enter).

**Yazılan, kaydındır; yerin değil.** Açık kutu, yazılmakta olan metin ve kaydedilmeyi bekleyen değer **kayıt kimliği ve sütun yoluyla** tutulur. Etkin satır zaten kimlikle anahtarlıdır ve pencereden çıksa da çizilir (6-1b); araya satır girince, tablo yenilenince ya da kaydırılınca yazı aynı kayıtta kalır.

**Değişmez kural: yazış bölünmez** (24 Aralık 2026, 6-3c'nin ikinci denetiminden sonra). Kişinin bir hücreyi seçmesinden sonraki yazışı ya bütünüyle o hücrelere gider ya da bırakıldığı andan sonra hiçbir harfi hiçbir yere gitmez.

- **A. Bırakılan yazışın devamı yoktur.** Bekleyen harfler ya da açık kutu kişinin isteği dışında bırakılınca kişi artık hiçbir hücrede değildir. Yeniden yazabilmesi için kendisi bir hücre seçer: tıklama, ok tuşu ya da "Hücreye git".
- **B. Kaybedilen hücre kendiliğinden geri gelmez.** Kayıt sonraki sayfayla geri gelse de etkin olmaz; yeri yalnız ok tuşlarının başlangıcıdır. Süzgeç ya da sıralama değişince gelmemiş satırda duran kişi hiçbir hücrede değildir; "Yenile"de yerinde kalır.
- **C. Neyin yazılmadığı söylenir ve söylenmiş kalır.** İleti yazılanı ve sütunu söyler; sonraki harfte değil, kişi yeni bir hücre seçince kalkar.
- **D. Basılan hücre geçerlidir.** Hücre basıldığı anda kaydıyla ve sütunuyla tutulur (gelmemiş satırda listedeki yeriyle); öncekinin bekleyen harfleri bırakılır ve söylenir. Bırakılana kadar el kaysa, satır yeniden çizilse ya da yeni liste gelse de seçilen o hücredir. O seçilemiyorsa kişi hiçbir hücrede değildir; önceki hücrede kalmaz.
- **E. Harf, basıldığı anda ekranda duran kayda yazılır** (25 Aralık 2026). Bir hücreye yazılan her harf, o anda orada okunan satırın kaydına bağlanır. Liste sonra kaysa da değer o kayda gider; kayıt gitmişse hiçbir yere yazılmaz ve söylenir.
  - **Satırı daha gelmemiş (gri) hücre harf almaz ve tablo tuşlara kapanır.** Harf, Enter, F2, Delete ya da Backspace basılınca "Satır yükleniyordu, yazdığınız kaydedilmedi. Esc'e basın ya da hücreyi yeniden seçin." yazar; satır gelse de o andan sonra **hiçbir tuş hiçbir şey yapmaz** (ok, Tab, Enter, Ctrl+Z dahil; tarayıcının kısayolları çalışır). Esc kişiyi reddedildiği yere, o an orada görünen kayda döndürür; bir hücreye ya da tablonun dışına basmak da hali bitirir. Yoksa bakmadan "75 ↓ 80 ↓" yazan kişinin 80'i 75'in satırına kaydolur, "75 Tab 80 Tab 85 Enter" yazan "Geri al" düğmesine basar. Satır çizilmeden basılmış ama sonra işlenen tuş da böyledir.
  - **Gri hücreye yalnız gitmek** (ok, Enter, fare) kişiyi çıkarmaz; satır gelince orada görünen kayıttadır ve yazar. Enter ile indiyse hücre kendiliğinden açılır. Hangi satırın geleceği sırasından ya da komşusundan **tahmin edilmez**.
  - **Kişi griye olağan yazışta rastlamaz:** gidiş yönündeki sayfa ve 50 satırdan yakın alttaki sayfa önceden istenir. 1,5 saniye geciken ağda, başkası satır eklerken 230 satır aralıksız dolduruldu, bir kez bile beklenmedi (`e2e/tests/cell-writing-moved.spec.ts`).

Kural her hücrede ve her yolda aynıdır: ad taşıyan hücrede (kaynakçı, izometri, WPS) yazılan metin ya bütünüyle aranır ya söylenir, yarısı aranmaz; telefonun bölmesi satırıyla birlikte kapanırsa içindeki metin listeye düşer ve sonraki harfler hiçbir yere gitmez.

Her yol bu kuraldan geçer: hücreyi bırakan tek işlev `use-active-cell.ts` içindeki `leave`, söyleyen tek işlev `use-editing.ts` içindeki `tellLost` işlevidir. Kişinin hücre seçtiği her yol `use-grid-input.ts` içindeki `letGoBefore` ile başlar: tıklama, dokunma ve oklar (`goToPlace`), "Hücreye git" ve sütuna gidiş (`request`). Basışın hangi hücreyi seçtiğine yalnız `use-grid-press.ts` karar verir. Odağı tabloya program geri verirse ("Tamam", listenin son satırı, yeniden kurulan tablo; `lead.ts`) bu bir seçim sayılmaz. Gri satırın tuşlarını ve reddin ardından gelen her tuşu, tablodan ve açık kutudan önce `use-editing.ts` içindeki `refuse` karşılar; hal `use-active-cell.ts` içinde `isRefused` olarak durur, hangi tuşun tarayıcının olduğunu `keys.ts` içindeki `isOfBrowser` söyler. Kuralı rastgele tuş, basış, sayfa, liste ve kayıt sırasıyla `grid/write/writing-random.test.tsx` (uzun koşu: `TYPING_RUNS=400`); tek tek `writing-holds.test.tsx`, `writing-everywhere.test.tsx` ve `pressing.test.tsx` sınar.

**Telefon ve tablet.** Dokunmatikte küçük hücrenin içine yazılmaz: etkin hücreye ikinci dokunuş ekranın altından bir **bölme** açar (taslak 4). Üstünde kaydın numarası ve sütunun tam adı ("W07 · Kök, 1. kaynakçı"), büyük bir kutu, altında seçenekler, önceki ve sonraki hücre okları, "Vazgeç" ve "Kaydet". Oklar Tab gibidir: yazar ve geçer. Kutunun yazısı 16 pikseldir (küçüğünde iPhone sayfayı büyütür), sayıda sayı klavyesi açılır. Aynı düzenleyiciyi kullanır, ikinci bir kod yolu yoktur.

### 2. Tip başına giriş

Metinden değere çeviren tek bir saf işlev vardır: `readCell(metin, sütun, dil, bugün)`. Dört cevap verir: **değer**, **tahmin** (yalnız seçim), **aranacak** (bağ, taraf, kişi) ya da **hata kodu**. Tahmin değer değildir; yazan yol onu ayrıca ele almadan derlenmez. 6-5'in yapıştırması da onu kullanır; ikinci bir okuyucu yazılmaz. Değer sonra motorun kendi denetiminden (`checkValue`, `libs/engine/src/records/model/`) geçer; web onu motorun saf parçasından alır, kural iki kez yazılmaz.

| Tip | Yazılan | Kurallar |
| --- | --- | --- |
| Metin | Olduğu gibi | Kırpma ve yasak karakterler motorundur |
| Uzun metin | Hücrenin üstünde açılan geniş kutu | Alt+Enter satır atlar |
| Sayı | `7,11` ve `7.11` ikisi de aynıdır | **Tek ayraç ondalıktır** (`7.11`, `0.250`). Binlik ayraç yalnız iki ayraç birlikteyse ya da aynı ayraç birden çok kez geçiyorsa anlaşılır (`1.234,5`; `1.234.567`). Tek ayraç ve ardından üç basamak (`1.250`, `12,345`) sütun üçten az basamak tutuyorsa **okunmaz, sorulur** (`ambiguous_number`): bin iki yüz elli mi, 1,25 mi bilinmez. Sütun basamak sayısı söylemiyorsa yalnız dilin binlik ayracıyla yazılan sorulur (Türkçe ekranda `1.250`; `1,375` okunur, yoksa hiç yazılamazdı). Üç basamak tutan sütunda `1.250` 1,25'tir, yalnız `12.000` sorulur: tablo on iki bini böyle gösterir. Birimi yazmak serbesttir (`6 in`, `6"`, `%10`); başka birim (`34 cm`) reddedilir ve ileti sütunun birimini söyler. Sayının içinde görünmeyen bir karakter varsa reddedilir, ucundaki temizlenir |
| Kesir (birimi `in` olan sayı) | `3/4`, `1 1/2`, `1-1/2` | Kayda ondalık geçer: 0,75 ve 1,5; hücrede de öyle görünür. İnç alanlarında üç basamak tutulur ki `3/8` (0,375) ve `1/8` (0,125) kaybolmasın (§7, S5). Sütunun basamağına sığmayan kesir (`1/16`) yuvarlanmaz, reddedilir; basamak sayısı söylenmemiş sütunda ondalığı bitmeyen (`1/3`) de. Payı paydasından büyük olan (`11/2`) da reddedilir: 1 1/2 mi, 5 1/2 mi bilinmez; ileti `1 1/2` yazılışını gösterir |
| Tarih | `23.12.2026`, `23/12/26`, `23.12`, `23122026`, `2026-12-23` | Gün her zaman öndedir, iki dilde de. Yıl yazılmazsa **bugüne en yakın** olanı alınır: ocakta yazılan `30.12` geçen yılındır, aralıkta yazılan `15.01` gelecek yılındır. "Bugün" projenin günüdür. Okuyucu, bulduğu yılla birlikte günün bugünden sonra olduğunu da söyler (`isAhead`); ileri tarih uyarısı ona ve sütunun `happened` işaretine bakar ("24 Aralık 2026'nın iki kararı") |
| Seçim | Yazdıkça süzülen liste; kısaltma ya da ad (`bw`, `alın`) | Yalnız **tam eşleşen ad, kısaltma ya da kod** değerdir. Yazılan bir seçeneğin yalnız başlangıcıysa (`kök` ile "Kök kaynağı") bu bir tahmindir: tek hücrede öneri olarak gösterilir, kişi seçer; yapıştırmada yazılmaz, sorunlu hücre olur (`withoutGuess`). Pasif seçenek çıkmaz; hücrede duran pasif değer, aynı adlı yenisi olsa da kalır. Çoklu seçimde kutular |
| Evet / hayır | Aynı liste | `e`, `h`, `1`, `0` |
| Bağ, taraf, kişi | §3 | |
| Aralık | `1-5`, `1 ile 5` | |
| Çoklu bağ (sırasız) | Kutuda seçilenler ve arama | 20'den çok bağı olan hücre burada düzenlenmez, kaydın kartında düzeltilir (karar 0032, 7b Parça T); ek alanı olan henüz hiçbir yerde değiştirilmez. `replace` değil `add` ve `remove` gönderilir |
| Dosya, fotoğraf | Yazılamaz | Durum satırı: "Dosya yükleme henüz yok" |

- Okunan değer hemen kendi biçimiyle görünür (`7.11` yazılınca hücrede "7,11 mm" durur): yanlış okuma gözden kaçmaz.
- Sayı, tarih, seçim ve bağda yalnız `-`, çoklu seçimde yalnız `;` ya da `,` yazmak "Boşaltmak için Delete" iletisi verir, sessizce silmez.
- Zorunlu hücre boşaltılamaz (`required`).

### 3. Bağ hücresi: kaynakçı, izometri, WPS

Hücreye yazılan metin değil, bağlanan kaydın kendisidir: kaynakçının numarası sonradan düzeltilirse bütün kaynaklarda düzelir. Ötesini okuyan sütun (`iso.revision`) yalnız okunur. Hücrede bağlanan kaydın anahtarı yazar; dolu bir sıra boş görünmez.

**Enter, yazılanı arar; listeden kendiliğinden seçmez** (taslak 1). Bağ, taraf ve kişi hücresinde listede vurgulu satır **yoktur**:

| Kişi | Ne olur |
| --- | --- |
| Numarayı yazar, Enter ya da Tab'a basar | Yazılan **metin** `resolve` ile aranır. Listenin gelip gelmediği sonucu değiştirmez |
| Aşağı okla ya da dokunarak listeden birini seçer | O kayıt yazılır |

Vurgulu ilk satır Enter ile yazılsaydı "K-01" yazan kişi, liste yetişmişse K-014'ü, yetişmemişse K-01'i bağlardı.

**Liste** 200 ms durunca istenir; eski aramanın cevabı atılır. Her satırda ad, tanımdaki `describe` alanları (kaynakçıda ad, firma, durum) durur. `describe`, kayıt türüne eklenen tek yeni özelliktir ("en çok üç alan"). Kişi hedef türü yalnız bağdan görüyorsa (karar 0014 §4) ya da alan ona kapalıysa listede yalnız anahtar yazar ve öteki alanla aranmaz.

**Listeyi beklemeden geçmek serbesttir.** Hücrede yazılan metin durur, arkada aranır:

| Bulunan | Ne olur |
| --- | --- |
| Bir kayıt | Yazılır |
| Yok | Hücre hatalı: "Bu numarada kaynakçı yok ya da size açık değil." Görünmeyen ile olmayan aynı cevabı alır |
| Başka izometrinin spool'u: numaranın tamamı yazılmış, izometrisi satırdakinden başka (`elsewhere`) | Hücre hatalı, değer yazılmaz: "ISO-01001/SP-01 başka bir izometride." Yalnız kişinin gördüğü kayıt için söylenir |
| Birden çok (iki firmanın aynı numaralı WPS'i, 62. karar) | Program seçmez. Kişi hâlâ hücredeyse liste açılır; geçtiyse hücre "2 WPS var, seçin" diye bekler. O sütunda son seçilen, listenin başında durur |

Kaynakçıda proje numarası tek kişiye aittir (proje sahibi, 23 Aralık 2026). Yazılan metin bir kişinin proje numarası, başka birinin firma numarası olabilir; o zaman iki kişi de gösterilir, program seçmez (karar 0025).

- **Ayrılmış ve aday kaynakçı.** Kural karar 0025'tedir, burada yalnız söylenişi vardır. Aday kaynakçı (T001) kaynağa yazılamaz (proje sahibi, 23 Aralık 2026): hücre **reddedilir**, "T001 aday kaynakçı: proje numarası verilmeden kaynağa yazılamaz." Aday, seçim listesinde hiç çıkmaz; numarası yazılırsa neden reddedildiği söylenir. Geçici numaralı atölye kaynakçısı (A/014) aday değildir, yazılır. Ayrılmış kaynakçı listede "Ayrıldı 12.11.2026" etiketiyle durur ve yazılabilir; kaynak tarihi ayrıldığı günden sonraysa hücre **reddedilir**: "K-011 12.11.2026'da ayrıldı, kaynak tarihi 15.11.2026."
  - Hata, **son yazılan** hücrede çıkar: önce kaynakçı sonra tarih yazıldıysa tarihte. Yeni satırda ikisi birden gittiği için ikisi de işaretlenir.
  - Kaynak tarihi boşken ayrılmış kaynakçı yazılır; tarih yazılınca sorulur.
  - 0025'in hatası alanın yerini, kodu ve iletideki değerleri (numara, gün) taşımalıdır; gün kişiye kapalıysa yalnız "bu kaynakçı kaynak tarihinde çalışmıyordu" yazar.
- **Yetkinlik (yeterlilik belgesi, WPS'e uygunluk) burada denetlenmez.** O kurallar muayeneye gönderirken çalışır ve Faz 2'dedir.
- **Satırın öteki bağı süzer:** spool listesi, satırdaki izometrinin spool'larını getirir. Motor bunu tanımdan bilir (karar 0019 §3, yinelenen baş). İstek `with` taşır; bugün yalnız `resolve` içindedir, listeye de eklenir.
- **Bağlı arama bekler:** izometri hücresi aranırken ya da kaydedilirken spool'a yazılan metin, izometrinin sonucunu bekler; izometri reddedilirse o da bekler. Yoksa eski izometrinin SP-01'i bağlanırdı.
- **Kapalı sıra** (`hiddenSlots`): kişinin görmediği bir kaynakçı duruyordur; hücre "Kapalı" yazar ve kilitlidir.

**İzometri ile spool uyuşmalıdır; kuralı sunucu koyar** (`link_mismatch`, §7). Yalnız ekran sorsaydı yapıştırma, Excel, geri alma ve spool'un kendi izometrisinin değişmesi yakalanmazdı. Ekran bu koddan soru üretir: "SP-01, ISO-1001'indir. Spool boşaltılsın mı?" (Boşalt / Vazgeç); ikisi tek istekte yazılır.

**WPS'in sahibi.** Sahip sütunu boş gelir. Ana yüklenici seçilince liste "Bu belgeyi bütün taşeronlar görecek" yazar; var olan belgenin sahibi ona çevrilirken onay istenir (karar 0020 §3, `docs/05`). Ekran bunu tanımdaki `party_access.shared` yazımından öğrenir (`write.shares`, §7), WPS adını bilmez.

### 4. Kaydetme

**Hücre başına, hemen.** Hücreden çıkınca o hücrenin değişikliği tek istekle gider (rota 8, tek alan) ve tek işlem olur. Satır başına kaydetme seçilmedi: Ctrl+Z hücre hücre geri almalı, bağlantı kopunca kaybedilecek şey bir hücre olmalı, başkasıyla çakışma da alan düzeyinde kalmalı.

#### Bekleyen değer

Her bekleyen değer şunları taşır: kayıt kimliği, sütun, kişinin yazdığı metin, çevrilmiş değer ve **`base`: yazmaya başladığı andaki değer**. Açık kutu da kendi `base` değerini açılırken alır.

**Göndermeden önce karşılaştırılır.** Bellekteki satırın o alanı `base` ile aynı değilse istek gitmez, "başkası değiştirdi" sorusu çıkar. İstekteki `version`, bu karşılaştırmanın yapıldığı satırın sürümüdür. Yalnız sunucunun 409 cevabına güvenmek yetmez: bağlantı yokken yazan kişinin tablosu bağlantı gelince yenilenir, kuyruk yeni sürümle gider ve başkasının WPS-03'ü sorulmadan silinirdi.

- Aynı hücreye art arda yazılınca ikincinin `base` değeri, benim ilk yazdığımdır.
- Tekrar cevabı (`replayed`) satırın bugünkü değerlerini de getirir (§7); sıradaki değer onunla karşılaştırılır.
- Yetki ya da tanım değişip görüş damgası değişince (karar 0021 §3) ekrana giden her okunmuş değer atılır: satırlar, "WPS-03 yaptı" iletisi, uyarılar, bağın adı, numarayı taşıyan öteki kaydın adı. Değişiklikten önce istenmiş bir cevap sonra gelirse o da gösterilmez: sütun kişiye kapanmış olabilir. **`base` atılmaz**, yalnız bellekte ve sekme deposunda durur ve hiçbir yerde gösterilmez: atılsaydı başkasının değeri yeni `base` olur, üstüne sorulmadan yazılırdı.

#### Kuyruk

(`write-store.ts`, React bilmez; tablonun üstünde, projenin düzeyinde yaşar: başka modüle geçince yazma sürer.)

- Bir kaydın istekleri **sıraya girer**; farklı kayıtlar aynı anda en çok **iki** istekle gider. Sunucunun kişi başına sınırı üçtür (karar 0019 §1), ikinci sekmeye yer kalır.
- **Anahtarı değiştiren istek tek başına gider** (`write.key`, §7): önündekiler biter, o biter, sonra ötekiler. Yoksa W07'yi W07A yapıp hemen yeni W07 açan kişi haksız `key_taken` alırdı.
- **Yola çıkmış isteğin gövdesi donar.** Her isteğin kendi `requestId` değeri vardır ve yinelenince aynı gövdeyle, aynı kimlikle gider. Sonucu öğrenilmeden yerine başka değer konmaz: sonraki değer arkasına, yeni kimlikle eklenir (açılması beklenen kayıtta güncelleme olarak). Aynı kimlikle başka değer gönderilseydi sunucu ilkinin cevabını verir, ikincisi sessizce kaybolurdu. "Yola çıktı" bilgisi sekme deposuna **göndermeden önce** yazılır. Yola çıkmamış değerin yerine yenisi geçer.
- Farklı hücreler **birleştirilmez**; birleştirilseydi Ctrl+Z ikisini birden geri alırdı.
- Her yazmanın `operationId` değeri saklanır: 6-4'ün Ctrl+Z'si ona dayanır.
- 20 saniyede cevap gelmezse istek bırakılır ve aynı kimlikle yinelenir.
- Aramalar (`resolve`) seçenek kutusunun payını kullanır (karar 0021 §3) ve aynı sütununkiler tek istekte toplanır.

#### Okuma yazmayı ezmez, liste kaymaz

- Satırlar `version` ile birleşir: küçük sürüm ekrandakinin üstüne yazılmaz. **Eşit sürümde sonra istenen cevap geçerlidir**: izometrinin numarası, bağdan okunan değer ve atama kaydın sürümünü artırmaz. Bekleyen değer her zaman okunanın üstünde çizilir.
- **Yazma satırı yerinden oynatmaz.** Tarihi değişen satır, tarihe göre sıralı listede de "tarihi boş olanlar" süzgecinde de olduğu yerde kalır (Excel süzgeci gibi).
- **Yazma sürerken ve bekleyen varken yeni sıra uygulanmaz.** Arka plandaki tazeleme satırların değerini günceller, yerini değiştirmez; durum satırı "Liste değişti" ve "Yenile" yazar. Yoksa Enter, kâğıttaki sıradakinden başka kaynağa inerdi.
- **Süzgeçten düşen satırlar sonraki sayfayı kaydırmaz.** "Tarihi boş olanlar"da elli tarih girilince sunucudaki liste elli satır kısalır; 100. satırdan istenen sayfa elli kaynağı atlardı ve kişi hepsini bitirdiğini sanırdı. Geriden istenir, bilinen kimlikler düşülür, sayfa ilk yeni satırlarla dolar. **Cevap ancak ekrandaki komşu satırlardan birini taşıyorsa kabul edilir;** taşımıyorsa daha geriden ya da ileriden yeniden sorulur. Hiç eklenemiyorsa "satırlar yüklenemedi" denir, arada boşluk bırakılmaz. Liste, kaç satır yazılmış olursa olsun kendiliğinden yenilenmez. Karar 0021'in "aynı kayıt iki sayfada gelirse eski sayfa atılır" kuralı kişinin değiştirdiği satırlarda geçmez.
- Kişi yazdığı kaydı artık göremiyorsa (`record: null`) satır soluklaşır, "Bu kayıt artık size açık değil" yazar ve yenileyince kalkar.

#### Hücrenin halleri

| Hal | Görünüş | Durum satırı | Ekran okuyucu |
| --- | --- | --- | --- |
| Kaydediliyor | Yazılan değer hemen görünür; 400 ms'yi geçerse solda mavi çizgi | "1 hücre kaydediliyor" | Söylenmez |
| Kaydedildi | Olağan hücre | "Kaydedildi 12.41" | Söylenmez |
| Bağlantı yok, bekliyor | Solda kahverengi çizgi, soluk sarı zemin | "Bağlantı yok: 1 hücre bekliyor, gelince kendiliğinden kaydedilir" | Bir kez söylenir |
| Reddedildi | Kırmızı kenar ve köşe, **yazılan metin durur** | "3 hücre kaydedilmedi" (düğme) | Hemen söylenir; hücre `aria-invalid`, neden `aria-describedby` |
| Uyarı (yazıldı) | Kahverengi köşe | Hücredeyken nedeni | Hücreye gelince |
| Başkası değiştirdi | Reddedilen gibi | Aynı liste | Aynı |

- **Hata nerede yazar:** hücre etkinken altında küçük kutuda (taslak 2): ne yanlış, örnek doğru yazım, duran eski değer. Etkin değilken köşesi kalır. Durum satırındaki düğme bütün kaydedilmeyenleri listeler: kayıt, sütun, yazılan, neden, "Hücreye git" ve "Vazgeç". Süzgeç değişip satır listeden düşse de hatalı hücre bu listede durur.
- Biçim hatası istek göndermeden, hücreden çıkarken görünür. Hata kişiyi hücrede tutmaz: elli satır giren kişi durmaz, sonra döner. Hatalı hücreye dönünce yazdığı metin düzeltmeye açılır.
- İletiler koddan üretilir; bütün kodların iki dilde cümlesi vardır, eksik kod derlenmez. Kapalı alanın adı geçmez.

#### Hangi cevapta ne olur

| Cevap | Ne olur |
| --- | --- |
| Cevap yok, 20 saniye aşıldı, 500, 502, 504 | Aynı istek 1, 2, 4 saniye sonra, ardından 15 saniyede bir ve tarayıcı "bağlandım" deyince yinelenir. 500 beşinci kez gelirse listeye düşer: "Sunucuda bir hata oldu" ve "Yeniden dene" |
| 503 `service_busy` | `Retry-After` kadar beklenir, aynı istek; sınırsız |
| 401 | Kuyruk durur, giriş sayfası açılır; aynı kişi girince sürer |
| 409 `person_changed` | Kuyruk durur (aşağıda) |
| 409 `version_conflict` | Aşağıdaki kural |
| 400 `validation_failed`, 403 `field_read_only`, `party_not_allowed`; 409 `key_taken`, `link_mismatch`, 0025'in kodu | Hücre reddedilir, nedeni yazar; kaydın sıradaki istekleri sürer |
| 403 `forbidden`, 404 `not_found`, 409 `record_deleted` | Kaydın bütün bekleyenleri listeye düşer: 403'te "Bu işlem için yetkiniz yok.", ötekilerde "Bu kayıt silinmiş ya da size kapanmış." Gidecek hücre yoktur: yalnız "Metni kopyala" ve "Vazgeç" |
| 409 `project_archived`, `type_not_ready`, `setup_pending` | Kuyruk durur, tablonun üstünde neden yazar; metinler durur |
| 413, 400 `invalid_request`, `id_taken` | Listeye düşer, "Programda bir hata oldu" yazar ve günlüğe bildirilir; yinelenmez |

Reddedilen istek kaydın sırasını tıkamaz. Açılması reddedilen yeni kaydın ardındaki güncellemeleri taslak satırın hücrelerine döner.

#### Kimin adına

**Çerez bütün sekmelerde ortaktır, kuyruk sekmeye özeldir.** Bir sekmede bekleyen yazma varken ötekinde başkası giriş yaparsa kuyruk onun adıyla yazar, geçmişe yanlış kişi düşerdi. Bu yüzden her yazma isteği **kimin adına** olduğunu söyler (`person`, §7); sunucu oturumdaki kişiyle karşılaştırır, tutmazsa hiçbir şey yazmaz ve 409 `person_changed` döner. Değer yetki vermez, yalnız uyuşmazlığı yakalar. Karşılaştırma **proje açılmadan önce** yapılır (`same-person.ts`): sonraki kişi projede yoksa 404 dönerdi ve ekran ilk kişinin yazdıkları için "kayıt silinmiş" derdi.

O sekme artık tabloyu göstermez: "Bu sekme kapanan bir oturuma ait. Kaydedilmemiş 3 hücre var." ve iki düğme: "Yeniden giriş yap", "Kaydedilmeyenleri bırak". Hücrelerin içeriği yazmaz: karşısındaki kişi başkası olabilir.

#### Yazılan nerede durur

Kuyruk ve kaydedilmemiş yeni satırlar sekmenin deposunda da (`sessionStorage`) tutulur, kişi ve proje kimliğiyle: sayfa yenilenirse kaybolmaz. `localStorage` seçilmedi: şantiyedeki ortak bilgisayarda sonraki kişiye kalırdı.

- Depoda bağın adı durmaz: kişinin yazdığı metin ve kimlik durur (karar 0021'in süzgeç kuralı). Listeden seçilmiş kayıt böyle işaretlenir; sayfa yenilenince adı kimliğiyle sorulur (aşağıda, ikinci yarının notları).
- **Açık kutudaki metin** de yazılır, sayfa gizlenirken (`pagehide`, `visibilitychange`): telefon arka plandaki sekmeyi kapatabilir.
- **12 saatten eski kuyruk kendiliğinden gitmez**, sorulur: "Dünden kalan 3 hücre var. Kaydedilsin mi?" Kapatılan sekmeyi yeniden açmak depoyu da geri getirir.
- **Kuyruğun tek sahibi vardır.** "Sekmeyi çoğalt" depoyu kopyalar; iki sekme aynı kuyruğu göndermemelidir. Kuyruğun kimliğiyle tarayıcı kilidi (`navigator.locks`) alınır, alamayan sekme kendi kopyasını siler ve boş başlar. Kilit yalnız güvenli bağlantıda (`https`, `localhost`) vardır: olmayan kurulumda kuyruk yalnız bellekte durur.
- **Çıkış** bekleyen varken sormadan silmez: "3 hücre henüz kaydedilmedi." (Bekle / Bırak ve çık). Sayıya kişinin bu sekmede duran, sayfa yenilendikten sonra hiç açmadığı projeleri ve **öteki sekmelerde** bekleyen kendi hücreleri de girer: çıkış onları da siler. Çıkılınca öteki sekmeler `BroadcastChannel` ile haber alır ve depolarını siler. Haber ulaşmazsa güvence `person_changed`'dir.
- **Çıkış o sekmedeki herkesin metnini siler.** Oturumu düşen kişinin yazdığı, o dönünce sürsün diye depoda kalır; arada başka biri aynı sekmede girip çıkarsa ilk kişininki de silinir. Bilgisayar ortaktır: yazılan metin sekme kapanana dek sonrakilerin önünde durmamalıdır. Bedeli: ilk kişinin kaydedilmemiş hücreleri kaybolur ve çıkana bu sorulmaz, çünkü o hücreler onun değildir (koordinatör kararı, 24 Aralık 2026).
- Bu, kısa kopmalar içindir; internetsiz çalışma değildir.

**Sayfadan ayrılma.** Bekleyen yazma ya da kaydedilmemiş satır varken sekmeyi kapatmak tarayıcının uyarısını çıkarır. Programın içinde gezinmek uyarmaz (kuyruk sürer); yalnız **reddedilmiş** hücre ya da yarım yeni satır varsa tablodan çıkarken "3 hücre kaydedilmedi" sorulur: Kal / Bırak.

#### Başkası değiştirmişse

`base` tutmadığında ve 409 `version_conflict` geldiğinde (cevapta kaydın bugünkü hali vardır):

1. Satır yeni haliyle çizilir.
2. **Yazdığım alan** değişmemişse istek yeni sürümle ve yeni `requestId` ile bir kez kendiliğinden yinelenir. Bir satıra fit-up'ı biri, kaynak tarihini öteki girer; her seferinde sormak ikisini de bezdirirdi. **Sessiz olmaz:** araya giren değişikliğin hücresi işaretlenir ve durum satırı söyler: "Siz yazarken çap 8 in oldu."
3. Aynı alan değişmişse yazılmaz: "Siz yazarken bir başkası burayı WPS-03 yaptı" ve iki düğme: "WPS-03 kalsın", "WPS-02 yazılsın". Şimdiki değer kişiye kapalıysa, bir kısmı kapalıysa ya da adı söylenemeyen bir kişiyse cümlenin içine konmaz: "Siz yazarken bir başkası burayı değiştirdi. Şimdiki değeri görmeye yetkiniz yok." ve "Olduğu gibi kalsın" (`isPlain`, `grid/cell-value.ts`).
4. Numara, numarayı oluşturan bağlar ve firma alanında, ayrıca **aynı alan grubunun aynı öğesindeki** (bir tarafın malzemesi ve heat numarası) değişiklikte 2. adım uygulanmaz, sorulur: birlikte anlam taşırlar.
5. İkinci kez çakışan istek kendiliğinden yinelenmez, sorulur.
6. Aradaki bütün sürümleri kişinin kendi kaydı yaptıysa (hücre, pencere, geri alma; `own-changes.ts`) sürümün artması soru sebebi değildir, kendi yazdığı değer de başkasınınki sayılmaz: kayıt yoldayken tanım değişince tablo kayıttan önceki haliyle okunabilir. Arada başkasının ya da kimin yaptığı bilinmeyen tek bir sürüm varsa (cevabı hiç gelmeyen kayıt, çöpten dönen kayıt) 3. ve 4. madde olduğu gibi geçerlidir; ekranda henüz görünmeyen, kuralın yazdığı değer de sorulur.

Karar 0019'la çelişmez: ikinci yazanı sunucu yine reddeder, iki değişiklik geçmişte ayrı işlemdir. Oradaki "ekran iki değişikliği yan yana gösterir" cümlesi "aynı alan değiştiyse gösterir, değilse bir kez yineler ve söyler" olur.

### 5. Yeni kayıt

**Tablonun altında satır, ayrı form değil** (taslak 3). "Yeni kaynak" düğmesi listenin sonuna iner ve bir boş satır açar. Aynı sütunlar, aynı tuşlar, aynı düzenleyici. Excel'de de son satırın altına yazılır ve 6-5'in "tablonun altına çok satır yapıştırma" ölçütü aynı yere oturur. Düğmenin adı kayıt türünün tanımdaki adından gelir.

- **Yeni satırlar ayrı bir bölümdür,** listenin sonuna eklenir: yeri "toplam + sıra". Kaydedilen satır yazıldığı yerde ✓ ile kalır, sırasına uçmaz: kişi az önce ne girdiğini görür. Tablo yenilenince, süzgeç ya da sıra değişince kaydedilenler bölümden kalkar ve sunucunun sırasındaki yerlerine geçer; kaydedilmeyenler kalır. Karar 0019'un "yeni satır listede kaçıncı" yolu bu yüzden **gerekmez**.
- O ana kadar aynı kayıt, listenin yeni okunan bir sayfasında da görünebilir. İki satır aynı kaydın iki çizimidir, değeri tek yerden okurlar.
- Kimlik satır açılırken tarayıcıda üretilir (kural 8); hata ve bekleyen değer ona bağlanır.

**Ne zaman kaydolur** (rota 6). Satırdan çıkınca, şu üçü sağlanıyorsa:

1. **Onaylanmış:** kişi satıra en az bir değer yazmış **ya da numara hücresinde Enter'a basmıştır**. Önerilen numarayı kabul etmek onaydır: aynı bilgili beş kaynak beş Enter'la girilir. Tab, tıklamak ve sayfadan ayrılmak onay değildir; onaylanmamış satır (yalnız taşınan değerler) kaydolmaz ve sorulmadan atılır.
2. **Zorunlular doludur.** Eksikse satır taslak kalır, eksik hücreler "zorunlu" diye işaretlenir; kişi sonraki satıra geçebilir.
3. **Numarayı oluşturan hiçbir hücre hatalı ya da aranmakta değildir.** Spool'u bulunamayan kaynak spoolsuz açılsaydı numarası `ISO-1 / W07` olurdu. Öteki hücrelerdeki hata satırı durdurmaz: kaynak açılır, o hücre hatalı kalır. **Önceki satırdan gelen değer hangi hücrede olursa olsun durdurur:** aranırken de, hatalı çıkınca da (6-3d-1'in notları, "Tek kural").

**Satır yazılırken sütunu kapanan hücre** (karar 0031, "6b-2'nin tarifi", Adım 1; 27 Aralık 2026). Sütun kaldırıldıysa ya da kişiye kapandıysa sunucu satırı `unknown_field` ile reddeder ve hiçbir şey yazmaz. Kişinin o hücreye yazdığı, sütunun adıyla "kaydedilmedi" listesine **tek başına** düşer; satır öteki değerleriyle, yeni istek kimliğiyle kendiliğinden gider ve onu beklemez (telefonun sayfasında yazılan da). Yeni satırın hücresinin tek başına bırakılabildiği tek yer budur ("Metni kopyala", "Vazgeç"). Önceki satırdan gelen, hazır gelen ve kilitli değer sessizce kalkar. Üç yerde hücre ayrılmaz, satır bütünüyle durur: numaranın parçası ya da kaydın firması olan sütunda (satır başka bir kayıt olarak açılırdı); satırda kişinin yazdığı başka değer kalmıyorsa; bir önceki denemenin cevabı kaybolmuşsa (satır önce yeni istekle bir kez daha sorulur). Ctrl+Z satır kaydolunca önce ayrılan hücreyi listeden alır, sonra satırı sorar. Kodu `grid/write/gone-cells.ts`. Satır yoldayken yazılan izometriyle birlikte giden değerin sütunu kapandıysa o değer de sessizce kalkar, izometri kaydolur; kayıtta o sütunda eski izometrinin değeri kalır (28 Aralık 2026).

Kaydedildikten sonraki her değişiklik olağan hücre yazmasıdır. Açma isteği yola çıktıktan sonra yazılan her şey, numara dahil, açılan kaydın güncellemesidir.

**Elli kaynağı peş peşe girmek.** Yeni satırda Enter ya da son hücrede Tab bir sonraki yeni satırı açar. Yeni satır dolu gelir:

```json
"weld_log_grid": { "new_row": {
  "carry": [
    "company",
    { "field": "iso", "with": ["line", "area", "spool", "piping_class", "fluid_code",
                               "size_inch", "thickness_mm"] },
    "location", "weld_type"
  ],
  "next": "weld_no" } }
```

- `carry`: önceki yeni satırdan gelen alanlar; eğik yazılır, üstüne yazılabilir. İlk satırda, tabloda **tek değere** süzülmüş yazılabilir alanlar (İzometri: ISO-1013) aynı biçimde gelir.
- `with`: o alana **bağlı** değerler. 26. satırda izometri ISO-1014 yapılınca, kişinin dokunmadığı hat, alan, spool, boru sınıfı, akışkan, çap ve kalınlık boşalır. Yoksa hepsi ISO-1013'ünki olarak kaydolurdu; boru sınıfı NDT oranını belirler ve eğik yazı bunu fark ettirmez.
- Hatalı değer de taşınır, hatasıyla birlikte: yeni satırda kırmızıdır ve düzelmeden satır kaydolmaz. Önceki satırın **sorusu** taşınmaz ("Siz yazarken bir başkası burayı değiştirdi"): o satırın kaydıyla ilgilidir, değer yeni satıra olağan değer olarak gelir. Aranmakta olan, sonucu gelince satıra katılır ya da kırmızı kalır. (İlk hali "hatalı değer taşınmaz" idi: spool'u bulunamayan satırdan sonra Enter'la açılanlar spool'suz kaydoluyordu.)
- `next`: sondaki sayının bir fazlası, basamak sayısı korunarak (`W09` sonra `W10`, `W099` sonra `W100`). Sayıyla bitmeyen numarada **ve tamir satırına benzeyen numarada** (`W04R1`; sonekler tanımdaki `derive`'dan, 6c) boş gelir: `W04R2` önermek sahte tamir satırı doğururdu. Öneridir, sunucu dolu numarayı reddeder.
- Malzeme ve heat numarası, tarih, WPS ve kaynakçı **gelmez**: yanlış taşınan heat numarasını kimse fark etmez.
- `new_row` yazmayan tabloda satır boş açılır. Kişinin göremediği ya da yazamadığı alan taşınmaz ve cevapta adı geçmez. Kaydı başkalarına açan firma alanı (`shares`) `carry` listesine yazılamaz; doğrulayıcı reddeder.
- Dar roldeki kişinin firması kendisidir: motor yazar, ekran baştan gösterir ve kilitler (`create.preset`).

#### 5.1 Bağlı kayıttan gelen değer (137. karar, 26 Aralık 2026)

Yeni kaynakta Area ve Line izometriden dolar, eğik yazıyla. Hangi alanın nereden geleceğini tanım söyler; motorda ve ekranda alan, tür ya da paket adı yoktur:

```json
{ "field": "iso", "with": ["spool", { "field": "line", "from": "line" }, { "field": "area", "from": "area" }] }
```

`from`, bağlı kaydın **kendi** alanıdır. `with` içindeki öteki adlar bugünkü gibidir: önceki satırdan gelir, izometri değişince boşalır.

"Kişinin yazdığı" yeni satırda yazdığı ya da boşalttığı hücredir. Önceki satırdan, süzgeçten ve tanımdaki varsayılandan gelen değer onun yazdığı sayılmaz.

| Yeni satırın hali | Area'da ne durur |
| --- | --- |
| İzometri belli, onda Area "A1" (yazılmış, listeden seçilmiş, önceki satırdan ya da süzgeçten gelmiş) | A1; önceki satırda elle "A2" yapılmış olsa da |
| İzometri belli, onda Area boş ya da bu kişiye kapalı | Bugünkü gibi: izometri önceki satırınkiyle aynıysa önceki satırın değeri, değilse boş |
| İzometri belli, Area'sı daha bilinmiyor (sunucu aranıyor, bağlantı yok) | Boş görünür ve satır **kaydolmaz**; değer gelince önce görünür |
| İzometri bulunamadı ya da okunamadı | Bugünkü gibi: Area gizlenir, satır kaydolmaz; Esc ile eskisi döner |
| İzometri başka bir izometri olur | Yenisinin değeri; onda boşsa boşalır |
| Kişi Area'yı yazmış ya da boşaltmış | Kişinin bıraktığı durur; izometri değişse de, cevap geç gelse de |
| Kişi Area'ya yazıyor, cevap o sırada gelir | Kutudaki yazı durur. Esc derse izometrinin değeri görünür |
| Area'nın kutusu açık, bir şey yazılmamış, cevap o sırada gelir | Değer kutuda belirir ve seçilidir: ilk harf üstüne yazar, geçip giden onu kabul etmiş olur |
| Satır yola çıkmış, cevabı gelmemişken izometri değişir | Yeni izometrinin değeri, izometriyle **aynı istekte** kayda da yazılır; onda boşsa eskisi boşaltılır. Kişinin o arada yazdığı kalır |
| Satır ✓ almış | Olağan hücre yazması: izometri değişince Area'ya dokunulmaz |
| Sonraki satır | Baştan başlar: Area elle değiştirilmiş olsa da izometrinin değeri |
| Area daha boşken (izometri aranıyor) kişi Delete'e basar | Boşaltmış sayılır: cevap gelince de boş kalır |
| Area'ya okunamayan bir değer yazılmış, satır öyle kaydolmuş | Kayıt o alan boş açılır, hücre kırmızı kalır. Sonradan "Vazgeç" denirse alan boştur, izometrinin değeri gelmez: ekranda duran, kayıttakidir |

**Süzülmüş tabloda "Yeni".** Süzgeçteki izometri önceki satırdakiyle aynıysa düğme satırı Enter'ın yaptığı gibi başlatır: spool, çap ve izometriye bağlı ötekiler de gelir, izometrinin değerleri önceki satırdan bilinir ve yeniden sorulmaz. Başkaysa onlar gelmez. (İlk halinde izometri "aranıyor" diye tutulduğu için aynı izometri de başka sanılıyor, ikinci kaynak uyarısız spool'suz kaydoluyordu.) Önceki satırın izometrisi daha aranıyorsa hangisi olduğu bilinmez, süzgeçteki yazılır. Hazır Weld log'un süzgeçlerinde bugün Isometric yoktur; tanımında olan projede geçerlidir.

**Fazladan istek yoktur.** Değerler izometriyi arayan (`resolve`) ya da listeleyen (`options`, `for: "write"`) cevapla gelir: `gives`. Satırdan satıra izometriyle birlikte taşınır, sekme deposunda da adsız durur. Yalnız kaydın kimliği bilinip değeri bilinmiyorsa (süzgeçten gelen izometri, izometriyi bu kişi sonradan değiştirmişse) bir kez kimliğiyle sorulur; bu, "bütün taraflar görür" sorusunun (`shares`) yoludur, ikinci bir yol yazılmaz.

**Yetki.** Kişi izometrinin o alanını görmüyorsa ya da kaynağın alanına yazamıyorsa `from` yokmuş gibidir: tablonun tanımında, arama ve liste cevabında adı da değeri de geçmez. Tek kayıtta kapalı alan boş alanla aynıdır.

**Doğrulayıcı** (iki dilde aynı): `from` bağlı türün alanıdır; iki alanın tipi, listesi, hedef türü, birimi, en az ve en çok değeri, ondalık basamağı ve yazım kalıbı aynıdır; tek değerlidir; `field` tek kayda bağlanan bir bağdır.

**Sürüm.** `piping` 1.6.0: yalnız `line` ve `area`. Boru sınıfı ve çap gelmez: bir izometride farklı çapta kaynak olur ve ikisi NDT kuralının ölçütüdür. Kurulu projeler eski sürümle kalır, onlarda hiçbir şey değişmez.

**Bilinen.** Başkası izometrinin Area'sını siz o izometriye peş peşe kaynak girerken değiştirirse, izometriyi yeniden yazana ya da seçene kadar ilk okunan değer gelir; ekranda görünen kaydolur. Değişikliği aynı sekmede siz yaptıysanız yeniden sorulur.

**Kod.** Motorda `access/given.ts` (kim neyi alır; tablo ve cevap aynı işlevi sorar) ve `records/read/write-options.ts` içindeki `valuesOf`. Ekranda `grid/write/given.ts` (saf). Bağın değeri kimliğiyle birlikte `Lookup` parçasında durur (`LookupPart.gives`); parça onu öğrenmeden hücre "aranıyor" sayılır (`isWhole`), satırı bu tutar (`drafts.ts`, `holding`). Satıra yalnız `folded` içindeki `withGiven` yazar; yoldaki satırda `goes-with.ts` aynı değeri izometriyle birlikte gönderir. Bandın ve telefon sayfasının cümlesi "Eğik yazılanlar hazır geldi" oldu: artık hepsi önceki satırdan gelmiyor.

**Testler.** `new-rows-given.test.tsx` (tablodaki haller), `new-rows-random.test.tsx` ve `row-page-random.test.tsx` içinde "how high its trees are" dünyası, motorda `given.test.ts` ve `db/records-given.db.test.ts`, gerçek paket ve sunucuyla `apps/api/src/records/new-row-given.db.test.ts` (eski sürümle kurulmuş proje de orada), tarayıcıda `cell-new-rows.spec.ts` ile `phone-new-record.spec.ts`. İki rastgele sınama ve gerçek sunucununki süzülmüş tabloyla da koşar, `from` taşıyan ve taşımayan (1.5.2) tanımla.

**Numara çakışması** (`key_taken`): satır taslak kalır, numara hücresi hatalıdır. Görülen kayıtsa "W07 bu spool'da var" ve ona giden bağlantı; görülmeyen kayıtsa yalnız "Bu numara kullanılıyor". Çöpteki numara engel değildir: yeni kayıt açılır, eskisi geri getirilmek istenirse o zaman `key_taken` alır (karar 0019 §3). `W04R1` gibi numarada kayıt açılır ve tamir satırına yönlendiren uyarı çıkar (karar 0022 §2; 6c gelince).

**İzometrisi ya da spool'u olmayan kaynak.** Hücreye yazılan numara bulunamazsa hücre soru renginde bekler, satır taslak kalır; açma yetkisi olan kişi durum satırından ya da hücrenin listesinden kaydı sorularak açar, yetkisi olmayan "Yeniden ara" der. Kaynakçı ve WPS buradan açılmaz. İzometri **kendi işlemidir**, kaynakla aynı istekte açılmaz: yanlış girilen kaynağı geri alan kişi izometriyi silmek istemez. Kurallar §10'dadır.

**Hangi tabloda "Yeni" vardır:** görünüm düzenlenebilirse (`edit: "inline"`), kişi o türü açabiliyorsa ve görünümün kalıcı süzgeci yoksa ("Fit-up muayenesi" listesinden kaynak açılmaz). Zorunlu bir alanı sütunlarda olmayan tabloda (bugün yeterliliğin sertifika tarihi) o alan, kaydı açabilen kişinin tablosuna **sütun olarak eklenir** ("6-3d-2a'nın notları"; ilk hali satırdan çıkarken soran küçük bir pencereydi). NDT talebinde kaynakları seçmek İş 7'nin formuna kalır; düğme o güne dek orada çizilmez.

**Telefonda** yeni kayıt, aynı alanların alt alta durduğu bir sayfadır; "Kaydet ve sıradaki" taşımayı aynı kuralla yapar. Tablonun altına satır eklemek 390 pikselde kullanılmaz. Kurallar §10.7'dedir.

### 6. Yetki: yazılamayan hücre

**Ekran karar vermez** (kural 6). İki bilgi hazır gelir: sütunun kişi için hiç yazılıp yazılamadığı (`viewDefinition`, `write`) ve bu satırda hangi alanların yazılabildiği (`can.writable`, karar 0019 §1). İkisi birden evet demezse hücre kilitlidir. Sunucu yine kendi denetler; ekranın bildiği eskimişse 403 `field_read_only` gelir, yazılan reddedilir ve hücre kilitlenir.

- **Görünüş:** kilitli hücrenin zemini açık gridir, yazısı soluk; yazılabilen beyazdır. Tabloda hiçbir şey yazamayan kişide (yalnız okuyan roller) gri çizilmez: her yer gri olsaydı renk bir şey söylemezdi.
- Etkin kilitli hücrede yazmaya başlayınca bir şey olmaz ve durum satırı nedenini söyler: hesaplanan ya da rapordan dolan sütunda karar 0021'in metni, ötekinde "Bu hücreye yazamazsınız". Ekran "hangi rol yazar" demez.
- Ekran okuyucu: kilitli hücre `aria-readonly="true"`.
- Bu satırda kapalı hücre (`closed`) her zaman kilitlidir.
- **Tamir satırı** (6c): aslını izleyen alanlar `can.writable` içinde gelmez, kendiliğinden kilitlidir; nedeni ("Aslından gelir: W04") o parçanın `chain` alanıyla yazılır. Araya tamir satırı girince yeri değişen satırlar kimlikle tutulduğu için açık yazma bozulmaz.

### 7. Sunucudan istenenler

| No | Ne | Nerede |
| --- | --- | --- |
| S1 | Yazılabilen sütunda `write`: `{ "field": "sides.heat_no", "item": "side_1", "required": false, "max": 500 }`. Sıralı bağda `"field": "welders", "slot": 0`. Sınırlar motorun derlenmiş alanından: `decimals`, `min`, `max`, `pattern`, `many`, `key` (numaranın parçası), `shares`, `happened` (yapılmış işin tarihi). Kişi hiçbir kayıtta yazamıyorsa `write` yoktur. Görünümde `create`: `{ "carry", "next", "suffixes", "preset", "byRule" }`, yalnız açabilene ve yalnız onun gördüğü alanlarla | 6-3a |
| S2 | Listede ve yazma cevabında satır başına `can` | 5-4b (planlı) |
| S3 | Yazma istekleri isteğe bağlı `columns` alır, kaydı **liste biçiminde** döndürür. Kişiye kapanmış sütun yazmayı reddettirmez, yalnız cevapta olmaz | **5-4a, 5-4b** |
| S4 | `options`: `describe` alanları, listede de `with`; arama hedefin anahtarında (karar 0019), kaynakçıda ayrıca satırdaki firmanın numarasında (karar 0025) | 5-3b'ye ek |
| S5 | Şema: `describe`, `new_row`; iki doğrulayıcı, `docs/03`, bozma testleri; paketlerde ikisi ve inç alanlarında `decimals: 3` (`piping` 1.4.0 ve 1.5.0, `welding` 1.3.0) | 6-3a |
| S6 | `person` ve `person_changed` | **5-4a, 5-4b** (5-5 ve 5-6 da) |
| S7 | `link_mismatch` | **5-4a, 5-4b** |
| S8 | Tekrar cevabı kaydın değerlerini getirir | **5-4a, 5-4b** |
| S9 | Sütunun `write` bilgisinde `opens`: `{ "type", "label", "number", "on", "form", "preset" }`. `number`, yazılan numaranın gideceği alan (yolu, adı, sınırları); `on`, dayanağın yazılacağı alan (yalnız dayanağı olan türde; satırdaki karşılığı `within`). `form`, ekleme penceresinin tanımıyla aynı biçimdedir ve motor onu türden üretir (§10.3; türün `form` görünümü gerekmez). `preset`, yalnız kendi firmasına kayıt açanın firması: `{ "path", "value", "locked" }`. Kişi açamıyorsa `opens` hiç yoktur. `create.missing` kalkar (§10.8). İkisi de `ANSWER_FORM` değerini artırır | 6-3d-2b1, 6-3d-2a |
| S10 | `options` isteğinin üçüncü biçimi `near`: `{ "field", "for": "write", "near": { "text", "with" }, "person" }`. Cevap: `{ "same": [seçenek], "meant": [seçenek], "like": "ISO-01013" ya da null, "describe", "stamp" }`, üçü de yalnız görünen kayıtlardan (§10.4). Üçünden en çok biri doludur, listelerde en çok üç kayıt durur; `describe` yalnız kayıt varsa gelir. Alanın hedef türünü açamayan 403 `forbidden` alır; açma yeri olmayan alan 400 `not_filterable`. Yeni rota ve göç yoktur | 6-3d-2b1 |

**Karar 0019'a eklenecek cümleler** (S3, S6, S7, S8; 5-4a ve 5-4b'nin ölçütü):

1. (§1, "Ortak kurallar") "Yazan her gövde isteği kimin adına gönderdiğini söyler: `person`, kişinin kimliği. Oturumdaki kişi değilse hiçbir şey yazılmaz: 409 `person_changed`. Soru tekrar istek aranmadan önce sorulur. Değer yetki vermez, günlüğe ve iletiye yazılmaz." Rota 6 ile 10, 13 ve 14.
2. (§1, "Ortak kurallar") "Tekrar cevabı, değişen görünen kayıtların yalnız sürümünü değil bugünkü halini (olağan cevabın kaydını) taşır." Topluda da; en çok 1.000 kayıt.
3. (§1, "Yazma istekleri") "İstek `columns` taşıyabilir (rota 1'deki gibi, en çok 200): `record` o sütunlarla, listenin satır biçiminde döner. Kişiye kapalı ya da olmayan sütun yazmayı reddettirmez, cevapta yer almaz."
4. (§2, "Bağ") "**Bağlar birbiriyle uyuşur.** Bir bağın hedef türünün anahtarı, kaydın kendi bağlarından biriyle aynı türe giden bir bağla başlıyorsa (§3, yinelenen baş) ikisi aynı kaydı göstermelidir: ISO-2'nin spool'u ISO-1'in kaynağına yazılamaz. Değilse `link_mismatch`, iki alanın yoluyla. İkisinden biri boşsa sorulmaz. Yalnız istekte bu bağlardan biri değişiyorsa sorulur: eskiden kalan uyumsuz kayıt öteki alanlarının düzenlenmesini engellemez."
5. (§4, 6. adım) "`link_mismatch` kilit altında, son hale göre sorulur. Anahtarı değişen kaydın bağımlılarında da sorulur: izometrisi değişen spool'un başka izometride kaynağı kalıyorsa spool'un değişikliği reddedilir. Bağımlı kişiye görünmüyorsa kod aynıdır, kimliği ve sayısı söylenmez. Spool ile kaynakları aynı istekte taşınabilir." Geri alma ve geri getirme de bu denetimden geçer; satır koduyla atlanır.
6. (§1, hata tablosu) 409 `person_changed`; alan kodlarına `link_mismatch`.
7. (§1, "Çakışma") "Ekran, aynı alan değiştiyse iki değişikliği yan yana gösterir; değilse yeni sürümle bir kez yineler ve araya gireni söyler (karar 0024 §4)."

Bozma testleri: `person` sorulmaz ya da tekrar aramasından sonra sorulur; tekrar cevabı yalnız sürüm taşır; `link_mismatch` yalnız tekli yazmada sorulur; bağımlıda sorulmaz; değişmeyen eski uyumsuzluk yazmayı durdurur; kapalı sütun yazmayı 400 ile reddeder ya da adıyla döner.

Eski sürümle kurulmuş projede kaynakçının anahtarı sicil numarasıdır: öyle görünür ve öyle aranır. İlk gerçek proje yeni sürümlerden sonra açılmalıdır.

### 8. 6-5'i engellememek için

- Değer her yerden `readCell` ile okunur; kuyruğun birimi "bir işlem: bir ya da çok hücre"dir. 6-3 hep bir hücre gönderir, 6-5 aynı kuyruğa rota 7'yi kullanan çok hücreli işlem koyar. (Karar 0027 §9: yapıştırma kayıt başına bekleyen yazma değil, kuyrukta kendi birimidir.)
- Bekleyen değer (kayıt, sütun) ile tutulduğu için bin hücrelik yapıştırma aynı çizimi kullanır; hata listesi zaten çok hücrelidir.
- Yeni satır bölümü birden çok taslağı taşır; yapıştırma oraya satır ekler.
- **Shift+ok, sürükleme, Ctrl+C, Ctrl+V, Ctrl+D ve Ctrl+R gezerken 6-3'te hiçbir iş yapmaz** ve başka işe bağlanmaz. Hücre açıkken tarayıcının kendi kopyala yapıştırı çalışır.
- Etkin hücre ile seçim ayrı kavramlardır; 6-3 seçim durumu tutmaz.

**6-4 ile ilişki.** Delete hücreyi hemen boşaltır ve 6-3'te geri alma yoktur. Deneme projesinde 6-3 tek başına gösterilebilir; **6-4 bitmeden ilk gerçek proje açılmaz** (`docs/05`, İş 6 ölçütü).

### 9. Kod düzeni

| Yer | İçerik |
| --- | --- |
| `grid/write/read-cell.ts` | Saf: metinden değere |
| `grid/write/pending.ts` | Saf: bekleyen, reddedilen, çakışan hücreler; çizilecek değer; çakışma kararı |
| `grid/write/write-store.ts` | Kuyruk, yineleme, `requestId`, sekme deposu |
| `grid/write/refusal-text.ts` | Koddan cümleye |
| `libs/engine`, `@qualitek/engine/records` | Motorun saf girişi: `checkValue`, `FIELD_CODES`, `LIMITS`; veri tabanı kodunu taşımaz |
| `grid/write/CellEditor.tsx`, `editors/` | Metin, uzun metin, liste (seçim ve bağ), çoklu |
| `grid/write/EditSheet.tsx` | Dokunmatik bölme |
| `grid/write/ProblemList.tsx` | Kaydedilmeyenler |
| `grid/write/new-rows.ts` | Yeni satır bölümü |
| `grid/write/sought.ts`, `openings.ts`, `missing-cells.ts`, `form/OpenRecordDialog.tsx`, `modules/use-open-target.tsx` | (6-3d-2b2) Olmayan bağlı kaydı açma (§10.13) |
| `grid/use-row-page.tsx`, `grid/write/NewRowPage.tsx`, `row-fields.ts`, `RowField.tsx`, `RowPageNotes.tsx`, `RowQuestion.tsx`, `ui/back.ts` | (6-3d-2c) Telefonun sayfası (§10.14) |

`grid/keys.ts` yazma hallerini öğrenir. Hiçbiri tür ya da alan adı bilmez.

### 10. Olmayan izometri ve spool, telefonda yeni kayıt, eksik sütun (6-3d-2)

Proje sahibi taslağı, dört resmini ve dört öneriyi 25 Aralık 2026'da onayladı (`docs/acik-kararlar.md`, 129). Yetki paketi (d), eksik sütun (a) ve sunucu tarafı (b1) yazıldı; notları 10.12'dedir.

#### 10.1 Hangi hücreden kayıt açılır

- **Hücre tekli bir bağsa ve kaydın kendi numarasının parçasıysa** (`write.key`) oradan açılabilir. Şemaya bir şey eklenmez. Hazır paketlerde yalnız şunlardır: Weld log'da ve aynı kaynakları gösteren iki muayene listesinde Isometric ve Spool, Spool list'te Isometric. Kaynakçı, WPS ve Line hiçbir rolde buradan açılmaz; kaynakçı kendi listesinden eklenir.
- Kişinin o türü **açma** yetkisi olmalıdır. Hazır rollerde proje yöneticisi ve inşaat mühendisi açar; kalite mühendisi `piping` 1.5.2'den beri (6-3d-2d) yalnız açma yetkisi taşır. Düzeltme ve silme yetkisi verilmez: açtığını Ctrl+Z ile geri alır (karar 0029 §3), sonradan revizyonunu ya da taşeronunu değiştiremez.
- Pencere türün zorunlu alanlarından birini yazamıyorsa (tarih, başka bir bağ) ya da o alan kişiye kapalı veya salt okunursa düğme hiç yoktur.
- Var olan kaynağın hücresine yazılan olmayan numara aynı yoldan geçer.

#### 10.2 Soru

**Hiçbir pencere kendiliğinden açılmaz, imleç kendiliğinden oynamaz, düz Enter hiçbir zaman kayıt açmaz.**

- **Yeni soru türü yoktur.** Bulunamayan numara kuyrukta bugünkü `link_not_found` halinde kalır, sonraki yeni satırlara da öyle gelir; "Tek kural" değişmez. Hücre, değeri bilinmiyorsa ve sütunu `write.opens` taşıyorsa **çizilirken** kırmızı yerine soru renginde ve "?" ile gösterilir. Yetki değişince görünüş kendiliğinden doğru olur; sekme deposunun biçimi değişmez.
- Durum satırı: "ISO-01031 bulunamadı. 4 satır onu bekliyor." Yanında "Yeni Isometric aç" ve "Hücreye git" (resim 1). Aynı sütunda, aynı dayanakla (spool'da aynı izometri), `foldKey` ile aynı metni bekleyen hücreler tek sorudur. Birden çok numara varsa "2 numara bulunamadı" yazar ve "Kaydedilmedi" listesinde numara başına bir satır durur.
- Klavyeyle: hücrenin listesi **boş geldiyse** altında "Yeni Isometric aç: ISO-01031" durur; aşağı okla seçilir. Seçmek hücreyi olağan yoldan bırakır.
- **Pencerenin kodu gelmeden düğme çizilmez;** `opens` taşıyan tabloda yazma parçasının ardından yüklenir. Pencere basıldığı olayın içinde açılır: basış ile pencere arasında yazılan harfin Isometric hücresine düşeceği bir an yoktur.
- **Pencere kapanınca kişi, basmadan önce durduğu hücrenin kaydına ve sütununa döner; soruyu taşıyan hücreye değil. Pencere açıkken `stand` değişmez: durduğu satır ne silinir ne gönderilir.** Satır listeden kalktıysa hiçbir hücrede değildir (§1, B).
- **Spool izometrisini bekler** (`within`): izometri bağlanınca aranır, bulunamazsa aynı soru onun için sorulur. **`link_not_found` ile listede duran adın dayanağı kişi tarafından değiştirilirse ad kendiliğinden yeniden aranır; soru yalnız şu andaki dayanakta aranmış ad için çizilir.**
- **Bölü işareti:** satırdaki kayda dayanan türde (spool) `ISO-01031/SP-03` yazılmışsa ve başı satırdaki izometriyse yalnız `SP-03` açılır; başı başkaysa düğme çıkmaz. Dayanağı olmayan tür (izometri) numarasında `/` taşıyabilir.

#### 10.3 Pencere (resim 2)

| Alan | Nasıl gelir |
| --- | --- |
| Numara | Başlıkta, yazıldığı gibi; pencerede değişmez |
| Dayandığı kayıt (spool'un izometrisi) | Satırdan; yalnız okunur |
| Öteki zorunlular (izometride Revision) | Boş; önceki kayıttan taşınmaz |
| Bekleyen satıra değer veren alanlar (izometride Area ve Line; §5.1, `from`) | Boş, **isteğe bağlı** (141. karar, 27 Aralık 2026) |
| Kaydı hangi firmanın göreceğini söyleyen alanlar (`party_field`, `party_access.field`) | **Boş**, isteğe bağlı; tek istisnası aşağıda |

- **Firma alanı boş gelir. Tek istisna: kişinin rolü yalnız kendi firmasına kayıt açabiliyorsa o firma baştan yazılı ve kilitlidir (§5, `create.preset`), öneri ve uyarı cümlesi yazılmaz.** Ötekilerde firmayı kişi seçer. Kutunun altında "Satırdaki firma: Taşeron A" durur; dokununca yazılır. Bekleyen satırların firması birden çoksa ya da bilinmiyorsa öneri yoktur. Önceki seçim hatırlanmaz: yanlış taşeron, kendisine verilmemiş izometriyi ve çizimini görürdü (karar 0014 §6). Altında: "Taşeron, burada seçilmezse bu kaydı göremez. Sonradan da seçilebilir."
- **Alanlar pencereyle birlikte, basıldığı anda çizilir ve odak ilk alandadır.** Yalnız uyarı kutusunun yeri ve alttaki düğmeler cevabı bekler: yerleri baştan ayrılır, "Benzer numaralara bakılıyor" yazar. Cevap gelince, en geç 1 saniye sonra, **bir kez** dolarlar; alanlar ve odak oynamaz. O ana kadar Enter hiçbir şey yapmaz ve hatırlanmaz. Cevap gelmediyse ya da hataysa "Benzer numaralara bakılamadı." yazar ve açılabilir. Sonra gelen hiçbir cevap pencerede bir şey değiştirmez.
- Uyarı kutusu alanların **altında**, düğmelerin üstünde durur; üstte dursaydı alanları iterdi.
- **Odak hep ilk alandadır;** alan yoksa başlıkta. Uyarı kutusu odak almaz. Kutu yokken metin alanında ve kapalı duran firma kutusunda Enter "Aç"tır (firma listesi aşağı okla ya da dokunarak açılır). Var olan kaydı öneren kutu varken Enter **ne açar ne bağlar**: "Var olanı kullan" da "Yine de yeni aç" da yalnız kendi düğmesine basılarak yapılır.
- Pencere `RecordFormDialog`'dur. Eklenenler: firma kutusu (seçenekleri `options` rotasından), sabit numaralı başlık, uyarı kutusu; "Kaydet ve sıradaki" burada yoktur. Çizim sorulmaz, Isometrics'te tamamlanır.
- **Area ve Line** (141. karar): pencere, açılan kaydın bekleyen satıra vereceği alanları da sorar. Hangileri olduğunu ayrı bir yazım değil, §5.1'deki `from` söyler (`givenBy`): `from` taşımayan pakette (`piping` 1.5.2 ve öncesi) pencere eskisi gibidir. Kişinin görmediği ya da yazamadığı alan sorulmaz, adı cevapta geçmez; kutusu olmayan tipte alan (tarih, kişi) sorulmadan atlanır. Yazılan değer satırlara ekrandan konmaz: kayıt açılınca numara yeniden aranır (10.5) ve değerler o cevapla (`gives`) bütün bekleyen satırlara gelir.
- **Bağ olan alanda (Line) numara yazılır;** "Aç"a basılınca tablodaki gibi tam numarayla aranır (`resolve`, `form/linked-fields.ts`). Bulunamazsa ya da sorulamazsa hiçbir şey açılmaz, alanın altında söylenir ve odak oradadır; boş bırakılırsa izometri onsuz açılır. Olmayan Line buradan açılmaz. Listeden seçtirmek ayrı bir düzenleyici ister, yapılmadı.

#### 10.4 Yazım yanlışı yeni izometri açmasın

**Yalnız iki şüphe vardır.** Komşu numara (tek rakamı farklı, iki rakamı yer değiştirmiş) hiçbir yerde söylenmez: dolu projede her pencerede çıkar, kimse bakmazdı.

| Şüphe | Ölçüt | Pencerede |
| --- | --- | --- |
| **Aynı numara, başka yazılış** | Rakam öbekleri ve harfler sırayla aynı. Baştaki sıfır **her öbekte ayrı** atılır; boşluk, nokta, çizgi ve alt çizgi yalnız ayraçtır. O ve I, ardından rakam gelir ve önünde harf durmazsa 0 ve 1 okunur | Sarı kutu: "Bu numara programda başka yazılışla var." ve "Var olanı kullan"; aşağıdaki düğme "Yine de yeni aç" olur |
| **Alışılmadık biçim** | Rakamlar 9 yapılınca, numara sırasında iki yanındaki 100'er kaydın hiçbirine benzemiyor (harf büyüklüğü ayrılır) | Rakam öbekleri aynı olan kayıt varsa aynı kutu, "Şunu mu yazmak istediniz?" sözüyle. Yoksa yalnız sarı yazı: "Yakındaki numaralar şöyle: ISO-01013." Düğme "Aç" kalır, Enter açar |

**"Aynı numara" `foldKey`'den geçmiş metinle, "alışılmadık biçim" yazıldığı gibi karşılaştırılır. Yalnız sıfırdan oluşan öbek `0` kalır.**

Elle yazılmış tablo (test aynen kullanır):

| Yazılan, programdaki | Beklenen |
| --- | --- |
| `ISO-1013`, `ISO 01013`, `ISO01013`, `ISO-O1013`; `ISO-01013` | Aynı numara |
| `İSO-1013`, `ISO–1013` (uzun çizgi); `ISO-01013` | Aynı numara |
| `ISO-01013-00`, `ISO-01013-0` | Aynı numara |
| `ISO-01013-1`, `ISO-01013-01`; `L-I2-005`, `L-12-005`; `SP1`, `SP-01` | Aynı numara |
| `10-1-013`, `10-11-3`; `ISO-1-13`, `ISO-11-3`; `ISO-101-3`, `ISO-1013`; `ISO-01013-1`, `ISO-010131`; `ISO-1013I`, `ISO-10131`; `ISO-01013A`, `ISO-01013`; `ISO-01013-0`, `ISO-01013` | Ayrı numara |
| `1013`, `IOS-01013`; `ISO-01013` | Alışılmadık, kayıt önerilir |
| `6-P-1001`; `6"-P-1001` | Alışılmadık, kayıt önerilir |
| `ISO-010133`, `iso-01031`; `ISO-01013` ve komşuları | Alışılmadık, örnek yazar |
| `ISO-01031`; `ISO-01013` | Hiçbir şey |

- Spool yalnız kendi izometrisinin spool'larıyla karşılaştırılır; biçimi, numara sırasındaki komşularının son parçasından okunur. Türün görünen kaydı yoksa şüphe de yoktur. Kutuda en çok üç kayıt durur; `describe` alanları varsa yanlarında yazar.
- **Yalnız kişinin gördüğü kayıtlar sayılır.** Görülmeyen benzer kayıt söylenmez (bilinen sınır). **Yetki koşulu 100 sınırından önce uygulanır: sayılan, görünen 100 komşudur. `with` ile gelen dayanağı kişi görmüyorsa cevap boştur, dayanağı hiç olmayanla aynıdır. Süre, kayıtların yüzde birini gören bir rolle de ölçülür; 0,3 saniye aşılırsa cevap "bakılamadı" olur.** Ölçümde hiçbir yol aşmadı, bu yüzden sunucuda ayrı bir kesme yoktur; ekran 1 saniyede beklemeyi bırakır (10.3).
- Ölçütün tek yeri motordaki saf işlevdir (`records/model/alike.ts`); SQL yalnız aday eler. **SQL elemesi anahtarda 2 ile 9 arasındaki rakamlardan başka her şeyi atar: `translate(key_match, translate(key_match, '23456789', ''), '')`; süre bununla ölçülür** (düzenli ifade satır başına çalıştırılmaz). Komşular `record_key_order_live` diziniyle iki yöne 100 kayıttır. İki soru ayrı deyimdir.
- **Göç ve yeni dizin gerekmez.** Prototip ölçümü (25 Aralık 2026; 100.000 kayıt, satır güvenliği ve yetki süzgeci açık, bütün kayıtları gören rol): aday taraması ortanca 120 ms, en uzun 182 ms; komşuların her yönü 2 ms, en uzun 3 ms. Sınır 300 ms'dir; yazılan kodun ölçümü 10.12'dedir.

#### 10.5 Açılınca

**Numaranın hücresine kimliği ekran yazmaz: numara yeniden aranır.** "Yeniden dene"nin yolu (`retried`, `pending-fate.ts`) `isCarried` ve `on` değerlerini korur, kimliği sunucunun cevabı koyar.

- **Yalnız dayanağı değişmemiş hücre yeniden aranır:** hücrenin yazıldığı andaki dayanağı (`near`) hem açılan kaydın dayanağıyla hem satırın şu andaki değeriyle aynı olmalıdır. Değilse hücre listede kalır ve "Bu satırın Isometric'i bu arada değişti" yazar; onu kişi kendi satırında yeniden dener. Aynı koşul "Var olanı kullan" için de geçerlidir.
- **Yeniden arama hücreyi kuyruğun sonuna alır; `isCarried` ve `on` korunur. Aynı numaranın araması yoldaysa cevabı beklenir, sonra aranır. Durum satırı aramanın cevabından sonra yazılır ve gerçekten bağlanan hücreleri sayar; kalan varsa "1 satır bağlanamadı · Göster" der. "Var olanı kullan" aynı işlevdir: yalnız `look` içine kimlik ve `isChosen`, hücreye de kaydın adı (`shown`) konmuş olarak girer.** (`shown` konmazsa hücrede kişinin yanlış yazılışı kalır ya da hücre bir süre adsız durur.)

1. Pencere önce kendi geri alma adımını bildirir (`added`), **sonra** aynı numarayı bekleyen bütün hücreleri yeniden aratır. Yeniden aramak yazmak sayılır: satırların adımı izometrininkinin arkasına geçer (10.6).
2. Durum satırı: "ISO-01031 açıldı, 4 satır ona bağlandı." Satırlar kendi kurallarıyla kaydolur.

Aynı yol şunlarda da kullanılır; ayrı kod yazılmaz:

| Ne oldu | Sonuç |
| --- | --- |
| `key_taken`, kayıt görünüyor (başkası az önce açmış) | Yeniden aranır, bağlanır. Kayıt okunur (`GET .../records/:type/:id`) ve yazılandan farklı alan söylenir: "ISO-01031 az önce açılmış; satırlar ona bağlandı. Yazdığınız Revision 1 kullanılmadı, kayıtta 2 yazıyor." Okunamayan ya da kapalı alan değersiz söylenir |
| `key_taken`, kayıt görünmüyor | "Bu numara kullanılıyor." Pencere açık kalır, satırlar bekler. Kimin, hangi yazılışla olduğu söylenmez |
| `id_taken` ya da pencere sonuç bilinmeden kapandı | Yeniden aranır: açılmışsa bağlanır, açılmamışsa soru durur. Pencere içindeki yineleme aynı `requestId` ve kimlikle gider |
| Açıldı ama açan kişi göremiyor (cevapta `record` boş) | "Açıldı, ama size açık değil; satırlar bağlanamadı." Yeniden aranmaz; o numara için "Yeni aç" bu sayfada bir daha çizilmez |
| Kişinin açma yetkisi yok | Bugünkü cümle ve kırmızı hücre. "Kaydedilmedi" listesinde "**Yeniden ara**" durur: başkası açınca aynı numarayı bekleyen bütün satırlar tek basışla bağlanır. Kimin açabileceği söylenmez |

**"Var olanı kullan"** aynı yeniden aramadır, tek farkla: cevap bellidir. Metni ve dayanağı hâlâ aynı olan hücrelere yazılır. Olağan `lookUp` çağrılmaz: ikinci satırdan sonrakilerin izometriyle gelen hattını, çapını ve spool'unu silerdi.

#### 10.6 Geri alma

- Açılan izometri **kendi işlemidir**; satırdan vazgeçilse de kaynak silinse de kalır. Pencere bunu baştan yazar.
- Ctrl+Z sırası: önce ona bağlı satırlar, sonra spool, en son "ISO-01031 silinsin mi?". Satır kaydolmamışken bugünkü "Bu satır henüz kaydedilmedi" denir, izometriye geçilmez (karar 0029 §3).
- Adım, tablonun değil **açılan kaydın türünü** taşır; geri alma isteği o türle gider. Silme yetkisi olmayan kendi açtığını geri alır, yineleyemez.

#### 10.7 Telefonda yeni kayıt (resim 3 ve 4)

- Numara sütunları birleşince (`layout.merged`) düğme çizilir ve **tek sayfa** açar; alanlar alt altadır. Geniş ekranda, tablet dahil, tablonun altındaki satır kalır.
- **Sayfa yeni bir yazma yolu değildir:** satır kuyruktaki aynı taslaktır (`addRow`), alana dokununca bugünkü bölme (`EditSheet`) açılır, ‹ › sayfadaki sırayla gezer. Taşıma, süzgeçten gelen değer ve varsayılanlar aynıdır.
- **Satırın içinde durulduğunu (`stand`) sayfa açıkken yalnız sayfa yazar.** Bölme satıra ve sütuna kimlikle bağlanır, tablonun etkin hücresine değil: liste yenilense ya da etkin hücre düşse de satır gitmez.
- İlk bakışta numaranın parçaları, zorunlular ve `carry` alanları durur; gerisi "Öteki alanlar" altında tablodaki gruplarıyla katlıdır.
- **Kaydet** onaydır (`accept`); sayfa kapanır, satır tabloda ✓ ile durur. **Kaydet ve sıradaki** cevabı beklemeden sonraki satırı açar; "W11 kaydedildi" cevap gelince yazar. Zorunlu alan boşsa ya da bilinen hata varsa sayfa kapanmaz, o alana kayar. Sonradan reddedilen satır düğmelerin üstünde söylenir: "1 satır kaydedilmedi · Göster".
- **Çift dokunuş tek iş yapar:** yeni açılan sayfanın, yeni gelen satırın ve dokunarak açılan pencerenin alttaki düğmeleri ilk 0,7 saniye basış almaz. Yalnız bölme kapandıktan sonra süre 0,35 saniyedir. O sırada iki kaydet düğmesi soluktur: yutulan basış kaydedilmiş gibi görünmez.
- **X ve geri tuşu aynıdır:** başlanmamış satır sessizce gider; başlanmışsa "Bu satır kaydedilmedi" sorulur: Kaydet (kaydedilemeyecek satırda "Tabloda dursun", 10.14), Satırdan vazgeç, Dön. Tarayıcı geri tuşunu geçmişte geri gitmek olarak verirse `guardLeaving` aynı soruyu sorar; sayfa açıkken kaydolabilecek satır da sorulur.
- **Geri tuşu bölmede yazılanı silmez:** tuşa basılmadan gelen `cancel` ve haber vermeden gelen `close`, bölmenin dışına dokunmak gibidir, yazılan satıra geçer. "Vazgeç" düğmesi ve Esc tuşu bugünkü gibi vazgeçer. Geri tuşu yalnız en üstteki katmanı kapatır.
- Tabloda duran taslağın numara hücresine dokununca sayfa o satırla açılır. Olmayan izometri bölmenin listesinden ve sayfanın altındaki sorudan açılır; pencere bütün ekranı kaplar.
- Kamera ve çevrimdışı çalışma yoktur; bağlantı kesilirse yazılan bugünkü gibi sekmede bekler.

#### 10.8 Zorunlu alanı sütunlarda olmayan tablo

**Eksik alan, kaydı açabilen kişinin tablosuna numaranın hemen sağına sütun olarak eklenir.** Sunucu `create.missing` alanlarını `columns` içine koyar ve `missing` cevaptan kalkar; kişi bu sütunu gizleyemez. Kaydı açamayanın sütunları değişmez.

Hazır paketlerde bugün tek tablo böyledir: Qualifications, Certificate date (proje yöneticisi ve kaynak mühendisi). Paket sürümü değişmez, kurulu projelerde de çalışır. Kayıt listesi isteyen tablolar (NDT request ve report'un kaynakları) dışarıdadır; düğme İş 7'ye kadar çizilmez.

#### 10.9 Parçalar

Sıra: **a** ve **d** hemen (birbirini beklemez), sonra **b1**, **b2**, **c**.

| Parça | İçerik | Beklediği | Denetim | Satır |
| --- | --- | --- | --- | --- |
| **6-3d-2a** Eksik sütun | 10.8; WPS'in kendi tablosunda yeni satır | yok | Olağan | 400 |
| **6-3d-2d** Paket | `piping` 1.5.2: `describe`: `isometric` türünde `revision`, `spool` türünde `company`; `qc_engineer` için `isometric` ve `spool` üstünde `create`. Elle tutulan rol tabloları, karar 0020 ve özeti | yok | **Sıkı** (yetki) | 300 |
| **6-3d-2b1** Sunucu | S9, S10 (§7), `alike.ts` | yok; ekranda bir şey değişmez | **Sıkı** (yetki, gizlilik) | 900 |
| **6-3d-2b2** Ekran | 10.2 ile 10.6, uyarı kutusu dahil: kutusuz ara hal yayımlanmaz | b1, d | **Sıkı** (yanlış kayda bağlama) | 1.600 |
| **6-3d-2c** Telefon sayfası | 10.7 | b2 (sayfadaki soru için) | **Sıkı** (veri kaybı) | 1.500 |

**b2, d olmadan da doğru çalışır, ama eksiktir:** kutuda yalnız numara yazar ve hazır rollerde kalite mühendisi düğmeyi görmez. Eski sürümle kurulu projede bu kalıcıdır; yetki "Roller" ekranından verilir. Revizyon farkı cümlesi pakete bağlı değildir, kayıt okunarak yazılır.

**d'nin notları (25 Aralık 2026, yazıldı):**

- **`line` `describe` içine yazılamadı:** `describe` bağ taşımaz, iki doğrulayıcı da reddeder (`docs/03`, "Listede ayırt etmek"). Hattı göstermek kuralın, seçenek cevabının ve ekranın genişlemesini ister; bu parçaya alınmadı. İzometrinin yanında Revision, spool'un yanında firması durur.
- Kalite mühendisi bütün kayıtları görür (`party_scope: all`): firması boş açtığı izometri de ona açık kalır. Kendi açtığını geri alması silme yetkisi istemez; başkası içine yazdıysa geri alamaz.
- Isometrics ve Spool list'te de "Yeni" satırı kazanır; hücreleri yalnız yeni satırda yazılır (`only: "create"`), var olan satırlar ona kapalıdır.
- Eski sürümle kurulu projede hiçbir şey değişmez (`earlier-version.db.test.ts`).

#### 10.10 Kabul ölçütleri

**a**
- [ ] Kaynak mühendisi Qualifications'ta satırdan sertifika açar; Certificate date boşken satır kaydolmaz. Açamayan rolün cevabı harfi harfine aynı kalır. NDT request'te düğme çıkmaz.
- [ ] WPS'te sahip boş gelir ve taşınmaz; ana yüklenici seçilince uyarı, var olanı çevirirken onay çıkar.

**d**
- [x] Yeni projede kalite mühendisi izometri ve spool açar; değiştiremez, silemez, kendi açtığını geri alır. Inspector ve taşeron açamaz.

**b1**
- [ ] `opens` yalnız Isometric ve Spool'da, yalnız açabilende vardır; kapalı ya da salt okunur alan adıyla geçmez. İsteği elle gönderen yetkisiz 403 alır.
- [ ] 10.4'ün tablosu aynen geçer; beş düzende (sıralı, sıfırsız, ünite ve alan parçalı, sayfalı, spool) sıradaki 200 numaranın hiçbirinde uyarı yoktur; sıfırsız düzende basamak sayısının arttığı ilk numara dışında.
- [ ] Görülmeyen kayıt yalnız açma denemesinin "Bu numara kullanılıyor" cevabıyla anlaşılır; `near` cevabı, o kayıt hiç yokmuş gibidir. Araya giren gizli kayıtların sayısı görünen 100 komşuyu değiştirmez; görülmeyen dayanak, hiç olmayanla aynı cevabı alır.
- [ ] Yalnız kendi firmasına kayıt açabilen rolde `opens` o firmayı baştan yazılı ve kilitli verir; ötekilerde firma için hiçbir değer söylemez.

**b2**
- [x] Olmayan izometriyle dört satır durmadan yazılır; tek soru çıkar, tek cevapla dördü bağlanır, birer kez ve ekranda duran hat, çap ve spool'la kaydolur. "Var olanı kullan" için de böyledir.
- [x] Hiçbir geç cevap odağı, Enter'ın anlamını ya da bir düğmeyi değiştirmez: `near` cevabı her tuş arasında geciktirilerek sınanır. Basış ile pencere arasında yazılan harf hiçbir hücreye girmez. Basıştan hemen sonra yazılan `10` Revision'a bütün olarak girer; cevap iki harf arasında gelse de.
- [x] Spool açılırken başkası satırlardan birini başka izometriye taşır: o satıra hiçbir şey yazılmaz, söylenir.
- [x] Pencere, soruyu taşıyandan başka bir satırdayken açılıp kapanınca kişi durduğu hücreye döner; başlanmamış satırı silinmez.
- [x] İzometrisi değiştirilen satırda duran spool adı yeni izometride kendiliğinden aranır.
- [x] Sorulmadan izometri ya da spool açılmaz; firma alanı boş gelir (tek istisna: yalnız kendi firmasına kayıt açabilen rol, 10.3).
- [x] İki kişi aynı izometriyi aynı anda açar: tek kayıt olur, ikisinin satırları bağlanır, farklı revizyon söylenir. Cevabı kaybolan istek ikinci kayıt açmaz.
- [x] Ctrl+Z önce satırları, en son izometriyi sorar; başka kaynak bağlıysa izometri silinmez ve söylenir.

**c**
- [x] 390 pikselde on kaynak "Kaydet ve sıradaki" ile girilir, hepsi bir kez kaydolur; çift dokunuş tek kaynak açar. Yatay kayma yoktur, dokunma yeri en az 44 pikseldir.
- [x] X, geri tuşu (üç yoldan da), listenin yenilenmesi ve bağlantının kesilmesi yazılanı sormadan silmez. Android'de elle denenir (**denenmedi**).

**Süreler:** pencerenin çerçevesi 0,1 sn, alanları 0,5 sn; `near` 100.000 izometride 0,3 sn; sorunun görünmesi hücreden çıktıktan sonra 0,5 sn.

**Testler:** saf `alike.test.ts` (tablo ve düzenler); `near` ve yetkisi gerçek PostgreSQL'de, elle hesaplanan beklentiyle; `view-hidden.test.ts` ve `ready-roles-writes.test.ts` satırları; `new-rows-random.test.tsx` ve `lookup-random.test.ts` içine "dayanağı değiştir", "aç", "var olanı kullan", "başkası açtı", "cevap kayboldu", "vazgeç", "Ctrl+Z" adımları; tarayıcıda `cell-opening.spec.ts`, `phone-new-record.spec.ts`.

**Bozma testleri:** sıfırlar ayraçtan sonra bir bütün olarak atılır; komşu numarada uyarılır; görünmeyen benzer söylenir; yetki 100 sınırından sonra uygulanır; dayanak yalnız `near`'dan ya da yalnız satırdan okunur; geç cevap kutu ekler ya da odak alır; kutu varken Enter açar; satırlar `added`'dan önce aranır; yalnız ilk satır bağlanır; metni aynı, izometrisi başka spool da bağlanır; "var olanı kullan" olağan `lookUp` çağırır; `ISO-01031/SP-03` bütün olarak ad olur; firma dolu gelir (yalnız kendi firmasına açan rol dışında); sayfa açıkken `stand(null)` yazılır; ikinci dokunuş yeni satırı kaydeder; bölmede geri tuşu `cancel` çağırır.

#### 10.11 Deneme adımları (proje sahibine)

1. Weld log'da "Yeni Weld"e basın, Isometric'e programda olmayan bir numara yazıp yazmayı sürdürün; üç satır girin. Altta tek soru çıkmalı.
2. "Yeni Isometric aç"a basın, Revision yazın, Area seçin, Line'ın numarasını yazın, taşerona dokunun, Enter'a basın. Satırlar o Area ve Line ile kaydolmalı, izometri Isometrics'te görünmeli. (Area ve Line yalnız `piping` 1.6.0 ile açılan projede sorulur.)
3. Var olan bir numarayı sıfırı eksik yazın (ISO-1004). Program doğrusunu önermeli; Enter'a basmak hiçbir şey açmamalı.
4. Telefondan "Yeni Weld"e basın, iki kaynağı peş peşe girin; bir kutuya yazıp telefonun geri tuşuna basın: yazdığınız durmalı.

#### 10.12 Sunucu tarafının notları (6-3d-2b1, 25 Aralık 2026)

Kod: `libs/engine/src/records/model/alike.ts` (ölçüt), `records/read/near-numbers.ts` (sorgular), `access/opening.ts` (`opens`). Ekranda bir şey değişmedi.

- **Bir cevap tek şey söyler.** Aynı numara varsa biçime bakılmaz; rakamları aynı kayıt önerildiyse örnek numara yazılmaz. Örnek, numara sırasında bir önceki görünen numaradır, önünde yoksa bir sonraki.
- **Dayanaksız spool sorusu boştur:** `with` yoksa, görünmüyorsa, silinmişse ya da iki ayrı izometri söylüyorsa cevap aynıdır.
- **Rakamı olmayan numara** (`SPARE`) yalnız harfleri aynı olanla eşleşir, rakamı aynı diye bir şey önerilmez. Yalnız 0 ve 1 taşıyan numarada (`ISO-10`) eleme, içinde rakam olmayan kayıtları da dışarıda bırakır.
- **Harf olarak kalan yazım yanlışları** söylenmez, çünkü önünde harf vardır ya da ardından rakam gelmez: `SPO1`, `SPL-I`, `ISO-0101O`, `ISO-l013` (küçük L). Biçimi komşularına benzemiyorsa sarı yazı yine çıkar.
- **`opens` yalnız penceresi kurulabilen türde vardır:** numara tek bir metindir (WPS'in sahibi gibi ikinci parça yoktur), dayanağı satırdan okunur, sorulacak her zorunlu alan metin, sayı, seçim ya da firmadır. Zorunlu alan kişiye kapalıysa `opens` hiç yoktur ve neden söylenmez (doğrulayıcı böyle bir rolü zaten reddeder).
- **Yalnız kendi firmasına açan rol:** `preset` firmasını kilitli verir. Kişinin başkasına da açabilen ikinci bir rolü varsa kilit yoktur; boş bırakılırsa motor yine kendi firmasını yazar. Türün sahibi olmayıp yalnız ikinci firması varsa motor onu kendisi yazmaz, pencere göndermelidir.
- Spool'da pencere yalnız taşeronu sorar, zorunlu alan yoktur.

**Süre** (`node bench/records/run.ts --near`; 100.000 izometri, 80.000 spool; satır güvenliği ve yetki süzgeci açık; ortanca, parantezde en uzun; ms, sınır 300):

| Kişi | İzometri | Spool |
| --- | --- | --- |
| Bütün izometrileri gören | 62 ile 90 (114) | 55 ile 61 (65) |
| Yüzde birini gören, projeye dağılmış | 89 ile 140 (153) | 125 ile 164 (178) |
| Yüzde birini gören, sırada yan yana | 87 ile 187 (203) | 2 |
| Hiçbirini görmeyen | 133 ile 182 (195) | 2 |

Göç ve dizin gerekmedi.

Testler: `alike.test.ts` (10.4'ün tablosu, öteki örnekler, beş düzen), `opening.test.ts`, `view-hidden.test.ts`, `ready-roles-writes.test.ts`; gerçek PostgreSQL'de `records-near.db.test.ts` (rastgele projeler, elle hesap `near-by-hand.ts`; dar rolün cevabı, gizli kayıtları hiç olmayan ikinci bir projeninkiyle karşılaştırılır; `NEAR_WORLDS=70` uzun koşudur) ve API'de `near.db.test.ts`.

#### 10.13 Ekranın notları (6-3d-2b2, 25 Aralık 2026)

Kod: `grid/write/sought.ts` (yeniden arama, dayanak denetimi, sonucun sayımı), `openings.ts` ve `missing-cells.ts` (hangi hücre sorulur, kaç satır bekler), `MissingStatus.tsx` (durum satırı), `form/OpenRecordDialog.tsx` (`RecordFormDialog`'un üstünde ince bir katman), `modules/use-open-target.tsx` (pencereyi yazma parçasının ardından yükler). İkinci kuyruk, istek yolu ya da form yoktur: numaranın hücresine kimliği yalnız `store.seek` koydurur, o da `retried` yolundan geçer.

- **Hücre soru olur mu, çizilirken hesaplanır:** aranmış ve bulunamamış ad, `write.opens` taşıyan sütun, arandığı dayanak hâlâ satırda. Dayanağın henüz bilinmediği hücre (izometrisi aranıyor ya da kaydoluyor) soru değildir, bekler.
- **Toplu yeniden arama satırın geri kalanını tazelemez.** Kişinin "Yeniden dene"si, baktığı satırın o anki halini esas alır; toplu aramada kimse o satırlara bakmamıştır. Araya başkası girdiyse ad bulunur ama yazılmaz, "Siz yazarken bir başkası bu satırda..." diye sorulur ve "bağlanamadı" sayılır. Tablo, başkasının değişikliğini daha okumamışken de böyledir.
- **Bağın kimliği yalnız arandığı dayanakla geçerlidir** (`found-beside.ts`, tek yer). Yeni satırın izometrisi değişince ISO-01001'de bulunmuş SP-01'in kimliği düşer, yazılan SP-01 durur ve yeni izometride kendiliğinden aranır; orada yoksa açma sorusu çıkar. Bağ, neyin yanında bulunduğunu yanında taşır (`beside`, sekme deposunda da; yalnız kimlikler). Bu yüzden yol fark etmez: izometri elle değişse de, kaydolmuş satırın kaydedilmeyi bekleyen izometrisi sonraki satıra taşınsa da aynı kural işler. İzometri boşaltılınca kimlik durur, yeni bir izometri yazılınca sorulur. Satırla gelen ve izometriye bağlı (`with`) değer, izometri elle değişince bugünkü gibi boşalır. Satır, adı yeniden aranırken kaydolmaz: gönderilmeye hazır olup olmadığına ancak bu sorulduktan sonra bakılır (`write-store.ts`), yoksa spool'suz kaydolurdu. Önceleri eski kimlik kalıyor, satır "uyuşmuyor" diye reddediliyordu. Kişi, izometri daha aranırken eski spool'un üstüne başkasını yazmışsa yalnız onun yazdığı aranır ve hücrede o görünür; alttaki eski spool gönderilmez, ancak kişi yazdığını Esc ile bırakırsa geri gelir ve o zaman yeni izometride aranır (26 Aralık 2026).
- **Satır reddedilmiş olsa da içindeki izometri dayanak sayılır:** onun yanında aranan spool sorulabilir.
- **Geri alınca ya da yineleyince "açıldı, bağlandı" cümlesi kalkar.**
- **Dayanağı kişi değiştirince** (yazarak ya da geri alarak) ad kendiliğinden aranır ve geri alma sırasında dayanağının önüne geçer: önce spool, sonra izometri geri gider.
- **Sorulan numara, Enter'la açılan sonraki satırda hata sayılmaz:** imleç izometriye değil numaraya iner, satırlar durmadan yazılır. Açamayan kişide hücre hatadır, imleç bugünkü gibi oraya iner.
- **Listede olmayan satır:** başka izometri yazılınca satırla gelen eski spool ekranda gizlenir; "Kaydedilmedi" listesinde de artık söylenmez.
- **Geri gelen değer** (251. karar, 2 Ocak 2027): pencerede "Var olanı kullan" ile önceki satırın izometrisi yeniden seçilirse gizlenen spool geri gelir, ama satır hemen kaydolmaz. Değer `came_back` nedeniyle işaretlenir, satır "Kaydedilmedi" listesinde durur; kişi satıra girip çıkınca (Enter, Tab ya da başka hücre) kaydolur. Kişi o sırada zaten satırdaysa işaret konmaz: değeri görür, satır çıkınca kaydolur. Gerekçe: kaydolan, kişinin ekranda gördüğü değerdir. Vazgeçilenler: spool'u boş bırakmak (yeniden yazdırır), hemen kaydetmek (görülmeyen değer kaydolur).
- **Düğme yalnız sorudan başka bir eksik varsa "1 satır kaydedilmedi" der.** Yalnız numarasını bekleyen satır soruyla söylenir, iki kez sayılmaz.
- **Pencere tablonun yanında kapalı durur:** pencere açılırken açık kutudaki yazı önce hücreye yazılır; o yazış numarayı değiştirdiyse pencere açılmaz. Yetki o arada değişirse pencere kapanır ve kendiliğinden yeniden açılmaz.
- **Yeni gelen düğme ilk yarım saniye fare ve parmak almaz**, Enter alır. Hiçbir şey yazılmamış pencerede Enter ilk 0,7 saniye bir şey açmaz: listede iki kez Enter'a basan, zorunlu alanı olmayan spool'u açardı.
- **Kapalı firma kutusunda Enter "Aç"tır;** tarayıcı bunu kendisi yapmadığı için pencere yapar. Açık listede Enter yalnız seçer.
- **"Satırdaki firma",** satırda tek bir firma sütunu varsa ya da biri kaydı kimin göreceğini söylüyorsa bilinir. Birden çoksa öneri yoktur.
- **Yalnız kendi firmasına açan, ama başkasına da açabilen ikinci rolü olan kişide** kutu boştur, altında "Firma seçilmezse kayıt sizin firmanıza açılır" yazar: motorun yaptığı budur.
- **`id_taken`** (cevabı kaybolan ilk deneme kaydolmuş, kişi sonra alanı değiştirmiş) `key_taken` gibi söylenir: satırlar bağlanır, kullanılmayan alan yazılır.
- Geri alma adımı `of` ile türünü taşır; istek o türle ve sütunsuz gider. Silinen izometri tablonun satırı sayılmaz.

**Bilinen**

- Firma listesi ilk 50 firmayı gösterir (seçenek rotasının sınırı). Satırdaki firma listede yoksa da seçilebilir.
- Alanların sırası sunucudan gelir (yol adına göre): önce Erection, sonra Fabrication.
- Spool list'te bekleyen izometri, Weld log'dan açılınca kendiliğinden bağlanmaz (başka türün satırıdır); orada soru durur, "Yeniden ara" bağlar.
- Pencerenin kodu yüklenemezse soru düğmesiz durur, beş saniyede bir yeniden denenir.
- Sayfa yenilendikten hemen sonra, listeden seçilmiş spool'un adı daha sunucudan gelmemişken izometrisi değişirse ad gelince aranır; satır o arada gönderilirse sunucu "uyuşmuyor" der, yanlış kayıt oluşmaz.

**Ölçüm:** yerel gerçek sunucu, gerçek Chrome: sorunun görünmesi hücreden çıktıktan 82 ms sonra (sınır 500), pencere ve ilk alanı basıştan 22 ms sonra (sınır 100 ve 500). `near` süreleri 10.12'dedir. Sıkıştırılmış JS: ilk açılış 220,6 KB (öncesi 219,9), yazma parçası 52,1 (48,7), pencerenin kendi parçası 2,8 KB.

Testler: `sought.test.ts` (denetimlerin senaryoları adlarıyla: E1, S3, O6), `lookup-random.test.ts` (aç, başkası açtı, var olanı kullan, belirsiz kapandı; `ROUNDS=1500` uzun koşu), `open-record.test.tsx` (pencere, tuşlar, geç cevap), `new-rows-random.test.tsx` (aç, vazgeç, başkası açtı, cevap kayboldu, var olanı kullan); gerçek sunucuda `apps/api/src/records/cell-opening.db.test.ts` (iki kişi, taşınan satır, geri alma); tarayıcıda `e2e/tests/cell-opening.spec.ts`.

#### 10.14 Telefonun notları (6-3d-2c, 25 Aralık 2026)

Kod: `grid/use-row-page.tsx` (hangi satırın sayfası açık; yazma parçası yeniden kurulsa da durur), `grid/write/NewRowPage.tsx` (sayfa), `row-fields.ts` (saf: hangi alan ilk bakışta, hangisi katlı), `RowField.tsx`, `RowPageNotes.tsx` (altta söylenenler), `RowQuestion.tsx` (çıkarken), `use-quiet.ts` (çift dokunuş), `ui/back.ts` ile `routing.ts` içindeki `holdBack` (geri tuşu). İkinci kuyruk, istek yolu, okuyucu ya da form yoktur: satır `addRow`'un taslağıdır, kutu `CellEditor`, soru `MissingStatus`, pencere b2'ninkidir. Sunucuda ve pakette bir şey değişmedi.

- **İlk bakışta:** önce numaranın parçaları, sonra `carry` ile `with` alanları ve zorunlular, tablodaki sırayla. Satırla birlikte bir değer gelmişse (süzgeçten) alanı da buradadır: kaydolacak değer katlı kalmaz. "Öteki alanlar"ın yanında kaçının dolu olduğu yazar.
- **`stand`:** sayfa açıkken tablo hiç yazmaz (`isPaged`), sayfanın satırını yalnız sayfa söyler. Yetki değişip yazma parçası yeniden kurulursa sayfa aynı satırla geri gelir; açık kutudaki yazı alanında kırmızı durur.
- **Kaydet ne zaman tutar:** zorunlu alan boşsa ya da alanda bilinen bir hata varsa. Alan katlıysa bölüm açılır. **Sorulan numara hata sayılmaz** (masaüstündeki gibi, §10.13): "Kaydet ve sıradaki" durmaz, satır tabloda numarasını bekler. Aranmakta olan ad düğmeyi tutmaz, satır sonucunu bekler.
- **Çıkarken "Tabloda dursun".** Kaydedilemeyecek satırda "Kaydet" düğmesi çıkmaz sokaktı: kişi yazdığını silmeden sayfadan çıkamazdı. Orada üç düğmeden ilki "Tabloda dursun"dur; satır altta "1 satır kaydedilmedi" diye durur. Kaydedilebilen satırda karardaki üç düğme aynıdır.
- **Sayfadan yazılan satır, üstünde hatalı alan durdukça hiçbir yoldan kaydolmaz** ("Tabloda dursun", sayfanın kapanması, arkaya atılma, yenileme); alan isteğe bağlı olsa da. Aranmakta olan ad da sonucu gelene kadar satırı bekletir. Alan düzelince ya da boşalınca olağan kural sürer. Taslak bunu `draft.isOfPage` ile taşır, sekme deposunda da durur; sayfası bir kez açılan satır geniş ekranda da böyledir. Kural yalnız `drafts.ts` içindeki `holding`'dedir. Tabloda numaranın altında ne beklediği yazar: "Bekliyor: Diameter". Bir başka hücreyle gelen ve o hücre değişmekte olduğu için gösterilmeyen değer orada sayılmaz; olmayan bir numara dondurulmuş sütundaysa kendisi "?" ile söyler, değilse onun da adı yazar. Tablonun altında yazılan satır eskisi gibidir: okunamayan isteğe bağlı alan satırı tutmaz, hücre olarak listelenir.
- **Geri tuşu üç yoldan** (`cancel`, haber vermeden `close`, geçmişte geri) aynı işi yapar ve yalnız en üstteki katmanı kapatır. Geçmişte geri gidilince adres geri konur, sayfa yeniden çizilmez. Tarayıcı iki geri adımı birleştirirse aradaki sayfanın adresi de geri konur (o sayfanın geçmiş satırında sakladığı süzgeç konmaz; tarayıcı `navigation` vermiyorsa adres de konamaz). Chrome `popstate` dinleyicilerini kayıt sırasıyla çağırır, `capture` öne geçirmez: bu yüzden `holdBack` her dinleyiciden önce kaydolur. Tablonun bölmesi de böyledir; geçmiş, süzgeç ve sütun pencereleri değildir (`docs/bekleme-listesi.md`).
- **Çift dokunuş:** iki kaydet düğmesi sayfa, satır, pencere ya da soru değiştikten sonra 0,7 saniye, bölme kapandıktan sonra 0,35 saniye basış almaz ve o sürece soluktur (`aria-disabled`); sorunun düğmeleri de 0,7 saniye almaz. Hepsinde 0,7 iken "Tamam"dan hemen sonra basılan "Kaydet ve sıradaki" sessizce yutuluyor, hızlı girenin önceki kaynağı kaydolmuyordu. Sayfa yeni açılmışsa alanlar da almaz: "Yeni Weld"e çift dokunuş, altına denk gelen alanı açıyordu.
- **Sonradan gelen hiçbir yazı alanları ve düğmeleri oynatmaz:** "kaydedildi", "bulunamadı, Yeni … aç" ve sunucunun bildiği adın hatası düğmelerin hemen üstünde, alanların üzerine yukarı doğru büyüyen bölümde durur (`RowPageNotes.tsx`, `use-notes-room.ts`); o bölümde bir şey değişince düğmeleri 0,8 saniye basış almaz ve soluktur. Yazılanı okuyamayan programın hatası (sayı, tarih) kişinin kendi "Tamam"ıyla geldiği için alanın altında kalır. "Eğik yazılanlar…" satırın geldiği anki halini söyler, yazdıkça gitmez. Yüksekliği 500 pikselden az ekranda çizilmez, ekran okuyucuya kalır.
- **Bölmede Enter** sonraki alana geçer ve satırı onaylamaz; onay yalnız düğmelerdir. Fiziksel klavyede alanın üstünde yazılan harf kutuyu açar.
- **Taşıma** kişinin az önce kaydettiği satırdandır, tablonun son satırından değil: ikisi yalnız eski bir taslak sayfadan açılınca ayrılır.
- **Tabloda** birleşik numara hücresi yeni satırın ✓ işaretini, hatasını ve "?" işaretini gösterir; henüz kayıt olmayan satırda dokununca sayfa açılır. "Hücreye git" de oraya götürür.

**Bilinen**

- Gerçek telefonda denenmedi. Tarayıcı testleri Chrome'un telefon boyutunda ve dokunuşla koşar; Android'in geri tuşu olay gönderilerek taklit edilir.
- Alanların sırası tablonunkidir (Firma, Area, Line, Weld type...); resimdeki sıra biraz farklıydı.
- Yetki ya da tanım değişip tablo baştan okunursa sayfa tabloyla birlikte bir an gider, okununca aynı satırda, aynı alanda geri gelir; satır arada gönderilmez, yalnız "Kaydet" ile gider (184. karar, 31 Aralık 2026; önce sayfa kapanıyor, bütün satır kendiliğinden kaydoluyordu). O sırada açık olan kutu kapanır, yarım yazı alanında kırmızı durur. Kişi başka ekrana geçerse, tablo ona kapanırsa ya da ekleme yetkisi kalkarsa sayfa kapanır ve satır tablonun kuralına uyar (bütünse gönderilir, eksikse durur).
- Sayfada "Geri al" yoktur, tablonun altındadır.
- Tablo sitenin ilk sayfasıysa (yer iminden) geri tuşu siteden çıkarır; kaydedilmemiş yazı varken tarayıcı önce sorar.
- Eğik değer sayfada ekran okuyucuya "hazır geldi" diye söylenir; geniş ekrandaki tabloda yalnız bandın cümlesi vardır, hücre hücre söylenmez.

**Ölçüm:** sıkıştırılmış JS (derleyicinin yazdığı): ilk açılış 224 KB, yazma parçası 58 KB; sayfanın kendisi yazma parçasındadır. 10.13'teki sayılar 220,6 ve 52,1'di; aradaki düzeltmeler de bu farkın içindedir.

Testler: `row-page.test.tsx` (denetimin senaryoları adlarıyla: Y7, Y8, O1), `row-page-holds.test.tsx` (hatalı alanın tuttuğu satır, soluk düğmeler), `row-fields.test.ts`, `row-page-random.test.tsx` (`PHONE_SEEDS=200` ile uzun koşu), `routing/hold-back.test.ts`, `edit-sheet.test.tsx`; tarayıcıda gerçek sunucuyla `e2e/tests/phone-new-record.spec.ts`.

## Proje sahibinin cevapları (23 Aralık 2026)

| Soru | Cevap | Nerede |
| --- | --- | --- |
| Kaynakçı numarası tek kişiye mi ait | Evet, projede eşsizdir; numarayı ana firmanın kaynak mühendisi verir. Aday kaynakçı deneme numarası (T001) taşır, geçince kaynakçı numarası alır | §3; kuralı karar 0025 |
| Ayrılmış ya da aday kaynakçı yazılırsa | Ayrılmış yazılabilir, ama kaynak tarihi ayrılma tarihinden sonra olamaz: ret. Aday yazılamaz: ret | §3; kuralı karar 0025 |
| Çap nasıl yazılır | `3/4` diye yazılabilir, kayda 0,75 geçer. `3/8` ayrıca söylenmedi: üç basamak tutulur | §2 |
| Peş peşe girişte önceki satırdan ne gelir | "Önerdiğin gibi ilerle": firma, alan, hat, izometri, spool, tip, atölye/saha, çap, et kalınlığı, boru sınıfı ve akışkan gelir, numara bir artar; heat numarası, tarih, WPS ve kaynakçı gelmez | §5 |
| Kaynağın izometrisi ile spool'unun izometrisi ayrı olabilir mi | Olamaz, sunucu reddeder (`link_mismatch`). **Bunu ayrıca adıyla onaylamadı;** "önerdiğin gibi ilerle" sözüne dayanır | §3 |

## Varsayılanla ilerlenen sorular

Sorulmadı ya da ayrıca cevaplanmadı; öneri uygulanır, proje sahibi değiştirebilir.

1. **Yeni kaynakları kim, nerede giriyor?** Ofiste, bilgisayarda; telefonda hücre düzeltilir ve tek tük kaynak eklenir.
2. **Listede olmayan izometriyi, kaynağı giren kişi açabilsin mi?** Cevaplandı (25 Aralık 2026, 129): kalite mühendisi de açar, Inspector açamaz (§10.1).
3. **Kaynak tarihine yarın ya da sonrası yazılırsa?** Cevaplandı (24 Aralık 2026, aşağıda): uyarır, engellemez; planlanan tarihte uyarmaz.

## 24 Aralık 2026'nın iki kararı

Proje sahibi iki soruyu cevapladı. Sunucu ve tanım tarafı yazıldı; ekranın uyarıyı ve cümleyi göstermesi 6-3c'dedir.

**1. İleri tarih.** Yalnız yapılmış işin tarihinde (Fit-up date, Weld date, Test date) uyarılır ve değer yine kaydedilir. NOI date gibi planlanan tarihte uyarılmaz. Hangisinin hangisi olduğu tanımdadır: tarih alanı `"happened": true` taşır, tablo onu yazılabilen sütunun `write` nesnesinde gönderir. Ekran, `isAhead` ile `happened` birlikteyse uyarır.

- **İşaretsiz tarihte uyarı yoktur.** Karar "yalnız yapılmış işte" der ve yanlış uyarı pahalıdır: her NOI date'te çıkan uyarıya kimse bakmaz olur, doğru olanı da kaçar. İşareti unutulan alanda bugünkü hal sürer, veri bozulmaz. Tersi seçilseydi eski paketle kurulmuş projede NOI date de uyarırdı.
- Yalnız `date` alanı taşır. `false` yazılmaz (`slots` gibi). Kuralı şema koyar, ayrı doğrulayıcı denetimi yoktur.
- Bitiş ve hedef günleri (Expiry date, Due date) işaretsizdir. Belirsiz olanlar da öyle: analiz raporunun dönemi, NDT request'in Request date'i, test paketinin Test release date'i. Hava kaydının günü de işaretsizdir: ölçülen gün gibi önümüzdeki günlerin tahmini de oraya yazılır.
- `core` 1.2.1, `welding` 1.3.1, `piping` 1.5.1. Alan ve yetki değişmediği için üçüncü basamak arttı; 1.7.0 karar 0022'nindir. Eski sürümle kurulu projede işaret yoktur, uyarı çıkmaz.
- Ekleme penceresinin tanımı (karar 0023 §3) işareti taşımaz: karar hücreye yazma içindir.

**2. Birleşik numara.** Bağ hücresine kısa numara da (`SP-01`) bütünü de (`ISO-01001/SP-01`) yazılır. Çizginin yanındaki boşluk önemsizdir. Kural türe özel değildir: anahtarı başka bir kayda bağla başlayan her türde aynıdır.

- **İlke: yanlış kayda sessizce bağlanmaktansa reddedilir.** Yazılan, kişinin gördüğü başka bir kaydın bugünkü tam numarasıysa onun yerine başka kayıt aranmaz.
- Önce gösterildiği gibi yazılan aranır, bulunamazsa çizgilerin yanındaki boşluklar atılarak. İçinde çizgi olan numara (`C/1`) böylece yazıldığı gibi bulunur; iki kayıt aynı harflere düşerse `many` döner.
- **Boşluk atılarak bulunan kısa numara, başka izometrideki bir kaydın tam numarasıyla da uyuşuyorsa bağlanmaz.** İzometri `C`'nin `1` numaralı spool'u ekranda `C / 1` yazılır; P-1 satırına bunu yazan kişi P-1'in `C/1` spool'una bağlanmaz, `elsewhere` alır. P-1'in hücresinin gösterdiği `C/1` ise o spool'dur.
- **Eski numara, ancak o numarayı bugün taşıyan ve kişinin gördüğü bir kayıt yoksa aranır.** Yanlışlıkla ISO-1'de açılan spool ISO-2'ye taşınır, ISO-1'e doğru SP-01 yeniden açılırsa, ISO-2 satırına yazılan `ISO-1/SP-01` taşınan spool'a bağlanmaz. Bugünkü sahibi kişiye görünmüyorsa ya da silinmişse hiç yokmuş gibi davranılır: eski numara aranır. Yoksa cevap gizli kaydı ele verirdi.
- **Yazılan izometri satırdakinden başkaysa cevap `elsewhere`'dir**, kayıt yazılmaz ve kimliği dönmez. `missing` dönseydi ekran "bu numarada spool yok" derdi, oysa spool vardır ve kişi onu listede görür. Gizli kaydı ele vermez: yalnız kişinin gördüğü kayıt için söylenir; görünmeyen, silinmiş ve olmayan `missing`'dir. Satırdaki izometri kişiye kapalıysa ya da yoksa da `missing` döner.
- `elsewhere` yalnız bugünkü numaranın tamamı yazılınca söylenir. Kısa numara (`SP-07`) bu izometride yoksa `missing`'dir. Eski numaranın kaydı bugün başka izometrideyse de.

Dört resim onaya sunulur: yazarken, hata olunca, yeni kaynak, telefon. Orada sorulacak: yazılamayan hücrelerin açık gri olması uygun mu?

## Parçalar

| Parça | İçerik | Beklediği | Denetim |
| --- | --- | --- | --- |
| **6-3a Tanım ve sunucu** | S1, S4, S5 | 5-0b, 5-3b, 5-4b; karar 0025; paketlerin sürüm sırası | **Sıkı** (yetki, şema) |
| **6-3b-1 Okuyucu ve iletiler** | `read-cell.ts`, `refusal-text.ts`, motorun saf girişi. **Hemen başlayabilir;** kapsamı aşağıda | | Olağan; yanlış okuma bozma testiyle |
| **6-3b-2 Kuyruk** | `pending.ts`, `write-store.ts`, `base`, çakışma, sekme deposu; sahte sunucuyla | 5-4a (gerçek cevap biçimi) | **Sıkı** (veri kaybı, yanlış kayda ve yanlış kişi adına yazma) |
| **6-3c Hücre** | Düzenleyiciler, tuşlar, haller, hata listesi, kilitli görünüş, telefon bölmesi. **İlk görünen sonuç** | 6-3a, 6-3b-2, 6-1c-1 | Sıkı |
| **6-3d Yeni kayıt** | İki parça. 6-3d-1: satır bölümü, taşıma, `key_taken`. 6-3d-2: §10, beş alt parçasıyla (2a yazıldı) | 6-3c | Sıkı |

6-1c-2 (süzgeç) beklenmez; "süzgeçten gelen değer" o gelince çalışır. Sonraki: 6-4.

### 6-3b-1'in kapsamı

**Girer:**

| Dosya | Ne |
| --- | --- |
| `libs/engine/src/records/model/web.ts`, `package.json` içinde `"./records"` | `checkValue`, `FIELD_CODES`, `LIMITS`, `foldKey`, `cleanText`, `plainNumber`, alan tipi ve kayıt ekleme penceresinin cümlesi (`compileSentence`, `sentenceOf`; karar 0023 §3). Veri tabanı ve tanım doğrulayıcısı bu girişten gelmez (`web-entry.test.ts`): `jsonEqual` hafif girişe (`@qualitek/definition/json`) taşındı |
| `apps/web/package.json` | `@qualitek/engine` iş alanı bağımlılığı; dışarıdan yeni bağımlılık yoktur |
| `apps/web/src/grid/write/read-cell.ts` | `readCell(metin, kural, { locale, today, now })`; sayı `read-number.ts`, gün `read-day.ts`, seçenek `match-options.ts`, kural tipi `cell-rule.ts` |
| `edit-text.ts` | Hücre düzenlemeye açılınca kutuya yazılan metin: okuyucunun tersi, binlik ayraçsız ve birimsiz. Tablonun **gösterdiği** metin (`12.000`) kutuya konmaz |
| `refusal-text.ts`, `messages-write.ts` | §4'teki bütün kodların iki dilde cümlesi. `messages.ts` içine katılmaz: ilk açılışta yüklenmesin |

```ts
type CellRule = {
  type: string; unit?: string; required: boolean; many?: boolean; inKey?: boolean
  decimals?: number; min?: number; max?: number; pattern?: string
  options?: readonly { id: string; label: Label; active: boolean }[]
}
type ReadCell =
  | { kind: 'value'; value: CellValue | null; isAhead?: true }  // null: boşalt
  | { kind: 'guess'; suggested: CellValue }     // yalnız başlangıcı tutan seçenek
  | { kind: 'lookup'; text: string }            // bağ, taraf, kişi
  | { kind: 'refused'; code: FieldCode | ReaderCode }  // ReaderCode: cell-rule.ts içindeki READER_CODES
```

- Kural nesnesi `viewDefinition` cevabına bağlı değildir (`write` 6-3a'da gelir); testte uydurma kurallarla sınanır.
- `readCell` değeri üretir ve `checkValue` işlevinden geçirir; `required` boş metinde sorulur.
- `today` dışarıdan verilir (projenin günü). İşlev saate, ağa ve React'a bakmaz.
- İleti işlevi `refusalText(kod, { locale, rule, target })`: örnek doğru yazımı da verir ("Örnek: 30.11.2026 ya da 30.11"). Reddedilen değer iletide geçmez. Eksik kod derlenmez. Karar 0025'in kodları o karar yazılınca eklenir.
- **Boyu:** okuyucu, iletiler ve motorun girişi birlikte 25 KB, sıkıştırılmış 9,1 KB. Bugün hiçbir sayfa çağırmadığı için derlenmiş siteye girmez; 6-3c onu tablo ekranıyla birlikte, ilk açılıştan ayrı yüklemelidir (6-1c-1 tabloyu ayrı parçaya koyar).

**Girmez:** kuyruk, `base`, çakışma, sekme deposu, düzenleyici, tuşlar, `viewDefinition` değişikliği, sunucu.

**Kabul:**

- [x] §2 tablosunun her satırı iki dilde; `1.250`, `1.234,5`, `1.234.567`, `6"`, `%10`, `1-1/2`, `3/8`, `0/0`; yılsız tarih yıl dönümünde iki yönde; 29 Şubat, 31 Kasım; iki haneli yıl.
- [x] Tam eşleşen kod, onunla başlayan ötekinden önce gelir (`bw` ile `bwr`); iki adla eşleşen metin `ambiguous_option` alır, ilki seçilmez. Yalnız başlangıcı tutan değer olarak dönmez.
- [x] Rastgele metinde ve bütün tiplerde: sonuç ya sunucunun aynen kabul ettiği bir değer ya da bir koddur; işlev hata fırlatmaz. Rastgele değerde okuyucu ile sunucunun `checkWrite` denetimi aynı kabulü ve aynı reddi verir (`same-as-server.test.ts`).
- [x] Hücreyi açıp Enter'a basmak değeri değiştirmez, iki dilde: `editText` yazar, `readCell` aynı değeri okur.
- [x] Motorun girişi veri tabanı ve tanım doğrulayıcısı kodu taşımaz; sıkıştırılmış 10 KB'nin altındadır.
- [x] Bozmalar: tek nokta binlik sayılır; ay öne alınır; yılsız tarih hep bu yıla yazılır; kesir yuvarlanır; `-` sessizce siler; ileti yanlış sınırı söyler.

### Kabul ölçütleri

**6-3a**
- [x] On bir hazır rolün her biri için Weld log'da `write` taşıyan sütunlar elle yazılmış tabloyla aynıdır; hiçbir kayıtta yazılamayan ya da gizli alan için `write` çıkmaz. `create` yalnız açabilene, kalıcı süzgeci olmayan görünümde çıkar.
- [x] Seçenek listesi `describe` alanlarını getirir; kapalı alan ve yalnız bağdan görülen türün alanları yoktur, varlıkları cevaptan anlaşılmaz. Spool listesi satırdaki izometrininkilerdir.
- [x] `create` içindeki `carry` ve `missing` yalnız kişinin gördüğü alanları sayar.
- [x] Bozuk `describe` ve `new_row` (olmayan alan, `shares` alanı, bağ olmayan alanda `with`) iki doğrulayıcıda aynı hatayı verir. Paketlerde de yazılıdır: `new_row` `piping` 1.5.0'da, kaynakçının `describe` satırı ve kaynak kayıtlarının inç alanlarında `decimals: 3` `welding` 1.3.0'da.

**6-3b-2** (6-3b-1'inkiler yukarıda)
- [x] Rastgele sıralarda (yazma, cevap, kaybolan cevap, kopma, 503, yenileme, sayfanın bellekten atılması, araya satır girmesi, başkasının aynı ve öteki alanı değiştirmesi) her değer **yazıldığı kayda ve sütuna** gider; hiçbir değer iki kez yazılmaz, sessizce kaybolmaz ve başkasının değerinin üstüne sorulmadan yazılmaz; son durum sahte sunucununkiyle aynıdır.
- [x] Bağlantı yokken yazılan hücreyi başkası değiştirmişse, tablo arada yenilenmiş olsa da sorulur; kaybolan cevaptan ve açık duran kutudan sonra da.
- [x] Yola çıkan isteğin gövdesi değişmez; sonraki değer arkasından gider. Kaybolan açma cevabından sonra numarayı değiştiren kişide kayıt bir kez açılır ve yeni numarayı taşır.
- [x] Aynı anda en çok iki yazma gider, bir kayda bir; anahtarı değiştiren tek başına.
- [x] §4'ün cevap tablosunun her satırı; kalıcı ret sırayı tıkamaz.
- [x] Oturum başka sekmede değişince hiçbir şey yazılmaz ve değerler ekranda kalmaz; ilk kişi dönünce sürer.
- [x] Sayfa yenilenince bekleyenler ve açık kutunun metni durur; çoğaltılan sekme ikinci kez göndermez; 12 saatlik kuyruk sorulur; çıkış sormadan silmez. (Çoğaltma ve yeniden yükleme Chrome'da denendi; kapatılan sekmeyi yeniden açmak ile "çıkış sormadan silmez" sorusunun kendisi 6-3c'nindir, sayısını `unsaved()` verir.)
- [x] Süzgeçte elli satırın değeri değişince sonraki sayfada atlanan satır yoktur; yazma sürerken satırların sırası değişmez. (Saf işlevler `steady-rows.ts` içinde sınandı; `row-store.ts`'ye 6-3c bağlar.)

**6-3c** (gerçek tarayıcıda)
- [x] §1'in tuş tablolarının her satırı; dört sütunun on satırı yalnız klavyeyle doldurulur; Enter dizinin başına döner.
- [x] Yazma sürerken tablo yenilenir, üste satır girer ve 500 satır kaydırılır: metin aynı kaydın hücresinde kalır.
- [x] Hatalı hücre kaydedilmez, yazılan metin durur, imleç serbesttir; liste nedeni söyler ve hücreye götürür; satır süzgeçten düşse de listededir.
- [x] "K-01" yazıp Enter'a basmak, liste gelmiş olsa da olmasa da K-014'ü yazmaz; okla seçilen yazılır.
- [x] Araya giren başkasının değişikliği işaretlenir ve söylenir.
- [x] Kilitli hücreye yazılmaz, Tab onu atlar; satırdan satıra değişen yetki doğru çizilir. Yalnız okuyan rolde düzenleyici ve gri zemin yoktur.
- [x] Esc sonra Tab tablodan çıkarır. Hata ekran okuyucuya bir kez söylenir; renk tek başına anlam taşımaz.
- [ ] 390 pikselde bölme klavye açıkken görünür kalır; 320 pikselde taşmaz (Chrome'un telefon boyutunda sınandı); iPhone ve Android'de elle denenir (**denenmedi**).

**6-3d**
- [x] Elli kaynak yalnız klavyeyle peş peşe girilir; hepsi bir kez ve kendi değerleriyle yazılır, her biri ayrı işlemdir.
- [x] Zorunlusu eksik ya da numara hücresi hatalı satır kaydolmaz ve kaybolmaz; onaylanmamış satır kaydolmaz; önerilen numarada Enter kaydeder.
- [x] İzometri değişince dokunulmamış bağlı değerler boşalır, dokunulmuşlar kalır. `W04R1`'den sonra numara önerilmez.
- [x] Dolu numara satırı taslakta tutar; görünmeyen kaydın kimliği ve yeri söylenmez.
- [ ] Olmayan izometri ve spool, telefonun sayfası: §10.10.
- [x] WPS'te sahip boş gelir, taşınmaz; ana yüklenici seçilince uyarı, çevrilirken onay çıkar. (WPS'in kendi tablosunda, gerçek tarayıcıda: 6-3d-2a.)
- [x] Kaynak mühendisi Qualifications'ta satırdan sertifika açar; Certificate date boşken satır kaydolmaz. Açamayan rolün cevabı değişmez. NDT request'te düğme çıkmaz.
- [x] Kaydedilen satır yenilemeye kadar yerinde kalır, yenilenince bir kez görünür.

### Bozma testleri

Her biri en az bir testi düşürmelidir.

1. Bekleyen değer ya da açık kutu kayıt kimliği yerine satır sırasıyla tutulur.
2. `base` karşılaştırılmaz ya da göndermeden önceki satırdan alınır; sürüm başka satırdan gelir.
3. Yineleme yeni `requestId` ile gider; çakışmadan sonraki yineleme eskisiyle gider; yola çıkmış isteğin gövdesi değişir.
4. Bir kaydın iki isteği aynı anda gider; anahtarı değiştiren istek ötekilerle birlikte gider.
5. Küçük sürümlü cevap ekrandakinin üstüne yazılır; eşit sürümde eski cevap kalır; bekleyen değer okunanın altında kalır.
6. Aynı alan değişmişken kendiliğinden yinelenir; numara, firma ve aynı grup öğesinde sorulmaz; ikinci çakışmada döngüye girer; araya giren değişiklik söylenmez.
7. İstek kimin adına olduğunu söylemez; `person_changed` gelince kuyruk sürer ya da değerler ekranda kalır.
8. Reddedilen metin silinir ya da yazılmış gibi görünür; kalıcı ret sonsuz yinelenir ve sırayı tıkar.
9. Kaydedilmeyenler listesi süzgeç değişince boşalır.
10. Enter listedeki ilk bağı yazar; "yok" ile "göremediğiniz kayıt" ayrı ileti verir; iki aday varken ilki yazılır.
11. Spool araması, izometri aranırken eski izometriyle gider.
12. `iso.revision` gibi yalnız okunan sütun düzenleyici açar; kapalı sıraya yazılır; değişmeyen hücre istek gönderir.
13. Kilitli hücre `can` sorulmadan açılır; Tab kilitliye girer.
14. Esc yazar; pencere değişince yazar; Esc'ten sonra Tab tabloda kalır.
15. Kaydedilmemiş yeni satır yenilemede ya da süzgeçte atılır; onaylanmamış satır kaydolur; numara hücresi hatalı satır gönderilir.
16. Taşınan değerlere sahip, heat numarası ya da kişinin göremediği alan karışır; izometri değişince spool, çap ve boru sınıfı kalır; `W04R1`'den sonra `W04R2` önerilir.
17. Olmayan izometri sorulmadan açılır; yetkisize düğme çıkar (ötekiler §10.10).
18. Sekme deposu başka kişide okunur; çoğaltılan sekme de gönderir; eski kuyruk sorulmadan gider.
19. 401'de kuyruk boşalır; kopma kırmızı hata olarak gösterilir.
20. Yazma sürerken tazeleme satırların sırasını değiştirir; süzgeçten düşen satırlar sonraki sayfada kaynak atlatır.

### Süreler (karar 0009)

| Hareket | Sınır | Bilinen | Parça |
| --- | --- | --- | --- |
| Tuşa basınca kutunun açılıp harfin görünmesi | 0,1 sn (dört kat yavaş işlemcide 0,2) | ortanca 4 ms, %95'i 9 ms (30 ve 48 ms) | 6-3c |
| Hücreden çıkınca sonrakinin yazmaya hazır olması | 0,1 sn (0,2) | ortanca 7 ms, %95'i 9 ms (40 ve 53 ms) | 6-3c |
| Tek hücrenin kaydı, HTTP | 0,2 sn (karar 0019 §8) | ölçülmedi | 5-4b |
| Seçenek listesi, yazma durunca | 0,5 sn (200 ms bekleme dahil) | cevap 60 ms'de gelirse ortanca 275 ms, en uzunu 287 ms; rotanın sınırı 300 ms | 6-3c |
| Yeni kaynağın kaydı | 0,5 sn; yazmayı durdurmaz | ortanca 44 ms, %95'i 54 ms | 6-3d |
| Yeni satırda Enter'dan sonra alttaki satırın yazmaya hazır olması | 0,1 sn (0,2) | ortanca 20 ms, %95'i 24 ms (133 ve 150 ms) | 6-3d |
| 1.000 hücre | 3 sn | sunucuda 173 ms (0019 §8, 3.000 hücre) | 6-5 |

Tuş gecikmesi `bench/grid/run.ts` içinde, 100.000 satır ve 93 sütunda, gerçek tuşlarla ölçülür.

### Deneme senaryosu (proje sahibine)

1. "Deneme" projesinde Weld log'u açın, kaynatılmamış bir satırın kaynak tarihine tıklayıp `5.12` yazın, Tab'a basın. Tarih yılıyla görünmeli, imleç sağdaki hücreye geçmeli.
2. WPS'i seçin, Tab'la "Kök, 1. kaynakçı"ya geçin, `K-014` yazıp Enter'a basın. İmleç bir alt satırın kaynak tarihine inmeli. Bir hücreye yalnız `K-01` yazın: K-014 yazılmamalı, "yok" demeli.
3. Bir kaynakçıya `K-099` yazın: hücre kırmızı kalmalı, yazdığınız silinmemeli, altta "1 hücre kaydedilmedi" yazmalı. Ona basıp hücreye gidin, Esc'e basın.
4. Gri bir hücreye (Revizyon) yazmayı deneyin: olmamalı.
5. İnternetinizi kesin, iki hücre yazın: "bekliyor" demeli. Açın: kendiliğinden kaydolmalı.
6. İki tarayıcıda aynı hücreyi açıp farklı değer yazın: ikincisine sorulmalı.
7. "Yeni kaynak"a basın, bir izometri ve spool seçip `W20` yazın; Enter'larla beş kaynak girin. Numaralar kendiliğinden artmalı. Birine var olan numarayı yazın: kabul etmemeli, satır kaybolmamalı. Sonraki satırda izometriyi değiştirin: spool ve çap boşalmalı.
8. Olmayan bir izometri numarası yazın: açmayı önermeli (§10.11).
9. Çapa `3/4` yazın: "0,75 in" görünmeli.
10. Bir hücreyi telefondan değiştirin.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Gri satıra yazılanı saklayıp satır gelince yazmak; hangi satır olduğunu sırasından ya da yanındaki satırlardan bulmak | Üç kez denendi, üçünde de liste o arada değişince değer sessizce yanlış kayda gitti: araya kayıt girdi, bir izometrinin on kaynağı birlikte taşındı (PR 85'in iki denetimi). Kişinin görmediği satır güvenle bilinemez |
| Satır başına kaydetme ya da "Kaydet" düğmesi | Unutulan satır, büyük kayıp, satır düzeyinde çakışma; Excel'de de yoktur |
| Hatalı hücreden çıkmayı engellemek | Elli satır giren kişi eksik bilgide kilitlenir |
| Kaydederken cevabı beklemek | Her hücrede 200 ms, elli satırda dakikalar eder |
| Yeni kayıt için yan panel ya da pencere (bilgisayarda) | Önceki satırlar görünmez, elli kayıtta elli pencere; toplu yapıştırmayla ilgisiz ikinci yol |
| Yeni satırı listenin başında ya da sıradaki yerinde açmak | Başta: dondurulmuş ek bölüm ister. Sırada: numara yazılırken satır yer değiştirir |
| İki aday varken satırın firmasındakini kendiliğinden seçmek | Yanlış WPS sessizce yazılır (62. karar) |
| Bağ listesinde ilk satırı vurgulayıp Enter ile yazmak | Aynı tuşlar listenin hızına göre başka kaynakçı yazardı (§3) |
| Hedefin beklenen halini tanıma yazmak (`expects`) ve uyarmak | Cevaplar uyarı değil ret istiyor; kural karar 0025'te. Uyarı ayrıca kişiye kapalı bir durumu söylerdi |
| İzometri ile spool uyumunu yalnız ekranda sormak | Yapıştırma, Excel ve spool'un kendi değişikliği kaçardı |
| Olmayan izometriyi sormadan açmak | Yazım hatası hayalet izometri doğurur |
| Numara bulunmayınca pencereyi hemen açmak | Hızlı yazanın harfleri pencereye düşer |
| İzometriyi ve spool'u tek pencerede açmak | Spool'un firması ayrıdır; biri düşerse yarım iş kalır |
| Bulunan ya da açılan kaydın kimliğini satırlara ekranın yazması | Taşınan değer, dayanak ve kaybolan cevap kuralları ikinci kez yazılırdı; yeniden aramak hepsini taşır (§10.5) |
| Biçimi projenin bütün kayıtlarında aramak | Bir kez açılmış yanlış numara uyarıyı bütün projede sustururdu; 100.000 kayıtta süre sınırını aşıyor (§10.4) |
| Açılabilen hücreleri pakete yazmak | Numaranın parçası olmak bugünkü bütün tablolarda aynı sonucu verir |
| Telefonda adım adım sihirbaz | On iki dokunuş; kaydetmeden önce bütünü görünmez |
| Kuyruğu `localStorage` ya da servis çalışanıyla kalıcı yapmak | Ortak bilgisayar; gerçek çevrimdışı çalışma ayrı bir iştir |
| Başkasının imlecini canlı görmek | Sürüm denetimi yeter; ihtiyaç görülürse ayrı iş |

## Bilinen sınırlar

- 6-4 gelene kadar yanlış yazılan ya da silinen değer elle düzeltilir.
- Ölü tuşla (^, ¨) başlayan metinde ilk işaret kaybolabilir; F2 ile açınca olmaz. **Harfleri birleştirerek yazdıran klavyelerde** (Çince, Japonca, Korece ve benzeri; IME) hücre kapalıyken yazılan metnin tamamı söz söylenmeden kaybolur: önce F2, Enter ya da çift tıklamayla kutu açılmalıdır. Türkçe klavyenin olağan harflerinde sorun yoktur.
- Kutuya yalnız tek hücre yapıştırılır; birden çoğu 6-5'e kadar alınmaz ve söylenir. Uzun metin kutusu satırları olduğu gibi alır: kopyalanan satırlar alt alta durur, birleşmez.
- Yetki değişip tablo yeniden okunurken (bir saniyeden kısa) basılan tuşlar alınmaz. Açık hücredeki metin listeye düşer; tablo gelince kişi içindedir ama hiçbir hücrede değildir ve bu yazar.
- Aynı kişi iki sekmede aynı hücreyi yazarsa ikincisine sorulur.
- Kapatılan sekme yeniden açılmazsa bekleyen değerler kaybolur; tarayıcının uyarısı bunun içindir.
- `https` olmayan kurulumda sayfa yenilenince bekleyenler kaybolur (kuyruk yalnız bellekte).
- Birbirine bağlı ama ayrı gruptaki iki alanı (çap ve kalınlık) aynı anda iki kişi değiştirirse ikisi de yazılır; araya giren söylenir, reddedilmez.
- Sekme çoğaltma, kapatılan sekmeyi açma ve telefonda arka plan davranışı bilinen tarayıcı davranışına dayanır; 6-3b-2 dener.
- Yeni satırların numara önerisi dolu numarayı bilmez, sunucu söyler.
- (6-3d-2) Biçimi doğru ama yanlış numara (ISO-01013 yerine ISO-01031) onaylanırsa açılır: program bilemez, pencere numarayı başlıkta büyük yazar. Yanlış biçimli numara bir kez açılırsa yalnız çevresindeki 100'er kayıtta uyarıyı susturur.
- (6-3d-2) Yetkisi olmayanın bekleyen satırları yalnız kendi sekmesindedir; sekme kapanırken tarayıcı sorar.
- (6-3d-2) Telefonun sayfası açıkken sekme yenilenirse satır tablonun kuralına uyar: bütünse kaydolur, eksikse tabloda durur; sayfa kendiliğinden açılmaz.
- Görünümde sütunu olmayan alana tablodan yazılamaz (İş 7).
- **Numara değiştiren yazma hiç cevap alamazsa** arkasındaki bütün kayıtlar bekler. Geçseydi eski numarayı alan yeni kayıt haksız reddedilirdi; bekleyen hücreler görünür ve sayılır.
- **Sunucu sürekli 500 verirse** her yazma kendi beş denemesini yapar, ortak bir ara yoktur: bin bekleyen hücre bir dakikada beş bin istek demektir. Tek tek yazan kişide önemsizdir; 6-5 (yapıştırma) ortak arayı kendisiyle getirir.
- **Sekme deposu dolu ya da kapalıysa** kuyruk yalnız bellekte sürer ve kişiye söylenmez; sayfadan ayrılırken tarayıcı yine uyarır. Eski sürümün okunamayan deposu kaç yazma olursa olsun "1" sayılır.
- Çoğaltılan sekmede kuyruğun kimin olduğu 1,5 saniyede belli olur; o arada yazılıp sayfa hemen yenilenirse yazılan kaybolur. Depo o ana kadar yalnız durdurmada (`stop`) beklenir.
- **Öteki sekmelerin sayısı 0,3 saniyede gelen cevaplardır.** Tarayıcının dondurduğu ya da o sırada başka işle dolu olan sekme cevap veremez, sayılmaz; çıkış haberi ona sonra ulaşır. Çoğaltılmış sekmede aynı hücre iki kez sayılabilir: fazladan sormak, sormadan silmekten iyidir.
- **Çıkış anında başka adreste duran sekme ne sayılır ne silinir.** Kişi o sekmede siteden çıkmışsa bizim kodumuz orada çalışmıyordur, haber de ona sonradan ulaşmaz. Metin o sekmenin deposunda kalır; aynı kişi orada siteye dönüp o projeyi açınca kendiliğinden gönderilir (12 saatten eskiyse sorulur). Başkasına gösterilmez ve onun adına gitmez; o sekmede kim çıkış yaparsa silinir.
- Sayfa yenilendikten sonra açılmayan projenin bekleyenleri, o proje açılana kadar gönderilmez; çıkışta ve sekme kapanırken sayılır.
- `stop()` sonrasında çağrılan çıkış bu sekmeyi temizler ama öteki sekmelere haber veremez; orada güvence `person_changed`'dir.
- Kişi bir kayda birinci tabloda yazıp cevap gelmeden ikinci tabloyu açar ve araya başkası da girerse, ikinci tabloda numara ya da firma yazınca kendi değişikliği yüzünden de sorulabilir. Hiçbir değer kaybolmaz.

## 6-3b-2'nin notları (24 Aralık 2026)

Kod: `apps/web/src/grid/write/`. Hiçbir ekran henüz çağırmaz.

| Dosya | İçerik |
| --- | --- |
| `cell-spot.ts` | Hücrenin kayıttaki yeri (§7'nin `write` nesnesi), oradan okuma, isteğe yazma, adsız karşılaştırma |
| `pending.ts`, `pending-fate.ts` | Saf: bekleyenler, göndermeden önceki karşılaştırma; cevap ya da kişinin kararı gelince ne olduğu |
| `schedule.ts`, `fate.ts`, `known-rows.ts`, `write-state.ts` | Saf: sıradaki istek; cevap tablosu; okunan satırların birleşmesi; hepsinin durumu |
| `write-store.ts`, `writes-seen.ts` | Tek projenin kuyruğu; tabloya ve durum satırına söylenen |
| `keeper.ts`, `write-stores.ts` | Sekme deposu ve kilidi; kişinin bütün projeleri, sayfadan ayrılma, çıkış haberi |
| `steady-rows.ts` | Saf: yazarken sonraki sayfa ve satırların yeri |

**Kararın sustuğu yerde seçilenler**

- **Bekleyen, sütunla değil yerle tutulur** (`field`, `item`, `slot`): aynı alan iki tabloda iki ayrı sütun adı taşıyabilir. Yerli bağda istek yerin yazıldığı andaki adını da taşır ve sunucu adı değişmiş yere yazmaz (karar 0031, 6b-5, "Bekleyen yazma").
- **Her tablonun kendi satırı vardır.** Aynı kayıt iki tabloda ayrı sütunlarla ve ayrı zamanda okunur; karşılaştırma, yazılan tablonun gösterdiği satırla yapılır. Bir tabloda yazılan, öteki tablonun daha eski satırına da işlenir: yoksa kaydedilen değer orada kaybolmuş görünürdü. Kapalı ya da orada olmayan alan geçmez.
- **"Değişmedi" yalnız kesin bilinince denir.** Hücrede ne durduğu bilinmiyorsa (sonucu bilinmeyen yazma, reddedilen değeri gösteren açık kutu, sonucu bilinmeyen kayıt açma) eski değerin aynısı da sunucuya gider. Kaybolan cevaptan sonra gelen 403 ve 404 da "yazılmadı" demek değildir.
- **"Yeniden dene" yazmayı sıranın sonuna alır** ve "benimki yazılsın" ile birlikte saatini yeniler: dünkü soruya bugün verilen cevap "dünden kalan" sayılmaz.
- **Dördüncü kural iki yönlüdür:** araya giren değişiklik numarada, firmada ya da aynı grup öğesindeyse de, benim yazdığım numara ya da firmaysa da sorulur. Tablo yenilenip 409 hiç gelmese de sorulur.
- **Sonucu bilinmeyen istek** (beşinci 500) listede kendi isteğini korur; "Yeniden dene" aynı kimlikle gider. Üstüne yeni değer yazılırsa hem eski değer hem kişinin kendi değeri `base` sayılır. Sonucu bilinmeyen açma, yalnız kendi kaydına yazılanları bekletir.
- **Bağlantı yokken tek istek dener**, ötekiler bekler. Dört denemede cevap alamayan istek sırasını başkasına verir; numara değiştiren yazma bunun dışındadır (Bilinen sınırlar). 503'ün istediği süre, başka bir yazma başarılı olunca kısalmaz ve en az bir saniyedir. Bilgisayarın saati geri alınırsa beklemeler sıfırlanır.
- **Cevapta hiç geçmeyen alan boş sayılmaz** (boş alan `null` gelir): kayıt değişmiş ve hücrenin bugünkü değeri söylenmemişse yazılmaz, "Bu sütun artık yok ya da size açık değil" denir.
- **Yarım kalan kutunun metni** (sayfa yenilenince ya da başka hücre açılınca) listeye düşer: kod `left_open`, "Bu hücreyi doldururken yarıda kaldınız. Yazdığınız metin duruyor ama kaydedilmedi."
- **Açık kutu yalnız kendi tablosunundur.** Başka tabloda açık kalmış kutu, burada yazılanın yerine geçmez ve "değişmedi" dedirtmez. İçinde metin varsa, bu tabloda ilk iş yapılınca `left_open` olarak listeye düşer; aynı hücreye burada yazılan değer onu silmez, çünkü kişi onu listede henüz görmemiştir. Aynı hücre kapatılmadan yeniden açılırsa da metin listeye düşer.
- **Öteki sekmeye sayı sorulur** (`unsavedElsewhere()`). Çıkış, öteki sekmelerdeki metni de siler; yalnız "başka sekmede de var" demek kişiye neyin gideceğini söylemezdi. Sekmeler birbirine yalnız kişi kimliği ve sayı yollar, metin yollamaz. Yalnız aynı kişinin sekmesi cevap verir; o sekmede başkasının bıraktığı metin hiçbir sayıya girmez ve söylenmez. Sekmeyi kapatırken yalnız bu sekmenin sayısı geçerlidir, ötekiler kaybolmaz.
- **Çıkışta önce silinir, sonra haber verilir:** haber verilemese de metin depoda kalmaz. İkinci çağrı hiçbir şey yapmaz: o sırada depoda duran, sonraki kişinin olabilir.
- **Biten kuyruk hiçbir şey almaz.** Çıkıştan (bu sekmede ya da ötekinde) ve `stop()` çağrısından sonra depo `halted: 'ended'` der, yazılanı almaz ve göstermez. Yoksa çıkıştan sonra açık kalan sekmede yazılan "kaydediliyor" görünür, hiç gitmezdi. `of(yeni proje)` de böyle bir depo verir ve sekme deposuna dokunmaz. Haber en son verilir: onu duyunca açılan yeni nesne aynı çıkışın haberini almaz.
- **Araya giren değişiklik** iki satır olarak verilir (önce, şimdi, benim yerlerim); hangi sütunun adının söyleneceğini tablo bulur.
- `rate_limited` 503 gibi, `request_taken` ve tanınmayan her kod "Programda bir hata oldu" gibi işlenir. Hiçbiri sessizce atılmaz.

**6-3d ve 6-5 için yer.** Yeni kayıt kuyrukta vardır (`create`): yola çıkmadan yazılan ona eklenir, çıktıktan sonra yazılan arkasından güncelleme olur, reddedilirse hepsi taslağa döner. Bir yazma bir kaydın bir ya da çok hücresidir. 6-5'te bir yapıştırma, kayıt başına bir yazma ve ortak bir istek kimliği olur; karşılaştırma, çizim, liste ve depo değişmez, `write-store.ts` içindeki gönderme ile `fate.ts` rota 7'nin cevabını öğrenir.

**Ekranın (6-3c) uyacağı**

1. **Kişi ve sayfa başına bir `writeStoresOf`**, proje başına onun `of(proje)` deposu. Çizimin ya da `useState` başlatıcısının içinde açılmaz: `StrictMode` iki kez çalıştırır ve ikincisi 1,5 saniye sonra birincinin sekme deposunu siler. Sayfa değişince durdurulmaz; başka kişi girince `stop()`.
2. **Biten nesne geri gelmez.** Ekran `subscribe` ile haberi dinler, `isEnded()` ile sorar; öteki sekmeden çıkış da böyle gelir. Haber gelince tablo kalkar ve **kim olduğu sunucuya sorulur**; cevap aynı kişiyse yeni `writeStoresOf` açılır ve yazma sürer. Ekranın elindeki bilgi yetmez: öteki sekmede çıkılınca bu sekme bir süre daha "girişli" sanır, o arada açılan nesneye yazılan ortak bilgisayarda kalırdı. `subscribe` bittikten sonra bağlanana haber vermez, bağlanınca bir kez `isEnded()` sorulur. `resume()` şu üç durumda çağrılır: oturum düşüp aynı kişi girince (`signedInAgain()`), "dünden kalan" sorusuna evet denince, kuyruğu durduran proje hali (`project_archived`, `setup_pending`, `type_not_ready`) geçince.
3. **Çıkış sırası:** `unsaved()` ile `unsavedElsewhere()` toplanır → 0 değilse sorulur → "Bırak"tan sonra sayı yeniden sorulur, arttıysa yine söylenir → sunucudan çıkılır → **başarılıysa** `signedOut()`. Çıkış başarısızsa çağrılmaz: oturum açıkken metin silinirdi.
4. **Hücreden çıkarken önce `write` ya da `refuse`, sonra `leave()`.** Ters sırada kutunun açılıştaki değeri unutulur ve başkasının araya giren değeri sorulmadan ezilir.
5. **Kapanan her kutu birini çağırır:** `write`, `refuse`, `leave` ya da `close` (yalnız Esc; metni atar). Tablo ekrandan kalkarken `leave()` eşzamanlı, yeni tablo kutu açmadan önce çağrılır. Unutulursa aynı hücreye yapıştırılan değer eski kutununkiyle karşılaştırılır, gönderilmeyebilir ve yarım metin kaybolur.
6. **Kutu açıkken başka tablonun kimliğiyle `write` ya da `create` çağrılmaz:** kutu depodan düşer, sonra yazılan harfler hiçbir yere gitmez.
7. **`row`, ekranda çizilen satırdır** (`rowOf` sonucu). Liste istenmeden önce `turn()` alınır, gelen satırlar onunla `saw` işlevine verilir.
8. **Reddedilen hücrenin kutusunda bugünkü değer ayrıca yazar:** hücre yazılan metni gösterir, altındakini örter; düzeltme onun üstüne sorulmadan yazılır, araya gireni yalnız `meanwhile` söyler.
9. **Kaydedilmemiş uyarısı hangi projede olduğunu söyler**, oraya gitme ya da bırakma yolu verir: `unsaved()` bu sayfada açılmamış projeyi de sayar, proje başına sayıyı `unsavedIn()` verir. Artık açılamayan projede yol olmazsa kişi her kapanışta uyarı görür.

İstemcinin 15 saniyelik süresi 20 saniyeden önce dolar; ikisi de aynı işlenir.

## 6-3a'nın notları (24 Aralık 2026)

Kod: `libs/engine/src/access/cell-write.ts` (`write`), `new-row.ts` (`create`), `describe.ts`; formla ortak alan sınırları `field-rules.ts`; "hangi kaydın üstünde durur" `records/model/ground.ts` (`link_mismatch` de onu kullanır). Seçenekler `records/read/write-options.ts`. Doğrulayıcı `cell-entry.ts` ve `tools/cell_entry.py`. Hiçbir ekran henüz çağırmaz.

**Cevabın son hali**

```json
{ "path": "spool", "type": "link", "write": { "field": "spool", "required": false, "link": true, "key": true, "within": ["iso"] } }
"create": {
  "carry": [{ "path": "company" }, { "path": "iso", "with": ["line", "spool"] }], "next": "weld_no",
  "label": { "tr": "Weld", "en": "Weld" },
  "preset": [{ "path": "rt_category", "value": "process", "locked": true }], "missing": [ /* sütun biçiminde */ ]
}
```

§7'deki S1'e eklenenler; adlar `cell-spot.ts` ile aynıdır:

- **`only`** (`"create"` ya da `"update"`): alan yalnız yeni kayıtta ya da yalnız var olanda yazılabiliyorsa. Yalnız açan rolün kaydedilmiş satırını zaten `can` kilitler; tersini, yalnız değiştiren rolü, başka bir şey söylemezdi.
- **`within`**: bu bağın listesini daraltan öteki bağlar. Ekran `with` ile ne göndereceğini ve hangi hücreyi bekleyeceğini buradan bilir. Kapalı bağın adı geçmez.
- **`link`**: değer bir kaydın kimliğidir. **`through`**: bağın kişinin gördüğü ek alanı vardır, hücrede düzenlenmez (§2).
- **`preset`** firmadan başka, sütunu olan alanların tanımdaki varsayılanlarını da taşır: yoksa ekran, sunucunun dolduracağı zorunlu alanı "eksik" gösterirdi. `locked`: kişi başka bir şey yazamaz.

**Kararın sustuğu yerde seçilenler**

- **`write` bir ipucudur, geniş tarafta yanılır:** alan herhangi bir kayıtta yazılabiliyorsa vardır; satırınkini `can` söyler. `required` yalnız kesin bilinince yazılır: koşullu alanda ve sıralı yerde yoktur, onları sunucu reddeder.
- **Yazılmayan hücreler:** bağın ötesi, dosya, tablo alanı, hesaplanan ve otomatik değer; sıralı bağın bütünü (`welders`) da, çünkü yerler tek tek yazılır. `weld_submit_grid` tablosunda `welders` bütün sütundur; orada kaynakçı yazılabilsin isteniyorsa paket dört yeri ayrı sütun yazar.
- **Kullanımdan kalkmış grup öğesi** yalnız onu taşıyan kayıtta yazılır (`only: "update"`).
- **Arşivlenmiş projede** ve `edit` değeri `inline` olmayan tabloda `write` da `create` da yoktur.
- **`create` ayrıca şunda yoktur:** kişi gördüğü zorunlu bir alanı yazamıyorsa (kaydı hiç açamazdı) ve zorunlu olup sütunu olmayan alan bir kayıt listesi, tablo ya da sıralı bağsa (NDT talebinin kaynakları). Sütunu olup **satırda doldurulamayan** zorunlu alan da öyledir: ek alanı görünen bağ (NDT raporunda her kaynağın sonucu) ve yerleri ayrı sütun olmayan sıralı bağ. O kayıtlar İş 7'nin formuyla açılır.
- **İkinci firma alanı** sahibi olmayan türde (`party_field` yok) dar role yalnız yeni kayıtta açıktır: `checkUpdate` onu ancak kişinin kendi kaydında değiştirtir, böyle türde kendi kaydı yoktur.
- **Kapalı bağ, `with` listesiyle birlikte düşer:** bağı göremeyen kişide ona bağlı değerler de taşınmaz.
- **`with` tanınmayan ad taşırsa** yok sayılır; kapalı alan da öyle. Görünmeyen, silinmiş ve olmayan kayıt boş liste verir.
- **`describe` değeri olmayan alan** seçenekte hiç geçmez: boş mu, bu kayıtta kapalı mı, söylenmez.
- **Firma listesinde** kaydı başkalarına açan firmalar `shares: true` taşır; ekran uyarıyı ona göre yazar, firma türünü bilmez.
- `for: "write"` cevabı karar 0019 §1'deki gibidir: firma alanını yazabilen herkese projedeki bütün firmaların adı söylenir.

**Kalanlar**

- `resolve` (metinden kayda) bu parçada yazılmadı; 5-3b-2 ile geldi (karar 0019, "5-3b-2'nin notları"). Ekran onu `resolve` istemci işleviyle sorar, bağ, taraf ve kişi hücresinde aynıdır.
- `suffixes` 6c'de gelir: tanımda `derive` henüz yoktur.
- Kaynakçıyı firma numarasıyla aramak (`also_known_by`) ve adayı listeden düşürmek (`accepts`) karar 0025'in sonraki sürümündedir. Liste yalnız anahtarda arar ve bugün ayrılmış ile adayı ayırmaz; `describe` durumlarını gösterir.

## 6-3c'nin notları (24 Aralık 2026, ilk yarı)

Kişi weld log'da metin, uzun metin, sayı, tarih, evet/hayır ve seçim hücrelerini (gruptakiler dahil) doğrudan yazar. Bağ, taraf ve kişi hücresi ile telefonun alt bölmesi ikinci yarıdadır (aşağıda). Tarayıcı testleri `e2e/tests/cell-writing.spec.ts` ve `cell-writing-slow.spec.ts`; tuşlar `grid/write/writing.test.tsx`, haller `writing-states.test.tsx`, oturum ve çıkış `modules/table-writing.test.tsx`.

| Yer | İçerik |
| --- | --- |
| `grid/writing.ts`, `use-editing.ts`, `typing.ts`, `cell-use.ts` | Tablonun yazma hakkında bildiği: hangi hücre açılır, tuş nereye götürür, hücre nasıl görünür. İlk sayfayla gelir |
| `grid/use-writing.tsx` | Tablonun çevresi: kaydedilmeyenler listesi, durum satırı, "Hücreye git" |
| `grid/write/kit.ts` | Gerisinin tamamı tek parçada: kuyruk, okuyucu, düzenleyiciler, iletiler. Yalnız yazılabilen tablo açılınca, sekmede eskiden kalan yazı varsa ya da çıkışta yüklenir |
| `grid/write/cell-writes.ts` | Hücre ile kuyruk arasında: kutunun metni, okunan değer, satırın üstüne çizilecek olan |
| `grid/steady-pages.ts` | Yazılan listenin sayfaları (`steady-rows.ts` ile); satır deposu onu çağırır |
| `session/write-desk.ts` | Sayfanın tek `WriteStores` nesnesi; oturum düşünce saklar, kişi değişince bırakır |
| `session/use-signing-out.tsx`, `modules/WriteScreen.tsx` | Çıkış ve tablodan ayrılma soruları; başkasının oturumu |

**Taslaktan ayrılan iki yer:** kaydedilmeyenler listesi satırların üstüne binmez, tablo o kadar kısalır (liste, götürdüğü hücreyi örtmesin). Bekleyen hücrenin sarısı karar 0015'in tablosundaki sarıdır.

**Kararın sustuğu yerde seçilenler**

- **Dar ekranda birleşen numara sütunu** kilitli gibi gri değildir; yazmaya başlayınca durum satırı "Bu hücreye buradan henüz yazılamıyor" der, Tab onu atlar. (İlk yarıda bağ hücresi de böyleydi.)
- **Seçim listesinde aşağı ve yukarı ok listede gezer**, hücre değiştirmez. Enter ve Tab işaretli olanı yazar; işaret yalnız yazılan tek bir seçeneğe uyuyorsa ya da kişi okla gelmişse vardır. Başka yere tıklamak işaretliyi seçmek sayılmaz.
- **Çoklu seçimde kutudaki metin esastır:** işaretler metinden okunur, işaretleyince metin yeniden yazılır (`BW; FW`). Okla gelinen seçenek boşluk tuşuyla işaretlenir.
- **Boşluk tuşu** gezerken yalnız listeyi açar; başka hücrede bir şey yapmaz (görünmeyen bir metin hücreyi boşaltırdı).
- **Zorunlu hücrede Delete** hatalı hücre bırakmaz, yalnız söyler: kaybolacak bir metin yoktur.
- **Hatalı hücrede gezerken Esc** da yazılanı bırakır; altındaki kutu bunu söyler.
- **İleri tarih** yazılır, köşesi işaretlenir ve hücreye gelince söylenir; yalnız `happened` işaretli sütunda (ikinci yarıda bağlandı).
- **Araya giren değişiklik** "Tamam"a basılana kadar işaretli kalır.
- **Yazma hakkı değişmişse** (`field_read_only`, `unknown_field`, `forbidden`, kaydı giden) görünen satırlar yeniden okunur; hücre böylece kilitlenir.
- **Kişinin bu listede değiştirdiği satır varken** de arka plandaki okuma satırları oynatmaz, yalnız yazarken değil. "Liste değişti" yalnız başkaları değiştirince yazar; kişinin kendi yazmasıyla listeden düşen satır ona haber değildir. "Yenile" listeyi baştan okur.
- **Tarayıcının geri düğmesi sormaz** (adım atılmıştır); yazılan silinmez, her sayfanın üstünde hangi projede kaç hücre kaldığı, oraya giden bağlantı ve "Bırak" durur. Adres çubuğundan ayrılmayı tarayıcı sorar.
- **Çıkış,** başka sekmede yazılabilen tablo yoksa beklemeden yapılır (`session/writing-tabs.ts`, tarayıcı kilidi). Yoksa her çıkış 0,3 saniye sürer, sekmeyi hemen kapatan kişinin oturumu ortak bilgisayarda açık kalırdı.
- **Öteki sekmeden çıkılınca** tablo kalkar ve kim olduğu sunucuya sorulur; cevap gelmezse yerinde bunu söyleyen ileti ve "Yeniden dene" durur.

**Tarafsız denetimden sonra** (24 Aralık 2026). İlke: yazılan her harf ya doğru hücreye gider ya kişiye söylenir; hiçbir kaynak sessizce atlanmaz.

- **Bir düzeltme tek nesnedir** (`EditStart`). Kutudaki metin, imleç ve hal onun altında durur (`cell-writes.ts`, `Draft`), kutunun kendisi sökülüp yeniden kurulabilir: pencere daralınca numara sütunları birleşir, açık hücre birleşik sütunda da açık kalır. Eskiden yeniden kurulan kutu yazılan ilk harfe dönüyordu.
- **Erken basılan tuşlar saklanır** (`grid/typing.ts`). Satır okunmuş ama yazma parçası yoldaysa harfler, Tab ve Enter sırayla tutulur, hücrede görünür ve hücre açılınca yeniden yapılır. Sıradaki her hücrenin kaydı tuşa basıldığı anda alınır (`record`); sonraki satır griyse sıra orada biter ve söylenir (§1, E). İlk hücreden sonra en çok 20 hücre sıraya girer; fazlası alınmaz, bu o anda söylenir ve sıradakiler bitince kişi hiçbir hücrede değildir. Yinelenemeyen tuş (ok, Delete, kısayol, okunmamış metinde Backspace) bekleyeni bırakır.
- **"Hücreye git"** odağı hemen tabloya geçirir, "Hücreye gidiliyor" yazar ve kişiyi hiçbir hücrede bırakmaz. O arada yazılan alınmaz, söylenir ve gidiş bırakılır; başka yere basmak da bırakır. Basıldığında açık kutudaki metin önce yazılır, bekleyen harfler bırakılır ve gidilen hücrede de söylenir. Aranan satır gelen listede yoksa bu da söylenir.
- **Zaten açık hücreye "Hücreye git"** (çift tıklama; 26 Aralık 2026) kutuya dokunmaz: metin ve odak kutuda kalır, hücre gerekirse görünür yere getirilir. Satır ekrandaki listede okunmuşsa yarım metin yazılmaz; liste o sırada değişiyorsa ya da satır yeniden okunacaksa kutudaki metin önce yazılır, satır gelince kutu o değerle açılır. Bir düzeltmenin (`EditStart`) bir kutusu vardır: aynı yerde yeni düzeltme başlarsa kutu da yeniden kurulur (`write/CellEditor.tsx`). Eskiden bitmiş kutu ekranda kalıyor, harf alıyor ama yazmıyordu; sonraki satırın değeri ona ekleniyordu. Sınayan: `write/go-twice.test.tsx`.
- **Sayfa ancak komşusuyla kabul edilir** (`steady-pages.ts`, §4). Kaç satırın listeden düştüğü son sayfadan öğrenilir; sona atlanınca yeniden sayılır, liste bu yüzden uzamaz.
- **Odak:** "Tamam", kaydedilmeyenler listesinin son satırı ve tablonun üstündeki düğmeler hücreye geri verir; kişi hiçbir hücrede değilse tabloya, hiçbir hücreyi seçmeden. Yeniden kurulan tabloda kişi tablonun içindedir ama hücrede değildir (`use-return.ts`): ilk hücreye konsaydı yazmaya süren kişi oranın numarasını değiştirirdi. Başkasının oturumu gelince odak onu söyleyen iletidedir.

**İkinci denetimden sonra** (24 Aralık 2026). §1'deki değişmez kural kuruldu; yukarıdaki iki madde ona göre yazıldı. Ayrıca:

- **Ayrılırken sorulur:** bekleyen ya da bırakılmış ve hâlâ söylenen metin varsa bağlantıyla ayrılmada ve çıkış düğmesinde pencere, sekmeyi kapatmada tarayıcı sorar (`looseRef`, `modules/WriteScreen.tsx`; çıkışta `WriteDesk.loose`, `session/use-signing-out.tsx`). Çıkış, yazma parçası daha gelmemişken de sorar. Öteki sekmelerde böyle bekleyen metin sayıya girmez.
- **Tablo yeniden kurulunca** eskisinde bekleyen metin yenisinde söylenir. Yeni tabloda yazma hakkı hiç kalmamışsa "Bu tabloya artık yazamazsınız" yazar.
- **"Yeniden dene"** odağı tablodan almaz, harfler beklemeyi sürdürür.
- **Sütun başlığındayken** yazılan harf alınmaz ve söylenir.

**Üçüncü denetimden sonra** (24 Aralık 2026). Kurala D'nin bugünkü hali ve E eklendi. Eskiden fare 1-2 piksel kayınca ya da basılıyken liste gelince tıklama sayılmıyor, kişi önceki hücresinde kalıyor ve yazdığı oraya kaydoluyordu.

- **Fare basınca seçer,** bırakınca kesinleşir. Tarayıcının tıklama haberi beklenmez: araya satır ya da liste girerse o haber başka öğeye gelir ya da hiç gelmez. Düğme basılıyken yazılan harf de basılan hücreye gider. Tablo hücreyi görünür yere ancak düğme bırakılınca kaydırır, yoksa yazı elin altından kayardı.
- **Sağ tık da bastığı hücreyi seçer,** açmaz ve sıralamaz; tarayıcının menüsü yerine satırınki açılır (karar 0023, "NK-3" §1). Yoksa menü kapandıktan sonra yazılan, önceki hücreye kaydolurdu. Açık kutunun içindeki sağ tık metnindir.
- **Kayma ile metin seçimini uzaklık ayırır:** basılan ve bırakılan nokta arası en çok 4 piksel (Windows'un sürükleme sınırı) ise tıklamadır, o arada seçilen harf bırakılır. Daha uzaksa ve yazı seçilmişse metin seçimidir: yazı seçili kalır, kopyalanır, kişi hiçbir hücrede değildir. Daha uzak ama yazı seçilmemiş ve aynı hücrede bırakılmışsa yine tıklamadır; başka hücrede ya da tablonun dışında bırakılmışsa hiçbir hücre seçilmez. Seçimin hücreyi aşıp aşmadığına bakılmaz: sonuç aynıdır.
- **Shift ile tıklama** da o hücreyi seçer; tarayıcının iki tıklama arasında seçtiği yazı bırakılır.
- **Kalem bırakınca, parmak tıklama haberiyle seçer;** ikisi de basılan hücreyi. Tabloyu kaydıran kalem ya da parmak bir şey seçmez, kişi hücresinde kalır. Basılan kayıt o arada listeden çıkmışsa hiçbir hücre seçilmez.
- **Bekleyen hücreye yeniden basmak:** Enter ya da Tab ile ondan ileri geçilmemişse o hücredir, harfler beklemeyi sürdürür. İleri geçilmişse yeniden seçilmiş sayılır: yazılan ona gider, öncekiler bırakılır ve söylenir.
- **Tablo, kişi içindeyken eski yerine atlamaz.** Yenilenen sayfa kaldığı satıra kayıt sayısı gelince döner; o ana kadar bir hücreye ya da tuşa basılmışsa dönmez (`use-kept-place.ts`).
- **Sütun başlığına** aynı kural uygulanır; sıralama tıklama tamamlanınca değişir, başlığın yazısı seçilince değişmez.
- **Bilinen:** kişi uzağa bakarken tam kendi satırının altına yeni kayıt eklenmişse Enter ona gider; görmediği satırdır ama listede sıradaki odur.

Düzeltmeden sonra ölçüm (üç koşu, dört kat yavaş işlemcide, %95): harf 38 ile 42 ms, sonraki hücre 68 ile 74 ms; sınır 200.

Testler: `writing-holds.test.tsx`, `writing-everywhere.test.tsx`, `pressing.test.tsx`, `writing-random.test.tsx`, `typing.test.ts`, `steady-pages.test.ts`, `steady-fill.test.ts`, `modules/table-writing-late.test.tsx`; tarayıcıda `e2e/tests/cell-writing-slow.spec.ts`.

**Kuyruğa eklenenler** (6-3b-2'nin dosyaları): `unsavedIn()`, `watch()`, `signedInAgain()`, `seen().unsettled`; `too_many_dependents` için kendi cümlesi; `renewed()` ve `newRows` cevabında `hasMore`. Denetimin iki satırlık düzeltmesi: biten depo, sonradan açılanın sekme deposundaki kopyasını silmez.

**Ölçümler** (`node bench/grid/run.ts --only writing`, 100.000 satır, 93 sütun, gerçek tuşlar): süreler yukarıdaki tabloda. 3.000 piksel/sn kaydırmada karelerin yüzde 95'i 8,2 ms (dört kat yavaş işlemcide 24,2), öncekiyle aynı. İlk açılışa 5,8 KB eklendi (198,3 → 204,1 KB, sıkıştırılmış); yazma parçası 20 KB ve ayrı gelir.

**Bilinen:** ekran okuyucunun kendisiyle denenmedi (rol, ad ve duyurular sınandı). Yazma parçası yüklenemezse çıkışta soru sorulamaz: metin sekme deposunda kalır, gönderilmez.

## 6-3c'nin notları, ikinci yarı (24 Aralık 2026)

Kişi izometri, spool, WPS, kaynakçı, firma ve kişi hücrelerine numarayı ya da adı yazar; telefonda hücre alttan açılan bölmede yazılır.

| Yer | İçerik |
| --- | --- |
| `grid/write/lookup.ts`, `lookup-state.ts` | Saf: kuyrukta bekleyen ad, neyi beklediği, sıradaki soru, cevabın ne yaptığı |
| `grid/write/cell-names.ts` | Hücredeki adlar, metnin parçaları, listenin hangi kayıtların yanında istendiği |
| `grid/write/editors/NameEditor.tsx`, `use-cell-list.ts`, `OptionLine.tsx` | Kutu, listesi ve listenin satırı (`describe`) |
| `grid/write/EditPlace.tsx`, `EditSheet.tsx` | Kutunun nerede çizildiği: hücrede ya da telefonun bölmesinde. Bütün düzenleyiciler ondan geçer |

**Bekleyen ad kuyruktadır.** Yazılan ad `lookup` halinde bir bekleyendir: `base` değeri, sekme deposu, kişi, 12 saat sorusu, kopan bağlantı ve çıkış sayısı öteki değerlerle aynı koddan geçer. Kim olduğu öğrenilince olağan bir yazmaya döner. Sunucuya yazılan metin ve kimlikler gider; seçilen kaydın adı sekme deposuna yazılmaz.

- **Neyin yanında arandığı** metinle birlikte saklanır (`near`): sayfa yenilenip tablo daha okunmamışken de doğru izometride aranır. İzometriyi arada başkası değiştirmişse ad yazılmaz, sorulur.
- **Satırdaki izometriye yazılan ne varsa bekletir**, spool'dan önce ya da sonra yazılmış olsun: izometri düzeltilince sıranın sonuna geçer, spool yine onu bekler. Yola çıkmış aramanın cevabı, arada izometri yazılmışsa alınmaz ve yeniden sorulur.
- **İzometriden vazgeçilirse** onun için yazılmış spool satırdaki eski izometride kendiliğinden aranmaz: listeye düşer ve nedeni söylenir (`ground_left`); "Yeniden dene" satırda duran izometride arar. Eski izometride de bir SP-01 olabilir ve sessizce o bağlanırdı.
- **"Boşalt"** izometriyi ve spool'u tek istekte yazar, sonra kişinin o arada yazdığı spool aranır. Düğme yalnız spool'u boşaltabilen kişiye çıkar.
- **Aramalar** kimin adına olduğunu söyler: `resolve` isteği isteğe bağlı `person` alır, oturum başkasınınsa 409 `person_changed` (küçük sunucu değişikliği). Yoksa ikinci kişinin göremediği kayıt ilk kişiye "yok" diye söylenirdi.
- **Listeden seçilen kaydın yerine yazılan metin hiçbir yerde gösterilmez.** `K-01` yazıp K-015'i seçen kişiye sayfa yenilenince "K-01" denirse, K-01 gerçek bir başkası olabilir. Seçim saklanır (`isChosen`); ad elde yokken (sayfa yenilendi, yetki değişti) sunucuya kimliğiyle sorulur, gelene kadar hücre, liste ve düğme "Listeden seçtiğiniz kayıt" der (`names-of-chosen.ts`). Ad sorusu en sona kalır, hiçbir yazmayı bekletmez; sunucu adı söylemiyorsa yinelenmez.
- **Aramanın 403 ve 404'ü kayda ait değildir:** hücre "Aranamadı: bu kayıtlar şu an size açık değil" der (`lookup_closed`) ve "Yeniden dene" sunar.
- **"Yeniden dene"** adı satırın şimdi gösterdiği izometride, satırın şimdiki sürümüyle arar.
- **Aramalar ve seçenek kutusu tek sıradan geçer** (`WriteDesk.asking`): tablonun iki listesiyle birlikte sunucunun üçlük sınırı aşılmaz.

**Kararın sustuğu yerde seçilenler**

- **Aşağı ok yalnız listeye girer**, hücre değiştirmez (seçim hücresindeki gibi). Listeye girilince o liste durur; yazmak listeden çıkarır. Yukarı ok ilk satırdan metne döner.
- **Listeden ancak kutudaki metnin kendi listesi seçilir.** Kişi yazmayı sürdürünce eski metnin listesi soluk durur, ok ona girmez, fare ve parmak ondan seçmez; Enter yazılan numarayı arar. Parmağın altına sonradan gelen seçenek de seçilmiş sayılmaz. Bağ, firma ve kişi hücresinde, bölmede de böyledir (`use-cell-list.ts`, `isOwn`); seçim hücresinin listesi metinden aynı anda çıktığı için orada eski liste olmaz.
- **Birden çok bulununca** sayı söylenmez (sunucu saymaz): "yazdığınıza birden çok kayıt uyuyor. Listeden seçin." Kişi hücredeyken liste zaten açıktır; geçtiyse hücre işaretlidir, dönünce liste yazdığıyla süzülmüş açılır.
- **`elsewhere` iletisi** izometriyi sütunun adıyla söyler: "Bu numara başka bir kaydın altında; satırdaki Isometric ile uyuşmuyor." Sütun adına ek getirilmez.
- **Çoklu bağda** (`pqrs`, `qualified_wps`) numaralar `;` ile yazılır, kutudaki metin esastır (seçim hücresindeki gibi). Kutudaki metin olduğu gibi saklanır: içinde kişinin dokunmadığı numaralar da olabilir. Biri bulunamazsa hiçbiri yazılmaz. İstek `add` ve `remove` gönderir; gövde yola çıkarken donar.
- **20'den çok bağı olan hücre** tabloda açılmaz: "Bu hücre kaydın kartından değiştirilir." Kartta düzeltilir (karar 0032, 7b Parça T). **Ek alanı olan hücre** de açılmaz ve kartta da düzeltilmez: "Bu hücredeki kayıtların yanında ek bilgi de duruyor. Böyle bir hücre henüz değiştirilemiyor."
- **Kaydı başkalarına açan firma** (`shares`) yazılınca sorulur, onaylanınca gider. "Bütün taraflar görsün" yalnız bunu onaylar: firmayı arada başkası değiştirmişse o ayrıca sorulur. Soru dururken hücrenin kutusu duran değeri de yazar; hücreye yeniden yazan kişi neyin üstüne yazdığını görür. Soru 6-3d'nin ölçütündeydi; firma hücresi burada açıldığı için var olan kayıttaki yarısı buraya alındı.
- **Bölmede** kutudan odağın çıkması yazmaz (telefonda klavyeyi kapatmak budur); düğmeler, listeye dokunmak, bölmenin dışına dokunmak ve geri tuşu (6-3d-2c'den beri) yazar, "Vazgeç" ve Esc yazmaz. Bölme `<dialog>` ile açılır; klavyenin kapladığı yer `visualViewport` ile ölçülür.
- **Az yerde** (klavye açık, yatay telefon, hatalı hücre) bölmenin düğmeleri yerinde kalır, üstü parmakla kaydırılır.
- **Üzerinde durulan hücreye çift dokunma** bölmeyi açar ve açık bırakır: açılıştan sonraki yarım saniyede, hücrenin durduğu yere gelen ikinci dokunuş altına gelen düğmeye ya da seçeneğe basmaz. Bir şey yazıldıysa ya da bölme oklarıyla gelindiyse bu bekleme yoktur.
- **Yeni açılan bölme** (26 Aralık 2026) hangi dokunuşla açılırsa açılsın ("Hücreye git", hücre, "Yeni …" düğmesi, sayfadaki alan) ilk 0,35 saniye kutusundan başka yerde basış almaz, düğmeleri ve listesi soluktur (`useQuiet`): "Hücreye git"e çift dokunuş, altına gelen "Sonraki hücre" okuna basıp yandaki sütunu açıyordu. Kutu ilk andan yazar; bir harf yazılınca ya da bölmeden bölmeye (ok, Enter) geçince bekleme yoktur (`EditStart.isOnward`). Enter'la inilen satır yoldaysa bölme sonradan kendiliğinden açılır; o zaman bekleme vardır.
- **Bölme ve gelmemiş satır:** bölmeden Enter ile inilen ya da iki kez dokunulan satır daha yoldaysa bölme kapanır. Enter ile inildiyse satır gelince yeniden açılır; dokunulduysa "Bu hücre daha hazır değil. Birazdan yeniden deneyin." yazar ve satır gelince bir dokunuş açar.
- **Telefonda Esc denmez;** ileti "Vazgeç" düğmesini söyler.
- **Satırda başka bir bilgi değiştiği için sorulan soruya** "yazılsın" demek yalnız onu onaylar: hücrenin kendisi de arada değişmişse o ayrıca sorulur.
- **İki hücreli istekte** ("Boşalt") yalnız biri başkasınca değiştirilmişse "bir başkası burayı … yaptı" yalnız onda yazar; ötekinde "bu satırda, yazdığınızla ilgili bir bilgi" denir.
- **Başkası aynı izometriyi benden önce yazmışsa** spool o izometride aranır. Numaranın parçası değiştiği için yine sorulur (yukarıda 4. kural).
- **Ekran klavyesi olmayan dokunuş** (tablet, dokunmatik bilgisayar) da bölmeyi açar; farenin çift tıklaması ve tuşlar hücrede yazdırır.

**Bilinen**

- Telefonda numara sütunları birleşiktir: izometri, spool ve kaynak numarası oradan değiştirilemez.
- `K-01` yazıp aşağı oka hemen basan kişi, liste gelmemişse hiçbir yere gitmez.
- Ayrılmış ve aday kaynakçının kuralı karar 0025'in kodudur; bugün liste yalnız durumlarını gösterir.
- **Numara aranana kadar geçen sürede değişirse** (bağlantı yokken): kaynakçı yeni numara aldıysa eski numarasıyla yine o bulunur; eski numara bu arada başka bir kaynakçıya verildiyse yazılan numara **onu bugün taşıyanı** bağlar. Listeden seçilen kayıt ise numarası ne olursa olsun seçilendir. Hedef silindiyse hücre "bu numarada kayıt yok" der.
- **Arama beklerken kişinin rolü değişirse** hiçbir şey yazılmaz; metin nedeniyle birlikte listede kalır.
- Bağlantı yokken yenilenen sayfada seçilen kaydın adı söylenemez; bağlantı gelince gelir.
- Sayfa meşgulken gri satıra ok ile inip hemen yazan kişinin tuşları satır geldikten sonra işlenirse harf alınır: yazdığı, indiği ve o anda görünen kayda gider, ama tuşa bastığında o satır griydi. Yanlış kayda gitmesi için listenin de aynı anda değişmesi gerekir (25 Aralık 2026 denetimi).
- Yazma parçası daha gelmemişken yazılıp tarayıcının geri düğmesine basılırsa henüz hiçbir hücreye girmemiş metin sorulmadan kaybolur (açık kutudaki yazı listeye düşer).
- Firma hücresinin ikinci sorusu (`shares`) kimin adına olduğunu söylemez: arada projede olmayan biri girerse hücre "Aranamadı" der, "Yeniden dene" doğru yazar.
- Gerçek telefon, Safari, Firefox ve ekran okuyucu denenmedi.

**Ölçümler** (`node bench/grid/run.ts --only writing`): kaynakçı sütununda harf ortanca 5 ms, %95'i 12 ms (dört kat yavaş işlemcide 46 ve 57); sonraki hücre 13 ve 18 ms (81 ve 101). Sınır 100 ve 200 ms. İlk açılışın JS'i 209,4 KB (208,6 idi); ayrı gelen yazma parçası 27,9 KB (20,9 idi). İki yarı birleşince, bilgisayar başka işle doluyken ve dört kat yavaş işlemcide %95: harf 38 ms, sonraki hücre 94 ms; kaynakçı sütununda 47 ve 112 ms.

Testler: `writing-everywhere.test.tsx` (yazışın bölünmezliği ad hücresinde ve bölmede), `names-of-chosen.test.ts`, `cell-names.test.ts`, `cell-use.test.ts`, `table-leaving.test.tsx`, `lookup.test.ts`, `lookup-random.test.ts` (500 rastgele koşu; yazarken 3.000 koşuldu), `names.test.tsx`, `names-random.test.tsx` (iki kişi aynı ad hücrelerine yazar; kaydolan, kişinin yazdığı ya da seçtiğidir ve ekranda görmediği değer ezilmez), `edit-sheet.test.tsx`; gerçek sunucuyla `apps/api/src/records/write-queue.db.test.ts`; tarayıcıda `e2e/tests/cell-names.spec.ts`.

## 6-3d-1'in notları (24 Aralık 2026)

Kişi, bilgisayar ekranında yeni kaynakları tablonun altındaki satırlara yazar (§5). Olmayan izometriyi ve spool'u oradan açmak, telefonun sayfası ve zorunlu alanı sütunlarda olmayan tablolar 6-3d'nin ikinci yarısıdır; o tablolarda düğme çizilmez.

| Yer | İçerik |
| --- | --- |
| `grid/write/drafts.ts` | Saf: satır ne zaman kaydolur, neyi eksik, neyi bekliyor; bir değer satıra girince ne gider |
| `grid/write/new-rows.ts`, `next-number.ts` | Hangi yeni satırlar var; sıradaki satır neyle başlar; sıradaki numara |
| `grid/new-section.ts`, `row-name.ts`, `use-steady-rows.ts` | Liste ile yeni satırların tek tablo olması; satırın adı; liste uzayınca satırın ekranda yerinde kalması |
| `grid/filters/given-values.ts` | Süzgecin tek değere indirdiği sütunlar |
| `grid/write/NewRowsBand.tsx` | İki bölümün arasındaki satır |

**İkinci bir yol yoktur.** Yeni satır kuyrukta kaydın açılışıdır (`create`); yeni hali `draft`'tır. Hücresi öteki hücrelerle aynı düzenleyiciden, aynı `leave`, `goToPlace` ve `request` yolundan ve aynı aramadan geçer. Okunamayan ya da aranan metin, öteki satırlardaki gibi kendi başına durur; bilinince satıra katılır. Sunucuya tek ek gider: `create` cevabı kaydın adını da taşır (`label`; düğmenin adı).

- **Satır adıyla bilinir, yeriyle değil.** Yeri "listenin satır sayısı + sıra"dır ve liste sayılırken, büyürken, süzülürken değişir. Kişinin bulunduğu, bastığı ve açtığı satır `rowName` ile tutulur. Listede bekleyen bir satıra basan kişi, liste kısalınca onun yerine gelen yeni satıra geçmez.
- **Liste uzayınca yeni satır ekranda yerinden oynamaz:** tablo o kadar kaydırılır; yalnız yeni satırlar görünüyorsa.
- **Kaydedilen satır,** listenin kendisinden sonra okunduğu bilininceye kadar altta ✓ ile durur; bunu saat değil kuyruğun sırası söyler (`since`).

**Kararın sustuğu yerde seçilenler**

- **Tek kural (denetimden sonra, 25 Aralık 2026):** satır yalnız kişinin ekranda gördüğü değerlerle kaydolur. Önceki satırdan gelen bir değer kesinleşmeden ya da kırmızıyken satır kaydolmaz ve nedeni söylenir. Alan adı yazılmaz; taşınan her alan için geçerlidir:
  - Hiçbir cevap, taşınan değeri satırdan kendiliğinden silmez ya da geri getirmez. Bulunamayan spool (ağ hızlı da olsa yavaş da) sonraki satırlarda kırmızı durur, "1 satır kaydedilmedi" der. Onu yalnız kişi düzeltir ya da Delete ile boşaltır; hücreden Esc ile çıkmak boşaltmaz.
  - Numaranın bir parçası önceki satırda hatalıysa Enter'la açılan satırda imleç numaraya değil o hücreye iner.
  - İzometri, satır yoldayken (açma isteği gitmiş, cevabı gelmemiş) değişirse ona bağlı gelen değerler ekranda boşalır ve **izometriyle aynı istekte kayıtta da boşaltılır** (`goes-with.ts`, `empties`). Kişinin o arada kendi yazdığı kalır. Arkasından yeni izometrinin spool'u da yazılırsa (sırası fark etmez) eski spool, onu kişi yazmış olsa bile, izometriyle birlikte boşalır; yeni spool izometri kaydolunca aranır ve ardından yazılır. Yoksa eski spool yeni izometriye uymadığı için doğru izometri reddedilirdi. Yeni izometri bulunamazsa hiçbir şey boşaltılmaz: hücreler boş görünür, izometri kırmızıdır; vazgeçilince (Esc) değerler geri gelir. Satır ✓ aldıktan sonraki değişiklik olağan yazmadır, bağlı değerlere dokunmaz.
- **Ne kaydolur: ekranda duran.** Okunamayan metnin altında kalan değer (önceki satırdan gelen ya da daha önce yazılan) kayda gitmez. Bu, satırın **açılışı** içindir. Satır yola çıktıktan sonra yazılıp bırakılan değer olağan hücre yazmasıdır (§1, §4): bağlantı yokken beklerken üstüne okunamayan bir metin yazılırsa ya da hücre yeniden açılıp yarıda kalırsa bekleyen değer yine kaydolur, üstteki metin "kaydedilmedi" diye listelenir, Esc bekleyen değere döner. Bağlantı varken de böyle olurdu; yoksa kişinin bıraktığı değer söylenmeden kaybolurdu. Üstüne okunan bir değer yazılırsa yalnız o gider.
- **"Zorunlular doludur"** aranmakta olan ve reddedilen zorunlu hücreyi de kapsar: Firma aranırken satır gönderilmez. Önceki satırdan gelip hâlâ aranan her değer de satırı bekletir.
- **Kaydın kimin olduğunu söyleyen firma** (`shares`) da bekletir: "Bütün taraflar görsün" sorulmadan satır açılmaz. Süzgeçten gelen firma da sorulur.
- **Enter yeni satır açınca** imleç, yazmaya numaranın bir parçasında (izometri, spool, numara) başlanmışsa numara hücresine iner; başka bir sütunda başlanmışsa o sütuna. §1'in "dizinin başladığı sütun" kuralı burada izometriye götürürdü ve "beş Enter ile beş kaynak" olmazdı. Son hücrede Tab da numaraya götürür. Var olan sonraki yeni satıra inerken §1'in kuralı geçerlidir.
- **Hiçbir şey yazılmamış son satırda Enter** yeni satır açmaz; onun altına bir boş satır daha konmaz.
- **Düğmeye basınca,** süzgecin tek değeri önceki satırdan gelenin önüne geçer; Enter'la açılanda geçmez. Hazır süzgeç ve numara araması değer vermez.
- **İzometri yazılınca** ona bağlı değerler hemen gizlenir, izometri bulunup başkası çıkınca gider. Yazılan bırakılırsa (Esc) geri gelir.
- **"Kaydedilmedi" listesinde yeni satırın hücresi tek başına bırakılamaz:** "Hücreye git" ve "Satırdan vazgeç" vardır. Yalnız yanlış izometriyi bıraksaydı satır, kimse bakmadan önceki satırın izometrisiyle kaydolurdu. Esc de yalnız hücredeyken geçerlidir ve satırı silmez.
- **Tamire benzeyen numara:** rakamdan sonra bir iki harf ve tek rakam (`W04R1`, `W04-C2`). Tanımdaki sonekler 6c'de gelince onlar kullanılır. `S1W5` gibi bir numaradan sonra da öneri çıkmaz; `S1W05`'ten sonra çıkar.
- **Numara dolu:** görülen kayıtsa "Bu numara kullanılıyor: ISO-01001 / SP-02 / W20" ve listede "O kayda git"; görülmeyen kayıtsa yalnız "Bu numara kullanılıyor." Numaranın bir parçası değişmeden satır yeniden gönderilmez.
- **Sıra:** satır, bırakıldığı anda kuyruğun sonuna geçer: W07'yi W07A yapıp sonra yeni W07'den çıkan kişi haksız "kullanılıyor" almaz.
- **Kaydedilmemiş sayısı** satır için ayrı söylenir: "1 satır kaydedilmedi", "1 satır ve 2 hücre kaydedilmedi". Eksik hücrede "zorunlu" yazar; satırdan bir kez çıkılınca görünür.
- **Sayfa yenilenince** bütün satır kendiliğinden kaydolur (satırdan çıkılmıştır), eksik satır durur, hiçbir şey yazılmamış satır gider. 12 saatten eskisi sorulur.
- **Tablodan ayrılırken** yalnız kaydolamayacak satır sorulur; bütün satır, kişi nereye giderse gitsin kaydolur.
- **Tanımdaki varsayılanlar** (`preset`) satırda baştan görünür ve **kişi yazmadıkça gönderilmez**; sunucu aynı değeri kendisi yazar. Gönderilseydi kişinin sayılır, kural tablosu o hücreye bir daha dokunmazdı (karar 0030 §2). Kişinin yazdığı, varsayılanla aynı olsa da gider; boşalttığı da boş olarak gider, zorunlu alansa satır eksik sayılır. Kişinin değiştiremediği varsayılan (dar rolün firması da) hiç gönderilmez. Önceki satırdan gelen başka bir değer varsayılanın önüne geçer ve gider.
- **Kuralın doldurduğu alan** (`byRule`; bugün NDT oranları) önceki satırdan ve süzgeçten gelmez. Kaydolan kayıt satırdan farklıysa (kural yazmıştır) satır cevaptaki değeri gösterir.
- **Listeden seçmek** yeni satırda da çalışır: spool'un listesi, satıra yazılmış izometrinin spool'larını gösterir; satırın kayıt olması gerekmez.
- **Çok bağlı hücre** (`pqrs` gibi) taşınmaz; bugün hiçbir paket istemez.
- **Dar ekranda** numara sütunları birleşince satır kendi sayfasında yazılır (§10.14; ilk hali: düğme çizilmezdi).
- **Ekleme penceresi olan türde** pencere kalır, bu düğme çizilmez.
- **Düğmenin adı** "Yeni" ve türün tanımdaki adıdır: bugün "Yeni Weld". Bölümün başlığı "Yeni satırlar"dır: tanımda çoğul ad yoktur.
- **İkinci çakışmada sorma kuralı (§4), sunucudaki kayıt sayfanın bildiğinden eskiyse de geçerlidir.** Yalnız sunucu yedeğe döndürülmüşse olur: eskiden o hücre hiç ara vermeden, sonsuza dek yeniden gönderiliyordu; şimdi ikinci reddin ardından kişiye sorulur ve yazdığı durur.

**Bilinen**

- Yeni satırda bağlı kaydın kendi alanı (Revision) kaydolunca dolar.
- Kişi son satırdan çıkmadan tabloya bakmayı bırakırsa (başka düğmeye basmak satırdan çıkmak değildir) o satır kaydolmaz; sekmeyi kapatırken tarayıcı sorar.
- Yeni satırlar varken listenin 250.000'den sonraki satırlarına kaydırılamaz (tarayıcının boy sınırı).
- Taslaktaki en alttaki boş yer tutucu satır çizilmez; yeni satır düğme, Enter ya da Tab ile açılır.
- "Satırdan vazgeç" sormaz ve geri alınmaz. Sunucu cevap vermediği için listelenen satırda "kaydedilmiş olabilir" yazar.
- Taşınan bir değeri yalnız silmek, satıra bir şey yazmak sayılmaz: numarada Enter'a basılmadıysa satır sessizce gider (§5, "Onaylanmış").
- Kişinin gizlediği sütunun değeri de taşınır ve kaydolur; hatalıysa satırı tutar ve listede söylenir. Proje sahibi böyle kalmasını istedi (açık kararlar 139).

**"Yenile"den sonraki sayı.** Yeni satırlar listeye geçerken kayıt sayısı eski sayı ile yeni satırların toplamı olarak durur, yeni sayı gelince o yazılır. Okunan bir sayfanın "devamı var" demesi listenin sonu sayılmaz (`least`): eskiden sayfa, sayıdan önce gelirse 150 kayıtlık listede "101 kayıt" yazıyor ve öyle kalıyordu.

**Ölçümler:** weld log, 2.000 kaynak, gerçek sunucu, gerçek tuşlar: Enter'dan sonraki satırın yazmaya hazır olması ortanca 20 ms, %95'i 24 ms (dört kat yavaş işlemcide 133 ve 150; sınır 100 ve 200). Yeni kaynağın kaydı ortanca 44 ms, %95'i 54 ms (sınır 500). İlk açılışın JS'i 213,3 KB (ana dalda 211,4), ayrı gelen yazma parçası 35,7 KB (28,8), sıkıştırılmış; ikisi 25 Aralık 2026'nın düzeltmelerinden sonra yeniden ölçüldü.

Testler: `drafts.test.ts`, `new-rows.test.tsx`, `new-rows-carried.test.tsx` ("Tek kural"), `new-rows-waiting.test.tsx` (bağlantı yokken bekleyen değerin üstüne yazmak), `new-rows-random.test.tsx` (rastgele: satır açılır, yazılır, izometri değişir, liste uzar, bağlantı gider, numara doludur, sayfa yenilenir; kaydolan, kişinin satırda son bir şey yaptığı anda ekranda durandır ve bir kezdir; hiçbir değer kendiliğinden gitmez ya da dönmez), `next-number.test.ts`, `new-section.test.ts`, `given-values.test.ts`, `steady-fill.test.ts`, `modules/table-adding.test.tsx`; tarayıcıda `e2e/tests/cell-new-rows.spec.ts`.

## 6-3d-2a'nın notları (25 Aralık 2026)

Yeni kaydın istediği ama tablonun göstermediği alan, **o tabloya satır ekleyebilen kişide** olağan bir sütundur. Bugün hazır paketlerde tek yer Qualifications tablosudur: Certificate date, proje yöneticisinde ve kaynak mühendisinde. Kod: `new-row.ts` (`needed`), `view-definition.ts` (`withNeeded`).

- **Yeri** numaranın hemen sağıdır. Tabloda bölümü görünen bir grubun alanı o bölümün sonuna girer, başlık bölünmez. Numarası görünmeyen tabloda başa gelir.
- **Olağan sütundur:** sıralanır (süzgeci, görünümün `filters` listesinde yoksa çıkmaz), yeri değiştirilir, gizlenir; var olan kayıtta da doldurulur. Kişi gizlerse satır yine kaydolmaz; "Hücreye git" sütunu geri getirir. Yeni satırın ekranında ayrı bir yol yoktur.
- **Numaranın parçasıysa** numara bununla tamamlanır ve sütunlar bunu söyler (`key`).
- **Kimde yoktur:** satır ekleyemeyende (yalnız okuyan ya da düzelten, firma hesabının sahibi, arşivlenmiş proje, kalıcı süzgeçli tablo, kayıt listesi isteyen tür). Onların cevabı değişmedi. Alan kişiye kapalıysa cevap, alanı hiç olmayan tanımınkiyle aynıdır.
- Yetkisi alınan kişinin düzeninden sütunun adı kendiliğinden düşer (6-2'nin kuralı).
- `create.missing` cevaptan kalktı, `ANSWER_FORM` 12 oldu. Paket sürümü değişmedi: kurulu projelerde de çalışır.
- **Bilinen:** bu sürüm yayımlanırken açık duran sekme, satır eklenebilen tabloyu yeniden okuyunca "beklenmeyen bir yanıt" der; sayfa yenilenince düzelir, veri kaybı yoktur.
- **Bilinen:** ekleme penceresi olan bir türde de sütun gelir (düğme çizilmez, pencere kalır); bugün hazır paketlerde böyle tablo yok.

Testler: `view-write.test.ts` ("what a new record needs and the view does not list"), `view-hidden.test.ts`, `ready-roles-columns.test.ts`, `ready-roles-writes.test.ts`, `views.db.test.ts`, `arrangement.db.test.ts`, `modules/table-adding.test.tsx`; tarayıcıda `e2e/tests/new-row-needed.spec.ts` (WPS'in kendi tablosu da oradadır).

## Bu karar onaylanınca güncellenecekler

`docs/03` (`describe`, `new_row`), `docs/05` (İş 6 ölçütlerinin 6-3, 6-4 ve 6-5'e bölünmesi; "6-4 bitmeden ilk gerçek proje açılmaz" bu dalda yazıldı), karar 0019 (§7'deki yedi cümle; `options` ekleri; "kaçıncı satır" yolunun gerekmemesi), karar 0021 §3 (yazma sürerken tazeleme, sayfa kayması), §4 (`write`, `create`) ve §5 (Enter satırı), `docs/07` (hücrenin halleri), `docs/acik-kararlar.md`, `docs/bekleme-listesi.md` (tarihte üst sınır, çevrimdışı giriş), `docs/sozluk.md`.

## Denetimden sonra değişenler

| Bulgu | Nerede | Değişen |
| --- | --- | --- |
| Y1 | §4 "Bekleyen değer" | `base`, göndermeden önce karşılaştırma; tekrar cevabı değer taşır |
| Y2 | §4 "Kimin adına", §7 | `person`, `person_changed` |
| Y3 | §3 | Bağ listesinde kendiliğinden vurgu yok; taslak 1 ve 4 |
| Y4 | §3, §7 | `link_mismatch` sunucuda, bağımlılarda da; bağlı arama bekler |
| Y5 | §5 | `carry` içinde `with` |
| O1 | §4 "Kuyruk" | Yola çıkan gövde donar |
| O2 | §4 "Okuma yazmayı ezmez" | Yazarken sıra değişmez; sonraki sayfa geriden istenir |
| O3 | §5 | Onay kuralı, anahtar hücreleri, `next` ve tamir soneki, hatalı değer taşınmaz |
| O4 | §4 "Yazılan nerede durur" | 12 saat, tek sahip, çıkış sorusu, açık kutu, yalnız metin ve kimlik |
| O5 | §3 | Kapandı: hücrede anahtar yazar, anahtar boş olamaz |
| O6 | §3, §7 | `expects` kaldırıldı; `describe` okuma yetkisi ister; `create` yalnız görünen alanlar |
| O7 | §4 "Başkası değiştirmişse" | Araya giren söylenir; aynı grup öğesinde sorulur |
| O8 | §4 "Hangi cevapta ne olur" | Tablo |
| D1, D2, D4, D5, D6, D7, D8 | §1, §3, §4, §7 | İşlendi; D8 aynı numaralı WPS'lerde ve aynı firma numarasını taşıyan kaynakçılarda |
| Parçalar | "Parçalar" | 6-3b ikiye bölündü; 5-4a ve 5-4b'ye ölçüt; saf motor girişi |

**D3** (metin birinin bir numarası, ötekinin öteki numarasıysa): sıra bellidir, önce proje numarası, bulunamazsa satırdaki firmanın numarası. Aynı adımda iki kişi çıkarsa sorulur (§3).
