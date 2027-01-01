/**
 * A whole weld log uploaded into a project that has nothing but the option lists and the companies (decision 0034, X33),
 * in the Chrome of this computer, with the built site, the built server and a database of its own that it makes and
 * drops, as the browser tests have them (e2e/src). It needs the settings of the database server in the environment or in
 * .env, as those do.
 *
 *   node bench/import/end-to-end.ts                                   3,000 rows, both roles
 *   node bench/import/end-to-end.ts --rows 30000
 *   node bench/import/end-to-end.ts --rows 100000 --columns 100 --roles project_manager --beside
 *
 * --beside: somebody else adds a record every two seconds all the while. --again: the same file once more, which must
 * find every row as it is. The file is made up (weld-file.ts). Prints the steps, the requests and the memory of the tab,
 * and ends with 1 when what is in the database is not what the file says. Run it while nothing else uses the machine,
 * and no browser test either: they write into the same folder. Not part of CI.
 */
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { ownerConnection } from '../../db/src/config.ts'
import { settings } from '../../db/src/testing/index.ts'
import { COMPANY_NAMES, writeWeldFile, type WeldFile } from './weld-file.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { chromium } = createRequire(join(root, 'e2e', 'package.json'))('@playwright/test')
const pg = createRequire(join(root, 'db', 'package.json'))('pg')
/** Of the browser tests; not typed here, as they are written for the page as well. */
const e2e = (file: string): Promise<any> => import(new URL(`../../e2e/src/${file}.ts`, import.meta.url).href)

const { values: said } = parseArgs({
  options: {
    rows: { type: 'string', default: '3000' },
    columns: { type: 'string', default: '44' },
    roles: { type: 'string', default: 'project_manager,welding_engineer' },
    seed: { type: 'string', default: '1' },
    beside: { type: 'boolean', default: false },
    again: { type: 'boolean', default: false },
  },
})
const [rows, width, seed] = [Number(said.rows), Number(said.columns), Number(said.seed)]
const label = `bench-import-${String(process.pid)}`
const HOUR = 3_600_000
const BESIDE_MS = 2000
/** So many looks, ten in a second, at a page that does not go on: the Worker may be at work without a word. */
const STILL = 100 + rows / 50
/** What is not answered on the page: without the lists of options, which would be all there is to read. */
const ASKED = `[...document.querySelectorAll('dialog :is(fieldset, .import-asked, .paste-warn, [role="alert"])')]
  .map((one) => { const copy = one.cloneNode(true); copy.querySelectorAll('option').forEach((o) => o.remove()); return copy.textContent.trim() })
  .filter(Boolean).join(' | ').slice(0, 1500)`
const WIDE = { viewport: { width: 1440, height: 900 } }

const { default: buildAll } = await e2e('build')
const { DATABASE_DIR } = await e2e('paths')
const { openInstallation } = await e2e('installation')
const { watch } = await e2e('visitor')
const { person } = await e2e('people')
const { accept, addParty, invite, openProject, register } = await e2e('requests')

const log = (text: string): void => {
  process.stdout.write(`${new Date().toTimeString().slice(0, 8)} ${text}\n`)
}
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} sn`
const wrong: string[] = []
function same(what: string, found: unknown, wanted: unknown): void {
  const isSame = JSON.stringify(found) === JSON.stringify(wanted)
  log(`  ${isSame ? 'tutuyor' : 'TUTMUYOR'}  ${what}: ${JSON.stringify(found)}${isSame ? '' : `, beklenen ${JSON.stringify(wanted)}`}`)
  if (!isSame) wrong.push(what)
}

/** The most memory the processes of the pages ever had, in MB: the Workers of a page are in its process. */
async function peakOf(browser: any): Promise<number> {
  const session = await browser.newBrowserCDPSession()
  const { processInfo } = await session.send('SystemInfo.getProcessInfo')
  await session.detach()
  const ids = processInfo.flatMap(({ type, id }: any) => (type === 'renderer' ? [id] : []))
  const asked = `Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { $_.PeakWorkingSet64 }`
  const told = execFileSync('powershell', ['-NoProfile', '-Command', asked], { encoding: 'utf8' })
  return Math.max(...told.split(/\s+/u).filter(Boolean).map(Number)) / 1024 / 1024
}

interface Asked {
  readonly kind: string
  readonly at: number
  readonly ms: number
  readonly sent: number
  readonly status: number
}
const KINDS: readonly (readonly [RegExp, string])[] = [
  [/\/import\/compare$/u, 'karşılaştırma'],
  [/\/import\/opens$/u, 'açılacaklar'],
  [/\/chunks\/\d+$/u, 'yazma parçası'],
]
function listen(page: any): Asked[] {
  const all: Asked[] = []
  page.on('requestfinished', async (request: any) => {
    const kind = KINDS.find(([path]) => path.test(new URL(request.url()).pathname))?.[1]
    if (kind === undefined) return
    const { startTime, responseEnd } = request.timing()
    const answer = await request.response()
    const sent = (request.postDataBuffer()?.length ?? 0) as number
    all.push({ kind, at: startTime, ms: responseEnd, sent, status: answer?.status() ?? 0 })
  })
  return all
}
const middle = (list: readonly number[]): number =>
  list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)] ?? NaN
function tellRequests(all: readonly Asked[]): void {
  for (const [, kind] of KINDS) {
    const these = all.filter((one) => one.kind === kind)
    if (these.length === 0) continue
    const good = these.filter(({ status }) => status < 400)
    const times = good.map(({ ms }) => ms)
    const tenth = Math.max(1, Math.floor(times.length / 10))
    log(
      `  ${kind}: ${String(these.length)} istek (${String(these.length - good.length)} geri çevrildi), ortanca ${middle(times).toFixed(0)} ms, en uzun ${Math.max(...times).toFixed(0)} ms, ` +
        `ilk onda bir ${middle(times.slice(0, tenth)).toFixed(0)} ms, son onda bir ${middle(times.slice(-tenth)).toFixed(0)} ms, toplam ${seconds(times.reduce((sum, ms) => sum + ms, 0))}, ` +
        `en büyük gövde ${(Math.max(...these.map(({ sent }) => sent)) / 1024).toFixed(0)} KB`,
    )
  }
}

interface Wait {
  readonly from: number
  readonly ms: number
}
/** When the writing began and ended, to tell who waited for it. */
let writing: readonly [number, number] = [Infinity, Infinity]
/** Somebody else of the same project at work: one record every two seconds, tried again as the page does when it is busy. */
function workBeside(visitor: any, projectId: string): { end: () => Promise<{ waits: Wait[]; busy: number }> } {
  const waits: Wait[] = []
  let [isOn, busy] = [true, 0]
  const { origin } = new URL(visitor.page.url())
  const at = `${origin}/api/projects/${projectId}/records/line/create`
  const working = (async () => {
    const me = await (await visitor.context.request.get(`${origin}/api/auth/me`)).json()
    for (let n = 1; isOn; n += 1) {
      const line = { line_no: `EL-${String(n).padStart(5, '0')}` }
      const data = { requestId: randomUUID(), person: me.data.user.id, id: randomUUID(), values: line }
      const from = performance.now()
      for (;;) {
        const answer = await visitor.context.request.post(at, { data, headers: { origin }, timeout: 120_000 })
        if (answer.ok()) break
        if (answer.status() !== 503) throw new Error(`beside: ${String(answer.status())} ${await answer.text()}`)
        busy += 1
        await sleep(200)
      }
      waits.push({ from, ms: performance.now() - from })
      await sleep(BESIDE_MS)
    }
  })()
  // Told where it is ended; until then nobody waits for it.
  working.catch(() => undefined)
  return {
    end: async () => {
      isOn = false
      await working
      return { waits, busy }
    },
  }
}

async function inDatabase<T>(work: (query: (sql: string, values: unknown[]) => Promise<any[]>) => Promise<T>): Promise<T> {
  const name = readdirSync(DATABASE_DIR).find(
    (one) => readFileSync(join(DATABASE_DIR, one), 'utf8').trim() === label,
  )
  if (name === undefined) throw new Error('the database of this run is not known')
  const client = new pg.Client(ownerConnection(settings().owner, name))
  await client.connect()
  try {
    return await work(async (sql, values) => (await client.query(sql, values)).rows)
  } finally {
    await client.end()
  }
}

/** What is in the database against what the file says. */
const compareAll = (projectId: string, file: WeldFile, beside: number): Promise<void> =>
  inDatabase(async (query) => {
    const types = await query(
      `select type, count(*)::int as n from record where project_id = $1 and deleted_at is null group by type`,
      [projectId],
    )
    const has = Object.fromEntries(types.map(({ type, n }) => [type, n]))
    const { company, line, ...others } = file.has
    for (const [type, n] of Object.entries(others)) same(type, has[type] ?? 0, n)
    same('line (yanda yazılanlarla)', has['line'] ?? 0, line + beside)
    const parties = await query(
      `select p.name, count(r.id)::int as n from party p
         left join record r on r.party_id = p.id and r.type = 'weld' and r.deleted_at is null
        where p.project_id = $1 and p.name = any($2) group by p.name order by p.name`,
      [projectId, COMPANY_NAMES],
    )
    same('firma', parties.length, company)
    same('firma başına weld', Object.fromEntries(parties.map(({ name, n }) => [name, n])), file.weldsOf)
    const links = await query(
      `select l.field, count(*)::int as n from record_link l join record r on r.id = l.from_id
        where l.project_id = $1 and l.deleted_at is null and r.type = 'weld' group by l.field order by l.field`,
      [projectId],
    )
    same('weld bağları', Object.fromEntries(links.map(({ field, n }) => [field, n])), {
      ...{ iso: file.has.weld, line: file.has.weld, spool: file.has.weld, welders: file.welderPlaces },
    })
    const [of] = await query(
      `select count(*) filter (where data->>'weld_date' is not null)::int as weld_date,
              count(*) filter (where data->>'fitup_date' is not null)::int as fitup_date,
              count(*) filter (where data->>'vt_result' = 'acc')::int as vt_result,
              count(*) filter (where data->>'size_inch' is not null)::int as size_inch
         from record where project_id = $1 and type = 'weld' and deleted_at is null`,
      [projectId],
    )
    const wanted = ['weld_date', 'fitup_date', 'vt_result', 'size_inch']
    same('dolu hücreler', of, Object.fromEntries(wanted.map((path) => [path, file.filled[path] ?? 0])))
    const [run] = await query(
      `select texts, refused, changed, opened from import_run where project_id = $1 and status = 'done' order by created_at limit 1`,
      [projectId],
    )
    const all = Object.values(others).reduce((sum, n) => sum + n, line)
    // No WPS is in the project and a weld log opens none (decision 200): its number stays, red.
    same('yükleme', run, { texts: file.filled['wps'] ?? 0, refused: 0, changed: 0, opened: all })
  })

async function upload(visitor: any, browser: any, file: string, made: WeldFile): Promise<void> {
  const { page } = visitor
  const dialog = page.getByRole('dialog')
  const asked = listen(page)
  const steps: { name: string; ms: number; peak: number }[] = []
  const button = (name: string | RegExp): any => dialog.getByRole('button', { name, exact: typeof name === 'string' })
  /** As the page stands; asked as text, since this file is not written for a page. */
  const look = (): Promise<{ title: string; isBusy: boolean; alert: string }> =>
    page.evaluate(`(() => {
      const of = (what) => document.querySelector('dialog ' + what)
      return {
        title: of('h2')?.textContent ?? '',
        isBusy: of('[role="progressbar"]') !== null,
        alert: of('[role="alert"]')?.textContent ?? '',
      }
    })()`)
  /** Until one of the headings stands over a page that can be answered. */
  const until = async (...names: readonly string[]): Promise<string> => {
    let still = 0
    const from = Date.now()
    for (;;) {
      const { title: now, isBusy, alert } = await look()
      if (!isBusy && names.includes(now)) return now
      const isOver = ['Yükleme yarım kaldı', 'Yükleme durdu'].includes(now)
      if (isOver || alert !== '' || Date.now() - from > HOUR) {
        await page.screenshot({ path: join(folder, 'stopped.png') })
        throw new Error(`waited for ${names.join(', ')}; there is “${now}”: ${alert}`)
      }
      // Another page than the one that was to come stands there and waits for an answer.
      still = isBusy || now === '' ? 0 : still + 1
      if (still > STILL) {
        await page.screenshot({ path: join(folder, 'stopped.png') })
        const text: string = await page.evaluate(ASKED)
        throw new Error(`waited for ${names.join(', ')}; “${now}” asks something: ${text}`)
      }
      await sleep(100)
    }
  }
  const step = async (name: string, from: number): Promise<void> => {
    const ms = performance.now() - from
    const peak = await peakOf(browser)
    steps.push({ name, ms, peak })
    log(`  ${name}: ${seconds(ms)}, sekmenin o ana kadarki en yüksek belleği ${peak.toFixed(0)} MB`)
  }
  const choose = async (): Promise<number> => {
    await page.getByRole('button', { name: 'Excel yükle', exact: true }).click()
    const input = dialog.locator('input[type="file"]')
    await input.waitFor({ state: 'attached' })
    const from = performance.now()
    await input.setInputFiles(file)
    return from
  }

  // The longest time in which the page could not answer, step by step.
  await page.evaluate(`(() => {
    window.longest = 0
    new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) window.longest = Math.max(window.longest, duration)
    }).observe({ type: 'longtask' })
  })()`)
  let from = await choose()
  await until('Hangi sütun nereye yazılsın?')
  await step('okuma (dosya seçilince, eşleme sayfası gelene kadar)', from)
  from = performance.now()
  const [byHand, closed]: [string[], string[]] = [[], []]
  for (const { heading, path } of made.columns) {
    const select = dialog.getByLabel(new RegExp(`^${heading.replace(/[()/]/gu, '\\$&')}:`, 'u'))
    const now: string = await select.first().inputValue()
    if (path === null || now === path) continue
    if (await select.first().locator(`option[value="${path}"]`).isDisabled()) {
      closed.push(heading)
      continue
    }
    // The page takes one answer at a time.
    let isTaken = false
    for (let n = 1; n <= 3 && !isTaken; n += 1) {
      await select.first().selectOption(path)
      await sleep(300)
      isTaken = (await select.first().inputValue()) === path
      if (isTaken && n > 1) log(`  “${heading}” ancak ${String(n)}. seçişte yerleşti`)
    }
    ;(isTaken ? byHand : closed).push(heading)
  }
  log(`  elle eşlenen sütunlar: ${byHand.length === 0 ? 'yok' : byHand.join(', ')}`)
  log(`  eşlenemeyen (role kapalı) sütunlar: ${closed.length === 0 ? 'yok' : closed.join(', ')}`)
  await step('eşleme (betiğin seçtikleri; insanın süresi değil)', from)
  from = performance.now()
  await button('Karşılaştır').click()
  await until('Programda olmayanlar')
  await step('karşılaştırma (“Programda olmayanlar” gelene kadar)', from)
  log(`  ${(await dialog.locator('.paste-body').innerText()).replace(/\s+/gu, ' ').slice(0, 600)}`)
  await page.screenshot({ path: join(folder, 'opens.png') })
  const revision = dialog.getByLabel(/Revision/u)
  if ((await revision.count()) > 0) await revision.fill('0')
  from = performance.now()
  await button('Devam').click()
  await until('Karşılaştırma')
  await step('açılacaklarla yeniden karşılaştırma', from)
  log(`  ${(await dialog.locator('.paste-body').innerText()).replace(/\s+/gu, ' ').slice(0, 400)}`)
  await page.screenshot({ path: join(folder, 'compared.png') })
  from = performance.now()
  await button(/kaydı yaz$/u).click()
  await until('Yükleme bitti')
  writing = [from, performance.now()]
  await step('yazma (açılanlarla birlikte)', from)
  await page.screenshot({ path: join(folder, 'done.png') })
  tellRequests(asked)
  if (said.again === true) {
    asked.length = 0
    await button('Tabloya dön').click()
    from = await choose()
    await until('Karşılaştırma')
    await step('aynı dosya ikinci kez, sonuca kadar', from)
    const text: string = (await dialog.locator('.paste-body').innerText()).replace(/\s+/gu, ' ')
    const number = new Intl.NumberFormat('tr').format(rows)
    same('ikinci yüklemede hepsi aynı', text.includes(`${number} aynı, atlanacak`), true)
    same('ikinci yüklemede yazılacak yok', await button(/kaydı yaz$/u).isDisabled(), true)
    tellRequests(asked)
  }
  const longest: number = await page.evaluate('window.longest')
  log(`  sayfanın en uzun donması ${longest.toFixed(0)} ms; toplam ${seconds(steps.reduce((sum, { ms }) => sum + ms, 0))}`)
}

const folder = join(root, 'bench', 'import', 'dist')
mkdirSync(folder, { recursive: true })
const file = join(folder, `ornek-weld-log-${String(rows)}-${String(width)}.xlsx`)
const made = writeWeldFile(file, { rows, columns: width, seed })
log(
  `${String(rows)} satır, ${String(width)} sütun, ${String(made.cells)} dolu hücre, ${(made.bytes / 1024 / 1024).toFixed(1)} MB (açılmış ${(made.inflated / 1024 / 1024).toFixed(0)} MB)`,
)
log(`dosyada: ${JSON.stringify(made.has)}`)

const removeBuild = await buildAll()
try {
  const installation = await openInstallation(label)
  try {
    for (const role of (said.roles ?? '').split(',')) {
      log(`\n${role}`)
      // One browser for each: what a tab took before is not counted.
      const browser = await chromium.launch({ channel: 'chrome', args: ['--lang=tr'] })
      try {
        const visitor = async (): Promise<any> => {
          const own = { baseURL: installation.origin, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', ...WIDE }
          const one = await watch(await browser.newContext(own))
          one.mayBeBusy()
          return one
        }
        const owner = await visitor()
        await register(owner, person('Ada Örnek'))
        const names = { account: `Örnek Montaj ${role}`, project: 'Deneme Sahası' }
        const project = await openProject(owner, names)
        const ours = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
        for (const name of COMPANY_NAMES) await addParty(owner, project, name, 'subcontractor')
        const joins = async (who: string, as: string): Promise<any> => {
          const [other, guest] = [await visitor(), person(who)]
          await register(other, guest)
          await accept(other, await invite(owner, project, guest.email, { partyId: ours, roleKeys: [as] }))
          return other
        }
        const uploader = await joins('Nil Örnek', role)
        await uploader.page.goto(`/projects/${project.projectId}/m/weld_log`)
        const beside = said.beside === true ? workBeside(await joins('Can Deneme', 'project_manager'), project.projectId) : null
        let waits: Wait[] = []
        try {
          await upload(uploader, browser, file, made)
        } finally {
          const told = await beside?.end()
          if (told !== undefined) {
            waits = told.waits
            const tell = (when: string, these: readonly Wait[]): void => {
              const times = these.map(({ ms }) => ms)
              if (times.length > 0)
                log(
                  `  yanda yazan, ${when}: ${String(times.length)} kayıt, ortanca ${middle(times).toFixed(0)} ms, en uzun bekleyiş ${Math.max(...times).toFixed(0)} ms`,
                )
            }
            const isIn = ({ from, ms }: Wait): boolean => from + ms > writing[0] && from < writing[1]
            tell('yazma sürerken', waits.filter(isIn))
            tell('öteki zamanlarda', waits.filter((one) => !isIn(one)))
            log(`  yanda yazanın aldığı “meşgul” cevabı: ${String(told.busy)}`)
          }
        }
        await compareAll(project.projectId, made, waits.length)
        const problems: string[] = await uploader.problems()
        if (problems.length > 0) wrong.push(...problems)
        for (const one of problems) log(`  sayfada hata: ${one}`)
      } finally {
        await browser.close()
      }
    }
  } finally {
    await installation.close()
  }
} finally {
  await removeBuild()
}
log(wrong.length === 0 ? 'hepsi tutuyor' : `TUTMAYAN: ${wrong.join('; ')}`)
if (wrong.length > 0) process.exitCode = 1
