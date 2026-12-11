import { describe, expect, it } from 'vitest'
import { BAGUA_CARD } from '../pages/print/layout'
import {
  birthParts, birthText, cardGrid, cardGridOptions, charEm, cutPositions, emWidth, fitAddress, fitText, pagesOf, tokensOf,
  verticalBirthEm, verticalCardAddress,
} from './baguaCard'

const PT_MM = 25.4 / 72
const A4 = { width: BAGUA_CARD.paperWidth, height: BAGUA_CARD.paperHeight }
const CARD = { width: BAGUA_CARD.cardWidth, height: BAGUA_CARD.cardHeight }

describe('cardGrid（A4 放幾張）', () => {
  it('compares both ways and picks 58 wide × 45 high, 3 × 6 = 18 a page, centred with at least 5mm all round', () => {
    const [flat, rotated] = cardGridOptions(A4, CARD, BAGUA_CARD.minMargin)
    expect(flat).toMatchObject({ rotated: false, columns: 3, rows: 6, perPage: 18 })
    // 直放 4 × 5 要 290mm 高，上下只剩 3.5mm，比 5mm 少，所以只能 4 × 4
    expect(rotated).toMatchObject({ rotated: true, columns: 4, rows: 4, perPage: 16 })
    const grid = cardGrid(A4, CARD, BAGUA_CARD.minMargin)
    expect(grid).toMatchObject({ rotated: false, columns: 3, rows: 6, perPage: 18, marginX: 18, marginY: 13.5 })
    expect(Math.min(grid.marginX, grid.marginY)).toBeGreaterThanOrEqual(BAGUA_CARD.minMargin)
  })

  it('would take the 4 × 5 upright layout if the printer could go down to 3.5mm', () => {
    expect(cardGrid(A4, CARD, 3.5)).toMatchObject({ rotated: true, columns: 4, rows: 5, perPage: 20 })
  })

  it('puts the cut lines on every card edge, so one cut separates two cards', () => {
    const { xs, ys } = cutPositions(cardGrid(A4, CARD, BAGUA_CARD.minMargin))
    expect(xs).toEqual([18, 76, 134, 192])
    expect(ys).toEqual([13.5, 58.5, 103.5, 148.5, 193.5, 238.5, 283.5])
  })

  it('fills a page with 18 cards before starting the next', () => {
    const cards = Array.from({ length: 37 }, (_, i) => i)
    expect(pagesOf(cards, 18).map((p) => p.length)).toEqual([18, 18, 1])
    expect(pagesOf([], 18)).toEqual([])
  })
})

describe('字寬與換行單位', () => {
  it('uses the measured Kai widths: Chinese 1, digits 0.6, capitals 0.66', () => {
    expect(charEm('陳')).toBe(1)
    expect(charEm('5')).toBe(0.6)
    expect(charEm('B')).toBe(0.66)
    expect(emWidth('20巷')).toBeCloseTo(2.2)
  })

  it('never splits a house number or an English word across lines', () => {
    expect(tokensOf('泉州街20巷25弄')).toEqual(['泉', '州', '街', '20', '巷', '25', '弄'])
    expect(tokensOf('308-1219 Johnson St.')).toEqual(['308-1219 ', 'Johnson ', 'St.'])
  })
})

describe('fitText（先縮字、再換行）', () => {
  const name = { length: 52, maxPt: 22, minPt: 13, maxLines: 1, balanced: true }

  it('keeps a normal name at full size on one line', () => {
    expect(fitText('陳　俊文', name)).toEqual({ pt: 22, lines: ['陳　俊文'] })
  })

  it('shrinks a long name in 0.5pt steps until it just fits', () => {
    const fit = fitText('潮震瑞好股份有限公司', name)
    expect(fit.lines).toEqual(['潮震瑞好股份有限公司'])
    expect(fit.pt).toBe(14.5)
    expect(10 * fit.pt * PT_MM).toBeLessThanOrEqual(52)
    expect(10 * (fit.pt + 0.5) * PT_MM).toBeGreaterThan(52)
  })

  it('wraps into even lines at the smallest size only when shrinking is not enough', () => {
    // 直書姓名一行 34.5mm：13pt 放 7.5 個字，十個字換成兩行各五個
    expect(fitText('潮震瑞好股份有限公司', { ...name, length: 34.5 })).toEqual({ pt: 13, lines: ['潮震瑞好股', '份有限公司'] })
  })
})

describe('fitAddress（住址在縣市鄉鎮後面換行）', () => {
  const horizontal = { length: 52, maxPt: 10, minPt: 8, maxLines: 2 }

  it('breaks after the city and district like the lamp cards', () => {
    expect(fitAddress('嘉義縣新港鄉', '福德村福德路140巷57號', horizontal)).toEqual({ pt: 10, lines: ['嘉義縣新港鄉', '福德村福德路140巷57號'] })
  })

  it('fits the longest address at full size on two lines by running it on, instead of shrinking', () => {
    const fit = fitAddress('臺北市中正區', '永功里14鄰泉州街20巷25弄24號5樓', horizontal)
    expect(fit.pt).toBe(10)
    expect(fit.lines).toHaveLength(2)
    expect(fit.lines.join('')).toBe('臺北市中正區永功里14鄰泉州街20巷25弄24號5樓')
    for (const line of fit.lines) expect(emWidth(line) * fit.pt * PT_MM).toBeLessThanOrEqual(52)
  })

  it('shrinks before adding a line, and only goes past the line limit at the smallest size', () => {
    const long = '中央西路一段76巷23弄7號6樓之12E室（保安大隊第二中隊宿舍）'.repeat(2)
    const fit = fitAddress('桃園市中壢區', long, horizontal)
    expect(fit.pt).toBe(8)
    expect(fit.lines.length).toBeGreaterThan(2)
    for (const line of fit.lines) expect(emWidth(line) * fit.pt * PT_MM).toBeLessThanOrEqual(52)
  })

  it('prints a street-only address (overseas) on its own', () => {
    expect(fitAddress('', '308-1219 Johnson St. Gogyuitlam B.C.V3B7L5', horizontal).lines).toEqual(['308-1219 Johnson St.', 'Gogyuitlam B.C.V3B7L5'])
  })
})

describe('生辰', () => {
  it('follows the application form: 干支年 閏月 日 時辰時生, blanks print 吉', () => {
    const parts = birthParts({ ganzhi: '辛亥', leap: true, month: 12, day: 29, hour: '亥' })
    expect(birthText(parts)).toBe('辛亥年閏12月29日亥時生')
    expect(birthText(birthParts({ ganzhi: null, leap: false, month: null, day: null, hour: null }))).toBe('吉年吉月吉日吉時生')
  })

  it('counts month and day as one character each when set upright in vertical text', () => {
    expect(verticalBirthEm(birthParts({ ganzhi: '辛亥', leap: true, month: 12, day: 29, hour: '亥' }))).toBe(11)
    expect(verticalBirthEm(birthParts({ ganzhi: '甲子', leap: false, month: 1, day: 1, hour: '子' }))).toBe(10)
  })
})

describe('verticalCardAddress', () => {
  it('turns house numbers into Chinese digits for vertical text but leaves English words alone', () => {
    expect(verticalCardAddress('永功里14鄰泉州街20巷25弄24號5樓')).toBe('永功里一四鄰泉州街二〇巷二五弄二四號五樓')
    expect(verticalCardAddress('大潭村14-4號')).toBe('大潭村一四之四號')
    expect(verticalCardAddress('308-1219 Johnson St. B.C.V3B7L5')).toBe('三〇八之一二一九 Johnson St. B.C.V3B7L5')
    expect(verticalCardAddress('6樓之12E室')).toBe('六樓之12E室')
  })
})
