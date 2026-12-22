import { describe, expect, it } from 'vitest'
import type { ErrorCode, InstallProblem } from '../api/contract.ts'
import { LOCALES, translator, type Locale } from '../messages.ts'
import { CATALOG } from '../test/fixtures.ts'
import { installErrorLines, packageNames } from './install-text.ts'

const linesFor = (
  locale: Locale,
  code: ErrorCode,
  problems?: readonly InstallProblem[],
): readonly string[] =>
  installErrorLines(
    translator(locale),
    { code, fields: [], retryAfterSeconds: null, ...(problems === undefined ? {} : { problems }) },
    packageNames(CATALOG, locale),
  )

const rejected = (locale: Locale, problems: readonly InstallProblem[]): readonly string[] =>
  linesFor(locale, 'install_rejected', problems)

describe('why an installation was refused', () => {
  // The exact sentences of decision 0012, section 9.
  it.each<[InstallProblem, string, string]>([
    [
      { code: 'requirement_missing', package: 'walls', requires: 'base' },
      '“Duvar” paketi “Zemin” paketi olmadan kurulamaz.',
      'The “Walls” package cannot be installed without “Ground”.',
    ],
    [
      { code: 'major_mismatch', package: 'walls', requires: 'base', major: '1', found: '2.0.0' },
      '“Duvar” paketi “Zemin” paketinin 1 sürümünü istiyor; katalogdaki 2.0.0.',
      '“Walls” needs version 1 of “Ground”; the catalogue has 2.0.0.',
    ],
    [
      {
        code: 'id_collision',
        section: 'modules',
        id: 'tasks',
        package: 'walls',
        installedBy: 'base',
      },
      '“Duvar” paketi kurulamadı: “tasks” kimliği (modules) zaten “Zemin” paketinden geliyor.',
      '“Walls” cannot be installed: the id “tasks” (modules) already comes from “Ground”.',
    ],
    [
      { code: 'field_collision', package: 'walls', recordType: 'task', fields: ['due', 'note'] },
      '“Duvar” paketi “task” kaydına zaten var olan alanları eklemek istiyor: due, note.',
      '“Walls” tries to add fields that already exist on “task”: due, note.',
    ],
    [
      { code: 'no_admin_role' },
      'Seçilen paketlerde projeyi yönetebilecek bir rol yok.',
      'The selected packages contain no role that can manage the project.',
    ],
    [
      { code: 'definition_too_large' },
      'Paketler kurulamadı. Lütfen bize bildirin.',
      'The packages could not be installed. Please report this to us.',
    ],
    [
      { code: 'invalid_definition' },
      'Paketler kurulamadı. Lütfen bize bildirin.',
      'The packages could not be installed. Please report this to us.',
    ],
  ])('explains %j in both languages', (problem, tr, en) => {
    expect(rejected('tr', [problem])).toEqual([tr])
    expect(rejected('en', [problem])).toEqual([en])
  })

  it('shows every problem, and the same sentence only once', () => {
    expect(
      rejected('tr', [
        { code: 'requirement_missing', package: 'roof', requires: 'base' },
        { code: 'requirement_missing', package: 'roof', requires: 'walls' },
        { code: 'definition_too_large' },
        { code: 'invalid_definition' },
      ]),
    ).toHaveLength(3)
  })

  it('falls back to the id of a package the catalogue does not name', () => {
    expect(
      rejected('tr', [{ code: 'requirement_missing', package: 'gone', requires: 'base' }]),
    ).toEqual(['“gone” paketi “Zemin” paketi olmadan kurulamaz.'])
  })

  it.each(LOCALES)('still says something when no problem is readable (%s)', (locale) => {
    expect(rejected(locale, [])).toEqual([translator(locale)('error_install_rejected')])
  })
})

describe('other failures while installing or undoing', () => {
  // Decision 0012, sections 6 and 9. The page has read the project again by then, so no sentence
  // asks for a reload.
  it.each<[ErrorCode, string, string]>([
    [
      'forbidden',
      'Bunu yalnız firma hesabının sahibi yapabilir.',
      'Only the owner of the company account can do this.',
    ],
    [
      'not_found',
      'Proje bulunamadı ya da bu projeye erişiminiz yok.',
      'The project was not found, or you do not have access to it.',
    ],
    [
      'member_inactive',
      'Bu projedeki üyeliğiniz pasif olduğu için paket kuramazsınız.',
      'You cannot install packages because your membership in this project is inactive.',
    ],
    [
      'already_installed',
      'Bu projeye paketler zaten kurulmuş.',
      'Packages are already installed in this project.',
    ],
    [
      'install_reverted',
      'Bu kurulum geri alınmış. Paketleri yeniden seçip kurabilirsiniz.',
      'This installation was undone. You can choose and install packages again.',
    ],
    [
      'install_limit_reached',
      'Bu projeye en çok 5 kez paket kurulabilir.',
      'Packages can be installed in this project at most 5 times.',
    ],
    [
      'install_in_use',
      'Projede veri ya da başka üyeler olduğu için kurulum geri alınamaz.',
      'The installation cannot be undone because the project holds data or other members.',
    ],
    [
      'revert_limit_reached',
      'Bu projenin son kurulum hakkı kullanıldı; kurulum geri alınamaz. Farklı paketler gerekiyorsa yeni bir proje açın.',
      'This project has used its last installation; it cannot be undone. If you need different packages, create a new project.',
    ],
    [
      'state_changed',
      'Proje bu sırada değişti. Son durumuna bakıp yeniden deneyin.',
      'The project changed in the meantime. Check how it looks now and try again.',
    ],
    [
      'already_reverted',
      'Bu kurulum zaten geri alınmış.',
      'This installation has already been undone.',
    ],
    [
      'install_not_current',
      'Bu kurulum artık projenin geçerli kurulumu değil. Projede bir rol değiştirildiyse kurulum bir daha geri alınamaz. Projenin son durumuna bakın.',
      "This is no longer the project's current installation. Once a role of the project has been changed, the installation can no longer be undone. Check how the project looks now.",
    ],
    [
      'project_archived',
      'Arşivlenmiş projede paket kurulamaz ve kurulum geri alınamaz.',
      'Packages cannot be installed or undone in an archived project.',
    ],
    [
      'conflict',
      'Bu istek başka bir işlemle çakıştı. Projenin son durumuna bakıp yeniden deneyin.',
      'This request clashed with another one. Check how the project looks now and try again.',
    ],
    [
      'rate_limited',
      'Çok sık denediniz. Lütfen biraz sonra yeniden deneyin.',
      'Too many attempts. Please try again a little later.',
    ],
  ])('says %s as decided', (code, tr, en) => {
    expect(linesFor('tr', code)).toEqual([tr])
    expect(linesFor('en', code)).toEqual([en])
  })
})
