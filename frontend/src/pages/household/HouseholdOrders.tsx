import { Link } from 'react-router'
import type { OrderView } from '@/api/types'
import { ORDER_KIND, ORDER_STATUS } from '@/lib/labels'
import { orderContentText } from '@/lib/registration'
import { money, rocDate } from '@/lib/roc'
import { Badge } from '@/components/ui/badge'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export default function HouseholdOrders({ orders }: { orders: OrderView[] }) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>本戶單據</CardTitle>
        <CardDescription>點單號看明細、作廢或開更正單</CardDescription>
      </CardHeader>
      <Table className="min-w-[760px]">
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            {['單號', '登記日', '種類', '狀態', '內容', '應收', '結清', '開單人'].map((h) => <TableHead key={h} className="text-xs text-muted-foreground">{h}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id}>
              <TableCell><Link to={`/orders/${o.id}`} className="font-semibold text-primary hover:underline">#{o.id}</Link></TableCell>
              <TableCell>{rocDate(o.registeredOn)}</TableCell>
              <TableCell><Badge variant="secondary">{ORDER_KIND[o.kind]}</Badge></TableCell>
              <TableCell><Badge variant={o.status === 'VOIDED' ? 'destructive' : 'success'}>{ORDER_STATUS[o.status]}</Badge></TableCell>
              <TableCell className="max-w-96 min-w-64 text-xs whitespace-normal text-muted-foreground">{orderContentText(o)}</TableCell>
              <TableCell>{money(o.totalDue)}</TableCell>
              <TableCell className={o.balance === 0 ? 'text-success-foreground' : 'text-destructive'}>{o.balance === 0 ? '已結清' : `差額 ${money(o.balance)}`}</TableCell>
              <TableCell className="text-muted-foreground">{o.createdBy}</TableCell>
            </TableRow>
          ))}
          {orders.length === 0 && <TableRow className="hover:bg-transparent"><TableCell colSpan={8} className="h-20 text-center text-muted-foreground">尚無單據</TableCell></TableRow>}
        </TableBody>
      </Table>
    </Card>
  )
}
