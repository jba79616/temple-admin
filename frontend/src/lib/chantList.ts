import type { ChantPerson } from '../api/types'
import { emWidth } from './baguaCard'

/**
 * 頌經名冊一列要印的字，照範本的欄：序號、窄欄、姓名、干支「年」、月「月」、日「日」、時「時生」。
 * 月、日照疏文名單寫阿拉伯數字（範本日欄只有 9 個字寬，36pt 放不下「初九」兩個國字），閏月前面加「閏」。
 * 生辰哪一格沒有就印「吉」：吉年、吉月、吉日、吉時生，跟申報單、文疏、戶籍資料一樣（2026-12-17 主人：沒有的我們都是補吉）。
 */
/** 生辰空值印「吉」，同其他報表。 */
const UNKNOWN = '吉'

export interface ChantRow {
  number: string
  marker: string
  name: string
  year: string
  month: string
  day: string
  hour: string
}

/**
 * 範本第二欄（窄欄）的用途還在問主人，先空著。之後要印信士／信女或性別，改這裡就好，例如：
 * `gender === 'M' ? '信士' : gender === 'F' ? '信女' : ''`（性別空白的仍留白）。
 */
export function chantMarker(_person: Pick<ChantPerson, 'gender'>): string {
  return ''
}

export function chantRow(p: ChantPerson): ChantRow {
  return {
    number: p.number === null ? '' : String(p.number),
    marker: chantMarker(p),
    name: p.name,
    year: p.ganzhi ?? UNKNOWN,
    month: p.month ? (p.leap ? '閏' : '') + p.month : UNKNOWN,
    day: p.day ? String(p.day) : UNKNOWN,
    hour: p.hour ?? UNKNOWN,
  }
}

/** 欄寬放得下就用原本字級，放不下就縮到剛好（不小於 minPt），跟 Excel 範本一樣一列一行不折行。 */
export function fitPt(text: string, widthMm: number, pt: number, minPt: number, ptMm: number): number {
  const em = emWidth(text)
  if (em === 0) return pt
  const fit = widthMm / (em * ptMm)
  return Math.max(minPt, Math.min(pt, Math.floor(fit * 10) / 10))
}
