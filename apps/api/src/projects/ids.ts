// Record ids in paths and bodies (rule 8): UUIDs made by the client, accepted in either letter
// case and passed on lower case.

const UUID = /^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/

/** The id in lower case, or null when the value is not a UUID string. */
export const parseId = (value: unknown): string | null =>
  typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null
