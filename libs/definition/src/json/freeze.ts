/** Deep freezing of JSON values (constants shared by every caller must not be changeable by any of them). */
import { isArray, isObject } from './value.ts'

/**
 * Freeze `v` and every object and array inside it; returns `v` itself. For JSON trees only: cycles are not
 * supported (they overflow the stack), and a container shared by several parents is walked once per parent.
 */
export function deepFreeze<T>(v: T): T {
  if (isArray(v)) v.forEach((x) => deepFreeze(x))
  else if (isObject(v)) Object.values(v).forEach((x) => deepFreeze(x))
  return Object.freeze(v)
}
