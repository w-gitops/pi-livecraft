/** On touch, try native copy during the tap. Don't await before starting a fallback write. */
export async function copyText(
  text: string,
  nativeCopy: () => boolean,
  writeText: ((text: string) => Promise<void>) | undefined,
  preferNative: boolean,
): Promise<void> {
  if (text === '') throw new Error('Nothing to copy')

  if (preferNative || writeText === undefined) {
    if (invokeNative(nativeCopy)) return
    if (writeText !== undefined) {
      await writeText(text)
      return
    }
    throw new Error('Copy failed')
  }

  try {
    await writeText(text)
  } catch (cause) {
    if (invokeNative(nativeCopy)) return
    throw cause
  }
}

function invokeNative(nativeCopy: () => boolean): boolean {
  try {
    return nativeCopy()
  } catch {
    return false
  }
}
