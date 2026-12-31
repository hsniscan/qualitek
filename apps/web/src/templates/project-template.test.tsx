import { describe, expect, it } from 'vitest'
import { section } from '../home/test-support.ts'
import { messages } from '../messages.ts'
import { bodies, buttonIn, dialog, hasButton, openDialog, said } from '../people/test-support.ts'
import {
  access,
  installedAnswer,
  memberAccess,
  pendingAnswer,
  permissions,
  PROJECT_1,
} from '../test/fixtures.ts'
import {
  click,
  describedBy,
  fail,
  fakeApi,
  gate,
  input,
  mountApp,
  networkDown,
  ok,
  setupDom,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { OF_PROJECT, projectTemplate, SAVE } from './test-support.ts'

// "Firma şablonu" in the project settings and the window that saves one (decision 0033, "Ekranlar" 1 and 2).

const tr = messages.tr
setupDom()
const PROJECT = `GET /api/projects/${PROJECT_1}`
const SAVED = ok({ template: projectTemplate() }, 201)
const CARD = tr.template_heading

const hasCard = (): boolean =>
  [...document.querySelectorAll('h2')].some((h2) => h2.textContent === CARD)

async function open(
  answer: unknown = installedAnswer(),
  routes: Readonly<Record<string, Handler>> = {},
  locale: 'tr' | 'en' = 'tr',
): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale } }),
    [PROJECT]: ok(answer),
    [SAVE]: SAVED,
    ...routes,
  })
  await mountApp(api, { path: `/projects/${PROJECT_1}/settings` })
  return api
}

async function openWindow(name = ''): Promise<HTMLInputElement> {
  const opener = buttonIn(section(CARD), tr.template_save_open)
  // As a press does in a browser: the focus comes back here.
  opener.focus()
  await click(opener)
  const field = input(tr.template_name_label)
  if (name !== '') type(field, name)
  return field
}

const inWindow = (name: string): HTMLButtonElement => buttonIn(openDialog(), name)
const alertInWindow = (): string =>
  openDialog().querySelector('[role="alert"]')?.textContent.trim() ?? ''

describe('the card', () => {
  it('stands between the project and its packages, for whoever may change the roles', async () => {
    await open()
    const headings = [...document.querySelectorAll('section h2')].map((h2) => h2.textContent)
    expect(headings).toEqual([CARD, tr.packages_installed_heading])
    expect(section(CARD).textContent).toContain(tr.template_about)
    expect(section(CARD).textContent).toContain(tr.template_about_without)
    expect(section(CARD).textContent).not.toContain(tr.template_about_owner)
  })

  it('tells who is not the owner who starts projects with it', async () => {
    await open({ ...installedAnswer(), access: { ...memberAccess, permissions } })
    expect(section(CARD).textContent).toContain(tr.template_about_owner)
  })

  it.each([
    ['who may see the definition only', { ...permissions, manageRoles: false }],
    ['who manages the people only', { ...memberAccess.permissions }],
  ])('is not there, and nothing is asked, for %s', async (_who, allowed) => {
    const api = await open({
      ...installedAnswer(),
      access: { ...access, accountRole: 'member', permissions: allowed },
    })
    expect(hasCard()).toBe(false)
    expect(api.calledWith(OF_PROJECT)).toHaveLength(0)
  })

  it('is not there while the project waits for its setup', async () => {
    await open(pendingAnswer())
    expect(hasCard()).toBe(false)
  })

  it('of an archived project keeps the list without the button', async () => {
    await open(installedAnswer({}, { status: 'archived' }), {
      [OF_PROJECT]: ok({ templates: [projectTemplate()] }),
    })
    expect(section(CARD).textContent).toContain('Uydurma boru düzeni')
    expect(hasButton(section(CARD), tr.template_save_open)).toBe(false)
  })

  it('names what was saved from here, by whom where that can be said', async () => {
    const other = { ...projectTemplate({ createdBy: null, name: 'Küçük iş' }), id: 'other' }
    await open(installedAnswer(), {
      [OF_PROJECT]: ok({ templates: [projectTemplate(), other] }),
    })
    const rows = [...section(CARD).querySelectorAll('li')].map((li) => li.textContent.trim())
    expect(rows).toEqual([
      'Uydurma boru düzeni 31 Aralık 2026, Senaryo Deneyen',
      'Küçük iş 31 Aralık 2026',
    ])
  })

  it('says nothing of a list that is empty', async () => {
    await open()
    expect(section(CARD).textContent).not.toContain(tr.template_saved_here)
  })

  it('says that the list could not be read, and reads it again', async () => {
    const api = await open(installedAnswer(), { [OF_PROJECT]: networkDown })
    expect(section(CARD).textContent).toContain(tr.templates_unread)
    api.routes.set(OF_PROJECT, ok({ templates: [projectTemplate()] }))
    await click(buttonIn(section(CARD), tr.retry))
    expect(section(CARD).textContent).toContain('Uydurma boru düzeni')
  })

  it('is written in English as well', async () => {
    await open(installedAnswer(), {}, 'en')
    const card = section(messages.en.template_heading)
    expect(card.textContent).toContain(messages.en.template_about)
    await click(buttonIn(card, 'Save as template'))
    expect(openDialog().textContent).toContain(messages.en.template_names_warning)
  })
})

describe('the window', () => {
  it('opens with an empty name that has the focus, and says what goes with it', async () => {
    await open()
    const field = await openWindow()
    expect(field.value).toBe('')
    expect(document.activeElement).toBe(field)
    expect(describedBy(field)).toBe(tr.template_name_hint)
    const { textContent } = openDialog()
    for (const text of [
      `${tr.template_with} ${tr.template_with_list}`,
      `${tr.template_without} ${tr.template_without_list}`,
      tr.template_names_warning,
    ]) {
      expect(textContent).toContain(text)
    }
  })

  it('saves with Enter, closes, says so and shows it in the list', async () => {
    const api = await open()
    const field = await openWindow('Uydurma boru düzeni')
    api.routes.set(OF_PROJECT, ok({ templates: [projectTemplate()] }))
    await submit(field.form)
    expect(bodies(api, SAVE)).toEqual([
      { id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string, name: 'Uydurma boru düzeni' },
    ])
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.template_saved)
    expect(section(CARD).querySelectorAll('li')).toHaveLength(1)
    expect(document.activeElement).toBe(buttonIn(section(CARD), tr.template_save_open))
  })

  it('sends nothing without a name', async () => {
    const api = await open()
    const field = await openWindow()
    await click(inWindow(tr.template_save))
    expect(api.calledWith(SAVE)).toHaveLength(0)
    expect(describedBy(field)).toContain(tr.field_name_required)
    expect(document.activeElement).toBe(field)
  })

  it('says under the name that it is taken, and keeps what was written', async () => {
    await open(installedAnswer(), { [SAVE]: fail(409, 'template_name_taken') })
    const field = await openWindow('Uydurma boru düzeni')
    await click(inWindow(tr.template_save))
    expect(describedBy(field)).toContain(tr.error_template_name_taken)
    expect(field.value).toBe('Uydurma boru düzeni')
    expect(document.activeElement).toBe(field)
  })

  const rejected = (code: string): Handler =>
    fail(422, 'template_rejected', { problems: [{ code }] })
  it.each([
    ['full', fail(409, 'template_limit_reached'), tr.error_template_limit_reached],
    ['full for good', fail(409, 'template_total_reached'), tr.error_template_total_reached],
    ['not valid', rejected('invalid_definition'), tr.error_template_rejected],
    ['nobody to manage it', rejected('no_admin_role'), tr.template_no_admin_role],
    ['too large', rejected('definition_too_large'), tr.template_too_large],
  ])('says in the window why it was refused: %s', async (_name, answer, text) => {
    await open(installedAnswer(), { [SAVE]: answer })
    const field = await openWindow('Uydurma')
    await click(inWindow(tr.template_save))
    expect(alertInWindow()).toBe(text)
    expect(document.activeElement?.textContent).toBe(text)
    expect(field.value).toBe('Uydurma')
  })

  it('sends one request for two presses', async () => {
    const held = gate()
    const api = await open(installedAnswer(), { [SAVE]: held.handler })
    await openWindow('Uydurma')
    const button = inWindow(tr.template_save)
    await click(button)
    await click(button)
    expect(button.textContent).toBe(tr.template_saving)
    expect(api.calledWith(SAVE)).toHaveLength(1)
    await held.release(SAVED)
    expect(dialog()).toBeNull()
  })

  it('repeats the same template after a lost answer, also from a window opened anew', async () => {
    const api = await open(installedAnswer(), { [SAVE]: networkDown })
    await openWindow('Uydurma')
    await click(inWindow(tr.template_save))
    await click(inWindow(tr.cancel))
    api.routes.set(SAVE, SAVED)
    await openWindow('Uydurma')
    await click(inWindow(tr.template_save))
    await openWindow('Uydurma')
    await click(inWindow(tr.template_save))
    const [lost, again, next] = bodies(api, SAVE).map(({ id }) => id)
    expect(again).toBe(lost)
    expect(next).not.toBe(lost)
  })

  it('was saved after all when only its answer was lost', async () => {
    const api = await open(installedAnswer(), { [SAVE]: networkDown })
    await openWindow('Uydurma')
    api.routes.set(OF_PROJECT, (body) =>
      ok({
        templates: [
          { ...projectTemplate({ name: 'Uydurma' }), id: (bodies(api, SAVE)[0] ?? {})['id'] },
        ],
      })(body),
    )
    await click(inWindow(tr.template_save))
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.template_saved)
    // The next one is another template, even with the same name.
    await openWindow('Uydurma')
    await click(inWindow(tr.template_save))
    const [first, second] = bodies(api, SAVE).map(({ id }) => id)
    expect(second).not.toBe(first)
  })

  it.each([
    ['the list has another one only', ok({ templates: [projectTemplate()] })],
    ['the list cannot be read either', networkDown],
  ])('keeps the error and the id after a lost answer when %s', async (_name, list) => {
    const api = await open(installedAnswer(), { [SAVE]: networkDown })
    const field = await openWindow('Uydurma')
    api.routes.set(OF_PROJECT, list)
    await click(inWindow(tr.template_save))
    expect(alertInWindow()).toBe(tr.error_network_error)
    expect(field.value).toBe('Uydurma')
    await click(inWindow(tr.template_save))
    const [lost, again] = bodies(api, SAVE)
    expect(again).toEqual(lost)
  })

  it.each([
    ['tr', 409, 'project_archived', 'Arşivlenmiş projeden şablon kaydedilemez.'],
    ['en', 409, 'project_archived', 'A template cannot be saved from an archived project.'],
    [
      'tr',
      404,
      'not_found',
      'Bu projeye artık ulaşılamıyor. Proje silinmiş ya da yetkiniz kaldırılmış olabilir.',
    ],
    [
      'en',
      404,
      'not_found',
      'This project can no longer be reached. It may have been deleted, or your access removed.',
    ],
  ] as const)('speaks of saving, not of packages: %s %i %s', async (locale, status, code, text) => {
    await open(installedAnswer(), { [SAVE]: fail(status, code) }, locale)
    const texts = messages[locale]
    await click(buttonIn(section(texts.template_heading), texts.template_save_open))
    type(input(texts.template_name_label), 'Uydurma')
    await click(inWindow(texts.template_save))
    expect(alertInWindow()).toBe(text)
  })
})
