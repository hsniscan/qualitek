/** What an entry of `imports` says to the server, and which types a file may open beside its own (decision 0034 §4). */
import type { JsonValue } from '@qualitek/definition'
import { get, isObject, strings } from '@qualitek/definition/json'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { labelOf } from '../../access/column-names.ts'
import type { Access } from '../../access/types.ts'
import { singleFields } from '../model/ground.ts'
import { ownField } from '../model/paths.ts'
import { givenField } from '../model/place-field.ts'
import type { RecordModel } from '../model/types.ts'
import type { RecordWriter } from '../write/writer.ts'
import { seesPath } from './compare-cells.ts'
import type { OpensResponse } from './contract.ts'

export interface Entry {
  readonly isUpdate: boolean
  /** The fields a row finds its record by. */
  readonly match: readonly string[]
  readonly standIn: Readonly<Record<string, string>>
  /** Links whose records a file may open. */
  readonly open: readonly string[]
}

/** Of the version the rights were worked out from; null: there is none for this type. */
export async function entryOf(
  tx: ScopedDb,
  { definitionVersionId, at }: Pick<RecordWriter, 'definitionVersionId' | 'at'>,
  type: string,
  importId: string,
): Promise<Entry | null> {
  const { rows } = await sql<{ entry: JsonValue | null }>`
    select v.document -> 'imports' -> ${importId}::text as entry from definition_version v
     where v.id = ${definitionVersionId}::uuid and v.project_id = ${at.projectId}::uuid`.execute(tx)
  const entry = rows[0]?.entry
  if (!isObject(entry) || entry['record_type'] !== type) return null
  const standIn = isObject(entry['stand_in']) ? Object.entries(entry['stand_in']) : []
  return {
    isUpdate: entry['mode'] === 'update',
    match: strings(entry['match']),
    standIn: Object.fromEntries(
      standIn.flatMap(([holder, by]) => (typeof by === 'string' ? [[holder, by]] : [])),
    ),
    open: strings(entry['open']),
  }
}

/**
 * The types the links of `open` point to, each after those its own records point to. A link the person does not see
 * says nothing, as one that is not there.
 */
export function typesToOpen(
  { access, models }: Pick<RecordWriter, 'access' | 'models'>,
  type: string,
  { open }: Entry,
): readonly string[] {
  const model = models.types.get(type)
  if (model === undefined) return []
  const targets = open.flatMap((path) => {
    const field = ownField(model, path)?.field
    return field?.type === 'link' && seesPath(access, type, field.path) ? [field.to] : []
  })
  let left = [...new Set(targets)]
  const order: string[] = []
  while (left.length > 0) {
    const waits = (one: string): boolean => {
      const own = models.types.get(one)
      return (
        own !== undefined && singleFields(own).some(({ to }) => to !== one && left.includes(to))
      )
    }
    // of those that point to one another any may be the first
    const next = left.find((one) => !waits(one)) ?? left[0] ?? ''
    order.push(next)
    left = left.filter((one) => one !== next)
  }
  return order
}

/**
 * The parts of the number that the program gives and a file brings with it (decision 0034 §3): only where the entry finds
 * its records by them, for without a number the next upload would open each row anew.
 */
export const numbersBrought = (
  model: RecordModel,
  { isUpdate, match }: Pick<Entry, 'isUpdate' | 'match'>,
): ReadonlySet<string> =>
  new Set(
    isUpdate
      ? []
      : model.key
          .map(({ field }) => field)
          .filter((field) => match.includes(field) && givenField(model.fields.get(field)) !== null),
  )

/** `access`: that of the upload (importingAccess). */
export const mayOpenType = (access: Access, { isUpdate }: Entry, type: string): boolean =>
  !isUpdate && access.record(type, 'create') !== null

/** The roles that open records of the type, by name: only for whoever may see the roles (decision 0034 §4). */
export async function rolesThatOpen(
  tx: ScopedDb,
  { access, definitionVersionId, at }: RecordWriter,
  type: string,
): Promise<OpensResponse['types'][number]['roles']> {
  if (!access.manageRoles) return null
  const ids = [...access.compiled.roles].flatMap(([id, role]) => {
    const record = role?.records.get(type)
    const opens = record?.actions.has('create') === true && record.actions.has('read')
    return opens && record.hasModule ? [id] : []
  })
  const { rows } = await sql<{ roles: JsonValue | null }>`
    select v.document -> 'roles' as roles from definition_version v
     where v.id = ${definitionVersionId}::uuid and v.project_id = ${at.projectId}::uuid`.execute(tx)
  return ids.map((id) => {
    const { tr = '', en = '' } = labelOf(get(rows[0]?.roles ?? undefined, id))
    return { tr, en }
  })
}
