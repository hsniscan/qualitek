---
paths:
  - 'apps/web/src/home/**'
  - 'apps/web/src/account/**'
  - 'apps/web/src/shell/**'
  - 'apps/web/src/projects/**'
  - 'apps/web/src/modules/**'
  - 'apps/web/src/invite/**'
  - 'apps/web/src/routing/**'
---

# Seçim sayfaları ve proje kabuğu

- Seçim sayfaları (2-3, `docs/kararlar/0017-secim-sayfasi-ve-proje-kabugu.md` §1, §3, §9): `/`, `/accounts/...` ve oturumlu `/invite` sol menüsüz seçim çerçevesindedir (`apps/web/src/shell/SelectionFrame.tsx`; hangi sayfanın hangi çerçevede olduğunu `routing.ts` içindeki `isProjectPage` söyler). "Projelerim" `apps/web/src/home/`, firma hesabının sayfası `apps/web/src/account/`, ikisinin ortak liste kuralları `projects/project-lists.ts` içindedir; metinleri `messages-selection.ts` dosyasındadır. Hesabı ve projesi olmayan kişi listeyi değil iki yolu görür (`home/FirstVisit.tsx`). Davet anahtarı bir metinden yalnız `invite/invite-link.ts` içindeki `openPasted` ile çıkarılır: yalnız bu sitenin bağlantısı tanınır, anahtar yalnız bellekte kalır, sekme deposuna da yazılmaz (karar 0017 §4). Anahtarın sonraki kişiye kalmamasını yalnız `invite/use-invite-guard.ts` sağlar.
- Proje kabuğu (2-4, aynı karar §2, §5 ile §7, §11): projenin kaydı `apps/web/src/projects/ProjectArea.tsx` içinde bir kez okunur; menü ve bütün sayfalar onu kullanır, projeyi ayrıca okuyan sayfa yazılmaz. Menü `shell/`, modül sayfası `modules/` altındadır. Yeni bir görünüm tipinin ekranı gelince tipi `modules/ready-views.ts` listesine eklenir; web kodunda paket, modül, tür ya da görünüm kimliği yazılırsa `rule-one.test.ts` düşer.
