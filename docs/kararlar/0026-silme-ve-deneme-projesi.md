# 0026: Proje silme, deneme projesi ve firma hesabını kapatma

Durum: tasarımı denetlendi, bulgular işlendi (23 Aralık 2026). **S-1 kodlandı** (göç `0028_project_trash.sql`); öteki parçaların kodu yok.

## Bağlam

Bugün hiçbir proje ya da firma hesabı silinemiyor. Deneme için açılan proje sonsuza kadar kalıyor, 10 proje sınırından düşmüyor; yanlış hesap açan kişi yenisini açamıyor. Proje sahibinin kararları (23 Aralık 2026):

1. **Proje silme:** yalnız hesap sahibi, projenin adını yazarak. Proje listelerden ve sınırdan düşer, 30 gün içinde geri açılır, sonra kalıcı silinir.
2. **Deneme projesi:** tek düğmeyle uydurma weld log'la dolu proje. Sınıra sayılmaz, istendiği zaman silinir ya da baştan başlatılır.
3. **Firma hesabını kapatma:** projesi kalmayınca sahibi kapatır ve yeni hesap açabilir; 30 gün içinde geri dönebilir.

**Bugün olanlar:** proje sınırı durumu ne olursa olsun her satırı sayar, hesap sınırı da öyle (0010, 0025; kişiye özel sayılarla 0027). `account.status` içinde `closed` vardır ama hiçbir yol yazmaz. Uygulama rolünün hiçbir proje tablosunda silme yetkisi yoktur; `record_change` satırını tablo sahibi de silemez (`QK001`). `job` tablosu yalnız `docs/04`'te vardır, göçü yoktur. Projeyi görünür kılan soru iki yerdedir: `app_can_see_project` ve onun birleştirmeyle yazılmış eşi `app_my_projects`.

## Karar

### 1. Silmek iki ayrı iştir

| | Çöp kutusu | Kalıcı silme |
| --- | --- | --- |
| Ne yapar | Projeyi gizler; hiçbir satır silinmez | Projenin bütün satırlarını siler |
| Kim başlatır | Hesap sahibi | Kendiliğinden, süre dolunca |
| Geri dönüş | 30 gün | Yok |
| Ne zaman yazılır | Hemen (S-1) | Üretimdeki ilk silmeden sonra 30 gün içinde yetişir (S-5) |

### 2. Çöp kutusu

- `project` tablosuna `deleted_at` ve `deleted_by` eklenir; ikisi birlikte dolar, birlikte boşalır (`purge_started_at` S-5'te gelir). `status` kullanılmaz: arşivli proje geri açılınca yine arşivli olmalıdır ve web bilmediği durumu bütün liste için hata sayar. Uygulama rolü iki sütunu da güncelleyemez. `project.trash_days` kayıtların çöp kutusu içindir; bu iş onu okumaz. Ekranda da "çöp kutusu" denmez, "Silinen projeler" denir.
- **Süre** 720 saattir ve yalnız `app_project_restore_until` yardımcısında yazar: liste, geri açma, sınır ve ileride S-5 onu sorar. Ekran bu anı projenin saat diliminde gün **ve saat** olarak yazar; yalnız gün yazılsaydı sahip o gün akşam geri açamazdı.
- **Silme** `app_project_delete(oturum, firma hesabı, proje, yazılan ad)`: etkin firma hesabının sahibi; ad kilit altında karşılaştırılır, tutmazsa `name_mismatch`. İki taraf da önce NFC'ye çevrilir, her boşluk dizisi (bölünmez boşluk dahil) tek boşluğa iner, kenarlar kırpılır; harf büyüklüğü korunur. Yoksa Excel'den yapıştırılmış, çift boşluklu bir ad ekranda görüldüğü gibi yazılınca hiç tutmazdı. Ekran düğmeyi aynı kuralla açar. Aynı hesapta aynı adlı iki proje olabildiği için pencere kodu ve açılış gününü de gösterir. Tekrar gönderilen istek aynı cevabı alır.
- **Geri açma** `app_project_restore`: herhangi bir etkin sahip, süre dolmadan (dolmuşsa `expired`). Sınır doluysa `limit_reached`: "Önce başka bir projeyi silin." Kod bu arada başka projeye verildiyse proje **kodsuz** açılır ve ekran bunu söyler.
- **Aynı kod** silme anında serbest kalır: `project_account_code_key` dizini de `app_project_create` içindeki ön soru da yalnız silinmemiş satırlara bakar. Proje açma, silinmiş bir projenin kimliğiyle yinelenirse `conflict` alır.
- **İz.** Geri açma `deleted_at` ve `deleted_by` sütunlarını boşaltır; kimin silip kimin açtığını sunucu günlüğü söyler (`project deleted`, `project restored`; kişi, hesap ve proje kimliğiyle). Satır yalnız bir şey değiştiğinde yazılır: silinmiş projeyi yeniden silen ya da açık projeyi yeniden açan istek aynı cevabı alır, günlüğe düşmez (iki işlev `changed` döndürür).
- **Sınır:** `app_project_create` yalnız silinmemiş (S-4'ten sonra: ve deneme olmayan) projeleri sayar; sayı yine `app_project_cap`'ten gelir (0027). Aç-sil döngüsü çöp biriktirmesin diye bir firma hesabında **son 720 saatte silinmiş** proje sayısı `greatest(20, app_project_cap(hesap))` olunca yeni proje `trash_full` alır; deneme projesi bu sayıya girmez. Süresi geçmiş proje sayılmaz: S-5 gecikse de hesap kilitlenmez. Cevap, yolun ne kadar sonra açılacağını taşır; ekran onu ve öteki yolu söyler ("{n} gün sonra açabilir ya da silinen bir projeyi geri açabilirsiniz"). Silme hiçbir zaman bu yüzden reddedilmez.
- **Kilit** (karar 0011 §4, 0018): hesap satırı `for no key update` (geri açma saydığı için; ikisi aynı yolu kullanır), projenin sırası tekil, proje satırı `for no key update`. İki işlev `lock-paths.ts`'e girer. Rota `/api/accounts/:accountId/projects/:projectId/delete` ve `/restore` olur: silinmiş projenin kapsamı açılamaz. Yer anahtarı firma hesabıdır.

**Silinince kim ne yaşar**

| Kim, ne | Silinince | Geri açılınca |
| --- | --- | --- |
| Üyeler, roller, taraflar | Satırları değişmez; proje onlara kapanır | Olduğu gibi döner |
| Bekleyen davet | Bağlantı "şu anda kullanılamıyor" der (bugünkü `unavailable`); anahtar yanmaz, süresi işlemeyi sürdürür | Süresi dolmadıysa çalışır |
| O anda projede olan kişi | Bir sonraki isteği 404 alır; sayfa yerinde projenin kapandığını söyler (bugünkü davranış) | Yeniden girer |
| Süren yazma ya da kurulum | Silme onu bekler: önce yerini (karar 0018 §3), sonra veri tabanında sırasını, her birinde en çok 5 saniye, sonra 503. Arkadan gelen, kilitten sonra yeniden sorar ve 404 alır; hiçbir şey yazılmaz. Silme beklerken hesap satırını tuttuğu için hesabın öteki projelerinde davet, kurulum ve rol değişikliği de bekler | |
| Bu arada firma hesabından çıkarılan kişi | Çıkarma, silinmiş projelerdeki üyeliği de bitirir, davetini geri çeker ve işlem satırını yazar: silinmiş projeye satır giren tek yol budur | Geri gelmez |

**Tek yerde sorulur.** "Silinmemiş" koşulu şu işlevlere girer:

| İşlev | Silinmiş projede |
| --- | --- |
| `app_can_see_project`, `app_my_projects`, `app_my_accounts`, `app_people_level`, `app_definition_editor`, `app_project_install_owner` | Proje yokmuş gibi; projenin içindeki bütün yollar bunlardan geçer |
| `app_invitation_state` | `unavailable` (kullanılmış, geri çekilmiş ve süresi dolmuş davet kendi cevabını verir) |
| `app_invitation_accept` | Davetini daha önce kullanmış üye `replayed` ve proje kimliğini ancak proje görünüyorsa alır, yoksa `used` |
| `app_account_owner_add` | Sahip yapılacak kişi silinmemiş bir projede etkin üye olmalı |
| `app_project_create` | Sayım, kod sorusu ve yineleme (yukarıda) |

Şunlar bilerek sormaz: `app_account_people` silinmiş projeyi `deleted` diye işaretleyerek verir, `app_account_person_remove` ile yardımcısı `app_account_open_invitations` onu da kapsar (çıkarma orada da geçerli olmalı); kişi yalnız silinmiş projede üyeyse etkin sayılmaz. `app_project_person_names` ve `app_lock_records` oturum sormaz, projenin kapsamında çalışır; kapsam açılırken sorulmuştur.

Unutulan bir yol silinmiş projeyi açık bırakır. Bunu tek test arar (`db/tests/project-deleted-paths.test.ts`): uygulama rolünün çalıştırabildiği **bütün** `app_*` işlevlerini izin listesinden okur, tabloda satırı olmayan işlevde düşer ve her birini silinmiş projede, hiç var olmayan projede ve geri açılınca çağırır. "`public.project` okuyan işlevler" ölçütü yetmezdi: `app_account_owner_add` o tabloyu hiç okumaz.

### 3. Öteki firmalar silmeyi nasıl öğrenir

Projede taşeronlar da veri girmiştir. Üyeler 30 gün boyunca proje listesinin altında bir satır görür: projenin ve firma hesabının adı, "Hesap sahibi sildi" ve kalıcı silinme günü. Silme günlük bir işle yapılacağı için "o gün" değil "o günden sonra" denir. Proje açılmaz, silen kişinin adı yazmaz. Sahip aynı satırda ve firma hesabının sayfasında "Geri aç" düğmesini görür.

Tek projesi silinen taşeronun hesabı da projesi de kalmaz; karşılama ekranı ("Nasıl başlıyorsunuz?") ona **açılmaz**, not proje listesinde durur.

Veri, yeni ve dar bir okuma işlevinden gelir (`app_my_deleted_projects`): silinmiş projede etkin üye olanlar ve hesap sahipleri; hesap etkinken ve kapalıyken, askıdayken değil; süresi geçmiş proje çıkmaz. Hesabın adını kendisi taşır (`app_my_accounts` o hesabı artık vermez), geri açabilir mi (`can_restore`) söyler; silen kişiyi, kişi sayısını ve sınırı döndürmez. Ayrı uç nokta yoktur: `GET /api/projects` cevabına `deletedProjects` dizisi eklenir, eski sayfa onu atlar.

Silme penceresi sahibe önceden söyler: kaç kişi ve kaç firma var (proje sahibi ve ekip "taraf" değil "firma" der; müşteri hesabına yine "firma hesabı" denir). Kayıt sayısı kayıt yazıcısından (5-4a) sonra eklenir; bugün hep sıfır olurdu. Yedek paketi (İş 9) gelince pencereye "Önce yedeği indir" eklenir.

### 4. Kalıcı silme ve 4. kural

4. kural **tek kaydın geçmişini** korur: kimse bir satırı ya da izini aradan çıkaramaz. İstisna projenin bütünüdür; bir parçasını silen yol yoktur. İstisnayı veri tabanı kendisi tutar:

- **Erken silinemez.** `project` üzerinde bir `CHECK`: `purge_started_at` yalnız `deleted_at` doluyken ve ondan en az 720 saat sonra yazılabilir (deneme projesinde hemen). Tablo sahibi de atlayamaz.
- **Geçmiş yalnız bu durumda silinir.** `record_change` üzerindeki güncelleme yasağı aynen kalır. Silme yasağı, silinen satırların **hepsinin** projesinde `purge_started_at` dolu mu diye bakan bir deyim tetikleyicisine döner (`enable always`); değilse `QK001`. Koşul bir satırdır, oturum ayarı değildir: ayarı uygulama rolü de yazabilirdi.
- **Uygulama rolü yine silemez.** Hiçbir tabloda `DELETE` yetkisi almaz. Yalnız `app_project_purge_step()` işlevini çalıştırabilir. İşlev **parametre almaz**: süresi dolmuş projeyi kendisi bulur. Ele geçirilmiş bir sunucu bile onunla ancak zaten silinecek olanı siler.
- **Parça parça.** Her çağrı tek işlemdir ve en çok birkaç bin satır siler. Sıra: iş akışı satırları, işlemler ve değişiklikleri, bağlar, kayıtlar ve öteki alt satırları, sonra davetler, üyeler, taraflar, tanım sürümleri, en son proje satırı. İlk çağrı `purge_started_at`'i yazar ve geri açmayı kapatır (`app_project_restore` S-5'te onu da sorar). Temizliği başlamış projede firma hesabından çıkarma satır yazmaz ya da her tur baştaki tablolara yeniden bakar; yoksa araya giren işlem satırı son silmeyi düşürürdü. Yarıda kesilirse sonraki çağrı başlamış projeden sürer; iki sunucu aynı projeyi aynı anda silmez (sıra kilidi denemeyle, satır `skip locked`).
- **Kim çalıştırır.** `job` tablosunu beklemeye gerek yok: sunucu günde bir kez, parçalar arasında durarak çağırır, bir bağlantıdan fazlasını kullanmaz. Süresi 7 günden fazla geçmiş proje kaldıysa `error` günlüğü yazar. `job` gelince (İş 8) işlev aynı kalır.
- **Dosyalar.** Dosya deposu geldiğinde (parça 5-7) proje satırı silinmeden önce projenin dosyaları da silinir; bu ölçüt o parçaya yazılır.

**Süre (ölçüldü).** Geçici veri tabanında, `bench/access`'in uydurma projesiyle: 148.150 kayıt, 907.840 bağ, 1.019.800 değişiklik, 50.000 işlem. Bellekteki veri, tek bağlantı, makinede başka işler de çalışıyordu; yeni tetikleyici ölçüme girmedi.

| Durum | Sonuç |
| --- | --- |
| Bugünkü dizinlerle | 20 kayıt 8 ile 11 saniye; bütün proje **20 saate yakın** (hesap). Bir kayıt silinirken yabancı anahtarlar dizinsiz sütunlarda bütün tabloyu tarıyor |
| Eksik dizinlerle, önce işlemler ve değişiklikler | Değişikliklerin hepsi 9 saniye, tek parça en çok 0,07 saniye |
| Sonra kayıtlar ve bağları (500 kayıtlık parça) | 230 saniye; tek parça en çok **6,1 saniye**, çünkü bir kayda on binlerce bağ gelebiliyor |

Yani bütünü yaklaşık 4 dakika; 200.000 kayıtta 5 ile 6 dakika beklenir. Sonuçları: (1) S-5 göçü şu dizinleri ekler: `record_link (from_id)` ve `(to_id)`, `record (parent_id)`, `record_assignment`, `record_row`, `record_key_history` ve `state_history (record_id)`, `step_instance (operation_id)`; bugünkülerin çoğu yalnız silinmemiş satırları kapsar. Yazmayı ne kadar yavaşlattıkları S-5'te ölçülür. (2) Bağlar kayıtlardan önce, kendi sayılı parçalarıyla silinir; sunucunun 5 saniyelik deyim sınırına ancak böyle sığar.

**Geriye ne kalır.** `purged_project` tablosunda bir satır: projenin ve firma hesabının kimliği, açıldığı, silindiği ve temizlendiği gün, kayıt ve değişiklik sayısı. Proje adı, kod ve kişi yazmaz; uygulama rolü okuyamaz. Destek sorusuna ("projem nerede") bu kadarı yeter. Kişilerin kullanıcı hesapları silinmez.

**Yedekler.** Veri tabanı yedeğinin içinden tek proje silinemez: veri, yedeğin saklama süresi dolunca oradan da düşer (öneri: en çok 30 gün; süreyi yedek kurulumu belirler). Ekran ve sözleşme "kalıcı silinir, yedeklerden en geç 30 gün sonra düşer" der. Eski yedekten dönülürse, silinmiş işaretli projeyi günlük iş yeniden temizler; yedek, silme isteğinden eskiyse istek de kaybolmuştur ve elle yinelenir (geri dönüş kılavuzuna yazılır). Müşterinin indirdiği paket kendisinindir.

### 5. Deneme projesi

**Proje sahibinin 30 Aralık 2026 kararları (173-176); aşağıdaki metinle çelişirse bunlar geçerlidir:**

- Ekranın taslağı onaylandı: "Projelerim"de firma hesabının kartında "Deneme projesi aç", projenin içinde sarı şerit ve "Baştan başlat", listede "Örnek veri" etiketi.
- Yaklaşık **3.000 kaynak** (300 değil). "En çok 5 saniye" ölçütü bu sayı için ölçülmedi: S-3'te ölçülür, sınır ve beklerken ekranın ne söyleyeceği S-4'ün tasarımında yazılır.
- "Baştan başlat"a hesabın her sahibi basar.
- Silinen ya da baştan başlatılan deneme projesi **yaklaşık 10 dakika içinde kalıcı silinir**, geri açılmaz, "Silinen projeler"de görünmez. Bugün kalıcı silen kod yoktur: S-5'in yalnız deneme projesini silen kısmı S-4 ile birlikte yapılır, tasarımı S-5 gibi ayrıca ve sıkı denetlenir. Olağan projenin 30 günü ve S-5'i değişmez.

- **İşaret** `project.demo_sample` sütunudur: boşsa olağan proje, doluysa deneme projesi ve hangi örnek verinin hangi sürümüyle açıldığı (`weld_log.1`). Açılırken bir kez yazılır; olağan proje denemeye, deneme olağan projeye dönmez. Sınırdan düşmenin yolu bu yüzden açılmaz.
- **Kaç tane:** firma hesabı başına bir canlı deneme projesi. Kişi başına değil: projeyi zaten yalnız hesap sahibi açar. Hesabı olmayan kişi önce firma hesabı açar; hesap yanlışsa §6 ile kapatır.
- **Davet yok.** Baştan başlatınca başkasının yazdığı da silinirdi. Davet açma işlevi `demo_project` ile reddeder; ekran düğme yerine nedenini yazar. Örnek firmalar ve welder'lar uydurma satırlardır, gerçek kullanıcı değildir. Hesabın öteki sahipleri projeyi görür.
- **Silme ve "Baştan başlat"** ad istemez, bir onay sorar ("Yaptığınız değişiklikler silinir"), geri dönüşü yoktur. Baştan başlat = eskiyi sil, yenisini aç; adres değişir. Eski satırları kalıcı silme işi sıradaki turda temizler.
- **Örnek veri** `packages/samples/weld_log/1.json` dosyasıdır: paketler, taraflar, sonra kayıtlar (yaklaşık 12 isometric, 40 spool, 300 weld, 8 welder, 4 WPS). Kod dosyanın biçimini bilir, içindeki türleri bilmez (kural 1). Tamamı uydurmadır, gerçek weld log'dan türetilmez (kural 9). Paket sürümü artınca bir test dosyayı yeni sürümle kurup yazar. Yeni örnek sürümü var olan deneme projesini değiştirmez; "Baştan başlat" en yenisini getirir.
- **Doldurma** kayıt yazıcısının kendisiyle yapılır, doğrudan SQL ile değil. Sunucu tek istekte sırayla projeyi açar, paketleri kurar, tarafları ve kayıtları yazar. Kimlikler proje kimliğinden türetilir; yarıda kalan istek yinelenince kaldığı yerden sürer.
- **Baştan bilinen eksik:** NDT sonuç sütunları Faz 2'ye kadar boştur; ekran bunu söyler.
- İleride firmalar arası welder performansı hesaplanırsa (karar 0025) deneme projeleri sayılmaz.

**Yazıcı (5-4a) bitmeden** yapılabilenler: çöp kutusu, hesap kapatma ve örnek dosyanın kendisi (değerleri `checkWrite` ile bugün denetlenebilir). Boş deneme projesi açan bir düğme yapılmaz; kişiye bir şey göstermez. 5-4a'nın `scripts/demo-records.ts` betiği aynı dosyayı okur, böylece proje sahibinin kendi deneme projesi düğmeden önce dolar.

### 6. Firma hesabını kapatma

- `app_account_close`: herhangi bir etkin sahip, hesabın adını yazarak; hesap `active` olmalı (askıdaki hesabı sahibi kapatamaz). Canlı proje varsa, deneme projesi dahil, `projects_left`. Çöpteki proje engel değildir; kendi 30 günü sürer.
- `status = 'closed'`, `closed_at`, `closed_by` yazılır. Üyelik satırlarına dokunulmaz; bu yüzden son sahip kuralı (`QK014`) hiç devreye girmez ve geri dönecek kişi bellidir. Kapalı hesapta sahip eklenip çıkarılamaz.
- **Sınır:** `app_account_create` ve `app_account_can_create` kapalı hesabı saymaz. Kişi başına kapalı ama 30 günü dolmamış en çok 5 hesap olabilir; aşan yeni hesap açamaz.
- **Geri dönme** `app_account_reopen`: 30 gün içinde, herhangi bir sahip. Hesabı **açan kişinin** sınırı doluysa (yeni hesap açmışsa) `limit_reached`: "Önce yeni hesabınızı kapatın." İki hesabı birden istiyorsa hakkını 0027 ile biz artırırız. Kilit: önce açan kişinin satırı, sonra hesap; hesap açmanın sırasıyla aynıdır.
- Hesap geri açılınca çöpteki projeler kendiliğinden dönmez; süresi kalan ayrıca geri açılır.
- **30 gün dolunca** geri dönülemez ve hesap listeden kalkar. Günlük iş hesabın adını ve fatura e-postasını nötr bir değerle değiştirir. Satır, üyelikler ve üyelik geçmişi (`account_member_event`, yalnız ekleme alır) kalır.

## Gerekçe

- Çöp kutusu ile kalıcı silmenin ayrılması ilk faydayı haftalar önce verir ve en tehlikeli kodu en çok denetlenecek ayrı bir parçaya toplar.
- Sürenin ve istisnanın `CHECK` ile tetikleyicide durması, işlevdeki bir hatanın canlı bir projeyi silmesini önler.
- Parametresiz işlev, tabloların sahibi olan hesabın parolasını sürekli çalışan bir işe vermeden zamanlamayı sunucuya bırakır.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Uygulama rolüne `DELETE` yetkisi | Bir işleyici hatası geçmişi silebilirdi; 4. kuralın bütün anlamı gider |
| Silmeyi oturum ayarıyla açmak (`set_config`) | Ayarı uygulama rolü de yazabilir |
| `on delete cascade` ile tek deyimde silme | Dakikalarca süren tek işlem; yanlış bir `delete` bütün projeyi götürür |
| `status = 'deleted'` | Önceki durumu unutur; eski web sayfası listeyi okuyamaz |
| Projeyi hemen kalıcı silmek | Yanlış silmenin dönüşü olmaz |
| Kalıcı silme yerine adları gizlemek | "Kalıcı silinir" sözü tutulmaz, yer de boşalmaz |
| Yazıcıdan önce örnek veriyi SQL ile eklemek | İkinci bir yazma yolu; geçmişi ve anahtarı eksik kayıt |
| Deneme projesine 30 günlük çöp kutusu | Uydurma veri için gereksiz; baştan başlatmayı ağırlaştırır |

## Parçalar

| Parça | İçerik | Neyi bekler | Denetim |
| --- | --- | --- | --- |
| **S-1 Çöp kutusu** (kodlandı) | Göç (§2), işlevler, rotalar, silme penceresi, "Silinen projeler", üyelerin notu | 0027'nin birleşmesi (aynı işlevleri yeniden yazar) | **Sıkı** |
| **S-2 Hesap kapatma** | Göç (§6), firma hesabı sayfası | S-1 | **Sıkı** |
| **S-3 Örnek veri** | `packages/samples/`, biçimi, testi; `demo-records` onu okur | 5-4a (yazılması bekleyebilir, sınanması bekler) | Olağan |
| **S-4 Deneme projesi** | `demo_sample`, açma ve baştan başlatma, davet reddi, düğme | S-1, S-3, 5-4a; tablo ekranı (6-1c) olmadan veri görünmez | Göçü ve sınırı **sıkı**, ekranı olağan |
| **S-5 Kalıcı silme** | §4, dizinler, `purged_project`, günlük iş, kapalı hesabın adı | S-1 | **En sıkı:** tasarımı ayrıca denetlenir |

**En erken ekranda:** S-1; İş 5'i beklemez, sıradaki göç olarak başlayabilir. Deneme projesi tablo ekranıyla (6-1c) aynı günlerde gelir. S-5'in son günü üretimdeki ilk silmeden 30 gün sonrasıdır; o güne kadar yazılmazsa veri durur, kaybolmaz, ama verilen söz tutulmamış olur.

S-1 ve S-5 ile güncellenecek dokümanlar: `docs/04` (`project` sütunları, silme satırı, `purged_project`), `docs/01` ("hiçbir şey gerçekten kaybolmaz" cümlesi), karar 0011 §1 ve §4, 0017 §8.

**`CLAUDE.md` 4. kuralının sonuna önerilen ek** (S-5 ile yazılır):

> Tek istisna projenin bütünüdür: silinmesinin üstünden 30 gün geçmiş proje (deneme projesi hemen) bütün satırlarıyla, yalnız `app_project_purge_step` işleviyle kalıcı silinir. Uygulama rolünün hiçbir proje tablosunda silme yetkisi yoktur (karar 0026).

## Kabul ölçütleri

**S-1**
- [x] Sahip olmayan ve adı yanlış yazan silemez; ekranda göründüğü gibi yazılan ad (çift boşluk, bölünmez boşluk, ayrık harf) tutar. Silinen proje kimsenin listesinde yoktur ve sınırdan düşer; 10 projesi olan sahip birini silip yenisini açar.
- [x] Silinmiş projede her rota ve her `app_*` işlevi, olmayan projedekiyle aynı cevabı verir. Ayrık olanlar tabloda adıyla ve nedeniyle yazılıdır: davet önizleme ve kabul (`unavailable`), silme, geri açma, silinenler listesi, firma hesabının kişileri ve kişiyi çıkarma. İzin listesindeki işlev tabloda yoksa test düşer.
- [x] Geri açılınca üyeler, roller, taraflar, kayıtlar, geçmiş, arşiv durumu ve süresi dolmamış davet öncekiyle aynıdır. Sınır doluyken reddedilir; kodu alınmışsa kodsuz açılır ve bu söylenir. 720 saat dolunca reddedilir.
- [x] Son 720 saatte 20 proje silinmişse yenisi `trash_full` ve gününü alır; süresi geçen sayılmaz.
- [x] Silme ile yazma, kurulum, davet kabulü, üye çıkarma, geri açma ve proje açma iki bağlantıda, iki sırayla yarıştırılır: kilitlenme yoktur, sınır aşılmaz, silinmiş projeye satır girmez. Tek istisna firma hesabından çıkarmanın üyelik, davet ve işlem satırlarıdır.
- [x] Taşeron notu görür, projeyi açamaz; tek projesi silinen taşeron da karşılama ekranı yerine notu görür. Projeden daha önce çıkarılmış kişi notu görmez.

**S-2**
- [ ] Projesi kalan hesap kapanmaz. Kapatan kişi yeni hesap açar. 30 gün içinde geri döner; açanın sınırı doluysa reddedilir. İki isteğin yarışı sınırı aşmaz. Son sahip satırı değişmez.

**S-4**
- [ ] Tek düğmeyle dolu proje en çok 5 saniyede açılır; yarıda kesilen istek yinelenince eksik ya da çift kayıt kalmaz.
- [ ] Sınıra sayılmaz; ikincisi açılmaz; gerçek kişi davet edilemez; yaratıldıktan sonra işareti hiçbir yol değiştirmez.

**S-5**
- [ ] Tablo sahibi bile 720 saatten önce `purge_started_at` yazamaz ve başka projenin tek bir `record_change` satırını silemez; güncelleme her zaman reddedilir.
- [ ] Her proje tablosuna satır konmuş iki projeden (`seed.ts`) biri silinir: katalogdaki her proje tablosunda onun sıfır satırı kalır, ötekinin hiçbir satırı değişmez. Sonradan eklenen tablo silme sırasına yazılmazsa bu test düşer.
- [ ] Her parçadan sonra kesilip sürdürülür; iki sunucu birlikte çalışır; başlamış silmede geri açma reddedilir.
- [ ] 200.000 kayıtlı projede tek parça 1 saniyeyi geçmez, bütünü 15 dakikada biter ve başka firmanın okuması düşmez.

## Bilinen sınırlar

- Kodsuz açılan projeye kod geri verilemez: projenin adını, kodunu ya da arşiv durumunu değiştiren rota bugün yoktur. Ekran "sonra ekleyin" demez.
- Cevabı kaybolup geç yinelenen silme isteği, bu arada başka bir sahibin geri açtığı projeyi yeniden siler (ad tutar); 30 gün dönüş olduğu için kabul edildi. Yinelenen geri açma "kodsuz açıldı" bilgisini veremez.
- Silinen projenin sahibi dışındaki firmalar kendi girdikleri veriyi kurtaramaz; bugün dışa aktarma yoktur. Verinin kimin olduğu sözleşme sorusudur ve avukata sorulacaklara eklenmelidir.
- E-posta gönderilmediği için silme yalnız ekranda duyurulur; 30 gün girmeyen kişi görmez.
- Kişinin kendi kullanıcı hesabını silmesi bu kararda yoktur; bekleme listesine yazılmalıdır.

## Denetimden sonraki parçalara kalanlar

- **S-2:** geri dönmeyi isteyen sahip hesabı açan kişi değilse "önce yeni hesabınızı kapatın" ona yazılmaz; ayrı bir sonuç gerekir. `app_account_close` da hesap satırını `for no key update` kilitler, sahipliği ve "canlı proje yok" sorusunu kilitten sonra yineler. Kapalı hesapta sahip çıkarmaya dokunmamak yeter; son sahip tetikleyicisi geri dönecek birini zaten korur.
- **S-5:** `CHECK` iki sütunu birbiriyle karşılaştırır, saatle değil; geri tarihli bir `deleted_at` onu geçer. Satır tetikleyicisi gerekir: `purge_started_at` yalnız `now()` olarak ve bir kez yazılır, `deleted_at` yalnız boştan `now()`'a ve geri boşa gider, temizlik başlayınca ikisi de donar.

## Proje sahibinin cevapları (23 Aralık 2026)

1. Silinen projedeki taşeronlar 30 gün boyunca listelerinde "hesap sahibi sildi" notunu ve kalıcı silinme gününü görür; proje açılmaz (§3).
2. Deneme projesine başka kişi davet edilemez.
