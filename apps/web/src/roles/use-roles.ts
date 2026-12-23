import { useCallback } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { ProjectRoles, RolesClient } from '../api/roles-client.ts'
import { useLoaded, type LoadedStore } from '../people/use-loaded.ts'

/** The answer about the roles of a project. */
export interface RolesData {
  readonly roles: ProjectRoles
}

/**
 * `renewProject`: a role change can change the menu of the person who makes it, and after the first
 * one the installation can no longer be undone; both are in the record of the project.
 */
export function useRoles(
  client: RolesClient,
  projectId: string,
  renewProject: () => void,
): LoadedStore<RolesData> {
  const load = useCallback(async (): Promise<ApiResult<RolesData>> => {
    const roles = await client.projectRoles(projectId)
    return roles.ok ? { ok: true, data: { roles: roles.data } } : roles
  }, [client, projectId])
  return useLoaded(load, renewProject)
}
