import type { OrderView } from '@/api/types'
import { ITEM_ACTION, PAYMENT_KIND } from '@/lib/labels'
import { money, rocDate } from '@/lib/roc'
import { Badge } from '@/components/ui/badge'
import { Card, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { DesktopOnly, MobileItem, MobileList } from '@/components/MobileList'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const Head = ({ cols }: { cols: string[] }) => (
  <TableHeader className="bg-muted/50"><TableRow className="hover:bg-transparent">{cols.map((c) => <TableHead key={c} className="text-xs text-muted-foreground">{c}</TableHead>)}</TableRow></TableHeader>
)

export default function OrderLines({ order }: { order: OrderView }) {
  return (
    <div className="grid items-start gap-4">
      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4"><CardTitle>登記明細</CardTitle></CardHeader>
        <DesktopOnly>
        <Table className="min-w-[520px]">
          <Head cols={['成員', '燈種', '動作', '單價', '備註']} />
          <TableBody>
            {order.items.map((i) => (
              <TableRow key={i.id}>
                <TableCell>{i.memberName}</TableCell><TableCell>{i.lightTypeName}</TableCell>
                <TableCell><Badge variant={i.action === 'ADD' ? 'success' : 'destructive'}>{ITEM_ACTION[i.action]}</Badge></TableCell>
                <TableCell>{money(i.unitPrice)}</TableCell><TableCell className="text-xs whitespace-normal text-muted-foreground">{i.overrideReason}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </DesktopOnly>
        <MobileList label="登記明細">
          {order.items.map((i) => (
            <MobileItem key={i.id} title={`${i.memberName} · ${i.lightTypeName}`} right={money(i.unitPrice)}
              meta={[<Badge key="a" variant={i.action === 'ADD' ? 'success' : 'destructive'}>{ITEM_ACTION[i.action]}</Badge>]}>
              {i.overrideReason}
            </MobileItem>
          ))}
        </MobileList>
        <CardFooter className="justify-between border-t py-3 text-base font-bold"><span>應收</span><span className="tabular-nums">{money(order.totalDue)}</span></CardFooter>
      </Card>
      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4"><CardTitle>收款</CardTitle></CardHeader>
        <DesktopOnly>
        <Table className="min-w-[520px]">
          <Head cols={['種類', '金額', '收款日', '入帳日', '收款人 / 備註']} />
          <TableBody>
            {order.payments.map((p) => (
              <TableRow key={p.id}>
                <TableCell><Badge variant="secondary">{PAYMENT_KIND[p.kind]}</Badge></TableCell><TableCell>{p.amount > 0 ? '+' : ''}{money(p.amount)}</TableCell>
                <TableCell>{rocDate(p.receivedOn)}</TableCell><TableCell>{rocDate(p.postedOn)}</TableCell><TableCell className="text-xs whitespace-normal text-muted-foreground">{p.receivedBy} {p.note}</TableCell>
              </TableRow>
            ))}
            {order.payments.length === 0 && <TableRow className="hover:bg-transparent"><TableCell colSpan={5} className="text-muted-foreground">無收款</TableCell></TableRow>}
          </TableBody>
        </Table>
        </DesktopOnly>
        <MobileList empty="無收款" label="收款">
          {order.payments.map((p) => (
            <MobileItem key={p.id} title={<Badge variant="secondary">{PAYMENT_KIND[p.kind]}</Badge>} right={<span className="font-medium">{p.amount > 0 ? '+' : ''}{money(p.amount)}</span>}
              meta={[`收款日 ${rocDate(p.receivedOn)}`, `入帳日 ${rocDate(p.postedOn)}`, p.receivedBy]}>
              {p.note}
            </MobileItem>
          ))}
        </MobileList>
        <CardFooter className="flex-wrap justify-between gap-2 border-t py-3 text-base font-bold">
          <span>結清狀態</span>
          <span className={order.balance === 0 ? 'text-success-foreground' : 'text-destructive'}>
            {order.balance === 0 ? `已結清（應收 ${money(order.totalDue)}，已收 ${money(order.paid)}）` : `差額 ${money(order.balance)}`}
          </span>
        </CardFooter>
      </Card>
    </div>
  )
}
