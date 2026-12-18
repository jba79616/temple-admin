import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { lightSelectionFrom, print as printApi } from '@/api'
import type { HouseholdGroup, NameList, PersonRow } from '@/api/types'
import ImeInput from '@/components/ImeInput'
import { printName } from '@/lib/names'
import { rocYear } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { dateParamKey, lunarDateOf, toDatePart, wenshuDateText } from '@/lib/wenshu'
import { mm, PT_MM, SHUWEN } from './layout'
import { PrintMessage, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'

/** 照廟方疏文範本（文昌燈疏文.pdf）：A4 橫印、一戶一張，座標與字級都量自範本，單位 mm 與 pt；共用尺寸在 layout.ts。 */
const { rowsPerPage: ROWS_PER_PAGE, rowPitch: ROW_PITCH, firstRowBaseline: FIRST_ROW_BASELINE, baselineRatio: BASELINE_RATIO } = SHUWEN
const PT = PT_MM
/** 折行的欄位（地址、長名）行高 1.2，上移半個行距，第一行才會和同列其他欄位同一條基線。 */
const WRAPPED: CSSProperties = { whiteSpace: 'normal', lineHeight: SHUWEN.wrappedLineHeight, marginTop: `${SHUWEN.wrappedShiftEm}em` }
const NUM: CSSProperties = { width: mm(SHUWEN.numWidth), textAlign: 'right' }
/** 生庚欄在姓名起點右邊 27mm，16pt 只放得下 4 個字；公司行號這類長名改小字折兩行。 */
const LONG_NAME = 4
/** 頁尾天運年的網址參數，跟文疏頁同名（petitionYear）。 */
const PETITION_YEAR = dateParamKey('petition', 'year')

/**
 * 頁尾「天運 ○○ 年 十二 月」的年是辦法會那年，跟文疏一樣（2026-12-15 主人決定）：預設今天的農曆年，不是安燈年度的干支；
 * 年底印隔年的燈，法會還在今年的臘月。打數字（115、2026）印成干支。
 */
export function petitionYearText(typed: string) {
  return wenshuDateText({ year: typed, month: '', day: '' }).year
}

function At({ x, baseline, size, className, style, children, ...rest }: { x: number; baseline: number; size: number; className?: string; style?: CSSProperties; children: ReactNode } & { [key: `data-${string}`]: string }) {
  return (
    <span {...rest} className={className} style={{ position: 'absolute', left: `${x}mm`, top: `${baseline - BASELINE_RATIO * size * PT}mm`, fontSize: `${size}pt`, ...style }}>
      {children}
    </span>
  )
}

function Row({ r, baseline }: { r: PersonRow; baseline: number }) {
  const name = printName(r.name)
  return (
    <>
      {Array.from(name).length > LONG_NAME
        ? <At x={34} baseline={baseline} size={11} style={{ ...WRAPPED, width: mm(SHUWEN.longNameWidth) }}>{name}</At>
        : <At x={34} baseline={baseline} size={16}>{name}</At>}
      <At x={61} baseline={baseline} size={16}>{r.birthYear}</At>
      <At x={75.5} baseline={baseline} size={16}>年</At>
      <At x={85.5} baseline={baseline} size={16} style={NUM}>{r.birthMonth}</At>
      <At x={98} baseline={baseline} size={16}>月</At>
      <At x={100.9} baseline={baseline} size={16} style={NUM}>{r.birthDay}</At>
      <At x={112.9} baseline={baseline} size={16}>日</At>
      <At x={119.9} baseline={baseline} size={16}>{r.birthHour}</At>
      <At x={127.1} baseline={baseline} size={16}>時生</At>
      <At x={147.5} baseline={baseline} size={16} style={{ ...WRAPPED, width: mm(SHUWEN.addrWidth) }}>{r.address}</At>
    </>
  )
}

function Page({ data, group, rows, petitionYear }: { data: NameList; group: HouseholdGroup; rows: PersonRow[]; petitionYear: string }) {
  return (
    <>
      {/* 範本字距 1.5 字寬；text-indent 抵掉最後一字後面的 letter-spacing，才會置中 */}
      <div className="absolute inset-x-0 text-center font-bold"
        style={{ top: mm(SHUWEN.titleBaseline - BASELINE_RATIO * SHUWEN.titlePt * PT), fontSize: `${SHUWEN.titlePt}pt`, letterSpacing: `${SHUWEN.titleLetterSpacingEm}em`, textIndent: `${SHUWEN.titleLetterSpacingEm}em` }}>
        {data.title.replace(/\s/g, '')}
      </div>
      <At x={20} baseline={31.3} size={16} className="font-['Times_New_Roman',Times,serif]">{group.householdNumber}</At>
      <At x={33.7} baseline={35.7} size={14} className="font-bold">姓名</At>
      <At x={64.1} baseline={35.7} size={14} className="font-bold">生庚</At>
      <At x={147.5} baseline={35.7} size={14} className="font-bold">住址</At>
      <div className="absolute border-t border-[#111]" style={{ top: mm(SHUWEN.rule.top), left: mm(SHUWEN.rule.left), width: mm(SHUWEN.rule.width) }} />
      {rows.map((r, i) => <Row key={i} r={r} baseline={FIRST_ROW_BASELINE + i * ROW_PITCH} />)}
      <At x={77.9} baseline={188.4} size={12} className="font-bold">恭</At>
      <At x={88.5} baseline={188.4} size={12} className="font-bold">此</At>
      <At x={99.1} baseline={188.4} size={12} className="font-bold">以</At>
      <At x={36} baseline={192.4} size={12} className="font-bold">聞</At>
      <At x={44} baseline={198.4} size={12} className="font-bold">天</At>
      <At x={52.5} baseline={198.4} size={12} className="font-bold">運</At>
      <At x={86.3} baseline={198.4} size={12} className="font-bold" data-petition-year="">{petitionYear}</At>
      <At x={103.3} baseline={198.4} size={12} className="font-bold">年</At>
      <At x={122.3} baseline={198.4} size={12} className="font-bold">{data.prayerMonth}</At>
      <At x={141.4} baseline={198.4} size={12} className="font-bold">月</At>
      <At x={179.5} baseline={198.4} size={12} className="font-bold">日</At>
      <At x={187.9} baseline={198.4} size={12} className="font-bold" style={{ letterSpacing: mm(SHUWEN.spacedLetterSpacing) }}>證明百拜上申</At>
    </>
  )
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export default function NameListPrint() {
  const [params, setParams] = useSearchParams()
  const [lists, setLists] = useState<NameList[] | null>(null)
  const [error, setError] = useState('')
  const year = params.get('year')
  const lightTypeId = params.get('lightTypeId')
  const category = params.get('category')
  /** 補印頁產生的一批：一般燈一種一份、八卦斗一份，只列這批的人 */
  const batch = params.get('batch')
  const data = lists?.[0] ?? null

  useEffect(() => {
    if (batch) {
      printApi.nameListsByBatch(Number(batch)).then(setLists).catch((e) => setError(e.message))
      return
    }
    const sel = lightSelectionFrom(new URLSearchParams({ ...(lightTypeId ? { lightTypeId } : {}), ...(category ? { category } : {}) }))
    if (!sel) {
      setError('網址缺少燈種或分類')
      return
    }
    printApi.nameList(sel, year ? Number(year) : undefined).then((d) => setLists([d])).catch((e) => setError(e.message))
  }, [year, lightTypeId, category, batch])

  /** 下載 PDF 時伺服器的瀏覽器會自己重算今天，跨午夜、跨年或沒有農曆資料時和預覽不同，所以把預設的天運年寫進網址（同文疏頁）。 */
  const thisYear = useMemo(() => lunarDateOf(new Date()).year, [])
  useEffect(() => {
    if (params.has(PETITION_YEAR)) return
    const next = new URLSearchParams(params)
    next.set(PETITION_YEAR, thisYear)
    setParams(next, { replace: true })
  }, [params, setParams, thisYear])
  const typedPetitionYear = params.get(PETITION_YEAR) ?? thisYear
  const petitionYear = petitionYearText(typedPetitionYear)

  function setPetitionYear(value: string) {
    const next = new URLSearchParams(params)
    next.set(PETITION_YEAR, value)
    setParams(next, { replace: true })
  }

  useEffect(() => {
    if (batch) {
      document.title = data ? `疏文 補印第${batch}批 民國${data.rocYear}年` : '疏文'
      return
    }
    document.title = data ? `${data.lightTypeName}疏文 民國${data.rocYear}年` : '疏文'
  }, [data, batch])

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!lists) return <PrintMessage>載入中…</PrintMessage>
  if (!data) return <PrintMessage>這批沒有要印的疏文</PrintMessage>
  const total = lists.reduce((n, l) => n + l.groups.reduce((s, g) => s + g.rows.length, 0), 0)
  const households = lists.reduce((n, l) => n + l.groups.length, 0)
  const pages = lists.flatMap((list) => list.groups.flatMap((g) => chunk(g.rows, ROWS_PER_PAGE).map((rows) => ({ list, group: g, rows }))))
  const title = batch ? `疏文 補印第 ${batch} 批` : `${data.lightTypeName}疏文`
  const kinds = batch ? `${lists.map((l) => l.lightTypeName).join('、')} · ` : ''

  return (
    <PrintRoot page={SHUWEN.page}>
      <PrintToolbar title={title} info={`${kinds}民國 ${rocYear(data.year)} 年 ${data.ganzhiYear} · ${total} 人 · ${households} 戶 · ${pages.length} 張`}>
        <label className="inline-flex items-center gap-1 text-sm" title="辦法會那年的干支，預設今天的農曆年；可以打數字">
          <span className="font-medium">天運</span>
          <ImeInput className="h-7 w-[4.5em] bg-background px-1.5" value={typedPetitionYear} normalize={toDatePart} onValue={setPetitionYear} aria-label="天運年" />
          年
        </label>
      </PrintToolbar>
      {pages.map((p, i) => (
        <div key={i} className={sheetClass(i === pages.length - 1, cn('relative overflow-hidden leading-none whitespace-nowrap'))}
          style={{ width: mm(SHUWEN.sheetWidth), height: mm(SHUWEN.sheetHeight) }}>
          <Page data={p.list} group={p.group} rows={p.rows} petitionYear={petitionYear} />
        </div>
      ))}
      {pages.length === 0 && <PrintMessage>這一年沒有人點這種燈</PrintMessage>}
    </PrintRoot>
  )
}
