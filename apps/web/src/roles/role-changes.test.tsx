import { LEAD_ROLE } from '../test/roles-fixtures.ts'
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { RoleDuty, RoleRight } from '../api/role-parts.ts'
import type { RoleChangeInput } from '../api/roles-client.ts'
import { format, messages } from '../messages.ts'
import { buttonIn, dialog, focusedText, openDialog, said } from '../people/test-support.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  input,
  ok,
  select,
  type,
  setupDom,
} from '../test/harness.tsx'
import {
  appliedAnswer,
  CHECKER_ROLE,
  effectAnswer,
  managerRoles,
  projectRoles,
  roleDetails,
  SEEN,
  VERSION_1,
  VERSION_2,
} from '../test/roles-fixtures.ts'
import {
  box,
  CHANGE,
  choose,
  IDS,
  inTurn,
  isClosed,
  item,
  openRole,
  openRoles,
  panel,
  press,
  ROLES,
  sent,
  unfold,
  agree,
  closeFiles,
  save,
  withoutFiles,
  words,
} from './test-support.ts'

// Boxes, the summary before they are saved, and a role that is made.

const tr = messages.tr
setupDom()
const lead = LEAD_ROLE

describe('changing boxes', () => {
  it('collects them, shows what they do, and saves them as one change', async () => {
    const after = projectRoles({ versionId: VERSION_2 })
    const lost = [{ kind: 'record', type: 'doc', action: 'export', module: true }] as const
    const api = await openRoles({
      routes: {
        [ROLES]: inTurn(ok(projectRoles()), ok(after)),
        [CHANGE]: inTurn(
          ok(
            effectAnswer(
              { lost: [...lost] },
              { people: { active: 2, inactive: 1, invitations: 3 } },
            ),
          ),
          ok(appliedAnswer(), 201),
        ),
      },
    })
    expect(() => button(save)).toThrow()
    await closeFiles()
    await click(box(tr.roles_scope_own))
    expect(item('Denetçi').textContent).toContain(tr.roles_tag_unsaved)
    expect(sent(api)).toHaveLength(0)

    await press(save)
    const [first] = sent(api)
    expect(first).toMatchObject({
      baseVersionId: VERSION_1,
      confirmed: null,
      change: {
        kind: 'grants',
        role: 'checker_role',
        grants: { party_scope: 'own', records: withoutFiles },
        editable_fields: { doc: ['signed_on'] },
      },
    })
    expect(words()).toContain(`${tr.roles_effect_lost}${tr.roles_action_export}Belge`)
    expect(words()).toContain('2 etkin üye ve 1 pasif üye')
    expect(words()).not.toMatch(IDS)

    await agree()
    expect(sent(api)).toHaveLength(2)
    expect(sent(api)[1]).toEqual({ ...first, confirmed: SEEN })
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.roles_saved)
    expect(focusedText()).toBe('Denetçi')
    expect(() => button(save)).toThrow()
  })

  it('writes nothing when the summary is turned down, and keeps the boxes', async () => {
    const api = await openRoles({ routes: { [CHANGE]: ok(effectAnswer()) } })
    await closeFiles()
    act(() => {
      button(save).focus()
    })
    await press(save)
    expect(focusedText()).toBe(tr.cancel)
    await click(buttonIn(openDialog(), tr.cancel))
    expect(dialog()).toBeNull()
    expect(sent(api)).toHaveLength(1)
    expect(box(tr.roles_action_export, 'Belge').checked).toBe(false)
    expect(focusedText()).toBe(save)
    await press(tr.roles_discard)
    expect(box(tr.roles_action_export, 'Belge').checked).toBe(true)
    expect(() => button(save)).toThrow()
  })

  it('waits for each role on its own while others are looked at', async () => {
    await openRoles()
    await closeFiles()
    await openRole('Ekip')
    expect(() => button(save)).toThrow()
    await openRole('Denetçi')
    expect(button(save)).toBeTruthy()
    await unfold('Saha: tablolar')
    await click(box(tr.roles_action_export, 'Belge'))
    // Back as it was: nothing to save.
    expect(() => button(save)).toThrow()
    expect(item('Denetçi').textContent).not.toContain(tr.roles_tag_unsaved)
  })

  it('one press takes an action from every table, those of closed modules too', async () => {
    const api = await openRoles({ routes: { [CHANGE]: ok(effectAnswer()) } })
    await openRole('Ekip')
    await openRole('Denetçi')
    const files = box(tr.roles_action_export, tr.roles_bulk_heading)
    expect(files.indeterminate).toBe(true)
    await click(files)
    expect(files.indeterminate || files.checked).toBe(false)
    await press(save)
    expect(sent(api)[0]?.change).toMatchObject({
      grants: { records: { ...withoutFiles, item: ['read'], note: ['read'] } },
    })
  })

  it('nothing comes back with a module that is opened later', async () => {
    const api = await openRoles({ routes: { [CHANGE]: ok(effectAnswer()) } })
    await click(box('Saha'))
    await click(box(tr.roles_action_export, tr.roles_bulk_heading))
    // Nothing that is shown has it: the box was off and turns on; the next press takes it from all.
    await click(box(tr.roles_action_export, tr.roles_bulk_heading))
    await press(save)
    expect(sent(api)[0]?.change).toMatchObject({
      grants: { modules: ['store'], records: { ...withoutFiles, item: ['read'], note: ['read'] } },
    })
  })

  it('a closed box does nothing, whatever presses it', async () => {
    await openRoles({ roles: managerRoles() })
    await openRole('Şef')
    for (const name of ['Saha', tr.roles_scope_own, tr.roles_power_ai_spend]) {
      const before = box(name).checked
      await click(box(name))
      expect(box(name).checked, name).toBe(before)
    }
    expect(() => button(save)).toThrow()
    await openRole('Denetçi')
    await click(box('Ekranlar'))
    expect(box('Ekranlar').checked).toBe(false)
    expect(() => button(save)).toThrow()
  })

  it('the box of a field with its own writers shows what is saved', async () => {
    const api = await openRoles({ routes: { [CHANGE]: ok(effectAnswer()) } })
    await unfold('Saha: tablolar')
    await unfold('Belge')
    const signed = (): HTMLInputElement => box('İmza tarihi: değiştirme')
    expect(signed().checked).toBe(true)
    await click(box(tr.roles_action_update, 'Belge'))
    expect([signed().checked, isClosed(signed())]).toEqual([false, true])
    expect(describedBy(signed())).toContain(tr.roles_field_needs_update)
    await click(signed())
    await press(save)
    expect(sent(api)[0]?.change).toHaveProperty('editable_fields', {})
    await click(buttonIn(openDialog(), tr.cancel))
    await click(box(tr.roles_action_update, 'Belge'))
    expect(signed().checked).toBe(true)
  })

  it('hides a field and closes another for writing', async () => {
    const api = await openRoles({ routes: { [CHANGE]: ok(effectAnswer()) } })
    await unfold('Saha: tablolar')
    await unfold('Belge')
    await click(box('Malzeme › Kalite: görme'))
    expect(box('Malzeme: görme').indeterminate).toBe(true)
    await click(box('Başlık: değiştirme'))
    await click(box('İmza tarihi: değiştirme'))
    expect(panel().textContent).toContain(format('tr', 'roles_fields_hidden', { n: 1 }))
    expect(panel().textContent).toContain(format('tr', 'roles_fields_read_only', { n: 1 }))
    await press(save)
    expect(sent(api)[0]?.change).toMatchObject({
      grants: { hidden_fields: { doc: ['sides.grade'] }, readonly_fields: { doc: ['title'] } },
    })
    expect(sent(api)[0]?.change).toHaveProperty('editable_fields', {})
  })

  it('says that nothing is left to save when somebody else has done the same', async () => {
    await openRoles({ routes: { [CHANGE]: ok({ result: 'unchanged' }) } })
    await closeFiles()
    await press(save)
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.roles_unchanged)
    // The sentence is at the top of the page: the focus takes the eye there.
    expect(focusedText()).toBe('Denetçi')
    expect(() => button(save)).toThrow()
  })
})

describe('the summary', () => {
  const show = async (...answer: Parameters<typeof effectAnswer>): Promise<string> => {
    await openRoles({
      roles: projectRoles({ endsInstallUndo: true }),
      routes: { [CHANGE]: ok(effectAnswer(...answer)) },
    })
    await closeFiles()
    await press(save)
    return words()
  }

  it('says what a wider reach opens, and what the first change ends', async () => {
    const all = await show({
      scope: { before: 'own', after: 'all' },
      wider: true,
      opensHidden: { doc: ['secret'] },
      cannotOpen: { doc: ['signed_on'] },
      emptied: [{ kind: 'notify', at: '/x', labels: [{ tr: 'Günlük özet', en: 'Digest' }] }],
      filled: [{ kind: 'edit', at: '/y', labels: [{ tr: 'Ağırlık', en: 'Weight' }] }],
    })
    expect(all).toContain('Gördüğü kayıtlar: önce “Yalnız kendi firması”, sonra “Bütün firmalar”.')
    expect(all).toContain('Belge: artık bütün firmalarınkini göreceği alanlarKimlik belgesi')
    expect(all).toContain(`${tr.roles_effect_cannot_open}Belgeİmza tarihi`)
    expect(all).toContain(`${tr.roles_effect_emptied}${tr.roles_duty_notify}Günlük özet`)
    expect(all).toContain(`${tr.roles_effect_filled}${tr.roles_duty_edit}Ağırlık`)
    expect(all).toContain(tr.roles_effect_warning_undo)
    expect(all).not.toMatch(IDS)
  })

  it('says of a field opened in the same reach that it is new', async () => {
    const all = await show({ opensHidden: { doc: ['secret'] } })
    expect(all).toContain('Belge: yeni açılan gizli alanlarKimlik belgesi')
    expect(all).not.toContain('artık bütün firmalarınkini')
  })

  it('warns that assigned work is still to come', async () => {
    expect(await show({ scope: { before: 'all', after: 'assigned' } })).toContain(
      tr.roles_assigned_note,
    )
  })

  it.each([true, false])('says before saving who can undo it: %s', async (ownerOnlyUndo) => {
    const all = await show({}, { ownerOnlyUndo })
    expect(all.includes(tr.roles_effect_owner_only)).toBe(ownerOnlyUndo)
  })

  it('cannot be agreed to while something is in the way', async () => {
    const people = [{ id: 'p', name: 'İkinci Kişi' }]
    const all = await show({}, { problem: { code: 'person_removed', people } })
    expect(all).toContain(tr.roles_person_removed)
    expect(all).toContain('İkinci Kişi')
    expect(all).toContain(tr.roles_refusal_maybe_more)
    const confirm = buttonIn(openDialog(), tr.roles_effect_confirm_save)
    expect(isClosed(confirm)).toBe(true)
    expect(describedBy(confirm)).toContain(tr.roles_person_removed)
    await click(confirm)
    expect(dialog()).not.toBeNull()
  })
})

describe('a new role', () => {
  const NAME = 'Gece denetçisi'
  const made = roleDetails({ id: 'new_role', label: { tr: NAME, en: NAME }, package: null })
  const added = effectAnswer({ role: null, change: 'added', scope: { before: null, after: 'all' } })

  it('copied as it is, is a copy; opened and named with the keyboard at the name', async () => {
    const api = await openRoles({ routes: { [CHANGE]: ok(added) } })
    await press(tr.roles_copy)
    expect(document.activeElement).toBe(input(tr.roles_name_label))
    await press(save)
    expect(describedBy(input(tr.roles_name_label))).toBe(tr.roles_name_required)
    expect(sent(api)).toHaveLength(0)
    type(input(tr.roles_name_label), NAME)
    await press(save)
    expect(sent(api).map(({ change }) => change)).toEqual([
      {
        kind: 'copy',
        from: 'checker_role',
        label: { tr: NAME, en: NAME },
        description: { tr: '', en: '' },
      },
    ])
    expect(openDialog().querySelector('h2')?.textContent).toBe(`“${NAME}” rolü açılsın mı?`)
  })

  it('copied with a box closed, is saved once and says what only a plain copy would get', async () => {
    const person: RoleRight = {
      kind: 'list',
      list: 'person',
      at: '/z',
      labels: [{ tr: 'Belge' }, { tr: 'Onaylayan kişi' }],
    }
    const duty: RoleDuty = { kind: 'approve', at: '/w', labels: [{ tr: 'İmza' }] }
    const api = await openRoles({
      routes: {
        [ROLES]: inTurn(
          ok(projectRoles()),
          ok(projectRoles({ versionId: VERSION_2, roles: [lead, CHECKER_ROLE, made] })),
        ),
        [CHANGE]: (body) => {
          const { change, confirmed } = body as { change: { kind: string }; confirmed: unknown }
          if (confirmed !== null) {
            return ok(appliedAnswer({ action: 'create', role: 'new_role' }), 201)(body)
          }
          return change.kind === 'copy'
            ? ok(
                effectAnswer({
                  change: 'added',
                  gained: [person],
                  dutiesLeft: [duty],
                }),
              )(body)
            : ok(added)(body)
        },
      },
    })
    await press(tr.roles_copy)
    type(input(tr.roles_name_label), NAME)
    await closeFiles()
    await press(save)
    expect(sent(api).map(({ change }) => change.kind)).toEqual(['create', 'copy'])
    // A second thought costs one question more, not two.
    await click(buttonIn(openDialog(), tr.cancel))
    await press(save)
    expect(sent(api).map(({ change }) => change.kind)).toEqual(['create', 'copy', 'create'])
    expect(sent(api)[0]?.change).toMatchObject({
      grants: { records: withoutFiles },
      party_kind: 'main_contractor',
      open_fields: { doc: ['secret'] },
    })
    expect(words()).toContain(`${tr.roles_effect_person_lists} Belge › Onaylayan kişi`)
    expect(words()).toContain(`${tr.roles_effect_duties_left}${tr.roles_duty_approve}İmza`)
    await agree()
    const [, , asked, last] = sent(api)
    expect(sent(api)).toHaveLength(4)
    expect(last).toEqual({ ...asked, confirmed: SEEN })
    expect(panel().querySelector('h2')?.textContent).toBe(NAME)
    expect(focusedText()).toBe(NAME)
  })

  it('copied while the role it comes from gets wider, gives what its boxes say', async () => {
    const { grants } = CHECKER_ROLE
    const wider = { ...CHECKER_ROLE, grants: { ...grants, manage_users: true } }
    const api = await openRoles({
      routes: {
        [ROLES]: inTurn(
          ok(projectRoles()),
          ok(projectRoles({ versionId: VERSION_2, roles: [lead, wider] })),
        ),
        [CHANGE]: inTurn(fail(409, 'definition_changed'), ok(added)),
      },
    })
    await press(tr.roles_copy)
    type(input(tr.roles_name_label), NAME)
    await press(save)
    expect(alertText()).toBe(tr.roles_definition_changed)
    expect(box(tr.roles_power_manage_users).checked).toBe(false)
    expect(panel().textContent).not.toContain(tr.roles_copy_narrower_hint)
    await press(save)
    const last = sent(api).filter(({ baseVersionId }) => baseVersionId === VERSION_2)
    expect(last[0]?.change).toMatchObject({ kind: 'create', grants: { manage_users: false } })
  })

  it('with changed boxes says what the person could not give', async () => {
    const dropped = [{ kind: 'record', type: 'item', action: 'export', module: true }] as const
    await openRoles({
      roles: managerRoles(),
      routes: {
        [CHANGE]: (body) => {
          const { change } = body as RoleChangeInput
          const isCopy = change.kind === 'copy'
          return ok(isCopy ? effectAnswer({ change: 'added', dropped: [...dropped] }) : added)(body)
        },
      },
    })
    await press(tr.roles_copy)
    type(input(tr.roles_name_label), NAME)
    await closeFiles()
    await press(save)
    expect(words()).toContain(`${tr.roles_effect_dropped}${tr.roles_action_export}Kalem`)
  })

  it('says of a hidden field that the copied role saw it, and who goes on with the duties', async () => {
    const duty: RoleDuty = { kind: 'approve', at: '/w', labels: [{ tr: 'İmza' }] }
    const opens = effectAnswer({
      ...{ role: null, change: 'added', wider: true, scope: { before: null, after: 'all' } },
      ...{ opensHidden: { doc: ['secret'] }, dutiesLeft: [duty] },
    })
    await openRoles({ routes: { [CHANGE]: ok(opens) } })
    await press(tr.roles_copy)
    expect(panel().textContent).toContain(tr.roles_new_unsaved)
    type(input(tr.roles_name_label), NAME)
    await press(save)
    expect(words()).toContain(tr.roles_effect_opens_copied)
    expect(words()).not.toContain(tr.roles_effect_opens_hint)
    expect(words()).toContain(tr.roles_effect_duties_left_hint)
  })

  it('made from nothing asks for whom, and starts without what others do not see', async () => {
    const api = await openRoles({ routes: { [CHANGE]: ok(added) } })
    await click(button(tr.roles_new))
    type(input(tr.roles_name_label), NAME)
    await press(save)
    expect(document.activeElement).toBe(select(tr.roles_party_label))
    expect(sent(api)).toHaveLength(0)
    choose(select(tr.roles_party_label), 'client')
    await click(box('Saha'))
    expect(box(tr.roles_action_read, 'Belge').checked).toBe(true)
    await press(save)
    expect(sent(api)[0]?.change).toMatchObject({
      kind: 'create',
      party_kind: 'client',
      grants: { modules: ['area'], records: { doc: ['read'], item: ['read'] } },
    })
    expect(sent(api)[0]?.change).toHaveProperty('open_fields', {})
    expect(sent(api)).toHaveLength(1)
  })

  it('waits in the list while another role is looked at; no second one is started', async () => {
    await openRoles()
    await press(tr.roles_copy)
    type(input(tr.roles_name_label), NAME)
    await openRole('Ekip')
    expect(isClosed(button(tr.roles_new))).toBe(true)
    expect(describedBy(button(tr.roles_copy))).toContain(tr.roles_new_waiting)
    await openRole(tr.roles_new)
    expect(input(tr.roles_name_label).value).toBe(NAME)
    await press(tr.roles_discard_new)
    expect(panel().querySelector('h2')?.textContent).toBe('Denetçi')
    expect(isClosed(button(tr.roles_new))).toBe(false)
  })

  it('copied by a manager starts without what they cannot give, and says so', async () => {
    await openRoles({ roles: managerRoles() })
    await openRole('Şef')
    await press(tr.roles_copy)
    expect(panel().textContent).toContain(tr.roles_copy_narrower_hint)
    expect(box(tr.roles_power_definition_edit).checked).toBe(false)
    expect(isClosed(box(tr.roles_power_definition_edit))).toBe(true)
  })
})
