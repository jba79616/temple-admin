import type { HouseholdDetail, HouseholdSummary, MemberInput, MemberView } from '../api/types'
import { BRANCHES, GANZHI_LIST, isValidGanzhi, rocYear, STEMS } from './roc'

const ZODIAC: Record<string, string> = { 子: '鼠', 丑: '牛', 寅: '虎', 卯: '兔', 辰: '龍', 巳: '蛇', 午: '馬', 未: '羊', 申: '猴', 酉: '雞', 戌: '狗', 亥: '豬' }

export function toMemberInput(m: MemberView): MemberInput {
  return { name: m.name, gender: m.gender, city: m.city, district: m.district, address: m.address, phone: m.phone, birthGanzhi: m.birthGanzhi,
    birthMonth: m.birthMonth, birthMonthIsLeap: m.birthMonthIsLeap, birthDay: m.birthDay, birthHourBranch: m.birthHourBranch }
}

export function isMemberDirty(form: MemberInput | null, member: MemberView | null): boolean {
  return form !== null && member !== null && JSON.stringify(form) !== JSON.stringify(toMemberInput(member))
}

export function hasInvalidGanzhi(form: MemberInput): boolean {
  return !!form.birthGanzhi && !isValidGanzhi(form.birthGanzhi)
}

export function isMemberSavable(form: MemberInput, dirty: boolean): boolean {
  return dirty && !!form.name.trim() && !hasInvalidGanzhi(form)
}

export function zodiacOf(birthGanzhi: string | null | undefined): string {
  return birthGanzhi && isValidGanzhi(birthGanzhi) ? ZODIAC[birthGanzhi[1]] : '—'
}

export function birthPreview(form: MemberInput): string {
  return `${form.birthGanzhi || '吉'}年 ${form.birthMonthIsLeap ? '閏' : ''}${form.birthMonth ?? '吉'}月 ${form.birthDay ?? '吉'}日 ${form.birthHourBranch ?? '吉'}時 生`
}

export function savedMemberMessage(updated: MemberView): string {
  return `已儲存。生肖 ${updated.zodiac ?? '—'}，${updated.taisui ? `${updated.taisui}，矩陣會提示太歲燈。` : '不犯太歲。'}`
}

export function otherMembers(household: HouseholdDetail, member: MemberView): MemberView[] {
  return household.members.filter((m) => m.id !== member.id)
}

export function moveTargets(found: HouseholdSummary[], currentHouseholdId: number): HouseholdSummary[] {
  return found.filter((h) => h.id !== currentHouseholdId)
}

export function moveConfirmText(member: MemberView, target: HouseholdSummary): string {
  return `把 ${member.name} 移到戶 ${target.householdNumber} ${target.headName ?? ''}？今年已安的燈會跟著過去，歷年紀錄保留。`
}

export function withBirthMonth(value: MemberInput, raw: string): MemberInput {
  return { ...value, birthMonth: raw ? Number(raw) : null, birthMonthIsLeap: raw ? value.birthMonthIsLeap : false }
}


/** 時辰對應的鐘點，例如 子 → 23–1 點、丑 → 1–3 點。 */
export function hourRange(branch: string): string {
  const i = BRANCHES.indexOf(branch)
  return i < 0 ? '' : `${(2 * i + 23) % 24}–${2 * i + 1} 點`
}

/**
 * 時辰欄打的字：地支（「子」「子時」）、鐘點（0–23，可帶分鐘「5:30」，23 點與 0 點都是子時），空白或「吉」＝吉時。
 * 回傳地支、null（吉）或 undefined（看不懂）。
 */
export function parseHour(raw: string): string | null | undefined {
  const text = raw.trim().replace(/時$/, '')
  if (text === '' || text === '吉') return null
  if (text.length === 1 && BRANCHES.includes(text)) return text
  const clock = /^(\d{1,2})(?:[:：]\d{1,2})?(?:點)?$/.exec(text)
  if (!clock) return undefined
  const hour = Number(clock[1])
  if (hour > 23) return undefined
  return BRANCHES[Math.floor((hour + 1) / 2) % 12]
}

/**
 * 干支年的下拉：打天干（「甲」）列出六個甲年、打地支（「子」）列出五個子年、打兩個字就是那一個，照六十甲子的順序。
 * 「台」不會出現在這裡，不用正規化。
 */
export function ganzhiOptions(query: string): string[] {
  const q = query.trim()
  if (!q) return []
  if (q.length === 1 && STEMS.includes(q)) return GANZHI_LIST.filter((g) => g[0] === q)
  if (q.length === 1 && BRANCHES.includes(q)) return GANZHI_LIST.filter((g) => g[1] === q)
  return GANZHI_LIST.filter((g) => g === q)
}

/** 這個干支最近兩次是民國幾年（不晚於 thisYear），幫忙對照身分證上的出生年，例如 甲子 → 「民國 73、13 年」。 */
export function ganzhiRocYears(ganzhi: string, thisYear = new Date().getFullYear()): string {
  const i = GANZHI_LIST.indexOf(ganzhi)
  if (i < 0) return ''
  const latest = thisYear - ((((thisYear - 4 - i) % 60) + 60) % 60)
  const years = [latest, latest - 60].filter((y) => y >= 1912).map(rocYear)
  return years.length ? `民國 ${years.join('、')} 年` : ''
}

/** 時辰下拉一次列出的全部：十二時辰加吉時。 */
export const HOUR_CHOICES: (string | null)[] = [...BRANCHES.split(''), null]
