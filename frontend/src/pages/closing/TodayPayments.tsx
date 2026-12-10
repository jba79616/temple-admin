import { Link } from 'react-router'
import type { DaySummary } from '@/api/types'
import { PAYMENT_KIND } from '@/lib/labels'
import { money, rocDateTime } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { DesktopOnly, MobileItem, MobileList } from '@/components/MobileList'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export default function TodayPayments({ summary, title }: { summary: DaySummary; title: string }) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4"><CardTitle>{title}</CardTitle><CardDescription>轉功德金不動現金，不計入；匯入的歷史資料也不計入。</CardDescription></CardHeader>
      <DesktopOnly>
      <Table className="min-w-[620px]">
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            {['時間', '戶', '單號', '種類', '金額', '收款人 / 備註'].map((h) => <TableHead key={h} className={cn('text-xs text-muted-foreground', h === '金額' && 'text-right')}>{h}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {summary.payments.map((p) => (
            <TableRow key={p.id} className={p.kind !== 'CASH' ? 'text-muted-foreground' : p.amount < 0 ? 'text-destructive' : undefined}>
              <TableCell>{rocDateTime(p.createdAt).slice(-5)}</TableCell><TableCell>{p.householdNumber} {p.headName ?? ''}</TableCell>
              <TableCell><Link to={`/orders/${p.orderId}`} className="text-primary hover:underline">#{p.orderId}</Link></TableCell>
              <TableCell><Badge variant="secondary">{PAYMENT_KIND[p.kind]}</Badge></TableCell>
              <TableCell className="text-right font-medium">{p.amount > 0 ? '+' : ''}{money(p.amount)}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{p.receivedBy} {p.note}</TableCell>
            </TableRow>
          ))}
          {summary.payments.length === 0 && <TableRow className="hover:bg-transparent"><TableCell colSpan={6} className="h-20 text-center text-muted-foreground">尚無收款</TableCell></TableRow>}
        </TableBody>
      </Table>
      </DesktopOnly>
      <MobileList empty="尚無收款" label="收款">
        {summary.payments.map((p) => (
          <MobileItem key={p.id} className={p.kind !== 'CASH' ? 'opacity-70' : undefined}
            title={<>{p.householdNumber} {p.headName ?? ''} <Link to={`/orders/${p.orderId}`} className="font-normal text-primary hover:underline">#{p.orderId}</Link></>}
            right={<span className={`font-semibold ${p.amount < 0 ? 'text-destructive' : ''}`}>{p.amount > 0 ? '+' : ''}{money(p.amount)}</span>}
            meta={[rocDateTime(p.createdAt).slice(-5), <Badge key="k" variant="secondary">{PAYMENT_KIND[p.kind]}</Badge>, p.receivedBy]}>
            {p.note}
          </MobileItem>
        ))}
      </MobileList>
      <CardFooter className="justify-between border-t py-3 text-base font-bold"><span>系統合計（只算現金）</span><span className="tabular-nums">{money(summary.systemCash)}</span></CardFooter>
    </Card>
  )
}
