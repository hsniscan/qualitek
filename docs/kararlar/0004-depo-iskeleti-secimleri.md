# 0004: Depo iskeleti seçimleri

Durum: **onaylandı** (19 Aralık 2026). İş 0 sırasında verilen ve sonraki bütün işleri biçimlendiren seçimler.

## Bağlam

İş 0 depo iskeletini kurdu. `CLAUDE.md` dili, çatıları ve veri tabanını belirliyor, ama araç zincirinin ayrıntılarını bırakıyor. Aşağıdaki seçimler her çalışma alanını etkilediği için kayda geçirildi.

## Karar

| Konu | Karar | Gerekçe |
| --- | --- | --- |
| Çalışma alanları | pnpm çalışma alanları: `apps/web`, `apps/api`, `libs/definition`, `libs/engine` | Tek kilit dosyası, kitaplıklar arası doğrudan bağımlılık |
| TypeScript sürümü | 6.0, en yeni 7 değil | `typescript-eslint` henüz 7'yi desteklemiyor. Desteklediğinde yükseltilir |
| TypeScript'in çalıştırılması | Geliştirmede Node `.ts` dosyalarını doğrudan çalıştırır; ayrı çalıştırıcı araç yok. Bu yüzden yalnız silinebilir sözdizimi kullanılır: `enum`, `namespace` ve parametre özelliği yazılmaz | Bir bağımlılık ve bir derleme adımı eksilir |
| Kitaplıkların dışa açılması | Çalışma alanı kitaplıkları kaynak dosyalarını dışa açar, derlenmiş çıktıyı değil | Geliştirme, test ve tip denetimi kitaplıkları önce derlemeyi gerektirmez; kitaplıktaki değişiklik anında görünür |
| Test | Vitest, bütün çalışma alanlarında | Vite ile aynı yapılandırma |
| Kod denetimi ve biçim | ESLint (tip bilgili, sıkı kurallar) ve Prettier. `console` kullanımı ve arayüzde sabit metin kural olarak yasak | "Arayüzde sabit yazılmış metin olmaz" kuralı gözle değil araçla denetlenir |
| Sabit metin kuralının aracı | ESLint'in yerleşik kuralıyla yazıldı; `eslint-plugin-react` eklenmedi, çünkü ESLint 10'u desteklemiyor |
| Kitaplıkların üretimde çalışması | Derlenmiş API kitaplığı kaynak dosyasından yükler; Node tipleri kendisi siler. Kitaplıkların `build` adımı yalnız derlenebildiklerini sınar |
| Arayüz metinleri | Tek bir tipli modül: her anahtar için Türkçe ve İngilizce etiket. Çeviri kitaplığı yok | İhtiyaç iki dil ve düz metin; kitaplık gerektiren bir şey çıkarsa yeniden bakılır |
| API yanıt zarfı | Her yanıt `{ success, data, error }`; `error` ya boştur ya da `{ code, details }`. `code` sabit bir makine kodudur, arayüz onu etikete çevirir | Hata metni sunucuda yazılmaz; alan düzeyi ayrıntı sonradan eklenirken biçim değişmez |
| Ortam değişkenleri | API kendi adlarını okur (`APP_DB_*`); Compose'un yönetici hesabı ayrı adlardadır (`POSTGRES_*`). API açılırken değişkenleri şemayla denetler, eksik olanı adıyla söyleyip durur, değerini yazmaz | Değişmez kural 3: uygulama tablo sahibi olmayan kullanıcıyla bağlanır. İki hesap İş 2'de ayrışır; adlar şimdiden ayrıdır |
| Sağlık ucu | `GET /api/health` veri tabanına ulaşılamasa da yanıt verir: `status: "degraded"`, `database: "unreachable"` | İzleme ve kurulum sorunlarının ayırt edilmesi |
| Sorgu katmanı | Kysely İş 2'de gelir; İş 0'da sağlık denetimi için yalnız `pg` var | Gerekmeden bağımlılık eklenmez |
| Sürüm sabitleme | Node 24 ve pnpm 11, `engines`, `.nvmrc` ve `packageManager` ile | Herkes aynı sürümle çalışır |
| Varsayılan kapılar | Web 4700, API 4710, PostgreSQL 54320; hepsi yalnız 127.0.0.1'e bağlı ve `.env` ile değişir | Yaygın kapılarla çakışmaz; veri tabanı ağa açılmaz |

## Vazgeçilen seçenekler

| Seçenek | Neden vazgeçildi |
| --- | --- |
| TypeScript 7 | Kod denetim aracı desteklemiyor; denetimsiz çalışmak daha büyük kayıp |
| Kitaplıkların derlenmiş çıktıyı dışa açması | Temiz bir kopyada tip denetimi derlemeden önce çalıştığı için kırılır; kitaplık her değişiklikte yeniden derlenmek zorunda kalır |
| Tek `DATABASE_URL` ya da API'nin `POSTGRES_*` adlarını okuması | Uygulama hesabı ile yönetici hesabını aynı adlara bağlar |
| Hata olarak düz metin kodu | Doğrulama hatalarında alan ayrıntısı gerektiğinde zarfın biçimi değişir ve istemciler kırılır |

## Bilinen sınırlar

- Docker Compose dosyası ve sürekli tümleştirme iş akışı yazıldı ama İş 0 sırasında çalıştırılamadı: geliştirme makinesinde Docker kurulu değildi ve depo henüz uzak bir depoya gönderilmemişti. İkisi de ilk fırsatta çalıştırılıp doğrulanmalıdır; İş 2 Docker olmadan başlayamaz.
- Node 26 etkin uzun destekli sürümdür; makinede 24 kurulu olduğu için 24 sabitlendi.
- Sorgu katmanı satırı güncellendi: Kysely İş 2'de gelmedi; İş 3a beş giriş işlevini `pg` ile çağırır, Kysely İş 3b ile girer (karar 0010).
- Kysely (0.29.10, MIT, bağımlılıksız) İş 3b ile `@qualitek/db` paketine girdi; `@qualitek/db/query` üzerinden kullanılır (karar 0011).
