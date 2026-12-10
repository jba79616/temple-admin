import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

export interface ConfirmOptions {
  title: ReactNode
  description?: ReactNode
  confirmText?: string
  cancelText?: string
  /** 刪除、作廢這類動作用紅色按鈕 */
  destructive?: boolean
}

type Ask = (options: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<Ask | null>(null)

/**
 * 取代 window.confirm：await confirm({ title, description }) 回傳使用者有沒有按確定。
 * 用 shadcn 的 AlertDialog，Enter 按確定（焦點預設在確定鈕）、Esc 取消。
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)
  const actionRef = useRef<HTMLButtonElement>(null)

  const ask = useCallback<Ask>((next) => {
    resolver.current?.(false)
    setOptions(next)
    return new Promise<boolean>((resolve) => { resolver.current = resolve })
  }, [])

  const close = (ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setOptions(null)
  }

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <AlertDialog open={options !== null} onOpenChange={(open) => { if (!open) close(false) }}>
        <AlertDialogContent onOpenAutoFocus={(e) => {
          // 一般確認預設焦點在「確定」，Enter 直接確定；刪除、作廢這類預設在「取消」
          if (options?.destructive) return
          e.preventDefault()
          actionRef.current?.focus()
        }}>
          <AlertDialogHeader>
            <AlertDialogTitle>{options?.title}</AlertDialogTitle>
            {options?.description && <AlertDialogDescription className="whitespace-pre-line">{options.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => close(false)}>{options?.cancelText ?? '取消'}</AlertDialogCancel>
            <AlertDialogAction ref={actionRef} variant={options?.destructive ? 'destructive' : 'default'} onClick={() => close(true)}>
              {options?.confirmText ?? '確定'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  )
}

export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext)
  if (!ask) throw new Error('useConfirm 必須在 ConfirmProvider 內使用')
  return ask
}
