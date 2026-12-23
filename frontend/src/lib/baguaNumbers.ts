import type { LightType } from '../api/types'
import type { CellStatus } from './cells'

/** 八卦轉運斗的編號（legacy_code 01～22）；不是數字的（舊資料的 bagua）沒有編號，回傳 null。 */
export function baguaNumber(t: Pick<LightType, 'legacyCode'>): number | null {
  return t.legacyCode && /^\d+$/.test(t.legacyCode) ? Number(t.legacyCode) : null
}

/** 畫面上的編號，固定兩位：06；沒有編號是空字串。 */
export function baguaNo(t: Pick<LightType, 'legacyCode'>): string {
  const n = baguaNumber(t)
  return n === null ? '' : String(n).padStart(2, '0')
}

export interface BaguaNumbers {
  /** 對到的斗，照輸入順序，重複的只算一次 */
  types: LightType[]
  /** 對不到編號的（照輸入的字，全形已轉半形） */
  unknown: string[]
  /** 有這個編號，但燈種已停用、這位成員也沒安，不能新安 */
  inactive: LightType[]
}

/** 把「6 12、３」這樣的一串編號對成斗。分隔：半形／全形空格、半形／全形逗號、頓號；6 和 06 一樣，全形數字也可以。 */
export function parseBaguaNumbers(text: string, bagua: LightType[], status: (t: LightType) => CellStatus): BaguaNumbers {
  const result: BaguaNumbers = { types: [], unknown: [], inactive: [] }
  // NFKC：全形數字、全形逗號、全形空格都轉成半形
  for (const token of text.normalize('NFKC').split(/[\s,、]+/).filter(Boolean)) {
    const found = /^\d+$/.test(token) ? bagua.filter((t) => baguaNumber(t) === Number(token)) : []
    const usable = found.find((t) => t.active || status(t) !== 'none')
    const [list, item]: [unknown[], unknown] = usable ? [result.types, usable] : found[0] ? [result.inactive, found[0]] : [result.unknown, token]
    if (!list.includes(item)) list.push(item)
  }
  return result
}

/** 不能套用的編號，留在格子裡讓人改。 */
export const rejectedText = (r: BaguaNumbers) => [...r.unknown, ...r.inactive.map(baguaNo)].join(' ')

export function rejectedMessage(r: BaguaNumbers): string {
  return [
    r.unknown.length ? `沒有這個編號：${r.unknown.join('、')}` : '',
    r.inactive.length ? `已停用，不能新安：${r.inactive.map((t) => `${baguaNo(t)} ${t.name}`).join('、')}` : '',
  ].filter(Boolean).join('；')
}
