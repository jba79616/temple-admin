import { useState } from 'react'
import type { MemberInput } from '@/api/types'
import { ganzhiOptions, ganzhiRocYears, hasInvalidGanzhi, HOUR_CHOICES, hourRange, parseHour, withBirthMonth } from '@/lib/member'
import { BRANCHES } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import ComboInput from './ComboInput'

const hourOption = (branch: string | null) => ({
  key: branch ?? '吉',
  branch,
  label: branch ? `${branch}時` : '吉時（不知道）',
  sub: branch ? hourRange(branch) : undefined,
})

/** 「吉」：清空這一欄。滑鼠用的小按鈕，不在 Tab 順序裡。 */
function AuspiciousButton({ onClick, label }: { onClick: () => void; label: string }) {
  return <Button type="button" variant="outline" size="sm" tabIndex={-1} className="h-9 shrink-0 px-3" aria-label={label} onClick={onClick}>吉</Button>
}

/**
 * 干支年：打一個字就列出符合的干支（打「甲」列出六個甲年、打「子」列出五個子年），上下鍵選、Enter 或 Tab 採用、Esc 取消，
 * 滑鼠也能點；Enter 選完游標跳到月。點別處離開時不替你選，打的字照原樣留著（不合六十甲子會提示）。
 */
function GanzhiField({ id, value, invalid, nextFieldId, onChange }: { id: string; value: string | null | undefined; invalid: boolean; nextFieldId: string; onChange: (g: string | null) => void }) {
  return (
    <ComboInput id={id} value={value ?? ''} placeholder="打一個字，例如「甲」" listLabel="符合的干支" invalid={invalid}
      describedBy={invalid ? `${id}-err` : undefined}
      options={(draft) => ganzhiOptions(draft).map((g) => ({ key: g, label: g, sub: ganzhiRocYears(g) }))}
      onPick={(o) => onChange(o.key)}
      onText={(text) => { onChange(text.trim() || null); return true }}
      nextFieldId={nextFieldId} pickOnBlur={false} />
  )
}

/**
 * 時辰：打地支或鐘點（見 parseHour）時下方列出換算結果，Enter 或 Tab 採用；欄位空白時按下鍵列出十二時辰與吉時可以用上下鍵選。
 * Enter 選完游標跳到縣市鄉鎮市區。滑鼠也能點下面的地支按鈕（不在 Tab 順序裡）。
 */
function HourField({ id, value, nextFieldId, onChange }: { id: string; value: string | null | undefined; nextFieldId: string; onChange: (branch: string | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const parsed = draft === null ? value ?? null : parseHour(draft)
  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id}>時辰</FieldLabel>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="w-44 shrink-0">
          <ComboInput id={id} value={value ?? ''} placeholder="地支或鐘點" listLabel="時辰" describedBy={`${id}-hint`} invalid={parsed === undefined}
            options={(text) => { const p = parseHour(text); return p === undefined ? [] : [hourOption(p)] }}
            browse={() => HOUR_CHOICES.map(hourOption)}
            onPick={(o) => onChange(o.branch)}
            onText={(text) => { const p = parseHour(text); if (p === undefined) return false; onChange(p); return true }}
            onDraft={setDraft} nextFieldId={nextFieldId} />
        </div>
        <span id={`${id}-hint`} className={cn('text-sm', parsed === undefined ? 'text-destructive' : 'text-muted-foreground')}>
          {parsed === undefined ? '打地支（子、丑…）或鐘點 0–23，空白＝吉' : parsed ? `${parsed}時（${hourRange(parsed)}）` : '吉時（空白＝吉；按 ↓ 可選）'}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="點選時辰">
        {BRANCHES.split('').map((b) => (
          <Button key={b} type="button" tabIndex={-1} title={`${b}時 ${hourRange(b)}`} size="icon-sm" variant={value === b ? 'default' : 'outline'}
            aria-pressed={value === b} className="size-9 sm:size-8" onClick={() => onChange(b)}>{b}</Button>
        ))}
        <Button type="button" tabIndex={-1} size="icon-sm" variant={!value ? 'default' : 'outline'} aria-pressed={!value} className="size-9 sm:size-8"
          onClick={() => onChange(null)}>吉</Button>
      </div>
    </Field>
  )
}

/**
 * 生辰欄位。全鍵盤：Tab 依序走 干支年 → 月 → 閏月 → 日 → 時辰，「吉」按鈕與地支按鈕不在 Tab 順序裡（滑鼠照樣能按）。
 * idPrefix 讓同一頁放好幾位成員時 id 不重複；時辰選完跳到同一位成員的縣市鄉鎮市區（`{idPrefix}-region`）。
 */
export default function BirthFields({ value, onChange, idPrefix = 'm' }: { value: MemberInput; onChange: (next: MemberInput) => void; idPrefix?: string }) {
  const set = (patch: Partial<MemberInput>) => onChange({ ...value, ...patch })
  const id = (name: string) => `${idPrefix}-${name}`
  const badGanzhi = hasInvalidGanzhi(value)
  return (
    <FieldSet className="gap-4 border-t pt-4">
      <FieldLegend className="mb-0">生辰（農曆）</FieldLegend>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field className="gap-1.5" data-invalid={badGanzhi || undefined}>
          <FieldLabel htmlFor={id('gz')}>干支年</FieldLabel>
          <div className="flex gap-1.5">
            <div className="min-w-0 flex-1">
              <GanzhiField id={id('gz')} value={value.birthGanzhi} invalid={badGanzhi} nextFieldId={id('mo')} onChange={(g) => set({ birthGanzhi: g })} />
            </div>
            <AuspiciousButton label="干支年改成吉" onClick={() => set({ birthGanzhi: null })} />
          </div>
          {badGanzhi && <FieldError id={`${id('gz')}-err`} className="text-xs">不是六十甲子裡的組合</FieldError>}
        </Field>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={id('mo')}>月</FieldLabel>
          <div className="flex gap-1.5">
            <Input id={id('mo')} type="number" min={1} max={12} value={value.birthMonth ?? ''} onChange={(e) => onChange(withBirthMonth(value, e.target.value))} />
            <AuspiciousButton label="月改成吉" onClick={() => set({ birthMonth: null, birthMonthIsLeap: false })} />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id={id('leap')} checked={!!value.birthMonthIsLeap} disabled={!value.birthMonth} onCheckedChange={(c) => set({ birthMonthIsLeap: c === true })} />
            <Label htmlFor={id('leap')} className="font-normal">閏月</Label>
          </div>
        </Field>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={id('dy')}>日</FieldLabel>
          <div className="flex gap-1.5">
            <Input id={id('dy')} type="number" min={1} max={30} value={value.birthDay ?? ''} onChange={(e) => set({ birthDay: e.target.value ? Number(e.target.value) : null })} />
            <AuspiciousButton label="日改成吉" onClick={() => set({ birthDay: null })} />
          </div>
          <FieldDescription className="text-xs">空白＝吉</FieldDescription>
        </Field>
      </div>
      <HourField id={id('hr')} value={value.birthHourBranch} nextFieldId={id('region')} onChange={(b) => set({ birthHourBranch: b })} />
    </FieldSet>
  )
}
