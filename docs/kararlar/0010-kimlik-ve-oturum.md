# 0010: Kimlik ve oturum

Durum: onaylandı, uygulanıyor (20 Aralık 2026). İş 3'ün ilk parçası (kayıt ve giriş) bu tasarımla yazılır. Proje sahibi üç seçimi (kayıt ayarla kapatılabilir; oturum en çok 30 gün ve 7 gün kullanılmazsa biter; `https` olmayan kurulum uyarıyla çalışır) ve aşağıdaki risk kabulünü önerildiği gibi onayladı.

## Bağlam

İş 3, e-posta ve parolayla kayıt ve giriş ister. Proje sahibi giriş sisteminin programın içinde olmasını seçti (kiralık giriş hizmeti ya da ayrı bir giriş sunucusu yerine); belirleyici olan, programın müşterinin kendi sunucusuna, internetsiz de kurulabilmesidir (`docs/01-mimari.md`).

İş 2'nin bıraktığı kapı: uygulama rolünün `account` ve `app_user` üzerinde hiçbir yetkisi yoktur; erişim yalnız dar yollarla açılır ve `mfa_secret` uygulama rolünün doğrudan erişimine kapalı kalır (karar 0008).

İş 3 dört parçaya bölünür (karar 0011); bu kayıt yalnız birincisini kapsar:

| Parça | Kapsam |
| --- | --- |
| 3a | Kayıt, giriş, çıkış, oturum; kayıt ve giriş ekranları |
| 3b | Firma hesabı ve proje oluşturma, proje listesi, projeye girme ve kapsam; Kysely bu parçayla girer |
| 3c | Proje oluştururken paket kurulumu ve geri alınması |
| 3d | Projeye davet |

Tasarım kodlanmadan önce tarafsız bir denetimden geçti. İlk taslaktaki üç ciddi sorun bu denetimde bulundu ve aşağıdaki tasarım onları giderir: işlevlerin sahte bir geçici tabloyla kandırılabilmesi, herhangi bir kullanıcının parolasını yazabilen ve herhangi bir kullanıcı için oturum açabilen işlevler, ve eşzamanlı isteklerde çalışmayan deneme sayacı.

## Karar

### 1. Tehdit modeli

İki şeye karşı korunuruz: dışarıdan gelen kötü niyetli istekler, ve uygulamanın veri tabanı bağlantısını ele geçirmiş biri (örneğin ileride bir yerde çıkabilecek bir SQL açığıyla). İkincisi için ölçüt şudur: uygulama rolüyle istediği SQL'i çalıştırabilen biri parola özetlerini okuyamamalı, başkasının parolasını değiştirememeli ve başkası adına oturum açamamalıdır. Deneme sınırı bu kişiye karşı yalnız kısmen korur; aşağıda "Kabul edilen risk".

### 2. Parola

- `argon2id`, Node'un kendi `node:crypto` modülüyle (ek bağımlılık yok), her zaman eşzamansız çağrıyla. Parametreler: bellek 65536 KiB, 3 geçiş, 4 paralel; 16 baytlık rastgele tuz, 32 baytlık çıktı. Bu makinede bir özet yaklaşık 76 ms sürer.
- Özet standart PHC dizgisi olarak saklanır: `$argon2id$v=19$m=65536,t=3,p=4$<tuz>$<özet>`; tuz ve özet dolgusuz base64'tür.
- Saklanan dizgi yalnız katı bir kalıpla çözülür; sınırlar: 8192 ≤ m ≤ 262144, 1 ≤ t ≤ 10, 1 ≤ p ≤ 8. Bozuk ya da sınır dışı bir değer "parola yok" sayılır: giriş bilinmeyen e-postayla aynı yanıtı alır, 500 dönmez. İşlevler bu durumu çağırana ayrıca bildirmez (bildirseydi e-postanın kayıtlı olduğu anlaşılırdı).
- Parola kuralı: `normalize('NFC')` uygulanır, başka hiçbir şey değiştirilmez (kırpma, harf küçültme yok). En az 12 karakter (kod noktası), en çok 256 bayt (UTF-8). NUL karakteri reddedilir. Bileşim kuralı yoktur.
- Aynı anda en çok 2 özet hesaplanır (`HASH_CONCURRENCY`); 32 isteklik bekleme kuyruğu dolunca yanıt 503 `service_busy` olur. Böylece giriş isteği yağdırarak sunucunun belleği tüketilemez.
- Sunucu açılışta `argon2` desteğini bir deneme özetiyle sınar; yoksa iki dilde iletiyle kapanır.
- Parametreler güçlendirildiğinde eski özet bir sonraki başarılı girişte yenilenir.

### 3. Veri tabanına erişim yolu

Uygulama rolü `app_user`, `account`, `app_session` ve `auth_throttle` üzerinde hiçbir yetki almaz. Erişim altı `SECURITY DEFINER` işlevle verilir. Ortak kurallar:

- `set search_path = ''`; her nesne şemasıyla yazılır (`public.app_user`, `pg_catalog.now()`). Bu, uygulama rolünün aynı adla geçici tablo oluşturup işlevi kandırmasını engeller (denetimde denendi ve doğrulandı).
- Tip adları da şemasıyla yazılır (`pg_catalog.bytea`): boş arama yolunda bile PostgreSQL tip adını önce çağıranın geçici şemasında arar (uygulama sırasında denendi).
- Sayaç anahtarları amaçla birlikte özetlenerek saklanır (`register`, `login_pair`, `login_email`, `login_ip`; karar 0013 ile `invite_miss`); uygulama aynı adres özetini kayıt, giriş ve davet için gönderse de sayaçlar karışmaz.
- Dinamik SQL (`execute`) yoktur.
- `PUBLIC` çalıştıramaz; yalnız uygulama grubu çalıştırır.
- Her işlev kendi girdisini yeniden doğrular.
- Süreler ve sınırlar SQL içinde sabittir; uygulama parametre olarak veremez.

| İşlev | Ne yapar | Ne döndürür |
| --- | --- | --- |
| `auth_register_start(p_ip_key)` | Yazma yapmaz; adres anahtarının kayıt sayacına bakar. Sunucu parola özetini hesaplamadan önce sorar; kilitli istemci için özet hesaplanmaz. Sınırı yine `auth_register` uygular | `retry_after_seconds` (kayıt açıksa 0) |
| `auth_register(p_email, p_display_name, p_locale, p_password_phc, p_token_hash, p_ip_key, p_presented_token_hash)` | Girdiyi doğrular; adres anahtarını saatte 10 kayıtla sınırlar; kullanıcıyı ekler; eklendiyse sunulan eski oturumu kapatır ve ilk oturumu açar | `outcome` (`created`, `email_taken`, `throttled`), `user_id`, `retry_after_seconds` |
| `auth_login_start(p_email, p_ip_key)` | Yazma yapmaz | `phc_prefix` (özetin son `$` işaretine kadarki kısmı: yöntem, parametreler, tuz; özetin kendisi değil), `retry_after_seconds` |
| `auth_login_finish(p_email, p_hash_segment, p_ip_key, p_token_hash, p_presented_token_hash, p_rehash_phc)` | Önce deneme sayaçlarını atomik olarak artırır; sınır aşıldıysa durur. Sonra özet parçasını veri tabanında karşılaştırır. Eşleşirse: sayacı sıfırlar, sunulan eski oturumu kapatır, yeni oturumu açar, `last_login_at` yazar, geçerli bir yenileme özeti verildiyse özeti yeniler. Eşleşmezse adres sayacını artırır | `outcome` (`ok`, `invalid`, `throttled`), `user_id`, `retry_after_seconds` |
| `auth_session_user(p_token_hash)` | Geçerli oturumu bulur; `last_seen_at` bir saatten eskiyse yeniler | `user_id`, `email`, `display_name`, `locale`, `expires_at`; yoksa satır yok |
| `auth_session_revoke(p_token_hash)` | Oturumu kapatır | Yok |

Giriş iki adımdır: uygulama önce tuzu ve parametreleri alır, özeti kendisi hesaplar, yalnız sonucu veri tabanına gönderir; karşılaştırma veri tabanında yapılır. Böylece saklanan özet uygulamaya hiç gelmez.

Hiçbir işlev kullanıcıları listelemez, tam parola özetini, oturum özetini ya da `mfa_secret` değerini döndürmez.

### 4. Oturum

- Girişte 32 baytlık rastgele bir anahtar üretilir (base64url, 43 karakter). Tarayıcıya anahtarın kendisi çerezle gider; veri tabanında yalnız SHA-256 özeti (32 bayt) durur.
- `app_session`: `id`, `user_id`, `token_hash` (benzersiz), `created_at`, `expires_at`, `last_seen_at`, `revoked_at`.
- Süre: en çok 30 gün; 7 gün kullanılmazsa da biter.
- Her giriş ve kayıt yeni anahtar üretir; sunulan eski oturum kapatılır. Çıkış `revoked_at` yazar; satır silinmez.
- Veri tabanı oturumu kapatamasa da çıkış çerezi siler ve 200 döner, hata günlüğe yazılır: kullanıcının isteği bu tarayıcıdan çıkmaktır; kapatılamayan oturum en geç 7 gün kullanılmayınca kendiliğinden biter.
- Çerez: `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`, `Domain` yok. Adres `https` ise `Secure` eklenir ve çerez adı `__Host-qk_session` olur; `http` ise ad `qk_session` olur ve sunucu açılışta iki dilde uyarı yazar.
- Kalıba uymayan çerez veri tabanına gitmeden reddedilir.

### 5. Site adresi, çerez güvenliği ve sahte istek koruması

- Yeni zorunlu ayar `APP_ORIGIN`: sitenin tarayıcıda görünen adresi (geliştirmede `http://localhost:4700`). Çerezin `Secure` olup olmayacağı, `Host` denetimi ve istek kaynağı denetimi buna bakar.
- `/api` altındaki her istek, `GET` dahil, `APP_ORIGIN`'in sunucu adını ve kapısını taşıyan bir `Host` başlığıyla gelmelidir (harf büyüklüğü fark etmez; varsayılan kapı, 80 ya da 443, yazılsa da yazılmasa da aynıdır); değilse 403 `origin_rejected`. Bu, DNS yeniden bağlamaya (DNS rebinding) karşı korumadır: başka bir adın bu sunucuya yönlendirildiği bir sayfa kendi adını `Host` olarak gönderir. Önde bir vekil sunucu varsa tarayıcının `Host` başlığını olduğu gibi iletmeli ya da genel adresi yazmalıdır.
- Durum değiştiren her istek (`POST`, `PUT`, `PATCH`, `DELETE`) ayrıca şunları sağlamalıdır: `Content-Type: application/json` (değilse 415); `Origin` başlığı varsa, `Sec-Fetch-Site` ne derse desin, `APP_ORIGIN` ile birebir aynı olmalıdır; `Origin` yoksa `Sec-Fetch-Site: same-origin` gerekir (değilse 403 `origin_rejected`).
- CORS ara katmanı yoktur. `/api/auth/*` yanıtları `Cache-Control: no-store` taşır; bütün yanıtlar `X-Content-Type-Options: nosniff` ve `Referrer-Policy: same-origin` taşır.
- `/api/auth/*` istek gövdesi en çok 8 KiB'tir.
- `https` olmayan kurulum reddedilmez, uyarıyla çalışır.

### 6. Yanlış giriş denemeleri

- Sayaçlar veri tabanındadır (`auth_throttle`: `key_hash`, `window_started_at`, `attempts`). Anahtarlar SHA-256 özeti olarak saklanır; yanlış yazan kişilerin e-postası ya da adresi tabloda açık durmaz.
- Girişte üç sayaç vardır (dördüncüsü kayıt sayacıdır) ve üçünün anahtarı da veri tabanının içinde hesaplanır; çağıran yalnız adres anahtarını verir, e-postaya bağlı anahtarları seçemez:
  - E-posta ve adres çifti: 15 dakikada 5 deneme; başarıda sıfırlanır. Sıradan saldırıyı bu durdurur.
  - Yalnız e-posta: saatte 100 deneme; başarıda sıfırlanır. Bu sayaç, her denemede farklı adres anahtarı gönderilerek çift sayacının atlanmasını durdurur. Sınır bilerek yüksektir: tek bir adresten gelen saldırgan çift sayacı yüzünden saatte en çok 20 deneme yapabildiği için bu sayaçla bir kullanıcıyı kilitleyemez; kilitlemek için çok sayıda adresten kesintisiz saldırı gerekir (beş adres her saatin yaklaşık 15 dakikasını, yirmi ve üzeri adres tamamını kilitler).
  - Adres: 15 dakikada 100 yanlış deneme.
- Davet bağlantısının beşinci bir sayacı vardır (`invite_miss`, karar 0013 §5): adres başına 15 dakikada 30 bulunmayan anahtar. Yalnız davet bulunamayınca sayılır, geçerli bağlantıyı durdurmaz ve ret cevabıyla birlikte kalıcı olur.
- İlk tasarımda çift anahtarını çağıran gönderiyordu; tarafsız denetim, bağlantıyı ele geçiren birinin her denemede anahtarı değiştirerek sınırı tümüyle atlayabildiğini gösterdi.
- Adres anahtarı sunucuda, yalnız sunucu ortamında duran bir gizli anahtarla (`APP_SECRET`) HMAC-SHA256 olarak hesaplanır; veri tabanını okuyabilen biri başka bir adresin anahtarını üretip o adresi kilitleyemez.
- Bilinmeyen e-posta da aynı sayaçtan geçer, aynı yanıtı (`invalid_credentials`) ve yaklaşık aynı süreyi alır: sabit bir sahte tuzla özet hesaplanır.
- Kilitli istemci için özet hesaplanmaz.
- İstemci adresi bağlantının karşı ucudur. Yalnız `TRUST_PROXY=true` ise (varsayılan `false`) `X-Forwarded-For` başlığının en sağdaki değeri kullanılır. IPv6 adresleri /64 öneki üzerinden anahtarlanır.

### 7. E-posta, ad, dil

- E-posta: kırpılır; yalnız yazdırılabilir ASCII; en çok 254 karakter, `@` öncesi en çok 64; tam bir `@`; alan adı boş değil (nokta zorunlu değil, kurum içi kurulumlar için). Yazıldığı gibi saklanır; karşılaştırma yalnız SQL'de `lower()` ile yapılır, JavaScript'te küçük harfe çevrilmez (Türkçe `İ` iki tarafta farklı sonuç verir; denetimde doğrulandı).
- Görünen ad: kırpılır, 1–100 karakter; denetim karakterleri ile görünmez ve yazı yönünü değiştiren karakterler reddedilir (tam liste `db/migrations/README.md` içinde); en az bir harf ya da rakam içerir. Dil: `tr` ya da `en`.

### 8. Uç noktalar

| Uç nokta | İş |
| --- | --- |
| `POST /api/auth/register` | Kayıt; başarılıysa oturum açar. `REGISTRATION_ENABLED=false` ise kapalıdır |
| `POST /api/auth/login` | Giriş |
| `POST /api/auth/logout` | Çıkış; tekrar çağrılabilir |
| `GET /api/auth/me` | Oturumdaki kullanıcı |

Hata kodları: 400 `validation_failed`, 401 `invalid_credentials` ve `not_authenticated`, 403 `origin_rejected` ve `registration_disabled`, 409 `email_taken`, 413 `payload_too_large`, 415 `unsupported_media_type`, 429 `too_many_attempts` (`Retry-After` ile), 503 `service_busy`, 500 `internal_error`.

Girdi Zod ile doğrulanır (zaten bağımlılıktır). Doğrulama ayrıntısı yalnız alan adını ve kuralı söyler, değeri söylemez.

### 9. Günlük

- İstek günlüğü ara katmanı yoktur. Günlükçü isteği, gövdeyi ya da başlıkları hiç almaz; yalnız eşleşen rotanın kalıbı (istemcinin seçtiği ham yol ve sorgu değil; eşleşme yoksa `unmatched`), durum kodu, hata kodu ve kullanıcı kimliği yazılır.
- Veri tabanı hataları yalnız hata sınıfıyla yazılır; ileti ve ayrıntı yazılmaz (parametre değerlerini içerebilir).

### 10. Uygulamanın yapısı

- 3a `pg` ile parametreli çağrı kullanır, tek modülde. Tek bağlantılı yoklama havuzunun yerini ortak bir bağlantı havuzu alır (en çok 10 bağlantı, deyim süresi sınırı 5 sn).
- Kysely 3b ile girer; orada her istek kendi işleminde `set_config(..., true)` ile hesap ve proje kimliğini yazar. Oturum düzeyinde `set` hiçbir zaman kullanılmaz; havuzdaki bağlantı bir isteğin kimliğini sonrakine taşırdı.
- Ekranlar: kayıt, giriş ve giriş yapılmış kullanıcının gördüğü başlangıç sayfası (ad ve çıkış). Görsel dil `docs/07-ekran-taslaklari.md` içindeki ölçü ve renklerdir. Hız hedefleri (karar 0009) ölçülür.
- İki işleme: önce göç, işlevler ve veri tabanı testleri; sonra sunucu ve ekranlar.

## Gerekçe

- Dar işlevler, tabloya yetki vermeden tam gereken işi açar. İki adımlı giriş sayesinde uygulamanın veri tabanı bağlantısını ele geçiren biri özetleri okuyamaz ve çevrimdışı kıramaz.
- Sayacın karşılaştırmayla aynı işlevde ve ondan önce artması, aynı anda gelen yüzlerce isteğin sınırı aşmasını engeller.
- Sunucu tarafında tutulan oturum, çıkışta ve şüpheli durumda gerçekten kapatılabilir.
- `argon2id` parola özetleme için bugün önerilen yöntemdir ve Node'da hazırdır; kendi yöntemimizi yazmayız.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Kiralık giriş hizmeti | Müşterinin kendi sunucusuna, internetsiz kurulum hedefiyle bağdaşmaz; kullanıcı başına ücret |
| Ayrı giriş sunucusu (Keycloak ve benzeri) | Bu aşamada gereğinden ağır; kurulum ve bakım yükü |
| İmzalı, sunucuda izi olmayan oturum çerezi (JWT) | Çıkışta ve şüpheli durumda kapatılamaz |
| `app_user` üzerinde satır düzeyi güvenlik ve tablo yetkisi | Parola özeti ve `mfa_secret` sütunları uygulama rolünün erişimine girerdi |
| Özeti uygulamaya veren, parolayı ve oturumu kullanıcı kimliğiyle yazan işlevler (ilk taslak) | Uygulamanın bağlantısını ele geçiren biri herkesin özetini okur, herkesin parolasını değiştirir, herkes adına oturum açardı |
| Yalnız e-postaya bağlı kilit | E-postası bilinen bir kullanıcı dışarıdan sürekli kilitlenebilirdi |
| Parolalar için gizli ek anahtar (pepper), şimdi | Anahtar kaybolursa bütün parolalar geçersiz olur ve henüz "parolamı unuttum" yok; parola sıfırlama geldiğinde yeniden değerlendirilir |
| Kysely, bu parçada | Altı işlev çağrısı için gereksiz; asıl işi 3b'dedir |

## Kabul edilen risk

Deneme sayaçları, denemeyi yapan veri tabanı işlemi geri alınırsa geri alınır. Uygulamanın veri tabanı bağlantısını ele geçirmiş biri bir denemeyi yapıp sonucu gördükten sonra işlemi geri alarak (ya da sonucu hataya çevirerek) sayaçları hiç artırmadan sınırsız parola deneyebilir. Tarafsız denetim bunu gösterdi (300 deneme, hiçbiri sayılmadı).

- Site üzerinden gelen saldırgan etkilenmez: sunucu her çağrıyı kendi işleminde tamamlar ve sayaçlar eksiksiz çalışır.
- Bağlantıyı ele geçiren biri zaten bütün projelerin verisini okuyabilir (karar 0008); buradaki ek kayıp, kullanıcı parolalarının çevrimiçi denenebilmesidir. Özetler yine okunamaz.
- Kapatmanın yolu bellidir: deneme önce kesin olarak kaydedilir, sonuç ancak ayrı bir işlemde açıklanır (üç adımlı giriş). Bu, yapıyı karmaşıklaştırır ve yeni denetim turları ister.

Proje sahibi 20 Aralık 2026'da bu riski şimdilik kabul etti. Gerçek kullanıcılar gelmeden önce, "parolamı unuttum" özelliğiyle birlikte yeniden ele alınır (`docs/bekleme-listesi.md`).

## Bilinen sınırlar

- Kayıt, e-postanın kayıtlı olduğunu `email_taken` ile söyler; e-posta doğrulaması gelmeden gizlenemez.
- Kayıtlı bir e-postayla kayıt denemesi bir parola özetine mal olur (adresin kayıtlı olduğu ancak özetle birlikte veri tabanına gidince anlaşılır); bu, adres başına saatte 10 kayıtla sınırlıdır.
- Özeti eski parametrelerle saklanmış bir hesapta yanlış parola iki özet hesaplatır ve öteki hesaplardakinden ölçülebilir biçimde uzun sürer; bu, hesabın var olduğunu ve eski parametreler kullandığını ele verir. Deneme sınırı bunu sınırlar.
- Ani yoğunlukta girişin ilk adımı, özet sınırı devreye girmeden 10 bağlantılık havuzda sıraya girer; sağlık denetimi yavaşlar, sunucu ayakta kalır (ölçüm: 200 eşzamanlı giriş, sağlık denetimi ortanca 143 ms, en çok 1,35 sn).
- Uygulamanın bağlantısını ele geçiren biri bir e-postanın kayıtlı olup olmadığını öğrenebilir, parola deneyebilir (yukarıda "Kabul edilen risk"), yeni kullanıcı oluşturabilir ve sayaç satırlarını kilitleyerek girişleri deyim süresi sınırına kadar bekletebilir. Sunucu sürecinin kendisini ele geçiren biri parolaları geçerken görür. Çalınan bir veri tabanı yedeği çevrimdışı kırmaya açıktır; yedeği ve uygulama bağlantısını birlikte ele geçiren biri saklanan özet parçasıyla kırmadan giriş yapabilir (bu yüzden özet parçası ve PHC dizgisi hiçbir yere yazılmaz).
- Dağıtık bir saldırgan adres başına 15 dakikada 5 deneme yapabilir; çok sayıda adresten kesintisiz saldırıyla bir kullanıcının girişini kilitleyebilir (beş adres her saatin yaklaşık 15 dakikasını, yirmi ve üzeri adres tamamını).
- Uygulamanın bağlantısını ele geçiren biri, bildiği ya da henüz kayıt olmamış herhangi bir e-postayı saatte yaklaşık 100 ucuz çağrıyla sürekli kilitli tutabilir.
- Oturum özetini bilen biri o oturumu kapatabilir (çıkış işleviyle ya da kendi girişinde eski oturum olarak sunarak); özet yalnız veri tabanını okuyabilen birinin elindedir.
- Adres sayacı karşılaştırmadan sonra arttığı için, aynı adresten aynı anda gelen yanlış denemeler sınırı bağlantı havuzu büyüklüğü kadar aşabilir.
- ASCII dışı karakter içeren e-posta adresi kabul edilmez.
- `https` olmayan kurulumda parola yerel ağdan şifresiz geçer; kurulum kılavuzunda belirtilmelidir.
- İşlevler göçleri çalıştıran hesabın yetkisiyle çalışır; üretimde bu hesap süper kullanıcı olmamalıdır (karar 0008).
- Süresi dolmuş oturumlar ve sayaç satırları silinmez (kural 4); giriş başına bir oturum satırı, anahtar başına bir sayaç satırı oluşur; tablolar istek sayısıyla büyür ve temizlik sonraki bir karardır.
- "Ad en az bir harf ya da rakam içerir" kuralını iki taraf kendi Unicode tablosuyla uygular: veri tabanı PostgreSQL'in tablosuyla (`select unicode_version()`), API ise Node'un tablosuyla (`process.versions.unicode`). Sürümler farklıysa, yeni sürümde eklenmiş bir harfi (örneğin yeni bir yazı sistemindeki harfi) bir taraf tanır, öteki tanımaz. Bu durumda karar veri tabanınındır: API'nin kabul edip veri tabanının reddettiği görünen ad, firma hesabı adı ya da proje adı, o alan için olağan doğrulama hatasıyla (400) geri döner, sunucu hatası (500) olmaz. Node'un sürümü eskiyse ret önce API'den gelir, yine aynı alan hatasıyla. Kayıtta API, parolanın özetini hesaplamadan önce görünen adı veri tabanına sorar (`qualitek_label_ok`, `auth_register` ile aynı kural): `auth_register` adı reddedince işlem geri alındığı için deneme sayacı da artmaz; bu soru olmasaydı böyle her istek bir parola özetine mal olur ve deneme sınırına hiç takılmazdı. Testler iki tarafın bildiği bütün karakterlerde birebir aynı sonucu şart koşar; sürümler aynıysa hiçbir fark kabul edilmez.

## Bu parçada olmayanlar

- E-posta doğrulama ve "parolamı unuttum": e-posta gönderme altyapısı gerektirir; henüz yok.
- İki adımlı doğrulama, Google ile giriş, kurumsal tek oturum açma: sonraki fazlar.
- Sızdırılmış parola listesiyle karşılaştırma ve üretimde sayfayı sunan katmanın güvenlik başlıkları: bekleme listesi.
- Hesap, proje, davet, proje seçimi: 3b.
