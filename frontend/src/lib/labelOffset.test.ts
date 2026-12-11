import { describe, expect, it } from 'vitest'
import { LABELS } from '@/pages/print/layout'
import { calibrationRulers, offsetFromConfig, offsetText, parseOffset, shiftStyle, signedMm, stepOffset, tickLabel } from './labelOffset'

describe('位移輸入', () => {
  it('接受正負號與一位小數，範圍 ±10', () => {
    expect(parseOffset('3')).toBe(3)
    expect(parseOffset('+3')).toBe(3)
    expect(parseOffset('-2.5')).toBe(-2.5)
    expect(parseOffset(' .5 ')).toBe(0.5)
    expect(parseOffset('10')).toBe(10)
    expect(parseOffset('-10.0')).toBe(-10)
    expect(Object.is(parseOffset('-0'), 0)).toBe(true)
  })

  it('超過 ±10、小數兩位、不是數字、空白都不行', () => {
    for (const t of ['10.5', '-10.1', '11', '0.25', 'abc', '3mm', '', '-', '1e1', '+-1']) expect(parseOffset(t)).toBeNaN()
  })

  it('後端的值讀不懂就當 0', () => {
    expect(offsetFromConfig('-1.5')).toBe(-1.5)
    expect(offsetFromConfig(undefined)).toBe(0)
    expect(offsetFromConfig('亂碼')).toBe(0)
  })

  it('上下鍵一次 0.5，夾在 ±10，不會出現 0.30000000004 或 -0', () => {
    expect(stepOffset(0, 1)).toBe(0.5)
    expect(stepOffset(0.3, 1)).toBe(0.8)
    expect(stepOffset(-0.5, 1)).toBe(0)
    expect(Object.is(stepOffset(-0.5, 1), 0)).toBe(true)
    expect(stepOffset(9.8, 1)).toBe(10)
    expect(stepOffset(-10, -1)).toBe(-10)
    expect(offsetText(-2.5)).toBe('-2.5')
    expect(offsetText(-0)).toBe('0')
  })

  it('紙上的寫法帶正負號與一位小數', () => {
    expect(signedMm(0)).toBe('+0.0')
    expect(signedMm(-0)).toBe('+0.0')
    expect(signedMm(3)).toBe('+3.0')
    expect(signedMm(-2.5)).toBe('-2.5')
  })
})

describe('套用位移', () => {
  it('位移 0 不加任何樣式（版面跟原本一模一樣）', () => {
    expect(shiftStyle({ y: 0, x: 0 })).toBeUndefined()
  })

  it('整頁內容用 translate 平移：x 正往右、y 正往下', () => {
    expect(shiftStyle({ y: 3, x: -2 })).toEqual({ transform: 'translate(-2mm, 3mm)' })
    expect(shiftStyle({ y: -1.5, x: 0 })).toEqual({ transform: 'translate(0mm, -1.5mm)' })
  })
})

describe('校正頁刻度', () => {
  const { vertical, horizontal } = calibrationRulers()

  it('8 條橫撕線（33mm 的倍數，不含紙的上下緣）× 左右兩欄中間 = 16 把直尺', () => {
    expect(vertical).toHaveLength(16)
    expect([...new Set(vertical.map((r) => r.tearY))]).toEqual([33, 66, 99, 132, 165, 198, 231, 264])
    expect([...new Set(vertical.map((r) => r.x))]).toEqual([52.5, 157.5])
  })

  it('中間直撕線（105mm）在第 2、5、8 排中間高度各一把橫尺', () => {
    expect(horizontal.map((r) => r.tearX)).toEqual([105, 105, 105])
    expect(horizontal.map((r) => r.y)).toEqual([49.5, 148.5, 247.5])
    expect(LABELS.cellWidth).toBe(105)
  })

  it('0 對準撕線，每 1mm 一條、-6 到 +6；數字就是要填的位移：往下（往右）是正', () => {
    const r = vertical[0]
    expect(r.ticks.map((t) => t.value)).toEqual([-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6])
    expect(r.ticks.find((t) => t.zero)!.at).toBe(33)
    // 標籤紙的撕線若對到 +3，它在程式撕線下方 3mm
    expect(r.ticks.find((t) => t.label === '+3')!.at).toBe(36)
    expect(r.ticks.find((t) => t.label === '-6')!.at).toBe(27)
    const h = horizontal[0]
    expect(h.ticks.find((t) => t.label === '+2')!.at).toBe(107)
    expect(h.ticks.find((t) => t.label === '-4')!.at).toBe(101)
    expect(h.ticks.find((t) => t.zero)!.at).toBe(105)
  })

  it('刻度數字寫法', () => {
    expect([-6, -1, 0, 1, 6].map(tickLabel)).toEqual(['-6', '-1', '0', '+1', '+6'])
  })
})
