import { RotateCcwIcon, Trash2Icon } from 'lucide-react'
import type { HouseholdDetail, OrderView } from '@/api/types'
import Crumbs from '@/components/Crumbs'
import { ErrorAlert, Page } from '@/components/Page'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { householdLabel } from '@/lib/householdForm'
import { genderLabel } from '@/lib/labels'
import { rocDateTime } from '@/lib/roc'
import HouseholdOrders from './HouseholdOrders'

/** 已刪除的戶：只能看單據和復原整戶，不能安燈、改資料。 */
export default function DeletedHousehold({ detail, orders, error, restoring, onRestore }: {
  detail: HouseholdDetail; orders: OrderView[]; error: string; restoring: boolean; onRestore: () => void
}) {
  const together = detail.deletedMembers.filter((m) => m.withHousehold)
  const earlier = detail.deletedMembers.length - together.length
  const address = `${detail.city ?? ''}${detail.district ?? ''}${detail.address ?? ''}`
  return (
    <Page className="gap-3 sm:pt-4">
      <Crumbs items={[{ to: '/registry?view=deleted', label: '已刪除的戶' }, { label: householdLabel(detail) }]} />
      <Alert variant="destructive">
        <Trash2Icon />
        <AlertTitle>這一戶已刪除</AlertTitle>
        <AlertDescription>{rocDateTime(detail.deletedAt)}，原因：{detail.deleteReason ?? '—'}。復原後成員、戶長、今年的燈與帖子都跟刪除前一樣。</AlertDescription>
      </Alert>
      <ErrorAlert>{error}</ErrorAlert>
      <Card className="gap-0 py-0">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
          <div className="flex flex-col gap-1">
            <CardTitle>{householdLabel(detail)}</CardTitle>
            <CardDescription>{[address, detail.phone].filter(Boolean).join('　') || '沒有地址'}</CardDescription>
          </div>
          <Button type="button" disabled={restoring} onClick={onRestore}>{restoring ? <Spinner /> : <RotateCcwIcon />}復原整戶（{together.length} 人）</Button>
        </CardHeader>
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              {['姓名', '性別', '生辰'].map((h) => <TableHead key={h} className="text-xs text-muted-foreground">{h}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {together.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-semibold">{m.name}</TableCell>
                <TableCell>{genderLabel(m.gender)}</TableCell>
                <TableCell>{m.birthText}</TableCell>
              </TableRow>
            ))}
            {together.length === 0 && <TableRow className="hover:bg-transparent"><TableCell colSpan={3} className="h-16 text-center text-muted-foreground">刪除時沒有在籍成員</TableCell></TableRow>}
          </TableBody>
        </Table>
        {earlier > 0 && <p className="border-t px-4 py-3 text-sm text-muted-foreground">另有 {earlier} 位在整戶刪除前就個別刪除了，復原整戶時不會一起回來，復原後可在戶頁個別復原。</p>}
      </Card>
      <HouseholdOrders orders={orders} />
    </Page>
  )
}
