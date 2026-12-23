# 0023: NDT kural kalıpları

Durum: **taslak** (23 Aralık 2026). Karar 0022 §7'nin devamıdır; `piping` 1.5.0'a girer. Oranların kaynakları ve güveni aşağıdadır; hiçbir oran ezberden yazılmadı, standart metni ve tablosu kopyalanmadı.

## Bağlam

Proje sahibinin isteği: NDT kurallarının başlangıcı ASME B31.3, ASME B31.1 ve bunlara denk gelen EN standardından gelsin; kural sayfası özelleştirilebilsin (silinir, değiştirilir, yenisi eklenir).

Bugün `ndt_rule` tablosu boş gelir: her projede kaliteci kuralları tek tek yazar.

## Oranı ne belirler

**Flanş basınç sınıfı (150, 300, 600) üç standartta da NDT oranını belirlemez.**

| Standart | Oranı belirleyen |
| --- | --- |
| ASME B31.3 | **Akışkan hizmeti sınıfı.** Sınıfı akışkanın tehlikesi, basınç ve sıcaklık sınırları ve işletmecinin kararı verir. Basınç sınıfı tek yerde geçer: Class 2500 değerini aşan basınç "yüksek basınç" sayılabilir |
| ASME B31.1 | **Tasarım sıcaklığı ve basıncı**, sonra çap ve et kalınlığı |
| EN 13480-5 | **Boru kategorisi (I, II, III) ve malzeme grubu**, sonra kaynak tipi ve et kalınlığı. Kategoriyi akışkan grubu, basınç ve çap verir |

Bu yüzden basınç sınıfı kural ölçütü **olmaz**. Boru sınıfının kodu onu çoğu projede zaten taşır; isteyen firma sütunu İş 6b ile ekler.

## Araştırmanın sonucu

"Hacimsel" RT ya da UT, "yüzey" MT ya da PT demektir (programda tek yöntem, "MT/PT": karar 0022 §7). Güven: **A** birbirinden bağımsız güçlü kaynaklar aynı şeyi söylüyor; **B** en az iki ikincil kaynak aynı şeyi söylüyor; **C** çelişiyor ya da tek kaynak. **C kalıba girmez**, "standarttan bakılacak" listesinde kalır.

**ASME B31.3** (kaynaklar 2022 baskısını anlatıyor; 2024 baskısı da yayımlandı)

| Madde | Hizmet sınıfı | Kaynak tipi | Muayene | Oran | Güven |
| --- | --- | --- | --- | --- | --- |
| 341.4.1 | Olağan (Normal) | Alın, oluk | Hacimsel | %5 | A |
| 341.4.1 | Olağan | Ötekiler | Ek NDT yok, gözle muayene | %0 | A |
| 341.4.2 | D sınıfı | Hepsi | Ek NDT yok, gözle muayene | %0 | A |
| 341.4.3 | Ağır çevrimli | Alın, oluk | Hacimsel | %100 | A |
| 341.4.3 | Ağır çevrimli | Soket, branş | Yüzey | %100 | B |
| K341.4 | Yüksek basınç | Alın, oluk | Hacimsel | %100 | B |
| M341.4 | M sınıfı (çok zehirli) | Alın, oluk, branş | Hacimsel | %20 ya da %100 | **C** |
| 341.4.3 | Ağır çevrimli | Köşe | Yüzey | %100 | **C** |
| K341.4 | Yüksek basınç | Soket, köşe, branş | Yüzey | %100 | **C** |
| 341.4.4 | Yüksek sıcaklık (P-No. 4 ve 5) | Soket, branş | Yüzey | %100 | **C** |

M sınıfında maddeyi numarasıyla anan üç kaynak %20, B31.3 ile EN'i karşılaştıran rapor ve bir rehber %100 diyor. %20 daha olası görünüyor, ama doğrulanmadı.

**ASME B31.1**, Tablo 136.4 (yeni baskılarda 136.4.1-1). Ayrıntılı kaynak 2007 baskısını anlatıyor ve yeni baskıların aynı olduğunu söylüyor; 2014 ve 2016 alıntıları uyuyor.

| İşletme | Kaynak tipi | Çap ve kalınlık | Muayene | Oran | Güven |
| --- | --- | --- | --- | --- | --- |
| 750°F (399°C) üstü, her basınç | Alın, oluk | 2 inçten büyük | Hacimsel | %100 | A |
| 750°F üstü | Soket, köşe | Hepsi | Yüzey | %100 | B |
| 750°F üstü | Branş | 4 inç ve altı | Yüzey | %100 | B |
| 350 ile 750°F arası ve 1025 psi (71 bar) üstü | Alın, oluk | 2 inçten büyük **ve** 19 mm'den kalın | Hacimsel | %100 | B |
| 350 ile 750°F arası ve 1025 psi üstü | Alın, oluk, branş | 19 mm ve altı | Ek NDT yok | %0 | B |
| 350 ile 750°F arası ve 1025 psi üstü | Soket, köşe | Hepsi | Ek NDT yok | %0 | B |
| Öteki koşullar | Hepsi | Hepsi | Ek NDT yok, gözle muayene | %0 | A |
| 750°F üstü | Alın | 2 inç ve altı | Yüzey | %100 | **C** |
| 750°F üstü | Branş | 4 inçten büyük | Hacimsel | %100 | **C** |
| 350 ile 750°F arası ve 1025 psi üstü | Branş | 19 mm'den kalın | Hacimsel ya da yüzey | %100 | **C** |

Orta aralıkta kalınlık sınırı için iki sayı dolaşıyor: baskı yılını yazan kaynaklar 19 mm (3/4 inç), baskı yazmayan ve eski olanlar 1 1/8 inç. Yeni ve daha sıkı olan 19 mm alındı.

**EN 13480-5:2024**, Tablo 8.2-1. Bu bölüm en güçlüsüdür: tablo, yayımlanmış bir bildiride kaynağıyla gösteriliyor ve standardın bakım grubunun resmî cevaplarıyla uyuşuyor. Aralık 2025'te bir değişikliği (A1) yayımlandı; tabloya dokunup dokunmadığı bilinmiyor. Gözle muayene her kaynakta %100'dür.

Malzeme grupları (CEN ISO/TR 15608) üç kümeye ayrılır: **1** = 1.1, 1.2, 8.1; **2** = 1.3 ile 1.5, 2.x, 4.x, 5.1, 5.2, 8.2, 8.3, 9.x, 10.x; **3** = 3.x, 5.3, 5.4, 6.x, 7.x.

| Küme | Kategori | Kaynak tipi | Koşul | Muayene | Oran | Güven |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | I, II | Çevre alın | | Hacimsel | %5 | A |
| 1 | III | Çevre alın | | Hacimsel | %10 | A |
| 1 | I, II | Soket, köşe, branş | | Ek NDT yok | %0 | A |
| 1 | III | Soket, köşe, branş | | Yüzey | %10 | A |
| 2 | I, II, III | Çevre alın | | Hacimsel | %10 | A |
| 2 | I, II, III | Çevre alın | 30 mm ve altı | Yüzey | %5 | A |
| 2 | I, II, III | Çevre alın | 30 mm üstü | Yüzey | %10 | A |
| 2 | III | Branş | | Yüzey | %10 | A |
| 2 | III | Soket, köşe | | Yüzey | %25 | A |
| 1, 2 | III | Branş | 100 DN üstü ve 15 mm üstü | Hacimsel | %10 | A |
| 3 | I, II, III | Çevre alın | | Hacimsel | %25 | A |
| 3 | I | Çevre alın | 30 mm ve altı | Yüzey | %10 | A |
| 3 | I | Çevre alın | 30 mm üstü | Yüzey | %25 | A |
| 3 | II | Çevre alın | | Yüzey | %25 | A |
| 3 | I, II | Soket, köşe, branş | | Yüzey | %25 | A |
| 3 | III | Hepsi | | Yüzey | %100 | A |
| 3 | I, II | Branş | 100 DN üstü ve 15 mm üstü | Hacimsel | %25 | A |
| 3 | III | Branş | 100 DN üstü ve 15 mm üstü | Hacimsel | %100 | A |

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

## Karar

### 1. Ölçütler: yedi tane, satır bir bakışta okunur

Standartların baktığı sıcaklık, basınç, akışkan tehlikesi ve boru kategorisi **tek ölçütte** toplanır: **hizmet sınıfı**. Mühendis hattın sınıfını zaten bilir ve bir kez yazar; kural "sıcaklık şu ile bu arası, basınç şundan büyük" diye uzamaz.

| Ölçüt | Kuralda | Kaynakta | Hangi standart |
| --- | --- | --- | --- |
| Hizmet sınıfı | Çok seçimli | **Yeni alan** `service_class` | Üçü de |
| Malzeme kümesi | Çok seçimli | **Yeni alan** `material_band` | EN |
| Kaynak tipi | Çok seçimli (bugün tek) | Var | Üçü de |
| Çap | Aralık | Var | B31.1, EN |
| Et kalınlığı | Aralık | Var | B31.1, EN |
| Boru sınıfı | Çok seçimli | Var | Şartname |
| Akışkan | Çok seçimli | Var | Şartname |

Bir satır şöyle okunur: "**B31.3 Olağan**, alın ve oluk: **RT %5**".

- Hizmet sınıfının seçenekleri: B31.3 Olağan, D, M, Ağır çevrimli, Yüksek basınç, Yüksek sıcaklık; B31.1 "750°F üstü", "350 ile 750°F arası ve 1025 psi üstü", "Öteki"; EN 13480 Kategori I, II, III. Firma listeyi değiştirir.
- **Kaynağın tek hizmet sınıfı vardır**, bu yüzden iki standardın kuralı aynı kaynağa birden uymaz.
- Çok seçim, satır sayısını azaltmak kadar **grubu bölmemek** için de gerekir: BW ve GW ayrı iki kural olsaydı %5 her birinde ayrı yuvarlanırdı (grup kuralın kendisidir, 0022 §7).
- Çap, branş kaynağında **branşın** çapıdır; alanın yardım metni bunu söyler (proje sahibi, 23 Aralık 2026: LET kaynağında da branşın çapı).
- Tasarım sıcaklığı ve basıncı ayrı alan olmaz: ikisini hat listesinden okuyup sınıfı seçen kişi mühendistir. Atölye/saha ölçütü de konmaz: hiçbir standart ona bakmaz.
- Muayene firmaları ve NDT firması için iki yeni alanın görünürlüğü boru sınıfınınkiyle aynıdır.

**1.4.0'a etkisi yoktur.** İki yeni alan ve kuralın yeni ölçütleri 1.5.0'dadır, çünkü kural Faz 2'de çalışır. Ama kurulu proje yükselmediği için 1.5.0 ilk gerçek projeden önce bitmelidir (0022, "Parçalar ve sıra").

### 2. Kalıp tanımda veridir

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

### 3. Kalıptan ekleme

"NDT kuralları" sayfasında **"Kalıptan ekle"**: standart seçilir, eklenecek satırlar işaretli olarak listelenir, kişi istemediğinin işaretini kaldırır, "Ekle" der.

- Satırlar **olağan kayıtlardır.** Sonra hücrede değiştirilir, silinir, geri getirilir, yenisi elle eklenir; hiçbiri kilitli değildir.
- Ekleme olağan yazıcıdan geçer (`POST /records/:type/presets/:id/apply`): `create` yetkisi, aynı alan denetimleri, kalıp için ayrıcalık yok. Bütün satırlar **tek işlemdir** ve tek adımda geri alınır; biri hatalıysa hiçbiri yazılmaz. `requestId` ile çift basış ikinci takımı eklemez.
- **İki standart birlikte eklenebilir** (aynı projede hem B31.1 hem B31.3 hattı olur): sınıfları ayrı olduğu için çakışmazlar.
- **Var olan kurallarla:**

| Durum | Ne olur |
| --- | --- |
| Aynı kalıp satırı projede duruyor | İşaretsiz gelir, "zaten var" yazar; ikinci kez eklenmez |
| Kişi onu değiştirmiş | İşaretsiz gelir, "değiştirmişsiniz: %5 yerine %10" yazar. Seçerse **yalnız o satır** kalıptaki haline döner |
| Kişi onu silmiş | İşaretsiz gelir, "silmişsiniz" yazar |
| Ölçütleri ve yöntemi aynı, elle yazılmış bir kural var | İşaretli gelir ama uyarır: ikisi de uyar, yüksek oran geçer |

- **Satırın kökeni görünür.** `preset_item` alanını motor yazar, kimse değiştiremez. Sayfada üç hal: "ASME B31.3 (2022)", "ASME B31.3 (2022), değiştirildi", "Firmanın kuralı". "Değiştirildi" saklanmaz; satır, tanımdaki kalıpla karşılaştırılarak bulunur. Kopyalanan satır firmanın kuralıdır.

### 4. Sorumluluk

- Proje şartnamesi standardın önüne geçer; standart alt sınırdır. Kalıp **başlangıçtır, onay değildir.**
- Pencerede ve sayfanın üstünde kısa cümle: "Bu oranlar başlangıç içindir. Projenizin şartnamesi ve standardın geçerli baskısı önce gelir; her satırı gözden geçirin."
- **"Gözden geçirildi" işareti.** Kural sayfasını değiştirebilen kişi satırı işaretler; kim ve ne zaman geçmişten okunur. Kalıptan gelen satır işaretsiz gelir. Satırın başka bir alanı değişince motor işareti **kaldırır**: eski onay yeni orana geçmez.
- **Onaylanmamış kural uygulanmaz** (proje sahibi, 23 Aralık 2026). Kaynağa uyan ve onayda bekleyen bir kural varsa o yöntemin NDT oranı **boş** kalır, yanında "Kural onay bekliyor" yazar.
- **Bekleyen kural atlanıp ötekine geçilmez.** Aynı kaynağa onaylı bir genel kural da uysa onun oranı yazılmaz: bekleyen kural daha yüksek oran istiyor olabilir ve program sessizce düşük oran göstermiş olurdu.
- **Onay unutulmasın:** sayfanın üstünde "12 kural onay bekliyor, 340 kaynağın oranı boş" yazar; kişi satırları süzer, birden çoğunu seçip tek seferde onaylar.
- Onaylı kural sonradan değişirse işaret kalkar ve yeni oran onaya kadar uygulanmaz. Daha önce uygulanmış oranlar silinmez; ne olacağını Faz 2'nin uygulama adımı söyler.

### 5. İki kural uyunca

**Yüksek oran geçer** (0022 §7, `prefer`). Proje sahibine söylenen varsayılandır; gerekçesi standartların oranının alt sınır olmasıdır. Sonucu: genel bir kuralın altına inen istisna yazılamaz; oran düşürülecekse genel kural daraltılır. Firma sırayı tanımdan değiştirebilir.

Basınç sınıfının ölçüt olmaması da ona söylenen varsayılandır.

## Parçalar

| Parça | İçerik | Beklediği |
| --- | --- | --- |
| **4-1c-c** (0022) | `record_presets`, `presets`, `lookup.match` biçimleri ve `prefer`; iki doğrulayıcı | 4-1c-a |
| **4-1c-e, paket 1.5.0** (0022) | `service_class`, `material_band`, kuralın yeni ölçütleri, üç kalıp, "Kuralı olmayan kaynaklar" süzgeci | 4-1c-c |
| **6-7 Kalıptan ekle** | Rota, pencere, köken ve "gözden geçirildi" sütunları | 4-1c-e, 5-5, 6-3 |
| **Faz 2** | Kuralların kaynaklara uygulanması | |

**Sayfanın olağan hali kalıbı beklemez:**

| İş | Ne zaman |
| --- | --- |
| Kural sayfasını açıp okumak | 6-1c, bugünkü ölçütlerle |
| Kural eklemek, hücrede değiştirmek | 6-3 |
| Silmek | 6-5 (satır seçimi); tek satır 6-3 ile |
| Geri almak | 6-4 |
| Kalıptan eklemek | 6-7 |
| Kuralın kaynağın oranını yazması | Faz 2; o güne kadar sayfada "Bu kurallar henüz kaynaklara uygulanmıyor" yazar |

İlk tablo ve 1.4.0 bu karardan etkilenmez.

## Ölçütler

Yetki ve bütünlükle ilgili her cümlenin ölçütü; her biri bir testle ve bir bozmayla kapanır.

| No | Ölçüt | Parça |
| --- | --- | --- |
| K1 | Kalıptan ekleme `create` yetkisi ister; yetkisi olmayan 403 alır ve kalıbın içeriğini de görmez | 6-7 |
| K2 | Kalıp satırı elle eklenen satırla aynı denetimlerden geçer; `editable_by` ve gizli alan atlanmaz | 6-7 |
| K3 | Ekleme tek işlemdir: biri hatalıysa hiçbiri yazılmaz; tek adımda bütünüyle geri alınır; çift basış ikinci takım eklemez | 6-7 |
| K4 | `preset_item` istekte yazılamaz: tekli, toplu, içe aktarma, kopyalama | 6-7 |
| K5 | "Gözden geçirildi" satır değişince kalkar; geri almada değer ile işaret birlikte döner; yetkisiz kişi işaretleyemez | 6-7 |
| K5a | Onaylanmamış kural hiçbir kaynağa oran vermez; ona uyan kaynakta onaylı genel kuralın oranı da yazılmaz, "Kural onay bekliyor" görünür | Faz 2 |
| K6 | "Kalıptaki haline döndür" yalnız seçilen satırı değiştirir | 6-7 |
| K7 | Yeni paket sürümü ya da yeni baskı kurulu projedeki hiçbir kuralı değiştirmez | 4-1c-e |
| K8 | Kalıpların her satırı bu karardaki tabloyla elle karşılaştırılır (standart, ölçüt, yöntem, oran); güveni C olan hiçbir oran kalıpta yoktur ve hepsi `open_points` içindedir | 4-1c-e |
| K9 | Aynı kaynağa uyan iki kalıp satırı yoktur (yöntem başına), her sınıf, küme, tip, çap ve kalınlık birleşiminde | 4-1c-e |
| K10 | Motor kodunda standart adı, "ndt" ya da "rule" geçmez; uydurma türle çalışır | 6-7 |

## Sorular

1. **Aşağıdakilere elinizdeki standarttan bakabilir misiniz?** Bakılana kadar kalıpta yoktur, programda "standarttan bakılacak" diye durur.
   - B31.3 M sınıfı: %20 mi, %100 mü (M341.4)?
   - B31.1, 750°F üstü: 2 inç ve altı alın kaynağı ile 4 inçten büyük branş (Tablo 136.4).
   - B31.1 orta aralık: 19 mm'den kalın branş; alın kaynağında sınırın 19 mm olduğu.
   - Projelerinizde hangi baskı yılları geçerli?

**Cevaplananlar (proje sahibi, 23 Aralık 2026):** branş ve LET kaynağında branşın çapına bakılır; onaylanmamış kural uygulanmaz (§4).

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Tasarım sıcaklığı ve basıncını ayrı ölçüt yapmak | Kaynak başına iki sayı daha girilirdi; satır bir bakışta okunmazdı. Mühendis hattın sınıfını zaten seçiyor |
| Basınç sınıfını ölçüt yapmak | Hiçbir standartta oranı belirlemiyor |
| Kalıbı proje kurulurken kendiliğinden eklemek | Kişi görmeden oran girmiş olurdu; yanlış standartla başlayan projede silmek gerekirdi |
| Kalıptan gelen satırı kilitlemek | Proje sahibi tersini istedi: silinir, değiştirilir |
| Doğrulanamayan satıra düşük ya da yüksek bir oran koymak | Programın yazdığı sayı standart sanılır |
| Kalıbı Excel dosyası olarak vermek | Köken, yeniden ekleme ve geri alma kaybolurdu |

## Bilinen sınırlar

- Oranlar ikincil kaynaklardan derlendi; B31.1 ve B31.3 bölümü standardın kendisiyle karşılaştırılmadı.
- Kaynakçı başına en az bir örnek alınması, ret çıkınca iki ek kaynak çekilmesi gibi örnekleme koşulları kuralda yoktur. Her iki standart ailesinde de vardır; ayrı bir iştir.
- Hizmet sınıfı kaynakta boşsa hiçbir kalıp satırı uymaz; kaynak "Kuralı olmayan" listesinde çıkar.
