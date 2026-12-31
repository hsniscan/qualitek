// The template functions of 0042 that the owner of a company account calls (decision 0033), outside any
// project scope. As in project-store.ts, each call is one autocommit statement on the shared pool.
import { z } from 'zod'
import { label, onlyRow, readRow, readRows, time, uuid } from '../../people/rows.ts'
import type { AccountArgs, Queryable } from '../project-store.ts'
import { REMOVE_FAILURES, RENAME_FAILURES } from './outcomes.ts'

const COLUMNS = 'template_id, name, created_at, created_by_name, source_project_name, packages'

const accountTemplate = z.object({
  template_id: uuid,
  name: z.string(),
  created_at: time,
  created_by_name: z.string().nullable(),
  source_project_name: z.string(),
  packages: z.array(z.object({ id: z.string(), version: z.string(), label })),
})
export type AccountTemplate = z.output<typeof accountTemplate>

const renameRow = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.enum(RENAME_FAILURES) }),
  accountTemplate.extend({ outcome: z.literal('renamed'), changed: z.boolean() }),
])
const removeRow = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.enum(REMOVE_FAILURES) }),
  z.object({ outcome: z.literal('removed'), changed: z.boolean() }),
])
export type TemplateRenamed = z.output<typeof renameRow>
export type TemplateRemoved = z.output<typeof removeRow>

export interface TemplateArgs extends AccountArgs {
  readonly templateId: string
}

export interface TemplateStore {
  /** The newest first; empty for anybody but an owner of an active account. */
  readonly accountTemplates: (args: AccountArgs) => Promise<readonly AccountTemplate[]>
  readonly renameTemplate: (
    args: TemplateArgs & { readonly name: string },
  ) => Promise<TemplateRenamed>
  readonly removeTemplate: (args: TemplateArgs) => Promise<TemplateRemoved>
}

export const createPgTemplateStore = (db: Queryable): TemplateStore => ({
  accountTemplates: async ({ tokenHash, accountId }) => {
    const { rows } = await db.query(`select ${COLUMNS} from public.app_account_templates($1, $2)`, [
      tokenHash,
      accountId,
    ])
    return readRows('app_account_templates', accountTemplate, rows)
  },

  renameTemplate: async ({ tokenHash, accountId, templateId, name }) => {
    const fn = 'app_template_rename'
    const { rows } = await db.query(
      `select outcome, changed, ${COLUMNS} from public.app_template_rename($1, $2, $3, $4)`,
      [tokenHash, accountId, templateId, name],
    )
    return readRow(fn, renameRow, onlyRow(fn, rows))
  },

  removeTemplate: async ({ tokenHash, accountId, templateId }) => {
    const fn = 'app_template_remove'
    const { rows } = await db.query(
      'select outcome, changed from public.app_template_remove($1, $2, $3)',
      [tokenHash, accountId, templateId],
    )
    return readRow(fn, removeRow, onlyRow(fn, rows))
  },
})
