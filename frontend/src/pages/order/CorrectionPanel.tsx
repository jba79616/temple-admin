import type { ReactNode } from 'react'
import { SearchIcon, XIcon } from 'lucide-react'
import type { HouseholdDetail } from '@/api/types'
import LanternMatrix from '@/components/LanternMatrix'
import { dueText } from '@/lib/correction'
import { money } from '@/lib/roc'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Spinner } from '@/components/ui/spinner'
import type { OrderCorrection } from './useOrderCorrection'

interface Props {
  orderId: number
  detail: HouseholdDetail
  correction: OrderCorrection
  busy: boolean
  onSave: () => void
  onError: (message: string) => void
}

function MatrixBox({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2 text-sm font-semibold">{title}{action}</div>
      {children}
    </div>
  )
}

export default function CorrectionPanel({ orderId, detail, correction: c, busy, onSave, onError }: Props) {
  const fail = (err: Error) => onError(err.message)
  return (
    <div className="flex flex-col gap-4 rounded-xl border-2 border-primary/40 bg-info-soft/60 p-4">
      <div>
        <strong>更正單（引用 #{orderId}）</strong>
        <p className="text-sm text-muted-foreground">點格子改登記：藍色是目前狀態表、綠色補登記、紅框取消。要改到別戶的人，用下方搜尋把那一戶加進來一起改。</p>
      </div>
      <MatrixBox title={`戶 ${detail.householdNumber}（原單這一戶）`}>
        <LanternMatrix members={detail.members} lightTypes={c.visibleTypes} cells={c.cells} onToggle={c.toggle} showPrice showBagua />
      </MatrixBox>
      {c.extra.map((h) => (
        <MatrixBox key={h.id} title={`戶 ${h.householdNumber} ${h.members.find((m) => m.head)?.name ?? ''}（跨戶）`}
          action={<Button type="button" size="sm" variant="ghost" onClick={() => c.removeHousehold(h)}><XIcon />移除</Button>}>
          <LanternMatrix members={h.members} lightTypes={c.visibleTypes} cells={c.cells} onToggle={c.toggle} showPrice showBagua />
        </MatrixBox>
      ))}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); c.searchHouseholds().catch(fail) }}>
        <Input className="bg-background" aria-label="加入別戶" value={c.query} onChange={(e) => c.setQuery(e.target.value)} placeholder="加入別戶：姓名、電話或戶號" />
        <Button type="submit" variant="outline" disabled={!c.query.trim()}><SearchIcon />搜尋</Button>
      </form>
      {c.hits.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {c.hits.map((h) => (
            <Button key={h.id} type="button" size="sm" variant="outline" onClick={() => c.addHousehold(h.id).catch(fail)}>
              戶 {h.householdNumber} {h.headName ?? ''} · {h.cityDistrict} · {h.memberCount} 人
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span>補登記 {c.diff.adds} 盞：{money(c.diff.addSum)}</span><span>取消 {c.diff.removes} 盞：折抵 {money(c.diff.removeSum)}</span>
        <strong>差額：{dueText(c.diff.due)}</strong>
      </div>
      <FieldSet className="gap-2">
        <FieldLegend variant="label" className="mb-1">結清方式</FieldLegend>
        <RadioGroup value={c.chosenSettlement} onValueChange={(v) => c.setSettlement(v as typeof c.chosenSettlement)}>
          {c.options.map((o) => (
            <div key={o.id} className="flex items-center gap-2">
              <RadioGroupItem id={`settle-${o.id}`} value={o.id} /><Label htmlFor={`settle-${o.id}`} className="font-normal">{o.label}</Label>
            </div>
          ))}
        </RadioGroup>
      </FieldSet>
      <Field>
        <FieldLabel htmlFor="cr">更正原因（必填）</FieldLabel>
        <Input id="cr" className="bg-background" value={c.reason} onChange={(e) => c.setReason(e.target.value)} placeholder="例如：打成光明燈，信眾實際要太歲燈" />
      </Field>
      <div className="flex gap-2">
        <Button type="button" onClick={onSave} disabled={busy || !c.reason.trim() || c.diff.adds + c.diff.removes === 0}>{busy && <Spinner />}{busy ? '存檔中…' : '存檔更正單'}</Button>
        <Button type="button" variant="outline" onClick={c.cancel}>取消</Button>
      </div>
    </div>
  )
}
