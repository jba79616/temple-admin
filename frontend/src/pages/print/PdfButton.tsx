import { DownloadIcon } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfDownload } from '@/lib/pdf'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

/**
 * 列印頁工具列的「下載 PDF」；手機旁邊多一行小字（iPhone 怎麼存、Android 正在產生／已下載）。
 * path 不給就轉目前這一頁；before 是轉檔前要先做完的事（例如把剛改的設定存好）。
 */
export default function PdfButton({ path, label = '下載 PDF', before, disabled }: { path?: string; label?: string; before?: () => Promise<unknown>; disabled?: boolean } = {}) {
  const pdf = usePdfDownload((message) => toast.error(message))

  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={disabled || pdf.busy} onClick={() => pdf.download(path ?? window.location.pathname + window.location.search, before)}>
        {pdf.busy ? <Spinner /> : <DownloadIcon />}{pdf.busy ? pdf.busyLabel : label}
      </Button>
      {pdf.notice && <span className="basis-full text-xs text-muted-foreground sm:basis-auto" role="status" data-pdf-notice="">{pdf.notice}</span>}
    </>
  )
}
