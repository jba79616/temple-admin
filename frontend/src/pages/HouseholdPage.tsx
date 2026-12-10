import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { CrownIcon, UserPenIcon } from 'lucide-react'
import { toast } from 'sonner'
import { closings as closingsApi, households, lightTypes as lightTypesApi, mailing as mailingApi, members as membersApi, orders as ordersApi } from '@/api'
import type { HouseholdDetail, LightType, OrderView } from '@/api/types'
import Crumbs from '@/components/Crumbs'
import LanternMatrix from '@/components/LanternMatrix'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Toggle } from '@/components/ui/toggle'
import { useAuth } from '@/lib/auth'
import { registrationItems } from '@/lib/registration'
import { money } from '@/lib/roc'
import { useUnsavedGuard } from '@/lib/useUnsavedGuard'
import ChargePanel, { ConfirmSaveDialog } from './household/ChargePanel'
import DeletedMembers from './household/DeletedMembers'
import HouseholdHeader from './household/HouseholdHeader'
import HouseholdOrders from './household/HouseholdOrders'
import NewMemberRow from './household/NewMemberRow'
import SavedBanner from './household/SavedBanner'
import { useBackfill } from './household/useBackfill'
import { useCtrlEnter } from './household/useCtrlEnter'
import { useHouseholdMailing } from './household/useHouseholdMailing'
import { useLanternEdits } from './household/useLanternEdits'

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
  const [showBagua, setShowBagua] = useState(() => window.matchMedia('(min-width: 768px)').matches)
  const [showGeneral, setShowGeneral] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<OrderView | null>(null)
  const [error, setError] = useState('')
  const [todayClosed, setTodayClosed] = useState(false)
  const chargeRef = useRef<HTMLDivElement>(null)
  const edits = useLanternEdits(detail, types)
  const backfill = useBackfill()
  const mailing = useHouseholdMailing(detail, setError)
  const { reset: resetEdits, mergeNewRecords } = edits
  const { setRow: setMailingRow } = mailing

  const load = useCallback(async () => {
    const [d, t, h, today, mail] = await Promise.all([
      households.get(householdId), lightTypesApi.list(true), ordersApi.byHousehold(householdId), closingsApi.status().catch(() => null),
      mailingApi.byHousehold(householdId).catch(() => []),
    ])
    setDetail(d)
    setTypes(t)
    setHistory(h)
    setTodayClosed(today?.closed ?? false)
    setMailingRow(mail[0] ?? null)
    resetEdits(d.records)
  }, [householdId, resetEdits, setMailingRow])

  // 只更新成員與紀錄，保留矩陣上還沒存檔的勾選；新出現的紀錄（例如復原成員今年已安的燈）補標成已安
  const refreshDetail = useCallback(async () => {
    const d = await households.get(householdId)
    setDetail(d)
    mergeNewRecords(d.records)
  }, [householdId, mergeNewRecords])

  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [load])

  const changes = edits.changes

  function toggle(memberId: number, lightTypeId: number) {
    edits.toggle(memberId, lightTypeId)
    setSaved(null)
  }

  function toggleFill(lightTypeId: number) {
    edits.toggleFill(lightTypeId)
    setSaved(null)
  }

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
    if (cannotSave) return
    setConfirming(true)
  }

  useCtrlEnter(() => {
    if (saving) return
    if (confirming) save()
    else startConfirm()
  })

  if (!detail) return <PageLoading error={error} />
  const head = detail.members.find((m) => m.head)

  return (
    <>
      <Page className="pb-28 xl:pb-6">
        <Crumbs items={[{ label: `戶 ${detail.householdNumber} ${head?.name ?? ''}` }]} />

        <HouseholdHeader detail={detail} head={head} mailing={mailing} />

        {saved && <SavedBanner order={saved} />}
        <ErrorAlert>{error}</ErrorAlert>
        {todayClosed && <Alert variant="warning"><AlertDescription>今天已經日結，不能再開單收款；明天再登記，或請管理員處理。</AlertDescription></Alert>}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <Card className="gap-0 py-0">
            <div className="flex flex-col gap-2 border-b px-4 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium">成員 × 燈種</h2>
                <div className="flex flex-wrap gap-1.5">
                  <Toggle variant="outline" size="sm" pressed={showGeneral} onPressedChange={setShowGeneral}>{showGeneral ? '隱藏一般燈' : '顯示一般燈'}</Toggle>
                  <Toggle variant="outline" size="sm" pressed={showBagua} onPressedChange={setShowBagua}>{showBagua ? '隱藏八卦斗' : '顯示八卦斗'}</Toggle>
                  <Toggle variant="outline" size="sm" pressed={showPrice} onPressedChange={setShowPrice}>{showPrice ? '隱藏價格' : '顯示價格'}</Toggle>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge className="bg-primary">藍：已安</Badge><Badge className="bg-success text-white">綠：本次新增</Badge>
                <Badge variant="destructive">紅：本次取消</Badge><Badge variant="warning">黃列：犯太歲</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                點燈種按鈕安燈或取消，改好後按「存檔並收款」。改生辰、地址用旁邊的按鈕。<span className="max-md:hidden">鍵盤：方向鍵在格子間移動、空白鍵切換、Ctrl+Enter 存檔。</span>
              </p>
            </div>
            <LanternMatrix members={detail.members} lightTypes={edits.visibleTypes} cells={edits.cells} onToggle={toggle} showPrice={showPrice} showBagua={showBagua} showGeneral={showGeneral}
              fillAll={{ isOn: edits.fillOn, count: edits.fillCount, onToggle: toggleFill }}
              renderActions={(m) => (
                <>
                  <Button asChild variant="outline" size="sm"><Link to={`/members/${m.id}`}><UserPenIcon />改生辰資料</Link></Button>
                  <Button type="button" variant="outline" size="sm" className={m.head ? 'invisible' : undefined} aria-hidden={m.head || undefined}
                    tabIndex={m.head ? -1 : undefined} onClick={() => setHead(m.id, m.name)}><CrownIcon />設為戶長</Button>
                </>
              )}
              footer={<NewMemberRow onAdd={addMember} onError={setError} />} />
          </Card>

          <div className="xl:sticky xl:top-18">
            <ChargePanel ref={chargeRef} changes={changes} canOverride={isAdmin} onOverride={edits.setOverride} backfill={backfill}
              onConfirm={startConfirm} cannotSave={cannotSave} year={detail.year} />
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
        <Button type="button" className="ml-auto h-11" disabled={cannotSave} onClick={startConfirm}>存檔並收款</Button>
      </div>

      <ConfirmSaveDialog open={confirming} onOpenChange={setConfirming} changes={changes} backfill={backfill} receiver={me?.displayName} saving={saving} onSave={save} />
    </>
  )
}
