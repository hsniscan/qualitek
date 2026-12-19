# Göç dosyaları

Veri tabanı şemasındaki her değişiklik bu klasörde sıralı bir SQL dosyasıdır. İlk göçler İş 2'de yazılır; şu an klasör boştur.

## Adlandırma

```
NNNN_kisa_aciklama.sql
```

- `NNNN`: dört haneli, sıfırla doldurulmuş sıra numarası (`0001`, `0002`, ...). Sıra yalnız bu numarayla belirlenir; tarih ya da dosya zamanı kullanılmaz.
- `kisa_aciklama`: İngilizce, `snake_case` (örnek: `0001_platform_tables.sql`).
- Numara atlanmaz ve iki dosya aynı numarayı taşımaz.

## Kurallar

- Uygulanmış bir göç dosyası değiştirilmez; düzeltme yeni bir göçle yapılır.
- Her göç tek bir amaç taşır ve boş veri tabanında baştan sona, sırayla çalışabilmelidir.
- Proje verisi taşıyan her yeni tablo `account_id` ve `project_id` sütunlarını ve satır düzeyi güvenlik kuralını aynı göçte alır (`CLAUDE.md`, kural 3).
