---
paths:
  - 'db/**'
  - 'apps/api/src/projects/**'
  - 'apps/api/src/people/**'
  - 'scripts/db-*.ts'
---

# Veri tabanı ve yazma sırası

- `db/migrations/`: sıralı SQL göçleri (İş 2: platform, tanım, kayıt, iş akışı, geçmiş grupları). Çalıştırıcı `scripts/db-migrate.ts` (kodu `db/src/`, paket `@qualitek/db`): `pnpm db:migrate`; uygulama rolünü (`APP_DB_USER`) ve yetki grubunu `qualitek_app_access` oluşturur, `schema_migration` tablosunda sağlama toplamı tutar, değişmiş bir göçte durur. Kurallar `db/migrations/README.md`, kararlar `docs/kararlar/0008-veri-tabani-ve-yalitim-secimleri.md`. Yeni proje tablosu `select qualitek_project_isolation('<tablo>');` çağırır.
- Yazma sırası (İş 4-4c, `docs/kararlar/0018-yazma-sirasi-ve-bekleme.md`): `db/migrations/0023_project_turn.sql`, `db/src/project-turn.ts`, `apps/api/src/projects/change-slots.ts`. Proje satırını kilitleyen her `app_*` işlevi hesap satırından sonra, proje satırından önce projenin sıra kilidini de alır (tekil, işlem düzeyinde). Kayıt yazan kapsam onu bağlantı tutmadan bekler. Kilit alan ve kayıt yazmayan her yazan rota `changes.run({ key, person }, ...)` ile yer ister (`person` her zaman oturumdaki kişidir; sınır kişi başınadır, bir kişi başkasının sırasını dolduramaz): proje rotasında bunu `projectRoute` yapar, proje dışındaki rota kendisi yazar ve `busy.test.ts` tablosuna eklenir. Yer içinde ya da kapsam içinde yer istenmez.
