# 0027: Excel'den yapıştırma

Durum: **kabul edildi** (24 Aralık 2026). İlk tarafsız denetim dört engel buldu; bu metin onlara göre düzeltildi (sondaki tablo). Proje sahibi taslak resimleri onayladı ve soruları cevapladı ("Proje sahibinin cevapları"). 6-5a yazıldı: panoyu okuyan işlevler, sorular ve önizleme; henüz hiçbir şey yazmaz. 6-5b'nin sunucu yarısı (`match`, Y3) yazıldı; ekranı bekler ("6-5b'nin sunucusu: notlar"). İş 6, parça 6-5 (`docs/05`, karar 0021 "Parçalar").

## Bağlam

Proje sahibi weld log'unu Excel'den parça parça kopyalayıp programa yapıştırmak istiyor. Amaç, weld log'u baştan sona doldurabilmek: hem var olan kaynakların boş hücreleri hem programda henüz olmayan kaynaklar.

Hazır olanlar: metni değere çeviren `readCell` ve `withoutGuess` (karar 0024 §2), metni kayda çeviren `resolve` (karar 0019 §1), çok kaydı tek işlemde yazan rota 7, işlemi geri alan rota 13, bekleyenlerin kuyruğu (karar 0024 §4). Bu karar yalnız eksik olanı söyler.

İncelenen iki gerçek düzenin (adsız) tasarımı belirleyen özellikleri: 87 ile 100 sütun, 11.659 ile 70.879 satır, birinde iki satırlı başlık; yinelenen kaynak numaraları (1 ve 255), `#N/A`, boş yerine `-`, aynı sütunda tarih ve metin, bir hücrede birden çok kaynakçı (682), 0,1 ile 0,25 yazılmış yüzdeler, tamir satırları, kaynak olmayan bağlantılar.

**En büyük tehlike yanlış satırdır, yanlış yazım değil.** Yanlış kaynağa geçen ya da ikinci kez açılan kaynakta her değer geçerli görünür; hiçbir denetim yakalamaz.

## Karar

### 1. En küçük işe yarar parça

Excel'de numara sütunlarıyla birlikte kopyala, tabloda Ctrl+V, eşle, önizle, yaz, gerekirse geri al. **Aralık seçimi buna gerekmez.** Shift+ok, sürükleyerek seçme, tablodan kopyalama, doldurma (Ctrl+D, Ctrl+R, köşeden) ve yerine göre yapıştırma sonraki parçadadır (6-5e).

Araç çubuğunda **"Excel'den yapıştır"** düğmesi durur: boş tabloda tıklanacak hücre yoktur, tuşu bilmeyen kişi de yolu bulur. "Buraya Ctrl+V" yazan bir kutu açar; panoyu kendisi okumaz, çünkü tarayıcı izin sorar. Düğme yalnız tabloda bir şey yazabilen kişiye ve numarası olan türde çizilir. Hücrenin içi açıkken Ctrl+V bugünkü gibi metne yapıştırır. Telefonda düğme yoktur.

### 2. Satır nasıl bulunur: yalnız numaraya göre

Kaynağı **kopyalanan numara** buldurur (weld log'da Isometric, Spool, Weld no). Tablodaki sıra, süzgeç, gizli sütun ve etkin hücre önemsizdir. Bulunan kaynak güncellenir, bulunamayan §3'teki koşullarla yeni kaynaktır. Numaranın hangi sütunlardan oluştuğu tanımdan gelir (`key`); motorda ve ekranda tür adı geçmez.

| Kopyalanan | Ne olur |
| --- | --- |
| Tek hücre | Elle yazılmış gibi etkin hücreye yazılır. Formül hatası ve `####` burada da reddedilir |
| Birden çok hücre, numara sütunları eşlenmiş | Numaraya göre |
| Birden çok hücre, numaranın zorunlu bir sütunu yok | Hiçbir şey yazılmaz: "Kaynakların hangisi olduğu belli değil. Excel'de Isometric, Spool ve Weld no sütunlarını da seçip yeniden kopyalayın." Sütun adları tanımdan gelir |
| Zorunlu olmayan numara sütunu (Spool) yok | Kişi eşleme sayfasında "Excel'de yok" der; bütün satırlarda boş sayılır ve §3'ün boş parça kuralı işler |

- **Yerine göre yapıştırma yoktur.** Üç yoldan sessizce yanlış kaynağa yazıyordu: aradaki boş satır bloğu kaydırır; weld no her izometride W01'den başladığı için numara karşılaştırması yanlış izometriyi yakalamaz; başlıksız sütunlar yan sütuna kayar. 6-5e'de ayrıca tasarlanır.
- **Yapıştırma var olan kaynağın numarasını hiçbir zaman değiştirmez.** Numara tek tek, hücrede düzeltilir. Aynı bölümü ikinci kez yapıştırmak zararsızdır: hepsi "Aynı" çıkar, bir şey yazılmaz.
- **Yineleme bulunan kayda göre aranır, metne göre değil,** ve bütün sorular cevaplandıktan sonra yeniden aranır: `W1` ile `W01`, eski ile yeni numara aynı kaydı bulabilir. Her hücresi aynı olan iki satır bir kez yazılır ve söylenir. Farklıysa ikisi de yazılmaz; önizleme yalnız **farklı** hücreleri yan yana gösterir, kişi birini seçer.
- Yazılan, kaynağın **eski** numarasıysa: "Bu kaynağın numarası şimdi W07A." Kişi ona yazmayı seçebilir.

### 3. Yeni kaynak ikinci kez açılamaz

**Bir satır, ancak şu beşi birden sağlanırsa "Yeni"dir;** biri eksikse sorulur ya da satır sorunludur:

1. Numaranın zorunlu bütün parçaları doludur, okunmuştur ve bağları (izometri, spool) bulunmuştur.
2. Programda bu numarada ya da bu eski numarada kaynak yoktur.
3. Programda ve kopyalananda **karışabilecek** kaynak yoktur ya da kişi "bu ayrı bir kaynak" demiştir.
4. Kişinin açma izni vardır (görünümün `create` alanı; süzgeçli görünümde de yoktur).
5. Zorunlu alanları doludur.

**Karışabilir** iki numara: zorunlu parçaları aynı, zorunlu olmayan parçası (Spool) da aynı **ya da birinde boş**. "Aynı", baştaki sıfırlara, boşluğa ve tireye bakmaz; yalnız rakam yazılmışsa harflere de bakmaz: `W1`, `W-01`, `W 01`, `01` ile `W01`. İki spool da dolu ve farklıysa kaynaklar ayrıdır, sorulmaz.

- **Spool bir bölümde boş, bir bölümde doluysa** eşlemeden sonra bir kez sorulur: "Spool 6 satırda boş. Neden?" Cevaplar: "Excel'de birleştirilmiş hücre: üstteki spool geçerli", "Bu kaynakların spool'u yok", "Bu satırları yazma". Hazır seçili cevap yoktur.
  - Üstten alma yalnız aynı izometrinin içinde olur, önizlemede işaretlenir; üstünde değer olmayan satır sorunludur; araya giren boş satır ya da başka izometri üstten almayı keser. Üstten alınan değer kanıt sayılmaz: aynı izometride o weld no **başka** bir spool ile varsa satır yine sorulur.
  - Zorunlu parçada (Isometric) yalnız ilk ve son cevap vardır.
- **Spool'u boş satır, programda spool'lu bir kaynakla karışıyorsa** (ISO-1012 / W02 kopyalanmış, programda ISO-1012 / SP-01 / W02 var) gruplanıp sorulur: "Programdakine yaz", "Ayrı kaynak olarak aç", "Yazma". Birden çok kaynakla karışıyorsa yalnız "Yazma" vardır: "Spool sütununu doldurun." Spool'suz tam eşi olsa da, spool'lu bir benzeri varken sorulur.
- **Benzer yazım** da gruplanır: "Excel'de W1, programda W01 yazılı 40 satır: aynı kaynaklar mı?"
- "Yaz"a basılınca yeni satırlar için arama **bir kez daha** yapılır; cevabı değişen satır yazılmaz, önizlemeye döner. Tam aynı numarayı ayrıca veri tabanı engeller (`key_taken`). Kimlikler önizlemede üretilir, yeniden denemede değişmez.
- **Tamir satırına benzeyen numara.** Var olan ya da kopyalanan bir numaranın rakamla başlamayan devamı (`W04` varken `W04R1`, `W04-R1`) yazılır: ayrı kaynak gibi eklenir, adede ve inch-dia'ya katılır (cevap 4). Yine bir kez sorulur, çünkü sonek tamir olmayabilir; **seçili gelen cevap yazmaktır,** öteki "Bu satırları yazma"dır. Önizleme kaç böyle satır olduğunu ve sayıya katıldığını söyler. 6-5a'nın önizlemesi yalnız kopyalananın içindekileri sayar ve sormaz; soru ve programdaki numaralar 6-5c'dedir. Söz de vermez: "yazılırsa her biri ayrı kayıt olur ve sayılara katılır" der, en çok dört örnek gösterir ve istenmeyen satırı seçmeden yeniden kopyalamayı kişiye bırakır. Zorunlu hücresi okunmamış satır bu sayıya girmez (§12).

### 4. İzin: satır gönderilmeden ayrılır

Rota 7'de izni olmayan tek bir "aç" satırı ya da aynı kimliğin iki kez geçmesi **bütün isteği** düşürür. Bu yüzden önizleme böyle satırı hiç göndermez; `paste-plan.ts` isteği kurarken son kez bakar: her kimlik bir kez, her satırın işi izinli, sınırların içinde.

- **Açma izni olmayan kişi** (hazır rollerde taşeron kalite ve kaynak mühendisi) numarası bulunan kaynakları olağan biçimde günceller. Bulunamayanlar "Yeni" değil "Yazılmaz"dır: "Bu numarada kaynak yok ya da size açık değil. Yeni kaynak açma yetkiniz yok." "Numaraları kopyala" düğmesi listeyi açabilecek kişiye göndermek içindir. Yeni kaynak kutusu ve Firma sorusu çizilmez.
- Taşeron kalite yalnız kendi firmasının kaynaklarını bulur. Yazamadığı sütunlar (Firma, RT kategorisi, muayene oranları, iptal) eşlemede gridir: "Bu sütuna yazamazsınız, atlanır."
- Değiştirme izni olmayan satır ve kilitli hücre (`can.writable`) da gönderilmez, sayılır.

### 5. Pano ve sütunlar

Excel panoya düz metin koyar; yalnız `text/plain` okunur.

- **Tırnak** ancak hücrenin başındaysa, içinde satır sonu varsa, sekme yoksa, yalnız boşluk değilse ve kapanışından sonra sekme, satır sonu ya da metnin sonu geliyorsa ayraçtır. Yoksa harftir: `6"` altı inçtir, yan yana iki `"` iki ayrı hücredir. İçi satır sonuyla başlayan tırnaklı hücre hiç okunmaz: satırın sonundaki `"` ile alt satırın başındaki `6"` panoda aynı görünür.
- **Satır sonu.** Windows'ta satırların `\r\n` ile, hücre içindeki satırların yalnız `\n` ile bittiği kabul edilir. Tırnakların arasında `\r\n` varsa bu tek hücre değil, `"x` ile `6"` gibi kapanmamış tırnaklı iki hücre olabilir: blok okunmaz. Bütün satırları tek işaretle biten panoda ikisi ayırt edilemez; orada tırnaklar harf sayılınca da dikdörtgen çıkıyorsa blok okunmaz. Kalan boşluk "Bilinen sınırlar"dadır. Ret iletisi içinde birden çok satır ya da tırnak olan hücreyi söyler, çünkü kişi Excel'de o tırnağı görmez.
- **Çok satırlı hücre** okunur, ama tek satır alan sütunda sorunludur ve nedeni öyle yazılır: "Excel'de bu hücrede birden çok satır yazı var (Alt+Enter ile ayrılmış)." Uzun metin ve çok seçimli liste satırları alır.
- **Büyüklük** sekmeler sayılmadan ölçülür (4 milyon harf): bütün satır kopyalanınca her satır, boş hücreleriyle, 16.384 sekme taşıyabilir. Bu boş hücreler okunurken atlanır.
- **Dikdörtgen denetimi:** satırların sütun sayısı farklıysa hiçbir şey okunmaz: "Kopyalanan bölümün sütunları tutmuyor. İçinde sekme olan hücre olabilir."
- Yalnız `"` (ya da `''`, `""`, `-"-`) olan hücre her sütunda sorunludur: "Yukarıdakinin aynı işareti. Değerin kendisini yazın."
- Bütünüyle boş satır atlanır; numaraya göre yazıldığı için hiçbir şey kaymaz.
- **Gizli sütun ve satır** da kopyalanır (süzgeçle gizlenen satır kopyalanmaz); eşlemede görünür.

**Eşleme sayfası** her Excel sütununu ilk değeriyle ve programdaki sütunu birimiyle gösterir ("Diameter (in)"). Numara sütunları üsttedir ve eşlenmeden önizleme açılmaz.

- İlk satırda en az iki hücre tablonun sütun adlarıyla (iki dilde) aynıysa o satır başlıktır; değilse kişi "İlk satır başlık" diyebilir. İki satırlı başlıkta alt satır addır; alt hücre boşsa (dikey birleşik) üstteki. İkisi birlikte ancak alt satırda da en az iki ad tanınırsa başlık sayılır, yoksa kişi söyler.
- **Veri satırı başlık sayılmaz.** Bir seçim listesinin değeri de olan ad (RT hem sütun hem yöntem) başlık kanıtı değildir. Üst satır kendi başına başlıksa ve tanınan adlarından birinin altı doluysa alt satır ilk kayıttır. Sayfa hangi satırları başlık saydığını yazar ("1. satır başlık sayıldı"), kişi değiştirebilir.
- **Üst başlık tutmuyorsa eşlenmez.** İki satırlı başlıkta sütunun üstünde "RT" yazıyor, tablodaki tek "Date" ise Welding grubundaysa sütun seçilmemiş gelir. Üst hücre birleşikse yazısı yalnız ilk sütunun üstündedir; sağındaki boş üst hücreler onu sürdürür sayılır, yeni bir üst yazıya kadar. Tabloda grubu olmayan sütun da, Excel'de bir üst başlığın altındaysa, seçilmemiş gelir.
- **İki yanda da bir kez geçen** tam aynı ad kendiliğinden eşlenir. Yinelenen ad ("Heat no", "Welder 1") ve benzer ad ("JOINT NO") seçilmemiş gelir. Seçilmeyen sütun yazılmaz ve öyle söylenir; iki Excel sütunu aynı yere eşlenemez.
- **Başlıksız blokta hiçbir sütun sırayla eşlenmez.** Eşleme ve soruların cevapları sekme açıkken bellekte durur: aynı başlıklarla ya da başlıksız ve aynı genişlikte **kopyalanan** (sondaki boş sütunlar sayılır) sonraki parçada **dolu gelir ama sayfa yine gösterilir**. Uzun dosyanın ikinci parçasında başlık olmaz; bu olmadan her parçada yirmi seçim yapılırdı.
- **Cevap, yalnız verildiği soruya cevaptır.** Her cevap sorulduğu soruyla birlikte saklanır; yeni parçada seçenekler ve kanıt aynı değilse soru cevapsız gelir. `10, 25, 1` için verilen "1 = %1", `0,1, 0,25, 1` için geçerli değildir; "12.08.2026: önce ay" cevabı, ilk sayısı 12'den büyük bir hücresi olan parçada kullanılmaz; "-" boş demekse `NR` yine sorulur; "bu sütunu yazma" da o soru yoksa düşer. Aynı kural tek yapıştırmanın içinde de işler: bir cevap öteki soruyu değiştirirse öteki yeniden sorulur. Hücrelerden kendiliğinden anlaşılan sıra sonraki parçaya taşınmaz.
- Başlıkta sütunun birimi olmayan bir ölçü geçiyorsa (`mm`, `DN`) eşleme satırı uyarır: "Bu sütun inç ister."
- Hesaplanan ve rapordan dolan sütun gridir. Kişinin görmediği sütunun adı tanınmayan her başlıkla aynı cevabı alır: "Bu adda yazabileceğiniz bir sütun yok."

### 6. Değerler: tahmin yok, bir kez sorulur

Her hücre `readCell` ile, seçim `withoutGuess` ile okunur; ikinci bir okuyucu yazılmaz, cevaplar ona bağlam olarak gider. **Soru hücre başına değil yapıştırma başınadır** ve "bu sütunu yazma" cevabı vardır. Önizlemenin üstünde nasıl okunduğu her zaman yazar: "Weld date: önce ay. Değiştir."

**Tarih.** Kanıt ve soru ayraca bakmaz: nokta, eğik çizgi, tire, boşluk ve ayraçsız sekiz rakam aynıdır.

| Sütunda | Ne olur |
| --- | --- |
| Bir hücrede ilk sayı 12'den büyük, hiçbirinde ikincisi değil | Gün öndedir, sorulmaz, önizlemede kanıtıyla yazar: "1 hücreden anlaşıldı: 15/8/2026". Tek hücre de kanıttır; yanlış olabileceği için sayısı ve örneği görünür |
| Tersi (`12.13.2026`) | Sorulur; "önce ay" seçili gelir |
| Kanıt yok (hepsi 12 ve altı) | Sorulur, seçili cevap yoktur: "12.08.2026 hangi gün?" |
| İki kanıt birden | Dosya karışıktır: yalnız tek türlü okunabilen hücre yazılır, kalanı sorunludur |
| Yıl iki basamak (`12.08.24`, `24-08-12`, `26-Dec-12`) | Kanıta bakılmadan sorulur; seçenekler yılı dört basamakla yazılmış tam tarihlerdir ve tamamlanan yılların ilkiyle sonuncusunu yazar ("2019 ile 2046 arası") |
| **Yıl yok** (`12.Ara`, `26-Dec`, `12/05`) | Okunmaz, sorunludur: "Excel'de yıl görünmüyor. Sütunu gün.ay.yıl biçimine getirip yeniden kopyalayın." |
| `2026-12-08`, `12 Aralık 2026` | Tek anlamlıdır, sorulmaz |
| `46361` | Çevrilmez: "Excel'de bu sütunu tarih biçimine getirin." |

Kanıt her tarih sütununda ayrı aranır. Kanıtı ve seçenekleri aynı olan sütunlar için soru birdir ve onları adıyla sayar; ötekiler baştan ayrı sorulur (dört basamaklı yıl ile iki basamaklı yıl, 1900'lü ile 2000'li ve gelecek yıla tamamlanan sütunlar da), bir sütunun kanıtı ötekine işaret koymaz. "Seçili gelen" cevap, kişi ilerlemeden değer üretmez. İki kanıt birden olan sütunda iki basamaklı yıl hiç okunmaz.

**Yüzde.** Karar sütunun kopyalanan bütününe bakar. İşaretli (`%10`) hücre ve `0` belirsiz değildir; **işaretsiz `1` her zaman belirsizdir.**

| Sütundaki işaretsiz sayılar | Ne olur |
| --- | --- |
| Birden büyük yok (`0,1`, `0,25`, `1`) | Sorulur: "0,25 = %25 ve 1 = %100 mü, yoksa %0,25 ve %1 mi?" Cevap bütün sütuna uygulanır |
| Birden büyük var, ayrıca `1` var, kesirli yok | `1` için sorulur: %1 mi, %100 mü |
| Birden büyük var, birden küçük de var | Karışıktır: `1` ve küçükler sorunlu hücredir, kalanı yazılır |

Yalnız `1` görülen sütun ile kesir görülen sütun ayrı sorulur; birinin cevabı ötekine geçmez.

**Ötekiler.**

- `1.250`: tek ayraç ve ardından tam üç basamak varsa sütun başına bir kez sorulur; üç basamak tutan sütunda ve dilin kendi ayracında da (tek hücreye yazma karar 0024'teki gibi kalır). Sütunun öteki hücreleri ayracı belli ediyorsa (`0.250`, `7.11`, `1.234,5`) o cevap seçili gelir, yine sorulur; iki ayraç da ondalık kullanılmışsa sorulmaz, belirsiz hücre sorunludur. `1.250` ile `1,250` aynı cevapla ayrı sayılar olur: bir sütunda ikisi de varsa soru ikisini de gösterir, ayrı sütunlardaysa ayrı sorulur.
- `-`, `N/A`, `NA`, `NR`: böyle hücre varsa "boş mu demek?" diye sorulur, metin sütununda da.
- Formül hatası (`#N/A`, `#YOK`, `#REF!`, `#BAŞV!` ve ötekiler), yalnız `#`'ten oluşan hücre ve üslü yazılmış sayı (`1,23457E+11`) metin sütununda da sorunludur: "Excel'de sütun dar, genişletip yeniden kopyalayın."
- **Excel'de boş olan hücre programdaki değeri silmez** (cevap 1). Silmek için Delete vardır.

### 7. Bağ hücreleri

- Metinler alan başına yinelenenler atılarak `resolve` ile en çok 1.000'lik isteklerle aranır. Kaynakçının dört sırası dört ayrı sütundur, tek `set` içinde yazılır; kopyalanmayan sıraya dokunulmaz. Bir hücrede iki kaynakçı (`K-014/K-022`) bölünmez, sorunludur.
- **Önizleme bulunan kaydın bugünkü numarasını yazar,** kopyalanan metni değil. Eski numarayla bulunduysa hücre işaretlenir ve sayılır: "Excel'de K-007, bugün K-014" (Y3).
- **Aynı yanlış bir kez düzeltilir.** Sorunlar (sütun, metin, neden) ile gruplanır: "K-14, 3 hücre". Kişi doğrusunu yazar, listeden seçer ya da "Bu satırları yazma" der. Tanınmayan seçenek (`Butt`) da böyledir.
- **Kaynak olmayan bağlantı (flanş, dişli) girmez** (cevap 4). Ayrı bir kural gerekmez: `FL` gibi bir tip Weld type listesinde yoktur ve o alan zorunludur, bu yüzden satır yeni kaynak olamaz. Kişi bu tipi listedeki başka bir seçenekle eşlemezse satırları yazılmaz, sayısı söylenir.
- Birden çok kayıt uyarsa (iki firmanın WPS-01'i) aynı metin ve aynı firma için bir kez seçilir (62. karar).
- **Yapıştırırken açılabilen bağ, yalnız numaranın parçası olan bağdır** (ölçüt tanımdan çıkar): izometri ve spool uyar, kaynakçı ve WPS uymaz. 6-5d'ye kadar hiçbiri açılmaz: "Numaraları kopyala" ile alınıp Isometrics ve Spool list tablolarına yapıştırılır. 6-5d'de liste tek onayla, zorunlu alanları sorularak, kendi işlemiyle açılır (cevap 2).

### 8. Önizleme

**Birden çok hücrelik her yapıştırma önce önizlenir** (cevap 5): hemen yazan bir yol güvenli değildir.

- Üstte sayılar: yeni, değişecek, aynı, dolu olup değişecek hücre, yazılmayacak satır, sorunlu hücre. Altında kopyalanan satırlar, durumlarıyla (Yeni, Değişecek, Aynı, Yazılmaz). İlk sütunun adı **"Kopyalanan satır"**dır: Excel'in kendi satır numarası panoda yoktur. Altta gruplanmış sorunlar.
- **Dolu hücrenin üstüne yazılır ama gizlenmez:** eski değer üstü çizili durur, "Yalnız boş hücreleri doldur" hepsini korur.
- **Bir hücre hatalıysa ötekiler yazılır.** Numarayı oluşturan hücre hatalıysa, yeni kaynağın zorunlu hücresi eksikse ya da kaynakla spool'u uyuşmuyorsa satırın bütünü yazılmaz.
- **Zorunlu olup Excel'de bulunmayan değer (Firma) bir kez sorulur,** önizlemenin üstünde ve yalnız yeni satırlar için. Seçilmeden yeni satırlar yazılmaz, değişenler yazılabilir. Kaydı başkalarına açan firma seçilince uyarı çıkar (`shares`). Elle girişteki `carry` burada taşımaz.
- **Enter:** düzeltme kutusundayken yalnız o düzeltmeyi yapar. Dolu hücre değişecekse, yazılmayacak satır ya da cevapsız soru varsa odak "Yaz" düğmesinde başlamaz: Excel'de Ctrl+C'den sonra Enter alışkanlıktır.
- Önizleme açıkken sayfa yenilenirse yapıştırma kaybolur, hiçbir şey yazılmamıştır. Kopyalanan metin saklanmaz ve günlüğe yazılmaz; "Yaz"dan cevaba kadar yalnız **istek** sekme deposunda durur, çıkışta silinir.

### 9. Büyüklük, yazma, kopma

**Bir yapıştırma = bir istek = bir işlem = bir geri alma.** Bölünmez ve sessizce kırpılmaz; bu, karar 0019'un "ekran daha geniş yapıştırmayı böler" cümlesini değiştirir.

**Kaç satır sığar.** Rota 7 en çok 1.000 kayıt, 20.000 değer ve 2 MiB alır. Kaynakçı iki değerdir (sırası ve kimliği). Motorun sayacıyla (`sizeOf`) örnek satırlar sayıldı:

| Yeni kaynak | Satırdaki değer | Sığan satır |
| --- | --- | --- |
| 20 sütun, ikisi kaynakçı | 22 | 909 |
| 20 sütun, dördü kaynakçı | 24 | 833 |
| Aynısı, Firma bir kez sorulmuş | 25 | **800** |
| Yazılabilen 44 sütunun hepsi dolu | 48 | 416 |

Boş hücre, aynı kalan hücre ve var olan kaynağın numarası gönderilmez; gerçek parçada sığan satır çoğu kez daha çoktur.

- **Sınır durur, ekran dürüst söyler** (cevap 6). 20.000'i yükseltmek seçilmedi: 1.000 yeni kaynak 19 değerle yüklü makinede 3,1 ile 6,4 sn sürdü, hedef 3 sn'dir ve her değer geçmişe ayrı satır yazar. Kaynakçıyı bir değer saymak da yetmez (Firma ile 21 değer, 952 satır) ve sayacı her rotada değiştirirdi. 6-5c boş makinede ölçer; 3 sn tutuyorsa sınır 25.000'e çıkarılır ve bu blok 1.000 satıra ulaşır.
- 1.000'den çok satır hemen söylenir. Değer ve gövde boyu önizleme kurulunca, gidecek istekten sayılır (`sizeOf` web girişine eklenir): "Bu genişlikte ilk 810 satır sığıyor. Excel'de ilk 810 satırı kopyalayın, kalanını sonra yapıştırın." Hiçbir şey yazılmaz. 11.659 satırlık dosya yaklaşık 15 ile 30 yapıştırmadır.
- **Sıra.** Yapıştırma kuyrukta **kendi birimidir**, kayıt başına bekleyen yazma değildir: önündeki hücreler biter, tek başına gider. Karar 0024'ün "kayıt başına bir yazma ve ortak istek kimliği" notu değişir; o yolda çakışan satır kendiliğinden yinelenirdi. Bağlantı yoksa önizleme açılmaz ve nedeni söylenir. Yazarken "Yazılıyor" görünür.
- **Kopma.** İstek ve `requestId` gönderilmeden önce sekme deposuna yazılır (sığmazsa bellekte durur: "Bitene kadar sayfayı kapatmayın"). Cevap gelmezse aynı istek aynı kimlikle yinelenir; sunucu ikinci kez yazmaz. Beş hatadan sonra durulur: "**Yazılıp yazılmadığı bilinmiyor.** Yeniden dene."
- Tekrar cevabı yazılmayanların nedenini taşımaz; o satırlar listelenir, kendiliğinden yeniden gönderilmez.
- **Araya giren başkası.** Her satır önizlemede okunan `version` ile gider. Değişen satır yazılmaz (`version_conflict`), ötekiler yazılır. Toplu cevap bugünkü hali taşımaz; ekran bu satırları `match` ile **yeniden okuyup** listeler. "Kalanları yeniden önizle" yalnız onlarla yeni önizleme açar; onun yazdığı ayrı işlemdir.
- Yalnız sunucunun bildiği ret (gizli kaydın numarası, `link_mismatch`, karar 0025'in kuralları) satırın bütününü tutar; satır nedeniyle listelenir.

### 10. Geri alma

Yazma bitince tablonun üstünde şerit durur: "32 kaynak yazıldı: 29 yeni, 3 değişen" ve **"Yapıştırmayı geri al"** (rota 13). Yazılan hücreler, şerit kapatılana kadar açık mavi durur; ayrı bir süzgeç yoktur. Şerit sonraki yapıştırmaya, kapatılana ya da sayfa yenilenene kadar kalır.

- **6-5, 6-4'ü beklemez.** Karar 0021 geri almayı toplu düzenlemeden önce ister; bu düğme o koşulu sağlar. Rota istemcisi burada yazılır, 6-4 onu kullanır. "6-4 bitmeden ilk gerçek proje açılmaz" kuralı durur.
- Sonradan değişmiş değer geri alınmaz ve üç sayı ayrı söylenir: "28 kaynak geri alındı, 2 kaynakta bazı alanlar kaldı, 2 kaynak olduğu gibi kaldı: sonradan değiştirilmiş."
- Açılan kaynaklar çöpe gider. Silme yetkisi olmayan kişi yalnız hiçbirine başkası dokunmamışsa geri alabilir; yoksa: "Geri alınamadı. Hiçbir şey değişmedi. Silme yetkisi olan biri geri alabilir."

### 11. Sunucuda gerekenler

| No | Ne |
| --- | --- |
| Y1 (var) | `POST /records/:type/match`: numara parçaları **metin** olarak, en çok 1.000 satır, `columns`, gövde 256 KiB. Bağı kendi içinde ve **yalnız okuma izniyle** çözer (`resolve` yazma izni ister). Satır başına bir cevap: `record` (liste biçiminde, `can` ve `version` ile), `old`, `many`, `missing` (hangi parçanın bulunamadığı ve bulunan bağların kimlikleriyle). Hepsinde `near`: §3'e göre karışabilen kayıtlar, en çok beşi, nedeniyle (yazım ya da boş parça) |
| Y2 (var) | `viewDefinition` sütununda `key: true`, `keyPlace` (numaranın kaçıncı parçası) ve `optional`, yazma hakkına bağlı olmadan. Numaranın bir parçası tablonun sütunu değilse hiçbiri söylenmez: eksik numarayla kaynak aranmaz. Numara alanı gizlenemediği için yeni bir şey söylemez |
| Y3 (var) | `resolve` cevabına bulunan kaydın bugünkü adı (`label`, seçenek listesindeki gibi) ve eski numarayla bulunduysa `old: true` |

`match` yalnız görünen kaydı arar, görünmeyen `missing`'dir ve `near` içinde sayılmaz. Satırı `readRecords` okur, numarayı `buildKey` kurar, eski numara `toldKeys`'ten geçer; `key_history` tutmayan türde eski numara sorulmaz. Göç, yeni yetki, şema ve paket değişikliği yoktur.

**Kod düzeni.** `apps/web/src/grid/paste/`. Okuyan işlevler `clipboard.ts`, `headings.ts`, `mapping.ts`, `doubts.ts`, `read-block.ts`; ekranın saf yarısı `targets.ts` (görünümden sütunlar), `sheet.ts` (bir yapıştırmanın hali), `questions.ts` (sayfadaki sorular), `summary.ts` (sayılar ve sorun grupları), `memory.ts` (önceki parça), `problem-text.ts` (kod başına cümle); ekran `PasteDialog.tsx`, `PasteBox.tsx`, `PasteMapping.tsx`, `PasteQuestions.tsx`, `PastePreview.tsx`, `PreviewRows.tsx`; metinler `messages-paste.ts`. Düğmeyi `modules/use-paste.tsx` bağlar; ilk açılışa yalnız `can-paste.ts` girer. 6-5b `paste-plan.ts` (saf: satır durumu, gidecek istek) ve `PasteResult.tsx` ekler. Gönderme `write-store.ts` içindedir. Hiçbiri tür ya da alan adı bilmez.

### 12. 6-5a'nın ekranı: notlar

- **Üç adım, tek pencere:** "Buraya Ctrl+V" kutusu, sorular, önizleme. Taslak resimde önizleme tablonun yerini alıyordu; burada sayfanın üstünü kaplayan penceredir. İçeriği aynıdır, arkadaki tablo yerinde kalır (kaydırma, etkin hücre), klavye pencerede kalır.
- **Pencere sunucuya hiç gitmez.** Bu yüzden "Yeni" ve "Değişecek" yazmaz: satırların programdakilerle karşılaştırılmadığını, hangi sütunların programda aranmadığını ve hiçbir şey yazılmadığını söyler. "Yaz" düğmesi yoktur. Birden çok kez kopyalanmış aynı satır da söylenmez, çünkü yineleme bulunan kayda göre aranır (§2).
- **"Bu sütunu yazma" denen soru sayfada kalır** ve cevabı değiştirilebilir. Ok tuşuyla seçenekler arasında gezen kişinin elinin altından kaybolmaz.
- **Seçili gelen cevap,** kişi "Önizlemeyi göster"e basınca cevaptır; o basıştan sonra ortaya çıkan soru açık kalır ve sayfa yeniden gösterilir.
- **Yeni kayıt olamayan satır.** Zorunlu, numaraya girmeyen ve kopyalanmış bir hücresi boş ya da sorunlu olan satır "Yeni kayıt olamaz" diye işaretlenir, sayılır ve nedeni sütun adıyla yazılır; numarası programda varsa öteki hücrelerinin kullanılacağı da söylenir. Ölçüt sunucunun zaten gönderdiği `required` işaretidir: flanş ve dişli satırı böyle ayrılır, kod onları tanımaz. Weld type sütunu hiç kopyalanmazsa ayırt edilemezler; bu 6-5c'nin tasarımında ele alınır.
- **Ctrl+V her adımda yeni bölümü okur.** Seçilen sütunlar hatırlanır. Yeni bölüm okunamazsa ekrandaki bölüm yerinde kalır ve nedeni yazılır.
- **Cevap Excel sütununa aittir.** Programdaki bir sütuna başka bir Excel sütunu seçilince önceki sütuna verilen tarih, sayı, yüzde, boş parça, `-` ve "bu sütunu yazma" cevapları düşer; aynı sütun geri seçilirse durur. Sonraki bölümde aynı sütunla dolu gelir.
- **Söylenmeden kaybolan yoktur.** "Bu sütunu yazma" denen sütun da yazılmayacaklar listesindedir. Numaranın zorunlu olmayan parçası bütün satırlarda boşsa "Nasıl okundu" bunu söyler, çünkü o durumda soru çıkmaz. Kesilen uzun değerin tamamı ipucu metnindedir.
- **Önizlemede sayı** binlik ayracı ve yuvarlama olmadan yazılır (`1250 in`, `%0,125`): Excel'deki `1.250` ile karışmasın. Tablonun yazımı değişmez.
- **Yana kaydırırken** "Kopyalanan satır" hep durur; numara sütunları yalnız ötekilere en az 320 piksel kalıyorsa durur. Başlık ile hücre aynı kuralı kullanır.
- **Sorunlar sütun ve nedene göre gruplanır,** altında en çok dört metin yazar; metin metin gruplama (§7) düzeltmeyle birlikte 6-5b'de gelir.
- **Tek hücre ve birleşik tek hücre** bu parçada okunmaz, numara sütunlarıyla kopyalanması istenir. Etkin hücreye yazma ve tabloda gezerken Ctrl+V 6-5b'dedir.
- **Bugünün tarihi** bu parçada bilgisayarındır; iki basamaklı yılı tamamlar ve "bugünden sonra" der. Projenin günü, hücreye yazmanın getirdiği saat dilimiyle bağlanır.
- `#NV`, `#GETTING_DATA` formül hatasıdır; `N.A.` da "boş mu demek?" diye sorulur.
- **Ölçüm** (gerçek Chrome, 800 satır, 20 sütun): Ctrl+V'den eşleme sayfasına 0,13 sn, "Önizlemeyi göster"den ilk resme 0,06 sn. 1.000 satır, 100 sütunda eşleme sayfası 0,35 sn. Önizleme yalnız görünen satırları çizer.
- **Chrome'un kendi pano yazımı** satır sonlarını Windows'ta `\r\n` yapar, hücre içindekini de. Tarayıcıdan kopyalanan (Google Sheets) çok satırlı hücre bu yüzden okunmayabilir; Excel'in panosunu tarayıcı yazmaz. Gerçek Excel'le ilk bakılacak yer budur.

### 13. 6-5b'nin sunucusu: notlar

**İstek:** `{ "person", "fields": ["iso", "spool", "weld_no"], "rows": [["ISO-1012", "SP-01", "W01"]], "columns": [...] }`. `fields` numaranın parçalarıdır, her satır onların sırasıyla ve tam o kadar metin taşır; eksik ya da fazla hücreli satır bütün isteği düşürür (400), çünkü bir hücre kayık okunurdu. Kopyalanmayan zorunlu olmayan parça (`spool`) `fields` içine yazılmaz. Sayı, tarih ve seçim parçasını ekran değere çevirip saklandığı biçimde yazar. `person` sayfadaki kişidir, oturumdaki başkasıysa 409 `person_changed`.

**Cevap:** `matches` satır başına bir cevap, `rows` kayıtlar (her biri bir kez; liste biçiminde, `can` ve `version` ile), `writableSets`, `stamp`.

| `matches[i]` | Anlamı |
| --- | --- |
| `{ id, near }` | Numaranın bütünü bugün bu kaydındır |
| `{ id, old: true, near }` | Eski numarasıyla, ya da izometrisi veya spool'u eski numarasıyla bulundu |
| `{ missing: true, links, near }` | Böyle kayıt yok ya da kişiye açık değil. `part` varsa boş ya da bulunamayan parçadır; `elsewhere: true`: o parça satırın gerisiyle uyuşmuyor (ISO-2 yanında "ISO-1 / SP01") |
| `{ many: true, links, near }` | `part` varsa o parça birden çok kayda uyar; yoksa kaydın kendisi. `old: true` ile: o eski numarayı birden çok kayıt taşımış |

`links` bulunan bağlardır (`{ id, label, old? }`). `near`: `{ id, key, why }`, `why` `spelling` (yazımı farklı) ya da `empty` (zorunlu olmayan parça yalnız birinde var); en çok beş, önce `spelling`.

- **Yakın kayıt bulunan kaydın yerine hiç geçmez.** `W1` yazılıp programda `W01` varsa cevap `missing`, `near` içinde `W01`'dir. Satırın kendi kaydı bulunduğunda da benzerleri söylenir.
- **Tek yakın kaydın bütünü de `rows` içindedir:** "Programdakine yaz" denince yeniden sorulmaz. Birden çoksa yalnız numaraları gelir, çünkü orada yazma seçeneği yoktur.
- **"Yalnız rakam" kuralı yalnız baştaki harflere bakar:** `01` ile `W01` benzerdir, `W01A` ile değildir; yoksa `01` satırı iki kayda birden benzer ve hiç yazılamazdı. Baştaki sıfır ve tire iki sırayla da atılır: `1-01`, `1-1` ile de `101` ile de benzerdir. Tarih, sayı, seçim ve firma parçasında benzer yazım yoktur.
- **Bağı bulunamayan satırda da benzer aranır,** yazılan metinle: "ISO 1012" yazılmışsa ISO-1012'nin kaynağı `near` içindedir.
- **Eski numaraya, bugünkü numarada kişinin gördüğü kayıt yoksa bakılır.** Başka firmanın görünmeyen kaydı o numarayı bugün taşıyorsa hiç yokmuş gibi davranılır. İçinde kişinin bilmediği bir firma olan eski numara yok sayılır (`toldKeys`).
- **Numarada firma varsa** (WPS) ve bulunamazsa cevap `part` taşımaz: firmanın projede olup olmadığı söylenmiş olurdu.
- Numaranın parçası olmayan, kişinin görmediği ya da hiç olmayan alan aynı cevabı alır: 400 `unknown_field`, adı söylenmeden. Sütunlarda da böyledir.
- Yazma izni sorulmaz: numarayı yazamayan rol de kaydını bulur.
- **Sınırlar:** 1.000 satır, 256 KiB gövde (oturumdan sonra okunur), kişi başına aynı anda bir istek (öteki okumalardan ayrı), fazlası beklemeden 503.
- **Bir kaydın görünüp görünmediği yalnız numarası uyan ya da benzeyen birkaç kayda sorulur.** Numaralar tek deyimde taranır: tam numara ya da iki ucu (ilk ve son parça) aynı olanlar; kesin karar `model/alike.ts` içinde, bellekte. Satır sayısı deyim sayısını değiştirmez.
- **Bilinen sınır:** ilk ve son parçası da zorunlu olmayan bir numarada benzer aranmaz (hazır paketlerde yoktur). Aday sayısı gizli kayıtlara da bağlıdır; süreden sezilme sınırı karar 0019'daki gibidir.
- **Kod:** `libs/engine/src/records/read/match-records.ts` (karar), `match-parts.ts` (hücrelerden numaraya), `match-sql.ts`, `model/alike.ts`. Testler `tests/db/records-match.db.test.ts`; beklenen sonuç `match-world.ts` içinde elle hesaplanır.
- **Süre** (100.000 kaynak, 800 satır, izometri sırasıyla; veri tabanında, HTTP yok, yedi koşunun ortancası; işlemcinin yaklaşık yarısı başka işlerdeydi):

| | Taşeron | Bütün kayıtları gören | İki izin |
| --- | --- | --- | --- |
| Hepsi bulunur, 105 sütun | 749 | 688 | 664 |
| Hepsi bulunur, yalnız numara sütunları | 521 | 447 | 473 |
| Spool boş | 361 | 316 | 309 |
| `W01` yerine `1`, 105 sütun | 840 | 828 | 714 |
| Hiçbiri yok | 361 | 340 | 320 |

## Proje sahibinin cevapları

24 Aralık 2026'da verildi (`docs/acik-kararlar.md`, 118 ile 124).

1. **Excel'de boş duran hücre programdaki değeri silmez.** Dolu Excel hücresi üstüne yazar, eskisi önizlemede görünür.
2. **Weld log'da geçen ama programda olmayan izometri ve spool'lar, liste görülüp tek onay verilince açılır, ama sonraki sürümde (6-5d).** O güne kadar önce izometri ve spool listeleri yapıştırılır. Kaynakçı ve WPS yapıştırmadan hiç açılmaz.
3. **Yeni kaynağı ana firma açar.** Taşeronun kalite sorumlusu yapıştırarak yalnız kendi firmasının var olan kaynaklarını doldurur. İsteyen projede "Roller" ekranından izin verilir.
4. **Tamir satırları (W04R1) girer:** ayrı kaynak gibi eklenir, adede ve inch-dia'ya katılır. Flanş ve dişli gibi kaynak olmayan bağlantılar girmez. (Öneri ikisinin de girmemesiydi.)
5. **Her yapıştırma önce önizlenir,** hemen yazan bir yol yoktur.
6. **Bir seferde 20 sütunla yaklaşık 800, bütün sütunlarla yaklaşık 400 satır yeter.** Program kaç satır sığdığını kendisi söyler; daha büyüğü sonra gelecek dosya yükleme ile yapılır.
7. **NDT Request date ve Test release date'e ileri tarih yazılırsa uyarılmaz.** İkisi planlanan tarihtir; paketteki işaretleri (`happened`) değişmez.

## Parçalar

| Parça | Görünen sonuç | İçerik | Beklediği | Denetim |
| --- | --- | --- | --- | --- |
| **6-5a Oku ve göster** (yazıldı) | Kişi kendi Excel'ini yapıştırır, nasıl okunduğunu görür. **Hiçbir şey yazmaz**, "Yaz" yerine bunu söyler | Pano, eşleme, biçim soruları (tarih, yüzde, sayı, `-`, boş Spool), okunan değerler ve sorunlar; sunucuda yalnız Y2 | 6-3b-1 | Olağan; yanlış okuma bozma testiyle, Y2 sıkı |
| **6-5b Var olan kaynaklar** | Boş hücreler dolar, tek düğmeyle geri alınır | Y1, Y3, tek hücre, satır durumları, karışabilen numara, izin, yazma, kopma, geri alma. Bulunamayan listelenir | 6-5a, 6-3c'nin bağ hücreleri | **Sıkı** |
| **6-5c Yeni kaynaklar** | Weld log bununla dolar; 6-5b'nin hemen ardından | §3'ün beş koşulu, Firma, tamire benzeyen numara, hız ölçümü | 6-5b; 6-3d'yi beklemez | **Sıkı** |
| Sonra: 6-5d | Olmayan izometri ve spool tek onayla açılır | §7 | 6-5c | Sıkı |
| Sonra: 6-5e | Aralık seçimi, Ctrl+C, doldurma, **yerine göre yapıştırma**, toplu atama, bul ve değiştir | Kendi tasarımı ve denetimiyle | 6-5b, 6-4 | Sıkı |

## Kabul ölçütleri

- [ ] (a) Gerçek Excel (Türkçe ve İngilizce), LibreOffice ve Google Sheets'ten kopyalanmış uydurma örnekler okunur: çok satırlı hücre, `6"`, yan yana `"`, birleşik hücre, `####`, formül hataları. Rastgele bloklar ya aynı hücrelerle okunur ya hiç okunmaz.
- [x] (a) Tarih ve yüzde tablolarının her satırı, dört ayraçla. Hiçbir tahmin edilmiş yıl ya da gün önizlemeye değer olarak çıkmaz. Y2 için `view-hidden.test.ts` ve hazır rollerin tablosu.
- [x] (a) Numara sütunu olmayan blok iletiyi alır. Yinelenen başlık seçilmemiş, başlıksız blok ilk değerlerle gelir.
- [ ] (b) Sırası karıştırılmış, süzgeçli ve arada boş satırlı tabloda her değer kendi kaynağına yazılır (rastgele dünyalar). Hiçbir var olan numara değişmez.
- [ ] (b) Hatalı ve kilitli hücre yazılmaz, sayılır; satırın ötekileri yazılır. Aynı kaydı bulan iki satır isteği düşürmez.
- [ ] (b) Taşeron kalite, içinde bulunamayan numaralar olan bloğu yapıştırır: bulunanlar yazılır, istek 403 almaz.
- [ ] (b) Cevap kaybolur, sayfa yenilenir: her değer bir kez yazılır, işlem tektir. Önizlemeden sonra başkasının değiştirdiği satır yazılmaz, bugünkü haliyle listelenir.
- [x] (b) `match` görünmeyen ile olmayana aynı cevabı verir; numarayı yazamayan rolde de çalışır.
- [ ] (b) Tek hücre elle yazılmış gibi yazılır. Dört kaynakçı sütunu tek seferde yapıştırılır (`docs/05`). Geri alma sonradan değişeni bırakır ve üç sayıyı söyler.
- [ ] (c) §3'ün her karışma durumu elle yazılmış tabloyla: spool boş, benzer yazım, eski numara, ikisi birden kopyalananda. Hiçbiri sorulmadan kaynak açmaz; araya giren kişi aynı kaynağı açarsa da ikincisi doğmaz.
- [ ] (c) Aynı blok ikinci kez yapıştırılınca hepsi "Aynı" çıkar, geçmişe satır düşmez.
- [ ] (c) Boş projede, izometrileri ve spool'ları girilmiş 800 kaynak 20 sütunla tek yapıştırmada açılır ve tek düğmeyle geri alınır; sınırı aşan blok söylenir, yazılmaz.

**Bozma testleri.** Her biri en az bir testi düşürmelidir: numarasız bloğu etkin hücreden yazmak; boş Spool'u sormadan açmak ya da üstten almak; `near` cevabını yok saymak; yinelemeyi yalnız metinle ve sorulardan önce aramak; "Yaz"da yeniden aramamak; izinsiz "aç" satırını göndermek; kanıtı yalnız eğik çizgide aramak; yılı en yakın yıla tamamlamak; `1` yüzdesini sormamak; boş hücreyi silme saymak; `6"` hücresini tırnak sanmak; dikdörtgen denetimini atlamak; `#N/A` değerini metin sütununa yazmak; yinelenen başlıkta ilkini seçmek; tekrar denemede yeni `requestId` üretmek; sürümü o anki listeden almak; sınırı aşan satırları sessizce atmak; kapalı sütunun adını söylemek.

**Süreler** (karar 0009; 100.000 kayıtlı proje, gerçek tarayıcı):

| Hareket | Sınır | Bilinen |
| --- | --- | --- |
| Ctrl+V'den eşleme sayfasına; cevaplardan önizlemeye (800 satır, 20 sütun) | 1 sn; 3 sn | `resolve` 1.000 metin 23 ile 160 ms; `match` 800 satır 0,3 ile 0,9 sn (veri tabanında, §13) |
| "Yaz"dan sonuca, 1.000 hücre | 3 sn | Motorda 1.000 kayda üçer alan 0,2 sn |
| "Yaz"dan sonuca, 800 yeni kaynak | 3 sn | **Aşabilir:** motorda 1.000 kaynak, 19 değer, boş proje, yüklü makine 3,1 ile 6,4 sn (ortanca 3,6). 6-5c yeniden ölçer |
| Geri alma, 800 yeni kaynak | 3 sn | Aynı koşulda 1.000 kaynak 1,3 ile 2,9 sn |

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Yerine göre yapıştırmayı ilk sürüme koymak | Üç yoldan sessizce yanlış kaynağa yazar (§2) |
| Spool'u boş satırı sormadan açmak ya da sormadan üstten doldurmak | Aynı kaynak iki kez sayılır ya da yanlış spool'a girer |
| Hatalı hücre varken hiçbir şey yazmamak | Bir `#N/A` bütün bloğu durdururdu |
| Büyük bloğu bölerek göndermek | Yarım yapıştırma ve çok parçalı geri alma doğar |
| Benzer başlığı kendiliğinden eşlemek | Tahmin bir sütunun bütününü yanlış yere yazar |

## Bilinen sınırlar

- Excel'in yuvarlayarak gösterdiği sayı yuvarlanmış gelir; bütün sütunu DN ya da mm olan ama başlığı bunu söylemeyen çap da geçerli görünür. Çapa üst sınır pakette ayrı iştir (`docs/bekleme-listesi.md`).
- Karışabilecek kaynak kişiye **görünmüyorsa** sorulamaz, çünkü varlığını söylemek sızıntı olurdu. Hazır rollerde kaynak açabilenler bütün firmaları görür. "Yaz"daki ikinci arama ile yazma arasında başka birinin farklı spool ile açtığı benzer kaynak da yakalanmaz.
- Üstten alınan spool yanlış olabilir (süzülmüş listeden kopyalama); önizlemede işaretli durur, kişi bakar.
- Tamir satırları ayrı kaynak gibi girer, 6c'ye kadar aslına bağlanamaz. Sonekler tanımda olmadığı için tamir olmayan `W04A` da sorulur.
- Eşleme ve cevaplar sekme kapanınca unutulur. İki satırlı başlığın üst satırı ("Root", "Material") yalnız yanlış gruba eşlemeyi önler, sütunu bulmakta kullanılmaz; altında yinelenen ad seçilmemiş gelir.
- **Yalnız `\n` ile biten panoda** kapanmamış tırnaklı iki hücre (`"x` ve altında `6"`), aynı blokta gerçekten çok satırlı bir hücre de varsa, tek hücre gibi okunabilir ve blok kayabilir. Tırnağı bol 15.000 uydurma blokta 141 kez oldu; satırları `\r\n` ile biten aynı bloklarda hiç olmadı. Aynı panoda, tek sütunlu ve çok satırlı hücresi olan doğru blok da okunmaz.
- **Gerçek programlarda denenmedi:** Excel'in, LibreOffice'in ve Google Sheets'in satır sonları (hücre içinde de `\r\n` koyan program varsa çok satırlı hücresi reddedilir), tarayıcının satır sonlarını değiştirip değiştirmediği, 300 bütün satır kopyalanınca boş sütunların panoya gelip gelmediği. 6-5a'nın ekranıyla proje sahibi dener.
- Kaynakçının firma numarasıyla (`014`) aranması karar 0025'in sonraki sürümünü bekler.

## Öteki belgeler

Bu kararla güncellendi: karar 0019 (bölme cümlesi), 0021 (Parçalar: 6-5 artık 6-4'ü beklemez), 0024 (§8), `docs/05` İş 6, `docs/acik-kararlar.md` (118 ile 124), `CLAUDE.md`. 6-5b'nin sunucusuyla: karar 0019'un rota tablosu (`match`, `resolve` cevabı) ve özeti. Ekranıyla güncellenecek: 0024'ün "6-3d ve 6-5 için yer" bölümü.

## Denetimden sonra değişenler

| Bulgu | Ne değişti |
| --- | --- |
| E1 yanlış kaynağa yazma | Yalnız numaraya göre; yerine göre yapıştırma 6-5e'ye çıktı (§2) |
| E2 ikinci kaynak | "Yeni" için beş koşul, karışabilen numara tanımı, boş Spool sorusu, "Yaz"da yeniden arama (§3) |
| E3 tarih, E4 yüzde | Kanıt ayraca bakmaz, yılsız tarih okunmaz, iki basamaklı yıl sorulur; yüzde sütunun bütününe göre, `1` belirsiz (§6) |
| O1 büyüklük | Gerçek sayım (416 ile 909 satır), sınır durur, 4. soru yeniden yazıldı (§9) |
| O2, O3 istek düşmesi | Yineleme kayda göre ve sorulardan sonra; izinsiz satır gönderilmez, taşeronun gördüğü yazıldı (§2, §4) |
| O4, O5, O6 | `match` metin alır ve okuma izniyle çözer; bugünkü numara gösterilir; çakışan satır yeniden okunur (§7, §9, §11) |
| O8 pano | Dikdörtgen denetimi. Tırnak kuralı önerilenden sıkı: önerilen cümle yan yana iki `"` hücresini yine birleştirirdi (§5) |
| O7, O9 ile O14, K1 ile K8 | §3, §5 ile §11 içinde; DN'nin bir bölümü "Bilinen sınırlar"da |
| Parçalar | İlk parça artık ekranda görünür ve yazmaz; ilk sürüm 6-5a ile 6-5c. Başlıksız parçada önceki eşlemenin dolu gelmesi, öneriye karşın, kaldı: uzun dosyanın yalnız ilk parçasında başlık vardır |
| Kod denetimi (6-5a, ekransız yarı) | Cevap sorusuyla saklanır (§5), farklı okunan sütunlar ayrı sorulur (§6), tırnak içinde `\r\n` reddedilir, üst başlık ve veri satırı kuralları, kopyalanan genişlik, sekmesiz büyüklük (§5) |
