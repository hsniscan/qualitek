import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { bodies, buttonIn, openDialog, said } from '../people/test-support.ts'
import {
  account,
  ACCOUNT_A,
  installedAnswer,
  pendingAnswer,
  PROJECT_1,
  projectDetail,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  choose,
  click,
  describedBy,
  fail,
  fakeApi,
  form,
  heading,
  input,
  mountApp,
  networkDown,
  ok,
  select,
  setupDom,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import {
  accountTemplate,
  APPLY,
  OF_ACCOUNT,
  secondTemplate,
  TEMPLATE_1,
  TEMPLATE_2,
} from './test-support.ts'

// "Proje neyle başlasın?" in the new project form and on a project that waits for its setup (decision 0033,
// "Ekranlar" 4 and 5).

const tr = messages.tr
setupDom()
const NEW_PROJECT = `/accounts/${ACCOUNT_A}/projects/new`
const PROJECT = `GET /api/projects/${PROJECT_1}`
const CREATE = `POST /api/accounts/${ACCOUNT_A}/projects`
const INSTALL = `POST /api/projects/${PROJECT_1}/install`
const REVERT = `POST /api/projects/${PROJECT_1}/install/revert`
const ONE = ok({ templates: [accountTemplate()] })
const TWO = ok({ templates: [accountTemplate(), secondTemplate] })
const done = ok({ install: { id: 'x' }, project: { id: PROJECT_1 } }, 201)

async function open(path: string, routes: Readonly<Record<string, Handler>>): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account()],
    }),
    [CREATE]: ok({ project: projectDetail({ setupPending: true }) }, 201),
    [PROJECT]: ok(pendingAnswer()),
    [INSTALL]: done,
    [APPLY]: done,
    [OF_ACCOUNT]: ONE,
    ...routes,
  })
  await mountApp(api, { path })
  return api
}

const radio = (value: 'packages' | 'template'): HTMLInputElement => {
  const found = document.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)
  if (found === null) throw new Error(`no choice "${value}"`)
  return found
}
const hasChoice = (): boolean => document.body.textContent.includes(tr.start_with_heading)
const packageBoxes = (): number => document.querySelectorAll('input[type="checkbox"]').length

/** Sends the form with a template; the project then answers with `project`. */
async function create(api: FakeApi, project: Handler): Promise<void> {
  type(input(tr.project_name_label), 'Yeni Saha')
  await click(radio('template'))
  api.routes.set(PROJECT, project)
  await submit(form())
}

describe('new project', () => {
  it('has nothing new without a template', async () => {
    await open(NEW_PROJECT, { [OF_ACCOUNT]: ok({ templates: [] }) })
    expect(hasChoice()).toBe(false)
    expect(document.querySelectorAll('input[type="radio"]')).toHaveLength(0)
    expect([...document.querySelectorAll('legend')].map((one) => one.textContent)).toEqual([
      tr.packages_heading,
    ])
  })

  it('starts with the packages, and shows the templates in their place', async () => {
    await open(NEW_PROJECT, { [OF_ACCOUNT]: TWO })
    expect(radio('packages').checked).toBe(true)
    expect(describedBy(radio('template'))).toBe(tr.start_with_template_hint)
    expect(packageBoxes()).toBe(3)
    await click(radio('template'))
    expect(packageBoxes()).toBe(0)
    const list = select(tr.template_label)
    expect([...list.options].map(({ text }) => text)).toEqual([
      tr.template_choose,
      'Uydurma boru düzeni',
      'Küçük iş düzeni',
    ])
    choose(list, TEMPLATE_1)
    expect(describedBy(list)).toBe(
      `Uydurma Tesis projesinden, 31 Aralık 2026. Paketler: Zemin, Duvar.${tr.template_chosen_note}`,
    )
  })

  it('asks for one of several, and sends nothing before', async () => {
    const api = await open(NEW_PROJECT, { [OF_ACCOUNT]: TWO })
    await create(api, ok(pendingAnswer()))
    expect(api.calledWith(CREATE)).toHaveLength(0)
    expect(describedBy(select(tr.template_label))).toBe(tr.field_template_required)
    expect(document.activeElement).toBe(select(tr.template_label))
  })

  it('opens the project with the template and says so where it can be undone', async () => {
    const api = await open(NEW_PROJECT, {})
    await create(api, ok(installedAnswer({ fromTemplate: true })))
    expect(bodies(api, APPLY)).toEqual([
      { id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string, templateId: TEMPLATE_1 },
    ])
    expect(api.calledWith(INSTALL)).toHaveLength(0)
    expect(heading()).toBe(tr.settings_heading)
    expect(said()).toBe(tr.template_applied)
  })

  it('goes on with the packages when the templates cannot be read, and reads them again', async () => {
    const api = await open(NEW_PROJECT, { [OF_ACCOUNT]: networkDown })
    expect(alertText()).toBe(tr.templates_unread)
    expect(packageBoxes()).toBe(3)
    expect(button(tr.project_create_submit).disabled).toBe(false)
    api.routes.set(OF_ACCOUNT, ONE)
    await click(button(tr.retry))
    expect(hasChoice()).toBe(true)
  })

  it('goes on with a template when the packages cannot be read', async () => {
    const api = await open(NEW_PROJECT, { 'GET /api/packages': networkDown })
    expect(button(tr.project_create_submit).disabled).toBe(true)
    await create(api, ok(installedAnswer()))
    expect(api.calledWith(APPLY)).toHaveLength(1)
  })
})

describe('a template that was not applied', () => {
  const rejected = (code: string): Handler =>
    fail(422, 'template_rejected', { problems: [{ code }] })

  it.each([
    ['invalid_definition', tr.error_template_rejected],
    ['no_admin_role', tr.template_no_admin_role],
    ['definition_too_large', tr.template_too_large],
  ])('leaves the project waiting and says why: %s', async (code, text) => {
    const api = await open(NEW_PROJECT, { [APPLY]: rejected(code) })
    await create(api, ok(pendingAnswer()))
    expect(heading()).toBe('Deneme Sahası')
    expect(alertText()).toBe(`${tr.template_failed_after_create}${text}`)
    expect(radio('template').checked).toBe(true)
    expect(select(tr.template_label).value).toBe(TEMPLATE_1)
  })

  it('is tried again with the same id, without a second project', async () => {
    const api = await open(NEW_PROJECT, { [APPLY]: networkDown })
    await create(api, ok(pendingAnswer()))
    api.routes.set(APPLY, done)
    api.routes.set(PROJECT, ok(installedAnswer()))
    await click(button(tr.template_apply))
    const [lost, again] = bodies(api, APPLY)
    expect(again).toEqual(lost)
    expect(api.calledWith(CREATE)).toHaveLength(1)
    expect(said()).toBe(tr.template_applied)
  })

  it('stays chosen when the templates cannot be read, and is sent once they are', async () => {
    const api = await open(NEW_PROJECT, { [APPLY]: networkDown })
    api.routes.set(OF_ACCOUNT, networkDown)
    await create(api, ok(pendingAnswer()))
    expect(document.body.textContent).toContain(tr.templates_unread)
    expect(radio('template').checked).toBe(true)
    expect(packageBoxes()).toBe(0)
    expect(button(tr.template_apply).disabled).toBe(true)
    await submit(form())
    expect(api.calledWith(INSTALL)).toHaveLength(0)
    // The packages are there for whoever chooses them, and the way back too.
    await click(radio('packages'))
    expect(packageBoxes()).toBe(3)
    expect(button(tr.install_submit).disabled).toBe(false)
    await click(radio('template'))
    api.routes.set(OF_ACCOUNT, ONE)
    await click(button(tr.retry))
    expect(select(tr.template_label).value).toBe(TEMPLATE_1)
    api.routes.set(APPLY, done)
    await click(button(tr.template_apply))
    const [lost, again] = bodies(api, APPLY)
    expect(again).toEqual(lost)
  })

  it('was applied after all when only its answer was lost', async () => {
    const api = await open(NEW_PROJECT, { [APPLY]: networkDown })
    await create(api, (body) =>
      ok(installedAnswer({ id: (bodies(api, APPLY)[0] ?? {})['id'] as string }))(body),
    )
    expect(heading()).toBe(tr.settings_heading)
    expect(said()).toBe(tr.template_applied)
  })

  it('that was removed meanwhile is not replaced by the one that is left', async () => {
    const api = await open(NEW_PROJECT, { [APPLY]: fail(409, 'template_gone') })
    type(input(tr.project_name_label), 'Yeni Saha')
    await click(radio('template'))
    api.routes.set(OF_ACCOUNT, ok({ templates: [secondTemplate] }))
    await submit(form())
    expect(alertText()).toBe(`${tr.template_failed_after_create}${tr.error_template_gone}`)
    expect(select(tr.template_label).value).toBe('')
  })
})

describe('a project that waits for its setup', () => {
  const PAGE = `/projects/${PROJECT_1}`

  it('has nothing new without a template', async () => {
    await open(PAGE, { [OF_ACCOUNT]: ok({ templates: [] }) })
    expect(hasChoice()).toBe(false)
    expect(button(tr.install_submit).disabled).toBe(false)
  })

  it('starts with the packages for whoever comes later, and takes a template too', async () => {
    const api = await open(PAGE, { [OF_ACCOUNT]: TWO })
    expect(radio('packages').checked).toBe(true)
    await click(radio('template'))
    choose(select(tr.template_label), TEMPLATE_2)
    api.routes.set(PROJECT, ok(installedAnswer()))
    await click(button(tr.template_apply))
    expect(bodies(api, APPLY).map(({ templateId }) => templateId)).toEqual([TEMPLATE_2])
    expect(said()).toBe(tr.template_applied)
  })

  it('reads the templates again when the chosen one is gone', async () => {
    const api = await open(PAGE, { [OF_ACCOUNT]: TWO, [APPLY]: fail(409, 'template_gone') })
    await click(radio('template'))
    choose(select(tr.template_label), TEMPLATE_1)
    api.routes.set(OF_ACCOUNT, ok({ templates: [secondTemplate] }))
    await click(button(tr.template_apply))
    expect(alertText()).toBe(tr.error_template_gone)
    expect(select(tr.template_label).options).toHaveLength(2)
    expect(select(tr.template_label).value).toBe('')
  })

  it('does not choose another one in place of the only one, which was chosen by itself', async () => {
    const api = await open(PAGE, { [APPLY]: fail(409, 'template_gone') })
    await click(radio('template'))
    expect(select(tr.template_label).value).toBe(TEMPLATE_1)
    api.routes.set(OF_ACCOUNT, ok({ templates: [secondTemplate] }))
    await click(button(tr.template_apply))
    expect(alertText()).toBe(tr.error_template_gone)
    expect(select(tr.template_label).value).toBe('')
    await click(button(tr.template_apply))
    expect(api.calledWith(APPLY)).toHaveLength(1)
  })

  it('does not ask for the templates where nothing can be chosen', async () => {
    const answer = pendingAnswer()
    const api = await open(PAGE, {
      [PROJECT]: ok({ ...answer, access: { ...answer.access, accountRole: 'member' } }),
    })
    expect(api.calledWith(OF_ACCOUNT)).toHaveLength(0)
  })
})

describe('undoing', () => {
  it.each([
    [true, tr.template_revert_title, tr.template_revert_text],
    [undefined, tr.revert_confirm_title, tr.revert_confirm_text],
  ])('says what is undone: a template (%s)', async (fromTemplate, title, text) => {
    const api = await open(`/projects/${PROJECT_1}/settings`, {
      [PROJECT]: ok(installedAnswer(fromTemplate === undefined ? {} : { fromTemplate })),
      [REVERT]: ok({ project: { id: PROJECT_1 } }),
    })
    await click(button(tr.revert_open))
    expect(openDialog().querySelector('h2')?.textContent).toBe(title)
    expect(openDialog().textContent).toContain(text)
    await click(buttonIn(openDialog(), tr.revert_open))
    expect(api.calledWith(REVERT)).toHaveLength(1)
  })
})
