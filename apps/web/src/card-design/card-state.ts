import type { ApiError, ApiResult } from '../api/contract.ts'
import type {
  AppliedCard,
  ArrangedCard,
  CardDesign,
  CardEffect,
  CardRequest,
  DesignField,
} from '../api/card-design-client.ts'
import { isMoved, type CardDraft, type Naming, type WrongNaming } from './card-draft.ts'

// What "Kartı düzenle" knows and what is said of it (decision 0032, 7c); what it does is in card-run.ts.

/**
 * `where`: which box the chosen ones go to; `name`: what a new box is called, and a new tab with it; `effect`: what it
 * does, before it is saved; `done`: it is saved, and the page of it is closed.
 */
export type Stage = 'card' | 'where' | 'name' | 'effect' | 'done'
export type Work = 'asking' | 'saving' | 'undoing'

export type Said =
  | { readonly is: 'wrong'; readonly wrong: WrongNaming }
  | { readonly is: 'refused'; readonly by: Work; readonly error: ApiError }
  /** No answer came: it may have been done. The same request can be sent again, and is still done once. */
  | { readonly is: 'unknown'; readonly by: 'saving' | 'undoing' }
  /** Something else was changed after they were shown the summary: it is another one. */
  | { readonly is: 'again' }
  /**
   * The card has become another one under what they had arranged, which was carried over to it. `lost`: what could not be
   * put where they wanted it, and stands where everybody has it. `isAgain`: as with 'again'.
   */
  | { readonly is: 'carried'; readonly lost: readonly DesignField[]; readonly isAgain: boolean }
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
  /** On the summary, and only there. */
  readonly effect: CardEffect | null
  /** It was carried over, and they have not been told yet: what was lost on the way. */
  readonly carried: readonly DesignField[] | null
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
export const isChanged = ({ design, draft, naming }: CardSeen): boolean =>
  (design !== null && draft !== null && isMoved(design, draft)) ||
  (naming !== null && `${naming.tabName}${naming.boxName}`.trim() !== '')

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
  /** Asks what it would do. */
  readonly next: () => void
  readonly agree: () => void
  /** To the page before. */
  readonly back: () => void
  /** Takes the last one back. `patchId`: of the change they read of; any other is left alone. */
  readonly undo: (patchId: string) => void
  /** The card was read anew. */
  readonly renewed: () => void
  /** Nobody waits for what is still asked. */
  readonly stop: () => void
}
