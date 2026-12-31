import type { RecordAction } from '../api/role-parts.ts'
import type { ProjectRoles } from '../api/roles-client.ts'

// What the person looking at the page can give (decision 0014, section 12), read from the list the
// server sends of what they cannot. A box they cannot tick stays closed, with the reason beside it.

export const POWERS = ['definition_view', 'definition_edit', 'manage_users', 'ai_spend'] as const
export type Power = (typeof POWERS)[number]

export interface Giveable {
  readonly power: (power: Power) => boolean
  readonly module: (module: string) => boolean
  /** `isOpen`: with the module of the table; without it, only the name shows in linked records. */
  readonly action: (type: string, action: RecordAction, isOpen: boolean) => boolean
  readonly seeing: (type: string, path: string) => boolean
  readonly writing: (type: string, path: string) => boolean
  /** A place in the field's own list of writers. */
  readonly listing: (type: string, path: string) => boolean
}

/** The field whose own list of writers is at the address: /record_types/<type>/fields/<field>/… */
export function fieldOfList(at: string): { readonly type: string; readonly path: string } {
  const [, type = '', field = '', part] = at
    .split('/')
    .filter((name) => name !== '')
    .filter((_name, index) => index === 0 || index % 2 === 1)
  return { type, path: part === undefined ? field : `${field}.${part}` }
}

const key = (...parts: readonly string[]): string => parts.join(' ')

export function giveableOf({ cannotGive }: Pick<ProjectRoles, 'cannotGive'>): Giveable {
  const missing = new Set(
    (cannotGive ?? []).flatMap((right): readonly string[] => {
      switch (right.kind) {
        case 'definition':
          return [key('power', `definition_${right.level}`)]
        case 'manage_users':
        case 'ai_spend':
          return [key('power', right.kind)]
        case 'module':
          return [key('module', right.module)]
        case 'record':
          return [key(right.module ? 'action' : 'linked', right.type, right.action)]
        case 'field':
          return [key('field', right.type, right.action, right.path)]
        case 'list': {
          const { type, path } = fieldOfList(right.at)
          return right.list === 'edit' ? [key('list', type, path)] : []
        }
        case 'later_fields':
          return []
      }
    }),
  )
  const can = (...parts: readonly string[]): boolean => !missing.has(key(...parts))
  return {
    power: (power) => can('power', power),
    module: (module) => can('module', module),
    action: (type, action, isOpen) => can(isOpen ? 'action' : 'linked', type, action),
    seeing: (type, path) => can('field', type, 'read', path),
    writing: (type, path) => can('field', type, 'update', path),
    listing: (type, path) => can('list', type, path),
  }
}
