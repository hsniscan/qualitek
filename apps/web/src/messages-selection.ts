// Texts of the pages where a person chooses: "Projelerim" and the page of a company account
// (decision 0017, sections 3 and 9). Part of messages.ts, which is the only place that reads this
// file. The start of a key names its place:
//   selection_       the list of projects
//   account_page_    the page of one company account

export const selectionTr = {
  selection_own_heading: 'Firmamın projeleri',
  selection_shared_heading: 'Davet edildiğim projeler',
  selection_empty_invited:
    'Bir projeye davet edildiyseniz firma hesabı açmanız gerekmez: davet bağlantınızı açın. Katıldığınız proje burada görünmüyorsa şu an size açık değildir; sizi davet eden kişiye sorun.',
  selection_archived: 'Arşivlenen projeler ({n})',
  selection_search_label: 'Proje ara',
  selection_search_hint: 'Projenin adını, kodunu ya da firma hesabını yazın.',
  selection_search_found: 'Bulunan proje: {n}',
  selection_search_nothing: 'Aramanıza uyan proje yok.',
  selection_account_create: 'Kendi şirketiniz için firma hesabı açın',
  selection_limit_details: 'Ayrıntı',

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
} as const

export const selectionEn: Readonly<Record<keyof typeof selectionTr, string>> = {
  selection_own_heading: 'Projects of my company account',
  selection_shared_heading: 'Projects I was invited to',
  selection_empty_invited:
    'If you were invited to a project, you do not need a company account: open your invitation link. If a project you joined is not shown here, it is not open to you at the moment; ask the person who invited you.',
  selection_archived: 'Archived projects ({n})',
  selection_search_label: 'Find a project',
  selection_search_hint: 'Type the name or code of the project, or its company account.',
  selection_search_found: 'Projects found: {n}',
  selection_search_nothing: 'No project matches your search.',
  selection_account_create: 'Create a company account for your own business',
  selection_limit_details: 'Details',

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
}
