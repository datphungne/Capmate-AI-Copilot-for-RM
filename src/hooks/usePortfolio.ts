import { useCallback, useEffect, useState } from 'react'
import { loadPortfolio, resetPortfolioCache } from '../data/loader'
import type { Portfolio } from '../data/types'

export type PortfolioState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: Portfolio }

/** Loads the 1,350-profile snapshot with explicit loading / error / ready states. */
export function usePortfolio(): PortfolioState & { retry: () => void } {
  const [state, setState] = useState<PortfolioState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    loadPortfolio().then(
      (data) => alive && setState({ status: 'ready', data }),
      (e: unknown) => alive && setState({ status: 'error', message: e instanceof Error ? e.message : 'Lỗi không xác định' }),
    )
    return () => {
      alive = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    resetPortfolioCache()
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  return { ...state, retry }
}
