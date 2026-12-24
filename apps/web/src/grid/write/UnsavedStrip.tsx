import { useEffect, useState, type ReactElement } from 'react'
import type { Locale } from '../../messages.ts'
import { followLink, projectPath } from '../../routing/routing.ts'
import { cellsText } from './messages-cells.ts'
import type { WriteStores } from './write-stores.ts'

/** What is just being saved is not worth a word. */
const LASTS_MS = 1500

/** The projects of this person, for the names of those that have something unsaved. */
export interface KnownProjects {
  /** Names by id, of those they can open; null: not known yet. */
  readonly names: ReadonlyMap<string, string> | null
  /** Told when that has to be known. It keeps its identity. */
  readonly onNeeded: () => void
}

interface ProjectLinesProps {
  readonly locale: Locale
  /** How many cells, by project. */
  readonly cells: readonly (readonly [project: string, cells: number])[]
  readonly known: KnownProjects
  /** The project that is on the page: there is no way to it. */
  readonly shown: string | null
  /** Pressed: the way to the project. */
  readonly onGo?: () => void
  /** Leaves what is typed there; undefined: that is asked elsewhere. */
  readonly onLeave?: (project: string) => void
}

/** Each project by its name, with the way to it, where nothing of it is sent before it is opened. */
export function ProjectLines(props: ProjectLinesProps): ReactElement {
  const { locale, cells, known, shown, onGo, onLeave } = props
  const { names, onNeeded } = known
  useEffect(onNeeded, [onNeeded])
  return (
    <>
      {cells.map(([project, n]) => {
        const name = names === null ? cellsText(locale, 'project_unread') : names.get(project)
        return (
          <li key={project}>
            <span>
              {cellsText(locale, 'unsaved_in', {
                n,
                project: name ?? cellsText(locale, 'project_unnamed'),
              })}
            </span>
            {name === undefined || project === shown ? null : (
              <a
                href={projectPath(project)}
                onClick={(event) => {
                  onGo?.()
                  followLink(event)
                }}
              >
                {cellsText(locale, 'go_to_project')}
              </a>
            )}
            {onLeave === undefined ? null : (
              <button
                type="button"
                className="button-quiet"
                onClick={() => {
                  onLeave(project)
                }}
              >
                {cellsText(locale, 'leave')}
              </button>
            )}
          </li>
        )
      })}
    </>
  )
}

export interface UnsavedStripProps {
  readonly locale: Locale
  readonly stores: WriteStores
  /** The project whose table is on the page, which says all of this itself; null: there is none. */
  readonly shown: string | null
  readonly known: KnownProjects
}

/** Where cells are that are not saved: without a word of it the browser would hold the page back for nothing. */
export function UnsavedStrip(props: UnsavedStripProps): ReactElement | null {
  const { locale, stores, shown, known } = props
  const [all, setAll] = useState<ReadonlyMap<string, number>>(new Map())
  useEffect(() => {
    let timer: number | null = null
    const look = (): void => {
      timer = null
      setAll(stores.unsavedIn())
    }
    const soon = (): void => {
      timer ??= window.setTimeout(look, LASTS_MS)
    }
    soon()
    const stop = stores.watch(soon)
    return () => {
      stop()
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [stores])
  const cells = [...all].filter(([project]) => project !== shown)
  if (cells.length === 0) return null
  return (
    <ul className="unsaved-strip" role="status">
      <ProjectLines
        {...{ locale, cells, known, shown }}
        onLeave={(project) => {
          stores.of(project).dropAll()
          setAll(stores.unsavedIn())
        }}
      />
    </ul>
  )
}
