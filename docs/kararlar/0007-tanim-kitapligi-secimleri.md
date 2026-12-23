# 0007: Tanım kitaplığı seçimleri

Durum: uygulandı (19 Aralık 2026, İş 1). Rol erişimi kuralındaki soru 20 Aralık 2026'da proje sahibince karara bağlandı (kural 2).

## Bağlam

İş 1, Python doğrulayıcıyı ve birleştirme aracını `libs/definition` içine TypeScript olarak taşıdı ve doğrulayıcının bilinen üç sınırını kapattı. Taşıma sırasında dört seçim yapıldı.

## Kararlar

### 1. Şema doğrulayıcı ve tip üretici kitaplığın içinde yazıldı

`libs/definition/src/schema/` şemalarımızın kullandığı JSON Schema anahtar sözcüklerini uygulayan küçük bir doğrulayıcıdır; tanımadığı anahtar sözcükte sessizce geçmez, hata verir. `src/codegen/` şemadan TypeScript tiplerini üretir. Kitaplığın çalışma zamanı bağımlılığı yoktur.

Gerekçe: İş 1'in kabul ölçütü Python ve TypeScript doğrulayıcılarının aynı sonucu vermesidir. Denklik denetimi hata iletilerini, sıralarını ve `oneOf`/`anyOf` için seçilen alt hatayı birebir karşılaştırır; hazır kitaplıkların çıktısı Python `jsonschema` ile aynı değildir.

| Vazgeçilen | Neden değil |
| --- | --- |
| Ajv | Hata iletileri ve sırası farklı; denklik için ayrı bir çeviri katmanı gerekirdi |
| json-schema-to-typescript | `if`/`then` yapısını yok sayar (alan tipi birleşimi kaybolur), paket tiplerine tanım tiplerini kopyalar, üç geçişli bağımlılık getirir |

Bedeli: şemaya yeni bir anahtar sözcük girerse doğrulayıcıya da eklenmesi gerekir. Şema dosyalarının JSON Schema üst şemasına uygunluğunu yalnız Python tarafı denetler.

### 2. Rol erişimi kuralı

Bir adımın ya da durumun gönderen, onaylayan, geri alan rolleri ile içe aktarma onay rolleri, ilgili kayıt türünün modülüne erişebilmeli ve o kayıt türünde `read` yetkisi taşımalıdır. `editable_by` içindeki rol, alanın modülüne erişebilmeli ve kayıt türünde `update` yetkisi taşımalıdır.

Gerekçe: `docs/03` adım yetkisini adımın rol listesine bağlar; adımı göndermek kaydı serbestçe düzenleme yetkisi gerektirmez. Bu kural paketlerde iki eksik buldu ve ikisi düzeltildi: `qc_inspector` rolüne `wpqt`, `subcon_quality` rolüne `ndt` modülü eklendi.

Proje sahibi bu kuralı 20 Aralık 2026'da onayladı: bir adımı göndermek ya da onaylamak için kayıt türünde `read` yeter, eylemin izni adımın kendi rol listesinden gelir. Vazgeçilen: gönderen için `update` istemek; `wpqt_request` üzerinde `ndt_contractor` ve `third_party`, `ndt_request` üzerinde `subcon_quality`, `test_package` üzerinde `client_qc` rollerine kaydı düzenleme yetkisi vermeyi gerektirirdi (örneğin NDT firması, yeterlilik sınavında yalnız NDT sonucunu göndermesi gerekirken sınav kaydının tamamını düzenleyebilirdi).

**Ek (23 Aralık 2026, karar 0020 §7): `read` yetkisi yeter, ama her okunan kayıtta yetmez.** Kural yazıldığında dar kapsamlı rolün okuduğu her kayıt kendi işiydi. Bugün rol, başka firmanın kaydını bağ üstünden de okuyabilir (kendi test paketindeki rakibin punch'ı gibi). Dar kapsamlı rol bir adımı, durumu ya da taraf noktasını ancak kaydı bir **yazma yoluyla** (sahibi, ikinci firma, açan, atama) kapsıyorsa gönderir, onaylar, geri alır ya da kapatır. `update` yetkisi yine aranmaz; onaylanan kural değişmez, kapsamı açık yazılır. Adım yazan her yol motordaki `checkStep` işlevini çağırır; ölçüt başka yerde yeniden yazılmaz.

### 3. Ayrılmalı görevde ikinci kişi

Bir kişi birden çok rol, bir rol birden çok kişi taşıyabildiği için, rol başına üye sayısı bilinmeden ikinci bir kişinin bulunmadığı kanıtlanamaz.

- Sayılar verilmezse doğrulayıcı yalnız şunu bulur: onay isteyen adımın onaylayıcı rollerinden hiçbiri kayda erişemiyor.
- Sayılar verilirse (`roleMembers` seçeneği, Python'da `--role-members`) denetim kesindir: onaylayıcı rollerde hiç üye yoksa, ya da onaylayabilecek tek kişi aynı zamanda gönderebilecek tek kişiyse hata verilir. Sayısı verilmeyen rol o adımı denetim dışı bırakır.

Sayıları motor verir; paket yazılırken üye olmadığı için paket denetimi birinci biçimde çalışır.

### 4. Denklik denetimi sürekli tümleştirmede çalışır

`pnpm check:parity` her bozma testini ve 60 şema bozmasını iki doğrulayıcıdan geçirir, birleştirme çıktısını bayt bayt karşılaştırır. Bu yüzden sürekli tümleştirme Python ve `jsonschema` kurar. Python sürümü başvuru olarak kaldıkça bu denetim kalır.

## Açık kalan

Python ile TypeScript arasında denklik denetiminde görünmeyen bilinen farklar: 2^53 üstü tam sayılar duyarlık kaybeder; tam sayıya benzeyen nesne anahtarları JavaScript'te yeniden sıralanır (paketlerde ve şemalarda yoktur); Python'un kümeleri dolaştığı yerlerde hata sırası Python'da çalıştırmadan çalıştırmaya değişir.
