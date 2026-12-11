import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { getCoreRowModel, type ColumnDef } from '@tanstack/react-table'
import { DownloadIcon, ExternalLinkIcon, PauseIcon, PencilIcon, PlayIcon, PlusIcon, SearchIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { mailing as api } from '@/api'
import type { MailingView } from '@/api/types'
import { useConfirm } from '@/components/confirm'
import { DataTable, Pager, useDataTable } from '@/components/DataTable'
import { ErrorAlert, Page } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useAuth } from '@/lib/auth'
import { compareForMail, EMPTY_MAILING_FORM, filterMailing, mailable, mailingStats, mailingStatsText, pageOf, toMailingForm, toMailingInput, zipOf, type MailingFilter, type MailingForm } from '@/lib/mailing'
import { usePdfDownload } from '@/lib/pdf'
import RecipientForm from './mailing/RecipientForm'
import { PAGE_SIZES, usePageSize } from './mailing/usePageSize'

const FILTERS = [['all', '全部'], ['active', '寄送'], ['paused', '暫停'], ['overseas', '國外'], ['standalone', '沒連到戶']] as const

export default function MailingPage() {
  const { me } = useAuth()
  const confirm = useConfirm()
  const isAdmin = me?.role === 'ADMIN'
  const [list, setList] = useState<MailingView[] | null>(null)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<MailingFilter>('all')
  const [page, setPage] = useState(0)
  const [pageSize, storePageSize] = usePageSize()
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pdf = usePdfDownload(setError)

  const load = useCallback(async () => setList((await api.list()).sort(compareForMail)), [])
  useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : '讀取名單失敗')) }, [load])

  const all = useMemo(() => list ?? [], [list])
  const stats = useMemo(() => mailingStats(all), [all])
  const shown = useMemo(() => filterMailing(all, q, filter), [all, q, filter])
  // 表格的 data 要同一個參考，每次 render 新切一個陣列會讓表格不停重算
  const { pages, safePage, rows: pageRows } = useMemo(() => pageOf(shown, page, pageSize), [shown, page, pageSize])

  const changeQuery = (patch: { q?: string; filter?: MailingFilter }) => {
    if (patch.q !== undefined) setQ(patch.q)
    if (patch.filter !== undefined) setFilter(patch.filter)
    setPage(0)
  }

  async function save(form: MailingForm) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      if (editing === 'new') await api.create(toMailingInput(form))
      else if (editing !== null) await api.update(editing, toMailingInput(form))
      setEditing(null)
      toast.success('帖子名單已儲存')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '儲存失敗')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = useCallback(async (r: MailingView) => {
    setError('')
    try {
      await api.setActive(r.id, !r.active)
      toast.success(r.active ? `已暫停寄給 ${r.name ?? ''}` : `已恢復寄給 ${r.name ?? ''}`)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '更新失敗')
    }
  }, [load])

  const remove = useCallback(async (r: MailingView) => {
    if (!(await confirm({ title: `確定從帖子名單刪除「${r.name ?? ''}」？`, description: '只想先不寄可以按「暫停」，資料會留著。', confirmText: '刪除', destructive: true }))) return
    setError('')
    try {
      await api.remove(r.id)
      toast.success('已刪除')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '刪除失敗')
    }
  }, [confirm, load])

  const columns = useMemo<ColumnDef<MailingView>[]>(() => [
    { id: 'zip', header: '郵遞', meta: { className: 'w-16' }, cell: ({ row: { original: r } }) => zipOf(r) || <span className="text-muted-foreground">—</span> },
    {
      id: 'name', header: '收件人', meta: { className: 'w-32 whitespace-normal' },
      cell: ({ row: { original: r } }) => (
        <span className="font-medium">{r.name}
          {r.householdId !== null && r.recipientName && r.headName && r.recipientName !== r.headName && <span className="block text-xs font-normal text-muted-foreground">戶長 {r.headName}</span>}
        </span>
      ),
    },
    { id: 'address', header: '地址', meta: { className: 'min-w-56 whitespace-normal' }, cell: ({ row: { original: r } }) => r.address },
    {
      id: 'household', header: '戶', meta: { className: 'w-20' },
      cell: ({ row: { original: r } }) => r.householdId !== null
        ? <Link to={`/households/${r.householdId}`} className="text-primary hover:underline">戶 {r.householdNumber}</Link> : <span className="text-muted-foreground">—</span>,
    },
    { id: 'note', header: '來源／備註', meta: { className: 'min-w-40 text-xs whitespace-normal text-muted-foreground' }, cell: ({ row: { original: r } }) => [r.source, r.note].filter(Boolean).join(' · ') },
    {
      id: 'status', header: '狀態', meta: { className: 'w-20' },
      cell: ({ row: { original: r } }) => r.overseas ? <Badge variant="secondary" title="地址不是臺灣，標籤不印">國外不寄</Badge>
        : r.active ? <Badge variant="success">寄送</Badge> : <Badge variant="secondary">暫停</Badge>,
    },
    {
      id: 'actions', header: () => <span className="sr-only">動作</span>, meta: { className: 'w-52' },
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="flex justify-end gap-1">
            <Button type="button" size="sm" variant={row.getIsExpanded() ? 'secondary' : 'ghost'} aria-expanded={row.getIsExpanded()} onClick={() => setEditing((cur) => (cur === r.id ? null : r.id))}><PencilIcon />編輯</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => toggleActive(r)}>{r.active ? <><PauseIcon />暫停</> : <><PlayIcon />恢復</>}</Button>
            {isAdmin && <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => remove(r)}><Trash2Icon />刪除</Button>}
          </div>
        )
      },
    },
  ], [isAdmin, remove, toggleActive])

  const table = useDataTable({
    data: pageRows, columns, getRowId: (r) => String(r.id), getCoreRowModel: getCoreRowModel(),
    state: { expanded: typeof editing === 'number' ? { [String(editing)]: true } : {} }, getRowCanExpand: () => true,
  })

  return (
    <Page title="帖子名單" description={list ? mailingStatsText(stats) : '讀取中…'}
      actions={<>
        <Button type="button" variant="outline" onClick={() => window.open('/print/labels', '_blank', 'noopener')}><ExternalLinkIcon />標籤列印頁</Button>
        <Button type="button" variant="outline" disabled={pdf.busy} onClick={() => { setError(''); pdf.download('/print/labels') }}>{pdf.busy ? <Spinner /> : <DownloadIcon />}{pdf.busy ? pdf.busyLabel : '下載標籤 PDF'}</Button>
        {pdf.notice && <span className="basis-full text-right text-xs text-muted-foreground" role="status">{pdf.notice}</span>}
        <Button type="button" onClick={() => setEditing('new')}><PlusIcon />新增收件人</Button>
      </>}>
      <ErrorAlert>{error}</ErrorAlert>
      {editing === 'new' && <RecipientForm title="新增收件人" initial={EMPTY_MAILING_FORM} onSave={save} onCancel={() => setEditing(null)} saving={saving} />}
      <Card size="sm">
        <CardContent className="flex flex-row flex-wrap items-center gap-3">
          <InputGroup className="min-w-56 flex-1">
            <InputGroupAddon><SearchIcon /></InputGroupAddon>
            <InputGroupInput type="search" aria-label="搜尋帖子名單" placeholder="搜尋姓名、地址、戶號、備註" value={q} onChange={(e) => changeQuery({ q: e.target.value })} />
          </InputGroup>
          <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={(v) => { if (v) changeQuery({ filter: v as MailingFilter }) }} aria-label="篩選">
            {FILTERS.map(([k, label]) => <ToggleGroupItem key={k} value={k} className="px-3">{label}</ToggleGroupItem>)}
          </ToggleGroup>
        </CardContent>
      </Card>
      <Pager page={safePage} pages={pages} total={shown.length} onPage={setPage} pageSize={pageSize} pageSizes={PAGE_SIZES} onPageSize={(n) => { storePageSize(n); setPage(0) }} />
      <Card className="py-0">
        <DataTable table={table} minWidth={1040} loading={list === null}
          rowClassName={(row) => (mailable(row.original) ? undefined : 'opacity-55')}
          renderDetail={(row) => (
            <div className="sticky left-0 max-w-[calc(100vw-3rem)]">
              <RecipientForm key={row.original.id} title={`編輯收件人：${row.original.name ?? ''}`} initial={toMailingForm(row.original)} onSave={save} onCancel={() => setEditing(null)} saving={saving} />
            </div>
          )}
          empty={all.length === 0 ? '名單是空的，按「新增收件人」、在戶頁勾「寄帖」，或由管理員在「舊資料匯入」上傳 CSV。' : '沒有符合的收件人'} />
      </Card>
      {pages > 1 && <Pager page={safePage} pages={pages} total={shown.length} onPage={(p) => { setPage(p); window.scrollTo({ top: 0 }) }} />}
    </Page>
  )
}
