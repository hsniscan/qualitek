import type { Later } from './types.ts'

/** Why the cells of a column are empty or closed: one that a file fills in has values already. */
export const laterText = (
  later: Later | undefined,
): 'grid_later_uploads_text' | 'grid_later_text' =>
  later === 'uploads' ? 'grid_later_uploads_text' : 'grid_later_text'
