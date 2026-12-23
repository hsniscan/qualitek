import type { MenuModule, MenuView, ProjectMenu } from '../api/projects-client.ts'
import type { HasScreen } from '../modules/ready-views.ts'

// What the menu of a project shows, worked out from the answer of the server. The server says what is
// open to the person and in which order; nothing here decides about access (rule 6).

export interface MenuParts {
  /** The modules of the chosen line of work. */
  readonly own: readonly MenuModule[]
  /** Those every line of work shares: "Ortak". */
  readonly shared: readonly MenuModule[]
}

export const menuParts = ({ modules }: ProjectMenu, disciplineId: string | null): MenuParts => ({
  own: modules.filter(({ discipline }) => discipline !== null && discipline === disciplineId),
  shared: modules.filter(({ discipline }) => discipline === null),
})

/** The line of work to show: the wanted one while it is there, otherwise the first; null for none. */
export function chosenDiscipline(
  menu: ProjectMenu | undefined,
  wanted: string | null,
): string | null {
  const ids = (menu?.disciplines ?? []).map(({ id }) => id)
  return ids.find((id) => id === wanted) ?? ids[0] ?? null
}

/** The tab a module opens with: the first that can be drawn, otherwise the first. */
export const firstView = ({ views }: MenuModule, hasScreen: HasScreen): MenuView | undefined =>
  views.find(({ type }) => hasScreen(type)) ?? views[0]

const isReady =
  (hasScreen: HasScreen) =>
  ({ views }: MenuModule): boolean =>
    views.some(({ type }) => hasScreen(type))

/** Where a line of work begins when it is chosen. */
export function firstModuleOf(
  menu: ProjectMenu,
  disciplineId: string,
  hasScreen: HasScreen,
): MenuModule | undefined {
  const { own } = menuParts(menu, disciplineId)
  return own.find(isReady(hasScreen)) ?? own[0]
}

/**
 * The module a project opens with: the first of the menu, from top to bottom, that has something to
 * show (decision 0017, section 2). Without one the project opens with its settings.
 */
export function entryModule(menu: ProjectMenu, hasScreen: HasScreen): MenuModule | undefined {
  const inOrder = [
    ...menu.disciplines.flatMap(({ id }) => menuParts(menu, id).own),
    ...menuParts(menu, null).shared,
  ]
  return inOrder.find(isReady(hasScreen))
}
