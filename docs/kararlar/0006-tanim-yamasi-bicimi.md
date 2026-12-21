# 0006: Tanım yamasının biçimi

Durum: **onaylandı** (20 Aralık 2026; öneri 19 Aralık 2026). İş 1'in yama uygulayıcısı bu biçimle yazıldı; biçim değişirse yalnız `libs/definition/src/patch/` etkilenir.

## Bağlam

`docs/03-tanim-semasi.md` her tanım değişikliğinin bir yama olduğunu söyler: "şu parçaya şunu ekle, şunu değiştir" biçiminde küçük bir değişiklik listesi. `definition_patch.patch` sütunu bu listeyi JSON olarak saklar. Dokümanlar listenin biçimini tanımlamıyordu. İş 1 yama uygulayıcıyı istediği için biçim şimdi gerekiyor.

Yamayı üç yer üretecek: tanım düzenleme ekranları, paket kurulumu ve yapay zekâ. Üçü de aynı biçimi kullanır.

## Karar

Yama, sıralı bir işlem listesidir:

```json
{
  "ops": [
    { "op": "add", "path": "/record_types/sample_item/fields/note", "value": { "type": "text", "label": { "tr": "Not", "en": "Note" } } },
    { "op": "replace", "path": "/record_types/sample_item/fields/note/label/tr", "value": "Açıklama" },
    { "op": "remove", "path": "/views/sample_grid/columns/note" }
  ]
}
```

- **Üç işlem:** `add`, `replace`, `remove`. `add` ve `replace` `value` taşır, `remove` taşımaz.
- **Yol:** `/` ile ayrılmış parçalar; kaçış kuralı JSON Pointer ile aynıdır (`~0` = `~`, `~1` = `/`).
- **Dizilerde kimlikle adresleme.** Öğeleri `id` taşıyan bir dizide yol parçası sıra numarası değil, öğenin `id` değeridir. Sıra numarası kabul edilmez. Böylece yama, araya başka bir öğe eklendiğinde yanlış öğeye dokunmaz ve okuyan kişi neyin değiştiğini yoldan anlar.
- **Diziye ekleme:** yolun son parçası `-` ise öğe sona eklenir. İşlem isteğe bağlı `before` alanı taşıyabilir; değeri, önüne eklenecek öğenin `id` değeridir (düz değer dizisinde öğenin kendisi).
- **Düz değer dizileri** (rol listeleri, `frozen` gibi): öğe, değeriyle adreslenir. `add` ile `-` sona ekler, `remove` ile değer çıkarılır. Listenin tamamı `replace` ile de yazılabilir.
- **Nesnelerde:** `add` yalnız olmayan anahtarı ekler, `replace` ve `remove` yalnız var olan anahtarda çalışır. Var olanın üstüne `add`, olmayana `replace` hatadır.
- **Kimliksiz nesne dizileri** (`id` taşımayan nesnelerin ya da karışık öğelerin dizisi: kural `do` listesi, koşul `all`/`any` listeleri, form `sections`, nesne ve metin karışık `columns` gibi): öğe adreslenemez, `before` kullanılamaz. Yalnız `-` ile sona ekleme ya da dizinin tamamını `replace`/`remove` yapılabilir. Boş dizide yalnız `-` ile ekleme vardır.
- **Uygulayıcının ek kuralları:** kimlikli dizide yeni ya da `replace` ile yazılan öğe metin `id` taşır ve başka bir öğenin kimliğini almaz; diziye `add` yalnız `-` ile yapılır; `-` yalnız `add` yolunun son parçası olabilir; aynı kimliği ya da değeri taşıyan birden çok öğe varsa adresleme belirsiz sayılıp reddedilir; düz değer dizisinde tek öğe `replace` ile yerinde değiştirilebilir. Yama nesnesinde `ops` dışında anahtar, işlemde `op`, `path`, `value`, `before` dışında anahtar kabul edilmez.
- **Değerler düz JSON'dur.** `value` ve `before` yalnız sonlu sayı, metin, mantıksal değer, `null`, düz dizi ve düz nesneden oluşur. `NaN`, sonsuz, `undefined` (iç içe de), fonksiyon, sınıf örneği (`Date`, `Map` gibi), erişimci özellik, döngü ve en fazla `MAX_VALUE_DEPTH` = 200 düzeyi aşan iç içelik `patch.bad_value` hatasıyla reddedilir; ileti bulunanı ve değerin içindeki yerini (`/sample/a` gibi) söyler. Uygulayıcı hiçbir girdide hata fırlatmaz.
- **Onayın kaldırılması.** Onaylayıcı listesi (`approve_roles`) boş olan ya da hiç olmayan adım veya durum "onay gerekmez" demektir; doğrulayıcı bunu tek başına geçerli sayar. Bu yüzden bu denetimi yalnız uygulayıcı yapar: yamadan önce onaylayıcı listesi dolu olan bir iş akışı adımı ya da durum zinciri durumu yamadan sonra hâlâ varsa ve listesi boşsa ya da yoksa yama `patch.approval_removed` hatasıyla reddedilir; `where` adımın yamadaki yoludur (`/workflows/ncr_flow/steps/open`). Listeler doğrulayıcının okuduğu yerden okunur: `inspection_plans` dışındaki her iş akışında `kind: status` ise `states`, değilse `steps`. Adımı, durumu ya da iş akışını bütünüyle silmek bu durum değildir. Çağıran `allowApprovalRemoval: true` verirse yama uygulanır ve etki özetinin `approvalRemoved` listesi bu yolları sıralı verir (liste her zaman vardır, yoksa boştur). Bu seçenek doğrulayıcıya geçmez. Proje sahibi bu davranışı 20 Aralık 2026'da onayladı: onayı kaldıran değişiklik kendiliğinden reddedilir, ancak yapan kişi ayrıca onaylarsa uygulanır.
- **Bütün ya da hiç.** İşlemler sırayla, tanımın bir kopyasında uygulanır; her işlem öncekilerin sonucunu görür. Bir işlem uygulanamazsa ya da sonuç doğrulayıcıdan geçmezse hiçbir şey uygulanmaz. Verilen tanım değiştirilmez.
- **Sonuç:** başarıda yeni tanım ve etki özeti; başarısızlıkta hata listesi. Hata, doğrulayıcının hatalarıyla aynı biçimdedir (`kind`, `where`, `code`, `message`); yama hatasında `where` işlemin sırasını ve yolunu gösterir.
- **Etki özeti (İş 1 kapsamı):** eklenen, değişen ve çıkarılan parçaların listesi (tür, kimlik, değişiklik). Parça, yolun ilk parçasındaki bölümdür; bölüm şemada kimliğe göre anahtarlı ya da dizi ise kimlik ikinci parçadır (`-` ile eklemede yeni öğenin `id`'si), değilse (`project`, `scene`) ya da bölümün tamamı değişiyorsa kimlik boştur. Değişiklik türü önceki ve sonraki tanım karşılaştırılarak bulunur; sonunda aynı kalan parça listeye girmez. Dizi bölümlerinde (`rules`, `schedules` gibi) önceki ve sonraki kimlikler de karşılaştırılır: bir öğenin `id`'sini değiştiren ya da öğeyi başka kimlikli bir öğeyle değiştiren yama eski kimliği çıkarılmış, yeni kimliği eklenmiş olarak gösterir. Kaç kaydın etkileneceği veri tabanı gerektirir; o sayım tanımın veri tabanına bağlandığı işte eklenir.

## Gerekçe

- İşlem listesi `docs/03`'teki tarifin doğrudan karşılığıdır ve saklanan yama kendi başına okunur.
- Yapay zekâ küçük, yol tabanlı işlemleri güvenilir biçimde üretir; tanımın tamamını yeniden yazması gerekmez.
- Kimlikle adresleme, tanımın "her şey kimliğe bağlıdır" kuralıyla tutarlıdır.
- Geri alma için ters yama gerekmez: `docs/04` geri almayı eski sürümün yeni sürüm olarak yazılması diye tanımlar.

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| RFC 6902 JSON Patch, olduğu gibi | Dizileri sıra numarasıyla adresler; araya eklenen bir öğe yamayı sessizce yanlış öğeye kaydırır. `move`, `copy`, `test` işlemlerine ihtiyaç yok |
| RFC 7396 birleştirme yaması | Dizinin tek öğesini değiştiremez, bütün diziyi yeniden yazar; tanımın çoğu dizidir |
| Alana özel işlemler (`add_field`, `rename_role` gibi) | Okunması kolaydır, ama her yeni tanım parçası için motorda yeni işlem kodu ister; "tanım, kod değil" kuralına ters düşer |

## Açık kalan

- Veriyi koruyan kurallar (alan silinmez arşive alınır, tip yalnız kayıpsız yönde değişir, seçim listesi öğesi pasife alınır) mevcut veriye bakmayı gerektirir; İş 1'de uygulanmadı.
- Python karşılığı yazılmadı: yama uygulayıcı yalnız `libs/definition` içindedir. İş listesi Python sürümünü yalnız doğrulayıcı için başvuru sayar.
