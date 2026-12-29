import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { labelSchema } from './install-client.ts'

// How a card is arranged for everybody in the project (decision 0032, 7c), and changing that. What is closed to the person
// who arranges it is in none of these answers, and none of them says that there is something.

const fieldSchema = z.object({
  /** As a request names it: 'note', 'iso.revision', 'group:sides'. */
  name: z.string(),
  label: labelSchema,
  /** Moved as a whole, in a box of its own. */
  table: z.optional(z.literal(true)),
  /** Added in the project. */
  custom: z.optional(z.literal(true)),
})
const undoSchema = z.object({ patchId: z.string(), at: z.string() })

const cardDesignSchema = z.object({
  /** Of the definition it was read from: a change says which one it is for. */
  baseVersionId: z.string(),
  /** The definition does not pass the rules of today: nothing can be changed in it. */
  isOutdated: z.boolean(),
  tabs: z.array(
    z.object({
      id: z.string(),
      /** Null: the first one, 'general'. */
      label: z.nullable(labelSchema),
      boxes: z.array(
        z.object({
          /** As long as nobody has arranged the card, a number in turn among what this person is told. */
          id: z.string(),
          /** Null: the page has the word for it ('rest', 'custom', 'parents'), or it has none. */
          label: z.nullable(labelSchema),
          /** Closed for everybody. */
          off: z.optional(z.literal(true)),
          fields: z.array(fieldSchema),
        }),
      ),
    }),
  ),
  hidden: z.array(fieldSchema),
  /** The last change of the project when it was one of this card, and can be taken back; null: another one, or none. */
  undo: z.nullable(undoSchema),
})

const namedTab = { id: z.string(), label: z.nullable(labelSchema) }
const tabSchema = z.object(namedTab)
const namedBox = {
  ...{ ...namedTab, tab: tabSchema },
  /** Closed for everybody. */
  off: z.optional(z.literal(true)),
}
const boxSchema = z.object(namedBox)
const namedField = { name: z.string(), label: labelSchema }
const was = z.nullable(labelSchema)
const cardEffectSchema = z.object({
  kind: z.literal('arrange_card'),
  /** What a record of the type is called. */
  label: labelSchema,
  tabs: z.object({
    added: z.array(tabSchema),
    removed: z.array(tabSchema),
    renamed: z.array(z.object({ ...namedTab, was })),
    moved: z.array(z.object({ ...namedTab, after: z.nullable(tabSchema) })),
  }),
  boxes: z.object({
    added: z.array(boxSchema),
    /** What was in it is among the fields that moved. */
    removed: z.array(boxSchema),
    renamed: z.array(z.object({ ...namedBox, was })),
    /** `after` null: it is the first of its tab. */
    moved: z.array(z.object({ ...namedBox, from: tabSchema, after: z.nullable(boxSchema) })),
    closed: z.array(boxSchema),
    opened: z.array(boxSchema),
  }),
  fields: z.object({
    /** `from` and `to` are the same: it has another place in its box. */
    moved: z.array(z.object({ ...namedField, from: boxSchema, to: boxSchema })),
    hidden: z.array(z.object(namedField)),
    shown: z.array(z.object({ ...namedField, to: boxSchema })),
  }),
  /** Of what was closed or hidden now: those no table of these records has a column of. */
  withoutColumn: z.array(z.object(namedField)),
  endsInstallUndo: z.boolean(),
})
const appliedSchema = z.object({
  result: z.literal('applied'),
  change: z.object({ id: z.string(), versionId: z.string(), at: z.string() }),
})
const arrangedSchema = z.union([
  z.object({ result: z.literal('effect'), effect: cardEffectSchema }),
  appliedSchema,
])

export type CardDesign = z.infer<typeof cardDesignSchema>
export type DesignTab = CardDesign['tabs'][number]
export type DesignBox = DesignTab['boxes'][number]
export type DesignField = z.infer<typeof fieldSchema>
export type CardEffect = z.infer<typeof cardEffectSchema>
export type AppliedCard = z.infer<typeof appliedSchema>['change']
export type ArrangedCard = z.infer<typeof arrangedSchema>

/** The whole card as it shall be, and not what is another in it: every name that was told, once. */
export interface CardRequest {
  readonly tabs: readonly {
    /** Null: a new one. */
    readonly id: string | null
    /** Only of a new one, or of one that is given another name: it is written in every language of the project. */
    readonly label?: string
    readonly boxes: readonly {
      readonly id: string | null
      readonly label?: string
      readonly off?: true
      /** With none it goes; but for 'rest' and 'custom', which are always there. */
      readonly fields: readonly string[]
    }[]
  }[]
  readonly hidden: readonly string[]
}

/** `person`: on whose behalf; person_changed: somebody else is signed in by now. */
export interface CardDesignClient {
  /** What "Kartı düzenle" opens with. */
  design(projectId: string, type: string, person: string): Promise<ApiResult<CardDesign>>
  /**
   * Another card for everybody. Without `confirmed` nothing is written, and the answer says what it would do. `id`: made
   * by the page; sent again under the same one it is still done once. validation_failed: also where what this person is
   * told is something else by now.
   */
  arrange(
    projectId: string,
    type: string,
    asked: CardRequest & {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly confirmed: boolean
    },
  ): Promise<ApiResult<ArrangedCard>>
  /** Takes the last change of this card back; `patchId`: that change. */
  revert(
    projectId: string,
    type: string,
    asked: { readonly id: string; readonly person: string; readonly patchId: string },
  ): Promise<ApiResult<AppliedCard>>
}

const segment = encodeURIComponent

export function createCardDesignClient(api: ApiClient): CardDesignClient {
  const at = (projectId: string, type: string): string =>
    `/api/projects/${segment(projectId)}/cards/${segment(type)}`
  return {
    design: (projectId, type, person) => {
      const path = `${at(projectId, type)}/design?person=${segment(person)}`
      return api.request('GET', path, cardDesignSchema)
    },
    arrange: (projectId, type, asked) =>
      api.request('POST', `${at(projectId, type)}/layout`, arrangedSchema, asked),
    revert: async (projectId, type, asked) => {
      const path = `${at(projectId, type)}/layout/revert`
      const result = await api.request('POST', path, appliedSchema, asked)
      return result.ok ? { ok: true, data: result.data.change } : result
    },
  }
}
