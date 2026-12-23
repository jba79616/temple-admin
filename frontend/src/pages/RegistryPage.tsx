import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { getCoreRowModel, getExpandedRowModel, type ColumnDef, type ExpandedState } from '@tanstack/react-table'
import { ChevronRightIcon, RotateCcwIcon, SearchIcon, UsersIcon } from 'lucide-react'
import { toast } from 'sonner'
import { households as householdsApi, registry } from '@/api'
import type { HouseholdRow, MemberRow, PageView } from '@/api/types'
import { DataTable, Pager, useDataTable } from '@/components/DataTable'
import ImeInput from '@/components/ImeInput'
import { ErrorAlert, Page } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useConfig } from '@/lib/config'
import { genderLabel } from '@/lib/labels'
import { rocDateTime, rocYear } from '@/lib/roc'
import { cn } from '@/lib/utils'

/** 一列：人員檢視是一個人；戶檢視的戶列帶戶長的資料，展開的子列是同戶其他成員。 */
interface Row {
  key: string
  member: MemberRow | null
  household?: HouseholdRow
  /** 戶檢視裡同戶其他成員的列 */
  sub?: boolean
  subRows?: Row[]
}

function Zodiac({ zodiac, taisui }: { zodiac: string | null; taisui: string | null }) {
  if (!zodiac) return <>—</>
  if (!taisui) return <span>{zodiac}</span>
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="inline-flex h-6 min-w-7 items-center justify-center rounded-md bg-warning-soft px-1 font-bold text-warning-foreground">{zodiac}</span>
      </TooltipTrigger>
      <TooltipContent>今年犯太歲：{taisui}</TooltipContent>
    </Tooltip>
  )
}

const memberColumns: ColumnDef<Row>[] = [
  {
    id: 'household', header: '戶號', meta: { className: 'w-24' },
    cell: ({ row: { original: r } }) => {
      if (r.household) {
        return (
          <div>
            <Link to={`/households/${r.household.id}`} className="font-bold text-primary tabular-nums hover:underline">{r.household.householdNumber}</Link>
            <div className="text-xs whitespace-nowrap text-muted-foreground">{r.household.memberCount} 人 · {r.household.lanternCount} 盞</div>
          </div>
        )
      }
      const m = r.member!
      return <Link to={`/households/${m.householdId}`} className={cn('tabular-nums hover:underline', r.sub ? 'text-muted-foreground' : 'text-primary')}>{m.householdNumber}</Link>
    },
  },
  {
    id: 'name', header: '姓名',
    cell: ({ row: { original: { member: m } } }) => m
      ? <span className="flex items-center gap-1.5"><Link to={`/members/${m.id}`} className="font-semibold text-primary hover:underline">{m.name}</Link>{m.head && <Badge variant="secondary">戶長</Badge>}</span>
      : <span className="text-muted-foreground">（無戶長）</span>,
  },
  { id: 'gender', header: '性別', cell: ({ row: { original: { member: m } } }) => (m ? genderLabel(m.gender) : null) },
  { id: 'birth', header: '生辰', cell: ({ row: { original: { member: m } } }) => m?.birthText },
  { id: 'zodiac', header: '生肖', cell: ({ row: { original: { member: m } } }) => (m ? <Zodiac zodiac={m.zodiac} taisui={m.taisui} /> : null) },
  { id: 'address', header: '住址', meta: { className: 'min-w-56 whitespace-normal' }, cell: ({ row: { original: { member: m } } }) => (m ? `${m.cityDistrict ?? ''}${m.address ?? ''}` : null) },
  { id: 'lanterns', header: '今年安燈', cell: ({ row: { original: { member: m } } }) => (m ? (m.lanterns.length ? m.lanterns.join('、') : '—') : null) },
  { id: 'phone', header: '電話', meta: { className: 'text-muted-foreground' }, cell: ({ row: { original: { member: m } } }) => (m ? m.phone ?? '—' : null) },
]

const idColumn: ColumnDef<Row> = {
  id: 'id', header: '編號', meta: { className: 'w-14 text-muted-foreground tabular-nums' },
  cell: ({ row: { original: r } }) => r.member?.id,
}

const expanderColumn: ColumnDef<Row> = {
  id: 'expander', header: () => <span className="sr-only">展開</span>, meta: { className: 'w-12' },
  cell: ({ row }) => row.getCanExpand() ? (
    <Button type="button" variant="outline" size="icon-sm" aria-expanded={row.getIsExpanded()} aria-label={row.getIsExpanded() ? '收起同戶成員' : '展開同戶成員'}
      onClick={row.getToggleExpandedHandler()}>
      <ChevronRightIcon className={cn('transition-transform', row.getIsExpanded() && 'rotate-90')} />
    </Button>
  ) : null,
}

/** 已刪除的戶：成員不能點進去改，所以姓名是純文字；展開看一起刪除的其他人。 */
const deletedColumns = (busyId: number | null, onRestore: (h: HouseholdRow) => void): ColumnDef<Row>[] => [
  expanderColumn,
  {
    id: 'household', header: '戶號', meta: { className: 'w-24' },
    cell: ({ row: { original: { household: h } } }) => h && (
      <div>
        <Link to={`/households/${h.id}`} className="font-bold text-primary tabular-nums hover:underline">{h.householdNumber}</Link>
        <div className="text-xs whitespace-nowrap text-muted-foreground">{h.memberCount} 人 · {h.lanternCount} 盞</div>
      </div>
    ),
  },
  {
    id: 'name', header: '姓名',
    cell: ({ row: { original: { member: m } } }) => m
      ? <span className="flex items-center gap-1.5 font-semibold">{m.name}{m.head && <Badge variant="secondary">戶長</Badge>}</span>
      : <span className="text-muted-foreground">（無戶長）</span>,
  },
  {
    id: 'address', header: '住址', meta: { className: 'min-w-56 whitespace-normal' },
    cell: ({ row: { original: { member: m, household: h } } }) => (m ? `${m.cityDistrict ?? ''}${m.address ?? ''}` : `${h?.cityDistrict ?? ''}${h?.address ?? ''}`),
  },
  { id: 'deletedAt', header: '刪除時間', meta: { className: 'text-xs text-muted-foreground' }, cell: ({ row: { original: { household: h } } }) => h && rocDateTime(h.deletedAt) },
  { id: 'reason', header: '原因', meta: { className: 'min-w-40 whitespace-normal' }, cell: ({ row: { original: { household: h } } }) => h && (h.deleteReason ?? '—') },
  {
    id: 'restore', header: () => <span className="sr-only">復原</span>, meta: { className: 'text-right' },
    cell: ({ row: { original: { household: h } } }) => h && (
      <Button type="button" size="sm" variant="outline" disabled={busyId !== null} onClick={() => onRestore(h)}><RotateCcwIcon />復原整戶</Button>
    ),
  },
]

const householdRow = (h: HouseholdRow): Row => {
  const head = h.members.find((m) => m.head) ?? null
  return {
    key: `h${h.id}`, member: head, household: h,
    subRows: h.members.filter((m) => !m.head).map((m) => ({ key: `m${m.id}`, member: m, sub: true })),
  }
}

const membersView = [idColumn, ...memberColumns]
const householdsView = [expanderColumn, ...memberColumns]

export default function RegistryPage() {
  const [params, setParams] = useSearchParams()
  const viewParam = params.get('view')
  const view = viewParam === 'households' || viewParam === 'deleted' ? viewParam : 'members'
  const lit = params.get('lit') === 'true'
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0)
  const q = params.get('q') ?? ''
  const [draft, setDraft] = useState(q)
  const { currentYear } = useConfig()
  const [result, setResult] = useState<{ view: string; page: PageView<MemberRow> | PageView<HouseholdRow> } | null>(null)
  const [expanded, setExpanded] = useState<ExpandedState>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [restoringId, setRestoringId] = useState<number | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let stale = false
    setError('')
    setLoading(true)
    setExpanded({})
    const load = view === 'members'
      ? registry.members(page, lit, q).then((p) => { if (!stale) setResult({ view, page: p }) })
      : (view === 'deleted' ? registry.deletedHouseholds(page, q) : registry.households(page, lit, q)).then((p) => {
        if (stale) return
        setResult({ view, page: p })
        // 搜尋時把每戶都展開，符合的可能是戶長以外的成員
        if (q.trim()) setExpanded(Object.fromEntries(p.items.map((h) => [`h${h.id}`, true])))
      })
    load.catch((e) => { if (!stale) setError(e.message) }).finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [view, lit, page, q, reload])

  async function restore(h: HouseholdRow) {
    setRestoringId(h.id)
    setError('')
    try {
      await householdsApi.restore(h.id)
      toast.success(`已復原第 ${h.householdNumber} 戶${h.headName ? ` ${h.headName}` : ''}`)
      // 這頁最後一戶復原了就退回前一頁
      if (current?.items.length === 1 && page > 0) set({ page: String(page - 1) }, true)
      else setReload((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '復原失敗')
    } finally {
      setRestoringId(null)
    }
  }

  const set = (patch: Record<string, string>, replace = false) => {
    const next = { view, lit: String(lit), page: String(page), q, ...patch }
    setParams(next.q.trim() ? next : { view: next.view, lit: next.lit, page: next.page }, { replace })
  }

  // 打字停 250ms 才查，查詢條件寫進網址（返回時還在）並回到第 1 頁
  useEffect(() => {
    if (draft.trim() === q.trim()) return
    const handle = setTimeout(() => set({ q: draft, page: '0' }, true), 250)
    return () => clearTimeout(handle)
  })
  useEffect(() => { setDraft((prev) => (prev.trim() === q.trim() ? prev : q)) }, [q])

  const current = result?.view === view ? result.page : null
  const data = useMemo<Row[]>(() => {
    if (!current) return []
    return view === 'members'
      ? (current as PageView<MemberRow>).items.map((m) => ({ key: `m${m.id}`, member: m }))
      : (current as PageView<HouseholdRow>).items.map(householdRow)
  }, [current, view])
  // 欄位要保持同一個參考，不然每次 render 儲存格都重新掛載、焦點會掉
  const restoreRef = useRef(restore)
  restoreRef.current = restore
  const deletedView = useMemo(() => deletedColumns(restoringId, (h) => restoreRef.current(h)), [restoringId])
  const columns = view === 'deleted' ? deletedView : view === 'members' ? membersView : householdsView

  const table = useDataTable({
    data, columns, state: { expanded }, onExpandedChange: setExpanded,
    getRowId: (r) => r.key, getSubRows: (r) => r.subRows, getCoreRowModel: getCoreRowModel(), getExpandedRowModel: getExpandedRowModel(),
  })

  const pager = current && <Pager page={current.page} pages={current.totalPages} total={current.total} onPage={(n) => set({ page: String(n) })} />

  return (
    <Page title="戶籍" description="全部成員的生辰與住址。點姓名改資料，點戶號進戶頁安燈。生肖黃底是今年犯太歲。"
      actions={<Button asChild variant="outline"><Link to="/registry/duplicates"><UsersIcon />疑似重複</Link></Button>}>
      <Card size="sm">
        <CardContent className="flex flex-col gap-3">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <ImeInput id="registry-q" type="search" className="pl-8" aria-label="搜尋戶籍" autoComplete="off" value={draft} onValue={setDraft}
              placeholder="搜尋：姓名、地址（例如「中和街」）、電話、戶號或編號" />
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <ToggleGroup type="single" variant="outline" value={view} onValueChange={(v) => { if (v) set({ view: v, page: '0' }) }} aria-label="檢視">
              <ToggleGroupItem value="members" className="px-3">人員（照編號）</ToggleGroupItem>
              <ToggleGroupItem value="households" className="px-3">戶（點箭頭展開）</ToggleGroupItem>
              <ToggleGroupItem value="deleted" className="px-3">已刪除的戶</ToggleGroupItem>
            </ToggleGroup>
            {view === 'deleted' ? (
              <p className="text-sm text-muted-foreground">最近刪除的在前。復原後成員、戶長、今年的燈與帖子都跟刪除前一樣。</p>
            ) : (
              <div className="flex items-center gap-2">
                <Checkbox id="lit" checked={lit} onCheckedChange={(c) => set({ lit: String(c === true), page: '0' })} />
                <Label htmlFor="lit" className="font-normal">只看今年（民國 {rocYear(currentYear)} 年）有安燈的</Label>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
      <ErrorAlert>{error}</ErrorAlert>
      {pager}
      <Card className="py-0">
        <DataTable table={table} minWidth={960} loading={loading && !current}
          empty={q ? `找不到符合「${q.trim()}」的${view === 'members' ? '人' : '戶'}` : view === 'deleted' ? '沒有已刪除的戶' : '沒有資料'} />
      </Card>
      {pager}
    </Page>
  )
}
