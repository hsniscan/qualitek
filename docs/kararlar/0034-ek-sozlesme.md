# Karar 0034 eki: Excel yüklemenin sözleşmesi

Durum: 8-1s yazıldı (31 Aralık 2026). Tiplerde geçerli olan `contract.ts` dosyasıdır; aşağıdaki bloklar onun okunur halidir. Bu metin **8-1s** parçasının içeriğidir; öteki parçalar onun üstünde yan yana yazılır. Gerekçeler `0034-excel-yukleme.md` içindedir. Birleştikten sonra değiştirmek isteyen parça bu dosyayı ve `contract.ts` dosyasını aynı PR'da değiştirir ve koordinatöre söyler.

## 1. 8-1s ne ekler

| Dosya | İçerik |
| --- | --- |
| `libs/engine/src/records/import/contract.ts` | §2 ile §4'ün tipleri, kod listeleri, `RUN_MOVES`, `mayMove`; `ImportingAccess`, `ImportRunsOf`, `MayReplace` imzaları |
| `libs/engine/src/records/model/import-limits.ts` | `IMPORT_LIMITS`, sunucu yarısı. Tarayıcıya da gider (`@qualitek/engine/records`): parçayı istemci böler. Dosyanın baytı, sütunu ve açılmış hali okuyucunun kendi dosyasındadır (`apps/web/src/import/read/limits.ts`, 8-1a) |
| `libs/engine/src/records/model/texts.ts` | Uymayan metnin saf işlevleri (§6), gerçek halleriyle |
| `libs/engine/src/records/model/change-path.ts` | Yalnız `rolePathOf(columns)`: değişikliğin yetkisi hangi yolla sorulur; `@text.` önekini atar (§6) |
| `libs/engine/src/index.ts` | Bunların dışa aktarması |
| `apps/api/src/guards.ts` | §5'in gövde sınırları ve testi |
| `apps/api/src/imports/digest.ts` | Parçanın özeti: ham gövdenin SHA-256 değeri |
| `apps/api/src/imports/routes.ts`, `projects/routes.ts` | Boş rota listesi ve kaydı |
| `apps/web/src/api/imports-schema.ts` | Cevapların zod şemaları ve hata kodları; motorun tipleriyle aynı kaldıkları tip testiyle sınanır |
| `apps/web/src/messages-imports.ts` | Kodların iki dilde metinleri. Ekranın öteki metinlerini 8-1e ekler |

Hiçbir rota açmaz, `route-table.test.ts` değişmez: her parça kendi rotasını ve satırını birlikte ekler. O güne kadar bu yollar, hiç olmayan yol gibi 404 verir.

## 2. Yükleme, parça, geri alma

```ts
import type { JsonValue } from '@qualitek/definition'

export const IMPORT_LIMITS = {
  fileRows: 100_000,           // okuyucunun `rows` sınırıyla aynıdır; 8-1e ikisini testte karşılaştırır
  chunk: { records: 400, values: 20_000, bytes: 2 * 1024 * 1024 },
  staleAfterMs: 120_000, pauseMs: 100, undoWaitMs: 3_000, textLength: 200, fileNameLength: 200,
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
  // Sayılar (lastPart ile texts arası) yalnız dosya adını gören ya da yüklemeyi geri alabilen kişiye verilir (kural 10)
  lastPart: number | null      // 0: hiç parça yok
  nextUndo: number | null      // geri alınmamış en büyük parça; kalmadıysa da null
  planned: number | null; opened: number | null; changed: number | null
  refused: number | null; texts: number | null
  fileName: string | null      // yükleyen ile o türde bütün firmalarda `import` hakkı olan dışında null
  fileHash: string | null      // yalnız yükleyene
  canResume: boolean           // yükleyen, writing
  canUndo: boolean             // status undone değil ve kişi geri almayı başlatabilir (kural 10)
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
  | { op: 'create'; id: string; type: string; row: number
      values: JsonValue; texts?: Record<string, string> }
  | { op: 'update'; id: string; type: string; version: number; row: number
      changes: JsonValue; texts?: Record<string, string> }
// `values`, `changes`: rota 7'nin (toplu yazma) biçimi. `texts`: yol -> uymayan metin (karar §4a).
// `row`: dosyadaki satır; kayda yazılmaz, ret listesi geri verir. `delete`, `restore` kabul edilmez.

// POST /imports/:runId/chunks/:part      part 1'den başlar, ardışıktır
export interface ChunkRequest {
  person: string
  planned: number              // yazılmış artı kalan; sürdürmede yenilenir
  rows: ImportRow[]            // yalnız last: true ile boş olabilir
  last: boolean
  proposes?: boolean           // ekran onay bekleyen değeri biliyor (8-9b1); yoksa satır bugünkü gibi reddedilir
}
export interface ChunkResponse {
  part: number
  replayed: boolean
  written: { id: string; version: number }[]
  unchanged: string[]
  refused: RefusedRow[]
  kept: { id: string; row: number; path: string }[]   // metin yazılmadı: yerde değer ya da görünmeyen bağ var
  proposed: number             // bu parçanın açtığı öneri sayısı; `proposes` demeyende hep 0
  left?: { id: string; row: number; path: string       // yalnız `proposes` diyene: ne yazılan ne önerilen değer
           why: 'stands' | 'waits' | 'text' | 'new' }[]   // ana firmanın değeri duruyor; zaten bekliyor; okunamadı; kayıt yeni açıldı
  withdrawn?: { id: string; row: number; path: string }[]   // yalnız varsa: aynı tarafın bekleyen önerisi kapandı, yerine yenisi açılmadı
  replaced?: number            // yalnız varsa: yerini bu parçanın yeni önerisine bırakan eski öneri sayısı
  run: ImportRunView
}
export interface RefusedRow {
  id: string; row: number; code: ImportRowCode
  fields: { path: string; code: FieldCode }[]
}
export type ImportRowCode = RowCode
  | 'no_create' | 'key_text' | 'party_unknown' | 'required' | 'key_twice' | 'closed'

// GET  /imports/:runId              -> ImportRunView
// POST /imports/:runId/stop         { person } -> ImportRunView                      "Böyle bırak"
// POST /imports/:runId/undo/check   { person, before: number | null }
//   -> { ok: boolean; next: number | null; changedSince: number     next null olunca denetim biter
//        proposals?: { open: number; accepted: number } }            yalnız öneri doğuran yüklemede
// POST /imports/:runId/undo         { person, part: number }        part: beklenen `nextUndo`; hiç parça yoksa 0
export interface UndoResponse {
  part: number; replayed: boolean; reverted: number
  skipped: SkippedRecord[]     // bugünkü tip (undo-operation.ts)
  partiesLeft: number          // yüklemenin açtığı, kullanılmayan ama kişinin firma hakkı olmadığı için açık kalan firmalar
  accepted?: number            // yalnız öneri doğuran yüklemede: onaylanmış değer yerinde kalır, sayısı
  run: ImportRunView
}

// POST /imports/:runId/parties      { person, id, name, kind } -> { id }            `PUT` ile ilk parça arasında (8-4b)
```

**Kurallar**

1. **Hak.** Kapı: `record` türü, `import` eylemi. Yüklemenin **ana türünde** `create` ve `update`, `import` ile **aynı izin satırından** istenir (0014 §2 yarım yetkileri birleştirmez); yazılan alanın `editable_by` rolü de o satırın rolüdür. Satırın türü ana tür değilse yalnız `create` satırı ve yalnız girişin `open` listesindeki bir bağın hedef türü kabul edilir; onda `create` hakkı yeter. Başka tür ve başka işlem `no_create` alır. Bağı kişiye kapalı olan tür listede yokmuş gibidir. `imports` girişi `mode: "update"` ise açılan türlerinki de dahil her `create` satırı `no_create` ile reddedilir. Geri alma: `records` rotalarının geri alma hakkı; `import` hakkı istenmez ve bu hakkı olmayana cevapta dosya adı null'dur. Kimin başlatabileceği kural 10'dadır.
   - **Açılanların yazılması** (8-4a). Açılan kayıt olağan `create` satırıdır, `type` değeri ana tür değildir; gövde biçimi aynıdır. Ekran açılanları bağ sırasıyla ilk parçalara koyar (aynı parçada ona bağlı satır da yazılabilir). Açılan reddedilirse ona bağlı satır olağan bağ hatasıyla (`link_not_found`) reddedilir, parça durmaz. `planned` ve `opened` açılanları da sayar. Geri alınca onlar da gider; araya giren başka bir işin kullandığı ya da değiştirdiği kayıt yerinde kalır ve `skipped` içinde söylenir.
   - Süzmeyi 8-1b'nin `access/import-rights.ts` dosyası yapar: `importingAccess(access, type)` ana türün `create` ve `update` izinlerini, aynı rolde `import` izni olanlara daraltan bir `Access` verir. Roller izinler indirgenmeden seçilir (`access.importing`): `import` vermeyen geniş bir ikinci rol, dar rolün yükleme hakkını ne siler ne genişletir. Yazıcıya o geçirilir, yazıcının dosyaları değişmez. 8-1c aynı işlevi çağırır.
2. **Kimin yüklemesi.** Parça, `stop` ve sürdürme yalnız `created_by` kişisinindir; saklı cevap dönmeden **önce** sorulur. Başkasının yüklemesi 404'tür; `PUT` başkasının `runId` değeriyle gelirse de öyledir. `stop`, durum `stopped` ise aynı cevabı yineler, başka durumda `not_resumable` verir.
3. **Sıra ve kilit.** Projenin sırası (paylaşımlı), `import_run` satırı (`for no key update`), işlem satırı, kayıtlar. Parça `import_run` satırını `nowait` alır, alamazsa 503. Geri alma en çok `undoWaitMs` bekler (`lock_timeout`): karar 0018'in "bağlantı tutarak beklenmez" kuralının tek istisnası budur. Kilitten sonra `status` sorulur: parça yalnız `writing` iken yazılır.
4. **İşlemi ilk yazan parça açar.** `operation_id` boşsa `openOperation`, doluysa `resumeOperation`. Kişi, `actor_party_id` ve `definition_version_id` her parçada `import_run` satırıyla karşılaştırılır; ilk parçaları bütünüyle reddedilen yükleme de böyle denetlenir.
5. **Yineleme.** Özet, istemcinin gönderdiği ham gövdenin SHA-256 değeridir ve sunucuda hesaplanır. `(runId, part)` yazılmış ve özet aynıysa saklı cevap (`replayed: true`), farklıysa `chunk_taken`; `part` sıradaki değilse `chunk_out_of_order`.
6. **Sayılar.** `opened`, `changed`, `refused`, `texts` parça satırlarının toplamıdır, parçayla aynı veri tabanı işleminde yazılır. `last: true` durumu `done` yapar; yazılacak satır kalmadıysa boş `rows` ile gönderilir. `first_seq` ve `last_seq` hiç değişiklik yazmayan parçada boştur; onun geri alınması yalnız `undone_at` doldurur. `texts` yazılan kayıtlara gönderilen metinlerin sayısından `kept` çıkarılarak bulunur; parçanınki saklı cevabın yanında durur (`import_chunk.reply`), cevapta yalnız yüklemenin toplamı (`run.texts`) vardır. Aralığı yazıcı vermez: 8-1b aynı veri tabanı işleminde `operation_id` ve `seq >` önceki son değer ile okur.
7. **Geri alınan parça** `part` ile adlanır ve **önce o sorulur:** geri alınmışsa ve `undone_by` isteyen kişiyse, yükleme `undone` olsa da saklı cevap (`import_chunk.undo_reply`) döner. **Başka kişiye** `skipped` boş, `replayed: true` döner: saklı cevap, geri alanın görebildiği kayıt ve alan adlarını taşır. Yükleme `undone` iken geri alınmamış parça istenirse ve `undo/check` için `already_undone`; başka parça sıradaysa `chunk_out_of_order`. İlk istek durumu `undoing`, son parça `undone` yapar. Hiç parçası olmayan yükleme `part: 0` ile doğrudan `undone` olur.
8. **"Geri alındı" yalnız `import_run.status = 'undone'` demektir;** `revert` işleminin varlığından okunmaz. Hedefi `import` olan `revert` işlemi geri alınamaz.
9. **Yer.** `atOnce` parça, geri alma ve karşılaştırma için ayrı ayrı 1'dir; parça ve geri alma `BATCH_SLOTS` içinden geçer (`inAll`).
10. **Geri almayı kim başlatır, sayıları kim görür.** Geri almayı yalnız yükleyen ya da o türde **bütün firmalarda** `update` (yükleme kayıt açtıysa `delete` de) hakkı olan kişi ister. `canUndo`, `undo/check` ve `undo` bunu tek işlevden (`mayUndoRun`) sorar; yüklemeyi gören ama hakkı olmayan kişi hiç yazmayan parçada, `part: 0` ile ve yinelemede de 403 `forbidden` alır, durum değişmez. Kayıt başına yetki ayrıca sorulur (`ok: false` ya da `undo` için 403). **Yüklemenin sayıları yalnız dosya adını gören ya da yüklemeyi geri alabilen kişiye verilir; ötekine hepsi birlikte null'dur.**
11. **Firma açma** (8-4b, `imports/party-routes.ts`, göç 0046). Hak `manage_users` (`people`, `manager`); yükleme kişinin kendi `writing` yüklemesidir: başkasınınki ya da olmayan 404, durumu başka olan 409 `not_resumable`. Yeni firma 201, yineleme ve yeniden açılan 200. **Dönen kimlik gönderilenden farklı olabilir:** aynı adla kapalı firma varsa o satır, istenen türle yeniden açılır; bu yükleme aynı adı ve türü zaten açtıysa onun kimliği döner. Açık firma aynı addaysa 409 `party_name_taken`; öteki kodlar firmalar sayfasındakilerdir (`people/outcomes.ts`).
12. **Firma kapama.** Durum `undone` olduğu veri tabanı işleminde, yüklemenin açtığı ve §4'te sayılan yerlerin hiçbirinde geçmeyen firma kapanır (hiç parçası olmayan yüklemede de). Üye ve davet hangi durumda olursa olsun, kayıt, atama ve eşleme silinmemişse sayılır. Kişinin firma hakkı yoksa geri alma yine yapılır, firma açık kalır, `partiesLeft` sayısını söyler. Kapalı firma yeni değerde `party_unknown` alır. Kayıt geri gelince (geri getirme ya da `revert`) yazıcı, son adımında `app_parties_reopen` ile o kaydın kapalı firmasını açar (göç 0047); açılan firma artık yüklemenin sayılmaz.
13. **Onay bekleyen değer** (8-9b1). Öneri, parçanın kayıtlarıyla aynı veri tabanı işleminde ve onlardan sonra yazılır; satır reddedilirse önerisi de yoktur. Yalnız öneri doğuran parça işlem açmaz; kaydı `written`, `unchanged` ve `refused` listelerinin hiçbirinde değildir. Geri alma açık önerileri parça parça kapatır (istek başına en çok `chunk.values`), onaylanana dokunmaz; **ilk** istekten sonra kalanı da kimseye söylenmez ve onaylanamaz (`stillAsked`). Aynı tarafın bekleyen önerisini kapatan değerler karar §7'dedir: ekran, `withdraws` içinde `next` dolu olanı **kayıttaki değerle aynı olsa da** ve `waits` içindeki değerleri de parçanın `changes` alanında gönderir; göndermezse birincide öneri açık kalır. Parçanın ve tek yüklemenin cevabındaki `run.asked` (`{ records, proposed, withdrawn, replaced }`, yalnız varsa) bütün yüklemenin toplamıdır; listelerde yoktur. Geri alma denetimi `proposals.closed` ile yüklemenin kapattığı, geri gelmeyecek eski önerileri sayar. Yalnız öneri doğuran yükleme de yükleyenin "Son işlemler"indedir.
14. **Hücre ve form** (`/records/:type/:id/update`, `/records/:type/batch`): gövdede isteğe bağlı `proposes: true`. Cevaba `proposed: { id, recordId, path, isNew }[]` eklenir (`isNew: false`: aynı değer zaten bekliyordu, `id` onundur) ve yalnız varsa `withdrawn: { recordId, path }[]` eklenir (kayıttaki değer yeniden gönderildi ya da yere doğrudan yazıldı, bekleyen öneri kapandı; yinelenen istekte yoktur): ekran yalnız kişinin yazdığı alanı göndermelidir. Yalnız öneri varsa `operationId` null'dur. Yinelenen istek aynı önerileri söyler. Söylemeyen istek bugünkü cevabı alır.
15. **Geri çekme:** `POST /records/:type/proposals/withdraw` `{ person, ids }` (1-400) -> `{ withdrawn: string[], skipped: { id, code: 'not_found' | 'decided' }[] }`. Yalnız öneren; başkasının, olmayan ve artık görünmeyen `not_found` alır. Zaten geri çekilmiş olan (kendi isteğiyle ya da aynı tarafın yeni değeriyle) `withdrawn` alır; `decided` yalnız onay ya da rettir. İşlem açmaz; kapı `update` ister.
16. **Onay** (8-9b2): `POST /records/:type/proposals/accept` `{ requestId, person, ids }` -> `{ operationId, written: string[], already: string[], skipped: { id, code, fields }[] }`. Değer istekte yoktur. Bir onayın bütün parçaları aynı `requestId` ile gelir ve tek `bulk_edit` işlemidir; parça en çok 2.000 değer ve 400 kayıttır (`part_too_large`), onayın bütünü 10.000 kaydı geçemez (`too_many_records`). Aynı kayıt sonraki parçada yeniden gelebilir. `already`: yazılacak şey yoktu ya da kişi daha önce onaylamıştı. `skipped.code`: `not_found`, `forbidden`, `decided`, `same_place` (aynı yere iki öneri, hiçbiri yazılmaz), `value_changed`, ya da yazıcının kodu. Atlanan öneri açık kalır.
17. **Ret** (8-9b2): `POST .../proposals/reject` `{ person, ids, note? }` -> `{ rejected, skipped }`; not en çok 500 harftir ve hepsine geçer. İşlem açmaz, yinelenmesi güvenlidir.
18. **Okuma** (8-9b2): `POST .../proposals/list` `{ side?, status?, runId?, recordIds?, path?, like?, after? }` -> `{ proposals, hasMore, fields, lists, stamp }` (200'lük sayfa); `GET .../proposals/count`; `GET .../proposals/groups` -> `{ groups, fields, lists, stamp }`, yani kişinin kararını bekleyenler firma ve yükleme başına. `fields` cevapta geçen her `path` için bir kez `{ name, type, unit?, list? }` verir (ad grubuyla: "RT (Radiography), Result"), `lists` onların seçeneklerini: açık tabloda sütunu olmayan alan da adıyla yazılır. Cevapta geçmeyen alanın adı, türü ve listesi orada yoktur. `like` bir önerinin kimliğidir: onunla aynı firma ve yüklemedekileri verir. Görülmeyen `like` ya da `after`, olmayanla aynı 404'ü alır.
13. **İşlemsiz yükleme listede.** Rota 12 `bulk=true` iken, kişinin firma açmış ve `operation_id`si boş yüklemelerini de verir: `id` yüklemenin kimliğidir, `records` 0, `canRevert` false. `limit` yalnız işlemleri sayar, `next` hep bir işlemin kimliğidir; yükleme, açıldığı ana göre tek bir sayfada yer alır. İşlemi olan ama kayıtları çöpte olduğu için listeye girmeyen kendi yüklemesi de, işleminin kimliği ve yeriyle, yalnız yükleyene verilir.

## 3. Karşılaştırma

```ts
// POST /records/:type/import/compare     yalnız okur
export type Cell =
  | { value: JsonValue }       // okunmuş değer; bağda ve firmada kişinin seçtiği kimlik, yersiz çoklu bağda kimlikler de
  | { ref: string; chosen?: Record<string, string> }   // bağ, firma: dosyadaki metin, sunucu arar
                               // `chosen`, yalnız yersiz çoklu bağda: `many` içindeki `text` -> seçilen kimlik
  | { text: string }           // alana uymayan metin
export interface CompareRequest {
  importId: string
  runId: string | null         // sürdürmede dolu: `changedSince` onunla hesaplanır
  /** Açılması onaylananlar (8-4). `key`: türün `key` alanlarının hepsi; bağ olan parça bir kaydın ya da başka bir
      açılanın kimliğidir. */
  opens: { type: string; id: string; key: Record<string, JsonValue> }[]
  /** Yer tutan bağ -> yerine geçen bağ; boş: çalışmıyor. Tanımdaki `stand_in` ile aynı değilse 400. */
  standIn: Record<string, string>
  proposes?: boolean           // parçadaki gibi; yoksa onaya gidecek değer `locked` içindedir
  /** `as`: kişinin `similar` içinden seçtiği kayıt; null: seçilmedi. */
  rows: { row: number; as: string | null; cells: Record<string, Cell> }[]
}

export type Side = { value: JsonValue } | { text: string } | null
export interface ChangedCell {
  path: string
  now: Side; next: Side        // yersiz çoklu bağda `next` yalnız eklenecek kimliklerdir
  drops?: string[]             // `now` metninin `next` içinde olmayan parçaları: onaysız yazılmaz (§6)
  wasEmpty: boolean            // bugün ne değer ne metin var
  changedSince: boolean        // bu yükleme yazdı, sonra başka bir işlem değiştirdi: işaretsiz gelir
  approval: 'fill' | 'replace' | null           // onaya gidecek: yer boş ya da dolu (8-9b1; yalnız `proposes`)
  waited?: { asked: Side; by: ToldValue | null }   // orada bekleyen başka değer, buna yer bırakır; `by` null: kişinin kendisi
}
/** Karışabilen kayıt. `why`: yazımı benzer; numaranın bir parçası dosyada yok; aynı yerine geçen bağda aynı numara,
    satırın ya da kaydın kendi yer tutan bağı yokken. */
export interface Similar {
  id: string; key: string
  why: 'spelling' | 'no_part' | 'stand_in'
  /** Toplu onaya girebilir: o kaydın yer tutan bağının numarası yerine geçenin numarasıdır, kendi
      numarası da aynı yazılmıştır (karar §4, 3). Bu yüklemenin kendi açtığı kayıtta hep false: tek tek sorulur. */
  stoodIn: boolean
  /** Kişi o kaydı, numara parçalarıyla birlikte yazabilir; değilse "Programdakine yaz" çizilmez. */
  canWrite: boolean
}
interface Common {
  row: number
  links: Record<string, string | string[]>      // çözülen bağ ve firma: yol -> kimlik; yersiz çoklu bağda hep dizi
  texts: Record<string, string>                 // metin olarak yazılacaklar, tanımsız bağlar dahil
  many: { path: string; text: string; ids: string[] }[]    // birden çok görünen kayıt: kişi seçer. Yersiz çoklu
                                                // bağda `text` parçadır, yol başına birkaç satır olabilir
  kept: { path: string; text: string }[]        // uymayan metin yazılmaz: hücrede geçerli değer var ya da yer onaya bağlı (kural 13)
  doubts: { path: string; rule: string }[]      // sarı (§6); satır yazılınca kaydın alacağı hale göre
}
/** Kaydın bugünkü firması; yeni satırda dosyanın ya da kişinin hakkının söylediği firma. null: kişi alanı orada
    görmüyor ya da firma belli değil. Türün firma alanı yoksa anahtar hiç gelmez. */
interface Whose { party?: string | null }
export type CompareAnswer = Common & (
  | Whose & { is: 'new'; similar: Similar[]       // boş değilse "zaten var" grubudur, işaretsiz gelir
      leftOut?: string[] }                        // yalnız `proposes`: yeni kayda yazılmayan, ancak önerilebilecek yerler
  | Whose & { is: 'binned'; key: string }               // çöpte aynı numara var: ayrı grup, işaretsiz
  | Whose & { is: 'same'; id: string; version: number; key: string }
  | Whose & { is: 'differs'; id: string; version: number; key: string
      formerKey: string | null; cells: ChangedCell[]; locked: string[]
      stands?: { path: string; now: Side; next: Side }[]   // yalnız `proposes`: ana firmanın değeri duruyor, yazılmaz
      waits?: string[]                                     // yalnız `proposes`: aynı değer zaten onay bekliyor
      withdraws?: { path: string; now: Side; asked: Side; by: ToldValue | null; next: Side }[] }   // yalnız `proposes`: satır yazılınca
                                // kapanacak kendi önerileri; `asked` bekleyen değer, `next` parçada gönderilecek değer
  | { is: 'refused'; code: ImportRowCode; fields: { path: string; code: FieldCode }[] })
// -> { rows: CompareAnswer[] }  istekteki sırayla
```

`refused` kodları: `RowCode` ile `no_create` (açma hakkı ya da girişin `mode`'u), `key_text` (numaranın parçası okunamadı ya da bağı bulunamadı), `party_unknown`, `required` (zorunlu alan boş), `key_twice` (istemci koyar: dosyada yinelenen, farklı satırlar), `closed` (kayıt görünür, değiştirilemez).

- **Bağ numarayla değil, anahtarıyla aranır.** Bağın türünün anahtarı başka bir bağdan geçiyorsa (spool, isometric'in altındadır: aynı spool no yüz isometric'te vardır) `ref`, aynı satırın öteki anahtar bağları çözüldükten **sonra** `buildKey` ile aranır. Numara tek başına eşleşme sayılmaz; `opens` da türün bütün `key` alanlarını taşır.
- **`as`:** cevap `differs` ya da `same` olur ve `version` taşır; numara parçaları da fark sayılır (`path` numara alanı). Kişinin görmediği ya da olmayan kimlik `refused` / `link_not_found` değil, `refused` / `not_found` alır. Bir kaydı iki satır seçemez: istemci ikisini de `key_twice` yapar.
- **`stand_in` araması** o dosyada `standIn` boş olsa da yapılır (karar §4). Yalnız kayıttaki yer tutan bağ yerine geçenin numarasını taşıyorsa ya da satırın yer tutan bağı boşsa, `standIn`den gelmişse veya yerine geçenin numarasını taşıyorsa aday verir; iki dolu ve farklı yer tutan bağ (212. karar) ile iki dolu ve farklı öteki numara bağı ayrı kayıttır. `standIn`den doğan ya da yerine geçenin numarasını taşıyan yer tutan bağ, `as` ile ya da eski numarayla bulunan kayıtta fark sayılmaz.
- **Dolu değerin kapısı:** `MayReplace` hayır diyorsa hücre `locked` içindedir (karar §7). İstek `proposes` diyorsa `cells` içinde `approval: 'replace'` olur; birlikte onaylanan alanların boş yeri de öyledir (8-9b1).
- Bağı bulunamayan satır, bağ numaranın parçasıysa `refused`/`key_text`, değilse `texts` içindedir. "Programda olmayanlar"da işaretlenen kayıt `opens` ile gelir: bağı çözülmüş sayılır.
- **Firma adı** kişinin firma süzgecindeki çemberde aranır (alanı yazabilen kişi bütün firmaları arar): kendi firmasından başkasını bilmeyen kişiye var olan firma ile olmayan ad aynı cevabı verir. Kimlikle (`value`) gelen firma da böyledir; gizli alan `links` içine girmez.
- **`party`** kaydın bugünkü firmasıdır, dosyanın onu değiştirmek istemesi cevabı değiştirmez. Ekran "Hangisi?" sorusunu bununla ayırır (karar §3): `null` ise ya da dosya firmayı değiştiriyorsa soru cevaplanamaz, hücre yazılmaz. Kaydın o alanı kişiye kapalıysa ya da alan bütün kayıtlarda gizliyse `null` gelir, kimlik hiçbir listede geçmez.
- **Yersiz çoklu bağ** (8-7d, karar §4a): `many` içinde parçası olan hücre `links` içinde yoktur, bir kısmı yazılıp kalanı düşmesin. Ekran seçimi `{ ref, chosen }` ile geri gönderir; kişinin göremediği ya da olmayan seçim sayılmaz, soru yeniden gelir.
- `kept`, yerde kişinin görmediği bir bağ olduğunda da doludur; nedeni ayrılmaz.
- **Görünmeyen kayıt olmayanla aynı cevabı alır:** `binned`, `similar`, `many` ve `texts` için de geçerlidir. Metnin nedeni ("yok" ya da "size açık değil") cevapta ayrılmaz.
- `binned` istisnası: kaydı bir yüklemenin geri alınması sildiyse cevap `new` olur. Çöpü görmeyene de `new` denir.
- `changedSince`: hücrenin son `record_change` satırı bu yüklemenin ve onun `revert` işlemlerinin dışındaysa ve bu yükleme o yere daha önce yazdıysa.

- **Yerine geçenin altında aranan bağ** (8-4a): kaydın yer tutan bağı artık başkaysa (gerçek isometric), satırın yer tutucu altında bulunan bağı (hattın spool'u) o kayda yazılmaz: kendi numarası aynıysa fark sayılmaz, değilse `kept` içinde söylenir.
- **Sürdürmede** bu yüklemenin **açtığı** kayıt aday kalır ama toplu onaya girmez (`stoodIn: false`), tek tek sorulur: dosyanın başka bir satırı da olabilir, farklı eşlenmiş aynı satırı da. Aday sayılmasaydı ikincisinde kaynak yeniden açılırdı.

### Açılacakları sorma (8-4a)

`POST /records/:type/import/opens`, yalnız okur. Kapı, gövde sınırı (2 MiB) ve yer karşılaştırmayla ortaktır: bir kişinin ikisinden aynı anda tek isteği yürür.

```ts
interface OpensRequest {
  importId: string
  /** `key`, `id`: compare'deki `opens` gibi. `values`: satırların hepsinde aynı olan öteki değerler (bağ ve firma kimlikle).
      Boş liste yalnız `types` sorar. */
  opens: { type: string; id: string; key: Record<string, JsonValue>; values: Record<string, JsonValue> }[]
}
interface OpensResponse {
  /** Girişin `open` listesindeki her bağın hedef türü, bağ yönünde sıralı (önce üstteki). Kişiye kapalı bağ yoktur. */
  types: { type: string; canOpen: boolean; roles: { tr: string; en: string }[] | null }[]
  opens: {
    id: string
    similar: { id: string; key: string }[]   // aynı üst kayıtta yazımı benzer, kişinin gördüğü kayıtlar; en çok 5
    like: string[]                           // listede yazımı benzer olan öteki açılanlar; en çok 5
    required: string[]                       // zorunlu olup boş kalan alanlar
    code: string | null                      // `required` dışında yazılamayacaksa nedeni: ilk yanlış alanın kodu ya da `no_create`
  }[]
}
```

- `roles`: `canOpen` false iken o türü açabilen rollerin adı; yalnız "Roller" ekranını açabilen kişiye (`manageRoles`). Ötekine, `canOpen` true iken ve giriş `mode: "update"` ise null.
- Kişinin görmediği kayıt, bağ ve firma yokmuş gibidir: `similar` söylemez, `code` olmayan kimlikle aynıdır.
- Bilinmeyen tür, `open` dışındaki tür ve iki kez geçen `id`: 400. Ana türde `import` yoksa 403.
- Yazmayı bağlamaz: son sözü parçayı yazan yol söyler.

## 4. Düzeltme önerisi ve eşleme belgesi

```ts
/** Kuralın da 5. aşamada yapay zekânın da ürettiği tek biçim. */
export interface FixProposal {
  id: string
  origin: 'rule' | 'suggested'
  moves: { from: string; to: string }[]         // yollar; aynı satır içinde, hepsi birlikte
  choices: string[] | null                      // tek değerin birden çok olası yeri: `moves` boştur, kişi seçer
  rows: [first: number, last: number][]        // satır aralıkları
  count: number
  examples: { row: number; cells: Record<string, string> }[]   // en çok 3
}
export type FixAnswer = { id: string; do: 'move'; to?: string } | { id: string; do: 'leave' }
/** Kaynağı ne olursa olsun her öneri, gösterilmeden ve uygulanmadan önce bundan geçer. */
/** Eşleme hangi sütunun numara, firma ya da dolu hedef olduğunu söyler. */
export type FixCheck = (proposal: FixProposal, row: RowSoFar, mapping: MappingDocument) => boolean
export type RowSoFar = { row: number; cells: Record<string, string> }

export type Origin = 'person' | 'name' | 'suggested'            // `suggested` onaysız sayılmaz
export interface MappingDocument {
  form: 1
  header_rows: 1 | 2
  columns: { group: string; name: string; nth: number
             // `group`: üst başlık. `header_rows` 1 ise yalnız yinelenen ya da adı belirsiz başlıkta, üstteki satırın metni
             // Yalnız yinelenen ya da adı belirsiz başlıkta dolu: dosyada bir kez geçen, adı belirsiz olmayan en yakın
             // başlık ve kaç sütun ötede olduğu
             left: string | null; left_gap: number | null
             right: string | null; right_gap: number | null
             path: string | null; place: string | null; origin: Origin }[]
  values: { path: string; text: string; to: JsonValue; origin: Origin }[]
  answers: { path: string; question: string; seen: string; answer: string; origin: Origin }[]
  fixes: { moves: { from: string; to: string }[]; choices: string[] | null
           answer: string; origin: Origin }[]                   // `answer`: 'move', 'leave' ya da seçilen yol
}
```

`choices` dolu öneride değerin durduğu sütun `examples` içindedir: seçenek olmayan tek yoldur. Saklanan `fixes` satırında ise `moves` her seçenek için bir `{ from, to }` taşır (8-10): aynı seçenekleri olan iki sütunun cevabı karışmaz.

`values` iki şey söyler: bağın ve firmanın yazımı (`to` kimlik) ile seçenek sütununun yazımı (`to` seçeneğin kimliği, `null`: yazı olduğu gibi kalsın). Seçenek yazımı aynı listeyi kullanan her sütun için ayrı satırdır ve `answers` içinde karşılığı yoktur.

### Saklanan eşlemenin rotaları (8-5a)

```ts
interface MappingView { id: string; name: string; sheetName: string | null; headerHash: string
                        usedAt: string; version: number; document: MappingDocument }
// GET /records/:type/import/mappings -> { mappings: MappingView[] }, en son kullanılan önce, en çok 50
// PUT /records/:type/import/mappings/:mappingId
//     { person, name, sheetName, headerHash, version: number | null, document } -> MappingView
```

- **Hak:** türde `import`; yoksa 403, tür okunmuyorsa 404. **Taraf:** `import` hakkı bütün firmalarıysa `party_id` boş, değilse kişinin tarafı. İki hakkı da olan yalnız ortak eşlemeleri görür ve onlarda yalnız bütün firmalara açık rolünün gösterdiği alanları okur. Öteki tarafın, başka türün ya da projenin eşlemesi 404'tür; yüklemeyi açarken adı verilirse `unknown_mapping`.
- `version: null` yeni açar; dolu ise değiştirir, uymuyorsa 409 `version_conflict`. Saklananla aynı içerik her zaman kabul edilir ve sürümü artırmaz; sürüm de uyuyorsa yalnız `usedAt` yenilenir.
- **Kişiye söylenmeyen satır** (kapalı alanın yolu; `values.to`, `answers.answer` ya da `answers.seen` metninin herhangi bir yerinde görmediği kayıt ya da firma; türü bilinmeyen kimlik görünmüyor sayılır) cevapta yoktur, kaydederken yerinde kalır. Gönderilen belgede böyle satır varsa saklanmaz; cevap nedenini söylemez, istemci cevaptaki belgeyi geçerli sayar. Dosyada olup belgede satırı olmayan sütun **yeniden sorulur**.
- **Tanımda artık olmayan yol:** sütun satırı, türün bütün alanlarını gören kişiye söylenir (ekran yeniden sorar); ötekine kapalı alan gibidir, yoksa ikisi cevaptan ayırt edilirdi. O yolun yazımı, cevabı ve düzeltmesi kimseye söylenmez, saklı kalır.
- Aynı soruya iki kişi ayrı cevap verdiyse ve kişi ikisini de görüyorsa ikisi de söylenmez, yeniden sorulur; yalnız "yazılmasın" (`path: null`) bir yere yol verir.
- **Biçim:** bilinmeyen ad, iki kez geçen sütun (`group`, `name`, `nth`), iki kez geçen yazım (`values` içinde `path`, `text`; firmaya göre değişen yazımı istemci yalnız `answers` içinde söyler), `left` ile `left_gap`ten yalnız birinin dolu olması 400'dür. `headerHash` 64 küçük onaltılık hane (SHA-256), `to` tek değer ya da tek değerlerin listesidir. Belge 256 KiB, gövde 300 KiB'yi geçerse 413; görmediği satırlarla birlikte 512 KiB'yi geçerse de 413.
- Eşleme kayıt değil ayardır: `operation` ve `record_change` satırı açmaz.

## 5. Hata kodları ve istemci

| Cevap | Kod | İstemci |
| --- | --- | --- |
| 409 | `run_taken` | Yeni `runId` ile yeniden açar |
| 409 | `chunk_taken`, `chunk_out_of_order` | Durur, `GET` ile okur, **yeniden karşılaştırır**. Numarayı artırıp aynı satırları göndermez |
| 409 | `not_resumable` | Durur: yükleme durduruldu ya da geri alınıyor |
| 409 | `party_changed`, `definition_changed` | Durur, nedeni söyler; `stop` önerir, kalan satır yeni yüklemedir |
| 409 | `party_name_taken` | Yalnız firma açmada: o adla açık bir firma var; listeden seçilir |
| 409 | `already_undone` | Biter |
| 409 | `id_taken` | `create` satırlarından birinin kimliği var olan bir kaydındır; parçanın hiçbir satırı yazılmamıştır, numarası boştur. Kimlik bu yüklemede kendi yazdığı kayıtsa **yeniden karşılaştırır**; değilse parçanın `create` satırlarına yeni kimlik verip aynı numarayla gönderir. Aynı baytları yinelemez |
| 400 | `invalid_request` | Program hatasıdır: durur, yinelemez |
| 403 / 404 | `forbidden` / `not_found` | Durur |
| 413 | `payload_too_large` | Parçayı ikiye böler; numara hiç yazılmamış olduğu için aynıdır |
| 429, 503, ağ hatası, cevapsız istek | bugünkü zarf kodları | **Aynı baytları aynı numarayla** 0,5, 1, 2, 5 sn sonra yineler; sonra "yarım kaldı" |

Gövde sınırı (`guards.ts`): `/imports/:runId/chunks/:part` ile `/records/:type/import/compare` ve `/records/:type/import/opens` 2 MiB (okununca sayılır); `/records/:type/import/mappings/:mappingId` 300 KiB; ötekiler olağan 8 KB.

## 6. Uymayan metnin ortak biçimi

- `record.data` içinde ayrılmış anahtar: `"$text": { "wps": "WPS-09", "welders[1]": "K-031", "side_1.material_grade": "?" }`. Yol yazımı `imports.columns` içindekiyle aynıdır; yer numarası **0'dan** başlar (`welders[0]`, Welder 1'dir); kimlikler `$` ile başlayamadığı için alan adıyla çakışmaz.
- `record_change`: `path` `@text.<rol yolu>` (`@text.wps`, `@text.welders`), `item` boş, grup elemanının kimliği ya da bağ yerinin sırası (`"1"`), `link_id` boş, değerler metin ya da boş. Yetki yolu `rolePathOf` verir, `@text.` atılır; süzgeç SQL'de her satırda işlev çağırmaz, **yol listesiyle** sorar: 8-1f metnin yollarını `access/change-filter.ts` içindeki `armsOf`a ekler, geçmiş, işlem listesi ve sayılar birlikte kapanır, `operation-sets.ts` değişmez.
- **Metin tutabilen alan:** olağan alan (dosya ve kalıpsız metin dışında), grubun alanı, tek bağ, yerli bağın bir yeri, `importable` alan (8-3 ekler). Numaranın parçası ve firma alanı tutamaz. Ek alanı olmayan yersiz çoklu bağ tek metin tutar (`pqrs`, geçmişte `@text.pqrs`, `item` boş; 8-7d). Tablo hücresi, bağın ek alanı, ek alanı olan çoklu bağ ve grubun içindeki bağ tutamaz: onların `$text` ve `@text.` biçimi **yoktur**.
- Saf işlevler `libs/engine/src/records/model/texts.ts` içindedir:

```ts
export const TEXTS = '$text'
/** Tür, numaranın parçası olması ve firma sorulur. `path`: `$text` anahtarının yazımı. */
export function mayHoldText(model: RecordModel, path: string): boolean
export function textsOf(data: JsonObject): Readonly<Record<string, string>>
/** `$text` anahtarının yazımı <-> geçmişin yazımı: 'welders[1]' <-> { path: 'welders', item: '1' }. */
export function textPlace(model: RecordModel, path: string): TextPlace | null
export function textKeyOf(model: RecordModel, place: TextPlace): string | null
/** Dosyadaki yazı, saklanacağı haliyle; null: metin olarak da saklanamaz (boş, 200 harften uzun). */
export function textToKeep(raw: string): string | null
```

- **Çok numaralı metnin kapısı** (8-7d): alan `text_left` kodu, `fields: [{ path, code: 'text_left', left: string[] }]`. Yersiz çoklu bağda birden çok numara taşıyan metin dururken `{ add: [...] }` ya da dolu `{ replace: [...] }` yazan satır, metnin bağlanmayan parçalarıyla reddedilir (`validation_failed`). Onay aynı istekte metnin kendisidir: `{ add, remove, drops: "<duran metin>" }` ya da `{ replace, drops }`; metin başkaysa yeniden reddedilir. Yüklemenin parçasında (`refused`) `left` gelmez, parçaları karşılaştırmanın `drops` listesi önceden söyler. `{ replace: [] }` metni onaysız kaldırır, `{ replace: [], drops }` yalnız o metni (başkası, tek kelime de olsa, `text_left`); `{ add: [], remove: [] }` dokunmaz.
- Bir satır metin tutamayan alana `texts` gönderirse ya da kişi alanı görmüyorsa, satırı `validation_failed` ile, `fields: [{ path, code: 'not_supported' }]` taşıyarak reddeder.
- Okuma cevaplarında satırın `texts: Record<string, string>` alanı; `values` içinde o yer boştur. Sarı işaret için `doubts: { path, rule }[]` (aşağıda); şüphe yoksa alan gelmez.
- Liste: `GET /records/:type/texts` -> `{ groups: { path, kind: 'undefined' | 'unfit', text, party, count }[], more: boolean }`. `undefined`: alan bağdır; `unfit`: ötekiler. `path` `$text` anahtarının yazımıdır (`welders[1]`), `party` `{ id, name }` ya da `null`: kaydın firması yoktur ya da kişi firma alanını süzemiyordur (o zaman gruplar firmaya bölünmez). En çok 200 grup, çok olandan aza; `more`: gerisi var. Cevap `stamp` de taşır. Süzgeç sözcüğü `has_text` (alan verilmezse her alan).

**Şüpheli değer (8-11a, 8-11b).** Hesap tek yerdedir (`records/model/doubts.ts`), saklanmaz, hiçbir yazmayı durdurmaz.

- `rule`, `check` kuralının kimliği ya da gelecekteki tarih için `$ahead` olur (tanımdaki kimlik `$` ile başlayamaz). `path`, kuralın `check` koşulunda **sorulan** alandır (`this.` ile karşılaştırılan değil); koşul birkaç alan soruyorsa her biri için bir satır gelir. Kuralın sözü cevapta yoktur, ekran onu tanımdan alır (8-11d).
- Çalışan kural: `on` yalnız `create` ve `update`, `else` düz `"warn"`, `lookup` yok; koşul aynı kaydın metin, sayı, evet/hayır, tarih ve seçenek alanlarını birbiriyle, sabitle, ayarla ya da `today` ile karşılaştırır. Bağ, grup alanı, firma, kişi ya da hesaplanan alan soran kural çalışmaz ve hata vermez.
- `happened` kaydın kendi alanında ve grubun alanında sorulur; bağın yanındaki ve tablo hücresindeki tarih işaretlenmez.
- Kaydın cevabında yalnız cevaptaki alanların işareti vardır. Karşılaştırmada yalnız dosyanın sütunu olan bir alanı soran kurallar söylenir.
- Süzgeç: `{ has_doubt: true }` ya da `{ has_doubt: "<yol>" }`; sayımı olağan liste sayımı verir. Kişi, koşulun bir alanını o satırda görmüyorsa işaret de süzgeç de sayım da susar. Görünen alanın kuralı gizli bir alan soruyorsa cevap hata değil **boş**tur; görünmeyen alan, olmayan alanla aynı `unknown_field` cevabını alır.
- **Ekranın bilgisi** (8-1g, 8-11d; `access/marks.ts`): görünümün ve kartın cevabı `texts?: true` ile `doubts?: Record<kural, Label>` taşır. `doubts` kuralların sözüdür (`message`, yoksa `label`); `$ahead` boş etiketle gelir, sözünü ekran yazar. Kişinin göremediği bir alanı soran kural burada da yoktur. `texts`, türün bir tablosunda, `match` alanlarının hepsini kişinin gördüğü bir yükleme girişi olduğunu söyler; yükleme hakkı aranmaz, çünkü yüklemeyen kişi de kırmızı hücreyi görür. İkinci girişle (`then`) yazılan tür de sayılır (8-7f2, `ANSWER_FORM` 32): kişi o türün bağını ve `match` alanlarını görüyorsa; ilk tür sorulmaz ve söylenmez. İkisi arşivlenmiş projede de gelir. `ANSWER_FORM` 27 oldu.
- **Geçmiş:** metnin değişikliği cevapta `text: true`, yerli bağda ayrıca `position` taşır.
- "Bugün" projenin saat dilimindedir. Saat dilimi tanınmıyorsa süzgeç `time_zone_unknown` verir, okuma kartta olduğu gibi UTC gününü alır.

### Toplu bağlama (8-12a)

- **Soru:** `POST /projects/:projectId/records/:type/texts/bind/check`, `{ path, text, party, target? }`. `path`, `text` ve `party` (kimlik ya da `null`) listedeki grubundur; `target` adayların yerine kişinin aradığı kayıttır. Cevap `{ candidates, more, describe?, seen, total, items, opens?, stamp }`:
  - `candidates`: `{ id, version, label, party: { id, name } | null, otherParty: boolean, values? }[]`, en çok 20; kaynağın firmasınınki önde, sonra numara sırası. `otherParty`: iki firma farklıdır ve kişi ikisini de görür. `more`: gerisi var. `values` ve `describe`, `options` cevabındaki gibidir.
  - Yersiz çoklu bağda çok numaralı metin iki rotada da 409 `names_several` alır (`/ + &` ile ayrılan, en az iki parçası kişinin gördüğü kayda uyuyorsa); alanı göremeyene `unknown_field` (8-7d). Adayın `leaves?: string[]` alanı bağlanınca kalkacak yazıdır; onay bağlama isteğinin `drops?: string` alanıdır (metnin kendisi), onsuz kayıt `skipped` içinde `text_left` ve `left` ile döner.
  - `opens?` (8-12c): kişi yazının adını taşıyan kaydı açabiliyorsa neyle açacağı; biçimi sütunun `write.opens` bilgisidir (karar 0024 §7 S9), fazlası `owner?`: kaydın sahibini söyleyen alan. Numaranın parçası olmayan bağda ve numarasında sahibi de olan türde (WPS) verilir; başka kayda dayanan türde verilmez. Yalnız kişinin haklarından çıkar.
  - `seen`: metni gördüğü kayıt sayısı; `total`: alanına yazabildiği; `items`: onların `{ id, version }` listesi, en çok 10.000.
- **Yazma:** `POST /projects/:projectId/records/:type/texts/bind`, `{ requestId, person, path, text, party, name?, target: { id, version }, items: { id, version }[] }`, `items` 1 ile 1.000 arası. Bütün parçalar aynı `requestId` ile gider ve tek `bulk_edit` işlemidir. Yerli bağda (`welders[0]`) `name`, yerin gösterilen adıdır ve zorunludur; yersizde gönderilmez. Cevap `{ operationId, written, skipped: { id, code, fields }[], replayed?: true }`; `written` bu parçanındır, yinelenen parçada da.
- **Satır kodları:** olağan yazmanınkiler (`doubt_gone` dışında) ve `text_changed`: orada onaylanan metin yok ya da kayıt başka firmanın.
- **Bütün istek için ret:** `target_changed`, `request_taken`, `not_resumable`, `party_changed`, `definition_changed`, `too_many_records`, `person_changed`, `time_zone_unknown` (409); `unknown_field` (400), `field_read_only` ve `forbidden` (403). Parçanın hiçbir satırı yazılmaz, önceki parçalar durur.

### Şüpheli değerin onayı (8-11c)

- **Saklanan:** `data.$ok = { "<anahtar>": { "$when": "<özet>", "<yol>": <ham değer ya da null>, ... } }`. Anahtar kuralın kimliği, gelecekteki günde `$ahead.<yol>` (grupta `$ahead.<eleman>.<alan>`). Özet koşulun 64 bitlik FNV-1a değeridir, gelecekteki günde sabit `ahead`; hesabı değişirse bütün onaylar düşer (`model/approvals.ts`).
- **Geçmiş:** `path` `@ok.<anahtar>`, `item` ve `link_id` boş, değerler kopya ya da boş (göç 0048, 0049).
- **İstek:** `POST /projects/:projectId/records/:type/:id/doubt`, `{ requestId, person, version, rule, path, approved, columns? }`. `rule` ve `path` kaydın `doubts` (kaldırırken `approved`) öğesindekilerdir. Değer gönderilmez, sunucu kilit altındaki kayıttan kopyalar.
- **Cevap:** `/update` ile aynı: `{ operationId, record, warnings }`; yeni sürüm `record.version`. Zaten onaylıysa ya da onay yoksa `operationId: null`. Yinelenen istekte `replayed: true`.
- **Ret:** `version_conflict` (409, `record` ile), `doubt_gone` (409: artık şüpheli değil, ya da kişi kuralı görmüyor), `forbidden` (403), `not_found` (404), `record_deleted` (409). Sıra: sürüm, görünürlük, yetki, koşul.
- **Okuma:** kayıtta `doubts` ve `approved`: `{ path, rule, mayApprove?: true }[]`, boşsa hiç yazılmaz. `mayApprove` ipucudur.
- **Kayıt geçmişi:** değişiklik `{ path, item?, approval: { rule, message }, old, new, byEngine }`; `path` işaretin durduğu alan, `old` ve `new` `true` ya da `null`. `new: true` onaylandı, `null` onay kaldırıldı. `$ahead` için `message` boştur.

## 7. Dosyanın sahibi

Aynı dalgada iki parça aynı dosyaya yazmaz. Yollar `libs/engine/src/` altındadır, başka türlü yazmıyorsa. Testler kaynağın sahibinindir; ortak test dosyaları "yalnız kendi satırı" kuralındadır.

**Dalga 1**

| Parça | Yalnız onun yazdığı dosyalar |
| --- | --- |
| 8-1b | `db/migrations/*_import.sql` ve onun `db/tests/`i; `records/import/{run,write,undo}*`; `records/write/operation.ts`; `records/undo/{undo-operation,since,changes}.ts`; `access/import-rights.ts` (yeni); `apps/api/src/imports/{run,undo}*`; `bench/import/`; `.claude/rules/excel-yukleme.md` (açar; ötekiler rapora yazar) |
| 8-1c | `records/import/compare*`; `apps/api/src/imports/compare*` |
| 8-1d | `access/operation-{list,sql,sets}.ts`; `records/read/operations.ts`; rota 12 (`apps/api/src/records/routes.ts`); `apps/web/src/operations/`, `apps/web/src/api/operations-client.ts`, `apps/web/src/messages-operations.ts` |
| 8-1f | `db/migrations/*_text_change.sql`; `records/model/` bütünü (`import-limits.ts` dışında; `texts.ts` ve `change-path.ts` 8-1s'den sonra onundur); `records/read/` (`operations.ts` dışında); `records/write/` (`operation.ts` dışında); `records/undo/` (8-1b'nin üçü dışında: `plan-*`, `members`, `world`, `read-fills`, `skipped`, `fits`, `rights`); `access/{change-filter,past-fields}.ts`, `access/replace.ts` (yeni); `apps/api/src/records/{texts*,write-outcomes.ts}`; `apps/web/src/api/record-schemas.ts` (`texts`, `doubts`) |
| 8-2 | `schema/`, `libs/definition/`, `tools/`, `packages/`, `tables/field-places.ts`, `docs/03-tanim-semasi.md`; hazır rollerin elle tutulan testleri (`libs/engine/tests/ready-*`) |

**Herkesin yalnız kendi satırını eklediği dosyalar** (ikinci birleşen dalını günceller): `libs/engine/src/index.ts`, `apps/api/src/imports/routes.ts`, `route-table.test.ts`, `apps/api/src/records/write-limits.test.ts` (8-1b ile 8-1c: büyük gövde oturumdan önce okunmaz), `apps/web/src/messages.ts`, `db/tests/helpers/`. Göç numarasını birleşme sırası verir.

**Kimsenin yazmadığı dosyalar:** `records/import/contract.ts`, `records/model/import-limits.ts`, `apps/api/src/imports/digest.ts`, `apps/web/src/api/imports-schema.ts`, `apps/web/src/messages-imports.ts`, `apps/api/src/guards.ts`, `access/{write,create,grant}.ts`. Değiştirmek isteyen önce koordinatöre söyler. Dalga 2'de `messages-imports.ts` 8-1e'nindir.

**Sonraki dalgalar:** `records/model/`, `records/read/`, `records/undo/` dalga 2'de 8-11'in, dalga 3'te 8-3'ündür; ötekiler kararın "Parçalar" tablosundadır.

**Bağlantılar.** Yan yana yazılan parçalar birbirini imzayla çağırır (`contract.ts`); ikinci birleşen PR bağlar ve bağlantının testini taşır:

| İmza | Yazan | Çağıran, o güne kadar |
| --- | --- | --- |
| `ImportingAccess = (access, type) => Access` | 8-1b | 8-1c; bağlandı |
| `operationOfRun(tx, writer, { runId, type })`: yalnız yükleyenin kendi, aynı türdeki yüklemesinin işlemi; işlem yoksa `null`, yükleme yoksa `undefined` (404) | 8-1b | 8-1c; bağlandı |
| `ImportRunsOf = (tx, reader, operationIds) => Promise<ReadonlyMap<string, ImportRunView>>`, anahtar `operation.id` | 8-1b | 8-1d; bağlandı (`import-operations.db.test.ts`) |
| `MayReplace = (access, type, path) => boolean`: kişi bu alandaki **dolu** değeri onaysız değiştirebilir mi (`replace_by`) | 8-1f | 8-1c; bağlandı |
| `mayHoldText`, `textPlace` | 8-1s | 8-1c, 8-1f |

`texts` 8-1f'nin düzeltme turunda bağlandı: parça metinleri yazıcıya verir. 8-1d, §2'nin 8. kuralını kendi dosyalarında uygular.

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
| Bir hücrede çok kayıt | Ayrı yerlere yaz / Bölme, tek numara say | Write into separate places / Do not split, it is one number |
| Bir hücrede çok kayıt | Hücredeki numaraların hepsine boş yer yok. Hiçbiri yazılmadı. | There is no empty place for all the numbers in the cell. None was written. |
| Olmayanlar, firma | Seçtiğiniz taraf "Devam" deyince hemen açılır; yüklemeden vazgeçerseniz kapanır. Açılmayanın satırları yazılmaz. | The party you choose is opened as soon as you continue, and closed if you give the upload up. The rows of one that is not opened are not written. |
| Olmayanlar, firma | Taraf açılıyor | Opening the party |
| Olmayanlar, firma | Açıldı, burada değiştirilemez. Yüklemeden vazgeçerseniz kapanır. | Opened, it cannot be changed here. It is closed if you give the upload up. |
| Zaten var, kayıt değişmiş | Siz cevapladıktan sonra {n} kaydın numarası değişti, o satırların cevabı geri alındı. Yeniden cevaplayın; artık benzeri olmayan satır yeni sayıldı. | The number of {n} records changed after you answered, so the answers for those rows were taken back. Answer again; a row with nothing like it any more counts as new. |
| Geri alma, firma | {n} taraf açık kaldı: taraf kapatma yetkiniz yok. | {n} parties stay open: you may not close parties. |
| Yerine geçen sütun | Dosyada {alan} yok; {öteki alan} onun yerine yazılacak. | The file has no {alan}; {öteki alan} will be used instead. |
| Yerine geçen, kaydı var | Programda {öteki alan} ile aynı numaralı {alan} var: {numaralar}. {n} yeni satır ona bağlansın mı? | The program has a {alan} with the same number as the {öteki alan}: {numaralar}. Link {n} new rows to it? |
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
| Kırmızı hücre, yazının ardından | {yazı} (tanımsız ya da size açık değil) / {yazı} (bu sütuna uymuyor) | {yazı} (not in the list, or not open to you) / {yazı} (does not fit this column) |
| Sarı hücre | Kontrol edin: {kuralın sözü} / Kontrol edin: Bu tarih bugünden sonra. | Please check: {kuralın sözü} / Please check: This date is after today. |
| Süzgeç | Tanımsız ya da uymayan / Kontrol edin | Not in the list or does not fit / Please check |
| Liste | Yüklemeden kalanlar | Left over from the upload |
| Liste, kırmızı | Bu hücreler oranlara ve sayımlara girmez. Düzeltince kendiliğinden listeden çıkar. | These cells are left out of rates and counts. They leave the list once they are corrected. |
| Liste, kırmızı | Tanımsız ({n} hücre) | Not in the lists ({n} cells) |
| Liste, kırmızı | Sütununa uymayan ({n} hücre) | Does not fit its column ({n} cells) |
| Liste, sarı | Kontrol edin ({n} kayıt). Değerler yazıldı ama şüpheli. Oranlara ve sayımlara girer. | Please check ({n} records). The values are written but doubtful. They do count in rates. |
| Şerit | Yüklemeden kalanlar: {n} tanımsız hücre, {n} sütununa uymayan hücre, kontrol edilecek {n} kayıt. Listeyi aç | Left over from the upload: {n} cells not in the lists, {n} cells that do not fit their column, {n} records to check. Open the list |
| Karşılaştırma, kırmızı | Yazılacak, kırmızı duracak hücreler ({n}) | Cells that are written and stay red ({n}) |
| Dolu hücre | Dosyadaki "{yazı}" yazılmadı, programdaki değer duruyor. | "{yazı}" in the file was not written; the value in the program stays. |
| Düzeltme | {n} satırda {alan} sütununda {öteki alan} değeri var. | In {n} rows the {alan} column holds a value of {öteki alan}. |
| Düzeltme | Taşı / Olduğu yerde kalsın / Nereye? | Move / Leave it there / Where to? |
| Düzeltme | {alan} sütununun çoğu uymuyor. Eşlemeyi düzeltin. | Most of the {alan} column does not fit. Edit the matching. |
| Yinelenen başlık | Bu başlıklar birden çok kez geçiyor. Her birinin yerini ilk değerlerine bakıp onaylayın. | These headings appear more than once. Check the first values and confirm where each one goes. |
| Önceki cevap | Geçen sefer: {cevap} | Last time: {cevap} |
| Zaten var | {n} kayıt zaten var, {alan} eklensin mi? (görünümün cevabında türün adı yoktur) | {n} records are already here. Add their {alan}? |
| Zaten var, tek | Aynı {öteki alan} içinde aynı numara var: {numara}. Programdakine yaz / Ayrı kayıt / Yazma | The same number is already in this {öteki alan}: {numara}. Write to that one / Separate record / Do not write |
| Dolu değer | Bu değeri değiştirmek ana firmanın onayını ister. Şimdilik yazılmaz. | Changing this value needs the main contractor's approval. It is not written for now. |
| Bağlama | "{yazı}", {firma}, {n} kayıt. {aday} ile bağlansın mı? | "{yazı}", {firma}, {n} records. Link them to {aday}? |

## 9. Görünümün cevabı (8-1h)

`GET .../views/:viewId` cevabına `imports` eklenir; "Excel yükle" düğmesi ve eşlemenin hedefleri buradan okunur.

```ts
imports: {
  entries: {                   // görünümün `imports` sırasıyla
    id: string; label: Label
    mode: 'insert' | 'update' | 'upsert'
    match: string[]            // yazılmamışsa boş
    columns: Record<string, string>   // başlık -> yol
    submits: boolean           // `submit_step` taşır
    isNumbered: boolean        // `match` içinde numarasını programın verdiği alan var
    open?: {                   // dosyanın açabildiği bağlar (8-4); hiç bağ kalmazsa yazılmaz
      day: string | null       // satırın günü: türün `describe` listesinde kişinin gördüğü ilk tarih
      links: {                 // girişin `open` sırasıyla
        path: string           // yersiz: "welders"
        type: string; label: Label                          // hedef tür ve adı
        key: { field: string; from: string | null }[]       // türün bütün `key` alanları; null: hücrenin kendi yazısı
        values: { field: string; from: string; label: Label; isOwner?: true }[]
        asks: { field: string; label: Label }[]             // zorunlu metin alanları
      }[]
    }
    isFromBefore?: true        // tanım `open` alanını hiç yazmamış: proje eski düzenle kurulmuş, kimse açamaz
    standIn?: Record<string, string>   // tanımdaki `stand_in`; bir yolu bile kişiye kapalıysa hiç gelmez (8-4c1)
    then?:                     // aynı satırları okuyan ikinci giriş (8-7f1)
      | { label: Label; isClosed: true }                    // kişi türü görür, dosyayla yazamaz
      | {
          label: Label; type: string                        // ikinci türün bir kaydının adı, türü
          entry: { id, label, mode: 'upsert', match, columns, submits: false, isNumbered }
          link: TableColumn                                 // içine satırın kaydı yazılır; eşleme hedefi değildir
          columns: TableColumn[]                            // girişin yolları; seçenekleri görünümün `lists` içinde
          rights: { canCreate: boolean; canUpdate: boolean }   // ikinci türün importingAccess hakkı
        }
  }[]
  rights: { canCreate: boolean; canUpdate: boolean }   // importingAccess (§2, kural 1)
  others: TableColumn[]        // girişlerin adını verdiği, tabloda olmayan alanlar; seçenekleri `lists` içinde
} | null
```

- **`null`:** kişinin türde `import` hakkı yoktur, görünümün ona verilecek girişi yoktur ya da proje arşivlenmiştir. Hangisi olduğu söylenmez.
- **Kapalı alan** hiç yazılmamış gibidir: başlığı `columns` içinde, kendisi `others` içinde, seçenekleri `lists` içinde geçmez. Tanımda olmayan yol da öyledir. `match` içinde böyle bir yol varsa **giriş hiç verilmez**: kayıt eksik numarayla aranmaz.
- Program girişi seçmez; kullanılamayanı (`submits`, boş `match`) işaretiyle verir, seçimi ekran yapar (karar §1).
- **`isNumbered`** (8-7e): dosya numarayı getirir; ekran numara sütununu hedef sayar, yalnız yeni kayıtta gönderir ve farklı olanları işaretsiz açar (230. karar). Numarasız satır karşılaştırmada `required` alır, parçada `validation_failed` ile reddedilir.
- Sütunun `write` bilgisi tablodakiyle aynı ipucudur ve `import` satırına daraltılmaz; kararı karşılaştırma ve yazma verir.
- **`open`** (`access/view-opens.ts`): `from` ana satırın yoludur. Hedefin tekli bağının kaynağı, satırda aynı türe giden **tek** görünen bağdır; iki bağ varsa hiçbiri yazılmaz. Hedefin `party_field` alanının kaynağı ana türün `party_field` alanıdır (`isOwner`).
- Kişinin görmediği bağ, okuyamadığı tür ve görmediği `from` cevapta yoktur; numarasının bir parçasını satır söyleyemiyorsa bağ hiç verilmez. `values` ve `asks` yalnız kişinin yeni kayıtta yazabildiği alandır.
- **`then`** (8-7f1, `access/view-then.ts`): kişi ikinci türü, bağı, ikinci girişin `match` alanlarını ya da ilk türün `party_field` alanını görmüyorsa **hiç yazılmaz**, cevap `then` taşımayan tanımınkiyle aynıdır; ilk türün sahibi yoksa o koşul aranmaz. Bunları görüp ekleyemeyen ve değiştiremeyen (bağ kişiye salt okunursa da) yalnız `isClosed` alır; ilk türün `party_field` alanını yükleme hakkıyla yeni kayıtta yazamayan da (8-7f2; `imports/then-owner.db.test.ts`). `canCreate` bağ ile numaranın, `canUpdate` bağın yazılabilmesini de ister. Kapalı sütun `columns`, `entry.columns` ve `lists` içinde geçmez. Sertifikada bağdan gelen hücre karşılaştırmaya `{ value: kimlik }`, yeni welder `opens` içinde gider (`imports/then.db.test.ts`). `ANSWER_FORM` 31 oldu.
- **Yüklenmiş değer (8-3, karar §5).** Toplanan ve `importable` olan sütun `later: 'uploads'` taşır ("Şimdilik yalnız Excel'den dolar"), süzülür ve sıralanır. `write` taşımaz; bu kişi dosyadan yazabiliyorsa `load: { field, item?, only?, sınırlar }` taşır (`loadOf`, yalnız `import` ile aynı izin satırındaki `editable_by` rolü). Eşleme hedefi `write`, yoksa `load` ile kurulur. Yalnız böyle alanları soran hazır süzgeç `uploads: true` taşır; yükleme bitince ekran bu süzgeçlerin **bütün tablodaki** sayısını yazar, sıfır olanı yazmaz.
- **`isFromBefore`** kişiye değil tanıma bağlıdır: kayıt ekleyen, numarasında bağ olan ve `open` alanı hiç yazılmamış giriş taşır. `open: []` "hiçbir şey açılmaz" demektir ve taşımaz; hakkı olmayan kişide `open` gelmez ama bu işaret de gelmez. `ANSWER_FORM` 29 oldu.
- **Önerilebilen değer (8-9d, karar §7).** `load`, kişinin yalnız önerebildiği (`proposable`) sütunda da gelir, `only: 'update'` ile. Sütunun `together` listesi, birlikte onaylanan ve kişinin gördüğü alanlardır; yalnız dosya yükleyen ve o değeri kendisi değiştiremeyen kişiye gelir. `ANSWER_FORM` 33 oldu.
- `ANSWER_FORM` 27 oldu (`load`, `later: 'uploads'`, `saved[].uploads`; 26 `open`, 25 `imports` idi). Ek sorgu yoktur: girişler tanım sürümü başına bir kez okunur.
