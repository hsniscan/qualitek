import { describe, expect, it } from 'vitest'
import {
  CLIENT_ERROR_CODES,
  FIELD_RULES_OF,
  FORM_FIELDS,
  SERVER_ERROR_CODES,
} from './api/contract.ts'
import { errorText } from './auth/FormAlert.tsx'
import {
  errorKey,
  fieldErrorKey,
  format,
  messages,
  pickLocale,
  translate,
  translator,
} from './messages.ts'

describe('messages', () => {
  it('has the same keys and no empty label in every locale', () => {
    const trKeys = Object.keys(messages.tr).sort()
    expect(Object.keys(messages.en).sort()).toEqual(trKeys)
    for (const table of [messages.tr, messages.en]) {
      for (const label of Object.values(table)) expect(label.trim()).not.toBe('')
    }
  })

  it('translates a key per locale', () => {
    expect(translate('tr', 'app_running')).toBe(messages.tr.app_running)
    expect(translate('en', 'app_running')).toBe(messages.en.app_running)
  })

  it('has a message for every error code in both languages', () => {
    for (const code of [...SERVER_ERROR_CODES, ...CLIENT_ERROR_CODES]) {
      expect(messages.tr[errorKey(code)], code).toBeTruthy()
      expect(messages.en[errorKey(code)], code).toBeTruthy()
    }
  })

  it('has its own message for every field and rule pair the contract can produce', () => {
    for (const field of FORM_FIELDS) {
      for (const rule of FIELD_RULES_OF[field]) {
        const key = fieldErrorKey(field, rule)
        expect(key, `${field}/${rule}`).not.toBe('field_generic_invalid')
        expect(messages.tr[key], `${field}/${rule}`).toBeTruthy()
        expect(messages.en[key], `${field}/${rule}`).toBeTruthy()
      }
    }
  })

  it('falls back to a generic field message for a pair the contract does not produce', () => {
    expect(fieldErrorKey('name', 'too_short')).toBe('field_generic_invalid')
    expect(fieldErrorKey('timezone', 'too_long')).toBe('field_generic_invalid')
  })

  it.each(['forbidden', 'conflict', 'code_taken', 'limit_reached'] as const)(
    'knows the project error code %s in both languages',
    (code) => {
      expect(SERVER_ERROR_CODES).toContain(code)
      expect(messages.tr[errorKey(code)]).toBeTruthy()
      expect(messages.en[errorKey(code)]).toBeTruthy()
    },
  )

  it('uses the same placeholders in both languages', () => {
    const names = (text: string): readonly string[] => (text.match(/\{\w+\}/g) ?? []).sort()
    for (const [key, text] of Object.entries(messages.tr)) {
      expect(names(messages.en[key as keyof typeof messages.en]), key).toEqual(names(text))
    }
  })

  it('fills placeholders', () => {
    expect(format('en', 'error_too_many_attempts_other', { minutes: 3 })).toContain('3')
    expect(format('tr', 'error_too_many_attempts_other', { minutes: 3 })).toContain('3')
    expect(format('en', 'error_too_many_attempts_other', { minutes: 3 })).not.toContain('{')
  })
})

describe('wording', () => {
  const allLabels = [...Object.values(messages.tr), ...Object.values(messages.en)]

  it('names the account action the same way on the link, the heading and the button', () => {
    for (const [table, expected] of [
      [messages.tr, 'Hesap oluştur'],
      [messages.en, 'Create account'],
    ] as const) {
      expect(table.login_register_link).toBe(expected)
      expect(table.register_heading).toBe(expected)
      expect(table.register_submit).toBe(expected)
    }
  })

  it('calls the name field "Ad Soyad" / "Full name", in the label and in every field message', () => {
    expect(messages.tr.display_name_label).toBe('Ad Soyad')
    expect(messages.en.display_name_label).toBe('Full name')
    for (const label of allLabels) expect(label).not.toMatch(/görünen ad|display name/i)
  })

  it('says "parola" and never "şifre", and never talks about bytes', () => {
    for (const label of allLabels) expect(label).not.toMatch(/şifre|bayt|byte/i)
  })

  it('describes the email character rule as non-English letters and spaces', () => {
    expect(messages.tr.field_email_invalid_characters).toBe(
      'E-posta adresinde boşluk ya da İngiliz alfabesi dışında harf (ç, ğ, ı, ö, ş, ü gibi) olamaz.',
    )
    expect(messages.en.field_email_invalid_characters).not.toMatch(/special/i)
  })

  it('does not advise reloading when the origin is rejected', () => {
    expect(messages.tr.error_origin_rejected).not.toMatch(/yenile/i)
    expect(messages.en.error_origin_rejected).not.toMatch(/reload/i)
    expect(messages.tr.error_origin_rejected).toMatch(/yönetici/)
    expect(messages.en.error_origin_rejected).toMatch(/administrator/)
  })

  it('keeps separators in the templates, not in the components', () => {
    expect(messages.tr.checked_at).toBe('Son denetim: {time}')
    expect(messages.en.checked_at).toBe('Last checked: {time}')
  })
})

describe('wording for company accounts and projects', () => {
  // The three reaches of a role are called by decision 0014, section 15: there "firma" is a party.
  // The project owner chose "Firmamın projeleri" for the home page (decision 0017). The window that
  // deletes a project speaks of the companies that work in it, as the site does (decision 0026).
  // "Firma şablonu" and what does not go with it are the words of decision 0033.
  // A list of a company and a number another one has are asked about in the words of its decision 227.
  const OF_PROJECT = [
    ...['import_elsewhere_now', 'import_elsewhere_now_help', 'import_waiting_help'],
    ...['import_company_all', 'import_company_empty'],
    ...['selection_own_heading', 'project_delete_crowd', 'project_delete_records'],
    ...['template_heading', 'start_with_template', 'template_without_list', 'template_chosen_note'],
  ]
  const visible = (table: Readonly<Record<string, string>>): string[] =>
    Object.entries(table).flatMap(([key, text]) =>
      key.startsWith('roles_') || OF_PROJECT.includes(key) ? [] : [text],
    )

  // the main contractor of a project is called "Ana firma" there: a party, no account
  it('never says "firma" on its own in Turkish: always "Firma hesabı"', () => {
    for (const label of visible(messages.tr)) {
      const rest = label.replace(/firma hesa[bp]|ana firma/gi, '')
      expect(rest, label).not.toMatch(/firma/i)
    }
  })

  it('never says "company" on its own in English: always "company account"', () => {
    for (const label of visible(messages.en)) {
      const rest = label.replace(/company account/gi, '')
      expect(rest, label).not.toMatch(/company/i)
    }
  })

  it.each([
    ['account_create', 'Firma hesabı oluştur', 'Create company account'],
    ['account_name_label', 'Firma hesabı adı', 'Company account name'],
    ['company_account_label', 'Firma hesabı', 'Company account'],
    ['account_role_owner', 'Hesap sahibi', 'Account owner'],
    ['account_role_project_manager', 'Proje yöneticisi', 'Project manager'],
    ['account_role_member', 'Üye', 'Member'],
    ['projects_heading', 'Projelerim', 'My projects'],
    ['selection_own_heading', 'Firmamın projeleri', 'Projects of my company account'],
    ['selection_shared_heading', 'Davet edildiğim projeler', 'Projects I was invited to'],
    ['project_new', 'Yeni proje', 'New project'],
    ['project_name_label', 'Proje adı', 'Project name'],
    ['project_code_label', 'Proje kodu', 'Project code'],
    ['project_timezone_label', 'Saat dilimi', 'Time zone'],
    ['project_setup_pending', 'Kurulum bekliyor', 'Setup pending'],
    ['packages_heading', 'Hazır paketler', 'Ready-made packages'],
    ['packages_installed_heading', 'Kurulu paketler', 'Installed packages'],
    ['install_submit', 'Paketleri kur', 'Install packages'],
    ['install_pending', 'Kuruluyor…', 'Installing…'],
    ['installs_left', 'Kalan kurulum hakkı: {n}', 'Installations left: {n}'],
    ['revert_open', 'Kurulumu geri al', 'Undo installation'],
    [
      'install_last_warning',
      'Bu projenin son kurulum hakkı: bu hakla yapılan kurulum geri alınamaz. Kurmadan önce paket seçimini denetleyin.',
      'This is the last installation for this project: once used, it cannot be undone. Check the packages before installing.',
    ],
    ['revert_confirm_title', 'Kurulum geri alınsın mı?', 'Undo the installation?'],
    [
      'revert_confirm_text',
      "Proje yeniden 'Kurulum bekliyor' olur ve paketleri yeniden seçebilirsiniz.",
      "The project returns to 'Setup pending' and you can choose packages again.",
    ],
    ['project_status_active', 'Etkin', 'Active'],
    ['project_status_archived', 'Arşivlendi', 'Archived'],
    ['account_status_suspended', 'Askıda', 'Suspended'],
    ['account_status_closed', 'Kapalı', 'Closed'],
  ] as const)('uses the agreed term for %s', (key, trText, enText) => {
    expect(messages.tr[key]).toBe(trText)
    expect(messages.en[key]).toBe(enText)
  })

  // The one company account per person is said in words: it is a rule people plan with (decision
  // 0017, section 8), not a cap against misuse like the others.
  it.each(['error_limit_reached', 'account_limit_reached', 'project_limit_reached'] as const)(
    'does not state the limits as a number in %s',
    (key) => {
      expect(messages.tr[key]).not.toMatch(/\d/)
      expect(messages.en[key]).not.toMatch(/\d/)
    },
  )

  it.each([
    [
      'account_limit_reached',
      'Bir kişi en çok bir firma hesabı açabilir; daha önce açtığınız hesap, artık içinde olmasanız da sayılır. Yeni bir hesap gerekiyorsa, örneğin ikinci bir şirketiniz için, biz açarız; bize yazın. Başka bir firma hesabının projesine davetle katılırsınız.',
      'A person can create only one company account; the one you created before counts even if you are no longer in it. If you need a new one, for a second business for example, we open it for you; write to us. You join the projects of another company account by invitation.',
    ],
    [
      'account_limit_note',
      'Bir kişi en çok bir firma hesabı açabilir; yenisi gerekiyorsa bize yazın.',
      'A person can create only one company account; if you need a new one, write to us.',
    ],
    [
      'account_limit_title',
      'Yeni bir firma hesabı açamıyorsunuz.',
      'You cannot create a new company account.',
    ],
    [
      'project_limit_reached',
      'Bu firma hesabında açılabilecek proje sayısına ulaşıldı.',
      'This company account has reached the number of projects it can have.',
    ],
    [
      'error_conflict',
      'Bu form artık gönderilemiyor. Sayfayı yenileyip yeniden deneyin.',
      'This form can no longer be submitted. Reload the page and try again.',
    ],
    [
      'project_setup_pending_help',
      'Bu projeye henüz hazır paket kurulmadı.',
      'No ready-made package has been installed in this project yet.',
    ],
  ] as const)('says %s plainly', (key, trText, enText) => {
    expect(messages.tr[key]).toBe(trText)
    expect(messages.en[key]).toBe(enText)
  })

  it('says in whole days when a project can be created again after many deletions', () => {
    const refused = (hours: number | null): string =>
      errorText(translator('tr'), {
        code: 'trash_full',
        retryAfterSeconds: hours === null ? null : hours * 3600,
      })
    expect(refused(2)).toContain(' 1 gün sonra ')
    expect(refused(25)).toContain(' 2 gün sonra ')
    expect(refused(null)).toBe(messages.tr.error_trash_full)
  })

  it('keeps a generic limit message for places without their own', () => {
    const error = { code: 'limit_reached', retryAfterSeconds: null } as const
    expect(errorText(translator('tr'), error)).toBe(messages.tr.error_limit_reached)
    expect(errorText(translator('tr'), error, { limit_reached: 'project_limit_reached' })).toBe(
      messages.tr.project_limit_reached,
    )
  })
})

describe('pickLocale', () => {
  it.each([
    [['tr-TR', 'en'], 'tr'],
    [['en-GB'], 'en'],
    [['de-DE', 'en-US'], 'en'],
    [['de-DE'], 'tr'],
    [[], 'tr'],
  ] as const)('%j -> %s', (languages, expected) => {
    expect(pickLocale(languages)).toBe(expected)
  })
})
