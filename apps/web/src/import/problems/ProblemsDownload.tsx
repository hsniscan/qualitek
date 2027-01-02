import { useState, type ReactElement } from 'react'
import type { FirstProps, ListProps } from '../ComparedStep.tsx'
import { letterOf } from '../read/cells.ts'
import { leftText, refusedText } from '../words.ts'
import { WAITING, type ProblemReasons, type ReasonTexts } from './problem-file.ts'

// "Yazılmayanları Excel olarak indir" (decision 0034, 8-6). The file is made in the browser and goes to no server.

function save(file: Blob, name: string): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // The browser may not have begun to read it yet.
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 60_000)
}

const problemsIn = ({ compared, state }: Pick<ListProps, 'compared' | 'state'>): number =>
  compared.left +
  compared.stands +
  compared.groups.refused.count +
  (compared.waiting ?? 0) +
  (state.written?.refused.length ?? 0)

/** The words of the lists for each reason. */
function wordsOf(
  { t, locale, targets, nameOf, second }: Omit<ListProps, 'session'>,
  { refused, left }: ProblemReasons,
): ReasonTexts {
  const words = { t, locale }
  return new Map([
    ...[...refused].map(([name, why]) => [name, refusedText(why, targets, words)] as const),
    ...[...left].map(([name, { code, path, column }]) => {
      const rule = targets.find((one) => one.path === path)?.rule
      const place = column > 0 ? ` (${letterOf(column)})` : ''
      return [name, `${nameOf(path)}${place}: ${leftText(code, rule, words)}`] as const
    }),
    ...(second === undefined ? [] : [[WAITING, t('import_waiting_why', { ...second })] as const]),
  ])
}

/** `secondList`: of what is linked to the records of the table; a row of the file stands once, with the reasons of both. */
export function ProblemsDownload(
  props: FirstProps & { readonly secondList: ListProps | null },
): ReactElement | null {
  const { t, session, state, secondList } = props
  const [phase, setPhase] = useState<'ready' | 'busy' | 'failed'>('ready')
  if (problemsIn(props) + (secondList === null ? 0 : problemsIn(secondList)) === 0) return null
  const download = async (): Promise<void> => {
    setPhase('busy')
    try {
      const texts = wordsOf(props, await session.problemReasons())
      const ofSecond =
        secondList === null ? undefined : wordsOf(secondList, await session.second.problemReasons())
      const name = (state.fileName ?? '').replace(/\.xlsx$/iu, '')
      save(await session.problemFile(texts, ofSecond), t('import_problems_file', { name }))
      setPhase('ready')
    } catch {
      setPhase('failed')
    }
  }
  return (
    <div className="import-problems">
      <button
        type="button"
        className="button-secondary"
        disabled={phase === 'busy'}
        onClick={() => {
          void download()
        }}
      >
        {t('import_problems_download')}
      </button>
      <p className="paste-help" role="status">
        {t(phase === 'failed' ? 'import_problems_failed' : 'import_problems_help')}
      </p>
    </div>
  )
}
