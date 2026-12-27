---
paths:
  - 'libs/engine/src/tables/**'
  - 'libs/engine/tests/tables/**'
  - 'apps/api/src/projects/tables/**'
  - 'apps/web/src/table-design/**'
  - 'apps/web/src/modules/*design*'
  - 'db/migrations/003*.sql'
  - 'db/tests/table-*.ts'
  - 'db/tests/helpers/table-change.ts'
---

# Tabloyu düzenle

- `libs/engine/src/tables/`: tabloya sütun eklemenin hesabı (6b-1 Adım 2, `docs/kararlar/0031-tabloyu-duzenle.md` §3 ile §5), saf TypeScript. `parseNewColumn` isteği (niyet) denetler, `planAddColumn` yamayı, ters yamayı, yeni tanımı ve etkiyi ya da ret kodunu verir, yerleri `columnPlaces`, tanımın bugünün kurallarından geçip geçmediğini `isOutdated` söyler. "Dış rol" ölçütü yalnız `isOutsideRole` işlevindedir. Eklenen alanın dış role söylenmediğini `tests/tables/outside-random.test.ts` arar (uzun koşu: `COLUMN_ROUNDS=400`): kişiye tanımdan bir şey söyleyen yeni işlev, aynı klasördeki `everythingToldTo` içine de yazılır.
- Tabloya sütun, sunucu ve veri tabanı (6b-1 Adım 3, aynı karar §5, §7): `apps/api/src/projects/tables/` ve `db/migrations/0031_table_columns.sql`. Üç rota (`GET .../views/:viewId/design`, `POST .../columns`, `.../columns/revert`), türü `roles`; ret kodları `outcomes.ts` içindeki tek tablodadır; üçü de isteyen kişinin kimliğini (`person`) ister ve `samePerson` sorar. Sürümü, yamayı ve işlemi rol değişikliğinin `roles/change-sql.ts` işlevleri yazar; ikisini `definition_patch.about_table` ayırır, `definition_patch` okuyan yeni sorgu hangisini istediğini söyler. Geçerli tanımı burada yalnız `app_definition_activate_table` yazar: iki sürümün farkı izin listesinden taşarsa `invalid_patch` (500) verir, yama yeni bir yere yazacaksa `app_table_added_field` yeni göçle genişler. "Sütuna yazıldı mı" yalnız `app_column_is_written` ile sorulur. Dış kişinin veri tabanından gelen cevapları `outside.db.test.ts` içinde, hiç olmayan alanınkiyle karşılaştırılır: alan adı alan yeni kayıt sorusu oraya da yazılır. Testlerde `test-support/table-projects.ts`; hız `node bench/records/run.ts --columns`.
- Sütunun adı (6b-2 Adım 2, aynı karar, "6b-2'nin tarifi"): hesap `tables/rename.ts`, adı burada değişebilen sütunu yalnız `ownColumns` söyler; sunucu `projects/tables/rename.ts`, göç `0032_column_labels.sql`. `app_definition_activate_table` izinli farkları tek tek tanır ve geri almada iki koşulu birden arar (sonuç üst belgeye eşit, geçiş izinli fark); yeni bir tablo değişikliği ikisine de yazılır. "Kaç kayıtta dolu" sayısını yalnız `filledCount` ve `filledCounts` verir; bağın değeri `data` içinde değildir, ayrı sayılır.
- "Tabloyu düzenle" paneli (6b-1 Adım 4, aynı karar §2, §5): `apps/web/src/table-design/`; ne yaptığını ve hangi isteğin ne zaman gittiğini yalnız `design-run.ts` söyler, kodu düğmeye basılınca yüklenir (`modules/use-design-panel.tsx`). Özet gösterilmeden onay gitmez; aynı sütun hep aynı istek kimliğiyle sorulur. "Geri al"ın yanındaki ad da geri aldığı değişiklik de yalnız `changeOf` işlevinden gelir. Panele yeni bir ret kodu gelince cümlesi `design-text.ts` içine yazılır (genel metinler rolden söz eder). Türler, birimler ve ad kuralı sunucununkiyle aynı kalmalıdır (`column-draft.test.ts` karşılaştırır). Her değişiklik (`Change`: ekle, ad değiştir) `design-run.ts` içindeki tek akıştan geçer; durum ve `changeOf` `design-state.ts` içindedir. Formun ekranda okunan yeni bir yazısı `modules/window-lock.ts` içindeki `TEXTS` listesine yazılır, yoksa ad değişince açık pencereler kilitlenir.
