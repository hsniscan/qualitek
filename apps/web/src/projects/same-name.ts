// The name written to delete a project, compared as it is read on the page (decision 0026, section
// 2). The server decides by the same rule (app_name_as_read in 0028_project_trash.sql); here it only
// opens the button.

/** What a browser shows as one space: every space of Unicode, any number of them. */
const SPACES = /[\t-\r\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+/g

const asRead = (name: string): string => name.normalize('NFC').replace(SPACES, ' ').trim()

export const sameName = (written: string, name: string): boolean => asRead(written) === asRead(name)
