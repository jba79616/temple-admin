import { describe, expect, it } from 'vitest'
import type { ChantPerson } from '../api/types'
import { chantMarker, chantRow, fitPt } from './chantList'

const PT_MM = 25.4 / 72
const person = (over: Partial<ChantPerson> = {}): ChantPerson => ({
  number: 7, householdNumber: 3, name: '林戶長', gender: 'M', ganzhi: '壬午', leap: false, month: 9, day: 9, hour: '未', birthIncomplete: false, ...over,
})

describe('chantRow', () => {
  it('fills the template columns: number, name, ganzhi, month, day and hour', () => {
    expect(chantRow(person())).toEqual({ number: '7', marker: '', name: '林戶長', year: '壬午', month: '9', day: '9', hour: '未' })
  })

  it('marks a leap month with 閏', () => {
    expect(chantRow(person({ leap: true, month: 4 })).month).toBe('閏4')
  })

  it('prints 吉 for every missing part of a birth (吉年、吉月、吉日、吉時生) like the other prints', () => {
    const row = chantRow(person({ ganzhi: null, month: null, leap: true, day: null, hour: null, birthIncomplete: true }))
    expect(row).toMatchObject({ year: '吉', month: '吉', day: '吉', hour: '吉' })
    expect(chantRow(person({ hour: null, birthIncomplete: true }))).toMatchObject({ year: '壬午', month: '9', day: '9', hour: '吉' })
    expect(chantRow(person({ month: null, day: null, birthIncomplete: true }))).toMatchObject({ year: '壬午', month: '吉', day: '吉', hour: '未' })
  })

  it('keeps the narrow second column empty until its use is decided', () => {
    expect(chantMarker({ gender: 'M' })).toBe('')
    expect(chantMarker({ gender: 'F' })).toBe('')
    expect(chantMarker({ gender: null })).toBe('')
  })
})

describe('fitPt', () => {
  it('keeps the full size when the name fits and shrinks longer names to the column', () => {
    expect(fitPt('林　妙', 59, 36, 16, PT_MM)).toBe(36)
    expect(fitPt('林戶長的', 59, 36, 16, PT_MM)).toBe(36)
    const five = fitPt('歐陽林戶長', 59, 36, 16, PT_MM)
    expect(five).toBeLessThan(36)
    expect(5 * five * PT_MM).toBeLessThanOrEqual(59)
    expect(fitPt('某某某某某某某某某某某某某某某某某某某某', 59, 36, 16, PT_MM)).toBe(16)
  })

  it('measures half-width characters with the Kai glyph widths', () => {
    expect(fitPt('ABC 公司', 59, 36, 16, PT_MM)).toBe(36)
    expect(fitPt('ABCDEFGHIJKL', 59, 36, 16, PT_MM)).toBeLessThan(36)
  })
})
