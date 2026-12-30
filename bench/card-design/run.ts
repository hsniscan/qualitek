// Measures "Kartı düzenle" (decision 0032, 7c, criterion D13) in the Chrome of this computer, with the built site, the
// built server and a database of its own that it makes and drops, as the browser tests have them (e2e/src):
//
//   node bench/card-design/run.ts        about three minutes
//
// The weld has 110 fields (records/wide-type.ts) in a copy of the ready packages, and its card was arranged once: a tab
// of its own with 40 of them, five hidden. Timed in the page: from the press itself until the first frame that shows
// what it does was painted; 20 times each, the median and the longest. While something is dragged it is the longest
// frame of each drag. Prints a table and ends with 1 when a median is over its limit. Run it while nothing else uses
// the machine, and no browser test either: they write into the same folder. Not part of CI.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPackage } from '../../libs/definition/src/index.ts'
import { CATALOG_LOCK_FILE, packageDigest, readPackageSource } from '../../libs/definition/src/node/index.ts'
import { EXTRA_VALUES, FIELDS, widened } from '../records/wide-type.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { chromium } = createRequire(join(root, 'e2e', 'package.json'))('@playwright/test')
/** Of the browser tests; not typed here, as they are written for the page as well. */
const e2e = (file: string): Promise<any> => import(new URL(`../../e2e/src/${file}.ts`, import.meta.url).href)

const TIMES = 20
/** Milliseconds: a press; a page, or the way to the server and back. */
const LIMIT = { press: 200, page: 1000 }
const GIVEN_UP = 10_000
const TAB = 'Uzun'
const IN_TAB = 40
const HIDDEN = 5
const REST = 'Öteki bilgiler'
const nameOf = (n: number): string => `Deneme alanı ${String(n)}`

/** The ready packages, with the wide weld in the place of theirs. */
function widePackages(): string {
  const folder = join(root, 'bench', 'card-design', 'dist', 'packages')
  rmSync(folder, { recursive: true, force: true })
  cpSync(join(root, 'packages'), folder, { recursive: true, filter: (from) => !from.includes('_build') })
  const read = (file: string): any => JSON.parse(readFileSync(file, 'utf8'))
  const write = (file: string, what: object): void => writeFileSync(file, `${JSON.stringify(what, null, 2)}\n`)
  const file = join(folder, 'piping', 'weld_log.json')
  const part = read(file)
  write(file, { ...part, record_types: { ...part.record_types, weld: widened(part.record_types.weld) } })
  const lock = join(folder, CATALOG_LOCK_FILE)
  const pkg = loadPackage(readPackageSource(folder, 'piping'))
  const { version } = read(join(folder, 'piping', 'package.json')).package
  const locked = read(lock)
  write(lock, { ...locked, piping: { ...locked.piping, [version]: packageDigest(pkg) } })
  return folder
}

const results = new Map<string, { limit: number; times: number[] }>()
function note(name: string, limit: number, ms: number): void {
  const line = results.get(name) ?? { limit, times: [] }
  line.times.push(ms)
  results.set(name, line)
}

/** What the page is made to say of itself; `designer` and `card` are what stands there now. */
const PARTS = `
  const designer = () => document.querySelector('dialog.filter-panel:has(.card-step)')
  const card = () => document.querySelector('.record-card')
  const all = (from, what) => [...(from?.querySelectorAll(what) ?? [])]
  // with the tab each is in: the last of one tab is the first of the next without passing another box
  const boxes = () => all(designer(), '[data-box]').map((one) => one.closest('.card-tab')?.dataset.list + ' ' + one.dataset.box).join()
  const tabs = () => all(designer(), '.card-tab [data-tab]').map((one) => one.dataset.tab).join()
  const button = (name) => all(designer(), 'button').find((one) => one.textContent === name)
  const inBox = () => all(designer(), '.card-pick .is-on').length
  const onCard = () => all(card(), '[role="tab"]').map((one) => one.textContent).join()
`
/**
 * From the press that `act` makes until each of these is so, and painted. None may be so before; `was` is how things
 * stood then, for what only has to change.
 */
async function timed(page: any, done: readonly string[], act: () => Promise<unknown>, press = 'pointerdown'): Promise<number[]> {
  await page.evaluate(`(() => {
    ${PARTS}
    const was = { boxes: boxes(), tabs: tabs(), onCard: onCard(), inBox: inBox() }
    const done = [${done.map((one) => `() => (${one})`).join()}]
    if (done.some((one) => one())) throw new Error('it is so already: ' + ${JSON.stringify(done.join(' | '))})
    const at = done.map(() => null)
    let start = null
    addEventListener('${press}', (event) => { start = event.timeStamp }, { capture: true, once: true })
    const seen = done.map(() => false)
    window.measured = new Promise((resolve, reject) => {
      const look = () => {
        // in the frame in which it is so; the message comes once that was painted
        const now = done.flatMap((one, n) => (start !== null && !seen[n] && one() ? [n] : []))
        for (const n of now) seen[n] = true
        if (now.length > 0) {
          const { port1, port2 } = new MessageChannel()
          port1.onmessage = () => {
            for (const n of now) at[n] = performance.now() - start
            if (at.every((one) => one !== null)) resolve(at)
          }
          port2.postMessage(null)
        }
        if (seen.every(Boolean)) return
        if (start !== null && performance.now() - start > ${String(GIVEN_UP)})
          reject(new Error('not seen: ' + done.filter((_, n) => !seen[n]).join(' | ')))
        else requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })
  })()`)
  await act()
  return page.evaluate('window.measured')
}

/** The mouse, with the frames counted from when it holds something until it lets go, and that timed. */
function watchedMouse(page: any, mouse: any, what: string, order: 'boxes' | 'tabs'): any {
  return {
    ...mouse,
    down: async (x: number, y: number) => {
      await mouse.down(x, y)
      await page.evaluate(`(() => {
        const seen = { on: true, longest: 0, last: null }
        const look = (now) => {
          if (!seen.on) return
          if (seen.last !== null) seen.longest = Math.max(seen.longest, now - seen.last)
          seen.last = now
          requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
        window.frames_seen = seen
      })()`)
    },
    up: async () => {
      note(
        `${what} sürüklerken en uzun kare`,
        LIMIT.press,
        await page.evaluate('(() => { window.frames_seen.on = false; return window.frames_seen.longest })()'),
      )
      const [ms] = await timed(page, [`${order}() !== was.${order}`], mouse.up, 'pointerup')
      note(`${what} bırakınca yerinde`, LIMIT.press, ms ?? NaN)
    },
  }
}

const { default: buildAll } = await e2e('build')
const { openInstallation } = await e2e('installation')
const { watch } = await e2e('visitor')
const { cardLog } = await e2e('record-card')
const { changeRecord } = await e2e('requests')
const { button } = await e2e('screens')
const design = await e2e('card-design')
const { mouseOf } = await e2e('table-layout')

async function measure(page: any, log: any): Promise<void> {
  const { designer, field: tick, grip, tabGrip, openCard, openDesigner, onCard, toSummary, saveCard } = design
  const press = (name: string): Promise<void> => button(designer(page), name).click()

  await openCard(page, log)
  await openDesigner(page)
  const fields: number = await designer(page).getByRole('checkbox').count()
  process.stdout.write(`${String(FIELDS)} alan; “Kartı düzenle”de ${String(fields)} kutucuk (gerisi tablo ya da kartta çizilmeyen)\n`)
  for (let n = 1; n <= HIDDEN; n += 1) await tick(designer(page), nameOf(n)).check()
  await press('Gizle')
  await press('Sekme ekle')
  await design.nameIt(page, 'Sekmenin adı', TAB)
  await design.nameIt(page, 'İlk başlığın adı', `${TAB} içi`)
  for (let n = HIDDEN + 1; n <= HIDDEN + IN_TAB; n += 1) await tick(designer(page), nameOf(n)).check()
  await press('Tamam')
  await toSummary(page)
  await saveCard(page)

  // Each time the page is loaded anew, so that what the panel is made of has to come as well. NDT goes behind the other
  // tab and comes back.
  for (let n = 0; n < TIMES; n += 1) {
    await openCard(page, log)
    const open = button(page.locator('.record-card'), 'Kartı düzenle')
    const [shown, ready] = await timed(
      page,
      [
        `all(designer(), 'input[type="checkbox"]').length === ${String(fields)}`,
        `button('Devam')?.getAttribute('aria-disabled') === 'false'`,
      ],
      () => open.click(),
    )
    note('“Kartı düzenle” ekranda', LIMIT.page, shown ?? NaN)
    note('“Kartı düzenle” basılabilir', LIMIT.page, ready ?? NaN)
    await tabGrip(page, 'NDT').press(n % 2 === 0 ? 'ArrowDown' : 'ArrowUp')
    const [told] = await timed(page, [`designer()?.querySelector('.design-effect') !== null`], () => press('Devam'))
    note('“Devam”dan özete', LIMIT.page, told ?? NaN)
    const [saved] = await timed(
      page,
      [`designer() === null && card()?.querySelector('.card-saved') != null && onCard() !== was.onCard`],
      () => press('Herkes için kaydet'),
    )
    note('“Herkes için kaydet”ten kartın yeni haline', LIMIT.page, saved ?? NaN)
  }

  await openCard(page, log)
  await openDesigner(page)
  const picked = (n: number): string =>
    `all(designer(), '.card-field.is-on').length === ${String(n)} && ` +
    (n === 0 ? `button('Devam') !== undefined` : `designer().querySelector('.card-chosen')?.textContent.startsWith('${String(n)} ')`)
  const first = HIDDEN + IN_TAB + 1
  for (let n = 0; n < TIMES; n += 1) {
    const [ms] = await timed(page, [picked(n + 1)], () => tick(designer(page), nameOf(first + n)).click())
    note('alan seçme', LIMIT.press, ms ?? NaN)
  }
  // All of them at once, to one box and to another.
  const [here, there] = ['Yeri', 'Fabrication']
  for (let n = 0; n < TIMES; n += 1) {
    if (n > 0) for (let k = 0; k < 3; k += 1) await tick(designer(page), nameOf(first + k)).check()
    const [list] = await timed(page, [`designer().querySelector('[role="menu"]') !== null`], () => press('Taşı'))
    note('“Taşı”da liste', LIMIT.press, list ?? NaN)
    const [ms] = await timed(page, [picked(0)], () => design.target(page, new RegExp(`^${n % 2 === 0 ? here : there}`)).click())
    note('listeden yer seçince alanlar yerinde', LIMIT.press, ms ?? NaN)
  }
  for (let n = 0; n < TIMES; n += 1) {
    const isOff = n % 2 === 0
    const [ms] = await timed(
      page,
      [`(all(designer(), '[data-box="rest"] input').length === 0) === ${String(isOff)}`],
      () => onCard(page, REST).click(),
    )
    note('başlığı kapatma ve açma', LIMIT.press, ms ?? NaN)
  }
  // The page of a box lists every field of the card once more.
  for (let n = 0; n < TIMES; n += 1) {
    const [opened] = await timed(page, [`designer().querySelector('.card-pick') !== null`], () => press(`Düzenle: ${here}`))
    note('başlığın sayfası', LIMIT.press, opened ?? NaN)
    const one = tick(designer(page).locator('.card-pick'), nameOf(first + 5))
    const [ms] = await timed(page, [`inBox() !== was.inBox`], () => one.click())
    note('başlığın sayfasında alan işaretleme', LIMIT.press, ms ?? NaN)
    const [back] = await timed(page, [`designer().querySelector('.card-pick') === null`], () => press('Tamam'))
    note('“Tamam”dan karta dönüş', LIMIT.press, back ?? NaN)
  }
  const step = async (what: string, held: any, order: 'boxes' | 'tabs', isDown: boolean): Promise<void> => {
    // For 0.7 s after the page has turned it takes no press, on purpose.
    await held.and(page.locator('[aria-disabled="false"]')).waitFor()
    await held.focus()
    const [ms] = await timed(
      page,
      [`${order}() !== was.${order} && document.activeElement?.classList.contains('layout-grip')`],
      () => page.keyboard.press(isDown ? 'ArrowDown' : 'ArrowUp'),
      'keydown',
    )
    note(what, LIMIT.press, ms ?? NaN)
  }
  // Eight places down, into the last tab, and back.
  for (let n = 0; n < TIMES; n += 1) await step('okla başlık taşıma', grip(page, 'Yeri'), 'boxes', n % 16 < 8)
  for (let n = 0; n < TIMES; n += 1) await step('okla sekme taşıma', tabGrip(page, 'NDT'), 'tabs', n % 2 === 0)

  // Over the 60 fields of "Öteki bilgiler" into the last tab, and back.
  const mouse = mouseOf(page)
  const boxMouse = watchedMouse(page, mouse, 'başlığı', 'boxes')
  for (let n = 0; n < TIMES; n += 1) {
    const other = n % 2 === 0 ? `${TAB} içi` : 'Fabrication'
    await design.holdOver(page, boxMouse, 'Yeri', other)
    await design.letGo(page, boxMouse, 'Yeri', other)
  }
  const tabMouse = watchedMouse(page, mouse, 'sekmeyi', 'tabs')
  for (let n = 0; n < TIMES; n += 1) await design.dragTab(page, tabMouse, ...(n % 2 === 0 ? [TAB, 'NDT'] : ['NDT', TAB]))
}

const removeBuild = await buildAll()
try {
  const installation = await openInstallation('bench-card-design', widePackages())
  const browser = await chromium.launch({ channel: 'chrome', args: ['--lang=tr'] })
  try {
    const visitors: any[] = []
    const visitor = async (options: object): Promise<any> => {
      const own = { baseURL: installation.origin, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', ...options }
      const one = await watch(await browser.newContext(own))
      visitors.push(one)
      return one
    }
    const log = await cardLog(visitor, installation, { name: 'Ada Örnek', welds: 1_200 })
    await changeRecord(log.owner, log.project, ['weld', log.weld(0)], EXTRA_VALUES)
    await measure(log.owner.page, log)
    const problems = (await Promise.all(visitors.map((one) => one.problems()))).flat()
    if (problems.length > 0) throw new Error(problems.join('\n'))
  } finally {
    await browser.close()
    await installation.close()
  }
} finally {
  await removeBuild()
}

for (const [name, { limit, times }] of results) {
  const sorted = times.toSorted((a, b) => a - b)
  const [ms, worst] = [sorted[Math.floor(sorted.length / 2)] ?? NaN, sorted.at(-1) ?? NaN]
  process.stdout.write(
    `${name.padEnd(46)} ${ms.toFixed(0).padStart(5)} ms  en uzun ${worst.toFixed(0).padStart(5)}  sınır ${String(limit)}  (${String(sorted.length)} deneme)${ms > limit ? '  AŞTI' : ''}\n`,
  )
  if (!(ms <= limit)) process.exitCode = 1
}
