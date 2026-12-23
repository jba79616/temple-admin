import { useState, type ReactNode } from 'react'
import { PencilIcon, XIcon } from 'lucide-react'
import RocDateInput from '@/components/RocDateInput'
import type { AddChange, PriceOverride, RegistrationChanges } from '@/lib/registration'
import { overridePriceError, overrideReasonError, parseOverride } from '@/lib/registration'
import { money, rocDate, rocYear, todayIso } from '@/lib/roc'
import { returnFocusHandlers } from '@/lib/shortcuts'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import type { Backfill } from './useBackfill'
import { isCtrlEnter } from './useCtrlEnter'

interface Props {
  changes: RegistrationChanges
  canOverride: boolean
  onOverride: (key: string, override: PriceOverride | null) => void
  backfill: Backfill
  onConfirm: () => void
  cannotSave: boolean
  /** 存檔中（含存好後重新載入）：按鈕先停用，免得開出上一張單內容的確認框 */
  saving: boolean
  year: number
  /** 照去年後去年有斗、還沒選斗型的成員姓名：提醒一下，不擋存檔 */
  baguaToPick?: string[]
}

/** 改單價（ADMIN）：原因必填、改後單價，取代以前的兩次 window.prompt。 */
function OverrideDialog({ add, onClose, onSave }: { add: AddChange | null; onClose: () => void; onSave: (o: PriceOverride) => void }) {
  const [reason, setReason] = useState('同年取消後再加回')
  const [price, setPrice] = useState('0')
  const reasonError = !reason.trim() ? '請填改價原因' : overrideReasonError(reason)
  const priceError = overridePriceError(price)
  const override = parseOverride(reason, price)
  return (
    <Dialog open={add !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>改單價</DialogTitle>
          <DialogDescription>{add ? `${add.member.name} · ${add.type.name}，原價 ${money(add.price)}` : ''}</DialogDescription>
        </DialogHeader>
        {/* 戶頁的 Ctrl+Enter 是「存檔並收款」；在改價框裡按改成套用改價，不能跳去收款而把改價丟掉 */}
        <form id="override-form" onSubmit={(e) => { e.preventDefault(); if (override) onSave(override) }}
          onKeyDown={(e) => { if (isCtrlEnter(e)) { e.preventDefault(); e.stopPropagation(); e.currentTarget.requestSubmit() } }}>
          <FieldGroup className="gap-4">
            <Field data-invalid={!!reasonError || undefined}>
              <FieldLabel htmlFor="ov-reason">改價原因（必填）</FieldLabel>
              <Input id="ov-reason" value={reason} autoFocus onChange={(e) => setReason(e.target.value)} aria-invalid={!!reasonError} />
              <FieldError>{reasonError}</FieldError>
            </Field>
            <Field data-invalid={!!priceError || undefined}>
              <FieldLabel htmlFor="ov-price">改後單價</FieldLabel>
              <Input id="ov-price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={!!priceError} />
              <FieldError>{priceError}</FieldError>
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" form="override-form" disabled={!override}>改價</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Line({ label, amount, strong, indent }: { label: ReactNode; amount: ReactNode; strong?: boolean; indent?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-1.5 ${indent ? 'pl-3 text-muted-foreground' : ''} ${strong ? 'font-medium' : ''}`}>
      <span className="min-w-0">{label}</span><span className="shrink-0 tabular-nums">{amount}</span>
    </div>
  )
}

/** 戶頁右側「本次應收」：逐項列出新增、取消、應收，補登日期，「存檔並收款」打開確認框。 */
export default function ChargePanel({ changes, canOverride, onOverride, backfill: b, onConfirm, cannotSave, saving, year, baguaToPick = [] }: Props) {
  const [overriding, setOverriding] = useState<AddChange | null>(null)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">本次應收</CardTitle>
        <CardDescription>民國 {rocYear(year)} 年</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="flex flex-col">
          {/* 明細很多時在框內捲動，「應收」與存檔按鈕一直看得到 */}
          <div className="max-h-[min(42vh,24rem)] divide-y overflow-y-auto pr-1" data-testid="charge-lines">
          <Line strong label={`新增 ${changes.adds.length} 盞`} amount={money(changes.addSum)} />
          {changes.adds.map((a) => (
            <div key={a.key} className="flex items-center justify-between gap-2 py-1.5 pl-3 text-muted-foreground">
              <span className="min-w-0">
                {a.member.name} · {a.type.name}
                {a.override && <Badge variant="warning" className="ml-1.5 h-auto whitespace-normal">改價：{a.override.reason}</Badge>}
              </span>
              <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                {money(a.price)}
                {canOverride && (a.override
                  ? <Button type="button" variant="ghost" size="icon-xs" aria-label={`取消改價 ${a.member.name} ${a.type.name}`} title="取消改價" onClick={() => onOverride(a.key, null)}><XIcon /></Button>
                  : <Button type="button" variant="ghost" size="icon-xs" aria-label={`改價 ${a.member.name} ${a.type.name}`} title="改價" onClick={() => setOverriding(a)}><PencilIcon /></Button>)}
              </span>
            </div>
          ))}
          <Line strong label={`取消 ${changes.removes.length} 盞，折抵`} amount={`−${money(changes.removeSum)}`} />
          {changes.removes.map((r) => <Line key={r.key} indent label={`${r.member.name} · ${r.type.name}`} amount={`−${money(r.price)}`} />)}
          </div>
          <div className="flex items-baseline justify-between border-t-2 border-foreground pt-2.5 text-2xl font-bold">
            <span>應收</span><span className="tabular-nums" data-testid="due">{money(changes.due)}</span>
          </div>
        </div>
        {changes.due < 0 && (
          <Alert variant="warning"><AlertDescription>不退費，差額 {money(-changes.due)} 轉功德金，系統以「轉功德金」結清</AlertDescription></Alert>
        )}
        {baguaToPick.length > 0 && (
          <Alert variant="warning" data-testid="bagua-to-pick">
            <AlertDescription>去年有安八卦斗、斗型待選：{baguaToPick.join('、')}。看單子在那一列按 <Kbd>N</Kbd> 打編號或按 <Kbd>B</Kbd> 選；不安就不用理，存檔不受影響。</AlertDescription>
          </Alert>
        )}

        <div className="flex items-center gap-3">
          <Switch id="bf-on" checked={b.on} onCheckedChange={b.setOn} />
          <Label htmlFor="bf-on" className="font-normal">補登紙本（填紙本上的日期）</Label>
        </div>
        {b.on && (
          <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap gap-3">
              <RocDateInput id="bf-reg" label="登記日（民國）" value={b.regDate} max={todayIso()} onChange={b.setRegDate} />
              <RocDateInput id="bf-pay" label="收款日（民國）" value={b.payDate} max={todayIso()} onChange={b.setPayDate} />
            </div>
            <p className="text-xs text-muted-foreground">入帳日永遠是今天，日結看入帳日；報表看登記日與收款日。</p>
          </div>
        )}
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-2">
        <Button type="button" size="lg" className="h-12 text-base" disabled={cannotSave || saving} onClick={onConfirm}>存檔並收款</Button>
        <p className="text-xs text-muted-foreground">
          <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> 也可以。存檔會在同一筆交易寫入單據、明細、狀態表與收款。
        </p>
      </CardFooter>
      {overriding && <OverrideDialog add={overriding} onClose={() => setOverriding(null)} onSave={(o) => { onOverride(overriding.key, o); setOverriding(null) }} />}
    </Card>
  )
}

/** 存檔前的確認框：重述應收、日期、收款人；Enter 或再按一次 Ctrl+Enter 就確認收款。 */
export function ConfirmSaveDialog({ open, onOpenChange, changes, backfill: b, receiver, saving, onSave }: {
  open: boolean; onOpenChange: (open: boolean) => void; changes: RegistrationChanges; backfill: Backfill; receiver?: string; saving: boolean; onSave: () => void
}) {
  const [focus] = useState(returnFocusHandlers)
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o) }}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={focus.onCloseAutoFocus}
        onOpenAutoFocus={(e) => { focus.remember(); e.preventDefault(); document.getElementById('confirm-save')?.focus() }}>
        <DialogHeader>
          <DialogTitle>確認收款 {money(changes.due)} 並存檔？</DialogTitle>
          <DialogDescription>
            新增 {changes.adds.length} 盞、取消 {changes.removes.length} 盞。
            {b.on ? `補登：登記日 ${rocDate(b.regDate)}、收款日 ${rocDate(b.payDate)}，入帳日為今天` : '入帳日與收款日皆為今天'}，收款人 {receiver}。
          </DialogDescription>
        </DialogHeader>
        {changes.due < 0 && <p className="text-sm text-warning-foreground">不退費，差額 {money(-changes.due)} 轉功德金。</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>返回修改</Button>
          <Button id="confirm-save" type="button" disabled={saving} onClick={onSave}>{saving && <Spinner />}確認收款</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
