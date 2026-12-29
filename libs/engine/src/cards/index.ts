/** The card of a record (decision 0032). */
export { planArrangeCard } from './arrange-card.ts'
export type { ArrangeCardPlan } from './arrange-card.ts'
export { CARD_LIMITS } from './arrange-request.ts'
export type { ArrangeCard, ArrangedBoxInput, ArrangedTabInput } from './arrange-request.ts'
export type { ArrangeCardEffect, NamedBox, NamedField, NamedTab } from './arrange-effect.ts'
export { cardOf } from './card.ts'
export { cardDesign } from './card-design.ts'
export type { CardDesign, DesignBox, DesignField, DesignTab } from './card-design.ts'
export { readyLayout } from './layout.ts'
export { rowsToDraw } from './filled.ts'
export type {
  CardBox,
  CardDefinition,
  CardField,
  CardHeader,
  CardTab,
  FactsBox,
  GroupBox,
  GroupColumn,
  GroupRow,
  HistoryBox,
  LinkedBox,
  LinksBox,
  PlacesBox,
  RowsBox,
} from './types.ts'
