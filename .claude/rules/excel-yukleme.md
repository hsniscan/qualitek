---
paths:
  - 'libs/engine/src/records/import/**'
  - 'libs/engine/src/access/import-rights.ts'
  - 'libs/engine/tests/db/import-*.ts'
  - 'libs/engine/tests/db/*compare*.ts'
  - 'apps/api/src/imports/**'
  - 'apps/web/src/import/**'
  - 'apps/web/src/texts/**'
  - 'db/migrations/0044_import.sql'
  - 'db/migrations/0046_party_close.sql'
  - 'bench/import/**'
---

# Excel yükleme (karar 0034, sözleşme `0034-ek-sozlesme.md`)

- Yazma hattı (8-1b): `records/import/run.ts` (açma, okuma, bırakma), `write.ts` (parça), `undo.ts` (parçalı geri alma). İkinci bir yazıcı yoktur: parça `prepareRows`, `openOperation` ya da `resumeOperation`, `writeRows` çağırır. `import_chunk` satırı, `import_run` sayıları ve kayıtlar **aynı veri tabanı işleminde** yazılır.
- Sıra: `import_run` satırı (`takeRun`), işlem satırı, kayıtlar. Parça satırı beklemeden dener, yalnız geri alma bekler (`undoWaitMs`). Durum geçişini yalnız `moveRun` yazar, `RUN_MOVES` dışına çıkarsa hata verir.
- Yüklemenin hakkı `importingAccess`: `create` ve `update` yalnız `import` veren rolden sayılır. Yazıcıya daraltılmış `Access` verilir; cevaptaki `run` ve geri alma ise kişinin bütün haklarıyla hesaplanır. Yolda tür yazmayan rotalar `records` kapısındandır, hakkı motor sorar.
- "Geri alındı" yalnız `import_run.status = 'undone'` demektir; `revert` işleminin varlığından okunmaz. `import` işlemi ve onu geri alan `revert`, rota 13'ten geri alınamaz (`isOfUpload`).
- Geri alma tek işlevdedir: `undo/undo-operation.ts` içindeki `undoChanges`. `part` doluysa yalnız o parçanın kayıtları ve `first_seq` ile `last_seq` arası okunur; `own` (yükleme ve geri almaları) dışındaki **her** işlem, yükleyenin kendi işi de, "sonradan" sayılır ve sıra (`seq`) ile sorulur, değerle değil. Yeni bir "sonradan değişti mi" sorgusu `own` ister.
- Bir parçada yetki "hayır" ise parça bütünüyle geri alınmaz (403). Hiç yazmayan son parça önündeki parçanın hakkını sorar (`mayBegin`).
- Geri almayı kimin isteyebileceğini yalnız `mayUndoRun` söyler (yükleyen ya da türün bütün firmalarında hakkı olan); `canUndo`, `undo/check` ve `undo` onu sorar. Yüklemenin sayıları dosya adını gören ya da geri alabilen kişiye verilir, ötekine hepsi null (sözleşme §2, kural 10).
- Firma (8-4b, sözleşme §2, kural 11 ve 12): yüklemenin açtığı firma `party.import_run_id` taşır; rota `imports/party-routes.ts`. Kapamayı yalnız `undo.ts` içindeki `closeParties` ister ve yalnız durum `undone` iken. Firma adı yazan her yeni yol önce `holdParties` çağırır, sonra `openParties` ile sorar (`write/facts.ts`): yoksa kapanmakta olan firmaya yazılır. Testler `import-parties.db.test.ts`, `db/tests/party-close.test.ts`, `imports/parties.db.test.ts`.
- Karşılaştırma (8-1c): `compare.ts` ve `compare-*.ts`, yalnız okur. Kişinin görmediği kayıt, firma ve alan olmayanla **bayt bayt aynı** cevabı alır; yeni bir arama ekleyen iş `records-compare.db.test.ts` içindeki `same` ile bunu sınar. Firma çemberini yalnız `partiesTold`, sürdürülen yüklemenin işlemini yalnız `operationOfRun` söyler. `canWrite`, kişi o kaydı seçmiş gibi `compareCells` ile sorulur; ikinci bir hesap yazılmaz. İki dolu ve farklı yer tutan bağ ayrı kayıttır (212. karar). Kaydın firmasını cevaba yalnız `whose` koyar (`party`): alanı görmeyene `null`; ekran "Hangisi?" sorusunu dosyadaki yazıya değil buna göre ayırır.
- Saklanan eşleme (8-5a): `mapping.ts` (okuma, saklama), `mapping-told.ts` (kimin olduğu, kişiye ne söylendiği). Tarafı yalnız `mappingSide` söyler, `openRun` da onu sorar. Belgeyi okuyan her yol `toldPart`, yazan her yol `mergedWith` kullanır: söylenmeyen satır cevapta yoktur, kaydederken yerinde kalır. Kapalı alan ile hiç olmamış alan, bütün alanları görmeyen kişiye aynı cevabı verir. `answers.seen` içindeki kimlikler de sorulur (`idsWithin`). Belgeye yeni bir liste ekleyen iş `Told` içine satırını yazar. Testler `import-mapping.db.test.ts`, HTTP tarafı `imports/mapping.db.test.ts`.
- Eşlemeyi hatırlama (8-5b): bir sütunun kim olduğunu yalnız `apps/web/src/import/mapping-identity.ts` söyler (`fileHeadings`, `identitiesOf`). Emin olunmayan sütun `path` almaz, `last` ile sorulur. `header_rows` 1 iken `group` başlığın parçası değildir: saklanan sütun `pairIn` ile aranır, `pairOf` ile değil. Kuralı değiştiren iş `mapping-saved.test.ts` içindeki rastgele denemeyi (sessiz yanlış = 0) geçirir.
- Uymayan metin (8-1f): satırın `texts` değeri yazıcıya olduğu gibi gider, nerede durabileceğini yazıcı söyler; yazılmayanlar cevabın `kept` listesindedir, sayısı `import_run.texts`. Ekranda (8-1g) hangi hücrenin metin olarak gideceğini yalnız `import/text-work.ts` söyler; gidenler `redCells`, yazılmayanlar `leftCells` listesindedir, bir hücre ikisinde birden durmaz; yazarken reddedilen satırın (`#notTaken`) hücreleri `redCells` içinde sayılmaz. Birden çok tarafa uyan ve cevaplanmayan firma yeni kaydın satırını durdurur (`party_many`), soru yine sorulur. "Yazılmayanlar" dosyası yalnız ikincisini alır.
- "Yüklemeden kalanlar" (8-1g): `apps/web/src/texts/`. Şerit ile liste aynı cevaptan (`leftovers`) çizilir; "Göster" tablonun sorusundaki `left` ile süzer (`left-filter.ts`, `grid/filters/query.ts`). İki okuması listelerin sırasından (`lists`) ve onlardan sonra geçer: hücre seçeneklerinin sırasına girmez. Yazıya göre süzgeç yoktur: satır sütunun (ve tarafın) bütün kırmızı hücrelerini gösterir.
- Programda olmayanlar (8-4a): açılabilen türleri yalnız `entry.ts` söyler (`typesToOpen`, `mayOpenType`); parça (`write.ts`) ve soru (`open.ts`, `POST /records/:type/import/opens`) ikisi de onu sorar. Açılan kayıt olağan `create` satırıdır, ayrı bir yazıcısı yoktur. Soru, karşılaştırmanın işlevlerini kullanır (`checkNew`, `findSimilar`, `choose`); benzerlik ya da zorunlu alan için ikinci bir hesap yazılmaz. Türün adı kodda geçmez, sıra bağlardan çıkar.
- Sürdürülen yüklemenin **açtığı** kayıt `similar` adayıdır ama toplu onaya girmez (`stoodIn: false`, `openedIn`): aday sayılmasaydı farklı eşlemeyle sürdürülen dosya aynı kaydı ikinci kez açardı.
- Yazılmayanların dosyası (8-6): `apps/web/src/import/problems/`. Satırları `SheetWork`, sözleri sayfa (`words.ts`, listelerin kullandığı işlevler) verir; Worker metin bilmez. Eklenen sütunu `readSheet` içindeki `withoutReasons` çıkarır: başlığa bakan hiçbir kod onu görmez. Okuyucuya yeni bir hücre türü ekleyen iş `xlsx-writer.ts` dosyasına da ekler; `xlsx-writer.test.ts` her türün yazılıp aynen okunduğunu sınar.
- Yüklenmiş NDT değeri (8-3): eşleme hedefi sütunun `write`, yoksa `load` bilgisidir (`import/targets.ts`); bitiş ekranındaki süzgeç sayıları `FilledChecks.tsx` içindedir, süzgeci görünümün `uploads` işareti seçer, ad kodda geçmez.
- Parçanın özeti ham gövdedendir: rota `validate` işlevinin ikinci parametresini (`raw`) kullanır.
- Testler: `import-world.ts` uydurma dünyayı açar. `import-write.db.test.ts`, `import-undo.db.test.ts`, açılanlar `import-open.db.test.ts`, metinler `import-texts.db.test.ts`, HTTP tarafı `imports/run.db.test.ts`. Hız: `node bench/import/run.ts [kayıt sayısı]`.
