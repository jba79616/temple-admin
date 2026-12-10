import { DownloadIcon } from 'lucide-react'
import { toast } from 'sonner'
import { usePdfDownload } from '@/lib/pdf'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

export default function PdfButton() {
  const pdf = usePdfDownload((message) => toast.error(message))

  return (
    <Button type="button" size="sm" variant="outline" disabled={pdf.busy} onClick={() => pdf.download(window.location.pathname + window.location.search)}>
      {pdf.busy ? <Spinner /> : <DownloadIcon />}{pdf.busy ? '轉檔中…' : '下載 PDF'}
    </Button>
  )
}
