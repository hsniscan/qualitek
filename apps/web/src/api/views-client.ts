import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { labelSchema } from './install-client.ts'

// A table of a project as the server gives it to this person (decision 0021, section 4). What is
// closed to them is not in it, and nothing says so. The definition of the project is never sent.

export const LATER_PARTS = ['computed', 'steps'] as const
export const TABLE_WAITS = ['steps', 'rules'] as const
export const EDIT_MODES = ['inline', 'form', 'none'] as const

const columnSchema = z.object({
  /** Where the value stands, as the view writes it; also the name of the column. */
  path: z.string(),
  /** Under the upper heading; alone it may not say enough. */
  label: labelSchema,
  /** Wherever the column stands by itself. */
  name: labelSchema,
  type: z.string(),
  /** The heading over this column and its neighbours of the same id. */
  top: z.optional(z.object({ id: z.string(), label: labelSchema })),
  unit: z.optional(z.string()),
  /** The option list its values come from: one of `lists`. */
  list: z.optional(z.string()),
  /** Only in a group that opens folded: whether the column is seen while it is. */
  summary: z.optional(z.boolean()),
  frozen: z.optional(z.boolean()),
  sort: z.optional(z.boolean()),
  filter: z.optional(z.boolean()),
  /** Its cells are empty in every row, because this part of the program does not work yet. */
  later: z.optional(z.enum(LATER_PARTS)),
})

const optionSchema = z.object({
  id: z.string(),
  label: labelSchema,
  /** False: old records have it, and it cannot be chosen any more. */
  active: z.boolean(),
  color: z.optional(z.string()),
})

const viewSchema = z.object({
  id: z.string(),
  /** Of the person's rights, not of the rows: another one means that what is kept was read with others. */
  stamp: z.string(),
  recordType: z.string(),
  label: labelSchema,
  edit: z.enum(EDIT_MODES),
  columns: z.array(columnSchema),
  /** What `filters` and `sort` name and the table does not show. */
  others: z.optional(z.array(columnSchema)),
  lists: z.record(z.string(), z.array(optionSchema)),
  filters: z.array(z.string()),
  saved: z.array(z.object({ id: z.string(), label: labelSchema })),
  sort: z.array(z.object({ path: z.string(), desc: z.optional(z.boolean()) })),
  /** Why the rows may not be what the table is for; said above it, with rows and without. */
  waits: z.nullable(z.enum(TABLE_WAITS)),
  /** With 'rules': the kinds of record they are for, as far as this person reads them. */
  appliesTo: z.optional(z.array(labelSchema)),
})

export type TableColumn = z.infer<typeof columnSchema>
export type TableOption = z.infer<typeof optionSchema>
export type TableView = z.infer<typeof viewSchema>

export interface ViewsClient {
  /** not_found: the table is not in the menu of this person, or there is none. */
  view(projectId: string, viewId: string): Promise<ApiResult<TableView>>
}

const segment = encodeURIComponent

export function createViewsClient(api: ApiClient): ViewsClient {
  return {
    view: (projectId, viewId) =>
      api.request(
        'GET',
        `/api/projects/${segment(projectId)}/views/${segment(viewId)}`,
        viewSchema,
      ),
  }
}
