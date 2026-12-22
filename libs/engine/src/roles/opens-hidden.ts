/**
 * The fields a new role would not see at first (startingHidden) that a change opens to a role (decision 0014 §5): a
 * document of a person behind one tick for a whole record type. Nothing is refused for it; the person is told.
 */
import { get } from '@qualitek/definition/json'
import type { CompiledField } from '../access/types.ts'
import type { FieldsByType } from './change.ts'
import type { RoleVersion } from './rights.ts'
import { startingHidden } from './starting-hidden.ts'

/** The container by itself when all of it is opened, or the parts that are. */
function told(
  field: CompiledField | undefined,
  path: string,
  opened: (p: string) => boolean,
): string[] {
  const parts = field?.path === path ? [...field.inner.values()].map((part) => part.path) : []
  const some = parts.filter(opened)
  if (!opened(path)) return some
  // a link is something to see without its extra fields; a group or table is not
  const alone = parts.length === some.length || field?.kind === 'link'
  return alone && some.length < parts.length ? [path, ...some] : alone ? [path] : some
}

/**
 * Of a type the role reads: what it sees now and did not. Of one it does not read: what its lists hid and do not any
 * more, for it is open as soon as somebody lets the role read the type. `wider`: the role reaches records it did not
 * (RoleDiff); what it saw before it did not see on those.
 */
export function opensHidden(
  before: RoleVersion,
  after: RoleVersion,
  { role, wider }: { readonly role: string; readonly wider: boolean },
): FieldsByType {
  const [was, is] = [before, after].map(({ compiled }) => compiled.roles.get(role)?.records)
  const [old, now] = [before, after].map(({ definition }) => get(get(definition, 'roles'), role))
  if (now === undefined) return {}
  const sees = (records: typeof was, type: string, path: string): boolean => {
    const record = records?.get(type)
    return record?.hasModule === true && record.actions.has('read') && record.visible.has(path)
  }
  const lists = Object.entries(startingHidden(before.definition)).flatMap(([type, paths]) => {
    const read = is?.get(type)
    const reads = read?.hasModule === true && read.actions.has('read')
    const opened = (path: string): boolean =>
      reads
        ? sees(is, type, path) && (wider || !sees(was, type, path))
        : old !== undefined &&
          before.model().hides(old, type, path) &&
          !after.model().hides(now, type, path)
    const fields = after.compiled.types.get(type)?.fields
    const named = paths.flatMap((path) => told(fields?.get(path.split('.')[0] ?? ''), path, opened))
    return named.length > 0 ? [[type, named] as const] : []
  })
  return Object.fromEntries(lists)
}
