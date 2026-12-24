import '../../src/styles.css'
import '../../src/shell.css'
import { useEffect, useState, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { GridPanel } from '../../src/grid/GridPanel.tsx'
import { translator } from '../../src/messages.ts'
import { MenuIcon } from '../../src/ui/icons.tsx'
import { addRow, asked, sourceOf, viewOf } from './data.ts'
import { trialWrites } from './writes.ts'

// A page to look at and to measure the record table on, without a server. It is no part of the site:
// nothing leads to it and the build leaves it out (build-output.test.ts). To look at it:
// `node bench/grid/run.ts --serve` in the root of the repository.
//   ?rows=5000      how many rows       ?delay=120  how long an answer takes, in milliseconds
//   ?folded=1       methods open folded ?later=1    their columns are marked as not filled in yet
//   ?lang=en           ?write=1     cells can be typed into; a text with "bad" in it is refused,
//                                   one with "theirs" meets a change of somebody else

const query = new URLSearchParams(window.location.search)
const numberIn = (name: string, otherwise: number): number => Number(query.get(name) ?? otherwise)
const locale = query.get('lang') === 'en' ? 'en' : 'tr'
const t = translator(locale)
const view = viewOf(query.has('folded'), query.has('later'), query.has('write'))
const writing = query.has('write') ? trialWrites(view, { t, locale, lists: view.lists }) : null
const first = sourceOf({
  total: numberIn('rows', 100_000),
  delay: numberIn('delay', 120),
  ...(writing === null ? {} : { writes: writing.rows }),
})

const MODULES = [
  'Özet',
  'Weld log',
  'Saha muayeneleri',
  'İzometriler',
  'NDT',
  'Test paketleri',
  'Punch listesi',
]

/** The look of the shell without what it does: the table takes the room it leaves. */
function Trial(): ReactElement {
  const [source, setSource] = useState(() => first)
  // For run.ts: the same list with a row more at the top.
  useEffect(() => {
    const insert = (): void => {
      addRow()
      setSource((last) => ({ ...last }))
    }
    Object.assign(window, { gridTrial: { asked, insert } })
  }, [])
  return (
    <div className="app-shell">
      <header className="bar">
        <button type="button" className="button-frame button-link">
          <MenuIcon />
          {t('menu_open')}
        </button>
        <p className="bar-where">
          <span className="pick-name">Deneme Terminali</span>{' '}
          <span className="pick-small">Örnek Montaj · Boru</span>
        </p>
      </header>
      <header className="frame">
        <nav aria-label="Taslak menü" className="menu">
          {MODULES.map((name) => (
            <a
              key={name}
              href="#"
              className="menu-item"
              aria-current={name === 'Weld log' ? 'page' : undefined}
            >
              <span className="menu-item-name">{name}</span>
            </a>
          ))}
          <p className="menu-note">Taslak: satırlar uydurmadır</p>
        </nav>
      </header>
      <main className="content">
        <div className="module-title">
          <h1>Weld log</h1>
        </div>
        <GridPanel {...{ t, locale, view, source }} writes={writing?.cells} onFind={null} />
      </main>
    </div>
  )
}

const root = document.getElementById('root')
if (root === null) throw new Error('no #root')
createRoot(root).render(<Trial />)
