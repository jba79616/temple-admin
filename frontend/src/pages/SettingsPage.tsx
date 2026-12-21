import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { toast } from 'sonner'
import { admin as adminApi, configs as api } from '@/api'
import type { ConfigView, RebuildReport, TaisuiView } from '@/api/types'
import { useConfirm } from '@/components/confirm'
import { ErrorAlert, Page } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import OffsetInput, { OFFSET_HINT } from '@/components/OffsetInput'
import { useAuth } from '@/lib/auth'
import { useConfig } from '@/lib/config'
import { EDGE_HINT, EDGE_KEY, EDGE_MIN, edgeFromConfig, OFFSET_KEYS, offsetFromConfig, offsetText, parseEdge, parseOffset } from '@/lib/labelOffset'
import { ganzhiOfYear, rocYear } from '@/lib/roc'
import { lunarMonthText } from '@/lib/wenshu'

const RELATIONS = ['值', '沖', '刑', '害', '破']
const LABELS: Record<string, string> = {
  current_year: '目前安燈年度', temple_name: '寺廟名稱（列印用）', temple_address: '寺廟地址', taisui_relations: '犯太歲的關係', prayer_month: '祈福文月份',
  label_offset_y: '帖子標籤上下位移', label_offset_x: '帖子標籤左右位移', label_edge_margin: '帖子標籤邊緣安全距離',
  scan_retention_days: '掃描檔保留天數',
}
/** 兩個位移與邊緣安全距離合成一欄「帖子標籤位置微調」，畫在先出現的那個 key（設定照 key 排序）的位置 */
const OFFSET_FIELD_LABEL = '帖子標籤位置微調'


/** 年度設定的範圍跟後端一致（西元 1990–2100），畫面上用民國。 */
const MIN_YEAR = 1990
const MAX_YEAR = 2100

/** 祈福文月份照列印的寫法存：印的是「{值} 月」，農曆一月寫「正」，跟今涓、生庚的月份一致。 */
export const PRAYER_MONTHS = Array.from({ length: 12 }, (_, i) => lunarMonthText(i + 1))

/** 儲存按鈕不縮、不換行，各欄位一樣寬；旁邊的輸入框吃剩下的寬度。 */
const SAVE = 'shrink-0 whitespace-nowrap min-w-16'

/** 說明來自 system_configs.description，常跟標題重複；完全相同就不顯示，以標題開頭就只顯示多出來的部分（例如「（選填）」）。 */
export function descriptionHint(label: string, description: string | null): string {
  const d = (description ?? '').trim()
  if (!d || d === label) return ''
  return d.startsWith(label) ? d.slice(label.length).trim() : d
}

function FieldLabel_({ config }: { config: ConfigView }) {
  const label = LABELS[config.key] ?? config.key
  // 目前年度的說明寫著「（西元）」，畫面已改用民國，不顯示。
  const hint = config.key === 'current_year' ? '' : descriptionHint(label, config.description)
  return <>{label}{hint && <span className="font-normal text-muted-foreground">{hint}</span>}</>
}

const isOffset = (key: string) => key === OFFSET_KEYS.y || key === OFFSET_KEYS.x || key === EDGE_KEY
type LabelField = 'y' | 'edge' | 'x'
const LABEL_FIELD_KEYS: Record<LabelField, string> = { ...OFFSET_KEYS, edge: EDGE_KEY }
const LABEL_FIELD_PARSE: Record<LabelField, (text: string) => number> = { y: parseOffset, x: parseOffset, edge: parseEdge }
const LABEL_FIELD_SAVED: Record<LabelField, (value: string | undefined) => number> = { y: offsetFromConfig, x: offsetFromConfig, edge: edgeFromConfig }

const yearText = (year: number) => `民國 ${rocYear(year)} 年（${ganzhiOfYear(year)}）`

export function yearChangeConfirmText(from: number, to: number): string {
  return `確定把目前年度從${yearText(from)}改成${yearText(to)}？\n\n` +
    `改了之後：櫃台安燈會自動帶入民國 ${rocYear(to)} 年，新年度的勾選一開始全空；列印預設年度與「今年犯太歲」也跟著換成民國 ${rocYear(to)} 年。\n` +
    `民國 ${rocYear(from)} 年與更早的紀錄完整保留，不會被刪，之後也能改回來。`
}

/** 民國年欄位打的字換成西元；不是 1–3 位數字就是 NaN。 */
export function yearFromRoc(text: string): number {
  return /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) + 1911 : NaN
}

/**
 * 目前年度：一個民國年數字欄，旁邊即時顯示「年 丁未（西元 2027）」。鍵盤上下鍵加減一年（自己處理，各瀏覽器一致），
 * 也可以直接打數字；原生的小上下箭頭留給滑鼠點。按「儲存」才改，存前二次確認。
 */
function YearSetting({ saved, isAdmin, onSave }: { saved: number; isAdmin: boolean; onSave: (year: number) => void }) {
  const [text, setText] = useState(String(rocYear(saved)))
  useEffect(() => setText(String(rocYear(saved))), [saved])

  const year = yearFromRoc(text)
  const valid = year >= MIN_YEAR && year <= MAX_YEAR

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const next = (valid ? year : saved) + (e.key === 'ArrowUp' ? 1 : -1)
    setText(String(rocYear(Math.min(MAX_YEAR, Math.max(MIN_YEAR, next)))))
  }

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-xl font-bold" data-testid="year-current">民國 {rocYear(saved)} 年 {ganzhiOfYear(saved)}</span>
        <span className="text-sm text-muted-foreground">（西元 {saved}）</span>
      </div>
      {isAdmin && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-2">
              民國
              <Input id="cfg-current_year" className="w-24 text-center tabular-nums" type="number" min={rocYear(MIN_YEAR)} max={rocYear(MAX_YEAR)} step={1}
                aria-label="民國年" aria-describedby="cfg-current_year-text" aria-invalid={!valid} value={text}
                onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))} onKeyDown={onKeyDown} />
              <span id="cfg-current_year-text" data-testid="year-text" className="whitespace-nowrap">
                {valid ? <>年 {ganzhiOfYear(year)}<span className="text-muted-foreground">（西元 {year}）</span></> : '年'}
              </span>
            </span>
            <Button type="button" variant="outline" className={SAVE} onClick={() => onSave(year)} disabled={!valid || year === saved}>儲存</Button>
          </div>
          {!valid && <FieldError>請輸入民國年（{rocYear(MIN_YEAR)} 到 {rocYear(MAX_YEAR)}）</FieldError>}
          {valid && year !== saved && <FieldDescription data-testid="year-pending">要改成 民國 {rocYear(year)} 年 {ganzhiOfYear(year)}<span className="text-muted-foreground">（西元 {year}）</span>，按「儲存」後會再確認一次。</FieldDescription>}
        </>
      )}
    </>
  )
}

/**
 * 帖子標籤位置微調：上下位移、邊緣安全距離、左右位移三個 mm 數字欄（跟帖子標籤列印頁工具列同一個元件），按「儲存」才存。
 * 只有 ADMIN 能改；所有電腦與伺服器轉 PDF 共用。
 */
function LabelOffsetSetting({ draft, saved, isAdmin, onChange, onSave }: {
  draft: Record<LabelField, string>; saved: Record<LabelField, number>; isAdmin: boolean
  onChange: (field: LabelField, text: string) => void; onSave: () => void
}) {
  const y = parseOffset(draft.y)
  const x = parseOffset(draft.x)
  const edge = parseEdge(draft.edge)
  const offsetValid = !Number.isNaN(y) && !Number.isNaN(x)
  const valid = offsetValid && !Number.isNaN(edge)
  const changed = valid && (y !== saved.y || x !== saved.x || edge !== saved.edge)
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-2 whitespace-nowrap">
          上下位移
          <OffsetInput id="cfg-label_offset_y" label="上下位移（公釐，正數往下）" value={draft.y} fallback={saved.y} disabled={!isAdmin} onChange={(v) => onChange('y', v)} />
          mm<span className="text-muted-foreground">（正數往下）</span>
        </span>
        <span className="flex items-center gap-2 whitespace-nowrap">
          邊緣安全距離
          <OffsetInput id="cfg-label_edge_margin" label="邊緣安全距離（公釐，第一排與最後一排的內容離紙邊至少這麼遠）" value={draft.edge} fallback={saved.edge} min={EDGE_MIN} parse={parseEdge}
            disabled={!isAdmin} onChange={(v) => onChange('edge', v)} />
          mm
        </span>
        <span className="flex items-center gap-2 whitespace-nowrap">
          左右位移
          <OffsetInput id="cfg-label_offset_x" label="左右位移（公釐，正數往右）" value={draft.x} fallback={saved.x} disabled={!isAdmin} onChange={(v) => onChange('x', v)} />
          mm<span className="text-muted-foreground">（正數往右）</span>
        </span>
        {isAdmin && <Button type="button" variant="outline" className={SAVE} onClick={onSave} disabled={!changed}>儲存</Button>}
      </div>
      {!offsetValid && <FieldError>{OFFSET_HINT}</FieldError>}
      {Number.isNaN(edge) && <FieldError>{EDGE_HINT}</FieldError>}
      <FieldDescription>
        {'整頁標籤一起平移，每格大小不變；所有電腦與下載的 PDF 都套用。要填多少，用「列印 → 帖子標籤」的「印校正頁」對光量；標籤列印頁的工具列上也能直接改。'}
        {'邊緣安全距離只移第一排（往下）和最後一排（往上），讓內容離紙張上下緣至少這麼遠，避開印表機印不到的邊；其他排不動。'}
      </FieldDescription>
    </>
  )
}

function PrayerMonthSetting({ value, saved, isAdmin, onChange, onSave }: { value: string; saved: string; isAdmin: boolean; onChange: (v: string) => void; onSave: () => void }) {
  const unknown = saved !== '' && !PRAYER_MONTHS.includes(saved)
  const options = unknown ? [saved, ...PRAYER_MONTHS] : PRAYER_MONTHS
  return (
    <>
      <div className="flex items-center gap-2">
        <Select disabled={!isAdmin} value={value} onValueChange={onChange}>
          <SelectTrigger id="cfg-prayer_month" className="w-60"><SelectValue placeholder="（未設定）" /></SelectTrigger>
          <SelectContent>
            {options.map((m) => <SelectItem key={m} value={m}>{m}月{m === saved && unknown ? '（不在選項裡）' : ''}</SelectItem>)}
          </SelectContent>
        </Select>
        {isAdmin && <Button type="button" variant="outline" className={SAVE} onClick={onSave} disabled={value === saved || value === ''}>儲存</Button>}
      </div>
      {unknown && <FieldError data-testid="month-unknown">目前存的是「{saved}」，不在正月到十二月的選項裡，列印會照原樣印成「{saved} 月」。請選一個月份後儲存。</FieldError>}
    </>
  )
}

export default function SettingsPage() {
  const { me } = useAuth()
  const isAdmin = me?.role === 'ADMIN'
  const { configs, reload } = useConfig()
  const confirm = useConfirm()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [taisui, setTaisui] = useState<TaisuiView | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [report, setReport] = useState<RebuildReport | null>(null)
  const serverValues = useRef<Record<string, string>>({})

  const taisuiInputs = configs.filter((c) => c.key === 'current_year' || c.key === 'taisui_relations').map((c) => c.value).join('|')

  useEffect(() => {
    const previous = serverValues.current
    serverValues.current = Object.fromEntries(configs.map((c) => [c.key, c.value]))
    setDraft((prev) => {
      const next = { ...prev }
      configs.forEach((c) => {
        const untouched = !(c.key in next) || next[c.key] === previous[c.key]
        if (untouched) next[c.key] = c.value
      })
      return next
    })
  }, [configs])

  useEffect(() => {
    api.taisui().then(setTaisui).catch(() => setTaisui(null))
  }, [taisuiInputs])

  async function save(key: string, value = draft[key]) {
    setError('')
    setMessage('')
    if (key === 'current_year' && !(await confirm({ title: '確定要改目前年度？', description: yearChangeConfirmText(Number(serverValues.current.current_year), Number(value)), confirmText: '改年度' }))) return
    try {
      const updated = await api.update(key, value)
      setDraft((prev) => ({ ...prev, [key]: updated.value }))
      await reload()
      setMessage(`${LABELS[key] ?? key} 已更新`)
      toast.success(`${LABELS[key] ?? key} 已更新`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '儲存失敗')
    }
  }

  /** 兩個位移一起存，只送有改的那個 */
  async function saveOffsets() {
    setError('')
    setMessage('')
    try {
      for (const field of ['y', 'edge', 'x'] as const) {
        const key = LABEL_FIELD_KEYS[field]
        // 還沒有這筆設定（後端沒跑到 V14）就不送
        if (!(key in serverValues.current)) continue
        const value = LABEL_FIELD_PARSE[field](draft[key] ?? '')
        if (value === LABEL_FIELD_SAVED[field](serverValues.current[key])) continue
        const updated = await api.update(key, offsetText(value))
        setDraft((prev) => ({ ...prev, [key]: updated.value }))
      }
      await reload()
      setMessage(`${OFFSET_FIELD_LABEL} 已更新`)
      toast.success(`${OFFSET_FIELD_LABEL} 已更新`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '儲存失敗')
    }
  }

  function toggleRelation(r: string) {
    const current = (draft.taisui_relations ?? '').split(/[,，\s]+/).filter(Boolean)
    const next = current.includes(r) ? current.filter((x) => x !== r) : [...current, r]
    setDraft({ ...draft, taisui_relations: RELATIONS.filter((x) => next.includes(x)).join(',') })
  }

  async function rebuild(fix: boolean) {
    setError('')
    try {
      setReport(await adminApi.rebuild(fix))
    } catch (e) {
      setError(e instanceof Error ? e.message : '核對失敗')
    }
  }

  return (
    <Page width="narrow" title="設定" description="目前年度、寺廟名稱與地址、太歲規則、祈福文月份、帖子標籤位置">
      <ErrorAlert>{error}</ErrorAlert>
      <Card>
        <CardContent className="flex flex-col gap-5">
          {configs.map((c, i) => isOffset(c.key) && configs.findIndex((o) => isOffset(o.key)) !== i ? null : (
            <div key={c.key} className="flex flex-col gap-5">
              {i > 0 && <Separator />}
              <Field className="gap-2">
                {isOffset(c.key)
                  ? <FieldLabel htmlFor="cfg-label_offset_y" className="gap-2">{OFFSET_FIELD_LABEL}</FieldLabel>
                  : <FieldLabel htmlFor={`cfg-${c.key}`} className="gap-2"><FieldLabel_ config={c} /></FieldLabel>}
                {isOffset(c.key) ? (
                  <LabelOffsetSetting isAdmin={isAdmin}
                    draft={{ y: draft[OFFSET_KEYS.y] ?? '0', x: draft[OFFSET_KEYS.x] ?? '0', edge: draft[EDGE_KEY] ?? offsetText(edgeFromConfig(undefined)) }}
                    saved={{ y: LABEL_FIELD_SAVED.y(serverValues.current[OFFSET_KEYS.y]), x: LABEL_FIELD_SAVED.x(serverValues.current[OFFSET_KEYS.x]), edge: LABEL_FIELD_SAVED.edge(serverValues.current[EDGE_KEY]) }}
                    onChange={(field, text) => setDraft({ ...draft, [LABEL_FIELD_KEYS[field]]: text })} onSave={saveOffsets} />
                ) : c.key === 'current_year' && Number(c.value) ? (
                  <YearSetting saved={Number(c.value)} isAdmin={isAdmin} onSave={(year) => save(c.key, String(year))} />
                ) : c.key === 'prayer_month' ? (
                  <PrayerMonthSetting value={draft.prayer_month ?? ''} saved={c.value} isAdmin={isAdmin} onChange={(v) => setDraft({ ...draft, prayer_month: v })} onSave={() => save(c.key)} />
                ) : c.key === 'taisui_relations' ? (
                  <div className="flex flex-wrap items-center gap-5">
                    {RELATIONS.map((r) => (
                      <div key={r} className="flex items-center gap-2">
                        <Checkbox id={`rel-${r}`} disabled={!isAdmin} checked={(draft.taisui_relations ?? '').includes(r)} onCheckedChange={() => toggleRelation(r)} />
                        <Label htmlFor={`rel-${r}`} className="font-normal">{r}</Label>
                      </div>
                    ))}
                    {isAdmin && <Button type="button" variant="outline" className={SAVE} onClick={() => save(c.key)}>儲存</Button>}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Input id={`cfg-${c.key}`} disabled={!isAdmin} value={draft[c.key] ?? ''} onChange={(e) => setDraft({ ...draft, [c.key]: e.target.value })} />
                    {isAdmin && <Button type="button" variant="outline" className={SAVE} onClick={() => save(c.key)} disabled={draft[c.key] === c.value}>儲存</Button>}
                  </div>
                )}
              </Field>
            </div>
          ))}
        </CardContent>
      </Card>
      {message && <p className="sr-only" role="status">{message}</p>}
      {taisui && (
        <Card size="sm">
          <CardHeader><CardTitle>今年犯太歲的生肖</CardTitle><CardDescription>民國 {taisui.rocYear} 年 {taisui.ganzhi}，年支 {taisui.yearBranch}</CardDescription></CardHeader>
          <CardContent className="flex flex-row flex-wrap gap-2">{Object.entries(taisui.flaggedBranches).map(([b, rel]) => <Badge key={b} variant="warning" className="h-6 px-2.5 text-sm">{b} {rel}</Badge>)}</CardContent>
        </Card>
      )}
      {isAdmin && (
        <Card size="sm">
          <CardHeader><CardTitle>核對工具</CardTitle><CardDescription>從明細重算狀態表、應收與日結合計，列出不一致的地方。「核對並修正」會依明細修正狀態表，不動單據與收款。</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex gap-2"><Button type="button" variant="outline" onClick={() => rebuild(false)}>只核對</Button><Button type="button" onClick={() => rebuild(true)}>核對並修正</Button></div>
            {report && (
              <div className="flex flex-col gap-1 text-sm">
                <div>單據 {report.ordersChecked} 張、狀態表 {report.recordsChecked} 筆、日結 {report.closingsChecked} 天{report.fixed ? '，已修正' : ''}。</div>
                {[...report.totalDueMismatches, ...report.recordMismatches, ...report.closingMismatches].map((m, i) => <div key={i} className="text-destructive">{m}</div>)}
                {report.totalDueMismatches.length + report.recordMismatches.length + report.closingMismatches.length === 0 && <div className="text-success-foreground">全部一致</div>}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </Page>
  )
}
