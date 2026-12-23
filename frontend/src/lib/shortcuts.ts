/**
 * 安燈頁的單鍵快捷鍵（1、2、3、B、N、.、S、R、?、Shift+數字）什麼時候不能觸發：
 * 中文輸入法組字中、按著 Ctrl/Cmd/Alt、焦點在輸入框，或有對話框、下拉選單、彈出框開著。
 * 例如在搜尋框打「1」不能切燈，改價框開著時按 S 不能套用建議。
 */
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
const OVERLAY_TARGET = '[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [cmdk-root], [data-slot=popover-content]'
const OPEN_OVERLAY = [
  '[role=dialog][data-state=open]', '[role=alertdialog][data-state=open]', '[role=menu][data-state=open]',
  '[data-slot=popover-content][data-state=open]', '[role=listbox]',
].join(', ')

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'isComposing' | 'target'> & { keyCode?: number }

export function shortcutBlocked(e: KeyLike): boolean {
  if (e.isComposing || e.keyCode === 229 || e.key === 'Process') return true
  if (e.ctrlKey || e.metaKey || e.altKey) return true
  const target = e.target as Element | null
  if (target?.closest?.(`${TYPING}, ${OVERLAY_TARGET}`)) return true
  // 正在收起（data-state=closed，播關閉動畫）的不算
  return [...document.querySelectorAll(OPEN_OVERLAY)].some((el) => !el.closest('[data-state=closed]'))
}

/** Shift+1…9 的數字（看實體鍵位，Shift+1 在美式鍵盤是「!」）；不是就回傳 null。 */
export function shiftDigit(e: Pick<KeyboardEvent, 'shiftKey' | 'code'>): number | null {
  if (!e.shiftKey) return null
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
  return m ? Number(m[1]) : null
}

/** 沒按 Shift 的 1…9；不是就回傳 null。 */
export function plainDigit(e: Pick<KeyboardEvent, 'shiftKey' | 'key'>): number | null {
  if (e.shiftKey || !/^[1-9]$/.test(e.key)) return null
  return Number(e.key)
}

/**
 * 沒有觸發按鈕的對話框（用快捷鍵打開的快捷鍵一覽、收款確認框）關掉時，Radix 會把焦點丟到 body，
 * 之後 1、2、3 就沒反應。打開時記住原本的焦點，關掉時還回去；焦點已經被別的元素拿走（例如存檔後的下一戶搜尋框）就不搶。
 */
export function returnFocusHandlers() {
  let previous: HTMLElement | null = null
  return {
    remember: () => { previous = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null },
    onCloseAutoFocus: (e: Event) => {
      const current = document.activeElement
      if (previous?.isConnected && (!current || current === document.body)) {
        e.preventDefault()
        previous.focus()
      }
      previous = null
    },
  }
}
