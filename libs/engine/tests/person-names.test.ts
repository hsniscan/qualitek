// The names of people (decision 0019 §7). app_project_person_names gives the name of anybody of the project: whose name
// may be shown to whom is decided by the access layer before it is asked. One file calls it, so that nobody can go
// around that decision, and what the file takes is what only the decision makes (the wrapper comes with İş 5-3a).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT } from './support.ts'

const NAME = /app_project_person_names/iu
const FOLDERS = ['db/src', 'libs/definition/src', 'libs/engine/src', 'apps/api/src']

/** The text with its literals joined ('a' + 'b', `a${'b'}`), so that a name in pieces is found as well. */
const joined = (text: string): string =>
  text.replace(/['"`]\s*\+\s*['"`]/gu, '').replace(/\$\{\s*(['"`])(.*?)\1\s*\}/gu, '$2')
const names = (text: string): boolean => NAME.test(joined(text))

it('finds the name in one piece and in several', () => {
  for (const text of [
    'select * from public.app_project_person_names($1)',
    `const fn = 'app_project_person' + '_names'`,
    `const fn = "app_project" +\n  "_person_names"`,
    "sql`select * from app_project_${'person'}_names(1)`",
  ])
    expect(names(text), text).toBe(true)
  expect(names(`const a = 'app_project_people'`)).toBe(false)
})

/** Those of 5-3a: one file of the engine. Until it is there, none. */
const CALLER: readonly string[] = []

it('one file at most names the function that gives them', () => {
  const files = FOLDERS.flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .map((file) => `${folder}/${file.replaceAll('\\', '/')}`),
  )
  expect(files.length).toBeGreaterThan(50)
  expect(CALLER.length).toBeLessThanOrEqual(1)
  expect(files.filter((file) => names(readFileSync(join(ROOT, file), 'utf8')))).toEqual(CALLER)
})
