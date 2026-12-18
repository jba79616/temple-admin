import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { print as printApi, type WenshuTarget } from '@/api'
import type { Wenshu, WenshuSheet } from '@/api/types'
import { inlineName, printName } from '@/lib/names'
import { rocYear } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { believerOf, birthTextOf, dateParamKey, DATE_PARTS, householdRangeText, lunarDateOf, verticalAddress, wenshuDateText, type LunarDate, type WenshuDates } from '@/lib/wenshu'
import { mm, WENSHU } from './layout'
import { PrintMessage, PrintNotice, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'
import WenshuDateFields from './WenshuDateFields'

/**
 * 照廟方 Word 範本（制星補運文疏 A4.doc）：A4 橫印直書、由右往左，一盞八卦斗一張（2026-12-15 照廟方貼出的文疏改，原本一人一張）。
 * 每段是一欄；depth 是字從欄頂往下的位置，單位是 13pt 本文的一個字（CSS 變數 --u），量自範本的定位點。
 */
const BLANK = '　　'
/** 「信士 ○○ 等生居塵世」中間的空檔：11.4 到 18.6 字，15pt 只放得下 6 個字，長名縮字。 */
const NAME_SLOT = 7.2
const NAME_PT = 15
/**
 * 「南無本師釋迦牟尼文佛」下方、「信士八卦制星移運轉運行」上方再印一次姓名（照廟方貼出的文疏，比本文小一點的粗體）。
 * 空檔從 10.6 到 17.1 字（文佛之後、信士之前各留半字以上），12pt 放得下 7 個字，長名縮字。
 */
const BUDDHA_NAME_FROM = 10.6
const BUDDHA_NAME_SLOT = 6.5
const BUDDHA_NAME_PT = 12
/** 落款廟名與廟址從欄頂排到 33 字，留一字空檔接「全體主任委員敬上」；太長就縮字。 */
const SIGNATURE_SLOT = 33
const BODY_PT = WENSHU.bodyPt

const u = (depth: number) => `calc(var(--u) * ${depth})`

/** 直書一欄裡的一段字：從欄頂往下 depth 個字的位置開始。 */
function At({ depth, className, style, children, ...rest }: { depth: number; className?: string; style?: CSSProperties; children: ReactNode } & DataAttributes) {
  return <span {...rest} className={cn('absolute right-0 whitespace-nowrap', className)} style={{ top: u(depth), ...style }}>{children}</span>
}

/** 給測試量位置用的 data-* 標記 */
type DataAttributes = { [key: `data-${string}`]: string }

/** 字的結尾對齊在欄頂往下 depth 個字的位置（例如出生年月日接在固定的「年」「月」之前）。 */
function EndAt({ depth, children }: { depth: number; children: ReactNode }) {
  return <span className="absolute right-0 font-bold whitespace-nowrap" style={{ bottom: `calc(100% - var(--u) * ${depth})` }}>{children}</span>
}

/** 每行的行寬多 --gap（WENSHU.columnGap），兩邊各半，字還是在原本 1.45 字寬的中間，跟 Flow 的行距一樣。 */
const PITCH = `calc(${WENSHU.lineHeight}em + var(--gap))`

function Col({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div className="h-full flex-none" style={{ width: PITCH, paddingBlock: 'calc(var(--gap) / 2)' }}>
      <div className={cn('relative h-full w-[1.45em]', className)}>{children}</div>
    </div>
  )
}

/** 會自動折欄的一段文字；行距是原本的行高加 --gap，字級不同的字（標題、今涓日期）照自己的字級另外算。 */
function Flow({ indent = 0, hanging = 0, lineHeight = WENSHU.lineHeight, className, style, children }: { indent?: number; hanging?: number; lineHeight?: number; className?: string; style?: CSSProperties; children: ReactNode }) {
  return <p className={cn('m-0 whitespace-pre-wrap', className)} style={{ paddingTop: u(indent + hanging), textIndent: hanging ? u(-hanging) : undefined, lineHeight: gapped(lineHeight), ...style }}>{children}</p>
}

function gapped(lineHeight: number) {
  return `calc(${lineHeight}em + var(--gap))`
}

const VERTICAL = '[text-orientation:upright] [writing-mode:vertical-rl]'

function orBlank(text: string) {
  return text || BLANK
}

/**
 * 紅字斗名照廟方的文疏接在「制運」下面、「全消」上面（制運／制劍鋒／全消）：
 * 空檔從 28.3 到 32.5 字，斗名三字以內 14pt、更長 12pt，最多佔空檔九成，六字的「剪刀板鐵掃帚」縮字放進去。
 */
const BAGUA_FROM = 28.3

function baguaPt(text: string) {
  const length = Math.max(Array.from(text).length, 1)
  const maxPt = length > 3 ? WENSHU.baguaLongPt : WENSHU.baguaPt
  return Math.min(maxPt, (WENSHU.baguaSlotU * BODY_PT * WENSHU.baguaFill) / length)
}

function fitPt(text: string, slot: number, maxPt: number) {
  return Math.min(maxPt, (slot * BODY_PT) / Math.max(Array.from(text).length, 1))
}

/** 天運的年月日各自定位在固定的「年」「月」「日」之間，不佔欄寬、溢出偵測抓不到，所以長字縮到放得進空檔。 */
function SlotAt({ depth, end, maxPt, children }: { depth: number; end: number; maxPt: number; children: string }) {
  return <At depth={depth} style={{ fontSize: `${fitPt(children, end - depth, maxPt)}pt` }}>{children}</At>
}

type Temple = { name: string; address: string }

/** ritual、petition 要先經過 wenshuDateText，印出來才是國字。 */
export function Sheet({ person, temple, ritual, petition }: { person: WenshuSheet; temple: Temple; ritual: LunarDate; petition: LunarDate }) {
  const believer = believerOf(person.gender)
  const birth = birthTextOf(person)
  const name = printName(person.name)
  const namePt = fitPt(name, NAME_SLOT, NAME_PT)
  const buddhaNamePt = fitPt(name, BUDDHA_NAME_SLOT, BUDDHA_NAME_PT)
  const templeAddress = verticalAddress(temple.address)
  const signatureGap = temple.name && templeAddress ? '　' : ''
  const signaturePt = fitPt(temple.name + signatureGap + templeAddress, SIGNATURE_SLOT, BODY_PT)

  return (
    <div data-ws-body="" className={cn(VERTICAL, 'relative size-full [&_b]:font-bold')} style={{ '--u': `${BODY_PT}pt`, '--gap': mm(WENSHU.columnGap), fontSize: `${BODY_PT}pt`, lineHeight: WENSHU.lineHeight, left: 'calc(var(--gap) / 2)' } as CSSProperties}>
      <Flow indent={7.5} lineHeight={WENSHU.titleLineHeight} className="font-bold" style={{ fontSize: `${WENSHU.titlePt}pt` }}>制星補運文疏</Flow>
      <Col><At depth={0}>聖德巍峨　轉運禳星凶即散　神恩浩蕩　延生整斗福長臻</At></Col>
      <Col><At depth={1}>大教遠流示一乘歸元之路</At><At depth={19.4}>今據</At></Col>
      <Col><At depth={1}>神功叵測開眾生方便之門</At></Col>
      <Flow indent={1}>
        竭蟻悃以皈依冀鴻庥之加被 道制凶轉運植福延生{believer}<b>{inlineName(person.name)}</b>流庚<b>{birth.year}</b>年<b>{birth.month}</b>月<b>{birth.day}</b>日<b>{birth.hour}</b>時生暨閤家人等謹露丹誠跪叩
      </Flow>
      <Col><At depth={1.85}>一泗天下</At><At depth={6.35}>南贍部洲</At></Col>
      {/* 「中華民國」後空一個全形字（2026-12-17 主人） */}
      <Flow>中華民國　<b>{person.cityDistrict}{verticalAddress(person.address)}</b></Flow>
      <Col><At depth={0}>地方人民奉佛植福延禧誦經消災厄</At></Col>
      <Col><At depth={18.9}>虔誠焚香禮拜</At><EndAt depth={33}>{birth.year}</EndAt><At depth={33}>年</At></Col>
      <Col>
        <At depth={0}>南無本師釋迦牟尼文佛</At>
        <At depth={BUDDHA_NAME_FROM} className="text-center font-bold" data-buddha-name=""
          style={{ fontSize: `${buddhaNamePt}pt`, height: u(BUDDHA_NAME_SLOT) }}>{name}</At>
        <At depth={17.7} data-believer-line=""><b>{believer}</b>八卦制星移運轉運行</At>
      </Col>
      <Col><At depth={0}>南無消災延壽藥師如來</At><EndAt depth={33}>{birth.month}</EndAt><At depth={33}>月</At></Col>
      <Col><At depth={0}>南無極樂世界無量壽佛</At></Col>
      {/* 神明名號與位置照廟方貼出的文疏量（2026-12-15）：同一欄，玉皇祖太、南斗星君、北斗星君各自往下錯開 */}
      <Col>
        <At depth={0}>南無無極老祖</At><At depth={7.1}>玉皇祖太</At><At depth={12.8}>南斗星君</At><At depth={18.3}>北斗星君</At>
        <EndAt depth={33}>{birth.day}</EndAt><At depth={33}>日</At>
      </Col>
      <Col><At depth={0}>玄穹高上帝玉皇大天尊</At></Col>
      <Col><At depth={0}>玄天上帝</At><At depth={5.2}>北極真武大天尊</At><EndAt depth={33}>{birth.hour}</EndAt><At depth={33}>時</At></Col>
      <Col><At depth={0}>南無經筵會上諸佛菩薩列位尊神</At><At depth={16.5}>各寶金蓮座下</At></Col>
      {/* 照廟方的文疏：制運／紅字斗名／全消，全消跟下方「年 月 日 時」同一排；舊資料沒有分型，中間留白手寫 */}
      <Col>
        <At depth={26}>制運</At>
        <At depth={BAGUA_FROM} data-bagua="" className="text-center font-bold"
          style={{ height: u(WENSHU.baguaSlotU), color: WENSHU.baguaRed, fontSize: `${baguaPt(person.baguaName ?? '')}pt` }}>{person.baguaName ?? ''}</At>
        <At depth={33} data-quanxiao="">全消</At>
      </Col>
      <Col>
        <At depth={9.4} className="font-bold">{believer === '信女' ? '信女' : '信士'}</At>
        <At depth={18.6 - NAME_SLOT} className="text-center font-bold" style={{ fontSize: `${namePt}pt`, height: u(NAME_SLOT) }}>{name}</At>
        <At depth={18.6}>等生居塵世托質人倫仰賴</At>
      </Col>
      <Col>{believer === '信士信女' && <At depth={9.4} className="font-bold">信女</At>}</Col>
      <Col><At depth={0}>上蒼之蔭護叨感</At></Col>
      <Col><At depth={0}>聖真之提拔日在</At></Col>
      {/* 照廟方的文疏，這兩行比旁邊低一個字（照片量 0.92、0.98 字） */}
      <Col><At depth={1}>三光之下、難免褻瀆於聖賢身五濁之中、不無招障之過咎、以致命運乖蹇凶曜強侵連年</At></Col>
      <Col><At depth={1}>坎坷累歲迍遭獨犯</At></Col>
      <Flow>
        諸凶星及斗部一切凶神惡煞神君今涓 <b style={{ fontSize: `${WENSHU.ritualPt}pt`, lineHeight: gapped(WENSHU.lineHeight) }}>{orBlank(ritual.year)} 年 {orBlank(ritual.month)} 月 {orBlank(ritual.day)} 日</b>虔備香花果品供恭備真經 伏懇聖心保赤慧眼、垂青恩准、驅凶降吉、散禍臻祥、元辰振作、運限開通、民康物阜、國泰家寧、男添百福、女納千祥、閤家感德百叩
      </Flow>
      <Col><At depth={3.8}>伏</At><At depth={7.3}>願</At><At depth={8.9}>八卦制星移運轉運行</At></Col>
      <Flow hanging={2}>
        佛光普照、法力宏施　　　皆願以後、惟願身家康泰、命運亨通、吉星高照於命宮、凶曜遠離於運內、元辰光彩、壽命延長、災害不侵、禍患全消、行皆逢吉事盡遂心、天官賜福、地官赦罪、水官解厄、南斗火官除毒、北斗水神滅凶災
      </Flow>
      <Col><At depth={2.9}>更</At><At depth={5.2}>祈</At></Col>
      <Col><At depth={1.85}>家門迪吉</At><At depth={6.35}>人口平安</At><At depth={10.85}>男添百福</At><At depth={15.35}>女納千祥</At></Col>
      <Col><At depth={1.85}>四時無災</At><At depth={6.35}>八節有慶</At><At depth={10.85}>祈求如意</At><At depth={15.35}>大降吉祥</At></Col>
      <Col><At depth={3.7} className="font-bold">上　申</At></Col>
      <Col className="font-bold">
        <At depth={1}>天</At><At depth={3}>運</At>
        <SlotAt depth={5.5} end={9} maxPt={16}>{orBlank(petition.year)}</SlotAt><At depth={9}>年</At>
        <SlotAt depth={11} end={14.5} maxPt={15}>{orBlank(petition.month)}</SlotAt><At depth={14.5}>月</At>
        <SlotAt depth={17} end={21} maxPt={BODY_PT}>{orBlank(petition.day)}</SlotAt><At depth={21}>日</At>
        <At depth={23}>暨閤家人等稽首頓首叩</At>
      </Col>
      <Col>
        <At depth={0} style={{ fontSize: `${signaturePt}pt` }}><b>{temple.name}</b>{signatureGap}{templeAddress}</At>
        <At depth={34}>全體主任委員敬上</At>
      </Col>
    </div>
  )
}

/** 直書由右往左排，地址、姓名或日期太長多佔一欄時，最左邊那欄會被紙張裁掉。 */
function isCut(body: HTMLElement): boolean {
  const last = body.lastElementChild
  return !!last && last.getBoundingClientRect().left < body.getBoundingClientRect().left - 1
}

function dateFrom(params: URLSearchParams, key: keyof WenshuDates, fallback: LunarDate): LunarDate {
  const pick = (part: keyof LunarDate) => params.get(dateParamKey(key, part)) ?? fallback[part]
  return { year: pick('year'), month: pick('month'), day: pick('day') }
}

function positiveInt(params: URLSearchParams, key: string): number | null {
  const n = Number(params.get(key))
  return Number.isInteger(n) && n > 0 ? n : null
}

/** 文疏一盞八卦斗一張，整批只有「安斗的戶」；舊網址的 LIT、ALL 會印出沒安斗的人，當成網址不對。 */
const SCOPES = ['BAGUA'] as const
type WenshuScope = (typeof SCOPES)[number]

type Batch = { scope: WenshuScope; year: number; range: { from: number; to: number } | null }

/** 列印頁產生的網址 from、to 一定成對；手改成不合法時報錯，不默默印出整個範圍。 */
function batchFrom(params: URLSearchParams): Batch | null {
  const scope = SCOPES.find((s) => s === params.get('scope'))
  const year = positiveInt(params, 'year')
  if (!scope || !year) return null
  if (!params.has('from') && !params.has('to')) return { scope, year, range: null }
  const from = positiveInt(params, 'from')
  const to = positiveInt(params, 'to')
  return from !== null && to !== null && from <= to ? { scope, year, range: { from, to } } : null
}

const SCOPE_HEADINGS: Record<WenshuScope, string> = { BAGUA: '安斗的戶' }

function batchHeading({ scope, year, range }: Batch) {
  const who = `民國 ${rocYear(year)} 年${SCOPE_HEADINGS[scope]}`
  return range ? `${who} ${householdRangeText(range.from, range.to)}` : who
}

const NOTICE_NAMES = 5

/** 整批印時日期打太長，可能幾百張全被裁，名字全列會把預覽擠掉。 */
function overflowSummary(labels: string[]) {
  if (labels.length <= NOTICE_NAMES) return labels.join('、')
  return `${labels.slice(0, NOTICE_NAMES).join('、')} 等 ${labels.length} 張`
}

function sheetLabel(sheet: WenshuSheet, batch: boolean) {
  const who = batch && sheet.householdNumber !== null ? `第 ${sheet.householdNumber} 戶${sheet.name}` : sheet.name
  return sheet.baguaName ? `${who}（${sheet.baguaName}）` : who
}

export default function WenshuPrint() {
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<Wenshu | null>(null)
  const [error, setError] = useState('')
  const batch = batchFrom(params)
  const householdId = positiveInt(params, 'householdId')
  const year = positiveInt(params, 'year')
  const scope = batch?.scope
  const from = batch?.range?.from
  const to = batch?.range?.to
  /** 補印頁產生的一批（跟上面依戶號分的批次不同） */
  const reprintBatch = positiveInt(params, 'batch')

  useEffect(() => {
    setError('')
    setData(null)
    const target: WenshuTarget | null = scope && year
      ? { scope, year, from, to }
      : householdId ? { householdId, year: year ?? undefined } : null
    if (!target && !reprintBatch) {
      setError('網址的列印範圍或戶不對')
      return
    }
    let cancelled = false
    const req = reprintBatch ? printApi.wenshuByBatch(reprintBatch) : printApi.wenshu(target!)
    req
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [scope, year, from, to, householdId, reprintBatch])

  const today: LunarDate = useMemo(() => lunarDateOf(new Date()), [])

  /** 下載 PDF 時伺服器的瀏覽器會自己重算今天，跨午夜或沒有農曆資料時和預覽不同，所以把畫面上的預設今涓寫進網址。 */
  useEffect(() => {
    if (DATE_PARTS.some((part) => params.has(dateParamKey('ritual', part)))) return
    const next = new URLSearchParams(params)
    DATE_PARTS.forEach((part) => next.set(dateParamKey('ritual', part), today[part]))
    setParams(next, { replace: true })
  }, [params, setParams, today])
  /** 欄位顯示打的字（打「12」不會被換掉一半），印在文疏上的才換成國字。 */
  const typedRitual = dateFrom(params, 'ritual', today)
  /** 天運是上疏的日子，跟今涓同一天辦，年預設跟今涓同一年；不用安燈年度的干支，免得年底印隔年的斗時兩個年份對不起來。 */
  const typedPetition = dateFrom(params, 'petition', { year: typedRitual.year, month: data?.prayerMonth ?? '', day: '' })
  const ritual = wenshuDateText(typedRitual)
  const petition = wenshuDateText(typedPetition)
  const yearsDiffer = !!ritual.year && !!petition.year && ritual.year !== petition.year
  const temple = { name: data?.templeName ?? '', address: data?.templeAddress ?? '' }

  const heading = !data ? '' : reprintBatch ? `補印第 ${reprintBatch} 批` : batch ? batchHeading(batch) : data.householdNumber === null ? '' : `第 ${data.householdNumber} 戶`
  useEffect(() => {
    document.title = data ? `制星補運文疏 ${heading}`.trim() : '制星補運文疏'
  }, [data, heading])

  function setDate(key: keyof WenshuDates, part: keyof LunarDate, value: string) {
    const next = new URLSearchParams(params)
    next.set(dateParamKey(key, part), value)
    setParams(next, { replace: true })
  }

  const [overflowed, setOverflowed] = useState<string[]>([])
  const datesKey = params.toString()
  useEffect(() => {
    if (!data) return
    let cancelled = false
    document.fonts.ready.then(() => {
      if (!cancelled) {
        setOverflowed([...document.querySelectorAll<HTMLElement>('.wenshu-sheet')]
          .filter((sheet) => sheet.firstElementChild instanceof HTMLElement && isCut(sheet.firstElementChild))
          .map((sheet) => sheet.dataset.label ?? ''))
      }
    })
    return () => {
      cancelled = true
    }
  }, [data, datesKey])

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!data) return <PrintMessage>載入中…</PrintMessage>

  return (
    // 日期欄位多、工具列會折成好幾行，sticky 蓋在紙上太大塊；改成上下兩塊，預覽自己捲動
    <PrintRoot page={WENSHU.page} className="flex h-dvh flex-col print:block print:h-auto">
      <div data-wenshu-controls="" className="relative z-10 max-h-[50vh] flex-none overflow-auto border-b bg-muted shadow-sm print:hidden">
        <PrintToolbar title="制星補運文疏" info={`${heading} · ${data.sheets.length} 張`} className="static border-b-0">
          <WenshuDateFields dates={{ ritual: typedRitual, petition: typedPetition }} inputClassName="h-7 bg-background" onChange={setDate} />
        </PrintToolbar>
        {yearsDiffer && (
          <PrintNotice>今涓是{ritual.year}年、天運是{petition.year}年，兩個年份不一樣。文疏當天辦當天上，請改成同一年再印。</PrintNotice>
        )}
        {overflowed.length > 0 && (
          <PrintNotice>{overflowSummary(overflowed)} 的文疏太長，最左邊的欄位會被裁掉。請縮短今涓、天運的文字，或檢查地址、姓名後再印。</PrintNotice>
        )}
      </div>
      <div data-wenshu-preview="" className="min-h-0 flex-1 overflow-auto bg-[#E5E7EB] px-4 py-px print:overflow-visible print:bg-transparent print:p-0">
        {data.sheets.map((p, i) => (
          <div key={p.recordId} data-label={sheetLabel(p, !!batch || !!reprintBatch)} className={sheetClass(i === data.sheets.length - 1, 'wenshu-sheet overflow-hidden')}
            style={{ width: mm(WENSHU.sheetWidth), height: mm(WENSHU.sheetHeight), padding: `${mm(WENSHU.padY)} ${mm(WENSHU.padX)}` }}>
            <Sheet person={p} temple={temple} ritual={ritual} petition={petition} />
          </div>
        ))}
        {data.sheets.length === 0 && <PrintMessage>{reprintBatch ? '這批沒有要印的文疏' : batch ? '這個範圍沒有安八卦斗' : '這戶這年沒有安八卦斗'}</PrintMessage>}
      </div>
    </PrintRoot>
  )
}
