import { emWidth } from '@/lib/baguaCard'
import { LABELS, PT_MM } from '@/pages/print/layout'

/**
 * 帖子標籤的地址：先照原字級（15pt、字距 −2pt）排一行；放不下就以 0.5pt 為單位縮小（字距跟著照比例縮），
 * 縮到剛好一行；縮到最小字級還放不下，才用最小字級換成兩行。郵遞區號不跟著縮。
 */
export interface AddressFit {
  pt: number
  /** true：最小字級還放不下，照原本懸掛縮排換行 */
  wrap: boolean
}

/** 文字寬度，單位是字級（em），不含字距 */
export type MeasureEm = (text: string) => number

const L = LABELS

/** 地址一行可用的寬度（mm）：格寬 − 右內距 − 縮排 − 邊框與保險 */
export const ADDRESS_LENGTH = L.cellWidth - L.cellPaddingRight - L.addrIndent - L.addrFitSlack

export function fitLabelAddress(text: string, measure: MeasureEm, length = ADDRESS_LENGTH): AddressFit {
  const t = text.trim()
  // 字距照字級比例：15pt 時 −2pt
  const em = measure(t) + Array.from(t).length * (L.addrLetterSpacingPt / L.addrPt)
  for (let pt = L.addrPt; pt >= L.addrMinPt - 1e-9; pt -= L.addrFitStep) {
    if (em * pt * PT_MM <= length + 1e-9) return { pt, wrap: false }
  }
  return { pt: L.addrMinPt, wrap: true }
}

/** 字距照字級比例（pt） */
export const addressLetterSpacingPt = (pt: number) => (L.addrLetterSpacingPt * pt) / L.addrPt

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
