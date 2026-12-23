import type { DuplicateGroup, DuplicateLevel } from '../api/types'

export const DUPLICATE_LEVEL: Record<DuplicateLevel, string> = { LIKELY: '很可能', POSSIBLE: '可能' }

const REASON = { BIRTH: '姓名和生辰（年月日）相同', ADDRESS: '姓名和地址相同' } as const

/** 判斷理由；三人以上而且只有其中幾位相同時，寫出是哪幾戶。 */
export function reasonTexts(g: DuplicateGroup): string[] {
  return g.reasons.map((r) => {
    if (r.memberIds.length === g.people.length) return REASON[r.kind]
    const numbers = [...new Set(g.people.filter((p) => r.memberIds.includes(p.id)).map((p) => p.householdNumber))]
    return `戶 ${numbers.join('、')}：${REASON[r.kind]}`
  })
}

export const isSameHousehold = (g: DuplicateGroup) => new Set(g.people.map((p) => p.householdId)).size === 1
