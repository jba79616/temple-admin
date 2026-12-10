import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'

const WIDTH = { narrow: 'max-w-5xl', default: 'max-w-7xl', full: 'max-w-none' } as const

/** 每頁的外框：置中、左右留白；有標題時上面一列放標題、說明與右側動作按鈕。 */
export function Page({ title, description, actions, width = 'default', className, children }: {
  title?: ReactNode; description?: ReactNode; actions?: ReactNode; width?: keyof typeof WIDTH; className?: string; children?: ReactNode
}) {
  return (
    <div className={cn('mx-auto flex w-full flex-col gap-4 px-3 py-4 sm:px-6 sm:py-6', WIDTH[width], className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 space-y-1">
            {title && <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>}
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  )
}

/** 頁面層級的錯誤（讀取失敗、存檔失敗），紅色提示框。 */
export function ErrorAlert({ children, className }: { children?: ReactNode; className?: string }) {
  if (!children) return null
  return (
    <Alert variant="destructive" className={className}>
      <AlertDescription className="text-destructive">{children}</AlertDescription>
    </Alert>
  )
}

/** 還在載入或讀取失敗時整頁顯示的內容。 */
export function PageLoading({ error, width }: { error?: string; width?: keyof typeof WIDTH }) {
  return (
    <Page width={width}>
      {error ? <ErrorAlert>{error}</ErrorAlert> : (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="載入中">
          <span className="sr-only">載入中…</span>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
    </Page>
  )
}
