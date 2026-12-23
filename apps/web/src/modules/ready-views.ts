/** Whether a view of this type can be drawn. */
export type HasScreen = (type: string) => boolean

/**
 * The types of view the program has a screen for: the one list that says so. A new screen adds its
 * type here, and every module of every project with a view of that type opens; nothing is written
 * per module (rule 1). Empty until the first one, the record table, comes (İş 6).
 */
export const READY_VIEWS: ReadonlySet<string> = new Set<string>()

export const hasScreen: HasScreen = (type) => READY_VIEWS.has(type)
