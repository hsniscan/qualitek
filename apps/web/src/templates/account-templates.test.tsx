import { describe, expect, it } from 'vitest'
import { section } from '../home/test-support.ts'
import { messages } from '../messages.ts'
import { bodies, buttonIn, dialog, focusedText, openDialog, said } from '../people/test-support.ts'
import { accountPath } from '../routing/routing.ts'
import { account, ACCOUNT_A, type AccountFixture } from '../test/fixtures.ts'
import {
  click,
  describedBy,
  fail,
  fakeApi,
  focusedAlertText,
  input,
  mountApp,
  networkDown,
  ok,
  setupDom,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { accountPeople } from '../test/people-fixtures.ts'
import { accountTemplate, OF_ACCOUNT, REMOVE, RENAME, secondTemplate } from './test-support.ts'

// "Proje şablonları" on the page of a company account (decision 0033, "Ekranlar" 3).

const tr = messages.tr
setupDom()
const CARD = tr.account_templates_heading
const BOTH = ok({ templates: [accountTemplate(), secondTemplate] })

async function open(
  routes: Readonly<Record<string, Handler>> = {},
  own: Partial<AccountFixture> = {},
): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account(own)],
    }),
    [`GET /api/accounts/${ACCOUNT_A}/people`]: ok(accountPeople()),
    [OF_ACCOUNT]: BOTH,
    ...routes,
  })
  await mountApp(api, { path: accountPath(ACCOUNT_A) })
  return api
}

const rows = (): readonly HTMLElement[] => [...section(CARD).querySelectorAll('li')]
const first = (): HTMLElement => {
  const [row] = rows()
  if (row === undefined) throw new Error('no template')
  return row
}

describe('the templates of a company account', () => {
  it('stand between its projects and its people', async () => {
    await open()
    const headings = [...document.querySelectorAll('section h2')].map((h2) => h2.textContent)
    expect(headings.slice(0, 3)).toEqual([
      tr.account_page_projects_heading,
      CARD,
      tr.account_page_people_heading,
    ])
  })

  it('say from which project, when and by whom', async () => {
    await open()
    expect(rows().map((row) => row.querySelector('.item-row-text')?.textContent)).toEqual([
      'Uydurma boru düzeni Uydurma Tesis projesinden, 31 Aralık 2026, Senaryo Deneyen',
      'Küçük iş düzeni Uydurma Tesis projesinden, 12 Aralık 2026',
    ])
    // Read out with the button: two rows have the same words on theirs.
    expect(describedBy(buttonIn(first(), tr.template_remove))).toBe('Uydurma boru düzeni')
    expect(section(CARD).textContent).toContain(tr.account_templates_note)
  })

  it('say that there is none', async () => {
    await open({ [OF_ACCOUNT]: ok({ templates: [] }) })
    expect(section(CARD).textContent).toContain(tr.account_templates_none)
  })

  it('are not asked for in an account that is not active', async () => {
    const api = await open({}, { status: 'suspended' })
    expect(api.calledWith(OF_ACCOUNT)).toHaveLength(0)
    expect(document.body.textContent).not.toContain(CARD)
  })

  it('leave the rest of the page alone when they cannot be read', async () => {
    const api = await open({ [OF_ACCOUNT]: networkDown })
    expect(section(CARD).textContent).toContain(tr.templates_unread)
    api.routes.set(OF_ACCOUNT, BOTH)
    await click(buttonIn(section(CARD), tr.retry))
    expect(rows()).toHaveLength(2)
  })
})

describe('renaming', () => {
  it('starts from the name it has, and shows the new one', async () => {
    const api = await open({ [RENAME]: ok({ template: accountTemplate() }) })
    await click(buttonIn(first(), tr.template_rename))
    const field = input(tr.template_name_label)
    expect(field.value).toBe('Uydurma boru düzeni')
    expect(document.activeElement).toBe(field)
    type(field, 'Yeni ad')
    api.routes.set(OF_ACCOUNT, ok({ templates: [accountTemplate({ name: 'Yeni ad' })] }))
    await click(buttonIn(openDialog(), tr.template_rename))
    expect(bodies(api, RENAME)).toEqual([{ name: 'Yeni ad' }])
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.template_renamed)
    expect(first().textContent).toContain('Yeni ad')
  })

  it.each([
    ['template_name_taken', tr.error_template_name_taken],
    ['template_gone', tr.error_template_gone],
  ])('says in the window that it was refused: %s', async (code, text) => {
    await open({ [RENAME]: fail(409, code) })
    await click(buttonIn(first(), tr.template_rename))
    type(input(tr.template_name_label), 'Küçük iş düzeni')
    await click(buttonIn(openDialog(), tr.template_rename))
    expect(openDialog().textContent).toContain(text)
    expect(input(tr.template_name_label).value).toBe('Küçük iş düzeni')
  })
})

describe('removing', () => {
  it('asks first, and nothing goes when the answer is no', async () => {
    const api = await open()
    await click(buttonIn(first(), tr.template_remove))
    expect(openDialog().querySelector('h2')?.textContent).toBe(
      '“Uydurma boru düzeni” kaldırılsın mı?',
    )
    expect(openDialog().textContent).toContain(tr.template_remove_text)
    expect(focusedText()).toBe(tr.cancel)
    await click(buttonIn(openDialog(), tr.cancel))
    expect(dialog()).toBeNull()
    expect(api.calledWith(REMOVE)).toHaveLength(0)
  })

  it('takes the row away, says so and moves the focus to the heading', async () => {
    const api = await open({ [REMOVE]: ok({}) })
    await click(buttonIn(first(), tr.template_remove))
    api.routes.set(OF_ACCOUNT, ok({ templates: [secondTemplate] }))
    await click(buttonIn(openDialog(), tr.template_remove))
    expect(rows()).toHaveLength(1)
    expect(said()).toBe(tr.template_removed)
    expect(focusedText()).toBe(CARD)
  })

  it('says at the top of the page that it did not go', async () => {
    await open({ [REMOVE]: fail(503, 'service_busy') })
    await click(buttonIn(first(), tr.template_remove))
    await click(buttonIn(openDialog(), tr.template_remove))
    expect(dialog()).toBeNull()
    expect(focusedAlertText()).toBe(tr.error_service_busy)
    expect(rows()).toHaveLength(2)
  })
})
