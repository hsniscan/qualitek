# 0029: Tabloda geri alma ve satırın geçmişi

Durum: **kabul edildi** (proje sahibi, 25 Aralık 2026: "Öneriler uygun, böyle yapılsın"). Taslağın dört resmini gördü, sondaki dört soruda da öneriyi seçti. İş 6, parça 6-4 (`docs/05`, karar 0021 "Parçalar").

## Bağlam

Weld log dolduran kişi yanlış hücreye yazar, Delete'e yanlışlıkla basar ya da numarayı bozar. Bugün tek çaresi eski değeri hatırlayıp yeniden yazmaktır. "Bu WPS'i kim değiştirdi" sorusunun da ekranda cevabı yoktur. Bu yüzden 6-4 bitmeden ilk gerçek proje açılmaz.

Hazır olanlar:

- **Sunucu** (karar 0019 §6, §8): işlemi geri alan rota 13, kaydın geçmişi rota 11, işlem listesi rota 12. Geri alma alan alan karşılaştırır, değişmiş olanı atlar ve kodla söyler; kendisi de geri alınabilir.
- **Web istemcisi:** `revertOperation`, `recordHistory`, `operations` yazılıdır, hiçbir ekran çağırmaz.
- **Yazma kuyruğu** (karar 0024 §4): her hücre yazması tek işlemdir ve işlemin kimliği `WriteState.saved` içinde durur (alan `operation`; bütün tablolar birlikte en çok 1.000, yalnız bellekte).

Bu karar yalnız ekranı ve iki küçük sunucu ekini söyler. Yeni tablo, göç ve yeni rota yoktur.

## Karar

Üç yol vardır, her biri tek bir soruya cevap verir:

| Soru | Yol | Ne zaman |
| --- | --- | --- |
| "Az önce yanlış yaptım" | Ctrl+Z ve "Geri al" düğmesi | 6-4a-1, 6-4a-2 |
| "Bu satırda ne olmuş, kim yapmış" | Satırın "Geçmiş" paneli | 6-4b |
| "Şu eski değer geri gelsin" | Paneldeki "Eski değeri yaz" | 6-4c |

Projenin son işlemler listesi ve silinenler şimdi yapılmaz (§6).

### 1. Ctrl+Z neyi geri alır

**Kişinin kendi yaptığını, açık olan tabloda, sayfayı açtığından beri.** Başkasının yaptığı, başka tablodaki yazma ve sayfa yenilenmeden önceki yazmalar Ctrl+Z ile geri alınmaz. Sekme deposundan geri gelip kendiliğinden kaydolan yazma da adım değildir.

- **Başka tablo:** kişi Spool list'teyken weld log'daki bir hücre görmeden değişmemelidir. Weld log'a dönünce oradaki adımları durur (kuyruk projenin düzeyinde yaşar).
- **Adım sayısı:** en çok 1.000, projenin bütün tabloları birlikte; eskisi unutulur.
- **Bir basış bir adımdır.** Basılı tutmak yinelemez (`event.repeat` sayılmaz): kişi görmeden on hücre geri gitmesin. Ctrl+Y ve Ctrl+Shift+Z yineler; Mac'te Cmd de geçer.

**Değişmez kural: Ctrl+Z son yapılanı atlayıp daha eskisine dokunmaz.** Atlasaydı kişi gözünün önündeki yanlışı geri aldığını sanırken yukarıda başka bir hücre değişirdi. Son yapılan geri alınamıyorsa hiçbir şey değişmez ve nedeni söylenir.

#### Adımlar ve sırası

Sıra **yazılma** sırasıdır, kaydedilme değil: farklı satırların istekleri yan yana gider ve cevapları ters gelebilir. Adım, yazmanın kuyruktaki kimliğiyle, yazıldığı anda listeye girer; kaydolunca işlemin kimliğini alır.

- Listedeki "Yeniden dene" ve "Benimkini yaz" yeni bir yazma sayılır: adım en sona geçer.
- Yola çıkmamış değerin üstüne hemen yazmak tek adımdır. Geri alınca aradaki değil, son gönderilen ya da kayıtlı değer görünür. Arada o kayda başka bir şey yazılmış ya da basılmışsa, ya da ilk duran değere dönülmüşse ikisi ayrı adımdır (karar 0030, 4a'nın notları, "Sırada bekleyenlerin sonucu"). Her biri kaydolmuş üç yazma ise üç adımdır ve üç basışta ters sırayla döner.
- Tek işlemde iki hücre yazılmışsa (izometriyle birlikte boşaltılan spool) tek adımdır.
- Yeni satırın açılışı, o satıra son yazıldığı anda durur (numarada Enter ile kabul etmek de yazmaktır); saatler sonra kaydolsa da yeri değişmez. Satırla birlikte yazılıp ayrı işlemle kaydolan hücrenin (aranan ad, sonradan düzeltilen metin) adımı, ne zaman yazılmış olursa olsun açılışın ardında durur: bir kaydın açılışı o kaydın bütün adımlarından eskidir.
- Kaydolmamış satırın izometrisi değişince spool'u kendiliğinden yeniden aranır (karar 0024 §10.13). Bu arama yeni bir yazma değildir, cevap geç gelse de: adımı o satıra son yazıldığı andaki yerini alır. Arada başka satıra yazılan daha yenidir ve önce geri alınır.
- İşlem bırakmadan kuyruktan düşen yazmanın (değer değişmemiş, listeden "Vazgeç" denmiş, üstüne yazılmış) adımı da düşer.

**Son yapılan, şeritten kuralları uygulamaksa** aşağıdaki tablo değil "'Uygula'dan sonra Ctrl+Z" bölümü geçerlidir.

**Son yapılan, kaydolduğu kesinleşmemiş bir yeni satırın içindeyse** (yazılıyor, aranıyor, reddedildi, gönderildi) **ya da bir satırın açılışıysa §3 geçerlidir.** Aşağıdaki tablo yalnız var olan kaydın hücreleri içindir:

| Son yapılan şu haldeyse | Ctrl+Z ne yapar |
| --- | --- |
| Kaydedildi | Sunucuda geri alır (rota 13) |
| Yola çıkmadı (sırada, aranıyor, bağlantı bekliyor) | Kuyruktan çıkarır; istek gitmez. Bu hücrenin yanında aranan ad varsa `ground_left` ile listeye düşer, yeni yerde kendiliğinden aranmaz |
| Yolda ya da cevabı kaybolmuş, yineleniyor | Cevabı bekler: kaydedildiyse geri alır, reddedildiyse alttaki satır |
| Reddedildi ya da soru bekliyor (listede, `request` yok) | Yazılanı bırakır; listedeki "Vazgeç" ile aynıdır |
| Kaydolup kaydolmadığı bilinmiyor (listede, `request` duruyor) | Aynı kimlikle yeniden sorar: kaydedildiyse geri alır, reddedildiyse bırakır. Yine cevap yoksa "Geri alınmadı. W07, WPS: kaydedilip kaydedilmediği bilinmiyor." der, adım yerinde kalır |

#### Yineleme

- Geri alınan her adım yinelenecekler listesinin başına geçer. Sunucuda geri alınmışsa yineleme, **geri alma işlemini** geri alır; adımın sonraki geri alınışı da o yinelemenin işlemini geri alır.
- Kuyruktan çıkarılan ya da listeden bırakılan yazma metni, değeri ve seçilmiş kaydıyla girer; yineleme onu yeniden kuyruğa koyar (okunamayan metin yine listeye düşer). **Karşılaştırma tabanı, Ctrl+Y anında ekranda duran değer değil, yazmanın kuyruktaki kendi tabanıdır:** arada başkası değiştirdiyse olağan soru sorulur. Soru beklerken bırakılan yazma sorusuyla döner; firma için paylaşma sorusu da yeniden sorulur. Yetki değişince kişinin yazdığı metin, değer ve taban durur, yalnız adlar silinir (kuyruğun `withoutNames` kuralı).
- **Yeni bir yazma yinelenecekleri siler**, Excel'deki gibi. Geri alma sürerken yazılmışsa, biten geri alma da listeye girmez.
- Yinelenemeyen bir geri alma (silme yetkisi olmayanın geri aldığı açılış, §3) ve olmayan bir yineleme listeyi boşaltır: altındakini yinelemek sırayı bozardı. Olmayan bir **geri alma** ise hiçbir şeyi değiştirmediği için yineleneceklere dokunmaz.

#### Kutu ve bekleyen harfler

- **Kutuya yazılmış metin varsa** Ctrl+Z tarayıcının kendi metin geri almasıdır; tabloya hiç geçmez, geri alınacak harf kalmasa da. Çıkmak için Esc.
- **Kutu açık ama dokunulmamışsa** (`isTouched` yok) kapanır, etkin hücre ve odak yerinde kalır, Ctrl+Z tabloda çalışır. En sık durum budur: kişi yazar, Enter'a basar, bir alttaki hücre açık gelir, o an yanlışı görür.
- **"Geri al" düğmesine** basılırken kutuda yazı varsa son yapılan o yazıdır: bırakılır, başka bir şey değişmez. Bu bir adım değildir, yinelenmez.
- Son iki halde kutu **`cancel` ile kapatılmaz**: `cancel` hücrede duran kaydedilmemiş metni de siler (`forget`). Yalnız kutu kapanır (`store.close`), altındaki kırmızı metin durur.
- **Satırı yüklenen hücrede bekleyen harfler varsa** Ctrl+Z tam olarak Esc'tir: son hücreninkini bırakır, kişi hücrede kalır. Harf yoksa Ctrl+Z tabloda çalışır, hücrenin açılması sürer.
- Arama kutusu, süzgeç ve pencerelerde Ctrl+Z tarayıcınındır. Tablo yalnız odak tablodayken dinler.

### 2. Geri alma yoldayken ve sonra

#### Basışlar

- **Her basış, basıldığı anda bir adıma bağlanır**, önünde bekleyen basışlar olmuş sayılarak; kaydının sırasındaki yerini de o anda alır. Sonradan yazılan bunu değiştirmez. Adımın hali (§1 tablosu) sırası gelince okunur. Bağlanan şey yazmanın kimliği **ve yazılma anıdır**: kuyruk, üstüne yazılan (`replaced`) ve yeniden denenen (`retried`) yazmada kimliği korur, kimlik tek başına yetmez. Yalnız yola çıkmamış yazmanın yerine yenisi geçtiyse ya da yazma yeniden denendiyse basış düşer: yeni yazılan geri alınmaz. Yoldaki yazmanın ardına yazılan ayrı bir yazmadır, basışı etkilemez: önce geri alma, sonra o gider.
- Ctrl+Z ve Ctrl+Y aynı sıradadır ve teker teker işlenir: aynı anda tek geri alma yoldadır, sunucu da kişi başına birini kabul eder. Kuyruktan çıkarma ve listeden bırakma, basışların sırası gelince hemen yapılır; kaydın sırasını yalnız sunucuya gidecek geri alma bekler. Bekleyen geri almanın yinelenmesi onun cevabını bekler; yazmadan önce basılmış Ctrl+Y, o yazma yinelenecekleri silse de işlenir.
- **Biri olmazsa ya da yarım kalırsa ardında bekleyen basışlar işlenmeden düşer** ve iletinin sonuna yazılır: "Sonraki 2 basışınız da işlenmedi." Yoksa kişi görmeden daha eski hücreler değişirdi.

#### Kuyruktaki yeri

- Geri alma **kendi kaydının sırasına girer**: o kaydın önceki yazmaları biter, sonrakiler onu bekler; öteki satırlar beklemez. Yalnız numarayı değiştiren geri alma, satırın açılışını geri alma ve onun yinelenmesi **tek başına** gider (`changesKey` kuralı): önündekiler biter, sonrakiler bekler.
- Cevap yoksa **aynı `requestId`** ile, öteki yazmaların aralıklarıyla yinelenir. Durum satırı "Geri alınıyor", bağlantı yoksa "Bağlantı yok: geri alma bekliyor" der.
- **503 yalnız geri almayı bekletir** (`notBefore`), bütün kuyruğu değil (`restUntil` yazılmaz): dolu olan toplu yazmaların yeridir, tek hücre yazmaları geçer.
- **Beş sunucu hatasından sonra bırakılır:** "Geri alınıp alınmadığı bilinmiyor." Tablo yeniden okunur (`row-store.ts` içindeki `renew`, satırlar oynamaz), arkasındaki yazmalar sürer. Adım `requestId` değeriyle yerinde kalır: sonraki basış aynı kimlikle yeniden sorar, iki kez geri alınmaz.
- Bekleyen geri alma sekme deposuna yazılmaz, ama kaydedilmemiş iş sayılır: sayfa kapanırken tarayıcı uyarır, çıkışta `useSigningOut` sorar. Yine de kapatılırsa hücre sunucudaki değeriyle açılır. Rolü ya da oturumu değişen kişide kuyruğun bugünkü kuralları geçerlidir (`person_changed`, `halted`).

#### Beklerken yazılan

**Geri alması bekleyen, yolda olan ya da sonucu bilinmeyen hücrede ne durduğu bilinmez** (satır yeniden okununca ya da cevap gelince bilinir). Hücre bugünkü değerini ve "kaydediliyor" çizgisini gösterir, ama:

- O hücreye yazılan her değer ve Delete **gönderilir, ekrandakiyle aynı olsa da**; "değişen bir şey yok" ve "zaten boş" kısayolları orada çalışmaz. Yalnız dokunulmadan kapanan kutu bir şey göndermez. **Aynı kaydın öteki hücrelerinde de böyledir:** geri alma, kuralın yazdığı oranı da değiştirir (karar 0030 §6) ve sunucu hangi hücreyi değiştirdiğini ancak cevapta söyler.
- Yazmanın tabanı (`bases`) birden çok değerdir: bugünkü ile bekleyen geri almaların getireceği değerler. Sunucudaki değer bunlardan biriyse sorulmadan yazılır. Başka bir değerse (araya başkası girmiş) "başkası değiştirdi" sorulur; geri almanın cevabı tabandaki değerleri değiştirmez. **Sürüm ise ilerler:** cevaptaki sürüm beklenenin bir fazlasıysa kaydın arkadaki yazmaları o sürümden sayılır (`confirmed` ile aynı kural) ve geri alınan hücre "başkası değiştirdi" haberine yazılmaz; yoksa numara ve firma hücresinde kişiye kendi geri alması sorulurdu. Daha fazlaysa araya biri girmiştir, sürüm ilerletilmez. Komşu hücre karşılaştırması (`near`) da aynı değerleri kabul eder. Bu hücrenin yanında aranacak ad, geri almanın cevabı gelince aranır.

#### Ekranda

**Etkin hücre yerinden oynamaz.** Excel geri alınan hücreye gider; burada cevap ağdan gelir ve o sırada yazılan harfler başka hücreye düşebilirdi ("yazış bölünmez", karar 0024 §1). Bunun yerine:

- Geri alınan hücre, sonraki yazmaya ya da geri almaya kadar açık mavi zemin ve ince çerçeveyle durur (yalnız renkle değil).
- Durum satırı söyler: "Geri alındı. W07, WPS: WPS-03 → WPS-01", yanında "Geri al" ve "Yinele" (resim 1). Yinelemede "Yinelendi." ile başlar. Kuyruktan çıkarılan yazmada da cümle aynıdır.
- **"Geri alındı" yalnız cevaptaki kayıt eski değeri gösteriyorsa denir**, tekrar cevabında (`replayed`, atlananlar listesi boştur) da. Göstermiyorsa §4'ün `changed` cümlesi yazılır. İki hücreli adımda biri kaldıysa ikisi de söylenir. **Tek istisna:** tek hücreli adımda sunucu işlemi yapmış (`operationId` dolu) ama hücrede eskisinden başka bir değer duruyorsa adım yapılmış sayılır, yinelenebilir ve ne durduğu söylenir (§4).
- Hücre ekranda değilse "Hücreye git" de çıkar. Gitmek kişinin kendi seçimidir ve var olan yoldan geçer (`onGoTo`, `request`); satır listede değilse numarasıyla aranır, bugün hata listesinde olduğu gibi. Satır süzgeçten düşecek olsa da yerinde kalır (karar 0024 §4).
- **Yetki ya da tanım değişince** (`forgetRead`) iletinin değerleri, işaretli hücre ve adımların gösterilecek metinleri silinir: sütun kişiye kapanmış olabilir. Adımın kendisi ve karşılaştırma tabanı durur, taban hiçbir yerde gösterilmez (karar 0024 §4). Değişiklikten önce istenmiş cevap değersiz söylenir: "Geri alındı."

### 3. Yeni satır

**Kaydolduğu kesinleşmemiş satır.** Satır yazılıyor, aranıyor, eksik, reddedilmiş ya da gönderilmeyi bekliyorsa Ctrl+Z **hiçbir hücreyi değiştirmez ve hiçbir şeyi kuyruktan çıkarmaz**: "Bu satır henüz kaydedilmedi. Hücrenin üstüne yazın ya da 'Satırdan vazgeç' düğmesine basın." Yanlış izometriyi geri almak, satırın önceki satırdan gelen izometriyle kaydolması olurdu.

- Kişi başka yerdeyse cümle satırı numarasıyla söyler ("W22 satırı henüz kaydedilmedi.") ve yanında "Hücreye git" durur. Adım, satır kaydolana ya da ondan vazgeçilene kadar yerinde kalır; daha eskisine geçilmez.
- Açılış isteği yoldayken satıra sonradan yazılan hücre için de cümle budur; cevap gelince o hücre §1'in tablosuna geçer.
- **Dokunulmamış taslak satır** (yalnız önceki satırdan gelen eğik değerler) adım değildir: satır girişinde imleç hep oradadır. Taslak yerinde kalır.

**Satırın açılışını geri almak kaydı siler**, bütün hücreleriyle. Bu yüzden önce sorulur (resim 2): "W22 silinsin mi? Son yaptığınız, W22 satırını açmaktı. Geri alırsanız kayıt bütün hücreleriyle silinir. Yalnız bir hücresi yanlışsa silmeyin: hücreye gidip üstüne yazın." Düğmeler: "Vazgeç", "Kaydı sil"; odak "Vazgeç"tedir (`ConfirmDialog`).

- **Soru basıldığı anda sorulur**, açılış isteği yolda olan ya da kaydolup kaydolmadığı bilinmeyen satırda da; geri alma onaydan sonra sıraya girer (bilinmeyen açılış önce aynı kimlikle yeniden sorulur). Beklemenin sonunda kendiliğinden pencere açılmaz: kişi o sırada başka hücreye yazıyor olabilir. "Vazgeç" basışı siler, başka bir şey değiştirmez. Onaydan sonra açılış reddedilirse silinecek kayıt yoktur: satır taslağa döner, yukarıdaki cümle yazar.
- Satır açıldıktan sonra yazılan hücreler ayrı adımlardır; önce onlar geri gider, soru en son çıkar. Satırla birlikte açılan izometri (6-3d-2) da kendi adımıdır; silinen kaynakla gitmez.
- Silinen satır soluklaşır, "Silindi" yazar ve liste yenilenince kalkar. Kayıt çöp kutusundadır. Bu cevaptaki `record: null` "silindi" demektir, "artık size açık değil" değil: satır `closed` kümesine yazılmaz, silinenler ayrı tutulur; geri getiren yineleme satırı oradan çıkarır ve yeniden yazılabilir yapar.
- **Yineleme kaydı geri getirir, ama bunun için silme yetkisi gerekir** (karar 0019 §6, `@deleted`). Satırda `can.delete` yoksa "Yinele" çizilmez ve soruya şu cümle eklenir: "Silineni kendiniz geri getiremezsiniz." Cevap henüz gelmediği için bilinmiyorsa cümle "Silineni geri getiremeyebilirsiniz." olur. Hazır rollerden `qc_inspector` (ekranda "Inspector") böyledir: kaynak açar ama silemez. Kuralı gevşetmek karar 0019 §6'yı değiştirirdi ve bu işin dışındadır.
- **"Yeni" penceresinden açılan kayıt** da açılıştır. Pencere kuyruktan geçmez; kaydolunca adımını (tablo, kayıt, işlem, numara) kuyruğa bildirir, yoksa Ctrl+Z ondan eskisini geri alırdı. Sonucu öğrenilmeden kapanan pencere belirsiz bir adım bildirir: Ctrl+Z "Son eklediğiniz kaydın kaydedilip kaydedilmediği bilinmiyor, tabloya bakın." der, bir şey değiştirmez ve adım düşer. **Silme ya da geri getirme hâlâ yoldaysa** (penceresi kapandı ya da sayfadan ayrılındı, cevap beklenirken; karar 0023, "3b'nin notları") bu belirsizlik değildir: Ctrl+Z ve Ctrl+Y yalnız "W02 geri getiriliyor…" ya da "W04 siliniyor…" der, adım yerinde kalır; cevap gelince olağan adım olur.

### 4. Geri alınamayan: hangi cümle

Sunucunun kodları olduğu gibi kullanılır. Hepsi "Geri alınmadı." (yinelemede "Yinelenmedi.") ile başlar, satırı ve sütunu söyler, uyarı olarak okunur (`role="alert"`). Adım listeden düşer; daha eskisine kendiliğinden geçilmez, kişi yeniden basarsa ondan öncekine sıra gelir. Adım yalnız sonucu bilinmeyende ve kaydolmamış satırda yerinde kalır (§1 ile §3).

| Kod | Ne olmuş | Cümle (satır ve sütundan sonra) |
| --- | --- | --- |
| `changed` | Hücre sonradan değişti, işlem yapılmadı | "siz yazdıktan sonra değişti, şimdi WPS-04." |
| `changed`, işlem yapıldı | Yazılan kaldırıldı, yerine bugünkü kuralın değeri geldi (karar 0030 §6) | "Geri alındı." ile başlar: "yazdığınız değer kaldırıldı; şimdi kuralın değeri duruyor: %50." |
| Geri almanın cevabı kayboldu, tekrar cevabında eski değer görünmüyor | İşlem yapıldı; hücredeki değerin kimin olduğu bilinmez | "Geri alındı." ile başlar: "yazdığınız değer kaldırıldı; hücrede şimdi WPS-04 duruyor." |
| `changed` (açılan kayıt) | Kayda başkası yazdı ya da adım işledi | "sizden sonra bu kayıtta değişiklik yapıldı, silinmedi." |
| `linked`, 409 `record_linked` | Başka kayıt ona bağlandı. 409, silme yetkisi olmayan kişinin kendi açtığı kayıttadır ve yalnız bağlanan kaydı kişi görüyorsa söylenir; görmüyorsa 403 | "başka bir kayıt ona bağlı, silinmedi." |
| `record_deleted` | Kayıt silinmiş | "bu kayıt silinmiş." |
| `not_found`, 404 | Kişi artık görmüyor | "bu kayıt artık size açık değil." |
| `key_taken` | Eski numara başka kayıtta | "eski numara artık başka bir kayıtta." |
| `target_deleted` | Eski bağın hedefi silinmiş | "eski değerdeki kayıt silinmiş." |
| `invalid`, `too_many`, `duplicate`, `field_gone` | Eski değer bugünkü tabloya uymuyor | "eski değer tablonun bugünkü kurallarına uymuyor." |
| `too_many_dependents` | Numaraya çok kayıt bağlı | "bu numaraya çok fazla kayıt bağlı." |
| `type_not_ready` | Tablo şu an yazılamıyor | Bugünkü yazma cümlesi |
| 409 `time_zone_unknown` | Projenin saati bilinmiyor | "projenin saat dilimi tanınmıyor; proje yöneticisine söyleyin." |
| 403 `forbidden` | Yetki değişti; açılan kayıtta dokunulmuş da olabilir | "bunu geri alma yetkiniz yok." Açılan kayıtta: "yetkiniz yok ya da kayıtta sizden sonra değişiklik yapıldı." |
| 409 `already_reverted` | Başka sekmede geri alınmış | "zaten geri alınmış." |
| 409 `not_revertible` | Çok büyük işlem | "bu işlem buradan geri alınamaz." |
| 409 `request_taken`, tanınmayan kod | Program hatası | "programda bir hata oldu." |
| Adım yok | | "Bu tabloda geri alınacak değişikliğiniz yok." 6-4b'den sonra eklenir: "Eski değişiklikler satırın geçmişindedir." |

- **Geri almanın cevabını kendi tablosu okur.** Yazmanın `fateOf` işlevi yalnız bağlantı, sunucu hatası, 503 ve kuyruğu durduran haller (oturum, kişi, kapanan proje) için sorulur. Orada 403 ve 404 kaydın bütün bekleyenlerini listeye düşürür; geri almanın 403 ve 404'ü yalnız kendisini anlatır, **o kaydın öteki yazmalarına dokunmaz**.
- Şimdiki değer yalnız cevaptaki kayıttan yazılır (§7, madde 1); kişinin göremediği alanda cümle değersizdir. Cümlesi olmayan kod derlenmez (`refusal-text.ts` düzeni).

### 5. Satırın geçmişi

**Nereden açılır.** (29 Aralık 2026'dan beri ayrı panel yoktur: aynı yerler kaydın kartını Geçmiş sekmesinde açar, karar 0032 §3.) Durum satırında etkin hücrenin yanındaki "Geçmiş" düğmesi ("WPS: WPS-01 · Geçmiş"); telefonda ayrıca hücre bölmesinin başlığında. Satır başına düğme ya da yeni sütun eklenmez: tablo zaten geniştir. Satırın sağ tık menüsünde de vardır (karar 0023, "NK-3" §1). Satırı gören herkes açar; yeni bir yetki yoktur. Kaydolmamış satırda düğme çizilmez. Düğme, etkin hücrenin `aria-hidden` yazısının (`StatusRow.tsx`) **dışında** durur, yoksa ekran okuyucu onu göremez.

**Nasıl okunur.** Sağdan açılan panel (`FullPanel`, geniş ekranda yanda; telefonda bütün ekran; resim 3 ve 4). En yeni üstte, işlem işlem:

- Başlık: kim, ne zaman (proje saatiyle, gün ve saat). Yanında gerekiyorsa tek kelime: "Geri alma", "Excel", "Toplu".
- Altında her alan bir satır: sütunun tablodaki adı, eski değer → yeni değer. Boş olan "boş" yazar. Değerin yazılışı tablodakiyle aynıdır (`cellText`).
- Bağ değişikliği sunucudan iki satır gelir (biten ve eklenen); aynı işlem, alan ve yerdekiler tek satırda birleşir: "WPS-03 → WPS-01".
- Alan adı cevaptan gelir (§7, madde 2). Silme, geri getirme ve iş atamanın kendi cümlesi vardır: "Kaydı sildi", "Kaydı geri getirdi", "İş verildi: Taşeron A".
- Kaydın açılışı tek satırdır: "Kaydı açtı, 12 alanı doldurdu", "Göster" ile açılır. Sayı ancak açılışın tamamı gelince yazılır (`next` boşsa); sayfa onu ortasından böldüyse yalnız "Kaydı açtı" yazar. Motorun yazdığı alanın yanında "kendiliğinden" yazar.
- 50 değişiklik gelir, sonda "Daha eskiler". Sayfa bir işlemi ortasından bölerse iki parça birleştirilir.

**Kimin ne göreceğine sunucu karar verir.** Gizli alan hiç gelmez ve ekran "bir şey gizlendi" demez. Başka tarafın kişisi "Başka firmadan bir kişi", projeden ayrılmış kişi "Projeden ayrılmış bir kişi" yazar. Panel kapanınca okunan her şey bellekten atılır; adrese ve depoya yazılmaz. Panel açıkken görüş damgası değişirse panel kapanır.

**Eski değere dönmek (6-4c).** Alanın yanında "Eski değeri yaz" düğmesi. İşlemi geri almaz: **eski değeri olağan bir hücre yazması olarak kuyruğa koyar.** Panel kapanır, hücre kaydedilir, yanlışsa Ctrl+Z onu da geri alır. Böylece:

- Üstüne başka değişiklik gelmiş eski bir değere de dönülür; işlemi geri almak orada `changed` der ve işe yaramazdı.
- 300 satırlık toplu bir düzenlemenin yalnız bu satırı düzeltilir, kalan 299'u değişmez.
- Yetki, çakışma, uyarı ve ret olağan yazmanınkidir; yeni bir sunucu yolu gerekmez.

**Satır geçmişten eskiyse ilk istek satırın kendi sürümüyle gider:** sunucu onu reddedip kaydı döndürür, değer ancak o kayıt panelde okunanla aynıysa sorulmadan yazılır; kişinin göremediği bir değer geçmişte "boş" okunduğu için bu karşılaştırma atlanamaz.

Düğme yalnız şu dördü sağlanınca çizilir: alan bu tabloda bir sütundur, `grid/cell-use.ts` onu bu satırda açık sayar, eski değer bugünkünden farklıdır, eski değer söylenmiştir (silinmiş hedef ya da başka firmanın kişisi değildir). Çok bağlı hücre, tablo satırı ve dosya ilk sürümde düğmesizdir.

Panelde "işlemi geri al" düğmesi **yoktur**: aynı yerde iki geri alma, hangisinin kaç satıra dokunduğunu anlatmayı gerektirirdi. Bütün işlemi geri almak §6'nın listesine aittir.

### 6. Son işlemler listesi ve silinenler: sonra

Sunucuda ikisi de vardır: rota 12 işlemleri verir (kişiye göre süzülü, `canRevert` ile), rota 1 `deleted: true` ile çöp kutusunu, rota 10 geri getirmeyi. Şimdi ekranı yapılmaz, çünkü:

- Bugün her işlem tek hücredir. Liste günde yüzlerce "Ada Örnek, 14:32, 1 kayıt" satırı gösterir; hangi kayıt ve sütun olduğunu sunucu söylemez.
- Silinen satır, sayfa açık kaldıkça "Geri al" ile döner (karar 0023, "NK-3" §3). Sayfa yenilendikten sonra "Silinenler" penceresinden geri gelir (NK-3b); satır silmenin ekranı (NK-3a-2) onunla birlikte yayımlanır.

Liste, toplu silme ve toplu düzenlemeyle (6-5) ya da Excel yüklemesiyle **aynı anda** gelir: ilk toplu yazan ekran, bu liste olmadan açılmaz. Yeri sol menünün alt bölümüdür ("Kişiler ve davet"in yanında), kayıt okuyan herkes görür, herkese yalnız kendi görebildiği işlemler gelir. Tek tek silinen kayıtlar bu listeyi beklemez: "Silinenler" tablonun kendi penceresidir (karar 0023, "NK-3" §3).

**Kapı açık kalır:** adımın birimi hücre değil **işlemdir**. Bin satırlık doldurma tek adım olur, aynı Ctrl+Z ile geri gider; atlananlar bugünkü hata listesinin biçiminde sayılıp listelenir (6-5e).

### 7. Sunucuda eksik kalanlar

| # | Eksik | Neden gerekli | Parça |
| --- | --- | --- | --- |
| 1 | Rota 13'ün cevabında kayıt yok. İstek isteğe bağlı `record: { type, id, columns }` alır, cevap `record` taşır: o kaydın geri almadan sonraki hali, rota 8'in biçiminde; kişi görmüyorsa ya da kayıt silindiyse `null`. Tekrar cevabında ve her şey atlandığında da gelir. **Yalnız yazma rotalarının `now` işleviyle okunur** (`write-functions.ts`): sütunu ve satırı kişinin okuma izniyle o süzer, kapalı sütun sessizce düşer | Yoksa her Ctrl+Z ikinci bir okuma ister; tekil okuma (rota 3) tablonun bağdan gelen sütunlarını (`iso.revision`) taşımaz ve arada başkası yazabilir. Hangi kaydın okunacağını istemci söyler, motor değişmez | 6-4a-1 |
| 2 | Rota 11'in cevabında alan adları ve seçim listeleri yok. Cevap `fields` (her biri `path`, varsa `item` ve `position`; ad, tip, birim, liste) ve `lists` taşır (aşağıda) | Tabloda sütunu olmayan alanın adını ekran bilemez, kimliğini göstermek zorunda kalırdı | 6-4b |
| 3 | İşlem listesi hangi kayıt ve alan olduğunu söylemez | §6'nın listesi okunabilsin | Listeyle |
| 4 | Tek hücrelik geri almanın süresi ölçülmedi. Geri alma, toplu yazmaların 4 kişilik ortak yerini kullanır (`BATCH_SLOTS`): dört toplu iş sürerken 5 saniyeye kadar bekler, sonra 503 alıp yeniden dener. Bu bekleyiş yalnız o kaydın sırasını tutar; numara, açılış ve silmede bütün kuyruğu | 6-4a-1 ölçer. Sınırı aşarsa tek kayıtlık işlem için ayrı yer önerilir; ölçmeden değiştirilmez | 6-4a-1 |

**Geçmişin adları (madde 2).** `column-names.ts` bugün yalnız düz alanı, grubun alanını ve sıralı bağın yerini adlandırır; bağın ek alanı (`through`) ve tablo hücresi de `alan.parça` biçimindedir ve adsız kalır. Bu ikisi için ad üreten işlev oraya eklenir:

| Değişen | Yazılan ad |
| --- | --- |
| Düz alan, grubun alanı, sıralı bağ | Bugünkü adlar: "Weld date"; "RT, Result"; "Root, Welder 2" (yer, değerin `position` alanıdır) |
| Bağın ek alanı | Bağın ve ek alanın adı |
| Tablo satırı ve hücresi | Tablonun adı, satır ve sütunun adı. Öğesi olan satırda öğenin adı; serbest satırda "satır 3" (`record_row.position` + 1, silinmiş satırda da). Satırın UUID'si ekrana çıkmaz |
| `@created`, `@deleted`, `@assigned_party` | `fields` içinde yoktur; cümlesi ekrandadır |

Adlar ve listeler **yalnız kişiye verilen son sayfanın değişikliklerinden** türetilir, süzülmeden önceki satırlardan değil: gizli alanın adı sızmaz (`view-hidden` düzeninde test).

### 8. Klavye, ekran okuyucu, telefon

- "Geri al" ve "Yinele" durum satırında gerçek düğmelerdir; adlarında tuş da geçer ("Geri al, Ctrl+Z"). Yapılacak bir şey yokken çizilmezler. Basınca odak tabloda kalır (`keepFocus`).
- Başarı `role="status"`, geri alınmayan `role="alert"` ile okunur; ileti kendiliğinden kaybolmaz, sonraki yazma ya da geri almaya kadar durur.
- Açık kutudaki Ctrl+Z tabloya gelmez: `use-cell-edit.ts` tuşu durdurur, §1'in kutu kuralı bu yüzden orada uygulanır. Telefonun bölmesi aynı kutudur, kural aynıdır.
- Panel tarayıcının kendi penceresidir: Esc kapatır, odak tabloya ve aynı hücreye döner (`lead`), kapanması hücre seçimi sayılmaz.
- Telefonda tuş yoktur, düğme vardır; ileti iki satıra iner, düğmeler en az 44 pikseldir. Dar ekranda durum satırı uzayınca tablo kısalır, yatay taşma olmaz.

### 9. Hız (karar 0009; 100.000 kayıtlı proje)

| Ne | Sınır |
| --- | --- |
| Ctrl+Z'ye basınca ilk tepki (hücrede çizgi, "Geri alınıyor") | 0,2 sn |
| Tek hücrenin eski değerinin görünmesi | 0,5 sn; bağlantı yavaşsa en çok 1 sn |
| Geçmişin ilk 50 değişikliği | 1 sn (sunucu payı 300 ms, karar 0019 §8) |

Panelin kodu ayrı parça olarak yüklenir, ilk açılışa eklenmez. Ölçüm `bench/records/run.ts` (tek hücrelik geri alma, boşken ve dört toplu iş sürerken; ikincisinde başka satıra yazılan hücrenin beklemeden kaydolduğu da ölçülür) ve tarayıcı testiyledir.

### 10. Kod düzeni

- `grid/write/steps.ts`: adımlar, yinelenecekler ve bekleyen basışlar; saf. Adım yazmanın kimliğini, yazılma anını, tabloyu, türü, kaydı, hücreleri, eski ve yeni değeri (taban ve gösterilecek metin ayrı), işlemin kimliğini ve ne olduğunu (hücre, açılış, belirsiz) taşır. Yazılma anı `SavedWrite.at` değildir: o, cevabın geldiği andır.
- `grid/write/undoing.ts`: geri almanın kuyruktaki yeri, isteği ve cevabının tablosu (§4). Yola çıkmamış yazmayı kuyruktan çıkaran işlev de yenidir: `dropped` yalnız listedekini siler. `write-store.ts` yalnız `undo(view)` ve `redo(view)` işlevlerini açar.
- `schedule.ts`: `changesKey` numara, açılış ve silme geri almalarını da sayar; aynı anda tek geri alma gider.
- `pending.ts` ve `cell-writes.ts` (`empty`): "değişen bir şey yok" ve "zaten boş" kısayolları önce hücrede bekleyen geri alma var mı diye sorar.
- `grid/write/undo-text.ts`: kodların cümleleri. `grid/history/`: panel; `kit.ts` gibi ayrı yüklenir, tür ve paket bilmez.
- Tuş, kutu kapalıyken `use-editing.ts` içindeki `onKey`, açıkken `use-cell-edit.ts` üzerinden; bekleyen harflerde `typing.ts` Ctrl+Z'yi `escape` sayar. Hücreyi bırakma ve seçme bugünkü işlevlerle (`abandon`, `leave`, `request`).

## Parçalar

Her parça kendi dalında biter, ayrı denetlenir ve tek başına birleşir. Tahmini satır, testler dahil.

| Parça | İçerik | Beklediği | Denetim | Satır |
| --- | --- | --- | --- | --- |
| **6-4a-1 Hücreyi geri al ve yinele** | Ctrl+Z, Ctrl+Y, düğmeler, iletiler, adımlar ve basışlar; kaydolmamış satırın cümlesi; §7 madde 1 ve 4 | 6-3d-1 | Sıkı | 2.500 |
| **6-4a-2 Satır açmayı geri al** | Silme sorusu, silinen satır, onu yinelemek | 6-4a-1 | Sıkı | 1.000 |
| **6-4b Satırın geçmişi** | "Geçmiş" düğmesi ve panel, yalnız okur; §7 madde 2 | 6-3d-1 | Sıkı (yetki) | 2.500 |
| **6-4c Eski değeri yaz** | Paneldeki düğme, olağan kuyrukla | 6-4a-1, 6-4b | Olağan | 1.000 |

- **6-4a neden ikiye bölündü:** kuyruğun ince işi (bekleyen basış, bilinmeyen değer) hücrede tek başına sınanır; kayıt silen yol ayrı denetlenir. Açılış **adımı** ilk parçada listeye girer ("Yeni" penceresinden açılan da), yoksa Ctrl+Z onu atlardı. O parçada açılışa sıra gelince bir şey değişmez: "W22 satırını açmak henüz buradan geri alınamaz. Yanlış hücrenin üstüne yazın. Yeniden basarsanız ondan önceki değişikliğiniz (W07, WPS) geri alınır." Yalnız kaydolmuş açılışın adımı düşer; açılışın cevabı gelmemişse §3'ün "henüz kaydedilmedi" cümlesi yazılır ve adım durur, yoksa sonra reddedilen açılış atlanırdı. 6-4a-2 bu cümlenin yerine soruyu koyar.
- 6-4b, 6-4a ile yan yana yazılabilir, ama ikisi de durum satırına ve `GridPanel.tsx` dosyasına dokunur: ikinci birleşen uyarlar.
- "6-4 bitmeden ilk gerçek proje açılmaz" ölçütü 6-4a-1, 6-4a-2 ve 6-4b ile sağlanır; 6-4c beklenmez.

### Kabul ölçütleri

**6-4a-1**

- [x] Yazılan, silinen ve listeden seçilen hücre Ctrl+Z ile eski değerine döner; Ctrl+Y yeniden yazar, sonraki Ctrl+Z onu da geri alır; yeni yazma yinelenecekleri siler. Kuyruktan çıkarılan ve listeden bırakılan yazma da Ctrl+Y ile metniyle döner; araya başkası yazmışsa sorulur, cevaplanmamış soru Ctrl+Z ve Ctrl+Y ile atlanmaz.
- [x] Aynı hücreye, her biri kaydolduktan sonra yapılan üç yazma üç basışta ters sırayla döner. Cevapları ters gelen iki satırda önce son yazılan geri alınır; yeniden denenen yazma son yapılan olur. Bir kaydın açılışı kendi hücrelerinin adımlarından önce gelmez. Üç geri almadan sonra geri alınamayan bir adıma gelinirse Ctrl+Y üçünü de getirir.
- [x] Yazıp Enter'a basınca açılan dokunulmamış kutuda Ctrl+Z önceki yazmayı geri alır; harf yazılmış kutuda yalnız metni geri alır ve sunucuya istek gitmez. Reddedilmiş metni olan açık, dokunulmamış kutuda ne Ctrl+Z ne "Geri al" düğmesi o metni siler.
- [x] §1'in tablosundaki her hal sınanır. Hiçbirinde son yapılan atlanıp eskisi değişmez.
- [x] Geri alma beklerken aynı hücreye ekrandaki değerin aynısı yazılır ya da Delete'e basılır: son yazılan kalır, "başkası değiştirdi" sorulmaz; numara ve firma hücresinde de. Araya gerçekten başkası yazmışsa sorulur.
- [x] Ctrl+Z beklerken başka hücreye ya da aynı hücreye yazılan durur. İlk geri alma olmazsa sıradaki basışlar düşer, daha eski hücre değişmez ve bu söylenir. İkinci basış beklerken üstüne yeniden yazılan hücre geri alınmaz; bağlantı yokken Ctrl+Z, Ctrl+Y, sonra başka hücreye yazma dizisinde üçü de yerini bulur.
- [x] Reddedilen, aranan ve eksik yeni satırda Ctrl+Z hiçbir hücreyi değiştirmez; satır önceki satırın izometrisiyle kaydolmaz. Açılış atlanmaz, cümlesi çıkar: yolda iken basılıp sonra reddedilende, "Yeni" penceresinden açılanda ve sonucu bilinmeyende de.
- [x] Geri alması 503 alan ya da sürekli 500 alan kişide başka satırların yazmaları kaydolur; beş hatadan sonra kaydın kendi sırası da sürer. Cevabı kaybolan geri alma aynı kimlikle yinelenir ve bir kez yapılır.
- [x] Araya başkası yazmışsa onun değeri kalır ve §4'ün cümlesi çıkar. Her kodun iki dilde cümlesi vardır; 403 ve 404 kaydın öteki bekleyen yazmalarına dokunmaz.
- [x] Yetki değişince iletide, işarette ve sonraki cevapta değer kalmaz. Başka tablodaki yazma geri alınmaz; aynı sekmede başka kişi girince önceki kişinin adımları yoktur.
- [x] Rota 13'ün `record` cevabında, tekrar cevabında da, kişinin görmediği alan ve kayıt yoktur. §9'un ilk iki süresi ölçülür.

**6-4a-2**

- [x] Yeni satırın geri alınması sormadan silmez, tablodan ya da "Yeni" penceresinden açılmış olsun; "Vazgeç" hiçbir şeyi değiştirmez. Başkasının dokunduğu kayıt silinmez ve nedeni söylenir. Son hücresi ad olan yeni satırda önce ad geri alınır, soru sonra çıkar.
- [x] Cevabı gelmemiş açılışta soru basıldığı anda çıkar; bekleme bitince pencere açılmaz ve yazılan harfler hücresine gider.
- [x] Silinen satır "Silindi" yazar; yinelenen satır geri gelir ve yazılabilir. Silme yetkisi olmayanda "Yinele" çizilmez, soruda bu yazar, eski hücre adımları da yinelenmez.

**6-4b**

- [x] Her değişikliğin kişisi, saati, alan adı, eski ve yeni değeri doğrudur; ekranda kimlik görünmez.
- [x] Gizli alanlı rolün cevabı, alanı hiç olmayan tanımınkiyle aynıdır (adlar ve listeler dahil). Dar rol "Başka firmadan bir kişi" görür.
- [x] Bağ değişikliği tek satırdır; iki sayfaya bölünen işlem bir kez görünür ve açılışın sayısı eksik yazılmaz. §7'nin ad tablosundaki her satır sınanır: bağın ek alanı, tablo hücresi, serbest satır.
- [x] Kaydolmamış satırda "Geçmiş" yoktur; ekran okuyucu düğmeyi bulur. Panel kapanınca odak aynı hücrededir ve yazma oradan sürer. 390 piksel genişlikte taşma yoktur. İlk 50 değişiklik 1 saniyede gelir.

**6-4c**

- [x] Eski değer olağan yazma olarak kaydolur, Ctrl+Z onu geri alır; arada başkası değiştirdiyse bugünkü soru çıkar.
- [x] Yazılamayan, tabloda olmayan ve değeri söylenmeyen alanda düğme yoktur.

### Testler

- **Rastgele:** `write-store-random.test.ts`, `writing-random.test.tsx` ve `new-rows-random.test.tsx` dizilerine "geri al" ve "yinele" adımları girer; bunlar beklerken aynı ve başka hücreye yazma (ekrandakinin aynısı ve Delete dahil), art arda basış, kaybolan cevap, 503, 500, araya giren kişi ve yetki değişikliği de dizidedir. Beklenen hal elle tutulan değer yığınından hesaplanır. Değişmez: her an ekrandaki değer ya sunucudaki ya bekleyendir; kişinin son yazdığı sessizce kaybolmaz; son yapılan atlanmaz.
- **Gerçek sunucu:** `write-queue.db.test.ts` yanında iki kişiyle: araya giren yazma, silinen kayıt, değişen yetki, kaybolan cevap, numara değiştirip geri alma; rota 13'ün `record` cevabı gizli alanlı ve dar kapsamlı rolle.
- **Tarayıcı:** `e2e/tests/undo.spec.ts` (yaz, Enter, Ctrl+Z, Ctrl+Y; 6-4a-2 ile yeni satır ve soru) ve `history.spec.ts`. Kutudaki Ctrl+Z yalnız gerçek tarayıcıda sınanabilir.
- **Bozma**, her biri en az bir testi düşürmelidir. _Hücre ve sıra:_ kutu dokunulmuşken tabloya geçmek; dokunulmamış kutuyu `cancel` ile kapatmak; etkin hücreyi geri alınana taşımak; kaydedilme sırasına göre geri almak; reddedileni ya da kaydolmamış satırı atlamak; yeni satırın hücresini kuyruktan çıkarmak; kuyruktan çıkarılanı yineleneceklere koymamak. _Bekleyiş:_ basışı cevap gelince "son yapılana" bağlamak; ilki olmayınca ötekileri işlemek; aynı değeri "değişmedi" diye atmak; tabanı cevaptaki değerle değiştirmek; yinelenen yazmaya tabanı ekrandan vermek; basışı yalnız kimlikle karşılaştırmak; sürümü ilerletmemek; olmayan geri almada yinelenecekleri silmek; yeni `requestId` ile yinelemek; 503'te bütün kuyruğu durdurmak; 403'te kaydın öteki yazmalarını düşürmek; yetki değişince iletiyi bırakmak. _Silme ve geçmiş:_ sormadan silmek; soruyu cevap gelince açmak; geçmişte gizli alanın adını ya da satırın UUID'sini yazmak.

### Deneme adımları (proje sahibine)

- **6-4a-1:** Weld log'da bir WPS'i değiştirin, Enter'a basın, Ctrl+Z'ye basın: eski değer dönmeli ve altta yazmalı. "Yinele"ye basın. İkinci tarayıcıda başka kişiyle aynı hücreyi değiştirip ilkinde Ctrl+Z deneyin: onun değeri kalmalı.
- **6-4a-2:** Yeni bir satır açıp kaydedin ve Ctrl+Z'ye basın: silmeden önce sormalı. "Kaydı sil"e, sonra "Yinele"ye basın: satır geri gelmeli.
- **6-4b:** Değiştirdiğiniz satırda altta "Geçmiş"e basın: kim, ne zaman, neyi neye çevirmiş okuyun. Taşeron kullanıcısıyla aynı satırı açıp farkına bakın.
- **6-4c:** Geçmişte eski bir tarihin yanında "Eski değeri yaz"a basın; tabloda döndüğünü görün.

## Gerekçe

- Ctrl+Z yalnız kişinin kendi son yaptıklarını geri alınca sonuç hep tahmin edilebilir; başkasının işi ancak görerek, geçmişten değiştirilir.
- Bütün kurallar sunucuda zaten yazılı ve sınanmıştır; ekran neyin geri alınacağına ikinci bir hesapla karar vermez.
- Eski değere dönmeyi olağan yazma saymak yeni yetki, yeni çakışma kuralı ve yeni rota gerektirmez.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Geri almayı bütün kuyrukta tek başına göndermek | Hata alan tek bir geri alma bütün satırların kaydını durdururdu |
| Geri almayı eski değeri yeniden yazarak yapmak | Açılan kaydı, numaraya bağlı kayıtları ve toplu işlemi geri alamaz; geçmişte "geri alma" görünmez |
| Geri alınan hücreye kendiliğinden gitmek (Excel) | Cevap beklerken yazılan harfler başka hücreye düşerdi |
| Eski değeri cevap gelmeden göstermek | Atlanırsa değer iki kez oynar; süre zaten kısadır |
| Projenin bütün tablolarında tek geri alma sırası | Kişi görmediği tabloyu değiştirirdi |
| Adımları sayfa yenilenince de tutmak | Yenilenmiş sayfada kişi neyi geri alacağını bilemez; geçmiş paneli aynı işi görerek yapar. Sahada istenirse sonra |
| Geçmişte "bu işlemi geri al" | Kaç satıra dokunduğu o panelde görünmez; son değişiklik değilse çalışmaz |
| Tablonun üstünde beliren ileti kutusu | En alttaki satırları, yani yeni satır girilen yeri örterdi |

## Bilinen sınırlar

- Sayfa yenilenince Ctrl+Z adımları kaybolur; kaydedilmiş değerler geçmiş panelinden döner. Yenilemeden önce silinmiş satır "Silinenler" penceresinden döner (karar 0023, "NK-3" §3).
- Numara, açılış ve silme geri almaları tek başına gider: sunucu doluysa (503) o sırada yazılan öteki hücreler de onu bekler, kaybolmaz. Kaydolamayan eski bir yeni satır, sırası gelince Ctrl+Z'yi durdurur; kişi onu tamamlayınca ya da ondan vazgeçince sıra ilerler.
- Numarası değişen kaydın geri alınması bağlı kayıtları da değiştirir; tablodaki öteki satırlar sonraki okumada yenilenir.
- Kod 403 iken nedeni ayrıntılı söylenemez: sunucu hangi koşulun tutmadığını bilerek söylemez (karar 0019 §6).
- Çok bağlı hücre, tablo satırı ve dosyada "Eski değeri yaz" yoktur; Ctrl+Z hepsinde çalışır.

## 6-4a-1'in notları (25 Aralık 2026)

Tabloda Ctrl+Z ve "Geri al" kişinin son yazdığı hücreyi eski değerine döndürür, Ctrl+Y ve "Yinele" yeniden yazar. Yalnız var olan kaydın hücreleri; satır açılışını geri almak 6-4a-2'dir.

| Yer (`apps/web/src/grid/write/`) | İçerik |
| --- | --- |
| `steps.ts` | Adımlar ve sırası; saf. Sıra sayaçla tutulur (`place`), saatle değil: iki yazma aynı anda olabilir |
| `undoing.ts` | Basışın adımı ne yaptığı ve geri almanın cevabı; saf. Basışlar `Steps.presses` içindedir, ikinci bir kuyruk değildir |
| `pending.ts` | Geri alma kuyrukta `kind: 'revert'` satırıdır, kendi hücresi yoktur; ne getireceğini `revert.brings` söyler. "Bu hücrede ne durduğu bilinmiyor" sorusu ona bakar (`comingTo`) |
| `undo-codes.ts`, `undo-notice.ts`, `undo-text.ts`, `messages-undo.ts` | Kodlar, iletinin değerleri ve cümlesi. Motorun yeni bir kodu `undo-queue.db.test.ts` içinde, cümlesiz kod `undo-text.ts` içinde derlenmez |
| `UndoStatus.tsx` | Durum satırındaki ileti ve iki düğme; yazma kodunun parçasında yüklenir |

Tuş ile düğme tek yoldan geçer: `use-editing.ts` içindeki `step`, o da `GridWrites.step`. Açık kutunun kapanması ve bekleyen harfler orada çözülür.

**Kararın sustuğu yerde seçilenler**

- **"Yinele" düğmesine basılırken kutuda yazı varsa** hiçbir şey yapılmaz: yazı kaybolurdu. "Önce açık hücredeki yazınızı Enter ile bitirin ya da Esc ile bırakın." yazar. Bekleyen harfler varken Ctrl+Y de harflere dokunmaz.
- **Yinelenecekler tablo başınadır.** Başka tabloya yazmak bu tablonun yinelenecek adımını silmez; araya giren değişikliği sunucu ya da olağan soru yakalar. Listeden "Yeniden dene" denen yazma, kendi tablosunun adımıdır.
- **Üstüne yazıldığı için düşen basış** (sırası gelmeden yeniden denenen ya da yinelenmeyi bekleyen yazma) da söylenir ("bu arada değişti; geri alınacak bir şey kalmadı") ve ardındakileri düşürür: onlar basılırken yeni yazılan yoktu.
- **Kuyruktan çıkarılmış yazma beklerken aynı hücreye yeni bir şey yazılırsa** yineleme yazılana dokunmaz; ikisi tek adımdır.
- **Yan hücreler.** Geri alma sırasında araya kimse girmediyse (sürüm bir artmış) cevaptaki kaydın tamamı uygulanır ve arkada bekleyen yazmaların karşılaştırma tabanına eklenir. Sunucu geri alırken başka bir hücreyi de değiştirirse kişiye kendi geri alması sorulmaz.
- **Kuralın yazdığı hücreler** (karar 0030; NK-4a ile birleşirken kesinleşti). Çapla dolan oran çapla birlikte döner ve yinelenir, tek adımdır.
  - İleti yalnız kişinin yazdığı hücreyi söyler ve yalnız onu işaretler: "Geri alındı. W07, Diameter: 24 in → 2 in". Oranın değiştiği hücrede görünür, ayrıca yazılmaz. Başkası oranı değiştirdiyse onun değeri kalır, bu da yazılmaz.
  - Geri alma ya da başka bir yazma beklerken aynı kaydın herhangi bir hücresine yazılan, ekrandakiyle aynı olsa da sıraya girer (`mayChange`, `isFollowed`). Sonunda bir şey değiştirmediği anlaşılırsa istek gitmez; o ana kadar basılan Ctrl+Z onu geri alır.
  - Kuyruğa geri konan yazma, basıldığı andaki yerine girer. Sona girseydi, sonradan boşaltılan oranı çap yeniden doldururdu.
  - Kişinin yazdığı oran geri alınırken çapı başkası değiştirmişse sunucu bugünkü kuralın değerini yazar ve eski değer dönmediği için `changed` der. İşlem yapılmıştır: adım yinelenebilir kalır, ardındaki basışlar işlenir (`Notice.instead`). Cümle: "Geri alındı. W07, VT oranı: yazdığınız değer kaldırıldı; şimdi kuralın değeri duruyor: %50." Uyan kural yoksa "…; hücre şimdi boş, uyan bir kural yok."
    - Kişi hücreyi boşaltmışsa cümle "hücreyi boşaltmıştınız; …" diye başlar.
    - "Kuralın değeri" yalnız emin olunca denir (`isOfRule`): kişi o sütunda kural olduğunu görüyorsa (`create.byRule`, karar 0030) ve duran değer alanın varsayılanı değilse. Yoksa "hücrede şimdi %100 duruyor." yazar.
    - Cevap kaybolup tekrar cevabı gelmişse de bu son cümle yazılır; duran değer kişinin sayılmaz, üstüne sorulmadan yazılmaz.
    - Göremediği değer söylenmez: "Geri alındı. W07, VT oranı".
- **Geri alma beklerken aynı hücreye yeni bir şey yazıldıysa** biten geri almanın iletisi çıkmaz: hücrede artık yeni yazılan durur. Olmayan geri alma yine söylenir.
- **Sonucu bilinmeyen geri alma** kuyrukta, kimseyi bekletmeyen bir satır olarak durur; kayıt yeniden okununca kalkar. O zamana kadar hücreye yazılan her değer gönderilir.
- **Araya giren değişiklikte** de hücre işaretlenir (onaylı telefon resmindeki gibi).
- **Yalnız bu kaydı değiştirmiş işlem, kayıt silinmişse** sunucudan 404 alır; cümle "bu kayıt artık size açık değil"dir. "Silinmiş" yalnız kişi çöp kutusunu görüyorsa ve işlemde başka kayıt da varsa gelir (karar 0019 §6).

**Ölçüm** (`node bench/records/run.ts --undo`; 100.000 kaynaklı proje, HTTP ile, yedi ölçümün ortancası): tek hücre 97 ile 119 ms (en uzun 139; sınır 500). Dört kişi ara vermeden 1.000'er kayıt yazarken 290 ms (en uzun 380; sınır 1.000), o sırada başka satıra yazılan hücre 67 ile 166 ms. Toplu yerlerin dördü de doluyken hiç 503 gelmedi: tek hücrelik işlem için **ayrı yer gerekmiyor** (§7, madde 4). Tarayıcıda, küçük projede: ilk tepki 6 ms (sınır 200), eski değerin görünmesi 161 ms (`undo.spec.ts` ikisini de sınar).

Testler: `write-store-undo`, `write-store-undo-rules` (kuralın yazdığı hücre), `steps` (açılışın sırası), `undo-text`, `undo` (tuşlar, düğmeler, kutu) ve `undo-random` (elle tutulan değer yığınıyla: her hücre sonunda, her basış ve yazma o anda olmuş gibi durur; `UNDO_RUNS` ile uzun koşu; bir kez düşmüş dizi `FALLEN` listesine yazılır ve her koşuda yeniden denenir); `write-store-random`, `writing-random` ve `new-rows-random` dizilerinde geri al ve yinele adımları; sunucuda `records-undo.db.test.ts` (rota 13'ün `record` cevabı, gizli alan ve görünmeyen kayıt) ve `undo-queue.db.test.ts` (iki kişi, kaybolan cevap, değişen yetki, numara); tarayıcıda `e2e/tests/undo.spec.ts`.

**Bilinen**

- Numaralar iletide son parçasıyla yazılır ("W07"): iki spool'un W07'si iletide aynı görünür, işaretli hücre ayırır.
- Art arda basışlarda yalnız sonuncunun iletisi kalır.
- Yetki değiştikten sonra satır henüz yeniden okunmadan geri alma gönderilirse, o sırada aynı satıra yazılmış numara için kişiye kendi geri alması "yanındaki değişti" diye sorulabilir. Hiçbir değer ezilmez, soru fazladandır (bekleme listesinde). Satırların arada yeniden okunması artık bunu sordurmaz; geri gelen kayıtta da (26 Aralık 2026, `outOfBin`): karşılaştırma, isteğin ilk gönderildiği sürümle yapılır.
- Bir yinelemenin yerine kuralın başka değeri gelirse (yalnız boşaltılmış hücrede, araya hem çap hem kural değişikliği girmişse) "Yinelenmedi" yazar ve adım düşer; duran değer doğru söylenir.

## 6-4a-2'nin notları (25 Aralık 2026)

Yeni açılan satırda (tablodan ya da "Yeni" penceresinden) Ctrl+Z ve "Geri al" önce sorar, onaylanırsa kaydı siler; "Yinele" geri getirir. Sunucu değişmedi: rota 13 kaydın açılışını zaten geri alıyordu.

| Yer (`apps/web/src/grid/write/`) | İçerik |
| --- | --- |
| `undoing.ts` | Soru, kuyruktaki basışın halidir (`Press.question`): `open` iken basış hiçbir şey yapmaz, `yes` olmadan açılış geri alınmaz. Cevabı `questionAnswered` işler |
| `undo-opening.ts` | Silmenin ve geri getirmenin cevabı; saf |
| `undo-press.ts`, `undo-behind.ts` | `undoing.ts` dosyasından ayrılan ortak işlevler: basışın bitmesi ve düşmesi, arkada bekleyen yazmaların tabanı |
| `UndoQuestion.tsx` | Pencere (`ConfirmDialog`), yazma kodunun parçasında yüklenir |
| `WriteState.deleted` | Bu kişinin geri almasıyla silinen kayıtlar; `closed` kümesinden ayrıdır |

**Kararın sustuğu yerde seçilenler**

- **Soru açıkken** ne basış ne harf bir şey yapar. Tablo ekrandan giderse (geri tuşu, oturum) soru düşer; dönünce pencere kendiliğinden açılmaz.
- **Önündeki geri alma olmazsa** soru kapanır ve "Sonraki basışınız da işlenmedi." yazar: basışların ortak kuralı budur.
- **Basıldığında gönderilmemiş satır sırası gelince kaydolmuşsa** silinmez: "Geri alınmadı. W22 satırı bu arada kaydedildi; silmek istiyorsanız yeniden basın."
- **Silinmeyi beklerken o satıra yazılan** kaybolmaz: kayıt silinince hata listesine "bu kayıt silinmiş" nedeniyle düşer. Arkasında basılmış bir "Yinele" varsa onu bekler ve geri gelen kayda yazılır.
- **Silme yetkisi** kaydın satırından okunur (`can.delete`). Yetki değişince unutulur; o zaman soru "Silineni geri getiremeyebilirsiniz." der, sunucu geri getirmezse nedeni yazar.
- **Silinen satır** sayıya girmez, içine yazılamaz ve sonraki yeni satıra değer taşımaz; numarası da yeniden önerilebilir.
- **Geri gelen satır**, liste arada yeniden okunmuşsa listenin altında, "Yeni satırlar" bölümünde görünür; sonraki okumada yerine geçer. Numarası açık mavi işaretlenir.
- **Geri gelirken bir bağının hedefi silinmişse** kayıt yine gelir; hangi hücrenin gelmediği ayrıca söylenir.
- **Yineleme sırası:** önce kayıt, sonra içindeki hücreler gelir.
- **"Silindi" numaranın altında durur:** yanında çoğu tabloda yer yoktur.

Kuraldan dolan oranlar kayıtla birlikte gider ve çöpe gittiği haliyle döner; kural arada değişmiş olsa da yeniden hesaplanmaz (karar 0030 §6, gerçek sunucuyla sınandı).

Testler: `write-store-opening` (soru, sıra, kaybolan cevap, yetki, arkada yazılan), `steps`, `undo-text`, `undo` (pencere, odak, soluk satır); `undo-random` dizilerinde kayıt açma, silme ve geri getirme (her silmenin ardında bir onay olmalıdır), `new-rows-random` dizilerinde aynısı ekranda; sunucuda `undo-queue.db.test.ts` (iki kişi, `qc_inspector`, bağlı kayıt, kural); tarayıcıda `undo.spec.ts`.

**Bilinen**

- Düğmelerin sırası projedeki öteki sorularla aynıdır ("Kaydı sil", "Vazgeç"); onaylı resimde ters duruyordu.
- Yetki tam geri getirme yoldayken değişirse satır, liste yeniden okunana kadar görünmeyebilir.

## 6-4b'nin notları (25 Aralık 2026)

Kişi, bulunduğu hücrenin yanındaki "Geçmiş"e basar ve satırda kimin neyi ne zaman değiştirdiğini okur. "Eski değeri yaz" 6-4c'de geldi (aşağıda).

| Yer | İçerik |
| --- | --- |
| `libs/engine/src/access/past-fields.ts` | Söylenen değişikliklerin adı, tipi, birimi, listesi; sürüm başına bir kez derlenir (`compiled.past`). Ad üreten parçalar `column-names.ts` içindedir (`nameInField`) |
| `records/read/record-history.ts` | Sayfayı süzgeçten geçtikten sonra `past` işlevine verir; başka kaynaktan ad almaz |
| `apps/web/src/grid/history/` | Panel; ayrı yüklenir. `history-lines.ts` saf hesap (işlemler, bağın iki satırı, sayfa sınırı), `history-text.ts` yazılış, `use-history.ts` okuma |
| `grid/use-row-history.tsx`, `row-history.ts` | Düğme, panelin açılıp kapanması, telefonun bölmesine giden yol (`OpenHistory`). `GridPanel` ile `StatusRow` yalnız sonucu çizer |

**Kararın sustuğu yerde seçilenler**

- **Cevap damga (`stamp`) taşır.** Tablonunkinden farklıysa hiçbir satırı gösterilmez, tablo yeniden okunur ve panel onunla kapanır. Yoksa yetkisi değişen ya da başka sekmede başkasıyla girilen kişi, eski yetkiyle açılmış panelde yeni sayfa okurdu.
- **`opened`:** bölünmüş açılışın ilk sayfasında `@created` satırı yoktur; onu sunucu söylemeseydi ekran elli alanlık bir düzenleme gösterirdi. Açılma zamanı kendisine kapalı olan kişi bunu da almaz.
- **`{ "unshown": true }`:** var olan ama söylenemeyen değer (dosya; tipi sonradan değişmiş alan) eskiden `null` geliyordu ve ekran "boş" yazardı. Şimdi "Burada gösterilemiyor" yazar.
- **Çok bağlı alan** (`many`) "eski → yeni" yazmaz: orada kalanlar söylenmediği için "boş → K-014" yanlış olurdu. "Eklendi: K-014", "Çıkarıldı: K-015" yazar.
- **Sayı yalnız kişinin doldurduklarıdır.** Programın yazdıkları ve tablo satırları sayılmaz; açılınca en altta "kendiliğinden" ile dururlar.
- **Tablo satırı:** "Satır eklendi", "Satır silindi", "Satırın yeri değişti". Adı bugünkü yeridir; silinmiş satırla yerine gelen aynı adı taşıyabilir.
- **Listede artık olmayan seçenek** kimliğiyle değil "Burada gösterilemiyor" ile yazılır.
- **Açık hücreden basınca** içindeki, panel açılırken yazılır; kaydolunca panel kendini baştan okur, son yazılan en üstte görünür. Bu okuma sürerken "Daha eskiler" beklenir; okuma düşerse "Yeniden dene" de baştan sorar. Okunamayan metin hücresinde durur.
- **Panelin kodu yoldayken** açık hücre açık kalır ve yazılan harfler ona gider (karar 0024 §1). Bir tuşa basan ya da bir yere dokunan kişinin üstüne panel açılmaz: yarım metin kaydolurdu.
- **Kapanınca** (çarpı, Esc, panelin dışına basmak; paneldeki yazıyı seçerken fareyi dışarıda bırakmak kapatmaz) kişi aynı hücrededir; satır o sırada listeden gitmişse hiçbir hücrede değildir ve yazdığı bir yere gitmez.
- **Silinmiş ya da kapanmış kayıtta** panel bunu söyler, tablo satırlarını yeniden okur.
- `ANSWER_FORM` artmadı: tablonun tanımı, satırları ve sayısı aynı cevabı verir.

**Ölçüm** (`node bench/records/run.ts --history`; 100.000 kaynaklı proje, 20.000 kez değişmiş tek kaynak; sunucuda sınır 300 ms): ilk 50 değişiklik veritabanında 30 ile 33 ms, 4.000. değişiklikten sonraki 50 için 27 ile 35, HTTP ile 53 ms (7 KB). Tarayıcıda, küçük projede, basıştan ilk satıra 0,11 sn.

Testler: motorda `records-history.db.test.ts` (§7'nin ad tablosu, on gizli alan için "alan hiç yokmuş" ile bire bir aynı cevap), `operation-random.db.test.ts` (rastgele dünyalarda her sayfanın adları elle hesaplanır: `nameByHand`); sunucuda `records-undo.db.test.ts` (hazır paketin adları, NDT firmasının görmediği alan ve firma); ekranda `history-lines`, `history-text`, `history-panel`, `modules/table-history` ve `writing-random` (yazarken geçmişi açıp kapama adımı); tarayıcıda `e2e/tests/history.spec.ts` (iki kişi, klavye, geç gelen panel, 390 piksel).

**Bilinen**

- Bağın ek alanında (`Welds, Result`) hangi bağlı kaydın olduğu yazmaz: §7'nin tablosu böyledir. Çok kaynaklı raporda satırlar birbirine benzer.
- Bağlı kaydın numarası tam yazılır ("ISO-1001 / SP-02"); tablo satırda zaten görüneni atar ("SP-02").
- Telefonda geri tuşu paneli kapatmaz, tablodan çıkarır; öteki pencereler de böyledir (`docs/bekleme-listesi.md`).

## 6-4c'nin notları (25 Aralık 2026)

Geçmişte eski bir değerin yanındaki "Eski değeri yaz"a basınca panel kapanır, kişi o hücreye götürülür ve eski değer olağan bir hücre yazması olarak kaydolur. Sunucuda hiçbir şey değişmedi.

| Yer (`apps/web/src/grid/`) | İçerik |
| --- | --- |
| `write/old-values.ts` | Düğmenin koşulları ve yazılacak değer; saf |
| `write/cell-writes.ts` | `restorable` ile `restore`; ikisi de aynı koşulu sorar. Yazan yine `store.write` ve `store.lookUp`'tır |
| `history/history-lines.ts` (`pastCells`) | Satırın hücresi ve o hücrenin geçmişteki en yeni değeri |
| `use-row-history.tsx`, `GridPanel.tsx` (`onCell`) | Panelin kapanması, sütunun görünür olması, hücreye gidiş |

**Bugünkü değer panelde okunandır, tablodaki satır değil.** Satır geçmişten eski olabilir: başkası değeri değiştirmiş, tablo yenilenmemiş, kişi yeni değeri panelde okumuştur. Bu yüzden:

- "Eski değer bugünkünden farklı mı" sorusu ve yazmanın tabanı, o hücrenin geçmişteki en yeni değerine bakar (`CellAt.stood`). Geçmiş onu söylemiyorsa (silinmiş hedef, gösterilemeyen değer) satırınkine bakılır.
- Satır eskiyse ilk istek satırın kendi sürümüyle gider ve reddedilir (`Pending.isRowOlder`); sunucunun verdiği kayıt panelde okunanla karşılaştırılır. Bedeli yalnız bu halde bir istek fazlasıdır. Panelde okunan değerin üstüne sorulmadan yazılır, okunmayan bir değerin üstüne yazılmaz: olağan "bir başkası değiştirdi" sorusu çıkar.
- Panel açıkken kaydın sürümü değişirse geçmiş baştan okunur. Cevap gelene kadar düğmeler soluktur ve basılınca bir şey yapmaz.

**Kararın sustuğu yerde seçilenler**

- **Gizli ya da katlı sütun** görünür yapılır ve kişi oraya götürülür; "Hücreye git" de böyle yapar. Görünmeyen bir hücreye yazıp susmak yanıltırdı. Sütun sonra "Sütunlar"dan yine gizlenir.
- **Hücrede kaydedilmemiş yazı varsa** (reddedilmiş, soru bekleyen, bağlantı bekleyen) düğmenin yerinde "Bu hücrede kaydedilmemiş yazınız var" yazar. Yazı yoldaysa düğme kısa süre çizilmez, kaydolunca döner.
- **Numaranın her parçası** (Isometric ve Spool dahil) düğmesizdir.
- **Kaydın açılışında** düğme yoktur: ondan önce bir değer yoktu. Zorunlu alanın "boş" eski değerinde de yoktur.
- **Yarısı sonraki sayfada olan işlemde** düğme yoktur: bağın biten satırı gelmeden "boş" okunurdu ve düğme hücreyi boşaltırdı.
- **Bağ, firma ve kişi** kimliğiyle yazılır, ad aranmaz. Kaydı başka taraflara açan firmada olağan soru çıkar: geçmiş bunu söylemediği için sunucuya sorulur.
- **Satır o sırada listeden gitmişse** değer yine yazılır, kişi başka hücreye götürülmez.
- **Çift basış** bir kez yazar: ikinci basış kapanan panelin altındaki hücreye düşmesin diye düğmenin yeri yarım saniye boş bir örtüyle kapalı kalır (`history/second-press.ts`).
- **Kuraldan dolan oran** yazılınca kişinin değeri olur; çap sonra değişse de kalır (karar 0030).

Testler: `history/write-old.test.tsx` (düğmenin koşulları, yazma, araya giren kişi, kaydedilmemiş yazı, adlar), `history-lines` (`pastCells`), `writing-random` (geçmişten yazma adımı); tarayıcıda `history.spec.ts` (yaz, Ctrl+Z, kaynakçı, iki kişi, görülmeyen kaynakçı, çift basış, telefon) ve `undo.spec.ts` (kuralın oranı).

**Bilinen**

- Kişinin görmediği bir kayda giden eski bağ geçmişte hiç söylenmez; satır "boş → K-014" okunur ve düğme hücreyi boşaltır. Yapılan, yazandır; başka türlüsü gizli bir şey olduğunu söylerdi.
- Artık seçilemeyen seçenek ya da projeden ayrılmış kişi sunucudan olağan reddi alır ve listede durur.

## "Uygula"dan sonra Ctrl+Z (26 Aralık 2026)

Proje sahibinin kararı: kural tablosunun üstündeki şeritte (karar 0030 §5, 4c) "Uygula" dendikten sonra Ctrl+Z, uygulamanın değiştirdiği kayıtları eski haline döndürür. Önceki hali uygulamayı atlıyor, ondan önce yazılan kural hücresini geri alıyordu: kayıtlar yeni oranda, kural eski oranda kalıyordu. §1'in değişmez kuralı burada da geçerlidir.

**Uygulama bir adımdır.** "Uygula"ya basıldığı anda, basılan tablonun adımları arasına girer ve yeni bir yazma gibi yinelenecekleri siler. Hiçbir kaydın adımı değildir. Geri alan tek yer şerittir (`standing-run.ts`): Ctrl+Z de şeritteki "Geri al" da aynı isteği aynı yerden gönderir, sonucu ikisine de oradan gelir. Biri başlatınca öteki bunu görür; iki istek gitmez.

| Son yapılan "Uygula" ve şu haldeyse | Ctrl+Z ne yapar |
| --- | --- |
| Uygulanıyor (kendiliğinden yinelenen de) | Hiçbir şey; "Kurallar kayıtlara uygulanıyor, bitince geri alabilirsiniz" der |
| Uygulandı | Geri almayı şeritte başlatır; alttaki satır "Kuralların değiştirdiği kayıtlar geri alınıyor" der, bitince sonucu kısaca söyler |
| Uygulanıp uygulanmadığı bilinmiyor, şeritte "Yeniden dene" var | Hiçbir şey; önce oraya basmasını söyler. Adım yerinde kalır |
| Bilinmiyor ve "Yeniden dene" kalkmış (kişi sonra kural yazmış ya da uygulama yetkisi kalkmış) | Hiçbir şey geri alınmaz; bilinmediğini söyler ve adım düşer (sonucu bilinmeyen silmedeki gibi) |
| Hiçbir şey yazmadı (reddedildi, kurallar değişmiş, değişecek kayıt kalmamış, yer yok) | Adım yoktur; daha eskisi son yapılandır. "Yeniden dene" onu yeni bir adım yapar |
| Geri alınıyor (hangisinden başlatılmış olursa olsun) | Hiçbir şey; aynı sözü söyler. Daha eskisine dokunmaz |
| Geri alınıp alınmadığı bilinmiyor | Hiçbir şey; önce şeritteki "Yeniden dene"ye basmasını söyler. Şerit yetkiyle birlikte kalkmışsa yeniden geri alır; daha önce geri alındıysa sunucu bunu söyler |
| Geri alma yer bulamadı ya da reddedildi, hiçbir kayıt değişmedi | Aynı isteği yeniden gönderir |
| Geri alındı (hangisinden olursa olsun) | Daha eski adımı geri alır |
| Başkası geri almış, yetki kalkmış ya da geri dönecek kayıt kalmamış | Bunu söyler, adım düşer; daha eskisi sonraki basışındır |

- **Uygulamadan sonra bir şey yazıldıysa** önce o geri alınır, sonra uygulama. Kural yazılınca şeritteki "Geri al" düğmesi gider (4c), Ctrl+Z'nin adımı durur: aynı işlemi geri alır.
- **Bilinmeyen adım da sırasını bekler.** Önünde yolda bir basış varsa adım basıldığı anda düşmez; sırası gelince söylenir ve ardındaki basışlar da düşer (§2). Hızlı basan, yavaş basandan daha geriye gidemez.
- **Bilinmeyen sonucu ekran sormaz, sunucu bilir:** aynı istek kimliğiyle yapılmış uygulamayı kurallara bakmadan önce bulur. Aynı isteği körlemesine yeniden göndermek, kurallar bu arada eski haline döndüyse onları yeniden uygulayabilir; bunun için yalnız soran bir yol gerekir (bekleme listesi). O zamana kadar yavaş basan da kayıtları yeni, kuralı eski oranda bulabilir ve bu ona söylenir.
- **Geri alma sürerken yazılan** daha yenidir, Ctrl+Z onu geri alır.
- **Önünde bekleyen basış varsa** (bir hücrenin geri alması yolda) uygulamanın geri alması sırasını bekler; sonraki Ctrl+Z'ler yine "geri alınıyor" der. Öndeki olmazsa o da düşer (§2).
- **Şeritte başka bir iş sürüyorsa** (aynı kural türünün başka tablosundan başlatılmış) geri alma başlamaz, bu söylenir ve adım durur.
- **Ctrl+Y uygulamayı yinelemez.** Geri alma bitince şerit yeniden sayar; kişi sayıyı görüp yeniden "Uygula" der. Ctrl+Y bunu söyler, uygulama yinelenecekler arasında durur ve ardındakilere geçilmez. Geri alma sürerken de geçilmez. Sıradaki yinelenecek uygulamaysa "Yinele" düğmesi çizilmez, çünkü basınca hiçbir şey yapmazdı; Ctrl+Y tuşu yine söyler.
- **Şerit üstünde de çalışır.** "Uygula"ya basınca odak şeritte kalır; Ctrl+Z ve Ctrl+Y orada da tablonunkidir. Şeritte yazı kutusu yoktur.
- **Soru sorulmaz:** uygulama kayıt açmaz, geri alınması da kayıt silmez.
- **Şeridi olmayan** (uygulama yetkisi olmayan) kişide hiçbir şey değişmez: uygulama onun yaptığı değildir. Sayfa yenilenince uygulamanın adımı da ötekiler gibi gider.

Kodda: adımın hali ve cümleyi seçen her şey `grid/write/rules-step.ts` içindedir (saf). Şerit olup biteni `RulesNews` ile söyler (`StandingRun.follow`), yetki kalkınca `withdraw` ile kimseyi olmayan düğmeye göndermez; kuyruk geri almayı yalnız `undoing` ile ister.

## Proje sahibine sorulanlar

Dördünün de cevabı, 25 Aralık 2026: öneri.

1. Yeni açılan satırı geri alırken silmeden önce sorulsun mu? (Öneri: evet, §3)
2. Geçmişte "Eski değeri yaz" düğmesi olsun mu? (Öneri: evet, §5)
3. Son işlemler listesi toplu işlemlerle birlikte gelse olur mu? (Öneri: evet, §6)
4. Geri alınan hücre ekranda değilse tablo oraya kendiliğinden gitsin mi? (Öneri: hayır, "Hücreye git" düğmesi, §2)
