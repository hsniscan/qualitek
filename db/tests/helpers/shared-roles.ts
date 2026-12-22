// The runner and its role setup for tests that call them directly. Roles belong to the whole
// server, so another test run can be changing them at the same moment (see pastRoleCollisions);
// every other error, the expected refusals included, comes through as it is.
import { ensureAppRoles as realEnsureAppRoles } from '../../src/app-role.ts'
import { migrate as realMigrate } from '../../src/migrator.ts'
import { pastRoleCollisions } from '../../src/testing/scratch.ts'

export const ensureAppRoles = (
  ...args: Parameters<typeof realEnsureAppRoles>
): ReturnType<typeof realEnsureAppRoles> => pastRoleCollisions(() => realEnsureAppRoles(...args))

export const migrate = (...args: Parameters<typeof realMigrate>): ReturnType<typeof realMigrate> =>
  pastRoleCollisions(() => realMigrate(...args))
