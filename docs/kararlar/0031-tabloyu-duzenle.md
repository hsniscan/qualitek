# 0031: Tabloyu düzenle (İş 6b)

Durum: **taslak** (26 Aralık 2026). Taslak resimleri proje sahibi gördü, sorularını cevapladı (sonda). Kodlanmadan önce tarafsız denetimden geçer.

## Bağlam

Proje sahibinin 55. kararı: yetkili kişi projenin tablosuna sütun ekler, adını değiştirir, kullanılmayanı kaldırır; herkes görür, geri alınabilir. 70. karar kaynakçı yerlerini de buraya bağladı. Firma böylece yapay zekâyı beklemeden kendi düzenini kurar; yapay zekâ (Faz 3), Excel'den tablo kurma (İş 8b) ve firma kalıbı (İş 7b) aynı yolu kullanır.

**Kodda bulunan ve tasarımı belirleyenler**

1. Rol değişikliği aynı işin eşidir: istek niyet taşır, yamayı sunucu kurar, `seen` ile iki adımda onaylanır, kilit altında yeniden sorulur (karar 0014 §13; `apps/api/src/projects/roles/flow.ts`).
2. Kayıt değiştirilince yalnız yazılan alanlar `data` üstüne konur (`change-records.ts`). Tanımda olmayan alanın değeri her yazmadan sağ çıkar: arşiv, veriye dokunmadan yapılabilir.
3. Geri alma, tanımda kalmayan alanı `field_gone` ile atlar ve söyler (`undo/skipped.ts`).
4. Seçeneğin `active` işareti şemada vardır, motor pasif seçeneği tanır. Alanın arşiv işareti yoktur.
5. Tanım sürümü görüş damgasına girer: sürüm değişince açık her tablo bir sonraki cevapta baştan okunur.
6. `app_definition_activate`, geri alınan yamanın **rol** yaması olduğunu bilmez; yalnız "uygulanmış yama" arar. Tek tür yama varken doğruydu, bu işle birlikte yetmez (§10). Günlük 50 rol değişikliği sınırı da bütün yamaları sayar.
7. Hazır weld log'daki 36 düz alandan yalnız yedisi (VT report no, VT date, NOI no, NOI date, NOI result, Repair of, Spool release form) hiçbir kuralda, göstergede, şablonda ya da içe aktarmada geçmez.

## Karar

### 1. Kim yapar

- Hesap sahibi ve `party_scope: "all"` olan bir rolünde `definition: "edit"` taşıyan etkin üye. Bugün hazır rollerden yalnız proje yöneticisi. `manage_users` aranmaz: bu yolla rol yönetilmez.
- Dar kapsamlı rol (`own`, `assigned`) `definition: "edit"` taşısa da düzenleyemez: herkesin tablosunu ancak bütün kayıtları gören kişi değiştirir; "kaç kayıtta dolu" sayısı da ona başka firmanın kaydını söylerdi.
- "Roller" ekranında bu yetkinin adı bugün "Rolleri değiştirme"dir; "Tabloları düzenleme" olur, yanında "kişileri de yönetiyorsa rolleri de değiştirir" yazar.
- Arşivli projede yapılamaz (409 `project_archived`). Ekran yetkiyi hesaplamaz: görünümün cevabı `editable: true` taşır.

### 2. Ekrandaki akış

**Tek düğme, iki bölüm.** "Sütunlar" penceresinin üstünde "Yalnız sizin ekranınız" (bugünkü gizle, taşı), altında ayrı renkte "Projedeki herkes için" ve "Tabloyu düzenle" düğmesi durur. İkinci bölüm yalnız yetkisi olana çizilir. Düzenleme sağdan açılan panelde yapılır (telefonda tam ekran); üstünde her adımda "Projedeki herkes için" şeridi vardır ve son düğmenin adında "herkes için" geçer.

1. **Liste:** tablonun sütunları, türleri; "Sütun ekle", "Kaldırılmış sütunlar". Son değişiklik bu yoldan yapıldıysa "Geri al".
2. **Form:** ad, tür, türün bir iki ayarı, yeri ("... sütununun sağında"; önerilen, etkin hücrenin sütunu, o bir grubun ya da dondurulmuş bölümün içindeyse onun sağı).
3. **"Kaydetmeden önce":** etki (§9). Hiçbir şey bu sayfadan önce yazılmaz.
4. Kaydedince panel açık kalır, "eklendi" der ve "Geri al" sunar; tablo yeni sütuna gider.

Düğme, hücresine yazılan ya da pencereyle doldurulan (`edit` değeri `inline` ya da `form`) tablolarda çizilir; ötekine eklenen sütunu kimse dolduramazdı.

### 3. Hangi türler

| Ekrandaki ad | Tanımda | Sorulan |
| --- | --- | --- |
| Metin | `text` | Yok |
| Sayı | `number` | Birim (mm, in, m, kg, °C, bar, % ya da kendi yazdığı, en çok 12 harf), ondalık (0 ile 3) |
| Tarih | `date` | "Yapılmış bir işin tarihi" (`happened`) |
| Evet / hayır | `boolean` | Yok |
| Seçenek listesi | `choice` | Var olan liste ya da yeni liste |
| Kişi | `user` | Yok (projedeki herkes seçilebilir) |
| Firma | `party` | Yok. Altında yazar: "Kaydı o firmaya açmaz, yalnız bilgidir." |

**Sonraya kalanlar:** hesaplanan ve toplanan (formül yazdırmak ayrı bir ekrandır), dosya ve fotoğraf (dosya yükleme henüz yok), başka tabloya bağ (yetki yolu ve anahtar sorularını getirir), otomatik numara (var olan kayıtlara numara vermek gerekir), uzun metin, saatli tarih, tablo içinde tablo.

Eklenen alan zorunlu yapılamaz (eski kayıtların hepsi eksik kalırdı), varsayılan değer ve biçim denetimi (`pattern`) almaz. `pattern` hiçbir zaman bu ekrana gelmez: kişinin yazdığı düzenli ifade sunucuyu kilitleyebilir. Tür sonradan değişmez; başka tür isteyen yeni sütun ekler.

**Ad.** 1 ile 60 harf; satır sonu ve görünmeyen denetim harfleri reddedilir. Aynı tabloda aynı adda ikinci sütun açılmaz (büyük küçük harf ve boşluk farkı sayılmaz, 409 `column_name_taken`): Excel'de ve süzgeçte ayırt edilemezlerdi. Ad projenin bütün dillerine aynı yazılır; sektörün adları iki dilde de İngilizcedir (113).

### 4. Alanın kimliği ve yeri

- Kimliği **sunucu** üretir: `field_` ve 12 rastgele onaltılık hane (listede `list_`, seçenekte `opt_`). İstekte kimlik kabul edilmez, addan türetilmez. "Paint" sütunu kaldırılıp aynı adla yenisi açılınca eski değerler bu yüzden belirmez.
- Alan `"custom": true` taşır: projede eklendiğini söyler. Paket dosyasında yazılamaz. Sonradan çıkarılamayacağı için baştan yazılır; panel, paket yükseltmesi ve firma kalıbı kullanır.
- Yama üç yere yazar: `record_types/<tür>/fields`, tablonun `columns` listesi, `filters` listesi (yeni sütun "Diğer süzgeçler"e gelir). Kayıt sayfası (İş 7) hiçbir bölümde geçmeyen eklenmiş alanları "Ek alanlar" başlığında kendisi çizer; form ve ayrıntı bölümlerinin kimliği olmadığı için onlara yama yazılmaz.
- Kişisel düzeni olan kişide sütun, solundaki komşusunun yanında belirir (karar 0021 §2).

### 5. Yeni sütunu kim görür, kim yazar

Bir rol yeni alanı kendiliğinden görür. Taşeron ya da müşteri, eklenen "Internal remark" sütununu kimse istemeden okurdu. Bu yüzden:

- **İç rol** (`party_scope: "all"` ve `party_kind: "main_contractor"`): görür; kaydı değiştirebiliyorsa yazar.
- **Dış rol** (öteki hepsi; "Salt okunur" da, çünkü her taraftan kişiye verilebilir): **görmez.** Ekleyen kişi her biri için "Görmez", "Görür", "Görür ve yazar" seçer; rolün yapamayacağı seçenek çizilmez.
- Kaydı hiç okuyamayan rol listede yoktur.

**Nasıl yazılır.** Rolün `hidden_fields`, `readonly_fields` ya da (listesi varsa) `visible_fields` değerine yalnız **yeni alanın** kimliği eklenir; `editable_by` hiç yazılmaz. Sonradan "Roller" ekranından olağan biçimde değişir; ikinci bir yetki kaynağı doğmaz. Bu, `docs/05`'in "yama rollere dokunmaz" sözünden dar bir sapmadır: hiçbir rolün **var olan** alandaki yetkisi değişmez.

Rolleri yönetemeyen düzenleyici (§1) dış role açamaz; seçimler kapalı durur ve nedenini yazar. Yoksa veri açma yetkisini tablo ekranından almış olurdu.

### 6. Ad değiştirme

Yalnız `label` değişir; paketten gelen sütunun da, anahtarın da adı değişir. Kimlik aynı kaldığı için değerler, bağlar, süzgeçler, kurallar ve geçmiş yerinde durur; geçmiş yeni adla yazar.

### 7. Kaldırma ve arşiv

**Şema.** Kayıt türü `archived_fields` alır:

```json
"archived_fields": {
  "field_3f9a01c27b5e": {
    "field": { "type": "text", "custom": true, "label": { "tr": "Paint system", "en": "Paint system" } },
    "places": [ { "view": "weld_log_grid", "list": "columns", "before": "wps" } ],
    "roles": { "subcon_quality": "hidden", "qc_engineer": "write" }
  }
}
```

Alan `fields` içinden buraya **taşınır**; yanında `archived: true` işaretiyle bırakılmaz. Alan okuyan bütün kod (yetki, kayıt modeli, görünüm, geçmiş) onu böylece hiç görmez; bir yerde işareti sormayı unutmak kaldırılmış sütunu göstermez. Doğrulayıcı aynı kimliği `fields` ve `archived_fields` içinde birlikte reddeder (iki dilde).

**Neresi temizlenir, neresi engeller**

| Yer | Ne olur |
| --- | --- |
| Tablo, bekleyen iş ve ayrıntı sütunları, süzgeç, sıralama, `describe`, `new_row`, form bölümü, içe aktarma sütunu | Aynı yamada çıkarılır, etkide sayılır, `places` içinde saklanır |
| Anahtar, firma alanı, zorunlu alan, `party_access`, `parent` | Reddedilir: "Kaydın numarasında" gibi |
| Kural, doldurma ölçütü ve hedefi, iş akışı, gösterge, ölçü, hesaplanan ve toplanan alan, koşul (`where`, `visible_when`), matris ekseni, hazır süzgeç, rapor şablonu, zamanlanmış iş, 3D | Reddedilir; kullanan yerlerin adları yazılır |
| Son görünen sütun, son form alanı | Reddedilir |

Yer listesi elle değil **şemadan** çıkarılır (`ROLE_LISTS` gibi): şemaya alan adı taşıyan yeni bir yer girerse test düşer, "bilinmeyen yer" engel sayılır. Engellenen sütun için panel kişinin kendi ekranında gizlemesini önerir.

**Veri** hiç yazılmaz: değerler `data`, bağlar `record_link` içinde kalır. Arşivdeyken geçmişte, aramada, dışa aktarmada görünmez.

**Geri getirme.** Eski yerine (komşusu yoksa sona), içindeki değerlerle. Yetki `roles` anındaki gibidir; o günden sonra açılan dış rol görmez, kaldırılmış rol atlanır. Ad bu arada alındıysa yeni ad istenir. Süresi yoktur. Rol kaldırma, arşivdeki alanın rol listelerini de temizler (`ROLE_LISTS` genişler). Arşivden kalıcı silme yoktur.

### 8. Seçenek listesi, alan grubu, sıralı yerler

**Seçenek listesi.** Madde eklenir (ad ve isteğe bağlı kısa ad), adı değişir, kapatılır (`active: false`), yeniden açılır; silinmez. Kapalı seçenek yeni kayıtta sunulmaz, eski kayıtta okunur. Liste ortaktır; etki kullanan bütün tabloları sayar. İki uyarı:

- Kural tablosunda bu listeden seçim yapılmış kurallar yeni maddeyi kapsamaz; kaç kural olduğu yazılır.
- Üstünde alan grubu kurulu liste (`repeat_over`: NDT yöntemleri, tarafları) ile bir iş akışının, kuralın ya da şablonun maddesini kimliğiyle andığı liste **bu işte yalnız ad değişikliğine** açıktır: madde eklemek altı yeni sütun ve kural demektir, kapatmak akışı durdurabilir.

**Alan grubu.** İçinde hesaplanan, toplanan ya da kuralın yazdığı alan olmayan gruba (weld log'da "Side 1", "Side 2") §3'teki türlerden alan eklenir ve bütün öğelerde birden belirir. Kaldırma, arşiv ve yetki §5 ile §7'deki gibidir.

**Sıralı yerler (70).** Yerin adı ve üst başlığı değişir; yeni yer **hep sona** eklenir (`max` ile `slot_labels` birlikte artar, en çok 12), tablodaki sırasını `columns` verir: "Fill" numarada beşinci, ekranda Root ile Cap arasında olabilir. Yalnız son yer ve ancak hiçbir kayıtta (çöptekiler dahil) dolu değilse kaldırılır; doluysa sayısı söylenir. Dolu yerin adı değişirse etki "312 kayıtta bu yerdeki kaynakçı artık Fill altında görünür" der. `slots` eklenemez ve çıkarılamaz.

### 9. Etki, onay, araya giren değişiklik, geri alma

İstek `{ id, baseVersionId, viewId, changes: [...], confirmed }`; `changes` en çok 20 niyet taşır (İş 8b çok sütunu birden ekler). Akış karar 0014 §13'teki beş adımdır. Etki şunları söyler: değişen tablolar, kaç kayıtta dolu, hangi rol görür, yazar, görmez (dış roller ayrı), hangi yerden kalkar, kural tablosu uyarısı, "ilk tablo değişikliğinden sonra paket kurulumu geri alınamaz".

- `seen`: niyet, temel sürüm, rollerin sonucu, her alanın "boş ya da dolu" oluşu. Dolu kayıt **sayısı** girmez: şantiye yazarken sayı her dakika değişir, kişi hiç onaylayamazdı.
- Geçerli sürüm temel sürüm değilse 409 `definition_changed`; ekran listeyi yeniler, formda yazılanlar durur, özet yeniden gösterilir. Kendiliğinden birleştirilmez.
- **Geri alma** yalnız geçerli sürümü yazan değişikliktir (409 `not_latest`); araya rol değişikliği girdiyse de olmaz. O zaman "Sütunu kaldır" ya da "Geri getir" aynı işi görür, panel bunu söyler.
- **Dolmuş şey geri almayla yok olmaz.** Eklenen sütuna bir kez bile yazıldıysa (sonradan boşaltılsa da) geri alma onu kaldırmaz, **arşive** taşır; eklenen seçenek kullanıldıysa kapatılır; eklenen yer dolduysa geri alma reddedilir. Hiç yazılmamışsa iz bırakmadan kalkar. Kilit altında yeniden sorulur.
- Sınırlar: bir türde en çok 100 eklenmiş alan (arşivdekiler dahil), listede 200 seçenek, projede 24 saatte 50 tablo değişikliği (rol değişikliğinden ayrı sayılır), kişi başına saatte 60 istek, aynı anda üç. Her sürüm yaklaşık yarım megabayttır ve silinmez.

### 10. Veri tabanı işlevi

Sıradaki göç:

- `definition_patch.kind`: `install`, `roles`, `table`; eski satırlar biçimlerinden doldurulur. Rol, kurulum ve tablo işlevlerinin her biri yalnız **kendi** türünü uygular ve geri alır. `app_definition_activate` bu koşulla yeniden yazılır; bugün bir tablo yamasını rol geri alması diye kabul ederdi.
- `app_table_definition_lock` ve `app_definition_activate_table` (oturum özeti, proje, yama kimliği). Ortak koşullar 0014 §14'ün tablosundaki gibidir. İkinci savunma olarak iki sürümü karşılaştırır, biri tutmazsa `invalid_patch`:
  - `record_types`, `views`, `option_lists`, `imports` ve `roles` dışındaki her bölüm birebir aynıdır (kurallar, iş akışları, göstergeler, modüller, proje ayarları);
  - kayıt türünde `key`, `party_field`, `party_access`, `parent`, `measures` aynıdır;
  - iki sürümde de yaşayan alanda yalnız `label`, `slot_labels`, `max` değişmiştir;
  - iki sürümden yalnız birinde yaşayan alanlar çıkarılınca `roles` birebir aynıdır;
  - `fields` içinden kalkan alan ya `archived_fields` içindedir ya da hiçbir kayıtta değeri yoktur.
- Sahip olmayan ve rolleri yönetemeyen çağıranda dış rolün yeni alanı görmesi `forbidden`.

Yeni tablo yoktur. İşlevler `exposure.ts`, `lock-paths.ts`, `membership-inactive.test.ts` ve `project-deleted-paths.test.ts` listelerine girer.

### 11. O sırada tabloda çalışanlar

Etkinleştirme proje kilidini ister; yazan istekler ya önce biter ya sonra yeni tanımla başlar (karar 0018). Açık sekmeler sürümün değiştiğini sonraki cevaptaki damgadan anlar, tabloyu baştan okur.

| Kişi ne yapıyordu | Ne olur |
| --- | --- |
| Başka sütunda açık kutu ya da bekleyen yazma | Tablo yenilenir; yazılan kuyrukta durur ve kaydolur. Kutuda kalan metin sessizce kaybolmaz: kaydolur ya da "kaydedilmedi" listesine düşer |
| Kaldırılan sütunda açık kutu ya da bekleyen yazma | `unknown_field`: "Bu sütun artık yok ya da size açık değil." Metin listede kalır |
| Yeni satırda kaldırılan sütun dolu | O değer listeye çıkar, satır öteki değerleriyle yaşar; bir sütun yüzünden bütün satır düşmez |
| Ctrl+Z ile kaldırılan sütuna dönme | `field_gone` ile atlanır, söylenir |
| Açık geçmiş paneli, ekleme penceresi | Panel kapanır; pencere yazılanları korur, kalkan alan söylenir |

### 12. Öteki parçalara etkisi

- **Excel (İş 8, 8b):** yeni sütun içe aktarma eşlemesine kendiliğinden girmez; yükleme ekranı başlığı adla bulur. Başlık dosyaya her zaman metin olarak yazılır (`=` ile başlayan ad formül olmaz).
- **NDT kuralları:** eklenen alan ölçüt ya da hedef olmaz. Kural tablosuna sütun eklenirken etki "kuralın hesabına girmez" der. Çalışan doldurmanın alanı kaldırılamaz. Bekleyen "Uygula" onayı, `seen` tanım sürümünü taşıdığı için yeniden sorulur (karar 0030).
- **Varsayılan:** `settings.` ile başlayan varsayılan doğrulayıcıdan geçip türü yazılamaz yapıyordu; doğrulayıcı artık reddeder (iki dilde). Hazır pakette yoktur.
- **Yapay zekâ (Faz 3)** bu yolun niyetlerini üretir, sunucunun kurduğu yama aynı etkiyle gösterilir.

### 13. Güvenlik

- İstemciden yalnız niyet gelir; yol, kimlik, tanım parçası gelmez. Bilinmeyen anahtar 400.
- Yama kurulduktan sonra: doğrulayıcı; `accessDiff` (var olan alanda hiçbir rol yetki kazanmaz ve yitirmez); `compileRecords` ve `compileAccess` yeni sorun üretmez (yazılabilir tür yazılamaz olursa, `key_ambiguous` dahil, 422 ve nedeni). Hepsi kilitten önce.
- Rota `projectRoute` ile, `access: { kind: 'definition', level: 'edit' }`; kapı §1'in kapsam koşulunu da sorar. Yazılan adlar günlüğe girmez. Başka projenin tanımı değişmez: tanım projenindir.

### 14. Hız

- Etki ve kaydetme 1 saniyenin, düğme tepkisi 0,2 saniyenin altında (karar 0009), 100.000 kayıt ve 110 alanla.
- "Kaç kayıtta dolu" sayımı kilitten **önce** yapılır; kilit altında yalnız "var mı" sorulur. Yoksa sayım süresince şantiyede kimse yazamazdı.
- Kayıt satırına dokunulmaz: sütun eklemek 100.000 kayıtta da 10 kayıttaki kadar sürer.
- Yeni sürüm bir kez derlenir (yaklaşık 30 ile 100 ms). Her değişiklik açık bütün tabloları yeniden okutur; bu yüzden çok sütun tek kaydetmede eklenebilir.

## Ne ters gidebilir

| Tehlike | Koruma |
| --- | --- |
| Eski sütunun değeri yeni sütunda belirir | Kimliği sunucu üretir; dolmuş alan arşive gider (§4, §9) |
| Taşeron, ona gösterilmeyecek sütunu okur | Dış rolde başta gizli; geri getirmede sonradan açılan dış rol de görmez (§5, §7) |
| Tablo ekranı rol değiştirmenin arka kapısı olur | `accessDiff`, SQL karşılaştırması, `kind` (§10, §13) |
| Rol geri alması bir tablo değişikliğini geri alır | `kind` (§10) |
| Kaldırılan alan bir kuralı sessizce durdurur | Kullanan yer engeldir, yerler şemadan sayılır (§7) |
| Geri alma, doldurulmuş sütunun bilgisini yok eder | Arşive taşır; kilit altında sorar (§9) |
| Yazan kişinin metni kaybolur | §11; rastgele yazma testine "tanım değişti" adımı |
| Sayım şantiyeyi bekletir | Kilitten önce (§14) |
| Kaynakçı yanlış başlığa kayar | Yeni yer sona; dolu yer kaldırılamaz, ad değişikliği sayıyla söylenir (§8) |

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| `archived: true` işareti | Alan okuyan her yer işareti sormak zorunda kalır; unutulan yer sütunu gösterir |
| Dış rolü alanın kendisinde söylemek (`internal: true`) | "Roller" ekranının yanında ikinci bir yetki kaynağı olurdu |
| Yeni sütunu herkese açık başlatmak | Yanlışlık geri alınamaz: okunan bilgi okunmuştur |
| Ekleneni "taslak" tutup topluca yayımlamak | İkinci bir tanım sürümü ve birleştirme ister; tek kaydetmede çok niyet yeter |
| Adı başlığa çift basıp yerinde değiştirmek | Kişisel düzenle karışır; herkes için değiştiği anlaşılmaz |
| Eski sürüme dönerek geri getirmek | Araya giren öteki değişiklikler de geri giderdi |
| Dolu sütunu kaldırmayı yasaklamak | 55. karar kaldırıp arşivde tutmayı söylüyor |

## Kabul ölçütleri

- [ ] Eklenen sütun kod değişmeden tabloda, süzgeçte, yeni satırda ve telefonun yeni kayıt sayfasında görünür, doldurulur, geçmişe yazılır; her tür için.
- [ ] Onaysız istek hiçbir şey yazmaz; etki yukarıdaki satırları söyler; aynı `id` tekrarı ilk cevabı alır.
- [ ] Hazır on bir rolün yeni alanı görmesi ve yazması elle yazılmış tabloyla aynıdır; hiçbir rolün eski alandaki yetkisi değişmez.
- [ ] Dış roldeki kişinin cevabı, alanı hiç olmayan tanımınkiyle birebir aynıdır.
- [ ] Ad değişince hiçbir kayıt satırı, bağ ve sürüm numarası değişmez.
- [ ] Dolu sütun kaldırılır, araya rol ve sütun değişikliği girer, kayıtlar değiştirilir, sütun geri gelir: değerler, yer ve yetki yerindedir.
- [ ] Aynı adla açılan yeni sütun boştur; istekte kimlik 400 alır.
- [ ] Engelleyen her yer türü için bir ret testi; hazır weld log'un kaldırılabilir alanları elle yazılmış listeyle aynıdır.
- [ ] Yazılmış sütunun eklenmesi geri alınınca arşivdedir; yazılmamış sütun iz bırakmaz; kullanılmış seçenek kapanır.
- [ ] Kapalı seçenek eski kayıtta okunur, yeni kayıtta sunulmaz.
- [ ] Beşinci yer "Fill" eklenince eski dört yer yerindedir; dolu yer kaldırılamaz ve sayısı söylenir.
- [ ] Yetkisiz, dar kapsamlı, pasif, başka projeden kişi reddedilir; tablo yaması rol yolundan, rol yaması tablo yolundan geri alınamaz.
- [ ] İki kişi aynı anda düzenlerse ikincisi `definition_changed` alır ve yazdıkları formda durur.
- [ ] Rastgele yazma testi, araya giren "sütun eklendi" ve "sütun kaldırıldı" adımlarıyla hiçbir metni sessizce yitirmez.
- [ ] Kişisel düzen kimsenin sütununu değiştirmez; yeni sütun kişisel düzeni olanda da görünür.
- [ ] Doğrulayıcının kabul ettiği her varsayılanla kayıt açılabilir.
- [ ] Süreler §14'teki sınırların altındadır.

### Bozma testleri

Şunlardan her biri bir testi düşürmelidir: kimliği addan üretmek; dış rolü `hidden_fields` listesine eklememek; geri getirmede `roles` yerine "herkes görür" yazmak; `kind` koşulunu rol işlevinden, sonra tablo işlevinden çıkarmak; SQL'deki beş karşılaştırmanın her birini tek tek kaldırmak; "dolu mu" sorusunu yalnız kilitten önce sormak; çöpteki kayıtları saymamak; bir engel türünü temizlenen yere çevirmek; yeni yeri sona değil araya eklemek; sayımı kilit altına almak; kaldırılan sütunun metnini listeye düşürmemek.

## Parçalar

Satır sayıları testlerle birlikte tahmindir. Her parça ayrı denetlenir ve yayımlanır.

| Parça | İçinde | Satır | Denetim |
| --- | --- | --- | --- |
| **6b-1 Sütun ekle, doldur, geri al** | Metin, sayı, tarih, evet/hayır. Şema (`archived_fields`, `custom`), iki doğrulayıcı, niyetten yama, göç, iki rota, panel, form, etki, "Geri al". Dış roller görmez (etki söyler; "Roller" ekranından açılır) | 3.500 | Sıkı; önce saf hesap ve doğrulayıcı (1.400), sonra göç, rota ve ekran (2.100) ayrı okunur |
| **6b-2 Ad değiştir, kaldır, geri getir** | Yer listesi, engeller, arşiv, "Kaldırılmış sütunlar" | 2.200 | Sıkı |
| **6b-3 Kim görecek ve üç tür daha** | Özette dış rol seçimi; seçenek listesi (var olan listeden), kişi, firma; tek kaydetmede birkaç sütun | 1.600 | Sıkı (yetki) |
| **6b-4 Seçenek listeleri** | Yeni liste, madde ekleme, ad, kapatma, açma; kural uyarısı | 1.400 | Olağan |
| **6b-5 Kaynakçı yerleri ve alan grubu** | Yer adı, yeni yer; gruba alan | 1.500 | Sıkı (veri) |
| **6b-6 Ortak düzen** (4. cevap: yapılır) | Herkes için sıra ve tablodan çıkarma | 900 | Olağan |

### Deneme senaryosu (6b-1)

1. Weld log'da "Sütunlar", altta "Tabloyu düzenle", "Sütun ekle". Ad "PWHT date", tür Tarih, "Devam".
2. Özeti okuyun: kimler görecek, kimler görmeyecek. "Herkes için ekle".
3. İki satırda doldurun, sayfayı yenileyin: değerler durur.
4. "Tabloyu düzenle" içinde "Geri al": program iki kayıtta dolu olduğunu ve bilginin arşivde kalacağını söyler; onaylayınca sütun kalkar.

## Bu işte olmayanlar

Sütun türünü değiştirme, zorunluluk ve varsayılan; formül; yeni tablo ya da bölüm açma; formun bölümlerini düzenleme; iki dilde ayrı ad; NDT yöntemi ekleme ve kapatma; arşivden kalıcı silme. Hepsi istenirse `docs/bekleme-listesi.md` üzerinden gelir.

## Bilinen sınırlar

- Baştan açılan yeni rol, bütün kayıtları gören bir rolden (işveren) gizlenmiş alanı görmeden başlar (0014 §5, `startingHidden`); "Roller" ekranında kutusu boş görünür. Yalnız dar rollerden gizlenmiş alan ise yeni dış rolde açık başlar: rol açma özeti onu saymalıdır, 6b-3'te bakılır.
- Arşivlenmiş alana dokunmuş eski bir işlem geri alınırsa o alan atlanır; sütun sonra gelse de değeri geri alınmamış kalır. Atlandığı o anda söylenir.
- Sayım çöpteki kayıtları saymaz, "dolu mu" sorusu sayar; ikisi bu yüzden ayrı cümlelerdir.

## Proje sahibinin cevapları (26 Aralık 2026; açık kararlar 131 ile 135)

1. Dış firmalar yeni sütunu görmez, ekleyen açar. 2. Sütunu yalnız proje yöneticisi ve hesap sahibi ekler ve kaldırır. 3. Yedi tür yeter; hesaplanan sütun ile dosya ve fotoğraf sütunu ileride değerlendirilecek (`docs/bekleme-listesi.md`). 4. Ortak sıra ve tablodan çıkarma yapılır (6b-6). 5. Dolu kaynakçı yerinin adı, kaç kaynağı etkilediği söylenerek değişir.

## Onaylanınca güncellenecekler

`docs/05` (İş 6b: "role dokunan yama reddedilir" ölçütü §5'teki dar biçimiyle, kişisel düzen maddesi 6-2'ye taşındı), `docs/03` (`archived_fields`, `custom`, varsayılan), `docs/04` (`definition_patch.kind`), karar 0014 §12 ile §14 ve özeti, `docs/acik-kararlar.md`, `docs/sozluk.md`, `CLAUDE.md`.
