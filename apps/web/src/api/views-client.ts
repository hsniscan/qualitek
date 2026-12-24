import { z } from 'zod/mini'
import type { FormDefinition } from '../form/types.ts'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { labelSchema } from './install-client.ts'

// A table of a project as the server gives it to this person (decision 0021, section 4). What is
// closed to them is not in it, and nothing says so. The definition of the project is never sent.

export const LATER_PARTS = ['computed', 'steps'] as const
export const TABLE_WAITS = ['steps', 'computed', 'rules'] as const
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
  /** What an empty cell says ("All"). */
  emptyLabel: z.optional(labelSchema),
  frozen: z.optional(z.boolean()),
  sort: z.optional(z.boolean()),
  filter: z.optional(z.boolean()),
  /** Its cells are empty in every row, because this part of the program does not work yet. */
  later: z.optional(z.enum(LATER_PARTS)),
})

const optionSchema = z.object({
  id: z.string(),
  label: labelSchema,
  /** Where there is little room. */
  short: z.optional(labelSchema),
  /** False: old records have it, and it cannot be chosen any more. */
  active: z.boolean(),
  color: z.optional(z.string()),
})

const saidFieldSchema = z.union([
  z.object({ type: z.literal('number'), inInches: z.boolean() }),
  z.object({
    type: z.literal('choice'),
    many: z.boolean(),
    names: z.array(z.object({ id: z.string(), texts: labelSchema })),
  }),
  z.object({ type: z.literal('text') }),
])
const saidSchema = z.object({
  texts: z.array(z.object({ names: z.array(z.string()), text: labelSchema })),
  fields: z.array(z.object({ name: z.string(), field: saidFieldSchema })),
  empty: z.nullable(labelSchema),
  group: z.nullable(
    z.object({
      id: z.string(),
      items: z.array(z.object({ id: z.string(), texts: labelSchema })),
    }),
  ),
})

/** The window a record is added in (form/types.ts, where each part is explained). */
const formShape = z.object({
  recordType: z.string(),
  recordLabel: labelSchema,
  label: labelSchema,
  description: z.optional(labelSchema),
  sections: z.array(
    z.object({
      label: z.optional(labelSchema),
      folded: z.optional(z.literal(true)),
      fields: z.array(
        z.object({
          path: z.string(),
          item: z.optional(z.string()),
          label: labelSchema,
          help: z.optional(labelSchema),
          emptyLabel: z.optional(labelSchema),
          rule: z.object({
            type: z.string(),
            required: z.boolean(),
            unit: z.optional(z.string()),
            many: z.optional(z.boolean()),
            decimals: z.optional(z.number()),
            min: z.optional(z.number()),
            max: z.optional(z.number()),
            pattern: z.optional(z.string()),
            inKey: z.optional(z.boolean()),
            options: z.optional(
              z.array(
                z.object({
                  id: z.string(),
                  label: labelSchema,
                  short: z.optional(labelSchema),
                  active: z.boolean(),
                }),
              ),
            ),
          }),
        }),
      ),
    }),
  ),
  ranges: z.array(z.object({ label: labelSchema, from: z.string(), to: z.string() })),
  oneOf: z.array(z.string()),
  sentence: z.nullable(
    z.object({
      parts: z.array(saidSchema),
      values: z.array(saidSchema),
      paths: z.array(z.string()),
      languages: z.array(z.string()),
    }),
  ),
  lookups: z.array(
    z.object({
      match: z.array(
        z.union([
          z.object({ same: z.string() }),
          z.object({ in: z.string() }),
          z.object({ from: z.optional(z.string()), to: z.optional(z.string()) }),
        ]),
      ),
      highest: z.boolean(),
    }),
  ),
})
/** zod says of a part that may be left out that it may also be undefined; in JSON it never is. */
const formSchema = formShape as unknown as z.ZodMiniType<FormDefinition>

/** How this person has arranged the table on their own screen (decision 0021, section 2). */
const arrangementSchema = z.object({
  /** Paths of columns. */
  hidden: z.array(z.string()),
  /** Paths; empty: in the order of the definition. */
  order: z.array(z.string()),
  /** Ids of upper headings whose group stands open, though it opens folded. */
  open: z.array(z.string()),
  /** Low rows. */
  dense: z.boolean(),
})

const viewSchema = z.object({
  id: z.string(),
  /** Of the person's rights, not of the rows: another one means that what is kept was read with others. */
  stamp: z.string(),
  /** Whose rights they are: not always those of the person the page was opened by. */
  person: z.string(),
  recordType: z.string(),
  label: labelSchema,
  edit: z.enum(EDIT_MODES),
  /** Whether its records have a number, which is what a search looks in. */
  search: z.optional(z.boolean()),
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
  /** How a record is added here; null: this person adds none. */
  form: z.nullable(formSchema),
  arrangement: arrangementSchema,
})

export type TableColumn = z.infer<typeof columnSchema>
export type TableOption = z.infer<typeof optionSchema>
export type TableView = z.infer<typeof viewSchema>

export interface ViewsClient {
  /** not_found: the table is not in the menu of this person, or there is none. */
  view(projectId: string, viewId: string): Promise<ApiResult<TableView>>
  /**
   * Keeps the whole arrangement in place of the one before; the last one wins. `person`: for whom the
   * page was opened. person_changed: another tab has signed in as somebody else.
   */
  saveArrangement(
    projectId: string,
    viewId: string,
    asked: { readonly person: string; readonly arrangement: Arrangement },
  ): Promise<ApiResult<unknown>>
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
    saveArrangement: (projectId, viewId, asked) =>
      api.request(
        'POST',
        `/api/projects/${segment(projectId)}/views/${segment(viewId)}/arrangement`,
        z.object({}),
        asked,
      ),
  }
}
