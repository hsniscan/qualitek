/** Ids of rows as a request writes them. */
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu

/** In small letters, as the database gives it back; null when it is none. */
export const rowId = (raw: unknown): string | null =>
  typeof raw === 'string' && UUID.test(raw) ? raw.toLowerCase() : null
