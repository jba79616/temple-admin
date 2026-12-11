import { DownloadIcon } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfDownload } from '@/lib/pdf'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

/** 列印頁工具列的「下載 PDF」；手機旁邊多一行小字（iPhone 怎麼存、Android 正在產生／已下載）。 */
export default function PdfButton() {
  const pdf = usePdfDownload((message) => toast.error(message))

  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={pdf.busy} onClick={() => pdf.download(window.location.pathname + window.location.search)}>
        {pdf.busy ? <Spinner /> : <DownloadIcon />}{pdf.busy ? pdf.busyLabel : '下載 PDF'}
      </Button>
      {pdf.notice && <span className="basis-full text-xs text-muted-foreground sm:basis-auto" role="status" data-pdf-notice="">{pdf.notice}</span>}
    </>
  )
}
