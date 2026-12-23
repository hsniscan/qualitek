/**
 * What the definition calls the value at the end of a path. The definition of a table says it of its columns, and the
 * list asks by it what may be sorted and filtered (UNSORTED and UNFILTERED, view-definition.ts): one answer for both.
 */
import type { AccessField, AccessModel, AccessStep } from '@qualitek/definition'

export function fieldAtStep(
  { recordTypes }: AccessModel,
  { type, path }: AccessStep,
): AccessField | undefined {
  const [head = '', part] = path.split('.')
  const field = recordTypes.get(type)?.fields.get(head)
  return part === undefined ? field : field?.inner.get(part)
}

/** The type as the schema calls it; what is counted or added up is a number. */
function shownType(field: AccessField): string {
  if (field.type === 'rollup') return 'number'
  if (field.type === '_state') return 'state'
  if (field.type !== 'computed') return field.type ?? 'text'
  if (field.options !== undefined) return 'choice'
  return field.unit === undefined ? 'computed' : 'number'
}

/** `last`: the field the path ends at. The label of an option is a text. */
export const typeAtEnd = (path: string, last: AccessField): string =>
  path.endsWith('.label') && !last.path.endsWith('label') ? 'text' : shownType(last)

/** Undefined: the path does not resolve. */
export const pathTypes =
  (model: AccessModel) =>
  (type: string, path: string): string | undefined => {
    const step = model.steps(type, path)?.at(-1)
    const last = step && fieldAtStep(model, step)
    return last && typeAtEnd(path, last)
  }
