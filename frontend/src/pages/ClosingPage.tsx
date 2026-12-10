import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { closings as closingsApi, orders as ordersApi } from '@/api'
import type { ClosingView, DaySummary, OrderView } from '@/api/types'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { closingPeriod, parseCash } from '@/lib/closing'
import { rocDate } from '@/lib/roc'
import CloseForm from './closing/CloseForm'
import ClosingHistory from './closing/ClosingHistory'
import TodayPayments from './closing/TodayPayments'
import UnsettledOrders from './closing/UnsettledOrders'
import { useClosingAmend } from './closing/useClosingAmend'

export default function ClosingPage() {
  const [summary, setSummary] = useState<DaySummary | null>(null)
  const [history, setHistory] = useState<ClosingView[]>([])
  const [unsettled, setUnsettled] = useState<OrderView[]>([])
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [s, h, u] = await Promise.all([closingsApi.summary(), closingsApi.history(), ordersApi.unsettled()])
    setSummary(s)
    setHistory(h)
    setUnsettled(u)
  }, [])
  const amend = useClosingAmend(load, setError)

  useEffect(() => { load().catch((e) => setError(e.message)) }, [load])

  async function close() {
    const countedCash = parseCash(counted)
    if (!summary || closing || countedCash === null) return
    setClosing(true)
    setError('')
    try {
      await closingsApi.close(countedCash, note)
      setCounted('')
      setNote('')
      toast.success(`${rocDate(summary.date)} 已日結`)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '日結失敗')
    } finally {
      setClosing(false)
    }
  }

  if (!summary) return <PageLoading error={error} width="narrow" />
  const period = closingPeriod(summary)

  return (
    <Page width="narrow" title="收款與日結" description={`今天 ${rocDate(summary.date)}（入帳日）`}
      actions={<Badge variant="outline" className="h-7 px-3">關帳日 {summary.closedThrough ? rocDate(summary.closedThrough) : '尚未日結過'}</Badge>}>
      <ErrorAlert>{error}</ErrorAlert>
      {summary.closed && <Alert variant="success"><AlertDescription>{rocDate(summary.date)} 已日結。今日單據已不可作廢，之後的更正走更正單。</AlertDescription></Alert>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <TodayPayments summary={summary} title={period.title} />
        <CloseForm summary={summary} confirmNote={period.confirmNote} counted={counted} onCounted={setCounted} note={note} onNote={setNote}
          closing={closing} onClose={close} />
      </div>

      <UnsettledOrders orders={unsettled} />
      <ClosingHistory history={history} amend={amend} />
    </Page>
  )
}
