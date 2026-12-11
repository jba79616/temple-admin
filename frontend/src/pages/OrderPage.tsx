import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { FilePenLineIcon, PrinterIcon, XCircleIcon } from 'lucide-react'
import { toast } from 'sonner'
import { orders as ordersApi } from '@/api'
import type { OrderView } from '@/api/types'
import Crumbs from '@/components/Crumbs'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/lib/auth'
import { hasCardsToPrint, orderCardsPath } from '@/lib/orders'
import { money, rocDateTime } from '@/lib/roc'
import { useUnsavedGuard } from '@/lib/useUnsavedGuard'
import CorrectionPanel from './order/CorrectionPanel'
import OrderLines from './order/OrderLines'
import OrderSummary from './order/OrderSummary'
import { useOrderCorrection } from './order/useOrderCorrection'
import VoidPanel from './order/VoidPanel'

export default function OrderPage() {
  const { id } = useParams()
  const orderId = Number(id)
  const { me } = useAuth()
  const isAdmin = me?.role === 'ADMIN'
  const [order, setOrder] = useState<OrderView | null>(null)
  const [error, setError] = useState('')
  const [voiding, setVoiding] = useState(false)
  const [voidReason, setVoidReason] = useState('')
  // 作廢失敗的訊息放在對話框裡：頁面上的錯誤橫幅會被對話框的遮罩蓋住
  const [voidError, setVoidError] = useState('')
  const [created, setCreated] = useState<OrderView | null>(null)
  const [busy, setBusy] = useState(false)
  const correction = useOrderCorrection(order)

  const load = useCallback(async () => setOrder(await ordersApi.get(orderId)), [orderId])
  useEffect(() => { load().catch((e) => setError(e.message)) }, [load])

  useUnsavedGuard(correction.correcting && !busy && correction.touched)

  async function doVoid() {
    if (busy) return
    setBusy(true)
    setVoidError('')
    try {
      await ordersApi.void(orderId, voidReason.trim())
      setVoiding(false)
      toast.success(`單據 #${orderId} 已作廢，請把現金退還信眾`)
      await load()
    } catch (e) {
      setVoidError(e instanceof Error ? e.message : '作廢失敗')
    } finally {
      setBusy(false)
    }
  }

  async function doCorrect() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await ordersApi.correct(orderId, correction.request())
      setCreated(result)
      correction.setCorrecting(false)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '更正失敗')
    } finally {
      setBusy(false)
    }
  }

  if (!order) return <PageLoading error={error} width="narrow" />

  return (
    <Page width="narrow">
      <Crumbs items={[{ to: `/households/${order.householdId}`, label: `戶 ${order.householdNumber} ${order.headName ?? ''}` }, { label: `單據 #${order.id}` }]} />
      <ErrorAlert>{error}</ErrorAlert>
      {created && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-foreground" aria-live="polite">
          <span>已開更正單 <Link to={`/orders/${created.id}`} className="font-semibold underline">#{created.id}</Link>，應收 {money(created.totalDue)}，{created.balance === 0 ? '已結清' : `差額 ${money(created.balance)} 待處理`}。原單與原日期的日結都不變。</span>
          {hasCardsToPrint(created) && <Button asChild size="sm" className="ml-auto"><a href={orderCardsPath(created.id)} target="_blank" rel="noreferrer"><PrinterIcon />列印更正單安燈卡</a></Button>}
        </div>
      )}

      <OrderSummary order={order} />
      <OrderLines order={order} />

      {isAdmin && order.status === 'ACTIVE' && order.kind !== 'IMPORT' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">動作（管理員）</CardTitle>
            <CardDescription>
              {!order.closed ? '入帳日尚未日結，可以沖正：整張作廢，現金退還，狀態表復原。' : '入帳日已日結，原單凍結。只能開更正單調整，差額記在今天。'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {!order.closed && <div><Button type="button" variant="destructive" onClick={() => { setVoidError(''); setVoiding(true) }}><XCircleIcon />作廢此單</Button></div>}
            {order.closed && !correction.correcting && (
              <div><Button type="button" onClick={() => correction.open().catch((e) => setError(e.message))}><FilePenLineIcon />開更正單</Button></div>
            )}
            {correction.correcting && correction.detail && (
              <CorrectionPanel orderId={order.id} detail={correction.detail} correction={correction} busy={busy} onSave={doCorrect} onError={setError} />
            )}
          </CardContent>
        </Card>
      )}
      <VoidPanel open={voiding} paid={order.paid} reason={voidReason} onReason={setVoidReason} busy={busy} error={voidError} onConfirm={doVoid} onCancel={() => setVoiding(false)} />

      <Card size="sm">
        <CardHeader><CardTitle>稽核</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-1 text-sm text-muted-foreground">
          <div>{rocDateTime(order.createdAt)} {order.createdBy} 開單，應收 {money(order.totalDue)}</div>
          {order.voidedAt && <div>{rocDateTime(order.voidedAt)} {order.voidedBy} 作廢：{order.voidReason}</div>}
        </CardContent>
      </Card>
    </Page>
  )
}
