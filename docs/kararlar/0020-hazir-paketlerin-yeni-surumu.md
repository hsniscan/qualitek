# 0020: Hazır paketlerin yeni sürümü (4-1b ve 4-1c)

Durum: **tarafsız tasarım denetiminden geçti, bulgular işlendi** (23 Aralık 2026). Denetçi önerilen tanımı gerçek motorla 40 rastgele dünyada iki ayrı hesapla karşılaştırdı; sızıntı ve yüksek bulgu çıkmadı. Neyin değiştiği sondadır. **4-1b yazıldı** (aynı gün; "4-1b'nin yazdığı"), kod denetimi bekliyor; 4-1c yazılmadı.

## Bağlam

Karar 0014 yetki katmanını kurdu ve paketleri kasıtlı olarak bekletti: altı saha sorusu açıktı ve cevap gelene kadar en kapalı yol geçerliydi. Proje sahibi 23 Aralık 2026'da dokuz açık sorunun hepsini cevapladı (`docs/acik-kararlar.md`, 61 ile 69). Dördü (61, 64, 65, 66) taslaktaki kapalı yolu açar; bu karar **ne kadar** açıldığını satır satır yazar.

0014 §6 ve §7'deki paket içeriği geçerlidir, yalnız aşağıdaki yerlerde değişir. Çelişirse bu karar geçerlidir.

Önerilen tanım geçici bir kopyada hazır paketlere yazıldı: üç küme de (`core`; `core` ve `welding`; üçü) doğrulayıcıdan, her rolün kapsamı tanımlı mı denetimi (`role_scope_undefined`) açıkken hatasız geçti; dar rollerin yolları, gizli alanları, eylemleri ve menüleri motorun kendi hesabıyla çıkarıldı. "Beklenen tablolar" oradan değil, kuraldan elle yazılmıştır ve o hesapla karşılaştırılmıştır. Geçici kopya silindi.

**Şema değişmez.** 4-1b motorda tek bir küçük işlev ister (`checkStep`, §7); okuma tarafında motor değişmez. Cevapların İş 5'e ve Faz 2'ye bıraktığı kurallar da §7'dedir.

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

Bugünkü tasarım budur, yetki eklenmez: `subcon_quality` `wps` ve `pqr` türünde yalnız `read` taşır. `create` ve `update` kaynak mühendisinde ve proje yöneticisindedir. **"Sahibi" boş gelir ve zorunludur.** Yazan kişinin tarafıyla dolu gelseydi, taşeronun belgesini giren kişi onu değiştirmeyi unutunca belge ana yüklenicinin sayılır ve bütün taşeronlara açılırdı. Motor geniş kapsamlı kişide firmayı zaten kendiliğinden doldurmaz (0014 §6). "Satırı çoğalt" anahtar alanlarını boşalttığı için sahip orada da boş gelir. Ekranların işi (ölçütleri `docs/05`, İş 6, 7 ve 8):

- sahip olarak ana yüklenici seçilince yanında "Bu belgeyi bütün taşeronlar görecek" yazar;
- var olan belgenin sahibi ana yükleniciye **çevrilirken** aynı cümle onay ister;
- toplu girişte ve yüklemede sahip bütün satırlar için bir kez seçilebilir.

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

- İzometride iki taşeronun adı da görünür: firma alanı gizlenemez, atanan kaynağın firmasını zaten okur.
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
| Paketin bütün punch'ları, kimin sorumluluğunda olursa olsun: açıklama, kategori, sorumlu firma, durum, fotoğraflar | Punch'ı açan, sorumlu ve kapatan kişilerin adı (başka firmanın personeli); adımı gönderen ve onaylayan başka firmanın kişisiyse onun da adı (§7, 4); punch'ın kendisine verilmemiş izometrisi |
| Kapanmış punch'lar da. Cevap "paketin tamamını görür"dür; ayrıca yol kaydın durumuna bakamaz: "yalnız açıklar" denseydi motor değişikliği gerekirdi | Sahibi olmadığı paket, içinde kendi kaynağı olsa da: paket, belgeleri ve başkalarının punch'ları |

- **Yazma açılmaz.** Bağdan açılan kayıt yalnız okunur: `punch_item` üzerindeki `update` yetkisi yalnız sorumlusu olduğu ya da açtığı kayıtta işler. **Adım için bu bugün yazılı değildi** ve Faz 2'de açık olurdu (§7, 2).
- Sayılar artık listeyle tutar: "A kategorisi açık punch: 3" yazan paketin üçü de listede görünür. Paketteki kaynak sayısı bütün firmalarındır ve listeden büyük kalabilir.
- Punch listesinin sayısına bu kayıtlar da girer; "Sorumlu firma" süzgeci bizimkileri ayırır.
- Şablondan dosya **üretmek** ayrı yetkidir ve taşeronda yoktur; üretilmiş olanı açar.

### 7. Motor kuralları

2'nin işlevi 4-1b'de yazılır; ötekiler onu bekletmez.

1. **Taraf parçası yazılmamış anahtar metni** (İş 5, parça 5-3b; karar 0019 §1, "Metinden kayda"). Metin önce görünen adın tamamıyla, sonra anahtarın taraf dışındaki parçalarıyla karşılaştırılır; ikincisinde birden çok kayıt uyarsa `many`. Ad ayrıştırılmaz, adayların görünen adıyla karşılaştırılır: firma adında `/` geçebilir.
2. **Dar rol, adımı yalnız kendi işinde gönderir** (Faz 2). Adım göndermek için `read` yeter (karar 0007, kural 2). Bu, okuma kapsamı ile iş kapsamı aynıyken güvenliydi. 66. karardan sonra taşeron, kendi paketindeki başka firmanın punch'ını **okur** ve `punch_closure` akışının "kapat" adımında görevli roldedir: kural değişmezse rakibin punch'ını kapatmaya gönderebilirdi. Kural: dar kapsamlı rol bir adımı, durumu ya da taraf noktasını ancak kaydı bir **yazma yoluyla** (kaydın firması, ikinci firma, açan, atama) kapsıyorsa gönderir, onaylar, geri alır ya da kapatır; `via` ve `shared` yetmez. `libs/engine/src/access/ways.ts` içindeki `reachFor(…, 'update')` aynı listeyi verir; ikinci bir liste yazılmaz. Kural kimseyi haksız yere durdurmaz: NDT firması talepte ve kaynakçı testinde ikinci firmadır, muayene firmasına iş atanmıştır, taşeron uygunsuzluğun ve punch'ın sorumlusudur.

   Unutulmasın diye **4-1b'de** üç şey yapılır:
   - Karar 0007 kural 2'ye ek yazılır (bu taslakla yazıldı): Faz 2'yi yazan önce onu okur.
   - Motora `checkStep(access, izin, roller, hedef)` eklenir. `roller` adımın listesidir (`submit_roles`, `approve_roles`, `revoke_roles` ya da noktanın rolü). Kişinin o listedeki rollerinden **aynı biri** kaydı yazma yoluyla kapsamalıdır (yarımlar birleştirilmez, 0014 §2); kapsamı `all` olan rolde her kayıt. Kayıt görünmüyorsa `not_found`, görünüyor ama kapsam yoksa `forbidden`. İzin yeni bir türdür (`access.step(tür)`): türü okuyan her rol için, `update` yetkisi olmasa da `reachFor(…, 'update')` yolları. Hesap sahipliği adım hakkı vermez (0014 §2). Firmalar `recordParties` ile, öteki yazma denetimleri gibi kilitten sonra okunur. Rota Faz 2'dedir; işlev birim testiyle ve gerçek paketlerle sınanır.
   - **Çakışma listesi:** görevli dar rolün aynı kaydı yalnız okuma yoluyla da görebildiği akışlar test dosyasında elle yazılır ve paketlerden hesaplananla karşılaştırılır. Bugün ikidir; üçüncüsünü doğuran paket değişikliği testi düşürür:

     | Akış | Rol | Yalnız okutan yol |
     | --- | --- | --- |
     | `weld_inspection` | Taşeron kalite | NDT firması olarak yazıldığı talepteki kaynak (`ndt_request.welds`) |
     | `punch_closure` | Taşeron kalite | Kendi paketindeki punch (`test_package`) |
3. **Matris hücresi** anahtar alanıysa kaydın görünen adı yazılır (Faz 2, matris görünümü).
4. **Bağdan okunan kayıtta adım adları** (Faz 2). Adımı gönderen ve onaylayan kişi herkese adıyla görünür (14. karar). İstisna: dar kişi kaydı yalnız `via` ya da `shared` ile okuyorsa (2'deki kapsam yoksa) ve kişi başka firmadansa "başka firmadan bir kişi" yazar. Yoksa rakibin punch'ını kapatmaya gönderen personel adıyla görünür, 34. karar ("taşeron öteki taşeronun ekibini görmez") delinirdi. Kişinin firması, adımı yazan işlemin `actor_party_id` değeridir (karar 0019 §7). O güne kadar bu alanlar boştur.
5. **Eski anahtarın firması** (5-3a ve 5-3b). WPS'in sahibi düzeltilince eski anahtar "WPS-001 / B Taşeronu"dur. Dar kişide "önceki numaralar"da, aramanın `oldKey` değerinde ve geçmişte taraf parçası, kendi firması değilse "başka firma" yazar (karar 0019 §3).

### 8. Çizimsiz izometri ve destek adresi (67 ve 68. kararlar)

- `isometric.drawing` alanından `required` kalkar. `iso_grid` için kayıtlı süzgeç eklenir: "Çizimi eksik" (`drawing` boş). İzometriden veri çıkarma çizim ister: Faz 2 için `step:extract:submit` olayında `drawing` boşsa engelleyen bir denetim kuralı yazılır.
- Destek adresi paketi değiştirmez (karar 0017 §8).

### 9. Flanşlı ve dişli bağlantılar, tork kaydı (58, 69, 71 ve 72. kararlar; parça 4-1c)

**Tipler ve tek liste.** `weld_types` listesine `fj` (Flanşlı bağlantı), `thd` (Dişli bağlantı) ve kaynak sayılan dört tip (`sob`, `sow`, `tw`, `sp`; 72. karar) eklenir. Hangi tipin kaynak sayılmadığı ve hangisinin tork istediği her koşula ayrı yazılmaz, iki proje ayarında durur:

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
| Kaynak (`bw`, `gw`, `fw`, `sw`, `let`, `sob`, `sow`, `tw`, `sp`, `other`) | Evet | Evet | Hayır |
| `fj` | Hayır | Hayır | **Evet** |
| `thd` | Hayır | Hayır | Hayır |

- İki plan yazılır: `non_weld_joints` (`fitup` ve `welding` uygulanmaz) ve `no_torque` (`torque_joint_types` dışındakilerde `torque` uygulanmaz). Bir kayda birden çok plan uyarsa **birinin `applies: false` demesi yeter**; bu kural `docs/03`'te yazılı değildi, 4-1c yazar. Uygulayan Faz 2'dir.
- Hiç adımı kalmayan kaydın durumu "Başlamadı" değil "Muayene gerekmez" görünür. Yeni bir durum değeri saklanmaz, plandan hesaplanır (Faz 2).
- `torque` adımını fit-up'taki kişiler gönderir ve onaylar: inspektör ya da taşeronun kalite sorumlusu gönderir, kalite mühendisi onaylar (71. karar).
- `fitup_submit_grid`, durumu boş olan **her** satırı gösterdiği için flanşları da gösterirdi: koşuluna "kaynak sayılmayan tipler hariç" eklenir. Yeni görünümler: `torque_submit_grid`, `torque_queue`, `torque_form`; ilk ikisi menüye girer. Weld log tablosuna `torque_date` sütunu eklenir.

**Sayımlar.** Kaynağa iki hesaplanan alan eklenir: `joint_unit` (kaynak sayılmayan tipte 0, ötekinde 1) ve `weld_inch` (`size_inch` ile `joint_unit` çarpımı); `weld_length_mm` da aynı çarpanı alır. Ölçüler `joint` → `joint_unit`, `inch_dia` → `weld_inch`. Kaynak sayan **her** gösterge ve toplamın `where` koşuluna `joint_unit is 1` eklenir. Dar bir liste ("yalnız ölçüsü yetmeyenler") seçilmedi: flanş bir NDT talebine girince sonuç sayan göstergelere de girerdi.

Hazır bir taslak vardır ve ondan başlanır (5-0'da yazılıp çıkarılan fark ve 74 durumluk testi; koordinatördedir). Adları değişir: `counts_as_weld` → `joint_unit`, `counted_size_inch` → `weld_inch`; tip listesi alanın içinden ayara taşınır.

| Yer | Değişen |
| --- | --- |
| 40 gösterge: kapsam, kaynatılan, ilerleme, tamir oranı, çap ortalamaları, `rt_reject_rate`, hata dağılımları, `rt_backlog_by_category`, `ndt_<yöntem>_applied`, `_accepted`, `_rejected` (21), `pt/rt/ht_required_percent_sum` ve `_reported` | Koşul |
| `pt/rt/ht_required`, `_backlog`; `welder_bw_count` | Değişmez: ötekilerden hesaplanır ya da yalnız BW sayar |
| `isometric`, `spool`, `line` üzerindeki `weld_count`; `test_package.weld_total`, `weld_done`, `ndt_progress.required_count`, `done_count`; `ndt_request.weld_count`, `reported_count` | Koşul (9 toplam) |
| `welder` üzerindeki `weld_count`, `rt_tested`, `inch_dia`, **`last_weld_date`**, `first_rt_count`, `first_rt_accepted`, `first_rt_rejected` | Koşul (7 toplam). `last_weld_date` koşulsuz kalsaydı flanşa yazılmış bir tarih kaynakçının süreklilik süresini uzatırdı |
| `spool.fabrication_percent`, `line.progress_percent`, `welder.reject_rate` | Değişmez: ölçüden ya da göstergeden okur |
| `welder_first_production_rt` kuralının sayımı | Koşul |
| `spool.test_package`, `penalty_*`, `inspector_reject_rate`, `inspection_summary` | Değişmez: kaynak saymaz |
| `isometric.draft_count`, `matched_count`, `unmatched_count`; `iso_matched_welds`, `iso_unmatched_welds` | Tip koşulu (taslak satırında `joint_unit` yoktur). Çizimden okunan flanş taslak listesinde görünür, "kaynak" sayısına girmez |
| `rt_category` | `visible_when`: kaynak sayılan tip. Varsayılan yine yazılır, ama flanşta gösterilmez |
| `ndt_requirement`, `create_ndt_request` kuralları | Tip koşulu: genel bir NDT kuralı flanşa yüzde yazmaz, "RT bekleyenler" süzgecine de düşmez |
| Yeni kurallar: `ndt_request` ve `ndt_report` açılırken ve `welds` değişirken | `{ "each": "welds", "field": "joint_unit", "is": 1 }` sağlanmazsa engeller. Yoksa iki kaynak ve bir flanşlı talep "2 / 2 raporlandı" görünürken flanş beklerdi |
| NDT firmasının `weld` için `visible_fields` listesi | **`joint_unit` eklenir.** Eklenmezse gizli alandan hesaplanan `ndt_request.weld_count` NDT firmasından da gizlenir (denendi). `ready-roles.test.ts` içindeki alan listesi de değişir |

Koşulların ikisi ayrı yazılır ve karıştırılmaz: **ekranı süzen ya da alanı gizleyen** koşul tipe bakar (`weld_type in settings.non_weld_joint_types`), **sayan** koşul `joint_unit` alanına. Hesaplanan alan Faz 2'ye kadar boştur (karar 0019 §2): fit-up listesi `joint_unit` ile süzülseydi Faz 1'de boş açılırdı. Yeni iki kural da Faz 2'de çalışır; o güne kadar talebe elle flanş konabilir, sayım koşulu korur.

Bu tanım da geçici bir kopyada yazıldı: 40 gösterge, 16 toplam ve kurallarla doğrulayıcıdan, rol kapsamı denetimi açıkken hatasız geçti.

**SOB, SOW, TW ve SP** listeye eklenir ve dördü de kaynak sayılır (72. karar): fit-up'tan ve kaynak muayenesinden geçer, adede ve inç-dia hesabına katılır, `non_weld_joint_types` listesine yazılmaz. Açılımlarını bilmiyoruz; etiket iki dilde de kısaltmanın kendisidir, uydurma bir ad yazılmaz. Firma adı "Tabloyu düzenle" (İş 6b) ile değiştirebilir. "Diğer" kalır.

**VT ve NDT sütunları** (73. karar). 1.7.0 weld log tablosunda VT'nin tarihini, rapor numarasını ve sonucunu; her NDT yönteminin oranını, talep numarasını, rapor numarasını, tarihini ve sonucunu; RT, UT ve PAUT'ta hata tipini ve hata ölçülerini ayrı sütun olarak gösterir. Bugün tabloda yalnız `vt_result` ile grubun özeti (oran, sonuç) açıktır, hata tipi ve boyu yalnız RT ve PAUT'ta vardır, yöntem listesinde UT ve MT yoktur.

**Hata öğeleri** (74. karar). Bir kaynağın bir yöntemdeki hataları ayrı ayrı girilir: tip, boy ve yer; UT ve PAUT'ta ayrıca yükseklik ve derinlik. Tabloda en büyük hata değil, **bütün hataların toplam tamir boyu** yazar; döküm ayrı açılan ayrıntı bölümündedir. Bugün raporun kaynak satırında yöntem başına tek hata tipi ve tek boy vardır.

**Tamir, kesme ve yeniden kaynak satırları** (75 ile 82, 85, 86 ve 91. kararlar). Reddedilen kaynaktan yetkili kişi yeni satır açar; satır **kendiliğinden açılmaz**. Üç tür vardır:

| Tür | Numara | Ne zaman | Kaynak adedi ve inç-dia |
| --- | --- | --- | --- |
| Tamir | W04R1, W04R2 | Hatalı yer onarılır | **Katılmaz** |
| Kesme | W04C1 | Boru tamamen kesilip yeniden kaynatılır | Eski kaynağın yerine geçer; toplam bir kalır (78. karar) |
| Yeniden kaynak | W04RW | Ret olmadan, örneğin revizyonla kesilen; ret almamış kaynaktan yalnız bu açılır (80. karar) | Kesme ile aynı |

Kimlik ve malzeme alanları kopyalanır; kaynakçı, tarih, muayene ve hata alanları boş gelir; satır hangi kaynaktan açıldığını gösterir (tamirde `is_repair` ve `repair_of`). Türü kişi seçer, program yalnız önerir: iki tamirden sonra kesmeyi (sayı proje ayarıdır, 79. karar). Satırı hazır rollerde kalite ve kaynak mühendisi açar; hak "Roller" ekranından başka role verilebilir (77. karar). Kesme ya da yeniden kaynak açılınca eski kaynak "kesildi" olur ve bitmiş sayılmaz.

Genel kural olarak yazılır, motorda kaynak adı geçmez: **bir kayıttan yeni kayıt türeten işlem.** Birden çok adlı türü olabilir; her türün numara soneki, kopyalanan ve boş gelen alanları, sayıma katılıp katılmadığı ve aslına etkisi tanımdadır. Şemada karşılığı yoktur, eklenir.

Bu bölümün (VT ve NDT sütunları, hata öğeleri, türetilen satırlar) **tasarımı burada değildir**, karar 0022'dedir. Cevaplanmış olanlar: kesmenin numarası W04C1'dir, ret almamış kaynaktan yalnız RW açılır (80); tamir satırı sayıma katılmaz (76); tamirin reddi ceza doğurmaz, kesilenin reddi doğurur (86); tamir ve kesme satırında hangi muayenenin zorunlu olduğu 85 ve 91'dedir. Sonek kuralının ayrıntısı, sıralama, atama önerisi ve toplam tamir boyu 0022'nindir.

**Weld Log'daki numara.** Bağlantı numarası aynı alandadır (`weld_no`); aynı izometri ve spool'da `W01` ve `F01` yan yana durur.

## Beklenen tablolar

**Dar rollerin gördükleri.** 0014 §6'daki tablonun yerine geçer; değişen satırlar kalındır. Testlerin ortak kaynağı budur.

| Tür | Taşeron kalite (`own`) | NDT firması (`own`) | Üçüncü taraf (`assigned`) |
| --- | --- | --- | --- |
| `weld` | Kendisinin; **NDT firması olarak yazıldığı talepteki kaynaklar, bütün alanlarıyla (okur)** | Kendisine gönderilen taleptekiler ve kendi firması adına yazılmış olan, sayılı alanlar | Atanan |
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
| `ndt_request` | Kendisinin; NDT firması olarak yazıldığı | Kendisine gönderilen | Yetkisi yok |
| `ndt_report` | İçinde kendi kaynağı olan, NDT firması olarak yazdığı; **dosya açık** | Kendisinin; içinde kendi firması adına yazılmış kaynak olan | İçinde atanan kaynak olan; **dosya açık** |
| `ncr` | Sorumlusu olduğu | Sorumlusu olduğu (okur) | Sorumlusu olduğu, açtığı |
| `punch_item` | Sorumlusu olduğu (yazar); **kendi paketinin bütün punch'ları (okur)** | Yetkisi yok | Sorumlusu olduğu, açtığı |
| `staff` | Kendi firmasınınki, yalnız bağdan | Yetkisi yok | Yetkisi yok |

- Üçüncü taraf, her türde firmasının sahibi olduğu ve kendi açtığı kaydı da görür (0014 §6); tabloda yinelenmedi.
- **Taşeron NDT firması olarak yazılırsa** (kendi PT'sini yapan taşeron gibi) o talepteki rakip kaynakları kaynakçı, tarih ve sonuç dahil görür. Yol 0014'ten gelir ve türe bağlıdır: NDT rolünde `visible_fields` alanları sınırlar, taşeron rolünde sınır yoktur. Davranış kalır: talebi ana yüklenicinin yetkilisi keser ve NDT firmasını o seçer; karışık talep kesmezse bir şey açılmaz. Yalnız okunur (§7, 2).

**Eylemler** (`r` okur, `c` açar, `u` düzenler, `e` dışa, `i` içe aktarır, `a` atar). Dar rollerde bunlardan başka tür yoktur:

| Rol | Türler |
| --- | --- |
| Taşeron kalite | `r`: `welder` `wps` `pqr` `qualification` `spool` `line` `isometric` `ndt_request` `ndt_report` `test_package` `tp_document`; `ru`: `ncr`; `rcu`: `punch_item`; `ruei`: `weld`; yalnız bağdan: `staff` |
| NDT firması | `r`: `ncr` `wpqt_request` `wpqt_coupon` `weld` `ndt_request`; `rcu`: `wpqt_result`; `rcue`: `ndt_report` |
| Üçüncü taraf | `r`: `welder` `wps` `pqr` `qualification` `wpqt_request` `wpqt_coupon` `wpqt_result` `weld` `isometric` `ndt_report` `test_package`; `rcu`: `ncr` `punch_item` |

Geniş rollerde değişen yalnız şudur: `qc_engineer` ve `project_manager`, `weld`, `test_package` ve `wpqt_request` türünde `assign` kazanır; arşivi okuyan yedi rol `analysis` modülünü (0014, 4-1b). `piping` 1.5.2'den beri `qc_engineer`, `isometric` ve `spool` türünde `create` de taşır; `update` ve `delete` taşımaz (129. karar, karar 0024 §10). `piping` 1.9.0'dan beri `welding_engineer`, `weld`, `spool`, `isometric` ve `line` türünde `create` ve `import` taşır; son üçünde `update` taşımaz (karar 0025 §3, karar 0034 §6).

**Menü.** Taşeron 9 modül 32 sekme (tork sekmeleriyle 34), NDT firması 4 modül 8 sekme, üçüncü taraf 9 modül 28 sekme. Üçüncü tarafta "İzometriler" altında yalnız `iso_grid` vardır; inceleme kuyruğu ve taslak listesi yoktur. Sekme sekme tablo `ready-roles-menu.test.ts` içinde elle yazılır.

## Testler

- **Tablolar:** yukarıdaki üç tablo, gerçek paketlerle; her rolün kapsamı tanımlı mı denetimi bundan sonra olağan doğrulamadadır.
- **Rapor dosyası:** A ve B'nin kaynağı olan rapor: ikisi de raporu ve dosya alanını alır; A'nın cevabında B'nin kaynağının **kimliği, numarası, sonucu, hata tipi ve film numarası** yoktur (kanarya). Yalnız B'nin olan rapor A'ya 404. A'nın kaynağı rapordan çıkınca, silinince ve firması değişince her ikisi kapanır.
- **Muayene firması:** atanan kaynağın izometrisi açılır, sayılar ve durum yanıtta yoktur; aynı izometrideki atanmamış kaynak 404; atama bitince izometri, rapor ve dosya kapanır; aynı izometride ikinci atama varsa açık kalır; yalnız test paketi atanınca izometri 404. NDT rolüyle aynı firmanın öteki kişisine izometri açılmaz.
- **Spool:** montajı verilen izometride başkasının spool'u: numara, firma ve yüzde vardır, altı alan `closed` listesindedir; kaynakları 404. Yalnız imalatı verilen izometride 404. Kendi spool'unda bütün alanlar. Kapalı alanla süzme ve sıralama `unknown_field`. Montaj taşeronu değişince kapanır.
- **Test paketi:** sahibi A, içinde B'nin kaynağı ve punch'ı: A belge alanlarını ve B'nin açık ve kapalı punch'ını okur; B'nin kaynağı, izometrisi, raporu A'ya 404; punch'taki kişi adları yok; A, B'nin punch'ını güncelleyemez (403) ve silemez. B paketi, belgeleri ve A'nın punch'ını görmez. Paketin sahibi değişince ikisi yer değiştirir.
- **WPS:** iki firmada aynı numara açılır, aynı firmada açılmaz; görünen ad firmayı taşır; taşeron B, A'nın aynı numaralı WPS'ini hücrede, seçme kutusunda, aramada, geçmişte görmez ve varlığını iletiden öğrenmez; "WPS-001" metni iki aday varken `many`, B'nin gördüğü tekken o kayıt.
- **Yeni dört yolun dolaylı yüzü** (rapor, spool, izometri, punch): bağdan süzme ve sıralama 4-1b'de; işlem listesi 5-1b'de (`packages-operations.db.test.ts` cümlelerle, `packages-random.db.test.ts` rastgele projelerle), geçmiş ve `previousKeys` 5-3a ile 5-5'in kanaryasında. Punch'ta adım adları Faz 2'de.
- **Rol çifti:** taşeron, NDT firması olarak yazıldığı karışık talepteki rakip kaynağı okur, güncelleyemez, adımı için `checkStep` `forbidden` verir; talepten çıkınca kapanır.
- **`checkStep`:** sahibi, ikinci firma, açan, atanan → geçer; `via` ve `shared` → `forbidden`; görünmeyen → `not_found`; listede olmayan rol, hesap sahibi, başka kaydın firması → ret; iki rolden biri listede, öteki kapsamda → ret. Çakışma listesi paketlerden hesaplananla aynı.
- **Bağlantı tipleri (4-1c):** `joint_unit` ve `weld_inch` her tip için; hazır 74 durumluk test, yeni adlarla (hesap Faz 2'dedir, test tanım üzerindendir: kaynak sayan hiçbir gösterge ya da toplam koşulsuz değildir, istisnalar gerekçeli listededir). `fitup_submit_grid` koşulu flanşı dışarıda bırakır ve hesaplanan alana bakmaz; NDT firması `ndt_request.weld_count` alanını görür.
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
13. `checkStep` `via` yolunu sayar, roller listesine bakmaz ya da iki rolün yarımlarını birleştirir; çakışma listesine yazılmamış bir akış eklenir.
14. Taşeronun `ndt_company` yolu `weld` tablosundan düşer ya da NDT rolündeki alan sınırı kalkar.
15. "Sahibi" kendiliğinden dolar ya da zorunlu olmaktan çıkar.
16. `last_weld_date` koşulsuz kalır; `joint_unit` NDT firmasının görünür listesinden çıkar; fit-up listesi `joint_unit` ile süzülür.
17. (Faz 2) Rota `checkStep` çağırmaz; iki plandan sonuncusu kazanır; bağdan okunan punch'ta başka firmanın kişisi adıyla görünür. (5-3a) WPS'in eski sahibi dar kişiye adıyla görünür.

## Parçalar, sürümler ve sıra

| Parça | İçerik | Sürümler | Beklediği |
| --- | --- | --- | --- |
| 5-0 | Yalnız `slots` (karar 0019) | `piping` 1.1.0 | |
| **4-1b Yetki** | 0014'ün 4-1b listesi ve bu kararın §1 ile §6, §8'i; `checkStep` ve çakışma listesi (§7, 2); `role_scope_undefined` açılır; elle yazılan tablolar, örnek dosya, ölçüm | `core` 1.1.0, `welding` 1.1.0, `piping` **1.2.0** | 5-0 |
| **5-0b Kaynakçı sıraları** | Kaynakçı sıralarının tabloda ayrı sütunları; "Kök" ve "Kapak" altında ikişer kaynakçı (70. karar) | `piping` **1.3.0** | 4-1b |
| **4-1c Bağlantı tipleri ve tork** | §9; ayrıca VT ve NDT sütunları, eksik yöntemler (UT, MT), hata öğeleri; tamir, kesme ve yeniden kaynak satırları: tasarımı karar 0022'de (73 ile 88, 90 ve 91. kararlar) | `piping` **1.7.0** (1.4.0 yalnız NDT kurallarıdır, karar 0023; 1.5.0 yalnız yeni satır, karar 0024) | 4-1b, 5-0b |
| **6-3d-2d Açma yetkisi** | Kalite mühendisi izometri ve spool açar; ikisine `describe` (129. karar, karar 0024 §10) | `piping` **1.5.2** | 4-1b |
| **137 İzometriden gelen değer** | Yeni kaynakta Area ve Line izometriden gelir; alan ve yetki değişmez (karar 0024 §5.1) | `piping` **1.6.0** (4-1c bu yüzden 1.7.0 oldu) | 6-3d-2d |
| **7a-P Position'sız kaynak** | Kaynağın `position` alanı ve kaynakçı kontrolündeki koşulu kalkar, kaynağın kartı dört bölümdür, RT category renkli etiket alır (160. karar, karar 0032) | `piping` **1.8.0** (alan kalktığı için ikinci basamak; 1.7.0 4-1c'ye ayrılmıştır) | 137 |
| **7a-P2 Kart başlıkları** | Kaynağın kartının başlığına firma girer; izometrinin kartı tanımda yazılıdır (karar 0032) | `piping` **1.8.1** | 7a-P |
| **8-2 Excel yükleme** | Yüklenebilen NDT alanları, VT'de `replace_by`, kaynak mühendisine açma ve yükleme yetkisi, kaynakçıda ad ve durum isteğe bağlı (karar 0034) | `welding` **1.4.0**, `piping` **1.9.0** | 7a-P2 |
| **VT date sütunu** | Weld log tablosunda VT result'ın solunda VT date; alan ve yetki değişmez (1 Ocak 2027, karar 0034 §4c) | `piping` **1.9.1** | 8-2 |
| **8-7a Öteki listeler** | Line, isometric ve spool tablolarında yükleme girişi; alan ve yetki değişmez (karar 0034 §6) | `piping` **1.10.0** | 8-4 |
| **8-7c Welder, WPS, PQR** | Welder, WPS ve PQR tablolarında yükleme girişi; alan ve yetki değişmez (karar 0034 §6) | `welding` **1.5.0** | 8-7b |
| **8-7f1 Welder ile sertifikası** | `welder_import` girişinde `then`, `qualification_import`; sertifikada yöntem ve sertifika tarihi isteğe bağlı, "Eksik bilgi" süzgeci; yetki değişmez (karar 0034 §6) | `welding` **1.6.0** | 8-7c |
| **8-9b0 Birlikte onaylanan alanlar** | Kaynakta `decided_together` (VT tarihi, rapor no, sonuç); `subcon_weld_update` NDT başlıklarını da tanır; yetki değişmez (karar 0034 §7) | `piping` **1.11.0** | 8-7a, 8-9a |

- **Neden iki parça ve iki sürüm.** Karar 0019 §10 ikisini tek sürüme (1.2.0) koymuştu. Yetki sıkı denetim ister ve yaklaşık on beş gösterge değişikliğiyle aynı parçada denetlenirse biri ötekini gizler. Ana dala girmiş sürümün içeriği değişemediği için ikisi iki sürüm numarası alır; bunun bir bedeli yoktur. 1.3.0, sonradan araya giren 5-0b'nindir.
- `requires` ana sürüme baktığı için değişmez (`"core": "1"`). Anahtarı değişen `wps` ve `pqr` türünün eski anahtarla yazılmış kaydı yoktur: kurulu projeler eski tanımla kalır ve hiçbirinde kayıt yoktur.
- **Kurulu projeler yükselmez.** İkisi de 5-3a'dan önce ana koda girmelidir ki proje sahibinin ilk tablosu (6a) son paketlerle açılsın; yoksa üç kez yeni deneme projesi açması gerekir. İkisi de İş 5'in parçalarını bekletmez.
- **Güncellenecek dokümanlar:** `docs/03` (akış planlarının birleşmesi, WPS'te sahip, rol tablosu), `docs/06`, `CLAUDE.md` (`role_scope_undefined`, `access_example.json`), `docs/sozluk.md` (tork). 0014, 0019, `docs/05` ve `docs/acik-kararlar.md` bu taslakla birlikte güncellendi.

## 4-1b'nin yazdığı

- **İzometrinin atama yolu** (§5) türün kendi `party_access` parçasındadır, `extend_record_types` ile eklenmez: `isometrics` modülü `weld_log` modülünü zaten gerektirir.
- **Çizimsiz veri çıkarma** (§8): `isometrics` modülünde `check_drawing_present` kuralı. Kurulum kopyalama olduğu için kural şimdiden pakettedir, Faz 2'de çalışır.
- **`access.step(tür)`** kişinin türü okuyan her rolü için ayrı bir izin satırı taşır, birbirini kapsayan roller birleştirilmez: adım listesi rol adıyla sorulur. Bütün kayıtları gören ama listede olmayan rol, listedeki dar rolün yerine geçmez. Hiçbir rolün o türde işi yoksa izin yoktur; çağıran bunu, kaydı görüyorsa `forbidden` sayar.
- **`role_scope_undefined`** olağan doğrulamadadır, `--role-scopes` ve `roleScopes` seçenekleri kalktı. Eski sürümle kurulmuş projenin ne yaşadığı karar 0014, "Bilinen sınırlar" içindedir. "Roller" ekranında kuralın kendi cümlesi vardır; eski projede ise ekran kapalı gelir ve yeni proje açmayı söyler (`definition_outdated`).
- **Yan etki:** muayene firması izometriyi okuduğu için, açtığı uygunsuzluğun "İzometri" alanını artık doldurabilir. Yalnız gördüğü izometriyi seçer ve bu bağ kimseye kayıt açmaz: hiçbir yol uygunsuzluktan geçmez.
- **Bağımsız hesap:** bu kararın cümleleri `libs/engine/tests/db/packages-by-hand.ts` içinde elle yazıldı ve altı kişide, on iki rastgele projede (üç taşeron, bir NDT ve bir muayene firması, silinmiş kayıt, kaldırılmış bağ, bitmiş atama) motorla karşılaştırılır: satır, kapanan alan, bağ hücresi, bağdan süzme, görünmeyen kaydın kimliği ve değeri, düzenleme ve adım hakkı.

**Hız** (23 Aralık 2026; `node bench/access/run.ts`, 100.000 kaynak, PostgreSQL 18, ortanca ms). Makinede başka işler vardı, ölçüm bitince işlemci yükü yüzde 25'ti. Hiçbir ortanca sınırı aşmadı.

| Sorgu | Görünen | İlk 100 | Sayı | Tekil | Sınır |
| --- | --- | --- | --- | --- | --- |
| Montaj taşeronunun spool listesi (`whole`) | 8.649 | 43 | 44 | 35 | 750 |
| Taşeronun punch listesi | 2.115 | 34 | 35 | 28 | 750 |
| Taşeronun NDT raporları, dosya açık / kapalı biçim | 2.383 | 96 / 107 | 90 / 101 | 88 / 101 | 750 |
| İzometri, 1.000 işi olan muayene firması | 50 | 12 | 10 | 8 | 750 |
| İzometri, 30.000 işi olan muayene firması | 5.000 | 93 | 100 | 97 | 750 |

| İşlem listesi, ilk 50 | Ortanca | En uzun | Sınır |
| --- | --- | --- | --- |
| Taşeron | 453 | 474 | 750 |
| 30.000 işi olan muayene firması | 514 | 557 | 750 |
| İki izin (NDT ve muayene) | 1.057 | 1.281 | 1.200 |
| 15.000 kaydı görüp hiçbir işlemi göremeyen | 695 | 714 | 750 |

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
- Flanş, Faz 2'ye kadar elle NDT talebine eklenebilir (§9); sayıma girmez, ama taleplerin listesinde durur.
- Yeniden sıkılan flanşın eski torku yalnız geçmiştedir.
- Spool'un kaynak sayısı montaj taşeronuna kapalıdır, ama izometrideki toplam kaynak sayısını görür (0014 §6). Tek spool'lu izometride ikisi aynı sayıdır.
- Kendi NDT'sini yapan taşeron, NDT firması olarak yazıldığı karışık talepteki rakip kaynağı görür ("Beklenen tablolar").
- Yalnız `core` 1.0.0 kurulu projede ekranın "rolleri artık değiştirilemiyor" sözü tam doğru değildir: orada tek sorun taşeronun "personel" yetkisidir ve onu kapatan değişiklik kuralı geçerdi, ama ekran onu da kapatır. Öteki kurulumlarda iki rol birden uymadığı için söz doğrudur. Yalnız deneme projelerini ilgilendirir.
- Yedekteki ya da eski projedeki 1.0.0 tanımı muayene firmasını geniş görmeyi sürdürür (0014, "Bilinen sınırlar").

## Açık nokta

Kalmadı. Proje sahibi 23 Aralık 2026'da cevapladı: flanşın torkunu inspektör ya da taşeronun kalite sorumlusu girer, kalite mühendisi onaylar (71. karar); ortak test paketinin sahibi taşeron, öteki firmaların kapanmış punch'larını da görür (66. karar kesinleşti). Tamir, kesme ve yeniden kaynak satırlarının cevapları 75 ile 82, 85, 86 ve 91. kararlardadır.

## Denetimden sonra değişenler

| Bulgu | Değişen | Yer |
| --- | --- | --- |
| O1 Taşeron NDT firması olarak yazılınca | Beklenen tablo ve açıklaması; davranış kaldı | "Beklenen tablolar" |
| O2 Adım adları | Bağdan okunan kayıtta başka firmanın kişisi kapalı (Faz 2) | §6, §7 |
| O3 Adım kuralı unutulabilir | Karar 0007'ye ek, `checkStep`, çakışma listesi 4-1b'de | §7 |
| O4 Sahibi dolu geliyordu | Boş gelir; uyarı, onay, toplu seçim ekranların ölçütünde | §3, `docs/05` |
| O5 Flanş NDT sayımlarına giriyordu | Hazır taslaktaki 40 gösterge ve 16 toplam; iki engelleyen kural; `last_weld_date`; `joint_unit` görünür listede | §9 |
| D1 Eski sahip görünüyordu | Taraf parçası "başka firma" | §7, karar 0019 §3 |
| D2 Tek spool'lu izometri | Bilinen sınır | "Bilinen sınırlar" |
| D3 Eksik testler | Eklendi | "Testler" |

Hazır taslağın yedi açık sorusu: 1 (`rt_category`), 2 (NDT gereği), 4 (talepte flanş), 5 (çizim taslağı), 6 (NDT firmasının görünür alanı) §9'daki tabloda kapandı; 3 (muayene akışı) 69. kararla; 7 (öteki kısaltmalar) bilerek açık bırakıldı.
