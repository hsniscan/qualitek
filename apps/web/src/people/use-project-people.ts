import { useCallback } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { ProjectPeople, ProjectPeopleClient } from '../api/project-people-client.ts'
import type { ProjectView } from '../api/projects-client.ts'
import { useLoaded, type LoadedStore, type Refresh } from './use-loaded.ts'

/** The answer about the people of a project. */
export interface ProjectPeopleRead {
  readonly people: ProjectPeople
  /** When it was read: "3 days left" counts from here. */
  readonly readAt: number
}

/** Everything the people page of a project shows. */
export interface ProjectPeopleData extends ProjectPeopleRead {
  /** Status and time zone: the people answer does not carry them. */
  readonly project: ProjectView['project']
}

export type RefreshProjectPeople = Refresh<ProjectPeopleRead>

/**
 * `renewProject`: what is done to people can change what the person may do and whether the
 * installation can still be undone, and both are in the record of the project.
 */
export function useProjectPeople(
  client: ProjectPeopleClient,
  projectId: string,
  renewProject: () => void,
): LoadedStore<ProjectPeopleRead> {
  const load = useCallback(async (): Promise<ApiResult<ProjectPeopleRead>> => {
    const people = await client.projectPeople(projectId)
    return people.ok ? { ok: true, data: { people: people.data, readAt: Date.now() } } : people
  }, [client, projectId])
  return useLoaded(load, renewProject)
}
