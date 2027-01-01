import { useState, type ReactElement } from 'react'
import type { ListProps } from '../ComparedStep.tsx'
import { letterOf } from '../read/cells.ts'
import { leftText, refusedText } from '../words.ts'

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

export function ProblemsDownload(props: ListProps): ReactElement | null {
  const { t, locale, session, state, compared, targets, nameOf } = props
  const [phase, setPhase] = useState<'ready' | 'busy' | 'failed'>('ready')
  const refused = compared.groups.refused.count + (state.written?.refused.length ?? 0)
  if (compared.left + refused === 0) return null
  const words = { t, locale }
  const download = async (): Promise<void> => {
    setPhase('busy')
    try {
      const reasons = await session.problemReasons()
      const texts = new Map([
        ...[...reasons.refused].map(
          ([name, why]) => [name, refusedText(why, targets, words)] as const,
        ),
        ...[...reasons.left].map(([name, { code, path, column }]) => {
          const rule = targets.find((one) => one.path === path)?.rule
          const place = column > 0 ? ` (${letterOf(column)})` : ''
          return [name, `${nameOf(path)}${place}: ${leftText(code, rule, words)}`] as const
        }),
      ])
      const name = (state.fileName ?? '').replace(/\.xlsx$/iu, '')
      save(await session.problemFile(texts), t('import_problems_file', { name }))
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
