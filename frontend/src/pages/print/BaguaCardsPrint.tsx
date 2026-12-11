import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { print as printApi, type BaguaCardTarget } from '@/api'
import type { BaguaCard, BaguaCards } from '@/api/types'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import {
  BAGUA_CARD_STYLES, baguaCardStyleLabel, baguaCardStyleOf, birthParts, birthText, cardGrid, cutPositions, emWidth, fitAddress, fitText,
  pagesOf, verticalBirthEm, verticalCardAddress, type BaguaCardStyle, type BirthPart, type CardGrid,
} from '@/lib/baguaCard'
import { printName } from '@/lib/names'
import { rocYear } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { BAGUA_CARD as L, mm, pt } from './layout'
import { PrintMessage, PrintNotice, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'

export const GRID: CardGrid = cardGrid({ width: L.paperWidth, height: L.paperHeight }, { width: L.cardWidth, height: L.cardHeight }, L.minMargin)

/** 卡片內可用的寬、高（mm） */
const INNER_W = L.cardWidth - 2 * L.pad
const INNER_H = L.cardHeight - 2 * L.pad
const H = L.horizontal
const V = L.vertical

const red = { color: L.red }

/** 網址的 orderId、householdId、year 換成 API 的範圍；列印首頁、戶頁、單據頁開的網址都是這三種。 */
export function targetOf(orderId: string | null, householdId: string | null, year: string | null): BaguaCardTarget {
  const y = year ? Number(year) : undefined
  if (orderId) return { orderId: Number(orderId) }
  if (householdId) return { householdId: Number(householdId), year: y }
  return { year: y }
}

// ---------------------------------------------------------------------------
// 每張卡的排版（橫書、直書共用同一套縮字換行規則）

export function horizontalLayout(card: BaguaCard) {
  const parts = birthParts(card)
  return {
    item: fitText(card.typeName, { length: INNER_W / (1 + H.itemLetterSpacingEm), maxPt: H.itemPt, minPt: 8, maxLines: 1 }),
    name: fitText(printName(card.name), { length: INNER_W, maxPt: H.namePt, minPt: H.nameMinPt, maxLines: 1, balanced: true }),
    // 生辰各段之間空 0.3 字，量的時候一起算進去
    birth: fitText(birthText(parts), { length: INNER_W, maxPt: H.birthPt, minPt: H.birthMinPt, maxLines: 1, em: (t) => emWidth(t) + 0.9 }),
    address: fitAddress(card.cityDistrict, card.street, { length: INNER_W, maxPt: H.addrPt, minPt: H.addrMinPt, maxLines: H.addrLines }),
    parts,
  }
}

export function verticalLayout(card: BaguaCard) {
  const parts = birthParts(card)
  return {
    item: fitText(card.typeName, { length: INNER_H / (1 + V.itemLetterSpacingEm), maxPt: V.itemPt, minPt: 8, maxLines: 1 }),
    name: fitText(printName(card.name), { length: INNER_H - V.nameIndent, maxPt: V.namePt, minPt: V.nameMinPt, maxLines: 1, balanced: true }),
    birth: fitText(birthText(parts), { length: INNER_H - V.birthIndent, maxPt: V.birthPt, minPt: V.birthMinPt, maxLines: 1, em: () => verticalBirthEm(parts) }),
    address: fitAddress(verticalCardAddress(card.cityDistrict), verticalCardAddress(card.street), { length: INNER_H - V.addrIndent, maxPt: V.addrPt, minPt: V.addrMinPt, maxLines: V.addrLines }),
    parts,
  }
}

/** 生辰：資料黑字、「年」「月」「日」「時生」紅字（原卡預印的欄位名）；直書時月日數字縱中橫。 */
function Birth({ parts, vertical }: { parts: BirthPart[]; vertical: boolean }) {
  return parts.map((p, i) => (
    <span key={i} className={cn(!vertical && i > 0 && 'ml-[0.3em]')}>
      {vertical && p.numeric
        ? <>{p.value.replace(/\d+/, '')}<span className="[text-combine-upright:all]">{p.value.replace(/\D/g, '')}</span></>
        : p.value}
      <span style={red}>{p.label}</span>
    </span>
  ))
}

function Lines({ lines }: { lines: string[] }) {
  return lines.map((line, i) => <div key={i} className="whitespace-nowrap">{line}</div>)
}

function HorizontalCard({ card }: { card: BaguaCard }) {
  const l = horizontalLayout(card)
  return (
    <div data-card-body="" className="flex size-full flex-col items-center overflow-hidden text-center">
      <div className="flex shrink-0 items-center justify-center font-bold whitespace-nowrap"
        style={{ ...red, height: mm(H.itemHeight), fontSize: pt(l.item.pt), letterSpacing: `${H.itemLetterSpacingEm}em`, marginRight: `-${H.itemLetterSpacingEm}em` }}>{card.typeName}</div>
      <div data-name="" className="flex shrink-0 flex-col items-center justify-center" style={{ height: mm(H.nameHeight), fontSize: pt(l.name.pt), lineHeight: H.nameLineHeight }}>
        <Lines lines={l.name.lines} />
      </div>
      <div className="flex shrink-0 items-center justify-center whitespace-nowrap" style={{ height: mm(H.birthHeight), fontSize: pt(l.birth.pt) }}>
        <Birth parts={l.parts} vertical={false} />
      </div>
      <div data-address="" className="flex min-h-0 flex-1 flex-col items-center justify-center" style={{ fontSize: pt(l.address.pt), lineHeight: H.addrLineHeight }}>
        <Lines lines={l.address.lines} />
      </div>
    </div>
  )
}

/** 直書一行（一欄）：由上往下寫，indent 是從頂端往下空幾 mm。 */
function Column({ children, ptSize, indent = 0, className, style }: { children: ReactNode; ptSize: number; indent?: number; className?: string; style?: CSSProperties }) {
  return (
    <div className={cn('shrink-0 whitespace-nowrap [text-orientation:mixed] [writing-mode:vertical-rl]', className)}
      style={{ fontSize: pt(ptSize), paddingTop: mm(indent), ...style }}>{children}</div>
  )
}

function VerticalCard({ card }: { card: BaguaCard }) {
  const l = verticalLayout(card)
  return (
    // 由右往左：項目名、姓名、生辰、住址；整組在卡片裡左右置中
    <div data-card-body="" className="flex size-full flex-row-reverse items-start justify-center overflow-hidden" style={{ gap: mm(V.columnGap) }}>
      <Column ptSize={l.item.pt} className="font-bold" style={{ ...red, letterSpacing: `${V.itemLetterSpacingEm}em`, lineHeight: 1.2 }}>{card.typeName}</Column>
      <div data-name="" className="flex shrink-0 flex-row-reverse">
        {l.name.lines.map((line, i) => <Column key={i} ptSize={l.name.pt} indent={V.nameIndent} style={{ lineHeight: V.nameLineHeight }}>{line}</Column>)}
      </div>
      <Column ptSize={l.birth.pt} indent={V.birthIndent} style={{ lineHeight: 1.2 }}><Birth parts={l.parts} vertical /></Column>
      <div data-address="" className="flex shrink-0 flex-row-reverse">
        {l.address.lines.map((line, i) => <Column key={i} ptSize={l.address.pt} indent={V.addrIndent} style={{ lineHeight: V.addrLineHeight }}>{line}</Column>)}
      </div>
    </div>
  )
}

/** 一張 A4：淡灰裁切線畫在卡片的邊上，紙邊空白再畫對刀短線，裁紙機對著短線下刀。 */
function CutMarks() {
  const { xs, ys } = cutPositions(GRID)
  const m = L.cropMark
  const left = GRID.marginX, right = GRID.marginX + GRID.columns * GRID.cardWidth
  const top = GRID.marginY, bottom = GRID.marginY + GRID.rows * GRID.cardHeight
  return (
    <svg data-cut-marks="" className="pointer-events-none absolute inset-0" width={mm(L.paperWidth)} height={mm(L.paperHeight)}
      viewBox={`0 0 ${L.paperWidth} ${L.paperHeight}`} aria-hidden>
      <g stroke={L.cutLine.color} strokeWidth={L.cutLine.width} fill="none">
        {xs.map((x) => <line key={`x${x}`} x1={x} y1={top} x2={x} y2={bottom} />)}
        {ys.map((y) => <line key={`y${y}`} x1={left} y1={y} x2={right} y2={y} />)}
      </g>
      <g stroke={m.color} strokeWidth={m.width}>
        {xs.map((x) => (
          <g key={`mx${x}`}>
            <line x1={x} y1={top - m.gap - m.length} x2={x} y2={top - m.gap} />
            <line x1={x} y1={bottom + m.gap} x2={x} y2={bottom + m.gap + m.length} />
          </g>
        ))}
        {ys.map((y) => (
          <g key={`my${y}`}>
            <line x1={left - m.gap - m.length} y1={y} x2={left - m.gap} y2={y} />
            <line x1={right + m.gap} y1={y} x2={right + m.gap + m.length} y2={y} />
          </g>
        ))}
      </g>
    </svg>
  )
}

export function BaguaSheet({ cards, style, last }: { cards: BaguaCard[]; style: BaguaCardStyle; last: boolean }) {
  return (
    <div data-bagua-sheet="" className={sheetClass(last, 'relative overflow-hidden text-black')}
      style={{ width: mm(L.paperWidth), height: mm(L.paperHeight) }}>
      <CutMarks />
      {cards.map((c, i) => (
        <div key={i} data-bagua-card="" className="absolute box-border"
          style={{
            left: mm(GRID.marginX + (i % GRID.columns) * GRID.cardWidth), top: mm(GRID.marginY + Math.floor(i / GRID.columns) * GRID.cardHeight),
            width: mm(GRID.cardWidth), height: mm(GRID.cardHeight), padding: mm(L.pad),
          }}>
          {style === 'vertical' ? <VerticalCard card={c} /> : <HorizontalCard card={c} />}
        </div>
      ))}
    </div>
  )
}

export default function BaguaCardsPrint() {
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<BaguaCards | null>(null)
  const [error, setError] = useState('')
  const style = baguaCardStyleOf(params.get('style'))
  const orderId = params.get('orderId')
  const householdId = params.get('householdId')
  const year = params.get('year')

  useEffect(() => {
    setData(null)
    printApi.baguaCards(targetOf(orderId, householdId, year)).then(setData).catch((e) => setError(e.message))
  }, [orderId, householdId, year])

  const heading = !data ? '' : data.householdNumber === null ? (orderId ? `單據 #${orderId} 新增` : '全部') : `第 ${data.householdNumber} 戶${orderId ? ' 本單新增' : ''}`
  useEffect(() => {
    document.title = data ? `八卦小卡 ${baguaCardStyleLabel(style)} ${heading} 民國${rocYear(data.year)}年` : '八卦小卡'
  }, [data, heading, style])

  /** 換直書、橫書只改網址，「下載 PDF」照網址轉檔，所以下載的就是畫面上這一版。 */
  function chooseStyle(next: BaguaCardStyle) {
    const updated = new URLSearchParams(params)
    updated.set('style', next)
    setParams(updated, { replace: true })
  }

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!data) return <PrintMessage>載入中…</PrintMessage>
  const pages = pagesOf(data.cards, GRID.perPage)

  return (
    <PrintRoot page={L.page}>
      <PrintToolbar title="八卦小卡" info={`${heading} · 民國 ${rocYear(data.year)} 年 · ${data.cards.length} 張 · ${pages.length} 頁（A4 一頁 ${GRID.perPage} 張，裁成 ${L.cardWidth}×${L.cardHeight}mm）`}>
        <ButtonGroup aria-label="直書或橫書">
          {BAGUA_CARD_STYLES.map((s) => (
            <Button key={s.value} type="button" size="sm" variant={style === s.value ? 'default' : 'outline'} aria-pressed={style === s.value}
              onClick={() => chooseStyle(s.value)}>{s.label}</Button>
          ))}
        </ButtonGroup>
      </PrintToolbar>
      {data.excludedCount > 0 && (
        <PrintNotice>本單另有 {data.excludedCount} 項八卦斗未列入：已取消、成員已刪除，或後來被其他單據異動過。仍有效的請到該成員目前所在戶的戶頁按「印本戶八卦小卡」補印。</PrintNotice>
      )}
      {pages.length === 0 && <PrintMessage>沒有可印的八卦小卡</PrintMessage>}
      {pages.map((cards, i) => <BaguaSheet key={i} cards={cards} style={style} last={i === pages.length - 1} />)}
    </PrintRoot>
  )
}
