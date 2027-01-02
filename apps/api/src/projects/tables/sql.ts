// The SQL that only a change of a table has (decision 0031 §5, §7); what it shares with a change of the
// roles is in roles/change-sql.ts.
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { sql, type ScopedDb } from '@qualitek/db/query'
import { z } from 'zod'
import type { Caller } from '../../people/project-people-sql.ts'
import { label, onlyRow, readRow, readRows, uuid } from '../../people/rows.ts'
import type { StoredChange } from '../roles/change-sql.ts'
import { OUTSIDE_GROUPS } from '@qualitek/engine'
import { ACTIVATE_FAILURES } from './outcomes.ts'
import type { KeptBy } from './removal.ts'

const at = { view: z.string(), type: z.string() }
const batch = z.object({
  /** Of the request, and of its first patch. */
  id: uuid,
  /** How many columns it changed. */
  of: z.number(),
  // The rest stands in the first patch alone.
  /** Of adding: the groups outside that see the new ones, in the order of OUTSIDE_GROUPS. */
  open: z.array(z.enum(OUTSIDE_GROUPS)).optional(),
  /** Of taking away: every field that was asked for, and why some of them stayed. */
  asked: z.array(z.string()).optional(),
  kept: z
    .array(
      z.object({
        field: z.string(),
        why: z.enum(['filled', 'used']),
        places: z.array(z.custom<KeptBy>((value) => typeof value === 'object' && value !== null)),
      }),
    )
    .optional(),
})
/** What the patches of several columns that were asked for at once have in common (many-flow.ts). */
export type Batch = z.output<typeof batch>
const ofColumn = z.object({
  action: z.enum(['add_column', 'rename_column', 'archive_column', 'restore_column']),
  ...at,
  /** Of one in a group <group>.<field>, as the history names it. */
  field: z.string(),
  /** Of add_column, and of restore_column in a batch: the column as it was asked for, without the id it was given. */
  column: z.custom<JsonValue>((value) => value !== undefined).optional(),
  /** Of add_column: the roles it was opened to, by their ids; left out: to none. */
  open: z.array(z.object({ role: z.string(), may: z.enum(['see', 'write']) })).optional(),
  /** Of rename_column: the name as it was asked for; of restore_column where one was asked for. */
  label: z.string().optional(),
  /** Of rename_column: the name of before. */
  was: label.optional(),
  batch: batch.optional(),
})
const paths = z.array(z.string())
const ofLayout = z.object({
  action: z.literal('arrange_columns'),
  ...at,
  /** As it was asked for, without the id it was given. */
  asked: z.object({ order: paths, hidden: paths }),
  /** Of the columns: how many were moved, hidden from the start, and shown again. */
  counts: z.object({ moved: z.number(), hidden: z.number(), shown: z.number() }),
})
/** Of the options of the list the column shows (6b-4). */
const ofOptions = z.object({
  action: z.literal('edit_options'),
  ...at,
  field: z.string(),
  /** As it was asked for, by the ids but for those that are added, which are in their order and have none yet. */
  asked: z.object({
    names: z.array(z.object({ option: z.string(), label: z.string() })),
    ...{ added: paths, closed: paths, opened: paths },
  }),
  /** Of the options: how many are other ones afterwards. */
  counts: z.object({
    ...{ renamed: z.number(), added: z.number(), closed: z.number(), opened: z.number() },
  }),
})
/** Of the places of a link (6b-5). */
const ofPlaces = z.object({
  action: z.literal('edit_places'),
  ...at,
  field: z.string(),
  /** As it was asked for, by the numbers of the places but for those that are added, which are in their order. */
  asked: z.object({
    names: z.array(
      z.object({ place: z.number(), group: z.string().optional(), label: z.string().optional() }),
    ),
    added: z.array(z.object({ group: z.string(), label: z.string(), after: z.string() })),
    removesLast: z.boolean(),
  }),
  /** Of the places: how many are called otherwise, how many there are more, and how many less. */
  counts: z.object({ renamed: z.number(), added: z.number(), removed: z.number() }),
})
/** Of the card of a type (decision 0032, 7c): it is of no table, so it names none. */
const ofCard = z.object({
  action: z.literal('arrange_card'),
  type: z.string(),
  /** As it was asked for, without the ids it was given: names its sender was told, and no other. */
  asked: z.custom<JsonObject>((value) => typeof value === 'object' && value !== null),
})
/**
 * `field`: of the change that was taken back; left out when that was of no one column. `view`: left out when it was of a
 * card.
 */
const ofRevert = z.object({
  ...{ action: z.literal('revert'), type: z.string() },
  ...{ view: z.string().optional(), field: z.string().optional() },
})
const told = z.discriminatedUnion('action', [
  ofColumn,
  ofLayout,
  ofOptions,
  ofPlaces,
  ofCard,
  ofRevert,
])
/** What a change of a table or of a card says about itself in `impact`. */
export type StoredTable = z.output<typeof told>

/** What a change belongs to: one table, or the card of one type. */
export type ChangePlace =
  | { readonly view: string; readonly card?: never }
  | { readonly card: string; readonly view?: never }

/** The table it is of; undefined: it is of a card. */
export const viewOf = (change: StoredTable): string | undefined =>
  change.action === 'arrange_card' ? undefined : change.view

/** Whether it was made there: what is of the card is never of a table of the same type, nor the other way round. */
export const isOf = (change: StoredTable, { view, card }: ChangePlace): boolean =>
  card === undefined
    ? viewOf(change) === view
    : viewOf(change) === undefined && change.type === card

/** The one column it is about; undefined: of none, or of many. */
export const fieldOf = (change: StoredTable): string | undefined =>
  change.action === 'arrange_columns' || change.action === 'arrange_card' ? undefined : change.field

/** Null: the patch is not about a table. */
export const tableOf = (patch: StoredChange): StoredTable | null =>
  patch.aboutTable ? readRow('definition_patch', told, patch.told) : null

/** An applied change of a table: only such a one can be taken back. */
export type TableChange = StoredChange & { readonly baseId: string; readonly resultId: string }
export const isAppliedChange = (patch: StoredChange): patch is TableChange =>
  patch.aboutTable && patch.status === 'applied' && patch.baseId !== null && patch.resultId !== null

/**
 * Whether anything was ever written into the column, though it is empty again or its record lies in the
 * bin. `patchId`: the change that added it; what was written before it cannot be about it.
 */
export async function isColumnUsed(
  tx: ScopedDb,
  projectId: string,
  patchId: string,
  { type, field }: { readonly type: string; readonly field: string },
): Promise<boolean> {
  const { rows } = await sql`
    select public.app_column_is_written(p.project_id, ${type}, ${field}, p.decided_at) as used
      from definition_patch p
     where p.project_id = ${projectId}::uuid and p.id = ${patchId}::uuid`.execute(tx)
  const fn = 'app_column_is_written'
  return readRow(fn, z.object({ used: z.boolean() }), onlyRow(fn, rows)).used
}

/** Whether one of these options was ever written into a record, as isColumnUsed asks it of a column. */
export async function isOptionUsed(
  tx: ScopedDb,
  projectId: string,
  patchId: string,
  options: readonly string[],
): Promise<boolean> {
  const { rows } = await sql`
    select public.app_option_is_written(p.project_id, ${options}::text[], p.decided_at) as used
      from definition_patch p
     where p.project_id = ${projectId}::uuid and p.id = ${patchId}::uuid`.execute(tx)
  const fn = 'app_option_is_written'
  return readRow(fn, z.object({ used: z.boolean() }), onlyRow(fn, rows)).used
}

const taken = z.object({ field: z.string(), at: z.date(), by: uuid })
/** When a column was taken away, and by whom. */
export type TakenAway = z.output<typeof taken>

/**
 * The change that put each of the fields of the type into the archive last: one that took it away, or one that took its
 * coming back back. The one of the latest version first. A field that is not in the archive now may be among them.
 */
export async function takenAway(
  tx: ScopedDb,
  projectId: string,
  type: string,
): Promise<readonly TakenAway[]> {
  const { rows } = await sql`
    select l.field, l.at, l.by from (
      select distinct on (p.impact ->> 'field')
             p.impact ->> 'field' as field, p.created_at as at, p.decided_by as by, v.version_no
        from definition_patch p
        join definition_version v on v.project_id = p.project_id and v.id = p.result_version_id
        left join definition_patch u on u.project_id = p.project_id and u.id = p.reverts_patch_id
       where p.project_id = ${projectId}::uuid and p.about_table
         and p.impact ->> 'type' = ${type}
         and (p.impact ->> 'action' = 'archive_column'
              or (p.impact ->> 'action' = 'revert' and u.impact ->> 'action' = 'restore_column'))
       order by p.impact ->> 'field', v.version_no desc) l
     order by l.version_no desc`.execute(tx)
  return readRows('definition_patch', taken, rows)
}

/** Whether the definition of the project began as a company template: its installation in force. */
export async function startedWithTemplate(tx: ScopedDb, projectId: string): Promise<boolean> {
  const { rows } = await sql`
    select exists (
      select 1 from definition_patch p
        join definition_version v on v.project_id = p.project_id and v.id = p.result_version_id
       where p.project_id = ${projectId}::uuid and p.base_version_id is null
         and p.status = 'applied' and v.source = 'template'
         and not exists (select 1 from definition_patch r
                          where r.project_id = p.project_id and r.reverts_patch_id = p.id)
    ) as started`.execute(tx)
  return readRow('definition_patch', z.object({ started: z.boolean() }), rows[0]).started
}

const activated = z.object({ outcome: z.enum(['activated', ...ACTIVATE_FAILURES]) })

/** Puts the change in force; the last write. */
export async function activateTable(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
  patchId: string,
): Promise<z.output<typeof activated>['outcome']> {
  const fn = 'app_definition_activate_table'
  const { rows } = await sql`
    select outcome from public.app_definition_activate_table(
             ${tokenHash}, ${projectId}::uuid, ${patchId}::uuid)`.execute(tx)
  return readRow(fn, activated, onlyRow(fn, rows)).outcome
}
