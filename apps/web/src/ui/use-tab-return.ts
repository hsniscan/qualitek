import { useEffect } from 'react'

/**
 * Calls back when the person comes back to this tab, for what may have changed meanwhile. What is
 * read then replaces what is on screen without a sign, and a failure leaves it as it is (decision
 * 0017, section 6). `onReturn` must keep its identity.
 */
export function useTabReturn(onReturn: () => void): void {
  useEffect(() => {
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') onReturn()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [onReturn])
}
