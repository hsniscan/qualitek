# Faz 1 iş listesi: motor çekirdeği

Faz 1'in teslimi: boş bir projede boru paketi yüklenir, weld log tablosu Excel gibi doldurulur ve düzenlenir, her değişiklik geçmişe yazılır ve geri alınabilir, veri Excel'e alınıp Excel'den yüklenir.

Geçiş ölçütü: uydurma 5.000 satırlık bir weld log dosyası, NDT sonuç sütunlarıyla birlikte, kayıpsız yüklenir (karar 0034; NDT sonuçları 31 Aralık 2026'ya kadar kapsam dışındaydı), tabloda toplu düzenlenir, bir toplu işlem geri alınır ve sonuç Excel'e aktarılır.

Faz 1'de **yok**: iş akışları ve onaylar, kurallar, göstergeler ve panolar, belge şablonları, yapay zekâ, bakiye, 3D. Bunlar sonraki fazlardır; tabloları ve şemadaki yerleri hazır olsa da kodlanmaz.

İşler sırayla yapılır. Her işin başında ilgili doküman bölümü okunur.

---

## İş 0: Depo iskeleti

Oku: `CLAUDE.md`.

- Tek depoda çalışma alanları: `apps/web`, `apps/api`, `libs/definition`, `libs/engine`, `db/migrations`.
- Docker Compose ile PostgreSQL; tek komutla yerel kurulum.
- Biçimlendirme, tip denetimi, test çalıştırıcı ve bunları koşan sürekli tümleştirme iş akışı.

Kabul:
- [ ] Temiz bir makinede belgelenmiş üç komutla uygulama açılır ve boş bir "çalışıyor" sayfası görünür.
- [ ] Test komutu çalışır ve en az bir örnek test geçer.
- [ ] `README.md` kurulumu ve komutları anlatır.

## İş 1: Tanım paketi

Oku: `docs/03-tanim-semasi.md`, `docs/kararlar/0002-modul-ve-paket-modeli.md`, `docs/kararlar/0003-tablo-ve-durum-gosterimi.md`, `docs/06-paket-yazimi-notlari.md`, `schema/definition.schema.json`, `schema/package.schema.json`.

- Şemadan TypeScript tipleri üretilir; proje tanımı şeması ve paket şeması birlikte.
- Doğrulayıcı TypeScript'e taşınır: şema denetimi ve çapraz atıf denetimleri. Python sürümü başvuru olarak kalır.
- Karar 0002'nin denetimleri TypeScript'e taşınır: sahiplik (her parçada geçerli bir `module`), atıf kuralı (modülün `requires` listesi ve paketin `requires` yönü), paket bağımlılığı (gereken paket var, döngü yok) ve kimlik çakışması.
- Karar 0003'ün denetimleri TypeScript'e taşınır: `frozen` öğeleri görünümün sütunlarındadır; `summary` alanları grubun alanlarıdır; adımın `form` görünümü iş akışıyla aynı modüldedir; tanımda motorun eklediği adım alanlarıyla (`<adım>_submitted_by` ve diğer üçü) aynı adla alan yoktur.
- Birleştirme (`compose`) TypeScript'e taşınır: proje iskeletini ve paketleri okur, `extend_record_types` ve `extend_roles` uygulanmış tek düz proje tanımı üretir; görünümlere eklenen alanlar görünümün `extensions` listesine yazılır.
- Tanım şeması dokümanındaki "Değiştirilecek bir yapı" kararı uygulanır: NDT ilişkisi yalnız talep ve raporda durur, kaynaktaki yöntem alanları toplanan değere döner. Şema, paket ve doküman birlikte güncellenir.
- `count_distinct` toplamı şemaya eklenir.
- Yama uygulayıcı: bir tanıma yama uygular, sonucu doğrular, etki özetini döndürür.

Kabul:
- [x] `core`, `welding` ve `piping` paketlerinden birleştirilen örnek proje tanımı TypeScript doğrulayıcısından hatasız geçer.
- [x] TypeScript `compose` ile `tools/compose.py` aynı iskelet ve paketlerden aynı proje tanımını üretir.
- [x] Sahiplik, atıf kuralı, paket bağımlılığı ve kimlik çakışması denetimlerinin her biri için onu bozan bir tanımla birim testi vardır ve yakalanır.
- [x] Karar 0003'ün dört denetiminin (`frozen`, `summary`, adım formunun modülü, motor alanıyla ad çakışması) her biri için onu bozan bir tanımla birim testi vardır ve yakalanır.
- [x] `tools/break_tests.py` içindeki her bozma testi birim testi olarak vardır ve yakalanır.
- [x] Python ve TypeScript doğrulayıcıları bu bozuk tanımların hepsinde aynı sonucu verir.
- [x] Doğrulayıcının bilinen üç sınırı kapanmıştır: koşul değerlerinin tipi, rolün modüle erişimi, onaylayabilecek ikinci kişinin varlığı.
- [x] Geçersiz bir yama uygulanmaz ve nedeni okunur biçimde döner.

## İş 2: Veri tabanı ve yalıtım

Oku: `docs/04-veri-tabani-semasi.md`.

- Platform, tanım, kayıt, iş akışı ve geçmiş gruplarındaki tablolar için göç dosyaları. Diğer gruplar ilgili fazda eklenir.
- Proje verisi taşıyan her tabloda satır düzeyi güvenlik; uygulama kullanıcısı tablo sahibi değildir.
- `record_change` üzerinde güncelleme ve silmeyi engelleyen kısıt.
- Hız denemesinin sonucuna göre genel JSON dizini kurulmaz; yalnız temel dizinler kurulur. Alan bazında dizin üretimi İş 6'dadır.

Kabul:
- [x] Yalıtım testi şemadaki tabloları kendisi listeler ve her biri için sınar: iki hesap, iki proje; B oturumu A'nın satırını okuyamaz, yazamaz, sayamaz. Kuralı olmayan bir tablo testi düşürür.
- [x] Proje kimliği ayarlanmamış oturumda sorgu veri döndürmez.
- [x] `record_change` satırı güncellenemez ve silinemez.
- [x] Göçler boş veri tabanında baştan sona, sonra tekrar çalıştırıldığında hatasız geçer.

## İş 3: Kimlik, hesap ve proje

Oku: `docs/01-mimari.md` (hesap, proje ve yetki modeli), `docs/04-veri-tabani-semasi.md` (platform tabloları).

- E-posta ve parolayla kayıt ve giriş; parola güvenli özetle saklanır; oturum çerezi.
- Hesap oluşturma, proje oluşturma, projeye davet.
- Proje oluşturulurken kurulacak hazır paketler seçilir. Kurulum tek bir tanım yamasıdır: `requires` ve kimlik çakışması denetlenir, paketlerin parçaları proje iskeletine eklenir, `project.packages` yazılır, sonuç doğrulanır ve `definition_version` olarak kaydedilir.
- Proje seçimi: her istek oturumun hesap ve proje kimliğini veri tabanı oturumuna yazar.
- Kapı (İş 2'den, karar 0008): uygulama rolünün `account` ve `app_user` üzerinde hiçbir yetkisi yok. Bu iş erişimi yalnız dar yollarla açar (satır kuralı ya da `SECURITY DEFINER` işlev), her biri için yalıtım testi ekler; `mfa_secret` uygulama rolünün doğrudan erişimine kapalı kalır.

İş 3 dört parçada teslim edilir (3a kayıt ve giriş, 3b hesap, proje ve kapsam, 3c paket kurulumu, 3d davet); bölünme ve sıra `docs/kararlar/0011-hesap-proje-ve-kapsam.md` içindedir.

Kabul:
- [x] İki kullanıcı, iki hesap, üç proje oluşturulur; her kullanıcı yalnız üyesi olduğu ya da sahibi olduğu hesaptaki projeleri görür.
- [x] `core`, `welding` ve `piping` paketleriyle açılan projenin tanımı doğrulayıcıdan geçer ve `project.packages` üç paketi sürümüyle listeler.
- [x] Paket kurulumu tek yama olarak yazılır ve tek adımda geri alınır.
- [x] Gerektirdiği paket seçilmeden kurulmak istenen paket (örneğin `core` olmadan `piping`) reddedilir ve nedeni söylenir.
- [x] Projede zaten bulunan bir kimliği taşıyan paket kurulmaz ve çakışan kimlik söylenir. (3c'de aynı kurulumdaki paketler arasında sınandı; kurulu projeye paket eklemede yeniden sınanır.)
- [x] Parola düz metin olarak hiçbir yerde saklanmaz ve günlüklere yazılmaz.
- [x] Hesap sahibi bir kişiyi davet eder; kullanıcı hesabı olmayan kişi bağlantıyla kaydolur, kabul eder ve yalnız o projeyi görür.
- [x] Kullanılmış, geri çekilmiş, süresi dolmuş ya da başka e-postaya ait davet bağlantısı üyelik vermez ve nedeni söylenir.
- [x] Firma hesabından çıkarılan kişi o hesabın hiçbir projesine giremez; başka hesaptaki projeleri etkilenmez; hiçbir satır silinmez.
- [x] Son hesap sahibi hiçbir yoldan çıkarılamaz.

## İş 4: Yetki katmanı ve rol yönetimi

Oku: `docs/03-tanim-semasi.md` (roller ve yetkiler).

- Tanımdaki rolleri okuyan tek yetki katmanı: modül, kayıt türü (altı eylem), alan (gizli, salt okunur), firma kapsamı.
- Rol yönetimi ekranı: rol oluştur, kopyala, yeniden adlandır, kaldır; yetkileri tek tek aç ve kapat. Her değişiklik bir tanım yamasıdır.
- Korumalar: içinde kullanıcı olan rol kaldırılırken kullanıcıların taşınacağı rol sorulur; proje tanımını düzenleyebilecek kimse kalmıyorsa değişiklik uygulanmaz.
- Üçüncü taraf muayene rolünün yalnız kendisine atanan işleri görmesi (`docs/acik-kararlar.md`, 20. karar) bu işte tasarlanır. Bugün rol bütün tarafların kayıtlarını görür ve şema "atanan işler" diye bir firma kapsamı tanımaz; şema, paket ve doküman birlikte değişir. İş kendiliğinden atanmış sayılmaz; projenin yetkili kalite ekibi açıkça atar (açık kararlar 38 ve 39; tasarım karar 0014 §7).
- Proje sahibinin 22 Aralık 2026 kararları (açık kararlar 40 ile 46): WPS ve PQR'ın sahibi, izometride imalat ve montaj taşeronu, NDT firmasının göreceği alanlar, taşeronun NDT raporu, sahibin tarafı. 23 Aralık 2026 cevapları (61 ile 67, 69) da paketlere girer. İki parçadır, tasarımı karar 0020'dedir: 4-1b (yetki, WPS ve PQR anahtarı, çizimsiz izometri) ve 4-1c (flanşlı ve dişli bağlantılar, tork). İkisi de İş 5'in tekil okuma parçasından (5-3a) önce ana koda girmelidir; İş 5'in parçaları onları beklemez.
- Davet ve üyelik işinin (karar 0013) bu işe bıraktıkları:
  1. Bir rolün yönetim yetkisini (`definition`, `manage_users`, `ai_spend`) artıran ya da yeni yönetim yetkili rol ekleyen yamayı yalnız hesap sahibi uygular. Yoksa proje yöneticisi, veremediği yetkiyi bir role ekleyerek verebilir.
  2. "Tanımı düzenleyebilecek kimse kalmıyorsa" koruması üye çıkarmayı, rol değiştirmeyi ve firma hesabından çıkarmayı da kapsar.
  3. Bir rolü kaldıran yama, aynı işlemde o rolü taşıyan üyelikleri (pasif olanlar dahil) ve kapanmamış davetleri de temizler. Yoksa rol aynı adla geri gelince eski satır kendiliğinden yetki kazanır.
  4. Geçmiş ekranında `membership` satırları kişi listesinin görme kuralına bağlanır; geçmiş `created_at` yerine `id` ile sıralanır.
  5. `app_people_level` ve `app_role_check` tek yetki katmanına bağlanır.
  6. Onay satırı, onaylayanın o andaki rolünü ve tarafını taşır; aynı kişi bir kaydın iki ayrı tarafa ait adımlarını onaylayamaz.
- **4-4c Yazma sırasında çıkarma ve bekleyen yazma sınırı.** 4-4b'nin denetiminde ölçülen iki sınır (karar 0011, "Bilinen sınırlar") ilk kayıt rotasından (İş 5) önce kapanır: aralıksız yazma sürerken üye çıkarma tamamlanamıyor, kilit bekleyen yazmalar da ortak bağlantı havuzunu doldurup başka firmaları durduruyor. Çözüm karar 0018'dedir: proje başına sıralı danışma kilidi, bağlantı tutmadan bekleyen yazan, değişikliklere ayrılmış bağlantı payı.

Kabul:
- [ ] Taşeron rolündeki kullanıcı başka firmanın kaydını listede, tekil okumada, aramada ve dışa aktarmada göremez.
- [ ] Gizli alan yanıtta hiç yer almaz; salt okunur alana yazma reddedilir.
- [x] Rol değişikliği yeni tanım sürümü oluşturur ve geri alınabilir. (Sunucu 4-6, "Roller" ekranı 4-7; `e2e/tests/roles.spec.ts`)
- [x] Yetki denetimi olmayan bir uç nokta eklendiğinde bunu yakalayan bir test vardır. (4-4a; `apps/api/src/projects/access/route-table.test.ts`)
- [x] Proje yöneticisi, bir role yönetim yetkisi ekleyen yamayı uygulayamaz; hesap sahibi uygular. (4-5b ve 4-6; `apps/api/src/projects/roles/rights.db.test.ts`, `db/tests/role-change-rights.test.ts`)
- [x] Kaldırılıp aynı adla geri gelen rol, eski üyeye ya da eski davete yetki vermez. (4-5b ve 4-6; `apps/api/src/projects/roles/people.db.test.ts`, `db/tests/role-change-cleanup.test.ts`)
- [x] (4-1b) Hazır rollerin gördükleri, karar 0020'deki elle yazılmış tablolarla birebir aynıdır; dar kapsamlı her rolün kapsamı tanımlıdır. (`libs/engine/tests/ready-roles.test.ts`, `ready-roles-menu.test.ts`, `tests/db/packages-random.db.test.ts`)
- [x] (4-1b; `libs/engine/tests/db/packages-opened.db.test.ts`) Karışık NDT raporunda taşeron dosya alanını görür, öteki taşeronun kaynak ve sonuç kaydını hiçbir cevapta görmez; kendi kaynağı olmayan rapor 404'tür. Muayene firması ve test paketinin sahibi için aynı sınır karar 0020 §5 ve §6'daki gibi sınanır.
- [x] (4-1b; tanım ve anahtar: `libs/engine/tests/ready-packages.test.ts`) Aynı numaralı iki WPS iki firmada açılabilir ve görünen adları firmayı taşır; aynı firmada açılamaz. (Kayıt açma İş 5'te gelir; bu parçada tanım ve anahtar kuralı sınanır.)
- [x] (4-1b; `libs/engine/tests/step.test.ts`, `ready-roles.test.ts`) Dar rolün adım hakkı `checkStep` ile yalnız kendi işi olan kayıttadır; bağdan okunan kayıtta reddedilir. Görevli dar rolün yalnız okuyabildiği akışların elle listesi paketlerden hesaplananla aynıdır (karar 0020 §7).
- [ ] (4-1c) Flanşlı ve dişli satırlar hiçbir kaynak ve inç-dia sayımına girmez; fit-up listesinde görünmezler; tork alanları yalnız flanşta çıkar.
- [ ] (4-1c; karar 0022) Bir kaynağın bir yöntemdeki hataları ayrı ayrı öğelerdir (74. karar): tip, boy ve yer; UT ve PAUT'ta ayrıca yükseklik ve derinlik. Tablodaki değer bütün hataların toplam tamir boyudur.
- [ ] (4-1c; tasarımı karar 0022) Bir kayıttan yeni kayıt türeten işlem tanımda yazılabilir (75 ile 82, 85, 86 ve 91. kararlar); motorda kayıt türü adı geçmez. İşlemin birden çok adlı türü olabilir; her türün numara soneki, kopyalanan ve boş gelen alanları, sayıma katılıp katılmadığı ve aslına etkisi tanımdadır. Şema eklentisi ister, iki doğrulayıcı ve `docs/03` ile birlikte gelir. Hazır pakette tamir (R), kesme (C) ve yeniden kaynak (RW) satırlarını o tanımlar; tamir satırı hiçbir kaynak ve inç-dia sayımına girmez. Kesme ya da yeniden kaynak açılınca eski kaynak "kesildi" olur ve bitmiş sayılmaz; bağlantının adedi hep bir kalır.
- [ ] (4-1c; karar 0022) Türetme hakkı roldeki ayarlanabilir bir yetkidir: hazır rollerde kalite ve kaynak mühendisindedir, "Roller" ekranından başka role, taşerona da verilebilir. İki tamirden sonra kesme önerilir; sayı proje ayarıdır, seçim kişinindir.
- [x] (4-4c, İş 5'ten önce) Dört ayrı kişi aralıksız yazarken (her yazma 200 ms) üye çıkarma en çok 3 denemede ve 15 saniyede biter.
- [x] (4-4c, İş 5'ten önce) Kilitli projeye gelen yazmalar başka firmanın okumalarını düşürmez.
- [x] (4-4c) Aynı projede üç değişiklik durmadan sürerken yazma girer; bir projede yığılan değişiklikler başka firmanın değişikliğini bekletmez (karar 0018; kalan sınır orada, "Sonuçları").
- [x] (4-4c) Bir kişi istek yağdırarak başkasının değişikliğini reddettiremez; çıkarılmak istenen kişi kendi çıkarılmasını durduramaz.

## 2. aşamanın ekranları: seçim sayfası ve proje kabuğu

Oku: `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md`. İş 4 ile iç içe yürür ve İş 5'ten önce biter; "Roller" ekranını (4-7) beklemez. Kabul ölçütleri karar 0017'nin "Kabul ölçütleri" bölümündedir ve burada yinelenmez; parça, kendisine düşen ölçütler geçince biter.

- [x] **2-1 Bir firma hesabı:** sınır 1, `canCreateAccount`, ileti (karar 0017 §8). Sıkı denetim, göç var. Kodlandı (23 Aralık 2026, göç `0025_one_account_per_user.sql`); tarafsız denetimden geçti.
- [x] **2-2 Menünün verisi:** `GET /api/projects/:projectId` içinde `menu` (§6). Sıkı denetim. Ekranı 2-4'te gelir; hız ve rol tablosu karar 0017'de, "2-2'nin notları".
- [x] **2-3 Seçim sayfası ve firma hesabı sayfası** (§3, §9). Kodlandı (23 Aralık 2026); süreler ve deneme senaryosu karar 0017'de.
- [x] **2-4 Proje kabuğu:** menü, proje ve iş kolu değiştirici, telefon paneli, modül sayfası, proje ayarları (§2, §5, §7, §11). Kodlandı (23 Aralık 2026), tarafsız denetimden geçti; süreler ve deneme senaryosu karar 0017'de.
- [x] **2-5 İlk giriş ve davet yolları:** iki yol, bağlantıyı yapıştırma, `/people/invite` (§4, §10). Kodlandı (23 Aralık 2026); tarafsız denetimi bekliyor, anahtara dokunan bölümü sıkı denetlenir. Deneme senaryosu karar 0017'de.

## Silme, deneme projesi ve firma hesabını kapatma

Oku: `docs/kararlar/0026-silme-ve-deneme-projesi.md`. Kabul ölçütleri oradadır ve burada yinelenmez.

- [ ] **S-1 Çöp kutusu:** hesap sahibi projeyi siler, 30 gün içinde geri açar. Sıkı denetim, göç var. Kodlandı (23 Aralık 2026, göç `0028_project_trash.sql`); tarafsız denetimi bekliyor.
- [x] **S-2 Firma hesabını kapatma** ve 30 gün içinde geri dönme (karar 0026 §6): S-2a veri tabanı ve sunucu (göç `0039_account_close.sql`), S-2b ekran. Kodlandı (30 Aralık 2026); denetimleri yapıldı.
- [x] **S-3 Örnek veri** (`packages/_samples/weld_log.json`, 3.000 kaynak); `scripts/demo-records.ts` onu okur. Kodlandı (30 Aralık 2026); ekranda görünen bir şey getirmez, düğmesi S-4 iledir.
- [x] **S-4 Deneme projesi** ve "Baştan başlat" (kararlar 173-176; tasarımı karar 0026 §4.1 ve §5): S-4a işaret ve sınır (göç), S-4b açma rotası, S-4c yalnız deneme projesini kalıcı silen iş (göç; en sıkı denetim), S-4d ekran. S-4c birleşmeden ekran ana dala girmez. **S-4a kodlandı** (30 Aralık 2026, göç `0037_demo_project.sql`). **S-4b kodlandı** (30 Aralık 2026, `apps/api/src/demo/`). **S-4c kodlandı** (30 Aralık 2026, göç `0038_demo_project_purge.sql`). **S-4d kodlandı** (30 Aralık 2026, `apps/web/src/projects/use-demo.ts`). Dört parçanın denetimi yapıldı.
- [ ] **S-5 Kalıcı silme:** ayrı tasarım denetimi ister. Üretimdeki ilk silmeden sonra 30 gün içinde yetişmelidir. `CLAUDE.md` 4. kuralının istisnası S-4c ile yazılır, bu parça onu olağan projeye genişletir.

## İş 5: Kayıt çekirdeği

Oku: `docs/03-tanim-semasi.md` (kayıt türleri ve alanlar, bağlantılar), `docs/04-veri-tabani-semasi.md` (kayıt tabloları, geçmiş).

- Genel kayıt uç noktaları: oluştur, oku, güncelle, sil (işaretle), geri getir.
- Alan tiplerine göre denetim: metin, sayı, tarih, evet/hayır, seçim, bağlantı, kullanıcı, firma, dosya, otomatik numara. Hesaplanan ve toplanan değerler Faz 2'dedir; tanımda varsa yok sayılmaz, boş gösterilir.
- Motorun her muayene akışı adımı için eklediği dört alan (`<adım>_submitted_by`, `<adım>_submitted_at`, `<adım>_approved_by`, `<adım>_approved_at`) salt okunurdur. Değerlerini iş akışları çalışınca Faz 2'de alırlar; Faz 1'de vardırlar ve hesaplanan alanlar gibi boş gösterilirler.
- Anahtar hesabı, benzersizlik, anahtar değişince eski anahtarın saklanması.
- Bağlantılar ayrı tabloda, ek alanlarıyla; bağlı kayıt silinemez.
- Eşzamanlı düzenleme denetimi (`version`).
- Her yazma bir işlem ve alan değişikliği satırları üretir; işlem geri alınabilir.
- Toplu yama uç noktası: tek istekte çok kayıt, tek işlem.
- Geçmiş satırı (`record_change`), kaydın bu işlemde açıldığını ve değeri kişinin mi motorun mu yazdığını da taşır. Geçmiş sonradan değiştirilemediği için ilk kayıt yazılmadan önce eklenmelidir; kişinin kendi açtığı satırı geri alabilmesi buna bakar (karar 0014).

Kabul:
- [ ] Tanımda olmayan alan ya da yanlış tipte değer reddedilir ve hangi alan olduğu söylenir.
- [ ] Bağ değeri katı biçimde okunur: bilinmeyen anahtar ve nesne olmayan `through` reddedilir. Yetki denetimi ek alanları yalnız `through` içinde arar; başka yere yazılmış ek alan sessizce geçmemelidir (karar 0014 §10).
- [ ] Anahtarı değişen kaynağa bağlı kayıtlar bağlı kalır; eski anahtarla arama kaydı bulur.
- [ ] 1.000 kayıtlık toplu yama tek işlem olarak yazılır ve tek çağrıyla geri alınır; arada başka biri tarafından değiştirilmiş alanlar geri almada atlanır ve listelenir.
- [ ] İki kullanıcı aynı kaydı aynı sürümden değiştirirse ikincisi reddedilir.
- [ ] Silinen kayıt çöp kutusunda görünür ve geri getirilebilir.
- [ ] Motorun eklediği adım alanlarına kayıt uç noktasından, toplu yamadan ya da içe aktarmadan yazma reddedilir.
- [ ] Kayıt yazan yol, proje tablosuna yazma kuralına uyar (karar 0011 §4: proje satırı kilitlenir, doğrulama ve `definition_version_id` kilit altında okunan sürümle yapılır); kurulumun geri alınması ve yeniden kurulumla yarışı kendi testiyle sınanır.
- [ ] Bir kişinin aynı anda en çok bir paket kurulumu ya da geri alma isteği işlenir, fazlası beklemeden reddedilir: kayıt yazanlar proje satırını tutarken bekleyen istekler ortak bağlantı havuzunu dolduramaz (karar 0012, "Bilinen sınırlar").
- [ ] Bir kaydın satırı kilitliyken o kayda gelen yazmalar bağlantı tutarak uzun beklemez ve başka firmanın okumalarını düşürmez: kısa `lock_timeout` ya da `nowait`, geri al, projenin sırasını bekleyen yazanla aynı bekleyiciyle yeniden dene (`db/src/project-turn.ts`). Kilitlenecek küme büyüyünce baştan başlama kuralı da aynı bekleyiciyi kullanır (karar 0018, "Sonuçları": bugün 30 yazma başka firmanın 60 okumasından 28'ini düşürüyor).
- [ ] 1.000 kayıtlık toplu yama ve geri alınması süresiyle ölçülür: 5 saniyeye yaklaşan işlem, o projedeki üye değişikliğini düşürür ve yeni yazmaları bekletir (karar 0018). Değişiklikler durmadan sürerken yazmanın süresine de bakılır: 700 ms'lik sekiz yazanla en çok 5,1 saniye ölçüldü.
- [ ] Saniyeler süren yazma gelirse: üç ayrı projede uzun yazma beklenirken başka firmanın değişikliği 503 alabiliyor (karar 0018, "Sonuçları"). Boşalan yer, en uzun süredir hizmet almamış **anahtara** da göre verilir (`change-slots.ts` içinde kişi için bugün yapılan seçim) ve aynı ölçümle sınanır.
- [ ] Çok kayda dokunan iki işlem (toplu yama, yükleme, geri alma) aynı anda ve ters sırayla çalışınca kilitlenmez: var olan kayıtlar kimlik, yeni kayıtlar tür ve anahtar sırasıyla ele alınır; kilitten sonra küme büyürse işlem baştan başlar (karar 0014 §11, "Kayıt satırları").
- [x] (ilk kayıt rotasından önce) İşlem listesi yalnız en az bir **görünen alanı** ya da **görünen bağı** değişen işlemi sayar; kayıt sayısı da bu kayıtlardandır. Atama satırı (`@assigned_party`) ne alan ne bağdır: `assignmentFilter` ile sorulur, yani firma, aynı işin rakibine de atandığını işlem listesinden öğrenemez, atayan kişi ise işlemini görür. Sınama: yalnız gizli bir alanı değiştiren işlem, o alan kendisine kapalı olan kişinin listesinde yoktur; aynı işlemde görünen bir alan da değiştiyse vardır (karar 0014, "Bilinen sınırlar").
- [x] (ilk kayıt rotasından önce) İşlem listesi dar role `actorId` değerini ham vermez: başka firmanın kişisi "başka firmadan bir kişi" olur, kimliği cevapta hiçbir biçimde bulunmaz (karar 0014 §9, "Kişi adı").
- [ ] İşlem listesinin rotası `node bench/access/run.ts` ile yeniden ölçülür: karar 0014 §8'de sınırı aşan üç sorgu (30.000 atamada `welders[0]` sıralaması, iki izinli kişinin ve hiçbir işlemi göremeyen 15.000 kayıtlı kişinin işlem listesi) ya sınırın altına iner ya da nedeni karara yazılır.
- [ ] İş atama ve bitirme, tek kayıtta ve toplu: `checkAssign` ve `checkEndAssignment` ile sorulur, `@assigned_party` geçmiş satırı yazar, tek çağrıyla geri alınır; atama listesi ve geçmişteki satır `assignmentFilter` ile süzülür. İşi geri alınan firmanın o sırada kilit bekleyen yazması reddedilir (karar 0014 §7, "4-3b'nin yazdığı"). Aynı kaydı aynı firmaya aynı anda iki kişi atarsa ikincisi `23505` alır; ekrana "zaten atanmış" diye çıkar.
- [ ] Kayıt silen işlem, o kaydı silinmişken de görebilen kişinin (`delete` yetkisi ve kapsamı olan) işlem listesinde görünür ve oradan geri alınır; yetkisi olmayanın listesinde görünmez. Bugün kimsede görünmez (karar 0014, "Bilinen sınırlar").

## İş 6: Tablo ekranı

Oku: `docs/03-tanim-semasi.md` (görünümler ve toplu düzenleme), ekran taslakları ("Weld Log tablosu").

- Tanımdaki `grid` görünümünden üretilen tablo: sütunlar, dondurulmuş sütunlar, süzgeçler, kayıtlı süzgeçler, sıralama. Süzme ve sıralama sunucuda; yalnız görünen satırlar çizilir.
- Görünümde süzgeç ya da sıralama olarak kullanılan alanlar için dizinlerin arka planda üretilmesi.
- Süzgeç dizinlerinin satır güvenliği açıkken gerçekten kullanıldığı `EXPLAIN` ile sınanır: bugünkü ifade dizinleri yalnız sıralamada kullanılıyor. Ölçüm ve seçenekler `docs/04-veri-tabani-semasi.md`, "Hız".
- Toplu düzenleme davranışlarının tamamı.
- Hangi görünümün kişiye sunulacağını menüyle aynı işlev söyler (karar 0017 §6); ikinci bir süzgeç yazılmaz. Adım olaylarını listeleyen tablo (`step_event`; hazır pakette "Reddedilen muayeneler") kayıt tablosu değildir, Faz 2'ye kalır.
- Kalıcı süzgeci iş akışının durum alanına bakan tablo, durumlar Faz 2'de dolacağı için boş açılabilir. O tabloda "henüz kayıt yok" yerine nedeni yazar: "Bu liste muayene adımlarıyla dolar; adımlar henüz programda yok."

Uçtan uca testler gerçek tarayıcıda koşan takıma eklenir (`e2e/`, `pnpm test:e2e`; kurallar `docs/kararlar/0016-tarayici-testleri.md`).

Kabul (her biri otomatik uçtan uca testle):
- [ ] Hücrede düzenleme; Enter aşağı, Tab sağa geçer.
- [ ] Fareyle ve Shift ile hücre aralığı seçimi; tüm satır ve tüm sütun seçimi.
- [ ] Ctrl+D aşağı, Ctrl+R sağa doldurur; köşeden sürükleyerek doldurma; ardışık numaralar artar (W01, W02, W03).
- [ ] Excel'den kopyalanan çok hücreli blok yapıştırılır; tablodan Excel'e kopyalanır.
- [x] (6-5a, karar 0027) Kişi Excel'inin nasıl okunduğunu görür: sütunları eşler, tarih, sayı ve boş hücre soruları bir kez sorulur, önizleme çıkar. Hiçbir şey yazılmaz; gerçek Excel'le denemesi proje sahibindedir.
- [x] (6-3d-1) Tablonun altında yeni kayıt satırı: elli kaynak yalnız klavyeyle peş peşe girilir; izometrisi, çapı ve firması önceki satırdan gelir, numara bir artar; eksik ya da numarası dolu satır kaydolmaz ve kaybolmaz (karar 0024, "6-3d-1'in notları").
- [x] (6-3d-2, karar 0024 §10; ölçütleri §10.10) Sırasıyla:
  - [x] a: Zorunlu alanı sütunlarda olmayan tabloya da satır yazılır: eksik alan, kaydı açabilen kişide sütun olarak gelir (bugün Qualifications, Certificate date; karar 0024, "6-3d-2a'nın notları").
  - [x] d: paketin yeni sürümü (`piping` 1.5.2); kalite mühendisi izometri ve spool açar, değiştiremez.
  - [x] b1: sunucu tarafı: hangi hücreden kayıt açılabildiği (`opens`) ve olmayan numaranın benzeri (`near`); ekranda henüz bir şey değişmez.
  - [x] b2: olmayan izometri ve spool, yazmayı kesmeden tek soruyla açılır; bekleyen bütün satırlar ona bağlanır. Aynı numaranın başka yazılışında uyarır (karar 0024 §10.13).
  - [x] c: telefonda yeni kayıt sayfası; geri tuşu yazılanı silmez, çift dokunuş tek kayıt açar (karar 0024 §10.14; gerçek telefonda denenmedi).
- [x] (137. karar) Yeni kaynakta Area ve Line izometriden gelir, eğik yazıyla; kişinin yazdığı kalır, izometri değişince yazmadığı değişir, değer gelmeden satır kaydolmaz (karar 0024 §5.1; `piping` 1.6.0, yalnız yeni projeler). "Yeni Isometric aç" penceresi ikisini de sorar, boş geçilebilir (141. karar, §10.3).
- [ ] Tablonun altına çok satır yapıştırarak toplu yeni kayıt açılır.
- [ ] Seçili satırlarda bir alana toplu değer atanır; sütunda bul ve değiştir çalışır.
- [ ] WPS ve PQR'da "Sahibi" boş gelir ve seçilmeden satır açılmaz; toplu eklemede bütün satırlara bir kez seçilebilir. Ana yüklenici seçilince "Bu belgeyi bütün taşeronlar görecek" yazar; var olan belgenin sahibi ana yükleniciye çevrilirken onay istenir (karar 0020 §3).
- [ ] Sıralı bağın yerleri ayrı sütunlardır ve başlıkları iki katlıdır ("Kök" altında "1. kaynakçı", "2. kaynakçı"); adlar `placeNames` işlevinden okunur, üst başlık yalnız yan yana sütunları kaplar (`docs/03`, "Yerlerin adları"). Görünmeyen kaynakçının hücresinde "yetkiniz yok" yazar. Bu sütunlar 5-3a bitmeden gösterilmez (karar 0019).
- [ ] Tanımda türetme işlemi olan satırda, onu açabilen kişiye düğmesi durur; satır kendiliğinden açılmaz. Kişi türü seçer (program önerir, kendisi karar vermez); yeni satır aslının hemen altında, kopyalanan alanları dolu ve ötekileri boş açılır. Çift basış ikinci satır açmaz; yetkisi olmayanın isteği sunucuda reddedilir; ret almamış kaynakta yalnız RW seçilebilir (75 ile 80. kararlar; tanımı 4-1c getirir, karar 0022).
- [ ] Hata hücresinde bütün hataların toplam tamir boyu yazar; dökümü (tip, yer, boy; UT ve PAUT'ta yükseklik ve derinlik) ayrı bir ayrıntı bölümünde açılır (74. karar).
- [ ] Çok sütunlu tabloda yana kaydırma rahattır (73. karar): dondurulmuş kaynak numarası hep görünür; klavyeyle ve dokunarak da kayar; iki katlı başlıkta grubun sütunlarından biri göründüğü sürece grup adı da görünür. `docs/kararlar/0009-hiz-hedefleri.md` içindeki süreler VT ve bütün NDT sütunları açıkken ölçülür.
- [ ] Ekranı hazır olan bölümde açıklama başlığın yanındaki "i" düğmesindedir, boş tabloda iletinin altında açık durur (karar 0021); açıklaması olmayan bölümde düğme çizilmez.
- [x] (6-3c) Bağ hücresine yazılan metin hedefin anahtarında aranır: weld log'da kaynakçı numarası yazılınca kaynakçı bulunur ve o sıraya bağlanır; bulunamazsa hücre hatalı sayılır ve yazılmaz. İzometri, spool, WPS, firma ve kişi hücrelerinde de böyledir (karar 0024, "6-3c'nin notları, ikinci yarı").
- [x] (NK-4a, karar 0030) NDT kuralı, yeni açılan ya da çapı, tipi, sınıfı değişen kaynağa oranını ve kural numarasını aynı işlemde yazar; elle yazılmış oran değişmez. Geri almada oran ile numara ayrılmaz ve kaynağın o anki bilgisine uymayan eski oran dönmez. `demo:records` oran yazmaz.
- [x] (NK-4b, karar 0030) Kuralların duran kaç kaydı değiştireceği sayılır; yetkili kişi hepsine tek işlemde uygular ve geri alır; yetkisi olmayan sayıyı da öğrenemez. Ekrandaki şerit NK-4c'dedir.
- [x] (NK-4c, karar 0030) Kural sayfasının üstünde kaç kaydın değişeceği, "Uygula" ve "Geri al" durur; yalnız uygulayabilen görür, onda "henüz uygulanmaz" uyarısı kalkar. Başka sayfaya geçilince iş sürer, açık tablo kendiliğinden yenilenir.
- [ ] (NK-3a, karar 0023) Tablodan satır, menüsünden sorularak silinir ve geri alınır; hiçbir yol sormadan ya da iki kez silmez. Bağlı kaydı olan silinmez, hangileri olduğu yazar; başkası değiştirmişse ne değiştiği gösterilir. Kodlandı (26 Aralık 2026); tarafsız denetimi bekliyor; NK-3b ile birlikte yayımlanır.
- [ ] (NK-3b, karar 0023) "Silinenler": tabloda silinen kayıtlar, en son silinen üstte, kim ve ne zaman sildiğiyle listelenir ve geri getirilir; geri gelmeyenin nedeni satırında yazar. Yalnız silme yetkisi olan görür. Geri getirmenin ardından Ctrl+Z kaydı yeniden silmeden önce sorar. Kodlandı (26 Aralık 2026); tarafsız denetimi bekliyor.
- [ ] (NK-3c, karar 0023) "Değiştir": satırın menüsünden kayıt, ekleme penceresinde bütün değerleriyle açılır; yalnız değişen alanlar gider, tek "Geri al" hepsini döndürür. Başkası araya girdiyse hiçbir şey yazılmaz, iki değer de gösterilir; kayıt silinmişse yazılan ekranda kalır. Cevabı kaybolan istek sonucu öğrenilmeden yenisiyle değiştirilmez. Kodlandı (26 Aralık 2026); tarafsız denetimi bekliyor.
- [ ] (6-5) Excel'den dört kaynakçı sütunu tek seferde yapıştırılır; yapıştırılan metin de öyle aranır.
- [ ] (Faz 2) Testi geçen kaynakçıya numarasını yazan kural (`wpqt_assign_site_no`) kaydın anahtarını değiştirir: numara başkasındaysa adım durur ve nedenini söyler, kaynakçının numarası ve durumu değişmez.
- [ ] Hatalı hücre işaretlenir ve kaydedilmez; kilitli hücreler toplu işlemde atlanır ve sayısı bildirilir.
- [x] (6-4a-1, karar 0029) Ctrl+Z kişinin açık tablodaki son yazmasını bütün olarak geri alır, Ctrl+Y yineler. Son yapılan geri alınamıyorsa daha eskisine geçilmez, nedeni söylenir; araya giren başkasının değeri kalır. Geri alma beklerken yazılan hiçbir değer kaybolmaz ve hata alan geri alma öteki satırların kaydını durdurmaz (karar 0029, "6-4a-1'in notları").
- [x] (6-4a-2, karar 0029) Yeni açılan satırı geri almak kaydı siler ve önce sorar; silme yetkisi olan yineleyerek geri getirir. Başkasının dokunduğu ya da bağlı kayıt silinmez (karar 0029, "6-4a-2'nin notları").
- [x] (6-4b) Satırın geçmişi tablodan açılır: kim, ne zaman, hangi alan, eski ve yeni değer. Kişinin görmediği alanın adı da değeri de gelmez (karar 0029, "6-4b'nin notları").
- [x] (6-4c) Geçmişteki eski değer, olağan bir hücre yazması olarak geri yazılır; başkasının değeri sorulmadan ezilmez (karar 0029, "6-4c'nin notları").
- [ ] (6-5 ya da Excel yükleme, hangisi önce gelirse) Son işlemler listesi, ilk toplu yazan ekranla birlikte gelir (karar 0029 §6). (8-1d; karar 0034, X20)
- [ ] **6-4 (geri alma: 6-4a-1, 6-4a-2 ve 6-4b) bitmeden ilk gerçek proje açılmaz.** 6-3 deneme projesinde tek başına gösterilebilir: orada yanlışlıkla silinen hücre yalnız elle yeniden yazılır (karar 0024 §8).
- [ ] Anahtar sütunları (`frozen`) yatay kaydırmada en solda sabit kalır.
- [ ] `summary` tanımlı alan grubu daraltılmış açılır; grup başlığından genişletilir ve yeniden daraltılır; genişletme durumu kullanıcının tercihinde saklanır.
- [ ] Satır seçimi (satır başındaki kutu) hücre aralığı seçiminden ayrıdır; en az bir satır seçiliyken toplu seçim çubuğu araç çubuğunun yerini alır ve Faz 1'de toplu atama, dışa aktarma ve silmeyi taşır.
- [ ] Motorun doldurduğu adım alanları ve kilitli hücreler düzenlenemez; bunlara yapıştırma ve doldurma yazmaz.
- [ ] 100.000 kayıtlı projede süzülmüş liste bir saniyenin, 1.000 hücrelik toplu yazma üç saniyenin altındadır (bench betikleriyle ölçülür).

## İş 6b: Tabloyu düzenle

Proje sahibinin 22 Aralık 2026 kararı (`docs/acik-kararlar.md`, 55): firmalar yapay zekâyı beklemeden kendi tablo düzenlerini kurar. İş 6'dan hemen sonra yapılır; yapay zekâ (Faz 3) aynı yolu kullanır. Tasarım, ilk parçanın tarifi ve kalan parçaların sınırları karar 0031'dedir; bu bölüm yalnız sırayı ve ölçütleri tutar.

Oku: `docs/kararlar/ozet/0031.md`, sonra karar 0031'in ilgili bölümü; `docs/kararlar/0006-tanim-yamasi-bicimi.md`; karar 0014 §12 ile §14.

- Her değişiklik karar 0006 biçiminde bir tanım yamasıdır, yeni tanım sürümü oluşturur ve etkisi önceden gösterilir. İstemci yalnız niyet gönderir, yamayı sunucu kurar.
- Tabloyu düzenleyebilen, rolleri değiştirebilenle aynı kişidir (132. karar). Geçerli tanımı yazan yol kendi dar veri tabanı işleviyle gelir.
- Yama hiçbir rolün **var olan** alandaki yetkisine, `editable_by` ve onay listelerine dokunmaz. Rollerde yalnız yeni alanın kimliği yazılır: dış roller onu görmeden başlar (131. karar).
- Kaldırmak arşive almaktır; kaydın verisine dokunulmaz. Alanın kimliğini sunucu üretir ve kimlik bir daha kullanılmaz.
- İlk tablo değişikliğinden sonra paket kurulumu geri alınamaz, değişiklik geri alınsa bile; ekran bunu ilk kaydetmeden önce söyler.
- Kişisel düzen (kendi ekranında gizleme ve sıra) 6-2'de yapıldı.

**6b-1: sütun ekle, doldur, boşsa geri al** (metin, sayı, tarih, evet/hayır)
- [ ] Önce ve ayrı yayımlanır: tanım ya da yetki değişince ekleme, "Değiştir" ve hücreden kayıt açma penceresinde yazılan kaybolmaz.
- [ ] Eklenen sütun kod değişmeden tabloda, süzgeçte, yeni satırda ve telefonda görünür ve doldurulur.
- [ ] Etkisi (tablo, yer, hangi roller görür, yazar, görmez) kaydetmeden önce gösterilir; onaysız istek hiçbir şey yazmaz.
- [ ] Dış rol sütunu görmez; türü sonradan okumaya başlayan ve sonradan açılan rol de görmez.
- [ ] Hiç yazılmamış sütunun eklenmesi tek adımda geri alınır; yazılmışsa reddedilir ve nedeni söylenir.
- [ ] Rolleri değiştiremeyen kişinin isteği sunucuda reddedilir; tablo ve rol yaması birbirinin yolundan geçmez; başka projenin tanımı değişmez.
- [ ] Karar 0031'deki K1 ile K16.

**6b-2: ad değiştir, kaldır, geri getir**
- [ ] Yalnız ad değişince hiçbir kaydın verisi, bağı ve sürüm numarası değişmez.
- [ ] Dolu sütun kaldırılınca veri silinmez; araya rol ve sütun değişikliği girse de geri gelir: değer, yer ve yetki yerindedir. Kaldırılmış alanın kimliği yeni alana verilemez.
- [ ] Kaldırılamayan sütunun nedeni ve kullanıldığı yer söylenir; her yer türü için bir ret testi vardır.
- [ ] Anahtarı belirsizleşen tür (`key_ambiguous`, karar 0019 §3) kaydedilmeden önce söylenir.
- [ ] Yeni satırda kaldırılan sütunun değeri tek başına "kaydedilmedi" listesine düşer, satır öteki değerleriyle kaydolur.

Sıra (148. karar): 6b-6, 6b-3, sonra kayıt detayı (İş 7). 6b-4 ve 6b-5, 2. aşamanın sonunda, İş 7b'den önce yapılır.

**6b-6: ortak düzen** (134., 145. ile 147. karar)
- [ ] Yönetici sütunların sırasını ve hangilerinin gizli başlayacağını bütün ekip için belirler; kişinin kendi düzeni başkasının ekranını değiştirmez.
- [ ] Herkes için gizlenen sütunu isteyen kendi ekranında açar; bilgisi, yetkisi ve öteki ekranlar değişmez.
- [ ] Ortak düzen değişince herkes ona geçer ve kendi düzeni kalkan kişiye bu söylenir.
- [ ] Karar 0031'deki K34 ile K43.

**6b-3: kim görecek ve üç tür daha** (seçenek, kişi, firma)
- [ ] Ekleyen her dış rol için görme ve yazmayı seçer; tek kaydetmede birkaç sütun eklenir.

**6b-4: seçenek listeleri**
- [x] Madde eklenir, adı değişir, kapatılır, açılır; kapalı seçenek eski kayıtta okunur, yeni kayıtta sunulmaz. Başka yerde anılan seçenek kapatılamaz. (Karar 0031 K54 ile K57, `e2e/tests/table-options.spec.ts`)
- [x] `settings.` ile başlayan varsayılanı doğrulayıcı iki dilde de reddeder; eskiden geçer ve o türde kayıt açılamazdı (karar 0019, "Bilinen sınırlar"; karar 0031 K69).

**6b-5: kaynakçı yerleri ve alan grubu** (70. ve 135. karar)
- [x] Yerin adı ve grubu değişir, yeni yer hep sona eklenir; girilmiş kaynakçılar yerinde kalır. Dolu yer kaldırılamaz ve kaç kayıtta dolu olduğu söylenir. (Karar 0031 K73 ile K79, `e2e/tests/table-places.spec.ts`)
- [x] Yerin adı değişirken kaydedilmeyi bekleyen değer sorulmadan yeni adın altına yazılmaz. (Karar 0031 K87, `e2e/tests/cell-places.spec.ts`)
- [x] Tekrarlanan gruba (örnek: bağlantının her tarafı) alan eklenir ve bütün öğelerde belirir. (Karar 0031 K81 ile K83, `e2e/tests/table-places.spec.ts`)

## İş 7: Kayıt kartı

Oku: `docs/kararlar/ozet/0032.md`, sonra karar 0032. Üç parça: 7a okunan kart (bitti, 29 Aralık 2026; ölçütleri kararda işaretli), 7b kartta düzeltme (bitti, 29 Aralık 2026; ölçütleri kararda işaretli), 7c "Kartı düzenle" (bitti, 30 Aralık 2026; D1-D14 kararda işaretli). Aşağıdaki ölçütler ilk halidir; geçerlileri kararın içindedir.

- Tanımdaki `form` ve `detail` görünümlerinden üretilen ekranlar.
- Bağlı kayıtlar iki yönde listelenir; önceki numaralar görünür.
- Geçmiş zaman çizelgesi: kim, ne zaman, hangi alan, eski ve yeni değer; toplu işlemler tek satırda gruplanır.

Kabul:
- [x] Tanıma yeni bir alan eklendiğinde kod değişmeden formda ve detayda görünür. (Kartta 7a, düzeltmede 7b; karar 0032 K1, Y1.)
- [x] `visible_when` koşulu sağlanmayan alan gizlenir. (Kartta 7a, düzeltmede 7b; karar 0032 K3, Y7.)
- [x] WPS ve PQR'ın sahibi formda ve detayda boş gelir; ana yüklenici seçilince ve sahip ona çevrilirken İş 6'daki uyarı ve onay burada da çıkar. (7b; karar 0032 Y8.)
- [x] Geçmişteki her satır doğru kullanıcıyı ve zamanı gösterir. (7a, `e2e/tests/history.spec.ts`)

## İş 7b: Firma şablonu

Proje sahibinin 22 Aralık 2026 kararı (`docs/acik-kararlar.md`, 56), 31 Aralık 2026'da 185 ile 189 arasındaki kararlarla kesinleşti. 2. aşamanın son işidir. Tarifi yazıldı, kodlanmadı.

Oku: `docs/kararlar/ozet/0033.md`, sonra karar 0033.

- Bir projenin geçerli tanımı firma hesabında adıyla saklanır; hesap sahibi yeni projeyi onunla açar. Kayıt, kişi, davet, taraf ve geçmiş taşınmaz.
- İki parça: A göç ve sunucu, B ekran. Bir parça bitip denetlenmeden sonrakine geçilmez.

Tasarımda karara bağlanan noktalar:

- **Roller** projede değiştirilmiş halleriyle taşınır (187); en az bir yönetici rolü olmayan şablon kaydedilmez ve uygulanmaz (karar 0033 §3).
- **Paket sahipliği** aynen kalır: firmanın eklediği alan yeni projede de "projede eklenmiş" sayılır, paket sürümü kendiliğinden yükselmez, "Kurulumu geri al" şablonla açılan projede de çalışır (§2, §4).
- **Görme:** hesap sahibi hepsini, yönetici yalnız yönettiği projeninkileri görür (188, 189). Görmenin roldeki bir yetkiyle ayarlanması bekleme listesindedir.
- **Aynı ad** reddedilir, şablonun içi değiştirilmez; projeye özel değerler kaydederken veri tabanında ayıklanır (§2, §3).

Kabul (tamamı karar 0033'te, F1 ile F19):

- [ ] Şablonla açılan projenin tanımı doğrulayıcıdan geçer ve kaynağındaki tablo ve sütunları taşır; geçmeyen şablon uygulanmaz ve nedeni söylenir. (F1, F11)
- [ ] Yeni projede kaynak projenin hiçbir kaydı, kişisi, daveti, tarafı ve geçmiş satırı yoktur; şablonun kendisinde de bulunmaz. (F2, F3)
- [ ] Başka firma hesabı şablonu listede görmez, kimliğini bilse de okuyamaz ve kullanamaz; yönetici rolü taşımayan davetli üye de okuyamaz. Yönetici yalnız yönettiği projeden kaydedileni görür, ama projeye uygulayamaz. Hepsi yalıtım testindedir. (F4 ile F7)
- [ ] Şablonun adı değişince ya da şablon kaldırılınca onunla açılmış projelerin tanımı değişmez. (F8)

## İş 8: Excel içe ve dışa aktarma

Oku: `docs/kararlar/ozet/0034.md`, sonra `docs/kararlar/0034-excel-yukleme.md` (tarif, parçalar, X1 ile X47) ve `docs/kararlar/0034-ek-sozlesme.md` (tipler, hata kodları, dosyaların sahibi); `docs/02-gereksinim-listesi.md` (WL-4 ila WL-7).

Parçalar: 8-1s sözleşme (önce); 8-1a okuyucu, 8-1b yazma hattı ve geri alma, 8-1c karşılaştırma, 8-1d "Son işlemler", 8-1f uymayan metnin çekirdeği, 8-2 paket ve şema; 8-1e ekran (ilk denenen hal), 8-11 "Kontrol edin"; 8-1g kırmızı hücre ve listeleri, 8-3 NDT sonuçları, 8-4 olmayanları açma, 8-5 saklanan eşleme, 8-6 sorunlu satırlar dosyası, 8-10 düzeltme önerileri; 8-7 öteki listeler (8-7a line, isometric, spool; 8-7b sahip ve firma; 8-7c welder, WPS, PQR; 8-7d çok değerli hücre; 8-7e sayaç ve NDT kuralları; 8-7f welder ile sertifikası), 8-9 taşeronun önerileri (8-9a tablo, yetki ve okuma, yapıldı; 8-9b öneri ve karar (8-9b1 öneri doğar, geri çekilir, yüklemesi geri alınınca kapanır, yapıldı; 8-9b2 onay, ret, geçmiş ve rotaları, yapıldı); 8-9c onay listesi, yapıldı; 8-9d yükleme ekranı, yapıldı; 8-9e tablo ve kart, yapıldı, 8-9f "Değiştir" penceresi, yapıldı), 8-12 toplu bağlama (8-12c: olmayan kaydı bağlama penceresinden açmak, yapıldı); 8-8 tek dosyayla kurulum ölçümü; 6-6 dışa aktarma ve geri yükleme (6-6a ile 6-6e), yapıldı; 8b yeni sütun açma. Dalgalar kararın "Parçalar" bölümündedir. Her ölçütün sonunda parçası ve karşılığı yazar.
8-9g (243. karar): formu olmayan türde de "Değiştir" penceresi, kartın düzeninden; satır menüsünde ve kartta. Karar 0032, "8-9g".

- Dışa aktarma: tablodaki süzülmüş kayıtlar Excel'e. Parça 6-6 olarak yapılır (karar 0021); ölçütleri aşağıda "(6-6)" ile başlar.
- İçe aktarma dört aşamada: yükle, analiz et, sonucu göster, onayla yaz. Satırlar yeni, değişen, değişmeyen ve sorunlu olarak ayrılır; sorunlu satırlar nedeniyle birlikte ayrı Excel olarak geri verilir.
- Eşleştirme tanımdaki `imports` parçasından okunur; eski anahtarlar da denenir.
- Yükleme kaydı tutulur; yükleme bütün olarak geri alınır.
- İki satırlı başlık (grup ve sütun adı, birleşik hücre) okunur: aynı sütun adı birden çok grupta geçebilir.
- Aynı numaralı iki WPS (62. karar): dosyada yalnız numara yazıyorsa ve birden çok görünen WPS uyuyorsa program seçmez; adayları gösterir, kişi kaynağın firmasına göre bir kez seçer ve seçim saklanır (karar 0020 §2). PQR için de öyle.
- WPS ya da PQR yüklemesinde sahip, dosyada sütunu yoksa bütün satırlar için bir kez seçilir; seçilmeden yazılmaz. Seçilen ana yükleniciyse "Bu belgeleri bütün taşeronlar görecek" onayı istenir. Var olan belgenin sahibini ana yükleniciye çeviren satırlar analiz ekranında ayrıca sayılır (karar 0020 §3).
- Değer eşlemesi: dosyadaki yazım ("Acc.", "ACC.", "ACCEPTED") seçenekle bir kez eşlenir ve sonraki yüklemeler için saklanır. Yüzdenin 25 ve 0,25 yazımı ayırt edilir; `-` ve `N/A` gibi boş yerine yazılan değerlerin ne sayılacağı sorulur.
- Program projenin ortasında da alınabilir: ilk dosyada firmalar, kaynakçılar, hatlar, izometriler ve spool'lar henüz programda yoktur. Önizleme tanınmayanları tür tür listeler ve **tek onayla** açar; onaylanmayanın satırı yine yazılır, numarası hücrede kırmızı durur (200. karar). Yalnız numaranın parçası (isometric, spool) ve firma açılmazsa satır yazılmaz. Bugün `weld_log_import` kaynak tarihi, WPS, kaynakçı, VT ve NDT sütunlarını taşımaz: 8-2 onları tek dosyada okunur yapar.
- Dosyadaki NDT sonuçları da alınır (192. karar); rapor nosuz ya da tarihsiz olan "Raporu eksik" diye listelenir. Eşleme projede saklanır, tanınan dosyada yeniden sorulmaz (190. karar).
- Firma projede kişisi olmadan da taraf olarak bulunur; atölye ya da taşeron sonradan davet edilince kayıtları baştan ona bağlıdır.

Kabul:
- [ ] 5.000 satırlık dosya yüklenir; satır sayıları analiz ekranıyla ve veri tabanıyla tutar. (8-1b, 8-1e; X3)
- [x] 100.000 satır ve 100 sütunluk uydurma dosyayla ilk yükleme yapılır (incelenen gerçek düzenlerden biri 70.000 satırı geçiyor). Süre ve bellek ölçülür; proje bu sırada başkalarının kayıt girmesine kapanmaz. (8-1a, 8-8; X2, X33)
- [ ] Dosyada yinelenen kaynak numarası sorunlu satır olarak gösterilir, sessizce üstüne yazılmaz. (8-1e; X16)
- [ ] Hatalı hücre (`#N/A`, sınır dışı tarih, tarih yerine metin) satır ve sütunuyla söylenir; öteki satırlar yüklenir. Sütununa uymayan yazı hücrede kırmızı durur, orana ve sayıma girmez. (8-1a, 8-1e, 8-1f, 8-1g; X1, X17, X38 ile X42)
- [ ] Aynı dosya ikinci kez yüklendiğinde hepsi "değişmeyen" çıkar ve hiçbir geçmiş satırı yazılmaz. (8-1c, 8-1e; X15)
- [ ] Sorunlu satırlar dosyası her satır için nedeni içerir. (8-6; X31)
- [ ] Taşeron kullanıcısı başka firmanın kaydını içe aktarmayla değiştiremez. (8-1b; X12)
- [x] Otomatik numaralı türe eski numaralar yüklenince numara sayacı yüklenen en büyük numaranın önüne geçer; geride kalırsa o türde her yeni kayıt `key_taken` alır ve sayaç hiç ilerlemez (5-4a denetimi, D3). Bu işte yalnız NDT kuralları için; punch yüklemesi kapatma onayıyla birlikte gelir (229. karar). (8-7e; X32)
- [x] Line, isometric ve spool listeleri Excel'den yüklenir; ikinci yükleme hiçbir şeyi değiştirmez, geri alınca tablo ilk haline döner. (8-7a; X32)
- [x] Welder, WPS ve PQR listeleri Excel'den yüklenir; aynı numaralı iki firmanın belgesi ayrı kayıttır, ikinci yükleme hiçbir şeyi değiştirmez, geri alınca tablo ilk haline döner. (8-7c; X32)
- [x] Bir hücrede birden çok WPS, PQR ya da process: hepsi programda varsa bağlanır, biri yoksa hücrenin tümü kırmızı durur; kırmızı metindeki hiçbir numara onaysız düşmez; ikinci yükleme "aynı" çıkar. (8-7d; motor ve sunucu 8-7d-1, ekran 8-7d-2)
- [ ] Aynı numara başka firmada kayıtlıysa satır ayrı grupta ve işaretsiz gelir, işaretlenmezse hiçbir bilgi değişmez. (8-7b; X32)
- [x] Welder listesindeki sertifika no ve bitiş tarihi tek yüklemede welder ile birlikte yazılır. (8-7f; `e2e/tests/welder-certificates.spec.ts`)
- [x] Kaynak yöntemi ya da sertifika tarihi boş olan sertifika yazılır ve "Eksik bilgi" süzgecinde çıkar. (8-7f1)
- [ ] Geri alınan yükleme veriyi yükleme öncesi haline döndürür. İş 5'in geri alması 10.000 kayıtla sınırlıdır; 70.000 satırlık yüklemeyi parçalar halinde geri alan yol bu iştedir (karar 0019 §4). Bir işlem yalnız bir kez geri alınabildiği için parçalar **tek** `revert` işlemini sürdürür: `resumeOperation` bugün yalnız `import` kabul eder, bu iş onu `revert` için de açar. (8-1b; X8. Kişi ya da tanım değişirse kalanı ikinci bir `revert` işlemi alır, karar 0034 §2)
- [ ] Yarım kalan yükleme (bağlantı koptu, sunucu kapandı) işlem listesinde ve yükleme ekranında yarım olarak görünür, bitmiş gibi değil; aynı kişi kaldığı yerden sürdürür ya da geri alır. Tekrar gelen parça ikinci kez yazılmaz. (8-1b, 8-1e; X4, X5)
- [ ] Yükleyen kişi projeden çıkarılırsa ya da firması değişirse yükleme sürdürülemez; yetkili başka kişi yazılan bölümü geri alabilir. (8-1b; X6)
- [ ] Yükleme sürerken projenin tanımı değişirse (rol değişikliği dahil) sonraki parça yazılmaz ve kişiye nedeni söylenir (`definition_changed`); yazılan bölüm geri alınabilir, kalan satırlar yeni yükleme olarak yeni tanımla denetlenir (karar 0019 §4). (8-1b; X6)
- [ ] Aralıksız süren yükleme sırasında istenen geri alma yüklemenin bitmesini beklemez: parçalar arasında araya girer ve kalan parçalar yazılmaz. (8-1b; X7)
- [ ] Yükleme ve geri alınması projenin sırasını 5 saniyeden uzun tutmaz; süre 5.000 satırla ölçülür. Tutarsa o projede üye değişikliği 503 alır ve yeni yazmalar bekler (karar 0018): yükleme o zaman parçalara bölünür ya da kendi yolunu tasarlar. İlk hız denemesinde 5.000 satır 1,5 saniye sürmüştü (`docs/04`), yani bölme kararı ölçümle verilir. (8-1b; X9)

- [ ] Önizleme tanınmayan her türü (firma, kaynakçı, hat, izometri, spool) ayrı listeler ve yükleyenin hakkı yetmeyen türde "bunu şu rol açar" der; öteki türler yine açılır. Hak yükleyenindir, yüklemeyi onaylayanınki değil. (8-4; X25)
- [ ] Tanınmayan firma satır sayısıyla listelenir; kişi **türünü kendisi seçip** (program önermez) taraf olarak açar ya da var olan bir tarafla eşler. Tarafı yalnız kişi yönetimi yetkisi olan açar (karar 0013). Yükleme geri alınınca, onunla açılmış ve başka yerde kullanılmayan firma kapanır ve seçim kutularında çıkmaz; geri alınan kayıtlar kullanım sayılmaz. Aynı dosya yeniden yüklenince kapanan firma yeniden açılır, adı "kullanılıyor" denmez. (8-4; X26)
- [ ] Aynı firmanın iki yazımı ("ABC Boru", "ABC BORU LTD.") kendiliğinden birleştirilmez: harf ve boşluk farkı eşit sayılır, ötesi benzer adla önerilir, kişi bir kez eşler ve eşleme sonraki yüklemeler için saklanır. (8-4 önerir, 8-5 saklar; X26, X28)
- [ ] Firma kayıtları yüklendikten **sonra** davet edilen taşeron kişisi, ilk girişinde o güne kadarki kendi kaynaklarını ve kaynakçılarını listede, sayıda ve aramada görür; başka firmanınkini görmez. (8-4; X26)
- [ ] Tanınmayan kaynakçı firması, dosyadaki numarası, kaynak sayısı ve ilk ile son kaynak tarihiyle listelenir: yıllara yayılan bir "014" iki kişi olabilir. Sütun "proje numarası" ise o numarayla, "firma numarası" ise geçici numarayla bir kez açılır (karar 0025 §3). Weld log yüklemesi aday açmaz: programdaki adayın numarasını ya da deneme numarası kalıbına (proje ayarı) uyan tanınmayan bir numarayı taşıyan satır yazılır, numara kırmızı metin olarak kalır (31 Aralık 2026'da değişti, karar 0034 §4a). (8-4; X25. Firma numarası, geçici numara ve deneme numarası yarısı karar 0025'in K-2 parçasını bekler)
- [x] Kaynakçısı, kaynak tarihi ve WPS'i dolu 30.000 satırlık weld log, içinde yalnız kod listeleri ve firmalar olan bir projeye tek dosyayla, hem proje yöneticisi hem kaynak mühendisi rolüyle yüklenir; kaynak, kaynakçı ve firma sayıları dosyayla tutar. (8-8; X33)
- [ ] Tanınan dosyada eşleme sorulmaz, yalnız yeni ya da değişen sütun ve yazım sorulur; iki firmanın düzeni yan yana yaşar. (8-5; X28 ile X30)
- [x] NDT sonuçları yüklenir, hücreden değiştirilemez, hiçbir kuralı tetiklemez; "Raporu eksik" ve "Yüklenen retler" listelenir. (8-3; X23, X24)
- [ ] Birden çok kaynakçılı hücre onayla bölünür; isometric'siz dosyada hat numarası onun yerine geçer; aynı kaynak isometric'li dosyayla ikinci kez açılmaz. (8-1c, 8-4; X27)
- [ ] Taşeronun NDT değeri yalnız boş alana ve ana firmanın onayıyla yazılır; boş VT sonucunu doğrudan yazar, dolusunu değiştirmesi, tabloda elle de, onay bekler. (8-1f kapı, 8-9 onay; X34, X47)
- [x] Yanlış sütundaki değerler için öneri çıkar, onaysız hiçbir değer yer değiştirmez, dolu hücre ezilmez. (8-10; X43, X44)
- [ ] Mantığı şüpheli değer yazılır, sarı işaretlenir ve "Kontrol edin" listesindedir; "Doğru, işareti kaldır" kartta ve satır menüsünde işareti kaldırır, Ctrl+Z geri getirir. (8-11; X45)
- [ ] Silinmiş kayıt dosyada varsa ayrı grupta ve işaretsiz gelir. (8-1c, 8-1e; X37)
- [ ] WPS sonradan girilince kırmızı hücreler onayla topluca bağlanır, kendiliğinden bağlanmaz. (8-12; X41, X46)
- [x] (6-6) Gidiş dönüş: dışa aktarılan weld log hiç değiştirilmeden yüklenince bütün satırlar "değişmeyen" çıkar ve hiçbir geçmiş satırı yazılmaz; ana firma ve taşeron rolüyle, geçici numaralı kaynakçı, boş kaynakçı sırası, 0,75 inç, tarih ve seçim değerleriyle ayrı ayrı sınanır (`excel-return-untouched.spec.ts`).
- [x] (6-6) Dosya her satırda kaydın kimliğini taşır, ama kimlik **yalnız numaraya dokunulmamışsa ya da yazılan numara o kaydın bugünkü numarasıysa** geçerlidir (karar 0035 §5); değilse satır "yeni mi, numarası mı değişti" diye önizlemede sorulur, kendiliğinden yazılmaz. Excel'de satırı kopyalayıp numarasını değiştiren kişi (W07'den W08) var olan kaynağı ezmez; iki satırda aynı kimlik varsa numarası tutan güncellenir, öteki sorulur. Dışa aktarmadan sonra numarası değişmiş ya da yer değiştirmiş kaynaklar doğru bulunur.
- [x] (6-6) Dosyadaki kimlik kişiye görünmeyen kayda aitse cevap olmayanla aynıdır; silinmiş kayda aitse satır sorulur, kendiliğinden yeniden açılmaz. Dosya başka projedense bir kez "bu dosya başka bir projeden" uyarısı çıkar.
- [x] (6-6) "Arada değişmiş" **alan alan** bulunur: dosya her satırda **o kaydın** son değişikliğinin sıra numarasını taşır (şifreli, değerlerle aynı anlık görüntüden); alanın ondan sonra değişip değişmediği geçmişten, kişinin dokunup dokunmadığı hücre özetinden okunur (karar 0035 §4). Bütün dosya için tek bir an yetmez: sıra numarası onay sırası değildir (karar 0019 §5), dışa aktarma sürerken yazılan değişiklik yüklemede sorulmadan ezilirdi; sınanır. Dokunulmamış hücre atlanır; farklıysa ve programda da değişmişse iki değer gösterilip sorulur; yalnız dosyada değişmişse yazılır.
- [x] (6-6) Rolde bütünüyle kapalı sütun dosyada yoktur. Yalnız o satırda kapalı değer "görmeye yetkiniz yok" yazar; yüklemede iki dildeki yazımı da tanınır ve hücre atlanır. Dolu alanın değeri dosyada silinmişse alan ancak kişi onu "Sildiğiniz değerler" listesinde işaretlerse boşalır (249. karar, 6-6d; `own-work.test.ts`, `import-clears.db.test.ts`, `excel-return.spec.ts`).

### İş 8b: Excel'den tablo kurma

Proje sahibinin 22 Aralık 2026 kararı (`docs/acik-kararlar.md`, 57). İş 8 ile aynı aşamada, onun ve İş 6b'nin üstüne yapılır. Ayrıntılı tasarım kendi karar kaydında yazılır ve kodlanmadan önce denetlenir; aşağıdaki ölçütler taslaktır.

- Yüklenen dosyada karşılığı olmayan sütunlar için program yeni alan önerir: ad ve tahmini tip. Kişi öneriyi düzeltir, onaylar ya da atlar.
- Öneride sütunun grubu da kullanılır ("Tamirden sonra RT, rapor no" gibi); yalnız sütun adı alınsaydı birçok sütun aynı adı taşırdı.
- Onay, "Tabloyu düzenle" (İş 6b) ile aynı tanım yamasını aynı yoldan üretir; ikinci bir tanım yazma yolu açılmaz.
- Yapay zekâ kullanılmaz. Tip, hücre değerlerine bakan basit kurallarla tahmin edilir; emin olunamayan sütun metin önerilir.
- Alan ekleme ile veri yazma ayrı işlemlerdir.

Kabul (taslak):
- [ ] Bilinmeyen sütunlu dosyada öneri çıkar; onaydan sonra alan tabloda görünür ve aynı dosyanın verisi ona yazılır. Onay verilmeden tanım değişmez. (8b)
- [ ] `definition: "edit"` yetkisi olmayan yükleyicide bilinmeyen sütun yalnız bildirilir, yeni alan önerilmez; doğrudan gönderilen istek de sunucuda reddedilir. (8b)
- [ ] Yükleme geri alınınca eklenen alan kalır; alan ayrıca, İş 6b'deki gibi kaldırılır ya da eklenmesi geri alınır. (8b)
- [ ] Dosyadaki metin veri sayılır: başlıktaki ya da hücredeki söz tanıma kimlik, koşul ya da formül olarak girmez; formül çalıştırılmaz. Alanın kimliğini sunucu üretir (İş 6b'deki gibi); başlık yalnız etiket olur. (8b)
- [ ] Doğrulayıcı projenin her dilinde etiket ister, Excel başlığı ise tek dildedir: aynı metin bütün dillere yazılır ve kişi onaylamadan önce düzeltebilir. (8b)

## İş 9: Yedek paketi

Oku: `docs/04-veri-tabani-semasi.md` (yedek paketi biçimi).

- Projenin tamamını açık biçimde tek dosyaya çıkarma ve bu dosyadan yeni projeye geri yükleme.
- Geri yükleme, yüklenen tanımı geçerli yapmak için kendi dar veri tabanı işlevini getirir: karar 0014'ten sonra uygulama rolü geçerli tanımı doğrudan değiştiremez.
- Rolü ve tarafı yazılmamış eski karar satırları (onay satırı göçünden önce) `INSERT` ile yüklenemez; kısıt gevşetilmeden nasıl taşınacakları bu işte kararlaştırılır (`db/migrations/README.md`, `NOT VALID` maddesi).

Kabul:
- [ ] Yedeklenip yeni projeye yüklenen proje, kayıt sayıları, bağlantılar ve geçmiş bakımından özgünüyle aynıdır (otomatik karşılaştırma testi).
- [ ] Bozulmuş ya da eksik paket yüklenmez ve nedeni söylenir.
- [ ] Geri yükleme mevcut bir projenin üstüne yazmaz.
- [ ] Geçmişin sırası yedekten numarasıyla alınmaz: satırlar eski `seq` sırasıyla eklenir, numarayı veri tabanı verir ve sayaca dokunulmaz. Test, yüklenen projenin geçmişinin aynı sırada okunduğunu ve aynı veri tabanındaki başka bir projede yükleme sırasında ve sonrasında yazılan değişikliklerin sırasının bozulmadığını gösterir (`db/migrations/README.md`).
- [ ] Onayı geri alınıp sonra başka taraf adına yeniden onaylanmış kayıt yedekten yüklenir; noktası onaylandıktan sonra reddedilmiş deneme de. Deneme önce `submitted` olarak eklenir, sonra noktaları, en son kararı güncellemeyle yazılır; denemeler arasında karar zamanı sırası geçerlidir, eşit zamanda geri alma öndedir (karar 0014, "Bilinen sınırlar").

## İş 10: Faz 1 kabulü

- Uydurma veriyle baştan sona senaryo: hesap aç, boru paketiyle (ve gerektirdiği `core` ve `welding` paketleriyle) proje aç, bir taşeron kullanıcısı davet et, 5.000 kaynağı Excel'den yükle, tabloda 200 hücreyi Ctrl+D ile doldur, geri al, bir kaynağın numarasını değiştir, eski numarayla ara, Excel'e aktar, yedek al, yeni projeye geri yükle.

Kabul:
- [ ] Senaryo otomatik uçtan uca test olarak geçer (`e2e/`, `pnpm test:e2e`; kurallar `docs/kararlar/0016-tarayici-testleri.md`).
- [ ] Kullanıcı aynı senaryoyu elle yürütmek için bir sayfalık kılavuz alır.
- [ ] Bilinen eksikler ve Faz 2'ye devredilenler listelenmiştir.
