import { useEffect, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router'
import { print as printApi } from '@/api'
import type { ChantList, ChantSheet } from '@/api/types'
import { pagesOf } from '@/lib/baguaCard'
import { chantRow, fitPt, type ChantRow } from '@/lib/chantList'
import { printName } from '@/lib/names'
import { rocYear } from '@/lib/roc'
import { CHANT, mm, PT_MM } from './layout'
import { PrintMessage, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'

const [W_NUM, W_MARK, W_NAME, W_YEAR, W_NIAN, W_MONTH, W_YUE, W_DAY, W_RI, W_HOUR] = CHANT.columns
/** 最後一欄「時生」照 Excel 溢出右邊的空欄，給到紙張可印寬度的右緣。 */
const W_SHISHENG = CHANT.sheetWidth - 2 * CHANT.padX - CHANT.columns.slice(0, -1).reduce((a, b) => a + b, 0)

/** 一格：固定寬、一列一行、字貼底（Excel 預設靠下），align 靠左或靠右。 */
function Cell({ width, pt, align = 'left', children, ...rest }: { width: number; pt: number; align?: 'left' | 'right'; children?: string } & { [key: `data-${string}`]: string }) {
  const style: CSSProperties = {
    width: mm(width), fontSize: `${pt}pt`, textAlign: align,
    paddingLeft: mm(CHANT.cellPadX), paddingRight: mm(CHANT.cellPadX), paddingBottom: mm(CHANT.cellPadBottom),
  }
  return <div {...rest} className="flex shrink-0 items-end overflow-visible whitespace-nowrap" style={{ ...style, justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>{children}</div>
}

function Row({ r }: { r: ChantRow }) {
  const name = printName(r.name)
  const namePt = fitPt(name, W_NAME - 2 * CHANT.cellPadX, CHANT.textPt, CHANT.minNamePt, PT_MM)
  const t = CHANT.textPt
  return (
    <div data-chant-row="" className="flex font-bold leading-none" style={{ height: mm(CHANT.rowHeight) }}>
      <Cell width={W_NUM} pt={CHANT.numberPt} align="right" data-col="number">{r.number}</Cell>
      <Cell width={W_MARK} pt={CHANT.numberPt} data-col="marker">{r.marker}</Cell>
      <Cell width={W_NAME} pt={namePt} data-col="name">{name}</Cell>
      <Cell width={W_YEAR} pt={t} data-col="year">{r.year}</Cell>
      <Cell width={W_NIAN} pt={t}>年</Cell>
      <Cell width={W_MONTH} pt={t} align="right" data-col="month">{r.month}</Cell>
      <Cell width={W_YUE} pt={t}>月</Cell>
      <Cell width={W_DAY} pt={t} data-col="day">{r.day}</Cell>
      <Cell width={W_RI} pt={t}>日</Cell>
      <Cell width={W_HOUR} pt={t} data-col="hour">{r.hour}</Cell>
      <Cell width={W_SHISHENG} pt={t}>時生</Cell>
    </div>
  )
}

/** 封面的字：「115年光明燈善信名冊」，年度是名冊選的民國年。 */
export function coverTitle(rocYear: number, sheet: ChantSheet): string {
  return `${rocYear}年${sheet.name}善信名冊`
}

/** 網址的 sheet 是燈種 id 或 BAGUA，只印那一張；沒帶就四張都印，每張從新的一頁開始。 */
export function sheetsToPrint(list: ChantList, sheet: string | null): ChantSheet[] {
  return sheet ? list.sheets.filter((s) => s.key === sheet) : list.sheets
}

export default function ChantListPrint() {
  const [params] = useSearchParams()
  const [data, setData] = useState<ChantList | null>(null)
  const [error, setError] = useState('')
  const year = params.get('year')
  const sheet = params.get('sheet')

  useEffect(() => {
    printApi.chantList(year ? Number(year) : undefined).then(setData).catch((e) => setError(e.message))
  }, [year])

  const sheets = data ? sheetsToPrint(data, sheet) : []
  const titles = sheets.map((s) => s.title).join('')
  useEffect(() => {
    if (!data) return
    document.title = `頌經名冊${sheet && titles ? ` ${titles}` : ''} 民國${data.rocYear}年`
  }, [data, sheet, titles])

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!data) return <PrintMessage>載入中…</PrintMessage>
  if (sheet && sheets.length === 0) return <PrintMessage error>找不到這種燈的名冊</PrintMessage>
  // 每種燈前面一頁封面（沒人安的燈沒有名冊，也不印封面）；封面不編序號，序號照舊每種從 1 起
  const pages = sheets.flatMap((s) => {
    const lists = pagesOf(s.people, CHANT.rowsPerPage).map((people) => ({ sheet: s, rows: people.map(chantRow) }))
    return lists.length ? [{ sheet: s, rows: null }, ...lists] : []
  })
  const lucky = sheets.reduce((n, s) => n + s.people.filter((p) => p.birthIncomplete).length, 0)
  const counts = sheets.map((s) => `${s.title} ${s.people.length} 人`).join('、')

  return (
    <PrintRoot page={CHANT.page}>
      <PrintToolbar title="頌經名冊" info={`民國 ${rocYear(data.year)} 年 ${data.ganzhiYear} · ${counts} · ${pages.length} 張${lucky ? ` · 生辰補「吉」${lucky} 列` : ''}`} />
      {pages.map((p, i) => p.rows ? (
        <div key={i} data-chant-sheet={p.sheet.title} className={sheetClass(i === pages.length - 1, 'overflow-hidden')}
          style={{ width: mm(CHANT.sheetWidth), height: mm(CHANT.sheetHeight), paddingTop: mm(CHANT.padTop), paddingLeft: mm(CHANT.padX), paddingRight: mm(CHANT.padX) }}>
          {p.rows.map((r) => <Row key={r.number} r={r} />)}
        </div>
      ) : (
        <div key={i} data-chant-cover={p.sheet.title} className={sheetClass(i === pages.length - 1, 'flex items-center justify-center overflow-hidden whitespace-nowrap font-bold leading-none')}
          style={{ width: mm(CHANT.sheetWidth), height: mm(CHANT.sheetHeight), fontSize: `${CHANT.coverPt}pt` }}>
          {coverTitle(data.rocYear, p.sheet)}
        </div>
      ))}
      {pages.length === 0 && <PrintMessage>這一年沒有人安燈</PrintMessage>}
    </PrintRoot>
  )
}
