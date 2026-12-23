import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ChevronLeftIcon, ChevronRightIcon, SkipForwardIcon, ZoomInIcon, ZoomOutIcon } from 'lucide-react'
import { toast } from 'sonner'
import { households as householdsApi, lightTypes as lightTypesApi, scan as scanApi } from '@/api'
import type { DraftDetail, HouseholdDetail, LightType, PaperRectView } from '@/api/types'
import { useDuplicateWarning } from '@/components/DuplicateWarning'
import LanternMatrix from '@/components/LanternMatrix'
import { ErrorAlert, PageLoading } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { cellIds, cellKey, paidPrices, toggleCell, visibleLightTypes, type Cells } from '@/lib/cells'
import { registrationChanges, registrationItems } from '@/lib/registration'
import { money, rocDate, rocYear, todayIso } from '@/lib/roc'
import { baguaWritten, boxMarks, draftCells, ganzhiFromInput, newMemberDraft, newMemberInput, newSlots, REASON, usedPages, type BaguaWritten, type NewMemberDraft, type NewSlot } from '@/lib/scanDraft'
import { shortcutBlocked } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'
import ScanImage, { ScanCrop } from './ScanImage'

const DRAFT_STATUS = { PENDING: '待確認', CONFIRMED: '已確認存檔', SKIPPED: '已略過' } as const

/** 換戶時整頁重來（不帶上一戶的勾選） */
export default function ScanConfirmPage() {
  const { draftId } = useParams()
  return <ConfirmScreen key={draftId} draftId={Number(draftId)} />
}

interface Loaded { draft: DraftDetail; household: HouseholdDetail; types: LightType[] }

function ConfirmScreen({ draftId }: { draftId: number }) {
  const navigate = useNavigate()
  const [data, setData] = useState<Loaded | null>(null)
  const [cells, setCells] = useState<Cells>({})
  const [uncertain, setUncertain] = useState<Map<string, string>>(new Map())
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const [slots, setSlots] = useState<NewSlot[]>([])
  const [baguaRows, setBaguaRows] = useState<BaguaWritten[]>([])
  const [people, setPeople] = useState<NewMemberDraft[]>([])
  const [regDate, setRegDate] = useState(todayIso())
  const [zoom, setZoom] = useState(false)
  const [pageAt, setPageAt] = useState(0)
  const [focusMember, setFocusMember] = useState<number | null>(null)
  const [armed, setArmed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { confirmSave, dialog: duplicateDialog } = useDuplicateWarning()
  const matrixRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let stale = false
    ;(async () => {
      const draft = await scanApi.draft(draftId)
      const [household, types] = await Promise.all([householdsApi.get(draft.summary.householdId, draft.summary.year), lightTypesApi.list(true)])
      if (stale) return
      const start = draftCells(draft, household.records)
      const reasons = new Map<string, string>()
      usedPages(draft).forEach((p) => p.rows.forEach((r) => r.boxes.forEach((b) => {
        if (r.memberId != null && b.state === 'UNCERTAIN') reasons.set(cellKey(r.memberId, b.lightTypeId), REASON[b.reason ?? ''] ?? '不確定')
      })))
      const s = newSlots(draft)
      setData({ draft, household, types })
      setCells(start.cells)
      setUncertain(reasons)
      setSlots(s)
      setPeople(s.map(newMemberDraft))
      setBaguaRows(baguaWritten(draft))
      setRegDate(draft.formDate)
    })().catch((e) => setError(e instanceof Error ? e.message : '讀取失敗'))
    return () => { stale = true }
  }, [draftId])

  // 一開始焦點放在第一位成員那一列，直接用空白鍵、1 2 3 勾
  const focused = useRef(false)
  useEffect(() => {
    if (!data || focused.current) return
    focused.current = true
    matrixRef.current?.querySelector<HTMLElement>('[data-member-row] button[data-chip]:not([disabled])')?.focus({ preventScroll: true })
  }, [data])

  const types = data?.types ?? []
  const members = data?.household.members ?? []
  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types])
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  const paid = useMemo(() => paidPrices(data?.household.records ?? []), [data])
  const changes = useMemo(() => registrationChanges(cells, {}, memberById, typeById, paid), [cells, memberById, typeById, paid])
  const newDue = people.reduce((sum, p) => sum + (p.name.trim() ? p.lamps.reduce((s, id) => s + (typeById.get(id)?.price ?? 0), 0) : 0), 0)
  const due = changes.due + newDue
  const pages = data?.draft.pages ?? []
  const page = pages[Math.min(pageAt, Math.max(0, pages.length - 1))]
  const marks = useMemo(() => (data ? boxMarks(data.draft) : []), [data])
  const status = data?.draft.summary.status

  /** 焦點所在成員在目前這頁的那一列（藍框、放大時捲過去） */
  const focusRect: PaperRectView | null = useMemo(() => {
    if (!page || focusMember == null) return null
    const row = page.rows.find((r) => r.memberId === focusMember)
    if (row && row.boxes.length === 0 && row.area) return row.area
    if (!row || row.boxes.length === 0) return null
    const first = row.boxes[0].rect
    return { x: first.x - 0.8, y: first.y - 0.6, w: 152, h: first.h + 1.2 }
  }, [page, focusMember])

  const untouchedUncertain = [...uncertain.keys()].filter((k) => !touched.has(k))
  const baguaIds = new Set(types.filter((t) => t.category === 'BAGUA').map((t) => t.id))
  const hasBagua = (memberId: number) => Object.entries(cells).some(([k, st]) => {
    const { memberId: m, lightTypeId } = cellIds(k)
    return m === memberId && baguaIds.has(lightTypeId) && (st === 'add' || st === 'existing')
  })
  const slotProblems = [
    ...people.flatMap((p, i) => {
      if (p.name.trim()) return []
      if (p.lamps.length > 0) return [`新成員第 ${slots[i].slot} 列有勾燈，但還沒打姓名`]
      return slots[i].ink ? [`新成員第 ${slots[i].slot} 列有手寫，還沒打`] : []
    }),
    ...baguaRows.filter((r) => !hasBagua(r.memberId)).map((r) => `${memberById.get(r.memberId)?.name ?? '成員'} 的八卦斗有寫編號，還沒選斗型`),
  ]

  const goTo = useCallback((id: number | null | undefined) => {
    if (id) navigate(`/scan/drafts/${id}`)
    else if (data) navigate(`/scan/${data.draft.batchId}`)
  }, [navigate, data])

  const save = useCallback(async () => {
    if (!data || saving) return
    if (status === 'CONFIRMED') { goTo(data.draft.nextId); return }
    const inputs = []
    // 姓名空白的列不建檔（有勾或有手寫的，第一次按 Enter 會先提醒）
    for (const p of people) {
      if (!p.name.trim()) continue
      const r = newMemberInput(p)
      if (typeof r === 'string') { setError(r); return }
      inputs.push(r)
    }
    if (!armed && (untouchedUncertain.length > 0 || slotProblems.length > 0)) {
      setArmed(true)
      const first = untouchedUncertain[0]
      if (first) {
        const { memberId, lightTypeId } = cellIds(first)
        matrixRef.current?.querySelector<HTMLElement>(`[data-member-id="${memberId}"] button[data-chip][data-col="${lightTypeId}"]`)?.focus()
      }
      return
    }
    setSaving(true)
    setError('')
    try {
      if (!(await confirmSave(inputs))) return
      const result = await scanApi.confirm(draftId, { registeredOn: regDate, items: registrationItems(changes), newMembers: inputs })
      toast.success(result.orderId
        ? `戶 ${data.draft.summary.householdNumber} 已存檔：單號 #${result.orderId}，收 ${money(result.totalDue)}`
        : `戶 ${data.draft.summary.householdNumber} 沒有要新增的燈，已標成確認`)
      goTo(data.draft.nextId)
    } catch (e) {
      setError(e instanceof Error ? e.message : '存檔失敗')
    } finally {
      setSaving(false)
    }
  }, [data, saving, status, people, armed, untouchedUncertain, slotProblems.length, draftId, regDate, changes, goTo, confirmSave])

  const skip = useCallback(async () => {
    if (!data || status === 'CONFIRMED') return
    try {
      await scanApi.skip(draftId)
      toast(`戶 ${data.draft.summary.householdNumber} 略過，沒有開單`)
      goTo(data.draft.nextId)
    } catch (e) {
      setError(e instanceof Error ? e.message : '略過失敗')
    }
  }, [data, status, draftId, goTo])

  // 整頁的鍵盤：Enter 確認存檔、→ 下一戶、← 上一戶、S 略過、Z 放大、PageUp/PageDown 換頁。
  // 用 capture 先攔下來，矩陣裡的左右鍵就不會在格子間移動（格子用 Tab、上下鍵）。
  const keys = useRef({ save, skip, goTo, data })
  keys.current = { save, skip, goTo, data }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { data: d } = keys.current
      if (!d) return
      const target = e.target as HTMLElement | null
      if (e.key === 'Enter') {
        if (e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
        if (document.querySelector('[data-radix-popper-content-wrapper], [role=dialog], [role=alertdialog]')) return
        // 八卦斗編號格：Enter 是套用並到下一位成員
        if (target?.closest('[data-bagua-number]')) return
        // 其他按鈕、連結照常；格子、輸入框、空白處按 Enter 都是確認存檔
        if (target?.closest('a, button:not([data-chip]):not([data-lamp]), select, textarea')) return
        e.preventDefault()
        e.stopPropagation()
        keys.current.save()
        return
      }
      if (shortcutBlocked(e)) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopPropagation()
        keys.current.goTo(e.key === 'ArrowRight' ? d.draft.nextId : d.draft.prevId)
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        keys.current.skip()
      } else if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault()
        setZoom((z) => !z)
      } else if (e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault()
        setPageAt((i) => Math.max(0, Math.min(d.draft.pages.length - 1, i + (e.key === 'PageDown' ? 1 : -1))))
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  function toggle(memberId: number, lightTypeId: number) {
    const key = cellKey(memberId, lightTypeId)
    setCells((prev) => toggleCell(prev, memberId, lightTypeId))
    setTouched((prev) => new Set(prev).add(key))
    setArmed(false)
  }

  function onMatrixFocus(e: FocusEvent<HTMLDivElement>) {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-member-id]')
    if (!row) return
    const id = Number(row.dataset.memberId)
    setFocusMember(id)
    // 焦點在八卦斗那一格時看八卦轉運斗單那一頁，其他看申報單
    const wantBagua = ['bagua', 'bagua-number'].includes((e.target as HTMLElement).dataset.col ?? '') || !!(e.target as HTMLElement).closest('[data-bagua-row]')
    const has = (p: (typeof pages)[number]) => p.rows.some((r) => r.memberId === id)
    const preferred = pages.findIndex((p) => has(p) && (p.kind === 'BAGUA') === wantBagua)
    const at = preferred >= 0 ? preferred : pages.findIndex(has)
    if (at >= 0 && at !== pageAt) setPageAt(at)
  }

  function updatePerson(i: number, patch: Partial<NewMemberDraft>) {
    setPeople((prev) => prev.map((p, j) => (j === i ? { ...p, ...patch } : p)))
    setArmed(false)
  }

  if (!data) return <PageLoading error={error} />
  const { draft, household } = data
  const s = draft.summary
  const head = household.members.find((m) => m.head)
  const visible = visibleLightTypes(types, members, cells)
  const lampTypes = types.filter((t) => t.category === 'GENERAL' && t.active)

  return (
    <div className="mx-auto flex w-full max-w-none flex-col gap-3 px-3 py-3 sm:px-5" data-scan-confirm={draftId}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="button" variant="ghost" size="sm" asChild><Link to={`/scan/${draft.batchId}`}>第 {draft.batchId} 批</Link></Button>
        <h1 className="text-lg font-semibold">戶 {s.householdNumber} {head?.name ?? s.headName}</h1>
        <span className="text-sm text-muted-foreground">第 {draft.position} / {draft.total} 戶 · 民國 {rocYear(s.year)} 年</span>
        <Badge variant={status === 'CONFIRMED' ? 'success' : status === 'SKIPPED' ? 'secondary' : 'warning'}>{DRAFT_STATUS[s.status]}</Badge>
        {s.orderId && <Link className="text-sm text-primary hover:underline" to={`/orders/${s.orderId}`}>單號 #{s.orderId}</Link>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!draft.prevId} onClick={() => goTo(draft.prevId)}><ChevronLeftIcon />上一戶<Kbd>←</Kbd></Button>
          <Button type="button" variant="outline" size="sm" disabled={status === 'CONFIRMED'} onClick={skip}><SkipForwardIcon />略過<Kbd>S</Kbd></Button>
          <Button type="button" variant="outline" size="sm" onClick={() => goTo(draft.nextId)}>下一戶<Kbd>→</Kbd><ChevronRightIcon /></Button>
        </div>
      </div>

      <ErrorAlert>{error}</ErrorAlert>
      {duplicateDialog}
      {s.warnings.length > 0 && (
        <Alert variant="warning"><AlertDescription className="text-warning-foreground">{s.warnings.map((w, i) => <div key={i}>{w}</div>)}</AlertDescription></Alert>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,34rem)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,40rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2 xl:sticky xl:top-16">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {pages.map((p, i) => (
              <Button key={p.pageId} type="button" size="sm" variant={i === pageAt ? 'secondary' : 'ghost'} tabIndex={-1} onClick={() => setPageAt(i)}>
                {p.kind === 'BAGUA' ? '八卦斗 ' : ''}第 {p.pageNo ?? '?'} 頁{p.duplicate ? '（重複）' : ''}{p.manual ? '（手動）' : ''}
              </Button>
            ))}
            <Button type="button" size="sm" variant="ghost" className="ml-auto" tabIndex={-1} onClick={() => setZoom((z) => !z)}>
              {zoom ? <ZoomOutIcon /> : <ZoomInIcon />}{zoom ? '縮小' : '放大'}<Kbd>Z</Kbd>
            </Button>
          </div>
          {page && page.hasImage
            ? <ScanImage pageId={page.pageId} aligned={page.aligned} marks={marks.filter((m) => m.pageId === page.pageId)} focus={focusRect} zoom={zoom}
                label={`戶 ${s.householdNumber} 第 ${page.pageNo ?? '?'} 頁掃描圖`} />
            : <div className="flex h-64 items-center justify-center rounded-md border text-sm text-muted-foreground">{page ? '掃描圖已刪除（超過保留天數）' : '沒有掃描頁'}</div>}
          {page && !page.aligned && page.hasImage && <p className="text-xs text-warning-foreground">這一頁找不到四角，沒有自動勾，請看圖勾選。</p>}
          <p className="text-xs text-muted-foreground"><span className="mr-1 inline-block size-3 rounded-sm bg-warning/35 ring-2 ring-warning align-middle" />不確定（打叉、很淡、塗改）
            <span className="mr-1 ml-3 inline-block size-3 rounded-sm ring-2 ring-success/80 align-middle" />有勾</p>
        </div>

        <div className="flex flex-col gap-3">
          <Card className="gap-0 overflow-visible py-0">
            <div className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
              <h2 className="font-medium">成員 × 燈種</h2>
              <span className="text-xs text-muted-foreground">單子上有勾的已帶成「本次新增」；去年有安、這次沒勾的就是今年不新增；已安的不會因為沒勾而取消。</span>
            </div>
            <div ref={matrixRef} onFocus={onMatrixFocus}>
              <LanternMatrix members={members} lightTypes={visible} cells={cells} onToggle={toggle} showPrice={false} showBagua={false}
                flagged={(key) => (uncertain.has(key) && !touched.has(key) ? uncertain.get(key) : undefined)} />
            </div>
          </Card>

          {baguaRows.length > 0 && (
            <Card className="gap-3 px-3 py-3" data-bagua-written="">
              <h2 className="font-medium">八卦轉運斗（看手寫編號：在該列按 <Kbd>N</Kbd> 直接打編號，或按 <Kbd>B</Kbd>、右邊的按鈕選斗型）</h2>
              {baguaRows.map((r) => {
                const m = memberById.get(r.memberId)
                const picked = types.filter((t) => t.category === 'BAGUA' && (cells[cellKey(r.memberId, t.id)] === 'add' || cells[cellKey(r.memberId, t.id)] === 'existing'))
                return (
                  <div key={`${r.pageId}-${r.memberId}`} className="grid items-center gap-2 border-t pt-2 first-of-type:border-0 sm:grid-cols-[minmax(0,1fr)_11rem]">
                    {r.area ? <ScanCrop pageId={r.pageId} area={r.area} /> : <span />}
                    <div className="flex flex-col items-start gap-1">
                      <span className="text-sm font-medium">{m?.name ?? '（已不在這戶）'}</span>
                      <span className="text-xs text-muted-foreground">{picked.length ? picked.map((t) => t.name).join('、') : '還沒選斗型'}</span>
                      <Button type="button" size="sm" variant="outline" disabled={!m}
                        onClick={() => matrixRef.current?.querySelector<HTMLElement>(`[data-member-row][data-member-id="${r.memberId}"] button[data-col="bagua"]`)?.click()}>
                        選斗型<Kbd>B</Kbd>
                      </Button>
                    </div>
                  </div>
                )
              })}
            </Card>
          )}

          {slots.length > 0 && (
            <Card className="gap-3 px-3 py-3">
              <h2 className="font-medium">新成員（照手寫打字；姓名空白的不建檔）</h2>
              {slots.map((slot, i) => (
                <NewPersonRow key={`${slot.pageId}-${slot.slot}`} slot={slot} person={people[i]} lampTypes={lampTypes}
                  onChange={(patch) => updatePerson(i, patch)} />
              ))}
            </Card>
          )}

          <Card className="sticky bottom-2 z-10 flex flex-row flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 shadow-md">
            <label className="flex items-center gap-2 text-sm">登記日
              <Input type="date" className="h-8 w-40" value={regDate} max={todayIso()} onChange={(e) => setRegDate(e.target.value)} aria-label="登記日" />
            </label>
            <span className="text-sm text-muted-foreground">新增 {changes.adds.length + people.filter((p) => p.name.trim()).reduce((n, p) => n + p.lamps.length, 0)} 盞
              {changes.removes.length ? ` · 取消 ${changes.removes.length}` : ''}</span>
            <strong className="text-lg tabular-nums" data-due="">{money(due)}</strong>
            {armed && (untouchedUncertain.length > 0 || slotProblems.length > 0) && (
              <span className="text-sm text-warning-foreground" role="status">
                {untouchedUncertain.length > 0 ? `還有 ${untouchedUncertain.length} 格不確定（黃框）沒看過；` : ''}{slotProblems.join('；')}{slotProblems.length ? '；' : ''}確定沒問題再按一次 Enter
              </span>
            )}
            <Button type="button" className="ml-auto" disabled={saving} onClick={() => save()}>
              {status === 'CONFIRMED' ? '下一戶' : saving ? '存檔中…' : '確認存檔並收款'}<Kbd>Enter</Kbd>
            </Button>
          </Card>
          <p className="text-xs text-muted-foreground">
            <Kbd>Tab</Kbd> 下一格 · <Kbd>空白鍵</Kbd> 勾／取消 · <Kbd>1</Kbd><Kbd>2</Kbd><Kbd>3</Kbd> 切換這一列的燈 · <Kbd>↑</Kbd><Kbd>↓</Kbd> 上下列 ·
            <Kbd>Enter</Kbd> 確認存檔 · <Kbd>→</Kbd> 下一戶 · <Kbd>←</Kbd> 上一戶 · <Kbd>S</Kbd> 略過 · <Kbd>Z</Kbd> 放大 · 單子日期 {rocDate(draft.formDate)}
          </p>
        </div>
      </div>
    </div>
  )
}

/** 一列新成員：上面放大的手寫圖，下面照著打 */
function NewPersonRow({ slot, person, lampTypes, onChange }: {
  slot: NewSlot; person: NewMemberDraft; lampTypes: LightType[]; onChange: (patch: Partial<NewMemberDraft>) => void
}) {
  const g = ganzhiFromInput(person.ganzhi)
  const label = (id: number) => lampTypes.find((t) => t.id === id)
  return (
    <div className="flex flex-col gap-2 border-t pt-3 first-of-type:border-0" data-new-slot={slot.slot}>
      {slot.area && <ScanCrop pageId={slot.pageId} area={slot.area} className="w-full" />}
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label={`新成員第 ${slot.slot} 列姓名`} className="h-9 w-36" placeholder="姓名" value={person.name} onChange={(e) => onChange({ name: e.target.value })} />
        <Button type="button" variant="outline" size="sm" className="h-9 w-12" aria-label={`性別 ${person.gender === 'M' ? '男' : '女'}（空白鍵切換）`}
          onClick={() => onChange({ gender: person.gender === 'M' ? 'F' : 'M' })}>{person.gender === 'M' ? '男' : '女'}</Button>
        <Input aria-label="生年（干支或民國年）" className="h-9 w-28" placeholder="干支／民國年" value={person.ganzhi} aria-invalid={g === null}
          onChange={(e) => onChange({ ganzhi: e.target.value })} />
        {g?.fromYear && <span className="text-xs text-muted-foreground">＝{g.ganzhi}（正月前出生請改前一年）</span>}
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={person.leap} onChange={(e) => onChange({ leap: e.target.checked })} aria-label="閏月" />閏</label>
        <Input aria-label="月" className="h-9 w-14 text-center" inputMode="numeric" placeholder="月" value={person.month} onChange={(e) => onChange({ month: e.target.value })} />
        <Input aria-label="日" className="h-9 w-14 text-center" inputMode="numeric" placeholder="日" value={person.day} onChange={(e) => onChange({ day: e.target.value })} />
        <Input aria-label="時辰" className="h-9 w-16 text-center" placeholder="時" value={person.hour} onChange={(e) => onChange({ hour: e.target.value })} />
        <div className="ml-auto flex items-center gap-1">
          {slot.boxes.map((b) => {
            const on = person.lamps.includes(b.lightTypeId)
            const unsure = person.uncertain.includes(b.lightTypeId)
            const t = label(b.lightTypeId)
            return (
              <button key={b.lightTypeId} type="button" data-lamp="" aria-pressed={on} aria-label={`新成員第 ${slot.slot} 列 ${t?.name ?? ''}`}
                className={cn('h-8 w-14 rounded-md border text-[13px] font-semibold', on ? 'border-success bg-success text-white' : 'border-input bg-background',
                  unsure && 'ring-3 ring-warning ring-offset-1')}
                onClick={() => onChange({ lamps: on ? person.lamps.filter((x) => x !== b.lightTypeId) : [...person.lamps, b.lightTypeId], uncertain: person.uncertain.filter((x) => x !== b.lightTypeId) })}>
                {t?.shortName || t?.name}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
