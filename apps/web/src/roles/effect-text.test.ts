import { describe, expect, it } from 'vitest'
import type { RoleRight } from '../api/role-parts.ts'
import { translator } from '../messages.ts'
import { projectRoles } from '../test/roles-fixtures.ts'
import { rightLines } from './effect-text.ts'
import { roleNames } from './names.ts'

const t = translator('tr')
const roles = projectRoles()
const wording = { t, roles, names: roleNames(roles, t, 'tr') }
const lines = (...rights: readonly RoleRight[]): readonly string[] =>
  rightLines(rights, wording).map(({ term, items }) => `${term}: ${items.join(', ')}`)

const record = (type: string, action: 'read' | 'export' | 'create', module = true): RoleRight => ({
  kind: 'record',
  type,
  action,
  module,
})
const field = (action: 'read' | 'export' | 'create' | 'update', path: string): RoleRight => ({
  kind: 'field',
  type: 'doc',
  action,
  path,
})

describe('rights in few lines', () => {
  it('puts tables with the same actions together, and all of them in two words', () => {
    expect(lines(record('note', 'read'), record('doc', 'read'), record('doc', 'export'))).toEqual([
      'Görme: Not',
      'Görme, Dışa aktarma: Belge',
    ])
    expect(lines(record('note', 'read'), record('item', 'read'), record('doc', 'read'))).toEqual([
      'Görme: bütün tablolar (3)',
    ])
  })

  it('tells what works from what only stands there', () => {
    expect(lines(record('note', 'read', false), record('doc', 'export', false))).toEqual([
      'Bağlı kayıtta adını görme: Not',
      'Bölümü kapalı olduğu için şimdilik işlemeyen yetki: Belge',
    ])
  })

  it('says of a field once that it is not seen, and leaves out what follows from it', () => {
    expect(
      lines(
        field('read', 'sides'),
        field('read', 'sides.grade'),
        field('export', 'sides.grade'),
        field('update', 'sides.grade'),
        field('create', 'title'),
        { kind: 'later_fields', type: 'doc', action: 'read', within: 'sides' },
        { kind: 'list', list: 'edit', at: '/x', labels: [] },
      ),
    ).toEqual(['Belge: alanı görme: Malzeme', 'Belge: alanı değiştirme: Başlık'])
  })

  it('tells who uploads a value nobody writes by hand: no box and no other line does', () => {
    const upload = (at: string): RoleRight => ({ kind: 'list', list: 'edit', at, labels: [] })
    expect(
      lines(
        { kind: 'record', type: 'doc', action: 'update', module: true },
        upload('/record_types/doc/fields/doc_state/editable_by'),
        upload('/record_types/doc/fields/signed_on/editable_by'),
      ),
    ).toEqual(['Değiştirme: Belge', "Belge: değeri Excel'den yükleme: Belge akışı: şu anki hali"])
  })

  it('names the management of the project first', () => {
    expect(
      lines(
        { kind: 'module', module: 'store' },
        { kind: 'module', module: 'area' },
        { kind: 'manage_users' },
        { kind: 'definition', level: 'edit' },
        { kind: 'list', list: 'person', at: '/x', labels: [{ tr: 'Belge' }, { tr: 'Kişi' }] },
      ),
    ).toEqual([
      'Proje yönetimi: Rolleri değiştirme, Kişileri davet etme ve yönetme',
      'Açık bölümler: Saha, Depo',
      'Kişi olarak seçilme: Belge › Kişi',
    ])
  })

  it('never shows an id for something it does not know', () => {
    expect(lines(record('gone_type', 'read'), field('read', 'gone_field'))).toEqual([
      'Görme: Adsız',
      'Belge: alanı görme: Adsız',
    ])
  })
})
