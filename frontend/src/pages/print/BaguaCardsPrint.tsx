import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { print as printApi, type BaguaCardTarget } from '@/api'
import type { BaguaCard, BaguaCards } from '@/api/types'
import { birthParts, birthText, cardGrid, cutPositions, emWidth, fitAddress, fitText, GENDER_LABELS, genderOf, groupsByGender, pagesOf, parseGender, type BirthPart, type CardGrid } from '@/lib/baguaCard'
import { printName } from '@/lib/names'
import { rocYear } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { BAGUA_CARD as L, mm, pt } from './layout'
import { BatchExcludedNotice, PrintMessage, PrintNotice, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'

export const GRID: CardGrid = cardGrid({ width: L.paperWidth, height: L.paperHeight }, { width: L.cardWidth, height: L.cardHeight }, L.minMargin)

/** 卡片內可用的寬度（mm） */
const INNER_W = L.cardWidth - 2 * L.pad
const H = L.card

const red = { color: L.red }

/** 網址的 orderId、householdId、year 換成 API 的範圍；列印首頁、戶頁、單據頁開的網址都是這三種。 */
export function targetOf(orderId: string | null, householdId: string | null, year: string | null): BaguaCardTarget {
  const y = year ? Number(year) : undefined
  if (orderId) return { orderId: Number(orderId) }
  if (householdId) return { householdId: Number(householdId), year: y }
  return { year: y }
}

// ---------------------------------------------------------------------------
// 每張卡的排版：由上往下 項目名、姓名、生辰一行、住址一到兩行

export function cardLayout(card: BaguaCard) {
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

/** 生辰：資料（干支、月、日、時辰、補上的「吉」）紅字，「年」「月」「日」「時生」黑字（2026-12-21 主人要求對調）。 */
function Birth({ parts }: { parts: BirthPart[] }) {
  return parts.map((p, i) => (
    <span key={i} className={cn(i > 0 && 'ml-[0.3em]')}>
      <span data-birth-value="" style={red}>{p.value}</span>
      <span data-birth-label="">{p.label}</span>
    </span>
  ))
}

function Lines({ lines }: { lines: string[] }) {
  return lines.map((line, i) => <div key={i} className="whitespace-nowrap">{line}</div>)
}

function CardBody({ card }: { card: BaguaCard }) {
  const l = cardLayout(card)
  return (
    <div data-card-body="" className="flex size-full flex-col items-center overflow-hidden text-center">
      <div className="flex shrink-0 items-center justify-center font-bold whitespace-nowrap"
        style={{ ...red, height: mm(H.itemHeight), fontSize: pt(l.item.pt), letterSpacing: `${H.itemLetterSpacingEm}em`, marginRight: `-${H.itemLetterSpacingEm}em` }}>{card.typeName}</div>
      <div data-name="" className="flex shrink-0 flex-col items-center justify-center" style={{ height: mm(H.nameHeight), fontSize: pt(l.name.pt), lineHeight: H.nameLineHeight }}>
        <Lines lines={l.name.lines} />
      </div>
      <div className="flex shrink-0 items-center justify-center whitespace-nowrap" style={{ height: mm(H.birthHeight), fontSize: pt(l.birth.pt) }}>
        <Birth parts={l.parts} />
      </div>
      <div data-address="" className="flex min-h-0 flex-1 flex-col items-center justify-center" style={{ fontSize: pt(l.address.pt), lineHeight: H.addrLineHeight }}>
        <Lines lines={l.address.lines} />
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

export function BaguaSheet({ cards, last }: { cards: BaguaCard[]; last: boolean }) {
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
          <CardBody card={c} />
        </div>
      ))}
    </div>
  )
}

/**
 * 男女用不同顏色的紙：網址帶 gender（M、F、NONE）只印那一種；沒帶就男、女、性別未填各從新的一頁開始，同一張紙不混。
 */
export default function BaguaCardsPrint() {
  const [params] = useSearchParams()
  const [data, setData] = useState<BaguaCards | null>(null)
  const [error, setError] = useState('')
  const orderId = params.get('orderId')
  const householdId = params.get('householdId')
  const year = params.get('year')
  const batch = params.get('batch')
  const gender = parseGender(params.get('gender'))

  useEffect(() => {
    setData(null)
    const req = batch ? printApi.baguaCardsByBatch(Number(batch)) : printApi.baguaCards(targetOf(orderId, householdId, year))
    req.then(setData).catch((e) => setError(e.message))
  }, [orderId, householdId, year, batch])

  const scope = !data ? '' : batch ? `補印第 ${batch} 批` : data.householdNumber === null ? (orderId ? `單據 #${orderId} 新增` : '全部') : `第 ${data.householdNumber} 戶${orderId ? ' 本單新增' : ''}`
  const heading = gender ? `${scope} ${GENDER_LABELS[gender]}` : scope
  useEffect(() => {
    document.title = data ? `八卦小卡 ${heading} 民國${rocYear(data.year)}年` : '八卦小卡'
  }, [data, heading])

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!data) return <PrintMessage>載入中…</PrintMessage>
  const cards = gender ? data.cards.filter((c) => genderOf(c) === gender) : data.cards
  const groups = groupsByGender(cards).map((g) => ({ ...g, pages: pagesOf(g.cards, GRID.perPage) }))
  const pages = groups.flatMap((g) => g.pages)
  const breakdown = !gender && groups.length > 1
    ? ` · ${groups.map((g) => `${GENDER_LABELS[g.gender]} ${g.cards.length} 張 ${g.pages.length} 頁`).join('、')}，各從新的一頁開始`
    : ''

  return (
    <PrintRoot page={L.page}>
      <PrintToolbar title="八卦小卡" info={`${scope}${gender ? ` · ${GENDER_LABELS[gender]}` : ''} · 民國 ${rocYear(data.year)} 年 · ${cards.length} 張 · ${pages.length} 頁${breakdown}（A4 一頁 ${GRID.perPage} 張，裁成 ${L.cardWidth}×${L.cardHeight}mm）`} />
      {batch && data.excludedCount > 0 && <BatchExcludedNotice count={data.excludedCount} unit="張" />}
      {!batch && data.excludedCount > 0 && (
        <PrintNotice>本單另有 {data.excludedCount} 項八卦斗未列入：已取消、成員已刪除，或後來被其他單據異動過。仍有效的請到該成員目前所在戶的戶頁按「印本戶八卦小卡」補印。</PrintNotice>
      )}
      {pages.length === 0 && <PrintMessage>{gender ? `沒有${GENDER_LABELS[gender]}的八卦小卡` : '沒有可印的八卦小卡'}</PrintMessage>}
      {pages.map((cards, i) => <BaguaSheet key={i} cards={cards} last={i === pages.length - 1} />)}
    </PrintRoot>
  )
}
