# Qualitek başlangıç paketi

Bu klasör, Qualitek'in kod deposunun başlangıç içeriğidir. Kod henüz yok; tasarım dokümanları, makinece okunur şema, boru paketinin tanımı, doğrulayıcı ve Faz 1 iş listesi var.

## İçindekiler

| Yol | Ne |
| --- | --- |
| `CLAUDE.md` | Claude Code'un her oturumda okuduğu proje kuralları |
| `docs/01-mimari.md` | Motor mimarisi ve yol haritası |
| `docs/02-gereksinim-listesi.md` | Boru paketinin gereksinimleri |
| `docs/03-tanim-semasi.md` | Proje tanımının biçimi |
| `docs/04-veri-tabani-semasi.md` | Tablolar, yalıtım, ilk hız denemesi |
| `docs/05-faz1-is-listesi.md` | Faz 1'in sıralı işleri ve kabul ölçütleri |
| `docs/06-paket-yazimi-notlari.md` | Boru paketi yazılırken verilen kararlar |
| `docs/07-ekran-taslaklari.md` | Ekran taslaklarının bağlantısı ve tasarım dili |
| `docs/kararlar/` | Karar kayıtları |
| `docs/bekleme-listesi.md` | İlk sürümde olmayan fikirler |
| `schema/definition.schema.json` | Proje tanımının JSON Schema'sı (geçerli kaynak) |
| `schema/package.schema.json` | Paket dosyasının JSON Schema'sı |
| `packages/core/`, `packages/welding/`, `packages/piping/` | Hazır paketler: başlık ve modül başına bir dosya |
| `packages/example.project.json` | Örnek proje iskeleti; hangi paketlerin kurulacağını söyler |
| `tools/` | Python doğrulayıcı (`validate.py`; sahiplik ve atıf kuralı denetimleri `ownership.py` içinde), bozma testleri, birleştirme aracı (`compose.py`) |
| `bench/` | 100.000 kayıtlı hız denemesinin betikleri ve ilk sonuçları |

## Başlarken

1. Boş bir Git deposu aç ve bu klasörün içeriğini içine koy; ilk işlemeyi yap.
2. Doğrulayıcının çalıştığını gör: `pip install jsonschema`, sonra paketleri birleştir ve doğrula: `python tools/compose.py packages/example.project.json` ve `python tools/validate.py packages/_build/example.definition.json`. Tek bir paketi doğrulamak için: `python tools/validate.py --package packages/<id>`
3. Depoda Claude Code'u aç ve ilk işi ver:

   > docs/05-faz1-is-listesi.md içindeki İş 0'ı yap. Başlamadan önce CLAUDE.md'yi ve işin "Oku" satırındaki dosyaları oku. Kabul ölçütlerinin her biri için test yaz; bittiğinde nasıl deneyeceğimi anlat.

4. Her iş bittiğinde kabul ölçütlerini kendin dene, sonra sıradaki işi ver. Bir oturumda bir iş.

## Kurallar

Depoya gerçek proje verisi (çizim, weld log, kişi ya da firma adı) koyma. Testler uydurma veri kullanır.
