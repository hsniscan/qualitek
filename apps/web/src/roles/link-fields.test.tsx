import { describe, expect, it } from 'vitest'
import type { RoleDetails } from '../api/roles-client.ts'
import { format, messages } from '../messages.ts'
import { button, click, describedBy, ok, setupDom, type FakeApi } from '../test/harness.tsx'
import {
  DOC,
  effectAnswer,
  field,
  NOTE,
  projectRoles,
  roleDetails,
} from '../test/roles-fixtures.ts'
import { box, CHANGE, isClosed, openRoles, press, sent, unfold } from './test-support.ts'

const tr = messages.tr
setupDom()

describe('a link to a table the role does not see', () => {
  const about = field('about', 'İlgili not', { kind: 'link', to: 'note' })
  const plain = roleDetails()
  const { doc = [] } = plain.grants.records
  const open = async (over: Partial<RoleDetails['grants']> = {}): Promise<FakeApi> => {
    const role = { ...plain, grants: { ...plain.grants, records: { doc }, ...over } }
    const types = [{ ...DOC, fields: [...DOC.fields, about] }, NOTE]
    const api = await openRoles({
      roles: projectRoles({ roles: [role], types }),
      routes: { [CHANGE]: ok(effectAnswer()) },
    })
    await unfold('Saha: tablolar')
    await unfold('Belge')
    return api
  }
  const linkBox = (): HTMLInputElement => box('İlgili not: değiştirme')
  const words = (
    key: 'roles_field_needs_target' | 'roles_field_target_unseen',
    name: string,
  ): string => format('tr', key, { type: 'Not', box: name })

  it('cannot be changed, and says that the right is there all the same', async () => {
    await open()
    expect([linkBox().checked, isClosed(linkBox())]).toEqual([false, true])
    expect(describedBy(linkBox())).toContain(
      words('roles_field_target_unseen', tr.roles_action_read),
    )
    await click(linkBox())
    expect(() => button(tr.roles_save)).toThrow()
  })

  it('says what comes first where the right is not there', async () => {
    await open({ readonly_fields: { doc: ['about'] } })
    expect(isClosed(linkBox())).toBe(true)
    expect(describedBy(linkBox())).toContain(
      words('roles_field_needs_target', tr.roles_action_read),
    )
  })

  it('names the box of a closed module as it is called there', async () => {
    await open({ modules: ['area'] })
    expect(describedBy(linkBox())).toContain(
      words('roles_field_target_unseen', tr.roles_action_linked),
    )
  })

  it('is ticked as soon as the table is seen, and the right was never touched', async () => {
    const api = await open({ readonly_fields: { doc: ['title'] } })
    await unfold('Depo: tablolar')
    await click(box(tr.roles_action_read, 'Not'))
    expect([linkBox().checked, isClosed(linkBox())]).toEqual([true, false])
    await click(box(tr.roles_action_read, 'Not'))
    expect(linkBox().checked).toBe(false)
    await click(box('Başlık: değiştirme'))
    await press(tr.roles_save)
    // Another change of the same role does not take the hidden right along.
    expect(sent(api)[0]?.change).toMatchObject({ grants: { readonly_fields: {} } })
  })

  it('stays in the list of its writers when something else is saved', async () => {
    const listed = { ...about, writers: 'listed' as const }
    const role = {
      ...plain,
      editableFields: { doc: ['about'] },
      grants: { ...plain.grants, records: { doc } },
    }
    const api = await openRoles({
      roles: projectRoles({ roles: [role], types: [{ ...DOC, fields: [listed] }, NOTE] }),
      routes: { [CHANGE]: ok(effectAnswer()) },
    })
    await unfold('Saha: tablolar')
    await unfold('Belge')
    expect([linkBox().checked, isClosed(linkBox())]).toEqual([false, true])
    await click(box(tr.roles_action_export, 'Belge'))
    await press(tr.roles_save)
    expect(sent(api)[0]?.change).toMatchObject({ editable_fields: { doc: ['about'] } })
  })
})
