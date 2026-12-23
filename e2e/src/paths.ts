import { join } from 'node:path'

// Where things are. Everything the tests write goes under dist/.

export const E2E_DIR = join(import.meta.dirname, '..')
export const API_DIR = join(E2E_DIR, '..', 'apps', 'api')
export const WEB_DIR = join(E2E_DIR, '..', 'apps', 'web')
export const LOG_DIR = join(E2E_DIR, 'dist', 'logs')
/**
 * One file for each scratch database that is there now, named after it. Not among the logs, which
 * the next run deletes: what is left here is the only trace of a database that was left behind.
 */
export const DATABASE_DIR = join(E2E_DIR, 'dist', 'databases')

/** Set by the global setup for the workers: the folder this run built the web app into. */
export const WEB_BUILD_VARIABLE = 'E2E_WEB_BUILD'

/** Packages nobody works with, for what no ready package shows yet. */
export const MADE_UP_PACKAGES = join(E2E_DIR, '..', 'tools', 'fixtures', 'made_up_packages')
