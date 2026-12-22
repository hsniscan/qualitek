// The people level on the project page (decision 0013 §12, `access.peopleLevel`). It only decides
// whether the page shows its "people" button; every people route asks the database again.
import { dbErrorContext, sqlstateOf } from '../db-error.ts'
import type { Logger } from '../logger.ts'
import type { PeopleStore } from './people-store.ts'
import type { PeopleLevel } from './views.ts'

/** SQLSTATE undefined_function. */
const UNDEFINED_FUNCTION = '42883'

/**
 * The level, or null on a database whose migrations do not have app_project_people_level yet: the
 * project page must open there as it did before. Remove this once that migration is on the main
 * branch (3d-5 makes the field required); any other error is thrown on. Called before the scope
 * opens, because inside it the failed statement would end the transaction.
 */
export async function peopleLevelIfKnown(
  store: PeopleStore,
  logger: Logger,
  tokenHash: Buffer,
  projectId: string,
): Promise<PeopleLevel | null> {
  try {
    return await store.projectLevel(tokenHash, projectId)
  } catch (error) {
    if (sqlstateOf(error) !== UNDEFINED_FUNCTION) throw error
    logger.warn('people level not available', { projectId, ...dbErrorContext(error) })
    return null
  }
}
