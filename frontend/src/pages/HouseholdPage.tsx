import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { CrownIcon, HistoryIcon, SparklesIcon, UserPenIcon } from 'lucide-react'
import { toast } from 'sonner'
import { closings as closingsApi, households, lightTypes as lightTypesApi, mailing as mailingApi, members as membersApi, orders as ordersApi } from '@/api'
import type { HouseholdDetail, LastYearView, LightType, OrderView } from '@/api/types'
import Crumbs from '@/components/Crumbs'
import LanternMatrix from '@/components/LanternMatrix'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { Toggle } from '@/components/ui/toggle'
import { useAuth } from '@/lib/auth'
import { registrationItems } from '@/lib/registration'
import { money, rocYear } from '@/lib/roc'
import { useUnsavedGuard } from '@/lib/useUnsavedGuard'
import ChargePanel, { ConfirmSaveDialog } from './household/ChargePanel'
import DeletedHousehold from './household/DeletedHousehold'
import DeletedMembers from './household/DeletedMembers'
import DeleteHouseholdDialog from './household/DeleteHouseholdDialog'
import HouseholdHeader from './household/HouseholdHeader'
import HouseholdOrders from './household/HouseholdOrders'
import NewMemberRow from './household/NewMemberRow'
import SavedBanner from './household/SavedBanner'
import { ShortcutHelpDialog, useHouseholdShortcuts } from './household/Shortcuts'
import { useBackfill } from './household/useBackfill'
import { useCtrlEnter } from './household/useCtrlEnter'
import { useHouseholdMailing } from './household/useHouseholdMailing'
import { useHouseholdRemoval } from './household/useHouseholdRemoval'
import { useLanternEdits } from './household/useLanternEdits'

/** 燈格顏色圖例：小色塊，跟燈格同一組顏色。 */
function Legend() {
  const item = (cls: string, label: string) => (
    <span className="inline-flex items-center gap-1"><span className={`size-3 rounded-sm border ${cls}`} aria-hidden="true" />{label}</span>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
      {item('border-primary bg-primary', '已安')}{item('border-success bg-success', '本次新增')}
      {item('border-destructive bg-destructive-soft', '本次取消')}{item('border-dashed border-warning bg-warning-soft', '犯太歲（建議）')}
    </div>
  )
}

/** 從頁首或存檔橫幅搜尋換到別戶時整頁重來，上一戶的存檔橫幅、勾選不會帶過去。 */
export default function HouseholdPage() {
  const { id } = useParams()
  return <HouseholdScreen key={id} householdId={Number(id)} />
}

function HouseholdScreen({ householdId }: { householdId: number }) {
  const { me } = useAuth()
  const isAdmin = me?.role === 'ADMIN'

  const [detail, setDetail] = useState<HouseholdDetail | null>(null)
  const [types, setTypes] = useState<LightType[]>([])
  const [history, setHistory] = useState<OrderView[]>([])
  const [showPrice, setShowPrice] = useState(false)
  const [showBagua, setShowBagua] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [showGeneral, setShowGeneral] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<OrderView | null>(null)
  const [error, setError] = useState('')
  const [todayClosed, setTodayClosed] = useState(false)
  const [lastYear, setLastYear] = useState<LastYearView | null>(null)
  const edits = useLanternEdits(detail, types, lastYear?.records ?? null)
  const backfill = useBackfill()
  const mailing = useHouseholdMailing(detail, setError)
  const { reset: resetEdits, mergeNewRecords } = edits
  const { setRow: setMailingRow } = mailing

  const load = useCallback(async () => {
    const [d, t, h, today, mail, last] = await Promise.all([
      households.get(householdId), lightTypesApi.list(true), ordersApi.byHousehold(householdId), closingsApi.status().catch(() => null),
      mailingApi.byHousehold(householdId).catch(() => []), households.lastYear(householdId).catch(() => null),
    ])
    setDetail(d)
    setLastYear(d.deletedAt ? null : last)
    setTypes(t)
    setHistory(h)
    setTodayClosed(today?.closed ?? false)
    setMailingRow(mail[0] ?? null)
    resetEdits(d.records)
  }, [householdId, resetEdits, setMailingRow])

  // 只更新成員與紀錄，保留矩陣上還沒存檔的勾選；新出現的紀錄（例如復原成員今年已安的燈）補標成已安
  const refreshDetail = useCallback(async () => {
    const [d, last] = await Promise.all([households.get(householdId), households.lastYear(householdId).catch(() => null)])
    setDetail(d)
    setLastYear(last)
    mergeNewRecords(d.records)
  }, [householdId, mergeNewRecords])

  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [load])

  const removal = useHouseholdRemoval(detail, load)
  const [restoring, setRestoring] = useState(false)

  async function restoreHousehold() {
    if (restoring) return
    setRestoring(true)
    setError('')
    try {
      await households.restore(householdId)
      await load()
      toast.success('已復原整戶')
    } catch (e) {
      setError(e instanceof Error ? e.message : '復原失敗')
    } finally {
      setRestoring(false)
    }
  }

  const changes = edits.changes

  function toggle(memberId: number, lightTypeId: number) {
    edits.toggle(memberId, lightTypeId)
    setSaved(null)
  }

  function toggleFill(lightTypeId: number) {
    edits.toggleFill(lightTypeId)
    setSaved(null)
  }

  function toggleSuggest() {
    edits.toggleSuggest()
    setSaved(null)
  }

  function toggleRenew() {
    edits.toggleRenew()
    setSaved(null)
  }

  const generalColumns = showGeneral ? edits.visibleTypes.filter((t) => t.category === 'GENERAL') : []
  useHouseholdShortcuts({
    onFill: (column) => {
      const t = generalColumns[column - 1]
      if (t?.active && (edits.fillOn(t.id) || edits.fillCount(t.id) > 0)) toggleFill(t.id)
    },
    onSuggest: () => { if (edits.hasTaisui && showGeneral) toggleSuggest() },
    onRenew: () => {
      if (edits.renewOn || edits.renewCount > 0) toggleRenew()
      else if (edits.lastYearHas === false) toast.info('去年沒有安燈紀錄')
      else if (edits.lastYearHas) toast.info('去年的燈今年都已經處理了')
    },
    onHelp: () => setHelpOpen(true),
  })

  // 開戶頁（含從「/」搜尋或下一戶搜尋框換戶）時，焦點落在第一位成員那一列，直接按 1、2、3 安燈
  const focusedOnce = useRef(false)
  useEffect(() => {
    if (!detail || focusedOnce.current) return
    focusedOnce.current = true
    document.querySelector<HTMLElement>('[data-member-row] button[data-chip]:not([disabled])')?.focus({ preventScroll: true })
  }, [detail])

  async function save() {
    if (!detail || saving) return
    setSaving(true)
    setError('')
    try {
      const order = await ordersApi.create({ householdId: detail.id, items: registrationItems(changes), registeredOn: backfill.registeredOn, receivedOn: backfill.receivedOn })
      setSaved(order)
      setConfirming(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      await load()
    } catch (e) {
      setConfirming(false)
      setError(e instanceof Error ? e.message : '存檔失敗')
    } finally {
      setSaving(false)
    }
  }

  async function addMember(name: string, gender: string) {
    if (!detail) return
    await households.addMember(detail.id, { name, gender })
    await refreshDetail()
    toast.success(`已加入成員 ${name}`)
  }

  async function setHead(memberId: number, name: string) {
    try {
      await membersApi.setHead(memberId)
      await refreshDetail()
      toast.success(`${name} 已設為戶長`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '設定失敗')
    }
  }

  async function restoreMember(memberId: number) {
    try {
      await membersApi.restore(memberId)
      await refreshDetail()
      toast.success('已復原成員')
    } catch (e) {
      setError(e instanceof Error ? e.message : '復原失敗')
    }
  }

  const noChanges = changes.adds.length + changes.removes.length === 0
  const cannotSave = noChanges || todayClosed
  useUnsavedGuard(!noChanges && !saving)

  function startConfirm() {
    if (cannotSave || saving) return
    setConfirming(true)
  }

  useCtrlEnter(() => {
    if (saving) return
    if (confirming) save()
    else startConfirm()
  })

  if (!detail) return <PageLoading error={error} />
  if (detail.deletedAt) return <DeletedHousehold detail={detail} orders={history} error={error} restoring={restoring} onRestore={restoreHousehold} />
  const head = detail.members.find((m) => m.head)
  const lastRoc = rocYear(detail.year - 1)
  const renewLabel = edits.renewOn ? '取消照去年' : edits.lastYearHas === false ? '去年沒有安燈紀錄' : edits.lastYearHas && edits.renewCount === 0 ? '去年的都已安' : `照去年（${edits.renewCount}）`
  const renewTitle = edits.renewOn ? '再按一次取消照去年帶進來的（R）'
    : edits.lastYearHas === false ? `民國 ${lastRoc} 年這戶在籍成員沒有安燈紀錄`
    : `把民國 ${lastRoc} 年每個人安的燈帶成本次新增：太歲改看今年犯太歲；八卦斗沒有斗型的標「去年有斗」，看單子選（R）`

  return (
    <>
      <Page className="gap-3 pb-28 sm:pt-4 xl:pb-6">
        <Crumbs items={[{ label: `戶 ${detail.householdNumber} ${head?.name ?? ''}` }]} />

        <HouseholdHeader detail={detail} head={head} mailing={mailing} onDelete={() => removal.setOpen(true)} />

        {saved && <SavedBanner order={saved} />}
        <ErrorAlert>{error}</ErrorAlert>
        {todayClosed && <Alert variant="warning"><AlertDescription>今天已經日結，不能再開單收款；明天再登記，或請管理員處理。</AlertDescription></Alert>}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <Card className="gap-0 overflow-visible py-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2 sm:px-4">
              <h2 className="font-medium">成員 × 燈種</h2>
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <Button type="button" size="sm" variant={edits.renewOn ? 'secondary' : 'outline'} disabled={!edits.renewOn && edits.renewCount === 0}
                  aria-pressed={edits.renewOn} aria-label={renewLabel} title={renewTitle} data-renew="" onClick={toggleRenew}>
                  <HistoryIcon />{renewLabel}
                  <Kbd className="max-md:hidden">R</Kbd>
                </Button>
                {edits.hasTaisui && showGeneral && (
                  <Button type="button" size="sm" variant={edits.suggestOn ? 'secondary' : 'outline'} disabled={!edits.suggestOn && edits.suggestCount === 0}
                    aria-pressed={edits.suggestOn} title="犯太歲、還沒安太歲燈的成員都勾上太歲燈（S）；再按一次取消" onClick={toggleSuggest}>
                    <SparklesIcon />{edits.suggestOn ? '取消建議' : edits.suggestCount === 0 ? '建議都已安' : `套用建議（${edits.suggestCount}）`}
                    <Kbd className="max-md:hidden">S</Kbd>
                  </Button>
                )}
                <Toggle variant="outline" size="sm" pressed={showGeneral} onPressedChange={setShowGeneral} title="光明、文昌、太歲這幾欄">顯示一般燈</Toggle>
                <Toggle variant="outline" size="sm" pressed={showBagua} onPressedChange={setShowBagua} title="每位成員下面直接展開八卦轉運斗的子項；不開也能按每列的「八卦」或 B 鍵挑">顯示八卦斗</Toggle>
                <Toggle variant="outline" size="sm" pressed={showPrice} onPressedChange={setShowPrice}>顯示價格</Toggle>
                <Button type="button" size="sm" variant="ghost" className="px-2 max-md:hidden" title="鍵盤快捷鍵一覽" onClick={() => setHelpOpen(true)}>快捷鍵<Kbd>?</Kbd></Button>
              </div>
            </div>
            <LanternMatrix members={detail.members} lightTypes={edits.visibleTypes} cells={edits.cells} onToggle={toggle} showPrice={showPrice} showBagua={showBagua} showGeneral={showGeneral}
              fillAll={{ isOn: edits.fillOn, count: edits.fillCount, onToggle: toggleFill }} suggested={edits.isSuggested}
              renewed={edits.isRenewed} baguaToPick={(id) => edits.baguaToPick.includes(id)}
              memberMenu={(m) => (
                <>
                  <DropdownMenuItem asChild><Link to={`/members/${m.id}`}><UserPenIcon />改生辰資料</Link></DropdownMenuItem>
                  <DropdownMenuItem disabled={m.head} onSelect={() => setHead(m.id, m.name)}><CrownIcon />{m.head ? '已是戶長' : '設為戶長'}</DropdownMenuItem>
                </>
              )}
              footer={<NewMemberRow onAdd={addMember} onError={setError} extra={<Legend />} />} />
          </Card>

          <div className="xl:sticky xl:top-18">
            <ChargePanel changes={changes} canOverride={isAdmin} onOverride={edits.setOverride} backfill={backfill}
              baguaToPick={detail.members.filter((m) => edits.baguaToPick.includes(m.id)).map((m) => m.name)}
              onConfirm={startConfirm} cannotSave={cannotSave} saving={saving} year={detail.year} />
          </div>
        </div>

        {detail.deletedMembers.length > 0 && <DeletedMembers members={detail.deletedMembers} onRestore={restoreMember} />}

        <HouseholdOrders orders={history} />
      </Page>

      {/* 手機：畫面底部黏一條「本次應收 / 存檔並收款」 */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t bg-background/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(16,24,40,0.08)] backdrop-blur xl:hidden">
        <div className="flex flex-col">
          <span className="text-xs text-muted-foreground">本次應收</span>
          <strong className="text-lg tabular-nums">{money(changes.due)}</strong>
        </div>
        <span className="text-xs text-muted-foreground">新增 {changes.adds.length} · 取消 {changes.removes.length}</span>
        <Button type="button" className="ml-auto h-11" disabled={cannotSave || saving} onClick={startConfirm}>存檔並收款</Button>
      </div>

      <DeleteHouseholdDialog removal={removal} detail={detail} />
      <ShortcutHelpDialog open={helpOpen} onOpenChange={setHelpOpen} lamps={generalColumns.map((t) => t.name)} />
      <ConfirmSaveDialog open={confirming} onOpenChange={setConfirming} changes={changes} backfill={backfill} receiver={me?.displayName} saving={saving} onSave={save} />
    </>
  )
}
