import { useEffect, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { lightSelectionFrom, print as printApi } from '@/api'
import type { Cards } from '@/api/types'
import { printName } from '@/lib/names'
import { rocYear } from '@/lib/roc'
import { CARDS, mm, pt } from './layout'
import MarkPrintedButton, { printedCardsOf } from './MarkPrintedButton'
import { BatchExcludedNotice, PrintMessage, PrintNotice, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'

export default function CardsPrint() {
  const [params] = useSearchParams()
  const [data, setData] = useState<Cards | null>(null)
  const [error, setError] = useState('')
  const unprintedOnly = params.get('unprinted') === 'true'
  const batch = params.get('batch')

  useEffect(() => {
    if (batch) {
      printApi.cardsByBatch(Number(batch)).then(setData).catch((e) => setError(e.message))
      return
    }
    const orderId = params.get('orderId')
    const householdId = params.get('householdId')
    const year = params.get('year') ? Number(params.get('year')) : undefined
    const sel = lightSelectionFrom(params)
    if (!orderId && !householdId && !sel) {
      setError('網址缺少燈種或分類')
      return
    }
    const req = orderId ? printApi.cardsByOrder(Number(orderId))
      : householdId ? printApi.cardsByHousehold(Number(householdId), year)
        : printApi.cardsByYear(sel!, year, unprintedOnly)
    req.then(setData).catch((e) => setError(e.message))
  }, [params, unprintedOnly, batch])

  const orderId = params.get('orderId')
  const heading = batch ? `補印第 ${batch} 批` : data?.lightTypeName
    ?? (!data ? '' : data.householdNumber === null ? `單據 #${orderId} 新增` : `第 ${data.householdNumber} 戶${orderId ? ' 本單新增' : ''}`)
  useEffect(() => {
    document.title = data ? `安燈卡 ${heading}${unprintedOnly ? ' 未印' : ''} 民國${rocYear(data.year)}年` : '安燈卡'
  }, [data, heading, unprintedOnly])

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!data) return <PrintMessage>載入中…</PrintMessage>
  const pages: Cards['cards'][] = []
  for (let i = 0; i < data.cards.length; i += CARDS.perPage) pages.push(data.cards.slice(i, i + CARDS.perPage))

  return (
    <PrintRoot page={CARDS.page}>
      <PrintToolbar title="安燈卡" info={`${heading}${unprintedOnly ? ' · 還沒印過的' : ''} · 民國 ${rocYear(data.year)} 年 · ${data.cards.length} 張 · ${pages.length} 頁`}>
        {batch ? <span className="text-muted-foreground">印好後回補印頁按「印好了」</span>
          : <MarkPrintedButton cards={printedCardsOf(data.cards)} onError={(message) => toast.error(message)} />}
      </PrintToolbar>
      {batch && data.excludedCount > 0 && <BatchExcludedNotice count={data.excludedCount} unit="張" />}
      {!batch && data.excludedCount > 0 && (
        <PrintNotice>本單另有 {data.excludedCount} 盞燈未列入：已取消、成員已刪除，或後來被其他單據異動過。仍有效的燈請到該成員目前所在戶的戶頁按「印本戶安燈卡」補印。</PrintNotice>
      )}
      {pages.length === 0 && <PrintMessage>{unprintedOnly ? '沒有還沒印過的卡片' : '沒有可印的卡片'}</PrintMessage>}
      {pages.map((cards, pi) => (
        <div key={pi} className={sheetClass(pi === pages.length - 1, 'w-(--w) min-h-(--h) p-(--p) print:w-auto print:min-h-0 print:p-0')}
          style={{ '--w': mm(CARDS.sheetWidth), '--h': mm(CARDS.sheetMinHeight), '--p': mm(CARDS.sheetPadding) } as CSSProperties}>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${CARDS.columns}, 1fr)`, gridAutoRows: mm(CARDS.rowHeight), gap: mm(CARDS.gap) }}>
            {cards.map((c, i) => (
              <div key={i} className="flex flex-col items-center justify-center border border-[#333]" style={{ gap: mm(CARDS.cellGap), padding: mm(CARDS.cellPadding) }}>
                <div className="text-[#333]" style={{ fontSize: pt(CARDS.lightPt) }}>{c.shortName}{c.detail ? `　${c.detail}` : ''}</div>
                <div className="font-bold" style={{ fontSize: pt(CARDS.namePt), letterSpacing: `${CARDS.nameLetterSpacingPx}px` }}>{printName(c.name)}</div>
                <div className="text-center text-[#333]" style={{ fontSize: pt(CARDS.addrPt) }}>{c.cityDistrict}</div>
                <div className="text-center text-[#333]" style={{ fontSize: pt(CARDS.addrPt) }}>{c.address}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </PrintRoot>
  )
}
