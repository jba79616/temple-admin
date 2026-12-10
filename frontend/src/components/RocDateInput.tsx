import { useState, type KeyboardEvent } from 'react'
import { CalendarDaysIcon } from 'lucide-react'
import { zhTW } from 'react-day-picker/locale'
import { parseRocDate, rocDate, rocYear, todayIso } from '@/lib/roc'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'

interface Props {
  id: string
  label: string
  /** 西元 ISO（yyyy-mm-dd） */
  value: string
  onChange: (iso: string) => void
  /** 最晚可選的日期（西元 ISO），例如今天 */
  max?: string
}

const pad = (n: number) => String(n).padStart(2, '0')
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dateOf = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d) }

/**
 * 民國日期欄：直接打 115/5/10、1150510 等（見 parseRocDate），離開欄位或按 Enter 才換算，顯示成 115/05/10；
 * 是一般文字框，上下鍵不會改日期。旁邊的日曆按鈕跳出 shadcn 月曆，標題寫「民國 115 年 5 月」，點一天就選好。
 */
export default function RocDateInput({ id, label, value, onChange, max }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => dateOf(value || todayIso()))

  function accept(iso: string) {
    setDraft(null)
    setError('')
    if (iso !== value) onChange(iso)
  }

  function commit() {
    if (draft === null) return
    const iso = parseRocDate(draft)
    if (!iso) setError('看不懂這個日期，請打民國年月日，例如 115/5/10 或 1150510')
    else if (max && iso > max) setError(`不能晚於 ${rocDate(max)}`)
    else accept(iso)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') { e.preventDefault(); commit() }
    if (e.key === 'Escape') { setDraft(null); setError('') }
  }

  function toggle(next: boolean) {
    if (next) setMonth(dateOf(value || todayIso()))
    setOpen(next)
  }

  const today = todayIso()
  const maxDate = max ? dateOf(max) : undefined
  return (
    <Field className="w-auto gap-1.5" data-invalid={!!error || undefined}>
      <FieldLabel htmlFor={id} className="text-xs text-muted-foreground">{label}</FieldLabel>
      <Popover open={open} onOpenChange={toggle}>
        <PopoverAnchor asChild>
          <InputGroup className="w-40">
            <InputGroupInput id={id} className="tabular-nums" autoComplete="off" placeholder="115/5/10" aria-invalid={!!error}
              aria-describedby={error ? `${id}-err` : undefined} value={draft ?? rocDate(value)}
              onChange={(e) => { setDraft(e.target.value); setError('') }} onBlur={commit} onKeyDown={onKeyDown} />
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" aria-label={`${label}：開月曆`} aria-expanded={open} onClick={() => toggle(!open)}>
                <CalendarDaysIcon />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </PopoverAnchor>
        <PopoverContent align="start" className="w-auto p-0" aria-label={`${label}月曆`}>
          <Calendar mode="single" locale={zhTW} weekStartsOn={0} required month={month} onMonthChange={setMonth}
            selected={value ? dateOf(value) : undefined} endMonth={maxDate}
            disabled={maxDate ? { after: maxDate } : undefined}
            onSelect={(d) => { if (d) { accept(isoOf(d)); setOpen(false) } }}
            formatters={{ formatCaption: (d) => `民國 ${rocYear(d.getFullYear())} 年 ${d.getMonth() + 1} 月` }}
            labels={{ labelDayButton: (d) => `民國 ${rocDate(isoOf(d))}`, labelPrevious: () => '上個月', labelNext: () => '下個月' }}
            className="[--cell-size:--spacing(10)] sm:[--cell-size:--spacing(9)]" />
          <div className="flex justify-between gap-2 border-t p-2">
            <Button type="button" variant="outline" size="sm" disabled={!!max && today > max} onClick={() => { accept(today); setOpen(false) }}>今天</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>關閉</Button>
          </div>
        </PopoverContent>
      </Popover>
      {error && <FieldError id={`${id}-err`} className="text-xs">{error}</FieldError>}
    </Field>
  )
}
