export const STEMS = '甲乙丙丁戊己庚辛壬癸'
export const BRANCHES = '子丑寅卯辰巳午未申酉戌亥'

export const GANZHI_LIST: string[] = Array.from({ length: 60 }, (_, i) => STEMS[i % 10] + BRANCHES[i % 12])

export function ganzhiOfYear(year: number): string {
  const mod = (n: number, m: number) => ((n % m) + m) % m
  return STEMS[mod(year - 4, 10)] + BRANCHES[mod(year - 4, 12)]
}

export function isValidGanzhi(value: string): boolean {
  return GANZHI_LIST.includes(value)
}

export const rocYear = (year: number) => year - 1911

const pad = (n: number) => String(n).padStart(2, '0')

export function rocDate(iso?: string | null): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${Number(y) - 1911}/${m}/${d}`
}

export function rocDateTime(iso?: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  return `${rocYear(date.getFullYear())}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const money = (n: number) => (n < 0 ? '−' : '') + 'NT$ ' + Math.abs(n).toLocaleString('zh-Hant-TW')

const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

function validIso(y: number, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1) return undefined
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? isoOf(y, m, d) : undefined
}

/**
 * 手打的民國日期轉成西元 ISO（yyyy-mm-dd）：115/5/10、115/05/10、115-5-10、115.5.10、1150510（7 碼）、990510（6 碼，兩位數民國年），
 * 只打月日（5/10）就是今年。看不懂或不是真的日期回傳 undefined。
 */
export function parseRocDate(text: string, today = todayIso()): string | undefined {
  const t = text.trim().replace(/[－–／。．]/g, (c) => (c === '－' || c === '–' ? '-' : c === '／' ? '/' : '.'))
  let parts: number[] | undefined
  const sep = /^(\d{1,3})[/.\-\s]+(\d{1,2})[/.\-\s]+(\d{1,2})$/.exec(t)
  const monthDay = /^(\d{1,2})[/.\-\s]+(\d{1,2})$/.exec(t)
  const compact = /^(\d{2,3})(\d{2})(\d{2})$/.exec(t)
  if (sep) parts = [Number(sep[1]), Number(sep[2]), Number(sep[3])]
  else if (compact && (t.length === 6 || t.length === 7)) parts = [Number(compact[1]), Number(compact[2]), Number(compact[3])]
  else if (monthDay) parts = [rocYear(Number(today.slice(0, 4))), Number(monthDay[1]), Number(monthDay[2])]
  if (!parts || parts[0] < 1) return undefined
  return validIso(parts[0] + 1911, parts[1], parts[2])
}

/** 月曆的格子：從該月第一天所在的星期日開始，6 週 42 格，不屬於這個月的格子是 null。 */
export function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(year, month - 1, 1).getDay()
  const days = new Date(year, month, 0).getDate()
  return Array.from({ length: 42 }, (_, i) => {
    const day = i - first + 1
    return day >= 1 && day <= days ? isoOf(year, month, day) : null
  })
}
