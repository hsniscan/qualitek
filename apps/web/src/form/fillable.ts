import type { FormDefinition, FormField } from './types.ts'

// Apart from the window: the page asks it before the window is loaded.

const WRITTEN: ReadonlySet<string> = new Set(['text', 'long_text', 'number', 'choice'])

/** Whether the window has a box for it; of a link or a day only where it is made of the card (card-form.ts). */
export const isWritable = ({ rule, column }: FormField): boolean =>
  column !== undefined || WRITTEN.has(rule.type)

/** False: a needed field has no box, so nothing could be saved from the window. */
export const canBeFilled = ({ sections }: FormDefinition): boolean =>
  sections.every(({ fields }) => fields.every((field) => !field.rule.required || isWritable(field)))
