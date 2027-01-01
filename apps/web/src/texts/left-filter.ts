// What an upload left behind, as something to ask the table for (decision 0034 §4a, §4c): cells with a text that does
// not fit, or records with a doubtful value. Plain data, as the rest of the question (grid/filters/query.ts).

export interface LeftFilter {
  readonly kind: 'text' | 'doubt'
  /** One column, or one place of it; null: every one. */
  readonly path: string | null
}

/** As the server takes it (contract §6). */
export const leftCondition = ({ kind, path }: LeftFilter): Readonly<Record<string, unknown>> =>
  kind === 'text' ? { has_text: path ?? true } : { has_doubt: path ?? true }

/** `keepers[1]` is a place of `keepers`. */
const ofField = (path: string): string => path.replace(/\[\d+\]$/u, '')

/** With a column this table has not, it is asked for all of them: the server knows only what the person may ask about. */
export function usableLeft(
  left: LeftFilter,
  columns: readonly { readonly path: string }[],
): LeftFilter {
  const { path } = left
  const isThere = path === null || columns.some((one) => ofField(one.path) === ofField(path))
  return isThere ? left : { ...left, path: null }
}
