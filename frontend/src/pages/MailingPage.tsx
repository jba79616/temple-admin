import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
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
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useAuth } from '@/lib/auth'
import { useConfig } from '@/lib/config'
import { useLabelMarks } from '@/lib/labelReprint'
import { compareForMail, EMPTY_MAILING_FORM, filterMailing, mailable, mailingStats, mailingStatsText, pageOf, toMailingForm, toMailingInput, zipOf, type MailingFilter, type MailingForm } from '@/lib/mailing'
import { usePdfDownload } from '@/lib/pdf'
import { cn } from '@/lib/utils'
import LabelMarkBar from './mailing/LabelMarkBar'
import RecipientForm from './mailing/RecipientForm'
import { PAGE_SIZES, usePageSize } from './mailing/usePageSize'

const FILTERS = [['all', '全部'], ['active', '寄送'], ['paused', '暫停'], ['overseas', '國外'], ['standalone', '沒連到戶']] as const
/** 名單的篩選：寄送狀態，或只看標記印壞的 */
type ListFilter = MailingFilter | 'marked'

export default function MailingPage() {
  const { me } = useAuth()
  const confirm = useConfirm()
  const isAdmin = me?.role === 'ADMIN'
  const [list, setList] = useState<MailingView[] | null>(null)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<ListFilter>('all')
  const [page, setPage] = useState(0)
  const [pageSize, storePageSize] = usePageSize()
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pdf = usePdfDownload(setError)
  const { currentYear, yearLabel } = useConfig()
  const marks = useLabelMarks(currentYear)

  const load = useCallback(async () => setList((await api.list()).sort(compareForMail)), [])
  useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : '讀取名單失敗')) }, [load])

  const all = useMemo(() => list ?? [], [list])
  const stats = useMemo(() => mailingStats(all), [all])
  /** 整份標籤（只含要寄的，跟標籤頁一樣依寄送順序） */
  const labelRows = useMemo(() => all.filter(mailable), [all])
  const labelIds = useMemo(() => new Set(labelRows.map((r) => r.id)), [labelRows])
  const marked = useMemo(() => new Set(marks.ids), [marks.ids])
  /** 還在整份標籤裡的標記（依整份的順序），與已不在寄送名單的 */
  const markedIds = useMemo(() => labelRows.filter((r) => marked.has(r.id)).map((r) => r.id), [labelRows, marked])
  const missingMarks = useMemo(() => (list ? marks.ids.filter((id) => !labelIds.has(id)) : []), [list, marks.ids, labelIds])
  const shown = useMemo(() => (filter === 'marked' ? filterMailing(all, q, 'all').filter((r) => marked.has(r.id)) : filterMailing(all, q, filter)), [all, q, filter, marked])
  // 表格的 data 要同一個參考，每次 render 新切一個陣列會讓表格不停重算
  const { pages, safePage, rows: pageRows } = useMemo(() => pageOf(shown, page, pageSize), [shown, page, pageSize])

  const changeQuery = (patch: { q?: string; filter?: ListFilter }) => {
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
    {
      id: 'mark', header: '印壞', meta: { className: 'w-20' },
      cell: ({ row: { original: r } }) => <MarkCheck r={r} marked={marked.has(r.id)} onToggle={marks.toggle} />,
    },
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
  ], [isAdmin, remove, toggleActive, marked, marks.toggle])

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
          <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={(v) => { if (v) changeQuery({ filter: v as ListFilter }) }} aria-label="篩選" className="max-md:w-full max-md:flex-wrap">
            {FILTERS.map(([k, label]) => <ToggleGroupItem key={k} value={k} className="px-3">{label}</ToggleGroupItem>)}
            <ToggleGroupItem value="marked" className="px-3" data-filter-marked="">已標記印壞{marks.ids.length > 0 && `（${markedIds.length}）`}</ToggleGroupItem>
          </ToggleGroup>
        </CardContent>
      </Card>
      {list && <LabelMarkBar marks={marks} ids={markedIds} missing={missingMarks} yearLabel={yearLabel} />}
      <Pager page={safePage} pages={pages} total={shown.length} onPage={setPage} pageSize={pageSize} pageSizes={PAGE_SIZES} onPageSize={(n) => { storePageSize(n); setPage(0) }} />
      <Card className="py-0">
        <DataTable table={table} minWidth={1110} loading={list === null}
          rowClassName={(row) => cn(!mailable(row.original) && 'opacity-55', marked.has(row.original.id) && 'bg-destructive/5 hover:bg-destructive/10')}
          renderDetail={(row) => (
            <div className="sticky left-0 max-w-[calc(100vw-3rem)]">
              <RecipientForm key={row.original.id} title={`編輯收件人：${row.original.name ?? ''}`} initial={toMailingForm(row.original)} onSave={save} onCancel={() => setEditing(null)} saving={saving} />
            </div>
          )}
          renderMobile={(row) => {
            const r = row.original
            return (
              <MobileRecipient r={r} marked={marked.has(r.id)} onToggleMark={marks.toggle}
                editing={editing === r.id} onEdit={() => setEditing((cur) => (cur === r.id ? null : r.id))} onToggleActive={() => toggleActive(r)}
                onRemove={isAdmin ? () => remove(r) : undefined}>
                <RecipientForm key={r.id} title={`編輯收件人：${r.name ?? ''}`} initial={toMailingForm(r)} onSave={save} onCancel={() => setEditing(null)} saving={saving} />
              </MobileRecipient>
            )
          }}
          empty={all.length === 0 ? '名單是空的，按「新增收件人」、在戶頁勾「寄帖」，或由管理員在「舊資料匯入」上傳 CSV。' : filter === 'marked' ? '沒有標記印壞的收件人' : '沒有符合的收件人'} />
      </Card>
      {pages > 1 && <Pager page={safePage} pages={pages} total={shown.length} onPage={(p) => { setPage(p); window.scrollTo({ top: 0 }) }} />}
    </Page>
  )
}

/** 「印壞」勾選框；不寄的（暫停、國外）不印標籤，不能標 */
function MarkCheck({ r, marked, onToggle, className }: { r: MailingView; marked: boolean; onToggle: (id: number) => void; className?: string }) {
  if (!mailable(r)) return <span className={cn('text-xs text-muted-foreground', className)} title="不寄送，不印標籤">—</span>
  return (
    <Label className={cn('flex cursor-pointer items-center gap-2 font-normal', className)}>
      <Checkbox checked={marked} onCheckedChange={() => onToggle(r.id)} aria-label={`標記 ${r.name ?? ''} 的標籤印壞`}
        className="data-checked:border-destructive data-checked:bg-destructive" data-label-mark-check={r.id} />
      <span className={cn('text-xs', marked ? 'font-medium text-destructive' : 'text-muted-foreground')}>{marked ? '印壞' : '標記'}</span>
    </Label>
  )
}

/** 手機的一筆：姓名、狀態、郵遞區號／戶、地址，下面一排「印壞」與編輯、暫停、刪除 */
function MobileRecipient({ r, marked, onToggleMark, editing, onEdit, onToggleActive, onRemove, children }: {
  r: MailingView; marked: boolean; onToggleMark: (id: number) => void
  editing: boolean; onEdit: () => void; onToggleActive: () => void; onRemove?: () => void; children: ReactNode
}) {
  const zip = zipOf(r)
  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3 text-sm', !mailable(r) && 'opacity-70', marked && 'bg-destructive/5')} data-mobile-item="">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 font-medium">{r.name}
          {r.householdId !== null && r.recipientName && r.headName && r.recipientName !== r.headName && <span className="block text-xs font-normal text-muted-foreground">戶長 {r.headName}</span>}
        </div>
        <div className="shrink-0">{r.overseas ? <Badge variant="secondary">國外不寄</Badge> : r.active ? <Badge variant="success">寄送</Badge> : <Badge variant="secondary">暫停</Badge>}</div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{zip || '沒有郵遞區號'}</span>
        {r.householdId !== null && <Link to={`/households/${r.householdId}`} className="text-primary hover:underline">戶 {r.householdNumber}</Link>}
        {[r.source, r.note].filter(Boolean).join(' · ')}
      </div>
      <div className="text-xs leading-relaxed break-words text-muted-foreground">{r.address}</div>
      <div className="flex items-center gap-1">
        <MarkCheck r={r} marked={marked} onToggle={onToggleMark} className="mr-auto min-h-9 pr-2" />
        <Button type="button" size="sm" variant={editing ? 'secondary' : 'ghost'} aria-expanded={editing} onClick={onEdit}><PencilIcon />編輯</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onToggleActive}>{r.active ? <><PauseIcon />暫停</> : <><PlayIcon />恢復</>}</Button>
        {onRemove && <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={onRemove}><Trash2Icon />刪除</Button>}
      </div>
      {editing && children}
    </li>
  )
}
