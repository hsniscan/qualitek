import { createStandingRun, type StandingClient, type StandingRun } from './standing-run.ts'

// One for each table whose rules somebody has looked at, for as long as they are signed in (session/write-desk.ts).

export interface StandingRuns {
  readonly of: (project: string, table: string, person: string) => StandingRun
  /** This person puts the rules of the table to the records no more. */
  readonly withdraw: (project: string, table: string, person: string) => void
  /** Told when records of a project may have been written by rules; `writes` is then another number. */
  readonly subscribe: (listener: () => void) => () => void
  readonly writes: (project: string) => number
  /** Somebody else comes, or nobody: nothing further is sent, and what is there is forgotten. */
  readonly stop: () => void
}

export function createStandingRuns(client: StandingClient): StandingRuns {
  let runs: ReadonlyMap<string, StandingRun> = new Map()
  let writes: ReadonlyMap<string, number> = new Map()
  const listeners = new Set<() => void>()
  const keyOf = (project: string, table: string, person: string): string =>
    [person, project, table].join(' ')
  return {
    of: (project, table, person) => {
      const key = keyOf(project, table, person)
      const known = runs.get(key)
      if (known !== undefined) return known
      const onWritten = (): void => {
        writes = new Map([...writes, [project, (writes.get(project) ?? 0) + 1]])
        for (const listener of [...listeners]) listener()
      }
      const made = createStandingRun({ client, person, project, table, onWritten })
      runs = new Map([...runs, [key, made]])
      return made
    },
    withdraw: (project, table, person) => runs.get(keyOf(project, table, person))?.withdraw(),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    writes: (project) => writes.get(project) ?? 0,
    stop: () => {
      for (const run of runs.values()) run.stop()
      runs = new Map()
    },
  }
}
