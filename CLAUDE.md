# Qualitek

İnşaat ve endüstriyel projeler için ayarlanabilir kalite yönetim platformu. Müşteri hesap açar, proje oluşturur; her projenin kayıt tabloları, muayene adımları, raporları ve 3D görünümü bir **proje tanımından** okunur. İlk hazır paket boru ve kaynaktır.

Bu dosya, bu depoda çalışan her oturumun uyması gereken kuralları tutar. Ayrıntı `docs/` altındadır; bir işe başlamadan önce ilgili dokümanı oku.

## Değişmez kurallar

1. **Tanım, kod değil.** Bir projeyi diğerinden ayıran her şey (tablolar, alanlar, adımlar, ekranlar, kurallar, roller) proje tanımında veri olarak durur. Motorun kodunda boruya, kaynağa ya da belirli bir müşteriye özel hiçbir şey olmaz. Kodda `weld`, `spool`, `ndt` gibi bir kayıt türü adı geçiyorsa yanlış yerdesin; o bilgi `packages/piping/` altındaki paket dosyalarındadır.
2. **Geçerli kaynak şema dosyasıdır.** `schema/definition.schema.json` ile `docs/03-tanim-semasi.md` çelişirse şema dosyası geçerlidir. Şemayı değiştiren her iş, aynı işte dokümanı ve boru paketini de günceller ve doğrulayıcıdan geçirir.
3. **Her tabloda yalıtım.** Proje verisi taşıyan her tablo `account_id` ve `project_id` sütunu taşır ve satır düzeyi güvenlik kuralı açıktır. Yeni tablo ekleyen iş, yalıtım testine o tabloyu da ekler. Uygulama tablo sahibi olmayan bir veri tabanı kullanıcısıyla bağlanır.
4. **Hiçbir satır fiziksel olarak silinmez.** Silme `deleted_at` doldurur. `record_change` ve `ledger_entry` yalnız ekleme alır; güncelleme ve silme veri tabanı düzeyinde engellenir. Tek istisna silinmiş deneme projesinin bütünüdür (`demo_sample` dolu): bütün satırlarıyla, yalnız `app_project_purge_step` işleviyle kalıcı silinir. Uygulama rolünün hiçbir proje tablosunda silme yetkisi yoktur (karar 0026 §4.1).
5. **Her yazma bir işleme bağlıdır.** Kayıt değiştiren her yol bir `operation` satırı ve alan başına `record_change` satırı üretir. Toplu düzenleme, içe aktarma ve kural uygulaması tek işlem olarak geri alınabilir.
6. **Yetki tek katmanda.** Rol, firma kapsamı, adım ve alan yetkileri tanımdan okunur ve sunucudaki tek yetki katmanında uygulanır. Ekran yetki kararı vermez, yalnız izin verilmeyeni gizler.
7. **Yapay zekâ yalnız yama üretir.** Yapay zekâ veri tabanına ya da koda dokunmaz; tanım için yama ya da kayıt taslağı önerir. Yama doğrulayıcıdan geçmeden kullanıcıya gösterilmez, kullanıcı onaylamadan uygulanmaz.
8. **Kimlikler istemcide üretilir.** Kayıt kimliği UUID'dir ve istemcide üretilir; bağlantılar insan anahtarına değil bu kimliğe yapılır.
9. **Gerçek proje verisi depoya girmez.** Testler ve örnekler uydurma veri kullanır. Gerçek firma, kişi, hat ya da çizim adı içeren hiçbir dosya işlenmez.
10. **Türetilen değer kaynak değildir.** `derived` sütunu, gösterge özetleri ve 3D önbellek dosyaları her an silinip yeniden üretilebilmelidir.

## Teknoloji

- Dil: TypeScript (ön yüz ve arka uç).
- Ön yüz: React + Vite, tek sayfa uygulaması.
- Arka uç: Node.js (uzun destekli sürüm) + Hono.
- Veri tabanı: PostgreSQL 18; sorgu katmanı Kysely; şema değişiklikleri sıralı göç dosyalarıyla.
- Arka plan işleri: PostgreSQL üzerindeki `job` tablosu; ayrı kuyruk servisi yok.
- Dosyalar: S3 uyumlu depolama (yerelde MinIO ya da dosya sistemi sürücüsü).
- 3D: three.js (Faz 4).
- Çizim okuma: Python ile ayrı işçi servis (Faz 4).
- Paketleme: Docker Compose.

Sürümler kurulum günü yeniden doğrulanır; bir bağımlılık eklemeden önce bakımının sürdüğünü ve lisansının ticari kullanıma izin verdiğini kontrol et. Hazır bir "düşük kodlu tablo motoru" (NocoDB, Baserow, Directus ve benzeri) gömülmez.

## Depo düzeni (hedef)

```
apps/web/            React uygulaması
apps/api/            HTTP sunucusu
libs/definition/     şema, tipler, doğrulayıcı, yama uygulayıcı
libs/engine/         kayıt, iş akışı, kural, gösterge, yetki katmanı
db/migrations/       sıralı SQL göç dosyaları
db/src/, db/tests/   göç çalıştırıcısı ve veri tabanı testleri (@qualitek/db)
schema/              definition.schema.json, package.schema.json (geçerli kaynak)
packages/            hazır paketler: <id>/package.json ve modül başına bir dosya
                     (core/, welding/, piping/); example.project.json proje iskeleti;
                     _build/ üretilen proje tanımı (kaynak değil)
tools/               Python başvuru doğrulayıcısı ve birleştirme aracı (compose.py); libs/definition karşılığıdır
e2e/                 tarayıcı testleri: ekran, sunucu ve veri tabanı birlikte (@qualitek/e2e, Playwright)
bench/               hız denemeleri
scripts/             yardımcı betikler (TypeScript)
docs/                tasarım dokümanları ve iş listesi
.claude/             alan kuralları (rules/) ve ajan tanımları (agents/)
```

## Çalışma biçimi

- **Bir seferde bir iş.** `docs/05-faz1-is-listesi.md` içindeki işleri sırayla al. Bir işin kabul ölçütleri sağlanmadan sonrakine geçme.
- **Önce test.** Her iş kabul ölçütlerini sınayan testlerle biter. Yalıtım, geçmiş ve geri alma testleri hiçbir zaman atlanmaz ya da kapatılmaz.
- **Kapsamı büyütme.** İş listesinde olmayan bir özellik gerekli görünüyorsa kodlama; `docs/bekleme-listesi.md` dosyasına bir satır ekle ve kullanıcıya söyle.
- **Önce basit hali.** Özelliğin en basit çalışan hali çıkar, proje sahibi dener, sonra derinleşir.
- **Önce özet.** Büyük kararların birer sayfalık özeti `docs/kararlar/ozet/` içindedir (0014, 0017, 0019-0022, 0031, 0032): önce onu oku, sonra yalnız işini ilgilendiren bölümü aç. Kararı değiştiren iş özetini de günceller; çelişirse karar geçerlidir.
- **Karar kaydı.** Mimariyi etkileyen her seçim `docs/kararlar/` altına kısa bir dosya olarak yazılır: bağlam, karar, gerekçe, vazgeçilen seçenek.
- **Belirsizlikte sor.** Dokümanlar bir noktada sessizse ya da çelişiyorsa tahmin yürütme; soruyu ve iki seçeneği kullanıcıya yaz. Geri dönüşü kolay küçük karar sorulmaz, verilir ve bildirilir. Saha davranışı, yetki, veri kaybı ve geri dönüşü zor seçim hep sorulur.
- **Dil.** Kod, tablo ve sütun adları, tanımdaki kimlikler İngilizce ve `snake_case`. Kullanıcının gördüğü her metin Türkçe ve İngilizce etiket olarak tutulur; arayüzde sabit yazılmış metin olmaz.
- **Küçük işlemeler.** Her işleme tek bir amaç taşır ve testleri geçer durumda bırakır.
- **İşleme iletisi.** `<tür>: <açıklama>` (feat, fix, refactor, docs, test, chore, perf, ci). `Co-Authored-By` ve "Generated with" satırı yazılmaz.
- **Küçük parçalar.** Büyük bir iş, her biri ayrı denetlenebilen parçalara bölünür. Her parça kendi dalında biter ve ayrı işlenir.
- **Denetim** (proje sahibinin 27 Aralık 2026 kararı). Yetki, yalıtım, göç ve kayıt yazan ya da silen işte tasarım ve kod birer kez denetlenir. Yeniden denetim yalnız ciddi bulgu varsa ve yalnız düzeltilen yerde yapılır; üçüncü tur açılmaz, ciddi bulgu hâlâ varsa proje sahibine sorulur. Ekran işinde tek denetim, en çok 5 bulgu. Metin, görünüm, doküman ve test işinde denetçi açılmaz. **Ciddi**: veri kaybı, yanlış kayda yazma, yetki açığı ya da sahada sık görülecek hata; gerisi `docs/bekleme-listesi.md` dosyasına yazılır.
- **Ajanlar.** `general-purpose` yerine `.claude/agents/` içindekiler kullanılır: `kodlayici` (tek parça yazar), `denetci`, `testci` (test koşar), `arastirici` (arar, okur). Aynı anda en çok 3 ajan çalışır. Bitmiş ajan yeniden çağrılmaz: küçük düzeltmeyi oturum kendisi yapar, büyüğü kısa tarifle yeni ajana gider. 200 bin tokena yaklaşan ajan devir notu yazıp bırakır. Beklerken `sleep` ile yoklama yapılmaz.
- **Oturum.** Her parça yeni oturumda başlar ve devir notuyla biter.
- **Sade anlatım.** Proje sahibi yazılımcı değildir, işin alan uzmanıdır. Ona yazılan her özet günlük dille yazılır: ne yapıldı, ne işe yarar, ondan ne gerekiyor. Terim gerekiyorsa açıklanır (`docs/sozluk.md`). Ekran ve iş akışı davranışlarında "sahada böyle mi olur" diye ona sorulur.
- **Deneme senaryosu.** Kullanıcının görebileceği bir şey getiren her parça, onun tarayıcıda adım adım izleyebileceği bir senaryoyla biter.
- **Açık kararlar tek yerde.** Kullanıcıdan beklenen her karar `docs/acik-kararlar.md` dosyasına sade dille, seçenekleri ve öneriyle yazılır; karar verilince oradan çıkarılıp karar kaydına işlenir.
- **Hız hedefleri.** Ekran getiren her parça, `docs/kararlar/0009-hiz-hedefleri.md` içindeki sürelerle ölçülür.

## Alan kuralları

Ayrıntılı kurallar `.claude/rules/` altındadır; o alandan bir dosya okununca kendiliğinden yüklenir. **Şu üç halde yüklenmez, ilgili dosya önce elle okunur:** hiç dosya okumadan yeni dosya açarken, dosyayı komutla değiştirirken, oturumun klasörü dışındaki bir çalışma kopyasında çalışırken. Yeni kural buraya değil oraya yazılır; bu dosya 10 KB'yi geçmez.

`tanim-ve-paketler`, `veritabani`, `giris-hesap-kisiler`, `sunucu-kapisi` (uç nokta kapısı, paket kurulumu), `yetki` (yetki hesabı ve süzgeci, menü, tablonun tanımı), `roller`, `tabloyu-duzenle`, `kayit-cekirdegi` (kayıt okuma, yazma, arama, geri alma, kuraldan değer), `secim-ve-kabuk`, `kayit-tablosu`, `hucreye-yazma` (kuyruk, yeni satır, Ctrl+Z, silme), `kayit-pencereleri` (ekleme, "Değiştir", hücreden açma), `testler`.

- `docs/acik-kararlar.md`: proje sahibinden beklenen kararlar ve verilen kararların özeti. `docs/sozluk.md`: terimlerin sade açıklaması, İngilizce karşılıkları ve ekranda hangi terimin nasıl yazıldığı (`tr` metninde ad ve başlıktaki sektör terimi İngilizce, cümle düz Türkçedir; paketlerde `ready-words.test.ts` korur).

## Bitti sayılma ölçütü

Bir iş şu dördü sağlandığında biter: kabul ölçütlerinin her biri için geçen bir test var; bütün test takımı geçiyor; ilgili doküman güncel; kullanıcıya nasıl deneyeceği iki üç satırla anlatıldı.
