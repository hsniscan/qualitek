# Karar 0036: Yüklenen dosyadan tabloya yeni sütun (8b)

Durum: **tasarım denetlendi, iki turda bulguları işlendi; ekran taslağı onaylandı**, 2 Ocak 2027 (57, 131, 132, 151, 253 ile 256. kararlar). Dayandığı yerler: karar 0031 ("Tabloyu düzenle"), 0034 (yükleme), 0035 (aktarılan dosya).

Yüklenen dosyada programda olmayan sütunlar listelenir. Yetkili kişi istediklerini işaretler; sütunlar tabloya eklenir ve verileri aynı yüklemede yazılır. Yapay zekâ kullanılmaz.

## 1. Kim, ne zaman

- Sütun ekleyebilen: "Tabloyu düzenle"deki gibi rolleri değiştirebilen (proje yöneticisi, hesap sahibi; 132). `docs/05`'teki "`definition: edit`" sözü böyle düzeltilir. Ötekine sütunlar yalnız bildirilir ve kimden isteneceği söylenir.
- Yalnız yerinde düzenlenen (`edit: "inline"`) tabloda ve yükleme o tabloya yapılıyorken. İkinci girişin (`then`) türüne sütun açılmaz.
- Adım "Sütunlar"dan sonra, karşılaştırmadan **önce**dir. Yükleme açıldıktan sonra tanım değişseydi yükleme `definition_changed` ile dururdu; bu yüzden yükleme bir parça yazdıysa (sürdürme dahil) adım sunulmaz. Yalnız firma açtığı için açılmış, parçası olmayan yükleme sütun eklenmeden önce geri alınır. Eşlemesi bilinen ve "Sütunlar" adımı atlanan dosyada da aday varsa adım gösterilir.
- Aday: başlığı olan, dolu hücresi olan ve tablodaki hiçbir sütuna uymayan sütun (`no_such_column`). Başlığı, kişiye kapalı bir sütunun adıyla aynı olan sütun da "yok" görünür; eklemek istenince ad alınmış çıkar ve cevap bugünkü gibi yalnız "bu ad kullanılamaz" der.
- Daha önce "hiçbir yere" denmiş sütunlar ayrı ve kapalı bir bölümdedir; işaretlenirse saklanan "hiçbir yere" bırakılır.

## 2. Liste

- Hiçbiri işaretli gelmez (253). Satırda dosyadaki başlık, ilk değerler, tablodaki adı ve türü vardır; ad ve tür değiştirilebilir.
- **Ad:** iki katlı başlıkta "Üst, Ad" ("Tamir sonrası RT, Rapor no"); ayraç içindeki birim programın bildiği yedi birimdense (mm, in, m, kg, °C, bar, %) addan çıkar, sayının birimi olur; değilse adda kalır. 60 harfi aşan ad kısaltılmaz, kişi kısaltır. Aynı metin bütün dillere yazılır, kişi düzeltebilir.
- Dosyadaki metin veri sayılır: kimliği sunucu üretir, başlık yalnız etikettir.
- **Taşeron** (254): listenin altında tek kutu, "Taşeron da görsün", işaretsiz. Yalnız görmeyi açar (`see`), yazmayı açmaz ve yalnız `party_kind` değeri `subcontractor` olan roller içindir; "kendi firmasıyla sınırlı rol" ölçütü NDT firmasına da açardı. Kutunun çizilip çizilmeyeceğini sunucu söyler (tabloyu okuyan böyle bir rol ve açma yetkisi, `mayOpen`, varsa). İşveren ve muayene firması kapalı kalır.
- En çok 30 sütun birden eklenir; tablonun 180 sütun sınırı ve günde 50 değişiklik sınırı sürer. Toplu ekleme ve toplu kaldırma günlük sınırda **birer** değişiklik sayılır (yamaların `impact` değeri ortak istek kimliği taşır) (30 ekleyip 30 kaldıran kişi yoksa aynı gün takılırdı). Sınır aşılacaksa önceden söylenir. İlk ekleme paket kurulumunun geri alınmasını bitirir; 0031'deki söz burada da yazar.

## 3. Tür tahmini (255)

Bütün dolu hücrelere bakılır, yalnız örneklere değil; Worker'da yapılır.

0. **Numara gibi duran sütun metindir:** başlığında numara sözü (`no`, `number`, `numara`, `rev`, `code`, `kod`, `tag`, `report`) geçen sütuna sayı ya da liste önerilmez; harfle rakamın karıştığı değerler (HT-01) yalnız listeyi engeller. "Hydrotest no" bugün 12, 13 yazsa da yarın "12A" yazılır ve tür sonradan değişmez.
1. **Evet/hayır:** hepsi evet/hayır sözü ve iki yön de geçiyor (`Evet`, `Hayır`, `Yes`, `No`, `E/H`, `Y/N`). Yalnız "E" ya da yalnız "N" geçen sütun ve `1/0` evet/hayır sayılmaz.
2. **Tarih:** gün ve ay sırası belirsizse yüklemenin bugünkü sorusu sorulur.
3. **Sayı:** sıfırla başlayan kod ("007"), 15 basamaktan uzun sayı ve harf gelen değer varsa metin. Ondalık basamak **en büyük** olandır (en çok 3); fazlası varsa metin önerilir. Excel'in yüzde biçimli hücresi (%10 olarak görünen 0,1) yüklemenin yüzde sorusuna girer, sessizce 0,1 yazılmaz.
4. **Seçenek listesi:** en az 20 dolu hücre, 2 ile 12 arası farklı söz, her söz en az iki kez, hiçbiri 30 harften uzun değil. Büyük küçük harf ve boşluk farkı tek seçenektir, en çok görülen yazım ad olur. Seçenekler satırda görünür ve "listede olmayan söz kırmızı kalır" yazar; kişi metne çevirebilir.
5. Ötekiler metindir. Kişi ve firma önerilmez, kişi seçer.

**Az sayıda uymayan** türü bozmaz: dolu hücrelerin en çok yüzde 2'si ve en çok 20'si uymuyorsa (tek "N/A" gibi) tür yine önerilir, uymayanlar sayısı ve örneğiyle yazılır. Tahmin yalnız öneridir. Seçilen türe uymayan değer 0034'teki gibi kırmızı metin olarak saklanır; metin sütununun almadığı hücre (Excel hatası, çok uzun yazı) "Yazılmayanlar"a girer. Hiçbir değer sessizce düşmez.

## 4. Ekleme

- Tek istek: `POST .../tables/:viewId/columns/many`, gövdede `baseVersionId`, sütunlar (en çok 30), `open`, `confirmed`. Onaysız istek yalnız etkiyi döndürür, 0031'deki gibi.
- **İkinci bir tanım yazma yolu açılmaz:** sunucu 0031'in tek sütunluk hesabını bellekte sırayla uygular, doğrulayıcıyı ve yetki derlemesini **yalnız son tanımda bir kez** çalıştırır (`applyPatch` bugün hep doğrular; 8b-1 doğrulamasız ara adım ekler) (30 ayrı doğrulama 8-17 sn sürüyor ve sunucuyu kilitliyordu), sonra tek veri tabanı işleminde `app_definition_activate_table` işlevini sütun başına çağırır. Hesap işlem açılmadan önce biter; özet ile onay arasında saklanmaz, tanım sürümü değişmediyse yeniden yapılır. Hedef: 30 sütun için 2 sn. Biri reddedilirse hiçbiri eklenmez, hangisinin neden reddedildiği söylenir. Her sütun kendi sürümüdür; veri tabanının "sürüm başına tek yeni alan" kuralı ve sınırlar yerinde kalır.
- Sıra dosyadaki sıradır; sütunlar tablonun sonuna konur.
- Aynı adla ve aynı türle **kaldırılmış** bir sütun varsa yenisi açılmaz, o geri getirilir ve bu söylenir ("Preheat daha önce kaldırılmış, geri getirilecek"); eski değerleri varsa sayısı yazılır. Sütun **eski açıklığıyla** dönerdi: geri getirilen sütun, kutu ne olursa olsun bütün dış rollere **kapalı** döner (veri tabanı aynı sürümde hem geri getirip hem açmaya izin vermez); özet bunu ve açmanın "Roller" sayfasından yapılacağını yazar. "Aynı tür" birimi ve ondalığı da kapsar; mm ile in karışmaz. Türü farklıysa kişi başka ad yazar.
- Projede başkasının süren yüklemesi varsa önce söylenir: sütun eklemek onu durdurur.
- Cevap gelmezse istek yinelenebilir: kimlikler istekten türetilir; bütün liste (ad, tür, seçenekler, açıklık) aynıysa aynı cevap döner, değilse reddedilir. Gövdenin boyu sınırlıdır.
- Başkasının yarım bırakılmış (bir günden eski) yüklemesi için uyarı çıkmaz.

## 5. Yüklemeye dönüş

- Eklenince görünüm yeniden okunur, pencerenin hedefleri yenilenir, dosya yeniden okunmaz. Bunun için Worker'a "hedefleri yenile" yolu eklenir (bugün yok): hedefler yol ile eşlenir, sıra numarasıyla değil; yoksa bir yazım cevabı başka listeye kayardı. Verilmiş bütün cevaplar (başlık satırı, eşleme, tarih sırası, yazım soruları) korunur; yeni sütunlar kendi sütunlarına eşlenir ve saklanan eşlemeye yazılır.
- Aktarılan dosyaya (0035) kişinin eklediği sütun da adaydır. `qk:` yolu tabloda artık olmayan (kaldırılmış) sütun da adaydır; geri getirilirse yolu yeniden tanınır. Bu dosyanın eşlemesi saklanmaz.
- Ekledikten sonra yüklemeden vazgeçilirse §6'daki soru o anda sorulur.

## 6. Geri alma (57, 256)

- Alan eklemek ile veri yazmak ayrı işlemlerdir; yüklemenin geri alınması sütuna dokunmaz.
- Yükleme geri alınınca, onunla eklenmiş ve **boş** kalan sütunlar için sorulur: "2 sütun boş kaldı, tablodan kaldırılsın mı?" Evet, 0031'in "Sütunu kaldır" yolunu tek işlemde yürütür (sütun arşive gider, geri getirilebilir).
- **Boş sayılır:** yaşayan hiçbir kayıtta değeri (kırmızı metni, onay bekleyen önerisi) olmayan sütun. Bu yüklemenin açıp geri almayla çöpe giden kayıtlarındaki değerler sayılmaz, yoksa soru en sık durumda hiç çıkmazdı; başka yolla çöpe gitmiş kayıttaki değer sayılır.
- Sorulmaz: bu yükleme dışında biri yazmış sütun, kaldırma yetkisi olmayan kişi. Düzeni sonradan değişmiş sütun sorulur, çünkü düzenin değişmesi alan başına tutulmuyor ve kaldırma geri getirilebilir.
- Her sütun ayrı değerlendirilir: birinin kaldırılamaması ötekileri durdurmaz, hangisinin neden kaldığı yazar.
- Hangi sütunların bu yüklemeyle eklendiği `import_run`'da durur (göç, `new_fields`); yükleme açılırken bir kez yazılır. İstemcinin sözüne güvenilmez: sunucu, alanların bu projede, bu kişi tarafından ve son bir günde eklendiğini tanım geçmişinden doğrular. Yetki vermez, kaldırırken her koşul yeniden sorulur.

## Parçalar

| Parça | Ne | Denetim |
| --- | --- | --- |
| 8b-1 | Sunucu: toplu ekleme ve toplu kaldırma, `new_fields` göçü, geri almanın sorusu | Sıkı |
| 8b-2 | Worker'da tür tahmini ve adaylar | 8b-3 ile |
| 8b-3 | Liste, ekleme, yüklemeye dönüş, geri alma sorusu | Ekran |

## Kabul ölçütleri

- **N1** `docs/05`, İş 8b'nin beş ölçütü.
- **N2** 30 sütunun 17'ncisi reddedilince hiçbiri eklenmez. İki kişi aynı anda ekleyince biri `definition_changed` alır, cevapları kaybolmaz.
- **N3** Yetkisiz istek reddedilir; yetkisiz kişiye kapalı sütunun varlığı söylenmez.
- **N4** "Taşeron da görsün" işaretsizken hiçbir dış rolün tanımında ve cevabında sütun yoktur; işaretliyken yalnız taşeron görür, yazamaz.
- **N5** Tahmin: "007", "1/0", "3 1/2", karışık tarih, tek sözlü sütun, 13 farklı söz, boş sütun; seçilen türle yazılan değer dosyadakiyle aynıdır ya da söylenir.
- **N6** Ekle, yükle, geri al, kaldır, yeniden yükle: sütun iki kez açılmaz.
- **N8** 30 sütun 2 sn içinde eklenir; sırasında başka isteklerin cevabı 0,5 sn'den çok gecikmez. Tek işlemde art arda sürüm yazmak gerçek veri tabanında ilk test olarak sınanır.
- **N9** Arşivden dönen sütunun eski açıklığı hiçbir dış rolde kendiliğinden geri gelmez; NDT firması "Taşeron da görsün" ile hiçbir şey görmez.
- **N7** Ekleme öncesi verilmiş cevapların hiçbiri yeniden sorulmaz.

## Vazgeçilenler

- **Bir sürümde çok alan:** veri tabanının koruma kuralını gevşetirdi; aynı sonuç tek işlemde sırayla elde edilir.
- **Sütunu veriyle birlikte tek işlem yapmak:** 57. karar ikisini ayırır.
- İki katlı başlık kurmak, kişi ve firma türünü tahmin etmek, `then` türüne sütun açmak: bekleme listesine yazılır.
