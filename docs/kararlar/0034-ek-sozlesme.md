# Karar 0034 eki: Excel yüklemenin sözleşmesi

Durum: tarif (31 Aralık 2026), kod yok. Bu metin **8-1s** parçasının içeriğidir; öteki parçalar onun üstünde yan yana yazılır. Gerekçeler `0034-excel-yukleme.md` içindedir. Birleştikten sonra değiştirmek isteyen parça bu dosyayı ve `contract.ts` dosyasını aynı PR'da değiştirir ve koordinatöre söyler.

## 1. 8-1s ne ekler

| Dosya | İçerik |
| --- | --- |
| `libs/engine/src/records/import/contract.ts` | §2 ile §4'ün tipleri, `IMPORT_LIMITS`, `RUN_MOVES` |
| `libs/engine/src/index.ts` | Bu tiplerin dışa aktarması |
| `libs/engine/src/records/model/change-path.ts` | Yalnız `rolePathOf(columns)`: değişikliğin yetkisi hangi yolla sorulur; `@text.` önekini atar (§6). `access/` onu çağırır |
| `apps/api/src/guards.ts` | §5'in gövde sınırları ve testi |
| `apps/api/src/imports/routes.ts`, `app.ts` | Boş rota listesi ve kaydı |
| `apps/web/src/api/imports-schema.ts` | `ImportRunView` ve hata kodlarının zod şeması |

Hiçbir rota açmaz, `route-table.test.ts` değişmez: her parça kendi rotasını ve satırını birlikte ekler.

## 2. Yükleme, parça, geri alma

```ts
import type { JsonValue } from '@qualitek/definition'

export const IMPORT_LIMITS = {
  fileRows: 100_000, columns: 500, fileBytes: 100 * 1024 * 1024, unpackedBytes: 1024 ** 3,
  chunk: { records: 400, values: 20_000, bytes: 2 * 1024 * 1024 },
  staleAfterMs: 120_000, pauseMs: 100, undoWaitMs: 3_000, textLength: 200,
} as const

export type RunStatus = 'writing' | 'done' | 'stopped' | 'undoing' | 'undone'
/** Başka geçiş yoktur; veri tabanı kısıtı değil, tek işlev denetler. */
export const RUN_MOVES: Record<RunStatus, readonly RunStatus[]> = {
  writing: ['done', 'stopped', 'undoing'],
  stopped: ['undoing'],
  done: ['undoing'],
  undoing: ['undone'],
  undone: [],
}

export interface ImportRunView {
  id: string
  type: string
  status: RunStatus
  isStale: boolean             // writing ya da undoing, son parçadan bu yana staleAfterMs geçti; sunucu saati
  lastPart: number             // 0: hiç parça yok
  nextUndo: number | null      // geri alınmamış en büyük parça
  planned: number; opened: number; changed: number; refused: number; texts: number
  fileName: string | null      // yükleyen ile o türde bütün firmalarda `import` hakkı olan dışında null
  fileHash: string | null      // yalnız yükleyene
  canResume: boolean           // yükleyen, writing
  canUndo: boolean             // status undone değil ve kişinin geri alma hakkı var
}

// PUT /imports/:runId          yüklemeyi açar; hiçbir kayıt yazmaz, işlem açmaz
export interface RunRequest {
  person: string               // öteki yazma rotalarındaki gibi (samePerson)
  type: string
  importId: string             // tanımdaki `imports` girişi
  mappingId: string | null
  fileName: string; fileHash: string; fileRows: number
}                              // -> ImportRunView. Aynı gövde yinelenirse aynı cevap, farklıysa 409 run_taken

export type ImportRow =
  | { op: 'create'; id: string; type: string; line: number
      values: JsonValue; texts?: Record<string, string> }
  | { op: 'update'; id: string; type: string; version: number; line: number
      changes: JsonValue; texts?: Record<string, string> }
// `values`, `changes`: rota 7'nin (toplu yazma) biçimi. `texts`: yol -> uymayan metin (karar §4a).
// `line`: dosyadaki satır; kayda yazılmaz, ret listesi geri verir. `delete`, `restore` kabul edilmez.

// POST /imports/:runId/chunks/:part      part 1'den başlar, ardışıktır
export interface ChunkRequest {
  person: string
  planned: number              // yazılmış artı kalan; sürdürmede yenilenir
  rows: ImportRow[]            // yalnız last: true ile boş olabilir
  last: boolean
}
export interface ChunkResponse {
  part: number
  replayed: boolean
  written: { id: string; version: number }[]
  unchanged: string[]
  refused: Refused[]
  proposed: number             // öneriye dönüşen değer (8-9); o güne kadar 0
  run: ImportRunView
}
export interface Refused {
  id: string; line: number; code: string        // RowCode
  fields: { path: string; code: string }[]
}

// GET  /imports/:runId              -> ImportRunView
// POST /imports/:runId/stop         { person } -> ImportRunView                      "Böyle bırak"
// POST /imports/:runId/undo/check   { person, before: number | null }
//   -> { ok: boolean; next: number | null; changedSince: number }   next null olunca denetim biter
// POST /imports/:runId/undo         { person, part: number }        part: beklenen `nextUndo`; hiç parça yoksa 0
export interface UndoResponse {
  part: number; replayed: boolean; reverted: number
  skipped: SkippedRecord[]     // bugünkü tip (undo-operation.ts)
  run: ImportRunView
}
```

**Kurallar**

1. **Hak.** Kapı: `record` türü, `import` eylemi. `create` ve `update` hakkı satırın `op` değerine göre ve `import` ile **aynı izin satırından** istenir (0014 §2 yarım yetkileri birleştirmez); yazılan alanın `editable_by` rolü de o satırın rolüdür. `imports` girişi `mode: "update"` ise `create` satırı `no_create` ile reddedilir. Geri alma: `records` rotalarının geri alma hakkı; `import` hakkı istenmez ve cevapta dosya adı null'dur.
2. **Kimin yüklemesi.** Parça, `stop` ve sürdürme yalnız `created_by` kişisinindir; saklı cevap dönmeden **önce** sorulur. Başkasının yüklemesi 404'tür.
3. **Sıra ve kilit.** Projenin sırası (paylaşımlı), `import_run` satırı (`for no key update`), işlem satırı, kayıtlar. Parça `import_run` satırını `nowait` alır, alamazsa 503. Geri alma en çok `undoWaitMs` bekler (`lock_timeout`): karar 0018'in "bağlantı tutarak beklenmez" kuralının tek istisnası budur. Kilitten sonra `status` sorulur: parça yalnız `writing` iken yazılır.
4. **İşlemi ilk yazan parça açar.** `operation_id` boşsa `openOperation`, doluysa `resumeOperation`. Kişi, `actor_party_id` ve `definition_version_id` her parçada `import_run` satırıyla karşılaştırılır; ilk parçaları bütünüyle reddedilen yükleme de böyle denetlenir.
5. **Yineleme.** Özet, istemcinin gönderdiği ham gövdenin SHA-256 değeridir ve sunucuda hesaplanır. `(runId, part)` yazılmış ve özet aynıysa saklı cevap (`replayed: true`), farklıysa `chunk_taken`; `part` sıradaki değilse `chunk_out_of_order`.
6. **Sayılar.** `opened`, `changed`, `refused`, `texts` parça satırlarının toplamıdır, parçayla aynı veri tabanı işleminde yazılır. `last: true` durumu `done` yapar; yazılacak satır kalmadıysa boş `rows` ile gönderilir.
7. **Geri alınan parça** `part` ile adlanır: zaten geri alınmışsa saklı cevap (`import_chunk.undo_reply`), başka parça sıradaysa `chunk_out_of_order`. İlk istek durumu `undoing`, son parça `undone` yapar. Hiç parçası olmayan yükleme `part: 0` ile doğrudan `undone` olur.
8. **"Geri alındı" yalnız `import_run.status = 'undone'` demektir;** `revert` işleminin varlığından okunmaz. Hedefi `import` olan `revert` işlemi geri alınamaz.
9. **Yer.** `atOnce` parça, geri alma ve karşılaştırma için ayrı ayrı 1'dir; parça ve geri alma `BATCH_SLOTS` içinden geçer (`inAll`).

## 3. Karşılaştırma

```ts
// POST /records/:type/import/compare     yalnız okur
export type Cell =
  | { value: JsonValue }       // okunmuş değer; bağda ve firmada kişinin seçtiği kimlik
  | { ref: string }            // bağ, firma: dosyadaki metin, sunucu arar
  | { text: string }           // alana uymayan metin
export interface CompareRequest {
  importId: string
  runId: string | null         // sürdürmede dolu: `changedSince` onunla hesaplanır
  opens?: { type: string; text: string; id: string }[]    // açılması onaylananlar, kimliği istemcide üretildi (8-4)
  rows: { line: number; cells: Record<string, Cell> }[]
}

export type Side = { value: JsonValue } | { text: string } | null
export interface ChangedCell {
  path: string
  now: Side; next: Side
  wasEmpty: boolean            // bugün ne değer ne metin var
  changedSince: boolean        // bu yükleme yazdı, sonra başka bir işlem değiştirdi: işaretsiz gelir
  approval: 'fill' | 'replace' | null           // ana firmanın onayı gerekir (8-9)
}
interface Common {
  line: number
  links: Record<string, string>                 // çözülen bağ ve firma: yol -> kimlik
  texts: Record<string, string>                 // metin olarak yazılacaklar, tanımsız bağlar dahil
  many: { path: string; text: string; ids: string[] }[]    // birden çok görünen kayıt: kişi seçer
  kept: { path: string; text: string }[]        // hücrede geçerli değer var, uymayan metin yazılmaz
  doubts: { path: string; rule: string }[]      // sarı; 8-11'e kadar boş
}
export type CompareAnswer = Common & (
  | { is: 'new'; similar: { id: string; key: string }[] }
  | { is: 'binned'; key: string }               // çöpte aynı numara var: ayrı grup, işaretsiz
  | { is: 'same'; id: string; version: number; key: string }
  | { is: 'differs'; id: string; version: number; key: string
      formerKey: string | null; cells: ChangedCell[]; locked: string[] }
  | { is: 'refused'; code: string; fields: { path: string; code: string }[] })
// -> { rows: CompareAnswer[] }  istekteki sırayla
```

`refused` kodları: `RowCode` ile `no_create` (açma hakkı ya da girişin `mode`'u), `key_text` (numaranın parçası okunamadı ya da bağı bulunamadı), `party_unknown`, `required` (zorunlu alan boş), `key_twice` (istemci koyar: dosyada yinelenen, farklı satırlar), `closed` (kayıt görünür, değiştirilemez).

- Bağı bulunamayan satır, bağ numaranın parçasıysa `refused`/`key_text`, değilse `texts` içindedir. "Programda olmayanlar"da işaretlenen kayıt `opens` ile gelir: bağı çözülmüş sayılır.
- **Görünmeyen kayıt olmayanla aynı cevabı alır:** `binned`, `similar`, `many` ve `texts` için de geçerlidir. Metnin nedeni ("yok" ya da "size açık değil") cevapta ayrılmaz.
- `binned` istisnası: kaydı bir yüklemenin geri alınması sildiyse cevap `new` olur. Çöpü görmeyene de `new` denir.
- `changedSince`: hücrenin son `record_change` satırı bu yüklemenin ve onun `revert` işlemlerinin dışındaysa ve bu yükleme o yere daha önce yazdıysa.

## 4. Düzeltme önerisi ve eşleme belgesi

```ts
/** Kuralın da 5. aşamada yapay zekânın da ürettiği tek biçim. */
export interface FixProposal {
  id: string
  origin: 'rule' | 'suggested'
  moves: { from: string; to: string }[]         // yollar; aynı satır içinde, hepsi birlikte
  choices: string[] | null                      // tek değerin birden çok olası yeri: `moves` boştur, kişi seçer
  lines: [first: number, last: number][]        // satır aralıkları
  count: number
  examples: { line: number; cells: Record<string, string> }[]   // en çok 3
}
export type FixAnswer = { id: string; do: 'move'; to?: string } | { id: string; do: 'leave' }
/** Kaynağı ne olursa olsun her öneri, gösterilmeden ve uygulanmadan önce bundan geçer. */
export type FixCheck = (proposal: FixProposal, row: RowSoFar) => boolean
export type RowSoFar = { line: number; cells: Record<string, string> }

export type Origin = 'person' | 'name' | 'suggested'            // `suggested` onaysız sayılmaz
export interface MappingDocument {
  form: 1
  header_rows: 1 | 2
  columns: { group: string; name: string; nth: number
             left: string | null; right: string | null          // yalnız yinelenen başlıkta dolu
             path: string | null; place: string | null; origin: Origin }[]
  values: { path: string; text: string; to: JsonValue; origin: Origin }[]
  answers: { path: string; question: string; seen: string; answer: string; origin: Origin }[]
  fixes: { moves: { from: string; to: string }[]; choices: string[] | null
           answer: string; origin: Origin }[]                   // `answer`: 'move', 'leave' ya da seçilen yol
}
```

## 5. Hata kodları ve istemci

| Cevap | Kod | İstemci |
| --- | --- | --- |
| 409 | `run_taken` | Yeni `runId` ile yeniden açar |
| 409 | `chunk_taken`, `chunk_out_of_order` | Durur, `GET` ile okur, **yeniden karşılaştırır**. Numarayı artırıp aynı satırları göndermez |
| 409 | `not_resumable` | Durur: yükleme durduruldu ya da geri alınıyor |
| 409 | `party_changed`, `definition_changed` | Durur, nedeni söyler; `stop` önerir, kalan satır yeni yüklemedir |
| 409 | `already_undone` | Biter |
| 403 / 404 | `forbidden` / `not_found` | Durur |
| 413 | `payload_too_large`, `too_large` | Parçayı ikiye böler; numara hiç yazılmamış olduğu için aynıdır |
| 429, 503, ağ hatası, cevapsız istek | bugünkü zarf kodları | **Aynı baytları aynı numarayla** 0,5, 1, 2, 5 sn sonra yineler; sonra "yarım kaldı" |

Gövde sınırı (`guards.ts`): `/imports/:runId/chunks/:part` ve `/records/:type/import/compare` 2 MiB (okununca sayılır); eşleme belgesi (8-5) 300 KiB; ötekiler olağan 8 KB.

## 6. Uymayan metnin ortak biçimi

- `record.data` içinde ayrılmış anahtar: `"$text": { "wps": "WPS-09", "welders[1]": "K-031", "side_1.material_grade": "?" }`. Yol yazımı `imports.columns` içindekiyle aynıdır; kimlikler `$` ile başlayamadığı için alan adıyla çakışmaz.
- `record_change`: `path` `@text.<rol yolu>` (`@text.wps`, `@text.welders`), `item` boş, grup elemanının kimliği ya da bağ yerinin sırası (`"1"`), `link_id` boş, değerler metin ya da boş. Yetki `rolePathOf` ile, `@text.` atılarak sorulur.
- Okuma cevaplarında satırın `texts: Record<string, string>` alanı; `values` içinde o yer boştur. Sarı işaret için `doubts: { path, rule }[]`.
- Liste: `GET /records/:type/texts` -> `{ groups: { path, kind: 'undefined' | 'unfit', text, party, count }[], more: boolean }`. `undefined`: alan bağdır; `unfit`: ötekiler. Süzgeç sözcüğü `has_text` (alan verilmezse her alan).

## 7. Dosyanın sahibi

Aynı dalgada iki parça aynı dosyaya yazmaz.

| Dosya | Sahibi |
| --- | --- |
| `libs/engine/src/access/operation-list.ts`, `operation-sql.ts`, `operation-sets.ts` ve rota 12 (`apps/api/src/records/routes.ts` içindeki tek satır) | **Yalnız 8-1d.** İşlem satırı `import: ImportRunView \| null` taşır; §2'nin 8. kuralı burada uygulanır. 8-1b birleşene kadar `null` |
| `records/write/operation.ts`, `undo/undo-operation.ts`, `undo/since.ts`, `undo/changes.ts` | 8-1b |
| `records/import/compare*`, `apps/api/src/imports/compare*` | 8-1c |
| `records/model/` (`data`, `settle`, `check`, `change-path`), `records/read/`, `records/write/` (`operation.ts` dışında), `undo/plan-fields.ts`, `undo/fits.ts`, `undo/rights.ts`, `access/change-filter.ts` | 8-1f (dalga 1); 8-11 (dalga 2); 8-3 (dalga 3) |
| `apps/api/src/imports/routes.ts`, `libs/engine/src/index.ts`, `route-table.test.ts` | Her parça yalnız kendi satırını ekler; ikinci birleşen dalını günceller |
| `.claude/rules/excel-yukleme.md` | 8-1b açar; ötekiler rapora yazar, koordinatör ekler |

8-1f birleşene kadar `texts` taşıyan satır `not_supported` ile reddedilir. 8-1b yalnız 8-1d'nin dosyasına bağlanan işlevi (`importRunsOf(ids)`) dışa verir; ikinci birleşen PR `null` yerine onu çağırır ve bağlantının testini taşır.

## 8. Ekran metinleri

Tür, alan, süzgeç ve firma adları tanımdan ve veriden gelir; ekran kodunda yazılmaz.

| Yer | Türkçe | İngilizce |
| --- | --- | --- |
| Düğme, pencere | Excel yükle | Upload Excel |
| Dosya kutusu | Excel dosyasını buraya bırakın. .xlsx, dosya başına en çok {sınır} satır | Drop the Excel file here. .xlsx, up to {sınır} rows per file |
| Dosya kutusu | Onaylamadan hiçbir şey yazılmaz. | Nothing is written until you confirm. |
| Okuma | Dosya okunuyor: {n} satır | Reading the file: {n} rows |
| Ret | Dosyada {sınır} satırdan çok var. Dosyayı bölüp yükleyin; aynı projeye birden çok dosya yüklenebilir. | The file has more than {sınır} rows. Split it; one project takes several files. |
| Ret | Bu dosya .xlsx değil. Excel'de "Farklı kaydet" ile .xlsx yapın. | This file is not .xlsx. Save it as .xlsx in Excel. |
| Ret | Dosya parolalı. Parolasını kaldırıp yeniden seçin. | The file has a password. Remove it and choose the file again. |
| Ret | Dosya bozuk, okunamadı. | The file is damaged and could not be read. |
| Eşleme | Hangi sütun nereye yazılsın? | Which column goes where? |
| Eşleme | Bir kez eşleyin, sonraki yüklemede yeniden sorulmaz. | Match it once; you will not be asked again. |
| Tanındı | Bu dosya tanındı: {ad}. Eşlemeyi düzelt | This file was recognised: {ad}. Edit the matching |
| Tanındı, değişmiş | Dosyada {n} yeni sütun ya da yazım var. | The file has {n} new columns or spellings. |
| Bir hücrede çok kayıt | {n} hücrede birden çok {tür} var. Örnek: {örnek}. Ayrı yerlere yazılsın mı? | {n} cells hold more than one {tür}. Example: {örnek}. Write them into separate places? |
| Yerine geçen sütun | Dosyada {alan} yok; {öteki alan} onun yerine yazılacak. | The file has no {alan}; {öteki alan} will be used instead. |
| Olmayanlar | Programda olmayanlar. İşaretli olanlar tek onayla açılır. | Not in the program yet. The ticked ones are opened together. |
| Olmayanlar | Bunu siz açamazsınız. Açabilenler: {roller} | You cannot open these. These roles can: {roller} |
| Olmayanlar | Buradan açılmaz. Satırlar yazılır, numara kırmızı durur; {liste} listesine girince bağlayabilirsiniz. | Not opened here. The rows are written and the number stays red; link it once it is in the {liste} list. |
| Karşılaştırma | {n} yeni, eklenecek; {n} farklı, onayınızı bekliyor; {n} aynı, atlanacak; {n} sorunlu, yazılmaz | {n} new, will be added; {n} different, waiting for you; {n} the same, skipped; {n} with a problem, not written |
| Karşılaştırma | İşaretli olanlarda dosyadaki değer yazılır. Boş hücre hiçbir değeri silmez. | The value of the file is written where ticked. An empty cell deletes nothing. |
| Karşılaştırma | Numarası değişmiş: dosyada {eski}, programda {yeni} | Number has changed: {eski} in the file, {yeni} in the program |
| Yaz | {n} kaydı yaz | Write {n} records |
| Yazarken | Yazılıyor: {n} / {m}. Bitene kadar bu sekmeyi kapatmayın. | Writing: {n} / {m}. Keep this tab open until it is done. |
| Bitti | Yükleme bitti. {süzgeç adı}: {n}. (`imports` girişinin görünümündeki saklı süzgeçlerden) | Upload finished. {süzgeç adı}: {n}. |
| Yarım | Yükleme yarım kaldı: {n} / {m}. Aynı dosyayı seçip sürdürün ya da yazılanı geri alın. | The upload stopped at {n} / {m}. Choose the same file to go on, or undo what was written. |
| Durdu | Proje düzeni değişti. Kalan satırlar için dosyayı yeniden yükleyin. | The project setup has changed. Upload the file again for the remaining rows. |
| Geri alma | Yüklemeyi geri al. Sonradan değişen {n} kayıt, sizin değiştirdikleriniz de, olduğu gibi kalır. | Undo the upload. {n} records changed since then, yours included, stay as they are. |
| Onay bekleyen | {n} sonuç ana firmanın onayını bekliyor. | {n} results are waiting for the main contractor. |
| Geri alınıyor | Geri alınıyor: {n} / {m} | Undoing: {n} / {m} |
| Bırak | Böyle bırak. Yazılanlar kalır, bu yükleme sürdürülmez. | Leave it so. What was written stays; this upload does not go on. |
| Olmayanlar | {tür} açılmazsa {n} satır yazılmaz: numaranın parçasıdır. | Without {tür} {n} rows are not written: it is part of the number. |
| Zorunlu boş | {n} yeni satırda {alan} boş. Hepsine ne yazılsın? | {alan} is empty in {n} new rows. What should all of them get? |
| Silinmiş | Daha önce silinmiş: {n}. İşaretlerseniz yeniden açılır. | Deleted earlier: {n}. Tick to open them again. |
| Arada değişmiş | Bu yükleme yazdı, sonra biri değiştirdi: {n} | Written by this upload and changed since: {n} |
| Kırmızı hücre | Tanımsız ya da size açık değil: {yazı} | Not in the list, or not open to you: {yazı} |
| Kırmızı hücre | Bu sütuna uymuyor: {yazı} | Does not fit this column: {yazı} |
| Liste | Tanımsızlar ({n}) | Not in the lists ({n}) |
| Liste | Uymayanlar ({n}) | Do not fit ({n}) |
| Liste | Kontrol edin ({n}) | Please check ({n}) |
| Dolu hücre | Dosyadaki "{yazı}" yazılmadı, programdaki değer duruyor. | "{yazı}" in the file was not written; the value in the program stays. |
| Düzeltme | {n} satırda {alan} sütununda {öteki alan} değeri var. | In {n} rows the {alan} column holds a value of {öteki alan}. |
| Düzeltme | Taşı / Olduğu yerde kalsın / Nereye? | Move / Leave it there / Where to? |
| Düzeltme | {alan} sütununun çoğu uymuyor. Eşlemeyi düzeltin. | Most of the {alan} column does not fit. Edit the matching. |
| Yinelenen başlık | "{ad}" başlığı {n} kez geçiyor ve yeri değişmiş. Yeniden eşleyin. | The heading "{ad}" appears {n} times and has moved. Match it again. |
| Bağlama | "{yazı}", {firma}, {n} kayıt. {aday} ile bağlansın mı? | "{yazı}", {firma}, {n} records. Link them to {aday}? |
