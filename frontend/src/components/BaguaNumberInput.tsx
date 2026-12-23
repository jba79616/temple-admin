import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'
import type { LightType } from '@/api/types'
import { baguaNo, parseBaguaNumbers, rejectedMessage, rejectedText } from '@/lib/baguaNumbers'
import type { CellStatus } from '@/lib/cells'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'

interface Props {
  memberName: string
  bagua: LightType[]
  status: (t: LightType) => CellStatus
  onToggle: (t: LightType) => void
  /** Enter 套用完（沒有打錯）、↑↓：換到上／下一位成員的編號格 */
  onMove?: (step: 1 | -1, by: 'enter' | 'arrow') => void
  /** Esc（格子已經空了）、空格子按 ←：回到這一列的「八卦」格 */
  onLeave?: () => void
  /** popover：預覽浮在格子上方，不推動版面；inline：預覽直接排在格子下面 */
  preview?: 'popover' | 'inline'
  className?: string
}

/**
 * 打編號安八卦斗：「6 12、3」按 Enter 或離開格子時套用。
 * 只加不減：沒安的勾成本次新增、本次取消的改回已安，已經要安的不動；沒打到的也不動，所以空格子經過不會改到任何斗。
 * 打錯的編號留在格子裡，其他正確的照樣套用。
 */
export default function BaguaNumberInput({ memberName, bagua, status, onToggle, onMove, onLeave, preview = 'popover', className }: Props) {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  // Enter 套用後移走焦點會馬上再觸發 blur，那時 state 還是舊的；用 ref 才不會套用兩次（切兩次等於沒勾）
  const latest = useRef('')
  // 已經提醒過的錯誤編號，沒改就不再跳一次
  const reported = useRef('')
  const previewId = useId()
  const parsed = parseBaguaNumbers(text, bagua, status)
  const problem = rejectedMessage(parsed)

  function change(value: string) {
    latest.current = value
    setText(value)
  }

  /** 套用格子裡的編號；回傳打錯的說明，沒有錯是空字串。 */
  function apply(): string {
    const result = parseBaguaNumbers(latest.current, bagua, status)
    change(rejectedText(result))
    result.types.forEach((t) => { if (status(t) === 'none' || status(t) === 'remove') onToggle(t) })
    return rejectedMessage(result)
  }

  function onBlur() {
    setFocused(false)
    const error = apply()
    if (error && reported.current !== latest.current) toast.error(`${memberName} 的八卦斗${error}`)
    reported.current = latest.current
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter') {
      const input = e.currentTarget
      let error = ''
      // 馬上重畫：Ctrl+Enter 接著往上傳到整頁的存檔，要看得到剛套用的斗
      flushSync(() => { error = apply() })
      if (error) {
        e.preventDefault()
        e.stopPropagation() // 有打錯就不開收款確認框
        reported.current = latest.current
        input.select()
      } else if (!e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        onMove?.(1, 'enter')
      }
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && onMove) {
      e.preventDefault()
      onMove(e.key === 'ArrowDown' ? 1 : -1, 'arrow')
    } else if (e.key === 'Escape') {
      if (latest.current) change('')
      else onLeave?.()
    } else if (e.key === 'ArrowLeft' && !latest.current && onLeave) {
      e.preventDefault()
      onLeave()
    }
  }

  const input = (
    <Input data-bagua-number="" data-col="bagua-number" value={text} onChange={(e) => change(e.target.value)} onKeyDown={onKeyDown}
      onFocus={() => setFocused(true)} onBlur={onBlur} autoComplete="off" placeholder="八卦編號" aria-label={`${memberName} 八卦斗編號`}
      aria-invalid={problem ? true : undefined} aria-describedby={text.trim() ? previewId : undefined}
      title={problem || '打八卦斗編號，用空格、逗號或頓號分開，例如 6 12；Enter 套用並到下一位（N）'}
      className={cn('scroll-mt-36 scroll-mb-24', className)} />
  )
  const result = (
    <>
      {parsed.types.length > 0 && (
        <span className="flex flex-wrap gap-x-2.5 gap-y-0.5">
          {parsed.types.map((t) => (
            <span key={t.id} className="whitespace-nowrap">
              <b className="tabular-nums">{baguaNo(t)}</b> {t.name}{status(t) === 'existing' && '（已安）'}{status(t) === 'add' && '（已勾）'}
            </span>
          ))}
        </span>
      )}
      {problem && <span className="text-destructive">{problem}</span>}
    </>
  )
  const filled = parsed.types.length > 0 || !!problem

  if (preview === 'inline') {
    return (
      <div className="flex flex-col gap-1">
        {input}
        {filled && <div id={previewId} role="status" className="flex flex-col gap-1 text-xs">{result}</div>}
      </div>
    )
  }
  return (
    <Popover open={focused && filled}>
      <PopoverAnchor asChild>{input}</PopoverAnchor>
      <PopoverContent id={previewId} role="status" side="top" align="end" className="pointer-events-none w-auto max-w-72 gap-1 px-3 py-2 text-left"
        onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}>
        {result}
      </PopoverContent>
    </Popover>
  )
}
