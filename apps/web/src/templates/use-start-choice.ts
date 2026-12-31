import { useCallback, useState } from 'react'
import type { AccountTemplate, TemplatesClient } from '../api/templates-client.ts'
import { useLoaded, type LoadedStore } from '../people/use-loaded.ts'
import { effectiveSelection, packagesToSend } from '../projects/package-selection.ts'
import type { Catalog } from '../projects/use-packages.ts'
import type { StartPlan } from './start-plan.ts'

const NONE: readonly AccountTemplate[] = []

/** The templates of a company account; asked for only while `needed`. */
export function useAccountTemplates(
  client: Pick<TemplatesClient, 'accountTemplates'>,
  accountId: string,
  needed: boolean,
): LoadedStore<readonly AccountTemplate[]> {
  const load = useCallback(
    () =>
      needed
        ? client.accountTemplates(accountId)
        : Promise.resolve({ ok: true, data: NONE } as const),
    [client, accountId, needed],
  )
  return useLoaded(load)
}

export type StartKind = StartPlan['kind']

/** The choice between packages and a template, in the new project form and on a project without packages. */
export interface StartChoice {
  readonly catalog: Catalog
  readonly templates: LoadedStore<readonly AccountTemplate[]>
  /** Whether there is anything to choose between: without templates the packages stand alone. */
  readonly isOffered: boolean
  readonly kind: StartKind
  readonly setKind: (kind: StartKind) => void
  /** Null until the person changes something: then every package is selected. */
  readonly selected: ReadonlySet<string> | null
  readonly setSelected: (selected: ReadonlySet<string>) => void
  /** The chosen template; undefined while none is, and when it has been removed. */
  readonly template: AccountTemplate | undefined
  readonly setTemplate: (id: string) => void
  /** What was chosen is there to be sent. */
  readonly isReady: boolean
  readonly plan: StartPlan
}

export function useStartChoice(
  catalog: Catalog,
  templates: LoadedStore<readonly AccountTemplate[]>,
  /** What an attempt that did not go through was made with. */
  initial: StartPlan | null,
): StartChoice {
  const [wanted, setKind] = useState<StartKind>(initial?.kind ?? 'packages')
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(
    initial?.kind === 'packages' ? new Set(initial.packages) : null,
  )
  const [templateId, setTemplate] = useState(
    initial?.kind === 'template' ? initial.templateId : null,
  )
  const { loaded } = templates
  const list = loaded.kind === 'ready' ? loaded.data : NONE
  // While they are read again, or for the first time, what was chosen stays chosen. What an attempt was made with stays
  // also when they cannot be read: the packages are not put in its place for them.
  const isWaiting =
    loaded.kind !== 'ready' &&
    (initial?.kind === 'template' || (loaded.kind === 'loading' && wanted === 'template'))
  const isOffered = list.length > 0 || isWaiting
  const kind = isOffered ? wanted : 'packages'
  // One alone needs no choosing; but one that takes the place of the chosen one is not chosen for them.
  const only = list.length === 1 ? list[0] : undefined
  // So it is held as if they had chosen it, from the moment they see it chosen.
  if (templateId === null && only !== undefined && kind === 'template') setTemplate(only.id)
  const template = templateId === null ? only : list.find(({ id }) => id === templateId)
  const { offered } = catalog
  return {
    catalog,
    templates,
    isOffered,
    kind,
    setKind,
    selected,
    setSelected,
    template,
    setTemplate,
    isReady: kind === 'packages' ? offered.length > 0 : !isWaiting,
    plan:
      kind === 'packages'
        ? { kind, packages: packagesToSend(offered, effectiveSelection(offered, selected)) }
        : { kind, templateId: template?.id ?? '' },
  }
}
