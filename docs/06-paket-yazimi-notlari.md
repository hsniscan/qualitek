# Qualitek: tanım şeması, boru paketi ve doğrulayıcı notları

> Bu notlar tarihseldir. Modül ve paket yapısı `docs/kararlar/0002-modul-ve-paket-modeli.md` ile değişti; bu notlarla farklı olduğu yerde karar 0002 geçerlidir.

Kaynaklar: "Qualitek tanım şeması" (rev 17) ve "Qualitek gereksinim listesi" (rev 16), 18 Aralık 2026'da okundu.

Dosyalar:
- `schema/definition.schema.json`: JSON Schema (draft 2020-12)
- `packages/core/`, `packages/welding/`, `packages/piping/`: paketler, modül başına bir dosya. `packages/example.project.json` proje iskeletidir; `python tools/compose.py packages/example.project.json` bunları `packages/_build/example.definition.json` içinde birleştirir. (Bu notlar yazılırken paket tek dosyaydı: `packages/piping.definition.json`, `tools/build_piping.py` ile üretiliyordu; yeni yapı eski tanımla denk bulunduktan sonra ikisi 18 Aralık 2026'da kaldırıldı.)
- `tools/validate.py`: şema doğrulaması, çapraz atıf, sahiplik ve atıf kuralı denetimi. Çalıştırma: `python tools/validate.py packages/_build/example.definition.json`; tek paket için `python tools/validate.py --package packages/<id>`
- `tools/break_tests.py`: beş kasıtlı bozma testi.

Sonuç: Paket şemadan ve çapraz denetimlerden hatasız geçiyor. Beş bozma testinin beşi de yakalandı. Ayrıca sekiz ek yoklama yapıldı (seçenek ve ayar yazım hatası, eksik İngilizce etiket, `only_for` ihlali, panoda izinsiz kırılım, durum değeri yazım hatası, kural döngüsü, bilinmeyen nokta rolü); hepsi yakalandı.

"ÖNERİLEN EK" diye işaretlenen maddeler, şemada karşılığı olmadığı için eklenen en küçük yapılardır. Prose şemaya geri işlenmeleri ya da reddedilmeleri gerekir.

---

## (a) Prose şemanın sessiz ya da belirsiz kaldığı yerlerde verilen kararlar

**Genel yapı ve dil**

1. **Etiket dili.** Etiket, dil koduna göre metin tutan bir nesnedir. `project.languages` içindeki her dilin bulunmasını doğrulayıcı zorunlu tutar (GN-8). Spec örneklerinin çoğunda yalnız `tr` olduğu için bu örnekler doğrulayıcıdan geçmez. Bu bilinçli bir karardır.
2. **Üst düzey parçalar.** `schema_version` yalnız `1` olabilir. `imports`, `templates`, `scene`, `schedules` ve `data_sources` isteğe bağlıdır, çünkü her proje 3D ya da zamanlanmış iş kullanmaz. Diğerleri zorunludur.
3. **`inspection_plans`.** Spec bunun "iş akışları parçasının içinde" durduğunu söylüyor ama nerede durduğunu söylemiyor. `workflows` içinde ayrılmış bir anahtar oldu; bu adla iş akışı tanımlanamaz.
4. **`groupings`** (PR-3), `project.groupings` altına kondu. Spec yalnız "groupings altında" diyor. Bir gruplama `when` koşulları ve bir `otherwise` grubundan oluşur. Göstergede `grouping:<id>` ile kırılım olarak kullanılır. Gruplamanın kayıt türü, göstergenin kayıt türüyle aynı olabilir ya da ona bağlantıyla ulaşılabilir olmalıdır (örnek: kaynak → kaynakçı kategorisi).
5. **Alıcı listeleri** (ÖNERİLEN EK, `project.lists`). Spec örneğindeki `lists.daily_report` hiçbir yerde tanımlı değildi. Alıcı şu biçimlerden biridir: rol listesi, `approvers`, `submitters`, `lists.<id>` ya da `field:<yol>`.
6. **Ayar tipleri:** `number`, `integer`, `boolean`, `text`, `text_list`, `choice` (seçim listesine bağlı). Ayara `settings.<ad>` ile atıf yapılır. `in` işleci bir `text_list` ayarını değer olarak alabilir; işveren durma noktalı boru sınıfları böyle tanımlandı.

**Koşul ve değer dili**

7. **Değer ile atfı ayırma.** Spec bunu tanımlamıyor: `"is": "rej"` bir sabit, `"contains": "wps"` ise alan atfı. Kural şöyle konuldu:
   - Atıf olan dizgiler şu öneklerle başlar: `this.`, `source.`, `item.`, `lookup.`, `link.` ve `settings.`
   - Tek başına `this`, `item` ve `today` da atıftır.
   - Bunların dışındaki her dizgi sabittir.
   - Spec'teki `"contains": "wps"` örneği pakette `"this.wps"` olarak yazıldı.
8. **`each` niteleyicisi** (ÖNERİLEN açıklama). Spec örneğinde geçiyor ama kapalı sözlükte yok. Anlamı şudur: koşul, bağlantı alanındaki her kayıt için ayrı ayrı sınanır. `field` bağlı kayıtta okunur, `item` o kaydı gösterir, `this` ise asıl kaydı. `related` ile birlikte de kullanılabilir.
9. **`related` sayım karşılaştırması.** Tam olarak bir işleç alır (`is`, `gt`, `gte`, `lt`, `lte`); değer bir sayı ya da ayar olabilir. Bağlantı eşitliği `{"field": "welder", "is": "item"}` biçiminde yazılır.
10. **Alan yolu sözdizimi:**
    - bağlantı üzerinden geçiş: `wps.status`
    - alan grubu öğesi: `rt.result`
    - yer tutucu: `{method}.x`
    - sıra numarası: `welders[0]` (*İş 5'te kesinleşti:* `slots` taşıyan bağlantıda bu, numaralı yerin kendisidir ve boş yer kapanmaz; taşımayanda bağlı kayıtların sıradaki öğesidir. `docs/03`, "Sıralı yer")
    - seçimin etiketi: `method.label`
    - ters geçiş: `weld.test_package` ("kaynağın test_package alanı bu kayda bağlı olan kaynaklar")

    Ad çakışırsa kendi alanı önceliklidir. Ters geçiş, spec'teki `from: "kayıt_türü.alan"` gösteriminin genelleştirilmesidir.
11. **`{method}` yer tutucusu.** Değer `lookup.{method}.x` ise `set` ile birlikte yöntem yöntem açılır: satırdaki RT oranı kaydın RT oranına yazılır (`docs/03`, "Satırın aranması"). Öyle değilse değeri, varsa lookup satırındaki `method` alanından, yoksa kaydın kendi `method` alanından gelir. Grup içindeki bir toplanan değerin `where` koşulunda ise o grubun o anki öğesini gösterir (test paketindeki `ndt_progress`).

**Hesaplanan değerler ve göstergeler**

12. **İfade biçimi** (ÖNERİLEN EK). `computed.formula` için spec sözdizimi vermiyor. En küçük biçim tanımlandı:
    - sayı
    - alan yolu dizgisi (ya da `settings.x`, `today`)
    - `{op, args}`; işlemler: `add`, `sub`, `mul`, `div`, `min`, `max`, `round`, `round_up`, `round_down`, `days_between`, `add_days`, `concat`
    - `{cases: [{when, value}, {otherwise, value}]}`
    - göstergelerde ayrıca `{metric: id}`

    `args` içindeki dizgi alan atfıdır. `cases` içindeki çıplak dizgi ise seçim kimliği olarak sabittir.
13. **Hesaplanan alanda `options`** (ÖNERİLEN EK). Uygunsuzluk, punch, WPQT ve yeterlilik durumu gibi kategorik hesaplanan değerler etiket ve renk alabilsin diye eklendi. Bu sayede durum alanları kural yazmadan iş akışı durumundan türetildi.
14. **Toplanan değer:**
    - `from` üç biçimden biridir: `kayıt_türü.bağlantı` (ters), kaydın kendi bağlantı alanı (örnek: `welds`) ya da `children`.
    - `sum`, `min`, `max`, `avg`, `latest` ve `previous` için toplanacak alanı gösteren `field` özelliği eklendi (ÖNERİLEN EK); spec yalnız `measure` gösteriyordu.
    - `percent` toplamında `where` payı tanımlar, payda bağlı kayıtların tamamıdır.
15. **Gösterge birleşimi** (ÖNERİLEN EK, `formula`). Spec, bekleyen işin "iki göstergenin birleşimi" olduğunu söylüyor ama nasıl yazılacağını söylemiyor; `formula` ile yazıldı. Birleşik göstergenin kırılımları, bileşenlerin kırılımlarının alt kümesi olmalıdır; doğrulayıcı bunu denetler. Gereken adet `round_up(Σ yüzde / 100)` ile, bekleyen iş `max(0, gereken − raporlanan)` ile hesaplandı.
16. **Gösterge kırılımları** alan yolu, `day:`, `week:` ya da `month:` ile başlayan tarih ve `grouping:<id>` olabilir. Pano parçası yalnız göstergenin izin verdiği kırılımları kullanabilir.

**Alanlar ve kayıt türleri**

17. **Alan grubunda `only_for`** (ÖNERİLEN EK). Spec'teki gruba göre her yöntem aynı alanları taşır, oysa gereksinime göre hata boyu ve tipi yalnız RT ve PAUT'ta, film numarası yalnız RT'de var. Yeni yöntem eklendiğinde, ortak alanlar spec'teki gibi kendiliğinden gelmeye devam eder.
18. **Ölçüler.** `measures` değeri bir sayı ya da sayısal bir alanın adıdır. Kaynakta `inch_dia`, `joint` ve `length_mm` tanımlandı.
19. **Tablo örneği.** Spec'teki `table` örneğinde `instrument` tablo nesnesinin içinde duruyor. Bunun ayrı bir alan olması gerektiği varsayıldı; tablonun içinde izin verilmiyor.
20. **Motorun eklediği alanlar:**
    - Her kayda `id`, `created_at`, `created_by`, `updated_at` ve `updated_by` eklenir.
    - İş akışının `state_field` alanı ve durum zincirinin `held_by.field` alanı da motor tarafından eklenir; tanımda ayrıca yazılırsa hata verilir.
    - `held_by` bir seçim listesi ister (`options`, ÖNERİLEN EK). Paketin bulunduğu taraflar firma değil departmandır (yüklenici kalite ve yüklenici inşaat aynı firmadır), bu yüzden `party` tipi kullanılmadı.
21. **Muayene akışında durum değerleri** spec'te yok. Motorun yönettiği durum alanı `<adım>:<pending|approved|rejected>` değerlerini, başlamamış kayıtta ise `null` tutar. Durum zincirinde değer, durumun kimliğidir. Koşullarda ve 3D renk ölçeğinde bu değerler denetlenir.
22. **Motorun sağladığı `step_event` kayıt türü.** Spec yalnız ret satırlarını saklıyor. İnspektör ret oranı için gönderim sayısı da gerekli olduğundan gönderim, onay, ret ve geri alma olaylarının tamamı sorgulanabilir kabul edildi. Ayrılmış ad: `step_event`.

**İş akışları**

23. **`points` anahtarları rol kimlikleridir.** Spec "taraf bazında" diyor ama örnekteki anahtarlar (`client_qc`, `third_party`) rol adı. `hold` noktası o rolü ek onaylayıcı yapar, `witness` davet eder, `review` görmeye açar. Muayene planındaki `applies: false` bir adımı o grup için kapatır.
24. **Durum zincirinde durumlar.** Spec örneğinde düz dizgi, ama durumların da etikete ihtiyacı var. Bu yüzden durum, `{id, label, submit_roles, approve_roles, due_days}` nesnesi olabilir; düz dizgi de kabul edilir. Zincir düzeyinde varsayılan `submit_roles` eklendi (ÖNERİLEN EK). `transitions` şu değerlerden biridir: `forward`, `forward_and_back`, `any` ya da açık geçiş listesi.
25. **Kural tetikleyicisi `step:<adım>:submit`.** Spec tablosunda yalnız `approved` ve `rejected` var, ama denetim örneği `submit` kullanıyor. Üçü de kabul edildi.
26. **Onay geri alma.** "Yetkili rol" belirtilmemişti; iş akışına `revoke_roles` eklendi (ÖNERİLEN EK).
27. **İzometri çıkarma.** Spec bunun "motorun hazır işlemi" olduğunu söylüyor ama tanımda nereye yazılacağını söylemiyor. Adıma `operation: {name, output, uses_ai}` eklendi (ÖNERİLEN EK). "Weld log'a uygula" da aynı yolla motor işlemi oldu.

**Kurallar**

28. **Atama işlemi.** Spec, atamanın hangi kaydı nasıl dolduracağını söylemiyor. `source_field` ve `target_field` eklendi (ÖNERİLEN EK). "Elle değiştirme işaretlenir" davranışı, `update:penalty_weld` ile çalışan bir kuralla `overridden` alanını dolduruyor.
29. **Kayıt açma işleminde `collect`** (ÖNERİLEN EK). Seçili kaynaklardan tek bir NDT talebi açabilmek için eklendi. Yöntem gibi zorunlu ama verilmemiş değerlerin açılan formda kullanıcıdan isteneceği varsayıldı.
30. **Görev açma işlemi.** `task` işleminin gövdesi tanımsızdı; `{record_type, values}` oldu (ÖNERİLEN EK). `sample` işlemi spec'teki gibi yalnız yer tutucu olarak duruyor; `library` ile kural kütüphanesine atıf yapılabiliyor.
31. **Denetimin engelleme ya da uyarı seçimi proje ayarıdır.** Bu yüzden `else` doğrudan `block`/`warn` alabildiği gibi bir `choice` ayarını da gösterebilir (`check_modes` listesi: block, warn, off). Mühendisin gerekçeyle istisna açması için `exception_field` eklendi (ÖNERİLEN EK).
32. **Bağlantının ek alanlarına erişim.** `through` ile taşınan alanlar kuralda `link.<alan>` ile okunur (ÖNERİLEN EK). NDT raporundaki her kaynağın sonucu, hata tipi, boyu, yeri (`range`) ve film numarası böyle tutulur ve kuralla weld log'a yazılır. *İş 1'de değişti:* kural kaldırıldı; kaynak bu alanları toplanan değerin `field` özelliğinde `link.<alan>` ile okur.
33. **Çift tutulan ilişki.** Spec'in kendi yapısı ilişkiyi iki yerde tutuyor: kaynağın gruptaki `request` ve `report` bağlantıları ile talep ve raporun `welds` bağlantısı. Spec'e sadık kalındı ve iki taraf kurallarla eşitlendi. Bu, "hiçbir bilgi iki yerde yazılmaz" ilkesiyle çelişiyor; yeniden düşünülmeli. *İş 1'de çözüldü:* ilişki yalnız talep ve raporda duruyor; kaynaktaki yöntem alanları (talep, rapor, rapor tarihi, sonuç, hata bilgileri, film numarası) aynı yöntemin talep ya da raporundan `latest` ile toplanan değerler oldu, iki eşitleme kuralı kaldırıldı (tanım şeması dokümanı, "Paket yazımından gelen düzeltmeler").

**Görünümler, içe aktarma ve şablonlar**

34. **Görünüm eklemeleri** (ÖNERİLEN EK):
    - Tabloda `where` (kalıcı süzgeç), `sort`, `imports` (bağlı içe aktarmalar) ve `actions` (seçili satırlarda çalışan elle tetiklenen kurallar).
    - Formda `mobile`.
    - Menüde alt menü nesnesi (GN-3).
    - Kuyruk görünümü, spec'e göre kendiliğinden oluşur; menüye konabilmesi için ayrıca tanımlanabilir hale getirildi.
35. **Form ve ayrıntı bölümlerinde ters geçiş.** `wpqt_coupon.request` gibi bir ters geçiş, bağlı alt kayıtların düzenlenebilir listesi olarak gösterilir. Bu varsayımla WPQT adımlarının formları tek kayıt türü üzerinde kuruldu.
36. **İçe aktarmada `submit_step`** (ÖNERİLEN EK). SI-7'deki "Excel'den fit-up yükle ve onaya gönder" akışı için eklendi. `match` alanları sütunlardan eşlenmiş olmalıdır. Hesaplanan alana yazılamaz; otomatik numaraya ise yalnız eşleştirme için atıf yapılabilir.
37. **Şablon satırları.** `rows: "records"` yalnız liste kapsamında geçerlidir. Bunun dışında satırlar çoklu bağlantı ya da ters geçiştir. Paket çıktıdaki `files` yolu bir dosya alanında bitmelidir.

**Roller ve zamanlanmış işler**

38. **Roller:**
    - `party_kind` (rol tablosundaki "Taraf" sütunu) ve `manage_users` eklendi (ÖNERİLEN EK).
    - "On sekiz eylem" spec'te sayılmamış. Kayıt düzeyinde altı eylem tanımlandı: read, create, update, delete, export, import. Tanım yetkisi üç düzeylidir: none, view, edit.
    - Roller pakette yalnız başlangıç önerisidir; proje yöneticisi spec'e uygun olarak ekleyip çıkarabilir ve yetkilerini değiştirebilir.
    - Yüklenici kalite inspektörü rolünün kimliği `qc_inspector`, etiketi "İnspektör / Inspector".
39. **Zamanlanmış analiz.** `do.analysis` işine `inputs` (girdi göstergeleri) ve `archive_to` (arşiv kayıt türü) eklendi. `uses_ai: true` olan işlerde `ai_monthly_cap` zorunlu (ÖNERİLEN EK); spec üst sınırı şart koşuyor ama yerini söylemiyor. Bir kuralın `schedule` tetikleyicisi varsa onu çalıştıran bir zamanlanmış iş bulunmalıdır.

**Pakete özgü modelleme kararları**

40. **Boru sınıfı ve akışkan kodu:**
    - Serbest metin değil, seçim listesi yapıldı (yer tutucu öğelerle). Böylece NDT kuralı, muayene planı ve WPS matrisi aynı değerlere bakıyor; yapıştırılan metin, spec'teki gibi etiketle eşleşiyor.
    - İkisi de kaynak üzerinde tutuluyor, hat kaydında tutulmuyor. Lookup `match` aynı adlı alanları istiyor; böylece veri de iki yerde tutulmamış oluyor.
41. **Kaynak anahtarı** `[iso, spool, weld_no]`; `spool` bir bağlantıdır. Saha kaynaklarında spool boş kalabilir. Bir kaynağın numarası değişirse eski numaralar `key_history` ile saklanır.
42. **İzometri.** Her ISO numarası tek kayıttır; revizyon bir alandır ve geçmişi kayıt geçmişinde tutulur. Revizyon farkı (eklenen, silinen, numarası değişen kaynaklar) çıkarılan kaynak taslağının `change` alanındadır.
43. **Kaynakçı.**
    - Anahtar kaynakçı numarasıdır (`welder_no`; 1.2.0'a kadar otomatik sicil numarasıydı). Ana firmanın kaynak mühendisi verir. Verilene kadar geçici numara taşır: adayda deneme numarası (T001; WPQT'nin 8. adımında K-014 olur), atölye kaynakçısında firma kodu ve atölye numarası (A/014). Eskisi `key_history` ile bulunur.
    - "Nitelikli, devam ediyor, tamamlandı, diskalifiye" durumu, ilk üç üretim kaynağının RT sonuçlarından hesaplanır.
    - *`piping` 1.1.0 (23 Aralık 2026):* `weld.welders` alanı `slots` taşır; dört sıranın her biri kendi yerinde durur ve aynı kaynakçı birden çok sıraya yazılabilir (karar 0019 §2, §10). 1.0.0 ile kurulmuş projeler 1.0.0 ile kalır; yükseltme yolu yoktur. Flanşlı ve dişli bağlantı bu sürümde yoktur.
    - *`core` 1.1.0, `welding` 1.1.0, `piping` 1.2.0 (23 Aralık 2026, karar 0020):* firma kapsamları paketlere girdi. Kısaca:
      - WPS ve PQR'ın zorunlu "Sahibi" alanı vardır, **varsayılanı yoktur** ve anahtarın parçasıdır.
      - İzometride imalat ve montaj taşeronu yazılır; çizim zorunlu değildir, "Çizimi eksik" süzgeci vardır, çizimsiz izometriden veri çıkarma engellenir (`check_drawing_present`, Faz 2'de işler).
      - Kaynakçı testinde NDT firması seçilir ("Planlama" formu).
      - Kaynak, test paketi ve kaynakçı testi muayene firmasına atanabilir (`assignable`); atama yetkisi kalite mühendisi ve proje yöneticisindedir.
      - Kaynaktan geçen yollar `piping` paketindedir, çünkü `welding` kaynağı bilmez.
    - *`piping` 1.3.0 (23 Aralık 2026, 70. karar, karar 0019 §2):* dört kaynakçı sırasının adı vardır: "Root" altında "Welder 1" ve "Welder 2", "Cap" altında "Welder 1" ve "Welder 2".
      - Weld log tablosunda tek "Kaynakçılar" sütunu yerine dört sütun durur (`welders[0]` ile `welders[3]`) ve tabloda yazılır.
      - Hücrede kaynakçının numarası görünür, çünkü `welding` 1.2.0'da türün anahtarı odur.
      - "Excel'den kaynak muayenesi" yüklemesi 3. ve 4. kaynakçıyı da okur; önce yalnız ilk ikisini okuyordu.
      - Öteki tablolar, form, kart ve şablonlar alanı bütün olarak yazar (`welders`). Resmi weld log şablonunun sütunları şablon dosyası gelince ayrılır.
      - NDT grubundaki `requirement_percent` alanının adı "Gereken yüzde" yerine "NDT oranı"dır ve yardım metni taşır (83 ve 90. kararlar): oran kaynağa değil gruba aittir. 1.4.0'da alanın kimliği `group_rate` oldu; "Zorunlu" işareti 1.7.0'da ayrılır (karar 0022).
    - *`core` 1.2.0, `welding` 1.2.0 ve `piping` 1.3.0 (23 Aralık 2026, 92. karar):* menüdeki elli görünümün her biri bir açıklama taşır (`description`; kurallar `docs/03`, "Bölümün açıklaması"). `core` içinde başka bir şey değişmedi; `welding` ayrıca kaynakçının anahtarını değiştirir (93. karar):
      - `registration_no` kalktı, anahtar zorunlu `welder_no` alanıdır; proje içinde eşsizdir. Onu kaynak mühendisi ve proje yöneticisi yazar, taşeron kaynakçı açamaz ve değiştiremez.
      - `company_no` ("Firma numarası") geldi: kaynakçının kendi firmasındaki ya da atölyedeki numarası; düz metin, isteğe bağlı, eşsiz değil.
      - Türkçe adlarda sektör terimleri İngilizce, cümleler düz Türkçedir (106. karar; `docs/sozluk.md`, "Ekranda nasıl yazılır"). Yeni etiket eski dile dönerse `libs/engine/tests/ready-words.test.ts` düşer. Üç pakette de böyledir.
      - `id_document` ve onu gizleyen rol listeleri kalktı: kimlik belgesi programa yüklenmez (karar 0025). Paketlerde artık bütün kayıtları gören hiçbir rolden alan gizlenmez.
      - Toplu durum yüklemesi kaynakçıyı "WELDER NO" sütunuyla bulur.
      - Kaynakçı testinin 8. adımı numara yazılmadan gönderilemez (`check_welder_no_assigned`): adım, numarayı kaynakçının zorunlu anahtarına yazar. O yüzden numarası olan kaynakçı yeniden sınanınca da numarası yazılır. `assigned_welder_no` alanını, `welder_no` gibi, yalnız kaynak mühendisi ve proje yöneticisi yazar (93). Kural Faz 2'de işler.
      - `piping` içindeki `check_welder_active` yalnız "aktif mi" sorar: adayın da numarası olduğu için "numarası var mı" bir şey söylemezdi.
    - *`piping` 1.4.0 (24 Aralık 2026, karar 0023):* NDT kuralları sayfası elle kural yazılabilir hale geldi; hazır kural yoktur.
      - `ndt_rule`: numara (`NDT-001`), isteğe bağlı ölçütler (kaynak tipi, çap ve et kalınlığı aralığı, boru sınıfı, akışkan) ve her yöntemin oranı yan yana. Eski `method` ve `percent` alanları kalktı.
      - `ndt_methods`: `pt` yerine `mt_pt`, yeni `ut`. `pt_` ile başlayan göstergeler `mt_pt_` oldu. UT göstergesi henüz yoktur (1.7.0).
      - Kaynakta `requirement_percent` yerine `group_rate`; yanında oranı veren kuralın numarası (`group_rule`); ayrıca `vt_rate` ve `vt_rule`. LET'te `size_inch` branşın çapıdır.
      - Çap alanları üç basamaklıdır (1/8 ve 3/8 inç).
      - NDT talebi ve raporu MT/PT'de hangisi olduğunu `technique` alanında söyler (isteğe bağlı); kaynakta son rapordan gelir.
      - Ceza ve ilk üretim kuralları RT oranını 100 yaparken kuralın numarasını boşaltır: oran artık o kuralın değildir.
      - Excel yüklemesi (`ndt_rule_import`) satırı `RULE NO` sütunuyla bulur.
    - *`welding` 1.3.0 ve `piping` 1.5.0 (24 Aralık 2026, karar 0024):* tabloda hücreye yazmanın istediği satırlar; alan ve yetki değişmez.
      - `piping`: weld log'da `new_row`. Yeni kaynak, öncekinin firması, izometrisi, yeri ve tipiyle gelir; izometri değişince hat, alan, spool, boru sınıfı, akışkan, çap ve kalınlık boşalır; numara bir artar.
      - `welding`: kaynakçı listeden seçilirken numaranın yanında adı, firması ve durumu görünür (`describe`). WPS, PQR, WPQT ve yeterlilikteki inç alanları üç basamaklıdır.
      - Muayene ayrıntısı, flanş, tork ve tamir `piping` 1.7.0'dadır.
    - *`core` 1.2.1, `welding` 1.3.1 ve `piping` 1.5.1 (24 Aralık 2026, karar 0024):* yapılmış işin tarihleri `happened` taşır; alan ve yetki değişmez. Hangi tarihin işaretli olduğu `libs/engine/tests/ready-roles-writes.test.ts` içinde elle tutulur: pakete tarih alanı ekleyen iş onu iki listeden birine yazar.
    - *`piping` 1.5.2 (25 Aralık 2026, 129. karar, karar 0024 §10):* kalite mühendisi izometri ve spool açar; değiştiremez ve silemez, kendi açtığını geri alır. Listeden seçerken izometrinin yanında revizyonu, spool'un yanında firması görünür (`describe`).
    - *`piping` 1.6.0 (26 Aralık 2026, 137. karar, karar 0024 §5.1):* weld log'un `new_row` yazımında `line` ve `area` izometriden gelir (`from`); alan ve yetki değişmez. Boru sınıfı, akışkan ve çap bilerek yazılmadı: önceki satırdan taşınırlar. Muayene ayrıntısı, flanş, tork ve tamir bu yüzden 1.7.0'a kaydı.
    - *`piping` 1.8.0 (28 Aralık 2026, 160. karar, karar 0032):* kaynakta `position` alanı yoktur: formda, muayene tablosunda, kartta ve kaynakçı kontrolünde (`check_scope_process`) geçmez. Kaynakçı testindeki `position`, yeterlilikteki `positions` ve `welding` içindeki `weld_positions` listesi durur. `weld_detail` bölümleri "Yeri", "Fabrication", "Material" ve "NDT"dir. `rt_categories` listesinde Penalty turuncu, Welder production RT mavi etiket taşır; Process ve Repair renksizdir. Kaynak listeden seçilirken numarasının yanında tipi, çapı ve kaynak tarihi görünür (`describe`; WPS bağ olduğu için yazılamaz). Alan kalktığı için ikinci basamak arttı; 1.7.0 muayene ayrıntısı, flanş, tork ve tamire ayrılmış olduğu için atlandı. Kurulu projeler eski sürümle kalır, onlarda Position durur.
    - *`piping` 1.8.1 (28 Aralık 2026, karar 0032):* kaynağın kartının başlığında firma da yazar (`weld_detail.header`). İzometrinin kartı `isometric_detail` görünümündedir: başlıkta revizyon, Line ve Area; `weld.iso` ve `spool.iso` "Welds" ve "Spools" adlı sekmelerdir. `detail` yazılan türde numarasında bu kaydı taşıyan türler kendiliğinden sekme olmaz, bu yüzden ikisi de bölüm olarak yazılıdır. Alan ve yetki değişmez.
    - *`welding` 1.4.0 ve `piping` 1.9.0 (31 Aralık 2026, karar 0034):* Excel yükleme. Kurulu projeler ve kaydedilmiş firma şablonları eski sürümle kalır ve doğrulayıcıdan geçer (`tools/fixtures/installed/`).
      - `welding`: kaynakçıda ad ve durum zorunlu değildir, durum kendiliğinden "candidate" gelmez: dosyadan açılan kaynakçının ikisi de bilinmeyebilir (karar 0025 §3).
      - `piping`, başlıklar: `weld_log_import` tarihleri, WPS'i, dört kaynakçı yerini, iki heat no'yu, RT kategorisini, oranları, VT'yi ve yöntem başına NDT sütunlarını tanır. `subcon_weld_update` VT'yi de tanır. `open` ve `stand_in` yazılıdır, `approval_roles` kalkar.
      - `piping`, alanlar: toplanan NDT alanları `importable`dır; proje yöneticisi, kalite mühendisi ve kaynak mühendisi yükler. VT tarihi, rapor no ve sonucu `replace_by` taşır: proje yöneticisi, kalite mühendisi, inspector ve kaynak mühendisi (211. karar). Taşeron ile imalat ve saha mühendisi boşu yazar, doluyu değiştiremez.
      - `piping`, yetki: kaynak mühendisi `weld`, `spool`, `isometric` ve `line` açar ve yükler (karar 0025 §3).
      - `piping`, hazır süzgeçler: "Raporu eksik" ve "Yüklenen retler". Üç uyarı kuralı: `check_vt_date`, `check_weld_date`, `check_diameter`.
    - *`piping` 1.9.1 (1 Ocak 2027, karar 0034 §4c):* weld log tablosunda VT result'ın solunda VT date sütunu durur; tarihi şüpheli kaydın sarı değeri artık tabloda da görünür. Alan, yükleme başlıkları ve yetki değişmez. Kurulu projeler eski sürümle kalır.
    - *`piping` 1.10.0 (1 Ocak 2027, karar 0034 §6):* line, isometric ve spool tabloları Excel'den yüklenir (`line_import`, `isometric_import`, `spool_import`). Numarası bağa dayanan giriş `open` taşımak zorundadır: taşımazsa ekran onu eski paketin girişi sayar. Alan, tablo sütunu ve yetki değişmez. Kurulu projeler ve kaydedilmiş firma şablonları eski sürümle kalır, o tablolarda düğme çıkmaz; deneme projesinde "Baştan başlat" yeter.
    - *`welding` 1.5.0 (1 Ocak 2027, karar 0034 §6):* welder, WPS ve PQR tabloları Excel'den yüklenir (`welder_import`, `wps_import`, `pqr_import`). Numarası bağa dayanmadığı için `open` yazılmaz. Welder tablosunda `welder_status_update` ikinci sırada durur: kayıt açabilen kişiye ekran `upsert` girişini seçer. Alan, tablo sütunu ve yetki değişmez; kurulu projeler eski sürümle kalır.
    - *`welding` 1.6.0 (1 Ocak 2027, karar 0034 §6):* welder listesi sertifikayı da getirir: `welder_import` girişi `then` taşır, `qualification_import` hiçbir tablonun `imports` listesinde değildir. Sertifikada `processes` ve `cert_date` zorunlu değildir (231. karar). `cert_date` tabloda yalnız zorunlu olduğu için görünüyordu, artık görünümün `columns` listesinde yazılıdır. Hazır süzgeç "Eksik bilgi" ikisinden biri boş olanı listeler. Yöntemi boş sertifika `welder_category` gruplarında sayılmaz. Yetki değişmez; kurulu projeler eski sürümle kalır, deneme projesinde "Baştan başlat" yeter.
    - *`piping` 1.11.0 (2 Ocak 2027, karar 0034 §7):* kaynakta VT date, VT report no ve VT result birlikte onaylanır (`decided_together`, 237. karar). Taşeronun girişi `subcon_weld_update` NDT başlıklarını da tanır: `weld_log_import` içindeki adlarla, yalnız `importable` alanlar; oran (`RT RATE (%)` gibi) yoktur, onu ana firma yazar. Öneri yolu bitene kadar (8-9d) taşeronun NDT hücresi bugünkü gibi yazılmaz. Yetki ve tablo sütunu değişmez; kurulu projeler eski sürümle kalır.
44. **RT kategorisi** (`rt_category`: süreç, kaynakçı üretimi, ceza, tamir). Bekleyen işin dört kategorisini ve "ceza ile üretim kaynakları süreç yüzdesine sayılmaz" kuralını (ND-4, ND-9) bu alan taşıyor. Ceza ve üretim kaynakları için gereken yüzde 100'e çekilir.
45. **Kişi listeleri.** Punch'ı açan ve sorumlu kişi ile görev atananı, TP-8 ve TS-4'teki ayrıca yönetilen listelere uyması için kullanıcı değil `staff` kaydıdır.
46. **WPQT adım rolleri.** Spec'teki "Kim" sütununda yalnız "Test eden" ve "Üçüncü taraf" var; bunlar rollere eşlendi:
    - Test kaynağı: kaynak mühendisi gönderir, üçüncü taraf tanık olur.
    - Karar: üçüncü taraf ya da kaynak mühendisi gönderir.
    - "Gerekirse işveren", planlama adımında işverenin `review` noktası oldu.

    Sertifika onaylanınca bir kural yeterlilik kaydını açar.
47. **Yer tutucular.** Hava verisinin konumu yer tutucudur (0, 0); proje kurulurken değiştirilmelidir. Taraflar nötr yer tutucudur (Ana yüklenici, Taşeron A ve diğerleri). Gerçek proje verisi kullanılmadı.

---

## (b) Mevcut tanım biçimiyle ifade EDİLEMEYEN ya da ancak yaklaşık ifade edilen gereksinimler

1. **ND-11 RT güvenlik bölgesi haritası.** `plan` görünüm tipi şemada var ama ilk sürümde yok; daire, yarıçap ve ölçek için alan tanımlanmadı.
2. **TS-5 Destek asistanı.** Veriyi okuyan sohbet asistanının tanımda bir karşılığı yok; motor özelliği sayıldı.
3. **TS-6 bildirim kanalları.** Telegram'dan fotoğraflı onay ve e-posta paylaşım ayarları için şemada kanal kavramı yok; bildirimler kanalsız.
4. **PR-1 kaynakçı başına günlük ortalama inch-dia.** "Çalışılan farklı gün sayısı" toplamı yok (distinct count). Pakette yalnız kaynakçı × gün kırılımlı inch-dia tablosu var. *İş 1'de çözüldü:* `count_distinct` eklendi; `welder_daily_avg_inch_dia` göstergesi (inch-dia / farklı kaynak günü sayısı) verimlilik panosunda kaynakçı kırılımıyla gösteriliyor.
5. **TP-10 yüzde dağılım.** "Her durumdaki paketlerin taraflara dağılımı ve yüzdesi" için "grup toplamına oranla" biçimi yok; yalnız adet ve matris verildi.
6. **Yöntem bazında süreklilik.** Spec "her yöntemdeki son kaynak tarihi" diyor. Kaynak → kaynakçı → yeterlilik zincirinde iki atlamalı ve yönteme göre süzülmüş toplanan değer yazılamıyor. Pakette kaynakçının tüm yöntemlerdeki son kaynak tarihi kullanıldı (yaklaşık).
7. **ND-12 ilk üç kaynak.** Kaynakta birden çok kaynakçı olduğunda "her kaynakçının ilk üç kaynağı" tam ifade edilemiyor. `related` ile `shares` "herhangi bir ortak kaynakçı" anlamına geliyor (yaklaşık).
8. **Yönteme göre tekrarlanan göstergeler.** Göstergelerde alan grubuna benzer bir `repeat_over` yok. Yedi yöntem için uygulanan, kabul ve ret ayrı ayrı yazıldı (21 gösterge); RT, PT ve HT bekleyen iş göstergeleri de tek tek yazıldı. Yeni yöntem eklemek göstergeleri kendiliğinden üretmiyor.
9. **WL-7 PDF havuzları.** NDT ve muayene raporu PDF'lerinin toplu yüklenip kaynaklarla eşleştirilmesi için dosya içe aktarma yapısı yok.
10. **IS-1 bulut klasörü.** Bağlı bulut klasöründen ISO seçme için bağlayıcı kavramı yok.
11. **RR-4 ve RR-5:**
    - Anlık analiz için elle tetiklenen bir yapay zekâ analizi işlemi yok; kural `do` listesinde `analysis` yok.
    - Analizdeki tek bir öneriyi göreve çevirmek mümkün değil; yalnız analizin tamamından görev açılabiliyor.
12. **SI-10, OB-4, TP-9 mobil giriş.** Formdaki `mobile` bayrağı dışında, telefondan fotoğraflı gönderimin tanım tarafı belirsiz.
13. **SI-3 "belge numarası eksik olanlar".** Kuyruk görünümünde kayıtlı süzgeç yok; bu sekme ancak ayrı bir tablo görünümüyle karşılanabilir. Pakette eklenmedi.
14. **ND-4 "bekleme nedeni".** Kaynak başına bekleme nedeni için alan ya da hesap tanımlanmadı; spec'te nereden geleceği belirsiz.
15. **WPQT kapsam önerisi.** Standart tablolarından kapsam önermek için kural kütüphanesi gerekiyor; spec'e göre ilk sürümde boş. Tekrar test koşulları da doğrulanmamış.
16. **QA-2 raporun tek Excel olarak indirilmesi.** Pano dışa aktarımı (`export: ["xlsx"]`) olarak varsayıldı; çıktının biçimi tanımsız.
17. **Şablon yönetimi ve imzalı belgenin dönüşü** (SI-8, TP-5). Şablonların yüklenip değiştirilmesi ve imzalı belgenin dönüşü motor davranışı. Pakette paket dokümanı için `tp_document` kaydı var, ama spec'teki "her üretilen belge bir belge kaydı oluşturur" davranışının kayıt türü tanımlanmadı.

---

## (c) Boru paketindeki sayılar

| Parça | Adet |
|---|---|
| Kayıt türleri | 27 (ayrıca motorun sağladığı `step_event`) |
| Alanlar (tanımda yazılan) | 312 |
| Alan grubu alanları | 15 tanım; yöntemlere ve taraflara açılınca 69 alan. Açılmış toplam 381 |
| İş akışları | 8 (5 muayene akışı, 20 adım; 3 durum zinciri, 18 durum) ve 1 muayene planı |
| Kurallar | 31 (9'u denetim kuralı) |
| Göstergeler | 63 |
| Görünümler | 73 (31 tablo, 20 form, 9 pano, 6 kuyruk, 3 ayrıntı, 3 matris, 1 sahne) |
| Şablonlar | 9 (biri paket çıktı) |
| Roller | 11 |
| Diğer | 13 modül, 46 seçim listesi, 20 ayar, 7 içe aktarma, 9 zamanlanmış iş, 4 sahne katmanı, 1 dış veri kaynağı |

> Tablo ilk sürümün sayılarıdır; sonraki sürümlerde güncellenmedi.

## Doğrulayıcının bilinen sınırları

- Kural döngüsünü yalnız `update:<alan>` tetikleyicileri üzerinden arıyor. Genel `update` tetikleyicileri döngü aramasına girmiyor.
- Mevcut veriyle uyum denetimi (spec'teki "300 kayıtta boş" örneği) veri gerektirdiği için kapsam dışı.
- Ayrılmalı görevin kesin denetimi üye sayısı ister. Sayı verilmezse yalnız aşağıdaki durağan durum yakalanır.

İş 1'de kapanan üç sınır ve kuralları:

- **Koşul değerlerinin tipi.** Her koşulda (görünüm, gösterge, kural, iş akışı, muayene planı, alan görünürlüğü, toplanan değer, sahne ölçeği) değer alanın tipine uymalıdır. Sayı alanı (ve `count`, `sum`, `avg`, `percent`, `count_distinct` toplamları) sayı ister; metin ve seçim alanı metin; evet-hayır alanı `true`/`false`; tarih alanı `YYYY-MM-DD`; tarih-saat alanı tarih ya da ISO tarih-saat. `null` her zaman geçer. `gt`, `gte`, `lt`, `lte` yalnız sayı, tarih ve tarih-saat alanında kullanılır. Ayar (`settings.x`) tipiyle, alan atfı (`this.x`, `source.x`, `item.x`, `lookup.x`) alanın tipiyle uyuşmalıdır; `text_list` ayarı yalnız `in` ile, metin ya da seçim alanında geçer. Tipi bilinmeyen alanlar (kullanıcı, bağlantı, dosya, seçeneksiz hesaplanan alan, otomatik numara) ve `min`, `max`, `latest`, `previous` toplamlı toplanan değerler denetlenmez. Tarih ve tarih-saat değerlerinin yalnız biçimi denetlenir; takvimde gerçek bir gün olup olmadığına (`2026-02-30` gibi) bakılmaz.
- **Rolün erişimi.** Bir işi yapan rol, işin modülüne (`modules`) ve kayıt türüne yetkiye (`records`) sahip olmalıdır. Adım yetkisi adımın rol listesinde durduğu için adımı gönderen, onaylayan, adımda muayene noktası olan, durum zincirinde kaydı ilerleten ya da onaylayan, onayı geri alan ve içe aktarmayı onaylayan rol için `read` yeterlidir; modül iş akışının (ya da içe aktarmanın) modülüdür. `editable_by` ile alanı düzenleyebilen rol, alanın modülüne ve kayıt türünde `update` yetkisine sahip olmalıdır.
- **İkinci kişi (ayrılmalı görev).** `separation_of_duty` açık akışta onay isteyen her adımda (ve durumda) en az bir onaylayıcı rol kayda erişebilmelidir. Bir rolde birden çok kişi ve bir kişide birden çok rol olabildiği için üye sayısı bilinmeden başka bir şey kesin değildir. Motor `roleMembers` (rol başına üye sayısı) verirse denetim kesinleşir: onaylayıcı rollerde hiç üye yoksa, ya da onaylayabilecek tek kişi aynı zamanda gönderebilecek tek kişiyse hata verilir. Sayısı verilmeyen bir rol o adımı denetim dışı bırakır. Python'da aynı sayılar `--role-members <dosya.json>` ile verilir.
