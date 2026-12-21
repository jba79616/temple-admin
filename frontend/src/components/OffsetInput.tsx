import type { KeyboardEvent } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { OFFSET_LIMIT, OFFSET_STEP, offsetText, parseOffset, stepOffset } from '@/lib/labelOffset'

/**
 * 帖子標籤位移的數字欄（mm）：跟設定頁年度欄同一套手感——數字欄置中、等寬數字，
 * 鍵盤上下鍵自己處理（各瀏覽器一致）一次加減 0.5，夾在 ±10 內；也可以直接打 3、-1.5（打「+3」時「+」略過）。原生的小上下箭頭留給滑鼠點。
 * 打錯（超過範圍、不是數字、小數超過一位）時框變紅，由使用的地方決定要不要存。
 */
export default function OffsetInput({ id, label, value, fallback, disabled, className, min = -OFFSET_LIMIT, parse = parseOffset, onChange, onBlur }: {
  id: string
  /** 念給螢幕閱讀器的名稱，例如「上下位移（公釐，正數往下）」 */
  label: string
  value: string
  /** 打錯時按上下鍵從哪個值開始加減（通常是已存的值） */
  fallback: number
  disabled?: boolean
  className?: string
  /** 下限（位移 −10；邊緣安全距離 0），上限一律 10 */
  min?: number
  /** 打的字換成 mm，不合格回 NaN（預設照位移的規則） */
  parse?: (text: string) => number
  onChange: (text: string) => void
  onBlur?: () => void
}) {
  const n = parse(value)
  const valid = !Number.isNaN(n)

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // 校正頁上寫「+3」，照打會先打「+」；數字欄不接受開頭的「+」（整欄變無效），直接略過，打出來就是 3（意思一樣）
    if (e.key === '+') {
      e.preventDefault()
      return
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    onChange(offsetText(stepOffset(valid ? n : fallback, e.key === 'ArrowUp' ? 1 : -1, min)))
  }

  return (
    <Input id={id} className={cn('w-20 text-center tabular-nums', className)} type="number" min={min} max={OFFSET_LIMIT} step={OFFSET_STEP}
      aria-label={label} aria-invalid={!valid} disabled={disabled} value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d.+-]/g, ''))} onKeyDown={onKeyDown} onBlur={onBlur} />
  )
}

export const OFFSET_HINT = `請填 -${OFFSET_LIMIT} 到 ${OFFSET_LIMIT} 的公釐數，最多小數一位`
