// Texts of the people pages (decision 0013, sections 3, 7, 8 and 13). Part of messages.ts, which
// is the only place that reads this file. The start of a key names its place:
//   people_        members and open invitations of a project; words both people pages use
//   party_         parties of a project
//   role_          choosing a role (invitation, role change, own role)
//   invite_form_   the invitation form;  invite_link_  the box with the finished link
//   account_       people of a company account, its owners and their latest changes
// Refusals are error_* in messages.ts.

export const peopleTr = {
  people_open: 'Kişiler',
  people_save: 'Kaydet',
  people_save_pending: 'Kaydediliyor…',
  people_saved: 'Değişiklik kaydedildi.',
  people_state_changed:
    'Bu kişinin durumu siz bakarken değişti. Listeyi denetleyip yeniden deneyin.',
  people_back_to_project: 'Projeye dön',
  people_form_lost:
    '{name} adlı kişinin durumu siz bakarken değişti; açık form kapandı. Listeyi denetleyin.',
  people_you: 'Siz',
  people_removed_tag: 'Firma hesabından çıkarıldı',

  project_people_heading: 'Projedeki kişiler',
  people_members_heading: 'Üyeler',
  people_members_empty: 'Bu projede henüz üye yok.',
  people_member_since: '{date} tarihinden beri üye',
  people_no_party: 'Taraf yok',
  people_no_party_idle: 'Taraf yok. Taraf seçilene kadar yetki vermeyen rol: {roles}',
  people_inactive_heading: 'Pasif üyeler ({n})',
  people_change_open: 'Rol ve tarafı değiştir',
  people_change_owner_only: 'Bu üyeliği yalnız hesap sahibi değiştirebilir.',
  people_deactivate_open: 'Projeden çıkar',
  people_deactivate_pending: 'Çıkarılıyor…',
  people_deactivate_confirm_title: '{name} projeden çıkarılsın mı?',
  people_deactivate_confirm_text:
    'Bu projedeki üyeliği kapanır; bu projede ona yapılmış ve onun yaptığı açık davetler geri çekilir. Eski kayıtlarda adı kalır.',
  people_deactivate_confirm_owner:
    'Bu kişi hesap sahibi olduğu için projeyi görmeyi ve yönetmeyi sürdürür. Yalnız projedeki rolü kapanır.',
  people_last_manager_warning:
    'Bundan sonra bu projede yönetim yetkisi olan üye kalmayacak. Projeyi yalnız hesap sahipleri yönetebilecek.',
  people_reactivate_open: 'Yeniden etkinleştir',
  people_reactivate_pending: 'Etkinleştiriliyor…',
  people_reactivate_hint:
    'Rolünü ve tarafını seçin. Eski rolü ve tarafı hâlâ geçerliyse seçili gelir.',
  people_join_open: 'Bu projede kendime rol ver',
  people_join_pending: 'Rol veriliyor…',
  people_join_hint:
    'Bu projede rolünüz yok. Projeyi yine yönetebilirsiniz; iş adımlarında yer almak için kendinize bir rol verin.',

  people_invitations_heading: 'Açık davetler',
  people_invitations_empty: 'Açık davet yok.',
  people_invitations_closed_heading: 'Son 30 günde kapanan davetler ({n})',
  people_invitation_state_open: 'Açık',
  people_invitation_state_accepted: 'Kabul edildi',
  people_invitation_state_revoked: 'Geri çekildi',
  people_invitation_state_expired: 'Süresi doldu',
  people_invitation_days_left_one: '{days} gün kaldı',
  people_invitation_days_left_other: '{days} gün kaldı',
  people_invitation_email_hidden: 'E-posta gizlendi',
  people_invitation_renew: 'Yeni bağlantı oluştur',
  people_invitation_revoke: 'Geri çek',
  people_invitation_revoke_pending: 'Geri çekiliyor…',
  people_invitation_revoke_confirm_title: 'Davet geri çekilsin mi?',
  people_invitation_revoke_confirm_text:
    '{email} adresine yapılan davetin bağlantısı artık çalışmaz.',
  people_project_archived:
    'Arşivlenmiş projede davet açılamaz, taraf eklenemez ve rol değiştirilemez.',
  people_revert_blocked_hint: 'Nedeni, projede hesap sahibi olmayan etkin bir üye olabilir.',

  party_list_heading: 'Taraflar',
  party_list_empty: 'Bu projeye henüz taraf eklenmedi.',
  party_hint: 'Projede yer alan ana yüklenici, taşeron, işveren ya da muayene kuruluşu.',
  party_first_warning: 'İlk tarafı eklediğinizde paket kurulumu artık geri alınamaz.',
  party_add: 'Taraf ekle',
  party_add_pending: 'Taraf ekleniyor…',
  party_name_label: 'Taraf adı',
  party_kind_label: 'Taraf türü',
  party_kind_main_contractor: 'Ana yüklenici',
  party_kind_subcontractor: 'Taşeron',
  party_kind_client: 'İşveren',
  party_kind_third_party: 'Üçüncü taraf muayene',
  party_change_open: 'Tarafı değiştir',
  party_limit_reached: 'Bu projede eklenebilecek taraf sayısına ulaşıldı.',

  role_needs_party_first: 'Rolleri görmek için önce tarafı seçin.',
  role_no_party_yet: 'Önce projeye bir taraf ekleyin.',
  role_held_by_party:
    'Tarafı eksik ya da uygun olmadığı için işaretli gelmeyen rol: {roles}. Uygun tarafı seçince işaretlenir.',
  role_blocked_restricted: 'Bu rolü yalnız hesap sahibi verebilir.',
  role_blocked_party_kind: 'Bu rol, seçtiğiniz tarafın türüne verilemez.',
  role_other_kinds: 'Bu tarafın türüne verilemeyen roller ({n})',
  role_sees_all: 'Bütün tarafların kayıtlarını görür',
  role_sees_all_confirm: 'Bu kişinin bütün tarafların kayıtlarını göreceğini biliyorum.',
  role_sees_all_confirm_required: 'Devam etmek için bu kutuyu işaretleyin.',

  invite_form_open: 'Davet et',
  invite_form_heading: 'Projeye davet et',
  /** Instead of field_email_required, which speaks to the person about their own address. */
  invite_form_email_required: 'Davet edeceğiniz kişinin e-posta adresini girin.',
  invite_form_party_placeholder: 'Taraf seçin',
  invite_form_submit: 'Davet oluştur',
  invite_form_pending: 'Davet oluşturuluyor…',
  invite_form_limit_reached:
    'Bu projede bir günde açılabilecek davet sayısına ya da olabilecek kişi sayısına ulaşıldı.',

  invite_link_label: 'Davet bağlantısı',
  invite_link_created: 'Davet oluşturuldu.',
  invite_link_close: 'Kapat',
  invite_link_note:
    'Bu bağlantı bir daha gösterilmez. Yalnız davet ettiğiniz kişiye gönderin. 7 gün geçerlidir.',
  invite_link_send_hint:
    'Program e-posta göndermez. Bağlantıyı kopyalayıp kendi e-postanızla ya da mesajla gönderin.',
  invite_link_replaced: 'Bu adrese daha önce açılan davetin bağlantısı artık çalışmaz.',
  invite_link_copy: 'Kopyala',
  invite_link_copied: 'Bağlantı kopyalandı.',
  invite_link_copy_failed:
    'Bağlantı kopyalanamadı. Bağlantı seçili duruyor; klavyeyle ya da sağ tuşla kopyalayın.',
  invite_link_missing: 'Davet açıldı ama bağlantı gösterilemedi, yeni bağlantı oluşturun.',

  account_people_heading: 'Firma hesabındaki kişiler',
  account_people_not_found:
    'Firma hesabı bulunamadı ya da bu sayfayı açma yetkiniz yok. Kişileri yalnız hesap sahibi görür.',
  account_people_owners_heading: 'Hesap sahipleri',
  account_people_members_heading: 'Projelerdeki kişiler',
  account_people_members_empty: 'Projelerde henüz başka kişi yok.',
  account_people_inactive_heading: 'Hiçbir projede etkin olmayanlar ({n})',
  account_people_blocked:
    'Bu firma hesabı etkin değil: yeni hesap sahibi eklenemez. Kişileri yine de çıkarabilirsiniz.',
  account_people_not_owner_now:
    'Artık bu firma hesabının sahibi değilsiniz. Projelerdeki üyeliğiniz sürüyor olabilir; Projelerim sayfasından bakın.',
  account_people_projects_label: 'Projeleri',

  account_owner_add_open: 'Hesap sahibi yap',
  account_owner_add_pending: 'Hesap sahibi yapılıyor…',
  account_owner_add_hint:
    'Yalnız projelerinizden birinin etkin üyesi hesap sahibi yapılabilir. Kişiyi önce bir projeye davet edin.',
  account_owner_add_confirm_title: '{name} hesap sahibi yapılsın mı?',
  account_owner_add_confirm_person: 'E-posta: {email}. Taraf: {parties}.',
  account_owner_add_confirm_text: 'Bu kişi bütün projeleri yönetir ve sizi de çıkarabilir.',
  account_owner_add_confirm_outside:
    'Dikkat: Bu kişinin tarafı ana yüklenici değil. Hesap sahibi olursa bütün projelerinizi görür.',
  account_owner_remove_open: 'Sahipliği kaldır',
  account_owner_remove_pending: 'Sahiplik kaldırılıyor…',
  account_owner_remove_confirm_title: '{name} hesap sahipliğinden çıkarılsın mı?',
  account_owner_remove_confirm_text:
    'Projelerdeki üyelikleri ve rolleri kalır. Artık yalnız etkin üyesi olduğu projeleri görür.',
  account_owner_remove_confirm_projects: 'Üyeliği süren projeler: {projects}.',
  account_owner_remove_confirm_manager:
    'Yönetim yetkisi olan bir rol taşıdığı projelere kişi davet etmeyi sürdürür. Etkin üyesi olduğu projelerde paket kurulumu geri alınamaz.',
  account_owner_remove_confirm_self:
    'Kendi sahipliğinizi kaldırıyorsunuz. Bu sayfayı ve üyesi olmadığınız projeleri artık açamazsınız.',
  account_owner_transfer_heading: 'Sahipliği devret',
  account_owner_transfer_step_add: '1. Yeni hesap sahibini ekleyin.',
  account_owner_transfer_choose: 'Kişi seçin',
  account_owner_transfer_step_remove: '2. Kendi sahipliğinizi kaldırın.',
  account_owner_transfer_hint:
    'İkinci adımı yapmazsanız ikiniz de hesap sahibi kalırsınız. Firma hesabı hiçbir zaman sahipsiz kalmaz.',

  account_person_remove_open: 'Firma hesabından çıkar',
  account_person_remove_pending: 'Çıkarılıyor…',
  account_person_remove_confirm_title: '{name} firma hesabından çıkarılsın mı?',
  account_person_remove_confirm_projects_one: '{n} projedeki üyeliği kapanacak.',
  account_person_remove_confirm_projects_other: '{n} projedeki üyeliği kapanacak.',
  /** Left out when there is none. */
  account_person_remove_confirm_invitations_one:
    'Ona yapılmış ya da onun yaptığı {n} davet geri çekilecek.',
  account_person_remove_confirm_invitations_other:
    'Ona yapılmış ya da onun yaptığı {n} davet geri çekilecek.',
  account_person_remove_confirm_history:
    'Eski kayıtlarda adı kalır. Yalnız hesap sahibi geri alabilir; her projede ayrı ayrı yeniden etkinleştirilir.',
  account_person_remove_confirm_last_manager:
    'Şu projelerde yönetim yetkisi olan üye kalmayacak: {projects}. Bu projeleri yalnız hesap sahipleri yönetebilecek.',
  account_person_remove_confirm_self:
    'Kendinizi çıkarıyorsunuz. Bu firma hesabına ve bütün projelerine erişiminizi kaybedeceksiniz.',
  account_person_remove_done:
    'Kişi çıkarıldı. Kapanan üyelik: {projects}. Geri çekilen davet: {invitations}.',

  account_events_heading: 'Son değişiklikler',
  account_events_empty: 'Henüz değişiklik yok.',
  account_event_owner_added: '{actor}, şu kişiyi hesap sahibi yaptı: {person}',
  account_event_owner_removed: '{actor}, şu kişinin sahipliğini kaldırdı: {person}',
  account_event_person_removed: '{actor}, şu kişiyi firma hesabından çıkardı: {person}',
  account_event_person_restored: '{actor}, şu kişiyi geri aldı: {person}',
} as const

export const peopleEn: Readonly<Record<keyof typeof peopleTr, string>> = {
  people_open: 'People',
  people_save: 'Save',
  people_save_pending: 'Saving…',
  people_saved: 'The change was saved.',
  people_state_changed:
    'Something changed about this person while you were looking. Check the list and try again.',
  people_back_to_project: 'Back to the project',
  people_form_lost:
    'Something changed about {name} while you were looking, so the open form was closed. Check the list.',
  people_you: 'You',
  people_removed_tag: 'Removed from the company account',

  project_people_heading: 'People in the project',
  people_members_heading: 'Members',
  people_members_empty: 'This project has no members yet.',
  people_member_since: 'Member since {date}',
  people_no_party: 'No party',
  people_no_party_idle: 'No party. Gives no rights until one is chosen: {roles}',
  people_inactive_heading: 'Inactive members ({n})',
  people_change_open: 'Change role and party',
  people_change_owner_only: 'Only the account owner can change this membership.',
  people_deactivate_open: 'Remove from project',
  people_deactivate_pending: 'Removing…',
  people_deactivate_confirm_title: 'Remove {name} from the project?',
  people_deactivate_confirm_text:
    'Their membership in this project ends; open invitations made to them or by them in this project are withdrawn. Their name stays on past records.',
  people_deactivate_confirm_owner:
    'This person is an account owner, so they can still see and manage the project. Only their project role ends.',
  people_last_manager_warning:
    'After this, no member of this project will have management permission. Only account owners will be able to manage it.',
  people_reactivate_open: 'Make active again',
  people_reactivate_pending: 'Making active…',
  people_reactivate_hint:
    'Choose a role and a party. The old ones are already selected if they are still valid.',
  people_join_open: 'Give myself a role in this project',
  people_join_pending: 'Giving the role…',
  people_join_hint:
    'You have no role in this project. You can still manage it; give yourself a role to take part in its work steps.',

  people_invitations_heading: 'Open invitations',
  people_invitations_empty: 'There are no open invitations.',
  people_invitations_closed_heading: 'Invitations closed in the last 30 days ({n})',
  people_invitation_state_open: 'Open',
  people_invitation_state_accepted: 'Accepted',
  people_invitation_state_revoked: 'Withdrawn',
  people_invitation_state_expired: 'Expired',
  people_invitation_days_left_one: '{days} day left',
  people_invitation_days_left_other: '{days} days left',
  people_invitation_email_hidden: 'Email hidden',
  people_invitation_renew: 'Create a new link',
  people_invitation_revoke: 'Withdraw',
  people_invitation_revoke_pending: 'Withdrawing…',
  people_invitation_revoke_confirm_title: 'Withdraw the invitation?',
  people_invitation_revoke_confirm_text:
    'The link of the invitation made to {email} stops working.',
  people_project_archived:
    'In an archived project you cannot invite people, add parties or change roles.',
  people_revert_blocked_hint:
    'The reason may be an active member of the project who is not an account owner.',

  party_list_heading: 'Parties',
  party_list_empty: 'No party has been added to this project yet.',
  party_hint: 'A main contractor, subcontractor, client or inspection body in the project.',
  party_first_warning:
    'Once you add the first party, the package installation can no longer be undone.',
  party_add: 'Add party',
  party_add_pending: 'Adding party…',
  party_name_label: 'Party name',
  party_kind_label: 'Party type',
  party_kind_main_contractor: 'Main contractor',
  party_kind_subcontractor: 'Subcontractor',
  party_kind_client: 'Client',
  party_kind_third_party: 'Third-party inspection',
  party_change_open: 'Change party',
  party_limit_reached: 'This project has reached the number of parties it can have.',

  role_needs_party_first: 'Choose the party first to see the roles.',
  role_no_party_yet: 'Add a party to the project first.',
  role_held_by_party:
    'Not ticked because the party is missing or does not fit: {roles}. Choosing a party that fits ticks it.',
  role_blocked_restricted: 'Only the account owner can give this role.',
  role_blocked_party_kind: 'This role cannot be given to the type of party you chose.',
  role_other_kinds: 'Roles that cannot be given to this type of party ({n})',
  role_sees_all: 'Sees the records of all parties',
  role_sees_all_confirm: 'I know that this person will see the records of all parties.',
  role_sees_all_confirm_required: 'Tick this box to continue.',

  invite_form_open: 'Invite',
  invite_form_heading: 'Invite to the project',
  invite_form_email_required: 'Enter the email address of the person you are inviting.',
  invite_form_party_placeholder: 'Choose a party',
  invite_form_submit: 'Create invitation',
  invite_form_pending: 'Creating invitation…',
  invite_form_limit_reached:
    'This project has reached the number of invitations it can send in a day, or the number of people it can have.',

  invite_link_label: 'Invitation link',
  invite_link_created: 'Invitation created.',
  invite_link_close: 'Close',
  invite_link_note:
    'This link is not shown again. Send it only to the person you invited. It is valid for 7 days.',
  invite_link_send_hint:
    'The program does not send email. Copy the link and send it by your own email or message.',
  invite_link_replaced: 'The link of the earlier invitation to this address no longer works.',
  invite_link_copy: 'Copy',
  invite_link_copied: 'Link copied.',
  invite_link_copy_failed:
    'The link could not be copied. It is selected; copy it with the keyboard or the right mouse button.',
  invite_link_missing:
    'The invitation was created but its link could not be shown. Create a new link.',

  account_people_heading: 'People in the company account',
  account_people_not_found:
    'The company account was not found, or you cannot open this page. Only the account owner sees the people.',
  account_people_owners_heading: 'Account owners',
  account_people_members_heading: 'People in the projects',
  account_people_members_empty: 'There is nobody else in the projects yet.',
  account_people_inactive_heading: 'Not active in any project ({n})',
  account_people_blocked:
    'This company account is not active, so no account owner can be added. You can still remove people.',
  account_people_not_owner_now:
    'You are no longer an owner of this company account. You may still be a member of its projects; see My projects.',
  account_people_projects_label: 'Projects',

  account_owner_add_open: 'Make account owner',
  account_owner_add_pending: 'Making account owner…',
  account_owner_add_hint:
    'Only an active member of one of your projects can become an account owner. Invite the person to a project first.',
  account_owner_add_confirm_title: 'Make {name} an account owner?',
  account_owner_add_confirm_person: 'Email: {email}. Party: {parties}.',
  account_owner_add_confirm_text: 'This person will manage all projects and can also remove you.',
  account_owner_add_confirm_outside:
    'Note: this person does not belong to a main contractor. As an account owner they will see all your projects.',
  account_owner_remove_open: 'Remove ownership',
  account_owner_remove_pending: 'Removing ownership…',
  account_owner_remove_confirm_title: 'Remove {name} as an account owner?',
  account_owner_remove_confirm_text:
    'Their project memberships and roles stay. They will only see projects they are an active member of.',
  account_owner_remove_confirm_projects: 'Projects they stay in: {projects}.',
  account_owner_remove_confirm_manager:
    'They can still invite people to projects where they hold a role with management permission. The package installation cannot be undone in projects they are an active member of.',
  account_owner_remove_confirm_self:
    'You are removing your own ownership. You will no longer be able to open this page or projects you are not a member of.',
  account_owner_transfer_heading: 'Transfer ownership',
  account_owner_transfer_step_add: '1. Add the new account owner.',
  account_owner_transfer_choose: 'Choose a person',
  account_owner_transfer_step_remove: '2. Remove your own ownership.',
  account_owner_transfer_hint:
    'If you skip the second step, you both stay account owners. The company account is never left without an owner.',

  account_person_remove_open: 'Remove from company account',
  account_person_remove_pending: 'Removing…',
  account_person_remove_confirm_title: 'Remove {name} from the company account?',
  account_person_remove_confirm_projects_one: 'Their membership in {n} project will end.',
  account_person_remove_confirm_projects_other: 'Their membership in {n} projects will end.',
  account_person_remove_confirm_invitations_one:
    '{n} invitation made to them or by them will be withdrawn.',
  account_person_remove_confirm_invitations_other:
    '{n} invitations made to them or by them will be withdrawn.',
  account_person_remove_confirm_history:
    'Their name stays on past records. Only an account owner can bring them back, one project at a time.',
  account_person_remove_confirm_last_manager:
    'No member with management permission will be left in: {projects}. Only account owners will be able to manage these projects.',
  account_person_remove_confirm_self:
    'You are removing yourself. You will lose access to this company account and all of its projects.',
  account_person_remove_done:
    'The person was removed. Memberships ended: {projects}. Invitations withdrawn: {invitations}.',

  account_events_heading: 'Latest changes',
  account_events_empty: 'No changes yet.',
  account_event_owner_added: '{actor} made this person an account owner: {person}',
  account_event_owner_removed: '{actor} removed the ownership of this person: {person}',
  account_event_person_removed: '{actor} removed this person from the company account: {person}',
  account_event_person_restored: '{actor} brought this person back: {person}',
}
