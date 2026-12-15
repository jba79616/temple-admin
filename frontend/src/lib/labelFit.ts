import { emWidth, tokensOf } from '@/lib/baguaCard'
import { LABELS, PT_MM } from '@/pages/print/layout'

/**
 * 帖子標籤的地址：固定 15pt、字距 −2pt，一行放不下就換到第二行（姓名位置不動）。
 * 只有 15pt 要排到三行以上時（116 年名單沒有這種資料），才以 0.5pt 為單位縮小到排得進兩行，字距照比例縮，最小 addrMinPt；
 * 再放不下的部分被地址框裁掉，不會壓到姓名或超出格子。
 */
export interface AddressFit {
  pt: number
  /** 這個字級排出來幾行 */
  lines: number
}

/** 文字寬度，單位是字級（em），不含字距 */
export type MeasureEm = (text: string) => number

const L = LABELS

/** 地址每一行可用的寬度（mm）：格寬 − 右內距 − 縮排 − 邊框與保險；第二行懸掛縮排，寬度一樣 */
export const ADDRESS_LENGTH = L.cellWidth - L.cellPaddingRight - L.addrIndent - L.addrFitSlack

/** 字距照字級比例（pt），15pt 時 −2pt */
export const addressLetterSpacingPt = (pt: number) => (L.addrLetterSpacingPt * pt) / L.addrPt

/** 在這個字級排幾行：門牌號碼等連在一起的半形英數不拆開，跟瀏覽器換行一樣 */
export function addressLines(text: string, measure: MeasureEm, pt: number, length = ADDRESS_LENGTH): number {
  const spacingEm = L.addrLetterSpacingPt / L.addrPt
  const width = (s: string) => (measure(s) + Array.from(s).length * spacingEm) * pt * PT_MM
  let lines = 0
  let line = ''
  for (const t of tokensOf(text.trim())) {
    if (line && width(line.trimEnd() + t.trimEnd()) > length + 1e-9) {
      lines++
      line = ''
    }
    line += t
  }
  return line.trim() ? lines + 1 : lines
}

export function fitLabelAddress(text: string, measure: MeasureEm, length = ADDRESS_LENGTH): AddressFit {
  let lines = 0
  for (let pt = L.addrPt; pt >= L.addrMinPt - 1e-9; pt -= L.addrFitStep) {
    lines = addressLines(text, measure, pt, length)
    if (lines <= L.addrLines) return { pt, lines }
  }
  return { pt: L.addrMinPt, lines }
}

/**
 * 用瀏覽器實際的楷體量字寬（canvas measureText，跟排版用同一個字型檔）；沒有 OffscreenCanvas（例如測試環境）
 * 就用 baguaCard 的字寬估算。要先等字型載入，不然量到的是備用字型。
 */
export async function browserMeasure(): Promise<MeasureEm> {
  const family = (typeof getComputedStyle === 'function' && getComputedStyle(document.documentElement).getPropertyValue('--font-kai').trim())
    || "'Temple Kai', serif"
  if (typeof OffscreenCanvas === 'undefined') return emWidth
  const ctx = new OffscreenCanvas(1, 1).getContext('2d')
  if (!ctx) return emWidth
  try {
    await document.fonts.load(`100px ${family}`)
  } catch {
    return emWidth
  }
  ctx.font = `100px ${family}`
  return (text: string) => ctx.measureText(text).width / 100
}
