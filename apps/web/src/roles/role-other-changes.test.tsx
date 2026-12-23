import { LEAD_ROLE } from '../test/roles-fixtures.ts'
import { describe, expect, it } from 'vitest'
import type { RoleChangeInput } from '../api/roles-client.ts'
import { format, messages } from '../messages.ts'
import { buttonIn, dialog, openDialog, said } from '../people/test-support.ts'
import {
  button,
  click,
  describedBy,
  fail,
  flush,
  gate,
  input,
  ok,
  select,
  type,
  type FakeApi,
  type Handler,
  setupDom,
} from '../test/harness.tsx'
import {
  appliedAnswer,
  CHANGE_1,
  CREW_ROLE,
  effectAnswer,
  lastChange,
  managerRoles,
  projectRoles,
  SEEN,
  VERSION_2,
} from '../test/roles-fixtures.ts'
import {
  CHANGE,
  choose,
  inTurn,
  isClosed,
  openRoles,
  panel,
  press,
  REVERT,
  ROLES,
  sent,
  agree,
  closeFiles,
  save,
  words,
} from './test-support.ts'

// Another name, taking a role away, taking the last change back.

const tr = messages.tr
setupDom()
const lead = LEAD_ROLE

describe('another name', () => {
  const rename = async (label: string, value: string): Promise<FakeApi> => {
    const api = await openRoles({ routes: { [CHANGE]: ok(effectAnswer()) } })
    await press(tr.roles_rename)
    type(input(label), value)
    await press(save)
    return api
  }

  it('says that the name in the other language stays behind', async () => {
    await rename(tr.roles_name_label, 'Saha denetçisi')
    expect(words()).toContain('İngilizce adı aynı kalır: “Denetçi (en)”.')
    expect(words()).not.toContain(tr.roles_effect_description_changes)
  })

  it('a description that is cleared goes in every language', async () => {
    const api = await rename(tr.roles_description_label, '')
    expect(sent(api)[0]?.change).toMatchObject({ description: { tr: '', en: '' } })
    expect(words()).toContain(tr.roles_effect_description_goes)
    expect(words()).not.toContain('İngilizce adı')
  })

  it('a description in another language alone is asked for in the own one', async () => {
    const api = await openRoles()
    await press(tr.roles_copy)
    type(input(tr.roles_name_label), 'Gece')
    type(input(format('tr', 'roles_description_label_in', { language: 'İngilizce' })), 'Reads.')
    await press(save)
    const own = input(tr.roles_description_label)
    expect(document.activeElement).toBe(own)
    expect(describedBy(own)).toBe(tr.roles_description_first)
    expect(sent(api)).toHaveLength(0)
  })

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

  it('given up while the summary is read again, stays given up', async () => {
    const held = gate()
    const inUse = { code: 'role_in_use' as const, people: [] }
    await openRoles({
      routes: { [CHANGE]: inTurn(ok(removed({ people, problem: inUse })), held.handler) },
    })
    await press(tr.roles_remove)
    choose(target(), 'crew_role')
    await click(buttonIn(openDialog(), tr.cancel))
    expect(dialog()).toBeNull()
    await held.release(ok(removed({ people })))
    expect(dialog()).toBeNull()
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
