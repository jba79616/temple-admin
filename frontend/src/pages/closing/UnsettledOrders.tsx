import { Link } from 'react-router'
import type { OrderView } from '@/api/types'
import { ORDER_KIND } from '@/lib/labels'
import { money, rocDate } from '@/lib/roc'
import { Badge } from '@/components/ui/badge'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { DesktopOnly, MobileItem, MobileList } from '@/components/MobileList'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export default function UnsettledOrders({ orders }: { orders: OrderView[] }) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4"><CardTitle>差額待處理</CardTitle><CardDescription>結清狀態不為零的單，點單號進去處理</CardDescription></CardHeader>
      <DesktopOnly>
      <Table className="min-w-[560px]">
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">{['入帳日', '戶', '單號', '種類', '差額', '備註'].map((h) => <TableHead key={h} className={`text-xs text-muted-foreground ${h === '差額' ? 'text-right' : ''}`}>{h}</TableHead>)}</TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id}>
              <TableCell>{rocDate(o.postedOn)}</TableCell><TableCell>{o.householdNumber} {o.headName ?? ''}</TableCell>
              <TableCell><Link to={`/orders/${o.id}`} className="text-primary hover:underline">#{o.id}</Link></TableCell>
              <TableCell><Badge variant="secondary">{ORDER_KIND[o.kind]}</Badge></TableCell>
              <TableCell className="text-right font-medium">{money(o.balance)}</TableCell><TableCell className="text-xs whitespace-normal text-muted-foreground">{o.note}</TableCell>
            </TableRow>
          ))}
          {orders.length === 0 && <TableRow className="hover:bg-transparent"><TableCell colSpan={6} className="h-20 text-center text-muted-foreground">沒有待處理的差額</TableCell></TableRow>}
        </TableBody>
      </Table>
      </DesktopOnly>
      <MobileList empty="沒有待處理的差額" label="差額待處理">
        {orders.map((o) => (
          <MobileItem key={o.id} title={<>{o.householdNumber} {o.headName ?? ''} <Link to={`/orders/${o.id}`} className="font-normal text-primary hover:underline">#{o.id}</Link></>}
            right={<span className="font-semibold">{money(o.balance)}</span>} meta={[`入帳日 ${rocDate(o.postedOn)}`, <Badge key="k" variant="secondary">{ORDER_KIND[o.kind]}</Badge>]}>
            {o.note}
          </MobileItem>
        ))}
      </MobileList>
    </Card>
  )
}
