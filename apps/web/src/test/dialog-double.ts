// jsdom knows <dialog> but not showModal() and close(). This double keeps what the pages rely on:
// the open attribute, focus going into the dialog and back to where it was, and focus staying
// inside while it is open (the rest of the page is inert in a browser).

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]'

export function installDialogDouble(): void {
  const cameFrom = new WeakMap<HTMLDialogElement, Element | null>()
  const nativeFocus = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'focus')?.value as (
    this: HTMLElement,
    options?: FocusOptions,
  ) => void
  const focus = (element: HTMLElement): void => {
    nativeFocus.call(element)
  }

  HTMLElement.prototype.focus = function (this: HTMLElement): void {
    // The uppermost: one that was opened from another lies in it, or behind it on the page.
    const open = [...document.querySelectorAll('dialog[open]')].at(-1)
    if (open === undefined || open.contains(this)) focus(this)
  }
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
    cameFrom.set(this, document.activeElement)
    this.setAttribute('open', '')
    this.querySelector<HTMLElement>(FOCUSABLE)?.focus()
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement): void {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    const before = cameFrom.get(this)
    if (before instanceof HTMLElement && before.isConnected) focus(before)
  }
}
