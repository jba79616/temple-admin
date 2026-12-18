import type { ReactNode } from 'react'
import { PrinterIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import PdfButton from './PdfButton'

/**
 * 列印頁的外框：白底、楷體；line-height 用瀏覽器預設的 normal（Tailwind 預設 1.5 會讓沒指定行高的字跑位）。
 * class 名稱 print-root、sheet、page 是伺服器轉 PDF 時等待的記號（PdfService），不是樣式。
 */
export function PrintRoot({ page, className, children }: { page: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn('print-root bg-white font-kai leading-[normal] text-[#111]', className)}>
      <style>{page}</style>
      {children}
    </div>
  )
}

/**
 * 上方工具列（列印時不印）：標題、說明、右邊「列印」「下載 PDF」與額外的按鈕。
 * printLabel / pdfLabel 換按鈕上的字；pdfBefore 是轉 PDF 前要先做完的事；controls 放在按鈕左邊（例如位移欄）。
 */
export function PrintToolbar({ title, info, children, className, controls, printLabel = '列印', pdfLabel, pdfBefore }: {
  title: ReactNode; info?: ReactNode; children?: ReactNode; className?: string
  controls?: ReactNode; printLabel?: string; pdfLabel?: string; pdfBefore?: () => Promise<unknown>
}) {
  return (
    <div data-print-toolbar="" className={cn('sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b bg-muted px-4 py-2.5 font-system text-sm leading-normal print:hidden', className)}>
      <strong>{title}</strong>
      {info && <span className="text-muted-foreground">{info}</span>}
      {controls}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => window.print()}><PrinterIcon />{printLabel}</Button>
        <PdfButton label={pdfLabel} before={pdfBefore} />
        {children}
      </div>
    </div>
  )
}

/** 工具列下方的黃色提示（列印時不印）。 */
export function PrintNotice({ children }: { children: ReactNode }) {
  return <div data-print-notice="" className="border-b border-warning/40 bg-warning-soft px-4 py-2 font-system text-sm leading-normal text-warning-foreground print:hidden">{children}</div>
}

/** 補印的一批：產生之後燈被取消或成員刪除的不印，提醒一下。 */
export function BatchExcludedNotice({ count, unit }: { count: number; unit: string }) {
  return <PrintNotice>這批另有 {count} {unit}沒有印：產生這批之後燈被取消或成員已刪除。</PrintNotice>
}

/** 載入中、錯誤或沒有資料時的訊息；error 時加上 error class 讓伺服器轉 PDF 能回報原因。 */
export function PrintMessage({ error, children }: { error?: boolean; children: ReactNode }) {
  return <div className={cn('page p-6 font-system text-sm', error ? 'error text-destructive' : 'text-muted-foreground')}>{children}</div>
}

/** 一張紙：畫面上置中加陰影，列印時去掉；不是最後一張就在後面分頁。 */
export function sheetClass(last: boolean, className?: string) {
  return cn('sheet mx-auto my-3 bg-white shadow-[0_2px_12px_rgba(16,24,40,0.14)] print:m-0 print:shadow-none', !last && 'break-after-page', className)
}
