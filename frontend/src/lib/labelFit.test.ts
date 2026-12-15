import { describe, expect, it } from 'vitest'
import { emWidth } from './baguaCard'
import { ADDRESS_LENGTH, addressLetterSpacingPt, fitLabelAddress } from './labelFit'
import { PT_MM } from '@/pages/print/layout'

/** 15pt、字距 −2pt 時每個中文字 13pt 寬 */
const cjk = (n: number) => '中'.repeat(n)
const fits15 = Math.floor(ADDRESS_LENGTH / (13 * PT_MM))

describe('帖子標籤地址：先縮字、最小 12pt、還放不下才換行', () => {
  it('可用寬度是格寬 105 − 右內距 5.4 − 縮排 19.1 − 保險 0.6', () => {
    expect(ADDRESS_LENGTH).toBeCloseTo(79.9, 6)
  })

  it('放得下一行就照 15pt', () => {
    expect(fitLabelAddress(cjk(fits15), emWidth)).toEqual({ pt: 15, wrap: false })
    expect(fitLabelAddress('臺北市中正區中華路2段313巷1之18號', emWidth)).toEqual({ pt: 15, wrap: false })
  })

  it('多一個字就以 0.5pt 縮到剛好一行', () => {
    // 字寬隨字級等比例縮：n 個字在 pt 時寬 n × pt × 13/15
    const n = fits15 + 1
    const fit = fitLabelAddress(cjk(n), emWidth)
    expect(fit.wrap).toBe(false)
    expect(fit.pt).toBeLessThan(15)
    expect(n * fit.pt * (13 / 15) * PT_MM).toBeLessThanOrEqual(ADDRESS_LENGTH)
    expect(n * (fit.pt + 0.5) * (13 / 15) * PT_MM).toBeGreaterThan(ADDRESS_LENGTH)
  })

  it('縮到 12pt 還放不下才換行，字級停在 12pt', () => {
    const n = Math.floor(ADDRESS_LENGTH / (12 * (13 / 15) * PT_MM))
    expect(fitLabelAddress(cjk(n), emWidth)).toEqual({ pt: 12, wrap: false })
    expect(fitLabelAddress(cjk(n + 1), emWidth)).toEqual({ pt: 12, wrap: true })
  })

  it('用量出來的字寬（量測函式），字距照字級比例', () => {
    expect(fitLabelAddress('abc', () => 100)).toEqual({ pt: 12, wrap: true })
    expect(addressLetterSpacingPt(15)).toBe(-2)
    expect(addressLetterSpacingPt(12)).toBeCloseTo(-1.6, 9)
  })
})
