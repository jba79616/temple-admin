import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PrinterIcon } from 'lucide-react'
import type { OrderView } from '@/api/types'
import { orderStatusText } from '@/lib/correction'
import { ORDER_KIND } from '@/lib/labels'
import { hasBaguaCardsToPrint, hasCardsToPrint, orderBaguaCardsPath, orderCardsPath } from '@/lib/orders'
import { rocDate, rocYear } from '@/lib/roc'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

function Item({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex flex-col gap-0.5"><dt className="text-xs text-muted-foreground">{label}</dt><dd>{children}</dd></div>
}

export default function OrderSummary({ order }: { order: OrderView }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
          <Item label="單號"><span className="text-2xl font-bold">#{order.id}</span></Item>
          <Item label="種類"><Badge variant="secondary">{ORDER_KIND[order.kind]}</Badge></Item>
          <Item label="狀態"><span className={`font-semibold ${order.status === 'VOIDED' ? 'text-destructive' : 'text-success-foreground'}`}>{orderStatusText(order)}</span></Item>
          <Item label="年度">民國 {rocYear(order.year)} 年</Item>
          <Item label="登記日">{rocDate(order.registeredOn)}</Item>
          <Item label="入帳日">{rocDate(order.postedOn)}（{order.closed ? '已日結，該日凍結' : '尚未日結'}）</Item>
          <Item label="開單人">{order.createdBy}</Item>
          {order.correctsOrderId && <Item label="更正原單"><Link to={`/orders/${order.correctsOrderId}`} className="text-primary hover:underline">#{order.correctsOrderId}</Link></Item>}
          {order.note && <Item label="備註 / 原因">{order.note}</Item>}
        </dl>
        {hasCardsToPrint(order) && (
          <Button asChild variant="outline" title="只印這張單新增、現在還有效的燈；後來取消或改由其他單點的不印，頁面上會提示未列入幾盞">
            <a href={orderCardsPath(order.id)} target="_blank" rel="noreferrer"><PrinterIcon />列印本單安燈卡</a>
          </Button>
        )}
        {hasBaguaCardsToPrint(order) && (
          <Button asChild variant="outline" title="只印這張單新增、現在還有效的八卦斗，一項一張">
            <a href={orderBaguaCardsPath(order.id)} target="_blank" rel="noreferrer"><PrinterIcon />列印本單八卦小卡</a>
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
