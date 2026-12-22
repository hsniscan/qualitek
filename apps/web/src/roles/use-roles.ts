import { useCallback } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { ProjectsClient, ProjectView } from '../api/projects-client.ts'
import type { ProjectRoles, RolesClient } from '../api/roles-client.ts'
import { useLoaded, type LoadedStore } from '../people/use-loaded.ts'

/** Everything the "Roles" page shows, read together. */
export interface RolesData {
  readonly roles: ProjectRoles
  /** Name and time zone: the roles do not carry them. */
  readonly project: ProjectView['project']
}

export function useRoles(
  client: RolesClient,
  projects: ProjectsClient,
  projectId: string,
): LoadedStore<RolesData> {
  const load = useCallback(async (): Promise<ApiResult<RolesData>> => {
    const [roles, view] = await Promise.all([
      client.projectRoles(projectId),
      projects.get(projectId),
    ])
    if (!roles.ok) return roles
    if (!view.ok) return view
    return { ok: true, data: { roles: roles.data, project: view.data.project } }
  }, [client, projects, projectId])
  return useLoaded(load)
}
