// The definition of the tests that need roles which really permit something: one module with one
// record type that belongs to a party. Every id is made up (rule 9), and shaped like a real one.
import type { JsonObject } from '@qualitek/definition'
import { fakeEntry } from './packages.ts'

export const SAMPLE_AREA = 'sample_area'
export const SAMPLE_TYPE = 'sample_type'

const label = { tr: 'Örnek', en: 'Sample' }

export const sampleRole = (over: JsonObject = {}): JsonObject => ({
  label: { tr: 'Örnek rol', en: 'Sample role' },
  definition: 'none',
  manage_users: false,
  ai_spend: false,
  party_kind: 'any',
  party_scope: 'all',
  modules: [SAMPLE_AREA],
  records: { [SAMPLE_TYPE]: ['read', 'create'] },
  ...over,
})

/**
 * `sample_lead` makes a manager; `sample_admin` is the role an installation gives. Each reads and
 * opens records, but `sample_client` only reads them.
 */
export const SAMPLE_ROLES: JsonObject = {
  sample_admin: sampleRole({ definition: 'edit', manage_users: true, ai_spend: true }),
  sample_client: sampleRole({ party_kind: 'client', records: { [SAMPLE_TYPE]: ['read'] } }),
  sample_lead: sampleRole({ manage_users: true }),
  sample_viewer: sampleRole({ definition: 'view' }),
  sample_worker: sampleRole({ party_kind: 'subcontractor', party_scope: 'own' }),
}

/**
 * One more role, which changes the definition and manages nobody: to change roles takes both, as
 * `sample_admin` has them.
 */
export const ROLES_WITH_EDITOR: JsonObject = {
  ...SAMPLE_ROLES,
  sample_editor: sampleRole({ definition: 'edit' }),
}

/** The parts of the definition besides the roles. */
export const SAMPLE_PARTS: JsonObject = {
  modules: { [SAMPLE_AREA]: { label, order: 1, menu: [] } },
  record_types: {
    [SAMPLE_TYPE]: {
      label,
      module: SAMPLE_AREA,
      key: ['sample_no'],
      party_field: 'sample_owner',
      fields: {
        sample_no: { type: 'text', label, required: true },
        sample_owner: { type: 'party', label },
      },
    },
  },
}

/** A table in the menu of the one module, and one that is in no menu. */
export const SAMPLE_VIEW = 'sample_table'
export const UNLISTED_VIEW = 'sample_unlisted'
const table = {
  ...{ type: 'grid', module: SAMPLE_AREA, label, record_type: SAMPLE_TYPE },
  columns: ['sample_no', 'sample_owner'],
}
export const withTables = (definition: JsonObject): JsonObject => ({
  ...definition,
  modules: { [SAMPLE_AREA]: { label, order: 1, menu: [SAMPLE_VIEW] } },
  views: { [SAMPLE_VIEW]: { ...table, edit: 'inline' }, [UNLISTED_VIEW]: table },
})

/** A table of rules and the records it is for: a rule fills in their size, and may do so where they stand. */
export const SAMPLE_RULES = 'sample_rule'
export const SAMPLE_RULED = 'sample_ruled'
const field = (type: string, more: JsonObject = {}): JsonObject => ({ type, label, ...more })
const ruled = (key: string, fields: JsonObject): JsonObject => ({
  ...{ label, module: SAMPLE_AREA, key: [key] },
  fields: { [key]: field('text', { required: true }), kind: field('text'), ...fields },
})
export const withRules = (definition: JsonObject): JsonObject => ({
  ...definition,
  record_types: {
    ...(definition['record_types'] as JsonObject),
    [SAMPLE_RULES]: ruled('rule_no', { size: field('number') }),
    [SAMPLE_RULED]: ruled('ruled_no', { size: field('number'), size_rule: field('text') }),
  },
  rules: [
    {
      ...{ id: 'sizes', module: SAMPLE_AREA, label, record_type: SAMPLE_RULED, bulk: true },
      ...{ on: ['create'], lookup: { table: SAMPLE_RULES, match: ['kind'], prefer: 'highest' } },
      do: [{ set: 'size', to: 'lookup.size', row: { size_rule: 'rule_no' } }],
    },
  ],
})

export const sampleDefinition = (roles: JsonObject = SAMPLE_ROLES): JsonObject =>
  fakeEntry(['base'], 1000, roles, SAMPLE_PARTS).definition
