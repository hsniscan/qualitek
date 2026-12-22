import { useCallback } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { ProjectPeople, ProjectPeopleClient } from '../api/project-people-client.ts'
import type { ProjectsClient, ProjectView } from '../api/projects-client.ts'
import { useLoaded, type LoadedStore, type Refresh } from './use-loaded.ts'

/** Everything the people page of a project shows, read together. */
export interface ProjectPeopleData {
  readonly people: ProjectPeople
  /** Name, status and time zone: the people answer does not carry them. */
  readonly project: ProjectView['project']
  /** When it was read: "3 days left" counts from here. */
  readonly readAt: number
}

export type RefreshProjectPeople = Refresh<ProjectPeopleData>

export function useProjectPeople(
  client: ProjectPeopleClient,
  projects: ProjectsClient,
  projectId: string,
): LoadedStore<ProjectPeopleData> {
  const load = useCallback(async (): Promise<ApiResult<ProjectPeopleData>> => {
    const [people, view] = await Promise.all([
      client.projectPeople(projectId),
      projects.get(projectId),
    ])
    if (!people.ok) return people
    if (!view.ok) return view
    return {
      ok: true,
      data: { people: people.data, project: view.data.project, readAt: Date.now() },
    }
  }, [client, projects, projectId])
  return useLoaded(load)
}
