/** Gives a file that was made on the page to the person, as a download. */
export function saveFile(file: Blob, name: string): void {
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
