import { useCallback, useEffect, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PlayIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { households as householdsApi, scan as scanApi } from '@/api'
import type { BatchDetail, DraftSummary, HouseholdSummary, ScanPageView } from '@/api/types'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/lib/auth'
import { rocDate, rocDateTime } from '@/lib/roc'
import { batchStatusText } from './ScanImportPage'

const DRAFT_STATUS: Record<DraftSummary['status'], string> = { PENDING: '待確認', CONFIRMED: '已確認', SKIPPED: '略過' }
const PAGE_STATUS: Record<ScanPageView['status'], string> = {
  OK: '已辨識', NO_QR: '讀不到 QR', NO_MARKERS: '找不到四角', UNKNOWN_FORM: '不認得的單子', DUPLICATE: '重複', IGNORED: '不是申報單', FAILED: '失敗',
}

/** 一批的結果：每戶一列（點進去確認）、需要人指定戶的頁、所有頁。 */
export default function ScanBatchPage() {
  const { batchId } = useParams()
  const id = Number(batchId)
  const navigate = useNavigate()
  const { me } = useAuth()
  const [detail, setDetail] = useState<BatchDetail | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => scanApi.batch(id).then(setDetail).catch((e) => setError(e.message)), [id])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (detail?.batch.status !== 'PROCESSING') return
    const t = setTimeout(load, 1200)
    return () => clearTimeout(t)
  }, [detail, load])

  const firstPending = detail?.drafts.find((d) => d.status === 'PENDING')
  const start = useCallback(() => { if (firstPending) navigate(`/scan/drafts/${firstPending.id}`) }, [firstPending, navigate])
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && t !== document.body && t.closest('input, textarea, select, button, a, [role=dialog]')) return
      e.preventDefault()
      start()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [start])

  if (!detail) return <PageLoading error={error} width="narrow" />
  const b = detail.batch
  const problems = detail.pages.filter((p) => p.draftId == null && p.status !== 'IGNORED')

  async function deleteFiles() {
    if (!window.confirm('現在就刪掉這批的掃描檔？辨識結果和開好的單會留著，但之後看不到掃描圖。')) return
    try {
      setDetail({ ...detail!, batch: await scanApi.deleteFiles(id) })
      toast.success('已刪除掃描檔')
    } catch (e) {
      setError(e instanceof Error ? e.message : '刪除失敗')
    }
  }

  return (
    <Page width="narrow" title={`掃描匯入 第 ${b.id} 批`}
      description={`${rocDateTime(b.createdAt)} 上傳 · ${b.fileNames} · ${b.pageCount} 頁 · 單子日期 ${rocDate(b.formDate)}`}
      actions={(
        <>
          <Button type="button" variant="outline" asChild><Link to="/scan">回清單</Link></Button>
          {me?.role === 'ADMIN' && !b.filesDeleted && b.status !== 'PROCESSING' && (
            <Button type="button" variant="outline" onClick={deleteFiles}><Trash2Icon />現在刪除掃描檔</Button>
          )}
          <Button type="button" disabled={!firstPending} onClick={start}><PlayIcon />開始確認<Kbd>Enter</Kbd></Button>
        </>
      )}>
      <ErrorAlert>{error || b.error}</ErrorAlert>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={b.status === 'FAILED' ? 'destructive' : b.status === 'PROCESSING' || b.pending ? 'warning' : 'secondary'}>{batchStatusText(b)}</Badge>
        <span className="text-muted-foreground">{b.households} 戶：已確認 {b.confirmed}、略過 {b.skipped}、待確認 {b.pending}</span>
        <span className="ml-auto text-xs text-muted-foreground">{b.filesDeleted ? '掃描檔已刪除' : b.deleteOn ? `掃描檔 ${rocDate(b.deleteOn)} 自動刪除` : ''}</span>
      </div>

      {problems.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">要指定是哪一戶的頁（{problems.length}）</CardTitle>
            <CardDescription>讀不到 QR 或不認得的頁：看紙上的戶號，打戶號（或姓名）按 Enter；夾到的不是申報單就按「不是申報單」。</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {problems.map((p) => <AssignPage key={p.id} page={p} onDone={load} onError={setError} />)}
          </CardContent>
        </Card>
      )}

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">戶號</TableHead>
              <TableHead>戶長</TableHead>
              <TableHead className="text-right">頁</TableHead>
              <TableHead className="text-right">勾</TableHead>
              <TableHead className="text-right">不確定</TableHead>
              <TableHead className="text-right">新成員</TableHead>
              <TableHead>提示</TableHead>
              <TableHead>狀態</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {detail.drafts.length === 0 && <TableRow><TableCell colSpan={8} className="py-6 text-center text-muted-foreground">{b.status === 'PROCESSING' ? '辨識中…' : '沒有辨識出任何一戶'}</TableCell></TableRow>}
            {detail.drafts.map((d) => (
              <TableRow key={d.id} data-draft={d.id}>
                <TableCell><Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/scan/drafts/${d.id}`}>{d.householdNumber}</Link></TableCell>
                <TableCell>{d.headName}</TableCell>
                <TableCell className="text-right tabular-nums">{d.pages}{d.pageTotal ? `/${d.pageTotal}` : ''}</TableCell>
                <TableCell className="text-right tabular-nums">{d.checked}</TableCell>
                <TableCell className="text-right tabular-nums">{d.uncertain ? <Badge variant="warning">{d.uncertain}</Badge> : 0}</TableCell>
                <TableCell className="text-right tabular-nums">{d.newRowsWithInk || ''}</TableCell>
                <TableCell className="max-w-72 text-xs whitespace-normal text-warning-foreground">{d.warnings.map((w, i) => <div key={i}>{w}</div>)}</TableCell>
                <TableCell><Badge variant={d.status === 'CONFIRMED' ? 'success' : d.status === 'SKIPPED' ? 'secondary' : 'warning'}>{DRAFT_STATUS[d.status]}</Badge>
                  {d.orderId && <Link to={`/orders/${d.orderId}`} className="ml-2 text-xs text-primary hover:underline">#{d.orderId}</Link>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <details className="rounded-md border bg-card px-4 py-2 text-sm">
        <summary className="cursor-pointer py-1 text-muted-foreground">全部 {detail.pages.length} 頁的辨識結果</summary>
        <Table>
          <TableHeader>
            <TableRow><TableHead>張</TableHead><TableHead>結果</TableHead><TableHead>戶</TableHead><TableHead>頁</TableHead><TableHead>不確定</TableHead><TableHead>說明</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {detail.pages.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="tabular-nums">{p.pageIndex}</TableCell>
                <TableCell>{PAGE_STATUS[p.status]}{p.manual ? '（手動）' : ''}</TableCell>
                <TableCell>{p.householdNumber ? `${p.householdNumber} ${p.headName ?? ''}` : '—'}</TableCell>
                <TableCell className="tabular-nums">{p.pageNo ? `${p.pageNo}/${p.pageTotal ?? '?'}` : ''}</TableCell>
                <TableCell className="tabular-nums">{p.uncertain || ''}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{p.problem}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </Page>
  )
}

/** 一頁沒歸到戶：左邊縮圖，右邊打戶號或姓名找戶、選第幾頁、指定 */
function AssignPage({ page, onDone, onError }: { page: ScanPageView; onDone: () => void; onError: (m: string) => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<HouseholdSummary[]>([])
  const [pageNo, setPageNo] = useState('1')
  const [busy, setBusy] = useState(false)

  async function search() {
    const text = q.trim()
    if (!text) return
    try {
      const rows = /^\d+$/.test(text) ? [await householdsApi.byNumber(Number(text))] : await householdsApi.search(text)
      setResults(rows.slice(0, 6))
      if (rows.length === 0) onError(`找不到「${text}」`)
    } catch (e) {
      onError(e instanceof Error ? e.message : '找不到這一戶')
    }
  }

  async function assign(h: HouseholdSummary) {
    setBusy(true)
    try {
      await scanApi.assign(page.id, { householdId: h.id, pageNo: Number(pageNo) || 1 })
      toast.success(`第 ${page.pageIndex} 張指定為戶 ${h.householdNumber}`)
      onDone()
    } catch (e) {
      onError(e instanceof Error ? e.message : '指定失敗')
    } finally {
      setBusy(false)
    }
  }

  async function ignore() {
    try {
      await scanApi.ignore(page.id)
      onDone()
    } catch (e) {
      onError(e instanceof Error ? e.message : '失敗')
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (results.length === 1) assign(results[0])
    else search()
  }

  return (
    <div className="grid gap-4 border-b pb-4 last:border-0 last:pb-0 sm:grid-cols-[12rem_minmax(0,1fr)]" data-assign-page={page.id}>
      {page.hasImage
        ? <a href={scanApi.imageUrl(page.id)} target="_blank" rel="noreferrer"><img src={scanApi.imageUrl(page.id)} alt={`第 ${page.pageIndex} 張`} className="w-48 rounded border" /></a>
        : <div className="flex h-32 w-48 items-center justify-center rounded border text-xs text-muted-foreground">掃描圖已刪除</div>}
      <div className="flex flex-col gap-2">
        <div className="text-sm"><strong>第 {page.pageIndex} 張</strong>：{page.problem ?? PAGE_STATUS[page.status]}</div>
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label={`第 ${page.pageIndex} 張是哪一戶`} className="w-56" placeholder="戶號或姓名，Enter 找" value={q}
            onChange={(e) => { setQ(e.target.value); setResults([]) }} onKeyDown={onKey} />
          <span className="text-sm text-muted-foreground">第</span>
          <Input aria-label="第幾頁" className="w-16 text-center" inputMode="numeric" value={pageNo} onChange={(e) => setPageNo(e.target.value)} />
          <span className="text-sm text-muted-foreground">頁</span>
          <Button type="button" variant="outline" onClick={search}>找戶</Button>
          <Button type="button" variant="ghost" onClick={ignore}>不是申報單</Button>
        </div>
        {results.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {results.map((h) => (
              <Button key={h.id} type="button" size="sm" disabled={busy} onClick={() => assign(h)}>
                指定為 戶 {h.householdNumber} {h.headName}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
