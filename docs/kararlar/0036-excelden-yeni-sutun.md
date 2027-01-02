# Karar 0036: Yüklenen dosyadan tabloya yeni sütun (8b)

Durum: **tasarım**, 2 Ocak 2027 (57, 131, 132, 151, 253 ile 256. kararlar). Dayandığı yerler: karar 0031 ("Tabloyu düzenle"), 0034 (yükleme), 0035 (aktarılan dosya).

Yüklenen dosyada programda olmayan sütunlar listelenir. Yetkili kişi istediklerini işaretler; sütunlar tabloya eklenir ve verileri aynı yüklemede yazılır. Yapay zekâ kullanılmaz.

## 1. Kim, ne zaman

- Sütun ekleyebilen: "Tabloyu düzenle"deki gibi rolleri değiştirebilen (proje yöneticisi, hesap sahibi; 132). `docs/05`'teki "`definition: edit`" sözü böyle düzeltilir. Ötekine sütunlar yalnız bildirilir ve kimden isteneceği söylenir.
- Yalnız yerinde düzenlenen (`edit: "inline"`) tabloda ve yükleme o tabloya yapılıyorken. İkinci girişin (`then`) türüne sütun açılmaz.
- Adım "Sütunlar"dan sonra, karşılaştırmadan **önce**dir. Yükleme açıldıktan sonra tanım değişseydi yükleme `definition_changed` ile dururdu.
- Aday: başlığı olan, dolu hücresi olan ve tablodaki hiçbir sütuna uymayan sütun (`no_such_column`). Başlığı, kişiye kapalı bir sütunun adıyla aynı olan sütun da "yok" görünür; eklemek istenince ad alınmış çıkar ve cevap bugünkü gibi yalnız "bu ad kullanılamaz" der.
- Daha önce "hiçbir yere" denmiş sütunlar ayrı ve kapalı bir bölümdedir; işaretlenirse saklanan "hiçbir yere" bırakılır.

## 2. Liste

- Hiçbiri işaretli gelmez (253). Satırda dosyadaki başlık, ilk değerler, tablodaki adı ve türü vardır; ad ve tür değiştirilebilir.
- **Ad:** iki katlı başlıkta "Üst, Ad" ("Tamir sonrası RT, Rapor no"); birim ayraç içindeyse addan çıkar, sayının birimi olur. 60 harfi aşan ad kısaltılmaz, kişi kısaltır. Aynı metin bütün dillere yazılır, kişi düzeltebilir.
- Dosyadaki metin veri sayılır: kimliği sunucu üretir, başlık yalnız etikettir.
- **Taşeron** (254): listenin altında tek kutu, "Taşeron da görsün", işaretsiz. Yalnız görmeyi açar, yazmayı açmaz; bu tabloda kendi firmasının kayıtlarıyla sınırlı dış roller içindir. İşveren ve muayene firması kapalı kalır.
- En çok 30 sütun birden eklenir; tablonun 180 sütun sınırı ve günde 50 değişiklik sınırı sürer. Sınır aşılacaksa önceden söylenir.

## 3. Tür tahmini (255)

Bütün dolu hücrelere bakılır, yalnız örneklere değil; Worker'da yapılır.

1. **Evet/hayır:** hepsi evet/hayır sözü (`Evet`, `Hayır`, `Yes`, `No`, `E/H`, `Y/N`). `1/0` evet/hayır sayılmaz.
2. **Tarih:** hepsi tarih olarak okunuyor; gün ve ay sırası belirsizse yüklemenin bugünkü sorusu sorulur.
3. **Sayı:** hepsi sayı; sıfırla başlayan kod ("007"), 15 basamaktan uzun sayı ve başına sonuna harf gelen değer varsa metin. Ondalık basamak en çok görülen kadardır (en çok 3); daha uzunu varsa söylenir, yuvarlanmaz, metin önerilir.
4. **Seçenek listesi:** en az 20 dolu hücre, en çok 12 farklı söz, her söz en az iki kez, hiçbiri 30 harften uzun değil, sözler harf içeriyor. Büyük küçük harf ve boşluk farkı tek seçenektir, en çok görülen yazım ad olur. Seçenekler satırda görünür; kişi metne çevirebilir.
5. Ötekiler metindir. Kişi ve firma önerilmez, kişi seçer.

Tahmin yalnız öneridir. Seçilen türe uymayan değer, 0034'teki kurallarla işlenir; hiçbir değer sessizce düşmez: eklemeden önce "3 değer sayı değil" diye sayısı yazar.

## 4. Ekleme

- Tek istek: `POST .../tables/:viewId/columns/many`, gövdede `baseVersionId`, sütunlar (en çok 30), `open`, `confirmed`. Onaysız istek yalnız etkiyi döndürür, 0031'deki gibi.
- **İkinci bir tanım yazma yolu açılmaz:** sunucu tek veri tabanı işleminde 0031'in tek sütunluk hesabını ve `app_definition_activate_table` işlevini sırayla çağırır. Biri reddedilirse hiçbiri eklenmez, hangisinin neden reddedildiği söylenir. Her sütun kendi sürümüdür; veri tabanının "sürüm başına tek yeni alan" kuralı ve sınırlar yerinde kalır.
- Sıra dosyadaki sıradır; sütunlar tablonun sonuna konur.
- Aynı adla ve aynı türle **kaldırılmış** bir sütun varsa yenisi açılmaz, o geri getirilir ve bu söylenir ("Preheat daha önce kaldırılmış, geri getirilecek"); eski değerleri varsa sayısı yazılır. Türü farklıysa kişi başka ad yazar.
- Projede başkasının süren yüklemesi varsa önce söylenir: sütun eklemek onu durdurur.
- Cevap gelmezse istek yinelenebilir: kimlikler istekten türetilir, ikinci istek aynı cevabı alır.

## 5. Yüklemeye dönüş

- Eklenince görünüm yeniden okunur, pencerenin hedefleri yenilenir, dosya yeniden okunmaz. Verilmiş bütün cevaplar (başlık satırı, eşleme, tarih sırası, yazım soruları) korunur; yeni sütunlar kendi sütunlarına eşlenir ve saklanan eşlemeye yazılır.
- Aktarılan dosyaya (0035) kişinin eklediği sütun da adaydır.
- Ekledikten sonra yüklemeden vazgeçilirse §6'daki soru o anda sorulur.

## 6. Geri alma (57, 256)

- Alan eklemek ile veri yazmak ayrı işlemlerdir; yüklemenin geri alınması sütuna dokunmaz.
- Yükleme geri alınınca, onunla eklenmiş ve **boş** kalan sütunlar için sorulur: "2 sütun boş kaldı, tablodan kaldırılsın mı?" Evet, 0031'in "Sütunu kaldır" yolunu tek işlemde yürütür (sütun arşive gider, geri getirilebilir).
- Sorulmaz: hiçbir kayıtta (çöptekiler dahil) değeri kalmamış olmayan, bu yükleme dışında biri yazmış ya da yüklemeden sonra düzeni değiştirilmiş sütun. Kaldırma yetkisi olmayana da sorulmaz.
- Hangi sütunların bu yüklemeyle eklendiği `import_run`'da durur (göç, `new_fields`); yükleme açılırken bir kez yazılır, yetki vermez, kaldırırken her koşul yeniden sorulur.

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
- **N7** Ekleme öncesi verilmiş cevapların hiçbiri yeniden sorulmaz.

## Vazgeçilenler

- **Bir sürümde çok alan:** veri tabanının koruma kuralını gevşetirdi; aynı sonuç tek işlemde sırayla elde edilir.
- **Sütunu veriyle birlikte tek işlem yapmak:** 57. karar ikisini ayırır.
- İki katlı başlık kurmak, kişi ve firma türünü tahmin etmek, `then` türüne sütun açmak: bekleme listesine yazılır.
