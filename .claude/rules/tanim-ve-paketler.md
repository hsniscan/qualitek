---
paths:
  - 'schema/**'
  - 'packages/**'
  - 'tools/**'
  - 'libs/definition/**'
  - 'scripts/definition-*.ts'
---

# Tanım, paketler ve doğrulayıcılar

- `schema/definition.schema.json`: proje tanımının JSON Schema'sı.
- `schema/package.schema.json`: paket dosyasının (`package` başlığı, `extend_record_types`, `extend_roles`) JSON Schema'sı.
- `packages/core/`, `packages/welding/`, `packages/piping/`: hazır paketler. Her klasörde `package.json` başlığı ve modül başına bir JSON dosyası; geçerli kaynak bunlardır. Paket, modül ve proje tanımı ilişkisi `docs/kararlar/0002-modul-ve-paket-modeli.md` içindedir.
- `packages/example.project.json`: proje iskeleti (ad, diller, nötr taraflar, 3D zemin yer tutucusu, kurulacak paketler).
- `tools/compose.py`: iskeleti ve paketleri tek proje tanımında birleştirir; çıktı `packages/_build/example.definition.json` kaynak değildir, her an yeniden üretilir (TypeScript karşılığı `scripts/definition-compose.ts`, çıktısı bayt bayt aynıdır). Çalıştırma: `python3 tools/compose.py packages/example.project.json`
- `tools/validate.py`: şema, çapraz atıf, sahiplik, atıf kuralı, paket bağımlılığı ve kimlik çakışması doğrulayıcısı. Çalıştırma: birleştirilmiş tanım için `python3 tools/validate.py packages/_build/example.definition.json`, tek paket için `python3 tools/validate.py --package packages/<id>`
- `tools/ownership.py`: `validate.py`'nin kullandığı sahiplik ve atıf kuralı denetimleri.
- `tools/parts.py`, `tools/id_checks.py`: birleştirme aracı ile doğrulayıcının ortak kullandığı parça dolaşımı ve yinelenen kimlik denetimi.
- `tools/break_tests.py`: doğrulayıcının yakalaması gereken bozuk tanımlar; her biri yakalanmalıdır.
- `tools/value_types.py`, `tools/role_access.py`: İş 1'de kapanan üç sınırın denetimleri (koşul değerlerinin tipi, rolün modüle ve kayda erişimi, ayrılmalı görevde ikinci kişi; kesin denetim için `--role-members`).
- `tools/party_access.py`, `tools/role_fields.py`, `tools/visibility.py`, `tools/visibility_checks.py`: yetki katmanının tanım kuralları (İş 4-1a, `docs/kararlar/0014-yetki-katmani.md`): kaydın hangi firmaya açıldığı (`party_access`), rolün gizli, görünür ve salt okunur alanları, gizliliğin hesaplanan alanlara bulaşması. TypeScript karşılıkları `libs/definition/src/validator/`. Dar kapsamlı rolün yetki taşıdığı her tür o kapsama bir yolla açılmalıdır (`role_scope_undefined`, olağan doğrulamanın parçası; 4-1b'den önceki paket sürümleriyle kurulmuş projenin tanımı bu yüzden değiştirilemez). Sınama durumları `tools/fixtures/` içindedir, iki dil aynı dosyaları okur; `access_example.json` hazır paketlerin üstüne dosyaları kapalı tutan sıkı biçimi yazar (motorun `whole` testleri ve hız ölçümü).
- `tools/lookups.py`, `tools/lookup_writes.py`, `tools/reads_as.py`, `tools/folded.py`: kural tablosunda satır arama (`lookup.match`), bulunan satırdan yazılan değer (`prefer`, `row`) formun cümlesi (`reads_as`) ve katlı gelen bölümü (`folded`) denetimleri (karar 0023 §3 ile §5). Hazır NDT kuralı sayfasının beklenenleri `libs/engine/tests/ready-ndt-rules.test.ts`, yöntemlerin, göstergelerin ve oranı 100 yapan kurallarınki `ready-ndt-methods.test.ts` içinde elle tutulur. Bozma testleri `tools/break_rule_table.py`. TypeScript karşılıkları `validator/lookups.ts`, `validator/lookup-writes.ts`, `validator/reads-as.ts` ve `validator/folded.ts`; cümleyi yalnız motordaki `records/model/sentence.ts` kurar, ekran ve sunucu onu çağırır.
- `tools/list_conditions.py`: tablonun `where` koşulu ile hazır süzgecinde listenin çalıştıramayacağı koşulu reddeder (karar 0021, "Bilinen sınırlar"; yer numarasız `alan[i]` ve 4 bağdan uzun yol dahil). Bozma testleri `tools/break_lists.py`; TypeScript karşılığı `validator/list-conditions.ts`, eski tanımlar için motordaki emniyeti `isListable` (`records/model/condition.ts`). `conditionSql` yeni bir koşulu çalıştırınca üçü birlikte gevşetilir.
- `tools/cell_entry.py`: türün `describe` ve tablonun `new_row` yazımının denetimleri (karar 0024 §3, §5). Yapılmış işin tarihi `"happened": true` taşır (yalnız şema denetler); pakete tarih ekleyen iş onu `ready-roles-writes.test.ts` içindeki iki listeden birine yazar. Bozma testleri `tools/break_cell_entry.py`; TypeScript karşılığı `validator/cell-entry.ts`.
- `tools/archived_fields.py`: kaldırılan sütunların arşivi, `record_types.<tür>.archived_fields` (karar 0031 §9, 6b-2 Adım 4). Arşivi yalnız kaldıran ve geri getiren hesap okur: bir kayıt türünün bütününü dolaşan yeni kod `archived_fields` bölümünü atlar; bunu `libs/engine/tests/tables/archived-fields.test.ts` arar. Bozma testleri `tools/break_archived.py`; TypeScript karşılığı `validator/archived-fields.ts`.
- Kartın ortak düzeni, `record_types.<tür>.card_layout` (karar 0032, 7c): kartta olmayan ad hata sayılmaz; şemanın söyleyemediğini `tools/card_layouts.py` ve `validator/card-layouts.ts` denetler; pakette yazılamaz. Bozma testleri `tools/break_card_layout.py` ve `break-cases-card-layout.ts`.
- Projede yazılan seçenek listesi `option_lists.<id>.custom: true` (karar 0031, 6b-3): pakette yazılamaz. Bozma testleri `tools/break_custom_lists.py`. Bir modülün başka bir modülün parçasını anıp anamayacağını TypeScript'te yalnız `moduleMayName` söyler.
- Tablonun ortak düzeni, `views.<görünüm>.layout` (karar 0031, 6b-6): biçimini yalnız şema denetler, tabloda olmayan yol hata sayılmaz; pakette yazılamaz (`tools/compose.py`, `compose/package-load.ts`). Bozma testleri `tools/break_layout.py` ve `break-cases-layout.ts`.
- `tools/parity_cases.py`: bozma testlerini ve şema bozmalarını dosyaya yazar, Python sonucunu kaydeder; `pnpm check:parity` bunu kullanır.
- `libs/definition/`: tanım kitaplığı (TypeScript; şema, çapraz atıf, sahiplik, birleştirme, üretilen tipler, yama uygulayıcı `applyPatch`; yama biçimi `docs/kararlar/0006-tanim-yamasi-bicimi.md` içinde; sıralı bağın yer adlarını, tek satırlık birleşik ad dahil, yalnız `placeNames` verir). Bozma testlerinin TypeScript karşılığı `src/testing/break-cases.ts`. Denetimler: `pnpm check:definition` (birleştirir ve doğrular), `pnpm check:parity` (Python ile aynı sonuç), `pnpm codegen:definition` (şema değişince tipleri yeniden üretir).
- Üç Python denetiminin hepsi: `pnpm check:py` (`python3` ya da `python` hangisi varsa onu seçer; Windows'ta elle çalıştırırken `python3` yerine `python` yazılır).
