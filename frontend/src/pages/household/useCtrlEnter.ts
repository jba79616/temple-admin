import { useEffect, useRef } from 'react'

/** Ctrl/Cmd+Enter */
export const isCtrlEnter = (e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>) => e.key === 'Enter' && (e.ctrlKey || e.metaKey)

/**
 * 監聽整頁的 Ctrl/Cmd+Enter；handler 每次 render 更新，不必重新註冊。
 * 焦點在別的對話框（改價、側欄抽屜等）裡時不動作：那些對話框自己處理，免得開出收款確認框、把剛填的改價丟掉。
 * 存檔確認框（含 #confirm-save）裡按，照樣是確認收款。
 */
export function useCtrlEnter(handler: () => void) {
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!isCtrlEnter(e)) return
      const dialog = (e.target as Element | null)?.closest?.('[role=dialog], [role=alertdialog]')
      if (dialog && !dialog.querySelector('#confirm-save')) return
      e.preventDefault()
      latest.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}
