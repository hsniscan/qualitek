// Texts of the pages where a person chooses: "Projelerim" and the page of a company account
// (decision 0017, sections 3 and 9). Part of messages.ts, which is the only place that reads this
// file. The start of a key names its place:
//   selection_       the list of projects
//   welcome_         the same page for somebody without an account and a project
//   account_page_    the page of one company account
//   project_delete_  the question before a project is deleted (decision 0026)
//   deleted_         the list of the deleted ones, on both pages

export const selectionTr = {
  selection_own_heading: 'Firmamın projeleri',
  selection_shared_heading: 'Davet edildiğim projeler',
  selection_archived: 'Arşivlenen projeler ({n})',
  selection_search_label: 'Proje ara',
  selection_search_hint: 'Projenin adını, kodunu ya da firma hesabını yazın.',
  selection_search_found: 'Bulunan proje: {n}',
  selection_search_nothing: 'Aramanıza uyan proje yok.',
  selection_account_create: 'Kendi şirketiniz için firma hesabı açın',
  selection_limit_details: 'Ayrıntı',
  selection_invite_question: 'Yeni bir davet mi bekliyorsunuz?',
  selection_invite_open: 'Davet bağlantısını aç',

  welcome_heading: 'Hoş geldiniz. Nasıl başlıyorsunuz?',
  welcome_hint: 'Birini seçmeniz ötekini kapatmaz.',
  welcome_company_heading: 'Şirketim için başlatıyorum',
  welcome_company_text:
    'Şirketinizin firma hesabını açarsınız. Projeleri siz kurar, kişileri siz davet edersiniz.',
  welcome_step_account: 'Firma hesabını açın.',
  welcome_step_project: 'İlk projenizi oluşturun.',
  welcome_step_people: 'Ekibinizi projeye davet edin.',
  welcome_invitation_heading: 'Davet bekliyorum',
  welcome_invitation_text:
    'Sizi projeye alacak kişi size bir bağlantı gönderir. Firma hesabı açmanız gerekmez.',
  welcome_invitation_missing:
    'Katıldığınız bir proje burada görünmüyorsa şu an size açık değildir; sizi davet eden kişiye sorun.',

  account_page_owner: 'Firma hesabı. Siz hesap sahibisiniz.',
  account_page_back: 'Firma hesabına dön',
  account_page_not_found: 'Firma hesabı bulunamadı ya da bu sayfayı açma yetkiniz yok.',
  account_page_projects_heading: 'Projeler',
  account_page_people_heading: 'Kişiler',
  account_page_people_manage: 'Kişileri yönet',
  account_page_people_more: 'Listede olmayan kişi: {n}',
  account_page_all_projects: 'Bütün projeler',
  account_page_project_count: '{n} proje',
  account_page_new_person: 'Yeni kişi bir projeye davet edilerek eklenir.',
  account_page_new_person_where:
    'Yeni kişi bir projeye davet edilerek eklenir: yukarıda projenin yanındaki “{action}”.',

  project_delete: 'Sil',
  project_delete_title: '“{name}” projesi silinsin mi?',
  project_delete_code: 'Kod: {code}.',
  project_delete_created: 'Açıldığı gün: {day}.',
  project_delete_people: 'Projede {people} kişi var.',
  project_delete_crowd: 'Projede {people} kişi ve {parties} firma var.',
  project_delete_closes: 'Silinen proje herkese kapanır.',
  project_delete_records: 'Öteki tarafların bu projeye girdiği kayıtlar da silinir.',
  project_delete_kept: '30 gün içinde geri açabilirsiniz. Sonra kalıcı olarak silinir.',
  project_delete_name_label: 'Silmek için projenin adını yazın',
  project_delete_name_hint: 'Ad aynı yazılınca “Projeyi sil” düğmesi açılır.',
  project_delete_confirm: 'Projeyi sil',
  project_delete_pending: 'Siliniyor…',
  project_delete_done: '“{name}” silindi. Geri açmak için son gün: {when}.',
  project_deleted_tag: 'Silindi',

  deleted_projects_heading: 'Silinen projeler',
  deleted_projects_note: 'Geri açılan proje kişileri, rolleri ve kayıtlarıyla olduğu gibi döner.',
  deleted_project_until: 'Geri açmak için son gün: {when}. Sonra kalıcı olarak silinir.',
  deleted_project_by_owner:
    'Bu projeyi hesap sahibi sildi. {day} gününden sonra kalıcı olarak silinir.',
  project_restore: 'Geri aç',
  project_restore_done: '“{name}” geri açıldı.',
  project_restore_done_without_code:
    '“{name}” geri açıldı. {code} kodunu bu arada başka bir proje aldığı için bu proje kodsuz açıldı.',
  project_restore_no_room:
    'Bu firma hesabında açılabilecek proje sayısına ulaşıldı. Geri açmak için önce başka bir projeyi silin.',
} as const

export const selectionEn: Readonly<Record<keyof typeof selectionTr, string>> = {
  selection_own_heading: 'Projects of my company account',
  selection_shared_heading: 'Projects I was invited to',
  selection_archived: 'Archived projects ({n})',
  selection_search_label: 'Find a project',
  selection_search_hint: 'Type the name or code of the project, or its company account.',
  selection_search_found: 'Projects found: {n}',
  selection_search_nothing: 'No project matches your search.',
  selection_account_create: 'Create a company account for your own business',
  selection_limit_details: 'Details',
  selection_invite_question: 'Are you expecting a new invitation?',
  selection_invite_open: 'Open the invitation link',

  welcome_heading: 'Welcome. How do you want to start?',
  welcome_hint: 'Choosing one does not close the other.',
  welcome_company_heading: 'I am starting for my own business',
  welcome_company_text:
    'You open the company account of your business. You create the projects and invite the people.',
  welcome_step_account: 'Open the company account.',
  welcome_step_project: 'Create your first project.',
  welcome_step_people: 'Invite your team to the project.',
  welcome_invitation_heading: 'I am waiting for an invitation',
  welcome_invitation_text:
    'The person who takes you into a project sends you a link. You do not need a company account.',
  welcome_invitation_missing:
    'If a project you joined is not shown here, it is not open to you at the moment; ask the person who invited you.',

  account_page_owner: 'Company account. You are an account owner.',
  account_page_back: 'Back to the company account',
  account_page_not_found: 'The company account was not found, or you cannot open this page.',
  account_page_projects_heading: 'Projects',
  account_page_people_heading: 'People',
  account_page_people_manage: 'Manage people',
  account_page_people_more: 'People not in this list: {n}',
  account_page_all_projects: 'All projects',
  account_page_project_count: '{n} projects',
  account_page_new_person: 'A new person is added by inviting them to a project.',
  account_page_new_person_where:
    'A new person is added by inviting them to a project: “{action}” beside the project above.',

  project_delete: 'Delete',
  project_delete_title: 'Delete the project “{name}”?',
  project_delete_code: 'Code: {code}.',
  project_delete_created: 'Created on: {day}.',
  project_delete_people: 'People in the project: {people}.',
  project_delete_crowd: 'People in the project: {people}. Parties: {parties}.',
  project_delete_closes: 'A deleted project is closed to everybody.',
  project_delete_records: 'Records entered by the other parties are deleted too.',
  project_delete_kept: 'You can restore it within 30 days. After that it is deleted for good.',
  project_delete_name_label: 'Type the name of the project to delete it',
  project_delete_name_hint: '“Delete project” opens once the name is the same.',
  project_delete_confirm: 'Delete project',
  project_delete_pending: 'Deleting…',
  project_delete_done: '“{name}” was deleted. You can restore it until {when}.',
  project_deleted_tag: 'Deleted',

  deleted_projects_heading: 'Deleted projects',
  deleted_projects_note:
    'A restored project comes back as it was, with its people, roles and records.',
  deleted_project_until: 'You can restore it until {when}. After that it is deleted for good.',
  deleted_project_by_owner:
    'The account owner deleted this project. It is deleted for good after {day}.',
  project_restore: 'Restore',
  project_restore_done: '“{name}” was restored.',
  project_restore_done_without_code:
    '“{name}” was restored without a code: another project has taken the code {code} meanwhile.',
  project_restore_no_room:
    'This company account has reached the number of projects it can have. Delete another project first.',
}
