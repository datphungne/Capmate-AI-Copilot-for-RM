import { useCallback, useEffect, useState } from 'react'
import { buildCashHistory, type CashHistory, type RawCashHistoryFile } from '@/engine/cashHistory'
import { dataUrl } from '@/lib/static-demo'

export type CashHistoryState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'empty' }
  | { status: 'ready'; history: CashHistory }

let cache: Promise<RawCashHistoryFile> | null = null

function isHistoryFile(raw: unknown): raw is RawCashHistoryFile {
  if (typeof raw !== 'object' || raw === null) return false
  const file = raw as Partial<RawCashHistoryFile>
  return Array.isArray(file.months) && Array.isArray(file.groups) && typeof file.smes === 'object' && file.smes !== null
}

async function fetchHistory(): Promise<RawCashHistoryFile> {
  const res = await fetch(dataUrl('cash-history.json'))
  if (!res.ok) throw new Error(`cash-history.json: HTTP ${res.status}`)
  const raw: unknown = await res.json()
  if (!isHistoryFile(raw)) throw new Error('cash-history.json: unexpected format')
  return raw
}

function loadHistory(): Promise<RawCashHistoryFile> {
  if (cache) return cache
  const p = fetchHistory()
  cache = p
  p.catch(() => {
    if (cache === p) cache = null
  })
  return p
}

/** Statement history of one client. Mount only behind the consent gate: nothing is requested before consent. */
export function useCashHistory(id: string): { state: CashHistoryState; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const key = `${id}#${attempt}`
  const [result, setResult] = useState<{ key: string; state: CashHistoryState }>({ key: '', state: { status: 'loading' } })
  useEffect(() => {
    let alive = true
    const done = (state: CashHistoryState) => {
      if (alive) setResult({ key, state })
    }
    loadHistory().then(
      (file) => {
        const history = buildCashHistory(file, id)
        done(history ? { status: 'ready', history } : { status: 'empty' })
      },
      () => done({ status: 'error' }),
    )
    return () => {
      alive = false
    }
  }, [id, key])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { state: result.key === key ? result.state : { status: 'loading' }, retry }
}
