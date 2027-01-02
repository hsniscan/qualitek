/** What takes the keyboard in the window. */
export const BOXES = 'input, select, textarea, .form-list-button'

/** The id of one part of a field or of the window: its help, what is wrong with it. */
export const partId = (id: string, part: string): string => `${id}-${part}`
