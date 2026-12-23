/** Puts a text on the clipboard; false where the browser does not let the page do it. */
export async function copyToClipboard(text: string): Promise<boolean> {
  // Missing outside https and localhost, although the type says it is always there.
  const nav: { readonly clipboard?: Pick<Clipboard, 'writeText'> } = navigator
  if (nav.clipboard === undefined) return false
  try {
    await nav.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** What came of the last press on a copy button. */
export type Copy = 'none' | 'copied' | 'failed'
