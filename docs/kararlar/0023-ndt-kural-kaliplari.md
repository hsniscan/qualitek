# 0023: NDT kural sayfası

Durum: **proje sahibi taslağı onayladı** ("şu an için uygun", 23 Aralık 2026); kodlanıyor. Onun sözüyle sadeleşti: "NDT kuralları kısmını oluştur ama şu anda hazır kurallar olmasın, oluşturulabilir olsun; ileride hazır kuralları ekleriz, şimdi değil."

Belge iki bölümdür: **bugün yapılan** (boş gelen sayfa, elle kural) ve **sonraya kalan** (standartlardan hazır kurallar; araştırması ve tasarımı sondadır). Gruba ait oran, yöntemler ve sayım karar 0022 §7'dedir.

## Bugün paketlerde ne var

Bu bölüm 1.3.0'ı anlatır; 1.4.0 §4'tedir. Boru paketi 1.3.0'da sayfa ve tablo vardır (`ndt_rules_grid`, `ndt_rule`) ve boş gelir. O haliyle istenen kural yazılamaz:

- Boru sınıfı ve akışkan **zorunlu** ve tek seçimlidir: "bütün sınıflarda" denemez.
- Kaynak tipi tek seçimlidir: "BW ve GW" iki satır olur ve iki ayrı grup sayılır.
- Çap ve et kalınlığı yoktur. VT, UT ve MT yöntem listesinde yoktur.
- `ndt_requirement` kuralı sınıfı, akışkanı ve tipi eşit olan satırı arar, oranı kaynağa yazar. Kuralları çalıştıran kod bu karar yazılırken yoktu; NK-4a ile geldi (karar 0030).

## Karar: bugün yapılan

### 1. Bir kural, bir satır; oranlar yan yana

Satırın solunda **hangi kaynaklar**, sağında **her yöntemin oranı** durur. Her yöntemin oranı böylece her kuralda bulunur.

| Alan (ekranda)                                                               | Zorunlu       | 1.3.0'da            | Not                                                                                                          |
| ---------------------------------------------------------------------------- | ------------- | ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Kural no                                                                     | Kendiliğinden | Yok                 | `NDT-001`. Weld log'daki kural sütununda bu yazar. `K-001` seçilmedi: kaynakçı numarasıyla (`K-014`) karışır |
| Weld type                                                                    |               | Tek seçim           | Çok seçim                                                                                                    |
| Diameter: en az, en çok                                                      |               | Yok                 | İnç, iki uç da dahil. LET'te **branşın** çapı                                                                |
| Wall thickness: en az, en çok                                                |               | Yok                 | mm                                                                                                           |
| Piping class                                                                 |               | Zorunlu, tek        | Çok seçim, isteğe bağlı                                                                                      |
| Fluid                                                                        |               | Zorunlu, tek        | Çok seçim, isteğe bağlı                                                                                      |
| NDT oranı: VT, MT/PT, RT, UT, PAUT; altında PMI, ferrit, ısıl işlem, sertlik | En az biri    | Tek yöntem ve yüzde | 0 ile 100                                                                                                    |
| Not                                                                          |               | Var                 |                                                                                                              |

- **Boş ölçüt "hepsi" demektir.** Dolu ölçütün kaynaktaki karşılığı boşsa kural uymaz: çapı yazılmamış kaynağa çap kuralı uygulanmaz.
- **Boş oran** "bu kural o yöntem için bir şey söylemez", **0** "NDT istenmiyor" demektir.
- **Alınmayanlar:** "zorunlu mu" (oranı 100 olan yöntem zaten hepsinde zorunludur; tek kaynağın zorunluluğu kaynaktadır), basınç sınıfı, hizmet sınıfı ve malzeme (hazır kurallarla gelirler), atölye/saha.
- **Onay adımı yoktur** (varsayılan): yazma hakkı olan kişi kuralı yazdığı an kural geçerlidir. Hak bugünkü gibi proje yöneticisi ve kalite mühendisindedir, "Roller" ekranından değişir. "Onaya kadar uygulanmasın" cevabı **hazır** kurallar içindir, onlarla gelir.

### 2. İki kural uyunca, hiçbiri uymayınca

- **Her yöntemde yüksek oran geçer.** Bir kural yalnız VT %100, öteki yalnız RT %10 diyorsa kaynak ikisini de alır. İkisi de RT yazıyorsa yükseği alınır ve kaynağın grubu o kuraldır; oranlar eşitse küçük numara.
- Pencere, ortak kaynağı olabilecek kuralları yazarken söyler, engellemez. Söz `lookup.match` ölçütlerinden çıkar, ayrı bir tanım özelliği yoktur: iki satır her ölçütte aynı kayda uyabiliyorsa ortaktır (motorda `canFitOne`). Cümle geneldir, kaynak demez: "NDT-001 ve NDT-002 ile ortak kayıtlar olabilir. Böyle bir kayıtta her değerin yükseği geçer." En çok beş numara yazılır, kalanı sayılır. Kişi yalnız gördüğü satırları duyar; ölçütlerden biri ona kapalıysa ya da tabloda 1.000'den çok satır varsa söz söylenmez. En azı en çoğundan büyük olan ya da hiç oranı olmayan kural pencereden kaydedilmez; tablodan ya da Excel'den böyle girilmişse satırda uyarı durur.
- **Kural uymayan** yöntemde NDT oranı **boş** kalır, 0 yazılmaz. Weld log'da "Kuralı olmayan kaynaklar" hazır süzgeci onları toplar. VT ayrıdır: kural yoksa %100 kalır ve kural numarası (`vt_rule`) boştur (0022 §7).
- RT, UT ve PAUT'un birbirinin yerine geçmesi kuralı değil **sayımı** etkiler; 0022'deki gibi kalır.

**Eşitlikte ve kuralın numarasında** (tanım dilinde kural tablosunun denetimi, 23 Aralık 2026): değer aynıysa sonuç aynıdır, kazanan satır anahtar sırasında ilk gelendir ("küçük numara"). Oranı veren kuralın numarasını `set` işleminin `row` eki yazar: `"row": { "{method}.group_rule": "rule_no" }`. Her yöntem kendi kazananını taşır. Motor alan adını bilemeyeceği için (kural 1) numaranın nereye yazılacağı tanımda durur. Vazgeçilen: numarayı ve gruplamayı 1.4.0'dan sonraya bırakmak; kurulu proje yükselmediği için geç kalınırdı. Kesin kural `docs/03`, "Hangi satır sayılır". Kuralı çalıştıran kod NK-4'tedir (karar 0030, henüz yazılmadı).

### 3. Sayfa

Taslak resimler: boş sayfa, ekleme penceresi, dolu sayfa, telefon (`ndt-kural-taslak/`, depo dışında).

- **Boş sayfa** ne işe yaradığını iki cümleyle söyler ve "Kural ekle" düğmesini taşır.
- **Ekleme penceresi:** üstte ölçütler, altında oranlar, en altta kuralın **düz cümlesi**: "BW ve GW kaynaklarında, 2 inç ve üstünde: RT %10". Cümle yazdıkça değişir; yanlış seçim burada fark edilir.
- "Kaydet ve yenisini ekle" pencereyi boşaltıp açık bırakır. Aynı pencere satırı değiştirmek için de açılır.
- Telefonda aynı alanlar tam ekrandır; cümle ve "Kaydet" altta durur.
- **Pencerenin iki denetimi** §4'teki `lookup`'tan çıkar, ekranda yazılı değildir: `match` içindeki `from` ile `to` bir aralığın iki ucudur (ters olamaz); `do` içinde okunan `lookup.` değerlerinden en az biri dolu olmalıdır. İkisini form cevabında sunucu söyler.
- Üstteki uyarı ("Bu kurallar henüz kaynaklara uygulanmıyor") NK-4a ile değişti, NK-4c ile uygulayabilen kişide kalktı (karar 0030 §7).
- **Dil** (proje sahibi, 23 Aralık 2026): sütun, sayfa ve liste adları İngilizcedir (Weld type, Piping class, BW). Cümle, uyarı ve açıklama düz Türkçedir ve içinde Türkçe ek almış İngilizce kelime bulunmaz: "kaynaklarda" yazılır, "weld'lerde" yazılmaz. Pencerenin ilk başlığı "Hangi kaynaklar"dır.

**Sayfaya bağlanması (NK-2b).** Form, tablonun cevabıyla gelir (`GET .../views/:viewId`, `form`); aynı damgayı taşır, ikinci istek yoktur. `null` ise düğme çıkmaz. Kurallar geneldir:

- **Hangi form:** türün, hiçbir iş akışı adımının doldurmadığı `form` görünümü; birden çoksa kimliği alfabede önce gelen. Adımın formu adım gönderilerek yazılır, "ekle" düğmesi olmaz. Bu yüzden 1.4.0'dan önceki hazır paketlerde hiçbir tabloda düğme yoktur.
- **Kime:** türü açabilene; tablo `edit: "none"` değilse ve proje arşivde değilse. Görünen zorunlu bir alan formda yoksa form da yoktur: doldurulsa da kaydolmazdı.
- **Hangi alan:** kişinin hem gördüğü hem yeni kayıtta yazabildiği. Göremediği de yalnız okuyabildiği de hiç gelmez; cümle ve ortak kural sözü böyle bir alana dayanıyorsa bütünüyle düşer.
- **Aralığın adı** ("Diameter") kaynağın alanından gelir. Kişi kaynakta o alanı görmüyorsa alt ucun kendi adı yazılır; ters uç denetimi kalır.
- Tablo, pencere kapanınca yenilenir. "Kaydet ve yenisini ekle" sırasında arkadaki tablo beklediği için yazılan hiçbir şey kaybolmaz.
- Boş ölçüt tabloda da "Hepsi" görünür; çok seçimli hücre kısa adları yazar ("BW, GW").

**Motor "NDT" bilmez** (kural 1). Pencere, kayıt türünün `form` görünümüdür. Cümle ve "Hepsi" yazısı tanımdan gelir: alanda `empty_label`; görünümde `reads_as` (her ölçüt için iki dilde kalıp: "{weld_types} kaynaklarında", "{size_min} inç ve üstünde"), seçenekte kısa ad (`short`). Türkçe ek programa bırakılmaz. Cümleyi motordaki tek saf işlev kurar; ekran da sunucu da onu çağırır. Okuyan, cümlenin söyleyebileceği alanlardan birini göremiyorsa cümle hiç kurulmaz: eksik cümle yanlış okunurdu ("Bütün kaynaklarda") ve gizli alanı ele verirdi.

### 4. Tanım değişiklikleri (`piping` 1.4.0)

**1.4.0 yalnız bu bölümdür** (24 Aralık 2026). Karar 0022'nin muayene ayrıntısı, "Zorunlu" işareti, flanş, tork, tamir ve sayım işleri 1.7.0'dadır.

```json
"lookup": { "table": "ndt_rule", "prefer": "highest", "match": [
  { "field": "weld_type",    "in": "weld_types" },
  { "field": "size_inch",    "from": "size_min", "to": "size_max" },
  { "field": "thickness_mm", "from": "thickness_min", "to": "thickness_max" },
  { "field": "piping_class", "in": "piping_classes" },
  { "field": "fluid_code",   "in": "fluid_codes" } ] },
"do": [ { "set": "{method}.group_rate", "to": "lookup.{method}.percent",
          "row": { "{method}.group_rule": "rule_no" } },
        { "set": "vt_rate", "to": "lookup.vt_rate", "row": { "vt_rule": "rule_no" } } ]
```

- Şemada: `match` biçimleri; `prefer` (her yazılan değer için ayrı sorulur, boş değer aday değildir); `lookup.{method}` yolu; `empty_label`, `reads_as`, seçeneğin kısa adı. İki doğrulayıcı ve `docs/03` ile birlikte.
- `ndt_rule`: yukarıdaki alanlar; oranlar `ndt_methods` üstünde alan grubu (`rates`), VT ayrı alan; anahtar `rule_no`. `ndt_rule_import` yeni sütunlara göre yazılır. Kuralın `on` listesi her ölçütün değişmesini sayar.
- **Denendi:** alanlar geçici bir tanımda yazıldı. Kayıt modeli türü yazılabilir buldu, sayfanın tanımı bütün sütunları verdi. Doğrulayıcının itirazı yalnız `ndt_requirement` kuralının `lookup` yazımınaydı. Şema eki, `empty_label` ve `reads_as` ile birlikte NK-1'de yazıldı ve uydurma bir kural tablosuyla sınandı; paketin alanları 1.4.0 ile gelir.
- **1.4.0'da yazılan** (24 Aralık 2026):
  - `ndt_methods`: `pt` yerine `mt_pt`, yeni `ut`; sıra pencereninkidir (MT/PT, RT, UT, PAUT, PMI, ferrit, ısıl işlem, sertlik) ve her yöntemin kısa adı vardır. Kaynak tiplerinin de kısa adı vardır; "Other" tipininki Türkçede "Diğer"dir, çünkü cümlenin içinde geçer.
  - Kaynakta `requirement_percent` yerine `group_rate`, yanında `group_rule`, ayrıca `vt_rate` (varsayılan 100) ve onun kuralı `vt_rule`. İki oranı kalite ve kaynak mühendisi yazar; kuralın numarasını hiç kimse elle yazmaz (`editable_by: []`).
  - **Oranı kural değil başka bir iş yazınca numara boşalır.** Ceza (`penalty_mark_weld`) ve ilk üretim (`welder_first_production_rt`) kuralları RT oranını 100 yapar ve `rt.group_rule` alanını boşaltır. Kalsaydı kaynakta "NDT-003, %100" görünür, NK-4 de oranı kuralın sayıp geri çekerdi.
  - **MT mi, PT mi:** NDT talebinde ve raporunda isteğe bağlı `technique` (MT ya da PT), yalnız yöntem MT/PT iken. Talep formunda da yazar. Kaynakta son rapordan gelir (`mt_pt.technique`).
  - **Çap üç basamaklıdır** (`decimals: 3`): 1/8 ve 3/8 inç yazılabilsin diye. Kuralın iki ucu, kaynak, izometri ve çizimden okunan taslak aynıdır.
  - **LET'te çap:** ayrı alan yoktur. Kaynağın `size_inch` alanı LET'te branşın çapıdır; bunu alanın ve kuraldaki iki ucun yardım metni söyler.
  - **"Kuralı olmayan kaynaklar":** hiçbir yöntemde kural numarası olmayan kaynaklar. VT ayrı olduğu için sayılmaz.
  - `ndt_rule_form`: ölçütler ve ilk beş yöntem açık; "Öteki yöntemler" ve "Not ekle" katlı gelir (`folded`; kuralları `docs/03`, "Katlı gelen bölüm").
  - **Ters aralık ve "en az bir oran"** ayrıca yazılmaz: `lookup` içindeki `from` ile `to` ve `do` içinde okunan `lookup.` değerleri zaten söyler. İkinci kez denetim kuralı olarak yazılsaydı iki yer birbirinden ayrılabilirdi.
- **Ölçütler 1.7.0'dan 1.4.0'a alınır.** Sonraya bırakılsaydı 1.4.0 ile kurulan projede çap yazılamaz ve sonradan da eklenemezdi: kurulu proje yükselmez.

**Karar 0022'de değişenler:** aralığın alt ucu da **dahildir** ("2 inç ve üstü"; sınırda iki kural uyarsa yüksek oran geçer); kural numarası `NDT-001`; VT için ikinci tanım kuralı gerekmez; ölçütler ve eşleşme 1.4.0'dadır; hazır kurallar hiçbir sürümde değildir.

## En erken ne zaman açılır

| Parça                                                    | İçerik                                                                                                       | Beklediği                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| **NK-1 Tanım**                                           | §4: şema, iki doğrulayıcı; `piping` 1.4.0 (yalnız kurallar)                                                  | Yok; 4-1c 1.7.0'a kaldı                                                                       |
| **NK-2 Sayfa ve ekleme**                                 | Boş ve dolu sayfa, ekleme penceresi, cümle, telefon                                                          | NK-1, 6-1c-1 (o da 5-3b ve 5-4a'yı bekler); 6-3a'dan yalnız "bu alanı kim yazar" bilgisi (S1) |
| **NK-3 Değiştirme, silme, geri alma** (tasarımı aşağıda) | Satır menüsü; aynı pencere dolu açılır; dört parça: 3a-1 silmenin altı, 3a-2 sil, 3b silinenler, 3c değiştir | NK-2, 5-4b; geri alma 5-5                                                                     |
| **NK-4 Oranı kaynağa yaz** (karar 0030; yazıldı)         | Aşağıda; üç parça: 4a yazınca dolar, 4b say ve uygula, 4c şerit                                              | NK-1, 6-1c-1, 5-4b, 5-5; NK-3'ü beklemez                                                      |

- **En erken: 6-1c-1 biter bitmez.** 6-3'ün hücreye yazması, kuyruğu, kaynakçı araması ve çakışma ekranı **beklenmez**: kuralın bütün alanları seçim, sayı ve nottur, bağ yoktur. Kayıt 5-4a'nın açma rotasıyla yazılır.
- **Bugün öne alınabilecek en küçük parça:** NK-1 ile NK-2'nin penceresi (sahte sunucuyla). İkisi de İş 5'i beklemez.
- NK-3'e kadar yanlış yazılan kural düzeltilemez. Proje sahibinin denemesine NK-2 ile gösterilir, sayfa NK-3 ile biter.

## NK-3: kuralı silmek, pencereden değiştirmek, geri almak

Durum: **tasarım** (25 Aralık 2026), bütün parçaları yazıldı (26 Aralık 2026; "3a-1'in", "3a-2'nin", "3b'nin" ve "3c'nin notları"); 3c tarafsız denetimi bekliyor. Tarafsız denetimden geçti, bulguları işlendi. Proje sahibi 26 Aralık 2026'da üç soruda da öneriyi seçti (130): "Silinenler" penceresi olur, Weld date'li kaynak sorularak silinir, satırlar tek tek silinir. 3a-2, 3b ile birlikte yayımlanır. Taslak resimler: `ekran-nk3/` (depo dışında).

**Bugün var olan:** silme (rota 9), geri getirme (rota 10), işlemi geri alma (rota 13), çöp kutusunun listesi (rota 1, `deleted: true`), satırın `can.delete` hakkı, "Uygula" şeridi (karar 0030), geçmiş paneli, "Geri al". **Olmayan:** ekrandan silmenin yolu, satır menüsü, dolu açılan pencere. Tabloda sağ tık bugün hücreyi seçer ve tarayıcının menüsünü açar.

Bölüm geneldir: silme ve menü bütün kayıt tablolarına gelir, motorda ve web'de tür adı geçmez.

### 1. Satır menüsü

| Yol    | Nasıl                                                                                   |
| ------ | --------------------------------------------------------------------------------------- |
| Fare   | Hücreye sağ tık: hücre bugünkü gibi seçilir, tarayıcının menüsü yerine satırınki açılır |
| Klavye | Etkin hücrede Shift+F10 ya da menü tuşu                                                 |
| Düğme  | Durum satırında "Geçmiş"in yanında "Satır işlemleri"; telefonda tek yol budur           |

- **Maddeler:** "Değiştir", "Geçmiş", ayrı duran "Sil". Yetkisi olmayanda madde hiç çizilmez, gri durmaz. "Değiştir" kişinin ekleme penceresi (`view.form`) varsa ve bu satırda pencerenin en az bir alanını yazabiliyorsa (`can.writable`) çıkar; "Sil" `can.delete` ve görünümün `bin` işareti (§7) varsa. Arşivdeki projede ikisi de yoktur: `can.delete` projenin durumuna bakmaz. Weld log'un ekleme penceresi yoktur: orada "Geçmiş" ve "Sil" görünür.
- Menünün başında satırın numarası yazar: yanlış satırda açılan menü orada fark edilir.
- **Açılmadığı yer:** kaydolmamış satır ("Satırdan vazgeç" onundur), silinmiş ya da gelmemiş (gri) satır, başlık, açık kutunun içi. Son ikisinde tarayıcının menüsü kalır.
- **Yazış bölünmez** (karar 0024 §1). Menü odağı alır; açıkken basılan harf hiçbir hücreye gitmez. Esc ve dışarı basış odağı aynı hücreye `lead` ile döndürür. Başka satıra basmak o hücreyi seçer.
- Shift+F10 ile telefonda uzun basma da tarayıcının `contextmenu` olayını doğurabilir: olay yalnız fareden ve klavyeden kabul edilir, menü bir kez açılır.
- **Yalnız açıldığı kayda çalışır:** satır yeriyle değil kayıt kimliğiyle tutulur. Liste arkada yenilenirse menü durur, kayıt gitmişse kapanır.

**Düğme kuralı** (bu bölümdeki bütün pencereler). Onaylayan bir düğmenin anlamı ya da metni değişince, ya da düğme yeni gelince, 0,8 saniye basış almaz ve ona her basış süreyi uzatır (şeritteki `HOLD_MS`). **"Vazgeç" hiç tutulmaz:** bir şey değiştirmez ve telefonda görünen tek çıkıştır. Uyarı ve ret pencerelerinde sonradan gelen "Kapat" da 0,8 saniye bekler (metin okunmadan geçilmesin), ama ona basmak süreyi uzatmaz. Çift basışın ikincisi eski düğmeyi kastediyordur: tutulmasa "bu arada değişti" uyarısı okunmadan geçilir, kayıt silinir ya da başkasının yazdığı ezilirdi. Uyarı gelince odak uyarıya geçer; basılı tutulan Enter bir basıştır.

### 2. Silme

**Bir seferde bir satır.** Toplu silme küçük değildir: tabloda çok satır seçme yoktur ve karar 0029 §6, ilk toplu yazan ekranı "Son işlemler" listesine bağlar. 6-5 ile gelir; sunucusu (rota 7) hazırdır.

**Soru** (resim 1). Odak "Vazgeç"tedir (`ConfirmDialog`).

> **NDT-003 silinsin mi?**
> **BW kaynaklarında, 6 inç ve üstünde: VT %100, RT %20**
> **120 kaydın** değeri bu satırdan geliyor (Weld). Silince o değerler kendiliğinden değişmez; tablonun üstündeki "Uygula" onları kalan kurallara göre yeniler.
> Yanlışlıkla silerseniz "Geri al" ile geri gelir.

- **Cümle** formun `reads_as` cümlesidir ve bütün yolları okunmuş kayıttan kurulur: okunmamış bir ölçüt kuralı olduğundan geniş gösterirdi. Kurulamıyorsa satır yoktur.
- **Sayı yalnız kuralları uygulayabilene** söylenir (karar 0030 §5). Ötekine ve sayı bilinmiyorken: "Bu satırdan değer almış kayıtlar olabilir. Silince o değerler kendiliğinden değişmez."
- **Sayı ne zaman bilinir:** yalnız son kural yazmasından, uygulamadan ve geri almadan **sonra** bitmiş bir taramadan. Şerit, uygulama bitince yeniden saymaz (`counted: NONE`); eldeki eski sayı kullanılsaydı yeni uygulanmış kural için "0" denirdi. Sayılırken ve 10.000 aşılınca da bilinmiyordur. Taramada adı geçmeyen kuralda da: tarama 0'ı söylemez, kural taramadan sonra eklenmiş ya da başkası o arada "Uygula" demiş olabilir. O zaman da genel cümle yazar.
- Soru sayıyı beklemez ve açıldığı andaki sözüyle kalır: sonradan uzasaydı düğme parmağın altından kayardı.
- **Kural tablosu olmayan türde** sayı paragrafının yerinde "Kayıt bütün bilgileriyle silinir. Yalnız bir hücresi yanlışsa silmeyin: hücreye gidip üstüne yazın." yazar.

**Duran oranlar.** Karar 0030 geçerlidir, yeniden açılmaz: silmek hiçbir kaynağı değiştirmez. Kaynakta eski oran ve artık olmayan kuralın numarası (NDT-003) durur, şerit farkı sayar ve "Uygula" deyince:

| Kaynakta              | "Uygula" sonrası                        |
| --------------------- | --------------------------------------- |
| Başka kural da uyuyor | O kuralın oranı ve numarası             |
| Hiçbir kural uymuyor  | Oran ve numara boşalır; VT %100'e döner |
| Oranı kişi yazmış     | Değişmez                                |

Kural silinmişken ölçütü değişen kaynak da aynı hesaptan geçer. Silinen kuralın numarası yeniden verilmez (karar 0019 §2), yani kaynaktaki NDT-003 başka bir kuralı göstermez.

**İstek kuyruktan geçmez, soru penceresinden gider** (rota 9). "Bağlı kayıt var" ve "bu arada değişti" cevapları soruyu soran pencerede okunmalıdır; pencere açıkken tabloya yazılamadığı için sıraya girecek bir şey de yoktur.

- **Önce satırın kendi yazıları biter.** Kuyrukta bu satırın bekleyen yazması ya da geri alması varken "Kaydı sil" kapalıdır ("Son yazdığınız kaydediliyor") ve **basış hatırlanmaz**: yoksa bağlantı saatler sonra gelince silerdi. Bitince cümle ve sürüm kuyruğun bildiği satırdan yenilenir. Kaydedilmemiş ya da soru bekleyen değer varsa silinmez: "Bu satırda kaydedilmemiş değer var. Önce tablonun altındaki “kaydedilmedi” yazısına basıp onu sonuçlandırın."
- **Başkası değiştirmişse** (409 `version_conflict`) silinmez: "NDT-003 siz bakarken değişti." ve satırın yeni cümlesi yazar; silmek için yeniden basılır (düğme kuralı). Cümlesi olmayan türde değişen sütunlar yazılır: "Weld date: boş → 12.12.2026" (en çok beş, kalanı sayılır). Görünen hiçbir sütun değişmemişse "Bu tabloda görünmeyen bir bilgi değişti." İstek bunun için cümlenin ve tablonun `columns` listesini taşır.
- **Zaten silinmişse** (409 `record_deleted`, 404) pencere kapanır: "NDT-003 zaten silinmiş ya da size artık açık değil." Satır soluklaşır.
- **Cevap gelmezse** aynı `requestId` ile yeniden sorulur. Yine gelmezse o tek kayıt okunur ("3a-2'nin notları", "Cevabı gelmeyen silme"). O da okunamazsa "Silinip silinmediği bilinmiyor" yazar. Öyle kapatılırsa kuyruğa belirsiz bir adım bildirilir (karar 0029 §3): Ctrl+Z daha eskisine geçmez.
- **Öteki retler** (kuyruk bunları kendisi karşılardı; değiştirme ve geri getirme istekleri için de geçerlidir): `person_changed` ve kapanmış oturum tablonun bugünkü oturum yoluna gider (`onOtherPerson`, `onSignInAgain`); kimin girdiği öğrenilemezse pencere durur ve hiçbir şeyin silinmediğini söyler. 503 aynı `requestId` ile birkaç kez kendiliğinden yinelenir. 403, `project_archived` ve kalanlarda pencere "Silinmedi." der ve nedenini yazar.

**Sonra** (resim 3). Satır soluk durur, "Silindi" yazar, liste yenilenince kalkar. Durum satırı "NDT-003 silindi." der, yanında "Geri al" durur. Şerit kendiliğinden yeniden sayar. Etkin hücre silinen satırda kalır, komşuya geçmez; yazı tuşu bir şey yazmaz ve "Bu kayıt silindi." denir.

### 3. Silmeyi geri almak

- Silme, Ctrl+Z'nin bir **adımıdır** (`steps.ts`, yeni tür `deletion`): açılışın tersidir. Geri almak kaydı geri getirir (sorulmaz), **yinelemek yeniden siler ve yeniden sorar**. "Hiçbir yol sormadan kayıt silmez" kuralı (karar 0029) böyle korunur.
- Kural aynı numarayla döner. Bu arada "Uygula" denmediyse oranlar hiç değişmemiştir, şerit kaybolur. Dendiyse kaynaklar yeni oranlarında kalır ve şerit onları yeniden sayar: "Uygula" eski oranları kuraldan geri yazar. Kural geri gelince şeritteki "Geri al" kalkar (o bir kural yazmasıdır, karar 0030 "4c'nin notları"); uygulamayı önce geri alan kişide de sonuç aynıdır.
- Bağlı kaydı olan tür için geri gelirken eksik kalan bağ bugünkü cümleyle söylenir (karar 0029 §4).
- **Sayfa yenilenince "Geri al" gider.** Karar 0029 §6 çöp kutusunu ertelerken ekrandan silmenin tek yolu kişinin kendi açtığı satırdı; artık değil. Önerilen: küçük bir **"Silinenler"** penceresi (NK-3b, soru 1).

**Silinenler** (`FullPanel`; araç çubuğunda "Sütunlar"ın yanında, yalnız türde silme yetkisi olana): en son silinen üstte; numara, varsa cümle, kim ve ne zaman sildi, "Geri getir" (rota 10). Sıra ve kişi, silmenin de yazdığı `updated_at` ile `updated_by` alanlarındandır. İstek tablonun kimliğini (`view`) taşımaz: bağdan geçen tablo süzgeci, bağları bitmiş kaydı gizlerdi. `key_taken` ve `target_deleted` bugünkü cümleleriyle satırında söylenir. Süzgeç ve toplu geri getirme yoktur. Kalıcı silme yoktur.

**Geri getirmek de bir adımdır.** Kuyruğa bildirilir; yoksa Ctrl+Z onu atlayıp daha eski bir hücreyi değiştirirdi (karar 0029'un değişmez kuralı). Geri almak kaydı yeniden sildiği için **sorar**. Şerit ve liste, silmedeki gibi haber alır.

### 4. Pencereden değiştirme

Ekleme penceresi (`RecordFormDialog`) dolu açılır (resim 2). Ayrı bir form yazılmaz.

- **Değerler** tekil okumadan gelir (rota 3), tablodaki satırdan değil: gizlenmiş sütun ve not da görünür. Gelene kadar pencere açık, kutular kilitlidir. Dolu alanı olan katlı bölüm açık gelir, yoksa içinde değer olduğu bilinmezdi.
- Başlık numarayı söyler. "Kaydet ve yenisini ekle" yoktur. Cümlenin altında eskisi durur: "Önce: BW kaynaklarında, 6 inç ve üstünde: VT %100, RT %20".
- "Ortak kayıtlar olabilir" sözü satırın kendisini saymaz.
- Bu satırda yazılamayan alan kutusuz, okunur yazıyla durur; kişinin görmediği alan bugünkü gibi hiç yoktur.
- **Pencerede yeri olmayan alan.** Pencerenin tanımı yalnız yeni kayıtta yazılabilen alanları taşır; görünen ama yeni kayıtta yazılamayan alan ve kullanımdan kalkmış yöntem orada yoktur. Böyle bir alan bu kayıtta doluysa "Bu kayıtta bu pencerede görünmeyen bilgi de var; değişmez." yazar. Hangilerinin olduğunu sunucu söyler (§7).
- **Alan denetimi yalnız değişen alana** uygulanır: tanım sonradan daralmışsa dokunulmamış eski değer kaydı kilitlemez. Bütünün denetimi (ters aralık, oransız kural) kalır.
- Kullanımdan kalkmış seçenek seçiliyse öyle kalır; kişi kaldırabilir, geri koyamaz.
- **Yalnız değişen alanlar gider** (rota 8), boşaltılan `null` olarak. Hiçbir şey değişmediyse istek gitmez. Tek işlemdir, tek Ctrl+Z hepsini döndürür: "Geri alındı. NDT-003, 3 değer."
- Silmedeki "önce satırın kendi yazıları biter" kuralı ve öteki retler burada da geçerlidir. Kaydolunca pencere kuyruğa yeni satırı ve adımı bildirir.
- **Kayıt bu arada silinmişse** (409 `record_deleted`, 404) yazılanlar ekranda kalır, "Kaydet" kapanır: "Bu kayıt silinmiş ya da size artık açık değil."
- **Cevap kaybolduysa** önce aynı istek aynı `requestId` ile yinelenir; sonucu öğrenilmeden yeni değer gönderilmez. Yoksa kişinin kendi yazdığı ona "başkası değiştirdi" diye gösterilirdi. Öğrenilmeden kapatılırsa silmedeki gibi belirsiz adım bildirilir.

**Araya başkası girerse** (409 `version_conflict`, cevapta bugünkü kayıt) hiçbir şey kaydedilmez ve pencere kapanmaz. "Siz yazarken bu kayıt değişti. Kontrol edip yeniden kaydedin."

- Kişinin dokunmadığı alana yeni değer gelir ve işaretlenir ("değişti, önce 6 idi").
- Kişinin değiştirdiği alanda onun yazdığı kalır, altında "Şimdi kayıtta: 4" yazar.
- Cümle yeni haliyle okunur; ikinci "Kaydet" ancak düğme kuralının süresinden sonra alınır, bilerek basılmış olur.
- **Kendiliğinden birleştirilmez:** biri çapı, öteki oranı değiştirince çıkan kuralı ikisi de görmemiş olurdu.

**Hücreden yazmak kalır.** Farkları:

|                                      | Hücre                             | Pencere                                      |
| ------------------------------------ | --------------------------------- | -------------------------------------------- |
| Ne kadar                             | Bir değer, hemen kaydolur         | Bütün kural, bir kez kaydolur                |
| Ters aralık, hiç oranı olmayan kural | Kaydolur, satırda uyarı           | Kaydolmaz                                    |
| Ortak kural sözü, cümle              | Yok                               | Var                                          |
| Araya başkası girince                | Yalnız o hücre değişmişse sorulur | Kuralın herhangi bir yeri değişmişse sorulur |
| Şeridin sayısı                       | Her değerden sonra yeniden        | Bir kez                                      |

### 5. Weld log ve bağlı kayıtlar

**Kaynak satırı aynı menüyle silinir.** Hazır rollerde hak zaten vardır: proje yöneticisi, kalite mühendisi, imalat ve saha mühendisi. Kaynak mühendisi, Inspector ve taşeron silemez; onlarda madde çıkmaz. "Roller" ekranından değişir, paket sürümü artmaz.

**Bağlı kaydı olan silinemez** (karar 0019 §4). Hazır pakette:

| Silinen   | Onu tutan                                                                    |
| --------- | ---------------------------------------------------------------------------- |
| Isometric | Spool, weld, punch, NCR, çizimden okunan taslak                              |
| Spool     | Weld                                                                         |
| Weld      | NDT request, NDT report, penalty, tamiri olan kaynak, çizimden okunan taslak |
| NDT rule  | Hiçbiri: kaynaktaki kural numarası bağ değil metindir                        |

Aynı pencerede söylenir, "Kaydı sil" kalkar:

> **ISO-01001 silinmedi**
> Ona bağlı kayıtlar var. Spool: SP-01, SP-02. Weld: W01, W02, W03 ve başkaları.
> Önce onları silin ya da başka kayda bağlayın.

- Tür başına en çok beş numara, kalanı "ve başkaları" (sunucu 20 kayıt verir, toplamı söylemez). Tam 20 kayıt geldiyse sona "Başka kayıtlar da olabilir." yazılır: sunucu tür sırasıyla keser, sonraki tür hiç görünmeyebilir.
- Kişinin görmediği bağlayan varsa "Görmediğiniz bir kayıt da ona bağlı." Kaydın ne olduğu söylenmez.
- **Önceden sorulmaz.** Maddeyi gri göstermek her satır için bağ aramak olurdu; cevap zaten basınca gelir.
- "Hepsini birlikte sil" yoktur: bir izometriyle onlarca kaynağı silmek bu menünün işi değildir.

### 6. Telefon

- Dokunulan satır seçilir; durum satırındaki "Satır işlemleri" menüyü düğmenin üstüne açar. Maddeler en az 44 pikseldir. Uzun basma bir şey yapmaz: kaydırırken istemeden açılırdı.
- Soru ekranın genişliğindedir. Değiştirme penceresi ekleme penceresi gibi bütün ekrandır; cümle ve "Kaydet" altta durur. "Silinenler" bütün ekrandır.
- 390 pikselde "Geçmiş" ile "Satır işlemleri" yan yana sığmazsa "Geçmiş" düğmesi kalkar; menüde vardır.

### 7. Sunucudan istenenler

Göç, yeni tablo, yeni rota ve paket sürümü yoktur.

| #   | Eksik                                                                                                                                                                                                                                                                                                                                    | Neden                                                                                                                                                                     | Parça |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Rota 17'nin cevabında tür başına `used: [{ id, records }]`: canlı kural satırının kimliği ve değerini ondan almış kayıt sayısı (0 olan yazılmaz). Bir kayıt, kaç değeri gelmiş olursa olsun, kural başına bir kez sayılır. Yalnız kullanımda olan yöntemler sayılır ("Uygula" ötekilere dokunmaz); numara, eşin numara alanından eşlenir | Tarama her kaydın numaralarını zaten okur: ikinci bir sorgu ve bekleme olmaz, soru açılınca sayı eldedir. Hak rota 17'ninkidir. 10.000'i aşan taramada (`tooMany`) yoktur | 3a-1  |
| 2   | `record_linked` ayrıntısında bağlayan türün adı (`label`)                                                                                                                                                                                                                                                                                | Ekran kimlik gösteremez, başka türün adını bilmez. Yalnız kişinin gördüğü bağlayanların türü söylenir                                                                     | 3a-1  |
| 3   | Görünümün cevabında `bin: true`: türde silme yetkisi ve etkin proje (`ANSWER_FORM` artar)                                                                                                                                                                                                                                                | "Sil" ve "Silinenler"                                                                                                                                                     | 3a-1  |
| 4   | Görünümün `form` cevabında `elsewhere`: formun, kişinin gördüğü ama pencerede yeri olmayan alanları (`path`, `item`). Görmediği alan burada da yoktur (`form-hidden.test.ts`)                                                                                                                                                            | "Görünmeyen bilgi de var" sözü                                                                                                                                            | 3c    |

"Silinenler" sunucudan başka bir şey istemez: rota 1 bugün `updated_at` ile sıralar. Dizin gerekmez; denetçi 103.000 kaynak ve 3.000 silinmişte son 50'yi 35 ile 48 ms ölçtü. Değiştirme penceresinde rota 3 ve 8 yeter; çakışmada `columns` pencerenin alanlarını taşır.

### 8. Seçenekler

| Nokta                       | Seçenekler                                                             | Öneri                                                                                        |
| --------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Menünün yeri                | Sağ tık ve durum satırında düğme; ya da her satırda "⋯" sütunu         | İlki. Tablo zaten geniş; sütun her satırda yer yer (karar 0029 §5)                           |
| "Kaç kayıt" sayısı          | Rota 17'nin taramasından; ya da silmeden önce ayrı sorgu               | İlki. Ayrı sorgu 100.000 kaynakta saniyeler sürer ve tek sayma yerini bekler                 |
| Silmenin isteği             | Pencereden; ya da kuyruktan                                            | Pencereden: ret, soruyu soran yerde okunur                                                   |
| Silerken oranı da yenilemek | Şeride bırakmak; ya da soruda "hemen uygula" kutusu                    | Şerit. Kutu iki işlemi tek düğmeye bağlardı, geri alınca hangisinin döndüğü belirsiz kalırdı |
| Pencerede çakışma           | Göstermek ve yeniden bastırmak; ya da çakışmayan alanları birleştirmek | Göstermek                                                                                    |
| Sahayla ilgili üç nokta     | `docs/acik-kararlar.md`                                                | Oradadır                                                                                     |

### 9. Parçalar

| Parça                     | İçerik                                                                                                           | Satır (kod + test) | Beklediği |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------ | --------- |
| **NK-3a-1** Silmenin altı | Sunucu 1 ile 3; kuyrukta silme ve geri getirme adımları, geri alması, rastgele testler. Ekranda bir şey görünmez | 500 + 900          | Yok       |
| **NK-3a-2** Sil           | Menü (§1), düğme kuralı, soru ve retleri (§2), bağlı kayıt (§5), telefon, tarayıcı testi                         | 650 + 1.050        | 3a-1      |
| **NK-3b** Silinenler      | Pencere, geri getirme (§3)                                                                                       | 400 + 600          | 3a-2      |
| **NK-3c** Değiştir        | Dolu pencere, çakışma, adımı (§4), sunucu 4                                                                      | 650 + 1.250        | 3a-2      |

Toplam 6.000 satır. İlk tahmin düşüktü: 6-4a-2 ve NK-4c yaklaşık 2.100'er, 6-4b 3.300 satır tuttu.

**3a ile 3b birlikte yayımlanır:** 3a-2 ana dala 3b hazır olunca girer. Tek başına çıksaydı weld log'da silme açılır, ertesi gün geri getirmenin yolu olmazdı.

3b, 3c'den önce gelir: kuralı hücreden değiştirmek bugün mümkündür, silineni sonradan geri getirmek değildir. 3a veri sildiği için kodlandıktan sonra ayrıca denetlenir. Menünün ve pencerelerin kodu tabloyla birlikte ayrı parça yüklenir, ilk açılışa eklenmez.

**Yer.** `apps/web/src/grid/row-menu/` (menü, tür bilmez), `apps/web/src/modules/use-row-acts.tsx` (hangi madde, hangi pencere), `apps/web/src/grid/write/` (adım; `store.removed`, `store.changed`), `apps/web/src/form/` (dolu açılış ve çakışma).

### 10. Kabul ölçütleri

"3a" yazan ölçüt 3a-1 ile 3a-2 birlikte bitince sağlanır.

| No  | Ölçüt                                                                                                                                                                                                                                                                             | Parça |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| K1  | Sağ tık, Shift+F10 ve düğme aynı menüyü aynı kayda, bir kez açar; silme yetkisi olmayan rolde "Sil", penceresi olmayan tabloda "Değiştir", arşivdeki projede ikisi de yoktur                                                                                                      | 3a-2  |
| K2  | Hiçbir yol (menü, yineleme, basılı tuş, çift basış) sormadan ya da iki kez silmez; Esc ve "Vazgeç" hiçbir şey değiştirmez. Uyarı geldikten sonraki 0,8 saniyede gelen basış silmez, kaydetmez ve süreyi uzatır; "Vazgeç" her an, ilk basışta kapatır                              | 3a    |
| K3  | Sorudaki sayı, o kuraldan değer almış kaynakların elle sayılan adedidir. Kural ekle, "Uygula", hemen sil dizisinde "0" denmez, genel cümle yazar. Uygulama hakkı olmayana sayı söylenmez                                                                                          | 3a    |
| K4  | Kural silinince hiçbir kaynak değişmez; şerit sayar; "Uygula" kalan kuralın oranını yazar, kuralı kalmayanda boşaltır, VT'yi %100 yapar, elle yazılana dokunmaz                                                                                                                   | 3a    |
| K5  | "Geri al" kuralı aynı numarayla getirir; uygulama yapılmamışsa şerit kaybolur; yapılmışsa iki yol da (önce uygulamayı sonra silmeyi geri almak; silmeyi geri alıp yeniden "Uygula" demek) kaynakları ilk oranlarına ve NDT-003'e döndürür (silmeden önce şeridi boş olan projede) | 3a    |
| K6  | Bağlı kaydı olan izometri, spool ve kaynak silinmez; görülen bağlayanlar tür adı ve numarasıyla, görülmeyen yalnız "var" diye söylenir. Test, hangi türün neyi tuttuğunu paketten okur                                                                                            | 3a-2  |
| K7  | Satırda bekleyen yazı ya da geri alma varken basış silmez ve sonradan da işlemez; kaydedilmemiş değer varken silinmez; hiçbir yazılan değer sessizce kaybolmaz                                                                                                                    | 3a    |
| K8  | Kayıt okunduktan sonra değişmişse ilk basış silmez, ne değiştiğini gösterir: kuralda yeni cümle, cümlesi olmayan türde değişen sütunlar                                                                                                                                           | 3a-2  |
| K9  | Menü açıkken ve kapanınca basılan harf, seçili olandan başka hücreye gitmez                                                                                                                                                                                                       | 3a-2  |
| K10 | Başka oturumda silinen kayıt "Silinenler"de görünür ve geri gelir; silme yetkisi olmayana düğme çıkmaz, istek 403 alır. Geri getirmenin ardından Ctrl+Z daha eski hücreye dokunmaz, kaydı yeniden silmeyi sorar; kural geri gelince şerit yeniden sayar                           | 3b    |
| K11 | Pencere, kendi alanlarının bütün değerleriyle açılır (gizlenmiş sütun, not, katlı bölüm dahil); pencerede yeri olmayan dolu alan varsa söylenir ve değişmez; yalnız değişen alanlar gider, boşaltılan alan boşalır                                                                | 3c    |
| K12 | Araya giren değişiklikte ilk "Kaydet" yazmaz; iki değer de görünür; ikinci "Kaydet" görüleni yazar                                                                                                                                                                                | 3c    |
| K13 | Pencereden üç alan değiştirmek tek Ctrl+Z ile döner; geçmişte tek işlemdir                                                                                                                                                                                                        | 3c    |
| K14 | Pencere açıkken kayıt silinmişse yazılanlar durur, "Kaydet" kapanır. Cevabı kaybolan kayıttan sonra değer değiştirilip basılınca kişiye kendi yazdığı "başkası değiştirdi" diye gösterilmez                                                                                       | 3c    |
| K15 | Silme, geri getirme ve değiştirmede başka kişiyle açılmış oturum oturum yoluna gider, 503 kendiliğinden yinelenir, 403 ve arşiv nedeniyle söylenir; hiçbirinde "silindi" ya da "kaydedildi" denmez                                                                                | Hepsi |
| K16 | 390, 768, 1024 ve 1440 pikselde taşma yoktur; web ve motor kodunda tür adı geçmez (`rule-one.test.ts`)                                                                                                                                                                            | Hepsi |

**Süre** (karar 0009): menü ve soru 0,2 sn; silmenin sonucu 0,5 sn; pencerenin dolması 0,5 sn. `used` rota 17'yi 100.000 kaynakta en çok yüzde 5 yavaşlatır (`bench/records/run.ts`).

### 11. Bozma testleri

Her biri en az bir testi düşürmelidir: soru atlanır; yineleme sormadan siler; uyarıdan sonra düğme hemen açılır; tutma süresini basış uzatmaz; bekleyen yazma varken basış hatırlanır; uygulamadan sonra eski sayı kullanılır; `bin` arşivde de gelir; menü yerle bağlanır (liste yenilenince yanlış satır silinir); `can.delete` sorulmaz; sürüm eskisiyle gider; `version_conflict` kendiliğinden yeniden dener; `used` silinmiş kuralı ya da kullanımdan kalkmış yöntemi de sayar; bir kayıt iki yöntemden iki kez sayılır; sayı hakkı olmayana gider; `hasHidden` yutulur; bağlayan türün adı kişinin görmediği tür için de söylenir; silme ya da geri getirme adımı kuyruğa bildirilmez (Ctrl+Z eskisini alır); geri getirmeyi geri almak sormadan siler; geri getirince şerit haber almaz; cümlesi olmayan türde değişen sütun yazılmaz; `person_changed` "silinmedi" diye geçilir; 503 yeni `requestId` ile yinelenir; bağlayan 20 kayıtta susulur; menü kapanınca odak başka hücreye gider; pencere tabloda görünen satırla dolar (not silinir); boşaltılan alan gönderilmez; değişmeyen alan da gönderilir; çakışmada kişinin yazdığı kaybolur; pencerede yeri olmayan dolu alan söylenmez; `elsewhere` gizli alanı da sayar; silinmiş kayıtta "Kaydet" açık kalır; sonucu bilinmeyen istekten sonra yeni değer yeni istekle gider.

`writing-random.test.tsx` menüyü açma ve kapama adımını, `undo-random.test.ts` silme ve geri getirme adımlarını, `fills-by-hand.ts` kural silinmiş dünyayı ve `used` sayısını alır.

### 12. Ne ters gidebilir

- **Yanlış satır silinir.** Menüde ve soruda numara, kuralda cümle yazar; kayıt kimliğiyle tutulur; sürüm sorulur; "Geri al" ve "Silinenler" vardır.
- **Kişi silince oranların da gittiğini sanır.** Soru gitmediğini söyler, şerit sayıyı gösterir. Şeride basılmazsa kaynaklarda silinmiş kuralın numarası durur; bilinen sınırdır ve şerit durdukça görünür.
- **Son kural silinir, "Uygula" bütün oranları boşaltır.** İstenen budur: şerit kaç kayıt olduğunu söyler ve tek adımda geri alınır.
- **Silme sürerken başkası "Uygula" der.** Uygulama kuralları kilitten sonra yeniden sorar, 409 `rules_changed` alır (karar 0030).
- **Sorudaki sayı biraz eskidir:** taramadan sonra başkasının yazdığını bilmez. Karar vermeye yeter, hiçbir işlem ona dayanmaz. Sayısı olmayan kuralda susulmaz, "olabilir" denir.
- **Sağ tıkta tarayıcının "Kopyala"sı gider.** Tablonun hücrelerinde Ctrl+C kalır; açık kutuda tarayıcının menüsü durur.
- **Muayenesi onaylanmış kaynak.** Adımlar Faz 2'dedir. O gün onaylı adımı olan kaydın silinip silinemeyeceği yeniden sorulur.

### 13. Deneme adımları (proje sahibine)

1. "NDT rules" sayfasında bir kurala sağ tıklayın, "Sil" deyin. Kaç kaynağın oranının ondan geldiğini okuyun, silin. Şeritteki sayıya bakın; "Geri al" deyin.
2. Yeniden silin, bu kez "Uygula" deyin. Weld log'da oranların kalan kurala döndüğüne bakın.
3. Bir kurala sağ tıklayıp "Değiştir" deyin. Çapı, bir oranı ve notu değiştirin; altta yeni cümleyi ve "Önce: …" satırını okuyun, kaydedin. "Geri al" deyin: üçü birden dönmeli ("3 değer").
   - Bir şey yazıp Esc'e basın: "Kaydetmeden kapatılsın mı?" diye sormalı.
   - İkinci bir tarayıcıda başka bir kişiyle aynı kuralı değiştirin, sonra ilk pencerede "Kaydet" deyin: kaydetmemeli, neyin değiştiğini ve sizin yazdığınızı yan yana göstermeli.
   - Telefonda: kurala dokunun, "Satır işlemleri", "Değiştir". Pencere bütün ekranı kaplamalı.
4. Proje yöneticisi olarak Isometrics'te kaynağı olan bir izometriyi silmeyi deneyin: neden silinemediğini söylemeli. (Kalite mühendisi izometri silemez; onun menüsünde "Sil" çıkmaz.)

**Onaylanınca güncellenecekler:** karar 0029 §5 (sağ tık menüsü artık burada) ve §6 (silmenin tek yolu cümlesi, çöp kutusu), karar 0030 "Parçalar", `docs/bekleme-listesi.md` (çöp kutusu satırı), `docs/05`, `CLAUDE.md`.

### 3a-1'in notları (26 Aralık 2026)

Ekranda bir şey görünmez; menüyü ve soruyu 3a-2 getirir. Göç, rota ve paket sürümü yok.

| Yer                                                                  | İçerik                                                                                                     |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `records/write/standing-fills.ts`, `model/fills.ts` (`rowsByNumber`) | `used`: numara, eşin numara alanından eşlenir; aynı numarayı iki satır taşırsa ikisi de sayılır            |
| `records/read/linkers.ts`, `access/view-definition.ts`               | Bağlayanın `label` alanı; `bin` (`ANSWER_FORM` 15). Türü yazılamayan (`ready: false`) tabloda `bin` gelmez |
| `apps/web/src/grid/write/bin.ts`                                     | Pencerenin silmesi ve geri getirmesi: satır, liste, adım; saf                                              |
| `standing/standing-run.ts` (`used`)                                  | Sayı, bilinmiyorsa `null`                                                                                  |

**3a-2 ve 3b'nin çağıracakları**

| Ne                                                        | Ne zaman                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `seen().heldFrom(kayıt)`                                  | Düğme açılmadan: `saving` "Son yazdığınız kaydediliyor", `unsaved` "kaydedilmemiş değer var", `null` silinebilir          |
| `seen().rowOf(satır, tablo)`                              | İsteğin sürümü ve sorunun cümlesi; çakışmada cevaptaki kaydın sürümü daha yenidir, o kullanılır                           |
| `store.turn()`                                            | İstekten hemen önce; aşağıdaki ikisine verilir                                                                            |
| `store.removed({ view, record, operation, name }, asked)` | Silindi. Sonucu bilinmeden kapatılınca `operation: null`                                                                  |
| `store.restored({ ..., row }, asked)`                     | Geri getirildi (3b); bilinmiyorsa yine `null`                                                                             |
| `store.foundDeleted(kayıt)`                               | 409 `record_deleted` ya da 404: satır soluklaşır, adım olmaz; şerit yeniden sayar, liste bir sonraki okunuşunda yenilenir |
| `run.seen().used?.get(kimlik)`                            | Sayı; yoksa genel cümle                                                                                                   |

**Kararın sustuğu yerde seçilenler**

- **Adımın yönü.** Yeni adım türleri `deletion` ve `return`. Kaydı çöpe atan her basış (`deletes`) sorar: silmenin yinelenmesi, geri getirmenin geri alınması, açılışın geri alınması. Soru yoksa ikinci bir denetim de durdurur.
- **Zincir.** Sunucu yalnız kayda **son** yapılan silmeyi ya da geri getirmeyi geri alır. Aynı kayda art arda açma, silme, getirme yapılmışsa biri geri alınınca sıradaki adım yeni işlemin kimliğini alır (`inTurn`); yoksa ikinci Ctrl+Z "değişmiş" diye düşerdi. Hiç geri alınmamış açılış kendi kimliğini korur: sunucu, araya başkasının yazıp yazmadığını ondan görür. İşlem yalnız kaydı o adımın bıraktığı yerde (çöpte ya da yerinde) bıraktıysa geçer: arada başkası ya da sonucu bilinmeyen bir pencere varsa sıradaki adım kendi kimliğini korur, sunucu ona "değişmiş" der ve kayıt durur. Geçseydi Ctrl+Z kaydı sormadan silerdi (denetim, B1).
- **Bilinen sınır:** bir kez geri alınıp yinelenmiş açılış ya da geri getirme bu korumayı yitirir. Araya başkası yazmış, kişi kaydı kendisi silip geri almışsa, sonraki geri alma sorup "evet" alınca kaydı başkasının değeriyle siler; kayıt geri gelir.
- **Cevap beklenenin tersini gösterirse** (geri gelmesi beklenen satır görünmüyor, silinmesi beklenen duruyor; cevap kaybolup yeniden sorulurken araya başkası girince olur) ekran "geri geldi" ya da "silindi" demez: "geri alınıp alınmadığı bilinmiyor" der; satır, liste bir sonraki okunuşunda yenilenir. 3a-2: pencere kapanınca listenin kendiliğinden yenilenmesi gerekip gerekmediğine bakılır.
- **Size kapalı sayılan satır** sonradan okunan bir listede yine görünürse yazılabilir olur; sayfayı yenilemek gerekmez.
- **Geri gelen satırda başkasının yazdığı.** Bekleyen yazmanın tabanına ancak araya kimse girmediyse eklenir: sürüm, istek ilk gittiğinde bilinenden en çok iki fazla olmalıdır.
- **Silinmiş sanılan kayıt duruyorsa** (biri geri getirmiş) geri alma "değişmiş" der ve satır soluk kalmaz.
- **Sonucu bilinmeyen** silme satırı soluklaştırmaz; listeye ve şeride yine haber gider. Ctrl+Z "silinip silinmediği bilinmiyor" der, bir şey değiştirmez, adım düşer.
- **Sonucu bilinmeyen geri alma** (kuyrukta bekletmeyen satır) silmeyi engellemez: sürüm eskiyse sunucu 409 verir.
- **`bin` yalnız okunan tabloda da gelir** (`edit: none`, örneğin "bekleyen kaynaklar"): §7 yalnız yetki ve projeyi sayar. Oralarda "Sil" istenmiyorsa 3a-2 `edit` alanına da bakar.
- `UndoQuestion` penceresinin sözü bugün yalnız açılışı anlatır. 3a-2, sorunun `was` alanına göre silmenin ve geri getirmenin cümlesini ekler.

**Bulunan eski hata, düzeltildi:** yetki değiştikten sonra yapılan geri almanın cevabı kaybolursa, tekrar cevabı gelene kadar başkasının yazdığı değer kişinin o sırada yazdığıyla sorulmadan ezilebiliyordu. Kaybolan cevapta artık sorulur.

**Ölçüm** (`node bench/records/run.ts --fills`; 100.000 kaynak, 200 kural, dokuz oran, HTTP hariç): sayma ortanca 2,2 sn (en uzun 2,5; sınır 8). `used` olmadan ve onunla dönüşümlü 17'şer ölçüm: 2.157 ve 2.183 ms, yani **yüzde 1,2** (sınır 5).

Testler: motorda `fills-random` (elle hesap `usedByHand`; silinen ve geri gelen kural), `records-fills-apply` (K3 ile K5), `records-write-change`, `view-hidden`, `ready-roles-writes`; kuyrukta `write-store-removed`, `write-store-chains` (art arda silme ve getirme, rastgele), `standing-run`, `undo-text`, `undo` ve silme, geri getirme pencereli `write-store-random` ile `undo-random` dizileri; gerçek sunucuda `undo-queue.db.test.ts` (iki kişi, kaybolan cevap).

### 3a-2'nin notları (26 Aralık 2026)

Silme ekrandadır: menü, soru, retler, telefon. Sunucuda, göçte ve pakette değişiklik yok. "Değiştir" 3c'ye kadar hiç çizilmez; menü onu "Geçmiş"in üstüne alır.

| Yer                                                                        | İçerik                                                                                             |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `grid/use-row-menu.tsx`, `grid/row-menu/RowMenu.tsx`, `grid/row-acts.ts`   | Menü. Tür bilmez; işleri `GridPanel`in `rowActs` özelliğinden alır                                 |
| `modules/use-row-acts.tsx`                                                 | Hangi iş, hangi pencere (`canBin`: `bin` var ve tablo `edit: none` değil)                          |
| `record-acts/deletion-run.ts`                                              | Bir silme sorusu ve sonu; React bilmez                                                             |
| `record-acts/DeleteQuestion.tsx`, `question-text.ts`, `messages-delete.ts` | Pencere ve sözleri                                                                                 |
| `modules/sure-request.ts`                                                  | Pencereden giden isteğin ortak yolu; 3b ve 3c de onu çağırır                                       |
| `ui/hold.ts`                                                               | Düğme kuralı: `HOLD_MS`, `createHold`, pencereler için `useHold`. Şerit de bunu kullanır           |
| `ui/use-late.ts`                                                           | Tabloyla yüklenen parça; gelmeden bir tuşa basan vazgeçmiş sayılır. Geçmiş paneli de bunu kullanır |

**3b ve 3c'nin çağıracakları**

| Ne                                                     | Ne verir                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `askSurely(send, wasLost)`                             | `done`, `refused` (nedeniyle), `unknown` ya da `session`. `send` her seferinde aynı istektir. 503 üç kez, cevapsız kalan bir kez kendiliğinden yinelenir. Cevabı kaybolmuş istekten sonra gelen 403, 404, arşiv ve 503 "yapılmadı" demez: sunucu onları isteği daha önce yapıp yapmadığına bakmadan söyler |
| `ConfirmDialog`un `held` ve `isCancelHeld` özellikleri | Onay düğmesi basış almadan önce sorar. Öteki düğme ve Esc hemen kapatır; `isCancelHeld` verilirse o da süreyi bekler. `pending` iken tarayıcı pencereyi kapatırsa pencere hemen yeniden açılır                                                                                                             |
| `store.removed` (`request`, `found`), `notRemoved`     | Aynı `request` ile yeniden söylenen aynı adımdır: yeni bir adım açılmaz, yeri değişmez                                                                                                                                                                                                                     |
| `RowAct`                                               | Menüye yeni madde; `isApart` olan çizginin altında durur                                                                                                                                                                                                                                                   |

**Kararın sustuğu yerde seçilenler**

- **"Sil" yalnız okunan tabloda çizilmez** (`edit: none`, örneğin "NDT log"): orada satırın gitmesi işin bittiği sanılırdı. Menüde "Geçmiş" kalır.
- **Hiçbir hücreye yazamayan ama silebilen kişi** için de yazma kuyruğu açılır: "Geri al" kuyruktadır.
- **Menü yerine tarayıcınınki** başlıkta, açık kutuda, satırların altındaki boşlukta ve dokunmatikte kalır. Gri, silinmiş ve kaydolmamış satırda hiçbiri açılmaz.
- **Menüde ve soruda numara bütün yazılır** ("ISO-01001 / SP-01 / W07"): W07 birçok izometride vardır. Silindikten sonraki satır, geri alma cümleleri gibi kısasını yazar ("W07 silindi.").
- **Cümle ancak bütün yolları cevapta varsa kurulur.** Kullanımdan kalkmış bir yöntemin sütunu tabloda yoksa cümle soruda çıkmaz; çakışma cevabında çıkar, çünkü istek onu da ister.
- **Kural aynı cümleyi veriyorsa** (not değişmiştir) değişen sütunlar da yazılır.
- **Bağlı kayıtta kısa numara** aynı adlı ikisi varsa uzar: "SP-01 / W01, SP-02 / W01".
- **Başkası değiştirdiği için satır artık bu kişinin silebileceği satır değilse** (`can.delete: false`) yeniden basma düğmesi gelmez: "Bu kaydı silme yetkiniz yok."
- **Silinmiş olduğu sonradan öğrenilen kayıt duruyorsa** (biri geri getirmiş) "silindi" denmez, belirsiz sayılır.
- **Pencere kapanınca liste** ret geldiyse ya da satır değiştiyse `store.renew` ile kendiliğinden yenilenir; satırlar oynamaz. Sonuç belirsizse `store.refresh` ile baştan okunur: `renew`, kişinin yazdığı satırı yerinde tutar ve silinmiş kaydı duruyor gösterirdi. O sırada "tabloya bakın" denirken "Yenile" de görünür.
- **Durum satırının sözü kuyruktan gelir** (`movedNotice`): "NDT-003 silindi." sonraki yazmaya ya da geri almaya kadar durur. Yeni kod `gone_before`: "zaten silinmiş ya da size artık açık değil".
- **Kayıt silen onay düğmesi kırmızıdır** (proje sahibinin kararı, 26 Aralık 2026): menüden silmede, silmeyi yinelerken, geri getirmeyi ve satır açmayı geri alırken (`ConfirmDialog`un `isDeleting` özelliği, `button-danger`; renk sitenin `--color-error` kırmızısıdır). Kayıt silmeyen onaylar mavi kalır.
- **Silen her soru numarayı bütün yazar**, Ctrl+Z ve Ctrl+Y'ninki de (`wholeNumberOf`): kaydın kendisi çoğu zaman ekranda değildir. Sonraki söz kısasını yazar.
- **Düğme kuralı Ctrl+Z'nin sorusuna da uygulanır** (`UndoQuestion`): "Kaydı sil" 0,8 saniye basış almaz, "Vazgeç" hemen kapatır.
- **Bir seferde bir soru vardır.** Silme yoldayken tarayıcı pencereyi kendisi kapatırsa (Chrome art arda üçüncü Esc'te, telefon geri tuşunda) pencere hemen yeniden açılır; biri açıkken ikincisi açılmaz ve bir isteğin sonu yalnız kendi sorusunu kapatır. Yoksa ikinci soru birincinin numarasını yazıyordu.

**Cevabı gelmeyen silme.** İki kez cevapsız kalınca o tek kayıt okunur (en çok 5 saniye beklenir):

| Kayıt                 | Ne yapılır                                                                                 | Kişiye                                                                 | Ctrl+Z                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Yok                   | Aynı istek bir kez daha sorulur: artık bir şey silemez, cevabı silenin kim olduğunu söyler | "silindi" ya da "zaten silinmiş"                                       | Kişi sildiyse geri getirir. O da cevapsızsa "zaten silinmiş" der, eskiye geçmez |
| Duruyor, sürümü aynı  | İstek geç işlenebilir                                                                      | "henüz silinmedi", "Yeniden dene" (aynı istek)                         | "bilinmiyor" der, eskiye geçmez                                                 |
| Duruyor, sürümü başka | Aynı istek bir kez daha sorulur                                                            | Başkası değiştirmişse olağan uyarı; silinip geri getirilmişse belirsiz | Belirsizse eskiye geçmez                                                        |
| Okunamadı             | Yok                                                                                        | "Silinip silinmediği bilinmiyor"                                       | "bilinmiyor" der, eskiye geçmez                                                 |

**Silme yoldayken sayfadan ayrılınca** (geri tuşu, yetki ya da tanım değişince tablonun yeniden okunması) kuyruğa o anda **yolda** olan bir adım yazılır (`isUnderWay`) ve tablonun altında "W04 siliniyor…" der: dönen kişi cevaptan önce kaç kez Ctrl+Z ya da Ctrl+Y derse desin yalnız bu söz söylenir, adım düşmez ve daha eski değişikliğine dokunulmaz. Cevap gelince **aynı adım** kesinleşir (silindi), kalkar (reddedildi: "W04 silinmedi. Nedenini görmek için yeniden silmeyi deneyin.") ya da belirsiz kalır. Sözü tablonun altındaki satırda durur.

**Bilinen sınır:** silme yoldayken başka sekmede oturum kapatılırsa kuyruk da biter ve sonucu söylenmez; geri alınacak eski adım da kalmadığı için Ctrl+Z yanlış bir şeye dokunmaz, tablo sunucudakini gösterir.

Testler: `record-acts/*.test.ts`, `grid/row-menu/row-menu.test.tsx`, `modules/table-deleting.test.tsx`, `modules/use-row-acts.test.tsx`, `modules/table-acts-missing.test.tsx`, `modules/sure-request.test.ts`, `ui/hold.test.tsx`; `writing-random.test.tsx` menüyü üç yoldan açıp kapatır; hangi türün neyi tuttuğu `libs/engine/tests/ready-linked.test.ts` içinde paketten okunur; tarayıcıda `e2e/tests/row-deleting.spec.ts`.

**Süre** (gerçek Chrome, kendi kurulumu, 5.000 kaynak; dokuz ölçümün ortancası ve en uzunu): menü 7 ve 10 ms, soru 13 ve 15 ms (sınır 200), silmenin sonucu 75 ve 91 ms (sınır 500).

### 3b'nin notları (26 Aralık 2026)

"Silinenler" ekrandadır. Sunucuda, göçte ve pakette değişiklik yok. Görünüşü proje sahibi resimden onayladı (26 Aralık 2026).

| Yer                                                              | İçerik                                                                           |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `modules/use-deleted-records.tsx`                                | Düğme ("Sütunlar" ile ekleme düğmesinin arasında) ve pencere; `canBin` ile çıkar |
| `record-acts/bin-list.ts`, `bin-query.ts`                        | Çöptekilerin listesi, sayfa sayfa; sorusunun biçimi                              |
| `record-acts/restoring-run.ts`                                   | Geri getirme ve sonu; React bilmez                                               |
| `record-acts/DeletedPanel.tsx`, `bin-text.ts`, `messages-bin.ts` | Pencere ve sözleri                                                               |
| `record-acts/telling-text.ts`                                    | Cümlesi olmayan türde aynı numaralı iki kaydı ayıran satır                       |

**Kim sildi, ne zaman.** `updated_by` ve `updated_at` çöpteki kayıtta hep silen kişi ve silindiği andır: silme ikisini de aynı deyimde yazar, çöpteki kaydı değiştiren başka yol yoktur (düzenleme, kuralın uygulanması ve eski bir işlemin geri alınması çöptekine dokunmaz; bağlı olduğu kaydın numarası değişince yalnız `key` yazılır). `records-change.db.test.ts` sınar.

**Kararın sustuğu yerde seçilenler**

- **Sonraki sayfa yerle değil zamanla istenir** (`updated_at`, son görülenin anına kadar). Okurken biri silse ya da geri getirse bütün yerler kayardı; böylece hiçbiri atlanmaz ve iki kez yazılmaz. Pencere açıkken yeni silinenler, pencere yeniden açılınca görünür; satırlar oynamaz.
- **Düğme kuralı** satırlar gelince ve bir satırın altına neden yazılınca (alttaki düğmeler kayar) geçerlidir. Geri gelen satır yer değiştirtmez, sıradakine hemen basılabilir.
- **Art arda basılanlar sırayla gider.** Ctrl+Z en son geleni sorar.
- **Yoldayken kapatılırsa** pencere hemen kapanır, kişi beklemez; istek sürer. Kuyruğa o anda **yolda** olan bir adım yazılır ve tablonun altında "W02 geri getiriliyor…" der, cevap gelince aynı adım yerinde kesinleşir, kalkar ya da belirsiz olur. Birkaç kayıttan geri gelmeyen en son söylenir; birden çoksa adı değil sayısı: "2 kayıt geri getirilemedi. “Silinenler”den bakın." İçlerinde sonucu bilinmeyen varsa söz bunu da söyler.
- **Yoldaki adım bir basışla ne düşer ne geçilir** (`onItsWay`, `steps.ts`): Ctrl+Z ve yineleyecek bir şey yokken Ctrl+Y yalnız "geri getiriliyor…" der. Aradan sonra yazılan hücre önce geri alınır ve yinelenebilir; gelen cevap yinelenecekleri silmez. Hal sonsuza dek sürmez: her isteğin süre sınırı vardır, hiç cevap gelmezse adım belirsiz olur.
- **Aynı kayda ikinci basış.** Pencere yeniden açılınca yoldaki kayıt listede hâlâ durabilir: basılırsa istek gitmez, "son yaptığınız henüz kaydedilmedi" der (`heldFrom`; aynı kural silme sorusunda da geçer). İlk istek bu arada getirdiyse "bu arada geri getirilmiş" değil "Geri getirildi" yazar (`isBroughtBack`).
- **Çıkışta sorulur:** yolda ya da sırada geri getirme varken "2 kayıt henüz geri gelmedi" (`stores.returning`); sekme kapatılırken de tarayıcı sorar. Bedeli: ret nedeni o satırda yazmaz, "“Silinenler”den yeniden deneyin" der; pencere açıkken nedeni satırında yazar.
- **Aynı numaralı iki silinmiş kayıt ayırt edilir.** Cümlesi olmayan türde numaranın altına tablonun numaradan sonraki ilk dört dolu sütunu yazılır, tablodaki yazılışıyla, en çok iki satır ("Butt weld (BW), Shop, 6 in, 7,1 mm"). Sütunun adı yalnız değer tek başına anlaşılmıyorsa yazılır: tarih, çıplak sayı, yüzde, evet ve hayır. Kişiye kapalı değer hiç söylenmez. **Kişinin gizlediği sütun atlanmaz** ve sıra tablonun kendi sırasıdır: iki kaydın tek farkı o sütunda olabilir. "Geri getir" düğmesinin okuyucu adı da aynı bilgiyi, açıklaması kim ve ne zaman sildiğini taşır.
- **Başkası zaten geri getirmişse** satır "Geri getirildi" olur, altında "Bu kayıt bu arada geri getirilmiş." yazar; kişinin adımı sayılmaz.
- **Bu kayıtta bir geri alma yoldaysa** istek gitmez, nedeni yazar.
- **Liste, geri gelen satır için baştan okunur** (ekleme penceresindeki gibi): kayıt ekranda hiç olmamış olabilir. Etkin hücre kaydında kalır. **Pencere kapandıktan sonra gelen cevapta ise satırlar oynamaz** (`store.renew`): kişi o sırada yazıyor ya da bir hücreye basmak üzere olabilir. Gelen kayıt listede yoksa altta "Liste değişti" ve "Yenile" yazar (`returnedSince`). Pencere kapanınca, bir şey geldiyse odak o hücreye döner (Ctrl+Z tabloda dinlenir), gelmediyse "Silinenler" düğmesinde kalır. Geri gelip gelmediği bilinmeyen kayıtta da öyledir: yeniden okunan listede varsa ve ekranda yoksa "Liste değişti" yazar (28 Aralık 2026).
- **Kimin girdiği öğrenilemezse** (`person_changed`, bağlantı yok) pencere açık kalır, sırada bekleyenler gönderilmez ve her biri "Bu tarayıcıda başka biri oturum açmış olabilir. Hiçbir şey değişmedi." der. Cevabı kaybolmuş istekten sonra bunu demez, belirsiz sayar.
- **Cevap gelmezse kaydın kendisi okunur** (silmedeki gibi en çok 5 saniye beklenir, "yoğun" cevabında yeniden sorulur: `lookAfter`). Yerindeyse aynı istek bir kez daha gider ve hangi işlem olduğunu söyler ("Geri al" ona bağlanır); o da cevapsızsa "geri geldi" denir, Ctrl+Z ise "geri geldi; cevap gelmediği için buradan geri alınamaz" der ve eskiye geçmez. Kayıt da okunamazsa bilinmiyordur ve liste baştan okunur.
- **Çöpte görülmesi "yapılmadı" demek değildir: istek geç işlenebilir.** Pencerede "kayıt hâlâ silinmişler arasında" yazar. Kapatınca ya da ayrılınca belirsiz adım kalır, sözü "W02 henüz geri gelmedi: cevap gelmedi, az önce bakıldığında silinmişler arasındaydı." olur (`still_in_bin`, silmedeki `still_there`in eşi) ve Ctrl+Z eski hücreye geçmez. `not_returned` yalnız sunucunun gerçek reddidir.
- **İstek yoldayken sayfa sökülürse** (tarayıcının geri tuşu, yetkinin değişmesi) pencere kapatılmış gibidir: sonuç ne olursa olsun tablonun altındaki satırda yazar: "geri geldi", "geri getirilemedi" (`store.notReturned`, kod `not_returned`), "bu arada geri getirilmiş" (`returned_before`), "henüz geri gelmedi" ya da "bilinmiyor". Giriş sayfası gösterilmez. Ctrl+Z eski hücreye geçmez.
- **Her açılış ayrı bir penceredir.** Kapatılmış pencerenin isteği sürerken yenisi açılabilir.
- **Aynı anda silinmiş 50'den çok kayıtta** sonraki sayfa bir öncekinin son kaydından başlar; o kayıt artık orada değilse baştan okunur, hiçbiri atlanmaz.
- **Çubuğun sonundaki düğme bir süzgecin yerini almaz** (8-1e'de genişledi, 31 Aralık 2026). Geniş ekranda süzgeçler "Silinenler" ve "Excel yükle" hiç yokmuş gibi seçilir; ikisinin yeri şu sırayla açılır (`filters/ends-look.ts`): "Silinenler" telefondaki simgesine düşer (`gives-word`), sonra "Sütunlar" sütun simgesine (`gives-word-next`), sonra arama kutusu "Numarayla ara" yazısı kesilmeyecek kadar daralır, en son süzgeç seçiliyken "Temizle" çarpı simgesi olur ve seçili değer biraz daha kısalır. O da yetmezse sondaki düğmeler birbirine yaklaşır ve kenar boşlukları azalır (`has-close-ends`), o da yetmezse süzgeçler ikinci sıraya iner; bu düğmeler yüzünden hiçbir süzgeç "Diğer süzgeçler"e gitmez. "Excel yükle" (`keeps-word`) her genişlikte yazılıdır. **"Excel’e aktar"** (6-6b, 2 Ocak 2027) yazısını hepsinden önce bırakır, indirme simgesine düşer (`gives-word-first`); süzgeçler o da yokmuş gibi seçilir. Weld log'da yazı 1024 ve 1920'de, simge 1280 ile 1600 arasındadır. Simgenin adı ve üstüne gelince çıkan sözü yazısıyla aynıdır. Hesap, o an yazının mı simgenin mi çizildiğinden bağımsızdır, bu yüzden titremez. **Dar telefonda** (388 pikselden dar; süzgeç seçiliyse 412'den) simge arama kutusunun yanında durur: düğmelerin satırına sığmıyor, üçüncü satır açıyordu.
- **Tablonun altındaki satır:** hücrenin yazısı hep tek satırdır, sığmayan kısalır (bütünü üstüne gelince; okuyucu hücrenin kendisini okur). Uzun söz geniş ekranda en çok iki satırdır; telefonda üstüne gelinemediği için kesilmez.
- **Telefonda** "Süzgeçler" düğmesi olan tabloda "Silinenler"in yazısı yerine geri dönen oklu bir kutu simgesi durur (çöp kutusu "seçili satırı sil" sanılırdı): yazıyla düğmeler ikinci satıra taşıyor, "Satır işlemleri" ekranın dışında kalıyordu. Ekran okuyucu adını söyler. Yazının sığdığı tabloda ("NDT rules") yazı durur.

**Bilinen sınırlar**

- **Bağlı olduğu kaydın hangisi olduğu yazmaz** (`target_deleted`): sunucu yalnız kodu verir, çöpteki kaydın bağları okunmaz, geçmişi de yalnız silinmesini gösterir. Satırın numarası ("ISO-01001 / W07") çoğu zaman hangisi olduğunu söyler. Bekleme listesindedir.
- **Yetki tam geri getirme yoldayken değişirse** tablo yeniden okunurken kayıt henüz çöpte olabilir: satır, liste bir sonraki okunuşunda görünür.
- **Kendi süzgeci olan tabloda** ("Weld inspection") pencere türün bütün silinmişlerini listeler; geri gelen o tabloda görünmeyebilir ve bu söylenmez. Bekleme listesindedir.
- **Başka sekmede yolda olan geri getirme** çıkışta sayılmaz; o sekmede sırada bekleyen yapılmaz ve söylenmez.

Testler: `record-acts/bin-list.test.ts`, `restoring-run.test.ts`, `restoring-random.test.ts` ve silmenin eşi `deletion-random.test.ts` (uzun koşu: `BIN_RUNS=2000`; ikisinin yolu `test-way.ts`, vazgeçilmiş isteği geç işler), `telling-text.test.ts`, `modules/table-deleted.test.tsx`; `undo-random` dizilerinde art arda iki geri getirme; gerçek sunucuda sayfalama `records-change.db.test.ts`; tarayıcıda `e2e/tests/row-returning.spec.ts`, geç gelen cevap `row-returning-late.spec.ts`, süzgeç satırı ile alttaki satırın ölçümü `table-edges.spec.ts` (1024 ile 1920 arası ve 360, 375, 390; süzgeç seçiliyken de).

**Weld log'da görünen süzgeç düğmesi** ("Hazır süzgeçler" ve "Diğer süzgeçler" dahil; gerçek Chrome, sol menü açık):

| Genişlik                      | 1024         | 1280  | 1366 | 1440  | 1600 | 1920 |
| ----------------------------- | ------------ | ----- | ---- | ----- | ---- | ---- |
| "Silinenler" yokken (ana kod) | 5, iki satır | 4     | 4    | 5     | 6    | 6    |
| Yazı hep dursaydı             | 5, iki satır | 3     | 4    | 4     | 6    | 6    |
| Şimdi ("Excel yükle" de var)  | 5, iki satır | 4     | 4    | 5     | 6    | 6    |
| "Silinenler" ve "Sütunlar"    | yazı         | simge | simge | simge | simge | yazı |

**Süre** (gerçek Chrome, kendi kurulumu, 5.000 kaynak, 200 silinmiş; dokuz ölçümün ortancası ve en uzunu): pencere 39 ve 48 ms, geri getirme 90 ve 99 ms (sınır 500), sonraki sayfa 45 ms (tek ölçüm).

### 3c'nin notları (26 Aralık 2026)

"Değiştir" ekrandadır. Sunucuda yalnız `form` cevabına `elsewhere` eklendi (`ANSWER_FORM` 16); göç, rota ve paket değişikliği yok.

| Yer                                                                | İçerik                                                                                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `libs/engine/src/access/form-definition.ts`                        | `elsewhere`: formun, kişinin gördüğü ama yeni kayıtta yazamadığı alanları ile kullanımdan kalkmış yöntemin alanı. Boşsa cevapta yoktur |
| `apps/web/src/form/over-record.ts`                                 | Kaydın üstündeki pencere: kutularda ne durur, hangisi yazılır, ne işaretlenir. Saf                                                     |
| `form/draft.ts` (`readDraft`)                                      | Kayıtla karşılaştırır: yalnız değişen okunur, denetlenir ve gider; cümle, ters aralık ve "en az bir oran" kaydın bütününe bakar        |
| `form/change-run.ts`                                               | Okuma, kaydetme, çakışma, cevapsız kalma, sayfadan ayrılma; React ve alan bilmez                                                       |
| `form/ChangeRecordDialog.tsx`, `RecordFormDialog.tsx` (`changing`) | Aynı pencere; ikinci bir form yoktur                                                                                                   |
| `modules/use-record-change.tsx`                                    | Madde, pencere ve isteği; kodu tabloyla ayrı parça yüklenir (`form/changing.ts`)                                                       |
| `grid/write/window-change.ts`, `store.changed`                     | Kuyruğa tek kapı: yolda, yazıldı, kaydedilmedi, bilinmiyor                                                                             |

**Kararın sustuğu yerde seçilenler**

- **Programın hesapladığı alan `elsewhere` sayılmaz** (numara, hesaplanan, kuralın yazdığı): "değişmez" sözü onlar için doğru olmazdı.
- **"Önce: …" yalnız cümle değişince yazar.** Açılışta aynı cümle iki kez okunurdu. Çakışmadan sonra aynı satır "Şimdi kayıtta: …" der: kaydın bugünkü halini söyler, alanın altındaki "önce" ise kişinin ilk gördüğünü.
- **Hiçbir şey değişmediyse "Kaydet" pencereyi kapatır.** Eski değeri yeniden yazmak ya da başka biçimde yazmak ("100,0") değişiklik sayılmaz. Açılıştan sonraki 0,7 saniyede gelen Enter kapatmaz: menüde iki kez basılmıştır.
- **Bugün "Değiştir" yalnız "NDT rules" tablosunda çıkar:** hazır paketlerde ekleme penceresi olan tek tür odur. Zorunlu bir alanının kutusu olmadığı için ekleme düğmesi çıkmayan bir tabloda "Değiştir" yine çıkar: kayıt zaten doludur.
- **Kutusu olmayan alan tipi** (tarih, bağ) ekleme penceresinde "henüz doldurulamıyor" derken burada değerini yazıyla gösterir.
- **Kişinin düzeltemeyeceği eksik kaydı tutmaz:** iki ucu da yazılamayan ters aralık ya da hiçbir oranı yazılamayan kural, not değiştirmeye engel olmaz.
- **Bütünü yargılarken pencerede olmayan da sayılır.** Tek oranı kullanımdan kalkmış bir yöntemde olan kural "oransız" değildir; cümle o oranı da söyler, yoksa siliniyor sanılırdı.
- **Bekleyen yazı.** Satırda kaydedilmekte olan yazı varsa pencere açılır, kaydı o bitince okur. Kaydedilmemiş değer varsa kayıt görünür, kutular kilitlidir ve neden yazar.
- **Çakışmada işaretler ilk görülen değere göredir.** İki kez araya girilirse "önce" ilk okunandır. İlk işaretli alan görünür yere kayar; birden çoksa uyarı kaç alanın değiştiğini söyler (telefonda pencerenin çoğu ekran dışındadır). Pencerede işaret yoksa "görünen bir fark yok" denir, başka bilgiden söz edilmez: kişinin görmediği bir alan değişmiş olabilir, ya da biri değiştirip geri almıştır.
- **Çakışmadan sonra o alana yazma yetkisi kalkmışsa** kişinin yazdığı kutusunda durur; sunucu reddeder ve nedeni yazar.
- **Cevap kaybolduysa** önce aynı istek sorulur. Yapılmışsa ve kişi o arada başka şey yazmışsa kalanı aynı basışla, ikinci bir işlem olarak gider: Ctrl+Z ikisini ayrı ayrı döndürür. Arada başkası da yazmışsa kalan gönderilmez, gösterilir. Bu sırada eski değere dönmek de değişikliktir: gönderilmiş istek onu değiştirmiş olabilir.
- **Belirsizken pencere kapanırsa** iki şey ayrı söylenir: gönderilenin sonucu bilinmiyor; ondan sonra yazılan (eski değere dönmek ve okunamayan yazı da) kaydedilmedi. Pencereyi tarayıcı kendisi kapatırsa (arka arkaya beş Esc) pencere geri gelir, soru onun üstünde açılır; ekleme penceresinde de böyledir (eskiden soru altta kalır, "Vazgeç" çalışmazdı).
- **Kayıt silinmişse** yazılan kutularda okunur durur; "Vazgeç" yine sorar.
- **Yetki ya da tanım değişince pencere durur** (karar 0031 §6, 6b-1 adım 1; ekleme ve hücreden kayıt açma penceresinde de böyle). Tablo altından alınıp yeniden okunur; yazılan ve odak yerindedir. "Kaydet"e o sırada basılırsa istek tablo okununca gider. Form aynıysa kayıt bir kez yeniden okunur (`run.renew`): başkası değiştirdiyse yukarıdaki işaretler çıkar, kişiye kapandıysa pencere kilitlenir. Form değiştiyse ya da kapandıysa pencere kilitlenir: yalnız kişinin yazdıkları kopyalanabilir metin olarak kalır (`form/locked.ts`), okunmuş değerler, cümle, işaretler ve benzer kayıtlar kalkar. Kilit pencere kapanana kadar açılmaz.
- **Tarayıcının kapattığı pencere geri gelince** "Yazmaya dön" odağı ve imleci yazılan kutuya verir. Chrome kapanan pencerenin kutusunda imleci unutur; yalnız odak verilirse kutu seçili görünür ama harf almaz.
- **Sayfadan ayrılınca** (geri tuşu, modülün kişiye kapanması) istek yoldaysa silmedeki gibi **yolda** olan bir adım yazılır ("NDT-003 kaydediliyor…"), cevap gelince aynı adım kesinleşir ("NDT-003 kaydedildi."), kalkar ("… yazdıklarınız kaydedilmedi. “Değiştir” ile yeniden yazın.") ya da belirsiz kalır. Hiç gönderilmemiş yazı da "kaydedilmedi" diye söylenir. Yoldaki değişiklik çıkışta kaydedilmemiş sayılır ve sorulur.
- **Geri almanın sözü** iki değere kadar tek tek yazar ("RT: %30 → %20"), çoğunda ya da biri tabloda sütun değilse sayısını: "NDT-003, 3 değer".
- **Kaydolunca** durum satırı hücreye yazmadaki gibi "Kaydedildi 14:05" der; ayrı bir söz yoktur.

**Bilinen sınırlar**

- Tarayıcının geri tuşu pencerede yazılanı sormadan götürür; tabloya dönünce kaydedilmediği söylenir, yazılan geri gelmez. Ekleme penceresinde de böyledir ve orada söylenmez.
- Belirsiz kapatılan pencerenin isteği sonradan işlenir ve kişi aynı kaydı yeniden açmışsa, kendi eski yazdığı "bu kayıt değişti" diye gösterilir: hangisinin geldiği o anda bilinemez.
- Formda hiç adı geçmeyen alan `elsewhere` ile de söylenmez.

Testler: `form/over-record.test.ts`, `form/change-run.test.ts`, `form/change-random.test.ts` (uzun koşu `BIN_RUNS=2000`), `modules/table-changing.test.tsx`, `grid/write/write-store-changed.test.ts`; `undo-random` dizilerinde birkaç hücreyi birden değiştiren pencere, yolda bırakılmışı da; motorda `form-hidden.test.ts`; gerçek sunucuda `apps/api/src/records/change-window.db.test.ts`; tarayıcıda `e2e/tests/row-changing.spec.ts`. Yetki ya da tanım değişince: `modules/table-renewed.test.tsx`, `e2e/tests/window-renewed.spec.ts`.

**Süre** (gerçek Chrome, kendi kurulumu, 5.000 kaynak, 40 kural; dokuz ölçümün ortancası ve en uzunu): pencerenin dolması 45 ve 53 ms, kaydetme 67 ve 73 ms (sınır 500).

## Kural yazılınca "NDT oranı" sütunu dolar mı

**Evet. Kaynak seçimini de Faz 2'nin bütün kural motorunu da beklemez.** Sütun "bu kaynak hangi gruba girer, grubun oranı kaç" der; bunun için kaynağın alanları ve kural tablosu yeter. "Hangi 10 kaynak çekilecek" ve "grubun açığı kaç" sayım ister ve sırasında kalır.

| Yol                                     | Bedeli                                                                                                                                         |           |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **A. Arama kuralını öne almak (NK-4)**  | Bir sıkı parça: eşleşme, yazıcıya bağlanması, önizleme. Faz 2 motorunun ilk dilimidir, sonra atılmaz                                           | **Öneri** |
| B. Oranı saklamadan, okurken hesaplamak | En ucuzu. Ama Excel'den gelen ve elle yazılan oranla çelişir, süzülmez, geçmişi olmaz; kural değişince eski kaynakların oranı habersiz değişir | Hayır     |
| C. Faz 2'yi beklemek                    | Ek iş yok. Kural yazan kişi sonucunu Faz 2'ye kadar görmez                                                                                     |           |

**NK-4 ne yapar** (nasıl yaptığı, geri alma ve ölçütleri karar 0030'dadır; ayrıntıda o geçerlidir):

- Yalnız `lookup` ile bulduğu değeri yazan kuralları çalıştırır; koşul, adım ve engelleme kuralları Faz 2'de kalır. "Kurallar çalışıyor" bilgisi (`RUNS.rules`) bunun için ikiye ayrılır.
- **Yeni açılan ya da ölçütü değişen kaynakta** oran aynı işlemde yazılır (`by_engine`).
- **Kural eklenince, değişince, silinince** duran kaynaklar kendiliğinden değişmez, sorulur: "340 kaynağın NDT oranı değişecek. Uygulansın mı?" Soru, kural sayfasının üstünde duran bir şerittir; her kuralda ayrı sorulmaz. Uygulama tek işlemdir ve geri alınır.
- Elle ya da Excel'den yazılmış oranın (dolu oran, boş kural numarası) üstüne **yazılmaz**; önizleme onları ayrıca sayar.
- **VT'de boş numara tek başına "elle yazılmış" demek değildir.** Her yeni kaynak VT %100 ve boş numarayla doğar; öyle sayılsaydı VT kuralı hiçbir kaynağa uygulanmazdı. Ayrımı geçmiş yapar: varsayılanın yazdığı değer `by_engine` taşır, kişinin yazdığı taşımaz. Son yazanı motor olan ve numarası boş olan VT oranına kural yazabilir.
- **VT kuralı artık uymuyorsa** oran boşalmaz, varsayılanına (%100) döner ve `vt_rule` boşalır. Öteki yöntemlerde oran da numara da boşalır. Kişinin sildiği VT oranına, uyan kural yoksa %100 geri yazılmaz.
- **Kişi oranı değiştirince** kuralın numarasını aynı işlemde motor boşaltır (VT dahil), çünkü alan kişiye kapalıdır. Hücreye yazma (6-3), form ve Excel aynı yoldan geçer. Hangi numaranın hangi orana ait olduğunu `row` söyler; motorda alan adı yazılmaz.
- Önizlemedeki adet bütün projenin adedidir: yalnız kapsamı `all` olan role söylenir.
- **Sınır:** geri alma bugün 10.000 kayıttır (karar 0019 §4). Daha çok kaynağı değiştiren uygulama İş 8'in parçalı yolunu bekler; o güne kadar reddedilir.

**Bugün hazır paketler ne söylüyor:** `ndt_requirement` tam bu işi tarif eder: kaynak açılınca ve sınıfı, akışkanı, tipi değişince oranı yaz; toplu uygulanabilir. Eksik olan onu çalıştıran kod ve §4'teki eşleşmedir.

## Ölçütler

Her biri bir testle ve bir bozmayla kapanır.

| No  | Ölçüt                                                                                                                                                                                                         | Parça        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| N1  | Yeni projede kural tablosu boştur; hiçbir ekranda hazır kural ya da standart adı yoktur                                                                                                                       | NK-2         |
| N2  | Yalnız tip ve RT %10 yazılmış kural kaydolur, boş seçimler "Hepsi" görünür; hiç oranı olmayan kural pencereden kaydolmaz                                                                                      | NK-2         |
| N3  | Yazma yetkisi olmayana "Kural ekle" çıkmaz; doğrudan istek 403 alır                                                                                                                                           | NK-2         |
| N4  | Cümle, ölçütlerin her birleşiminde iki dilde doğru okunur; motor ve web kodunda NDT ya da kaynak sözü geçmez                                                                                                  | NK-2         |
| N5  | Çift basış ikinci kural açmaz; iki kural aynı numarayı almaz                                                                                                                                                  | NK-2         |
| N6  | Boş ölçüt herkese uyar; kaynakta boş olan, dolu ölçüte uymaz; aralığın iki ucu dahildir; LET'te branşın çapına bakılır                                                                                        | NK-4         |
| N7  | Her yöntemin yükseği geçer, grup numarası onu veren kuraldır; boş oran başkasını ezmez, 0 bir orandır                                                                                                         | NK-4         |
| N8  | Elle yazılmış oran değişmez, VT'de de; varsayılan VT oranı elle yazılmış sayılmaz; kişi oranı değiştirince kural numarası boşalır; uygulama tek işlemdir, geri alınınca oran ve kural numarası birlikte döner | NK-4         |
| N9  | Dar kapsamlı rol, uygulamadan öteki firmanın kaynak sayısını öğrenemez                                                                                                                                        | NK-4         |
| N10 | Kişiye kapalı alanın yolu ve adı form cevabında hiçbir yerde geçmez: bölümlerde, `ranges` ve `oneOf` içinde yoktur; cümle böyle bir alanı söyleyebiliyorsa sunucu `sentence: null` gönderir                   | NK-2, sunucu |

## Cevaplanan sorular

Proje sahibi taslak resimlere baktı ve 23 Aralık 2026'da "şu an için uygun" dedi. Açık soru kalmadı.

24 Aralık 2026, proje sahibi: NDT request numarası `NDTR-00001` diye yazılır (kural numarası `NDT-001` ile karışmasın); LET kaynağında branş çapı yeter, ikinci çap alanı yoktur.

1. **Kural satırı resimdeki gibidir:** solda hangi kaynaklar, sağda VT, MT/PT, RT, UT ve PAUT oranları yan yana. Öteki yol her yöntem için ayrı satırdı; aynı ölçütler tekrar tekrar yazılırdı.
2. **Ölçütler:** weld type, diameter, wall thickness, piping class, fluid. 84. kararda anılan hizmet sınıfı ve malzeme hazır kurallarla gelir; o güne kadar piping class aynı işi görür.

## Vazgeçilen seçenekler

| Seçenek                                         | Neden değil                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Yöntem başına bir satır                         | Aynı ölçütler beş kez yazılır; biri değişince ötekiler unutulur                                                |
| Elle yazılan kurala onay adımı                  | Yazan zaten yetkili kişidir; istenen sadelikti                                                                 |
| Basınç sınıfı ölçütü                            | Araştırılan üç standartta oranı belirlemiyor; proje sahibi de zorunlu görmedi                                  |
| Aralıkta alt ucu hariç tutmak                   | "2 inç ve üstü" yazılamazdı                                                                                    |
| Düşük oranı ya da ayrıntılı kuralı üstün tutmak | Yazılmış yüksek oran sessizce delinirdi. Bedeli: genelin altına inen istisna yazılamaz, genel kural daraltılır |

## Sonraya: standartlardan hazır kurallar

Şimdi yapılmaz; proje sahibi isteyince ele alınır. Aşağısı o gün için saklanan araştırma ve tasarımdır. **Bugünkü iş bunu engellemez:** hazır kural da aynı tablonun olağan bir satırı olacak; `preset_item`, `reviewed`, `service_class` ve `material_band` alanları sonradan eklenir.

O gün yeniden ele alınacaklar:

- **Kurulu projeler** yeni pakete geçemediği için hazır kuralları ve iki yeni ölçütü kendiliğinden almaz. Paket yükseltme yolu ya da İş 6b gerekir.
- Aşağıdaki satırlar yöntem başına yazılıdır; yeni satır biçiminde (oranlar yan yana) birleştirilir.
- Aralığın alt ucu artık dahildir: "19 mm'den kalın" 19,01 diye yazılır.

### Oranı ne belirler

**Flanş basınç sınıfı (150, 300, 600) üç standartta da NDT oranını belirlemez.**

| Standart   | Oranı belirleyen                                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ASME B31.3 | **Akışkan hizmeti sınıfı.** Sınıfı akışkanın tehlikesi, basınç ve sıcaklık sınırları ve işletmecinin kararı verir. Basınç sınıfı tek yerde geçer: Class 2500 değerini aşan basınç "yüksek basınç" sayılabilir |
| ASME B31.1 | **Tasarım sıcaklığı ve basıncı**, sonra çap ve et kalınlığı                                                                                                                                                   |
| EN 13480-5 | **Boru kategorisi (I, II, III) ve malzeme grubu**, sonra kaynak tipi ve et kalınlığı. Kategoriyi akışkan grubu, basınç ve çap verir                                                                           |

Bu yüzden basınç sınıfı kural ölçütü **olmaz**. Boru sınıfının kodu onu çoğu projede zaten taşır; isteyen firma sütunu İş 6b ile ekler.

### Araştırmanın sonucu

"Hacimsel" RT ya da UT, "yüzey" MT ya da PT demektir (programda tek yöntem, "MT/PT": karar 0022 §7). Güven: **A** birbirinden bağımsız güçlü kaynaklar aynı şeyi söylüyor; **B** en az iki ikincil kaynak aynı şeyi söylüyor; **C** çelişiyor ya da tek kaynak. **C kalıba girmez**, "standarttan bakılacak" listesinde kalır.

**ASME B31.3** (kaynaklar 2022 baskısını anlatıyor; 2024 baskısı da yayımlandı)

| Madde   | Hizmet sınıfı                  | Kaynak tipi        | Muayene                   | Oran           | Güven |
| ------- | ------------------------------ | ------------------ | ------------------------- | -------------- | ----- |
| 341.4.1 | Olağan (Normal)                | Alın, oluk         | Hacimsel                  | %5             | A     |
| 341.4.1 | Olağan                         | Ötekiler           | Ek NDT yok, gözle muayene | %0             | A     |
| 341.4.2 | D sınıfı                       | Hepsi              | Ek NDT yok, gözle muayene | %0             | A     |
| 341.4.3 | Ağır çevrimli                  | Alın, oluk         | Hacimsel                  | %100           | A     |
| 341.4.3 | Ağır çevrimli                  | Soket, branş       | Yüzey                     | %100           | B     |
| K341.4  | Yüksek basınç                  | Alın, oluk         | Hacimsel                  | %100           | B     |
| M341.4  | M sınıfı (çok zehirli)         | Alın, oluk, branş  | Hacimsel                  | %20 ya da %100 | **C** |
| 341.4.3 | Ağır çevrimli                  | Köşe               | Yüzey                     | %100           | **C** |
| K341.4  | Yüksek basınç                  | Soket, köşe, branş | Yüzey                     | %100           | **C** |
| 341.4.4 | Yüksek sıcaklık (P-No. 4 ve 5) | Soket, branş       | Yüzey                     | %100           | **C** |

M sınıfında maddeyi numarasıyla anan üç kaynak %20, B31.3 ile EN'i karşılaştıran rapor ve bir rehber %100 diyor. %20 daha olası görünüyor, ama doğrulanmadı.

**ASME B31.1**, Tablo 136.4 (yeni baskılarda 136.4.1-1). Ayrıntılı kaynak 2007 baskısını anlatıyor ve yeni baskıların aynı olduğunu söylüyor; 2014 ve 2016 alıntıları uyuyor.

| İşletme                                       | Kaynak tipi       | Çap ve kalınlık                       | Muayene                   | Oran | Güven |
| --------------------------------------------- | ----------------- | ------------------------------------- | ------------------------- | ---- | ----- |
| 750°F (399°C) üstü, her basınç                | Alın, oluk        | 2 inçten büyük                        | Hacimsel                  | %100 | A     |
| 750°F üstü                                    | Soket, köşe       | Hepsi                                 | Yüzey                     | %100 | B     |
| 750°F üstü                                    | Branş             | 4 inç ve altı                         | Yüzey                     | %100 | B     |
| 350 ile 750°F arası ve 1025 psi (71 bar) üstü | Alın, oluk        | 2 inçten büyük **ve** 19 mm'den kalın | Hacimsel                  | %100 | B     |
| 350 ile 750°F arası ve 1025 psi üstü          | Alın, oluk, branş | 19 mm ve altı                         | Ek NDT yok                | %0   | B     |
| 350 ile 750°F arası ve 1025 psi üstü          | Soket, köşe       | Hepsi                                 | Ek NDT yok                | %0   | B     |
| Öteki koşullar                                | Hepsi             | Hepsi                                 | Ek NDT yok, gözle muayene | %0   | A     |
| 750°F üstü                                    | Alın              | 2 inç ve altı                         | Yüzey                     | %100 | **C** |
| 750°F üstü                                    | Branş             | 4 inçten büyük                        | Hacimsel                  | %100 | **C** |
| 350 ile 750°F arası ve 1025 psi üstü          | Branş             | 19 mm'den kalın                       | Hacimsel ya da yüzey      | %100 | **C** |

Orta aralıkta kalınlık sınırı için iki sayı dolaşıyor: baskı yılını yazan kaynaklar 19 mm (3/4 inç), baskı yazmayan ve eski olanlar 1 1/8 inç. Yeni ve daha sıkı olan 19 mm alındı.

**EN 13480-5:2024**, Tablo 8.2-1. Bu bölüm en güçlüsüdür: tablo, yayımlanmış bir bildiride kaynağıyla gösteriliyor ve standardın bakım grubunun resmî cevaplarıyla uyuşuyor. Aralık 2025'te bir değişikliği (A1) yayımlandı; tabloya dokunup dokunmadığı bilinmiyor. Gözle muayene her kaynakta %100'dür.

Malzeme grupları (CEN ISO/TR 15608) üç kümeye ayrılır: **1** = 1.1, 1.2, 8.1; **2** = 1.3 ile 1.5, 2.x, 4.x, 5.1, 5.2, 8.2, 8.3, 9.x, 10.x; **3** = 3.x, 5.3, 5.4, 6.x, 7.x.

| Küme | Kategori   | Kaynak tipi        | Koşul                     | Muayene    | Oran | Güven |
| ---- | ---------- | ------------------ | ------------------------- | ---------- | ---- | ----- |
| 1    | I, II      | Çevre alın         |                           | Hacimsel   | %5   | A     |
| 1    | III        | Çevre alın         |                           | Hacimsel   | %10  | A     |
| 1    | I, II      | Soket, köşe, branş |                           | Ek NDT yok | %0   | A     |
| 1    | III        | Soket, köşe, branş |                           | Yüzey      | %10  | A     |
| 2    | I, II, III | Çevre alın         |                           | Hacimsel   | %10  | A     |
| 2    | I, II, III | Çevre alın         | 30 mm ve altı             | Yüzey      | %5   | A     |
| 2    | I, II, III | Çevre alın         | 30 mm üstü                | Yüzey      | %10  | A     |
| 2    | III        | Branş              |                           | Yüzey      | %10  | A     |
| 2    | III        | Soket, köşe        |                           | Yüzey      | %25  | A     |
| 1, 2 | III        | Branş              | 100 DN üstü ve 15 mm üstü | Hacimsel   | %10  | A     |
| 3    | I, II, III | Çevre alın         |                           | Hacimsel   | %25  | A     |
| 3    | I          | Çevre alın         | 30 mm ve altı             | Yüzey      | %10  | A     |
| 3    | I          | Çevre alın         | 30 mm üstü                | Yüzey      | %25  | A     |
| 3    | II         | Çevre alın         |                           | Yüzey      | %25  | A     |
| 3    | I, II      | Soket, köşe, branş |                           | Yüzey      | %25  | A     |
| 3    | III        | Hepsi              |                           | Yüzey      | %100 | A     |
| 3    | I, II      | Branş              | 100 DN üstü ve 15 mm üstü | Hacimsel   | %25  | A     |
| 3    | III        | Branş              | 100 DN üstü ve 15 mm üstü | Hacimsel   | %100 | A     |

Tabloda olup kalıba girmeyenler, nedeniyle "bakılacak" listesinde durur:

- Küme 2, kategori I ve II, branş, soket ve köşe: %10 yüzey muayenesi yalnız **ısıl işlem yapılmışsa** istenir. Kural ölçütlerinde ısıl işlem yoktur.
- Sürünme ya da yorulmanın belirlediği hatlar ile havayla test edilenler için daha yüksek oranlar vardır (örneğin küme 1 çevre alında %5 yerine %10, küme 3 kategori III'te %100).
- Sızdırmazlık (seal) kaynağının ayrı oranı vardır; programda böyle bir kaynak tipi yoktur.
- Boyuna dikişler başka maddededir ve araştırılmadı; hat kaynaklarının listesinde çoğu kez yer almaz.

**Denendi:** kalıba giren 31 satır, her sınıf, küme, kaynak tipi, çap ve kalınlık birleşiminde küçük bir betikle karşılaştırıldı: aynı yöntemde iki satırın birden uyduğu yer yoktur. Hiçbir satırın uymadığı yerler "bakılacak" satırlarının karşılığıdır; bir de B31.1 orta aralığında 2 inç ve altı, 19 mm'den kalın alın kaynağı vardır (sahada seyrek).

**Başka EN standartları** (gaz şebekesi, bölgesel ısıtma gibi) araştırılmadı. Endüstriyel boruda B31.3 ve B31.1'in karşılığı EN 13480'dir.

**Kaynaklar**

- B31.3 (2022) ile EN 13480 (2017) karşılaştırma raporu, ABD Enerji Bakanlığı sitesinde: <https://www.energy.gov/sites/default/files/2024-08/Report%20-%20EN%2013480,%20ASME%20B31%20Comparison%20-%2021%20A.pdf>
- EN 13480-5:2024 tablosunu gösteren bildiri: <https://arxiv.org/pdf/2601.05880>
- EN 13480 bakım grubunun cevapları (CEN/TC 267/WG 8, Kasım 2017): <https://unm.fr/wp-content/uploads/2022/10/1748_FICHIER_0.pdf>
- B31.3 rehberleri: <https://atlantisndt.com/blog/asme-b31-3-process-piping-requirements>, <https://www.weldfabworld.com/asme-b31-3-process-piping/>, <https://groups.google.com/g/materials-welding/c/Xwke563t09E>, <https://industrialmonitordirect.com/blogs/knowledgebase/asme-b313-category-m-20-weld-examination-requirements-explained>
- B31.1 rehberleri: <https://atlantisndt.com/blog/asme-b31-1-power-piping-ndt-requirements>, <https://industrialmonitordirect.com/blogs/knowledgebase/asme-b311-socket-weld-nde-requirements-rt-vs-ptmtvt>, <https://www.steamforum.com/steamforum_tree.asp?master=5550>, <https://craftiq.org/code-library/asme-b31-1-power-piping-para-136-4-table-136-4>
- D sınıfı ve yüksek basınç tanımı: <https://ispe.org/index.php/glossary/f?page=7>

İnternette standartların izinsiz tam kopyaları da var; onlar açılmadı.

### Ölçüt olarak eklenecek iki alan

Standartların baktığı sıcaklık, basınç, akışkan tehlikesi ve boru kategorisi tek ölçütte toplanır: **hizmet sınıfı** (`service_class`); EN için ayrıca **malzeme kümesi** (`material_band`). İkisi de kaynakta ve kuralda yeni alandır.

- Hizmet sınıfının seçenekleri: B31.3 Olağan, D, M, Ağır çevrimli, Yüksek basınç, Yüksek sıcaklık; B31.1 "750°F üstü", "350 ile 750°F arası ve 1025 psi üstü", "Öteki"; EN 13480 Kategori I, II, III. Firma listeyi değiştirir.
- Kaynağın tek hizmet sınıfı vardır, bu yüzden iki standardın kuralı aynı kaynağa birden uymaz.
- NDT ve muayene firmaları için iki alanın görünürlüğü boru sınıfınınkiyle aynıdır.

### Kalıp tanımda veridir

Motorda standart adı, "NDT" ya da "kural" sözü geçmez. Bir kayıt türü **hazır kayıt takımı** taşıyabilir:

```json
"ndt_rule": {
  "presets": { "source_field": "preset_item", "review_field": "reviewed" }
},

"record_presets": {
  "asme_b31_3_2022": {
    "record_type": "ndt_rule",
    "label": { "tr": "ASME B31.3 (2022)" },
    "note": { "tr": "Başlangıç içindir; projenin şartnamesi önce gelir." },
    "items": [
      { "id": "normal_butt",
        "values": { "service_classes": ["b313_normal"], "weld_types": ["bw", "gw"],
                    "method": "rt", "percent": 5,
                    "note": "ASME B31.3-2022, 341.4.1" } }
    ],
    "open_points": [
      { "tr": "M sınıfı (M341.4): kaynaklar %20 ve %100 diyor. Standarttan bakıp kural ekleyin." }
    ]
  }
}
```

- **Yöntem sorulmaz.** Standartların "RT ya da UT" sözü programın varsayılanıyla aynıdır: RT, UT ve PAUT birbirinin yerine geçer (karar 0022 §7). Hacimsel satırlar RT olarak yazılır, hangisi yapılırsa gereği karşılar. Yerine geçmeyi kapatan ve UT ya da PAUT isteyen proje satırın yöntemini sayfada değiştirir. MT/PT zaten tek yöntemdir.
- **VT satırı kalıpta yoktur:** kaynağın VT oranı %100 varsayılanla gelir. Daha azını isteyen proje sayfaya bir VT kuralı ekler.
- **`open_points`** eklenmeyen satırlardır: pencerede ve kural sayfasında "standarttan bakılacak" diye görünür. Oran uydurulmaz, %0 da yazılmaz: karşılığı olmayan kaynak "Kuralı olmayan kaynaklar" süzgecinde kalır.
- Aynı nedenle %0 satırları yalnız standardın ek NDT istemediği doğrulanmış yerlerde vardır. %0 "muayene istenmiyor", boş "kural yok" demektir.
- Baskı yılı kimliğin parçasıdır. Yeni baskı **yeni bir kalıptır**; eskisi kalır, kurulu projede hiçbir kural kendiliğinden değişmez.
- Doğrulayıcı kalıptaki her değeri türün alanlarına göre denetler: seçenek var, sayı sınırda, zorunlu alan dolu, `id` tek.

### Kalıptan ekleme

"NDT kuralları" sayfasında **"Kalıptan ekle"**: standart seçilir, eklenecek satırlar işaretli olarak listelenir, kişi istemediğinin işaretini kaldırır, "Ekle" der.

- Satırlar **olağan kayıtlardır.** Sonra hücrede değiştirilir, silinir, geri getirilir, yenisi elle eklenir; hiçbiri kilitli değildir.
- Ekleme olağan yazıcıdan geçer (`POST /records/:type/presets/:id/apply`): `create` yetkisi, aynı alan denetimleri, kalıp için ayrıcalık yok. Bütün satırlar **tek işlemdir** ve tek adımda geri alınır; biri hatalıysa hiçbiri yazılmaz. `requestId` ile çift basış ikinci takımı eklemez.
- **İki standart birlikte eklenebilir** (aynı projede hem B31.1 hem B31.3 hattı olur): sınıfları ayrı olduğu için çakışmazlar.
- **Var olan kurallarla:**

| Durum                                                  | Ne olur                                                                                                     |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Aynı kalıp satırı projede duruyor                      | İşaretsiz gelir, "zaten var" yazar; ikinci kez eklenmez                                                     |
| Kişi onu değiştirmiş                                   | İşaretsiz gelir, "değiştirmişsiniz: %5 yerine %10" yazar. Seçerse **yalnız o satır** kalıptaki haline döner |
| Kişi onu silmiş                                        | İşaretsiz gelir, "silmişsiniz" yazar                                                                        |
| Ölçütleri ve yöntemi aynı, elle yazılmış bir kural var | İşaretli gelir ama uyarır: ikisi de uyar, yüksek oran geçer                                                 |

- **Satırın kökeni görünür.** `preset_item` alanını motor yazar, kimse değiştiremez. Sayfada üç hal: "ASME B31.3 (2022)", "ASME B31.3 (2022), değiştirildi", "Firmanın kuralı". "Değiştirildi" saklanmaz; satır, tanımdaki kalıpla karşılaştırılarak bulunur. Kopyalanan satır firmanın kuralıdır.

### Sorumluluk

- Proje şartnamesi standardın önüne geçer; standart alt sınırdır. Kalıp **başlangıçtır, onay değildir.**
- Pencerede ve sayfanın üstünde kısa cümle: "Bu oranlar başlangıç içindir. Projenizin şartnamesi ve standardın geçerli baskısı önce gelir; her satırı gözden geçirin."
- **"Gözden geçirildi" işareti.** Kural sayfasını değiştirebilen kişi satırı işaretler; kim ve ne zaman geçmişten okunur. Kalıptan gelen satır işaretsiz gelir. Satırın başka bir alanı değişince motor işareti **kaldırır**: eski onay yeni orana geçmez.
- **Onaylanmamış kural uygulanmaz** (proje sahibi, 23 Aralık 2026). Kaynağa uyan ve onayda bekleyen bir kural varsa o yöntemin NDT oranı **boş** kalır, yanında "Kural onay bekliyor" yazar.
- **Bekleyen kural atlanıp ötekine geçilmez.** Aynı kaynağa onaylı bir genel kural da uysa onun oranı yazılmaz: bekleyen kural daha yüksek oran istiyor olabilir ve program sessizce düşük oran göstermiş olurdu.
- **Onay unutulmasın:** sayfanın üstünde "12 kural onay bekliyor, 340 kaynağın oranı boş" yazar; kişi satırları süzer, birden çoğunu seçip tek seferde onaylar.
- Onaylı kural sonradan değişirse işaret kalkar ve yeni oran onaya kadar uygulanmaz. Daha önce uygulanmış oranlar silinmez; ne olacağını Faz 2'nin uygulama adımı söyler.

### Hazır kuralların ölçütleri

"4-1c-e" ve "6-7" yazan yerler o günkü parçaların eski adlarıdır.

| No  | Ölçüt                                                                                                                                                                       | Parça  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| K1  | Kalıptan ekleme `create` yetkisi ister; yetkisi olmayan 403 alır ve kalıbın içeriğini de görmez                                                                             | 6-7    |
| K2  | Kalıp satırı elle eklenen satırla aynı denetimlerden geçer; `editable_by` ve gizli alan atlanmaz                                                                            | 6-7    |
| K3  | Ekleme tek işlemdir: biri hatalıysa hiçbiri yazılmaz; tek adımda bütünüyle geri alınır; çift basış ikinci takım eklemez                                                     | 6-7    |
| K4  | `preset_item` istekte yazılamaz: tekli, toplu, içe aktarma, kopyalama                                                                                                       | 6-7    |
| K5  | "Gözden geçirildi" satır değişince kalkar; geri almada değer ile işaret birlikte döner; yetkisiz kişi işaretleyemez                                                         | 6-7    |
| K5a | Onaylanmamış kural hiçbir kaynağa oran vermez; ona uyan kaynakta onaylı genel kuralın oranı da yazılmaz, "Kural onay bekliyor" görünür                                      | Faz 2  |
| K6  | "Kalıptaki haline döndür" yalnız seçilen satırı değiştirir                                                                                                                  | 6-7    |
| K7  | Yeni paket sürümü ya da yeni baskı kurulu projedeki hiçbir kuralı değiştirmez                                                                                               | 4-1c-e |
| K8  | Kalıpların her satırı bu karardaki tabloyla elle karşılaştırılır (standart, ölçüt, yöntem, oran); güveni C olan hiçbir oran kalıpta yoktur ve hepsi `open_points` içindedir | 4-1c-e |
| K9  | Aynı kaynağa uyan iki kalıp satırı yoktur (yöntem başına), her sınıf, küme, tip, çap ve kalınlık birleşiminde                                                               | 4-1c-e |
| K10 | Motor kodunda standart adı, "ndt" ya da "rule" geçmez; uydurma türle çalışır                                                                                                | 6-7    |

### O gün sorulacak

1. **Aşağıdakilere elinizdeki standarttan bakabilir misiniz?** Bakılana kadar kalıpta yoktur, programda "standarttan bakılacak" diye durur.
   - B31.3 M sınıfı: %20 mi, %100 mü (M341.4)?
   - B31.1, 750°F üstü: 2 inç ve altı alın kaynağı ile 4 inçten büyük branş (Tablo 136.4).
   - B31.1 orta aralık: 19 mm'den kalın branş; alın kaynağında sınırın 19 mm olduğu.
   - Projelerinizde hangi baskı yılları geçerli?

### Orada vazgeçilenler

| Seçenek                                                  | Neden değil                                                                                                |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Tasarım sıcaklığı ve basıncını ayrı ölçüt yapmak         | Kaynak başına iki sayı daha girilirdi; satır bir bakışta okunmazdı. Mühendis hattın sınıfını zaten seçiyor |
| Basınç sınıfını ölçüt yapmak                             | Hiçbir standartta oranı belirlemiyor                                                                       |
| Kalıbı proje kurulurken kendiliğinden eklemek            | Kişi görmeden oran girmiş olurdu; yanlış standartla başlayan projede silmek gerekirdi                      |
| Kalıptan gelen satırı kilitlemek                         | Proje sahibi tersini istedi: silinir, değiştirilir                                                         |
| Doğrulanamayan satıra düşük ya da yüksek bir oran koymak | Programın yazdığı sayı standart sanılır                                                                    |
| Kalıbı Excel dosyası olarak vermek                       | Köken, yeniden ekleme ve geri alma kaybolurdu                                                              |

### Orada bilinen sınırlar

- Oranlar ikincil kaynaklardan derlendi; B31.1 ve B31.3 bölümü standardın kendisiyle karşılaştırılmadı.
- Kaynakçı başına en az bir örnek alınması, ret çıkınca iki ek kaynak çekilmesi gibi örnekleme koşulları kuralda yoktur. Her iki standart ailesinde de vardır; ayrı bir iştir.
- Hizmet sınıfı kaynakta boşsa hiçbir kalıp satırı uymaz; kaynak "Kuralı olmayan" listesinde çıkar.
