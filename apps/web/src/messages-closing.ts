// Texts of closing a company account and opening it again (decision 0026, section 6). Part of messages.ts, which is the
// only place that reads this file.

export const closingTr = {
  account_close_heading: 'Firma hesabını kapat',
  account_close_blocked: 'Kapatmak için önce bu hesaptaki {n} projeyi silin.',
  account_close_blocked_note:
    'Projeler silinince hesabı hemen kapatabilirsiniz; silinen projelerin 30 günü beklenmez.',
  account_close_text: 'Kapanan hesap kimseye açılmaz ve içinde proje açılamaz.',
  account_close_text_note: '30 gün içinde geri açabilirsiniz.',
  account_close: 'Hesabı kapat',
  account_close_title: '“{name}” firma hesabı kapatılsın mı?',
  account_close_closes: 'Hesap bütün sahiplerine ve kişilerine kapanır.',
  account_close_kept:
    '30 gün içinde siz ya da başka bir hesap sahibi geri açabilir. Sonra geri açılamaz.',
  account_close_deleted:
    'Silinen projelerin süresi durmaz: her biri kendi 30 günü dolunca kalıcı olarak silinir. Birini geri açmak için önce hesabı geri açmanız gerekir.',
  account_close_name_label: 'Kapatmak için firma hesabının adını yazın',
  account_close_name_hint: 'Ad aynı yazılınca “Hesabı kapat” düğmesi açılır.',
  account_close_pending: 'Kapatılıyor…',
  account_close_done: '“{name}” kapatıldı. Geri açmak için son gün: {when}.',
  account_page_closed: 'Bu firma hesabı kapatıldı. “Projelerim” sayfasından geri açabilirsiniz.',

  closed_accounts_heading: 'Kapanan firma hesapları',
  closed_accounts_note:
    'Geri açılan hesap kişileriyle döner. Silinen projeler kendiliğinden açılmaz.',
  closed_accounts_only: 'Açık bir firma hesabınız yok.',
  closed_account_until: 'Geri açmak için son gün: {when}.',
  account_reopen: 'Geri aç',
  account_reopen_done: '“{name}” geri açıldı.',
  deleted_project_account_closed:
    'Geri açmak için önce firma hesabını geri açın. Son gün: {when}. Sonra kalıcı olarak silinir.',

  error_account_projects_left:
    'Bu firma hesabında hâlâ proje var; hesap kapatılmadı. Önce projeleri silin.',
  error_account_reopen_limit:
    'Bir kişi en çok bir firma hesabı açabilir. Bu hesabı geri açmak için önce yeni hesabınızı kapatın.',
  error_account_reopen_creator_limit:
    'Bu hesabı açan kişi yeni bir hesap açmış; önce onun kapatması gerekir.',
  error_account_reopen_expired: 'Bu firma hesabını geri açma süresi doldu.',
  error_closed_accounts_full:
    'Kısa sürede çok firma hesabı kapattığınız için şimdi yenisini açamıyorsunuz. Kapanan bir hesabı “Projelerim” sayfasından geri açabilirsiniz.',
} as const

export const closingEn: Readonly<Record<keyof typeof closingTr, string>> = {
  account_close_heading: 'Close the company account',
  account_close_blocked: 'To close it, first delete the projects in this account ({n}).',
  account_close_blocked_note:
    'Once they are deleted you can close the account right away; there is no need to wait for their 30 days.',
  account_close_text: 'A closed account opens for nobody, and no project can be created in it.',
  account_close_text_note: 'You can reopen it within 30 days.',
  account_close: 'Close account',
  account_close_title: 'Close the company account “{name}”?',
  account_close_closes: 'The account is closed to all its owners and people.',
  account_close_kept:
    'You or another account owner can reopen it within 30 days. After that it cannot be reopened.',
  account_close_deleted:
    'The time of the deleted projects does not stop: each is deleted for good when its own 30 days are over. To restore one, you have to reopen the account first.',
  account_close_name_label: 'Type the name of the company account to close it',
  account_close_name_hint: '“Close account” opens once the name is the same.',
  account_close_pending: 'Closing…',
  account_close_done: '“{name}” was closed. You can reopen it until {when}.',
  account_page_closed: 'This company account was closed. You can reopen it from “My projects”.',

  closed_accounts_heading: 'Closed company accounts',
  closed_accounts_note:
    'A reopened account comes back with its people. Deleted projects are not restored with it.',
  closed_accounts_only: 'You have no open company account.',
  closed_account_until: 'You can reopen it until {when}.',
  account_reopen: 'Reopen',
  account_reopen_done: '“{name}” was reopened.',
  deleted_project_account_closed:
    'To restore it, reopen the company account first. You can do so until {when}. After that it is deleted for good.',

  error_account_projects_left:
    'There are still projects in this company account; it was not closed. Delete the projects first.',
  error_account_reopen_limit:
    'A person can create at most one company account. To reopen this one, close your new account first.',
  error_account_reopen_creator_limit:
    'The person who created this account has created a new one; they have to close that first.',
  error_account_reopen_expired: 'The time to reopen this company account has passed.',
  error_closed_accounts_full:
    'You closed many company accounts in a short time, so you cannot create a new one now. You can reopen a closed account from “My projects”.',
}
