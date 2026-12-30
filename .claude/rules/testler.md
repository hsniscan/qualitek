---
paths:
  - 'db/tests/**'
  - 'e2e/**'
  - 'bench/**'
---

# Testler ve ölçüm

- `db/tests/`: gerçek PostgreSQL'de veri tabanı testleri, `pnpm test:db` (çalışan bir veri tabanı gerekir; her çalıştırma kendi geçici veri tabanını açıp siler). Yalıtım testi tabloları katalogdan okur; muafiyet listesi `db/tests/helpers/catalog.ts`, her proje tablosunun satır üreticisi `db/tests/helpers/seed.ts` içindedir.
- `e2e/`: tarayıcı testleri (`docs/kararlar/0016-tarayici-testleri.md`), `pnpm test:e2e`; bilgisayardaki Chrome ve çalışan bir veri tabanı gerekir, `pnpm check` içinde değildir, sürekli tümleştirmede ayrı iştir. Her test dosyası `installationName` ile kendi kurulumunu (geçici veri tabanı, derlenmiş API ve web, boş kapılar) açar; güvenlik kuralları gerçektir, bu yüzden bir dosya en çok 10 kişi kaydeder. Öğe rolü ve Türkçe adıyla bulunur; sabit bekleme ve yeniden deneme yok. Beklenen her ret (4xx) `expectRefusal` ile tam adıyla söylenir; söylenmeyen de, söylenip gelmeyen de testi düşürür. Parola ve davet anahtarı `Secret` içinde taşınır. Koşunun yazdığı her şey `e2e/dist/` altındadır.
- `bench/`: 100.000 kayıtlı hız denemesi; sonuçlar `docs/04-veri-tabani-semasi.md` içinde. `bench/access/`: yetki süzgecinin hız ölçütü, sonuçlar karar 0014 §8 içinde. `bench/grid/`: kayıt tablosunun tarayıcıda sınanması ve ölçümü (veri tabanı istemez). `bench/card-design/`: "Kartı düzenle"nin hızı, e2e kurulumuyla (derlenmiş site, geçici veri tabanı, gerçek Chrome); tarayıcı testleriyle aynı anda koşulmaz, sonuçlar karar 0032 D13 içinde.
