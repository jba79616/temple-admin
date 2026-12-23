import type { HouseholdDetail, HouseholdInput, MemberInput } from '../api/types'
import { hasInvalidGanzhi } from './member'

export const NEW_HOUSEHOLD_FORM: HouseholdInput = { city: '新北市', district: null, address: '', phone: '', contactNote: '', notes: '', douHeadName: '' }
export const NEW_HEAD: MemberInput = { name: '', gender: 'M', birthMonthIsLeap: false }
/** 新增戶時「新增下一位成員」帶出的空白成員 */
export const NEW_MEMBER: MemberInput = { name: '', gender: 'M', birthMonthIsLeap: false }

export function toHouseholdForm(d: HouseholdDetail): HouseholdInput {
  return {
    city: d.city, district: d.district, address: d.address ?? '', phone: d.phone ?? '', contactNote: d.contactNote ?? '', notes: d.notes ?? '',
    douHeadName: d.douHeadName ?? '',
  }
}

export function householdLabel(d: HouseholdDetail): string {
  return `戶 ${d.householdNumber} ${d.members.find((m) => m.head)?.name ?? d.headName ?? ''}`
}

const FILLABLE: (keyof MemberInput)[] = ['name', 'city', 'district', 'address', 'phone', 'birthGanzhi', 'birthMonth', 'birthDay', 'birthHourBranch']

/** 姓名、生辰、地址、電話都沒填（性別不算）：多按了一次「新增下一位成員」留下的空白成員，存檔時略過。 */
export function isBlankMember(m: MemberInput): boolean {
  return FILLABLE.every((key) => m[key] === null || m[key] === undefined || String(m[key]).trim() === '')
}

export type NewHouseholdMembers = { ok: true; head: MemberInput; others: MemberInput[] } | { ok: false; error: string }

/** 新增戶表單的成員：第一位是戶長（姓名必填），其餘依序；整個空白的略過，填了別的欄位卻沒姓名、干支打錯就擋下。 */
export function newHouseholdMembers(people: MemberInput[]): NewHouseholdMembers {
  const [head, ...rest] = people
  if (!head || !head.name.trim()) return { ok: false, error: '請填第一位成員（戶長）的姓名' }
  for (const [i, m] of people.entries()) {
    if (i > 0 && isBlankMember(m)) continue
    if (!m.name.trim()) return { ok: false, error: `第 ${i + 1} 位成員還沒填姓名` }
    if (hasInvalidGanzhi(m)) return { ok: false, error: `第 ${i + 1} 位成員（${m.name.trim()}）的干支年不是六十甲子裡的組合` }
  }
  return { ok: true, head, others: rest.filter((m) => !isBlankMember(m)) }
}
