/** Set arithmetic; the built-in methods are newer than the language level of the project (ES2024). */
type Paths = ReadonlySet<string>

export const isSubset = (part: Paths, of: Paths): boolean =>
  part.size <= of.size && [...part].every((x) => of.has(x))

export const without = (all: Paths, gone: Paths): Paths =>
  new Set([...all].filter((x) => !gone.has(x)))

export const common = (a: Paths, b: Paths): Paths => new Set([...a].filter((x) => b.has(x)))
