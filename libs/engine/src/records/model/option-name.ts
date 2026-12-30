/**
 * Of "Butt weld (BW)" also "Butt weld" and "BW": people type the short one. What a cell finds an option by, and what
 * another option may not be called, is the same.
 */
export function optionNameParts(label: string): readonly string[] {
  const [, outside, inside] = /^(.+?) ?\(([^()]+)\)$/u.exec(label) ?? []
  return outside === undefined || inside === undefined ? [] : [outside, inside]
}
