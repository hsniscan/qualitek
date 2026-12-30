// Texts of the demo project (decision 0026, section 5): opening it, starting it again, deleting it. Part of
// messages.ts, which is the only place that reads this file.

export const demoTr = {
  demo_offer_title: 'Önce denemek ister misiniz?',
  demo_offer_text:
    'Uydurma isometric, weld ve welder kayıtlarıyla dolu bir proje birkaç saniyede açılır. Proje sayınıza eklenmez.',
  demo_open: 'Deneme projesi aç',
  demo_opening: 'Hazırlanıyor…',
  demo_opening_note: 'Örnek kayıtlar yazılıyor, birkaç saniye sürer.',
  demo_tag: 'Örnek veri',
  demo_filling_tag: 'Hazırlanıyor',
  demo_failed_tag: 'Hazırlanamadı',
  demo_failed: 'Deneme projesi hazırlanamadı.',
  demo_failed_note: 'Yeniden denerseniz bu projenin yerine yenisi açılır.',
  demo_again: 'Yeniden dene',

  demo_banner_title: 'Deneme projesi.',
  demo_banner_text:
    'Buradaki bütün veriler uydurmadır, istediğinizi değiştirin. Başkası davet edilemez.',
  demo_banner_missing: 'NDT sonuç sütunları şimdilik boştur.',
  demo_restart: 'Baştan başlat',
  demo_restart_title: 'Deneme projesi baştan başlasın mı?',
  demo_restart_text:
    'Bu projede yaptığınız bütün değişiklikler silinir ve geri getirilemez. Proje, ilk açıldığı günkü örnek verilerle yeniden açılır.',
  demo_restart_others: 'Öteki projelerinize dokunulmaz.',
  demo_not_invited:
    'Deneme projesine kişi davet edilemez: “Baştan başlat”, onun yazdıklarını da silerdi. Kişi davet etmek için yeni bir proje açın.',

  demo_delete_title: 'Deneme projesi silinsin mi?',
  demo_delete_text:
    'Bu projede yaptığınız bütün değişiklikler silinir ve geri getirilemez. İsterseniz yeni bir deneme projesi açabilirsiniz.',
  demo_delete_done: 'Deneme projesi silindi.',

  demo_busy: 'Şu anda başka deneme projeleri hazırlanıyor. Birazdan yeniden deneyin.',
  demo_no_answer:
    'Sunucudan cevap alınamadı; deneme projesi hazırlanıyor olabilir. Bağlantınızı denetleyip yeniden deneyin, ikinci bir proje açılmaz.',
  demo_changed: 'Deneme projesi bu arada değişti ya da silindi. Sayfayı yenileyip yeniden deneyin.',
} as const

export const demoEn: Readonly<Record<keyof typeof demoTr, string>> = {
  demo_offer_title: 'Would you like to try it first?',
  demo_offer_text:
    'A project full of made-up isometric, weld and welder records opens in a few seconds. It does not count towards your projects.',
  demo_open: 'Open a demo project',
  demo_opening: 'Being prepared…',
  demo_opening_note: 'The sample records are being written; it takes a few seconds.',
  demo_tag: 'Sample data',
  demo_filling_tag: 'Being prepared',
  demo_failed_tag: 'Not prepared',
  demo_failed: 'The demo project could not be prepared.',
  demo_failed_note: 'If you try again, a new one is opened in its place.',
  demo_again: 'Try again',

  demo_banner_title: 'Demo project.',
  demo_banner_text:
    'All the data here is made up; change whatever you like. Nobody else can be invited.',
  demo_banner_missing: 'The NDT result columns are empty for now.',
  demo_restart: 'Start again',
  demo_restart_title: 'Start the demo project again?',
  demo_restart_text:
    'Everything you changed in this project is deleted and cannot be brought back. The project opens again with the sample data of its first day.',
  demo_restart_others: 'Your other projects are left alone.',
  demo_not_invited:
    'Nobody can be invited into a demo project: “Start again” would delete what they wrote as well. Create a new project to invite people.',

  demo_delete_title: 'Delete the demo project?',
  demo_delete_text:
    'Everything you changed in this project is deleted and cannot be brought back. You can open a new demo project if you like.',
  demo_delete_done: 'The demo project was deleted.',

  demo_busy: 'Other demo projects are being prepared right now. Try again in a little while.',
  demo_no_answer:
    'The server did not answer; the demo project may be on its way. Check your connection and try again: no second project is opened.',
  demo_changed: 'The demo project was changed or deleted meanwhile. Reload the page and try again.',
}
