# Göç dosyaları

Veri tabanı şemasındaki her değişiklik bu klasörde sıralı bir SQL dosyasıdır. Kararlar: `docs/kararlar/0008-veri-tabani-ve-yalitim-secimleri.md`.

## Çalıştırma

```
pnpm db:up        # PostgreSQL 18'i başlatır
pnpm db:migrate   # bekleyen göçleri uygular; tekrar çalıştırmak zararsızdır
```

Başka bir veri tabanına: `pnpm db:migrate --database <ad>` ya da `MIGRATE_DB_NAME=<ad>`. Testler (`pnpm test:db`) her çalıştırmada kendi geçici veri tabanını açar, göçleri bu çalıştırıcıyla uygular ve sonunda siler.

## Çalıştırıcının kuralları

Çalıştırıcı `scripts/db-migrate.ts`, kodu `db/src/migrator.ts`.

- Yönetici hesapla (`POSTGRES_*`) bağlanır. Uygulama hiçbir zaman bu hesabı kullanmaz.
- Göçlerden önce iki rolü oluşturur ya da günceller: yetkilerin verildiği, giriş yapamayan `qualitek_app_access` grubu ve API'nin bağlandığı uygulama rolü (`APP_DB_USER`, parolası `APP_DB_PASSWORD`; `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION`, `CONNECTION LIMIT -1`, `VALID UNTIL 'infinity'`, grubun üyesi). `APP_DB_USER` yönetici hesapla aynıysa durur.
- Parolayı düz metin göndermez: SCRAM-SHA-256 özetini kendisi hesaplar ve onu gönderir. Tuz her çalıştırmada yenidir; rolün saklı parolası her çalıştırmada aynı parolayla yeniden yazılır.
- `APP_DB_USER` adında bir rol zaten varsa, ancak süper kullanıcı değilse, `BYPASSRLS`/`CREATEDB`/`CREATEROLE`/`REPLICATION` taşımıyorsa, hiçbir nesnenin sahibi değilse, `qualitek_app_access` dışında hiçbir rolün üyesi değilse, hiçbir rol onun üyesi değilse, kendi adına yetki, satır kuralı ya da rol ayarı taşımıyorsa benimser. Var olan `qualitek_app_access` grubunu da denetler: `NOLOGIN`, yönetici niteliksiz, hiçbir rolün üyesi değil, sahibi olduğu nesne, rol ayarı ve satır kuralı yok, tek üyesi `APP_DB_USER`. Biri tutmazsa hiçbir şeyi değiştirmeden nedenini söyleyip durur. Rolü adıyla anan bir satır kuralı (`TO <rol>`) sunucudaki her veri tabanında sayılır; böyle bir kural varsa çalıştırıcı her veri tabanında durur ve iletisi bunu söyler (aşağıda, Kurallar). `APP_DB_USER` değiştirilmiş ve eski rol hâlâ grubun üyesiyse eski rolü kendisi çıkarmaz; işletmeci onu kaldırır (`drop role`) ya da gruptan çıkarır (`revoke qualitek_app_access from ...`). Boş, yalnız boşluk ya da denetim karakteri içeren parolayı reddeder.
- Uygulanan her dosyayı `schema_migration` tablosuna yazar: ad, sha256, zaman. Uygulama rolü bu tabloyu okuyamaz.
- Her bekleyen dosyayı kendi işleminde uygular; dosya hata verirse yalnız o dosya geri alınır ve çalıştırıcı durur.
- Kendi işlem denetimi deyimini içeren dosyayı (`BEGIN`, `START TRANSACTION`, `COMMIT`, `END`, `ROLLBACK`, `ABORT`, `PREPARE TRANSACTION`) hiçbir şey çalıştırmadan, dosyanın adını söyleyerek reddeder; yoksa dosya yarım uygulanıp kaydedilmeden kalırdı. Tarayıcı yorumları, metinleri, tırnaklı adları ve dolar tırnaklı gövdeleri PostgreSQL'in sözcük kurallarına göre atlar (`--` yorumu satır sonunda, `\n` ya da `\r`'de biter; ASCII dışı harfler ad ve dolar etiketi karakteridir; `standard_conforming_strings` açık varsayılır) ve her deyimin yalnız ilk iki sözcüğüne bakar. Bilinen yanlış alarmlar: `BEGIN ATOMIC` gövdeleri ve `ROLLBACK TO SAVEPOINT` de reddedilir.
- Danışma kilidi alır: aynı veri tabanında iki çalıştırıcı üst üste binmez.
- Uygulanmış bir dosya değişmiş ya da silinmişse hiçbir şey uygulamadan durur. Sağlama toplamı satır sonları LF'ye çevrilerek hesaplanır.
- Dosyanın başındaki UTF-8 BOM'u (U+FEFF) okurken atar; tarama ve sağlama toplamı BOM'suz metin üzerinden yapılır, BOM eklemek ya da çıkarmak dosyayı değişmiş saydırmaz.
- Bekleyen dosya yoksa hiçbir şey yapmaz ve 0 ile çıkar.

## Adlandırma

```
NNNN_kisa_aciklama.sql
```

- `NNNN`: dört haneli, sıfırla doldurulmuş sıra numarası (`0001`, `0002`, ...). Sıra yalnız bu numarayla belirlenir; tarih ya da dosya zamanı kullanılmaz.
- `kisa_aciklama`: İngilizce, `snake_case` (örnek: `0001_platform_tables.sql`).
- Numara atlanmaz ve iki dosya aynı numarayı taşımaz; çalıştırıcı bunu denetler.

## Kurallar

- Uygulanmış bir göç dosyası değiştirilmez; düzeltme yeni bir göçle yapılır.
- Her göç tek bir amaç taşır ve boş veri tabanında baştan sona, sırayla çalışabilmelidir.
- Göç dosyası `BEGIN`, `COMMIT`, `ROLLBACK` gibi işlem denetimi deyimi içermez; işlemi çalıştırıcı açar ve kapatır. SQL standardı işlev gövdesi (`BEGIN ATOMIC ... END`) kullanılmaz (tarayıcı onu işlem denetimi sayar); işlev gövdeleri `$$` içinde yazılır.
- Göç dosyası parola ya da uygulama rolünün adını içermez; yetkiler `qualitek_app_access` grubuna verilir.
- Her yeni işlev ve yordam için `revoke all on function <ad>(<argümanlar>) from public;` yazılır (0001'deki `alter default privileges` bunu yeni işlevler için zaten yapar; açık yazmak okuyana söyler). Uygulama rolünün çalıştırabildiği ya da kullanabildiği her görünüm, somut görünüm, yabancı tablo, dizi ve işlev `db/tests/helpers/exposure.ts` içindeki izin listesine gerekçesiyle eklenmedikçe katalog testi düşer.
- Proje ya da hesap içindeki iki tablo arasındaki her yabancı anahtar `project_id`'yi (hesap düzeyindeki üst tablolarda `account_id`'yi de) iki yanda eşler; katalog testi bunu bütün yabancı anahtarlarda denetler. Ayrık tutulan tek üst tablo `app_user`'dır.
- Proje verisi taşıyan her yeni tablo `account_id uuid not null` ve `project_id uuid not null` sütunlarını, projeye `(project_id, account_id)` bileşik yabancı anahtarını taşır ve aynı göçte `select qualitek_project_isolation('<tablo>', array['<değişmez sütun>', ...]);` çağrılır (geçmiş tablosuysa `select qualitek_project_isolation('<tablo>', append_only => true);`): satır düzeyi güvenlik açılır ve zorlanır, yalıtım kuralı ve uygulama yetkileri verilir: `SELECT`, `INSERT` ve yalnız adı sayılmış sütunlarda `UPDATE`; silme yok (`CLAUDE.md`, kural 3 ve 4).
- `UPDATE` hiçbir tabloya bütün olarak verilmez. `id`, `account_id`, `project_id`, `created_at`, `created_by` hiçbir tabloda güncellenemez; tabloya özgü değişmez sütunlar yardımcı işleve verilir. Var olan bir tabloya sütun ekleyen göç, sütun güncellenebilir olmalıysa `grant update (<sütun>) on <tablo> to qualitek_app_access;` yazar; yardımcı işlevi ikinci kez çağırmaz (önceki değişmez sütunları bilmez).
- Proje kimliği taşımayan bir tablo ancak `db/tests/helpers/catalog.ts` içindeki muafiyet listesine gerekçesiyle eklenerek kurulabilir; yoksa yalıtım testi düşer. Muaf tablo ya satır düzeyi güvenliği açık ve zorlanmış taşır ya da uygulama rolüne hiçbir yetki vermez. Tablolar yalnız `public` şemasında değil, sistem dışındaki bütün şemalarda aranır. Yeni proje tablosu için `db/tests/helpers/seed.ts` içine bir satır üreticisi de eklenir.
- Uygulama rolüne `DELETE` ya da `TRUNCATE` verilmez.
- Satır kuralı hiçbir zaman belirli bir role yazılmaz (`create policy ... to <rol>` yok); kural bütün rollere uygulanır. Grubu ya da giriş rolünü adıyla anan bir kural `pg_shdepend`'de sunucu genelinde bir kural bağı bırakır; çalıştırıcı bundan sonra rolü her veri tabanında reddeder. Yalıtım testi de kuralın bütün rollere uygulandığını şart koşar.
- Tabloların sahibi göçleri çalıştıran roldür; tablo ve sütun yetkileri yalnız `qualitek_app_access` grubuna verilir, `PUBLIC`'e ya da başka bir role hiçbir zaman (katalog testi `db/tests/acl-guards.test.ts`). `alter default privileges` yalnız 0001'deki satırdır; tabloları, dizileri ya da işlevleri gruba veya `PUBLIC`'e açan bir varsayılan yetki yazılmaz.
- Tetikleyiciler bir kural ihlalini kendi kodlarıyla bildirir, yetki hatasıyla (`42501`) değil: `QK001` yalnız ekleme alan tablo (`record_change`), `QK002` karar verilmiş, donmuş satır (`qualitek_frozen_once_set`), `QK003` bir kez yazılan sütun (`qualitek_write_once`). Yeni bir kural tetikleyicisi `QK` sınıfında yeni bir kod alır ve buraya yazılır.

## Göçler

| Dosya                          | İçerik                                                                                                                                                                                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `0001_platform_tables.sql`     | İşlevlerin `PUBLIC`'e kapalı doğması; yalıtım ve sütun yetkisi yardımcı işlevleri; karar verilen satırı donduran ve bir kez yazılan sütun tetikleyici işlevleri; `account`, `app_user`, `account_member`, `project`, `party`, `project_member`, `invitation` |
| `0002_definition_tables.sql`   | `definition_version` (yalnız ekleme), `definition_patch` (durum ve karar kısıtları, geri alma satırı ve tek geri alma; karardan sonra donar), `package`; projenin geçerli tanım bağı                                                                         |
| `0003_operation_table.sql`     | `operation`                                                                                                                                                                                                                                                  |
| `0004_record_tables.sql`       | `record`, `record_link` (silme sütunlu), `record_row`, `record_key_history`, `sequence_counter` ve temel dizinler                                                                                                                                            |
| `0005_workflow_tables.sql`     | `step_instance` (ayrılmalı görev, durum ve karar kısıtları, deneme başına tek karar, onaya bağlı geri alma satırı; karardan sonra donar), `step_point`, `state_history`                                                                                      |
| `0006_record_change_table.sql` | `record_change` ve yalnız ekleme alan tetikleyiciler                                                                                                                                                                                                         |
