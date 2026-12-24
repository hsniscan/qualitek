import { defineConfig } from '@playwright/test'
import type { InstallationOptions } from './src/fixtures.ts'

// Browser tests of the whole product: the built web app, the built API and a real PostgreSQL
// (decision 0016). Everything the run writes is under dist/, which git, ESLint and Prettier skip.

const CI = process.env['CI'] !== undefined
const MINUTE = 60_000

export default defineConfig<object, InstallationOptions>({
  testDir: 'tests',
  outputDir: 'dist/test-results',
  globalSetup: './src/build.ts',
  // One worker per file and one installation per worker; the tests of a file run one by one.
  fullyParallel: false,
  workers: CI ? 2 : 4,
  // A test that passes only the second time is a fault to look into, not a pass.
  retries: 0,
  forbidOnly: CI,
  timeout: MINUTE,
  globalTimeout: 5 * MINUTE,
  expect: { timeout: 10_000 },
  reporter: CI ? [['list'], ['github']] : [['list']],
  use: {
    // The Chrome that is already on the computer; Playwright downloads no browser.
    channel: 'chrome',
    // `locale` is what pages are told. In which order a date box takes day and month is the language of
    // the browser itself: the switch says it on Windows, the variable on Linux.
    launchOptions: { args: ['--lang=tr'], env: { ...process.env, LANGUAGE: 'tr' } },
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
})
