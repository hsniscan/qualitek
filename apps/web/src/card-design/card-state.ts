import type { ApiError, ApiResult } from '../api/contract.ts'
import type {
  AppliedCard,
  ArrangedCard,
  CardDesign,
  CardEffect,
  CardRequest,
} from '../api/card-design-client.ts'
import type { Label } from '../grid/types.ts'
import type { Editing, EditingPart, Place } from './box-draft.ts'
import type { Lost } from './card-carry.ts'
import { isMoved, type CardDraft, type Naming, type WrongNaming } from './card-draft.ts'
import type { NamedBox, TabEditing, TabEditingPart } from './tab-draft.ts'

// What "Kartı düzenle" knows and what is said of it (decision 0032, 7c); what it does is in card-run.ts.

/**
 * `where`: which box the chosen ones go to; `name`: what a new box is called, and a new tab with it; `box`: everything
 * about one box, new or not; `tab`: everything about one tab, new or not; `effect`: what it does, before it is saved;
 * `done`: it is saved, and the page of it is closed.
 */
export type Stage = 'card' | 'where' | 'name' | 'box' | 'tab' | 'effect' | 'done'
export type Work = 'asking' | 'saving' | 'undoing'

export type Said =
  | { readonly is: 'wrong'; readonly wrong: WrongNaming }
  /** The box stays where it is: there is one of its name in that tab. */
  | {
      readonly is: 'not_put'
      readonly box: NamedBox
      readonly tab: { readonly label: Label | null }
    }
  /** Nothing is in the tab of this page: it would not be kept. */
  | { readonly is: 'bare' }
  /** The tab cannot be removed: there are boxes of these names in the first one already. */
  | { readonly is: 'met'; readonly boxes: readonly NamedBox[] }
  | { readonly is: 'refused'; readonly by: Work; readonly error: ApiError }
  /** No answer came: it may have been done. The same request can be sent again, and is still done once. */
  | { readonly is: 'unknown'; readonly by: 'saving' | 'undoing' }
  /** Something else was changed after they were shown the summary: it is another one. */
  | { readonly is: 'again' }
  /**
   * The card has become another one under what they had arranged, which was carried over to it, but for what is lost.
   * `isAgain`: as with 'again'.
   */
  | ({ readonly is: 'carried'; readonly isAgain: boolean } & Lost)
  /** Everybody has the card like that already. */
  | { readonly is: 'as_it_is' }

export interface Done {
  readonly was: 'arranged' | 'undone'
  /** That which was made, or that which was taken back. */
  readonly patchId: string
  /** As the summary had it; null: no summary was read, or it was taken back. */
  readonly effect: CardEffect | null
  /** What the first new tab is called: the ids are only made when it is saved. */
  readonly newTab: string | null
}

export interface CardSeen {
  readonly stage: Stage
  /** Another number: something else has come to stand where the person looks, and where they press. */
  readonly turn: number
  /** As it was read last; null: not yet. */
  readonly design: CardDesign | null
  readonly isReading: boolean
  /** Why it could not be read. */
  readonly unread: ApiError | null
  /** What they have arranged, of `design`. */
  readonly draft: CardDraft | null
  readonly chosen: readonly string[]
  /** On the page of a new name, and only there. */
  readonly naming: Naming | null
  /** On the page of a box, and only there. */
  readonly editing: Editing | null
  /** On the page of a tab, and on that of a box that was opened from there: which is where they go back to. */
  readonly tab: TabEditing | null
  /** On the summary, and only there. */
  readonly effect: CardEffect | null
  /** It was carried over, and they have not been told yet: what was lost on the way. */
  readonly carried: Lost | null
  readonly work: Work | null
  /** The server is taken up with somebody else's change: it is asked again by itself. */
  readonly isWaiting: boolean
  readonly said: Said | null
  readonly done: Done | null
  /** Nobody knows whether what was sent last was done. */
  readonly isUnsettled: boolean
  /** The server has said that they may arrange the card no more: nothing is left here that was read before. */
  readonly isShut: boolean
}

/** Something was arranged or typed that would be missed. */
export const isChanged = ({ design, draft, naming, editing, tab }: CardSeen): boolean =>
  (design !== null && draft !== null && isMoved(design, draft)) ||
  editing?.isTouched === true ||
  tab?.isTouched === true ||
  (naming !== null && `${naming.tabName}${naming.boxName}`.trim() !== '')

/** What stands on one of these pages, where something can be done with it; null: not now. */
export type At = (
  ...pages: readonly Stage[]
) => (CardSeen & { readonly design: CardDesign; readonly draft: CardDraft }) | null

export interface CardRunOptions {
  readonly read: () => Promise<ApiResult<CardDesign>>
  /** Asked for once to hear what it would do, and once more to do it. */
  readonly arrange: (
    asked: CardRequest & {
      readonly id: string
      readonly baseVersionId: string
      readonly confirmed: boolean
    },
  ) => Promise<ApiResult<ArrangedCard>>
  readonly revert: (asked: {
    readonly id: string
    readonly patchId: string
  }) => Promise<ApiResult<AppliedCard>>
  /** The card is another one now, or may be: it is read anew. */
  readonly onChanged: () => void
  /** Another tab has signed in as somebody else: the page goes at once, and it is asked who is here. */
  readonly onOtherPerson: () => void
}

export interface CardRun {
  readonly seen: () => CardSeen
  readonly subscribe: (listener: () => void) => () => void
  /** Reads what the page opens with, again after an error, and anew once something was saved. */
  readonly open: () => void
  /** Chooses fields, or lets them go; one of a table is left alone. */
  readonly choose: (names: readonly string[], isChosen: boolean) => void
  /** Hides what is chosen, for everybody. */
  readonly hide: () => void
  /** Asks where what is chosen is to go. */
  readonly where: () => void
  /** To the end of the box; from among the hidden ones too. */
  readonly move: (box: string) => void
  /** Asks what a new box is called. `tab`: the one it is for; null: a new one. */
  readonly nameNew: (tab: string | null) => void
  readonly write: (part: Partial<Pick<Naming, 'tabName' | 'boxName'>>) => void
  /** Makes it, with what is chosen in it. */
  readonly make: () => void
  /** Closes the box for everybody, or opens it: on the card, and on the page of its tab. */
  readonly turnOff: (box: string, isOff: boolean) => void
  /** To another place on the card, or in the tab whose page this is; or it is said why not. */
  readonly put: (box: string, place: Place) => void
  /** A tab with all that is in it: to the right of that one. */
  readonly putTab: (tab: string, after: string) => void
  /**
   * Everything about a box, from the card or from the page of its tab. `name`: what the page calls it now; `called`: what
   * it calls that of the design.
   */
  readonly edit: (box: string, by: { readonly name: string; readonly called: string }) => void
  /** The same for a new one in this tab; what is chosen is to be in it. */
  readonly editNew: (tab: string) => void
  readonly change: (part: EditingPart) => void
  /** The box is as the page has it. */
  readonly keep: () => void
  /** The box goes; what is in it stays on the card. */
  readonly remove: () => void
  /** Everything about a tab, but for the first one; `by`: as for a box. */
  readonly editTab: (tab: string, by: { readonly name: string; readonly called: string }) => void
  /** The same for a new one; what is chosen is to be in its first box. */
  readonly newTab: () => void
  readonly changeTab: (part: TabEditingPart) => void
  /** From the page of a tab to that of another box for it. The tab is as the page has it by then; or it is said why not. */
  readonly addBox: () => void
  /** The tab is as the page has it, with what was done to its boxes from there. */
  readonly keepTab: () => void
  /** The tab goes; its boxes go to the end of the first one. */
  readonly removeTab: () => void
  /** Asks what it would do. */
  readonly next: () => void
  readonly agree: () => void
  /** To the page before. From that of a tab: as all of it was when that was opened. */
  readonly back: () => void
  /** Takes the last one back. `patchId`: of the change they read of; any other is left alone. */
  readonly undo: (patchId: string) => void
  /** The card was read anew. */
  readonly renewed: () => void
  /** Nobody waits for what is still asked. */
  readonly stop: () => void
}
