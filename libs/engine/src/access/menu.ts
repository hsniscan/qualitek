/**
 * The menu of a project for one person (decision 0017 §6): the lines of work, the modules and their tabs. This is the
 * one place that says whether a view is offered: the definition sent to the screens (decision 0014 §9) asks it too, or
 * a tab of the menu would open on "not found". What is closed is not named.
 */
import type { JsonValue } from '@qualitek/definition'
import type { CompiledView, ViewNeed } from './menu-compile.ts'
import { queryPath } from './query.ts'
import type { Access } from './types.ts'

export interface MenuDiscipline {
  readonly id: string
  readonly label: JsonValue
}

export interface MenuView {
  readonly id: string
  readonly type: string
  readonly label: JsonValue
  /** What the section is for; null where the packages say nothing, as those installed before did. */
  readonly description: JsonValue
}

export interface MenuModule {
  readonly id: string
  /** The line of work it belongs to; null for a module every line shares. */
  readonly discipline: string | null
  readonly label: JsonValue
  readonly views: readonly MenuView[]
}

/** Both lists in the order they are shown. */
export interface Menu {
  readonly disciplines: readonly MenuDiscipline[]
  readonly modules: readonly MenuModule[]
}

function isMet(access: Access, ask: CompiledView['ask'], { type, fields }: ViewNeed): boolean {
  // numbers and the site: what a hidden field would tell is left out by the screen itself (Faz 2)
  if (ask === 'reference') return access.reference(type) !== null
  const grant = access.record(type, 'read')
  // a filter tells the value of its field: who may not ask by it does not get the table (decision 0014 §9)
  return grant !== null && fields.every((path) => queryPath(access, grant, path) !== null)
}

const isOffered = (access: Access, { ask, anyOf }: CompiledView): boolean =>
  anyOf.some((needs) => needs.every((need) => isMet(access, ask, need)))

/** The view a person asked for by its id, or null: one that is not in the menu of this person does not exist. */
export function offeredView(access: Access, viewId: string): CompiledView | null {
  const views = access.compiled.menu.modules
    .filter(({ id }) => access.modules.has(id))
    .flatMap((module) => module.views)
  const found = views.find(({ id }) => id === viewId)
  return found !== undefined && isOffered(access, found) ? found : null
}

/** `packageOrder`: the packages as the project lists them; one that is not in it comes last, by id. */
export function menuOf(access: Access, packageOrder: readonly string[]): Menu {
  const { menu } = access.compiled
  const modules = menu.modules
    .filter(({ id }) => access.modules.has(id))
    .map(({ id, discipline, label, views }) => ({
      ...{ id, discipline, label },
      views: views
        .filter((view) => isOffered(access, view))
        .map(({ id, type, label, description }) => ({ id, type, label, description })),
    }))
    .filter(({ views }) => views.length > 0)
  const place = (id: string): number => {
    const at = packageOrder.indexOf(id)
    return at === -1 ? packageOrder.length : at
  }
  const disciplines = [...menu.disciplines]
    .filter(([id]) => modules.some(({ discipline }) => discipline === id))
    .sort(([a], [b]) => place(a) - place(b) || (a < b ? -1 : 1))
    .map(([id, label]) => ({ id, label }))
  return { disciplines, modules }
}
