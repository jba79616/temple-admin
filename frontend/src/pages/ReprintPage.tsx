import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronDownIcon, ChevronRightIcon, DownloadIcon, PrinterIcon, Undo2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { reprint as reprintApi } from '@/api'
import type { PrintBatch, PrintKind, ReprintFilter, ReprintMode, ReprintSummary, ReprintUnit, Withdrawal } from '@/api/types'
import { ErrorAlert, Page } from '@/components/Page'
import RocDateInput from '@/components/RocDateInput'
import { useConfirm } from '@/components/confirm'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { GENDER_LABELS, GENDER_ORDER, withGender, type CardGender } from '@/lib/baguaCard'
import { useConfig } from '@/lib/config'
import { usePdfDownload } from '@/lib/pdf'
import { batchCountText, batchPrintPath, chantRangeText, filterReady, KIND_HINTS, parseHouseholds, SOURCE_LABELS } from '@/lib/reprint'
import { rocDate, rocDateTime, todayIso } from '@/lib/roc'
import { YearSelect } from './PrintPage'

const MODES: { value: ReprintMode; label: string }[] = [
  { value: 'UNPRINTED', label: '還沒印的' },
  { value: 'REGISTERED', label: '依登記日期重印' },
  { value: 'HOUSEHOLD', label: '依戶號重印' },
]

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

function firstOfMonth(iso: string) {
  return `${iso.slice(0, 8)}01`
}

/**
 * 補印頁：陸續來登記的人，安燈卡、八卦小卡、文疏、疏文、頌經名冊各自記得印過誰，預設列出還沒印的；
 * 也可以用登記日期區間或戶號找人重印（印壞、弄丟）。
 * 勾種類 → 產生補印（每種一批）→ 開列印頁或下載 PDF → 印好了才按「印好了」記成已印；卡紙在列印紀錄按「取消已印標記」。
 */
export default function ReprintPage() {
  const { currentYear, configs } = useConfig()
  const confirm = useConfirm()
  const [year, setYear] = useState(currentYear)
  const [mode, setMode] = useState<ReprintMode>('UNPRINTED')
  const [from, setFrom] = useState(() => firstOfMonth(todayIso()))
  const [to, setTo] = useState(() => todayIso())
  const [householdText, setHouseholdText] = useState('')
  const [summary, setSummary] = useState<ReprintSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [checked, setChecked] = useState<Set<PrintKind>>(new Set())
  const [expanded, setExpanded] = useState<PrintKind | null>(null)
  const [units, setUnits] = useState<Partial<Record<PrintKind, ReprintUnit[] | 'error'>>>({})
  const [excluded, setExcluded] = useState<Partial<Record<PrintKind, Set<string>>>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [withdrawPick, setWithdrawPick] = useState<Set<string>>(new Set())
  const pdf = usePdfDownload(setError)
  const prayerMonth = configs.find((c) => c.key === 'prayer_month')?.value ?? ''

  useEffect(() => setYear(currentYear), [currentYear])

  const households = parseHouseholds(householdText)
  const filter: ReprintFilter = useMemo(() => (
    mode === 'REGISTERED' ? { mode, from, to } : mode === 'HOUSEHOLD' ? { mode, households: households ?? [] } : { mode }
  ), [mode, from, to, households?.join(',')])
  const ready = filterReady(filter)
  const filterKey = JSON.stringify(filter)

  useEffect(() => {
    if (!ready) {
      setSummary(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')
    const timer = setTimeout(() => {
      reprintApi.summary(year, filter)
        .then((s) => {
          if (cancelled) return
          setSummary(s)
          // 已經有待印的批就不預先勾，免得再按一次產生重複的批
          const waiting = new Set(s.batches.filter((b) => b.status === 'PENDING').map((b) => b.kind))
          setChecked(new Set(s.kinds.filter((k) => k.matched > 0 && (filter.mode !== 'UNPRINTED' || k.unprinted > 0) && !waiting.has(k.kind)).map((k) => k.kind)))
        })
        .catch((e) => !cancelled && setError(errorText(e, '讀取補印資料失敗')))
        .finally(() => !cancelled && setLoading(false))
    }, filter.mode === 'HOUSEHOLD' ? 300 : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [year, filterKey, ready, reload])

  // 條件一換，名單與剔除的人就作廢
  useEffect(() => {
    setUnits({})
    setExcluded({})
    setExpanded(null)
  }, [year, filterKey])

  const loadUnits = useCallback((kind: PrintKind) => {
    reprintApi.units(year, kind, filter)
      .then((list) => setUnits((cur) => ({ ...cur, [kind]: list })))
      .catch((e) => {
        setUnits((cur) => ({ ...cur, [kind]: 'error' }))
        setError(errorText(e, '讀取名單失敗'))
      })
  }, [year, filter])

  function toggleExpanded(kind: PrintKind) {
    const next = expanded === kind ? null : kind
    setExpanded(next)
    if (next && !units[next]) loadUnits(next)
  }

  const refresh = () => {
    setUnits({})
    setExcluded({})
    setReload((n) => n + 1)
  }

  const selectedCount = (kind: PrintKind) => {
    const k = summary?.kinds.find((x) => x.kind === kind)
    return k ? k.matched - (excluded[kind]?.size ?? 0) : 0
  }
  const toCreate = [...checked].filter((k) => selectedCount(k) > 0)

  async function create() {
    if (!summary || toCreate.length === 0) return
    setBusy('create')
    setError('')
    try {
      const excludedKeys = Object.fromEntries(Object.entries(excluded).map(([k, v]) => [k, [...(v ?? [])]]))
      const created = await reprintApi.create(year, toCreate, filter, excludedKeys)
      toast.success(`產生了 ${created.length} 批，請到下面「待印」開列印頁或下載 PDF，印好再按「印好了」`)
      refresh()
    } catch (e) {
      setError(errorText(e, '產生補印失敗'))
    } finally {
      setBusy(null)
    }
  }

  async function act(key: string, run: () => Promise<unknown>, done: string) {
    setBusy(key)
    setError('')
    try {
      await run()
      toast.success(done)
      refresh()
    } catch (e) {
      setError(errorText(e, '操作失敗'))
    } finally {
      setBusy(null)
    }
  }

  async function markPrinted(b: PrintBatch) {
    const ok = await confirm({
      title: `${b.kindLabel} 這批 ${b.count} ${b.unit}都印好了嗎？`,
      description: b.kind === 'CHANT' && b.chantFrom !== null
        ? `名冊會記下 ${chantRangeText(b)}，下次補印從第 ${b.chantTo! + 1} 號接著編。`
        : '標記後這些人就不會再出現在「還沒印的」。卡紙或印壞可以在列印紀錄取消。',
      confirmText: '印好了',
    })
    if (ok) await act(`printed-${b.id}`, () => reprintApi.printed(b.id), `已記下${b.kindLabel}這批印好了`)
  }

  async function discard(b: PrintBatch) {
    const ok = await confirm({ title: `放棄這批${b.kindLabel}？`, description: '還沒算印過，放棄後這些人照舊算還沒印。', confirmText: '放棄', destructive: true })
    if (ok) await act(`discard-${b.id}`, () => reprintApi.discard(b.id), '已放棄這批')
  }

  async function undo(b: PrintBatch) {
    const ok = await confirm({
      title: `取消${b.kindLabel}這批的已印標記？`,
      description: `卡紙、印壞要重印時用：這批 ${b.newCount} ${b.unit}會回到「還沒印的」${b.kind === 'CHANT' && b.chantFrom !== null ? `，名冊的 ${chantRangeText(b)} 會空出來重新編` : ''}。`,
      confirmText: '取消已印標記',
      destructive: true,
    })
    if (ok) await act(`undo-${b.id}`, () => reprintApi.undo(b.id), '已取消已印標記')
  }

  async function markAll(kind: PrintKind, label: string, unprinted: number, unit: string) {
    const chant = kind === 'CHANT'
    const ok = await confirm({
      title: chant ? '整份頌經名冊已經印好了？' : `${label}還沒印的 ${unprinted} ${unit}都已經印好了？`,
      description: chant
        ? '照整年名冊現在的順序從 1 號重新記下每個人的序號（原本記的號作廢），之後補印從最後一號接著編。只有剛在列印首頁印完整份名冊、中間沒有人再來登記時才按。'
        : '在列印首頁整年印過、但沒在這裡記的時候用：把它們都標成已印，不用再印一次。',
      confirmText: chant ? '記下整份名冊' : '全部標成已印',
    })
    if (ok) await act(`all-${kind}`, () => reprintApi.markAll(year, kind), chant ? '已記下整份名冊的序號' : `已把${label}標成已印`)
  }

  const withdrawals = summary?.withdrawals ?? []
  const withdrawKey = (w: Withdrawal) => `${w.kind}:${w.itemIds.join(',')}`
  async function markWithdrawn() {
    const items = withdrawals.filter((w) => withdrawPick.has(withdrawKey(w))).flatMap((w) => w.itemIds)
    if (items.length === 0) return
    await act('withdraw', () => reprintApi.withdrawn(items), '已記下抽掉了')
    setWithdrawPick(new Set())
  }

  function open(b: PrintBatch, gender?: CardGender) {
    window.open(withGender(batchPrintPath(b, prayerMonth), gender), '_blank', 'noopener')
  }

  function download(b: PrintBatch, gender?: CardGender) {
    setError('')
    return pdf.download(withGender(batchPrintPath(b, prayerMonth), gender))
  }

  const pending = summary?.batches.filter((b) => b.status === 'PENDING') ?? []
  const history = summary?.batches.filter((b) => b.status !== 'PENDING') ?? []
  const chantNext = summary?.chantSheets.filter((s) => s.lastNumber > 0).map((s) => `${s.title}到第 ${s.lastNumber} 號`).join('、')

  return (
    <Page width="narrow" title="補印"
      description="陸續來登記的人，各種單子只印還沒印過的；也可以用登記日期或戶號找人重印。印好了才按「印好了」，卡紙、印壞到下面列印紀錄取消已印標記。"
      actions={<Button variant="outline" asChild><Link to="/print">回列印首頁</Link></Button>}>
      <ErrorAlert>{error}</ErrorAlert>

      <Card size="sm">
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <YearSelect id="reprint-year" years={[currentYear, currentYear - 1, currentYear - 2]} value={year} onChange={setYear} />
            <Field className="w-auto gap-1.5">
              <FieldLabel className="text-xs text-muted-foreground" id="reprint-mode-label">找人</FieldLabel>
              <RadioGroup aria-labelledby="reprint-mode-label" value={mode} onValueChange={(v) => setMode(v as ReprintMode)} className="flex h-9 flex-wrap items-center gap-4">
                {MODES.map((m) => (
                  <div key={m.value} className="flex items-center gap-2">
                    <RadioGroupItem id={`reprint-mode-${m.value}`} value={m.value} />
                    <Label htmlFor={`reprint-mode-${m.value}`} className="font-normal">{m.label}</Label>
                  </div>
                ))}
              </RadioGroup>
            </Field>
          </div>
          {mode === 'REGISTERED' && (
            <div className="flex flex-wrap items-start gap-3">
              <div className="w-44"><RocDateInput id="reprint-from" label="登記日期從" value={from} onChange={setFrom} max={todayIso()} /></div>
              <div className="w-44"><RocDateInput id="reprint-to" label="到" value={to} onChange={setTo} max={todayIso()} /></div>
              {from > to && <p className="self-end pb-2 text-sm text-destructive">起日不能晚於迄日</p>}
            </div>
          )}
          {mode === 'HOUSEHOLD' && (
            <Field className="w-auto gap-1.5">
              <FieldLabel htmlFor="reprint-households" className="text-xs text-muted-foreground">戶號（好幾戶用逗號或空白隔開）</FieldLabel>
              <Input id="reprint-households" className="w-72" inputMode="numeric" value={householdText} onChange={(e) => setHouseholdText(e.target.value)} placeholder="例如 12, 15" />
              {householdText.trim() !== '' && !households && <p className="text-sm text-destructive">戶號要是正整數</p>}
            </Field>
          )}
          <p className="text-sm text-muted-foreground">
            {mode === 'UNPRINTED' && '列出每種單子還沒印過的人：新登記、改單新加、掃描匯入建的燈都算。'}
            {mode === 'REGISTERED' && '依燈的登記日期（單據上的登記日）找人，印過的也列出來，給印壞、弄丟的重印；還沒印過的一起印時會記成已印。'}
            {mode === 'HOUSEHOLD' && '這幾戶該年有效的燈，印過的也列出來；還沒印過的一起印時會記成已印。'}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">要印哪幾種{summary ? `（民國 ${summary.rocYear} 年）` : ''}</CardTitle>
          <CardDescription>勾要印的種類，按「名單」可以看人、取消勾選不印的人。頌經名冊接續原名冊的序號{chantNext ? `：目前${chantNext}` : ''}。</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!ready && <p className="text-sm text-muted-foreground">{mode === 'HOUSEHOLD' ? '請輸入戶號' : '請選登記日期起訖'}</p>}
          {ready && !summary && <p className="flex items-center gap-2 text-sm text-muted-foreground">{loading && <Spinner />}載入中…</p>}
          {ready && summary && (
            <Table aria-busy={loading}>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10"><span className="sr-only">要印</span></TableHead>
                  <TableHead>單子</TableHead>
                  <TableHead className="text-right">{mode === 'UNPRINTED' ? '還沒印' : '找到（其中還沒印）'}</TableHead>
                  <TableHead className="w-24">名單</TableHead>
                  <TableHead className="w-40 text-right"><span className="sr-only">其他</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.kinds.map((k) => {
                  const excludedCount = excluded[k.kind]?.size ?? 0
                  const list = units[k.kind]
                  return (
                    <Fragment key={k.kind}>
                      <TableRow data-kind={k.kind}>
                        <TableCell>
                          <Checkbox id={`kind-${k.kind}`} aria-label={`印${k.label}`} disabled={k.matched === 0} checked={checked.has(k.kind)}
                            onCheckedChange={(c) => setChecked((cur) => {
                              const next = new Set(cur)
                              if (c === true) next.add(k.kind)
                              else next.delete(k.kind)
                              return next
                            })} />
                        </TableCell>
                        <TableCell>
                          <label htmlFor={`kind-${k.kind}`} className="font-medium">{k.label}</label>
                          <div className="text-xs text-muted-foreground">{KIND_HINTS[k.kind]}</div>
                          {pending.some((b) => b.kind === k.kind) && (
                            <Badge variant="warning" className="mt-1">已有待印的批 {pending.filter((b) => b.kind === k.kind).map((b) => `#${b.id}`).join('、')}</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {mode === 'UNPRINTED' ? `${k.unprinted} ${k.unit}` : `${k.matched} ${k.unit}（${k.unprinted}）`}
                          {excludedCount > 0 && <div className="text-xs text-muted-foreground">剔除 {excludedCount}</div>}
                        </TableCell>
                        <TableCell>
                          <Button type="button" size="sm" variant="ghost" disabled={k.matched === 0} aria-expanded={expanded === k.kind}
                            aria-controls={`units-${k.kind}`} onClick={() => toggleExpanded(k.kind)}>
                            {expanded === k.kind ? <ChevronDownIcon /> : <ChevronRightIcon />}名單
                          </Button>
                        </TableCell>
                        <TableCell className="text-right">
                          {mode === 'UNPRINTED' && (k.kind === 'CHANT' || k.unprinted > 0) && (
                            <Button type="button" size="sm" variant="outline" disabled={busy !== null}
                              onClick={() => markAll(k.kind, k.label, k.unprinted, k.unit)}>
                              {k.kind === 'CHANT' ? '整份名冊已印好…' : '全部標成已印…'}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                      {expanded === k.kind && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={5} id={`units-${k.kind}`} className="bg-muted/40 p-0">
                            <UnitList kind={k.kind} list={list} excluded={excluded[k.kind] ?? new Set()}
                              onExcluded={(next) => setExcluded((cur) => ({ ...cur, [k.kind]: next }))} />
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  )
                })}
              </TableBody>
            </Table>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={!summary || toCreate.length === 0 || busy !== null} onClick={create}>
              {busy === 'create' ? <Spinner /> : <PrinterIcon />}產生補印{toCreate.length ? `（${toCreate.length} 種）` : ''}
            </Button>
            <span className="text-sm text-muted-foreground">
              每種各產生一批，還不算印過；印好了在「待印」按「印好了」才記下來。
            </span>
          </div>
        </CardContent>
      </Card>

      {pending.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">待印</CardTitle>
            <CardDescription>開列印頁或下載 PDF 印出來，確定都印好了再按「印好了」。{pending.some((b) => b.kind === 'BAGUA_CARD') && '八卦小卡男女用不同顏色的紙，男、女各印一份（有性別未填的另印一份），都印好再按。'}{pdf.busy && (pdf.notice ?? '伺服器轉檔中，請稍候…')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>批</TableHead>
                  <TableHead>單子</TableHead>
                  <TableHead>範圍</TableHead>
                  <TableHead className="text-right">張數</TableHead>
                  <TableHead className="text-right"><span className="sr-only">動作</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map((b) => (
                  <TableRow key={b.id} data-batch={b.id}>
                    <TableCell className="tabular-nums">#{b.id}</TableCell>
                    <TableCell className="font-medium">{b.kindLabel}</TableCell>
                    <TableCell>
                      {b.description}
                      {b.kind === 'CHANT' && b.chantFrom !== null && <div className="text-xs text-muted-foreground">新編 {chantRangeText(b)}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{batchCountText(b)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-2">
                        {b.kind === 'BAGUA_CARD' ? (
                          <>
                            <GenderMenu label="列印頁" icon={<PrinterIcon />} onPick={(g) => open(b, g)} />
                            <GenderMenu label="PDF" icon={<DownloadIcon />} disabled={pdf.busy} onPick={(g) => download(b, g)} />
                          </>
                        ) : (
                          <>
                            <Button type="button" size="sm" variant="outline" onClick={() => open(b)}><PrinterIcon />列印頁</Button>
                            <Button type="button" size="sm" variant="outline" disabled={pdf.busy} onClick={() => download(b)}><DownloadIcon />PDF</Button>
                          </>
                        )}
                        <Button type="button" size="sm" disabled={busy !== null} onClick={() => markPrinted(b)}>印好了</Button>
                        <Button type="button" size="sm" variant="ghost" disabled={busy !== null} onClick={() => discard(b)}>放棄</Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {withdrawals.length > 0 && (
        <Alert variant="warning">
          <AlertTitle>燈取消了，但單子已經印過：請抽掉（{withdrawals.length}）</AlertTitle>
          <AlertDescription className="flex w-full flex-col gap-3 text-warning-foreground">
            <p>作廢、改單或成員刪除以後，這些已經印好的單子用不到了。抽掉（名冊劃掉那一號）後勾起來按「已抽掉」。</p>
            <Table className="bg-background">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox aria-label="全選" checked={withdrawPick.size === withdrawals.length ? true : withdrawPick.size ? 'indeterminate' : false}
                      onCheckedChange={(c) => setWithdrawPick(c === true ? new Set(withdrawals.map(withdrawKey)) : new Set())} />
                  </TableHead>
                  <TableHead>單子</TableHead>
                  <TableHead>戶號</TableHead>
                  <TableHead>姓名</TableHead>
                  <TableHead>燈</TableHead>
                  <TableHead>序號</TableHead>
                  <TableHead>原因</TableHead>
                  <TableHead>印的時間</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {withdrawals.map((w) => {
                  const key = withdrawKey(w)
                  return (
                    <TableRow key={key}>
                      <TableCell>
                        <Checkbox aria-label={`${w.kindLabel} ${w.name} 已抽掉`} checked={withdrawPick.has(key)}
                          onCheckedChange={(c) => setWithdrawPick((cur) => {
                            const next = new Set(cur)
                            if (c === true) next.add(key)
                            else next.delete(key)
                            return next
                          })} />
                      </TableCell>
                      <TableCell>{w.kindLabel}</TableCell>
                      <TableCell className="tabular-nums">{w.householdNumber}</TableCell>
                      <TableCell>{w.name}</TableCell>
                      <TableCell>{w.light}</TableCell>
                      <TableCell className="tabular-nums">{w.chantNumber ?? ''}</TableCell>
                      <TableCell>{w.reason}</TableCell>
                      <TableCell className="tabular-nums">{rocDateTime(w.printedAt)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            <div><Button type="button" size="sm" variant="outline" disabled={withdrawPick.size === 0 || busy !== null} onClick={markWithdrawn}>已抽掉（{withdrawPick.size}）</Button></div>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">列印紀錄</CardTitle>
          <CardDescription>這一年最近的列印紀錄。卡紙、印壞要重印：按「取消已印標記」讓這批回到還沒印，或按「重印」照同一批再印一次（不另外記）。</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? <p className="text-sm text-muted-foreground">{summary ? '還沒有列印紀錄' : ''}</p> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>批</TableHead>
                  <TableHead>印好的時間</TableHead>
                  <TableHead>單子</TableHead>
                  <TableHead>來源</TableHead>
                  <TableHead className="text-right">張數</TableHead>
                  <TableHead>狀態</TableHead>
                  <TableHead className="text-right"><span className="sr-only">動作</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((b) => (
                  <TableRow key={b.id} data-batch={b.id}>
                    <TableCell className="tabular-nums">#{b.id}</TableCell>
                    <TableCell className="tabular-nums">{rocDateTime(b.printedAt)}{b.printedBy && <div className="text-xs text-muted-foreground">{b.printedBy}</div>}</TableCell>
                    <TableCell className="font-medium">{b.kindLabel}</TableCell>
                    <TableCell>
                      {SOURCE_LABELS[b.source]}
                      <div className="text-xs text-muted-foreground">{b.description}{b.kind === 'CHANT' && b.chantFrom !== null ? ` · ${chantRangeText(b)}` : ''}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{batchCountText(b)}</TableCell>
                    <TableCell>
                      {b.status === 'PRINTED' ? <Badge variant="success">已印</Badge> : <Badge variant="outline">已取消 {rocDate(b.undoneAt)}</Badge>}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-2">
                        {b.source === 'REPRINT' && (b.kind === 'BAGUA_CARD'
                          ? <GenderMenu label="重印" icon={<PrinterIcon />} variant="ghost" onPick={(g) => open(b, g)} />
                          : <Button type="button" size="sm" variant="ghost" onClick={() => open(b)}><PrinterIcon />重印</Button>)}
                        {b.status === 'PRINTED' && (b.undoBlocked ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span tabIndex={0}><Button type="button" size="sm" variant="ghost" disabled><Undo2Icon />取消已印標記</Button></span>
                            </TooltipTrigger>
                            <TooltipContent>{b.undoBlocked}</TooltipContent>
                          </Tooltip>
                        ) : (
                          <Button type="button" size="sm" variant="ghost" disabled={busy !== null} onClick={() => undo(b)}><Undo2Icon />取消已印標記</Button>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </Page>
  )
}

/** 展開的名單：勾掉的人不印（剔除）。 */
function UnitList({ kind, list, excluded, onExcluded }: {
  kind: PrintKind; list: ReprintUnit[] | 'error' | undefined; excluded: Set<string>; onExcluded: (next: Set<string>) => void
}) {
  if (list === undefined) return <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Spinner />載入名單…</p>
  if (list === 'error') return <p className="p-4 text-sm text-destructive">讀不到名單</p>
  const chant = kind === 'CHANT'
  const allOn = excluded.size === 0
  return (
    <div className="max-h-96 overflow-auto">
      <Table>
        <TableHeader className="sticky top-0 bg-muted">
          <TableRow>
            <TableHead className="w-10">
              <Checkbox aria-label="全部要印" checked={allOn ? true : excluded.size === list.length ? false : 'indeterminate'}
                onCheckedChange={(c) => onExcluded(c === true ? new Set() : new Set(list.map((u) => u.key)))} />
            </TableHead>
            <TableHead>戶號</TableHead>
            <TableHead>姓名</TableHead>
            <TableHead>{kind === 'NAME_LIST' || chant ? '份' : '燈'}</TableHead>
            <TableHead>登記日期</TableHead>
            <TableHead>已印</TableHead>
            {chant && <TableHead>序號</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((u) => (
            <TableRow key={u.key} data-unit={u.key}>
              <TableCell>
                <Checkbox aria-label={`印 ${u.name} ${u.light}`} checked={!excluded.has(u.key)}
                  onCheckedChange={(c) => {
                    const next = new Set(excluded)
                    if (c === true) next.delete(u.key)
                    else next.add(u.key)
                    onExcluded(next)
                  }} />
              </TableCell>
              <TableCell className="tabular-nums">{u.householdNumber}</TableCell>
              <TableCell>{u.name}</TableCell>
              <TableCell>{u.light}</TableCell>
              <TableCell className="tabular-nums">{rocDate(u.registeredOn)}</TableCell>
              <TableCell className="tabular-nums">{u.printedAt ? rocDateTime(u.printedAt) : <span className="text-muted-foreground">還沒印</span>}</TableCell>
              {chant && <TableCell className="tabular-nums">{u.chantNumber ?? (u.printedAt ? '（未記）' : '新編')}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/** 八卦小卡男女用不同顏色的紙：列印頁、PDF 先選男、女或性別未填，各印一份；整批都印好了才按「印好了」。 */
function GenderMenu({ label, icon, variant = 'outline', disabled, onPick }: {
  label: string
  icon: ReactNode
  variant?: 'outline' | 'ghost'
  disabled?: boolean
  onPick: (gender: CardGender) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant={variant} disabled={disabled}>{icon}{label}<ChevronDownIcon /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs text-muted-foreground">男女分開印</DropdownMenuLabel>
        {GENDER_ORDER.map((g) => (
          <Fragment key={g}>
            {g === 'NONE' && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={() => onPick(g)}>{GENDER_LABELS[g]}</DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
