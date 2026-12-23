import { useCallback, useEffect, useRef, useState } from 'react'
import type { GridColumn } from '../types.ts'
import { ownOptions } from './OptionTicks.tsx'
import type { TableQuery } from './query.ts'
import type { CellContext } from '../cell-value.ts'
import type { AskOptions, NamedOption, NameOf } from './types.ts'

const keyOf = (field: string, id: string): string => `${field} ${id}`

export interface OptionNames {
  readonly nameOf: NameOf
  readonly onNames: (field: string, options: readonly NamedOption[]) => void
}

/**
 * The names of what the filters are set to. They are kept nowhere but here: the history of the browser
 * has the ids alone, and after a reload the server is asked again (decision 0021, section 3). One it
 * does not name is closed to this person or gone, which is one answer.
 */
export function useOptionNames(
  context: CellContext,
  fields: readonly GridColumn[],
  { filters }: TableQuery,
  ask: AskOptions,
): OptionNames {
  const [names, setNames] = useState<ReadonlyMap<string, string | null>>(new Map())
  const asked = useRef(new Set<string>())
  const learn = useCallback((more: readonly (readonly [string, string | null])[]): void => {
    setNames((last) => new Map([...last, ...more]))
  }, [])

  useEffect(() => {
    for (const field of fields) {
      const value = filters[field.path]
      if (value?.kind !== 'list' || ownOptions(field, context) !== null) continue
      const { path } = field
      const missing = value.ids.filter((id) => {
        const key = keyOf(path, id)
        return !names.has(key) && !asked.current.has(key)
      })
      if (missing.length === 0) continue
      const keys = missing.map((id) => keyOf(path, id))
      for (const key of keys) asked.current.add(key)
      void ask({ field: path, ids: missing }).then((page) => {
        for (const key of keys) asked.current.delete(key)
        // Not read: the button says how many are chosen.
        if (page === null) return
        const found = new Map(page.options.map(({ id, label }) => [id, label]))
        learn(missing.map((id) => [keyOf(path, id), found.get(id) ?? null]))
      })
    }
  }, [context, fields, filters, names, ask, learn])

  const nameOf = useCallback<NameOf>((field, id) => names.get(keyOf(field, id)), [names])
  const onNames = useCallback(
    (field: string, options: readonly NamedOption[]): void => {
      learn(options.map(({ id, label }) => [keyOf(field, id), label]))
    },
    [learn],
  )
  return { nameOf, onNames }
}
