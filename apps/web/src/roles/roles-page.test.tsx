import { describe, expect, it } from 'vitest'
import { format, messages } from '../messages.ts'
import { dialog } from '../people/test-support.ts'
import { PROJECT_1, installedAnswer, memberAccess } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  fakeApi,
  heading,
  input,
  link,
  mountApp,
  ok,
  setupDom,
  type,
  user,
} from '../test/harness.tsx'
import {
  DOC,
  field,
  lastChange,
  managerRoles,
  part,
  projectRoles,
  readerRoles,
  roleDetails,
} from '../test/roles-fixtures.ts'
import {
  box,
  IDS,
  isClosed,
  item,
  items,
  openRole,
  openRoles,
  panel,
  ROLES,
  unfold,
} from './test-support.ts'

const tr = messages.tr
const getContainer = setupDom()
const text = (): string => getContainer().textContent

describe('the way to the page', () => {
  const open = async (access: object): Promise<void> => {
    await mountApp(
      fakeApi({
        'GET /api/auth/me': ok({ user }),
        [`GET /api/projects/${PROJECT_1}`]: ok({ ...installedAnswer(), access }),
      }),
      { path: `/projects/${PROJECT_1}` },
    )
  }
  it.each([
    ['edit', true],
    ['view', true],
    ['none', false],
  ] as const)('is in the menu for somebody who may %s: %s', async (definition, there) => {
    const permissions = { definition, manageRoles: false, modules: [], actions: {} }
    await open({ ...memberAccess, permissions })
    expect(link(tr.roles_heading)?.getAttribute('href')).toBe(
      there ? `/projects/${PROJECT_1}/roles` : undefined,
    )
  })
})

describe('the account owner', () => {
  it('sees the roles by name, with their people, and the first one open', async () => {
    await openRoles()
    expect(heading()).toBe(tr.roles_heading)
    expect(items().map((one) => one.textContent.trim().replace(/\s+/g, ' '))).toEqual([
      'Denetçi 2 kişi, 3 açık davet',
      'Ekip 0 kişi',
      'Onaylayan 0 kişi',
      'Şef 1 kişi',
    ])
    expect(item('Denetçi').getAttribute('aria-current')).toBe('true')
    expect(panel().querySelector('h2')?.textContent).toBe('Denetçi')
    expect(panel().textContent).toContain('2 etkin üye, 1 pasif üye, 3 açık davet')
    expect(panel().textContent).toContain('Ana yüklenici')
  })

  it('reads names and never an id, whatever is open', async () => {
    await openRoles()
    for (const name of ['Denetçi', 'Ekip', 'Onaylayan', 'Şef']) {
      await openRole(name)
      await unfold('Saha: tablolar')
      if (name !== 'Ekip') await unfold('Kalem')
      await unfold('Belge')
      expect(text(), name).not.toMatch(IDS)
    }
    expect(text()).toContain('Belge akışı: şu anki hali')
    expect(text()).toContain('Kaydın açılma zamanı')
  })

  it('sees what each table allows, and what the module being closed leaves of it', async () => {
    await openRoles()
    await openRole('Ekip')
    expect(box('Saha').checked).toBe(true)
    expect(box('Depo').checked).toBe(false)
    await unfold('Saha: tablolar')
    expect(box(tr.roles_action_read, 'Belge').checked).toBe(true)
    expect(box(tr.roles_action_create, 'Belge').checked).toBe(false)
    expect(box(tr.roles_action_assign, 'Belge').checked).toBe(false)
    // Only where work can be assigned.
    expect(() => box(tr.roles_action_assign, 'Kalem')).toThrow()
    await unfold('Depo: tablolar')
    expect(box(tr.roles_action_linked, 'Not').checked).toBe(true)
    expect(() => box(tr.roles_action_create, 'Not')).toThrow()
    await unfold('Belge')
    expect(box('Kimlik belgesi: görme').checked).toBe(false)
    expect(isClosed(box('Belge numarası: görme'))).toBe(true)
    expect(describedBy(box('Belge numarası: görme'))).toBe(tr.roles_field_always_seen)
    // It changes nothing in this table: no second column of boxes.
    expect(() => box('Başlık: değiştirme')).toThrow()
  })

  it('cannot remove the only role that changes the roles, nor make it smaller', async () => {
    await openRoles()
    await openRole('Şef')
    expect(isClosed(button(tr.roles_remove))).toBe(true)
    expect(describedBy(button(tr.roles_remove))).toContain(tr.roles_only_admin)
    for (const name of [
      tr.roles_scope_own,
      tr.roles_power_definition_view,
      tr.roles_power_definition_edit,
      tr.roles_power_manage_users,
    ]) {
      expect(isClosed(box(name)), name).toBe(true)
      expect(describedBy(box(name)), name).toContain(tr.roles_only_admin)
    }
    // Spending money is not what keeps the project manageable.
    expect(isClosed(box(tr.roles_power_ai_spend))).toBe(false)
    expect(isClosed(button(tr.roles_rename))).toBe(false)
  })

  it('reads why a role with duties stays, where it is needed, and what it cannot do', async () => {
    await openRoles()
    await openRole('Onaylayan')
    expect(isClosed(button(tr.roles_remove))).toBe(true)
    expect(describedBy(button(tr.roles_remove))).toContain(tr.roles_held)
    const duties = panel().textContent
    expect(duties).toContain(format('tr', 'roles_held_heading', { n: 3 }))
    expect(duties).toContain(`${tr.roles_duty_approve}Belge akışı › İmza`)
    expect(duties).toContain(`${tr.roles_duty_point}Belge akışı › Bakış`)
    expect(duties).toContain(`${tr.roles_cannot_open}Belgeİmza tarihi`)
    await unfold('Saha: tablolar')
    await unfold('Belge')
    const last = box('İmza tarihi: değiştirme')
    expect(isClosed(last)).toBe(true)
    expect(describedBy(last)).toContain(tr.roles_field_last_writer)
  })

  it('knows the only writer of a field inside a group as well', async () => {
    const grade = part('sides.grade', 'Kalite', { writers: 'listed' })
    const sides = field('sides', 'Malzeme', {
      kind: 'group',
      parts: [grade, part('sides.heat', 'Döküm numarası', { writers: 'listed' })],
    })
    const at = '/record_types/doc/field_groups/sides/fields/grade/editable_by'
    const role = roleDetails({
      editableFields: { doc: ['sides.grade', 'sides.heat'] },
      held: [{ kind: 'edit', at, labels: [], reason: 'last_role' }],
    })
    await openRoles({
      roles: projectRoles({ roles: [role], types: [{ ...DOC, fields: [sides] }] }),
    })
    await unfold('Saha: tablolar')
    await unfold('Belge')
    expect(isClosed(box('Malzeme › Kalite: değiştirme'))).toBe(true)
    expect(isClosed(box('Malzeme › Döküm numarası: değiştirme'))).toBe(false)
  })

  it('is told before the first change what it ends, and afterwards what was done last', async () => {
    await openRoles({ roles: projectRoles({ endsInstallUndo: true }) })
    expect(text()).toContain(tr.roles_first_change)
    expect(text()).not.toContain(tr.roles_last_heading)
    await openRoles({
      roles: projectRoles({
        lastChange: lastChange({
          at: '2026-12-22T22:30:00.000Z',
          by: { isMe: false, name: 'İkinci Kişi' },
        }),
      }),
    })
    expect(text()).not.toContain(tr.roles_first_change)
    // The day of the project, not of the server.
    expect(text()).toContain('“Denetçi” rolünün yetkileri değişti. 23 Aralık 2026, İkinci Kişi')
    expect(button(tr.roles_last_undo)).toBeTruthy()
  })

  it('reads that assigned work is still to come', async () => {
    const assigned = roleDetails()
    await openRoles({
      roles: projectRoles({
        roles: [{ ...assigned, grants: { ...assigned.grants, party_scope: 'assigned' } }],
      }),
    })
    expect(text()).toContain(tr.roles_assigned_note)
  })
})

describe('a project manager', () => {
  it('meets locked roles with the reason, and copies them all the same', async () => {
    await openRoles({ roles: managerRoles() })
    expect(item('Şef').textContent).toContain(tr.roles_tag_locked)
    for (const [name, reason] of [
      ['Şef', tr.roles_locked_restricted],
      ['Ekip', tr.roles_locked_own],
    ] as const) {
      await openRole(name)
      expect(panel().textContent).toContain(reason)
      for (const control of [
        button(tr.roles_rename),
        button(tr.roles_remove),
        box(tr.roles_scope_own),
        box('Saha'),
        box(tr.roles_action_export, tr.roles_bulk_heading),
      ]) {
        expect(isClosed(control)).toBe(true)
        expect(describedBy(control)).toContain(reason)
      }
      expect(isClosed(button(tr.roles_copy))).toBe(false)
    }
  })

  it('cannot give what they do not have, but can take it away and give it back', async () => {
    await openRoles({ roles: managerRoles() })
    await openRole('Ekip')
    await openRole('Denetçi')
    expect(isClosed(box(tr.roles_power_manage_users))).toBe(true)
    expect(describedBy(box(tr.roles_power_manage_users))).toBe(tr.roles_powers_owner_only)
    expect(isClosed(box(tr.roles_power_definition_view))).toBe(false)
    expect(isClosed(box('Ekranlar'))).toBe(true)
    expect(describedBy(box('Ekranlar'))).toBe(tr.roles_cannot_give)
    await unfold('Saha: tablolar')
    // The role has it already: it is not given.
    const files = box(tr.roles_action_export, 'Kalem')
    expect([files.checked, isClosed(files)]).toEqual([true, false])
    await click(files)
    await click(files)
    expect(files.checked).toBe(true)
  })

  it('finds every box closed that they could not give: an action, seeing, writing', async () => {
    const plain = roleDetails()
    const role = {
      ...plain,
      grants: {
        ...plain.grants,
        records: { ...plain.grants.records, item: ['read' as const] },
        hidden_fields: { doc: ['secret'] },
        readonly_fields: { doc: ['title'] },
      },
    }
    const roles = managerRoles({
      roles: [role],
      cannotGive: [
        { kind: 'record', type: 'item', action: 'export', module: true },
        { kind: 'field', type: 'doc', action: 'read', path: 'secret' },
        { kind: 'field', type: 'doc', action: 'update', path: 'title' },
      ],
    })
    await openRoles({ roles })
    await unfold('Saha: tablolar')
    await unfold('Belge')
    for (const closed of [
      box(tr.roles_action_export, 'Kalem'),
      box('Kimlik belgesi: görme'),
      box('Başlık: değiştirme'),
    ]) {
      expect([closed.checked, isClosed(closed)]).toEqual([false, true])
      expect(describedBy(closed)).toContain(tr.roles_cannot_give)
      await click(closed)
      expect(closed.checked).toBe(false)
    }
    expect(isClosed(box(tr.roles_action_create, 'Kalem'))).toBe(false)
  })

  it('can give the name in linked records where only the open table is not theirs', async () => {
    const right = { kind: 'record', type: 'note', action: 'read' } as const
    const plain = roleDetails()
    const { doc = [] } = plain.grants.records
    const role = { ...plain, grants: { ...plain.grants, modules: ['area'], records: { doc } } }
    const linked = async (...modules: readonly boolean[]): Promise<HTMLInputElement> => {
      const cannotGive = modules.map((module) => ({ ...right, module }))
      await openRoles({ roles: managerRoles({ roles: [role], cannotGive }) })
      await unfold('Depo: tablolar')
      return box(tr.roles_action_linked, 'Not')
    }
    expect(isClosed(await linked(true))).toBe(false)
  })
})

describe('a change only the account owner can take back', () => {
  it('keeps its button, closed and with the reason', async () => {
    const last = { canRevert: false, by: { isMe: true, name: null } }
    const show = (ownerOnlyUndo: boolean): Promise<unknown> =>
      openRoles({ roles: managerRoles({ lastChange: lastChange({ ...last, ownerOnlyUndo }) }) })
    await show(false)
    expect(() => button(tr.roles_last_undo)).toThrow()
    expect(text()).not.toContain(tr.roles_last_owner_only)
    await show(true)
    const undo = button(tr.roles_last_undo)
    expect(isClosed(undo)).toBe(true)
    expect(describedBy(undo)).toContain(tr.roles_last_owner_only)
    await click(undo)
    expect(dialog()).toBeNull()
  })
})

describe('somebody who only reads', () => {
  it('sees everything closed, without people and without buttons', async () => {
    await openRoles({ roles: readerRoles() })
    expect(text()).toContain(tr.roles_view_only)
    expect(text()).not.toContain('kişi,')
    expect(items().every((one) => !one.textContent.includes(tr.roles_tag_locked))).toBe(true)
    for (const name of [tr.roles_new, tr.roles_copy, tr.roles_rename, tr.roles_remove]) {
      expect(() => button(name), name).toThrow()
    }
    const all = [...panel().querySelectorAll('input')].filter(({ type: kind }) => kind !== 'search')
    expect(all.length).toBeGreaterThan(10)
    for (const one of all) {
      expect(isClosed(one)).toBe(true)
      expect(describedBy(one)).toContain(tr.roles_view_only)
    }
    expect(dialog()).toBeNull()
  })

  it('and everybody in a project older than the rules, who is told what helps', async () => {
    const roles = projectRoles({
      ...{ outdated: true, endsInstallUndo: true, lastChange: lastChange({ canRevert: false }) },
    })
    await openRoles({ roles })
    expect(text()).toContain(tr.error_definition_outdated)
    for (const name of [tr.roles_new, tr.roles_copy, tr.roles_rename, tr.roles_remove]) {
      expect(isClosed(button(name))).toBe(true)
      expect(describedBy(button(name))).toContain(tr.error_definition_outdated)
    }
    expect(isClosed(box(tr.roles_scope_own))).toBe(true)
    // undoing the installation is not offered: a project with records cannot
    expect(text()).not.toContain(tr.roles_first_change)
    expect(text()).not.toContain(tr.roles_last_undo)
    await openRoles({ roles: projectRoles() })
    expect(text()).not.toContain(tr.error_definition_outdated)
  })

  it('and everybody in an archived project', async () => {
    await openRoles({ roles: projectRoles({ projectStatus: 'archived' }) })
    expect(text()).toContain(tr.roles_project_archived)
    for (const name of [tr.roles_new, tr.roles_copy, tr.roles_rename]) {
      expect(isClosed(button(name)), name).toBe(true)
      expect(describedBy(button(name))).toContain(tr.roles_project_archived)
    }
  })
})

describe('searching', () => {
  it('opens what matches: a field, a table, a module, without dots and hooks', async () => {
    await openRoles()
    const search = input(tr.roles_search_label)
    type(search, 'dokum')
    expect(text()).toContain(format('tr', 'roles_search_found', { n: 1 }))
    expect(box('Malzeme › Döküm numarası: görme').checked).toBe(true)
    expect(() => box('Başlık: görme')).toThrow()
    type(search, 'KALEM')
    expect(box(tr.roles_action_read, 'Kalem').checked).toBe(true)
    type(search, 'saha')
    expect(box(tr.roles_action_read, 'Belge').checked).toBe(true)
    type(search, 'yok böyle bir şey')
    expect(text()).toContain(tr.roles_search_nothing)
    type(search, '')
    expect(() => box(tr.roles_action_read, 'Belge')).toThrow()
  })
})

describe('when the roles cannot be shown', () => {
  it.each([
    ['forbidden', 403, tr.roles_forbidden, false],
    ['setup_pending', 409, tr.error_setup_pending, false],
    ['not_found', 404, tr.project_not_found, false],
    ['internal_error', 500, tr.error_internal_error, true],
  ] as const)('%s says so', async (code, status, words, again) => {
    await openRoles({ routes: { [ROLES]: fail(status, code) } })
    expect(alertText()).toBe(words)
    const retry = [...document.querySelectorAll('button')].some(
      ({ textContent }) => textContent === tr.retry,
    )
    expect(retry).toBe(again)
    expect(heading()).toBe(tr.roles_heading)
  })
})

it('speaks English to somebody who reads English', async () => {
  await openRoles({ locale: 'en' })
  expect(heading()).toBe('Roles')
  expect(item('Denetçi (en)').textContent).toContain('People: 2')
  await unfold('Saha (en): tables')
  await unfold('Belge (en)')
  for (const words of Object.values(tr)) {
    if (/[çğıöşüÇĞİÖŞÜ]/.test(words)) expect(text()).not.toContain(words)
  }
})
