import { describe, expect, it } from 'vitest'
import { GANZHI_LIST, ganzhiOfYear, isValidGanzhi, money, monthCells, parseRocDate, rocDate, rocYear } from './roc'

describe('roc helpers', () => {
  it('converts years and dates to 民國', () => {
    expect(rocYear(2027)).toBe(116)
    expect(rocDate('2027-01-15')).toBe('116/01/15')
    expect(rocDate('2027-01-15T10:42:00+08:00')).toBe('116/01/15')
    expect(rocDate(null)).toBe('')
  })

  it('computes ganzhi of a year and validates the sixty cycle', () => {
    expect(ganzhiOfYear(2027)).toBe('丁未')
    expect(ganzhiOfYear(1984)).toBe('甲子')
    expect(GANZHI_LIST).toHaveLength(60)
    expect(isValidGanzhi('甲戌')).toBe(true)
    expect(isValidGanzhi('甲丑')).toBe(false)
  })

  it('formats money with sign', () => {
    expect(money(1400)).toBe('NT$ 1,400')
    expect(money(-300)).toBe('−NT$ 300')
  })
})

describe('typed ROC dates', () => {
  it('accepts slashes, zero padding, dashes, dots and the 7- or 6-digit compact form', () => {
    for (const text of ['115/5/10', '115/05/10', ' 115-5-10 ', '115.5.10', '115 5 10', '1150510', '115／5／10']) {
      expect(parseRocDate(text, '2026-12-11')).toBe('2026-05-10')
    }
    expect(parseRocDate('990101', '2026-12-11')).toBe('2010-01-01')
    expect(parseRocDate('99/1/1', '2026-12-11')).toBe('2010-01-01')
  })

  it('reads month/day alone as this year', () => {
    expect(parseRocDate('5/10', '2026-12-11')).toBe('2026-05-10')
  })

  it('rejects text and impossible dates', () => {
    for (const text of ['', 'abc', '115/13/1', '115/2/30', '114/2/29', '115/5', '11505101', '0/1/1', '2026-05-10']) {
      expect(parseRocDate(text, '2026-12-11')).toBeUndefined()
    }
    expect(parseRocDate('113/2/29', '2026-12-11')).toBe('2024-02-29')
  })

  it('lays out a month starting on Sunday in 42 cells', () => {
    const cells = monthCells(2026, 5) // 2026-05-01 是星期五
    expect(cells).toHaveLength(42)
    expect(cells.slice(0, 6)).toEqual([null, null, null, null, null, '2026-05-01'])
    expect(cells.filter(Boolean)).toHaveLength(31)
    expect(cells[5 + 30]).toBe('2026-05-31')
  })
})
