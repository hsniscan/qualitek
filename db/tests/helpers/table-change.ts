// Helpers for the tests of a column that is added to a table (0031, decision 0031 §7). Every value is
// made up (rule 9). The document is no valid definition, only one with the parts the function reads;
// the rows are written by writeChange of the role change, as the API writes both with one function.
import type pg from 'pg'
import type { User } from './accounts.ts'
import type { Place } from './install.ts'
import { definitionLock, writeChange } from './role-change.ts'
import type { ChangeForm, ChangeRows, Roles } from './role-change.ts'
import { beginScope } from './install.ts'

/** The functions of 0031 the application role may run, with their identity arguments. */
export const TABLE_CHANGE_FUNCTIONS: Readonly<Record<string, string>> = {
  app_definition_activate_table: 'p_token_hash bytea, p_project_id uuid, p_patch_id uuid',
  app_column_is_written:
    'p_project_id uuid, p_type text, p_field text, p_since timestamp with time zone',
}
/** The private routine of 0031. */
export const TABLE_CHANGE_HELPERS: Readonly<Record<string, string>> = {
  app_table_added_field: 'p_before jsonb, p_after jsonb',
}

/** Those of 0032 (another name for a column); none of them is for the application. */
export const LABEL_HELPERS: Readonly<Record<string, string>> = {
  app_table_label_fits: 'p_label jsonb, p_languages jsonb',
  app_table_renamed_field: 'p_before jsonb, p_after jsonb',
}

/** Those of 0033 (a column that goes into the archive and comes back); none is for the application. */
export const ARCHIVE_HELPERS: Readonly<Record<string, string>> = {
  app_only_lost: 'p_before jsonb, p_after jsonb, p_field text, p_own boolean',
  app_only_lost_extensions: 'p_before jsonb, p_after jsonb, p_field text, p_own boolean',
  app_role_sees_field: 'p_definition jsonb, p_role jsonb, p_type text, p_field text',
  app_table_archived_field: 'p_before jsonb, p_after jsonb',
  app_table_moved_field: 'p_with jsonb, p_without jsonb',
  app_table_restored_field: 'p_before jsonb, p_after jsonb',
}

/** That of 0034 (the order of the columns for everybody); it is not for the application. */
export const LAYOUT_HELPERS: Readonly<Record<string, string>> = {
  app_table_arranged: 'p_before jsonb, p_after jsonb',
}

/** Those of 0036 (how the card of a type is arranged for everybody); none of them is for the application. */
export const CARD_HELPERS: Readonly<Record<string, string>> = {
  app_card_arranged: 'p_before jsonb, p_after jsonb',
  app_card_label_fits: 'p_label jsonb, p_languages jsonb',
}

/** Those of 0040 (the options of a list); the first alone is for the application. */
export const OPTION_FUNCTIONS: Readonly<Record<string, string>> = {
  app_option_is_written: 'p_project_id uuid, p_options text[], p_since timestamp with time zone',
}
export const OPTION_HELPERS: Readonly<Record<string, string>> = {
  app_table_options_edited: 'p_before jsonb, p_after jsonb',
}

/** Those of 0041 (the places of a link); the first alone is for the application. */
export const PLACE_FUNCTIONS: Readonly<Record<string, string>> = {
  app_place_is_written: 'p_project_id uuid, p_type text, p_field text, p_places integer[]',
}
export const PLACE_HELPERS: Readonly<Record<string, string>> = {
  app_place_out: 'p_node jsonb, p_way text[], p_path text',
  app_table_places_edited: 'p_before jsonb, p_after jsonb',
}

type Id = string | null

export async function activateTable(
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: Id,
  patchId: Id,
): Promise<string> {
  const { rows } = await client.query<{ outcome: string }>(
    'select outcome from app_definition_activate_table($1, $2, $3)',
    [token, projectId, patchId],
  )
  const [row] = rows
  if (rows.length !== 1 || row === undefined) throw new Error('not one row')
  return row.outcome
}

export const FIELD = 'field_0123456789ab'
export const TYPE = 'sample_record'
export const TABLE = 'sample_table'

type Part = Readonly<Record<string, unknown>>
/** Loose on purpose: the tests break it in every place. */
export interface Document {
  readonly schema_version: number
  readonly project: Part
  readonly record_types: Readonly<Record<string, Part & { readonly fields: Part }>>
  readonly views: Readonly<Record<string, Part>>
  readonly imports: Readonly<Record<string, Part>>
  readonly roles: Roles
}

export const withTable = (roles: Roles): Document => ({
  schema_version: 1,
  project: { languages: ['tr', 'en'] },
  record_types: {
    [TYPE]: {
      module: 'sample',
      fields: { number: { type: 'text' }, area: { type: 'text' }, note: { type: 'text' } },
      field_groups: { places: { repeat_over: 'sample_places' } },
    },
    other_record: { module: 'sample', fields: { number: { type: 'text' } } },
  },
  views: {
    [TABLE]: {
      ...{ type: 'grid', record_type: TYPE, edit: 'inline' },
      columns: ['number', { group: 'places' }, 'area'],
      filters: ['area'],
    },
    second_table: { type: 'grid', record_type: TYPE, columns: ['number'] },
    other_table: { type: 'grid', record_type: 'other_record', columns: ['number'] },
    sample_form: { type: 'form', record_type: TYPE, columns: ['number'] },
  },
  imports: { sample_import: { record_type: TYPE, approve_roles: ['boss'] } },
  roles,
})

const isInside = (role: Part): boolean =>
  role['party_scope'] === 'all' && role['party_kind'] === 'main_contractor'

const appended = (lists: unknown, field: string): Part => {
  const now = (lists ?? {}) as Readonly<Record<string, readonly string[]>>
  return { ...now, [TYPE]: [...(now[TYPE] ?? []), field] }
}

/** The document with one more column, as planAddColumn of the engine makes it. */
export function withField(
  document: Document,
  def: Part = { type: 'text', label: { tr: 'Boya', en: 'Paint' }, custom: true },
  field = FIELD,
): Document {
  const type = document.record_types[TYPE]
  const table = document.views[TABLE]
  if (type === undefined || table === undefined) throw new Error('no table')
  const roles = Object.fromEntries(
    Object.entries(document.roles).map(([id, value]) => {
      const role = value as Part
      const names = Object.hasOwn(role['visible_fields'] ?? {}, TYPE)
      if (isInside(role) && !names) return [id, role]
      const list = isInside(role) ? 'visible_fields' : 'hidden_fields'
      return [id, { ...role, [list]: appended(role[list], field) }]
    }),
  )
  const filters = (table['filters'] ?? []) as readonly string[]
  return {
    ...document,
    record_types: {
      ...document.record_types,
      [TYPE]: { ...type, fields: { ...type.fields, [field]: def } },
    },
    views: {
      ...document.views,
      [TABLE]: {
        ...table,
        columns: (table['columns'] as readonly unknown[]).toSpliced(1, 0, field),
        filters: [...filters, field],
      },
    },
    roles,
  }
}

/** The document with another name for one of its fields, as planRenameColumn of the engine makes it. */
export function withLabel(
  document: Document,
  label: unknown = { tr: 'Kaplama', en: 'Coating' },
  field = 'note',
): Document {
  const type = document.record_types[TYPE]
  if (type === undefined) throw new Error('no type')
  const named = { ...(type.fields[field] as Part), label }
  return {
    ...document,
    record_types: {
      ...document.record_types,
      [TYPE]: { ...type, fields: { ...type.fields, [field]: named } },
    },
  }
}

/** The table arranged for everybody, as planArrange of the engine writes it. */
export const LAYOUT = { id: '3f9a0c71be24', order: ['area', 'number'], hidden: ['number'] }
export const withLayout = (document: Document, layout: unknown = LAYOUT): Document => ({
  ...document,
  views: { ...document.views, [TABLE]: { ...document.views[TABLE], layout } },
})

/** The card of a type arranged for everybody, as planArrangeCard of the engine writes it. */
export const CARD: Part = {
  tabs: [
    {
      id: 'general',
      boxes: [
        { id: 'box_3f9a0c71be24', label: { tr: 'Yeri', en: 'Location' }, fields: ['number'] },
        { id: 'box_7c6b5a493827', fields: ['group:places'], off: true },
        { id: 'rest', fields: [] },
        { id: 'custom', fields: [] },
      ],
    },
    {
      id: 'tab_a1b2c3d4e5f6',
      boxes: [{ id: 'box_0d1e2f3a4b5c', fields: ['other_record.sample'] }],
    },
  ],
  hidden: ['note'],
}
export function withCard(document: Document, card: unknown = CARD, type = TYPE): Document {
  const def = document.record_types[type]
  if (def === undefined) throw new Error('no type')
  return {
    ...document,
    record_types: { ...document.record_types, [type]: { ...def, card_layout: card } },
  }
}

export async function currentDocument(client: pg.ClientBase, projectId: string): Promise<Document> {
  const { rows } = await client.query<{ document: Document }>(
    `select v.document from project p join definition_version v on v.id = p.current_definition_id
      where p.id = $1`,
    [projectId],
  )
  if (rows[0] === undefined) throw new Error('no definition')
  return rows[0].document
}

/** The rows of a column that is added; nothing is in force yet. */
export const writeColumn = async (
  client: pg.ClientBase,
  user: User,
  at: Place,
  form: ChangeForm = {},
): Promise<ChangeRows> =>
  writeChange(
    client,
    user,
    at,
    {},
    {
      document: withField(await currentDocument(client, at.projectId)),
      aboutTable: true,
      ...form,
    },
  )

export interface TableChanged {
  readonly outcome: string
  readonly rows: ChangeRows
}

/** The whole flow in its own transaction: committed only when the change is in force. */
export async function tableFlow(
  client: pg.ClientBase,
  user: User,
  at: Place,
  write: (client: pg.ClientBase) => Promise<ChangeRows>,
): Promise<TableChanged> {
  await beginScope(client, at)
  try {
    const lock = await definitionLock(client, user.token, at.projectId)
    if (lock.outcome !== 'locked') throw new Error(`lock: ${lock.outcome}`)
    const rows = await write(client)
    const outcome = await activateTable(client, user.token, at.projectId, rows.patchId)
    await client.query(outcome === 'activated' ? 'commit' : 'rollback')
    return { outcome, rows }
  } catch (error) {
    await client.query('rollback')
    throw error
  }
}
