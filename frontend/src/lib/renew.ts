import type { LightType, MemberView, RecordView } from '../api/types'
import { cellKey, fillHousehold, statusOf, type Cells } from './cells'

/** 還在用的太歲燈（一般燈、標了太歲）。 */
export const taisuiLightTypes = (types: LightType[]) => types.filter((t) => t.category === 'GENERAL' && t.taisui && t.active)

/**
 * 犯太歲建議：今年犯太歲的在籍成員，太歲燈還沒安（也沒在本次取消）的勾成本次新增。
 * 「套用建議」和「照去年」共用這一套。
 */
export function suggestTaisui(cells: Cells, members: Pick<MemberView, 'id' | 'taisui'>[], types: LightType[]): { cells: Cells; added: string[] } {
  const ids = members.filter((m) => m.taisui).map((m) => m.id)
  let next = cells
  const added: string[] = []
  taisuiLightTypes(types).forEach((t) => {
    const result = fillHousehold(next, ids, t.id)
    next = result.cells
    added.push(...result.added)
  })
  return { cells: next, added }
}

export interface RenewPlan {
  cells: Cells
  /** 照去年帶入的格子（光明、文昌，和去年有斗型的八卦斗） */
  added: string[]
  /** 改用今年犯太歲建議勾的太歲燈 */
  taisui: string[]
  /** 去年有安斗、但沒有斗型（115 年以前的舊資料）的成員：不勾、等櫃台選斗型 */
  baguaToPick: number[]
}

const isBagua = (t: LightType) => t.category === 'BAGUA'

/**
 * 照去年：把去年這戶每個人安的燈帶成本次新增（還沒存）。
 * - 只看現在在籍的成員；已刪除的略過。
 * - 今年已經安的、本次新增的、本次取消的格子都不動，不重複收費。
 * - 太歲燈不照去年，改用今年犯太歲的建議（同「套用建議」）。
 * - 八卦斗：去年那一型現在還能安就帶同一型；去年的是停用的「八卦轉運斗（舊資料）」或停用的斗型，
 *   不知道今年要哪一型，就只記「去年有斗」，留給櫃台按 B 選。今年已經有任何一型斗（含本次新增、取消）的人不動。
 * - 去年的燈種現在停用了（不能新安），略過。
 */
export function renewFromLastYear(cells: Cells, members: Pick<MemberView, 'id' | 'taisui'>[], types: LightType[], lastYear: RecordView[]): RenewPlan {
  const typeById = new Map(types.map((t) => [t.id, t]))
  const memberIds = new Set(members.map((m) => m.id))
  const baguaIds = types.filter(isBagua).map((t) => t.id)
  const hasBaguaThisYear = (memberId: number) => baguaIds.some((id) => statusOf(cells, memberId, id) !== 'none')

  const next = { ...cells }
  const added: string[] = []
  const baguaToPick = new Set<number>()
  const sorted = [...lastYear].sort((a, b) => (typeById.get(a.lightTypeId)?.sortOrder ?? 0) - (typeById.get(b.lightTypeId)?.sortOrder ?? 0))
  sorted.forEach((r) => {
    const t = typeById.get(r.lightTypeId)
    if (!t || !memberIds.has(r.memberId)) return
    if (t.category === 'GENERAL' && t.taisui) return
    if (isBagua(t)) {
      if (hasBaguaThisYear(r.memberId)) return
      if (!t.active) { baguaToPick.add(r.memberId); return }
    } else if (!t.active) {
      return
    }
    const key = cellKey(r.memberId, r.lightTypeId)
    if (next[key] !== undefined) return
    next[key] = 'add'
    added.push(key)
  })
  // 同一人去年既有舊資料斗、又有能帶的斗型時，已經帶了斗型，就不用再提醒選
  const toPick = [...baguaToPick].filter((id) => !baguaIds.some((b) => next[cellKey(id, b)] === 'add'))
  const taisui = suggestTaisui(next, members, types)
  return { cells: taisui.cells, added, taisui: taisui.added, baguaToPick: toPick }
}

/** 照去年會動到幾處：新勾的格子＋要選斗型的人。0 就是沒有東西可帶。 */
export const renewSize = (plan: RenewPlan) => plan.added.length + plan.taisui.length + plan.baguaToPick.length
