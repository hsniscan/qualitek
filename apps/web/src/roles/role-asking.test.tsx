import { LEAD_ROLE } from '../test/roles-fixtures.ts'
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { buttonIn, dialog, openDialog, said } from '../people/test-support.ts'
import {
  alertText,
  button,
  click,
  fail,
  focusedAlertText,
  gate,
  input,
  networkDown,
  ok,
  type,
  setupDom,
} from '../test/harness.tsx'
import {
  appliedAnswer,
  CHECKER_ROLE,
  CREW_ROLE,
  effectAnswer,
  lastChange,
  projectRoles,
  VERSION_2,
} from '../test/roles-fixtures.ts'
import {
  box,
  CHANGE,
  inTurn,
  item,
  openRole,
  openRoles,
  panel,
  press,
  ROLES,
  sent,
  agree,
  closeFiles,
  save,
  withoutFiles,
  words,
} from './test-support.ts'

// What can come between a change and its answer: a busy server, second thoughts, other people.

const tr = messages.tr
setupDom()
const lead = LEAD_ROLE

describe('a busy server', () => {
  const busy = fail(503, 'service_busy')

  it('says so and asks the same again at the press of a button; nothing entered is lost', async () => {
    const api = await openRoles({ routes: { [CHANGE]: inTurn(busy, busy, ok(effectAnswer())) } })
    await closeFiles()
    await press(save)
    expect(alertText()).toContain(tr.error_service_busy)
    expect(item('Denetçi').textContent).toContain(tr.roles_tag_unsaved)
    await click(button(tr.retry))
    await click(button(tr.retry))
    expect(openDialog().querySelector('h2')?.textContent).toContain('Denetçi')
    expect(new Set(sent(api).map(({ change }) => JSON.stringify(change))).size).toBe(1)
    expect(alertText()).toBe('')
  })

  it('leaves the summary open when it does not take the agreement', async () => {
    const api = await openRoles({
      routes: { [CHANGE]: inTurn(ok(effectAnswer()), busy, ok(appliedAnswer(), 201)) },
    })
    await closeFiles()
    await press(save)
    await agree()
    expect(words()).toContain(tr.error_service_busy)
    await agree()
    expect(sent(api)[2]).toEqual(sent(api)[1])
    expect(said()).toBe(tr.roles_saved)
  })

  it('has nothing to ask again for a refusal, or once something else is done', async () => {
    await openRoles({ routes: { [CHANGE]: inTurn(busy, fail(409, 'no_admin_role')) } })
    await closeFiles()
    await press(save)
    await click(box('Depo'))
    expect(() => button(tr.retry)).toThrow()
    await press(save)
    expect(alertText()).toBe(tr.error_no_admin_role)
    expect(() => button(tr.retry)).toThrow()
  })
})

describe('while the summary is prepared', () => {
  it('nothing changes: what is saved is what is on the screen', async () => {
    const held = gate()
    const api = await openRoles({
      routes: { [CHANGE]: inTurn(held.handler, ok(appliedAnswer(), 201)) },
    })
    await closeFiles()
    await press(save)
    await click(box(tr.roles_action_create, 'Belge'))
    await click(box(tr.roles_scope_own))
    expect(box(tr.roles_action_create, 'Belge').checked).toBe(true)
    expect(box(tr.roles_scope_own).checked).toBe(false)
    await held.release(ok(effectAnswer()))
    await agree()
    expect(sent(api)[1]?.change).toMatchObject({
      grants: { party_scope: 'all', records: withoutFiles },
    })
  })

  it('the name of a new role does not change either', async () => {
    const held = gate()
    const api = await openRoles({ routes: { [CHANGE]: held.handler } })
    await press(tr.roles_copy)
    type(input(tr.roles_name_label), 'Gece')
    await press(save)
    type(input(tr.roles_name_label), 'Gece denetçisi')
    expect(input(tr.roles_name_label).value).toBe('Gece')
    await held.release(ok(effectAnswer({ role: null, change: 'added' })))
    expect(sent(api)[0]?.change).toMatchObject({ label: { tr: 'Gece' } })
  })

  it('it can be given up: the late answer opens nothing, and the boxes are free again', async () => {
    const held = gate()
    const api = await openRoles({
      routes: { [CHANGE]: inTurn(held.handler, ok(effectAnswer())) },
    })
    await closeFiles()
    await press(save)
    await press(tr.cancel)
    await click(box('Depo'))
    expect(box('Depo').checked).toBe(false)
    await held.release(ok(effectAnswer()))
    expect(dialog()).toBeNull()
    await press(save)
    expect(dialog()).not.toBeNull()
    expect(sent(api)).toHaveLength(2)
  })

  it('going on to another role gives it up', async () => {
    const held = gate()
    await openRoles({ routes: { [CHANGE]: held.handler } })
    await closeFiles()
    await press(save)
    await openRole('Ekip')
    await held.release(ok(effectAnswer()))
    expect(dialog()).toBeNull()
    expect(panel().querySelector('h2')?.textContent).toBe('Ekip')
    expect(item('Denetçi').textContent).toContain(tr.roles_tag_unsaved)
  })
})

it('asks the server only on "save", never for a single box', async () => {
  const api = await openRoles({ routes: { [CHANGE]: ok(effectAnswer()) } })
  await closeFiles()
  await click(box(tr.roles_scope_own))
  await click(box('Depo'))
  expect(sent(api)).toHaveLength(0)
  await press(save)
  await click(buttonIn(openDialog(), tr.cancel))
  await click(box('Depo'))
  await press(save)
  // Another choice is another question, with an id of its own.
  const [first, second] = sent(api)
  expect(second?.confirmed).toBeNull()
  expect(second?.id).not.toBe(first?.id)
})

describe('when something changes meanwhile', () => {
  it('keeps what was entered on top of the newer roles', async () => {
    const newer = projectRoles({
      versionId: VERSION_2,
      roles: [
        lead,
        {
          ...CHECKER_ROLE,
          grants: { ...CHECKER_ROLE.grants, modules: ['area'], party_scope: 'own' },
        },
      ],
    })
    const api = await openRoles({
      routes: {
        [ROLES]: inTurn(ok(projectRoles()), ok(newer)),
        [CHANGE]: inTurn(fail(409, 'definition_changed'), ok(effectAnswer())),
      },
    })
    await closeFiles()
    await press(save)
    expect(focusedAlertText()).toBe(tr.roles_definition_changed)
    expect(box(tr.roles_action_export, 'Belge').checked).toBe(false)
    expect(box('Depo').checked).toBe(false)
    await press(save)
    expect(sent(api)[1]).toMatchObject({
      baseVersionId: VERSION_2,
      change: { grants: { party_scope: 'own', modules: ['area'], records: withoutFiles } },
    })
    expect(sent(api)[1]?.id).not.toBe(sent(api)[0]?.id)
  })

  it('says it when the role itself is gone', async () => {
    await openRoles({
      routes: {
        [ROLES]: inTurn(
          ok(projectRoles()),
          ok(projectRoles({ versionId: VERSION_2, roles: [lead, CREW_ROLE] })),
        ),
        [CHANGE]: fail(409, 'definition_changed'),
      },
    })
    await closeFiles()
    await press(save)
    expect(document.body.textContent).toContain(tr.roles_role_gone)
    await openRole('Şef')
    expect(document.body.textContent).not.toContain(tr.roles_role_gone)
  })

  it('keeps a new role that was being made', async () => {
    await openRoles({ routes: { [CHANGE]: fail(409, 'definition_changed') } })
    await press(tr.roles_copy)
    type(input(tr.roles_name_label), 'Gece')
    await press(save)
    expect(alertText()).toBe(tr.roles_definition_changed)
    expect(input(tr.roles_name_label).value).toBe('Gece')
  })

  it('shows the summary again when other people have the role than were shown', async () => {
    const again = effectAnswer(
      {},
      { seen: 'b'.repeat(64), people: { active: 5, inactive: 0, invitations: 0 } },
    )
    const api = await openRoles({
      routes: {
        [CHANGE]: inTurn(
          ok(effectAnswer()),
          fail(409, 'state_changed'),
          ok(again),
          ok(appliedAnswer(), 201),
        ),
      },
    })
    await closeFiles()
    await press(save)
    await agree()
    expect(words()).toContain(tr.roles_state_changed)
    expect(words()).toContain('5 etkin üye')
    expect(sent(api)).toHaveLength(3)
    await agree()
    expect(sent(api)[3]).toMatchObject({ id: sent(api)[0]?.id, confirmed: 'b'.repeat(64) })
    expect(said()).toBe(tr.roles_saved)
  })
})

describe('an answer that does not come', () => {
  it('leaves the question open, and asks for the same change again', async () => {
    const api = await openRoles({
      routes: {
        [CHANGE]: inTurn(ok(effectAnswer()), networkDown, ok(appliedAnswer(), 200)),
      },
    })
    await closeFiles()
    await press(save)
    await agree()
    expect(words()).toContain(tr.error_network_error)
    await agree()
    expect(sent(api)[2]).toEqual(sent(api)[1])
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.roles_saved)
  })

  it('is no failure when the page shows that the change is there', async () => {
    let id = ''
    await openRoles({
      routes: {
        [ROLES]: (body) =>
          ok(
            id === ''
              ? projectRoles()
              : projectRoles({
                  versionId: VERSION_2,
                  lastChange: lastChange({ id, by: null }),
                }),
          )(body),
        [CHANGE]: inTurn(ok(effectAnswer()), (body) => {
          id = (body as { id: string }).id
          return networkDown(body)
        }),
      },
    })
    await closeFiles()
    await press(save)
    await agree()
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.roles_saved)
  })

  it('of somebody else is no answer to this one', async () => {
    const other = lastChange({ by: { isMe: false, name: 'İkinci Kişi' } })
    const api = await openRoles({
      routes: {
        [ROLES]: inTurn(
          ok(projectRoles()),
          ok(projectRoles({ versionId: VERSION_2, lastChange: other })),
        ),
        [CHANGE]: inTurn(ok(effectAnswer()), networkDown),
      },
    })
    await closeFiles()
    await press(save)
    await agree()
    expect(words()).toContain(tr.error_network_error)
    expect(said()).toBe('')
    expect(item('Denetçi').textContent).toContain(tr.roles_tag_unsaved)
    expect(sent(api)).toHaveLength(2)
  })

  it('two presses send one request', async () => {
    const held = gate()
    const api = await openRoles({ routes: { [CHANGE]: held.handler } })
    await closeFiles()
    const pressed = button(save)
    act(() => {
      pressed.click()
      pressed.click()
    })
    expect(pressed.textContent).toBe(tr.roles_save_pending)
    await held.release(ok(effectAnswer()))
    expect(sent(api)).toHaveLength(1)
  })
})
