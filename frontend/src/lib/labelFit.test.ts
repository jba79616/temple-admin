import { describe, expect, it } from 'vitest'
import { emWidth } from './baguaCard'
import { ADDRESS_LENGTH, addressLetterSpacingPt, addressLines, fitLabelAddress } from './labelFit'
import { LABELS, PT_MM } from '@/pages/print/layout'

/** 15pt、字距 −2pt 時每個中文字 13pt 寬 */
const cjk = (n: number) => '中'.repeat(n)
const perLine = Math.floor(ADDRESS_LENGTH / (13 * PT_MM))

describe('帖子標籤地址：固定 15pt，一行放不下換第二行，三行以上才縮字', () => {
  it('可用寬度是格寬 105 − 右內距 5.4 − 縮排 19.1 − 保險 0.6', () => {
    expect(ADDRESS_LENGTH).toBeCloseTo(79.9, 6)
  })

  it('一行、兩行都照 15pt，不縮字', () => {
    expect(fitLabelAddress(cjk(perLine), emWidth)).toEqual({ pt: 15, lines: 1 })
    expect(fitLabelAddress(cjk(perLine + 1), emWidth)).toEqual({ pt: 15, lines: 2 })
    expect(fitLabelAddress(cjk(perLine * 2), emWidth)).toEqual({ pt: 15, lines: 2 })
    expect(fitLabelAddress('臺北市中正區中華路2段313巷1之18號', emWidth)).toEqual({ pt: 15, lines: 1 })
    expect(fitLabelAddress('臺北市信義區永春里忠孝東路五段790巷62弄6號4樓', emWidth)).toEqual({ pt: 15, lines: 2 })
  })

  it('15pt 要三行才縮字，縮到剛好兩行', () => {
    const fit = fitLabelAddress(cjk(perLine * 2 + 1), emWidth)
    expect(fit.pt).toBe(14.5)
    expect(fit.lines).toBe(2)
  })

  it('門牌號碼不拆開：放不下就整串換到下一行', () => {
    const head = cjk(perLine - 1)
    expect(addressLines(head + '中', emWidth, 15)).toBe(1)
    expect(addressLines(head + '123', emWidth, 15)).toBe(2)
  })

  it('縮到最小字級還排不進兩行，停在最小字級；字距照字級比例', () => {
    expect(fitLabelAddress(cjk(200), emWidth)).toEqual({ pt: LABELS.addrMinPt, lines: expect.any(Number) })
    expect(fitLabelAddress(cjk(200), emWidth).lines).toBeGreaterThan(2)
    expect(addressLetterSpacingPt(15)).toBe(-2)
    expect(addressLetterSpacingPt(12)).toBeCloseTo(-1.6, 9)
  })
})
