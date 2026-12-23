import { keepHeadingFocus } from '../ui/page-heading.tsx'
import { currentLocation, navigate } from './routing.ts'

/**
 * The address moves on by itself, as from the entry of a project to its first page: the page in
 * between leaves no step for the back button, and for the focus both are one move.
 */
export function moveOn(path: string): void {
  if (currentLocation() === path) return
  keepHeadingFocus()
  navigate(path, { replace: true })
}
