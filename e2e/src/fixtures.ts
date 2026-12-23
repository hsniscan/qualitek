import { expect, test as base, type BrowserContextOptions } from '@playwright/test'
import { openInstallation, type Installation } from './installation.ts'
import { watch, type Visitor } from './visitor.ts'

export { expect }

export interface InstallationOptions {
  /**
   * The file's own installation: a new database, API and web server. Every file names one. It
   * also keeps the real limit of ten registrations an hour from one address out of the way
   * without loosening it: a file that needs more people than that is two files.
   */
  readonly installationName: string
  /** A folder of made-up packages (MADE_UP_PACKAGES) in the place of the ready ones. */
  readonly packagesFolder: string | null
}

interface WorkerFixtures extends InstallationOptions {
  readonly installation: Installation
}

interface TestFixtures {
  readonly baseURL: string
  /** Opens a browser for one more person. */
  readonly visitor: (options?: BrowserContextOptions) => Promise<Visitor>
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  installationName: ['', { option: true, scope: 'worker' }],
  packagesFolder: [null, { option: true, scope: 'worker' }],
  installation: [
    async ({ installationName, packagesFolder }, use) => {
      if (installationName === '') {
        throw new Error("Name the file's installation: test.use({ installationName: '…' })")
      }
      const installation = await openInstallation(installationName, packagesFolder)
      await use(installation)
      await installation.close()
    },
    { scope: 'worker', timeout: 60_000 },
  ],

  baseURL: async ({ installation }, use) => {
    await use(installation.origin)
  },

  visitor: async ({ browser, baseURL }, use) => {
    const visitors: Visitor[] = []
    await use(async (options = {}) => {
      const visitor = await watch(await browser.newContext({ baseURL, ...options }))
      visitors.push(visitor)
      return visitor
    })
    const problems = (await Promise.all(visitors.map((visitor) => visitor.problems()))).flat()
    await Promise.all(visitors.map(({ context }) => context.close()))
    expect(problems, 'console errors, exceptions and refusals nobody expected').toEqual([])
  },
})
