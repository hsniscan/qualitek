---
paths:
  - 'db/**'
  - 'apps/api/src/projects/**'
  - 'apps/api/src/people/**'
  - 'scripts/db-*.ts'
---

# Veri tabanı ve yazma sırası

- `db/migrations/`: sıralı SQL göçleri (İş 2: platform, tanım, kayıt, iş akışı, geçmiş grupları). Çalıştırıcı `scripts/db-migrate.ts` (kodu `db/src/`, paket `@qualitek/db`): `pnpm db:migrate`; uygulama rolünü (`APP_DB_USER`) ve yetki grubunu `qualitek_app_access` oluşturur, `schema_migration` tablosunda sağlama toplamı tutar, değişmiş bir göçte durur. Kurallar `db/migrations/README.md`, kararlar `docs/kararlar/0008-veri-tabani-ve-yalitim-secimleri.md`. Yeni proje tablosu `select qualitek_project_isolation('<tablo>');` çağırır.
- Kalıcı silme (karar 0026 §4.1, `0038_demo_project_purge.sql`): satır silen tek yol `app_project_purge_step()` işlevidir ve yalnız silinmiş deneme projesinde çalışır. Her proje tablosunda iki bekçi vardır (`project_rows_delete_guard`, `project_rows_truncate_guard`); `qualitek_project_isolation` onları da kurar. Yeni proje tablosu ekleyen göç bu işlevi yeniden tanımlar ve tabloyu, gösterdiği tablolardan önceki sıraya yazar; kendine bağlı tabloda önce bağlanan satır silinir. Unutulursa `db/tests/project-purge-guard.test.ts` düşer. Bir proje tablosu bölünürse (partition) her bölüm ayrıca bekçi alır: deyim bekçisi yalnız adı yazılan tabloda çalışır. Bir proje tablosunu gösteren her yabancı anahtar, silinmiş satırları da kapsayan ve anahtarın sorusunu bütün karşılayan bir dizin ister. İşlev yeniden tanımlanırken başındaki `discard plans` ile iki ayar ve "önce bul, sonra sil" biçimi korunur: yoksa PostgreSQL yanlış dizini seçer ve adım süre sınırına takılır (`db/tests/project-purge-plans.test.ts` okunan satırı sayar). Olağan projenin satırını yok eden test kurulumu `deleteBehindGuard` kullanır.
- Yazma sırası (İş 4-4c, `docs/kararlar/0018-yazma-sirasi-ve-bekleme.md`): `db/migrations/0023_project_turn.sql`, `db/src/project-turn.ts`, `apps/api/src/projects/change-slots.ts`. Proje satırını kilitleyen her `app_*` işlevi hesap satırından sonra, proje satırından önce projenin sıra kilidini de alır (tekil, işlem düzeyinde). Kayıt yazan kapsam onu bağlantı tutmadan bekler. Kilit alan ve kayıt yazmayan her yazan rota `changes.run({ key, person }, ...)` ile yer ister (`person` her zaman oturumdaki kişidir; sınır kişi başınadır, bir kişi başkasının sırasını dolduramaz): proje rotasında bunu `projectRoute` yapar, proje dışındaki rota kendisi yazar ve `busy.test.ts` tablosuna eklenir. Yer içinde ya da kapsam içinde yer istenmez.
