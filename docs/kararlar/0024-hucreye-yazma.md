# 0024: Hücreye yazma ve yeni kayıt

Durum: **taslak, tasarım denetimi ve proje sahibinin cevapları bekleniyor** (23 Aralık 2026). İş 6, parça 6-3 (`docs/05`, karar 0021 "Parçalar"). Kod yok.

## Bağlam

Kayıt tablosu (karar 0021) satırları gösterir. Bu karar tabloya yazmayı tarif eder: var olan hücreyi değiştirmek ve yeni kayıt açmak. `docs/02`, mevcut sitenin en büyük eksiğinin toplu veri girişi olduğunu söyler: en çok zaman tek tek girişte harcanıyor. Ölçü bu yüzden Excel'dir: orada elin alıştığı her tuş burada aynı işi yapmalı.

Sunucu tarafı karar 0019'dadır (rota 4 ile 10, sürüm, `requestId`, hata kodları) ve burada yinelenmez. Toplu yapıştırma, doldurma ve aralık seçimi 6-5'te, geri alma (Ctrl+Z) 6-4'te, tamir satırı 6c'dedir (karar 0022).

**Dosyalarda bulunan ve tasarımı belirleyen üç şey:**

1. **Damga numarasıyla kaynakçı bulunamıyor.** Weld log'un kaynakçı sütunları `welders[0].welder_no` yazar (paket 1.3.0): hücrede görünen, bağlı kaydın bir alanıdır. Kaynakçının **anahtarı** ise otomatik sicil numarasıdır (`WLD-0001`). Seçenek rotası metni yalnız anahtarla eşler (karar 0019 §1): "K-014" yazan kişi bugünkü tasarımla "yok" cevabını alırdı. §3 bunu kapatır.
2. **Tarayıcı, alanın kurallarını bilmiyor.** `viewDefinition` sütunun adını ve tipini verir; zorunlu mu, kaç ondalık, yazılabilir mi demez. Ham tanım da gönderilmez (karar 0014 §9). §7 bunu kapatır.
3. **Kaynak giren herkes izometri açamaz.** Hazır rollerde kaynağı proje yöneticisi, kalite mühendisi, inspektör ve inşaat mühendisi açar; izometri ve spool'u yalnız ilki ile sonuncusu. Olmayan izometriyi kendiliğinden açmak bu yüzden olmaz (§5).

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

- **Tab dizisi.** Tab'larla sağa gidilip Enter'a basılınca imleç, dizinin başladığı sütunda bir alt satıra iner (Excel'in davranışı). Elli satırın aynı dört sütununu doldurmak böylece fare istemez.
- **Klavye tabloda hapsolmaz.** Tab yalnız yazma sürerken hücre değiştirir; Esc gezmeye döndürür, sonraki Tab tablodan çıkar (karar 0021 §5'in kuralı).
- Tab kilitli hücreleri atlar; gezerken oklar hiçbirini atlamaz (kilitli hücre de okunur).
- Başka yere tıklamak yazar (Excel). Pencere ya da sekme değiştirmek yazmaz: hücre açık kalır.
- **Enter artık düzeltmeyi açar.** Karar 0021 §5 Enter'ı bağlı kaydı açmak için de yazmıştı. Yazılabilen hücrede bağlı kayıt Ctrl+Enter ya da hücredeki küçük okla, yazılamayanda Enter ile açılır (İş 7 gelince).
- "Kaydet" düğmesi yoktur; bilgisayarda hücreden çıkmak yazmaktır.

**Yazılan, kaydındır; yerin değil.** Açık kutu, yazılmakta olan metin ve kaydedilmeyi bekleyen değer **kayıt kimliği ve sütun yoluyla** tutulur. Etkin satır zaten kimlikle anahtarlıdır ve pencereden çıksa da çizilir (6-1b); araya satır girince, tablo yenilenince ya da kaydırılınca yazı aynı kayıtta kalır.

**Telefon ve tablet.** Dokunmatikte küçük hücrenin içine yazılmaz: etkin hücreye ikinci dokunuş ekranın altından bir **bölme** açar (taslak 4). Üstünde kaydın numarası ve sütunun tam adı ("W07 · Kök, 1. kaynakçı"), büyük bir kutu, altında seçenekler, önceki ve sonraki hücre okları, "Vazgeç" ve "Kaydet". Kutunun yazısı 16 pikseldir (küçüğünde iPhone sayfayı büyütür), sayıda sayı klavyesi açılır. Aynı düzenleyiciyi kullanır, ikinci bir kod yolu yoktur.

### 2. Tip başına giriş

Metinden değere çeviren tek bir saf işlev vardır: `readCell(metin, sütun, dil, bugün)`. Üç cevap verir: **değer**, **aranacak** (bağ, taraf, kişi) ya da **hata kodu**. 6-5'in yapıştırması da onu kullanır; ikinci bir okuyucu yazılmaz. Değer sonra motorun kendi denetiminden (`checkValue`, `libs/engine/src/records/model/`) geçer; web onu motorun saf parçasından alır, kural iki kez yazılmaz.

| Tip | Yazılan | Kurallar |
| --- | --- | --- |
| Metin | Olduğu gibi | Kırpma ve yasak karakterler motorundur |
| Uzun metin | Hücrenin üstünde açılan geniş kutu | Alt+Enter satır atlar |
| Sayı | `7,11` ve `7.11` ikisi de aynıdır | **Tek ayraç her zaman ondalıktır:** `1.250` bin iki yüz elli değil 1,25'tir. Binlik ayraç yalnız iki ayraç birlikteyse ya da aynı ayraç birden çok kez geçiyorsa anlaşılır (`1.234,5`; `1.234.567`). Birimi yazmak serbesttir (`6 in`, `6"`, `%10`) |
| Kesir (birimi `in` olan sayı) | `3/4`, `1 1/2`, `1-1/2` | 0,75 ve 1,5 olur. Ondalık sınırını aşan (`3/8` = 0,375, sınır 2) reddedilir ve söylenir (soru 5) |
| Tarih | `23.12.2026`, `23/12/26`, `23.12`, `23122026`, `2026-12-23` | Gün her zaman öndedir, iki dilde de. Yıl yazılmazsa **bugüne en yakın** olanı alınır: ocakta yazılan `30.12` geçen yılındır, aralıkta yazılan `15.01` gelecek yılındır. "Bugün" projenin günüdür |
| Seçim | Yazdıkça süzülen liste; kısaltma ya da ad (`bw`, `alın`) | Listede vurgulu olan Enter ya da Tab ile yazılır. Pasif seçenek çıkmaz, hücrede duran pasif değer kalır. Çoklu seçimde kutular |
| Evet / hayır | Aynı liste | `e`, `h`, `1`, `0` |
| Bağ, taraf, kişi | §3 | |
| Aralık | `1-5`, `1 ile 5` | |
| Çoklu bağ (sırasız) | Kutuda seçilenler ve arama | 20'den çok bağı ya da ek alanı olan hücre burada düzenlenmez, kaydın kendi ekranındadır (İş 7). `replace` değil `add` ve `remove` gönderilir |
| Dosya, fotoğraf | Yazılamaz | Durum satırı: "Dosya yükleme henüz yok" |

- Okunan değer hemen kendi biçimiyle görünür (`1.250` yazılınca hücrede "1,25 mm" durur): yanlış okuma gözden kaçmaz.
- Sayı, tarih, seçim ve bağda yalnız `-` yazmak "Boşaltmak için Delete" iletisi verir, sessizce silmez.
- Zorunlu hücre boşaltılamaz (`required`).

### 3. Bağ hücresi ve damga numarası

**Tanıma üç küçük özellik eklenir** (şema, iki doğrulayıcı, `docs/03`, paketler; motor "kaynakçı" sözünü bilmez):

```json
"welder":  { "find_by": ["welder_no"], "describe": ["name", "company", "status"] },
"welders": { "type": "link", "to": "welder", "expects": { "field": "status", "is": "active" } }
```

| Özellik | Anlamı |
| --- | --- |
| `find_by` (tür) | Kaydın, anahtarından başka hangi metin alanlarıyla arandığı. Benzersiz olması gerekmez |
| `describe` (tür) | Seçenek listesinde numaranın yanında yazılanlar. En çok üç alan |
| `expects` (bağ alanı) | Beklenen hedefin koşulu (bugünkü koşul dili). Sağlamayan hedef listede altta, ayrı başlıkta durur ve yazılınca uyarı verir |

**Hangi sütun hangi bağı yazar:** `alan.x` ya da `alan[i].x` sütunu, `x` hedef türün `find_by` listesindeyse o bağın **yazılabilen** hücresidir. Öteki noktalı sütunlar (`iso.revision`) yalnız okunur. Hücreye yazılan numara değil, kaynakçının kendisidir: numarası sonradan düzeltilirse bütün kaynaklarda düzelir.

**Yazarken** (taslak 1): 200 ms durunca `options` istenir; eski aramanın cevabı atılır. Liste önce beklenenleri, sonra "Uygun görünmeyenler"i gösterir; her satırda numara, ad, firma ve durum etiketi vardır. `describe` alanı kişiye kapalıysa satırda yoktur.

**Listeyi beklemeden Enter'a basmak serbesttir.** Kişi "K-014" yazıp geçer; hücrede yazdığı metin durur, arkada `resolve` sorulur:

| Bulunan | Ne olur |
| --- | --- |
| Tek kayıt, beklenen | Yazılır |
| Tek kayıt, beklenmeyen (ayrılmış, aday) | Yazılır, hücrede kahverengi köşe: "K-011: Ayrıldı" (soru 3) |
| Yok | Hücre hatalı: "Bu numarada kaynakçı yok ya da size açık değil." Görünmeyen ile olmayan aynı cevabı alır |
| Birden çok (iki firmada K-014) | Program seçmez. Kişi hâlâ hücredeyse liste açılır; geçtiyse hücre "2 kaynakçı var, seçin" diye bekler (soru 2) |

- **Yetkinlik (yeterlilik belgesi, WPS'e uygunluk) burada denetlenmez.** O kurallar tanımda vardır ve muayeneye gönderirken çalışır; adımlar ve kurallar Faz 2'dedir. Ekran "yetkin" demez, yalnız çalışma durumunu gösterir.
- `find_by` araması yalnız o alan kişiye görünüyorsa yapılır; yoksa "bu numarada biri var" bilgisi sızardı.
- **Satırın öteki bağı süzer:** spool listesi, satırdaki izometrinin spool'larını getirir. Motor bunu tanımdan bilir: hedefin anahtarı, satırda duran bir bağla aynı türe giden bağla başlıyordur (karar 0019 §3, yinelenen baş). İstek `with` taşır; bugün yalnız `resolve` içindedir, listeye de eklenir.
- **İzometrisi değişen satırda spool eski izometride kalırsa** ekran sorar: "SP-01, ISO-1001'indir. Spool boşaltılsın mı?" (Boşalt / Vazgeç). İkisi tek istekte yazılır. Karar 0019'da bu uyumsuzluğu reddeden bir kural yoktur; sessiz bırakılırsa kaynak iki izometride birden görünürdü.
- **Kapalı sıra** (`hiddenSlots`): kişinin görmediği bir kaynakçı duruyordur; hücre "Kapalı" yazar ve kilitlidir. Üstüne yazılsaydı görmediği bilgiyi silerdi.

**WPS'in sahibi.** Sahip sütunu boş gelir. Ana yüklenici seçilince liste "Bu belgeyi bütün taşeronlar görecek" yazar; var olan belgenin sahibi ona çevrilirken onay istenir (karar 0020 §3, `docs/05`). Ekran bunu tanımdaki `party_access.shared` yazımından öğrenir (`write.shares`, §7), WPS adını bilmez.

### 4. Kaydetme

**Hücre başına, hemen.** Hücreden çıkınca o hücrenin değişikliği tek istekle gider (rota 8, tek alan) ve tek işlem olur. Satır başına kaydetme seçilmedi: Ctrl+Z hücre hücre geri almalı, bağlantı kopunca kaybedilecek şey bir hücre olmalı, başkasıyla çakışma da alan düzeyinde kalmalı.

**Kuyruk** (`write-store.ts`, React bilmez):

- Bir kaydın istekleri **sıraya girer**: `version` bir önceki cevaptan alınır. Farklı kayıtlar aynı anda en çok **iki** istekle gider; sunucunun kişi başına sınırı üçtür (karar 0019 §1), ikinci sekmeye yer kalır.
- Aynı hücreye bekleyen ikinci değer, gönderilmemiş ilkinin yerine geçer. Farklı hücreler **birleştirilmez**; birleştirilseydi Ctrl+Z ikisini birden geri alırdı.
- Her istek kendi `requestId` değerini taşır ve yinelenince **aynı** kimlikle gider: cevabı kaybolan yazma iki kez yazılmaz, "başkası değiştirdi" de demez.
- Kuyruk tablonun üstünde, projenin düzeyinde yaşar: başka modüle geçince yazma sürer.
- **Okuma yazmayı ezmez.** Yazmadan önce yola çıkmış bir sayfa cevabı eski değeri getirebilir: satırlar `version` ile birleşir, küçük sürüm ekrandakinin üstüne yazılmaz. Bekleyen değer her zaman okunanın üstünde çizilir.

**Hücrenin halleri:**

| Hal | Görünüş | Durum satırı | Ekran okuyucu |
| --- | --- | --- | --- |
| Kaydediliyor | Yazılan değer hemen görünür; 400 ms'yi geçerse solda mavi çizgi | "1 hücre kaydediliyor" | Söylenmez |
| Kaydedildi | Olağan hücre | "Kaydedildi 12.41" | Söylenmez |
| Bağlantı yok, bekliyor | Solda kahverengi çizgi, soluk sarı zemin | "Bağlantı yok: 1 hücre bekliyor, gelince kendiliğinden kaydedilir" | Bir kez söylenir |
| Reddedildi | Kırmızı kenar ve köşe, **yazılan metin durur** | "3 hücre kaydedilmedi" (düğme) | Hemen söylenir; hücre `aria-invalid`, neden `aria-describedby` |
| Uyarı (yazıldı) | Kahverengi köşe | Hücredeyken nedeni | Hücreye gelince |
| Çakışma | Reddedilen gibi | Aynı liste | Aynı |

- **Hata nerede yazar:** hücre etkinken altında küçük kutuda (taslak 2): ne yanlış, örnek doğru yazım, duran eski değer. Etkin değilken köşesi kalır. Durum satırındaki düğme bütün kaydedilmeyenleri listeler: kayıt, sütun, yazılan, neden, "Hücreye git" ve "Vazgeç". Süzgeç değişip satır listeden düşse de hatalı hücre bu listede durur.
- Biçim hatası istek göndermeden, hücreden çıkarken görünür. Hata kişiyi hücrede tutmaz: elli satır giren kişi durmaz, sonra döner. Hatalı hücreye dönünce yazdığı metin düzeltmeye açılır.
- İletiler koddan üretilir; sunucunun bütün alan kodlarının (`FIELD_CODES`) iki dilde cümlesi vardır, eksik kod derlenmez. Kapalı alanın adı geçmez.

**Bağlantı koparsa.** Aynı istek 1, 2, 4 saniye sonra ve ardından 15 saniyede bir, ayrıca tarayıcı "bağlandım" deyince yinelenir. 503 aynı yoldan geçer (`Retry-After`). 401'de kuyruk durur, giriş sayfası açılır; aynı kişi girince sürer.

- **Yazılan nerede durur:** kuyruk ve kaydedilmemiş yeni satırlar sekmenin deposunda da (`sessionStorage`) tutulur, kişi ve proje kimliğiyle: sayfa yenilenirse kaybolmaz. Çıkış yapınca ve başka kişi girince silinir; sekme kapanınca gider. `localStorage` seçilmedi: şantiyedeki ortak bilgisayarda sonraki kişiye kalırdı.
- Bu, kısa kopmalar içindir; internetsiz çalışma değildir: okunmamış satır çevrimdışı gösterilemez.

**Sayfadan ayrılma.** Bekleyen yazma ya da kaydedilmemiş satır varken sekmeyi kapatmak tarayıcının uyarısını çıkarır. Programın içinde gezinmek uyarmaz (kuyruk sürer); yalnız **reddedilmiş** hücre ya da yarım yeni satır varsa tablodan çıkarken "3 hücre kaydedilmedi" sorulur: Kal / Bırak.

**Başkası değiştirmişse** (409 `version_conflict`; cevapta kaydın bugünkü hali vardır):

1. Satır yeni haliyle çizilir.
2. **Yazdığım alan** onun elinde değişmemişse (bugünkü değer, benim başladığım değerle aynıysa) istek yeni sürümle ve yeni `requestId` ile bir kez kendiliğinden yinelenir. Bir satıra fit-up'ı biri, kaynak tarihini öteki girer; her seferinde sormak ikisini de bezdirirdi.
3. Aynı alan değişmişse yazılmaz: "Siz yazarken bir başkası burayı WPS-03 yaptı" ve iki düğme: "WPS-03 kalsın", "WPS-02 yazılsın".
4. Numara, numarayı oluşturan bağlar ve firma alanında 2. adım uygulanmaz, her zaman sorulur: birlikte anlam taşırlar.

Karar 0019 "alan alan birleştirme yapılmaz, ikinci yazan reddedilir" der. Sunucu yine reddeder; yineleyen ekrandır ve yalnız kimsenin dokunmadığı alan için. İki değişiklik geçmişte ayrı işlemdir. Denetçinin özellikle bakması istenir.

**Yazma satırı yerinden oynatmaz.** Kaynak tarihi değişen satır, tarihe göre sıralı listede de "tarihi boş olanlar" süzgecinde de olduğu yerde kalır; sonraki okumada yerine gider (Excel süzgeci de böyledir). Kişi yazdığı kaydı artık göremiyorsa (`record: null`) satır soluklaşır, "Bu kayıt artık size açık değil" yazar ve sonraki okumada kalkar.

### 5. Yeni kayıt

**Tablonun altında satır, ayrı form değil** (taslak 3). "Yeni kaynak" düğmesi listenin sonuna iner ve bir boş satır açar. Aynı sütunlar, aynı tuşlar, aynı düzenleyici. Excel'de de son satırın altına yazılır ve 6-5'in "tablonun altına çok satır yapıştırma" ölçütü aynı yere oturur. Düğmenin adı kayıt türünün tanımdaki adından gelir.

- **Yeni satırlar ayrı bir bölümdür,** listenin sonuna eklenir: yeri "toplam + sıra". Kaydedilen satır yazıldığı yerde ✓ ile kalır, sırasına uçmaz: kişi az önce ne girdiğini görür. Tablo yenilenince, süzgeç ya da sıra değişince kaydedilenler bölümden kalkar ve sunucunun sırasındaki yerlerine geçer; kaydedilmeyenler kalır. Karar 0019'un "yeni satır listede kaçıncı" yolu bu yüzden **gerekmez**.
- O ana kadar aynı kayıt, listenin yeni okunan bir sayfasında da görünebilir. İki satır aynı kaydın iki çizimidir, değeri tek yerden okurlar.
- Kimlik satır açılırken tarayıcıda üretilir (kural 8); hata ve bekleyen değer ona bağlanır.

**Ne zaman kaydolur.** Satırdan çıkınca, **zorunlular doluysa** (rota 6). Eksikse satır taslak kalır, eksik hücreler "zorunlu" diye işaretlenir; kişi sonraki satıra geçebilir. Hiçbir şey yazılmamış satır (yalnız taşınan değerler) kaydolmaz ve sorulmadan atılır. Kaydedildikten sonraki her değişiklik olağan hücre yazmasıdır. Kaydı süren satıra yazılan, açma cevabını bekler.

**Elli kaynağı peş peşe girmek.** Yeni satırda Enter ya da son hücrede Tab bir sonraki yeni satırı açar. Yeni satır dolu gelir:

```json
"weld_log_grid": { "new_row": {
  "carry": ["company", "area", "line", "iso", "spool", "weld_type", "location", "size_inch",
            "thickness_mm", "piping_class", "fluid_code"],
  "next": "weld_no" } }
```

- `carry`: önceki yeni satırdan gelen alanlar; eğik yazılır, üstüne yazılabilir. İlk satırda, tabloda **tek değere** süzülmüş yazılabilir alanlar (İzometri: ISO-1013) aynı biçimde gelir.
- `next`: sondaki sayının bir fazlası, basamak sayısı korunarak (`W09` sonra `W10`, `W099` sonra `W100`). Sayıyla bitmeyen numarada boş gelir. Öneridir, sunucu dolu numarayı reddeder.
- Malzeme ve heat numarası, tarih, WPS ve kaynakçı **gelmez**: yanlış taşınan heat numarasını kimse fark etmez (soru 4).
- `new_row` yazmayan tabloda satır boş açılır. Kişinin yazamadığı alan taşınmaz. Kaydı başkalarına açan firma alanı (`shares`) `carry` listesine yazılamaz; doğrulayıcı reddeder.
- Dar roldeki kişinin firması kendisidir: motor yazar, ekran baştan gösterir ve kilitler (`create.preset`).

**Numara çakışması** (`key_taken`): satır taslak kalır, numara hücresi hatalıdır. Görülen kayıtsa "W07 bu spool'da var" ve ona giden bağlantı; görülmeyen kayıtsa yalnız "Bu numara kullanılıyor". Çöpteki numara engel değildir: yeni kayıt açılır, eskisi geri getirilmek istenirse o zaman `key_taken` alır (karar 0019 §3). `W04R1` gibi numarada kayıt açılır ve tamir satırına yönlendiren uyarı çıkar (karar 0022 §2; 6c gelince).

**İzometrisi ya da spool'u olmayan kaynak.** Hücreye yazılan numara bulunamazsa:

- Kişinin o türü açma yetkisi varsa listenin sonunda "ISO-1013 izometrisini aç" durur. Küçük bir pencere yalnız **zorunlu** alanları sorar (numara dolu gelir; izometride revizyon), kaydeder ve hücre o kayda bağlanır. İmleç kaldığı yere döner.
- Yetkisi yoksa: "ISO-1013 yok ya da size açık değil." Satır taslak kalır.
- İzometri **kendi işlemidir**, kaynakla aynı istekte açılmaz: yanlış girilen kaynağı geri alan kişi izometriyi silmek istemez. Toplu rota da tek türlüdür.
- Spool'da aynısı; izometrisi satırdan dolu gelir. Sormadan açılan kayıt yoktur: "ISO-1013" yerine "ISO-1031" yazan kişi hayalet izometri açardı.
- Numara, kişinin göremediği bir izometriye aitse açma isteği `key_taken` alır ve yalnız "Bu numara kullanılıyor" yazar.

**Hangi tabloda "Yeni" vardır:** görünüm düzenlenebilirse (`edit: "inline"`), kişi o türü açabiliyorsa ve görünümün kalıcı süzgeci yoksa ("Fit-up muayenesi" listesinden kaynak açılmaz). Zorunlu bir alanı sütunlarda olmayan tabloda (bugün iki tane: NDT talebinin kaynakları, yeterliliğin sertifika tarihi) satırdan çıkarken küçük pencere eksik alanı sorar. NDT talebinde kaynakları seçmek İş 7'nin formuna kalır; düğme o güne dek orada çizilmez.

**Telefonda** yeni kayıt, aynı alanların alt alta durduğu bir sayfadır; "Kaydet ve sıradaki" taşımayı aynı kuralla yapar. Tablonun altına satır eklemek 390 pikselde kullanılmaz (soru 1).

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
| S1 | Yazılabilen sütunda `write`: `{ "field": "sides.heat_no", "item": "side_1", "required": false, "max": 500 }`. Sıralı bağda `"field": "welders", "slot": 0`. Sınırlar motorun derlenmiş alanından: `decimals`, `min`, `max`, `pattern`, `many`, `shares`. Kişi hiçbir kayıtta yazamıyorsa `write` yoktur. Görünümde `create`: `{ "carry", "next", "preset", "missing" }`, yalnız açabilene | 6-1a'nın işlevine ek |
| S2 | Listede ve yazma cevabında satır başına `can` | 5-4b (planlı) |
| S3 | Yazma istekleri isteğe bağlı `columns` alır ve kaydı **liste biçiminde** döndürür. Yoksa izometrisi değişen satırın "Revizyon" hücresi (`iso.revision`) yeniden okunana kadar yanlış kalırdı | 5-4a, 5-4b'ye ek |
| S4 | `options` ve `resolve`: `find_by` ile arama, `describe` alanları, `expected: true/false`, listede de `with` | 5-3b'ye ek |
| S5 | Uyarı kodu `unexpected_target` ve alanının yeri | 5-4a, 5-4b'ye ek |
| S6 | Şema: `find_by`, `describe`, `expects`, `new_row`; iki doğrulayıcı, `docs/03`, bozma testleri; `welding` ve sıradaki `piping` sürümü | 6-3a |

Hepsi var olan biçime **ektir**, hiçbiri değiştirmez: 5-3b, 5-4a ve 5-4b bugünkü tasarımlarıyla bitebilir. Eski sürümle kurulmuş projede `find_by` yoktur ve kaynakçı sütunları kilitli kalır. İlk gerçek proje bu sürümden sonra açılmalıdır.

### 8. 6-5'i engellememek için

- Değer her yerden `readCell` ile okunur; kuyruğun birimi "bir işlem: bir ya da çok hücre"dir. 6-3 hep bir hücre gönderir, 6-5 aynı kuyruğa rota 7'yi kullanan çok hücreli işlem koyar.
- Bekleyen değer (kayıt, sütun) ile tutulduğu için bin hücrelik yapıştırma aynı çizimi kullanır; hata listesi zaten çok hücrelidir.
- Yeni satır bölümü birden çok taslağı taşır; yapıştırma oraya satır ekler.
- **Shift+ok, sürükleme, Ctrl+C, Ctrl+V, Ctrl+D ve Ctrl+R gezerken 6-3'te hiçbir iş yapmaz** ve başka işe bağlanmaz. Hücre açıkken tarayıcının kendi kopyala yapıştırı çalışır.
- Etkin hücre ile seçim ayrı kavramlardır; 6-3 seçim durumu tutmaz.

**6-4 ile ilişki.** Delete hücreyi hemen boşaltır ve 6-3'te geri alma yoktur. 6-3 tek başına gerçek kullanıcıya verilmez; en az "kendi son işlemini Ctrl+Z ile geri alma" onunla birlikte gelmelidir.

### 9. Kod düzeni

| Yer | İçerik |
| --- | --- |
| `grid/write/read-cell.ts` | Saf: metinden değere |
| `grid/write/pending.ts` | Saf: bekleyen, reddedilen, çakışan hücreler; çizilecek değer; çakışma kararı |
| `grid/write/write-store.ts` | Kuyruk, yineleme, `requestId`, sekme deposu |
| `grid/write/refusal-text.ts` | Alan kodundan cümleye |
| `grid/write/CellEditor.tsx`, `editors/` | Metin, uzun metin, liste (seçim ve bağ), çoklu |
| `grid/write/EditSheet.tsx` | Dokunmatik bölme |
| `grid/write/ProblemList.tsx` | Kaydedilmeyenler |
| `grid/write/new-rows.ts`, `OpenLinked.tsx` | Yeni satır bölümü; olmayan bağlı kaydı açma |

`grid/keys.ts` yazma hallerini öğrenir. Hiçbiri tür ya da alan adı bilmez.

## Sorular (proje sahibine)

Cevap gelene kadar öneri uygulanır. 6-3b'yi hiçbiri durdurmaz; 2 ile 6 arası paketteki birkaç satırı, 1 telefon sayfasının ne zaman geleceğini değiştirir.

1. **Yeni kaynakları kim, nerede giriyor?** A: ofiste, bilgisayarda; telefonda hücre düzeltilir ve tek tük kaynak eklenir. B: sahada, telefon ya da tabletle de elli kaynak peş peşe girilir. **Öneri A.** B seçilirse telefon sayfası ilk sürümde gelir ve sahada ayrıca denenir.
2. **Damga numarası (K-014) şantiyede tek kişiye mi ait?** A: evet. B: her firma kendi numarasını verir, iki K-014 olabilir. **Öneri B'ye göre davranmak:** program iki kişi bulursa seçmez, listeyi açar. Cevap A ise ayrıca, kaynakçı listesine aynı numara ikinci kez yazılınca uyarı eklenir.
3. **Ayrılmış ya da aday kaynakçı yazılırsa?** A: yazılır, uyarır. B: yazılmaz. C: sessizce yazılır. **Öneri A.** Eski işler sonradan girilirken ayrılmış kaynakçı gerekir; asıl denetim muayeneye gönderirken yapılır.
4. **Art arda girilen kaynaklarda hangi bilgiler aynı kalır?** Önerimiz: firma, alan, hat, izometri, spool, kaynak tipi, atölye/saha, çap, et kalınlığı, boru sınıfı, akışkan. Heat numarası, WPS, tarih ve kaynakçı her satırda yeniden yazılır. Fazla ya da eksik olan var mı?
5. **Çapı nasıl yazıyorsunuz?** `3/4` ve `1 1/2` da yazılsın mı, yalnız `0,75` mi? **Öneri: ikisi de.** Ayrıca `3/8` ya da `1/8` gibi çaplar kullanılıyor mu? Kullanılıyorsa çapın ondalığı 2'den 3'e çıkar; yoksa program 0,375'i kabul etmez.
6. **Listede olmayan izometriyi, kaynağı giren kişi açabilsin mi?** Bugün proje yöneticisi ve inşaat mühendisi açar; kalite mühendisi ve inspektör açamaz. A: böyle kalsın. B: kaynak açabilen herkes izometri ve spool da açsın. **Öneri A;** her firma bunu "Roller" ekranından değiştirebilir.
7. **Kaynak tarihine yarın ya da sonrası yazılırsa uyarsın mı?** **Öneri: uyarsın, engellemesin.** Tarih alanına "bugünü geçmez" özelliği ayrı bir iş olarak eklenir; 6-3'ü bekletmez.

Ayrıca dört resim onaya sunulur: yazarken, hata olunca, yeni kaynak, telefon. Orada sorulacak: yazılamayan hücrelerin açık gri olması uygun mu?

## Parçalar

| Parça | İçerik | Beklediği | Denetim |
| --- | --- | --- | --- |
| **6-3a Tanım ve sunucu** | S1, S3 ile S6 | 5-3b, 5-4b; paketlerin sürüm sırası | **Sıkı** (yetki, şema) |
| **6-3b Okuyucu ve kuyruk** | `read-cell.ts`, `pending.ts`, `write-store.ts`, çakışma, sekme deposu; sahte sunucuyla | 0019'un biçimleri; **hemen başlayabilir** | **Sıkı** (veri kaybı, yanlış kayda yazma) |
| **6-3c Hücre** | Düzenleyiciler, tuşlar, haller, hata listesi, kilitli görünüş, telefon bölmesi. **İlk görünen sonuç** | 6-3a, 6-3b, 6-1c-1 | Sıkı |
| **6-3d Yeni kayıt** | Satır bölümü, taşıma, `key_taken`, olmayan izometriyi açma, telefon sayfası | 6-3c | Sıkı |

6-1c-2 (süzgeç) beklenmez; "süzgeçten gelen değer" o gelince çalışır. Sonraki: 6-4.

### Kabul ölçütleri

**6-3a**
- [ ] On bir hazır rolün her biri için Weld log'da `write` taşıyan sütunlar elle yazılmış tabloyla aynıdır; hiçbir kayıtta yazılamayan ya da gizli alan için `write` çıkmaz. `create` yalnız açabilene, kalıcı süzgeci olmayan görünümde çıkar.
- [ ] "K-014" damga numarasıyla kaynakçıyı bulur; görünmeyen kaynakçı ile olmayan aynı cevabı alır; `find_by` alanı kişiye kapalıysa onunla aranmaz; kapalı `describe` alanı listede yoktur.
- [ ] İki firmada aynı numara `many` verir; `expects` sağlamayan hedef `expected: false` taşır ve yazılınca `unexpected_target` döner.
- [ ] Yazma cevabındaki satır, aynı sütunlarla listenin döndürdüğü satırla aynıdır.
- [ ] Bozuk `find_by`, `describe`, `expects` ve `new_row` iki doğrulayıcıda aynı hatayı verir.

**6-3b**
- [ ] §2 tablosunun her satırı iki dilde; `1.250`, `1.234,5`; yılsız tarih yıl dönümünde iki yönde; 31 Kasım; proje günü ile bilgisayarın günü farklıyken. Okunan her değer `checkValue` işlevinden sunucudakiyle aynı cevabı alır.
- [ ] Rastgele sıralarda (yazma, cevap, kopma, 503, yenileme, sayfanın bellekten atılması, araya satır girmesi, çakışma) her değer **yazıldığı kayda ve sütuna** gider; hiçbir değer iki kez yazılmaz ve sessizce kaybolmaz; son durum sahte sunucununkiyle aynıdır.
- [ ] Cevabı kaybolan istek aynı `requestId` ile yinelenir. Aynı anda en çok iki yazma gider, bir kayda aynı anda bir.
- [ ] Eski sayfa cevabı yeni yazılmış değerin üstüne yazılmaz.
- [ ] Başkasının dokunmadığı alanda bir kez kendiliğinden yinelenir; aynı alanda, numarada ve firmada sorulur.
- [ ] Sayfa yenilenince bekleyenler sürer; çıkışta ve başka kişide silinir.

**6-3c** (gerçek tarayıcıda)
- [ ] §1'in tuş tablolarının her satırı; dört sütunun on satırı yalnız klavyeyle doldurulur; Enter dizinin başına döner.
- [ ] Yazma sürerken tablo yenilenir, üste satır girer ve 500 satır kaydırılır: metin aynı kaydın hücresinde kalır.
- [ ] Hatalı hücre kaydedilmez, yazılan metin durur, imleç serbesttir; liste nedeni söyler ve hücreye götürür; satır süzgeçten düşse de listededir.
- [ ] Kilitli hücreye yazılmaz, Tab onu atlar; satırdan satıra değişen yetki doğru çizilir. Yalnız okuyan rolde düzenleyici ve gri zemin yoktur.
- [ ] Esc sonra Tab tablodan çıkarır. Hata ekran okuyucuya bir kez söylenir; renk tek başına anlam taşımaz.
- [ ] 390 pikselde bölme klavye açıkken görünür kalır; 320 pikselde taşmaz; iPhone ve Android'de elle denenir.

**6-3d**
- [ ] Elli kaynak yalnız klavyeyle peş peşe girilir; hepsi bir kez ve kendi değerleriyle yazılır, her biri ayrı işlemdir.
- [ ] Zorunlusu eksik satır kaydolmaz ve kaybolmaz; dokunulmamış satır kaydolmaz.
- [ ] Dolu numara satırı taslakta tutar; görünmeyen kaydın kimliği ve yeri söylenmez.
- [ ] Olmayan izometri yetkiliye sorularak açılır ve satıra bağlanır; yetkisiz kişiye düğme çıkmaz. Kaynak silinince izometri kalır.
- [ ] WPS'te sahip boş gelir, taşınmaz; ana yüklenici seçilince uyarı, çevrilirken onay çıkar.
- [ ] Kaydedilen satır yenilemeye kadar yerinde kalır, yenilenince bir kez görünür.

### Bozma testleri

Her biri en az bir testi düşürmelidir.

1. Bekleyen değer ya da açık kutu kayıt kimliği yerine satır sırasıyla tutulur.
2. Yineleme yeni `requestId` ile gider; çakışmadan sonraki yineleme eskisiyle gider.
3. Bir kaydın iki isteği aynı anda gider ya da ikincisi eski `version` ile gider.
4. Küçük sürümlü sayfa cevabı ekrandakinin üstüne yazılır; bekleyen değer okunanın altında kalır.
5. Aynı alan değişmişken kendiliğinden yinelenir; numara ve firmada sorulmaz; ikinci çakışmada döngüye girer.
6. Reddedilen metin silinir ya da yazılmış gibi görünür.
7. Kaydedilmeyenler listesi süzgeç değişince boşalır.
8. Tek nokta binlik sayılır; ay öne alınır; yılsız tarih en yakın yıla değil hep bu yıla yazılır.
9. "Yok" ile "göremediğiniz kayıt" ayrı ileti verir; iki aday varken ilki yazılır; `find_by` kapalı alanda arar.
10. `iso.revision` gibi yalnız okunan sütun düzenleyici açar; kapalı sıraya yazılır.
11. Kilitli hücre `can` sorulmadan açılır; Tab kilitliye girer.
12. Esc yazar; pencere değişince yazar; Esc'ten sonra Tab tabloda kalır.
13. Kaydedilmemiş yeni satır yenilemede ya da süzgeçte atılır; dokunulmamış satır kaydolur; zorunlusu eksik satır gönderilir.
14. Taşınan değerlere sahip, heat numarası ya da kişinin yazamadığı alan karışır.
15. Olmayan izometri sorulmadan açılır; yetkisize düğme çıkar.
16. Sekme deposu başka kişide okunur ya da çıkışta kalır.
17. 401'de kuyruk boşalır; kopma kırmızı hata olarak gösterilir.
18. İzometrisi değişen satırda spool sorulmadan eski izometride kalır.

### Süreler (karar 0009)

| Hareket | Sınır | Bilinen | Parça |
| --- | --- | --- | --- |
| Tuşa basınca kutunun açılıp harfin görünmesi | 0,1 sn (dört kat yavaş işlemcide 0,2) | ölçülmedi | 6-3c |
| Hücreden çıkınca sonrakinin yazmaya hazır olması | 0,1 sn (0,2) | ölçülmedi | 6-3c |
| Tek hücrenin kaydı, HTTP | 0,2 sn (karar 0019 §8) | ölçülmedi | 5-4b |
| Seçenek listesi, yazma durunca | 0,5 sn (200 ms bekleme dahil) | rotanın sınırı 300 ms | 6-3c |
| Yeni kaynağın kaydı | 0,5 sn; yazmayı durdurmaz | ölçülmedi | 6-3d |
| 1.000 hücre | 3 sn | sunucuda 173 ms (0019 §8, 3.000 hücre) | 6-5 |

Tuş gecikmesi `bench/grid/run.ts` içinde, 100.000 satır ve 93 sütunda, gerçek tuşlarla ölçülür.

### Deneme senaryosu (proje sahibine)

1. "Deneme" projesinde Weld log'u açın, kaynatılmamış bir satırın kaynak tarihine tıklayıp `5.12` yazın, Tab'a basın. Tarih yılıyla görünmeli, imleç sağdaki hücreye geçmeli.
2. WPS'i seçin, Tab'la "Kök, 1. kaynakçı"ya geçin, `K-014` yazıp Enter'a basın. İmleç bir alt satırın kaynak tarihine inmeli.
3. Bir kaynakçıya `K-099` yazın: hücre kırmızı kalmalı, yazdığınız silinmemeli, altta "1 hücre kaydedilmedi" yazmalı. Ona basıp hücreye gidin, Esc'e basın.
4. Gri bir hücreye (Revizyon) yazmayı deneyin: olmamalı.
5. İnternetinizi kesin, iki hücre yazın: "bekliyor" demeli. Açın: kendiliğinden kaydolmalı.
6. İki tarayıcıda aynı hücreyi açıp farklı değer yazın: ikincisine sorulmalı.
7. "Yeni kaynak"a basın, bir izometri ve spool seçip `W20` yazın; Enter'larla beş kaynak girin. Numaralar kendiliğinden artmalı. Birine var olan numarayı yazın: kabul etmemeli, satır kaybolmamalı.
8. Olmayan bir izometri numarası yazın: açmayı önermeli.
9. Bir hücreyi telefondan değiştirin.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Satır başına kaydetme ya da "Kaydet" düğmesi | Unutulan satır, büyük kayıp, satır düzeyinde çakışma; Excel'de de yoktur |
| Hatalı hücreden çıkmayı engellemek | Elli satır giren kişi eksik bilgide kilitlenir |
| Kaydederken cevabı beklemek | Her hücrede 200 ms, elli satırda dakikalar eder |
| Yeni kayıt için yan panel ya da pencere (bilgisayarda) | Önceki satırlar görünmez, elli kayıtta elli pencere; toplu yapıştırmayla ilgisiz ikinci yol |
| Yeni satırı listenin başında ya da sıradaki yerinde açmak | Başta: dondurulmuş ek bölüm ister. Sırada: numara yazılırken satır yer değiştirir |
| Kaynakçının anahtarını damga numarası yapmak | Numara boş olabilir (aday), değişebilir ve firmalar arasında yinelenebilir; sicil bu yüzden otomatiktir |
| İki aday varken satırın firmasındakini kendiliğinden seçmek | Yanlış kaynakçı sessizce yazılır; WPS'te de program seçmiyor (62. karar) |
| Olmayan izometriyi sormadan açmak | Yazım hatası hayalet izometri doğurur |
| Kuyruğu `localStorage` ya da servis çalışanıyla kalıcı yapmak | Ortak bilgisayar; gerçek çevrimdışı çalışma ayrı bir iştir |
| Başkasının imlecini canlı görmek | Sürüm denetimi yeter; ihtiyaç görülürse ayrı iş |

## Bilinen sınırlar

- 6-4 gelene kadar yanlış yazılan ya da silinen değer elle düzeltilir.
- "Uygun görünmeyen" kaynakçının uyarısı kayıtta saklanmaz: sayfa yenilenince köşe kalkar. Kalıcı denetim Faz 2'nin kurallarıdır.
- Ölü tuşla (^, ¨) başlayan metinde ilk işaret kaybolabilir; F2 ile açınca olmaz.
- Aynı kişi iki sekmede aynı hücreyi yazarsa ikincisine sorulur.
- Yeni satırların numara önerisi dolu numarayı bilmez, sunucu söyler.
- Görünümde sütunu olmayan alana tablodan yazılamaz (İş 7).

## Bu karar onaylanınca güncellenecekler

`docs/03` (dört yeni özellik), `docs/05` (İş 6 ölçütlerinin 6-3, 6-4 ve 6-5'e bölünmesi), karar 0019 §1 (`columns`, `options` ekleri, `unexpected_target`; "kaçıncı satır" yolunun gerekmemesi), karar 0021 §4 (`write`, `create`) ve §5 (Enter satırı), `docs/07` (hücrenin halleri), `docs/acik-kararlar.md` (yedi soru), `docs/bekleme-listesi.md` (tarihte üst sınır, çevrimdışı giriş), `docs/sozluk.md`.
