// TypeScript counterpart of tools/validate.py.
// Usage: node scripts/definition-validate.ts <definition.json> [--role-members members.json] [--role-scopes]
//        node scripts/definition-validate.ts --package packages/<id> [--role-members members.json] [--role-scopes]
// Exit code 0 when no errors, 1 otherwise; the report lines equal the Python tool's.
import { parseArgs } from 'node:util'
import { countErrors, renderError } from '../libs/definition/src/index.ts'
import type { DefinitionError, ValidateOptions } from '../libs/definition/src/index.ts'
import {
  readRoleMembers,
  validateDefinitionFile,
  validatePackageFolder,
} from '../libs/definition/src/node/index.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    package: { type: 'string' },
    'role-members': { type: 'string' },
    'role-scopes': { type: 'boolean', default: false },
  },
})
const target = values.package ?? positionals[0]
if (target === undefined || (values.package !== undefined) === positionals.length > 0) {
  process.stderr.write(
    'usage: definition-validate (<definition.json> | --package <folder>) [--role-members file] [--role-scopes]\n',
  )
  process.exit(2)
}

function run(): DefinitionError[] {
  let options: ValidateOptions = { roleScopes: values['role-scopes'] }
  if (values['role-members'] !== undefined) {
    const members = readRoleMembers(values['role-members'])
    if ('kind' in members) return [members as DefinitionError]
    options = { ...options, roleMembers: members }
  }
  return values.package !== undefined
    ? validatePackageFolder(values.package, options)
    : validateDefinitionFile(target ?? '', options)
}

const errors = run()
const label = values.package !== undefined ? `package ${values.package}` : target
if (errors.length === 0) {
  process.stdout.write(`OK: ${label} is valid (schema + cross-references + ownership)\n`)
} else {
  process.stdout.write(`FAILED: ${String(countErrors(errors))} error(s) in ${label}\n`)
  for (const e of errors) process.stdout.write(`  - ${renderError(e)}\n`)
  process.exit(1)
}
