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
  flush,
  focusedAlertText,
  gate,
  input,
  networkDown,
  ok,
  select,
  setupDom,
  type,
  type Handler,
} from '../test/harness.tsx'
import {
  appliedAnswer,
  CHANGE_1,
  CHECKER_ROLE,
  CREW_ROLE,
  effectAnswer,
  lastChange,
  LEAD_ROLE,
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
  REVERT,
  ROLES,
  sent,
  unfold,
} from './test-support.ts'

const tr = messages.tr
setupDom()

const save = tr.roles_save
const agree = (): Promise<void> => click(buttonIn(openDialog(), tr.roles_effect_confirm_save))
const words = (): string => openDialog().textContent
const lead = LEAD_ROLE
/** The box for files is taken from the documents. */
async function closeFiles(): Promise<void> {
  await unfold('Saha: tablolar')
  await click(box(tr.roles_action_export, 'Belge'))
}
const withoutFiles = {
  ...CHECKER_ROLE.grants.records,
  doc: ['read', 'create', 'update'],
}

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

describe('another name', () => {
  it('is a change of its own, in every language of the project', async () => {
    const api = await openRoles({
      routes: { [CHANGE]: inTurn(ok(effectAnswer()), ok(appliedAnswer({ action: 'rename' }))) },
    })
    await press(tr.roles_rename)
    type(input(tr.roles_name_label), 'Saha denetçisi')
    await press(save)
    expect(sent(api)[0]?.change).toEqual({
      kind: 'rename',
      role: 'checker_role',
      label: { tr: 'Saha denetçisi', en: 'Denetçi (en)' },
      description: { tr: 'Belgeleri denetler.', en: 'Belgeleri denetler. (en)' },
    })
    expect(words()).toContain('Eski adı “Denetçi”, yeni adı “Saha denetçisi”.')
    await agree()
    expect(said()).toBe(tr.roles_saved)
    expect(() => input(tr.roles_name_label)).toThrow()
  })
})

describe('removing a role', () => {
  const removed = (over: Parameters<typeof effectAnswer>[1] = {}): object =>
    effectAnswer({ change: 'removed', scope: { before: 'all', after: null } }, over)
  const people = { active: 2, inactive: 1, invitations: 3 }

  it('asks where its people go, and shows what happens to everybody', async () => {
    const inUse = { code: 'role_in_use', people: [{ id: 'p', name: 'Birinci Kişi' }] } as const
    const api = await openRoles({
      routes: {
        [ROLES]: inTurn(
          ok(projectRoles()),
          ok(projectRoles({ versionId: VERSION_2, roles: [lead, CREW_ROLE] })),
        ),
        [CHANGE]: inTurn(
          ok(removed({ people, problem: { code: inUse.code, people: [...inUse.people] } })),
          ok(removed({ people })),
          ok(appliedAnswer({ action: 'remove', moved: 2 }), 201),
        ),
      },
    })
    await closeFiles()
    await press(tr.roles_remove)
    const target = select(format('tr', 'roles_effect_move_label', { n: 2 }))
    expect([...target.options].map(({ text }) => text)).toEqual([
      tr.roles_effect_move_choose,
      'Ekip',
      'Onaylayan',
      'Şef',
    ])
    const confirm = buttonIn(openDialog(), tr.roles_remove)
    expect(isClosed(confirm)).toBe(true)
    expect(describedBy(confirm)).toBe(tr.roles_effect_move_first)
    choose(target, 'crew_role')
    await flush()
    expect(sent(api)[1]?.change).toEqual({
      kind: 'remove',
      role: 'checker_role',
      move_to: 'crew_role',
    })
    expect(words()).toContain('Etkin üye: 2. Hepsi “Ekip” rolüne taşınır.')
    expect(words()).toContain('Pasif üye: 1. Rol yalnız çıkarılır.')
    expect(words()).toContain('Açık davet: 3. Geri çekilir.')
    await click(buttonIn(openDialog(), tr.roles_remove))
    expect(sent(api)[2]).toMatchObject({ id: sent(api)[1]?.id, confirmed: SEEN })
    expect(said()).toBe(tr.roles_removed)
    // Its unsaved boxes went with it, and nobody else is said to have removed it.
    expect(document.body.textContent).not.toContain(tr.roles_role_gone)
    expect(panel().querySelector('h2')?.textContent).toBe('Ekip')
  })

  // As the server does it: the word stands for this very request, the target among it.
  const wordFor = (change: object, count: number): string =>
    Buffer.from(JSON.stringify([change, count]))
      .toString('hex')
      .slice(-64)
  const binding =
    (now: { active: number }): Handler =>
    (body) => {
      const { change, confirmed } = body as RoleChangeInput
      const seen = wordFor(change, now.active)
      if (confirmed === null) {
        const asks = !('move_to' in change)
        const problem = asks ? { code: 'role_in_use' as const, people: [] } : null
        return ok(removed({ seen, problem, people: { ...people, active: now.active } }))(body)
      }
      return confirmed === seen
        ? ok(appliedAnswer({ action: 'remove', moved: now.active }), 201)(body)
        : fail(409, 'state_changed')(body)
    }
  const target = (): HTMLSelectElement => {
    const found = openDialog().querySelector('select')
    if (found === null) throw new Error('nothing to choose')
    return found
  }

  it('agrees to the target that was chosen last, never to the summary of another', async () => {
    const api = await openRoles({ routes: { [CHANGE]: binding({ active: 2 }) } })
    await press(tr.roles_remove)
    choose(target(), 'crew_role')
    await flush()
    choose(target(), 'duty_role')
    // Until the new summary is there, there is nothing to agree to.
    expect(isClosed(buttonIn(openDialog(), tr.roles_remove))).toBe(true)
    expect(words()).not.toContain('“Ekip” rolüne')
    await flush()
    expect(words()).toContain('“Onaylayan” rolüne taşınır')
    await click(buttonIn(openDialog(), tr.roles_remove))
    const [, crew, duty, agreed] = sent(api)
    expect(new Set([crew?.id, duty?.id]).size).toBe(2)
    expect(agreed).toMatchObject({ id: duty?.id, change: { move_to: 'duty_role' } })
    expect(sent(api)).toHaveLength(4)
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.roles_removed)
  })

  it('sent with a summary that no longer holds, shows the new one with the same target', async () => {
    const now = { active: 2 }
    const api = await openRoles({ routes: { [CHANGE]: binding(now) } })
    await press(tr.roles_remove)
    choose(target(), 'crew_role')
    await flush()
    now.active = 5
    await click(buttonIn(openDialog(), tr.roles_remove))
    expect(words()).toContain(tr.roles_state_changed)
    expect(target().value).toBe('crew_role')
    expect(words()).toContain('Etkin üye: 5. Hepsi “Ekip” rolüne taşınır.')
    await click(buttonIn(openDialog(), tr.roles_remove))
    expect(sent(api).map(({ confirmed }) => confirmed === null)).toEqual([
      ...[true, true, false],
      ...[true, false],
    ])
    expect(said()).toBe(tr.roles_removed)
  })

  it('offers only roles the person may give', async () => {
    const inUse = { code: 'role_in_use' as const, people: [] }
    await openRoles({
      roles: managerRoles(),
      routes: { [CHANGE]: ok(removed({ people, problem: inUse })) },
    })
    await press(tr.roles_remove)
    const options = [...(openDialog().querySelector('select')?.options ?? [])]
    expect(options.map(({ text }) => text)).not.toContain('Şef')
  })
})

describe('taking the last change back', () => {
  const removal = lastChange({
    action: 'remove',
    role: 'old_role',
    label: { tr: 'Eski rol', en: 'Old role' },
  })

  it('says that the people do not come back, and sends the change it is about', async () => {
    const api = await openRoles({
      roles: projectRoles({ lastChange: removal }),
      routes: {
        [REVERT]: inTurn(
          ok(effectAnswer({ role: 'old_role', change: 'added' })),
          ok(appliedAnswer({ action: 'revert', role: 'old_role' }), 201),
        ),
      },
    })
    await click(button(tr.roles_last_undo))
    expect(words()).toContain(tr.roles_effect_revert_people)
    expect(words()).toContain(tr.roles_effect_once)
    await click(buttonIn(openDialog(), tr.roles_last_undo))
    const [first, second] = sent(api, REVERT)
    expect(first).toMatchObject({ patchId: CHANGE_1, confirmed: null })
    expect(second).toEqual({ ...first, confirmed: SEEN })
    expect(said()).toBe(tr.roles_reverted)
  })

  it('of a role somebody has by now says where to go first', async () => {
    const problem = { code: 'role_in_use' as const, people: [{ id: 'p', name: 'Birinci Kişi' }] }
    await openRoles({
      roles: projectRoles({ lastChange: { ...removal, action: 'create' } }),
      routes: { [REVERT]: ok(effectAnswer({ change: 'removed' }, { problem })) },
    })
    await click(button(tr.roles_last_undo))
    expect(words()).toContain(tr.roles_refusal_in_use_revert)
    expect(words()).toContain('Birinci Kişi')
    expect(openDialog().querySelector('select')).toBeNull()
    expect(words()).not.toContain(tr.roles_effect_revert_people)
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
