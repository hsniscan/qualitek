# 0011: Hesap, proje ve kapsam

Durum: onaylandı, uygulanıyor (21 Aralık 2026). İş 3'ün ikinci parçası (3b) bu tasarımla yazılır. Proje sahibi dört seçimi önerildiği gibi onayladı: hesap sahibi bütün projeleri görür; kişi başına 20 firma hesabı ve hesap başına 200 proje sınırı; giriş yapan herkes firma hesabı açabilir; ekranda "Firma hesabı" denir. Sınırlar ve firma hesabını kimin açacağı aynı gün yeniden karara bağlandı (kişi başına 3 firma hesabı, hesap başına 10 proje; pilot dönemde yalnız izin verilen kişiler): sınırlar 22 Aralık 2026'da koda geçti, izin kuralı henüz geçmedi; aşağıda "Sonradan karara bağlananlar". Kişi başına firma hesabı sınırı aynı gün 1'e indi (50. karar, karar 0017 §8; parça 2-1).

## Bağlam

İş 3a kayıt ve girişi getirdi (karar 0010). 3b, giriş yapmış kişinin bir firma hesabı açmasını, o hesapta proje açmasını, projelerini görmesini ve bir projeye girip onun içinde çalışmasını getirir. Kabul ölçütü: iki kullanıcı, iki hesap, üç proje oluşturulur; her kullanıcı yalnız üyesi olduğu ya da sahibi olduğu hesaptaki projeleri görür.

İş 2'den gelen kurallar (karar 0008): uygulama rolünün `account` ve `app_user` üzerinde yetkisi yoktur; `project` ve `account_member` hesap düzeyinde, proje verisi taşıyan tablolar proje düzeyinde satır kuralıyla korunur; kural, veri tabanı oturumundaki `app.account_id` ve `app.project_id` değerlerine bakar.

Tasarım kodlanmadan önce tarafsız bir denetimden geçti. İlk taslaktaki iki ciddi sorun orada bulundu: işlevlerin yalnız yönetici hesap süper kullanıcı olduğu için çalışacak olması, ve kapsamın bağlantı havuzu üzerinden bir istekten ötekine sızabilmesi. Aşağıdaki tasarım ikisini de giderir.

### İş 3'ün bölünmesi

Projeye davet, davet edilen kişiye bir proje rolü verir. Roller hazır paketlerle gelir; paket kurulmadan projede rol yoktur. Bu yüzden davet paket kurulumundan sonradır:

| Parça | Kapsam | İş 3 kabul ölçütü |
| --- | --- | --- |
| 3a | Kayıt, giriş, çıkış (bitti) | Parola hiçbir yerde düz metin durmaz |
| 3b | Firma hesabı, proje açma, proje listesi, projeye girme ve kapsam | İki kullanıcı, iki hesap, üç proje |
| 3c | Proje açarken paket kurulumu ve geri alınması | Paketle ilgili dört ölçüt |
| 3d | Projeye davet | (iş listesindeki "projeye davet" maddesi) |

## Karar

### 1. Kim neyi yapar

- Giriş yapmış her kişi bir firma hesabı açabilir; açan kişi o hesabın sahibi olur. Bir kişi birden çok hesapta bulunabilir. (Firma hesabını kimin açacağı 21 Aralık'ta yeniden karara bağlandı, kod henüz değişmedi; aşağıda "Sonradan karara bağlananlar", 5. madde.)
- Projeyi yalnız hesap sahibi açar (`docs/01-mimari.md`). Açan kişi projenin üyesi olur; proje rolü henüz yoktur (roller 3c'de paketle gelir ve açan kişiye yönetici rolü orada verilir). Not (karar 0012 §6): rol, projeyi açana değil paketleri kurana verilir. 3c'de projeyi yalnız hesap sahibi açar ve kurar, bu yüzden tek sahipli hesapta ikisi aynı kişidir; başka bir hesap sahibi kurarsa rolü o alır.
- Görünürlük: hesap sahibi hesabındaki bütün projeleri görür; öteki kişiler yalnız etkin üyesi oldukları projeleri görür. `project_manager` hesap rolü 3b'de hesap genelinde görünürlük vermez; o rolün kapsamı İş 4'te belirlenir.
- Askıya alınmış ya da kapatılmış bir hesabın projeleri kimseye listelenmez ve girilemez; askıdaki hesabın kendisi durumuyla listelenir, kapalı hesap listelenmez (0039 göçü, karar 0026 §6: yalnız sahiplerine, geri açılabildiği sürece `closedAccounts` içinde). Arşivlenmiş proje listelenir ve girilebilir. Proje açmak için hesap etkin olmalıdır.
- Sınırlar: bir kişi en çok 1 firma hesabı açabilir (0025 göçü, karar 0017 §8; 3b'de 20, 0010'da 3'tü); bir hesapta en çok 10 proje olabilir (0010 göçü; 3b'de 200'dü); silinmiş proje sayılmaz (0028 göçü, karar 0026 §2). Sayılan, kişinin **açtığı** hesaplardır (`account.created_by`): sahibinin kapattığı hesap sayılmaz (0039 göçü, karar 0026 §6), bizim kapattığımız, askıdaki ve kişinin artık içinde olmadığı hesap sayılır; başkasının açtığı hesaba ortak sahip olmak sayılmaz. Hiçbir şey silinmediği için (kural 4) sınırsız oluşturma kalıcı çöp bırakırdı. Olağan sayılar SQL içinde sabittir (hesap sınırı `app_account_cap`, proje sınırı `app_project_cap` işlevinde, her biri tek yerde) ve satır kilidi altında denetlenir; tek bir kişinin iki sınırı `pnpm db:limits` ile yükseltilebilir (0027 göçü, 23 Aralık 2026: `app_user.account_cap` ve `project_cap`, boş = olağan, en çok 1000; proje sınırı hesabı **açan** kişiden okunur, hesaba sonradan sahip olana geçmez); oluşturma işlevleri yalnız `READ COMMITTED` yalıtım düzeyinde çalışır (daha yüksek düzeyde sayım eski görüntüyü okur ve sınır atlanırdı; tarafsız denetim bunu gösterdi). Yeni sayılar ve sınırın üstünde kalmış satırların kuralı aşağıda "Sonradan karara bağlananlar", 4. maddede.
- 3b'de hesaba ya da projeye başka kişi eklemenin yolu yoktur; o 3d ile gelir. Uygulama rolünden `project_member` üzerinde ekleme ve `active`, `role_keys` güncelleme yetkisi de geri alınır; üyelik 3d'de işlevlerle açılır. Testler ikinci üyeyi yönetici hesapla ekler.

### 2. Yeni proje neyle başlar

3b'de açılan projenin henüz tanımı yoktur (`current_definition_id` boş). Tanım, paket kurulumuyla birlikte 3c'de yazılır. Tanımı olmayan proje listede "Kurulum bekliyor" olarak görünür ve içine girildiğinde yalnız özet sayfası açılır.

Projenin alanları: ad (zorunlu), kod (isteğe bağlı kısa ad; hesap içinde benzersiz; `^[A-Z0-9][A-Z0-9_-]{0,19}$`, sunucu ASCII harfleri büyütür), saat dilimi (IANA adı; `pg_timezone_names` içinde aranır; sunucu ayarına bağlı `localtime` gibi adlar ile `posix/` ve `right/` önekliler kabul edilmez). Sunucu, tarayıcıların hâlâ bildirdiği eski IANA adlarını (`Asia/Calcutta`, `Europe/Kiev` gibi) kabul eder ve yerine geçen güncel adı (`Asia/Kolkata`, `Europe/Kyiv`) saklar. Yeni proje her zaman etkin başlar.

Hesap ve proje adları, 3a'daki ad kuralının genel haliyle denetlenir (yasak karakterler, en az bir harf ya da rakam, en çok 120 karakter). Kural tek bir SQL yardımcısında (`qualitek_label_ok`) ve onun JavaScript karşılığında durur; tabloya da `CHECK` olarak yazılır, çünkü uygulama rolü proje adını doğrudan güncelleyebilir.

### 3. Aynı istek iki kez gelirse

Yeni hesabın ve projenin kimliğini istemci üretir ve isteğe koyar (form başına bir kez). Aynı kimlikle ikinci istek yeni satır oluşturmaz: satırı aynı kişi oluşturduysa saklanan satır geri döner (`replayed`), başkası oluşturduysa `conflict` döner. Böylece çift tıklama ya da ağ tekrarı kalıcı bir kopya bırakmaz.

### 4. Kapsam: her istek hangi hesap ve proje için çalışır

- Kapsam çerezde ya da sunucu belleğinde tutulmaz; adresin parçasıdır. Proje içindeki her uç nokta `/api/projects/:projectId/...` biçimindedir. İki sekmede iki ayrı proje açık olabilir ve bir isteğin hangi projeye gittiği her zaman bellidir.
- Kapsam yalnız tek bir işlevle çalışır: `runInProjectScope`. Bu işlev bir işlem açar; işlemin içinde "bu oturum bu projeye girebilir mi" diye sorar; cevap hayırsa hiçbir şey çalıştırmadan çıkar (404); evetse `set_config('app.account_id', …, true)` ve `set_config('app.project_id', …, true)` ile kapsamı o işleme yazar ve işleyiciyi o işlemin içinde çalıştırır. İşlem bitince kapsam kendiliğinden düşer (denetimde denendi: onay, geri alma, hata ve kayıt noktasından sonra).
- İşlev bir ara katman değildir; rota yardımcısı onu gövde okunup doğrulandıktan sonra çağırır. İşlem yalnız işleyici başarı cevabı döndürdüğünde onaylanır; işleyici hata cevabı döndürürse ya da hata atarsa yazdığı her şey geri alınır (hata cevabı yine istemciye gider). Bağlantı elle alınmaz; işlem Kysely'nin `transaction().execute()` çağrısıyla yürür (açık işlemle havuza dönen bir bağlantı kapsamını sonraki isteğe taşır; denetimde denendi).
- Gövde okuma, doğrulama ve dış çağrılar kapsamdan önce biter; işleyici akış göndermez. Sonraki işlerde dosya yükleme kapsamın içinde çalışmaz. Havuzda yalnız 10 bağlantı vardır.
- Okuma istekleri `REPEATABLE READ, READ ONLY` işlemde çalışır: cevap birkaç deyimle kurulur ve hepsi aynı anın verisini görür (karar 0019 §7, 5-3a denetimi). Yazan kapsam `READ COMMITTED`'dır. Oturum çözümü kapsamın dışında, bugünkü yerinde kalır (o çağrı yazar).
- Havuz seçeneklerine `idle_in_transaction_session_timeout` (10 sn) eklenir.
- İç içe kapsam yoktur; yardımcı, zaten bir kapsam açıkken çağrılırsa hata verir.
- İşleyiciler bağlantı havuzuna erişemez; yalnız kapsamlı işlem tutamacını (`ScopedDb`) alır. Kayıt rotasının işleyicisi onu da almaz: yalnız izni ve izin isteyen kayıt işlevlerini alır (4-4a, karar 0014 §11). `/api/projects/:projectId` altındaki her rotanın bu yardımcıyla kaydedildiğini bir test sınar.
- `project` satır kuralı sıkılaştırılır: oturumda proje kimliği yazılıysa yalnız o proje satırı görünür (bugün aynı hesabın bütün projeleri görünüyordu). Proje kapsamında çalışan işleyiciler `account_member` tablosunu okumaz.
- **Kapsamdan önceki adım** (karar 0012 §3a): bir rota proje kapsamı açılmadan iş yapacaksa bunu `projectRoute`'un `beforeScope` adımında yapar. Bu adım oturum, adresteki kimliğin biçimi ve gövde doğrulamasından sonra, işlem dışında çalışır. Yalnız oturuma göre süzen depo çağrıları, bellekteki sayaçlar ve bellekteki verilerle saf hesap yapar; hiçbir şey yazmaz ve proje verisi üzerinde SQL çalıştırmaz. İsteği yalnız hata cevabıyla bitirebilir; o durumda ve hata attığında kapsam hiç açılmaz. Projeye erişim burada henüz denetlenmemiştir: buradaki denetim yalnız gereksiz işi önler, yetkinin kararı kapsamın içindedir. Projeyi göremeyen kişiye burada da kapsamdaki cevabın aynısı (404 `not_found`) verilir.
- **Kilit sırası** (karar 0012 §6, 0009 göçü): hem firma hesabının hem projenin satırını kilitleyen her yol önce hesap (`account`), sonra proje (`project`) satırını kilitler. Hesabın durumunu ya da bir `account_member` satırının rolünü ya da etkinliğini değiştiren her yol önce hesap satırını `for no key update` ile kilitler (`app_project_create` böyledir). Kurulum ve geri alma işlevleri hesap satırını `for share` ile tuttuğu için, sahiplik ya da hesap durumu denetimle yazma arasında değişemez; sıra aynı olduğu için iki yol birbirini kilitleyemez (deadlock).
- **Proje tablosuna yazma** (karar 0012 §5): projeye bağlı bir tabloya yazan her yol önce proje satırını `for share` ile kilitler ve `current_definition_id`'yi kilit altında okur; tanım boşsa yazmaz. Doğrulama ve `definition_version_id`, kilit altında okunan sürümle yapılır; istek başka bir sürümle hazırlandıysa yeniden doğrulanır ya da reddedilir. Yoksa kurulumun geri alınması henüz onaylanmamış bir kaydı görmez ve kayıt tanımsız projede kalır (yabancı anahtarın aldığı kilit bunu engellemez). Bu yol hesap satırını kilitlemez, bu yüzden yukarıdaki sırayla çelişmez; yazarlar birbirini beklemez. Projenin satırını da güncelleyecek yol baştan `for no key update` alır. Ayrık olanlar tanımı boş projeye yazmak zorunda olanlardır: proje açma, paket kurulumu ve geri alınması; 3d'deki üye ve davet işlevlerinin tanımsız projede ne yapacağı 3d'de kararlaştırılır, kilit sırası onlar için de geçerlidir.
- **Kayıt yazan rotanın kapsamı** (İş 4, parça 4-4b; karar 0014 §11): yukarıdaki kuralı işleyici değil `runInProjectScope` uygular. İstek `projectLock: 'share'` taşırsa sıra şudur: (1) kişi projeye girebiliyor mu, kilitsiz; giremeyen kimseyi beklemeden 404 alır; (2) projenin sırası (danışma kilidi) paylaşımlı istenir, alınamazsa işlem kapanır ve istek bağlantı tutmadan bekleyip baştan dener (karar 0018 §2), sonra proje satırı `for share` ile kilitlenir; (3) kişinin üyeliği, rolleri, tarafı ve projenin durumu **yeniden** sorulur, geçerli tanımın sürümü kilit altındaki satırdan okunur (`scope.locked.definitionVersionId`). Kilit beklerken projeden ya da firma hesabından çıkarılan kişi 404 alır, işleyici çalışmaz; rolü değişen kişi yeni rolüyle devam eder. Proje arşivliyse 409 `project_archived`, tanım boşsa 409 `setup_pending` döner (ikisi birdense `project_archived`); bunu kapsam değil, işleyiciden önce kapı söyler (4-4a). Kilidi rota yazarı istemez: yazan `record` ve `records` rotasında `projectRoute` kendisi koyar; kilitsiz açılmış bir kapsamda kapı yazmayı reddeder (500). Okuma kapsamı bu kilidi isteyemez. Kapsam yalıtım düzeyini (`READ COMMITTED`) kendisi ister, veri tabanının varsayılanına bırakmaz: daha yüksek düzeyde yeniden okuma kilitten önceki görüntüyü verir ve çıkarılan kişi içeri alınırdı.
- **Hangi yol neyi kilitler.** Kilidi rota türü belirler; kayıt yazmayan hiçbir rota `projectLock` istemez:

  | Yol | Hesap satırı | Projenin sırası (danışma kilidi, karar 0018) | Proje satırı | Kim kilitler |
  | --- | --- | --- | --- | --- |
  | Kayıt yazan rota | Hiç | Paylaşımlı, denemeyle | `for share` | `runInProjectScope` (`projectLock: 'share'`) |
  | Taraf, davet açma ve geri çekme, üye değiştirme ve çıkarma, sahibin projeye katılması | `for share` | Tekil | `for no key update` | `app_people_lock` |
  | Rol değişikliği, tabloya sütun ekleme (karar 0031) ve geri alınmaları | `for share` | Tekil | `for no key update` | `app_definition_lock`, içinde `app_people_lock` |
  | Paket kurulumu ve geri alınması | `for share` | Tekil | `for no key update` | `app_project_install_owner` |
  | Davet kabulü (proje rotası değil) | `for share` | Tekil | `for no key update`, sonra davet satırı | `app_invitation_accept` |
  | Firma hesabından çıkarma (proje rotası değil) | `for no key update` | Aynı projelerin hepsi, anahtar sırasıyla, tekil | Üyeliği ya da daveti kapanan projeler, kimlik sırasıyla, `for no key update` | `app_account_person_remove` |
  | Sahip ekleme ve kaldırma (proje rotası değil) | `for no key update` | Hiç | Hiç | `app_account_owner_lock` |
  | Firma hesabını kapatma (proje rotası değil, karar 0026 §6) | `for no key update` | Hiç | Hiç | `app_account_owner_lock` |
  | Firma hesabını geri açma (proje rotası değil) | Önce hesabı açan kişinin `app_user` satırı, sonra hesap; ikisi `for no key update`. Hesap açma aynı kişi satırıyla başlar | Hiç | Hiç | `app_account_reopen` |
  | Proje açma (proje rotası değil) | `for no key update` | Hiç | Hiç (yeni satır) | `app_project_create` |
  | Projeyi silme ve geri açma (proje rotası değil, karar 0026) | `for no key update` | Tekil | `for no key update` | `app_project_trash_lock` |
  | Deneme projesini açma (proje rotası değil, karar 0026 §5) | `for no key update` | Baştan başlatılıyorsa eskisinin, tekil | Baştan başlatılıyorsa eskisi, `for no key update` | `app_demo_project_open` |
  | Deneme projesini hazır işaretleme ve silme (proje rotası değil) | `for no key update` | Tekil | `for no key update` | `app_project_trash_lock` |
  | Silinmiş deneme projesini temizleme (sunucunun zamanlayıcısı, karar 0026 §4.1) | Almaz | Tekil, beklemeden dener | `for update skip locked` | `app_project_purge_step` |

  Sütunlar kilitlerin sırasıdır: hesap, projenin sırası, proje satırı, altındaki satırlar. Doğruluk satır kilitlerine dayanır; danışma kilidi yalnız sırayı verir, onu unutan bir yol yarış açmaz ama yük altında bekler (karar 0018 §1). Kayıt yazmayan bu yollar, bağlantı havuzunun yalnız bir payını kullanır (karar 0018 §3).

  Kişi ya da kurulum rotası da kapsamda `for share` alsaydı iki kilitlenme doğardı: sıra ters olurdu (önce proje, sonra hesap) ve aynı anda gelen iki istek kilidi yükseltmek için birbirini beklerdi. Aynı nedenle kayıt yazan bir işleyici bu tablodaki işlevlerin hiçbirini çağırmaz. `project` ve `definition` türünde yazan rota yoktur (karar 0014 §11); gerekirse önce bu tabloya satırı yazılır. Birden çok kayıt satırının kendi arasındaki sırası bu tablonun dışındadır, İş 5'te kararlaştırılır.
- Beklemenin sınırı herkes için 5 saniyedir; dolunca istek 503 `service_busy` ve `Retry-After` alır, hiçbir şey yazılmaz. Değiştiren tek deyimde bekler ve sınırı havuzun `statement_timeout` süresidir (karar 0012, "Bilinen sınırlar"); ondan önce en çok 5 saniye yer bekleyebilir (karar 0018 §3). Kayıt yazan, sırasını bellekte bekler (karar 0018 §2).
- Tablo `db/tests/helpers/lock-paths.ts` içinde koda da yazılıdır: `db/tests/scope-deadlocks.test.ts` her yolun gerçekten tuttuğu kilidi (satırlar ve danışma kilidi) sınar ve her yolu, tablodaki her kilit türünden bir yolla ve kendisiyle, iki bağlantıda ve iki başlangıç sırasıyla karşılaştırıp kilitlenmediğini gösterir; iki projeyi birden kilitleyen firma hesabından çıkarma ikinci projeyle de sınanır. Satır kilitleyebilen yeni bir `app_*` işlevi o dosyaya eklenmezse test düşer.
- Sorgu katmanı Kysely'dir (MIT, bağımlılıksız); `@qualitek/db` içinde durur. Tablo tipleri elle yazılır, yalnız kullanılan tablolar için; bir test tip tanımını gerçek katalogla karşılaştırır.

### 5. Veri tabanına erişim yolu

Kapsam belirlenmeden önce yapılması gereken işler satır kuralının arkasından yapılamaz. Bunlar 3a'daki kurallarla yazılmış `SECURITY DEFINER` işlevlerle yapılır (`search_path = ''`, şemalı adlar, dinamik SQL yok, izin listesi). İşlevler kullanıcı kimliğini parametre olarak almaz; oturum özetini alır ve kullanıcıyı kendileri bulur.

**Önemli kural.** Proje ve üyelik tablolarında satır kuralı tablo sahibine de uygulanır (`FORCE`). İşlevler sahibin yetkisiyle çalıştığı için, sahip hesap süper kullanıcı değilse ve `BYPASSRLS` taşımıyorsa bu işlevler hiçbir satır göremez. Bu yüzden göçleri çalıştıran hesap süper kullanıcı ya da `BYPASSRLS` yetkili olmalıdır; 0008 göçü bunu ilk deyiminde denetler ve değilse iki dilde hatayla durur. Sonuç: bu işlevlerin içinde satır kuralı koruma sağlamaz; her sorgu, kendi bulduğu kullanıcıya göre süzer ve bunu yalnız testler güvenceye alır.

Verilen işlevler:

| İşlev | Ne yapar | Ne döndürür |
| --- | --- | --- |
| `app_account_create(p_token_hash, p_account_id, p_name)` | Kullanıcıyı bulur; kişi başına 1 sınırını (`app_account_cap`, 0025) kilit altında denetler; hesabı ve sahibin üyelik satırını ekler | `outcome` (`created`, `replayed`, `conflict`, `limit_reached`, `not_authenticated`), hesap kimliği, ad, durum, oluşturulma zamanı |
| `app_project_create(p_token_hash, p_project_id, p_account_id, p_name, p_code, p_timezone)` | Kullanıcıyı bulur; hesap yoksa, etkin değilse ya da kişi üyesi değilse `not_found` (üçü de aynı cevap), üye ama sahip değilse `forbidden`; hesap başına 10 sınırını (0010) kilit altında denetler; proje satırını ve açan kişinin üyelik satırını ekler | `outcome` (`created`, `replayed`, `conflict`, `code_taken`, `limit_reached`, `forbidden`, `not_found`, `not_authenticated`), proje kimliği, ad, kod, saat dilimi, durum, oluşturulma zamanı |
| `app_my_accounts(p_token_hash)` | Kişinin üyesi olduğu hesaplar ve görebildiği projelerin hesapları; ada göre sıralı | Hesap kimliği, ad, durum, hesap rolü (hesap üyeliği yoksa boş) |
| `app_account_can_create(p_token_hash)` (0025) | Ekran için: kişi şimdi firma hesabı açabilir mi. `app_account_create` ile aynı satırları sayar ve aynı sayıyla karşılaştırır; yazmaz, kilit almaz, söz vermez: kararı oluşturma işlevi verir | Tek evet ya da hayır; geçersiz oturumda hayır |
| `app_my_projects(p_token_hash)` | Görünürlük kuralına göre projeler | Proje kimliği, hesap kimliği, ad, kod, saat dilimi, durum, tanımı var mı, oluşturulma zamanı |
| `app_project_access(p_token_hash, p_project_id)` | Kapsam için yetki sorusu | Hesap kimliği, hesap rolü, üye mi, proje rolleri, taraf, proje durumu, tanımı var mı, geçerli tanımın sürümü (4-4a, karar 0014 §11); erişim yoksa satır yok |

- Yazan işlevler sonucu `outcome` sütunuyla bildirir; okuyan işlevler geçersiz oturumda satır döndürmez (`app_account_can_create` hayır der); geçersiz girdi `QK010` ile reddedilir.
- "Proje yok", "erişimin yok", "hesap etkin değil" ve "oturum geçersiz" `app_project_access` için aynı cevaptır (satır yok). Bu işlevle başka bir hesabın proje kimliği yoklanarak var olup olmadığı öğrenilemez. (Oluşturma işlevlerinde `conflict` cevabı, gönderilen kimliğin başkasına ait olarak var olduğunu söyler; kimlik rastgeledir ve bilen zaten elinde tutuyordur.)
- Dört özel yardımcı vardır ve uygulama çalıştıramaz: `app_session_user_id` (oturum özetinden kullanıcı; `auth_session_user` ile aynı geçerlilik kuralı, yazmaz), `app_can_see_project` (tek görünürlük koşulu), `app_account_cap` (kişinin açabileceği firma hesabı sayısı, 0025 ve 0027) ve `app_project_cap` (hesabın proje sayısı, 0027).
- Yetki daraltması: uygulama rolünden `project` üzerinde `INSERT`, `account_member` üzerinde `INSERT` ve `UPDATE` geri alınır. Oluşturma artık yalnız işlevlerle yapılır; proje kapsamında çalışan bir işleyicideki hata kendini hesap sahibi yapamaz.

### 6. Uç noktalar

Hepsi oturum ister (401 `not_authenticated`), 3a'nın istek denetimlerinden geçer ve `Cache-Control: no-store` taşır. `no-store` ve 8 KiB gövde sınırı artık bütün `/api/*` için geçerlidir. Adresteki kimlik UUID biçiminde değilse veri tabanına gidilmeden 404 `not_found` döner.

| Uç nokta | İstek | Başarı | Hatalar |
| --- | --- | --- | --- |
| `GET /api/projects` | | 200 `{ canCreateAccount, accounts: [{ id, name, status, role, canCreateProject, projects: [{ id, name, code, timezone, status, setupPending, createdAt }] }], deletedProjects: [{ id, accountId, accountName, name, code, timezone, restoreUntil, canRestore }], closedAccounts: [{ id, name, reopenUntil }] }` | 401 |
| `POST /api/accounts` | `{ id, name }` | 201 (yeni) ya da 200 (tekrar) `{ account: { id, name, status, role, canCreateProject, projects: [] } }` | 400, 401, 409 `conflict`, `limit_reached`, `closed_accounts_full` (karar 0026 §6) |
| `POST /api/accounts/:accountId/close` | `{ name }` (yazılan ad) | 200 `{ reopenUntil }` | 400 `invalid_request`, 401, 403 `forbidden`, 404, 409 `account_inactive`, `account_projects_left`, `name_mismatch` (karar 0026 §6) |
| `POST /api/accounts/:accountId/reopen` | `{}` | 200 `{}` | 401, 403 `forbidden`, 404, 409 `account_inactive`, `account_reopen_expired`, `account_reopen_limit`, `account_reopen_creator_limit` (karar 0026 §6) |
| `POST /api/accounts/:accountId/projects` | `{ id, name, code, timezone }` | 201 ya da 200 `{ project: { id, accountId, name, code, timezone, status, setupPending, createdAt } }` | 400, 401, 403 `forbidden`, 404, 409 `code_taken`, `conflict`, `limit_reached`, `trash_full` (`retryAfterSeconds`) |
| `POST /api/accounts/:accountId/projects/:projectId/delete` | `{ name }` (yazılan ad) | 200 `{ restoreUntil }` | 400 `invalid_request`, 401, 403 `forbidden`, 404, 409 `account_inactive`, `name_mismatch` (karar 0026) |
| `POST /api/accounts/:accountId/projects/:projectId/restore` | `{}` | 200 `{ codeDropped }` | 401, 403 `forbidden`, 404, 409 `account_inactive`, `limit_reached`, `project_restore_expired` (karar 0026) |
| `GET /api/projects/:projectId` | | 200 `{ project: { id, accountId, accountName, name, code, timezone, status, setupPending, createdAt }, access: { accountRole, isMember, roleKeys } }` | 401, 404 |

`role` değeri `owner`, `project_manager`, `member` ya da boştur. `canCreateAccount` yalnız ekrana yol gösterir (parça 2-1): kişinin hakkı yoksa düğme ve form yerine nedeni yazar; web alanı bulamazsa doğru sayar. Yeni sunucu 0025 göçü olmadan bu uç noktada herkese 500 verir: önce göç, sonra sunucu. Doğrulama hatası alanları: `id` (`invalid`), `name` (`required`, `too_long`, `invalid_characters`), `code` (`invalid`), `timezone` (`required`, `invalid`). Sayfalama yoktur; sınırlar liste boyunu bağlar.

### 7. Ekranlar

- Başlangıç sayfası hesapları ve projeleri listeler; düzeni ("Firmamın projeleri", "Davet edildiğim projeler", arama) karar 0017 §3'tedir. Hiç hesap yoksa açıklamalı boş durum ve "Firma hesabı oluştur" düğmesi görünür. `canCreateAccount` yanlışsa düğme hiçbir yerde yoktur, yerine nedeni yazar; `/accounts/new` değeri açılışta bir kez sorar ve form yerine nedeni gösterir, gönderilmiş formu kaldırmaz (karar 0017 §8). Hesap sahibine "Yeni proje" düğmesi görünür.
- Adresler: `/`, `/accounts/new`, `/accounts/:id` (karar 0017 §9), `/accounts/:id/projects/new`, `/projects/:id`. Giriş yapmamış kişi `/login?next=…` adresine gider ve girişten sonra istediği sayfaya döner (`next` yalnız aynı sitedeki bir yol olabilir).
- Yönlendirme kitaplığı eklenmez; mevcut küçük yönlendirici desen eşleştirmeyle genişletilir. Kitaplık kararı uygulama kabuğu işine kalır.
- Sözler: firma hesabı için "Firma hesabı" (hiçbir zaman yalnız "firma" denmez; o söz projedeki taraf için kullanılıyor), "Hesap sahibi", "Proje", "Yeni proje", "Projelerim", "Kurulum bekliyor", "Proje kodu", "Saat dilimi".
- Hız hedefleri karar 0009; proje listesi hem sınırdaki sayılarla (1 hesap, 10 proje) hem çok daha büyük bir listeyle (20 hesap, hesap başına 200 proje) ölçülür: sınırlar kişinin açtıklarını bağlar, başka firmaların projelerine davet edilerek gördüklerini bağlamaz.

### 8. İşlem ve geçmiş

Hesap ve proje açma platform işlemleridir; proje içi geçmiş tabloları (`operation`, `record_change`) proje verisi içindir ve bunlar için kullanılmaz. Kimin ne zaman açtığı `created_by` ve `created_at` sütunlarında durur ve bu sütunlar değiştirilemez (karar 0008).

## Gerekçe

- Kapsamın adreste durması, hangi isteğin hangi projeye gittiğini açık ve sınanabilir kılar.
- İşlem düzeyinde `set_config`, bağlantı havuzuyla güvenli olan tek yoldur; tek bir işlevde toplanması, kapsamı atlayan bir sorgu yazmayı güçleştirir.
- Oturum özetiyle çalışan işlevler, 3a'daki dersi uygular: kullanıcı kimliğini parametre alan bir işlev herkes adına çalıştırılabilir.
- İstemcinin ürettiği kimlik, çift gönderimi kalıcı kopya bırakmadan çözer ve iş kuralı düzeyinde ad benzersizliği gerektirmez.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Seçili projeyi oturumda ya da çerezde tutmak | İki sekme birbirini bozar; isteğin kapsamı görünmez olur |
| Kapsamdan önceki işleri de satır kuralıyla yapmak (`app.user_id` ayarı) | `account` ve `app_user` üzerinde uygulama rolüne yetki vermeyi gerektirir |
| Kapsamı bir ara katman olarak yazmak | Çatı, işleyici hatasını içeride yakalar; ara katman hatadan sonra işlemi onaylardı |
| Projeyi boş bir tanımla açmak | Boş tanım doğrulayıcıdan geçmez (zorunlu bölümler); anlamlı ilk tanım paket kurulumuyla yazılır |
| Ayrı `GET /api/accounts` | Proje listesi hesapları zaten döndürür; tek istek yeter |
| Yönlendirme kitaplığı, şimdi | Dört adres için gereksiz; uygulama kabuğuyla birlikte değerlendirilir |

## Bilinen sınırlar

- İşlevlerin içinde satır kuralı koruma sağlamaz (yukarıda "Önemli kural"); güvence testlerdedir.
- Uygulama rolü `project.timezone` sütununu doğrudan güncelleyebilir; saat dilimi yalnız oluşturma sırasında doğrulanır.
- "Proje yok" ile "erişim yok" arasındaki süre farkı mikrosaniye düzeyindedir.
- Oturum, sunucunun oturumu çözmesi ile işlevin çağrılması arasında kapatılırsa yazma 401, erişim 404 alır.
- Kayıt yazan rota hesap satırını kilitlemez (§4): sahipliği o anda kaldırılan ya da firma hesabı o anda askıya alınan kişinin süren tek yazması bitebilir, sonraki istek reddedilir. Rolle yazan üyede bu açık yoktur.
- Oturumun kapanması da proje satırını kilitlemez: çıkış yapan ya da oturumu kapatılan kişinin süren tek yazması bitebilir, sonraki istek 401 alır.
- **Yazma hiç durmazsa üye çıkarma tamamlanmayabilir. (4-4c'de kapandı, 22 Aralık 2026, karar 0018.)** O güne kadarki durum: yazanların `for share` kilitleri birbirini beklemez ve üst üste biner; değiştiren yol arada boşluk bulamazsa 5 saniyede 503 alır, kişi üye kalır, yeniden denemek de yetmeyebilir. Yazanların çıkarılan kişi olması gerekmez. Üye değiştirme, firma hesabından çıkarma ve kurulumun geri alınması aynı durumdadır. Ölçüm (4-4b denetimi, geliştirme makinesi):

  | Yazan bağlantı | Yazma süresi | Yazmalar arası | Üye çıkarma |
  | --- | --- | --- | --- |
  | 1 ya da 2 | 200 ms | yok | 114 ile 137 ms |
  | 4 | 200 ms | yok | 3 deneme, 15 sn: hepsi 503. Kaydırılmış başlangıçla 12 deneme, 60 sn: hepsi 503 |
  | 4 (firma hesabından çıkarma) | 200 ms | yok | 6 deneme, 30 sn: hepsi 503 |
  | 4 | 200 ms | ortalama 50 ms | ikinci denemede, 7,4 sn |
  | 8 | 50 ms | yok | 3,3 sn |
  | 4 | 20 ms | yok | 41 ms |

  Kişi başına tek yazma sınırı bunu çözmezdi: dört ayrı kişi yeter. Karar 0014'ün "Testler" bölümündeki "sürekli yazan kişinin çıkarılması" yarışı artık tam haliyle sınanır.
- **Kilit bekleyen yazmalar ortak havuzu doldurup başka firmaları durdurabilir. (4-4c'de kapandı, karar 0018.)** O güne kadarki durum: her bekleyen yazma 10 bağlantıdan birini en çok 5 saniye tutar; bağlantı bekleyen istek 2 saniyede 503 alır. Ölçüm: kilitli bir projeye 30 yazma gelince başka firmanın 61 okumasından 29'u düştü. Yapay kilit olmadan da olur: firma hesabından çıkarma bir projeyi tutup ötekindeki 4,5 saniyelik yazmayı beklerken ilk projeye gelen 12 yazmadan 4'ü, başka firmanın 33 okumasından 19'u düştü. Sonrasında havuz temizdir.
- Son iki sınır ilk kayıt rotasından (İş 5) önce kapandı: bugün hiçbir üretim rotası `projectLock` istemez, yani kimseyi etkilemediler. Çözüm proje başına sıralı bir danışma kilidi, bağlantı tutmadan bekleyen yazan ve değişikliklere ayrılmış bağlantı payıdır; ölçümler, kalan sınırlar ve vazgeçilen seçenekler karar 0018'dedir. Kalanların en önemlisi: aynı **kaydın** satırını bekleyen yazmalar havuzu yine doldurabilir; İş 5'in ölçütüdür.
- Herkesin firma hesabı açabilmesi, tek firmalı kendi sunucusuna kurulumda istenmeyebilir; bunu kapatan ayar bekleme listesindedir. 21 Aralık'ta pilot dönemde yalnız izin verilen kişilerin açabilmesi karara bağlandı, kod henüz değişmedi; aşağıda "Sonradan karara bağlananlar", 5. madde.
- Hesap ve proje adları sunucuda NFC biçimine getirilir; görünmez birleştiriciler (U+200C, U+200D) ve kenarlardaki ASCII dışı boşluklar korunur, bu yüzden birbirine benzeyen adlar yine olabilir; adlar benzersiz değildir.
- Sınırdaki bir kişinin (1 hesap × 10 proje) liste cevabı geliştirme makinesinde yaklaşık 5 ms sürer (23 Aralık 2026; `canCreateAccount` sorusu içinde). Sınır yalnız kişinin açtıklarını bağlar; başka firmaların projeleri listeye eklenir. Çok daha büyük bir liste (20 hesap × 200 proje) yaklaşık 720 KB'tır ve yaklaşık 30 ms sürer; liste bu boyu aşacak hale gelirse sayfalama gelir.
- Hesabını devredip ayrılan kişi, açtığı hesap sayılmayı sürdürdüğü için yenisini kendisi açamaz; hakkını artıran düzenek henüz yoktur (karar 0017 §8, bekleme listesi).
- Web sayfası bilinmeyen bir durum ya da rol değerini bütün liste için hata sayar; bu yüzden yeni bir durum eklemek önce web'in güncellenmesini gerektirir.

## Sonradan karara bağlananlar

21 Aralık 2026'da proje sahibi firma hesabı üyeliğiyle ilgili üç konuyu karara bağladı. Üçü de İş 3'ün dördüncü parçasında (davet ve üyelik) uygulanır; ayrıntılı tasarım o parçanın karar kaydında yazılır ve kodlanmadan önce denetlenir. Bu parçada (3b) kodda karşılıkları yoktur.

1. **Firma hesabı şirkete aittir.** Kişi şirketten ayrılınca firma hesabındaki üyeliği pasife alınır. Hiçbir satır silinmez; eski kayıtlarda ve onaylarda adı görünmeye devam eder. Bugün `account_member` tablosunda pasife alma sütunu yoktur; dördüncü parça ekler. (3d-1'de uygulandı, 0011 göçü: `active`, `ended_at`, `ended_by` sütunları vardır ve yukarıdaki işlevlerin hepsi yalnız etkin üyeliği sayar. Kişiyi firma hesabından çıkaran işlem 3d-2b ile gelir.) Proje sahibi iki netleştirmeyi ayrıca onayladı:
   - Pasife alınan kişi o firma hesabını ve projelerini göremez, ama kullanıcı hesabı kapanmaz; başka firmalarla çalışıyor olabilir.
   - Firma hesabı üyeliği pasife alınınca o hesabın projelerindeki `project_member` satırları da aynı işlemde pasife alınır. Görünürlük iki ayrı yoldan geldiği için (`app_can_see_project`: hesap sahibi ya da etkin proje üyesi) bu yapılmazsa kişi projeleri görmeye devam ederdi.
   - 3d'ye not (karar 0012 §6): projeye üye ekleyen ya da üyeliği pasife alan işlevler kilit sırasına uyar (önce hesap, sonra proje satırı; yukarıda §4). Yoksa kurulumun geri alınmasındaki "başka etkin üye var mı" denetimi (`in_use`) eşzamanlı bir üye eklemeyle yarışırdı.
2. **Birden fazla hesap sahibi.** Hesap düzeyinde şimdilik yalnız `owner` kullanılır. Bir firma hesabında birden fazla `owner` olabilir (tablo buna bugün de izin verir) ve sahiplik başka bir üyeye verilebilir. Son hesap sahibi kendini çıkaramaz; başkası da onu çıkaramaz ya da pasife alamaz. Bu kural veri tabanı düzeyinde, eşzamanlı iki isteğe karşı da korunur. Ayrı bir "yönetici" rolü şimdilik eklenmez. Tabloda bugün tanımlı öteki iki hesap rolü (`project_manager`, `member`) hiçbir yolda atanmaz; kapsamları aşağıdaki "Açık kalan" maddesinde durur. (3d-1'de uygulandı, 0011 göçü: `app_account_owner_add`, `app_account_owner_remove`; son sahibi işlevler `last_owner` cevabıyla, öteki yazma yollarını `QK014` veren tetikleyici korur; karar 0013 §8.) 3d'ye not (karar 0012, "Bilinen sınırlar"): sahipliği değiştiren işlev önce hesap satırını `for no key update` ile kilitler (§4). Paketleri kuran kişi sonradan sahiplikten çıkarılırsa projedeki yönetici rolü kalır ve sahip olmayan etkin üye sayıldığı için kurulum geri alınamaz; projelerdeki rolünün ne olacağı o işte kararlaştırılır.
3. **Davet projeye yapılır.** Birden çok firmayla çalışan kişi her firma için firma hesabı açmaz; projeye davet edilir. Davet edilen kişi `account_member` satırı almaz, yalnız `project_member` satırı alır; görünürlük kuralı (yukarıda "Karar" bölümü, "1. Kim neyi yapar") bunu bugünden destekler.

Aynı gün proje sahibi kalan konuları da karara bağladı; koordinatörün önerilerini kabul etti, iki konuda kendi kararını yazdı ve proje sınırı için 10'u seçti. Aşağıdaki dört madde bu kaydı ilgilendirir; parantez içindeki sayı `docs/acik-kararlar.md` içindeki karar numarasıdır. 4. madde 22 Aralık 2026'da koda geçti; ötekilerin bugün kodda karşılığı yoktur.

4. **Sayı sınırları (17; 18'in sınır kısmı).** **Kişi başına firma hesabı 50. kararla 1 oldu** (0025 göçü, karar 0017 §8, parça 2-1): `app_account_create` 0011 göçündeki gövdesiyle yeniden tanımlandı, sayı `app_account_cap` işlevine taşındı; aşağıdaki kurallar aynen geçerlidir. Bu maddenin ilk hali: Kişi başına en çok 3 firma hesabı, firma hesabı başına en çok 10 proje; herkes için aynı, kötüye kullanım freni. Kişi ya da hesap başına istekle artırma kurulmaz (bekleme listesi): 3. maddeden sonra çok firmayla çalışan kişi her firma için hesap açmaz. **Uygulandı (22 Aralık 2026, 0010 göçü):** `app_account_create` ve `app_project_create` 0008'deki gövdeleriyle, yalnız sayıları değişerek yeniden tanımlandı; sayılar yine SQL içinde sabittir. **Sınırın üstünde kalmış satırlar:** sınır yalnız yeni bir satır açılırken okunur. Elinde daha fazlası olan kişi ya da firma hesabı hiçbir şey kaybetmez: hesaplar ve projeler görünür ve kullanılır, aynı kimlikle tekrar istek yine `replayed` alır; sayı sınırın altına inene kadar yalnız yenisi açılamaz. Bugün hesap ve proje silinmediği ve durumu ne olursa olsun her satır sayıldığı için sayı kendiliğinden inmez. İleride fiyat paketleri gelince sınır sabit sayı olmaktan çıkar ve firma hesabının paketinden okunur; kesinleşen tek sayı ücretsiz pakette 1 firma hesabı ve 2 proje, öteki sayılar Faz 3'ten önce belirlenir. Kişi başına firma hesabı sınırı kişiye, paket ise firma hesabına bağlı olduğu için ilki paketten nasıl okunacak, o tasarımda çözülür. O güne kadar bu maddedeki sınırlar herkes için geçerlidir.
5. **Firma hesabını kim açar (19).** Pilot dönemde yalnız proje sahibinin izin verdiği kişiler firma hesabı açar; ürün oturunca serbest açma ve ücretsiz deneme gelir. Bu, "1. Kim neyi yapar" içindeki "giriş yapmış her kişi bir firma hesabı açabilir" kuralını değiştirir. Bugün `app_account_create` oturumu geçerli her kullanıcıya hesap açtırır. İznin tutulma biçimi tasarlanmadı; güvenliği etkilediği için kodlanmadan önce karar kaydı taslağı olarak yazılır ve tarafsız denetimden geçer; ilk gerçek kullanıcılardan önce.
6. **Dış katılımcı (20).** Ayrı bir misafir türü yoktur; dış katılımcı projeye davet edilir (3. madde) ve paketteki dış taraf rollerinden birini alır. Saha kararı: üçüncü taraf muayene rolü öteki tarafların kayıtlarını görmez, yalnız kendisine atanan işleri görür. Bugün `packages/core/package.json` içindeki `third_party` rolü `party_scope: "all"` taşır ve `schema/definition.schema.json` `party_scope` için yalnız `own` ve `all` değerlerini tanır; "atanan işler" kapsamı yoktur. Kapsam İş 4'te (yetki katmanı) tasarlanır; şema, `docs/03-tanim-semasi.md` ve paket aynı işte birlikte değişir (CLAUDE.md kural 2). "Atanan iş"in neyle belirleneceği proje sahibine sorulacak bir saha sorusudur ve açıktır.
7. **Hesap türü (23).** Şimdilik tek tür firma hesabı; TC kimlik numarası toplanmaz. Unvan ve vergi numarası da ödeme sağlayıcısı seçilene kadar toplanmaz (22). Bireysel ve kurumsal ayrımı Faz 3'te fiyat paketi olarak ele alınır. O gün TC kimlik numarası toplanacaksa kişisel veridir (KVKK): ne için toplandığı, kimin görebileceği, ne kadar saklanacağı ve kayıt anında mı yoksa ilk ücretli faturada mı isteneceği belirlenir; saklanırsa şifrelenmiş ve yalnız fatura işleminin okuyabildiği bir yerde tutulması önerilir.

## Açık kalan

- `project_manager` hesap rolünün kapsamı (hesap geneli mi, proje bazında mı): İş 4.
- Hesap ekranları (üyeler, hesap rolleri) kendi tasarımıyla gelir.
- Üçüncü taraf muayene rolünün "yalnız kendisine atanan işler" kapsamı ve "atanan iş"in neyle belirleneceği: İş 4 (yukarıda "Sonradan karara bağlananlar", 6. madde).
