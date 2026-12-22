// Texts of changing the roles of a project (decision 0014, sections 13 and 15). Part of messages.ts,
// which is the only place that reads this file. Refusals are error_* there; these are the words for
// codes whose general text speaks of something else (roles/labels.ts).

export const rolesTr = {
  roles_state_changed:
    'Bu rolü taşıyan kişiler ya da açık davetler siz bakarken değişti. Yeni özete bakıp yeniden onaylayın.',
  roles_project_archived: 'Arşivlenmiş projede roller değiştirilemez.',
  roles_party_required:
    'Taşınacak kişilerden birinin tarafı seçilmemiş. Önce “Kişiler” sayfasında tarafını seçin.',
  roles_party_mismatch:
    'Seçilen rol, taşınacak kişilerden birinin tarafının türüne verilemez. Başka bir rol seçin.',
  roles_person_removed:
    'Taşınacak kişilerden birini hesap sahibi firma hesabından çıkardı. Bu rolü yalnız hesap sahibi kaldırabilir.',
} as const

export const rolesEn: Readonly<Record<keyof typeof rolesTr, string>> = {
  roles_state_changed:
    'Who has this role, or its open invitations, changed while you were looking. Check the new summary and confirm again.',
  roles_project_archived: 'Roles cannot be changed in an archived project.',
  roles_party_required:
    'No party is chosen for one of the people to move. Choose it on the “People” page first.',
  roles_party_mismatch:
    'The chosen role cannot be given for the type of the party of one of the people to move. Choose another role.',
  roles_person_removed:
    'The account owner removed one of the people to move from the company account. Only the account owner can remove this role.',
}
