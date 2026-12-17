import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { FileUpIcon, ScanLineIcon } from 'lucide-react'
import { configs as configsApi, scan as scanApi } from '@/api'
import type { BatchSummary } from '@/api/types'
import { ErrorAlert, Page } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { rocDate, rocDateTime, todayIso } from '@/lib/roc'

export function batchStatusText(b: BatchSummary): string {
  if (b.status === 'PROCESSING') return `辨識中 ${b.processedPages}/${b.pageCount} 頁`
  if (b.status === 'FAILED') return '辨識失敗'
  if (b.pending === 0 && b.problemPages === 0) return '已處理完'
  return `待確認 ${b.pending} 戶${b.problemPages ? `、${b.problemPages} 頁要指定戶` : ''}`
}

/** 「掃描匯入」：上傳掃描器掃好的 PDF（或 JPG／PNG），伺服器逐頁辨識，結果先存成草稿，確認後才開單。 */
export default function ScanImportPage() {
  const navigate = useNavigate()
  const [list, setList] = useState<BatchSummary[] | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [formDate, setFormDate] = useState(todayIso())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [days, setDays] = useState<string>('90')
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(() => scanApi.batches().then(setList).catch((e) => setError(e.message)), [])
  useEffect(() => {
    load()
    configsApi.list().then((c) => setDays(c.find((x) => x.key === 'scan_retention_days')?.value ?? '90')).catch(() => {})
  }, [load])
  useEffect(() => {
    if (!list?.some((b) => b.status === 'PROCESSING')) return
    const t = setTimeout(load, 1500)
    return () => clearTimeout(t)
  }, [list, load])

  async function upload() {
    if (files.length === 0 || busy) return
    setBusy(true)
    setError('')
    try {
      const batch = await scanApi.upload(files, formDate)
      navigate(`/scan/${batch.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '上傳失敗')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page width="narrow" title="掃描匯入" description="信眾勾好的申報單（可掃描版）用掃描器整疊掃成 PDF 上傳，系統讀出每戶勾了什麼，一戶一戶確認後才開單收款。">
      <ErrorAlert>{error}</ErrorAlert>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><FileUpIcon className="size-4" />上傳掃描檔</CardTitle>
          <CardDescription>
            PDF 可以一次很多頁（也收手機拍的 JPG／PNG）。辨識完先存成草稿，<strong>不會開單、不會動狀態表</strong>。
            掃描檔含個資，上傳後保留 {days} 天自動刪除（「設定」可改），辨識結果和開好的單不受影響。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <Field className="w-auto min-w-72 flex-1 gap-1.5">
            <FieldLabel htmlFor="scan-files">掃描檔</FieldLabel>
            <Input ref={input} id="scan-files" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          </Field>
          <Field className="w-auto gap-1.5">
            <FieldLabel htmlFor="scan-date">單子日期</FieldLabel>
            <Input id="scan-date" type="date" className="w-44" value={formDate} max={todayIso()} onChange={(e) => setFormDate(e.target.value)} />
            <FieldDescription className="text-xs">確認存檔時當登記日</FieldDescription>
          </Field>
          <Button type="button" disabled={files.length === 0 || busy} onClick={upload}><ScanLineIcon />{busy ? '上傳中…' : '上傳並辨識'}</Button>
        </CardContent>
      </Card>

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">批</TableHead>
              <TableHead>上傳</TableHead>
              <TableHead>檔案</TableHead>
              <TableHead className="text-right">頁數</TableHead>
              <TableHead className="text-right">戶數</TableHead>
              <TableHead>狀態</TableHead>
              <TableHead>掃描檔</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list?.length === 0 && <TableRow><TableCell colSpan={7} className="py-6 text-center text-muted-foreground">還沒有上傳過</TableCell></TableRow>}
            {list?.map((b) => (
              <TableRow key={b.id} data-batch={b.id}>
                <TableCell><Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/scan/${b.id}`}>第 {b.id} 批</Link></TableCell>
                <TableCell className="whitespace-nowrap">{rocDateTime(b.createdAt)}<div className="text-xs text-muted-foreground">單子日期 {rocDate(b.formDate)}</div></TableCell>
                <TableCell className="max-w-56 truncate" title={b.fileNames}>{b.fileNames}</TableCell>
                <TableCell className="text-right tabular-nums">{b.pageCount}</TableCell>
                <TableCell className="text-right tabular-nums">{b.households}</TableCell>
                <TableCell>
                  <Badge variant={b.status === 'FAILED' ? 'destructive' : b.pending || b.problemPages || b.status === 'PROCESSING' ? 'warning' : 'secondary'}>{batchStatusText(b)}</Badge>
                  {b.confirmed > 0 && <span className="ml-2 text-xs text-muted-foreground">已確認 {b.confirmed}{b.skipped ? `、略過 ${b.skipped}` : ''}</span>}
                </TableCell>
                <TableCell className="text-xs whitespace-nowrap text-muted-foreground">{b.filesDeleted ? '已刪除' : b.deleteOn ? `${rocDate(b.deleteOn)} 刪除` : ''}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Page>
  )
}
