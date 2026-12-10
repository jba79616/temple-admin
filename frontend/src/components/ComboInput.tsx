import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'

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
  style?: CSSProperties
}

/**
 * 可打字的下拉選單（地區、干支年、時辰共用）：打字就在下方列出符合的選項，上下鍵選、Enter 或 Tab 採用反白的，
 * Esc 取消剛打的字，滑鼠點也可以；Enter 選完游標跳到下一個欄位。輸入法組字中按 Enter 不算。
 */
export default function ComboInput<T extends ComboOption>({
  id, value, placeholder, listLabel, options, browse, onPick, onText, nextFieldId, pickOnBlur = true, onDraft, describedBy, style,
}: Props<T>) {
  const listId = useId()
  const [draft, setDraftState] = useState<string | null>(null)
  const [browsing, setBrowsingState] = useState(false)
  // Enter 選完會馬上把焦點移到下一欄、同步觸發 blur，那時 state 還沒更新；判斷一律看 ref，才不會把剛打的字又寫回去
  const draftRef = useRef<string | null>(null)
  const browsingRef = useRef(false)
  const [active, setActive] = useState(0)
  const list = browsing ? (browse?.() ?? []) : draft === null || !draft.trim() ? [] : options(draft)
  const open = list.length > 0
  const current = open ? list[Math.min(active, list.length - 1)] : undefined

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
      setActive((i) => (i + step + list.length) % list.length)
    } else if (e.key === 'Enter') {
      if (draft === null && !browsing) return
      e.preventDefault()
      settle(true, true)
    } else if (e.key === 'Escape') {
      if (draft === null && !browsing) return
      e.preventDefault()
      setBrowsing(false)
      setDraft(null)
    } else if (e.key === 'Tab') {
      settle(false, true)
    }
  }

  const optionId = (i: number) => `${listId}-${i}`
  return (
    <div className="combo" style={style}>
      <input id={id} className="inp" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={current ? optionId(list.indexOf(current)) : undefined} aria-describedby={describedBy}
        autoComplete="off" placeholder={placeholder} value={draft ?? value}
        onChange={(e) => { setDraft(e.target.value); setBrowsing(false); setActive(0) }}
        onKeyDown={onKeyDown} onBlur={() => settle(false, pickOnBlur)} />
      {open && (
        <ul id={listId} role="listbox" className="combo-list" aria-label={listLabel}>
          {list.map((o, i) => (
            <li key={o.key} id={optionId(i)} role="option" aria-selected={o === current} className={o === current ? 'combo-on' : ''}
              onMouseDown={(e) => { e.preventDefault(); pick(o, true) }} onMouseMove={() => { if (i !== active) setActive(i) }}>
              <span>{o.label}</span>
              {o.sub !== undefined && <span className="num muted">{o.sub}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
