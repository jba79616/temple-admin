import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * 手機（768px 以下）用的清單：表格在窄螢幕會把欄位擠成一條或要左右捲才看得到金額，
 * 所以手機改成一筆一張小卡，桌面照舊顯示表格（表格外面包 `DesktopOnly`）。
 */
export function MobileList({ children, empty, className, label }: { children: ReactNode; empty?: ReactNode; className?: string; label?: string }) {
  const hasItems = Array.isArray(children) ? children.some(Boolean) : !!children
  return (
    <ul className={cn('divide-y md:hidden', className)} aria-label={label} data-mobile-list="">
      {hasItems ? children : <li className="px-4 py-6 text-center text-sm text-muted-foreground">{empty}</li>}
    </ul>
  )
}

/** 一筆：第一行左邊標題、右邊金額或狀態；第二行一排灰字欄位；下面是整列寬、完整換行的內容。 */
export function MobileItem({ title, right, meta, children, className }: {
  title: ReactNode; right?: ReactNode; meta?: ReactNode[]; children?: ReactNode; className?: string
}) {
  return (
    <li className={cn('flex flex-col gap-1.5 px-4 py-3 text-sm', className)} data-mobile-item="">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 font-medium">{title}</div>
        {right !== undefined && <div className="shrink-0 text-right tabular-nums">{right}</div>}
      </div>
      {meta && meta.some(Boolean) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {meta.filter(Boolean).map((m, i) => <span key={i} className="inline-flex items-center gap-1">{m}</span>)}
        </div>
      )}
      {children && <div className="text-xs leading-relaxed break-words whitespace-normal text-muted-foreground">{children}</div>}
    </li>
  )
}

/** 只在桌面（768px 以上）顯示的區塊，手機改看 MobileList。 */
export function DesktopOnly({ children }: { children: ReactNode }) {
  return <div className="max-md:hidden" data-desktop-only="">{children}</div>
}
