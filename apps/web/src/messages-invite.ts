// Texts of the page behind an invitation link (/invite; decision 0013, section 6). Part of
// messages.ts, which is the only place that reads this file. Which text a refusal gets is in
// invite/labels.ts (most are error_invitation_* in messages.ts); labels shared with the other pages (company_account_label, project_label,
// party_label, role_label, login_heading, register_heading, sign_out) are there too.

export const inviteTr = {
  invite_page_heading: 'Proje daveti',
  invite_page_intro: 'Bir projeye davet edildiniz.',
  invite_page_email_label: 'Davet edilen e-posta',
  invite_page_expires_label: 'Son gün',
  invite_page_sign_in_hint:
    'Kabul etmek için giriş yapın. Hesabınız yoksa davetin yapıldığı e-posta adresiyle bir hesap oluşturun.',
  invite_page_registration_disabled:
    'Bu kurulumda yeni hesap açılamıyor. Hesabınız varsa giriş yapın; yoksa sistem yöneticinize başvurun.',
  invite_page_signed_in_as: 'Şu adresle giriş yaptınız: {email}',
  invite_page_accept: 'Daveti kabul et',
  invite_page_accept_pending: 'Kabul ediliyor…',
  invite_page_mismatch_hint:
    'Davetin yapıldığı adres: {email}. Çıkış yapıp o adresle giriş yapın, sonra daveti kabul edin.',
  invite_page_already_member: 'Zaten bu projedesiniz.',
  invite_page_open_project: 'Projeye git',
  invite_page_no_link:
    'Açık bir davet yok. Davet bağlantınız varsa aşağıya yapıştırın. Projeye zaten katıldıysanız projelerinize gidin.',
  invite_page_broken_link:
    'Davet bağlantısı eksik. Bağlantının tamamını açın ya da davet eden kişiden yeni bağlantı isteyin.',
  invite_page_not_found:
    'Bu davet bulunamadı. Bağlantıyı eksiksiz açtığınızdan emin olun ya da davet eden kişiden yeni bağlantı isteyin.',

  invite_page_wait_address_label: 'Davet edecek kişiye bu adresi verin',
  invite_page_wait_address_hint: 'Başka bir adrese yapılan daveti kabul edemezsiniz.',
  invite_page_wait_copied: 'Adres kopyalandı.',
  invite_page_wait_copy_failed: 'Kopyalanamadı. Seçili adresi kendiniz kopyalayın.',
  invite_page_paste_label: 'Bağlantı geldiyse buraya yapıştırın',
  invite_page_paste_open: 'Daveti aç',
  invite_page_paste_wrong:
    'Burada bu sitenin davet bağlantısı yok ya da bağlantı eksik. Size gelen bağlantının tamamını kopyalayıp yeniden yapıştırın.',
} as const

export const inviteEn: Readonly<Record<keyof typeof inviteTr, string>> = {
  invite_page_heading: 'Project invitation',
  invite_page_intro: 'You have been invited to a project.',
  invite_page_email_label: 'Invited email',
  invite_page_expires_label: 'Last day',
  invite_page_sign_in_hint:
    'Sign in to accept. If you have no account yet, create one with the email address the invitation was made to.',
  invite_page_registration_disabled:
    'New accounts cannot be created on this installation. If you have an account, sign in; if not, ask your system administrator.',
  invite_page_signed_in_as: 'You are signed in as {email}',
  invite_page_accept: 'Accept invitation',
  invite_page_accept_pending: 'Accepting…',
  invite_page_mismatch_hint:
    'The invitation was made to {email}. Sign out, sign in with that address, then accept the invitation.',
  invite_page_already_member: 'You are already in this project.',
  invite_page_open_project: 'Go to the project',
  invite_page_no_link:
    'There is no open invitation. If you have an invitation link, paste it below. If you have already joined the project, go to your projects.',
  invite_page_broken_link:
    'The invitation link is incomplete. Open the whole link, or ask the person who invited you for a new one.',
  invite_page_not_found:
    'This invitation was not found. Make sure you opened the whole link, or ask the person who invited you for a new one.',

  invite_page_wait_address_label: 'Give this address to the person who will invite you',
  invite_page_wait_address_hint: 'You cannot accept an invitation made to another address.',
  invite_page_wait_copied: 'Address copied.',
  invite_page_wait_copy_failed: 'It could not be copied. Copy the selected address yourself.',
  invite_page_paste_label: 'If the link has arrived, paste it here',
  invite_page_paste_open: 'Open invitation',
  invite_page_paste_wrong:
    'There is no invitation link of this site here, or the link is incomplete. Copy the whole link you received and paste it again.',
}
