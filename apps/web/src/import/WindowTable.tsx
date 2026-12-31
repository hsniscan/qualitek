import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { useWindowRows } from '../grid/paste/use-window-rows.ts'

/** As in styles/import.css: two lines of text. */
const ROW_HEIGHT = 52

const classOf = (id: string): string => `import-col-${id}`

export interface WindowTableProps<Row> {
  readonly label: string
  readonly count: number
  readonly head: readonly { readonly id: string; readonly name: ReactNode }[]
  /** Another one: the rows are asked for again. */
  readonly version: unknown
  readonly load: (from: number, count: number) => Promise<readonly Row[]>
  readonly rowKey: (row: Row) => string
  /** One cell for each of `head`. */
  readonly cells: (row: Row) => readonly ReactNode[]
}

/** A long list as a real table of which only the rows in sight are drawn, and asked for (decision 0034 §9). */
export function WindowTable<Row>(props: WindowTableProps<Row>): ReactElement {
  const { label, count, head, version, load, rowKey, cells } = props
  const scroller = useRef<HTMLDivElement>(null)
  const { from, to, onScroll } = useWindowRows(scroller, count, ROW_HEIGHT)
  const [held, setHeld] = useState<{ readonly from: number; readonly rows: readonly Row[] }>({
    from: 0,
    rows: [],
  })
  const ask = useRef(load)
  useLayoutEffect(() => {
    ask.current = load
  })
  useEffect(() => {
    let isWanted = true
    ask.current(from, to - from).then(
      (rows) => {
        if (isWanted) setHeld({ from, rows })
      },
      // The file was closed under it.
      () => undefined,
    )
    return () => {
      isWanted = false
    }
  }, [from, to, version])
  const after = Math.max(0, count - held.from - held.rows.length)
  const spacer = (rows: number, key: string): ReactElement | null =>
    rows === 0 ? null : (
      <tr key={key} className="import-spacer" aria-hidden="true">
        <td colSpan={head.length} style={{ height: rows * ROW_HEIGHT }} />
      </tr>
    )
  return (
    <div
      ref={scroller}
      className="import-rows"
      // It scrolls, and nothing in it need be reachable by a key.
      tabIndex={0}
      role="region"
      aria-label={label}
      onScroll={onScroll}
    >
      <table aria-label={label} aria-rowcount={count + 1}>
        <thead>
          <tr aria-rowindex={1}>
            {head.map(({ id, name }) => (
              <th key={id} scope="col" className={classOf(id)}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spacer(held.from, 'before')}
          {held.rows.map((row, i) => (
            <tr key={rowKey(row)} aria-rowindex={held.from + i + 2}>
              {cells(row).map((cell, at) => (
                <td key={head[at]?.id}>
                  <div className="import-cell">{cell}</div>
                </td>
              ))}
            </tr>
          ))}
          {spacer(after, 'after')}
        </tbody>
      </table>
    </div>
  )
}
