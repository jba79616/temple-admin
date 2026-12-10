import { useEffect } from 'react'
import { useBlocker } from 'react-router'
import { useConfirm } from '@/components/confirm'

const DEFAULT_MESSAGE = '有尚未存檔的變更，離開會遺失。確定要離開？'

/** 有沒存的修改時，站內換頁先跳確認框；關分頁、重新整理用瀏覽器內建的提示。 */
export function useUnsavedGuard(dirty: boolean, message = DEFAULT_MESSAGE) {
  const blocker = useBlocker(dirty)
  const confirm = useConfirm()

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    let cancelled = false
    confirm({ title: '離開這一頁？', description: message, confirmText: '離開', cancelText: '留在這頁', destructive: true }).then((ok) => {
      if (cancelled) return
      if (ok) blocker.proceed()
      else blocker.reset()
    })
    return () => { cancelled = true }
  }, [blocker, confirm, message])

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}
