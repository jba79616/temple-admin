import type { PrintBatch, PrintBatchSource, PrintKind, ReprintFilter } from '../api/types'
import { lunarDateOf, wenshuDateQuery, type WenshuDates } from './wenshu'

export const KIND_ORDER: PrintKind[] = ['CARD', 'BAGUA_CARD', 'WENSHU', 'NAME_LIST', 'CHANT']

/** 每種單子印在哪一頁、用什麼紙，給補印頁說明。 */
export const KIND_HINTS: Record<PrintKind, string> = {
  CARD: '一盞燈一張，A4 一頁 21 張',
  BAGUA_CARD: '一項八卦斗一張，A4 一頁 18 張',
  WENSHU: '一項八卦斗一張，A4 橫印直書',
  NAME_LIST: '光明、文昌、太歲、八卦各一份，一戶一張',
  CHANT: '每份接續原名冊的序號，補印的人依姓氏筆畫排',
}

export const SOURCE_LABELS: Record<PrintBatchSource, string> = {
  INITIAL: '上線時轉入',
  LEGACY: '舊資料匯入',
  PAGE: '整年列印頁',
  REPRINT: '補印頁',
  ALL: '全部標成已印',
}

/** 疏文頁尾的天運年、文疏的今涓與天運：跟列印首頁一樣在按下去當下帶進網址，直接轉 PDF 時伺服器才不會自己重算。 */
export function wenshuDefaults(prayerMonth: string, today = new Date()): WenshuDates {
  const ritual = lunarDateOf(today)
  return { ritual, petition: { year: ritual.year, month: prayerMonth, day: '' } }
}

/** 一批的列印頁網址：就是原本的列印頁，多帶 batch。 */
export function batchPrintPath(batch: Pick<PrintBatch, 'id' | 'kind'>, prayerMonth = '', today = new Date()): string {
  const id = batch.id
  switch (batch.kind) {
    case 'CARD': return `/print/cards?batch=${id}`
    case 'BAGUA_CARD': return `/print/bagua-cards?batch=${id}`
    case 'WENSHU': return `/print/wenshu?batch=${id}&${wenshuDateQuery(wenshuDefaults(prayerMonth, today))}`
    case 'NAME_LIST': {
      const year = lunarDateOf(today).year
      return `/print/name-list?batch=${id}${year ? `&${new URLSearchParams({ petitionYear: year })}` : ''}`
    }
    case 'CHANT': return `/print/chant-list?batch=${id}`
  }
}

/** 「12, 15 20」「12、15」都可以；看不懂回 null。 */
export function parseHouseholds(text: string): number[] | null {
  const parts = text.split(/[\s,，、;；]+/).filter(Boolean)
  if (parts.length === 0) return null
  const numbers = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN))
  return numbers.every((n) => Number.isInteger(n) && n > 0) ? numbers : null
}

/** 找人方式填好了沒（日期起訖、戶號都要合法才查）。 */
export function filterReady(filter: ReprintFilter): boolean {
  if (filter.mode === 'REGISTERED') return !!filter.from && !!filter.to && filter.from <= filter.to
  if (filter.mode === 'HOUSEHOLD') return !!filter.households?.length
  return true
}

/** 名冊新編的序號範圍「1433～1440 號」。 */
export function chantRangeText(batch: Pick<PrintBatch, 'chantFrom' | 'chantTo'>): string {
  if (batch.chantFrom === null || batch.chantTo === null) return ''
  return batch.chantFrom === batch.chantTo ? `第 ${batch.chantFrom} 號` : `第 ${batch.chantFrom}～${batch.chantTo} 號`
}

/** 一批的張數說明：「12 張（新印 10）」。 */
export function batchCountText(batch: Pick<PrintBatch, 'count' | 'newCount' | 'unit' | 'status'>): string {
  const count = `${batch.count} ${batch.unit}`
  if (batch.newCount === batch.count) return count
  if (batch.newCount === 0) return `${count}（都是重印）`
  return `${count}（${batch.status === 'PENDING' ? '還沒印過' : '新印'} ${batch.newCount}）`
}
