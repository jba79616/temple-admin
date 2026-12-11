import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Command, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'

export interface ComboOption {
  key: string
  label: ReactNode
  /** 右邊灰字，例如郵遞區號 */
  sub?: ReactNode
}

interface Props<T extends ComboOption> {
  id: string
  /** 沒在打字時欄位顯示的文字 */
  value: string
  placeholder?: string
  listLabel: string
  /** 打了字之後列出的選項 */
  options: (draft: string) => T[]
  /** 欄位空白時按下鍵列出的選項（例如十二時辰全部）；不給就不列 */
  browse?: () => T[]
  onPick: (option: T) => void
  /** 沒有選項可選時，打的字怎麼處理；回傳 false 表示看不懂，字留在欄位上 */
  onText: (text: string) => boolean
  /** 選好之後游標跳到的欄位 id */
  nextFieldId?: string
  /** 離開欄位時要不要採用反白的選項（地區、時辰：要；干支：不要，免得點別處就被換掉） */
  pickOnBlur?: boolean
  onDraft?: (draft: string | null) => void
  describedBy?: string
  invalid?: boolean
  className?: string
}

/**
 * 可打字的下拉（shadcn Combobox 的做法：Popover 掛在輸入框下面，裡面是 Command 清單）。地區、干支年、時辰共用。
 * 打字就在下方列出符合的選項，上下鍵選、Enter 或 Tab 採用反白的，Esc 取消剛打的字，滑鼠點也可以；
 * Enter 選完游標跳到下一個欄位。輸入法組字中按 Enter 不算。焦點一直留在輸入框，清單不搶焦點。
 */
export default function ComboInput<T extends ComboOption>({
  id, value, placeholder, listLabel, options, browse, onPick, onText, nextFieldId, pickOnBlur = true, onDraft, describedBy, invalid, className,
}: Props<T>) {
  const inputRef = useRef<HTMLInputElement>(null)
  // 清單在 Popover 的 portal 裡，比 open 晚一輪才掛上 DOM；用 state 記住，掛上後下面的 effect 會再跑
  const [listEl, setListEl] = useState<HTMLDivElement | null>(null)
  const [draft, setDraftState] = useState<string | null>(null)
  const [browsing, setBrowsingState] = useState(false)
  // Enter 選完會馬上把焦點移到下一欄、同步觸發 blur，那時 state 還沒更新；判斷一律看 ref，才不會把剛打的字又寫回去
  const draftRef = useRef<string | null>(null)
  const browsingRef = useRef(false)
  const [active, setActive] = useState(0)
  const [activeId, setActiveId] = useState<string>()
  const list = browsing ? (browse?.() ?? []) : draft === null || !draft.trim() ? [] : options(draft)
  const open = list.length > 0
  const current = open ? list[Math.min(active, list.length - 1)] : undefined

  // 鍵盤上下移動時把反白的那一項捲進清單可見範圍，並讓輸入框的 aria-activedescendant 指到它。
  // 用自己的 key 找那一項：cmdk 的 data-selected 要等它下一輪 render 才更新，這時看到的還是上一項
  const currentKey = current?.key
  useEffect(() => {
    const items = listEl?.querySelectorAll<HTMLElement>('[data-key]') ?? []
    const el = currentKey === undefined ? undefined : [...items].find((item) => item.dataset.key === currentKey)
    setActiveId(el?.id || undefined)
    el?.scrollIntoView?.({ block: 'nearest' })
  }, [currentKey, open, listEl])
  // cmdk 的清單 id 是它自己產生的（傳 id 會被蓋掉），aria-controls 要用實際的
  const listId = open ? listEl?.id || undefined : undefined

  function setDraft(next: string | null) {
    draftRef.current = next
    setDraftState(next)
    onDraft?.(next)
  }

  function setBrowsing(next: boolean) {
    browsingRef.current = next
    setBrowsingState(next)
  }

  function currentOption(): T | undefined {
    const d = draftRef.current
    const items = browsingRef.current ? (browse?.() ?? []) : d === null || !d.trim() ? [] : options(d)
    return items.length > 0 ? items[Math.min(active, items.length - 1)] : undefined
  }

  const jump = () => { if (nextFieldId) document.getElementById(nextFieldId)?.focus() }

  function pick(option: T, thenJump: boolean) {
    setDraft(null)
    setBrowsing(false)
    setActive(0)
    onPick(option)
    if (thenJump) jump()
  }

  /** Enter、Tab、離開欄位時決定採用什麼。 */
  function settle(thenJump: boolean, usePick: boolean) {
    const option = usePick ? currentOption() : undefined
    if (option) return pick(option, thenJump)
    setBrowsing(false)
    const text = draftRef.current
    if (text === null) return
    if (onText(text)) {
      setDraft(null)
      if (thenJump) jump()
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!open) {
        if (browse && (draft === null || !draft.trim())) {
          e.preventDefault()
          setBrowsing(true)
          setActive(0)
        }
        return
      }
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (Math.min(i, list.length - 1) + step + list.length) % list.length)
    } else if (e.key === 'Enter') {
      if (draft === null && !browsing) return
      e.preventDefault()
      settle(true, true)
    } else if (e.key === 'Escape') {
      if (draft === null && !browsing) return
      e.preventDefault()
      e.stopPropagation()
      setBrowsing(false)
      setDraft(null)
    } else if (e.key === 'Tab') {
      settle(false, true)
    }
  }

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <Input ref={inputRef} id={id} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
          aria-activedescendant={open ? activeId : undefined} aria-describedby={describedBy} aria-invalid={invalid || undefined}
          autoComplete="off" placeholder={placeholder} value={draft ?? value} className={className}
          onChange={(e) => { setDraft(e.target.value); setBrowsing(false); setActive(0) }}
          onKeyDown={onKeyDown} onBlur={() => settle(false, pickOnBlur)} />
      </PopoverAnchor>
      <PopoverContent align="start" className="w-auto min-w-(--radix-popover-trigger-width) max-w-[min(28rem,calc(100vw-2rem))] p-0"
        onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => { if (e.target === inputRef.current) e.preventDefault() }}>
        <Command shouldFilter={false} loop value={current?.key ?? ''}
          onValueChange={(key) => { const i = list.findIndex((o) => o.key === key); if (i >= 0) setActive(i) }}>
          <CommandList ref={setListEl} label={listLabel} className="max-h-80">
            {list.map((o) => (
              <CommandItem key={o.key} value={o.key} data-key={o.key} className={cn('justify-between gap-4 py-2 [&>svg:last-child]:hidden')}
                onMouseDown={(e) => e.preventDefault()} onSelect={() => pick(o, true)}>
                <span className="min-w-0">{o.label}</span>
                {o.sub !== undefined && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{o.sub}</span>}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
