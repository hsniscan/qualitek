// Looks at and measures the record table (decision 0021) in the Chrome of this computer, on the trial
// page apps/web/bench/grid/: 100.000 made-up rows, no server and no database.
//
//   node bench/grid/run.ts                  checks and measurements
//   node bench/grid/run.ts --shots <folder> also takes the two pictures
//   node bench/grid/run.ts --only checks    or: --only measures, --only writing
//   node bench/grid/run.ts --serve          only opens the page, to be looked at, until Ctrl+C
//
// Ends with 1 when a check fails. The measured times depend on the computer and fail nothing; the share
// of rows somebody saw empty does (0021, "Süreler"). Not part of `pnpm check`.
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = new URL('../../', import.meta.url)
const from = (folder: string) => createRequire(new URL(`${folder}/package.json`, root))
const { chromium } = from('e2e')('@playwright/test')
const { build, preview } = await import(pathToFileURL(from('apps/web').resolve('vite')).href)

const option = (name: string): string | undefined => {
  const at = process.argv.indexOf(`--${name}`)
  return at === -1 ? undefined : process.argv[at + 1]
}
const only = option('only')
const shots = option('shots')
const PORT = 4876

// Runs in the page. A row somebody looks at is empty when it is not drawn, or drawn and still waiting.
const SAMPLER = String.raw`
window.watch = (axis) => {
  const box = document.querySelector('.grid-scroller')
  const height = parseFloat(getComputedStyle(box).getPropertyValue('--grid-row'))
  const seen = { frames: [], rows: 0, missing: 0, waiting: 0, bare: 0, samples: 0, longest: 0, emptySince: null, on: true }
  let last = performance.now()
  const look = (now) => {
    if (!seen.on) return
    seen.frames.push(now - last); last = now; seen.samples += 1
    if (axis === 'y') {
      const first = Math.floor(box.scrollTop / height)
      const end = Math.ceil((box.scrollTop + box.clientHeight - 72) / height)
      const drawn = new Map([...box.querySelectorAll('.grid-body > .grid-row')].map((row) => [Number(row.dataset.row), row.querySelector('.grid-waiting') !== null]))
      let empty = 0
      for (let row = first; row < end; row += 1) {
        seen.rows += 1
        if (!drawn.has(row)) { seen.missing += 1; empty += 1 } else if (drawn.get(row)) { seen.waiting += 1; empty += 1 }
      }
      if (empty > 0 && seen.emptySince === null) seen.emptySince = now
      if (empty === 0 && seen.emptySince !== null) { seen.longest = Math.max(seen.longest, now - seen.emptySince); seen.emptySince = null }
    } else {
      const frozen = box.querySelector('.grid-frozen').offsetWidth
      const cells = [...(box.querySelector('.grid-body > .grid-row')?.querySelectorAll(':scope > .grid-cell') ?? [])]
      const left = Math.min(...cells.map((cell) => cell.offsetLeft)), right = Math.max(...cells.map((cell) => cell.offsetLeft + cell.offsetWidth))
      if (left > box.scrollLeft + frozen + 1 || right < Math.min(box.scrollLeft + box.clientWidth, box.scrollWidth) - 1) seen.bare += 1
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
  window.stopWatching = () => {
    seen.on = false
    if (seen.emptySince !== null) seen.longest = Math.max(seen.longest, performance.now() - seen.emptySince)
    const frames = seen.frames.slice(1).sort((a, b) => a - b)
    const at = (share) => Math.round((frames[Math.floor(frames.length * share)] ?? 0) * 10) / 10
    const share = (part, of) => of === 0 ? 0 : Math.round((1000 * part) / of) / 10
    return { frames: frames.length, middle: at(0.5), p95: at(0.95), worst: at(0.999), missing: share(seen.missing, seen.rows), waiting: share(seen.waiting, seen.rows), bare: share(seen.bare, seen.samples), longest: Math.round(seen.longest) }
  }
}
`

const failures: string[] = []
function check(name: string, passed: boolean, detail = ''): void {
  if (!passed) failures.push(name)
  console.log(`${passed ? 'ok   ' : 'FAIL '} ${name}${detail === '' ? '' : ` (${detail})`}`)
}

// Built as the site is: React in development is many times slower.
const project = {
  root: fileURLToPath(new URL('apps/web', root)),
  configFile: fileURLToPath(new URL('apps/web/vite.config.ts', root)),
  logLevel: 'error',
}
const outDir = fileURLToPath(new URL('dist', import.meta.url))
const input = fileURLToPath(new URL('apps/web/bench/grid/index.html', root))
await build({ ...project, build: { outDir, emptyOutDir: true, rolldownOptions: { input } } })
const server = await preview({
  ...project,
  build: { outDir },
  preview: { port: PORT, strictPort: true, proxy: {} },
})
const address = `http://localhost:${PORT}/bench/grid/index.html`
if (process.argv.includes('--serve')) {
  console.log(`${address}\n${address}?rows=5000&folded=1&later=1`)
  await new Promise(() => undefined)
}
const browser = await chromium.launch({ channel: 'chrome' })

const DESK = { viewport: { width: 1440, height: 900 } }
const PHONE = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
}

async function open(options: object, query = ''): Promise<any> {
  const context = await browser.newContext({ locale: 'tr-TR', ...options })
  const page = await context.newPage()
  page.on('pageerror', (error: Error) => check(`no exception: ${error.message}`, false))
  page.on('console', (message: any) => {
    if (message.type() === 'error' && !message.text().includes('404'))
      check(`console: ${message.text().slice(0, 200)}`, false)
  })
  await page.goto(`${address}${query}`)
  await page.waitForSelector('.grid-cell')
  await page.evaluate(SAMPLER)
  return page
}
/** `work` is said of `table`, the element that scrolls. */
const onTable = (page: any, work: string): Promise<any> =>
  page.evaluate(`((table) => { ${work} })(document.querySelector('.grid-scroller'))`)
/** Scrolls sideways until a group stands beside the frozen columns. */
const showGroup = (page: any, name: string): Promise<any> =>
  onTable(
    page,
    `const band = [...table.querySelectorAll('.grid-band')].find((one) => one.innerText.trim() === '${name}'); table.scrollLeft = band.offsetLeft`,
  )
const frames = (page: any) =>
  page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))')
/** Which record the focus is in: the frozen cells of its row. */
const focusedRecord = (page: any): Promise<string> =>
  page.evaluate(
    `(() => { const row = document.activeElement?.closest('.grid-row'); return row ? row.querySelector('.grid-frozen').innerText.replace(/\\s+/g, ' ') + ' @' + row.dataset.row : String(document.activeElement?.className) })()`,
  )

async function scroll(page: any, gesture: object): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.synthesizeScrollGesture', {
    x: 700,
    y: 500,
    gestureSourceType: 'mouse',
    ...gesture,
  })
  await cdp.detach()
}

async function checks(): Promise<void> {
  const page = await open(DESK)
  // Y2 of the review: the focus belongs to a record.
  await page.locator('.grid-row[data-row="5"] [data-column="6"]').click()
  const before = await focusedRecord(page)
  await scroll(page, { yDistance: -200 * 40, speed: 6000 })
  await page.waitForTimeout(600)
  check(
    'after 200 rows of scrolling the focus is in the same record',
    (await focusedRecord(page)) === before,
    before,
  )
  await scroll(page, { yDistance: -70 * 40, speed: 6000 })
  check('and after 70 more', (await focusedRecord(page)) === before)
  await scroll(page, { yDistance: 270 * 40, speed: 12000 })
  await page.waitForTimeout(300)
  check(
    'and back in sight',
    (await focusedRecord(page)) === before && (await page.locator(':focus').isVisible()),
  )
  await page.evaluate('gridTrial.insert()')
  await page.waitForTimeout(600)
  const after = await focusedRecord(page)
  check(
    'a record that comes in above moves the row, not the focus',
    after === before.replace('@5', '@6'),
    after,
  )
  await page.keyboard.press('ArrowDown')
  check('an arrow goes on from there', (await focusedRecord(page)).endsWith('@7'))
  await page.keyboard.press('Control+End')
  await page.waitForTimeout(700)
  const last = await focusedRecord(page)
  check('Ctrl+End reaches the last of 100.001 rows', last.endsWith('@100000'), last)
  check(
    'nothing under the last row',
    await page.evaluate(
      `(() => { const b = document.querySelector('.grid-scroller'); return Math.abs(b.scrollHeight - b.clientHeight - b.scrollTop) < 2 })()`,
    ),
  )
  await page.keyboard.press('Control+Home')
  await page.waitForTimeout(500)

  // The name of a group is in the middle of its columns, and whole in sight while they are cut off.
  const groups = (): Promise<
    { name: string; fits: boolean; cut: boolean; whole: boolean; seen: boolean; off: number }[]
  > =>
    page.evaluate(
      `(() => { const b = document.querySelector('.grid-scroller').getBoundingClientRect(); const from = b.left + document.querySelector('.grid-frozen').offsetWidth; return [...document.querySelectorAll('.grid-head-rest .grid-band')].map((band) => { const all = band.getBoundingClientRect(), name = band.querySelector('.grid-band-name').getBoundingClientRect(); return { name: band.innerText.trim(), fits: all.right - from >= name.width, cut: all.left < from && all.right > from, whole: all.left >= from && all.right <= b.right, seen: name.left >= from - 2, off: Math.abs((all.left + all.right - name.left - name.right) / 2) } }) })()`,
    )
  const whole: Awaited<ReturnType<typeof groups>> = []
  for (let left = 0; left <= 4000; left += 500) {
    await onTable(page, `table.scrollLeft = ${String(left)}`)
    await frames(page)
    whole.push(...(await groups()).filter((group) => group.whole))
  }
  check(
    'the name of a group stands in the middle of its columns',
    whole.length > 0 && whole.every(({ off }) => off < 1.5),
    JSON.stringify(whole.map(({ name, off }) => [name, off])),
  )
  await onTable(page, 'table.scrollLeft = 3000')
  await frames(page)
  const cut = (await groups()).filter((group) => group.cut && group.fits)
  check(
    'the name of a group that is cut off stays in sight',
    cut.length > 0 && cut.every(({ seen }) => seen),
    JSON.stringify(cut.map(({ name }) => name)),
  )
  const sides = await page.evaluate(
    `[...document.querySelectorAll('.grid-row .grid-cell, .grid-heading')].filter((e) => getComputedStyle(e).textAlign !== 'center').map((e) => e.className)`,
  )
  check('every cell and heading is centred', sides.length === 0, JSON.stringify(sides.slice(0, 3)))
  const frozen = await page.evaluate(
    `document.querySelector('.grid-row .grid-frozen').getBoundingClientRect().left - document.querySelector('.grid-scroller').getBoundingClientRect().left`,
  )
  check('the frozen columns stay at the left', frozen < 3, String(frozen))

  // To a column with the keyboard alone, from a cell.
  await page.locator('.grid-row[data-row="2"] [data-column="1"]').click()
  await page.keyboard.press('Control+g')
  await page.keyboard.type('paut son')
  const over = await page.evaluate(
    `(() => { const { left, top, width, height } = document.querySelector('.columns-search input').getBoundingClientRect(); return document.elementFromPoint(left + width / 2, top + height / 2) === document.activeElement })()`,
  )
  check('the list of columns lies over the table', over)
  await page.keyboard.press('Enter')
  await frames(page)
  const aim = await page.evaluate(
    `[document.querySelector('[role=columnheader][aria-colindex="' + document.activeElement.getAttribute('aria-colindex') + '"]')?.getAttribute('aria-label'), document.activeElement.closest('.grid-row')?.dataset.row]`,
  )
  check('to a column with the keyboard', String(aim) === 'PAUT, Sonuç,2', String(aim))
  await page.keyboard.press('Tab')
  check(
    'Tab leads out of the table',
    (await page.evaluate(`document.activeElement.closest('[role=grid]') === null`)) === true,
  )
  await page.context().close()

  // What a screen reader is given.
  const read = await open(DESK, '?rows=30')
  const tree: string = await read.locator('[role=grid]').ariaSnapshot()
  check('a heading is read with its group', tree.includes('columnheader "1. taraf, Kalite"'))
  check('the upper headings are not read twice', !/columnheader "RT"|text: RT$/m.test(tree))
  check(
    'rows and columns are counted',
    String(
      await onTable(
        read,
        'const grid = table.firstElementChild; return [grid.ariaRowCount, grid.ariaColCount]',
      ),
    ) === '31,93',
  )
  await read.context().close()

  // Low windows, a phone, 200 % of a small screen.
  for (const [name, options] of [
    [
      'a phone on its side (844×390)',
      { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
    ],
    ['1440×900 at 200 % (720×450)', { viewport: { width: 720, height: 450 } }],
    ['the narrowest phone (320×640)', { viewport: { width: 320, height: 640 }, hasTouch: true }],
    ['a phone (390×844)', PHONE],
  ] as const) {
    const small = await open(options, '?rows=500')
    const size = await small.evaluate(
      `(() => { const b = document.querySelector('.grid-scroller'); const row = parseFloat(getComputedStyle(b).getPropertyValue('--grid-row')); return { rows: Math.round(10 * (b.clientHeight - 72) / row) / 10, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, share: Math.round(100 * document.querySelector('.grid-frozen').offsetWidth / b.clientWidth), merged: b.classList.contains('is-merged') } })()`,
    )
    check(
      `${name}: six rows, no scrolling of the page sideways, room beside the frozen columns`,
      size.rows >= 6 && size.sideways <= 0 && size.share <= 50,
      JSON.stringify(size),
    )
    if (options.viewport.height < 640) {
      await small.mouse.move(options.viewport.width / 2, options.viewport.height - 40)
      await onTable(small, 'table.scrollTop = table.scrollHeight')
      await small.waitForTimeout(500)
      await small.mouse.wheel(0, 300)
      await small.waitForTimeout(400)
      check(
        `${name}: at the end of the table the page goes on`,
        (await small.evaluate('window.scrollY')) > 0,
      )
    }
    await small.context().close()
  }

  // Where there is room the table fills the window and only the table scrolls.
  for (const [name, options] of [
    ['1440×900', DESK],
    ['a phone (390×844)', PHONE],
  ] as const) {
    const full = await open(options, '')
    const page = await full.evaluate(
      'document.documentElement.scrollHeight - document.documentElement.clientHeight',
    )
    check(`${name}: the page itself does not scroll`, page === 0, String(page))
    await full.context().close()
  }

  // Between "too low" and "high enough" nothing may lie over the line under the table. The second row
  // of tools is what the filters will take.
  for (const height of [450, 600, 640, 664, 690, 719, 760, 844]) {
    const low = await open(
      { viewport: { width: 390, height }, hasTouch: true, isMobile: true },
      '?rows=500',
    )
    for (const tools of [0, 96]) {
      await low.evaluate(
        `document.querySelector('.grid-tools').style.paddingBottom = '${tools}px'`,
      )
      await low.locator('.grid-row[data-row="1"] .grid-cell').first().click()
      await frames(low)
      const under = await low.evaluate(
        `(() => { const at = (name) => document.querySelector(name).getBoundingClientRect(); const table = at('.grid-scroller'), line = at('.grid-status'); const row = parseFloat(getComputedStyle(document.querySelector('.grid-scroller')).getPropertyValue('--grid-row')); return { over: Math.round(table.bottom - line.top), rows: Math.round(10 * (table.height - 74) / row) / 10, beyond: Math.round(line.bottom + scrollY - document.documentElement.scrollHeight) } })()`,
      )
      check(
        `390×${height}, tools ${tools} px higher: the table ends over its line, with six rows`,
        under.over <= 0 && under.rows >= 6 && under.beyond <= 0,
        JSON.stringify(under),
      )
    }
    await low.locator('.grid-columns button').first().click()
    await frames(low)
    const list = await low.evaluate(
      `(() => { const list = document.querySelector('.filter-panel-body'); return { height: list.clientHeight, all: list.scrollHeight, bottom: Math.round(document.querySelector('.filter-panel').getBoundingClientRect().bottom) } })()`,
    )
    check(
      `390×${height}: the list of columns scrolls in itself`,
      list.all > list.height && list.bottom <= height,
      JSON.stringify(list),
    )
    await low.context().close()
  }
}

/** The cell of a row under a heading that is in sight. */
const cellOf = (page: any, row: number, heading: string): Promise<any> =>
  page
    .locator(`[role=columnheader][aria-label="${heading}"]`)
    .getAttribute('aria-colindex')
    .then((at: string) =>
      page.locator(`.grid-row[data-row="${row}"] [data-column="${Number(at) - 1}"]`),
    )

/** A column of welders, by their numbers: the same two times, and until the list is there once nobody types. */
async function names(page: any): Promise<void> {
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+g')
  await page.keyboard.type('kapak 1')
  await page.keyboard.press('Enter')
  // The keys that led here are counted a moment later.
  await page.waitForTimeout(200)
  await page.evaluate('window.times = []')
  for (let row = 0; row < 20; row += 1) {
    for (const key of ['7', 'Enter']) {
      await page.keyboard.press(key)
      await page.waitForTimeout(40)
    }
  }
  const times: { key: string; ms: number; ready: boolean }[] = await page.evaluate('times')
  const of = (key: string): string => {
    const sorted = times
      .filter((one) => one.key === key)
      .map(({ ms }) => ms)
      .sort((a, b) => a - b)
    return `middle ${Math.round(sorted[10] ?? 0)} ms, 95 % ${Math.round(sorted[18] ?? 0)} ms`
  }
  console.log(`  a welder: a letter ${of('7')}; Enter until the next cell is ready ${of('Enter')}`)
  check(
    'every key of a column of welders left an open cell',
    times.every(({ ready }) => ready),
    times.flatMap(({ key, ready }, at) => (ready ? [] : [`${at} ${key}`])).join(),
  )
  await page.keyboard.press('8')
  const lists: number[] = []
  for (let n = 0; n < 10; n += 1) {
    lists.push(
      await page.evaluate(`new Promise((resolve) => {
        const start = performance.now()
        const box = document.querySelector('.cell-box')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'K-${String(n)}')
        box.dispatchEvent(new Event('input', { bubbles: true }))
        const look = () => document.querySelector('.cell-list li b')?.textContent.startsWith('K-${String(n)}') === true
          ? resolve(performance.now() - start) : requestAnimationFrame(look)
        look()
      })`),
    )
  }
  lists.sort((a, b) => a - b)
  console.log(
    `  its list after the last letter, with an answer in 60 ms: middle ${Math.round(lists[5] ?? 0)} ms, longest ${Math.round(lists[9] ?? 0)} ms`,
  )
}

/** Typing into cells (decision 0024), with real keys: 100.000 rows, 93 columns. */
async function writing(): Promise<void> {
  const page = await open(DESK, '?write=1&delay=60')
  await (await cellOf(page, 5, 'Çap')).click()
  await page.keyboard.type('12')
  const typed = () =>
    page.evaluate(
      `[document.activeElement.className, document.activeElement.value, document.activeElement.closest('.grid-row')?.querySelector('.grid-frozen').innerText.replace(/\\s+/g, ' ')].join('|')`,
    )
  const before = await typed()
  await page.evaluate('gridTrial.insert()')
  await page.waitForTimeout(400)
  await scroll(page, { yDistance: -500 * 40, speed: 12000 })
  await page.waitForTimeout(400)
  check(
    'a row comes in above and 500 rows go by: the text is in the cell of the same record',
    (await typed()) === before && before.includes('|12|'),
    await typed(),
  )
  await page.keyboard.press('Enter')
  await frames(page)
  check(
    'Enter goes on in the row below it, in sight',
    await page.locator('.cell-box').isVisible(),
    await typed(),
  )
  await page.keyboard.press('Escape')
  check(
    'Esc leaves the focus in the cell',
    await page.evaluate(`document.activeElement.getAttribute('role') === 'gridcell'`),
  )
  await page.keyboard.press('Tab')
  check(
    'and Tab leads out of the table',
    await page.evaluate(`document.activeElement.closest('[role=grid]') === null`),
  )

  // Near the edges: nothing that belongs to a cell is cut off or leaves the window.
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Control+Home')
  await page.waitForTimeout(300)
  const inside = (selector: string) =>
    page.evaluate(
      `(() => { const { left, top, right, bottom, width } = document.querySelector('${selector}').getBoundingClientRect(); return width > 0 && left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight && document.querySelector('${selector}').contains(document.elementFromPoint(left + width / 2, bottom - 8)) })()`,
    )
  const last = await page.evaluate(
    `Math.floor((document.querySelector('.grid-scroller').clientHeight - 72) / 40) - 1`,
  )
  await (await cellOf(page, last, 'Kaynak tipi')).dblclick()
  await frames(page)
  check('the list of a cell in the last row is whole', await inside('.cell-list'))
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+g')
  await page.keyboard.type('iptal')
  await page.keyboard.press('Enter')
  await (await cellOf(page, last, 'İptal nedeni')).dblclick()
  await page.keyboard.type('bir')
  await page.keyboard.press('Alt+Enter')
  await page.keyboard.type('iki')
  await frames(page)
  check('so is the box of a long text', await inside('.cell-box'))
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.context().close()

  for (const slower of [1, 4]) {
    const slow = await open(DESK, '?write=1&delay=60')
    const cdp = await slow.context().newCDPSession(slow)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower })
    // From the key to the frame that shows what came of it, told by the page itself.
    await slow.evaluate(`
      window.times = []
      addEventListener('keydown', (event) => {
        const start = event.timeStamp
        requestAnimationFrame(() => setTimeout(() => {
          const box = document.querySelector('.cell-box')
          window.times.push({ key: event.key, ms: performance.now() - start, ready: box !== null && document.activeElement === box })
        }))
      }, true)`)
    await (await cellOf(slow, 3, 'Alan')).click()
    for (let row = 0; row < 12; row += 1) {
      for (const key of ['x', 'Tab', 'y', 'Tab', '7', 'Enter']) {
        await slow.keyboard.press(key)
        await slow.waitForTimeout(40)
      }
    }
    const times: { key: string; ms: number; ready: boolean }[] = await slow.evaluate('times')
    const of = (keys: readonly string[]): string => {
      const some = times.filter(({ key }) => keys.includes(key)).map(({ ms }) => ms)
      const sorted = some.sort((a, b) => a - b)
      const at = (share: number) => Math.round(sorted[Math.floor(sorted.length * share)] ?? 0)
      return `middle ${at(0.5)} ms, 95 % ${at(0.95)} ms`
    }
    console.log(`\nprocessor /${slower}, typing in 100.000 rows and 93 columns`)
    console.log(`  a letter until it is seen: ${of(['x', 'y', '7'])}`)
    console.log(`  Tab and Enter until the next cell is ready: ${of(['Tab', 'Enter'])}`)
    await names(slow)
    check(`processor /${slower}: every key left an open cell`, times.every(({ ready }) => ready))
    await slow.context().close()
  }
}

async function measures(): Promise<void> {
  for (const slower of [1, 4]) {
    const page = await open(DESK, '?delay=400')
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower })
    console.log(`\nprocessor /${slower}, 100.000 rows, 93 columns, an answer takes 400 ms`)
    // Each at another place: pages that were read stay in memory and would make the next run too good.
    for (const [speed, seconds, start] of [
      [1600, 25, 0],
      [3000, 25, 800_000],
      [6000, 10, 1_800_000],
      [12000, 5, 2_800_000],
    ] as const) {
      await onTable(page, `table.scrollTop = ${start}`)
      await page.waitForTimeout(1200)
      const asked = await page.evaluate('gridTrial.asked.length')
      await page.evaluate('watch("y")')
      await scroll(page, { yDistance: -speed * seconds, speed })
      const seen = await page.evaluate('stopWatching()')
      const requests = (await page.evaluate('gridTrial.asked.length')) - asked
      console.log(
        `  down ${speed} px/s, ${seconds} s: rows waiting ${seen.waiting} %, not drawn ${seen.missing} %, longest empty ${seen.longest} ms; frame ${seen.middle} / 95 % ${seen.p95} / longest ${seen.worst} ms; ${requests} requests`,
      )
      if (slower === 1 && speed <= 3000)
        check(
          `at ${speed} px/s less than 5 % of the rows are empty`,
          seen.waiting + seen.missing < 5,
        )
    }
    await onTable(page, 'table.scrollTop = 0')
    await page.waitForTimeout(800)
    for (const speed of [2000, 5000]) {
      await onTable(page, 'table.scrollLeft = 0')
      await page.waitForTimeout(300)
      await page.evaluate('watch("x")')
      await scroll(page, { xDistance: -7000, speed })
      const seen = await page.evaluate('stopWatching()')
      console.log(
        `  sideways ${speed} px/s: frames with a gap ${seen.bare} %; frame ${seen.middle} / 95 % ${seen.p95} / longest ${seen.worst} ms`,
      )
    }
    const jump = await page.evaluate(
      `(async () => { const b = document.querySelector('.grid-scroller'); const times = []; for (let i = 1; i < 8; i += 1) { const t = performance.now(); b.scrollTop = i * 500000; await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); times.push(performance.now() - t) } return times.sort((a, b) => a - b)[3] })()`,
    )
    const before = await page.evaluate('gridTrial.asked.length')
    await onTable(page, 'table.scrollTop = 0')
    await page.waitForTimeout(1500)
    await onTable(page, 'table.scrollTop = 3600000')
    await page.waitForTimeout(1500)
    const pages: number[] = await page.evaluate(
      `gridTrial.asked.slice(${before}).map(({ offset }) => offset / 100)`,
    )
    console.log(
      `  a jump of 500.000 px: ${Math.round(jump)} ms until drawn; elements ${await page.evaluate('document.querySelectorAll(".grid *").length')}`,
    )
    check(
      'a jump asks for nothing on the way',
      pages.every((n) => n < 5 || n > 895),
      pages.join(' '),
    )
    await page.context().close()
  }
  const drawn: number[] = []
  for (let i = 0; i < 5; i += 1) {
    const page = await open(DESK, '?delay=0')
    drawn.push(await page.evaluate('performance.now()'))
    await page.context().close()
  }
  console.log(
    `\nfirst rows on screen after opening the page: ${Math.round(drawn.sort((a, b) => a - b)[2] ?? 0)} ms`,
  )
}

try {
  if (only === undefined || only === 'checks') await checks()
  if (only === undefined || only === 'writing') await writing()
  if (only === undefined || only === 'measures') await measures()
  if (shots !== undefined) {
    const wide = await open(
      { viewport: { width: 1680, height: 945 }, deviceScaleFactor: 1.5 },
      '?rows=5000',
    )
    await showGroup(wide, 'Kapak')
    await wide.waitForTimeout(500)
    await wide.screenshot({ path: `${shots}/genis.png` })
    const phone = await open(PHONE, '?rows=5000')
    await showGroup(phone, 'RT')
    await phone.waitForTimeout(500)
    await phone.screenshot({ path: `${shots}/telefon.png` })
  }
} finally {
  await browser.close()
  await server.close()
}
console.log(
  failures.length === 0
    ? '\nall checks passed'
    : `\n${failures.length} FAILED: ${failures.join('; ')}`,
)
process.exit(failures.length === 0 ? 0 : 1)
