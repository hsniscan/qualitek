/** Which fields that do not exist yet a role would see and write (decision 0014 §12, "sonradan eklenecek alanlar"). */
import type { AccessField, AccessModel, JsonValue } from '@qualitek/definition'
import type { LaterFields } from './types.ts'

/** No field is called so: what the lists of a role say about it they say about every field they do not name. */
const UNNAMED = '*'

interface Now {
  readonly visible: ReadonlySet<string>
  /** Whether the role writes the field, but for its own lists. */
  readonly writes: (field: AccessField) => boolean
}

export function laterFields(
  model: AccessModel,
  type: string,
  role: JsonValue,
  { visible, writes }: Now,
): LaterFields {
  const pathIn = (within: string | null): string =>
    within === null ? UNNAMED : `${within}.${UNNAMED}`
  const containers = [...(model.recordTypes.get(type)?.fields.values() ?? [])].filter(
    // a group whose parts are all hidden one by one is not seen, but a new part of it is
    ({ path, inner, kind }) => inner.size > 0 && (kind === 'group' || visible.has(path)),
  )
  const open = [null, ...containers.map(({ path }) => path)]
  const seen = open.filter((within) => !model.hides(role, type, pathIn(within)))
  const writing = new Set<string | null>([
    null,
    ...containers.filter(writes).map(({ path }) => path),
  ])
  const written = seen.filter((w) => writing.has(w) && !model.blocks(role, type, pathIn(w)))
  return { seen: new Set(seen), written: new Set(written) }
}
