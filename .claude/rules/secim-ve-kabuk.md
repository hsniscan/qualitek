---
paths:
  - 'apps/web/src/home/**'
  - 'apps/web/src/account/**'
  - 'apps/web/src/shell/**'
  - 'apps/web/src/projects/**'
  - 'apps/web/src/modules/**'
  - 'apps/web/src/invite/**'
  - 'apps/web/src/templates/**'
  - 'apps/web/src/operations/**'
  - 'apps/web/src/routing/**'
---

# Seçim sayfaları ve proje kabuğu

- Seçim sayfaları (2-3, `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md` §1, §3, §9): `/`, `/accounts/...` ve oturumlu `/invite` sol menüsüz seçim çerçevesindedir (`apps/web/src/shell/SelectionFrame.tsx`; hangi sayfanın hangi çerçevede olduğunu `routing.ts` içindeki `isProjectPage` söyler). "Projelerim" `apps/web/src/home/`, firma hesabının sayfası `apps/web/src/account/`, ikisinin ortak liste kuralları `projects/project-lists.ts` içindedir; metinleri `messages-selection.ts` dosyasındadır. Hesabı ve projesi olmayan kişi listeyi değil iki yolu görür (`home/FirstVisit.tsx`). Davet anahtarı bir metinden yalnız `invite/invite-link.ts` içindeki `openPasted` ile çıkarılır: yalnız bu sitenin bağlantısı tanınır, anahtar yalnız bellekte kalır, sekme deposuna da yazılmaz (karar 0017 §4). Anahtarın sonraki kişiye kalmamasını yalnız `invite/use-invite-guard.ts` sağlar.
- Proje kabuğu (2-4, aynı karar §2, §5 ile §7, §11): projenin kaydı `apps/web/src/projects/ProjectArea.tsx` içinde bir kez okunur; menü ve bütün sayfalar onu kullanır, projeyi ayrıca okuyan sayfa yazılmaz. Menü `shell/`, modül sayfası `modules/` altındadır. Yeni bir görünüm tipinin ekranı gelince tipi `modules/ready-views.ts` listesine eklenir; web kodunda paket, modül, tür ya da görünüm kimliği yazılırsa `rule-one.test.ts` düşer.
- Firma şablonu (İş 7b, `docs/kararlar/0033-firma-sablonu.md` "Ekranlar"): `apps/web/src/templates/`, istemcisi `api/templates-client.ts`, metinleri `messages-templates.ts`. Projenin neyle başlayacağı (`StartPlan`: paketler ya da şablon) tek yerden seçilir ve gönderilir: `use-start-choice.ts`, `StartPicker.tsx`, `start-plan.ts`; yeni proje formu ile "Kurulum bekliyor" sayfası ikisi de bunu kullanır. Hesapta şablon yoksa `StartPicker` yalnız paket listesini çizer. Testlerde şablon listesi yazılmamışsa `fakeApi` boş liste döndürür.
- Son işlemler (İş 8-1d, karar 0029 §6, 0034 §9): `apps/web/src/operations/`, istemcisi `api/operations-client.ts`, metinleri `messages-operations.ts`; rota 12 `bulk=true` ile sorulur (`isBulk`, `libs/engine/src/access/operation-sql.ts`). "Geri alındı" yüklemede yalnız `import.status` alanından okunur; `state` yükleme ve onun geri alması için hep `not_revertible`dır. Yüklemenin durumu gerçek yüklemeden gelir (`importRunsOf`, sayfa başına tek sorgu); sayılar yalnız dosya adını gören ya da yüklemeyi geri alabilen kişiye gider, bunu `viewOfRun` söyler (0034 eki §2, kural 10). Yüklemenin düğmelerini 8-1e `importActs` ile verir. "Geri alma" satırında "Geri al" çizilmez: `isBulk` zinciri bir adım izler, geri almanın geri alınması listede görünmezdi.
