// Which page a view of the queue stands on (decision 0032, "7b'nin tarifi"). The card of a record writes into the queue
// of the table it stands before, as a view of its own: with its own columns, and of the type of its record. What was
// done last is looked for on the page (`pageOf`), whichever of the two it was done in; a row, a request and a column are
// found in the view itself. The page is worked out from the id every time and kept in no step: none can lose it.

const CARD = '|card|'

/** Of each type its own: a write of one type is never to go to a record of another. */
export const cardViewId = (table: string, type: string): string => `${table}${CARD}${type}`

export const isOfCard = (view: string): boolean => view.includes(CARD)

/** The table that the view is, or stands before. */
export const pageOf = (view: string): string => view.split(CARD, 1)[0] ?? view

export const isOnPage = (one: string, other: string): boolean => pageOf(one) === pageOf(other)
