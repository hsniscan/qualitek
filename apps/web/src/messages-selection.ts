// Texts of the pages where a person chooses: "Projelerim" and the page of a company account
// (decision 0017, sections 3 and 9). Part of messages.ts, which is the only place that reads this
// file. The start of a key names its place:
//   selection_       the list of projects
//   welcome_         the same page for somebody without an account and a project
//   account_page_    the page of one company account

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
}
