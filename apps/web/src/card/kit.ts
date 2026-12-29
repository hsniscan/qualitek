import type { CellContext } from '../grid/cell-value.ts'
import type { CardAt } from './card-reader.ts'
import type { FoldedBoxes } from './folded-boxes.ts'
import type { CardMessageKey } from './messages-card.ts'
import type { CardHand } from './use-card-hand.ts'

/** What every part of the card needs to write a value and to open a record. */
export interface CardKit {
  /** With the lists of the card. */
  readonly context: CellContext
  readonly say: (key: CardMessageKey, params?: Readonly<Record<string, string>>) => string
  /** To the card of another record, in this one. */
  readonly onOpen: (at: CardAt) => void
  readonly hrefOf: (at: CardAt) => string
  /** With what its values are changed; null: nobody does here, or not yet. */
  readonly hand: CardHand | null
  readonly folded: FoldedBoxes
}
