import ImeInput from '@/components/ImeInput'
import { cn } from '@/lib/utils'
import { DATE_PARTS, toDatePart, type LunarDate, type WenshuDates } from '@/lib/wenshu'

const DATE_FIELDS = [
  { key: 'ritual', label: '今涓' },
  { key: 'petition', label: '天運' },
] as const

const PART_LABELS = { year: '年', month: '月', day: '日' } as const

type Props = {
  dates: WenshuDates
  inputClassName?: string
  onChange: (key: keyof WenshuDates, part: keyof LunarDate, value: string) => void
}

/** 列印頁與文疏頁共用；值只留文字與數字，PDF 轉檔的網址才放得進去。 */
export default function WenshuDateFields({ dates, inputClassName, onChange }: Props) {
  return DATE_FIELDS.map((f) => (
    <span key={f.key} className="inline-flex items-center gap-1 text-sm">
      <span className="font-medium">{f.label}</span>
      {DATE_PARTS.map((part) => (
        <label key={part} className="inline-flex items-center gap-1">
          <ImeInput className={cn('w-[4.5em] px-1.5', inputClassName)} value={dates[f.key][part]} normalize={toDatePart}
            onValue={(v) => onChange(f.key, part, v)} aria-label={`${f.label}${PART_LABELS[part]}`} />
          {PART_LABELS[part]}
        </label>
      ))}
    </span>
  ))
}
