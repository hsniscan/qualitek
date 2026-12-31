// The template functions of 0042 that a project calls, inside its scope (decision 0033). Each finds the
// person from the session hash and asks their rights itself. The document is only ever read here: what
// is saved is copied by the database.
import type { JsonObject } from '@qualitek/definition'
import { sql, type ScopedDb } from '@qualitek/db/query'
import { z } from 'zod'
import type { Caller } from '../../people/project-people-sql.ts'
import { onlyRow, readRow, readRows, time, uuid } from '../../people/rows.ts'
import { DRAFT_FAILURES, SAVE_FAILURES } from './outcomes.ts'

const object = z.custom<JsonObject>(
  (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
)

/** A template as the project it was saved from shows it. */
const ownTemplate = z.object({
  template_id: uuid,
  name: z.string(),
  created_at: time,
  created_by: uuid,
})
export type OwnTemplate = z.output<typeof ownTemplate>

const draftRow = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.enum(DRAFT_FAILURES) }),
  z.object({ outcome: z.literal('ready'), document: object, definition_version_id: uuid }),
])
export type TemplateDraft = z.output<typeof draftRow>

export async function templateDraft(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
): Promise<TemplateDraft> {
  const fn = 'app_template_draft'
  const { rows } = await sql`
    select outcome, document, definition_version_id
      from public.app_template_draft(${tokenHash}, ${projectId}::uuid)`.execute(tx)
  return readRow(fn, draftRow, onlyRow(fn, rows))
}

const saveRow = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.enum(SAVE_FAILURES) }),
  ownTemplate.extend({ outcome: z.enum(['saved', 'replayed']) }),
])
export type TemplateSaved = z.output<typeof saveRow>

export interface TemplateSaveArgs {
  readonly id: string
  readonly name: string
  /** The version that was checked. */
  readonly definitionVersionId: string
}

export async function saveTemplate(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
  { id, name, definitionVersionId }: TemplateSaveArgs,
): Promise<TemplateSaved> {
  const fn = 'app_template_save'
  const { rows } = await sql`
    select outcome, template_id, name, created_at, created_by
      from public.app_template_save(${tokenHash}, ${projectId}::uuid, ${id}::uuid, ${name},
                                    ${definitionVersionId}::uuid)`.execute(tx)
  return readRow(fn, saveRow, onlyRow(fn, rows))
}

export async function projectTemplates(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
): Promise<readonly OwnTemplate[]> {
  const { rows } = await sql`
    select template_id, name, created_at, created_by
      from public.app_project_templates(${tokenHash}, ${projectId}::uuid)`.execute(tx)
  return readRows('app_project_templates', ownTemplate, rows)
}
