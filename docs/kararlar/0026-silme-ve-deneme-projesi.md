# 0026: Proje silme, deneme projesi ve firma hesabını kapatma

Durum: tasarımı denetlendi, bulgular işlendi (23 Aralık 2026). **S-1 kodlandı** (göç `0028_project_trash.sql`), **S-4a kodlandı** (30 Aralık 2026, göç `0037_demo_project.sql`; sıkı denetimi bekliyor), **S-2a kodlandı** (30 Aralık 2026, göç `0039_account_close.sql`: veri tabanı ve sunucu), **S-2b kodlandı** (30 Aralık 2026, ekran); ikisinin denetiminde ciddi bulgu yok. Deneme projesi (§5) ve onun kalıcı silinmesi (§4.1) 30 Aralık 2026'da ölçülüp yeniden tasarlandı; bu tasarım aynı gün denetlendi, bulguları işlendi.

## Bağlam

Bugün hiçbir proje ya da firma hesabı silinemiyor. Deneme için açılan proje sonsuza kadar kalıyor, 10 proje sınırından düşmüyor; yanlış hesap açan kişi yenisini açamıyor. Proje sahibinin kararları (23 Aralık 2026):

1. **Proje silme:** yalnız hesap sahibi, projenin adını yazarak. Proje listelerden ve sınırdan düşer, 30 gün içinde geri açılır, sonra kalıcı silinir.
2. **Deneme projesi:** tek düğmeyle uydurma weld log'la dolu proje. Sınıra sayılmaz, istendiği zaman silinir ya da baştan başlatılır; silinen yaklaşık 10 dakikada kalıcı gider (karar 176).
3. **Firma hesabını kapatma:** projesi kalmayınca sahibi kapatır ve yeni hesap açabilir; 30 gün içinde geri dönebilir.

**Bugün olanlar:** proje sınırı durumu ne olursa olsun her satırı sayar, hesap sınırı da öyle (0010, 0025; kişiye özel sayılarla 0027). `account.status` içinde `closed` vardır ama hiçbir yol yazmaz. Uygulama rolünün hiçbir proje tablosunda silme yetkisi yoktur; `record_change` satırını tablo sahibi de silemez (`QK001`). `job` tablosu yalnız `docs/04`'te vardır, göçü yoktur. Projeyi görünür kılan soru iki yerdedir: `app_can_see_project` ve onun birleştirmeyle yazılmış eşi `app_my_projects`.

## Karar

### 1. Silmek iki ayrı iştir

Tablo olağan projeyi anlatır. Deneme projesinin çöp kutusu yoktur: silinince gizlenir ve hemen kalıcı silinmeye başlar (§4.1).

| | Çöp kutusu | Kalıcı silme |
| --- | --- | --- |
| Ne yapar | Projeyi gizler; hiçbir satır silinmez | Projenin bütün satırlarını siler |
| Kim başlatır | Hesap sahibi | Kendiliğinden, süre dolunca |
| Geri dönüş | 30 gün | Yok |
| Ne zaman yazılır | Hemen (S-1) | Üretimdeki ilk silmeden sonra 30 gün içinde yetişir (S-5); deneme projesi için S-4 ile birlikte |

### 2. Çöp kutusu

- `project` tablosuna `deleted_at` ve `deleted_by` eklenir; ikisi birlikte dolar, birlikte boşalır (`purge_started_at` S-4c'de gelir). `status` kullanılmaz: arşivli proje geri açılınca yine arşivli olmalıdır ve web bilmediği durumu bütün liste için hata sayar. Uygulama rolü iki sütunu da güncelleyemez. `project.trash_days` kayıtların çöp kutusu içindir; bu iş onu okumaz. Ekranda da "çöp kutusu" denmez, "Silinen projeler" denir.
- **Süre** 720 saattir ve yalnız `app_project_restore_until` yardımcısında yazar: liste, geri açma, sınır ve ileride S-5 onu sorar. Ekran bu anı projenin saat diliminde gün **ve saat** olarak yazar; yalnız gün yazılsaydı sahip o gün akşam geri açamazdı.
- **Silme** `app_project_delete(oturum, firma hesabı, proje, yazılan ad)`: etkin firma hesabının sahibi; ad kilit altında karşılaştırılır, tutmazsa `name_mismatch`. İki taraf da önce NFC'ye çevrilir, her boşluk dizisi (bölünmez boşluk dahil) tek boşluğa iner, kenarlar kırpılır; harf büyüklüğü korunur. Yoksa Excel'den yapıştırılmış, çift boşluklu bir ad ekranda görüldüğü gibi yazılınca hiç tutmazdı. Ekran düğmeyi aynı kuralla açar. Aynı hesapta aynı adlı iki proje olabildiği için pencere kodu ve açılış gününü de gösterir. Tekrar gönderilen istek aynı cevabı alır.
- **Geri açma** `app_project_restore`: herhangi bir etkin sahip, süre dolmadan (dolmuşsa `expired`). Sınır doluysa `limit_reached`: "Önce başka bir projeyi silin." Kod bu arada başka projeye verildiyse proje **kodsuz** açılır ve ekran bunu söyler.
- **Aynı kod** silme anında serbest kalır: `project_account_code_key` dizini de `app_project_create` içindeki ön soru da yalnız silinmemiş satırlara bakar. Proje açma, silinmiş bir projenin kimliğiyle yinelenirse `conflict` alır.
- **İz.** Geri açma `deleted_at` ve `deleted_by` sütunlarını boşaltır; kimin silip kimin açtığını sunucu günlüğü söyler (`project deleted`, `project restored`; kişi, hesap ve proje kimliğiyle). Satır yalnız bir şey değiştiğinde yazılır: silinmiş projeyi yeniden silen ya da açık projeyi yeniden açan istek aynı cevabı alır, günlüğe düşmez (iki işlev `changed` döndürür).
- **Sınır:** `app_project_create` yalnız silinmemiş (S-4a'dan sonra: ve deneme olmayan) projeleri sayar; sayı yine `app_project_cap`'ten gelir (0027). Aç-sil döngüsü çöp biriktirmesin diye bir firma hesabında **son 720 saatte silinmiş** proje sayısı `greatest(20, app_project_cap(hesap))` olunca yeni proje `trash_full` alır; deneme projesi bu sayıya girmez. Süresi geçmiş proje sayılmaz: S-5 gecikse de hesap kilitlenmez. Cevap, yolun ne kadar sonra açılacağını taşır; ekran onu ve öteki yolu söyler ("{n} gün sonra açabilir ya da silinen bir projeyi geri açabilirsiniz"). Silme hiçbir zaman bu yüzden reddedilmez.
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

Projede taşeronlar da veri girmiştir. Üyeler 30 gün boyunca proje listesinin altında bir satır görür: projenin ve firma hesabının adı, "Hesap sahibi sildi" ve kalıcı silinme günü. Silme zamanlanmış bir işle yapılacağı için "o gün" değil "o günden sonra" denir. Proje açılmaz, silen kişinin adı yazmaz. Sahip aynı satırda ve firma hesabının sayfasında "Geri aç" düğmesini görür.

Tek projesi silinen taşeronun hesabı da projesi de kalmaz; karşılama ekranı ("Nasıl başlıyorsunuz?") ona **açılmaz**, not proje listesinde durur.

Veri, yeni ve dar bir okuma işlevinden gelir (`app_my_deleted_projects`): silinmiş projede etkin üye olanlar ve hesap sahipleri; hesap etkinken ve kapalıyken, askıdayken değil; süresi geçmiş proje çıkmaz. Hesabın adını kendisi taşır (`app_my_accounts` o hesabı artık vermez), geri açabilir mi (`can_restore`) söyler; silen kişiyi, kişi sayısını ve sınırı döndürmez. Ayrı uç nokta yoktur: `GET /api/projects` cevabına `deletedProjects` dizisi eklenir, eski sayfa onu atlar.

Silme penceresi sahibe önceden söyler: kaç kişi ve kaç firma var (proje sahibi ve ekip "taraf" değil "firma" der; müşteri hesabına yine "firma hesabı" denir). Kayıt sayısı kayıt yazıcısından (5-4a) sonra eklenir; bugün hep sıfır olurdu. Yedek paketi (İş 9) gelince pencereye "Önce yedeği indir" eklenir.

### 4. Kalıcı silme ve 4. kural

Bu bölüm olağan projenin silinmesidir (S-5). Deneme projesi için gereken en küçük kısmı önce yazılır (§4.1); orada kurulan korumaları S-5 yeniden yazmaz, yalnız genişletir.

4. kural **tek kaydın geçmişini** korur: kimse bir satırı ya da izini aradan çıkaramaz. İstisna projenin bütünüdür; bir parçasını silen yol yoktur. İstisnayı veri tabanı kendisi tutar:

- **Erken silinemez.** `project` üzerinde bir `CHECK`: `purge_started_at` yalnız `deleted_at` doluyken ve ondan en az 720 saat sonra yazılabilir (deneme projesinde hemen; S-4c yalnız bu ikinci yarıyı yazar). Tablo sahibi de atlayamaz.
- **Geçmiş yalnız bu durumda silinir.** `record_change` üzerindeki güncelleme yasağı aynen kalır. Silme yasağı, silinen satırların **hepsinin** projesinde `purge_started_at` dolu mu diye bakan bir deyim tetikleyicisine döner (`enable always`); değilse `QK001`. Bu tetikleyici S-4c ile bütün proje tablolarına gelir (§4.1). Koşul bir satırdır, oturum ayarı değildir: ayarı uygulama rolü de yazabilirdi.
- **Uygulama rolü yine silemez.** Hiçbir tabloda `DELETE` yetkisi almaz. Yalnız `app_project_purge_step()` işlevini çalıştırabilir. İşlev **parametre almaz**: süresi dolmuş projeyi kendisi bulur. Ele geçirilmiş bir sunucu bile onunla ancak zaten silinecek olanı siler.
- **Parça parça.** Her çağrı tek işlemdir ve en çok birkaç bin satır siler. Sıra §4.1'dedir: değişiklikler, bağlar ve öteki alt satırlar, kayıtlar, işlemler, sonra kişiler, taraflar ve tanım sürümleri, en son proje satırı. İlk çağrı `purge_started_at`'i yazar ve geri açmayı kapatır (`app_project_restore` S-5'te onu da sorar). Her çağrı baştaki tablolara yeniden bakar; yoksa firma hesabından çıkarmanın araya giren işlem satırı son silmeyi düşürürdü. Yarıda kesilirse sonraki çağrı başlamış projeden sürer; iki sunucu aynı projeyi aynı anda silmez (sıra kilidi denemeyle, satır `skip locked`).
- **Kim çalıştırır.** `job` tablosunu beklemeye gerek yok: sunucu dakikada bir (§4.1), parçalar arasında durarak çağırır, bir bağlantıdan fazlasını kullanmaz. Süresi 7 günden fazla geçmiş proje kaldıysa `error` günlüğü yazar. `job` gelince (İş 8) işlev aynı kalır.
- **Dosyalar.** Dosya deposu geldiğinde (parça 5-7) proje satırı silinmeden önce projenin dosyaları da silinir; bu ölçüt o parçaya yazılır.

**Süre (ölçüldü).** Geçici veri tabanında, `bench/access`'in uydurma projesiyle: 148.150 kayıt, 907.840 bağ, 1.019.800 değişiklik, 50.000 işlem. Bellekteki veri, tek bağlantı, makinede başka işler de çalışıyordu; yeni tetikleyici ölçüme girmedi.

| Durum | Sonuç |
| --- | --- |
| Bugünkü dizinlerle | 20 kayıt 8 ile 11 saniye; bütün proje **20 saate yakın** (hesap). Bir kayıt silinirken yabancı anahtarlar dizinsiz sütunlarda bütün tabloyu tarıyor |
| Eksik dizinlerle, önce işlemler ve değişiklikler | Değişikliklerin hepsi 9 saniye, tek parça en çok 0,07 saniye |
| Sonra kayıtlar ve bağları (500 kayıtlık parça) | 230 saniye; tek parça en çok **6,1 saniye**, çünkü bir kayda on binlerce bağ gelebiliyor |

Yani bütünü yaklaşık 4 dakika; 200.000 kayıtta 5 ile 6 dakika beklenir. Sonuçları: (1) Eksik dizinler gerekir; bugünkülerin çoğu yalnız silinmemiş satırları kapsar. Listesi §4.1'dedir ve S-4c göçüyle gelir. Yazmayı ne kadar yavaşlattıkları orada ölçülür. (2) Bağlar kayıtlardan önce, kendi sayılı parçalarıyla silinir; sunucunun 5 saniyelik deyim sınırına ancak böyle sığar.

**Geriye ne kalır.** `purged_project` tablosunda bir satır: projenin ve firma hesabının kimliği, açıldığı, silindiği ve temizlendiği gün, kayıt ve değişiklik sayısı. Proje adı, kod ve kişi yazmaz; uygulama rolü okuyamaz. Destek sorusuna ("projem nerede") bu kadarı yeter. Kişilerin kullanıcı hesapları silinmez.

**Yedekler.** Veri tabanı yedeğinin içinden tek proje silinemez: veri, yedeğin saklama süresi dolunca oradan da düşer (öneri: en çok 30 gün; süreyi yedek kurulumu belirler). Ekran ve sözleşme "kalıcı silinir, yedeklerden en geç 30 gün sonra düşer" der. Eski yedekten dönülürse, silinmiş işaretli projeyi günlük iş yeniden temizler; yedek, silme isteğinden eskiyse istek de kaybolmuştur ve elle yinelenir (geri dönüş kılavuzuna yazılır). Müşterinin indirdiği paket kendisinindir.

### 4.1. En küçük parça: deneme projesinin kalıcı silinmesi (S-4c)

**Olağan projenin tek satırı silinemez; bunu silen işlev değil, veri tabanı sağlar.** Beş engel üst üste durur ve hepsi tablo sahibine de uygulanır (`enable always`). Söz `delete` ve `truncate` içindir; tablo sahibi (yalnız göçlerin kullandığı hesap) bir satırı başka yoldan yine bozabilir, uygulama rolü hiçbirini yapamaz:

1. **İşaret değişmez.** `project.demo_sample` yalnız satır açılırken yazılır. Satır tetikleyicisi sonradan her değişikliği reddeder: olağan proje denemeye dönmez.
2. **Temizlik yalnız denemede başlar.** `CHECK`: `purge_started_at` doluysa `deleted_at` ve `demo_sample` da doludur. Aynı satır tetikleyicisi `purge_started_at`'i satır açılırken kabul etmez; sonra yalnız `now()` olarak ve bir kez yazdırır. Silinmiş deneme projesinin `deleted_at` ve `deleted_by` sütunları da donar.
3. **Her tabloda silme bekçisi.** Proje verisi taşıyan **her** tabloda, `delete`ten sonra ve deyim başına çalışan tek bir ortak tetikleyici vardır: silinen satırlardan birinin projesinde `purge_started_at` boşsa ya da proje satırı bulunamıyorsa bütün deyim reddedilir. `project` tablosunda aynı soruyu satırın kendisi için soran bir tetikleyici durur. Yani işlevde `where` koşulu unutulsa bile silme geri alınır. Aynı tablolarda `truncate` her zaman yasaktır.
4. **Geçmiş.** `record_change` üzerindeki güncelleme ve `truncate` yasağı olduğu gibi kalır; yalnız silme yasağı ortak bekçiye geçer, hata kodu yine `QK001` olur. `ledger_entry` bugün yoktur: geldiğinde aynı bekçiyi alır.
5. **Uygulama rolü silemez.** Hiçbir tabloda `DELETE` yetkisi almaz; yalnız **parametresiz** `app_project_purge_step()` işlevini çalıştırır. İşlev projeyi kendisi seçer: `demo_sample` ve `deleted_at` dolu olan. Hangi projenin silineceği dışarıdan söylenemez.

**Bir adım ne yapar.** Her çağrı tek işlemdir:

- Uygun bir proje seçer. Projenin sırasını beklemeden dener, satırını `for update skip locked` ile alır; alamazsa ötekine geçer. İki sunucu böylece aynı projede çalışmaz. Seçim rastgeledir: hep hata veren bir proje ötekilerin önünü kapatmaz.
- Bağlantının sakladığı sorgu planlarını atar ve işlemin sonuna kadar süren iki ayar yazar ("Planlar" aşağıda).
- İlk çağrıda `purge_started_at`'i yazar.
- Listenin **ilk dolu** tablosundan en çok 2.500 satır siler ve döner. Liste: `record_change`, `step_point`, `state_history`, `step_instance`, `record_assignment`, `record_row`, `record_key_history`, `record_link`, `record`, `operation`, `sequence_counter`, `view_preference`, `invitation`, `project_member`, `party`, sonra geçerli tanım boşaltılıp `definition_patch`, `definition_version`, en son `project`. Kendi tablosuna bağlı satırlarda (`operation`, `record`, `step_instance`, `definition_patch`, `definition_version`) önce bağlanan, sonra bağlanılan silinir.
- `more`, `purged` ya da `idle` döndürür; yanında işlediği projenin kimliğini ve silineli 30 dakika geçmiş proje sayısını verir (uygulama rolü bu projeleri kendisi göremez, günlük bunlarla yazılır). Kaldığı yeri ayrıca yazmaz: her çağrı listeye baştan bakar. Kesilen iş bu yüzden kaldığı yerden sürer; araya giren firma hesabından çıkarma satırı da sonraki çağrıda silinir.

**Zamanlama.** Her sunucu dakikada bir `idle` cevabını alana kadar çağırır, çağrılar arasında kısa süre durur ve tek bağlantı kullanır. Bekleme süresi konmaz: temizlik silmeden en geç bir dakika sonra başlar, saniyeler içinde biter; 10 dakika üst sınırdır. Sunucu kapalıysa açılınca sürer. Silineli 30 dakika geçmiş proje kaldıysa `error` günlüğü yazılır. Hata veren adım geri alınır ve günlüğe düşer; döngü aynı dakikada sürer, dakikada en çok 10 hatadan sonra bir sonraki dakikayı bekler. Hatalı bir proje böylece ötekileri durdurmaz, yalnız geciktirir: hesapla bir hatalı proje yanındakini yaklaşık 5, üç hatalı proje yaklaşık 15 dakika. Geride yalnız hatalı proje kalmışsa "gecikti" satırı yazılamaz (sayıyı başarılı adım verir); o zaman uyarı dakikada bir yazılan `gave up` satırıdır. `job` tablosu gerekmez.

**Sonradan eklenen tablo unutulmaz.** (1) `qualitek_project_isolation` bekçiyi de kurar; bekçisi olmayan proje tablosunu katalog testi bulur. (2) Her proje tablosuna satır konmuş proje (`seed.ts`) silinir ve katalogdaki her proje tablosunda sıfır satır aranır; listeye yazılmayan tablo testi düşürür. (3) Test atlansa bile kalan satırın yabancı anahtarı proje satırının silinmesini engeller: iş hata verir, veri sessizce kaybolmaz.

**Dizinler.** Her dizin bir yabancı anahtarın sorusunu **bütünüyle** karşılar. Sorunun yalnız bir sütununu karşılayan dizin, istatistiği olmayan tabloda PostgreSQL'e doğru dizin kadar iyi görünür; o zaman silinen her satır için projenin bütün satırları okunur. On bir dizin, silinmiş satırlar dahil:

- `(project_id, <bağ sütunu>)`: `record_link` (`from_id` ve `to_id`), `record_row` ve `state_history` (`record_id`), `record_key_history` ve `step_instance` (`record_id` ve `operation_id`), `step_point` (`step_instance_id`), `record` (`parent_id`, yalnız dolu olanlar). Projenin satırlarını da bunlar bulur.
- `record_assignment (record_id)`. Atamalar kayıtları üzerinden bulunur. Okuma sorguları kendi dizinlerinde (`record_assignment_live`) kalsın diye o dizin aynı tanımla bundan sonra yeniden kurulur: maliyeti eşit iki dizinden PostgreSQL son kurulanı seçiyor (`libs/engine/tests/db/plans.db.test.ts`). Yedekten dönüşte sıra değişirse okuma öteki dizinden gider; sonuç aynıdır, hız farkı beklenmez.
- `record_change` için **yeni dizin yoktur.** Değişiklikler işlemleri üzerinden bulunur; kaydın, bağın ve işlemin denetimini var olan `(record_id, seq)` ve `(operation_id)` dizinleri karşılar.

**Planlar.** Dizinler tek başına yetmedi; PostgreSQL doğru dizin varken yanlışını üç yoldan seçebiliyordu. Üçü de ölçüldü ve adımın içinde kapatıldı:

| Neden | Ölçülen | Çözüm |
| --- | --- | --- |
| Bağlantı, tablolar neredeyse boşken yaptığı planı saklıyor (yabancı anahtarlarınki dahil) | 5.000 işlemin silinmesi 32 saniye, 240 milyon dizin satırı | Her adım `discard plans` ile başlar |
| İstatistikler yeni projeyi tanımıyor, boş sanıyor; `project_id` ile başlayan her dizin eşit görünüyor. Biri uzun süre okurken (yedek alma) silinen satırlar da unutulamıyor | 25 silmenin birinde adım 5 saniyelik sınıra takıldı; 2.500 kayıtta 19 milyon dizin satırı | Satırlar önce projeye özel planla bulunur, sonra her proje için geçerli planla silinir (`plan_cache_mode`) |
| Her proje için geçerli plan, iki projeden birini her tablonun yarısı sanıyor; projenin satırlarını ararken öteki firmalarınkini de geziyor | Büyük projenin yanında bütün silme 1,2 yerine 4,3 saniye | Aramada bu plan kullanılmaz; bütün tablo okuması da kapalıdır (`enable_seqscan`) |

`db/tests/project-purge-plans.test.ts` bunu korur: art arda dört silmede her adımın okuduğu satırı sayar. Projenin satır sayısının 10 katı geçilemez (ölçülen en çok 2,4 kat) ve hiçbir tablo bütünüyle okunmaz; istisna aşağıdaki bedeldir.

**Bilinen bedel.** Proje satırının kendisi silinirken yabancı anahtar denetimi bütün firmaların değişikliklerini bir kez okur: 3 milyon değişiklikte (690 MB) 0,3 saniye. Süre toplam veriyle büyür: yaklaşık 10 milyonda 1 saniyeyi, 50 milyonda sunucunun 5 saniyelik sınırını geçer. Proje başına bir kezdir. Çok daha kısa olan `record_assignment` da orada ve projenin her firması için bir kez bütünüyle okunur. Sınır `docs/bekleme-listesi.md` içindedir ve S-5'ten önce çözülür.

**Tasarımdaki ölçüm (30 Aralık 2026, geçici veri tabanı, bekçi tetikleyicileri açık).** Yeni açılmış deneme projesinde 3.211 kayıt, 16.478 bağ, 83.982 değişiklik ve 18 işlem vardır. Bütün satırları tek işlemde, tablo tablo silindi; parçalara bölmek yalnız büyümüş proje içindir.

| Durum | Bütünü (ortanca / en yavaş) | En yavaş tek deyim |
| --- | --- | --- |
| Dizinlerle, yalnız deneme projeleri (6 tur) | 0,6 / 0,6 sn | 0,2 sn |
| Dizinlerle, yanında 148.000 kayıtlı başka proje (6 tur) | 0,7 / 0,8 sn | 0,3 sn |
| Dizinsiz (iki durumda da) | bitmedi: kayıtların silinmesi 90 saniyede kesildi | |

**Kodlanan işlevle ölçüm (30 Aralık 2026).** Gerçek örnek veri, uygulama rolü ve sunucunun bağlantı havuzuyla. Makinede başka işler de çalışıyordu (işlemci yükü %35 ile %55). Otomatik bakım (autovacuum) açıktı; büyük proje yüklenince tablolar bir kez, "analiz edilmiş" satırından önce bir kez daha analiz edildi.

| Durum | Silme | Bütünü | En yavaş adım |
| --- | --- | --- | --- |
| Boş istatistikli yeni veri tabanı, art arda | 2 | 1,1 / 1,2 sn | 0,32 sn |
| Aynı yerde, 12.000 işlem eklenmiş proje | 1 | 2,0 sn | 0,28 sn |
| Yanında 100.000 kaynaklı proje (1,36 milyon değişiklik), yeni yüklenmiş | 3 | 1,2 ile 1,3 sn | 0,30 sn |
| Aynı yerde, 12.000 işlem eklenmiş | 1 | 2,2 sn | 0,33 sn |
| Aynı yerde, analiz edilmiş | 3 ve 1 | 1,2 ile 1,7; işlem eklenmiş 2,2 sn | 0,39 sn |
| Aynı yerde, biri silme boyunca okurken | 1 ve 1 | 1,8; işlem eklenmiş 2,4 sn | 0,33 sn |
| Aynı yerde, dizinler dört kez silinip yeniden kurulurken | 8 | 1,2 ile 1,6 sn | 0,34 sn |

Bütün, adımların toplamıdır; aralarındaki 50 milisaniyelik molalar (49 ile 58 adım) yaklaşık 3 saniye ekler. Yirmi bir silmede hiçbir adım sınıra takılmadı.

On bir dizin örneğin yazılmasını ortanca 5,9 saniyeden 6,5 saniyeye çıkardı (4'er tur, yaklaşık %10; bir önceki koşuda %14). Hepsinin kurulması bu veride 1,6 ile 1,8 saniye sürdü.

**Dosyalar ve kalıntı.** Dosya deposu bugün yoktur; geldiğinde deneme projesinin dosyaları da satırlardan önce silinir ve bu ölçüt o parçaya yazılır. Deneme projesi için `purged_project` satırı yazılmaz: veri uydurmadır, günlükteki `demo project purged` satırı yeter.

**S-5'e yol.** S-5 yalnız şunları değiştirir: 2. engeldeki `CHECK` "ya da silinmesinin üstünden 720 saat geçmiş" olur, işlevin seçme koşulu aynı biçimde genişler, geri açma temizliğin başlayıp başlamadığını sorar. Bekçi, sıra, dizinler ve zamanlayıcı aynı kalır.

### 5. Deneme projesi

**Proje sahibinin 30 Aralık 2026 kararları (173-176):**

- Ekranın taslağı onaylandı: "Projelerim"de firma hesabının kartında "Deneme projesi aç", projenin içinde sarı şerit ve "Baştan başlat", listede "Örnek veri" etiketi.
- Yaklaşık **3.000 kaynak**.
- "Baştan başlat"a hesabın her sahibi basar.
- Silinen ya da baştan başlatılan deneme projesi **yaklaşık 10 dakika içinde kalıcı silinir** (§4.1), geri açılmaz, "Silinen projeler"de görünmez. Olağan projenin 30 günü değişmez.

**Ölçüm (30 Aralık 2026).** Bugünkü örnek veri (3.000 weld, 120 spool, 40 isometric, 36 welder, 12 line, 3 WPS; toplam 3.211 kayıt), geçici veri tabanı, kayıt yazıcısının kendisi, 400 kayıtlık parçalar:

| Adım | Ortanca | En yavaş |
| --- | --- | --- |
| Projeyi açma | 0,01 sn | 0,1 sn |
| Paket kurulumu | 0,04 sn | 0,26 sn (sunucunun ilk kurulumu) |
| Dört taraf | 0,01 sn | 0,02 sn |
| Tanımı derleme ve örneği hazırlama | 0,05 sn | 0,06 sn |
| Kayıtlar | 4,0 sn | 4,2 sn |
| **Bütünü** (7 tur) | **4,2 sn** | **4,3 sn** |
| Yanında 148.000 kayıtlı başka proje varken (3 tur) | 4,2 sn | 4,5 sn |

En yavaş 400 kayıtlık parça 0,6 saniyedir. 200'lük parça bütünü değiştirmez (4,2 sn). Bu sırada sunucunun öteki istekleri bir seferde en çok 0,08 saniye bekledi. Ölçüm tek kişiyle, geliştirme bilgisayarında yapıldı; üretim sunucusu daha yavaş olabilir.

**Seçilen yol: tek istek.** Sınırlara sığıyor: en yavaş parça bütün deyimleriyle 0,6 saniye (deyim sınırı 5), istek 4,5 saniye (sınır 30). Arka plan işi, `job` tablosu ve ilerleme sorgusu yazılmaz. Süre 15 saniyeyi geçerse bu seçim yeniden açılır.

- **Rotalar.** `POST /api/accounts/:accountId/demo` (gövde: istemcinin ürettiği proje kimliği, saat dilimi, dil ve baştan başlatılıyorsa eski projenin kimliği) ve `POST /api/accounts/:accountId/demo/:projectId/delete`. "Aç" ile "Baştan başlat" aynı rotadır.
- **Sıra.** (1) Tek veri tabanı işleminde eskiyi siler ve yenisini açar, (2) paketleri kurar, (3) tarafları ekler, (4) kayıtları parça parça yazar, (5) projeyi "hazır" işaretler. Hepsi bugünkü kapılardan geçer: kurulum `installHandler`, taraf `app_party_add`, kayıt `writeRecords`; hepsi isteyen kişinin adınadır ve geçmişte öyle görünür.
- **Yarıda kalan ve yinelenen istek.** Kurulumun, tarafların, kayıtların ve her parçanın istek kimliği proje kimliğinden türetilir. Aynı kişinin yinelediği istek biten adımları "zaten yapıldı" diye geçer, kalanı yazar: eksik ya da çift kayıt olmaz. Aynı istek iki kez birden gelirse ikisi aynı kayıtları yazamaz; ikisi de aynı projeyle döner.
- **Örnek veri yalnız deneme projesine yazılır.** Açma işlevi "yinelendi" cevabını yalnız şu proje için verir: aynı hesap, aynı açan kişi, `demo_sample` dolu, silinmemiş. İstekteki yeni kimlik var olan başka herhangi bir projeninkiyse (olağan proje, silinmiş deneme, başka hesabın ya da başka sahibin projesi, yenisi eskisiyle aynı) cevap `conflict`'tir ve eski proje de silinmez. İki kimliğin aynı olması yinelemeden de önce sorulur. Ayrıca doldurmanın **her** işlemi, kurulum ve taraf ekleme dahil, yazmadan önce kendi kapsamında projeyi sorar: deneme değilse hata verip yazmadan durur, hazırsa kalan adımları atlar ve projeyi döndürür. Yani bu yoldan olağan projeye tek satır yazılamaz.
- **Reddedilen kayıt.** `writeRecords` bir kaydı reddederse ya da yinelemede eksik kayıt bildirirse o parça geri alınır, proje hazır işaretlenmez ve hata günlüğe düşer.
- **Hazır projede geç yineleme.** `demo_ready_at` doluysa hiçbir adım koşmaz, proje döner: kişi arada bir sütunu ya da tarafı değiştirmiş olabilir.
- **Aynı anda iki açma.** Farklı kimlikle gelen ikinci istek (iki sekme, iki sahip) `demo_exists` alır ve var olan projeye gider. Bunu hesap satırının kilidi ve hesap başına bir canlı deneme projesine izin veren benzersiz dizin sağlar.
- **Dolmamış proje dolu görünmez.** `project.demo_ready_at` yalnız son adımda yazılır. O ana kadar listede "Hazırlanıyor" yazar ve satır tıklanmaz; adresini elle yazan da aynı metni görür. Ekranda bir dakika durup hâlâ hazır olmayan projede metin "Deneme projesi hazırlanamadı" olur, tek düğme "Yeniden dene"dir: baştan başlatır. Sunucu bu işarete yetki sorusu sormaz, yalnız bildirir.
- **Beklerken.** Düğme "Hazırlanıyor" olur, altında "Örnek kayıtlar yazılıyor, birkaç saniye sürer" yazar. Bitince proje kendiliğinden açılır. Web bu istekte 60 saniye bekler; bağlantı koparsa aynı kimlikle bir kez yineler. Sayfa kapatılırsa sunucu işi bitirir.
- **Sunucuyu korumak.** Bir sunucu aynı anda tek deneme projesi doldurur. Sıradaki istek bellekte, bağlantı tutmadan en çok 20 saniye bekler, sonra `service_busy` (503) alır. Yer, ilk veri tabanı adımından önce istenir.

**İşaret.** `project.demo_sample` boşsa olağan proje, doluysa deneme projesi ve hangi örneğin hangi sürümüyle açıldığıdır (`weld_log.1`). Yalnız açılırken yazılır (§4.1, 1. engel). Uygulama rolü üç yeni sütunu (`demo_sample`, `demo_ready_at`, `purge_started_at`) okur, yazamaz.

**Hangi işlev nasıl değişir**

| İşlev | Deneme projesinde |
| --- | --- |
| `app_demo_project_open` (yeni) | Etkin hesabın sahibi. Eskiyi siler ve yenisini açar, ikisi bir arada ya olur ya olmaz. Proje sınırını ve `trash_full`'ü sormaz. Yineleme en önce sorulur (koşulu yukarıda). Eski kimlik var olan ama bu hesabın deneme projesi olmayan bir projeyse `not_found`; silinmişse ya da kalıcı silindiği için hiç yoksa yalnız yenisini açar, canlı bir deneme projesi varsa `demo_exists`. Hesapta temizlenmeyi bekleyen 3 deneme projesi varsa `demo_cleaning`: "Birkaç dakika sonra yeniden deneyin" |
| `app_demo_project_ready` (yeni) | Sahip; tanımı kurulmuş deneme projesini hazır işaretler, yinelenince aynı cevap |
| `app_demo_project_delete` (yeni) | Sahip; ad istemez. Olağan projede `not_found`: ad sormadan silmenin yolu olamaz. Kalıcı silinmişte de `not_found`; ekran yinelenen silmede bunu "silinmiş" sayar |
| `app_project_delete` | `demo_project`: "30 gün" sözü veren yoldan silinmez |
| `app_project_restore` | Silinmiş deneme projesinde `expired`; sayımı deneme projesini saymaz |
| `app_project_create` | Sınır ve `trash_full` sayımı deneme projesini saymaz; deneme projesinin kimliğiyle gelen istek `conflict` |
| `app_my_projects` | İki sütun daha: deneme mi, hazır mı |
| `app_my_deleted_projects`, `app_account_people` | Silinmiş deneme projesini vermez |
| `app_invitation_create` | `demo_project`; ekran düğme yerine nedenini yazar |
| `app_can_see_project` ve proje içindeki öteki yollar | Değişmez: roller, tablo düzeni ve kayıtlar olağan projedeki gibidir |
| `app_account_person_remove`, `app_account_owner_add` | Değişmez |

**Kodlanırken belli olanlar (S-4a, göç 0037).** `app_demo_project_open(oturum özeti, hesap, yeni kimlik, eski kimlik, ad, saat dilimi, örnek)`: örneğin adını ve iki dilden hangisinin yazılacağını sunucu verir. Sonuçlar `created`, `replayed`, `demo_exists` (üçü projenin satırıyla ve `demo_ready` ile gelir; `replaced` eskisini bu çağrının sildiğini söyler), `conflict`, `not_found`, `demo_cleaning`, `account_inactive` ve ortak retler. `app_demo_project_ready` tanımı kurulmamış projede `setup_pending` verir; önce hesap satırını kilitlediği için projeyi kilitlemiş bir kapsamın içinden **çağrılmaz**. Aynı kimlik o anda başka hesapta kullanılırsa ikinci istek `conflict` alır ve eskisinin silinmesi de geri alınır. İşareti değiştirmek `QK021` verir. `app_my_projects` sütunları `is_demo` ve `demo_ready`; sunucu bunları S-4b'de okur. Sunucu `demo_project` sonucunu S-4d'den beri kendi koduyla verir.

**Kodlanırken belli olanlar (S-4b).** Gövde `{ id, timezone, locale: 'tr' | 'en', replaces? }`; cevap `{ project }`, içinde `isDemo` ve `demoReady` vardır. Yenisi 201, yineleme ve zaten açık olan deneme projesi 200 alır. `demo_exists` hata değildir: var olan projeyi, hazır olsun olmasın, döndürür ve içine yazmaz. Retler: `demo_unavailable` (sunucuda örnek yok), `demo_cleaning`, `demo_sample_changed`, `conflict` (doldururken başkası baştan başlattı ya da sildi de budur), `account_inactive` 409; `service_busy` 503. Kaydı reddedilen örnek 500 verir. Web bu kodları S-4d'de tanır.

Yarım kalan açma, sunucudaki örneğin sürümü değiştikten sonra yinelenirse yeni örnekle tamamlanmaz: hiçbir şey yazılmaz, `demo_sample_changed` döner, çıkışı "Yeniden dene"dir. Yazan her işlem (`demo/fill.ts`, `runStep`) işareti projenin kilidi altında okur; bu arada hazır olan projede çakışma çıkmaz. Doldurma, üyelik ve kurulum değişikliklerinin üç yerinden birini almaz: kendi tek yeri vardır ve en çok bir bağlantı kullanır. Kayıt yazan her parça ayrıca toplu yazmanın dört yerinden birini ister ve bitince bırakır; 5 saniyede yer gelmezse istek 503 alır, yinelenince kalanı yazar (karar 0018 §4). Yarım projede biri elle bir tarafı değiştirdiyse ya da örnektekiyle aynı adlı taraf eklediyse cevap yine `demo_sample_changed` olur. Doldururken oturum kapanırsa 401, hesap askıya alınırsa `account_inactive` döner.

**Kodlanırken belli olanlar (S-4d).** `GET /api/projects/:projectId` cevabı da `isDemo` ve `demoReady` taşır; sarı şerit ve dolmamış projenin metni bunları okur. Deneme projesine davet ve "30 gün" sözü veren silme artık kendi kodunu alır: `demo_project`, 409. Ekran dolmamış projeyi 5 saniyede bir yeniden okur; dolunca satır ya da sayfa kendiliğinden açılır, "hazırlanamadı" dolmuş bir projede kalmaz. Bir dakikayı ekran, projeyi sayfada ilk gördüğü andan sayar: bilgisayarın saati yanlış olabilir. Yarım kalmış eski projede de "Yeniden dene" en geç bir dakika sonra çıkar. Cevap gelmez ya da 503 gelirse sonraki basış aynı kimlikle gider ve kalanı yazar; başka ret yeni kimlik alır. Baştan başlatma sürerken eski proje silinmiş olsa da "bulunamadı" yazılmaz; cevap kaybolduysa da "cevap alınamadı" metni ve "Projelerime dön" kalır. Baştan başlatma başka bir projeyle cevaplanınca ya da silme olunca eski projenin kaydedilmemiş yazıları bırakılır (`WriteDesk.drop`); istek başarısızsa hiçbir şey bırakılmaz. NDT sütunlarının boş olduğunu şerit söyler.

`canCreateProject` da değişmez: bugün yalnız sahipliğe ve hesabın durumuna bakar, proje saymaz. Yanına `canOpenDemo` gelir (sahip, etkin hesap, canlı deneme projesi yok); ekran düğmeyi ona göre gösterir. Kilit sırası §2'dekiyle aynıdır (hesap, projenin sırası, proje satırı); üç yeni işlev `lock-paths.ts`'e ve `project-deleted-paths.test.ts` listesine girer.

- **Kod.** `DENEME`; hesapta bu kod başka projedeyse deneme projesi kodsuz açılır.
- **Davet yok.** Baştan başlatınca başkasının yazdığı da silinirdi. Örnek firmalar ve welder'lar uydurma satırlardır, gerçek kullanıcı değildir. Hesabın öteki sahipleri projeyi görür.
- **Silme ve "Baştan başlat"** bir onay sorar, geri dönüşü yoktur. Baştan başlatınca adres değişir. O sırada içeride olan öteki sahip, silinmiş projedeki bugünkü sayfayı görür. Yalnız silme, firma hesabı sayfasında öteki projelerin silindiği yerdedir.
- **Baştan bilinen eksik:** NDT sonuç sütunları Faz 2'ye kadar boştur; ekran bunu söyler.
- İleride firmalar arası welder performansı hesaplanırsa (karar 0025) deneme projeleri sayılmaz.

**Örnek verinin yeri ve biçimi.** `packages/_samples/weld_log.json`. Alt çizgiyle başlayan klasörü katalog paket saymaz; `packages/samples/` sunucunun açılmasını engellerdi. Dosyada sürüm, projenin iki dildeki adı, kurulacak paketler, taraflar ve sırayla kayıtlar durur; her kayıt bir satırdır.

- Değerler kayıt yazıcısının aldığı biçimdedir. Üç özel yazım vardır ve değerin içinde her yerde geçebilir: `{"$record": "<ad>"}` başka kaydın kimliği, `{"$party": "<ad>"}` tarafın kimliği, `{"$day": -12}` projenin açıldığı günden 12 gün önce. Okuyan kod yalnız bunları çözer; tür ve alan adı bilmez (kural 1). Hangi örneğin açılacağı da kodda yazmaz: klasördeki tek dosya okunur.
- Gün, projenin açılış anından ve saat diliminden hesaplanır: örnek eskimez, gece yarısını geçen yinelenen istek aynı tarihi yazar, gelecek tarih çıkmaz.
- Dosya elle yazılmaz: bugünkü üretici (`scripts/demo/weld-log.ts`) onu üretir, bir test dosyanın üreticiyle aynı olduğunu denetler. Betik (`pnpm demo:records`) de düğme de bu dosyayı okur.
- Tamamı uydurmadır, gerçek weld log'dan türetilmez (kural 9). Bir test dosyayı geçerli paketlerle kurup yazar; tek kayıt reddedilirse düşer. Paket sürümünü artıran iş bozulan örneği aynı işte düzeltir.
- İçerik değişince sürüm artar; eski dosya saklanmaz. Var olan deneme projesi değişmez, "Baştan başlat" en yenisini getirir.
- Sunucu dosyayı açılışta bir kez okur ve biçimini denetler; bozuksa, paketlerde olduğu gibi, açılmaz.

### 6. Firma hesabını kapatma

- `app_account_close`: herhangi bir etkin sahip, hesabın adını yazarak; hesap `active` olmalı (askıdaki hesabı sahibi kapatamaz). Canlı proje varsa, deneme projesi dahil, `projects_left`. Çöpteki proje engel değildir; kendi 30 günü sürer.
- `status = 'closed'`, `closed_at`, `closed_by` yazılır. Üyelik satırlarına dokunulmaz; bu yüzden son sahip kuralı (`QK014`) hiç devreye girmez ve geri dönecek kişi bellidir. Kapalı hesapta hiçbir şey yazılmaz: sahip eklenip çıkarılamaz, kişi çıkarılamaz (`account_inactive`; son ikisi 0039'a kadar kapalı hesapta da çalışıyordu, askıda yine çalışır). İşlev, silinmiş projesi olan hesabı kapatır; hesabın ve projenin süreleri yan yana sayılır.
- **Sınır:** `app_account_create` ve `app_account_can_create` sahibinin kapattığı hesabı saymaz; bizim elle kapattığımız (`closed_at` boş) sayılır, yoksa dışarıda bıraktığımız kişi hemen yenisini açardı. Kişi başına kapalı ama 30 günü dolmamış en çok 5 hesap olabilir; aşan yeni hesap açamaz (`closed_full`; bunu yalnız `app_account_create` söyler, `app_account_can_create` sormaz: ekran onun hayırını "en çok bir hesap" diye açıklar). Kapalı hesabın kimliğiyle yinelenen hesap açma isteği `conflict` alır: `replayed` kapalı hesabı açık gibi gösterirdi.
- **Geri dönme** `app_account_reopen`: 30 gün içinde, herhangi bir sahip. Hesabı **açan kişinin** sınırı doluysa (yeni hesap açmışsa) `limit_reached`: "Önce yeni hesabınızı kapatın." İsteyen, hesabı açan kişi değilse `creator_limit_reached` alır: yeri ancak açan kişi açabilir. İki hesabı birden istiyorsa hakkını 0027 ile biz artırırız. Kilit: önce açan kişinin satırı, sonra hesap; hesap açmanın sırasıyla aynıdır. Sahiplik ikisinden önce de sorulur; sahip olmayan kimsenin satırını tutmaz. `closed_at` boş olan kapalı hesabı biz kapattık: sahibi görmez, geri açamaz (`account_inactive`).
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
| Deneme projesini arka plan işiyle (`job` tablosu) doldurmak | Doldurma tek isteğe sığıyor (§5, ölçüm); tablo, işçi ve ilerleme sorgusu bugün gereksiz |
| Bütün doldurmayı tek işlemde yapmak | Hızlandırmıyor (3,9'a karşı 4,2 sn); projenin sırasını saniyelerce tutar. Türetilen istek kimlikleri aynı güvenceyi parça parça verir |
| Hazır doldurulmuş bir projeyi SQL ile kopyalamak | İkinci bir yazma yolu; geçmiş, bağ ve kimlikleri elle yeniden kurar |
| Yalnız `record_change` için silme engeli | İşlevdeki bir koşul hatası olağan projenin kaydını, bağını ya da üyesini silebilirdi |
| Yazıcıdan önce örnek veriyi SQL ile eklemek | İkinci bir yazma yolu; geçmişi ve anahtarı eksik kayıt |
| Deneme projesine 30 günlük çöp kutusu | Uydurma veri için gereksiz; baştan başlatmayı ağırlaştırır |

## Parçalar

| Parça | İçerik | Neyi bekler | Denetim |
| --- | --- | --- | --- |
| **S-1 Çöp kutusu** (kodlandı) | Göç (§2), işlevler, rotalar, silme penceresi, "Silinen projeler", üyelerin notu | 0027'nin birleşmesi (aynı işlevleri yeniden yazar) | **Sıkı** |
| **S-2a Hesap kapatma, veri tabanı ve sunucu** (kodlandı) | Göç `0039` (§6), iki rota (`/close`, `/reopen`), `GET /api/projects` içinde `closedAccounts`. Dosyalar: `db/`, `apps/api/src/projects/account-close-routes.ts` | S-1 | **Sıkı** |
| **S-2b Hesap kapatma, ekran** (kodlandı) | Firma hesabı sayfası, "Projelerim"de kapalı hesap | S-2a | Ekran denetimi (en çok 5 bulgu) |
| **S-3 Örnek veri** (kodlandı) | `packages/_samples/weld_log.json`, üretimi, okuyucusu ve testleri; `demo:records` onu okur. Dosyalar: `packages/_samples/`, `scripts/demo*`, `apps/api/src/demo/sample*` | Yok | Yok (test ve veri) |
| **S-4a İşaret ve sınır** (kodlandı) | Göç: `demo_sample`, `demo_ready_at`, işaretin değişmezliği, tek canlı deneme dizini, üç yeni işlev ve §5 tablosundaki değişiklikler. Dosyalar: `db/`, `apps/api` içindeki sonuç tabloları | S-1 | **Sıkı** (yetki, sınır) |
| **S-4b Açma rotası** (kodlandı) | İki rota, doldurma, sunucu başına tek yer, `canOpenDemo`. Dosyalar: `apps/api/src/demo/`, `projects/routes.ts`, `projects/install/` (işleyici rotadan ayrılır) | S-3, S-4a | **Sıkı** (kayıt yazar) |
| **S-4c Kalıcı silme, yalnız deneme** (kodlandı) | Göç: §4.1'in engelleri, dizinler, `app_project_purge_step`; sunucudaki zamanlayıcı; `CLAUDE.md` 4. kuralın eki. Dosyalar: `db/`, `apps/api/src/demo/purge*`, `main.ts` | S-4a | **En sıkı** |
| **S-4d Ekran** (kodlandı) | "Deneme projesi aç", bekleme, sarı şerit, "Baştan başlat", "Örnek veri" etiketi, silme onayı, davet yerine neden, deneme senaryosu. Dosyalar: `apps/web/`, `e2e/` | S-4b; S-4c birleşmeden ana dala girmez | Ekran denetimi (en çok 5 bulgu) |
| **S-5 Kalıcı silme, olağan proje** | §4'ün §4.1'de olmayan kısmı: 720 saatlik `CHECK`, `purged_project`, büyük proje ölçümü, kapalı hesabın adı | S-4c | **En sıkı:** tasarımı ayrıca denetlenir |

**En erken ekranda:** S-1; İş 5'i beklemez, sıradaki göç olarak başlayabilir. S-5'in son günü üretimdeki ilk silmeden 30 gün sonrasıdır; o güne kadar yazılmazsa veri durur, kaybolmaz, ama verilen söz tutulmamış olur.

S-1 ve S-5 ile güncellenecek dokümanlar: `docs/04` (`project` sütunları, silme satırı, `purged_project`), `docs/01` ("hiçbir şey gerçekten kaybolmaz" cümlesi), karar 0011 §1 ve §4, 0017 §8.

**`CLAUDE.md` 4. kuralının sonuna önerilen ek** (S-4c ile yazılır):

> Tek istisna silinmiş deneme projesinin bütünüdür (`demo_sample` dolu): bütün satırlarıyla, yalnız `app_project_purge_step` işleviyle kalıcı silinir. Uygulama rolünün hiçbir proje tablosunda silme yetkisi yoktur (karar 0026 §4.1).

S-5 bu cümleye silinmesinin üstünden 30 gün geçmiş olağan projeyi ekler.

## Kabul ölçütleri

**S-1**
- [x] Sahip olmayan ve adı yanlış yazan silemez; ekranda göründüğü gibi yazılan ad (çift boşluk, bölünmez boşluk, ayrık harf) tutar. Silinen proje kimsenin listesinde yoktur ve sınırdan düşer; 10 projesi olan sahip birini silip yenisini açar.
- [x] Silinmiş projede her rota ve her `app_*` işlevi, olmayan projedekiyle aynı cevabı verir. Ayrık olanlar tabloda adıyla ve nedeniyle yazılıdır: davet önizleme ve kabul (`unavailable`), silme, geri açma, silinenler listesi, firma hesabının kişileri ve kişiyi çıkarma. İzin listesindeki işlev tabloda yoksa test düşer.
- [x] Geri açılınca üyeler, roller, taraflar, kayıtlar, geçmiş, arşiv durumu ve süresi dolmamış davet öncekiyle aynıdır. Sınır doluyken reddedilir; kodu alınmışsa kodsuz açılır ve bu söylenir. 720 saat dolunca reddedilir.
- [x] Son 720 saatte 20 proje silinmişse yenisi `trash_full` ve gününü alır; süresi geçen sayılmaz.
- [x] Silme ile yazma, kurulum, davet kabulü, üye çıkarma, geri açma ve proje açma iki bağlantıda, iki sırayla yarıştırılır: kilitlenme yoktur, sınır aşılmaz, silinmiş projeye satır girmez. Tek istisna firma hesabından çıkarmanın üyelik, davet ve işlem satırlarıdır.
- [x] Taşeron notu görür, projeyi açamaz; tek projesi silinen taşeron da karşılama ekranı yerine notu görür. Projeden daha önce çıkarılmış kişi notu görmez.

**S-2**
- [x] Projesi kalan hesap kapanmaz. Kapatan kişi yeni hesap açar. 30 gün içinde geri döner; açanın sınırı doluysa reddedilir. İki isteğin yarışı sınırı aşmaz. Son sahip satırı değişmez.

Kanıtı (30 Aralık 2026): `db/tests/account-close.test.ts`, `account-close-races.test.ts` (iki bağlantı, iki sıra), `account-close-migration.test.ts`; `apps/api/src/projects/account-close.db.test.ts`; `apps/web/src/account/account-closing.test.tsx`; `e2e/tests/account-close.spec.ts` (gerçek sunucu).

**Deneme senaryosu (S-2, proje sahibi izler)**
1. "Firma hesabı" sayfasının sonunda "Firma hesabını kapat" bölümüne bakın: projeniz varken düğme yoktur, önce kaç projenin silineceği yazar.
2. Projeleri silin. Aynı gün "Hesabı kapat" düğmesi çıkar; hesabın adını yazıp onaylayın.
3. "Projelerim"de "Kapanan firma hesapları" bölümü ve son gün görünür. Silinen projenin yanında düğme yoktur: önce hesabın geri açılması gerektiği yazar.
4. Yeni bir firma hesabı açın, sonra eskisine "Geri aç" deyin: önce yenisini kapatmanız gerektiği yazar.
5. Yenisini kapatın, eskisini geri açın. Hesap kişileriyle döner; silinen projeyi ayrıca geri açın.

**S-3**
- [x] Sunucunun okuyucusu ve betik aynı dosyadan aynı kayıtları çıkarır; dosya üreticinin çıktısıyla aynıdır. Okuyucunun kodunda kayıt türü, alan ya da örnek adı geçmez.
- [x] Geçerli paketlerle kurulan projeye bütün kayıtlar reddedilmeden yazılır. En yeni tarih projenin saat diliminde açılış gününü geçmez; bir yıl sonra açılan projede de öyledir.
- [x] `packages/_samples/` varken katalog bugünkü paketleri okur; bozuk örnek dosyasıyla sunucu açılmaz.

Kanıtı (30 Aralık 2026): okuyucu `apps/api/src/demo/sample.ts`, biçimi ve bozuk dosyalar `sample.test.ts`, bütün kayıtların iki açılış gününde yazılması `sample.db.test.ts`, betiğin aynı kayıtları yazması `records/demo-records.db.test.ts`, dosyanın üreticiyle aynı olması `scripts/demo/weld-log.test.ts`. Dosyayı `node scripts/demo-sample.ts` yazar. `_samples` klasörü hiç yoksa (`PACKAGES_DIR` başka paketleri gösterirken) sunucu örneksiz açılır. Betik de günleri projenin açılış gününden sayar: eski bir projeyi doldurunca tarihler o güne göredir.

**S-4a**
Kanıt: `db/tests/project-demo.test.ts` (tek bağlantı), `project-demo-races.test.ts` (iki bağlantı), `scope-deadlocks.test.ts` (kilitlenme).

- [x] Sahip olmayan, başka hesabın sahibi ve oturumsuz kişi açamaz, baştan başlatamaz, silemez. Hesabın ikinci sahibi üçünü de yapar. ("who may")
- [x] 10 projesi olan sahip deneme projesi açar; deneme projesi olan sahip 10 olağan proje açar. Silinmiş 20 deneme projesi `trash_full` yaptırmaz. ("the caps and the code")
- [x] Yeni kimlik olağan projenin, silinmiş denemenin, başka hesabın ya da başka sahibin projesininkiyse ya da eski kimlikle aynıysa `conflict`; eski proje silinmez, hiçbir tabloda satır sayısı değişmez. ("the new id": katalogdaki her tablo sayılır, her proje satırı karşılaştırılır)
- [x] Eskisi kalıcı silindikten sonra yinelenen "Baştan başlat" yenisini açar ya da `demo_exists` alır. ("the old id")
- [x] İşareti ne uygulama rolü ne tablo sahibi değiştirebilir. `app_demo_project_delete` ve `app_demo_project_open` olağan projeyi, kimliği verilse de silmez; `app_project_delete` deneme projesini silmez. ("the mark", "the old id", "deleting")
- [x] Silinen deneme projesi "Silinen projeler"de ve hesabın kişilerinde çıkmaz, geri açılmaz. Davet açılamaz. ("who hears of it"; sunucudan: `trash.db.test.ts`)
- [x] Yarışlar iki bağlantıda, iki sırayla: iki açma, iki "Baştan başlat", açma ile olağan proje açma, "Baştan başlat" ile kayıt yazma, kurulum ve kişiyi çıkarma. Kilitlenme olmaz, tek canlı deneme projesi kalır, sınır aşılmaz, silinen projeye kayıt girmez.

**S-4b**
- [x] Doldurma her adımdan ve her parçadan sonra kesilir, aynı istek yinelenir: kayıt, bağ ve işlem sayısı kesintisiz açılanla aynıdır. Aynı istek iki kez birden gönderilince de öyledir.
- [x] Olağan projenin kimliğiyle, işlevin cevabı bilerek "yinelendi" diye bozulmuşken bile kurulum, taraf ve kayıt adımlarının hiçbiri yazmaz.
- [x] Bir kaydı bozulmuş örnekle proje hazır olmaz. Hazır projede geç yineleme, arada sütun ve taraf değişmişken de projeyi döndürür, hiçbir şey yazmaz.
- [x] Doldurma bitmeden proje hazır görünmez. Doldurma sırasında başka sahip baştan başlatırsa ilk istek hatasız durur ve yarım proje silinenlerdendir.
- [x] Geliştirme makinesinde açılış ortanca 6, en yavaş 10 saniyeyi geçmez (ölçülen: §5). Doldurma sürerken başka firmanın küçük bir okuması düşmez.
- [x] Sunucu başına ikinci doldurma sırasını bağlantı tutmadan bekler, süresi dolunca 503 alır.

Kanıtı (30 Aralık 2026): `apps/api/src/demo/open.db.test.ts` (olağan projeye yazılmaması, kesilip yinelenen ve aynı anda gelen istek, bozuk ve sürümü değişen örnek, baştan başlatma, geç yineleme, başka firmanın okuması) ve `routes.test.ts` (yanıtlar, sıra, 503). Süre ölçümü aşağıdadır.

Süre (30 Aralık 2026, istek baştan sona, 3.211 kayıt, geliştirme bilgisayarı boşta, 9 tur): ortanca 4,2, en yavaş 4,7 saniye. Son iki turda başka firma proje listesini ara vermeden okudu: 1.376 okumanın hiçbiri düşmedi, en yavaşı 0,06 saniye sürdü.

**S-4c**
- [x] Tablo sahibi bile olağan projede `purge_started_at` yazamaz (silinmiş olsa da), var olan projenin `demo_sample`'ını değiştiremez ve olağan projenin hiçbir tablodaki tek satırını silemez; bu son ölçüt, `delete` ve `truncate` ile, katalogdaki her proje tablosunda sınanır. `record_change` güncellemesi her durumda reddedilir.
- [x] Koşulu bozulmuş bir işlev (testte bilerek bütün projeleri silmeye kalkan) hata alır ve hiçbir satır eksilmez.
- [x] Her proje tablosuna satır konmuş üç proje: silinmiş deneme, silinmiş olağan, canlı deneme. İş bitince ilkinin sıfır satırı kalır, öteki ikisinin hiçbir satırı değişmez. Listeye yazılmamış tablo testi düşürür.
- [x] Her adımdan sonra kesilip sürdürülür; iki sunucu birlikte çalışır; araya giren firma hesabından çıkarma işi bozmaz; hata veren tek proje ötekileri durdurmaz ve 10 dakikayı aştırmaz. Geciken proje günlüğe yazılır (geride yalnız hatalı proje varsa `gave up` satırıyla, §4.1). Katalogda kendi tablosuna bağlı her proje tablosu silme sırasında öyle tanınır.
- [x] Uygulama rolünün hiçbir tabloda `DELETE` yetkisi yoktur; işlev parametre almaz.
- [x] 100.000 kaynaklı başka bir proje varken tek adım 1 saniyeyi, bütün silme 1 dakikayı geçmez. Sunucunun zamanlayıcısıyla silinen proje 10 dakikadan önce biter. Yeni dizinlerin kayıt yazmayı yavaşlatması ölçülür ve yazılır. *Ölçüldü (§4.1): en yavaş adım 0,39 saniye, bütünü molalarla 6 saniyenin altında, örneğin yazılması %10 ile %14 yavaş.*

Kanıtı: `db/tests/project-purge-guard.test.ts`, `db/tests/project-purge.test.ts`, `db/tests/project-purge-plans.test.ts`, `apps/api/src/demo/purge.test.ts`, `purge.db.test.ts`. En sıkı denetimi 30 Aralık 2026'da yapıldı: ciddi bulgu yok.

**S-4d**
- [x] Tarayıcıda: düğme, bekleme, dolu weld log, bir hücreyi değiştirme, "Baştan başlat" ve değişikliğin yok olması, silme. Yarım kalan proje açılmaz, "Yeniden dene" onu değiştirir.
- [x] Davet sayfasında düğme yerine neden yazar. Bütün metinler Türkçe ve İngilizcedir.
- [x] Birkaç firma aynı anda açarsa sıranın sonundaki 20 saniye bekleyip `service_busy` alır: ekran "birazdan yeniden deneyin" der ve yeniden denenebilir.

Kanıtı (30 Aralık 2026): `e2e/tests/demo-project.spec.ts` (gerçek sunucu ve 3.000 kaynak; yarım kalan proje; 503), `apps/web/src/home/demo-project.test.tsx` (bekleme, kopan cevap, ret metinleri, şerit, onaylar, davet, silme).

**Deneme senaryosu (S-4d ile, proje sahibi izler)**
1. "Projelerim"de firma hesabınızın kartında "Deneme projesi aç"a basın. Birkaç saniye sonra Weld log'da 3.000 kaynak görünür; tarihler bugüne yakındır.
2. Bir kaynağın değerini değiştirin, bir satırı silin.
3. Sarı şeritteki "Baştan başlat"a basın ve onaylayın. Proje yeniden açılır; değiştirdiğiniz değer eski halindedir, sildiğiniz satır geri gelmiştir.
4. "Projelerim"e dönün: tek deneme projesi vardır, "Örnek veri" etiketi taşır; "Silinen projeler"de eskisi yoktur. "Yeni proje" hâlâ çalışır.
5. Projede kişi davet etmeyi deneyin: neden olmadığı yazar.
6. "Firma hesabı"ndan deneme projesini silin: yalnız onay sorar. Öteki projeleriniz yerindedir ve düğme geri gelir.

**S-5**
- [ ] Tablo sahibi bile olağan projede 720 saatten önce `purge_started_at` yazamaz ve başka projenin tek bir `record_change` satırını silemez; güncelleme her zaman reddedilir.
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
- **S-4c:** satır tetikleyicisi (§4.1) `purge_started_at` için kuralı baştan yazar.
- **S-5:** 720 saatlik `CHECK` iki sütunu birbiriyle karşılaştırır, saatle değil; geri tarihli bir `deleted_at` onu geçer. Tetikleyiciye bir kural daha gerekir: `deleted_at` yalnız boştan `now()`'a ve geri boşa gider. `app_project_restore` temizliği başlamış projeyi geri açmaz.

## Proje sahibinin cevapları (23 Aralık 2026)

1. Silinen projedeki taşeronlar 30 gün boyunca listelerinde "hesap sahibi sildi" notunu ve kalıcı silinme gününü görür; proje açılmaz (§3).
2. Deneme projesine başka kişi davet edilemez.

## Proje sahibine sorulacak

Yok: 173-176 bu parçaların saha davranışını ve veri kaybını kapsıyor. Tasarımda verilen, sonradan kolay değişen küçük kararlar:

- Silinen deneme projesinin temizliği 10 dakika beklemez, bir dakika içinde başlar.
- Silinmeyi bekleyen 3 deneme projesi varken yenisi açılmaz (birkaç dakika sonra açılır).
- `DENEME` kodu hesapta doluysa deneme projesi kodsuz açılır.
