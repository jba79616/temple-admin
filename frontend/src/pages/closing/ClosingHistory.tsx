import { Fragment } from 'react'
import { PencilIcon } from 'lucide-react'
import type { ClosingView } from '@/api/types'
import { signedMoney } from '@/lib/closing'
import { money, rocDate, rocDateTime } from '@/lib/roc'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useIsMobile } from '@/hooks/use-mobile'
import { DesktopOnly, MobileItem, MobileList } from '@/components/MobileList'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { ClosingAmend } from './useClosingAmend'

export default function ClosingHistory({ history, amend }: { history: ClosingView[]; amend: ClosingAmend }) {
  // 修改實點的表單只畫在看得到的那一份（桌面表格或手機卡片），id 與游標 ref 才不會重複
  const isMobile = useIsMobile()
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4"><CardTitle>日結歷史</CardTitle><CardDescription>實點打錯只能改最新一次，原值會留下；更早的差額請開更正單對銷</CardDescription></CardHeader>
      <DesktopOnly>
      <Table className="min-w-[600px]">
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            <TableHead className="text-xs text-muted-foreground">日期</TableHead>
            <TableHead className="text-right text-xs text-muted-foreground">系統合計</TableHead>
            <TableHead className="text-right text-xs text-muted-foreground">實點</TableHead>
            <TableHead className="text-right text-xs text-muted-foreground">長短款</TableHead>
            <TableHead className="text-xs text-muted-foreground">日結人 / 備註</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {history.map((h, i) => (
            <Fragment key={h.closingDate}>
              <TableRow>
                <TableCell>{rocDate(h.closingDate)}</TableCell><TableCell className="text-right">{money(h.systemCash)}</TableCell><TableCell className="text-right">{money(h.countedCash)}</TableCell>
                <TableCell className={`text-right font-medium ${h.difference === 0 ? 'text-success-foreground' : 'text-destructive'}`}>{signedMoney(h.difference)}</TableCell>
                <TableCell className="text-xs whitespace-normal text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{h.closedBy} {h.note}</span>
                    {i === 0 && amend.date === null && <Button type="button" size="xs" variant="outline" onClick={() => amend.start(h)}><PencilIcon />修改實點</Button>}
                  </div>
                  {h.originalCountedCash !== null && (
                    <div>原實點 {money(h.originalCountedCash)}，{h.amendedBy}{h.amendedAt ? ` ${rocDateTime(h.amendedAt)}` : ''} 改：{h.amendReason}</div>
                  )}
                </TableCell>
              </TableRow>
              {h.closingDate === amend.date && !isMobile && <AmendRow closing={h} amend={amend} />}
            </Fragment>
          ))}
          {history.length === 0 && <TableRow className="hover:bg-transparent"><TableCell colSpan={5} className="h-20 text-center text-muted-foreground">尚未日結過</TableCell></TableRow>}
        </TableBody>
      </Table>
      </DesktopOnly>
      <MobileList empty="尚未日結過" label="日結歷史">
        {history.map((h, i) => (
          <MobileItem key={h.closingDate} title={rocDate(h.closingDate)}
            right={<span className={`font-semibold ${h.difference === 0 ? 'text-success-foreground' : 'text-destructive'}`}>{signedMoney(h.difference)}</span>}
            meta={[`系統 ${money(h.systemCash)}`, `實點 ${money(h.countedCash)}`, h.closedBy]}>
            {h.note}
            {h.originalCountedCash !== null && <div>原實點 {money(h.originalCountedCash)}，{h.amendedBy}{h.amendedAt ? ` ${rocDateTime(h.amendedAt)}` : ''} 改：{h.amendReason}</div>}
            {i === 0 && amend.date === null && <Button type="button" size="xs" variant="outline" className="mt-1.5" onClick={() => amend.start(h)}><PencilIcon />修改實點</Button>}
            {h.closingDate === amend.date && isMobile && <div className="mt-2 rounded-lg bg-info-soft/60 p-3 text-foreground"><AmendForm closing={h} amend={amend} /></div>}
          </MobileItem>
        ))}
      </MobileList>
    </Card>
  )
}

function AmendRow({ closing, amend }: { closing: ClosingView; amend: ClosingAmend }) {
  return (
    <TableRow className="bg-info-soft/60 hover:bg-info-soft/60">
      <TableCell colSpan={5} className="whitespace-normal"><AmendForm closing={closing} amend={amend} /></TableCell>
    </TableRow>
  )
}

/** 修改最新一筆日結的實點：桌面在表格列下方、手機在卡片裡。 */
function AmendForm({ closing, amend }: { closing: ClosingView; amend: ClosingAmend }) {
  return (
        <form className="flex flex-col gap-3 py-1" onSubmit={(e) => { e.preventDefault(); amend.submit() }}>
          <strong>修改 {rocDate(closing.closingDate)} 的實點金額</strong>
          <div className="flex flex-wrap items-end gap-3">
            <Field className="w-36" data-invalid={!!amend.cashError || undefined}>
              <FieldLabel htmlFor="amend-cash" className="text-xs">實點現金</FieldLabel>
              <Input id="amend-cash" ref={amend.cashInput} inputMode="numeric" className="bg-background" value={amend.cash} onChange={(e) => amend.setCash(e.target.value)} />
            </Field>
            <Field className="min-w-60 flex-1">
              <FieldLabel htmlFor="amend-reason" className="text-xs">原因（必填）</FieldLabel>
              <Input id="amend-reason" maxLength={200} className="bg-background" placeholder="例：實點 4300 打成 4600" value={amend.reason} onChange={(e) => amend.setReason(e.target.value)} />
            </Field>
            <Button type="submit" disabled={!amend.canSubmit}>{amend.busy && <Spinner />}{amend.busy ? '修改中…' : '確認修改'}</Button>
            <Button type="button" variant="outline" onClick={amend.cancel}>取消</Button>
          </div>
          {amend.cashError && <FieldError>{amend.cashError}</FieldError>}
          <span className="text-xs text-muted-foreground">系統合計不變，長短款會重算。修改人與原因會記在這筆日結上。</span>
        </form>
  )
}
