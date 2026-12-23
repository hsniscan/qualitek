# 0020: Hazır paketlerin yeni sürümü (4-1b ve 4-1c)

Durum: **taslak, tasarım denetimi bekliyor** (23 Aralık 2026). Yetkiyi genişlettiği için kodlanmadan önce tarafsız denetlenir.

## Bağlam

Karar 0014 yetki katmanını kurdu ve paketleri kasıtlı olarak bekletti: altı saha sorusu açıktı ve cevap gelene kadar en kapalı yol geçerliydi. Proje sahibi 23 Aralık 2026'da dokuz açık sorunun hepsini cevapladı (`docs/acik-kararlar.md`, 61 ile 69). Dördü (61, 64, 65, 66) taslaktaki kapalı yolu açar; bu karar **ne kadar** açıldığını satır satır yazar.

0014 §6 ve §7'deki paket içeriği geçerlidir, yalnız aşağıdaki yerlerde değişir. Çelişirse bu karar geçerlidir.

Önerilen tanım geçici bir kopyada hazır paketlere yazıldı: üç küme de (`core`; `core` ve `welding`; üçü) doğrulayıcıdan, her rolün kapsamı tanımlı mı denetimi (`role_scope_undefined`) açıkken hatasız geçti; dar rollerin yolları, gizli alanları, eylemleri ve menüleri motorun kendi hesabıyla çıkarıldı. "Beklenen tablolar" oradan değil, kuraldan elle yazılmıştır ve o hesapla karşılaştırılmıştır. Geçici kopya silindi.

**Şema değişmez. 4-1b motor değişikliği istemez.** Cevapların İş 5'e ve Faz 2'ye bıraktığı üç motor kuralı §7'dedir.

## Karar

### 1. NDT raporunun dosyası taşerona açılır (61. karar)

`ndt_report` türünün taşeron yolundan `whole` kalkar:

```json
{ "link": ["welds"], "party": "company", "scopes": ["own"] }
```

| Açılır | Kapalı kalır |
| --- | --- |
| İçinde kendi firmasının **en az bir** canlı kaynağı olan rapor ve dosyası, dosyada başka taşeronların sonucu yazsa da | Kendi kaynağı olmayan rapor: listede, sayıda, aramada yok; tekil okuma ve dosya adresi 404 |
| Raporun kendi alanları (numara, tarih, yöntem, NDT firması, teknisyen) | Öteki taşeronların **kayıtları**: rapordaki kaynak satırları, sonuç, hata ve film numarası programda görünmez, yalnız "görmeye yetkiniz olmayan satırlar var" yazar |
| Kendi kaynaklarının satırları, sonuç ve hatayla | O kaynakların weld log satırı, talebi, WPS'i. Rapor üzerinden başka kayda geçilmez |

- Dosyayı görmek yazma ya da dışa aktarma yetkisi vermez.
- Dosya her indirmede o anki kapsamla yeniden sorulur. Taşeronun son kaynağı rapordan çıkarılırsa ya da başka firmaya geçerse rapor da dosya da kapanır. İndirilmiş kopya geri alınamaz.
- "Dosya kapalı, çünkü başka firmanın kaynağı var" iletisi bu alanda artık çıkmaz.
- Proje sahibi sonucu bilerek seçti: karışık raporda taşeronlar birbirinin sonucunu dosyada görür. NDT firması her taşerona ayrı rapor keserse bu olmaz; bu bir kural değil, öneridir.

### 2. WPS ve PQR numarası firmayla birlikte ayırt edilir (62. karar)

`wps` anahtarı `["wps_no", "owner"]`, `pqr` anahtarı `["pqr_no", "owner"]` olur; iki görünümün dondurulan sütunları da. Numara önce yazılır: sıralama ve arama numaraya göre kalır. "Sahibi" (40. karar) zaten zorunludur.

| Yer | Sonucu |
| --- | --- |
| Anahtar | `core` paketindeki personel anahtarı gibi taraf parçası taşır. Benzersizlik firmanın değişmeyen anahtarıyla, görünen ad firmanın adıyla (karar 0019 §3). Firmanın adı değişince anahtar değişmez |
| Aynı firmada aynı numara | Reddedilir (`key_taken`). İki ayrı firmada serbest; iletinin başka taşeronun numarasını belli etmesi böylece biter (karar 0014 §10) |
| Sahip değişince | Anahtar değişir, eski anahtar WPS'te saklanır. Yeni sahipte aynı numara varsa `key_taken` |
| Görünen ad | Her yerde **"WPS-001 / Deneme Taşeron"**: weld log hücresi, kaynakçının nitelikli olduğu WPS'ler, seçme kutusu, arama. Firma yalnız çakışınca değil **her zaman** yazar: kişi öteki WPS'i görmüyor olabilir, "yalnız bir tane var" sanmasın |
| Seçme kutusu | Kapsam değişmez: taşeron kendisininkini ve ana yüklenicininkini görür. "WPS-001" yazınca ikisi de çıkar |
| Yapıştırma ve metinden kayda | Görünen adın tamamı ("WPS-001 / Deneme Taşeron") tek kayda gider; tablodan kopyalanan hücre böylece geri yapıştırılır. Yalnız "WPS-001" yazılmışsa görünen kayıtlardan tek tanesi uyuyorsa odur, birden çoksa `many`: program **seçmez**, kişi seçer (§7, 1) |
| Excel (İş 8) | "WPS" sütunu yalnız numara taşır. Birden çok görünen WPS uyuyorsa satır sorunludur ve adaylar söylenir. Kişi bir kez "bu dosyada şu firmanın kaynaklarında WPS-001 şudur" der; bu, 0014'teki değer eşlemesi gibi saklanır. Kaynağın firmasından kendiliğinden tahmin edilmez: ana yüklenicinin WPS'iyle çalışan taşeronun kaynağı yanlış belgeye bağlanırdı. İstenirse eşleştirmeye `wps.owner` sütunu eklenir |
| Hazır görünümler | `wps_grid`, `pqr_grid`: "Sahibi" ikinci sütun ve dondurulmuş. `wps_matrix` hücresi `wps_no` gösteriyor; hücre anahtar alanıysa motor kaydın görünen adını yazar (§7, 3) |

Kaynağın, spool'un ya da başka bir türün anahtarında WPS yoktur; anahtar zinciri (karar 0019 §3) etkilenmez.

### 3. Taşeronun WPS ve PQR'ını ana yüklenici girer (63. karar)

Bugünkü tasarım budur, yetki eklenmez: `subcon_quality` `wps` ve `pqr` türünde yalnız `read` taşır. `create` ve `update` kaynak mühendisinde ve proje yöneticisindedir. "Sahibi" yazan kişinin tarafıyla dolu gelir; taşeronun belgesini giren kişi onu **değiştirmelidir**, yoksa belge ana yüklenicinin sayılır ve bütün taşeronlara açılır. Form ve tablo, sahip ana yüklenici tarafıysa bunu yazar: "Bu belgeyi bütün taşeronlar görecek."

### 4. Montaj taşeronu, izometrisi kendisine verilen spool'u görür (64. karar)

`spool` türüne yol eklenir:

```json
"party_access": { "via": [
  { "link": ["iso"], "party": "erection_company", "scopes": ["own"],
    "whole": { "fields": ["weld_count", "test_package", "created_at", "created_by", "updated_at", "updated_by"],
               "link": ["weld.spool"], "party": "company" } }] }
```

| Açılır | Kapalı kalır |
| --- | --- |
| `isometric.erection_company` değeri kendisi olan izometrinin spool'ları: izometri, spool numarası, spool'un firması, **imalat yüzdesi** | Kaynak sayısı, test paketi, kimin ne zaman girdiği (bütün kaynakları kendisininse açık) |
| | Spool'un kaynakları, sonuçları, kaynakçısı: `weld` kapsamı değişmez |
| | Yalnız imalat (`fabrication_company`) olduğu izometride başka firmanın spool'u. Soru montaj içindi; imalatçının böyle bir ihtiyacı söylenmedi |
| | İzometrisi verilmemiş spool |

- **"Numarası ve ne kadarının bittiği"** alan daraltması için şemada "bu yolda yalnız şu alanlar" özelliği yoktur ve eklenmez: `whole` bunu bugünkü haliyle söyler. Taşeronun kendi spool'unda (sahip yolu) bütün alanlar açık kalır; yollar birleşir.
- **Spool'un firması görünür**, çünkü firma alanı gizlenemez (0014 §5). Yeni bir bilgi değildir: aynı kişi izometride imalat taşeronunun adını zaten okuyor.
- Bedeli: bu altı alanla taşeron spool listesini süzemez ve sıralayamaz (0014 §9), kendi spool'larında da. Hazır görünüm bunlarla süzmüyor.
- İmalat yüzdesi **bütün** kaynaklardan hesaplanır; "atölyede ne kadarı bitti" sorusunun cevabı budur. Liste ve sayı verilen spool'ları sayar.
- Weld log'daki "Spool" hücresi, atölyede başkasının yaptığı spool için de artık açılır. 0014 §6'daki Excel kuralı (eşleme, görünen kaydın kendi anahtarıyla) kalır: izometrisi verilmemiş kaynak hâlâ olabilir.

### 5. Muayene firması atanan kaynağın izometrisini ve NDT rapor dosyasını açar (65. karar)

- `isometric` türüne yol: `{ "link": ["weld.iso"], "assigned": true, "scopes": ["assigned"] }`. `third_party` rolüne `isometrics` modülü ve `isometric` için `read`.
- Rol, izometride **yalnız** şunları görür (`visible_fields`): `revision`, `area`, `fluid_code`, `piping_class`, `size_inch`, `drawing`. Numara ve iki taşeronun adı her zaman görünür.
- `ndt_report` türünün atama yolundan `whole` kalkar.

| Açılır | Kapalı kalır |
| --- | --- |
| En az bir kaynağı kendisine atanmış izometri ve çizimi, çizimde atanmamış kaynaklar da olsa | Atanmamış kaynağın kaydı. İzometrinin kaynak sayıları, eşleşme sayıları, durumu, inceleme adımları, yükleyeni |
| İçinde atanmış kaynağı olan NDT raporu ve dosyası, dosyada atanmamış kaynakların sonucu da yazsa | Rapordaki atanmamış kaynakların satırları; atanmış kaynağı olmayan rapor (404) |
| | Hat, spool, izometriden çıkarılan taslak; test paketinin dokümanları |

- Yol atamadan başlar ve **bir adımdır**. Test paketi atanınca yalnız paket açılır; içindeki kaynaklar ayrıca atanmadıkça izometrileri de raporları da açılmaz.
- Atama bitince izometri ve rapor bir sonraki istekte kapanır; aynı izometride başka atanmış kaynak varsa açık kalır.
- İzometri listesi ve sayısı yalnız bu izometrileri sayar.
- NDT firması rolü değişmez (42. karar): `isometric` ve `spool` ona kapalıdır. Aynı firmanın iki rolünde de her yol kendi kapsamında kalır.

### 6. Test paketinin sahibi taşeron paketin tamamını görür (66. karar)

- `tp_document` yolundan `whole` kalkar: `{ "link": ["test_package"], "party": "company", "scopes": ["own"] }`.
- `punch_item` türüne yol: `{ "link": ["test_package"], "party": "company", "scopes": ["own"] }`.

| Açılır | Kapalı kalır |
| --- | --- |
| Sahibi olduğu paketin bütün belgeleri: üretilen dosya ve imzalı tarama. İçlerinde öteki firmaların kaynak listesi, izometrisi ve NDT raporu vardır | Öteki firmaların **kaynak, izometri ve NDT raporu kayıtları**. Paket kartındaki kaynak listesi yalnız kendisininkileri gösterir, "görmeye yetkiniz olmayan satırlar var" yazar |
| Paketin bütün punch'ları, kimin sorumluluğunda olursa olsun: açıklama, kategori, sorumlu firma, durum, fotoğraflar | Punch'ı açan, sorumlu ve kapatan kişilerin adı (başka firmanın personeli), punch'ın kendisine verilmemiş izometrisi |
| Kapanmış punch'lar da. Cevap "paketin tamamını görür"dür; ayrıca yol kaydın durumuna bakamaz: "yalnız açıklar" denseydi motor değişikliği gerekirdi | Sahibi olmadığı paket, içinde kendi kaynağı olsa da: paket, belgeleri ve başkalarının punch'ları |

- **Yazma açılmaz.** Bağdan açılan kayıt yalnız okunur: `punch_item` üzerindeki `update` yetkisi yalnız sorumlusu olduğu ya da açtığı kayıtta işler. **Adım için bu bugün yazılı değildi** ve Faz 2'de açık olurdu (§7, 2).
- Sayılar artık listeyle tutar: "A kategorisi açık punch: 3" yazan paketin üçü de listede görünür. Paketteki kaynak sayısı bütün firmalarındır ve listeden büyük kalabilir.
- Punch listesinin sayısına bu kayıtlar da girer; "Sorumlu firma" süzgeci bizimkileri ayırır.
- Şablondan dosya **üretmek** ayrı yetkidir ve taşeronda yoktur; üretilmiş olanı açar.

### 7. Üç motor kuralı

Üçü de 4-1b'yi bekletmez; hangi işte yazılacağı bellidir.

1. **Taraf parçası yazılmamış anahtar metni** (İş 5, parça 5-3b; karar 0019 §1, "Metinden kayda"). Metin önce görünen adın tamamıyla, sonra anahtarın taraf dışındaki parçalarıyla karşılaştırılır; ikincisinde birden çok kayıt uyarsa `many`. Ad ayrıştırılmaz, adayların görünen adıyla karşılaştırılır: firma adında `/` geçebilir.
2. **Dar rol, adımı yalnız kendi işinde gönderir** (Faz 2). Adım göndermek için `read` yeter (karar 0007, kural 2). Bu, okuma kapsamı ile iş kapsamı aynıyken güvenliydi. 66. karardan sonra taşeron, kendi paketindeki başka firmanın punch'ını **okur** ve `punch_closure` akışının "kapat" adımında görevli roldedir: kural değişmezse rakibin punch'ını kapatmaya gönderebilirdi. Kural: dar kapsamlı rol bir adımı, durumu ya da taraf noktasını ancak kaydı bir **yazma yoluyla** (kaydın firması, ikinci firma, açan, atama) kapsıyorsa gönderir, onaylar, geri alır ya da kapatır; `via` ve `shared` yetmez. `libs/engine/src/access/ways.ts` içindeki `reachFor(…, 'update')` aynı listeyi verir; ikinci bir liste yazılmaz. Hazır akışlarda bunu bozan görev yoktur: NDT firması talepte ve kaynakçı testinde ikinci firmadır, muayene firmasına iş atanmıştır, taşeron uygunsuzluğun ve punch'ın sorumlusudur.
3. **Matris hücresi** anahtar alanıysa kaydın görünen adı yazılır (Faz 2, matris görünümü).

### 8. Çizimsiz izometri ve destek adresi (67 ve 68. kararlar)

- `isometric.drawing` alanından `required` kalkar. `iso_grid` için kayıtlı süzgeç eklenir: "Çizimi eksik" (`drawing` boş). İzometriden veri çıkarma çizim ister: Faz 2 için `step:extract:submit` olayında `drawing` boşsa engelleyen bir denetim kuralı yazılır.
- Destek adresi paketi değiştirmez (karar 0017 §8).

### 9. Flanşlı ve dişli bağlantılar, tork kaydı (58 ve 69. kararlar; parça 4-1c)

**Tipler ve tek liste.** `weld_types` listesine `fj` (Flanşlı bağlantı) ve `thd` (Dişli bağlantı) eklenir. Hangi tipin kaynak sayılmadığı ve hangisinin tork istediği her koşula ayrı yazılmaz, iki proje ayarında durur:

| Ayar | Değeri | Kullanan |
| --- | --- | --- |
| `non_weld_joint_types` | `["fj", "thd"]` | Sayımlar, kaynak adımları, kaynak listeleri, NDT kuralları |
| `torque_joint_types` | `["fj"]` | Tork alanları, tork adımı, tork listesi |

"Tabloyu düzenle" (İş 6b) ile yeni tip eklenince yalnız bu listeler değişir. Bir tip kaynak sayılmıyorsa ama torku da yoksa (dişli) hiçbir adımı olmaz.

**Tork alanları** kaynağın kendi kaydındadır, yalnız `torque_joint_types` için görünür (`visible_when`):

| Alan | Tip |
| --- | --- |
| `torque_date` | Tarih |
| `torque_value` | Sayı, Nm, ondalıksız, en az 0 |
| `torqued_by` ("Sıkan") | Personel listesine bağ. `weld_log` modülünün `requires` listesine `tasks` eklenir |

- **"Kontrol eden" alan değildir:** adımı gönderen kişidir ve hesabından gelir (karar 0003 §6). Fit-up'ta inspektör alanı da böyle kaldırılmıştı.
- Ayrı kayıt türü seçilmedi: bir bağlantının tek torku vardır, ayrı tür weld log'da ikinci bir satır ve bağ isterdi. Yeniden sıkmada son değer görünür, öncekiler geçmiştedir.

**Hangi adım hangi tipe.** `weld_inspection` akışına üçüncü adım eklenir: `torque` ("Tork kontrolü"), formu `torque_form`, önceki adım istemez. Adımların hangi kayda uygulandığını muayene planı söyler (`applies`, şemada var):

| Tip | `fitup` | `welding` | `torque` |
| --- | --- | --- | --- |
| Kaynak (`bw`, `gw`, `fw`, `sw`, `let`, `other`) | Evet | Evet | Hayır |
| `fj` | Hayır | Hayır | **Evet** |
| `thd` | Hayır | Hayır | Hayır |

- İki plan yazılır: `non_weld_joints` (`fitup` ve `welding` uygulanmaz) ve `no_torque` (`torque_joint_types` dışındakilerde `torque` uygulanmaz). Bir kayda birden çok plan uyarsa **birinin `applies: false` demesi yeter**; bu kural `docs/03`'te yazılı değildi, 4-1c yazar. Uygulayan Faz 2'dir.
- Hiç adımı kalmayan kaydın durumu "Başlamadı" değil "Muayene gerekmez" görünür. Yeni bir durum değeri saklanmaz, plandan hesaplanır (Faz 2).
- `torque` adımını kim gönderir, kim onaylar: fit-up ile aynı (inspektör ve taşeron gönderir, kalite mühendisi onaylar). Proje sahibine sorulabilir ("Açık nokta"); değişirse yalnız paket değişir.
- `fitup_submit_grid`, durumu boş olan **her** satırı gösterdiği için flanşları da gösterirdi: koşuluna "kaynak sayılmayan tipler hariç" eklenir. Yeni görünümler: `torque_submit_grid`, `torque_queue`, `torque_form`; ilk ikisi menüye girer. Weld log tablosuna `torque_date` sütunu eklenir.

**Sayımlar.** Kaynağa iki hesaplanan alan eklenir: `joint_unit` (kaynak sayılmayan tipte 0, ötekinde 1) ve `weld_inch` (0 ya da çap). `measures.joint` ve `measures.inch_dia` bunları gösterir. Sonra:

| Yer | Bugün | Olacağı |
| --- | --- | --- |
| `weld_scope_joints`, `welded_joints` | `count: "*"` | `measure: "joint"` |
| `progress_joints_percent` | Sayım oranı | Pay ve payda `joint` ölçüsü |
| `repair_rate` | Payda `count: "*"` | Payda `joint` |
| `weld_scope_inch_dia`, `welded_inch_dia`, `progress_inch_dia_percent`, `welder_daily_avg_inch_dia` | `inch_dia` ölçüsü | Yazım değişmez, ölçüyle düzelir |
| `welder_avg_diameter` | Bütün satırların ortalaması | `where` içine tip koşulu |
| `isometric.weld_count`, `spool.weld_count`, `line.weld_count`, `test_package.weld_total`, `test_package.weld_done` | `count` | `sum`, `measure: "joint"` |
| `spool.fabrication_percent`, `line.progress_percent` | `inch_dia` yüzdesi | Ölçüyle düzelir |
| `welder.weld_count` | `count` | `sum`, `joint` |
| `welder.inch_dia` | Doğrudan `size_inch` toplar | `measure: "inch_dia"` |
| `iso_weld_draft` sayıları (`isometric.draft_count`, `matched_count`, `unmatched_count`; iki gösterge) | Bütün taslaklar | Tip koşulu |
| `rt_category` | Varsayılanı `process` | `visible_when`: kaynak sayılan tip. Varsayılan yine yazılır, göstergeler gereken yüzde sıfır olduğu için etkilenmez |
| `ndt_requirement`, `create_ndt_request` kuralları | Her satır | Tip koşulu |

NDT sonucu sayan göstergeler değişmez: sonucu olmayan satırı zaten saymazlar. Alanların ikisi de sayıdır ve tanımın geri kalanı doğrulayıcıdan geçti.

**Weld Log'daki numara.** Bağlantı numarası aynı alandadır (`weld_no`); aynı izometri ve spool'da `W01` ve `F01` yan yana durur.

## Beklenen tablolar

**Dar rollerin gördükleri.** 0014 §6'daki tablonun yerine geçer; değişen satırlar kalındır. Testlerin ortak kaynağı budur.

| Tür | Taşeron kalite (`own`) | NDT firması (`own`) | Üçüncü taraf (`assigned`) |
| --- | --- | --- | --- |
| `weld` | Kendisinin | Kendisine gönderilen taleptekiler, sayılı alanlar | Atanan |
| `isometric` | Kendisine verilen (imalat ya da montaj) | Yetkisi yok | **Atanan kaynağın; sayılı alanlar ve çizim** |
| `line` | Verilen izometrilerin hatları; toplamlar gizli | Yetkisi yok | Yetkisi yok |
| `spool` | Kendisinin; **montajı kendisine verilen izometrinin, numara ve imalat yüzdesiyle** | Yetkisi yok | Yetkisi yok |
| `test_package` | Kendisinin | Yetkisi yok | Atanan |
| `tp_document` | Kendi paketinin; **dosyalar açık** | Yetkisi yok | Yetkisi yok |
| `wps`, `pqr` | Kendisinin ve ana yüklenicinin | Yetkisi yok | Atanan kaynağın, atanan testin |
| `welder` | Kendisinin | Yetkisi yok | Atanan kaynağın, atanan testin; yalnız kimlik ve yeterlilik bilgisi |
| `qualification` | Kendi kaynakçısının | Yetkisi yok | Atanan kaynağın kaynakçısının, atanan testin |
| `wpqt_request` | Yetkisi yok | Kendisine verilen | Atanan |
| `wpqt_result` | Yetkisi yok | Kendi girdiği | Atanan testin |
| `wpqt_coupon` | Yetkisi yok | Kendisine verilen testin | Atanan testin |
| `ndt_request` | Kendisinin | Kendisine gönderilen | Yetkisi yok |
| `ndt_report` | İçinde kendi kaynağı olan; **dosya açık** | Kendisinin | İçinde atanan kaynak olan; **dosya açık** |
| `ncr` | Sorumlusu olduğu | Sorumlusu olduğu (okur) | Sorumlusu olduğu, açtığı |
| `punch_item` | Sorumlusu olduğu (yazar); **kendi paketinin bütün punch'ları (okur)** | Yetkisi yok | Sorumlusu olduğu, açtığı |
| `staff` | Kendi firmasınınki, yalnız bağdan | Yetkisi yok | Yetkisi yok |

**Eylemler** (`r` okur, `c` açar, `u` düzenler, `e` dışa, `i` içe aktarır, `a` atar). Dar rollerde bunlardan başka tür yoktur:

| Rol | Türler |
| --- | --- |
| Taşeron kalite | `r`: `welder` `wps` `pqr` `qualification` `spool` `line` `isometric` `ndt_request` `ndt_report` `test_package` `tp_document`; `ru`: `ncr`; `rcu`: `punch_item`; `ruei`: `weld`; yalnız bağdan: `staff` |
| NDT firması | `r`: `ncr` `wpqt_request` `wpqt_coupon` `weld` `ndt_request`; `rcu`: `wpqt_result`; `rcue`: `ndt_report` |
| Üçüncü taraf | `r`: `welder` `wps` `pqr` `qualification` `wpqt_request` `wpqt_coupon` `wpqt_result` `weld` `isometric` `ndt_report` `test_package`; `rcu`: `ncr` `punch_item` |

Geniş rollerde değişen yalnız şudur: `qc_engineer` ve `project_manager`, `weld`, `test_package` ve `wpqt_request` türünde `assign` kazanır; arşivi okuyan yedi rol `analysis` modülünü (0014, 4-1b).

**Menü.** Taşeron 9 modül 32 sekme (tork sekmeleriyle 34), NDT firması 4 modül 8 sekme, üçüncü taraf 9 modül 28 sekme. Üçüncü tarafta "İzometriler" altında yalnız `iso_grid` vardır; inceleme kuyruğu ve taslak listesi yoktur. Sekme sekme tablo `ready-roles-menu.test.ts` içinde elle yazılır.

## Testler

- **Tablolar:** yukarıdaki üç tablo, gerçek paketlerle; her rolün kapsamı tanımlı mı denetimi bundan sonra olağan doğrulamadadır.
- **Rapor dosyası:** A ve B'nin kaynağı olan rapor: ikisi de raporu ve dosya alanını alır; A'nın cevabında B'nin kaynağının **kimliği, numarası, sonucu, hata tipi ve film numarası** yoktur (kanarya). Yalnız B'nin olan rapor A'ya 404. A'nın kaynağı rapordan çıkınca, silinince ve firması değişince her ikisi kapanır.
- **Muayene firması:** atanan kaynağın izometrisi açılır, sayılar ve durum yanıtta yoktur; aynı izometrideki atanmamış kaynak 404; atama bitince izometri, rapor ve dosya kapanır; aynı izometride ikinci atama varsa açık kalır; yalnız test paketi atanınca izometri 404. NDT rolüyle aynı firmanın öteki kişisine izometri açılmaz.
- **Spool:** montajı verilen izometride başkasının spool'u: numara, firma ve yüzde vardır, altı alan `closed` listesindedir; kaynakları 404. Yalnız imalatı verilen izometride 404. Kendi spool'unda bütün alanlar. Kapalı alanla süzme ve sıralama `unknown_field`. Montaj taşeronu değişince kapanır.
- **Test paketi:** sahibi A, içinde B'nin kaynağı ve punch'ı: A belge alanlarını ve B'nin açık ve kapalı punch'ını okur; B'nin kaynağı, izometrisi, raporu A'ya 404; punch'taki kişi adları yok; A, B'nin punch'ını güncelleyemez (403) ve silemez. B paketi, belgeleri ve A'nın punch'ını görmez. Paketin sahibi değişince ikisi yer değiştirir.
- **WPS:** iki firmada aynı numara açılır, aynı firmada açılmaz; görünen ad firmayı taşır; taşeron B, A'nın aynı numaralı WPS'ini hücrede, seçme kutusunda, aramada, geçmişte görmez ve varlığını iletiden öğrenmez; "WPS-001" metni iki aday varken `many`, B'nin gördüğü tekken o kayıt.
- **Bağlantı tipleri (4-1c):** `joint_unit` ve `weld_inch` her tip için; yukarıdaki sayım tablosunun her satırı, flanş ve dişli satırı eklenince değişmediği gösterilerek (hesap Faz 2'dedir, bu parçada tanım üzerinden: hiçbir gösterge ya da toplam `weld` satırlarını tip koşulu ya da ölçü olmadan saymaz; istisnalar gerekçeli listededir). `fitup_submit_grid` koşulu flanşı dışarıda bırakır.
- **`whole` testsiz kalmaz:** hazır paketlerde yalnız `spool` kullanır. `tools/fixtures/access_example.json` içindeki paket değişiklikleri paketlere geçtiği için dosya, dosyaları kapalı tutan **eski biçimi** yeni paketlerin üstüne yazan küçük bir örneğe iner; motorun dosya kapatma testleri ve hız ölçümü onu kullanmayı sürdürür. Bir firma bu biçimi isterse tanım bugün de söyleyebiliyor.
- **Hız:** `bench/access` yeni paketlerle yeniden koşar; yeni ölçülenler: montaj taşeronunun spool listesi (`whole` ile), taşeronun punch listesi, 30.000 işi olan firmanın izometri listesi, işlem listesi. Sınırlar 0014 §8'dedir.

**Bozma testleri** (her biri en az bir testi düşürmelidir):

1. Rapor yolu kaynağın firmasına bakmaz (bütün raporlar açılır).
2. Rapor açılınca öteki taşeronun satırı ya da sonucu listede kalır.
3. İzometri yolu `scopes` içine `own` alır (NDT rolü ve taşeron atamayla görür) ya da test paketinden geçer.
4. `third_party` için izometride `visible_fields` kaldırılır (kaynak sayısı görünür).
5. Spool yolu `fabrication_company` ile de yazılır; `whole` kaldırılır.
6. `punch_item` yolu paketteki kaynağın firmasına bakar (paketin sahibi olmayan görür).
7. `reachFor` `via` yolunu yazmaya sayar (taşeron rakibin punch'ını düzenler).
8. WPS anahtarında `owner` yoktur; görünen adda firma yalnız çakışınca yazılır; `many` yerine ilk aday seçilir.
9. `subcon_quality` `wps` için `create` alır.
10. `role_scope_undefined` olağan doğrulamadan çıkarılır.
11. Yeni bir gösterge kaynakları tipine bakmadan sayar; `measures.joint` 1'e döner.
12. Tork alanları dişlide de görünür; `no_torque` planı kaldırılır; `fitup_submit_grid` flanşı gösterir.
13. (Faz 2) Dar rol, bağdan gördüğü kaydın adımını gönderir; iki plandan sonuncusu kazanır.

## Parçalar, sürümler ve sıra

| Parça | İçerik | Sürümler | Beklediği |
| --- | --- | --- | --- |
| 5-0 | Yalnız `slots` (karar 0019) | `piping` 1.1.0 | |
| **4-1b Yetki** | 0014'ün 4-1b listesi ve bu kararın §1 ile §6, §8'i; `role_scope_undefined` açılır; elle yazılan tablolar, örnek dosya, ölçüm | `core` 1.1.0, `welding` 1.1.0, `piping` **1.2.0** | 5-0 |
| **4-1c Bağlantı tipleri ve tork** | §9 | `piping` **1.3.0** | 4-1b |

- **Neden iki parça ve iki sürüm.** Karar 0019 §10 ikisini tek sürüme (1.2.0) koymuştu. Yetki sıkı denetim ister ve yaklaşık on beş gösterge değişikliğiyle aynı parçada denetlenirse biri ötekini gizler. Ana dala girmiş sürümün içeriği değişemediği için ikisi iki sürüm numarası alır; bunun bir bedeli yoktur.
- `requires` ana sürüme baktığı için değişmez (`"core": "1"`). Anahtarı değişen `wps` ve `pqr` türünün eski anahtarla yazılmış kaydı yoktur: kurulu projeler eski tanımla kalır ve hiçbirinde kayıt yoktur.
- **Kurulu projeler yükselmez.** İkisi de 5-3a'dan önce ana koda girmelidir ki proje sahibinin ilk tablosu (6a) son paketlerle açılsın; yoksa üç kez yeni deneme projesi açması gerekir. İkisi de İş 5'in parçalarını bekletmez.
- **Güncellenecek dokümanlar:** `docs/03` (akış planlarının birleşmesi, WPS'te sahip, rol tablosu), `docs/06`, `CLAUDE.md` (`role_scope_undefined`, `access_example.json`), `docs/sozluk.md` (tork). 0014, 0019, `docs/05` ve `docs/acik-kararlar.md` bu taslakla birlikte güncellendi.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Yola "yalnız şu alanlar" özelliği eklemek | Tek kullananı spool olurdu; `whole` aynı sonucu bugünkü şemayla verir |
| Spool'un firmasını gizlemek | Firma alanı gizlenemez kuralına ilk istisna olurdu; adı izometride zaten görünür |
| Yalnız açık punch'ı açmak | Yol kaydın durumuna bakamaz; cevap paketin tamamıdır |
| Muayene firmasına izometrinin bütün alanlarını açmak | Kaynak sayıları ve inceleme durumu, atanmayan işi anlatır (38. karar) |
| WPS'te firmayı yalnız numara çakışınca göstermek | Kişinin göremediği WPS'le çakışma gösterilemez, gösterilmesi de varlığını söylerdi |
| Yüklemede WPS'i kaynağın firmasından tahmin etmek | Ana yüklenicinin WPS'iyle çalışan taşeronun kaynağı yanlış belgeye bağlanırdı |
| Tork için ayrı kayıt türü | İkinci satır, ikinci bağ, ikinci yetki; bir bağlantının tek torku var |
| Tork için ayrı iş akışı | Bir kayıt iki muayene akışında olurdu ve iki durum alanı taşırdı; adımın uygulanıp uygulanmadığını plan zaten söylüyor |
| Tipleri her koşula tek tek yazmak | Yeni tip eklenince yirmi yer değişirdi; iki ayar yeter |
| Dosya kapatma özelliğini (`whole`) motordan kaldırmak | Kendi düzenini kuran firma kapalı isteyebilir |

## Bilinen sınırlar

- Karışık raporu ve test paketi dosyasını indiren taşeron, öteki taşeronların sonucunu saklar; yetki sonradan daraltılınca kopya geri alınamaz.
- Paket sahibi taşeron, öteki firmanın punch açıklamasını ve fotoğrafını okur; açıklamaya yazılmış kişi adı da görünür.
- Dar kişinin "Sorumlu firma" süzgecinde yalnız kendi firması seçilir (0014 §6); öteki firmaların punch'ını o süzgeçle ayıramaz.
- Flanş, elle NDT talebine eklenebilir: koşul dilinde "listedekilerin hiçbiri şu tiplerden değil" ayar listesiyle yazılamıyor. Hazır düğme eklemez.
- Yeniden sıkılan flanşın eski torku yalnız geçmiştedir.
- Kaynak sayılmayan tipte `weld_length_mm` yine hesaplanır; boya bakan tek gösterge NDT sonucu ister.
- Yedekteki ya da eski projedeki 1.0.0 tanımı muayene firmasını geniş görmeyi sürdürür (0014, "Bilinen sınırlar").

## Açık nokta (proje sahibine sorulabilir, hiçbir parçayı bekletmez)

**Flanşın tork kaydını kim girer, onay ister mi?**

- A: Fit-up gibi: inspektör ya da taşeronun kalite sorumlusu gönderir, kalite mühendisi onaylar.
- B: Onay istemez; gönderilince biter.
- C: İmalat ve saha mühendisi girer, inspektör onaylar.
- Önerim: A. Öteki muayenelerle aynı düzen, "gönderen kendi işini onaylamaz" kuralı da işler. Cevaba kadar tasarım A'dır; değişirse yalnız paketteki iki rol listesi değişir.
