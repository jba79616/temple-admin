import type { BaguaCard } from '../api/types'

/** 1pt = 25.4/72 mm */
const PT_MM = 25.4 / 72
/** 系統的生辰空值一律印「吉」，與申報單、八卦轉運斗一致。 */
const UNKNOWN = '吉'

// ---------------------------------------------------------------------------
// A4 擺法

export interface CardGrid {
  /** true：卡片直放（寬 45、高 58） */
  rotated: boolean
  columns: number
  rows: number
  perPage: number
  /** 卡片在紙上的寬高（mm），直放時兩邊對調 */
  cardWidth: number
  cardHeight: number
  /** 整組置中後的左右、上下留白（mm） */
  marginX: number
  marginY: number
}

function gridOf(paperW: number, paperH: number, cardW: number, cardH: number, minMargin: number, rotated: boolean): CardGrid {
  const columns = Math.floor((paperW - 2 * minMargin + 1e-9) / cardW)
  const rows = Math.floor((paperH - 2 * minMargin + 1e-9) / cardH)
  return {
    rotated, columns, rows, perPage: columns * rows, cardWidth: cardW, cardHeight: cardH,
    marginX: (paperW - columns * cardW) / 2, marginY: (paperH - rows * cardH) / 2,
  }
}

/** 兩種擺法（卡片橫放、直放）都算，取一張紙放得最多的；一樣多時用橫放，卡片內容不用轉向。 */
export function cardGridOptions(paper: { width: number; height: number }, card: { width: number; height: number }, minMargin: number): CardGrid[] {
  return [
    gridOf(paper.width, paper.height, card.width, card.height, minMargin, false),
    gridOf(paper.width, paper.height, card.height, card.width, minMargin, true),
  ]
}

export function cardGrid(paper: { width: number; height: number }, card: { width: number; height: number }, minMargin: number): CardGrid {
  const [flat, rotated] = cardGridOptions(paper, card, minMargin)
  return rotated.perPage > flat.perPage ? rotated : flat
}

// ---------------------------------------------------------------------------
// 男女分開印：男女用不同顏色的紙，同一張紙上不能混

/** 網址的 gender：男、女、性別未填 */
export type CardGender = 'M' | 'F' | 'NONE'

export const GENDER_ORDER: CardGender[] = ['M', 'F', 'NONE']
export const GENDER_LABELS: Record<CardGender, string> = { M: '男', F: '女', NONE: '性別未填' }

export const genderOf = (card: Pick<BaguaCard, 'gender'>): CardGender => card.gender ?? 'NONE'

export function parseGender(value: string | null): CardGender | null {
  return value === 'M' || value === 'F' || value === 'NONE' ? value : null
}

/** 列印頁網址加上性別；不帶就男、女、性別未填各從新的一頁開始印在同一份裡。 */
export const withGender = (path: string, gender?: CardGender) => (gender ? `${path}&gender=${gender}` : path)

/** 照男、女、性別未填分組，組內維持原本的順序；沒有卡片的組不列。 */
export function groupsByGender<T extends Pick<BaguaCard, 'gender'>>(cards: T[]): { gender: CardGender; cards: T[] }[] {
  return GENDER_ORDER.map((gender) => ({ gender, cards: cards.filter((c) => genderOf(c) === gender) })).filter((g) => g.cards.length > 0)
}

export function pagesOf<T>(cards: T[], perPage: number): T[][] {
  const pages: T[][] = []
  for (let i = 0; i < cards.length; i += perPage) pages.push(cards.slice(i, i + perPage))
  return pages
}

/** 裁切線的位置（mm，從紙的左上角算）：每一欄、每一列的邊。 */
export function cutPositions(grid: CardGrid): { xs: number[]; ys: number[] } {
  return {
    xs: Array.from({ length: grid.columns + 1 }, (_, i) => grid.marginX + i * grid.cardWidth),
    ys: Array.from({ length: grid.rows + 1 }, (_, i) => grid.marginY + i * grid.cardHeight),
  }
}

// ---------------------------------------------------------------------------
// 字寬估算與「先縮字、再換行」

/**
 * 換行的最小單位：連在一起的半形英數（門牌號碼、英文字）不拆開，中文一個字一個單位。
 * 空白跟著前一個單位，行首不會是空白。
 */
export function tokensOf(text: string): string[] {
  return text.match(/[0-9A-Za-z.,'#&/()-]+\s*|\S\s*|\s+/gu) ?? []
}

/**
 * 楷體（霞鶩文楷 TC）的字寬，單位是字級（em）：在瀏覽器量的，中文與全形 1、數字 0.6、大寫 0.65、小寫 0.52、
 * 空白與標點 0.35。比申報單「半形一律 0.5」的估法準，門牌號碼多的長地址才不會估短而被裁掉。
 */
export function charEm(c: string): number {
  const code = c.codePointAt(0) ?? 0
  if (code >= 0x2e80 && !(code >= 0xff61 && code <= 0xffdc)) return 1
  if (/[0-9]/.test(c)) return 0.6
  if (/[A-Z]/.test(c)) return 0.66
  if (/[a-z]/.test(c)) return 0.53
  if (/[\s.,:;'"()\-/]/.test(c)) return 0.36
  return 0.6
}

export const emWidth = (text: string) => Array.from(text).reduce((sum, c) => sum + charEm(c), 0)

function wrapTokens(tokens: string[], limit: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const t of tokens) {
    if (line && emWidth(line.trimEnd()) + emWidth(t.trimEnd()) > limit + 1e-9) {
      lines.push(line.trimEnd())
      line = ''
    }
    line += t
  }
  if (line.trim()) lines.push(line.trimEnd())
  return lines
}

/** n 行時各行盡量一樣長：從平均長度往上找，第一個能排成 n 行以內的寬度。 */
function balance(tokens: string[], count: number, limit: number): string[] {
  const total = emWidth(tokens.join('').trimEnd())
  for (let l = Math.ceil((total / count) * 2) / 2; l < limit; l += 0.5) {
    const lines = wrapTokens(tokens, l)
    if (lines.length <= count) return lines
  }
  return wrapTokens(tokens, limit)
}

export interface TextFit {
  pt: number
  lines: string[]
}

export interface FitOptions {
  /** 一行可用的寬度（mm） */
  length: number
  maxPt: number
  minPt: number
  /** 原字級可以排幾行；姓名、項目名、生辰是 1 行，住址是 2 行 */
  maxLines: number
  /** 各行盡量一樣長（姓名）；不設就是一行排滿再換下一行（住址） */
  balanced?: boolean
  /** 自訂字寬（例如生辰各段之間的空隙也要算進去） */
  em?: (text: string) => number
}

/**
 * 先縮字、再換行，跟八卦轉運斗長名字同一個原則：
 * 原字級排得進 maxLines 行就照印；排不進以 0.5pt 為單位縮小，縮到剛好排得進；
 * 縮到 minPt 還排不進，才用 minPt 多換幾行（姓名各行盡量一樣長）。
 */
export function fitText(text: string, o: FitOptions): TextFit {
  const tokens = tokensOf(text.trim())
  if (tokens.length === 0) return { pt: o.maxPt, lines: [] }
  const measure = o.em ?? emWidth
  for (let pt = o.maxPt; pt >= o.minPt - 1e-9; pt -= 0.5) {
    const perLine = o.length / (pt * PT_MM)
    if (o.maxLines === 1) {
      if (measure(text.trim()) <= perLine + 1e-9) return { pt, lines: [text.trim()] }
      continue
    }
    const lines = wrapTokens(tokens, perLine)
    if (lines.length <= o.maxLines) return { pt, lines: o.balanced ? balance(tokens, lines.length, perLine) : lines }
  }
  const perLine = o.length / (o.minPt * PT_MM)
  const lines = wrapTokens(tokens, perLine)
  return { pt: o.minPt, lines: o.balanced ? balance(tokens, lines.length, perLine) : lines }
}

/**
 * 住址：跟安燈卡一樣在縣市鄉鎮後面換行，街路太長再往下折；這樣排比接成一串多一行，
 * 所以同一個字級排不進 maxLines 行時，改成整串接著排（例如最長的「臺北市中正區永功里14鄰泉州街20巷25弄24號5樓」），
 * 兩種都排不進才縮字，縮到 minPt 還排不進就多折幾行。
 */
export function fitAddress(cityDistrict: string, street: string, o: Omit<FitOptions, 'balanced' | 'em'>): TextFit {
  const head = cityDistrict.trim()
  const tail = street.trim()
  const whole = head + tail
  if (!head || !tail) return fitText(whole, o)
  const split = (pt: number) => {
    const perLine = o.length / (pt * PT_MM)
    return [...wrapTokens(tokensOf(head), perLine), ...wrapTokens(tokensOf(tail), perLine)]
  }
  const joined = (pt: number) => wrapTokens(tokensOf(whole), o.length / (pt * PT_MM))
  for (let pt = o.maxPt; pt >= o.minPt - 1e-9; pt -= 0.5) {
    const s = split(pt)
    if (s.length <= o.maxLines) return { pt, lines: s }
    const j = joined(pt)
    if (j.length <= o.maxLines) return { pt, lines: j }
  }
  return { pt: o.minPt, lines: joined(o.minPt) }
}

// ---------------------------------------------------------------------------
// 生辰與住址

/** 生辰一段：value 是資料（黑字），label 是「年」「月」「日」「時生」（紅字，像原卡預印的欄位名）。 */
export interface BirthPart {
  value: string
  label: string
}

/** 生辰格式跟申報單、八卦轉運斗一樣：干支「年」、閏、月「月」、日「日」、時辰「時生」，空白印「吉」。 */
export function birthParts(c: Pick<BaguaCard, 'ganzhi' | 'leap' | 'month' | 'day' | 'hour'>): BirthPart[] {
  return [
    { value: c.ganzhi ?? UNKNOWN, label: '年' },
    { value: (c.leap ? '閏' : '') + (c.month ?? UNKNOWN), label: '月' },
    { value: String(c.day ?? UNKNOWN), label: '日' },
    { value: c.hour ?? UNKNOWN, label: '時生' },
  ]
}

export const birthText = (parts: BirthPart[]) => parts.map((p) => p.value + p.label).join('')
