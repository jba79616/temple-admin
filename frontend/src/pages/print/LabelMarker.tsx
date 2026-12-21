import { memo, useMemo, useState } from 'react'
import { CheckIcon, ChevronDownIcon, CrosshairIcon, EyeIcon, SearchIcon, Trash2Icon, Undo2Icon, XIcon } from 'lucide-react'
import type { MailingView } from '@/api/types'
import { useConfirm } from '@/components/confirm'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useIsMobile } from '@/hooks/use-mobile'
import { useConfig } from '@/lib/config'
import { cellText, labelPosition, MAX_REPRINT_PATH, paginate, positionText, reprintPath, SIDE_TEXT, START_CELLS, type LabelMarks } from '@/lib/labelReprint'
import { inlineName } from '@/lib/names'
import { cn } from '@/lib/utils'
import type { LabelOffsetEditor } from './LabelOffsetControls'
import PdfButton from './PdfButton'

/** 搜尋結果最多列幾筆；再多請打更多字 */
const MAX_RESULTS = 30

/** 名單裡第 index 張，帶它在整份標籤上的位置 */
interface Placed { r: MailingView; index: number }

const matches = (r: MailingView, kw: string) => [r.name, r.recipientName, r.headName, r.address].some((v) => v?.includes(kw))

/** 捲到那一格並讓它取得焦點（按空白鍵就能標記） */
function locate(id: number) {
  const el = document.querySelector<HTMLElement>(`[data-label-mark-cell="${id}"]`)
  el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el?.focus({ preventScroll: true })
}

/**
 * 標記印壞的帖子標籤：右邊照整份的順序畫出每頁 2×9 格（標出第幾頁、第幾排、左右），點格子就標記或取消；
 * 左邊可以用姓名、地址搜尋後標記，列出已標記的（可一張張移除或全部清除），再選從第幾格開始，預覽或下載「只印標記的」。
 * 標記存在這台電腦的瀏覽器，每個年度一份，重新整理不會消失。
 * 手機（窄於 md）改成上下排：搜尋、已標記、只印標記的收在上面一個可展開的區塊，頁面格子在下面。
 */
export default function LabelMarker({ rows, marks, editor, initialStart, onBack, onPreview }: {
  rows: MailingView[]; marks: LabelMarks; editor: LabelOffsetEditor; initialStart: number
  onBack: () => void; onPreview: (path: string) => void
}) {
  const { yearLabel } = useConfig()
  const confirm = useConfirm()
  const [q, setQ] = useState('')
  const [start, setStart] = useState(initialStart)
  const isMobile = useIsMobile()
  /** 手機上搜尋、已標記、只印標記的那一塊是否展開；電腦版一直展開 */
  const [toolsOpen, setToolsOpen] = useState(false)

  const placed = useMemo(() => rows.map((r, index) => ({ r, index })), [rows])
  const pages = useMemo(() => paginate(placed), [placed])
  const marked = useMemo(() => new Set(marks.ids), [marks.ids])
  /** 已標記的，依整份的順序（也就是補印時的順序） */
  const markedPlaced = useMemo(() => placed.filter((p) => marked.has(p.r.id)), [placed, marked])
  const missing = useMemo(() => {
    const ids = new Set(rows.map((r) => r.id))
    return marks.ids.filter((id) => !ids.has(id))
  }, [rows, marks.ids])
  const kw = q.trim()
  const results = useMemo(() => (kw === '' ? [] : placed.filter((p) => matches(p.r, kw))), [placed, kw])

  const ids = markedPlaced.map((p) => p.r.id)
  const path = reprintPath(ids, start)
  const tooLong = path.length > MAX_REPRINT_PATH
  const canPrint = ids.length > 0 && !tooLong
  const reprintPages = paginate([...Array<null>(start - 1).fill(null), ...ids]).length

  async function clearAll() {
    if (await confirm({ title: `清除全部 ${marks.ids.length} 張標記？`, description: '清除後要重新點選印壞的標籤。', confirmText: '全部清除', destructive: true })) marks.clear()
  }

  return (
    <div data-label-marker="" className="min-h-screen bg-muted/40 font-system text-sm leading-normal text-foreground">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted px-3 py-2 md:gap-3 md:px-4 md:py-2.5">
        <strong>標記印壞的帖子標籤</strong>
        <span className="order-last basis-full text-xs text-muted-foreground md:order-none md:basis-auto md:text-sm">{yearLabel} · {rows.length} 張 · {pages.length} 頁<span className="hidden md:inline"> · 依郵遞區號排序（跟整份標籤一樣）</span></span>
        <div className="ml-auto flex items-center gap-2">
          <Badge variant={ids.length > 0 ? 'destructive' : 'secondary'} data-label-mark-count="">已標記 {ids.length} 張</Badge>
          <Button type="button" size="sm" variant="ghost" onClick={onBack}><Undo2Icon />回到整份標籤</Button>
        </div>
      </div>

      <div className="flex flex-col gap-4 p-3 md:flex-row md:items-start md:p-4">
        <Collapsible asChild open={toolsOpen || !isMobile} onOpenChange={setToolsOpen}>
          <aside aria-label="標記與補印" className="flex flex-col gap-3 md:sticky md:top-16 md:-m-1 md:max-h-[calc(100svh-5rem)] md:w-88 md:shrink-0 md:overflow-y-auto md:p-1">
            <CollapsibleTrigger asChild>
              <Button type="button" variant="outline" className="h-11 w-full justify-between bg-background md:hidden" data-label-marker-tools-toggle="">
                <span>搜尋、已標記 {ids.length} 張、只印標記的</span>
                <ChevronDownIcon className={cn('transition-transform', toolsOpen && 'rotate-180')} />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-4 *:shrink-0">
              <Card size="sm">
                <CardHeader>
                  <CardTitle>搜尋姓名或地址</CardTitle>
                  <CardDescription>找到後按「標記」，或按位置跳到那一格</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  <InputGroup>
                    <InputGroupAddon><SearchIcon /></InputGroupAddon>
                    <InputGroupInput type="search" aria-label="搜尋姓名或地址" placeholder="例如：王小明、中正路" value={q} onChange={(e) => setQ(e.target.value)} />
                  </InputGroup>
                  {kw !== '' && (results.length === 0
                    ? <p className="text-muted-foreground">找不到「{kw}」</p>
                    : (
                      <ScrollArea className="max-h-64">
                        <ul data-label-search-results="" className="flex flex-col divide-y">
                          {results.slice(0, MAX_RESULTS).map((p) => (
                            <ResultRow key={p.r.id} p={p} marked={marked.has(p.r.id)} onToggle={() => marks.toggle(p.r.id)} />
                          ))}
                        </ul>
                        {results.length > MAX_RESULTS && <p className="pt-2 text-xs text-muted-foreground">另有 {results.length - MAX_RESULTS} 筆，請多打幾個字</p>}
                      </ScrollArea>
                    ))}
                </CardContent>
              </Card>

              <Card size="sm">
                <CardHeader>
                  <CardTitle>已標記 {ids.length} 張</CardTitle>
                  <CardDescription>存在這台電腦的瀏覽器（{yearLabel}），重新整理不會消失</CardDescription>
                  {marks.ids.length > 0 && <CardAction><Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={clearAll}><Trash2Icon />全部清除</Button></CardAction>}
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  {ids.length === 0 && <p className="text-muted-foreground">還沒有標記。在右邊點印壞的那一格，或用上面的搜尋。</p>}
                  {ids.length > 0 && (
                    <ScrollArea className="max-h-64">
                      <ul data-label-marked-list="" className="flex flex-col divide-y">
                        {markedPlaced.map((p) => (
                          <li key={p.r.id} className="flex items-center gap-2 py-1.5">
                            <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => locate(p.r.id)}>
                              <span className="block text-xs text-muted-foreground">{positionText(labelPosition(p.index))}</span>
                              <span className="block truncate font-medium">{inlineName(p.r.name)}</span>
                            </button>
                            <Button type="button" size="icon-sm" variant="ghost" aria-label={`移除 ${inlineName(p.r.name)}`} onClick={() => marks.remove(p.r.id)}><XIcon /></Button>
                          </li>
                        ))}
                      </ul>
                    </ScrollArea>
                  )}
                  {missing.length > 0 && (
                    <p data-label-marks-missing="" className="text-xs text-warning-foreground">
                      另有 {missing.length} 張標記已不在寄送名單（刪除、暫停或改成國外地址），不會印。
                      <Button type="button" size="xs" variant="link" className="h-auto px-1" onClick={() => marks.remove(...missing)}>移除這些</Button>
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card size="sm">
                <CardHeader>
                  <CardTitle>只印標記的</CardTitle>
                  <CardDescription>依整份的順序從指定的格子排起，版面、位移、邊緣安全距離跟整份一樣</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="label-reprint-start" className="shrink-0">從第幾格開始印</Label>
                    <Select value={String(start)} onValueChange={(v) => setStart(Number(v))}>
                      <SelectTrigger id="label-reprint-start" size="sm" className="flex-1"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {START_CELLS.map((c) => <SelectItem key={c} value={String(c)}>第 {c} 格（{cellText(c)}）</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <StartPreview start={start} names={markedPlaced.map((p) => inlineName(p.r.name))} />
                  <p className="text-xs text-muted-foreground" data-label-reprint-summary="">
                    {ids.length === 0 ? '先標記要重印的標籤' : `${ids.length} 張，前面空 ${start - 1} 格，共 ${reprintPages} 頁`}
                  </p>
                  {tooLong && <p className="text-xs text-destructive">標記太多，網址放不下；請直接印整份標籤。</p>}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" disabled={!canPrint} onClick={() => onPreview(path)}><EyeIcon />預覽／列印標記的</Button>
                    <PdfButton path={path} label="下載標記的 PDF" before={editor.flush} disabled={!canPrint} />
                  </div>
                </CardContent>
              </Card>
            </CollapsibleContent>
          </aside>
        </Collapsible>

        <main className="grid min-w-0 flex-1 grid-cols-1 gap-3 md:grid-cols-[repeat(auto-fill,minmax(21rem,1fr))] md:gap-4" aria-label="整份標籤">
          {pages.map((page, pi) => (
            <MarkerPage key={pi} page={pi + 1} items={page} marked={marked} onToggle={marks.toggle} />
          ))}
        </main>
      </div>
    </div>
  )
}

function ResultRow({ p, marked, onToggle }: { p: Placed; marked: boolean; onToggle: () => void }) {
  return (
    <li className="flex items-center gap-2 py-1.5">
      <div className="min-w-0 flex-1">
        <button type="button" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline" onClick={() => locate(p.r.id)}>
          <CrosshairIcon className="size-3" />{positionText(labelPosition(p.index))}
        </button>
        <span className="block truncate font-medium">{inlineName(p.r.name)}</span>
        <span className="block truncate text-xs text-muted-foreground">{p.r.address}</span>
      </div>
      <Button type="button" size="sm" variant={marked ? 'secondary' : 'outline'} aria-pressed={marked} onClick={onToggle}>
        {marked ? <><CheckIcon />已標記</> : '標記'}
      </Button>
    </li>
  )
}

/** 一頁 2×9 格；每格標出第幾排、左右，點一下標記或取消 */
const MarkerPage = memo(function MarkerPage({ page, items, marked, onToggle }: { page: number; items: Placed[]; marked: Set<number>; onToggle: (id: number) => void }) {
  const count = items.filter((p) => marked.has(p.r.id)).length
  return (
    <Card size="sm" data-label-mark-page={page} className="gap-2">
      <CardHeader>
        <CardTitle>第 {page} 頁</CardTitle>
        {count > 0 && <CardAction><Badge variant="destructive">標記 {count}</Badge></CardAction>}
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-1">
          {items.map((p) => {
            const pos = labelPosition(p.index)
            const on = marked.has(p.r.id)
            return (
              <button key={p.r.id} type="button" data-label-mark-cell={p.r.id} aria-pressed={on}
                aria-label={`${positionText(pos)} ${inlineName(p.r.name)}${on ? '，已標記' : ''}`}
                title={`${positionText(pos)}\n${inlineName(p.r.name)}\n${p.r.address ?? ''}`}
                onClick={() => onToggle(p.r.id)}
                className={cn('flex min-h-16 min-w-0 flex-col rounded-md border px-2 py-1.5 text-left md:min-h-0 md:py-1 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  on ? 'border-destructive bg-destructive/10 hover:bg-destructive/15' : 'border-border bg-background hover:bg-muted')}>
                <span className="flex items-center justify-between text-xs leading-4 text-muted-foreground md:text-[11px]">
                  <span>第 {pos.row} 排 {SIDE_TEXT[pos.side]}</span>
                  {on && <span className="flex items-center gap-0.5 font-medium text-destructive"><CheckIcon className="size-3" />印壞</span>}
                </span>
                <span className="truncate font-medium">{inlineName(p.r.name)}</span>
                <span className="truncate text-xs text-muted-foreground">{p.r.address}</span>
              </button>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
})

/** 補印第一張貼紙的縮圖：前面留空的格子、接著標記的依序排上去 */
function StartPreview({ start, names }: { start: number; names: string[] }) {
  return (
    <div data-label-start-preview="" aria-hidden className="grid grid-cols-2 gap-0.5 rounded-md border bg-background p-1">
      {START_CELLS.map((c) => {
        const name = c >= start ? names[c - start] : undefined
        return (
          <div key={c} className={cn('flex h-5 items-center gap-1 truncate rounded-sm px-1 text-[11px]',
            c < start ? 'bg-muted text-muted-foreground/60' : name ? 'bg-primary/10 text-foreground' : 'border border-dashed text-muted-foreground/60')}>
            <span className="tabular-nums">{c}</span>
            <span className="truncate">{c < start ? '空' : name ?? ''}</span>
          </div>
        )
      })}
    </div>
  )
}
