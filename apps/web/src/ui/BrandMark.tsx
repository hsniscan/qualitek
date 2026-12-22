import type { ReactElement } from 'react'

/** The product sign, always next to the product name; drawn in styles, so it says nothing itself. */
export function BrandMark(): ReactElement {
  return <span className="brand-mark" aria-hidden="true" />
}
