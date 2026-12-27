/**
 * What the made-up definitions of place-cases.ts are made of: the field `mark` of the joints, and one of each part of a
 * definition that can name it.
 */
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { get } from '@qualitek/definition/json'
import type { RemovalKind } from '../../src/tables/field-places.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import { JOINTS } from './support.ts'

export const MARK = 'mark'
export type Path = readonly (string | number)[]
export const put = (at: Path, set: unknown): FixtureOp => ({ at: [...at], set })
export const label = named('made up')
export const jobs = { module: 'jobs', label }

export const fieldOf = (type: string, more: object = {}): object => ({
  type,
  label: named(type),
  ...more,
})
export const JOINT: Path = ['record_types', 'joint']
export const FIELDS: Path = [...JOINT, 'fields']
export const HAND: Path = ['record_types', 'hand', 'fields']
export const VIEW: Path = ['views', 'joints']

/** The joints with the field among their columns; one of another module is added to the table by it. */
export const withMark = (field: object, ...more: readonly FixtureOp[]): JsonObject => {
  const columns = get(get(JOINTS['views'], 'joints'), 'columns') as readonly unknown[]
  const added = 'module' in field
  return change(
    JOINTS,
    put([...FIELDS, MARK], { label: named('Mark'), ...field }),
    added
      ? put([...VIEW, 'extensions'], [{ module: field.module, fields: [MARK] }])
      : put([...VIEW, 'columns'], [...columns, MARK]),
    ...more,
  )
}

export interface PlaceCase {
  readonly at: string
  readonly kind: RemovalKind
  readonly where: string
  readonly field: object
  readonly ops: readonly FixtureOp[]
}

export const TEXT = { type: 'text' }
export const NUMBER = { type: 'number' }
export const DATE = { type: 'date' }
export const PARTY = { type: 'party' }
export const FLAG = { type: 'boolean' }
export const FILE = { type: 'file' }
export const PLANS = { type: 'link', to: 'plan' }

export const isSet = { field: MARK, is_not: null }
export const count = { ...jobs, record_type: 'joint', count: '*' }
export const metric = (more: object): FixtureOp => put(['metrics', 'made'], more)
export const measured = (more: object): FixtureOp =>
  metric({ ...jobs, record_type: 'joint', ...more })
export const view = (more: object, id = 'made'): FixtureOp =>
  put(['views', id], { ...jobs, ...more })
export const rule = (more: object): FixtureOp =>
  put(['rules'], [{ ...jobs, id: 'made', on: ['manual'], record_type: 'joint', ...more }])
export const doing = (action: object, more: object = {}): FixtureOp =>
  rule({ do: [action], ...more })
export const type = (
  id: string,
  more: { readonly fields: object; readonly party_access?: object },
): FixtureOp =>
  put(['record_types', id], {
    ...{ ...jobs, key: ['no'] },
    ...more,
    fields: { no: fieldOf('text', { required: true }), ...more.fields },
  })
export const template = (more: object): FixtureOp =>
  put(['templates', 'made'], {
    ...{ ...jobs, file: 'made.docx', scope: 'record', record_type: 'joint', output: ['docx'] },
    ...more,
  })
export const source = (more: object): FixtureOp =>
  put(['scene', 'sources'], [{ id: 'made', ...jobs, generator: 'model_file', ...more }])
export const layer = (more: object): FixtureOp =>
  put(['scene', 'layers'], [{ id: 'made', ...jobs, target: 'joint', ...more }])

export const said = (text: string): object => ({ tr: text, en: text })
export const FORM = {
  ...{ type: 'form', record_type: 'joint' },
  sections: [{ label, fields: ['zone', MARK] }],
}
export const DASHBOARD = { type: 'dashboard', parts: [{ kind: 'bar', metric: 'made' }] }
export const QUEUED = put(['workflows', 'made_flow'], {
  ...{ ...jobs, record_type: 'joint', kind: 'inspection', state_field: 'made_state' },
  steps: [{ id: 'open', label, submit_roles: ['writer'] }],
})
export const STATES = {
  ...{ ...jobs, record_type: 'joint', kind: 'status', state_field: 'made_state' },
  ...{ submit_roles: ['writer'], states: ['open', 'closed'] },
}
