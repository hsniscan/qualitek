// The card of a type that is arranged for everybody (decision 0032, 7c), asked over HTTP as the page asks: what it is
// begun from, a draft of it and what is done to a draft. The answers are as they were sent.
import { randomUUID } from 'node:crypto'
import type { CardDesign } from '@qualitek/engine'
import type { Hono } from 'hono'
import { ask, dataIn, type Answer, type Change, type Who } from './table-projects.ts'

export interface DraftBox {
  id: string | null
  label?: string
  off?: true
  fields: readonly string[]
}
export interface DraftTab {
  id: string | null
  label?: string
  boxes: DraftBox[]
}
export interface Draft {
  tabs: DraftTab[]
  hidden: readonly string[]
}
export type Design = CardDesign & {
  readonly baseVersionId: string
  readonly isOutdated: boolean
  readonly undo: { readonly patchId: string; readonly at: string } | null
}
export type CardChange = Omit<Change, 'field'>
type Edit = (draft: Draft) => void

/** The request that changes nothing. */
export const draftOf = ({ tabs, hidden }: CardDesign): Draft => ({
  tabs: tabs.map(({ id, boxes }) => ({
    id,
    boxes: boxes.map(({ id: box, off, fields }) => ({
      ...{ id: box, fields: fields.map(({ name }) => name) },
      ...(off === true ? { off } : {}),
    })),
  })),
  hidden: hidden.map(({ name }) => name),
})

const boxesIn = ({ tabs }: Draft): readonly DraftBox[] => tabs.flatMap(({ boxes }) => boxes)
/** By its id, or by something that is in it. */
export function boxOf(draft: Draft, what: string): DraftBox {
  const found = boxesIn(draft).find(({ id, fields }) => id === what || fields.includes(what))
  if (found === undefined) throw new Error(`no box with ${what}`)
  return found
}
export function take(draft: Draft, ...names: readonly string[]): readonly string[] {
  for (const box of boxesIn(draft)) box.fields = box.fields.filter((name) => !names.includes(name))
  draft.hidden = draft.hidden.filter((name) => !names.includes(name))
  return names
}
export const hide = (draft: Draft, ...names: readonly string[]): void => {
  draft.hidden = [...draft.hidden, ...take(draft, ...names)]
}
/** A new box at the start of the first tab. */
export const intoNewBox = (draft: Draft, label: string, ...names: readonly string[]): void => {
  draft.tabs[0]?.boxes.unshift({ id: null, label, fields: take(draft, ...names) })
}

/** Everything the card of a type is arranged with, for one place and person. */
export interface CardDesigner {
  readonly sendDesign: (type?: string) => Promise<Answer>
  readonly design: (type?: string) => Promise<Design>
  /** The whole request: the card as it is but for what `edit` does to it. */
  readonly arranging: (
    edit: Edit,
    over?: object,
    type?: string,
  ) => Promise<Readonly<Record<string, unknown>>>
  readonly send: (body: object, type?: string) => Promise<Answer>
  /** One that must go through. */
  readonly arrange: (edit: Edit, type?: string) => Promise<CardChange>
  readonly revert: (patchId: string, over?: object, type?: string) => Promise<Answer>
}

export function cardDesigner(
  app: Hono,
  { projectId }: { readonly projectId: string },
  who: Who,
): CardDesigner {
  const person = who.user.id
  const at = (path: string, body?: object): Promise<Answer> => ask(app, who, projectId, path, body)
  const sendDesign: CardDesigner['sendDesign'] = (type = 'weld') =>
    at(`/cards/${type}/design?person=${person}`)
  const design: CardDesigner['design'] = async (type) =>
    dataIn(await sendDesign(type)) as unknown as Design
  const arranging: CardDesigner['arranging'] = async (edit, over = {}, type = 'weld') => {
    const now = await design(type)
    const draft = draftOf(now)
    edit(draft)
    const { baseVersionId } = now
    return { id: randomUUID(), person, baseVersionId, ...draft, confirmed: true, ...over }
  }
  const send: CardDesigner['send'] = (body, type = 'weld') => at(`/cards/${type}/layout`, body)
  return {
    ...{ sendDesign, design, arranging, send },
    arrange: async (edit, type) =>
      dataIn(await send(await arranging(edit, {}, type), type))['change'] as CardChange,
    revert: (patchId, over = {}, type = 'weld') =>
      at(`/cards/${type}/layout/revert`, { id: randomUUID(), person, patchId, ...over }),
  }
}
